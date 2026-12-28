import {
  FORBES_C_KG,
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
} from "./constants.js";
import type { Sex } from "./types.js";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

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

/**
 * NutriTrack `roundTo`: round to `decimals` places with a tiny bias so
 * halfway cases match the app tests. Throws on non-finite input.
 */
export function roundTo(value: number, decimals: number): number {
  assertFinite("value", value);
  assertFinite("decimals", decimals);
  const factor = 10 ** decimals;
  return Math.round(value * factor + Math.sign(value) * 1e-8) / factor;
}

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utc = Date.UTC(year, month - 1, day);
  const dt = new Date(utc);
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function assertIsoDate(value: string): void {
  if (!isIsoDate(value)) {
    throw new Error(`expected civil YYYY-MM-DD date, got ${JSON.stringify(value)}`);
  }
}

/** Civil-date arithmetic in UTC so local timezones cannot shift the day. */
export function addIsoDays(iso: string, days: number): string {
  assertIsoDate(iso);
  const m = ISO_DATE.exec(iso);
  if (!m) throw new Error(`expected civil YYYY-MM-DD date, got ${JSON.stringify(iso)}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

/** String order on `YYYY-MM-DD` (NutriTrack `compareIso`). */
export function compareIso(a: string, b: string): number {
  assertIsoDate(a);
  assertIsoDate(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** UTC day count from the Unix epoch. */
export function isoDayIndex(date: string): number {
  assertIsoDate(date);
  const [y, m, d] = date.split("-").map(Number);
  return Math.floor(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** Signed civil-day difference `end - start`. */
export function isoDaysBetween(start: string, end: string): number {
  return isoDayIndex(end) - isoDayIndex(start);
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) throw new Error("mean of empty list");
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

/** MAE of a precomputed error list (prediction − truth). */
export function meanAbsoluteError(errors: readonly number[]): number {
  if (errors.length === 0) throw new Error("mae of empty list");
  let sum = 0;
  for (const error of errors) sum += Math.abs(error);
  return sum / errors.length;
}

/** RMSE of a precomputed error list (prediction − truth). */
export function rootMeanSquareError(errors: readonly number[]): number {
  if (errors.length === 0) throw new Error("rmse of empty list");
  let sumSq = 0;
  for (const error of errors) sumSq += error * error;
  return Math.sqrt(sumSq / errors.length);
}

/**
 * Ordinary least squares with intercept. `x` and `y` must be the same length
 * and at least 2 points with non-degenerate `x`.
 */
export function ordinaryLeastSquares(
  x: readonly number[],
  y: readonly number[],
): { intercept: number; slope: number } | null {
  const n = x.length;
  if (n < 2 || n !== y.length) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    const xi = x[i];
    const yi = y[i];
    if (xi === undefined || yi === undefined) return null;
    sumX += xi;
    sumY += yi;
    sumXY += xi * yi;
    sumXX += xi * xi;
  }
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-12) return null;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { intercept, slope };
}
