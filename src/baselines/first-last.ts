/**
 * First–last weigh-in delta extrapolated as a constant daily rate
 * (NutriTrack Insights). Whole-window, scale-only.
 */
import { isoDaysBetween } from "../math.js";
import type { BaselineFit, BaselineRequest } from "./types.js";
import {
  deltaAndRates,
  dayOffsetFrom,
  insufficientFit,
  requireRequest,
  scaleOnlyMaintenanceReason,
  weighIns,
} from "./common.js";

export function firstLast(request: BaselineRequest): BaselineFit {
  const { observations } = requireRequest(request);
  const points = weighIns(observations);
  if (points.length < 2) {
    return insufficientFit(
      "firstLast",
      observations,
      "Need at least two weigh-ins for a first–last delta.",
    );
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) {
    return insufficientFit("firstLast", observations, "Need at least two weigh-ins.");
  }
  const span = isoDaysBetween(first.date, last.date);
  const slope = span > 0 ? (last.scaleKg - first.scaleKg) / span : 0;

  const estimates = observations.map((obs) => ({
    date: obs.date,
    estimatedScaleKg: first.scaleKg + slope * dayOffsetFrom(first.date, obs.date),
  }));

  return {
    name: "firstLast",
    estimates,
    ...deltaAndRates(estimates),
    impliedMaintenanceKcal: null,
    identifiability: "insufficient",
    reason: scaleOnlyMaintenanceReason("First–last"),
  };
}
