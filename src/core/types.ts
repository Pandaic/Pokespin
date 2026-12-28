/**
 * SpinLegion (Pokémon × Slotbound edition) authoritative domain contracts.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports allowed.
 * Shared across data tables, deterministic game engine, renderer, and input layer.
 */

export type BaseElementType =
  | "fire"
  | "water"
  | "grass"
  | "electric"
  | "psychic";

export type UnlockableElementType =
  | "ice"
  | "dragon"
  | "fighting"
  | "steel"
  | "dark"
  | "normal";

/** 老虎机可上场属性（5 基础 + 6 局外星尘树解锁 = 11）。 */
export type ElementType = BaseElementType | UnlockableElementType;

/** 完整 18 种原版宝可梦属性（用于克制表、双属性觉醒、进阶被动技能与敌怪属性）。 */
export type PokemonType =
  | ElementType
  | "poison"
  | "ground"
  | "flying"
  | "bug"
  | "rock"
  | "ghost"
  | "fairy";

export type AscensionTrigger =
  | "every_n_attacks"
  | "on_skill_cast"
  | "on_crit"
  | "on_hit"
  | "periodic";

export type AscensionEffectKind =
  | "aoe_burst"
  | "chain_bolt"
  | "line_beam"
  | "dot_field"
  | "shield_counter"
  | "armor_shred"
  | "lifesteal_nova"
  | "execute_strike"
  | "team_haste_buff";

export interface AscensionSkillDef {
  id: string;
  name: string;
  type: PokemonType;
  rarity: RarityId;
  trigger: AscensionTrigger;
  effectKind: AscensionEffectKind;
  /** every_n_attacks 时触发所需攻击次数 */
  triggerEveryN?: number;
  /** on_crit / on_hit / periodic 冷却时间（秒） */
  cooldownSec?: number;
  /** 伤害/护盾/回复倍率（基于攻击力或最大生命） */
  powerMult: number;
  /** 范围效果半径（像素） */
  radius?: number;
  description: string;
}

export type SlotSymbolId = ElementType | "joker";

/**
 * 5-tier rarity ladder inspired by PokéCatch Online & Slotbound.
 * Directly determines Imprint Slot count (1..5) and Absorb LV conversion gain.
 */
export type RarityId =
  | "common"
  | "uncommon"
  | "rare"
  | "epic"
  | "legendary";

export type EvolutionStage = 1 | 2 | 3;

export type BaseFactionId =
  | "sun"
  | "rain"
  | "bastion"
  | "bloom"
  | "overdrive";

export type AdvancedFactionId =
  | "arcane"
  | "curse"
  | "berserk"
  | "workshop"
  | "wish";

export type FactionId = BaseFactionId | AdvancedFactionId;

export type BranchSpecialTrait =
  | "burn_aoe"
  | "chain_stun"
  | "team_heal"
  | "self_blast"
  | "mana_refund"
  | "shield_thorns";

export interface PromotionBranchDef {
  id: string;
  name: string;
  factionId: FactionId;
  /** 当进阶阵营尚未在局外星尘树解锁时回退到的基础阵营 */
  fallbackFaction: BaseFactionId;
  skillName: string;
  description: string;
  skillDamageMult?: number;
  rangeDelta?: number;
  atkSpeedBonusPct?: number;
  startShieldPct?: number;
  lifestealPct?: number;
  manaOnKill?: number;
  specialTrait?: BranchSpecialTrait;
}

export interface FactionSynergyTier {
  threshold: 2 | 4 | 6;
  summary: string;
}

export interface FactionDef {
  id: FactionId;
  name: string;
  shortName: string;
  badge: string;
  colorHex: string;
  isAdvanced: boolean;
  description: string;
  tiers: readonly FactionSynergyTier[];
}

export type GamePhase =
  | "prep"
  | "spinning"
  | "battle"
  | "victory"
  | "defeat";

export type UnitRole = "melee" | "ranged" | "aoe" | "charger";

export type ImprintTrigger =
  | "on_attack"
  | "on_hit"
  | "on_kill"
  | "on_battle_start"
  | "periodic";

export type ImprintEffectKind =
  | "burn"
  | "slow"
  | "stun_chain"
  | "lifesteal"
  | "shield"
  | "aoe_blast"
  | "crit_boost"
  | "atk_speed_aura"
  | "execute";

export interface ImprintSkillDef {
  id: string;
  name: string;
  element: ElementType;
  rarity: RarityId;
  trigger: ImprintTrigger;
  effect: ImprintEffectKind;
  basePower: number;
  perLevelPower: number;
  procChance: number;
  radius?: number;
  durationSec?: number;
  description: string;
}

export interface ImprintInstance {
  skillId: string;
  /** Imprint skill level: 1..5 */
  level: number;
}

export type HeldItemId =
  | "life_orb"
  | "leftovers"
  | "choice_scarf"
  | "scope_lens"
  | "focus_sash"
  | "charcoal"
  | "mystic_water"
  | "miracle_seed"
  | "magnet"
  | "twisted_spoon"
  | "never_melt_ice"
  | "dragon_fang"
  | "black_belt"
  | "metal_coat"
  | "black_glasses"
  | "silk_scarf";

export interface HeldItemDef {
  id: HeldItemId;
  name: string;
  elementAffinity?: ElementType;
  atkBonusPct?: number;
  atkSpeedBonusPct?: number;
  moveSpeedBonusPct?: number;
  regenPctPerSec?: number;
  critChanceBonus?: number;
  critMultiplier?: number;
  elementSkillBonusPct?: number;
  focusSashOnce?: boolean;
  description: string;
}

export interface PokemonEvolutionForm {
  stage: EvolutionStage;
  name: string;
  assetKey: string;
  requiredAbsorbLv: number;
  statMultiplier: number;
}

export interface PokemonSpecies {
  id: string;
  element: ElementType;
  rarity: RarityId;
  role: UnitRole;
  baseHp: number;
  baseAtk: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  aoeRadius?: number;
  imprintSkillId: string;
  forms: readonly PokemonEvolutionForm[];
  colorHex: string;
  description: string;
}

export interface UnitInstance {
  instanceId: string;
  speciesId: string;
  element: ElementType;
  rarity: RarityId;
  /** Slotbound Absorb LV (integer >= 1) */
  absorbLv: number;
  /** Fractional carry-over progress toward the next Absorb LV ([0, 1)) */
  absorbProgress: number;
  evolutionStage: EvolutionStage;
  maxImprintSlots: number;
  imprints: ImprintInstance[];
  heldItemId: HeldItemId | null;
  pendingHeldItemChoices: HeldItemId[] | null;
  /** 二阶升阶二选一选择的分支 ID（传说神兽天生无需二选一） */
  promotionBranchId?: string | null;
  /** 当前生效主阵营（一阶为 null） */
  factionId?: FactionId | null;
  /** 传说神兽双阵营副标签 */
  secondaryFactionId?: FactionId | null;
  /** 待玩家决策的二阶流派二选一分支 ID 对 */
  pendingPromotionChoices?: readonly [string, string] | null;
  /** 孵蛋倒计时（波数）：> 0 表示尚未破壳的神秘宝可梦蛋（不可参战、不可吞噬） */
  eggWavesRemaining?: number;
  /** 是否由宝可梦蛋破壳诞生（★6V 个体值：永久 +25% ATK & +25% HP） */
  isEggHatched?: boolean;
  /** 是否达到限界突破（解锁双属性与被动属性技能进阶 3 选 1 + 全属性 ×1.50、蓝耗 -15） */
  limitBroken?: boolean;
  /** 进阶后获得的第二属性（用于双本系 +30% STAB 与双属性攻防克制） */
  secondaryType?: PokemonType | null;
  /** 进阶后选择的被动属性特性技能 ID */
  ascensionSkillId?: string | null;
  /** 待玩家决策的限界突破进阶 3 选 1 技能 ID 列表 */
  pendingAscensionChoices?: readonly [string, string, string] | null;
  maxHp: number;
  hp: number;
  atk: number;
  attackInterval: number;
  x: number;
  y: number;
  cooldown: number;
  alive: boolean;
}

export type EnemyAffixId = "iron_wall" | "berserk" | "regen" | "unstoppable";

export type EnemyBehaviorId =
  | "swift_dash"
  | "rock_shield"
  | "poison_volley"
  | "mewtwo_boss"
  | "lava_thorns"
  | "rollout_stun"
  | "smoke_shield"
  | "groudon_boss"
  | "assassin_dive"
  | "blizzard_slow"
  | "shell_armor"
  | "kyogre_boss"
  | "shadow_blink"
  | "scizor_ramp"
  | "sand_fortress"
  | "hyper_beam"
  | "raikou_boss"
  | "palkia_boss";

export interface EnemyArchetype {
  id: string;
  name: string;
  element: PokemonType;
  secondaryType?: PokemonType;
  isBoss: boolean;
  baseHp: number;
  baseAtk: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  goldReward: number;
  assetKey: string;
  colorHex: string;
  behavior?: EnemyBehaviorId;
  isRanged?: boolean;
  skillName?: string;
}

export interface WaveSpawnGroup {
  enemyId: string;
  count: number;
  delaySec: number;
  intervalSec: number;
  hpScale?: number;
  atkScale?: number;
}

export interface WaveConfig {
  waveNumber: number;
  title: string;
  isBossWave: boolean;
  clearGoldBonus: number;
  groups: WaveSpawnGroup[];
  affixes?: readonly EnemyAffixId[];
  bossPhaseTier?: 1 | 2 | 3;
}

export type PaylineId =
  | "row0"
  | "row1"
  | "row2"
  | "col0"
  | "col1"
  | "col2"
  | "diagMain"
  | "diagAnti";

export type GridCoord = readonly [number, number];

export interface PaylineDefinition {
  id: PaylineId;
  cells: readonly [GridCoord, GridCoord, GridCoord];
}

export type SlotRow = readonly [SlotSymbolId, SlotSymbolId, SlotSymbolId];
export type SlotGrid = readonly [SlotRow, SlotRow, SlotRow];

export interface PaylineMatch {
  paylineId: PaylineId;
  resolvedElement: ElementType;
  usedJokerCount: number;
  cells: PaylineDefinition["cells"];
  /** Exact 3 symbols along the payline so nudges that swap any symbol re-award. */
  symbols?: readonly [SlotSymbolId, SlotSymbolId, SlotSymbolId];
}

export interface SlotConfig {
  baseSpinCost: number;
  spinCostStep: number;
  symbolWeights: Record<SlotSymbolId, number>;
  rarityWeights: Record<RarityId, number>;
}

export interface SpinResult {
  grid: SlotGrid;
  matches: PaylineMatch[];
  summonedElements: ElementType[];
  spinCostPaid: number;
  nextSpinCost: number;
  seedUsed: number;
}

export type AssetCategory =
  | "units"
  | "enemies"
  | "symbols"
  | "ui"
  | "backgrounds";

export type AssetFacing = "left" | "right" | "none";

export interface AssetEntry {
  key: string;
  category: AssetCategory;
  path: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  facing?: AssetFacing;
  status: "placeholder" | "ready";
  label: string;
  colorHex: string;
}

export interface AssetManifest {
  version: string;
  logicalResolution: {
    width: number;
    height: number;
  };
  assets: AssetEntry[];
}

/**
 * Unified cross-platform input actions (Windows mouse/keyboard + future iPad touch).
 * Core gameplay must never rely on right-click or keyboard-only controls.
 */
export type InputAction =
  | { type: "tap"; x: number; y: number }
  | { type: "long_press"; x: number; y: number }
  | { type: "drag_start"; x: number; y: number }
  | { type: "drag_move"; x: number; y: number }
  | { type: "drag_end"; x: number; y: number }
  | { type: "spin" }
  | { type: "start_wave" }
  | { type: "pause" }
  | { type: "choose_held_item"; unitId: string; itemId: HeldItemId };
