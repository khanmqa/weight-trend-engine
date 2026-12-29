import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate } from "../../src/index.js";

describe("evaluation.evaluate stub (Phase 6)", () => {
  it("does not run the estimator leaderboard yet", () => {
    assert.throws(() => evaluate({}, {}), /Phase 6/);
  });
});
