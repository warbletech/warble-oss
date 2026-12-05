package controllers

import (
	"fmt"
	"strings"

	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
)

// workloadAssessment is the status a WarbleApp should publish for one reconcile.
// Ready is true only when the Deployment is fully available and, when ML serving
// is enabled, the InferenceService is Ready as well.
type workloadAssessment struct {
	Phase       string
	Ready       metav1.Condition
	Progressing metav1.Condition
	Degraded    metav1.Condition
	Requeue     bool
}

func assessDeployment(deploy *appsv1.Deployment, desired int32, generation int64) workloadAssessment {
	available := int32(0)
	if deploy != nil {
		available = deploy.Status.AvailableReplicas
	}

	if reason, message, failed := deploymentFailed(deploy); failed {
		return workloadAssessment{
			Phase:       "Failed",
			Ready:       condition("Ready", metav1.ConditionFalse, reason, message, generation),
			Progressing: condition("Progressing", metav1.ConditionFalse, reason, message, generation),
			Degraded:    condition("Degraded", metav1.ConditionTrue, reason, message, generation),
			Requeue:     true,
		}
	}

	if deploymentPending(deploy) {
		msg := "deployment has not reported status yet"
		return workloadAssessment{
			Phase:       "Pending",
			Ready:       condition("Ready", metav1.ConditionFalse, "DeploymentPending", msg, generation),
			Progressing: condition("Progressing", metav1.ConditionTrue, "DeploymentPending", msg, generation),
			Degraded:    condition("Degraded", metav1.ConditionFalse, "DeploymentPending", msg, generation),
			Requeue:     true,
		}
	}

	switch {
	case available >= desired:
		msg := "all replicas are available"
		return workloadAssessment{
			Phase:       "Running",
			Ready:       condition("Ready", metav1.ConditionTrue, "DeploymentAvailable", msg, generation),
			Progressing: condition("Progressing", metav1.ConditionFalse, "DeploymentAvailable", msg, generation),
			Degraded:    condition("Degraded", metav1.ConditionFalse, "DeploymentAvailable", "no degraded conditions", generation),
		}
	case available == 0:
		msg := "no replicas are available yet"
		return workloadAssessment{
			Phase:       "Deploying",
			Ready:       condition("Ready", metav1.ConditionFalse, "DeploymentUnavailable", msg, generation),
			Progressing: condition("Progressing", metav1.ConditionTrue, "WaitingForDeployment", msg, generation),
			Degraded:    condition("Degraded", metav1.ConditionFalse, "WaitingForDeployment", "deployment is starting", generation),
			Requeue:     true,
		}
	default:
		msg := replicasMessage(available, desired)
		return workloadAssessment{
			Phase:       "Degraded",
			Ready:       condition("Ready", metav1.ConditionFalse, "InsufficientReplicas", msg, generation),
			Progressing: condition("Progressing", metav1.ConditionFalse, "InsufficientReplicas", "deployment has insufficient replicas", generation),
			Degraded:    condition("Degraded", metav1.ConditionTrue, "InsufficientReplicas", msg, generation),
			Requeue:     true,
		}
	}
}

// foldInferenceService combines Deployment health with InferenceService health.
// An InferenceService object existing is not enough to set Ready=True: the
// Deployment must be Running and the service's Ready condition must be True.
// found is false when the InferenceService has not been created yet.
func foldInferenceService(base workloadAssessment, obj *unstructured.Unstructured, found bool, generation int64) workloadAssessment {
	if !found || obj == nil {
		msg := "InferenceService has not been created yet"
		if base.Phase == "Running" {
			base.Phase = "Deploying"
		}
		base.Ready = condition("Ready", metav1.ConditionFalse, "InferenceServiceNotFound", msg, generation)
		if base.Phase != "Failed" && base.Phase != "Degraded" {
			base.Progressing = condition("Progressing", metav1.ConditionTrue, "InferenceServiceNotFound", msg, generation)
			base.Degraded = condition("Degraded", metav1.ConditionFalse, "InferenceServiceNotFound", msg, generation)
		}
		base.Requeue = true
		return base
	}

	ready, failed, reason, message := inferenceServiceReadiness(obj)
	if message == "" {
		message = "InferenceService is not ready"
	}
	if reason == "" {
		reason = "InferenceServiceNotReady"
	}

	if failed {
		base.Phase = "Failed"
		base.Ready = condition("Ready", metav1.ConditionFalse, reason, message, generation)
		base.Progressing = condition("Progressing", metav1.ConditionFalse, reason, message, generation)
		base.Degraded = condition("Degraded", metav1.ConditionTrue, reason, message, generation)
		base.Requeue = true
		return base
	}

	if !ready {
		// Keep a degraded or failed Deployment phase. A healthy Deployment
		// waiting on its InferenceService is Deploying, or Pending when the
		// service has no status yet.
		switch base.Phase {
		case "Failed", "Degraded":
		case "Running":
			if reason == "InferenceServicePending" {
				base.Phase = "Pending"
			} else {
				base.Phase = "Deploying"
			}
		default:
			if reason == "InferenceServicePending" {
				base.Phase = "Pending"
			}
		}
		base.Ready = condition("Ready", metav1.ConditionFalse, reason, message, generation)
		if base.Phase != "Degraded" && base.Phase != "Failed" {
			base.Progressing = condition("Progressing", metav1.ConditionTrue, reason, message, generation)
			base.Degraded = condition("Degraded", metav1.ConditionFalse, reason, message, generation)
		}
		base.Requeue = true
		return base
	}

	// InferenceService is Ready. That must not hide a Deployment that is not.
	if base.Phase != "Running" {
		base.Ready = condition("Ready", metav1.ConditionFalse, base.Ready.Reason, base.Ready.Message, generation)
		base.Requeue = true
		return base
	}

	msg := "deployment and InferenceService are ready"
	base.Ready = condition("Ready", metav1.ConditionTrue, "WorkloadReady", msg, generation)
	base.Progressing = condition("Progressing", metav1.ConditionFalse, "WorkloadReady", msg, generation)
	base.Degraded = condition("Degraded", metav1.ConditionFalse, "WorkloadReady", "no degraded conditions", generation)
	// Keep polling. SetupWithManager does not watch InferenceService: the
	// KServe CRD may be absent, and a watch would stop the manager from
	// starting. Owner refs are set, but a later Ready=False is only
	// observed on the next reconcile.
	base.Requeue = true
	return base
}

func deploymentFailed(deploy *appsv1.Deployment) (reason, message string, failed bool) {
	if deploy == nil {
		return "", "", false
	}
	for _, c := range deploy.Status.Conditions {
		if c.Type == appsv1.DeploymentReplicaFailure && c.Status == corev1.ConditionTrue {
			return "ReplicaFailure", firstNonEmpty(c.Message, "a replica failed"), true
		}
		if c.Type == appsv1.DeploymentProgressing && c.Status == corev1.ConditionFalse && c.Reason == "ProgressDeadlineExceeded" {
			return "ProgressDeadlineExceeded", firstNonEmpty(c.Message, "deployment progress deadline exceeded"), true
		}
	}
	return "", "", false
}

func deploymentPending(deploy *appsv1.Deployment) bool {
	if deploy == nil {
		return true
	}
	return deploy.Status.ObservedGeneration == 0 &&
		len(deploy.Status.Conditions) == 0 &&
		deploy.Status.AvailableReplicas == 0 &&
		deploy.Status.UpdatedReplicas == 0
}

func inferenceServiceReadiness(obj *unstructured.Unstructured) (ready, failed bool, reason, message string) {
	conds, found, err := unstructured.NestedSlice(obj.Object, "status", "conditions")
	if err != nil || !found || len(conds) == 0 {
		return false, false, "InferenceServicePending", "InferenceService has no status yet"
	}
	for _, raw := range conds {
		cond, ok := raw.(map[string]interface{})
		if !ok {
			continue
		}
		if cond["type"] != "Ready" {
			continue
		}
		status, _ := cond["status"].(string)
		reason, _ = cond["reason"].(string)
		message, _ = cond["message"].(string)
		switch status {
		case string(corev1.ConditionTrue):
			if reason == "" {
				reason = "InferenceServiceReady"
			}
			if message == "" {
				message = "InferenceService is ready"
			}
			return true, false, reason, message
		default:
			if inferenceServiceFailure(status, reason) {
				return false, true, reason, message
			}
			if reason == "" {
				reason = "InferenceServiceNotReady"
			}
			return false, false, reason, message
		}
	}
	return false, false, "InferenceServicePending", "InferenceService Ready condition is not set"
}

// inferenceServiceFailure reports a terminal serving failure. Status Unknown
// is still a rollout. A reason is terminal only when it ends in "failed" or
// names an error, an invalid spec, or a deadline. Substring "fail" is not
// enough: Knative uses NewObservedGenFailure while a new generation is
// still coming up.
func inferenceServiceFailure(status, reason string) bool {
	if !strings.EqualFold(status, string(corev1.ConditionFalse)) {
		return false
	}
	r := strings.ToLower(reason)
	switch {
	case strings.HasSuffix(r, "failed"):
		return true
	case strings.Contains(r, "error"):
		return true
	case strings.Contains(r, "invalid"):
		return true
	case strings.Contains(r, "deadline"):
		return true
	default:
		return false
	}
}

func condition(typ string, status metav1.ConditionStatus, reason, message string, generation int64) metav1.Condition {
	return metav1.Condition{
		Type:               typ,
		Status:             status,
		Reason:             reason,
		Message:            message,
		ObservedGeneration: generation,
	}
}

func replicasMessage(available, desired int32) string {
	return fmt.Sprintf("%d/%d replicas available", available, desired)
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}
