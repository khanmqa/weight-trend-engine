import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate, intervalCoverage, mae, rmse } from "../../src/index.js";

describe("point-error metrics", () => {
  it("computes RMSE and MAE, skipping nulls", () => {
    assert.equal(rmse([3, null, 1], [0, 99, 1]), Math.sqrt((9 + 0) / 2));
    assert.equal(mae([3, null, 1], [0, 99, 1]), 1.5);
    assert.equal(rmse([null], [1]), null);
  });

  it("leaves coverage and evaluate() as Phase 5 stubs", () => {
    assert.throws(() => evaluate({}, {}), /Phase 5/);
    assert.throws(() => intervalCoverage(), /Phase 5/);
  });
});
