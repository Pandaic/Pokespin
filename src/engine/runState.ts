/**
 * SpinLegion (Pokémon × Slotbound) run-level state machine.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

import type {
  ElementType,
  FactionId,
  GamePhase,
  HeldItemId,
  RarityId,
  SlotConfig,
  SpinResult,
  UnitInstance,
  WaveConfig,
} from "../core/types";
import {
  ALL_SLOT_ELEMENTS,
  DEFAULT_SLOT_CONFIG,
  INITIAL_BASE_HP,
  INITIAL_GOLD,
  POKEMON_SPECIES,
  WAVES,
  getSpeciesPoolByElementAndRarity,
} from "../data";
import {
  EGG_INCUBATION_WAVES,
  absorbUnit,
  applyProgressToUnit,
  chooseUnitAscension,
  chooseUnitPromotion,
  createMysteryEggUnit,
  createUnitInstance,
  hatchEggUnit,
  isIncubatingEgg,
  selectHeldItem,
  upgradeRarityOneTier,
} from "./absorption";
import type { AbsorptionResult } from "./absorption";
import { BATTLEFIELD_BOUNDS, createBattleState, stepBattle } from "./battleSim";
import type { BattleEvent, BattleState, CreateBattleOptions } from "./battleSim";
import { createSeededRng } from "./prng";
import { calculateSpinCost, pickWeightedRarity, spinSlotMachine } from "./slotEngine";

export interface RunState {
  phase: GamePhase;
  waveIndex: number;
  gold: number;
  baseHp: number;
  maxBaseHp: number;
  spinsThisWave: number;
  totalSpins: number;
  runSeed: number;
  nextUnitSeq: number;
  roster: UnitInstance[];
  lastSpin: SpinResult | null;
  slotConfig: SlotConfig;
  battle: BattleState | null;
  /** 最近一次波次通关破壳孵化的单位 instanceId 列表 */
  lastHatchedUnitIds?: string[];
  /** 可选：本局自定义地图/难度波次列表（缺省回退基础 WAVES） */
  waves?: readonly WaveConfig[];
  /** 是否处于终局无尽爬塔模式 */
  endlessMode?: boolean;
  /** 进入无尽前的标准总波数（用于统计额外推进的无尽波数） */
  baseWaveCount?: number;
}

export interface CreateNewRunOptions {
  starterSpeciesId?: string | null;
  slotConfig?: SlotConfig;
  initialGold?: number;
  initialBaseHp?: number;
  initialAbsorbLv?: number;
  unlockedFactions?: readonly FactionId[];
  waves?: readonly WaveConfig[];
}

export interface RunSpinOptions {
  effectiveSlotConfig?: SlotConfig;
  initialAbsorbLv?: number;
  freeSpin?: boolean;
  unlockedFactions?: readonly FactionId[];
  maxSpinInflation?: number;
  eggDoubleSummon?: boolean;
  eggIncubationWaves?: number;
  eggHatchBonusLv?: number;
  eggHatchExtraStatPct?: number;
  eggUpgradeRarity?: boolean;
  allInDoubleSummonChance?: number;
}

export interface SummonOptions {
  effectiveSlotConfig?: SlotConfig;
  initialAbsorbLv?: number;
  seedSalt?: number;
  unlockedFactions?: readonly FactionId[];
  /** 三联宝可梦蛋大奖数量（每条 usedJokerCount === 3 的连线产 1 颗神秘蛋） */
  eggCount?: number;
  /** 可选：由百搭蛋参与连线对应的 elements 下标集合（用于黄金蛋壳升档） */
  jokerElementIndices?: ReadonlySet<number>;
  /** 可选：黄金蛋壳（带蛋连线稀有度 +1 档） */
  eggUpgradeRarity?: boolean;
  /** 可选：精准微调仪（轻推凑出的连线稀有度 +1 档） */
  nudgeUpgradeRarity?: boolean;
  /** 可选：神秘蛋孵化波数（默认 EGG_INCUBATION_WAVES = 2） */
  eggIncubationWaves?: number;
  /** 可选：神秘蛋破壳额外等级 */
  eggHatchBonusLv?: number;
  /** 可选：神秘蛋破壳额外攻血% */
  eggHatchExtraStatPct?: number;
}

export interface RunAbsorbOptions {
  replaceSlotIndex?: number;
  sameElementBonusOverride?: number;
  awakeningLvOverride?: number;
  unlockedFactions?: readonly FactionId[];
  sharedTrainingBonus?: number;
  absorbGainBonusPct?: number;
  absorbExtraImprintChance?: number;
}

export interface RunSpinOutcome {
  run: RunState;
  spinResult: SpinResult;
  summoned: UnitInstance[];
}

export interface RunAbsorbOutcome {
  run: RunState;
  details: AbsorptionResult;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function deriveSubSeed(baseSeed: number, salt: number): number {
  let h = (baseSeed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return h;
}

/**
 * Staggered formation slot inside the allied prep zone so units never overlap.
 * When `existingUnits` is supplied, finds the nearest collision-free candidate slot.
 */
export function getFormationSlot(
  element: ElementType,
  index: number,
  existingUnits?: readonly Pick<UnitInstance, "x" | "y" | "alive">[],
): { x: number; y: number } {
  const safeIndex = Math.max(0, Math.floor(index));
  const rowCount = 3;
  const row = safeIndex % rowCount;
  const col = Math.floor(safeIndex / rowCount);

  const ySpan = BATTLEFIELD_BOUNDS.prepMaxY - BATTLEFIELD_BOUNDS.prepMinY;
  const stepY = ySpan / Math.max(1, rowCount - 1);
  const staggerOffset = col % 2 === 1 ? 8 : 0;
  const preferredY = clamp(
    BATTLEFIELD_BOUNDS.prepMinY + row * stepY + staggerOffset,
    BATTLEFIELD_BOUNDS.prepMinY,
    BATTLEFIELD_BOUNDS.prepMaxY,
  );

  let baseX: number;
  switch (element) {
    case "water":
      baseX = 486;
      break;
    case "grass":
      baseX = 428;
      break;
    case "steel":
      baseX = 460;
      break;
    case "fighting":
      baseX = 410;
      break;
    case "normal":
      baseX = 376;
      break;
    case "fire":
      baseX = 342;
      break;
    case "dragon":
      baseX = 312;
      break;
    case "electric":
      baseX = 282;
      break;
    case "dark":
      baseX = 256;
      break;
    case "ice":
      baseX = 240;
      break;
    case "psychic":
      baseX = 224;
      break;
  }

  const preferredX = clamp(
    baseX - (col % 3) * 48,
    BATTLEFIELD_BOUNDS.prepMinX,
    BATTLEFIELD_BOUNDS.prepMaxX,
  );

  const aliveUnits = existingUnits ? existingUnits.filter((u) => u.alive) : [];
  if (aliveUnits.length === 0) {
    return { x: preferredX, y: preferredY };
  }

  const candidates: Array<{ x: number; y: number; distToPref: number }> = [];
  const laneYs = [
    BATTLEFIELD_BOUNDS.prepMinY + 6,
    Math.round((BATTLEFIELD_BOUNDS.prepMinY + BATTLEFIELD_BOUNDS.prepMaxY) / 2),
    BATTLEFIELD_BOUNDS.prepMaxY - 2,
  ];
  for (let cx = BATTLEFIELD_BOUNDS.prepMinX + 12; cx <= BATTLEFIELD_BOUNDS.prepMaxX - 12; cx += 34) {
    for (const cy of laneYs) {
      candidates.push({
        x: cx,
        y: cy,
        distToPref: Math.hypot(cx - preferredX, (cy - preferredY) * 1.15),
      });
    }
  }
  candidates.sort((a, b) => a.distToPref - b.distToPref);

  // 2D 椭圆包围盒防叠放：同列 30px 行距远小于立绘高度，强制横向铺开
  for (const c of candidates) {
    const clear = aliveUnits.every(
      (u) => Math.hypot((c.x - u.x) / 68, (c.y - u.y) / 48) >= 1.0,
    );
    if (clear) {
      return { x: c.x, y: c.y };
    }
  }

  let best = candidates[0] ?? { x: preferredX, y: preferredY };
  let bestMinDist = -1;
  for (const c of candidates) {
    let minDist = Infinity;
    for (const u of aliveUnits) {
      const d = Math.hypot((c.x - u.x) / 68, (c.y - u.y) / 48);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      best = c;
    }
  }
  return { x: best.x, y: best.y };
}

export function createNewRun(
  seed: number,
  options: CreateNewRunOptions = {},
): RunState {
  const starterId = options.starterSpeciesId === undefined ? "charmander" : options.starterSpeciesId;
  const slotConfig: SlotConfig = options.slotConfig
    ? {
        baseSpinCost: options.slotConfig.baseSpinCost,
        spinCostStep: options.slotConfig.spinCostStep,
        symbolWeights: { ...options.slotConfig.symbolWeights },
        rarityWeights: { ...options.slotConfig.rarityWeights },
      }
    : {
        baseSpinCost: DEFAULT_SLOT_CONFIG.baseSpinCost,
        spinCostStep: DEFAULT_SLOT_CONFIG.spinCostStep,
        symbolWeights: { ...DEFAULT_SLOT_CONFIG.symbolWeights },
        rarityWeights: { ...DEFAULT_SLOT_CONFIG.rarityWeights },
      };

  const roster: UnitInstance[] = [];
  let nextUnitSeq = 1;

  if (starterId !== null) {
    const species = POKEMON_SPECIES[starterId];
    if (!species) {
      throw new Error(`createNewRun: unknown starter species "${starterId}".`);
    }
    const pos = getFormationSlot(species.element, 0);
    const startLv = Math.max(1, Math.floor(options.initialAbsorbLv ?? 1));
    roster.push(
      createUnitInstance(
        species.id,
        `unit_${nextUnitSeq}`,
        pos.x,
        pos.y,
        startLv,
        options.unlockedFactions,
      ),
    );
    nextUnitSeq += 1;
  }

  const startGold = Math.max(0, Math.round(options.initialGold ?? INITIAL_GOLD));
  const startBaseHp = Math.max(1, Math.round(options.initialBaseHp ?? INITIAL_BASE_HP));

  const run: RunState = {
    phase: "prep",
    waveIndex: 0,
    gold: startGold,
    baseHp: startBaseHp,
    maxBaseHp: startBaseHp,
    spinsThisWave: 0,
    totalSpins: 0,
    runSeed: seed >>> 0,
    nextUnitSeq,
    roster,
    lastSpin: null,
    slotConfig,
    battle: null,
  };
  if (options.waves && options.waves.length > 0) {
    run.waves = options.waves;
  }
  return run;
}

export function getCurrentWave(run: RunState): WaveConfig {
  const waveList = run.waves && run.waves.length > 0 ? run.waves : WAVES;
  const index = clamp(run.waveIndex, 0, Math.max(0, waveList.length - 1));
  return waveList[index];
}

/** 每过 1 波，首抽费用递增 +2 宝可币，并按难度封顶防止 20/30 波无限通胀。 */
export const WAVE_SPIN_COST_INFLATION = 2;
export const DEFAULT_MAX_SPIN_INFLATION = 16;

export function getWaveSpinInflation(
  waveIndex: number,
  maxInflation = DEFAULT_MAX_SPIN_INFLATION,
): number {
  const raw = Math.max(0, Math.floor(waveIndex)) * WAVE_SPIN_COST_INFLATION;
  return Math.min(Math.max(0, maxInflation), raw);
}

export function getNextSpinCost(run: RunState): number {
  return calculateSpinCost(
    run.slotConfig.baseSpinCost + getWaveSpinInflation(run.waveIndex),
    run.slotConfig.spinCostStep,
    run.spinsThisWave,
  );
}

/**
 * Pick the element of the highest Absorb LV unit on roster (fallback "fire").
 */
export function getPreferredFallbackElement(roster: readonly UnitInstance[]): ElementType {
  if (roster.length === 0) {
    return "fire";
  }
  let best = roster[0];
  for (let i = 1; i < roster.length; i += 1) {
    if (roster[i].absorbLv > best.absorbLv) {
      best = roster[i];
    }
  }
  return best.element;
}

/**
 * Deterministically summon a list of elements onto the roster (shared by slot spin & column nudge).
 */
export function summonElementsToRoster(
  run: RunState,
  elements: readonly ElementType[],
  options: SummonOptions = {},
): { run: RunState; summoned: UnitInstance[] } {
  const eggCount = Math.max(0, Math.floor(options.eggCount ?? 0));
  if (elements.length === 0 && eggCount === 0) {
    return { run, summoned: [] };
  }
  const activeConfig = options.effectiveSlotConfig ?? run.slotConfig;
  const waveCatchupLv = Math.floor(run.waveIndex / 3);
  const initialLv = Math.max(1, Math.floor(options.initialAbsorbLv ?? 1) + waveCatchupLv);
  const seed = deriveSubSeed(run.runSeed, (options.seedSalt ?? 777) + run.nextUnitSeq * 31);
  const summonRng = createSeededRng(seed);

  const nextRoster: UnitInstance[] = run.roster.map((u) => ({
    ...u,
    imprints: u.imprints.map((i) => ({ ...i })),
    pendingHeldItemChoices: u.pendingHeldItemChoices ? [...u.pendingHeldItemChoices] : null,
  }));
  const summoned: UnitInstance[] = [];
  let nextUnitSeq = run.nextUnitSeq;

  for (let i = 0; i < elements.length; i += 1) {
    const element = elements[i];
    const baseRarity = pickWeightedRarity(activeConfig.rarityWeights, summonRng);
    const shouldUpgrade =
      options.nudgeUpgradeRarity === true ||
      (options.eggUpgradeRarity === true && options.jokerElementIndices?.has(i) === true);
    const rarity = shouldUpgrade ? upgradeRarityOneTier(baseRarity) : baseRarity;
    const pool = getSpeciesPoolByElementAndRarity(element, rarity);
    const picked = pool[Math.floor(summonRng() * pool.length)];
    const elemCount = nextRoster.filter((u) => u.element === element).length;
    const pos = getFormationSlot(element, elemCount, nextRoster);
    const unit = createUnitInstance(
      picked.id,
      `unit_${nextUnitSeq}`,
      pos.x,
      pos.y,
      initialLv,
      options.unlockedFactions,
    );
    nextUnitSeq += 1;
    nextRoster.push(unit);
    summoned.push(unit);
  }

  // 三联宝可梦蛋奖励：占 1 编队位，默认孵 2 波（极速孵蛋器可减至 1 波，终局波压哨秒孵）
  const waveList = run.waves && run.waves.length > 0 ? run.waves : WAVES;
  const baseIncubation = Math.max(1, Math.floor(options.eggIncubationWaves ?? EGG_INCUBATION_WAVES));
  const wavesRemaining = Math.min(
    baseIncubation,
    Math.max(0, waveList.length - 1 - run.waveIndex),
  );
  const activeElements = ALL_SLOT_ELEMENTS.filter(
    (el) => (activeConfig.symbolWeights[el] ?? 0) > 0,
  );
  for (let i = 0; i < eggCount; i += 1) {
    const pos = getFormationSlot("psychic", nextRoster.length, nextRoster);
    const eggSeed = deriveSubSeed(run.runSeed, 88000 + nextUnitSeq * 53 + i * 17);
    const eggUnit = createMysteryEggUnit(
      `unit_${nextUnitSeq}`,
      pos.x,
      pos.y,
      wavesRemaining,
      eggSeed,
      options.unlockedFactions,
      {
        bonusLv: options.eggHatchBonusLv,
        extraStatPct: options.eggHatchExtraStatPct,
        activeElements,
      },
    );
    nextUnitSeq += 1;
    nextRoster.push(eggUnit);
    summoned.push(eggUnit);
  }

  return {
    run: {
      ...run,
      nextUnitSeq,
      roster: nextRoster,
    },
    summoned,
  };
}

export function performRunSpin(
  run: RunState,
  options: RunSpinOptions = {},
): RunSpinOutcome {
  if (run.phase !== "prep") {
    throw new Error(`performRunSpin: can only spin during "prep" phase (got "${run.phase}").`);
  }

  const activeConfig = options.effectiveSlotConfig ?? run.slotConfig;
  const waveAdjustedConfig: SlotConfig = {
    ...activeConfig,
    baseSpinCost:
      activeConfig.baseSpinCost +
      getWaveSpinInflation(run.waveIndex, options.maxSpinInflation),
  };
  const cost = options.freeSpin
    ? 0
    : calculateSpinCost(
        waveAdjustedConfig.baseSpinCost,
        waveAdjustedConfig.spinCostStep,
        run.spinsThisWave,
      );
  if (run.gold < cost) {
    throw new Error(`performRunSpin: insufficient gold (need ${cost}, have ${run.gold}).`);
  }

  const fallbackElement = getPreferredFallbackElement(run.roster);
  const spinSeed = deriveSubSeed(run.runSeed, run.totalSpins + 1);
  const rawSpinResult = spinSlotMachine(
    waveAdjustedConfig,
    run.spinsThisWave,
    spinSeed,
    fallbackElement,
  );
  const spinResult: SpinResult = options.freeSpin
    ? {
        ...rawSpinResult,
        spinCostPaid: 0,
        nextSpinCost: calculateSpinCost(
          waveAdjustedConfig.baseSpinCost,
          waveAdjustedConfig.spinCostStep,
          run.spinsThisWave,
        ),
      }
    : rawSpinResult;

  const baseNextRun: RunState = {
    ...run,
    gold: run.gold - spinResult.spinCostPaid,
    spinsThisWave: options.freeSpin ? run.spinsThisWave : run.spinsThisWave + 1,
    totalSpins: run.totalSpins + 1,
    lastSpin: spinResult,
  };

  const normalElements: ElementType[] = [];
  const jokerElementIndices = new Set<number>();
  const extraRng =
    (options.allInDoubleSummonChance ?? 0) > 0
      ? createSeededRng(deriveSubSeed(spinSeed, 77))
      : null;
  let eggCount = 0;
  for (const match of spinResult.matches) {
    if (match.usedJokerCount === 3) {
      const baseEggs = options.eggDoubleSummon ? 2 : 1;
      const bonusEgg = extraRng && extraRng() < (options.allInDoubleSummonChance ?? 0) ? 1 : 0;
      eggCount += baseEggs + bonusEgg;
    } else {
      const baseCopies = match.usedJokerCount > 0 && options.eggDoubleSummon ? 2 : 1;
      const bonusCopy = extraRng && extraRng() < (options.allInDoubleSummonChance ?? 0) ? 1 : 0;
      const copies = baseCopies + bonusCopy;
      for (let c = 0; c < copies; c += 1) {
        if (match.usedJokerCount > 0) {
          jokerElementIndices.add(normalElements.length);
        }
        normalElements.push(match.resolvedElement);
      }
    }
  }

  const { run: finalRun, summoned } = summonElementsToRoster(
    baseNextRun,
    normalElements,
    {
      effectiveSlotConfig: activeConfig,
      initialAbsorbLv: options.initialAbsorbLv,
      seedSalt: 777 + run.totalSpins * 13,
      unlockedFactions: options.unlockedFactions,
      eggCount,
      jokerElementIndices,
      eggUpgradeRarity: options.eggUpgradeRarity,
      eggIncubationWaves: options.eggIncubationWaves,
      eggHatchBonusLv: options.eggHatchBonusLv,
      eggHatchExtraStatPct: options.eggHatchExtraStatPct,
    },
  );

  return {
    run: finalRun,
    spinResult,
    summoned,
  };
}

export function performRunAbsorb(
  run: RunState,
  feederId: string,
  targetId: string,
  replaceOrOptions?: number | RunAbsorbOptions,
): RunAbsorbOutcome {
  if (run.phase !== "prep") {
    throw new Error(`performRunAbsorb: can only absorb during "prep" phase (got "${run.phase}").`);
  }

  const opts: RunAbsorbOptions =
    typeof replaceOrOptions === "number"
      ? { replaceSlotIndex: replaceOrOptions }
      : replaceOrOptions ?? {};

  const seed = deriveSubSeed(run.runSeed, 5000 + run.totalSpins + run.roster.length);
  const details = absorbUnit(run.roster, feederId, targetId, {
    seed,
    replaceSlotIndex: opts.replaceSlotIndex,
    sameElementBonusOverride: opts.sameElementBonusOverride,
    awakeningLvOverride: opts.awakeningLvOverride,
    unlockedFactions: opts.unlockedFactions,
    sharedTrainingBonus: opts.sharedTrainingBonus,
    absorbGainBonusPct: opts.absorbGainBonusPct,
    absorbExtraImprintChance: opts.absorbExtraImprintChance,
  });

  return {
    run: {
      ...run,
      roster: details.roster,
    },
    details,
  };
}

export function chooseRunHeldItem(
  run: RunState,
  unitId: string,
  itemId: HeldItemId,
): RunState {
  if (run.phase !== "prep") {
    throw new Error(`chooseRunHeldItem: can only choose held item during "prep" phase (got "${run.phase}").`);
  }
  return {
    ...run,
    roster: selectHeldItem(run.roster, unitId, itemId),
  };
}

export function chooseRunPromotion(
  run: RunState,
  unitId: string,
  branchId: string,
  unlockedFactions?: readonly FactionId[],
): RunState {
  if (run.phase !== "prep") {
    throw new Error(`chooseRunPromotion: can only promote during "prep" phase (got "${run.phase}").`);
  }
  return {
    ...run,
    roster: chooseUnitPromotion(run.roster, unitId, branchId, unlockedFactions),
  };
}

export function chooseRunAscension(
  run: RunState,
  unitId: string,
  skillId: string,
): RunState {
  if (run.phase !== "prep") {
    throw new Error(`chooseRunAscension: can only ascend during "prep" phase (got "${run.phase}").`);
  }
  return {
    ...run,
    roster: chooseUnitAscension(run.roster, unitId, skillId),
  };
}

/**
 * Release / sell refund values by rarity (Scheme A anti-softlock + economy valve).
 */
export const RELEASE_GOLD_BY_RARITY: Readonly<Record<RarityId, number>> = {
  common: 4,
  uncommon: 6,
  rare: 10,
  epic: 16,
  legendary: 26,
};

export function getUnitReleaseGold(
  unit: Pick<UnitInstance, "rarity" | "absorbLv">,
): number {
  return RELEASE_GOLD_BY_RARITY[unit.rarity] + Math.floor(Math.max(0, unit.absorbLv - 1) * 0.5);
}

export function canReleaseUnit(
  roster: readonly UnitInstance[],
  unitId: string,
  lockedUnitIds: readonly string[],
): { ok: boolean; reason?: string } {
  const unit = roster.find((u) => u.instanceId === unitId);
  if (!unit || !unit.alive) {
    return { ok: false, reason: "找不到可放生的宝可梦。" };
  }
  if (lockedUnitIds.includes(unitId)) {
    return { ok: false, reason: "已锁定的宝可梦不能放生，请先解锁。" };
  }
  if (isIncubatingEgg(unit)) {
    return { ok: false, reason: "孵化中的神秘蛋不能放生。" };
  }
  const combatCount = roster.filter((u) => u.alive && !isIncubatingEgg(u)).length;
  if (combatCount <= 1) {
    return { ok: false, reason: "至少需要保留 1 只可参战宝可梦。" };
  }
  return { ok: true };
}

export function releaseUnitFromRoster(
  run: RunState,
  unitId: string,
  lockedUnitIds: readonly string[],
  options?: {
    releaseGoldMultiplier?: number;
    releaseGoldFlatBonus?: number;
    releaseTopCarryProgress?: number;
    awakeningLvOverride?: number;
  },
): { run: RunState; released: UnitInstance; goldGained: number; boostedUnitId?: string | null } {
  const check = canReleaseUnit(run.roster, unitId, lockedUnitIds);
  if (!check.ok) {
    throw new Error(`releaseUnitFromRoster: ${check.reason ?? "cannot release unit"}`);
  }
  const released = run.roster.find((u) => u.instanceId === unitId)!;
  const goldMult = Math.max(1, options?.releaseGoldMultiplier ?? 1);
  const flatBonus = Math.max(0, Math.round(options?.releaseGoldFlatBonus ?? 0));
  const goldGained = Math.round(getUnitReleaseGold(released) * goldMult) + flatBonus;
  let nextRoster = run.roster.filter((u) => u.instanceId !== unitId);
  let boostedUnitId: string | null = null;

  const carryProgress = options?.releaseTopCarryProgress ?? 0;
  if (carryProgress > 0) {
    const candidates = nextRoster
      .map((u, idx) => ({ u, idx }))
      .filter(({ u }) => u.alive && !isIncubatingEgg(u));
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        if (b.u.absorbLv !== a.u.absorbLv) return b.u.absorbLv - a.u.absorbLv;
        if (b.u.absorbProgress !== a.u.absorbProgress) return b.u.absorbProgress - a.u.absorbProgress;
        return a.idx - b.idx;
      });
      const topIdx = candidates[0].idx;
      boostedUnitId = candidates[0].u.instanceId;
      const boostSeed = deriveSubSeed(run.runSeed, 62000 + run.nextUnitSeq + nextRoster.length);
      nextRoster = nextRoster.map((u, idx) =>
        idx === topIdx
          ? applyProgressToUnit(u, carryProgress, {
              seed: boostSeed,
              awakeningLvOverride: options?.awakeningLvOverride,
            })
          : u,
      );
    }
  }

  return {
    run: {
      ...run,
      gold: run.gold + goldGained,
      roster: nextRoster,
    },
    released: { ...released },
    goldGained,
    boostedUnitId,
  };
}

export function repositionRosterUnit(
  run: RunState,
  instanceId: string,
  x: number,
  y: number,
): RunState {
  const clampedX = clamp(x, BATTLEFIELD_BOUNDS.prepMinX, BATTLEFIELD_BOUNDS.prepMaxX);
  const clampedY = clamp(y, BATTLEFIELD_BOUNDS.prepMinY, BATTLEFIELD_BOUNDS.prepMaxY);

  let found = false;
  const nextRoster = run.roster.map((unit) => {
    if (unit.instanceId !== instanceId) {
      return { ...unit };
    }
    found = true;
    return { ...unit, x: clampedX, y: clampedY };
  });

  if (!found) {
    throw new Error(`repositionRosterUnit: unit "${instanceId}" not found.`);
  }

  return {
    ...run,
    roster: nextRoster,
  };
}

export function startWaveBattle(
  run: RunState,
  battleOptions: CreateBattleOptions = {},
): RunState {
  if (run.phase !== "prep") {
    throw new Error(`startWaveBattle: can only start battle from "prep" phase (got "${run.phase}").`);
  }

  const wave = getCurrentWave(run);
  const waveSeed = deriveSubSeed(run.runSeed, 10000 + run.waveIndex);
  const battle = createBattleState(
    run.roster,
    wave,
    run.baseHp,
    run.maxBaseHp,
    waveSeed,
    battleOptions,
  );

  return {
    ...run,
    phase: "battle",
    battle,
  };
}

/**
 * 内部辅助：波次通关后执行神秘蛋孵化倒计时与最低级非蛋队友 +1.0 补课。
 */
function advanceRosterBetweenWaves(
  run: RunState,
  unlockedFactions: readonly FactionId[] | undefined,
  options: { eggHatchBonusLv?: number; eggHatchExtraStatPct?: number } = {},
): { roster: UnitInstance[]; hatchedIds: string[] } {
  const hatchedIds: string[] = [];
  let nextRoster = run.roster.map((unit, idx) => {
    const rem = unit.eggWavesRemaining ?? 0;
    if (rem <= 0) return unit;
    const nextRem = rem - 1;
    if (nextRem <= 0) {
      const hatchSeed = deriveSubSeed(run.runSeed, 44000 + run.waveIndex * 97 + idx * 31);
      hatchedIds.push(unit.instanceId);
      return hatchEggUnit(unit, hatchSeed, unlockedFactions, {
        bonusLv: options.eggHatchBonusLv,
        extraStatPct: options.eggHatchExtraStatPct,
      });
    }
    return { ...unit, eggWavesRemaining: nextRem };
  });

  const combatIndices = nextRoster
    .map((u, idx) => ({ u, idx }))
    .filter(({ u }) => u.alive && !isIncubatingEgg(u));
  if (combatIndices.length >= 2) {
    combatIndices.sort((a, b) => {
      if (a.u.absorbLv !== b.u.absorbLv) return a.u.absorbLv - b.u.absorbLv;
      if (a.u.absorbProgress !== b.u.absorbProgress) return a.u.absorbProgress - b.u.absorbProgress;
      return a.idx - b.idx;
    });
    const lowestIdx = combatIndices[0].idx;
    const trainSeed = deriveSubSeed(run.runSeed, 55000 + run.waveIndex * 61);
    nextRoster = nextRoster.map((u, idx) =>
      idx === lowestIdx ? applyProgressToUnit(u, 1.0, { seed: trainSeed }) : u,
    );
  }
  return { roster: nextRoster, hatchedIds };
}

/**
 * 纯函数：标准波次通关（`phase === "victory"`）后进入终局无尽爬塔模式，追加下一波并回到整备阶段。
 */
export function enterEndlessMode(
  run: RunState,
  nextWave: WaveConfig,
  options: {
    unlockedFactions?: readonly FactionId[];
    eggHatchBonusLv?: number;
    eggHatchExtraStatPct?: number;
  } = {},
): RunState {
  if (run.phase !== "victory") {
    throw new Error(`enterEndlessMode: can only enter endless mode from "victory" phase (got "${run.phase}").`);
  }
  const waveList = run.waves && run.waves.length > 0 ? run.waves : WAVES;
  const { roster: nextRoster, hatchedIds } = advanceRosterBetweenWaves(
    run,
    options.unlockedFactions ?? run.battle?.unlockedFactions,
    options,
  );
  const nextWaves = [...waveList, nextWave];
  return {
    ...run,
    phase: "prep",
    waves: nextWaves,
    waveIndex: nextWaves.length - 1,
    endlessMode: true,
    baseWaveCount: run.baseWaveCount ?? waveList.length,
    spinsThisWave: 0,
    lastSpin: null,
    roster: nextRoster,
    battle: null,
    lastHatchedUnitIds: hatchedIds,
  };
}

export function tickRunBattle(
  run: RunState,
  dt: number,
  options: {
    eggHatchBonusLv?: number;
    eggHatchExtraStatPct?: number;
    endlessWaveBuilder?: (nextWaveNumber: number) => WaveConfig;
  } = {},
): { run: RunState; events: BattleEvent[] } {
  if (run.phase !== "battle" || !run.battle) {
    return { run, events: [] };
  }

  const events = stepBattle(run.battle, dt);
  const battle = run.battle;

  if (battle.status === "defeat") {
    return {
      run: {
        ...run,
        phase: "defeat",
        baseHp: battle.baseHp,
        gold: run.gold + battle.goldEarned,
      },
      events,
    };
  }

  if (battle.status === "victory") {
    const waveList = run.waves && run.waves.length > 0 ? run.waves : WAVES;
    const isFinalWave = run.waveIndex >= waveList.length - 1;
    const nextGold = run.gold + battle.goldEarned;

    if (isFinalWave) {
      if (run.endlessMode && options.endlessWaveBuilder) {
        const nextWave = options.endlessWaveBuilder(waveList.length + 1);
        const { roster: nextRoster, hatchedIds } = advanceRosterBetweenWaves(
          run,
          battle.unlockedFactions,
          options,
        );
        return {
          run: {
            ...run,
            phase: "prep",
            waves: [...waveList, nextWave],
            waveIndex: run.waveIndex + 1,
            baseHp: battle.baseHp,
            gold: nextGold,
            spinsThisWave: 0,
            lastSpin: null,
            roster: nextRoster,
            battle: null,
            lastHatchedUnitIds: hatchedIds,
          },
          events,
        };
      }
      return {
        run: {
          ...run,
          phase: "victory",
          baseHp: battle.baseHp,
          gold: nextGold,
        },
        events,
      };
    }

    const { roster: nextRoster, hatchedIds } = advanceRosterBetweenWaves(
      run,
      battle.unlockedFactions,
      options,
    );

    return {
      run: {
        ...run,
        phase: "prep",
        waveIndex: run.waveIndex + 1,
        baseHp: battle.baseHp,
        gold: nextGold,
        spinsThisWave: 0,
        lastSpin: null,
        roster: nextRoster,
        battle: null,
        lastHatchedUnitIds: hatchedIds,
      },
      events,
    };
  }

  return {
    run: {
      ...run,
      baseHp: battle.baseHp,
    },
    events,
  };
}
