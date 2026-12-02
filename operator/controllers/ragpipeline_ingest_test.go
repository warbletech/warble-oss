package controllers

import (
	"encoding/json"
	"testing"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
)

func TestPendingKnowledgeBasesSkipsRecordedRuns(t *testing.T) {
	t.Parallel()
	kbs := []warblev1alpha1.KnowledgeBaseRef{{Name: "handbook"}, {Name: "faq"}}
	marks := map[string]ingestionMark{
		"handbook": {Generation: 2, RunID: "warble-1", DAG: "rag_ingest"},
	}
	annotations := writeIngestionMarks(nil, marks)
	pending := pendingKnowledgeBases(annotations, 2, kbs)
	if len(pending) != 1 || pending[0].Name != "faq" {
		t.Fatalf("pending = %#v, want only faq", pending)
	}
	// A marker with no run id is not done. Status may have been lost.
	emptyRun := writeIngestionMarks(nil, map[string]ingestionMark{
		"handbook": {Generation: 2},
	})
	again := pendingKnowledgeBases(emptyRun, 2, kbs)
	if len(again) != 2 {
		t.Fatalf("missing run id should retry, got %#v", again)
	}
	if names := pendingKnowledgeBases(annotations, 3, kbs); len(names) != 2 {
		t.Fatalf("new generation should retry both, got %d", len(names))
	}
}

func TestRestoreIngestionStatusFromAnnotation(t *testing.T) {
	t.Parallel()
	rag := &warblev1alpha1.RAGPipeline{}
	rag.Generation = 4
	rag.Spec.KnowledgeBases = []warblev1alpha1.KnowledgeBaseRef{{Name: "handbook"}, {Name: "faq"}}
	marks := map[string]ingestionMark{
		"handbook": {Generation: 4, RunID: "warble-9", DAG: "rag_ingest"},
		"faq":      {Generation: 4, RunID: "warble-10", DAG: "rag_ingest"},
	}
	restoreIngestionStatus(rag, marks)
	if rag.Status.LastIngestionRunID != "warble-10" || rag.Status.LastIngestionDAGID != "rag_ingest" {
		t.Fatalf("status not restored from the last run: %#v", rag.Status)
	}
	rag.Status.LastIngestionRunID = "keep"
	restoreIngestionStatus(rag, marks)
	if rag.Status.LastIngestionRunID != "keep" {
		t.Fatal("existing run id was overwritten")
	}
}

func TestIngestionAnnotationUsesOneValidKey(t *testing.T) {
	t.Parallel()
	marks := map[string]ingestionMark{
		"my-docs": {Generation: 1, RunID: "a", DAG: "rag_ingest"},
		"my_docs": {Generation: 1, RunID: "b", DAG: "rag_ingest"},
	}
	annotations := writeIngestionMarks(nil, marks)
	if _, ok := annotations[ingestionRunsAnnotation]; !ok {
		t.Fatal("expected the single ingestion annotation")
	}
	if len(annotations) != 1 {
		t.Fatalf("annotations = %#v", annotations)
	}
	parsed := parseIngestionMarks(annotations)
	if parsed["my-docs"].RunID != "a" || parsed["my_docs"].RunID != "b" {
		t.Fatalf("names collided: %#v", parsed)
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
