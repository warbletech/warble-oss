from __future__ import annotations

from .base import Hit


class _Stub:
    name = "stub"

    async def search(self, embedding: list[float], top_k: int) -> list[Hit]:
        raise NotImplementedError(f"{self.name} adapter is not implemented yet")

    async def healthy(self) -> bool:
        return False

    async def close(self) -> None:
        return None


class QdrantStub(_Stub):
    name = "qdrant"


class WeaviateStub(_Stub):
    name = "weaviate"


class PineconeStub(_Stub):
    name = "pinecone"


class AzureAISearchStub(_Stub):
    name = "azure-aisearch"
