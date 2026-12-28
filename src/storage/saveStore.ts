/**
 * Pokespin 局外存档持久化（localStorage 键 `pokespin_save_v1`，自动迁移旧键 `spinlegion_save_v1`）。
 *
 * 容错铁律：
 * - 在 Node / 无痕模式 / 隐私拦截（访问或读写 localStorage 抛异常）下永不抛异常；
 * - JSON 损坏、字段缺失、类型错误、越界数值、未知节点、非法开局角色
 *   一律安全降级 / 校验合并到默认存档。
 */

import { ACHIEVEMENTS } from "../data/achievements";
import { META_NODES } from "../data/metaTree";
import { DIFFICULTIES, STAGE_MAPS } from "../data/stages";
import type { DifficultyId, StageMapId } from "../data/stages";
import type { MetaSaveData, PokedexEntry } from "../engine/metaProgression";
import { ALL_SLOT_ELEMENTS } from "../data/typeChart";
import type { ElementType } from "../core/types";
import {
  createDefaultMetaSave,
  DEFAULT_STARTER_ID,
  getUnlockedStarterIds,
  isDifficultyUnlocked,
  isMapUnlocked,
  computeMetaModifiers,
} from "../engine/metaProgression";

export const META_SAVE_STORAGE_KEY = "pokespin_save_v1";
export const LEGACY_META_SAVE_STORAGE_KEY = "spinlegion_save_v1";

// ==================== 存储访问（全容错） ====================

function getStorage(): Storage | null {
  try {
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    if (
      !candidate ||
      typeof candidate.getItem !== "function" ||
      typeof candidate.setItem !== "function" ||
      typeof candidate.removeItem !== "function"
    ) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

// ==================== 校验合并 ====================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

function sanitizeNodeRanks(raw: unknown): Record<string, number> {
  const safe: Record<string, number> = {};
  if (!isRecord(raw)) {
    return safe;
  }
  for (const nodeId of Object.keys(raw)) {
    const node = META_NODES[nodeId];
    if (!node) {
      continue;
    }
    const rawRank = raw[nodeId];
    if (typeof rawRank !== "number" || !Number.isFinite(rawRank)) {
      continue;
    }
    const rank = Math.max(0, Math.min(node.maxRank, Math.floor(rawRank)));
    if (rank > 0) {
      safe[nodeId] = rank;
    }
  }
  return safe;
}

function sanitizePokedex(raw: unknown): Record<string, PokedexEntry> {
  const safe: Record<string, PokedexEntry> = {};
  if (!isRecord(raw)) {
    return safe;
  }
  for (const key of Object.keys(raw)) {
    if (key.length === 0) {
      continue;
    }
    const entry = raw[key];
    if (!isRecord(entry)) {
      continue;
    }
    const seenCount = toNonNegativeInt(entry.seenCount, 0);
    if (seenCount <= 0) {
      continue;
    }
    const cleanEntry: PokedexEntry = {
      seenCount,
      maxAbsorbLv: Math.max(1, toNonNegativeInt(entry.maxAbsorbLv, 1)),
    };
    if (
      typeof entry.firstUnlockedAtWave === "number" &&
      Number.isFinite(entry.firstUnlockedAtWave) &&
      entry.firstUnlockedAtWave >= 0
    ) {
      cleanEntry.firstUnlockedAtWave = Math.floor(entry.firstUnlockedAtWave);
    }
    safe[key] = cleanEntry;
  }
  return safe;
}

/**
 * 将任意 unknown 数据校验合并为合法 MetaSaveData。
 * 非对象或版本不符（version !== 1）返回 null。
 */
function sanitizeSave(raw: unknown): MetaSaveData | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (raw.version !== 1) {
    return null;
  }
  const defaults = createDefaultMetaSave();
  const nodeRanks = sanitizeNodeRanks(raw.nodeRanks);
  const pokedex = sanitizePokedex(raw.pokedex);

  const draft: MetaSaveData = {
    version: 1,
    stardust: toNonNegativeInt(raw.stardust, defaults.stardust),
    totalRuns: toNonNegativeInt(raw.totalRuns, defaults.totalRuns),
    bestWave: toNonNegativeInt(raw.bestWave, defaults.bestWave),
    victories: toNonNegativeInt(raw.victories, defaults.victories),
    nodeRanks,
    pokedex,
    selectedStarterId: DEFAULT_STARTER_ID,
  };

  const requestedStarter = typeof raw.selectedStarterId === "string" ? raw.selectedStarterId : DEFAULT_STARTER_ID;
  const unlockedStarters = getUnlockedStarterIds(draft);
  draft.selectedStarterId = unlockedStarters.includes(requestedStarter) ? requestedStarter : DEFAULT_STARTER_ID;

  if (isRecord(raw.clearedStages)) {
    const safeCleared: Record<string, boolean> = {};
    for (const key of Object.keys(raw.clearedStages)) {
      if (raw.clearedStages[key] !== true) continue;
      const parts = key.split(":");
      if (parts.length !== 2) continue;
      const [mId, dId] = parts;
      if (mId in STAGE_MAPS && dId in DIFFICULTIES) {
        safeCleared[key] = true;
      }
    }
    if (Object.keys(safeCleared).length > 0) {
      draft.clearedStages = safeCleared;
    }
  }

  if (typeof raw.selectedMapId === "string" && raw.selectedMapId in STAGE_MAPS) {
    const candidateMap = raw.selectedMapId as StageMapId;
    if (isMapUnlocked(draft, candidateMap)) {
      draft.selectedMapId = candidateMap;
    }
  }
  if (typeof raw.selectedDifficulty === "string" && raw.selectedDifficulty in DIFFICULTIES) {
    const candidateDiff = raw.selectedDifficulty as DifficultyId;
    const activeMap = draft.selectedMapId ?? "viridian_gym";
    if (isDifficultyUnlocked(draft, activeMap, candidateDiff)) {
      draft.selectedDifficulty = candidateDiff;
    }
  }
  if (isRecord(raw.claimedAchievements)) {
    const safeAch: Record<string, boolean> = {};
    for (const key of Object.keys(raw.claimedAchievements)) {
      if (raw.claimedAchievements[key] === true && key in ACHIEVEMENTS) {
        safeAch[key] = true;
      }
    }
    if (Object.keys(safeAch).length > 0) {
      draft.claimedAchievements = safeAch;
    }
  }
  if (typeof raw.bestEndlessExtra === "number" && Number.isFinite(raw.bestEndlessExtra)) {
    const extra = Math.max(0, Math.floor(raw.bestEndlessExtra));
    if (extra > 0) {
      draft.bestEndlessExtra = extra;
    }
  }
  if (typeof raw.bestEndlessWave === "number" && Number.isFinite(raw.bestEndlessWave)) {
    const wave = Math.max(0, Math.floor(raw.bestEndlessWave));
    if (wave > 0) {
      draft.bestEndlessWave = wave;
    }
  }
  if (Array.isArray(raw.selectedSlotElements)) {
    const unlockedSet = new Set<ElementType>(computeMetaModifiers(draft).unlockedElements);
    const validSet = new Set<string>(ALL_SLOT_ELEMENTS);
    const cleanElems: ElementType[] = [];
    for (const item of raw.selectedSlotElements) {
      if (
        typeof item === "string" &&
        validSet.has(item) &&
        unlockedSet.has(item as ElementType) &&
        !cleanElems.includes(item as ElementType)
      ) {
        cleanElems.push(item as ElementType);
      }
      if (cleanElems.length >= 3) break;
    }
    if (cleanElems.length > 0) {
      draft.selectedSlotElements = cleanElems;
    }
  }
  return draft;
}

// ==================== 公开 API ====================

/**
 * 读取存档。任何失败（无 localStorage / 读取抛异常 / JSON 损坏 / 版本不符）
 * 均安全降级为默认存档。
 */
export function loadMetaSave(): MetaSaveData {
  const storage = getStorage();
  if (!storage) {
    return createDefaultMetaSave();
  }
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(META_SAVE_STORAGE_KEY);
  } catch {
    return createDefaultMetaSave();
  }
  if (typeof rawText === "string" && rawText.length > 0) {
    try {
      const parsed: unknown = JSON.parse(rawText);
      return sanitizeSave(parsed) ?? createDefaultMetaSave();
    } catch {
      return createDefaultMetaSave();
    }
  }
  // 自动从旧键 spinlegion_save_v1 无缝迁移玩家进度
  try {
    const legacyText = storage.getItem(LEGACY_META_SAVE_STORAGE_KEY);
    if (typeof legacyText === "string" && legacyText.length > 0) {
      const parsed: unknown = JSON.parse(legacyText);
      const migrated = sanitizeSave(parsed);
      if (migrated) {
        try {
          storage.setItem(META_SAVE_STORAGE_KEY, JSON.stringify(migrated));
        } catch {
          // 隐私拦截 / 配额满时仍返回内存中的迁移结果
        }
        return migrated;
      }
    }
  } catch {
    return createDefaultMetaSave();
  }
  return createDefaultMetaSave();
}

/**
 * 写入存档（写入前会校验合并为合法结构）。
 * @returns 是否写入成功；无 localStorage 或写入抛异常（配额满 / 隐私模式）返回 false。
 */
export function persistMetaSave(save: MetaSaveData): boolean {
  const storage = getStorage();
  if (!storage) {
    return false;
  }
  try {
    const sanitized = sanitizeSave(save) ?? createDefaultMetaSave();
    storage.setItem(META_SAVE_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

/** 重置存档：清除本地存储（含旧版兼容键）并返回全新默认存档。 */
export function resetMetaSave(): MetaSaveData {
  const fresh = createDefaultMetaSave();
  const storage = getStorage();
  if (storage) {
    for (const key of [META_SAVE_STORAGE_KEY, LEGACY_META_SAVE_STORAGE_KEY]) {
      try {
        storage.removeItem(key);
      } catch {
        try {
          storage.setItem(key, JSON.stringify(fresh));
        } catch {
          // 隐私拦截 / 配额满：不抛异常，仅返回内存中的默认存档。
        }
      }
    }
  }
  return fresh;
}

/** 导出存档为格式化 JSON 字符串（校验合并后导出，保证可被 import 还原）。 */
export function exportMetaSaveJson(save: MetaSaveData): string {
  const sanitized = sanitizeSave(save) ?? createDefaultMetaSave();
  return JSON.stringify(sanitized, null, 2);
}

/**
 * 导入 JSON 存档。
 * @returns 合法则返回校验合并后的 MetaSaveData，否则返回 null（不接触 localStorage）。
 */
export function importMetaSaveJson(raw: string): MetaSaveData | null {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}
