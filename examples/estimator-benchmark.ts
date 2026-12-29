/**
 * Offline Phase 4 estimator vs Phase 3 baselines.
 * Development / validation / held-out only — never parameterSelection.
 * Run: npx tsx examples/estimator-benchmark.ts
 */
import {
  BASELINE_METRIC_DAYS,
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_METRIC_SCENARIOS,
  BASELINE_PREDICTORS,
  baselineEvalConfig,
  estimate,
  mae,
  rmse,
  scoreSeries,
  simulatePerson,
  type BaselineScore,
  type EstimatorResult,
} from "../src/index.js";

interface Cell {
  namespace: string;
  scenario: string;
  predictor: string;
  n: number;
  meanRmseScaleKg: number | null;
  meanMaeScaleKg: number | null;
  meanRmseTissueKg: number | null;
  meanMaeTissueKg: number | null;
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

function scoreEkf(series: ReturnType<typeof simulatePerson>, result: EstimatorResult) {
  const predScale = result.days.map((d) => d.scaleKg);
  const predTissue = result.days.map((d) => d.tissueKg);
  const trueScale = series.groundTruth.map((d) => d.scaleWeightKg);
  const trueTissue = series.groundTruth.map((d) => d.tissueMassKg);
  const maintErr =
    result.impliedMaintenanceKcal === null
      ? null
      : Math.abs(result.impliedMaintenanceKcal - series.resolved.trueMaintenanceKcal);
  return {
    rmseScaleKg: rmse(predScale, trueScale),
    maeScaleKg: mae(predScale, trueScale),
    rmseTissueKg: rmse(predTissue, trueTissue),
    maeTissueKg: mae(predTissue, trueTissue),
    maintenanceAbsErrorKcal: maintErr,
    identifiability: result.identifiability.status,
  };
}

const cells: Cell[] = [];
const scenarios = Object.keys(BASELINE_METRIC_SCENARIOS) as (keyof typeof BASELINE_METRIC_SCENARIOS)[];

for (const namespace of BASELINE_METRIC_NAMESPACES) {
  for (const scenario of scenarios) {
    const baselineScores: Record<string, BaselineScore[]> = {};
    const ekfScores: ReturnType<typeof scoreEkf>[] = [];
    for (const name of Object.keys(BASELINE_PREDICTORS)) baselineScores[name] = [];

    for (const local of BASELINE_METRIC_LOCAL_SEEDS) {
      const series = simulatePerson(baselineEvalConfig(namespace, local, scenario));
      for (const [predictorName, predictor] of Object.entries(BASELINE_PREDICTORS)) {
        baselineScores[predictorName]?.push(scoreSeries(series, predictor));
      }
      const result = estimate(series.observations, {
        sex: series.resolved.sex,
        ageYears: series.resolved.ageYears,
        heightCm: series.resolved.heightCm,
        startWeightKg: series.resolved.startWeightKg,
        bodyFatRatio: series.resolved.bodyFatRatio,
        activityFactor: series.resolved.activityFactor,
      });
      ekfScores.push(scoreEkf(series, result));
    }

    for (const [predictorName, scores] of Object.entries(baselineScores)) {
      cells.push({
        namespace,
        scenario,
        predictor: predictorName,
        n: scores.length,
        meanRmseScaleKg: meanOf(scores.map((s) => s.rmseScaleKg)),
        meanMaeScaleKg: meanOf(scores.map((s) => s.maeScaleKg)),
        meanRmseTissueKg: meanOf(scores.map((s) => s.rmseTissueKg)),
        meanMaeTissueKg: meanOf(scores.map((s) => s.maeTissueKg)),
        meanMaintenanceAbsErrorKcal: meanOf(scores.map((s) => s.maintenanceAbsErrorKcal)),
        insufficientCount: scores.filter((s) => s.identifiability === "insufficient").length,
        identifiableCount: scores.filter((s) => s.identifiability === "identifiable").length,
      });
    }
    cells.push({
      namespace,
      scenario,
      predictor: "ekf",
      n: ekfScores.length,
      meanRmseScaleKg: meanOf(ekfScores.map((s) => s.rmseScaleKg)),
      meanMaeScaleKg: meanOf(ekfScores.map((s) => s.maeScaleKg)),
      meanRmseTissueKg: meanOf(ekfScores.map((s) => s.rmseTissueKg)),
      meanMaeTissueKg: meanOf(ekfScores.map((s) => s.maeTissueKg)),
      meanMaintenanceAbsErrorKcal: meanOf(ekfScores.map((s) => s.maintenanceAbsErrorKcal)),
      insufficientCount: ekfScores.filter((s) => s.identifiability === "insufficient").length,
      identifiableCount: ekfScores.filter((s) => s.identifiability === "identifiable").length,
    });
  }
}

const report = cells.map((c) => ({
  ...c,
  meanRmseScaleKg: round(c.meanRmseScaleKg, 4),
  meanMaeScaleKg: round(c.meanMaeScaleKg, 4),
  meanRmseTissueKg: round(c.meanRmseTissueKg, 4),
  meanMaeTissueKg: round(c.meanMaeTissueKg, 4),
  meanMaintenanceAbsErrorKcal: round(c.meanMaintenanceAbsErrorKcal, 1),
}));

process.stdout.write(
  JSON.stringify(
    {
      protocol: {
        namespaces: BASELINE_METRIC_NAMESPACES,
        scenarios: scenarios,
        predictors: [...Object.keys(BASELINE_PREDICTORS), "ekf"],
        localSeeds: BASELINE_METRIC_LOCAL_SEEDS,
        days: BASELINE_METRIC_DAYS,
        excluded: ["parameterSelection"],
      },
      cells: report,
    },
    null,
    2,
  ) + "\n",
);
