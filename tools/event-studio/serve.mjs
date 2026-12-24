#!/usr/bin/env node
/**
 * TASK-009M — zero-dependency static server for Event Studio (npm run event-studio).
 * Serves only tools/event-studio/ on http://127.0.0.1:7459/ (GET/HEAD, local static files).
 * No writes, no external network, no game save access.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const host = "127.0.0.1";
const port = Number(process.env.EVENT_STUDIO_PORT ?? 7459);
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };

const server = http.createServer((req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD" }); res.end(); return; }
    const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const relative = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const resolved = path.resolve(root, relative);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) { res.writeHead(404); res.end("Not found"); return; }
    const data = fs.readFileSync(resolved);
    res.writeHead(200, { "Content-Type": mime[path.extname(resolved).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
    if (req.method === "HEAD") res.end(); else res.end(data);
  } catch {
    res.writeHead(500); res.end("Internal error");
  }
});
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.log(`Event Studio may already be running: http://${host}:${port}/`);
    process.exit(0);
  }
  console.error(error.message);
  process.exit(1);
});
server.listen(port, host, () => {
  console.log(`小城有间店 · 事件工坊 Event Studio: http://${host}:${port}/ (Ctrl+C to stop)`);
});
