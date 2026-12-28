import {
  BASELINE_SODIUM_MG,
  DEFAULT_CARB_KCAL_FRACTION,
  ECW_KG_PER_SODIUM_UNIT,
  GI_KG_AT_MAINTENANCE,
  GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN,
  GLYCOGEN_MAX_PER_LEAN,
  GLYCOGEN_MIN_PER_LEAN,
  KCAL_PER_GRAM_CARB,
  WATER_PER_KG_GLYCOGEN,
} from "../constants.js";
import { clamp } from "../math.js";

export function defaultCarbGrams(intakeKcal: number): number {
  return (DEFAULT_CARB_KCAL_FRACTION * intakeKcal) / KCAL_PER_GRAM_CARB;
}

export function typicalCarbGrams(maintenanceKcal: number): number {
  return defaultCarbGrams(maintenanceKcal);
}

export function glycogenTargetKg(leanMassKg: number, carbGrams: number, typicalCarb: number): number {
  const minG = GLYCOGEN_MIN_PER_LEAN * leanMassKg;
  const maxG = GLYCOGEN_MAX_PER_LEAN * leanMassKg;
  const typicalG = GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN * leanMassKg;
  const ratio = typicalCarb > 0 ? carbGrams / typicalCarb : 1;
  // Saturating map: 0 carb → min, typical → typical, high carb → max.
  const t = 1 - Math.exp(-Math.max(0, ratio));
  const atTypical = 1 - Math.exp(-1);
  const scaled = t / atTypical;
  const target = minG + (typicalG - minG) * Math.min(scaled, 1) + (maxG - typicalG) * Math.max(0, scaled - 1);
  return clamp(target, minG, maxG);
}

export function stepGlycogen(currentKg: number, targetKg: number, tau: number): number {
  return currentKg + tau * (targetKg - currentKg);
}

export function glycogenWaterKg(glycogenKg: number): number {
  return WATER_PER_KG_GLYCOGEN * glycogenKg;
}

export function extracellularTargetKg(sodiumMg: number): number {
  return ECW_KG_PER_SODIUM_UNIT * (sodiumMg / BASELINE_SODIUM_MG - 1);
}

export function stepExtracellularWater(
  currentKg: number,
  targetKg: number,
  tau: number,
  shockKg: number,
): number {
  return currentKg + tau * (targetKg - currentKg) + shockKg;
}

export function giTargetKg(intakeKcal: number, maintenanceKcal: number): number {
  const scale = maintenanceKcal > 0 ? intakeKcal / maintenanceKcal : 1;
  return GI_KG_AT_MAINTENANCE * scale;
}

export function stepGi(currentKg: number, targetKg: number, tau: number): number {
  return currentKg + tau * (targetKg - currentKg);
}

export function scaleWeightKg(parts: {
  fatMassKg: number;
  leanMassKg: number;
  glycogenKg: number;
  extraWaterKg: number;
  giContentsKg: number;
}): number {
  return (
    parts.fatMassKg +
    parts.leanMassKg +
    parts.glycogenKg +
    glycogenWaterKg(parts.glycogenKg) +
    parts.extraWaterKg +
    parts.giContentsKg
  );
}
