import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = ".github/scripts/refuse-play-web-overwrite.sh";
const bash = process.env.BASH || "bash";

function run(args) {
  return new Promise((resolve) => {
    const child = spawn(bash, [script, ...args], { cwd: repo, windowsHide: true });
    let out = "";
    child.stdout?.on("data", (d) => { out += d; });
    child.stderr?.on("data", (d) => { out += d; });
    child.on("close", (code) => resolve({ code, out }));
    child.on("error", (err) => resolve({ code: 127, out: String(err) }));
  });
}

const playWeb = "us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-web:c9a0c6249a585c23df4408f526980a79652dcb68";
const arco = "us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-frakma-demo@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

test("allows the current play-web tag", async () => {
  const result = await run([playWeb, "false"]);
  assert.equal(result.code, 0, result.out);
});

test("allows a play-web digest", async () => {
  const result = await run([`${playWeb.split(":")[0]}@sha256:${"ab".repeat(32)}`, "false"]);
  assert.equal(result.code, 0, result.out);
});

test("refuses an Arco image unless overwrite is true", async () => {
  const refused = await run([arco, "false"]);
  assert.notEqual(refused.code, 0);
  assert.match(refused.out, /REFUSED/);
  const allowed = await run([arco, "true"]);
  assert.equal(allowed.code, 0, allowed.out);
});

test("refuses an empty image", async () => {
  const result = await run(["", "true"]);
  assert.notEqual(result.code, 0);
  assert.match(result.out, /REFUSED/);
});
