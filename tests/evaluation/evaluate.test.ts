import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EVALUATION_HORIZON_DAYS,
  EVALUATION_METRIC_SCENARIOS,
  EVALUATION_PREFIX_DAYS,
  dateIntervalVerdict,
  evaluate,
  evaluationConfig,
  naiveEnergy,
  priorsFromResolved,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";

describe("evaluation.evaluate", () => {
  it("rejects parameterSelection seeds", () => {
    assert.throws(() => evaluate({ namespace: "parameterSelection", localSeeds: [1] }), /leakage/);
  });

  it("runs all four protocol scenarios on a single held-out seed", () => {
    const report = evaluate({
      namespace: "heldOutEvaluation",
      localSeeds: [1],
    });
    assert.equal(report.protocol.phase, 6);
    assert.equal(report.protocol.namespace, "heldOutEvaluation");
    assert.equal(report.protocol.dateTruncation, "censored");
    assert.equal(report.protocol.baselineTissue, "onlyWhenEstimated");
    assert.equal(report.protocol.hittingQuantity, "tissue");
    assert.equal(report.protocol.sameOrigin, true);
    assert.equal(report.protocol.trueCrossing, "tissue");
    assert.deepEqual([...report.protocol.excluded], ["parameterSelection"]);
    assert.equal(report.protocol.nSeeds, 1);
    assert.deepEqual(Object.keys(report.scenarios), Object.keys(EVALUATION_METRIC_SCENARIOS));
    for (const name of Object.keys(EVALUATION_METRIC_SCENARIOS)) {
      const cell = report.scenarios[name as keyof typeof report.scenarios];
      assert.ok(cell);
      assert.equal(cell.nSeeds, 1);
      assert.ok(cell.engine.forecast.nTissuePairs > 0);
      assert.ok(cell.engine.prefix.nTissuePairs > 0);
      assert.ok(cell.engine.forecast.tissueCoverage.coverage80 !== null);
      assert.ok(cell.engine.forecast.tissueCoverage.meanWidth80 !== null);
      assert.ok("level50" in cell.engine.forecast.dateCoverage);
      assert.ok("level80" in cell.engine.forecast.dateCoverage);
      assert.ok("level95" in cell.engine.forecast.dateCoverage);
      assert.ok(cell.baselines.linearPath.nScalePairs > 0);
      assert.ok(cell.baselines.firstLast.nScalePairs > 0);
      assert.ok(cell.baselines.naiveEnergy.nScalePairs > 0);
      assert.ok(cell.baselines.linearRegression.nScalePairs > 0);
      assert.ok(cell.baselines.movingAverage.nScalePairs > 0);
    }
    assert.equal(report.scenarios.systematicUnderReporting?.engine.identifiability.identifiableCount, 0);
    assert.equal(report.scenarios.normalLogging?.engine.identifiability.identifiableCount, 1);
  });

  it("is deterministic for the same request", () => {
    const request = {
      namespace: "heldOutEvaluation" as const,
      localSeeds: [2],
      scenarios: ["noisyScale" as const],
    };
    const a = evaluate(request);
    const b = evaluate(request);
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(seedNamespaceOf(0x3c04_0002), "heldOutEvaluation");
  });

  it("keeps daily tissue coverage distinct from date coverage", () => {
    const report = evaluate({
      namespace: "heldOutEvaluation",
      localSeeds: [1],
      scenarios: ["normalLogging"],
    });
    const cell = report.scenarios.normalLogging;
    assert.ok(cell);
    const tissue = cell.engine.forecast.tissueCoverage;
    const dates = cell.engine.forecast.dateCoverage;
    assert.ok(tissue.n > 50);
    assert.ok(dates.nObserved <= cell.nSeeds);
    assert.notEqual(tissue.n, dates.level80.nFinite + dates.level80.nCensored + dates.level80.nInconclusive);
  });

  it("does not report tissue RMSE for scale-only baselines, and labels which predict a date", () => {
    const report = evaluate({
      namespace: "heldOutEvaluation",
      localSeeds: [1],
      scenarios: ["normalLogging"],
    });
    const b = report.scenarios.normalLogging?.baselines;
    assert.ok(b);
    const names = ["naiveEnergy", "movingAverage", "linearRegression", "firstLast", "linearPath"] as const;
    for (const name of names) {
      const score = b[name];
      assert.equal(score.hasTissueEstimate, false, `${name} hasTissueEstimate`);
      assert.equal(score.tissueRmseKg, null, `${name} tissue RMSE`);
      assert.equal(score.tissueBiasKg, null, `${name} tissue bias`);
      assert.equal(score.nTissuePairs, 0, `${name} nTissue`);
      assert.ok(score.scaleRmseKg !== null, `${name} scale RMSE`);
      assert.ok(score.nScalePairs > 0, `${name} nScale`);
    }
    assert.equal(b.linearPath.predictsGoalDate, true);
    assert.equal(b.firstLast.predictsGoalDate, true);
    assert.equal(b.naiveEnergy.predictsGoalDate, true);
    assert.equal(b.movingAverage.predictsGoalDate, false);
    assert.equal(b.linearRegression.predictsGoalDate, false);
    assert.ok(b.linearPath.nHit > 0 && b.linearPath.hitAbsErrorDays !== null);
    assert.ok(b.firstLast.nHit > 0 && b.firstLast.hitAbsErrorDays !== null);
    assert.ok(b.naiveEnergy.nHit > 0 && b.naiveEnergy.hitAbsErrorDays !== null);
    assert.equal(b.movingAverage.nHit, 0);
    assert.equal(b.movingAverage.hitAbsErrorDays, null);
    assert.equal(b.linearRegression.nHit, 0);
    assert.equal(b.linearRegression.hitAbsErrorDays, null);
  });

  it("does not count TDEE error when the baseline is insufficient, even if impliedMaintenanceKcal is non-null", () => {
    const report = evaluate({
      namespace: "heldOutEvaluation",
      localSeeds: [1],
      scenarios: ["systematicUnderReporting"],
    });
    const naive = report.scenarios.systematicUnderReporting?.baselines.naiveEnergy;
    assert.ok(naive);
    assert.equal(naive.identifiability.identifiableCount, 0);
    assert.equal(naive.identifiability.insufficientCount, 1);
    assert.equal(naive.tdeeAbsErrorKcal, null);
    assert.equal(naive.nTdee, 0);

    const series = simulatePerson(
      evaluationConfig(
        "heldOutEvaluation",
        1,
        "systematicUnderReporting",
        EVALUATION_PREFIX_DAYS + EVALUATION_HORIZON_DAYS,
      ),
    );
    const fit = naiveEnergy({
      observations: series.observations.slice(0, EVALUATION_PREFIX_DAYS),
      priors: priorsFromResolved(series.resolved),
    });
    assert.equal(fit.identifiability, "insufficient");
    assert.ok(fit.impliedMaintenanceKcal !== null);
  });
});

describe("truncated date intervals", () => {
  it("does not count a truncated (open) interval as a coverage success", () => {
    assert.equal(dateIntervalVerdict(10, null, 40), "censored");
    assert.equal(dateIntervalVerdict(null, 90, 40), "censored");
    assert.equal(dateIntervalVerdict(null, null, 40), "inconclusive");
    assert.equal(dateIntervalVerdict(10, 80, null), "inconclusive");
    assert.equal(dateIntervalVerdict(10, 80, 40), "inside");
    assert.equal(dateIntervalVerdict(10, 80, 90), "outside");
  });
});
