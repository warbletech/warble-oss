// Package kserve builds KServe InferenceService objects as unstructured.Unstructured
// to avoid pulling the full kserve Go module into the operator's dependency graph.
package kserve

import (
	"context"

	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

var GVK = schema.GroupVersionKind{
	Group:   "serving.kserve.io",
	Version: "v1beta1",
	Kind:    "InferenceService",
}

type Spec struct {
	Name      string
	Namespace string
	Runtime   string // triton | mlserver | torchserve | huggingface | sklearn | ollama
	// ModelFormat is the KServe model format (sklearn, xgboost, lightgbm,
	// pytorch, tensorflow, onnx, huggingface, mlflow, triton, ...). When empty
	// it is derived from Runtime (see DefaultModelFormat).
	ModelFormat string
	ModelURI    string
	Model       string
	GPUEnabled  bool
	Labels      map[string]string
}

// KServe expects spec.predictor.model.modelFormat.name to be a model format
// (sklearn, pytorch, ...), not a serving engine. Our CRDs historically only
// carried the engine (`runtime`), which KServe rejected with
// NoSupportingRuntime (#6). Runtime now selects the KServe ServingRuntime and
// ModelFormat (or this default) fills modelFormat.
var defaultFormats = map[string]string{
	"mlserver":    "sklearn", // MLServer also serves xgboost, lightgbm, mlflow: set modelFormat for those
	"torchserve":  "pytorch",
	"triton":      "triton",
	"huggingface": "huggingface",
	"sklearn":     "sklearn",
	"ollama":      "ollama", // needs a custom ClusterServingRuntime that supports format "ollama"
}

// DefaultModelFormat returns the model format used when none is set.
func DefaultModelFormat(runtime string) string {
	if f, ok := defaultFormats[runtime]; ok {
		return f
	}
	return runtime
}

// servingRuntimes pins the KServe built-in ClusterServingRuntime for engines
// that are a deliberate choice. Format-named runtimes (sklearn, huggingface)
// and ollama are left to KServe's automatic runtime selection.
var servingRuntimes = map[string]struct{ name, protocol string }{
	"mlserver":   {"kserve-mlserver", "v2"},
	"triton":     {"kserve-tritonserver", "v2"},
	"torchserve": {"kserve-torchserve", ""},
}

// Build returns an unstructured InferenceService for the given spec.
func Build(s Spec) *unstructured.Unstructured {
	format := s.ModelFormat
	if format == "" {
		format = DefaultModelFormat(s.Runtime)
	}
	model := map[string]interface{}{
		"modelFormat": map[string]interface{}{"name": format},
		"storageUri":  s.ModelURI,
	}
	if rt, ok := servingRuntimes[s.Runtime]; ok {
		model["runtime"] = rt.name
		if rt.protocol != "" {
			model["protocolVersion"] = rt.protocol
		}
	}
	predictor := map[string]interface{}{"model": model}
	if s.GPUEnabled {
		predictor["model"].(map[string]interface{})["resources"] = map[string]interface{}{
			"limits": map[string]interface{}{"nvidia.com/gpu": "1"},
		}
	}

	obj := &unstructured.Unstructured{
		Object: map[string]interface{}{
			"apiVersion": GVK.GroupVersion().String(),
			"kind":       GVK.Kind,
			"metadata": map[string]interface{}{
				"name":      s.Name,
				"namespace": s.Namespace,
				"labels":    toIfaceMap(s.Labels),
			},
			"spec": map[string]interface{}{
				"predictor": predictor,
			},
		},
	}
	obj.SetGroupVersionKind(GVK)
	return obj
}

// Apply creates or no-ops an InferenceService. Owner ref must be set by caller.
func Apply(ctx context.Context, c client.Client, obj *unstructured.Unstructured) error {
	existing := &unstructured.Unstructured{}
	existing.SetGroupVersionKind(GVK)
	err := c.Get(ctx, types.NamespacedName{
		Name:      obj.GetName(),
		Namespace: obj.GetNamespace(),
	}, existing)
	if errors.IsNotFound(err) {
		return c.Create(ctx, obj)
	}
	if err != nil {
		return err
	}
	// Patch spec only.
	existing.Object["spec"] = obj.Object["spec"]
	existing.SetLabels(mergeLabels(existing.GetLabels(), obj.GetLabels()))
	return c.Update(ctx, existing)
}

// ReadyURL extracts status.url from a fetched InferenceService, if populated.
func ReadyURL(obj *unstructured.Unstructured) string {
	url, _, _ := unstructured.NestedString(obj.Object, "status", "url")
	return url
}

func toIfaceMap(m map[string]string) map[string]interface{} {
	out := make(map[string]interface{}, len(m))
	for k, v := range m {
		out[k] = v
	}
	return out
}

func mergeLabels(a, b map[string]string) map[string]string {
	out := map[string]string{}
	for k, v := range a {
		out[k] = v
	}
	for k, v := range b {
		out[k] = v
	}
	return out
}
