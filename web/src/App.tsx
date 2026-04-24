import { Github, ExternalLink, Terminal, Layers, GitBranch, Star, ArrowRight, Box, Cpu, Workflow, BarChart3, Zap } from "lucide-react";

const STACK = [
  { letter: "F", name: "OpenFaaS",  color: "#4f8ef7", role: "Serverless functions",        desc: "Model inference endpoints, webhooks, and event triggers at scale.",          href: "https://openfaas.com",              icon: Zap },
  { letter: "R", name: "KubeRay",   color: "#a78bfa", role: "Distributed training",         desc: "Ray clusters on Kubernetes — hyperparameter tuning, distributed workloads.", href: "https://ray.io",                    icon: Cpu },
  { letter: "A", name: "Argo CD",   color: "#f97316", role: "GitOps delivery",              desc: "App-of-apps pattern — entire platform managed declaratively from Git.",     href: "https://argoproj.github.io/cd",     icon: GitBranch },
  { letter: "K", name: "KServe",    color: "#3ddc84", role: "Model serving",                desc: "Kubernetes-native InferenceService CRD with autoscaling and canary.",       href: "https://kserve.github.io",          icon: Box },
  { letter: "M", name: "MLflow",    color: "#f43f5e", role: "Experiment tracking",          desc: "Model registry, artifact store, and experiment comparison built-in.",       href: "https://mlflow.org",                icon: BarChart3 },
  { letter: "A", name: "Airflow",   color: "#fbbf24", role: "Pipeline orchestration",       desc: "Training, promotion, and data ingestion DAGs with GitSync.",                href: "https://airflow.apache.org",        icon: Workflow },
];

const BADGES = [
  { label: "Apache 2.0",    color: "#4f8ef7" },
  { label: "Kubernetes",    color: "#3b82f6" },
  { label: "GitOps",        color: "#f97316" },
  { label: "MLOps",         color: "#a78bfa" },
  { label: "AKS · GKE",    color: "#3ddc84" },
];

const QUICKSTART = `# 1. Bootstrap Argo CD
kubectl apply -f k8s/namespaces/namespaces.yaml
helm install argocd argo/argo-cd -n argocd \\
  -f platform/argocd/values.yaml

# 2. Apply app-of-apps — Argo CD takes over
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd

# 3. Deploy a model with WarbleApp CRD
kubectl apply -f operator/api/v1alpha1/example-warbleapp.yaml`;

export default function App() {
  return (
    <div className="min-h-screen bg-[#050810] text-[#c8d4f0]">

      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-[#1a2540] bg-[#050810]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <span className="font-mono font-bold text-white tracking-widest text-lg">
            FRAKMA
          </span>
          <div className="flex items-center gap-4 text-sm">
            <a href="#stack" className="text-[#3a4a6a] hover:text-white transition-colors">Stack</a>
            <a href="#quickstart" className="text-[#3a4a6a] hover:text-white transition-colors">Quickstart</a>
            <a href="https://github.com/warble-tech/warble-oss" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] hover:text-white transition-all text-xs font-mono">
              <Github className="w-3.5 h-3.5" /> GitHub
            </a>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-36 pb-24 px-6 text-center max-w-5xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#1a2540] text-xs font-mono text-[#4f8ef7] mb-8 bg-[#4f8ef7]/5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#3ddc84] animate-pulse-slow" />
          Open Source · Apache 2.0 · by Warble Cloud
        </div>

        <h1 className="text-6xl sm:text-7xl font-black text-white tracking-tight mb-6 leading-none">
          {"FRAKMA".split("").map((l, i) => (
            <span key={i} style={{ color: STACK[i]?.color ?? "white" }}>{l}</span>
          ))}
        </h1>

        <p className="text-xl text-[#3a4a6a] font-mono mb-4 tracking-wider">
          OpenFaaS · Ray · Argo CD · KServe · MLflow · Airflow
        </p>

        <p className="text-lg text-[#8898b8] max-w-2xl mx-auto mb-10 leading-relaxed">
          A production-grade, GitOps-native MLOps platform for Kubernetes.
          Deploy the full AI/ML stack on any cluster in under 30 minutes.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 mb-10">
          {BADGES.map(b => (
            <span key={b.label} className="px-3 py-1 rounded-full text-xs font-mono border"
              style={{ borderColor: b.color + "40", color: b.color, background: b.color + "10" }}>
              {b.label}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <a href="https://github.com/warble-tech/warble-oss" target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-[#050810] font-bold text-sm hover:bg-[#c8d4f0] transition-colors">
            <Github className="w-4 h-4" /> View on GitHub
          </a>
          <a href="#quickstart"
            className="flex items-center gap-2 px-6 py-3 rounded-xl border border-[#1a2540] hover:border-[#4f8ef7] text-[#c8d4f0] font-semibold text-sm transition-colors">
            <Terminal className="w-4 h-4" /> Quickstart <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* Stack breakdown */}
      <section id="stack" className="py-20 px-6 border-t border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-white mb-3">The Stack</h2>
            <p className="text-[#3a4a6a] font-mono text-sm">Six battle-tested OSS tools. One coherent platform.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STACK.map((s) => {
              const Icon = s.icon;
              return (
                <a key={s.letter + s.name} href={s.href} target="_blank" rel="noopener noreferrer"
                  className="group p-6 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:border-opacity-60 transition-all hover:bg-[#0f1628]"
                  style={{ ["--hover-color" as string]: s.color }}>
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <span className="text-4xl font-black font-mono" style={{ color: s.color }}>{s.letter}</span>
                      <div>
                        <div className="font-bold text-white text-sm">{s.name}</div>
                        <div className="text-xs font-mono mt-0.5" style={{ color: s.color + "cc" }}>{s.role}</div>
                      </div>
                    </div>
                    <Icon className="w-4 h-4 opacity-30 group-hover:opacity-70 transition-opacity" style={{ color: s.color }} />
                  </div>
                  <p className="text-[#3a4a6a] text-sm leading-relaxed group-hover:text-[#8898b8] transition-colors">{s.desc}</p>
                  <div className="mt-4 flex items-center gap-1 text-xs font-mono opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: s.color }}>
                    docs <ExternalLink className="w-3 h-3" />
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Also included */}
      <section className="py-16 px-6 border-t border-[#1a2540]">
        <div className="max-w-6xl mx-auto">
          <h3 className="text-center text-sm font-mono text-[#3a4a6a] uppercase tracking-widest mb-8">Also included</h3>
          <div className="flex flex-wrap justify-center gap-3">
            {["cert-manager", "NGINX Ingress", "Prometheus", "Grafana", "OpenTofu IaC", "WarbleApp CRD Operator", "Ollama (GPU spot)", "Azure AKS", "GKE support"].map(t => (
              <span key={t} className="px-4 py-2 rounded-xl border border-[#1a2540] text-sm text-[#3a4a6a] bg-[#0c1120] font-mono">
                {t}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Quickstart */}
      <section id="quickstart" className="py-20 px-6 border-t border-[#1a2540]">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-bold text-white mb-3">Quickstart</h2>
            <p className="text-[#3a4a6a] text-sm">Full platform running in under 30 minutes.</p>
          </div>

          <div className="rounded-2xl border border-[#1a2540] bg-[#0c1120] overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-3 border-b border-[#1a2540]">
              <div className="w-2.5 h-2.5 rounded-full bg-[#f43f5e]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#3ddc84]" />
              <span className="ml-2 text-xs font-mono text-[#3a4a6a]">bash</span>
            </div>
            <pre className="p-6 text-sm font-mono text-[#c8d4f0] leading-relaxed overflow-x-auto whitespace-pre">
              {QUICKSTART.split("\n").map((line, i) => (
                <div key={i}>
                  {line.startsWith("#") ? (
                    <span className="text-[#3a4a6a]">{line}</span>
                  ) : line.includes("kubectl") || line.includes("helm") ? (
                    <span>
                      <span className="text-[#4f8ef7]">{line.split(" ")[0]}</span>
                      <span className="text-[#c8d4f0]">{line.slice(line.indexOf(" "))}</span>
                    </span>
                  ) : (
                    <span className="text-[#c8d4f0]">{line}</span>
                  )}
                </div>
              ))}
            </pre>
          </div>

          <div className="mt-6 text-center">
            <a href="https://github.com/warble-tech/warble-oss/blob/main/README.md" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-[#4f8ef7] hover:text-white transition-colors font-mono">
              Full documentation on GitHub <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* Built by Warble */}
      <section className="py-20 px-6 border-t border-[#1a2540]">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#1a2540] text-xs font-mono text-[#3a4a6a] mb-6">
            <Layers className="w-3 h-3" /> Built by Warble Cloud
          </div>
          <h2 className="text-3xl font-bold text-white mb-4">Commercial platform on top of FRAKMA</h2>
          <p className="text-[#3a4a6a] mb-10 max-w-xl mx-auto">
            Warble Cloud builds production AIOps and MLOps products on top of the FRAKMA stack.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { name: "Starling MCP", desc: "AI agent eyes on Kubernetes", href: "https://warblecloud.com/starling", color: "#3ddc84" },
              { name: "Reflexion AI", desc: "Autonomous incident resolution", href: "https://warblecloud.com/reflexion", color: "#4f8ef7" },
              { name: "Murmuration", desc: "Engineering consultancy", href: "https://warblecloud.com/murmuration", color: "#a78bfa" },
            ].map(p => (
              <a key={p.name} href={p.href} target="_blank" rel="noopener noreferrer"
                className="p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-colors text-left group">
                <div className="font-bold text-white text-sm mb-1 group-hover:text-[#c8d4f0]" style={{ color: p.color }}>{p.name}</div>
                <div className="text-xs text-[#3a4a6a]">{p.desc}</div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 px-6 border-t border-[#1a2540]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-[#3a4a6a]">
          <div className="flex items-center gap-4">
            <span className="text-white font-bold tracking-widest">FRAKMA</span>
            <span>Apache 2.0</span>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
              by Warble Cloud
            </a>
          </div>
          <div className="flex items-center gap-4">
            <a href="https://github.com/warble-tech/warble-oss" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Github className="w-3.5 h-3.5" /> warble-tech/warble-oss
            </a>
            <a href="https://warblecloud.com" target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1 hover:text-white transition-colors">
              warblecloud.com <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
