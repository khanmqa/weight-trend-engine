import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  EKF_NOISE,
  FORECAST_NOISE,
  FORECAST_STATE_DIM,
  assertForecastNotParameterSelection,
  describeScenario,
  estimate,
  forecast,
  namespacedSeed,
  posteriorFromEstimate,
  simulatePerson,
} from "../../src/index.js";
import { processStep as ekfProcess } from "../../src/estimator/process.js";
import { processStep as forecastProcess } from "../../src/forecaster/process.js";
import { quietConfig } from "../simulator/helpers.js";
import { last, longEvalConfig, priorsOf, runPrefixForecast } from "./helpers.js";

const forecasterDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "forecaster");

describe("forecaster", () => {
  it("does not import sibling feature modules or the simulator", () => {
    for (const name of readdirSync(forecasterDir)) {
      if (!name.endsWith(".ts")) continue;
      const text = readFileSync(join(forecasterDir, name), "utf8");
      assert.equal(/from ["']\.\.\/estimator/.test(text), false, name);
      assert.equal(/from ["']\.\.\/simulator/.test(text), false, name);
      assert.equal(/from ["']\.\.\/baselines/.test(text), false, name);
      assert.equal(/from ["']\.\.\/evaluation/.test(text), false, name);
      assert.equal(/groundTruth/.test(text), false, name);
      assert.equal(/simulatePerson/.test(text), false, name);
    }
  });

  it("refuses parameterSelection for metrics", () => {
    assert.throws(() => assertForecastNotParameterSelection("parameterSelection"), /leakage/);
  });

  it("matches Phase 4 one-step process mean when intake is known", () => {
    const x = [24, 52, 0.4, 0.5, 10, 0];
    const ekfU = {
      intakeKcal: 1700,
      intakeQuality: "enough" as const,
      carbGrams: null,
      sodiumMg: 2300,
      tdeePriorKcal: 2200,
      activityFactor: 1.55,
      heightCm: 165,
      ageYears: 35,
      sex: "female" as const,
    };
    const fcU = {
      intakeKcal: 1700,
      carbGrams: null,
      sodiumMg: 2300,
      tdeePriorKcal: 2200,
      activityFactor: 1.55,
      heightCm: 165,
      ageYears: 35,
      sex: "female" as const,
    };
    const a = ekfProcess(x, ekfU);
    const b = forecastProcess(x, fcU);
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i += 1) {
      assert.ok(Math.abs((a[i] ?? 0) - (b[i] ?? 0)) < 1e-9, `state ${i}`);
    }
  });

  it("shares filter Q diagonals with EKF_NOISE (open-loop extras are extra)", () => {
    assert.equal(FORECAST_NOISE.qFatKg, EKF_NOISE.qFatKg);
    assert.equal(FORECAST_NOISE.qLeanKg, EKF_NOISE.qLeanKg);
    assert.equal(FORECAST_NOISE.qGlycogenKg, EKF_NOISE.qGlycogenKg);
    assert.equal(FORECAST_NOISE.qWaterKg, EKF_NOISE.qWaterKg);
    assert.equal(FORECAST_NOISE.qOffsetKcal, EKF_NOISE.qOffsetKcal);
    assert.equal(FORECAST_NOISE.qBiasKg, EKF_NOISE.qBiasKg);
  });

  it("is deterministic and keeps scale vs tissue trajectories separate", () => {
    const series = simulatePerson(longEvalConfig("validation", 1, "normalLogging"));
    const a = runPrefixForecast(series);
    const b = runPrefixForecast(series);
    assert.deepEqual(a.forecast, b.forecast);
    assert.equal(a.forecast.tissue.length, a.forecast.horizonDays);
    assert.equal(a.forecast.scale.length, a.forecast.horizonDays);
    const t0 = a.forecast.tissue[0];
    const s0 = a.forecast.scale[0];
    assert.ok(t0 && s0);
    assert.ok(s0.mean > t0.mean, "scale includes glycogen/water/GI on top of tissue");
    assert.equal(t0.date, s0.date);
    assert.ok(t0.lo80 !== null && t0.hi80 !== null && t0.lo95 !== null && t0.hi95 !== null && t0.lo50 !== null);
    assert.ok(t0.lo80 < t0.mean && t0.mean < t0.hi80);
    assert.ok(t0.lo95 <= t0.lo80 && t0.hi95 >= t0.hi80);
    assert.ok(t0.lo50 >= t0.lo80);
  });

  it("describes a scenario and caps the 104-week horizon", () => {
    const d = describeScenario({
      horizonDays: 900,
      dailyIntakeKcal: 1700,
      goalKg: 72,
    });
    assert.equal(d.horizonDays, 728);
    assert.equal(d.truncatedToMaxPath, true);
    assert.equal(d.meanIntakeKcal, 1700);
    assert.equal(d.goalKg, 72);
  });

  it("forecasts from the last EKF morning, one civil day later", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("development", 4),
        days: 21,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        goalKg: 72,
      }),
    );
    const result = estimate(series.observations, priorsOf(series));
    const posterior = posteriorFromEstimate(result, priorsOf(series));
    const fc = forecast(posterior, { horizonDays: 10, dailyIntakeKcal: 1700, goalKg: 72 });
    assert.equal(posterior.date, last(result.days).date);
    assert.equal(fc.originDate, posterior.date);
    assert.ok(fc.tissue[0] !== undefined && fc.tissue[0].date > posterior.date);
    assert.equal(FORECAST_STATE_DIM, 6);
  });

  it("omits hitting times when goalKg is missing", () => {
    const series = simulatePerson(longEvalConfig("development", 1, "normalLogging"));
    const observations = series.observations.slice(0, 56);
    const result = estimate(observations, priorsOf(series));
    const fc = forecast(posteriorFromEstimate(result, priorsOf(series)), {
      horizonDays: 14,
      dailyIntakeKcal: 1700,
    });
    assert.equal(fc.hitting, null);
    assert.equal(fc.flags.goalOmitted, true);
  });
});
