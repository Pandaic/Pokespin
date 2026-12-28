import type { WaveConfig } from "../core/types";

/**
 * SpinLegion (Pokémon edition) V0.1 十波关卡配置。
 * - 第 1–3 波：草丛遭遇战（小拉达为主，第 3 波大岩蛇登场）
 * - 第 4–6 波：火箭队混编（第 4 波阿柏怪远程毒液；第 5 波暗影超梦幻影压测）
 * - 第 7–9 波：联盟高压波次
 * - 第 10 波：终局 Boss 暗影超梦
 */
export const WAVES: readonly WaveConfig[] = [
  {
    waveNumber: 1,
    title: "常磐草丛",
    isBossWave: false,
    clearGoldBonus: 14,
    groups: [
      { enemyId: "rattata", count: 5, delaySec: 1.0, intervalSec: 1.65, hpScale: 0.9, atkScale: 0.9 },
    ],
  },
  {
    waveNumber: 2,
    title: "小拉达群袭",
    isBossWave: false,
    clearGoldBonus: 16,
    groups: [
      { enemyId: "rattata", count: 8, delaySec: 1.0, intervalSec: 1.3, hpScale: 1.0, atkScale: 1.0 },
    ],
  },
  {
    waveNumber: 3,
    title: "尼比岩道",
    isBossWave: false,
    clearGoldBonus: 18,
    groups: [
      { enemyId: "rattata", count: 7, delaySec: 1.0, intervalSec: 1.35, hpScale: 1.0, atkScale: 1.0 },
      { enemyId: "onix", count: 1, delaySec: 4.8, intervalSec: 1.0, hpScale: 1.0, atkScale: 1.0 },
    ],
  },
  {
    waveNumber: 4,
    title: "紫蛇伏击",
    isBossWave: false,
    clearGoldBonus: 20,
    groups: [
      { enemyId: "rattata", count: 7, delaySec: 1.0, intervalSec: 1.25, hpScale: 1.05, atkScale: 1.0 },
      { enemyId: "onix", count: 1, delaySec: 4.0, intervalSec: 1.0, hpScale: 1.05, atkScale: 1.0 },
      { enemyId: "arbok", count: 2, delaySec: 5.5, intervalSec: 2.4, hpScale: 1.0, atkScale: 1.0 },
    ],
  },
  {
    waveNumber: 5,
    title: "中段考验 · 暗影幻影",
    isBossWave: true,
    clearGoldBonus: 24,
    groups: [
      { enemyId: "rattata", count: 9, delaySec: 1.0, intervalSec: 1.1, hpScale: 1.18, atkScale: 1.12 },
      { enemyId: "onix", count: 1, delaySec: 4.5, intervalSec: 1.0, hpScale: 1.2, atkScale: 1.12 },
      { enemyId: "boss_mewtwo", count: 1, delaySec: 6.5, intervalSec: 1.0, hpScale: 0.52, atkScale: 0.78 },
    ],
  },
  {
    waveNumber: 6,
    title: "道馆混战",
    isBossWave: false,
    clearGoldBonus: 24,
    groups: [
      { enemyId: "rattata", count: 8, delaySec: 1.0, intervalSec: 1.15, hpScale: 1.4, atkScale: 1.25 },
      { enemyId: "onix", count: 2, delaySec: 3.5, intervalSec: 2.4, hpScale: 1.4, atkScale: 1.25 },
      { enemyId: "arbok", count: 3, delaySec: 5.8, intervalSec: 2.2, hpScale: 1.4, atkScale: 1.25 },
    ],
  },
  {
    waveNumber: 7,
    title: "火箭队精锐",
    isBossWave: false,
    clearGoldBonus: 26,
    groups: [
      { enemyId: "rattata", count: 10, delaySec: 1.0, intervalSec: 1.0, hpScale: 1.63, atkScale: 1.4 },
      { enemyId: "onix", count: 3, delaySec: 2.5, intervalSec: 2.2, hpScale: 1.6, atkScale: 1.4 },
      { enemyId: "arbok", count: 4, delaySec: 5.0, intervalSec: 2.0, hpScale: 1.6, atkScale: 1.4 },
    ],
  },
  {
    waveNumber: 8,
    title: "岩墙与毒雾",
    isBossWave: false,
    clearGoldBonus: 28,
    groups: [
      { enemyId: "rattata", count: 11, delaySec: 1.0, intervalSec: 0.95, hpScale: 1.85, atkScale: 1.55 },
      { enemyId: "onix", count: 4, delaySec: 2.0, intervalSec: 2.0, hpScale: 1.83, atkScale: 1.55 },
      { enemyId: "arbok", count: 4, delaySec: 4.0, intervalSec: 1.9, hpScale: 1.83, atkScale: 1.55 },
    ],
  },
  {
    waveNumber: 9,
    title: "冠军之路前夜",
    isBossWave: false,
    clearGoldBonus: 30,
    groups: [
      { enemyId: "rattata", count: 12, delaySec: 0.8, intervalSec: 0.9, hpScale: 2.07, atkScale: 1.7 },
      { enemyId: "onix", count: 5, delaySec: 1.8, intervalSec: 1.8, hpScale: 2.05, atkScale: 1.7 },
      { enemyId: "arbok", count: 5, delaySec: 3.0, intervalSec: 1.8, hpScale: 2.05, atkScale: 1.7 },
      { enemyId: "rattata", count: 6, delaySec: 9.0, intervalSec: 0.8, hpScale: 2.15, atkScale: 1.75 },
    ],
  },
  {
    waveNumber: 10,
    title: "终局 · 暗影超梦",
    isBossWave: true,
    clearGoldBonus: 40,
    groups: [
      { enemyId: "rattata", count: 10, delaySec: 1.0, intervalSec: 0.9, hpScale: 2.2, atkScale: 1.75 },
      { enemyId: "onix", count: 4, delaySec: 2.0, intervalSec: 1.9, hpScale: 2.2, atkScale: 1.75 },
      { enemyId: "arbok", count: 4, delaySec: 3.5, intervalSec: 2.0, hpScale: 2.2, atkScale: 1.75 },
      { enemyId: "boss_mewtwo", count: 1, delaySec: 4.0, intervalSec: 1.0, hpScale: 2.4, atkScale: 1.35 },
    ],
  },
];
