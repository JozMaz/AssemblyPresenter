import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { decodePath, guarded, serveFile } from "../electron/httpStatic.js";

describe("decodePath", () => {
  it("decodes normal paths", () => {
    assert.equal(decodePath("/fonts/Inter%20Bold.woff2"), "/fonts/Inter Bold.woff2");
  });

  it("refuses broken escapes and NUL bytes", () => {
    assert.equal(decodePath("/%E0"), null);
    assert.equal(decodePath("/a%00b"), null);
  });
});

describe("static server", () => {
  let root;
  let server;
  let base;

  before(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "http-static-"));
    fs.writeFileSync(path.join(root, "index.html"), "<p>ok</p>");
    fs.writeFileSync(path.join(os.tmpdir(), "outside-secret.txt"), "secret");
    server = http.createServer(
      guarded((req, res) => {
        const url = new URL(req.url, "http://localhost");
        if (url.pathname === "/throw") throw new Error("boom");
        const file = decodePath(url.pathname);
        if (file === null) {
          res.writeHead(400).end();
          return;
        }
        serveFile(res, root, file.replace(/^\/+/, ""));
      }),
    );
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(path.join(os.tmpdir(), "outside-secret.txt"), { force: true });
  });

  const status = async (pathname) => (await fetch(`${base}${pathname}`)).status;

  it("serves files inside the root", async () => {
    const res = await fetch(`${base}/index.html`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "<p>ok</p>");
  });

  it("answers bad requests instead of leaving them hanging", async (t) => {
    t.mock.method(console, "error", () => {});
    assert.equal(await status("/%E0"), 400);
    assert.equal(await status("/index.html%00.png"), 400);
    assert.equal(await status("/throw"), 400);
  });

  it("does not leave the root", async () => {
    for (const pathname of ["/..%2Foutside-secret.txt", "/%2E%2E/outside-secret.txt", "/..%5Coutside-secret.txt"]) {
      const res = await fetch(`${base}${pathname}`);
      assert.ok([403, 404].includes(res.status), `${pathname} gave ${res.status}`);
      assert.doesNotMatch(await res.text(), /secret/);
    }
    assert.equal(await status("/missing.html"), 404);
  });

  it("refuses a NUL byte passed straight to serveFile", () => {
    let code = 0;
    const res = { writeHead: (value) => ((code = value), res), end: () => res };
    serveFile(res, root, "index.html\0.png");
    assert.equal(code, 400);
  });
});
