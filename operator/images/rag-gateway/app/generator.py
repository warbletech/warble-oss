from __future__ import annotations

import httpx

from .config import ModelEndpoint


class GeneratorError(RuntimeError):
    pass


class Generator:
    def __init__(self, cfg: ModelEndpoint, client: httpx.AsyncClient):
        self._cfg = cfg
        self._client = client

    async def generate(self, system_prompt: str, query: str, context: str) -> str:
        if self._cfg.mode == "kserve":
            return await self._kserve(system_prompt, query, context)
        if self._cfg.mode == "external":
            return await self._external(system_prompt, query, context)
        raise GeneratorError(f"unknown generator mode: {self._cfg.mode}")

    async def _kserve(self, system_prompt: str, query: str, context: str) -> str:
        prompt = _render(system_prompt, query, context)
        resp = await self._client.post(
            self._cfg.kserve_url,
            json={"instances": [prompt]},
            timeout=120.0,
        )
        resp.raise_for_status()
        body = resp.json()
        preds = body.get("predictions") or body.get("outputs")
        if not preds:
            raise GeneratorError(f"no predictions in response: {body}")
        first = preds[0]
        if isinstance(first, dict):
            return str(first.get("generated_text") or first.get("text") or first)
        return str(first)

    async def _external(self, system_prompt: str, query: str, context: str) -> str:
        host = httpx.URL(self._cfg.endpoint).host or ""
        if "anthropic" in host:
            return await self._anthropic(system_prompt, query, context)
        return await self._openai(system_prompt, query, context)

    async def _anthropic(self, system_prompt: str, query: str, context: str) -> str:
        url = self._cfg.endpoint.rstrip("/") + "/v1/messages"
        user = f"Context:\n{context}\n\nQuestion: {query}"
        resp = await self._client.post(
            url,
            headers={
                "x-api-key": self._cfg.api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": self._cfg.model,
                "max_tokens": 1024,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user}],
            },
            timeout=120.0,
        )
        resp.raise_for_status()
        body = resp.json()
        parts = body.get("content") or []
        return "".join(p.get("text", "") for p in parts if p.get("type") == "text")

    async def _openai(self, system_prompt: str, query: str, context: str) -> str:
        url = self._cfg.endpoint.rstrip("/") + "/chat/completions"
        user = f"Context:\n{context}\n\nQuestion: {query}"
        resp = await self._client.post(
            url,
            headers={
                "Authorization": f"Bearer {self._cfg.api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": self._cfg.model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user},
                ],
            },
            timeout=120.0,
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


def _render(system_prompt: str, query: str, context: str) -> str:
    if "{context}" in system_prompt or "{query}" in system_prompt:
        return system_prompt.format(context=context, query=query)
    return f"{system_prompt}\n\nContext:\n{context}\n\nQuestion: {query}\nAnswer:"
