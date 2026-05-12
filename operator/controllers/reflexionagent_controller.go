package controllers

import (
	"context"
	"fmt"

	"k8s.io/apimachinery/pkg/api/errors"
	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	"github.com/warble-tech/warble-oss/operator/pkg/cockpit"
	"github.com/warble-tech/warble-oss/operator/pkg/ray"
)

// ReflexionAgentReconciler materializes a self-critique agent loop as either a
// KubeRay RayService (runtime=rayservice) or a WarbleApp deployment
// (runtime=deployment, default).
type ReflexionAgentReconciler struct {
	client.Client
	Scheme  *runtime.Scheme
	Cockpit *cockpit.Registrar
}

// +kubebuilder:rbac:groups=warble.io,resources=reflexionagents,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=warble.io,resources=reflexionagents/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=warble.io,resources=warbleapps,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=ray.io,resources=rayservices,verbs=get;list;watch;create;update;patch;delete

func (r *ReflexionAgentReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	ag := &warblev1alpha1.ReflexionAgent{}
	if err := r.Get(ctx, req.NamespacedName, ag); err != nil {
		if errors.IsNotFound(err) {
			return ctrl.Result{}, nil
		}
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling ReflexionAgent", "name", ag.Name, "policy", ag.Spec.Policy, "runtime", ag.Spec.Runtime)

	// Mark in-progress before touching child resources.
	apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
		Type:               "Progressing",
		Status:             metav1.ConditionTrue,
		Reason:             "Reconciling",
		Message:            "reconciler is provisioning runtime resources",
		ObservedGeneration: ag.Generation,
	})

	var runtimeRef string
	var reconcileErr error

	if ag.Spec.Runtime == "rayservice" {
		runtimeRef = ag.Name + "-runtime"
		reconcileErr = r.reconcileRayService(ctx, ag)
	} else {
		runtimeRef = ag.Name + "-runtime"
		reconcileErr = r.reconcileRuntime(ctx, ag)
	}

	if reconcileErr != nil {
		apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionFalse,
			Reason:             "RuntimeFailed",
			Message:            reconcileErr.Error(),
			ObservedGeneration: ag.Generation,
		})
		apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionTrue,
			Reason:             "RuntimeFailed",
			Message:            reconcileErr.Error(),
			ObservedGeneration: ag.Generation,
		})
		apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionFalse,
			Reason:             "RuntimeFailed",
			Message:            "runtime reconciliation failed",
			ObservedGeneration: ag.Generation,
		})
		ag.Status.Phase = "Degraded"
		_ = r.Status().Update(ctx, ag)
		return ctrl.Result{}, fmt.Errorf("runtime: %w", reconcileErr)
	}

	readyReason := "RuntimeDeployed"
	if ag.Spec.Runtime == "rayservice" {
		readyReason = "RayServiceDeployed"
	}
	apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
		Type:               "Ready",
		Status:             metav1.ConditionTrue,
		Reason:             readyReason,
		Message:            "agent runtime is provisioned",
		ObservedGeneration: ag.Generation,
	})
	apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
		Type:               "Degraded",
		Status:             metav1.ConditionFalse,
		Reason:             readyReason,
		Message:            "no degraded conditions",
		ObservedGeneration: ag.Generation,
	})
	apimeta.SetStatusCondition(&ag.Status.Conditions, metav1.Condition{
		Type:               "Progressing",
		Status:             metav1.ConditionFalse,
		Reason:             readyReason,
		Message:            "reconciliation complete",
		ObservedGeneration: ag.Generation,
	})

	ag.Status.RuntimeRef = runtimeRef
	ag.Status.ActorRef = ag.Spec.Actor.Model
	ag.Status.EvaluatorRef = ag.Spec.Evaluator.Model
	ag.Status.Phase = "Ready"
	ag.Status.ObservedGeneration = ag.Generation
	if err := r.Status().Update(ctx, ag); err != nil {
		return ctrl.Result{}, err
	}
	if r.Cockpit.Enabled() {
		if err := r.Cockpit.Register(ctx, cockpit.FromReflexionAgent(ag)); err != nil {
			logger.Info("cockpit register failed (non-fatal)", "err", err)
		}
	}
	return ctrl.Result{}, nil
}

// reconcileRayService creates or updates a KubeRay RayService that runs the
// agent loop image. It uses unstructured.Unstructured against ray.io/v1 so
// the kuberay Go module is not required.
func (r *ReflexionAgentReconciler) reconcileRayService(ctx context.Context, ag *warblev1alpha1.ReflexionAgent) error {
	env := buildRayEnv(ag)
	obj := ray.Build(ray.Spec{
		Name:      ag.Name + "-runtime",
		Namespace: ag.Namespace,
		Image:     ag.Spec.Image,
		Replicas:  ag.Spec.Replicas,
		Env:       env,
		Labels: map[string]string{
			"app":              ag.Name + "-runtime",
			"warble.io/stack":  "reflexion",
			"warble.io/agent":  ag.Name,
			"warble.io/engine": "ray",
		},
	})
	if err := ctrl.SetControllerReference(ag, obj, r.Scheme); err != nil {
		return err
	}
	return ray.Apply(ctx, r.Client, obj)
}

// buildRayEnv converts the ReflexionAgent spec into a slice of unstructured
// env entries suitable for the ray.Spec.Env field.
func buildRayEnv(ag *warblev1alpha1.ReflexionAgent) []map[string]interface{} {
	plain := []struct{ k, v string }{
		{"AGENT_NAME", ag.Name},
		{"AGENT_POLICY", ag.Spec.Policy},
		{"AGENT_MAX_ITERATIONS", fmt.Sprintf("%d", ag.Spec.MaxIterations)},
		{"AGENT_SUCCESS_THRESHOLD", ag.Spec.SuccessThreshold},
		{"ACTOR_MODEL", ag.Spec.Actor.Model},
		{"ACTOR_ENDPOINT", ag.Spec.Actor.Endpoint},
		{"EVALUATOR_MODEL", ag.Spec.Evaluator.Model},
		{"EVALUATOR_ENDPOINT", ag.Spec.Evaluator.Endpoint},
		{"MEMORY_BACKEND", ag.Spec.Memory.Backend},
		{"MEMORY_NAMESPACE", ag.Spec.Memory.Namespace},
		{"TRACE_SINK", ag.Spec.TraceSink},
	}
	env := make([]map[string]interface{}, 0, len(plain)+4)
	for _, kv := range plain {
		env = append(env, ray.EnvVar(kv.k, kv.v))
	}
	if ag.Spec.RAGPipelineRef != nil {
		env = append(env, ray.EnvVar("RAG_PIPELINE", ag.Spec.RAGPipelineRef.Name))
	}
	if ag.Spec.Reflector != nil {
		env = append(env, ray.EnvVar("REFLECTOR_MODEL", ag.Spec.Reflector.Model))
		env = append(env, ray.EnvVar("REFLECTOR_ENDPOINT", ag.Spec.Reflector.Endpoint))
	}
	if ag.Spec.Actor.APIKeyRef != nil {
		env = append(env, ray.EnvVarFromSecret("ACTOR_API_KEY",
			ag.Spec.Actor.APIKeyRef.Name, ag.Spec.Actor.APIKeyRef.Key))
	}
	if ag.Spec.Evaluator.APIKeyRef != nil {
		env = append(env, ray.EnvVarFromSecret("EVALUATOR_API_KEY",
			ag.Spec.Evaluator.APIKeyRef.Name, ag.Spec.Evaluator.APIKeyRef.Key))
	}
	if ag.Spec.Memory.ConnectionSecretRef.Name != "" {
		env = append(env, ray.EnvVarFromSecret("MEMORY_URL",
			ag.Spec.Memory.ConnectionSecretRef.Name, "url"))
	}
	return env
}

func (r *ReflexionAgentReconciler) reconcileRuntime(ctx context.Context, ag *warblev1alpha1.ReflexionAgent) error {
	app := &warblev1alpha1.WarbleApp{}
	app.Name = ag.Name + "-runtime"
	app.Namespace = ag.Namespace

	env := []warblev1alpha1.EnvVar{
		{Name: "AGENT_NAME", Value: ag.Name},
		{Name: "AGENT_POLICY", Value: ag.Spec.Policy},
		{Name: "AGENT_MAX_ITERATIONS", Value: fmt.Sprintf("%d", ag.Spec.MaxIterations)},
		{Name: "AGENT_SUCCESS_THRESHOLD", Value: ag.Spec.SuccessThreshold},
		{Name: "ACTOR_MODEL", Value: ag.Spec.Actor.Model},
		{Name: "ACTOR_ENDPOINT", Value: ag.Spec.Actor.Endpoint},
		{Name: "EVALUATOR_MODEL", Value: ag.Spec.Evaluator.Model},
		{Name: "EVALUATOR_ENDPOINT", Value: ag.Spec.Evaluator.Endpoint},
		{Name: "MEMORY_BACKEND", Value: ag.Spec.Memory.Backend},
		{Name: "MEMORY_NAMESPACE", Value: ag.Spec.Memory.Namespace},
		{Name: "TRACE_SINK", Value: ag.Spec.TraceSink},
	}
	if ag.Spec.RAGPipelineRef != nil {
		env = append(env, warblev1alpha1.EnvVar{Name: "RAG_PIPELINE", Value: ag.Spec.RAGPipelineRef.Name})
	}
	if ag.Spec.Reflector != nil {
		env = append(env,
			warblev1alpha1.EnvVar{Name: "REFLECTOR_MODEL", Value: ag.Spec.Reflector.Model},
			warblev1alpha1.EnvVar{Name: "REFLECTOR_ENDPOINT", Value: ag.Spec.Reflector.Endpoint},
		)
	}
	if ag.Spec.Actor.APIKeyRef != nil {
		env = append(env, warblev1alpha1.EnvVar{
			Name: "ACTOR_API_KEY",
			ValueFrom: &warblev1alpha1.EnvVarSource{
				SecretKeyRef: &warblev1alpha1.SecretKeySelector{
					Name: ag.Spec.Actor.APIKeyRef.Name,
					Key:  ag.Spec.Actor.APIKeyRef.Key,
				},
			},
		})
	}
	if ag.Spec.Evaluator.APIKeyRef != nil {
		env = append(env, warblev1alpha1.EnvVar{
			Name: "EVALUATOR_API_KEY",
			ValueFrom: &warblev1alpha1.EnvVarSource{
				SecretKeyRef: &warblev1alpha1.SecretKeySelector{
					Name: ag.Spec.Evaluator.APIKeyRef.Name,
					Key:  ag.Spec.Evaluator.APIKeyRef.Key,
				},
			},
		})
	}
	if ag.Spec.Memory.ConnectionSecretRef.Name != "" {
		env = append(env, warblev1alpha1.EnvVar{
			Name: "MEMORY_URL",
			ValueFrom: &warblev1alpha1.EnvVarSource{
				SecretKeyRef: &warblev1alpha1.SecretKeySelector{
					Name: ag.Spec.Memory.ConnectionSecretRef.Name,
					Key:  "url",
				},
			},
		})
	}

	app.Spec = warblev1alpha1.WarbleAppSpec{
		Stack:    "reflexion",
		Image:    ag.Spec.Image,
		Replicas: ag.Spec.Replicas,
		Port:     ag.Spec.Port,
		Ingress:  ag.Spec.Ingress,
		Env:      env,
	}

	if err := ctrl.SetControllerReference(ag, app, r.Scheme); err != nil {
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

func (r *ReflexionAgentReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&warblev1alpha1.ReflexionAgent{}).
		Owns(&warblev1alpha1.WarbleApp{}).
		Complete(r)
}
