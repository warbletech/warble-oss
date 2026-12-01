import { useEffect, useRef, useState, type ReactNode } from "react";
import { Github, ExternalLink, ArrowRight, Star, GitBranch, Globe, BookOpen, Clock, Activity, Menu, X, Code2, Gauge, Network, RefreshCw, Layers, ShieldCheck } from "lucide-react";
import CockpitPortal from "./CockpitPortal";
import MurmurationCanvas from "./MurmurationCanvas";
import ComingSoonPopup from "./ComingSoonPopup";
import VideoSection from "./VideoSection";

/* ─── Copy sources ───
 * Every claim, number and example below comes from the FinOps agents article
 * ("Stop Hand-Labeling Cloud Chaos"), the TechVox FinOps agents script, or
 * copy that is already on frakma.io. Thresholds and the JSON event are
 * illustrative values from the design, not measured results.
 */

const MEMBERSHIP_LINE =
  "Warble Cloud is a Silver Member of the Linux Foundation and the Agentic AI Foundation (AAIF).";

/* ─── Real SVG logos for each tool ─── */
const OpenFaaSLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#4f8ef7" opacity="0.15"/>
    <path d="M30 10 L50 22 L50 38 L30 50 L10 38 L10 22 Z" fill="none" stroke="#4f8ef7" strokeWidth="2.5"/>
    <circle cx="30" cy="30" r="8" fill="#4f8ef7"/>
    <path d="M30 22 L30 18 M38 26 L42 24 M38 34 L42 36 M30 38 L30 42 M22 34 L18 36 M22 26 L18 24" stroke="#4f8ef7" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);

const KubeRayLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#a78bfa" opacity="0.15"/>
    <circle cx="30" cy="30" r="6" fill="#a78bfa"/>
    {[0,60,120,180,240,300].map((deg, i) => {
      const rad = (deg * Math.PI) / 180;
      const x2 = 30 + 16 * Math.cos(rad);
      const y2 = 30 + 16 * Math.sin(rad);
      const cx2 = 30 + 20 * Math.cos(rad);
      const cy2 = 30 + 20 * Math.sin(rad);
      return (
        <g key={i}>
          <line x1="30" y1="30" x2={x2} y2={y2} stroke="#a78bfa" strokeWidth="2" strokeLinecap="round"/>
          <circle cx={cx2} cy={cy2} r="3" fill="#a78bfa"/>
        </g>
      );
    })}
  </svg>
);

const ArgoCDLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#f97316" opacity="0.15"/>
    <circle cx="30" cy="22" r="10" fill="none" stroke="#f97316" strokeWidth="2.5"/>
    <circle cx="30" cy="22" r="4" fill="#f97316"/>
    <path d="M20 38 Q30 28 40 38" fill="none" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M15 44 Q30 32 45 44" fill="none" stroke="#f97316" strokeWidth="2" strokeLinecap="round" opacity="0.5"/>
    <path d="M27 14 L30 10 L33 14" fill="#f97316" stroke="none"/>
  </svg>
);

const KServeLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#3ddc84" opacity="0.15"/>
    <rect x="12" y="18" width="36" height="24" rx="4" fill="none" stroke="#3ddc84" strokeWidth="2.5"/>
    <path d="M20 30 L27 24 L34 30 L41 24" stroke="#3ddc84" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    <circle cx="20" cy="30" r="2" fill="#3ddc84"/>
    <circle cx="34" cy="30" r="2" fill="#3ddc84"/>
    <circle cx="41" cy="24" r="2" fill="#3ddc84"/>
  </svg>
);

const MLflowLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#f43f5e" opacity="0.15"/>
    <path d="M15 42 C15 42 22 20 30 20 C38 20 45 42 45 42" fill="none" stroke="#f43f5e" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M20 42 C20 42 25 28 30 28 C35 28 40 42 40 42" fill="#f43f5e" opacity="0.3"/>
    <circle cx="30" cy="20" r="3.5" fill="#f43f5e"/>
    <line x1="15" y1="42" x2="45" y2="42" stroke="#f43f5e" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);

const AirflowLogo = () => (
  <svg viewBox="0 0 60 60" className="w-8 h-8">
    <rect width="60" height="60" rx="10" fill="#fbbf24" opacity="0.15"/>
    <circle cx="14" cy="30" r="5" fill="#fbbf24"/>
    <circle cx="30" cy="18" r="5" fill="#fbbf24"/>
    <circle cx="46" cy="30" r="5" fill="#fbbf24"/>
    <circle cx="30" cy="42" r="5" fill="#fbbf24"/>
    <line x1="19" y1="30" x2="25" y2="21" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round"/>
    <line x1="35" y1="21" x2="41" y2="30" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round"/>
    <line x1="41" y1="30" x2="35" y2="39" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round"/>
    <line x1="25" y1="39" x2="19" y2="30" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);

/* ─── Stack data ─── */
const STACK = [
  {
    letter: "F", name: "OpenFaaS", color: "#4f8ef7",
    role: "Serverless Functions",
    desc: "Model inference endpoints, webhooks, and event-driven triggers — deployed as functions, scaled automatically.",
    href: "https://openfaas.com",
    Logo: OpenFaaSLogo,
    tag: "faas",
  },
  {
    letter: "R", name: "KubeRay", color: "#a78bfa",
    role: "Distributed Training",
    desc: "Ray clusters on Kubernetes — hyperparameter sweeps, distributed fine-tuning, and GPU spot node utilisation.",
    href: "https://ray.io",
    Logo: KubeRayLogo,
    tag: "kuberay",
  },
  {
    letter: "A", name: "Argo CD", color: "#f97316",
    role: "GitOps Delivery",
    desc: "App-of-apps pattern — the entire platform managed declaratively from a single Git repo. No manual deploys.",
    href: "https://argoproj.github.io/cd",
    Logo: ArgoCDLogo,
    tag: "gitops",
  },
  {
    letter: "K", name: "KServe", color: "#3ddc84",
    role: "Model Serving",
    desc: "Kubernetes-native InferenceService with autoscaling, canary rollouts, and shadow traffic splitting.",
    href: "https://kserve.github.io",
    Logo: KServeLogo,
    tag: "serving",
  },
  {
    letter: "M", name: "MLflow", color: "#f43f5e",
    role: "Experiment Tracking",
    desc: "Model registry, artifact store, and experiment comparison. Every run tracked, every model versioned.",
    href: "https://mlflow.org",
    Logo: MLflowLogo,
    tag: "tracking",
  },
  {
    letter: "A", name: "Airflow", color: "#fbbf24",
    role: "Pipeline Orchestration",
    desc: "Training, promotion, and ingestion DAGs with GitSync. Drift checks can trigger a retrain DAG.",
    href: "https://airflow.apache.org",
    Logo: AirflowLogo,
    tag: "orchestration",
  },
];

/* ─── Blog / case studies ─── */
const BLOGS = [
  {
    tag: "Deep Dive",
    tagColor: "#fbbf24",
    title: "Speculative RAG on Kubernetes: small models draft, a large model verifies",
    summary:
      "How we run Speculative RAG with Reflexion AI on the FRAKMA stack: small specialist models on Groq or Ollama draft candidates and a larger model verifies them. The post shows the setup and how to measure latency and token cost on your own workload.",
    tools: ["RAGPipeline", "ReflexionAgent", "Groq", "Vertex AI", "Ollama"],
    readTime: "9 min",
    href: "/blog/speculative-rag.html",
  },
  {
    tag: "Case Study",
    tagColor: "#3ddc84",
    title: "Closed-Loop LLM Fine-Tuning: From Drift to Production in One DAG",
    summary:
      "How we wired Airflow drift detection → KubeRay QLoRA training → MLflow promotion → KServe canary rollout into a single pipeline, with a promotion gate you control.",
    tools: ["Airflow", "KubeRay", "MLflow", "KServe"],
    readTime: "8 min",
    href: "/blog/closed-loop-llm-finetuning.html",
  },
  {
    tag: "Case Study",
    tagColor: "#a78bfa",
    title: "Running Reflexion AI on FRAKMA: Autonomous Incident Resolution",
    summary:
      "Deploying an Actor/Critic LLM agent stack with three engine variants — Vertex, Groq, and Ollama — using a single WarbleApp CRD manifest. Swap providers without touching application code.",
    tools: ["WarbleApp CRD", "Argo CD", "OpenFaaS", "KServe"],
    readTime: "10 min",
    href: "/blog/reflexion-ai-on-frakma.html",
  },
  {
    tag: "Deep Dive",
    tagColor: "#f97316",
    title: "Multi-Provider LLM Routing with OpenFaaS: Groq, Vertex, and Ollama Behind One Endpoint",
    summary:
      "A single serverless function routes inference requests to the cheapest capable provider. Groq for sub-200ms tasks, Vertex for complex reasoning, Ollama for air-gapped environments.",
    tools: ["OpenFaaS", "KubeRay", "Prometheus"],
    readTime: "6 min",
    href: "/blog/llm-routing-openfaas.html",
  },
  {
    tag: "Tutorial",
    tagColor: "#4f8ef7",
    title: "WarbleApp CRD: One Manifest to Rule Deployment, Service, Ingress, and InferenceService",
    summary:
      "A walkthrough of the warble.io/v1alpha1 operator — how the reconciler works, what resources it creates, and how to wire KServe model serving into a standard application deployment.",
    tools: ["WarbleApp CRD", "KServe", "cert-manager", "NGINX"],
    readTime: "7 min",
    href: "/blog/warbleapp-crd.html",
  },
];

/* ─── Why FinOps agents fail ─── */
const PROBLEMS = [
  { title: "The token bill explodes", body: "Over unlabeled, high-noise telemetry, the agent's prompt fills with garbage context: raw billing exports, Prometheus dumps and a generic prompt." },
  { title: "Engineers stop trusting the agent", body: "Half its cost-saving recommendations break production SLAs or ignore security boundaries." },
  { title: "Manual labeling won't save you", body: "Infrastructure drifts every day and new model weights drop every month. By the time a team hand-tags its anomalies, the architecture has already changed." },
];

/* ─── Labeling functions (examples from the TechVox script) ─── */
const LABELING_FUNCTIONS = [
  { name: "Cost-to-token", body: "Flags inference token burn that spikes, say over 30% (an illustrative threshold), without a matching rise in completed business outcomes." },
  { name: "Idle GPU", body: "Cross-references Kubernetes pod utilization against reserved GPU and node billing." },
  { name: "Security-induced spend", body: "Flags egress or compute surges that line up with anomalous API calls or unauthenticated traffic." },
];

const LF_ADVANTAGES = [
  { title: "Scalability", body: "Once expert judgment is code, telemetry and billing events are labeled programmatically, not one by one." },
  { title: "Denoising", body: "Labeling functions overlap and sometimes disagree. A denoising model weighs their accuracy and correlation and reconciles their votes into one probabilistic label, without a hand-labeled ground-truth dataset." },
  { title: "Flexibility", body: "When your pricing tier, Kubernetes topology or token budget changes, you refactor a function, commit it to Git, and re-run the pipeline." },
];

/* ─── Confidence-scored schema ─── */
const SCHEMA_FIELDS = [
  "A denoised label synthesized from the labeling functions.",
  "An embedding mapping that places the anomaly next to historical operational patterns.",
  "A semantic routing signal that tells the system which agents need to care.",
  "A confidence score baked directly into the metric payload.",
];

const EXAMPLE_EVENT = `{
  "event_id": "finops-2026-8841",
  "resource_ref": "gke-prod/inference-pool-a",
  "metric_type": "token_cost_per_outcome",
  "raw_value": 0.042,
  "embedding_cluster": "bursty_agent_loop_v3",
  "semantic_routing_signal": ["finops_agent", "sre_agent"],
  "hypothesis": "Recursive tool-call retry loop inflating decode tokens",
  "denoised_label": "runaway_inference_waste",
  "confidence_score": 0.91
}`;

/* ─── Confidence-gated execution (article wording) ─── */
const GATES = [
  { band: "≥ 0.85", label: "High-confidence signals", body: "can trigger automated policy checks or pre-approved remediation.", color: "#3ddc84" },
  { band: "0.50–0.84", label: "Mid-confidence signals", body: "route to the Critic/Sovereign agent or a human SRE for verification.", color: "#fbbf24" },
  { band: "below 0.50", label: "Low-confidence noise", body: "is dropped before it ever burns LLM context tokens.", color: "#7a8aa8" },
];

/* ─── The trinity of agents ─── */
const AGENTS = [
  { name: "SRE Agent", color: "#4f8ef7", body: "When a token-burn anomaly maps to an infrastructure bottleneck with high confidence, the SRE Agent forms a remediation hypothesis immediately." },
  { name: "Security Agent", color: "#f43f5e", body: "If the embedding proximity flags anomalous egress or unauthorized model calls, the Security Agent intercepts it before any scaling action fires." },
  { name: "Sovereign Agent", color: "#a78bfa", body: "Sits across both, enforcing policy, budget caps and auditability, so no autonomous loop goes rogue." },
];

const ROUTES = [
  { signal: "Spend spike with a security anomaly vector", to: "Security Agent first" },
  { signal: "Latency plus token bloat vector", to: "SRE and FinOps pipelines, jointly" },
  { signal: "Any autonomous loop", to: "Sovereign Agent: policy, budget caps, auditability" },
];

/* ─── Expert RL loop ─── */
const RL_LOOP = [
  { step: "01", title: "Agent proposes", body: "A hypothesis: right-size a node pool, cache a repetitive prompt path, or throttle a noisy namespace." },
  { step: "02", title: "Expert decides", body: "A senior engineer approves, edits or rejects it." },
  { step: "03", title: "Reward updates policy", body: "The decision is an immediate reward that updates the policy for hypothesis generation and routing." },
  { step: "04", title: "Functions evolve", body: "Recurring overrides become new or refactored labeling functions, and confidence thresholds are recalibrated." },
];

/* ─── Editions ─── */
const EDITIONS = [
  {
    name: "FRAKMA Community Edition",
    licence: "Apache-2.0",
    status: "Going live soon",
    body: "The composable, GitOps-native MLOps and DataOps platform for Kubernetes. A donation to LF AI & Data is planned.",
    color: "#3ddc84",
  },
  {
    name: "FRAKMA-X",
    licence: "AGPL",
    status: "From Warble Cloud",
    body: "Licensed separately from the Community Edition. Ask Warble Cloud for details.",
    color: "#4f8ef7",
  },
];

/* ─── Trust ─── */
const TRUST = [
  { kicker: "Membership", title: "Linux Foundation and AAIF", body: "Warble Cloud (warblecloud, LLC) is a Silver Member of the Linux Foundation and the Agentic AI Foundation. Core Tech Member of the AAIF working groups: Taxonomy & Landscape; Observability & Tracing (Agent State, Context, and Reasoning); Identity & Trust; Governance, Risk & Regulatory; and Agentic Commerce. AAIF Tech Speaker.", link: "AAIF member list", href: "https://aaif.io/members/" },
  { kicker: "Governance", title: "Open governance", body: "Governance, RFCs and Office Hours are public.", link: "warbletech/community", href: "https://github.com/warbletech/community" },
  { kicker: "Security", title: "Report a vulnerability", body: "Email security@warblecloud.com. Please do not open public issues for security problems.", link: "security@warblecloud.com", href: "mailto:security@warblecloud.com" },
];

/* ─── Hero figures (from the design; illustrative) ─── */
const STATS = [
  { value: "≥ 0.85", label: "act or remediate" },
  { value: "0.50–0.84", label: "route to review" },
  { value: "3", label: "agents in the trinity" },
  { value: "Apache-2.0", label: "Community Edition" },
];

const NAV = [
  ["#data-programming", "Data programming"],
  ["#schema", "Schema"],
  ["#gates", "Gates"],
  ["#agents", "Agents"],
  ["#expert-rl", "Expert RL"],
  ["#editions", "Editions"],
] as const;

/* Shared primitives: section eyebrow and heading block */
function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
      {children}
    </div>
  );
}

function SectionHead({ id, eyebrow, title, lead }: { id: string; eyebrow: ReactNode; title: string; lead?: ReactNode }) {
  return (
    <div className="text-center mb-14">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 id={id} className="text-3xl sm:text-4xl font-black text-white mb-3">{title}</h2>
      {lead && <p className="text-[#8898b8] text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">{lead}</p>}
    </div>
  );
}

const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4f8ef7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050810]";

export default function App() {
  const [view, setView] = useState<'landing' | 'cockpit'>('landing');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const menuWasOpen = useRef(false);

  // Mobile menu: move focus into the panel on open, Esc closes it, and focus
  // goes back to the toggle when it closes.
  useEffect(() => {
    if (menuOpen) {
      menuWasOpen.current = true;
      menuPanelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") setMenuOpen(false);
      };
      document.addEventListener("keydown", onKey);
      return () => document.removeEventListener("keydown", onKey);
    }
    if (menuWasOpen.current) {
      menuWasOpen.current = false;
      menuButtonRef.current?.focus();
    }
  }, [menuOpen]);

  if (view === 'cockpit') {
    return <CockpitPortal onBack={() => setView('landing')} />;
  }

  const wordmark = "FRAKMA".split("").map((l, i) => (
    <span key={i} style={{ color: STACK[i]?.color ?? "white" }}>{l}</span>
  ));

  return (
    <div className="min-h-screen bg-[#050810] text-[#c8d4f0] overflow-x-hidden">
      <a href="#main" className={`sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#4f8ef7] focus:text-[#050810] focus:font-semibold ${FOCUS}`}>
        Skip to content
      </a>
      <ComingSoonPopup
        storageKey="frakma-welcome-v1"
        heading="Welcome to Frakma"
        body="Guides for data engineers, data scientists and analysts are being written. The posts below are the ones published so far."
        linkHref="https://warblecloud.com/about"
        linkLabel="About Warble Cloud"
      />

      {/* ── Nav ── */}
      <nav aria-label="Main" className="fixed top-0 left-0 right-0 z-50 border-b border-[#1a2540] bg-[#050810]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <a href="#top" aria-label="FRAKMA, back to top" className={`font-mono font-black tracking-widest text-base rounded ${FOCUS}`}>
            {wordmark}
          </a>
          <div className="flex items-center gap-4 text-sm">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className={`hidden lg:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono rounded ${FOCUS}`}>{label}</a>
            ))}
            <button
              type="button"
              onClick={() => setView('cockpit')}
              className={`hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:text-white hover:bg-red-500/10 transition-all text-xs font-mono font-semibold ${FOCUS}`}
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" /> Cockpit demo (simulated)
            </button>
            <a href="/enterprise.html"
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4f8ef7]/10 border border-[#4f8ef7]/30 hover:border-[#4f8ef7]/70 text-[#4f8ef7] hover:text-white transition-all text-xs font-mono font-semibold ${FOCUS}`}>
              Enterprise
            </a>
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] hover:text-white transition-all text-xs font-mono ${FOCUS}`}>
              <Github className="w-3.5 h-3.5" aria-hidden="true" /> GitHub
            </a>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className={`lg:hidden flex items-center justify-center w-8 h-8 rounded-lg border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] hover:text-white transition-all ${FOCUS}`}
            >
              {menuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div id="mobile-nav" ref={menuPanelRef} className="lg:hidden border-t border-[#1a2540] bg-[#050810]/95 px-6 py-4">
            <ul className="flex flex-col gap-1 text-xs font-mono">
              {[...NAV, ["/enterprise.html", "Enterprise"], ["https://warblecloud.com", "warblecloud.com"]].map(([href, label]) => (
                <li key={href}>
                  <a href={href} onClick={() => setMenuOpen(false)} className={`block py-2 text-[#7a8aa8] hover:text-white transition-colors rounded ${FOCUS}`}>
                    {label}
                  </a>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); setView('cockpit'); }}
                  className={`flex items-center gap-1.5 py-2 text-red-400 hover:text-white transition-colors font-semibold rounded ${FOCUS}`}
                >
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" /> Cockpit demo (simulated)
                </button>
              </li>
            </ul>
          </div>
        )}
      </nav>

      <main id="main">
      {/* ── Hero: data programming for FinOps agents ── */}
      <section id="top" aria-labelledby="hero-heading" className="relative pt-36 pb-24 px-6 text-center overflow-hidden border-b border-[#1a2540]">
        <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[700px] h-[400px] bg-[#4f8ef7] opacity-[0.04] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-40 left-1/3 w-[300px] h-[300px] bg-[#a78bfa] opacity-[0.05] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute inset-0 opacity-40 pointer-events-none" aria-hidden="true">
          <MurmurationCanvas className="w-full h-full" color={0x4f8ef7} />
        </div>

        <div className="relative max-w-5xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#1a2540] text-xs font-mono text-[#4f8ef7] mb-8 bg-[#4f8ef7]/5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3ddc84]" aria-hidden="true" />
            FRAKMA by Warble Cloud · Community Edition going live soon
          </div>

          <p className="text-5xl sm:text-7xl font-black tracking-tight mb-6 leading-none" aria-hidden="true">
            {wordmark}
          </p>

          <h1 id="hero-heading" className="text-3xl sm:text-5xl font-black text-white mb-6 leading-tight max-w-4xl mx-auto">
            Data programming for FinOps agents.
          </h1>

          <p className="text-lg sm:text-xl text-[#8898b8] max-w-3xl mx-auto mb-4 leading-relaxed">
            Throwing an LLM at raw billing exports and Prometheus dumps does not give you intelligence.
            FRAKMA is a composable, GitOps-native MLOps and DataOps platform for Kubernetes that runs the
            pipeline behind focused FinOps and ops agents: labeling functions, a confidence-scored metric schema,
            semantic routing and Expert RL.
          </p>
          <p className="text-sm text-[#7a8aa8] font-mono mb-10 max-w-2xl mx-auto">
            We have been dogfooding FRAKMA internally to power our own Warble Cloud agent trinity. {MEMBERSHIP_LINE}
          </p>

          <dl className="flex flex-wrap items-start justify-center gap-x-8 gap-y-4 mb-3">
            {STATS.map(s => (
              <div key={s.label} className="text-center flex flex-col-reverse">
                <dt className="text-xs font-mono text-[#7a8aa8] mt-0.5">{s.label}</dt>
                <dd className="text-2xl font-black text-white">{s.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11px] font-mono text-[#7a8aa8] mb-10">Thresholds as set out in the design. Illustrative, not measured results.</p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="#data-programming"
              className={`flex items-center gap-2 px-7 py-3 rounded-xl bg-[#4f8ef7] text-[#050810] font-bold text-sm hover:bg-[#6ba3f9] transition-colors shadow-lg shadow-[#4f8ef7]/20 ${FOCUS}`}>
              How it works <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer"
              className={`flex items-center gap-2 px-7 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7]/60 text-[#c8d4f0] font-semibold text-sm transition-all hover:bg-[#4f8ef7]/5 ${FOCUS}`}>
              <Globe className="w-4 h-4" aria-hidden="true" /> warblecloud.com
            </a>
          </div>
        </div>
      </section>

      {/* ── Why FinOps agents fail ── */}
      <section aria-labelledby="problem-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="problem-heading" eyebrow="The problem" title="Your FinOps agent isn't dumb. It's drowning."
            lead="When an agent reasons over unlabeled, high-noise infrastructure telemetry, two things happen, and hand-labeling does not fix either." />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PROBLEMS.map(p => (
              <div key={p.title} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120]">
                <h3 className="font-bold text-white text-base mb-2">{p.title}</h3>
                <p className="text-[#8898b8] text-sm leading-relaxed">{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Data programming: labeling functions ── */}
      <section id="data-programming" aria-labelledby="dp-heading" className="py-24 px-6 border-b border-[#1a2540] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="dp-heading" eyebrow={<><Code2 className="w-3 h-3" aria-hidden="true" /> Data programming</>}
            title="Turn expert judgment into software."
            lead="Instead of labeling data points one by one, domain experts write labeling functions: compact pieces of code that encode rules, heuristics and operational rationales. Each function votes on every event." />

          <h3 className="text-xs font-mono text-[#7a8aa8] uppercase tracking-widest mb-4 text-center">Example labeling functions</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12">
            {LABELING_FUNCTIONS.map(lf => (
              <div key={lf.name} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0a0e1a]">
                <div className="font-mono text-sm text-[#3ddc84] mb-3">lf: {lf.name}</div>
                <p className="text-[#8898b8] text-sm leading-relaxed">{lf.body}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {LF_ADVANTAGES.map(a => (
              <div key={a.title} className="p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] flex gap-4 items-start">
                <div className="w-1 rounded-full self-stretch bg-gradient-to-b from-[#4f8ef7] to-[#a78bfa] shrink-0 opacity-60" />
                <div>
                  <h3 className="font-bold text-white text-sm mb-1">{a.title}</h3>
                  <p className="text-[#7a8aa8] text-sm leading-relaxed">{a.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Confidence-scored metric schema ── */}
      <section id="schema" aria-labelledby="schema-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="schema-heading" eyebrow={<><Layers className="w-3 h-3" aria-hidden="true" /> Metric schema</>}
            title="Put confidence scores on your metrics."
            lead="Most observability stacks treat metrics as binary facts. FRAKMA treats them as probabilistic signals." />
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
            <div className="lg:col-span-2">
              <h3 className="font-bold text-white text-base mb-4">Every FinOps metric entering the agentic layer carries:</h3>
              <ul className="space-y-3">
                {SCHEMA_FIELDS.map((f, i) => (
                  <li key={f} className="flex gap-3 text-sm text-[#8898b8] leading-relaxed">
                    <span className="font-mono text-[#4f8ef7] shrink-0" aria-hidden="true">0{i + 1}</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            <figure className="lg:col-span-3 min-w-0 rounded-2xl border border-[#1a2540] bg-[#0a0e1a] overflow-hidden shadow-2xl shadow-black/40">
              <figcaption className="flex items-center justify-between gap-2 px-5 py-3 border-b border-[#1a2540] bg-[#0c1120] text-xs font-mono text-[#7a8aa8]">
                <span>finops-event.json</span>
                <span className="px-2 py-0.5 rounded-full text-[#fbbf24] bg-[#fbbf24]/10">Example event · illustrative</span>
              </figcaption>
              <pre tabIndex={0} aria-label="Example confidence-scored metric event, JSON" className={`p-5 text-xs sm:text-sm font-mono text-[#c8d4f0] leading-6 overflow-x-auto ${FOCUS}`}><code>{EXAMPLE_EVENT}</code></pre>
            </figure>
          </div>
        </div>
      </section>

      {/* ── Confidence-gated execution ── */}
      <section id="gates" aria-labelledby="gates-heading" className="py-24 px-6 border-b border-[#1a2540] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="gates-heading" eyebrow={<><Gauge className="w-3 h-3" aria-hidden="true" /> Gated execution</>}
            title="The score gates what happens next."
            lead="That confidence score is not a decorative field. It decides whether a signal acts, waits for review, or is dropped." />
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {GATES.map(g => (
              <li key={g.band} className="relative p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(to right, transparent, ${g.color}, transparent)` }} />
                <div className="text-3xl font-black font-mono mb-3" style={{ color: g.color === "#7a8aa8" ? "#c8d4f0" : g.color }}>{g.band}</div>
                <p className="text-sm text-[#8898b8] leading-relaxed"><strong className="text-white">{g.label}</strong> {g.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-center text-[11px] font-mono text-[#7a8aa8]">Thresholds as set out in the design. They are illustrative, not measured results.</p>
        </div>
      </section>

      {/* ── Embedding mapping and semantic routing ── */}
      <section id="agents" aria-labelledby="agents-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="agents-heading" eyebrow={<><Network className="w-3 h-3" aria-hidden="true" /> Semantic routing</>}
            title="One embedding space. Three agents."
            lead="Incident logs, spend anomalies and policy violations map into one shared embedding space. Similar past incidents cluster together, so a misconfigured autoscaler and a prompt-injection token drain land in different neighbourhoods. Vector proximity then decides which agents wake up." />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-10">
            {AGENTS.map(a => (
              <div key={a.name} className="relative p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-px opacity-70" style={{ background: `linear-gradient(to right, transparent, ${a.color}, transparent)` }} />
                <h3 className="font-bold text-base mb-2" style={{ color: a.color === "#f43f5e" ? "#fb7185" : a.color }}>{a.name}</h3>
                <p className="text-[#8898b8] text-sm leading-relaxed">{a.body}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-[#1a2540] bg-[#0a0e1a] p-6">
            <h3 className="text-xs font-mono text-[#7a8aa8] uppercase tracking-widest mb-4">Routing examples</h3>
            <ul className="divide-y divide-[#1a2540]">
              {ROUTES.map(r => (
                <li key={r.signal} className="py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-sm">
                  <span className="text-[#c8d4f0] sm:w-1/2">{r.signal}</span>
                  <ArrowRight className="hidden sm:block w-4 h-4 text-[#4f8ef7] shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[#4f8ef7]"><span className="sr-only">routes to </span>{r.to}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── Expert RL loop ── */}
      <section id="expert-rl" aria-labelledby="rl-heading" className="py-24 px-6 border-b border-[#1a2540] scroll-mt-14">
        <div className="max-w-5xl mx-auto">
          <SectionHead id="rl-heading" eyebrow={<><RefreshCw className="w-3 h-3" aria-hidden="true" /> Expert RL</>}
            title="Expert RL closes the loop."
            lead="Software heuristics get you to production fast. Expert RL keeps you accurate at scale: feedback does not disappear into a Slack thread." />
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {RL_LOOP.map(s => (
              <li key={s.step} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120]">
                <div className="w-10 h-10 rounded-full border-2 border-[#4f8ef7]/40 flex items-center justify-center text-xs font-mono font-bold text-[#4f8ef7] mb-4" aria-hidden="true">{s.step}</div>
                <h3 className="font-bold text-white text-sm mb-2">{s.title}</h3>
                <p className="text-[#8898b8] text-sm leading-relaxed">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-center text-sm text-[#8898b8] max-w-2xl mx-auto">
            The supervision stack keeps getting smarter without manual re-labeling, and it reflects your own engineering standards.
          </p>
        </div>
      </section>

      <VideoSection />

      {/* ── The platform underneath ── */}
      <section id="stack" aria-labelledby="stack-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="stack-heading" eyebrow={<><GitBranch className="w-3 h-3" aria-hidden="true" /> The platform</>}
            title="What runs it."
            lead="Running data programming, embedding maps, semantic routing and Expert RL on Kubernetes means stitching together GitOps, distributed compute, model serving and experiment tracking, without a proprietary black box. FRAKMA wires six open-source projects together for that." />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STACK.map((s) => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer"
                className={`group p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all relative overflow-hidden ${FOCUS}`}>
                <div className="flex items-center gap-3 mb-4">
                  <s.Logo />
                  <div>
                    <h3 className="font-bold text-white text-sm">{s.name}</h3>
                    <div className="text-[10px] font-mono mt-0.5 px-2 py-0.5 rounded-full inline-block" style={{ color: s.color, background: s.color + "15" }}>
                      {s.role}
                    </div>
                  </div>
                </div>
                <p className="text-[#7a8aa8] text-sm leading-relaxed group-hover:text-[#8898b8] transition-colors">{s.desc}</p>
              </a>
            ))}
          </div>
          <div className="mt-8">
            <h3 className="text-center text-[10px] font-mono text-[#7a8aa8] uppercase tracking-widest mb-4">Also included</h3>
            <ul className="flex flex-wrap justify-center gap-2">
              {["GKE", "cert-manager", "NGINX Ingress", "Prometheus", "Grafana", "OpenTofu IaC", "WarbleApp CRD", "Ollama (GPU spot)", "Bitnami PostgreSQL"].map(t => (
                <li key={t} className="px-3 py-1.5 rounded-lg border border-[#1a2540] text-xs text-[#7a8aa8] bg-[#0c1120] font-mono">{t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── Editions ── */}
      <section id="editions" aria-labelledby="editions-heading" className="py-24 px-6 border-b border-[#1a2540] scroll-mt-14">
        <div className="max-w-5xl mx-auto">
          <SectionHead id="editions-heading" eyebrow={<><Star className="w-3 h-3" aria-hidden="true" /> Editions</>}
            title="Two editions, two licences." />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
            {EDITIONS.map(e => (
              <div key={e.name} className="relative p-7 rounded-2xl border border-[#1a2540] bg-[#0c1120] overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(to right, transparent, ${e.color}, transparent)` }} />
                <h3 className="font-black text-white text-xl mb-3">{e.name}</h3>
                <div className="flex flex-wrap gap-2 mb-4">
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full" style={{ color: e.color, background: e.color + "15" }}>Licence: {e.licence}</span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full border border-[#1a2540] text-[#8898b8]">{e.status}</span>
                </div>
                <p className="text-[#8898b8] text-sm leading-relaxed">{e.body}</p>
              </div>
            ))}
          </div>

          {/* Managed service: copy and price unchanged from the current site */}
          <div className="relative rounded-2xl border border-[#4f8ef7]/20 bg-[#0c1628] px-8 py-10 overflow-hidden text-center">
            <div className="absolute inset-0 bg-gradient-to-br from-[#4f8ef7]/5 via-transparent to-[#a78bfa]/5 pointer-events-none" />
            <div className="relative">
              <Eyebrow>Enterprise</Eyebrow>
              <h3 className="text-2xl sm:text-3xl font-black text-white mb-4">
                Need FRAKMA deployed and managed for you?
              </h3>
              <p className="text-[#8898b8] max-w-lg mx-auto mb-8 leading-relaxed text-sm">
                We handle cluster setup, GitOps wiring, agent deployment, and ongoing support — starting at <span className="text-white font-semibold">$5,000/month</span>. Talk directly to Avinash Patil, the founder.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <a href="/enterprise.html"
                  className={`flex items-center gap-2 px-7 py-3 rounded-xl bg-[#4f8ef7] text-[#050810] font-bold text-sm hover:bg-[#6ba3f9] transition-colors shadow-lg shadow-[#4f8ef7]/20 ${FOCUS}`}>
                  View plans & pricing
                </a>
                <a href="mailto:avinash@warblecloud.com?subject=FRAKMA Enterprise Enquiry"
                  className={`flex items-center gap-2 px-7 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7]/60 text-[#c8d4f0] font-semibold text-sm transition-all hover:bg-[#4f8ef7]/5 ${FOCUS}`}>
                  avinash@warblecloud.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Membership and trust ── */}
      <section id="trust" aria-labelledby="trust-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18] scroll-mt-14">
        <div className="max-w-5xl mx-auto">
          <SectionHead id="trust-heading" eyebrow={<><ShieldCheck className="w-3 h-3" aria-hidden="true" /> Trust</>}
            title="A flock, not a black box." />
          <ul className="flex flex-wrap justify-center gap-3 mb-10" aria-label="Memberships">
            {["Linux Foundation", "Agentic AI Foundation (AAIF)"].map(org => (
              <li key={org} className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#c8d4f0]/30 bg-[#0c1120] text-sm">
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#c8d4f0]">Silver Member</span>
                <span className="text-[#1a2540]" aria-hidden="true">|</span>
                <span className="font-semibold text-white">{org}</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {TRUST.map(t => (
              <div key={t.title} className="p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] flex gap-4 items-start">
                <div className="w-1 rounded-full self-stretch bg-gradient-to-b from-[#4f8ef7] to-[#a78bfa] shrink-0 opacity-60" />
                <div>
                  <div className="text-[10px] font-mono text-[#4f8ef7] uppercase tracking-widest mb-1">{t.kicker}</div>
                  <h3 className="font-bold text-white text-sm mb-1">{t.title}</h3>
                  <p className="text-[#7a8aa8] text-sm leading-relaxed">
                    {t.body}{" "}
                    <a href={t.href} target="_blank" rel="noopener noreferrer" className={`text-[#4f8ef7] underline underline-offset-2 hover:text-white rounded ${FOCUS}`}>{t.link}</a>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Engineering notes ── */}
      <section id="blog" aria-labelledby="blog-heading" className="py-24 px-6 border-b border-[#1a2540] scroll-mt-14">
        <div className="max-w-6xl mx-auto">
          <SectionHead id="blog-heading" eyebrow={<><BookOpen className="w-3 h-3" aria-hidden="true" /> Engineering notes</>}
            title="FRAKMA in practice." />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {BLOGS.map((post) => (
              <a key={post.title} href={post.href}
                className={`group flex flex-col p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all ${FOCUS}`}>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full" style={{ color: post.tagColor, background: post.tagColor + "15" }}>
                    {post.tag}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-mono text-[#7a8aa8]">
                    <Clock className="w-3 h-3" aria-hidden="true" /> {post.readTime}
                  </span>
                </div>
                <h3 className="font-bold text-white text-sm leading-snug mb-3 flex-1">{post.title}</h3>
                <p className="text-[#7a8aa8] text-xs leading-relaxed">{post.summary}</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ── Call to action: Warble Cloud ── */}
      <section aria-labelledby="cta-heading" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-4xl mx-auto text-center">
          <Eyebrow><Globe className="w-3 h-3" aria-hidden="true" /> Warble Cloud</Eyebrow>
          <h2 id="cta-heading" className="text-3xl sm:text-4xl font-black text-white mb-4">Stop hand-labeling chaos. Start encoding intelligence.</h2>
          <p className="text-[#8898b8] mb-10 max-w-xl mx-auto leading-relaxed">
            Warble Cloud builds the agents that run on FRAKMA.
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10 text-left">
            {[
              { name: "Starling MCP", desc: "MCP server that lets AI agents read Kubernetes cluster state with scoped, auditable access.", color: "#3ddc84" },
              { name: "Reflexion AI", desc: "Diagnoses incidents and drafts the fix in your VPC. Shadow mode is on by default; people approve changes.", color: "#4f8ef7" },
              { name: "Murmuration", desc: "Fixed-price architecture advisory that ends in a written plan.", color: "#a78bfa" },
            ].map(p => (
              <li key={p.name} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120]">
                <h3 className="font-bold text-sm mb-2" style={{ color: p.color }}>{p.name}</h3>
                <p className="text-xs text-[#8898b8] leading-relaxed">{p.desc}</p>
              </li>
            ))}
          </ul>
          <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer"
            className={`inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-[#4f8ef7] text-[#050810] font-bold text-sm hover:bg-[#6ba3f9] transition-colors shadow-lg shadow-[#4f8ef7]/20 ${FOCUS}`}>
            Visit warblecloud.com <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>
      </main>

      {/* ── Footer ── */}
      <footer className="py-10 px-6 bg-[#080d18]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6 text-xs font-mono text-[#7a8aa8]">
          <div className="flex flex-wrap items-center justify-center gap-4">
            <span className="font-black tracking-widest text-sm" aria-label="FRAKMA">{wordmark}</span>
            <span className="text-[#1a2540]" aria-hidden="true">|</span>
            <span>Community Edition: Apache-2.0</span>
            <span className="text-[#1a2540]" aria-hidden="true">|</span>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer" className={`hover:text-white transition-colors rounded ${FOCUS}`}>
              by Warble Cloud
            </a>
          </div>
          <div className="flex items-center gap-5">
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className={`flex items-center gap-1.5 hover:text-white transition-colors rounded ${FOCUS}`}>
              <Github className="w-3.5 h-3.5" aria-hidden="true" /> github.com/warbletech
            </a>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer"
              className={`flex items-center gap-1 hover:text-white transition-colors rounded ${FOCUS}`}>
              warblecloud.com <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
