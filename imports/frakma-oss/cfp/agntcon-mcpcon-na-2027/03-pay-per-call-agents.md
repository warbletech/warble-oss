# Pay-Per-Call Agents: Governing a 10+ Agent Economy with Wasm Profiles, Token Limits and HTTP 402
**Event:** AGNTCon + MCPCon North America, 28-29 Apr 2027, Moscone Center SF · **Sessionize:** https://sessionize.com/agntcon-mcpcon-north-america-2027 · **Deadline:** 18 Jan 2027 11:59 PM PST (19 Jan 2027 1:29 PM IST)
**Status:** Draft, not submitted
**Track:** Agentic Engineering · **Format:** 25-min session

## Abstract
Avirka runs more than ten ([number of Avirka agents]) autonomous agents. Each is a WebAssembly component with its own profile that sets allowed tools, token limits, model and temperature, and a spend budget. External agents can use Avirka's capabilities, but every call has a price: an unpaid request gets HTTP 402 Payment Required, the caller settles through Stripe usage-based payment methods, and retries with proof of payment.

We cover:
- the Wasm sandbox that limits each agent;
- token limits and temperature enforced per profile, not per prompt;
- 402 metering that turns agent-to-agent calls into an auditable market;
- what broke at scale: [402/Stripe results].

**Takeaway:** a pattern for letting outside agents in without giving them free rein over your compute.

**Missing:** [number of Avirka agents], [402/Stripe results].

## Open Responses integration
Model traffic goes through [Open Responses](https://github.com/open-responses/open-responses), a self-hosted, open-source server that speaks the same Responses API as OpenAI's Agents SDK. The agent code stays unchanged: it points `base_url` at Open Responses, which can route to any model provider, whether open-weight models on the guarded GPU pool or hosted APIs. Because every Responses call goes through one endpoint we run ourselves, the policy gateway can price it, apply token limits and the temperature policy, and deny it before it reaches a model.
