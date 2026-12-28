/**
 * SpinLegion 局外成长系统：星尘结算 / 天赋树加点 / 宝可梦图鉴 / 御三家选择。
 *
 * 纯确定性 TypeScript —— 严禁 DOM、localStorage、Math.random()、Date 等副作用依赖。
 * 所有写操作均返回新对象（不可变），输入存档不被修改。
 */

import type { ElementType, FactionId, SlotConfig, SlotSymbolId } from "../core/types";
import { ACHIEVEMENT_LIST } from "../data/achievements";
import type { AchievementDef } from "../data/achievements";
import { BASE_FACTION_IDS } from "../data/factions";
import { CORE_LIST, DEFAULT_UNLOCKED_CORE_IDS, MAX_ACTIVE_CORES } from "../data/cores";
import { MAX_CRYSTAL_RELICS } from "../data/crystalShop";
import { AWAKENING_ABSORB_LV } from "../data/heldItems";
import { SAME_ELEMENT_ABSORB_BONUS } from "../data/imprints";
import { META_NODE_LIST, META_NODES, UNLOCKABLE_STARTERS } from "../data/metaTree";
import { ALL_SLOT_ELEMENTS, BASE_SLOT_ELEMENTS } from "../data/typeChart";
import { createSeededRng } from "./prng";
import {
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_STAGE_MAP_ID,
  DIFFICULTIES,
  DIFFICULTY_LIST,
  STAGE_MAP_LIST,
  STAGE_MAPS,
} from "../data/stages";
import type { DifficultyId, StageMapId } from "../data/stages";

// ==================== 常量 ====================

export const DEFAULT_STARTER_ID = "charmander";

/** 编队上限基准与上限（局外天赋 4 → 5 → 6，与原版宝可梦满编一致）。 */
export const BASE_COMMAND_LIMIT = 4;
export const MAX_COMMAND_LIMIT = 6;

/** 每波默认免费轻推次数。 */
export const BASE_NUDGES_PER_WAVE = 1;

/** 星尘结算常量（Slotbound 式节点产出：仅审判波 / Boss 波 / 通关 / 新图鉴产出星尘）。 */
export const STARDUST_PER_WAVE = 0;
export const STARDUST_PER_JUDGMENT_WAVE = 12;
export const STARDUST_PER_BOSS_WAVE = 20;
export const STARDUST_PER_ENDLESS_BOSS_WAVE = 15;
export const JUDGMENT_CLEAR_BONUS = 12;
export const VICTORY_BONUS = 15;
export const STARDUST_PER_NEW_POKEDEX_FORM = 2;
export const GOLD_PER_BONUS_STARDUST = 25;
export const MAX_GOLD_BONUS_STARDUST = 0;

/** 图鉴每点亮 6 个独立形态，全队永久 +2% ATK / +2% HP。 */
export const POKEDEX_FORMS_PER_TIER = 6;
export const POKEDEX_TIER_ATK_PCT = 2;
export const POKEDEX_TIER_HP_PCT = 2;

/** 局内战斗倍速显示档位（默认仅 1x，星尘天赋树依次解锁 2x / 4x）。 */
export type BattleSpeedTier = 1 | 2 | 4;

/** 显示倍速 → 实际平滑模拟倍速（4x 由真 4.0× 调优为 2.75×，兼顾效率与动画可读性）。 */
export const EFFECTIVE_BATTLE_SPEED: Readonly<Record<BattleSpeedTier, number>> = {
  1: 1.0,
  2: 1.75,
  4: 2.75,
};

export function getEffectiveBattleSpeed(speed: BattleSpeedTier): number {
  return EFFECTIVE_BATTLE_SPEED[speed] ?? 1.0;
}

export function getNextUnlockedBattleSpeed(
  current: BattleSpeedTier,
  maxUnlocked: BattleSpeedTier,
): BattleSpeedTier {
  if (maxUnlocked <= 1) return 1;
  if (maxUnlocked === 2) return current === 1 ? 2 : 1;
  return current === 1 ? 2 : current === 2 ? 4 : 1;
}

// ==================== 类型契约 ====================

export interface PokedexEntry {
  /** 累计遇见次数（每次召唤 / 进化到该形态 +1）。 */
  seenCount: number;
  /** 该形态达到过的最高 Absorb LV。 */
  maxAbsorbLv: number;
  /** 首次点亮该形态时的波次（未知时省略）。 */
  firstUnlockedAtWave?: number;
}

export interface MetaSaveData {
  version: 1;
  stardust: number;
  totalRuns: number;
  bestWave: number;
  victories: number;
  /** nodeId → 已购等级（未购买省略）。 */
  nodeRanks: Record<string, number>;
  /** assetKey（独立形态）→ 图鉴条目。 */
  pokedex: Record<string, PokedexEntry>;
  selectedStarterId: string;
  /** 可选：当前选中的出征地图（省略时默认 viridian_gym）。 */
  selectedMapId?: StageMapId;
  /** 可选：当前选中的难度（省略时默认 normal）。 */
  selectedDifficulty?: DifficultyId;
  /** 可选：已通关地图难度集合（键为 `${mapId}:${difficultyId}`）。 */
  clearedStages?: Record<string, boolean>;
  /** 可选：已领取的成就 ID 集合。 */
  claimedAchievements?: Record<string, boolean>;
  /** 可选：单局无尽爬塔最高额外推进波数。 */
  bestEndlessExtra?: number;
  /** 可选：单局无尽爬塔到达过的最高波次（含进入当波未通关）。 */
  bestEndlessWave?: number;
  /** 可选：已解锁额外属性后玩家自选的最多 3 个偏好属性（未解锁额外属性时不生效）。 */
  selectedSlotElements?: ElementType[];
}

export interface MetaModifiers {
  /** 编队上阵上限（基准 4，最高 6）。 */
  commandLimit: number;
  /** 道馆生命额外加成（基准 10 → 最高 +4）。 */
  bonusBaseHp: number;
  /** 开局初始宝可币额外加成（基准 30）。 */
  bonusStartGold: number;
  /** 开局初始秘境水晶额外加成（基准 2）。 */
  bonusStartCrystals: number;
  /** 局内可同时装备的转盘核心上限（基准 2，最高 6）。 */
  maxActiveCores: number;
  /** 局内水晶商店装备宝物上限（基准 3，最高 6）。 */
  maxCrystalRelics: number;
  /** 已解锁的局内最高战斗倍速（默认 1，星尘树解锁 2 / 4）。 */
  maxBattleSpeed: BattleSpeedTier;
  /** 同波抽费递增步长修正（基准 5，节俭转动 -1）。 */
  spinCostStepDelta: number;
  /** 波次 / 击杀金币倍率（基准 1.0）。 */
  goldMultiplier: number;
  /** 每波免费轻推 Nudge 次数（基准 1，最高 3）。 */
  nudgesPerWave: number;
  /** 大师球（joker）符号权重加成（基准权重 10）。 */
  jokerWeightBonus: number;
  /** Core 稀有度提升档位（0 = 无提升）。 */
  coreRarityBoost: number;
  /** 觉醒阈值 Absorb LV（基准 30，潜在之力降至 20）。 */
  awakeningLv: number;
  /** 同属性吞噬加成比例（基准 0.15，最高 0.25）。 */
  sameElementBonus: number;
  /** 传说稀有度权重加成（基准权重 3）。 */
  legendaryWeightBonus: number;
  /** 当前已解锁的可选开局 speciesId 列表。 */
  unlockedStarters: string[];
  /** 当前已解锁的阵营列表（5 大基础阵营默认全开 + 星尘树已解锁的进阶阵营）。 */
  unlockedFactions: FactionId[];
  /** 当前已解锁可出现在局内核心池中的 Core ID 列表（默认 24 枚，通过星尘树「核心库」扩至 45 枚）。 */
  unlockedCoreIds: string[];
  /** 当前已解锁的老虎机属性池（默认 5 基础属性，星尘树解锁后最高 11 属性）。 */
  unlockedElements: ElementType[];
  /** 图鉴已点亮的独立形态数量。 */
  pokedexCount: number;
  /** 图鉴全队攻击加成（百分比数值，2 表示 +2%）。 */
  pokedexAtkPct: number;
  /** 图鉴全队生命加成（百分比数值，2 表示 +2%）。 */
  pokedexHpPct: number;
}

export interface RunRewardBreakdown {
  waveReward: number;
  judgmentBonus: number;
  victoryBonus: number;
  judgmentCount?: number;
  bossCount?: number;
  bossReward?: number;
  newPokedexCount: number;
  newPokedexBonus: number;
  goldBonus: number;
  stageMultiplier?: number;
  firstClearBonus?: number;
  total: number;
}

export interface RunCompletionParams {
  wavesCleared: number;
  clearedJudgment: boolean;
  victory: boolean;
  newPokedexFormKeys: readonly string[];
  remainingGold?: number;
  mapId?: StageMapId;
  difficultyId?: DifficultyId;
  isFirstClear?: boolean;
}

export interface SeenFormEntry {
  assetKey: string;
  absorbLv: number;
  waveNumber?: number;
}

// ==================== 内部工具 ====================

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toNonNegativeInt(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.floor(value));
}

// ==================== 默认存档 ====================

export function createDefaultMetaSave(): MetaSaveData {
  return {
    version: 1,
    stardust: 0,
    totalRuns: 0,
    bestWave: 0,
    victories: 0,
    nodeRanks: {},
    pokedex: {},
    selectedStarterId: DEFAULT_STARTER_ID,
  };
}

// ==================== 天赋树读取 ====================

/** 读取某节点当前有效等级（未知节点 / 非法值返回 0，超出 maxRank 自动截断）。 */
export function getMetaNodeRank(save: MetaSaveData, nodeId: string): number {
  const node = META_NODES[nodeId];
  if (!node) {
    return 0;
  }
  const raw = save.nodeRanks ? save.nodeRanks[nodeId] : undefined;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return 0;
  }
  return Math.max(0, Math.min(node.maxRank, Math.floor(raw)));
}

/** 根据当前已购天赋，返回所有可选开局 speciesId（保持 UNLOCKABLE_STARTERS 顺序）。 */
export function getUnlockedStarterIds(save: MetaSaveData): string[] {
  return UNLOCKABLE_STARTERS.filter(
    (starter) => !starter.requiresNodeId || getMetaNodeRank(save, starter.requiresNodeId) > 0,
  ).map((starter) => starter.speciesId);
}

// ==================== 局外加成汇总 ====================

export function computeMetaModifiers(save: MetaSaveData): MetaModifiers {
  let commandLimit = BASE_COMMAND_LIMIT;
  let bonusBaseHp = 0;
  let bonusStartGold = 0;
  let bonusStartCrystals = 0;
  let maxActiveCores = MAX_ACTIVE_CORES;
  let maxCrystalRelics = MAX_CRYSTAL_RELICS;
  let speedUnlockTier = 0;
  let spinCostStepDelta = 0;
  let goldMultiplier = 1;
  let nudgesPerWave = BASE_NUDGES_PER_WAVE;
  let jokerWeightBonus = 0;
  let coreRarityBoost = 0;
  let awakeningLv = AWAKENING_ABSORB_LV;
  let sameElementBonus = SAME_ELEMENT_ABSORB_BONUS;
  let legendaryWeightBonus = 0;
  const unlockedFactions: FactionId[] = [...BASE_FACTION_IDS];
  const unlockedCoreSet = new Set<string>(DEFAULT_UNLOCKED_CORE_IDS);
  const unlockedElementSet = new Set<ElementType>(BASE_SLOT_ELEMENTS);

  for (const node of META_NODE_LIST) {
    const rank = getMetaNodeRank(save, node.id);
    if (rank <= 0) {
      continue;
    }
    const delta = node.effectPerRank * rank;
    switch (node.effectKey) {
      case "commandLimit":
        commandLimit += delta;
        break;
      case "bonusBaseHp":
        bonusBaseHp += delta;
        break;
      case "bonusStartGold":
        bonusStartGold += delta;
        break;
      case "bonusStartCrystals":
        bonusStartCrystals += delta;
        break;
      case "maxActiveCores":
        maxActiveCores += delta;
        break;
      case "maxCrystalRelics":
        maxCrystalRelics += delta;
        break;
      case "maxBattleSpeed":
        speedUnlockTier += delta;
        break;
      case "spinCostStepDelta":
        spinCostStepDelta += delta;
        break;
      case "goldMultiplier":
        goldMultiplier += delta;
        break;
      case "nudgesPerWave":
        nudgesPerWave += delta;
        break;
      case "jokerWeightBonus":
        jokerWeightBonus += delta;
        break;
      case "coreRarityBoost":
        coreRarityBoost += delta;
        break;
      case "awakeningLv":
        awakeningLv += delta;
        break;
      case "sameElementBonus":
        sameElementBonus += delta;
        break;
      case "legendaryWeightBonus":
        legendaryWeightBonus += delta;
        break;
      case "starterUnlock":
        // 解锁类节点：由 getUnlockedStarterIds 统一按节点等级判定。
        break;
      case "unlockFaction":
        if (node.unlockFactionId && !unlockedFactions.includes(node.unlockFactionId)) {
          unlockedFactions.push(node.unlockFactionId);
        }
        break;
      case "unlockCorePack":
        if (node.unlockCoreIds) {
          for (const coreId of node.unlockCoreIds) {
            unlockedCoreSet.add(coreId);
          }
        }
        break;
      case "unlockElement":
        if (node.unlockElementId) {
          unlockedElementSet.add(node.unlockElementId);
        }
        break;
    }
  }
  const unlockedCoreIds = CORE_LIST.filter((c) => unlockedCoreSet.has(c.id)).map((c) => c.id);
  const unlockedElements = ALL_SLOT_ELEMENTS.filter((el) => unlockedElementSet.has(el));

  const unlockedStarters = getUnlockedStarterIds(save);

  const pokedex = save.pokedex ?? {};
  let pokedexCount = 0;
  for (const key of Object.keys(pokedex)) {
    const entry = pokedex[key];
    if (entry && typeof entry.seenCount === "number" && entry.seenCount > 0) {
      pokedexCount += 1;
    }
  }
  const pokedexTier = Math.floor(pokedexCount / POKEDEX_FORMS_PER_TIER);
  const maxBattleSpeed: BattleSpeedTier =
    speedUnlockTier >= 2 ? 4 : speedUnlockTier >= 1 ? 2 : 1;

  return {
    commandLimit: Math.min(MAX_COMMAND_LIMIT, Math.max(BASE_COMMAND_LIMIT, Math.round(commandLimit))),
    bonusBaseHp: roundTo(bonusBaseHp, 4),
    bonusStartGold: roundTo(bonusStartGold, 4),
    bonusStartCrystals: Math.round(bonusStartCrystals),
    maxActiveCores: Math.min(6, Math.max(MAX_ACTIVE_CORES, Math.round(maxActiveCores))),
    maxCrystalRelics: Math.min(6, Math.max(MAX_CRYSTAL_RELICS, Math.round(maxCrystalRelics))),
    maxBattleSpeed,
    spinCostStepDelta: roundTo(spinCostStepDelta, 4),
    goldMultiplier: roundTo(goldMultiplier, 4),
    nudgesPerWave: Math.round(nudgesPerWave),
    jokerWeightBonus: roundTo(jokerWeightBonus, 4),
    coreRarityBoost: roundTo(coreRarityBoost, 4),
    awakeningLv: Math.round(awakeningLv),
    sameElementBonus: roundTo(sameElementBonus, 4),
    legendaryWeightBonus: roundTo(legendaryWeightBonus, 4),
    unlockedStarters,
    unlockedFactions,
    unlockedCoreIds,
    unlockedElements,
    pokedexCount,
    pokedexAtkPct: pokedexTier * POKEDEX_TIER_ATK_PCT,
    pokedexHpPct: pokedexTier * POKEDEX_TIER_HP_PCT,
  };
}

// ==================== 本局属性池（自选 3 + 随机 2，未解锁额外属性时跳过） ====================

export interface RunElementPoolResult {
  activeElements: ElementType[];
  pickedElements: ElementType[];
  randomElements: ElementType[];
  /** false 表示尚未解锁额外属性，直接沿用原 5 大基础属性，不触发自选/随机判定 */
  usedSelection: boolean;
}

export function setSelectedSlotElements(
  save: MetaSaveData,
  elements: readonly ElementType[],
): MetaSaveData {
  const mods = computeMetaModifiers(save);
  const unlockedSet = new Set<ElementType>(mods.unlockedElements);
  const clean: ElementType[] = [];
  for (const el of elements) {
    if (unlockedSet.has(el) && !clean.includes(el)) {
      clean.push(el);
    }
    if (clean.length >= 3) break;
  }
  return {
    ...save,
    selectedSlotElements: clean,
  };
}

/**
 * 解析本局进入老虎机的 5 个活跃属性：
 * - 若未解锁额外属性（unlockedElements.length <= 5）：**严格跳过自选与随机**，直接返回 5 大基础属性；
 * - 若已解锁额外属性：御三家主属性占 1 席 + 玩家偏好补满至 3 席，再确定性随机补齐 2 个其他已解锁属性 → 恒为 5 个活跃属性。
 */
export function resolveRunActiveElements(
  unlockedElements: readonly ElementType[],
  preferredElements: readonly ElementType[] | undefined,
  starterElement: ElementType,
  seed: number,
): RunElementPoolResult {
  const uniqueUnlocked: ElementType[] = [];
  for (const el of unlockedElements) {
    if (!uniqueUnlocked.includes(el)) {
      uniqueUnlocked.push(el);
    }
  }
  if (uniqueUnlocked.length <= 5) {
    const baseFive = [...BASE_SLOT_ELEMENTS] as ElementType[];
    return {
      activeElements: baseFive,
      pickedElements: baseFive.slice(0, 3),
      randomElements: baseFive.slice(3, 5),
      usedSelection: false,
    };
  }

  const unlockedSet = new Set<ElementType>(uniqueUnlocked);
  const picked: ElementType[] = [];
  if (unlockedSet.has(starterElement)) {
    picked.push(starterElement);
  }
  if (preferredElements) {
    for (const el of preferredElements) {
      if (picked.length >= 3) break;
      if (unlockedSet.has(el) && !picked.includes(el)) {
        picked.push(el);
      }
    }
  }
  for (const el of uniqueUnlocked) {
    if (picked.length >= 3) break;
    if (!picked.includes(el)) {
      picked.push(el);
    }
  }

  const remaining = uniqueUnlocked.filter((el) => !picked.includes(el));
  const rng = createSeededRng(seed);
  const pool = [...remaining];
  const randomPicked: ElementType[] = [];
  while (randomPicked.length < 2 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    const [el] = pool.splice(idx, 1);
    randomPicked.push(el);
  }

  return {
    activeElements: [...picked, ...randomPicked],
    pickedElements: picked,
    randomElements: randomPicked,
    usedSelection: true,
  };
}

/** 构造仅启用 5 个活跃属性的老虎机配置（每个活跃属性保持 19.7，未上场属性为 0，蛋权重不变）。 */
export function buildSlotConfigForActiveElements(
  baseConfig: SlotConfig,
  activeElements: readonly ElementType[],
): SlotConfig {
  const activeSet = new Set<ElementType>(activeElements);
  const jokerWeight = Math.max(0, baseConfig.symbolWeights.joker ?? 1.5);
  const perElemWeight =
    activeSet.size > 0
      ? Number(((100 - jokerWeight) / activeSet.size).toFixed(2))
      : 19.7;
  const symbolWeights = {} as Record<SlotSymbolId, number>;
  for (const el of ALL_SLOT_ELEMENTS) {
    symbolWeights[el] = activeSet.has(el) ? perElemWeight : 0;
  }
  symbolWeights.joker = jokerWeight;
  return {
    ...baseConfig,
    symbolWeights,
    rarityWeights: { ...baseConfig.rarityWeights },
  };
}

// ==================== 天赋树升级 ====================

export function canUpgradeMetaNode(
  save: MetaSaveData,
  nodeId: string,
): { ok: boolean; cost: number; reason?: string } {
  const node = META_NODES[nodeId];
  if (!node) {
    return { ok: false, cost: 0, reason: "unknown_node" };
  }
  const cost = node.cost;
  const rank = getMetaNodeRank(save, nodeId);
  if (rank >= node.maxRank) {
    return { ok: false, cost, reason: "max_rank" };
  }
  if (node.requires) {
    for (const requiredId of node.requires) {
      if (getMetaNodeRank(save, requiredId) < 1) {
        return { ok: false, cost, reason: "missing_prerequisite" };
      }
    }
  }
  const stardust = typeof save.stardust === "number" && Number.isFinite(save.stardust) ? save.stardust : 0;
  if (stardust < cost) {
    return { ok: false, cost, reason: "insufficient_stardust" };
  }
  return { ok: true, cost };
}

/**
 * 购买 / 升级一个天赋节点，返回全新存档；不可购买时原样返回（不抛异常、不修改输入）。
 */
export function upgradeMetaNode(save: MetaSaveData, nodeId: string): MetaSaveData {
  const check = canUpgradeMetaNode(save, nodeId);
  if (!check.ok) {
    return save;
  }
  const nextRank = getMetaNodeRank(save, nodeId) + 1;
  return {
    ...save,
    stardust: toNonNegativeInt(save.stardust) - check.cost,
    nodeRanks: {
      ...save.nodeRanks,
      [nodeId]: nextRank,
    },
  };
}

// ==================== 御三家选择 ====================

/**
 * 选择开局御三家 / 初始伙伴；未解锁或未知物种时原样返回存档。
 */
export function selectStarter(save: MetaSaveData, speciesId: string): MetaSaveData {
  if (save.selectedStarterId === speciesId) {
    return save;
  }
  const unlocked = getUnlockedStarterIds(save);
  if (!unlocked.includes(speciesId)) {
    return save;
  }
  return {
    ...save,
    selectedStarterId: speciesId,
  };
}

// ==================== 地图与难度解锁 / 选择 ====================

export function makeStageClearKey(mapId: StageMapId, difficultyId: DifficultyId): string {
  return `${mapId}:${difficultyId}`;
}

export function isStageCleared(
  save: MetaSaveData,
  mapId: StageMapId,
  difficultyId: DifficultyId,
): boolean {
  return save.clearedStages?.[makeStageClearKey(mapId, difficultyId)] === true;
}

export function isMapUnlocked(save: MetaSaveData, mapId: StageMapId): boolean {
  const def = STAGE_MAPS[mapId];
  if (!def) return false;
  if (!def.requiresClearMapId) return true;
  const reqId = def.requiresClearMapId;
  return DIFFICULTY_LIST.some((diff) => isStageCleared(save, reqId, diff.id));
}

export function isDifficultyUnlocked(
  save: MetaSaveData,
  mapId: StageMapId,
  difficultyId: DifficultyId,
): boolean {
  if (!isMapUnlocked(save, mapId)) return false;
  if (difficultyId === "easy" || difficultyId === "normal") return true;
  return isStageCleared(save, mapId, "normal") || isStageCleared(save, mapId, "hard");
}

export function getSelectedMapId(save: MetaSaveData): StageMapId {
  const req = save.selectedMapId;
  if (req && STAGE_MAPS[req] && isMapUnlocked(save, req)) {
    return req;
  }
  return DEFAULT_STAGE_MAP_ID;
}

export function getSelectedDifficulty(save: MetaSaveData): DifficultyId {
  const mapId = getSelectedMapId(save);
  const req = save.selectedDifficulty;
  if (req && DIFFICULTIES[req] && isDifficultyUnlocked(save, mapId, req)) {
    return req;
  }
  return DEFAULT_DIFFICULTY_ID;
}

export function countClearedStages(save: MetaSaveData): number {
  const cleared = save.clearedStages;
  if (!cleared) return 0;
  let count = 0;
  for (const key of Object.keys(cleared)) {
    if (cleared[key] === true) count += 1;
  }
  return count;
}

export function selectStageAndDifficulty(
  save: MetaSaveData,
  mapId: StageMapId,
  difficultyId: DifficultyId,
): MetaSaveData {
  if (!isMapUnlocked(save, mapId)) {
    return save;
  }
  const currentMap = getSelectedMapId(save);
  let nextDiff: DifficultyId = difficultyId;
  if (!isDifficultyUnlocked(save, mapId, difficultyId)) {
    if (mapId === currentMap) {
      return save;
    }
    nextDiff = DEFAULT_DIFFICULTY_ID;
  }
  return {
    ...save,
    selectedMapId: mapId,
    selectedDifficulty: nextDiff,
  };
}

// ==================== 星尘结算 ====================

/** 统计已击破波次中的审判波（W5/15/25）与大 Boss 波（W10/20/30）数量；火箭队 W8/18/28 不计入以保持 6 图公平。 */
export function countMilestoneWaves(wavesCleared: number): {
  judgmentCount: number;
  bossCount: number;
} {
  const safeWaves = toNonNegativeInt(wavesCleared);
  let judgmentCount = 0;
  let bossCount = 0;
  for (let w = 1; w <= safeWaves; w += 1) {
    if (w % 10 === 5) judgmentCount += 1;
    else if (w % 10 === 0) bossCount += 1;
  }
  return { judgmentCount, bossCount };
}

export function calculateRunStardust(params: RunCompletionParams): RunRewardBreakdown {
  const wavesCleared = toNonNegativeInt(params.wavesCleared);
  const { judgmentCount, bossCount } = countMilestoneWaves(wavesCleared);
  const effectiveJudgmentCount = Math.max(judgmentCount, params.clearedJudgment ? 1 : 0);
  const judgmentBonus = effectiveJudgmentCount * STARDUST_PER_JUDGMENT_WAVE;
  const bossReward = bossCount * STARDUST_PER_BOSS_WAVE;
  const waveReward = bossReward;
  const victoryBonus = params.victory ? VICTORY_BONUS : 0;

  const uniqueKeys = new Set<string>();
  for (const key of params.newPokedexFormKeys ?? []) {
    if (typeof key === "string" && key.trim().length > 0) {
      uniqueKeys.add(key);
    }
  }
  const newPokedexCount = uniqueKeys.size;
  const newPokedexBonus = newPokedexCount * STARDUST_PER_NEW_POKEDEX_FORM;
  const goldBonus = 0;

  const hasStageContext = params.mapId !== undefined || params.difficultyId !== undefined;
  if (!hasStageContext) {
    return {
      waveReward,
      judgmentBonus,
      victoryBonus,
      judgmentCount: effectiveJudgmentCount,
      bossCount,
      bossReward,
      newPokedexCount,
      newPokedexBonus,
      goldBonus,
      total: waveReward + judgmentBonus + victoryBonus + newPokedexBonus,
    };
  }

  const mapDef = STAGE_MAPS[params.mapId ?? DEFAULT_STAGE_MAP_ID] ?? STAGE_MAPS[DEFAULT_STAGE_MAP_ID];
  const diffDef = DIFFICULTIES[params.difficultyId ?? DEFAULT_DIFFICULTY_ID] ?? DIFFICULTIES[DEFAULT_DIFFICULTY_ID];
  const stageMultiplier = roundTo(mapDef.stardustMult * diffDef.stardustMult, 3);
  const scaledProgress = Math.round((waveReward + judgmentBonus + victoryBonus) * stageMultiplier);
  const firstClearBonus = params.victory && params.isFirstClear === true ? diffDef.firstClearBonus : 0;

  return {
    waveReward,
    judgmentBonus,
    victoryBonus,
    judgmentCount: effectiveJudgmentCount,
    bossCount,
    bossReward,
    newPokedexCount,
    newPokedexBonus,
    goldBonus,
    stageMultiplier,
    firstClearBonus,
    total: scaledProgress + firstClearBonus + newPokedexBonus,
  };
}

/**
 * 记录一局结束：按进度结算并累加星尘；`newPokedexFormKeys` 仅用于本局新图鉴奖励
 * （图鉴点亮由 `recordSeenForms` 负责），不会反向修改图鉴。
 */
export function recordRunCompletion(
  save: MetaSaveData,
  params: RunCompletionParams,
): { save: MetaSaveData; reward: RunRewardBreakdown } {
  const autoFirstClear =
    params.mapId && params.difficultyId
      ? params.victory && !isStageCleared(save, params.mapId, params.difficultyId)
      : false;
  const effectiveParams: RunCompletionParams =
    params.mapId && params.difficultyId && params.isFirstClear === undefined
      ? { ...params, isFirstClear: autoFirstClear }
      : params;
  const reward = calculateRunStardust(effectiveParams);
  const wavesCleared = toNonNegativeInt(params.wavesCleared);
  const nextSave: MetaSaveData = {
    ...save,
    stardust: toNonNegativeInt(save.stardust) + reward.total,
    totalRuns: toNonNegativeInt(save.totalRuns) + 1,
    bestWave: Math.max(toNonNegativeInt(save.bestWave), wavesCleared),
    victories: toNonNegativeInt(save.victories) + (params.victory ? 1 : 0),
    nodeRanks: { ...save.nodeRanks },
    pokedex: { ...save.pokedex },
  };
  if (save.selectedMapId) {
    nextSave.selectedMapId = save.selectedMapId;
  }
  if (save.selectedDifficulty) {
    nextSave.selectedDifficulty = save.selectedDifficulty;
  }
  if (save.clearedStages) {
    nextSave.clearedStages = { ...save.clearedStages };
  }
  if (save.claimedAchievements) {
    nextSave.claimedAchievements = { ...save.claimedAchievements };
  }
  if (typeof save.bestEndlessExtra === "number" && Number.isFinite(save.bestEndlessExtra)) {
    nextSave.bestEndlessExtra = toNonNegativeInt(save.bestEndlessExtra);
  }
  if (typeof save.bestEndlessWave === "number" && Number.isFinite(save.bestEndlessWave)) {
    nextSave.bestEndlessWave = toNonNegativeInt(save.bestEndlessWave);
  }
  if (params.victory && params.mapId && params.difficultyId) {
    const key = makeStageClearKey(params.mapId, params.difficultyId);
    nextSave.clearedStages = { ...(nextSave.clearedStages ?? {}), [key]: true };
  }
  return { save: nextSave, reward };
}

// ==================== 无尽爬塔追加结算与成就里程碑 ====================

export function recordEndlessExtension(
  save: MetaSaveData,
  params: {
    extraWavesCleared: number;
    totalWavesCleared: number;
    reachedEndlessWave?: number;
    mapId: StageMapId;
    difficultyId: DifficultyId;
  },
): { save: MetaSaveData; bonusStardust: number } {
  const extra = toNonNegativeInt(params.extraWavesCleared);
  const total = toNonNegativeInt(params.totalWavesCleared);
  const reached = toNonNegativeInt(params.reachedEndlessWave ?? 0);
  const prevBestWave = toNonNegativeInt(save.bestEndlessWave ?? 0);
  const nextBestEndlessWave = Math.max(prevBestWave, reached, extra > 0 ? total : 0);

  if (extra <= 0 && nextBestEndlessWave <= prevBestWave) {
    return { save, bonusStardust: 0 };
  }
  const mapDef = STAGE_MAPS[params.mapId] ?? STAGE_MAPS[DEFAULT_STAGE_MAP_ID];
  const diffDef = DIFFICULTIES[params.difficultyId] ?? DIFFICULTIES[DEFAULT_DIFFICULTY_ID];
  // 无尽模式同样仅每 5 波的 Boss 节点产出星尘
  const endlessBossesCleared = Math.floor(extra / 5);
  const bonusStardust =
    endlessBossesCleared > 0
      ? Math.round(
          endlessBossesCleared *
            STARDUST_PER_ENDLESS_BOSS_WAVE *
            mapDef.stardustMult *
            diffDef.stardustMult,
        )
      : 0;

  const nextSave: MetaSaveData = {
    ...save,
    stardust: toNonNegativeInt(save.stardust) + bonusStardust,
    bestWave: Math.max(toNonNegativeInt(save.bestWave), extra > 0 ? total : toNonNegativeInt(save.bestWave)),
    bestEndlessExtra: Math.max(toNonNegativeInt(save.bestEndlessExtra ?? 0), extra),
    nodeRanks: { ...save.nodeRanks },
    pokedex: { ...save.pokedex },
  };
  if (nextBestEndlessWave > 0) nextSave.bestEndlessWave = nextBestEndlessWave;
  if (save.selectedMapId) nextSave.selectedMapId = save.selectedMapId;
  if (save.selectedDifficulty) nextSave.selectedDifficulty = save.selectedDifficulty;
  if (save.clearedStages) nextSave.clearedStages = { ...save.clearedStages };
  if (save.claimedAchievements) nextSave.claimedAchievements = { ...save.claimedAchievements };
  return { save: nextSave, bonusStardust };
}

export function countClaimedAchievements(save: MetaSaveData): number {
  const map = save.claimedAchievements;
  if (!map) return 0;
  let count = 0;
  for (const def of ACHIEVEMENT_LIST) {
    if (map[def.id] === true) count += 1;
  }
  return count;
}

export function claimUnlockedAchievements(save: MetaSaveData): {
  save: MetaSaveData;
  newlyUnlocked: AchievementDef[];
  stardustAwarded: number;
} {
  const claimed = { ...(save.claimedAchievements ?? {}) };
  let pokedexCount = 0;
  for (const key of Object.keys(save.pokedex ?? {})) {
    const entry = save.pokedex[key];
    if (entry && typeof entry.seenCount === "number" && entry.seenCount > 0) {
      pokedexCount += 1;
    }
  }
  const clearedKeys = Object.keys(save.clearedStages ?? {}).filter(
    (k) => save.clearedStages?.[k] === true,
  );
  const hasHardClear = clearedKeys.some((k) => k.endsWith(":hard"));
  const allMapsCleared = STAGE_MAP_LIST.every((m) =>
    DIFFICULTY_LIST.some((d) => isStageCleared(save, m.id, d.id)),
  );
  const bestEndless = toNonNegativeInt(save.bestEndlessExtra ?? 0);

  const newlyUnlocked: AchievementDef[] = [];
  let stardustAwarded = 0;

  for (const def of ACHIEVEMENT_LIST) {
    if (claimed[def.id] === true) continue;
    let met = false;
    switch (def.id) {
      case "first_victory":
        met = toNonNegativeInt(save.victories) >= 1;
        break;
      case "pokedex_15":
        met = pokedexCount >= 15;
        break;
      case "pokedex_30":
        met = pokedexCount >= 30;
        break;
      case "pokedex_45":
        met = pokedexCount >= 45;
        break;
      case "hard_clear":
        met = hasHardClear;
        break;
      case "all_maps_clear":
        met = allMapsCleared;
        break;
      case "endless_5":
        met = bestEndless >= 5;
        break;
      case "endless_15":
        met = bestEndless >= 15;
        break;
    }
    if (met) {
      claimed[def.id] = true;
      newlyUnlocked.push(def);
      stardustAwarded += def.stardustReward;
    }
  }

  if (newlyUnlocked.length === 0) {
    return { save, newlyUnlocked: [], stardustAwarded: 0 };
  }

  const nextSave: MetaSaveData = {
    ...save,
    stardust: toNonNegativeInt(save.stardust) + stardustAwarded,
    claimedAchievements: claimed,
    nodeRanks: { ...save.nodeRanks },
    pokedex: { ...save.pokedex },
  };
  if (save.selectedMapId) nextSave.selectedMapId = save.selectedMapId;
  if (save.selectedDifficulty) nextSave.selectedDifficulty = save.selectedDifficulty;
  if (save.clearedStages) nextSave.clearedStages = { ...save.clearedStages };
  if (typeof save.bestEndlessExtra === "number" && Number.isFinite(save.bestEndlessExtra)) {
    nextSave.bestEndlessExtra = toNonNegativeInt(save.bestEndlessExtra);
  }
  if (typeof save.bestEndlessWave === "number" && Number.isFinite(save.bestEndlessWave)) {
    nextSave.bestEndlessWave = toNonNegativeInt(save.bestEndlessWave);
  }
  return { save: nextSave, newlyUnlocked, stardustAwarded };
}

// ==================== 宝可梦图鉴 ====================

/**
 * 记录本局召唤 / 进化到达的独立形态（assetKey）：
 * - 首次出现：创建条目、记录 `firstUnlockedAtWave`，并记入 `newlyUnlockedKeys`；
 * - 重复出现：`seenCount + 1`，`maxAbsorbLv` 取历史最大值，首见波次保持不变。
 */
export function recordSeenForms(
  save: MetaSaveData,
  entries: readonly SeenFormEntry[],
): { save: MetaSaveData; newlyUnlockedKeys: string[] } {
  const nextPokedex: Record<string, PokedexEntry> = { ...save.pokedex };
  const newlyUnlockedKeys: string[] = [];
  const newlySeenSet = new Set<string>();

  for (const entry of entries ?? []) {
    if (!entry || typeof entry.assetKey !== "string" || entry.assetKey.length === 0) {
      continue;
    }
    const key = entry.assetKey;
    const lv =
      typeof entry.absorbLv === "number" && Number.isFinite(entry.absorbLv)
        ? Math.max(1, Math.floor(entry.absorbLv))
        : 1;
    const wave =
      typeof entry.waveNumber === "number" && Number.isFinite(entry.waveNumber) && entry.waveNumber >= 0
        ? Math.floor(entry.waveNumber)
        : undefined;

    const prev = nextPokedex[key];
    if (!prev) {
      const created: PokedexEntry = {
        seenCount: 1,
        maxAbsorbLv: lv,
      };
      if (wave !== undefined) {
        created.firstUnlockedAtWave = wave;
      }
      nextPokedex[key] = created;
      if (!newlySeenSet.has(key)) {
        newlySeenSet.add(key);
        newlyUnlockedKeys.push(key);
      }
    } else {
      const updated: PokedexEntry = {
        seenCount: toNonNegativeInt(prev.seenCount) + 1,
        maxAbsorbLv: Math.max(toNonNegativeInt(prev.maxAbsorbLv), lv),
      };
      const firstWave = prev.firstUnlockedAtWave ?? wave;
      if (firstWave !== undefined) {
        updated.firstUnlockedAtWave = firstWave;
      }
      nextPokedex[key] = updated;
    }
  }

  return {
    save: {
      ...save,
      pokedex: nextPokedex,
    },
    newlyUnlockedKeys,
  };
}
