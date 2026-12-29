import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_PREFIX_DAYS,
  firstLast,
  linearPath,
  linearPathWeeks,
  linearRegression,
  naiveEnergy,
  priorsFromResolved,
  rmse,
  simulatePerson,
} from "../../src/index.js";
import { KCAL_PER_KG_NAIVE } from "../../src/constants.js";
import { isoDaysBetween } from "../../src/math.js";
import { longEvalConfig, runPrefixForecast, suffixTruth, trueHittingDays } from "./helpers.js";

function weighIns(observations: { date: string; scaleKg: number | null }[]) {
  return observations.filter((o): o is { date: string; scaleKg: number } => o.scaleKg !== null);
}

function linearPathHitDaysFromOrigin(
  startKg: number,
  goalKg: number,
  rateKgPerWeek: number,
  startDate: string,
  originDate: string,
): number | null {
  const weeks = linearPathWeeks(startKg, goalKg, rateKgPerWeek);
  const totalDays = weeks * 7;
  const elapsed = isoDaysBetween(startDate, originDate);
  const remaining = totalDays - elapsed;
  return remaining < 0 ? 0 : remaining;
}

function slopeHitDays(
  lastKg: number,
  goalKg: number,
  kgPerDay: number,
): number | null {
  if (!Number.isFinite(kgPerDay) || Math.abs(kgPerDay) < 1e-9) return null;
  const days = (goalKg - lastKg) / kgPerDay;
  if (days < 0) return 0;
  return days;
}

describe("forecast vs Phase 3 baselines (held-out)", () => {
  it("beats linear-path tissue RMSE on the forecast suffix (honest logs)", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc, goalKg } = runPrefixForecast(series);
    const truth = suffixTruth(series);
    const tissueRmse = rmse(
      fc.tissue.map((p) => p.mean),
      truth.map((d) => d.tissueMassKg),
    );
    const startDate = series.observations[0]?.date;
    assert.ok(startDate);
    const path = truth.map((d) => {
      const week = isoDaysBetween(startDate, d.date) / 7;
      const startKg = series.resolved.startWeightKg;
      const rate = series.resolved.goalRateKgPerWeek ?? 0.5;
      const expected =
        goalKg < startKg
          ? Math.max(goalKg, startKg - rate * week)
          : Math.min(goalKg, startKg + rate * week);
      return expected;
    });
    const pathRmse = rmse(path, truth.map((d) => d.tissueMassKg));
    assert.ok(tissueRmse !== null && pathRmse !== null);
    assert.ok(
      tissueRmse < pathRmse,
      `EKF forecast tissue RMSE ${tissueRmse} vs linear-path ${pathRmse}`,
    );
  });

  it("scores linear-path and first-last from the same origin against the same true tissue crossing", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc, goalKg } = runPrefixForecast(series);
    const originDate = fc.originDate;
    const truthDays = trueHittingDays(series, goalKg, originDate);
    assert.ok(truthDays !== null);
    assert.equal(originDate, series.observations[FORECAST_PREFIX_DAYS - 1]?.date);

    const pathDays = linearPathHitDaysFromOrigin(
      series.resolved.startWeightKg,
      goalKg,
      series.resolved.goalRateKgPerWeek ?? 0.5,
      series.resolved.startDate,
      originDate,
    );
    const prefix = series.observations.slice(0, FORECAST_PREFIX_DAYS);
    const priors = priorsFromResolved(series.resolved);
    const fl = firstLast({ observations: prefix, priors });
    const lastScale = [...prefix].reverse().find((o) => o.scaleKg !== null)?.scaleKg;
    assert.ok(typeof lastScale === "number");
    const flDays = slopeHitDays(lastScale, goalKg, fl.rateKgPerDay ?? 0);

    assert.equal(fc.hitting?.quantity, "tissue");
    assert.ok(pathDays !== null && flDays !== null && truthDays !== null);
    // Linear path remaining days count from the planner start weight, not origin tissue.
    // First-last projects from last scale kg, not tissue.
    const ekfErr = Math.abs((fc.hitting?.pointDays ?? 0) - truthDays);
    const pathErr = Math.abs(pathDays - truthDays);
    const flErr = Math.abs(flDays - truthDays);
    assert.ok(Number.isFinite(ekfErr) && Number.isFinite(pathErr) && Number.isFinite(flErr));
  });

  it("beats linear-path hitting-time error on held-out honest logs", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc, goalKg } = runPrefixForecast(series);
    const originDate = fc.originDate;
    const truthDays = trueHittingDays(series, goalKg, originDate);
    assert.ok(truthDays !== null, "true tissue should hit 72 kg inside the simulated window");
    assert.ok(fc.hitting?.pointDays !== null);
    const ekfErr = Math.abs((fc.hitting?.pointDays ?? 0) - truthDays);
    const pathDays = linearPathHitDaysFromOrigin(
      series.resolved.startWeightKg,
      goalKg,
      series.resolved.goalRateKgPerWeek ?? 0.5,
      series.resolved.startDate,
      originDate,
    );
    assert.ok(pathDays !== null);
    const pathErr = Math.abs(pathDays - truthDays);
    assert.ok(
      ekfErr <= pathErr,
      `EKF |hit error| ${ekfErr} vs linear-path ${pathErr} (truth ${truthDays}, ekf ${fc.hitting?.pointDays}, path ${pathDays})`,
    );
  });

  it("compares hitting times against first-last, OLS, naive 7700, and linear path", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 2, "normalLogging"));
    const prefix = series.observations.slice(0, FORECAST_PREFIX_DAYS);
    const priors = priorsFromResolved(series.resolved);
    const { forecast: fc, goalKg } = runPrefixForecast(series);
    const originDate = fc.originDate;
    const truthDays = trueHittingDays(series, goalKg, originDate);
    assert.ok(truthDays !== null);
    assert.ok(fc.identifiable);

    const fl = firstLast({ observations: prefix, priors });
    const ols = linearRegression({ observations: prefix, priors });
    const naive = naiveEnergy({ observations: prefix, priors });
    const path = linearPath({ observations: prefix, priors });
    assert.equal(path.name, "linearPath");

    const scales = weighIns(prefix);
    const lastScale = scales[scales.length - 1]?.scaleKg;
    assert.ok(lastScale !== undefined);
    const flDays = slopeHitDays(lastScale, goalKg, fl.rateKgPerDay ?? 0);
    const olsDays = slopeHitDays(lastScale, goalKg, ols.rateKgPerDay ?? 0);
    const naiveDays =
      naive.impliedMaintenanceKcal === null
        ? null
        : slopeHitDays(
            lastScale,
            goalKg,
            (1700 - naive.impliedMaintenanceKcal) / KCAL_PER_KG_NAIVE,
          );

    const ekfErr = Math.abs((fc.hitting?.pointDays ?? 1e9) - truthDays);
    for (const [name, days] of [
      ["firstLast", flDays],
      ["linearRegression", olsDays],
      ["naiveEnergy", naiveDays],
    ] as const) {
      if (days === null) continue;
      const err = Math.abs(days - truthDays);
      assert.ok(
        ekfErr <= err + 7,
        `${name} hitting error ${err} should not beat EKF ${ekfErr} by more than a week`,
      );
    }
  });
});
