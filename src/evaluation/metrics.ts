/**
 * Point-error and interval-coverage metrics.
 * Pairwise helpers skip nulls on either side (missing weigh-ins, undefined fits).
 * `evaluate()` leaderboard remains a later-phase stub.
 */

function pairedErrors(
  predicted: readonly (number | null)[],
  observed: readonly (number | null)[],
): number[] {
  const n = Math.min(predicted.length, observed.length);
  const errors: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = predicted[i];
    const o = observed[i];
    if (p === null || p === undefined || o === null || o === undefined) continue;
    errors.push(p - o);
  }
  return errors;
}

export function rmse(
  predicted: readonly (number | null)[],
  observed: readonly (number | null)[],
): number | null {
  const errors = pairedErrors(predicted, observed);
  if (errors.length === 0) return null;
  let sumSq = 0;
  for (const error of errors) sumSq += error * error;
  return Math.sqrt(sumSq / errors.length);
}

export function mae(
  predicted: readonly (number | null)[],
  observed: readonly (number | null)[],
): number | null {
  const errors = pairedErrors(predicted, observed);
  if (errors.length === 0) return null;
  let sum = 0;
  for (const error of errors) sum += Math.abs(error);
  return sum / errors.length;
}

/**
 * Fraction of paired points with lo ≤ observed ≤ hi.
 * Skips a triple when any side is null. Null if nothing paired.
 *
 * Use this for **daily tissue/scale** bands. Goal-date interval coverage is
 * the same math on hitting-time days — call `dateIntervalCoverage` so the
 * two metrics stay distinct in tables.
 */
export function intervalCoverage(
  lo: readonly (number | null)[],
  hi: readonly (number | null)[],
  observed: readonly (number | null)[],
): number | null {
  const n = Math.min(lo.length, hi.length, observed.length);
  let inside = 0;
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const a = lo[i];
    const b = hi[i];
    const o = observed[i];
    if (a === null || a === undefined || b === null || b === undefined) continue;
    if (o === null || o === undefined) continue;
    count += 1;
    if (o >= a && o <= b) inside += 1;
  }
  if (count === 0) return null;
  return inside / count;
}

/**
 * Coverage of a hitting time (civil days) by a date interval.
 *
 * Named separately so daily tissue coverage is never reported as if it were
 * a completion-date probability. A null bound is treated as open (±∞), which
 * is how truncated hitting-time intervals are stored (`hiDays = null` means
 * the quantile never crossed inside the horizon). A pair with **both** bounds
 * null is skipped (uninformative). Observed nulls are skipped.
 */
export function dateIntervalCoverage(
  loDays: readonly (number | null)[],
  hiDays: readonly (number | null)[],
  observedDays: readonly (number | null)[],
): number | null {
  const n = Math.min(loDays.length, hiDays.length, observedDays.length);
  let inside = 0;
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const a = loDays[i];
    const b = hiDays[i];
    const o = observedDays[i];
    if (o === null || o === undefined) continue;
    if ((a === null || a === undefined) && (b === null || b === undefined)) continue;
    count += 1;
    const loOk = a === null || a === undefined || o >= a;
    const hiOk = b === null || b === undefined || o <= b;
    if (loOk && hiOk) inside += 1;
  }
  if (count === 0) return null;
  return inside / count;
}

export interface EqualTailedBands {
  lo50: number | null;
  hi50: number | null;
  lo80: number | null;
  hi80: number | null;
  lo95: number | null;
  hi95: number | null;
}

export interface CoverageByLevel {
  coverage50: number | null;
  coverage80: number | null;
  coverage95: number | null;
  n: number;
}

/**
 * Daily (or per-point) 50/80/95 coverage against paired observations.
 * `n` is the number of complete triples at the 80% level (skips null bands).
 */
export function coverageByLevel(
  predicted: readonly EqualTailedBands[],
  observed: readonly (number | null)[],
): CoverageByLevel {
  const n = Math.min(predicted.length, observed.length);
  const lo50: (number | null)[] = [];
  const hi50: (number | null)[] = [];
  const lo80: (number | null)[] = [];
  const hi80: (number | null)[] = [];
  const lo95: (number | null)[] = [];
  const hi95: (number | null)[] = [];
  const obs: (number | null)[] = [];
  let n80 = 0;
  for (let i = 0; i < n; i += 1) {
    const p = predicted[i];
    const o = observed[i] ?? null;
    if (!p) continue;
    lo50.push(p.lo50);
    hi50.push(p.hi50);
    lo80.push(p.lo80);
    hi80.push(p.hi80);
    lo95.push(p.lo95);
    hi95.push(p.hi95);
    obs.push(o);
    if (p.lo80 !== null && p.hi80 !== null && o !== null) n80 += 1;
  }
  return {
    coverage50: intervalCoverage(lo50, hi50, obs),
    coverage80: intervalCoverage(lo80, hi80, obs),
    coverage95: intervalCoverage(lo95, hi95, obs),
    n: n80,
  };
}
