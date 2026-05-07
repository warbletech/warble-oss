from __future__ import annotations

from prometheus_client import Counter, Histogram

QUERIES = Counter(
    "rag_gateway_queries_total",
    "Total /query requests by outcome.",
    labelnames=("outcome",),
)

QUERY_LATENCY = Histogram(
    "rag_gateway_query_seconds",
    "Latency of /query stages.",
    labelnames=("stage",),
)

RETRIEVED = Histogram(
    "rag_gateway_retrieved_docs",
    "Number of documents retrieved per query.",
    buckets=(0, 1, 2, 4, 8, 16, 32),
)
