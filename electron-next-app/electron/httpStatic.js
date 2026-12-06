import fs from "fs";
import path from "path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

export const CORS = { "Access-Control-Allow-Origin": "*" };

export function serveImmutable(res, full, contentType) {
  if (!full) {
    res.writeHead(404).end();
    return;
  }
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      ...CORS,
    });
    res.end(buf);
  });
}

export function serveFile(res, root, relPath) {
  const base = path.normalize(root);
  const full = path.normalize(path.join(base, relPath));
  if (full !== base && !full.startsWith(base + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type":
        MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
      ...CORS,
    });
    res.end(buf);
  });
}
