import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// play-web/ is the package root. Docker builds only copy this tree, so repo
// artifacts under k8s/ and scripts/ are optional (skipped when missing).
const playWebRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(playWebRoot, "..");
const cfg = JSON.parse(readFileSync(join(playWebRoot, "services.json"), "utf8"));
const patchPath = join(repoRoot, "k8s/play-web/ingress-play-subhosts-patch.json");
const proxyPath = join(repoRoot, "k8s/play-web/play-subhosts-proxy.yaml");
const dnsScript = join(repoRoot, "scripts/play/subhosts-dns.sh");
const hasRepoArtifacts = existsSync(patchPath) && existsSync(proxyPath) && existsSync(dnsScript);
const expected = ["reflexion-play.frakma.io", "phoenix-play.frakma.io"];

test("services.json uses single-level -play hosts for reflexion and phoenix", () => {
  const byId = Object.fromEntries(cfg.services.map((s) => [s.id, s]));
  assert.equal(byId["reflexion-engine"].url, "https://reflexion-play.frakma.io/");
  assert.equal(byId.phoenix.url, "https://phoenix-play.frakma.io/");
  assert.notEqual(byId["reflexion-engine"].status, "live");
  assert.notEqual(byId.phoenix.status, "live");
});

test("Ingress patch adds both hosts to play-frakma-proxy on warble-demo", { skip: !hasRepoArtifacts }, () => {
  const patch = JSON.parse(readFileSync(patchPath, "utf8"));
  assert.equal(patch.length, 2);
  const hosts = patch.map((op) => {
    assert.equal(op.op, "add");
    assert.equal(op.path, "/spec/rules/-");
    assert.equal(op.value.http.paths[0].backend.service.name, "play-frakma-proxy");
    assert.equal(op.value.http.paths[0].backend.service.port.number, 80);
    return op.value.host;
  });
  assert.deepEqual([...hosts].sort(), [...expected].sort());
});

test("proxy fragment routes -play hosts and keeps auth_request", { skip: !hasRepoArtifacts }, () => {
  const proxy = readFileSync(proxyPath, "utf8");
  for (const host of expected) {
    assert.match(proxy, new RegExp(`server_name ${host.replace(/\./g, "\\.")};`));
  }
  assert.match(proxy, /proxy_pass http:\/\/reflexion-engine\.warblecloud-ai\.svc\.cluster\.local:8080;/);
  assert.match(proxy, /proxy_pass http:\/\/phoenix\.phoenix\.svc\.cluster\.local:6006;/);
  assert.match(proxy, /auth_request \/_cf_access_auth;/);
  assert.doesNotMatch(proxy, /reflexion\.play\.frakma\.io|phoenix\.play\.frakma\.io/);
});

test("DNS plan mode lists both hosts and does not apply", { skip: !hasRepoArtifacts }, () => {
  const r = spawnSync("bash", [dnsScript, "plan"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  for (const host of expected) assert.match(r.stdout, new RegExp(`A ${host.replace(/\./g, "\\.")}`));
  assert.match(r.stdout, /plan only; nothing changed/);
  assert.doesNotMatch(r.stdout, /created A|updated A/);
});
