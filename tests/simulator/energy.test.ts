import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KCAL_PER_KG_FAT,
  KCAL_PER_KG_LEAN,
  KCAL_PER_KG_NAIVE,
  WATER_PER_KG_GLYCOGEN,
  bmrMifflinStJeor,
  forbesLeanFraction,
  partitionTissueDelta,
} from "../../src/index.js";

describe("energy constants and identities", () => {
  it("does not use 7700 kcal/kg as tissue density", () => {
    assert.equal(KCAL_PER_KG_FAT, 9400);
    assert.equal(KCAL_PER_KG_LEAN, 1800);
    assert.equal(KCAL_PER_KG_NAIVE, 7700);
    assert.notEqual(KCAL_PER_KG_FAT, KCAL_PER_KG_NAIVE);
    assert.notEqual(KCAL_PER_KG_LEAN, KCAL_PER_KG_NAIVE);
  });

  it("binds about 3 kg water per kg glycogen", () => {
    assert.equal(WATER_PER_KG_GLYCOGEN, 3);
  });

  it("matches Mifflin–St Jeor worked example", () => {
    const bmr = bmrMifflinStJeor(80, 165, 35, "female");
    assert.equal(bmr, 10 * 80 + 6.25 * 165 - 5 * 35 - 161);
  });

  it("partitions a deficit toward more fat than lean at typical FM", () => {
    const { deltaFatKg, deltaLeanKg, energyDensity } = partitionTissueDelta(-500, 16);
    assert.ok(Math.abs(deltaFatKg) > Math.abs(deltaLeanKg));
    assert.ok(energyDensity < KCAL_PER_KG_NAIVE);
    assert.ok(Math.abs(deltaFatKg * KCAL_PER_KG_FAT + deltaLeanKg * KCAL_PER_KG_LEAN + 500) < 1e-9);
  });

  it("uses Forbes p = 10.4 / (10.4 + FM)", () => {
    assert.ok(Math.abs(forbesLeanFraction(16) - 10.4 / (10.4 + 16)) < 1e-12);
  });
});
