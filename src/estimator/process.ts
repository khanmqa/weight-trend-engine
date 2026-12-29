/**
 * Nonlinear process f and scale observation h for the EKF.
 *
 * The filter reimplements Hall/Forbes + glycogen/water ideas from shared
 * constants/math. It does not import the simulator and never sees ground truth.
 */
import {
  DEFAULT_ACTIVITY_FACTOR,
  DEFAULT_BODY_FAT_RATIO,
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
  BASELINE_SODIUM_MG,
  WATER_PER_KG_GLYCOGEN,
} from "../constants.js";
import { bmrMifflinStJeor, clamp, partitionTissueDelta } from "../math.js";
import type { PersonPriors } from "../types.js";
import { diag, type Matrix, type Vector } from "./matrix.js";
import { EKF_NOISE, type EkfNoise } from "./noise.js";
import { IX, STATE_DIM, type EstimatorState, type ProcessControl } from "./types.js";

/** Observation weight of glycogen: mass + ~3 g bound water / g glycogen. */
export const GLYCOGEN_SCALE_WEIGHT = 1 + WATER_PER_KG_GLYCOGEN;

const JACOBIAN_EPS = [1e-5, 1e-5, 1e-6, 1e-6, 1e-2, 1e-6] as const;

export function stateFromVec(x: readonly number[]): EstimatorState {
  return {
    fatMassKg: x[IX.fm] ?? 0,
    leanMassKg: x[IX.ffm] ?? 0,
    glycogenKg: x[IX.g] ?? 0,
    extraWaterKg: x[IX.e] ?? 0,
    expenditureOffsetKcal: x[IX.b] ?? 0,
    scaleBiasKg: x[IX.bias] ?? 0,
  };
}

export function clampState(x: Vector): Vector {
  const out = x.slice();
  out[IX.fm] = Math.max(MIN_FAT_MASS_KG, out[IX.fm] ?? MIN_FAT_MASS_KG);
  out[IX.ffm] = Math.max(MIN_LEAN_MASS_KG, out[IX.ffm] ?? MIN_LEAN_MASS_KG);
  out[IX.g] = Math.max(0, out[IX.g] ?? 0);
  return out;
}

/** Logged kcal usable as a control. Empty/missing is null, never 0. */
export function effectiveIntakeKcal(u: ProcessControl): number | null {
  if (u.intakeKcal === null) return null;
  if (u.intakeQuality === "empty") return null;
  return u.intakeKcal;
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

export function tdeeFromState(
  x: readonly number[],
  activityFactor: number,
  heightCm: number,
  ageYears: number,
  sex: ProcessControl["sex"],
): number {
  const tissue = (x[IX.fm] ?? 0) + (x[IX.ffm] ?? 0);
  const bmr = bmrMifflinStJeor(tissue, heightCm, ageYears, sex);
  return Math.max(800, bmr * activityFactor + (x[IX.b] ?? 0));
}

/**
 * Predicted noiseless scale. Tissue vs water: glycogen is weighted 4×,
 * lumped E is ECW+GI, bias is a slow instrument offset.
 */
export function observeScale(x: readonly number[]): number {
  return (
    (x[IX.fm] ?? 0) +
    (x[IX.ffm] ?? 0) +
    GLYCOGEN_SCALE_WEIGHT * (x[IX.g] ?? 0) +
    (x[IX.e] ?? 0) +
    (x[IX.bias] ?? 0)
  );
}

/** H = ∂h/∂x (row). Constant because h is linear in the state. */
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

export function processStep(x: readonly number[], u: ProcessControl): Vector {
  const fm0 = Math.max(MIN_FAT_MASS_KG, x[IX.fm] ?? MIN_FAT_MASS_KG);
  const ffm0 = Math.max(MIN_LEAN_MASS_KG, x[IX.ffm] ?? MIN_LEAN_MASS_KG);
  const g0 = Math.max(0, x[IX.g] ?? 0);
  const e0 = x[IX.e] ?? 0;
  const b = x[IX.b] ?? 0;
  const bias = x[IX.bias] ?? 0;

  const tdee = tdeeFromState([fm0, ffm0, g0, e0, b, bias], u.activityFactor, u.heightCm, u.ageYears, u.sex);
  const intake = effectiveIntakeKcal(u);

  const typicalCarb = defaultCarbGrams(u.tdeePriorKcal);
  const carb = u.carbGrams ?? (intake !== null ? defaultCarbGrams(intake) : typicalCarb);
  const gTarget = glycogenTargetKg(ffm0, carb, typicalCarb);
  const nextG = Math.max(0, g0 + DEFAULT_GLYCOGEN_TAU * (gTarget - g0));
  const deltaG = nextG - g0;

  const ecwTarget = u.sodiumMg !== null ? extracellularTargetKg(u.sodiumMg) : 0;
  const gi = intake !== null ? giTargetKg(intake, u.tdeePriorKcal) : GI_KG_AT_MAINTENANCE;
  const eTarget = ecwTarget + gi;
  const nextE = e0 + DEFAULT_WATER_TAU * (eTarget - e0);

  const energyForTissue =
    intake !== null ? intake - tdee - KCAL_PER_KG_GLYCOGEN * deltaG : 0;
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

export function processJacobian(x: readonly number[], u: ProcessControl): { xNext: Vector; F: Matrix } {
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

export function processNoiseQ(u: ProcessControl, noise: EkfNoise = EKF_NOISE): Matrix {
  const q = diag([
    noise.qFatKg ** 2,
    noise.qLeanKg ** 2,
    noise.qGlycogenKg ** 2,
    noise.qWaterKg ** 2,
    noise.qOffsetKcal ** 2,
    noise.qBiasKg ** 2,
  ]);
  const intake = effectiveIntakeKcal(u);
  const missing = intake === null;
  const partial = !missing && u.intakeQuality === "partial";
  const extra = missing ? 1 : partial ? noise.partialIntakeQScale : 0;
  if (extra > 0) {
    const fmRow = q[IX.fm];
    const ffmRow = q[IX.ffm];
    const bRow = q[IX.b];
    const eRow = q[IX.e];
    if (fmRow) fmRow[IX.fm] = (fmRow[IX.fm] ?? 0) + (extra * noise.qFatKgMissingIntake) ** 2;
    if (ffmRow) ffmRow[IX.ffm] = (ffmRow[IX.ffm] ?? 0) + (extra * noise.qLeanKgMissingIntake) ** 2;
    if (bRow) bRow[IX.b] = (bRow[IX.b] ?? 0) + (extra * noise.qOffsetKcalMissingIntake) ** 2;
    if (eRow) eRow[IX.e] = (eRow[IX.e] ?? 0) + (extra * noise.qWaterKgMissingIntake) ** 2;
  }
  return q;
}

export function priorCovariance(noise: EkfNoise = EKF_NOISE): Matrix {
  return diag([
    noise.p0FatKg ** 2,
    noise.p0LeanKg ** 2,
    noise.p0GlycogenKg ** 2,
    noise.p0WaterKg ** 2,
    noise.p0OffsetKcal ** 2,
    noise.p0BiasKg ** 2,
  ]);
}

export function initialState(priors: PersonPriors, firstIntakeKcal: number | null): {
  x: Vector;
  tdeePriorKcal: number;
  activityFactor: number;
} {
  const bf = priors.bodyFatRatio ?? DEFAULT_BODY_FAT_RATIO[priors.sex];
  const activityFactor = priors.activityFactor ?? DEFAULT_ACTIVITY_FACTOR;
  const start = priors.startWeightKg;

  let tissue = start;
  let fm = bf * tissue;
  let ffm = tissue - fm;
  let g = GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN * ffm;
  const tdeeScale = bmrMifflinStJeor(start, priors.heightCm, priors.ageYears, priors.sex) * activityFactor;
  const intakeForGi = firstIntakeKcal ?? tdeeScale;
  let extra = giTargetKg(intakeForGi, tdeeScale);

  for (let pass = 0; pass < 2; pass += 1) {
    g = GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN * ffm;
    extra = giTargetKg(intakeForGi, tdeeScale);
    tissue = start - GLYCOGEN_SCALE_WEIGHT * g - extra;
    fm = bf * tissue;
    ffm = tissue - fm;
  }

  const tdeePriorKcal =
    bmrMifflinStJeor(fm + ffm, priors.heightCm, priors.ageYears, priors.sex) * activityFactor;
  const x = [0, 0, 0, 0, 0, 0];
  x[IX.fm] = Math.max(MIN_FAT_MASS_KG, fm);
  x[IX.ffm] = Math.max(MIN_LEAN_MASS_KG, ffm);
  x[IX.g] = Math.max(0, g);
  x[IX.e] = extra;
  x[IX.b] = 0;
  x[IX.bias] = 0;
  return { x, tdeePriorKcal, activityFactor };
}

export function tdeeGradient(activityFactor: number): number[] {
  const g = [0, 0, 0, 0, 0, 0];
  const dBmr = 10 * activityFactor;
  g[IX.fm] = dBmr;
  g[IX.ffm] = dBmr;
  g[IX.b] = 1;
  return g;
}

export function tissueVariance(p: Matrix): number {
  const p00 = p[IX.fm]?.[IX.fm] ?? 0;
  const p11 = p[IX.ffm]?.[IX.ffm] ?? 0;
  const p01 = p[IX.fm]?.[IX.ffm] ?? 0;
  return Math.max(0, p00 + p11 + 2 * p01);
}
