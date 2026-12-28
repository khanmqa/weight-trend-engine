import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimate } from "../../src/index.js";

describe("estimator stub (Phase 3)", () => {
  it("does not estimate yet", () => {
    assert.throws(
      () => estimate([], { sex: "female", ageYears: 30, heightCm: 165, startWeightKg: 70 }),
      /Phase 3/,
    );
  });
});
