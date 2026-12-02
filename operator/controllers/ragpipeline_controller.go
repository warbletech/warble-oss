package controllers

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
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

	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Progressing",
		Status:             metav1.ConditionTrue,
		Reason:             "Reconciling",
		Message:            "reconciler is provisioning pipeline components",
		ObservedGeneration: rag.Generation,
	})

	if err := r.validateVectorStoreSecret(ctx, rag); err != nil {
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionFalse,
			Reason:             "VectorStoreSecretNotFound",
			Message:            err.Error(),
			ObservedGeneration: rag.Generation,
		})
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionTrue,
			Reason:             "VectorStoreSecretNotFound",
			Message:            err.Error(),
			ObservedGeneration: rag.Generation,
		})
		rag.Status.Phase = "Failed"
		_ = r.Status().Update(ctx, rag)
		return ctrl.Result{}, err
	}

	if rag.Spec.Embedder.ServingMode == "kserve" || rag.Spec.Embedder.ServingMode == "" {
		if err := r.reconcileModel(ctx, rag, &rag.Spec.Embedder, "embedder"); err != nil {
			return ctrl.Result{}, r.failWith(ctx, rag, "InferenceServiceFailed", fmt.Sprintf("embedder: %s", err))
		}
		rag.Status.EmbedderRef = rag.Name + "-embedder"
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionTrue,
			Reason:             "InferenceServiceCreated",
			Message:            "embedder InferenceService reconciled",
			ObservedGeneration: rag.Generation,
		})
	}

	if rag.Spec.Generator.ServingMode == "kserve" {
		if err := r.reconcileModel(ctx, rag, &rag.Spec.Generator, "generator"); err != nil {
			return ctrl.Result{}, r.failWith(ctx, rag, "InferenceServiceFailed", fmt.Sprintf("generator: %s", err))
		}
		rag.Status.GeneratorRef = rag.Name + "-generator"
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionTrue,
			Reason:             "InferenceServiceCreated",
			Message:            "generator InferenceService reconciled",
			ObservedGeneration: rag.Generation,
		})
	}

	// Reranker InferenceService: reconcile when spec.retriever.reranker is set
	// and its serving mode is kserve (or defaulted).
	if rag.Spec.Retriever.Reranker != nil {
		rm := rag.Spec.Retriever.Reranker
		if rm.ServingMode == "kserve" || rm.ServingMode == "" {
			if err := r.reconcileModel(ctx, rag, rm, "reranker"); err != nil {
				return ctrl.Result{}, r.failWith(ctx, rag, "InferenceServiceFailed", fmt.Sprintf("reranker: %s", err))
			}
			apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
				Type:               "Progressing",
				Status:             metav1.ConditionTrue,
				Reason:             "InferenceServiceCreated",
				Message:            "reranker InferenceService reconciled",
				ObservedGeneration: rag.Generation,
			})
		}
	}

	if rag.Spec.ServeAs != nil {
		if err := r.reconcileGateway(ctx, rag); err != nil {
			return ctrl.Result{}, r.failWith(ctx, rag, "GatewayFailed", fmt.Sprintf("gateway: %s", err))
		}
		rag.Status.GatewayRef = rag.Name + "-gateway"
	}

	ingestionDegraded, err := r.triggerIngestion(ctx, rag)
	if err != nil {
		return ctrl.Result{}, err
	}
	if ingestionDegraded {
		// Do not fall through to Ready. A failed trigger used to be overwritten
		// by the PipelineReady condition at the end of this function.
		rag.Status.Phase = "Degraded"
		rag.Status.ObservedGeneration = rag.Generation
		if err := r.Status().Update(ctx, rag); err != nil {
			return ctrl.Result{}, err
		}
		return ctrl.Result{RequeueAfter: 30 * time.Second}, nil
	}

	// Poll the last ingestion run to populate status.indexedDocuments.
	if result, err := r.pollIngestionRun(ctx, rag); result != nil {
		return *result, err
	}

	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Ready",
		Status:             metav1.ConditionTrue,
		Reason:             "PipelineReady",
		Message:            "all pipeline components are reconciled",
		ObservedGeneration: rag.Generation,
	})
	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Degraded",
		Status:             metav1.ConditionFalse,
		Reason:             "PipelineReady",
		Message:            "no degraded conditions",
		ObservedGeneration: rag.Generation,
	})
	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Progressing",
		Status:             metav1.ConditionFalse,
		Reason:             "PipelineReady",
		Message:            "reconciliation complete",
		ObservedGeneration: rag.Generation,
	})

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

// pollIngestionRun checks the state of the last Airflow ingestion run.
// Returns a non-nil result when the caller should return early (run still
// in-progress → requeue, or run failed → leave conditions set).
// Returns (nil, nil) when polling is complete or not applicable.
func (r *RAGPipelineReconciler) pollIngestionRun(ctx context.Context, rag *warblev1alpha1.RAGPipeline) (*ctrl.Result, error) {
	if r.Airflow == nil || rag.Status.LastIngestionRunID == "" || rag.Status.LastIngestionDAGID == "" {
		return nil, nil
	}
	dagRun, err := r.Airflow.GetDagRun(ctx, rag.Status.LastIngestionDAGID, rag.Status.LastIngestionRunID)
	if err != nil {
		// Non-fatal: log and continue; the run may not yet be visible.
		log.FromContext(ctx).Error(err, "polling ingestion DAG run (non-fatal)",
			"dagId", rag.Status.LastIngestionDAGID, "runId", rag.Status.LastIngestionRunID)
		return nil, nil
	}
	switch dagRun.State {
	case "queued", "running":
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionTrue,
			Reason:             "IngestionInProgress",
			Message:            fmt.Sprintf("DAG run %s is %s", rag.Status.LastIngestionRunID, dagRun.State),
			ObservedGeneration: rag.Generation,
		})
		rag.Status.Phase = "Indexing"
		_ = r.Status().Update(ctx, rag)
		res := ctrl.Result{RequeueAfter: 30 * time.Second}
		return &res, nil
	case "success":
		if docs, ok := parseIndexedDocuments(dagRun.Note); ok {
			rag.Status.IndexedDocuments = docs
		} else if raw, err := r.Airflow.GetXComValue(ctx, rag.Status.LastIngestionDAGID, rag.Status.LastIngestionRunID, "ingest", "return_value"); err != nil {
			log.FromContext(ctx).Error(err, "reading ingestion xcom (non-fatal)",
				"dagId", rag.Status.LastIngestionDAGID, "runId", rag.Status.LastIngestionRunID)
		} else if n, ok := parseXComCount(raw); ok {
			rag.Status.IndexedDocuments = n
		}
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionFalse,
			Reason:             "IngestionComplete",
			Message:            fmt.Sprintf("DAG run %s succeeded", rag.Status.LastIngestionRunID),
			ObservedGeneration: rag.Generation,
		})
	case "failed":
		apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionTrue,
			Reason:             "IngestionFailed",
			Message:            fmt.Sprintf("DAG run %s failed", rag.Status.LastIngestionRunID),
			ObservedGeneration: rag.Generation,
		})
	}
	return nil, nil
}

// parseXComCount reads the ingest task return value. Airflow may JSON-encode
// it as a number or as a string. A note-shaped object is accepted too.
func parseXComCount(raw json.RawMessage) (int64, bool) {
	if len(raw) == 0 || string(raw) == "null" {
		return 0, false
	}
	var n int64
	if err := json.Unmarshal(raw, &n); err == nil {
		return n, true
	}
	var f float64
	if err := json.Unmarshal(raw, &f); err == nil {
		return int64(f), true
	}
	var s string
	if err := json.Unmarshal(raw, &s); err == nil {
		if docs, ok := parseIndexedDocuments(s); ok {
			return docs, true
		}
		v, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
		if err == nil {
			return v, true
		}
	}
	if docs, ok := parseIndexedDocuments(string(raw)); ok {
		return docs, true
	}
	return 0, false
}

// parseIndexedDocuments tries to extract an indexed_documents integer from a
// DAG run note string. The DAG is expected to set note to a JSON object like
// {"indexed_documents": 42}. Returns (0, false) if parsing fails.
func parseIndexedDocuments(note string) (int64, bool) {
	if note == "" {
		return 0, false
	}
	var m map[string]interface{}
	if err := json.Unmarshal([]byte(note), &m); err != nil {
		return 0, false
	}
	switch v := m["indexed_documents"].(type) {
	case float64:
		return int64(v), true
	case int64:
		return v, true
	}
	return 0, false
}

// failWith sets the Degraded/Ready conditions, writes status, and returns the
// wrapped error so callers can `return ctrl.Result{}, r.failWith(...)`.
func (r *RAGPipelineReconciler) failWith(ctx context.Context, rag *warblev1alpha1.RAGPipeline, reason, msg string) error {
	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Ready",
		Status:             metav1.ConditionFalse,
		Reason:             reason,
		Message:            msg,
		ObservedGeneration: rag.Generation,
	})
	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Degraded",
		Status:             metav1.ConditionTrue,
		Reason:             reason,
		Message:            msg,
		ObservedGeneration: rag.Generation,
	})
	apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
		Type:               "Progressing",
		Status:             metav1.ConditionFalse,
		Reason:             reason,
		Message:            "reconciliation failed",
		ObservedGeneration: rag.Generation,
	})
	rag.Status.Phase = "Degraded"
	_ = r.Status().Update(ctx, rag)
	return fmt.Errorf("%s: %s", reason, msg)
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
		Name:        rag.Name + "-" + role,
		Namespace:   rag.Namespace,
		Runtime:     m.Runtime,
		ModelFormat: m.ModelFormat,
		ModelURI:    m.ModelURI,
		Model:       m.Model,
		GPUEnabled:  m.GPUEnabled,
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
		Env:      buildGatewayEnv(rag),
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
// Covers KServe + external (Anthropic/OpenAI) embedder/generator dispatch,
// optional reranker, and pgvector connectivity.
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
	if rag.Spec.Retriever.Reranker != nil {
		env = append(env, warblev1alpha1.EnvVar{
			Name:  "RERANKER_REF",
			Value: rag.Name + "-reranker",
		})
		env = append(env, modelEnv("RERANKER", rag.Spec.Retriever.Reranker)...)
	}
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

// ingestionRunsAnnotation is one valid annotation key. Its value is JSON
// keyed by the exact knowledge-base name, so names are not rewritten into
// annotation keys (those are limited to 63 characters and must start and
// end with an alphanumeric). Each entry stores the generation and the DAG
// run id. A marker without a run id is not done: status can be lost after
// the annotation patch, and the run id has to be recoverable from here.
const ingestionRunsAnnotation = "warble.io/ingestion-runs"

type ingestionMark struct {
	Generation int64  `json:"g"`
	RunID      string `json:"run"`
	DAG        string `json:"dag"`
}

func parseIngestionMarks(annotations map[string]string) map[string]ingestionMark {
	out := map[string]ingestionMark{}
	if annotations == nil {
		return out
	}
	raw := annotations[ingestionRunsAnnotation]
	if raw == "" {
		return out
	}
	_ = json.Unmarshal([]byte(raw), &out)
	return out
}

func writeIngestionMarks(annotations map[string]string, marks map[string]ingestionMark) map[string]string {
	if annotations == nil {
		annotations = map[string]string{}
	}
	encoded, err := json.Marshal(marks)
	if err != nil {
		return annotations
	}
	annotations[ingestionRunsAnnotation] = string(encoded)
	return annotations
}

func markDone(mark ingestionMark, generation int64) bool {
	return mark.Generation == generation && mark.RunID != ""
}

// pendingKnowledgeBases returns knowledge bases that do not yet have a run
// id recorded for this generation.
func pendingKnowledgeBases(annotations map[string]string, generation int64, kbs []warblev1alpha1.KnowledgeBaseRef) []warblev1alpha1.KnowledgeBaseRef {
	marks := parseIngestionMarks(annotations)
	pending := make([]warblev1alpha1.KnowledgeBaseRef, 0)
	for _, kb := range kbs {
		if !markDone(marks[kb.Name], generation) {
			pending = append(pending, kb)
		}
	}
	return pending
}

// restoreIngestionStatus copies a recorded run id back onto status when the
// status write was lost. The trigger loop overwrites LastIngestionRunID on
// every success, so the value that was lost is the last current-generation
// mark in spec order, not the first.
func restoreIngestionStatus(rag *warblev1alpha1.RAGPipeline, marks map[string]ingestionMark) {
	if rag.Status.LastIngestionRunID != "" {
		return
	}
	var chosen ingestionMark
	found := false
	for i := range rag.Spec.KnowledgeBases {
		mark := marks[rag.Spec.KnowledgeBases[i].Name]
		if !markDone(mark, rag.Generation) {
			continue
		}
		chosen = mark
		found = true
	}
	if !found {
		return
	}
	rag.Status.LastIngestionRunID = chosen.RunID
	rag.Status.LastIngestionDAGID = chosen.DAG
}

// triggerIngestion starts one DAG run per knowledge base that has not yet
// been triggered for this generation. The Airflow client is nil unless
// AIRFLOW_BASE_URL is set (see SetupWithManager); ingestion is then skipped
// and the pipeline can still become Ready.
// The bool is true when at least one trigger failed. Callers must not mark
// the pipeline Ready in that case.
func (r *RAGPipelineReconciler) triggerIngestion(ctx context.Context, rag *warblev1alpha1.RAGPipeline) (bool, error) {
	if r.Airflow == nil || len(rag.Spec.KnowledgeBases) == 0 {
		return false, nil
	}
	marks := parseIngestionMarks(rag.Annotations)
	restoreIngestionStatus(rag, marks)
	pending := pendingKnowledgeBases(rag.Annotations, rag.Generation, rag.Spec.KnowledgeBases)
	if len(pending) == 0 {
		return false, nil
	}
	logger := log.FromContext(ctx)
	degraded := false
	type triggeredKB struct {
		name  string
		runID string
		dag   string
	}
	var done []triggeredKB
	for _, kb := range pending {
		dag := kb.AirflowDAG
		if dag == "" {
			dag = "rag_ingest"
		}
		run, err := r.Airflow.TriggerDAG(ctx, dag, map[string]interface{}{
			"ragPipeline":      rag.Name,
			"namespace":        rag.Namespace,
			"kbName":           kb.Name,
			"sourceType":       kb.SourceType,
			"uri":              kb.URI,
			"chunkSize":        kb.ChunkSize,
			"chunkOverlap":     kb.ChunkOverlap,
			"vectorStore":      rag.Spec.VectorStore.Provider,
			"collection":       rag.Spec.VectorStore.Collection,
			"embeddingDim":     rag.Spec.VectorStore.EmbeddingDim,
			"embedderEndpoint": rag.Status.EmbedderRef,
		})
		if err != nil {
			logger.Error(err, "ingestion DAG trigger failed", "kb", kb.Name)
			msg := fmt.Sprintf("kb %s: %s", kb.Name, err)
			apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
				Type:               "Degraded",
				Status:             metav1.ConditionTrue,
				Reason:             "AirflowTriggerFailed",
				Message:            msg,
				ObservedGeneration: rag.Generation,
			})
			apimeta.SetStatusCondition(&rag.Status.Conditions, metav1.Condition{
				Type:               "Ready",
				Status:             metav1.ConditionFalse,
				Reason:             "AirflowTriggerFailed",
				Message:            msg,
				ObservedGeneration: rag.Generation,
			})
			degraded = true
			continue
		}
		rag.Status.LastIngestionRunID = run.DagRunID
		rag.Status.LastIngestionDAGID = dag
		marks[kb.Name] = ingestionMark{Generation: rag.Generation, RunID: run.DagRunID, DAG: dag}
		done = append(done, triggeredKB{name: kb.Name, runID: run.DagRunID, dag: dag})
	}
	if len(done) == 0 {
		return degraded, nil
	}
	// Snapshot after status updates and before the annotation-only patch.
	// Patch copies the API response back onto rag and would drop the run id
	// that has not been written to status yet. The run id is also stored in
	// the annotation so a later status-write failure can be repaired.
	original := rag.DeepCopy()
	rag.Annotations = writeIngestionMarks(rag.Annotations, marks)
	if err := r.Patch(ctx, rag, client.MergeFrom(original)); err != nil {
		return degraded, err
	}
	rag.Status = original.Status
	return degraded, nil
}

func (r *RAGPipelineReconciler) SetupWithManager(mgr ctrl.Manager) error {
	// Same env contract as WarbleAppReconciler. Without this, RAGPipeline
	// knowledge bases never start rag_ingest even when Airflow is configured.
	if r.Airflow == nil && os.Getenv("AIRFLOW_BASE_URL") != "" {
		r.Airflow = airflow.New(
			os.Getenv("AIRFLOW_BASE_URL"),
			os.Getenv("AIRFLOW_USERNAME"),
			os.Getenv("AIRFLOW_PASSWORD"),
		)
	}
	return ctrl.NewControllerManagedBy(mgr).
		For(&warblev1alpha1.RAGPipeline{}).
		Owns(&warblev1alpha1.WarbleApp{}).
		Complete(r)
}
