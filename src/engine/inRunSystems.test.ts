import { describe, it, expect } from "vitest";
import type { ElementType, PaylineMatch, SlotConfig, SlotGrid, SlotSymbolId } from "../core/types";
import {
  CORE_LIST,
  CORE_MILESTONE_WAVES,
  CORES,
  FATE_STONE_LIST,
  FATE_STONES,
  JUDGMENT_WAVE_NUMBERS,
  getCoreDef,
  getFateStoneDef,
} from "../data/cores";
import {
  addCrystals,
  applyCoresToSlotConfig,
  applyWaveRarityEscalation,
  canAbsorbWithLock,
  canSpinWithinCommandLimit,
  canStartBattleWithinCommandLimit,
  computeSlotOdds,
  createCrystalRunState,
  createInRunEnhancements,
  equipOrReplaceCore,
  getCoreRerollCost,
  getCoreSpinProgress,
  getExtraNudgeCost,
  getPaylineClaimKey,
  isJudgmentWave,
  isUnitLocked,
  nudgeSlotColumn,
  performNudge,
  purchaseCrystalShopOffer,
  refreshCrystalShopForWave,
  rerollCrystalShop,
  rerollPendingCoreChoices,
  resetWaveNudges,
  rollCoreChoices,
  rollCrystalShopOffers,
  rollFateStoneOffers,
  shouldOfferCoreAfterWave,
  skipPendingCoreChoice,
  summarizeCoreEffects,
  summarizeFateStoneRewards,
  toggleUnitLock,
  updateFateStoneProgress,
} from "./inRunSystems";
import type { CrystalRunState, InRunEnhancements } from "./inRunSystems";
import {
  absorbUnit,
  createUnitInstance,
  grantDirectAbsorbLevels,
  upgradeUnitLowestImprintOrLevel,
} from "./absorption";
import {
  canReleaseUnit,
  createNewRun,
  getFormationSlot,
  getUnitReleaseGold,
  performRunSpin,
  releaseUnitFromRoster,
  summonElementsToRoster,
} from "./runState";
import { evaluateGrid } from "./slotEngine";

const BASE_CONFIG: SlotConfig = {
  baseSpinCost: 10,
  spinCostStep: 5,
  symbolWeights: {
    fire: 18,
    water: 18,
    grass: 18,
    electric: 18,
    psychic: 18,
    ice: 0,
    dragon: 0,
    fighting: 0,
    steel: 0,
    dark: 0,
    normal: 0,
    joker: 10,
  },
  rarityWeights: {
    common: 44,
    uncommon: 30,
    rare: 16,
    epic: 7,
    legendary: 3,
  },
};

function asSlotGrid(rows: SlotSymbolId[][]): SlotGrid {
  return [
    [rows[0][0], rows[0][1], rows[0][2]],
    [rows[1][0], rows[1][1], rows[1][2]],
    [rows[2][0], rows[2][1], rows[2][2]],
  ];
}

function stateWithStones(stoneIds: readonly string[]): InRunEnhancements {
  return createInRunEnhancements({
    activeFateStones: stoneIds.map((stoneId) => ({
      stoneId,
      progress: 0,
      completed: false,
    })),
  });
}

describe("cores & fate stones data table", () => {
  it("defines all required Cores with unique ids and lookup access", () => {
    expect(CORE_LIST.length).toBeGreaterThanOrEqual(8);
    const requiredIds = [
      "fire_amp",
      "water_amp",
      "grass_amp",
      "electric_amp",
      "psychic_amp",
      "joker_magnet",
      "eco_motor",
      "nudge_battery",
      "harvest_charm",
      "harmony_catalyst",
      "rarity_filter",
      "trainer_manual",
    ];
    for (const id of requiredIds) {
      expect(CORES[id], `missing core ${id}`).toBeDefined();
      expect(getCoreDef(id)?.id).toBe(id);
    }
    const uniqueIds = new Set(CORE_LIST.map((core) => core.id));
    expect(uniqueIds.size).toBe(CORE_LIST.length);
  });

  it("defines milestone waves and Judgment wave constants", () => {
    expect(CORE_MILESTONE_WAVES).toEqual([2, 4, 7]);
    expect(JUDGMENT_WAVE_NUMBERS).toEqual([5]);
  });

  it("defines at least 6 Fate Stones with complete fields", () => {
    expect(FATE_STONE_LIST.length).toBeGreaterThanOrEqual(6);
    const uniqueIds = new Set(FATE_STONE_LIST.map((stone) => stone.id));
    expect(uniqueIds.size).toBe(FATE_STONE_LIST.length);
    for (const stone of FATE_STONE_LIST) {
      expect(typeof stone.id).toBe("string");
      expect(typeof stone.name).toBe("string");
      expect(["C", "B", "A"]).toContain(stone.tier);
      expect(typeof stone.questKind).toBe("string");
      expect(stone.questTarget).toBeGreaterThan(0);
      expect(stone.questDescription.length).toBeGreaterThan(0);
      expect(stone.rewardDescription.length).toBeGreaterThan(0);
      expect(typeof stone.rewardKind).toBe("string");
      expect(typeof stone.rewardValue).toBe("number");
      expect(FATE_STONES[stone.id]).toBe(stone);
      expect(getFateStoneDef(stone.id)).toBe(stone);
    }
  });
});

describe("createInRunEnhancements", () => {
  it("uses design defaults", () => {
    const state = createInRunEnhancements();
    expect(state).toEqual({
      commandLimit: 5,
      lockedUnitIds: [],
      nudgesPerWave: 1,
      nudgesRemaining: 1,
      activeCoreIds: [],
      pendingCoreChoices: null,
      activeFateStones: [],
    });
  });

  it("applies overrides and copies arrays defensively", () => {
    const locked = ["u1"];
    const cores = ["fire_amp"];
    const stones = [{ stoneId: "absorb_count", progress: 1, completed: false }];
    const state = createInRunEnhancements({
      commandLimit: 7,
      lockedUnitIds: locked,
      nudgesPerWave: 3,
      activeCoreIds: cores,
      pendingCoreChoices: ["fire_amp", "water_amp", "grass_amp"],
      activeFateStones: stones,
    });
    expect(state.commandLimit).toBe(7);
    expect(state.nudgesPerWave).toBe(3);
    expect(state.nudgesRemaining).toBe(3);
    expect(state.lockedUnitIds).toEqual(["u1"]);
    expect(state.lockedUnitIds).not.toBe(locked);
    expect(state.activeCoreIds).not.toBe(cores);
    expect(state.pendingCoreChoices).toEqual(["fire_amp", "water_amp", "grass_amp"]);
    expect(state.activeFateStones[0]).not.toBe(stones[0]);

    locked.push("u2");
    cores.push("water_amp");
    stones[0].progress = 99;
    expect(state.lockedUnitIds).toEqual(["u1"]);
    expect(state.activeCoreIds).toEqual(["fire_amp"]);
    expect(state.activeFateStones[0].progress).toBe(1);

    const explicit = createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 0 });
    expect(explicit.nudgesRemaining).toBe(0);
  });
});

describe("unit lock & absorb guard", () => {
  it("toggles lock immutably", () => {
    const initial = createInRunEnhancements();
    expect(isUnitLocked(initial, "u1")).toBe(false);

    const locked = toggleUnitLock(initial, "u1");
    expect(isUnitLocked(locked, "u1")).toBe(true);
    expect(isUnitLocked(initial, "u1")).toBe(false);
    expect(initial.lockedUnitIds).toEqual([]);

    const both = toggleUnitLock(locked, "u2");
    expect(both.lockedUnitIds).toEqual(["u1", "u2"]);

    const unlocked = toggleUnitLock(both, "u1");
    expect(unlocked.lockedUnitIds).toEqual(["u2"]);
    expect(unlocked).not.toBe(both);
  });

  it("forbids locked units as feeders but allows them as absorb targets", () => {
    const state = toggleUnitLock(createInRunEnhancements(), "carry");

    const lockedAsFeeder = canAbsorbWithLock(state, "carry", "other");
    expect(lockedAsFeeder.ok).toBe(false);
    expect(typeof lockedAsFeeder.reason).toBe("string");

    const lockedAsTarget = canAbsorbWithLock(state, "other", "carry");
    expect(lockedAsTarget.ok).toBe(true);

    const unlockedPair = canAbsorbWithLock(state, "a", "b");
    expect(unlockedPair.ok).toBe(true);

    const selfAbsorb = canAbsorbWithLock(state, "carry", "carry");
    expect(selfAbsorb.ok).toBe(false);
  });
});

describe("command limit gate", () => {
  it("allows spinning while roster is at or below commandLimit (blocked only when overcap)", () => {
    const state = createInRunEnhancements();
    expect(state.commandLimit).toBe(5);
    expect(canSpinWithinCommandLimit(0, state).ok).toBe(true);
    expect(canSpinWithinCommandLimit(4, state).ok).toBe(true);
    expect(canSpinWithinCommandLimit(5, state).ok).toBe(true);
    const blocked = canSpinWithinCommandLimit(6, state);
    expect(blocked.ok).toBe(false);
    expect(typeof blocked.reason).toBe("string");
  });

  it("respects upgraded command limit", () => {
    const state = createInRunEnhancements({ commandLimit: 8 });
    expect(canSpinWithinCommandLimit(7, state).ok).toBe(true);
    expect(canSpinWithinCommandLimit(8, state).ok).toBe(true);
    expect(canSpinWithinCommandLimit(9, state).ok).toBe(false);
  });
});

describe("Slot Cores applied to SlotConfig", () => {
  it("adds element and joker weight deltas without mutating base config", () => {
    const snapshot = JSON.stringify(BASE_CONFIG);
    const config = applyCoresToSlotConfig(BASE_CONFIG, ["fire_amp", "joker_magnet"]);

    expect(config.symbolWeights.fire).toBe(26);
    expect(config.symbolWeights.water).toBe(18);
    expect(config.symbolWeights.grass).toBe(18);
    expect(config.symbolWeights.electric).toBe(18);
    expect(config.symbolWeights.psychic).toBe(18);
    expect(config.symbolWeights.joker).toBe(15);
    expect(config.baseSpinCost).toBe(10);
    expect(config.spinCostStep).toBe(5);
    expect(config.symbolWeights).not.toBe(BASE_CONFIG.symbolWeights);
    expect(config.rarityWeights).not.toBe(BASE_CONFIG.rarityWeights);
    expect(config.rarityWeights).toEqual(BASE_CONFIG.rarityWeights);
    expect(JSON.stringify(BASE_CONFIG)).toBe(snapshot);
  });

  it("stacks multiple amp cores and cost reduction with a floor of 5", () => {
    const stacked = applyCoresToSlotConfig(BASE_CONFIG, [
      "fire_amp",
      "water_amp",
      "grass_amp",
      "electric_amp",
      "psychic_amp",
      "joker_magnet",
      "eco_motor",
    ]);
    expect(stacked.symbolWeights).toEqual({
      fire: 26,
      water: 26,
      grass: 26,
      electric: 26,
      psychic: 26,
      ice: 0,
      dragon: 0,
      fighting: 0,
      steel: 0,
      dark: 0,
      normal: 0,
      joker: 15,
    });
    expect(stacked.baseSpinCost).toBe(7);

    const lowBase: SlotConfig = { ...BASE_CONFIG, baseSpinCost: 6 };
    const floored = applyCoresToSlotConfig(lowBase, ["eco_motor"]);
    expect(floored.baseSpinCost).toBe(5);

    const veryLowBase: SlotConfig = { ...BASE_CONFIG, baseSpinCost: 2 };
    expect(applyCoresToSlotConfig(veryLowBase, ["eco_motor"]).baseSpinCost).toBe(5);
  });

  it("raises rare/epic/legendary rarity weights via rarity_filter", () => {
    const config = applyCoresToSlotConfig(BASE_CONFIG, ["rarity_filter"]);
    expect(config.rarityWeights.rare).toBe(22);
    expect(config.rarityWeights.epic).toBe(11);
    expect(config.rarityWeights.legendary).toBe(6);
    expect(config.rarityWeights.common).toBe(44);
    expect(config.rarityWeights.uncommon).toBe(30);
  });

  it("summarizes economy/utility cores and ignores unknown ids", () => {
    const summary = summarizeCoreEffects([
      "nudge_battery",
      "harvest_charm",
      "harmony_catalyst",
      "trainer_manual",
      "does_not_exist",
    ]);
    expect(summary.nudgesPerWaveDelta).toBe(1);
    expect(summary.goldClearBonusPct).toBe(25);
    expect(summary.sameElementBonusPct).toBe(15);
    expect(summary.initialAbsorbLvDelta).toBe(3);
    expect(summary.baseSpinCostDelta).toBe(0);
    expect(summary.symbolWeightDelta.fire).toBe(0);
    expect(summary.rarityWeightDelta.rare).toBe(0);

    const empty = summarizeCoreEffects([]);
    expect(empty.symbolWeightDelta.joker).toBe(0);
    expect(empty.minBaseSpinCost).toBe(0);

    const unknownOnly = applyCoresToSlotConfig(BASE_CONFIG, ["nope"]);
    expect(unknownOnly).toEqual(BASE_CONFIG);
  });
});

describe("nudgeSlotColumn", () => {
  const grid = asSlotGrid([
    ["fire", "water", "grass"],
    ["water", "grass", "electric"],
    ["grass", "electric", "psychic"],
  ]);

  it("cycles a column up by one cell and preserves other columns", () => {
    const up = nudgeSlotColumn(grid, 0, "up");
    expect(up).toEqual([
      ["water", "water", "grass"],
      ["grass", "grass", "electric"],
      ["fire", "electric", "psychic"],
    ]);
    expect(grid[0][0]).toBe("fire");
  });

  it("cycles a column down by one cell as the inverse of up", () => {
    const down = nudgeSlotColumn(grid, 0, "down");
    expect(down).toEqual([
      ["grass", "water", "grass"],
      ["fire", "grass", "electric"],
      ["water", "electric", "psychic"],
    ]);
    expect(nudgeSlotColumn(down, 0, "up")).toEqual(grid);
    expect(nudgeSlotColumn(nudgeSlotColumn(grid, 0, "up"), 0, "down")).toEqual(grid);
  });

  it("rotates middle and right columns correctly and triple shift is identity", () => {
    const col1Up = nudgeSlotColumn(grid, 1, "up");
    expect([col1Up[0][1], col1Up[1][1], col1Up[2][1]]).toEqual([
      "grass",
      "electric",
      "water",
    ]);
    expect(col1Up[0][0]).toBe("fire");
    expect(col1Up[0][2]).toBe("grass");

    const col2Down = nudgeSlotColumn(grid, 2, "down");
    expect([col2Down[0][2], col2Down[1][2], col2Down[2][2]]).toEqual([
      "psychic",
      "grass",
      "electric",
    ]);

    let rotated: SlotGrid = grid;
    for (let i = 0; i < 3; i += 1) {
      rotated = nudgeSlotColumn(rotated, 2, "up");
    }
    expect(rotated).toEqual(grid);
  });
});

describe("performNudge", () => {
  // Before nudge: col1 is a water line (previous match), nothing else matches.
  // After nudging col0 up: row0 becomes water/water/water (a brand new match).
  const grid = asSlotGrid([
    ["fire", "water", "water"],
    ["water", "water", "grass"],
    ["grass", "water", "electric"],
  ]);

  it("re-evaluates matches and only returns newly hit paylines", () => {
    const fallback: ElementType = "fire";
    const prevMatches: PaylineMatch[] = evaluateGrid(grid, fallback);
    expect(prevMatches.map((m) => m.paylineId)).toEqual(["col1"]);

    const state = createInRunEnhancements();
    const outcome = performNudge(state, grid, prevMatches, 0, "up", fallback);

    expect(outcome.state.nudgesRemaining).toBe(0);
    expect(state.nudgesRemaining).toBe(1);
    expect(outcome.grid).toEqual(nudgeSlotColumn(grid, 0, "up"));
    expect(outcome.grid).not.toBe(grid);

    expect(outcome.allMatches).toEqual(evaluateGrid(outcome.grid, fallback));
    expect(outcome.allMatches.map((m) => m.paylineId).sort()).toEqual(["col1", "row0"]);
    expect(outcome.newMatches.map((m) => m.paylineId)).toEqual(["row0"]);
    expect(outcome.newMatches[0].resolvedElement).toBe("water");
  });

  it("does nothing when no nudges remain", () => {
    const prevMatches: PaylineMatch[] = evaluateGrid(grid, "fire");
    const state = createInRunEnhancements({ nudgesPerWave: 1, nudgesRemaining: 0 });
    const outcome = performNudge(state, grid, prevMatches, 0, "up", "fire");

    expect(outcome.state).toBe(state);
    expect(outcome.grid).toBe(grid);
    expect(outcome.newMatches).toEqual([]);
    expect(outcome.allMatches).toEqual(prevMatches);
  });

  it("sweeps same payline hits so it is not rewarded twice", () => {
    // Note: col1 stays matched after nudging col0; it must never appear in newMatches.
    const prevMatches: PaylineMatch[] = evaluateGrid(grid, "fire");
    const outcome = performNudge(
      createInRunEnhancements({ nudgesPerWave: 2 }),
      grid,
      prevMatches,
      0,
      "up",
      "fire",
    );
    const hitIds = outcome.newMatches.map((m) => m.paylineId);
    expect(hitIds).not.toContain("col1");
    expect(new Set(hitIds).size).toBe(hitIds.length);
  });
});

describe("core offers & milestone waves", () => {
  it("detects Core milestone waves and Judgment wave", () => {
    expect(shouldOfferCoreAfterWave(2)).toBe(true);
    expect(shouldOfferCoreAfterWave(4)).toBe(true);
    expect(shouldOfferCoreAfterWave(7)).toBe(true);
    for (const wave of [1, 3, 5, 6, 8, 9, 10]) {
      expect(shouldOfferCoreAfterWave(wave)).toBe(false);
    }

    expect(isJudgmentWave(5)).toBe(true);
    for (const wave of [1, 2, 3, 4, 6, 7, 8, 9, 10]) {
      expect(isJudgmentWave(wave)).toBe(false);
    }
  });

  it("rollCoreChoices is deterministic, unique, and prefers unowned cores", () => {
    const first = rollCoreChoices([], 12345);
    const second = rollCoreChoices([], 12345);
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    for (const id of first) {
      expect(CORES[id]).toBeDefined();
    }

    const validIds = new Set(CORE_LIST.map((c) => c.id));
    const owned = CORE_LIST.map((c) => c.id).filter((id) => id !== "fire_amp");
    const guarded = rollCoreChoices(owned, 7, 3);
    expect(guarded).toHaveLength(3);
    expect(guarded[0]).toBe("fire_amp");
    expect(new Set(guarded).size).toBe(3);
    for (const id of guarded) {
      expect(validIds.has(id)).toBe(true);
    }

    const allOwned = rollCoreChoices(
      CORE_LIST.map((c) => c.id),
      99,
      3,
    );
    expect(allOwned).toHaveLength(3);
    expect(new Set(allOwned).size).toBe(3);
    for (const id of allOwned) {
      expect(validIds.has(id)).toBe(true);
    }

    expect(rollCoreChoices([], 1, 0)).toEqual([]);
    expect(rollCoreChoices([], 1, 5)).toHaveLength(5);
  });

  it("resetWaveNudges refills wave allowance immutably", () => {
    const state = createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 0 });
    const reset = resetWaveNudges(state);
    expect(reset.nudgesRemaining).toBe(2);
    expect(reset.nudgesPerWave).toBe(2);
    expect(state.nudgesRemaining).toBe(0);
    expect(reset).not.toBe(state);
  });

  it("rollFateStoneOffers is deterministic and returns distinct stones", () => {
    const a = rollFateStoneOffers(2026, 2);
    const b = rollFateStoneOffers(2026, 2);
    expect(a).toEqual(b);
    expect(a).toHaveLength(2);
    expect(new Set(a).size).toBe(2);
    for (const id of a) {
      expect(FATE_STONES[id]).toBeDefined();
    }

    const three = rollFateStoneOffers(42, 3);
    expect(three).toHaveLength(3);
    expect(new Set(three).size).toBe(3);

    const all = rollFateStoneOffers(5, 100);
    expect(all).toHaveLength(FATE_STONE_LIST.length);
    expect(new Set(all).size).toBe(FATE_STONE_LIST.length);

    expect(rollFateStoneOffers(5, 0)).toEqual([]);
  });
});

describe("updateFateStoneProgress", () => {
  it("returns untouched state when no stones are active", () => {
    const state = createInRunEnhancements();
    const outcome = updateFateStoneProgress(state, { type: "absorb" });
    expect(outcome.state).toBe(state);
    expect(outcome.newlyCompleted).toEqual([]);
  });

  it("tracks absorb_count, completes at target, triggers reward once, and keeps immutability", () => {
    const initial = stateWithStones(["absorb_count"]);
    const snapshot = JSON.stringify(initial);

    const first = updateFateStoneProgress(initial, { type: "absorb" });
    expect(first.state.activeFateStones[0]).toEqual({
      stoneId: "absorb_count",
      progress: 1,
      completed: false,
    });
    expect(first.newlyCompleted).toEqual([]);

    const second = updateFateStoneProgress(first.state, { type: "absorb", sameElement: true });
    expect(second.state.activeFateStones[0].progress).toBe(2);
    expect(second.newlyCompleted).toEqual([]);

    const third = updateFateStoneProgress(second.state, { type: "absorb" });
    expect(third.state.activeFateStones[0]).toEqual({
      stoneId: "absorb_count",
      progress: 3,
      completed: true,
    });
    expect(third.newlyCompleted).toEqual(["absorb_count"]);
    expect(third.state.nudgesPerWave).toBe(2);
    expect(third.state.nudgesRemaining).toBe(2);

    const rewards = summarizeFateStoneRewards(third.state);
    expect(rewards.freeSpins).toBe(1);
    expect(rewards.nudgesPerWaveFromStones).toBe(1);

    const fourth = updateFateStoneProgress(third.state, { type: "absorb" });
    expect(fourth.newlyCompleted).toEqual([]);
    expect(fourth.state.nudgesPerWave).toBe(2);
    expect(fourth.state.activeFateStones[0].progress).toBe(3);

    // Original state never mutated.
    expect(JSON.stringify(initial)).toBe(snapshot);
    expect(initial.activeFateStones[0].progress).toBe(0);
    expect(initial.nudgesPerWave).toBe(1);
  });

  it("tracks unique_elements and keeps completed stones frozen", () => {
    let state = stateWithStones(["unique_elements"]);

    const s1 = updateFateStoneProgress(state, { type: "elements_present", uniqueElementCount: 2 });
    expect(s1.state.activeFateStones[0].progress).toBe(2);
    expect(s1.newlyCompleted).toEqual([]);

    const s2 = updateFateStoneProgress(s1.state, { type: "elements_present", uniqueElementCount: 3 });
    expect(s2.state.activeFateStones[0].completed).toBe(true);
    expect(s2.newlyCompleted).toEqual(["unique_elements"]);
    state = s2.state;
    expect(summarizeFateStoneRewards(state).teamAtkPct).toBe(12);

    const s3 = updateFateStoneProgress(state, { type: "elements_present", uniqueElementCount: 1 });
    expect(s3.newlyCompleted).toEqual([]);
    expect(s3.state.activeFateStones[0].completed).toBe(true);
    expect(s3.state.activeFateStones[0].progress).toBe(3);
    expect(summarizeFateStoneRewards(s3.state).teamAtkPct).toBe(12);
  });

  it("triggers win_with_high_hp only on waves cleared without hp loss", () => {
    const initial = stateWithStones(["win_with_high_hp"]);

    const hurt = updateFateStoneProgress(initial, { type: "wave_cleared", hpLost: true });
    expect(hurt.state).toBe(initial);
    expect(hurt.newlyCompleted).toEqual([]);

    const safe = updateFateStoneProgress(initial, { type: "wave_cleared", hpLost: false });
    expect(safe.state.activeFateStones[0].completed).toBe(true);
    expect(safe.newlyCompleted).toEqual(["win_with_high_hp"]);
    expect(summarizeFateStoneRewards(safe.state).goldFlat).toBe(20);
  });

  it("tracks reach_evolution by max stage reached", () => {
    const initial = stateWithStones(["reach_evolution"]);

    const stage1 = updateFateStoneProgress(initial, { type: "evolve", stage: 1 });
    expect(stage1.state.activeFateStones[0].progress).toBe(1);
    expect(stage1.newlyCompleted).toEqual([]);

    const stage2 = updateFateStoneProgress(stage1.state, { type: "evolve", stage: 2 });
    expect(stage2.state.activeFateStones[0].completed).toBe(true);
    expect(stage2.newlyCompleted).toEqual(["reach_evolution"]);
    expect(summarizeFateStoneRewards(stage2.state).legendaryWeightDelta).toBe(2);
  });

  it("resets absorb_in_single_wave on wave_start and completes within one wave", () => {
    const initial = stateWithStones(["single_wave_absorb"]);

    const a1 = updateFateStoneProgress(initial, { type: "absorb" });
    expect(a1.state.activeFateStones[0].progress).toBe(1);
    expect(a1.newlyCompleted).toEqual([]);

    const reset = updateFateStoneProgress(a1.state, { type: "wave_start" });
    expect(reset.state.activeFateStones[0].progress).toBe(0);
    expect(reset.newlyCompleted).toEqual([]);

    const b1 = updateFateStoneProgress(reset.state, { type: "absorb" });
    const b2 = updateFateStoneProgress(b1.state, { type: "absorb" });
    expect(b2.state.activeFateStones[0].progress).toBe(2);
    expect(b2.state.activeFateStones[0].completed).toBe(true);
    expect(b2.newlyCompleted).toEqual(["single_wave_absorb"]);
    expect(b2.state.nudgesPerWave).toBe(2);
    expect(summarizeFateStoneRewards(b2.state)).toMatchObject({
      freeSpins: 1,
      nudgesPerWaveFromStones: 1,
    });
  });

  it("tracks nudge_count, wave_clear_count, and same_element absorbs", () => {
    const nudgeState = stateWithStones(["nudge_master"]);
    const n1 = updateFateStoneProgress(nudgeState, { type: "nudge" });
    const n2 = updateFateStoneProgress(n1.state, { type: "nudge" });
    const n3 = updateFateStoneProgress(n2.state, { type: "nudge" });
    expect(n3.newlyCompleted).toEqual(["nudge_master"]);
    expect(n3.state.nudgesPerWave).toBe(2);
    expect(n3.state.nudgesRemaining).toBe(2);
    expect(summarizeFateStoneRewards(n3.state).nudgesPerWaveFromStones).toBe(1);

    let waveState = stateWithStones(["guardian_team"]);
    let completedWaves: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const step = updateFateStoneProgress(waveState, {
        type: "wave_cleared",
        hpLost: i === 0,
      });
      waveState = step.state;
      completedWaves = step.newlyCompleted;
    }
    expect(completedWaves).toEqual(["guardian_team"]);
    expect(summarizeFateStoneRewards(waveState).teamHpPct).toBe(15);

    const elementState = stateWithStones(["element_feast"]);
    const offElement = updateFateStoneProgress(elementState, {
      type: "absorb",
      sameElement: false,
    });
    expect(offElement.state).toBe(elementState);
    const same1 = updateFateStoneProgress(offElement.state, {
      type: "absorb",
      sameElement: true,
    });
    const same2 = updateFateStoneProgress(same1.state, {
      type: "absorb",
      sameElement: true,
    });
    expect(same2.newlyCompleted).toEqual(["element_feast"]);
    expect(summarizeFateStoneRewards(same2.state).sameElementBonusPct).toBe(15);
  });

  it("completes multiple stones on the same event and stacks rewards", () => {
    const state = createInRunEnhancements({
      activeFateStones: [
        { stoneId: "absorb_count", progress: 2, completed: false },
        { stoneId: "single_wave_absorb", progress: 1, completed: false },
      ],
    });

    const outcome = updateFateStoneProgress(state, { type: "absorb" });
    expect(outcome.newlyCompleted).toEqual(["absorb_count", "single_wave_absorb"]);
    expect(outcome.state.activeFateStones.every((s) => s.completed)).toBe(true);
    expect(outcome.state.nudgesPerWave).toBe(3);
    expect(outcome.state.nudgesRemaining).toBe(3);
    expect(summarizeFateStoneRewards(outcome.state)).toMatchObject({
      freeSpins: 2,
      nudgesPerWaveFromStones: 2,
    });

    const reset = resetWaveNudges(outcome.state);
    expect(reset.nudgesRemaining).toBe(3);
  });

  it("blocks starting battle when roster is empty or exceeds commandLimit", () => {
    const state = createInRunEnhancements({ commandLimit: 5 });
    expect(canStartBattleWithinCommandLimit(0, state).ok).toBe(false);
    expect(canStartBattleWithinCommandLimit(1, state).ok).toBe(true);
    expect(canStartBattleWithinCommandLimit(5, state).ok).toBe(true);
    const over = canStartBattleWithinCommandLimit(6, state);
    expect(over.ok).toBe(false);
    expect(over.reason).toContain("超员");
  });

  it("prevents farming the same payline repeatedly via claimedPaylineIds across nudges", () => {
    const grid = asSlotGrid([
      ["fire", "fire", "fire"],
      ["water", "grass", "electric"],
      ["psychic", "water", "grass"],
    ]);
    const initialMatches = evaluateGrid(grid, "fire");
    expect(initialMatches.map((m) => m.paylineId)).toContain("row0");

    const claimed = new Set<string>(initialMatches.map((m) => getPaylineClaimKey(m, grid)));
    const state = createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 2 });

    // Shift col 0 up (breaks row0)
    const step1 = performNudge(state, grid, initialMatches, 0, "up", "fire", claimed);
    expect(step1.newMatches).toHaveLength(0);
    for (const m of step1.newMatches) claimed.add(getPaylineClaimKey(m, step1.grid));

    // Shift col 0 back down (restores exact same [fire, fire, fire] on row0) — must NOT re-award row0!
    const step2 = performNudge(step1.state, step1.grid, step1.allMatches, 0, "down", "fire", claimed);
    expect(step2.allMatches.map((m) => m.paylineId)).toContain("row0");
    expect(step2.newMatches.map((m) => m.paylineId)).not.toContain("row0");
  });

  it("weights epic/legendary cores higher when rarityBoost > 0 while staying deterministic", () => {
    const a = rollCoreChoices([], 4242, 3, 1);
    const b = rollCoreChoices([], 4242, 3, 1);
    expect(a).toEqual(b);

    let highTierBase = 0;
    let highTierBoosted = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const basePicks = rollCoreChoices([], seed, 3, 0);
      const boostPicks = rollCoreChoices([], seed, 3, 1);
      for (const id of basePicks) {
        const r = CORES[id]?.rarity;
        if (r === "epic" || r === "legendary") highTierBase += 1;
      }
      for (const id of boostPicks) {
        const r = CORES[id]?.rarity;
        if (r === "epic" || r === "legendary") highTierBoosted += 1;
      }
    }
    expect(highTierBoosted).toBeGreaterThan(highTierBase);
  });

  it("enforces tiered core rarity drop pyramid even at rarityBoost=0", () => {
    const countsBase = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
    const countsBoost = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
    for (let seed = 1; seed <= 400; seed += 1) {
      for (const id of rollCoreChoices([], seed * 13, 3, 0)) {
        countsBase[CORES[id]!.rarity] += 1;
      }
      for (const id of rollCoreChoices([], seed * 13, 3, 1)) {
        countsBoost[CORES[id]!.rarity] += 1;
      }
    }
    // Per-slot frequency across 1200 draws: uncommon > rare > epic > legendary,
    // and steep odds keep epics (< 7%) and legendaries (< 2.5%) genuinely scarce.
    expect(countsBase.uncommon).toBeGreaterThan(countsBase.rare);
    expect(countsBase.rare).toBeGreaterThan(countsBase.epic);
    expect(countsBase.epic).toBeGreaterThan(countsBase.legendary);
    expect(countsBase.epic / 1200).toBeLessThan(0.07);
    expect(countsBase.legendary / 1200).toBeLessThan(0.025);
    // Boost raises legendary/epic rates while keeping legendaries rarer than uncommons
    expect(countsBoost.legendary).toBeGreaterThan(countsBase.legendary);
    expect(countsBoost.epic).toBeGreaterThan(countsBase.epic);
    expect(countsBoost.uncommon).toBeGreaterThan(countsBoost.legendary);
  });

  it("does not count incubating eggs toward combat command limit", () => {
    const state = createInRunEnhancements({ commandLimit: 5 });
    // 6 total units, 2 incubating eggs -> 4 combat units <= 5 => allow spin & battle
    expect(canSpinWithinCommandLimit(6, state, 2).ok).toBe(true);
    expect(canStartBattleWithinCommandLimit(6, state, 2).ok).toBe(true);
    // 8 total units, 2 incubating eggs -> 6 combat units > 5 => block spin & battle
    expect(canSpinWithinCommandLimit(8, state, 2).ok).toBe(false);
    const blocked = canStartBattleWithinCommandLimit(8, state, 2);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain("超员");
  });

  it("allows nudging a claimed 2-egg line into a triple-egg jackpot once", () => {
    // Bottom row starts as [electric, joker, joker] (claimed as row2)
    // Col 0 is [psychic, joker, electric]; nudging col 0 DOWN shifts joker into row2 -> [joker, joker, joker]!
    const grid = asSlotGrid([
      ["psychic", "grass", "water"],
      ["joker", "fire", "psychic"],
      ["electric", "joker", "joker"],
    ]);
    const initialMatches = evaluateGrid(grid, "fire");
    expect(initialMatches.some((m) => m.paylineId === "row2" && m.usedJokerCount === 2)).toBe(true);

    const claimed = new Set<string>(initialMatches.map((m) => getPaylineClaimKey(m, grid)));
    const state = createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 2 });

    const upgraded = performNudge(state, grid, initialMatches, 0, "down", "fire", claimed);
    const eggMatch = upgraded.newMatches.find((m) => m.paylineId === "row2" && m.usedJokerCount === 3);
    expect(eggMatch).toBeDefined();

    // Mark exact triple-egg tuple; nudging away and back to [joker, joker, joker] must NOT pay twice
    claimed.add(getPaylineClaimKey(eggMatch!, upgraded.grid));
    const backState = createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 2 });
    const shiftedAway = performNudge(backState, upgraded.grid, upgraded.allMatches, 0, "up", "fire", claimed);
    expect(shiftedAway.newMatches.some((m) => m.paylineId === "row2" && m.usedJokerCount === 3)).toBe(false);
    // Notice row2 shifted back to [electric, joker, joker], which was already claimed on initial spin!
    expect(shiftedAway.newMatches.some((m) => m.paylineId === "row2")).toBe(false);
  });

  it("re-awards the same payline position when ANY symbol inside it changes after nudge", () => {
    // Case A: [electric, joker, joker] -> [fire, joker, joker] changes element & symbol at (2,0)
    const gridA = asSlotGrid([
      ["water", "grass", "electric"],
      ["fire", "water", "grass"],
      ["electric", "joker", "joker"],
    ]);
    const initA = evaluateGrid(gridA, "water");
    expect(initA.some((m) => m.paylineId === "row2" && m.resolvedElement === "electric")).toBe(true);
    const claimedA = new Set<string>(initA.map((m) => getPaylineClaimKey(m, gridA)));
    const resA = performNudge(
      createInRunEnhancements({ nudgesPerWave: 1, nudgesRemaining: 1 }),
      gridA,
      initA,
      0,
      "down",
      "water",
      claimedA,
    );
    const newRow2A = resA.newMatches.find((m) => m.paylineId === "row2");
    expect(newRow2A).toBeDefined();
    expect(newRow2A?.resolvedElement).toBe("fire");
    expect(newRow2A?.symbols).toEqual(["fire", "joker", "joker"]);

    // Case B: [fire, fire, fire] -> [joker, fire, fire] keeps resolvedElement="fire",
    // but (0,0) changed from fire to joker, so it MUST re-award row0 once!
    const gridB = asSlotGrid([
      ["fire", "fire", "fire"],
      ["water", "grass", "electric"],
      ["joker", "water", "grass"],
    ]);
    const initB = evaluateGrid(gridB, "fire");
    const claimedB = new Set<string>(initB.map((m) => getPaylineClaimKey(m, gridB)));
    const resB = performNudge(
      createInRunEnhancements({ nudgesPerWave: 2, nudgesRemaining: 2 }),
      gridB,
      initB,
      0,
      "down",
      "fire",
      claimedB,
    );
    const newRow0B = resB.newMatches.find((m) => m.paylineId === "row0");
    expect(newRow0B).toBeDefined();
    expect(newRow0B?.resolvedElement).toBe("fire");
    expect(newRow0B?.symbols).toEqual(["joker", "fire", "fire"]);
    claimedB.add(getPaylineClaimKey(newRow0B!, resB.grid));

    // Shifting col0 back UP restores [fire, fire, fire], already claimed -> no duplicate reward
    const resBBack = performNudge(resB.state, resB.grid, resB.allMatches, 0, "up", "fire", claimedB);
    expect(resBBack.newMatches.some((m) => m.paylineId === "row0")).toBe(false);
  });

  it("re-awards row, diagonal, and nudged vertical column matches when physical cells shift, while blocking untouched or wrapped lines", () => {
    // Case 1: Horizontal row0 = [fire@0, fire@0, fire@0], col0 = [fire@0, water@1, fire@2]
    // Nudging col0 DOWN replaces (0,0) with physical cell fire@2 -> same element, NEW physical tuple!
    const gridRow = asSlotGrid([
      ["fire", "fire", "fire"],
      ["water", "grass", "electric"],
      ["fire", "water", "psychic"],
    ]);
    const initRow = evaluateGrid(gridRow, "fire");
    let offsetsRow: [number, number, number] = [0, 0, 0];
    const claimedRow = new Set<string>(initRow.map((m) => getPaylineClaimKey(m, gridRow, offsetsRow)));

    const step1 = performNudge(
      createInRunEnhancements({ nudgesPerWave: 3, nudgesRemaining: 3 }),
      gridRow,
      initRow,
      0,
      "down",
      "fire",
      claimedRow,
      offsetsRow,
    );
    const newRow0 = step1.newMatches.find((m) => m.paylineId === "row0");
    expect(newRow0).toBeDefined();
    expect(newRow0?.resolvedElement).toBe("fire");
    expect(step1.colOffsets).toEqual([1, 0, 0]);
    offsetsRow = step1.colOffsets;
    claimedRow.add(getPaylineClaimKey(newRow0!, step1.grid, offsetsRow));

    // Nudging col0 UP returns to exact original [fire@0, fire@0, fire@0] -> must NOT re-award
    const step2 = performNudge(
      step1.state,
      step1.grid,
      step1.allMatches,
      0,
      "up",
      "fire",
      claimedRow,
      offsetsRow,
    );
    expect(step2.newMatches.some((m) => m.paylineId === "row0")).toBe(false);

    // Nudging col0 DOWN with monotonic offsets gives unique origin coordinates (no %3 wrap cutoff)
    const step3 = performNudge(step1.state, step1.grid, step1.allMatches, 0, "down", "fire", claimedRow, step1.colOffsets);
    expect(step3.colOffsets).toEqual([2, 0, 0]);
    const step4 = performNudge(step3.state, step3.grid, step3.allMatches, 0, "down", "fire", claimedRow, step3.colOffsets);
    expect(step4.colOffsets).toEqual([3, 0, 0]);

    // Case 2: Diagonal diagMain = [water@0, water@1, water@2], col0 bottom is water@2
    const gridDiag = asSlotGrid([
      ["water", "fire", "grass"],
      ["electric", "water", "psychic"],
      ["water", "grass", "water"],
    ]);
    const initDiag = evaluateGrid(gridDiag, "water");
    const claimedDiag = new Set<string>(initDiag.map((m) => getPaylineClaimKey(m, gridDiag, [0, 0, 0])));
    const resDiag = performNudge(
      createInRunEnhancements({ nudgesPerWave: 1, nudgesRemaining: 1 }),
      gridDiag,
      initDiag,
      0,
      "down",
      "water",
      claimedDiag,
      [0, 0, 0],
    );
    expect(resDiag.newMatches.some((m) => m.paylineId === "diagMain")).toBe(true);

    // Case 3: Exact screenshot scenario — col0 starts [fire@0, joker@1, fire@2] (claimed),
    // nudging col0 DOWN shifts it to [fire@2, fire@0, joker@1] AND forms row2 [joker, joker, grass].
    // BOTH col0 (fire) and row2 (grass) MUST be awarded!
    const gridShot = asSlotGrid([
      ["fire", "psychic", "water"],
      ["joker", "fire", "water"],
      ["fire", "joker", "grass"],
    ]);
    const initShot = evaluateGrid(gridShot, "fire");
    expect(initShot.some((m) => m.paylineId === "col0" && m.resolvedElement === "fire")).toBe(true);
    let shotOffsets: [number, number, number] = [0, 0, 0];
    const claimedShot = new Set<string>(initShot.map((m) => getPaylineClaimKey(m, gridShot, shotOffsets)));

    const nudge1 = performNudge(
      createInRunEnhancements({ nudgesPerWave: 5, nudgesRemaining: 5 }),
      gridShot,
      initShot,
      0,
      "down",
      "fire",
      claimedShot,
      shotOffsets,
    );
    expect(nudge1.newMatches).toHaveLength(2);
    const shotCol0 = nudge1.newMatches.find((m) => m.paylineId === "col0");
    const shotRow2 = nudge1.newMatches.find((m) => m.paylineId === "row2");
    expect(shotCol0?.resolvedElement).toBe("fire");
    expect(shotCol0?.symbols).toEqual(["fire", "fire", "joker"]);
    expect(shotRow2?.resolvedElement).toBe("grass");
    expect(shotRow2?.symbols).toEqual(["joker", "joker", "grass"]);
    shotOffsets = nudge1.colOffsets;
    for (const m of nudge1.newMatches) {
      claimedShot.add(getPaylineClaimKey(m, nudge1.grid, shotOffsets));
    }

    // Nudging untouched column (col1) must NOT re-award col0
    const nudgeOther = performNudge(
      nudge1.state,
      nudge1.grid,
      nudge1.allMatches,
      1,
      "down",
      "fire",
      claimedShot,
      shotOffsets,
    );
    expect(nudgeOther.newMatches.some((m) => m.paylineId === "col0")).toBe(false);

    // Real reel nudge Option A:
    // 1) With slotConfig, downward nudge slides old bottom out and rolls an active weighted symbol into top (never 0-weight).
    const activeFive = new Set<SlotSymbolId>(["fire", "water", "grass", "electric", "psychic", "joker"]);
    const baseGrid = asSlotGrid([
      ["fire", "water", "grass"],
      ["fire", "water", "electric"],
      ["fire", "water", "psychic"],
    ]);
    for (let s = 1; s <= 50; s += 1) {
      const r = performNudge(
        createInRunEnhancements({ nudgesPerWave: 1, nudgesRemaining: 1 }),
        baseGrid,
        evaluateGrid(baseGrid, "fire"),
        0,
        "down",
        "fire",
        undefined,
        [0, 0, 0],
        { slotConfig: BASE_CONFIG, seed: s * 101 },
      );
      expect(r.exitedSymbol).toBe("fire");
      expect(r.incomingSymbol).toBeDefined();
      expect(activeFive.has(r.incomingSymbol!)).toBe(true);
      expect(r.grid[0][0]).toBe(r.incomingSymbol);
      expect(r.grid[1][0]).toBe("fire");
      expect(r.grid[2][0]).toBe("fire");
      // Untouched col1 stayed unchanged
      expect([r.grid[0][1], r.grid[1][1], r.grid[2][1]]).toEqual(["water", "water", "water"]);
    }

    // 2) Consecutive lucky incoming "fire" symbols on col0 award every single time (no 2-time cap!),
    // while untouched already-claimed col1 ("water") NEVER re-awards.
    let luckyGrid = baseGrid;
    let luckyMatches = evaluateGrid(luckyGrid, "fire");
    let luckyOffsets: [number, number, number] = [0, 0, 0];
    let luckyState = createInRunEnhancements({ nudgesPerWave: 5, nudgesRemaining: 5 });
    const luckyClaimed = new Set<string>(
      luckyMatches.map((m) => getPaylineClaimKey(m, luckyGrid, luckyOffsets)),
    );
    for (let step = 1; step <= 4; step += 1) {
      const r = performNudge(
        luckyState,
        luckyGrid,
        luckyMatches,
        0,
        "down",
        "fire",
        luckyClaimed,
        luckyOffsets,
        { incomingSymbol: "fire" },
      );
      expect(r.colOffsets[0]).toBe(step);
      expect(r.newMatches.some((m) => m.paylineId === "col0" && m.resolvedElement === "fire")).toBe(true);
      expect(r.newMatches.some((m) => m.paylineId === "col1")).toBe(false);
      luckyGrid = r.grid;
      luckyMatches = r.allMatches;
      luckyOffsets = r.colOffsets;
      luckyState = r.state;
      for (const m of r.newMatches) {
        luckyClaimed.add(getPaylineClaimKey(m, luckyGrid, luckyOffsets));
      }
    }
  });

  it("computes live slot odds reflecting Cores and escalating extra nudge cost", () => {
    const baseOdds = computeSlotOdds(BASE_CONFIG);
    const sumSym = baseOdds.symbols.reduce((s, e) => s + e.probability, 0);
    const sumRar = baseOdds.rarities.reduce((s, e) => s + e.probability, 0);
    expect(sumSym).toBeCloseTo(1, 4);
    expect(sumRar).toBeCloseTo(1, 4);

    const boosted = applyCoresToSlotConfig(BASE_CONFIG, ["fire_amp"]);
    const boostedOdds = computeSlotOdds(boosted);
    const baseFire = baseOdds.symbols.find((e) => e.id === "fire")!.pct;
    const boostedFire = boostedOdds.symbols.find((e) => e.id === "fire")!.pct;
    expect(boostedFire).toBeGreaterThan(baseFire);
    // Largest Remainder Method guarantees displayed 1-decimal percentages always sum to 100.0
    const boostedSymPctSum = boostedOdds.symbols.reduce((s, e) => s + e.pct, 0);
    const boostedRarPctSum = boostedOdds.rarities.reduce((s, e) => s + e.pct, 0);
    expect(boostedSymPctSum).toBeCloseTo(100.0, 6);
    expect(boostedRarPctSum).toBeCloseTo(100.0, 6);

    expect(getExtraNudgeCost(0)).toBe(25);
    expect(getExtraNudgeCost(1)).toBe(40);
    expect(getExtraNudgeCost(2)).toBe(55);
  });

  it("avoids stacking units in getFormationSlot and supports safe release-for-gold", () => {
    const placed: ReturnType<typeof createUnitInstance>[] = [];
    for (let i = 0; i < 6; i += 1) {
      const pos = getFormationSlot("fire", i, placed);
      for (const other of placed) {
        const ellipDist = Math.hypot((pos.x - other.x) / 68, (pos.y - other.y) / 48);
        expect(ellipDist).toBeGreaterThanOrEqual(1.0);
      }
      placed.push(createUnitInstance("charmander", `u_${i}`, pos.x, pos.y, 1));
    }

    let run = createNewRun(123, { starterSpeciesId: "charmander" });
    const extra = createUnitInstance("vulpix", "u_extra", 220, 450, 1);
    run = { ...run, roster: [...run.roster, extra] };
    expect(canReleaseUnit(run.roster, extra.instanceId, [extra.instanceId]).ok).toBe(false);
    expect(canReleaseUnit(run.roster, extra.instanceId, []).ok).toBe(true);

    const startGold = run.gold;
    const expectedRefund = getUnitReleaseGold(extra);
    const released = releaseUnitFromRoster(run, extra.instanceId, []);
    expect(released.goldGained).toBe(expectedRefund);
    expect(released.run.gold).toBe(startGold + expectedRefund);
    expect(released.run.roster).toHaveLength(1);
    // Last combat unit cannot be released
    expect(canReleaseUnit(released.run.roster, released.run.roster[0].instanceId, []).ok).toBe(false);
  });
});

describe("Crystal currency, Core reroll, and Crystal Shop", () => {
  it("initializes crystal state with 3 unique offers and escalating core reroll costs", () => {
    const state = createCrystalRunState(42);
    expect(state.crystals).toBe(2);
    expect(state.shopOffers).toHaveLength(3);
    expect(new Set(state.shopOffers.map((o) => o.itemId)).size).toBe(3);
    expect(getCoreRerollCost(0)).toBe(1);
    expect(getCoreRerollCost(1)).toBe(2);
    expect(getCoreRerollCost(2)).toBe(3);
  });

  it("rerolls pending core choices, avoids previous choices when possible, and guards insufficient crystals", () => {
    let cs = createCrystalRunState(101, 3);
    let enh = createInRunEnhancements();
    const initialOffer = rollCoreChoices([], 101, 3);
    enh = { ...enh, pendingCoreChoices: initialOffer };

    const first = rerollPendingCoreChoices(cs, enh, 202);
    expect(first.ok).toBe(true);
    expect(first.costPaid).toBe(1);
    expect(first.crystalState.crystals).toBe(2);
    expect(first.crystalState.coreRerollsUsed).toBe(1);
    expect(first.enhancements.pendingCoreChoices).toHaveLength(3);
    for (const id of first.enhancements.pendingCoreChoices ?? []) {
      expect(initialOffer).not.toContain(id);
    }

    const second = rerollPendingCoreChoices(first.crystalState, first.enhancements, 303);
    expect(second.ok).toBe(true);
    expect(second.costPaid).toBe(2);
    expect(second.crystalState.crystals).toBe(0);
    expect(second.crystalState.coreRerollsUsed).toBe(2);

    const third = rerollPendingCoreChoices(second.crystalState, second.enhancements, 404);
    expect(third.ok).toBe(false);
    expect(third.crystalState.crystals).toBe(0);
  });

  it("handles crystal shop purchase, passive bonuses, double-buy guard, reroll, and wave refresh", () => {
    let cs = {
      ...createCrystalRunState(77, 10),
      shopOffers: [
        { itemId: "power_bracer" as const, purchased: false },
        { itemId: "pp_max" as const, purchased: false },
        { itemId: "lucky_egg" as const, purchased: false },
      ],
    };

    const p1 = purchaseCrystalShopOffer(cs, 0);
    expect(p1.ok).toBe(true);
    expect(p1.state.bonusTeamAtkPct).toBe(12);
    expect(p1.state.crystals).toBe(7);
    expect(p1.state.shopOffers[0].purchased).toBe(true);

    // Double buy blocked
    expect(purchaseCrystalShopOffer(p1.state, 0).ok).toBe(false);

    const p2 = purchaseCrystalShopOffer(p1.state, 1);
    expect(p2.ok).toBe(true);
    expect(p2.state.bonusStartMana).toBe(25);

    const p3 = purchaseCrystalShopOffer(p2.state, 2);
    expect(p3.ok).toBe(true);
    expect(p3.state.bonusSharedTraining).toBe(0.25);

    const rerolled = rerollCrystalShop(addCrystals(p3.state, 2), 999);
    expect(rerolled.ok).toBe(true);
    expect(rerolled.state.shopOffers).toHaveLength(3);
    expect(rerolled.state.shopOffers.every((o) => !o.purchased)).toBe(true);
    expect(rerolled.state.shopRerollsUsed).toBe(1);

    const refreshed = refreshCrystalShopForWave(rerolled.state, 1234);
    expect(refreshed.shopRerollsUsed).toBe(0);
    expect(refreshed.shopOffers).toHaveLength(3);
    expect(rollCrystalShopOffers(1234, 3)).toHaveLength(3);
  });

  it("supports direct candy levels, TM lowest imprint upgrade, and sharedTrainingBonus", () => {
    const base = createUnitInstance("charmander", "c1", 260, 450, 1);
    const candyRes = grantDirectAbsorbLevels([base], "c1", 2);
    expect(candyRes.updatedUnit.absorbLv).toBe(3);

    // Unit without imprints falls back to +2 LV
    const tmFallback = upgradeUnitLowestImprintOrLevel([base], "c1");
    expect(tmFallback.fallbackLevelsGained).toBe(2);
    expect(tmFallback.updatedUnit.absorbLv).toBe(3);

    // Unit with imprints upgrades the lowest one
    const withImprints = {
      ...base,
      imprints: [
        { skillId: "ember_burn", level: 3 },
        { skillId: "aqua_ring_shield", level: 1 },
      ],
    };
    const tmUpgrade = upgradeUnitLowestImprintOrLevel([withImprints], "c1");
    expect(tmUpgrade.fallbackLevelsGained).toBe(0);
    expect(tmUpgrade.upgradedSkillId).toBe("aqua_ring_shield");
    expect(tmUpgrade.newImprintLevel).toBe(2);

    // sharedTrainingBonus increases teammate training progress
    const target = createUnitInstance("squirtle", "t1", 300, 450, 1);
    const feeder = createUnitInstance("vulpix", "f1", 220, 450, 1);
    const ally = createUnitInstance("bulbasaur", "a1", 200, 450, 1);
    const normalRes = absorbUnit([target, feeder, ally], "f1", "t1");
    const boostedRes = absorbUnit([target, feeder, ally], "f1", "t1", { sharedTrainingBonus: 0.5 });
    const normalAlly = normalRes.roster.find((u) => u.instanceId === "a1")!;
    const boostedAlly = boostedRes.roster.find((u) => u.instanceId === "a1")!;
    const normalTotal = normalAlly.absorbLv + normalAlly.absorbProgress;
    const boostedTotal = boostedAlly.absorbLv + boostedAlly.absorbProgress;
    // bulbasaur is "rare" (1.3x XP cost), so +0.5 shared progress yields +0.5 / 1.3
    expect(boostedTotal - normalTotal).toBeCloseTo(0.5 / 1.3, 4);
  });

  it("enforces MAX_ACTIVE_CORES (2) cap with replacement and accurate nudge recalculation", () => {
    let enh = createInRunEnhancements({ nudgesPerWave: 1 });
    enh = { ...enh, pendingCoreChoices: ["nudge_battery", "fire_amp", "eco_motor"] };

    // Slot 1/2: equip nudge_battery (+1 nudge/wave)
    const r1 = equipOrReplaceCore(enh, "nudge_battery");
    expect(r1.ok).toBe(true);
    expect(r1.state.activeCoreIds).toEqual(["nudge_battery"]);
    expect(r1.state.nudgesPerWave).toBe(2);
    expect(r1.state.nudgesRemaining).toBe(2);

    // Slot 2/2: equip fire_amp
    const r2 = equipOrReplaceCore({ ...r1.state, pendingCoreChoices: ["fire_amp"] }, "fire_amp");
    expect(r2.ok).toBe(true);
    expect(r2.state.activeCoreIds).toEqual(["nudge_battery", "fire_amp"]);

    // Full (2/2) without replaceIndex -> prompts replacement without mutating state
    const fullPending = { ...r2.state, pendingCoreChoices: ["eco_motor"] };
    const needRep = equipOrReplaceCore(fullPending, "eco_motor");
    expect(needRep.ok).toBe(false);
    expect(needRep.needsReplace).toBe(true);
    expect(needRep.state.activeCoreIds).toEqual(["nudge_battery", "fire_amp"]);
    expect(needRep.state.pendingCoreChoices).toEqual(["eco_motor"]);

    // Replace slot 0 (nudge_battery -> eco_motor): nudges drop back from 2 -> 1
    const replaced = equipOrReplaceCore(fullPending, "eco_motor", 0);
    expect(replaced.ok).toBe(true);
    expect(replaced.replacedCoreId).toBe("nudge_battery");
    expect(replaced.state.activeCoreIds).toEqual(["eco_motor", "fire_amp"]);
    expect(replaced.state.nudgesPerWave).toBe(1);
    expect(replaced.state.nudgesRemaining).toBe(1);
    expect(replaced.state.pendingCoreChoices).toBeNull();

    // Skip keeps existing cores and clears modal
    const skipped = skipPendingCoreChoice({ ...replaced.state, pendingCoreChoices: ["water_amp"] });
    expect(skipped.pendingCoreChoices).toBeNull();
    expect(skipped.activeCoreIds).toEqual(["eco_motor", "fire_amp"]);
  });

  it("enforces MAX_CRYSTAL_RELICS (3) cap, replaces stats cleanly, and allows instant items at full slots", () => {
    let cs: CrystalRunState = {
      ...createCrystalRunState(91, 20),
      shopOffers: [
        { itemId: "power_bracer" as const, purchased: false },
        { itemId: "assault_vest" as const, purchased: false },
        { itemId: "amulet_coin" as const, purchased: false },
      ],
    };

    cs = purchaseCrystalShopOffer(cs, 0).state;
    cs = purchaseCrystalShopOffer(cs, 1).state;
    cs = purchaseCrystalShopOffer(cs, 2).state;
    expect(cs.equippedRelics).toEqual(["power_bracer", "assault_vest", "amulet_coin"]);
    expect(cs.bonusTeamAtkPct).toBe(12);
    expect(cs.bonusTeamHpPct).toBe(15);
    expect(cs.bonusGoldPct).toBe(20);

    // 4th passive relic (quick_claw) + instant consumable (big_nugget)
    cs = {
      ...cs,
      shopOffers: [
        { itemId: "quick_claw" as const, purchased: false },
        { itemId: "big_nugget" as const, purchased: false },
        { itemId: "pp_max" as const, purchased: false },
      ],
    };
    const crystalsBeforeFullBuy = cs.crystals;
    const needRep = purchaseCrystalShopOffer(cs, 0);
    expect(needRep.ok).toBe(false);
    expect(needRep.needsReplace).toBe(true);
    expect(needRep.state.crystals).toBe(crystalsBeforeFullBuy);
    expect(needRep.state.shopOffers[0].purchased).toBe(false);

    // Instant consumable still works even at 3/3 relic slots
    const nuggetRes = purchaseCrystalShopOffer(cs, 1);
    expect(nuggetRes.ok).toBe(true);
    expect(nuggetRes.state.equippedRelics).toHaveLength(3);

    // Replace slot 2 (amulet_coin -> quick_claw): bonusGoldPct returns to 0, ATK += 8, mana += 15
    const repRes = purchaseCrystalShopOffer(nuggetRes.state, 0, 2);
    expect(repRes.ok).toBe(true);
    expect(repRes.replacedItemId).toBe("amulet_coin");
    expect(repRes.state.equippedRelics).toEqual(["power_bracer", "assault_vest", "quick_claw"]);
    expect(repRes.state.bonusGoldPct).toBe(0);
    expect(repRes.state.bonusTeamAtkPct).toBe(20); // 12 + 8
    expect(repRes.state.bonusStartMana).toBe(15);
  });

  it("never rolls equipped passive relics or duplicate cores, and returns dropped items to pool", () => {
    let cs: CrystalRunState = {
      ...createCrystalRunState(55, 100),
      shopOffers: [
        { itemId: "power_bracer" as const, purchased: false },
        { itemId: "assault_vest" as const, purchased: false },
        { itemId: "amulet_coin" as const, purchased: false },
      ],
    };
    cs = purchaseCrystalShopOffer(cs, 0).state;
    cs = purchaseCrystalShopOffer(cs, 1).state;
    cs = purchaseCrystalShopOffer(cs, 2).state;

    // Defensive duplicate-buy guard for equipped passive relic
    const dupShopState: CrystalRunState = {
      ...cs,
      shopOffers: [
        { itemId: "amulet_coin" as const, purchased: false },
        { itemId: "big_nugget" as const, purchased: false },
        { itemId: "rare_candy" as const, purchased: false },
      ],
    };
    const dupBuy = purchaseCrystalShopOffer(dupShopState, 0);
    expect(dupBuy.ok).toBe(false);

    // Equipped passive relics never appear across 30 deterministic seeds
    for (let seed = 1; seed <= 30; seed += 1) {
      const rerolled = rerollCrystalShop(cs, seed * 37);
      expect(rerolled.ok).toBe(true);
      for (const offer of rerolled.state.shopOffers) {
        expect(cs.equippedRelics).not.toContain(offer.itemId);
      }
      const refreshed = refreshCrystalShopForWave(cs, seed * 53);
      for (const offer of refreshed.shopOffers) {
        expect(cs.equippedRelics).not.toContain(offer.itemId);
      }
    }

    // Replacing amulet_coin with quick_claw returns amulet_coin to the rollable pool
    const withQuickClaw: CrystalRunState = {
      ...cs,
      shopOffers: [
        { itemId: "quick_claw" as const, purchased: false },
        { itemId: "big_nugget" as const, purchased: false },
        { itemId: "rare_candy" as const, purchased: false },
      ],
    };
    const afterReplace = purchaseCrystalShopOffer(withQuickClaw, 0, 2).state;
    expect(afterReplace.equippedRelics).not.toContain("amulet_coin");
    let sawAmuletAgain = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const refreshed = refreshCrystalShopForWave(afterReplace, seed * 97);
      if (refreshed.shopOffers.some((o) => o.itemId === "amulet_coin")) {
        sawAmuletAgain = true;
      }
      expect(refreshed.shopOffers.some((o) => o.itemId === "quick_claw")).toBe(false);
    }
    expect(sawAmuletAgain).toBe(true);

    // Duplicate core equip guard + returning dropped core to rollCoreChoices pool
    let enh = createInRunEnhancements();
    enh = equipOrReplaceCore(enh, "fire_amp").state;
    expect(equipOrReplaceCore(enh, "fire_amp").ok).toBe(false);
    enh = equipOrReplaceCore(enh, "water_amp").state;
    enh = equipOrReplaceCore(enh, "grass_amp", 0).state; // drops fire_amp
    expect(enh.activeCoreIds).toEqual(["grass_amp", "water_amp"]);

    let sawFireAgain = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const choices = rollCoreChoices(enh.activeCoreIds, seed * 61, 3);
      if (choices.includes("fire_amp")) sawFireAgain = true;
      expect(choices).not.toContain("grass_amp");
      expect(choices).not.toContain("water_amp");
    }
    expect(sawFireAgain).toBe(true);
  });

  it("tracks Slotbound spin-triggered core milestones and post-step progression", () => {
    expect(getCoreSpinProgress(0, 0)).toMatchObject({ current: 0, target: 5, ready: false });
    expect(getCoreSpinProgress(4, 0)).toMatchObject({ current: 4, target: 5, ready: false });
    expect(getCoreSpinProgress(5, 0)).toMatchObject({ current: 5, target: 5, ready: true });
    expect(getCoreSpinProgress(5, 1)).toMatchObject({ current: 0, target: 7, ready: false });
    expect(getCoreSpinProgress(12, 1)).toMatchObject({ current: 7, target: 7, ready: true });
    // After the 6 preset milestones [5,12,22,34,48,64], each next one costs +18 spins
    expect(getCoreSpinProgress(64, 6)).toMatchObject({ current: 0, target: 18, ready: false });
    expect(getCoreSpinProgress(82, 6)).toMatchObject({ current: 18, target: 18, ready: true });
  });

  it("summarizes all 5 new Egg-build Cores and scales late-wave rarity weights", () => {
    const summary = summarizeCoreEffects([
      "egg_twin_hatch",
      "egg_fast_incubator",
      "egg_golden_yolk",
      "egg_shell_blessing",
      "egg_lucky_nest",
    ]);
    expect(summary.eggDoubleSummon).toBe(true);
    expect(summary.eggIncubationDelta).toBe(-1);
    expect(summary.eggHatchBonusLv).toBe(2);
    expect(summary.eggUpgradeRarity).toBe(true);
    expect(summary.eggMatchGoldBonus).toBe(10);
    expect(summary.eggHatchExtraStatPct).toBe(15);
    expect(summary.eggHatchTeamProgress).toBe(2);
    expect(summary.eggHatchCrystalBonus).toBe(1);
    expect(summary.eggNestGoldBonus).toBe(5);
    expect(summary.eggNestNudgeMaxPerWave).toBe(2);
    expect(summary.symbolWeightDelta.joker).toBe(9);

    const earlyCfg = applyWaveRarityEscalation(BASE_CONFIG, 5);
    const lateCfg = applyWaveRarityEscalation(BASE_CONFIG, 25);
    expect(earlyCfg.rarityWeights.legendary).toBe(BASE_CONFIG.rarityWeights.legendary);
    expect(lateCfg.rarityWeights.legendary).toBeGreaterThan(BASE_CONFIG.rarityWeights.legendary);
    expect(lateCfg.rarityWeights.epic).toBeGreaterThan(BASE_CONFIG.rarityWeights.epic);
  });

  it("summarizes and applies all 8 P17 mechanism-driven Cores", () => {
    expect(CORE_LIST).toHaveLength(45);
    const summary = summarizeCoreEffects([
      "spin_rebate_engine",
      "gold_to_power",
      "nudge_jackpot",
      "multi_line_overclock",
      "gluttony_furnace",
      "release_alchemy",
      "all_in_gambler",
      "crystal_overdrive",
    ]);
    expect(summary.multiMatchFullRebateMaxPerWave).toBe(2);
    expect(summary.goldToStatPctPer10).toBe(4);
    expect(summary.goldToStatCapPct).toBe(80);
    expect(summary.missRebateBonus).toBe(5);
    expect(summary.nudgesPerWaveDelta).toBe(2);
    expect(summary.nudgeUpgradeRarity).toBe(true);
    expect(summary.nudgeMatchGoldBonus).toBe(8);
    expect(summary.multiLineTeamProgress).toBe(3);
    expect(summary.multiLineCrystalMaxPerWave).toBe(2);
    expect(summary.absorbGainBonusPct).toBe(60);
    expect(summary.absorbExtraImprintChance).toBe(0.7);
    expect(summary.releaseGoldMultiplier).toBe(2);
    expect(summary.releaseTopCarryProgress).toBe(1.5);
    expect(summary.baseSpinCostDelta).toBe(4);
    expect(summary.allInDoubleSummonChance).toBe(0.65);
    expect(summary.rarityWeightMult.epic).toBe(2.5);
    expect(summary.rarityWeightMult.legendary).toBe(2.5);
    expect(summary.crystalSkillDmgPctPer).toBe(8);
    expect(summary.crystalStartManaPer).toBe(6);
    expect(summary.crystalOverdriveCap).toBe(10);

    // P26: 6 new combo-crit & shield-thorns cores + allowedCoreIds unlock filter
    const p26Summary = summarizeCoreEffects([
      "swift_metronome",
      "crit_prism",
      "phantom_barrage",
      "aegis_capacitor",
      "thorn_coil",
      "nova_counter",
    ]);
    expect(p26Summary.teamAtkSpeedPct).toBe(15);
    expect(p26Summary.everyNAttacksBonusShot).toBe(10);
    expect(p26Summary.teamCritRatePct).toBe(18);
    expect(p26Summary.teamCritDmgPct).toBe(35);
    expect(p26Summary.critManaGain).toBe(6);
    expect(p26Summary.doubleStrikeEveryN).toBe(4);
    expect(p26Summary.startShieldHpPct).toBe(16);
    expect(p26Summary.shieldedAtkPct).toBe(12);
    expect(p26Summary.thornsReflectPct).toBe(35);
    expect(p26Summary.thornsManaGain).toBe(5);
    expect(p26Summary.shieldNovaBurst).toBe(true);

    const allowedOnly = ["fire_amp", "water_amp", "eco_motor", "coin_magnet"];
    for (let s = 1; s <= 15; s += 1) {
      const picks = rollCoreChoices([], s * 31, 3, 2, allowedOnly);
      expect(picks.every((id) => allowedOnly.includes(id))).toBe(true);
    }

    // applyCoresToSlotConfig multiplies rarity weights after additive deltas
    const gamblerCfg = applyCoresToSlotConfig(BASE_CONFIG, ["rarity_filter", "all_in_gambler"]);
    expect(gamblerCfg.rarityWeights.epic).toBe((BASE_CONFIG.rarityWeights.epic + 4) * 2.5);
    expect(gamblerCfg.rarityWeights.legendary).toBe((BASE_CONFIG.rarityWeights.legendary + 3) * 2.5);
    expect(gamblerCfg.baseSpinCost).toBe(BASE_CONFIG.baseSpinCost + 4);

    // gluttony_furnace: +60% absorb gain + guaranteed extra imprint upgrade at chance=1
    const target = createUnitInstance("squirtle", "g_t", 300, 450, 1);
    const feeder = createUnitInstance("vulpix", "g_f", 220, 450, 1);
    const baseAbs = absorbUnit([target, feeder], "g_f", "g_t", { seed: 42 });
    const glutAbs = absorbUnit([target, feeder], "g_f", "g_t", {
      seed: 42,
      absorbGainBonusPct: 60,
      absorbExtraImprintChance: 1,
    });
    expect(glutAbs.rawProgressGained).toBeGreaterThan(baseAbs.rawProgressGained * 1.55);
    expect(glutAbs.updatedTarget.imprints[0].level).toBe(baseAbs.updatedTarget.imprints[0].level + 1);

    // release_alchemy: ×2 gold and boosts top-LV surviving carry
    let run = createNewRun(501, { starterSpeciesId: "charmander" });
    const carry = createUnitInstance("moltres", "carry_1", 260, 450, 12);
    const fodder = createUnitInstance("magikarp", "fodder_1", 200, 450, 1);
    run = { ...run, roster: [carry, fodder] };
    const expectedBaseGold = getUnitReleaseGold(fodder);
    const rel = releaseUnitFromRoster(run, "fodder_1", [], {
      releaseGoldMultiplier: 2,
      releaseTopCarryProgress: 1.5,
    });
    expect(rel.goldGained).toBe(expectedBaseGold * 2);
    expect(rel.boostedUnitId).toBe("carry_1");
    const boostedCarry = rel.run.roster.find((u) => u.instanceId === "carry_1")!;
    expect(boostedCarry.absorbLv + boostedCarry.absorbProgress).toBeGreaterThan(
      carry.absorbLv + carry.absorbProgress,
    );

    // nudgeUpgradeRarity upgrades even non-joker matches by 1 rarity tier
    const commonOnlyCfg: SlotConfig = {
      ...BASE_CONFIG,
      rarityWeights: { common: 100, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
    };
    const upgradedSummon = summonElementsToRoster(createNewRun(9, { starterSpeciesId: "charmander" }), ["fire"], {
      effectiveSlotConfig: commonOnlyCfg,
      nudgeUpgradeRarity: true,
      seedSalt: 11,
    });
    expect(upgradedSummon.summoned[0].rarity).toBe("uncommon");

    // allInDoubleSummonChance=1 guarantees extra copy on every match
    let matchedCount = 0;
    let totalSummoned = 0;
    for (let s = 1; s <= 30 && matchedCount === 0; s += 1) {
      const r = createNewRun(s * 17, { starterSpeciesId: "charmander", initialGold: 100 });
      const res = performRunSpin(r, { allInDoubleSummonChance: 1 });
      if (res.spinResult.matches.length > 0) {
        matchedCount = res.spinResult.matches.length;
        totalSummoned = res.summoned.length;
      }
    }
    expect(matchedCount).toBeGreaterThan(0);
    expect(totalSummoned).toBe(matchedCount * 2);
  });

  it("supports 8 P20 low-tier economy/combat cores and expandable 6-slot core/relic caps", () => {
    const lowTierSummary = summarizeCoreEffects([
      "coin_magnet",
      "lucky_penny",
      "spin_cashback",
      "gym_ration",
      "training_weights",
      "gold_interest",
      "bounty_hunter_core",
      "mana_spring",
    ]);
    expect(lowTierSummary.goldClearBonusPct).toBe(30);
    expect(lowTierSummary.missRebateBonus).toBe(4);
    expect(lowTierSummary.waveStartGoldBonus).toBe(6);
    expect(lowTierSummary.releaseGoldFlatBonus).toBe(3);
    expect(lowTierSummary.matchGoldBonus).toBe(3);
    expect(lowTierSummary.teamAtkPct).toBe(6);
    expect(lowTierSummary.teamHpPct).toBe(6);
    expect(lowTierSummary.waveInterestPct).toBe(10);
    expect(lowTierSummary.waveInterestCap).toBe(18);
    expect(lowTierSummary.killGoldBonus).toBe(1);
    expect(lowTierSummary.startManaBonus).toBe(12);
    expect(lowTierSummary.skillDmgPctBonus).toBe(8);

    // releaseGoldFlatBonus adds flat gold on release
    let relRun = createNewRun(303, { starterSpeciesId: "charmander" });
    const fodder = createUnitInstance("magikarp", "p20_f", 200, 450, 1);
    relRun = { ...relRun, roster: [...relRun.roster, fodder] };
    const relBase = getUnitReleaseGold(fodder);
    const relRes = releaseUnitFromRoster(relRun, "p20_f", [], { releaseGoldFlatBonus: 3 });
    expect(relRes.goldGained).toBe(relBase + 3);

    // equipOrReplaceCore supports dynamic maxCores up to 6
    let enh = createInRunEnhancements();
    const sixCores = [
      "coin_magnet",
      "lucky_penny",
      "spin_cashback",
      "gym_ration",
      "training_weights",
      "gold_interest",
    ];
    for (const id of sixCores) {
      const r = equipOrReplaceCore(enh, id, undefined, 6);
      expect(r.ok).toBe(true);
      enh = r.state;
    }
    expect(enh.activeCoreIds).toHaveLength(6);
    const needReplace = equipOrReplaceCore(enh, "mana_spring", undefined, 6);
    expect(needReplace.needsReplace).toBe(true);

    // purchaseCrystalShopOffer supports dynamic maxRelics up to 6
    let cs: CrystalRunState = {
      ...createCrystalRunState(404, 50),
      equippedRelics: ["power_bracer", "assault_vest", "pp_max", "lucky_egg", "amulet_coin"],
      shopOffers: [{ itemId: "quick_claw", purchased: false }],
    };
    const buy6 = purchaseCrystalShopOffer(cs, 0, undefined, 6);
    expect(buy6.ok).toBe(true);
    expect(buy6.state.equippedRelics).toHaveLength(6);
    const buy7 = purchaseCrystalShopOffer(
      { ...buy6.state, shopOffers: [{ itemId: "power_bracer", purchased: false }] },
      0,
      undefined,
      6,
    );
    expect(buy7.ok).toBe(false);
  });

  it("keeps 0-weight inactive elements at 0 under amp cores and filters inactive *_amp cores from rolls", () => {
    const withInactiveAmp = applyCoresToSlotConfig(BASE_CONFIG, ["ice_amp", "dragon_amp", "fire_amp"]);
    expect(withInactiveAmp.symbolWeights.fire).toBe(26);
    expect(withInactiveAmp.symbolWeights.ice).toBe(0);
    expect(withInactiveAmp.symbolWeights.dragon).toBe(0);

    const activeFive: ElementType[] = ["fire", "water", "grass", "electric", "psychic"];
    const inactiveCoreIds = new Set(["ice_amp", "dragon_amp", "fighting_amp", "steel_amp", "dark_amp", "normal_amp"]);
    for (let seed = 1; seed <= 80; seed += 1) {
      const picks = rollCoreChoices([], seed * 19, 3, 0, undefined, activeFive);
      for (const id of picks) {
        expect(inactiveCoreIds.has(id), `inactive core ${id} should be filtered out`).toBe(false);
      }
    }
  });
});
