/**
 * Frozen engine-owned types. Plain data only — no Profile, MealEntry, Targets,
 * or other NutriTrack app types.
 */

export type Sex = "female" | "male";

/**
 * Diary completeness for a day's intake observation.
 * `empty` means missing data, never 0 kcal.
 */
export type IntakeQuality = "enough" | "partial" | "empty" | "unknown";

/**
 * Whether logged intake + scale can identify maintenance / expenditure.
 * Systematic under-reporting without a bias model is `insufficient`.
 */
export type IdentifiabilityStatus = "identifiable" | "insufficient";

/** Independent simulator knobs. Each can be set without the others. */
export interface SimulatorKnobs {
  /** Random-walk step SD of the expenditure offset, kcal/day. */
  teeWalkSd: number;
  /** i.i.d. daily TEE noise SD, kcal/day. */
  teeIidSd: number;
  /** Additive scale measurement noise SD, kg. */
  scaleNoiseSd: number;
  /** Constant scale bias, kg. */
  scaleBiasKg: number;
  /** i.i.d. extracellular-water shock SD, kg. */
  waterNoiseSd: number;
  /** First-order ECW tracking rate (1/day). */
  waterTau: number;
  /** First-order glycogen tracking rate (1/day). */
  glycogenTau: number;
  /** First-order GI-contents tracking rate (1/day). */
  giTau: number;
  /** Fraction of a day's energy deficit that TEE is pulled toward (0–1). */
  adaptationStrength: number;
  /** Adaptation first-order rate (1/day). */
  adaptationRate: number;
  /** Probability a morning weigh-in is missing. */
  missingWeighInProb: number;
  /** Probability logged intake is missing (`empty`, value null). */
  missingIntakeProb: number;
  /** Probability logged intake is partial. */
  partialIntakeProb: number;
  /** Systematic under-report fraction of true intake (0–1). */
  underreportFraction: number;
  /** Extra Gaussian noise on reported intake, kcal. */
  underreportNoiseSd: number;
}

export type ScenarioPresetName =
  | "consistentTracking"
  | "underReporting"
  | "irregularWeighIns"
  | "highWaterFluctuation"
  | "adaptation"
  | "combinedError";

export interface PersonPriors {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  startWeightKg: number;
  /** Fat mass / tissue mass. Defaults by sex when omitted. */
  bodyFatRatio?: number;
  /** Mifflin activity factor. Default 1.55. */
  activityFactor?: number;
}

export interface SimulateConfig extends PersonPriors {
  /** Reproducible RNG seed (unsigned 32-bit). */
  seed: number;
  /** Inclusive civil start date, `YYYY-MM-DD`. Default `2024-01-01`. */
  startDate?: string;
  /** Number of morning observations to emit (≥ 1). */
  days: number;
  /**
   * True TEE at day-0 tissue mass. Default Mifflin(tissue)×activityFactor.
   * Later days scale this with BMR(mass_t)/BMR(mass_0).
   */
  trueMaintenanceKcal?: number;
  /** True metabolizable intake, kcal/day. Scalar or per-day series of length `days`. */
  dailyIntakeKcal?: number | readonly number[];
  /** True carbohydrate, g/day. Default 45% of that day's true intake kcal. */
  dailyCarbGrams?: number | readonly number[];
  /** True sodium, mg/day. Default 2300. */
  dailySodiumMg?: number | readonly number[];
  /** Optional goal mass (tissue-relevant target stored on the series, not simulated as a controller). */
  goalKg?: number;
  /**
   * If `dailyIntakeKcal` is omitted, intake is derived from maintenance and
   * this rate using Hall/Forbes density (not 7,700 kcal/kg). Sign follows
   * `goalKg` vs start weight when `goalKg` is set.
   */
  goalRateKgPerWeek?: number;
  /** Named scenario; explicit `knobs` override preset values. */
  preset?: ScenarioPresetName;
  knobs?: Partial<SimulatorKnobs>;
}

export interface PopulationVariation {
  startWeightSd?: number;
  maintenanceSd?: number;
  intakeSd?: number;
  bodyFatSd?: number;
}

export interface PopulationConfig {
  seed: number;
  count: number;
  days: number;
  startDate?: string;
  base: Omit<SimulateConfig, "seed" | "days" | "startDate"> &
    Partial<Pick<SimulateConfig, "seed" | "days" | "startDate">>;
  variation?: PopulationVariation;
  preset?: ScenarioPresetName;
}

export interface ResolvedSimulateConfig {
  seed: number;
  startDate: string;
  days: number;
  sex: Sex;
  ageYears: number;
  heightCm: number;
  startWeightKg: number;
  bodyFatRatio: number;
  activityFactor: number;
  trueMaintenanceKcal: number;
  bmr0Kcal: number;
  tissue0Kg: number;
  fat0Kg: number;
  lean0Kg: number;
  goalKg: number | null;
  goalRateKgPerWeek: number | null;
  preset: ScenarioPresetName | null;
  knobs: SimulatorKnobs;
}

/**
 * Hidden generative state. Never mix this with `Observation`.
 * Morning-of values. Energy from that day's intake/TEE is applied *after*
 * this snapshot and shows up on the next morning.
 */
export interface GroundTruthDay {
  date: string;
  fatMassKg: number;
  leanMassKg: number;
  glycogenKg: number;
  glycogenWaterKg: number;
  extraWaterKg: number;
  giContentsKg: number;
  /** FM + lean. The quantity a goal should track. */
  tissueMassKg: number;
  /** Noiseless scale: tissue + glycogen + bound water + ECW + GI. */
  scaleWeightKg: number;
  trueIntakeKcal: number;
  trueCarbGrams: number;
  trueSodiumMg: number;
  trueBmrKcal: number;
  trueTeeKcal: number;
  trueMaintenanceKcal: number;
  adaptationKcal: number;
  expenditureOffsetKcal: number;
}

/**
 * What an estimator is allowed to see. Missing weigh-ins and missing intake
 * are `null`, not 0.
 */
export interface Observation {
  date: string;
  scaleKg: number | null;
  intakeKcal: number | null;
  intakeQuality: IntakeQuality;
  carbGrams: number | null;
  sodiumMg: number | null;
}

export interface SimulatedSeries {
  readonly groundTruth: readonly GroundTruthDay[];
  readonly observations: readonly Observation[];
  readonly resolved: ResolvedSimulateConfig;
}
