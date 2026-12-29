import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  diagnoseLoggedIntakeIdentifiability,
  estimate,
  namespacedSeed,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "../simulator/helpers.js";

describe("maintenance identifiability fixtures", () => {
  it("reports insufficient info when intake is systematically under-reported", () => {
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

    assert.ok(!("trueIntakeKcal" in series.observations[0]!));
    assert.ok(!("trueMaintenanceKcal" in series.observations[0]!));
    assert.ok(series.groundTruth.every((d) => d.trueIntakeKcal === 1700));
    assert.ok(
      series.observations.every((o) => o.intakeKcal !== null && o.intakeKcal < 1700),
    );

    const report = diagnoseLoggedIntakeIdentifiability(series);
    assert.equal(report.status, "insufficient");
    assert.match(report.reason, /not identifiable/i);
    assert.equal(report.trueMaintenanceKcal, 2200);
    assert.ok(report.meanLoggedIntakeKcal !== null);
    assert.ok(report.meanLoggedIntakeKcal < report.meanTrueIntakeKcal);
    assert.ok(report.naiveImpliedMaintenanceKcal !== null);
    assert.ok(report.naiveAbsErrorKcal !== null && report.naiveAbsErrorKcal > 150);
    assert.notEqual(report.naiveImpliedMaintenanceKcal, report.trueMaintenanceKcal);

    const posterior = estimate(series.observations, {
      sex: "female",
      ageYears: 35,
      heightCm: 165,
      startWeightKg: 80,
    });
    assert.equal(posterior.identifiability.status, "insufficient");
    assert.equal(posterior.impliedMaintenanceKcal, null);
    assert.equal(posterior.identifiability.flags.underReportedIntake, true);
  });

  it("does not flag honest logs as insufficient", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 3),
        days: 21,
        trueMaintenanceKcal: 2200,
        dailyIntakeKcal: 1700,
        preset: "consistentTracking",
      }),
    );
    const report = diagnoseLoggedIntakeIdentifiability(series);
    assert.equal(report.status, "identifiable");
    assert.equal(report.meanLoggedIntakeKcal, report.meanTrueIntakeKcal);
  });
});
