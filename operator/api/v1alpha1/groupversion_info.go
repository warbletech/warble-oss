// Package v1alpha1 contains API Schema definitions for the warble.io v1alpha1 API group.
// +kubebuilder:object:generate=true
// +groupName=warble.io
package v1alpha1

import (
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/scheme"
)

var (
	GroupVersion  = schema.GroupVersion{Group: "warble.io", Version: "v1alpha1"}
	SchemeBuilder = &scheme.Builder{GroupVersion: GroupVersion}
	AddToScheme   = SchemeBuilder.AddToScheme
)

func init() {
	SchemeBuilder.Register(
		&WarbleApp{}, &WarbleAppList{},
		&RAGPipeline{}, &RAGPipelineList{},
		&ReflexionAgent{}, &ReflexionAgentList{},
	)
}
