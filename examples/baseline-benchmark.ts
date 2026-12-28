/**
 * Offline Phase 3 baseline metrics. Development / validation / held-out only.
 * Run: npx tsx examples/baseline-benchmark.ts
 */
import {
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_METRIC_SCENARIOS,
  BASELINE_PREDICTORS,
  baselineEvalConfig,
  scoreSeries,
  simulatePerson,
  type BaselineScore,
} from "../src/index.js";

interface Cell {
  namespace: string;
  scenario: string;
  predictor: string;
  n: number;
  meanRmseScaleKg: number | null;
  meanMaeScaleKg: number | null;
  meanRmseTissueKg: number | null;
  meanTissueDeltaErrorKg: number | null;
  meanMaintenanceAbsErrorKcal: number | null;
  insufficientCount: number;
  identifiableCount: number;
}

function meanOf(values: readonly (number | null)[]): number | null {
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function round(value: number | null, digits: number): number | null {
  if (value === null) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

const cells: Cell[] = [];

for (const namespace of BASELINE_METRIC_NAMESPACES) {
  for (const scenario of Object.keys(BASELINE_METRIC_SCENARIOS) as (keyof typeof BASELINE_METRIC_SCENARIOS)[]) {
    for (const [predictorName, predictor] of Object.entries(BASELINE_PREDICTORS)) {
      const scores: BaselineScore[] = [];
      for (const local of BASELINE_METRIC_LOCAL_SEEDS) {
        const series = simulatePerson(baselineEvalConfig(namespace, local, scenario));
        scores.push(scoreSeries(series, predictor));
      }
      cells.push({
        namespace,
        scenario,
        predictor: predictorName,
        n: scores.length,
        meanRmseScaleKg: meanOf(scores.map((s) => s.rmseScaleKg)),
        meanMaeScaleKg: meanOf(scores.map((s) => s.maeScaleKg)),
        meanRmseTissueKg: meanOf(scores.map((s) => s.rmseTissueKg)),
        meanTissueDeltaErrorKg: meanOf(scores.map((s) => s.tissueDeltaErrorKg)),
        meanMaintenanceAbsErrorKcal: meanOf(scores.map((s) => s.maintenanceAbsErrorKcal)),
        insufficientCount: scores.filter((s) => s.identifiability === "insufficient").length,
        identifiableCount: scores.filter((s) => s.identifiability === "identifiable").length,
      });
    }
  }
}

const report = cells.map((c) => ({
  ...c,
  meanRmseScaleKg: round(c.meanRmseScaleKg, 4),
  meanMaeScaleKg: round(c.meanMaeScaleKg, 4),
  meanRmseTissueKg: round(c.meanRmseTissueKg, 4),
  meanTissueDeltaErrorKg: round(c.meanTissueDeltaErrorKg, 4),
  meanMaintenanceAbsErrorKcal: round(c.meanMaintenanceAbsErrorKcal, 1),
}));

process.stdout.write(
  JSON.stringify(
    {
      protocol: {
        namespaces: BASELINE_METRIC_NAMESPACES,
        scenarios: Object.keys(BASELINE_METRIC_SCENARIOS),
        predictors: Object.keys(BASELINE_PREDICTORS),
        localSeeds: BASELINE_METRIC_LOCAL_SEEDS,
        days: 56,
        excluded: ["parameterSelection"],
      },
      cells: report,
    },
    null,
    2,
  ) + "\n",
);
