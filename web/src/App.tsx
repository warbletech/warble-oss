import { useEffect, useRef, useState } from "react";
import { Github, ExternalLink, Terminal, ArrowRight, Star, GitBranch, Globe, BookOpen, Clock, Activity, Menu, X } from "lucide-react";
import CockpitPortal from "./CockpitPortal";
import MurmurationCanvas from "./MurmurationCanvas";
import TerminalTyping from "./TerminalTyping";
import ComingSoonPopup from "./ComingSoonPopup";

const PARTNER_LINE =
  "Warble Cloud is a Silver Member of the Linux Foundation and the Agentic AI Foundation (AAIF). Core Tech Member of the AAIF working groups: Taxonomy & Landscape; Observability & Tracing (Agent State, Context, and Reasoning); Identity & Trust; Governance, Risk & Regulatory; and Agentic Commerce. AAIF Tech Speaker.";

const TERMINAL_LINES = [
  "helm install argocd argo/argo-cd -n argocd",
  "kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd",
  "argocd: openfaas, kuberay, kserve, mlflow, airflow syncing",
  "kubectl apply -f operator/api/v1alpha1/example-warbleapp.yaml",
];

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

/* ─── Vision principles ─── */
const PRINCIPLES = [
  {
    icon: "⚙️",
    title: "Everything is code",
    body: "Infrastructure, DAGs, model configs, ingress rules — all in Git. If it isn't in a PR, it doesn't exist.",
  },
  {
    icon: "🔁",
    title: "Closed-loop MLOps",
    body: "Data drifts, Airflow detects it, KubeRay retrains, MLflow registers the model and KServe serves it. You decide which steps need a human approval.",
  },
  {
    icon: "📦",
    title: "Kubernetes-native, not Kubernetes-bolted",
    body: "CRD-first design. WarbleApp, InferenceService, RayCluster — your ML stack speaks the same API as your apps.",
  },
  {
    icon: "🔓",
    title: "Open source community edition",
    body: "The FRAKMA community edition is Apache-2.0, and is planned for donation to LF AI & Data — no BSL switcheroos. FRAKMA-X is the enterprise edition under a commercial licence. The community stack is yours to fork and run on-prem.",
  },
  {
    icon: "☁️",
    title: "Cloud-agnostic by default",
    body: "Tested on AKS and GKE; EKS is in testing. Bring your own GPU spot nodes. Azure Blob or S3 for artifacts. Your cluster, your rules.",
  },
  {
    icon: "🧩",
    title: "Composable, not monolithic",
    body: "Use all six components or just two. Each tool is a Helm release — swap, extend, or skip any layer.",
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
  {
    tag: "Deep Dive",
    tagColor: "#f43f5e",
    title: "MLflow on Kubernetes: Shared PostgreSQL, Azure Blob Artifacts, and Wildcard TLS",
    summary:
      "Moving from bundled PostgreSQL to a shared warble-system cluster database, wiring Azure Blob artifact storage, and securing the tracker behind basic-auth nginx ingress with a cert-manager wildcard cert.",
    tools: ["MLflow", "cert-manager", "NGINX", "Azure Blob"],
    readTime: "5 min",
    href: "/blog/mlflow-kubernetes.html",
  },
  {
    tag: "Tutorial",
    tagColor: "#fbbf24",
    title: "Airflow 3 on AKS: KubernetesExecutor, GitSync DAGs, and Zero Bundled Dependencies",
    summary:
      "Upgrading from Airflow 2.9 to 3.x, removing the bundled PostgreSQL in favour of the shared cluster DB, disabling Helm hooks, and writing your first drift-detection DAG with a KubeRay sensor.",
    tools: ["Airflow", "KubeRay", "MLflow", "Azure Blob"],
    readTime: "9 min",
    href: "/blog/airflow-3-aks.html",
  },
];

/* ─── OSS inspirations ─── */
const INSPIRATIONS = [
  { name: "Kubeflow", why: "Proved ML workloads belong on Kubernetes — we took the idea, dropped the complexity.", href: "https://kubeflow.org" },
  { name: "MLOps.community", why: "The practitioners who run production ML taught us what matters and what is just slides.", href: "https://mlops.community" },
  { name: "The Twelve-Factor App", why: "Config in env, processes stateless, logs as streams — timeless principles that still apply to ML services.", href: "https://12factor.net" },
  { name: "OpenFaaS PLONK stack", why: "Alex Ellis showed that Prometheus + Linkerd + OpenFaaS + NATS + Kubernetes is a complete platform. FRAKMA is our ML answer to PLONK.", href: "https://openfaas.com" },
  { name: "Argo Project", why: "GitOps is not a buzzword — Argo CD proved you can run production Kubernetes without ever touching kubectl in anger.", href: "https://argoproj.github.io" },
  { name: "Ray / Anyscale", why: "Distributed Python done right. KubeRay brought it to Kubernetes clusters we already run.", href: "https://ray.io" },
];

/* ─── Pipeline steps ─── */
const PIPELINE = [
  { label: "Data Ingest", sublabel: "Airflow DAG", color: "#fbbf24" },
  { label: "Embeddings", sublabel: "Ollama / nomic", color: "#a78bfa" },
  { label: "Train / Tune", sublabel: "KubeRay RayJob", color: "#a78bfa" },
  { label: "Registry", sublabel: "MLflow + Azure Blob", color: "#f43f5e" },
  { label: "Serve", sublabel: "KServe InferenceService", color: "#3ddc84" },
  { label: "Monitor", sublabel: "Prometheus + Grafana", color: "#4f8ef7" },
];

const QUICKSTART = `# 1. Bootstrap Argo CD
kubectl apply -f k8s/namespaces/namespaces.yaml
helm install argocd argo/argo-cd -n argocd \\
  -f platform/argocd/values.yaml

# 2. Apply app-of-apps — Argo CD takes over from here
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd

# 3. Deploy your first model with the WarbleApp CRD
kubectl apply -f operator/api/v1alpha1/example-warbleapp.yaml`;

/* ─── Value props (founder positioning) ─── */
const VALUE_PROPS = [
  { title: "For data engineers", body: "Airflow pipelines with GitSync, OpenFaaS functions for events and webhooks, and Argo CD keeping the whole platform declarative in Git." },
  { title: "For data scientists", body: "KubeRay for distributed training and tuning, MLflow for experiments and the model registry, KServe for serving with canary rollouts." },
  { title: "For analysts", body: "Models and results served from a stack you can trace end to end, from ingest to registry to endpoint." },
  { title: "Your cluster, your bill", body: "Tested on AKS and GKE, with EKS and on-prem in testing. The FRAKMA community edition is Apache-2.0, with no per-job platform fees: you pay only for compute and storage." },
];

/* ─── The three Warble brands ─── */
const BRANDS = [
  { name: "WarbleCloud.com", pillar: "Scalable Infrastructure", line: "The bedrock of your operations. For business leaders.", href: "https://warblecloud.com", current: false },
  { name: "WarbleCloud.ai", pillar: "Intelligent Innovation", line: "The brain of the operation. For AI and platform teams.", href: "https://warblecloud.ai", current: false },
  { name: "Frakma.io", pillar: "Specialized Engineering", line: "The technical edge. For data teams.", href: "https://frakma.io", current: true },
];

/* ─── Trust ─── */
const TRUST = [
  { kicker: "Membership", title: "Linux Foundation and AAIF", body: "Warble Cloud (warblecloud, LLC) is a Silver Member of the Linux Foundation and the Agentic AI Foundation. Core Tech Member of the AAIF working groups: Taxonomy & Landscape; Observability & Tracing (Agent State, Context, and Reasoning); Identity & Trust; Governance, Risk & Regulatory; and Agentic Commerce. AAIF Tech Speaker.", link: "AAIF member list", href: "https://aaif.io/members/" },
  { kicker: "Licence", title: "Community edition Apache-2.0", body: "The FRAKMA community edition is Apache-2.0, and is planned for donation to LF AI & Data. FRAKMA-X is the enterprise edition under a commercial licence. Governance, RFCs and Office Hours are public.", link: "warbletech/community", href: "https://github.com/warbletech/community" },
  { kicker: "Plan · not yet filed", title: "A neutral long-term home", body: "We plan to file for the CNCF Sandbox in January 2027 so the project does not depend on one company. FRAKMA is not a CNCF project today.", link: "", href: "" },
  { kicker: "Security", title: "Report a vulnerability", body: "Email security@warblecloud.com. Please do not open public issues for security problems.", link: "security@warblecloud.com", href: "mailto:security@warblecloud.com" },
];

/* ─── Stat pills ─── */
const STATS = [
  { value: "6", label: "OSS tools" },
  { value: "Git", label: "source of truth" },
  { value: "Apache-2.0", label: "community edition" },
  { value: "AKS · GKE", label: "tested clouds" },
];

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

  return (
    <div className="min-h-screen bg-[#050810] text-[#c8d4f0] overflow-x-hidden">
      <ComingSoonPopup
        storageKey="frakma-welcome-v1"
        heading="Welcome to Frakma"
        body="Guides for data engineers, data scientists and analysts are being written. The posts below are the ones published so far."
        linkHref="https://warblecloud.com/about"
        linkLabel="About Warble Cloud"
      />

      {/* ── Nav ── */}
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-[#1a2540] bg-[#050810]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <span className="font-mono font-black text-white tracking-widest text-base">
            {"FRAKMA".split("").map((l, i) => (
              <span key={i} style={{ color: STACK[i]?.color ?? "white" }}>{l}</span>
            ))}
          </span>
          <div className="flex items-center gap-4 text-sm">
            <a href="#vision" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">Vision</a>
            <a href="#stack" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">Stack</a>
            <a href="#pipeline" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">Pipeline</a>
            <a href="#blog" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">Blog</a>
            <a href="#quickstart" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">Quickstart</a>
            <button 
              onClick={() => setView('cockpit')}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:text-white hover:bg-red-500/10 transition-all text-xs font-mono font-semibold"
            >
              <Activity className="w-3.5 h-3.5" /> Cockpit demo (simulated)
            </button>
            <a href="https://warblecloud.com/about" className="hidden sm:block text-[#7a8aa8] hover:text-white transition-colors text-xs font-mono">About</a>
            <a href="/enterprise.html"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4f8ef7]/10 border border-[#4f8ef7]/30 hover:border-[#4f8ef7]/70 text-[#4f8ef7] hover:text-white transition-all text-xs font-mono font-semibold">
              Enterprise
            </a>
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] hover:text-white transition-all text-xs font-mono">
              <Github className="w-3.5 h-3.5" /> GitHub
            </a>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="sm:hidden flex items-center justify-center w-8 h-8 rounded-lg border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] hover:text-white transition-all"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div
            id="mobile-nav"
            ref={menuPanelRef}
            className="sm:hidden border-t border-[#1a2540] bg-[#050810]/95 px-6 py-4"
          >
            <ul className="flex flex-col gap-1 text-xs font-mono">
              {[
                ["#vision", "Vision"],
                ["#stack", "Stack"],
                ["#pipeline", "Pipeline"],
                ["#blog", "Blog"],
                ["#quickstart", "Quickstart"],
                ["https://warblecloud.com/about", "About"],
                ["/enterprise.html", "Enterprise"],
              ].map(([href, label]) => (
                <li key={href}>
                  <a
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    className="block py-2 text-[#7a8aa8] hover:text-white transition-colors"
                  >
                    {label}
                  </a>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); setView('cockpit'); }}
                  className="flex items-center gap-1.5 py-2 text-red-400 hover:text-white transition-colors font-semibold"
                >
                  <Activity className="w-3.5 h-3.5" /> Cockpit demo (simulated)
                </button>
              </li>
            </ul>
          </div>
        )}
      </nav>

      {/* ── Hero ── */}
      <section className="relative pt-36 pb-24 px-6 text-center overflow-hidden">
        {/* glow blobs */}
        <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[700px] h-[400px] bg-[#4f8ef7] opacity-[0.04] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-40 left-1/3 w-[300px] h-[300px] bg-[#a78bfa] opacity-[0.05] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute inset-0 opacity-40 pointer-events-none">
          <MurmurationCanvas className="w-full h-full" color={0x4f8ef7} />
        </div>

        <div className="relative max-w-5xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#1a2540] text-xs font-mono text-[#4f8ef7] mb-8 bg-[#4f8ef7]/5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3ddc84] animate-pulse" />
            For data engineers, data scientists &amp; analysts · Community edition Apache-2.0
          </div>

          <div className="flex justify-center mb-8">
            <div className="relative w-48 h-48 sm:w-64 sm:h-64 rounded-full overflow-hidden border-4 border-[#1a2540] shadow-[0_0_50px_rgba(79,142,247,0.3)] animate-in zoom-in duration-1000">
              <img src="/cockpit_logo.jpg" alt="" aria-hidden="true" className="w-full h-full object-cover hover:scale-110 transition-transform duration-700" />
            </div>
          </div>

          <h1 className="text-7xl sm:text-8xl font-black text-white tracking-tight mb-4 leading-none">
            {"FRAKMA".split("").map((l, i) => (
              <span key={i} style={{ color: STACK[i]?.color ?? "white" }}
                className="inline-block hover:scale-110 transition-transform cursor-default">{l}</span>
            ))}
          </h1>

          <p className="text-base text-[#7a8aa8] font-mono mb-3 tracking-widest">
            OpenFaaS · KubeRay · Argo CD · KServe · MLflow · Airflow
          </p>

          <p className="text-2xl sm:text-3xl font-black text-white mb-4">
            The technical edge.
          </p>

          <p className="text-lg sm:text-xl text-[#8898b8] max-w-2xl mx-auto mb-4 leading-relaxed">
            Frakma is Warble Cloud&apos;s dedicated ML/LLM Ops hub. The FRAKMA community edition is open source under Apache-2.0 and runs
            OpenFaaS, KubeRay, Argo CD, KServe, MLflow, and Airflow on Kubernetes. Deploy on EKS, AKS,
            GKE, or your own data center, and pay only for compute and storage. FRAKMA-X is the enterprise edition under a commercial licence.
          </p>
          <p className="text-sm text-[#7a8aa8] font-mono mb-8">
            {PARTNER_LINE}
          </p>

          {/* stat row */}
          <div className="flex flex-wrap items-center justify-center gap-6 mb-10">
            {STATS.map(s => (
              <div key={s.label} className="text-center">
                <div className="text-2xl font-black text-white">{s.value}</div>
                <div className="text-xs font-mono text-[#7a8aa8] mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href="https://play.frakma.io" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-7 py-3 rounded-xl bg-[#4f8ef7] text-white font-bold text-sm hover:bg-[#3b7be6] transition-colors shadow-lg shadow-[#4f8ef7]/20">
              <Globe className="w-4 h-4" /> Try play.frakma.io <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-7 py-3 rounded-xl bg-white text-[#050810] font-bold text-sm hover:bg-[#e2e8f0] transition-colors shadow-lg shadow-white/5">
              <Github className="w-4 h-4" /> View on GitHub
            </a>
            <a href="#quickstart"
              className="flex items-center gap-2 px-7 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7]/60 text-[#c8d4f0] font-semibold text-sm transition-all hover:bg-[#4f8ef7]/5">
              <Terminal className="w-4 h-4" /> Quickstart <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* ── Terminal ── */}
      <section className="px-6 pb-16 -mt-8" aria-label="Quickstart preview">
        <div className="max-w-2xl mx-auto rounded-2xl border border-[#1a2540] bg-[#0c1120] p-5 text-left text-[#c8d4f0]">
          <TerminalTyping lines={TERMINAL_LINES} title="frakma · quickstart" />
        </div>
      </section>

      {/* ── Logo strip ── */}
      <section className="py-10 px-6 border-y border-[#1a2540] bg-[#080d18]">
        <div className="max-w-5xl mx-auto">
          <p className="text-center text-[10px] font-mono text-[#7a8aa8] uppercase tracking-widest mb-8">
            Built on the shoulders of these outstanding open-source projects
          </p>
          <div className="flex flex-wrap justify-center items-center gap-8">
            {STACK.map(s => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer"
                className="flex flex-col items-center gap-2 group opacity-50 hover:opacity-100 transition-opacity">
                <s.Logo />
                <span className="text-[10px] font-mono text-[#7a8aa8] group-hover:text-white transition-colors">{s.name}</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ── Value props ── */}
      <section id="edge" className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-4xl font-black text-white mb-4">Built for data teams</h2>
            <p className="text-[#8898b8] max-w-2xl mx-auto leading-relaxed">
              Research is our core. FRAKMA turns data problems into running ML/LLM capabilities
              through a methodical approach: methodical learning at Formula speed.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {VALUE_PROPS.map(v => (
              <div key={v.title} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120]">
                <h3 className="font-bold text-white text-sm mb-2">{v.title}</h3>
                <p className="text-[#8898b8] text-sm leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 p-6 rounded-2xl border border-[#4f8ef7]/30 bg-[#4f8ef7]/5 text-center">
            <p className="text-white font-bold mb-2">See it running at play.frakma.io</p>
            <p className="text-[#8898b8] text-sm mb-4">
              Demo on GKE (warble-byok): Qdrant, reflexion-engine, Phoenix tracing, and warble-cli.
            </p>
            <a href="https://play.frakma.io" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-[#4f8ef7] hover:text-white font-mono text-sm">
              Open the demo <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* ── Warble brands ── */}
      <section className="py-12 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-6xl mx-auto">
          <p className="text-center text-[10px] font-mono text-[#7a8aa8] uppercase tracking-widest mb-6">
            One team, three brands · {PARTNER_LINE}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {BRANDS.map(b => (
              <a key={b.name} href={b.href}
                className={`p-5 rounded-2xl border transition-colors ${b.current ? "border-[#4f8ef7]/60 bg-[#4f8ef7]/5" : "border-[#1a2540] hover:border-[#4f8ef7]/40"}`}>
                <div className="text-white font-bold text-sm">{b.name}</div>
                <div className="text-[#4f8ef7] font-mono text-xs mt-1">{b.pillar}</div>
                <div className="text-[#8898b8] text-sm mt-2">{b.line}</div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ── Vision / OSS principles ── */}
      <section id="vision" className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <Star className="w-3 h-3" /> OSS Vision
            </div>
            <h2 className="text-4xl font-black text-white mb-4">
              ML infrastructure should not be a moat.
            </h2>
            <p className="text-[#8898b8] max-w-2xl mx-auto leading-relaxed">
              Every company building on ML deserves production-grade tooling without a six-figure
              platform team or a proprietary vendor lock-in. FRAKMA is our answer.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PRINCIPLES.map(p => (
              <div key={p.title} className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-colors group">
                <div className="text-2xl mb-3">{p.icon}</div>
                <h3 className="font-bold text-white text-sm mb-2">{p.title}</h3>
                <p className="text-[#7a8aa8] text-sm leading-relaxed group-hover:text-[#8898b8] transition-colors">{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Stack breakdown with logos ── */}
      <section id="stack" className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <GitBranch className="w-3 h-3" /> The Stack
            </div>
            <h2 className="text-4xl font-black text-white mb-3">Six tools. One platform.</h2>
            <p className="text-[#7a8aa8] font-mono text-sm">Six established open-source projects, wired together to cover the ML lifecycle.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STACK.map((s) => (
              <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer"
                className="group p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all relative overflow-hidden">
                {/* subtle glow on hover */}
                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                  style={{ background: `radial-gradient(ellipse at top left, ${s.color}08 0%, transparent 60%)` }} />

                <div className="flex items-start justify-between mb-5 relative">
                  <div className="flex items-center gap-3">
                    <s.Logo />
                    <div>
                      <div className="font-bold text-white text-sm">{s.name}</div>
                      <div className="text-[10px] font-mono mt-0.5 px-2 py-0.5 rounded-full inline-block"
                        style={{ color: s.color, background: s.color + "15" }}>
                        {s.role}
                      </div>
                    </div>
                  </div>
                  <span className="text-3xl font-black font-mono opacity-20 group-hover:opacity-40 transition-opacity"
                    style={{ color: s.color }}>{s.letter}</span>
                </div>

                <p className="text-[#7a8aa8] text-sm leading-relaxed group-hover:text-[#8898b8] transition-colors relative">{s.desc}</p>

                <div className="mt-5 flex items-center gap-1 text-xs font-mono opacity-0 group-hover:opacity-100 transition-opacity relative"
                  style={{ color: s.color }}>
                  {s.href.replace("https://", "")} <ExternalLink className="w-3 h-3" />
                </div>
              </a>
            ))}
          </div>

          {/* Also included */}
          <div className="mt-8">
            <p className="text-center text-[10px] font-mono text-[#7a8aa8] uppercase tracking-widest mb-4">Also included</p>
            <div className="flex flex-wrap justify-center gap-2">
              {[
                "cert-manager", "NGINX Ingress", "Prometheus", "Grafana",
                "OpenTofu IaC", "WarbleApp CRD", "Ollama (GPU spot)",
                "Azure AKS", "GKE ready", "Cloudflare DNS-01 TLS",
                "Bitnami PostgreSQL", "Azure Blob artifacts",
              ].map(t => (
                <span key={t} className="px-3 py-1.5 rounded-lg border border-[#1a2540] text-xs text-[#7a8aa8] bg-[#0c1120] font-mono hover:text-[#8898b8] hover:border-[#2a3550] transition-colors cursor-default">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── ML Pipeline flow ── */}
      <section id="pipeline" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              Pipeline
            </div>
            <h2 className="text-4xl font-black text-white mb-3">Data to production in one loop.</h2>
            <p className="text-[#7a8aa8] text-sm font-mono">Drift detected → retrain triggered → model promoted → served. Fully automated.</p>
          </div>

          {/* pipeline steps */}
          <div className="relative">
            {/* connecting line */}
            <div className="hidden lg:block absolute top-10 left-[calc(8.33%+16px)] right-[calc(8.33%+16px)] h-px bg-gradient-to-r from-[#fbbf24] via-[#a78bfa] via-[#f43f5e] via-[#3ddc84] to-[#4f8ef7]" style={{ opacity: 0.3 }} />

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {PIPELINE.map((step, i) => (
                <div key={step.label} className="flex flex-col items-center text-center">
                  <div className="w-10 h-10 rounded-full border-2 flex items-center justify-center mb-3 font-mono font-black text-sm z-10 relative bg-[#080d18]"
                    style={{ borderColor: step.color, color: step.color }}>
                    {i + 1}
                  </div>
                  <div className="text-xs font-bold text-white mb-1">{step.label}</div>
                  <div className="text-[10px] font-mono text-[#7a8aa8] leading-tight">{step.sublabel}</div>
                </div>
              ))}
            </div>
          </div>

          {/* retrain loop arrow */}
          <div className="mt-10 flex items-center justify-center gap-3 text-xs font-mono text-[#7a8aa8]">
            <div className="w-6 h-px bg-[#3a4a6a]" />
            <span className="px-3 py-1 rounded-full border border-[#1a2540] text-[10px]">drift detected → Airflow retrain DAG triggered</span>
            <div className="w-6 h-px bg-[#3a4a6a]" />
          </div>
        </div>
      </section>

      {/* ── OSS Inspirations ── */}
      <section className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <Star className="w-3 h-3" /> Standing on giants
            </div>
            <h2 className="text-4xl font-black text-white mb-3">What inspired FRAKMA</h2>
            <p className="text-[#7a8aa8] text-sm max-w-xl mx-auto">
              Every good platform is a conversation with the ones that came before. Here's what shaped our thinking.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {INSPIRATIONS.map(ins => (
              <a key={ins.name} href={ins.href} target="_blank" rel="noopener noreferrer"
                className="group p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all flex gap-4 items-start">
                <div className="w-1 rounded-full self-stretch bg-gradient-to-b from-[#4f8ef7] to-[#a78bfa] shrink-0 opacity-40 group-hover:opacity-100 transition-opacity" />
                <div>
                  <div className="font-bold text-white text-sm mb-1 flex items-center gap-2">
                    {ins.name}
                    <ExternalLink className="w-3 h-3 text-[#7a8aa8] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <p className="text-[#7a8aa8] text-sm leading-relaxed group-hover:text-[#8898b8] transition-colors">{ins.why}</p>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ── Blog / Case Studies ── */}
      <section id="blog" className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <BookOpen className="w-3 h-3" /> Case Studies & Guides
            </div>
            <h2 className="text-4xl font-black text-white mb-3">FRAKMA in practice.</h2>
            <p className="text-[#7a8aa8] text-sm max-w-xl mx-auto">
              Real patterns, real configs, real tradeoffs — from production deployments running on this stack.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {BLOGS.map((post) => (
              <a key={post.title} href={post.href}
                className="group flex flex-col p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all relative overflow-hidden">
                {/* top accent line */}
                <div className="absolute top-0 left-0 right-0 h-px"
                  style={{ background: `linear-gradient(to right, transparent, ${post.tagColor}60, transparent)` }} />

                {/* tag + read time */}
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full"
                    style={{ color: post.tagColor, background: post.tagColor + "15" }}>
                    {post.tag}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-mono text-[#7a8aa8]">
                    <Clock className="w-3 h-3" /> {post.readTime}
                  </span>
                </div>

                {/* title */}
                <h3 className="font-bold text-white text-sm leading-snug mb-3 group-hover:text-[#e2e8f0] transition-colors flex-1">
                  {post.title}
                </h3>

                {/* summary */}
                <p className="text-[#7a8aa8] text-xs leading-relaxed mb-5 group-hover:text-[#8898b8] transition-colors">
                  {post.summary}
                </p>

                {/* tool pills */}
                <div className="flex flex-wrap gap-1.5 mt-auto">
                  {post.tools.map(t => (
                    <span key={t} className="text-[10px] font-mono px-2 py-0.5 rounded-md border border-[#1a2540] text-[#7a8aa8] bg-[#080d18]">
                      {t}
                    </span>
                  ))}
                </div>

                {/* read link */}
                <div className="mt-4 flex items-center gap-1 text-[10px] font-mono opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ color: post.tagColor }}>
                  Read <ExternalLink className="w-3 h-3" />
                </div>
              </a>
            ))}
          </div>

          <div className="mt-10 text-center">
            <a href="/blog/closed-loop-llm-finetuning.html"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7]/60 text-[#c8d4f0] font-semibold text-sm transition-all hover:bg-[#4f8ef7]/5">
              <BookOpen className="w-4 h-4" /> Start with the featured case study <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* ── Quickstart ── */}
      <section id="quickstart" className="py-24 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <Terminal className="w-3 h-3" /> Quickstart
            </div>
            <h2 className="text-4xl font-black text-white mb-3">Full platform in under 30 minutes.</h2>
            <p className="text-[#7a8aa8] text-sm">AKS or GKE. Helm + kubectl. No exotic dependencies.</p>
          </div>

          <div className="rounded-2xl border border-[#1a2540] bg-[#0a0e1a] overflow-hidden shadow-2xl shadow-black/40">
            <div className="flex items-center gap-2 px-5 py-3 border-b border-[#1a2540] bg-[#0c1120]">
              <div className="w-2.5 h-2.5 rounded-full bg-[#f43f5e]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#3ddc84]" />
              <span className="ml-2 text-xs font-mono text-[#7a8aa8]">bash — frakma bootstrap</span>
            </div>
            <pre className="p-6 text-sm font-mono text-[#c8d4f0] leading-7 overflow-x-auto">
              {QUICKSTART.split("\n").map((line, i) => {
                if (line.startsWith("#")) return <div key={i}><span className="text-[#7a8aa8]">{line}</span></div>;
                if (line === "") return <div key={i}>&nbsp;</div>;
                const cmd = line.split(" ")[0];
                const rest = line.slice(cmd.length);
                if (cmd === "kubectl" || cmd === "helm") {
                  return (
                    <div key={i}>
                      <span className="text-[#3ddc84]">$</span>
                      <span> </span>
                      <span className="text-[#4f8ef7]">{cmd}</span>
                      <span className="text-[#c8d4f0]">{rest}</span>
                    </div>
                  );
                }
                return <div key={i}><span className="text-[#c8d4f0]">{line}</span></div>;
              })}
            </pre>
          </div>

          <div className="mt-6 text-center">
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-[#4f8ef7] hover:text-white transition-colors font-mono">
              Full documentation on GitHub <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* ── Built by Warble ── */}
      <section className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-6 uppercase tracking-widest">
            <Globe className="w-3 h-3" /> Commercial platform
          </div>
          <h2 className="text-4xl font-black mb-4">
              <span style={{ color: "#38bdf8" }}>Warble Stack</span>
              <span className="text-white"> Runs on </span>
              {"FRAKMA".split("").map((l, i) => (
                <span key={i} style={{ color: STACK[i]?.color ?? "white" }}>{l}</span>
              ))}
              <span className="text-white">.</span>
            </h2>
          <p className="text-[#7a8aa8] mb-12 max-w-xl mx-auto leading-relaxed">
            Production AIOps and MLOps products, running in real customer environments,
            powered by the FRAKMA community edition you can inspect and run yourself.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
            {[
              { name: "Starling MCP", desc: "MCP server that lets AI agents read Kubernetes cluster state with scoped, auditable access.", href: "https://warblecloud.com", color: "#3ddc84" },
              { name: "Reflexion AI", desc: "Diagnoses incidents and drafts the fix in your VPC. Shadow mode is on by default; people approve changes.", href: "https://warblecloud.com", color: "#4f8ef7" },
              { name: "Murmuration", desc: "Fixed-price architecture advisory that ends in a written plan.", href: "https://warblecloud.com", color: "#a78bfa" },
            ].map(p => (
              <a key={p.name} href={p.href} target="_blank" rel="noopener noreferrer"
                className="p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-colors text-left group relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-px opacity-60"
                  style={{ background: `linear-gradient(to right, transparent, ${p.color}, transparent)` }} />
                <div className="font-bold text-sm mb-2" style={{ color: p.color }}>{p.name}</div>
                <div className="text-xs text-[#7a8aa8] leading-relaxed group-hover:text-[#8898b8] transition-colors">{p.desc}</div>
              </a>
            ))}
          </div>
          <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-mono text-[#7a8aa8] hover:text-white transition-colors">
            warblecloud.com <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* ── Trust ── */}
      <section id="trust" className="py-24 px-6 border-b border-[#1a2540]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#1a2540] text-[10px] font-mono text-[#7a8aa8] mb-5 uppercase tracking-widest">
              <Star className="w-3 h-3" /> Trust
            </div>
            <h2 className="text-4xl font-black text-white mb-3">A flock, not a black box.</h2>
            <p className="text-[#7a8aa8] text-sm max-w-xl mx-auto">
              FRAKMA is built from open projects you can inspect. Here is what you can check for yourself.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {TRUST.map(t => (
              <div key={t.title} className="p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] flex gap-4 items-start">
                <div className="w-1 rounded-full self-stretch bg-gradient-to-b from-[#4f8ef7] to-[#a78bfa] shrink-0 opacity-60" />
                <div>
                  <div className="text-[10px] font-mono text-[#4f8ef7] uppercase tracking-widest mb-1">{t.kicker}</div>
                  <div className="font-bold text-white text-sm mb-1">{t.title}</div>
                  <p className="text-[#7a8aa8] text-sm leading-relaxed">
                    {t.body}{" "}
                    {t.href && <a href={t.href} target="_blank" rel="noopener noreferrer" className="text-[#4f8ef7] hover:text-white">{t.link}</a>}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Enterprise CTA ── */}
      <section className="py-20 px-6 border-b border-[#1a2540] bg-[#080d18]">
        <div className="max-w-3xl mx-auto text-center">
          <div className="relative rounded-2xl border border-[#4f8ef7]/20 bg-[#0c1628] px-8 py-12 overflow-hidden">
            {/* glow */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#4f8ef7]/5 via-transparent to-[#a78bfa]/5 pointer-events-none" />
            <div className="relative">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#4f8ef7]/20 text-[10px] font-mono text-[#4f8ef7] mb-5 uppercase tracking-widest bg-[#4f8ef7]/5">
                Enterprise
              </div>
              <h2 className="text-3xl font-black text-white mb-4">
                Need FRAKMA deployed and managed for you?
              </h2>
              <p className="text-[#8898b8] max-w-lg mx-auto mb-8 leading-relaxed text-sm">
                We handle cluster setup, GitOps wiring, agent deployment, and ongoing support — starting at <span className="text-white font-semibold">$5,000/month</span>. Talk directly to Avinash Patil, the founder.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <a href="/enterprise.html"
                  className="flex items-center gap-2 px-7 py-3 rounded-xl bg-[#4f8ef7] text-[#050810] font-bold text-sm hover:bg-[#6ba3f9] transition-colors shadow-lg shadow-[#4f8ef7]/20">
                  View plans & pricing
                </a>
                <a href="mailto:avinash@warblecloud.com?subject=FRAKMA Enterprise Enquiry"
                  className="flex items-center gap-2 px-7 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7]/60 text-[#c8d4f0] font-semibold text-sm transition-all hover:bg-[#4f8ef7]/5">
                  avinash@warblecloud.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="py-10 px-6 bg-[#080d18]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6 text-xs font-mono text-[#7a8aa8]">
          <div className="flex items-center gap-4">
            <span className="font-black tracking-widest text-sm">
              {"FRAKMA".split("").map((l, i) => (
                <span key={i} style={{ color: STACK[i]?.color ?? "white" }}>{l}</span>
              ))}
            </span>
            <span className="text-[#1a2540]">|</span>
            <span>Community edition Apache-2.0</span>
            <span className="text-[#1a2540]">|</span>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
              by Warble Cloud
            </a>
          </div>
          <div className="flex items-center gap-5">
            <a href="https://github.com/warbletech" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Github className="w-3.5 h-3.5" /> github.com/warbletech
            </a>
            <a href="https://frakma.io" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1 hover:text-white transition-colors">
              frakma.io <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
