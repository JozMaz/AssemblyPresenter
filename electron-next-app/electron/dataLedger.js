import crypto from "crypto";
import fs from "fs";
import { writeAtomic } from "./atomicFile.js";

export const md5 = (text) => crypto.createHash("md5").update(text).digest("hex");

export function createDataLedger(manifestPath) {
  async function read() {
    try {
      const raw = await fs.promises.readFile(manifestPath(), "utf8");
      const manifest = JSON.parse(raw);
      return manifest?.files ? manifest : null;
    } catch (err) {
      if (err?.code !== "ENOENT") {
        console.error("Could not read the local manifest:", err);
      }
      return null;
    }
  }

  async function update(change) {
    const manifest = await read();
    if (!manifest) return;
    change(manifest.files);
    try {
      await writeAtomic(
        manifestPath(),
        JSON.stringify(manifest, null, 2),
        "utf8",
      );
    } catch (err) {
      console.error("Could not update the local manifest:", err);
    }
  }

  return {
    hashOf: async (key) => (await read())?.files[key]?.hash ?? null,
    record: (key, body) =>
      update((files) => {
        files[key] = { hash: md5(body), size: Buffer.byteLength(body) };
      }),
    forget: (key) =>
      update((files) => {
        delete files[key];
      }),
  };
}
