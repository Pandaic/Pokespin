/**
 * SpinLegion (Pokémon × Slotbound) — in-run enhancement systems (task C07).
 *
 * Pure deterministic TypeScript only — zero DOM / Canvas / Node imports,
 * zero Math.random(). All randomness flows through seeded `prng.ts`.
 *
 * Covers:
 *  - Command Limit (roster cap) gating spins
 *  - Unit Lock (locked units can never be sacrificed, but may be absorb targets)
 *  - Column Nudge (cyclic column shift + match de-duplication)
 *  - Slot Cores (immutable SlotConfig weight/cost derivation)
 *  - Core offer rolls & milestone wave detection
 *  - Gym Fate Stone quest tracking & reward summarization
 */

import type {
  ElementType,
  EvolutionStage,
  PaylineMatch,
  RarityId,
  SlotConfig,
  SlotGrid,
  SlotSymbolId,
} from "../core/types";
import {
  CORE_LIST,
  CORE_MILESTONE_WAVES,
  CORE_SPIN_MILESTONES,
  CORE_SPIN_POST_STEP,
  CORES,
  DEFAULT_COMMAND_LIMIT,
  DEFAULT_NUDGES_PER_WAVE,
  FATE_STONE_LIST,
  FATE_STONES,
  JUDGMENT_WAVE_NUMBERS,
  MAX_ACTIVE_CORES,
} from "../data/cores";
import type { FateStoneDef, FateStoneRewardKind } from "../data/cores";
import {
  CRYSTAL_SHOP_ITEMS,
  CRYSTAL_SHOP_LIST,
  CRYSTAL_SHOP_REROLL_COST,
  INITIAL_CRYSTALS,
  MAX_CRYSTAL_RELICS,
} from "../data/crystalShop";
import type { CrystalShopItemId } from "../data/crystalShop";
import { createSeededRng } from "./prng";
import type { RngFn } from "./prng";
import { evaluateGrid, pickWeightedSymbol } from "./slotEngine";

const SYMBOL_KEYS: readonly SlotSymbolId[] = [
  "fire",
  "water",
  "grass",
  "electric",
  "psychic",
  "ice",
  "dragon",
  "fighting",
  "steel",
  "dark",
  "normal",
  "joker",
];

const RARITY_KEYS: readonly RarityId[] = [
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
];

export interface ActiveFateStoneState {
  stoneId: string;
  progress: number;
  completed: boolean;
}

/** Mutable-by-replacement in-run enhancement state (always treated immutably). */
export interface InRunEnhancements {
  /** Roster cap (default 5, meta progression may raise to 8). */
  commandLimit: number;
  /** Unit ids protected from being sacrificed as absorb feeders. */
  lockedUnitIds: string[];
  /** Nudge actions granted at the start of each wave. */
  nudgesPerWave: number;
  /** Nudge actions left in the current wave. */
  nudgesRemaining: number;
  /** Owned slot-machine Cores. */
  activeCoreIds: string[];
  /** Pending 3-choose-1 Core offer after a milestone wave, if any. */
  pendingCoreChoices: string[] | null;
  /** Active Fate Stone quest cards with per-stone progress. */
  activeFateStones: ActiveFateStoneState[];
}

export interface LockCheckResult {
  ok: boolean;
  reason?: string;
}

/** Create a fresh enhancement state, applying optional overrides immutably. */
export function createInRunEnhancements(
  overrides: Partial<InRunEnhancements> = {},
): InRunEnhancements {
  const nudgesPerWave = overrides.nudgesPerWave ?? DEFAULT_NUDGES_PER_WAVE;
  return {
    commandLimit: overrides.commandLimit ?? DEFAULT_COMMAND_LIMIT,
    lockedUnitIds: [...(overrides.lockedUnitIds ?? [])],
    nudgesPerWave,
    nudgesRemaining: overrides.nudgesRemaining ?? nudgesPerWave,
    activeCoreIds: [...(overrides.activeCoreIds ?? [])],
    pendingCoreChoices:
      overrides.pendingCoreChoices === undefined || overrides.pendingCoreChoices === null
        ? null
        : [...overrides.pendingCoreChoices],
    activeFateStones: (overrides.activeFateStones ?? []).map((entry) => ({ ...entry })),
  };
}

/** Toggle a unit's lock flag; returns a new state without mutating the input. */
export function toggleUnitLock(state: InRunEnhancements, unitId: string): InRunEnhancements {
  if (!unitId) {
    return { ...state, lockedUnitIds: [...state.lockedUnitIds] };
  }
  const lockedUnitIds = state.lockedUnitIds.includes(unitId)
    ? state.lockedUnitIds.filter((id) => id !== unitId)
    : [...state.lockedUnitIds, unitId];
  return { ...state, lockedUnitIds };
}

export function isUnitLocked(state: InRunEnhancements, unitId: string): boolean {
  return state.lockedUnitIds.includes(unitId);
}

/**
 * Validate an absorb action under lock rules:
 * - Locked units are FORBIDDEN as sacrificial feeders (祭品).
 * - Locked units are still ALLOWED as the absorb target (main carry).
 */
export function canAbsorbWithLock(
  state: InRunEnhancements,
  feederId: string,
  targetId: string,
): LockCheckResult {
  if (feederId === targetId) {
    return { ok: false, reason: "宝可梦不能吞噬自身。" };
  }
  if (isUnitLocked(state, feederId)) {
    return { ok: false, reason: "已锁定的宝可梦不能作为吞噬祭品。" };
  }
  return { ok: true };
}

/**
 * Command Limit gate: spinning/nudging is allowed while `rosterCount <= commandLimit`
 * so players can keep a full squad and still roll fodder; only strictly over-cap rosters
 * are blocked until absorbed or released back to the cap.
 */
export function canSpinWithinCommandLimit(
  rosterCount: number,
  state: InRunEnhancements,
  incubatingEggCount = 0,
): LockCheckResult {
  const count = Number.isFinite(rosterCount) ? Math.max(0, Math.floor(rosterCount)) : 0;
  const eggs = Number.isFinite(incubatingEggCount) ? Math.max(0, Math.floor(incubatingEggCount)) : 0;
  const combatCount = Math.max(0, count - eggs);
  if (combatCount > state.commandLimit) {
    return {
      ok: false,
      reason: `编队已超上限（${combatCount}/${state.commandLimit}），请先吞噬或放生多余宝可梦后再转动。`,
    };
  }
  return { ok: true };
}

/**
 * Command Limit gate before starting a wave battle:
 * requires at least 1 combat unit and strictly `combatCount <= commandLimit`.
 * Incubating mystery eggs do NOT consume combat slots.
 */
export function canStartBattleWithinCommandLimit(
  rosterCount: number,
  state: InRunEnhancements,
  incubatingEggCount = 0,
): LockCheckResult {
  const count = Number.isFinite(rosterCount) ? Math.max(0, Math.floor(rosterCount)) : 0;
  if (count <= 0) {
    return { ok: false, reason: "至少需要 1 只宝可梦才能开战。" };
  }
  const eggs = Number.isFinite(incubatingEggCount) ? Math.max(0, Math.floor(incubatingEggCount)) : 0;
  const combatCount = Math.max(0, count - eggs);
  if (combatCount <= 0) {
    return { ok: false, reason: "至少需要 1 只可参战宝可梦才能开战。" };
  }
  if (combatCount > state.commandLimit) {
    return {
      ok: false,
      reason: `编队超员（${combatCount}/${state.commandLimit}）！请先吞噬或放生多余宝可梦后再开战。`,
    };
  }
  return { ok: true };
}

/** Aggregated additive Core modifiers across a collection of owned Core ids. */
export interface CoreEffectSummary {
  symbolWeightDelta: Record<SlotSymbolId, number>;
  rarityWeightDelta: Record<RarityId, number>;
  baseSpinCostDelta: number;
  minBaseSpinCost: number;
  nudgesPerWaveDelta: number;
  goldClearBonusPct: number;
  sameElementBonusPct: number;
  initialAbsorbLvDelta: number;
  eggDoubleSummon: boolean;
  eggIncubationDelta: number;
  eggHatchBonusLv: number;
  eggUpgradeRarity: boolean;
  eggMatchGoldBonus: number;
  eggHatchExtraStatPct: number;
  eggHatchTeamProgress: number;
  eggHatchCrystalBonus: number;
  eggNestGoldBonus: number;
  eggNestNudgeMaxPerWave: number;
  rarityWeightMult: Record<RarityId, number>;
  multiMatchFullRebateMaxPerWave: number;
  goldToStatPctPer10: number;
  goldToStatCapPct: number;
  missRebateBonus: number;
  nudgeUpgradeRarity: boolean;
  nudgeMatchGoldBonus: number;
  multiLineTeamProgress: number;
  multiLineCrystalMaxPerWave: number;
  absorbGainBonusPct: number;
  absorbExtraImprintChance: number;
  releaseGoldMultiplier: number;
  releaseTopCarryProgress: number;
  allInDoubleSummonChance: number;
  crystalSkillDmgPctPer: number;
  crystalStartManaPer: number;
  crystalOverdriveCap: number;
  waveStartGoldBonus: number;
  releaseGoldFlatBonus: number;
  matchGoldBonus: number;
  teamAtkPct: number;
  teamHpPct: number;
  waveInterestPct: number;
  waveInterestCap: number;
  killGoldBonus: number;
  startManaBonus: number;
  skillDmgPctBonus: number;
  teamAtkSpeedPct: number;
  everyNAttacksBonusShot: number;
  teamCritRatePct: number;
  teamCritDmgPct: number;
  critManaGain: number;
  doubleStrikeEveryN: number;
  startShieldHpPct: number;
  shieldedAtkPct: number;
  thornsReflectPct: number;
  thornsManaGain: number;
  shieldNovaBurst: boolean;
}

function emptyCoreEffectSummary(): CoreEffectSummary {
  return {
    symbolWeightDelta: {
      fire: 0,
      water: 0,
      grass: 0,
      electric: 0,
      psychic: 0,
      ice: 0,
      dragon: 0,
      fighting: 0,
      steel: 0,
      dark: 0,
      normal: 0,
      joker: 0,
    },
    rarityWeightDelta: {
      common: 0,
      uncommon: 0,
      rare: 0,
      epic: 0,
      legendary: 0,
    },
    baseSpinCostDelta: 0,
    minBaseSpinCost: 0,
    nudgesPerWaveDelta: 0,
    goldClearBonusPct: 0,
    sameElementBonusPct: 0,
    initialAbsorbLvDelta: 0,
    eggDoubleSummon: false,
    eggIncubationDelta: 0,
    eggHatchBonusLv: 0,
    eggUpgradeRarity: false,
    eggMatchGoldBonus: 0,
    eggHatchExtraStatPct: 0,
    eggHatchTeamProgress: 0,
    eggHatchCrystalBonus: 0,
    eggNestGoldBonus: 0,
    eggNestNudgeMaxPerWave: 0,
    rarityWeightMult: {
      common: 1,
      uncommon: 1,
      rare: 1,
      epic: 1,
      legendary: 1,
    },
    multiMatchFullRebateMaxPerWave: 0,
    goldToStatPctPer10: 0,
    goldToStatCapPct: 0,
    missRebateBonus: 0,
    nudgeUpgradeRarity: false,
    nudgeMatchGoldBonus: 0,
    multiLineTeamProgress: 0,
    multiLineCrystalMaxPerWave: 0,
    absorbGainBonusPct: 0,
    absorbExtraImprintChance: 0,
    releaseGoldMultiplier: 1,
    releaseTopCarryProgress: 0,
    allInDoubleSummonChance: 0,
    crystalSkillDmgPctPer: 0,
    crystalStartManaPer: 0,
    crystalOverdriveCap: 0,
    waveStartGoldBonus: 0,
    releaseGoldFlatBonus: 0,
    matchGoldBonus: 0,
    teamAtkPct: 0,
    teamHpPct: 0,
    waveInterestPct: 0,
    waveInterestCap: 0,
    killGoldBonus: 0,
    startManaBonus: 0,
    skillDmgPctBonus: 0,
    teamAtkSpeedPct: 0,
    everyNAttacksBonusShot: 0,
    teamCritRatePct: 0,
    teamCritDmgPct: 0,
    critManaGain: 0,
    doubleStrikeEveryN: 0,
    startShieldHpPct: 0,
    shieldedAtkPct: 0,
    thornsReflectPct: 0,
    thornsManaGain: 0,
    shieldNovaBurst: false,
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Sum all Core effects deterministically; unknown Core ids are ignored. */
export function summarizeCoreEffects(coreIds: readonly string[]): CoreEffectSummary {
  const summary = emptyCoreEffectSummary();

  for (const coreId of coreIds) {
    const core = CORES[coreId];
    if (!core) {
      continue;
    }
    if (core.symbolWeightDelta) {
      for (const key of SYMBOL_KEYS) {
        const delta = core.symbolWeightDelta[key];
        if (isFiniteNumber(delta)) {
          summary.symbolWeightDelta[key] += delta;
        }
      }
    }
    if (core.rarityWeightDelta) {
      for (const key of RARITY_KEYS) {
        const delta = core.rarityWeightDelta[key];
        if (isFiniteNumber(delta)) {
          summary.rarityWeightDelta[key] += delta;
        }
      }
    }
    if (isFiniteNumber(core.baseSpinCostDelta)) {
      summary.baseSpinCostDelta += core.baseSpinCostDelta;
    }
    if (isFiniteNumber(core.minBaseSpinCost)) {
      summary.minBaseSpinCost = Math.max(summary.minBaseSpinCost, core.minBaseSpinCost);
    }
    if (isFiniteNumber(core.nudgesPerWaveDelta)) {
      summary.nudgesPerWaveDelta += core.nudgesPerWaveDelta;
    }
    if (isFiniteNumber(core.goldClearBonusPct)) {
      summary.goldClearBonusPct += core.goldClearBonusPct;
    }
    if (isFiniteNumber(core.sameElementBonusPct)) {
      summary.sameElementBonusPct += core.sameElementBonusPct;
    }
    if (isFiniteNumber(core.initialAbsorbLvDelta)) {
      summary.initialAbsorbLvDelta += core.initialAbsorbLvDelta;
    }
    if (core.eggDoubleSummon) summary.eggDoubleSummon = true;
    if (isFiniteNumber(core.eggIncubationDelta)) summary.eggIncubationDelta += core.eggIncubationDelta;
    if (isFiniteNumber(core.eggHatchBonusLv)) summary.eggHatchBonusLv += core.eggHatchBonusLv;
    if (core.eggUpgradeRarity) summary.eggUpgradeRarity = true;
    if (isFiniteNumber(core.eggMatchGoldBonus)) summary.eggMatchGoldBonus += core.eggMatchGoldBonus;
    if (isFiniteNumber(core.eggHatchExtraStatPct)) summary.eggHatchExtraStatPct += core.eggHatchExtraStatPct;
    if (isFiniteNumber(core.eggHatchTeamProgress)) summary.eggHatchTeamProgress += core.eggHatchTeamProgress;
    if (isFiniteNumber(core.eggHatchCrystalBonus)) summary.eggHatchCrystalBonus += core.eggHatchCrystalBonus;
    if (isFiniteNumber(core.eggNestGoldBonus)) summary.eggNestGoldBonus += core.eggNestGoldBonus;
    if (isFiniteNumber(core.eggNestNudgeMaxPerWave)) {
      summary.eggNestNudgeMaxPerWave = Math.max(summary.eggNestNudgeMaxPerWave, core.eggNestNudgeMaxPerWave);
    }
    if (core.rarityWeightMult) {
      for (const key of RARITY_KEYS) {
        const mult = core.rarityWeightMult[key];
        if (isFiniteNumber(mult) && mult > 0) {
          summary.rarityWeightMult[key] *= mult;
        }
      }
    }
    if (isFiniteNumber(core.multiMatchFullRebateMaxPerWave)) {
      summary.multiMatchFullRebateMaxPerWave = Math.max(
        summary.multiMatchFullRebateMaxPerWave,
        core.multiMatchFullRebateMaxPerWave,
      );
    }
    if (isFiniteNumber(core.goldToStatPctPer10)) summary.goldToStatPctPer10 += core.goldToStatPctPer10;
    if (isFiniteNumber(core.goldToStatCapPct)) {
      summary.goldToStatCapPct = Math.max(summary.goldToStatCapPct, core.goldToStatCapPct);
    }
    if (isFiniteNumber(core.missRebateBonus)) summary.missRebateBonus += core.missRebateBonus;
    if (core.nudgeUpgradeRarity) summary.nudgeUpgradeRarity = true;
    if (isFiniteNumber(core.nudgeMatchGoldBonus)) summary.nudgeMatchGoldBonus += core.nudgeMatchGoldBonus;
    if (isFiniteNumber(core.multiLineTeamProgress)) summary.multiLineTeamProgress += core.multiLineTeamProgress;
    if (isFiniteNumber(core.multiLineCrystalMaxPerWave)) {
      summary.multiLineCrystalMaxPerWave = Math.max(
        summary.multiLineCrystalMaxPerWave,
        core.multiLineCrystalMaxPerWave,
      );
    }
    if (isFiniteNumber(core.absorbGainBonusPct)) summary.absorbGainBonusPct += core.absorbGainBonusPct;
    if (isFiniteNumber(core.absorbExtraImprintChance)) {
      summary.absorbExtraImprintChance = Math.min(
        1,
        summary.absorbExtraImprintChance + core.absorbExtraImprintChance,
      );
    }
    if (isFiniteNumber(core.releaseGoldMultiplier) && core.releaseGoldMultiplier > 0) {
      summary.releaseGoldMultiplier *= core.releaseGoldMultiplier;
    }
    if (isFiniteNumber(core.releaseTopCarryProgress)) {
      summary.releaseTopCarryProgress += core.releaseTopCarryProgress;
    }
    if (isFiniteNumber(core.allInDoubleSummonChance)) {
      summary.allInDoubleSummonChance = Math.min(
        1,
        summary.allInDoubleSummonChance + core.allInDoubleSummonChance,
      );
    }
    if (isFiniteNumber(core.crystalSkillDmgPctPer)) {
      summary.crystalSkillDmgPctPer += core.crystalSkillDmgPctPer;
    }
    if (isFiniteNumber(core.crystalStartManaPer)) {
      summary.crystalStartManaPer += core.crystalStartManaPer;
    }
    if (isFiniteNumber(core.crystalOverdriveCap)) {
      summary.crystalOverdriveCap = Math.max(summary.crystalOverdriveCap, core.crystalOverdriveCap);
    }
    if (isFiniteNumber(core.waveStartGoldBonus)) summary.waveStartGoldBonus += core.waveStartGoldBonus;
    if (isFiniteNumber(core.releaseGoldFlatBonus)) summary.releaseGoldFlatBonus += core.releaseGoldFlatBonus;
    if (isFiniteNumber(core.matchGoldBonus)) summary.matchGoldBonus += core.matchGoldBonus;
    if (isFiniteNumber(core.teamAtkPct)) summary.teamAtkPct += core.teamAtkPct;
    if (isFiniteNumber(core.teamHpPct)) summary.teamHpPct += core.teamHpPct;
    if (isFiniteNumber(core.waveInterestPct)) summary.waveInterestPct += core.waveInterestPct;
    if (isFiniteNumber(core.waveInterestCap)) summary.waveInterestCap += core.waveInterestCap;
    if (isFiniteNumber(core.killGoldBonus)) summary.killGoldBonus += core.killGoldBonus;
    if (isFiniteNumber(core.startManaBonus)) summary.startManaBonus += core.startManaBonus;
    if (isFiniteNumber(core.skillDmgPctBonus)) summary.skillDmgPctBonus += core.skillDmgPctBonus;
    if (isFiniteNumber(core.teamAtkSpeedPct)) summary.teamAtkSpeedPct += core.teamAtkSpeedPct;
    if (isFiniteNumber(core.everyNAttacksBonusShot) && core.everyNAttacksBonusShot > 0) {
      summary.everyNAttacksBonusShot =
        summary.everyNAttacksBonusShot > 0
          ? Math.min(summary.everyNAttacksBonusShot, core.everyNAttacksBonusShot)
          : core.everyNAttacksBonusShot;
    }
    if (isFiniteNumber(core.teamCritRatePct)) summary.teamCritRatePct += core.teamCritRatePct;
    if (isFiniteNumber(core.teamCritDmgPct)) summary.teamCritDmgPct += core.teamCritDmgPct;
    if (isFiniteNumber(core.critManaGain)) summary.critManaGain += core.critManaGain;
    if (isFiniteNumber(core.doubleStrikeEveryN) && core.doubleStrikeEveryN > 0) {
      summary.doubleStrikeEveryN =
        summary.doubleStrikeEveryN > 0
          ? Math.min(summary.doubleStrikeEveryN, core.doubleStrikeEveryN)
          : core.doubleStrikeEveryN;
    }
    if (isFiniteNumber(core.startShieldHpPct)) summary.startShieldHpPct += core.startShieldHpPct;
    if (isFiniteNumber(core.shieldedAtkPct)) summary.shieldedAtkPct += core.shieldedAtkPct;
    if (isFiniteNumber(core.thornsReflectPct)) summary.thornsReflectPct += core.thornsReflectPct;
    if (isFiniteNumber(core.thornsManaGain)) summary.thornsManaGain += core.thornsManaGain;
    if (core.shieldNovaBurst) summary.shieldNovaBurst = true;
  }

  return summary;
}

/**
 * Derive a corrected SlotConfig from owned Cores without mutating the base.
 * - Symbol & rarity weights are additive deltas, clamped at >= 0.
 * - Rarity weights then apply multiplicative Core modifiers.
 * - Base spin cost receives additive deltas and is clamped to the Core floor (5).
 */
export function applyCoresToSlotConfig(
  baseConfig: SlotConfig,
  coreIds: readonly string[],
): SlotConfig {
  const summary = summarizeCoreEffects(coreIds);

  const symbolWeights = { ...baseConfig.symbolWeights } as Record<SlotSymbolId, number>;
  for (const key of SYMBOL_KEYS) {
    const base = isFiniteNumber(baseConfig.symbolWeights[key])
      ? baseConfig.symbolWeights[key]
      : 0;
    // Banned/inactive elements (base weight 0) must stay 0 so they never leak into the active 5-element reel
    if (key !== "joker" && base <= 0) {
      symbolWeights[key] = 0;
    } else {
      symbolWeights[key] = Math.max(0, base + summary.symbolWeightDelta[key]);
    }
  }

  const rarityWeights = { ...baseConfig.rarityWeights } as Record<RarityId, number>;
  for (const key of RARITY_KEYS) {
    const base = isFiniteNumber(baseConfig.rarityWeights[key])
      ? baseConfig.rarityWeights[key]
      : 0;
    rarityWeights[key] = Math.max(0, base + summary.rarityWeightDelta[key]) * summary.rarityWeightMult[key];
  }

  const rawBaseCost = baseConfig.baseSpinCost + summary.baseSpinCostDelta;
  const baseSpinCost =
    summary.minBaseSpinCost > 0
      ? Math.max(summary.minBaseSpinCost, rawBaseCost)
      : Math.max(0, rawBaseCost);

  return {
    baseSpinCost,
    spinCostStep: baseConfig.spinCostStep,
    symbolWeights,
    rarityWeights,
  };
}

/**
 * Cyclically shift one column by exactly one cell.
 * - "up":   cells move toward row 0 (row0 <- row1 <- row2 <- row0)
 * - "down": cells move toward row 2 (row0 <- row2 <- row1 <- row0)
 */
export function nudgeSlotColumn(
  grid: SlotGrid,
  column: 0 | 1 | 2,
  direction: "up" | "down",
  incomingSymbol?: SlotSymbolId,
): SlotGrid {
  const top = grid[0][column];
  const middle = grid[1][column];
  const bottom = grid[2][column];

  let newTop: SlotSymbolId;
  let newMiddle: SlotSymbolId;
  let newBottom: SlotSymbolId;
  if (direction === "up") {
    newTop = middle;
    newMiddle = bottom;
    newBottom = incomingSymbol ?? top;
  } else {
    newTop = incomingSymbol ?? bottom;
    newMiddle = top;
    newBottom = middle;
  }

  const rows: SlotSymbolId[][] = [
    [grid[0][0], grid[0][1], grid[0][2]],
    [grid[1][0], grid[1][1], grid[1][2]],
    [grid[2][0], grid[2][1], grid[2][2]],
  ];
  rows[0][column] = newTop;
  rows[1][column] = newMiddle;
  rows[2][column] = newBottom;

  return [
    [rows[0][0], rows[0][1], rows[0][2]],
    [rows[1][0], rows[1][1], rows[1][2]],
    [rows[2][0], rows[2][1], rows[2][2]],
  ];
}

export type NudgeColOffsets = [number, number, number];

export function stepNudgeOffsets(
  offsets: readonly [number, number, number],
  column: 0 | 1 | 2,
  direction: "up" | "down",
): NudgeColOffsets {
  const next: NudgeColOffsets = [offsets[0], offsets[1], offsets[2]];
  next[column] = offsets[column] + (direction === "down" ? 1 : -1);
  return next;
}

export interface NudgeOptions {
  /** 指定滚入顶部（down）或底部（up）的新符号；优先于 slotConfig */
  incomingSymbol?: SlotSymbolId;
  /** 传入当前生效的老虎机配置，按本局激活属性权重确定性滚入新符号 */
  slotConfig?: SlotConfig;
  /** 确定性随机种子（与 slotConfig 配合使用） */
  seed?: number;
}

export interface NudgeOutcome {
  state: InRunEnhancements;
  grid: SlotGrid;
  colOffsets: NudgeColOffsets;
  allMatches: PaylineMatch[];
  newMatches: PaylineMatch[];
  incomingSymbol?: SlotSymbolId;
  exitedSymbol?: SlotSymbolId;
}

export const MAX_EXTRA_NUDGES_PER_WAVE = 3;

export function getExtraNudgeCost(boughtThisWave: number): number {
  return 25 + Math.max(0, Math.floor(boughtThisWave)) * 15;
}

export function getPaylineClaimKey(
  match: PaylineMatch,
  grid?: SlotGrid,
  colOffsets?: readonly [number, number, number],
): string {
  const syms =
    match.symbols ??
    (grid
      ? ([
          grid[match.cells[0][0]][match.cells[0][1]],
          grid[match.cells[1][0]][match.cells[1][1]],
          grid[match.cells[2][0]][match.cells[2][1]],
        ] as const)
      : null);
  if (syms) {
    if (colOffsets) {
      const origin = (cellIdx: 0 | 1 | 2): number => {
        const [r, c] = match.cells[cellIdx];
        return r - colOffsets[c];
      };
      return `${match.paylineId}:${syms[0]}@${origin(0)},${syms[1]}@${origin(1)},${syms[2]}@${origin(2)}`;
    }
    return `${match.paylineId}:${syms[0]},${syms[1]},${syms[2]}`;
  }
  return match.usedJokerCount === 3
    ? `${match.paylineId}:joker,joker,joker`
    : `${match.paylineId}:${match.resolvedElement}:${match.usedJokerCount}`;
}

export interface SlotOddsEntry<T extends string> {
  id: T;
  weight: number;
  probability: number;
  pct: number;
}

export interface SlotOddsSummary {
  symbols: SlotOddsEntry<SlotSymbolId>[];
  rarities: SlotOddsEntry<RarityId>[];
  baseSpinCost: number;
  spinCostStep: number;
}

function roundPctEntries<T extends string>(
  keys: readonly T[],
  weights: Readonly<Record<T, number>>,
): SlotOddsEntry<T>[] {
  const safeWeights = keys.map((k) => Math.max(0, weights[k] ?? 0));
  const total = safeWeights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) {
    return keys.map((id) => ({ id, weight: 0, probability: 0, pct: 0 }));
  }
  const exactTenths = safeWeights.map((w) => (w / total) * 1000);
  const floorTenths = exactTenths.map((v) => Math.floor(v));
  let remainder = 1000 - floorTenths.reduce((sum, v) => sum + v, 0);
  const order = exactTenths
    .map((v, i) => ({ i, frac: v - floorTenths[i] }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.i - b.i));
  for (let k = 0; k < order.length && remainder > 0; k += 1) {
    floorTenths[order[k].i] += 1;
    remainder -= 1;
  }
  return keys.map((id, i) => ({
    id,
    weight: safeWeights[i],
    probability: safeWeights[i] / total,
    pct: floorTenths[i] / 10,
  }));
}

export function computeSlotOdds(config: SlotConfig): SlotOddsSummary {
  const activeSymbolKeys = SYMBOL_KEYS.filter(
    (k) => k === "joker" || (isFiniteNumber(config.symbolWeights[k]) && config.symbolWeights[k] > 0),
  );
  return {
    symbols: roundPctEntries(activeSymbolKeys, config.symbolWeights),
    rarities: roundPctEntries(RARITY_KEYS, config.rarityWeights),
    baseSpinCost: config.baseSpinCost,
    spinCostStep: config.spinCostStep,
  };
}

/**
 * Perform one column Nudge:
 * - Consumes 1 `nudgesRemaining` (no-op when none remain).
 * - Cyclically shifts the chosen column by 1 cell.
 * - Re-evaluates all 8 paylines; distinguishes normal claims from triple-egg
 *   jackpot upgrades (`${paylineId}:egg`) so nudging 2 eggs + element into
 *   3 eggs still awards the Mystery Egg once.
 */
export function performNudge(
  state: InRunEnhancements,
  grid: SlotGrid,
  prevMatches: readonly PaylineMatch[],
  column: 0 | 1 | 2,
  direction: "up" | "down",
  fallbackElement: ElementType = "fire",
  claimedPaylineIds?: ReadonlySet<string>,
  colOffsets?: readonly [number, number, number],
  options?: NudgeOptions,
): NudgeOutcome {
  const currentOffsets: NudgeColOffsets = colOffsets
    ? [colOffsets[0], colOffsets[1], colOffsets[2]]
    : [0, 0, 0];
  if (state.nudgesRemaining <= 0) {
    return {
      state,
      grid,
      colOffsets: currentOffsets,
      allMatches: evaluateGrid(grid, fallbackElement),
      newMatches: [],
    };
  }

  const incomingSymbol =
    options?.incomingSymbol ??
    (options?.slotConfig
      ? pickWeightedSymbol(
          options.slotConfig.symbolWeights,
          createSeededRng(options.seed ?? 1),
        )
      : undefined);
  const exitedSymbol: SlotSymbolId =
    direction === "down" ? grid[2][column] : grid[0][column];

  const nextGrid = nudgeSlotColumn(grid, column, direction, incomingSymbol);
  const nextOffsets = colOffsets ? stepNudgeOffsets(currentOffsets, column, direction) : undefined;
  const nextState: InRunEnhancements = {
    ...state,
    nudgesRemaining: state.nudgesRemaining - 1,
  };
  const allMatches = evaluateGrid(nextGrid, fallbackElement);
  const alreadyClaimed =
    claimedPaylineIds ??
    new Set(prevMatches.map((match) => getPaylineClaimKey(match, grid, colOffsets)));
  const newMatches = allMatches.filter(
    (match) => !alreadyClaimed.has(getPaylineClaimKey(match, nextGrid, nextOffsets)),
  );

  return {
    state: nextState,
    grid: nextGrid,
    colOffsets: nextOffsets ?? [0, 0, 0],
    allMatches,
    newMatches,
    incomingSymbol,
    exitedSymbol,
  };
}

function shuffleCopy<T>(items: readonly T[], rng: RngFn): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/** Base selection weight per Core rarity tier (steep pyramid: epics/legendaries stay truly rare). */
export const CORE_RARITY_BASE_WEIGHTS: Readonly<Record<RarityId, number>> = {
  common: 38,
  uncommon: 24,
  rare: 10,
  epic: 2.8,
  legendary: 0.9,
};

function coreRarityWeight(coreId: string, rarityBoost: number): number {
  const rarity = CORES[coreId]?.rarity ?? "common";
  const base = CORE_RARITY_BASE_WEIGHTS[rarity] ?? 24;
  switch (rarity) {
    case "rare":
      return base * (1 + rarityBoost * 0.35);
    case "epic":
      return base * (1 + rarityBoost * 1.0);
    case "legendary":
      return base * (1 + rarityBoost * 1.4);
    case "common":
    case "uncommon":
    default:
      return base;
  }
}

function weightedPickIds(
  pool: readonly string[],
  takeCount: number,
  rng: RngFn,
  rarityBoost: number,
): string[] {
  const remaining = [...pool];
  const picked: string[] = [];
  while (picked.length < takeCount && remaining.length > 0) {
    let totalWeight = 0;
    for (const id of remaining) {
      totalWeight += coreRarityWeight(id, rarityBoost);
    }
    let roll = rng() * totalWeight;
    let pickIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i += 1) {
      roll -= coreRarityWeight(remaining[i], rarityBoost);
      if (roll <= 0) {
        pickIdx = i;
        break;
      }
    }
    const [chosenId] = remaining.splice(pickIdx, 1);
    picked.push(chosenId);
  }
  return picked;
}

/**
 * Deterministically roll `count` Core choices for the 3-choose-1 modal.
 * Unowned Cores are always preferred; if too few remain, owned Cores fill the
 * remaining slots distinct-first (repeats only if `count` exceeds the pool).
 * When `rarityBoost > 0`, rare/epic/legendary Cores gain weighted selection odds.
 */
export function rollCoreChoices(
  ownedCoreIds: readonly string[],
  seed: number,
  count = 3,
  rarityBoost = 0,
  allowedCoreIds?: readonly string[],
  activeElements?: readonly ElementType[],
): string[] {
  const desired = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (desired === 0) {
    return [];
  }
  const allowedSet =
    allowedCoreIds && allowedCoreIds.length > 0 ? new Set(allowedCoreIds) : null;
  const activeElemSet =
    activeElements && activeElements.length > 0 ? new Set(activeElements) : null;
  const allIds = CORE_LIST.filter(
    (core) =>
      (!allowedSet || allowedSet.has(core.id)) &&
      (!activeElemSet || !core.requiredElement || activeElemSet.has(core.requiredElement)),
  ).map((core) => core.id);
  if (allIds.length === 0) {
    return [];
  }

  const owned = new Set(ownedCoreIds);
  const rng = createSeededRng(seed);
  const boost = Number.isFinite(rarityBoost) && rarityBoost > 0 ? rarityBoost : 0;
  const chosen: string[] = [];

  const unownedPool = allIds.filter((id) => !owned.has(id));
  const unowned = weightedPickIds(unownedPool, desired, rng, boost);
  for (const id of unowned) {
    if (chosen.length >= desired) {
      break;
    }
    chosen.push(id);
  }

  if (chosen.length < desired) {
    const remainingPool = allIds.filter((id) => !chosen.includes(id));
    const need = desired - chosen.length;
    const remaining = weightedPickIds(remainingPool, need, rng, boost);
    for (const id of remaining) {
      if (chosen.length >= desired) {
        break;
      }
      chosen.push(id);
    }
  }

  // Extreme fallback: more choices requested than distinct Cores exist.
  let cursor = 0;
  while (chosen.length < desired) {
    chosen.push(allIds[cursor % allIds.length]);
    cursor += 1;
  }

  return chosen;
}

/** True when clearing `waveNumber` should trigger a Core 3-choose-1 offer (legacy helper). */
export function shouldOfferCoreAfterWave(waveNumber: number): boolean {
  return CORE_MILESTONE_WAVES.includes(waveNumber);
}

/** True when `waveNumber` is a Judgment wave (wave 5, 15, or 25). */
export function isJudgmentWave(waveNumber: number): boolean {
  return JUDGMENT_WAVE_NUMBERS.includes(waveNumber) || waveNumber === 15 || waveNumber === 25;
}

/**
 * 累计转动触发的核心里程碑阈值（Slotbound 风格）：
 * 5 / 12 / 22 / 34 / 48 / 64，之后每 +18 转继续触发一次核心三选一。
 */
export function getNextCoreSpinMilestone(coresOfferedCount: number): number {
  const idx = Math.max(0, Math.floor(coresOfferedCount));
  if (idx < CORE_SPIN_MILESTONES.length) {
    return CORE_SPIN_MILESTONES[idx];
  }
  const last = CORE_SPIN_MILESTONES[CORE_SPIN_MILESTONES.length - 1];
  return last + (idx - CORE_SPIN_MILESTONES.length + 1) * CORE_SPIN_POST_STEP;
}

export interface CoreSpinChargeProgress {
  current: number;
  target: number;
  totalSpins: number;
  prevMilestone: number;
  nextMilestone: number;
  ready: boolean;
}

/** 计算当前老虎机「核心充能」进度条数值。 */
export function getCoreSpinProgress(
  totalSpins: number,
  coresOfferedCount: number,
): CoreSpinChargeProgress {
  const safeSpins = Math.max(0, Math.floor(totalSpins));
  const safeOffered = Math.max(0, Math.floor(coresOfferedCount));
  const prevMilestone = safeOffered > 0 ? getNextCoreSpinMilestone(safeOffered - 1) : 0;
  const nextMilestone = getNextCoreSpinMilestone(safeOffered);
  const target = Math.max(1, nextMilestone - prevMilestone);
  const current = Math.max(0, Math.min(target, safeSpins - prevMilestone));
  return {
    current,
    target,
    totalSpins: safeSpins,
    prevMilestone,
    nextMilestone,
    ready: safeSpins >= nextMilestone,
  };
}

/**
 * 后期波次高稀有度动态抬头（让 20/30 波后期更容易胡牌）：
 * - 第 1–10 波保持基础权重不变（传说 0.5% / 史诗 2.2% / 稀有 8.0%）
 * - 第 11 波起每推进 5 波，提升稀有 / 史诗 / 传说权重
 */
export function applyWaveRarityEscalation(
  config: SlotConfig,
  waveNumber: number,
): SlotConfig {
  if (waveNumber <= 10) {
    return config;
  }
  const tier = Math.min(4, Math.floor((waveNumber - 6) / 5));
  if (tier <= 0) {
    return config;
  }
  return {
    ...config,
    rarityWeights: {
      ...config.rarityWeights,
      rare: Number((config.rarityWeights.rare + tier * 1.5).toFixed(2)),
      epic: Number((config.rarityWeights.epic + tier * 0.8).toFixed(2)),
      legendary: Number((config.rarityWeights.legendary + tier * 0.35).toFixed(2)),
    },
  };
}

/** Restore `nudgesRemaining` to the per-wave allowance; returns a new state. */
export function resetWaveNudges(state: InRunEnhancements): InRunEnhancements {
  return {
    ...state,
    nudgesRemaining: Number.isFinite(state.nudgesPerWave)
      ? Math.max(0, Math.floor(state.nudgesPerWave))
      : 0,
  };
}

/** Deterministically roll `count` distinct Fate Stone offers from the config table. */
export function rollFateStoneOffers(seed: number, count = 2): string[] {
  const desired = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (desired === 0) {
    return [];
  }
  const rng = createSeededRng(seed);
  const allIds = FATE_STONE_LIST.map((stone) => stone.id);
  const shuffled = shuffleCopy(allIds, rng);
  return shuffled.slice(0, Math.min(desired, shuffled.length));
}

/** Events fed into `updateFateStoneProgress` by the run/battle loop. */
export type FateStoneEvent =
  | { type: "absorb"; sameElement?: boolean; count?: number }
  | { type: "elements_present"; uniqueElementCount: number }
  | { type: "wave_start" }
  | { type: "wave_cleared"; hpLost?: boolean; count?: number }
  | { type: "evolve"; stage: EvolutionStage }
  | { type: "spin"; count?: number }
  | { type: "nudge"; count?: number };

function normalizedCount(raw: number | undefined): number {
  return isFiniteNumber(raw) ? Math.max(1, Math.floor(raw)) : 1;
}

/** Compute the next quest progress for one Fate Stone, or `null` if unaffected. */
function computeNextProgress(
  current: number,
  def: FateStoneDef,
  event: FateStoneEvent,
): number | null {
  switch (def.questKind) {
    case "absorb_count":
      return event.type === "absorb" ? current + normalizedCount(event.count) : null;
    case "absorb_in_single_wave":
      if (event.type === "absorb") {
        return current + normalizedCount(event.count);
      }
      if (event.type === "wave_start") {
        return 0;
      }
      return null;
    case "same_element_absorb_count":
      if (event.type === "absorb" && event.sameElement === true) {
        return current + normalizedCount(event.count);
      }
      return null;
    case "unique_elements":
      if (event.type === "elements_present") {
        return isFiniteNumber(event.uniqueElementCount)
          ? Math.max(0, Math.floor(event.uniqueElementCount))
          : 0;
      }
      return null;
    case "win_without_hp_loss":
      if (event.type === "wave_cleared" && event.hpLost !== true) {
        return current + normalizedCount(event.count);
      }
      return null;
    case "wave_clear_count":
      if (event.type === "wave_cleared") {
        return current + normalizedCount(event.count);
      }
      return null;
    case "reach_evolution":
      if (event.type === "evolve") {
        const stage = Math.max(0, Math.floor(event.stage));
        return Math.max(current, stage);
      }
      return null;
    case "spin_count":
      return event.type === "spin" ? current + normalizedCount(event.count) : null;
    case "nudge_count":
      return event.type === "nudge" ? current + normalizedCount(event.count) : null;
    default:
      return null;
  }
}

function nudgeRewardValue(kind: FateStoneRewardKind | undefined, value: number | undefined): number {
  if (kind !== "nudge_per_wave" || !isFiniteNumber(value)) {
    return 0;
  }
  return Math.max(0, Math.floor(value));
}

export interface FateStoneProgressUpdate {
  state: InRunEnhancements;
  newlyCompleted: string[];
}

/**
 * Advance all active Fate Stones against an event.
 * - Completed stones are frozen and never re-triggered.
 * - `newlyCompleted` lists stone ids that just reached their target this call.
 * - `nudge_per_wave` rewards are applied immediately to state (`nudgesPerWave`
 *   and the current wave's `nudgesRemaining`); other rewards are surfaced via
 *   `summarizeFateStoneRewards`.
 */
export function updateFateStoneProgress(
  state: InRunEnhancements,
  event: FateStoneEvent,
): FateStoneProgressUpdate {
  if (state.activeFateStones.length === 0) {
    return { state, newlyCompleted: [] };
  }

  let changed = false;
  let nudgesPerWave = state.nudgesPerWave;
  let nudgesRemaining = state.nudgesRemaining;
  const newlyCompleted: string[] = [];

  const nextActive: ActiveFateStoneState[] = state.activeFateStones.map((entry) => {
    const def = FATE_STONES[entry.stoneId];
    if (!def || entry.completed) {
      return { ...entry };
    }

    const rawNext = computeNextProgress(entry.progress, def, event);
    if (rawNext === null) {
      return { ...entry };
    }
    const nextProgress = Math.max(0, rawNext);
    if (nextProgress === entry.progress) {
      return { ...entry };
    }

    changed = true;
    const completed = nextProgress >= def.questTarget;
    if (completed) {
      newlyCompleted.push(def.id);
      const nudgeGain =
        nudgeRewardValue(def.rewardKind, def.rewardValue) +
        nudgeRewardValue(def.bonusRewardKind, def.bonusRewardValue);
      nudgesPerWave += nudgeGain;
      nudgesRemaining += nudgeGain;
    }

    return { stoneId: entry.stoneId, progress: nextProgress, completed };
  });

  if (!changed) {
    return { state, newlyCompleted: [] };
  }

  return {
    state: {
      ...state,
      nudgesPerWave,
      nudgesRemaining,
      activeFateStones: nextActive,
    },
    newlyCompleted,
  };
}

/** Run-wide buffs granted by all completed Fate Stones (excluding applied nudges). */
export interface FateStoneRewardSummary {
  freeSpins: number;
  teamAtkPct: number;
  teamHpPct: number;
  goldFlat: number;
  legendaryWeightDelta: number;
  sameElementBonusPct: number;
  /** Informational: total nudge-per-wave already baked into `state.nudgesPerWave`. */
  nudgesPerWaveFromStones: number;
}

function accumulateReward(
  summary: FateStoneRewardSummary,
  kind: FateStoneRewardKind,
  value: number,
): void {
  if (!isFiniteNumber(value)) {
    return;
  }
  switch (kind) {
    case "free_spin":
      summary.freeSpins += value;
      break;
    case "nudge_per_wave":
      summary.nudgesPerWaveFromStones += value;
      break;
    case "team_atk_pct":
      summary.teamAtkPct += value;
      break;
    case "team_hp_pct":
      summary.teamHpPct += value;
      break;
    case "gold_flat":
      summary.goldFlat += value;
      break;
    case "legendary_weight":
      summary.legendaryWeightDelta += value;
      break;
    case "same_element_pct":
      summary.sameElementBonusPct += value;
      break;
    default:
      break;
  }
}

/** Aggregate rewards from all completed Fate Stones into a single summary. */
export function summarizeFateStoneRewards(state: InRunEnhancements): FateStoneRewardSummary {
  const summary: FateStoneRewardSummary = {
    freeSpins: 0,
    teamAtkPct: 0,
    teamHpPct: 0,
    goldFlat: 0,
    legendaryWeightDelta: 0,
    sameElementBonusPct: 0,
    nudgesPerWaveFromStones: 0,
  };

  for (const entry of state.activeFateStones) {
    if (!entry.completed) {
      continue;
    }
    const def = FATE_STONES[entry.stoneId];
    if (!def) {
      continue;
    }
    accumulateReward(summary, def.rewardKind, def.rewardValue);
    if (def.bonusRewardKind !== undefined) {
      accumulateReward(summary, def.bonusRewardKind, def.bonusRewardValue ?? 0);
    }
  }

  return summary;
}

// ---------------------------------------------------------------------------
// 秘境水晶（Crystal）货币、核心重随与水晶商店纯函数状态
// （独立于 InRunEnhancements，确保既有单测结构断言 100% 不变）
// ---------------------------------------------------------------------------

export interface CrystalShopOffer {
  itemId: CrystalShopItemId;
  purchased: boolean;
}

export interface CrystalRunState {
  crystals: number;
  coreRerollsUsed: number;
  shopOffers: CrystalShopOffer[];
  shopRerollsUsed: number;
  /** 已装备的水晶商店被动宝物（最多 MAX_CRYSTAL_RELICS 个，超出需替换） */
  equippedRelics: CrystalShopItemId[];
  bonusTeamAtkPct: number;
  bonusTeamHpPct: number;
  bonusStartMana: number;
  bonusSharedTraining: number;
  bonusGoldPct: number;
}

export interface CrystalRelicSummary {
  bonusTeamAtkPct: number;
  bonusTeamHpPct: number;
  bonusStartMana: number;
  bonusSharedTraining: number;
  bonusGoldPct: number;
}

/** 确定性汇总所有已装备的水晶商店宝物加成（替换旧宝物时会干净移除旧加成）。 */
export function summarizeCrystalRelics(
  relicIds: readonly CrystalShopItemId[],
): CrystalRelicSummary {
  let bonusTeamAtkPct = 0;
  let bonusTeamHpPct = 0;
  let bonusStartMana = 0;
  let bonusSharedTraining = 0;
  let bonusGoldPct = 0;

  for (const id of relicIds) {
    switch (id) {
      case "power_bracer":
        bonusTeamAtkPct += 12;
        break;
      case "assault_vest":
        bonusTeamHpPct += 15;
        break;
      case "pp_max":
        bonusStartMana += 25;
        break;
      case "lucky_egg":
        bonusSharedTraining = Number((bonusSharedTraining + 0.25).toFixed(4));
        break;
      case "amulet_coin":
        bonusGoldPct += 20;
        break;
      case "quick_claw":
        bonusTeamAtkPct += 8;
        bonusStartMana += 15;
        break;
      default:
        break;
    }
  }

  return {
    bonusTeamAtkPct,
    bonusTeamHpPct,
    bonusStartMana,
    bonusSharedTraining,
    bonusGoldPct,
  };
}

/**
 * 装备或替换转盘核心（上限 `MAX_ACTIVE_CORES`）：
 * - 未满上限时直接追加并生效；
 * - 已满上限且未传 `replaceIndex` 时返回 `{ ok: false, needsReplace: true }`，保持原状态不变；
 * - 已满上限且指定 `replaceIndex` 时替换旧核心并精确重算 `nudgesPerWave` 与 `nudgesRemaining`。
 */
export function equipOrReplaceCore(
  state: InRunEnhancements,
  coreId: string,
  replaceIndex?: number,
  maxCores = MAX_ACTIVE_CORES,
): {
  ok: boolean;
  needsReplace?: boolean;
  replacedCoreId?: string;
  reason?: string;
  state: InRunEnhancements;
} {
  if (state.activeCoreIds.includes(coreId)) {
    return {
      ok: false,
      reason: "已装备同名核心",
      state,
    };
  }
  const effectiveMax = Math.max(1, Math.floor(maxCores));
  const newDef = CORES[coreId];
  if (state.activeCoreIds.length < effectiveMax) {
    const nudgeGain = newDef?.nudgesPerWaveDelta ?? 0;
    return {
      ok: true,
      state: {
        ...state,
        activeCoreIds: [...state.activeCoreIds, coreId],
        pendingCoreChoices: null,
        nudgesPerWave: Math.max(1, state.nudgesPerWave + nudgeGain),
        nudgesRemaining: Math.max(0, state.nudgesRemaining + nudgeGain),
      },
    };
  }

  if (replaceIndex === undefined) {
    return {
      ok: false,
      needsReplace: true,
      reason: `核心槽已满（${state.activeCoreIds.length}/${effectiveMax}），请选择要替换的旧核心`,
      state,
    };
  }
  if (replaceIndex < 0 || replaceIndex >= state.activeCoreIds.length) {
    return {
      ok: false,
      reason: "无效的核心替换槽位",
      state,
    };
  }

  const oldCoreId = state.activeCoreIds[replaceIndex];
  const oldDef = CORES[oldCoreId];
  const nudgeDelta = (newDef?.nudgesPerWaveDelta ?? 0) - (oldDef?.nudgesPerWaveDelta ?? 0);
  const nextCores = state.activeCoreIds.map((id, idx) => (idx === replaceIndex ? coreId : id));

  return {
    ok: true,
    replacedCoreId: oldCoreId,
    state: {
      ...state,
      activeCoreIds: nextCores,
      pendingCoreChoices: null,
      nudgesPerWave: Math.max(1, state.nudgesPerWave + nudgeDelta),
      nudgesRemaining: Math.max(0, state.nudgesRemaining + nudgeDelta),
    },
  };
}

/** 放弃本次核心三选一，保留当前已装备核心。 */
export function skipPendingCoreChoice(state: InRunEnhancements): InRunEnhancements {
  return {
    ...state,
    pendingCoreChoices: null,
  };
}

/** 核心三选一刷新费用：1 → 2 → 3 ... 按当前弹框刷新次数递增。 */
export function getCoreRerollCost(rerollsUsed: number): number {
  return 1 + Math.max(0, Math.floor(rerollsUsed));
}

/**
 * 确定性抽取 `count` 件不重复的水晶商店货架商品：
 * - `hardExcludeIds`（如已装备的被动宝物）：在非极端库存不足时**绝对不会**被刷出；
 * - `excludeIds`（如上一波货架商品）：尽量避开，保证刷新新鲜感。
 */
export function rollCrystalShopOffers(
  seed: number,
  count = 3,
  excludeIds: readonly CrystalShopItemId[] = [],
  hardExcludeIds: readonly CrystalShopItemId[] = [],
): CrystalShopOffer[] {
  const desired = Math.max(0, Math.floor(count));
  if (desired === 0 || CRYSTAL_SHOP_LIST.length === 0) {
    return [];
  }
  const rng = createSeededRng(seed);
  const hardExcluded = new Set(hardExcludeIds);
  const softExcluded = new Set(excludeIds);
  const freshPool = CRYSTAL_SHOP_LIST.filter(
    (item) => !hardExcluded.has(item.id) && !softExcluded.has(item.id),
  ).map((item) => item.id);
  const fallbackPool = CRYSTAL_SHOP_LIST.filter(
    (item) => !hardExcluded.has(item.id) && softExcluded.has(item.id),
  ).map((item) => item.id);
  const extremePool = CRYSTAL_SHOP_LIST.filter((item) => hardExcluded.has(item.id)).map(
    (item) => item.id,
  );

  const picked: CrystalShopItemId[] = [];
  for (const id of shuffleCopy(freshPool, rng)) {
    if (picked.length >= desired) break;
    picked.push(id);
  }
  if (picked.length < desired) {
    for (const id of shuffleCopy(fallbackPool, rng)) {
      if (picked.length >= desired) break;
      if (!picked.includes(id)) {
        picked.push(id);
      }
    }
  }
  if (picked.length < desired) {
    for (const id of shuffleCopy(extremePool, rng)) {
      if (picked.length >= desired) break;
      if (!picked.includes(id)) {
        picked.push(id);
      }
    }
  }
  return picked.map((itemId) => ({ itemId, purchased: false }));
}

export function createCrystalRunState(
  seed: number,
  initialCrystals = INITIAL_CRYSTALS,
): CrystalRunState {
  return {
    crystals: Math.max(0, Math.floor(initialCrystals)),
    coreRerollsUsed: 0,
    shopOffers: rollCrystalShopOffers(seed, 3),
    shopRerollsUsed: 0,
    equippedRelics: [],
    bonusTeamAtkPct: 0,
    bonusTeamHpPct: 0,
    bonusStartMana: 0,
    bonusSharedTraining: 0,
    bonusGoldPct: 0,
  };
}

export function addCrystals(state: CrystalRunState, amount: number): CrystalRunState {
  const delta = Math.floor(amount);
  if (!Number.isFinite(delta) || delta === 0) {
    return state;
  }
  return {
    ...state,
    crystals: Math.max(0, state.crystals + delta),
  };
}

export function refreshCrystalShopForWave(
  state: CrystalRunState,
  seed: number,
): CrystalRunState {
  const prevIds = state.shopOffers.map((o) => o.itemId);
  return {
    ...state,
    shopOffers: rollCrystalShopOffers(seed, 3, prevIds, state.equippedRelics),
    shopRerollsUsed: 0,
  };
}

export function rerollCrystalShop(
  state: CrystalRunState,
  seed: number,
): { ok: boolean; reason?: string; state: CrystalRunState } {
  if (state.crystals < CRYSTAL_SHOP_REROLL_COST) {
    return {
      ok: false,
      reason: `秘境水晶不足（需 ${CRYSTAL_SHOP_REROLL_COST} 颗）`,
      state,
    };
  }
  const prevIds = state.shopOffers.map((o) => o.itemId);
  return {
    ok: true,
    state: {
      ...state,
      crystals: state.crystals - CRYSTAL_SHOP_REROLL_COST,
      shopOffers: rollCrystalShopOffers(seed, 3, prevIds, state.equippedRelics),
      shopRerollsUsed: state.shopRerollsUsed + 1,
    },
  };
}

export function rerollPendingCoreChoices(
  crystalState: CrystalRunState,
  enhancements: InRunEnhancements,
  seed: number,
  rarityBoost = 0,
  allowedCoreIds?: readonly string[],
  activeElements?: readonly ElementType[],
): {
  ok: boolean;
  reason?: string;
  crystalState: CrystalRunState;
  enhancements: InRunEnhancements;
  costPaid: number;
} {
  const current = enhancements.pendingCoreChoices;
  if (!current || current.length === 0) {
    return {
      ok: false,
      reason: "当前没有可刷新的核心选项",
      crystalState,
      enhancements,
      costPaid: 0,
    };
  }
  const cost = getCoreRerollCost(crystalState.coreRerollsUsed);
  if (crystalState.crystals < cost) {
    return {
      ok: false,
      reason: `秘境水晶不足（需 ${cost} 颗）`,
      crystalState,
      enhancements,
      costPaid: 0,
    };
  }

  // 优先同时排除已拥有与当前 3 张，保证尽量刷出全新核心；若剩余不足 3 则退回仅排除已拥有
  const allowedSet =
    allowedCoreIds && allowedCoreIds.length > 0 ? new Set(allowedCoreIds) : null;
  const activeElemSet =
    activeElements && activeElements.length > 0 ? new Set(activeElements) : null;
  const excludeCurrent = [...enhancements.activeCoreIds, ...current];
  const unownedOutsideCurrent = CORE_LIST.filter(
    (c) =>
      (!allowedSet || allowedSet.has(c.id)) &&
      (!activeElemSet || !c.requiredElement || activeElemSet.has(c.requiredElement)) &&
      !excludeCurrent.includes(c.id),
  );
  const nextChoices =
    unownedOutsideCurrent.length >= current.length
      ? rollCoreChoices(excludeCurrent, seed, current.length, rarityBoost, allowedCoreIds, activeElements)
      : rollCoreChoices(enhancements.activeCoreIds, seed + 7919, current.length, rarityBoost, allowedCoreIds, activeElements);

  return {
    ok: true,
    crystalState: {
      ...crystalState,
      crystals: crystalState.crystals - cost,
      coreRerollsUsed: crystalState.coreRerollsUsed + 1,
    },
    enhancements: {
      ...enhancements,
      pendingCoreChoices: nextChoices,
    },
    costPaid: cost,
  };
}

export function purchaseCrystalShopOffer(
  state: CrystalRunState,
  offerIndex: number,
  replaceRelicIndex?: number,
  maxRelics = MAX_CRYSTAL_RELICS,
): {
  ok: boolean;
  needsReplace?: boolean;
  reason?: string;
  itemId?: CrystalShopItemId;
  replacedItemId?: CrystalShopItemId;
  costPaid?: number;
  state: CrystalRunState;
} {
  const offer = state.shopOffers[offerIndex];
  if (!offer) {
    return { ok: false, reason: "商品不存在", state };
  }
  if (offer.purchased) {
    return { ok: false, reason: "该商品已售罄", state };
  }
  const def = CRYSTAL_SHOP_ITEMS[offer.itemId];
  if (!def) {
    return { ok: false, reason: "商品定义缺失", state };
  }
  if (state.crystals < def.cost) {
    return {
      ok: false,
      reason: `秘境水晶不足（需 ${def.cost} 颗）`,
      state,
    };
  }

  let nextRelics = [...state.equippedRelics];
  let replacedItemId: CrystalShopItemId | undefined;
  if (def.category === "passive") {
    if (nextRelics.includes(offer.itemId)) {
      return { ok: false, reason: "已装备同名宝物，不可重复持有", state };
    }
    const effectiveMaxRelics = Math.max(1, Math.floor(maxRelics));
    if (nextRelics.length >= effectiveMaxRelics) {
      if (replaceRelicIndex === undefined) {
        return {
          ok: false,
          needsReplace: true,
          itemId: offer.itemId,
          reason: `宝物槽已满（${nextRelics.length}/${effectiveMaxRelics}），请选择要替换的旧宝物`,
          state,
        };
      }
      if (replaceRelicIndex < 0 || replaceRelicIndex >= nextRelics.length) {
        return { ok: false, reason: "替换槽位无效", state };
      }
      replacedItemId = nextRelics[replaceRelicIndex];
      nextRelics[replaceRelicIndex] = offer.itemId;
    } else {
      nextRelics.push(offer.itemId);
    }
  }

  const nextOffers = state.shopOffers.map((entry, idx) =>
    idx === offerIndex ? { ...entry, purchased: true } : { ...entry },
  );
  const summary = summarizeCrystalRelics(nextRelics);
  const nextState: CrystalRunState = {
    ...state,
    crystals: state.crystals - def.cost,
    shopOffers: nextOffers,
    equippedRelics: nextRelics,
    ...summary,
  };

  return {
    ok: true,
    itemId: offer.itemId,
    replacedItemId,
    costPaid: def.cost,
    state: nextState,
  };
}
