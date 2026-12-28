/**
 * SpinLegion 12 套官方预设「胡牌」流派构筑表（P16 + P17，纯 TS 数据模块）。
 *
 * 含 5 套「关键核心驱动流」（靠 1~2 个机制核心运转）与 7 套「阵营羁绊流」，
 * 在后期（普通 W20 / 困难 W30）均可顺畅运转并具备鲜明的爽点闭环。
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports.
 */

import type { FactionId, HeldItemId } from "../core/types";
import type { CrystalShopItemId } from "./crystalShop";

export interface PresetBuildDef {
  id: string;
  name: string;
  kind: "core_engine" | "faction_synergy";
  tagline: string;
  keyFactions: ReadonlyArray<{ factionId: FactionId; targetTier: 2 | 4 | 6 }>;
  keyCoreIds: readonly string[];
  keyHeldItemIds: readonly HeldItemId[];
  keyRelicIds: readonly CrystalShopItemId[];
  keySpeciesIds: readonly string[];
  playstyleTip: string;
}

export const PRESET_BUILDS: readonly PresetBuildDef[] = [
  {
    id: "egg_6v_rush",
    name: "★6V 破壳孵蛋流",
    kind: "core_engine",
    tagline: "蛋不占上限，破壳即保底史诗/传说 + 永久 ×1.25 攻血",
    keyFactions: [
      { factionId: "wish", targetTier: 2 },
      { factionId: "arcane", targetTier: 2 },
    ],
    keyCoreIds: ["egg_twin_hatch", "egg_fast_incubator"],
    keyHeldItemIds: ["life_orb", "scope_lens"],
    keyRelicIds: ["egg_incubator", "lucky_egg"],
    keySpeciesIds: ["moltres", "zapdos", "mew", "celebi"],
    playstyleTip: "双黄彩蛋 + 极速孵蛋器（或破壳共鸣），靠轻推凑三联蛋滚出多只 ★6V 突破主 C。",
  },
  {
    id: "sun_burn_nuke",
    name: "日照灼烧核弹流",
    kind: "faction_synergy",
    tagline: "技能必挂高倍灼烧，灼烧吸血兼顾爆发与续航",
    keyFactions: [
      { factionId: "sun", targetTier: 4 },
      { factionId: "arcane", targetTier: 2 },
    ],
    keyCoreIds: ["fire_amp", "harmony_catalyst"],
    keyHeldItemIds: ["charcoal", "life_orb"],
    keyRelicIds: ["power_bracer", "pp_max"],
    keySpeciesIds: ["moltres", "charmander", "magmar", "growlithe"],
    playstyleTip: "4 日照放技能必点火并按灼烧伤害回血，搭配木炭与喷火龙/火焰鸟清场。",
  },
  {
    id: "rain_arcane_mg",
    name: "降雨秘法机关枪流",
    kind: "faction_synergy",
    tagline: "普攻高回蓝 + 施法返蓝，每 1~2 秒狂轰满蓝大招",
    keyFactions: [
      { factionId: "rain", targetTier: 4 },
      { factionId: "arcane", targetTier: 2 },
    ],
    keyCoreIds: ["water_amp", "eco_motor"],
    keyHeldItemIds: ["choice_scarf", "mystic_water"],
    keyRelicIds: ["pp_max", "quick_claw"],
    keySpeciesIds: ["articuno", "squirtle", "staryu", "mew"],
    playstyleTip: "4 降雨叠攻速回蓝，2 秘法施法返 15 蓝，突破限界减蓝耗后大招连发。",
  },
  {
    id: "overdrive_storm",
    name: "过载链雷暴击流",
    kind: "faction_synergy",
    tagline: "技能必落链雷并附带减速，无视霸体照样炸满暴击",
    keyFactions: [
      { factionId: "overdrive", targetTier: 4 },
      { factionId: "wish", targetTier: 2 },
    ],
    keyCoreIds: ["electric_amp", "nudge_battery"],
    keyHeldItemIds: ["magnet", "scope_lens"],
    keyRelicIds: ["quick_claw", "power_bracer"],
    keySpeciesIds: ["zapdos", "pichu", "mareep", "voltorb"],
    playstyleTip: "4 过载每次施法对 2 敌额外劈落链雷并挂减速触发暴击加成，磁铁放大雷系刻印。",
  },
  {
    id: "bastion_bloom_thorns",
    name: "铁壁祝福反伤永动流",
    kind: "faction_synergy",
    tagline: "高护盾反伤 + 施法续盾 + 治疗放大，专治后期秒杀",
    keyFactions: [
      { factionId: "bastion", targetTier: 4 },
      { factionId: "bloom", targetTier: 2 },
    ],
    keyCoreIds: ["grass_amp", "harvest_charm"],
    keyHeldItemIds: ["leftovers", "miracle_seed"],
    keyRelicIds: ["assault_vest", "pp_max"],
    keySpeciesIds: ["squirtle", "lapras", "articuno", "celebi"],
    playstyleTip: "4 铁壁护盾存续期间受击反伤并施法续盾，搭配 2 祝福急救与剩饭稳扛高压波。",
  },
  {
    id: "berserk_wish_nuke",
    name: "舍身祈愿不死爆破流",
    kind: "faction_synergy",
    tagline: "阵亡先爆破再原地复生，叠攻后二次自爆毁天灭地",
    keyFactions: [
      { factionId: "berserk", targetTier: 4 },
      { factionId: "wish", targetTier: 2 },
    ],
    keyCoreIds: ["trainer_manual", "harmony_catalyst"],
    keyHeldItemIds: ["focus_sash", "life_orb"],
    keyRelicIds: ["power_bracer", "assault_vest"],
    keySpeciesIds: ["charmander", "magikarp", "electabuzz", "exeggutor"],
    playstyleTip: "4 舍身施法与阵亡均叠全队攻击，配合 2 祈愿复生触发双次大范围亡爆。",
  },
  {
    id: "curse_arcane_melt",
    name: "诅咒秘法融化流",
    kind: "faction_synergy",
    tagline: "施法主动范围挂易伤诅咒，全队伤害集体放大",
    keyFactions: [
      { factionId: "curse", targetTier: 4 },
      { factionId: "arcane", targetTier: 2 },
    ],
    keyCoreIds: ["psychic_amp", "rarity_filter"],
    keyHeldItemIds: ["twisted_spoon", "life_orb"],
    keyRelicIds: ["pp_max", "power_bracer"],
    keySpeciesIds: ["vulpix", "magmar", "houndour", "mew"],
    playstyleTip: "4 诅咒让受击/技能命中的敌人全队易伤 +35%，搭配 2 秘法高能 AOEs 瞬间融化前排。",
  },
  {
    id: "workshop_imprint_firework",
    name: "希鲁夫工坊多刻印烟花流",
    kind: "faction_synergy",
    tagline: "全队刻印临时 +2 级、威力与触发率双飙升",
    keyFactions: [
      { factionId: "workshop", targetTier: 4 },
      { factionId: "arcane", targetTier: 2 },
    ],
    keyCoreIds: ["harmony_catalyst", "trainer_manual"],
    keyHeldItemIds: ["scope_lens", "choice_scarf"],
    keyRelicIds: ["tm_disc", "lucky_egg"],
    keySpeciesIds: ["magnemite", "electabuzz", "abra", "psyduck"],
    playstyleTip: "4 工坊放大全部 5 槽传说主 C 的刻印等级、触发率与威力，配合招式学习器满屏特效。",
  },
  {
    id: "spin_tycoon_engine",
    name: "连中囤币熔炉流",
    kind: "core_engine",
    tagline: "双线返费 + 囤币变攻血，越存越富越打越猛",
    keyFactions: [],
    keyCoreIds: ["spin_rebate_engine", "gold_to_power"],
    keyHeldItemIds: ["life_orb", "choice_scarf"],
    keyRelicIds: ["amulet_coin", "power_bracer"],
    keySpeciesIds: ["mew", "charmander", "squirtle", "pichu"],
    playstyleTip: "靠连中永动机免费连转滚雪球，配合黄金熔炉将未花宝可币转化为最高 +60% 全队攻血。",
  },
  {
    id: "nudge_sniper_engine",
    name: "微调多线狙击流",
    kind: "core_engine",
    tagline: "高额轻推精准凑多线，升稀 + 全队经验 + 水晶齐爆",
    keyFactions: [],
    keyCoreIds: ["nudge_jackpot", "multi_line_overclock"],
    keyHeldItemIds: ["scope_lens", "leftovers"],
    keyRelicIds: ["lucky_egg", "pp_max"],
    keySpeciesIds: ["zapdos", "articuno", "moltres", "celebi"],
    playstyleTip: "利用精准微调仪每波额外 2 次轻推凑双线，既升稀有度返币又触发多线过载阀全队升级。",
  },
  {
    id: "gluttony_alchemy_engine",
    name: "暴食放生炼金流",
    kind: "core_engine",
    tagline: "单核暴食拉满刻印，杂鱼放生双倍返币兼喂主 C",
    keyFactions: [],
    keyCoreIds: ["gluttony_furnace", "release_alchemy"],
    keyHeldItemIds: ["life_orb", "focus_sash"],
    keyRelicIds: ["tm_disc", "power_bracer"],
    keySpeciesIds: ["moltres", "zapdos", "mew", "charmander"],
    playstyleTip: "主力吃暴食熔炉快速冲高 LV 与满级刻印，多余低稀卡放生炼金换双倍金币并注入主力进度。",
  },
  {
    id: "gambler_crystal_engine",
    name: "孤注水晶超频流",
    kind: "core_engine",
    tagline: "高费翻倍出传说，囤满水晶开战即爆高伤满蓝大招",
    keyFactions: [],
    keyCoreIds: ["all_in_gambler", "crystal_overdrive"],
    keyHeldItemIds: ["choice_scarf", "scope_lens"],
    keyRelicIds: ["pp_max", "power_bracer"],
    keySpeciesIds: ["mew", "moltres", "articuno", "zapdos"],
    playstyleTip: "孤注一掷拉翻史诗/传说权重并双倍出货，配水晶超频核留存水晶把技能伤害与开局蓝量拉爆。",
  },
  {
    id: "combo_crit_engine",
    name: "连击暴击机关枪流",
    kind: "core_engine",
    tagline: "极速普攻 + 高额暴击回蓝 + 每 4 击残影连斩溅射",
    keyFactions: [
      { factionId: "overdrive", targetTier: 2 },
      { factionId: "rain", targetTier: 2 },
    ],
    keyCoreIds: ["swift_metronome", "crit_prism", "phantom_barrage"],
    keyHeldItemIds: ["scope_lens", "choice_scarf"],
    keyRelicIds: ["quick_claw", "power_bracer"],
    keySpeciesIds: ["zapdos", "pichu", "staryu", "articuno"],
    playstyleTip: "星尘树解锁「连击暴击核包」，迅捷节拍器叠攻速、暴击棱镜暴击回蓝，配残影连斩核心满屏连击溅射。",
  },
  {
    id: "shield_thorns_engine",
    name: "护盾反震超新星流",
    kind: "core_engine",
    tagline: "开战厚盾加攻 + 受击双倍反伤回蓝 + 破盾/施法反震眩晕",
    keyFactions: [
      { factionId: "bastion", targetTier: 4 },
      { factionId: "bloom", targetTier: 2 },
    ],
    keyCoreIds: ["aegis_capacitor", "thorn_coil", "nova_counter"],
    keyHeldItemIds: ["leftovers", "focus_sash"],
    keyRelicIds: ["assault_vest", "pp_max"],
    keySpeciesIds: ["squirtle", "lapras", "articuno", "celebi"],
    playstyleTip: "星尘树解锁「护盾反震核包」，电磁壁垒开战挂盾加攻，荆棘电容反伤回蓝，破盾与放技能双触发超新星眩晕。",
  },
];

export const PRESET_BUILD_MAP: Readonly<Record<string, PresetBuildDef>> = PRESET_BUILDS.reduce<
  Record<string, PresetBuildDef>
>((acc, b) => {
  acc[b.id] = b;
  return acc;
}, {});
