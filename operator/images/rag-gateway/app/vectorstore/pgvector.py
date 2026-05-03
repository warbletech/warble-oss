from __future__ import annotations

import psycopg
from pgvector.psycopg import register_vector_async
from psycopg_pool import AsyncConnectionPool

from .base import Hit


class PgVectorStore:
    """pgvector-backed retriever.

    Expected schema for the configured collection (table):
        id          text primary key
        content     text not null
        source      text
        embedding   vector(<dim>)

    Connection is taken from DATABASE_URL (libpq DSN).
    """

    def __init__(self, dsn: str, collection: str):
        if not dsn:
            raise ValueError("DATABASE_URL is required for pgvector")
        self._collection = _safe_ident(collection)
        self._pool = AsyncConnectionPool(dsn, min_size=1, max_size=4, open=False)
        self._opened = False

    async def _ensure(self) -> None:
        if not self._opened:
            await self._pool.open()
            self._opened = True

    async def search(self, embedding: list[float], top_k: int) -> list[Hit]:
        await self._ensure()
        sql = (
            f"SELECT id, content, COALESCE(source, '') AS source, "
            f"1 - (embedding <=> %s::vector) AS score "
            f"FROM {self._collection} "
            f"ORDER BY embedding <=> %s::vector "
            f"LIMIT %s"
        )
        async with self._pool.connection() as conn:
            await register_vector_async(conn)
            async with conn.cursor() as cur:
                await cur.execute(sql, (embedding, embedding, top_k))
                rows = await cur.fetchall()
        return [Hit(id=str(r[0]), content=r[1], source=r[2], score=float(r[3])) for r in rows]

    async def healthy(self) -> bool:
        try:
            await self._ensure()
            async with self._pool.connection() as conn, conn.cursor() as cur:
                await cur.execute("SELECT 1")
                await cur.fetchone()
            return True
        except (psycopg.Error, OSError):
            return False

    async def close(self) -> None:
        await self._pool.close()


def _safe_ident(name: str) -> str:
    # pgvector collection is a SQL identifier; reject anything weird to avoid injection.
    if not name or not all(c.isalnum() or c == "_" for c in name):
        raise ValueError(f"invalid collection name: {name!r}")
    return name
