/**
 * SpinLegion (Pokémon × Slotbound) deterministic auto-battler wave simulation.
 *
 * Includes gentle type effectiveness (×1.15 / ×0.92), imprint skill triggers
 * (burn, slow, stun_chain, lifesteal, shield, aoe_blast, crit_boost, atk_speed_aura,
 * execute), and Lv.30 Held Item combat effects.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

import type {
  AscensionEffectKind,
  BranchSpecialTrait,
  EnemyAffixId,
  EvolutionStage,
  FactionId,
  HeldItemDef,
  PokemonType,
  UnitInstance,
  WaveConfig,
} from "../core/types";
import {
  ENEMY_ARCHETYPES,
  HELD_ITEMS,
  IMPRINT_SKILLS,
  POKEMON_SPECIES,
  STAB_MULTIPLIER,
  getAscensionSkillDef,
  getPromotionBranch,
  getTypeEffectiveness,
  hasStab,
} from "../data";
import { computeActiveFactions, getLimitBreakLvForRarity } from "./absorption";
import type { ActiveFactionSummary } from "./absorption";
import { createSeededRng } from "./prng";
import type { RngFn } from "./prng";

export const BATTLEFIELD_BOUNDS = {
  minX: 110,
  maxX: 1190,
  minY: 416,
  maxY: 488,
  prepMinX: 170,
  prepMaxX: 540,
  prepMinY: 422,
  prepMaxY: 482,
} as const;

const ENEMY_AGGRO_RANGE = 260;
const PROJECTILE_SPEED_ALLY = 430;
const PROJECTILE_SPEED_ENEMY = 340;
const MAX_STEP_DT = 0.1;
export const HIT_FLASH_DURATION = 0.16;
export const ATTACK_ANIM_DURATION = 0.42;
export const SKILL_ANIM_DURATION = 0.6;
const EPIC_SINGLE_FORM_SKILL_LV = 6;
const MANA_PASSIVE_PER_SEC = 6;
const MANA_ON_ATTACK = 24;
const MANA_ON_HIT = 8;
const BOSS_MANA_ON_ATTACK = 25;
const SKILL_MULT_TIER2 = 1.85;
const SKILL_MULT_TIER3 = 2.35;
const BOSS_SKILL_MULT = 1.75;
const MELEE_SKILL_AOE_RADIUS = 76;
const RANGED_SKILL_DEFAULT_AOE = 64;
const BOSS_SKILL_AOE_RADIUS = 85;
export const DEFAULT_BOSS_LEAK_EXTRA_DAMAGE = 2;
const LANE_PADDING_Y = 8;

export interface WaveLeakDamageResult {
  totalLeaked: number;
  normalLeaked: number;
  bossLeaked: number;
  damage: number;
}

/**
 * 分档计算单波漏怪扣血：
 * - 0 只：0 血
 * - 1–2 只：1 血
 * - 3–5 只：2 血
 * - 6+ 只：3 血
 * - 若含 Boss 漏出，额外叠加 `bossExtraDamage`（默认 2，简单难度可传 1）。
 */
export function computeWaveLeakDamage(
  normalLeaked: number,
  bossLeaked: number,
  bossExtraDamage = DEFAULT_BOSS_LEAK_EXTRA_DAMAGE,
): WaveLeakDamageResult {
  const safeNormal = Math.max(0, Math.floor(normalLeaked));
  const safeBoss = Math.max(0, Math.floor(bossLeaked));
  const totalLeaked = safeNormal + safeBoss;
  if (totalLeaked <= 0) {
    return { totalLeaked: 0, normalLeaked: 0, bossLeaked: 0, damage: 0 };
  }
  const tierDamage = totalLeaked <= 2 ? 1 : totalLeaked <= 5 ? 2 : 3;
  const bossBonus = safeBoss > 0 ? Math.max(0, Math.floor(bossExtraDamage)) : 0;
  return {
    totalLeaked,
    normalLeaked: safeNormal,
    bossLeaked: safeBoss,
    damage: tierDamage + bossBonus,
  };
}
const HOME_RETURN_EPSILON = 2;
const BASE_CRIT_MULTIPLIER = 1.6;
const EXECUTE_HP_THRESHOLD = 0.35;

/**
 * 是否已解锁蓝条与主动技能（与 Slotbound 规则一致）：
 * - 多形态物种：进化至二阶及以上（evolutionStage >= 2）解锁；
 * - 单形态传说神兽：天生视为二阶+，开局自带蓝条技能；
 * - 单形态史诗（拉普拉斯 / 椰蛋树 / 电击兽 / 太阳伊布）：吞噬 LV ≥ 6 解锁。
 */
export function hasActiveSkill(
  unit: Pick<UnitInstance, "speciesId" | "rarity" | "evolutionStage" | "absorbLv" | "eggWavesRemaining">,
): boolean {
  if ((unit.eggWavesRemaining ?? 0) > 0) return false;
  const species = POKEMON_SPECIES[unit.speciesId];
  if (!species) return unit.evolutionStage >= 2;
  if (species.forms.length > 1) return unit.evolutionStage >= 2;
  if (species.rarity === "legendary" || unit.rarity === "legendary") return true;
  return unit.absorbLv >= EPIC_SINGLE_FORM_SKILL_LV;
}

/** 单位蓝条上限；0 表示无蓝条无技能（只能普攻）。Lv.50 极限突破减蓝耗 15。 */
export function getUnitMaxMana(
  unit: Pick<UnitInstance, "speciesId" | "rarity" | "evolutionStage" | "absorbLv" | "eggWavesRemaining">,
): number {
  if (!hasActiveSkill(unit)) return 0;
  const base = unit.evolutionStage >= 3 || unit.rarity === "legendary" ? 90 : 100;
  return unit.absorbLv >= getLimitBreakLvForRarity(unit.rarity) ? Math.max(60, base - 15) : base;
}

export interface BattleUnitState extends UnitInstance {
  homeX: number;
  homeY: number;
  shieldHp: number;
  maxShieldHp?: number;
  normalAttackCounter?: number;
  focusSashUsed: boolean;
  teamAtkSpeedBonus: number;
  hitFlashTimer: number;
  attackAnimTimer: number;
  maxMana: number;
  mana: number;
  skillAnimTimer: number;
  moving: boolean;
  branchSkillName?: string;
  branchSkillDamageMult: number;
  branchRangeDelta: number;
  branchAtkSpeedBonusPct: number;
  branchLifestealPct: number;
  branchManaOnKill: number;
  branchSpecialTrait?: BranchSpecialTrait;
  bloomHealUsed: boolean;
  berserkBonusAtkPct: number;
  poisonTimer?: number;
  poisonDps?: number;
  poisonTickAccum?: number;
  atkSlowTimer?: number;
  attackCount?: number;
  ascensionCooldown?: number;
  ascensionPeriodicTimer?: number;
  ascensionHasteTimer?: number;
}

export interface EnemyInstance {
  instanceId: string;
  enemyId: string;
  element: PokemonType;
  secondaryType?: PokemonType | null;
  isBoss: boolean;
  maxHp: number;
  hp: number;
  atk: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  goldReward: number;
  x: number;
  y: number;
  cooldown: number;
  alive: boolean;
  burnTimer: number;
  burnDps: number;
  burnTickAccum: number;
  slowTimer: number;
  slowFactor: number;
  stunTimer: number;
  ccImmunityTimer?: number;
  bossTelegraphTimer?: number;
  bossTelegraphReady?: boolean;
  cursedTimer?: number;
  hitFlashTimer: number;
  attackAnimTimer: number;
  maxMana: number;
  mana: number;
  skillAnimTimer: number;
  moving: boolean;
  shieldHp?: number;
  maxShieldHp?: number;
  enraged?: boolean;
  shellArmorTimer?: number;
  rampStacks?: number;
  bossPhaseTriggered?: boolean;
  blinkUsed?: boolean;
  armorShredTimer?: number;
  affixes?: readonly EnemyAffixId[];
}

export interface Projectile {
  id: string;
  team: "ally" | "enemy";
  element: PokemonType;
  sourceId: string;
  targetId: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  aoeRadius: number;
  colorHex: string;
  speciesId?: string;
  evolutionStage?: EvolutionStage;
  isSkill?: boolean;
  isCrit?: boolean;
}

export interface SpawnQueueEntry {
  enemyId: string;
  spawnAtSec: number;
  hpScale: number;
  atkScale: number;
  laneY: number;
  spawned: boolean;
}

export type BattleStatus = "running" | "victory" | "defeat";

export type BattleEvent =
  | { type: "enemy_spawned"; enemyId: string; instanceId: string; x: number; y: number }
  | {
      type: "attack_cast";
      team: "ally" | "enemy";
      sourceId: string;
      speciesId: string;
      evolutionStage?: EvolutionStage;
      element: PokemonType;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      isRanged: boolean;
      isAoe: boolean;
      isCrit?: boolean;
      isSkill?: boolean;
    }
  | {
      type: "damage";
      team: "ally" | "enemy";
      sourceId: string;
      targetId: string;
      amount: number;
      x: number;
      y: number;
      isAoe: boolean;
      effectiveness: number;
      isCrit?: boolean;
    }
  | { type: "imprint_proc"; skillId: string; sourceId: string; targetId: string; effect: string }
  | {
      type: "combat_proc";
      kind:
        | "wish_revive"
        | "focus_sash"
        | "bloom_heal"
        | "overdrive_stun"
        | "berserk_blast"
        | "shield_nova"
        | "phantom_strike";
      sourceId: string;
      x: number;
      y: number;
      value?: number;
    }
  | {
      type: "ascension_proc";
      sourceId: string;
      skillId: string;
      skillType: PokemonType;
      skillName: string;
      effectKind: AscensionEffectKind;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      damage: number;
    }
  | { type: "enemy_killed"; enemyId: string; instanceId: string; goldReward: number; x: number; y: number }
  | { type: "unit_killed"; instanceId: string; x: number; y: number }
  | {
      type: "base_breached";
      enemyId: string;
      damage: number;
      baseHpRemaining: number;
      totalWaveLeaked?: number;
      totalWaveBossLeaked?: number;
      totalWaveDamage?: number;
      isWipeSummary?: boolean;
    }
  | {
      type: "boss_telegraph";
      sourceId: string;
      enemyId: string;
      x: number;
      y: number;
      duration: number;
    }
  | {
      type: "wave_cleared";
      waveNumber: number;
      goldEarned: number;
      clearGoldBonus: number;
      mvpUnitId?: string;
      mvpDamage?: number;
      leakedCount?: number;
      leakedBossCount?: number;
      hpLostAmount?: number;
      wiped?: boolean;
    }
  | { type: "battle_defeat"; waveNumber: number };

export interface CreateBattleOptions {
  /** 全队攻击百分比加成（例如 12 表示 +12%）。 */
  teamAtkPct?: number;
  /** 全队最大生命百分比加成（例如 15 表示 +15%）。 */
  teamHpPct?: number;
  /** 全队开战额外初始蓝量（仅对有蓝条/技能的单位生效，不超过 maxMana）。 */
  teamStartMana?: number;
  /** 全队主动技能伤害百分比加成（例如 40 表示 +40%，供「水晶超频核」等核心使用）。 */
  teamSkillDmgPct?: number;
  /** 击杀与通关金币倍率（默认 1）。 */
  goldMultiplier?: number;
  /** 每次击杀额外获得的固定宝可币（供「赏金徽章」核心使用）。 */
  killGoldBonus?: number;
  /** 是否为审判波（普通敌方突破防线伤害提升至 judgmentBreachDamage，默认 2 点）。 */
  isJudgmentWave?: boolean;
  /** Boss 突破防线额外扣除道馆生命（叠加在分档漏怪扣血之上，默认 2，简单难度可传 1）。 */
  bossBreachDamage?: number;
  /** 审判波普通敌方突破防线扣除道馆生命（默认 2，可按难度调优）。 */
  judgmentBreachDamage?: number;
  /** 局外已解锁阵营列表（用于正确结算 10 阵营羁绊与进阶回退）。 */
  unlockedFactions?: readonly FactionId[];
  /** 连击暴击核心加成。 */
  teamAtkSpeedPct?: number;
  everyNAttacksBonusShot?: number;
  teamCritRatePct?: number;
  teamCritDmgPct?: number;
  critManaGain?: number;
  doubleStrikeEveryN?: number;
  /** 护盾反震核心加成。 */
  startShieldHpPct?: number;
  shieldedAtkPct?: number;
  thornsReflectPct?: number;
  thornsManaGain?: number;
  shieldNovaBurst?: boolean;
}

export interface BattleState {
  waveNumber: number;
  clearGoldBonus: number;
  goldMultiplier?: number;
  killGoldBonus?: number;
  isJudgmentWave?: boolean;
  bossBreachDamage?: number;
  judgmentBreachDamage?: number;
  teamSkillDmgPct?: number;
  teamAtkSpeedPct?: number;
  everyNAttacksBonusShot?: number;
  teamCritRatePct?: number;
  teamCritDmgPct?: number;
  critManaGain?: number;
  doubleStrikeEveryN?: number;
  startShieldHpPct?: number;
  shieldedAtkPct?: number;
  thornsReflectPct?: number;
  thornsManaGain?: number;
  shieldNovaBurst?: boolean;
  status: BattleStatus;
  elapsedSec: number;
  baseHp: number;
  maxBaseHp: number;
  goldEarned: number;
  nextEntitySeq: number;
  rngState: RngFn;
  units: BattleUnitState[];
  enemies: EnemyInstance[];
  projectiles: Projectile[];
  spawnQueue: SpawnQueueEntry[];
  activeFactions?: ActiveFactionSummary[];
  wishRevivesRemaining?: number;
  unlockedFactions?: readonly FactionId[];
  unitDamageDealt: Record<string, number>;
  affixes?: readonly EnemyAffixId[];
  bossPhaseTier?: 1 | 2 | 3;
  groudonPulseTimer?: number;
  leakedNormalCount: number;
  leakedBossCount: number;
  waveLeakDamageApplied: number;
  wipedOut?: boolean;
}

const BOSS_STUN_MULT = 0.5;
const BOSS_CC_IMMUNITY_SEC = 3.0;
const BOSS_TELEGRAPH_SEC = 1.0;

/**
 * Apply stun with Boss/Unstoppable/Tyranitar CC resistance: 50% duration and
 * 3s post-stun CC immunity so control teams cannot permanently stunlock them.
 */
function applyEnemyStun(enemy: EnemyInstance, rawDuration: number): boolean {
  if (!enemy.alive || rawDuration <= 0) return false;
  const hasCcResist =
    enemy.isBoss ||
    enemy.enemyId === "tyranitar" ||
    enemy.affixes?.includes("unstoppable") === true;
  if (hasCcResist) {
    if ((enemy.ccImmunityTimer ?? 0) > 0) {
      return false;
    }
    const reduced = rawDuration * BOSS_STUN_MULT;
    enemy.stunTimer = Math.max(enemy.stunTimer, reduced);
    enemy.ccImmunityTimer = BOSS_CC_IMMUNITY_SEC;
    return true;
  }
  enemy.stunTimer = Math.max(enemy.stunTimer, rawDuration);
  return true;
}

function getFactionTier(state: BattleState, factionId: FactionId): 0 | 2 | 4 | 6 {
  const found = state.activeFactions?.find((f) => f.factionId === factionId);
  return found ? found.activeTier : 0;
}

function unitHasFaction(unit: BattleUnitState, factionId: FactionId): boolean {
  return unit.factionId === factionId || unit.secondaryFactionId === factionId;
}

function stackBerserkForTeam(state: BattleState): void {
  const tier = getFactionTier(state, "berserk");
  if (tier === 0) return;
  const gain = tier === 6 ? 0.15 : tier === 4 ? 0.1 : 0.06;
  for (const ally of state.units) {
    if (ally.alive && unitHasFaction(ally, "berserk")) {
      ally.berserkBonusAtkPct += gain;
    }
  }
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function moveToward(
  x: number,
  y: number,
  tx: number,
  ty: number,
  maxDist: number,
): { x: number; y: number } {
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxDist || dist === 0) {
    return { x: tx, y: ty };
  }
  const ratio = maxDist / dist;
  return { x: x + dx * ratio, y: y + dy * ratio };
}

function compareId(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function getHeldItem(unit: BattleUnitState): HeldItemDef | null {
  return unit.heldItemId ? HELD_ITEMS[unit.heldItemId] : null;
}

function getImprintPower(skillId: string, level: number): number {
  const def = IMPRINT_SKILLS[skillId];
  if (!def) return 0;
  return def.basePower + def.perLevelPower * Math.max(0, level - 1);
}

function getElementSkillMultiplier(unit: BattleUnitState, skillElement: PokemonType): number {
  const item = getHeldItem(unit);
  if (item && item.elementAffinity === skillElement && item.elementSkillBonusPct) {
    return 1 + item.elementSkillBonusPct;
  }
  return 1;
}

export function createBattleState(
  roster: readonly UnitInstance[],
  wave: WaveConfig,
  baseHp: number,
  maxBaseHp: number,
  seed: number,
  options: CreateBattleOptions = {},
): BattleState {
  const rng = createSeededRng(seed);
  const atkMult = 1 + (options.teamAtkPct ?? 0) / 100;
  const hpMult = 1 + (options.teamHpPct ?? 0) / 100;
  const goldMultiplier = options.goldMultiplier ?? 1;

  const activeFactions = computeActiveFactions(roster, options.unlockedFactions);
  const combatRoster = roster.filter((u) => (u.eggWavesRemaining ?? 0) <= 0);
  const tierOf = (fid: FactionId): 0 | 2 | 4 | 6 =>
    activeFactions.find((f) => f.factionId === fid)?.activeTier ?? 0;
  const bastionTier = tierOf("bastion");
  const wishTier = tierOf("wish");
  const workshopTier = tierOf("workshop");
  const workshopLvBonus = workshopTier === 6 ? 3 : workshopTier === 4 ? 2 : workshopTier === 2 ? 1 : 0;
  const bastionShieldPct =
    bastionTier === 6 ? 0.42 : bastionTier === 4 ? 0.28 : bastionTier === 2 ? 0.15 : 0;
  const wishRevivesRemaining =
    wishTier === 6 ? 3 : wishTier === 4 ? 2 : wishTier === 2 ? 1 : 0;

  let teamAtkSpeedBonus = 0;
  const units: BattleUnitState[] = combatRoster.map((unit) => {
    const scaledMaxHp = Math.max(1, Math.round(unit.maxHp * hpMult));
    const scaledAtk = Math.max(1, Math.round(unit.atk * atkMult));
    const branch = getPromotionBranch(unit.speciesId, unit.promotionBranchId);
    let shieldHp = 0;
    if (branch?.startShieldPct) {
      shieldHp += Math.round(scaledMaxHp * branch.startShieldPct);
    }
    const belongsBastion =
      unit.factionId === "bastion" || unit.secondaryFactionId === "bastion";
    if (belongsBastion && bastionShieldPct > 0) {
      shieldHp += Math.round(scaledMaxHp * bastionShieldPct);
    }
    if ((options.startShieldHpPct ?? 0) > 0) {
      shieldHp += Math.round(scaledMaxHp * ((options.startShieldHpPct ?? 0) / 100));
    }
    for (const imp of unit.imprints) {
      const def = IMPRINT_SKILLS[imp.skillId];
      if (!def || def.trigger !== "on_battle_start") continue;
      const itemMult = unit.heldItemId && HELD_ITEMS[unit.heldItemId].elementAffinity === def.element
        ? 1 + (HELD_ITEMS[unit.heldItemId].elementSkillBonusPct ?? 0)
        : 1;
      const power = getImprintPower(imp.skillId, imp.level + workshopLvBonus) * itemMult;
      if (def.effect === "shield") {
        shieldHp += Math.round(scaledMaxHp * power);
      } else if (def.effect === "atk_speed_aura") {
        teamAtkSpeedBonus += power;
      }
    }

    const maxMana = getUnitMaxMana(unit);
    const baseStartMana = maxMana > 0 && (unit.evolutionStage >= 3 || unit.rarity === "legendary") ? 30 : 0;
    const bonusStartMana = maxMana > 0 ? Math.max(0, Math.round(options.teamStartMana ?? 0)) : 0;
    const startMana = maxMana > 0 ? Math.min(maxMana, baseStartMana + bonusStartMana) : 0;

    return {
      ...unit,
      maxHp: scaledMaxHp,
      hp: scaledMaxHp,
      atk: scaledAtk,
      cooldown: 0,
      alive: true,
      homeX: unit.x,
      homeY: unit.y,
      shieldHp,
      maxShieldHp: shieldHp,
      normalAttackCounter: 0,
      focusSashUsed: false,
      teamAtkSpeedBonus: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana,
      mana: startMana,
      skillAnimTimer: 0,
      moving: false,
      branchSkillName: branch?.skillName,
      branchSkillDamageMult: branch?.skillDamageMult ?? 1,
      branchRangeDelta: branch?.rangeDelta ?? 0,
      branchAtkSpeedBonusPct: branch?.atkSpeedBonusPct ?? 0,
      branchLifestealPct: branch?.lifestealPct ?? 0,
      branchManaOnKill: branch?.manaOnKill ?? 0,
      branchSpecialTrait: branch?.specialTrait,
      bloomHealUsed: false,
      berserkBonusAtkPct: 0,
      attackCount: 0,
      ascensionCooldown: 0,
      ascensionPeriodicTimer: 2.0,
      ascensionHasteTimer: 0,
    };
  });

  if (teamAtkSpeedBonus > 0) {
    for (const u of units) {
      u.teamAtkSpeedBonus = teamAtkSpeedBonus;
    }
  }

  const rawSpawns: Array<SpawnQueueEntry & { groupIdx: number; unitIdx: number }> = [];
  const laneMinY = BATTLEFIELD_BOUNDS.minY + LANE_PADDING_Y;
  const laneMaxY = BATTLEFIELD_BOUNDS.maxY - LANE_PADDING_Y;
  const laneSpan = Math.max(0, laneMaxY - laneMinY);

  wave.groups.forEach((group, groupIdx) => {
    const hpScale = group.hpScale ?? 1;
    const atkScale = group.atkScale ?? 1;
    for (let unitIdx = 0; unitIdx < group.count; unitIdx += 1) {
      rawSpawns.push({
        enemyId: group.enemyId,
        spawnAtSec: group.delaySec + group.intervalSec * unitIdx,
        hpScale,
        atkScale,
        laneY: laneMinY + rng() * laneSpan,
        spawned: false,
        groupIdx,
        unitIdx,
      });
    }
  });

  rawSpawns.sort((a, b) => {
    if (a.spawnAtSec !== b.spawnAtSec) return a.spawnAtSec - b.spawnAtSec;
    if (a.groupIdx !== b.groupIdx) return a.groupIdx - b.groupIdx;
    return a.unitIdx - b.unitIdx;
  });

  const spawnQueue: SpawnQueueEntry[] = rawSpawns.map(
    ({ enemyId, spawnAtSec, hpScale, atkScale, laneY, spawned }) => ({
      enemyId,
      spawnAtSec,
      hpScale,
      atkScale,
      laneY,
      spawned,
    }),
  );

  return {
    waveNumber: wave.waveNumber,
    clearGoldBonus: wave.clearGoldBonus,
    goldMultiplier,
    killGoldBonus: options.killGoldBonus,
    isJudgmentWave: options.isJudgmentWave === true,
    bossBreachDamage: options.bossBreachDamage,
    judgmentBreachDamage: options.judgmentBreachDamage,
    teamSkillDmgPct: options.teamSkillDmgPct,
    teamAtkSpeedPct: options.teamAtkSpeedPct,
    everyNAttacksBonusShot: options.everyNAttacksBonusShot,
    teamCritRatePct: options.teamCritRatePct,
    teamCritDmgPct: options.teamCritDmgPct,
    critManaGain: options.critManaGain,
    doubleStrikeEveryN: options.doubleStrikeEveryN,
    startShieldHpPct: options.startShieldHpPct,
    shieldedAtkPct: options.shieldedAtkPct,
    thornsReflectPct: options.thornsReflectPct,
    thornsManaGain: options.thornsManaGain,
    shieldNovaBurst: options.shieldNovaBurst,
    status: "running",
    elapsedSec: 0,
    baseHp: Math.max(0, baseHp),
    maxBaseHp: Math.max(1, maxBaseHp),
    goldEarned: 0,
    nextEntitySeq: 1,
    rngState: rng,
    units,
    enemies: [],
    projectiles: [],
    spawnQueue,
    activeFactions,
    wishRevivesRemaining,
    unlockedFactions: options.unlockedFactions,
    unitDamageDealt: {},
    affixes: wave.affixes ? [...wave.affixes] : undefined,
    bossPhaseTier: wave.bossPhaseTier,
    groudonPulseTimer: 7.5,
    leakedNormalCount: 0,
    leakedBossCount: 0,
    waveLeakDamageApplied: 0,
    wipedOut: false,
  };
}

function findNearestEnemy(unit: BattleUnitState, enemies: readonly EnemyInstance[]): EnemyInstance | null {
  let best: EnemyInstance | null = null;
  let bestDist = Infinity;

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const d = distance(unit.x, unit.y, enemy.x, enemy.y);
    if (
      d < bestDist ||
      (d === bestDist &&
        best !== null &&
        (enemy.x < best.x || (enemy.x === best.x && compareId(enemy.instanceId, best.instanceId) < 0)))
    ) {
      best = enemy;
      bestDist = d;
    }
  }
  return best;
}

function findNearestAlly(enemy: EnemyInstance, units: readonly BattleUnitState[]): BattleUnitState | null {
  let best: BattleUnitState | null = null;
  let bestDist = Infinity;

  for (const unit of units) {
    if (!unit.alive) continue;
    const d = distance(enemy.x, enemy.y, unit.x, unit.y);
    if (
      d < bestDist ||
      (d === bestDist &&
        best !== null &&
        (unit.x > best.x || (unit.x === best.x && compareId(unit.instanceId, best.instanceId) < 0)))
    ) {
      best = unit;
      bestDist = d;
    }
  }
  return best;
}

function applyDamageToEnemy(
  state: BattleState,
  enemy: EnemyInstance,
  sourceId: string,
  attackerElement: PokemonType,
  rawAmount: number,
  isAoe: boolean,
  isCrit: boolean,
  events: BattleEvent[],
): number {
  if (!enemy.alive) return 0;
  const effectiveness = getTypeEffectiveness(attackerElement, enemy.element, enemy.secondaryType);
  const attacker = state.units.find((u) => u.instanceId === sourceId);
  let bonusMult = 1;
  if ((enemy.armorShredTimer ?? 0) > 0) {
    bonusMult *= 1.22;
  }
  if (attacker) {
    if (enemy.burnTimer > 0 && unitHasFaction(attacker, "sun")) {
      const sunTier = getFactionTier(state, "sun");
      bonusMult *= sunTier === 6 ? 1.65 : sunTier === 4 ? 1.4 : sunTier === 2 ? 1.2 : 1;
    }
    if ((enemy.cursedTimer ?? 0) > 0) {
      const curseTier = getFactionTier(state, "curse");
      bonusMult *= curseTier === 6 ? 1.55 : curseTier === 4 ? 1.35 : curseTier === 2 ? 1.2 : 1;
    }
  }
  // 刺甲贝硬壳减伤 40% + 班基拉斯扬沙全敌光环减伤 15%
  if ((enemy.shellArmorTimer ?? 0) > 0) {
    bonusMult *= 0.6;
  }
  if (
    enemy.enemyId !== "tyranitar" &&
    state.enemies.some((other) => other.alive && other.enemyId === "tyranitar")
  ) {
    bonusMult *= 0.85;
  }
  let dmg = Math.max(1, Math.round(rawAmount * effectiveness * bonusMult));
  if ((enemy.shieldHp ?? 0) > 0) {
    const absorbed = Math.min(enemy.shieldHp!, dmg);
    enemy.shieldHp = (enemy.shieldHp ?? 0) - absorbed;
    dmg -= absorbed;
  }
  if (dmg > 0) {
    enemy.hp -= dmg;
  }
  enemy.hitFlashTimer = HIT_FLASH_DURATION;
  state.unitDamageDealt[sourceId] = (state.unitDamageDealt[sourceId] ?? 0) + dmg;

  // 熔岩蜗牛受击反伤（仅近战直接命中）
  if (
    attacker &&
    attacker.alive &&
    enemy.alive &&
    enemy.enemyId === "magcargo" &&
    distance(attacker.x, attacker.y, enemy.x, enemy.y) <= 78
  ) {
    const thorns = Math.max(2, Math.round(enemy.atk * 0.25));
    attacker.hp = Math.max(1, attacker.hp - thorns);
  }

  // 词缀「狂暴」：低于 40% 血量狂暴红光
  if (
    enemy.alive &&
    !enemy.enraged &&
    enemy.hp > 0 &&
    enemy.hp <= enemy.maxHp * 0.4 &&
    enemy.affixes?.includes("berserk")
  ) {
    enemy.enraged = true;
  }

  // 耿鬼半血瞬移切入我方后排并解除控制
  if (
    enemy.alive &&
    enemy.enemyId === "gengar" &&
    !enemy.blinkUsed &&
    enemy.hp > 0 &&
    enemy.hp <= enemy.maxHp * 0.5
  ) {
    enemy.blinkUsed = true;
    enemy.stunTimer = 0;
    enemy.slowTimer = 0;
    enemy.slowFactor = 0;
    enemy.x = Math.max(BATTLEFIELD_BOUNDS.minX + 120, enemy.x - 165);
  }

  // 二/三阶段 Boss 半血触发力场护盾 + 清控 + 召护卫（盖欧卡额外降雨回血）
  if (
    enemy.alive &&
    enemy.isBoss &&
    !enemy.bossPhaseTriggered &&
    (state.bossPhaseTier ?? 1) >= 2 &&
    enemy.hp > 0 &&
    enemy.hp <= enemy.maxHp * 0.5
  ) {
    enemy.bossPhaseTriggered = true;
    enemy.stunTimer = 0;
    enemy.slowTimer = 0;
    enemy.slowFactor = 0;
    const shieldAdd = Math.round(enemy.maxHp * 0.25);
    enemy.shieldHp = (enemy.shieldHp ?? 0) + shieldAdd;
    enemy.maxShieldHp = Math.max(enemy.maxShieldHp ?? 0, enemy.shieldHp);
    if (enemy.enemyId === "boss_kyogre") {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + Math.round(enemy.maxHp * 0.1));
    }
    const guardId =
      enemy.enemyId === "boss_groudon"
        ? "golem"
        : enemy.enemyId === "boss_kyogre"
          ? "sneasel"
          : enemy.enemyId === "boss_raikou"
            ? "manectric"
            : enemy.enemyId === "boss_palkia"
              ? "absol"
              : "onix";
    const guardArch = ENEMY_ARCHETYPES[guardId];
    if (guardArch) {
      for (let g = 0; g < 2; g += 1) {
        const gScale = Math.max(1, enemy.maxHp / (ENEMY_ARCHETYPES[enemy.enemyId]?.baseHp ?? 1400));
        const gId = `enemy_${state.nextEntitySeq}`;
        state.nextEntitySeq += 1;
        state.enemies.push({
          instanceId: gId,
          enemyId: guardId,
          element: guardArch.element,
          isBoss: false,
          maxHp: Math.max(1, Math.round(guardArch.baseHp * gScale * 0.5)),
          hp: Math.max(1, Math.round(guardArch.baseHp * gScale * 0.5)),
          atk: Math.max(1, Math.round(guardArch.baseAtk * Math.max(1, gScale * 0.4))),
          attackRange: guardArch.attackRange,
          attackInterval: guardArch.attackInterval,
          moveSpeed: guardArch.moveSpeed,
          goldReward: guardArch.goldReward,
          x: Math.min(BATTLEFIELD_BOUNDS.maxX, enemy.x + 48 + g * 34),
          y: Math.max(BATTLEFIELD_BOUNDS.minY + 8, Math.min(BATTLEFIELD_BOUNDS.maxY - 8, enemy.y + (g === 0 ? -18 : 18))),
          cooldown: 0.4,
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
          maxMana: 100,
          mana: 0,
          skillAnimTimer: 0,
          moving: false,
        });
      }
    }
  }

  if (attacker && attacker.alive && dmg > 0) {
    if (enemy.burnTimer > 0 && unitHasFaction(attacker, "sun")) {
      const sunTier = getFactionTier(state, "sun");
      const burnHealPct = sunTier === 6 ? 0.16 : sunTier === 4 ? 0.1 : 0;
      if (burnHealPct > 0) {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.max(1, Math.round(dmg * burnHealPct)));
      }
    }
    if (attacker.branchLifestealPct > 0) {
      const bloomTier = getFactionTier(state, "bloom");
      const healMult = bloomTier === 6 ? 1.5 : bloomTier === 4 ? 1.35 : bloomTier === 2 ? 1.2 : 1;
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.max(1, Math.round(dmg * attacker.branchLifestealPct * healMult)));
    }
  }

  events.push({
    type: "damage",
    team: "ally",
    sourceId,
    targetId: enemy.instanceId,
    amount: dmg,
    x: enemy.x,
    y: enemy.y,
    isAoe,
    effectiveness,
    isCrit,
  });

  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.alive = false;
    // 熔岩蜗牛阵亡自爆
    if (enemy.enemyId === "magcargo") {
      const blastDmg = Math.max(4, Math.round(enemy.atk * 1.15));
      for (const ally of state.units) {
        if (ally.alive && distance(enemy.x, enemy.y, ally.x, ally.y) <= 95) {
          applyDamageToUnit(state, ally, enemy.instanceId, enemy.element, blastDmg, true, events);
        }
      }
    }
    if (attacker && attacker.alive && attacker.maxMana > 0 && attacker.branchManaOnKill > 0) {
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + attacker.branchManaOnKill);
    }
    const reward =
      Math.max(1, Math.round(enemy.goldReward * (state.goldMultiplier ?? 1))) +
      Math.max(0, Math.floor(state.killGoldBonus ?? 0));
    state.goldEarned += reward;
    events.push({
      type: "enemy_killed",
      enemyId: enemy.enemyId,
      instanceId: enemy.instanceId,
      goldReward: reward,
      x: enemy.x,
      y: enemy.y,
    });
  }
  return dmg;
}

function applyDamageToUnit(
  state: BattleState,
  unit: BattleUnitState,
  sourceId: string,
  attackerElement: PokemonType,
  rawAmount: number,
  isAoe: boolean,
  events: BattleEvent[],
): void {
  if (!unit.alive) return;
  const effectiveness = getTypeEffectiveness(attackerElement, unit.element, unit.secondaryType);
  let remaining = Math.max(1, Math.round(rawAmount * effectiveness));

  // 诅咒阵营：攻击者挂载 5 秒易伤诅咒
  if (unitHasFaction(unit, "curse") && getFactionTier(state, "curse") >= 2) {
    const attackerEnemy = state.enemies.find((e) => e.instanceId === sourceId && e.alive);
    if (attackerEnemy) {
      attackerEnemy.cursedTimer = 5;
    }
  }

  const hadShieldBeforeHit = unit.shieldHp > 0;
  // 铁壁阵营：护盾存续期间减伤并反弹护盾伤害
  if (unit.shieldHp > 0 && unitHasFaction(unit, "bastion")) {
    const bTier = getFactionTier(state, "bastion");
    const dr = bTier === 6 ? 0.28 : bTier === 4 ? 0.2 : bTier === 2 ? 0.12 : 0;
    remaining = Math.max(1, Math.round(remaining * (1 - dr)));
    const thornPct = bTier === 6 ? 0.4 : bTier === 4 ? 0.25 : bTier === 2 ? 0.15 : 0;
    if (thornPct > 0) {
      const attackerEnemy = state.enemies.find((e) => e.instanceId === sourceId && e.alive);
      if (attackerEnemy) {
        const reflectDmg = Math.max(8, Math.round(unit.shieldHp * thornPct));
        applyDamageToEnemy(state, attackerEnemy, unit.instanceId, unit.element, reflectDmg, false, false, events);
      }
    }
  }

  // 荆棘电容核心：受击反弹 35%（有盾翻倍至 70%）并额外回蓝
  if ((state.thornsReflectPct ?? 0) > 0) {
    const attackerEnemy = state.enemies.find((e) => e.instanceId === sourceId && e.alive);
    if (attackerEnemy) {
      const coreReflectPct = ((state.thornsReflectPct ?? 0) / 100) * (hadShieldBeforeHit ? 2 : 1);
      const coreReflectDmg = Math.max(1, Math.round(rawAmount * coreReflectPct));
      applyDamageToEnemy(state, attackerEnemy, unit.instanceId, unit.element, coreReflectDmg, false, false, events);
    }
    if (unit.maxMana > 0 && (state.thornsManaGain ?? 0) > 0 && unit.hp > 0) {
      unit.mana = Math.min(unit.maxMana, unit.mana + (state.thornsManaGain ?? 0));
    }
  }

  if (unit.shieldHp > 0) {
    const absorbed = Math.min(unit.shieldHp, remaining);
    unit.shieldHp -= absorbed;
    remaining -= absorbed;
  }

  // 反震超新星核心：破盾瞬间爆发范围反震波并眩晕 0.6s
  if (state.shieldNovaBurst && hadShieldBeforeHit && unit.shieldHp <= 0) {
    const novaDmg = Math.max(
      1,
      Math.round(unit.maxHp * 0.28 + (unit.maxShieldHp ?? 0) * 0.45),
    );
    events.push({
      type: "combat_proc",
      kind: "shield_nova",
      sourceId: unit.instanceId,
      x: unit.x,
      y: unit.y,
      value: novaDmg,
    });
    for (const e of state.enemies) {
      if (e.alive && distance(unit.x, unit.y, e.x, e.y) <= 115) {
        applyDamageToEnemy(state, e, unit.instanceId, unit.element, novaDmg, true, false, events);
        applyEnemyStun(e, 0.6);
      }
    }
  }

  if (remaining > 0) {
    const item = getHeldItem(unit);
    if (
      unit.hp - remaining <= 0 &&
      item?.focusSashOnce &&
      !unit.focusSashUsed
    ) {
      unit.focusSashUsed = true;
      unit.hp = 1;
      events.push({
        type: "combat_proc",
        kind: "focus_sash",
        sourceId: unit.instanceId,
        x: unit.x,
        y: unit.y,
      });
    } else {
      unit.hp -= remaining;
    }
  }

  // 进阶被动属性技能：受击反震触发（on_hit）
  if (unit.hp > 0 && unit.ascensionSkillId && (unit.ascensionCooldown ?? 0) <= 0) {
    const asc = getAscensionSkillDef(unit.ascensionSkillId);
    if (asc && asc.trigger === "on_hit") {
      const attackerEnemy = state.enemies.find((e) => e.instanceId === sourceId && e.alive);
      if (attackerEnemy) {
        triggerAscensionSkill(state, unit, attackerEnemy, events);
      }
    }
  }

  // 祝福阵营：首次跌破半血瞬间急救回血
  if (unit.hp > 0 && !unit.bloomHealUsed && unit.hp <= unit.maxHp * 0.5 && unitHasFaction(unit, "bloom")) {
    const blTier = getFactionTier(state, "bloom");
    if (blTier >= 2) {
      unit.bloomHealUsed = true;
      const pct = blTier === 6 ? 0.5 : blTier === 4 ? 0.38 : 0.25;
      const healAmt = Math.round(unit.maxHp * pct);
      unit.hp = Math.min(unit.maxHp, unit.hp + healAmt);
      events.push({
        type: "combat_proc",
        kind: "bloom_heal",
        sourceId: unit.instanceId,
        x: unit.x,
        y: unit.y,
        value: healAmt,
      });
    }
  }

  unit.hitFlashTimer = HIT_FLASH_DURATION;
  if (unit.maxMana > 0 && unit.hp > 0) {
    unit.mana = Math.min(unit.maxMana, unit.mana + MANA_ON_HIT);
  }

  events.push({
    type: "damage",
    team: "enemy",
    sourceId,
    targetId: unit.instanceId,
    amount: remaining,
    x: unit.x,
    y: unit.y,
    isAoe,
    effectiveness,
  });

  if (unit.hp <= 0) {
    // 舍身阵营：先触发叠攻与范围亡爆（搭配祈愿可实现爆破后复生二次亡爆！）
    stackBerserkForTeam(state);
    if (unitHasFaction(unit, "berserk")) {
      const bkTier = getFactionTier(state, "berserk");
      if (bkTier >= 2) {
        const mult = bkTier === 6 ? 2.5 : bkTier === 4 ? 1.8 : 1.2;
        const blastDmg = Math.max(1, Math.round(unit.atk * (1 + unit.berserkBonusAtkPct) * mult));
        events.push({
          type: "combat_proc",
          kind: "berserk_blast",
          sourceId: unit.instanceId,
          x: unit.x,
          y: unit.y,
          value: blastDmg,
        });
        for (const e of state.enemies) {
          if (e.alive && distance(unit.x, unit.y, e.x, e.y) <= 135) {
            applyDamageToEnemy(state, e, unit.instanceId, unit.element, blastDmg, true, false, events);
          }
        }
      }
    }

    // 祈愿阵营：消耗全队复活次数原地复生
    if ((state.wishRevivesRemaining ?? 0) > 0) {
      const wTier = getFactionTier(state, "wish");
      const revivePct = wTier === 6 ? 0.9 : wTier === 4 ? 0.65 : 0.45;
      state.wishRevivesRemaining = (state.wishRevivesRemaining ?? 1) - 1;
      unit.hp = Math.max(1, Math.round(unit.maxHp * revivePct));
      unit.alive = true;
      events.push({
        type: "combat_proc",
        kind: "wish_revive",
        sourceId: unit.instanceId,
        x: unit.x,
        y: unit.y,
        value: unit.hp,
      });
      return;
    }

    unit.hp = 0;
    unit.alive = false;

    events.push({
      type: "unit_killed",
      instanceId: unit.instanceId,
      x: unit.x,
      y: unit.y,
    });
  }
}

function resolveAllyOnAttackImprints(
  state: BattleState,
  unit: BattleUnitState,
  primaryTarget: EnemyInstance,
  dealtDamage: number,
  events: BattleEvent[],
): void {
  const wsTier = getFactionTier(state, "workshop");
  const imprintLvBonus = wsTier === 6 ? 3 : wsTier === 4 ? 2 : wsTier === 2 ? 1 : 0;
  const wsPowerMult = wsTier === 6 ? 1.45 : wsTier === 4 ? 1.28 : wsTier === 2 ? 1.14 : 1;
  const wsChanceBonus = wsTier === 6 ? 0.25 : wsTier === 4 ? 0.15 : wsTier === 2 ? 0.08 : 0;
  for (const imp of unit.imprints) {
    const def = IMPRINT_SKILLS[imp.skillId];
    if (!def || def.trigger !== "on_attack") continue;
    if (def.effect === "crit_boost") continue; // Handled before damage calc

    const effectiveChance = Math.min(1, def.procChance + wsChanceBonus);
    if (effectiveChance < 1 && state.rngState() > effectiveChance) {
      continue;
    }

    const power = getImprintPower(imp.skillId, imp.level + imprintLvBonus) * wsPowerMult * getElementSkillMultiplier(unit, def.element);
    const imprintStab = hasStab(def.element, unit.element, unit.secondaryType) ? STAB_MULTIPLIER : 1;

    if (def.effect === "burn" && primaryTarget.alive) {
      const sunTier = getFactionTier(state, "sun");
      const burnMult = sunTier === 6 ? 2.3 : sunTier === 4 ? 1.8 : sunTier === 2 ? 1.4 : 1;
      primaryTarget.burnTimer = Math.max(primaryTarget.burnTimer, def.durationSec ?? 3);
      primaryTarget.burnDps = Math.max(primaryTarget.burnDps, power * burnMult * imprintStab);
      events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: primaryTarget.instanceId, effect: "burn" });
    } else if (def.effect === "slow" && primaryTarget.alive) {
      primaryTarget.slowTimer = Math.max(primaryTarget.slowTimer, def.durationSec ?? 2.5);
      primaryTarget.slowFactor = Math.max(primaryTarget.slowFactor, Math.min(0.6, power));
      events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: primaryTarget.instanceId, effect: "slow" });
    } else if (def.effect === "lifesteal" && dealtDamage > 0) {
      const heal = Math.max(1, Math.round(dealtDamage * power));
      unit.hp = Math.min(unit.maxHp, unit.hp + heal);
      events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: unit.instanceId, effect: "lifesteal" });
    } else if (def.effect === "aoe_blast") {
      const radius = def.radius ?? 90;
      const splashDmg = Math.max(1, Math.round(unit.atk * power * imprintStab));
      for (const enemy of state.enemies) {
        if (!enemy.alive || enemy.instanceId === primaryTarget.instanceId) continue;
        if (distance(primaryTarget.x, primaryTarget.y, enemy.x, enemy.y) <= radius) {
          applyDamageToEnemy(state, enemy, unit.instanceId, def.element, splashDmg, true, false, events);
        }
      }
      events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: primaryTarget.instanceId, effect: "aoe_blast" });
    } else if (def.effect === "stun_chain" && primaryTarget.alive) {
      const dur = def.durationSec ?? 0.6;
      applyEnemyStun(primaryTarget, dur);
      const radius = def.radius ?? 110;
      const nearby = state.enemies.find(
        (e) =>
          e.alive &&
          e.instanceId !== primaryTarget.instanceId &&
          distance(primaryTarget.x, primaryTarget.y, e.x, e.y) <= radius,
      );
      if (nearby) {
        applyEnemyStun(nearby, dur * 0.75);
        applyDamageToEnemy(state, nearby, unit.instanceId, def.element, unit.atk * power * imprintStab, false, false, events);
      }
      events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: primaryTarget.instanceId, effect: "stun_chain" });
    } else if (def.effect === "execute" && primaryTarget.alive) {
      if (primaryTarget.hp / primaryTarget.maxHp <= EXECUTE_HP_THRESHOLD) {
        const bonus = Math.max(1, Math.round(unit.atk * power * imprintStab));
        applyDamageToEnemy(state, primaryTarget, unit.instanceId, def.element, bonus, false, true, events);
        events.push({ type: "imprint_proc", skillId: def.id, sourceId: unit.instanceId, targetId: primaryTarget.instanceId, effect: "execute" });
      }
    }
  }
}

/** 触发限界突破进阶被动属性技能（全 18 属性 × 9 种效果，自动享本系 +30% STAB 与双属性克制）。 */
function triggerAscensionSkill(
  state: BattleState,
  unit: BattleUnitState,
  target: EnemyInstance,
  events: BattleEvent[],
): void {
  const skill = getAscensionSkillDef(unit.ascensionSkillId);
  if (!skill || !unit.alive || !target.alive) return;

  unit.ascensionCooldown = skill.cooldownSec ?? 1.5;
  const stabMult = hasStab(skill.type, unit.element, unit.secondaryType) ? STAB_MULTIPLIER : 1.0;
  const skillDmgBonus = state.teamSkillDmgPct && state.teamSkillDmgPct > 0 ? 1 + state.teamSkillDmgPct / 100 : 1;
  const baseDmg = Math.max(
    1,
    Math.round(unit.atk * (1 + unit.berserkBonusAtkPct) * skill.powerMult * stabMult * skillDmgBonus),
  );
  const radius = skill.radius ?? 110;
  let totalDealt = 0;

  if (skill.effectKind === "aoe_burst" || skill.effectKind === "dot_field" || skill.effectKind === "armor_shred") {
    for (const e of state.enemies) {
      if (!e.alive || distance(target.x, target.y, e.x, e.y) > radius) continue;
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
      if (skill.effectKind === "armor_shred" || skill.id === "asc_ground_quake") {
        e.armorShredTimer = Math.max(e.armorShredTimer ?? 0, 4.0);
      }
      if (skill.type === "fire" && skill.effectKind === "dot_field") {
        e.burnTimer = Math.max(e.burnTimer, 3.5);
        e.burnDps = Math.max(e.burnDps, baseDmg * 0.25);
      }
      if (skill.type === "ice") {
        e.slowTimer = Math.max(e.slowTimer, 3.0);
        e.slowFactor = Math.max(e.slowFactor, skill.id === "asc_ice_blizzard" ? 0.45 : 0.28);
      } else if (skill.type === "ground" && skill.effectKind === "aoe_burst") {
        e.slowTimer = Math.max(e.slowTimer, 2.0);
        e.slowFactor = Math.max(e.slowFactor, 0.22);
      } else if (skill.type === "poison" && skill.effectKind === "dot_field") {
        e.burnTimer = Math.max(e.burnTimer, 3.0);
        e.burnDps = Math.max(e.burnDps, baseDmg * 0.22);
      } else if (skill.id === "asc_psychic_future") {
        applyEnemyStun(e, 0.55);
      }
    }
  } else if (skill.effectKind === "chain_bolt") {
    const chainLimit = skill.id === "asc_electric_storm" ? 4 : skill.id === "asc_bug_uturn" ? 2 : 3;
    const hitList = [
      target,
      ...state.enemies.filter((e) => e.alive && e.instanceId !== target.instanceId && distance(target.x, target.y, e.x, e.y) <= radius),
    ].slice(0, chainLimit);
    for (const e of hitList) {
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
      if (skill.type === "electric") {
        applyEnemyStun(e, 0.45);
      }
    }
  } else if (skill.effectKind === "line_beam") {
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const inLine = e.instanceId === target.instanceId || (Math.abs(e.y - unit.y) <= 34 && e.x >= unit.x - 10);
      if (!inLine) continue;
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
      if (skill.id === "asc_steel_beam") {
        e.armorShredTimer = Math.max(e.armorShredTimer ?? 0, 3.5);
      }
    }
  } else if (skill.effectKind === "shield_counter") {
    const shieldGain = Math.round(unit.maxHp * 0.1);
    unit.shieldHp = Math.min(Math.round(unit.maxHp * 0.65), unit.shieldHp + shieldGain);
    unit.maxShieldHp = Math.max(unit.maxShieldHp ?? 0, unit.shieldHp);
    for (const e of state.enemies) {
      if (!e.alive || distance(unit.x, unit.y, e.x, e.y) > radius) continue;
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
    }
  } else if (skill.effectKind === "lifesteal_nova") {
    for (const e of state.enemies) {
      if (!e.alive || distance(target.x, target.y, e.x, e.y) > radius) continue;
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
    }
    const healAmt = Math.max(1, Math.round(totalDealt * 0.35));
    if (skill.id === "asc_grass_bloom") {
      for (const ally of state.units) {
        if (ally.alive) {
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(healAmt * 0.55));
        }
      }
    } else {
      unit.hp = Math.min(unit.maxHp, unit.hp + healAmt);
    }
  } else if (skill.effectKind === "execute_strike") {
    const execMult = target.hp <= target.maxHp * 0.5 ? 1.35 : 1.0;
    totalDealt += applyDamageToEnemy(
      state,
      target,
      unit.instanceId,
      skill.type,
      Math.round(baseDmg * execMult),
      false,
      true,
      events,
    );
  } else if (skill.effectKind === "team_haste_buff") {
    for (const ally of state.units) {
      if (ally.alive) {
        ally.ascensionHasteTimer = Math.max(ally.ascensionHasteTimer ?? 0, 3.5);
      }
    }
    for (const e of state.enemies) {
      if (!e.alive || distance(target.x, target.y, e.x, e.y) > radius) continue;
      totalDealt += applyDamageToEnemy(state, e, unit.instanceId, skill.type, baseDmg, true, false, events);
    }
  }

  events.push({
    type: "ascension_proc",
    sourceId: unit.instanceId,
    skillId: skill.id,
    skillType: skill.type,
    skillName: skill.name,
    effectKind: skill.effectKind,
    fromX: unit.x,
    fromY: unit.y,
    toX: target.x,
    toY: target.y,
    damage: totalDealt,
  });
}

function computeAllyAttackDamage(
  state: BattleState,
  unit: BattleUnitState,
  target?: EnemyInstance,
): { damage: number; isCrit: boolean } {
  const item = getHeldItem(unit);
  const shieldAtkBonus =
    unit.shieldHp > 0 && (state.shieldedAtkPct ?? 0) > 0
      ? (state.shieldedAtkPct ?? 0) / 100
      : 0;
  let atk = unit.atk * (1 + (item?.atkBonusPct ?? 0) + unit.berserkBonusAtkPct + shieldAtkBonus);

  let critChance = (item?.critChanceBonus ?? 0) + (state.teamCritRatePct ?? 0) / 100;
  let critMult = (item?.critMultiplier ?? BASE_CRIT_MULTIPLIER) + (state.teamCritDmgPct ?? 0) / 100;

  if (
    target &&
    (target.slowTimer > 0 || target.stunTimer > 0) &&
    unitHasFaction(unit, "overdrive")
  ) {
    const odTier = getFactionTier(state, "overdrive");
    critChance += odTier === 6 ? 0.35 : odTier === 4 ? 0.22 : odTier === 2 ? 0.12 : 0;
  }

  const wsTier = getFactionTier(state, "workshop");
  const workshopLvBonus = wsTier === 6 ? 3 : wsTier === 4 ? 2 : wsTier === 2 ? 1 : 0;
  for (const imp of unit.imprints) {
    const def = IMPRINT_SKILLS[imp.skillId];
    if (def && def.effect === "crit_boost") {
      critChance += getImprintPower(imp.skillId, imp.level + workshopLvBonus) * getElementSkillMultiplier(unit, def.element);
      critMult = Math.max(critMult, 1.8);
    }
  }

  let isCrit = false;
  if (critChance > 0 && state.rngState() < critChance) {
    atk *= critMult;
    isCrit = true;
    if (unit.maxMana > 0 && (state.critManaGain ?? 0) > 0) {
      unit.mana = Math.min(unit.maxMana, unit.mana + (state.critManaGain ?? 0));
    }
  }

  return { damage: Math.max(1, Math.round(atk)), isCrit };
}

/**
 * Advance the battle simulation deterministically by `dt` seconds (clamped to [0, 0.1]).
 */
export function stepBattle(state: BattleState, dt: number): BattleEvent[] {
  if (state.status !== "running") {
    return [];
  }

  const clampedDt = Math.max(0, Math.min(MAX_STEP_DT, dt));
  const events: BattleEvent[] = [];

  // 1. Advance timers + Leftovers regen
  state.elapsedSec += clampedDt;
  for (const unit of state.units) {
    unit.cooldown = Math.max(0, unit.cooldown - clampedDt);
    unit.hitFlashTimer = Math.max(0, unit.hitFlashTimer - clampedDt);
    unit.attackAnimTimer = Math.max(0, unit.attackAnimTimer - clampedDt);
    unit.skillAnimTimer = Math.max(0, unit.skillAnimTimer - clampedDt);
    unit.moving = false;
    if (unit.alive) {
      if (unit.maxMana > 0) {
        unit.mana = Math.min(unit.maxMana, unit.mana + MANA_PASSIVE_PER_SEC * clampedDt);
      }
      const item = getHeldItem(unit);
      if (item?.regenPctPerSec) {
        unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * item.regenPctPerSec * clampedDt);
      }
      if ((unit.atkSlowTimer ?? 0) > 0) {
        unit.atkSlowTimer = Math.max(0, (unit.atkSlowTimer ?? 0) - clampedDt);
      }
      if ((unit.ascensionCooldown ?? 0) > 0) {
        unit.ascensionCooldown = Math.max(0, (unit.ascensionCooldown ?? 0) - clampedDt);
      }
      if ((unit.ascensionHasteTimer ?? 0) > 0) {
        unit.ascensionHasteTimer = Math.max(0, (unit.ascensionHasteTimer ?? 0) - clampedDt);
      }
      if (unit.ascensionSkillId) {
        const asc = getAscensionSkillDef(unit.ascensionSkillId);
        if (asc && asc.trigger === "periodic") {
          unit.ascensionPeriodicTimer = (unit.ascensionPeriodicTimer ?? asc.cooldownSec ?? 4.5) - clampedDt;
          if (unit.ascensionPeriodicTimer <= 0) {
            const pTarget = findNearestEnemy(unit, state.enemies);
            if (pTarget) {
              unit.ascensionPeriodicTimer = asc.cooldownSec ?? 4.5;
              triggerAscensionSkill(state, unit, pTarget, events);
            } else {
              unit.ascensionPeriodicTimer = 0.4;
            }
          }
        }
      }
      // 友军中毒持续掉血（阿柏怪剧毒）
      if ((unit.poisonTimer ?? 0) > 0) {
        unit.poisonTimer = Math.max(0, (unit.poisonTimer ?? 0) - clampedDt);
        unit.poisonTickAccum = (unit.poisonTickAccum ?? 0) + clampedDt;
        if (unit.poisonTickAccum >= 0.5) {
          unit.poisonTickAccum -= 0.5;
          const pd = Math.max(1, Math.round((unit.poisonDps ?? 2) * 0.5));
          unit.hp = Math.max(1, unit.hp - pd);
        }
        if (unit.poisonTimer <= 0) {
          unit.poisonDps = 0;
        }
      }
    }
  }

  // 固拉多存活时周期性岩浆脉冲
  if (state.enemies.some((e) => e.alive && e.enemyId === "boss_groudon")) {
    state.groudonPulseTimer = (state.groudonPulseTimer ?? 7.5) - clampedDt;
    if (state.groudonPulseTimer <= 0) {
      state.groudonPulseTimer = 7.5;
      const gBoss = state.enemies.find((e) => e.alive && e.enemyId === "boss_groudon")!;
      for (const ally of state.units) {
        if (ally.alive) {
          applyDamageToUnit(state, ally, gBoss.instanceId, "fire", Math.round(gBoss.atk * 0.45), true, events);
        }
      }
    }
  }

  for (const enemy of state.enemies) {
    enemy.cooldown = Math.max(0, enemy.cooldown - clampedDt);
    enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - clampedDt);
    enemy.attackAnimTimer = Math.max(0, enemy.attackAnimTimer - clampedDt);
    enemy.skillAnimTimer = Math.max(0, enemy.skillAnimTimer - clampedDt);
    enemy.moving = false;
    if ((enemy.shellArmorTimer ?? 0) > 0) {
      enemy.shellArmorTimer = Math.max(0, (enemy.shellArmorTimer ?? 0) - clampedDt);
    }
    if (enemy.alive && enemy.maxMana > 0 && enemy.stunTimer <= 0) {
      enemy.mana = Math.min(enemy.maxMana, enemy.mana + MANA_PASSIVE_PER_SEC * clampedDt);
    }
    // 词缀「再生」：每秒回复 1% 最大生命（Boss 减半 0.5%）
    if (enemy.alive && enemy.affixes?.includes("regen") && enemy.hp < enemy.maxHp) {
      const regenRate = enemy.isBoss ? 0.005 : 0.01;
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * regenRate * clampedDt);
    }
    enemy.slowTimer = Math.max(0, enemy.slowTimer - clampedDt);
    if (enemy.slowTimer <= 0) {
      enemy.slowFactor = 0;
    }
    if (enemy.stunTimer > 0) {
      enemy.stunTimer = Math.max(0, enemy.stunTimer - clampedDt);
    } else if ((enemy.ccImmunityTimer ?? 0) > 0) {
      enemy.ccImmunityTimer = Math.max(0, (enemy.ccImmunityTimer ?? 0) - clampedDt);
    }
    if ((enemy.bossTelegraphTimer ?? 0) > 0) {
      enemy.bossTelegraphTimer = Math.max(0, (enemy.bossTelegraphTimer ?? 0) - clampedDt);
      if (enemy.bossTelegraphTimer === 0) {
        enemy.bossTelegraphReady = true;
      }
    }
    enemy.cursedTimer = Math.max(0, (enemy.cursedTimer ?? 0) - clampedDt);
    enemy.armorShredTimer = Math.max(0, (enemy.armorShredTimer ?? 0) - clampedDt);

    // Burn DOT tick (every 0.5s)
    if (enemy.alive && enemy.burnTimer > 0) {
      enemy.burnTimer = Math.max(0, enemy.burnTimer - clampedDt);
      enemy.burnTickAccum += clampedDt;
      if (enemy.burnTickAccum >= 0.5) {
        enemy.burnTickAccum -= 0.5;
        applyDamageToEnemy(state, enemy, "burn", "fire", enemy.burnDps * 0.5, false, false, events);
      }
      if (enemy.burnTimer <= 0) {
        enemy.burnDps = 0;
      }
    }
  }

  // 2. Spawn due enemies
  for (const entry of state.spawnQueue) {
    if (entry.spawned || entry.spawnAtSec > state.elapsedSec) {
      continue;
    }
    entry.spawned = true;
    const archetype = ENEMY_ARCHETYPES[entry.enemyId];
    if (!archetype) continue;

    const maxHp = Math.max(1, Math.round(archetype.baseHp * entry.hpScale));
    const atk = Math.max(1, Math.round(archetype.baseAtk * entry.atkScale));
    const instanceId = `enemy_${state.nextEntitySeq}`;
    state.nextEntitySeq += 1;

    const initialAffixes = state.affixes && state.affixes.length > 0 ? [...state.affixes] : undefined;
    let initShield = 0;
    if (initialAffixes?.includes("iron_wall")) {
      initShield += Math.round(maxHp * 0.2);
    }
    if (entry.enemyId === "onix" && state.waveNumber >= 6) {
      initShield += Math.round(maxHp * 0.25);
    }
    const enemyMaxMana = archetype.isBoss
      ? 100
      : state.waveNumber >= 6 ||
          entry.enemyId === "golem" ||
          entry.enemyId === "torkoal" ||
          entry.enemyId === "dewgong" ||
          entry.enemyId === "cloyster" ||
          entry.enemyId === "dragonite" ||
          entry.enemyId === "raticate" ||
          entry.enemyId === "jolteon" ||
          entry.enemyId === "flareon" ||
          entry.enemyId === "snorlax" ||
          entry.enemyId === "typhlosion" ||
          entry.enemyId === "crobat" ||
          entry.enemyId === "heracross" ||
          entry.enemyId === "skarmory" ||
          entry.enemyId === "donphan" ||
          entry.enemyId === "nidoking" ||
          entry.enemyId === "kingdra" ||
          entry.enemyId === "porygon2" ||
          entry.enemyId === "blaziken" ||
          entry.enemyId === "aggron" ||
          entry.enemyId === "manectric" ||
          entry.enemyId === "sharpedo" ||
          entry.enemyId === "flygon" ||
          entry.enemyId === "milotic" ||
          entry.enemyId === "absol" ||
          entry.enemyId === "metagross" ||
          entry.enemyId === "latios" ||
          entry.enemyId === "garchomp" ||
          entry.enemyId === "rhyperior" ||
          entry.enemyId === "mamoswine"
        ? 100
        : 0;

    const enemy: EnemyInstance = {
      instanceId,
      enemyId: entry.enemyId,
      element: archetype.element,
      secondaryType: archetype.secondaryType ?? null,
      isBoss: archetype.isBoss,
      maxHp,
      hp: maxHp,
      atk,
      attackRange: archetype.attackRange,
      attackInterval: archetype.attackInterval,
      moveSpeed: archetype.moveSpeed,
      goldReward: archetype.goldReward,
      x: BATTLEFIELD_BOUNDS.maxX,
      y: entry.laneY,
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
      maxMana: enemyMaxMana,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
      shieldHp: initShield,
      maxShieldHp: initShield,
      shellArmorTimer: entry.enemyId === "cloyster" ? 5.0 : 0,
      rampStacks: 0,
      affixes: initialAffixes,
    };
    state.enemies.push(enemy);
    events.push({
      type: "enemy_spawned",
      enemyId: enemy.enemyId,
      instanceId: enemy.instanceId,
      x: enemy.x,
      y: enemy.y,
    });
  }

  // 3. Update allied Pokémon
  for (const unit of state.units) {
    if (!unit.alive) continue;
    const species = POKEMON_SPECIES[unit.speciesId];
    const item = getHeldItem(unit);
    const moveSpeed = species.moveSpeed * (1 + (item?.moveSpeedBonusPct ?? 0));
    const rainTier = unitHasFaction(unit, "rain") ? getFactionTier(state, "rain") : 0;
    const rainAtkSpd = rainTier === 6 ? 0.55 : rainTier === 4 ? 0.35 : rainTier === 2 ? 0.18 : 0;
    const rainManaBonus = rainTier === 6 ? 12 : rainTier === 4 ? 7 : rainTier === 2 ? 4 : 0;
    const coreAtkSpd = (state.teamAtkSpeedPct ?? 0) / 100;
    const hasteBonus = (unit.ascensionHasteTimer ?? 0) > 0 ? 0.22 : 0;
    const atkSpeedMult =
      Math.max(
        0.55,
        (1 + (item?.atkSpeedBonusPct ?? 0) + unit.teamAtkSpeedBonus + unit.branchAtkSpeedBonusPct + rainAtkSpd + coreAtkSpd + hasteBonus) *
          ((unit.atkSlowTimer ?? 0) > 0 ? 0.72 : 1),
      );
    const effectiveInterval = Math.max(0.2, unit.attackInterval / atkSpeedMult);
    const effectiveRange = species.attackRange + unit.branchRangeDelta;

    const target = findNearestEnemy(unit, state.enemies);
    if (!target) {
      if (distance(unit.x, unit.y, unit.homeX, unit.homeY) > HOME_RETURN_EPSILON) {
        const nextPos = moveToward(unit.x, unit.y, unit.homeX, unit.homeY, moveSpeed * clampedDt);
        unit.x = nextPos.x;
        unit.y = nextPos.y;
        unit.moving = true;
      }
      continue;
    }

    const dist = distance(unit.x, unit.y, target.x, target.y);
    if (dist <= effectiveRange) {
      if (unit.cooldown <= 0) {
        unit.cooldown = effectiveInterval;
        const { damage, isCrit } = computeAllyAttackDamage(state, unit, target);
        const isRanged = species.role === "ranged" || species.role === "aoe" || unit.branchRangeDelta >= 40;
        const isAoe = species.role === "aoe";
        const castSkill = unit.maxMana > 0 && unit.mana >= unit.maxMana;

        if (castSkill) {
          unit.mana = 0;
          unit.skillAnimTimer = SKILL_ANIM_DURATION;
          unit.attackAnimTimer = 0;

          let skillMult =
            (unit.evolutionStage >= 3 || unit.rarity === "legendary"
              ? SKILL_MULT_TIER3
              : SKILL_MULT_TIER2) * unit.branchSkillDamageMult;
          if (unitHasFaction(unit, "arcane")) {
            const arTier = getFactionTier(state, "arcane");
            skillMult *= arTier === 6 ? 1.65 : arTier === 4 ? 1.45 : arTier === 2 ? 1.25 : 1;
            const refund = arTier === 6 ? 38 : arTier === 4 ? 25 : arTier === 2 ? 15 : 0;
            unit.mana = Math.min(unit.maxMana, unit.mana + refund);
          }
          if (unit.branchSpecialTrait === "mana_refund") {
            unit.mana = Math.min(unit.maxMana, unit.mana + 18);
          } else if (unit.branchSpecialTrait === "shield_thorns") {
            unit.shieldHp += Math.round(unit.maxHp * 0.12);
          }
          if (state.shieldNovaBurst && unit.shieldHp > 0) {
            const novaDmg = Math.max(
              1,
              Math.round(unit.maxHp * 0.28 + Math.max(unit.shieldHp, unit.maxShieldHp ?? 0) * 0.45),
            );
            events.push({
              type: "combat_proc",
              kind: "shield_nova",
              sourceId: unit.instanceId,
              x: unit.x,
              y: unit.y,
              value: novaDmg,
            });
            for (const e of state.enemies) {
              if (e.alive && distance(unit.x, unit.y, e.x, e.y) <= 115) {
                applyDamageToEnemy(state, e, unit.instanceId, unit.element, novaDmg, true, false, events);
                applyEnemyStun(e, 0.6);
              }
            }
          } else if (unit.branchSpecialTrait === "team_heal") {
            const lowest = state.units
              .filter((u) => u.alive)
              .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
            if (lowest) {
              const blTier = getFactionTier(state, "bloom");
              const hm = blTier === 6 ? 1.5 : blTier === 4 ? 1.35 : blTier === 2 ? 1.2 : 1;
              lowest.hp = Math.min(lowest.maxHp, lowest.hp + Math.round(lowest.maxHp * 0.14 * hm));
            }
          } else if (unit.branchSpecialTrait === "self_blast") {
            skillMult *= 1.35;
            unit.hp = Math.max(1, unit.hp - Math.round(unit.hp * 0.2));
            stackBerserkForTeam(state);
          } else if (unit.branchSpecialTrait === "burn_aoe") {
            const sunTier = getFactionTier(state, "sun");
            const burnMult = sunTier === 6 ? 2.3 : sunTier === 4 ? 1.8 : sunTier === 2 ? 1.4 : 1;
            const burnDps = unit.atk * 0.22 * burnMult;
            target.burnTimer = Math.max(target.burnTimer, 3);
            target.burnDps = Math.max(target.burnDps, burnDps);
            for (const other of state.enemies) {
              if (!other.alive || other.instanceId === target.instanceId) continue;
              if (distance(target.x, target.y, other.x, other.y) <= 90) {
                other.burnTimer = Math.max(other.burnTimer, 3);
                other.burnDps = Math.max(other.burnDps, burnDps);
              }
            }
            events.push({
              type: "imprint_proc",
              skillId: "branch_burn_aoe",
              sourceId: unit.instanceId,
              targetId: target.instanceId,
              effect: "burn",
            });
          } else if (unit.branchSpecialTrait === "chain_stun") {
            applyEnemyStun(target, 0.45);
          }

          if (unitHasFaction(unit, "sun")) {
            const sunTier = getFactionTier(state, "sun");
            if (sunTier >= 2) {
              const burnMult = sunTier === 6 ? 2.3 : sunTier === 4 ? 1.8 : 1.4;
              target.burnTimer = Math.max(target.burnTimer, 3);
              target.burnDps = Math.max(target.burnDps, unit.atk * 0.22 * burnMult);
            }
          }
          if (unitHasFaction(unit, "curse") && getFactionTier(state, "curse") >= 2) {
            target.cursedTimer = 5;
            for (const other of state.enemies) {
              if (other.alive && other.instanceId !== target.instanceId && distance(target.x, target.y, other.x, other.y) <= 95) {
                other.cursedTimer = 5;
              }
            }
          }
          if (unitHasFaction(unit, "bastion")) {
            const bTier = getFactionTier(state, "bastion");
            const refreshPct = bTier === 6 ? 0.16 : bTier === 4 ? 0.1 : 0;
            if (refreshPct > 0) {
              unit.shieldHp = Math.min(Math.round(unit.maxHp * 0.5), unit.shieldHp + Math.round(unit.maxHp * refreshPct));
            }
          }
          if (unitHasFaction(unit, "berserk")) {
            stackBerserkForTeam(state);
          }
          if (unitHasFaction(unit, "overdrive")) {
            const odTier = getFactionTier(state, "overdrive");
            const shocks = odTier === 6 ? 3 : odTier === 4 ? 2 : odTier === 2 ? 1 : 0;
            const shockMult = odTier === 6 ? 0.85 : odTier === 4 ? 0.55 : 0.35;
            if (shocks > 0) {
              const targets = state.enemies.filter((e) => e.alive).slice(0, shocks);
              for (const st of targets) {
                const shockDmg = Math.max(1, Math.round(unit.atk * (1 + unit.berserkBonusAtkPct) * shockMult));
                applyDamageToEnemy(state, st, unit.instanceId, "electric", shockDmg, false, false, events);
                st.slowTimer = Math.max(st.slowTimer, 1.5);
                st.slowFactor = Math.max(st.slowFactor, 0.2);
                applyEnemyStun(st, 0.5);
                events.push({
                  type: "combat_proc",
                  kind: "overdrive_stun",
                  sourceId: unit.instanceId,
                  x: st.x,
                  y: st.y,
                });
              }
            }
          }
          if (item && item.elementAffinity === unit.element && item.elementSkillBonusPct) {
            skillMult *= 1 + item.elementSkillBonusPct;
          }
          if (state.teamSkillDmgPct && state.teamSkillDmgPct > 0) {
            skillMult *= 1 + state.teamSkillDmgPct / 100;
          }
          // STAB 本系一致加成：主动大招与主属性一致 +30%
          if (hasStab(unit.element, unit.element, unit.secondaryType)) {
            skillMult *= STAB_MULTIPLIER;
          }
          const skillDamage = Math.max(1, Math.round(damage * skillMult));

          events.push({
            type: "attack_cast",
            team: "ally",
            sourceId: unit.instanceId,
            speciesId: unit.speciesId,
            evolutionStage: unit.evolutionStage,
            element: unit.element,
            fromX: unit.x,
            fromY: unit.y,
            toX: target.x,
            toY: target.y,
            isRanged,
            isAoe: isAoe || !isRanged,
            isCrit,
            isSkill: true,
          });

          if (isRanged) {
            const projectileId = `proj_${state.nextEntitySeq}`;
            state.nextEntitySeq += 1;
            state.projectiles.push({
              id: projectileId,
              team: "ally",
              element: unit.element,
              sourceId: unit.instanceId,
              targetId: target.instanceId,
              x: unit.x,
              y: unit.y,
              targetX: target.x,
              targetY: target.y,
              speed: PROJECTILE_SPEED_ALLY,
              damage: skillDamage,
              aoeRadius: species.aoeRadius ?? RANGED_SKILL_DEFAULT_AOE,
              colorHex: species.colorHex,
              speciesId: unit.speciesId,
              evolutionStage: unit.evolutionStage,
              isSkill: true,
              isCrit,
            });
          } else {
            let totalDealt = applyDamageToEnemy(state, target, unit.instanceId, unit.element, skillDamage, true, isCrit, events);
            const splashDmg = Math.max(1, Math.round(skillDamage * 0.65));
            for (const other of state.enemies) {
              if (!other.alive || other.instanceId === target.instanceId) continue;
              if (distance(target.x, target.y, other.x, other.y) <= MELEE_SKILL_AOE_RADIUS) {
                totalDealt += applyDamageToEnemy(state, other, unit.instanceId, unit.element, splashDmg, true, false, events);
              }
            }
            resolveAllyOnAttackImprints(state, unit, target, totalDealt, events);
          }

          // 进阶被动属性技能：施法联动 / 普攻计数 / 暴击触发
          if (unit.ascensionSkillId && target.alive) {
            const asc = getAscensionSkillDef(unit.ascensionSkillId);
            unit.attackCount = (unit.attackCount ?? 0) + 1;
            if (asc) {
              if (asc.trigger === "on_skill_cast") {
                triggerAscensionSkill(state, unit, target, events);
              } else if (asc.trigger === "every_n_attacks" && unit.attackCount % (asc.triggerEveryN ?? 3) === 0) {
                triggerAscensionSkill(state, unit, target, events);
              } else if (asc.trigger === "on_crit" && isCrit && (unit.ascensionCooldown ?? 0) <= 0) {
                triggerAscensionSkill(state, unit, target, events);
              }
            }
          }
        } else {
          unit.attackAnimTimer = ATTACK_ANIM_DURATION;
          if (unit.maxMana > 0) {
            unit.mana = Math.min(unit.maxMana, unit.mana + MANA_ON_ATTACK + rainManaBonus);
          }
          const nextCounter = (unit.normalAttackCounter ?? 0) + 1;
          unit.normalAttackCounter = nextCounter;
          if ((state.doubleStrikeEveryN ?? 0) > 0 && nextCounter % (state.doubleStrikeEveryN ?? 1) === 0 && target.alive) {
            const extraDmg = Math.max(1, Math.round(damage * 0.75));
            applyDamageToEnemy(state, target, unit.instanceId, unit.element, extraDmg, false, isCrit, events);
            if (isCrit) {
              const splash = Math.max(1, Math.round(extraDmg * 0.5));
              for (const other of state.enemies) {
                if (other.alive && other.instanceId !== target.instanceId && distance(target.x, target.y, other.x, other.y) <= 72) {
                  applyDamageToEnemy(state, other, unit.instanceId, unit.element, splash, true, false, events);
                }
              }
            }
            events.push({
              type: "combat_proc",
              kind: "phantom_strike",
              sourceId: unit.instanceId,
              x: target.x,
              y: target.y,
              value: extraDmg,
            });
          } else if (
            (state.everyNAttacksBonusShot ?? 0) > 0 &&
            nextCounter % (state.everyNAttacksBonusShot ?? 1) === 0 &&
            target.alive
          ) {
            const bonusDmg = Math.max(1, Math.round(damage * 0.65));
            applyDamageToEnemy(state, target, unit.instanceId, unit.element, bonusDmg, false, false, events);
            events.push({
              type: "combat_proc",
              kind: "phantom_strike",
              sourceId: unit.instanceId,
              x: target.x,
              y: target.y,
              value: bonusDmg,
            });
          }

          events.push({
            type: "attack_cast",
            team: "ally",
            sourceId: unit.instanceId,
            speciesId: unit.speciesId,
            evolutionStage: unit.evolutionStage,
            element: unit.element,
            fromX: unit.x,
            fromY: unit.y,
            toX: target.x,
            toY: target.y,
            isRanged,
            isAoe,
            isCrit,
            isSkill: false,
          });

          if (isRanged) {
            const projectileId = `proj_${state.nextEntitySeq}`;
            state.nextEntitySeq += 1;
            state.projectiles.push({
              id: projectileId,
              team: "ally",
              element: unit.element,
              sourceId: unit.instanceId,
              targetId: target.instanceId,
              x: unit.x,
              y: unit.y,
              targetX: target.x,
              targetY: target.y,
              speed: PROJECTILE_SPEED_ALLY,
              damage,
              aoeRadius: species.aoeRadius ? Math.round(species.aoeRadius * 0.65) : 0,
              colorHex: species.colorHex,
              speciesId: unit.speciesId,
              evolutionStage: unit.evolutionStage,
              isSkill: false,
              isCrit,
            });
          } else {
            const dealt = applyDamageToEnemy(state, target, unit.instanceId, unit.element, damage, false, isCrit, events);
            resolveAllyOnAttackImprints(state, unit, target, dealt, events);
          }

          // 进阶被动属性技能：普攻计数 / 暴击触发
          if (unit.ascensionSkillId && target.alive) {
            const asc = getAscensionSkillDef(unit.ascensionSkillId);
            unit.attackCount = (unit.attackCount ?? 0) + 1;
            if (asc) {
              if (asc.trigger === "every_n_attacks" && unit.attackCount % (asc.triggerEveryN ?? 3) === 0) {
                triggerAscensionSkill(state, unit, target, events);
              } else if (asc.trigger === "on_crit" && isCrit && (unit.ascensionCooldown ?? 0) <= 0) {
                triggerAscensionSkill(state, unit, target, events);
              }
            }
          }
        }
      }
    } else {
      // 横向推进为主，浅景深 Y 轴仅温和对齐（Slotbound 横版地平面手感）
      const dx = target.x - unit.x;
      const dy = target.y - unit.y;
      const stepX = Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * clampedDt);
      const stepY = Math.sign(dy) * Math.min(Math.abs(dy), moveSpeed * 0.35 * clampedDt);
      unit.x = Math.max(BATTLEFIELD_BOUNDS.minX, Math.min(BATTLEFIELD_BOUNDS.maxX, unit.x + stepX));
      unit.y = Math.max(BATTLEFIELD_BOUNDS.minY, Math.min(BATTLEFIELD_BOUNDS.maxY, unit.y + stepY));
      unit.moving = Math.abs(stepX) > 0.01 || Math.abs(stepY) > 0.01;
    }
  }

  // 4. Update enemies
  for (const enemy of state.enemies) {
    if (!enemy.alive || enemy.stunTimer > 0) continue;
    // Boss telegraphing pauses movement and normal attacks for 1s before firing ultimate
    if ((enemy.bossTelegraphTimer ?? 0) > 0) continue;
    const speedScale = 1 - enemy.slowFactor;
    const swiftBoost = enemy.enemyId === "rattata" && enemy.hp < enemy.maxHp * 0.5 && state.waveNumber >= 11 ? 1.4 : 1;
    const moveSpeed = enemy.moveSpeed * speedScale * swiftBoost;
    const enrageSpd = enemy.enraged ? 1.35 : 1;
    const rampSpd = 1 + Math.min(0.6, (enemy.rampStacks ?? 0) * 0.1);
    const effectiveInterval = enemy.attackInterval / Math.max(0.4, speedScale * enrageSpd * rampSpd);

    // 狃拉刺客：优先切入最靠后（x 最小）的我方单位
    const target =
      enemy.enemyId === "sneasel"
        ? state.units.filter((u) => u.alive).sort((a, b) => a.x - b.x)[0] ?? null
        : findNearestAlly(enemy, state.units);
    const distToAlly = target ? distance(enemy.x, enemy.y, target.x, target.y) : Infinity;

    if (target && (enemy.bossTelegraphReady || (distToAlly <= enemy.attackRange && enemy.cooldown <= 0))) {
      const wantsUltimate = enemy.maxMana > 0 && enemy.mana >= enemy.maxMana;
      if (enemy.isBoss && wantsUltimate && !enemy.bossTelegraphReady) {
        enemy.bossTelegraphTimer = BOSS_TELEGRAPH_SEC;
        events.push({
          type: "boss_telegraph",
          sourceId: enemy.instanceId,
          enemyId: enemy.enemyId,
          x: enemy.x,
          y: enemy.y,
          duration: BOSS_TELEGRAPH_SEC,
        });
        continue;
      }

      if (enemy.cooldown <= 0 || enemy.bossTelegraphReady) {
        enemy.cooldown = effectiveInterval;
        const archetype = ENEMY_ARCHETYPES[enemy.enemyId];
        const isRangedEnemy =
          archetype?.isRanged === true ||
          enemy.enemyId === "arbok" ||
          enemy.enemyId === "boss_mewtwo";
        const castSkill = enemy.bossTelegraphReady === true || wantsUltimate;
        enemy.bossTelegraphReady = false;

        if (castSkill) {
          enemy.mana = 0;
          enemy.skillAnimTimer = SKILL_ANIM_DURATION;
          enemy.attackAnimTimer = 0;
        } else {
          enemy.attackAnimTimer = ATTACK_ANIM_DURATION;
          if (enemy.maxMana > 0) {
            enemy.mana = Math.min(enemy.maxMana, enemy.mana + BOSS_MANA_ON_ATTACK);
          }
        }

        if (enemy.enemyId === "scizor") {
          enemy.rampStacks = Math.min(6, (enemy.rampStacks ?? 0) + 1);
        }

        const atkMult = enemy.enraged ? 1.25 : 1;
        const baseOut = Math.max(1, Math.round(enemy.atk * atkMult));
        const outDmg = castSkill
          ? Math.max(
              1,
              Math.round(
                baseOut *
                  (enemy.isBoss ? (state.bossPhaseTier === 3 ? 2.05 : BOSS_SKILL_MULT) : 1.45),
              ),
            )
          : baseOut;
        events.push({
          type: "attack_cast",
          team: "enemy",
          sourceId: enemy.instanceId,
          speciesId: enemy.enemyId,
          element: enemy.element,
          fromX: enemy.x,
          fromY: enemy.y,
          toX: target.x,
          toY: target.y,
          isRanged: isRangedEnemy,
          isAoe: castSkill,
          isSkill: castSkill,
        });

        // 煤炭龟满蓝给附近友军套岩盾
        if (castSkill && enemy.enemyId === "torkoal") {
          for (const allyE of state.enemies) {
            if (allyE.alive && distance(enemy.x, enemy.y, allyE.x, allyE.y) <= 140) {
              const add = Math.round(allyE.maxHp * 0.2);
              allyE.shieldHp = (allyE.shieldHp ?? 0) + add;
              allyE.maxShieldHp = Math.max(allyE.maxShieldHp ?? 0, allyE.shieldHp);
            }
          }
        }

        // 阿柏怪普攻挂中毒
        if (enemy.enemyId === "arbok") {
          target.poisonTimer = 3.0;
          target.poisonDps = Math.max(target.poisonDps ?? 0, enemy.atk * 0.3);
        }
        // 白海狮普攻降攻速
        if (enemy.enemyId === "dewgong") {
          target.atkSlowTimer = Math.max(target.atkSlowTimer ?? 0, 2.5);
        }

        if (isRangedEnemy) {
          // 剧毒齐射：阿柏怪满蓝双目标
          const extraTargets =
            castSkill && enemy.enemyId === "arbok"
              ? state.units.filter((u) => u.alive && u.instanceId !== target.instanceId).slice(0, 1)
              : [];
          const shotTargets = [target, ...extraTargets];
          for (const shotTarget of shotTargets) {
            const projectileId = `proj_${state.nextEntitySeq}`;
            state.nextEntitySeq += 1;
            state.projectiles.push({
              id: projectileId,
              team: "enemy",
              element: enemy.element,
              sourceId: enemy.instanceId,
              targetId: shotTarget.instanceId,
              x: enemy.x,
              y: enemy.y,
              targetX: shotTarget.x,
              targetY: shotTarget.y,
              speed: enemy.enemyId === "dragonite" && castSkill ? 520 : PROJECTILE_SPEED_ENEMY,
              damage: outDmg,
              aoeRadius: castSkill
                ? enemy.enemyId === "dragonite" || enemy.enemyId === "dewgong"
                  ? 96
                  : BOSS_SKILL_AOE_RADIUS
                : 0,
              colorHex: archetype?.colorHex ?? "#94A3B8",
              speciesId: enemy.enemyId,
              isSkill: castSkill,
            });
          }
          // 快龙破坏光线：额外穿透所有接近直线上的友军
          if (castSkill && enemy.enemyId === "dragonite") {
            for (const ally of state.units) {
              if (!ally.alive || ally.instanceId === target.instanceId) continue;
              if (Math.abs(ally.y - enemy.y) <= 28 && ally.x < enemy.x) {
                applyDamageToUnit(state, ally, enemy.instanceId, enemy.element, Math.round(outDmg * 0.65), true, events);
              }
            }
          }
        } else {
          // 巨钳螳螂斩杀残血目标额外 +40%
          const finalMelee =
            enemy.enemyId === "scizor" && target.hp <= target.maxHp * 0.35
              ? Math.round(outDmg * 1.4)
              : outDmg;
          applyDamageToUnit(state, target, enemy.instanceId, enemy.element, finalMelee, castSkill, events);
          // 隆隆岩/大岩蛇满蓝范围重击
          if (castSkill && (enemy.enemyId === "onix" || enemy.enemyId === "golem")) {
            for (const ally of state.units) {
              if (!ally.alive || ally.instanceId === target.instanceId) continue;
              if (distance(target.x, target.y, ally.x, ally.y) <= 78) {
                applyDamageToUnit(state, ally, enemy.instanceId, enemy.element, Math.round(outDmg * 0.6), true, events);
                ally.atkSlowTimer = Math.max(ally.atkSlowTimer ?? 0, 1.8);
              }
            }
          }
        }
      }
    } else if (target && distToAlly <= ENEMY_AGGRO_RANGE) {
      // 横向向左平推为主，仅温和微调 Y 轴对齐目标
      const dx = target.x - enemy.x;
      const dy = target.y - enemy.y;
      const stepX = Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * clampedDt);
      const stepY = Math.sign(dy) * Math.min(Math.abs(dy), moveSpeed * 0.3 * clampedDt);
      enemy.x = Math.max(BATTLEFIELD_BOUNDS.minX, Math.min(BATTLEFIELD_BOUNDS.maxX, enemy.x + stepX));
      enemy.y = Math.max(BATTLEFIELD_BOUNDS.minY, Math.min(BATTLEFIELD_BOUNDS.maxY, enemy.y + stepY));
      enemy.moving = Math.abs(stepX) > 0.01 || Math.abs(stepY) > 0.01;
    } else {
      enemy.x -= moveSpeed * clampedDt;
      enemy.moving = moveSpeed > 0;
    }

    if (enemy.alive && enemy.x <= BATTLEFIELD_BOUNDS.minX) {
      if (enemy.isBoss) {
        state.leakedBossCount += 1;
      } else {
        state.leakedNormalCount += 1;
      }
      enemy.alive = false;
      enemy.hp = 0;
      const bossExtra = state.bossBreachDamage ?? DEFAULT_BOSS_LEAK_EXTRA_DAMAGE;
      const leakRes = computeWaveLeakDamage(
        state.leakedNormalCount,
        state.leakedBossCount,
        bossExtra,
      );
      const delta = Math.max(0, leakRes.damage - state.waveLeakDamageApplied);
      state.waveLeakDamageApplied = leakRes.damage;
      state.baseHp = Math.max(0, state.baseHp - delta);
      events.push({
        type: "base_breached",
        enemyId: enemy.enemyId,
        damage: delta,
        baseHpRemaining: state.baseHp,
        totalWaveLeaked: leakRes.totalLeaked,
        totalWaveBossLeaked: leakRes.bossLeaked,
        totalWaveDamage: leakRes.damage,
      });
    }
  }

  // 5. Update projectiles
  const survivingProjectiles: Projectile[] = [];
  for (const proj of state.projectiles) {
    if (proj.team === "ally") {
      const liveTarget = state.enemies.find((e) => e.instanceId === proj.targetId && e.alive);
      if (liveTarget) {
        proj.targetX = liveTarget.x;
        proj.targetY = liveTarget.y;
      }
    } else {
      const liveTarget = state.units.find((u) => u.instanceId === proj.targetId && u.alive);
      if (liveTarget) {
        proj.targetX = liveTarget.x;
        proj.targetY = liveTarget.y;
      }
    }

    const remainingDist = distance(proj.x, proj.y, proj.targetX, proj.targetY);
    const stepDist = proj.speed * clampedDt;

    if (remainingDist <= stepDist || remainingDist === 0) {
      const impactX = proj.targetX;
      const impactY = proj.targetY;

      if (proj.team === "ally") {
        const attacker = state.units.find((u) => u.instanceId === proj.sourceId);
        if (proj.aoeRadius > 0) {
          let primaryTarget: EnemyInstance | undefined;
          let totalDealt = 0;
          for (const enemy of state.enemies) {
            if (!enemy.alive) continue;
            if (distance(impactX, impactY, enemy.x, enemy.y) <= proj.aoeRadius) {
              if (!primaryTarget) primaryTarget = enemy;
              totalDealt += applyDamageToEnemy(state, enemy, proj.sourceId, proj.element, proj.damage, true, proj.isCrit === true, events);
            }
          }
          if (attacker && attacker.alive && primaryTarget) {
            resolveAllyOnAttackImprints(state, attacker, primaryTarget, totalDealt, events);
          }
        } else {
          const direct = state.enemies.find((e) => e.instanceId === proj.targetId && e.alive);
          if (direct) {
            const dealt = applyDamageToEnemy(state, direct, proj.sourceId, proj.element, proj.damage, false, proj.isCrit === true, events);
            if (attacker && attacker.alive) {
              resolveAllyOnAttackImprints(state, attacker, direct, dealt, events);
            }
          }
        }
      } else {
        if (proj.aoeRadius > 0) {
          for (const ally of state.units) {
            if (!ally.alive) continue;
            if (distance(impactX, impactY, ally.x, ally.y) <= proj.aoeRadius) {
              applyDamageToUnit(state, ally, proj.sourceId, proj.element, proj.damage, true, events);
            }
          }
        } else {
          const direct = state.units.find((u) => u.instanceId === proj.targetId && u.alive);
          if (direct) {
            applyDamageToUnit(state, direct, proj.sourceId, proj.element, proj.damage, false, events);
          }
        }
      }
    } else {
      const nextPos = moveToward(proj.x, proj.y, proj.targetX, proj.targetY, stepDist);
      proj.x = nextPos.x;
      proj.y = nextPos.y;
      survivingProjectiles.push(proj);
    }
  }
  state.projectiles = survivingProjectiles;

  // 5.5 团灭快结：若我方已部署单位全部阵亡（且祈愿复活已耗尽），立即按剩余敌怪分档结算本波漏怪
  const hasRemainingThreat =
    state.enemies.some((e) => e.alive) || state.spawnQueue.some((entry) => !entry.spawned);
  if (
    state.baseHp > 0 &&
    state.units.length > 0 &&
    state.units.every((u) => !u.alive) &&
    hasRemainingThreat
  ) {
    let remNormal = 0;
    let remBoss = 0;
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      if (enemy.isBoss) remBoss += 1;
      else remNormal += 1;
      enemy.alive = false;
      enemy.hp = 0;
    }
    for (const entry of state.spawnQueue) {
      if (entry.spawned) continue;
      if (ENEMY_ARCHETYPES[entry.enemyId]?.isBoss) remBoss += 1;
      else remNormal += 1;
      entry.spawned = true;
    }
    state.projectiles = state.projectiles.filter((p) => p.team !== "enemy");
    state.leakedNormalCount += remNormal;
    state.leakedBossCount += remBoss;
    state.wipedOut = true;
    const bossExtra = state.bossBreachDamage ?? DEFAULT_BOSS_LEAK_EXTRA_DAMAGE;
    const leakRes = computeWaveLeakDamage(
      state.leakedNormalCount,
      state.leakedBossCount,
      bossExtra,
    );
    const delta = Math.max(0, leakRes.damage - state.waveLeakDamageApplied);
    state.waveLeakDamageApplied = leakRes.damage;
    state.baseHp = Math.max(0, state.baseHp - delta);
    events.push({
      type: "base_breached",
      enemyId: remBoss > 0 ? "boss" : "wave_wipe",
      damage: delta,
      baseHpRemaining: state.baseHp,
      totalWaveLeaked: leakRes.totalLeaked,
      totalWaveBossLeaked: leakRes.bossLeaked,
      totalWaveDamage: leakRes.damage,
      isWipeSummary: true,
    });
  }

  // 6. Check victory / defeat end conditions
  if (state.baseHp <= 0) {
    state.status = "defeat";
    events.push({ type: "battle_defeat", waveNumber: state.waveNumber });
    return events;
  }

  const allSpawned = state.spawnQueue.every((entry) => entry.spawned);
  const anyAliveEnemies = state.enemies.some((enemy) => enemy.alive);
  const anyEnemyProjectiles = state.projectiles.some((proj) => proj.team === "enemy");

  if (allSpawned && !anyAliveEnemies && !anyEnemyProjectiles) {
    state.status = "victory";
    const scaledClearBonus = Math.max(
      0,
      Math.round(state.clearGoldBonus * (state.goldMultiplier ?? 1)),
    );
    state.goldEarned += scaledClearBonus;
    let mvpUnitId: string | undefined;
    let mvpDamage = 0;
    for (const [id, dmg] of Object.entries(state.unitDamageDealt)) {
      if (id === "burn") continue;
      if (dmg > mvpDamage) {
        mvpDamage = dmg;
        mvpUnitId = id;
      }
    }
    events.push({
      type: "wave_cleared",
      waveNumber: state.waveNumber,
      goldEarned: state.goldEarned,
      clearGoldBonus: scaledClearBonus,
      mvpUnitId,
      mvpDamage: mvpUnitId ? mvpDamage : undefined,
      leakedCount: state.leakedNormalCount + state.leakedBossCount,
      leakedBossCount: state.leakedBossCount,
      hpLostAmount: state.waveLeakDamageApplied,
      wiped: state.wipedOut === true,
    });
  }

  return events;
}
