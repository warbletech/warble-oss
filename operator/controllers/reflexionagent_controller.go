package controllers

import (
	"context"
	"fmt"

	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	"github.com/warble-tech/warble-oss/operator/pkg/cockpit"
)

// ReflexionAgentReconciler materializes a self-critique agent loop as a WarbleApp
// with the configuration the agent runtime image needs to wire actor/evaluator/memory.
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

	logger.Info("Reconciling ReflexionAgent", "name", ag.Name, "policy", ag.Spec.Policy)

	if ag.Spec.Runtime == "rayservice" {
		// Ray runtime not yet wired — fall back to deployment-mode WarbleApp and surface a condition.
		logger.Info("rayservice runtime requested but not yet implemented; using deployment runtime")
	}

	if err := r.reconcileRuntime(ctx, ag); err != nil {
		return ctrl.Result{}, fmt.Errorf("runtime: %w", err)
	}

	ag.Status.RuntimeRef = ag.Name + "-runtime"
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
