import { addIsoDays, bmrMifflinStJeor } from "../math.js";
import { gaussianBands } from "./intervals.js";
import { addMat, multiply, quadForm, reshape, scaleMat, symmetrize, transpose, type Matrix } from "./linalg.js";
import { FORECAST_NOISE } from "./noise.js";
import {
  clampState,
  defaultActivityFactor,
  observationRow,
  observeScale,
  processJacobian,
  processNoiseQ,
  tissueMean,
  tissueVariance,
  vecFromState,
} from "./process.js";
import { FORECAST_MAX_DAYS } from "./protocol.js";
import { plannedCarbGrams, plannedIntakeKcal, plannedSodiumMg } from "./scenarios.js";
import { STATE_DIM, type ForecastControl, type ForecastPosterior, type ForecastScenario, type TrajectoryPoint } from "./types.js";

function sd(variance: number): number {
  return Math.sqrt(Math.max(0, variance));
}

function point(date: string, mean: number, std: number): TrajectoryPoint {
  return { date, mean, sd: std, ...gaussianBands(mean, std) };
}

function unusableSd(kind: "tissue" | "scale", step: number): number {
  const base = kind === "tissue" ? FORECAST_NOISE.unusableTissueSdKg : FORECAST_NOISE.unusableScaleSdKg;
  return base * Math.sqrt(1 + step / 7);
}

function covarianceUsable(values: readonly number[]): boolean {
  if (values.length !== STATE_DIM * STATE_DIM) return false;
  for (const v of values) {
    if (!Number.isFinite(v)) return false;
  }
  return true;
}

function growUnusable(step: number): { tissueSd: number; scaleSd: number } {
  return { tissueSd: unusableSd("tissue", step), scaleSd: unusableSd("scale", step) };
}

export function tdeePriorFromPerson(posterior: ForecastPosterior, activityFactor: number): number {
  const p = posterior.person;
  return bmrMifflinStJeor(p.startWeightKg, p.heightCm, p.ageYears, p.sex) * activityFactor;
}

export function controlForDay(
  posterior: ForecastPosterior,
  scenario: ForecastScenario,
  intakeKcal: number,
  carbGrams: number | null,
  sodiumMg: number | null,
): ForecastControl {
  const activityFactor = scenario.activityFactor ?? defaultActivityFactor(posterior.person.activityFactor);
  return {
    intakeKcal,
    carbGrams,
    sodiumMg,
    tdeePriorKcal: tdeePriorFromPerson(posterior, activityFactor),
    activityFactor,
    heightCm: posterior.person.heightCm,
    ageYears: posterior.person.ageYears,
    sex: posterior.person.sex,
  };
}

export interface PropagatedTrajectories {
  tissue: TrajectoryPoint[];
  scale: TrajectoryPoint[];
  originTissueKg: number;
  originTissueSd: number;
  originScaleKg: number;
  originScaleSd: number;
  covarianceUnusable: boolean;
  truncatedHorizon: boolean;
  horizonDays: number;
}

export function propagateTrajectories(
  posterior: ForecastPosterior,
  scenario: ForecastScenario,
  flags: { insufficientMaintenance: boolean; illConditioned: boolean },
): PropagatedTrajectories {
  const requested = Math.floor(scenario.horizonDays);
  const horizonDays = Math.min(requested, FORECAST_MAX_DAYS);
  const truncatedHorizon = requested > FORECAST_MAX_DAYS;
  const intake = plannedIntakeKcal(scenario, horizonDays);
  const carbs = plannedCarbGrams(scenario, horizonDays);
  const sodium = plannedSodiumMg(scenario, horizonDays);

  const unusable = flags.illConditioned || !covarianceUsable(posterior.covariance);
  let x = clampState(vecFromState(posterior.state));
  let P: Matrix = unusable
    ? reshape(
        Array.from({ length: STATE_DIM * STATE_DIM }, () => 0),
        STATE_DIM,
      )
    : reshape(posterior.covariance, STATE_DIM);

  if (!unusable && flags.insufficientMaintenance) {
    P = scaleMat(P, FORECAST_NOISE.insufficientCovarianceScale ** 2);
  }

  const originTissueKg = tissueMean(x);
  const originScaleKg = observeScale(x);
  const h = observationRow();
  const originTissueSd = unusable ? unusableSd("tissue", 0) : sd(tissueVariance(P));
  const originScaleSd = unusable ? unusableSd("scale", 0) : sd(quadForm(h, P));

  const tissue: TrajectoryPoint[] = [];
  const scale: TrajectoryPoint[] = [];

  for (let k = 0; k < horizonDays; k += 1) {
    const u = controlForDay(
      posterior,
      scenario,
      intake[k] ?? 0,
      carbs ? (carbs[k] ?? null) : null,
      sodium ? (sodium[k] ?? null) : null,
    );
    const { xNext, F } = processJacobian(x, u);
    x = clampState(xNext);
    if (!unusable) {
      const q = processNoiseQ(flags.insufficientMaintenance);
      P = symmetrize(addMat(multiply(multiply(F, P), transpose(F)), q));
    }
    const date = addIsoDays(posterior.date, k + 1);
    if (unusable) {
      const wide = growUnusable(k + 1);
      tissue.push(point(date, tissueMean(x), wide.tissueSd));
      scale.push(point(date, observeScale(x), wide.scaleSd));
    } else {
      tissue.push(point(date, tissueMean(x), sd(tissueVariance(P))));
      scale.push(point(date, observeScale(x), sd(quadForm(h, P))));
    }
  }

  return {
    tissue,
    scale,
    originTissueKg,
    originTissueSd,
    originScaleKg,
    originScaleSd,
    covarianceUnusable: unusable,
    truncatedHorizon,
    horizonDays,
  };
}
