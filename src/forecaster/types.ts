import type { IdentifiabilityStatus, PersonPriors, Sex } from "../types.js";

/** Same 6-vector as the Phase 4 EKF, duplicated so this module does not import estimator internals. */
export const STATE_DIM = 6;

export const IX = {
  fm: 0,
  ffm: 1,
  g: 2,
  e: 3,
  b: 4,
  bias: 5,
} as const;

export interface ForecastState {
  fatMassKg: number;
  leanMassKg: number;
  glycogenKg: number;
  extraWaterKg: number;
  expenditureOffsetKcal: number;
  scaleBiasKg: number;
}

export interface ForecastIdentifiabilityFlags {
  underReportedIntake: boolean;
  sparseWeighIns: boolean;
  illConditioned: boolean;
  missingIntake: boolean;
}

export interface ForecastIdentifiability {
  status: IdentifiabilityStatus;
  tissueTrendIdentifiable: boolean;
  maintenanceIdentifiable: boolean;
  flags: ForecastIdentifiabilityFlags;
  reason: string;
}

/**
 * Last-day EKF posterior plus the person priors needed to step BMR.
 * Structural: `EstimatorResult` last day + identifiability + priors.
 */
export interface ForecastPosterior {
  date: string;
  state: ForecastState;
  /** Row-major 6×6 posterior covariance. */
  covariance: readonly number[];
  identifiability: ForecastIdentifiability;
  person: PersonPriors;
}

export interface ForecastScenario {
  /** Inclusive number of future mornings to emit. Capped at 104 weeks. */
  horizonDays: number;
  /** Planned metabolizable intake, kcal/day. Scalar or length `horizonDays`. */
  dailyIntakeKcal: number | readonly number[];
  dailyCarbGrams?: number | readonly number[];
  dailySodiumMg?: number | readonly number[];
  /** Overrides `person.activityFactor` for the planned scenario. */
  activityFactor?: number;
  /** Tissue goal (FM+FFM). Hitting times are tissue-based, not scale. */
  goalKg?: number | null;
}

export interface TrajectoryPoint {
  date: string;
  mean: number;
  sd: number;
  lo50: number;
  hi50: number;
  lo80: number;
  hi80: number;
  lo95: number;
  hi95: number;
}

export interface DateInterval {
  loDays: number | null;
  hiDays: number | null;
  loDate: string | null;
  hiDate: string | null;
}

/**
 * First time tissue (FM+FFM) crosses `goalKg`.
 * Days are civil days after the posterior date (0 = already there that morning).
 */
export interface HittingTimeDistribution {
  quantity: "tissue";
  pointDays: number | null;
  pointDate: string | null;
  interval50: DateInterval;
  interval80: DateInterval;
  interval95: DateInterval;
  /** Gaussian P(tissue already on the goal side of `goalKg`) at the horizon. */
  probabilityByHorizon: number;
  truncated: boolean;
}

export interface ForecastFlags {
  insufficientData: boolean;
  underReportedIntake: boolean;
  sparseWeighIns: boolean;
  illConditioned: boolean;
  missingIntake: boolean;
  truncatedHorizon: boolean;
  covarianceUnusable: boolean;
  goalOmitted: boolean;
}

export interface ForecastResult {
  originDate: string;
  horizonDays: number;
  tissue: readonly TrajectoryPoint[];
  scale: readonly TrajectoryPoint[];
  hitting: HittingTimeDistribution | null;
  identifiable: boolean;
  flags: ForecastFlags;
  reason: string;
}

export interface ScenarioDescription {
  horizonDays: number;
  requestedHorizonDays: number;
  meanIntakeKcal: number;
  activityFactor: number | null;
  goalKg: number | null;
  truncatedToMaxPath: boolean;
}

export interface ForecastControl {
  intakeKcal: number;
  carbGrams: number | null;
  sodiumMg: number | null;
  tdeePriorKcal: number;
  activityFactor: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
}

export interface EstimateLike {
  days: readonly {
    date: string;
    state: ForecastState;
    covariance: readonly number[];
  }[];
  identifiability: ForecastIdentifiability;
}
