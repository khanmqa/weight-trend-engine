import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PRESET_NAMES,
  SCENARIO_PRESETS,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "./helpers.js";

describe("scenario presets", () => {
  it("exports the six named presets", () => {
    assert.deepEqual(
      [...PRESET_NAMES].sort(),
      [
        "adaptation",
        "combinedError",
        "consistentTracking",
        "highWaterFluctuation",
        "irregularWeighIns",
        "underReporting",
      ].sort(),
    );
  });

  it("consistent tracking matches truth", () => {
    const series = simulatePerson(quietConfig({ preset: "consistentTracking", days: 12 }));
    for (let i = 0; i < series.groundTruth.length; i += 1) {
      assert.equal(series.observations[i]?.scaleKg, series.groundTruth[i]?.scaleWeightKg);
      assert.equal(series.observations[i]?.intakeKcal, series.groundTruth[i]?.trueIntakeKcal);
    }
  });

  it("under-reporting reports less than true intake", () => {
    const series = simulatePerson(quietConfig({ preset: "underReporting", days: 20 }));
    const reported = series.observations.filter((o) => o.intakeKcal !== null);
    assert.ok(reported.length > 0);
    assert.ok(
      reported.every((o, i) => (o.intakeKcal ?? Infinity) < series.groundTruth[i]!.trueIntakeKcal),
    );
  });

  it("irregular weigh-ins omit some scale readings", () => {
    const series = simulatePerson(quietConfig({ preset: "irregularWeighIns", days: 40, seed: 5 }));
    const missing = series.observations.filter((o) => o.scaleKg === null).length;
    assert.ok(missing > 5);
    assert.ok(missing < 35);
    assert.equal(series.groundTruth.length, 40);
  });

  it("high water fluctuation moves scale more than tissue", () => {
    const series = simulatePerson(
      quietConfig({ preset: "highWaterFluctuation", days: 30, seed: 8, dailyIntakeKcal: 2200 }),
    );
    const scale = series.groundTruth.map((d) => d.scaleWeightKg);
    const tissue = series.groundTruth.map((d) => d.tissueMassKg);
    const sd = (xs: number[]) => {
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    };
    const dScale = scale.slice(1).map((x, i) => x - scale[i]!);
    const dTissue = tissue.slice(1).map((x, i) => x - tissue[i]!);
    assert.ok(sd(dScale) > sd(dTissue) * 2);
  });

  it("adaptation preset lowers TEE over a long cut", () => {
    const series = simulatePerson(
      quietConfig({
        preset: "adaptation",
        days: 49,
        dailyIntakeKcal: 1500,
        trueMaintenanceKcal: 2300,
      }),
    );
    assert.equal(series.resolved.knobs.adaptationStrength, SCENARIO_PRESETS.adaptation.adaptationStrength);
    assert.ok(series.groundTruth[0]!.adaptationKcal > series.groundTruth[40]!.adaptationKcal);
    assert.ok(series.groundTruth[40]!.trueTeeKcal < series.groundTruth[0]!.trueTeeKcal);
  });

  it("combined error mixes missingness, noise, and under-reporting", () => {
    const series = simulatePerson(quietConfig({ preset: "combinedError", days: 50, seed: 21 }));
    const missingScale = series.observations.some((o) => o.scaleKg === null);
    const missingIntake = series.observations.some((o) => o.intakeQuality === "empty");
    const partial = series.observations.some((o) => o.intakeQuality === "partial");
    const mismatched = series.observations.some((o, i) => {
      const truth = series.groundTruth[i]!;
      return o.scaleKg !== null && Math.abs(o.scaleKg - truth.scaleWeightKg) > 1e-6;
    });
    assert.ok(missingScale);
    assert.ok(missingIntake);
    assert.ok(partial);
    assert.ok(mismatched);
  });

  it("lets explicit knobs override a preset", () => {
    const series = simulatePerson(
      quietConfig({
        preset: "irregularWeighIns",
        knobs: { missingWeighInProb: 0 },
        days: 12,
      }),
    );
    assert.equal(series.resolved.knobs.missingWeighInProb, 0);
    assert.ok(series.observations.every((o) => o.scaleKg !== null));
  });
});
