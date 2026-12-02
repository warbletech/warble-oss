package controllers

import (
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	warblev1alpha1 "github.com/warble-tech/warble-oss/operator/api/v1alpha1"
)

func TestSelectVectorStoreDSNKey(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		sec  *corev1.Secret
		want string
	}{
		{name: "nil secret falls back to DATABASE_URL", want: "DATABASE_URL"},
		{
			name: "canonical key",
			sec:  secretData(map[string]string{"DATABASE_URL": "postgres://db"}),
			want: "DATABASE_URL",
		},
		{
			name: "legacy url key",
			sec:  secretData(map[string]string{"url": "postgres://db"}),
			want: "url",
		},
		{
			name: "canonical wins when both are set",
			sec: secretData(map[string]string{
				"DATABASE_URL": "postgres://canonical",
				"url":          "postgres://legacy",
			}),
			want: "DATABASE_URL",
		},
		{
			name: "empty canonical does not hide url",
			sec: &corev1.Secret{Data: map[string][]byte{
				"DATABASE_URL": {},
				"url":          []byte("postgres://legacy"),
			}},
			want: "url",
		},
	}
	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := selectVectorStoreDSNKey(tc.sec); got != tc.want {
				t.Fatalf("key %q, want %q", got, tc.want)
			}
		})
	}
}

func TestBuildGatewayEnvUsesSelectedDSNKey(t *testing.T) {
	t.Parallel()
	rag := &warblev1alpha1.RAGPipeline{
		ObjectMeta: metav1.ObjectMeta{Name: "docs", Namespace: "warble-system"},
		Spec: warblev1alpha1.RAGPipelineSpec{
			Embedder:  warblev1alpha1.ModelRef{ServingMode: "kserve"},
			Generator: warblev1alpha1.ModelRef{ServingMode: "external"},
			VectorStore: warblev1alpha1.VectorStoreRef{
				Provider:            "pgvector",
				Collection:          "docs",
				ConnectionSecretRef: warblev1alpha1.SecretRef{Name: "pgvector-connection"},
			},
		},
	}
	env := buildGatewayEnv(rag, "url")
	got := findEnv(env, "DATABASE_URL")
	if got == nil || got.ValueFrom == nil || got.ValueFrom.SecretKeyRef == nil {
		t.Fatalf("DATABASE_URL env = %#v", got)
	}
	ref := got.ValueFrom.SecretKeyRef
	if ref.Name != "pgvector-connection" || ref.Key != "url" {
		t.Fatalf("secret ref %s/%s, want pgvector-connection/url", ref.Name, ref.Key)
	}
	if got.Value != "" {
		t.Fatal("DATABASE_URL must come from the Secret, not a literal")
	}
}

func secretData(values map[string]string) *corev1.Secret {
	data := make(map[string][]byte, len(values))
	for k, v := range values {
		data[k] = []byte(v)
	}
	return &corev1.Secret{Data: data}
}

func findEnv(env []warblev1alpha1.EnvVar, name string) *warblev1alpha1.EnvVar {
	for i := range env {
		if env[i].Name == name {
			return &env[i]
		}
	}
	return nil
}
