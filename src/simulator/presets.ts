import {
  DEFAULT_ADAPTATION_RATE,
  DEFAULT_GI_TAU,
  DEFAULT_GLYCOGEN_TAU,
  DEFAULT_WATER_TAU,
} from "../constants.js";
import type { ScenarioPresetName, SimulatorKnobs } from "../types.js";

export const QUIET_KNOBS: SimulatorKnobs = {
  teeWalkSd: 0,
  teeIidSd: 0,
  scaleNoiseSd: 0,
  scaleBiasKg: 0,
  waterNoiseSd: 0,
  waterTau: DEFAULT_WATER_TAU,
  glycogenTau: DEFAULT_GLYCOGEN_TAU,
  giTau: DEFAULT_GI_TAU,
  adaptationStrength: 0,
  adaptationRate: DEFAULT_ADAPTATION_RATE,
  missingWeighInProb: 0,
  missingIntakeProb: 0,
  partialIntakeProb: 0,
  underreportFraction: 0,
  underreportNoiseSd: 0,
};

export const SCENARIO_PRESETS: Record<ScenarioPresetName, SimulatorKnobs> = {
  consistentTracking: { ...QUIET_KNOBS },
  underReporting: {
    ...QUIET_KNOBS,
    underreportFraction: 0.2,
    underreportNoiseSd: 80,
  },
  irregularWeighIns: {
    ...QUIET_KNOBS,
    missingWeighInProb: 0.4,
  },
  highWaterFluctuation: {
    ...QUIET_KNOBS,
    waterNoiseSd: 0.45,
    waterTau: 0.35,
  },
  adaptation: {
    ...QUIET_KNOBS,
    adaptationStrength: 0.3,
    adaptationRate: DEFAULT_ADAPTATION_RATE,
  },
  combinedError: {
    teeWalkSd: 40,
    teeIidSd: 80,
    scaleNoiseSd: 0.25,
    scaleBiasKg: 0.1,
    waterNoiseSd: 0.3,
    waterTau: 0.22,
    glycogenTau: DEFAULT_GLYCOGEN_TAU,
    giTau: DEFAULT_GI_TAU,
    adaptationStrength: 0.2,
    adaptationRate: DEFAULT_ADAPTATION_RATE,
    missingWeighInProb: 0.25,
    missingIntakeProb: 0.1,
    partialIntakeProb: 0.15,
    underreportFraction: 0.15,
    underreportNoiseSd: 100,
  },
};

export const PRESET_NAMES = Object.keys(SCENARIO_PRESETS) as ScenarioPresetName[];
