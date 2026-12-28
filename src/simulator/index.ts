import {
  DEFAULT_ACTIVITY_FACTOR,
  DEFAULT_BODY_FAT_RATIO,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  BASELINE_SODIUM_MG,
} from "../constants.js";
import { addIsoDays, assertIsoDate } from "../dates.js";
import {
  assertFinite,
  assertInRange,
  bmrMifflinStJeor,
  clamp,
  forbesLeanFraction,
  tissueEnergyDensityKcalPerKg,
} from "../math.js";
import type {
  GroundTruthDay,
  Observation,
  PopulationConfig,
  ResolvedSimulateConfig,
  Sex,
  SimulateConfig,
  SimulatedSeries,
  SimulatorKnobs,
} from "../types.js";
import {
  defaultCarbGrams,
  extracellularTargetKg,
  giTargetKg,
  glycogenTargetKg,
  glycogenWaterKg,
  scaleWeightKg,
  stepExtracellularWater,
  stepGi,
  stepGlycogen,
  typicalCarbGrams,
} from "./compartments.js";
import {
  applyTissueEnergy,
  glycogenEnergyKcal,
  stepAdaptation,
  unadaptedTeeKcal,
} from "./energy.js";
import { observeDay } from "./noise.js";
import { QUIET_KNOBS, SCENARIO_PRESETS } from "./presets.js";
import { deriveStreamSeed, gaussian, mulberry32 } from "./rng.js";

export { PRESET_NAMES, SCENARIO_PRESETS, QUIET_KNOBS } from "./presets.js";
export { deriveStreamSeed, mulberry32 } from "./rng.js";

const PROCESS_STREAM = 0;
const OBSERVATION_STREAM = 1;
const POPULATION_STREAM = 2;

function definedOnly<T extends object>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(obj) as [keyof T, T[keyof T]][]) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function mergeKnobs(config: SimulateConfig): SimulatorKnobs {
  const preset = config.preset ? SCENARIO_PRESETS[config.preset] : QUIET_KNOBS;
  return {
    ...preset,
    ...definedOnly(config.knobs ?? {}),
  };
}

function asSeries(
  value: number | readonly number[] | undefined,
  days: number,
  fallback: number | ((day: number) => number),
  name: string,
): number[] {
  if (value === undefined) {
    return Array.from({ length: days }, (_, day) =>
      typeof fallback === "function" ? fallback(day) : fallback,
    );
  }
  if (typeof value === "number") {
    assertFinite(name, value);
    return Array.from({ length: days }, () => value);
  }
  if (value.length !== days) {
    throw new Error(`${name}: expected ${days} daily values, got ${value.length}`);
  }
  return value.map((v, i) => {
    assertFinite(`${name}[${i}]`, v);
    return v;
  });
}

function requireSex(sex: Sex): Sex {
  if (sex !== "female" && sex !== "male") {
    throw new Error(`sex must be "female" or "male"`);
  }
  return sex;
}

function dayValue(series: readonly number[], day: number, name: string): number {
  const value = series[day];
  if (value === undefined) {
    throw new Error(`${name}: missing day ${day}`);
  }
  return value;
}

function resolveIntakePlan(
  config: SimulateConfig,
  days: number,
  maintenanceKcal: number,
  fatMassKg: number,
): number[] {
  if (config.dailyIntakeKcal !== undefined) {
    return asSeries(config.dailyIntakeKcal, days, maintenanceKcal, "dailyIntakeKcal");
  }
  if (config.goalRateKgPerWeek !== undefined) {
    assertFinite("goalRateKgPerWeek", config.goalRateKgPerWeek);
    const leanFraction = forbesLeanFraction(fatMassKg);
    const density = tissueEnergyDensityKcalPerKg(leanFraction);
    let signedRate = config.goalRateKgPerWeek;
    if (config.goalKg !== undefined) {
      const toward = config.goalKg < config.startWeightKg ? -1 : 1;
      signedRate = toward * Math.abs(config.goalRateKgPerWeek);
    }
    const dailyKcal = maintenanceKcal + (signedRate / 7) * density;
    return Array.from({ length: days }, () => dailyKcal);
  }
  return Array.from({ length: days }, () => maintenanceKcal);
}

function resolvePerson(config: SimulateConfig): {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  startWeightKg: number;
  bodyFatRatio: number;
  activityFactor: number;
  startDate: string;
  days: number;
  knobs: SimulatorKnobs;
} {
  const days = config.days;
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`days must be an integer ≥ 1, got ${days}`);
  }
  const sex = requireSex(config.sex);
  assertInRange("ageYears", config.ageYears, 14, 90);
  assertInRange("heightCm", config.heightCm, 120, 220);
  assertInRange("startWeightKg", config.startWeightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
  const activityFactor = config.activityFactor ?? DEFAULT_ACTIVITY_FACTOR;
  assertInRange("activityFactor", activityFactor, 1.0, 2.2);
  const bodyFatRatio = config.bodyFatRatio ?? DEFAULT_BODY_FAT_RATIO[sex];
  assertInRange("bodyFatRatio", bodyFatRatio, 0.05, 0.6);
  const startDate = config.startDate ?? "2024-01-01";
  assertIsoDate(startDate);
  const knobs = mergeKnobs(config);
  assertInRange("missingWeighInProb", knobs.missingWeighInProb, 0, 1);
  assertInRange("missingIntakeProb", knobs.missingIntakeProb, 0, 1);
  assertInRange("partialIntakeProb", knobs.partialIntakeProb, 0, 1);
  assertInRange("underreportFraction", knobs.underreportFraction, 0, 0.95);
  assertInRange("adaptationStrength", knobs.adaptationStrength, 0, 1);
  for (const key of [
    "teeWalkSd",
    "teeIidSd",
    "scaleNoiseSd",
    "waterNoiseSd",
    "underreportNoiseSd",
    "waterTau",
    "glycogenTau",
    "giTau",
    "adaptationRate",
  ] as const) {
    assertFinite(key, knobs[key]);
    if (knobs[key] < 0) throw new Error(`${key} must be ≥ 0`);
  }
  return {
    sex,
    ageYears: config.ageYears,
    heightCm: config.heightCm,
    startWeightKg: config.startWeightKg,
    bodyFatRatio,
    activityFactor,
    startDate,
    days,
    knobs,
  };
}

interface ProcessState {
  fatMassKg: number;
  leanMassKg: number;
  glycogenKg: number;
  extraWaterKg: number;
  giContentsKg: number;
  expenditureOffsetKcal: number;
  adaptationKcal: number;
}

function snapshot(
  date: string,
  state: ProcessState,
  intakeKcal: number,
  carbGrams: number,
  sodiumMg: number,
  bmr: number,
  tee: number,
  maintenanceKcal: number,
): GroundTruthDay {
  const tissueMassKg = state.fatMassKg + state.leanMassKg;
  return {
    date,
    fatMassKg: state.fatMassKg,
    leanMassKg: state.leanMassKg,
    glycogenKg: state.glycogenKg,
    glycogenWaterKg: glycogenWaterKg(state.glycogenKg),
    extraWaterKg: state.extraWaterKg,
    giContentsKg: state.giContentsKg,
    tissueMassKg,
    scaleWeightKg: scaleWeightKg(state),
    trueIntakeKcal: intakeKcal,
    trueCarbGrams: carbGrams,
    trueSodiumMg: sodiumMg,
    trueBmrKcal: bmr,
    trueTeeKcal: tee,
    trueMaintenanceKcal: maintenanceKcal,
    adaptationKcal: state.adaptationKcal,
    expenditureOffsetKcal: state.expenditureOffsetKcal,
  };
}

/**
 * Simulate one person. Ground truth and observations are separate arrays.
 * Observation noise cannot change ground truth (independent RNG streams).
 */
export function simulatePerson(config: SimulateConfig): SimulatedSeries {
  assertFinite("seed", config.seed);
  const person = resolvePerson(config);
  const { sex, ageYears, heightCm, startWeightKg, bodyFatRatio, activityFactor, startDate, days, knobs } =
    person;

  const processRng = mulberry32(deriveStreamSeed(config.seed, PROCESS_STREAM));
  const observationRng = mulberry32(deriveStreamSeed(config.seed, OBSERVATION_STREAM));

  const firstOf = (value: number | readonly number[] | undefined, fallback: number): number => {
    if (typeof value === "number") return value;
    if (Array.isArray(value)) return value[0] ?? fallback;
    return fallback;
  };

  const scaleBmr = bmrMifflinStJeor(startWeightKg, heightCm, ageYears, sex);
  let trueMaintenanceKcal = config.trueMaintenanceKcal ?? scaleBmr * activityFactor;
  let leanMassKg = startWeightKg * (1 - bodyFatRatio);
  let fatMassKg = startWeightKg * bodyFatRatio;
  let glycogenKg = 0;
  let extraWaterKg = 0;
  let giContentsKg = 0;
  let tissue0Kg = startWeightKg;
  let bmr0Kcal = scaleBmr;

  // Two passes so glycogen/GI equilibrium uses the same maintenance the stepper uses.
  for (let pass = 0; pass < 2; pass += 1) {
    const intake0 = firstOf(
      config.dailyIntakeKcal,
      config.goalRateKgPerWeek !== undefined
        ? trueMaintenanceKcal +
            ((config.goalKg !== undefined && config.goalKg < startWeightKg ? -1 : 1) *
              Math.abs(config.goalRateKgPerWeek) *
              tissueEnergyDensityKcalPerKg(forbesLeanFraction(fatMassKg))) /
              7
        : trueMaintenanceKcal,
    );
    const carb0 = firstOf(config.dailyCarbGrams, defaultCarbGrams(intake0));
    const sodium0 = firstOf(config.dailySodiumMg, BASELINE_SODIUM_MG);
    glycogenKg = glycogenTargetKg(leanMassKg, carb0, typicalCarbGrams(trueMaintenanceKcal));
    extraWaterKg = extracellularTargetKg(sodium0);
    giContentsKg = giTargetKg(intake0, trueMaintenanceKcal);
    const transientKg = glycogenKg + glycogenWaterKg(glycogenKg) + extraWaterKg + giContentsKg;
    tissue0Kg = startWeightKg - transientKg;
    if (tissue0Kg < MIN_WEIGHT_KG * 0.5) {
      throw new Error("startWeightKg too low for glycogen/water/GI compartments");
    }
    fatMassKg = bodyFatRatio * tissue0Kg;
    leanMassKg = tissue0Kg - fatMassKg;
    bmr0Kcal = bmrMifflinStJeor(tissue0Kg, heightCm, ageYears, sex);
    trueMaintenanceKcal = config.trueMaintenanceKcal ?? bmr0Kcal * activityFactor;
  }
  assertInRange("trueMaintenanceKcal", trueMaintenanceKcal, 800, 8000);

  const intakeSeries = resolveIntakePlan(config, days, trueMaintenanceKcal, fatMassKg);
  const carbSeries = asSeries(
    config.dailyCarbGrams,
    days,
    (day) => defaultCarbGrams(dayValue(intakeSeries, day, "dailyIntakeKcal")),
    "dailyCarbGrams",
  );
  const sodiumSeries = asSeries(config.dailySodiumMg, days, BASELINE_SODIUM_MG, "dailySodiumMg");

  const state: ProcessState = {
    fatMassKg,
    leanMassKg,
    glycogenKg,
    extraWaterKg,
    giContentsKg,
    expenditureOffsetKcal: 0,
    adaptationKcal: 0,
  };

  const resolved: ResolvedSimulateConfig = {
    seed: config.seed >>> 0,
    startDate,
    days,
    sex,
    ageYears,
    heightCm,
    startWeightKg,
    bodyFatRatio,
    activityFactor,
    trueMaintenanceKcal,
    bmr0Kcal,
    tissue0Kg,
    fat0Kg: fatMassKg,
    lean0Kg: leanMassKg,
    goalKg: config.goalKg ?? null,
    goalRateKgPerWeek: config.goalRateKgPerWeek ?? null,
    preset: config.preset ?? null,
    knobs,
  };

  const groundTruth: GroundTruthDay[] = [];
  const observations: Observation[] = [];

  for (let t = 0; t < days; t += 1) {
    const date = addIsoDays(startDate, t);
    const intakeKcal = dayValue(intakeSeries, t, "dailyIntakeKcal");
    const carbGrams = dayValue(carbSeries, t, "dailyCarbGrams");
    const sodiumMg = dayValue(sodiumSeries, t, "dailySodiumMg");
    const tissueKg = state.fatMassKg + state.leanMassKg;

    const { bmr, unadaptedTee } = unadaptedTeeKcal(
      tissueKg,
      heightCm,
      ageYears,
      sex,
      trueMaintenanceKcal,
      bmr0Kcal,
    );

    // Always draw process noise so knob changes on the observation stream cannot
    // desynchronize this stream, and zero-SD knobs stay deterministic.
    state.expenditureOffsetKcal += gaussian(processRng) * knobs.teeWalkSd;
    const teeIid = gaussian(processRng) * knobs.teeIidSd;
    const waterShock = gaussian(processRng) * knobs.waterNoiseSd;

    const tee = Math.max(800, unadaptedTee + state.expenditureOffsetKcal + state.adaptationKcal + teeIid);
    const maintenanceNow = unadaptedTee;

    const truth = snapshot(
      date,
      state,
      intakeKcal,
      carbGrams,
      sodiumMg,
      bmr,
      tee,
      maintenanceNow,
    );
    groundTruth.push(truth);
    observations.push(
      observeDay(date, truth.scaleWeightKg, intakeKcal, carbGrams, sodiumMg, knobs, observationRng),
    );

    const gTarget = glycogenTargetKg(state.leanMassKg, carbGrams, typicalCarbGrams(trueMaintenanceKcal));
    const nextGlycogen = stepGlycogen(state.glycogenKg, gTarget, knobs.glycogenTau);
    const deltaGlycogen = nextGlycogen - state.glycogenKg;
    const energyForTissue = intakeKcal - tee - glycogenEnergyKcal(deltaGlycogen);
    const nextTissue = applyTissueEnergy(state.fatMassKg, state.leanMassKg, energyForTissue);
    const eTarget = extracellularTargetKg(sodiumMg);
    const nextWater = stepExtracellularWater(state.extraWaterKg, eTarget, knobs.waterTau, waterShock);
    const nextGi = stepGi(state.giContentsKg, giTargetKg(intakeKcal, trueMaintenanceKcal), knobs.giTau);
    const nextAdapt = stepAdaptation(
      state.adaptationKcal,
      unadaptedTee,
      intakeKcal,
      knobs.adaptationStrength,
      knobs.adaptationRate,
    );

    state.fatMassKg = nextTissue.fatMassKg;
    state.leanMassKg = nextTissue.leanMassKg;
    state.glycogenKg = nextGlycogen;
    state.extraWaterKg = nextWater;
    state.giContentsKg = nextGi;
    state.adaptationKcal = nextAdapt;
  }

  return { groundTruth, observations, resolved };
}

/**
 * Simulate `count` people. Each individual gets a derived seed; optional
 * Gaussian variation is applied to starting weight, maintenance, intake, and
 * body-fat ratio from a dedicated population RNG stream.
 */
export function simulatePopulation(config: PopulationConfig): SimulatedSeries[] {
  assertFinite("seed", config.seed);
  if (!Number.isInteger(config.count) || config.count < 1) {
    throw new Error(`count must be an integer ≥ 1, got ${config.count}`);
  }
  const variation = config.variation ?? {};
  const popRng = mulberry32(deriveStreamSeed(config.seed, POPULATION_STREAM));
  const series: SimulatedSeries[] = [];

  for (let i = 0; i < config.count; i += 1) {
    const startWeightKg = clamp(
      config.base.startWeightKg + gaussian(popRng) * (variation.startWeightSd ?? 0),
      MIN_WEIGHT_KG,
      MAX_WEIGHT_KG,
    );
    const bodyFatBase = config.base.bodyFatRatio ?? DEFAULT_BODY_FAT_RATIO[config.base.sex];
    const bodyFatRatio = clamp(
      bodyFatBase + gaussian(popRng) * (variation.bodyFatSd ?? 0),
      0.05,
      0.6,
    );

    const person: SimulateConfig = {
      ...definedOnly(config.base),
      sex: config.base.sex,
      ageYears: config.base.ageYears,
      heightCm: config.base.heightCm,
      startWeightKg,
      bodyFatRatio,
      seed: deriveStreamSeed(config.seed, i + 1000),
      days: config.days,
    };
    if (config.startDate !== undefined) person.startDate = config.startDate;
    else if (config.base.startDate !== undefined) person.startDate = config.base.startDate;
    if (config.preset !== undefined) person.preset = config.preset;
    else if (config.base.preset !== undefined) person.preset = config.base.preset;

    if (config.base.trueMaintenanceKcal !== undefined) {
      person.trueMaintenanceKcal = Math.max(
        800,
        config.base.trueMaintenanceKcal + gaussian(popRng) * (variation.maintenanceSd ?? 0),
      );
    } else {
      gaussian(popRng);
    }

    if (typeof config.base.dailyIntakeKcal === "number") {
      person.dailyIntakeKcal = Math.max(
        0,
        config.base.dailyIntakeKcal + gaussian(popRng) * (variation.intakeSd ?? 0),
      );
    } else {
      gaussian(popRng);
    }

    series.push(simulatePerson(person));
  }

  return series;
}
