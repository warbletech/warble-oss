# Kill Switch in 5 Minutes: Watching a Budget-Guarded Agent Get Cut Off Live
**Event:** AGNTCon + MCPCon North America, 28-29 Apr 2027, Moscone Center SF · **Sessionize:** https://sessionize.com/agntcon-mcpcon-north-america-2027 · **Deadline:** 18 Jan 2027 11:59 PM PST (19 Jan 2027 1:29 PM IST)
**Status:** Draft, not submitted
**Track:** Security, Identity & Control · **Format:** Live Demo, 5 min

## Abstract
We give an agent a task, a budget and access to a GPU pool, then push it into a runaway loop and a fan-out storm. Live, you'll see the gateway price each MCP call and model request before it runs, cut off child-agent spend, the guarded pool send work to a lower-priority queue, and the kill switch stop the agent mid-loop. OpenTelemetry cost spans show where the money went. Everything is open source on Kubernetes, and the repo is provided.

**Takeaway:** spend limits enforced at request time, not on next month's bill.

## Description
Autonomous agents fail expensively. A loop that never ends, a planner that spawns more children than it should, or a tool call that retries forever does not show up as an outage. It shows up as a bill weeks later. Most teams watch spend after the fact, through dashboards and invoices, when the money is already gone.

This live demo turns spend into a control instead of a report. One agent gets a task, a per-agent budget, an identity and access to a shared GPU pool on Kubernetes. Every MCP tool call and model request goes through a policy gateway that estimates the cost before forwarding it, and denies the call once the budget is spent. The pool is guarded with ResourceQuotas, PriorityClasses and Kueue, so a misbehaving agent can't starve the other workloads.

Then we break it on purpose, in front of the audience:
1. **Runaway loop.** The agent retries a failing tool in a tight loop. The gateway counts spend in real time and blocks further calls once the agent goes over budget.
2. **Fan-out storm.** The agent spawns child agents. Each child gets its budget from the parent's, so the total can never exceed the parent's limit, and the extra children are denied.
3. **Pool pressure.** GPU jobs from the over-budget agent are moved to a lower-priority queue, and higher-priority work keeps running.
4. **Kill switch.** One policy change stops the agent mid-loop, and the stop is recorded in the audit log.

Throughout, OpenTelemetry spans carry cost attributes (agent, tool, model, tokens, estimated cost), so the audience can trace every dollar back to the call that spent it.

## Demo flow (5 min)
- 0:00–0:45 · Setup: the agent, its budget, the gateway and the guarded pool
- 0:45–2:00 · Runaway loop gets blocked at the budget limit
- 2:00–3:00 · Fan-out storm gets capped by the inherited budget
- 3:00–4:00 · Pool pressure moves work to a lower-priority queue, then the kill switch stops the agent
- 4:00–5:00 · Trace view showing where the spend went, plus the repo link

## Audience
Platform engineers, SREs and agent developers who run agents with real tool and GPU access and want hard spend limits without writing a custom control plane.

## Benefits to the ecosystem
- A reproducible, open-source pattern for spend limits enforced at request time, for MCP and model traffic
- Shows how standard Kubernetes primitives (quotas, priority, Kueue) apply to agent workloads
- Suggests OpenTelemetry cost attributes that other agent frameworks can adopt
- Vendor-neutral: every component is open source, and the repo is shared afterwards

## Open source projects used
Kubernetes, Kueue, OpenTelemetry, Open Responses (self-hosted Responses API), an MCP-compatible policy gateway (for example agentgateway), and Prometheus/Grafana for the trace view.

## Open Responses integration
Model traffic goes through [Open Responses](https://github.com/open-responses/open-responses), a self-hosted, open-source server that speaks the same Responses API as OpenAI's Agents SDK. The agent code stays unchanged: it points `base_url` at Open Responses, which can route to any model provider, whether open-weight models on the guarded GPU pool or hosted APIs. Because every Responses call goes through one endpoint we run ourselves, the policy gateway can price it, apply token limits and the temperature policy, and deny it before it reaches a model.

**Missing / note:** the demo repo must exist and work end to end before submitting: [demo repo URL].
