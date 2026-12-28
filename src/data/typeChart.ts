/**
 * Full 18-type Pokémon effectiveness chart with roguelike-tuned multipliers.
 *
 * - Single advantage: ×1.25 (dual weakness capped at ×1.50)
 * - Single disadvantage: ×0.82 (dual resistance floored at ×0.68)
 * - Original immunity (0×): softened to ×0.55 so mono-type builds never soft-lock
 * - Global floor: ×0.50
 * - STAB (Same-Type Attack Bonus): ×1.30 (+30%) on active skills, matching imprints,
 *   and ascension passive skills.
 */

import type {
  BaseElementType,
  ElementType,
  PokemonType,
  UnlockableElementType,
} from "../core/types";

export const BASE_SLOT_ELEMENTS: readonly BaseElementType[] = [
  "fire",
  "water",
  "grass",
  "electric",
  "psychic",
];

export const UNLOCKABLE_SLOT_ELEMENTS: readonly UnlockableElementType[] = [
  "ice",
  "dragon",
  "fighting",
  "steel",
  "dark",
  "normal",
];

export const ALL_SLOT_ELEMENTS: readonly ElementType[] = [
  ...BASE_SLOT_ELEMENTS,
  ...UNLOCKABLE_SLOT_ELEMENTS,
];

export const TYPE_ADVANTAGE_MULTIPLIER = 1.25;
export const TYPE_DUAL_ADVANTAGE_CAP = 1.5;
export const TYPE_DISADVANTAGE_MULTIPLIER = 0.82;
export const TYPE_DUAL_DISADVANTAGE_FLOOR = 0.68;
export const TYPE_IMMUNE_SOFT_MULTIPLIER = 0.55;
export const TYPE_MIN_MULTIPLIER = 0.5;
export const TYPE_NEUTRAL_MULTIPLIER = 1.0;

/** 本系技能一致加成（STAB）：+30% */
export const STAB_MULTIPLIER = 1.3;

export const ALL_POKEMON_TYPES: readonly PokemonType[] = [
  "normal",
  "fire",
  "water",
  "grass",
  "electric",
  "ice",
  "fighting",
  "poison",
  "ground",
  "flying",
  "psychic",
  "bug",
  "rock",
  "ghost",
  "dragon",
  "dark",
  "steel",
  "fairy",
];

const SUPER_EFFECTIVE: Readonly<Record<PokemonType, readonly PokemonType[]>> = {
  normal: [],
  fire: ["grass", "ice", "bug", "steel"],
  water: ["fire", "ground", "rock"],
  grass: ["water", "ground", "rock"],
  electric: ["water", "flying"],
  ice: ["grass", "ground", "flying", "dragon"],
  fighting: ["normal", "ice", "rock", "dark", "steel"],
  poison: ["grass", "fairy"],
  ground: ["fire", "electric", "poison", "rock", "steel"],
  flying: ["grass", "fighting", "bug"],
  psychic: ["fighting", "poison"],
  bug: ["grass", "psychic", "dark"],
  rock: ["fire", "ice", "flying", "bug"],
  ghost: ["psychic", "ghost"],
  dragon: ["dragon"],
  dark: ["psychic", "ghost"],
  steel: ["ice", "rock", "fairy"],
  fairy: ["fighting", "dragon", "dark"],
};

const NOT_VERY_EFFECTIVE: Readonly<Record<PokemonType, readonly PokemonType[]>> = {
  normal: ["rock", "steel"],
  fire: ["fire", "water", "rock", "dragon"],
  water: ["water", "grass", "dragon"],
  grass: ["fire", "grass", "poison", "flying", "bug", "dragon", "steel"],
  electric: ["electric", "grass", "dragon"],
  ice: ["fire", "water", "ice", "steel"],
  fighting: ["poison", "flying", "psychic", "bug", "fairy"],
  poison: ["poison", "ground", "rock", "ghost"],
  ground: ["grass", "bug"],
  flying: ["electric", "rock", "steel"],
  psychic: ["psychic", "steel"],
  bug: ["fire", "fighting", "poison", "flying", "ghost", "steel", "fairy"],
  rock: ["fighting", "ground", "steel"],
  ghost: ["dark"],
  dragon: ["steel"],
  dark: ["fighting", "dark", "fairy"],
  steel: ["fire", "water", "electric", "steel"],
  fairy: ["fire", "poison", "steel"],
};

const IMMUNE_SOFT: Readonly<Record<PokemonType, readonly PokemonType[]>> = {
  normal: ["ghost"],
  fire: [],
  water: [],
  grass: [],
  electric: ["ground"],
  ice: [],
  fighting: ["ghost"],
  poison: ["steel"],
  ground: ["flying"],
  flying: [],
  psychic: ["dark"],
  bug: [],
  rock: [],
  ghost: ["normal"],
  dragon: ["fairy"],
  dark: [],
  steel: [],
  fairy: [],
};

function singleTypeEffectiveness(attacker: PokemonType, defender: PokemonType): number {
  if (IMMUNE_SOFT[attacker].includes(defender)) {
    return TYPE_IMMUNE_SOFT_MULTIPLIER;
  }
  if (SUPER_EFFECTIVE[attacker].includes(defender)) {
    return TYPE_ADVANTAGE_MULTIPLIER;
  }
  if (NOT_VERY_EFFECTIVE[attacker].includes(defender)) {
    return TYPE_DISADVANTAGE_MULTIPLIER;
  }
  return TYPE_NEUTRAL_MULTIPLIER;
}

export function getTypeEffectiveness(
  attacker: PokemonType,
  defenderPrimary: PokemonType,
  defenderSecondary?: PokemonType | null,
): number {
  const m1 = singleTypeEffectiveness(attacker, defenderPrimary);
  if (!defenderSecondary || defenderSecondary === defenderPrimary) {
    return m1;
  }
  const m2 = singleTypeEffectiveness(attacker, defenderSecondary);
  if (m1 > 1.0 && m2 > 1.0) {
    return TYPE_DUAL_ADVANTAGE_CAP;
  }
  if (m1 === TYPE_DISADVANTAGE_MULTIPLIER && m2 === TYPE_DISADVANTAGE_MULTIPLIER) {
    return TYPE_DUAL_DISADVANTAGE_FLOOR;
  }
  const raw = Math.round(m1 * m2 * 100) / 100;
  return Math.max(TYPE_MIN_MULTIPLIER, Math.min(TYPE_DUAL_ADVANTAGE_CAP, raw));
}

export function hasStab(
  attackType: PokemonType,
  unitPrimary: PokemonType,
  unitSecondary?: PokemonType | null,
): boolean {
  return attackType === unitPrimary || (unitSecondary != null && attackType === unitSecondary);
}

export const ELEMENT_LABELS: Readonly<Record<ElementType, string>> = {
  fire: "火",
  water: "水",
  grass: "草",
  electric: "电",
  psychic: "超能",
  ice: "冰",
  dragon: "龙",
  fighting: "格斗",
  steel: "钢",
  dark: "恶",
  normal: "一般",
};

export const ELEMENT_COLORS: Readonly<Record<ElementType, string>> = {
  fire: "#EF4444",
  water: "#3B82F6",
  grass: "#22C55E",
  electric: "#EAB308",
  psychic: "#A855F7",
  ice: "#38BDF8",
  dragon: "#4338CA",
  fighting: "#C2410C",
  steel: "#64748B",
  dark: "#334155",
  normal: "#A8A29E",
};

export const POKEMON_TYPE_LABELS: Readonly<Record<PokemonType, string>> = {
  normal: "一般",
  fire: "火",
  water: "水",
  grass: "草",
  electric: "电",
  ice: "冰",
  fighting: "格斗",
  poison: "毒",
  ground: "地面",
  flying: "飞行",
  psychic: "超能",
  bug: "虫",
  rock: "岩石",
  ghost: "幽灵",
  dragon: "龙",
  dark: "恶",
  steel: "钢",
  fairy: "妖精",
};

export const POKEMON_TYPE_COLORS: Readonly<Record<PokemonType, string>> = {
  normal: "#A8A29E",
  fire: "#EF4444",
  water: "#3B82F6",
  grass: "#22C55E",
  electric: "#EAB308",
  ice: "#38BDF8",
  fighting: "#C2410C",
  poison: "#9333EA",
  ground: "#B45309",
  flying: "#60A5FA",
  psychic: "#A855F7",
  bug: "#65A30D",
  rock: "#78716C",
  ghost: "#4F46E5",
  dragon: "#4338CA",
  dark: "#334155",
  steel: "#64748B",
  fairy: "#EC4899",
};
