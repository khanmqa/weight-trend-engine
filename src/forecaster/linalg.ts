/** 6×6 dense helpers for open-loop covariance propagation. Independent of the estimator module. */

export type Matrix = number[][];
export type Vector = number[];

export function zeros(rows: number, cols: number): Matrix {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0));
}

export function addMat(a: Matrix, b: Matrix): Matrix {
  const n = a.length;
  const m = a[0]?.length ?? 0;
  const out = zeros(n, m);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    const bi = b[i];
    const oi = out[i];
    if (!ai || !bi || !oi) continue;
    for (let j = 0; j < m; j += 1) oi[j] = (ai[j] ?? 0) + (bi[j] ?? 0);
  }
  return out;
}

export function scaleMat(a: Matrix, s: number): Matrix {
  return a.map((row) => row.map((v) => v * s));
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  const n = a.length;
  const p = b[0]?.length ?? 0;
  const kMax = a[0]?.length ?? 0;
  const out = zeros(n, p);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    const oi = out[i];
    if (!ai || !oi) continue;
    for (let k = 0; k < kMax; k += 1) {
      const aik = ai[k] ?? 0;
      const bk = b[k];
      if (!bk) continue;
      for (let j = 0; j < p; j += 1) oi[j] = (oi[j] ?? 0) + aik * (bk[j] ?? 0);
    }
  }
  return out;
}

export function multiplyVec(a: Matrix, x: readonly number[]): Vector {
  const n = a.length;
  const out = Array.from({ length: n }, () => 0);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    if (!ai) continue;
    let s = 0;
    for (let j = 0; j < ai.length; j += 1) s += (ai[j] ?? 0) * (x[j] ?? 0);
    out[i] = s;
  }
  return out;
}

export function transpose(a: Matrix): Matrix {
  const n = a.length;
  const m = a[0]?.length ?? 0;
  const out = zeros(m, n);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    if (!ai) continue;
    for (let j = 0; j < m; j += 1) {
      const oj = out[j];
      if (oj) oj[i] = ai[j] ?? 0;
    }
  }
  return out;
}

export function symmetrize(a: Matrix): Matrix {
  const n = a.length;
  const out = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const oi = out[i];
    const ai = a[i];
    if (!oi || !ai) continue;
    for (let j = 0; j < n; j += 1) {
      oi[j] = 0.5 * ((ai[j] ?? 0) + (a[j]?.[i] ?? 0));
    }
  }
  return out;
}

export function diag(values: readonly number[]): Matrix {
  const n = values.length;
  const a = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const row = a[i];
    if (row) row[i] = values[i] ?? 0;
  }
  return a;
}

export function reshape(values: readonly number[], n: number): Matrix {
  if (values.length !== n * n) {
    throw new Error(`forecast: covariance must have length ${n * n}, got ${values.length}`);
  }
  const a = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const row = a[i];
    if (!row) continue;
    for (let j = 0; j < n; j += 1) row[j] = values[i * n + j] ?? 0;
  }
  return a;
}

export function quadForm(row: readonly number[], p: Matrix): number {
  const tmp = multiplyVec(p, row);
  let s = 0;
  for (let i = 0; i < row.length; i += 1) s += (row[i] ?? 0) * (tmp[i] ?? 0);
  return s;
}
