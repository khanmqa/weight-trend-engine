import { ACTIVITY_FACTORS, KCAL_PER_KG_NAIVE } from "../constants.js";
import {
  bmrMifflinStJeor,
  compareIso,
  isoDayIndex,
  isoDaysBetween,
  mean,
} from "../math.js";
import type { Observation } from "../types.js";
import type {
  BaselineDayEstimate,
  BaselineFit,
  BaselinePriors,
  BaselineRequest,
} from "./types.js";

export function sortObservations(observations: readonly Observation[]): Observation[] {
  return [...observations].sort((a, b) => compareIso(a.date, b.date));
}

/** Logged kcal. Empty / missing is `null`, never 0. */
export function loggedIntakeKcal(obs: Observation): number | null {
  if (obs.intakeKcal === null) return null;
  if (obs.intakeQuality === "empty") return null;
  return obs.intakeKcal;
}

export function weighIns(
  observations: readonly Observation[],
): { date: string; scaleKg: number }[] {
  const out: { date: string; scaleKg: number }[] = [];
  for (const obs of observations) {
    if (obs.scaleKg !== null) out.push({ date: obs.date, scaleKg: obs.scaleKg });
  }
  return out;
}

export function snapshotTdeeFromPriors(priors: BaselinePriors): number {
  if (priors.snapshotTdeeKcal !== undefined) return priors.snapshotTdeeKcal;
  const bmr = bmrMifflinStJeor(priors.startWeightKg, priors.heightCm, priors.ageYears, priors.sex);
  if (priors.activityFactor !== undefined) return bmr * priors.activityFactor;
  const activity = priors.activity ?? "moderate";
  return bmr * ACTIVITY_FACTORS[activity];
}

/**
 * NutriTrack-style inversion: mean logged intake − 7700 × observed scale slope.
 * Empty logs are omitted, not treated as 0.
 */
export function naiveImpliedMaintenanceKcal(observations: readonly Observation[]): number | null {
  const logged: number[] = [];
  for (const obs of observations) {
    const kcal = loggedIntakeKcal(obs);
    if (kcal !== null) logged.push(kcal);
  }
  const scales = weighIns(observations);
  if (logged.length === 0 || scales.length < 2) return null;
  const first = scales[0];
  const last = scales[scales.length - 1];
  if (!first || !last) return null;
  const days = Math.max(1, isoDaysBetween(first.date, last.date));
  const kgPerDay = (last.scaleKg - first.scaleKg) / days;
  return mean(logged) - kgPerDay * KCAL_PER_KG_NAIVE;
}

export function deltaAndRates(estimates: readonly BaselineDayEstimate[]): {
  deltaKg: number | null;
  rateKgPerDay: number | null;
  rateKgPerWeek: number | null;
} {
  const defined = estimates.filter((e): e is BaselineDayEstimate & { estimatedScaleKg: number } => {
    return e.estimatedScaleKg !== null;
  });
  if (defined.length < 2) {
    return { deltaKg: null, rateKgPerDay: null, rateKgPerWeek: null };
  }
  const first = defined[0];
  const last = defined[defined.length - 1];
  if (!first || !last) {
    return { deltaKg: null, rateKgPerDay: null, rateKgPerWeek: null };
  }
  const deltaKg = last.estimatedScaleKg - first.estimatedScaleKg;
  const span = isoDaysBetween(first.date, last.date);
  const rateKgPerDay = span > 0 ? deltaKg / span : null;
  return {
    deltaKg,
    rateKgPerDay,
    rateKgPerWeek: rateKgPerDay === null ? null : rateKgPerDay * 7,
  };
}

export function insufficientFit(
  name: string,
  observations: readonly Observation[],
  reason: string,
  impliedMaintenanceKcal: number | null = null,
): BaselineFit {
  return {
    name,
    estimates: observations.map((obs) => ({ date: obs.date, estimatedScaleKg: null })),
    deltaKg: null,
    rateKgPerDay: null,
    rateKgPerWeek: null,
    impliedMaintenanceKcal,
    identifiability: "insufficient",
    reason,
  };
}

export function scaleOnlyMaintenanceReason(name: string): string {
  return `${name} has no energy model; maintenance is not identifiable from weigh-ins alone.`;
}

export function dayOffsetFrom(startDate: string, date: string): number {
  return isoDayIndex(date) - isoDayIndex(startDate);
}

export function requireRequest(request: BaselineRequest): {
  observations: Observation[];
  priors: BaselinePriors;
} {
  return { observations: sortObservations(request.observations), priors: request.priors };
}
