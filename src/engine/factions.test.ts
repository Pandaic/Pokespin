import { describe, expect, it } from "vitest";
import type { WaveConfig } from "../core/types";
import {
  BASE_FACTION_IDS,
  POKEMON_LIST,
  SPECIES_PROMOTION_BRANCHES,
  getSpeciesPromotionBranches,
} from "../data";
import {
  absorbUnit,
  chooseUnitPromotion,
  computeActiveFactions,
  createUnitInstance,
} from "./absorption";
import { createBattleState, stepBattle } from "./battleSim";
import {
  computeMetaModifiers,
  createDefaultMetaSave,
  upgradeMetaNode,
} from "./metaProgression";

describe("10-Faction progression & Tier-2 promotion 2-choose-1", () => {
  it("defines 2 promotion branches for all 60 ally species with valid base fallbacks", () => {
    expect(POKEMON_LIST).toHaveLength(60);
    expect(Object.keys(SPECIES_PROMOTION_BRANCHES)).toHaveLength(60);
    for (const species of POKEMON_LIST) {
      const pair = getSpeciesPromotionBranches(species.id);
      expect(pair, `missing branches for ${species.id}`).toBeDefined();
      expect(pair![0].id).not.toBe(pair![1].id);
      expect(BASE_FACTION_IDS).toContain(pair![0].fallbackFaction);
      expect(BASE_FACTION_IDS).toContain(pair![1].fallbackFaction);
    }
  });

  it("unlocks only 5 base factions by default and expands via meta tree", () => {
    let save = createDefaultMetaSave();
    let mods = computeMetaModifiers(save);
    expect(mods.unlockedFactions).toHaveLength(5);
    expect(mods.unlockedFactions).toContain("sun");
    expect(mods.unlockedFactions).not.toContain("arcane");

    save = { ...save, stardust: 500 };
    save = upgradeMetaNode(save, "faction_arcane");
    mods = computeMetaModifiers(save);
    expect(mods.unlockedFactions).toContain("arcane");
  });

  it("triggers 2-choose-1 on Tier-2 evolution, falls back locked factions, and deduplicates identical branches", () => {
    const c1 = createUnitInstance("charmander", "c1", 200, 450, 1);
    const feeder1 = createUnitInstance("moltres", "f1", 240, 450, 1);
    const res1 = absorbUnit([c1, feeder1], "f1", "c1", { seed: 11 });
    expect(res1.updatedTarget.evolutionStage).toBe(2);
    expect(res1.updatedTarget.pendingPromotionChoices).toEqual([
      "charmander_sun",
      "charmander_berserk",
    ]);

    // Locked advanced faction ("berserk") falls back cleanly to "overdrive"
    const promotedLocked = chooseUnitPromotion(
      res1.roster,
      "c1",
      "charmander_berserk",
      BASE_FACTION_IDS,
    );
    expect(promotedLocked[0].factionId).toBe("overdrive");
    expect(promotedLocked[0].pendingPromotionChoices).toBeNull();

    // Two identical (speciesId, branchId) units count ONLY ONCE toward synergy
    const c2 = {
      ...createUnitInstance("charmander", "c2", 260, 450, 8),
      promotionBranchId: "charmander_sun",
      factionId: "sun" as const,
    };
    const c3 = {
      ...createUnitInstance("charmander", "c3", 280, 450, 8),
      promotionBranchId: "charmander_sun",
      factionId: "sun" as const,
    };
    const g1 = {
      ...createUnitInstance("growlithe", "g1", 300, 450, 8),
      promotionBranchId: "growlithe_sun",
      factionId: "sun" as const,
    };

    const dupSummary = computeActiveFactions([c2, c3], BASE_FACTION_IDS);
    expect(dupSummary.find((f) => f.factionId === "sun")?.count).toBe(1);
    expect(dupSummary.find((f) => f.factionId === "sun")?.activeTier).toBe(0);

    const distinctSummary = computeActiveFactions([c2, c3, g1], BASE_FACTION_IDS);
    expect(distinctSummary.find((f) => f.factionId === "sun")?.count).toBe(2);
    expect(distinctSummary.find((f) => f.factionId === "sun")?.activeTier).toBe(2);
  });

  it("activates Bastion start shield and Wish revive during battle", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "阵营战斗测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const u1 = {
      ...createUnitInstance("squirtle", "u1", 300, 450, 8),
      promotionBranchId: "squirtle_bastion",
      factionId: "bastion" as const,
    };
    const u2 = {
      ...createUnitInstance("lapras", "u2", 340, 450, 8),
      promotionBranchId: "lapras_bastion",
      factionId: "bastion" as const,
    };
    const state = createBattleState([u1, u2], wave, 10, 10, 77, {
      unlockedFactions: [...BASE_FACTION_IDS, "wish"],
    });
    expect(state.units[0].shieldHp).toBeGreaterThan(0);

    const w1 = createUnitInstance("moltres", "w1", 300, 450, 1, [...BASE_FACTION_IDS, "wish"]);
    const w2 = createUnitInstance("mew", "w2", 340, 450, 1, [...BASE_FACTION_IDS, "wish"]);
    const wishState = createBattleState([w1, w2], wave, 10, 10, 88, {
      unlockedFactions: [...BASE_FACTION_IDS, "wish"],
    });
    expect(wishState.wishRevivesRemaining).toBe(1);
    wishState.enemies.push({
      instanceId: "killer",
      enemyId: "onix",
      element: "fire",
      isBoss: false,
      maxHp: 5000,
      hp: 5000,
      atk: 99999,
      attackRange: 100,
      attackInterval: 1,
      moveSpeed: 0,
      goldReward: 5,
      x: 330,
      y: 450,
      cooldown: 0,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      cursedTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });
    stepBattle(wishState, 0.05);
    expect(wishState.wishRevivesRemaining).toBe(0);
    expect(wishState.units.every((u) => u.alive)).toBe(true);
  });
});
