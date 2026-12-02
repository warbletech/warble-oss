package cockpit

import (
	"testing"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
)

func TestMetricsPortFollowsSpec(t *testing.T) {
	t.Parallel()
	app := &warblev1alpha1.WarbleApp{
		ObjectMeta: metav1.ObjectMeta{Name: "api", Namespace: "warble-system"},
		Spec:       warblev1alpha1.WarbleAppSpec{Port: 8000},
	}
	if got := FromWarbleApp(app).Config["url"]; got != "http://api.warble-system.svc.cluster.local:8000/metrics" {
		t.Fatalf("warbleapp url %v", got)
	}

	unset := &warblev1alpha1.WarbleApp{
		ObjectMeta: metav1.ObjectMeta{Name: "api", Namespace: "warble-system"},
	}
	if got := FromWarbleApp(unset).Config["url"]; got != "http://api.warble-system.svc.cluster.local:8080/metrics" {
		t.Fatalf("default url %v", got)
	}

	rag := &warblev1alpha1.RAGPipeline{
		ObjectMeta: metav1.ObjectMeta{Name: "docs", Namespace: "warble-system"},
		Spec: warblev1alpha1.RAGPipelineSpec{
			ServeAs: &warblev1alpha1.PipelineServeSpec{Port: 8000},
		},
	}
	if got := FromRAGPipeline(rag).Config["url"]; got != "http://docs.warble-system.svc.cluster.local:8000/metrics" {
		t.Fatalf("rag url %v", got)
	}
}
