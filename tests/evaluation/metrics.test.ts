import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bias,
  coverageByLevel,
  dateCoverageByLevel,
  dateIntervalCoverage,
  dateIntervalVerdict,
  intervalCoverage,
  mae,
  meanIntervalWidth,
  rmse,
} from "../../src/index.js";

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

  it("keeps goal-date coverage distinct from daily tissue coverage", () => {
    assert.equal(dateIntervalCoverage([2, 0], [10, 4], [5, 9]), 0.5);
    assert.equal(dateIntervalCoverage([2], [null], [5]), 1);
    assert.equal(dateIntervalCoverage([10], [null], [5]), 0);
    const daily = coverageByLevel(
      [
        { lo50: 0, hi50: 1, lo80: 0, hi80: 2, lo95: -1, hi95: 3 },
        { lo50: 0, hi50: 1, lo80: 0, hi80: 2, lo95: -1, hi95: 3 },
      ],
      [0.5, 9],
    );
    assert.equal(daily.coverage80, 0.5);
    assert.equal(daily.n, 2);
    assert.equal(daily.meanWidth80, 2);
  });

  it("computes signed bias, skipping nulls", () => {
    assert.equal(bias([3, null, 1], [0, 99, 1]), 1.5);
    assert.equal(bias([null], [1]), null);
  });

  it("pairs interval width with coverage and censors truncated dates", () => {
    assert.equal(meanIntervalWidth([0, 1], [4, 3]), 3);
    assert.equal(dateIntervalVerdict(2, null, 5), "censored");
    const dates = dateCoverageByLevel(
      [{ loDays: 2, hiDays: 10 }],
      [{ loDays: 0, hiDays: null }],
      [{ loDays: null, hiDays: null }],
      [5],
    );
    assert.equal(dates.level50.coverage, 1);
    assert.equal(dates.level50.nInside, 1);
    assert.equal(dates.level80.coverage, null);
    assert.equal(dates.level80.nCensored, 1);
    assert.equal(dates.level80.nFinite, 0);
    assert.equal(dates.level95.nInconclusive, 1);
    assert.equal(dateIntervalCoverage([0], [null], [5]), 1);
  });
});
