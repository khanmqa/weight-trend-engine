import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_METRIC_NAMESPACES,
  FORECAST_METRIC_SCENARIOS,
  assertForecastNotParameterSelection,
  baselineEvalConfig,
  namespacedSeed,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";

describe("forecast metric protocol (no parameter-selection leakage)", () => {
  it("uses development, validation, and heldOutEvaluation only", () => {
    assert.deepEqual([...FORECAST_METRIC_NAMESPACES], [
      "development",
      "validation",
      "heldOutEvaluation",
    ]);
    assert.equal(
      (FORECAST_METRIC_NAMESPACES as readonly string[]).includes("parameterSelection"),
      false,
    );
    assert.throws(() => assertForecastNotParameterSelection("parameterSelection"), /leakage/);
  });

  it("covers all four protocol scenarios", () => {
    assert.deepEqual(Object.keys(FORECAST_METRIC_SCENARIOS), [
      "normalLogging",
      "systematicUnderReporting",
      "missedWeighIns",
      "noisyScale",
    ]);
  });

  it("tags every protocol seed with a metric namespace, never parameterSelection", () => {
    assert.ok(FORECAST_METRIC_LOCAL_SEEDS.length >= 21);
    for (const ns of FORECAST_METRIC_NAMESPACES) {
      for (const local of FORECAST_METRIC_LOCAL_SEEDS) {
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
