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
  partitionTissueDelta,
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

export { estimate } from "./estimator/index.js";
export { forecast } from "./forecaster/index.js";
export {
  diagnoseLoggedIntakeIdentifiability,
  evaluate,
} from "./evaluation/index.js";
export type {
  IdentifiabilityStatus,
  MaintenanceIdentifiabilityReport,
} from "./evaluation/index.js";
export {
  dailyEnergyAdjustmentKcal,
  firstLast,
  firstLastDeltaKg,
  linearExpectedKg,
  linearPath,
  linearPathWeeks,
  movingAverage,
  naiveEnergy,
  naiveEnergyDeltaKg,
  tdeePriorKcal,
} from "./baselines/index.js";
export type { GoalKind } from "./baselines/index.js";

export type {
  GroundTruthDay,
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
