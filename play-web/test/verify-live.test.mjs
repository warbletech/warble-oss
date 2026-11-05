import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = join(repo, ".github", "scripts", "verify-play-web.sh");
const workflowPath = join(repo, ".github", "workflows", "deploy-play-web.yml");
const bash = process.env.BASH || "bash";

function toBashPath(p) {
  if (process.platform !== "win32") return p;
  const match = p.match(/^([A-Za-z]):\\(.*)$/);
  if (!match) return p.replaceAll("\\", "/");
  return `/${match[1].toLowerCase()}/${match[2].replaceAll("\\", "/")}`;
}
const marker = "play.frakma.io: FRAKMA demo stack";

function runScript(env) {
  const shell = (env && env.BASH) || bash;
  return new Promise((resolve) => {
    let settled = false;
    let out = "";
    const finish = (code, extra = "") => {
      if (settled) return;
      settled = true;
      resolve({ code, out: out + extra });
    };
    const child = spawn(shell, [script], {
      env: { ...process.env, ...env },
      windowsHide: true,
    });
    child.stdout?.on("data", (d) => { out += d; });
    child.stderr?.on("data", (d) => { out += d; });
    // A missing shell emits "error" and never "close". Leaving that unsettled
    // hangs the image build, which runs npm test inside node:20-alpine.
    child.on("error", (err) => finish(127, `${err.message}\n`));
    child.on("close", (code) => finish(code ?? 1));
  });
}

function listen(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

const page = `<!doctype html><title>${marker}</title><h1>FRAKMA demo stack</h1>`;

test("workflow verifies play-frakma-proxy and prints the port-forward log", () => {
  const yml = readFileSync(workflowPath, "utf8");
  assert.match(yml, /bash \.github\/scripts\/verify-play-web\.sh/);
  assert.match(yml, /kubectl set image/);
  assert.doesNotMatch(yml, /svc\/ingress-nginx-controller/);
  assert.doesNotMatch(yml, /cluster-admin/);
  assert.doesNotMatch(yml, /apiGroups:\s*\["\*"\]/);
  assert.match(readFileSync(script, "utf8"), /play-frakma-proxy/);
  assert.match(readFileSync(script, "utf8"), /port-forward log/);
  assert.match(readFileSync(script, "utf8"), /502\|503\|504/);
  assert.match(readFileSync(script, "utf8"), new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("accepts the FRAKMA demo stack page, healthz, and status routes", async () => {
  const seen = [];
  const { server, url } = await listen((req, res) => {
    seen.push(`${req.method} ${req.url} ${req.headers.host}`);
    if (req.url === "/healthz") { res.end("ok"); return; }
    if (req.url.startsWith("/status/")) { res.end("ready"); return; }
    res.end(page);
  });
  try {
    const result = await runScript({ VERIFY_URL: url, VERIFY_HOST: "play.frakma.io" });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /in-cluster verify ok/);
    assert.ok(seen.some((line) => line.includes("play.frakma.io")));
  } finally {
    server.close();
  }
});

test("rejects a page that is not the play-web build and prints the title", async () => {
  let pages = 0;
  const { server, url } = await listen((req, res) => {
    if (req.url === "/") pages += 1;
    if (req.url === "/healthz") { res.end("ok"); return; }
    res.end("<title>something else</title><h1>not the demo</h1>");
  });
  try {
    const result = await runScript({ VERIFY_URL: url, VERIFY_ATTEMPTS: "5" });
    assert.equal(result.code, 1);
    assert.equal(pages, 1);
    assert.match(result.out, /live page is not the play-web build/);
    assert.match(result.out, /title=<title>something else<\/title>/);
    assert.match(result.out, /marker not found/);
  } finally {
    server.close();
  }
});

test("retries a transient 502 and then accepts the page", async () => {
  let pages = 0;
  const { server, url } = await listen((req, res) => {
    if (req.url === "/") {
      pages += 1;
      if (pages === 1) { res.writeHead(502); res.end("<html>bad gateway</html>"); return; }
    }
    if (req.url === "/healthz") { res.end("ok"); return; }
    if (req.url.startsWith("/status/")) { res.end("ready"); return; }
    res.end(page);
  });
  try {
    const result = await runScript({ VERIFY_URL: url, VERIFY_ATTEMPTS: "4" });
    assert.equal(result.code, 0, result.out);
    assert.equal(pages, 2);
  } finally {
    server.close();
  }
});

test("prints the status and body when the page stays 502", async () => {
  const { server, url } = await listen((req, res) => {
    res.writeHead(502);
    res.end("<html>upstream connect refused</html>");
  });
  try {
    const result = await runScript({ VERIFY_URL: url, VERIFY_ATTEMPTS: "1" });
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /GET \/ returned 502/);
    assert.match(result.out, /upstream connect refused/);
  } finally {
    server.close();
  }
});

test("prints the status code and a body snippet when a status route fails", async () => {
  const { server, url } = await listen((req, res) => {
    if (req.url === "/status/qdrant") { res.writeHead(502); res.end("upstream down"); return; }
    if (req.url === "/healthz") { res.end("ok"); return; }
    res.end(page);
  });
  try {
    const result = await runScript({ VERIFY_URL: url, VERIFY_ATTEMPTS: "1" });
    assert.equal(result.code, 1);
    assert.match(result.out, /\/status\/qdrant returned 502/);
    assert.match(result.out, /upstream down/);
  } finally {
    server.close();
  }
});

test("a missing shell fails instead of hanging", { timeout: 5000 }, async () => {
  const result = await Promise.race([
    runScript({ BASH: "definitely-missing-bash-binary", VERIFY_URL: "http://127.0.0.1:1" }),
    new Promise((resolve) => setTimeout(() => resolve({ code: "timeout", out: "" }), 3000)),
  ]);
  assert.notEqual(result.code, "timeout");
  assert.notEqual(result.code, 0);
  assert.match(result.out, /ENOENT|not found|No such file/i);
});

test("prints the port-forward log when the forwarder exits", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-kubectl-"));
  const kubectl = join(dir, "kubectl");
  writeFileSync(kubectl, `#!/bin/sh
case "$1" in
  get)
    if printf '%s' "$*" | grep -q jsonpath; then printf '%s' "10.1.2.3"; exit 0; fi
    echo "NAME READY"
    exit 0
    ;;
  port-forward)
    echo 'Error from server (NotFound): namespaces "ingress-nginx" not found' >&2
    exit 1
    ;;
  *)
    echo "unexpected kubectl $*" >&2
    exit 1
    ;;
esac
`);
  chmodSync(kubectl, 0o755);
  const result = await runScript({
    VERIFY_URL: "",
    PATH: `${toBashPath(dir)}:${process.env.PATH || ""}`,
    VERIFY_NAMESPACE: "ingress-nginx",
    VERIFY_SERVICE: "ingress-nginx-controller",
    VERIFY_PORT: "80",
  });
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /port-forward log/);
  assert.match(result.out, /namespaces "ingress-nginx" not found/);
  assert.match(result.out, /exited before it accepted connections/);
});
