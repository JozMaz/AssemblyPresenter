import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseDisplay,
  findLostScreens,
  otherDisplays,
} from "../app/lib/displays.ts";

const display = (id, isCurrent = false) => ({ id, label: `D${id}`, isCurrent });
const status = (state, name = "", lostAt = 0) => ({ state, name, lostAt });

test("the screen with the app is not offered", () => {
  const ids = otherDisplays([display(1, true), display(2)]).map((d) => d.id);
  assert.deepEqual(ids, [2]);
});

test("the preferred screen wins while it is connected", () => {
  const available = [display(2), display(3), display(4)];
  assert.equal(chooseDisplay("out1", available, 3).id, 3);
  assert.equal(chooseDisplay("out2", available, 3).id, 3);
});

test("without it the outputs start from opposite ends", () => {
  const available = [display(2), display(3), display(4)];
  for (const preferred of [null, 99]) {
    assert.equal(chooseDisplay("out1", available, preferred).id, 2);
    assert.equal(chooseDisplay("out2", available, preferred).id, 4);
  }
  assert.equal(chooseDisplay("out1", [], 3), null);
});

test("lost screens are named once, with the time of the last loss", () => {
  assert.deepEqual(findLostScreens([status("on"), status("off")]), {
    names: [],
    lastLossAt: 0,
  });
  assert.deepEqual(
    findLostScreens([
      status("waiting", "EPSON", 10),
      status("waiting", "EPSON", 20),
    ]),
    { names: ["EPSON"], lastLossAt: 20 },
  );
});
