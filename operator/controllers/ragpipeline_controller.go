package controllers

import (
	"context"
	"fmt"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	"github.com/warble-tech/warble-oss/operator/pkg/airflow"
	"github.com/warble-tech/warble-oss/operator/pkg/cockpit"
	"github.com/warble-tech/warble-oss/operator/pkg/kserve"
)

// RAGPipelineReconciler composes embedder + vector-store + generator + (optional) gateway.
type RAGPipelineReconciler struct {
	client.Client
	Scheme  *runtime.Scheme
	Airflow *airflow.Client
	Cockpit *cockpit.Registrar
}

// +kubebuilder:rbac:groups=warble.io,resources=ragpipelines,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=warble.io,resources=ragpipelines/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=warble.io,resources=warbleapps,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=serving.kserve.io,resources=inferenceservices,verbs=get;list;watch;create;update;patch;delete

func (r *RAGPipelineReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	rag := &warblev1alpha1.RAGPipeline{}
	if err := r.Get(ctx, req.NamespacedName, rag); err != nil {
		if errors.IsNotFound(err) {
			return ctrl.Result{}, nil
		}
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling RAGPipeline", "name", rag.Name)

	if err := r.validateVectorStoreSecret(ctx, rag); err != nil {
		rag.Status.Phase = "Failed"
		_ = r.Status().Update(ctx, rag)
		return ctrl.Result{}, err
	}

	if rag.Spec.Embedder.ServingMode == "kserve" || rag.Spec.Embedder.ServingMode == "" {
		if err := r.reconcileModel(ctx, rag, &rag.Spec.Embedder, "embedder"); err != nil {
			return ctrl.Result{}, fmt.Errorf("embedder: %w", err)
		}
		rag.Status.EmbedderRef = rag.Name + "-embedder"
	}

	if rag.Spec.Generator.ServingMode == "kserve" {
		if err := r.reconcileModel(ctx, rag, &rag.Spec.Generator, "generator"); err != nil {
			return ctrl.Result{}, fmt.Errorf("generator: %w", err)
		}
		rag.Status.GeneratorRef = rag.Name + "-generator"
	}

	if rag.Spec.ServeAs != nil {
		if err := r.reconcileGateway(ctx, rag); err != nil {
			return ctrl.Result{}, fmt.Errorf("gateway: %w", err)
		}
		rag.Status.GatewayRef = rag.Name + "-gateway"
	}

	if r.Airflow != nil {
		for _, kb := range rag.Spec.KnowledgeBases {
			dag := kb.AirflowDAG
			if dag == "" {
				dag = "rag_ingest"
			}
			run, err := r.Airflow.TriggerDAG(ctx, dag, map[string]interface{}{
				"ragPipeline":     rag.Name,
				"namespace":       rag.Namespace,
				"kbName":          kb.Name,
				"sourceType":      kb.SourceType,
				"uri":             kb.URI,
				"chunkSize":       kb.ChunkSize,
				"chunkOverlap":    kb.ChunkOverlap,
				"vectorStore":     rag.Spec.VectorStore.Provider,
				"collection":      rag.Spec.VectorStore.Collection,
				"embeddingDim":    rag.Spec.VectorStore.EmbeddingDim,
				"embedderEndpoint": rag.Status.EmbedderRef,
			})
			if err != nil {
				logger.Error(err, "ingestion DAG trigger failed", "kb", kb.Name)
				continue
			}
			rag.Status.LastIngestionRunID = run.DagRunID
		}
	}

	rag.Status.Phase = "Ready"
	rag.Status.ObservedGeneration = rag.Generation
	if err := r.Status().Update(ctx, rag); err != nil {
		return ctrl.Result{}, err
	}
	if r.Cockpit.Enabled() {
		if err := r.Cockpit.Register(ctx, cockpit.FromRAGPipeline(rag)); err != nil {
			logger.Info("cockpit register failed (non-fatal)", "err", err)
		}
	}
	return ctrl.Result{}, nil
}

func (r *RAGPipelineReconciler) validateVectorStoreSecret(ctx context.Context, rag *warblev1alpha1.RAGPipeline) error {
	sec := &corev1.Secret{}
	return r.Get(ctx, types.NamespacedName{
		Name:      rag.Spec.VectorStore.ConnectionSecretRef.Name,
		Namespace: rag.Namespace,
	}, sec)
}

func (r *RAGPipelineReconciler) reconcileModel(ctx context.Context, rag *warblev1alpha1.RAGPipeline, m *warblev1alpha1.ModelRef, role string) error {
	isvc := kserve.Build(kserve.Spec{
		Name:       rag.Name + "-" + role,
		Namespace:  rag.Namespace,
		Runtime:    m.Runtime,
		ModelURI:   m.ModelURI,
		Model:      m.Model,
		GPUEnabled: m.GPUEnabled,
		Labels: map[string]string{
			"warble.io/rag":  rag.Name,
			"warble.io/role": role,
		},
	})
	if err := ctrl.SetControllerReference(rag, isvc, r.Scheme); err != nil {
		return err
	}
	return kserve.Apply(ctx, r.Client, isvc)
}

func (r *RAGPipelineReconciler) reconcileGateway(ctx context.Context, rag *warblev1alpha1.RAGPipeline) error {
	app := &warblev1alpha1.WarbleApp{}
	app.Name = rag.Name + "-gateway"
	app.Namespace = rag.Namespace
	app.Spec = warblev1alpha1.WarbleAppSpec{
		Stack:    "custom",
		Image:    rag.Spec.ServeAs.Image,
		Replicas: rag.Spec.ServeAs.Replicas,
		Port:     rag.Spec.ServeAs.Port,
		Ingress:  rag.Spec.ServeAs.Ingress,
		Env: buildGatewayEnv(rag),
	}
	if err := ctrl.SetControllerReference(rag, app, r.Scheme); err != nil {
		return err
	}
	existing := &warblev1alpha1.WarbleApp{}
	err := r.Get(ctx, types.NamespacedName{Name: app.Name, Namespace: app.Namespace}, existing)
	if errors.IsNotFound(err) {
		return r.Create(ctx, app)
	}
	if err != nil {
		return err
	}
	existing.Spec = app.Spec
	return r.Update(ctx, existing)
}

// buildGatewayEnv assembles the environment for the RAG gateway pod.
// Covers KServe + external (Anthropic/OpenAI) embedder/generator dispatch
// and pgvector connectivity. Empty string fields are dropped so the
// gateway falls back to its kserve-mode defaults.
func buildGatewayEnv(rag *warblev1alpha1.RAGPipeline) []warblev1alpha1.EnvVar {
	env := []warblev1alpha1.EnvVar{
		{Name: "RAG_NAME", Value: rag.Name},
		{Name: "VECTOR_STORE_PROVIDER", Value: rag.Spec.VectorStore.Provider},
		{Name: "VECTOR_STORE_COLLECTION", Value: rag.Spec.VectorStore.Collection},
		{Name: "EMBEDDING_DIM", Value: fmt.Sprintf("%d", rag.Spec.VectorStore.EmbeddingDim)},
		{Name: "EMBEDDER_REF", Value: rag.Name + "-embedder"},
		{Name: "GENERATOR_REF", Value: rag.Name + "-generator"},
		{Name: "RETRIEVER_TOPK", Value: fmt.Sprintf("%d", rag.Spec.Retriever.TopK)},
		{Name: "RETRIEVER_MODE", Value: rag.Spec.Retriever.Mode},
		{Name: "SYSTEM_PROMPT", Value: rag.Spec.SystemPrompt},
	}
	env = append(env, modelEnv("EMBEDDER", &rag.Spec.Embedder)...)
	env = append(env, modelEnv("GENERATOR", &rag.Spec.Generator)...)
	// pgvector reads DATABASE_URL from the connection secret. Convention: the
	// secret has a key named DATABASE_URL. Other providers ignore this.
	if rag.Spec.VectorStore.Provider == "pgvector" && rag.Spec.VectorStore.ConnectionSecretRef.Name != "" {
		env = append(env, warblev1alpha1.EnvVar{
			Name: "DATABASE_URL",
			ValueFrom: &warblev1alpha1.EnvVarSource{
				SecretKeyRef: &warblev1alpha1.SecretKeySelector{
					Name: rag.Spec.VectorStore.ConnectionSecretRef.Name,
					Key:  "DATABASE_URL",
				},
			},
		})
	}
	return env
}

func modelEnv(prefix string, m *warblev1alpha1.ModelRef) []warblev1alpha1.EnvVar {
	mode := m.ServingMode
	if mode == "" {
		mode = "kserve"
	}
	out := []warblev1alpha1.EnvVar{
		{Name: prefix + "_MODE", Value: mode},
	}
	if m.Endpoint != "" {
		out = append(out, warblev1alpha1.EnvVar{Name: prefix + "_ENDPOINT", Value: m.Endpoint})
	}
	if m.Model != "" {
		out = append(out, warblev1alpha1.EnvVar{Name: prefix + "_MODEL", Value: m.Model})
	}
	if m.APIKeyRef != nil {
		out = append(out, warblev1alpha1.EnvVar{
			Name: prefix + "_API_KEY",
			ValueFrom: &warblev1alpha1.EnvVarSource{
				SecretKeyRef: &warblev1alpha1.SecretKeySelector{
					Name: m.APIKeyRef.Name,
					Key:  m.APIKeyRef.Key,
				},
			},
		})
	}
	return out
}

func (r *RAGPipelineReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&warblev1alpha1.RAGPipeline{}).
		Owns(&warblev1alpha1.WarbleApp{}).
		Complete(r)
}
