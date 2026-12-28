/**
 * SpinLegion 局外永久成长配置：4 分支星尘天赋树 + 5 御三家（自选开局）解锁表。
 *
 * 纯数据配置（零 DOM / 引擎依赖），供 `engine/metaProgression.ts`、UI 面板与测试共用。
 * 对标 Slotbound 的 Originite 升级树：14 个精简高价值节点，覆盖
 * 统帅（编队上限 / 道馆生命）、经济（启动资金 / 抽费步长 / 金币倍率）、
 * 转盘（轻推 Nudge / 大师球权重 / 核心稀有度）、觉醒（潜在之力 / 御三家解放 /
 * 同属性吞噬精炼 / 传说出率）。
 */

import type { AdvancedFactionId, ElementType } from "../core/types";

export type MetaBranchId =
  | "command"
  | "economy"
  | "slot"
  | "awakening"
  | "factions"
  | "cores"
  | "elements";

/** 天赋节点可驱动的局外加成键（与 MetaModifiers 字段一一对应）。 */
export type MetaEffectKey =
  | "commandLimit"
  | "bonusBaseHp"
  | "bonusStartGold"
  | "spinCostStepDelta"
  | "goldMultiplier"
  | "nudgesPerWave"
  | "jokerWeightBonus"
  | "coreRarityBoost"
  | "awakeningLv"
  | "starterUnlock"
  | "sameElementBonus"
  | "legendaryWeightBonus"
  | "bonusStartCrystals"
  | "maxActiveCores"
  | "maxCrystalRelics"
  | "maxBattleSpeed"
  | "unlockFaction"
  | "unlockCorePack"
  | "unlockElement";

export interface MetaNodeDef {
  id: string;
  branch: MetaBranchId;
  name: string;
  description: string;
  /** 每级升级所需星尘（平面定价，cost 为单级消耗）。 */
  cost: number;
  /** 最大可升级等级（>= 1）。 */
  maxRank: number;
  /** 前置节点 id 列表（每个前置至少 1 级才可解锁本节点）。 */
  requires?: string[];
  effectKey: MetaEffectKey;
  /** 每级提供的效果增量（累加至对应基础值）。 */
  effectPerRank: number;
  /** 仅 effectKey === "unlockFaction" 时指定解锁的进阶阵营 ID */
  unlockFactionId?: AdvancedFactionId;
  /** 仅 effectKey === "unlockCorePack" 时指定解锁的局内核心 ID 列表 */
  unlockCoreIds?: readonly string[];
  /** 仅 effectKey === "unlockElement" 时指定解锁的老虎机属性 */
  unlockElementId?: ElementType;
}

export const META_BRANCH_LABELS: Readonly<Record<MetaBranchId, string>> = {
  command: "统帅",
  economy: "经济",
  slot: "转盘",
  awakening: "觉醒",
  factions: "阵营",
  cores: "核心库",
  elements: "属性池",
};

export const META_NODES: Readonly<Record<string, MetaNodeDef>> = {
  // ==================== 统帅（command） ====================
  cmd_limit_1: {
    id: "cmd_limit_1",
    branch: "command",
    name: "编队上限 I",
    description: "编队上阵上限 4 → 5。",
    cost: 40,
    maxRank: 1,
    effectKey: "commandLimit",
    effectPerRank: 1,
  },
  cmd_limit_2: {
    id: "cmd_limit_2",
    branch: "command",
    name: "编队上限 II",
    description: "编队上阵上限 5 → 6（宝可梦满编上限）。",
    cost: 70,
    maxRank: 1,
    requires: ["cmd_limit_1"],
    effectKey: "commandLimit",
    effectPerRank: 1,
  },
  cmd_limit_3: {
    id: "cmd_limit_3",
    branch: "command",
    name: "秘境结晶",
    description: "开局初始秘境水晶 +1（2 → 3），前期即可逛商店或刷核心。",
    cost: 110,
    maxRank: 1,
    requires: ["cmd_limit_2"],
    effectKey: "bonusStartCrystals",
    effectPerRank: 1,
  },
  gym_hp: {
    id: "gym_hp",
    branch: "command",
    name: "道馆加固",
    description: "道馆生命 +1/级（初始 6 → 最高 8）。",
    cost: 25,
    maxRank: 2,
    effectKey: "bonusBaseHp",
    effectPerRank: 1,
  },
  battle_speed_2x: {
    id: "battle_speed_2x",
    branch: "command",
    name: "战斗加速 2x",
    description: "解锁局内 2x 战斗倍速（1.75× 流畅加速），加快刷星尘节奏。",
    cost: 25,
    maxRank: 1,
    effectKey: "maxBattleSpeed",
    effectPerRank: 1,
  },
  battle_speed_4x: {
    id: "battle_speed_4x",
    branch: "command",
    name: "战斗加速 4x",
    description: "解锁局内 4x 高速档位（2.75× 平滑调优，兼顾效率与像素观感）。",
    cost: 60,
    maxRank: 1,
    requires: ["battle_speed_2x"],
    effectKey: "maxBattleSpeed",
    effectPerRank: 1,
  },

  // ==================== 经济（economy） ====================
  start_gold: {
    id: "start_gold",
    branch: "economy",
    name: "启动资金",
    description: "开局初始宝可币 +10/级（初始 24）。",
    cost: 20,
    maxRank: 3,
    effectKey: "bonusStartGold",
    effectPerRank: 10,
  },
  spin_discount: {
    id: "spin_discount",
    branch: "economy",
    name: "节俭转动",
    description: "同波抽费递增步长 5 → 4。",
    cost: 40,
    maxRank: 1,
    effectKey: "spinCostStepDelta",
    effectPerRank: -1,
  },
  bounty: {
    id: "bounty",
    branch: "economy",
    name: "赏金猎人",
    description: "波次 / 击杀金币 +10%/级。",
    cost: 30,
    maxRank: 2,
    effectKey: "goldMultiplier",
    effectPerRank: 0.1,
  },

  // ==================== 转盘（slot） ====================
  nudge_cap: {
    id: "nudge_cap",
    branch: "slot",
    name: "轻推掌握",
    description: "每波免费轻推 Nudge +1/级（1 → 最高 3）。",
    cost: 35,
    maxRank: 2,
    effectKey: "nudgesPerWave",
    effectPerRank: 1,
  },
  joker_rate: {
    id: "joker_rate",
    branch: "slot",
    name: "宝可梦蛋亲和",
    description: "宝可梦蛋（百搭/三联孵蛋）符号权重 +1/级（基础 1.5% → 最高 3.4%）。",
    cost: 30,
    maxRank: 2,
    effectKey: "jokerWeightBonus",
    effectPerRank: 1,
  },
  core_slot_cap: {
    id: "core_slot_cap",
    branch: "slot",
    name: "核心扩容",
    description: "局内可同时装备的转盘核心上限 +1/级（2 → 最高 6）。",
    cost: 45,
    maxRank: 4,
    requires: ["nudge_cap"],
    effectKey: "maxActiveCores",
    effectPerRank: 1,
  },
  relic_slot_cap: {
    id: "relic_slot_cap",
    branch: "economy",
    name: "宝物扩容",
    description: "局内水晶商店装备宝物上限 +1/级（3 → 最高 6）。",
    cost: 50,
    maxRank: 3,
    requires: ["start_gold"],
    effectKey: "maxCrystalRelics",
    effectPerRank: 1,
  },
  core_luck: {
    id: "core_luck",
    branch: "slot",
    name: "核心共振",
    description: "转盘核心（Cores）稀有度提升。",
    cost: 55,
    maxRank: 1,
    effectKey: "coreRarityBoost",
    effectPerRank: 1,
  },

  // ==================== 觉醒（awakening） ====================
  dormant_power: {
    id: "dormant_power",
    branch: "awakening",
    name: "潜在之力",
    description: "将最终进化携带道具觉醒阈值由 Lv.30 提前至 Lv.20。",
    cost: 80,
    maxRank: 1,
    effectKey: "awakeningLv",
    effectPerRank: -10,
  },
  starter_unlock: {
    id: "starter_unlock",
    branch: "awakening",
    name: "御三家解放",
    description: "解锁杰尼龟 / 妙蛙种子 / 皮丘 / 凯西自选开局。",
    cost: 50,
    maxRank: 1,
    effectKey: "starterUnlock",
    effectPerRank: 1,
  },
  same_elem_refine: {
    id: "same_elem_refine",
    branch: "awakening",
    name: "吞噬精炼",
    description: "同属性吞噬加成 +5%/级（15% → 最高 25%）。",
    cost: 40,
    maxRank: 2,
    effectKey: "sameElementBonus",
    effectPerRank: 0.05,
  },
  legendary_spark: {
    id: "legendary_spark",
    branch: "awakening",
    name: "幸运星辉",
    description: "传说出率权重小幅提升 +0.5/级。",
    cost: 45,
    maxRank: 2,
    effectKey: "legendaryWeightBonus",
    effectPerRank: 0.5,
  },

  // ==================== 阵营解锁（factions） ====================
  faction_arcane: {
    id: "faction_arcane",
    branch: "factions",
    name: "解锁·秘法",
    description: "开放进阶阵营「秘法共鸣」：技能伤+25~65%并返蓝。",
    cost: 45,
    maxRank: 1,
    effectKey: "unlockFaction",
    effectPerRank: 1,
    unlockFactionId: "arcane",
  },
  faction_curse: {
    id: "faction_curse",
    branch: "factions",
    name: "解锁·诅咒",
    description: "开放进阶阵营「诅咒反噬」：受击挂5秒易伤诅咒。",
    cost: 60,
    maxRank: 1,
    effectKey: "unlockFaction",
    effectPerRank: 1,
    unlockFactionId: "curse",
  },
  faction_berserk: {
    id: "faction_berserk",
    branch: "factions",
    name: "解锁·舍身",
    description: "开放进阶阵营「舍身爆破」：叠攻+阵亡大爆炸。",
    cost: 75,
    maxRank: 1,
    requires: ["faction_curse"],
    effectKey: "unlockFaction",
    effectPerRank: 1,
    unlockFactionId: "berserk",
  },
  faction_workshop: {
    id: "faction_workshop",
    branch: "factions",
    name: "解锁·工坊",
    description: "开放进阶阵营「希鲁夫工坊」：全队刻印+1~3级。",
    cost: 90,
    maxRank: 1,
    requires: ["faction_arcane"],
    effectKey: "unlockFaction",
    effectPerRank: 1,
    unlockFactionId: "workshop",
  },
  faction_wish: {
    id: "faction_wish",
    branch: "factions",
    name: "解锁·祈愿",
    description: "开放进阶阵营「祈愿奇迹」：每波全队复活1~3次。",
    cost: 120,
    maxRank: 1,
    requires: ["faction_arcane", "faction_curse"],
    effectKey: "unlockFaction",
    effectPerRank: 1,
    unlockFactionId: "wish",
  },

  // ==================== 核心库解锁（cores，7 个主题包 = 21 枚流派核心） ====================
  unlock_core_egg: {
    id: "unlock_core_egg",
    branch: "cores",
    name: "核心包·孵蛋",
    description: "解锁 4 枚孵蛋流核心：双黄彩蛋 / 破壳共鸣 / 百搭暖巢 / 黄金蛋壳。",
    cost: 55,
    maxRank: 1,
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["egg_twin_hatch", "egg_shell_blessing", "egg_lucky_nest", "egg_golden_yolk"],
  },
  unlock_core_tycoon: {
    id: "unlock_core_tycoon",
    branch: "cores",
    name: "核心包·熔炉",
    description: "解锁 2 枚囤币流核心：连中永动机 / 黄金熔炉。",
    cost: 60,
    maxRank: 1,
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["spin_rebate_engine", "gold_to_power"],
  },
  unlock_core_nudge: {
    id: "unlock_core_nudge",
    branch: "cores",
    name: "核心包·微调",
    description: "解锁 2 枚轻推狙击核心：精准微调仪 / 多线过载阀。",
    cost: 65,
    maxRank: 1,
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["nudge_jackpot", "multi_line_overclock"],
  },
  unlock_core_combo: {
    id: "unlock_core_combo",
    branch: "cores",
    name: "核心包·连击",
    description: "解锁 3 枚连击暴击核心：迅捷节拍器 / 暴击棱镜 / 残影连斩核心。",
    cost: 70,
    maxRank: 1,
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["swift_metronome", "crit_prism", "phantom_barrage"],
  },
  unlock_core_alchemy: {
    id: "unlock_core_alchemy",
    branch: "cores",
    name: "核心包·炼金",
    description: "解锁 3 枚吞噬炼金核心：放生炼金釜 / 暴食熔炉 / 同调催化。",
    cost: 75,
    maxRank: 1,
    requires: ["unlock_core_tycoon"],
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["release_alchemy", "gluttony_furnace", "harmony_catalyst"],
  },
  unlock_core_thorns: {
    id: "unlock_core_thorns",
    branch: "cores",
    name: "核心包·反震",
    description: "解锁 3 枚护盾反震核心：电磁壁垒 / 荆棘电容 / 反震超新星。",
    cost: 80,
    maxRank: 1,
    requires: ["unlock_core_combo"],
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["aegis_capacitor", "thorn_coil", "nova_counter"],
  },
  unlock_core_gambler: {
    id: "unlock_core_gambler",
    branch: "cores",
    name: "核心包·豪赌",
    description: "解锁 4 枚高阶终局核心：稀有度滤网 / 水晶超频核 / 孤注一掷 / 训练师秘籍。",
    cost: 85,
    maxRank: 1,
    requires: ["unlock_core_nudge"],
    effectKey: "unlockCorePack",
    effectPerRank: 1,
    unlockCoreIds: ["rarity_filter", "crystal_overdrive", "all_in_gambler", "trainer_manual"],
  },

  // ==================== 属性池解锁（elements，6 个新增老虎机属性） ====================
  unlock_elem_normal: {
    id: "unlock_elem_normal",
    branch: "elements",
    name: "解锁·一般属性",
    description: "开放一般系老虎机与 5 物种（波波/胖丁/袋兽/请假王/阿尔宙斯）。",
    cost: 45,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "normal",
  },
  unlock_elem_ice: {
    id: "unlock_elem_ice",
    branch: "elements",
    name: "解锁·冰属性",
    description: "开放冰系老虎机与 5 物种（雪童子/海豹球/雪笠怪/冰伊布/雷吉艾斯）。",
    cost: 50,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "ice",
  },
  unlock_elem_fighting: {
    id: "unlock_elem_fighting",
    branch: "elements",
    name: "解锁·格斗属性",
    description: "开放格斗系老虎机与 5 物种（猴怪/腕力/利欧路/幕下力士/代拉基翁）。",
    cost: 55,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "fighting",
  },
  unlock_elem_steel: {
    id: "unlock_elem_steel",
    branch: "elements",
    name: "解锁·钢属性",
    description: "开放钢系老虎机与 5 物种（铜镜怪/大嘴娃/盾甲龙/榛果球/雷吉斯奇鲁）。",
    cost: 60,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "steel",
  },
  unlock_elem_dark: {
    id: "unlock_elem_dark",
    branch: "elements",
    name: "解锁·恶属性",
    description: "开放恶系老虎机与 5 物种（土狼犬/黑暗鸦/月亮伊布/花岩怪/达克莱伊）。",
    cost: 65,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "dark",
  },
  unlock_elem_dragon: {
    id: "unlock_elem_dragon",
    branch: "elements",
    name: "解锁·龙属性",
    description: "开放龙系老虎机与 5 物种（青绵鸟/宝贝龙/牙牙/拉帝亚斯/烈空坐）。",
    cost: 70,
    maxRank: 1,
    effectKey: "unlockElement",
    effectPerRank: 1,
    unlockElementId: "dragon",
  },
};

export const META_NODE_LIST: readonly MetaNodeDef[] = Object.values(META_NODES);

export interface UnlockableStarterDef {
  speciesId: string;
  name: string;
  element: ElementType;
  /** 对应形态 1 的独立 assetKey（见 manifest.json）。 */
  assetKey: string;
  /** 缺省表示默认解锁；否则需该节点至少 1 级。 */
  requiresNodeId?: string;
}

/**
 * 5 个可自选开局的御三家 / 初始伙伴：
 * - `charmander`（小火龙）默认解锁；
 * - 其余 4 个（杰尼龟 / 妙蛙种子 / 皮丘 / 凯西）需点亮 `starter_unlock`。
 */
export const UNLOCKABLE_STARTERS: readonly UnlockableStarterDef[] = [
  {
    speciesId: "charmander",
    name: "小火龙",
    element: "fire",
    assetKey: "poke_charmander",
  },
  {
    speciesId: "squirtle",
    name: "杰尼龟",
    element: "water",
    assetKey: "poke_squirtle",
    requiresNodeId: "starter_unlock",
  },
  {
    speciesId: "bulbasaur",
    name: "妙蛙种子",
    element: "grass",
    assetKey: "poke_bulbasaur",
    requiresNodeId: "starter_unlock",
  },
  {
    speciesId: "pichu",
    name: "皮丘",
    element: "electric",
    assetKey: "poke_pichu",
    requiresNodeId: "starter_unlock",
  },
  {
    speciesId: "abra",
    name: "凯西",
    element: "psychic",
    assetKey: "poke_abra",
    requiresNodeId: "starter_unlock",
  },
];
