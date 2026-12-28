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
