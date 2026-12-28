import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate, intervalCoverage, mae, rmse } from "../../src/index.js";

describe("point-error metrics", () => {
  it("computes RMSE and MAE, skipping nulls", () => {
    assert.equal(rmse([3, null, 1], [0, 99, 1]), Math.sqrt((9 + 0) / 2));
    assert.equal(mae([3, null, 1], [0, 99, 1]), 1.5);
    assert.equal(rmse([null], [1]), null);
  });

  it("computes interval coverage, skipping nulls", () => {
    assert.equal(intervalCoverage([0, 0, null], [2, 2, 9], [1, 3, 1]), 0.5);
    assert.equal(intervalCoverage([null], [1], [0]), null);
  });

  it("leaves evaluate() as a later-phase stub", () => {
    assert.throws(() => evaluate({}, {}), /Phase 6/);
  });
});
