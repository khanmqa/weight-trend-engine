/**
 * State-space estimator over tissue vs scale compartments.
 *
 * Input is observations + person priors only. Simulator ground truth is never
 * an argument. Independent of `src/baselines/`.
 */
import { MAX_WEIGHT_KG, MIN_WEIGHT_KG } from "../constants.js";
import { addIsoDays, assertFinite, assertInRange, compareIso, isoDaysBetween } from "../math.js";
import type { Observation, PersonPriors } from "../types.js";
import { checkIdentifiability } from "./identifiability.js";
import { ekfPredict, ekfUpdate, rtsSmooth, type FilterStore } from "./kalman.js";
import { flatten, quadForm } from "./matrix.js";
import { EKF_NOISE } from "./noise.js";
import {
  initialState,
  observeScale,
  observationRow,
  priorCovariance,
  stateFromVec,
  tdeeFromState,
  tdeeGradient,
  tissueVariance,
} from "./process.js";
import type {
  EstimateConfig,
  EstimatorDay,
  EstimatorResult,
  EstimatorState,
  ProcessControl,
} from "./types.js";

export { checkIdentifiability } from "./identifiability.js";
export { ekfPredict, ekfUpdate, rtsSmooth } from "./kalman.js";
export { EKF_NOISE, IDENTIFIABILITY_THRESHOLDS } from "./noise.js";
export { IX, STATE_DIM } from "./types.js";
export type {
  EstimateConfig,
  EstimatorDay,
  EstimatorResult,
  EstimatorState,
  IdentifiabilityFlags,
  IdentifiabilityReport,
  ProcessControl,
  StateVector,
} from "./types.js";

function sortObservations(observations: readonly Observation[]): Observation[] {
  return [...observations].sort((a, b) => compareIso(a.date, b.date));
}

/** Fill missing civil days so the EKF steps one day at a time. */
export function fillDailyGaps(observations: readonly Observation[]): Observation[] {
  const sorted = sortObservations(observations);
  if (sorted.length === 0) return [];
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return [];
  const byDate = new Map<string, Observation>();
  for (const obs of sorted) {
    const prev = byDate.get(obs.date);
    if (prev) {
      throw new Error(`estimate: duplicate observation date ${obs.date}`);
    }
    byDate.set(obs.date, obs);
  }
  const out: Observation[] = [];
  const span = isoDaysBetween(first.date, last.date);
  for (let d = 0; d <= span; d += 1) {
    const date = addIsoDays(first.date, d);
    const existing = byDate.get(date);
    if (existing) {
      out.push(existing);
    } else {
      out.push({
        date,
        scaleKg: null,
        intakeKcal: null,
        intakeQuality: "empty",
        carbGrams: null,
        sodiumMg: null,
      });
    }
  }
  return out;
}

function firstLoggedIntake(observations: readonly Observation[]): number | null {
  for (const obs of observations) {
    if (obs.intakeKcal !== null && obs.intakeQuality !== "empty") return obs.intakeKcal;
  }
  return null;
}

function sd(variance: number): number {
  return Math.sqrt(Math.max(0, variance));
}

function dayFromState(
  date: string,
  x: readonly number[],
  P: ReturnType<typeof priorCovariance>,
  u: ProcessControl,
  updated: boolean,
): EstimatorDay {
  const state: EstimatorState = stateFromVec(x);
  const tissueKg = state.fatMassKg + state.leanMassKg;
  const scaleKg = observeScale(x);
  const tdeeKcal = tdeeFromState(x, u.activityFactor, u.heightCm, u.ageYears, u.sex);
  const h = observationRow();
  const g = tdeeGradient(u.activityFactor);
  return {
    date,
    state,
    covariance: flatten(P),
    tissueKg,
    scaleKg,
    tdeeKcal,
    tissueKgSd: sd(tissueVariance(P)),
    scaleKgSd: sd(quadForm(h, P)),
    tdeeKcalSd: sd(quadForm(g, P)),
    updated,
  };
}

function assertPriors(priors: PersonPriors): void {
  if (priors.sex !== "female" && priors.sex !== "male") {
    throw new Error(`estimate: sex must be "female" or "male"`);
  }
  assertInRange("ageYears", priors.ageYears, 14, 90);
  assertInRange("heightCm", priors.heightCm, 120, 220);
  assertInRange("startWeightKg", priors.startWeightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
  if (priors.activityFactor !== undefined) {
    assertInRange("activityFactor", priors.activityFactor, 1.0, 2.2);
  }
  if (priors.bodyFatRatio !== undefined) {
    assertInRange("bodyFatRatio", priors.bodyFatRatio, 0.05, 0.6);
  }
}

/**
 * Run the EKF (and RTS smoother by default) on a time-ordered observation list.
 * Missing `scaleKg` skips the update (predict only). Missing intake is not 0 kcal.
 */
export function estimate(
  observations: readonly Observation[],
  priors: PersonPriors,
  config: EstimateConfig = {},
): EstimatorResult {
  assertPriors(priors);
  if (observations.length === 0) {
    throw new Error("estimate: need at least one observation");
  }
  for (const obs of observations) {
    if (obs.scaleKg !== null) assertFinite("scaleKg", obs.scaleKg);
    if (obs.intakeKcal !== null) assertFinite("intakeKcal", obs.intakeKcal);
  }

  const daysObs = fillDailyGaps(observations);
  const smooth = config.smooth !== false;
  const rScaleKg = config.measurementSdKg ?? EKF_NOISE.rScaleKg;
  const init = initialState(priors, firstLoggedIntake(daysObs));

  const template = (obs: Observation): ProcessControl => ({
    intakeKcal: obs.intakeKcal,
    intakeQuality: obs.intakeQuality,
    carbGrams: obs.carbGrams,
    sodiumMg: obs.sodiumMg,
    tdeePriorKcal: init.tdeePriorKcal,
    activityFactor: init.activityFactor,
    heightCm: priors.heightCm,
    ageYears: priors.ageYears,
    sex: priors.sex,
  });

  let x = init.x;
  let P = priorCovariance();
  const stores: FilterStore[] = [];

  for (let t = 0; t < daysObs.length; t += 1) {
    const obs = daysObs[t];
    if (!obs) continue;
    let updated = false;
    if (obs.scaleKg !== null) {
      const upd = ekfUpdate(x, P, obs.scaleKg, rScaleKg);
      x = upd.x;
      P = upd.P;
      updated = true;
    }
    const xFilt = x.slice();
    const pFilt = P.map((row) => row.slice());

    const u = template(obs);
    const pred = ekfPredict(x, P, u);
    stores.push({
      xFilt,
      pFilt,
      xPred: pred.x,
      pPred: pred.P,
      F: pred.F,
      updated,
    });
    x = pred.x;
    P = pred.P;
  }

  const smoothed = smooth ? rtsSmooth(stores) : stores.map((s) => ({ x: s.xFilt, P: s.pFilt }));

  const days: EstimatorDay[] = [];
  for (let t = 0; t < daysObs.length; t += 1) {
    const obs = daysObs[t];
    const st = stores[t];
    const sm = smoothed[t];
    if (!obs || !st || !sm) continue;
    days.push(dayFromState(obs.date, sm.x, sm.P, template(obs), st.updated));
  }

  const last = days[days.length - 1];
  const first = days[0];
  if (!last || !first) {
    throw new Error("estimate: internal error, empty filtered series");
  }

  const lastStore = stores[stores.length - 1];
  const lastSmooth = smoothed[smoothed.length - 1];
  const ident = checkIdentifiability({
    observations: daysObs,
    tissueKg: days.map((d) => d.tissueKg),
    fatMassKg: last.state.fatMassKg,
    posterior: lastSmooth?.P ?? lastStore?.pFilt ?? priorCovariance(),
    posteriorTdeeSdKcal: last.tdeeKcalSd,
    tdeePriorKcal: init.tdeePriorKcal,
    controlTemplate: template(daysObs[0]!),
  });

  return {
    days,
    identifiability: ident,
    impliedMaintenanceKcal: ident.maintenanceIdentifiable ? last.tdeeKcal : null,
    posteriorTdeeKcal: last.tdeeKcal,
    posteriorTdeeSdKcal: last.tdeeKcalSd,
    tissueDeltaKg: last.tissueKg - first.tissueKg,
    scaleDeltaKg: last.scaleKg - first.scaleKg,
  };
}
