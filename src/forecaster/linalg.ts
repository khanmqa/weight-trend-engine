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

export function dot(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i += 1) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

export function maxAbsAsymmetry(a: Matrix): number {
  const n = a.length;
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const d = Math.abs((a[i]?.[j] ?? 0) - (a[j]?.[i] ?? 0));
      if (d > max) max = d;
    }
  }
  return max;
}

export function maxAbsEntry(a: Matrix): number {
  let max = 0;
  for (const row of a) {
    for (const v of row) {
      const x = Math.abs(v);
      if (x > max) max = x;
    }
  }
  return max;
}

/**
 * Lower-triangular Cholesky factor, or null if not numerically PSD.
 * `minPivot` is the smallest allowed diagonal before failing.
 */
export function cholesky(a: Matrix, minPivot = 1e-14): Matrix | null {
  const n = a.length;
  const L = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const Li = L[i];
    const ai = a[i];
    if (!Li || !ai) return null;
    for (let j = 0; j <= i; j += 1) {
      const Lj = L[j];
      if (!Lj) return null;
      let s = ai[j] ?? 0;
      for (let k = 0; k < j; k += 1) s -= (Li[k] ?? 0) * (Lj[k] ?? 0);
      if (i === j) {
        if (!(s >= minPivot) || !Number.isFinite(s)) return null;
        Li[j] = Math.sqrt(s);
      } else {
        const diag = Lj[j] ?? 0;
        if (!(Math.abs(diag) >= minPivot)) return null;
        Li[j] = s / diag;
      }
    }
  }
  return L;
}

/**
 * Gauss–Jordan inverse with partial pivoting.
 * Returns null if the matrix is numerically singular.
 */
export function invert(a: Matrix): Matrix | null {
  const n = a.length;
  const aug = zeros(n, 2 * n);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    const gi = aug[i];
    if (!ai || !gi) return null;
    for (let j = 0; j < n; j += 1) gi[j] = ai[j] ?? 0;
    gi[n + i] = 1;
  }
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    let best = Math.abs(aug[col]?.[col] ?? 0);
    for (let r = col + 1; r < n; r += 1) {
      const v = Math.abs(aug[r]?.[col] ?? 0);
      if (v > best) {
        best = v;
        pivot = r;
      }
    }
    if (best < 1e-14) return null;
    if (pivot !== col) {
      const tmp = aug[col];
      const sw = aug[pivot];
      if (!tmp || !sw) return null;
      aug[col] = sw;
      aug[pivot] = tmp;
    }
    const prow = aug[col];
    if (!prow) return null;
    const div = prow[col] ?? 0;
    for (let j = 0; j < 2 * n; j += 1) prow[j] = (prow[j] ?? 0) / div;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const row = aug[r];
      if (!row) return null;
      const f = row[col] ?? 0;
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j += 1) {
        row[j] = (row[j] ?? 0) - f * (prow[j] ?? 0);
      }
    }
  }
  const inv = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const gi = aug[i];
    const oi = inv[i];
    if (!gi || !oi) return null;
    for (let j = 0; j < n; j += 1) oi[j] = gi[n + j] ?? 0;
  }
  return inv;
}

/** Induced 1-norm condition estimate. Infinity if singular. */
export function conditionNumber(a: Matrix): number {
  const inv = invert(a);
  if (inv === null) return Number.POSITIVE_INFINITY;
  const n = a.length;
  let maxA = 0;
  let maxInv = 0;
  for (let i = 0; i < n; i += 1) {
    let ra = 0;
    let ri = 0;
    const ai = a[i];
    const ii = inv[i];
    if (!ai || !ii) continue;
    for (let j = 0; j < n; j += 1) {
      ra += Math.abs(ai[j] ?? 0);
      ri += Math.abs(ii[j] ?? 0);
    }
    if (ra > maxA) maxA = ra;
    if (ri > maxInv) maxInv = ri;
  }
  return maxA * maxInv;
}
