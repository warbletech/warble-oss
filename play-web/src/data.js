// Same-origin status checks, proxied by the play-frakma-proxy nginx ConfigMap
// (warble-gcp-v3.0: k8s/overlays/warble-byok/frontends/play-frakma-proxy-config.yaml). Paths must not change.
export const STATUS_CHECKS = [
  { id: "qdrant", name: "Qdrant", path: "/status/qdrant" },
  { id: "reflexion-engine", name: "reflexion-engine", path: "/status/reflexion-engine" },
  { id: "phoenix", name: "Arize Phoenix", path: "/status/phoenix" },
];

export const CHARTS = [
  { name: "starling-ex-ce", ref: "oci://ghcr.io/warbletech/charts/starling-ex-ce", version: "0.1.0", license: "Apache-2.0" },
  { name: "project-sandbox", ref: "oci://ghcr.io/warbletech/charts/project-sandbox", version: "0.1.0", license: "Apache-2.0" },
];

export const IMAGE = { ref: "ghcr.io/warbletech/warble-linux:0.4.0", license: "GPL-2.0-only" };

export const helmPull = (c) => `helm pull ${c.ref} --version ${c.version}`;
export const dockerPull = (i) => `docker pull ${i.ref}`;
