/**
 * Propagate an estimator posterior under a planned intake/activity scenario.
 *
 * Independent of `src/estimator` internals, `src/simulator`, and `src/baselines`.
 * Does not mutate a filter. Planned intake is a control, never 0 kcal.
 */
import { MAX_PATH_WEEKS, MAX_WEIGHT_KG, MIN_WEIGHT_KG } from "../constants.js";
import { assertFinite, assertInRange, isIsoDate } from "../math.js";
import type { PersonPriors } from "../types.js";
import { inspectCovariance } from "./covariance.js";
import { hittingTimeBoth } from "./hitting.js";
import { propagateTrajectories } from "./propagate.js";
import { capHorizon } from "./scenarios.js";
import { STATE_DIM, type EstimateLike, type ForecastFlags, type ForecastPosterior, type ForecastResult, type ForecastScenario } from "./types.js";

export { describeScenario } from "./scenarios.js";
export { FORECAST_NOISE } from "./noise.js";
export {
  FORECAST_HORIZON_DAYS,
  FORECAST_LONG_HORIZON_DAYS,
  FORECAST_MAX_DAYS,
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_METRIC_NAMESPACES,
  FORECAST_METRIC_SCENARIOS,
  FORECAST_PREFIX_DAYS,
  FORECAST_STRESS_HORIZON_DAYS,
  assertNotParameterSelection,
} from "./protocol.js";
export type { ForecastMetricNamespace, ForecastMetricScenarioName } from "./protocol.js";
export { FORECAST_COVARIANCE_LIMITS, inspectCovariance } from "./covariance.js";
export type { CovarianceInspection } from "./covariance.js";
export { bivariateNormalCdf, bivariateNormalSurvival } from "./bivariate.js";
export { NORMAL_QUANTILE, NORMAL_Z, gaussianBands, standardNormalCdf } from "./intervals.js";
export {
  hittingTimeBoth,
  hittingTimeDistribution,
  markovFirstPassageCdf,
  probabilityOnGoalSide,
} from "./hitting.js";
export { GLYCOGEN_SCALE_WEIGHT, observeScale, processStep, tissueMean, tissueVariance } from "./process.js";
export { STATE_DIM, IX } from "./types.js";
export type {
  DateInterval,
  EstimateLike,
  ForecastFlags,
  ForecastIdentifiability,
  ForecastPosterior,
  ForecastResult,
  ForecastScenario,
  ForecastState,
  HittingTimeDistribution,
  HittingTimeMethod,
  ScenarioDescription,
  TrajectoryPoint,
} from "./types.js";

function assertPerson(person: PersonPriors): void {
  if (person.sex !== "female" && person.sex !== "male") {
    throw new Error(`forecast: sex must be "female" or "male"`);
  }
  assertInRange("ageYears", person.ageYears, 14, 90);
  assertInRange("heightCm", person.heightCm, 120, 220);
  assertInRange("startWeightKg", person.startWeightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
  if (person.activityFactor !== undefined) {
    assertInRange("activityFactor", person.activityFactor, 1.0, 2.2);
  }
  if (person.bodyFatRatio !== undefined) {
    assertInRange("bodyFatRatio", person.bodyFatRatio, 0.05, 0.6);
  }
}

export function posteriorFromEstimate(result: EstimateLike, person: PersonPriors): ForecastPosterior {
  const last = result.days[result.days.length - 1];
  if (!last) throw new Error("forecast: estimate has no days");
  return {
    date: last.date,
    state: last.state,
    covariance: last.covariance,
    identifiability: result.identifiability,
    person,
  };
}

function reasonFor(
  flags: ForecastFlags,
  identReason: string,
  truncatedHorizon: boolean,
  covarianceReason: string | null,
): string {
  const parts: string[] = [];
  if (flags.covarianceUnusable) {
    parts.push(
      `Posterior covariance is unusable (${covarianceReason ?? "invalid P"}); mean trajectory is emitted without interval bands and without a point goal date.`,
    );
  } else if (flags.insufficientData) {
    parts.push(identReason);
    parts.push("No single goal date is emitted; 50/80/95 intervals remain.");
  } else {
    parts.push("Tissue trajectory is propagated from the EKF posterior under the planned scenario.");
    parts.push(
      "Goal-date intervals are a lag-1 Markov first-passage approximation, not a calibrated probability.",
    );
  }
  if (truncatedHorizon) {
    parts.push(`Horizon clipped to the ${MAX_PATH_WEEKS}-week cap.`);
  }
  if (flags.goalOmitted) {
    parts.push("No goalKg; hitting-time distribution omitted.");
  }
  return parts.join(" ");
}

/**
 * Open-loop forecast of scale and tissue, plus a tissue hitting-time distribution.
 * Same posterior + scenario ⇒ same result (deterministic; no RNG).
 */
export function forecast(posterior: ForecastPosterior, scenario: ForecastScenario): ForecastResult {
  assertPerson(posterior.person);
  if (!isIsoDate(posterior.date)) {
    throw new Error(`forecast: posterior.date must be YYYY-MM-DD, got ${JSON.stringify(posterior.date)}`);
  }
  if (posterior.covariance.length !== STATE_DIM * STATE_DIM) {
    throw new Error(`forecast: covariance must have length ${STATE_DIM * STATE_DIM}`);
  }
  for (const v of posterior.covariance) assertFinite("covariance", v);
  capHorizon(scenario.horizonDays);
  if (scenario.activityFactor !== undefined) {
    assertInRange("activityFactor", scenario.activityFactor, 1.0, 2.2);
  }
  if (scenario.goalKg !== undefined && scenario.goalKg !== null) {
    assertInRange("goalKg", scenario.goalKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
  }

  const ident = posterior.identifiability;
  const inspection = inspectCovariance(posterior.covariance);
  const ill = ident.flags.illConditioned || !inspection.usable;
  const insufficient = ident.status === "insufficient" || !ident.tissueTrendIdentifiable || ill;
  const propagated = propagateTrajectories(posterior, scenario, {
    insufficientMaintenance: insufficient,
    illConditioned: ident.flags.illConditioned,
  });

  const goalOmitted = scenario.goalKg === undefined || scenario.goalKg === null;
  const emitPoint = !insufficient && !propagated.covarianceUnusable;
  const flags: ForecastFlags = {
    insufficientData: insufficient,
    underReportedIntake: ident.flags.underReportedIntake,
    sparseWeighIns: ident.flags.sparseWeighIns,
    illConditioned: ident.flags.illConditioned,
    missingIntake: ident.flags.missingIntake,
    truncatedHorizon: propagated.truncatedHorizon,
    covarianceUnusable: propagated.covarianceUnusable,
    goalOmitted,
  };

  const hittingPair =
    goalOmitted || scenario.goalKg === undefined || scenario.goalKg === null
      ? null
      : hittingTimeBoth({
          originDate: posterior.date,
          originTissueKg: propagated.originTissueKg,
          originTissueSd: propagated.originTissueSd,
          tissue: propagated.tissue,
          goalKg: scenario.goalKg,
          emitPoint,
          lag1Rho: propagated.tissueLag1Rho,
        });

  return {
    originDate: posterior.date,
    horizonDays: propagated.horizonDays,
    tissue: propagated.tissue,
    scale: propagated.scale,
    hitting: hittingPair?.markov ?? null,
    hittingOccupancy: hittingPair?.occupancy ?? null,
    identifiable: emitPoint,
    flags,
    reason: reasonFor(flags, ident.reason, propagated.truncatedHorizon, propagated.covarianceReason),
  };
}
