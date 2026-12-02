package controllers

import "testing"

func TestShouldTriggerIngestion(t *testing.T) {
	t.Parallel()
	const key = ingestionGenerationAnnotation
	cases := []struct {
		name        string
		annotations map[string]string
		generation  int64
		lastRun     string
		want        bool
	}{
		{name: "first run", generation: 1, want: true},
		{
			name:        "poll of the same generation",
			annotations: map[string]string{key: "2"},
			generation:  2,
			lastRun:     "warble-1",
			want:        false,
		},
		{
			name:        "spec changed",
			annotations: map[string]string{key: "2"},
			generation:  3,
			lastRun:     "warble-1",
			want:        true,
		},
		{
			name:        "annotation without a run id still triggers",
			annotations: map[string]string{key: "4"},
			generation:  4,
			want:        true,
		},
	}
	for _, tc := range cases {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got := shouldTriggerIngestion(tc.annotations, tc.generation, tc.lastRun)
			if got != tc.want {
				t.Fatalf("shouldTrigger = %v, want %v", got, tc.want)
			}
		})
	}
}
