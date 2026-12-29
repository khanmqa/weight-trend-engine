import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_HORIZON_DAYS,
  FORECAST_LONG_HORIZON_DAYS,
  FORECAST_PREFIX_DAYS,
  FORECAST_STRESS_HORIZON_DAYS,
  baselineEvalConfig,
  coverageByLevel,
  dateIntervalCoverage,
  estimate,
  forecast,
  posteriorFromEstimate,
  simulatePerson,
} from "../../src/index.js";
import { longEvalConfig, priorsOf, runPrefixForecast, suffixTruth, trueHittingDays } from "./helpers.js";

const STRESS_SEEDS = [1, 2, 3, 4, 5] as const;

function alternateIntake(days: number, a = 1400, b = 2000): number[] {
  return Array.from({ length: days }, (_, i) => (i % 2 === 0 ? a : b));
}

describe("open-loop stress (held-out, not parameterSelection)", () => {
  it("scores alternating planned intake against matching simulator truth", () => {
    const coverages: number[] = [];
    for (const local of STRESS_SEEDS) {
      const days = FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS;
      const intake = alternateIntake(days);
      const base = baselineEvalConfig("heldOutEvaluation", local, "normalLogging");
      const series = simulatePerson({ ...base, days, dailyIntakeKcal: intake });
      const planned = intake.slice(FORECAST_PREFIX_DAYS, FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS);
      const { forecast: fc } = runPrefixForecast(series, FORECAST_PREFIX_DAYS, FORECAST_HORIZON_DAYS, {
        dailyIntakeKcal: planned,
      });
      const truth = suffixTruth(series).slice(0, FORECAST_HORIZON_DAYS);
      const cov = coverageByLevel(fc.tissue, truth.map((d) => d.tissueMassKg));
      assert.ok(cov.coverage80 !== null);
      coverages.push(cov.coverage80);
    }
    const mean = coverages.reduce((a, b) => a + b, 0) / coverages.length;
    assert.ok(mean >= 0 && mean <= 1);
  });

  it("forecasts under a higher activity factor without using RNG", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 2, "normalLogging"));
    const a = runPrefixForecast(series, FORECAST_PREFIX_DAYS, FORECAST_HORIZON_DAYS, {
      activityFactor: 1.9,
    });
    const b = runPrefixForecast(series, FORECAST_PREFIX_DAYS, FORECAST_HORIZON_DAYS, {
      activityFactor: 1.9,
    });
    assert.deepEqual(a.forecast, b.forecast);
    const quiet = runPrefixForecast(series);
    const lastHigh = a.forecast.tissue[a.forecast.tissue.length - 1];
    const lastQuiet = quiet.forecast.tissue[quiet.forecast.tissue.length - 1];
    assert.ok(lastHigh && lastQuiet);
    assert.ok(lastHigh.mean < lastQuiet.mean, "higher planned activity raises TEE and predicts more loss");
  });

  it("reports tissue coverage on the adaptation hold-out preset", () => {
    const dateLo: (number | null)[] = [];
    const dateHi: (number | null)[] = [];
    const hits: (number | null)[] = [];
    const tissue80: number[] = [];
    for (const local of STRESS_SEEDS) {
      const base = baselineEvalConfig("heldOutEvaluation", local, "normalLogging");
      const series = simulatePerson({
        ...base,
        days: FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS,
        preset: "adaptation",
      });
      const { forecast: fc, goalKg } = runPrefixForecast(series);
      const truth = suffixTruth(series).slice(0, FORECAST_HORIZON_DAYS);
      const cov = coverageByLevel(fc.tissue, truth.map((d) => d.tissueMassKg));
      assert.ok(cov.coverage80 !== null);
      tissue80.push(cov.coverage80);
      hits.push(trueHittingDays(series, goalKg, fc.originDate));
      dateLo.push(fc.hitting?.interval80.loDays ?? null);
      dateHi.push(fc.hitting?.interval80.hiDays ?? null);
    }
    const dateCov = dateIntervalCoverage(dateLo, dateHi, hits);
    assert.ok(tissue80.every((c) => c >= 0 && c <= 1));
    assert.ok(dateCov === null || (dateCov >= 0 && dateCov <= 1));
  });

  it("propagates a longer horizon deterministically", () => {
    const series = simulatePerson(
      longEvalConfig("heldOutEvaluation", 1, "normalLogging", FORECAST_LONG_HORIZON_DAYS),
    );
    const a = runPrefixForecast(series, FORECAST_PREFIX_DAYS, FORECAST_STRESS_HORIZON_DAYS);
    const b = runPrefixForecast(series, FORECAST_PREFIX_DAYS, FORECAST_STRESS_HORIZON_DAYS);
    assert.deepEqual(a.forecast, b.forecast);
    assert.equal(a.forecast.horizonDays, FORECAST_STRESS_HORIZON_DAYS);
    const result = estimate(series.observations.slice(0, FORECAST_PREFIX_DAYS), priorsOf(series));
    const fc = forecast(posteriorFromEstimate(result, priorsOf(series)), {
      horizonDays: FORECAST_LONG_HORIZON_DAYS,
      dailyIntakeKcal: 1700,
      goalKg: 72,
    });
    assert.equal(fc.horizonDays, FORECAST_LONG_HORIZON_DAYS);
    assert.equal(fc.tissue.length, FORECAST_LONG_HORIZON_DAYS);
  });
});
