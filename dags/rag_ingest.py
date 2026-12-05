"""rag_ingest — index one RAGPipeline knowledge base.

Triggered by the Warble operator (RAGPipelineReconciler) with DAG-run conf:

    ragPipeline, namespace, kbName, sourceType, uri, chunkSize, chunkOverlap,
    vectorStore, collection, embeddingDim, embedderEndpoint

The operator polls this run. N, the number of chunks written, is the task
return value (XCom `return_value`). A JSON note {"indexed_documents": N} is
still accepted when present. Airflow 3 does not allow the task to write
that note through the metadata ORM.

URI: https only. azureblob:// is not a scheme the fetcher or KServe's
storage initializer understands. For Azure Blob use
https://<account>.blob.core.windows.net/<container>/<path>.

Storage: pgvector via DATABASE_URL (libpq DSN). The task fails, instead of
reporting a successful index, when DATABASE_URL is unset or the embedder
cannot be called. Embeddings are requested from the KServe predictor
http://<embedderEndpoint>-predictor.<namespace>.svc.cluster.local/v1/models/<model>:predict
unless embedderUrl is set in conf.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Callable, Sequence

from airflow.decorators import dag, task

_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")


def resolve_source_uri(uri: str) -> str:
    """Return a fetchable https URI or raise with the correction."""
    raw = (uri or "").strip()
    if raw.startswith("azureblob://"):
        raise ValueError(
            "azureblob:// is not a fetchable URI. Use "
            "https://<account>.blob.core.windows.net/<container>/<path>"
        )
    if not raw.startswith("https://"):
        raise ValueError("rag_ingest only fetches https:// sources, got %r" % raw)
    return raw


def chunk_text(text: str, size: int, overlap: int) -> list[str]:
    """Split text into chunks of at most `size` characters with `overlap`."""
    if size <= 0:
        raise ValueError("chunkSize must be positive")
    if overlap < 0 or overlap >= size:
        overlap = 0
    body = text or ""
    if not body:
        return []
    step = size - overlap
    out: list[str] = []
    start = 0
    while start < len(body):
        piece = body[start : start + size].strip()
        if piece:
            out.append(piece)
        start += step
    return out


def safe_ident(name: str) -> str:
    if not _IDENT.match(name or ""):
        raise ValueError("collection name must be a simple SQL identifier")
    return name


def indexed_documents_note(count: int) -> str:
    return json.dumps({"indexed_documents": int(count)})


def embedder_url(conf: dict) -> str:
    explicit = (conf.get("embedderUrl") or "").strip()
    if explicit.startswith("http://") or explicit.startswith("https://"):
        return explicit
    ref = (conf.get("embedderEndpoint") or conf.get("embedderRef") or "").strip()
    if ref.startswith("http://") or ref.startswith("https://"):
        return ref
    if not ref:
        raise RuntimeError("embedder endpoint is not set; pass embedderEndpoint or embedderUrl in conf")
    namespace = (conf.get("namespace") or "default").strip()
    model = (conf.get("embedderModel") or ref).strip()
    return (
        f"http://{ref}-predictor.{namespace}.svc.cluster.local"
        f"/v1/models/{model}:predict"
    )


def fetch_https(uri: str, timeout: int = 60) -> str:
    req = urllib.request.Request(uri, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return resp.read().decode("utf-8", errors="replace")


def embed_kserve(chunks: Sequence[str], conf: dict, timeout: int = 120) -> list[list[float]]:
    url = embedder_url(conf)
    payload = json.dumps({"instances": list(chunks)}).encode("utf-8")
    req = urllib.request.Request(url, data=payload, method="POST")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        body = json.loads(resp.read().decode("utf-8"))
    predictions = body.get("predictions")
    if not isinstance(predictions, list) or len(predictions) != len(chunks):
        raise RuntimeError("embedder response did not include one prediction per chunk")
    vectors: list[list[float]] = []
    for pred in predictions:
        if not isinstance(pred, list):
            raise RuntimeError("embedder prediction was not a vector")
        vectors.append([float(x) for x in pred])
    return vectors


def kb_digest(kb: str) -> str:
    """Stable id prefix. Distinct names that differ only by punctuation stay distinct."""
    return hashlib.sha256((kb or "kb").encode("utf-8")).hexdigest()[:16]


def chunk_row_ids(kb: str, count: int) -> list[str]:
    digest = kb_digest(kb)
    return [f"{digest}-{i}" for i in range(count)]


def stale_chunk_delete(collection: str, kb: str, keep: Sequence[str]) -> tuple[str, list]:
    """Delete this knowledge base's rows by the exact kb column, not a shared prefix."""
    if keep:
        placeholders = ", ".join(["%s"] * len(keep))
        sql = f"DELETE FROM {collection} WHERE kb = %s AND id NOT IN ({placeholders})"
        return sql, [kb, *list(keep)]
    return f"DELETE FROM {collection} WHERE kb = %s", [kb]


def embedding_insert_sql(collection: str) -> str:
    # ::vector casts the bound text. Without it PostgreSQL treats the
    # parameter as text and the INSERT fails.
    return (
        f"INSERT INTO {collection} (id, kb, content, source, embedding) "
        "VALUES (%s, %s, %s, %s, %s::vector) "
        "ON CONFLICT (id) DO UPDATE SET kb = EXCLUDED.kb, content = EXCLUDED.content, "
        "source = EXCLUDED.source, embedding = EXCLUDED.embedding"
    )


def upsert_pgvector(chunks: Sequence[str], vectors: Sequence[Sequence[float]], conf: dict) -> None:
    """Insert chunks into pgvector. Fails closed when DATABASE_URL is unset."""
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        raise RuntimeError(
            "DATABASE_URL is not set; refusing to report indexed documents that were not stored"
        )
    if len(chunks) != len(vectors):
        raise RuntimeError("chunk and embedding counts differ")
    collection = safe_ident(str(conf.get("collection") or "documents"))
    dim = int(conf.get("embeddingDim") or (len(vectors[0]) if vectors else 0))
    kb = str(conf.get("kbName") or "kb")
    ids = chunk_row_ids(kb, len(chunks))
    # Imported here so unit tests of chunking do not need a database driver.
    import psycopg2  # type: ignore

    source = str(conf.get("uri") or "")
    with psycopg2.connect(dsn) as conn:
        with conn.cursor() as cur:
            if dim > 0:
                cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
                cur.execute(
                    f"CREATE TABLE IF NOT EXISTS {collection} ("
                    "id text PRIMARY KEY, kb text, content text NOT NULL, source text, "
                    f"embedding vector({int(dim)}))"
                )
                cur.execute(f"ALTER TABLE {collection} ADD COLUMN IF NOT EXISTS kb text")
            delete_sql, delete_params = stale_chunk_delete(collection, kb, ids)
            cur.execute(delete_sql, delete_params)
            insert_sql = embedding_insert_sql(collection)
            for row_id, text, vec in zip(ids, chunks, vectors):
                literal = "[" + ",".join(str(float(x)) for x in vec) + "]"
                cur.execute(insert_sql, (row_id, kb, text, source, literal))
        conn.commit()


def ingest_documents(
    conf: dict,
    fetch: Callable[[str], str] = fetch_https,
    embed: Callable[[Sequence[str], dict], list[list[float]]] = embed_kserve,
    store: Callable[[Sequence[str], Sequence[Sequence[float]], dict], None] = upsert_pgvector,
) -> int:
    """Fetch, chunk, embed, and store one knowledge base. Returns the chunk count."""
    uri = resolve_source_uri(str(conf.get("uri") or ""))
    size = int(conf.get("chunkSize") or 512)
    overlap = int(conf.get("chunkOverlap") or 64)
    parts = chunk_text(fetch(uri), size, overlap)
    if not parts:
        # Still call the store so a shorter re-ingest can delete stale rows.
        store([], [], conf)
        return 0
    vectors = embed(parts, conf)
    store(parts, vectors, conf)
    return len(parts)


@dag(
    dag_id="rag_ingest",
    description="Chunk, embed, and upsert one RAGPipeline knowledge base",
    start_date=datetime(2026, 12, 1, tzinfo=timezone.utc),
    schedule=None,
    catchup=False,
    max_active_runs=1,
    tags=["rag", "frakma"],
    default_args={
        "owner": "warble-platform",
        "retries": 1,
        "retry_delay": timedelta(minutes=2),
    },
    doc_md=__doc__,
)
def rag_ingest():
    @task
    def ingest(**context) -> int:
        dag_run = context.get("dag_run")
        conf = {}
        if dag_run is not None and getattr(dag_run, "conf", None):
            conf = dict(dag_run.conf)
        # The return value is the XCom the operator reads. Airflow 3 forbids
        # writing DagRun.note from the task ORM.
        return ingest_documents(conf)

    ingest()


rag_ingest()
