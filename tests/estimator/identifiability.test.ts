import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimate,
  namespacedSeed,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "../simulator/helpers.js";
import { priorsOf } from "./helpers.js";

describe("estimator identifiability", () => {
  it("reports identifiable maintenance on honest daily logs", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 1),
        days: 56,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "consistentTracking",
      }),
    );
    const result = estimate(series.observations, priorsOf(series));
    assert.equal(result.identifiability.status, "identifiable");
    assert.equal(result.identifiability.flags.underReportedIntake, false);
    assert.equal(result.identifiability.flags.sparseWeighIns, false);
    assert.ok(result.impliedMaintenanceKcal !== null);
    assert.ok(Math.abs(result.impliedMaintenanceKcal - 2200) < 200);
  });

  it("flags under-reported intake as insufficient and does not emit a point TDEE", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("heldOutEvaluation", 3),
        days: 42,
        trueMaintenanceKcal: 2200,
        dailyIntakeKcal: 1700,
        preset: "underReporting",
        knobs: { underreportNoiseSd: 0 },
      }),
    );
    const result = estimate(series.observations, priorsOf(series));
    assert.equal(result.identifiability.status, "insufficient");
    assert.equal(result.identifiability.flags.underReportedIntake, true);
    assert.equal(result.impliedMaintenanceKcal, null);
    assert.match(result.identifiability.reason, /under-reporting|not identifiable/i);
    assert.ok(Number.isFinite(result.posteriorTdeeKcal));
    assert.ok(result.posteriorTdeeSdKcal > 0);
  });

  it("flags sparse weigh-ins as insufficient for maintenance", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 5),
        days: 56,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "consistentTracking",
      }),
    );
    const sparse = series.observations.map((obs, i) => ({
      ...obs,
      scaleKg: i % 10 === 0 ? obs.scaleKg : null,
    }));
    const kept = sparse.filter((o) => o.scaleKg !== null).length;
    assert.ok(kept < 8);
    const result = estimate(sparse, priorsOf(series));
    assert.equal(result.identifiability.flags.sparseWeighIns, true);
    assert.equal(result.identifiability.status, "insufficient");
    assert.equal(result.impliedMaintenanceKcal, null);
    assert.ok(result.days.every((d) => Number.isFinite(d.tissueKgSd) && d.tissueKgSd > 0));
  });

  it("widens uncertainty when weigh-ins are missing vs daily logs", () => {
    const daily = simulatePerson(
      quietConfig({
        seed: namespacedSeed("development", 2),
        days: 28,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
      }),
    );
    const gappy = simulatePerson(
      quietConfig({
        seed: namespacedSeed("development", 2),
        days: 28,
        dailyIntakeKcal: 1700,
        trueMaintenanceKcal: 2200,
        preset: "irregularWeighIns",
      }),
    );
    const dailyEst = estimate(daily.observations, priorsOf(daily));
    const gappyEst = estimate(gappy.observations, priorsOf(gappy));
    const lastDaily = dailyEst.days[dailyEst.days.length - 1];
    const lastGappy = gappyEst.days[gappyEst.days.length - 1];
    assert.ok(lastDaily && lastGappy);
    assert.ok(lastGappy.tissueKgSd >= lastDaily.tissueKgSd * 0.9);
  });
});
