// Local-only mock for the three same-origin status endpoints.
// MOCK_FAIL=phoenix makes one return 503; MOCK_SLOW=reflexion-engine delays a 200 by 3.5 s (shows "up (slow)").
import http from "node:http";
const fail = new Set((process.env.MOCK_FAIL || "").split(",").filter(Boolean));
const slow = new Set((process.env.MOCK_SLOW || "").split(",").filter(Boolean));
const ok = ["qdrant", "reflexion-engine", "phoenix"];
http.createServer((req, res) => {
  const id = req.url.replace(/^\/status\//, "");
  if (!ok.includes(id)) { res.writeHead(404).end(); return; }
  if (fail.has(id)) { res.writeHead(503).end("down\n"); return; }
  setTimeout(() => res.writeHead(200, { "content-type": "text/plain" }).end("ok\n"), slow.has(id) ? 3500 : 0);
}).listen(8099, "127.0.0.1", () => console.log("mock status on :8099"));
