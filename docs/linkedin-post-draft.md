---
draft: LinkedIn post for FRAKMA OSS + Enterprise launch
author: Avinash Patil (avinash@warblecloud.com)
---

---

We just open-sourced **FRAKMA** — the ML platform stack we built to run production LLMOps on Kubernetes.

FRAKMA stands for the six components we wired together on AKS:

🔵 **F** — OpenFaaS (LLM routing, serverless inference)
🟣 **R** — KubeRay (distributed training, QLoRA fine-tuning)
🟠 **A** — Argo CD (GitOps, app-of-apps)
🟢 **K** — KServe (model serving, canary rollouts)
🔴 **M** — MLflow (experiment tracking, artifact storage)
🟡 **A** — Airflow 3 (drift detection DAGs, retraining pipelines)

The problem we kept running into: every ML team is rebuilding the same plumbing. Kubeflow is heavy. SageMaker locks you in. Vertex AI locks you in harder. We wanted something that runs anywhere — your Azure subscription, your GKE cluster, your on-prem infra.

So we built FRAKMA and we're making it free.

---

What's shipping today:

→ **WarbleApp CRD operator** — one manifest deploys a full app: Deployment + Service + Ingress + optional KServe InferenceService. The `port:` field, `ingress:` block, and `env:` map are the only things you configure.

→ **Reflexion AI on FRAKMA** — our actor/critic LLM loop deployed as 6 WarbleApp CRs. Switch between Vertex AI, Groq, and local Ollama by applying a different manifest file. Same image, different `LLM_PROVIDER`. 10× cost reduction when routing low-stakes tasks to Groq.

→ **Closed-loop fine-tuning pipeline** — Qdrant cosine similarity detects drift at 06:00, Airflow triggers a QLoRA RayJob, MLflow gates the eval, KServe promotes with a 10% canary. Full cycle costs ~$0.80 GPU time.

→ **6 deep-dive blog posts** on frakma.io — MLflow on shared PostgreSQL + Azure Blob, Airflow 3 KubernetesExecutor on AKS, LLM routing with OpenFaaS, the WarbleApp CRD explained, and two case studies.

---

If you're running ML in production and tired of rebuilding the same glue code — FRAKMA is for you.

GitHub → github.com/warble-tech/warble-oss
Platform → frakma.io

---

We also just launched **FRAKMA Enterprise** for teams that want us to deploy and manage the stack for them.

Starting at $5,000/month — we assess your cluster, deploy the full FRAKMA stack, wire your agent workflows, and hand it off running.

If that's you, reach out directly: **avinash@warblecloud.com**
Or book a 30-min call: cal.com/warble-cloud

---

#MLOps #LLMOps #Kubernetes #OpenSource #MachineLearning #MLflow #Airflow #KServe #Argo #Platform #AI #FRAKMA
