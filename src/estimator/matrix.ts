/** Small dense linear algebra for the 6-state EKF. Row-major nested arrays. */

export type Matrix = number[][];
export type Vector = number[];

export function zeros(rows: number, cols: number): Matrix {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0));
}

export function zerosVec(n: number): Vector {
  return Array.from({ length: n }, () => 0);
}

export function identity(n: number): Matrix {
  const a = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const row = a[i];
    if (row) row[i] = 1;
  }
  return a;
}

export function copyMat(a: Matrix): Matrix {
  return a.map((row) => row.slice());
}

export function copyVec(x: readonly number[]): Vector {
  return x.slice();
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
    for (let j = 0; j < m; j += 1) {
      oi[j] = (ai[j] ?? 0) + (bi[j] ?? 0);
    }
  }
  return out;
}

export function subMat(a: Matrix, b: Matrix): Matrix {
  const n = a.length;
  const m = a[0]?.length ?? 0;
  const out = zeros(n, m);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    const bi = b[i];
    const oi = out[i];
    if (!ai || !bi || !oi) continue;
    for (let j = 0; j < m; j += 1) {
      oi[j] = (ai[j] ?? 0) - (bi[j] ?? 0);
    }
  }
  return out;
}

export function addVec(a: readonly number[], b: readonly number[]): Vector {
  return a.map((v, i) => v + (b[i] ?? 0));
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
      for (let j = 0; j < p; j += 1) {
        oi[j] = (oi[j] ?? 0) + aik * (bk[j] ?? 0);
      }
    }
  }
  return out;
}

export function multiplyVec(a: Matrix, x: readonly number[]): Vector {
  const n = a.length;
  const out = zerosVec(n);
  for (let i = 0; i < n; i += 1) {
    const ai = a[i];
    if (!ai) continue;
    let s = 0;
    for (let j = 0; j < ai.length; j += 1) {
      s += (ai[j] ?? 0) * (x[j] ?? 0);
    }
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

/** u vᵀ */
export function outer(u: readonly number[], v: readonly number[]): Matrix {
  const n = u.length;
  const m = v.length;
  const out = zeros(n, m);
  for (let i = 0; i < n; i += 1) {
    const oi = out[i];
    const ui = u[i] ?? 0;
    if (!oi) continue;
    for (let j = 0; j < m; j += 1) {
      oi[j] = ui * (v[j] ?? 0);
    }
  }
  return out;
}

export function quadForm(row: readonly number[], p: Matrix): number {
  const tmp = multiplyVec(p, row);
  let s = 0;
  for (let i = 0; i < row.length; i += 1) s += (row[i] ?? 0) * (tmp[i] ?? 0);
  return s;
}

export function symmetrize(a: Matrix): Matrix {
  const n = a.length;
  const out = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const oi = out[i];
    const ai = a[i];
    if (!oi || !ai) continue;
    for (let j = 0; j < n; j += 1) {
      const aji = a[j]?.[i] ?? 0;
      oi[j] = 0.5 * ((ai[j] ?? 0) + aji);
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

export function flatten(a: Matrix): number[] {
  const out: number[] = [];
  for (const row of a) out.push(...row);
  return out;
}

export function reshape(values: readonly number[], n: number): Matrix {
  const a = zeros(n, n);
  for (let i = 0; i < n; i += 1) {
    const row = a[i];
    if (!row) continue;
    for (let j = 0; j < n; j += 1) {
      row[j] = values[i * n + j] ?? 0;
    }
  }
  return a;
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

/** Frobenius-based 1-norm condition estimate from max/min |diag| after invert attempt. */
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
