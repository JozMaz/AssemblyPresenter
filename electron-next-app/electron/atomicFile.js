import crypto from "crypto";
import fs from "fs";

const RENAME_RETRIES = 6;
const BUSY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.promises.rename(from, to);
      return;
    } catch (err) {
      if (!BUSY_CODES.has(err?.code) || attempt >= RENAME_RETRIES) throw err;
      await wait(40 * (attempt + 1));
    }
  }
}

export async function writeAtomic(target, data, encoding) {
  const temp = `${target}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.promises.writeFile(temp, data, encoding);
  try {
    await renameWithRetry(temp, target);
  } catch (err) {
    await fs.promises.rm(temp, { force: true });
    throw err;
  }
}
