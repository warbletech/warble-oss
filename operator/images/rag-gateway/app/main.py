from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field
from starlette.responses import Response

from . import config, metrics, vectorstore
from .embedder import Embedder, EmbedderError
from .generator import Generator, GeneratorError

logger = logging.getLogger("rag_gateway")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


class QueryIn(BaseModel):
    query: str = Field(min_length=1)
    top_k: int | None = Field(default=None, ge=1, le=100)


class Source(BaseModel):
    id: str
    source: str
    score: float


class QueryOut(BaseModel):
    answer: str
    sources: list[Source]


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = config.load()
    client = httpx.AsyncClient()
    store = vectorstore.from_settings(settings)
    app.state.settings = settings
    app.state.client = client
    app.state.store = store
    app.state.embedder = Embedder(settings.embedder, client)
    app.state.generator = Generator(settings.generator, client)
    logger.info(
        "rag-gateway up rag=%s vs=%s collection=%s embedder=%s generator=%s",
        settings.rag_name,
        settings.vector_store_provider,
        settings.vector_store_collection,
        settings.embedder.mode,
        settings.generator.mode,
    )
    try:
        yield
    finally:
        await client.aclose()
        await store.close()


app = FastAPI(title="warble-rag-gateway", version="0.1.0", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready")
async def ready() -> dict[str, Any]:
    healthy = await app.state.store.healthy()
    if not healthy:
        raise HTTPException(status_code=503, detail="vector store not ready")
    return {"status": "ready"}


@app.get("/metrics")
async def prometheus_metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.post("/query", response_model=QueryOut)
async def query(body: QueryIn) -> QueryOut:
    settings: config.Settings = app.state.settings
    top_k = body.top_k or settings.retriever_top_k

    try:
        t0 = time.perf_counter()
        embedding = await app.state.embedder.embed(body.query)
        metrics.QUERY_LATENCY.labels("embed").observe(time.perf_counter() - t0)

        t0 = time.perf_counter()
        hits = await app.state.store.search(embedding, top_k)
        metrics.QUERY_LATENCY.labels("retrieve").observe(time.perf_counter() - t0)
        metrics.RETRIEVED.observe(len(hits))

        context = "\n\n".join(f"[{h.id}] {h.content}" for h in hits)

        t0 = time.perf_counter()
        answer = await app.state.generator.generate(
            settings.system_prompt, body.query, context
        )
        metrics.QUERY_LATENCY.labels("generate").observe(time.perf_counter() - t0)

        metrics.QUERIES.labels("ok").inc()
        return QueryOut(
            answer=answer,
            sources=[Source(id=h.id, source=h.source, score=h.score) for h in hits],
        )
    except (EmbedderError, GeneratorError) as e:
        metrics.QUERIES.labels("upstream_error").inc()
        raise HTTPException(status_code=502, detail=str(e)) from e
    except httpx.HTTPError as e:
        metrics.QUERIES.labels("http_error").inc()
        raise HTTPException(status_code=502, detail=f"upstream HTTP error: {e}") from e
    except NotImplementedError as e:
        metrics.QUERIES.labels("not_implemented").inc()
        raise HTTPException(status_code=501, detail=str(e)) from e
    except Exception as e:
        metrics.QUERIES.labels("error").inc()
        logger.exception("query failed")
        raise HTTPException(status_code=500, detail=str(e)) from e
