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
  /** Null when posterior covariance is unusable — no fake Gaussian bands. */
  sd: number | null;
  lo50: number | null;
  hi50: number | null;
  lo80: number | null;
  hi80: number | null;
  lo95: number | null;
  hi95: number | null;
}

export interface DateInterval {
  loDays: number | null;
  hiDays: number | null;
  loDate: string | null;
  hiDate: string | null;
}

/**
 * How a date CDF is formed from the open-loop Gaussian tissue process.
 *
 * `marginalOccupancy` inverts P(tissue_t on the goal side). That is **not**
 * the first-passage law P(min{s≤t: tissue_s on goal side}).
 * `markovFirstPassage` chains lag-1 bivariate survivals (temporal dependence).
 * Neither is claimed calibrated unless empirical date-interval coverage says so.
 */
export type HittingTimeMethod = "marginalOccupancy" | "markovFirstPassage";

/**
 * First time tissue (FM+FFM) crosses `goalKg`.
 * Days are civil days after the posterior date (0 = already there that morning).
 */
export interface HittingTimeDistribution {
  quantity: "tissue";
  method: HittingTimeMethod;
  pointDays: number | null;
  pointDate: string | null;
  interval50: DateInterval;
  interval80: DateInterval;
  interval95: DateInterval;
  /**
   * For `marginalOccupancy`: P(tissue already on the goal side) at the horizon.
   * For `markovFirstPassage`: approximate P(T ≤ horizon).
   * Null when bands were withheld (unusable covariance).
   */
  probabilityByHorizon: number | null;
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
  /** Default date law: lag-1 Markov first-passage approximation. */
  hitting: HittingTimeDistribution | null;
  /** Occupancy inversion of the Gaussian tissue marginal, for comparison. */
  hittingOccupancy: HittingTimeDistribution | null;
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
