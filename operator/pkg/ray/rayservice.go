// Package ray builds KubeRay RayService objects as unstructured.Unstructured
// to avoid pulling the kuberay Go module into the operator's dependency graph.
package ray

import (
	"context"

	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// GVK is the GroupVersionKind for KubeRay RayService (ray.io/v1).
var GVK = schema.GroupVersionKind{
	Group:   "ray.io",
	Version: "v1",
	Kind:    "RayService",
}

// Spec describes the agent loop RayService to materialise.
type Spec struct {
	Name      string
	Namespace string
	Image     string
	Replicas  int32
	// Env is a pre-serialised slice of Kubernetes EnvVar objects expressed as
	// map[string]interface{} so the caller drives secret refs without
	// importing corev1 here.
	Env    []map[string]interface{}
	Labels map[string]string
}

// EnvVar returns a plain-value env entry for use in Spec.Env.
func EnvVar(name, value string) map[string]interface{} {
	return map[string]interface{}{"name": name, "value": value}
}

// EnvVarFromSecret returns a secretKeyRef env entry for use in Spec.Env.
func EnvVarFromSecret(name, secretName, key string) map[string]interface{} {
	return map[string]interface{}{
		"name": name,
		"valueFrom": map[string]interface{}{
			"secretKeyRef": map[string]interface{}{
				"name": secretName,
				"key":  key,
			},
		},
	}
}

// Build returns an unstructured RayService. The caller must set an owner ref
// before calling Apply.
func Build(s Spec) *unstructured.Unstructured {
	replicas := s.Replicas
	if replicas == 0 {
		replicas = 2
	}
	envIface := make([]interface{}, len(s.Env))
	for i, e := range s.Env {
		envIface[i] = e
	}
	containers := func(name string) []interface{} {
		return []interface{}{
			map[string]interface{}{
				"name":  name,
				"image": s.Image,
				"env":   envIface,
			},
		}
	}
	obj := &unstructured.Unstructured{
		Object: map[string]interface{}{
			"apiVersion": GVK.GroupVersion().String(),
			"kind":       GVK.Kind,
			"metadata": map[string]interface{}{
				"name":      s.Name,
				"namespace": s.Namespace,
				"labels":    labelToIface(s.Labels),
			},
			"spec": map[string]interface{}{
				// serveConfigV2 is left empty; the agent image registers its
				// own serve deployment at startup via serve.run().
				"serveConfigV2": "",
				"rayClusterConfig": map[string]interface{}{
					"rayVersion": "2.9.0",
					"headGroupSpec": map[string]interface{}{
						"rayStartParams": map[string]interface{}{},
						"template": map[string]interface{}{
							"spec": map[string]interface{}{
								"containers": containers("ray-head"),
							},
						},
					},
					"workerGroupSpecs": []interface{}{
						map[string]interface{}{
							"groupName":      "agent-workers",
							"replicas":       int64(replicas),
							"minReplicas":    int64(1),
							"maxReplicas":    int64(replicas * 2),
							"rayStartParams": map[string]interface{}{},
							"template": map[string]interface{}{
								"spec": map[string]interface{}{
									"containers": containers("ray-worker"),
								},
							},
						},
					},
				},
			},
		},
	}
	obj.SetGroupVersionKind(GVK)
	return obj
}

// Apply creates or patches (spec-only) a RayService.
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
	existing.Object["spec"] = obj.Object["spec"]
	existing.SetLabels(mergeLabels(existing.GetLabels(), obj.GetLabels()))
	return c.Update(ctx, existing)
}

func labelToIface(m map[string]string) map[string]interface{} {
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
