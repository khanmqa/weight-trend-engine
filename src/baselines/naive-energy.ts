/**
 * 7,700 kcal/kg energy-balance baseline (NutriTrack copy).
 * Cumulative logged surplus vs a snapshot Mifflin TDEE, not simulator physics.
 * Empty logs are skipped, never treated as a 0 kcal deficit.
 */
import { KCAL_PER_KG_NAIVE } from "../constants.js";
import { isoDaysBetween } from "../math.js";
import type { BaselineFit, BaselineRequest } from "./types.js";
import {
  deltaAndRates,
  loggedIntakeKcal,
  naiveImpliedMaintenanceKcal,
  requireRequest,
  snapshotTdeeFromPriors,
  weighIns,
} from "./common.js";

const MIN_LOGGED_DAYS = 14;
const MIN_WEIGH_INS = 2;
const MIN_SPAN_DAYS = 14;
/** kcal/day gap between implied TDEE and the Mifflin snapshot that flags false precision. */
const MAINTENANCE_DISAGREE_KCAL = 200;

export function naiveEnergy(request: BaselineRequest): BaselineFit {
  const { observations, priors } = requireRequest(request);
  const tdee = snapshotTdeeFromPriors(priors);
  const scales = weighIns(observations);
  const startKg = scales[0]?.scaleKg ?? priors.startWeightKg;
  const implied = naiveImpliedMaintenanceKcal(observations);

  let surplus = 0;
  const estimates = observations.map((obs) => {
    const estimatedScaleKg = startKg + surplus / KCAL_PER_KG_NAIVE;
    const logged = loggedIntakeKcal(obs);
    if (logged !== null) {
      surplus += logged - tdee;
    }
    return { date: obs.date, estimatedScaleKg };
  });

  const loggedCount = observations.reduce(
    (n, obs) => n + (loggedIntakeKcal(obs) !== null ? 1 : 0),
    0,
  );
  const ident = diagnoseNaiveIdentifiability(loggedCount, scales, implied, tdee);

  return {
    name: "naiveEnergy",
    estimates,
    ...deltaAndRates(estimates),
    impliedMaintenanceKcal: implied,
    identifiability: ident.status,
    reason: ident.reason,
  };
}

function diagnoseNaiveIdentifiability(
  loggedCount: number,
  scales: readonly { date: string; scaleKg: number }[],
  implied: number | null,
  snapshotTdee: number,
): { status: "identifiable" | "insufficient"; reason: string } {
  const first = scales[0];
  const last = scales[scales.length - 1];
  const spanDays = first && last ? isoDaysBetween(first.date, last.date) : 0;

  if (loggedCount < MIN_LOGGED_DAYS || scales.length < MIN_WEIGH_INS || spanDays < MIN_SPAN_DAYS) {
    return {
      status: "insufficient",
      reason:
        "Too few complete intake days or weigh-ins to identify maintenance from 7700 kcal/kg energy balance.",
    };
  }
  if (implied === null) {
    return {
      status: "insufficient",
      reason: "Cannot invert 7700 kcal/kg without logged intake and two weigh-ins.",
    };
  }
  if (Math.abs(implied - snapshotTdee) > MAINTENANCE_DISAGREE_KCAL) {
    return {
      status: "insufficient",
      reason:
        "Logged energy and scale slope disagree with the Mifflin TDEE prior by more than 200 kcal/day. Systematic under-reporting or model misspecification; a point TDEE would be false precision.",
    };
  }
  return {
    status: "identifiable",
    reason: "Logged intake and scale slope are consistent with the snapshot TDEE prior.",
  };
}
