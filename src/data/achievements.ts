/**
 * SpinLegion 局外成就里程碑配置表（P18，纯 TS 数据模块）。
 *
 * 所有成就均基于 `MetaSaveData` 确定性判定，达成后一次性发放星尘奖励，
 * 并在 `save.claimedAchievements` 中标记避免重复领取。
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports.
 */

export type AchievementId =
  | "first_victory"
  | "pokedex_15"
  | "pokedex_30"
  | "pokedex_45"
  | "hard_clear"
  | "all_maps_clear"
  | "endless_5"
  | "endless_15";

export interface AchievementDef {
  id: AchievementId;
  name: string;
  description: string;
  stardustReward: number;
}

export const ACHIEVEMENT_LIST: readonly AchievementDef[] = [
  {
    id: "first_victory",
    name: "首战告捷",
    description: "首次通关任意地图与难度。",
    stardustReward: 20,
  },
  {
    id: "pokedex_15",
    name: "图鉴新星",
    description: "图鉴点亮至少 15 个宝可梦形态。",
    stardustReward: 25,
  },
  {
    id: "pokedex_30",
    name: "宝可梦博士",
    description: "图鉴点亮至少 30 个宝可梦形态。",
    stardustReward: 40,
  },
  {
    id: "pokedex_45",
    name: "传说收藏家",
    description: "图鉴点亮至少 45 个宝可梦形态。",
    stardustReward: 60,
  },
  {
    id: "hard_clear",
    name: "冠军试炼",
    description: "通关任意地图困难模式。",
    stardustReward: 50,
  },
  {
    id: "all_maps_clear",
    name: "关都制霸",
    description: "6 张地图全部至少通关 1 次。",
    stardustReward: 70,
  },
  {
    id: "endless_5",
    name: "无尽初探",
    description: "单局额外推进至少 5 个无尽波。",
    stardustReward: 35,
  },
  {
    id: "endless_15",
    name: "深渊主宰",
    description: "单局额外推进至少 15 个无尽波。",
    stardustReward: 60,
  },
];

export const ACHIEVEMENTS: Readonly<Record<AchievementId, AchievementDef>> = ACHIEVEMENT_LIST.reduce<
  Record<AchievementId, AchievementDef>
>((acc, def) => {
  acc[def.id] = def;
  return acc;
}, {} as Record<AchievementId, AchievementDef>);
