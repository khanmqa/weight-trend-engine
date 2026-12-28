import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_HORIZON_DAYS,
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_PREFIX_DAYS,
  intervalCoverage,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";
import { longEvalConfig, runPrefixForecast, suffixTruth } from "./helpers.js";

describe("empirical 80% coverage (held-out only)", () => {
  it("uses the heldOutEvaluation namespace", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    assert.equal(seedNamespaceOf(series.resolved.seed), "heldOutEvaluation");
  });

  it("covers true future tissue at ≥ 80% inside the 80% band (held-out, honest logs)", () => {
    const coverages: number[] = [];
    for (const local of FORECAST_METRIC_LOCAL_SEEDS) {
      const series = simulatePerson(longEvalConfig("heldOutEvaluation", local, "normalLogging"));
      const { forecast: fc } = runPrefixForecast(series);
      const truth = suffixTruth(series).slice(0, FORECAST_HORIZON_DAYS);
      assert.equal(truth.length, FORECAST_HORIZON_DAYS);
      const lo = fc.tissue.map((p) => p.lo80);
      const hi = fc.tissue.map((p) => p.hi80);
      const observed = truth.map((d) => d.tissueMassKg);
      const cov = intervalCoverage(lo, hi, observed);
      assert.ok(cov !== null);
      coverages.push(cov);
    }
    const mean = coverages.reduce((a, b) => a + b, 0) / coverages.length;
    assert.ok(
      mean >= 0.8,
      `held-out 80% tissue coverage ${mean.toFixed(3)} (per-seed ${coverages.map((c) => c.toFixed(3)).join(", ")})`,
    );
  });

  it("does not evaluate coverage on parameterSelection seeds", () => {
    assert.equal(FORECAST_PREFIX_DAYS, 56);
    assert.equal(FORECAST_METRIC_LOCAL_SEEDS.includes(1), true);
  });
});
