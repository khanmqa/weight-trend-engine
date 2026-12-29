/**
 * Ordinary least squares of observed scale vs civil day index.
 * Whole-window retrospective fit (not a causal filter). Scale-only.
 */
import { isoDayIndex, ordinaryLeastSquares } from "../math.js";
import type { BaselineFit, BaselineRequest } from "./types.js";
import {
  deltaAndRates,
  insufficientFit,
  requireRequest,
  scaleOnlyMaintenanceReason,
  weighIns,
} from "./common.js";

export function linearRegression(request: BaselineRequest): BaselineFit {
  const { observations } = requireRequest(request);
  const points = weighIns(observations);
  if (points.length < 2) {
    return insufficientFit(
      "linearRegression",
      observations,
      "Need at least two weigh-ins for linear regression.",
    );
  }
  const origin = isoDayIndex(points[0]!.date);
  const x = points.map((p) => isoDayIndex(p.date) - origin);
  const y = points.map((p) => p.scaleKg);
  const ols = ordinaryLeastSquares(x, y);
  if (ols === null) {
    return insufficientFit(
      "linearRegression",
      observations,
      "OLS is degenerate (weigh-ins share a single day index).",
    );
  }

  const estimates = observations.map((obs) => ({
    date: obs.date,
    estimatedScaleKg: ols.intercept + ols.slope * (isoDayIndex(obs.date) - origin),
  }));

  return {
    name: "linearRegression",
    estimates,
    ...deltaAndRates(estimates),
    impliedMaintenanceKcal: null,
    identifiability: "insufficient",
    reason: scaleOnlyMaintenanceReason("Linear regression"),
  };
}
