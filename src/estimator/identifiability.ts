/**
 * Posterior identifiability. Maintenance is reported only when intake + scale
 * can identify expenditure. Under-reporting and sparse weigh-ins are flags,
 * not a precise TDEE.
 *
 * Does not read simulator ground truth.
 */
import { isoDaysBetween, mean, tissueEnergyDensityKcalPerKg, forbesLeanFraction } from "../math.js";
import type { Observation } from "../types.js";
import { IDENTIFIABILITY_THRESHOLDS } from "./noise.js";
import { conditionNumber, type Matrix } from "./matrix.js";
import { effectiveIntakeKcal } from "./process.js";
import type { IdentifiabilityReport, ProcessControl } from "./types.js";

function weighIns(observations: readonly Observation[]): { date: string; scaleKg: number }[] {
  const out: { date: string; scaleKg: number }[] = [];
  for (const obs of observations) {
    if (obs.scaleKg !== null) out.push({ date: obs.date, scaleKg: obs.scaleKg });
  }
  return out;
}

function loggedIntakes(observations: readonly Observation[], dummy: ProcessControl): number[] {
  const out: number[] = [];
  for (const obs of observations) {
    const kcal = effectiveIntakeKcal({
      ...dummy,
      intakeKcal: obs.intakeKcal,
      intakeQuality: obs.intakeQuality,
      carbGrams: obs.carbGrams,
      sodiumMg: obs.sodiumMg,
    });
    if (kcal !== null) out.push(kcal);
  }
  return out;
}

function maxGapDays(observations: readonly Observation[]): number {
  const scales = weighIns(observations);
  if (scales.length === 0) {
    const first = observations[0];
    const last = observations[observations.length - 1];
    if (!first || !last) return 0;
    return isoDaysBetween(first.date, last.date);
  }
  let maxGap = 0;
  const firstObs = observations[0];
  const lastObs = observations[observations.length - 1];
  const firstScale = scales[0];
  const lastScale = scales[scales.length - 1];
  if (firstObs && firstScale) {
    maxGap = Math.max(maxGap, isoDaysBetween(firstObs.date, firstScale.date));
  }
  if (lastObs && lastScale) {
    maxGap = Math.max(maxGap, isoDaysBetween(lastScale.date, lastObs.date));
  }
  for (let i = 1; i < scales.length; i += 1) {
    const prev = scales[i - 1];
    const cur = scales[i];
    if (!prev || !cur) continue;
    maxGap = Math.max(maxGap, isoDaysBetween(prev.date, cur.date));
  }
  return maxGap;
}

export function checkIdentifiability(args: {
  observations: readonly Observation[];
  tissueKg: readonly number[];
  fatMassKg: number;
  posterior: Matrix;
  posteriorTdeeSdKcal: number;
  tdeePriorKcal: number;
  controlTemplate: ProcessControl;
}): IdentifiabilityReport {
  const T = IDENTIFIABILITY_THRESHOLDS;
  const { observations, tissueKg, fatMassKg, posterior, posteriorTdeeSdKcal, tdeePriorKcal, controlTemplate } =
    args;

  const scales = weighIns(observations);
  const logged = loggedIntakes(observations, controlTemplate);
  const first = observations[0];
  const last = observations[observations.length - 1];
  const spanDays = first && last ? isoDaysBetween(first.date, last.date) : 0;
  const gap = maxGapDays(observations);
  const nWeighIns = scales.length;
  const nLoggedDays = logged.length;
  const cond = conditionNumber(posterior);

  const sparseWeighIns =
    nWeighIns < T.minWeighIns || spanDays < T.minSpanDays || gap >= T.sparseMaxGapDays;
  const missingIntake = nLoggedDays < T.minLoggedDays;
  const illConditioned = !Number.isFinite(cond) || cond > T.maxCovarianceCondition;

  let impliedTdeeKcal: number | null = null;
  let tdeeDisagreementKcal: number | null = null;
  let underReportedIntake = false;

  if (logged.length > 0 && tissueKg.length >= 2 && spanDays > 0) {
    const t0 = tissueKg[0];
    const t1 = tissueKg[tissueKg.length - 1];
    if (t0 !== undefined && t1 !== undefined) {
      const density = tissueEnergyDensityKcalPerKg(forbesLeanFraction(fatMassKg));
      const tissuePerDay = (t1 - t0) / spanDays;
      impliedTdeeKcal = mean(logged) - tissuePerDay * density;
      tdeeDisagreementKcal = impliedTdeeKcal - tdeePriorKcal;
      underReportedIntake = tdeeDisagreementKcal < -T.maintenanceDisagreeKcal;
    }
  }

  const tissueTrendIdentifiable = nWeighIns >= T.minWeighIns && spanDays >= T.minSpanDays && !illConditioned;

  const disagreeTooMuch =
    tdeeDisagreementKcal !== null && Math.abs(tdeeDisagreementKcal) > T.maintenanceDisagreeKcal;
  const tdeeUncertain = posteriorTdeeSdKcal > T.maxTdeeSdKcal;

  const maintenanceIdentifiable =
    tissueTrendIdentifiable &&
    !sparseWeighIns &&
    !missingIntake &&
    !underReportedIntake &&
    !disagreeTooMuch &&
    !tdeeUncertain &&
    !illConditioned;

  const flags = {
    underReportedIntake,
    sparseWeighIns,
    illConditioned,
    missingIntake,
  };

  const reasons: string[] = [];
  if (underReportedIntake) {
    reasons.push(
      "Logged intake and tissue slope imply a TDEE far below the Mifflin prior; systematic under-reporting is not identifiable as a point maintenance number.",
    );
  } else if (disagreeTooMuch) {
    reasons.push(
      "Logged energy and tissue slope disagree with the Mifflin TDEE prior by more than 200 kcal/day.",
    );
  }
  if (sparseWeighIns) {
    reasons.push("Weigh-ins are too few or too gappy to separate tissue trend from water/scale noise.");
  }
  if (missingIntake) {
    reasons.push("Too few complete intake days to identify expenditure; empty logs are missing, not 0 kcal.");
  }
  if (illConditioned) {
    reasons.push("Posterior covariance is ill-conditioned; freeze maintenance to the prior.");
  }
  if (tdeeUncertain && reasons.length === 0) {
    reasons.push("Posterior TDEE standard deviation is too large to claim a point maintenance.");
  }

  const status = maintenanceIdentifiable ? "identifiable" : "insufficient";
  const reason = maintenanceIdentifiable
    ? "Intake and scale over a long enough window are consistent with the Mifflin prior; expenditure offset is identifiable."
    : reasons.join(" ");

  return {
    status,
    maintenanceIdentifiable,
    tissueTrendIdentifiable,
    flags,
    reason,
    nWeighIns,
    nLoggedDays,
    spanDays,
    maxGapDays: gap,
    tdeePriorKcal,
    impliedTdeeKcal,
    tdeeDisagreementKcal,
    posteriorTdeeSdKcal,
  };
}
