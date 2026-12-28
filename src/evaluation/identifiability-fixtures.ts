/**
 * Phase 2 fixtures for maintenance identifiability when logged intake is biased.
 * Not an estimator. The EKF (Phase 3) must not recover a point TDEE from these
 * logs. Evaluation (Phase 5) will score the estimator against the same fixtures.
 */
import { KCAL_PER_KG_NAIVE } from "../constants.js";
import type { SimulatedSeries } from "../types.js";

export type IdentifiabilityStatus = "identifiable" | "insufficient";

export interface MaintenanceIdentifiabilityReport {
  /** Under-reported intake without a bias model is not identifiable. */
  status: IdentifiabilityStatus;
  reason: string;
  trueMaintenanceKcal: number;
  meanTrueIntakeKcal: number;
  meanLoggedIntakeKcal: number | null;
  loggedDays: number;
  /** Naive NutriTrack-style implied TDEE from logged intake + 7700 × scale slope. */
  naiveImpliedMaintenanceKcal: number | null;
  /** Absolute error of the naive point vs true maintenance. */
  naiveAbsErrorKcal: number | null;
  /** True vs logged intake gap as a fraction of true intake. */
  underreportFractionObserved: number | null;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) throw new Error("mean of empty list");
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function isoDayIndex(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.floor(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/**
 * Diagnose whether logged intake + scale can identify true maintenance.
 *
 * When intake is systematically under-reported, a 7700 kcal/kg inversion of
 * logged energy vs scale change collapses toward the biased log. The correct
 * report is `insufficient`, not a precise TDEE. Ground truth is read from the
 * simulator series, never from observations.
 */
export function diagnoseLoggedIntakeIdentifiability(
  series: SimulatedSeries,
): MaintenanceIdentifiabilityReport {
  const trueMaintenanceKcal = series.resolved.trueMaintenanceKcal;
  const meanTrueIntakeKcal = mean(series.groundTruth.map((d) => d.trueIntakeKcal));

  const logged = series.observations
    .map((o) => o.intakeKcal)
    .filter((v): v is number => v !== null);
  const scales = series.observations.filter((o) => o.scaleKg !== null);

  const meanLoggedIntakeKcal = logged.length > 0 ? mean(logged) : null;
  const underreportFractionObserved =
    meanLoggedIntakeKcal === null || meanTrueIntakeKcal === 0
      ? null
      : 1 - meanLoggedIntakeKcal / meanTrueIntakeKcal;

  let naiveImpliedMaintenanceKcal: number | null = null;
  if (meanLoggedIntakeKcal !== null && scales.length >= 2) {
    const first = scales[0];
    const last = scales[scales.length - 1];
    if (first?.scaleKg !== null && last?.scaleKg !== null && first && last) {
      const days = Math.max(1, isoDayIndex(last.date) - isoDayIndex(first.date));
      const kgPerDay = (last.scaleKg - first.scaleKg) / days;
      naiveImpliedMaintenanceKcal = meanLoggedIntakeKcal - kgPerDay * KCAL_PER_KG_NAIVE;
    }
  }

  const naiveAbsErrorKcal =
    naiveImpliedMaintenanceKcal === null
      ? null
      : Math.abs(naiveImpliedMaintenanceKcal - trueMaintenanceKcal);

  const systematic =
    underreportFractionObserved !== null && underreportFractionObserved >= 0.08;

  if (systematic) {
    return {
      status: "insufficient",
      reason:
        "Logged intake is systematically below true intake. Maintenance is not identifiable from scale plus the biased log; a point TDEE would be false precision. Estimator (Phase 3) must flag this, not invert 7700 kcal/kg on the diary.",
      trueMaintenanceKcal,
      meanTrueIntakeKcal,
      meanLoggedIntakeKcal,
      loggedDays: logged.length,
      naiveImpliedMaintenanceKcal,
      naiveAbsErrorKcal,
      underreportFractionObserved,
    };
  }

  return {
    status: "identifiable",
    reason:
      "Logged intake matches true intake closely enough that expenditure can be informed by scale+log (estimator still Phase 3).",
    trueMaintenanceKcal,
    meanTrueIntakeKcal,
    meanLoggedIntakeKcal,
    loggedDays: logged.length,
    naiveImpliedMaintenanceKcal,
    naiveAbsErrorKcal,
    underreportFractionObserved,
  };
}
