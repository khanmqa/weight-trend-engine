/**
 * Extended Kalman filter + optional Rauch–Tung–Striebel smoother.
 * Deterministic recursive filter with documented Q/R — not ML training.
 */
import {
  addMat,
  addVec,
  copyMat,
  copyVec,
  identity,
  invert,
  multiply,
  multiplyVec,
  outer,
  quadForm,
  scaleMat,
  subMat,
  symmetrize,
  transpose,
  type Matrix,
  type Vector,
} from "./matrix.js";
import { EKF_NOISE, type EkfNoise } from "./noise.js";
import {
  clampState,
  observeScale,
  observationRow,
  processJacobian,
  processNoiseQ,
} from "./process.js";
import { STATE_DIM, type ProcessControl } from "./types.js";

export interface EkfPredictResult {
  x: Vector;
  P: Matrix;
  F: Matrix;
}

export interface EkfUpdateResult {
  x: Vector;
  P: Matrix;
  innovation: number;
  innovationSd: number;
}

export function ekfPredict(
  x: readonly number[],
  P: Matrix,
  u: ProcessControl,
  noise: EkfNoise = EKF_NOISE,
): EkfPredictResult {
  const { xNext, F } = processJacobian(x, u);
  const q = processNoiseQ(u, noise);
  const fp = multiply(F, P);
  const pPred = addMat(multiply(fp, transpose(F)), q);
  return { x: clampState(xNext), P: symmetrize(pPred), F };
}

export function ekfUpdate(
  x: readonly number[],
  P: Matrix,
  scaleKg: number,
  rScaleKg: number = EKF_NOISE.rScaleKg,
): EkfUpdateResult {
  const hRow = observationRow();
  const hx = observeScale(x);
  const innovation = scaleKg - hx;
  const s = quadForm(hRow, P) + rScaleKg * rScaleKg;
  if (!(s > 1e-12)) {
    return { x: copyVec(x), P: copyMat(P), innovation, innovationSd: Math.sqrt(Math.max(s, 0)) };
  }
  const pHt = multiplyVec(P, hRow);
  const k = pHt.map((v) => v / s);
  const xNew = clampState(addVec(x, k.map((ki) => ki * innovation)));
  const iKh = identity(STATE_DIM);
  const kH = outer(k, hRow);
  for (let i = 0; i < STATE_DIM; i += 1) {
    const row = iKh[i];
    const kh = kH[i];
    if (!row || !kh) continue;
    for (let j = 0; j < STATE_DIM; j += 1) {
      row[j] = (row[j] ?? 0) - (kh[j] ?? 0);
    }
  }
  const iKhT = transpose(iKh);
  const joseph = addMat(multiply(multiply(iKh, P), iKhT), scaleMat(outer(k, k), rScaleKg * rScaleKg));
  return {
    x: xNew,
    P: symmetrize(joseph),
    innovation,
    innovationSd: Math.sqrt(s),
  };
}

export interface FilterStore {
  xFilt: Vector;
  pFilt: Matrix;
  xPred: Vector;
  pPred: Matrix;
  F: Matrix | null;
  updated: boolean;
}

/**
 * RTS smoother. `stores[k].F` is the Jacobian of the predict from k → k+1
 * (stored on day k). Day 0 has F = null (prior).
 */
export function rtsSmooth(stores: FilterStore[]): { x: Vector; P: Matrix }[] {
  const n = stores.length;
  if (n === 0) return [];
  const last = stores[n - 1];
  if (!last) return [];
  const out: { x: Vector; P: Matrix }[] = Array.from({ length: n }, () => ({
    x: copyVec(last.xFilt),
    P: copyMat(last.pFilt),
  }));
  out[n - 1] = { x: copyVec(last.xFilt), P: copyMat(last.pFilt) };

  for (let k = n - 2; k >= 0; k -= 1) {
    const cur = stores[k];
    const smoothNext = out[k + 1];
    if (!cur || !smoothNext) continue;
    const F = cur.F;
    if (!F) {
      out[k] = { x: copyVec(cur.xFilt), P: copyMat(cur.pFilt) };
      continue;
    }
    // cur.pPred / cur.xPred / cur.F are the predict from k → k+1 (P_{k+1|k}).
    const pPredInv = invert(cur.pPred);
    if (pPredInv === null) {
      out[k] = { x: copyVec(cur.xFilt), P: copyMat(cur.pFilt) };
      continue;
    }
    const c = multiply(multiply(cur.pFilt, transpose(F)), pPredInv);
    const dx = smoothNext.x.map((v, i) => v - (cur.xPred[i] ?? 0));
    const xS = addVec(cur.xFilt, multiplyVec(c, dx));
    const dP = subMat(smoothNext.P, cur.pPred);
    const pS = addMat(cur.pFilt, multiply(multiply(c, dP), transpose(c)));
    out[k] = { x: clampState(xS), P: symmetrize(pS) };
  }
  return out;
}
