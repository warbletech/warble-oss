# ADR-0006: Real-time entitlement cache invalidation + idempotent billing webhooks

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai + FinOps
- **Implementing PRs:** pending

## Context

warblecloud.ai gates features/seats/limits on **entitlements** derived
from billing (Stripe/PayPal). Runtime checks (per request, per agent run)
read entitlements, so they must be **fast** — hence a local in-memory
cache in each API/engine instance. Two correctness problems follow:

1. **Stale entitlements (split-brain).** When a tenant changes seats or
   crosses a consumption milestone, instances holding a cached value keep
   enforcing the *old* limit until TTL expiry. For a control plane that
   meters usage, serving stale limits is a billing/abuse risk.
2. **Duplicate billing webhooks.** Stripe/PayPal retry webhooks on
   network hiccups; naive handling re-applies the same change and — worse
   — re-broadcasts invalidations, flooding the system.

## Decision

We will use **Redis Pub/Sub for real-time cache invalidation** and an
**idempotency ledger** for billing webhooks:

1. **Invalidation channel.** The entitlement service publishes a small
   event (`tenant_id`, `timestamp`) to a Redis channel
   (`licensing:cache:invalidate`) whenever a tenant's entitlements
   change. Every API/engine instance runs a long-lived subscriber that
   **evicts that tenant** from its local cache on receipt. Local cache
   stays the fast path; Pub/Sub bounds staleness to broadcast latency,
   not TTL.
2. **Idempotent webhook ingestion.** Each provider event is processed
   **exactly once** via a Redis `SET NX` lock keyed on the provider event
   ID (`webhook:idempotency:<event_id>`, short TTL). Duplicate deliveries
   short-circuit (ack 200, no-op) so the provider stops retrying and no
   second invalidation is broadcast. On processing failure the lock is
   released so a genuine retry can proceed; on success the key is marked
   `processed` for the TTL window.
3. **Order of operations.** Webhook → dedupe → apply DB change → *then*
   publish invalidation. Never invalidate before the source of truth is
   updated (avoids a re-fetch of the stale value racing the write).
4. **Telemetry (ADR-0004).** Publish/consume and webhook processing are
   spanned; invalidation lag and duplicate-drop counts are metrics the
   FinOps agent can watch.

## Consequences

### Positive
- Near-real-time entitlement correctness without giving up the local
  cache's latency (target runtime check < ~50–100 ms).
- Billing webhooks safe under provider retries; no invalidation floods.
- Observable: invalidation lag and dedupe rate are first-class metrics.

### Negative / accepted tradeoffs
- **Redis becomes a correctness dependency.** Pub/Sub is fire-and-forget:
  an instance that misses a message (disconnect) could hold a stale entry
  until reconnect. Mitigations: a **short backstop TTL** on local cache
  (defence in depth), subscriber reconnect with a resync on connect, and
  Redis HA. (If we ever need delivery guarantees, revisit with Redis
  Streams consumer groups — recorded as the upgrade path.)
- A duplicate that arrives *after* the idempotency TTL would re-process;
  TTL must exceed the provider's retry window.
- Ledger TTL is not an audit log — durable billing audit stays in the DB.

### Rollout
- Phase 1: idempotent webhook handler (Stripe first, then PayPal) — pure
  safety win, no behaviour change.
- Phase 2: Pub/Sub invalidation + subscriber in API/engine; keep the
  existing TTL as the backstop.
- Phase 3: reconnect-resync + metrics (ADR-0004); tune TTLs.
- Shares Redis with ADR-0005's completion cache — size/separate by
  keyspace/db.

## Alternatives considered

- **TTL-only (no Pub/Sub).** Simple, but staleness == TTL; too slow for
  seat/limit changes. Rejected (kept only as the backstop).
- **Redis Streams / a real broker (Kafka/NATS) for invalidation.**
  Delivery guarantees and replay, but heavier than warranted for a small
  fan-out invalidation today. Documented as the upgrade path if missed
  messages prove material.
- **Synchronous central entitlement lookup per check (no local cache).**
  Always-correct but adds a network hop to every runtime check —
  violates the latency budget. Rejected.

## References

- ADR-0004 (telemetry), ADR-0005 (shared Redis for LLM cache)
- FinOps agent (issues #81–85)
- Billing: Stripe/PayPal webhooks (see root `CLAUDE.md` Secret Manager)
