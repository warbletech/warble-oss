from __future__ import annotations

import httpx

from .config import ModelEndpoint


class EmbedderError(RuntimeError):
    pass


class Embedder:
    def __init__(self, cfg: ModelEndpoint, client: httpx.AsyncClient):
        self._cfg = cfg
        self._client = client

    async def embed(self, text: str) -> list[float]:
        if self._cfg.mode == "kserve":
            return await self._kserve(text)
        if self._cfg.mode == "external":
            return await self._external(text)
        raise EmbedderError(f"unknown embedder mode: {self._cfg.mode}")

    async def _kserve(self, text: str) -> list[float]:
        resp = await self._client.post(
            self._cfg.kserve_url,
            json={"instances": [text]},
            timeout=30.0,
        )
        resp.raise_for_status()
        body = resp.json()
        preds = body.get("predictions") or body.get("outputs")
        if not preds:
            raise EmbedderError(f"no predictions in response: {body}")
        first = preds[0]
        if isinstance(first, dict) and "embedding" in first:
            return list(first["embedding"])
        return list(first)

    async def _external(self, text: str) -> list[float]:
        # OpenAI-compatible /v1/embeddings (Anthropic does not offer embeddings).
        url = self._cfg.endpoint.rstrip("/") + "/embeddings"
        resp = await self._client.post(
            url,
            headers={
                "Authorization": f"Bearer {self._cfg.api_key}",
                "Content-Type": "application/json",
            },
            json={"model": self._cfg.model, "input": text},
            timeout=30.0,
        )
        resp.raise_for_status()
        data = resp.json()["data"]
        return list(data[0]["embedding"])
