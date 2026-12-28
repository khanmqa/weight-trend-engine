/**
 * Trailing 7-day moving average of observed scale, with last-value persistence
 * when a window is empty (missed weigh-ins). Scale-only: no TDEE claim.
 */
import { isoDaysBetween, mean } from "../math.js";
import type { BaselineFit, BaselineRequest } from "./types.js";
import {
  deltaAndRates,
  insufficientFit,
  requireRequest,
  scaleOnlyMaintenanceReason,
} from "./common.js";

export const MOVING_AVERAGE_WINDOW_DAYS = 7;

export function movingAverage(request: BaselineRequest): BaselineFit {
  const { observations } = requireRequest(request);
  if (observations.length === 0) {
    return insufficientFit("movingAverage", observations, "No observations.");
  }

  let lastMa: number | null = null;
  const estimates = observations.map((obs) => {
    const window: number[] = [];
    for (const other of observations) {
      if (other.scaleKg === null) continue;
      const delta = isoDaysBetween(other.date, obs.date);
      if (delta >= 0 && delta < MOVING_AVERAGE_WINDOW_DAYS) {
        window.push(other.scaleKg);
      }
    }
    const estimatedScaleKg = window.length > 0 ? mean(window) : lastMa;
    if (estimatedScaleKg !== null) lastMa = estimatedScaleKg;
    return { date: obs.date, estimatedScaleKg };
  });

  const defined = estimates.some((e) => e.estimatedScaleKg !== null);
  if (!defined) {
    return insufficientFit(
      "movingAverage",
      observations,
      "No weigh-ins in the series; 7-day moving average is undefined.",
    );
  }

  return {
    name: "movingAverage",
    estimates,
    ...deltaAndRates(estimates),
    impliedMaintenanceKcal: null,
    identifiability: "insufficient",
    reason: scaleOnlyMaintenanceReason("7-day moving average"),
  };
}
