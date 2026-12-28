export {
  ACTIVITY_FACTORS,
  DEFAULT_ACTIVITY_FACTOR,
  DEFAULT_BODY_FAT_RATIO,
  FORBES_C_KG,
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
  KCAL_PER_KG_NAIVE,
  WATER_PER_KG_GLYCOGEN,
} from "./constants.js";

export { addIsoDays, isIsoDate } from "./dates.js";

export {
  bmrMifflinStJeor,
  forbesLeanFraction,
  partitionTissueDelta,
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
export { evaluate } from "./evaluation/index.js";
export { firstLast, linearPath, movingAverage, naiveEnergy } from "./baselines/index.js";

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
