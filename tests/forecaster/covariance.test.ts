import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_COVARIANCE_LIMITS,
  FORECAST_STATE_DIM,
  estimate,
  forecast,
  inspectCovariance,
  posteriorFromEstimate,
  simulatePerson,
} from "../../src/index.js";
import { longEvalConfig, priorsOf } from "./helpers.js";

function identityCov(): number[] {
  const n = FORECAST_STATE_DIM;
  const p = Array.from({ length: n * n }, () => 0);
  for (let i = 0; i < n; i += 1) p[i * n + i] = 1;
  return p;
}

describe("covariance validation before propagate", () => {
  it("accepts a symmetric PSD well-conditioned matrix", () => {
    const report = inspectCovariance(identityCov());
    assert.equal(report.usable, true);
    assert.equal(report.symmetric, true);
    assert.equal(report.positiveSemidefinite, true);
    assert.ok(report.conditionNumber < FORECAST_COVARIANCE_LIMITS.maxConditionNumber);
  });

  it("rejects a non-symmetric matrix", () => {
    const p = identityCov();
    p[1] = 0.5;
    p[FORECAST_STATE_DIM] = -0.5;
    const report = inspectCovariance(p);
    assert.equal(report.usable, false);
    assert.equal(report.symmetric, false);
    assert.match(report.reason ?? "", /symmetric/);
  });

  it("rejects a non-PSD matrix", () => {
    const p = identityCov();
    p[0] = -1;
    const report = inspectCovariance(p);
    assert.equal(report.usable, false);
    assert.equal(report.positiveSemidefinite, false);
  });

  it("rejects an ill-conditioned matrix", () => {
    const p = identityCov();
    p[0] = 1e20;
    p[FORECAST_STATE_DIM + 1] = 1e-20;
    const report = inspectCovariance(p);
    assert.equal(report.usable, false);
  });

  it("does not emit Gaussian bands from an invalid posterior covariance", () => {
    const series = simulatePerson(longEvalConfig("development", 1, "normalLogging"));
    const result = estimate(series.observations.slice(0, 56), priorsOf(series));
    const posterior = posteriorFromEstimate(result, priorsOf(series));
    const broken = posterior.covariance.slice();
    broken[1] = 12;
    broken[FORECAST_STATE_DIM] = -12;
    const fc = forecast(
      { ...posterior, covariance: broken },
      { horizonDays: 21, dailyIntakeKcal: 1700, goalKg: 72 },
    );
    assert.equal(fc.flags.covarianceUnusable, true);
    assert.equal(fc.identifiable, false);
    assert.equal(fc.hitting?.pointDate ?? null, null);
    const t0 = fc.tissue[0];
    const s0 = fc.scale[0];
    assert.ok(t0 && s0);
    assert.equal(t0.sd, null);
    assert.equal(t0.lo80, null);
    assert.equal(t0.hi80, null);
    assert.equal(s0.sd, null);
    assert.ok(Number.isFinite(t0.mean));
    assert.ok(Number.isFinite(s0.mean));
    assert.match(fc.reason, /without interval bands/);
  });
});
