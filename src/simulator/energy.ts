import { KCAL_PER_KG_GLYCOGEN, MIN_FAT_MASS_KG, MIN_LEAN_MASS_KG } from "../constants.js";
import { bmrMifflinStJeor, partitionTissueDelta } from "../math.js";
import type { Sex } from "../types.js";

export function unadaptedTeeKcal(
  tissueKg: number,
  heightCm: number,
  ageYears: number,
  sex: Sex,
  trueMaintenanceKcal: number,
  bmr0Kcal: number,
): { bmr: number; unadaptedTee: number } {
  const bmr = bmrMifflinStJeor(tissueKg, heightCm, ageYears, sex);
  const unadaptedTee = trueMaintenanceKcal * (bmr / bmr0Kcal);
  return { bmr, unadaptedTee };
}

export function stepAdaptation(
  previousKcal: number,
  unadaptedTeeKcalValue: number,
  intakeKcal: number,
  strength: number,
  rate: number,
): number {
  const deficit = Math.max(0, unadaptedTeeKcalValue - intakeKcal);
  const target = -strength * deficit;
  return previousKcal + rate * (target - previousKcal);
}

export function applyTissueEnergy(
  fatMassKg: number,
  leanMassKg: number,
  deltaEnergyKcal: number,
): { fatMassKg: number; leanMassKg: number } {
  const { deltaFatKg, deltaLeanKg } = partitionTissueDelta(deltaEnergyKcal, fatMassKg);
  return {
    fatMassKg: Math.max(MIN_FAT_MASS_KG, fatMassKg + deltaFatKg),
    leanMassKg: Math.max(MIN_LEAN_MASS_KG, leanMassKg + deltaLeanKg),
  };
}

export function glycogenEnergyKcal(deltaGlycogenKg: number): number {
  return deltaGlycogenKg * KCAL_PER_KG_GLYCOGEN;
}
