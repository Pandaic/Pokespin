/**
 * SpinLegion（宝可梦 × Slotbound）V5 多地图 × 三难度配置表（纯 TS 数据模块）。
 *
 * 4 张梯度地图（每图拥有独立 4 专属敌怪阵容）× 3 个梯度波次难度（10 / 20 / 30 波）：
 * - 简单 10 波（基础怪 + 简单上手，无需 3 阶/觉醒即可通关）
 * - 普通 20 波（11–20 波加入单变异词缀 + 二阶段 Boss，需完整构筑）
 * - 困难 30 波（21–30 波双复合词缀 + 高难精英快龙 + 三阶段终极 Boss）
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

import type { ElementType, EnemyAffixId, WaveConfig, WaveSpawnGroup } from "../core/types";

export type StageMapId =
  | "viridian_gym"
  | "cinnabar_volcano"
  | "seafoam_island"
  | "power_plant"
  | "rocket_hq"
  | "sky_pillar";

export type DifficultyId = "easy" | "normal" | "hard";

export const DEFAULT_STAGE_MAP_ID: StageMapId = "viridian_gym";
export const DEFAULT_DIFFICULTY_ID: DifficultyId = "normal";

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  shortLabel: string;
  accentColor: string;
  waveCount: number;
  enemyHpMult: number;
  enemyAtkMult: number;
  goldMultiplier: number;
  maxSpinInflation: number;
  startGoldDelta: number;
  baseHpDelta: number;
  stardustMult: number;
  firstClearBonus: number;
  note: string;
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyDef>> = {
  easy: {
    id: "easy",
    name: "简单",
    shortLabel: "简",
    accentColor: "#22C55E",
    waveCount: 10,
    enemyHpMult: 0.7,
    enemyAtkMult: 0.76,
    goldMultiplier: 0.9,
    maxSpinInflation: 12,
    startGoldDelta: 6,
    baseHpDelta: 0,
    stardustMult: 0.8,
    firstClearBonus: 10,
    note: "10 波 · 开局 +6 币",
  },
  normal: {
    id: "normal",
    name: "普通",
    shortLabel: "普",
    accentColor: "#3B82F6",
    waveCount: 20,
    enemyHpMult: 1.0,
    enemyAtkMult: 1.0,
    goldMultiplier: 0.8,
    maxSpinInflation: 18,
    startGoldDelta: 0,
    baseHpDelta: 0,
    stardustMult: 1.0,
    firstClearBonus: 20,
    note: "20 波 · 进阶词缀",
  },
  hard: {
    id: "hard",
    name: "困难",
    shortLabel: "困",
    accentColor: "#EF4444",
    waveCount: 30,
    enemyHpMult: 1.25,
    enemyAtkMult: 1.18,
    goldMultiplier: 0.72,
    maxSpinInflation: 24,
    startGoldDelta: 8,
    baseHpDelta: 0,
    stardustMult: 1.25,
    firstClearBonus: 35,
    note: "30 波 · 开局 +8 币",
  },
};

export const DIFFICULTY_LIST: readonly DifficultyDef[] = [
  DIFFICULTIES.easy,
  DIFFICULTIES.normal,
  DIFFICULTIES.hard,
];

export interface StageMapDef {
  id: StageMapId;
  order: number;
  name: string;
  accentColor: string;
  bgAssetKey: string;
  requiresClearMapId: StageMapId | null;
  stardustMult: number;
  enemyHpMult: number;
  enemyAtkMult: number;
  symbolWeightBias?: Partial<Record<ElementType, number>>;
  envTag: string;
  envDescription: string;
  /** 本图基础（W1–10）专属敌怪：[快攻/基础, 重装/坦克, 远程/辅助, 关底 Boss] */
  roster: readonly [string, string, string, string];
  /** 三波段（W1–10 / W11–20 / W21–30）递进换代敌怪阵容 */
  tierRosters: readonly [
    readonly [string, string, string, string],
    readonly [string, string, string, string],
    readonly [string, string, string, string],
  ];
}

const MAP_BOSS_NAMES: Readonly<Record<StageMapId, string>> = {
  viridian_gym: "暗影超梦",
  cinnabar_volcano: "固拉多",
  seafoam_island: "盖欧卡",
  power_plant: "雷公",
  rocket_hq: "终极超梦",
  sky_pillar: "帕路奇亚",
};

export const STAGE_MAPS: Readonly<Record<StageMapId, StageMapDef>> = {
  viridian_gym: {
    id: "viridian_gym",
    order: 1,
    name: "常磐道场",
    accentColor: "#22A857",
    bgAssetKey: "bg_battlefield",
    requiresClearMapId: null,
    stardustMult: 1.0,
    enemyHpMult: 0.78,
    enemyAtkMult: 0.8,
    envTag: "新手首选",
    envDescription: "轻松起手攒星尘！W11/W21 换代拉达/卡比兽/超甲狂犀。",
    roster: ["rattata", "onix", "arbok", "boss_mewtwo"],
    tierRosters: [
      ["rattata", "onix", "arbok", "boss_mewtwo"],
      ["raticate", "snorlax", "crobat", "boss_mewtwo"],
      ["heracross", "rhyperior", "nidoking", "boss_mewtwo"],
    ],
  },
  cinnabar_volcano: {
    id: "cinnabar_volcano",
    order: 2,
    name: "红莲火山",
    accentColor: "#F97316",
    bgAssetKey: "bg_volcano",
    requiresClearMapId: "viridian_gym",
    stardustMult: 1.15,
    enemyHpMult: 1.0,
    enemyAtkMult: 0.98,
    symbolWeightBias: { fire: 3, water: 3 },
    envTag: "熔岩重装",
    envDescription: "熔岩蜗牛→火伊布→火焰鸡，关底固拉多；火水权重 +3，星尘 ×1.15。",
    roster: ["magcargo", "golem", "torkoal", "boss_groudon"],
    tierRosters: [
      ["magcargo", "golem", "torkoal", "boss_groudon"],
      ["flareon", "donphan", "typhlosion", "boss_groudon"],
      ["blaziken", "rhyperior", "typhlosion", "boss_groudon"],
    ],
  },
  seafoam_island: {
    id: "seafoam_island",
    order: 3,
    name: "双子冰岛",
    accentColor: "#06B6D4",
    bgAssetKey: "bg_ice_island",
    requiresClearMapId: "cinnabar_volcano",
    stardustMult: 1.3,
    enemyHpMult: 1.15,
    enemyAtkMult: 1.08,
    symbolWeightBias: { electric: 3, grass: 3 },
    envTag: "极寒刺杀",
    envDescription: "狃拉→巨牙鲨→象牙猪/刺龙王，关底盖欧卡；电草权重 +3，星尘 ×1.3。",
    roster: ["sneasel", "dewgong", "cloyster", "boss_kyogre"],
    tierRosters: [
      ["sneasel", "dewgong", "cloyster", "boss_kyogre"],
      ["sharpedo", "mamoswine", "milotic", "boss_kyogre"],
      ["sharpedo", "mamoswine", "kingdra", "boss_kyogre"],
    ],
  },
  power_plant: {
    id: "power_plant",
    order: 4,
    name: "无人发电厂·雷霆",
    accentColor: "#EAB308",
    bgAssetKey: "bg_power_plant",
    requiresClearMapId: "seafoam_island",
    stardustMult: 1.45,
    enemyHpMult: 1.28,
    enemyAtkMult: 1.16,
    symbolWeightBias: { electric: 3, psychic: 3 },
    envTag: "雷霆钢甲",
    envDescription: "雷电兽→雷伊布→巨金怪，关底雷公；电超权重 +3，星尘 ×1.45。",
    roster: ["manectric", "aggron", "porygon2", "boss_raikou"],
    tierRosters: [
      ["manectric", "aggron", "porygon2", "boss_raikou"],
      ["jolteon", "skarmory", "porygon2", "boss_raikou"],
      ["jolteon", "metagross", "manectric", "boss_raikou"],
    ],
  },
  rocket_hq: {
    id: "rocket_hq",
    order: 5,
    name: "火箭基地",
    accentColor: "#A855F7",
    bgAssetKey: "bg_rocket_base",
    requiresClearMapId: "power_plant",
    stardustMult: 1.6,
    enemyHpMult: 1.4,
    enemyAtkMult: 1.22,
    symbolWeightBias: { psychic: 4 },
    envTag: "暗影精英",
    envDescription: "耿鬼→阿勃梭鲁→巨金怪/快龙，终极超梦；超能权重 +4，星尘 ×1.6。",
    roster: ["gengar", "scizor", "tyranitar", "boss_mewtwo"],
    tierRosters: [
      ["gengar", "scizor", "tyranitar", "boss_mewtwo"],
      ["absol", "aggron", "crobat", "boss_mewtwo"],
      ["absol", "metagross", "dragonite", "boss_mewtwo"],
    ],
  },
  sky_pillar: {
    id: "sky_pillar",
    order: 6,
    name: "冠军殿堂·天空之柱",
    accentColor: "#10B981",
    bgAssetKey: "bg_sky_pillar",
    requiresClearMapId: "rocket_hq",
    stardustMult: 1.8,
    enemyHpMult: 1.55,
    enemyAtkMult: 1.3,
    symbolWeightBias: { fire: 2, electric: 2, psychic: 2 },
    envTag: "神话终章",
    envDescription: "沙漠蜻蜓→烈咬陆鲨→拉帝欧斯，终局帕路奇亚；星尘 ×1.8。",
    roster: ["flygon", "aggron", "latios", "boss_palkia"],
    tierRosters: [
      ["flygon", "aggron", "latios", "boss_palkia"],
      ["garchomp", "metagross", "kingdra", "boss_palkia"],
      ["garchomp", "dragonite", "latios", "boss_palkia"],
    ],
  },
};

export const STAGE_MAP_LIST: readonly StageMapDef[] = [
  STAGE_MAPS.viridian_gym,
  STAGE_MAPS.cinnabar_volcano,
  STAGE_MAPS.seafoam_island,
  STAGE_MAPS.power_plant,
  STAGE_MAPS.rocket_hq,
  STAGE_MAPS.sky_pillar,
];

export function getStageMapDef(id: StageMapId): StageMapDef {
  return STAGE_MAPS[id] ?? STAGE_MAPS[DEFAULT_STAGE_MAP_ID];
}

export function getDifficultyDef(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES[id] ?? DIFFICULTIES[DEFAULT_DIFFICULTY_ID];
}

function roundScale(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const AFFIX_ROTATION: readonly EnemyAffixId[] = [
  "iron_wall",
  "berserk",
  "regen",
  "unstoppable",
];

function pickWaveAffixes(waveNumber: number, mapOrder: number): readonly EnemyAffixId[] | undefined {
  if (waveNumber <= 10) return undefined;
  const idx = (waveNumber + mapOrder) % AFFIX_ROTATION.length;
  if (waveNumber <= 20) {
    return [AFFIX_ROTATION[idx]];
  }
  const idx2 = (idx + 1 + ((waveNumber + mapOrder) % 2)) % AFFIX_ROTATION.length;
  return idx === idx2 ? [AFFIX_ROTATION[idx]] : [AFFIX_ROTATION[idx], AFFIX_ROTATION[idx2]];
}

const MAP_WAVE_TITLES: Readonly<Record<StageMapId, readonly string[]>> = {
  viridian_gym: [
    "常磐草丛", "小拉达群袭", "尼比岩道", "紫蛇伏击", "审判 · 暗影幻影",
    "道馆混战", "火箭队精锐", "岩墙与毒雾", "冠军之路前夜", "终局 · 暗影超梦",
  ],
  cinnabar_volcano: [
    "红莲外坡", "熔岩蜗牛潮", "隆隆岩滚动", "煤炭龟烟幕", "审判 · 火山震动",
    "灰烬隘口", "双岩重压", "熔核爆炎", "地热暴走", "终局 · 固拉多",
  ],
  seafoam_island: [
    "双子冰滩", "狃拉突袭", "极寒海潮", "刺甲贝铁阵", "审判 · 冰海怒涛",
    "暴风雪幕", "碎冰刺杀", "极冻绝境", "海渊咆哮", "终局 · 盖欧卡",
  ],
  power_plant: [
    "铁门前哨", "雷电兽群", "波士重装", "多边电弧", "审判 · 雷云压境",
    "高压走廊", "钢羽空袭", "磁场紊乱", "过载核心", "终局 · 雷公",
  ],
  rocket_hq: [
    "暗影外廊", "耿鬼夜袭", "钢钳闪击", "班基拉斯防线", "审判 · 幻影降临",
    "黑曜走廊", "快龙空袭", "暗影伏击 · 超梦幻影", "核心实验区", "终局 · 终极超梦",
  ],
  sky_pillar: [
    "云海石阶", "沙漠龙息", "古龙残影", "星辰壁垒", "审判 · 苍穹裂隙",
    "天柱回廊", "裂咬狂飙", "双龙齐鸣", "星域之巅", "终局 · 帕路奇亚",
  ],
};

function computeWaveScales(waveNumber: number): { hp: number; atk: number; gold: number } {
  if (waveNumber <= 10) {
    const t = (waveNumber - 1) / 9;
    return {
      hp: 0.9 + t * 1.3,
      atk: 0.9 + t * 0.85,
      gold: 10 + Math.round(t * 18),
    };
  }
  if (waveNumber <= 20) {
    const t = (waveNumber - 11) / 9;
    return {
      hp: Number(((1.85 + t * 1.75) * 1.1).toFixed(2)),
      atk: 1.35 + t * 0.72,
      gold: 24 + Math.round(t * 10),
    };
  }
  const t = (waveNumber - 21) / 9;
  return {
    hp: Number(((4.5 + t * 3.8) * 1.16).toFixed(2)),
    atk: 2.4 + t * 1.05,
    gold: 32 + Math.round(t * 10),
  };
}

/**
 * 纯函数：按目标地图与难度生成 10 / 20 / 30 波独立关卡配置。
 * - 每张地图使用自己专属的 4 种敌怪阵容（零无脑复用）
 * - 第 5 / 15 / 25 波为审判波（含低配 Boss 幻影）
 * - 第 10 / 20 / 30 波为关底 Boss 波（bossPhaseTier = 1 / 2 / 3）
 * - 第 11–20 波挂载 1 个变异词缀；第 21–30 波挂载 2 个复合词缀 + 快龙高难精英
 */
export function buildStageWaves(
  mapId: StageMapId,
  difficultyId: DifficultyId,
): WaveConfig[] {
  const map = getStageMapDef(mapId);
  const diff = getDifficultyDef(difficultyId);
  const easyLaterMapFactor = difficultyId === "easy" && map.order >= 2 ? 0.88 : 1.0;
  const hpMult = map.enemyHpMult * diff.enemyHpMult * easyLaterMapFactor;
  const atkMult = map.enemyAtkMult * diff.enemyAtkMult * easyLaterMapFactor;
  const titles = MAP_WAVE_TITLES[map.id];
  const waves: WaveConfig[] = [];

  for (let w = 1; w <= diff.waveCount; w += 1) {
    const scales = computeWaveScales(w);
    const tier = Math.ceil(w / 10) as 1 | 2 | 3;
    const [swarmId, tankId, rangedId, bossId] = map.tierRosters[tier - 1];
    const isJudgment = w === 5 || w === 15 || w === 25;
    const isFinalTierBoss = w === 10 || w === 20 || w === 30;
    const isRocketMidBoss = map.id === "rocket_hq" && (w === 8 || w === 18 || w === 28);
    const isBossWave = isJudgment || isFinalTierBoss || isRocketMidBoss;
    const affixes = pickWaveAffixes(w, map.order);
    const speedFactor = map.id === "seafoam_island" ? 0.88 : 1.0;

    let title = titles[(w - 1) % 10];
    if (w > 10) {
      const prefix = tier === 2 ? "进阶" : "终极";
      if (isFinalTierBoss) title = `${prefix}终局 · ${MAP_BOSS_NAMES[map.id]}`;
      else if (isJudgment) title = `${prefix}审判 · 幻影暴走`;
      else title = `${prefix} · ${title}`;
    }

    const baseSwarmCount = w <= 2 ? 4 + w : Math.min(18, 6 + Math.floor(w * 0.52));
    const tankCount = w < 3 ? 0 : Math.min(7, 1 + Math.floor((w - 2) / 4));
    const rangedCount = w < 4 ? 0 : Math.min(7, 1 + Math.floor((w - 3) / 4));
    const interval = (base: number): number => Math.max(0.5, Number((base * speedFactor).toFixed(2)));

    const groups: WaveSpawnGroup[] = [
      {
        enemyId: swarmId,
        count: baseSwarmCount,
        delaySec: 0.9,
        intervalSec: interval(Math.max(0.68, 1.55 - w * 0.032)),
        hpScale: 1.0,
        atkScale: 1.0,
      },
    ];

    if (tankCount > 0) {
      groups.push({
        enemyId: tankId,
        count: map.id === "cinnabar_volcano" ? tankCount + 1 : tankCount,
        delaySec: 2.4,
        intervalSec: interval(Math.max(1.25, 2.2 - w * 0.03)),
        hpScale: 1.0,
        atkScale: 1.0,
      });
    }

    if (rangedCount > 0) {
      groups.push({
        enemyId: rangedId,
        count: rangedCount,
        delaySec: 3.6,
        intervalSec: interval(Math.max(1.3, 2.3 - w * 0.03)),
        hpScale: 1.0,
        atkScale: 1.0,
      });
    }

    // 火箭基地第 7+ 波及全图第 21+ 波混入快龙高难精英
    if ((map.id === "rocket_hq" && w >= 7) || (w >= 21 && w % 2 === 1)) {
      groups.push({
        enemyId: "dragonite",
        count: w >= 25 ? 2 : 1,
        delaySec: 4.5,
        intervalSec: interval(2.6),
        hpScale: 1.05,
        atkScale: 1.05,
      });
    }

    // 审判波 / 火箭基地中段伏击 / 关底 Boss
    if (isJudgment) {
      groups.push({
        enemyId: bossId,
        count: 1,
        delaySec: 5.5,
        intervalSec: 1.0,
        hpScale: tier === 1 ? (difficultyId === "easy" ? 0.42 : 0.56) : tier === 2 ? 0.78 : 0.95,
        atkScale: tier === 1 ? 0.8 : 0.95,
      });
    } else if (isRocketMidBoss) {
      groups.push({
        enemyId: "boss_mewtwo",
        count: 1,
        delaySec: 5.0,
        intervalSec: 1.0,
        hpScale: tier === 1 ? 0.9 : 1.05,
        atkScale: 1.0,
      });
    } else if (isFinalTierBoss) {
      groups.push({
        enemyId: bossId,
        count: 1,
        delaySec: 3.8,
        intervalSec: 1.0,
        hpScale: tier === 1 ? (difficultyId === "easy" ? 0.95 : 1.15) : tier === 2 ? 1.25 : 1.35,
        atkScale: tier === 1 ? 0.95 : 1.0,
      });
    }

    const scaledGroups = groups.map((g) => ({
      ...g,
      hpScale: roundScale((g.hpScale ?? 1) * scales.hp * hpMult),
      atkScale: roundScale((g.atkScale ?? 1) * scales.atk * atkMult),
    }));

    waves.push({
      waveNumber: w,
      title,
      isBossWave,
      clearGoldBonus: scales.gold,
      groups: scaledGroups,
      affixes,
      bossPhaseTier: isFinalTierBoss ? tier : isJudgment ? Math.min(2, tier) as 1 | 2 : undefined,
    });
  }

  return waves;
}

/**
 * 纯函数：生成终局无尽爬塔模式的单个波次配置（波次 > diff.waveCount）。
 * - 每 5 波生成 3 阶段关底 Boss；每 2 波混入 2 只快龙精英；
 * - 固定挂载 2 个轮换复合变异词缀，确保后期高难度张力。
 */
export function buildEndlessWave(
  mapId: StageMapId,
  difficultyId: DifficultyId,
  waveNumber: number,
): WaveConfig {
  const map = getStageMapDef(mapId);
  const diff = getDifficultyDef(difficultyId);
  const safeWave = Math.max(diff.waveCount + 1, Math.floor(waveNumber));
  const extra = Math.max(1, safeWave - diff.waveCount);
  const baseEnd = computeWaveScales(diff.waveCount);

  const hp = baseEnd.hp * (1 + extra * 0.22 + extra * extra * 0.012);
  const atk = baseEnd.atk * (1 + extra * 0.12);
  const gold = baseEnd.gold + Math.min(40, extra * 3);

  const easyLaterMapFactor = difficultyId === "easy" && map.order >= 2 ? 0.88 : 1.0;
  const hpMult = map.enemyHpMult * diff.enemyHpMult * easyLaterMapFactor;
  const atkMult = map.enemyAtkMult * diff.enemyAtkMult * easyLaterMapFactor;

  const [swarmId, tankId, rangedId, bossId] = map.tierRosters[2];
  const titles = MAP_WAVE_TITLES[map.id];
  const isBossWave = safeWave % 5 === 0;
  const bossName = MAP_BOSS_NAMES[map.id];
  const title = isBossWave
    ? `无尽终局 · ${bossName}`
    : `${titles[(safeWave - 1) % 10]}（无尽+${extra}）`;

  const idx1 = (safeWave + map.order) % AFFIX_ROTATION.length;
  const idx2 = (idx1 + 1 + ((safeWave + map.order) % 2)) % AFFIX_ROTATION.length;
  const affixes: EnemyAffixId[] =
    idx1 === idx2 ? [AFFIX_ROTATION[idx1]] : [AFFIX_ROTATION[idx1], AFFIX_ROTATION[idx2]];

  const speedFactor = map.id === "seafoam_island" ? 0.88 : 1.0;
  const interval = (base: number): number => Math.max(0.45, Number((base * speedFactor).toFixed(2)));

  const groups: WaveSpawnGroup[] = [
    {
      enemyId: swarmId,
      count: Math.min(22, 14 + Math.floor(extra * 0.6)),
      delaySec: 0.7,
      intervalSec: interval(0.58),
      hpScale: 1.0,
      atkScale: 1.0,
    },
    {
      enemyId: tankId,
      count: Math.min(10, 5 + Math.floor(extra * 0.35)),
      delaySec: 2.0,
      intervalSec: interval(1.15),
      hpScale: 1.0,
      atkScale: 1.0,
    },
    {
      enemyId: rangedId,
      count: Math.min(10, 5 + Math.floor(extra * 0.35)),
      delaySec: 3.1,
      intervalSec: interval(1.2),
      hpScale: 1.0,
      atkScale: 1.0,
    },
  ];

  if (safeWave % 2 === 0) {
    groups.push({
      enemyId: "dragonite",
      count: 2,
      delaySec: 4.0,
      intervalSec: interval(2.2),
      hpScale: 1.05,
      atkScale: 1.05,
    });
  }

  if (isBossWave) {
    groups.push({
      enemyId: bossId,
      count: 1,
      delaySec: 3.5,
      intervalSec: 1.0,
      hpScale: safeWave % 10 === 0 ? 1.45 : 1.25,
      atkScale: 1.05,
    });
  }

  const scaledGroups = groups.map((g) => ({
    ...g,
    hpScale: roundScale((g.hpScale ?? 1) * hp * hpMult),
    atkScale: roundScale((g.atkScale ?? 1) * atk * atkMult),
  }));

  return {
    waveNumber: safeWave,
    title,
    isBossWave,
    clearGoldBonus: Math.round(gold),
    groups: scaledGroups,
    affixes,
    bossPhaseTier: isBossWave ? 3 : undefined,
  };
}
