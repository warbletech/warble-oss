// Source builders — turn warble.io custom resources into cockpit datasource payloads.
package cockpit

import (
	"fmt"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
)

// FromReflexionAgent renders a Source for a ReflexionAgent.
// Type is `prometheus` because the agent runtime exposes /metrics; the
// extra `kind`+`namespace` fields in config carry the original CR identity
// for the cockpit UI to render.
func FromReflexionAgent(ag *warblev1alpha1.ReflexionAgent) Source {
	return Source{
		Name: fmt.Sprintf("reflexion-%s-%s", ag.Namespace, ag.Name),
		Type: "prometheus",
		Config: map[string]interface{}{
			"url":        fmt.Sprintf("http://%s-runtime.%s.svc.cluster.local:%d/metrics", ag.Name, ag.Namespace, defaultPort(ag.Spec.Port, 8080)),
			"kind":       "ReflexionAgent",
			"namespace":  ag.Namespace,
			"crName":     ag.Name,
			"runtimeRef": ag.Status.RuntimeRef,
			"image":      ag.Spec.Image,
		},
	}
}

// FromWarbleApp renders a Source for a WarbleApp's HTTP service.
func FromWarbleApp(app *warblev1alpha1.WarbleApp) Source {
	return Source{
		Name: fmt.Sprintf("warbleapp-%s-%s", app.Namespace, app.Name),
		Type: "prometheus",
		Config: map[string]interface{}{
			"url":       fmt.Sprintf("http://%s.%s.svc.cluster.local:%d/metrics", app.Name, app.Namespace, defaultPort(app.Spec.Port, 8080)),
			"kind":      "WarbleApp",
			"namespace": app.Namespace,
			"crName":    app.Name,
			"image":     app.Spec.Image,
		},
	}
}

// FromRAGPipeline renders a Source for a RAGPipeline.
func FromRAGPipeline(p *warblev1alpha1.RAGPipeline) Source {
	port := int32(8080)
	if p.Spec.ServeAs != nil {
		port = defaultPort(p.Spec.ServeAs.Port, 8080)
	}
	return Source{
		Name: fmt.Sprintf("rag-%s-%s", p.Namespace, p.Name),
		Type: "prometheus",
		Config: map[string]interface{}{
			"url":       fmt.Sprintf("http://%s.%s.svc.cluster.local:%d/metrics", p.Name, p.Namespace, port),
			"kind":      "RAGPipeline",
			"namespace": p.Namespace,
			"crName":    p.Name,
		},
	}
}

func defaultPort(p, def int32) int32 {
	if p == 0 {
		return def
	}
	return p
}
