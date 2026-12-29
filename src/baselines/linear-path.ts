/**
 * Constant-rate goal path (NutriTrack `buildGoalPath` math).
 * Does not read weigh-ins or logged kcal. Planner, not an identifier of TDEE.
 */
import { isoDaysBetween } from "../math.js";
import type { BaselineFit, BaselineRequest } from "./types.js";
import { deltaAndRates, insufficientFit, requireRequest } from "./common.js";
import { linearExpectedKg } from "./nutritrack-math.js";

export function linearPath(request: BaselineRequest): BaselineFit {
  const { observations, priors } = requireRequest(request);
  if (observations.length === 0) {
    return insufficientFit("linearPath", observations, "No observations.");
  }
  const rate = priors.rateKgPerWeek;
  const goal = priors.goalKg;
  if (rate === undefined || rate === null || rate < 0.05 || goal === undefined || goal === null) {
    return insufficientFit(
      "linearPath",
      observations,
      "Linear path needs a goal kg and a rate ≥ 0.05 kg/week.",
    );
  }

  const startDate = observations[0]!.date;
  const estimates = observations.map((obs) => {
    const week = isoDaysBetween(startDate, obs.date) / 7;
    return {
      date: obs.date,
      estimatedScaleKg: linearExpectedKg(priors.startWeightKg, goal, rate, week),
    };
  });

  return {
    name: "linearPath",
    estimates,
    ...deltaAndRates(estimates),
    impliedMaintenanceKcal: null,
    identifiability: "insufficient",
    reason:
      "Linear path uses the requested rate and start weight; it does not identify maintenance from observations.",
  };
}
