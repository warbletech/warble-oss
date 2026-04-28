package v1alpha1

import metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

// ReflexionAgentSpec defines a self-critiquing agent loop:
// actor → evaluator → reflector → memory, optionally grounded in a RAGPipeline.
type ReflexionAgentSpec struct {
	// Actor is the primary generation model (the "doer").
	Actor ModelRef `json:"actor"`

	// Evaluator critiques actor outputs (typically a stronger or instruction-tuned model).
	Evaluator ModelRef `json:"evaluator"`

	// Reflector synthesizes critiques into self-improvement notes for memory.
	// If unset, Evaluator is reused.
	Reflector *ModelRef `json:"reflector,omitempty"`

	// Policy identifier (e.g. "self-critique-v2", "react", "tot").
	// +kubebuilder:default=self-critique-v2
	Policy string `json:"policy,omitempty"`

	// +kubebuilder:default=3
	// +kubebuilder:validation:Minimum=1
	// +kubebuilder:validation:Maximum=20
	MaxIterations int32 `json:"maxIterations,omitempty"`

	// SuccessThreshold — evaluator score (0..1) at which the loop exits early.
	// +kubebuilder:default="0.85"
	SuccessThreshold string `json:"successThreshold,omitempty"`

	// Memory backs episodic memory across runs.
	Memory MemoryStoreRef `json:"memory"`

	// RAGPipelineRef optionally grounds the actor with retrieval. Same-namespace.
	RAGPipelineRef *LocalObjectReference `json:"ragPipelineRef,omitempty"`

	// Tools the agent may call (function names exposed by the runtime).
	Tools []ToolRef `json:"tools,omitempty"`

	// TraceSink — where to ship reasoning traces.
	// +kubebuilder:validation:Enum=mlflow;langfuse;otel;none
	// +kubebuilder:default=mlflow
	TraceSink string `json:"traceSink,omitempty"`

	// Runtime selects the agent execution substrate.
	// +kubebuilder:validation:Enum=deployment;rayservice
	// +kubebuilder:default=deployment
	Runtime string `json:"runtime,omitempty"`

	// Image of the agent runtime container (must implement the warble agent protocol).
	Image string `json:"image"`

	// +kubebuilder:default=2
	Replicas int32 `json:"replicas,omitempty"`

	Ingress *IngressSpec `json:"ingress,omitempty"`

	// +kubebuilder:default=8000
	Port int32 `json:"port,omitempty"`
}

type LocalObjectReference struct {
	Name string `json:"name"`
}

type ToolRef struct {
	Name string `json:"name"`
	// +kubebuilder:validation:Enum=openfaas;http;builtin
	Type string `json:"type"`
	// FunctionName for openfaas tools, URL for http tools.
	Target string `json:"target,omitempty"`
}

type ReflexionAgentStatus struct {
	// +kubebuilder:validation:Enum=Pending;Provisioning;Ready;Degraded;Failed
	Phase string `json:"phase,omitempty"`

	RuntimeRef         string `json:"runtimeRef,omitempty"`
	ActorRef           string `json:"actorRef,omitempty"`
	EvaluatorRef       string `json:"evaluatorRef,omitempty"`
	EpisodesStored     int64  `json:"episodesStored,omitempty"`
	ObservedGeneration int64  `json:"observedGeneration,omitempty"`

	Conditions []metav1.Condition `json:"conditions,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:printcolumn:name="Policy",type=string,JSONPath=`.spec.policy`
// +kubebuilder:printcolumn:name="Actor",type=string,JSONPath=`.spec.actor.model`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Age",type=date,JSONPath=`.metadata.creationTimestamp`
// +kubebuilder:resource:shortName=ragent

type ReflexionAgent struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`
	Spec              ReflexionAgentSpec   `json:"spec,omitempty"`
	Status            ReflexionAgentStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true
type ReflexionAgentList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []ReflexionAgent `json:"items"`
}
