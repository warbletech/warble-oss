import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = JSON.parse(readFileSync(join(root, "play-web/services.json"), "utf8"));
const patch = JSON.parse(
  readFileSync(join(root, "k8s/play-web/ingress-play-subhosts-patch.json"), "utf8"),
);
const proxy = readFileSync(join(root, "k8s/play-web/play-subhosts-proxy.yaml"), "utf8");
const dnsScript = join(root, "scripts/play/subhosts-dns.sh");
const expected = ["reflexion-play.frakma.io", "phoenix-play.frakma.io"];

test("services.json uses single-level -play hosts for reflexion and phoenix", () => {
  const byId = Object.fromEntries(cfg.services.map((s) => [s.id, s]));
  assert.equal(byId["reflexion-engine"].url, "https://reflexion-play.frakma.io/");
  assert.equal(byId.phoenix.url, "https://phoenix-play.frakma.io/");
  assert.notEqual(byId["reflexion-engine"].status, "live");
  assert.notEqual(byId.phoenix.status, "live");
});

test("Ingress patch adds both hosts to play-frakma-proxy on warble-demo", () => {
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

test("proxy fragment routes -play hosts and keeps auth_request", () => {
  for (const host of expected) {
    assert.match(proxy, new RegExp(`server_name ${host.replace(/\./g, "\\.")};`));
  }
  assert.match(proxy, /proxy_pass http:\/\/reflexion-engine\.warblecloud-ai\.svc\.cluster\.local:8080;/);
  assert.match(proxy, /proxy_pass http:\/\/phoenix\.phoenix\.svc\.cluster\.local:6006;/);
  assert.match(proxy, /auth_request \/_cf_access_auth;/);
  assert.doesNotMatch(proxy, /reflexion\.play\.frakma\.io|phoenix\.play\.frakma\.io/);
});

test("DNS plan mode lists both hosts and does not apply", () => {
  const r = spawnSync("bash", [dnsScript, "plan"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  for (const host of expected) assert.match(r.stdout, new RegExp(`A ${host.replace(/\./g, "\\.")}`));
  assert.match(r.stdout, /plan only; nothing changed/);
  assert.doesNotMatch(r.stdout, /created A|updated A/);
});
