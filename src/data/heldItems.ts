/**
 * Pokémon Held Items — serves as the Lv.30 Awakening choice system
 * (mapping directly to Slotbound's Level 30 Awakening milestone).
 */

import type { HeldItemDef, HeldItemId } from "../core/types";

/** Absorb LV required (alongside max evolution stage) to awaken Held Item choice. */
export const AWAKENING_ABSORB_LV = 30;

export const HELD_ITEMS: Readonly<Record<HeldItemId, HeldItemDef>> = {
  life_orb: {
    id: "life_orb",
    name: "生命宝珠",
    atkBonusPct: 0.3,
    description: "全面强化攻击力 +30%。",
  },
  leftovers: {
    id: "leftovers",
    name: "剩饭",
    regenPctPerSec: 0.025,
    description: "战斗中每秒自动回复 2.5% 最大生命值。",
  },
  choice_scarf: {
    id: "choice_scarf",
    name: "讲究围巾",
    atkSpeedBonusPct: 0.35,
    moveSpeedBonusPct: 0.25,
    description: "攻击速度 +35%，移动速度 +25%。",
  },
  scope_lens: {
    id: "scope_lens",
    name: "焦点镜",
    critChanceBonus: 0.22,
    critMultiplier: 1.85,
    description: "暴击率 +22%，暴击伤害提升至 185%。",
  },
  focus_sash: {
    id: "focus_sash",
    name: "气势披带",
    focusSashOnce: true,
    description: "每波战斗首次受到致命伤害时保留 1 点生命值。",
  },
  charcoal: {
    id: "charcoal",
    name: "木炭",
    elementAffinity: "fire",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，火系刻印效果 +40%。",
  },
  mystic_water: {
    id: "mystic_water",
    name: "神秘水滴",
    elementAffinity: "water",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，水系刻印效果 +40%。",
  },
  miracle_seed: {
    id: "miracle_seed",
    name: "奇迹种子",
    elementAffinity: "grass",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，草系刻印效果 +40%。",
  },
  magnet: {
    id: "magnet",
    name: "磁铁",
    elementAffinity: "electric",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，电系刻印效果 +40%。",
  },
  twisted_spoon: {
    id: "twisted_spoon",
    name: "弯曲的汤匙",
    elementAffinity: "psychic",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，超能系刻印效果 +40%。",
  },
  never_melt_ice: {
    id: "never_melt_ice",
    name: "不融冰",
    elementAffinity: "ice",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，冰系刻印效果 +40%。",
  },
  dragon_fang: {
    id: "dragon_fang",
    name: "龙之牙",
    elementAffinity: "dragon",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，龙系刻印效果 +40%。",
  },
  black_belt: {
    id: "black_belt",
    name: "黑带",
    elementAffinity: "fighting",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，格斗系刻印效果 +40%。",
  },
  metal_coat: {
    id: "metal_coat",
    name: "金属膜",
    elementAffinity: "steel",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，钢系刻印效果 +40%。",
  },
  black_glasses: {
    id: "black_glasses",
    name: "黑色眼镜",
    elementAffinity: "dark",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，恶系刻印效果 +40%。",
  },
  silk_scarf: {
    id: "silk_scarf",
    name: "丝绸围巾",
    elementAffinity: "normal",
    elementSkillBonusPct: 0.4,
    atkBonusPct: 0.12,
    description: "攻击 +12%，一般系刻印效果 +40%。",
  },
};

export const HELD_ITEM_LIST: readonly HeldItemDef[] = Object.values(HELD_ITEMS);
