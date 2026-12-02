package controllers

import (
	"encoding/json"
	"testing"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
)

func TestPendingKnowledgeBasesSkipsAlreadyTriggered(t *testing.T) {
	t.Parallel()
	kbs := []warblev1alpha1.KnowledgeBaseRef{{Name: "handbook"}, {Name: "faq"}}
	annotations := map[string]string{
		kbIngestionAnnotation("handbook"): "2",
	}
	pending := pendingKnowledgeBases(annotations, 2, kbs)
	if len(pending) != 1 || pending[0].Name != "faq" {
		t.Fatalf("pending = %#v, want only faq", pending)
	}
	if again := pendingKnowledgeBases(annotations, 3, kbs); len(again) != 2 {
		t.Fatalf("new generation should retry both, got %d", len(again))
	}
}

func TestParseXComCount(t *testing.T) {
	t.Parallel()
	cases := []struct {
		raw  string
		want int64
		ok   bool
	}{
		{raw: "3", want: 3, ok: true},
		{raw: "3.0", want: 3, ok: true},
		{raw: `"4"`, want: 4, ok: true},
		{raw: `{"indexed_documents": 5}`, want: 5, ok: true},
		{raw: "null", ok: false},
	}
	for _, tc := range cases {
		got, ok := parseXComCount(json.RawMessage(tc.raw))
		if ok != tc.ok || got != tc.want {
			t.Fatalf("raw %s: got (%d, %v), want (%d, %v)", tc.raw, got, ok, tc.want, tc.ok)
		}
	}
}
