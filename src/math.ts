import {
  FORBES_C_KG,
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
} from "./constants.js";
import type { Sex } from "./types.js";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number, got ${String(value)}`);
  }
}

export function assertInRange(
  name: string,
  value: number,
  min: number,
  max: number,
): void {
  assertFinite(name, value);
  if (value < min || value > max) {
    throw new Error(`${name} must be in [${min}, ${max}], got ${value}`);
  }
}

/** Mifflin–St Jeor 1990, kcal/day. Weight should be tissue mass for the process. */
export function bmrMifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: Sex,
): number {
  const sexOffset = sex === "male" ? 5 : -161;
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + sexOffset;
}

/** Lean fraction of a tissue-mass change (Forbes / Hall). */
export function forbesLeanFraction(fatMassKg: number): number {
  const fm = Math.max(fatMassKg, 0.5);
  return FORBES_C_KG / (FORBES_C_KG + fm);
}

/** kcal per kg of mixed tissue at the given lean fraction of Δmass. */
export function tissueEnergyDensityKcalPerKg(leanFraction: number): number {
  return KCAL_PER_KG_FAT * (1 - leanFraction) + KCAL_PER_KG_LEAN * leanFraction;
}

export function partitionTissueDelta(
  deltaEnergyKcal: number,
  fatMassKg: number,
): { deltaFatKg: number; deltaLeanKg: number; energyDensity: number } {
  const leanFraction = forbesLeanFraction(fatMassKg);
  const energyDensity = tissueEnergyDensityKcalPerKg(leanFraction);
  const deltaTissueKg = deltaEnergyKcal / energyDensity;
  return {
    deltaFatKg: (1 - leanFraction) * deltaTissueKg,
    deltaLeanKg: leanFraction * deltaTissueKg,
    energyDensity,
  };
}
