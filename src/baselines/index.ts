export { firstLast } from "./first-last.js";
export { linearPath } from "./linear-path.js";
export { linearRegression } from "./linear-regression.js";
export { MOVING_AVERAGE_WINDOW_DAYS, movingAverage } from "./moving-average.js";
export { naiveEnergy } from "./naive-energy.js";
export {
  dailyEnergyAdjustmentKcal,
  firstLastDeltaKg,
  linearExpectedKg,
  linearPathWeeks,
  naiveEnergyDeltaKg,
  tdeePriorKcal,
} from "./nutritrack-math.js";
export type { GoalKind } from "./nutritrack-math.js";
export {
  BASELINE_EVAL_PERSON,
  BASELINE_METRIC_DAYS,
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_METRIC_SCENARIOS,
  BASELINE_PREDICTORS,
  assertNotParameterSelection,
  baselineEvalConfig,
  priorsFromConfig,
  priorsFromResolved,
} from "./protocol.js";
export type { BaselineMetricNamespace, BaselineMetricScenarioName } from "./protocol.js";
export { scoreFit, scoreSeries, truthFromSeries } from "./score.js";
export type {
  BaselineDayEstimate,
  BaselineFit,
  BaselinePredictor,
  BaselinePriors,
  BaselineRequest,
  BaselineScore,
  BaselineTruth,
} from "./types.js";
