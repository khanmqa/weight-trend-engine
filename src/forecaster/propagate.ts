import { addIsoDays, bmrMifflinStJeor } from "../math.js";
import { inspectCovariance } from "./covariance.js";
import { gaussianBands } from "./intervals.js";
import {
  addMat,
  dot,
  multiply,
  multiplyVec,
  quadForm,
  reshape,
  scaleMat,
  symmetrize,
  transpose,
  type Matrix,
} from "./linalg.js";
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
import { IX, STATE_DIM, type ForecastControl, type ForecastPosterior, type ForecastScenario, type TrajectoryPoint } from "./types.js";

function sd(variance: number): number {
  return Math.sqrt(Math.max(0, variance));
}

function tissueRow(): number[] {
  const h = [0, 0, 0, 0, 0, 0];
  h[IX.fm] = 1;
  h[IX.ffm] = 1;
  return h;
}

function point(date: string, mean: number, std: number | null): TrajectoryPoint {
  if (std === null) {
    return {
      date,
      mean,
      sd: null,
      lo50: null,
      hi50: null,
      lo80: null,
      hi80: null,
      lo95: null,
      hi95: null,
    };
  }
  return { date, mean, sd: std, ...gaussianBands(mean, std) };
}

function clampRho(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value > 0.999999) return 0.999999;
  if (value < -0.999999) return -0.999999;
  return value;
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
  originTissueSd: number | null;
  originScaleKg: number;
  originScaleSd: number | null;
  /** Corr(tissue_{k+1}, tissue_k); index 0 is origin→day 1. Empty when unusable. */
  tissueLag1Rho: number[];
  covarianceUnusable: boolean;
  covarianceReason: string | null;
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

  const inspection = inspectCovariance(posterior.covariance);
  const unusable = flags.illConditioned || !inspection.usable;
  const covarianceReason = flags.illConditioned
    ? "identifiability flag illConditioned"
    : inspection.reason;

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
  const hScale = observationRow();
  const hTissue = tissueRow();
  const originTissueSd = unusable ? null : sd(tissueVariance(P));
  const originScaleSd = unusable ? null : sd(quadForm(hScale, P));

  const tissue: TrajectoryPoint[] = [];
  const scale: TrajectoryPoint[] = [];
  const tissueLag1Rho: number[] = [];

  for (let k = 0; k < horizonDays; k += 1) {
    const u = controlForDay(
      posterior,
      scenario,
      intake[k] ?? 0,
      carbs ? (carbs[k] ?? null) : null,
      sodium ? (sodium[k] ?? null) : null,
    );
    const { xNext, F } = processJacobian(x, u);
    const prevTissueSd = k === 0 ? originTissueSd : (tissue[k - 1]?.sd ?? null);
    x = clampState(xNext);
    if (!unusable) {
      const covLag1 = dot(hTissue, multiplyVec(F, multiplyVec(P, hTissue)));
      const q = processNoiseQ(flags.insufficientMaintenance);
      P = symmetrize(addMat(multiply(multiply(F, P), transpose(F)), q));
      const nextSd = sd(tissueVariance(P));
      const denom = (prevTissueSd ?? 0) * nextSd;
      tissueLag1Rho.push(denom > 1e-18 ? clampRho(covLag1 / denom) : 0);
    }
    const date = addIsoDays(posterior.date, k + 1);
    if (unusable) {
      tissue.push(point(date, tissueMean(x), null));
      scale.push(point(date, observeScale(x), null));
    } else {
      tissue.push(point(date, tissueMean(x), sd(tissueVariance(P))));
      scale.push(point(date, observeScale(x), sd(quadForm(hScale, P))));
    }
  }

  return {
    tissue,
    scale,
    originTissueKg,
    originTissueSd,
    originScaleKg,
    originScaleSd,
    tissueLag1Rho,
    covarianceUnusable: unusable,
    covarianceReason,
    truncatedHorizon,
    horizonDays,
  };
}
