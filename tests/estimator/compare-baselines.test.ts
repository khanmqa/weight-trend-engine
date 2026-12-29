import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_PREDICTORS,
  assertNotParameterSelection,
  baselineEvalConfig,
  estimate,
  scoreSeries,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";
import { priorsOf, scoreEstimator } from "./helpers.js";

const BASELINE_NAMES = ["naiveEnergy", "movingAverage", "linearRegression", "firstLast", "linearPath"];

describe("estimator vs Phase 3 baselines (metric namespaces)", () => {
  it("uses development, validation, and held-out only", () => {
    assert.deepEqual([...BASELINE_METRIC_NAMESPACES], [
      "development",
      "validation",
      "heldOutEvaluation",
    ]);
    assert.throws(() => assertNotParameterSelection("parameterSelection"), /leakage/);
  });

  it("compares against every Phase 3 baseline", () => {
    assert.deepEqual(Object.keys(BASELINE_PREDICTORS).sort(), [...BASELINE_NAMES].sort());
  });

  it("beats OLS on tissue RMSE under honest logging (held-out)", () => {
    const series = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    assert.equal(seedNamespaceOf(series.resolved.seed), "heldOutEvaluation");
    const ekf = scoreEstimator(series, estimate(series.observations, priorsOf(series)));
    const ols = scoreSeries(series, BASELINE_PREDICTORS.linearRegression!);
    assert.ok(ekf.rmseTissueKg !== null && ols.rmseTissueKg !== null);
    assert.ok(
      ekf.rmseTissueKg < ols.rmseTissueKg,
      `EKF tissue RMSE ${ekf.rmseTissueKg} vs OLS ${ols.rmseTissueKg}`,
    );
    assert.equal(ekf.identifiability, "identifiable");
  });

  it("beats naive 7700 on scale RMSE under honest logging (held-out)", () => {
    const series = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const ekf = scoreEstimator(series, estimate(series.observations, priorsOf(series)));
    const naive = scoreSeries(series, BASELINE_PREDICTORS.naiveEnergy!);
    assert.ok(ekf.rmseScaleKg !== null && naive.rmseScaleKg !== null);
    assert.ok(ekf.rmseScaleKg < naive.rmseScaleKg);
  });

  it("does not claim maintenance on under-reported held-out logs", () => {
    const series = simulatePerson(
      baselineEvalConfig("heldOutEvaluation", 3, "systematicUnderReporting"),
    );
    const result = estimate(series.observations, priorsOf(series));
    assert.equal(result.identifiability.status, "insufficient");
    assert.equal(result.impliedMaintenanceKcal, null);
    const naive = scoreSeries(series, BASELINE_PREDICTORS.naiveEnergy!);
    assert.equal(naive.identifiability, "insufficient");
  });

  it("runs the frozen protocol on all three metric namespaces", () => {
    for (const ns of BASELINE_METRIC_NAMESPACES) {
      const local = BASELINE_METRIC_LOCAL_SEEDS[0];
      assert.ok(local !== undefined);
      const series = simulatePerson(baselineEvalConfig(ns, local, "normalLogging"));
      assert.equal(seedNamespaceOf(series.resolved.seed), ns);
      const result = estimate(series.observations, priorsOf(series));
      assert.equal(result.days.length, series.observations.length);
      assert.equal(result.identifiability.status, "identifiable");
      for (const name of BASELINE_NAMES) {
        const pred = BASELINE_PREDICTORS[name];
        assert.ok(pred, name);
        const score = scoreSeries(series, pred);
        assert.ok(score.rmseScaleKg !== null, name);
      }
    }
  });
});
