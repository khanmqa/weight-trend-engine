import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimate, forecast, posteriorFromEstimate, simulatePerson } from "../../src/index.js";
import { longEvalConfig, priorsOf, runPrefixForecast } from "./helpers.js";

describe("insufficient-data flags", () => {
  it("withholds a point goal date on under-reported held-out logs", () => {
    const series = simulatePerson(
      longEvalConfig("heldOutEvaluation", 3, "systematicUnderReporting"),
    );
    const { forecast: fc } = runPrefixForecast(series);
    assert.equal(fc.identifiable, false);
    assert.equal(fc.flags.insufficientData, true);
    assert.equal(fc.flags.underReportedIntake, true);
    assert.ok(fc.hitting);
    assert.equal(fc.hitting.pointDays, null);
    assert.equal(fc.hitting.pointDate, null);
    assert.ok(fc.hitting.interval80.loDays !== null || fc.hitting.truncated);
    assert.ok(fc.tissue.length > 0);
    assert.ok(fc.scale.length > 0);
  });

  it("still returns separate scale and tissue bands when insufficient", () => {
    const series = simulatePerson(
      longEvalConfig("heldOutEvaluation", 1, "systematicUnderReporting"),
    );
    const { forecast: fc } = runPrefixForecast(series);
    const t = fc.tissue[20];
    const s = fc.scale[20];
    assert.ok(t && s);
    assert.ok(s.mean > t.mean);
    assert.ok(t.lo80 !== null && t.hi80 !== null);
    assert.ok(t.hi80 - t.lo80 > 0);
  });

  it("flags ill-conditioned covariance as unusable and skips a point date", () => {
    const series = simulatePerson(longEvalConfig("development", 1, "normalLogging"));
    const result = estimate(series.observations.slice(0, 56), priorsOf(series));
    const posterior = posteriorFromEstimate(result, priorsOf(series));
    const broken = {
      ...posterior,
      identifiability: {
        ...posterior.identifiability,
        status: "insufficient" as const,
        tissueTrendIdentifiable: false,
        flags: { ...posterior.identifiability.flags, illConditioned: true },
      },
    };
    const fc = forecast(broken, { horizonDays: 21, dailyIntakeKcal: 1700, goalKg: 72 });
    assert.equal(fc.flags.covarianceUnusable, true);
    assert.equal(fc.flags.illConditioned, true);
    assert.equal(fc.identifiable, false);
    assert.equal(fc.hitting?.pointDate ?? null, null);
    assert.equal(fc.tissue[0]?.sd ?? null, null);
    assert.equal(fc.tissue[0]?.lo80 ?? null, null);
  });
});
