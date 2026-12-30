import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EVALUATION_METRIC_LOCAL_SEEDS,
  EVALUATION_METRIC_SCENARIOS,
  evaluate,
} from "../../src/index.js";

const scenarios = Object.keys(EVALUATION_METRIC_SCENARIOS) as (keyof typeof EVALUATION_METRIC_SCENARIOS)[];

describe("evaluation.evaluate held-out (n = 21)", () => {
  it("reports per-scenario n, tissue coverage, and censored date coverage", () => {
    const report = evaluate({ namespace: "heldOutEvaluation" });
    assert.equal(report.protocol.nSeeds, EVALUATION_METRIC_LOCAL_SEEDS.length);
    assert.equal(report.protocol.nSeeds, 21);
    assert.equal(Object.keys(report.scenarios).length, 4);

    for (const name of scenarios) {
      const cell = report.scenarios[name];
      assert.ok(cell);
      assert.equal(cell.nSeeds, 21);
      assert.equal(cell.engine.identifiability.n, 21);
      assert.ok(cell.engine.forecast.nTissuePairs >= 21 * 100, `${name} tissue pairs`);
      const tissue = cell.engine.forecast.tissueCoverage;
      assert.ok(tissue.coverage50 !== null, `${name} tissue 50`);
      assert.ok(tissue.coverage80 !== null, `${name} tissue 80`);
      assert.ok(tissue.coverage95 !== null, `${name} tissue 95`);
      assert.ok(tissue.meanWidth80 !== null && tissue.meanWidth80 > 0, `${name} tissue width`);
      const dates = cell.engine.forecast.dateCoverage;
      const dateN =
        dates.level80.nFinite + dates.level80.nCensored + dates.level80.nInconclusive;
      assert.ok(dateN > 0, `${name} date n`);
      assert.notEqual(tissue.n, dates.nObserved);
    }

    const normal = report.scenarios.normalLogging;
    assert.ok(normal);
    assert.ok(
      normal.engine.forecast.tissueCoverage.coverage80 !== null &&
        normal.engine.forecast.tissueCoverage.coverage80 >= 0.8,
    );
    assert.equal(normal.engine.identifiability.identifiableCount, 21);
    assert.equal(normal.engine.forecast.dateCoverage.level50.nFinite, 21);
    assert.equal(normal.engine.forecast.dateCoverage.level80.nCensored, 21);
    assert.equal(normal.engine.forecast.dateCoverage.level80.coverage, null);
    assert.equal(normal.engine.forecast.dateCoverage.level95.coverage, null);

    const under = report.scenarios.systematicUnderReporting;
    assert.ok(under);
    assert.equal(under.engine.identifiability.identifiableCount, 0);
    assert.equal(under.engine.forecast.nHit, 0);
    assert.equal(under.engine.prefix.nTdee, 0);
    assert.equal(under.baselines.naiveEnergy.identifiability.identifiableCount, 0);
    assert.equal(under.baselines.naiveEnergy.tdeeAbsErrorKcal, null);
    assert.equal(under.baselines.naiveEnergy.nTdee, 0);

    const pathHit = normal.baselines.linearPath.hitAbsErrorDays;
    const flHit = normal.baselines.firstLast.hitAbsErrorDays;
    const ekfHit = normal.engine.forecast.hitAbsErrorDays;
    assert.ok(ekfHit !== null && pathHit !== null && flHit !== null);
    assert.ok(ekfHit < pathHit, `EKF hit ${ekfHit} vs path ${pathHit}`);
    assert.ok(ekfHit < flHit, `EKF hit ${ekfHit} vs first-last ${flHit}`);

    assert.equal(normal.baselines.linearPath.predictsGoalDate, true);
    assert.equal(normal.baselines.firstLast.predictsGoalDate, true);
    assert.equal(normal.baselines.naiveEnergy.predictsGoalDate, true);
    assert.equal(normal.baselines.movingAverage.predictsGoalDate, false);
    assert.equal(normal.baselines.linearRegression.predictsGoalDate, false);
    assert.equal(normal.baselines.movingAverage.hitAbsErrorDays, null);
    assert.equal(normal.baselines.linearRegression.hitAbsErrorDays, null);
    assert.equal(normal.baselines.movingAverage.nHit, 0);
    assert.equal(normal.baselines.linearRegression.nHit, 0);

    for (const cell of Object.values(report.scenarios)) {
      for (const score of Object.values(cell.baselines)) {
        assert.equal(score.hasTissueEstimate, false, `${cell.scenario} ${score.name} tissue estimate`);
        assert.equal(score.tissueRmseKg, null, `${cell.scenario} ${score.name} tissue RMSE`);
        assert.equal(score.tissueBiasKg, null, `${cell.scenario} ${score.name} tissue bias`);
        assert.equal(score.nTissuePairs, 0, `${cell.scenario} ${score.name} nTissue`);
        assert.ok(score.scaleRmseKg !== null, `${cell.scenario} ${score.name} scale RMSE`);
        assert.ok(score.nScalePairs > 0, `${cell.scenario} ${score.name} nScale`);
      }
    }
  });
});
