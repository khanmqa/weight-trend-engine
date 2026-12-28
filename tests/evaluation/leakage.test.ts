import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HOLD_OUT_SCENARIOS,
  namespacedSeed,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "../simulator/helpers.js";

describe("evaluation leakage controls (fixtures)", () => {
  it("can read ground truth without going through the estimator", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("heldOutEvaluation", 9),
        preset: "combinedError",
        days: 20,
      }),
    );
    assert.ok(series.groundTruth.length === series.observations.length);
    assert.ok(series.groundTruth.every((d) => Number.isFinite(d.trueTeeKcal)));
    assert.ok(series.groundTruth.every((d) => Number.isFinite(d.trueMaintenanceKcal)));
    for (const obs of series.observations) {
      assert.equal("fatMassKg" in obs, false);
      assert.equal("trueTeeKcal" in obs, false);
    }
  });

  it("names hold-out scenarios the estimator must not be tuned on", () => {
    assert.ok(HOLD_OUT_SCENARIOS.includes("underReporting"));
    assert.ok(HOLD_OUT_SCENARIOS.includes("irregularWeighIns"));
    assert.ok(HOLD_OUT_SCENARIOS.includes("highWaterFluctuation"));
    assert.ok(HOLD_OUT_SCENARIOS.includes("adaptation"));
    assert.ok(HOLD_OUT_SCENARIOS.includes("combinedError"));
    for (const preset of HOLD_OUT_SCENARIOS) {
      const series = simulatePerson(
        quietConfig({
          seed: namespacedSeed("heldOutEvaluation", 100),
          preset,
          days: 8,
        }),
      );
      assert.equal(series.resolved.preset, preset);
    }
  });

  it("parameter-selection seeds are not the held-out eval seed", () => {
    const tune = simulatePerson(
      quietConfig({ seed: namespacedSeed("parameterSelection", 1), days: 12, knobs: { scaleNoiseSd: 0.2 } }),
    );
    const evalSeries = simulatePerson(
      quietConfig({ seed: namespacedSeed("heldOutEvaluation", 1), days: 12, knobs: { scaleNoiseSd: 0.2 } }),
    );
    assert.notDeepEqual(tune.observations, evalSeries.observations);
  });
});
