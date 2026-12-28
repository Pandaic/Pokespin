/**
 * Pokespin V1.0 — 限界突破进阶被动属性技能库（全 18 属性 × 2 档 = 36 枚技能）。
 *
 * 规则：
 * - 达成限界突破等级（普 34 / 优 38 / 稀 42 / 史 46 / 传 52）时触发 3 选 1；
 * - 选中某技能后，宝可梦同时获得该技能对应的「第二属性（双属性）」，享受双本系 +30% STAB 与双属性克制；
 * - 第 1 槽优先保底提供该宝可梦原版官方副属性（CANONICAL_SECONDARY_TYPE）；
 * - 宝可梦自身稀有度越高，刷出史诗 / 传说进阶技的权重越高。
 */

import type { AscensionSkillDef, AscensionTrigger, PokemonType, RarityId } from "../core/types";
import { createSeededRng } from "../engine/prng";

export const ASCENSION_TRIGGER_LABELS: Readonly<Record<AscensionTrigger, string>> = {
  every_n_attacks: "普攻连击",
  on_skill_cast: "施法联动",
  on_crit: "暴击触发",
  on_hit: "受击反震",
  periodic: "周期领域",
};

export const ASCENSION_SKILLS: Readonly<Record<string, AscensionSkillDef>> = {
  // === 1. 一般（Normal）===
  asc_normal_quick: {
    id: "asc_normal_quick",
    name: "电光连击",
    type: "normal",
    rarity: "common",
    trigger: "every_n_attacks",
    effectKind: "execute_strike",
    triggerEveryN: 4,
    powerMult: 1.05,
    description: "每 4 次攻击追加 105% 攻击力的一般系突击（残血增伤）。",
  },
  asc_normal_giga: {
    id: "asc_normal_giga",
    name: "终极冲击",
    type: "normal",
    rarity: "epic",
    trigger: "on_skill_cast",
    effectKind: "aoe_burst",
    powerMult: 1.45,
    radius: 110,
    description: "释放大招时触发 145% 攻击力的一般系重震冲击波。",
  },

  // === 2. 火（Fire）===
  asc_fire_flare: {
    id: "asc_fire_flare",
    name: "烈焰溅射",
    type: "fire",
    rarity: "uncommon",
    trigger: "every_n_attacks",
    effectKind: "aoe_burst",
    triggerEveryN: 3,
    powerMult: 0.9,
    radius: 85,
    description: "每 3 次攻击引发 90% 火焰溅射爆燃。",
  },
  asc_fire_blast: {
    id: "asc_fire_blast",
    name: "大字炎域",
    type: "fire",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "dot_field",
    powerMult: 1.65,
    radius: 120,
    description: "释放大招时引爆 165% 火焰灼烧领域并施加烈火灼伤。",
  },

  // === 3. 水（Water）===
  asc_water_aqua: {
    id: "asc_water_aqua",
    name: "水流喷射",
    type: "water",
    rarity: "common",
    trigger: "every_n_attacks",
    effectKind: "line_beam",
    triggerEveryN: 4,
    powerMult: 0.95,
    radius: 90,
    description: "每 4 次攻击穿透喷射 95% 攻击力的水箭。",
  },
  asc_water_tidal: {
    id: "asc_water_tidal",
    name: "潮汐治愈",
    type: "water",
    rarity: "epic",
    trigger: "periodic",
    effectKind: "lifesteal_nova",
    cooldownSec: 4.5,
    powerMult: 1.25,
    radius: 120,
    description: "每 4.5 秒涌动潮汐波，造成 125% 水系伤害并回复自身生命。",
  },

  // === 4. 草（Grass）===
  asc_grass_petal: {
    id: "asc_grass_petal",
    name: "飞叶快刀",
    type: "grass",
    rarity: "common",
    trigger: "every_n_attacks",
    effectKind: "line_beam",
    triggerEveryN: 3,
    powerMult: 0.82,
    radius: 95,
    description: "每 3 次攻击发射高速草叶刃，穿透造成 82% 伤害。",
  },
  asc_grass_bloom: {
    id: "asc_grass_bloom",
    name: "光合绽放",
    type: "grass",
    rarity: "epic",
    trigger: "periodic",
    effectKind: "lifesteal_nova",
    cooldownSec: 4.8,
    powerMult: 1.15,
    radius: 125,
    description: "每 4.8 秒绽放草系领域，伤害周围敌人并治愈全队。",
  },

  // === 5. 电（Electric）===
  asc_electric_spark: {
    id: "asc_electric_spark",
    name: "电弧弹跳",
    type: "electric",
    rarity: "rare",
    trigger: "on_crit",
    effectKind: "chain_bolt",
    cooldownSec: 1.4,
    powerMult: 1.1,
    radius: 130,
    description: "暴击时跳出连锁电弧，打击至多 3 名敌人并短暂麻痹。",
  },
  asc_electric_storm: {
    id: "asc_electric_storm",
    name: "雷霆过载",
    type: "electric",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "chain_bolt",
    powerMult: 1.7,
    radius: 150,
    description: "施法召唤狂暴天雷，连锁轰击 4 名敌人造成 170% 伤害。",
  },

  // === 6. 冰（Ice）===
  asc_ice_shard: {
    id: "asc_ice_shard",
    name: "冰砾齐刺",
    type: "ice",
    rarity: "uncommon",
    trigger: "every_n_attacks",
    effectKind: "aoe_burst",
    triggerEveryN: 3,
    powerMult: 0.88,
    radius: 90,
    description: "每 3 次攻击降下冰砾造成 88% 伤害并附加减速。",
  },
  asc_ice_blizzard: {
    id: "asc_ice_blizzard",
    name: "绝对零度",
    type: "ice",
    rarity: "legendary",
    trigger: "periodic",
    effectKind: "dot_field",
    cooldownSec: 4.6,
    powerMult: 1.5,
    radius: 140,
    description: "每 4.6 秒席卷暴风雪，150% 范围冰伤并大幅冻结减速。",
  },

  // === 7. 格斗（Fighting）===
  asc_fighting_aura: {
    id: "asc_fighting_aura",
    name: "波导弹破甲",
    type: "fighting",
    rarity: "rare",
    trigger: "every_n_attacks",
    effectKind: "armor_shred",
    triggerEveryN: 3,
    powerMult: 1.15,
    radius: 95,
    description: "每 3 次攻击震击敌人，造成 115% 格斗伤害并施加 4 秒破甲易伤。",
  },
  asc_fighting_close: {
    id: "asc_fighting_close",
    name: "近身崩拳",
    type: "fighting",
    rarity: "epic",
    trigger: "on_crit",
    effectKind: "execute_strike",
    cooldownSec: 1.6,
    powerMult: 1.55,
    description: "暴击时追加 155% 格斗崩拳，对半血以下敌人额外 +35%。",
  },

  // === 8. 毒（Poison）===
  asc_poison_sludge: {
    id: "asc_poison_sludge",
    name: "剧毒泥沼",
    type: "poison",
    rarity: "uncommon",
    trigger: "on_skill_cast",
    effectKind: "dot_field",
    powerMult: 1.05,
    radius: 105,
    description: "施法在目标区域泼洒毒沼，105% 范围伤害并持续剧毒腐蚀。",
  },
  asc_poison_fang: {
    id: "asc_poison_fang",
    name: "毒菱蔓延",
    type: "poison",
    rarity: "epic",
    trigger: "periodic",
    effectKind: "armor_shred",
    cooldownSec: 4.5,
    powerMult: 1.25,
    radius: 125,
    description: "每 4.5 秒散播毒菱，125% 毒伤并使敌人易伤 4 秒。",
  },

  // === 9. 地面（Ground）===
  asc_ground_tomb: {
    id: "asc_ground_tomb",
    name: "流沙震波",
    type: "ground",
    rarity: "rare",
    trigger: "every_n_attacks",
    effectKind: "aoe_burst",
    triggerEveryN: 4,
    powerMult: 1.2,
    radius: 110,
    description: "每 4 次攻击撼动地面，造成 120% 范围震伤并减速。",
  },
  asc_ground_quake: {
    id: "asc_ground_quake",
    name: "地震余波",
    type: "ground",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "aoe_burst",
    powerMult: 1.75,
    radius: 150,
    description: "施法引发大地震，175% 超大范围震波并破甲 4 秒。",
  },

  // === 10. 飞行（Flying）===
  asc_flying_slash: {
    id: "asc_flying_slash",
    name: "空气斩",
    type: "flying",
    rarity: "uncommon",
    trigger: "every_n_attacks",
    effectKind: "line_beam",
    triggerEveryN: 3,
    powerMult: 0.95,
    radius: 100,
    description: "每 3 次攻击挥出穿透风刃，造成 95% 飞行系伤害。",
  },
  asc_flying_tailwind: {
    id: "asc_flying_tailwind",
    name: "顺风加速",
    type: "flying",
    rarity: "epic",
    trigger: "periodic",
    effectKind: "team_haste_buff",
    cooldownSec: 5.0,
    powerMult: 1.1,
    radius: 115,
    description: "每 5 秒掀动顺风，全队提速并切裂周围敌人（110% 伤害）。",
  },

  // === 11. 超能（Psychic）===
  asc_psychic_wave: {
    id: "asc_psychic_wave",
    name: "精神冲击",
    type: "psychic",
    rarity: "rare",
    trigger: "on_crit",
    effectKind: "line_beam",
    cooldownSec: 1.6,
    powerMult: 1.25,
    radius: 105,
    description: "暴击时穿透发射 125% 超能念波。",
  },
  asc_psychic_future: {
    id: "asc_psychic_future",
    name: "预知星爆",
    type: "psychic",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "aoe_burst",
    powerMult: 1.72,
    radius: 135,
    description: "施法降下超能星爆，造成 172% 范围精神伤害并短暂眩晕。",
  },

  // === 12. 虫（Bug）===
  asc_bug_uturn: {
    id: "asc_bug_uturn",
    name: "急速折返",
    type: "bug",
    rarity: "common",
    trigger: "every_n_attacks",
    effectKind: "chain_bolt",
    triggerEveryN: 3,
    powerMult: 0.85,
    radius: 110,
    description: "每 3 次攻击快速折返连击 2 名敌人（85% 伤害）。",
  },
  asc_bug_buzz: {
    id: "asc_bug_buzz",
    name: "虫鸣震荡",
    type: "bug",
    rarity: "epic",
    trigger: "on_skill_cast",
    effectKind: "armor_shred",
    powerMult: 1.38,
    radius: 120,
    description: "施法释放高频虫鸣，138% 范围伤害并削弱敌人护甲。",
  },

  // === 13. 岩石（Rock）===
  asc_rock_edge: {
    id: "asc_rock_edge",
    name: "尖石突刺",
    type: "rock",
    rarity: "rare",
    trigger: "every_n_attacks",
    effectKind: "execute_strike",
    triggerEveryN: 3,
    powerMult: 1.22,
    description: "每 3 次攻击唤出尖石突刺，造成 122% 高暴击岩石伤害。",
  },
  asc_rock_slide: {
    id: "asc_rock_slide",
    name: "岩崩压制",
    type: "rock",
    rarity: "epic",
    trigger: "on_hit",
    effectKind: "shield_counter",
    cooldownSec: 2.4,
    powerMult: 1.32,
    radius: 115,
    description: "受击时触发岩崩反震（132% 伤害）并凝结少量护盾。",
  },

  // === 14. 幽灵（Ghost）===
  asc_ghost_sneak: {
    id: "asc_ghost_sneak",
    name: "暗影偷袭",
    type: "ghost",
    rarity: "rare",
    trigger: "on_crit",
    effectKind: "execute_strike",
    cooldownSec: 1.5,
    powerMult: 1.32,
    description: "暴击时从影中追袭 132% 幽灵伤害，残血目标增伤。",
  },
  asc_ghost_curse: {
    id: "asc_ghost_curse",
    name: "潜灵噬魂",
    type: "ghost",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "lifesteal_nova",
    powerMult: 1.55,
    radius: 130,
    description: "施法释放暗影噬魂波，155% 伤害并高额汲取生命。",
  },

  // === 15. 龙（Dragon）===
  asc_dragon_breath: {
    id: "asc_dragon_breath",
    name: "龙之怒息",
    type: "dragon",
    rarity: "rare",
    trigger: "every_n_attacks",
    effectKind: "line_beam",
    triggerEveryN: 4,
    powerMult: 1.35,
    radius: 115,
    description: "每 4 次攻击吐出穿透龙息，造成 135% 龙系伤害。",
  },
  asc_dragon_meteor: {
    id: "asc_dragon_meteor",
    name: "流星群陨落",
    type: "dragon",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "aoe_burst",
    powerMult: 1.9,
    radius: 145,
    description: "施法召唤流星群轰炸全场区域，造成 190% 龙系巨额爆伤。",
  },

  // === 16. 恶（Dark）===
  asc_dark_pursuit: {
    id: "asc_dark_pursuit",
    name: "恶意追击",
    type: "dark",
    rarity: "uncommon",
    trigger: "on_crit",
    effectKind: "execute_strike",
    cooldownSec: 1.5,
    powerMult: 1.24,
    description: "暴击时追加 124% 恶系处决斩击，目标越残越痛。",
  },
  asc_dark_pulse: {
    id: "asc_dark_pulse",
    name: "暗黑波动",
    type: "dark",
    rarity: "epic",
    trigger: "on_skill_cast",
    effectKind: "armor_shred",
    powerMult: 1.45,
    radius: 125,
    description: "施法扩散恶系波动，145% 范围伤害并破甲 4 秒。",
  },

  // === 17. 钢（Steel）===
  asc_steel_burst: {
    id: "asc_steel_burst",
    name: "金属反击",
    type: "steel",
    rarity: "rare",
    trigger: "on_hit",
    effectKind: "shield_counter",
    cooldownSec: 2.0,
    powerMult: 1.28,
    radius: 110,
    description: "受击时弹射 128% 钢系反震波，并补充自身 10% 护盾。",
  },
  asc_steel_beam: {
    id: "asc_steel_beam",
    name: "加农光炮",
    type: "steel",
    rarity: "epic",
    trigger: "periodic",
    effectKind: "line_beam",
    cooldownSec: 4.2,
    powerMult: 1.52,
    radius: 125,
    description: "每 4.2 秒发射钢系加农光束，造成 152% 穿透伤害并破甲。",
  },

  // === 18. 妖精（Fairy）===
  asc_fairy_gleam: {
    id: "asc_fairy_gleam",
    name: "魔法闪耀",
    type: "fairy",
    rarity: "uncommon",
    trigger: "every_n_attacks",
    effectKind: "aoe_burst",
    triggerEveryN: 4,
    powerMult: 1.0,
    radius: 105,
    description: "每 4 次攻击绽放妖精闪光，造成 100% 范围伤害。",
  },
  asc_fairy_moon: {
    id: "asc_fairy_moon",
    name: "月亮之力",
    type: "fairy",
    rarity: "legendary",
    trigger: "on_skill_cast",
    effectKind: "lifesteal_nova",
    powerMult: 1.62,
    radius: 135,
    description: "施法引动月华新星，162% 范围妖精伤害并治愈自身。",
  },
};

export const ASCENSION_SKILL_LIST: readonly AscensionSkillDef[] = Object.values(ASCENSION_SKILLS);

export function getAscensionSkillDef(id: string | null | undefined): AscensionSkillDef | null {
  if (!id) return null;
  return ASCENSION_SKILLS[id] ?? null;
}

/** 30 只现有我方宝可梦的原版官方/最契合副属性表（第 1 槽保底命中）。 */
export const CANONICAL_SECONDARY_TYPE: Readonly<Record<string, PokemonType>> = {
  // 火系
  vulpix: "fairy",
  growlithe: "normal",
  charmander: "flying",
  magmar: "fighting",
  houndour: "dark",
  moltres: "flying",
  // 水系
  magikarp: "flying",
  psyduck: "psychic",
  squirtle: "steel",
  lapras: "ice",
  staryu: "psychic",
  articuno: "ice",
  // 草系
  oddish: "poison",
  bellsprout: "poison",
  bulbasaur: "poison",
  shroomish: "fighting",
  exeggutor: "psychic",
  celebi: "psychic",
  // 电系
  magnemite: "steel",
  voltorb: "normal",
  pichu: "fairy",
  electabuzz: "fighting",
  mareep: "dragon",
  zapdos: "flying",
  // 超能系
  drowzee: "dark",
  slowpoke: "water",
  abra: "ghost",
  espeon: "fairy",
  ralts: "fairy",
  mew: "dragon",
  // 冰系
  snorunt: "ghost",
  spheal: "water",
  snover: "grass",
  glaceon: "fairy",
  regice: "steel",
  // 龙系
  swablu: "flying",
  bagon: "flying",
  axew: "fighting",
  latias: "psychic",
  rayquaza: "flying",
  // 格斗系
  mankey: "dark",
  machop: "rock",
  riolu: "steel",
  makuhita: "normal",
  terrakion: "rock",
  // 钢系
  bronzor: "psychic",
  mawile: "fairy",
  shieldon: "rock",
  pineco: "bug",
  registeel: "fighting",
  // 恶系
  poochyena: "normal",
  murkrow: "flying",
  umbreon: "psychic",
  spiritomb: "ghost",
  darkrai: "ghost",
  // 一般系
  pidgey: "flying",
  jigglypuff: "fairy",
  kangaskhan: "fighting",
  slakoth: "ground",
  arceus: "dragon",
};

export function getCanonicalSecondaryType(speciesId: string): PokemonType {
  return CANONICAL_SECONDARY_TYPE[speciesId] ?? "normal";
}

/** 宝可梦稀有度 → 进阶技能稀有度抽取权重（高稀有度更易刷出史诗/传说特性技）。 */
const ASCENSION_RARITY_WEIGHTS: Readonly<Record<RarityId, Readonly<Record<RarityId, number>>>> = {
  common: { common: 34, uncommon: 34, rare: 22, epic: 8, legendary: 2 },
  uncommon: { common: 22, uncommon: 34, rare: 28, epic: 13, legendary: 3 },
  rare: { common: 12, uncommon: 24, rare: 34, epic: 22, legendary: 8 },
  epic: { common: 5, uncommon: 14, rare: 28, epic: 35, legendary: 18 },
  legendary: { common: 2, uncommon: 8, rare: 20, epic: 36, legendary: 34 },
};

function pickWeightedSkill(
  candidates: readonly AscensionSkillDef[],
  unitRarity: RarityId,
  rng: () => number,
): AscensionSkillDef {
  const weights = ASCENSION_RARITY_WEIGHTS[unitRarity];
  let total = 0;
  for (const s of candidates) {
    total += weights[s.rarity] ?? 10;
  }
  let roll = rng() * total;
  for (const s of candidates) {
    roll -= weights[s.rarity] ?? 10;
    if (roll <= 0) return s;
  }
  return candidates[candidates.length - 1];
}

/**
 * 确定性抽取 3 个互异属性的限界突破进阶技能：
 * - 第 1 槽：保底该宝可梦原版副属性（`CANONICAL_SECONDARY_TYPE`）
 * - 第 2~3 槽：从其余 17 属性中按宝可梦稀有度权重抽取
 */
export function rollAscensionChoices(
  speciesId: string,
  unitRarity: RarityId,
  seed: number,
): [string, string, string] {
  const rng = createSeededRng(seed);
  const canonicalType = getCanonicalSecondaryType(speciesId);
  const canonicalPool = ASCENSION_SKILL_LIST.filter((s) => s.type === canonicalType);
  const first = pickWeightedSkill(
    canonicalPool.length > 0 ? canonicalPool : ASCENSION_SKILL_LIST,
    unitRarity,
    rng,
  );

  const usedTypes = new Set<PokemonType>([first.type]);
  const picks: AscensionSkillDef[] = [first];

  for (let slot = 1; slot < 3; slot += 1) {
    const pool = ASCENSION_SKILL_LIST.filter((s) => !usedTypes.has(s.type));
    const chosen = pickWeightedSkill(pool, unitRarity, rng);
    usedTypes.add(chosen.type);
    picks.push(chosen);
  }

  return [picks[0].id, picks[1].id, picks[2].id];
}
