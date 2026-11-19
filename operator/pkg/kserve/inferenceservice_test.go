package kserve

import "testing"

func model(t *testing.T, s Spec) map[string]interface{} {
	t.Helper()
	obj := Build(s)
	spec := obj.Object["spec"].(map[string]interface{})
	return spec["predictor"].(map[string]interface{})["model"].(map[string]interface{})
}

func TestBuildMapsRuntimeToModelFormatAndServingRuntime(t *testing.T) {
	cases := []struct {
		runtime, format, wantFormat, wantRuntime, wantProtocol string
	}{
		// #6: runtime=mlserver used to become modelFormat "mlserver" → NoSupportingRuntime.
		{"mlserver", "", "sklearn", "kserve-mlserver", "v2"},
		{"mlserver", "xgboost", "xgboost", "kserve-mlserver", "v2"},
		{"torchserve", "", "pytorch", "kserve-torchserve", ""},
		{"triton", "onnx", "onnx", "kserve-tritonserver", "v2"},
		{"sklearn", "", "sklearn", "", ""},
		{"huggingface", "", "huggingface", "", ""},
	}
	for _, c := range cases {
		m := model(t, Spec{Name: "x", Namespace: "ns", Runtime: c.runtime, ModelFormat: c.format, ModelURI: "gs://b/m"})
		if got := m["modelFormat"].(map[string]interface{})["name"]; got != c.wantFormat {
			t.Errorf("runtime=%s format=%q: modelFormat=%v, want %s", c.runtime, c.format, got, c.wantFormat)
		}
		if got, _ := m["runtime"].(string); got != c.wantRuntime {
			t.Errorf("runtime=%s: servingRuntime=%q, want %q", c.runtime, got, c.wantRuntime)
		}
		if got, _ := m["protocolVersion"].(string); got != c.wantProtocol {
			t.Errorf("runtime=%s: protocolVersion=%q, want %q", c.runtime, got, c.wantProtocol)
		}
		if m["storageUri"] != "gs://b/m" {
			t.Errorf("storageUri lost: %v", m["storageUri"])
		}
	}
}

func TestBuildGPU(t *testing.T) {
	m := model(t, Spec{Name: "x", Namespace: "ns", Runtime: "triton", GPUEnabled: true})
	lim := m["resources"].(map[string]interface{})["limits"].(map[string]interface{})
	if lim["nvidia.com/gpu"] != "1" {
		t.Fatalf("gpu limit missing: %v", m)
	}
}
