import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  estimate,
  namespacedSeed,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "../simulator/helpers.js";
import { priorsOf, scoreEstimator } from "./helpers.js";

const estimatorDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "estimator");

describe("estimate (EKF)", () => {
  it("throws on an empty observation list", () => {
    assert.throws(
      () => estimate([], { sex: "female", ageYears: 30, heightCm: 165, startWeightKg: 70 }),
      /at least one observation/,
    );
  });

  it("is deterministic for a namespaced seed", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 2),
        days: 28,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
      }),
    );
    const priors = priorsOf(series);
    const a = estimate(series.observations, priors);
    const b = estimate(series.observations, priors);
    assert.deepEqual(a, b);
  });

  it("never receives simulator ground-truth fields", () => {
    const series = simulatePerson(
      quietConfig({ seed: namespacedSeed("development", 1), days: 10 }),
    );
    for (const obs of series.observations) {
      assert.equal("fatMassKg" in obs, false);
      assert.equal("trueTeeKcal" in obs, false);
      assert.equal("trueIntakeKcal" in obs, false);
      assert.equal("trueMaintenanceKcal" in obs, false);
      assert.equal("tissueMassKg" in obs, false);
      assert.equal("scaleWeightKg" in obs, false);
    }
    const result = estimate(series.observations, priorsOf(series));
    assert.equal(result.days.length, series.observations.length);
  });

  it("does not mention ground truth in estimator sources", () => {
    const files = ["index.ts", "kalman.ts", "process.ts", "identifiability.ts", "noise.ts", "types.ts"];
    for (const name of files) {
      const text = readFileSync(join(estimatorDir, name), "utf8");
      assert.equal(/groundTruth/.test(text), false, name);
      assert.equal(/trueTeeKcal/.test(text), false, name);
      assert.equal(/trueIntakeKcal/.test(text), false, name);
      assert.equal(/trueMaintenanceKcal/.test(text), false, name);
      assert.equal(/simulatePerson/.test(text), false, name);
      assert.equal(/from ["']\.\.\/baselines/.test(text), false, name);
      assert.equal(/from ["']\.\.\/simulator/.test(text), false, name);
    }
  });

  it("predicts through missing weigh-ins (null, not 0) and still emits a tissue line", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 3),
        days: 21,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "irregularWeighIns",
      }),
    );
    assert.ok(series.observations.some((o) => o.scaleKg === null));
    assert.equal(series.observations.some((o) => o.scaleKg === 0), false);
    const result = estimate(series.observations, priorsOf(series));
    assert.ok(result.days.every((d) => Number.isFinite(d.tissueKg)));
    assert.ok(result.days.every((d) => Number.isFinite(d.scaleKg)));
    assert.ok(result.days.some((d) => d.updated === false));
    assert.ok(result.days.some((d) => d.updated === true));
  });

  it("keeps tissue smoother than scale on a water-heavy hold-out", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("heldOutEvaluation", 4),
        days: 28,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "highWaterFluctuation",
      }),
    );
    const result = estimate(series.observations, priorsOf(series));
    const tissue = result.days.map((d) => d.tissueKg);
    const scale = result.days.map((d) => d.scaleKg);
    const tissueRange = Math.max(...tissue) - Math.min(...tissue);
    const scaleRange = Math.max(...scale) - Math.min(...scale);
    assert.ok(tissueRange < scaleRange);
  });

  it("tracks a deficit as a falling tissue trend, not as chasing every scale wiggle", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("development", 1),
        days: 56,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "consistentTracking",
      }),
    );
    const result = estimate(series.observations, priorsOf(series));
    assert.ok(result.tissueDeltaKg !== null && result.tissueDeltaKg < -1);
    const score = scoreEstimator(series, result);
    assert.ok(score.rmseTissueKg !== null && score.rmseTissueKg < 1.5);
    const first = result.days[0];
    const last = result.days[result.days.length - 1];
    assert.ok(first && last);
    assert.ok(last.tissueKg < first.tissueKg);
  });
});
