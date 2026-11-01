// Static SAMPLE remediation proposals (warble-gcp-v3.0#93). Not real findings, not fetched, never applied.
// Text only: no manifests or patch bodies are stored or rendered here.
export const REMEDIATION_SAMPLES = [
  { id: "s1", finding: "Container runs as root", targetKind: "Deployment", targetName: "example-web", generator: "rules", state: "proposal", source: "sample" },
  { id: "s2", finding: "No memory limit set", targetKind: "Deployment", targetName: "example-worker", generator: "rules", state: "proposal", source: "sample" },
  { id: "s3", finding: "Image tag is not pinned (uses :latest)", targetKind: "CronJob", targetName: "example-report", generator: "rules", state: "proposal", source: "sample" },
  { id: "s4", finding: "Readiness probe missing", targetKind: "StatefulSet", targetName: "example-db", generator: "LLM", state: "proposal", source: "sample" },
];
