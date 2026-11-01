// Fails if the initial entry JS (what index.html loads, excluding lazy chunks) is over 180 KiB gzip.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
export const BUDGET = 180 * 1024;
export function entrySizes(distUrl) {
  const html = readFileSync(new URL("index.html", distUrl), "utf8");
  const scripts = [...html.matchAll(/<script[^>]+src="\/?([^"]+\.js)"/g), ...html.matchAll(/<link rel="modulepreload"[^>]+href="\/?([^"]+\.js)"/g)].map((m) => m[1]);
  return scripts.map((f) => ({ file: f, gzip: gzipSync(readFileSync(new URL(f, distUrl)), { level: 9 }).length }));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const sizes = entrySizes(new URL("../dist/", import.meta.url));
  const total = sizes.reduce((a, s) => a + s.gzip, 0);
  for (const s of sizes) console.log(`${s.file}: ${(s.gzip / 1024).toFixed(1)} KiB gzip`);
  console.log(`initial JS total ${(total / 1024).toFixed(1)} KiB gzip (budget ${BUDGET / 1024} KiB)`);
  if (total > BUDGET) { console.error("over budget"); process.exit(1); }
}
