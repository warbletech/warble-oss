from __future__ import annotations

import os
from dataclasses import dataclass


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class ModelEndpoint:
    """Configuration for either a KServe in-cluster predictor or an external API."""

    mode: str  # "kserve" | "external"
    ref: str   # KServe isvc name (e.g. "<rag>-embedder")
    endpoint: str  # external base URL
    model: str
    api_key: str

    @property
    def kserve_url(self) -> str:
        # KServe RawDeployment service: <isvc>-predictor in same namespace.
        return f"http://{self.ref}-predictor/v1/models/{self.model or self.ref}:predict"


@dataclass(frozen=True)
class Settings:
    rag_name: str
    vector_store_provider: str
    vector_store_collection: str
    embedder: ModelEndpoint
    generator: ModelEndpoint
    retriever_top_k: int
    retriever_mode: str
    system_prompt: str
    database_url: str  # for pgvector
    embedding_dim: int


def load() -> Settings:
    embedder = ModelEndpoint(
        mode=_env("EMBEDDER_MODE", "kserve"),
        ref=_env("EMBEDDER_REF"),
        endpoint=_env("EMBEDDER_ENDPOINT"),
        model=_env("EMBEDDER_MODEL"),
        api_key=_env("EMBEDDER_API_KEY"),
    )
    generator = ModelEndpoint(
        mode=_env("GENERATOR_MODE", "kserve"),
        ref=_env("GENERATOR_REF"),
        endpoint=_env("GENERATOR_ENDPOINT"),
        model=_env("GENERATOR_MODEL"),
        api_key=_env("GENERATOR_API_KEY"),
    )
    return Settings(
        rag_name=_env("RAG_NAME", "rag"),
        vector_store_provider=_env("VECTOR_STORE_PROVIDER", "pgvector"),
        vector_store_collection=_env("VECTOR_STORE_COLLECTION", "documents"),
        embedder=embedder,
        generator=generator,
        retriever_top_k=_int("RETRIEVER_TOPK", 8),
        retriever_mode=_env("RETRIEVER_MODE", "dense"),
        system_prompt=_env("SYSTEM_PROMPT", "Answer using the provided context."),
        database_url=_env("DATABASE_URL"),
        embedding_dim=_int("EMBEDDING_DIM", 768),
    )
