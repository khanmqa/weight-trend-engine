import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KCAL_PER_KG_NAIVE,
  simulatePerson,
  simulatePopulation,
} from "../../src/index.js";
import { last, quietConfig, tissueEnergyBalanceResidual } from "./helpers.js";

describe("simulatePerson", () => {
  it("matches start weight on day 0 when compartments start at equilibrium", () => {
    const series = simulatePerson(quietConfig());
    const day0 = series.groundTruth[0];
    assert.ok(day0);
    assert.equal(day0.date, "2024-01-01");
    assert.ok(Math.abs(day0.scaleWeightKg - 80) < 1e-9);
    assert.ok(Math.abs(day0.tissueMassKg - series.resolved.tissue0Kg) < 1e-12);
  });

  it("keeps ground truth separate from observations", () => {
    const series = simulatePerson(quietConfig({ knobs: { scaleNoiseSd: 0.4 } }));
    assert.equal(series.groundTruth.length, series.observations.length);
    assert.ok(series.groundTruth.every((d) => typeof d.scaleWeightKg === "number"));
    assert.ok(series.groundTruth.every((d) => typeof d.trueIntakeKcal === "number"));
    assert.ok(!("trueIntakeKcal" in series.observations[0]!));
    assert.ok(!("fatMassKg" in series.observations[0]!));
  });

  it("recovers known truth when noise is off", () => {
    const series = simulatePerson(quietConfig({ days: 21, dailyIntakeKcal: 1800 }));
    for (let i = 0; i < series.groundTruth.length; i += 1) {
      const truth = series.groundTruth[i];
      const obs = series.observations[i];
      assert.ok(truth && obs);
      assert.equal(obs.scaleKg, truth.scaleWeightKg);
      assert.equal(obs.intakeKcal, truth.trueIntakeKcal);
      assert.equal(obs.intakeQuality, "enough");
      assert.equal(obs.carbGrams, truth.trueCarbGrams);
      assert.equal(obs.sodiumMg, truth.trueSodiumMg);
    }
  });

  it("makes observations differ from truth when scale noise is on", () => {
    const series = simulatePerson(
      quietConfig({ days: 40, knobs: { scaleNoiseSd: 0.35 } }),
    );
    let maxAbs = 0;
    let sumSq = 0;
    let n = 0;
    for (let i = 0; i < series.groundTruth.length; i += 1) {
      const truth = series.groundTruth[i];
      const obs = series.observations[i];
      assert.ok(truth && obs && obs.scaleKg !== null);
      const err = obs.scaleKg - truth.scaleWeightKg;
      maxAbs = Math.max(maxAbs, Math.abs(err));
      sumSq += err * err;
      n += 1;
    }
    assert.ok(maxAbs > 1e-9, "expected noisy scale readings");
    assert.ok(Math.sqrt(sumSq / n) > 0.1);
  });

  it("does not let observation knobs change ground truth", () => {
    const base = quietConfig({ seed: 99, days: 30, dailyIntakeKcal: 1900 });
    const quiet = simulatePerson(base);
    const noisy = simulatePerson({
      ...base,
      knobs: {
        scaleNoiseSd: 0.5,
        scaleBiasKg: 0.2,
        missingWeighInProb: 0.3,
        missingIntakeProb: 0.2,
        partialIntakeProb: 0.2,
        underreportFraction: 0.25,
        underreportNoiseSd: 120,
      },
    });
    assert.deepEqual(quiet.groundTruth, noisy.groundTruth);
    assert.notDeepEqual(quiet.observations, noisy.observations);
  });

  it("is reproducible for a seed and differs across seeds", () => {
    const noisy = { knobs: { scaleNoiseSd: 0.2, teeIidSd: 90 } };
    const a = simulatePerson(quietConfig({ seed: 42, ...noisy }));
    const b = simulatePerson(quietConfig({ seed: 42, ...noisy }));
    const c = simulatePerson(quietConfig({ seed: 43, ...noisy }));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.groundTruth, c.groundTruth);
    assert.notDeepEqual(a.observations, c.observations);
  });

  it("loses tissue in a deficit and gains in a surplus", () => {
    const loss = simulatePerson(quietConfig({ dailyIntakeKcal: 1600, days: 42 }));
    const gain = simulatePerson(quietConfig({ dailyIntakeKcal: 2800, days: 42 }));
    assert.ok(last(loss.groundTruth).tissueMassKg < loss.groundTruth[0]!.tissueMassKg);
    assert.ok(last(gain.groundTruth).tissueMassKg > gain.groundTruth[0]!.tissueMassKg);
  });

  it("closes the energy identity when water noise is off", () => {
    const series = simulatePerson(quietConfig({ dailyIntakeKcal: 1700, days: 35 }));
    assert.ok(Math.abs(tissueEnergyBalanceResidual(series)) < 1e-6);
  });

  it("diverges from the 7700 kcal/kg rule", () => {
    const series = simulatePerson(
      quietConfig({ dailyIntakeKcal: 1500, days: 43, bodyFatRatio: 0.2 }),
    );
    const start = series.groundTruth[0]!;
    const end = last(series.groundTruth);
    let deltaE = 0;
    for (let i = 0; i < series.groundTruth.length - 1; i += 1) {
      const day = series.groundTruth[i]!;
      deltaE += day.trueIntakeKcal - day.trueTeeKcal;
    }
    const tissueDeltaKg = end.tissueMassKg - start.tissueMassKg;
    const impliedKcalPerKg = deltaE / tissueDeltaKg;
    assert.ok(Math.abs(impliedKcalPerKg - KCAL_PER_KG_NAIVE) > 400);
    const naiveDeltaKg = deltaE / KCAL_PER_KG_NAIVE;
    assert.ok(Math.abs(tissueDeltaKg - naiveDeltaKg) > 0.15);
  });

  it("stores missing weigh-ins as null without dropping truth", () => {
    const series = simulatePerson(
      quietConfig({ days: 20, knobs: { missingWeighInProb: 1 } }),
    );
    assert.ok(series.observations.every((o) => o.scaleKg === null));
    assert.equal(series.groundTruth.length, 20);
    assert.ok(series.groundTruth.every((d) => Number.isFinite(d.scaleWeightKg)));
  });

  it("stores missing intake as null empty, not 0 kcal", () => {
    const series = simulatePerson(
      quietConfig({ days: 10, knobs: { missingIntakeProb: 1 } }),
    );
    for (const obs of series.observations) {
      assert.equal(obs.intakeKcal, null);
      assert.equal(obs.intakeQuality, "empty");
      assert.notEqual(obs.intakeKcal, 0);
    }
    assert.ok(series.groundTruth.every((d) => d.trueIntakeKcal === 2200));
  });

  it("under-reports intake while leaving true intake unchanged", () => {
    const series = simulatePerson(
      quietConfig({
        days: 14,
        knobs: { underreportFraction: 0.2, underreportNoiseSd: 0 },
      }),
    );
    for (let i = 0; i < series.groundTruth.length; i += 1) {
      const truth = series.groundTruth[i]!;
      const obs = series.observations[i]!;
      assert.equal(truth.trueIntakeKcal, 2200);
      assert.ok(obs.intakeKcal !== null);
      assert.ok(Math.abs(obs.intakeKcal - 1760) < 1e-9);
    }
  });

  it("drops scale faster than tissue when carbohydrate falls", () => {
    const carbs = [...Array.from({ length: 10 }, () => 280), ...Array.from({ length: 8 }, () => 40)];
    const series = simulatePerson(
      quietConfig({
        days: 18,
        dailyIntakeKcal: 2200,
        dailyCarbGrams: carbs,
      }),
    );
    const before = series.groundTruth[9]!;
    const after = series.groundTruth[14]!;
    const scaleDrop = before.scaleWeightKg - after.scaleWeightKg;
    const tissueDrop = before.tissueMassKg - after.tissueMassKg;
    assert.ok(scaleDrop > tissueDrop + 0.3);
  });

  it("reduces TEE and slows tissue loss when adaptation is on", () => {
    const shared = { days: 56, dailyIntakeKcal: 1600, seed: 7 } as const;
    const none = simulatePerson(quietConfig({ ...shared, knobs: { adaptationStrength: 0 } }));
    const adapted = simulatePerson(
      quietConfig({ ...shared, knobs: { adaptationStrength: 0.3, adaptationRate: 1 / 14 } }),
    );
    assert.ok(last(adapted.groundTruth).trueTeeKcal < last(none.groundTruth).trueTeeKcal - 50);
    assert.ok(last(adapted.groundTruth).tissueMassKg > last(none.groundTruth).tissueMassKg);
  });

  it("lets TEE variation move expenditure off the deterministic path", () => {
    const quiet = simulatePerson(quietConfig({ days: 21, seed: 3 }));
    const noisy = simulatePerson(
      quietConfig({ days: 21, seed: 3, knobs: { teeIidSd: 120, teeWalkSd: 30 } }),
    );
    assert.notEqual(last(noisy.groundTruth).trueTeeKcal, last(quiet.groundTruth).trueTeeKcal);
    assert.notEqual(last(noisy.groundTruth).tissueMassKg, last(quiet.groundTruth).tissueMassKg);
  });

  it("uses civil date arithmetic across month boundaries", () => {
    const series = simulatePerson(quietConfig({ startDate: "2024-01-28", days: 8 }));
    assert.equal(series.groundTruth[0]?.date, "2024-01-28");
    assert.equal(series.groundTruth[4]?.date, "2024-02-01");
  });

  it("derives intake from a goal rate using Hall density, not 7700", () => {
    const { dailyIntakeKcal: _omitIntake, ...base } = quietConfig({ days: 15 });
    void _omitIntake;
    const series = simulatePerson({
      ...base,
      goalKg: 72,
      goalRateKgPerWeek: 0.5,
    });
    const intake = series.groundTruth[0]!.trueIntakeKcal;
    assert.ok(intake < series.resolved.trueMaintenanceKcal);
    const naive = series.resolved.trueMaintenanceKcal - (0.5 / 7) * KCAL_PER_KG_NAIVE;
    assert.ok(Math.abs(intake - naive) > 20);
  });
});

describe("simulatePopulation", () => {
  it("returns independent reproducible people", () => {
    const config = {
      seed: 11,
      count: 5,
      days: 14,
      startDate: "2024-03-01",
      base: {
        ...quietConfig({ seed: 0 }),
      },
      variation: { startWeightSd: 6, maintenanceSd: 100, intakeSd: 80 },
    };
    const a = simulatePopulation(config);
    const b = simulatePopulation(config);
    assert.equal(a.length, 5);
    assert.deepEqual(a, b);
    const starts = a.map((s) => s.resolved.startWeightKg);
    assert.ok(new Set(starts.map((w) => w.toFixed(3))).size > 1);
    assert.ok(new Set(a.map((s) => s.resolved.seed)).size === 5);
  });
});
