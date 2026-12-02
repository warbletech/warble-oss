"""Unit tests for rag_ingest helpers. Airflow itself is stubbed."""

from __future__ import annotations

import json
import sys
import types
import unittest
from pathlib import Path


def _install_airflow_stub() -> None:
    airflow = types.ModuleType("airflow")
    decorators = types.ModuleType("airflow.decorators")

    def dag(fn=None, **kwargs):
        def wrap(func):
            return func

        if fn is None:
            return wrap
        return wrap(fn)

    def task(fn=None, **kwargs):
        def wrap(func):
            def scheduled(*args, **kw):
                return None

            return scheduled

        if fn is None:
            return wrap
        return wrap(fn)

    decorators.dag = dag
    decorators.task = task
    airflow.decorators = decorators
    sys.modules["airflow"] = airflow
    sys.modules["airflow.decorators"] = decorators


_install_airflow_stub()
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "dags"))

import rag_ingest  # noqa: E402


class RagIngestHelpersTest(unittest.TestCase):
    def test_rejects_azureblob_scheme(self):
        with self.assertRaises(ValueError) as caught:
            rag_ingest.resolve_source_uri("azureblob://warblecontent/handbook/")
        self.assertIn("https://", str(caught.exception))

    def test_accepts_https(self):
        uri = "https://warbleosstate.blob.core.windows.net/warblecontent/handbook/a.txt"
        self.assertEqual(rag_ingest.resolve_source_uri(uri), uri)

    def test_chunk_overlap(self):
        parts = rag_ingest.chunk_text("abcdefghij", 4, 1)
        self.assertEqual(parts, ["abcd", "defg", "ghij", "j"])

    def test_empty_text_indexes_nothing(self):
        self.assertEqual(rag_ingest.chunk_text("   ", 8, 2), [])

    def test_note_shape_matches_operator_parser(self):
        note = json.loads(rag_ingest.indexed_documents_note(3))
        self.assertEqual(note, {"indexed_documents": 3})

    def test_embedder_url_from_ref(self):
        url = rag_ingest.embedder_url(
            {"embedderEndpoint": "docs-embedder", "namespace": "warble-system"}
        )
        self.assertEqual(
            url,
            "http://docs-embedder-predictor.warble-system.svc.cluster.local"
            "/v1/models/docs-embedder:predict",
        )

    def test_unsafe_collection_rejected(self):
        with self.assertRaises(ValueError):
            rag_ingest.safe_ident("docs;drop")

    def test_ingest_documents_uses_injected_store(self):
        stored = {}

        def fetch(uri: str) -> str:
            self.assertTrue(uri.startswith("https://"))
            return "alpha beta gamma delta"

        def embed(chunks, conf):
            return [[float(i), 0.5] for i, _ in enumerate(chunks)]

        def store(chunks, vectors, conf):
            stored["n"] = len(chunks)
            stored["collection"] = conf["collection"]

        count = rag_ingest.ingest_documents(
            {
                "uri": "https://example.blob.core.windows.net/kb/doc.txt",
                "chunkSize": 10,
                "chunkOverlap": 0,
                "collection": "warble_docs",
            },
            fetch=fetch,
            embed=embed,
            store=store,
        )
        self.assertEqual(count, stored["n"])
        self.assertGreater(count, 0)
        self.assertEqual(stored["collection"], "warble_docs")

    def test_embedding_insert_casts_to_vector(self):
        sql = rag_ingest.embedding_insert_sql("warble_docs")
        self.assertIn("%s::vector", sql)
        self.assertIn("warble_docs", sql)

    def test_stale_rows_are_deleted_by_exact_kb(self):
        docs = rag_ingest.chunk_row_ids("my-docs", 1)
        underscored = rag_ingest.chunk_row_ids("my_docs", 1)
        self.assertNotEqual(docs, underscored)
        sql, params = rag_ingest.stale_chunk_delete("warble_docs", "my-docs", docs)
        self.assertIn("kb = %s", sql)
        self.assertNotIn("LIKE", sql)
        self.assertEqual(params[0], "my-docs")
        self.assertEqual(params[1:], docs)

    def test_empty_ingest_still_calls_store(self):
        called = {}

        def fetch(_uri: str) -> str:
            return "   "

        def store(chunks, vectors, conf):
            called["chunks"] = list(chunks)
            called["kb"] = conf["kbName"]

        count = rag_ingest.ingest_documents(
            {
                "uri": "https://example.blob.core.windows.net/kb/doc.txt",
                "kbName": "handbook",
                "chunkSize": 8,
            },
            fetch=fetch,
            embed=lambda chunks, conf: [],
            store=store,
        )
        self.assertEqual(count, 0)
        self.assertEqual(called["chunks"], [])
        self.assertEqual(called["kb"], "handbook")

    def test_missing_database_url_does_not_count_as_indexed(self):
        prev = os_environ_pop()
        try:
            with self.assertRaises(RuntimeError) as caught:
                rag_ingest.upsert_pgvector(["hello"], [[0.1, 0.2]], {"collection": "docs", "embeddingDim": 2})
            self.assertIn("DATABASE_URL", str(caught.exception))
        finally:
            os_environ_restore(prev)


def os_environ_pop():
    import os

    return os.environ.pop("DATABASE_URL", None)


def os_environ_restore(prev):
    import os

    if prev is None:
        os.environ.pop("DATABASE_URL", None)
    else:
        os.environ["DATABASE_URL"] = prev


if __name__ == "__main__":
    unittest.main()
