import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstLast, linearPath, movingAverage, naiveEnergy } from "../../src/index.js";

describe("baseline predictors stub (Phase 6)", () => {
  it("does not run full predictors yet; formula copies live beside the stubs", () => {
    assert.throws(() => linearPath(), /Phase 6/);
    assert.throws(() => firstLast(), /Phase 6/);
    assert.throws(() => naiveEnergy(), /Phase 6/);
    assert.throws(() => movingAverage(), /Phase 6/);
  });
});
