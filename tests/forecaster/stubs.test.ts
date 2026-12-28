import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { forecast } from "../../src/index.js";

describe("forecaster stub (Phase 4)", () => {
  it("does not forecast yet", () => {
    assert.throws(() => forecast({}, {}), /Phase 4/);
  });
});
