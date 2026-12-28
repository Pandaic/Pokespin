import type { SlotConfig } from "../core/types";

/**
 * SpinLegion (Pokémon × Slotbound) 3×3 属性老虎机默认配置。
 *
 * - symbolWeights：5 大经典属性均衡 18% + 万能大师球（joker）10%。
 * - rarityWeights：参考 PokéCatch Online 5 阶稀有度权重。
 */
export const DEFAULT_SLOT_CONFIG: SlotConfig = {
  baseSpinCost: 10,
  spinCostStep: 5,
  symbolWeights: {
    fire: 19.7,
    water: 19.7,
    grass: 19.7,
    electric: 19.7,
    psychic: 19.7,
    ice: 0,
    dragon: 0,
    fighting: 0,
    steel: 0,
    dark: 0,
    normal: 0,
    joker: 1.5,
  },
  rarityWeights: {
    common: 63,
    uncommon: 26.3,
    rare: 8,
    epic: 2.2,
    legendary: 0.5,
  },
};

/** 开局初始宝可币 */
export const INITIAL_GOLD = 24;

/** 道馆初始生命值 */
export const INITIAL_BASE_HP = 6;
