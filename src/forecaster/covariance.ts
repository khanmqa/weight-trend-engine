/**
 * Validate a posterior covariance before open-loop propagation.
 * Independent of `src/estimator` (duplicated linear algebra only).
 *
 * Invalid P must not be turned into Gaussian bands: a non-symmetric, non-PSD,
 * or ill-conditioned matrix can yield tiny fake SDs.
 */
import {
  cholesky,
  conditionNumber,
  maxAbsAsymmetry,
  maxAbsEntry,
  reshape,
  symmetrize,
  type Matrix,
} from "./linalg.js";
import { STATE_DIM } from "./types.js";

export const FORECAST_COVARIANCE_LIMITS = {
  /** Absolute |P_ij − P_ji| allowed before declaring not symmetric. */
  maxAsymmetry: 1e-8,
  /** 1-norm condition; matches Phase 4 `maxCovarianceCondition`. */
  maxConditionNumber: 1e8,
  /** Smallest Cholesky diagonal accepted as numerically PSD. */
  choleskyMinPivot: 1e-14,
} as const;

export interface CovarianceInspection {
  finite: boolean;
  lengthOk: boolean;
  symmetric: boolean;
  positiveSemidefinite: boolean;
  conditionNumber: number;
  usable: boolean;
  reason: string | null;
}

function fail(partial: Partial<CovarianceInspection>, reason: string): CovarianceInspection {
  return {
    finite: partial.finite ?? false,
    lengthOk: partial.lengthOk ?? false,
    symmetric: partial.symmetric ?? false,
    positiveSemidefinite: partial.positiveSemidefinite ?? false,
    conditionNumber: partial.conditionNumber ?? Number.POSITIVE_INFINITY,
    usable: false,
    reason,
  };
}

export function inspectCovariance(
  values: readonly number[],
  dim = STATE_DIM,
): CovarianceInspection {
  if (values.length !== dim * dim) {
    return fail({ lengthOk: false }, `covariance length ${values.length} is not ${dim}×${dim}`);
  }
  for (const v of values) {
    if (!Number.isFinite(v)) {
      return fail({ lengthOk: true, finite: false }, "covariance has a non-finite entry");
    }
  }
  const P = reshape(values, dim);
  const scale = Math.max(1, maxAbsEntry(P));
  const asym = maxAbsAsymmetry(P);
  const symmetric = asym <= FORECAST_COVARIANCE_LIMITS.maxAsymmetry * scale;
  const S = symmetrize(P);
  const psd = cholesky(S, FORECAST_COVARIANCE_LIMITS.choleskyMinPivot) !== null;
  const cond = conditionNumber(S);
  const wellConditioned = Number.isFinite(cond) && cond <= FORECAST_COVARIANCE_LIMITS.maxConditionNumber;

  if (!symmetric) {
    return fail(
      { lengthOk: true, finite: true, symmetric: false, positiveSemidefinite: psd, conditionNumber: cond },
      "covariance is not symmetric",
    );
  }
  if (!psd) {
    return fail(
      { lengthOk: true, finite: true, symmetric: true, positiveSemidefinite: false, conditionNumber: cond },
      "covariance is not positive semidefinite",
    );
  }
  if (!wellConditioned) {
    return fail(
      { lengthOk: true, finite: true, symmetric: true, positiveSemidefinite: true, conditionNumber: cond },
      "covariance is ill-conditioned",
    );
  }
  return {
    finite: true,
    lengthOk: true,
    symmetric: true,
    positiveSemidefinite: true,
    conditionNumber: cond,
    usable: true,
    reason: null,
  };
}

export function flatten(a: Matrix): number[] {
  const out: number[] = [];
  for (const row of a) out.push(...row);
  return out;
}
