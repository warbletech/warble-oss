// Registry scan (warble-gcp-v3.0#93). Runs in `npm test` and CI after `npm run build`.
//
// Rule (applied to src/, index.html, README.md, docs/ text files and every built file in dist/):
// 1. PULL: any `docker|podman|nerdctl|helm|oras|crane pull` whose target host (after an optional oci://)
//    is registry.frakma.io or ends in .registry.frakma.io -> FAIL.
// 2. NESTED REGISTRY HOST: any hostname that
//    a) has registry.frakma.io as a proper suffix (x.registry.frakma.io, a.b.registry.frakma.io), or
//    b) is under frakma.io with a label starting with "registry" that is not the single label
//       registry.frakma.io itself (registry.play.frakma.io, registry-eu.frakma.io, oci.registry2.frakma.io)
//    -> FAIL, wherever it appears (prose included).
// 3. BARE registry.frakma.io: any other mention -> FAIL, unless the line matches the TLS allowlist:
//    "registry.frakma.io fails ... TLS" / "registry.frakma.io does not pass ... TLS", i.e. stating it fails TLS.
// ghcr.io and all other registries are allowed.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, extname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const PULL = /\b(?:docker|podman|nerdctl|helm|oras|crane)\s+(?:image\s+)?pull\s+(?:--?[\w-]+(?:[ =][^\s"'`]+)?\s+)*(?:oci:\/\/)?([a-z0-9.-]+)/gi;
const HOST = /\b((?:[a-z0-9-]+\.)+frakma\.io)\b/gi;
const TLS_OK = /registry\.frakma\.io\s+(?:fails|does not pass|is failing|failed)\b[^.\n]*\bTLS\b/i;

const isRegistryHost = (h) => h === "registry.frakma.io" || h.endsWith(".registry.frakma.io");
export function isNestedRegistryHost(host) {
  const h = host.toLowerCase();
  if (h === "registry.frakma.io") return false;
  if (h.endsWith(".registry.frakma.io")) return true;
  const labels = h.slice(0, -".frakma.io".length).split(".");
  return labels.some((l) => l.startsWith("registry"));
}

export function scanText(text, file = "<text>") {
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    for (const m of line.matchAll(PULL)) {
      if (isRegistryHost(m[1].toLowerCase())) problems.push(`${at}: pull from ${m[1]} (use ghcr.io)`);
    }
    for (const m of line.matchAll(HOST)) {
      const h = m[1].toLowerCase();
      if (isNestedRegistryHost(h)) problems.push(`${at}: nested registry hostname ${h}`);
      else if (h === "registry.frakma.io" && !TLS_OK.test(line) && !problems.some((p) => p.startsWith(at + ": pull")))
        problems.push(`${at}: registry.frakma.io mentioned outside the TLS-failure sentence`);
    }
  });
  return problems;
}

const TEXT = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx", ".css", ".html", ".md", ".json", ".txt", ".svg"]);
function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (TEXT.has(extname(f))) out.push(p);
  }
  return out;
}
export function scanTree(root) {
  const files = [...walk(join(root, "src")), ...walk(join(root, "dist")), ...walk(join(root, "docs")),
    ...["README.md", "index.html", "THIRD_PARTY_NOTICES.md"].map((f) => join(root, f)).filter(existsSync)];
  return { files: files.length, problems: files.flatMap((f) => scanText(readFileSync(f, "utf8"), relative(root, f))) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  if (!existsSync(join(root, "dist"))) { console.error("dist/ missing: run npm run build first"); process.exit(2); }
  const { files, problems } = scanTree(root);
  problems.forEach((p) => console.error(p));
  console.log(`registry scan: ${files} files, ${problems.length} problem(s)`);
  process.exit(problems.length ? 1 : 0);
}
