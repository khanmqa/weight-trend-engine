/**
 * Score one simulated series: prefix EKF + open-loop forecast vs Phase 3
 * baselines, same origin and same true tissue crossing.
 * Does not implement filter math. Calls public `estimate` / `forecast` /
 * baseline predictors only.
 */
import {
  firstLast,
  linearPath,
  linearPathWeeks,
  linearRegression,
  movingAverage,
  naiveEnergy,
  priorsFromResolved,
  type BaselineFit,
  type BaselinePredictor,
} from "../baselines/index.js";
import { estimate, type EstimatorResult } from "../estimator/index.js";
import { forecast, posteriorFromEstimate, type ForecastResult } from "../forecaster/index.js";
import { isoDaysBetween } from "../math.js";
import type { Observation, PersonPriors, SimulatedSeries } from "../types.js";
import {
  bias,
  gaussianBandsFromSd,
  pairedCount,
  rmse,
  type DateIntervalPair,
  type EqualTailedBands,
} from "./metrics.js";

export interface SeedEngineScore {
  prefixTissueRmseKg: number | null;
  prefixScaleRmseKg: number | null;
  prefixTissueBiasKg: number | null;
  prefixScaleBiasKg: number | null;
  nPrefixTissue: number;
  nPrefixScale: number;
  tdeeAbsErrorKcal: number | null;
  prefixTissueBands: EqualTailedBands[];
  prefixTissueObs: (number | null)[];
  forecastTissueRmseKg: number | null;
  forecastScaleRmseKg: number | null;
  forecastTissueBiasKg: number | null;
  forecastScaleBiasKg: number | null;
  nForecastTissue: number;
  nForecastScale: number;
  forecastTissueBands: EqualTailedBands[];
  forecastTissueObs: (number | null)[];
  hitAbsErrorDays: number | null;
  trueHitDays: number | null;
  dateMarkov50: DateIntervalPair;
  dateMarkov80: DateIntervalPair;
  dateMarkov95: DateIntervalPair;
  dateOccupancy50: DateIntervalPair;
  dateOccupancy80: DateIntervalPair;
  dateOccupancy95: DateIntervalPair;
  identifiable: boolean;
}

export interface SeedBaselineScore {
  name: string;
  tissueRmseKg: number | null;
  scaleRmseKg: number | null;
  tissueBiasKg: number | null;
  scaleBiasKg: number | null;
  nTissue: number;
  nScale: number;
  tdeeAbsErrorKcal: number | null;
  hitAbsErrorDays: number | null;
  identifiable: boolean;
  /** True only if the predictor emits FM+FFM, not a scale trajectory. */
  hasTissueEstimate: boolean;
  /** True if the predictor extrapolates a goal date (path, first–last, 7700). */
  predictsGoalDate: boolean;
}

/**
 * Phase 3 predictors emit `estimatedScaleKg` only. Scoring that series
 * against tissue truth would imply a tissue estimate that does not exist.
 */
const BASELINE_HAS_TISSUE_ESTIMATE: Record<string, boolean> = {
  naiveEnergy: false,
  movingAverage: false,
  linearRegression: false,
  firstLast: false,
  linearPath: false,
};

/** OLS and 7-day MA have no hitting-time rule. The others do. */
const BASELINE_PREDICTS_GOAL_DATE: Record<string, boolean> = {
  naiveEnergy: true,
  movingAverage: false,
  linearRegression: false,
  firstLast: true,
  linearPath: true,
};

function personOf(series: SimulatedSeries): PersonPriors {
  const r = series.resolved;
  return {
    sex: r.sex,
    ageYears: r.ageYears,
    heightCm: r.heightCm,
    startWeightKg: r.startWeightKg,
    bodyFatRatio: r.bodyFatRatio,
    activityFactor: r.activityFactor,
  };
}

function alignByDate(
  predicted: ReadonlyMap<string, number>,
  truth: ReadonlyMap<string, number>,
): { predicted: number[]; observed: number[] } {
  const predictedOut: number[] = [];
  const observedOut: number[] = [];
  for (const [date, t] of truth) {
    const p = predicted.get(date);
    if (p === undefined) continue;
    predictedOut.push(p);
    observedOut.push(t);
  }
  return { predicted: predictedOut, observed: observedOut };
}

function firstLoggedIntake(observations: readonly Observation[]): number {
  for (const obs of observations) {
    if (obs.intakeKcal !== null && obs.intakeQuality !== "empty") return obs.intakeKcal;
  }
  return 1700;
}

export function trueHitDays(
  series: SimulatedSeries,
  originDate: string,
  goalKg: number,
): number | null {
  const origin = series.groundTruth.find((d) => d.date === originDate);
  const originTissue = origin?.tissueMassKg;
  if (originTissue === undefined) return null;
  const lose = originTissue >= goalKg;
  if (lose ? originTissue <= goalKg : originTissue >= goalKg) return 0;
  const originIdx = series.groundTruth.findIndex((d) => d.date === originDate);
  if (originIdx < 0) return null;
  for (let i = originIdx + 1; i < series.groundTruth.length; i += 1) {
    const day = series.groundTruth[i];
    if (!day) continue;
    if (lose ? day.tissueMassKg <= goalKg : day.tissueMassKg >= goalKg) {
      return i - originIdx;
    }
  }
  return null;
}

function pathRemainingDays(series: SimulatedSeries, originDate: string, goalKg: number): number {
  const pathTotal =
    linearPathWeeks(series.resolved.startWeightKg, goalKg, series.resolved.goalRateKgPerWeek ?? 0.5) *
    7;
  return Math.max(0, pathTotal - isoDaysBetween(series.resolved.startDate, originDate));
}

function firstLastRemainingDays(
  fit: BaselineFit,
  prefix: readonly Observation[],
  goalKg: number,
): number | null {
  const lastScale = [...prefix].reverse().find((o) => o.scaleKg !== null)?.scaleKg ?? null;
  if (lastScale === null || fit.rateKgPerDay === null || Math.abs(fit.rateKgPerDay) < 1e-9) {
    return null;
  }
  return Math.max(0, (goalKg - lastScale) / fit.rateKgPerDay);
}

function naiveRemainingDays(fit: BaselineFit, goalKg: number): number | null {
  const last = [...fit.estimates].reverse().find((e) => e.estimatedScaleKg !== null);
  if (!last || last.estimatedScaleKg === null) return null;
  if (fit.rateKgPerDay === null || Math.abs(fit.rateKgPerDay) < 1e-9) return null;
  return Math.max(0, (goalKg - last.estimatedScaleKg) / fit.rateKgPerDay);
}

function emptyDatePair(): DateIntervalPair {
  return { loDays: null, hiDays: null };
}

function prefixBands(result: EstimatorResult, truthByDate: ReadonlyMap<string, number>): {
  bands: EqualTailedBands[];
  obs: (number | null)[];
} {
  const bands: EqualTailedBands[] = [];
  const obs: (number | null)[] = [];
  for (const day of result.days) {
    const t = truthByDate.get(day.date);
    if (t === undefined) continue;
    bands.push(gaussianBandsFromSd(day.tissueKg, day.tissueKgSd));
    obs.push(t);
  }
  return { bands, obs };
}

function forecastBands(
  fc: ForecastResult,
  suffix: SimulatedSeries["groundTruth"],
): { bands: EqualTailedBands[]; obs: (number | null)[]; predTissue: number[]; trueTissue: number[]; predScale: number[]; trueScale: number[] } {
  const bands: EqualTailedBands[] = [];
  const obs: (number | null)[] = [];
  const predTissue: number[] = [];
  const trueTissue: number[] = [];
  const predScale: number[] = [];
  const trueScale: number[] = [];
  const n = Math.min(fc.tissue.length, suffix.length, fc.scale.length);
  for (let i = 0; i < n; i += 1) {
    const p = fc.tissue[i];
    const s = fc.scale[i];
    const d = suffix[i];
    if (!p || !s || !d) continue;
    bands.push(p);
    obs.push(d.tissueMassKg);
    predTissue.push(p.mean);
    trueTissue.push(d.tissueMassKg);
    predScale.push(s.mean);
    trueScale.push(d.scaleWeightKg);
  }
  return { bands, obs, predTissue, trueTissue, predScale, trueScale };
}

export function scoreEngineSeed(
  series: SimulatedSeries,
  prefixDays: number,
  horizonDays: number,
): SeedEngineScore {
  const prefixObs = series.observations.slice(0, prefixDays);
  const prefixTruth = series.groundTruth.slice(0, prefixDays);
  const suffixTruth = series.groundTruth.slice(prefixDays, prefixDays + horizonDays);
  const person = personOf(series);
  const result = estimate(prefixObs, person);
  const tissueTruth = new Map(prefixTruth.map((d) => [d.date, d.tissueMassKg]));
  const scaleTruth = new Map(prefixTruth.map((d) => [d.date, d.scaleWeightKg]));
  const predTissue = new Map(result.days.map((d) => [d.date, d.tissueKg]));
  const predScale = new Map(result.days.map((d) => [d.date, d.scaleKg]));
  const tissuePair = alignByDate(predTissue, tissueTruth);
  const scalePair = alignByDate(predScale, scaleTruth);
  const tdeeAbsErrorKcal =
    result.impliedMaintenanceKcal === null
      ? null
      : Math.abs(result.impliedMaintenanceKcal - series.resolved.trueMaintenanceKcal);
  const { bands, obs } = prefixBands(result, tissueTruth);

  const posterior = posteriorFromEstimate(result, person);
  const goalKg = series.resolved.goalKg ?? 72;
  const fc = forecast(posterior, {
    horizonDays,
    dailyIntakeKcal: firstLoggedIntake(prefixObs),
    goalKg,
  });
  const forecasted = forecastBands(fc, suffixTruth);
  const trueHit = trueHitDays(series, fc.originDate, goalKg);
  const ekfHit = fc.hitting?.pointDays ?? null;
  const hitAbsErrorDays =
    trueHit === null || ekfHit === null ? null : Math.abs(ekfHit - trueHit);

  return {
    prefixTissueRmseKg: rmse(tissuePair.predicted, tissuePair.observed),
    prefixScaleRmseKg: rmse(scalePair.predicted, scalePair.observed),
    prefixTissueBiasKg: bias(tissuePair.predicted, tissuePair.observed),
    prefixScaleBiasKg: bias(scalePair.predicted, scalePair.observed),
    nPrefixTissue: pairedCount(tissuePair.predicted, tissuePair.observed),
    nPrefixScale: pairedCount(scalePair.predicted, scalePair.observed),
    tdeeAbsErrorKcal,
    prefixTissueBands: bands,
    prefixTissueObs: obs,
    forecastTissueRmseKg: rmse(forecasted.predTissue, forecasted.trueTissue),
    forecastScaleRmseKg: rmse(forecasted.predScale, forecasted.trueScale),
    forecastTissueBiasKg: bias(forecasted.predTissue, forecasted.trueTissue),
    forecastScaleBiasKg: bias(forecasted.predScale, forecasted.trueScale),
    nForecastTissue: pairedCount(forecasted.predTissue, forecasted.trueTissue),
    nForecastScale: pairedCount(forecasted.predScale, forecasted.trueScale),
    forecastTissueBands: forecasted.bands,
    forecastTissueObs: forecasted.obs,
    hitAbsErrorDays,
    trueHitDays: trueHit,
    dateMarkov50: fc.hitting?.interval50 ?? emptyDatePair(),
    dateMarkov80: fc.hitting?.interval80 ?? emptyDatePair(),
    dateMarkov95: fc.hitting?.interval95 ?? emptyDatePair(),
    dateOccupancy50: fc.hittingOccupancy?.interval50 ?? emptyDatePair(),
    dateOccupancy80: fc.hittingOccupancy?.interval80 ?? emptyDatePair(),
    dateOccupancy95: fc.hittingOccupancy?.interval95 ?? emptyDatePair(),
    identifiable: fc.identifiable,
  };
}

function scoreBaselineFit(
  fit: BaselineFit,
  series: SimulatedSeries,
  prefixDays: number,
  originDate: string,
  goalKg: number,
  hitDays: (fit: BaselineFit) => number | null,
): SeedBaselineScore {
  const prefixTruth = series.groundTruth.slice(0, prefixDays);
  const scaleTruth = new Map(prefixTruth.map((d) => [d.date, d.scaleWeightKg]));
  const predScale = new Map(
    fit.estimates
      .filter((e) => e.estimatedScaleKg !== null)
      .map((e) => [e.date, e.estimatedScaleKg as number]),
  );
  const scalePair = alignByDate(predScale, scaleTruth);
  const hasTissueEstimate = BASELINE_HAS_TISSUE_ESTIMATE[fit.name] === true;
  const predictsGoalDate = BASELINE_PREDICTS_GOAL_DATE[fit.name] === true;
  const identifiable = fit.identifiability === "identifiable";
  // Gate on identifiability, not impliedMaintenanceKcal. Naive 7700 can
  // still invert a number when insufficient; that is not a claimed TDEE.
  const tdeeAbsErrorKcal =
    !identifiable || fit.impliedMaintenanceKcal === null
      ? null
      : Math.abs(fit.impliedMaintenanceKcal - series.resolved.trueMaintenanceKcal);
  const trueHit = trueHitDays(series, originDate, goalKg);
  const predHit = predictsGoalDate ? hitDays(fit) : null;
  return {
    name: fit.name,
    // Scale-only predictors are not tissue estimators. Do not pair
    // `estimatedScaleKg` with tissue truth.
    tissueRmseKg: null,
    scaleRmseKg: rmse(scalePair.predicted, scalePair.observed),
    tissueBiasKg: null,
    scaleBiasKg: bias(scalePair.predicted, scalePair.observed),
    nTissue: 0,
    nScale: pairedCount(scalePair.predicted, scalePair.observed),
    tdeeAbsErrorKcal,
    hitAbsErrorDays: trueHit === null || predHit === null ? null : Math.abs(predHit - trueHit),
    identifiable,
    hasTissueEstimate,
    predictsGoalDate,
  };
}

export function scoreBaselinesSeed(
  series: SimulatedSeries,
  prefixDays: number,
  originDate: string,
): Record<string, SeedBaselineScore> {
  const prefixObs = series.observations.slice(0, prefixDays);
  const priors = priorsFromResolved(series.resolved);
  const goalKg = series.resolved.goalKg ?? 72;
  const request = { observations: prefixObs, priors };
  const predictors: Record<string, BaselinePredictor> = {
    naiveEnergy,
    movingAverage,
    linearRegression,
    firstLast,
    linearPath,
  };
  const hitFor: Record<string, (fit: BaselineFit) => number | null> = {
    naiveEnergy: (fit) => naiveRemainingDays(fit, goalKg),
    movingAverage: () => null,
    linearRegression: () => null,
    firstLast: (fit) => firstLastRemainingDays(fit, prefixObs, goalKg),
    linearPath: () => pathRemainingDays(series, originDate, goalKg),
  };
  const out: Record<string, SeedBaselineScore> = {};
  for (const [name, predictor] of Object.entries(predictors)) {
    const fit = predictor(request);
    const hitDays = hitFor[name] ?? (() => null);
    out[name] = scoreBaselineFit(fit, series, prefixDays, originDate, goalKg, hitDays);
  }
  return out;
}

export function originDateOf(series: SimulatedSeries, prefixDays: number): string {
  const last = series.groundTruth[prefixDays - 1];
  if (!last) throw new Error("evaluation: prefix is empty");
  return last.date;
}
