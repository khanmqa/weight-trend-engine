/**
 * Documented EKF process (Q) and measurement (R) noise.
 *
 * These are a priori constants from compartment time-scales, not a fit on
 * `heldOutEvaluation` or `validation` seeds. `parameterSelection` is reserved
 * for a later grid; Phase 4 does not run one.
 *
 * Units are one-day standard deviations unless noted. Q is diagonal in the
 * state order [FM, FFM, G, E, b, β].
 */

export const EKF_NOISE = {
  /**
   * Daily SD of fat-mass process residual, kg.
   * Tissue follows Hall/Forbes energy; leftover mismatch is small.
   */
  qFatKg: 0.008,
  /** Daily SD of lean-mass process residual, kg. */
  qLeanKg: 0.005,
  /**
   * Daily SD of glycogen, kg. Fast carb-driven compartment — large vs tissue
   * so scale whooshes do not become a tissue trend.
   */
  qGlycogenKg: 0.05,
  /**
   * Daily SD of lumped ECW+GI, kg. Water/GI dominate day-to-day scale noise.
   */
  qWaterKg: 0.14,
  /** Daily SD of the expenditure-offset random walk, kcal/day. */
  qOffsetKcal: 30,
  /** Daily SD of slow scale bias, kg. */
  qBiasKg: 0.008,
  /**
   * Extra fat SD when intake is empty/unknown. Empty logs are missing data,
   * never a 0 kcal deficit — inflate tissue/Q_b instead of stepping energy.
   */
  qFatKgMissingIntake: 0.03,
  qLeanKgMissingIntake: 0.02,
  qOffsetKcalMissingIntake: 80,
  qWaterKgMissingIntake: 0.12,
  /** Extra Q as a fraction of the missing-intake extras when quality is partial. */
  partialIntakeQScale: 0.4,
  /**
   * Home-scale measurement SD, kg (R = r²). Independent of simulator
   * `scaleNoiseSd`; the filter does not read simulator knobs.
   */
  rScaleKg: 0.22,
  /** Prior SD of fat mass, kg. */
  p0FatKg: 2.0,
  p0LeanKg: 1.8,
  p0GlycogenKg: 0.12,
  p0WaterKg: 0.4,
  /** Prior SD of b: Mifflin×A is a prior, not truth (~180 kcal is one-sigma). */
  p0OffsetKcal: 180,
  p0BiasKg: 0.25,
} as const;

export type EkfNoise = typeof EKF_NOISE;

/**
 * Identifiability cutoffs. Chosen from the physics discussion (≈2 weeks of
 * intake+scale; 200 kcal/day clash with the Mifflin prior), not from held-out
 * RMSE. Same 200 kcal spirit as the Phase 3 naive-energy flag.
 */
export const IDENTIFIABILITY_THRESHOLDS = {
  minWeighIns: 8,
  minLoggedDays: 14,
  minSpanDays: 14,
  /** A week without a weigh-in is sparse for tissue vs water. */
  sparseMaxGapDays: 7,
  maintenanceDisagreeKcal: 200,
  maxTdeeSdKcal: 220,
  maxCovarianceCondition: 1e8,
} as const;
