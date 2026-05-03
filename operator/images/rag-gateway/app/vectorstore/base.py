from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass
class Hit:
    id: str
    content: str
    source: str
    score: float


class VectorStore(Protocol):
    async def search(self, embedding: list[float], top_k: int) -> list[Hit]: ...
    async def healthy(self) -> bool: ...
    async def close(self) -> None: ...
