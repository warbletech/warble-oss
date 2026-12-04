// Package v1alpha1 defines the warble.io/v1alpha1 API types.
// Build the controller with: kubebuilder create api --group warble.io --version v1alpha1 --kind WarbleApp
package v1alpha1

import (
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// WarbleAppSpec defines the desired state of a WarbleApp.
type WarbleAppSpec struct {
	// Stack is a short label recorded on child objects (warble.io/stack).
	// Historical values include Warble product names; use "custom" for a
	// generic application that is not part of those products.
	// +kubebuilder:validation:Enum=reflexion;kestrel;frontend;api;custom
	Stack string `json:"stack"`

	// Image is the container image to deploy.
	Image string `json:"image"`

	// +kubebuilder:default=2
	// +kubebuilder:validation:Minimum=1
	// +kubebuilder:validation:Maximum=50
	Replicas int32 `json:"replicas,omitempty"`

	// Resources for the main container.
	Resources *ResourceRequirements `json:"resources,omitempty"`

	// Ingress config — creates an nginx Ingress if enabled.
	Ingress *IngressSpec `json:"ingress,omitempty"`

	// MLServing — creates a KServe InferenceService alongside the deployment.
	MLServing *MLServingSpec `json:"mlServing,omitempty"`

	// Env vars injected into all containers.
	Env []EnvVar `json:"env,omitempty"`

	// Port the container listens on. Defaults to 8080.
	// Set to 8000 for FastAPI ai-server, 3000 for Next.js frontend.
	// +kubebuilder:default=8080
	// +kubebuilder:validation:Minimum=1
	// +kubebuilder:validation:Maximum=65535
	Port int32 `json:"port,omitempty"`

	// Airflow DAG linkage — triggers DAG on rollout events.
	Airflow *AirflowSpec `json:"airflow,omitempty"`

	// ServiceAccountName is the name of the ServiceAccount to use to run this pod.
	ServiceAccountName string `json:"serviceAccountName,omitempty"`

	// NodeSelector is an optional pod nodeSelector for the application
	// Deployment. If empty, no nodeSelector is set, so the pod can schedule
	// on a generic cluster. (Earlier operator versions always set
	// warble.io/pool=workload; set that here if you still need it.)
	NodeSelector map[string]string `json:"nodeSelector,omitempty"`

	// Volumes allows specifying extra volumes for the pod.
	// +kubebuilder:pruning:PreserveUnknownFields
	Volumes []corev1.Volume `json:"volumes,omitempty"`

	// VolumeMounts allows specifying extra volume mounts for the main container.
	// +kubebuilder:pruning:PreserveUnknownFields
	VolumeMounts []corev1.VolumeMount `json:"volumeMounts,omitempty"`
}

type ResourceRequirements struct {
	Requests ResourceList `json:"requests,omitempty"`
	Limits   ResourceList `json:"limits,omitempty"`
}

type ResourceList struct {
	CPU    string `json:"cpu,omitempty"`
	Memory string `json:"memory,omitempty"`
	GPU    string `json:"nvidia.com/gpu,omitempty"`
}

type IngressSpec struct {
	Enabled    bool   `json:"enabled,omitempty"`
	Host       string `json:"host,omitempty"`
	TLSEnabled bool   `json:"tlsEnabled,omitempty"`
	// IngressClassName selects an IngressClass. If empty, the cluster default is used.
	IngressClassName string `json:"ingressClassName,omitempty"`
	// ClusterIssuer, if set, is written as the cert-manager.io/cluster-issuer
	// annotation. If empty, no cert-manager annotation is added.
	ClusterIssuer string `json:"clusterIssuer,omitempty"`
}

type MLServingSpec struct {
	Enabled  bool   `json:"enabled,omitempty"`
	ModelURI string `json:"modelUri,omitempty"`
	// +kubebuilder:validation:Enum=triton;mlserver;torchserve;ollama
	Runtime string `json:"runtime,omitempty"`
	// ModelFormat is the KServe model format, e.g. sklearn, xgboost, lightgbm,
	// pytorch, tensorflow, onnx, mlflow. Defaults from runtime
	// (mlserver→sklearn, torchserve→pytorch, triton→triton).
	ModelFormat string `json:"modelFormat,omitempty"`
	GPUEnabled  bool   `json:"gpuEnabled,omitempty"`
}

type EnvVar struct {
	Name      string        `json:"name"`
	Value     string        `json:"value,omitempty"`
	ValueFrom *EnvVarSource `json:"valueFrom,omitempty"`
}

type EnvVarSource struct {
	SecretKeyRef *SecretKeySelector `json:"secretKeyRef,omitempty"`
}

type SecretKeySelector struct {
	Name string `json:"name"`
	Key  string `json:"key"`
}

type AirflowSpec struct {
	DagID            string `json:"dagId,omitempty"`
	ScheduleInterval string `json:"scheduleInterval,omitempty"`
}

// WarbleAppStatus reflects the observed state of a WarbleApp.
type WarbleAppStatus struct {
	// +kubebuilder:validation:Enum=Pending;Deploying;Running;Degraded;Failed
	Phase string `json:"phase,omitempty"`

	AvailableReplicas   int32  `json:"availableReplicas,omitempty"`
	InferenceServiceRef string `json:"inferenceServiceRef,omitempty"`
	ObservedGeneration  int64  `json:"observedGeneration,omitempty"`

	Conditions []metav1.Condition `json:"conditions,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:printcolumn:name="Stack",type=string,JSONPath=`.spec.stack`
// +kubebuilder:printcolumn:name="Replicas",type=integer,JSONPath=`.spec.replicas`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Age",type=date,JSONPath=`.metadata.creationTimestamp`
// +kubebuilder:resource:shortName=wapp

// WarbleApp is the Schema for the warbleapps API.
type WarbleApp struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   WarbleAppSpec   `json:"spec,omitempty"`
	Status WarbleAppStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// WarbleAppList contains a list of WarbleApp.
type WarbleAppList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []WarbleApp `json:"items"`
}
