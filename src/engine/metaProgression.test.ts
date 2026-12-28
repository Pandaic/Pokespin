import { describe, it, expect } from "vitest";
import { POKEMON_LIST, POKEMON_SPECIES } from "../data/pokemon";
import { HELD_ITEMS } from "../data/heldItems";
import { getCanonicalSecondaryType } from "../data/ascensionSkills";
import type { ElementType } from "../core/types";
import {
  META_BRANCH_LABELS,
  META_NODES,
  META_NODE_LIST,
  UNLOCKABLE_STARTERS,
} from "../data/metaTree";
import { buildEndlessWave, buildStageWaves, DIFFICULTY_LIST, STAGE_MAP_LIST } from "../data/stages";
import { ACHIEVEMENT_LIST } from "../data/achievements";
import {
  BASE_COMMAND_LIMIT,
  BASE_NUDGES_PER_WAVE,
  DEFAULT_STARTER_ID,
  JUDGMENT_CLEAR_BONUS,
  MAX_COMMAND_LIMIT,
  POKEDEX_TIER_ATK_PCT,
  POKEDEX_TIER_HP_PCT,
  STARDUST_PER_BOSS_WAVE,
  STARDUST_PER_ENDLESS_BOSS_WAVE,
  STARDUST_PER_JUDGMENT_WAVE,
  STARDUST_PER_NEW_POKEDEX_FORM,
  STARDUST_PER_WAVE,
  VICTORY_BONUS,
  buildSlotConfigForActiveElements,
  calculateRunStardust,
  canUpgradeMetaNode,
  claimUnlockedAchievements,
  computeMetaModifiers,
  countClaimedAchievements,
  countMilestoneWaves,
  countClearedStages,
  createDefaultMetaSave,
  getMetaNodeRank,
  getEffectiveBattleSpeed,
  getNextUnlockedBattleSpeed,
  getSelectedDifficulty,
  getSelectedMapId,
  getUnlockedStarterIds,
  isDifficultyUnlocked,
  isMapUnlocked,
  isStageCleared,
  recordEndlessExtension,
  recordRunCompletion,
  recordSeenForms,
  resolveRunActiveElements,
  selectStageAndDifficulty,
  selectStarter,
  setSelectedSlotElements,
  upgradeMetaNode,
} from "./metaProgression";
import { createNewRun, enterEndlessMode, performRunSpin, startWaveBattle, tickRunBattle } from "./runState";
import {
  absorbUnit,
  chooseUnitAscension,
  chooseUnitPromotion,
  createUnitInstance,
  grantDirectAbsorbLevels,
  selectHeldItem,
} from "./absorption";
import { createBattleState, stepBattle } from "./battleSim";
import { computeSlotOdds, rollCoreChoices } from "./inRunSystems";
import { drawElementPoolModal, drawStartMenu } from "../ui/metaOverlay";
import { drawInspectorHoverTooltip, drawUnitDetailPanel } from "../ui/hudPanel";
import type { MetaSaveData } from "./metaProgression";
import { DEFAULT_UNLOCKED_CORE_IDS, CORE_LIST } from "../data/cores";
import { AWAKENING_ABSORB_LV } from "../data/heldItems";
import { SAME_ELEMENT_ABSORB_BONUS } from "../data/imprints";
import {
  LEGACY_META_SAVE_STORAGE_KEY,
  META_SAVE_STORAGE_KEY,
  exportMetaSaveJson,
  importMetaSaveJson,
  loadMetaSave,
  persistMetaSave,
  resetMetaSave,
} from "../storage/saveStore";

// ==================== 测试辅助 ====================

function withStardust(save: MetaSaveData, amount: number): MetaSaveData {
  return { ...save, stardust: amount };
}

function purchaseAll(save: MetaSaveData): MetaSaveData {
  let next: MetaSaveData = { ...save, stardust: 100000 };
  for (const node of META_NODE_LIST) {
    for (let i = 0; i < node.maxRank; i += 1) {
      next = upgradeMetaNode(next, node.id);
    }
  }
  return next;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      const keys = Array.from(map.keys());
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function installMockStorage(storage: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  return () => {
    if (original) {
      Object.defineProperty(globalThis, "localStorage", original);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  };
}

// ==================== 1. 天赋树配置 ====================

describe("metaTree configuration", () => {
  it("defines 7 branches and 36 nodes covering command/economy/slot/awakening/factions/cores/elements", () => {
    expect(Object.keys(META_BRANCH_LABELS).sort()).toEqual([
      "awakening",
      "command",
      "cores",
      "economy",
      "elements",
      "factions",
      "slot",
    ]);
    expect(META_BRANCH_LABELS.command).toBe("统帅");
    expect(META_BRANCH_LABELS.economy).toBe("经济");
    expect(META_BRANCH_LABELS.slot).toBe("转盘");
    expect(META_BRANCH_LABELS.awakening).toBe("觉醒");
    expect(META_BRANCH_LABELS.factions).toBe("阵营");
    expect(META_BRANCH_LABELS.cores).toBe("核心库");
    expect(META_BRANCH_LABELS.elements).toBe("属性池");

    expect(META_NODE_LIST.length).toBe(36);
    expect(Object.keys(META_NODES).length).toBe(META_NODE_LIST.length);

    const ids = META_NODE_LIST.map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);

    const branches = new Set(META_NODE_LIST.map((node) => node.branch));
    expect(Array.from(branches).sort()).toEqual([
      "awakening",
      "command",
      "cores",
      "economy",
      "elements",
      "factions",
      "slot",
    ]);

    for (const node of META_NODE_LIST) {
      expect(META_NODES[node.id]).toBe(node);
      expect(typeof node.name).toBe("string");
      expect(node.name.length).toBeGreaterThan(0);
      expect(node.description.length).toBeGreaterThan(0);
      expect(node.cost).toBeGreaterThan(0);
      expect(node.maxRank).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(node.effectPerRank)).toBe(true);
      if (node.requires) {
        for (const req of node.requires) {
          expect(META_NODES[req]).toBeDefined();
          expect(req).not.toBe(node.id);
        }
      }
    }
  });

  it("matches the task card's node coverage and key parameters", () => {
    const expected: Record<string, { branch: string; maxRank: number; effectPerRank: number; cost: number }> = {
      cmd_limit_1: { branch: "command", maxRank: 1, effectPerRank: 1, cost: 40 },
      cmd_limit_2: { branch: "command", maxRank: 1, effectPerRank: 1, cost: 70 },
      cmd_limit_3: { branch: "command", maxRank: 1, effectPerRank: 1, cost: 110 },
      gym_hp: { branch: "command", maxRank: 2, effectPerRank: 1, cost: 25 },
      battle_speed_2x: { branch: "command", maxRank: 1, effectPerRank: 1, cost: 25 },
      battle_speed_4x: { branch: "command", maxRank: 1, effectPerRank: 1, cost: 60 },
      start_gold: { branch: "economy", maxRank: 3, effectPerRank: 10, cost: 20 },
      spin_discount: { branch: "economy", maxRank: 1, effectPerRank: -1, cost: 40 },
      bounty: { branch: "economy", maxRank: 2, effectPerRank: 0.1, cost: 30 },
      nudge_cap: { branch: "slot", maxRank: 2, effectPerRank: 1, cost: 35 },
      joker_rate: { branch: "slot", maxRank: 2, effectPerRank: 1, cost: 30 },
      core_luck: { branch: "slot", maxRank: 1, effectPerRank: 1, cost: 55 },
      core_slot_cap: { branch: "slot", maxRank: 4, effectPerRank: 1, cost: 45 },
      relic_slot_cap: { branch: "economy", maxRank: 3, effectPerRank: 1, cost: 50 },
      dormant_power: { branch: "awakening", maxRank: 1, effectPerRank: -10, cost: 80 },
      starter_unlock: { branch: "awakening", maxRank: 1, effectPerRank: 1, cost: 50 },
      same_elem_refine: { branch: "awakening", maxRank: 2, effectPerRank: 0.05, cost: 40 },
      legendary_spark: { branch: "awakening", maxRank: 2, effectPerRank: 0.5, cost: 45 },
      faction_arcane: { branch: "factions", maxRank: 1, effectPerRank: 1, cost: 45 },
      faction_curse: { branch: "factions", maxRank: 1, effectPerRank: 1, cost: 60 },
      faction_berserk: { branch: "factions", maxRank: 1, effectPerRank: 1, cost: 75 },
      faction_workshop: { branch: "factions", maxRank: 1, effectPerRank: 1, cost: 90 },
      faction_wish: { branch: "factions", maxRank: 1, effectPerRank: 1, cost: 120 },
      unlock_core_egg: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 55 },
      unlock_core_tycoon: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 60 },
      unlock_core_nudge: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 65 },
      unlock_core_combo: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 70 },
      unlock_core_alchemy: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 75 },
      unlock_core_thorns: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 80 },
      unlock_core_gambler: { branch: "cores", maxRank: 1, effectPerRank: 1, cost: 85 },
      unlock_elem_normal: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 45 },
      unlock_elem_ice: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 50 },
      unlock_elem_fighting: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 55 },
      unlock_elem_steel: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 60 },
      unlock_elem_dark: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 65 },
      unlock_elem_dragon: { branch: "elements", maxRank: 1, effectPerRank: 1, cost: 70 },
    };
    expect(Object.keys(expected).sort()).toEqual(Object.keys(META_NODES).sort());
    for (const [id, spec] of Object.entries(expected)) {
      const node = META_NODES[id];
      expect(node.branch).toBe(spec.branch);
      expect(node.maxRank).toBe(spec.maxRank);
      expect(node.effectPerRank).toBe(spec.effectPerRank);
      expect(node.cost).toBe(spec.cost);
    }
    expect(META_NODES.cmd_limit_2.requires).toEqual(["cmd_limit_1"]);
    expect(META_NODES.cmd_limit_3.requires).toEqual(["cmd_limit_2"]);
    expect(META_NODES.cmd_limit_1.requires).toBeUndefined();
    expect(META_NODES.gym_hp.requires).toBeUndefined();
    expect(META_NODES.battle_speed_2x.requires).toBeUndefined();
    expect(META_NODES.battle_speed_4x.requires).toEqual(["battle_speed_2x"]);
  });

  it("lists 5 unlockable starters: charmander default, the other 4 require starter_unlock", () => {
    expect(UNLOCKABLE_STARTERS).toHaveLength(5);
    expect(UNLOCKABLE_STARTERS.map((s) => s.speciesId)).toEqual([
      "charmander",
      "squirtle",
      "bulbasaur",
      "pichu",
      "abra",
    ]);
    const defaultOnes = UNLOCKABLE_STARTERS.filter((s) => !s.requiresNodeId);
    expect(defaultOnes.map((s) => s.speciesId)).toEqual(["charmander"]);
    for (const starter of UNLOCKABLE_STARTERS) {
      const species = POKEMON_SPECIES[starter.speciesId];
      expect(species).toBeDefined();
      expect(species.forms[0].assetKey).toBe(starter.assetKey);
      expect(species.element).toBe(starter.element);
      if (starter.speciesId !== "charmander") {
        expect(starter.requiresNodeId).toBe("starter_unlock");
      }
    }
  });
});

// ==================== 2. 默认存档 & 默认加成 ====================

describe("meta progression defaults", () => {
  it("createDefaultMetaSave returns a clean fresh default save", () => {
    const save = createDefaultMetaSave();
    expect(save).toEqual({
      version: 1,
      stardust: 0,
      totalRuns: 0,
      bestWave: 0,
      victories: 0,
      nodeRanks: {},
      pokedex: {},
      selectedStarterId: "charmander",
    });
    expect(save.selectedStarterId).toBe(DEFAULT_STARTER_ID);

    // 每次返回全新对象，嵌套字段互不共享
    const another = createDefaultMetaSave();
    expect(another).not.toBe(save);
    expect(another.nodeRanks).not.toBe(save.nodeRanks);
    expect(another.pokedex).not.toBe(save.pokedex);
  });

  it("computeMetaModifiers returns documented baseline modifiers for a fresh save", () => {
    const mods = computeMetaModifiers(createDefaultMetaSave());
    expect(mods).toEqual({
      commandLimit: BASE_COMMAND_LIMIT,
      bonusBaseHp: 0,
      bonusStartGold: 0,
      bonusStartCrystals: 0,
      maxActiveCores: 2,
      maxCrystalRelics: 3,
      maxBattleSpeed: 1,
      spinCostStepDelta: 0,
      goldMultiplier: 1,
      nudgesPerWave: BASE_NUDGES_PER_WAVE,
      jokerWeightBonus: 0,
      coreRarityBoost: 0,
      awakeningLv: AWAKENING_ABSORB_LV,
      sameElementBonus: SAME_ELEMENT_ABSORB_BONUS,
      legendaryWeightBonus: 0,
      unlockedStarters: ["charmander"],
      unlockedFactions: ["sun", "rain", "bastion", "bloom", "overdrive"],
      unlockedCoreIds: [...DEFAULT_UNLOCKED_CORE_IDS],
      unlockedElements: ["fire", "water", "grass", "electric", "psychic"],
      pokedexCount: 0,
      pokedexAtkPct: 0,
      pokedexHpPct: 0,
    });
    expect(mods.commandLimit).toBe(4);
    expect(MAX_COMMAND_LIMIT).toBe(6);
    expect(mods.awakeningLv).toBe(30);
    expect(mods.sameElementBonus).toBe(0.15);
  });

  it("ignores unknown node ids and clamps out-of-range ranks when computing modifiers", () => {
    const corrupted: MetaSaveData = {
      ...createDefaultMetaSave(),
      nodeRanks: {
        not_a_node: 99,
        cmd_limit_1: 5, // 超过 maxRank 1 → 截断为 1
        gym_hp: 9, // 超过 maxRank 2 → 截断为 2
        start_gold: -3, // 负数 → 视为 0
        cmd_limit_2: Number.NaN,
      },
    };
    const mods = computeMetaModifiers(corrupted);
    expect(mods.commandLimit).toBe(5);
    expect(mods.bonusBaseHp).toBe(2);
    expect(mods.bonusStartGold).toBe(0);
    expect(getMetaNodeRank(corrupted, "cmd_limit_1")).toBe(1);
    expect(getMetaNodeRank(corrupted, "gym_hp")).toBe(2);
    expect(getMetaNodeRank(corrupted, "start_gold")).toBe(0);
    expect(getMetaNodeRank(corrupted, "not_a_node")).toBe(0);
  });
});

// ==================== 3. 前置依赖 / 星尘校验 / 升级 ====================

describe("canUpgradeMetaNode and upgradeMetaNode", () => {
  it("rejects unknown nodes with cost 0", () => {
    const save = withStardust(createDefaultMetaSave(), 1000);
    expect(canUpgradeMetaNode(save, "does_not_exist")).toEqual({
      ok: false,
      cost: 0,
      reason: "unknown_node",
    });
    // 不可购买时原样返回（同一引用，不修改）
    expect(upgradeMetaNode(save, "does_not_exist")).toBe(save);
  });

  it("rejects upgrades when stardust is insufficient", () => {
    const save = withStardust(createDefaultMetaSave(), 39);
    const check = canUpgradeMetaNode(save, "cmd_limit_1");
    expect(check.ok).toBe(false);
    expect(check.cost).toBe(40);
    expect(check.reason).toBe("insufficient_stardust");
    expect(upgradeMetaNode(save, "cmd_limit_1")).toBe(save);
    expect(save.stardust).toBe(39);
  });

  it("enforces prerequisite chains before allowing purchase", () => {
    let save = withStardust(createDefaultMetaSave(), 500);

    // cmd_limit_2 需要 cmd_limit_1
    const blocked2 = canUpgradeMetaNode(save, "cmd_limit_2");
    expect(blocked2.ok).toBe(false);
    expect(blocked2.cost).toBe(70);
    expect(blocked2.reason).toBe("missing_prerequisite");
    expect(upgradeMetaNode(save, "cmd_limit_2")).toBe(save);

    // cmd_limit_3 需要 cmd_limit_2（进而需要 cmd_limit_1）
    const blocked3 = canUpgradeMetaNode(save, "cmd_limit_3");
    expect(blocked3.ok).toBe(false);
    expect(blocked3.reason).toBe("missing_prerequisite");

    // 先买 I，再解锁 II 的购买资格
    save = upgradeMetaNode(save, "cmd_limit_1");
    expect(save.stardust).toBe(460);
    expect(save.nodeRanks.cmd_limit_1).toBe(1);
    expect(canUpgradeMetaNode(save, "cmd_limit_2")).toEqual({ ok: true, cost: 70 });
    // 此时 III 仍被 II 卡住
    expect(canUpgradeMetaNode(save, "cmd_limit_3").reason).toBe("missing_prerequisite");

    save = upgradeMetaNode(save, "cmd_limit_2");
    expect(save.stardust).toBe(390);
    expect(save.nodeRanks.cmd_limit_2).toBe(1);
    expect(canUpgradeMetaNode(save, "cmd_limit_3")).toEqual({ ok: true, cost: 110 });
  });

  it("rejects upgrades at max rank", () => {
    let save = withStardust(createDefaultMetaSave(), 1000);

    // 单级节点
    save = upgradeMetaNode(save, "cmd_limit_1");
    const maxed = canUpgradeMetaNode(save, "cmd_limit_1");
    expect(maxed).toEqual({ ok: false, cost: 40, reason: "max_rank" });
    expect(upgradeMetaNode(save, "cmd_limit_1")).toBe(save);
    expect(save.stardust).toBe(960);

    // 多级节点 gym_hp：最多 2 级
    save = upgradeMetaNode(save, "gym_hp");
    expect(getMetaNodeRank(save, "gym_hp")).toBe(1);
    expect(canUpgradeMetaNode(save, "gym_hp")).toEqual({ ok: true, cost: 25 });
    save = upgradeMetaNode(save, "gym_hp");
    expect(getMetaNodeRank(save, "gym_hp")).toBe(2);
    expect(canUpgradeMetaNode(save, "gym_hp")).toEqual({ ok: false, cost: 25, reason: "max_rank" });
    const before = save.stardust;
    expect(upgradeMetaNode(save, "gym_hp")).toBe(save);
    expect(save.stardust).toBe(before);
    expect(save.stardust).toBe(910);
  });

  it("is immutable: upgrading never mutates the input save or its nested records", () => {
    const original = withStardust(createDefaultMetaSave(), 200);
    const originalSnapshot = JSON.stringify(original);
    const nodeRanksRef = original.nodeRanks;

    const upgraded = upgradeMetaNode(original, "gym_hp");
    expect(upgraded).not.toBe(original);
    expect(upgraded.nodeRanks).not.toBe(nodeRanksRef);
    expect(upgraded.stardust).toBe(175);
    expect(upgraded.nodeRanks.gym_hp).toBe(1);
    expect(original.stardust).toBe(200);
    expect(original.nodeRanks).toEqual({});
    expect(JSON.stringify(original)).toBe(originalSnapshot);
  });

  it("applies all branch effects through computeMetaModifiers", () => {
    const full = purchaseAll(createDefaultMetaSave());
    const mods = computeMetaModifiers(full);
    expect(mods.commandLimit).toBe(6);
    expect(mods.bonusBaseHp).toBe(2);
    expect(mods.bonusStartGold).toBe(30);
    expect(mods.bonusStartCrystals).toBe(1);
    expect(mods.maxActiveCores).toBe(6);
    expect(mods.maxCrystalRelics).toBe(6);
    expect(mods.maxBattleSpeed).toBe(4);
    expect(mods.spinCostStepDelta).toBe(-1);
    expect(mods.goldMultiplier).toBe(1.2);
    expect(mods.nudgesPerWave).toBe(3);
    expect(mods.jokerWeightBonus).toBe(2);
    expect(mods.coreRarityBoost).toBe(1);
    expect(mods.awakeningLv).toBe(20);
    expect(mods.sameElementBonus).toBe(0.25);
    expect(mods.legendaryWeightBonus).toBe(1);
    expect(mods.unlockedStarters).toEqual(["charmander", "squirtle", "bulbasaur", "pichu", "abra"]);
  });

  it("raises command limit 4 -> 5 -> 6 and cmd_limit_3 grants +1 starting Crystal instead", () => {
    let save = withStardust(createDefaultMetaSave(), 1000);
    expect(computeMetaModifiers(save).commandLimit).toBe(4);
    expect(computeMetaModifiers(save).bonusStartCrystals).toBe(0);

    save = upgradeMetaNode(save, "cmd_limit_1");
    expect(computeMetaModifiers(save).commandLimit).toBe(5);

    save = upgradeMetaNode(save, "cmd_limit_2");
    expect(computeMetaModifiers(save).commandLimit).toBe(6);

    save = upgradeMetaNode(save, "cmd_limit_3");
    expect(computeMetaModifiers(save).commandLimit).toBe(6);
    expect(computeMetaModifiers(save).bonusStartCrystals).toBe(1);

    // 即便存档被注入非法超高等级，也被截断且上限为 6
    const inflated: MetaSaveData = { ...save, nodeRanks: { ...save.nodeRanks, cmd_limit_1: 99 } };
    expect(computeMetaModifiers(inflated).commandLimit).toBe(6);
  });

  it("gates 2x/4x battle speed behind sequential meta tree nodes and smooths effective speed", () => {
    let save = withStardust(createDefaultMetaSave(), 200);
    expect(computeMetaModifiers(save).maxBattleSpeed).toBe(1);
    expect(canUpgradeMetaNode(save, "battle_speed_4x")).toEqual({
      ok: false,
      cost: 60,
      reason: "missing_prerequisite",
    });
    expect(getNextUnlockedBattleSpeed(1, 1)).toBe(1);

    save = upgradeMetaNode(save, "battle_speed_2x");
    expect(computeMetaModifiers(save).maxBattleSpeed).toBe(2);
    expect(save.stardust).toBe(175);
    expect(getNextUnlockedBattleSpeed(1, 2)).toBe(2);
    expect(getNextUnlockedBattleSpeed(2, 2)).toBe(1);
    expect(getNextUnlockedBattleSpeed(4, 2)).toBe(1);

    save = upgradeMetaNode(save, "battle_speed_4x");
    expect(computeMetaModifiers(save).maxBattleSpeed).toBe(4);
    expect(save.stardust).toBe(115);
    expect(getNextUnlockedBattleSpeed(1, 4)).toBe(2);
    expect(getNextUnlockedBattleSpeed(2, 4)).toBe(4);
    expect(getNextUnlockedBattleSpeed(4, 4)).toBe(1);

    const eff1 = getEffectiveBattleSpeed(1);
    const eff2 = getEffectiveBattleSpeed(2);
    const eff4 = getEffectiveBattleSpeed(4);
    expect(eff1).toBe(1.0);
    expect(eff2).toBeGreaterThan(eff1);
    expect(eff4).toBeGreaterThan(eff2);
    expect(eff4).toBe(2.75);
    expect(eff4).toBeLessThan(3.0);
  });

  it("accumulates multi-rank economy/slot/awakening nodes per level", () => {
    let save = withStardust(createDefaultMetaSave(), 1000);
    save = upgradeMetaNode(save, "start_gold");
    expect(computeMetaModifiers(save).bonusStartGold).toBe(10);
    save = upgradeMetaNode(save, "start_gold");
    expect(computeMetaModifiers(save).bonusStartGold).toBe(20);
    save = upgradeMetaNode(save, "start_gold");
    expect(computeMetaModifiers(save).bonusStartGold).toBe(30);
    expect(canUpgradeMetaNode(save, "start_gold").reason).toBe("max_rank");
    expect(save.stardust).toBe(940); // 1000 - 3 * 20

    save = upgradeMetaNode(save, "bounty");
    expect(computeMetaModifiers(save).goldMultiplier).toBe(1.1);
    save = upgradeMetaNode(save, "bounty");
    expect(computeMetaModifiers(save).goldMultiplier).toBe(1.2);

    save = upgradeMetaNode(save, "nudge_cap");
    expect(computeMetaModifiers(save).nudgesPerWave).toBe(2);
    save = upgradeMetaNode(save, "nudge_cap");
    expect(computeMetaModifiers(save).nudgesPerWave).toBe(3);

    save = upgradeMetaNode(save, "dormant_power");
    expect(computeMetaModifiers(save).awakeningLv).toBe(20);

    save = upgradeMetaNode(save, "same_elem_refine");
    expect(computeMetaModifiers(save).sameElementBonus).toBe(0.2);
    save = upgradeMetaNode(save, "same_elem_refine");
    expect(computeMetaModifiers(save).sameElementBonus).toBe(0.25);

    save = upgradeMetaNode(save, "legendary_spark");
    expect(computeMetaModifiers(save).legendaryWeightBonus).toBe(0.5);
    save = upgradeMetaNode(save, "legendary_spark");
    expect(computeMetaModifiers(save).legendaryWeightBonus).toBe(1);
  });
});

// ==================== 4. 图鉴加成 ====================

describe("Pokédex bonus (+2% ATK / +2% HP per 6 unlocked forms)", () => {
  it("grants one tier per 6 distinct unlocked forms", () => {
    const makeSaveWithForms = (count: number): MetaSaveData => {
      const pokedex: MetaSaveData["pokedex"] = {};
      for (let i = 0; i < count; i += 1) {
        pokedex[`form_${i}`] = { seenCount: 1, maxAbsorbLv: 1 };
      }
      return { ...createDefaultMetaSave(), pokedex };
    };

    for (const [count, expectedPct] of [
      [0, 0],
      [5, 0],
      [6, 2],
      [11, 2],
      [12, 4],
      [17, 4],
      [18, 6],
    ] as const) {
      const mods = computeMetaModifiers(makeSaveWithForms(count));
      expect(mods.pokedexCount).toBe(count);
      expect(mods.pokedexAtkPct).toBe(expectedPct);
      expect(mods.pokedexHpPct).toBe(expectedPct);
    }
    expect(POKEDEX_TIER_ATK_PCT).toBe(2);
    expect(POKEDEX_TIER_HP_PCT).toBe(2);
  });

  it("recordSeenForms unlocks new keys once, increments seenCount, keeps maxAbsorbLv and first wave", () => {
    const base = createDefaultMetaSave();
    const snapshot = JSON.stringify(base);

    const first = recordSeenForms(base, [
      { assetKey: "poke_charmander", absorbLv: 1, waveNumber: 1 },
      { assetKey: "poke_charmeleon", absorbLv: 6, waveNumber: 3 },
      { assetKey: "poke_charmander", absorbLv: 4 }, // 同批次重复出现
    ]);
    expect(first.newlyUnlockedKeys).toEqual(["poke_charmander", "poke_charmeleon"]);
    expect(first.save).not.toBe(base);
    expect(first.save.pokedex).not.toBe(base.pokedex);
    expect(JSON.stringify(base)).toBe(snapshot);
    expect(base.pokedex).toEqual({});

    expect(first.save.pokedex.poke_charmander).toEqual({
      seenCount: 2,
      maxAbsorbLv: 4,
      firstUnlockedAtWave: 1,
    });
    expect(first.save.pokedex.poke_charmeleon).toEqual({
      seenCount: 1,
      maxAbsorbLv: 6,
      firstUnlockedAtWave: 3,
    });

    const second = recordSeenForms(first.save, [
      { assetKey: "poke_charmander", absorbLv: 2, waveNumber: 8 },
      { assetKey: "poke_charizard", absorbLv: 15, waveNumber: 9 },
    ]);
    expect(second.newlyUnlockedKeys).toEqual(["poke_charizard"]);
    // seenCount 继续累加；maxAbsorbLv 保持历史最大值；首次点亮波次不被覆盖
    expect(second.save.pokedex.poke_charmander).toEqual({
      seenCount: 3,
      maxAbsorbLv: 4,
      firstUnlockedAtWave: 1,
    });
    expect(second.save.pokedex.poke_charizard).toEqual({
      seenCount: 1,
      maxAbsorbLv: 15,
      firstUnlockedAtWave: 9,
    });
    // 上一次的存档未被修改
    expect(first.save.pokedex.poke_charmander.seenCount).toBe(2);
    expect(first.save.pokedex.poke_charizard).toBeUndefined();

    // 再次遇到已有点亮的形态：不再返回 newlyUnlockedKeys
    const third = recordSeenForms(second.save, [
      { assetKey: "poke_charmeleon", absorbLv: 10, waveNumber: 10 },
    ]);
    expect(third.newlyUnlockedKeys).toEqual([]);
    expect(third.save.pokedex.poke_charmeleon).toEqual({
      seenCount: 2,
      maxAbsorbLv: 10,
      firstUnlockedAtWave: 3,
    });
  });

  it("recordSeenForms ignores empty/invalid keys and sanitizes absorb levels", () => {
    const result = recordSeenForms(createDefaultMetaSave(), [
      { assetKey: "", absorbLv: 3 },
      { assetKey: "poke_pichu", absorbLv: 0 },
      { assetKey: "poke_pidgey", absorbLv: Number.NaN },
    ]);
    expect(result.newlyUnlockedKeys).toEqual(["poke_pichu", "poke_pidgey"]);
    expect(result.save.pokedex.poke_pichu).toEqual({ seenCount: 1, maxAbsorbLv: 1 });
    expect(result.save.pokedex.poke_pidgey).toEqual({ seenCount: 1, maxAbsorbLv: 1 });
    expect(Object.keys(result.save.pokedex)).toHaveLength(2);
  });

  it("fed by recordSeenForms unlocks Pokédex tiers inside computeMetaModifiers", () => {
    let save = createDefaultMetaSave();
    const keys = ["a", "b", "c", "d", "e", "f"];
    const result = recordSeenForms(
      save,
      keys.map((key) => ({ assetKey: key, absorbLv: 1, waveNumber: 1 })),
    );
    save = result.save;
    expect(computeMetaModifiers(save)).toMatchObject({
      pokedexCount: 6,
      pokedexAtkPct: 2,
      pokedexHpPct: 2,
    });
  });
});

// ==================== 5. 星尘结算 ====================

describe("stardust calculation and run completion", () => {
  it("uses Slotbound-style milestone formula: judgment 12 + boss 20 + victory 15 + 2 per new form (no wave/gold drip)", () => {
    expect(STARDUST_PER_WAVE).toBe(0);
    expect(STARDUST_PER_JUDGMENT_WAVE).toBe(12);
    expect(STARDUST_PER_BOSS_WAVE).toBe(20);
    expect(STARDUST_PER_ENDLESS_BOSS_WAVE).toBe(15);
    expect(countMilestoneWaves(4)).toEqual({ judgmentCount: 0, bossCount: 0 });
    expect(countMilestoneWaves(10)).toEqual({ judgmentCount: 1, bossCount: 1 });
    expect(countMilestoneWaves(20)).toEqual({ judgmentCount: 2, bossCount: 2 });
    expect(countMilestoneWaves(30)).toEqual({ judgmentCount: 3, bossCount: 3 });

    const full = calculateRunStardust({
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: ["poke_charmander", "poke_charmeleon", "poke_charizard"],
    });
    expect(full).toEqual({
      waveReward: 20,
      judgmentBonus: JUDGMENT_CLEAR_BONUS,
      victoryBonus: VICTORY_BONUS,
      judgmentCount: 1,
      bossCount: 1,
      bossReward: 20,
      newPokedexCount: 3,
      newPokedexBonus: 3 * STARDUST_PER_NEW_POKEDEX_FORM,
      goldBonus: 0,
      total: 20 + 12 + 15 + 6,
    });
    expect(full.total).toBe(53);

    // Remaining gold no longer yields stardust
    const withGold = calculateRunStardust({
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: [],
      remainingGold: 2000,
    });
    expect(withGold.goldBonus).toBe(0);
    expect(withGold.total).toBe(20 + 12 + 15);

    // Verify Easy 10w (47), Normal 20w (79), Hard 30w (111) base combat progress
    const easyBase = calculateRunStardust({ wavesCleared: 10, clearedJudgment: true, victory: true, newPokedexFormKeys: [] });
    const normalBase = calculateRunStardust({ wavesCleared: 20, clearedJudgment: true, victory: true, newPokedexFormKeys: [] });
    const hardBase = calculateRunStardust({ wavesCleared: 30, clearedJudgment: true, victory: true, newPokedexFormKeys: [] });
    expect(easyBase.total).toBe(47);
    expect(normalBase.total).toBe(79);
    expect(hardBase.total).toBe(111);
  });

  it("awards 0 combat stardust on an early defeat before wave 5 judgment", () => {
    const partial = calculateRunStardust({
      wavesCleared: 4,
      clearedJudgment: false,
      victory: false,
      newPokedexFormKeys: [],
    });
    expect(partial).toEqual({
      waveReward: 0,
      judgmentBonus: 0,
      victoryBonus: 0,
      judgmentCount: 0,
      bossCount: 0,
      bossReward: 0,
      newPokedexCount: 0,
      newPokedexBonus: 0,
      goldBonus: 0,
      total: 0,
    });
  });

  it("awards judgment bonus for clearing wave 5 even without final victory", () => {
    const reward = calculateRunStardust({
      wavesCleared: 6,
      clearedJudgment: true,
      victory: false,
      newPokedexFormKeys: [],
    });
    expect(reward.judgmentBonus).toBe(12);
    expect(reward.bossReward).toBe(0);
    expect(reward.victoryBonus).toBe(0);
    expect(reward.total).toBe(12);
  });

  it("deduplicates newPokédex form keys and neutralizes invalid wave counts", () => {
    const reward = calculateRunStardust({
      wavesCleared: 3.9,
      clearedJudgment: false,
      victory: false,
      newPokedexFormKeys: ["k1", "k1", "k2", " "],
    });
    expect(reward.waveReward).toBe(0);
    expect(reward.newPokedexCount).toBe(2);
    expect(reward.newPokedexBonus).toBe(4);
    expect(reward.total).toBe(4);

    const negative = calculateRunStardust({
      wavesCleared: -5,
      clearedJudgment: false,
      victory: false,
      newPokedexFormKeys: [],
    });
    expect(negative.total).toBe(0);
  });

  it("recordRunCompletion accumulates stardust, runs, best wave and victories immutably", () => {
    const base = withStardust(createDefaultMetaSave(), 15);
    base.totalRuns = 2;
    base.bestWave = 7;
    base.victories = 1;
    const snapshot = JSON.stringify(base);

    const first = recordRunCompletion(base, {
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: ["poke_squirtle", "poke_wartortle"],
    });
    expect(first.reward.total).toBe(20 + 12 + 15 + 4);
    expect(first.save).not.toBe(base);
    expect(first.save.stardust).toBe(15 + 51);
    expect(first.save.totalRuns).toBe(3);
    expect(first.save.bestWave).toBe(10);
    expect(first.save.victories).toBe(2);
    // 新图鉴奖励只计星尘，不直接改动图鉴（图鉴由 recordSeenForms 负责）
    expect(first.save.pokedex).toEqual({});
    expect(JSON.stringify(base)).toBe(snapshot);

    // 较差的一局（未过 W5 审判）不增加进度星尘，但记录局数
    const second = recordRunCompletion(first.save, {
      wavesCleared: 3,
      clearedJudgment: false,
      victory: false,
      newPokedexFormKeys: [],
    });
    expect(second.save.stardust).toBe(15 + 51);
    expect(second.save.totalRuns).toBe(4);
    expect(second.save.bestWave).toBe(10);
    expect(second.save.victories).toBe(2);
    expect(second.save.version).toBe(1);
  });
});

// ==================== 6. 御三家解锁与选择 ====================

describe("starter unlock and selection", () => {
  it("only charmander is available by default; locked starters are rejected", () => {
    const save = createDefaultMetaSave();
    expect(getUnlockedStarterIds(save)).toEqual(["charmander"]);

    expect(selectStarter(save, "squirtle")).toBe(save);
    expect(selectStarter(save, "bulbasaur")).toBe(save);
    expect(selectStarter(save, "pichu")).toBe(save);
    expect(selectStarter(save, "abra")).toBe(save);
    expect(selectStarter(save, "mewtwo")).toBe(save);
    expect(selectStarter(save, "charmander")).toBe(save);
    expect(save.selectedStarterId).toBe("charmander");
  });

  it("starter_unlock unlocks the other 4 starters and selection is immutable", () => {
    const locked = withStardust(createDefaultMetaSave(), 100);
    const unlocked = upgradeMetaNode(locked, "starter_unlock");
    expect(unlocked.stardust).toBe(50);
    expect(getUnlockedStarterIds(unlocked)).toEqual(["charmander", "squirtle", "bulbasaur", "pichu", "abra"]);
    expect(computeMetaModifiers(unlocked).unlockedStarters).toEqual([
      "charmander",
      "squirtle",
      "bulbasaur",
      "pichu",
      "abra",
    ]);

    const snapshot = JSON.stringify(unlocked);
    const picked = selectStarter(unlocked, "squirtle");
    expect(picked).not.toBe(unlocked);
    expect(picked.selectedStarterId).toBe("squirtle");
    expect(JSON.stringify(unlocked)).toBe(snapshot);
    expect(unlocked.selectedStarterId).toBe("charmander");

    // 可继续切换为其它已解锁御三家
    expect(selectStarter(picked, "abra").selectedStarterId).toBe("abra");

    // 锁定逻辑仍拦截未解锁 / 未知物种
    expect(selectStarter(unlocked, "mewtwo")).toBe(unlocked);
    expect(selectStarter(locked, "pichu")).toBe(locked);
  });
});

// ==================== 7. 存档持久化（saveStore） ====================

describe("saveStore persistence and fault tolerance", () => {
  it("uses the localStorage key pokespin_save_v1 and migrates legacy spinlegion_save_v1", () => {
    expect(META_SAVE_STORAGE_KEY).toBe("pokespin_save_v1");
    expect(LEGACY_META_SAVE_STORAGE_KEY).toBe("spinlegion_save_v1");

    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      const legacy = withStardust(createDefaultMetaSave(), 188);
      storage.setItem(LEGACY_META_SAVE_STORAGE_KEY, JSON.stringify(legacy));
      const loaded = loadMetaSave();
      expect(loaded.stardust).toBe(188);
      expect(storage.getItem(META_SAVE_STORAGE_KEY)).toBe(JSON.stringify(loaded));

      resetMetaSave();
      expect(storage.getItem(META_SAVE_STORAGE_KEY)).toBeNull();
      expect(storage.getItem(LEGACY_META_SAVE_STORAGE_KEY)).toBeNull();
    } finally {
      restore();
    }
  });

  it("degrades safely when localStorage is unavailable (Node / privacy mode)", () => {
    const restore = installMockStorage(undefined);
    try {
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());
      expect(persistMetaSave(createDefaultMetaSave())).toBe(false);
      expect(resetMetaSave()).toEqual(createDefaultMetaSave());
    } finally {
      restore();
    }
  });

  it("persists and loads a save via localStorage roundtrip, and reset clears it", () => {
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      let save: MetaSaveData = withStardust(createDefaultMetaSave(), 130);
      save = {
        ...save,
        totalRuns: 4,
        bestWave: 9,
        victories: 1,
        nodeRanks: { cmd_limit_1: 1, gym_hp: 2, starter_unlock: 1 },
        selectedStarterId: "bulbasaur",
        pokedex: {
          poke_bulbasaur: { seenCount: 2, maxAbsorbLv: 6, firstUnlockedAtWave: 1 },
        },
      };
      expect(persistMetaSave(save)).toBe(true);
      expect(storage.getItem("pokespin_save_v1")).toBe(JSON.stringify(save));
      expect(loadMetaSave()).toEqual(save);

      const reset = resetMetaSave();
      expect(reset).toEqual(createDefaultMetaSave());
      expect(storage.getItem("pokespin_save_v1")).toBeNull();
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());
    } finally {
      restore();
    }
  });

  it("falls back to default save when stored JSON is corrupt or unsupported version", () => {
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      storage.setItem("pokespin_save_v1", "{not valid json");
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());

      storage.setItem("pokespin_save_v1", JSON.stringify({ version: 2, stardust: 999 }));
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());

      storage.setItem("pokespin_save_v1", JSON.stringify([1, 2, 3]));
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());

      storage.setItem("pokespin_save_v1", "null");
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());
    } finally {
      restore();
    }
  });

  it("sanitizes and merges malformed fields on load (clamping ranks, dropping junk)", () => {
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      storage.setItem(
        "pokespin_save_v1",
        JSON.stringify({
          version: 1,
          stardust: -50,
          totalRuns: "oops",
          bestWave: 7.9,
          victories: 2.8,
          nodeRanks: {
            cmd_limit_1: 9, // 截断为 1
            gym_hp: 2, // 合法
            not_a_real_node: 3, // 丢弃
            start_gold: "two", // 丢弃
          },
          pokedex: {
            poke_charmander: { seenCount: 3, maxAbsorbLv: 5.7, firstUnlockedAtWave: 2.2 },
            poke_zero: { seenCount: 0, maxAbsorbLv: 4 }, // seenCount<=0 丢弃
            poke_bad: "nope", // 非对象丢弃
            "": { seenCount: 1, maxAbsorbLv: 1 }, // 空 key 丢弃
          },
          selectedStarterId: "squirtle", // 未解锁 starter_unlock → 回退 charmander
        }),
      );

      const loaded = loadMetaSave();
      expect(loaded).toEqual({
        version: 1,
        stardust: 0,
        totalRuns: 0,
        bestWave: 7,
        victories: 2,
        nodeRanks: { cmd_limit_1: 1, gym_hp: 2 },
        pokedex: {
          poke_charmander: { seenCount: 3, maxAbsorbLv: 5, firstUnlockedAtWave: 2 },
        },
        selectedStarterId: "charmander",
      });

      // 若已解锁 starter_unlock，则合法选择保留
      storage.setItem(
        "pokespin_save_v1",
        JSON.stringify({
          version: 1,
          stardust: 12,
          nodeRanks: { starter_unlock: 1 },
          selectedStarterId: "squirtle",
        }),
      );
      const withStarter = loadMetaSave();
      expect(withStarter.selectedStarterId).toBe("squirtle");
      expect(withStarter.stardust).toBe(12);
      expect(withStarter.totalRuns).toBe(0);
    } finally {
      restore();
    }
  });

  it("never throws when storage methods throw (privacy intercept / quota exceeded)", () => {
    const throwingStorage: Storage = {
      get length() {
        return 0;
      },
      clear() {
        throw new Error("blocked");
      },
      getItem() {
        throw new Error("blocked");
      },
      key() {
        throw new Error("blocked");
      },
      removeItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    const restore = installMockStorage(throwingStorage);
    try {
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());
      expect(persistMetaSave(createDefaultMetaSave())).toBe(false);
      expect(resetMetaSave()).toEqual(createDefaultMetaSave());
    } finally {
      restore();
    }

    // 获取 localStorage getter 本身抛异常时也要安全降级
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError: storage blocked");
      },
    });
    try {
      expect(loadMetaSave()).toEqual(createDefaultMetaSave());
      expect(persistMetaSave(createDefaultMetaSave())).toBe(false);
      expect(resetMetaSave()).toEqual(createDefaultMetaSave());
    } finally {
      if (original) {
        Object.defineProperty(globalThis, "localStorage", original);
      } else {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });

  it("exports/imports JSON without touching localStorage, rejecting invalid payloads", () => {
    const restore = installMockStorage(undefined);
    try {
      const save = purchaseAll(createDefaultMetaSave());
      const exported = exportMetaSaveJson(save);
      expect(typeof exported).toBe("string");
      expect(JSON.parse(exported)).toEqual(save);

      expect(importMetaSaveJson(exported)).toEqual(save);
      expect(importMetaSaveJson("{broken")).toBeNull();
      expect(importMetaSaveJson("")).toBeNull();
      expect(importMetaSaveJson("   ")).toBeNull();
      expect(importMetaSaveJson("[]")).toBeNull();
      expect(importMetaSaveJson("null")).toBeNull();
      expect(importMetaSaveJson(JSON.stringify({ version: 99, stardust: 1 }))).toBeNull();
      // 导出的 JSON 可被校验合并（字段越界时自动修正）
      const messy = importMetaSaveJson(
        JSON.stringify({ version: 1, stardust: 5, nodeRanks: { cmd_limit_1: 8 }, selectedStarterId: "abra" }),
      );
      expect(messy).not.toBeNull();
      expect(messy?.nodeRanks).toEqual({ cmd_limit_1: 1 });
      expect(messy?.selectedStarterId).toBe("charmander");
    } finally {
      restore();
    }
  });

  it("persistMetaSave sanitizes written data (rejects out-of-range ranks)", () => {
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      const dirty: MetaSaveData = {
        ...createDefaultMetaSave(),
        stardust: 77,
        nodeRanks: { cmd_limit_1: 99, unknown: 2 },
        selectedStarterId: "pichu", // 未解锁
      };
      expect(persistMetaSave(dirty)).toBe(true);
      const raw = storage.getItem("pokespin_save_v1");
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw as string);
      expect(parsed.nodeRanks).toEqual({ cmd_limit_1: 1 });
      expect(parsed.selectedStarterId).toBe("charmander");
      expect(parsed.stardust).toBe(77);
    } finally {
      restore();
    }
  });
});

// ==================== 8. 多地图 × 三难度解锁与结算 ====================

describe("stage maps & 3-difficulty progression", () => {
  it("defines 6 maps and 3 difficulties with 3-tier wave enemy rotation", () => {
    expect(STAGE_MAP_LIST).toHaveLength(6);
    expect(DIFFICULTY_LIST).toHaveLength(3);

    const easyWaves = buildStageWaves("viridian_gym", "easy");
    const normalWaves = buildStageWaves("viridian_gym", "normal");
    const hardWaves = buildStageWaves("viridian_gym", "hard");
    expect(easyWaves).toHaveLength(10);
    expect(normalWaves).toHaveLength(20);
    expect(hardWaves).toHaveLength(30);
    expect(hardWaves[0].groups[0].hpScale!).toBeGreaterThan(easyWaves[0].groups[0].hpScale!);
    // Map 1 3-tier wave enemy rotation: W1-10 -> W11-20 -> W21-30
    expect(hardWaves[0].groups[0].enemyId).toBe("rattata");
    expect(hardWaves[10].groups[0].enemyId).toBe("raticate");
    expect(hardWaves[15].groups.some((g) => g.enemyId === "snorlax")).toBe(true);
    expect(hardWaves[20].groups[0].enemyId).toBe("heracross");
    expect(hardWaves[25].groups.some((g) => g.enemyId === "rhyperior")).toBe(true);
    expect(normalWaves[10].affixes).toHaveLength(1);
    expect(hardWaves[20].affixes).toHaveLength(2);
    expect(hardWaves[29].isBossWave).toBe(true);
    expect(hardWaves[29].bossPhaseTier).toBe(3);

    const volcanoWaves = buildStageWaves("cinnabar_volcano", "normal");
    expect(volcanoWaves).toHaveLength(20);
    expect(volcanoWaves.some((w) => w.groups.some((g) => g.enemyId === "magcargo"))).toBe(true);
    expect(volcanoWaves.some((w) => w.groups.some((g) => g.enemyId === "typhlosion"))).toBe(true);
    expect(volcanoWaves[19].groups.some((g) => g.enemyId === "boss_groudon")).toBe(true);

    const seafoamWaves = buildStageWaves("seafoam_island", "normal");
    expect(seafoamWaves.some((w) => w.groups.some((g) => g.enemyId === "sneasel"))).toBe(true);
    expect(seafoamWaves.some((w) => w.groups.some((g) => g.enemyId === "milotic"))).toBe(true);
    expect(seafoamWaves[19].groups.some((g) => g.enemyId === "boss_kyogre")).toBe(true);

    const plantWaves = buildStageWaves("power_plant", "normal");
    expect(plantWaves.some((w) => w.groups.some((g) => g.enemyId === "manectric"))).toBe(true);
    expect(plantWaves.some((w) => w.groups.some((g) => g.enemyId === "jolteon"))).toBe(true);
    expect(plantWaves[19].groups.some((g) => g.enemyId === "boss_raikou")).toBe(true);

    const rocketWaves = buildStageWaves("rocket_hq", "normal");
    expect(rocketWaves[7].isBossWave).toBe(true);
    expect(rocketWaves[7].groups.some((g) => g.enemyId === "boss_mewtwo")).toBe(true);
    expect(rocketWaves.some((w) => w.groups.some((g) => g.enemyId === "gengar"))).toBe(true);
    expect(rocketWaves.some((w) => w.groups.some((g) => g.enemyId === "absol"))).toBe(true);

    const skyWaves = buildStageWaves("sky_pillar", "hard");
    expect(skyWaves.some((w) => w.groups.some((g) => g.enemyId === "flygon"))).toBe(true);
    expect(skyWaves.some((w) => w.groups.some((g) => g.enemyId === "garchomp"))).toBe(true);
    expect(skyWaves[29].groups.some((g) => g.enemyId === "boss_palkia")).toBe(true);

    // Core pack unlock expansion: 18 base -> 39 when all core pack nodes purchased
    const fullSave = purchaseAll(createDefaultMetaSave());
    expect(computeMetaModifiers(fullSave).unlockedCoreIds).toHaveLength(CORE_LIST.length);
  });

  it("enforces gradient map & hard difficulty unlocks and grants one-time first-clear bonus", () => {
    let save = createDefaultMetaSave();
    expect(isMapUnlocked(save, "viridian_gym")).toBe(true);
    expect(isMapUnlocked(save, "cinnabar_volcano")).toBe(false);
    expect(isDifficultyUnlocked(save, "viridian_gym", "easy")).toBe(true);
    expect(isDifficultyUnlocked(save, "viridian_gym", "normal")).toBe(true);
    expect(isDifficultyUnlocked(save, "viridian_gym", "hard")).toBe(false);
    expect(getSelectedMapId(save)).toBe("viridian_gym");
    expect(getSelectedDifficulty(save)).toBe("normal");

    // 尝试选择未解锁地图/困难应被拒绝
    expect(selectStageAndDifficulty(save, "cinnabar_volcano", "normal")).toBe(save);
    expect(selectStageAndDifficulty(save, "viridian_gym", "hard")).toBe(save);

    // 通关常磐道场「简单」：解锁红莲火山，但常磐「困难」仍锁定
    const r1 = recordRunCompletion(save, {
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: [],
      mapId: "viridian_gym",
      difficultyId: "easy",
    });
    save = r1.save;
    expect(isStageCleared(save, "viridian_gym", "easy")).toBe(true);
    expect(isMapUnlocked(save, "cinnabar_volcano")).toBe(true);
    expect(isDifficultyUnlocked(save, "viridian_gym", "hard")).toBe(false);
    expect(r1.reward.firstClearBonus).toBe(10);

    // 重复通关同一档位不再发首通奖励
    const r1Repeat = recordRunCompletion(save, {
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: [],
      mapId: "viridian_gym",
      difficultyId: "easy",
    });
    expect(r1Repeat.reward.firstClearBonus).toBe(0);

    // 通关常磐道场「普通」：解锁常磐「困难」
    const r2 = recordRunCompletion(save, {
      wavesCleared: 10,
      clearedJudgment: true,
      victory: true,
      newPokedexFormKeys: [],
      mapId: "viridian_gym",
      difficultyId: "normal",
    });
    save = r2.save;
    expect(isDifficultyUnlocked(save, "viridian_gym", "hard")).toBe(true);
    expect(countClearedStages(save)).toBe(2);

    // saveStore 往返保留已通关记录与选中地图/难度
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      save = selectStageAndDifficulty(save, "cinnabar_volcano", "normal");
      expect(persistMetaSave(save)).toBe(true);
      const loaded = loadMetaSave();
      expect(loaded.selectedMapId).toBe("cinnabar_volcano");
      expect(loaded.selectedDifficulty).toBe("normal");
      expect(isStageCleared(loaded, "viridian_gym", "easy")).toBe(true);
      expect(isStageCleared(loaded, "viridian_gym", "normal")).toBe(true);
      expect(isMapUnlocked(loaded, "cinnabar_volcano")).toBe(true);
    } finally {
      restore();
    }
  });

  it("supports endless tower wave scaling, seamless enterEndlessMode/tickRunBattle, and achievement milestones", () => {
    const w31a = buildEndlessWave("viridian_gym", "hard", 31);
    const w31b = buildEndlessWave("viridian_gym", "hard", 31);
    expect(w31a).toEqual(w31b);
    expect(w31a.waveNumber).toBe(31);
    expect(w31a.isBossWave).toBe(false);
    expect(w31a.affixes?.length).toBeGreaterThanOrEqual(1);

    const w35 = buildEndlessWave("viridian_gym", "hard", 35);
    const w40 = buildEndlessWave("viridian_gym", "hard", 40);
    expect(w35.isBossWave).toBe(true);
    expect(w35.bossPhaseTier).toBe(3);
    expect(w40.isBossWave).toBe(true);
    expect(w40.groups.find((g) => g.enemyId === "boss_mewtwo")!.hpScale!).toBeGreaterThan(
      w35.groups.find((g) => g.enemyId === "boss_mewtwo")!.hpScale!,
    );

    // enterEndlessMode appends wave & keeps roster; tickRunBattle auto-extends instead of ending in victory
    const baseWave = {
      waveNumber: 1,
      title: "终点波",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [],
    };
    const strongUnit = createUnitInstance("moltres", "end_u1", 300, 450, 30);
    const baseRun = {
      ...createNewRun(901, { starterSpeciesId: null, waves: [baseWave] }),
      phase: "victory" as const,
      roster: [strongUnit],
    };
    const endlessRun = enterEndlessMode(baseRun, {
      waveNumber: 2,
      title: "无尽 1",
      isBossWave: false,
      clearGoldBonus: 30,
      groups: [],
    });
    expect(endlessRun.phase).toBe("prep");
    expect(endlessRun.endlessMode).toBe(true);
    expect(endlessRun.baseWaveCount).toBe(1);
    expect(endlessRun.waveIndex).toBe(1);
    expect(endlessRun.waves).toHaveLength(2);

    const battleRun = startWaveBattle(endlessRun);
    const ticked = tickRunBattle(battleRun, 0.05, {
      endlessWaveBuilder: (nextNum) => ({
        waveNumber: nextNum,
        title: `无尽 ${nextNum - 1}`,
        isBossWave: false,
        clearGoldBonus: 35,
        groups: [],
      }),
    });
    expect(ticked.run.phase).toBe("prep");
    expect(ticked.run.waves).toHaveLength(3);
    expect(ticked.run.waveIndex).toBe(2);

    // recordEndlessExtension + claimUnlockedAchievements (all 8 achievements + idempotent)
    let save = createDefaultMetaSave();
    expect(countClaimedAchievements(save)).toBe(0);
    // Endless awards 0 stardust for extraWaves < 5, and awards per cleared endless Boss (every 5 waves)
    const extShort = recordEndlessExtension(save, {
      extraWavesCleared: 4,
      totalWavesCleared: 34,
      mapId: "viridian_gym",
      difficultyId: "hard",
    });
    expect(extShort.bonusStardust).toBe(0);

    const ext = recordEndlessExtension(save, {
      extraWavesCleared: 15,
      totalWavesCleared: 45,
      mapId: "viridian_gym",
      difficultyId: "hard",
    });
    // 3 endless bosses × 15 × 1.0 × 1.25 = 56.25 -> 56
    expect(ext.bonusStardust).toBe(56);
    expect(ext.save.bestWave).toBe(45);
    expect(ext.save.bestEndlessExtra).toBe(15);

    const pokedex: MetaSaveData["pokedex"] = {};
    for (let i = 0; i < 45; i += 1) {
      pokedex[`poke_test_${i}`] = { seenCount: 1, maxAbsorbLv: 1 };
    }
    save = {
      ...ext.save,
      victories: 1,
      pokedex,
      clearedStages: {
        "viridian_gym:hard": true,
        "cinnabar_volcano:easy": true,
        "seafoam_island:easy": true,
        "power_plant:easy": true,
        "rocket_hq:easy": true,
        "sky_pillar:easy": true,
      },
    };
    const claim1 = claimUnlockedAchievements(save);
    expect(claim1.newlyUnlocked).toHaveLength(ACHIEVEMENT_LIST.length);
    expect(countClaimedAchievements(claim1.save)).toBe(8);
    expect(claim1.stardustAwarded).toBe(
      ACHIEVEMENT_LIST.reduce((sum, a) => sum + a.stardustReward, 0),
    );
    const claim2 = claimUnlockedAchievements(claim1.save);
    expect(claim2.newlyUnlocked).toHaveLength(0);
    expect(claim2.stardustAwarded).toBe(0);

    // recordEndlessExtension persists reachedEndlessWave even when extraWavesCleared === 0
    const reachedOnly = recordEndlessExtension(createDefaultMetaSave(), {
      extraWavesCleared: 0,
      totalWavesCleared: 10,
      reachedEndlessWave: 11,
      mapId: "viridian_gym",
      difficultyId: "easy",
    });
    expect(reachedOnly.bonusStardust).toBe(0);
    expect(reachedOnly.save.bestEndlessWave).toBe(11);

    // saveStore preserves claimedAchievements, bestEndlessExtra, and bestEndlessWave
    const storage = createMemoryStorage();
    const restore = installMockStorage(storage);
    try {
      expect(persistMetaSave({ ...claim1.save, bestEndlessWave: 45 })).toBe(true);
      const reloaded = loadMetaSave();
      expect(countClaimedAchievements(reloaded)).toBe(8);
      expect(reloaded.bestEndlessExtra).toBe(15);
      expect(reloaded.bestEndlessWave).toBe(45);
    } finally {
      restore();
    }
  });
});

describe("P32 element pool gating (pick 3 + random 2 only when >5 unlocked)", () => {
  it("skips selection completely and returns the 5 base elements when no extra element is unlocked", () => {
    const res = resolveRunActiveElements(
      ["fire", "water", "grass", "electric", "psychic"],
      ["water", "grass", "electric"],
      "fire",
      999,
    );
    expect(res.usedSelection).toBe(false);
    expect(res.activeElements).toEqual(["fire", "water", "grass", "electric", "psychic"]);
  });

  it("locks starter element, keeps 2 preferred picks, and fills 2 distinct random unlocked elements", () => {
    let save = withStardust(createDefaultMetaSave(), 1000);
    save = upgradeMetaNode(save, "unlock_elem_ice");
    save = upgradeMetaNode(save, "unlock_elem_dragon");
    save = upgradeMetaNode(save, "unlock_elem_steel");
    const mods = computeMetaModifiers(save);
    expect(mods.unlockedElements).toHaveLength(8);

    save = setSelectedSlotElements(save, ["ice", "dragon", "steel"]);
    expect(save.selectedSlotElements).toEqual(["ice", "dragon", "steel"]);

    const res = resolveRunActiveElements(
      mods.unlockedElements,
      save.selectedSlotElements,
      "fire",
      2026,
    );
    expect(res.usedSelection).toBe(true);
    expect(res.pickedElements).toEqual(["fire", "ice", "dragon"]);
    expect(res.randomElements).toHaveLength(2);
    expect(res.activeElements).toHaveLength(5);
    expect(new Set(res.activeElements).size).toBe(5);
    for (const el of res.randomElements) {
      expect(mods.unlockedElements).toContain(el);
      expect(res.pickedElements).not.toContain(el);
    }

    // buildSlotConfigForActiveElements zeroes inactive elements & sums to 100%
    const baseCfg = createNewRun(1).slotConfig;
    const activeCfg = buildSlotConfigForActiveElements(baseCfg, res.activeElements);
    let total = 0;
    for (const [k, w] of Object.entries(activeCfg.symbolWeights)) {
      total += w;
      if (k !== "joker" && !res.activeElements.includes(k as typeof res.activeElements[number])) {
        expect(w).toBe(0);
      } else if (k !== "joker") {
        expect(w).toBeCloseTo(19.7, 3);
      }
    }
    expect(total).toBeCloseTo(100, 3);
  });
});

describe("P33 V1.0 full E2E self-test (300 spins + 60 species lifecycle + element pool UI smoke)", () => {
  it("never leaks inactive symbols or inactive *_amp cores across 30 seeds x 10 spins", () => {
    let save = withStardust(createDefaultMetaSave(), 5000);
    for (const nid of [
      "unlock_elem_normal",
      "unlock_elem_ice",
      "unlock_elem_fighting",
      "unlock_elem_steel",
      "unlock_elem_dark",
      "unlock_elem_dragon",
    ]) {
      save = upgradeMetaNode(save, nid);
    }
    const mods = computeMetaModifiers(save);
    expect(mods.unlockedElements).toHaveLength(11);
    save = setSelectedSlotElements(save, ["ice", "dragon", "steel"]);

    const baseCfg = createNewRun(1).slotConfig;
    const allAmpCoreIds = [
      "fire_amp",
      "water_amp",
      "grass_amp",
      "electric_amp",
      "psychic_amp",
      "ice_amp",
      "dragon_amp",
      "fighting_amp",
      "steel_amp",
      "dark_amp",
      "normal_amp",
    ];
    for (let s = 1; s <= 30; s += 1) {
      const pool = resolveRunActiveElements(
        mods.unlockedElements,
        save.selectedSlotElements,
        "fire",
        s * 37,
      );
      expect(pool.usedSelection).toBe(true);
      expect(pool.activeElements).toHaveLength(5);
      expect(new Set(pool.activeElements).size).toBe(5);

      const cfg = buildSlotConfigForActiveElements(baseCfg, pool.activeElements);
      const odds = computeSlotOdds(cfg);
      expect(odds.symbols).toHaveLength(6);
      const pctSum = odds.symbols.reduce((sum, entry) => sum + entry.pct, 0);
      expect(pctSum).toBeCloseTo(100, 0);

      const activeSet = new Set<string>([...pool.activeElements, "joker"]);
      let run = createNewRun(s * 99, { slotConfig: cfg, initialGold: 9999 });
      for (let sp = 0; sp < 10; sp += 1) {
        const res = performRunSpin(run, { effectiveSlotConfig: cfg });
        run = res.run;
        for (const row of res.spinResult.grid) {
          for (const sym of row) {
            expect(activeSet.has(sym), `inactive symbol ${sym} leaked`).toBe(true);
          }
        }
      }

      const activeAmpSet = new Set(pool.activeElements.map((el) => `${el}_amp`));
      for (let cs = 1; cs <= 10; cs += 1) {
        const picks = rollCoreChoices([], s * 100 + cs, 3, 0, undefined, pool.activeElements);
        for (const id of picks) {
          if (allAmpCoreIds.includes(id)) {
            expect(activeAmpSet.has(id), `inactive amp core ${id} leaked`).toBe(true);
          }
        }
      }
    }
  });

  it("progresses all 60 ally species through Lv.52, held items, dual-type ascension, and combat vs Ghost/Poison", () => {
    expect(POKEMON_LIST).toHaveLength(60);
    let totalAscProcs = 0;
    let normalVsGhostDmg = 0;
    const wave = {
      waveNumber: 5,
      title: "V1.0 自检波",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [{ enemyId: "gengar", count: 2, delaySec: 0, intervalSec: 0.4 }],
    };

    for (const sp of POKEMON_LIST) {
      let unit = createUnitInstance(sp.id, `u_${sp.id}`, 300, 450, 1);
      const granted = grantDirectAbsorbLevels([unit], unit.instanceId, 51, { seed: 42 });
      unit = granted.updatedUnit;
      if (unit.pendingPromotionChoices) {
        unit = chooseUnitPromotion([unit], unit.instanceId, unit.pendingPromotionChoices[0])[0];
      }
      expect(unit.pendingHeldItemChoices, `missing held item choices for ${sp.id}`).toHaveLength(3);
      const hasMatchingItem = unit.pendingHeldItemChoices!.some(
        (id) => HELD_ITEMS[id]?.elementAffinity === sp.element,
      );
      expect(hasMatchingItem, `missing matching held item for ${sp.id} (${sp.element})`).toBe(true);
      unit = selectHeldItem([unit], unit.instanceId, unit.pendingHeldItemChoices![0])[0];

      expect(unit.pendingAscensionChoices, `missing ascension choices for ${sp.id}`).toHaveLength(3);
      unit = chooseUnitAscension([unit], unit.instanceId, unit.pendingAscensionChoices![0])[0];
      expect(unit.secondaryType, `missing secondaryType for ${sp.id}`).toBe(
        getCanonicalSecondaryType(sp.id),
      );
      expect(unit.ascensionSkillId).toBeTruthy();

      const battle = createBattleState([unit], wave, 10, 10, 777);
      for (let step = 0; step < 60 && battle.status === "running"; step += 1) {
        const events = stepBattle(battle, 0.1);
        for (const ev of events) {
          if (ev.type === "ascension_proc") {
            totalAscProcs += 1;
          }
          if (sp.element === "normal" && ev.type === "damage" && ev.team === "enemy") {
            normalVsGhostDmg += ev.amount;
          }
        }
      }
    }
    expect(totalAscProcs).toBeGreaterThan(0);
    // Soft immunity (×0.55): Normal allies still deal real damage to Ghost/Poison Gengar
    expect(normalVsGhostDmg).toBeGreaterThan(0);
  });

  it("gates drawStartMenu elementPoolButton strictly and smoke-tests drawElementPoolModal", () => {
    let saveDepth = 0;
    const nonFinite: string[] = [];
    const state: Record<string, unknown> = {};
    const numericMethods = new Set([
      "moveTo",
      "lineTo",
      "rect",
      "fillRect",
      "strokeRect",
      "quadraticCurveTo",
      "bezierCurveTo",
      "translate",
      "scale",
      "rotate",
      "roundRect",
      "arc",
      "ellipse",
    ]);
    const mockCtx = new Proxy(state, {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        if (prop === "save") return () => { saveDepth += 1; };
        if (prop === "restore") return () => { saveDepth -= 1; };
        if (prop === "measureText") return () => ({ width: 42 });
        if (prop === "beginPath" || prop === "closePath" || prop === "clip" || prop === "fill" || prop === "stroke" || prop === "setLineDash") {
          return () => undefined;
        }
        if (prop === "fillText" || prop === "strokeText") {
          return (...args: unknown[]) => {
            for (const val of args.slice(1)) {
              if (typeof val === "number" && !Number.isFinite(val)) nonFinite.push(prop);
            }
          };
        }
        if (numericMethods.has(prop)) {
          return (...args: unknown[]) => {
            for (const val of args) {
              if (typeof val === "number" && !Number.isFinite(val)) nonFinite.push(prop);
            }
          };
        }
        return prop in state ? state[prop] : 0;
      },
      set(_target, prop, value) {
        if (typeof prop === "string") state[prop] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;

    const baseFive: ElementType[] = ["fire", "water", "grass", "electric", "psychic"];
    const unlockedEight: ElementType[] = [...baseFive, "ice", "dragon", "steel"];
    const unlockedEleven: ElementType[] = [...unlockedEight, "fighting", "dark", "normal"];

    const freshHits = drawStartMenu(mockCtx, null, {
      stardust: 0,
      pokedexUnlockedCount: 0,
      selectedStarterId: "charmander",
      unlockedElements: baseFive,
    });
    expect(freshHits.elementPoolButton).toBeNull();
    expect(freshHits.backupButton).not.toBeNull();

    const unlockedHits = drawStartMenu(mockCtx, null, {
      stardust: 200,
      pokedexUnlockedCount: 10,
      selectedStarterId: "charmander",
      unlockedElements: unlockedEight,
      selectedSlotElements: ["ice", "dragon"],
    });
    expect(unlockedHits.elementPoolButton).not.toBeNull();

    const modal6 = drawElementPoolModal(mockCtx, {
      unlockedElements: [...baseFive, "ice"],
      selectedElements: ["ice"],
      starterElement: "fire",
    });
    expect(modal6.elementCards).toHaveLength(6);

    const modal11 = drawElementPoolModal(mockCtx, {
      unlockedElements: unlockedEleven,
      selectedElements: ["ice", "dragon", "steel"],
      starterElement: "fire",
    });
    expect(modal11.elementCards).toHaveLength(11);
    expect(saveDepth).toBe(0);
    expect(nonFinite).toEqual([]);
  });

  it("renders inspector hover tooltips cleanly for faction/branch, imprint, held item, and ascension", () => {
    let saveDepth = 0;
    const nonFinite: string[] = [];
    const state: Record<string, unknown> = {};
    const numericMethods = new Set([
      "moveTo",
      "lineTo",
      "rect",
      "fillRect",
      "strokeRect",
      "quadraticCurveTo",
      "bezierCurveTo",
      "translate",
      "scale",
      "rotate",
      "roundRect",
      "arc",
      "ellipse",
    ]);
    const mockCtx = new Proxy(state, {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        if (prop === "save") return () => { saveDepth += 1; };
        if (prop === "restore") return () => { saveDepth -= 1; };
        if (prop === "measureText") return () => ({ width: 40 });
        if (prop === "beginPath" || prop === "closePath" || prop === "clip" || prop === "fill" || prop === "stroke" || prop === "setLineDash") {
          return () => undefined;
        }
        if (prop === "fillText" || prop === "strokeText") {
          return (...args: unknown[]) => {
            for (const val of args.slice(1)) {
              if (typeof val === "number" && !Number.isFinite(val)) nonFinite.push(prop);
            }
          };
        }
        if (numericMethods.has(prop)) {
          return (...args: unknown[]) => {
            for (const val of args) {
              if (typeof val === "number" && !Number.isFinite(val)) nonFinite.push(prop);
            }
          };
        }
        return prop in state ? state[prop] : 0;
      },
      set(_target, prop, value) {
        if (typeof prop === "string") state[prop] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;

    // 1. Fresh Lv.1 unit
    const fresh = createUnitInstance("charmander", "u_fresh", 260, 450, 1);
    const freshHits = drawUnitDetailPanel(mockCtx, { unit: fresh, hoveredTarget: { kind: "faction_branch" } });
    expect(freshHits.factionBoxRect).not.toBeNull();
    expect(freshHits.heldItemCardRect).not.toBeNull();
    expect(freshHits.ascensionCardRect).not.toBeNull();
    drawInspectorHoverTooltip(mockCtx, { unit: fresh, target: { kind: "faction_branch" }, anchorRect: freshHits.factionBoxRect! });
    drawInspectorHoverTooltip(mockCtx, { unit: fresh, target: { kind: "held_item" }, anchorRect: freshHits.heldItemCardRect! });
    drawInspectorHoverTooltip(mockCtx, { unit: fresh, target: { kind: "ascension" }, anchorRect: freshHits.ascensionCardRect! });

    // 2. Fully promoted + imprinted + held item + ascended Lv.52 unit
    let maxUnit = createUnitInstance("charmander", "u_max", 260, 450, 1);
    const feeder = createUnitInstance("vulpix", "u_imp_feeder", 200, 450, 1);
    maxUnit = absorbUnit([maxUnit, feeder], feeder.instanceId, maxUnit.instanceId, { seed: 77 }).updatedTarget;
    maxUnit = grantDirectAbsorbLevels([maxUnit], maxUnit.instanceId, 51, { seed: 99 }).updatedUnit;
    if (maxUnit.pendingPromotionChoices) {
      maxUnit = chooseUnitPromotion([maxUnit], maxUnit.instanceId, maxUnit.pendingPromotionChoices[0])[0];
    }
    if (maxUnit.pendingHeldItemChoices) {
      maxUnit = selectHeldItem([maxUnit], maxUnit.instanceId, maxUnit.pendingHeldItemChoices[0])[0];
    }
    if (maxUnit.pendingAscensionChoices) {
      maxUnit = chooseUnitAscension([maxUnit], maxUnit.instanceId, maxUnit.pendingAscensionChoices[0])[0];
    }
    const maxHits = drawUnitDetailPanel(mockCtx, { unit: maxUnit, hoveredTarget: { kind: "ascension" } });
    expect(maxHits.imprintHoverRects.length).toBeGreaterThan(0);
    const imp = maxHits.imprintHoverRects[0];
    drawInspectorHoverTooltip(mockCtx, {
      unit: maxUnit,
      target: { kind: "faction_branch" },
      anchorRect: maxHits.factionBoxRect!,
    });
    drawInspectorHoverTooltip(mockCtx, {
      unit: maxUnit,
      target: { kind: "imprint", index: imp.index, skillId: imp.skillId, level: imp.level },
      anchorRect: imp.rect,
    });
    drawInspectorHoverTooltip(mockCtx, {
      unit: maxUnit,
      target: { kind: "held_item" },
      anchorRect: maxHits.heldItemCardRect!,
    });
    drawInspectorHoverTooltip(mockCtx, {
      unit: maxUnit,
      target: { kind: "ascension" },
      anchorRect: maxHits.ascensionCardRect!,
    });

    expect(saveDepth).toBe(0);
    expect(nonFinite).toEqual([]);
  });
});
