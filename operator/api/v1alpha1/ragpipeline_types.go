package v1alpha1

import metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

// RAGPipelineSpec defines a retrieval-augmented generation pipeline composed
// of an embedder, a vector store, a retriever, optional knowledge bases for
// scheduled ingestion, and a generation model.
type RAGPipelineSpec struct {
	Embedder       ModelRef           `json:"embedder"`
	VectorStore    VectorStoreRef     `json:"vectorStore"`
	Retriever      RetrieverSpec      `json:"retriever,omitempty"`
	KnowledgeBases []KnowledgeBaseRef `json:"knowledgeBases,omitempty"`
	Generator      ModelRef           `json:"generator"`

	// SystemPrompt for the generator (templated with {context} {query}).
	SystemPrompt string `json:"systemPrompt,omitempty"`

	// ServeAs creates a WarbleApp for the pipeline gateway when set.
	ServeAs *PipelineServeSpec `json:"serveAs,omitempty"`
}

type PipelineServeSpec struct {
	// Image of the RAG gateway (FastAPI service that orchestrates retrieve→generate).
	Image string `json:"image"`
	// +kubebuilder:default=2
	Replicas int32        `json:"replicas,omitempty"`
	Ingress  *IngressSpec `json:"ingress,omitempty"`
	// +kubebuilder:default=8000
	Port int32 `json:"port,omitempty"`
}

type RAGPipelineStatus struct {
	// +kubebuilder:validation:Enum=Pending;Provisioning;Indexing;Ready;Degraded;Failed
	Phase string `json:"phase,omitempty"`

	EmbedderRef        string `json:"embedderRef,omitempty"`
	GeneratorRef       string `json:"generatorRef,omitempty"`
	GatewayRef         string `json:"gatewayRef,omitempty"`
	IndexedDocuments   int64  `json:"indexedDocuments,omitempty"`
	LastIngestionRunID string `json:"lastIngestionRunId,omitempty"`
	LastIngestionDAGID string `json:"lastIngestionDagId,omitempty"`
	ObservedGeneration int64  `json:"observedGeneration,omitempty"`

	Conditions []metav1.Condition `json:"conditions,omitempty"`
}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:printcolumn:name="Generator",type=string,JSONPath=`.spec.generator.model`
// +kubebuilder:printcolumn:name="VectorStore",type=string,JSONPath=`.spec.vectorStore.provider`
// +kubebuilder:printcolumn:name="Phase",type=string,JSONPath=`.status.phase`
// +kubebuilder:printcolumn:name="Docs",type=integer,JSONPath=`.status.indexedDocuments`
// +kubebuilder:printcolumn:name="Age",type=date,JSONPath=`.metadata.creationTimestamp`
// +kubebuilder:resource:shortName=rag

type RAGPipeline struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`
	Spec              RAGPipelineSpec   `json:"spec,omitempty"`
	Status            RAGPipelineStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true
type RAGPipelineList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []RAGPipeline `json:"items"`
}
