# rag-gateway

FastAPI service that orchestrates a Warble `RAGPipeline`:

```
POST /query → embed(query) → vectorstore.search(top_k) → generator(system_prompt + context) → {answer, sources[]}
GET  /health
GET  /ready    (200 only when vector store is reachable)
GET  /metrics  (Prometheus)
```

Image: `warbleoss.azurecr.io/rag-gateway:v0.1.0` (referenced from `RAGPipeline.spec.serveAs.image`).

## Build

```
cd operator/images/rag-gateway
docker build -t warbleoss.azurecr.io/rag-gateway:v0.1.0 .
```

## Configuration (environment)

Set by `operator/controllers/ragpipeline_controller.go:reconcileGateway`:

| var | meaning |
|---|---|
| `RAG_NAME` | parent RAGPipeline name (logging only) |
| `VECTOR_STORE_PROVIDER` | `pgvector` (real), or `qdrant`/`weaviate`/`pinecone`/`azure-aisearch` (stubs) |
| `VECTOR_STORE_COLLECTION` | table/index name |
| `EMBEDDER_REF` / `GENERATOR_REF` | KServe isvc names; used to build `http://<ref>-predictor/v1/models/<model>:predict` |
| `RETRIEVER_TOPK` | default top_k |
| `RETRIEVER_MODE` | `dense` (current); `sparse`/`hybrid` reserved |
| `SYSTEM_PROMPT` | system prompt; supports `{context}` `{query}` placeholders |

Additional env the controller does **not** yet emit (must be supplied via `WarbleApp.spec.env` or a follow-up controller patch):

| var | meaning |
|---|---|
| `EMBEDDER_MODE` / `GENERATOR_MODE` | `kserve` (default) or `external` |
| `EMBEDDER_ENDPOINT` / `GENERATOR_ENDPOINT` | base URL for `external` mode (e.g. `https://api.openai.com/v1`, `https://api.anthropic.com`) |
| `EMBEDDER_MODEL` / `GENERATOR_MODEL` | model id passed to the upstream API |
| `EMBEDDER_API_KEY` / `GENERATOR_API_KEY` | bearer / `x-api-key` for external APIs |
| `DATABASE_URL` | libpq DSN for `pgvector` |
| `EMBEDDING_DIM` | embedding dimension (sanity only) |

## pgvector schema

```
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE <collection> (
    id        text PRIMARY KEY,
    content   text NOT NULL,
    source    text,
    embedding vector(<dim>)
);
CREATE INDEX ON <collection> USING ivfflat (embedding vector_cosine_ops);
```

Stub adapters return HTTP 501 from `/query` until implemented.

## External generator dispatch

`Generator._external` picks the API by URL host:
- `*anthropic*` → `POST {endpoint}/v1/messages` with `x-api-key`
- otherwise → OpenAI-compatible `POST {endpoint}/chat/completions` with `Authorization: Bearer …`
