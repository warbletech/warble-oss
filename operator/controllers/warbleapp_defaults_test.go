package controllers

import (
	"testing"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func TestNodeSelectorFor(t *testing.T) {
	t.Parallel()
	app := &warblev1alpha1.WarbleApp{ObjectMeta: metav1.ObjectMeta{Name: "demo"}}
	if got := nodeSelectorFor(app); got != nil {
		t.Fatalf("empty spec should not set a nodeSelector, got %#v", got)
	}
	app.Spec.NodeSelector = map[string]string{"warble.io/pool": "workload"}
	got := nodeSelectorFor(app)
	if got["warble.io/pool"] != "workload" {
		t.Fatalf("expected caller-provided selector, got %#v", got)
	}
	got["other"] = "x"
	if _, ok := app.Spec.NodeSelector["other"]; ok {
		t.Fatal("nodeSelectorFor should copy the map")
	}
}

func TestIngressAnnotationsAndClass(t *testing.T) {
	t.Parallel()
	app := &warblev1alpha1.WarbleApp{Spec: warblev1alpha1.WarbleAppSpec{}}
	if got := ingressAnnotationsFor(app); got != nil {
		t.Fatalf("no ingress spec: expected nil annotations, got %#v", got)
	}
	if got := ingressClassNameFor(app); got != nil {
		t.Fatalf("no ingress spec: expected nil class, got %v", *got)
	}
	app.Spec.Ingress = &warblev1alpha1.IngressSpec{Enabled: true, Host: "app.example.com"}
	if got := ingressAnnotationsFor(app); got != nil {
		t.Fatalf("no clusterIssuer: expected nil annotations, got %#v", got)
	}
	if got := ingressClassNameFor(app); got != nil {
		t.Fatalf("no ingressClassName: expected nil class, got %v", *got)
	}
	app.Spec.Ingress.ClusterIssuer = "letsencrypt-prod"
	app.Spec.Ingress.IngressClassName = "nginx"
	ann := ingressAnnotationsFor(app)
	if ann["cert-manager.io/cluster-issuer"] != "letsencrypt-prod" {
		t.Fatalf("issuer annotation: %#v", ann)
	}
	class := ingressClassNameFor(app)
	if class == nil || *class != "nginx" {
		t.Fatalf("class: %v", class)
	}
}
