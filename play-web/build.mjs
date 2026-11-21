// Renders services.json into dist/index.html (static, no client JS).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
export const SITE = "https://play.frakma.io/";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LABEL = { live: "Live", running: "Running · public link coming soon", "coming-soon": "Coming soon" };
export function render({ services }) {
  const card = (s) => {
    const linkable = s.url && (s.status === "live" || (s.status === "running" && process.env.ROUTES_LIVE === "1"));
    const link = linkable
      ? `<a href="${esc(s.url)}" rel="noopener">${esc(new URL(s.url).host)}</a>` : "";
    const issue = ""; // tracking issues live in private repos; not rendered publicly
    return `<li class="svc ${esc(s.status)}"><h3>${esc(s.name)}</h3><span class="badge">${esc(LABEL[s.status])}</span>
<p>${esc(s.description)}</p><p class="links">${link} ${issue}</p></li>`;
  };
  const up = services.filter((s) => s.status !== "coming-soon"), soon = services.filter((s) => s.status === "coming-soon");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>play.frakma.io: FRAKMA demo stack</title>
<meta name="description" content="Demo services from the Warble v3.0 stack running on the warble-byok GKE cluster.">
<link rel="canonical" href="${SITE}"><meta property="og:url" content="${SITE}"><meta property="og:type" content="website">
<meta property="og:title" content="play.frakma.io: FRAKMA demo stack">
<meta property="og:description" content="Health of the FRAKMA demo services on the warble-byok GKE cluster, checked by hand."><meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0b0d10"><link rel="icon" href="https://frakma.io/favicon.svg" type="image/svg+xml">
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;background:#0b0d10;color:#e6e6e6}
a{color:#7cc4ff}ul{list-style:none;padding:0;display:grid;gap:1rem}.svc{border:1px solid #2a2f36;border-radius:8px;padding:1rem}
.svc h3{margin:0 0 .25rem}.badge{font-size:.8rem;padding:.1rem .5rem;border-radius:999px;background:#1f2a1f}.coming-soon .badge{background:#2a2a1f}.trust{margin-top:2.5rem;border-top:1px solid #2a2f36;font-size:.9rem;color:#b8bec7}</style></head>
<body><header><h1>FRAKMA demo stack</h1><p>Services from the Warble v3.0 stack on the <code>warble-byok</code> GKE cluster (us-central1).
Statuses are maintained by hand in <code>play-web/services.json</code>.</p><p><a href="https://frakma.io/">← frakma.io</a></p></header>
<main><h2>Running</h2><ul>${up.map(card).join("\n")}</ul>
${soon.length ? `<h2>Coming soon</h2><ul>${soon.map(card).join("\n")}</ul>` : ""}</main>
<footer class="trust"><h2>Trust</h2><p>Warble Cloud is a Silver Member of the Linux Foundation and the Agentic AI Foundation (<a href="https://aaif.io/members/" rel="noopener">AAIF member list</a>). Core Tech Member of the AAIF working groups: Taxonomy &amp; Landscape; Observability &amp; Tracing (Agent State, Context, and Reasoning); Identity &amp; Trust; Governance, Risk &amp; Regulatory; and Agentic Commerce. AAIF Tech Speaker.
FRAKMA Community Edition is Apache-2.0, with public governance in <a href="https://github.com/warbletech/community" rel="noopener">warbletech/community</a>.
We plan to file for the CNCF Sandbox in January 2027; it is not a CNCF project today.
Security reports: <a href="mailto:security@warblecloud.com">security@warblecloud.com</a>.</p></footer></body></html>\n`;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/index.html", render(JSON.parse(readFileSync("services.json", "utf8"))));
  console.log("wrote dist/index.html");
}
