/**
 * Pokespin 局外存档持久化（localStorage 键 `pokespin_save_v1`，自动迁移旧键 `spinlegion_save_v1`）。
 *
 * 容错铁律：
 * - 在 Node / 无痕模式 / 隐私拦截（访问或读写 localStorage 抛异常）下永不抛异常；
 * - JSON 损坏、字段缺失、类型错误、越界数值、未知节点、非法开局角色
 *   一律安全降级 / 校验合并到默认存档。
 */

import { ACHIEVEMENTS, ACHIEVEMENT_LIST } from "../data/achievements";
import { META_NODES, META_NODE_LIST, UNLOCKABLE_STARTERS } from "../data/metaTree";
import { POKEMON_LIST } from "../data/pokemon";
import { DIFFICULTIES, DIFFICULTY_LIST, STAGE_MAPS, STAGE_MAP_LIST } from "../data/stages";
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

// ==================== 压缩短码（PS1: 二进制 + Varint + Base64URL + CRC16） ====================

export const SAVE_CODE_PREFIX = "PS1:";

const SAVE_CODE_FORMAT_VERSION = 1;
const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BASE64URL_DECODE_MAP: Readonly<Record<string, number>> = (() => {
  const map: Record<string, number> = {};
  for (let i = 0; i < BASE64URL_ALPHABET.length; i += 1) {
    map[BASE64URL_ALPHABET[i]] = i;
  }
  return map;
})();

const STARTER_IDS: readonly string[] = (() => {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const candidate of [DEFAULT_STARTER_ID, ...UNLOCKABLE_STARTERS.map((s) => s.speciesId)]) {
    if (!seen.has(candidate)) {
      seen.add(candidate);
      ids.push(candidate);
    }
  }
  return ids;
})();

const KNOWN_POKEDEX_KEYS: readonly string[] = (() => {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const sp of POKEMON_LIST) {
    for (const form of sp.forms) {
      if (!seen.has(form.assetKey)) {
        seen.add(form.assetKey);
        keys.push(form.assetKey);
      }
    }
  }
  return keys;
})();

const KNOWN_POKEDEX_INDEX: ReadonlyMap<string, number> = new Map(
  KNOWN_POKEDEX_KEYS.map((k, i) => [k, i]),
);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function writeVarint(out: number[], value: number): void {
  let n = Math.max(0, Math.floor(value)) >>> 0;
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n);
}

function readVarint(bytes: Uint8Array, state: { pos: number }): number | null {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < 5; i += 1) {
    if (state.pos >= bytes.length) {
      return null;
    }
    const byte = bytes[state.pos++];
    if (i === 4 && (byte & 0xf0) !== 0) {
      return null;
    }
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return result >>> 0;
    }
    shift += 7;
  }
  return null;
}

function writeUtf8(out: number[], text: string): void {
  const encoded = textEncoder.encode(text);
  writeVarint(out, encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out.push(encoded[i]);
  }
}

function readUtf8(bytes: Uint8Array, state: { pos: number }): string | null {
  const len = readVarint(bytes, state);
  if (len === null || state.pos + len > bytes.length) {
    return null;
  }
  try {
    const slice = bytes.subarray(state.pos, state.pos + len);
    state.pos += len;
    return textDecoder.decode(slice);
  } catch {
    return null;
  }
}

function crc16Ccitt(bytes: Uint8Array, length: number): number {
  let crc = 0xffff;
  for (let i = 0; i < length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc & 0xffff;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64URL_ALPHABET[b0 >> 2];
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (hasB1) {
      out += BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)];
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[b2 & 0x3f];
    }
  }
  return out;
}

function decodeBase64Url(str: string): Uint8Array | null {
  if (str.length === 0 || str.length % 4 === 1) {
    return null;
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i += 4) {
    const c0 = BASE64URL_DECODE_MAP[str[i]];
    const c1 = BASE64URL_DECODE_MAP[str[i + 1]];
    if (c0 === undefined || c1 === undefined) {
      return null;
    }
    out.push(((c0 << 2) | (c1 >> 4)) & 0xff);

    if (i + 2 < str.length) {
      const c2 = BASE64URL_DECODE_MAP[str[i + 2]];
      if (c2 === undefined) {
        return null;
      }
      out.push((((c1 & 0x0f) << 4) | (c2 >> 2)) & 0xff);

      if (i + 3 < str.length) {
        const c3 = BASE64URL_DECODE_MAP[str[i + 3]];
        if (c3 === undefined) {
          return null;
        }
        out.push((((c2 & 0x03) << 6) | c3) & 0xff);
      }
    }
  }
  return new Uint8Array(out);
}

/**
 * 导出存档为带 CRC16 校验的 `PS1:` 压缩短码。
 * 体积通常比格式化 JSON 缩减 80%–90%+，便于微信 / 备忘录 / 剪贴板跨设备传递。
 */
export function exportMetaSaveCode(save: MetaSaveData): string {
  const s = sanitizeSave(save) ?? createDefaultMetaSave();
  const out: number[] = [];

  out.push(SAVE_CODE_FORMAT_VERSION);
  writeVarint(out, s.stardust);
  writeVarint(out, s.totalRuns);
  writeVarint(out, s.bestWave);
  writeVarint(out, s.victories);
  writeVarint(out, s.bestEndlessExtra ?? 0);
  writeVarint(out, s.bestEndlessWave ?? 0);

  const starterIdx = STARTER_IDS.indexOf(s.selectedStarterId);
  if (starterIdx >= 0 && starterIdx < 0xff) {
    out.push(starterIdx);
  } else {
    out.push(0xff);
    writeUtf8(out, s.selectedStarterId);
  }

  const mapIdx = s.selectedMapId ? STAGE_MAP_LIST.findIndex((m) => m.id === s.selectedMapId) + 1 : 0;
  const diffIdx = s.selectedDifficulty
    ? DIFFICULTY_LIST.findIndex((d) => d.id === s.selectedDifficulty) + 1
    : 0;
  out.push(((mapIdx & 0x0f) << 4) | (diffIdx & 0x0f));

  let clearedMask = 0;
  if (s.clearedStages) {
    for (let mIdx = 0; mIdx < STAGE_MAP_LIST.length; mIdx += 1) {
      for (let dIdx = 0; dIdx < DIFFICULTY_LIST.length; dIdx += 1) {
        const key = `${STAGE_MAP_LIST[mIdx].id}:${DIFFICULTY_LIST[dIdx].id}`;
        if (s.clearedStages[key] === true) {
          clearedMask |= 1 << (mIdx * DIFFICULTY_LIST.length + dIdx);
        }
      }
    }
  }
  writeVarint(out, clearedMask >>> 0);

  let achMask = 0;
  if (s.claimedAchievements) {
    for (let aIdx = 0; aIdx < ACHIEVEMENT_LIST.length; aIdx += 1) {
      if (s.claimedAchievements[ACHIEVEMENT_LIST[aIdx].id] === true) {
        achMask |= 1 << aIdx;
      }
    }
  }
  writeVarint(out, achMask >>> 0);

  const elems = (s.selectedSlotElements ?? []).slice(0, 3);
  writeVarint(out, elems.length);
  for (const elem of elems) {
    const idx = ALL_SLOT_ELEMENTS.indexOf(elem);
    writeVarint(out, idx >= 0 ? idx : 0);
  }

  const nodePairs: Array<[number, number]> = [];
  for (let i = 0; i < META_NODE_LIST.length; i += 1) {
    const rank = s.nodeRanks[META_NODE_LIST[i].id];
    if (typeof rank === "number" && rank > 0) {
      nodePairs.push([i, rank]);
    }
  }
  writeVarint(out, nodePairs.length);
  for (const [idx, rank] of nodePairs) {
    writeVarint(out, idx);
    writeVarint(out, rank);
  }

  const knownEntries: Array<[number, PokedexEntry]> = [];
  const unknownEntries: Array<[string, PokedexEntry]> = [];
  for (const key of Object.keys(s.pokedex)) {
    const entry = s.pokedex[key];
    const idx = KNOWN_POKEDEX_INDEX.get(key);
    if (idx !== undefined) {
      knownEntries.push([idx, entry]);
    } else {
      unknownEntries.push([key, entry]);
    }
  }
  writeVarint(out, knownEntries.length);
  for (const [idx, entry] of knownEntries) {
    writeVarint(out, idx);
    writeVarint(out, entry.seenCount);
    writeVarint(out, entry.maxAbsorbLv);
    writeVarint(out, entry.firstUnlockedAtWave === undefined ? 0 : entry.firstUnlockedAtWave + 1);
  }
  writeVarint(out, unknownEntries.length);
  for (const [key, entry] of unknownEntries) {
    writeUtf8(out, key);
    writeVarint(out, entry.seenCount);
    writeVarint(out, entry.maxAbsorbLv);
    writeVarint(out, entry.firstUnlockedAtWave === undefined ? 0 : entry.firstUnlockedAtWave + 1);
  }

  const payload = new Uint8Array(out);
  const crc = crc16Ccitt(payload, payload.length);
  const full = new Uint8Array(payload.length + 2);
  full.set(payload, 0);
  full[payload.length] = (crc >> 8) & 0xff;
  full[payload.length + 1] = crc & 0xff;

  return SAVE_CODE_PREFIX + encodeBase64Url(full);
}

/**
 * 导入 `PS1:` 压缩短码（兼容旧版 JSON 存档，自动忽略短码中的换行与空白）。
 * @returns 合法则返回校验合并后的 MetaSaveData，否则返回 null（不接触 localStorage）。
 */
export function importMetaSaveCode(raw: string): MetaSaveData | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.slice(0, SAVE_CODE_PREFIX.length).toUpperCase() !== SAVE_CODE_PREFIX) {
    return importMetaSaveJson(trimmed);
  }

  const body = trimmed.slice(SAVE_CODE_PREFIX.length).replace(/\s+/g, "");
  const bytes = decodeBase64Url(body);
  if (!bytes || bytes.length < 3) {
    return null;
  }

  const payloadLen = bytes.length - 2;
  const expectedCrc = ((bytes[payloadLen] << 8) | bytes[payloadLen + 1]) & 0xffff;
  if (crc16Ccitt(bytes, payloadLen) !== expectedCrc) {
    return null;
  }

  const state = { pos: 0 };
  const readByte = (): number | null => {
    if (state.pos >= payloadLen) {
      return null;
    }
    return bytes[state.pos++];
  };

  const version = readByte();
  if (version !== SAVE_CODE_FORMAT_VERSION) {
    return null;
  }

  const stardust = readVarint(bytes, state);
  const totalRuns = readVarint(bytes, state);
  const bestWave = readVarint(bytes, state);
  const victories = readVarint(bytes, state);
  const bestEndlessExtra = readVarint(bytes, state);
  const bestEndlessWave = readVarint(bytes, state);
  if (
    stardust === null ||
    totalRuns === null ||
    bestWave === null ||
    victories === null ||
    bestEndlessExtra === null ||
    bestEndlessWave === null
  ) {
    return null;
  }

  const starterByte = readByte();
  if (starterByte === null) {
    return null;
  }
  let selectedStarterId: string;
  if (starterByte === 0xff) {
    const decoded = readUtf8(bytes, state);
    if (decoded === null) {
      return null;
    }
    selectedStarterId = decoded;
  } else if (starterByte < STARTER_IDS.length) {
    selectedStarterId = STARTER_IDS[starterByte];
  } else {
    return null;
  }

  const mapDiffByte = readByte();
  if (mapDiffByte === null) {
    return null;
  }
  const mapIdx = (mapDiffByte >> 4) & 0x0f;
  const diffIdx = mapDiffByte & 0x0f;
  if (mapIdx > STAGE_MAP_LIST.length || diffIdx > DIFFICULTY_LIST.length) {
    return null;
  }
  const selectedMapId = mapIdx > 0 ? STAGE_MAP_LIST[mapIdx - 1].id : undefined;
  const selectedDifficulty = diffIdx > 0 ? DIFFICULTY_LIST[diffIdx - 1].id : undefined;

  const clearedMask = readVarint(bytes, state);
  const achMask = readVarint(bytes, state);
  if (clearedMask === null || achMask === null) {
    return null;
  }

  const clearedStages: Record<string, boolean> = {};
  for (let mIdx = 0; mIdx < STAGE_MAP_LIST.length; mIdx += 1) {
    for (let dIdx = 0; dIdx < DIFFICULTY_LIST.length; dIdx += 1) {
      const bit = mIdx * DIFFICULTY_LIST.length + dIdx;
      if ((clearedMask & (1 << bit)) !== 0) {
        clearedStages[`${STAGE_MAP_LIST[mIdx].id}:${DIFFICULTY_LIST[dIdx].id}`] = true;
      }
    }
  }

  const claimedAchievements: Record<string, boolean> = {};
  for (let aIdx = 0; aIdx < ACHIEVEMENT_LIST.length; aIdx += 1) {
    if ((achMask & (1 << aIdx)) !== 0) {
      claimedAchievements[ACHIEVEMENT_LIST[aIdx].id] = true;
    }
  }

  const elemCount = readVarint(bytes, state);
  if (elemCount === null || elemCount > 3) {
    return null;
  }
  const selectedSlotElements: ElementType[] = [];
  for (let i = 0; i < elemCount; i += 1) {
    const idx = readVarint(bytes, state);
    if (idx === null || idx >= ALL_SLOT_ELEMENTS.length) {
      return null;
    }
    selectedSlotElements.push(ALL_SLOT_ELEMENTS[idx]);
  }

  const nodeCount = readVarint(bytes, state);
  if (nodeCount === null || nodeCount > META_NODE_LIST.length) {
    return null;
  }
  const nodeRanks: Record<string, number> = {};
  for (let i = 0; i < nodeCount; i += 1) {
    const idx = readVarint(bytes, state);
    const rank = readVarint(bytes, state);
    if (idx === null || rank === null || idx >= META_NODE_LIST.length) {
      return null;
    }
    nodeRanks[META_NODE_LIST[idx].id] = rank;
  }

  const knownCount = readVarint(bytes, state);
  if (knownCount === null || knownCount > KNOWN_POKEDEX_KEYS.length) {
    return null;
  }
  const pokedex: Record<string, PokedexEntry> = {};
  for (let i = 0; i < knownCount; i += 1) {
    const idx = readVarint(bytes, state);
    const seenCount = readVarint(bytes, state);
    const maxAbsorbLv = readVarint(bytes, state);
    const firstWavePlus1 = readVarint(bytes, state);
    if (
      idx === null ||
      seenCount === null ||
      maxAbsorbLv === null ||
      firstWavePlus1 === null ||
      idx >= KNOWN_POKEDEX_KEYS.length
    ) {
      return null;
    }
    const entry: PokedexEntry = { seenCount, maxAbsorbLv };
    if (firstWavePlus1 > 0) {
      entry.firstUnlockedAtWave = firstWavePlus1 - 1;
    }
    pokedex[KNOWN_POKEDEX_KEYS[idx]] = entry;
  }

  const unknownCount = readVarint(bytes, state);
  if (unknownCount === null || unknownCount > 512) {
    return null;
  }
  for (let i = 0; i < unknownCount; i += 1) {
    const key = readUtf8(bytes, state);
    const seenCount = readVarint(bytes, state);
    const maxAbsorbLv = readVarint(bytes, state);
    const firstWavePlus1 = readVarint(bytes, state);
    if (key === null || seenCount === null || maxAbsorbLv === null || firstWavePlus1 === null) {
      return null;
    }
    const entry: PokedexEntry = { seenCount, maxAbsorbLv };
    if (firstWavePlus1 > 0) {
      entry.firstUnlockedAtWave = firstWavePlus1 - 1;
    }
    pokedex[key] = entry;
  }

  if (state.pos !== payloadLen) {
    return null;
  }

  const reconstructed: Record<string, unknown> = {
    version: 1,
    stardust,
    totalRuns,
    bestWave,
    victories,
    nodeRanks,
    pokedex,
    selectedStarterId,
  };
  if (selectedMapId !== undefined) {
    reconstructed.selectedMapId = selectedMapId;
  }
  if (selectedDifficulty !== undefined) {
    reconstructed.selectedDifficulty = selectedDifficulty;
  }
  if (Object.keys(clearedStages).length > 0) {
    reconstructed.clearedStages = clearedStages;
  }
  if (Object.keys(claimedAchievements).length > 0) {
    reconstructed.claimedAchievements = claimedAchievements;
  }
  if (bestEndlessExtra > 0) {
    reconstructed.bestEndlessExtra = bestEndlessExtra;
  }
  if (bestEndlessWave > 0) {
    reconstructed.bestEndlessWave = bestEndlessWave;
  }
  if (selectedSlotElements.length > 0) {
    reconstructed.selectedSlotElements = selectedSlotElements;
  }

  return sanitizeSave(reconstructed);
}
