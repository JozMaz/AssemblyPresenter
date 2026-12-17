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

export function decodePath(pathname) {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.includes("\0") ? null : decoded;
  } catch {
    return null;
  }
}

export function guarded(handler) {
  return (req, res) => {
    try {
      handler(req, res);
    } catch (err) {
      console.error("[http] request failed:", err?.message ?? err);
      if (!res.headersSent) res.writeHead(400, CORS);
      res.end();
    }
  };
}

export function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (!match[1] && !match[2])) return { invalid: true };
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (suffix === 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (start >= size || end < start) return { invalid: true };
  return { start, end };
}

export function serveImmutable(req, res, full, contentType) {
  if (!full) {
    res.writeHead(404).end();
    return;
  }
  fs.stat(full, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404).end();
      return;
    }
    const base = {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
      ...CORS,
    };
    const range = parseRange(req.headers.range, stat.size);
    if (range?.invalid) {
      res
        .writeHead(416, { ...base, "Content-Range": `bytes */${stat.size}` })
        .end();
      return;
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : stat.size - 1;
    res.writeHead(range ? 206 : 200, {
      ...base,
      "Content-Length": String(stat.size === 0 ? 0 : end - start + 1),
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${stat.size}` } : {}),
    });
    if (req.method === "HEAD" || stat.size === 0) {
      res.end();
      return;
    }
    const stream = fs.createReadStream(full, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  });
}

export function serveFile(res, root, relPath) {
  if (typeof relPath !== "string" || relPath.includes("\0")) {
    res.writeHead(400, CORS).end();
    return;
  }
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
