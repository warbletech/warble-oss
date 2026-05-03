from __future__ import annotations

from ..config import Settings
from .base import Hit, VectorStore
from .pgvector import PgVectorStore
from .stubs import AzureAISearchStub, PineconeStub, QdrantStub, WeaviateStub


def from_settings(settings: Settings) -> VectorStore:
    p = settings.vector_store_provider
    if p == "pgvector":
        return PgVectorStore(
            dsn=settings.database_url,
            collection=settings.vector_store_collection,
        )
    if p == "qdrant":
        return QdrantStub()
    if p == "weaviate":
        return WeaviateStub()
    if p == "pinecone":
        return PineconeStub()
    if p == "azure-aisearch":
        return AzureAISearchStub()
    raise ValueError(f"unknown vector store provider: {p}")


__all__ = ["Hit", "VectorStore", "from_settings"]
