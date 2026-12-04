// Package controllers implements WarbleApp / RAGPipeline / ReflexionAgent reconciliation.
package controllers

import (
	"context"
	"fmt"
	"os"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	"k8s.io/apimachinery/pkg/api/errors"
	apimeta "k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/apimachinery/pkg/util/intstr"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/log"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	"github.com/warble-tech/warble-oss/operator/pkg/airflow"
	"github.com/warble-tech/warble-oss/operator/pkg/cockpit"
	"github.com/warble-tech/warble-oss/operator/pkg/kserve"
)

// WarbleAppReconciler reconciles WarbleApp objects.
type WarbleAppReconciler struct {
	client.Client
	Scheme  *runtime.Scheme
	Airflow *airflow.Client
	Cockpit *cockpit.Registrar
}

// +kubebuilder:rbac:groups=warble.io,resources=warbleapps,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=warble.io,resources=warbleapps/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=warble.io,resources=warbleapps/finalizers,verbs=update
// +kubebuilder:rbac:groups=apps,resources=deployments,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=core,resources=services,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=networking.k8s.io,resources=ingresses,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=serving.kserve.io,resources=inferenceservices,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=core,resources=events,verbs=create;patch

func (r *WarbleAppReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	logger := log.FromContext(ctx)

	app := &warblev1alpha1.WarbleApp{}
	if err := r.Get(ctx, req.NamespacedName, app); err != nil {
		if errors.IsNotFound(err) {
			return ctrl.Result{}, nil
		}
		return ctrl.Result{}, err
	}

	logger.Info("Reconciling WarbleApp", "name", app.Name, "stack", app.Spec.Stack)

	if err := r.reconcileDeployment(ctx, app); err != nil {
		return ctrl.Result{}, fmt.Errorf("deployment: %w", err)
	}
	if err := r.reconcileService(ctx, app); err != nil {
		return ctrl.Result{}, fmt.Errorf("service: %w", err)
	}
	if app.Spec.Ingress != nil && app.Spec.Ingress.Enabled {
		if err := r.reconcileIngress(ctx, app); err != nil {
			return ctrl.Result{}, fmt.Errorf("ingress: %w", err)
		}
	}
	if app.Spec.MLServing != nil && app.Spec.MLServing.Enabled {
		if err := r.reconcileInferenceService(ctx, app); err != nil {
			return ctrl.Result{}, fmt.Errorf("inferenceservice: %w", err)
		}
	}
	if app.Spec.Airflow != nil && app.Spec.Airflow.DagID != "" && r.Airflow != nil {
		if _, err := r.Airflow.TriggerDAG(ctx, app.Spec.Airflow.DagID, map[string]interface{}{
			"warbleapp":  app.Name,
			"namespace":  app.Namespace,
			"image":      app.Spec.Image,
			"generation": app.Generation,
		}); err != nil {
			logger.Error(err, "airflow trigger failed (non-fatal)")
		}
	}

	return r.updateStatus(ctx, app)
}

func appPort(app *warblev1alpha1.WarbleApp) int32 {
	if app.Spec.Port > 0 {
		return app.Spec.Port
	}
	return 8080
}

func (r *WarbleAppReconciler) reconcileDeployment(ctx context.Context, app *warblev1alpha1.WarbleApp) error {
	replicas := app.Spec.Replicas
	if replicas == 0 {
		replicas = 2
	}
	port := appPort(app)
	deploy := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:      app.Name,
			Namespace: app.Namespace,
			Labels:    labelsFor(app),
		},
		Spec: appsv1.DeploymentSpec{
			Replicas: &replicas,
			Selector: &metav1.LabelSelector{MatchLabels: labelsFor(app)},
			Template: corev1.PodTemplateSpec{
				ObjectMeta: metav1.ObjectMeta{Labels: labelsFor(app)},
				Spec: corev1.PodSpec{
					Containers: []corev1.Container{{
						Name:         app.Name,
						Image:        app.Spec.Image,
						Ports:        []corev1.ContainerPort{{ContainerPort: port, Name: "http"}},
						Env:          buildEnv(app.Spec.Env),
						VolumeMounts: app.Spec.VolumeMounts,
					}},
					NodeSelector:       nodeSelectorFor(app),
					ServiceAccountName: app.Spec.ServiceAccountName,
					Volumes:            app.Spec.Volumes,
				},
			},
		},
	}
	if err := ctrl.SetControllerReference(app, deploy, r.Scheme); err != nil {
		return err
	}

	existing := &appsv1.Deployment{}
	err := r.Get(ctx, types.NamespacedName{Name: app.Name, Namespace: app.Namespace}, existing)
	if errors.IsNotFound(err) {
		return r.Create(ctx, deploy)
	}
	if err != nil {
		return err
	}
	existing.Spec.Replicas = &replicas
	existing.Spec.Template.Spec.Containers[0].Image = app.Spec.Image
	existing.Spec.Template.Spec.Containers[0].Env = buildEnv(app.Spec.Env)
	existing.Spec.Template.Spec.Containers[0].VolumeMounts = app.Spec.VolumeMounts
	existing.Spec.Template.Spec.ServiceAccountName = app.Spec.ServiceAccountName
	existing.Spec.Template.Spec.Volumes = app.Spec.Volumes
	existing.Spec.Template.Spec.NodeSelector = nodeSelectorFor(app)
	return r.Update(ctx, existing)
}

func (r *WarbleAppReconciler) reconcileService(ctx context.Context, app *warblev1alpha1.WarbleApp) error {
	svc := &corev1.Service{
		ObjectMeta: metav1.ObjectMeta{
			Name:      app.Name,
			Namespace: app.Namespace,
			Labels:    labelsFor(app),
		},
		Spec: corev1.ServiceSpec{
			Selector: labelsFor(app),
			Ports:    []corev1.ServicePort{{Port: appPort(app), TargetPort: intstr.FromInt32(appPort(app)), Name: "http"}},
			Type:     corev1.ServiceTypeClusterIP,
		},
	}
	if err := ctrl.SetControllerReference(app, svc, r.Scheme); err != nil {
		return err
	}
	existing := &corev1.Service{}
	err := r.Get(ctx, types.NamespacedName{Name: app.Name, Namespace: app.Namespace}, existing)
	if errors.IsNotFound(err) {
		return r.Create(ctx, svc)
	}
	return err
}

func (r *WarbleAppReconciler) reconcileIngress(ctx context.Context, app *warblev1alpha1.WarbleApp) error {
	pathType := networkingv1.PathTypePrefix
	ing := &networkingv1.Ingress{
		ObjectMeta: metav1.ObjectMeta{
			Name:        app.Name,
			Namespace:   app.Namespace,
			Labels:      labelsFor(app),
			Annotations: ingressAnnotationsFor(app),
		},
		Spec: networkingv1.IngressSpec{
			IngressClassName: ingressClassNameFor(app),
			Rules: []networkingv1.IngressRule{{
				Host: app.Spec.Ingress.Host,
				IngressRuleValue: networkingv1.IngressRuleValue{
					HTTP: &networkingv1.HTTPIngressRuleValue{
						Paths: []networkingv1.HTTPIngressPath{{
							Path:     "/",
							PathType: &pathType,
							Backend: networkingv1.IngressBackend{
								Service: &networkingv1.IngressServiceBackend{
									Name: app.Name,
									Port: networkingv1.ServiceBackendPort{Number: appPort(app)},
								},
							},
						}},
					},
				},
			}},
		},
	}
	if app.Spec.Ingress.TLSEnabled {
		ing.Spec.TLS = []networkingv1.IngressTLS{{
			Hosts:      []string{app.Spec.Ingress.Host},
			SecretName: app.Name + "-tls",
		}}
	}
	if err := ctrl.SetControllerReference(app, ing, r.Scheme); err != nil {
		return err
	}
	existing := &networkingv1.Ingress{}
	err := r.Get(ctx, types.NamespacedName{Name: app.Name, Namespace: app.Namespace}, existing)
	if errors.IsNotFound(err) {
		return r.Create(ctx, ing)
	}
	return err
}

func (r *WarbleAppReconciler) reconcileInferenceService(ctx context.Context, app *warblev1alpha1.WarbleApp) error {
	isvc := kserve.Build(kserve.Spec{
		Name:        app.Name + "-serving",
		Namespace:   app.Namespace,
		Runtime:     app.Spec.MLServing.Runtime,
		ModelFormat: app.Spec.MLServing.ModelFormat,
		ModelURI:    app.Spec.MLServing.ModelURI,
		GPUEnabled:  app.Spec.MLServing.GPUEnabled,
		Labels:      labelsFor(app),
	})
	if err := ctrl.SetControllerReference(app, isvc, r.Scheme); err != nil {
		return err
	}
	app.Status.InferenceServiceRef = isvc.GetName()
	return kserve.Apply(ctx, r.Client, isvc)
}

func (r *WarbleAppReconciler) updateStatus(ctx context.Context, app *warblev1alpha1.WarbleApp) (ctrl.Result, error) {
	deploy := &appsv1.Deployment{}
	if err := r.Get(ctx, types.NamespacedName{Name: app.Name, Namespace: app.Namespace}, deploy); err != nil {
		return ctrl.Result{}, err
	}

	app.Status.AvailableReplicas = deploy.Status.AvailableReplicas
	app.Status.ObservedGeneration = app.Generation

	desired := app.Spec.Replicas
	if desired == 0 {
		desired = 2
	}

	switch {
	case deploy.Status.AvailableReplicas == desired:
		app.Status.Phase = "Running"
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionTrue,
			Reason:             "DeploymentAvailable",
			Message:            fmt.Sprintf("all %d replicas are available", desired),
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionFalse,
			Reason:             "DeploymentAvailable",
			Message:            "deployment is fully available",
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionFalse,
			Reason:             "DeploymentAvailable",
			Message:            "no degraded conditions",
			ObservedGeneration: app.Generation,
		})
	case deploy.Status.AvailableReplicas == 0:
		app.Status.Phase = "Deploying"
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionFalse,
			Reason:             "DeploymentUnavailable",
			Message:            "no replicas are available yet",
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionTrue,
			Reason:             "WaitingForDeployment",
			Message:            fmt.Sprintf("waiting for deployment to roll out (%d/%d)", deploy.Status.AvailableReplicas, desired),
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionFalse,
			Reason:             "WaitingForDeployment",
			Message:            "deployment is starting",
			ObservedGeneration: app.Generation,
		})
	default:
		app.Status.Phase = "Degraded"
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionFalse,
			Reason:             "InsufficientReplicas",
			Message:            fmt.Sprintf("%d/%d replicas available", deploy.Status.AvailableReplicas, desired),
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Progressing",
			Status:             metav1.ConditionFalse,
			Reason:             "InsufficientReplicas",
			Message:            "deployment has insufficient replicas",
			ObservedGeneration: app.Generation,
		})
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Degraded",
			Status:             metav1.ConditionTrue,
			Reason:             "InsufficientReplicas",
			Message:            fmt.Sprintf("%d/%d replicas available", deploy.Status.AvailableReplicas, desired),
			ObservedGeneration: app.Generation,
		})
	}

	// If an InferenceService was also reconciled, annotate it in conditions.
	if app.Status.InferenceServiceRef != "" {
		apimeta.SetStatusCondition(&app.Status.Conditions, metav1.Condition{
			Type:               "Ready",
			Status:             metav1.ConditionTrue,
			Reason:             "InferenceServiceCreated",
			Message:            fmt.Sprintf("InferenceService %s reconciled", app.Status.InferenceServiceRef),
			ObservedGeneration: app.Generation,
		})
	}

	if err := r.Status().Update(ctx, app); err != nil {
		return ctrl.Result{}, err
	}
	if app.Status.Phase == "Running" && r.Cockpit.Enabled() {
		if err := r.Cockpit.Register(ctx, cockpit.FromWarbleApp(app)); err != nil {
			log.FromContext(ctx).Info("cockpit register failed (non-fatal)", "err", err)
		}
	}
	return ctrl.Result{}, nil
}

func (r *WarbleAppReconciler) SetupWithManager(mgr ctrl.Manager) error {
	if r.Airflow == nil && os.Getenv("AIRFLOW_BASE_URL") != "" {
		r.Airflow = airflow.New(
			os.Getenv("AIRFLOW_BASE_URL"),
			os.Getenv("AIRFLOW_USERNAME"),
			os.Getenv("AIRFLOW_PASSWORD"),
		)
	}
	return ctrl.NewControllerManagedBy(mgr).
		For(&warblev1alpha1.WarbleApp{}).
		Owns(&appsv1.Deployment{}).
		Owns(&corev1.Service{}).
		Owns(&networkingv1.Ingress{}).
		Complete(r)
}

func nodeSelectorFor(app *warblev1alpha1.WarbleApp) map[string]string {
	if len(app.Spec.NodeSelector) == 0 {
		return nil
	}
	out := make(map[string]string, len(app.Spec.NodeSelector))
	for k, v := range app.Spec.NodeSelector {
		out[k] = v
	}
	return out
}

func ingressAnnotationsFor(app *warblev1alpha1.WarbleApp) map[string]string {
	if app.Spec.Ingress == nil || app.Spec.Ingress.ClusterIssuer == "" {
		return nil
	}
	return map[string]string{
		"cert-manager.io/cluster-issuer": app.Spec.Ingress.ClusterIssuer,
	}
}

func ingressClassNameFor(app *warblev1alpha1.WarbleApp) *string {
	if app.Spec.Ingress == nil || app.Spec.Ingress.IngressClassName == "" {
		return nil
	}
	name := app.Spec.Ingress.IngressClassName
	return &name
}

func labelsFor(app *warblev1alpha1.WarbleApp) map[string]string {
	return map[string]string{
		"app":             app.Name,
		"warble.io/stack": app.Spec.Stack,
		"warble.io/app":   app.Name,
	}
}

func buildEnv(env []warblev1alpha1.EnvVar) []corev1.EnvVar {
	out := make([]corev1.EnvVar, 0, len(env))
	for _, e := range env {
		ev := corev1.EnvVar{Name: e.Name, Value: e.Value}
		if e.ValueFrom != nil && e.ValueFrom.SecretKeyRef != nil {
			ev.ValueFrom = &corev1.EnvVarSource{
				SecretKeyRef: &corev1.SecretKeySelector{
					LocalObjectReference: corev1.LocalObjectReference{Name: e.ValueFrom.SecretKeyRef.Name},
					Key:                  e.ValueFrom.SecretKeyRef.Key,
				},
			}
		}
		out = append(out, ev)
	}
	return out
}
