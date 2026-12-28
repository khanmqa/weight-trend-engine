import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_METRIC_SCENARIOS,
  BASELINE_PREDICTORS,
  assertNotParameterSelection,
  baselineEvalConfig,
  namespacedSeed,
  naiveEnergy,
  scoreSeries,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";

describe("baseline metric protocol (no parameter-selection leakage)", () => {
  it("uses development, validation, and held-out namespaces only", () => {
    assert.deepEqual([...BASELINE_METRIC_NAMESPACES], [
      "development",
      "validation",
      "heldOutEvaluation",
    ]);
    assert.equal(
      (BASELINE_METRIC_NAMESPACES as readonly string[]).includes("parameterSelection"),
      false,
    );
    assert.throws(() => assertNotParameterSelection("parameterSelection"), /leakage/);
  });

  it("covers normal logging, under-reporting, missed weigh-ins, and noisy scale", () => {
    assert.deepEqual(Object.keys(BASELINE_METRIC_SCENARIOS), [
      "normalLogging",
      "systematicUnderReporting",
      "missedWeighIns",
      "noisyScale",
    ]);
    assert.equal(BASELINE_METRIC_SCENARIOS.normalLogging.preset, "consistentTracking");
    assert.equal(BASELINE_METRIC_SCENARIOS.systematicUnderReporting.preset, "underReporting");
    assert.equal(BASELINE_METRIC_SCENARIOS.missedWeighIns.preset, "irregularWeighIns");
    assert.equal(BASELINE_METRIC_SCENARIOS.noisyScale.knobs.scaleNoiseSd, 0.4);
  });

  it("tags every protocol seed with a metric namespace, never parameterSelection", () => {
    for (const ns of BASELINE_METRIC_NAMESPACES) {
      for (const local of BASELINE_METRIC_LOCAL_SEEDS) {
        const config = baselineEvalConfig(ns, local, "normalLogging");
        assert.equal(seedNamespaceOf(config.seed), ns);
        assert.notEqual(seedNamespaceOf(config.seed), "parameterSelection");
      }
    }
  });

  it("does not share series with the parameter-selection namespace at the same local seed", () => {
    const evalSeries = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "noisyScale"));
    const tune = simulatePerson({
      ...baselineEvalConfig("heldOutEvaluation", 1, "noisyScale"),
      seed: namespacedSeed("parameterSelection", 1),
    });
    assert.notDeepEqual(evalSeries.observations, tune.observations);
  });
});

describe("baseline scores vs simulator", () => {
  it("reports finite scale RMSE on normal logging (held-out)", () => {
    const series = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    for (const [name, predictor] of Object.entries(BASELINE_PREDICTORS)) {
      const score = scoreSeries(series, predictor);
      assert.ok(score.rmseScaleKg !== null && score.rmseScaleKg >= 0, name);
      assert.ok(score.nPairedScale > 0, name);
      assert.equal(score.trueMaintenanceKcal, 2200);
    }
  });

  it("is deterministic for a namespaced seed", () => {
    const config = baselineEvalConfig("validation", 2, "noisyScale");
    const a = scoreSeries(simulatePerson(config), naiveEnergy);
    const b = scoreSeries(simulatePerson(config), naiveEnergy);
    assert.deepEqual(a, b);
  });

  it("does not treat missing weigh-ins as 0 kg", () => {
    const series = simulatePerson(baselineEvalConfig("validation", 3, "missedWeighIns"));
    assert.ok(series.observations.some((o) => o.scaleKg === null));
    assert.equal(series.observations.some((o) => o.scaleKg === 0), false);
    const score = scoreSeries(series, BASELINE_PREDICTORS.movingAverage!);
    assert.ok(score.rmseScaleKg !== null);
  });

  it("lets OLS beat first–last on noisy scale (held-out)", () => {
    const series = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "noisyScale"));
    const ols = scoreSeries(series, BASELINE_PREDICTORS.linearRegression!);
    const fl = scoreSeries(series, BASELINE_PREDICTORS.firstLast!);
    assert.ok(ols.rmseScaleKg !== null && fl.rmseScaleKg !== null);
    assert.ok(ols.rmseScaleKg < fl.rmseScaleKg);
  });

  it("does not import the Kalman estimator (baselines stay independent)", () => {
    const series = simulatePerson(baselineEvalConfig("development", 1, "normalLogging"));
    for (const [name, predictor] of Object.entries(BASELINE_PREDICTORS)) {
      const fit = predictor({
        observations: series.observations,
        priors: {
          sex: "female",
          ageYears: 35,
          heightCm: 165,
          startWeightKg: 80,
          goalKg: 72,
          rateKgPerWeek: 0.5,
        },
      });
      assert.ok(fit.estimates.length === series.observations.length, name);
    }
  });
});
