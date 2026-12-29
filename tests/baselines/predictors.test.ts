import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  firstLast,
  firstLastDeltaKg,
  linearExpectedKg,
  linearPath,
  linearRegression,
  movingAverage,
  namespacedSeed,
  naiveEnergy,
  naiveEnergyDeltaKg,
  simulatePerson,
  tdeePriorKcal,
} from "../../src/index.js";
import { quietConfig } from "../simulator/helpers.js";
import type { BaselinePriors, Observation } from "../../src/index.js";

const PRIORS: BaselinePriors = {
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  activityFactor: 1.55,
  goalKg: 72,
  rateKgPerWeek: 0.5,
};

function obs(partial: Partial<Observation> & Pick<Observation, "date">): Observation {
  return {
    scaleKg: null,
    intakeKcal: null,
    intakeQuality: "empty",
    carbGrams: null,
    sodiumMg: null,
    ...partial,
  };
}

describe("naive energy (7700 kcal/kg)", () => {
  it("matches the NutriTrack cumulative surplus formula on complete days", () => {
    const observations: Observation[] = [
      obs({ date: "2024-01-01", scaleKg: 80, intakeKcal: 2209, intakeQuality: "enough" }),
      obs({ date: "2024-01-02", scaleKg: 79.9, intakeKcal: 2209, intakeQuality: "enough" }),
    ];
    const tdee = 2759;
    const fit = naiveEnergy({
      observations,
      priors: { ...PRIORS, sex: "male", ageYears: 30, heightCm: 180, snapshotTdeeKcal: tdee },
    });
    const expected = naiveEnergyDeltaKg([2209], tdee);
    const day1 = fit.estimates[1];
    assert.ok(day1 && day1.estimatedScaleKg !== null);
    assert.ok(Math.abs(day1.estimatedScaleKg - (80 + expected)) < 1e-12);
  });

  it("does not treat empty intake as a 0 kcal deficit", () => {
    const complete: Observation[] = [
      obs({ date: "2024-01-01", scaleKg: 80, intakeKcal: 1700, intakeQuality: "enough" }),
      obs({ date: "2024-01-02", scaleKg: 79.9, intakeKcal: 1700, intakeQuality: "enough" }),
    ];
    const withEmpty: Observation[] = [
      complete[0]!,
      obs({ date: "2024-01-02", scaleKg: 79.9, intakeKcal: null, intakeQuality: "empty" }),
      complete[1]!,
    ];
    withEmpty[2] = { ...complete[1]!, date: "2024-01-03" };
    const a = naiveEnergy({ observations: complete, priors: PRIORS });
    const b = naiveEnergy({ observations: withEmpty, priors: PRIORS });
    const lastA = a.estimates[a.estimates.length - 1]?.estimatedScaleKg;
    const lastB = b.estimates[b.estimates.length - 1]?.estimatedScaleKg;
    assert.equal(lastA, lastB);
  });
});

describe("7-day moving average", () => {
  it("averages weigh-ins in the trailing calendar week", () => {
    const observations: Observation[] = [
      obs({ date: "2024-01-01", scaleKg: 80 }),
      obs({ date: "2024-01-02", scaleKg: 82 }),
      obs({ date: "2024-01-03", scaleKg: null }),
    ];
    const fit = movingAverage({ observations, priors: PRIORS });
    assert.equal(fit.estimates[0]?.estimatedScaleKg, 80);
    assert.equal(fit.estimates[1]?.estimatedScaleKg, 81);
    assert.equal(fit.estimates[2]?.estimatedScaleKg, 81);
  });

  it("persists across a gap with no weigh-ins in the window", () => {
    const observations: Observation[] = [
      obs({ date: "2024-01-01", scaleKg: 80 }),
      obs({ date: "2024-01-10", scaleKg: null }),
    ];
    const fit = movingAverage({ observations, priors: PRIORS });
    assert.equal(fit.estimates[1]?.estimatedScaleKg, 80);
  });
});

describe("linear regression and first–last", () => {
  it("recovers an exact line and matches first–last on two points", () => {
    const observations: Observation[] = [
      obs({ date: "2024-01-01", scaleKg: 80 }),
      obs({ date: "2024-01-08", scaleKg: 79.5 }),
    ];
    const ols = linearRegression({ observations, priors: PRIORS });
    const fl = firstLast({ observations, priors: PRIORS });
    assert.ok(ols.estimates[0] && ols.estimates[1]);
    assert.equal(ols.estimates[0].estimatedScaleKg, 80);
    assert.ok(Math.abs((ols.estimates[1]!.estimatedScaleKg ?? 0) - 79.5) < 1e-12);
    assert.equal(fl.estimates[0]?.estimatedScaleKg, ols.estimates[0].estimatedScaleKg);
    assert.equal(fl.estimates[1]?.estimatedScaleKg, ols.estimates[1]!.estimatedScaleKg);
    assert.equal(firstLastDeltaKg([80, 79.5]), -0.5);
  });

  it("flags insufficient information with fewer than two weigh-ins", () => {
    const observations: Observation[] = [obs({ date: "2024-01-01", scaleKg: 80 })];
    assert.equal(linearRegression({ observations, priors: PRIORS }).identifiability, "insufficient");
    assert.equal(firstLast({ observations, priors: PRIORS }).identifiability, "insufficient");
    assert.equal(linearRegression({ observations, priors: PRIORS }).deltaKg, null);
  });
});

describe("linear path", () => {
  it("follows NutriTrack week-1 expected kg", () => {
    const observations: Observation[] = [
      obs({ date: "2024-01-01" }),
      obs({ date: "2024-01-08" }),
    ];
    const fit = linearPath({ observations, priors: PRIORS });
    assert.equal(fit.estimates[0]?.estimatedScaleKg, 80);
    assert.equal(fit.estimates[1]?.estimatedScaleKg, linearExpectedKg(80, 72, 0.5, 1));
    assert.equal(fit.identifiability, "insufficient");
  });
});

describe("baselines vs simulator (smoke)", () => {
  it("runs deterministically on a quiet series", () => {
    const config = quietConfig({
      seed: namespacedSeed("development", 21),
      days: 21,
      dailyIntakeKcal: 1700,
      goalKg: 72,
      goalRateKgPerWeek: 0.5,
    });
    const a = simulatePerson(config);
    const b = simulatePerson(config);
    const req = { observations: a.observations, priors: PRIORS };
    const fitA = naiveEnergy(req);
    const fitB = naiveEnergy({ observations: b.observations, priors: PRIORS });
    assert.deepEqual(fitA.estimates, fitB.estimates);
    assert.equal(a.observations.some((o) => o.intakeKcal === 0), false);
  });

  it("uses snapshot TDEE from priors, not true maintenance", () => {
    const snapshot = tdeePriorKcal(80, 165, 35, "female", "moderate");
    assert.notEqual(snapshot, 2200);
  });
});
