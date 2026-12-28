/**
 * Open-loop process f and scale observation h.
 *
 * Same Hall/Forbes + glycogen/water equations as Phase 4 (shared constants
 * and math only). This file does not import `src/estimator`. Planned intake
 * is a known control — never treated as 0 kcal.
 */
import {
  BASELINE_SODIUM_MG,
  DEFAULT_ACTIVITY_FACTOR,
  DEFAULT_CARB_KCAL_FRACTION,
  DEFAULT_GLYCOGEN_TAU,
  DEFAULT_WATER_TAU,
  ECW_KG_PER_SODIUM_UNIT,
  GI_KG_AT_MAINTENANCE,
  GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN,
  GLYCOGEN_MAX_PER_LEAN,
  GLYCOGEN_MIN_PER_LEAN,
  KCAL_PER_GRAM_CARB,
  KCAL_PER_KG_GLYCOGEN,
  MIN_FAT_MASS_KG,
  MIN_LEAN_MASS_KG,
  WATER_PER_KG_GLYCOGEN,
} from "../constants.js";
import { bmrMifflinStJeor, clamp, partitionTissueDelta } from "../math.js";
import { diag, type Matrix, type Vector } from "./linalg.js";
import { FORECAST_NOISE } from "./noise.js";
import { IX, STATE_DIM, type ForecastControl, type ForecastState } from "./types.js";

export const GLYCOGEN_SCALE_WEIGHT = 1 + WATER_PER_KG_GLYCOGEN;

const JACOBIAN_EPS = [1e-5, 1e-5, 1e-6, 1e-6, 1e-2, 1e-6] as const;

export function stateFromVec(x: readonly number[]): ForecastState {
  return {
    fatMassKg: x[IX.fm] ?? 0,
    leanMassKg: x[IX.ffm] ?? 0,
    glycogenKg: x[IX.g] ?? 0,
    extraWaterKg: x[IX.e] ?? 0,
    expenditureOffsetKcal: x[IX.b] ?? 0,
    scaleBiasKg: x[IX.bias] ?? 0,
  };
}

export function vecFromState(state: ForecastState): Vector {
  const x = [0, 0, 0, 0, 0, 0];
  x[IX.fm] = state.fatMassKg;
  x[IX.ffm] = state.leanMassKg;
  x[IX.g] = state.glycogenKg;
  x[IX.e] = state.extraWaterKg;
  x[IX.b] = state.expenditureOffsetKcal;
  x[IX.bias] = state.scaleBiasKg;
  return x;
}

export function clampState(x: Vector): Vector {
  const out = x.slice();
  out[IX.fm] = Math.max(MIN_FAT_MASS_KG, out[IX.fm] ?? MIN_FAT_MASS_KG);
  out[IX.ffm] = Math.max(MIN_LEAN_MASS_KG, out[IX.ffm] ?? MIN_LEAN_MASS_KG);
  out[IX.g] = Math.max(0, out[IX.g] ?? 0);
  return out;
}

function defaultCarbGrams(intakeKcal: number): number {
  return (DEFAULT_CARB_KCAL_FRACTION * intakeKcal) / KCAL_PER_GRAM_CARB;
}

function glycogenTargetKg(leanMassKg: number, carbGrams: number, typicalCarb: number): number {
  const minG = GLYCOGEN_MIN_PER_LEAN * leanMassKg;
  const maxG = GLYCOGEN_MAX_PER_LEAN * leanMassKg;
  const typicalG = GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN * leanMassKg;
  const ratio = typicalCarb > 0 ? carbGrams / typicalCarb : 1;
  const target = typicalG * clamp(ratio, 0, 2);
  return clamp(target, minG, maxG);
}

function extracellularTargetKg(sodiumMg: number): number {
  return ECW_KG_PER_SODIUM_UNIT * (sodiumMg / BASELINE_SODIUM_MG - 1);
}

function giTargetKg(intakeKcal: number, tdeePriorKcal: number): number {
  const scale = tdeePriorKcal > 0 ? intakeKcal / tdeePriorKcal : 1;
  return GI_KG_AT_MAINTENANCE * scale;
}

export function tdeeFromState(x: readonly number[], u: ForecastControl): number {
  const tissue = (x[IX.fm] ?? 0) + (x[IX.ffm] ?? 0);
  const bmr = bmrMifflinStJeor(tissue, u.heightCm, u.ageYears, u.sex);
  return Math.max(800, bmr * u.activityFactor + (x[IX.b] ?? 0));
}

export function observeScale(x: readonly number[]): number {
  return (
    (x[IX.fm] ?? 0) +
    (x[IX.ffm] ?? 0) +
    GLYCOGEN_SCALE_WEIGHT * (x[IX.g] ?? 0) +
    (x[IX.e] ?? 0) +
    (x[IX.bias] ?? 0)
  );
}

export function observationRow(): number[] {
  const h = [0, 0, 0, 0, 0, 0];
  h[IX.fm] = 1;
  h[IX.ffm] = 1;
  h[IX.g] = GLYCOGEN_SCALE_WEIGHT;
  h[IX.e] = 1;
  h[IX.b] = 0;
  h[IX.bias] = 1;
  return h;
}

export function tissueMean(x: readonly number[]): number {
  return (x[IX.fm] ?? 0) + (x[IX.ffm] ?? 0);
}

export function tissueVariance(p: Matrix): number {
  const p00 = p[IX.fm]?.[IX.fm] ?? 0;
  const p11 = p[IX.ffm]?.[IX.ffm] ?? 0;
  const p01 = p[IX.fm]?.[IX.ffm] ?? 0;
  return Math.max(0, p00 + p11 + 2 * p01);
}

export function processStep(x: readonly number[], u: ForecastControl): Vector {
  const fm0 = Math.max(MIN_FAT_MASS_KG, x[IX.fm] ?? MIN_FAT_MASS_KG);
  const ffm0 = Math.max(MIN_LEAN_MASS_KG, x[IX.ffm] ?? MIN_LEAN_MASS_KG);
  const g0 = Math.max(0, x[IX.g] ?? 0);
  const e0 = x[IX.e] ?? 0;
  const b = x[IX.b] ?? 0;
  const bias = x[IX.bias] ?? 0;

  const tdee = tdeeFromState([fm0, ffm0, g0, e0, b, bias], u);
  const intake = u.intakeKcal;

  const typicalCarb = defaultCarbGrams(u.tdeePriorKcal);
  const carb = u.carbGrams ?? defaultCarbGrams(intake);
  const gTarget = glycogenTargetKg(ffm0, carb, typicalCarb);
  const nextG = Math.max(0, g0 + DEFAULT_GLYCOGEN_TAU * (gTarget - g0));
  const deltaG = nextG - g0;

  const ecwTarget = u.sodiumMg !== null ? extracellularTargetKg(u.sodiumMg) : 0;
  const gi = giTargetKg(intake, u.tdeePriorKcal);
  const eTarget = ecwTarget + gi;
  const nextE = e0 + DEFAULT_WATER_TAU * (eTarget - e0);

  const energyForTissue = intake - tdee - KCAL_PER_KG_GLYCOGEN * deltaG;
  const part = partitionTissueDelta(energyForTissue, fm0);
  const nextFm = Math.max(MIN_FAT_MASS_KG, fm0 + part.deltaFatKg);
  const nextFfm = Math.max(MIN_LEAN_MASS_KG, ffm0 + part.deltaLeanKg);

  const next = [0, 0, 0, 0, 0, 0];
  next[IX.fm] = nextFm;
  next[IX.ffm] = nextFfm;
  next[IX.g] = nextG;
  next[IX.e] = nextE;
  next[IX.b] = b;
  next[IX.bias] = bias;
  return next;
}

export function processJacobian(x: readonly number[], u: ForecastControl): { xNext: Vector; F: Matrix } {
  const xNext = processStep(x, u);
  const F: Matrix = [];
  for (let i = 0; i < STATE_DIM; i += 1) F.push(Array.from({ length: STATE_DIM }, () => 0));
  for (let j = 0; j < STATE_DIM; j += 1) {
    const eps = JACOBIAN_EPS[j] ?? 1e-6;
    const xp = x.slice();
    xp[j] = (xp[j] ?? 0) + eps;
    const fp = processStep(xp, u);
    for (let i = 0; i < STATE_DIM; i += 1) {
      const row = F[i];
      if (row) row[j] = ((fp[i] ?? 0) - (xNext[i] ?? 0)) / eps;
    }
  }
  return { xNext, F };
}

export function processNoiseQ(
  insufficientMaintenance: boolean,
  noise: typeof FORECAST_NOISE = FORECAST_NOISE,
): Matrix {
  const q = diag([
    noise.qFatKg ** 2 + noise.qOpenLoopFatKg ** 2,
    noise.qLeanKg ** 2 + noise.qOpenLoopLeanKg ** 2,
    noise.qGlycogenKg ** 2,
    noise.qWaterKg ** 2,
    noise.qOffsetKcal ** 2 + (insufficientMaintenance ? noise.qOffsetKcalInsufficient ** 2 : 0),
    noise.qBiasKg ** 2,
  ]);
  return q;
}

export function defaultActivityFactor(personActivity?: number): number {
  return personActivity ?? DEFAULT_ACTIVITY_FACTOR;
}
