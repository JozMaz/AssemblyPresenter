import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deflateRawSync } from "node:zlib";
import { openZip, readZipEntry, ZipError } from "../app/lib/zip.ts";
import { buildZip, patchUint32 } from "./helpers/zip.mjs";

const MB = 1024 * 1024;
const text = (bytes) => new TextDecoder().decode(bytes);
const failsWith = (reason) => (err) => err instanceof ZipError && err.reason === reason;

describe("zip reader", () => {
  it("reads stored and deflated entries", async () => {
    const zip = openZip(
      buildZip([
        { name: "a.txt", data: "stored żółć", method: 0 },
        { name: "word/document.xml", data: "<w:document/>".repeat(100) },
      ]),
    );
    assert.equal(text(await readZipEntry(zip, "a.txt", MB)), "stored żółć");
    assert.equal(text(await readZipEntry(zip, "word/document.xml", MB)), "<w:document/>".repeat(100));
  });

  it("returns null for an entry that is not there", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x" }]));
    assert.equal(await readZipEntry(zip, "b.txt", MB), null);
  });

  it("rejects data without an end record", () => {
    assert.throws(() => openZip(new ArrayBuffer(10)), failsWith("corrupt"));
    assert.throws(() => openZip(new TextEncoder().encode("PK not really a zip file at all").buffer), failsWith("corrupt"));
  });

  it("rejects a directory that points outside the file", () => {
    const buffer = buildZip([{ name: "a.txt", data: "x" }]);
    const end = buffer.byteLength - 22;
    assert.throws(() => openZip(patchUint32(buffer, end + 16, buffer.byteLength + 100)), failsWith("corrupt"));
  });

  it("rejects a truncated archive", () => {
    const buffer = buildZip([{ name: "a.txt", data: "hello".repeat(50) }]);
    assert.throws(() => openZip(buffer.slice(0, buffer.byteLength - 30)), failsWith("corrupt"));
  });

  it("rejects an entry whose local header is missing", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x", localOffset: 3 }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("corrupt"));
  });

  it("rejects an entry whose local header lies past the end", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x", localOffset: 0x7fffffff }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("corrupt"));
  });

  it("rejects encrypted entries", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "secret", flags: 1 }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("encrypted"));
  });

  it("rejects unknown compression methods", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x", method: 14, body: Buffer.from("x") }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("unsupported"));
  });

  it("rejects entries that say they are too large", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x".repeat(2000) }]));
    await assert.rejects(readZipEntry(zip, "a.txt", 1000), failsWith("tooLarge"));
  });

  it("stops inflating once the output passes the limit, even when the size is a lie", async () => {
    const bomb = deflateRawSync(Buffer.alloc(20 * MB));
    const zip = openZip(buildZip([{ name: "a.txt", data: "tiny", body: bomb, size: 4 }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("tooLarge"));
  });

  it("rejects damaged compressed data", async () => {
    const zip = openZip(buildZip([{ name: "a.txt", data: "x", body: Buffer.from([0xff, 0xff, 0xff, 0xff, 0x00]) }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("corrupt"));
  });

  it("rejects compressed data that ends too early", async () => {
    const full = deflateRawSync(Buffer.from("hello world ".repeat(500)));
    const zip = openZip(buildZip([{ name: "a.txt", data: "x", body: full.subarray(0, full.length >> 1) }]));
    await assert.rejects(readZipEntry(zip, "a.txt", MB), failsWith("corrupt"));
  });
});
