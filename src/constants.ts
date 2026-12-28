/**
 * Process and prior constants for the engine.
 *
 * Tissue energy densities follow Hall / Forbes order of magnitude, not the
 * app's 7,700 kcal/kg rule. That constant is kept only for Phase 6 baselines.
 */

/** kcal per kg of fat mass (Hall ~9,400). Simulator process density. */
export const KCAL_PER_KG_FAT = 9400;

/** kcal per kg of lean (fat-free) tissue (Hall ~1,800). Simulator process density. */
export const KCAL_PER_KG_LEAN = 1800;

/**
 * NutriTrack / 3,500 kcal per lb rule. Baseline-only (Phase 6 naive-energy).
 * Must not be used as the simulator's tissue energy density.
 */
export const KCAL_PER_KG_NAIVE = 7700;

/** Glycogen energy density, kcal/kg (≈ 4 kcal/g). */
export const KCAL_PER_KG_GLYCOGEN = 4000;

/** Bound water per kg glycogen (≈ 3 g water / g glycogen). */
export const WATER_PER_KG_GLYCOGEN = 3;

/** Forbes 1987 / Hall partition parameter, kg of fat. */
export const FORBES_C_KG = 10.4;

/** Mifflin–St Jeor activity multipliers (same scale as NutriTrack priors). */
export const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  extra: 1.9,
} as const;

export const DEFAULT_ACTIVITY_FACTOR = ACTIVITY_FACTORS.moderate;

/** Default body-fat ratio of tissue mass when the caller omits one. */
export const DEFAULT_BODY_FAT_RATIO = {
  female: 0.32,
  male: 0.22,
} as const;

/** Fraction of intake kcal assumed carbohydrate when daily carbs are omitted. */
export const DEFAULT_CARB_KCAL_FRACTION = 0.45;

export const KCAL_PER_GRAM_CARB = 4;

/** Baseline sodium, mg/day, at which extracellular-water deviation is 0. */
export const BASELINE_SODIUM_MG = 2300;

/** kg of ECW deviation per relative sodium unit (sodium/baseline − 1). */
export const ECW_KG_PER_SODIUM_UNIT = 0.6;

/** GI contents kg at maintenance intake. */
export const GI_KG_AT_MAINTENANCE = 0.5;

/** First-order glycogen tracking rate (1/day). */
export const DEFAULT_GLYCOGEN_TAU = 0.35;

/** First-order ECW tracking rate (1/day). */
export const DEFAULT_WATER_TAU = 0.15;

/** First-order GI tracking rate (1/day). */
export const DEFAULT_GI_TAU = 0.5;

/** Adaptation time constant (1/day) when the adaptation knob is on. */
export const DEFAULT_ADAPTATION_RATE = 1 / 14;

export const MIN_WEIGHT_KG = 35;
export const MAX_WEIGHT_KG = 250;

export const MIN_FAT_MASS_KG = 2;
export const MIN_LEAN_MASS_KG = 20;

/** Default glycogen as a fraction of lean mass at typical carb intake. */
export const GLYCOGEN_AT_TYPICAL_CARB_PER_LEAN = 0.008;

export const GLYCOGEN_MIN_PER_LEAN = 0.002;
export const GLYCOGEN_MAX_PER_LEAN = 0.015;
