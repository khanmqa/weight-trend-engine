/**
 * Offline Phase 6 evaluation.evaluate vs Phase 3 baselines.
 * Held-out namespace, four scenarios, local seeds 1–21.
 * Never parameterSelection.
 * Run: npx tsx examples/evaluate-benchmark.ts
 */
import { evaluate } from "../src/index.js";
import type { DateCoverageLevel, EvaluationReport } from "../src/index.js";

function round(value: number | null, digits: number): number | null {
  if (value === null) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function roundDateLevel(level: DateCoverageLevel) {
  return {
    coverage: round(level.coverage, 3),
    nInside: level.nInside,
    nOutside: level.nOutside,
    nCensored: level.nCensored,
    nInconclusive: level.nInconclusive,
    nFinite: level.nFinite,
    meanWidthDays: round(level.meanWidthDays, 1),
  };
}

function roundReport(report: EvaluationReport) {
  const scenarios: Record<string, unknown> = {};
  for (const [name, cell] of Object.entries(report.scenarios)) {
    const fc = cell.engine.forecast;
    const px = cell.engine.prefix;
    scenarios[name] = {
      nSeeds: cell.nSeeds,
      identifiability: cell.engine.identifiability,
      prefix: {
        tissueRmseKg: round(px.tissueRmseKg, 4),
        scaleRmseKg: round(px.scaleRmseKg, 4),
        tissueBiasKg: round(px.tissueBiasKg, 4),
        tdeeAbsErrorKcal: round(px.tdeeAbsErrorKcal, 1),
        nTdee: px.nTdee,
        nTissuePairs: px.nTissuePairs,
        tissueCoverage50: round(px.tissueCoverage.coverage50, 3),
        tissueCoverage80: round(px.tissueCoverage.coverage80, 3),
        tissueCoverage95: round(px.tissueCoverage.coverage95, 3),
        tissueWidth50: round(px.tissueCoverage.meanWidth50, 3),
        tissueWidth80: round(px.tissueCoverage.meanWidth80, 3),
        tissueWidth95: round(px.tissueCoverage.meanWidth95, 3),
      },
      forecast: {
        tissueRmseKg: round(fc.tissueRmseKg, 4),
        scaleRmseKg: round(fc.scaleRmseKg, 4),
        tissueBiasKg: round(fc.tissueBiasKg, 4),
        nTissuePairs: fc.nTissuePairs,
        tissueCoverage50: round(fc.tissueCoverage.coverage50, 3),
        tissueCoverage80: round(fc.tissueCoverage.coverage80, 3),
        tissueCoverage95: round(fc.tissueCoverage.coverage95, 3),
        tissueWidth50: round(fc.tissueCoverage.meanWidth50, 3),
        tissueWidth80: round(fc.tissueCoverage.meanWidth80, 3),
        tissueWidth95: round(fc.tissueCoverage.meanWidth95, 3),
        hitAbsErrorDays: round(fc.hitAbsErrorDays, 1),
        nHit: fc.nHit,
        dateCoverage: {
          nObserved: fc.dateCoverage.nObserved,
          level50: roundDateLevel(fc.dateCoverage.level50),
          level80: roundDateLevel(fc.dateCoverage.level80),
          level95: roundDateLevel(fc.dateCoverage.level95),
        },
      },
      baselines: {
        linearPath: {
          predictsGoalDate: cell.baselines.linearPath.predictsGoalDate,
          hasTissueEstimate: cell.baselines.linearPath.hasTissueEstimate,
          hitAbsErrorDays: round(cell.baselines.linearPath.hitAbsErrorDays, 1),
          nHit: cell.baselines.linearPath.nHit,
          scaleRmseKg: round(cell.baselines.linearPath.scaleRmseKg, 4),
        },
        firstLast: {
          predictsGoalDate: cell.baselines.firstLast.predictsGoalDate,
          hasTissueEstimate: cell.baselines.firstLast.hasTissueEstimate,
          hitAbsErrorDays: round(cell.baselines.firstLast.hitAbsErrorDays, 1),
          nHit: cell.baselines.firstLast.nHit,
          scaleRmseKg: round(cell.baselines.firstLast.scaleRmseKg, 4),
        },
        naiveEnergy: {
          predictsGoalDate: cell.baselines.naiveEnergy.predictsGoalDate,
          hasTissueEstimate: cell.baselines.naiveEnergy.hasTissueEstimate,
          hitAbsErrorDays: round(cell.baselines.naiveEnergy.hitAbsErrorDays, 1),
          nHit: cell.baselines.naiveEnergy.nHit,
          tdeeAbsErrorKcal: round(cell.baselines.naiveEnergy.tdeeAbsErrorKcal, 1),
          nTdee: cell.baselines.naiveEnergy.nTdee,
          scaleRmseKg: round(cell.baselines.naiveEnergy.scaleRmseKg, 4),
          identifiableCount: cell.baselines.naiveEnergy.identifiability.identifiableCount,
        },
        linearRegression: {
          predictsGoalDate: cell.baselines.linearRegression.predictsGoalDate,
          hasTissueEstimate: cell.baselines.linearRegression.hasTissueEstimate,
          hitAbsErrorDays: round(cell.baselines.linearRegression.hitAbsErrorDays, 1),
          nHit: cell.baselines.linearRegression.nHit,
          scaleRmseKg: round(cell.baselines.linearRegression.scaleRmseKg, 4),
        },
        movingAverage: {
          predictsGoalDate: cell.baselines.movingAverage.predictsGoalDate,
          hasTissueEstimate: cell.baselines.movingAverage.hasTissueEstimate,
          hitAbsErrorDays: round(cell.baselines.movingAverage.hitAbsErrorDays, 1),
          nHit: cell.baselines.movingAverage.nHit,
          scaleRmseKg: round(cell.baselines.movingAverage.scaleRmseKg, 4),
        },
      },
    };
  }
  return { protocol: report.protocol, scenarios };
}

const report = evaluate({ namespace: "heldOutEvaluation" });
process.stdout.write(JSON.stringify(roundReport(report), null, 2) + "\n");
