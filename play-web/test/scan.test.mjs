import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { scanText, scanTree, isNestedRegistryHost } from "../scripts/scan-registry.mjs";

const bad = (s) => assert.ok(scanText(s).length > 0, `should fail: ${s}`);
const ok = (s) => assert.deepEqual(scanText(s), [], `should pass: ${s}`);

test("docker pull from registry.frakma.io is blocked", () => {
  bad("docker pull registry.frakma.io/warbletech/warble-linux:0.4.0");
  bad("podman pull --quiet registry.frakma.io/x:1");
});
test("helm pull oci:// from registry.frakma.io is blocked", () => {
  bad("helm pull oci://registry.frakma.io/charts/starling-ex-ce --version 0.1.0");
});
test("nested registry hostnames are blocked", () => {
  bad("docker pull eu.registry.frakma.io/x");
  bad("see https://mirror.registry.frakma.io/v2/");
  bad("registry.play.frakma.io");
  bad("registry-eu.frakma.io");
  assert.equal(isNestedRegistryHost("a.b.registry.frakma.io"), true);
  assert.equal(isNestedRegistryHost("registry.frakma.io"), false);
  assert.equal(isNestedRegistryHost("play.frakma.io"), false);
  assert.equal(isNestedRegistryHost("reflexion-play.frakma.io"), false);
});
test("the TLS-failure sentence is allowed; other bare mentions are not", () => {
  ok("registry.frakma.io fails the TLS certificate check, so pull from ghcr.io instead.");
  ok("Note: registry.frakma.io does not pass TLS validation.");
  bad("Images are on registry.frakma.io.");
});
test("ghcr.io and other frakma.io hosts are allowed", () => {
  ok("docker pull ghcr.io/warbletech/warble-linux:0.4.0");
  ok("helm pull oci://ghcr.io/warbletech/charts/project-sandbox --version 0.1.0");
  ok("https://play.frakma.io/ and https://www.frakma.io/ and phoenix-play.frakma.io");
});
test("play-web source, docs and dist pass the scan", () => {
  const { files, problems } = scanTree(fileURLToPath(new URL("..", import.meta.url)));
  assert.ok(files > 5);
  assert.deepEqual(problems, []);
});
