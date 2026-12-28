/**
 * Point-error metrics. Coverage / calibration / hitting-time remain Phase 5.
 * Pairwise helpers skip nulls on either side (missing weigh-ins, undefined fits).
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

export function intervalCoverage(): never {
  throw new Error("evaluation.metrics.intervalCoverage: not implemented (Phase 5)");
}
