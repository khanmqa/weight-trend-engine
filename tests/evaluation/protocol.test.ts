import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EVALUATION_HORIZON_DAYS,
  EVALUATION_METRIC_LOCAL_SEEDS,
  EVALUATION_METRIC_NAMESPACES,
  EVALUATION_METRIC_SCENARIOS,
  EVALUATION_PREFIX_DAYS,
  assertEvaluationNotParameterSelection,
  evaluationConfig,
  namespacedSeed,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";

describe("evaluation metric protocol (no parameter-selection leakage)", () => {
  it("uses development, validation, and heldOutEvaluation only", () => {
    assert.deepEqual([...EVALUATION_METRIC_NAMESPACES], [
      "development",
      "validation",
      "heldOutEvaluation",
    ]);
    assert.equal(
      (EVALUATION_METRIC_NAMESPACES as readonly string[]).includes("parameterSelection"),
      false,
    );
    assert.throws(() => assertEvaluationNotParameterSelection("parameterSelection"), /leakage/);
  });

  it("covers all four protocol scenarios", () => {
    assert.deepEqual(Object.keys(EVALUATION_METRIC_SCENARIOS), [
      "normalLogging",
      "systematicUnderReporting",
      "missedWeighIns",
      "noisyScale",
    ]);
  });

  it("tags every protocol seed with a metric namespace, never parameterSelection", () => {
    assert.ok(EVALUATION_METRIC_LOCAL_SEEDS.length >= 21);
    assert.equal(EVALUATION_PREFIX_DAYS, 56);
    assert.equal(EVALUATION_HORIZON_DAYS, 112);
    for (const ns of EVALUATION_METRIC_NAMESPACES) {
      for (const local of EVALUATION_METRIC_LOCAL_SEEDS) {
        const config = evaluationConfig(ns, local, "normalLogging", EVALUATION_PREFIX_DAYS);
        assert.equal(seedNamespaceOf(config.seed), ns);
        assert.notEqual(seedNamespaceOf(config.seed), "parameterSelection");
      }
    }
  });

  it("does not share series with the parameter-selection namespace at the same local seed", () => {
    const evalSeries = simulatePerson(
      evaluationConfig("heldOutEvaluation", 1, "noisyScale", EVALUATION_PREFIX_DAYS),
    );
    const tune = simulatePerson({
      ...evaluationConfig("heldOutEvaluation", 1, "noisyScale", EVALUATION_PREFIX_DAYS),
      seed: namespacedSeed("parameterSelection", 1),
    });
    assert.notDeepEqual(evalSeries.observations, tune.observations);
  });
});
