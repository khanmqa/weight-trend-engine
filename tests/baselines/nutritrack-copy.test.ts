import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
  KCAL_PER_KG_NAIVE,
  bmrMifflinStJeor,
  dailyEnergyAdjustmentKcal,
  firstLastDeltaKg,
  linearExpectedKg,
  linearPathWeeks,
  naiveEnergyDeltaKg,
  tdeePriorKcal,
} from "../../src/index.js";

describe("NutriTrack formula copies (baselines only)", () => {
  it("preserves male 30y/180 cm/80 kg moderate lose 0.5 kg/wk worked numbers", () => {
    const bmr = bmrMifflinStJeor(80, 180, 30, "male");
    assert.equal(bmr, 1780);
    const tdee = tdeePriorKcal(80, 180, 30, "male", "moderate");
    assert.equal(tdee, 2759);
    const adj = dailyEnergyAdjustmentKcal(0.5, "lose");
    assert.equal(adj, -550);
    assert.equal(tdee + adj, 2209);
  });

  it("preserves female 30y/165 cm/60 kg BMR", () => {
    assert.equal(bmrMifflinStJeor(60, 165, 30, "female"), 1320.25);
  });

  it("preserves linear path 80→76 at 0.5 kg/wk", () => {
    assert.equal(linearPathWeeks(80, 76, 0.5), 8);
    assert.equal(linearExpectedKg(80, 76, 0.5, 1), 79.5);
    assert.equal(linearExpectedKg(80, 76, 0.5, 8), 76);
  });

  it("uses 7700 kcal/kg, not simulator tissue densities", () => {
    assert.equal(KCAL_PER_KG_NAIVE, 7700);
    assert.notEqual(KCAL_PER_KG_NAIVE, KCAL_PER_KG_FAT);
    assert.notEqual(KCAL_PER_KG_NAIVE, KCAL_PER_KG_LEAN);
    assert.equal(naiveEnergyDeltaKg([2209], 2759), (2209 - 2759) / 7700);
  });

  it("first-last is last minus first at 1 decimal", () => {
    assert.equal(firstLastDeltaKg([80.04, 79.55, 79.12]), -0.9);
    assert.equal(firstLastDeltaKg([80]), null);
  });

  it("maintain adjustment is 0", () => {
    assert.equal(dailyEnergyAdjustmentKcal(0.5, "maintain"), 0);
  });
});
