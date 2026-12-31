// Serves dist/ on this machine only. Usage: node tools/serve.mjs [port]
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const port = Number(process.argv[2] ?? 4173);
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".json": "application/json", ".wasm": "application/wasm",
};

createServer(async (request, response) => {
  const refuse = (code) => response.writeHead(code).end();
  if (request.method !== "GET" && request.method !== "HEAD") return refuse(405);
  let name;
  try {
    name = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    return refuse(400);
  }
  const file = path.join(dist, name.endsWith("/") ? `${name}index.html` : name);
  if (!file.startsWith(dist + path.sep)) return refuse(403);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return refuse(404);
  response.writeHead(200, {
    "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": "no-cache",
  });
  if (request.method === "HEAD") return response.end();
  createReadStream(file).pipe(response);
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}/`));
