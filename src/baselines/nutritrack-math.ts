/**
 * Formula copies of NutriTrack math for Phase 6 baselines.
 * Independent of the simulator. Never use these densities/paths as process physics.
 */
import { ACTIVITY_FACTORS, KCAL_PER_KG_NAIVE, MAX_PATH_WEEKS, type ActivityLevel } from "../constants.js";
import { bmrMifflinStJeor, roundTo } from "../math.js";
import type { Sex } from "../types.js";

export type GoalKind = "lose" | "gain" | "maintain";

/** NutriTrack `dailyEnergyAdjustment`: ± (rate × 7700) / 7. Maintain → 0. */
export function dailyEnergyAdjustmentKcal(rateKgPerWeek: number, goal: GoalKind): number {
  if (goal === "maintain" || rateKgPerWeek === 0) return 0;
  const signed = goal === "lose" ? -1 : 1;
  return (signed * Math.abs(rateKgPerWeek) * KCAL_PER_KG_NAIVE) / 7;
}

/** Snapshot TDEE prior: Mifflin × activity factor. Not true TEE. */
export function tdeePriorKcal(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: Sex,
  activity: ActivityLevel,
): number {
  return bmrMifflinStJeor(weightKg, heightCm, ageYears, sex) * ACTIVITY_FACTORS[activity];
}

/**
 * Linear goal path (NutriTrack `buildGoalPath`): expected = start ± rate × week,
 * clamped to the goal. Week 0 is the start. Caps at MAX_PATH_WEEKS.
 */
export function linearExpectedKg(
  startKg: number,
  goalKg: number,
  rateKgPerWeek: number,
  week: number,
): number {
  if (rateKgPerWeek < 0.05) return startKg;
  const w = Math.min(Math.max(0, week), MAX_PATH_WEEKS);
  if (goalKg < startKg) {
    return Math.max(goalKg, Math.min(startKg, startKg - rateKgPerWeek * w));
  }
  if (goalKg > startKg) {
    return Math.min(goalKg, Math.max(startKg, startKg + rateKgPerWeek * w));
  }
  return startKg;
}

export function linearPathWeeks(startKg: number, goalKg: number, rateKgPerWeek: number): number {
  if (rateKgPerWeek < 0.05) return 0;
  const weeks = Math.ceil(Math.abs(goalKg - startKg) / rateKgPerWeek);
  return Math.min(weeks, MAX_PATH_WEEKS);
}

/** Insights first–last delta, 1 decimal. Null if fewer than two points. */
export function firstLastDeltaKg(weightsKg: readonly number[]): number | null {
  if (weightsKg.length < 2) return null;
  const first = weightsKg[0];
  const last = weightsKg[weightsKg.length - 1];
  if (first === undefined || last === undefined) return null;
  return roundTo(last - first, 1);
}

/**
 * Naive energy: 7700 kcal/kg on cumulative logged surplus vs a snapshot TDEE.
 * Empty logs must not be passed as 0 — caller supplies only complete days.
 */
export function naiveEnergyDeltaKg(
  loggedIntakeKcal: readonly number[],
  snapshotTdeeKcal: number,
): number {
  let surplus = 0;
  for (const intake of loggedIntakeKcal) {
    surplus += intake - snapshotTdeeKcal;
  }
  return surplus / KCAL_PER_KG_NAIVE;
}
