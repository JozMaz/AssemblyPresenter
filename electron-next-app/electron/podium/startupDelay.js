import { execFile } from "child_process";

export const SERIALIZE_KEY =
  "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Serialize";
export const STARTUP_VALUES = ["StartupDelayInMSec", "WaitForIdleState"];

function runReg(args) {
  return new Promise((resolve) => {
    execFile("reg.exe", args, { windowsHide: true, timeout: 10000 }, (err) =>
      resolve(!err),
    );
  });
}

export function createStartupDelay({ reg = runReg } = {}) {
  return {
    async remove() {
      const added = [];
      for (const name of STARTUP_VALUES) {
        if (await reg(["query", SERIALIZE_KEY, "/v", name])) continue;
        const ok = await reg([
          "add",
          SERIALIZE_KEY,
          "/v",
          name,
          "/t",
          "REG_DWORD",
          "/d",
          "0",
          "/f",
        ]);
        if (ok) added.push(name);
      }
      return added;
    },

    async restore(names) {
      for (const name of STARTUP_VALUES) {
        if (names.includes(name)) await reg(["delete", SERIALIZE_KEY, "/v", name, "/f"]);
      }
    },
  };
}
