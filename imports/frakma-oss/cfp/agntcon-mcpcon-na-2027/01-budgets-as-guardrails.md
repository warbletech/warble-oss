# Budgets as Guardrails: Governing an Autonomous Agent Economy with Guarded Compute Pools
**Event:** AGNTCon + MCPCon North America, 28-29 Apr 2027, Moscone Center SF · **Sessionize:** https://sessionize.com/agntcon-mcpcon-north-america-2027 · **Deadline:** 18 Jan 2027 11:59 PM PST (19 Jan 2027 1:29 PM IST)
**Status:** Draft, not submitted
**Track:** Security, Identity & Control (alt: Agentic Engineering) · **Format:** 25-min session

## Abstract
Autonomous agents don't just call tools, they spend money. Every plan step, sub-agent spawn, retry loop and GPU inference is a purchase decision with no human in the loop. Once agents delegate to other agents, cost becomes a security problem: a runaway loop or a prompt-injected agent can drain a GPU budget the same way it can leak data.

We treat compute as a governed resource on Kubernetes (GKE). Each agent gets an identity and a budget; MCP tool calls and model requests pass through a policy gateway; GPU and model capacity sits in guarded pools with quotas, priority tiers and kill switches. We run [agents in production] agents this way.

We walk through the architecture:
- **Identity and delegation:** a child agent inherits a slice of its parent's budget, never more.
- **Gateway admission control:** each request is priced before it runs.
- **Guarded pools:** ResourceQuotas, PriorityClasses, Kueue-style queueing and autoscaling.
- **FinOps telemetry:** OpenTelemetry cost attributes per agent, task and tenant.
- **Containment:** loops, fan-out storms and prompt-injected spending, including [biggest runaway incident].

Results: [cost reduction %]; anomaly-to-kill in [anomaly-to-kill seconds] seconds.

**Takeaway:** a reference pattern plus open-source configs.

## Benefits to the ecosystem
MCP and A2A standardize tools and communication, but there is no shared practice for spend limits. This talk frames spending as a security boundary built from open parts: Kubernetes, OpenTelemetry, agentgateway / Agent Router.

**Missing:** [agents in production], [biggest runaway incident], [cost reduction %], [anomaly-to-kill seconds].

## Open Responses integration
Model traffic goes through [Open Responses](https://github.com/open-responses/open-responses), a self-hosted, open-source server that speaks the same Responses API as OpenAI's Agents SDK. The agent code stays unchanged: it points `base_url` at Open Responses, which can route to any model provider, whether open-weight models on the guarded GPU pool or hosted APIs. Because every Responses call goes through one endpoint we run ourselves, the policy gateway can price it, apply token limits and the temperature policy, and deny it before it reaches a model.
