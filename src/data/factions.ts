/**
 * SpinLegion 10 大宝可梦机制阵营 × 二阶「进化流派二选一」配置表（P12-Base）。
 *
 * 设计对标 Slotbound 阵营羁绊体系：
 * - 5 大基础阵营（默认解锁）：日照(sun) / 降雨(rain) / 铁壁(bastion) / 祝福(bloom) / 过载(overdrive)；
 * - 5 大进阶阵营（局外星尘天赋树解锁）：秘法(arcane) / 诅咒(curse) / 舍身(berserk) / 工坊(workshop) / 祈愿(wish)；
 * - 尚未解锁的进阶分支在生效时自动平滑回退到对应的 `fallbackFaction`，保证前期精简且零死链；
 * - 按场上「不同 (speciesId + promotionBranchId)」计数组成 2 / 4 / 6 羁绊，重复同分支不叠加计数。
 */

import type {
  AdvancedFactionId,
  BaseFactionId,
  FactionDef,
  FactionId,
  PromotionBranchDef,
} from "../core/types";

export const BASE_FACTION_IDS: readonly BaseFactionId[] = [
  "sun",
  "rain",
  "bastion",
  "bloom",
  "overdrive",
];

export const ADVANCED_FACTION_IDS: readonly AdvancedFactionId[] = [
  "arcane",
  "curse",
  "berserk",
  "workshop",
  "wish",
];

export const ALL_FACTION_IDS: readonly FactionId[] = [
  ...BASE_FACTION_IDS,
  ...ADVANCED_FACTION_IDS,
];

export const FACTIONS: Readonly<Record<FactionId, FactionDef>> = {
  // ===== 5 基础阵营（默认解锁） =====
  sun: {
    id: "sun",
    name: "日照晴天",
    shortName: "日照",
    badge: "日",
    colorHex: "#F97316",
    isAdvanced: false,
    description: "灼烧伤害剧增，日照成员对灼烧目标造成额外爆发。",
    tiers: [
      { threshold: 2, summary: "灼烧×1.4，技能必点火，伤+20%" },
      { threshold: 4, summary: "灼烧×1.8，伤+40%，灼烧回血10%" },
      { threshold: 6, summary: "灼烧×2.3，伤+65%，灼烧回血16%" },
    ],
  },
  rain: {
    id: "rain",
    name: "降雨极速",
    shortName: "降雨",
    badge: "雨",
    colorHex: "#38BDF8",
    isAdvanced: false,
    description: "降雨成员大幅提速，普攻额外回蓝高频放技能。",
    tiers: [
      { threshold: 2, summary: "攻速+18%，普攻额外+4蓝" },
      { threshold: 4, summary: "攻速+35%，普攻额外+7蓝" },
      { threshold: 6, summary: "攻速+55%，普攻额外+12蓝" },
    ],
  },
  bastion: {
    id: "bastion",
    name: "道馆铁壁",
    shortName: "铁壁",
    badge: "盾",
    colorHex: "#94A3B8",
    isAdvanced: false,
    description: "开战获高额护盾，持有护盾期间享受减伤。",
    tiers: [
      { threshold: 2, summary: "开战15%盾，减伤12%，反伤15%盾" },
      { threshold: 4, summary: "开战28%盾，反伤25%，施法续盾" },
      { threshold: 6, summary: "开战42%盾，反伤40%，强续盾" },
    ],
  },
  bloom: {
    id: "bloom",
    name: "森林祝福",
    shortName: "祝福",
    badge: "叶",
    colorHex: "#4ADE80",
    isAdvanced: false,
    description: "首次跌破半血触发急救回血，放大全队治疗与吸血。",
    tiers: [
      { threshold: 2, summary: "半血急救25%，治疗+20%" },
      { threshold: 4, summary: "半血急救38%，治疗+35%" },
      { threshold: 6, summary: "半血急救50%，治疗+50%" },
    ],
  },
  overdrive: {
    id: "overdrive",
    name: "过载电场",
    shortName: "过载",
    badge: "电",
    colorHex: "#FACC15",
    isAdvanced: false,
    description: "对受控目标暴击提升，放技能附加链式麻痹。",
    tiers: [
      { threshold: 2, summary: "暴击+12%，施法落雷1敌+减速" },
      { threshold: 4, summary: "暴击+22%，施法落雷2敌+高伤" },
      { threshold: 6, summary: "暴击+35%，施法落雷3敌+核雷" },
    ],
  },

  // ===== 5 进阶阵营（局外星尘树解锁） =====
  arcane: {
    id: "arcane",
    name: "秘法共鸣",
    shortName: "秘法",
    badge: "秘",
    colorHex: "#A855F7",
    isAdvanced: true,
    description: "技能威力飙升，释放技能后立即返还大量蓝量。",
    tiers: [
      { threshold: 2, summary: "技能伤+25%，施法返15蓝" },
      { threshold: 4, summary: "技能伤+45%，施法返25蓝" },
      { threshold: 6, summary: "技能伤+65%，施法返38蓝" },
    ],
  },
  curse: {
    id: "curse",
    name: "诅咒反噬",
    shortName: "诅咒",
    badge: "咒",
    colorHex: "#C026D3",
    isAdvanced: true,
    description: "受击与技能命中均施加5秒全队易伤诅咒。",
    tiers: [
      { threshold: 2, summary: "全队对诅咒目标+20%" },
      { threshold: 4, summary: "全队对诅咒目标+35%" },
      { threshold: 6, summary: "全队对诅咒目标+55%" },
    ],
  },
  berserk: {
    id: "berserk",
    name: "舍身爆破",
    shortName: "舍身",
    badge: "爆",
    colorHex: "#EF4444",
    isAdvanced: true,
    description: "友军倒下或施法永久叠攻，阵亡先爆破再复生。",
    tiers: [
      { threshold: 2, summary: "叠攻+6%/次，亡爆120%" },
      { threshold: 4, summary: "叠攻+10%/次，亡爆180%" },
      { threshold: 6, summary: "叠攻+15%/次，亡爆250%" },
    ],
  },
  workshop: {
    id: "workshop",
    name: "希鲁夫工坊",
    shortName: "工坊",
    badge: "工",
    colorHex: "#60A5FA",
    isAdvanced: true,
    description: "全队刻印临时升级，并放大威力与触发率。",
    tiers: [
      { threshold: 2, summary: "刻印+1级，威+14%/率+8%" },
      { threshold: 4, summary: "刻印+2级，威+28%/率+15%" },
      { threshold: 6, summary: "刻印+3级，威+45%/率+25%" },
    ],
  },
  wish: {
    id: "wish",
    name: "祈愿奇迹",
    shortName: "祈愿",
    badge: "愿",
    colorHex: "#F472B6",
    isAdvanced: true,
    description: "每波赋予全队阵亡复生次数，逆转绝境。",
    tiers: [
      { threshold: 2, summary: "全队复活1次（45%血）" },
      { threshold: 4, summary: "全队复活2次（65%血）" },
      { threshold: 6, summary: "全队复活3次（90%血）" },
    ],
  },
};

export const FACTION_LIST: readonly FactionDef[] = ALL_FACTION_IDS.map((id) => FACTIONS[id]);

/** 30 个我方物种 × 2 条二阶分支（共 60 个构筑位） */
export const SPECIES_PROMOTION_BRANCHES: Readonly<
  Record<string, readonly [PromotionBranchDef, PromotionBranchDef]>
> = {
  // ===== 火系（6） =====
  vulpix: [
    {
      id: "vulpix_curse",
      name: "妖狐鬼火",
      factionId: "curse",
      fallbackFaction: "sun",
      skillName: "怨念鬼火",
      description: "大范围灼烧并附带诅咒易伤。",
      skillDamageMult: 1.12,
      specialTrait: "burn_aoe",
    },
    {
      id: "vulpix_wish",
      name: "九尾庇护",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "狐火祈愿",
      description: "施法同时为最虚弱队友回血。",
      specialTrait: "team_heal",
    },
  ],
  growlithe: [
    {
      id: "growlithe_sun",
      name: "炎犬突击",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "闪焰冲锋",
      description: "近身引爆灼烧火环，攻速+12%。",
      atkSpeedBonusPct: 0.12,
      specialTrait: "burn_aoe",
    },
    {
      id: "growlithe_bastion",
      name: "威吓护卫",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "烈焰咆哮",
      description: "开战获15%护盾，施法补充护盾。",
      startShieldPct: 0.15,
      specialTrait: "shield_thorns",
    },
  ],
  charmander: [
    {
      id: "charmander_sun",
      name: "太阳之力",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "大字爆炎",
      description: "强化灼烧轰炸，技能伤+18%。",
      skillDamageMult: 1.18,
      specialTrait: "burn_aoe",
    },
    {
      id: "charmander_berserk",
      name: "猛火龙威",
      factionId: "berserk",
      fallbackFaction: "overdrive",
      skillName: "逆鳞爆炎",
      description: "技能伤害×1.35，自损20%血叠舍身。",
      specialTrait: "self_blast",
    },
  ],
  magmar: [
    {
      id: "magmar_sun",
      name: "熔岩炮台",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "喷烟轰炸",
      description: "射程+30，大范围灼烧覆盖。",
      rangeDelta: 30,
      specialTrait: "burn_aoe",
    },
    {
      id: "magmar_curse",
      name: "炎躯咒火",
      factionId: "curse",
      fallbackFaction: "bastion",
      skillName: "焦土炼狱",
      description: "开战获12%护盾，近敌易伤。",
      startShieldPct: 0.12,
      skillDamageMult: 1.1,
    },
  ],
  houndour: [
    {
      id: "houndour_curse",
      name: "暗黑咆哮",
      factionId: "curse",
      fallbackFaction: "sun",
      skillName: "恶之波动",
      description: "灼烧并大幅削弱目标防线。",
      skillDamageMult: 1.15,
      specialTrait: "burn_aoe",
    },
    {
      id: "houndour_arcane",
      name: "炼狱秘犬",
      factionId: "arcane",
      fallbackFaction: "rain",
      skillName: "冥想炎爆",
      description: "施法返还18蓝，持续连射。",
      specialTrait: "mana_refund",
    },
  ],
  moltres: [
    {
      id: "moltres_innate_sun",
      name: "不死日照",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "神鸟猛击",
      description: "传说火焰鸟天生拥有日照与祈愿双羁绊。",
      specialTrait: "burn_aoe",
    },
    {
      id: "moltres_innate_wish",
      name: "涅槃祈愿",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "涅槃圣炎",
      description: "传说火焰鸟天生拥有日照与祈愿双羁绊。",
      specialTrait: "team_heal",
    },
  ],

  // ===== 水系（6） =====
  magikarp: [
    {
      id: "magikarp_berserk",
      name: "暴走破坏",
      factionId: "berserk",
      fallbackFaction: "sun",
      skillName: "暴怒水炮",
      description: "高风险高回报，自爆叠攻。",
      specialTrait: "self_blast",
    },
    {
      id: "magikarp_bastion",
      name: "威吓龙鳞",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "攀瀑护体",
      description: "开战获18%护盾，前排稳健压制。",
      startShieldPct: 0.18,
      specialTrait: "shield_thorns",
    },
  ],
  psyduck: [
    {
      id: "psyduck_arcane",
      name: "念力急涌",
      factionId: "arcane",
      fallbackFaction: "rain",
      skillName: "精神水波",
      description: "施法返还18蓝，频繁放技能。",
      specialTrait: "mana_refund",
    },
    {
      id: "psyduck_workshop",
      name: "灵巧工鸭",
      factionId: "workshop",
      fallbackFaction: "overdrive",
      skillName: "精准水枪",
      description: "攻速+14%，射程+25。",
      atkSpeedBonusPct: 0.14,
      rangeDelta: 25,
    },
  ],
  squirtle: [
    {
      id: "squirtle_rain",
      name: "雨盘炮手",
      factionId: "rain",
      fallbackFaction: "rain",
      skillName: "加农水炮",
      description: "射程+45，攻速+12%远程压制。",
      rangeDelta: 45,
      atkSpeedBonusPct: 0.12,
    },
    {
      id: "squirtle_bastion",
      name: "缩壳要塞",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "高速旋转",
      description: "开战获20%护盾，施法再补护盾。",
      startShieldPct: 0.2,
      specialTrait: "shield_thorns",
    },
  ],
  lapras: [
    {
      id: "lapras_bastion",
      name: "极地巨盾",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "绝对零盾",
      description: "厚盾控场，施法补护盾。",
      startShieldPct: 0.2,
      specialTrait: "shield_thorns",
    },
    {
      id: "lapras_bloom",
      name: "水流环歌",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "治愈冰吟",
      description: "施法治疗残血队友，续航极强。",
      specialTrait: "team_heal",
    },
  ],
  staryu: [
    {
      id: "staryu_rain",
      name: "疾风星辰",
      factionId: "rain",
      fallbackFaction: "rain",
      skillName: "高速水炮",
      description: "攻速+18%，极速攒蓝连射。",
      atkSpeedBonusPct: 0.18,
    },
    {
      id: "staryu_arcane",
      name: "宝石棱镜",
      factionId: "arcane",
      fallbackFaction: "overdrive",
      skillName: "力量宝石",
      description: "技能伤+18%，施法返18蓝。",
      skillDamageMult: 1.18,
      specialTrait: "mana_refund",
    },
  ],
  articuno: [
    {
      id: "articuno_innate_rain",
      name: "极寒降雨",
      factionId: "rain",
      fallbackFaction: "rain",
      skillName: "暴风雪",
      description: "传说急冻鸟天生拥有降雨与铁壁双羁绊。",
      specialTrait: "chain_stun",
    },
    {
      id: "articuno_innate_bastion",
      name: "冰壁守护",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "极光幕",
      description: "传说急冻鸟天生拥有降雨与铁壁双羁绊。",
      specialTrait: "shield_thorns",
    },
  ],

  // ===== 草系（6） =====
  oddish: [
    {
      id: "oddish_curse",
      name: "腐毒孢子",
      factionId: "curse",
      fallbackFaction: "sun",
      skillName: "剧毒溶解",
      description: "强化范围毒伤并挂易伤。",
      skillDamageMult: 1.14,
    },
    {
      id: "oddish_bloom",
      name: "芳香疗法",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "月光孢子",
      description: "施法治疗残血队友，吸血+10%。",
      lifestealPct: 0.1,
      specialTrait: "team_heal",
    },
  ],
  bellsprout: [
    {
      id: "bellsprout_curse",
      name: "酸液陷阱",
      factionId: "curse",
      fallbackFaction: "bastion",
      skillName: "胃液侵蚀",
      description: "技能伤+12%，持续压制前排。",
      skillDamageMult: 1.12,
    },
    {
      id: "bellsprout_berserk",
      name: "吞噬猛扑",
      factionId: "berserk",
      fallbackFaction: "overdrive",
      skillName: "强力鞭打",
      description: "击杀额外回25蓝，攻速+12%。",
      atkSpeedBonusPct: 0.12,
      manaOnKill: 25,
    },
  ],
  bulbasaur: [
    {
      id: "bulbasaur_sun",
      name: "叶绿素炮台",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "日光束",
      description: "射程+120转远程输出，灼烧增伤。",
      rangeDelta: 120,
      specialTrait: "burn_aoe",
    },
    {
      id: "bulbasaur_bloom",
      name: "寄生堡垒",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "终极吸取",
      description: "吸血+14%，施法群体续航。",
      lifestealPct: 0.14,
      specialTrait: "team_heal",
    },
  ],
  exeggutor: [
    {
      id: "exeggutor_berserk",
      name: "疯狂炸蛋",
      factionId: "berserk",
      fallbackFaction: "overdrive",
      skillName: "大爆蛋",
      description: "自损20%血换取×1.35核爆伤害。",
      specialTrait: "self_blast",
    },
    {
      id: "exeggutor_sun",
      name: "叶绿烈阳",
      factionId: "sun",
      fallbackFaction: "sun",
      skillName: "烈阳蛋雨",
      description: "射程+30，大范围挂灼烧。",
      rangeDelta: 30,
      specialTrait: "burn_aoe",
    },
  ],
  shroomish: [
    {
      id: "shroomish_bloom",
      name: "孢子医师",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "吸收孢子",
      description: "吸血+14%，施法治疗队友。",
      lifestealPct: 0.14,
      specialTrait: "team_heal",
    },
    {
      id: "shroomish_overdrive",
      name: "音速技师",
      factionId: "overdrive",
      fallbackFaction: "overdrive",
      skillName: "蘑菇震击",
      description: "攻速+15%，技能附带麻痹震击。",
      atkSpeedBonusPct: 0.15,
      specialTrait: "chain_stun",
    },
  ],
  celebi: [
    {
      id: "celebi_innate_bloom",
      name: "森林圣灵",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "魔法叶",
      description: "传说时拉比天生拥有祝福与秘法双羁绊。",
      specialTrait: "team_heal",
    },
    {
      id: "celebi_innate_arcane",
      name: "时空共鸣",
      factionId: "arcane",
      fallbackFaction: "rain",
      skillName: "时空叶刃",
      description: "传说时拉比天生拥有祝福与秘法双羁绊。",
      specialTrait: "mana_refund",
    },
  ],

  // ===== 电系（6） =====
  magnemite: [
    {
      id: "magnemite_workshop",
      name: "希鲁夫核心",
      factionId: "workshop",
      fallbackFaction: "overdrive",
      skillName: "加农光炮",
      description: "射程+30，全队刻印增益。",
      rangeDelta: 30,
      skillDamageMult: 1.12,
    },
    {
      id: "magnemite_bastion",
      name: "电磁壁垒",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "磁力屏障",
      description: "开战获18%护盾，施法补护盾。",
      startShieldPct: 0.18,
      specialTrait: "shield_thorns",
    },
  ],
  voltorb: [
    {
      id: "voltorb_overdrive",
      name: "高压电磁炮",
      factionId: "overdrive",
      fallbackFaction: "overdrive",
      skillName: "电磁风暴",
      description: "射程+110，技能链式麻痹。",
      rangeDelta: 110,
      specialTrait: "chain_stun",
    },
    {
      id: "voltorb_berserk",
      name: "终极大爆炸",
      factionId: "berserk",
      fallbackFaction: "sun",
      skillName: "大爆炸",
      description: "技能伤×1.35，自损20%血叠舍身。",
      specialTrait: "self_blast",
    },
  ],
  pichu: [
    {
      id: "pichu_overdrive",
      name: "避雷针",
      factionId: "overdrive",
      fallbackFaction: "overdrive",
      skillName: "十万伏特",
      description: "技能链式麻痹，控场暴击。",
      specialTrait: "chain_stun",
    },
    {
      id: "pichu_rain",
      name: "雨天必中雷",
      factionId: "rain",
      fallbackFaction: "rain",
      skillName: "必中打雷",
      description: "攻速+16%，技能伤+14%。",
      atkSpeedBonusPct: 0.16,
      skillDamageMult: 1.14,
    },
  ],
  electabuzz: [
    {
      id: "electabuzz_berserk",
      name: "疯狂伏特",
      factionId: "berserk",
      fallbackFaction: "overdrive",
      skillName: "疯电重拳",
      description: "技能伤×1.35，激进高伤流。",
      specialTrait: "self_blast",
    },
    {
      id: "electabuzz_workshop",
      name: "电厂增幅器",
      factionId: "workshop",
      fallbackFaction: "rain",
      skillName: "蓄能雷拳",
      description: "攻速+15%，击杀额外+22蓝。",
      atkSpeedBonusPct: 0.15,
      manaOnKill: 22,
    },
  ],
  mareep: [
    {
      id: "mareep_overdrive",
      name: "灯塔雷光",
      factionId: "overdrive",
      fallbackFaction: "overdrive",
      skillName: "电网脉冲",
      description: "大范围麻痹控场，射程+25。",
      rangeDelta: 25,
      specialTrait: "chain_stun",
    },
    {
      id: "mareep_wish",
      name: "星光守护",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "治愈灯波",
      description: "施法治疗残血队友，点亮祈愿。",
      specialTrait: "team_heal",
    },
  ],
  zapdos: [
    {
      id: "zapdos_innate_overdrive",
      name: "雷鸣主宰",
      factionId: "overdrive",
      fallbackFaction: "overdrive",
      skillName: "打雷",
      description: "传说闪电鸟天生拥有过载与降雨双羁绊。",
      specialTrait: "chain_stun",
    },
    {
      id: "zapdos_innate_rain",
      name: "雷雨风暴",
      factionId: "rain",
      fallbackFaction: "rain",
      skillName: "暴风雷击",
      description: "传说闪电鸟天生拥有过载与降雨双羁绊。",
    },
  ],

  // ===== 超能系（6） =====
  drowzee: [
    {
      id: "drowzee_curse",
      name: "噩梦编织",
      factionId: "curse",
      fallbackFaction: "overdrive",
      skillName: "噩梦催眠",
      description: "附带麻痹震击与易伤诅咒。",
      specialTrait: "chain_stun",
    },
    {
      id: "drowzee_workshop",
      name: "摇摆工匠",
      factionId: "workshop",
      fallbackFaction: "bastion",
      skillName: "催眠脉冲",
      description: "施法返18蓝，协同工坊刻印。",
      specialTrait: "mana_refund",
    },
  ],
  slowpoke: [
    {
      id: "slowpoke_bloom",
      name: "再生水疗",
      factionId: "bloom",
      fallbackFaction: "bloom",
      skillName: "懒惰疗愈",
      description: "吸血+15%，施法治疗队友。",
      lifestealPct: 0.15,
      specialTrait: "team_heal",
    },
    {
      id: "slowpoke_bastion",
      name: "钝感铁墙",
      factionId: "bastion",
      fallbackFaction: "bastion",
      skillName: "瞬间失忆",
      description: "开战获20%护盾，施法再补盾。",
      startShieldPct: 0.2,
      specialTrait: "shield_thorns",
    },
  ],
  abra: [
    {
      id: "abra_arcane",
      name: "精神爆发",
      factionId: "arcane",
      fallbackFaction: "overdrive",
      skillName: "精神强念",
      description: "技能伤+20%，施法返18蓝。",
      skillDamageMult: 1.2,
      specialTrait: "mana_refund",
    },
    {
      id: "abra_workshop",
      name: "双勺学者",
      factionId: "workshop",
      fallbackFaction: "rain",
      skillName: "念力共鸣",
      description: "攻速+14%，射程+30。",
      atkSpeedBonusPct: 0.14,
      rangeDelta: 30,
    },
  ],
  espeon: [
    {
      id: "espeon_wish",
      name: "晨光祈愿",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "晨光星爆",
      description: "施法治疗残血队友，点亮祈愿。",
      specialTrait: "team_heal",
    },
    {
      id: "espeon_arcane",
      name: "魔法镜面",
      factionId: "arcane",
      fallbackFaction: "rain",
      skillName: "精神冲击",
      description: "技能伤+18%，施法返18蓝。",
      skillDamageMult: 1.18,
      specialTrait: "mana_refund",
    },
  ],
  ralts: [
    {
      id: "ralts_wish",
      name: "月光守护",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "月亮之力",
      description: "施法群体回血，全队复生守护。",
      specialTrait: "team_heal",
    },
    {
      id: "ralts_arcane",
      name: "预知星穹",
      factionId: "arcane",
      fallbackFaction: "overdrive",
      skillName: "预知未来",
      description: "技能伤+22%，施法返18蓝。",
      skillDamageMult: 1.22,
      specialTrait: "mana_refund",
    },
  ],
  mew: [
    {
      id: "mew_innate_arcane",
      name: "幻之秘法",
      factionId: "arcane",
      fallbackFaction: "overdrive",
      skillName: "精神波",
      description: "幻之梦幻天生拥有秘法与祈愿双羁绊。",
      specialTrait: "mana_refund",
    },
    {
      id: "mew_innate_wish",
      name: "幻之祈愿",
      factionId: "wish",
      fallbackFaction: "bloom",
      skillName: "生命祈祷",
      description: "幻之梦幻天生拥有秘法与祈愿双羁绊。",
      specialTrait: "team_heal",
    },
  ],

  // ===== 冰系（5） =====
  snorunt: [
    { id: "snorunt_rain", name: "雪幕急射", factionId: "rain", fallbackFaction: "rain", skillName: "冰冻之风", description: "攻速+14%，冰系范围控场。", atkSpeedBonusPct: 0.14 },
    { id: "snorunt_bastion", name: "冰晶护壳", factionId: "bastion", fallbackFaction: "bastion", skillName: "极光幕", description: "开战护盾+18%，反震控场。", startShieldPct: 0.18, specialTrait: "shield_thorns" },
  ],
  spheal: [
    { id: "spheal_bastion", name: "厚脂壁垒", factionId: "bastion", fallbackFaction: "bastion", skillName: "冰球滚动", description: "开战护盾+22%，前排坚实。", startShieldPct: 0.22, specialTrait: "shield_thorns" },
    { id: "spheal_bloom", name: "极地续航", factionId: "bloom", fallbackFaction: "bloom", skillName: "冰海治愈", description: "吸血+12%，施法治疗队友。", lifestealPct: 0.12, specialTrait: "team_heal" },
  ],
  snover: [
    { id: "snover_bloom", name: "森林降雪", factionId: "bloom", fallbackFaction: "bloom", skillName: "暴雪绽放", description: "群体治疗+10%吸血。", lifestealPct: 0.1, specialTrait: "team_heal" },
    { id: "snover_curse", name: "霜蚀冻伤", factionId: "curse", fallbackFaction: "rain", skillName: "木槌冰爆", description: "技能伤+18%，挂冰蚀易伤。", skillDamageMult: 1.18 },
  ],
  glaceon: [
    { id: "glaceon_arcane", name: "镜冰共鸣", factionId: "arcane", fallbackFaction: "rain", skillName: "冰冻光束", description: "技能伤+20%，施法返蓝。", skillDamageMult: 1.2, specialTrait: "mana_refund" },
    { id: "glaceon_overdrive", name: "碎冰连击", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "冰锥齐射", description: "攻速+16%，附带电击眩晕。", atkSpeedBonusPct: 0.16, specialTrait: "chain_stun" },
  ],
  regice: [
    { id: "regice_innate_bastion", name: "寒冰神柱", factionId: "bastion", fallbackFaction: "bastion", skillName: "绝对零度", description: "雷吉艾斯天生拥有铁壁与秘法双羁绊。", specialTrait: "shield_thorns" },
    { id: "regice_innate_arcane", name: "极光秘法", factionId: "arcane", fallbackFaction: "rain", skillName: "冰晶光束", description: "雷吉艾斯天生拥有铁壁与秘法双羁绊。", specialTrait: "mana_refund" },
  ],

  // ===== 龙系（5） =====
  swablu: [
    { id: "swablu_wish", name: "云羽祈歌", factionId: "wish", fallbackFaction: "bloom", skillName: "治愈铃声", description: "吸血+10%，群体续航。", lifestealPct: 0.1, specialTrait: "team_heal" },
    { id: "swablu_arcane", name: "棉花龙息", factionId: "arcane", fallbackFaction: "rain", skillName: "龙之波动", description: "技能伤+16%，返蓝循环。", skillDamageMult: 1.16, specialTrait: "mana_refund" },
  ],
  bagon: [
    { id: "bagon_berserk", name: "逆鳞猛冲", factionId: "berserk", fallbackFaction: "sun", skillName: "逆鳞俯冲", description: "攻速+14%，技能伤+14%。", atkSpeedBonusPct: 0.14, skillDamageMult: 1.14 },
    { id: "bagon_sun", name: "炽焰龙息", factionId: "sun", fallbackFaction: "sun", skillName: "大字爆龙", description: "范围灼烧爆裂。", specialTrait: "burn_aoe" },
  ],
  axew: [
    { id: "axew_berserk", name: "战斧狂怒", factionId: "berserk", fallbackFaction: "overdrive", skillName: "双斧乱斩", description: "击杀回22蓝，技能伤+16%。", manaOnKill: 22, skillDamageMult: 1.16 },
    { id: "axew_overdrive", name: "龙舞疾风", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "龙爪突袭", description: "攻速+18%，高频输出。", atkSpeedBonusPct: 0.18 },
  ],
  latias: [
    { id: "latias_wish", name: "薄雾守护", factionId: "wish", fallbackFaction: "bloom", skillName: "薄雾球", description: "治疗队友并返蓝。", specialTrait: "team_heal" },
    { id: "latias_arcane", name: "无限圣光", factionId: "arcane", fallbackFaction: "rain", skillName: "洁净光波", description: "技能伤+22%，施法返蓝。", skillDamageMult: 1.22, specialTrait: "mana_refund" },
  ],
  rayquaza: [
    { id: "rayquaza_innate_berserk", name: "画龙点睛", factionId: "berserk", fallbackFaction: "sun", skillName: "画龙点睛", description: "烈空坐天生拥有舍身与过载双羁绊。", skillDamageMult: 1.2 },
    { id: "rayquaza_innate_overdrive", name: "苍穹德尔塔", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "流星群", description: "烈空坐天生拥有舍身与过载双羁绊。", specialTrait: "chain_stun" },
  ],

  // ===== 格斗系（5） =====
  mankey: [
    { id: "mankey_berserk", name: "愤怒拳印", factionId: "berserk", fallbackFaction: "sun", skillName: "十字劈", description: "攻速+16%，阵亡爆裂。", atkSpeedBonusPct: 0.16, specialTrait: "self_blast" },
    { id: "mankey_overdrive", name: "连环快拳", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "音速拳", description: "攻速+18%，击杀回20蓝。", atkSpeedBonusPct: 0.18, manaOnKill: 20 },
  ],
  machop: [
    { id: "machop_bastion", name: "健美铁躯", factionId: "bastion", fallbackFaction: "bastion", skillName: "爆裂拳", description: "开战护盾+20%，近战强压。", startShieldPct: 0.2, specialTrait: "shield_thorns" },
    { id: "machop_berserk", name: "四臂猛攻", factionId: "berserk", fallbackFaction: "sun", skillName: "近身战", description: "技能伤+18%，击杀回18蓝。", skillDamageMult: 1.18, manaOnKill: 18 },
  ],
  riolu: [
    { id: "riolu_arcane", name: "波导大师", factionId: "arcane", fallbackFaction: "rain", skillName: "波导弹", description: "射程+120转波导远程。", rangeDelta: 120, specialTrait: "mana_refund" },
    { id: "riolu_overdrive", name: "神速格斗", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "神速连拳", description: "攻速+20%，击杀回20蓝。", atkSpeedBonusPct: 0.2, manaOnKill: 20 },
  ],
  makuhita: [
    { id: "makuhita_bastion", name: "铁掌磐石", factionId: "bastion", fallbackFaction: "bastion", skillName: "猛推", description: "开战护盾+24%，反伤耐打。", startShieldPct: 0.24, specialTrait: "shield_thorns" },
    { id: "makuhita_bloom", name: "厚重回气", factionId: "bloom", fallbackFaction: "bloom", skillName: "吸取拳", description: "吸血+15%，稳守前排。", lifestealPct: 0.15 },
  ],
  terrakion: [
    { id: "terrakion_innate_berserk", name: "圣剑冲阵", factionId: "berserk", fallbackFaction: "sun", skillName: "圣剑", description: "代拉基翁天生拥有舍身与铁壁双羁绊。", skillDamageMult: 1.18 },
    { id: "terrakion_innate_bastion", name: "岩窟铁躯", factionId: "bastion", fallbackFaction: "bastion", skillName: "岩刃", description: "代拉基翁天生拥有舍身与铁壁双羁绊。", specialTrait: "shield_thorns" },
  ],

  // ===== 钢系（5） =====
  bronzor: [
    { id: "bronzor_bastion", name: "古铜铁壁", factionId: "bastion", fallbackFaction: "bastion", skillName: "铁壁", description: "开战护盾+20%，全队减伤。", startShieldPct: 0.2, specialTrait: "shield_thorns" },
    { id: "bronzor_workshop", name: "钟鸣工坊", factionId: "workshop", fallbackFaction: "overdrive", skillName: "陀螺球", description: "强化刻印与技能伤+14%。", skillDamageMult: 1.14 },
  ],
  mawile: [
    { id: "mawile_bastion", name: "钢颚守卫", factionId: "bastion", fallbackFaction: "bastion", skillName: "铁头", description: "护盾+18%，反伤眩晕。", startShieldPct: 0.18, specialTrait: "shield_thorns" },
    { id: "mawile_curse", name: "欺诈咬击", factionId: "curse", fallbackFaction: "overdrive", skillName: "咬碎", description: "技能伤+18%，削弱目标。", skillDamageMult: 1.18 },
  ],
  shieldon: [
    { id: "shieldon_bastion", name: "要塞之盾", factionId: "bastion", fallbackFaction: "bastion", skillName: "金属爆炸", description: "开战护盾+28%，反伤极大。", startShieldPct: 0.28, specialTrait: "shield_thorns" },
    { id: "shieldon_workshop", name: "城防机关", factionId: "workshop", fallbackFaction: "rain", skillName: "加农光炮", description: "刻印增幅，强化耐久输出。", skillDamageMult: 1.12 },
  ],
  pineco: [
    { id: "pineco_workshop", name: "齿轮堡垒", factionId: "workshop", fallbackFaction: "bastion", skillName: "陀螺风暴", description: "全队刻印联动+16%技伤。", skillDamageMult: 1.16 },
    { id: "pineco_berserk", name: "大爆炸核", factionId: "berserk", fallbackFaction: "sun", skillName: "大爆炸", description: "阵亡触发强力范围自爆。", specialTrait: "self_blast" },
  ],
  registeel: [
    { id: "registeel_innate_bastion", name: "精钢神柱", factionId: "bastion", fallbackFaction: "bastion", skillName: "铁蹄光线", description: "雷吉斯奇鲁天生拥有铁壁与工坊双羁绊。", specialTrait: "shield_thorns" },
    { id: "registeel_innate_workshop", name: "核心锻造", factionId: "workshop", fallbackFaction: "overdrive", skillName: "加农光炮", description: "雷吉斯奇鲁天生拥有铁壁与工坊双羁绊。", skillDamageMult: 1.15 },
  ],

  // ===== 恶系（5） =====
  poochyena: [
    { id: "poochyena_curse", name: "怨恨狼群", factionId: "curse", fallbackFaction: "sun", skillName: "大声咆哮", description: "挂载易伤并压制输出。", skillDamageMult: 1.14 },
    { id: "poochyena_berserk", name: "疯咬突击", factionId: "berserk", fallbackFaction: "overdrive", skillName: "咬碎", description: "攻速+14%，击杀回20蓝。", atkSpeedBonusPct: 0.14, manaOnKill: 20 },
  ],
  murkrow: [
    { id: "murkrow_curse", name: "暗鸦厄咒", factionId: "curse", fallbackFaction: "rain", skillName: "黑夜魔影", description: "技能伤+18%，诅咒增伤。", skillDamageMult: 1.18 },
    { id: "murkrow_overdrive", name: "夜袭快影", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "突袭", description: "攻速+16%，暴击衔接。", atkSpeedBonusPct: 0.16 },
  ],
  umbreon: [
    { id: "umbreon_curse", name: "月影诅咒", factionId: "curse", fallbackFaction: "bastion", skillName: "大声咆哮", description: "开战护盾+18%，反弹诅咒。", startShieldPct: 0.18 },
    { id: "umbreon_bloom", name: "月光祈佑", factionId: "bloom", fallbackFaction: "bloom", skillName: "月光", description: "吸血+14%，群体治疗。", lifestealPct: 0.14, specialTrait: "team_heal" },
  ],
  spiritomb: [
    { id: "spiritomb_curse", name: "百八怨灵", factionId: "curse", fallbackFaction: "bastion", skillName: "恶之波动", description: "范围诅咒+20%技伤。", skillDamageMult: 1.2 },
    { id: "spiritomb_arcane", name: "禁锢秘法", factionId: "arcane", fallbackFaction: "rain", skillName: "奇异之风", description: "施法返蓝高频爆伤。", specialTrait: "mana_refund" },
  ],
  darkrai: [
    { id: "darkrai_innate_curse", name: "梦魇降临", factionId: "curse", fallbackFaction: "overdrive", skillName: "暗黑洞", description: "达克莱伊天生拥有诅咒与秘法双羁绊。", skillDamageMult: 1.2 },
    { id: "darkrai_innate_arcane", name: "暗影秘法", factionId: "arcane", fallbackFaction: "rain", skillName: "食梦", description: "达克莱伊天生拥有诅咒与秘法双羁绊。", specialTrait: "mana_refund" },
  ],

  // ===== 一般系（5） =====
  pidgey: [
    { id: "pidgey_overdrive", name: "顺风疾羽", factionId: "overdrive", fallbackFaction: "overdrive", skillName: "暴风", description: "攻速+16%，轻巧机动。", atkSpeedBonusPct: 0.16 },
    { id: "pidgey_rain", name: "高空连射", factionId: "rain", fallbackFaction: "rain", skillName: "空气斩", description: "射程+50，稳定输出。", rangeDelta: 50 },
  ],
  jigglypuff: [
    { id: "jigglypuff_wish", name: "摇篮祈愿", factionId: "wish", fallbackFaction: "bloom", skillName: "唱歌", description: "施法治疗队友，吸血+10%。", lifestealPct: 0.1, specialTrait: "team_heal" },
    { id: "jigglypuff_bloom", name: "星愿祝福", factionId: "bloom", fallbackFaction: "bloom", skillName: "巨声", description: "群体回复与范围音波。", specialTrait: "team_heal" },
  ],
  kangaskhan: [
    { id: "kangaskhan_bastion", name: "母性铁壁", factionId: "bastion", fallbackFaction: "bastion", skillName: "增强拳", description: "开战护盾+20%，强韧前排。", startShieldPct: 0.2, specialTrait: "shield_thorns" },
    { id: "kangaskhan_berserk", name: "亲子连打", factionId: "berserk", fallbackFaction: "sun", skillName: "击掌奇袭", description: "攻速+15%，技能伤+14%。", atkSpeedBonusPct: 0.15, skillDamageMult: 1.14 },
  ],
  slakoth: [
    { id: "slakoth_berserk", name: "狂暴觉醒", factionId: "berserk", fallbackFaction: "sun", skillName: "终极冲击", description: "技能伤+24%，爆炸拳威。", skillDamageMult: 1.24 },
    { id: "slakoth_bastion", name: "懒散护盾", factionId: "bastion", fallbackFaction: "bastion", skillName: "泰山压顶", description: "开战护盾+22%，扛伤重拳。", startShieldPct: 0.22, specialTrait: "shield_thorns" },
  ],
  arceus: [
    { id: "arceus_innate_wish", name: "创世祈愿", factionId: "wish", fallbackFaction: "bloom", skillName: "制裁光砾", description: "阿尔宙斯天生拥有祈愿与工坊双羁绊。", specialTrait: "team_heal" },
    { id: "arceus_innate_workshop", name: "石板共鸣", factionId: "workshop", fallbackFaction: "overdrive", skillName: "创世之光", description: "阿尔宙斯天生拥有祈愿与工坊双羁绊。", skillDamageMult: 1.22 },
  ],
};

/** 5 只传说神兽天生双阵营 */
export const LEGENDARY_INNATE_FACTIONS: Readonly<
  Record<
    string,
    readonly [
      { factionId: FactionId; fallback: BaseFactionId },
      { factionId: FactionId; fallback: BaseFactionId },
    ]
  >
> = {
  moltres: [
    { factionId: "sun", fallback: "sun" },
    { factionId: "wish", fallback: "bloom" },
  ],
  articuno: [
    { factionId: "rain", fallback: "rain" },
    { factionId: "bastion", fallback: "bastion" },
  ],
  zapdos: [
    { factionId: "overdrive", fallback: "overdrive" },
    { factionId: "rain", fallback: "rain" },
  ],
  celebi: [
    { factionId: "bloom", fallback: "bloom" },
    { factionId: "arcane", fallback: "rain" },
  ],
  mew: [
    { factionId: "arcane", fallback: "overdrive" },
    { factionId: "wish", fallback: "bloom" },
  ],
  regice: [
    { factionId: "bastion", fallback: "bastion" },
    { factionId: "arcane", fallback: "rain" },
  ],
  rayquaza: [
    { factionId: "berserk", fallback: "sun" },
    { factionId: "overdrive", fallback: "overdrive" },
  ],
  terrakion: [
    { factionId: "berserk", fallback: "sun" },
    { factionId: "bastion", fallback: "bastion" },
  ],
  registeel: [
    { factionId: "bastion", fallback: "bastion" },
    { factionId: "workshop", fallback: "overdrive" },
  ],
  darkrai: [
    { factionId: "curse", fallback: "overdrive" },
    { factionId: "arcane", fallback: "rain" },
  ],
  arceus: [
    { factionId: "wish", fallback: "bloom" },
    { factionId: "workshop", fallback: "overdrive" },
  ],
};

/** 若进阶阵营尚未解锁，则平滑回退到对应的基础阵营。 */
export function resolveEffectiveFaction(
  factionId: FactionId,
  fallback: BaseFactionId,
  unlockedFactions?: readonly FactionId[],
): FactionId {
  if (!unlockedFactions || unlockedFactions.includes(factionId)) {
    return factionId;
  }
  return fallback;
}

export function getSpeciesPromotionBranches(
  speciesId: string,
): readonly [PromotionBranchDef, PromotionBranchDef] | undefined {
  return SPECIES_PROMOTION_BRANCHES[speciesId];
}

/** 获取物种在一阶时天生所属的基础阵营（回退到 sun）。 */
export function getSpeciesBaseFaction(speciesId: string): BaseFactionId {
  return SPECIES_PROMOTION_BRANCHES[speciesId]?.[0]?.fallbackFaction ?? "sun";
}

export function getPromotionBranch(
  speciesId: string,
  branchId: string | null | undefined,
): PromotionBranchDef | undefined {
  if (!branchId) return undefined;
  const pair = SPECIES_PROMOTION_BRANCHES[speciesId];
  if (!pair) return undefined;
  return pair.find((b) => b.id === branchId);
}

export function resolveLegendaryFactions(
  speciesId: string,
  unlockedFactions?: readonly FactionId[],
): { primary: FactionId; secondary: FactionId } | null {
  const pair = LEGENDARY_INNATE_FACTIONS[speciesId];
  if (!pair) return null;
  const primary = resolveEffectiveFaction(pair[0].factionId, pair[0].fallback, unlockedFactions);
  const secondary = resolveEffectiveFaction(pair[1].factionId, pair[1].fallback, unlockedFactions);
  return { primary, secondary };
}
