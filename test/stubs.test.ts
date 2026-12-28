import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimate,
  evaluate,
  firstLast,
  forecast,
  linearPath,
  movingAverage,
  naiveEnergy,
} from "../src/index.js";

describe("later-phase stubs", () => {
  it("estimator is Phase 3", () => {
    assert.throws(() => estimate([], { sex: "female", ageYears: 30, heightCm: 165, startWeightKg: 70 }), /Phase 3/);
  });

  it("forecaster is Phase 4", () => {
    assert.throws(() => forecast({}, {}), /Phase 4/);
  });

  it("evaluation is Phase 5", () => {
    assert.throws(() => evaluate({}, {}), /Phase 5/);
  });

  it("baselines are Phase 6", () => {
    assert.throws(() => linearPath(), /Phase 6/);
    assert.throws(() => firstLast(), /Phase 6/);
    assert.throws(() => naiveEnergy(), /Phase 6/);
    assert.throws(() => movingAverage(), /Phase 6/);
  });
});
