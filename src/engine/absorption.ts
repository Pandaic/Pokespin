/**
 * SpinLegion (Pokémon × Slotbound) absorption, evolution, imprint, and
 * Lv.30 Held Item Awakening engine.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

import type {
  ElementType,
  EvolutionStage,
  FactionId,
  HeldItemId,
  ImprintInstance,
  PokemonEvolutionForm,
  PokemonSpecies,
  UnitInstance,
} from "../core/types";
import {
  AWAKENING_ABSORB_LV,
  FACTIONS,
  HELD_ITEM_LIST,
  IMPRINT_SKILL_LIST,
  MAX_IMPRINT_LEVEL,
  OVERFLOW_ABSORB_BONUS,
  POKEMON_LIST,
  POKEMON_SPECIES,
  RARITY_ABSORB_GAIN,
  RARITY_IMPRINT_SLOTS,
  RARITY_ORDER,
  SAME_ELEMENT_ABSORB_BONUS,
  getPromotionBranch,
  getSpeciesBaseFaction,
  getSpeciesPromotionBranches,
  resolveEffectiveFaction,
  resolveLegendaryFactions,
  getAscensionSkillDef,
  rollAscensionChoices,
} from "../data";
import type { RarityId } from "../core/types";
import { createSeededRng } from "./prng";

export const EGG_INCUBATION_WAVES = 2;
export const EGG_HATCH_ABSORB_LV = 6;
export const EGG_HATCH_STAT_MULTIPLIER = 1.25;
/** 默认极限突破阈值（Rare 基准）；实际阈值按稀有度递增见 RARITY_LIMIT_BREAK_LV。 */
export const LIMIT_BREAK_ABSORB_LV = 42;
export const LIMIT_BREAK_STAT_MULTIPLIER = 1.5;
/** 每次吞噬给其余存活非蛋队友分发的陪练经验进度（调低以凸显幸运蛋与破壳共鸣价值）。 */
export const TEAM_SHARED_TRAINING_PROGRESS = 0.4;

/**
 * Slotbound 式稀有度成长门槛：稀有度越高的宝可梦，每级所需吞噬经验、
 * 携带道具觉醒等级与限界突破（双属性 + 被动技能进阶 3 选 1）等级均相应提高。
 */
export const RARITY_XP_COST_MULT: Readonly<Record<RarityId, number>> = {
  common: 1.0,
  uncommon: 1.15,
  rare: 1.3,
  epic: 1.55,
  legendary: 1.85,
};

export const RARITY_AWAKENING_LV: Readonly<Record<RarityId, number>> = {
  common: 22,
  uncommon: 26,
  rare: 30,
  epic: 34,
  legendary: 40,
};

export const RARITY_LIMIT_BREAK_LV: Readonly<Record<RarityId, number>> = {
  common: 34,
  uncommon: 38,
  rare: 42,
  epic: 46,
  legendary: 52,
};

export function getAwakeningLvForRarity(
  rarity: RarityId,
  metaAwakeningLv?: number,
): number {
  const base = RARITY_AWAKENING_LV[rarity] ?? AWAKENING_ABSORB_LV;
  if (metaAwakeningLv === undefined || !Number.isFinite(metaAwakeningLv)) {
    return base;
  }
  const delta = Math.max(0, AWAKENING_ABSORB_LV - metaAwakeningLv);
  return Math.max(12, base - delta);
}

export function getLimitBreakLvForRarity(rarity: RarityId): number {
  return RARITY_LIMIT_BREAK_LV[rarity] ?? LIMIT_BREAK_ABSORB_LV;
}

/** 稀有度保底升 1 档（供「黄金蛋壳」核心使用）。 */
export function upgradeRarityOneTier(rarity: RarityId): RarityId {
  const idx = RARITY_ORDER.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return rarity;
  return RARITY_ORDER[idx + 1];
}

export function isIncubatingEgg(
  unit: Pick<UnitInstance, "eggWavesRemaining">,
): boolean {
  return (unit.eggWavesRemaining ?? 0) > 0;
}

export type ImprintAction =
  | "equipped"
  | "upgraded"
  | "replaced"
  | "converted_to_lv";

export interface AbsorbOptions {
  seed?: number;
  replaceSlotIndex?: number;
  /** 可选覆盖同属性吞噬加成比例（例如 0.25 表示 +25%）。 */
  sameElementBonusOverride?: number;
  /** 可选覆盖觉醒所需 Absorb LV 阈值（例如 20）。 */
  awakeningLvOverride?: number;
  /** 可选：局外已解锁阵营集合（用于升阶时解析分支生效阵营）。 */
  unlockedFactions?: readonly FactionId[];
  /** 可选：局内水晶商店「幸运蛋」提供的额外共享陪练经验进度。 */
  sharedTrainingBonus?: number;
  /** 可选：暴食熔炉核心提供的吞噬经验进度百分比加成（45 => +45%）。 */
  absorbGainBonusPct?: number;
  /** 可选：暴食熔炉核心提供的额外刻印 +1 概率（0..1）。 */
  absorbExtraImprintChance?: number;
}

export interface AbsorptionResult {
  roster: UnitInstance[];
  updatedTarget: UnitInstance;
  consumedFeeder: UnitInstance;
  rawProgressGained: number;
  sameElementBonusApplied: boolean;
  absorbLvGained: number;
  bonusLvFromOverflow: number;
  imprintSkillId: string;
  imprintAction: ImprintAction;
  evolvedToStage: EvolutionStage | null;
  awakenedHeldItemChoices: HeldItemId[] | null;
  ascensionUnlocked?: boolean;
  sharedTrainingCount: number;
}

function resolvePendingAscension(
  unit: UnitInstance,
  species: PokemonSpecies,
  nextAbsorbLv: number,
  seed: number,
): readonly [string, string, string] | null {
  if (unit.ascensionSkillId) {
    return null;
  }
  if (unit.pendingAscensionChoices && unit.pendingAscensionChoices.length === 3) {
    return [
      unit.pendingAscensionChoices[0],
      unit.pendingAscensionChoices[1],
      unit.pendingAscensionChoices[2],
    ];
  }
  if (nextAbsorbLv >= getLimitBreakLvForRarity(species.rarity)) {
    return rollAscensionChoices(species.id, species.rarity, seed);
  }
  return null;
}

function getSpeciesOrThrow(speciesId: string): PokemonSpecies {
  const species = POKEMON_SPECIES[speciesId];
  if (!species) {
    throw new Error(`Unknown Pokémon species "${speciesId}".`);
  }
  return species;
}

export function getFormForStage(
  species: PokemonSpecies,
  stage: EvolutionStage,
): PokemonEvolutionForm {
  const exact = species.forms.find((f) => f.stage === stage);
  return exact ?? species.forms[species.forms.length - 1];
}

export function getCurrentEvolutionForm(unit: UnitInstance): PokemonEvolutionForm {
  const species = getSpeciesOrThrow(unit.speciesId);
  return getFormForStage(species, unit.evolutionStage);
}

/**
 * Determine the highest evolution stage unlocked by `absorbLv`.
 */
export function resolveEvolutionStage(
  species: PokemonSpecies,
  absorbLv: number,
): EvolutionStage {
  let highest: EvolutionStage = species.forms[0].stage;
  for (const form of species.forms) {
    if (absorbLv >= form.requiredAbsorbLv && form.stage > highest) {
      highest = form.stage;
    }
  }
  return highest;
}

/**
 * Slotbound-faithful stat growth curve multiplied by current evolution form:
 * - LV 1..30: +2.5% HP, +2.0% ATK, +0.5% ATK SPD per level above 1
 * - LV > 30:  +2.2% HP, +2.2% ATK, +0.25% ATK SPD per level above 30
 * - LV >= 50: Limit Break ×1.50 HP & ATK
 */
export function computeUnitStats(
  species: PokemonSpecies,
  absorbLv: number,
  evolutionStage: EvolutionStage,
  isEggHatched = false,
  extraStatPct = 0,
): { maxHp: number; atk: number; attackInterval: number } {
  const lv = Math.max(1, Math.floor(absorbLv));
  const earlyLevels = Math.min(lv, 30) - 1;
  const lateLevels = Math.max(0, lv - 30);

  const hpMult = 1 + earlyLevels * 0.025 + lateLevels * 0.022;
  const atkMult = 1 + earlyLevels * 0.02 + lateLevels * 0.022;
  const speedBonus = earlyLevels * 0.005 + lateLevels * 0.0025;

  const form = getFormForStage(species, evolutionStage);
  const evoMult = form.statMultiplier;
  const eggMult = isEggHatched ? EGG_HATCH_STAT_MULTIPLIER : 1;
  const limitMult = lv >= getLimitBreakLvForRarity(species.rarity) ? LIMIT_BREAK_STAT_MULTIPLIER : 1;
  const extraMult = extraStatPct > 0 ? 1 + extraStatPct / 100 : 1;

  return {
    maxHp: Math.max(1, Math.round(species.baseHp * hpMult * evoMult * eggMult * limitMult * extraMult)),
    atk: Math.max(1, Math.round(species.baseAtk * atkMult * evoMult * eggMult * limitMult * extraMult)),
    attackInterval: Math.max(0.28, Number((species.attackInterval / (1 + speedBonus)).toFixed(4))),
  };
}

/**
 * Instantiate a fresh allied Pokémon unit.
 */
export function createUnitInstance(
  speciesId: string,
  instanceId: string,
  x: number,
  y: number,
  absorbLv = 1,
  unlockedFactions?: readonly FactionId[],
): UnitInstance {
  const species = getSpeciesOrThrow(speciesId);
  const lv = Math.max(1, Math.floor(absorbLv));
  const evolutionStage = resolveEvolutionStage(species, lv);
  const stats = computeUnitStats(species, lv, evolutionStage);
  const legendaryFactions =
    species.rarity === "legendary"
      ? resolveLegendaryFactions(species.id, unlockedFactions)
      : null;

  return {
    instanceId,
    speciesId: species.id,
    element: species.element,
    rarity: species.rarity,
    absorbLv: lv,
    absorbProgress: 0,
    evolutionStage,
    maxImprintSlots: RARITY_IMPRINT_SLOTS[species.rarity],
    imprints: [],
    heldItemId: null,
    pendingHeldItemChoices: null,
    promotionBranchId: null,
    factionId: legendaryFactions ? legendaryFactions.primary : getSpeciesBaseFaction(species.id),
    secondaryFactionId: legendaryFactions ? legendaryFactions.secondary : null,
    pendingPromotionChoices: null,
    limitBroken: lv >= getLimitBreakLvForRarity(species.rarity),
    maxHp: stats.maxHp,
    hp: stats.maxHp,
    atk: stats.atk,
    attackInterval: stats.attackInterval,
    x,
    y,
    cooldown: 0,
    alive: true,
  };
}

export function canAbsorb(
  feeder: UnitInstance,
  target: UnitInstance,
): { ok: boolean; reason?: string } {
  if (feeder.instanceId === target.instanceId) {
    return { ok: false, reason: "宝可梦不能吞噬自身。" };
  }
  if (!feeder.alive) {
    return { ok: false, reason: "祭品已倒下，无法吞噬。" };
  }
  if (!target.alive) {
    return { ok: false, reason: "目标已倒下，无法吞噬。" };
  }
  if (isIncubatingEgg(feeder)) {
    return { ok: false, reason: "未孵化的宝可梦蛋不能作为祭品。" };
  }
  if (isIncubatingEgg(target)) {
    return { ok: false, reason: "孵蛋中的宝可梦蛋暂时无法吞噬。" };
  }
  return { ok: true };
}

/**
 * Deterministically roll 3 Held Item choices for Lv.30 Awakening:
 * prioritizes 1 matching-element item + 2 universal items.
 */
export function rollHeldItemChoices(
  element: UnitInstance["element"],
  seed: number,
): HeldItemId[] {
  const rng = createSeededRng(seed);
  const matching = HELD_ITEM_LIST.filter((item) => item.elementAffinity === element);
  const universal = HELD_ITEM_LIST.filter((item) => item.elementAffinity === undefined);

  const chosen: HeldItemId[] = [];
  if (matching.length > 0) {
    const idx = Math.floor(rng() * matching.length);
    chosen.push(matching[idx].id);
  }

  const pool = [...universal];
  while (chosen.length < 3 && pool.length > 0) {
    const pickIdx = Math.floor(rng() * pool.length);
    const [item] = pool.splice(pickIdx, 1);
    if (!chosen.includes(item.id)) {
      chosen.push(item.id);
    }
  }

  return chosen;
}

/**
 * Immutably absorb `feederId` into `targetId`:
 * - Grants RARITY_ABSORB_GAIN[feeder.rarity] (+15% soft bonus progress if same element).
 * - Applies Slotbound direct imprint rule (upgrade / equip / replace / overflow to Absorb LV).
 * - Checks evolution threshold & Lv.30 Held Item Awakening.
 */
export function absorbUnit(
  roster: readonly UnitInstance[],
  feederId: string,
  targetId: string,
  options: AbsorbOptions = {},
): AbsorptionResult {
  const feeder = roster.find((u) => u.instanceId === feederId);
  if (!feeder) {
    throw new Error(`absorbUnit: feeder unit "${feederId}" not found.`);
  }
  const target = roster.find((u) => u.instanceId === targetId);
  if (!target) {
    throw new Error(`absorbUnit: target unit "${targetId}" not found.`);
  }

  const check = canAbsorb(feeder, target);
  if (!check.ok) {
    throw new Error(`absorbUnit: ${check.reason ?? "invalid absorption"}`);
  }

  const feederSpecies = getSpeciesOrThrow(feeder.speciesId);
  const targetSpecies = getSpeciesOrThrow(target.speciesId);

  // 1. Absorb LV gain with 80% trained-level inheritance + gentle same-element bonus
  //    + high-level diminishing returns to curb single-carry snowballing.
  const inheritedFromLv = Number((Math.max(0, feeder.absorbLv - 1) * 0.8).toFixed(4));
  const baseGain = Number((RARITY_ABSORB_GAIN[feeder.rarity] + inheritedFromLv).toFixed(4));
  const sameElementBonus = options.sameElementBonusOverride ?? SAME_ELEMENT_ABSORB_BONUS;
  const sameElementBonusApplied = feeder.element === target.element;
  const gainBonusMult = 1 + Math.max(0, options.absorbGainBonusPct ?? 0) / 100;
  const preDiminishGain = (sameElementBonusApplied
    ? baseGain * (1 + sameElementBonus)
    : baseGain) * gainBonusMult;
  const highLvMult =
    target.absorbLv >= 40
      ? 0.18
      : target.absorbLv >= 30
        ? 0.32
        : target.absorbLv >= 20
          ? 0.55
          : 1;
  const rawProgressGained = Number((preDiminishGain * highLvMult / RARITY_XP_COST_MULT[targetSpecies.rarity]).toFixed(4));

  const totalProgress = Number((target.absorbProgress + rawProgressGained).toFixed(4));
  const baseLvGain = Math.floor(totalProgress);
  const nextProgress = Number((totalProgress - baseLvGain).toFixed(4));

  // 2. Direct Slotbound-style Imprint equip / upgrade / replace / overflow
  const imprintSkillId = feederSpecies.imprintSkillId;
  const nextImprints: ImprintInstance[] = target.imprints.map((imp) => ({ ...imp }));
  let imprintAction: ImprintAction;
  let bonusLvFromOverflow = 0;

  const existingIdx = nextImprints.findIndex((imp) => imp.skillId === imprintSkillId);
  const isAlreadyMaxDuplicate =
    existingIdx >= 0 && nextImprints[existingIdx].level >= MAX_IMPRINT_LEVEL;
  if (existingIdx >= 0 && nextImprints[existingIdx].level < MAX_IMPRINT_LEVEL) {
    nextImprints[existingIdx] = {
      ...nextImprints[existingIdx],
      level: nextImprints[existingIdx].level + 1,
    };
    imprintAction = "upgraded";
  } else if (nextImprints.length < target.maxImprintSlots && existingIdx < 0) {
    nextImprints.push({ skillId: imprintSkillId, level: 1 });
    imprintAction = "equipped";
  } else if (
    !isAlreadyMaxDuplicate &&
    options.replaceSlotIndex !== undefined &&
    options.replaceSlotIndex >= 0 &&
    options.replaceSlotIndex < nextImprints.length
  ) {
    nextImprints[options.replaceSlotIndex] = { skillId: imprintSkillId, level: 1 };
    imprintAction = "replaced";
  } else {
    imprintAction = "converted_to_lv";
    bonusLvFromOverflow = OVERFLOW_ABSORB_BONUS[feeder.rarity];
  }

  // Gluttony furnace: chance to upgrade lowest-level non-max imprint by +1
  if ((options.absorbExtraImprintChance ?? 0) > 0 && nextImprints.length > 0) {
    const extraRng = createSeededRng((options.seed ?? 777) ^ 0x4f1b);
    if (extraRng() < (options.absorbExtraImprintChance ?? 0)) {
      let lowestIdx = -1;
      let lowestLv = Infinity;
      for (let i = 0; i < nextImprints.length; i += 1) {
        if (nextImprints[i].level < MAX_IMPRINT_LEVEL && nextImprints[i].level < lowestLv) {
          lowestLv = nextImprints[i].level;
          lowestIdx = i;
        }
      }
      if (lowestIdx >= 0) {
        nextImprints[lowestIdx] = {
          ...nextImprints[lowestIdx],
          level: nextImprints[lowestIdx].level + 1,
        };
      }
    }
  }

  const absorbLvGained = baseLvGain + bonusLvFromOverflow;
  const nextAbsorbLv = target.absorbLv + absorbLvGained;

  // 3. Evolution check
  const prevStage = target.evolutionStage;
  const nextStage = resolveEvolutionStage(targetSpecies, nextAbsorbLv);
  const evolvedToStage = nextStage > prevStage ? nextStage : null;

  // 4. Stats recomputation + HP delta heal
  const oldMaxHp = target.maxHp;
  const stats = computeUnitStats(targetSpecies, nextAbsorbLv, nextStage, target.isEggHatched === true);
  const hpDelta = Math.max(0, stats.maxHp - oldMaxHp);
  const nextHp = Math.min(stats.maxHp, target.hp + hpDelta);

  // 5. Awakening -> offer 3 Pokémon Held Items once at max evolution (rarity-scaled LV)
  const awakeningLv = getAwakeningLvForRarity(targetSpecies.rarity, options.awakeningLvOverride);
  const maxStage = targetSpecies.forms[targetSpecies.forms.length - 1].stage;
  let pendingHeldItemChoices = target.pendingHeldItemChoices
    ? [...target.pendingHeldItemChoices]
    : null;
  let awakenedHeldItemChoices: HeldItemId[] | null = null;

  if (
    nextAbsorbLv >= awakeningLv &&
    nextStage === maxStage &&
    target.heldItemId === null &&
    pendingHeldItemChoices === null
  ) {
    const seed = options.seed ?? (nextAbsorbLv * 9973 + target.instanceId.length * 131);
    awakenedHeldItemChoices = rollHeldItemChoices(target.element, seed);
    pendingHeldItemChoices = [...awakenedHeldItemChoices];
  }

  // 6. Tier-2 Promotion 2-Choose-1 unlock (non-legendary)
  let pendingPromotionChoices = target.pendingPromotionChoices
    ? ([target.pendingPromotionChoices[0], target.pendingPromotionChoices[1]] as readonly [string, string])
    : null;
  const qualifiesForPromotion =
    targetSpecies.rarity !== "legendary" &&
    ((targetSpecies.forms.length > 1 && nextStage >= 2) ||
      (targetSpecies.forms.length === 1 && nextAbsorbLv >= 6));
  if (
    qualifiesForPromotion &&
    !target.promotionBranchId &&
    pendingPromotionChoices === null
  ) {
    const branches = getSpeciesPromotionBranches(targetSpecies.id);
    if (branches) {
      pendingPromotionChoices = [branches[0].id, branches[1].id];
    }
  }

  const ascensionSeed = (options.seed ?? (nextAbsorbLv * 6151 + target.instanceId.length * 97)) ^ 0x51a7;
  const pendingAscensionChoices = resolvePendingAscension(
    target,
    targetSpecies,
    nextAbsorbLv,
    ascensionSeed,
  );
  const ascensionUnlocked =
    !target.pendingAscensionChoices && !target.ascensionSkillId && pendingAscensionChoices !== null;

  const updatedTarget: UnitInstance = {
    ...target,
    absorbLv: nextAbsorbLv,
    absorbProgress: nextProgress,
    evolutionStage: nextStage,
    imprints: nextImprints,
    pendingHeldItemChoices,
    pendingPromotionChoices,
    pendingAscensionChoices,
    limitBroken: nextAbsorbLv >= getLimitBreakLvForRarity(targetSpecies.rarity),
    maxHp: stats.maxHp,
    hp: nextHp,
    atk: stats.atk,
    attackInterval: stats.attackInterval,
  };

  const consumedFeeder: UnitInstance = { ...feeder };
  const sharedTrainingGain = Number(
    (TEAM_SHARED_TRAINING_PROGRESS + Math.max(0, options.sharedTrainingBonus ?? 0)).toFixed(4),
  );
  let sharedTrainingCount = 0;
  const nextRoster = roster
    .filter((u) => u.instanceId !== feederId)
    .map((u) => {
      if (u.instanceId === targetId) {
        return updatedTarget;
      }
      if (u.alive && !isIncubatingEgg(u)) {
        sharedTrainingCount += 1;
        return applyProgressToUnit(u, sharedTrainingGain, {
          seed: (options.seed ?? 700) + sharedTrainingCount * 37,
          awakeningLvOverride: options.awakeningLvOverride,
        });
      }
      return { ...u };
    });

  return {
    roster: nextRoster,
    updatedTarget,
    consumedFeeder,
    rawProgressGained,
    sameElementBonusApplied,
    absorbLvGained,
    bonusLvFromOverflow,
    imprintSkillId,
    imprintAction,
    evolvedToStage,
    awakenedHeldItemChoices,
    ascensionUnlocked,
    sharedTrainingCount,
  };
}

/**
 * 纯函数：给指定单位追加 Absorb 进度，自动重算等级、进化阶段、属性、二阶流派二选一与觉醒道具。
 */
export function applyProgressToUnit(
  unit: UnitInstance,
  deltaProgress: number,
  options: Pick<AbsorbOptions, "seed" | "awakeningLvOverride"> = {},
): UnitInstance {
  if (!unit.alive || isIncubatingEgg(unit) || !Number.isFinite(deltaProgress) || deltaProgress <= 0) {
    return unit;
  }
  const species = getSpeciesOrThrow(unit.speciesId);
  const adjustedProgress = Number((deltaProgress / RARITY_XP_COST_MULT[species.rarity]).toFixed(4));
  const totalProgress = Number((unit.absorbProgress + adjustedProgress).toFixed(4));
  const lvGain = Math.floor(totalProgress);
  const nextProgress = Number((totalProgress - lvGain).toFixed(4));
  if (lvGain <= 0) {
    return { ...unit, absorbProgress: nextProgress };
  }

  const nextAbsorbLv = unit.absorbLv + lvGain;
  const nextStage = resolveEvolutionStage(species, nextAbsorbLv);
  const stats = computeUnitStats(species, nextAbsorbLv, nextStage, unit.isEggHatched === true);
  const hpDelta = Math.max(0, stats.maxHp - unit.maxHp);
  const nextHp = Math.min(stats.maxHp, unit.hp + hpDelta);

  const awakeningLv = getAwakeningLvForRarity(species.rarity, options.awakeningLvOverride);
  const maxStage = species.forms[species.forms.length - 1].stage;
  let pendingHeldItemChoices = unit.pendingHeldItemChoices
    ? [...unit.pendingHeldItemChoices]
    : null;
  if (
    nextAbsorbLv >= awakeningLv &&
    nextStage === maxStage &&
    unit.heldItemId === null &&
    pendingHeldItemChoices === null
  ) {
    const seed = options.seed ?? (nextAbsorbLv * 9973 + unit.instanceId.length * 131);
    pendingHeldItemChoices = rollHeldItemChoices(unit.element, seed);
  }

  let pendingPromotionChoices = unit.pendingPromotionChoices
    ? ([unit.pendingPromotionChoices[0], unit.pendingPromotionChoices[1]] as readonly [string, string])
    : null;
  const qualifiesForPromotion =
    species.rarity !== "legendary" &&
    ((species.forms.length > 1 && nextStage >= 2) ||
      (species.forms.length === 1 && nextAbsorbLv >= 6));
  if (qualifiesForPromotion && !unit.promotionBranchId && pendingPromotionChoices === null) {
    const branches = getSpeciesPromotionBranches(species.id);
    if (branches) {
      pendingPromotionChoices = [branches[0].id, branches[1].id];
    }
  }

  const pendingAscensionChoices = resolvePendingAscension(
    unit,
    species,
    nextAbsorbLv,
    (options.seed ?? (nextAbsorbLv * 6151 + unit.instanceId.length * 97)) ^ 0x51a7,
  );

  return {
    ...unit,
    absorbLv: nextAbsorbLv,
    absorbProgress: nextProgress,
    evolutionStage: nextStage,
    pendingHeldItemChoices,
    pendingPromotionChoices,
    pendingAscensionChoices,
    limitBroken: nextAbsorbLv >= getLimitBreakLvForRarity(species.rarity),
    maxHp: stats.maxHp,
    hp: nextHp,
    atk: stats.atk,
    attackInterval: stats.attackInterval,
  };
}

export interface DirectLevelGrantResult {
  roster: UnitInstance[];
  updatedUnit: UnitInstance;
  evolvedToStage: EvolutionStage | null;
  awakenedHeldItemChoices: HeldItemId[] | null;
  promotionUnlocked: boolean;
  ascensionUnlocked?: boolean;
}

/**
 * 纯函数：为指定单位直接提升整数 Absorb LV（如水晶商店「神奇糖果」），
 * 无视高等级递减，正常触发进化、二阶流派二选一与觉醒道具三选一。
 */
export function grantDirectAbsorbLevels(
  roster: readonly UnitInstance[],
  unitId: string,
  levels: number,
  options: Pick<AbsorbOptions, "seed" | "awakeningLvOverride"> = {},
): DirectLevelGrantResult {
  const idx = roster.findIndex((u) => u.instanceId === unitId);
  if (idx < 0) {
    throw new Error(`grantDirectAbsorbLevels: unit "${unitId}" not found.`);
  }
  const before = roster[idx];
  if (!before.alive || isIncubatingEgg(before)) {
    throw new Error(`grantDirectAbsorbLevels: unit "${unitId}" cannot receive levels right now.`);
  }
  const gain = Math.max(1, Math.floor(levels));
  const targetSpecies = getSpeciesOrThrow(before.speciesId);
  const scaledProgress = Number((gain * RARITY_XP_COST_MULT[targetSpecies.rarity]).toFixed(4));
  const updatedUnit = applyProgressToUnit(before, scaledProgress, options);
  const nextRoster = roster.map((u, i) => (i === idx ? updatedUnit : { ...u }));
  const evolvedToStage =
    updatedUnit.evolutionStage > before.evolutionStage ? updatedUnit.evolutionStage : null;
  const awakenedHeldItemChoices =
    before.pendingHeldItemChoices === null && updatedUnit.pendingHeldItemChoices !== null
      ? [...updatedUnit.pendingHeldItemChoices]
      : null;
  const promotionUnlocked =
    before.pendingPromotionChoices === null && updatedUnit.pendingPromotionChoices !== null;
  const ascensionUnlocked =
    !before.pendingAscensionChoices && !before.ascensionSkillId && updatedUnit.pendingAscensionChoices !== null;

  return {
    roster: nextRoster,
    updatedUnit,
    evolvedToStage,
    awakenedHeldItemChoices,
    promotionUnlocked,
    ascensionUnlocked,
  };
}

export interface ImprintUpgradeOrLevelResult {
  roster: UnitInstance[];
  updatedUnit: UnitInstance;
  upgradedSkillId: string | null;
  newImprintLevel: number | null;
  fallbackLevelsGained: number;
  evolvedToStage: EvolutionStage | null;
  awakenedHeldItemChoices: HeldItemId[] | null;
  promotionUnlocked: boolean;
  ascensionUnlocked?: boolean;
}

/**
 * 纯函数：为指定单位的最低级未满级刻印 +1 级；若无刻印或全部满级，则回退为 +2 Absorb LV。
 */
export function upgradeUnitLowestImprintOrLevel(
  roster: readonly UnitInstance[],
  unitId: string,
  options: Pick<AbsorbOptions, "seed" | "awakeningLvOverride"> = {},
): ImprintUpgradeOrLevelResult {
  const idx = roster.findIndex((u) => u.instanceId === unitId);
  if (idx < 0) {
    throw new Error(`upgradeUnitLowestImprintOrLevel: unit "${unitId}" not found.`);
  }
  const before = roster[idx];
  if (!before.alive || isIncubatingEgg(before)) {
    throw new Error(`upgradeUnitLowestImprintOrLevel: unit "${unitId}" cannot be upgraded right now.`);
  }

  let lowestIdx = -1;
  let lowestLv = Infinity;
  before.imprints.forEach((imp, i) => {
    if (imp.level < MAX_IMPRINT_LEVEL && imp.level < lowestLv) {
      lowestLv = imp.level;
      lowestIdx = i;
    }
  });

  if (lowestIdx >= 0) {
    const nextImprints = before.imprints.map((imp, i) =>
      i === lowestIdx ? { ...imp, level: imp.level + 1 } : { ...imp },
    );
    const updatedUnit: UnitInstance = { ...before, imprints: nextImprints };
    const nextRoster = roster.map((u, i) => (i === idx ? updatedUnit : { ...u }));
    return {
      roster: nextRoster,
      updatedUnit,
      upgradedSkillId: nextImprints[lowestIdx].skillId,
      newImprintLevel: nextImprints[lowestIdx].level,
      fallbackLevelsGained: 0,
      evolvedToStage: null,
      awakenedHeldItemChoices: null,
      promotionUnlocked: false,
    };
  }

  const fallback = grantDirectAbsorbLevels(roster, unitId, 2, options);
  return {
    roster: fallback.roster,
    updatedUnit: fallback.updatedUnit,
    upgradedSkillId: null,
    newImprintLevel: null,
    fallbackLevelsGained: 2,
    evolvedToStage: fallback.evolvedToStage,
    awakenedHeldItemChoices: fallback.awakenedHeldItemChoices,
    promotionUnlocked: fallback.promotionUnlocked,
    ascensionUnlocked: fallback.ascensionUnlocked,
  };
}

/**
 * Equip one of the 3 pending Pokémon Held Items unlocked at Lv.30 Awakening.
 */
export function selectHeldItem(
  roster: readonly UnitInstance[],
  unitId: string,
  itemId: HeldItemId,
): UnitInstance[] {
  const target = roster.find((u) => u.instanceId === unitId);
  if (!target) {
    throw new Error(`selectHeldItem: unit "${unitId}" not found.`);
  }
  if (!target.pendingHeldItemChoices || !target.pendingHeldItemChoices.includes(itemId)) {
    throw new Error(`selectHeldItem: item "${itemId}" is not offered for unit "${unitId}".`);
  }

  return roster.map((u) =>
    u.instanceId === unitId
      ? { ...u, heldItemId: itemId, pendingHeldItemChoices: null }
      : { ...u },
  );
}

/** 选择限界突破「双属性与被动属性技能进阶 3 选 1」，授予第二属性与被动特性技。 */
export function chooseUnitAscension(
  roster: readonly UnitInstance[],
  unitId: string,
  skillId: string,
): UnitInstance[] {
  const target = roster.find((u) => u.instanceId === unitId);
  if (!target) {
    throw new Error(`chooseUnitAscension: unit "${unitId}" not found.`);
  }
  const skill = getAscensionSkillDef(skillId);
  if (!skill) {
    throw new Error(`chooseUnitAscension: unknown ascension skill "${skillId}".`);
  }
  if (!target.pendingAscensionChoices || !target.pendingAscensionChoices.includes(skillId)) {
    throw new Error(`chooseUnitAscension: skill "${skillId}" is not offered for "${unitId}".`);
  }
  return roster.map((u) =>
    u.instanceId === unitId
      ? {
          ...u,
          ascensionSkillId: skill.id,
          secondaryType: skill.type !== u.element ? skill.type : u.secondaryType ?? null,
          pendingAscensionChoices: null,
        }
      : { ...u },
  );
}

/** 选择二阶「进化流派二选一」分支，绑定所属阵营（若进阶阵营未解锁则回退基础阵营）。 */
export function chooseUnitPromotion(
  roster: readonly UnitInstance[],
  unitId: string,
  branchId: string,
  unlockedFactions?: readonly FactionId[],
): UnitInstance[] {
  const target = roster.find((u) => u.instanceId === unitId);
  if (!target) {
    throw new Error(`chooseUnitPromotion: unit "${unitId}" not found.`);
  }
  const branch = getPromotionBranch(target.speciesId, branchId);
  if (!branch) {
    throw new Error(`chooseUnitPromotion: invalid branch "${branchId}" for "${target.speciesId}".`);
  }
  if (
    target.pendingPromotionChoices &&
    !target.pendingPromotionChoices.includes(branchId)
  ) {
    throw new Error(`chooseUnitPromotion: branch "${branchId}" not offered for "${unitId}".`);
  }

  const effectiveFaction = resolveEffectiveFaction(
    branch.factionId,
    branch.fallbackFaction,
    unlockedFactions,
  );

  return roster.map((u) =>
    u.instanceId === unitId
      ? {
          ...u,
          promotionBranchId: branch.id,
          factionId: effectiveFaction,
          pendingPromotionChoices: null,
        }
      : { ...u },
  );
}

export interface ActiveFactionSummary {
  factionId: FactionId;
  count: number;
  activeTier: 0 | 2 | 4 | 6;
  nextThreshold: 2 | 4 | 6 | null;
}

/**
 * 统计阵容中各阵营激活情况（对齐 Slotbound 规则）：
 * - 按不同的 `(speciesId, promotionBranchId ?? "innate")` 计数，同种同分支重复上阵只算 1 个；
 * - 传说神兽同时为其主/副阵营各计 1 个独立单位。
 */
export function computeActiveFactions(
  roster: readonly UnitInstance[],
  unlockedFactions?: readonly FactionId[],
): ActiveFactionSummary[] {
  const buckets = new Map<FactionId, Set<string>>();

  const addUnitToFaction = (factionId: FactionId, uniqueKey: string): void => {
    let set = buckets.get(factionId);
    if (!set) {
      set = new Set<string>();
      buckets.set(factionId, set);
    }
    set.add(uniqueKey);
  };

  for (const unit of roster) {
    if (!unit.alive || isIncubatingEgg(unit)) continue;
    const species = POKEMON_SPECIES[unit.speciesId];
    if (!species) continue;

    if (species.rarity === "legendary") {
      const pair = resolveLegendaryFactions(species.id, unlockedFactions);
      if (pair) {
        addUnitToFaction(pair.primary, `${unit.speciesId}:innate`);
        if (pair.secondary !== pair.primary) {
          addUnitToFaction(pair.secondary, `${unit.speciesId}:innate`);
        }
      }
      continue;
    }

    const effective = unit.factionId
      ? (() => {
          const branch = getPromotionBranch(unit.speciesId, unit.promotionBranchId);
          return branch
            ? resolveEffectiveFaction(branch.factionId, branch.fallbackFaction, unlockedFactions)
            : unit.factionId;
        })()
      : null;

    if (effective) {
      const branchKey = unit.promotionBranchId ?? "base";
      addUnitToFaction(effective, `${unit.speciesId}:${branchKey}`);
    }
  }

  const summaries: ActiveFactionSummary[] = [];
  for (const [factionId, uniqueSet] of buckets.entries()) {
    const count = uniqueSet.size;
    if (count <= 0 || !FACTIONS[factionId]) continue;
    const activeTier: 0 | 2 | 4 | 6 = count >= 6 ? 6 : count >= 4 ? 4 : count >= 2 ? 2 : 0;
    const nextThreshold: 2 | 4 | 6 | null = count >= 6 ? null : count >= 4 ? 6 : count >= 2 ? 4 : 2;
    summaries.push({ factionId, count, activeTier, nextThreshold });
  }

  summaries.sort((a, b) => {
    if (b.activeTier !== a.activeTier) return b.activeTier - a.activeTier;
    if (b.count !== a.count) return b.count - a.count;
    return a.factionId < b.factionId ? -1 : a.factionId > b.factionId ? 1 : 0;
  });

  return summaries;
}

/**
 * 批量为存活非蛋队友分发共享吞噬进度（如「破壳共鸣」核心在神秘蛋破壳时触发）。
 */
export function grantTeamSharedProgress(
  roster: readonly UnitInstance[],
  progressAmount: number,
  options: {
    excludeUnitId?: string;
    seed?: number;
    awakeningLvOverride?: number;
  } = {},
): { roster: UnitInstance[]; leveledIds: string[] } {
  const leveledIds: string[] = [];
  if (!Number.isFinite(progressAmount) || progressAmount <= 0) {
    return { roster: roster.map((u) => ({ ...u })), leveledIds };
  }
  const nextRoster = roster.map((u, idx) => {
    if (!u.alive || isIncubatingEgg(u) || u.instanceId === options.excludeUnitId) {
      return { ...u };
    }
    const updated = applyProgressToUnit(u, progressAmount, {
      seed: (options.seed ?? 900) + idx * 41,
      awakeningLvOverride: options.awakeningLvOverride,
    });
    if (updated.absorbLv > u.absorbLv) {
      leveledIds.push(u.instanceId);
    }
    return updated;
  });
  return { roster: nextRoster, leveledIds };
}

/**
 * 孵化一颗神秘宝可梦蛋（★6V 个体值：永久 +25% 攻血、出生 LV.6、自带 Lv.2 刻印，
 * 史诗自动弹二阶流派二选一，传说直接携带双阵营）。
 */
export function hatchEggUnit(
  unit: UnitInstance,
  seed: number,
  unlockedFactions?: readonly FactionId[],
  options: { bonusLv?: number; extraStatPct?: number } = {},
): UnitInstance {
  const species = getSpeciesOrThrow(unit.speciesId);
  const bonusLv = Math.max(0, Math.floor(options.bonusLv ?? 0));
  const extraStatPct = Math.max(0, options.extraStatPct ?? 0);
  const lv = Math.max(EGG_HATCH_ABSORB_LV + bonusLv, unit.absorbLv + bonusLv);
  const evolutionStage = resolveEvolutionStage(species, lv);
  const stats = computeUnitStats(species, lv, evolutionStage, true, extraStatPct);
  const rng = createSeededRng(seed);

  const imprints = unit.imprints.length > 0
    ? unit.imprints.map((i) => ({ ...i }))
    : (() => {
        const pool = IMPRINT_SKILL_LIST.filter((s) => s.element === species.element);
        const picked = pool.length > 0
          ? pool[Math.floor(rng() * pool.length)]
          : IMPRINT_SKILL_LIST[Math.floor(rng() * IMPRINT_SKILL_LIST.length)];
        return [{ skillId: picked ? picked.id : species.imprintSkillId, level: 2 }];
      })();

  const isLegendary = species.rarity === "legendary";
  const legendaryFactions = isLegendary
    ? resolveLegendaryFactions(species.id, unlockedFactions)
    : null;
  const branches = !isLegendary ? getSpeciesPromotionBranches(species.id) : undefined;
  const pendingPromotionChoices =
    !isLegendary && branches && !unit.promotionBranchId
      ? ([branches[0].id, branches[1].id] as readonly [string, string])
      : unit.pendingPromotionChoices ?? null;

  const pendingAscensionChoices = resolvePendingAscension(
    unit,
    species,
    lv,
    seed ^ 0x51a7,
  );

  return {
    ...unit,
    eggWavesRemaining: 0,
    isEggHatched: true,
    absorbLv: lv,
    absorbProgress: 0,
    evolutionStage,
    imprints,
    factionId: legendaryFactions ? legendaryFactions.primary : unit.factionId ?? null,
    secondaryFactionId: legendaryFactions ? legendaryFactions.secondary : unit.secondaryFactionId ?? null,
    pendingPromotionChoices,
    pendingAscensionChoices,
    limitBroken: lv >= getLimitBreakLvForRarity(species.rarity),
    maxHp: stats.maxHp,
    hp: stats.maxHp,
    atk: stats.atk,
    attackInterval: stats.attackInterval,
  };
}

/**
 * 创建三联宝可梦蛋奖励单位（70% 史诗 / 30% 传说）。
 * 若 `incubationWaves <= 0`（例如终局波压哨出蛋），则立即当场孵化。
 */
export function createMysteryEggUnit(
  instanceId: string,
  x: number,
  y: number,
  incubationWaves: number,
  seed: number,
  unlockedFactions?: readonly FactionId[],
  hatchOptions: { bonusLv?: number; extraStatPct?: number; activeElements?: readonly ElementType[] } = {},
): UnitInstance {
  const rng = createSeededRng(seed);
  const rarity = rng() < 0.3 ? "legendary" : "epic";
  const allByRarity = POKEMON_LIST.filter((s) => s.rarity === rarity);
  const activeSet =
    hatchOptions.activeElements && hatchOptions.activeElements.length > 0
      ? new Set<ElementType>(hatchOptions.activeElements)
      : null;
  const filtered = activeSet
    ? allByRarity.filter((s) => activeSet.has(s.element))
    : allByRarity;
  const pool = filtered.length > 0 ? filtered : allByRarity;
  const species = pool[Math.floor(rng() * pool.length)] ?? POKEMON_SPECIES.moltres;

  const baseEgg: UnitInstance = {
    ...createUnitInstance(species.id, instanceId, x, y, 1, unlockedFactions),
    factionId: null,
    secondaryFactionId: null,
    pendingPromotionChoices: null,
    eggWavesRemaining: Math.max(0, Math.floor(incubationWaves)),
    isEggHatched: false,
  };

  if (incubationWaves <= 0) {
    return hatchEggUnit(baseEgg, seed ^ 0x6e67, unlockedFactions, hatchOptions);
  }
  return baseEgg;
}
