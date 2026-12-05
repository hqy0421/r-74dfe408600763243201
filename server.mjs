import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL(".", import.meta.url);
const entry = "index.html";
const fileTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
]);
const mainFiles = new Set([entry, "style.css", "touch-icon.svg", "manifest.webmanifest", "service-worker.js"]);
const codeFolders = new Set(["editor", "geometry", "model", "output", "preflight", "storage"]);

function resolveAsset(url) {
  const request = new URL(url, "http://localhost");
  if (request.pathname === "/") return entry;
  const parts = request.pathname.slice(1).split("/");
  if (parts.length === 1 && mainFiles.has(parts[0])) return parts[0];
  if (parts.length === 2 && parts[0] === "fixtures" && parts[1] === "water-cycle.mjs") return parts.join("/");
  const [top, folder, file] = parts;
  if (parts.length === 3 && top === "src" && codeFolders.has(folder) && /^[a-z][a-z0-9-]*\.mjs$/.test(file)) {
    return parts.join("/");
  }
  return null;
}

function fail(response, status, explanation, head = false) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  response.end(head ? undefined : explanation);
}

export function fairTouchServer() {
  return createServer(async (request, response) => {
    const head = request.method === "HEAD";
    if (request.method !== "GET" && !head) {
      response.setHeader("Allow", "GET, HEAD");
      fail(response, 405, "只支持读取 FairTouch 网页。");
      return;
    }
    let relative;
    try {
      relative = resolveAsset(request.url);
    } catch {
      fail(response, 400, "网页路径无效。", head);
      return;
    }
    if (!relative) {
      fail(response, 404, "找不到这个页面资源。", head);
      return;
    }
    const asset = new URL(relative, root);
    let metadata;
    try {
      metadata = await stat(asset);
    } catch (error) {
      const missing = error.code === "ENOENT";
      fail(response, missing ? 404 : 500, missing ? "找不到这个页面资源。" : "资源暂时无法读取。", head);
      return;
    }
    if (!metadata.isFile()) {
      fail(response, 404, "找不到这个页面资源。", head);
      return;
    }
    const tag = '"' + metadata.size.toString(16) + "-" + metadata.mtimeMs.toString(16) + '"';
    const headers = {
      "Content-Type": fileTypes.get(extname(relative)),
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ETag: tag,
    };
    if (request.headers["if-none-match"] === tag) {
      response.writeHead(304, headers);
      response.end();
      return;
    }
    response.writeHead(200, { ...headers, "Content-Length": metadata.size });
    if (head) {
      response.end();
      return;
    }
    const stream = createReadStream(asset);
    response.once("close", () => stream.destroy());
    stream.on("error", error => response.destroy(error));
    stream.pipe(response);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FAIRTOUCH_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("端口须在 1 到 65535 之间。");
  const host = process.env.FAIRTOUCH_HOST ?? "127.0.0.1";
  const app = fairTouchServer();
  app.on("error", error => {
    process.exitCode = 1;
    console.error("FairTouch 启动失败：" + error.message);
  });
  app.listen(port, host, () => console.log("FairTouch · http://" + host + ":" + port));
}
