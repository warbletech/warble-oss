package controllers

import (
	"context"
	"testing"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime"
	clientgoscheme "k8s.io/client-go/kubernetes/scheme"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	"github.com/warble-tech/warble-oss/operator/pkg/kserve"
)

func TestAssessDeploymentPhases(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		deploy  *appsv1.Deployment
		desired int32
		phase   string
		ready   metav1.ConditionStatus
	}{
		{
			name:    "pending when status is empty",
			deploy:  &appsv1.Deployment{},
			desired: 2,
			phase:   "Pending",
			ready:   metav1.ConditionFalse,
		},
		{
			name:    "deploying when nothing is available",
			deploy:  deployWith(0, appsv1.DeploymentProgressing, corev1.ConditionTrue, "NewReplicaSetCreated", ""),
			desired: 2,
			phase:   "Deploying",
			ready:   metav1.ConditionFalse,
		},
		{
			name:    "running when available matches desired",
			deploy:  deployWith(2, appsv1.DeploymentAvailable, corev1.ConditionTrue, "MinimumReplicasAvailable", ""),
			desired: 2,
			phase:   "Running",
			ready:   metav1.ConditionTrue,
		},
		{
			name:    "degraded when only some replicas are available",
			deploy:  deployWith(1, appsv1.DeploymentAvailable, corev1.ConditionFalse, "MinimumReplicasUnavailable", ""),
			desired: 2,
			phase:   "Degraded",
			ready:   metav1.ConditionFalse,
		},
		{
			name:    "failed on replica failure",
			deploy:  deployWith(0, appsv1.DeploymentReplicaFailure, corev1.ConditionTrue, "ReplicaFailure", "pod crashed"),
			desired: 2,
			phase:   "Failed",
			ready:   metav1.ConditionFalse,
		},
		{
			name:    "failed when the progress deadline is exceeded",
			deploy:  deployWith(1, appsv1.DeploymentProgressing, corev1.ConditionFalse, "ProgressDeadlineExceeded", "timed out"),
			desired: 2,
			phase:   "Failed",
			ready:   metav1.ConditionFalse,
		},
	}
	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := assessDeployment(tc.deploy, tc.desired, 3)
			if got.Phase != tc.phase {
				t.Fatalf("phase %q, want %q", got.Phase, tc.phase)
			}
			if got.Ready.Status != tc.ready {
				t.Fatalf("Ready %s, want %s", got.Ready.Status, tc.ready)
			}
			if tc.phase != "Running" && !got.Requeue {
				t.Fatal("non-running phase should requeue")
			}
			if tc.phase == "Running" && got.Requeue {
				t.Fatal("running phase should not requeue")
			}
		})
	}
}

func TestDegradedDeploymentStaysNotReadyWhenInferenceServiceExists(t *testing.T) {
	t.Parallel()
	base := assessDeployment(deployWith(1, appsv1.DeploymentAvailable, corev1.ConditionFalse, "MinimumReplicasUnavailable", ""), 2, 4)
	if base.Phase != "Degraded" || base.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("setup phase=%s ready=%s", base.Phase, base.Ready.Status)
	}

	// The old controller set Ready=True solely because an InferenceService
	// object had been created, even when the Deployment was short of replicas.
	folded := foldInferenceService(base, inferenceService("True", "Ready", "up"), true, 4)
	if folded.Phase != "Degraded" {
		t.Fatalf("phase %q, want Degraded", folded.Phase)
	}
	if folded.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("Ready %s, want False while the Deployment is degraded", folded.Ready.Status)
	}
	if folded.Ready.Reason != "InsufficientReplicas" {
		t.Fatalf("Ready reason %q, want InsufficientReplicas", folded.Ready.Reason)
	}
}

func TestRunningDeploymentWaitsForInferenceService(t *testing.T) {
	t.Parallel()
	base := assessDeployment(deployWith(2, appsv1.DeploymentAvailable, corev1.ConditionTrue, "MinimumReplicasAvailable", ""), 2, 1)

	pending := foldInferenceService(base, inferenceService("", "", ""), true, 1)
	if pending.Phase != "Pending" || pending.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("no status: phase=%s ready=%s", pending.Phase, pending.Ready.Status)
	}

	notReady := foldInferenceService(base, inferenceService("False", "PredictorHostnameUnknown", "waiting"), true, 1)
	if notReady.Phase != "Deploying" || notReady.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("not ready: phase=%s ready=%s reason=%s", notReady.Phase, notReady.Ready.Status, notReady.Ready.Reason)
	}

	failed := foldInferenceService(base, inferenceService("False", "ModelLoadFailed", "model missing"), true, 1)
	if failed.Phase != "Failed" || failed.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("failed service: phase=%s ready=%s", failed.Phase, failed.Ready.Status)
	}

	ready := foldInferenceService(base, inferenceService("True", "Ready", "up"), true, 1)
	if ready.Phase != "Running" || ready.Ready.Status != metav1.ConditionTrue {
		t.Fatalf("both ready: phase=%s ready=%s", ready.Phase, ready.Ready.Status)
	}
	if !ready.Requeue {
		t.Fatal("serving health must keep requeueing; InferenceService is not watched")
	}

	inProgress := foldInferenceService(base, inferenceService("False", "NewObservedGenFailure", "new generation"), true, 1)
	if inProgress.Phase == "Failed" || inProgress.Ready.Status != metav1.ConditionFalse {
		t.Fatalf("in-progress serving: phase=%s ready=%s", inProgress.Phase, inProgress.Ready.Status)
	}
	unknown := foldInferenceService(base, inferenceService("Unknown", "ModelLoadFailed", "not settled"), true, 1)
	if unknown.Phase == "Failed" {
		t.Fatal("Unknown Ready status must not be Failed")
	}
}

func TestUpdateStatusDoesNotMarkDegradedAppReady(t *testing.T) {
	app := &warblev1alpha1.WarbleApp{
		ObjectMeta: metav1.ObjectMeta{Name: "model", Namespace: "warble-system"},
		Spec: warblev1alpha1.WarbleAppSpec{
			Stack:    "custom",
			Image:    "example/model:1",
			Replicas: 2,
			MLServing: &warblev1alpha1.MLServingSpec{
				Enabled: true,
			},
		},
	}
	app.Status.InferenceServiceRef = "model-serving"

	replicas := int32(2)
	deploy := &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Name: "model", Namespace: "warble-system"},
		Spec:       appsv1.DeploymentSpec{Replicas: &replicas},
		Status: appsv1.DeploymentStatus{
			ObservedGeneration: 1,
			Replicas:           2,
			AvailableReplicas:  1,
			UpdatedReplicas:    2,
			Conditions: []appsv1.DeploymentCondition{{
				Type:   appsv1.DeploymentAvailable,
				Status: corev1.ConditionFalse,
				Reason: "MinimumReplicasUnavailable",
			}},
		},
	}
	isvc := inferenceService("True", "Ready", "predictor ready")
	isvc.SetGroupVersionKind(kserve.GVK)
	isvc.SetName("model-serving")
	isvc.SetNamespace("warble-system")

	scheme := runtime.NewScheme()
	if err := clientgoscheme.AddToScheme(scheme); err != nil {
		t.Fatal(err)
	}
	if err := warblev1alpha1.AddToScheme(scheme); err != nil {
		t.Fatal(err)
	}
	c := fake.NewClientBuilder().
		WithScheme(scheme).
		WithStatusSubresource(&warblev1alpha1.WarbleApp{}).
		WithObjects(app, deploy, isvc).
		Build()

	r := &WarbleAppReconciler{Client: c, Scheme: scheme}
	if _, err := r.updateStatus(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	if app.Status.Phase != "Degraded" {
		t.Fatalf("phase %q, want Degraded", app.Status.Phase)
	}
	ready := findCondition(app.Status.Conditions, "Ready")
	if ready == nil || ready.Status != metav1.ConditionFalse {
		t.Fatalf("Ready condition = %#v, want False", ready)
	}
	if ready.Reason == "InferenceServiceCreated" {
		t.Fatal("Ready was set because the InferenceService exists, not because the workload is healthy")
	}

	stored := &warblev1alpha1.WarbleApp{}
	if err := c.Get(context.Background(), client.ObjectKeyFromObject(app), stored); err != nil {
		t.Fatal(err)
	}
	if stored.Status.Phase != "Degraded" {
		t.Fatalf("stored phase %q, want Degraded", stored.Status.Phase)
	}
}

func deployWith(available int32, condType appsv1.DeploymentConditionType, status corev1.ConditionStatus, reason, message string) *appsv1.Deployment {
	return &appsv1.Deployment{
		Status: appsv1.DeploymentStatus{
			ObservedGeneration: 1,
			AvailableReplicas:  available,
			UpdatedReplicas:    available,
			Conditions: []appsv1.DeploymentCondition{{
				Type:    condType,
				Status:  status,
				Reason:  reason,
				Message: message,
			}},
		},
	}
}

func inferenceService(status, reason, message string) *unstructured.Unstructured {
	obj := &unstructured.Unstructured{Object: map[string]interface{}{}}
	if status == "" && reason == "" && message == "" {
		return obj
	}
	cond := map[string]interface{}{"type": "Ready", "status": status}
	if reason != "" {
		cond["reason"] = reason
	}
	if message != "" {
		cond["message"] = message
	}
	_ = unstructured.SetNestedSlice(obj.Object, []interface{}{cond}, "status", "conditions")
	return obj
}

func findCondition(conds []metav1.Condition, typ string) *metav1.Condition {
	for i := range conds {
		if conds[i].Type == typ {
			return &conds[i]
		}
	}
	return nil
}
