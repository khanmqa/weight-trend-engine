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

/** Mifflin–St Jeor activity multipliers (same keys/scale as NutriTrack priors). */
export const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
} as const;

export type ActivityLevel = keyof typeof ACTIVITY_FACTORS;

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

/**
 * App calorie floors (NutriTrack policy). Not simulator physics.
 * Null-sex fallbacks in the app disagree (female vs male) — do not copy blindly.
 */
export const CALORIE_FLOOR_KCAL = {
  female: 1200,
  male: 1500,
} as const;

export const MAX_PATH_WEEKS = 104;

/**
 * Disjoint seed namespaces. Mix a local integer with `namespacedSeed` so
 * development / parameter-selection / validation / held-out evaluation cannot
 * accidentally share series. See docs/seeds.md.
 */
export const SEED_NAMESPACES = [
  "development",
  "parameterSelection",
  "validation",
  "heldOutEvaluation",
] as const;

export type SeedNamespace = (typeof SEED_NAMESPACES)[number];

/** High 16 bits reserved per namespace; local seeds occupy the low 16 bits. */
export const SEED_NAMESPACE_TAG: Record<SeedNamespace, number> = {
  development: 0x0d01,
  parameterSelection: 0x1a02,
  validation: 0x2b03,
  heldOutEvaluation: 0x3c04,
};

export function namespacedSeed(namespace: SeedNamespace, localSeed: number): number {
  if (!Number.isFinite(localSeed) || localSeed < 0) {
    throw new Error(`localSeed must be a non-negative finite number, got ${String(localSeed)}`);
  }
  const tag = SEED_NAMESPACE_TAG[namespace];
  return ((tag << 16) ^ (localSeed >>> 0)) >>> 0;
}

export function seedNamespaceOf(seed: number): SeedNamespace | null {
  const tag = (seed >>> 16) & 0xffff;
  for (const name of SEED_NAMESPACES) {
    if (SEED_NAMESPACE_TAG[name] === tag) return name;
  }
  return null;
}

/** Presets allowed while designing/tuning the (future) estimator. */
export const TUNING_SCENARIOS = ["consistentTracking"] as const;

/** Hold-out presets. Tuning on these voids them until replaced. */
export const HOLD_OUT_SCENARIOS = [
  "underReporting",
  "irregularWeighIns",
  "highWaterFluctuation",
  "adaptation",
  "combinedError",
] as const;
