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
	Name       string
	Namespace  string
	Runtime    string // triton | mlserver | torchserve | huggingface | sklearn
	ModelURI   string
	Model      string
	GPUEnabled bool
	Labels     map[string]string
}

// Build returns an unstructured InferenceService for the given spec.
func Build(s Spec) *unstructured.Unstructured {
	predictor := map[string]interface{}{
		"model": map[string]interface{}{
			"modelFormat": map[string]interface{}{"name": s.Runtime},
			"storageUri":  s.ModelURI,
		},
	}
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

