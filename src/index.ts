export {
  ACTIVITY_FACTORS,
  CALORIE_FLOOR_KCAL,
  DEFAULT_ACTIVITY_FACTOR,
  DEFAULT_BODY_FAT_RATIO,
  FORBES_C_KG,
  HOLD_OUT_SCENARIOS,
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
  KCAL_PER_KG_NAIVE,
  MAX_PATH_WEEKS,
  SEED_NAMESPACES,
  SEED_NAMESPACE_TAG,
  TUNING_SCENARIOS,
  WATER_PER_KG_GLYCOGEN,
  namespacedSeed,
  seedNamespaceOf,
} from "./constants.js";
export type { ActivityLevel, SeedNamespace } from "./constants.js";

export {
  addIsoDays,
  bmrMifflinStJeor,
  compareIso,
  forbesLeanFraction,
  isIsoDate,
  isoDayIndex,
  isoDaysBetween,
  mean,
  meanAbsoluteError,
  ordinaryLeastSquares,
  partitionTissueDelta,
  rootMeanSquareError,
  roundTo,
  tissueEnergyDensityKcalPerKg,
} from "./math.js";

export {
  PRESET_NAMES,
  QUIET_KNOBS,
  SCENARIO_PRESETS,
  simulatePerson,
  simulatePopulation,
} from "./simulator/index.js";

export {
  EKF_NOISE,
  IDENTIFIABILITY_THRESHOLDS,
  IX,
  STATE_DIM,
  checkIdentifiability,
  estimate,
} from "./estimator/index.js";
export type {
  EstimateConfig,
  EstimatorDay,
  EstimatorResult,
  EstimatorState,
  IdentifiabilityFlags,
  IdentifiabilityReport,
} from "./estimator/index.js";
export { forecast } from "./forecaster/index.js";
export {
  diagnoseLoggedIntakeIdentifiability,
  evaluate,
  intervalCoverage,
  mae,
  rmse,
} from "./evaluation/index.js";
export type { MaintenanceIdentifiabilityReport } from "./evaluation/index.js";
export {
  BASELINE_EVAL_PERSON,
  BASELINE_METRIC_DAYS,
  BASELINE_METRIC_LOCAL_SEEDS,
  BASELINE_METRIC_NAMESPACES,
  BASELINE_METRIC_SCENARIOS,
  BASELINE_PREDICTORS,
  MOVING_AVERAGE_WINDOW_DAYS,
  assertNotParameterSelection,
  baselineEvalConfig,
  dailyEnergyAdjustmentKcal,
  firstLast,
  firstLastDeltaKg,
  linearExpectedKg,
  linearPath,
  linearPathWeeks,
  linearRegression,
  movingAverage,
  naiveEnergy,
  naiveEnergyDeltaKg,
  priorsFromConfig,
  priorsFromResolved,
  scoreFit,
  scoreSeries,
  tdeePriorKcal,
  truthFromSeries,
} from "./baselines/index.js";
export type {
  BaselineDayEstimate,
  BaselineFit,
  BaselineMetricNamespace,
  BaselineMetricScenarioName,
  BaselinePredictor,
  BaselinePriors,
  BaselineRequest,
  BaselineScore,
  BaselineTruth,
  GoalKind,
} from "./baselines/index.js";

export type {
  GroundTruthDay,
  IdentifiabilityStatus,
  IntakeQuality,
  Observation,
  PersonPriors,
  PopulationConfig,
  PopulationVariation,
  ResolvedSimulateConfig,
  ScenarioPresetName,
  Sex,
  SimulateConfig,
  SimulatedSeries,
  SimulatorKnobs,
} from "./types.js";
