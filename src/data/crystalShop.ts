/**
 * SpinLegion（宝可梦 × Slotbound）局内「秘境水晶」与水晶商店道具表（纯 TS 数据模块）。
 *
 * 与局外「星尘（Stardust）」完全独立：
 * - 秘境水晶仅在单局内获取与消耗（开局 2 颗、普通波次 +1、Boss/审判波 +3、达成试炼 +2）；
 * - 可用于「核心三选一」弹窗内刷新选项（1 → 2 → 3 递增），或在顶栏「秘境水晶商店」购买强化道具。
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

export const INITIAL_CRYSTALS = 2;
export const CRYSTAL_PER_WAVE_CLEAR = 1;
export const CRYSTAL_PER_BOSS_CLEAR = 3;
export const CRYSTAL_PER_FATE_STONE = 2;
export const CRYSTAL_SHOP_REROLL_COST = 1;
/** 局内秘境水晶商店「装备宝物（passive）」同时持有上限，超出需替换旧宝物。 */
export const MAX_CRYSTAL_RELICS = 3;

export type CrystalShopItemId =
  | "rare_candy"
  | "pp_max"
  | "power_bracer"
  | "assault_vest"
  | "lucky_egg"
  | "amulet_coin"
  | "quick_claw"
  | "master_lever"
  | "full_restore"
  | "egg_incubator"
  | "big_nugget"
  | "tm_disc";

export type CrystalShopCategory = "passive" | "instant" | "unit";

export type CrystalShopIconKind =
  | "candy"
  | "potion"
  | "bracer"
  | "vest"
  | "lucky_egg"
  | "coin"
  | "claw"
  | "lever"
  | "medkit"
  | "egg"
  | "nugget"
  | "disc";

export interface CrystalShopItemDef {
  id: CrystalShopItemId;
  name: string;
  cost: number;
  category: CrystalShopCategory;
  shortTag: string;
  description: string;
  accentColor: string;
  iconKind: CrystalShopIconKind;
}

export const CRYSTAL_SHOP_ITEMS: Readonly<Record<CrystalShopItemId, CrystalShopItemDef>> = {
  rare_candy: {
    id: "rare_candy",
    name: "神奇糖果",
    cost: 2,
    category: "unit",
    shortTag: "单体升 2 级",
    description: "选中/最高级宝可梦直接提升 +2 吞噬等级（无视高等级递减，正常触发进化与觉醒）。",
    accentColor: "#38BDF8",
    iconKind: "candy",
  },
  pp_max: {
    id: "pp_max",
    name: "PP极限提升剂",
    cost: 3,
    category: "passive",
    shortTag: "全队初始蓝 +25",
    description: "本局全队开战初始蓝量 +25（装备宝物，占 1 宝物槽，仅对有技能单位生效）。",
    accentColor: "#06B6D4",
    iconKind: "potion",
  },
  power_bracer: {
    id: "power_bracer",
    name: "力量护腕",
    cost: 3,
    category: "passive",
    shortTag: "全队攻击 +12%",
    description: "本局全队攻击力 +12%（装备宝物，占 1 宝物槽，立刻对后续波次生效）。",
    accentColor: "#F97316",
    iconKind: "bracer",
  },
  assault_vest: {
    id: "assault_vest",
    name: "特防背心",
    cost: 3,
    category: "passive",
    shortTag: "全队生命 +15%",
    description: "本局全队最大生命值 +15%（装备宝物，占 1 宝物槽，立刻对后续波次生效）。",
    accentColor: "#22C55E",
    iconKind: "vest",
  },
  lucky_egg: {
    id: "lucky_egg",
    name: "幸运蛋",
    cost: 3,
    category: "passive",
    shortTag: "陪练经验 +0.25",
    description: "本局每次吞噬时，其他队友获得的共享陪练进度 +0.25（装备宝物，占 1 宝物槽）。",
    accentColor: "#FACC15",
    iconKind: "lucky_egg",
  },
  amulet_coin: {
    id: "amulet_coin",
    name: "护符金币",
    cost: 2,
    category: "passive",
    shortTag: "金币奖励 +20%",
    description: "本局战斗击杀与波次通关金币奖励 +20%（装备宝物，占 1 宝物槽）。",
    accentColor: "#EAB308",
    iconKind: "coin",
  },
  quick_claw: {
    id: "quick_claw",
    name: "先制之爪",
    cost: 3,
    category: "passive",
    shortTag: "攻击+8% 蓝+15",
    description: "本局全队攻击力 +8% 且开战初始蓝量 +15（装备宝物，占 1 宝物槽）。",
    accentColor: "#EC4899",
    iconKind: "claw",
  },
  master_lever: {
    id: "master_lever",
    name: "大师轻推器",
    cost: 2,
    category: "instant",
    shortTag: "本波轻推 +2",
    description: "本波立即额外获得 +2 次免费单列向下轻推机会。",
    accentColor: "#3B82F6",
    iconKind: "lever",
  },
  full_restore: {
    id: "full_restore",
    name: "道馆急救包",
    cost: 2,
    category: "instant",
    shortTag: "道馆生命 +1",
    description: "立即恢复道馆生命 +1（不超过当前道馆生命上限）。",
    accentColor: "#EF4444",
    iconKind: "medkit",
  },
  egg_incubator: {
    id: "egg_incubator",
    name: "神秘孵蛋箱",
    cost: 4,
    category: "instant",
    shortTag: "获 1 神秘蛋",
    description: "立即获得 1 颗神秘宝可梦蛋（孵蛋期不占上阵上限，2 波后破壳 ★6V 占 1 位）。",
    accentColor: "#EAB308",
    iconKind: "egg",
  },
  big_nugget: {
    id: "big_nugget",
    name: "金珠礼包",
    cost: 2,
    category: "instant",
    shortTag: "宝可币 +28",
    description: "立即获得 +28 宝可币，可用于本波继续转动老虎机或购买轻推。",
    accentColor: "#F59E0B",
    iconKind: "nugget",
  },
  tm_disc: {
    id: "tm_disc",
    name: "技能光盘",
    cost: 3,
    category: "unit",
    shortTag: "最低刻印 +1",
    description: "选中/最高级宝可梦的最低级刻印 +1 级（若无刻印或全满级则直接 +2 吞噬等级）。",
    accentColor: "#A855F7",
    iconKind: "disc",
  },
};

export const CRYSTAL_SHOP_LIST: readonly CrystalShopItemDef[] = Object.values(CRYSTAL_SHOP_ITEMS);
