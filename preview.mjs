// Serves dist/ with the headers from vercel.json, so a blocked script or style shows up here first.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const dist = process.argv[2] ?? join(import.meta.dirname, "dist");
const rules = JSON.parse(readFileSync(join(import.meta.dirname, "vercel.json"), "utf8")).headers;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
const port = Number(process.env.PORT ?? 3000);

createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  let file = join(dist, normalize(pathname));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  const found = existsSync(file);
  if (!found) file = join(dist, "404.html");
  response.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
  for (const { source, headers } of rules) {
    if (!new RegExp(`^${source}$`).test(pathname)) continue;
    for (const { key, value } of headers) response.setHeader(key, value);
  }
  response.writeHead(found ? 200 : 404).end(readFileSync(file));
}).listen(port, "localhost", () => console.log(`http://localhost:${port}`));
