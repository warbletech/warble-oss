package v1alpha1

// ModelRef points to a model artifact + runtime. Backed by KServe InferenceService
// when ServingMode is "kserve", or a plain HTTP endpoint when "external".
type ModelRef struct {
	// +kubebuilder:validation:Enum=kserve;external;openfaas
	// +kubebuilder:default=kserve
	ServingMode string `json:"servingMode,omitempty"`

	// ModelURI for KServe (e.g. https://<acct>.blob.core.windows.net/<container>/<path>/, s3://..., gs://...).
	ModelURI string `json:"modelUri,omitempty"`

	// Runtime for KServe predictor.
	// +kubebuilder:validation:Enum=triton;mlserver;torchserve;ollama;huggingface;sklearn
	Runtime string `json:"runtime,omitempty"`

	// ModelFormat is the KServe model format (sklearn, pytorch, huggingface, ...).
	// Defaults from runtime when empty.
	ModelFormat string `json:"modelFormat,omitempty"`

	// Endpoint URL for ServingMode=external (e.g. https://api.openai.com/v1).
	Endpoint string `json:"endpoint,omitempty"`

	// APIKeyRef pulls bearer-token credentials for external endpoints.
	APIKeyRef *SecretKeySelector `json:"apiKeyRef,omitempty"`

	// Model identifier used by the runtime (e.g. "claude-opus-4-7", "nomic-embed-text").
	Model string `json:"model,omitempty"`

	GPUEnabled bool `json:"gpuEnabled,omitempty"`
}

// VectorStoreRef references an external vector database via secret-held connection info.
type VectorStoreRef struct {
	// +kubebuilder:validation:Enum=pgvector;qdrant;weaviate;pinecone;azure-aisearch
	Provider string `json:"provider"`

	// Collection / index / table name.
	Collection string `json:"collection"`

	// EmbeddingDim must match the embedder output dimension.
	// +kubebuilder:validation:Minimum=64
	EmbeddingDim int32 `json:"embeddingDim"`

	// ConnectionSecretRef points to a Secret with provider-specific keys.
	// pgvector reads key DATABASE_URL, or the legacy key "url" when
	// DATABASE_URL is absent. The gateway always receives env DATABASE_URL.
	ConnectionSecretRef SecretRef `json:"connectionSecretRef"`
}

type SecretRef struct {
	Name string `json:"name"`
}

// KnowledgeBaseRef defines an ingestion source. Reconciler triggers an Airflow
// DAG to embed + index documents into the VectorStore.
type KnowledgeBaseRef struct {
	Name string `json:"name"`

	// +kubebuilder:validation:Enum=s3;azureblob;gcs;http;git
	SourceType string `json:"sourceType"`

	// URI of the source (e.g. azureblob://kb/docs, https://example.com/docs.zip).
	URI string `json:"uri"`

	// AirflowDAG to trigger for ingestion (defaults to "rag_ingest").
	AirflowDAG string `json:"airflowDag,omitempty"`

	// ChunkSize in tokens.
	// +kubebuilder:default=512
	ChunkSize int32 `json:"chunkSize,omitempty"`

	// ChunkOverlap in tokens.
	// +kubebuilder:default=64
	ChunkOverlap int32 `json:"chunkOverlap,omitempty"`
}

type RetrieverSpec struct {
	// +kubebuilder:default=8
	// +kubebuilder:validation:Minimum=1
	// +kubebuilder:validation:Maximum=100
	TopK int32 `json:"topK,omitempty"`

	// +kubebuilder:validation:Enum=dense;sparse;hybrid
	// +kubebuilder:default=dense
	Mode string `json:"mode,omitempty"`

	// HybridAlpha — weight on dense scores when Mode=hybrid (0..1).
	HybridAlpha string `json:"hybridAlpha,omitempty"`

	// Reranker is an optional cross-encoder model.
	Reranker *ModelRef `json:"reranker,omitempty"`
}

type MemoryStoreRef struct {
	// +kubebuilder:validation:Enum=redis;postgres;in-memory
	Backend             string    `json:"backend"`
	ConnectionSecretRef SecretRef `json:"connectionSecretRef,omitempty"`
	// Namespace key for episodic memory partitioning per agent instance.
	Namespace string `json:"namespace,omitempty"`
}
