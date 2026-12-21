import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createStartupDelay,
  SERIALIZE_KEY,
  STARTUP_VALUES,
} from "../electron/podium/startupDelay.js";

function fakeRegistry(present = {}, { failAdd = false } = {}) {
  const values = { ...present };
  const calls = [];
  const reg = async (args) => {
    calls.push(args);
    const [verb, key, , name] = args;
    if (key !== SERIALIZE_KEY) return false;
    if (verb === "query") return name in values;
    if (verb === "add") {
      if (failAdd) return false;
      values[name] = Number(args[args.indexOf("/d") + 1]);
      return args.includes("REG_DWORD") && args.includes("/f");
    }
    if (verb === "delete") {
      if (!(name in values)) return false;
      delete values[name];
      return true;
    }
    return false;
  };
  return { reg, values, calls };
}

describe("Windows startup delay for the speaker controller", () => {
  it("turns off the delay and reports what it added", async () => {
    const registry = fakeRegistry();
    const added = await createStartupDelay({ reg: registry.reg }).remove();
    assert.deepEqual(added, STARTUP_VALUES);
    assert.deepEqual(registry.values, { StartupDelayInMSec: 0, WaitForIdleState: 0 });
  });

  it("leaves values the owner already set", async () => {
    const registry = fakeRegistry({ StartupDelayInMSec: 2000 });
    const added = await createStartupDelay({ reg: registry.reg }).remove();
    assert.deepEqual(added, ["WaitForIdleState"]);
    assert.equal(registry.values.StartupDelayInMSec, 2000);
  });

  it("reports nothing when the registry refuses", async () => {
    const registry = fakeRegistry({}, { failAdd: true });
    assert.deepEqual(await createStartupDelay({ reg: registry.reg }).remove(), []);
  });

  it("removes only what it added, and only known values", async () => {
    const registry = fakeRegistry({ StartupDelayInMSec: 0, WaitForIdleState: 0, Other: 1 });
    await createStartupDelay({ reg: registry.reg }).restore([
      "StartupDelayInMSec",
      "Other",
    ]);
    assert.deepEqual(registry.values, { WaitForIdleState: 0, Other: 1 });
    assert.ok(registry.calls.every((args) => args[1] === SERIALIZE_KEY));
  });
});
