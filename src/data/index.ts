export {
  TYPE_ADVANTAGE_MULTIPLIER,
  TYPE_DUAL_ADVANTAGE_CAP,
  TYPE_DISADVANTAGE_MULTIPLIER,
  TYPE_DUAL_DISADVANTAGE_FLOOR,
  TYPE_IMMUNE_SOFT_MULTIPLIER,
  TYPE_MIN_MULTIPLIER,
  TYPE_NEUTRAL_MULTIPLIER,
  STAB_MULTIPLIER,
  BASE_SLOT_ELEMENTS,
  UNLOCKABLE_SLOT_ELEMENTS,
  ALL_SLOT_ELEMENTS,
  ALL_POKEMON_TYPES,
  getTypeEffectiveness,
  hasStab,
  ELEMENT_LABELS,
  ELEMENT_COLORS,
  POKEMON_TYPE_LABELS,
  POKEMON_TYPE_COLORS,
} from "./typeChart";

export {
  ASCENSION_TRIGGER_LABELS,
  ASCENSION_SKILLS,
  ASCENSION_SKILL_LIST,
  getAscensionSkillDef,
  CANONICAL_SECONDARY_TYPE,
  getCanonicalSecondaryType,
  rollAscensionChoices,
} from "./ascensionSkills";

export {
  RARITY_ORDER,
  RARITY_LABELS,
  RARITY_COLORS,
  RARITY_IMPRINT_SLOTS,
  RARITY_ABSORB_GAIN,
  OVERFLOW_ABSORB_BONUS,
  MAX_IMPRINT_LEVEL,
  SAME_ELEMENT_ABSORB_BONUS,
  IMPRINT_SKILLS,
  IMPRINT_SKILL_LIST,
} from "./imprints";

export {
  AWAKENING_ABSORB_LV,
  HELD_ITEMS,
  HELD_ITEM_LIST,
} from "./heldItems";

export {
  POKEMON_SPECIES,
  POKEMON_LIST,
  getSpeciesPoolByElementAndRarity,
} from "./pokemon";

export { ENEMY_AFFIX_DEFS, ENEMY_ARCHETYPES, ENEMY_LIST } from "./enemies";
export type { EnemyAffixDef } from "./enemies";
export { PRESET_BUILDS, PRESET_BUILD_MAP } from "./builds";
export type { PresetBuildDef } from "./builds";
export { WAVES } from "./waves";
export {
  DEFAULT_SLOT_CONFIG,
  INITIAL_GOLD,
  INITIAL_BASE_HP,
} from "./slotConfig";

export {
  META_BRANCH_LABELS,
  META_NODES,
  META_NODE_LIST,
  UNLOCKABLE_STARTERS,
} from "./metaTree";
export type {
  MetaBranchId,
  MetaEffectKey,
  MetaNodeDef,
  UnlockableStarterDef,
} from "./metaTree";

export {
  BASE_FACTION_IDS,
  ADVANCED_FACTION_IDS,
  ALL_FACTION_IDS,
  FACTIONS,
  FACTION_LIST,
  SPECIES_PROMOTION_BRANCHES,
  LEGENDARY_INNATE_FACTIONS,
  resolveEffectiveFaction,
  getSpeciesPromotionBranches,
  getSpeciesBaseFaction,
  getPromotionBranch,
  resolveLegendaryFactions,
} from "./factions";

export {
  DEFAULT_COMMAND_LIMIT,
  DEFAULT_NUDGES_PER_WAVE,
  CORE_MILESTONE_WAVES,
  CORE_SPIN_MILESTONES,
  CORE_SPIN_POST_STEP,
  MAX_ACTIVE_CORES,
  JUDGMENT_WAVE_NUMBERS,
  CORE_LIST,
  CORES,
  getCoreDef,
  FATE_STONE_LIST,
  FATE_STONES,
  getFateStoneDef,
} from "./cores";
export type {
  SlotCoreDef,
  FateStoneTier,
  FateStoneQuestKind,
  FateStoneRewardKind,
  FateStoneDef,
} from "./cores";

export {
  INITIAL_CRYSTALS,
  CRYSTAL_PER_WAVE_CLEAR,
  CRYSTAL_PER_BOSS_CLEAR,
  CRYSTAL_PER_FATE_STONE,
  CRYSTAL_SHOP_REROLL_COST,
  MAX_CRYSTAL_RELICS,
  CRYSTAL_SHOP_ITEMS,
  CRYSTAL_SHOP_LIST,
} from "./crystalShop";
export type {
  CrystalShopItemId,
  CrystalShopCategory,
  CrystalShopIconKind,
  CrystalShopItemDef,
} from "./crystalShop";

export {
  DEFAULT_STAGE_MAP_ID,
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTIES,
  DIFFICULTY_LIST,
  STAGE_MAPS,
  STAGE_MAP_LIST,
  getStageMapDef,
  getDifficultyDef,
  buildStageWaves,
  buildEndlessWave,
} from "./stages";
export type {
  StageMapId,
  DifficultyId,
  DifficultyDef,
  StageMapDef,
} from "./stages";

export { ACHIEVEMENT_LIST, ACHIEVEMENTS } from "./achievements";
export type { AchievementId, AchievementDef } from "./achievements";
