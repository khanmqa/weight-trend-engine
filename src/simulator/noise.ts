import type { IntakeQuality, Observation, SimulatorKnobs } from "../types.js";
import { gaussian, type Rng } from "./rng.js";

/**
 * Observation-layer noise. Always draws the same number of RNG values so
 * process/ground-truth streams stay independent of observation knobs.
 */
export function observeDay(
  date: string,
  trueScaleKg: number,
  trueIntakeKcal: number,
  trueCarbGrams: number,
  trueSodiumMg: number,
  knobs: SimulatorKnobs,
  rng: Rng,
): Observation {
  const missScale = rng() < knobs.missingWeighInProb;
  const scaleDraw = gaussian(rng);
  const missIntake = rng() < knobs.missingIntakeProb;
  const partial = rng() < knobs.partialIntakeProb;
  const partialKeep = 0.35 + 0.4 * rng();
  const reportNoise = gaussian(rng);

  const scaleKg = missScale
    ? null
    : trueScaleKg + knobs.scaleBiasKg + scaleDraw * knobs.scaleNoiseSd;

  if (missIntake) {
    return {
      date,
      scaleKg,
      intakeKcal: null,
      intakeQuality: "empty",
      carbGrams: null,
      sodiumMg: null,
    };
  }

  const fraction = 1 - knobs.underreportFraction;
  const keep = partial ? partialKeep : 1;
  const quality: IntakeQuality = partial ? "partial" : "enough";
  const reported = (trueIntakeKcal * fraction + reportNoise * knobs.underreportNoiseSd) * keep;

  return {
    date,
    scaleKg,
    intakeKcal: Math.max(0, reported),
    intakeQuality: quality,
    carbGrams: Math.max(0, trueCarbGrams * fraction * keep),
    sodiumMg: Math.max(0, trueSodiumMg * keep),
  };
}
