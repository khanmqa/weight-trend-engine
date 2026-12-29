import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  baselineEvalConfig,
  diagnoseLoggedIntakeIdentifiability,
  firstLast,
  linearRegression,
  movingAverage,
  naiveEnergy,
  priorsFromResolved,
  scoreSeries,
  simulatePerson,
} from "../../src/index.js";

describe("insufficient information (under-report / identifiability)", () => {
  it("flags naive 7700 inversion as insufficient when intake is under-reported", () => {
    const series = simulatePerson(
      baselineEvalConfig("heldOutEvaluation", 3, "systematicUnderReporting"),
    );
    const fixture = diagnoseLoggedIntakeIdentifiability(series);
    assert.equal(fixture.status, "insufficient");
    assert.ok(fixture.naiveAbsErrorKcal !== null && fixture.naiveAbsErrorKcal > 150);

    const fit = naiveEnergy({
      observations: series.observations,
      priors: priorsFromResolved(series.resolved),
    });
    assert.equal(fit.identifiability, "insufficient");
    assert.match(fit.reason, /under-reporting|false precision|disagree/i);

    const score = scoreSeries(series, naiveEnergy);
    assert.equal(score.identifiability, "insufficient");
    assert.ok(score.impliedMaintenanceKcal !== null);
    assert.notEqual(score.impliedMaintenanceKcal, score.trueMaintenanceKcal);
    assert.ok(score.maintenanceAbsErrorKcal !== null && score.maintenanceAbsErrorKcal > 150);
  });

  it("does not claim a precise TDEE from scale-only baselines", () => {
    const series = simulatePerson(baselineEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const priors = priorsFromResolved(series.resolved);
    const req = { observations: series.observations, priors };
    for (const predictor of [movingAverage, linearRegression, firstLast]) {
      const fit = predictor(req);
      assert.equal(fit.identifiability, "insufficient");
      assert.equal(fit.impliedMaintenanceKcal, null);
    }
  });

  it("can mark honest logs identifiable for the energy baseline", () => {
    const series = simulatePerson(baselineEvalConfig("validation", 1, "normalLogging"));
    const fixture = diagnoseLoggedIntakeIdentifiability(series);
    assert.equal(fixture.status, "identifiable");
    const fit = naiveEnergy({
      observations: series.observations,
      priors: priorsFromResolved(series.resolved),
    });
    assert.equal(fit.identifiability, "identifiable");
  });

  it("honest-log TDEE error is smaller than under-report TDEE error", () => {
    const honest = scoreSeries(
      simulatePerson(baselineEvalConfig("heldOutEvaluation", 4, "normalLogging")),
      naiveEnergy,
    );
    const biased = scoreSeries(
      simulatePerson(baselineEvalConfig("heldOutEvaluation", 4, "systematicUnderReporting")),
      naiveEnergy,
    );
    assert.ok(honest.maintenanceAbsErrorKcal !== null);
    assert.ok(biased.maintenanceAbsErrorKcal !== null);
    assert.ok(biased.maintenanceAbsErrorKcal > honest.maintenanceAbsErrorKcal);
  });
});
