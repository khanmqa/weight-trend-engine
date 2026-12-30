/**
 * Central Phase 6 entry: `evaluate()`.
 * Simulates four protocol scenarios, scores EKF + forecast vs Phase 3
 * baselines, same origin and same true tissue crossing.
 */
import type { SeedNamespace } from "../constants.js";
import { simulatePerson } from "../simulator/index.js";
import { coverageByLevel, dateCoverageByLevel } from "./metrics.js";
import {
  EVALUATION_HORIZON_DAYS,
  EVALUATION_METRIC_LOCAL_SEEDS,
  EVALUATION_METRIC_NAMESPACES,
  EVALUATION_METRIC_SCENARIOS,
  EVALUATION_PREFIX_DAYS,
  assertNotParameterSelection,
  evaluationConfig,
  type EvaluationMetricNamespace,
  type EvaluationMetricScenarioName,
} from "./protocol.js";
import { originDateOf, scoreBaselinesSeed, scoreEngineSeed, type SeedBaselineScore, type SeedEngineScore } from "./score.js";
import type {
  BaselineScenarioScore,
  EngineForecastScore,
  EnginePrefixScore,
  EvaluateRequest,
  EvaluationProtocol,
  EvaluationReport,
  IdentifiabilityScore,
  PointErrorScore,
  ScenarioEvaluation,
} from "./types.js";

const ASSUMPTIONS = [
  "Truth is simulator groundTruth, never estimator internals or inverted noisy scale.",
  "parameterSelection seeds are rejected; metrics use development / validation / heldOutEvaluation only.",
  "Daily tissue 50/80/95 coverage and goal-date 50/80/95 coverage are separate metrics.",
  "Truncated date intervals (a null bound) are censored/inconclusive, not coverage successes.",
  "TDEE error uses claimed maintenance only; insufficient runs contribute no TDEE error.",
  "Hitting quantity is tissue (FM+FFM). Baselines that predict a date (linear path, first–last, naive 7700) are scored from the same forecast origin against the same true tissue crossing. OLS and 7-day MA do not predict a date.",
  "Baseline scale RMSE is vs true scale. Baseline tissue RMSE/bias are reported only when that baseline has a defensible tissue estimate. Phase 3 predictors emit estimatedScaleKg only; they are not tissue estimators.",
  "7700 kcal/kg and the linear path are Phase 3 baselines, not process physics.",
  "Empty intake is missing data, never 0 kcal.",
] as const;

function meanOf(values: readonly (number | null)[]): number | null {
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length === 0) return null;
  let sum = 0;
  for (const x of xs) sum += x;
  return sum / xs.length;
}

function asMetricNamespace(namespace: SeedNamespace): EvaluationMetricNamespace {
  assertNotParameterSelection(namespace);
  if (!(EVALUATION_METRIC_NAMESPACES as readonly string[]).includes(namespace)) {
    throw new Error(`evaluation.evaluate: unsupported namespace ${namespace}`);
  }
  return namespace as EvaluationMetricNamespace;
}

function pointErrors(
  tissueRmse: readonly (number | null)[],
  scaleRmse: readonly (number | null)[],
  tissueBias: readonly (number | null)[],
  scaleBias: readonly (number | null)[],
  nTissue: readonly number[],
  nScale: readonly number[],
): PointErrorScore {
  return {
    tissueRmseKg: meanOf(tissueRmse),
    scaleRmseKg: meanOf(scaleRmse),
    tissueBiasKg: meanOf(tissueBias),
    scaleBiasKg: meanOf(scaleBias),
    nTissuePairs: nTissue.reduce((a, b) => a + b, 0),
    nScalePairs: nScale.reduce((a, b) => a + b, 0),
  };
}

function identScore(flags: readonly boolean[]): IdentifiabilityScore {
  let identifiableCount = 0;
  for (const ok of flags) if (ok) identifiableCount += 1;
  return {
    identifiableCount,
    insufficientCount: flags.length - identifiableCount,
    n: flags.length,
  };
}

function aggregateEngine(seeds: readonly SeedEngineScore[]): {
  prefix: EnginePrefixScore;
  forecast: EngineForecastScore;
  identifiability: IdentifiabilityScore;
} {
  const prefixBands = seeds.flatMap((s) => s.prefixTissueBands);
  const prefixObs = seeds.flatMap((s) => s.prefixTissueObs);
  const forecastBands = seeds.flatMap((s) => s.forecastTissueBands);
  const forecastObs = seeds.flatMap((s) => s.forecastTissueObs);
  const trueHits = seeds.map((s) => s.trueHitDays);
  return {
    prefix: {
      ...pointErrors(
        seeds.map((s) => s.prefixTissueRmseKg),
        seeds.map((s) => s.prefixScaleRmseKg),
        seeds.map((s) => s.prefixTissueBiasKg),
        seeds.map((s) => s.prefixScaleBiasKg),
        seeds.map((s) => s.nPrefixTissue),
        seeds.map((s) => s.nPrefixScale),
      ),
      tdeeAbsErrorKcal: meanOf(seeds.map((s) => s.tdeeAbsErrorKcal)),
      nTdee: seeds.filter((s) => s.tdeeAbsErrorKcal !== null).length,
      tissueCoverage: coverageByLevel(prefixBands, prefixObs),
    },
    forecast: {
      ...pointErrors(
        seeds.map((s) => s.forecastTissueRmseKg),
        seeds.map((s) => s.forecastScaleRmseKg),
        seeds.map((s) => s.forecastTissueBiasKg),
        seeds.map((s) => s.forecastScaleBiasKg),
        seeds.map((s) => s.nForecastTissue),
        seeds.map((s) => s.nForecastScale),
      ),
      hitAbsErrorDays: meanOf(seeds.map((s) => s.hitAbsErrorDays)),
      nHit: seeds.filter((s) => s.hitAbsErrorDays !== null).length,
      tissueCoverage: coverageByLevel(forecastBands, forecastObs),
      dateCoverage: dateCoverageByLevel(
        seeds.map((s) => s.dateMarkov50),
        seeds.map((s) => s.dateMarkov80),
        seeds.map((s) => s.dateMarkov95),
        trueHits,
      ),
      dateCoverageOccupancy: dateCoverageByLevel(
        seeds.map((s) => s.dateOccupancy50),
        seeds.map((s) => s.dateOccupancy80),
        seeds.map((s) => s.dateOccupancy95),
        trueHits,
      ),
    },
    identifiability: identScore(seeds.map((s) => s.identifiable)),
  };
}

function aggregateBaseline(name: string, seeds: readonly SeedBaselineScore[]): BaselineScenarioScore {
  const lastStatus = seeds.length === 0 ? null : seeds.every((s) => s.identifiable)
    ? "identifiable"
    : seeds.every((s) => !s.identifiable)
      ? "insufficient"
      : null;
  const hasTissueEstimate = seeds.length > 0 && seeds.every((s) => s.hasTissueEstimate);
  const predictsGoalDate = seeds.length > 0 && seeds.every((s) => s.predictsGoalDate);
  const scale = pointErrors(
    seeds.map((s) => s.tissueRmseKg),
    seeds.map((s) => s.scaleRmseKg),
    seeds.map((s) => s.tissueBiasKg),
    seeds.map((s) => s.scaleBiasKg),
    seeds.map((s) => s.nTissue),
    seeds.map((s) => s.nScale),
  );
  return {
    name,
    scaleRmseKg: scale.scaleRmseKg,
    scaleBiasKg: scale.scaleBiasKg,
    nScalePairs: scale.nScalePairs,
    tissueRmseKg: hasTissueEstimate ? scale.tissueRmseKg : null,
    tissueBiasKg: hasTissueEstimate ? scale.tissueBiasKg : null,
    nTissuePairs: hasTissueEstimate ? scale.nTissuePairs : 0,
    hasTissueEstimate,
    predictsGoalDate,
    tdeeAbsErrorKcal: meanOf(seeds.map((s) => s.tdeeAbsErrorKcal)),
    nTdee: seeds.filter((s) => s.tdeeAbsErrorKcal !== null).length,
    hitAbsErrorDays: predictsGoalDate ? meanOf(seeds.map((s) => s.hitAbsErrorDays)) : null,
    nHit: predictsGoalDate ? seeds.filter((s) => s.hitAbsErrorDays !== null).length : 0,
    identifiability: identScore(seeds.map((s) => s.identifiable)),
    identifiabilityStatus: lastStatus,
  };
}

const DEFAULT_SCENARIOS = Object.keys(EVALUATION_METRIC_SCENARIOS) as EvaluationMetricScenarioName[];

/**
 * Run the Phase 6 evaluation protocol.
 * Default: held-out namespace, all four scenarios, local seeds 1–21.
 */
export function evaluate(request: EvaluateRequest = {}): EvaluationReport {
  const namespace = asMetricNamespace(request.namespace ?? "heldOutEvaluation");
  const scenarios = request.scenarios ? [...request.scenarios] : [...DEFAULT_SCENARIOS];
  const localSeeds = request.localSeeds ? [...request.localSeeds] : [...EVALUATION_METRIC_LOCAL_SEEDS];
  const prefixDays = request.prefixDays ?? EVALUATION_PREFIX_DAYS;
  const horizonDays = request.horizonDays ?? EVALUATION_HORIZON_DAYS;
  if (scenarios.length === 0) throw new Error("evaluation.evaluate: scenarios must not be empty");
  if (localSeeds.length === 0) throw new Error("evaluation.evaluate: localSeeds must not be empty");
  if (prefixDays < 2) throw new Error("evaluation.evaluate: prefixDays must be ≥ 2");
  if (horizonDays < 1) throw new Error("evaluation.evaluate: horizonDays must be ≥ 1");

  const protocol: EvaluationProtocol = {
    phase: 6,
    namespace,
    scenarios,
    localSeeds,
    nSeeds: localSeeds.length,
    prefixDays,
    horizonDays,
    excluded: ["parameterSelection"],
    hittingQuantity: "tissue",
    sameOrigin: true,
    trueCrossing: "tissue",
    dateTruncation: "censored",
    baselineTissue: "onlyWhenEstimated",
    assumptions: ASSUMPTIONS,
  };

  const out = {} as Record<EvaluationMetricScenarioName, ScenarioEvaluation>;
  for (const scenario of scenarios) {
    const engineSeeds: SeedEngineScore[] = [];
    const baselineSeeds: Record<string, SeedBaselineScore[]> = {
      naiveEnergy: [],
      movingAverage: [],
      linearRegression: [],
      firstLast: [],
      linearPath: [],
    };
    for (const local of localSeeds) {
      const series = simulatePerson(evaluationConfig(namespace, local, scenario, prefixDays + horizonDays));
      const engine = scoreEngineSeed(series, prefixDays, horizonDays);
      engineSeeds.push(engine);
      const originDate = originDateOf(series, prefixDays);
      const baselines = scoreBaselinesSeed(series, prefixDays, originDate);
      for (const name of Object.keys(baselineSeeds)) {
        const scored = baselines[name];
        if (scored) baselineSeeds[name]?.push(scored);
      }
    }
    const engine = aggregateEngine(engineSeeds);
    out[scenario] = {
      scenario,
      nSeeds: localSeeds.length,
      engine,
      baselines: {
        naiveEnergy: aggregateBaseline("naiveEnergy", baselineSeeds.naiveEnergy ?? []),
        movingAverage: aggregateBaseline("movingAverage", baselineSeeds.movingAverage ?? []),
        linearRegression: aggregateBaseline("linearRegression", baselineSeeds.linearRegression ?? []),
        firstLast: aggregateBaseline("firstLast", baselineSeeds.firstLast ?? []),
        linearPath: aggregateBaseline("linearPath", baselineSeeds.linearPath ?? []),
      },
    };
  }

  return { protocol, scenarios: out };
}
