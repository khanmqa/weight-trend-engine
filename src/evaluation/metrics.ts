/**
 * Point-error and interval-coverage metrics.
 * Pairwise helpers skip nulls on either side (missing weigh-ins, undefined fits).
 *
 * Daily tissue/scale coverage (`intervalCoverage`, `coverageByLevel`) and
 * goal-date coverage are **separate**. Truncated date intervals are
 * censored/inconclusive in `dateCoverageByLevel` — not coverage successes.
 * The older `dateIntervalCoverage` helper still treats a null bound as open
 * (±∞) so Phase 5 tables remain reproducible; do not use it for Phase 6 claims.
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

/** Mean signed error (prediction − truth). Null if nothing paired. */
export function bias(
  predicted: readonly (number | null)[],
  observed: readonly (number | null)[],
): number | null {
  const errors = pairedErrors(predicted, observed);
  if (errors.length === 0) return null;
  let sum = 0;
  for (const error of errors) sum += error;
  return sum / errors.length;
}

export function pairedCount(
  predicted: readonly (number | null)[],
  observed: readonly (number | null)[],
): number {
  return pairedErrors(predicted, observed).length;
}

/**
 * Mean (hi − lo) over pairs where both bounds are finite.
 * Null bands and one-sided intervals are skipped (they have no width).
 */
export function meanIntervalWidth(
  lo: readonly (number | null)[],
  hi: readonly (number | null)[],
): number | null {
  const n = Math.min(lo.length, hi.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    const a = lo[i];
    const b = hi[i];
    if (a === null || a === undefined || b === null || b === undefined) continue;
    sum += b - a;
    count += 1;
  }
  if (count === 0) return null;
  return sum / count;
}

/**
 * Fraction of paired points with lo ≤ observed ≤ hi.
 * Skips a triple when any side is null. Null if nothing paired.
 *
 * Use this for **daily tissue/scale** bands. Goal-date interval coverage is
 * a different metric — use `dateCoverageByLevel` (Phase 6) or the legacy
 * `dateIntervalCoverage` helper.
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
 * Coverage of a hitting time (civil days) by a date interval, treating a
 * null bound as open (±∞). **Not** the Phase 6 claim metric: truncated
 * intervals counted as covering are a weak check. Prefer `dateCoverageByLevel`.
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
  meanWidth50: number | null;
  meanWidth80: number | null;
  meanWidth95: number | null;
}

/**
 * Daily (or per-point) 50/80/95 coverage against paired observations,
 * with mean finite-interval width at each level.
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
    meanWidth50: meanIntervalWidth(lo50, hi50),
    meanWidth80: meanIntervalWidth(lo80, hi80),
    meanWidth95: meanIntervalWidth(lo95, hi95),
  };
}

export type DateIntervalVerdict = "inside" | "outside" | "censored" | "inconclusive";

/**
 * Score one goal-date interval against a true hitting time.
 *
 * - No observed crossing → `inconclusive` (truth censored by the sim window).
 * - Both bounds null → `inconclusive` (uninformative; not a one-sided interval).
 * - One bound null (truncated / open) → `censored`, **not** a coverage success.
 * - Finite interval containing the observation → `inside`.
 * - Finite interval missing the observation → `outside`.
 */
export function dateIntervalVerdict(
  loDays: number | null,
  hiDays: number | null,
  observedDays: number | null,
): DateIntervalVerdict {
  if (observedDays === null || observedDays === undefined) return "inconclusive";
  const loMissing = loDays === null || loDays === undefined;
  const hiMissing = hiDays === null || hiDays === undefined;
  if (loMissing && hiMissing) return "inconclusive";
  if (loMissing || hiMissing) return "censored";
  if (observedDays >= loDays && observedDays <= hiDays) return "inside";
  return "outside";
}

export interface DateCoverageLevel {
  /** inside / (inside + outside). Null when there are no finite scored intervals. */
  coverage: number | null;
  nInside: number;
  nOutside: number;
  nCensored: number;
  nInconclusive: number;
  nFinite: number;
  meanWidthDays: number | null;
}

export interface DateCoverageReport {
  level50: DateCoverageLevel;
  level80: DateCoverageLevel;
  level95: DateCoverageLevel;
  nObserved: number;
}

export interface DateIntervalPair {
  loDays: number | null;
  hiDays: number | null;
}

function emptyDateLevel(): DateCoverageLevel {
  return {
    coverage: null,
    nInside: 0,
    nOutside: 0,
    nCensored: 0,
    nInconclusive: 0,
    nFinite: 0,
    meanWidthDays: null,
  };
}

function scoreDateLevel(
  intervals: readonly DateIntervalPair[],
  observedDays: readonly (number | null)[],
): DateCoverageLevel {
  const n = Math.min(intervals.length, observedDays.length);
  let nInside = 0;
  let nOutside = 0;
  let nCensored = 0;
  let nInconclusive = 0;
  let widthSum = 0;
  let widthCount = 0;
  for (let i = 0; i < n; i += 1) {
    const interval = intervals[i];
    if (!interval) continue;
    const o = observedDays[i] ?? null;
    const verdict = dateIntervalVerdict(interval.loDays, interval.hiDays, o);
    if (verdict === "inside") nInside += 1;
    else if (verdict === "outside") nOutside += 1;
    else if (verdict === "censored") nCensored += 1;
    else nInconclusive += 1;
    if (
      interval.loDays !== null &&
      interval.loDays !== undefined &&
      interval.hiDays !== null &&
      interval.hiDays !== undefined
    ) {
      widthSum += interval.hiDays - interval.loDays;
      widthCount += 1;
    }
  }
  const nFinite = nInside + nOutside;
  return {
    coverage: nFinite === 0 ? null : nInside / nFinite,
    nInside,
    nOutside,
    nCensored,
    nInconclusive,
    nFinite,
    meanWidthDays: widthCount === 0 ? null : widthSum / widthCount,
  };
}

/**
 * Goal-date 50/80/95 coverage with truncated intervals **censored**.
 * Coverage is inside/(inside+outside) over finite intervals only.
 * Do not mix this with daily tissue `coverageByLevel`.
 */
export function dateCoverageByLevel(
  level50: readonly DateIntervalPair[],
  level80: readonly DateIntervalPair[],
  level95: readonly DateIntervalPair[],
  observedDays: readonly (number | null)[],
): DateCoverageReport {
  let nObserved = 0;
  for (const o of observedDays) {
    if (o !== null && o !== undefined) nObserved += 1;
  }
  return {
    level50: level50.length === 0 ? emptyDateLevel() : scoreDateLevel(level50, observedDays),
    level80: level80.length === 0 ? emptyDateLevel() : scoreDateLevel(level80, observedDays),
    level95: level95.length === 0 ? emptyDateLevel() : scoreDateLevel(level95, observedDays),
    nObserved,
  };
}

/** Φ^{-1}((1+p)/2) for equal-tailed Gaussian bands. Same values as the forecaster. */
export const EVALUATION_NORMAL_Z = {
  50: 0.6744897501960817,
  80: 1.2815515655446004,
  95: 1.959963984540054,
} as const;

export function gaussianBandsFromSd(mean: number, sd: number): EqualTailedBands {
  const s = Math.max(0, sd);
  return {
    lo50: mean - EVALUATION_NORMAL_Z[50] * s,
    hi50: mean + EVALUATION_NORMAL_Z[50] * s,
    lo80: mean - EVALUATION_NORMAL_Z[80] * s,
    hi80: mean + EVALUATION_NORMAL_Z[80] * s,
    lo95: mean - EVALUATION_NORMAL_Z[95] * s,
    hi95: mean + EVALUATION_NORMAL_Z[95] * s,
  };
}
