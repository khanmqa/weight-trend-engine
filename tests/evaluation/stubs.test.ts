import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate } from "../../src/index.js";

describe("evaluation metrics stub (Phase 5)", () => {
  it("does not score RMSE/coverage yet", () => {
    assert.throws(() => evaluate({}, {}), /Phase 5/);
  });
});
