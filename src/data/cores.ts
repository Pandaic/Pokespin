/**
 * SpinLegion (Pokémon × Slotbound) — in-run Cores & Gym Fate Stones config tables.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 * Strictly deterministic data consumed by `src/engine/inRunSystems.ts`.
 */

import type { ElementType, RarityId, SlotSymbolId } from "../core/types";

/** Default in-run command limit (roster cap) before meta progression upgrades. */
export const DEFAULT_COMMAND_LIMIT = 5;

/** Default free Nudge actions granted for every wave. */
export const DEFAULT_NUDGES_PER_WAVE = 1;

/** Clearing these waves grants a 3-choose-1 Core card (legacy wave-based helper kept for tests). */
export const CORE_MILESTONE_WAVES: readonly number[] = [2, 4, 7];

/** Spin-triggered Core charge milestones (Slotbound-style): cores unlock by cumulative spins. */
export const CORE_SPIN_MILESTONES: readonly number[] = [5, 12, 22, 34, 48, 64];
/** After exhausting CORE_SPIN_MILESTONES, every additional N spins offers another Core choice. */
export const CORE_SPIN_POST_STEP = 18;

/** Maximum number of active Cores equipped simultaneously (exceeding prompts replacement). */
export const MAX_ACTIVE_CORES = 2;

/** Waves flagged as Judgment waves (wave 5: Shadow Mewtwo phantom surge). */
export const JUDGMENT_WAVE_NUMBERS: readonly number[] = [5];

/**
 * A slot-machine Core: a passive rule rewrite for weights, cost, or economy.
 * Only the fields relevant to a Core are defined; absent fields are no-ops.
 */
export interface SlotCoreDef {
  id: string;
  name: string;
  rarity: RarityId;
  description: string;
  /** Additive deltas for symbol weights (e.g. fire +8, joker +5). */
  symbolWeightDelta?: Partial<Record<SlotSymbolId, number>>;
  /** Additive deltas for rarity weights (e.g. rare/epic/legendary up). */
  rarityWeightDelta?: Partial<Record<RarityId, number>>;
  /** Additive delta for the base (first) spin cost of each wave. */
  baseSpinCostDelta?: number;
  /** Lower bound applied to the base spin cost when this Core is active. */
  minBaseSpinCost?: number;
  /** Extra Nudge actions granted per wave. */
  nudgesPerWaveDelta?: number;
  /** Extra percentage points added to wave-clear gold rewards (25 => +25%). */
  goldClearBonusPct?: number;
  /** Extra percentage points added to the same-element absorb bonus (15 => 15% -> 30%). */
  sameElementBonusPct?: number;
  /** Extra initial Absorb LV granted to newly summoned Pokémon. */
  initialAbsorbLvDelta?: number;
  /** Egg-build: wild/joker-assisted matches summon ×2 Pokémon (triple-egg yields 2 eggs). */
  eggDoubleSummon?: boolean;
  /** Egg-build: delta to Mystery Egg incubation waves (-1 turns 2 waves → 1 wave). */
  eggIncubationDelta?: number;
  /** Egg-build: extra initial Absorb LV granted when a Mystery Egg hatches. */
  eggHatchBonusLv?: number;
  /** Egg-build: wild/joker-assisted matches upgrade rolled rarity by 1 tier. */
  eggUpgradeRarity?: boolean;
  /** Egg-build: gold refunded per wild/joker-assisted match. */
  eggMatchGoldBonus?: number;
  /** Egg-build: extra ATK & HP % granted to newly hatched ★6V Pokémon. */
  eggHatchExtraStatPct?: number;
  /** Egg-build: shared training progress granted to all allies when an egg hatches. */
  eggHatchTeamProgress?: number;
  /** Egg-build: bonus Crystals granted when an egg hatches. */
  eggHatchCrystalBonus?: number;
  /** Egg-build: gold refunded when a spin shows ≥1 egg symbol on the 3×3 board. */
  eggNestGoldBonus?: number;
  /** Egg-build: max bonus nudges/wave granted when a spin shows ≥2 egg symbols. */
  eggNestNudgeMaxPerWave?: number;
  /** Multiplicative deltas for rarity weights (e.g. { epic: 2, legendary: 2 }). */
  rarityWeightMult?: Partial<Record<RarityId, number>>;
  /** Spin-rebate engine: max times/wave a multi-match (≥2 paylines) refunds spin cost + +1 nudge. */
  multiMatchFullRebateMaxPerWave?: number;
  /** Gold-to-power furnace: ATK & HP % gained per 10 unspent gold held at battle start. */
  goldToStatPctPer10?: number;
  /** Gold-to-power furnace: cap on ATK & HP % bonus from gold. */
  goldToStatCapPct?: number;
  /** Extra gold refunded when a spin yields zero payline matches. */
  missRebateBonus?: number;
  /** Nudge jackpot: matches created by a nudge upgrade rolled rarity by 1 tier. */
  nudgeUpgradeRarity?: boolean;
  /** Nudge jackpot: bonus gold refunded per new payline created by a nudge. */
  nudgeMatchGoldBonus?: number;
  /** Multi-line overclock: shared training progress granted to all allies on ≥2-line match. */
  multiLineTeamProgress?: number;
  /** Multi-line overclock: max bonus Crystals granted per wave on ≥2-line match. */
  multiLineCrystalMaxPerWave?: number;
  /** Gluttony furnace: % bonus to pre-diminish absorb progress gained. */
  absorbGainBonusPct?: number;
  /** Gluttony furnace: chance (0..1) to upgrade lowest-level non-max imprint by +1 on absorb. */
  absorbExtraImprintChance?: number;
  /** Release alchemy: multiplier on gold refunded when releasing a Pokémon. */
  releaseGoldMultiplier?: number;
  /** Release alchemy: progress granted to the highest-LV surviving ally on release. */
  releaseTopCarryProgress?: number;
  /** All-in gambler: chance (0..1) per payline match to summon an extra copy. */
  allInDoubleSummonChance?: number;
  /** Crystal overdrive: skill damage % bonus per Crystal stack (capped). */
  crystalSkillDmgPctPer?: number;
  /** Crystal overdrive: starting mana bonus per Crystal stack (capped). */
  crystalStartManaPer?: number;
  /** Crystal overdrive: maximum Crystal stacks counted for overdrive bonuses. */
  crystalOverdriveCap?: number;
  /** Economy low-tier core: extra gold granted at the start of each wave. */
  waveStartGoldBonus?: number;
  /** Economy low-tier core: flat bonus gold refunded per released Pokémon. */
  releaseGoldFlatBonus?: number;
  /** Economy low-tier core: gold refunded per payline match on spin or nudge. */
  matchGoldBonus?: number;
  /** Low-tier combat core: flat % ATK bonus at battle start. */
  teamAtkPct?: number;
  /** Low-tier combat core: flat % max HP bonus at battle start. */
  teamHpPct?: number;
  /** Economy low-tier core: % interest on held gold granted after clearing each wave. */
  waveInterestPct?: number;
  /** Economy low-tier core: max interest gold granted per wave clear. */
  waveInterestCap?: number;
  /** Economy low-tier core: extra gold gained per enemy kill in battle. */
  killGoldBonus?: number;
  /** Low-tier combat core: starting mana bonus at battle start. */
  startManaBonus?: number;
  /** Low-tier combat core: active skill damage % bonus. */
  skillDmgPctBonus?: number;
  /** If set, this Core only enters the in-run Core pool once this Meta Tree node is rank >= 1. */
  unlockNodeId?: string;
  /** If set, this Core only appears when the matching element is active in the current run. */
  requiredElement?: ElementType;
  /** Combo-crit build: flat % attack speed bonus for all allies. */
  teamAtkSpeedPct?: number;
  /** Combo-crit build: every N normal attacks fires a 65% ATK bonus shot. */
  everyNAttacksBonusShot?: number;
  /** Combo-crit build: flat % crit rate bonus for all allies (e.g. 18 => +18%). */
  teamCritRatePct?: number;
  /** Combo-crit build: flat % crit damage multiplier bonus (e.g. 35 => +0.35x). */
  teamCritDmgPct?: number;
  /** Combo-crit build: mana gained when an ally lands a critical hit. */
  critManaGain?: number;
  /** Combo-crit build: every N normal attacks triggers an instant 75% ATK extra strike (+50% splash on crit). */
  doubleStrikeEveryN?: number;
  /** Shield-thorns build: % of max HP gained as opening shield at battle start. */
  startShieldHpPct?: number;
  /** Shield-thorns build: % ATK bonus while ally holds an active shield. */
  shieldedAtkPct?: number;
  /** Shield-thorns build: % of incoming damage reflected to attacker (doubled while shielded). */
  thornsReflectPct?: number;
  /** Shield-thorns build: mana gained when reflecting thorns damage. */
  thornsManaGain?: number;
  /** Shield-thorns build: breaking shield or casting skill while shielded triggers a stunned AOE nova. */
  shieldNovaBurst?: boolean;
}

/**
 * All 39 slot-machine Cores.
 * IDs match the design doc / task card; effects are additive & stack deterministically.
 * 18 foundational cores are unlocked by default; 21 thematic/build cores unlock via Meta Tree (`unlockNodeId`).
 */
export const CORE_LIST: readonly SlotCoreDef[] = [
  {
    id: "fire_amp",
    name: "火焰增幅器",
    rarity: "uncommon",
    requiredElement: "fire",
    description: "火属性符号权重 +8。",
    symbolWeightDelta: { fire: 8 },
  },
  {
    id: "water_amp",
    name: "水波共振器",
    rarity: "uncommon",
    requiredElement: "water",
    description: "水属性符号权重 +8。",
    symbolWeightDelta: { water: 8 },
  },
  {
    id: "grass_amp",
    name: "森息共鸣器",
    rarity: "uncommon",
    requiredElement: "grass",
    description: "草属性符号权重 +8。",
    symbolWeightDelta: { grass: 8 },
  },
  {
    id: "electric_amp",
    name: "雷电线圈",
    rarity: "uncommon",
    requiredElement: "electric",
    description: "电属性符号权重 +8。",
    symbolWeightDelta: { electric: 8 },
  },
  {
    id: "psychic_amp",
    name: "念力棱镜",
    rarity: "uncommon",
    requiredElement: "psychic",
    description: "超能属性符号权重 +8。",
    symbolWeightDelta: { psychic: 8 },
  },
  {
    id: "ice_amp",
    name: "极寒核心",
    rarity: "uncommon",
    requiredElement: "ice",
    description: "冰属性符号权重 +8。",
    symbolWeightDelta: { ice: 8 },
  },
  {
    id: "dragon_amp",
    name: "龙脉核心",
    rarity: "uncommon",
    requiredElement: "dragon",
    description: "龙属性符号权重 +8。",
    symbolWeightDelta: { dragon: 8 },
  },
  {
    id: "fighting_amp",
    name: "斗魂核心",
    rarity: "uncommon",
    requiredElement: "fighting",
    description: "格斗属性符号权重 +8。",
    symbolWeightDelta: { fighting: 8 },
  },
  {
    id: "steel_amp",
    name: "精钢核心",
    rarity: "uncommon",
    requiredElement: "steel",
    description: "钢属性符号权重 +8。",
    symbolWeightDelta: { steel: 8 },
  },
  {
    id: "dark_amp",
    name: "暗影核心",
    rarity: "uncommon",
    requiredElement: "dark",
    description: "恶属性符号权重 +8。",
    symbolWeightDelta: { dark: 8 },
  },
  {
    id: "normal_amp",
    name: "本源核心",
    rarity: "uncommon",
    requiredElement: "normal",
    description: "一般属性符号权重 +8。",
    symbolWeightDelta: { normal: 8 },
  },
  {
    id: "joker_magnet",
    name: "孵蛋磁场",
    rarity: "rare",
    description: "宝可梦蛋（百搭/三联孵蛋）符号权重 +5（基础 5% → ~9.5%）。",
    symbolWeightDelta: { joker: 5 },
  },
  {
    id: "eco_motor",
    name: "节电马达",
    rarity: "common",
    description: "每波首抽费用 -3，最低降至 5 宝可币。",
    baseSpinCostDelta: -3,
    minBaseSpinCost: 5,
  },
  {
    id: "nudge_battery",
    name: "轻推蓄电池",
    rarity: "rare",
    description: "每波 Nudge 轻推次数 +1。",
    nudgesPerWaveDelta: 1,
  },
  {
    id: "harvest_charm",
    name: "丰收护符",
    rarity: "uncommon",
    description: "波次通关金币奖励 +25%。",
    goldClearBonusPct: 25,
  },
  {
    id: "harmony_catalyst",
    name: "同调催化",
    rarity: "epic",
    unlockNodeId: "unlock_core_alchemy",
    description: "同属性吞噬加成额外 +15%（15% → 30%）。",
    sameElementBonusPct: 15,
  },
  {
    id: "rarity_filter",
    name: "稀有度滤网",
    rarity: "epic",
    unlockNodeId: "unlock_core_gambler",
    description: "稀有/史诗/传说稀有度权重提高（+6 / +4 / +3）。",
    rarityWeightDelta: { rare: 6, epic: 4, legendary: 3 },
  },
  {
    id: "trainer_manual",
    name: "训练师秘籍",
    rarity: "legendary",
    unlockNodeId: "unlock_core_gambler",
    description: "新召唤的宝可梦初始 Absorb LV +3，大幅加速吞噬成长。",
    initialAbsorbLvDelta: 3,
  },
  {
    id: "egg_twin_hatch",
    name: "双黄彩蛋",
    rarity: "epic",
    unlockNodeId: "unlock_core_egg",
    description: "蛋概率↑；凡包含宝可梦蛋凑成的三联，召唤数量直接 ×2（纯三联蛋给 2 颗神秘蛋）。",
    symbolWeightDelta: { joker: 2 },
    eggDoubleSummon: true,
  },
  {
    id: "egg_fast_incubator",
    name: "极速孵蛋器",
    rarity: "rare",
    description: "蛋概率↑；神秘蛋孵化波数 -1（2 波 → 1 波），破壳初始等级额外 +2 LV。",
    symbolWeightDelta: { joker: 2 },
    eggIncubationDelta: -1,
    eggHatchBonusLv: 2,
  },
  {
    id: "egg_golden_yolk",
    name: "黄金蛋壳",
    rarity: "legendary",
    unlockNodeId: "unlock_core_egg",
    description: "蛋概率↑；含蛋连线稀有度保底 +1 档，每次返 +10 币。",
    symbolWeightDelta: { joker: 3 },
    eggUpgradeRarity: true,
    eggMatchGoldBonus: 10,
  },
  {
    id: "egg_shell_blessing",
    name: "破壳共鸣",
    rarity: "epic",
    unlockNodeId: "unlock_core_egg",
    description: "神秘蛋破壳时，破壳宝可梦额外 +15% 攻血，全队共享 +2 吞噬进度并获 +1 水晶。",
    eggHatchExtraStatPct: 15,
    eggHatchTeamProgress: 2,
    eggHatchCrystalBonus: 1,
  },
  {
    id: "egg_lucky_nest",
    name: "百搭暖巢",
    rarity: "rare",
    unlockNodeId: "unlock_core_egg",
    description: "蛋概率↑；盘面见 ≥1 颗蛋返 +5 币，≥2 颗蛋额外 +1 次轻推（每波最多 2 次）。",
    symbolWeightDelta: { joker: 2 },
    eggNestGoldBonus: 5,
    eggNestNudgeMaxPerWave: 2,
  },
  {
    id: "spin_rebate_engine",
    name: "连中永动机",
    rarity: "epic",
    unlockNodeId: "unlock_core_tycoon",
    description: "单次转动命中 ≥2 条连线时，全额返还本次转费并 +1 次轻推（每波最多 2 次）。",
    multiMatchFullRebateMaxPerWave: 2,
  },
  {
    id: "gold_to_power",
    name: "黄金熔炉",
    rarity: "legendary",
    unlockNodeId: "unlock_core_tycoon",
    description: "开战每持 10 币全队攻血 +4%（上限 +80%）；未中返币 +5。",
    goldToStatPctPer10: 4,
    goldToStatCapPct: 80,
    missRebateBonus: 5,
  },
  {
    id: "nudge_jackpot",
    name: "精准微调仪",
    rarity: "epic",
    unlockNodeId: "unlock_core_nudge",
    description: "每波轻推 +2；靠轻推凑出的连线稀有度保底 +1 档，且每条额外返 +8 宝可币。",
    nudgesPerWaveDelta: 2,
    nudgeUpgradeRarity: true,
    nudgeMatchGoldBonus: 8,
  },
  {
    id: "multi_line_overclock",
    name: "多线过载阀",
    rarity: "legendary",
    unlockNodeId: "unlock_core_nudge",
    description: "单次命中 ≥2 条连线全队共享 +3 进度并获 +1 水晶（上限 2/波）。",
    multiLineTeamProgress: 3,
    multiLineCrystalMaxPerWave: 2,
  },
  {
    id: "gluttony_furnace",
    name: "暴食熔炉",
    rarity: "legendary",
    unlockNodeId: "unlock_core_alchemy",
    description: "吞噬经验进度 +60%，且 70% 概率使主 C 最低级刻印 +1。",
    absorbGainBonusPct: 60,
    absorbExtraImprintChance: 0.7,
  },
  {
    id: "release_alchemy",
    name: "放生炼金釜",
    rarity: "rare",
    unlockNodeId: "unlock_core_alchemy",
    description: "放生宝可梦返还金币 ×2，并为场上等级最高的主力注入 +1.5 吞噬进度。",
    releaseGoldMultiplier: 2,
    releaseTopCarryProgress: 1.5,
  },
  {
    id: "all_in_gambler",
    name: "孤注一掷",
    rarity: "legendary",
    unlockNodeId: "unlock_core_gambler",
    description: "首抽费 +4，史诗/传说权重 ×2.5，每条连线 65% 双倍召唤。",
    baseSpinCostDelta: 4,
    allInDoubleSummonChance: 0.65,
    rarityWeightMult: { epic: 2.5, legendary: 2.5 },
  },
  {
    id: "crystal_overdrive",
    name: "水晶超频核",
    rarity: "epic",
    unlockNodeId: "unlock_core_gambler",
    description: "每持有 1 颗水晶（最多计 10 颗），全队技能伤害 +8% 且开战初始蓝量 +6。",
    crystalSkillDmgPctPer: 8,
    crystalStartManaPer: 6,
    crystalOverdriveCap: 10,
  },
  {
    id: "coin_magnet",
    name: "招财猫铃铛",
    rarity: "common",
    description: "波次通关金币 +15%，未命中连线额外返 +2 宝可币。",
    goldClearBonusPct: 15,
    missRebateBonus: 2,
  },
  {
    id: "lucky_penny",
    name: "幸运硬币",
    rarity: "common",
    description: "每波开始额外获 +6 币，放生宝可梦额外 +3 币。",
    waveStartGoldBonus: 6,
    releaseGoldFlatBonus: 3,
  },
  {
    id: "spin_cashback",
    name: "转盘回扣券",
    rarity: "common",
    description: "每次命中任意连线，每条返还 +3 宝可币。",
    matchGoldBonus: 3,
  },
  {
    id: "gym_ration",
    name: "能量方块盒",
    rarity: "common",
    description: "每波首抽费用 -2（最低 6 币），未命中返币 +2。",
    baseSpinCostDelta: -2,
    minBaseSpinCost: 6,
    missRebateBonus: 2,
  },
  {
    id: "training_weights",
    name: "负重护踝",
    rarity: "common",
    description: "全队开战攻击 +6%、最大生命 +6%。",
    teamAtkPct: 6,
    teamHpPct: 6,
  },
  {
    id: "gold_interest",
    name: "金币存钱罐",
    rarity: "uncommon",
    description: "每波通关按当前持有宝可币获 10% 利息（上限 +18 币）。",
    waveInterestPct: 10,
    waveInterestCap: 18,
  },
  {
    id: "bounty_hunter_core",
    name: "赏金徽章",
    rarity: "uncommon",
    description: "每击杀 1 只敌怪额外 +1 币，波次通关金币 +15%。",
    killGoldBonus: 1,
    goldClearBonusPct: 15,
  },
  {
    id: "mana_spring",
    name: "魔力泉眼",
    rarity: "uncommon",
    description: "开战全队初始蓝量 +12，主动技能伤害 +8%。",
    startManaBonus: 12,
    skillDmgPctBonus: 8,
  },
  {
    id: "swift_metronome",
    name: "迅捷节拍器",
    rarity: "uncommon",
    unlockNodeId: "unlock_core_combo",
    description: "全队攻速 +15%；每 10 次普攻额外追击 1 发 65% 攻击弹。",
    teamAtkSpeedPct: 15,
    everyNAttacksBonusShot: 10,
  },
  {
    id: "crit_prism",
    name: "暴击棱镜",
    rarity: "epic",
    unlockNodeId: "unlock_core_combo",
    description: "全队暴击率 +18%、暴击伤害 +35%，暴击额外回蓝 +6。",
    teamCritRatePct: 18,
    teamCritDmgPct: 35,
    critManaGain: 6,
  },
  {
    id: "phantom_barrage",
    name: "残影连斩核心",
    rarity: "legendary",
    unlockNodeId: "unlock_core_combo",
    description: "每 4 次普攻触发 1 次 75% 攻击残影连击（暴击附带 50% 范围溅射）。",
    doubleStrikeEveryN: 4,
  },
  {
    id: "aegis_capacitor",
    name: "电磁壁垒",
    rarity: "uncommon",
    unlockNodeId: "unlock_core_thorns",
    description: "开战全队获 16% 最大生命护盾；护盾存续期间攻击 +12%。",
    startShieldHpPct: 16,
    shieldedAtkPct: 12,
  },
  {
    id: "thorn_coil",
    name: "荆棘电容",
    rarity: "epic",
    unlockNodeId: "unlock_core_thorns",
    description: "受击反弹 35% 伤害（有盾翻倍至 70%），并额外回蓝 +5。",
    thornsReflectPct: 35,
    thornsManaGain: 5,
  },
  {
    id: "nova_counter",
    name: "反震超新星",
    rarity: "legendary",
    unlockNodeId: "unlock_core_thorns",
    description: "破盾或带盾放技能时爆发反震波（28% 生命 + 45% 护盾），眩晕 0.6 秒。",
    shieldNovaBurst: true,
  },
];

/** Default unlocked Cores available before spending Stardust in the Meta Tree (18 cores). */
export const DEFAULT_UNLOCKED_CORE_IDS: readonly string[] = CORE_LIST.filter(
  (core) => !core.unlockNodeId,
).map((core) => core.id);

/** Lookup table of Cores keyed by id. */
export const CORES: Readonly<Record<string, SlotCoreDef>> = CORE_LIST.reduce<
  Record<string, SlotCoreDef>
>((acc, core) => {
  acc[core.id] = core;
  return acc;
}, {});

export function getCoreDef(coreId: string): SlotCoreDef | undefined {
  return CORES[coreId];
}

/** Fate Stone flavour tiers (C = easiest, A = hardest). */
export type FateStoneTier = "C" | "B" | "A";

/** In-run quest conditions tracked by Fate Stones. */
export type FateStoneQuestKind =
  | "absorb_count"
  | "absorb_in_single_wave"
  | "same_element_absorb_count"
  | "unique_elements"
  | "win_without_hp_loss"
  | "reach_evolution"
  | "spin_count"
  | "nudge_count"
  | "wave_clear_count";

/** Rewards granted once a Fate Stone's quest completes. */
export type FateStoneRewardKind =
  | "free_spin"
  | "nudge_per_wave"
  | "team_atk_pct"
  | "team_hp_pct"
  | "gold_flat"
  | "legendary_weight"
  | "same_element_pct";

export interface FateStoneDef {
  id: string;
  name: string;
  tier: FateStoneTier;
  questKind: FateStoneQuestKind;
  questTarget: number;
  questDescription: string;
  rewardDescription: string;
  rewardKind: FateStoneRewardKind;
  rewardValue: number;
  /** Optional secondary reward bundled into the same stone (e.g. free spin + nudge). */
  bonusRewardKind?: FateStoneRewardKind;
  bonusRewardValue?: number;
}

/** Gym trial cards (Fate Stones): complete an in-run quest to earn a run-wide buff. */
export const FATE_STONE_LIST: readonly FateStoneDef[] = [
  {
    id: "absorb_count",
    name: "吞噬仪式",
    tier: "C",
    questKind: "absorb_count",
    questTarget: 3,
    questDescription: "单局内累计完成 3 次吞噬。",
    rewardDescription: "立即获得 1 次免费转动，且每波 Nudge 轻推 +1。",
    rewardKind: "free_spin",
    rewardValue: 1,
    bonusRewardKind: "nudge_per_wave",
    bonusRewardValue: 1,
  },
  {
    id: "unique_elements",
    name: "元素共鸣",
    tier: "C",
    questKind: "unique_elements",
    questTarget: 3,
    questDescription: "场上同时拥有 3 种不同属性的宝可梦。",
    rewardDescription: "全队攻击 +12%。",
    rewardKind: "team_atk_pct",
    rewardValue: 12,
  },
  {
    id: "win_with_high_hp",
    name: "无伤道馆",
    tier: "C",
    questKind: "win_without_hp_loss",
    questTarget: 1,
    questDescription: "道馆生命无损通过 1 波。",
    rewardDescription: "立即获得 20 宝可币。",
    rewardKind: "gold_flat",
    rewardValue: 20,
  },
  {
    id: "reach_evolution",
    name: "进化觉醒",
    tier: "B",
    questKind: "reach_evolution",
    questTarget: 2,
    questDescription: "进化出 1 只 2 阶宝可梦。",
    rewardDescription: "传说稀有度权重 +2（基础约 0.5% → 2.5%）。",
    rewardKind: "legendary_weight",
    rewardValue: 2,
  },
  {
    id: "single_wave_absorb",
    name: "连锁吞噬",
    tier: "B",
    questKind: "absorb_in_single_wave",
    questTarget: 2,
    questDescription: "单波内完成 2 次吞噬。",
    rewardDescription: "奖励 1 次免费转动 + 每波 Nudge 轻推 +1。",
    rewardKind: "free_spin",
    rewardValue: 1,
    bonusRewardKind: "nudge_per_wave",
    bonusRewardValue: 1,
  },
  {
    id: "nudge_master",
    name: "轻推大师",
    tier: "B",
    questKind: "nudge_count",
    questTarget: 3,
    questDescription: "单局内使用 3 次 Nudge 轻推。",
    rewardDescription: "每波 Nudge 轻推 +1。",
    rewardKind: "nudge_per_wave",
    rewardValue: 1,
  },
  {
    id: "guardian_team",
    name: "铁壁联防",
    tier: "A",
    questKind: "wave_clear_count",
    questTarget: 4,
    questDescription: "单局内通关 4 波。",
    rewardDescription: "全队最大生命 +15%。",
    rewardKind: "team_hp_pct",
    rewardValue: 15,
  },
  {
    id: "element_feast",
    name: "同调盛宴",
    tier: "A",
    questKind: "same_element_absorb_count",
    questTarget: 2,
    questDescription: "单局内完成 2 次同属性吞噬。",
    rewardDescription: "同属性吞噬加成额外 +15%。",
    rewardKind: "same_element_pct",
    rewardValue: 15,
  },
];

/** Lookup table of Fate Stones keyed by id. */
export const FATE_STONES: Readonly<Record<string, FateStoneDef>> = FATE_STONE_LIST.reduce<
  Record<string, FateStoneDef>
>((acc, stone) => {
  acc[stone.id] = stone;
  return acc;
}, {});

export function getFateStoneDef(stoneId: string): FateStoneDef | undefined {
  return FATE_STONES[stoneId];
}
