/**
 * Pokespin（宝可梦 × Slotbound）V0.3 总装入口（C09）。
 *
 * 完整 60fps Canvas 双层成长闭环：
 * - 局外（Meta）：开始大厅 / 5 御三家自选 / 4 分支星尘天赋树 / 48 形态宝可梦图鉴 / localStorage 存档；
 * - 局内（In-Run）：3×3 属性老虎机 + 单列 Nudge 轻推 / 编队上限（Command Limit）/
 *   锁定防误吞 / 吞噬进化与 1~5 刻印槽 / Lv.20·30 携带道具 3 选 1 觉醒 /
 *   第 2·4·7 波转盘核心 Core 3 选 1 / 道馆试炼 Fate Stones / 第 5 波审判波 & 第 10 波暗影超梦 Boss /
 *   1x·2x 战斗倍速；
 * - iPad PWA：1280×720 逻辑坐标系 + DPR 高清缩放 + 零右键/零键盘依赖 + 生产环境离线 Service Worker。
 */

import type {
  ElementType,
  FactionId,
  HeldItemId,
  InputAction,
  SlotConfig,
  SlotSymbolId,
  UnitInstance,
} from "./core/types";
import {
  ACHIEVEMENT_LIST,
  BASE_SLOT_ELEMENTS,
  buildEndlessWave,
  buildStageWaves,
  CRYSTAL_PER_BOSS_CLEAR,
  CRYSTAL_PER_FATE_STONE,
  CRYSTAL_PER_WAVE_CLEAR,
  CRYSTAL_SHOP_ITEMS,
  CRYSTAL_SHOP_REROLL_COST,
  DIFFICULTIES,
  DIFFICULTY_LIST,
  ELEMENT_COLORS,
  ELEMENT_LABELS,
  ENEMY_AFFIX_DEFS,
  ENEMY_ARCHETYPES,
  FACTIONS,
  FATE_STONES,
  getAscensionSkillDef,
  getCoreDef,
  getPromotionBranch,
  getSpeciesPromotionBranches,
  HELD_ITEMS,
  INITIAL_BASE_HP,
  INITIAL_CRYSTALS,
  INITIAL_GOLD,
  META_NODE_LIST,
  POKEMON_SPECIES,
  POKEMON_TYPE_COLORS,
  POKEMON_TYPE_LABELS,
  RARITY_COLORS,
  resolveEffectiveFaction,
  STAGE_MAP_LIST,
  STAGE_MAPS,
  UNLOCKABLE_STARTERS,
  WAVES,
} from "./data";
import type { AchievementDef, DifficultyId, StageMapId } from "./data";
import {
  addCrystals,
  applyCoresToSlotConfig,
  applyWaveRarityEscalation,
  ATTACK_ANIM_DURATION,
  BATTLEFIELD_BOUNDS,
  buildSlotConfigForActiveElements,
  canAbsorbWithLock,
  canReleaseUnit,
  canSpinWithinCommandLimit,
  canStartBattleWithinCommandLimit,
  canUpgradeMetaNode,
  chooseRunAscension,
  chooseRunHeldItem,
  chooseRunPromotion,
  claimUnlockedAchievements,
  HIT_FLASH_DURATION,
  SKILL_ANIM_DURATION,
  computeActiveFactions,
  computeMetaModifiers,
  computeSlotOdds,
  countClaimedAchievements,
  countClearedStages,
  createCrystalRunState,
  createInRunEnhancements,
  createNewRun,
  enterEndlessMode,
  equipOrReplaceCore,
  getAwakeningLvForRarity,
  getCoreRerollCost,
  getCoreSpinProgress,
  getCurrentEvolutionForm,
  getCurrentWave,
  getEffectiveBattleSpeed,
  getExtraNudgeCost,
  getLimitBreakLvForRarity,
  getMetaNodeRank,
  getNextUnlockedBattleSpeed,
  getPaylineClaimKey,
  getPreferredFallbackElement,
  getSelectedDifficulty,
  getSelectedMapId,
  getUnitReleaseGold,
  getWaveSpinInflation,
  grantDirectAbsorbLevels,
  grantTeamSharedProgress,
  hasActiveSkill,
  isDifficultyUnlocked,
  isIncubatingEgg,
  isJudgmentWave,
  isMapUnlocked,
  isStageCleared,
  isUnitLocked,
  MAX_EXTRA_NUDGES_PER_WAVE,
  performNudge,
  performRunAbsorb,
  performRunSpin,
  purchaseCrystalShopOffer,
  recordEndlessExtension,
  recordRunCompletion,
  recordSeenForms,
  refreshCrystalShopForWave,
  releaseUnitFromRoster,
  repositionRosterUnit,
  rerollCrystalShop,
  rerollPendingCoreChoices,
  resetWaveNudges,
  resolveRunActiveElements,
  rollCoreChoices,
  rollFateStoneOffers,
  selectStageAndDifficulty,
  selectStarter,
  setSelectedSlotElements,
  skipPendingCoreChoice,
  STARDUST_PER_BOSS_WAVE,
  STARDUST_PER_ENDLESS_BOSS_WAVE,
  STARDUST_PER_JUDGMENT_WAVE,
  startWaveBattle,
  summarizeCoreEffects,
  summarizeFateStoneRewards,
  summonElementsToRoster,
  tickRunBattle,
  toggleUnitLock,
  updateFateStoneProgress,
  upgradeMetaNode,
  upgradeUnitLowestImprintOrLevel,
} from "./engine";
import type {
  AbsorptionResult,
  BattleEvent,
  BattleUnitState,
  CrystalRunState,
  EnemyInstance,
  InRunEnhancements,
  MetaSaveData,
  RunRewardBreakdown,
  RunSpinOutcome,
  RunState,
} from "./engine";
import { createSfxPlayer } from "./audio/sfx";
import type { SfxPlayer } from "./audio/sfx";
import {
  createBgmPlayer,
  loadAudioPrefs,
  resolveBgmTrack,
  saveAudioPrefs,
} from "./audio/bgm";
import type { BgmPlayer } from "./audio/bgm";
import { createPointerController } from "./input/pointerController";
import type { PointerController } from "./input/pointerController";
import { loadAssetStore } from "./render/assetLoader";
import type { LoadedAssetStore } from "./render/assetLoader";
import {
  clearBattleEffects,
  createBattleEffectsState,
  drawBattleEffects,
  drawBattlefieldOverlays,
  drawEnemyStatusEffects,
  drawProjectiles,
  getScreenShakeOffset,
  spawnAbsorbEffect,
  spawnAscensionProcEffect,
  spawnCenterBanner,
  spawnEnergyBeam,
  spawnFloatingText,
  spawnHeldItemAwakeningEffect,
  spawnRingPulse,
  spawnSkillCastAnim,
  spawnSummonEffect,
  triggerScreenShake,
  updateBattleEffects,
} from "./render/battleEffects";
import type { BattleEffectsState } from "./render/battleEffects";
import { drawSprite } from "./render/placeholderRenderer";
import {
  drawPixelSheetFrame,
  loadPixelSheetStore,
} from "./render/pixelSpriteSheet";
import type {
  LoadedPixelSheetStore,
  PixelAnimClipName,
} from "./render/pixelSpriteSheet";
import { getSpeciesSkillVfx, registerSkillVfxPack } from "./render/skillVfxTypes";
import { drawStageBackground } from "./render/stageBackground";
import { FIRE_WATER_GRASS_SKILLS } from "./render/skillsFireWaterGrass";
import { ELECTRIC_PSYCHIC_ENEMY_SKILLS } from "./render/skillsElectricPsychicEnemy";
import { NEW_ENEMY_SKILLS } from "./render/skillsNewEnemies";
import { NEW_ALLY_SKILLS } from "./render/skillsNewAllies";
import {
  exportMetaSaveCode,
  importMetaSaveCode,
  loadMetaSave,
  persistMetaSave,
} from "./storage/saveStore";
import {
  drawAbsorbResultToast,
  drawHeldItemModalDetailed,
  drawInspectorHoverTooltip,
  drawResultOverlay,
  drawRosterBar,
  drawTopHud,
  drawUnitInspector,
  hitTestHeldItemChoice,
  hitTestRosterCard,
  isPointInHudRect,
  ROSTER_CARDS_PER_PAGE,
  UNIT_DETAIL_PANEL_RECT,
} from "./ui/hudPanel";
import type {
  AbsorbToastHitRects,
  HeldItemModalHitRects,
  HudRect,
  InspectorHitBoxes,
  InspectorHoverTarget,
  ResultOverlayHitRects,
  RosterHitRects,
  TopHudHitBoxes,
} from "./ui/hudPanel";
import {
  drawActiveCoreBar,
  drawAscensionChoiceModal,
  drawBattleControlChips,
  drawCoreChoiceModal,
  drawCrystalShopModal,
  drawFactionSynergyBar,
  drawLockBadgeButton,
  drawPromotionChoiceModal,
} from "./ui/inRunWidgets";
import type {
  ActiveCoreBarHitBoxes,
  AscensionChoiceHitBoxes,
  BattleChipHitBoxes,
  BattleSpeedMultiplier,
  CoreChoiceCardView,
  CoreChoiceHitBoxes,
  CrystalShopHitBoxes,
  CrystalShopOfferView,
  FactionSynergyBarHitBoxes,
  FateStoneView,
  PromotionChoiceHitBoxes,
  PromotionChoiceOptionView,
} from "./ui/inRunWidgets";
import {
  drawElementPoolModal,
  drawMetaTreeModal,
  drawPokedexModal,
  drawStageSelectModal,
  drawStartMenu,
  POKEDEX_TOTAL_FORMS,
} from "./ui/metaOverlay";
import type {
  ElementPoolModalHitBoxes,
  MetaBranchId,
  MetaNodeView,
  MetaTreeHitBoxes,
  PokedexElementFilter,
  PokedexHitBoxes,
  StageSelectDifficultyView,
  StageSelectHitBoxes,
  StageSelectMapView,
  StartMenuHitBoxes,
  UiRect,
} from "./ui/metaOverlay";
import {
  drawSlotPanel,
  hitTestSlotPanel,
  isPointInSlotRect,
  SLOT_NUDGE_ANIM_SEC,
  SLOT_PANEL_RECT,
  SLOT_REEL_STOP_TIMES,
  SLOT_SPIN_TOTAL_SEC,
} from "./ui/slotPanel";
import type { SlotPanelHitBoxes } from "./ui/slotPanel";

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const ABSORB_TOAST_DURATION_SEC = 4.8;
const UNIT_HIT_RADIUS = 40;
const DRAG_ABSORB_RADIUS = 48;
const HIT_SFX_THROTTLE_SEC = 0.055;
const KO_SFX_THROTTLE_SEC = 0.07;
const MISS_SPIN_REBATE_GOLD = 2;
const MAX_FRAME_DT = 0.05;
const BATTLE_SUBSTEP_DT = 0.05;

type AppScreen = "menu" | "game";
type MenuModal = "none" | "metaTree" | "pokedex" | "stageSelect" | "elementPool";

interface DragState {
  unitId: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  hoverTargetId: string | null;
}

interface HitCache {
  // 大厅 / 局外
  startMenu: StartMenuHitBoxes | null;
  metaTree: MetaTreeHitBoxes | null;
  pokedex: PokedexHitBoxes | null;
  stageSelect: StageSelectHitBoxes | null;
  elementPool: ElementPoolModalHitBoxes | null;
  // 局内
  topHud: TopHudHitBoxes | null;
  slot: SlotPanelHitBoxes | null;
  battleChips: BattleChipHitBoxes | null;
  lockButton: UiRect | null;
  roster: RosterHitRects | null;
  inspector: InspectorHitBoxes | null;
  heldItemModal: HeldItemModalHitRects | null;
  coreModal: CoreChoiceHitBoxes | null;
  activeCoreBar: ActiveCoreBarHitBoxes | null;
  crystalShop: CrystalShopHitBoxes | null;
  factionBar: FactionSynergyBarHitBoxes | null;
  promotionModal: PromotionChoiceHitBoxes | null;
  ascensionModal: AscensionChoiceHitBoxes | null;
  absorbToast: AbsorbToastHitRects | null;
  resultOverlay: ResultOverlayHitRects | null;
}

interface AppState {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  store: LoadedAssetStore | null;
  pixelSheets: LoadedPixelSheetStore | null;
  loadError: string | null;
  loadProgress: { loaded: number; total: number };
  sfx: SfxPlayer;
  bgm: BgmPlayer;
  pointer: PointerController | null;
  // 局外存档与大厅状态
  metaSave: MetaSaveData;
  screen: AppScreen;
  menuModal: MenuModal;
  metaBranch: MetaBranchId;
  pokedexFilter: PokedexElementFilter;
  pokedexPage: number;
  hoveredStarterId: string | null;
  hoveredMenuButton: "start" | "metaTree" | "pokedex" | "stageSelect" | "elementPool" | "backup" | "bgm" | "sfx" | null;
  hoveredElementPoolEl: ElementType | null;
  hoveredElementPoolAction: "close" | "confirm" | null;
  hoveredStageMapId: StageMapId | null;
  hoveredStageDiffId: DifficultyId | null;
  hoveredStageAction: "close" | "confirm" | "start" | null;
  activeMapId: StageMapId;
  activeDifficultyId: DifficultyId;
  hoveredMetaNodeId: string | null;
  selectedMetaNodeId: string | null;
  deniedMetaNodeId: string | null;
  deniedMetaNodeAtSec: number;
  hoveredCoreId: string | null;
  hoveredCoreReroll: boolean;
  hoveredCoreSkip: boolean;
  pendingReplaceCoreId: string | null;
  hoveredCoreReplaceIndex: number | null;
  hoveredCoreCancelReplace: boolean;
  hoveredActiveCoreId: string | null;
  hoveredActiveRelicIndex: number | null;
  hoveredEmptyLoadoutKind: "core" | "relic" | null;
  hoveredChip: "formation" | "speed" | "fate_stones" | "shop" | null;
  // 局内状态
  run: RunState;
  activeRunElements: ElementType[];
  baseMetaSlotConfig: SlotConfig;
  enhancements: InRunEnhancements;
  crystalState: CrystalRunState;
  shopOpen: boolean;
  pendingShopReplaceOfferIndex: number | null;
  hoveredShopReplaceIndex: number | null;
  hoveredShopCancelReplace: boolean;
  hoveredShopIndex: number | null;
  hoveredShopReroll: boolean;
  hoveredShopClose: boolean;
  battleSpeed: BattleSpeedMultiplier;
  fateStonesExpanded: boolean;
  clearedJudgment: boolean;
  waveBaseHpAtStart: number;
  freeSpinsAvailable: number;
  appliedFateGold: number;
  appliedFateFreeSpins: number;
  claimedPaylinesThisSpin: Set<string>;
  nudgeColOffsets: [number, number, number];
  latestMatchedPaylineIds: Set<string>;
  extraNudgesBoughtThisWave: number;
  eggNestNudgesThisWave: number;
  spinRebatesThisWave: number;
  multiLineOverclockThisWave: number;
  coresOfferedCount: number;
  showOddsPopover: boolean;
  pendingReplaceSlotIndex: number | null;
  newPokedexKeysThisRun: string[];
  runRewardAwarded: RunRewardBreakdown | null;
  endlessExtraSettled: boolean;
  endlessBonusStardust: number;
  runAchievementsUnlocked: AchievementDef[];
  endlessAchievementsUnlocked: AchievementDef[];
  restartConfirmUntilSec: number;
  shownAbsorbTipThisRun: boolean;
  lastWaveMvpLabel: string | null;
  timeSec: number;
  paused: boolean;
  selectedUnitId: string | null;
  feederId: string | null;
  rosterPage: number;
  spinningTimer: number;
  reelTickAccum: number;
  spinSeed: number;
  stoppedReelCount: number;
  nudgeAnim: {
    column: 0 | 1 | 2;
    direction: "up" | "down";
    elapsed: number;
    duration: number;
    exitedSymbol?: SlotSymbolId | null;
  } | null;
  pendingSpinOutcome: RunSpinOutcome | null;
  promotionModalUnitId: string | null;
  hoveredBranchId: string | null;
  hoveredFactionId: FactionId | null;
  hoveredInspectorTarget: InspectorHoverTarget | null;
  hoveredInspectorRect: HudRect | null;
  /** 触屏轻点锁定说明浮层时为 true，避免合成 pointermove 清空 */
  pinnedTooltip: boolean;
  heldItemModalUnitId: string | null;
  hoveredItemId: HeldItemId | null;
  ascensionModalUnitId: string | null;
  hoveredAscensionSkillId: string | null;
  absorbToast: { result: AbsorptionResult; remainingSec: number } | null;
  modalToast: { text: string; tone: "error" | "info"; remainingSec: number } | null;
  dragState: DragState | null;
  fx: BattleEffectsState;
  lastHitSfxSec: number;
  lastKoSfxSec: number;
  lastSkillSfxSec: number;
  hits: HitCache;
  lastFrameNow: number;
  rafId: number | null;
  bgIntervalId: number | null;
  bgWorker: Worker | null;
  hiddenBgAdvancedSec: number;
}

// ---------------------------------------------------------------------------
// 通用几何与画布缩放工具
// ---------------------------------------------------------------------------

function pointInRect(rect: UiRect, x: number, y: number): boolean {
  return (
    rect.w > 0 &&
    rect.h > 0 &&
    x >= rect.x &&
    x <= rect.x + rect.w &&
    y >= rect.y &&
    y <= rect.y + rect.h
  );
}

function resizeCanvas(canvas: HTMLCanvasElement): number {
  const parent = canvas.parentElement;
  const maxW = parent ? parent.clientWidth : window.innerWidth;
  const maxH = parent ? parent.clientHeight : window.innerHeight;
  const targetRatio = LOGICAL_WIDTH / LOGICAL_HEIGHT;

  let cssW = maxW;
  let cssH = cssW / targetRatio;
  if (cssH > maxH) {
    cssH = maxH;
    cssW = cssH * targetRatio;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${Math.floor(cssW)}px`;
  canvas.style.height = `${Math.floor(cssH)}px`;
  canvas.width = Math.max(1, Math.floor(cssW * dpr));
  canvas.height = Math.max(1, Math.floor(cssH * dpr));

  return canvas.width / LOGICAL_WIDTH;
}

function renderLoadingScreen(app: AppState): void {
  const scale = resizeCanvas(app.canvas);
  const { ctx } = app;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 深色像素星空底
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const stars: ReadonlyArray<readonly [number, number, number]> = [
    [140, 120, 4], [260, 560, 3], [1120, 140, 4], [1040, 580, 3],
    [420, 96, 3], [880, 88, 3], [190, 340, 3], [1180, 390, 4],
  ];
  for (const [sx, sy, sr] of stars) {
    ctx.fillStyle = "rgba(253, 224, 71, 0.55)";
    ctx.fillRect(sx - sr, sy - 1, sr * 2, 2);
    ctx.fillRect(sx - 1, sy - sr, 2, sr * 2);
  }

  // 像素窗口主体（硬偏移阴影 + 4px 墨黑描边 + 内嵌亮暗倒角）
  const px = 310;
  const py = 228;
  const pw = 660;
  const ph = 264;
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(px + 6, py + 6, pw, ph);
  ctx.fillStyle = "#18181B";
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = "#F1F5F9";
  ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(px + 4, py + 4, pw - 8, 3);
  ctx.fillRect(px + 4, py + 4, 3, ph - 8);
  ctx.fillStyle = "#94A3B8";
  ctx.fillRect(px + 4, py + ph - 7, pw - 8, 3);
  ctx.fillRect(px + pw - 7, py + 4, 3, ph - 8);

  // 顶部金色标题缎带
  const rx = px + 110;
  const ry = py - 24;
  const rw = pw - 220;
  const rh = 48;
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.fillRect(rx + 4, ry + 4, rw, rh);
  ctx.fillStyle = "#18181B";
  ctx.fillRect(rx, ry, rw, rh);
  ctx.fillStyle = "#F5B82E";
  ctx.fillRect(rx + 4, ry + 4, rw - 8, rh - 8);
  ctx.fillStyle = "#FFE08A";
  ctx.fillRect(rx + 4, ry + 4, rw - 8, 4);
  ctx.fillStyle = "#B7791F";
  ctx.fillRect(rx + 4, ry + rh - 8, rw - 8, 4);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '900 20px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
  ctx.fillStyle = "#18181B";
  ctx.fillText("Pokespin · 宝可梦转盘军团", LOGICAL_WIDTH / 2, ry + rh / 2 + 1);

  ctx.font = '900 26px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
  ctx.fillStyle = app.loadError ? "#B91C1C" : "#18181B";
  ctx.fillText(app.loadError ? "资源加载失败" : "像素世界初始化中…", LOGICAL_WIDTH / 2, py + 104);

  const loadRatio =
    app.loadProgress.total > 0
      ? Math.min(1, Math.max(0, app.loadProgress.loaded / app.loadProgress.total))
      : 0;
  const loadPct = Math.round(loadRatio * 100);
  ctx.font = '700 14px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
  ctx.fillStyle = "#334155";
  ctx.fillText(
    app.loadError ??
      `正在加载像素素材 (${app.loadProgress.loaded}/${app.loadProgress.total} · ${loadPct}%)`,
    LOGICAL_WIDTH / 2,
    py + 150,
  );

  // 分段式像素进度条（真实进度）
  const barW = 420;
  const barH = 22;
  const barX = Math.round(LOGICAL_WIDTH / 2 - barW / 2);
  const barY = py + 188;
  ctx.fillStyle = "#18181B";
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = "#CBD5E1";
  ctx.fillRect(barX + 3, barY + 3, barW - 6, barH - 6);
  const segCount = 12;
  const segGap = 4;
  const segW = Math.floor((barW - 12 - (segCount - 1) * segGap) / segCount);
  const filledSegs = app.loadError ? 0 : Math.min(segCount, Math.round(loadRatio * segCount));
  for (let i = 0; i < filledSegs; i += 1) {
    const sx = barX + 6 + i * (segW + segGap);
    ctx.fillStyle = i % 2 === 0 ? "#22C55E" : "#4ADE80";
    ctx.fillRect(sx, barY + 5, segW, barH - 10);
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.fillRect(sx, barY + 5, segW, 3);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 局内与局外配置计算辅助
// ---------------------------------------------------------------------------

function buildMetaBaseSlotConfig(save: MetaSaveData, base: SlotConfig): SlotConfig {
  const mods = computeMetaModifiers(save);
  return {
    baseSpinCost: base.baseSpinCost,
    spinCostStep: Math.max(1, base.spinCostStep + mods.spinCostStepDelta),
    symbolWeights: {
      ...base.symbolWeights,
      joker: Math.max(0, base.symbolWeights.joker + mods.jokerWeightBonus),
    },
    rarityWeights: {
      ...base.rarityWeights,
      legendary: Math.max(0, base.rarityWeights.legendary + mods.legendaryWeightBonus),
    },
  };
}

function getEffectiveSlotConfig(app: AppState): SlotConfig {
  const coreAdjusted = applyCoresToSlotConfig(
    app.baseMetaSlotConfig,
    app.enhancements.activeCoreIds,
  );
  const fateSummary = summarizeFateStoneRewards(app.enhancements);
  const withFate =
    fateSummary.legendaryWeightDelta === 0
      ? coreAdjusted
      : {
          ...coreAdjusted,
          rarityWeights: {
            ...coreAdjusted.rarityWeights,
            legendary: Math.max(0, coreAdjusted.rarityWeights.legendary + fateSummary.legendaryWeightDelta),
          },
        };
  return applyWaveRarityEscalation(withFate, getCurrentWave(app.run).waveNumber);
}

function getEffectiveNextSpinCost(app: AppState): number {
  if (app.freeSpinsAvailable > 0) {
    return 0;
  }
  const cfg = getEffectiveSlotConfig(app);
  const maxInflation = DIFFICULTIES[app.activeDifficultyId].maxSpinInflation;
  return (
    cfg.baseSpinCost +
    getWaveSpinInflation(app.run.waveIndex, maxInflation) +
    cfg.spinCostStep * Math.max(0, app.run.spinsThisWave)
  );
}

function getCombinedSameElementBonus(app: AppState): number {
  const mods = computeMetaModifiers(app.metaSave);
  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
  const fateSummary = summarizeFateStoneRewards(app.enhancements);
  // C06 sameElementBonus 为小数（0.15），C07 同调加成为百分数（15 => 0.15）
  return (
    mods.sameElementBonus +
    coreSummary.sameElementBonusPct / 100 +
    fateSummary.sameElementBonusPct / 100
  );
}

function getUniqueElementCount(roster: readonly UnitInstance[]): number {
  return new Set(roster.filter((u) => u.alive && !isIncubatingEgg(u)).map((u) => u.element)).size;
}

function recordUnitsInPokedex(app: AppState, units: readonly UnitInstance[]): void {
  if (units.length === 0) return;
  const waveNumber = getCurrentWave(app.run).waveNumber;
  const entries = units.map((unit) => ({
    assetKey: getCurrentEvolutionForm(unit).assetKey,
    absorbLv: unit.absorbLv,
    waveNumber,
  }));
  const res = recordSeenForms(app.metaSave, entries);
  app.metaSave = res.save;
  if (res.newlyUnlockedKeys.length > 0) {
    for (const key of res.newlyUnlockedKeys) {
      if (!app.newPokedexKeysThisRun.includes(key)) {
        app.newPokedexKeysThisRun.push(key);
      }
    }
    persistMetaSave(app.metaSave);
  }
}

function syncFateStoneEvent(
  app: AppState,
  event: Parameters<typeof updateFateStoneProgress>[1],
): void {
  const res = updateFateStoneProgress(app.enhancements, event);
  app.enhancements = res.state;
  if (res.newlyCompleted.length > 0) {
    const crystalRewardTotal = res.newlyCompleted.length * CRYSTAL_PER_FATE_STONE;
    app.crystalState = addCrystals(app.crystalState, crystalRewardTotal);
    for (const stoneId of res.newlyCompleted) {
      const def = FATE_STONES[stoneId];
      if (def) {
        if (!document.hidden) {
          app.sfx.play("held_item");
        }
        spawnFloatingText(app.fx, {
          x: LOGICAL_WIDTH / 2,
          y: 120,
          text: `试炼达成「${def.name}」!`,
          subText: `${def.rewardDescription} · +${CRYSTAL_PER_FATE_STONE} 秘境水晶`,
          color: "#FDE047",
          size: 21,
          vy: -24,
          duration: 1.85,
        });
      }
    }
    // 同步新完成试炼卡的即时金币与免费转动奖励（仅发增量，绝不重复发奖）
    const summary = summarizeFateStoneRewards(app.enhancements);
    const goldDelta = summary.goldFlat - app.appliedFateGold;
    if (goldDelta > 0) {
      app.appliedFateGold += goldDelta;
      app.run = { ...app.run, gold: app.run.gold + goldDelta };
    }
    const freeSpinDelta = summary.freeSpins - app.appliedFateFreeSpins;
    if (freeSpinDelta > 0) {
      app.appliedFateFreeSpins += freeSpinDelta;
      app.freeSpinsAvailable += freeSpinDelta;
    }
  }
}

function settleRunAndPersistMeta(app: AppState, victory: boolean): void {
  if (app.runRewardAwarded !== null) return;
  const totalWaves = app.run.baseWaveCount ?? (app.run.waves ?? WAVES).length;
  const wavesCleared = victory ? totalWaves : Math.max(0, app.run.waveIndex);
  const res = recordRunCompletion(app.metaSave, {
    wavesCleared,
    clearedJudgment: app.clearedJudgment,
    victory,
    newPokedexFormKeys: app.newPokedexKeysThisRun,
    remainingGold: app.run.gold,
    mapId: app.activeMapId,
    difficultyId: app.activeDifficultyId,
  });
  const achRes = claimUnlockedAchievements(res.save);
  app.metaSave = achRes.save;
  app.runRewardAwarded = res.reward;
  if (achRes.newlyUnlocked.length > 0) {
    app.runAchievementsUnlocked = [...app.runAchievementsUnlocked, ...achRes.newlyUnlocked];
  }
  persistMetaSave(app.metaSave);
}

function settleEndlessExtensionAndPersist(app: AppState): void {
  if (!app.run.endlessMode || app.endlessExtraSettled) return;
  const baseCount = app.run.baseWaveCount ?? DIFFICULTIES[app.activeDifficultyId].waveCount;
  const reachedWave = getCurrentWave(app.run).waveNumber;
  const totalWavesCleared =
    app.run.phase === "victory" ? (app.run.waves ?? WAVES).length : Math.max(baseCount, app.run.waveIndex);
  const extraWavesCleared = Math.max(0, totalWavesCleared - baseCount);
  app.endlessExtraSettled = true;

  const extRes = recordEndlessExtension(app.metaSave, {
    extraWavesCleared,
    totalWavesCleared,
    reachedEndlessWave: reachedWave,
    mapId: app.activeMapId,
    difficultyId: app.activeDifficultyId,
  });
  const achRes = claimUnlockedAchievements(extRes.save);
  app.metaSave = achRes.save;
  app.endlessBonusStardust = extRes.bonusStardust;
  if (achRes.newlyUnlocked.length > 0) {
    app.endlessAchievementsUnlocked = [...app.endlessAchievementsUnlocked, ...achRes.newlyUnlocked];
  }
  persistMetaSave(app.metaSave);
}

// ---------------------------------------------------------------------------
// 辅助查询
// ---------------------------------------------------------------------------

function getRosterUnit(app: AppState, unitId: string | null): UnitInstance | null {
  if (!unitId) return null;
  return app.run.roster.find((u) => u.instanceId === unitId) ?? null;
}

function getDisplayedUnits(app: AppState): readonly UnitInstance[] {
  if (app.run.phase === "battle" && app.run.battle) {
    return app.run.battle.units;
  }
  return app.run.roster;
}

function getUnitSpriteWidth(unit: UnitInstance): number {
  if (unit.evolutionStage === 3) return 88;
  if (unit.evolutionStage === 2) return 80;
  return 72;
}

function getShieldRatio(unit: UnitInstance): number | undefined {
  if (!("shieldHp" in unit)) return undefined;
  const battleUnit = unit as BattleUnitState;
  if (battleUnit.shieldHp <= 0 || battleUnit.maxHp <= 0) return undefined;
  return Math.min(1, battleUnit.shieldHp / battleUnit.maxHp);
}

function getUnitHitFlash(unit: UnitInstance): boolean {
  if (!("hitFlashTimer" in unit)) return false;
  return (unit as BattleUnitState).hitFlashTimer > 0;
}

function getUnitAttackBounce(unit: UnitInstance): number {
  if (!("attackAnimTimer" in unit)) return 0;
  const timer = (unit as BattleUnitState).attackAnimTimer;
  if (timer <= 0) return 0;
  return Math.sin((timer / 0.22) * Math.PI) * 10;
}

function findBattlefieldUnitAt(
  app: AppState,
  x: number,
  y: number,
  excludeId?: string | null,
  radius = UNIT_HIT_RADIUS,
): UnitInstance | null {
  const units = getDisplayedUnits(app).filter(
    (u) => u.alive && u.instanceId !== excludeId,
  );
  units.sort((a, b) => b.y - a.y);

  for (const unit of units) {
    const centerY = unit.y - 26;
    if (Math.hypot(x - unit.x, y - centerY) <= radius) {
      return unit;
    }
  }
  return null;
}

function findFirstPendingPromotionUnit(run: RunState): UnitInstance | null {
  return (
    run.roster.find(
      (u) =>
        !isIncubatingEgg(u) &&
        u.pendingPromotionChoices != null &&
        u.pendingPromotionChoices.length === 2,
    ) ?? null
  );
}

function findFirstPendingAwakeningUnit(run: RunState): UnitInstance | null {
  return (
    run.roster.find(
      (u) => u.pendingHeldItemChoices !== null && u.pendingHeldItemChoices.length > 0,
    ) ?? null
  );
}

function clampRosterPage(app: AppState): void {
  const pageCount = Math.max(1, Math.ceil(app.run.roster.length / ROSTER_CARDS_PER_PAGE));
  if (app.rosterPage >= pageCount) {
    app.rosterPage = pageCount - 1;
  }
  if (app.rosterPage < 0) {
    app.rosterPage = 0;
  }
}

function focusUnitPage(app: AppState, unitId: string): void {
  const idx = app.run.roster.findIndex((u) => u.instanceId === unitId);
  if (idx >= 0) {
    app.rosterPage = Math.floor(idx / ROSTER_CARDS_PER_PAGE);
  }
}

function isUnitInspectorVisible(app: AppState): boolean {
  return (
    app.screen === "game" &&
    app.run.phase !== "battle" &&
    app.run.phase !== "victory" &&
    app.run.phase !== "defeat" &&
    app.selectedUnitId !== null &&
    getRosterUnit(app, app.selectedUnitId) !== null
  );
}

function hasBlockingModal(app: AppState): boolean {
  return (
    app.shopOpen ||
    app.promotionModalUnitId !== null ||
    app.heldItemModalUnitId !== null ||
    app.ascensionModalUnitId !== null ||
    (app.enhancements.pendingCoreChoices !== null &&
      app.enhancements.pendingCoreChoices.length > 0)
  );
}

// ---------------------------------------------------------------------------
// 核心流程：开局 / 返回大厅 / 抽卡 / 轻推 / 吞噬 / 战斗 / 觉醒 / 核心
// ---------------------------------------------------------------------------

function showModalToast(
  app: AppState,
  text: string,
  tone: "error" | "info" = "error",
  duration = 2.1,
): void {
  app.modalToast = { text, tone, remainingSec: duration };
}

function startNewRunFromMeta(app: AppState): void {
  const mods = computeMetaModifiers(app.metaSave);
  const mapId = getSelectedMapId(app.metaSave);
  const diffId = getSelectedDifficulty(app.metaSave);
  const mapDef = STAGE_MAPS[mapId];
  const diffDef = DIFFICULTIES[diffId];
  app.activeMapId = mapId;
  app.activeDifficultyId = diffId;

  const seed = ((Date.now() ^ Math.imul(Math.floor(performance.now()), 2654435761)) >>> 0) || 1;
  const starterEl: ElementType =
    POKEMON_SPECIES[app.metaSave.selectedStarterId]?.element ?? "fire";
  const pool = resolveRunActiveElements(
    mods.unlockedElements,
    app.metaSave.selectedSlotElements,
    starterEl,
    seed ^ 0x7e1e,
  );
  app.activeRunElements = [...pool.activeElements];

  const baseDefault = createNewRun(1).slotConfig;
  const metaCfg = buildMetaBaseSlotConfig(app.metaSave, baseDefault);
  const activeCfg = buildSlotConfigForActiveElements(metaCfg, pool.activeElements);
  const bias = mapDef.symbolWeightBias;
  if (bias) {
    const nextWeights = { ...activeCfg.symbolWeights };
    for (const [k, v] of Object.entries(bias) as Array<[ElementType, number | undefined]>) {
      if (v && nextWeights[k] > 0) {
        nextWeights[k] = Math.max(0, nextWeights[k] + v);
      }
    }
    app.baseMetaSlotConfig = { ...activeCfg, symbolWeights: nextWeights };
  } else {
    app.baseMetaSlotConfig = activeCfg;
  }

  const stageWaves = buildStageWaves(mapId, diffId);
  app.run = createNewRun(seed, {
    starterSpeciesId: app.metaSave.selectedStarterId,
    slotConfig: app.baseMetaSlotConfig,
    initialGold: Math.max(0, INITIAL_GOLD + mods.bonusStartGold + diffDef.startGoldDelta),
    initialBaseHp: Math.max(4, INITIAL_BASE_HP + mods.bonusBaseHp + diffDef.baseHpDelta),
    unlockedFactions: mods.unlockedFactions,
    waves: stageWaves,
  });

  const fateOfferIds = rollFateStoneOffers(seed ^ 0x51a7, 2);
  app.enhancements = createInRunEnhancements({
    commandLimit: mods.commandLimit,
    nudgesPerWave: mods.nudgesPerWave,
    activeFateStones: fateOfferIds.map((stoneId) => ({
      stoneId,
      progress: 0,
      completed: false,
    })),
  });
  app.crystalState = createCrystalRunState(
    seed ^ 0x4242,
    INITIAL_CRYSTALS + mods.bonusStartCrystals,
  );
  app.shopOpen = false;
  app.modalToast = null;
  app.pendingShopReplaceOfferIndex = null;
  app.hoveredShopReplaceIndex = null;
  app.hoveredShopCancelReplace = false;
  app.hoveredShopIndex = null;
  app.hoveredShopReroll = false;
  app.hoveredShopClose = false;
  app.hoveredCoreReroll = false;
  app.hoveredCoreSkip = false;
  app.pendingReplaceCoreId = null;
  app.hoveredCoreReplaceIndex = null;
  app.hoveredCoreCancelReplace = false;
  app.hoveredActiveCoreId = null;
  app.hoveredActiveRelicIndex = null;
  app.hoveredEmptyLoadoutKind = null;

  app.screen = "game";
  app.menuModal = "none";
  app.battleSpeed = 1;
  app.fateStonesExpanded = false;
  app.clearedJudgment = false;
  app.waveBaseHpAtStart = app.run.baseHp;
  app.freeSpinsAvailable = 0;
  app.appliedFateGold = 0;
  app.appliedFateFreeSpins = 0;
  app.claimedPaylinesThisSpin = new Set();
  app.nudgeColOffsets = [0, 0, 0];
  app.latestMatchedPaylineIds = new Set();
  app.extraNudgesBoughtThisWave = 0;
  app.eggNestNudgesThisWave = 0;
  app.spinRebatesThisWave = 0;
  app.multiLineOverclockThisWave = 0;
  app.coresOfferedCount = 0;
  app.showOddsPopover = false;
  app.pendingReplaceSlotIndex = null;
  app.newPokedexKeysThisRun = [];
  app.runRewardAwarded = null;
  app.endlessExtraSettled = false;
  app.endlessBonusStardust = 0;
  app.runAchievementsUnlocked = [];
  app.endlessAchievementsUnlocked = [];
  app.restartConfirmUntilSec = 0;
  app.shownAbsorbTipThisRun = false;
  app.lastWaveMvpLabel = null;
  app.paused = false;
  app.selectedUnitId = null;
  app.feederId = null;
  app.rosterPage = 0;
  app.spinningTimer = 0;
  app.reelTickAccum = 0;
  app.spinSeed = 1;
  app.stoppedReelCount = 0;
  app.nudgeAnim = null;
  app.pendingSpinOutcome = null;
  app.promotionModalUnitId = null;
  app.hoveredBranchId = null;
  app.hoveredFactionId = null;
  app.hoveredInspectorTarget = null;
  app.hoveredInspectorRect = null;
  app.heldItemModalUnitId = null;
  app.hoveredItemId = null;
  app.ascensionModalUnitId = null;
  app.hoveredAscensionSkillId = null;
  app.hoveredCoreId = null;
  app.absorbToast = null;
  app.dragState = null;
  clearBattleEffects(app.fx);

  recordUnitsInPokedex(app, app.run.roster);
  syncFateStoneEvent(app, {
    type: "elements_present",
    uniqueElementCount: getUniqueElementCount(app.run.roster),
  });

  app.sfx.play("ui_confirm");
  const wave = getCurrentWave(app.run);
  const poolNote = pool.usedSelection
    ? ` · 属性池[选:${pool.pickedElements.map((e) => ELEMENT_LABELS[e]).join("/")}|随:${pool.randomElements.map((e) => ELEMENT_LABELS[e]).join("/")}]`
    : "";
  spawnCenterBanner(app.fx, {
    title: `${STAGE_MAPS[app.activeMapId].name}（${DIFFICULTIES[app.activeDifficultyId].name}）· 第 ${wave.waveNumber} 波`,
    subtitle: `编队上限 ${app.enhancements.commandLimit} · 初始水晶 ${app.crystalState.crystals} · 每波轻推 ×${app.enhancements.nudgesPerWave}${poolNote}`,
    accentColor: STAGE_MAPS[app.activeMapId].accentColor,
    duration: pool.usedSelection ? 3.2 : 2.5,
  });
}

function syncBgm(app: AppState): void {
  const wave = getCurrentWave(app.run);
  const resolved = resolveBgmTrack({
    screen: app.screen,
    mapId: app.activeMapId,
    phase: app.run.phase,
    isBossWave: wave.isBossWave === true,
    paused: app.paused,
  });
  app.bgm.setTrack(resolved.track);
  app.bgm.setMood(resolved.mood);
}

function toggleBgmMuted(app: AppState): void {
  const next = !app.bgm.isMuted();
  app.bgm.setMuted(next);
  saveAudioPrefs({ bgmMuted: next, sfxMuted: app.sfx.isMuted() });
  if (!next) {
    syncBgm(app);
    app.bgm.ensureStarted();
  }
  app.sfx.play("ui_tap");
}

function toggleSfxMuted(app: AppState): void {
  const next = !app.sfx.isMuted();
  app.sfx.setMuted(next);
  saveAudioPrefs({ bgmMuted: app.bgm.isMuted(), sfxMuted: next });
  if (!next) {
    app.sfx.play("ui_tap");
  }
}

function unlockAudio(app: AppState): void {
  void app.sfx.unlock().then(() => {
    syncBgm(app);
    app.bgm.ensureStarted();
  });
}

function returnToStartMenu(app: AppState): void {
  // 若局内中途放弃返回大厅，先结算已完成波次星尘（含无尽追加奖励与成就）
  if (app.screen === "game" && app.runRewardAwarded === null && app.run.waveIndex > 0) {
    settleRunAndPersistMeta(app, false);
  }
  if (app.screen === "game" && app.run.endlessMode && !app.endlessExtraSettled) {
    settleEndlessExtensionAndPersist(app);
  }
  app.screen = "menu";
  app.menuModal = "none";
  app.paused = false;
  app.promotionModalUnitId = null;
  app.hoveredBranchId = null;
  app.hoveredFactionId = null;
  app.hoveredInspectorTarget = null;
  app.hoveredInspectorRect = null;
  app.heldItemModalUnitId = null;
  app.hoveredItemId = null;
  app.ascensionModalUnitId = null;
  app.hoveredAscensionSkillId = null;
  app.hoveredCoreId = null;
  app.hoveredCoreReroll = false;
  app.hoveredCoreSkip = false;
  app.pendingReplaceCoreId = null;
  app.hoveredCoreReplaceIndex = null;
  app.hoveredCoreCancelReplace = false;
  app.hoveredActiveCoreId = null;
  app.hoveredActiveRelicIndex = null;
  app.hoveredEmptyLoadoutKind = null;
  app.shopOpen = false;
  app.modalToast = null;
  app.pendingShopReplaceOfferIndex = null;
  app.hoveredShopReplaceIndex = null;
  app.hoveredShopCancelReplace = false;
  app.hoveredShopIndex = null;
  app.hoveredShopReroll = false;
  app.hoveredShopClose = false;
  app.showOddsPopover = false;
  app.pendingReplaceSlotIndex = null;
  app.dragState = null;
  app.absorbToast = null;
  clearBattleEffects(app.fx);
  app.sfx.play("ui_tap");
}

function triggerSpin(app: AppState): void {
  if (
    app.screen !== "game" ||
    app.run.phase !== "prep" ||
    app.spinningTimer > 0 ||
    app.paused ||
    hasBlockingModal(app)
  ) {
    return;
  }

  const eggCount = app.run.roster.filter((u) => isIncubatingEgg(u)).length;
  const limitCheck = canSpinWithinCommandLimit(app.run.roster.length, app.enhancements, eggCount);
  if (!limitCheck.ok) {
    const combatCount = Math.max(0, app.run.roster.length - eggCount);
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: app.absorbToast ? 220 : 196,
      text: `已超上限（${combatCount}/${app.enhancements.commandLimit}），请先吞噬或放生`,
      color: "#FCA5A5",
      strokeColor: "#7F1D1D",
      size: 16,
      vy: -22,
      duration: 1.4,
    });
    return;
  }

  const useFree = app.freeSpinsAvailable > 0;
  const cost = getEffectiveNextSpinCost(app);
  if (!useFree && app.run.gold < cost) {
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
      y: SLOT_PANEL_RECT.y + 52,
      text: `宝可币不足（需 ${cost} 币）`,
      color: "#FCA5A5",
      size: 18,
      vy: -36,
      duration: 1.1,
    });
    return;
  }

  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
  const effectiveCfg = getEffectiveSlotConfig(app);
  try {
    const mods = computeMetaModifiers(app.metaSave);
    app.pendingSpinOutcome = performRunSpin(app.run, {
      effectiveSlotConfig: effectiveCfg,
      initialAbsorbLv: 1 + coreSummary.initialAbsorbLvDelta,
      freeSpin: useFree,
      maxSpinInflation: DIFFICULTIES[app.activeDifficultyId].maxSpinInflation,
      unlockedFactions: mods.unlockedFactions,
      eggDoubleSummon: coreSummary.eggDoubleSummon,
      eggIncubationWaves: Math.max(1, 2 + coreSummary.eggIncubationDelta),
      eggHatchBonusLv: coreSummary.eggHatchBonusLv,
      eggHatchExtraStatPct: coreSummary.eggHatchExtraStatPct,
      eggUpgradeRarity: coreSummary.eggUpgradeRarity,
      allInDoubleSummonChance: coreSummary.allInDoubleSummonChance,
    });
    if (useFree) {
      app.freeSpinsAvailable -= 1;
    }
    app.spinSeed += 1;
    app.stoppedReelCount = 0;
    app.nudgeAnim = null;
    app.spinningTimer = SLOT_SPIN_TOTAL_SEC;
    app.reelTickAccum = 0;
    app.sfx.play("spin_start");
  } catch (err) {
    console.warn("[Pokespin] performRunSpin failed:", err);
    app.sfx.play("error");
  }
}

function quickStopSpin(app: AppState): void {
  if (app.spinningTimer <= 0 || !app.pendingSpinOutcome) {
    return;
  }
  const bounceTail = SLOT_SPIN_TOTAL_SEC - SLOT_REEL_STOP_TIMES[2];
  if (app.spinningTimer > bounceTail) {
    app.spinningTimer = bounceTail;
    app.stoppedReelCount = 3;
    app.sfx.play("reel_stop", { pitch: 1.08, volume: 0.92 });
  }
}

function finishPendingSpin(app: AppState): void {
  const outcome = app.pendingSpinOutcome;
  app.pendingSpinOutcome = null;
  app.spinningTimer = 0;
  if (!outcome) {
    app.stoppedReelCount = 0;
    return;
  }

  app.run = outcome.run;
  app.nudgeColOffsets = [0, 0, 0];
  const claimed = new Set<string>();
  const fresh = new Set<string>();
  for (const m of outcome.spinResult.matches) {
    claimed.add(getPaylineClaimKey(m, outcome.spinResult.grid, app.nudgeColOffsets));
    fresh.add(m.paylineId);
  }
  app.claimedPaylinesThisSpin = claimed;
  app.latestMatchedPaylineIds = fresh;
  if (app.stoppedReelCount < 3) {
    app.sfx.play("reel_stop");
  }
  app.stoppedReelCount = 0;

  syncFateStoneEvent(app, { type: "spin" });

  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);

  // 幸运蛋巢核心：统计本次转盘出现的蛋图标（joker）数量
  if (coreSummary.eggNestGoldBonus > 0 || coreSummary.eggNestNudgeMaxPerWave > 0) {
    let jokerCells = 0;
    for (const row of outcome.spinResult.grid) {
      for (const sym of row) {
        if (sym === "joker") jokerCells += 1;
      }
    }
    if (jokerCells >= 1 && coreSummary.eggNestGoldBonus > 0) {
      app.run = { ...app.run, gold: app.run.gold + coreSummary.eggNestGoldBonus };
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 74,
        text: `蛋巢见蛋 +${coreSummary.eggNestGoldBonus} 币`,
        color: "#FDE047",
        size: 14,
        vy: -24,
        duration: 1.2,
      });
    }
    if (
      jokerCells >= 2 &&
      coreSummary.eggNestNudgeMaxPerWave > 0 &&
      app.eggNestNudgesThisWave < coreSummary.eggNestNudgeMaxPerWave
    ) {
      app.eggNestNudgesThisWave += 1;
      app.enhancements = {
        ...app.enhancements,
        nudgesRemaining: app.enhancements.nudgesRemaining + 1,
      };
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 98,
        text: "蛋巢双蛋 轻推 +1！",
        color: "#FEF08A",
        size: 14,
        vy: -24,
        duration: 1.3,
      });
    }
  }

  // 蛋黄金蛋黄 / 蛋壳祝福：蛋参与连线时返币
  if (coreSummary.eggMatchGoldBonus > 0) {
    const jokerMatches = outcome.spinResult.matches.filter((m) => m.usedJokerCount > 0).length;
    if (jokerMatches > 0) {
      const bonusGold = jokerMatches * coreSummary.eggMatchGoldBonus;
      app.run = { ...app.run, gold: app.run.gold + bonusGold };
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 122,
        text: `蛋联返币 +${bonusGold} 币`,
        color: "#FDE047",
        size: 14,
        vy: -24,
        duration: 1.2,
      });
    }
  }

  // 连中永动机 & 多线过载阀：单次命中 ≥2 条连线
  if (outcome.spinResult.matches.length >= 2) {
    if (
      coreSummary.multiMatchFullRebateMaxPerWave > 0 &&
      app.spinRebatesThisWave < coreSummary.multiMatchFullRebateMaxPerWave &&
      outcome.spinResult.spinCostPaid > 0
    ) {
      app.spinRebatesThisWave += 1;
      app.run = { ...app.run, gold: app.run.gold + outcome.spinResult.spinCostPaid };
      app.enhancements = {
        ...app.enhancements,
        nudgesRemaining: app.enhancements.nudgesRemaining + 1,
      };
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 146,
        text: `永动机返费 +${outcome.spinResult.spinCostPaid} 币 · 轻推 +1！`,
        color: "#38BDF8",
        size: 14,
        vy: -26,
        duration: 1.5,
      });
    }
    if (coreSummary.multiLineTeamProgress > 0 || coreSummary.multiLineCrystalMaxPerWave > 0) {
      const mods = computeMetaModifiers(app.metaSave);
      if (coreSummary.multiLineTeamProgress > 0) {
        const res = grantTeamSharedProgress(app.run.roster, coreSummary.multiLineTeamProgress, {
          seed: (app.run.runSeed ^ Math.imul(app.run.totalSpins + 7, 313)) >>> 0,
          awakeningLvOverride: mods.awakeningLv,
        });
        app.run = { ...app.run, roster: res.roster };
      }
      let crystalText = "";
      if (
        coreSummary.multiLineCrystalMaxPerWave > 0 &&
        app.multiLineOverclockThisWave < coreSummary.multiLineCrystalMaxPerWave
      ) {
        app.multiLineOverclockThisWave += 1;
        app.crystalState = addCrystals(app.crystalState, 1);
        crystalText = " · 水晶 +1";
      }
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 170,
        text: `多线过载！全队 +${coreSummary.multiLineTeamProgress} 进度${crystalText}`,
        color: "#67E8F9",
        size: 14,
        vy: -26,
        duration: 1.5,
      });
    }
  }

  // 转盘回扣券：每次命中任意连线返币
  if (coreSummary.matchGoldBonus > 0 && outcome.spinResult.matches.length > 0) {
    const rebate = outcome.spinResult.matches.length * coreSummary.matchGoldBonus;
    app.run = { ...app.run, gold: app.run.gold + rebate };
    spawnFloatingText(app.fx, {
      x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
      y: SLOT_PANEL_RECT.y + 192,
      text: `连线回扣 +${rebate} 币`,
      color: "#FDE047",
      size: 13.5,
      vy: -22,
      duration: 1.2,
    });
  }

  if (outcome.summoned.length > 0) {
    app.sfx.play("match", { delayMs: 40 });
    app.sfx.play("summon", { delayMs: 140 });
    const nonEggs = outcome.summoned.filter((u) => !isIncubatingEgg(u));
    if (nonEggs.length > 0) {
      recordUnitsInPokedex(app, nonEggs);
    }
    for (const unit of outcome.summoned) {
      if (isIncubatingEgg(unit)) {
        spawnRingPulse(app.fx, { x: unit.x, y: unit.y - 14, startR: 10, endR: 64, color: "#FACC15", lineWidth: 5, duration: 0.65 });
        spawnFloatingText(app.fx, {
          x: unit.x,
          y: unit.y - 62,
          text: "三联孵蛋！获得神秘宝可梦蛋",
          subText: `${unit.eggWavesRemaining} 波后破壳孵化 ★6V`,
          color: "#FDE047",
          strokeColor: "#18181B",
          size: 16,
          vy: -32,
          duration: 1.9,
        });
      } else {
        const form = getCurrentEvolutionForm(unit);
        spawnSummonEffect(
          app.fx,
          unit.x,
          unit.y,
          unit.element,
          unit.isEggHatched ? `★6V ${form.name}` : form.name,
          RARITY_COLORS[unit.rarity],
        );
        if (unit.rarity === "legendary") {
          triggerScreenShake(app.fx, 0.28, 6, false);
          spawnRingPulse(app.fx, {
            x: unit.x,
            y: unit.y - 16,
            startR: 14,
            endR: 112,
            color: "#FDE047",
            lineWidth: 6,
            duration: 0.85,
          });
          spawnCenterBanner(app.fx, {
            title: "★ 传说降临！",
            subtitle: `召唤了传说宝可梦 · ${form.name}`,
            accentColor: "#F59E0B",
            duration: 2.0,
          });
        }
      }
    }
    syncFateStoneEvent(app, {
      type: "elements_present",
      uniqueElementCount: getUniqueElementCount(app.run.roster),
    });
    focusUnitPage(app, outcome.summoned[outcome.summoned.length - 1].instanceId);
  } else {
    const missRebate = MISS_SPIN_REBATE_GOLD + coreSummary.missRebateBonus;
    app.run = { ...app.run, gold: app.run.gold + missRebate };
    spawnFloatingText(app.fx, {
      x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
      y: SLOT_PANEL_RECT.y + 230,
      text: `未命中连线 · 返还 +${missRebate} 宝可币`,
      subText: "可点击每列 ↓ 轻推补连线",
      color: "#FDE68A",
      size: 16,
      vy: -30,
      duration: 1.4,
    });
  }

  // Slotbound 风格：按累计转动次数触发转盘核心 3 选 1
  const charge = getCoreSpinProgress(app.run.totalSpins, app.coresOfferedCount);
  if (
    charge.ready &&
    (!app.enhancements.pendingCoreChoices || app.enhancements.pendingCoreChoices.length === 0) &&
    app.promotionModalUnitId === null &&
    app.heldItemModalUnitId === null
  ) {
    const coreSeed = (app.run.runSeed ^ Math.imul(app.run.totalSpins + 1, 9973)) >>> 0;
    const mods = computeMetaModifiers(app.metaSave);
    app.enhancements = {
      ...app.enhancements,
      pendingCoreChoices: rollCoreChoices(
        app.enhancements.activeCoreIds,
        coreSeed,
        3,
        mods.coreRarityBoost + Math.floor(app.run.waveIndex / 8) * 0.4,
        mods.unlockedCoreIds,
        app.activeRunElements,
      ),
    };
    app.coresOfferedCount += 1;
    app.crystalState = { ...app.crystalState, coreRerollsUsed: 0 };
    app.hoveredCoreId = null;
    app.hoveredCoreReroll = false;
    app.sfx.play("evolve", { delayMs: 220 });
  }
}

function triggerBuyExtraNudge(app: AppState): void {
  if (
    app.screen !== "game" ||
    app.run.phase !== "prep" ||
    app.spinningTimer > 0 ||
    app.paused ||
    hasBlockingModal(app) ||
    !app.run.lastSpin ||
    app.extraNudgesBoughtThisWave >= MAX_EXTRA_NUDGES_PER_WAVE
  ) {
    return;
  }
  const cost = getExtraNudgeCost(app.extraNudgesBoughtThisWave);
  if (app.run.gold < cost) {
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: SLOT_PANEL_RECT.x + 80,
      y: SLOT_PANEL_RECT.y + 42,
      text: `宝可币不足（需 ${cost} 币）`,
      color: "#FCA5A5",
      size: 15,
      vy: -26,
      duration: 1.1,
    });
    return;
  }
  app.run = { ...app.run, gold: app.run.gold - cost };
  app.extraNudgesBoughtThisWave += 1;
  app.enhancements = {
    ...app.enhancements,
    nudgesRemaining: app.enhancements.nudgesRemaining + 1,
  };
  app.sfx.play("coin");
  spawnFloatingText(app.fx, {
    x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
    y: SLOT_PANEL_RECT.y + 42,
    text: `购买轻推 +1（-${cost} 币）`,
    color: "#FDE047",
    size: 15,
    vy: -26,
    duration: 1.1,
  });
}

function triggerReleaseUnit(app: AppState, unitId: string): void {
  const check = canReleaseUnit(app.run.roster, unitId, app.enhancements.lockedUnitIds);
  const unit = getRosterUnit(app, unitId);
  if (!check.ok || !unit) {
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: unit?.x ?? UNIT_DETAIL_PANEL_RECT.x + 170,
      y: (unit?.y ?? 300) - 54,
      text: check.reason ?? "无法放生该宝可梦",
      color: "#FCA5A5",
      size: 16,
      vy: -28,
      duration: 1.2,
    });
    return;
  }
  const form = getCurrentEvolutionForm(unit);
  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
  const mods = computeMetaModifiers(app.metaSave);
  const res = releaseUnitFromRoster(app.run, unitId, app.enhancements.lockedUnitIds, {
    releaseGoldMultiplier: coreSummary.releaseGoldMultiplier,
    releaseGoldFlatBonus: coreSummary.releaseGoldFlatBonus,
    releaseTopCarryProgress: coreSummary.releaseTopCarryProgress,
    awakeningLvOverride: mods.awakeningLv,
  });
  app.run = res.run;
  if (app.feederId === unitId) app.feederId = null;
  app.pendingReplaceSlotIndex = null;
  app.selectedUnitId = app.run.roster[0]?.instanceId ?? null;
  clampRosterPage(app);
  app.sfx.play("coin");
  spawnFloatingText(app.fx, {
    x: unit.x,
    y: unit.y - 52,
    text: `放生「${form.name}」+${res.goldGained} 币`,
    subText:
      res.boostedUnitId && coreSummary.releaseTopCarryProgress > 0
        ? `炼金献祭！主力 +${coreSummary.releaseTopCarryProgress} 进度`
        : undefined,
    color: "#FDE047",
    size: 16,
    vy: -32,
    duration: 1.4,
  });
}

function triggerColumnNudge(
  app: AppState,
  column: 0 | 1 | 2,
  direction: "up" | "down",
): void {
  if (
    app.screen !== "game" ||
    app.run.phase !== "prep" ||
    app.spinningTimer > 0 ||
    app.paused ||
    hasBlockingModal(app) ||
    !app.run.lastSpin ||
    app.enhancements.nudgesRemaining <= 0
  ) {
    return;
  }

  const eggCount = app.run.roster.filter((u) => isIncubatingEgg(u)).length;
  const limitCheck = canSpinWithinCommandLimit(app.run.roster.length, app.enhancements, eggCount);
  if (!limitCheck.ok) {
    const combatCount = Math.max(0, app.run.roster.length - eggCount);
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: app.absorbToast ? 220 : 196,
      text: `已超上限（${combatCount}/${app.enhancements.commandLimit}），请先吞噬或放生`,
      color: "#FCA5A5",
      strokeColor: "#7F1D1D",
      size: 16,
      vy: -22,
      duration: 1.4,
    });
    return;
  }

  const fallback = getPreferredFallbackElement(app.run.roster);
  const effSlotConfig = getEffectiveSlotConfig(app);
  const nudgeSeed =
    (app.run.runSeed ^
      Math.imul(app.run.waveIndex + 1, 7919) ^
      Math.imul(app.run.totalSpins + 1, 104729) ^
      Math.imul(column + 1, 31337) ^
      Math.imul(app.nudgeColOffsets[column] + 17, 1301) ^
      Math.imul(app.enhancements.nudgesRemaining + 3, 271)) >>>
    0;
  const outcome = performNudge(
    app.enhancements,
    app.run.lastSpin.grid,
    app.run.lastSpin.matches,
    column,
    direction,
    fallback,
    app.claimedPaylinesThisSpin,
    app.nudgeColOffsets,
    { slotConfig: effSlotConfig, seed: nudgeSeed },
  );
  app.nudgeColOffsets = outcome.colOffsets;
  const fresh = new Set<string>();
  for (const m of outcome.newMatches) {
    app.claimedPaylinesThisSpin.add(getPaylineClaimKey(m, outcome.grid, outcome.colOffsets));
    fresh.add(m.paylineId);
  }
  app.latestMatchedPaylineIds = fresh;
  app.enhancements = outcome.state;
  app.run = {
    ...app.run,
    lastSpin: {
      ...app.run.lastSpin,
      grid: outcome.grid,
      matches: outcome.allMatches,
    },
  };

  app.nudgeAnim = {
    column,
    direction,
    elapsed: 0,
    duration: SLOT_NUDGE_ANIM_SEC,
    exitedSymbol: outcome.exitedSymbol ?? null,
  };
  syncFateStoneEvent(app, { type: "nudge" });
  app.sfx.play("reel_stop", { pitch: direction === "up" ? 1.15 : 0.9, volume: 0.78 });

  if (outcome.newMatches.length > 0) {
    const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
    const elements: typeof outcome.newMatches[number]["resolvedElement"][] = [];
    const jokerElementIndices = new Set<number>();
    let eggCount = 0;
    for (const m of outcome.newMatches) {
      if (m.usedJokerCount === 3) {
        eggCount += coreSummary.eggDoubleSummon ? 2 : 1;
      } else {
        const copies = m.usedJokerCount > 0 && coreSummary.eggDoubleSummon ? 2 : 1;
        for (let c = 0; c < copies; c += 1) {
          if (m.usedJokerCount > 0) {
            jokerElementIndices.add(elements.length);
          }
          elements.push(m.resolvedElement);
        }
      }
    }
    const mods = computeMetaModifiers(app.metaSave);
    if (coreSummary.eggMatchGoldBonus > 0) {
      const jokerMatches = outcome.newMatches.filter((m) => m.usedJokerCount > 0).length;
      if (jokerMatches > 0) {
        app.run = { ...app.run, gold: app.run.gold + jokerMatches * coreSummary.eggMatchGoldBonus };
      }
    }
    if (coreSummary.nudgeMatchGoldBonus > 0 || coreSummary.matchGoldBonus > 0) {
      const bonusGold =
        outcome.newMatches.length * (coreSummary.nudgeMatchGoldBonus + coreSummary.matchGoldBonus);
      app.run = { ...app.run, gold: app.run.gold + bonusGold };
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 122,
        text: `连线返币 +${bonusGold} 币`,
        color: "#7DD3FC",
        size: 14,
        vy: -24,
        duration: 1.25,
      });
    }
    const summonRes = summonElementsToRoster(app.run, elements, {
      effectiveSlotConfig: getEffectiveSlotConfig(app),
      initialAbsorbLv: 1 + coreSummary.initialAbsorbLvDelta,
      seedSalt:
        9100 +
        app.enhancements.nudgesRemaining * 17 +
        column * 7 +
        Math.abs(app.nudgeColOffsets[column]) * 53,
      unlockedFactions: mods.unlockedFactions,
      eggCount,
      jokerElementIndices,
      eggIncubationWaves: Math.max(1, 2 + coreSummary.eggIncubationDelta),
      eggHatchBonusLv: coreSummary.eggHatchBonusLv,
      eggHatchExtraStatPct: coreSummary.eggHatchExtraStatPct,
      eggUpgradeRarity: coreSummary.eggUpgradeRarity,
      nudgeUpgradeRarity: coreSummary.nudgeUpgradeRarity,
    });
    app.run = summonRes.run;
    if (
      outcome.newMatches.length >= 2 &&
      (coreSummary.multiLineTeamProgress > 0 || coreSummary.multiLineCrystalMaxPerWave > 0)
    ) {
      if (coreSummary.multiLineTeamProgress > 0) {
        const progRes = grantTeamSharedProgress(app.run.roster, coreSummary.multiLineTeamProgress, {
          seed: (app.run.runSeed ^ Math.imul(app.run.totalSpins + 19, 317)) >>> 0,
          awakeningLvOverride: mods.awakeningLv,
        });
        app.run = { ...app.run, roster: progRes.roster };
      }
      let crystalText = "";
      if (
        coreSummary.multiLineCrystalMaxPerWave > 0 &&
        app.multiLineOverclockThisWave < coreSummary.multiLineCrystalMaxPerWave
      ) {
        app.multiLineOverclockThisWave += 1;
        app.crystalState = addCrystals(app.crystalState, 1);
        crystalText = " · 水晶 +1";
      }
      spawnFloatingText(app.fx, {
        x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
        y: SLOT_PANEL_RECT.y + 146,
        text: `多线过载！全队 +${coreSummary.multiLineTeamProgress} 进度${crystalText}`,
        color: "#67E8F9",
        size: 14,
        vy: -26,
        duration: 1.5,
      });
    }
    const nonEggs = summonRes.summoned.filter((u) => !isIncubatingEgg(u));
    if (nonEggs.length > 0) {
      recordUnitsInPokedex(app, nonEggs);
    }
    app.sfx.play("match", { delayMs: 40 });
    app.sfx.play("summon", { delayMs: 120 });

    for (const unit of summonRes.summoned) {
      if (isIncubatingEgg(unit)) {
        spawnRingPulse(app.fx, { x: unit.x, y: unit.y - 14, startR: 10, endR: 64, color: "#FACC15", lineWidth: 5, duration: 0.65 });
        spawnFloatingText(app.fx, {
          x: unit.x,
          y: unit.y - 62,
          text: "三联孵蛋！获得神秘宝可梦蛋",
          subText: `${unit.eggWavesRemaining} 波后破壳孵化 ★6V`,
          color: "#FDE047",
          strokeColor: "#18181B",
          size: 16,
          vy: -32,
          duration: 1.9,
        });
      } else {
        const form = getCurrentEvolutionForm(unit);
        spawnSummonEffect(
          app.fx,
          unit.x,
          unit.y,
          unit.element,
          unit.isEggHatched ? `★6V ${form.name}` : form.name,
          RARITY_COLORS[unit.rarity],
        );
      }
    }
    syncFateStoneEvent(app, {
      type: "elements_present",
      uniqueElementCount: getUniqueElementCount(app.run.roster),
    });
    focusUnitPage(app, summonRes.summoned[summonRes.summoned.length - 1].instanceId);
  } else {
    spawnFloatingText(app.fx, {
      x: SLOT_PANEL_RECT.x + SLOT_PANEL_RECT.w / 2,
      y: SLOT_PANEL_RECT.y + 42,
      text: `轻推第 ${column + 1} 列`,
      color: "#FDE68A",
      size: 16,
      vy: -26,
      duration: 0.9,
    });
  }
}

function triggerStartWave(app: AppState): void {
  if (
    app.screen !== "game" ||
    app.run.phase !== "prep" ||
    app.spinningTimer > 0 ||
    app.paused ||
    (app.enhancements.pendingCoreChoices && app.enhancements.pendingCoreChoices.length > 0)
  ) {
    return;
  }

  const pendingPromo = findFirstPendingPromotionUnit(app.run);
  if (pendingPromo) {
    app.promotionModalUnitId = pendingPromo.instanceId;
    app.hoveredBranchId = null;
    app.sfx.play("evolve");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: 112,
      text: "请先选择二阶进化流派！",
      color: "#FDE047",
      size: 20,
      vy: -20,
      duration: 1.2,
    });
    return;
  }

  const pendingAwake = findFirstPendingAwakeningUnit(app.run);
  if (pendingAwake) {
    app.heldItemModalUnitId = pendingAwake.instanceId;
    app.hoveredItemId = null;
    app.sfx.play("held_item");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: 112,
      text: "请先选择携带道具！",
      color: "#FDE047",
      size: 20,
      vy: -20,
      duration: 1.2,
    });
    return;
  }

  const pendingAsc = app.run.roster.find(
    (u) => u.pendingAscensionChoices && u.pendingAscensionChoices.length === 3,
  );
  if (pendingAsc) {
    app.ascensionModalUnitId = pendingAsc.instanceId;
    app.hoveredAscensionSkillId = null;
    app.sfx.play("evolve");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: 112,
      text: "请先完成限界突破双属性进阶！",
      color: "#E9D5FF",
      size: 20,
      vy: -20,
      duration: 1.2,
    });
    return;
  }

  const incubatingEggCount = app.run.roster.filter((u) => isIncubatingEgg(u)).length;
  const startCheck = canStartBattleWithinCommandLimit(
    app.run.roster.length,
    app.enhancements,
    incubatingEggCount,
  );
  if (!startCheck.ok) {
    app.sfx.play("error");
    spawnFloatingText(app.fx, {
      x: LOGICAL_WIDTH / 2,
      y: app.absorbToast ? 220 : 178,
      text: startCheck.reason ?? "编队人数不符合开战条件",
      color: "#FCA5A5",
      strokeColor: "#7F1D1D",
      size: 16,
      vy: -22,
      duration: 1.5,
    });
    return;
  }

  app.feederId = null;
  app.dragState = null;
  app.absorbToast = null;
  app.selectedUnitId = null;
  app.fateStonesExpanded = false;
  app.shopOpen = false;
  app.waveBaseHpAtStart = app.run.baseHp;

  const mods = computeMetaModifiers(app.metaSave);
  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
  const fateSummary = summarizeFateStoneRewards(app.enhancements);
  const currentWave = getCurrentWave(app.run);

  syncFateStoneEvent(app, { type: "wave_start" });

  try {
    const goldFurnacePct =
      coreSummary.goldToStatPctPer10 > 0
        ? Math.min(
            coreSummary.goldToStatCapPct > 0 ? coreSummary.goldToStatCapPct : 999,
            Math.floor(app.run.gold / 10) * coreSummary.goldToStatPctPer10,
          )
        : 0;
    const crystalStacks =
      coreSummary.crystalOverdriveCap > 0
        ? Math.min(coreSummary.crystalOverdriveCap, app.crystalState.crystals)
        : 0;
    app.run = startWaveBattle(app.run, {
      teamAtkPct:
        mods.pokedexAtkPct +
        fateSummary.teamAtkPct +
        app.crystalState.bonusTeamAtkPct +
        goldFurnacePct +
        coreSummary.teamAtkPct,
      teamHpPct:
        mods.pokedexHpPct +
        fateSummary.teamHpPct +
        app.crystalState.bonusTeamHpPct +
        goldFurnacePct +
        coreSummary.teamHpPct,
      teamStartMana:
        app.crystalState.bonusStartMana +
        crystalStacks * coreSummary.crystalStartManaPer +
        coreSummary.startManaBonus,
      teamSkillDmgPct:
        crystalStacks * coreSummary.crystalSkillDmgPctPer + coreSummary.skillDmgPctBonus,
      killGoldBonus: coreSummary.killGoldBonus,
      goldMultiplier:
        (mods.goldMultiplier +
          coreSummary.goldClearBonusPct / 100 +
          app.crystalState.bonusGoldPct / 100) *
        DIFFICULTIES[app.activeDifficultyId].goldMultiplier,
      isJudgmentWave: isJudgmentWave(currentWave.waveNumber),
      bossBreachDamage: app.activeDifficultyId === "easy" ? 1 : 2,
      judgmentBreachDamage: app.activeDifficultyId === "easy" ? 1 : 2,
      unlockedFactions: mods.unlockedFactions,
      teamAtkSpeedPct: coreSummary.teamAtkSpeedPct,
      everyNAttacksBonusShot: coreSummary.everyNAttacksBonusShot,
      teamCritRatePct: coreSummary.teamCritRatePct,
      teamCritDmgPct: coreSummary.teamCritDmgPct,
      critManaGain: coreSummary.critManaGain,
      doubleStrikeEveryN: coreSummary.doubleStrikeEveryN,
      startShieldHpPct: coreSummary.startShieldHpPct,
      shieldedAtkPct: coreSummary.shieldedAtkPct,
      thornsReflectPct: coreSummary.thornsReflectPct,
      thornsManaGain: coreSummary.thornsManaGain,
      shieldNovaBurst: coreSummary.shieldNovaBurst,
    });
    const wave = getCurrentWave(app.run);
    const judgment = isJudgmentWave(wave.waveNumber);
    app.sfx.play("wave_start");
    spawnCenterBanner(app.fx, {
      title: judgment
        ? `审判波！第 ${wave.waveNumber} 波 · ${wave.title}`
        : `第 ${wave.waveNumber} 波 · ${wave.title}`,
      subtitle: judgment
        ? "高压混编狂潮！守住即可获得大量星尘"
        : wave.isBossWave
          ? "高能警报！终局强敌降临"
          : `自动防御开始（${app.battleSpeed}x）`,
      accentColor: judgment || wave.isBossWave ? "#C026D3" : "#EF4444",
      duration: 2.2,
    });
  } catch (err) {
    console.warn("[Pokespin] startWaveBattle failed:", err);
    app.sfx.play("error");
  }
}

function executeAbsorb(
  app: AppState,
  feederId: string,
  targetId: string,
  replaceSlotIndex?: number,
): void {
  if (app.run.phase !== "prep" || app.spinningTimer > 0) {
    app.sfx.play("error");
    return;
  }

  const lockCheck = canAbsorbWithLock(app.enhancements, feederId, targetId);
  if (!lockCheck.ok) {
    app.sfx.play("error");
    const feeder = getRosterUnit(app, feederId);
    spawnFloatingText(app.fx, {
      x: feeder?.x ?? LOGICAL_WIDTH / 2,
      y: (feeder?.y ?? 300) - 54,
      text: lockCheck.reason ?? "已锁定防误吞，请先解锁",
      color: "#FCA5A5",
      size: 16,
      vy: -28,
      duration: 1.25,
    });
    return;
  }

  const feederBefore = getRosterUnit(app, feederId);
  const targetBefore = getRosterUnit(app, targetId);
  if (!feederBefore || !targetBefore) {
    app.feederId = null;
    app.sfx.play("error");
    return;
  }

  const mods = computeMetaModifiers(app.metaSave);
  const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
  try {
    const outcome = performRunAbsorb(app.run, feederId, targetId, {
      replaceSlotIndex,
      sameElementBonusOverride: getCombinedSameElementBonus(app),
      awakeningLvOverride: mods.awakeningLv,
      unlockedFactions: mods.unlockedFactions,
      sharedTrainingBonus: app.crystalState.bonusSharedTraining,
      absorbGainBonusPct: coreSummary.absorbGainBonusPct,
      absorbExtraImprintChance: coreSummary.absorbExtraImprintChance,
    });
    app.run = outcome.run;
    const { details } = outcome;

    app.feederId = null;
    app.pendingReplaceSlotIndex = null;
    app.selectedUnitId = details.updatedTarget.instanceId;
    focusUnitPage(app, details.updatedTarget.instanceId);
    clampRosterPage(app);

    app.absorbToast = {
      result: details,
      remainingSec: ABSORB_TOAST_DURATION_SEC,
    };

    const evolvedName =
      details.evolvedToStage !== null
        ? getCurrentEvolutionForm(details.updatedTarget).name
        : undefined;

    spawnAbsorbEffect(
      app.fx,
      feederBefore.x,
      feederBefore.y,
      targetBefore.x,
      targetBefore.y,
      details.absorbLvGained,
      evolvedName,
    );

    recordUnitsInPokedex(app, [details.updatedTarget]);
    syncFateStoneEvent(app, {
      type: "absorb",
      sameElement: details.sameElementBonusApplied,
    });
    if (details.evolvedToStage !== null) {
      syncFateStoneEvent(app, { type: "evolve", stage: details.evolvedToStage });
    }
    syncFateStoneEvent(app, {
      type: "elements_present",
      uniqueElementCount: getUniqueElementCount(app.run.roster),
    });

    app.sfx.play("absorb");
    app.sfx.play("imprint", { delayMs: 110 });
    if (details.evolvedToStage !== null) {
      app.sfx.play("evolve", { delayMs: 220 });
    }

    const lbLv = getLimitBreakLvForRarity(details.updatedTarget.rarity);
    if (
      targetBefore.absorbLv < lbLv &&
      details.updatedTarget.absorbLv >= lbLv
    ) {
      const formName = getCurrentEvolutionForm(details.updatedTarget).name;
      triggerScreenShake(app.fx, 0.28, 6, false);
      spawnRingPulse(app.fx, {
        x: details.updatedTarget.x,
        y: details.updatedTarget.y - 16,
        startR: 12,
        endR: 108,
        color: "#F59E0B",
        lineWidth: 6,
        duration: 0.85,
      });
      spawnCenterBanner(app.fx, {
        title: `★ 突破限界！${formName}`,
        subtitle: `Lv.${lbLv} 觉醒：攻血 ×1.50 · 技能蓝耗 -15`,
        accentColor: "#F59E0B",
        duration: 2.2,
      });
      app.sfx.play("evolve", { delayMs: 240 });
    }

    if (
      details.updatedTarget.pendingPromotionChoices &&
      details.updatedTarget.pendingPromotionChoices.length === 2
    ) {
      app.promotionModalUnitId = details.updatedTarget.instanceId;
      app.sfx.play("evolve", { delayMs: 260 });
    } else if (details.awakenedHeldItemChoices !== null) {
      app.heldItemModalUnitId = details.updatedTarget.instanceId;
      app.hoveredItemId = null;
      app.sfx.play("held_item", { delayMs: 260 });
    } else if (details.ascensionUnlocked && app.ascensionModalUnitId === null) {
      app.ascensionModalUnitId = details.updatedTarget.instanceId;
      app.hoveredAscensionSkillId = null;
      app.sfx.play("evolve", { delayMs: 260 });
    }
  } catch (err) {
    console.warn("[Pokespin] performRunAbsorb failed:", err);
    app.sfx.play("error");
  }
}

function selectCoreChoice(app: AppState, coreId: string, replaceIndex?: number): void {
  const def = getCoreDef(coreId);
  const mods = computeMetaModifiers(app.metaSave);
  const res = equipOrReplaceCore(app.enhancements, coreId, replaceIndex, mods.maxActiveCores);
  if (res.needsReplace) {
    app.pendingReplaceCoreId = coreId;
    app.hoveredCoreReplaceIndex = null;
    app.hoveredCoreCancelReplace = false;
    app.sfx.play("ui_tap");
    return;
  }
  if (!res.ok) {
    app.sfx.play("error");
    return;
  }

  app.enhancements = res.state;
  app.pendingReplaceCoreId = null;
  app.hoveredCoreReplaceIndex = null;
  app.hoveredCoreCancelReplace = false;
  app.hoveredCoreId = null;
  app.hoveredCoreReroll = false;
  app.hoveredCoreSkip = false;
  app.crystalState = { ...app.crystalState, coreRerollsUsed: 0 };
  app.sfx.play("held_item");

  const replacedDef = res.replacedCoreId ? getCoreDef(res.replacedCoreId) : undefined;
  spawnFloatingText(app.fx, {
    x: LOGICAL_WIDTH / 2,
    y: 120,
    text: replacedDef
      ? `替换核心「${replacedDef.name}」→「${def?.name ?? coreId}」!`
      : `装备核心「${def?.name ?? coreId}」!`,
    subText: def?.description,
    color: "#FDE047",
    size: 21,
    vy: -24,
    duration: 1.75,
  });

  // 若波次结算同时孵化出待选择流派的 ★6V 宝可梦，选完核心后立刻弹出二选一
  if (app.promotionModalUnitId === null) {
    const pendingPromo = app.run.roster.find(
      (u) => u.pendingPromotionChoices && u.pendingPromotionChoices.length === 2,
    );
    if (pendingPromo) {
      app.promotionModalUnitId = pendingPromo.instanceId;
    }
  }
}

function buildCrystalBonusSummary(state: CrystalRunState, maxRelics: number): string {
  const parts: string[] = [];
  if (state.bonusTeamAtkPct > 0) parts.push(`攻击 +${state.bonusTeamAtkPct}%`);
  if (state.bonusTeamHpPct > 0) parts.push(`生命 +${state.bonusTeamHpPct}%`);
  if (state.bonusStartMana > 0) parts.push(`初始蓝 +${state.bonusStartMana}`);
  if (state.bonusSharedTraining > 0) parts.push(`陪练 +${state.bonusSharedTraining}`);
  if (state.bonusGoldPct > 0) parts.push(`金币 +${state.bonusGoldPct}%`);
  return parts.length > 0
    ? `已装备 ${state.equippedRelics.length}/${maxRelics} · 加成：${parts.join(" · ")}`
    : `宝物槽 0/${maxRelics} · 波次通关/试炼达成可获水晶，每波自动刷新货架`;
}

function triggerCoreReroll(app: AppState): void {
  const mods = computeMetaModifiers(app.metaSave);
  const seed =
    (app.run.runSeed ^
      Math.imul(app.run.waveIndex + 1, 9973) ^
      Math.imul(app.crystalState.coreRerollsUsed + 1, 1301) ^
      Math.floor(app.timeSec * 100)) >>>
    0;
  const res = rerollPendingCoreChoices(
    app.crystalState,
    app.enhancements,
    seed,
    mods.coreRarityBoost + Math.floor(app.run.waveIndex / 8) * 0.4,
    mods.unlockedCoreIds,
    app.activeRunElements,
  );
  if (!res.ok) {
    app.sfx.play("error");
    showModalToast(app, res.reason ?? "秘境水晶不足", "error", 2.0);
    return;
  }
  app.crystalState = res.crystalState;
  app.enhancements = res.enhancements;
  app.hoveredCoreId = null;
  app.sfx.play("spin_start", { pitch: 1.15, volume: 0.78 });
  showModalToast(app, `消耗 ${res.costPaid} 水晶 · 已刷新核心选项！`, "info", 1.8);
}

function triggerShopReroll(app: AppState): void {
  const seed =
    (app.run.runSeed ^
      Math.imul(app.run.waveIndex + 1, 4099) ^
      Math.imul(app.crystalState.shopRerollsUsed + 1, 2081) ^
      Math.floor(app.timeSec * 100)) >>>
    0;
  const res = rerollCrystalShop(app.crystalState, seed);
  if (!res.ok) {
    app.sfx.play("error");
    showModalToast(app, res.reason ?? "秘境水晶不足", "error", 2.0);
    return;
  }
  app.crystalState = res.state;
  app.sfx.play("spin_start", { pitch: 1.2, volume: 0.72 });
  showModalToast(app, `已消耗 ${CRYSTAL_SHOP_REROLL_COST} 水晶刷新货架`, "info", 1.6);
}

function pickCrystalTargetUnit(app: AppState): UnitInstance | null {
  const selected = getRosterUnit(app, app.selectedUnitId);
  if (selected && selected.alive && !isIncubatingEgg(selected)) {
    return selected;
  }
  const candidates = app.run.roster.filter((u) => u.alive && !isIncubatingEgg(u));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.absorbLv - a.absorbLv);
  return candidates[0];
}

function triggerBuyCrystalShopOffer(
  app: AppState,
  offerIndex: number,
  replaceRelicIndex?: number,
): void {
  const offer = app.crystalState.shopOffers[offerIndex];
  if (!offer || offer.purchased) return;
  const itemDef = CRYSTAL_SHOP_ITEMS[offer.itemId];
  if (!itemDef) return;

  // 前置校验：避免玩家浪费水晶购买当前无效的道具
  if (offer.itemId === "full_restore" && app.run.baseHp >= app.run.maxBaseHp) {
    app.sfx.play("error");
    showModalToast(app, "道馆生命已满，无需使用急救包", "error", 2.2);
    return;
  }
  const needsUnit = offer.itemId === "rare_candy" || offer.itemId === "tm_disc";
  const targetUnit = needsUnit ? pickCrystalTargetUnit(app) : null;
  if (needsUnit && !targetUnit) {
    app.sfx.play("error");
    showModalToast(app, "当前没有可强化的宝可梦", "error", 2.2);
    return;
  }

  const mods = computeMetaModifiers(app.metaSave);
  const res = purchaseCrystalShopOffer(
    app.crystalState,
    offerIndex,
    replaceRelicIndex,
    mods.maxCrystalRelics,
  );
  if (res.needsReplace) {
    app.pendingShopReplaceOfferIndex = offerIndex;
    app.hoveredShopReplaceIndex = null;
    app.hoveredShopCancelReplace = false;
    app.sfx.play("ui_tap");
    return;
  }
  if (!res.ok || !res.itemId) {
    app.sfx.play("error");
    showModalToast(app, res.reason ?? "购买失败", "error", 2.2);
    return;
  }

  app.pendingShopReplaceOfferIndex = null;
  app.hoveredShopReplaceIndex = null;
  app.hoveredShopCancelReplace = false;
  app.crystalState = res.state;
  const replacedName = res.replacedItemId ? CRYSTAL_SHOP_ITEMS[res.replacedItemId]?.name : undefined;
  let feedbackText = replacedName
    ? `替换宝物「${replacedName}」→「${itemDef.name}」！`
    : `购入「${itemDef.name}」！`;
  let feedbackSub = itemDef.shortTag;

  switch (res.itemId) {
    case "master_lever":
      app.enhancements = {
        ...app.enhancements,
        nudgesRemaining: app.enhancements.nudgesRemaining + 2,
      };
      break;
    case "full_restore":
      app.run = {
        ...app.run,
        baseHp: Math.min(app.run.maxBaseHp, app.run.baseHp + 1),
      };
      break;
    case "big_nugget":
      app.run = { ...app.run, gold: app.run.gold + 28 };
      break;
    case "egg_incubator": {
      const eggOutcome = summonElementsToRoster(app.run, [], {
        eggCount: 1,
        seedSalt: 9300 + app.run.totalSpins + offerIndex * 19,
        unlockedFactions: mods.unlockedFactions,
      });
      app.run = eggOutcome.run;
      const egg = eggOutcome.summoned[0];
      if (egg) {
        focusUnitPage(app, egg.instanceId);
        if (!isIncubatingEgg(egg)) {
          recordUnitsInPokedex(app, [egg]);
          feedbackSub = "终局压哨破壳 ★6V！";
          if (egg.pendingPromotionChoices && egg.pendingPromotionChoices.length === 2) {
            app.shopOpen = false;
            app.promotionModalUnitId = egg.instanceId;
          }
        }
      }
      break;
    }
    case "rare_candy": {
      if (targetUnit) {
        const seed = (app.run.runSeed ^ Math.imul(targetUnit.absorbLv + 7, 3571)) >>> 0;
        const lvRes = grantDirectAbsorbLevels(app.run.roster, targetUnit.instanceId, 2, {
          seed,
          awakeningLvOverride: mods.awakeningLv,
        });
        app.run = { ...app.run, roster: lvRes.roster };
        recordUnitsInPokedex(app, [lvRes.updatedUnit]);
        const form = getCurrentEvolutionForm(lvRes.updatedUnit);
        feedbackSub = `${form.name} 升至 LV.${lvRes.updatedUnit.absorbLv}`;
        if (lvRes.promotionUnlocked && app.promotionModalUnitId === null) {
          app.shopOpen = false;
          app.promotionModalUnitId = lvRes.updatedUnit.instanceId;
        } else if (lvRes.awakenedHeldItemChoices && app.heldItemModalUnitId === null) {
          app.shopOpen = false;
          app.heldItemModalUnitId = lvRes.updatedUnit.instanceId;
        } else if (lvRes.ascensionUnlocked && app.ascensionModalUnitId === null) {
          app.shopOpen = false;
          app.ascensionModalUnitId = lvRes.updatedUnit.instanceId;
          app.hoveredAscensionSkillId = null;
        }
      }
      break;
    }
    case "tm_disc": {
      if (targetUnit) {
        const seed = (app.run.runSeed ^ Math.imul(targetUnit.absorbLv + 13, 4723)) >>> 0;
        const tmRes = upgradeUnitLowestImprintOrLevel(app.run.roster, targetUnit.instanceId, {
          seed,
          awakeningLvOverride: mods.awakeningLv,
        });
        app.run = { ...app.run, roster: tmRes.roster };
        recordUnitsInPokedex(app, [tmRes.updatedUnit]);
        const form = getCurrentEvolutionForm(tmRes.updatedUnit);
        feedbackSub =
          tmRes.fallbackLevelsGained > 0
            ? `${form.name} 无可升刻印，改为 +${tmRes.fallbackLevelsGained} LV`
            : `${form.name} 刻印升至 Lv.${tmRes.newImprintLevel}`;
        if (tmRes.promotionUnlocked && app.promotionModalUnitId === null) {
          app.shopOpen = false;
          app.promotionModalUnitId = tmRes.updatedUnit.instanceId;
        } else if (tmRes.awakenedHeldItemChoices && app.heldItemModalUnitId === null) {
          app.shopOpen = false;
          app.heldItemModalUnitId = tmRes.updatedUnit.instanceId;
        } else if (tmRes.ascensionUnlocked && app.ascensionModalUnitId === null) {
          app.shopOpen = false;
          app.ascensionModalUnitId = tmRes.updatedUnit.instanceId;
          app.hoveredAscensionSkillId = null;
        }
      }
      break;
    }
    default:
      // passive items already accumulated in purchaseCrystalShopOffer
      break;
  }

  app.sfx.play(res.itemId === "big_nugget" ? "coin" : "held_item");
  if (app.shopOpen) {
    showModalToast(app, `${feedbackText}（${feedbackSub}）`, "info", 2.0);
  }
  spawnFloatingText(app.fx, {
    x: LOGICAL_WIDTH / 2,
    y: 118,
    text: feedbackText,
    subText: feedbackSub,
    color: "#7DD3FC",
    strokeColor: "#0C4A6E",
    size: 18,
    vy: -24,
    duration: 1.55,
  });
}

function selectHeldItemChoice(app: AppState, unitId: string, itemId: HeldItemId): void {
  try {
    app.run = chooseRunHeldItem(app.run, unitId, itemId);
    app.heldItemModalUnitId = null;
    app.hoveredItemId = null;
    app.sfx.play("held_item");

    const unit = getRosterUnit(app, unitId);
    const itemName = HELD_ITEMS[itemId].name;
    if (unit) {
      spawnHeldItemAwakeningEffect(app.fx, unit.x, unit.y, itemName);
      if (unit.pendingAscensionChoices && unit.pendingAscensionChoices.length === 3) {
        app.ascensionModalUnitId = unit.instanceId;
        app.hoveredAscensionSkillId = null;
      }
    }
  } catch (err) {
    console.warn("[Pokespin] chooseRunHeldItem failed:", err);
    app.sfx.play("error");
  }
}

function handleUnitSelection(app: AppState, unitId: string): void {
  const clicked = getRosterUnit(app, unitId);
  if (!clicked) return;

  if (app.feederId === unitId) {
    app.feederId = null;
    app.pendingReplaceSlotIndex = null;
    app.sfx.play("ui_cancel");
    return;
  }

  app.selectedUnitId = unitId;
  app.pendingReplaceSlotIndex = null;
  focusUnitPage(app, unitId);
  app.sfx.play("ui_tap");
}

function handleBattleEvents(app: AppState, events: readonly BattleEvent[]): void {
  const battle = app.run.battle;
  const findUnitPos = (id: string): { x: number; y: number } | null => {
    if (!battle) return null;
    const u = battle.units.find((item) => item.instanceId === id);
    if (u) return { x: u.x, y: u.y };
    const e = battle.enemies.find((item) => item.instanceId === id);
    if (e) return { x: e.x, y: e.y };
    return null;
  };

  for (const ev of events) {
    switch (ev.type) {
      case "attack_cast": {
        const isSkill = ev.isSkill === true;
        spawnSkillCastAnim(app.fx, {
          speciesId: ev.speciesId,
          evolutionStage: ev.evolutionStage,
          element: ev.element,
          fromX: ev.fromX,
          fromY: ev.fromY,
          toX: ev.toX,
          toY: ev.toY,
          isRanged: ev.isRanged,
          isAoe: ev.isAoe,
          isCrit: ev.isCrit,
          isSkill,
        });
        if (isSkill) {
          if (!document.hidden && app.timeSec - app.lastSkillSfxSec >= 0.18) {
            app.lastSkillSfxSec = app.timeSec;
            app.sfx.play(ev.team === "ally" ? "skill_cast" : "summon", {
              pitch: ev.team === "ally" ? 1.0 : 0.85,
              volume: 0.65,
            });
          }
          const battleUnit = app.run.battle?.units.find((u) => u.instanceId === ev.sourceId);
          let moveLabel = battleUnit?.branchSkillName;
          if (!moveLabel) {
            const spec = getSpeciesSkillVfx(ev.speciesId);
            if (spec?.moveName) {
              const parts = spec.moveName.split("/").map((p) => p.trim()).filter(Boolean);
              const stageIdx = Math.max(0, Math.min(parts.length - 1, (ev.evolutionStage ?? 1) - 1));
              moveLabel = parts[stageIdx] ?? spec.moveName;
            }
          }
          if (moveLabel) {
            spawnFloatingText(app.fx, {
              x: ev.fromX,
              y: ev.fromY - 62,
              text: `「${moveLabel}!」`,
              color: ev.team === "enemy" ? "#F0ABFC" : "#7DD3FC",
              strokeColor: "#18181B",
              size: 14,
              vy: -36,
              duration: 0.9,
            });
          }
        }
        break;
      }

      case "enemy_spawned": {
        const spawnedArch = ENEMY_ARCHETYPES[ev.enemyId];
        const isBoss = spawnedArch?.isBoss === true;
        const bossAccent = spawnedArch?.colorHex ?? "#C026D3";
        spawnRingPulse(app.fx, {
          x: ev.x,
          y: ev.y - 16,
          startR: 12,
          endR: isBoss ? 98 : 44,
          color: isBoss ? bossAccent : "#94A3B8",
          lineWidth: isBoss ? 7 : 3.5,
          duration: isBoss ? 0.78 : 0.35,
        });
        if (isBoss) {
          triggerScreenShake(app.fx, 0.35, 6, false);
          spawnCenterBanner(app.fx, {
            title: `警告 · ${spawnedArch?.name ?? "首领宝可梦"}降临！`,
            subtitle: "集中火力守住道馆防线",
            accentColor: bossAccent,
            duration: 2.3,
          });
        }
        break;
      }

      case "damage": {
        const isAllyHit = ev.team === "enemy";
        const jitterX = Math.sin(app.timeSec * 37 + ev.x * 0.13) * 22;
        if (isAllyHit) {
          const text = ev.amount === 0 ? "护盾吸收" : `-${ev.amount}`;
          spawnFloatingText(app.fx, {
            x: ev.x + jitterX,
            y: ev.y - 46,
            text,
            color: ev.amount === 0 ? "#7DD3FC" : "#FCA5A5",
            size: ev.amount === 0 ? 15 : 18,
            vy: -48,
            duration: 0.75,
            mergeKey: ev.amount > 0 ? `e:${ev.targetId}` : undefined,
            numericValue: ev.amount > 0 ? ev.amount : undefined,
            prefix: "-",
          });
        } else {
          const isSuper = ev.effectiveness > 1.05;
          const isResist = ev.effectiveness < 0.95;
          const isCrit = ev.isCrit === true;
          if (app.battleSpeed >= 4 && !isCrit && !isSuper && ev.amount < 15) {
            break;
          }
          const text = isCrit ? `暴击 -${ev.amount}!` : `-${ev.amount}`;
          const subText = isSuper ? "克制" : isResist ? "微弱" : undefined;
          const color = isCrit
            ? "#FDE047"
            : isSuper
              ? "#FB923C"
              : isResist
                ? "#CBD5E1"
                : "#FFFDF5";

          spawnFloatingText(app.fx, {
            x: ev.x + jitterX,
            y: ev.y - 50,
            text,
            subText,
            color,
            size: isCrit ? 24 : isSuper ? 21 : 17,
            vy: isCrit ? -72 : -54,
            duration: isCrit ? 0.95 : 0.76,
            mergeKey: isCrit ? undefined : `a:${ev.targetId}`,
            numericValue: isCrit ? undefined : ev.amount,
            prefix: "-",
          });

          if (ev.isAoe) {
            spawnRingPulse(app.fx, {
              x: ev.x,
              y: ev.y - 16,
              startR: 10,
              endR: 56,
              color: "#FB923C",
              lineWidth: 4,
              duration: 0.3,
            });
          }

          if (!document.hidden && app.timeSec - app.lastHitSfxSec >= HIT_SFX_THROTTLE_SEC) {
            app.lastHitSfxSec = app.timeSec;
            app.sfx.play(isCrit ? "crit" : "hit", { volume: isCrit ? 0.85 : 0.55 });
          }
        }
        break;
      }

      case "imprint_proc": {
        const src = findUnitPos(ev.sourceId);
        const dst = findUnitPos(ev.targetId);
        const tx = dst?.x ?? src?.x ?? LOGICAL_WIDTH / 2;
        const ty = dst?.y ?? src?.y ?? LOGICAL_HEIGHT / 2;

        if (ev.effect === "burn") {
          spawnRingPulse(app.fx, { x: tx, y: ty - 14, startR: 8, endR: 38, color: "#F97316", lineWidth: 3.5, duration: 0.3 });
          spawnFloatingText(app.fx, { x: tx, y: ty - 70, text: "灼烧", color: "#FB923C", size: 13, vy: -32, duration: 0.65 });
        } else if (ev.effect === "slow") {
          spawnRingPulse(app.fx, { x: tx, y: ty - 10, startR: 10, endR: 42, color: "#38BDF8", lineWidth: 3.5, duration: 0.32 });
          spawnFloatingText(app.fx, { x: tx, y: ty - 70, text: "减速", color: "#7DD3FC", size: 13, vy: -32, duration: 0.65 });
        } else if (ev.effect === "stun_chain") {
          if (src && dst) {
            spawnEnergyBeam(app.fx, {
              fromX: src.x,
              fromY: src.y - 24,
              toX: dst.x,
              toY: dst.y - 24,
              color: "#FACC15",
              duration: 0.25,
              jagged: true,
            });
          }
          spawnFloatingText(app.fx, { x: tx, y: ty - 72, text: "麻痹!", color: "#FDE047", size: 14, vy: -34, duration: 0.7 });
        } else if (ev.effect === "lifesteal") {
          spawnRingPulse(app.fx, { x: tx, y: ty - 16, startR: 8, endR: 36, color: "#22C55E", lineWidth: 3.5, duration: 0.32 });
          spawnFloatingText(app.fx, { x: tx, y: ty - 68, text: "吸血+", color: "#86EFAC", size: 13, vy: -32, duration: 0.65 });
        } else if (ev.effect === "aoe_blast") {
          spawnRingPulse(app.fx, { x: tx, y: ty - 16, startR: 14, endR: 92, color: "#EF4444", lineWidth: 6, duration: 0.38 });
        } else if (ev.effect === "execute") {
          spawnRingPulse(app.fx, { x: tx, y: ty - 18, startR: 12, endR: 64, color: "#A855F7", lineWidth: 6, duration: 0.4 });
          spawnFloatingText(app.fx, { x: tx, y: ty - 74, text: "处决!", color: "#E879F9", size: 19, vy: -42, duration: 0.85 });
        }
        break;
      }

      case "enemy_killed": {
        spawnRingPulse(app.fx, {
          x: ev.x,
          y: ev.y - 16,
          startR: 10,
          endR: 54,
          color: "#FDE047",
          lineWidth: 4.5,
          duration: 0.36,
        });
        spawnFloatingText(app.fx, {
          x: ev.x,
          y: ev.y - 26,
          text: `+${ev.goldReward} 币`,
          color: "#FDE047",
          size: 16,
          vy: -46,
          duration: 0.9,
        });
        if (!document.hidden && app.timeSec - app.lastKoSfxSec >= KO_SFX_THROTTLE_SEC) {
          app.lastKoSfxSec = app.timeSec;
          app.sfx.play("ko", { volume: 0.65 });
          app.sfx.play("coin", { volume: 0.45, delayMs: 60 });
        }
        break;
      }

      case "unit_killed": {
        spawnRingPulse(app.fx, {
          x: ev.x,
          y: ev.y - 16,
          startR: 12,
          endR: 56,
          color: "#EF4444",
          lineWidth: 5,
          duration: 0.48,
        });
        spawnFloatingText(app.fx, {
          x: ev.x,
          y: ev.y - 46,
          text: "倒下!",
          color: "#FCA5A5",
          size: 20,
          vy: -40,
          duration: 1.0,
        });
        if (!document.hidden) {
          app.sfx.play("ko", { volume: 0.8 });
        }
        break;
      }

      case "ascension_proc": {
        if (app.battleSpeed < 4 || ev.effectKind !== "execute_strike") {
          spawnAscensionProcEffect(app.fx, {
            skillType: ev.skillType,
            skillName: ev.skillName,
            fromX: ev.fromX,
            fromY: ev.fromY,
            toX: ev.toX,
            toY: ev.toY,
          });
        }
        break;
      }

      case "base_breached": {
        if (ev.isWipeSummary) {
          triggerScreenShake(app.fx, 0.45, 11, true);
          const totalLeaked = ev.totalWaveLeaked ?? 1;
          const bossNote = (ev.totalWaveBossLeaked ?? 0) > 0 ? "（含 Boss）" : "";
          spawnFloatingText(app.fx, {
            x: LOGICAL_WIDTH / 2,
            y: 270,
            text: `全员阵亡！漏怪 ${totalLeaked} 只${bossNote} · 本波共扣 ${ev.totalWaveDamage ?? ev.damage} 血`,
            color: "#FCA5A5",
            strokeColor: "#7F1D1D",
            size: 22,
            vy: -24,
            duration: 2.1,
          });
          if (!document.hidden) {
            app.sfx.play("error", { volume: 1.0 });
          }
        } else if (ev.damage > 0) {
          triggerScreenShake(app.fx, 0.34, 9, true);
          spawnFloatingText(app.fx, {
            x: BATTLEFIELD_BOUNDS.minX + 92,
            y: 340,
            text: `-${ev.damage} 道馆生命（本波漏 ${ev.totalWaveLeaked ?? 1} 只）`,
            color: "#FCA5A5",
            strokeColor: "#7F1D1D",
            size: 22,
            vy: -44,
            duration: 1.35,
          });
          if (!document.hidden) {
            app.sfx.play("error", { volume: 0.95 });
          }
        } else {
          triggerScreenShake(app.fx, 0.16, 4, false);
          spawnFloatingText(app.fx, {
            x: BATTLEFIELD_BOUNDS.minX + 92,
            y: 340,
            text: `漏怪 ×${ev.totalWaveLeaked ?? 1}（本波已扣 ${ev.totalWaveDamage ?? 1} 血）`,
            color: "#FDBA74",
            strokeColor: "#7C2D12",
            size: 16,
            vy: -36,
            duration: 1.1,
          });
        }
        break;
      }

      case "boss_telegraph": {
        spawnRingPulse(app.fx, {
          x: ev.x,
          y: ev.y - 16,
          startR: 20,
          endR: 112,
          color: "#EF4444",
          lineWidth: 6,
          duration: ev.duration,
        });
        spawnFloatingText(app.fx, {
          x: ev.x,
          y: ev.y - 84,
          text: `⚠ ${ENEMY_ARCHETYPES[ev.enemyId]?.name ?? "Boss"} 蓄力大招！`,
          color: "#FCA5A5",
          strokeColor: "#7F1D1D",
          size: 18,
          vy: -24,
          duration: ev.duration,
        });
        triggerScreenShake(app.fx, 0.25, 4, false);
        if (!document.hidden) {
          app.sfx.play("error", { pitch: 0.72, volume: 0.7 });
        }
        break;
      }

      case "wave_cleared": {
        const hpLost = app.run.baseHp < app.waveBaseHpAtStart;
        if (isJudgmentWave(ev.waveNumber)) {
          app.clearedJudgment = true;
        }
        syncFateStoneEvent(app, { type: "wave_cleared", hpLost });
        app.enhancements = resetWaveNudges(app.enhancements);
        app.claimedPaylinesThisSpin = new Set();
        app.nudgeColOffsets = [0, 0, 0];
        app.latestMatchedPaylineIds = new Set();
        app.extraNudgesBoughtThisWave = 0;
        app.eggNestNudgesThisWave = 0;
        app.spinRebatesThisWave = 0;
        app.multiLineOverclockThisWave = 0;

        // 计算本波输出 MVP（优先使用事件快照，修复 1–9 波因 battle 已清空导致读空的问题）
        let mvpLabel = "";
        let mvpId = ev.mvpUnitId ?? "";
        let mvpDmg = ev.mvpDamage ?? 0;
        if (!mvpId && app.run.battle?.unitDamageDealt) {
          for (const [id, dmg] of Object.entries(app.run.battle.unitDamageDealt)) {
            if (id === "burn") continue;
            if (dmg > mvpDmg) {
              mvpDmg = dmg;
              mvpId = id;
            }
          }
        }
        const mvpUnit = mvpId ? getRosterUnit(app, mvpId) : null;
        if (mvpUnit && mvpDmg > 0) {
          mvpLabel = `${getCurrentEvolutionForm(mvpUnit).name}（输出 ${mvpDmg}）`;
        }
        app.lastWaveMvpLabel = mvpLabel || null;

        const crystalGain =
          isJudgmentWave(ev.waveNumber) || ev.waveNumber % 10 === 0
            ? CRYSTAL_PER_BOSS_CLEAR
            : CRYSTAL_PER_WAVE_CLEAR;
        app.crystalState = addCrystals(app.crystalState, crystalGain);

        const leakedCount = ev.leakedCount ?? 0;
        const bossNote = (ev.leakedBossCount ?? 0) > 0 ? "（含 Boss）" : "";
        if (ev.wiped) {
          spawnCenterBanner(app.fx, {
            title: `第 ${ev.waveNumber} 波防线失守！`,
            subtitle: `共漏 ${leakedCount} 只${bossNote} · 扣 ${ev.hpLostAmount ?? 0} 血 · 仍获 ${ev.goldEarned} 币`,
            accentColor: "#EA580C",
            duration: 2.6,
          });
        } else if (leakedCount > 0) {
          spawnCenterBanner(app.fx, {
            title: `第 ${ev.waveNumber} 波险胜！`,
            subtitle: `漏怪 ${leakedCount} 只${bossNote}（-${ev.hpLostAmount ?? 0} 血）· 获得 ${ev.goldEarned} 币 · +${crystalGain} 水晶`,
            accentColor: "#D97706",
            duration: 2.5,
          });
        } else {
          spawnCenterBanner(app.fx, {
            title: `第 ${ev.waveNumber} 波通关！`,
            subtitle: `获得 ${ev.goldEarned} 币 · +${crystalGain} 水晶${mvpLabel ? ` · MVP ${mvpLabel}` : ""}`,
            accentColor: "#22A857",
            duration: 2.5,
          });
        }

        if (app.run.phase === "victory") {
          settleRunAndPersistMeta(app, true);
          if (!document.hidden) {
            app.sfx.play("victory");
          }
        } else {
          if (!document.hidden) {
            app.sfx.play("wave_clear");
          }
          app.crystalState = refreshCrystalShopForWave(
            app.crystalState,
            (app.run.runSeed ^ Math.imul(ev.waveNumber + 1, 613)) >>> 0,
          );
          // 经济核心结算：金币存钱罐利息 + 幸运硬币每波津贴
          const econCores = summarizeCoreEffects(app.enhancements.activeCoreIds);
          const interestGain =
            econCores.waveInterestPct > 0
              ? Math.min(
                  econCores.waveInterestCap > 0 ? econCores.waveInterestCap : 999,
                  Math.floor((app.run.gold * econCores.waveInterestPct) / 100),
                )
              : 0;
          const waveBonusGold = interestGain + econCores.waveStartGoldBonus;
          if (waveBonusGold > 0) {
            app.run = { ...app.run, gold: app.run.gold + waveBonusGold };
            const econParts: string[] = [];
            if (interestGain > 0) econParts.push(`利息 +${interestGain}`);
            if (econCores.waveStartGoldBonus > 0) econParts.push(`硬币 +${econCores.waveStartGoldBonus}`);
            spawnFloatingText(app.fx, {
              x: LOGICAL_WIDTH / 2,
              y: 196,
              text: `${econParts.join(" · ")} 币`,
              color: "#FDE047",
              strokeColor: "#422006",
              size: 16,
              vy: -24,
              duration: 1.9,
            });
          }
          if (ev.waveNumber % 5 === 0) {
            const baseCount = app.run.baseWaveCount ?? DIFFICULTIES[app.activeDifficultyId].waveCount;
            const isEndlessBoss = app.run.endlessMode === true && ev.waveNumber > baseCount;
            const isJudgmentNode = !isEndlessBoss && ev.waveNumber % 10 === 5;
            const baseDust = isEndlessBoss
              ? STARDUST_PER_ENDLESS_BOSS_WAVE
              : isJudgmentNode
                ? STARDUST_PER_JUDGMENT_WAVE
                : STARDUST_PER_BOSS_WAVE;
            const mult =
              STAGE_MAPS[app.activeMapId].stardustMult *
              DIFFICULTIES[app.activeDifficultyId].stardustMult;
            const dustGain = Math.round(baseDust * mult);
            spawnFloatingText(app.fx, {
              x: LOGICAL_WIDTH / 2,
              y: 134,
              text: isJudgmentNode
                ? `击破审判波 · 星尘 +${dustGain}！`
                : `击破 Boss · 星尘 +${dustGain}！`,
              color: "#FEF08A",
              strokeColor: "#422006",
              size: 18,
              vy: -22,
              duration: 2.3,
            });
          }
          if (
            app.activeDifficultyId === "normal" &&
            (ev.waveNumber === 9 || ev.waveNumber === 19) &&
            app.run.baseHp < app.run.maxBaseHp
          ) {
            const nextHp = Math.min(app.run.maxBaseHp, app.run.baseHp + 1);
            app.run = { ...app.run, baseHp: nextHp };
            spawnFloatingText(app.fx, {
              x: LOGICAL_WIDTH / 2,
              y: 164,
              text: "战前补给 · 道馆生命 +1！",
              color: "#86EFAC",
              strokeColor: "#14532D",
              size: 18,
              vy: -32,
              duration: 1.9,
            });
          }
          if (
            app.activeDifficultyId === "easy" &&
            ev.waveNumber === 2 &&
            !app.shownAbsorbTipThisRun &&
            app.run.roster.length >= 3
          ) {
            const maxLv = Math.max(...app.run.roster.map((u) => u.absorbLv));
            if (maxLv <= 2) {
              app.shownAbsorbTipThisRun = true;
              spawnFloatingText(app.fx, {
                x: LOGICAL_WIDTH / 2,
                y: 164,
                text: "提示：把多余宝可梦「吞噬」喂给同属性主 C，比放生强得多！",
                color: "#FDE047",
                strokeColor: "#422006",
                size: 15,
                vy: -14,
                duration: 3.8,
              });
            }
          }
          clampRosterPage(app);

          // 破壳孵化庆典演出 + 蛋壳祝福核心奖励
          const hatchedIds = app.run.lastHatchedUnitIds ?? [];
          if (hatchedIds.length > 0) {
            const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
            if (coreSummary.eggHatchCrystalBonus > 0) {
              app.crystalState = addCrystals(
                app.crystalState,
                hatchedIds.length * coreSummary.eggHatchCrystalBonus,
              );
            }
            if (coreSummary.eggHatchTeamProgress > 0) {
              app.run = {
                ...app.run,
                roster: grantTeamSharedProgress(
                  app.run.roster,
                  hatchedIds.length * coreSummary.eggHatchTeamProgress,
                ).roster,
              };
            }
            const hatchedUnits = hatchedIds
              .map((id) => getRosterUnit(app, id))
              .filter((u): u is UnitInstance => u !== null);
            if (hatchedUnits.length > 0) {
              recordUnitsInPokedex(app, hatchedUnits);
              app.sfx.play("egg_hatch", { delayMs: 120 });
              for (const hu of hatchedUnits) {
                const hForm = getCurrentEvolutionForm(hu);
                spawnRingPulse(app.fx, {
                  x: hu.x,
                  y: hu.y - 16,
                  startR: 12,
                  endR: 92,
                  color: "#FACC15",
                  lineWidth: 6,
                  duration: 0.78,
                });
                spawnFloatingText(app.fx, {
                  x: hu.x,
                  y: hu.y - 72,
                  text: `破壳孵化！★6V ${hForm.name}！`,
                  subText: "史诗/传说保底 · 攻血永久+25%",
                  color: "#FDE047",
                  strokeColor: "#18181B",
                  size: 18,
                  vy: -34,
                  duration: 2.1,
                });
                if (
                  hu.pendingPromotionChoices &&
                  hu.pendingPromotionChoices.length === 2 &&
                  !app.enhancements.pendingCoreChoices &&
                  app.promotionModalUnitId === null
                ) {
                  app.promotionModalUnitId = hu.instanceId;
                }
              }
            }
          }
        }
        break;
      }

      case "combat_proc": {
        if (ev.kind === "wish_revive") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 10, endR: 72, color: "#F472B6", lineWidth: 5, duration: 0.55 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 68, text: "祈愿复生!", subText: ev.value ? `HP ${ev.value}` : undefined, color: "#FBCFE8", strokeColor: "#831843", size: 17, vy: -38, duration: 1.1 });
          app.sfx.play("evolve", { volume: 0.65 });
        } else if (ev.kind === "focus_sash") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 12, endR: 54, color: "#FACC15", lineWidth: 5, duration: 0.42 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 66, text: "气势披带!", subText: "死守 1 HP", color: "#FEF08A", strokeColor: "#78350F", size: 16, vy: -36, duration: 1.0 });
          app.sfx.play("crit", { volume: 0.6 });
        } else if (ev.kind === "bloom_heal") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 8, endR: 48, color: "#4ADE80", lineWidth: 4, duration: 0.4 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 64, text: `急救 +${ev.value ?? 0}`, color: "#86EFAC", strokeColor: "#14532D", size: 15, vy: -34, duration: 0.9 });
          app.sfx.play("ui_confirm", { volume: 0.45 });
        } else if (ev.kind === "overdrive_stun") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 8, endR: 42, color: "#FACC15", lineWidth: 3.5, duration: 0.3 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 70, text: "过载震击!", color: "#FEF08A", strokeColor: "#18181B", size: 13, vy: -32, duration: 0.7 });
        } else if (ev.kind === "berserk_blast") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 16, endR: 98, color: "#EF4444", lineWidth: 6, duration: 0.48 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 74, text: `舍身爆破 ${ev.value ?? ""}!`, color: "#FCA5A5", strokeColor: "#7F1D1D", size: 18, vy: -42, duration: 1.0 });
          triggerScreenShake(app.fx, 0.22, 5, false);
          app.sfx.play("crit", { volume: 0.75 });
        } else if (ev.kind === "shield_nova") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 14, endR: 92, color: "#38BDF8", lineWidth: 5, duration: 0.46 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 72, text: `反震新星 ${ev.value ?? ""}!`, color: "#7DD3FC", strokeColor: "#0C4A6E", size: 16, vy: -38, duration: 0.95 });
          triggerScreenShake(app.fx, 0.18, 4, false);
          app.sfx.play("crit", { volume: 0.6 });
        } else if (ev.kind === "phantom_strike") {
          spawnRingPulse(app.fx, { x: ev.x, y: ev.y - 16, startR: 8, endR: 40, color: "#34D399", lineWidth: 3.5, duration: 0.28 });
          spawnFloatingText(app.fx, { x: ev.x, y: ev.y - 68, text: `连击 ${ev.value ?? ""}!`, color: "#A7F3D0", strokeColor: "#064E3B", size: 13, vy: -32, duration: 0.65 });
        }
        break;
      }

      case "battle_defeat": {
        settleRunAndPersistMeta(app, false);
        settleEndlessExtensionAndPersist(app);
        app.sfx.play("defeat");
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 统一输入路由（大厅 + 局内，Z 轴顶层优先防穿透）
// ---------------------------------------------------------------------------

function handleMenuTap(app: AppState, x: number, y: number): void {
  const { hits } = app;

  if (app.menuModal === "metaTree" && hits.metaTree) {
    if (pointInRect(hits.metaTree.closeButton, x, y)) {
      app.menuModal = "none";
      app.hoveredMetaNodeId = null;
      app.deniedMetaNodeId = null;
      app.sfx.play("ui_cancel");
      return;
    }
    for (const tab of hits.metaTree.branchTabs) {
      if (pointInRect(tab.rect, x, y)) {
        app.metaBranch = tab.branchId;
        app.selectedMetaNodeId = null;
        app.hoveredMetaNodeId = null;
        app.deniedMetaNodeId = null;
        app.sfx.play("ui_tap");
        return;
      }
    }
    if (hits.metaTree.upgradeButton && pointInRect(hits.metaTree.upgradeButton.rect, x, y)) {
      const up = hits.metaTree.upgradeButton;
      if (up.canBuy) {
        app.metaSave = upgradeMetaNode(app.metaSave, up.nodeId);
        persistMetaSave(app.metaSave);
        app.deniedMetaNodeId = null;
        app.sfx.play("ui_confirm");
      } else {
        app.deniedMetaNodeId = up.nodeId;
        app.deniedMetaNodeAtSec = app.timeSec;
        app.sfx.play("error");
      }
      return;
    }
    for (const btn of hits.metaTree.nodeButtons) {
      if (pointInRect(btn.rect, x, y)) {
        if (app.selectedMetaNodeId !== btn.nodeId) {
          app.selectedMetaNodeId = btn.nodeId;
          app.deniedMetaNodeId = null;
          app.sfx.play("ui_tap");
        } else if (btn.canBuy) {
          app.metaSave = upgradeMetaNode(app.metaSave, btn.nodeId);
          persistMetaSave(app.metaSave);
          app.deniedMetaNodeId = null;
          app.sfx.play("ui_confirm");
        } else {
          app.deniedMetaNodeId = btn.nodeId;
          app.deniedMetaNodeAtSec = app.timeSec;
          app.sfx.play("error");
        }
        return;
      }
    }
    return;
  }

  if (app.menuModal === "pokedex" && hits.pokedex) {
    if (pointInRect(hits.pokedex.closeButton, x, y)) {
      app.menuModal = "none";
      app.sfx.play("ui_cancel");
      return;
    }
    for (const tab of hits.pokedex.elementTabs) {
      if (pointInRect(tab.rect, x, y)) {
        app.pokedexFilter = tab.element;
        app.pokedexPage = 0;
        app.sfx.play("ui_tap");
        return;
      }
    }
    if (hits.pokedex.canPrev && pointInRect(hits.pokedex.prevPage, x, y)) {
      app.pokedexPage = Math.max(0, app.pokedexPage - 1);
      app.sfx.play("ui_tap");
      return;
    }
    if (hits.pokedex.canNext && pointInRect(hits.pokedex.nextPage, x, y)) {
      app.pokedexPage = Math.min(Math.max(0, hits.pokedex.pageCount - 1), app.pokedexPage + 1);
      app.sfx.play("ui_tap");
      return;
    }
    return;
  }

  if (app.menuModal === "stageSelect" && hits.stageSelect) {
    if (
      pointInRect(hits.stageSelect.closeButton, x, y) ||
      pointInRect(hits.stageSelect.confirmButton, x, y) ||
      !pointInRect(hits.stageSelect.modal, x, y)
    ) {
      app.menuModal = "none";
      app.sfx.play("ui_cancel");
      return;
    }
    if (pointInRect(hits.stageSelect.startNowButton, x, y)) {
      app.menuModal = "none";
      startNewRunFromMeta(app);
      return;
    }
    for (const card of hits.stageSelect.mapCards) {
      if (pointInRect(card.rect, x, y)) {
        if (!card.unlocked) {
          app.sfx.play("error");
        } else {
          app.metaSave = selectStageAndDifficulty(
            app.metaSave,
            card.mapId,
            getSelectedDifficulty(app.metaSave),
          );
          persistMetaSave(app.metaSave);
          app.sfx.play("ui_confirm");
        }
        return;
      }
    }
    for (const card of hits.stageSelect.difficultyCards) {
      if (pointInRect(card.rect, x, y)) {
        if (!card.unlocked) {
          app.sfx.play("error");
        } else {
          app.metaSave = selectStageAndDifficulty(
            app.metaSave,
            getSelectedMapId(app.metaSave),
            card.difficultyId,
          );
          persistMetaSave(app.metaSave);
          app.sfx.play("ui_confirm");
        }
        return;
      }
    }
    return;
  }

  if (app.menuModal === "elementPool" && hits.elementPool) {
    if (
      pointInRect(hits.elementPool.closeButton, x, y) ||
      pointInRect(hits.elementPool.confirmButton, x, y) ||
      !pointInRect(hits.elementPool.modal, x, y)
    ) {
      app.menuModal = "none";
      app.sfx.play("ui_cancel");
      return;
    }
    const starterEl: ElementType =
      POKEMON_SPECIES[app.metaSave.selectedStarterId]?.element ?? "fire";
    for (const card of hits.elementPool.elementCards) {
      if (pointInRect(card.rect, x, y)) {
        if (card.locked) {
          app.sfx.play("error");
          return;
        }
        const mods = computeMetaModifiers(app.metaSave);
        const unlockedSet = new Set<ElementType>(mods.unlockedElements);
        const currentNonStarter = (app.metaSave.selectedSlotElements ?? []).filter(
          (el) => el !== starterEl && unlockedSet.has(el),
        );
        const existsIdx = currentNonStarter.indexOf(card.element);
        let nextNonStarter: ElementType[];
        if (existsIdx >= 0) {
          nextNonStarter = currentNonStarter.filter((el) => el !== card.element);
        } else if (currentNonStarter.length < 2) {
          nextNonStarter = [...currentNonStarter, card.element];
        } else {
          nextNonStarter = [currentNonStarter[1], card.element];
        }
        app.metaSave = setSelectedSlotElements(app.metaSave, [starterEl, ...nextNonStarter]);
        persistMetaSave(app.metaSave);
        app.sfx.play("ui_confirm");
        return;
      }
    }
    return;
  }

  if (hits.startMenu) {
    if (hits.startMenu.elementPoolButton && pointInRect(hits.startMenu.elementPoolButton, x, y)) {
      app.menuModal = "elementPool";
      app.hoveredElementPoolEl = null;
      app.hoveredElementPoolAction = null;
      app.sfx.play("ui_tap");
      return;
    }
    if (pointInRect(hits.startMenu.stageSelectButton, x, y)) {
      app.menuModal = "stageSelect";
      app.hoveredStageMapId = null;
      app.hoveredStageDiffId = null;
      app.hoveredStageAction = null;
      app.sfx.play("ui_tap");
      return;
    }
    if (pointInRect(hits.startMenu.startRunButton, x, y)) {
      startNewRunFromMeta(app);
      return;
    }
    if (pointInRect(hits.startMenu.metaTreeButton, x, y)) {
      app.menuModal = "metaTree";
      app.sfx.play("ui_tap");
      return;
    }
    if (pointInRect(hits.startMenu.pokedexButton, x, y)) {
      app.menuModal = "pokedex";
      app.pokedexPage = 0;
      app.sfx.play("ui_tap");
      return;
    }
    if (hits.startMenu.backupButton && pointInRect(hits.startMenu.backupButton, x, y)) {
      openSaveBackupModal(app);
      app.sfx.play("ui_tap");
      return;
    }
    if (hits.startMenu.bgmButton && pointInRect(hits.startMenu.bgmButton, x, y)) {
      toggleBgmMuted(app);
      return;
    }
    if (hits.startMenu.sfxButton && pointInRect(hits.startMenu.sfxButton, x, y)) {
      toggleSfxMuted(app);
      return;
    }
    for (const card of hits.startMenu.starterCards) {
      if (pointInRect(card.rect, x, y)) {
        if (card.unlocked) {
          app.metaSave = selectStarter(app.metaSave, card.speciesId);
          persistMetaSave(app.metaSave);
          app.sfx.play("ui_confirm");
        } else {
          app.sfx.play("error");
        }
        return;
      }
    }
  }
}

function handleTap(app: AppState, x: number, y: number): void {
  if (app.screen === "menu") {
    handleMenuTap(app, x, y);
    return;
  }

  const { hits } = app;

  // 0) 二阶「进化流派二选一」阵营弹窗（模态）
  if (app.promotionModalUnitId !== null && hits.promotionModal && hits.promotionModal.choices.length > 0) {
    for (const opt of hits.promotionModal.choices) {
      if (pointInRect(opt.rect, x, y)) {
        const mods = computeMetaModifiers(app.metaSave);
        try {
          const promotedId = app.promotionModalUnitId;
          app.run = chooseRunPromotion(app.run, promotedId, opt.branchId, mods.unlockedFactions);
          app.promotionModalUnitId = null;
          app.hoveredBranchId = null;
          hits.promotionModal = null;
          const promoted = getRosterUnit(app, promotedId);
          const branch = promoted ? getPromotionBranch(promoted.speciesId, opt.branchId) : undefined;
          const effFaction = promoted?.factionId ? FACTIONS[promoted.factionId] : undefined;
          if (promoted && branch && effFaction) {
            spawnFloatingText(app.fx, {
              x: promoted.x,
              y: promoted.y - 72,
              text: `${effFaction.badge} ${branch.name}！`,
              subText: `解锁技能「${branch.skillName}」`,
              color: effFaction.colorHex,
              strokeColor: "#18181B",
              size: 16,
              vy: -32,
              duration: 1.5,
            });
          }
          if (promoted?.pendingHeldItemChoices && promoted.pendingHeldItemChoices.length > 0) {
            app.heldItemModalUnitId = promoted.instanceId;
            app.hoveredItemId = null;
          }
          const nextPromo = findFirstPendingPromotionUnit(app.run);
          if (nextPromo) {
            app.promotionModalUnitId = nextPromo.instanceId;
            app.hoveredBranchId = null;
          }
          app.sfx.play("evolve");
        } catch (err) {
          console.warn("[Pokespin] chooseRunPromotion failed:", err);
          app.sfx.play("error");
        }
        return;
      }
    }
    return;
  }

  // 1) 转盘核心 Core 3 选 1 弹窗（模态，满槽时含二级替换）
  if (app.enhancements.pendingCoreChoices && hits.coreModal) {
    if (app.pendingReplaceCoreId !== null) {
      if (
        hits.coreModal.cancelReplaceButton &&
        pointInRect(hits.coreModal.cancelReplaceButton, x, y)
      ) {
        app.pendingReplaceCoreId = null;
        app.hoveredCoreReplaceIndex = null;
        app.hoveredCoreCancelReplace = false;
        app.sfx.play("ui_cancel");
        return;
      }
      if (hits.coreModal.replaceSlots) {
        for (const slot of hits.coreModal.replaceSlots) {
          if (pointInRect(slot.rect, x, y)) {
            selectCoreChoice(app, app.pendingReplaceCoreId, slot.slotIndex);
            return;
          }
        }
      }
      return;
    }
    if (hits.coreModal.skipButton && pointInRect(hits.coreModal.skipButton, x, y)) {
      app.enhancements = skipPendingCoreChoice(app.enhancements);
      app.crystalState = { ...app.crystalState, coreRerollsUsed: 0 };
      app.hoveredCoreId = null;
      app.hoveredCoreReroll = false;
      app.hoveredCoreSkip = false;
      app.sfx.play("ui_cancel");
      if (app.promotionModalUnitId === null) {
        const pendingPromo = app.run.roster.find(
          (u) => u.pendingPromotionChoices && u.pendingPromotionChoices.length === 2,
        );
        if (pendingPromo) {
          app.promotionModalUnitId = pendingPromo.instanceId;
        }
      }
      return;
    }
    if (hits.coreModal.rerollButton && pointInRect(hits.coreModal.rerollButton, x, y)) {
      triggerCoreReroll(app);
      return;
    }
    for (const choice of hits.coreModal.choices) {
      if (pointInRect(choice.rect, x, y)) {
        selectCoreChoice(app, choice.coreId);
        return;
      }
    }
    return;
  }

  // 1.5) 秘境水晶商店弹窗（模态，满槽时含二级替换）
  if (app.shopOpen && hits.crystalShop) {
    if (app.pendingShopReplaceOfferIndex !== null) {
      if (
        (hits.crystalShop.cancelReplaceButton &&
          pointInRect(hits.crystalShop.cancelReplaceButton, x, y)) ||
        pointInRect(hits.crystalShop.closeButton, x, y)
      ) {
        app.pendingShopReplaceOfferIndex = null;
        app.hoveredShopReplaceIndex = null;
        app.hoveredShopCancelReplace = false;
        app.sfx.play("ui_cancel");
        return;
      }
      if (hits.crystalShop.replaceSlots) {
        for (const slot of hits.crystalShop.replaceSlots) {
          if (pointInRect(slot.rect, x, y)) {
            triggerBuyCrystalShopOffer(app, app.pendingShopReplaceOfferIndex, slot.slotIndex);
            return;
          }
        }
      }
      return;
    }
    if (
      pointInRect(hits.crystalShop.closeButton, x, y) ||
      !pointInRect(hits.crystalShop.modal, x, y)
    ) {
      app.shopOpen = false;
      app.modalToast = null;
      app.pendingShopReplaceOfferIndex = null;
      app.hoveredShopIndex = null;
      app.hoveredShopReroll = false;
      app.hoveredShopClose = false;
      app.sfx.play("ui_cancel");
      return;
    }
    if (pointInRect(hits.crystalShop.rerollButton, x, y)) {
      triggerShopReroll(app);
      return;
    }
    for (const offerHit of hits.crystalShop.offers) {
      if (
        pointInRect(offerHit.buyButton, x, y) ||
        pointInRect(offerHit.rect, x, y)
      ) {
        triggerBuyCrystalShopOffer(app, offerHit.index);
        return;
      }
    }
    return;
  }

  // 2) Lv.20/30 携带道具 3 选 1 弹窗（模态）
  if (app.heldItemModalUnitId !== null && hits.heldItemModal) {
    const picked = hitTestHeldItemChoice(hits.heldItemModal, x, y);
    if (picked) {
      app.pointer?.emit({
        type: "choose_held_item",
        unitId: app.heldItemModalUnitId,
        itemId: picked,
      });
    }
    return;
  }

  // 2b) 限界突破双属性 & 被动属性技能进阶 3 选 1 弹窗（模态）
  if (app.ascensionModalUnitId !== null && hits.ascensionModal) {
    for (const card of hits.ascensionModal.cards) {
      if (pointInRect(card.rect, x, y)) {
        const unitId = app.ascensionModalUnitId;
        try {
          app.run = chooseRunAscension(app.run, unitId, card.skillId);
          app.ascensionModalUnitId = null;
          app.hoveredAscensionSkillId = null;
          app.sfx.play("evolve");
          const unit = getRosterUnit(app, unitId);
          const def = getAscensionSkillDef(card.skillId);
          if (unit && def) {
            spawnFloatingText(app.fx, {
              x: unit.x,
              y: unit.y - 68,
              text: `突破觉醒 · ${POKEMON_TYPE_LABELS[def.type]}系「${def.name}」`,
              color: POKEMON_TYPE_COLORS[def.type],
              strokeColor: "#18181B",
              size: 16,
              vy: -30,
              duration: 1.9,
            });
          }
          const nextAsc = app.run.roster.find(
            (u) => u.pendingAscensionChoices && u.pendingAscensionChoices.length === 3,
          );
          if (nextAsc) {
            app.ascensionModalUnitId = nextAsc.instanceId;
          }
        } catch (err) {
          console.warn("[Pokespin] chooseRunAscension failed:", err);
          app.sfx.play("error");
        }
        return;
      }
    }
    return;
  }

  // 3) 暂停时也允许点击顶部按钮
  if (app.paused && hits.topHud) {
    if (isPointInHudRect(hits.topHud.pauseButton, x, y)) {
      app.pointer?.emit({ type: "pause" });
      return;
    }
    if (isPointInHudRect(hits.topHud.bgmButton, x, y)) {
      toggleBgmMuted(app);
      return;
    }
    if (isPointInHudRect(hits.topHud.muteButton, x, y)) {
      toggleSfxMuted(app);
      return;
    }
    if (isPointInHudRect(hits.topHud.restartButton, x, y)) {
      if (app.timeSec <= app.restartConfirmUntilSec) {
        app.restartConfirmUntilSec = 0;
        returnToStartMenu(app);
      } else {
        app.restartConfirmUntilSec = app.timeSec + 3.0;
        app.sfx.play("ui_tap");
      }
      return;
    }
  }

  // 4) 胜利 / 失败 / 暂停遮罩
  if ((app.paused || app.run.phase === "victory" || app.run.phase === "defeat") && hits.resultOverlay) {
    if (
      app.run.phase === "victory" &&
      hits.resultOverlay.secondaryButton &&
      isPointInHudRect(hits.resultOverlay.secondaryButton, x, y)
    ) {
      returnToStartMenu(app);
      return;
    }
    if (isPointInHudRect(hits.resultOverlay.primaryButton, x, y)) {
      if (app.paused) {
        app.paused = false;
        app.sfx.play("ui_confirm");
      } else if (app.run.phase === "victory") {
        const nextWaveNumber = (app.run.waves ?? WAVES).length + 1;
        const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
        const mods = computeMetaModifiers(app.metaSave);
        const nextWaveDef = buildEndlessWave(
          app.activeMapId,
          app.activeDifficultyId,
          nextWaveNumber,
        );
        app.run = enterEndlessMode(app.run, nextWaveDef, {
          unlockedFactions: mods.unlockedFactions,
          eggHatchBonusLv: coreSummary.eggHatchBonusLv,
          eggHatchExtraStatPct: coreSummary.eggHatchExtraStatPct,
        });
        const recRes = recordEndlessExtension(app.metaSave, {
          extraWavesCleared: 0,
          totalWavesCleared: app.run.baseWaveCount ?? DIFFICULTIES[app.activeDifficultyId].waveCount,
          reachedEndlessWave: nextWaveNumber,
          mapId: app.activeMapId,
          difficultyId: app.activeDifficultyId,
        });
        if (recRes.save !== app.metaSave) {
          app.metaSave = recRes.save;
          persistMetaSave(app.metaSave);
        }
        app.endlessExtraSettled = false;
        app.endlessBonusStardust = 0;
        app.endlessAchievementsUnlocked = [];
        app.enhancements = resetWaveNudges(app.enhancements);
        app.claimedPaylinesThisSpin = new Set();
        app.nudgeColOffsets = [0, 0, 0];
        app.latestMatchedPaylineIds = new Set();
        app.extraNudgesBoughtThisWave = 0;
        app.eggNestNudgesThisWave = 0;
        app.spinRebatesThisWave = 0;
        app.multiLineOverclockThisWave = 0;
        app.crystalState = refreshCrystalShopForWave(
          app.crystalState,
          (app.run.runSeed ^ Math.imul(nextWaveNumber + 3, 617)) >>> 0,
        );
        app.sfx.play("endless_enter");
        spawnCenterBanner(app.fx, {
          title: `无尽爬塔 · 第 ${nextWaveNumber} 波！`,
          subtitle: `${nextWaveDef.title} · 双词缀高压挑战`,
          accentColor: "#7C3AED",
          duration: 2.5,
        });
      } else {
        returnToStartMenu(app);
      }
    }
    return;
  }

  // 5) 顶部 HUD 状态栏
  if (hits.topHud && isPointInHudRect(hits.topHud.bar, x, y)) {
    if (isPointInHudRect(hits.topHud.pauseButton, x, y)) {
      app.pointer?.emit({ type: "pause" });
    } else if (isPointInHudRect(hits.topHud.bgmButton, x, y)) {
      toggleBgmMuted(app);
    } else if (isPointInHudRect(hits.topHud.muteButton, x, y)) {
      toggleSfxMuted(app);
    } else if (isPointInHudRect(hits.topHud.restartButton, x, y)) {
      if (app.timeSec <= app.restartConfirmUntilSec) {
        app.restartConfirmUntilSec = 0;
        returnToStartMenu(app);
      } else {
        app.restartConfirmUntilSec = app.timeSec + 3.0;
        app.sfx.play("ui_tap");
      }
    }
    return;
  }

  // 6) 战斗控制小组件（1x/2x 倍速 + 道馆试炼展开 + 秘境水晶商店）
  if (hits.battleChips) {
    if (hits.battleChips.shopButton && pointInRect(hits.battleChips.shopButton, x, y)) {
      if (app.run.phase !== "prep" || app.spinningTimer > 0) {
        app.sfx.play("error");
        spawnFloatingText(app.fx, {
          x: hits.battleChips.shopButton.x + hits.battleChips.shopButton.w / 2,
          y: hits.battleChips.shopButton.y + 62,
          text: "整备阶段可打开水晶商店",
          color: "#FCA5A5",
          size: 15,
          vy: -24,
          duration: 1.2,
        });
      } else {
        app.shopOpen = !app.shopOpen;
        if (!app.shopOpen) app.modalToast = null;
        app.fateStonesExpanded = false;
        app.showOddsPopover = false;
        app.hoveredShopIndex = null;
        app.hoveredShopReroll = false;
        app.hoveredShopClose = false;
        app.sfx.play("ui_tap");
      }
      return;
    }
    if (pointInRect(hits.battleChips.speedButton, x, y)) {
      const maxSpeed = computeMetaModifiers(app.metaSave).maxBattleSpeed;
      if (maxSpeed <= 1) {
        app.battleSpeed = 1;
        app.sfx.play("error");
        spawnFloatingText(app.fx, {
          x: hits.battleChips.speedButton.x + hits.battleChips.speedButton.w / 2,
          y: hits.battleChips.speedButton.y + hits.battleChips.speedButton.h + 24,
          text: "星尘天赋树解锁 2x/4x 加速",
          color: "#FEF3C7",
          strokeColor: "#18181B",
          size: 14,
          vy: -18,
          duration: 1.5,
        });
      } else {
        app.battleSpeed = getNextUnlockedBattleSpeed(app.battleSpeed, maxSpeed);
        app.sfx.play("ui_tap");
      }
      return;
    }
    if (pointInRect(hits.battleChips.fateStoneToggle, x, y)) {
      app.fateStonesExpanded = !app.fateStonesExpanded;
      app.sfx.play("ui_tap");
      return;
    }
    if (hits.battleChips.fateStonePanel && pointInRect(hits.battleChips.fateStonePanel, x, y)) {
      app.fateStonesExpanded = false;
      app.sfx.play("ui_tap");
      return;
    }
  }

  // 7) 吞噬结算 Toast（点击关闭）
  if (app.absorbToast && hits.absorbToast && isPointInHudRect(hits.absorbToast.toast, x, y)) {
    app.absorbToast = null;
    app.sfx.play("ui_tap");
    return;
  }

  // 8) 右侧 3×3 老虎机面板（含嵌入式轻推↓、买轻推、概率浮层）
  if (hits.slot && isPointInSlotRect(hits.slot.rect, x, y)) {
    if (!hits.slot.collapsed && app.spinningTimer > 0) {
      quickStopSpin(app);
      return;
    }
    const target = hitTestSlotPanel(hits.slot, x, y);
    if (target?.kind === "toggle_odds") {
      app.showOddsPopover = !app.showOddsPopover;
      app.sfx.play("ui_tap");
      return;
    }
    if (app.showOddsPopover) {
      app.showOddsPopover = false;
      app.sfx.play("ui_tap");
      return;
    }
    if (target?.kind === "buy_nudge") {
      triggerBuyExtraNudge(app);
      return;
    }
    if (target?.kind === "nudge_col") {
      triggerColumnNudge(app, target.column, "down");
      return;
    }
    if (target?.kind === "spin") {
      app.pointer?.emit({ type: "spin" });
    } else if (target?.kind === "start_wave") {
      app.pointer?.emit({ type: "start_wave" });
    } else if (!hits.slot.collapsed && app.spinningTimer <= 0) {
      if (isPointInSlotRect(hits.slot.spinButton, x, y) && !hits.slot.spinEnabled) {
        triggerSpin(app);
      } else if (isPointInSlotRect(hits.slot.startWaveButton, x, y) && !hits.slot.startBattleEnabled) {
        triggerStartWave(app);
      }
    }
    return;
  }
  if (app.showOddsPopover) {
    app.showOddsPopover = false;
  }

  // 10) 左侧详情面板右上角锁定按钮
  if (hits.lockButton && app.selectedUnitId && pointInRect(hits.lockButton, x, y)) {
    app.enhancements = toggleUnitLock(app.enhancements, app.selectedUnitId);
    const nowLocked = isUnitLocked(app.enhancements, app.selectedUnitId);
    if (nowLocked && app.feederId === app.selectedUnitId) {
      app.feederId = null;
    }
    app.sfx.play(nowLocked ? "ui_confirm" : "ui_cancel");
    return;
  }

  // 11) 左侧宝可梦详情 + 吞噬抽屉
  if (hits.inspector && isUnitInspectorVisible(app) && isPointInHudRect(hits.inspector.panel, x, y)) {
    const insp = hits.inspector;
    const selectedUnit = getRosterUnit(app, app.selectedUnitId);

    if (insp.promotionButton && selectedUnit && isPointInHudRect(insp.promotionButton, x, y)) {
      app.promotionModalUnitId = selectedUnit.instanceId;
      app.hoveredBranchId = null;
      app.sfx.play("evolve");
      return;
    }

    if (insp.awakeningButton && selectedUnit && isPointInHudRect(insp.awakeningButton, x, y)) {
      app.heldItemModalUnitId = selectedUnit.instanceId;
      app.hoveredItemId = null;
      app.sfx.play("held_item");
      return;
    }

    if (insp.ascensionButton && selectedUnit && isPointInHudRect(insp.ascensionButton, x, y)) {
      app.ascensionModalUnitId = selectedUnit.instanceId;
      app.hoveredAscensionSkillId = null;
      app.sfx.play("evolve");
      return;
    }

    if (insp.releaseButton && selectedUnit && isPointInHudRect(insp.releaseButton, x, y)) {
      triggerReleaseUnit(app, selectedUnit.instanceId);
      return;
    }

    if (insp.cancelAbsorb && isPointInHudRect(insp.cancelAbsorb, x, y)) {
      app.feederId = null;
      app.pendingReplaceSlotIndex = null;
      app.sfx.play("ui_cancel");
      return;
    }

    if (insp.confirmAbsorb && app.feederId && selectedUnit && isPointInHudRect(insp.confirmAbsorb, x, y)) {
      const replaceIdx = app.pendingReplaceSlotIndex ?? undefined;
      app.pendingReplaceSlotIndex = null;
      executeAbsorb(app, app.feederId, selectedUnit.instanceId, replaceIdx);
      return;
    }

    if (app.feederId && selectedUnit && insp.replaceSlots.length > 0) {
      for (const slotHit of insp.replaceSlots) {
        if (isPointInHudRect(slotHit.rect, x, y)) {
          app.pendingReplaceSlotIndex = slotHit.slotIndex;
          app.sfx.play("ui_tap");
          return;
        }
      }
    }

    if (insp.convertOverflow && app.feederId && selectedUnit && isPointInHudRect(insp.convertOverflow, x, y)) {
      app.pendingReplaceSlotIndex = null;
      executeAbsorb(app, app.feederId, selectedUnit.instanceId);
      return;
    }

    if (insp.absorbButton && selectedUnit && isPointInHudRect(insp.absorbButton, x, y)) {
      if (isIncubatingEgg(selectedUnit)) {
        app.sfx.play("error");
        spawnFloatingText(app.fx, {
          x: selectedUnit.x,
          y: selectedUnit.y - 54,
          text: "孵蛋中的神秘蛋不能参与吞噬",
          color: "#FCA5A5",
          size: 16,
          vy: -28,
          duration: 1.2,
        });
        return;
      }
      if (!app.feederId) {
        if (isUnitLocked(app.enhancements, selectedUnit.instanceId)) {
          app.sfx.play("error");
          spawnFloatingText(app.fx, {
            x: selectedUnit.x,
            y: selectedUnit.y - 54,
            text: "已锁定防误吞，请先解锁",
            color: "#FCA5A5",
            size: 16,
            vy: -28,
            duration: 1.2,
          });
          return;
        }
        app.feederId = selectedUnit.instanceId;
        app.sfx.play("ui_confirm");
        spawnFloatingText(app.fx, {
          x: selectedUnit.x,
          y: selectedUnit.y - 54,
          text: "已选为祭品 · 再点选目标",
          color: "#FDE047",
          size: 16,
          vy: -28,
          duration: 1.2,
        });
      } else if (app.feederId !== selectedUnit.instanceId) {
        executeAbsorb(app, app.feederId, selectedUnit.instanceId);
      }
      return;
    }

    // 触屏友好：轻点详情栏位（刻印 / 流派阵营 / 携带道具 / 突破进阶）切换说明浮层
    for (const imp of insp.imprintHoverRects) {
      if (isPointInHudRect(imp.rect, x, y)) {
        const same =
          app.pinnedTooltip &&
          app.hoveredInspectorTarget?.kind === "imprint" &&
          app.hoveredInspectorTarget.index === imp.index;
        if (same) {
          app.hoveredInspectorTarget = null;
          app.hoveredInspectorRect = null;
          app.pinnedTooltip = false;
        } else {
          app.hoveredInspectorTarget = {
            kind: "imprint",
            index: imp.index,
            skillId: imp.skillId,
            level: imp.level,
          };
          app.hoveredInspectorRect = imp.rect;
          app.pinnedTooltip = true;
        }
        app.sfx.play("ui_tap");
        return;
      }
    }
    if (insp.factionBoxRect && isPointInHudRect(insp.factionBoxRect, x, y)) {
      const same = app.pinnedTooltip && app.hoveredInspectorTarget?.kind === "faction_branch";
      app.hoveredInspectorTarget = same ? null : { kind: "faction_branch" };
      app.hoveredInspectorRect = same ? null : insp.factionBoxRect;
      app.pinnedTooltip = !same;
      app.sfx.play("ui_tap");
      return;
    }
    if (insp.heldItemCardRect && isPointInHudRect(insp.heldItemCardRect, x, y)) {
      const same = app.pinnedTooltip && app.hoveredInspectorTarget?.kind === "held_item";
      app.hoveredInspectorTarget = same ? null : { kind: "held_item" };
      app.hoveredInspectorRect = same ? null : insp.heldItemCardRect;
      app.pinnedTooltip = !same;
      app.sfx.play("ui_tap");
      return;
    }
    if (insp.ascensionCardRect && isPointInHudRect(insp.ascensionCardRect, x, y)) {
      const same = app.pinnedTooltip && app.hoveredInspectorTarget?.kind === "ascension";
      app.hoveredInspectorTarget = same ? null : { kind: "ascension" };
      app.hoveredInspectorRect = same ? null : insp.ascensionCardRect;
      app.pinnedTooltip = !same;
      app.sfx.play("ui_tap");
      return;
    }

    return;
  }

  // 11.5) 触屏友好：轻点右下角核心/宝物栏或左侧阵营羁绊条切换说明卡
  if (hits.activeCoreBar && !hasBlockingModal(app)) {
    for (const item of hits.activeCoreBar.items) {
      if (pointInRect(item.rect, x, y)) {
        const same = app.pinnedTooltip && app.hoveredActiveCoreId === item.coreId;
        clearPinnedTooltips(app);
        if (!same) {
          app.hoveredActiveCoreId = item.coreId;
          app.pinnedTooltip = true;
        }
        app.sfx.play("ui_tap");
        return;
      }
    }
    for (const relic of hits.activeCoreBar.relicItems) {
      if (pointInRect(relic.rect, x, y)) {
        const same = app.pinnedTooltip && app.hoveredActiveRelicIndex === relic.index;
        clearPinnedTooltips(app);
        if (!same) {
          app.hoveredActiveRelicIndex = relic.index;
          app.pinnedTooltip = true;
        }
        app.sfx.play("ui_tap");
        return;
      }
    }
  }
  if (hits.factionBar && !hasBlockingModal(app)) {
    for (const row of hits.factionBar.rows) {
      if (pointInRect(row.rect, x, y)) {
        const same = app.pinnedTooltip && app.hoveredFactionId === row.factionId;
        clearPinnedTooltips(app);
        if (!same) {
          app.hoveredFactionId = row.factionId;
          app.pinnedTooltip = true;
        }
        app.sfx.play("ui_tap");
        return;
      }
    }
  }
  if (app.pinnedTooltip) {
    clearPinnedTooltips(app);
  }

  // 12) 底部阵容图鉴托盘
  if (hits.roster && isPointInHudRect(hits.roster.bar, x, y)) {
    if (hits.roster.prevPage && isPointInHudRect(hits.roster.prevPage, x, y)) {
      app.rosterPage = Math.max(0, app.rosterPage - 1);
      app.sfx.play("ui_tap");
      return;
    }
    if (hits.roster.nextPage && isPointInHudRect(hits.roster.nextPage, x, y)) {
      app.rosterPage += 1;
      clampRosterPage(app);
      app.sfx.play("ui_tap");
      return;
    }
    const clickedUnitId = hitTestRosterCard(hits.roster, x, y);
    if (clickedUnitId) {
      if (app.run.phase === "battle") {
        app.sfx.play("ui_tap");
      } else {
        handleUnitSelection(app, clickedUnitId);
      }
    }
    return;
  }

  // 13) 战场精灵点击
  if (app.run.phase !== "battle") {
    const unit = findBattlefieldUnitAt(app, x, y);
    if (unit) {
      handleUnitSelection(app, unit.instanceId);
    } else if (app.selectedUnitId !== null || app.feederId !== null || app.fateStonesExpanded) {
      app.selectedUnitId = null;
      app.feederId = null;
      app.fateStonesExpanded = false;
      app.sfx.play("ui_cancel");
    }
  }
}

function handleLongPress(app: AppState, x: number, y: number): void {
  if (
    app.screen !== "game" ||
    app.run.phase !== "prep" ||
    app.paused ||
    app.spinningTimer > 0 ||
    hasBlockingModal(app)
  ) {
    return;
  }

  const trySetFeeder = (unitId: string): void => {
    const unit = getRosterUnit(app, unitId);
    if (!unit) return;
    if (isIncubatingEgg(unit)) {
      app.sfx.play("error");
      spawnFloatingText(app.fx, {
        x: unit.x,
        y: unit.y - 54,
        text: "孵蛋中的神秘蛋不能参与吞噬",
        color: "#FCA5A5",
        size: 16,
        vy: -26,
        duration: 1.1,
      });
      return;
    }
    if (isUnitLocked(app.enhancements, unitId)) {
      app.sfx.play("error");
      spawnFloatingText(app.fx, {
        x: unit.x,
        y: unit.y - 54,
        text: "已锁定防误吞，请先解锁",
        color: "#FCA5A5",
        size: 16,
        vy: -26,
        duration: 1.1,
      });
      return;
    }
    app.feederId = unitId;
    app.selectedUnitId = unitId;
    app.sfx.play("ui_confirm");
    spawnFloatingText(app.fx, {
      x: unit.x,
      y: unit.y - 54,
      text: "已设为祭品",
      color: "#FDE047",
      size: 16,
      vy: -26,
      duration: 1.0,
    });
  };

  if (app.hits.roster && isPointInHudRect(app.hits.roster.bar, x, y)) {
    const cardUnitId = hitTestRosterCard(app.hits.roster, x, y);
    if (cardUnitId) trySetFeeder(cardUnitId);
    return;
  }

  const unit = findBattlefieldUnitAt(app, x, y);
  if (unit) trySetFeeder(unit.instanceId);
}

function handleInputAction(app: AppState, action: InputAction): void {
  unlockAudio(app);

  switch (action.type) {
    case "tap":
      handleTap(app, action.x, action.y);
      break;

    case "long_press":
      handleLongPress(app, action.x, action.y);
      break;

    case "drag_start": {
      if (
        app.screen !== "game" ||
        app.run.phase !== "prep" ||
        app.paused ||
        app.spinningTimer > 0 ||
        hasBlockingModal(app)
      ) {
        return;
      }
      if (app.hits.slot && isPointInSlotRect(app.hits.slot.rect, action.x, action.y)) return;
      if (
        app.hits.inspector &&
        isUnitInspectorVisible(app) &&
        isPointInHudRect(app.hits.inspector.panel, action.x, action.y)
      ) {
        return;
      }
      if (app.hits.roster && isPointInHudRect(app.hits.roster.bar, action.x, action.y)) return;
      if (app.hits.topHud && isPointInHudRect(app.hits.topHud.bar, action.x, action.y)) return;

      const unit = findBattlefieldUnitAt(app, action.x, action.y);
      if (unit) {
        app.dragState = {
          unitId: unit.instanceId,
          startX: unit.x,
          startY: unit.y,
          currentX: action.x,
          currentY: action.y,
          hoverTargetId: null,
        };
      }
      break;
    }

    case "drag_move": {
      if (!app.dragState) return;
      app.dragState.currentX = action.x;
      app.dragState.currentY = action.y;
      const hover = findBattlefieldUnitAt(
        app,
        action.x,
        action.y,
        app.dragState.unitId,
        DRAG_ABSORB_RADIUS,
      );
      app.dragState.hoverTargetId = hover ? hover.instanceId : null;
      break;
    }

    case "drag_end": {
      const drag = app.dragState;
      app.dragState = null;
      if (!drag || app.run.phase !== "prep") return;

      const target = findBattlefieldUnitAt(
        app,
        action.x,
        action.y,
        drag.unitId,
        DRAG_ABSORB_RADIUS,
      );
      if (target) {
        const draggedUnit = getRosterUnit(app, drag.unitId);
        if ((draggedUnit && isIncubatingEgg(draggedUnit)) || isIncubatingEgg(target)) {
          app.sfx.play("error");
          spawnFloatingText(app.fx, {
            x: target.x,
            y: target.y - 54,
            text: "孵蛋中的神秘蛋不能参与吞噬",
            color: "#FCA5A5",
            size: 16,
            vy: -28,
            duration: 1.2,
          });
          return;
        }
        const lockCheck = canAbsorbWithLock(app.enhancements, drag.unitId, target.instanceId);
        if (!lockCheck.ok) {
          app.sfx.play("error");
          spawnFloatingText(app.fx, {
            x: target.x,
            y: target.y - 54,
            text: lockCheck.reason ?? "已锁定防误吞，请先解锁",
            color: "#FCA5A5",
            size: 16,
            vy: -28,
            duration: 1.2,
          });
          return;
        }
        app.feederId = drag.unitId;
        app.selectedUnitId = target.instanceId;
        focusUnitPage(app, target.instanceId);
        app.sfx.play("ui_confirm");
      } else {
        try {
          app.run = repositionRosterUnit(app.run, drag.unitId, action.x, action.y);
          app.sfx.play("ui_tap");
        } catch (err) {
          console.warn("[Pokespin] repositionRosterUnit failed:", err);
        }
      }
      break;
    }

    case "spin":
      triggerSpin(app);
      break;

    case "start_wave":
      triggerStartWave(app);
      break;

    case "pause":
      if (app.screen !== "game" || app.run.phase === "victory" || app.run.phase === "defeat") {
        return;
      }
      app.paused = !app.paused;
      app.sfx.play(app.paused ? "ui_cancel" : "ui_confirm");
      break;

    case "choose_held_item":
      selectHeldItemChoice(app, action.unitId, action.itemId);
      break;
  }
}

function handlePointerHover(app: AppState, x: number, y: number): void {
  if (app.screen === "menu") {
    app.hoveredStarterId = null;
    app.hoveredMenuButton = null;
    app.hoveredMetaNodeId = null;
    app.hoveredStageMapId = null;
    app.hoveredStageDiffId = null;
    app.hoveredStageAction = null;
    app.hoveredElementPoolEl = null;
    app.hoveredElementPoolAction = null;

    if (app.menuModal === "elementPool" && app.hits.elementPool) {
      if (pointInRect(app.hits.elementPool.closeButton, x, y)) {
        app.hoveredElementPoolAction = "close";
        return;
      }
      if (pointInRect(app.hits.elementPool.confirmButton, x, y)) {
        app.hoveredElementPoolAction = "confirm";
        return;
      }
      for (const card of app.hits.elementPool.elementCards) {
        if (pointInRect(card.rect, x, y)) {
          app.hoveredElementPoolEl = card.element;
          return;
        }
      }
      return;
    }

    if (app.menuModal === "stageSelect" && app.hits.stageSelect) {
      if (pointInRect(app.hits.stageSelect.closeButton, x, y)) {
        app.hoveredStageAction = "close";
        return;
      }
      if (pointInRect(app.hits.stageSelect.confirmButton, x, y)) {
        app.hoveredStageAction = "confirm";
        return;
      }
      if (pointInRect(app.hits.stageSelect.startNowButton, x, y)) {
        app.hoveredStageAction = "start";
        return;
      }
      for (const card of app.hits.stageSelect.mapCards) {
        if (pointInRect(card.rect, x, y)) {
          app.hoveredStageMapId = card.mapId;
          return;
        }
      }
      for (const card of app.hits.stageSelect.difficultyCards) {
        if (pointInRect(card.rect, x, y)) {
          app.hoveredStageDiffId = card.difficultyId;
          return;
        }
      }
      return;
    }

    if (app.menuModal === "metaTree" && app.hits.metaTree) {
      for (const btn of app.hits.metaTree.nodeButtons) {
        if (pointInRect(btn.rect, x, y)) {
          app.hoveredMetaNodeId = btn.nodeId;
          break;
        }
      }
      return;
    }

    if (app.menuModal === "none" && app.hits.startMenu) {
      if (app.hits.startMenu.elementPoolButton && pointInRect(app.hits.startMenu.elementPoolButton, x, y)) {
        app.hoveredMenuButton = "elementPool";
      } else if (pointInRect(app.hits.startMenu.stageSelectButton, x, y)) {
        app.hoveredMenuButton = "stageSelect";
      } else if (pointInRect(app.hits.startMenu.startRunButton, x, y)) {
        app.hoveredMenuButton = "start";
      } else if (pointInRect(app.hits.startMenu.metaTreeButton, x, y)) {
        app.hoveredMenuButton = "metaTree";
      } else if (pointInRect(app.hits.startMenu.pokedexButton, x, y)) {
        app.hoveredMenuButton = "pokedex";
      } else if (app.hits.startMenu.backupButton && pointInRect(app.hits.startMenu.backupButton, x, y)) {
        app.hoveredMenuButton = "backup";
      } else if (app.hits.startMenu.bgmButton && pointInRect(app.hits.startMenu.bgmButton, x, y)) {
        app.hoveredMenuButton = "bgm";
      } else if (app.hits.startMenu.sfxButton && pointInRect(app.hits.startMenu.sfxButton, x, y)) {
        app.hoveredMenuButton = "sfx";
      }
      for (const card of app.hits.startMenu.starterCards) {
        if (pointInRect(card.rect, x, y)) {
          app.hoveredStarterId = card.speciesId;
          break;
        }
      }
    }
    return;
  }

  // 局内悬停（鼠标移动解除触屏锁定）
  app.pinnedTooltip = false;
  app.hoveredItemId = null;
  app.hoveredCoreId = null;
  app.hoveredCoreReroll = false;
  app.hoveredCoreSkip = false;
  app.hoveredCoreReplaceIndex = null;
  app.hoveredCoreCancelReplace = false;
  app.hoveredActiveCoreId = null;
  app.hoveredActiveRelicIndex = null;
  app.hoveredEmptyLoadoutKind = null;
  app.hoveredChip = null;
  app.hoveredBranchId = null;
  app.hoveredFactionId = null;
  app.hoveredInspectorTarget = null;
  app.hoveredInspectorRect = null;
  app.hoveredShopIndex = null;
  app.hoveredShopReroll = false;
  app.hoveredShopClose = false;
  app.hoveredShopReplaceIndex = null;
  app.hoveredShopCancelReplace = false;

  if (app.promotionModalUnitId !== null && app.hits.promotionModal) {
    for (const c of app.hits.promotionModal.choices) {
      if (pointInRect(c.rect, x, y)) {
        app.hoveredBranchId = c.branchId;
        break;
      }
    }
    return;
  }

  app.hoveredAscensionSkillId = null;
  if (app.ascensionModalUnitId !== null && app.hits.ascensionModal) {
    for (const c of app.hits.ascensionModal.cards) {
      if (pointInRect(c.rect, x, y)) {
        app.hoveredAscensionSkillId = c.skillId;
        break;
      }
    }
    return;
  }

  if (app.heldItemModalUnitId !== null && app.hits.heldItemModal) {
    app.hoveredItemId = hitTestHeldItemChoice(app.hits.heldItemModal, x, y);
    return;
  }

  if (app.enhancements.pendingCoreChoices && app.hits.coreModal) {
    if (app.pendingReplaceCoreId !== null) {
      if (
        app.hits.coreModal.cancelReplaceButton &&
        pointInRect(app.hits.coreModal.cancelReplaceButton, x, y)
      ) {
        app.hoveredCoreCancelReplace = true;
        return;
      }
      if (app.hits.coreModal.replaceSlots) {
        for (const slot of app.hits.coreModal.replaceSlots) {
          if (pointInRect(slot.rect, x, y)) {
            app.hoveredCoreReplaceIndex = slot.slotIndex;
            break;
          }
        }
      }
      return;
    }
    if (
      app.hits.coreModal.skipButton &&
      pointInRect(app.hits.coreModal.skipButton, x, y)
    ) {
      app.hoveredCoreSkip = true;
      return;
    }
    if (
      app.hits.coreModal.rerollButton &&
      pointInRect(app.hits.coreModal.rerollButton, x, y)
    ) {
      app.hoveredCoreReroll = true;
      return;
    }
    for (const c of app.hits.coreModal.choices) {
      if (pointInRect(c.rect, x, y)) {
        app.hoveredCoreId = c.coreId;
        break;
      }
    }
    return;
  }

  if (app.shopOpen && app.hits.crystalShop) {
    if (app.pendingShopReplaceOfferIndex !== null) {
      if (
        app.hits.crystalShop.cancelReplaceButton &&
        pointInRect(app.hits.crystalShop.cancelReplaceButton, x, y)
      ) {
        app.hoveredShopCancelReplace = true;
        return;
      }
      if (app.hits.crystalShop.replaceSlots) {
        for (const slot of app.hits.crystalShop.replaceSlots) {
          if (pointInRect(slot.rect, x, y)) {
            app.hoveredShopReplaceIndex = slot.slotIndex;
            break;
          }
        }
      }
      return;
    }
    if (pointInRect(app.hits.crystalShop.closeButton, x, y)) {
      app.hoveredShopClose = true;
      return;
    }
    if (pointInRect(app.hits.crystalShop.rerollButton, x, y)) {
      app.hoveredShopReroll = true;
      return;
    }
    for (const offerHit of app.hits.crystalShop.offers) {
      if (pointInRect(offerHit.rect, x, y)) {
        app.hoveredShopIndex = offerHit.index;
        break;
      }
    }
    return;
  }

  if (app.hits.battleChips) {
    if (
      app.hits.battleChips.shopButton &&
      pointInRect(app.hits.battleChips.shopButton, x, y)
    ) {
      app.hoveredChip = "shop";
    } else if (pointInRect(app.hits.battleChips.speedButton, x, y)) {
      app.hoveredChip = "speed";
    } else if (pointInRect(app.hits.battleChips.fateStoneToggle, x, y)) {
      app.hoveredChip = "fate_stones";
    } else if (pointInRect(app.hits.battleChips.formationPill, x, y)) {
      app.hoveredChip = "formation";
    }
  }

  if (app.hits.activeCoreBar) {
    for (const item of app.hits.activeCoreBar.items) {
      if (pointInRect(item.rect, x, y)) {
        app.hoveredActiveCoreId = item.coreId;
        return;
      }
    }
    for (const relic of app.hits.activeCoreBar.relicItems) {
      if (pointInRect(relic.rect, x, y)) {
        app.hoveredActiveRelicIndex = relic.index;
        return;
      }
    }
    for (const r of app.hits.activeCoreBar.emptyCoreRects) {
      if (pointInRect(r, x, y)) {
        app.hoveredEmptyLoadoutKind = "core";
        return;
      }
    }
    for (const r of app.hits.activeCoreBar.emptyRelicRects) {
      if (pointInRect(r, x, y)) {
        app.hoveredEmptyLoadoutKind = "relic";
        return;
      }
    }
  }

  if (app.hits.factionBar) {
    for (const row of app.hits.factionBar.rows) {
      if (pointInRect(row.rect, x, y)) {
        app.hoveredFactionId = row.factionId;
        break;
      }
    }
  }

  if (
    isUnitInspectorVisible(app) &&
    app.hits.inspector &&
    !hasBlockingModal(app) &&
    isPointInHudRect(app.hits.inspector.panel, x, y)
  ) {
    const insp = app.hits.inspector;
    for (const imp of insp.imprintHoverRects) {
      if (isPointInHudRect(imp.rect, x, y)) {
        app.hoveredInspectorTarget = {
          kind: "imprint",
          index: imp.index,
          skillId: imp.skillId,
          level: imp.level,
        };
        app.hoveredInspectorRect = imp.rect;
        return;
      }
    }
    if (insp.factionBoxRect && isPointInHudRect(insp.factionBoxRect, x, y)) {
      app.hoveredInspectorTarget = { kind: "faction_branch" };
      app.hoveredInspectorRect = insp.factionBoxRect;
      return;
    }
    if (insp.heldItemCardRect && isPointInHudRect(insp.heldItemCardRect, x, y)) {
      app.hoveredInspectorTarget = { kind: "held_item" };
      app.hoveredInspectorRect = insp.heldItemCardRect;
      return;
    }
    if (insp.ascensionCardRect && isPointInHudRect(insp.ascensionCardRect, x, y)) {
      app.hoveredInspectorTarget = { kind: "ascension" };
      app.hoveredInspectorRect = insp.ascensionCardRect;
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// 帧更新与渲染
// ---------------------------------------------------------------------------

function update(app: AppState, dt: number): void {
  app.timeSec += dt;
  syncBgm(app);
  if (app.screen !== "game") {
    return;
  }

  const effSpeed = getEffectiveBattleSpeed(app.battleSpeed);
  const fxDt =
    app.run.phase === "battle" && !app.paused ? dt * Math.min(2.25, effSpeed) : dt;
  updateBattleEffects(app.fx, fxDt);

  if (app.absorbToast) {
    app.absorbToast.remainingSec -= dt;
    if (app.absorbToast.remainingSec <= 0) {
      app.absorbToast = null;
    }
  }
  if (app.modalToast) {
    app.modalToast.remainingSec -= dt;
    if (app.modalToast.remainingSec <= 0) {
      app.modalToast = null;
    }
  }

  if (app.paused) {
    return;
  }

  if (app.nudgeAnim) {
    app.nudgeAnim.elapsed += dt;
    if (app.nudgeAnim.elapsed >= app.nudgeAnim.duration) {
      app.nudgeAnim = null;
    }
  }

  if (app.spinningTimer > 0) {
    app.spinningTimer = Math.max(0, app.spinningTimer - dt);
    const spinElapsed = SLOT_SPIN_TOTAL_SEC - app.spinningTimer;

    while (
      app.stoppedReelCount < 3 &&
      spinElapsed >= SLOT_REEL_STOP_TIMES[app.stoppedReelCount]
    ) {
      const colIdx = app.stoppedReelCount;
      app.stoppedReelCount += 1;
      app.sfx.play("reel_stop", {
        pitch: 0.9 + colIdx * 0.11,
        volume: 0.82 + colIdx * 0.08,
      });
    }

    if (spinElapsed < SLOT_REEL_STOP_TIMES[2]) {
      const tickInterval = 0.072 + app.stoppedReelCount * 0.02;
      app.reelTickAccum += dt;
      if (app.reelTickAccum >= tickInterval) {
        app.reelTickAccum -= tickInterval;
        if (!document.hidden) {
          app.sfx.play("reel_tick", { pitch: 0.95 + (app.timeSec % 0.16), volume: 0.52 });
        }
      }
    }

    if (app.spinningTimer === 0) {
      finishPendingSpin(app);
    }
  }

  if (app.run.phase === "battle") {
    let remaining = dt * effSpeed;
    const coreSummary = summarizeCoreEffects(app.enhancements.activeCoreIds);
    while (remaining > 0.0001 && app.run.phase === "battle") {
      const step = Math.min(BATTLE_SUBSTEP_DT, remaining);
      remaining -= step;
      const { run: nextRun, events } = tickRunBattle(app.run, step, {
        eggHatchBonusLv: coreSummary.eggHatchBonusLv,
        eggHatchExtraStatPct: coreSummary.eggHatchExtraStatPct,
        endlessWaveBuilder: (nextWaveNumber) =>
          buildEndlessWave(app.activeMapId, app.activeDifficultyId, nextWaveNumber),
      });
      app.run = nextRun;
      if (events.length > 0) {
        handleBattleEvents(app, events);
      }
    }
  }
}

function drawGroundRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  lineWidth: number,
  dashed = false,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y + 2, rx, ry, 0, 0, Math.PI * 2);
  if (dashed) {
    ctx.setLineDash([7, 5]);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

function drawEntities(app: AppState): void {
  const { ctx, store } = app;
  if (!store) return;

  type DrawItem =
    | { kind: "ally"; y: number; unit: UnitInstance }
    | { kind: "enemy"; y: number; enemy: EnemyInstance };

  const items: DrawItem[] = [];
  for (const unit of getDisplayedUnits(app)) {
    if (!unit.alive) continue;
    items.push({ kind: "ally", y: unit.y, unit });
  }
  if (app.run.phase === "battle" && app.run.battle) {
    // 孵蛋中的神秘蛋不参战，但仍在后排安静显示倒计时晃动
    for (const unit of app.run.roster) {
      if (unit.alive && isIncubatingEgg(unit)) {
        items.push({ kind: "ally", y: unit.y, unit });
      }
    }
    for (const enemy of app.run.battle.enemies) {
      if (!enemy.alive) continue;
      items.push({ kind: "enemy", y: enemy.y, enemy });
    }
  }

  items.sort((a, b) => a.y - b.y);

  for (const item of items) {
    if (item.kind === "ally") {
      const unit = item.unit;
      const isDragged = app.dragState?.unitId === unit.instanceId;
      const isHoverTarget = app.dragState?.hoverTargetId === unit.instanceId;
      const isSelected = app.selectedUnitId === unit.instanceId;
      const isFeeder = app.feederId === unit.instanceId;
      const locked = isUnitLocked(app.enhancements, unit.instanceId);

      const drawX =
        isDragged && app.dragState
          ? app.dragState.currentX
          : unit.x + getUnitAttackBounce(unit);
      const bob =
        app.run.phase === "battle"
          ? 0
          : Math.sin(app.timeSec * 2.8 + unit.x * 0.05) * 2.2;
      const drawY = isDragged && app.dragState ? app.dragState.currentY + 24 : unit.y + bob;

      if (isHoverTarget) {
        drawGroundRing(ctx, drawX, drawY, 36, 13, "#22C55E", 4.5, true);
      } else if (isFeeder) {
        drawGroundRing(ctx, drawX, drawY, 32, 12, "#F97316", 4, true);
      } else if (isSelected) {
        drawGroundRing(ctx, drawX, drawY, 32, 12, "#38BDF8", 4);
      } else if (locked) {
        drawGroundRing(ctx, drawX, drawY, 28, 10, "rgba(245, 184, 46, 0.72)", 2.5);
      }

      // 孵蛋中的神秘宝可梦蛋：单独绘制晃动像素蛋与剩余波数角标（不泄露物种）
      if (isIncubatingEgg(unit)) {
        const rem = unit.eggWavesRemaining ?? 1;
        const wobbleFreq = rem <= 1 ? 14 : 6;
        const wobbleX = Math.round(Math.sin(app.timeSec * wobbleFreq + unit.x) * (rem <= 1 ? 3 : 1.5));
        drawSprite(ctx, store, "poke_egg", drawX + wobbleX, drawY, {
          width: 68,
          alpha: isDragged ? 0.86 : 1,
          shadow: true,
        });
        ctx.save();
        const tagText = `蛋·剩${rem}波`;
        const tagX = Math.round(drawX);
        const tagY = Math.round(drawY - 62);
        ctx.fillStyle = "#18181B";
        ctx.fillRect(tagX - 30, tagY - 9, 60, 18);
        ctx.fillStyle = rem <= 1 ? "#FACC15" : "#4ADE80";
        ctx.fillRect(tagX - 28, tagY - 7, 56, 14);
        ctx.font = 'bold 10px "Zpix", "Microsoft YaHei", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#18181B";
        ctx.fillText(tagText, tagX, tagY);
        ctx.restore();
        continue;
      }

      const form = getCurrentEvolutionForm(unit);
      const species = POKEMON_SPECIES[unit.speciesId];
      const spriteWidth = getUnitSpriteWidth(unit);
      const inBattle = app.run.phase === "battle" && "maxMana" in unit;
      const bUnit = inBattle ? (unit as BattleUnitState) : null;
      const manaRatio = bUnit
        ? bUnit.maxMana > 0
          ? bUnit.mana / bUnit.maxMana
          : undefined
        : hasActiveSkill(unit)
          ? 0
          : undefined;
      const manaGlow = bUnit
        ? bUnit.maxMana > 0 && (bUnit.mana >= bUnit.maxMana * 0.9 || bUnit.skillAnimTimer > 0)
        : false;
      const unitClip: PixelAnimClipName = bUnit
        ? bUnit.hitFlashTimer > 0
          ? "hurt"
          : bUnit.skillAnimTimer > 0
            ? "skill"
            : bUnit.attackAnimTimer > 0
              ? "attack"
              : bUnit.moving
                ? "walk"
                : "idle"
        : "idle";
      const unitClipTime = bUnit
        ? unitClip === "skill"
          ? Math.max(0, SKILL_ANIM_DURATION - bUnit.skillAnimTimer)
          : unitClip === "attack"
            ? Math.max(0, ATTACK_ANIM_DURATION - bUnit.attackAnimTimer)
            : unitClip === "hurt"
              ? Math.max(0, HIT_FLASH_DURATION - bUnit.hitFlashTimer)
              : app.timeSec + unit.x * 0.013
        : app.timeSec + unit.x * 0.013;
      const unitScale = unit.evolutionStage >= 3 ? 2.8 : unit.evolutionStage === 2 ? 2.5 : 2.2;

      const drewSheet =
        app.pixelSheets !== null &&
        drawPixelSheetFrame(ctx, app.pixelSheets, form.assetKey, unitClip, drawX, drawY, unitClipTime, {
          scale: unitScale,
          alpha: isDragged ? 0.86 : 1,
          rarityColor: RARITY_COLORS[unit.rarity],
          shieldRatio: getShieldRatio(unit),
          evolutionStage: unit.evolutionStage,
          hasHeldItem: unit.heldItemId !== null,
          level: unit.absorbLv,
          hpRatio:
            app.run.phase === "battle" && unit.maxHp > 0
              ? unit.hp / unit.maxHp
              : undefined,
          manaRatio,
          manaGlow,
          hitFlash: getUnitHitFlash(unit),
        });

      if (!drewSheet) {
        drawSprite(ctx, store, form.assetKey, drawX, drawY, {
          width: spriteWidth,
          alpha: isDragged ? 0.86 : 1,
          rarityColor: RARITY_COLORS[unit.rarity],
          shieldRatio: getShieldRatio(unit),
          evolutionStage: unit.evolutionStage,
          hasHeldItem: unit.heldItemId !== null,
          level: unit.absorbLv,
          hpRatio:
            app.run.phase === "battle" && unit.maxHp > 0
              ? unit.hp / unit.maxHp
              : undefined,
          hitFlash: getUnitHitFlash(unit),
        });
      }

      // 待觉醒携带道具提示
      if (unit.isEggHatched && !(unit.pendingHeldItemChoices && unit.pendingHeldItemChoices.length > 0)) {
        ctx.save();
        ctx.font = 'bold 10px "Zpix", "Microsoft YaHei", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#18181B";
        ctx.fillText("★6V", Math.round(drawX) + 1, Math.round(drawY - spriteWidth - 4) + 1);
        ctx.fillStyle = "#FDE047";
        ctx.fillText("★6V", Math.round(drawX), Math.round(drawY - spriteWidth - 4));
        ctx.restore();
      }
      if (unit.pendingHeldItemChoices && unit.pendingHeldItemChoices.length > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(app.timeSec * 6);
        ctx.save();
        ctx.beginPath();
        ctx.arc(drawX, drawY - spriteWidth - 10, 8 + pulse * 2.5, 0, Math.PI * 2);
        ctx.fillStyle = "#FACC15";
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = "#2B1E1A";
        ctx.stroke();
        ctx.font = '900 11px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#2B1E1A";
        ctx.fillText("!", drawX, drawY - spriteWidth - 10);
        ctx.restore();
      } else if (locked && app.run.phase === "prep") {
        // 锁定单位左上角金点
        ctx.save();
        ctx.beginPath();
        ctx.arc(drawX - spriteWidth * 0.34, drawY - spriteWidth * 0.65, 7, 0, Math.PI * 2);
        ctx.fillStyle = "#F5B82E";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#2B1E1A";
        ctx.stroke();
        ctx.font = '900 8px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#2B1E1A";
        ctx.fillText("锁", drawX - spriteWidth * 0.34, drawY - spriteWidth * 0.65 + 0.5);
        ctx.restore();
      } else if (app.run.phase === "prep" && species) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(drawX - spriteWidth * 0.36, drawY - 4, 5, 0, Math.PI * 2);
        ctx.fillStyle = ELEMENT_COLORS[species.element];
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = "#18181B";
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const enemy = item.enemy;
      const arch = ENEMY_ARCHETYPES[enemy.enemyId];
      if (!arch) continue;
      const attackBounce =
        enemy.attackAnimTimer > 0
          ? -Math.sin((enemy.attackAnimTimer / 0.22) * Math.PI) * 10
          : 0;
      const drawX = enemy.x + attackBounce;
      const drawY = enemy.y;
      const width = enemy.isBoss ? 124 : 76;
      const enemyClip: PixelAnimClipName =
        enemy.hitFlashTimer > 0
          ? "hurt"
          : enemy.skillAnimTimer > 0
            ? "skill"
            : enemy.attackAnimTimer > 0
              ? "attack"
              : enemy.moving
                ? "walk"
                : "idle";
      const enemyClipTime =
        enemyClip === "skill"
          ? Math.max(0, SKILL_ANIM_DURATION - enemy.skillAnimTimer)
          : enemyClip === "attack"
            ? Math.max(0, ATTACK_ANIM_DURATION - enemy.attackAnimTimer)
            : enemyClip === "hurt"
              ? Math.max(0, HIT_FLASH_DURATION - enemy.hitFlashTimer)
              : app.timeSec + enemy.x * 0.011;

      const idleH = app.pixelSheets?.getEntry(arch.assetKey)?.clips.idle.frameH ?? 48;
      const enemyScale = enemy.isBoss
        ? Math.min(3.0, Math.max(1.8, Math.round((168 / Math.max(40, idleH)) * 10) / 10))
        : Math.min(2.4, Math.max(1.6, Math.round((92 / Math.max(32, idleH)) * 10) / 10));

      const drewEnemySheet =
        app.pixelSheets !== null &&
        drawPixelSheetFrame(ctx, app.pixelSheets, arch.assetKey, enemyClip, drawX, drawY, enemyClipTime, {
          scale: enemyScale,
          isBoss: enemy.isBoss,
          rarityColor: enemy.isBoss ? "#C026D3" : undefined,
          hpRatio: enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0,
          manaRatio: enemy.maxMana > 0 ? enemy.mana / enemy.maxMana : undefined,
          manaGlow: enemy.maxMana > 0 && (enemy.mana >= enemy.maxMana * 0.9 || enemy.skillAnimTimer > 0),
          hitFlash: enemy.hitFlashTimer > 0,
        });

      if (enemy.enraged) {
        drawGroundRing(
          ctx,
          drawX,
          drawY + 4,
          enemy.isBoss ? 56 : 36,
          enemy.isBoss ? 22 : 14,
          "#EF4444",
          3,
          false,
        );
      }

      if (!drewEnemySheet) {
        const hasPng = store !== null && store.isReady(arch.assetKey);
        if (hasPng) {
          drawSprite(ctx, store, arch.assetKey, drawX, drawY, {
            width,
            rarityColor: enemy.isBoss ? "#C026D3" : undefined,
            hpRatio: enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0,
            hitFlash: enemy.hitFlashTimer > 0,
          });
        } else {
          // A07 新敌方素材未交付前的像素风格兜底徽章（清晰标注怪物名）
          const r = enemy.isBoss ? 44 : 28;
          ctx.save();
          ctx.fillStyle = "#18181B";
          ctx.fillRect(Math.round(drawX - r), Math.round(drawY - r * 1.45), r * 2, Math.round(r * 1.35));
          ctx.fillStyle = enemy.isBoss ? "#991B1B" : "#334155";
          ctx.fillRect(Math.round(drawX - r + 3), Math.round(drawY - r * 1.45 + 3), r * 2 - 6, Math.round(r * 1.35 - 6));
          ctx.fillStyle = enemy.isBoss ? "#FDE047" : "#F8FAFC";
          ctx.font = '900 12px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(arch.name.slice(0, 4), drawX, drawY - r * 0.78);
          const hpW = r * 2;
          const hpY = Math.round(drawY - r * 1.45 - 10);
          ctx.fillStyle = "#18181B";
          ctx.fillRect(Math.round(drawX - hpW / 2), hpY, hpW, 7);
          ctx.fillStyle = "#EF4444";
          const fillW = Math.round((hpW - 2) * Math.max(0, enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0));
          ctx.fillRect(Math.round(drawX - hpW / 2 + 1), hpY + 1, fillW, 5);
          ctx.restore();
        }
      }

      if (enemy.shieldHp && enemy.shieldHp > 0) {
        const sRatio = Math.min(1, enemy.shieldHp / Math.max(1, enemy.maxShieldHp ?? enemy.shieldHp));
        const sbW = enemy.isBoss ? 78 : 48;
        const sbX = Math.round(drawX - sbW / 2);
        const sbY = Math.round(drawY - (enemy.isBoss ? 104 : 70));
        ctx.save();
        ctx.fillStyle = "#18181B";
        ctx.fillRect(sbX, sbY, sbW, 6);
        ctx.fillStyle = "#E2E8F0";
        ctx.fillRect(sbX + 1, sbY + 1, Math.round((sbW - 2) * sRatio), 4);
        ctx.restore();
      }

      drawEnemyStatusEffects(
        ctx,
        drawX,
        drawY,
        enemy.isBoss,
        enemy.burnTimer,
        enemy.slowTimer,
        enemy.stunTimer,
        app.timeSec,
      );
    }
  }

  if (app.dragState) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(app.dragState.startX, app.dragState.startY - 20);
    ctx.lineTo(app.dragState.currentX, app.dragState.currentY - 12);
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = app.dragState.hoverTargetId ? "#22C55E" : "#F5B82E";
    ctx.stroke();
    ctx.restore();
  }
}

function renderMenu(app: AppState): void {
  const { ctx, store, metaSave } = app;
  const mods = computeMetaModifiers(metaSave);

  app.hits.startMenu = drawStartMenu(ctx, store, {
    stardust: metaSave.stardust,
    pokedexUnlockedCount: mods.pokedexCount,
    totalPokedexForms: POKEDEX_TOTAL_FORMS,
    selectedStarterId: metaSave.selectedStarterId,
    starterUnlocks: UNLOCKABLE_STARTERS.map((s) => ({
      speciesId: s.speciesId,
      unlocked: mods.unlockedStarters.includes(s.speciesId),
    })),
    unlockedElements: mods.unlockedElements,
    selectedSlotElements: metaSave.selectedSlotElements,
    selectedMapId: getSelectedMapId(metaSave),
    selectedDifficulty: getSelectedDifficulty(metaSave),
    clearedStageCount: countClearedStages(metaSave),
    totalStageCount: STAGE_MAP_LIST.length * DIFFICULTY_LIST.length,
    achievementCount: countClaimedAchievements(metaSave),
    achievementTotal: ACHIEVEMENT_LIST.length,
    bestEndlessExtra: metaSave.bestEndlessExtra ?? 0,
    bestEndlessWave: metaSave.bestEndlessWave ?? 0,
    hoveredStarterId: app.hoveredStarterId,
    hoveredButton: app.hoveredMenuButton,
    bgmMuted: app.bgm.isMuted(),
    sfxMuted: app.sfx.isMuted(),
    timeSec: app.timeSec,
  });

  if (app.menuModal === "stageSelect") {
    const selMapId = getSelectedMapId(metaSave);
    const selDiffId = getSelectedDifficulty(metaSave);
    const maps: StageSelectMapView[] = STAGE_MAP_LIST.map((m) => ({
      id: m.id,
      order: m.order,
      name: m.name,
      accentColor: m.accentColor,
      stardustMult: m.stardustMult,
      envTag: m.envTag,
      envDescription: m.envDescription,
      unlocked: isMapUnlocked(metaSave, m.id),
      requiresMapName: m.requiresClearMapId ? STAGE_MAPS[m.requiresClearMapId].name : undefined,
      clearedDiffs: {
        easy: isStageCleared(metaSave, m.id, "easy"),
        normal: isStageCleared(metaSave, m.id, "normal"),
        hard: isStageCleared(metaSave, m.id, "hard"),
      },
    }));
    const diffs: StageSelectDifficultyView[] = DIFFICULTY_LIST.map((d) => ({
      id: d.id,
      name: d.name,
      accentColor: d.accentColor,
      enemyHpMult: d.enemyHpMult,
      enemyAtkMult: d.enemyAtkMult,
      stardustMult: d.stardustMult,
      firstClearBonus: d.firstClearBonus,
      waveCount: d.waveCount,
      note: d.note,
      unlocked: isDifficultyUnlocked(metaSave, selMapId, d.id),
      cleared: isStageCleared(metaSave, selMapId, d.id),
      lockReason: d.id === "hard" ? `通关「${STAGE_MAPS[selMapId].name}」普通难度解锁` : undefined,
    }));
    app.hits.stageSelect = drawStageSelectModal(ctx, {
      maps,
      difficulties: diffs,
      selectedMapId: selMapId,
      selectedDifficulty: selDiffId,
      clearedCount: countClearedStages(metaSave),
      totalCount: STAGE_MAP_LIST.length * DIFFICULTY_LIST.length,
      hoveredMapId: app.hoveredStageMapId,
      hoveredDifficultyId: app.hoveredStageDiffId,
      hoveredAction: app.hoveredStageAction,
      assets: store,
      timeSec: app.timeSec,
    });
    app.hits.metaTree = null;
    app.hits.pokedex = null;
  } else if (app.menuModal === "metaTree") {
    const nodes: MetaNodeView[] = META_NODE_LIST.map((node) => {
      const rank = getMetaNodeRank(metaSave, node.id);
      const check = canUpgradeMetaNode(metaSave, node.id);
      return {
        id: node.id,
        branch: node.branch,
        name: node.name,
        description: node.description,
        rank,
        maxRank: node.maxRank,
        cost: node.cost,
        canBuy: check.ok,
        requires: node.requires,
      };
    });
    app.hits.metaTree = drawMetaTreeModal(ctx, {
      stardust: metaSave.stardust,
      activeBranch: app.metaBranch,
      nodes,
      hoveredNodeId: app.hoveredMetaNodeId,
      selectedNodeId: app.selectedMetaNodeId,
      deniedNodeId: app.deniedMetaNodeId,
      deniedAtSec: app.deniedMetaNodeAtSec,
      assets: store,
      timeSec: app.timeSec,
    });
    app.hits.pokedex = null;
  } else if (app.menuModal === "pokedex") {
    app.hits.pokedex = drawPokedexModal(ctx, store, {
      entries: metaSave.pokedex,
      elementFilter: app.pokedexFilter,
      page: app.pokedexPage,
      timeSec: app.timeSec,
    });
    app.hits.metaTree = null;
    app.hits.elementPool = null;
  } else if (app.menuModal === "elementPool") {
    if (mods.unlockedElements.length <= 5) {
      app.menuModal = "none";
      app.hits.elementPool = null;
    } else {
      const starterEl: ElementType =
        POKEMON_SPECIES[metaSave.selectedStarterId]?.element ?? "fire";
      app.hits.elementPool = drawElementPoolModal(ctx, {
        unlockedElements: mods.unlockedElements,
        selectedElements: metaSave.selectedSlotElements ?? [],
        starterElement: starterEl,
        hoveredElement: app.hoveredElementPoolEl,
        hoveredAction: app.hoveredElementPoolAction,
        timeSec: app.timeSec,
      });
    }
    app.hits.metaTree = null;
    app.hits.pokedex = null;
    app.hits.stageSelect = null;
  } else {
    app.hits.metaTree = null;
    app.hits.pokedex = null;
    app.hits.stageSelect = null;
    app.hits.elementPool = null;
  }
}

function renderGame(app: AppState): void {
  const { ctx, store, run } = app;
  if (!store) return;

  const shake = getScreenShakeOffset(app.fx, app.timeSec);

  // 1) 当前地图背景（支持 PNG 贴图覆盖 + 程序化像素生态 + 天气粒子）
  drawStageBackground(ctx, store, app.activeMapId, app.timeSec, shake.dx, shake.dy);

  // 战场震屏层
  ctx.save();
  ctx.translate(shake.dx, shake.dy);

  drawBattlefieldOverlays(
    ctx,
    app.spinningTimer > 0 ? "spinning" : run.phase,
    app.timeSec,
    app.dragState ? { x: app.dragState.currentX, y: app.dragState.currentY } : null,
    BATTLEFIELD_BOUNDS,
    isUnitInspectorVisible(app),
  );

  drawEntities(app);

  if (run.phase === "battle" && run.battle) {
    drawProjectiles(ctx, run.battle.projectiles, app.timeSec);
  }
  drawBattleEffects(ctx, app.fx);

  ctx.restore();

  // 2) 底部阵容图鉴托盘
  const selectedUnit = getRosterUnit(app, app.selectedUnitId);
  const feederUnit = getRosterUnit(app, app.feederId);
  const pairTargetId =
    feederUnit && selectedUnit && feederUnit.instanceId !== selectedUnit.instanceId
      ? selectedUnit.instanceId
      : null;

  app.hits.roster = drawRosterBar(ctx, {
    roster: run.roster,
    selectedUnitId: app.selectedUnitId,
    feederId: app.feederId,
    targetId: pairTargetId,
    page: app.rosterPage,
    assets: store,
    timeSec: app.timeSec,
  });

  // 3) 右侧 3×3 老虎机面板
  const nextSpinCost = getEffectiveNextSpinCost(app);
  const hasFreeSpin = app.freeSpinsAvailable > 0;
  const incubatingEggCount = run.roster.filter((u) => isIncubatingEgg(u)).length;
  const combatUnitCount = Math.max(0, run.roster.length - incubatingEggCount);
  const underCap = canSpinWithinCommandLimit(
    run.roster.length,
    app.enhancements,
    incubatingEggCount,
  ).ok;
  const canStartCap = canStartBattleWithinCommandLimit(
    run.roster.length,
    app.enhancements,
    incubatingEggCount,
  ).ok;
  const canInteractPrep = run.phase === "prep" && !app.paused && !hasBlockingModal(app);

  const extraNudgeCost =
    app.extraNudgesBoughtThisWave < MAX_EXTRA_NUDGES_PER_WAVE
      ? getExtraNudgeCost(app.extraNudgesBoughtThisWave)
      : null;

  app.hits.slot = drawSlotPanel(ctx, store, {
    grid: run.lastSpin?.grid ?? null,
    targetGrid: app.pendingSpinOutcome?.spinResult.grid ?? null,
    matches: run.lastSpin?.matches ?? [],
    spinningTimer: app.spinningTimer,
    spinDuration: SLOT_SPIN_TOTAL_SEC,
    spinSeed: app.spinSeed,
    activeElements: app.activeRunElements,
    nudgeAnim: app.nudgeAnim
      ? {
          column: app.nudgeAnim.column,
          direction: app.nudgeAnim.direction,
          progress: Math.min(1, app.nudgeAnim.elapsed / app.nudgeAnim.duration),
          exitedSymbol: app.nudgeAnim.exitedSymbol ?? null,
        }
      : null,
    nudgesRemaining: app.enhancements.nudgesRemaining,
    canNudge:
      canInteractPrep &&
      app.spinningTimer <= 0 &&
      run.lastSpin !== null &&
      underCap &&
      app.enhancements.nudgesRemaining > 0,
    extraNudgeCost,
    canBuyNudge:
      canInteractPrep &&
      app.spinningTimer <= 0 &&
      run.lastSpin !== null &&
      extraNudgeCost !== null &&
      run.gold >= extraNudgeCost,
    newlyMatchedPaylineIds: app.latestMatchedPaylineIds,
    showOddsPopover: app.showOddsPopover,
    oddsSummary: computeSlotOdds(getEffectiveSlotConfig(app)),
    baseOddsSummary: computeSlotOdds(app.baseMetaSlotConfig),
    coreCharge: (() => {
      const p = getCoreSpinProgress(run.totalSpins, app.coresOfferedCount);
      return { current: p.current, target: p.target, totalOffered: app.coresOfferedCount };
    })(),
    spinCost: nextSpinCost,
    canSpin:
      canInteractPrep &&
      app.spinningTimer <= 0 &&
      underCap &&
      (hasFreeSpin || run.gold >= nextSpinCost),
    spinBlockedByCap: !underCap,
    canStartBattle: canInteractPrep && app.spinningTimer <= 0 && canStartCap,
    phase: app.spinningTimer > 0 ? "spinning" : run.phase,
    spinsThisWave: run.spinsThisWave,
    timeSec: app.timeSec,
  });

  // 4) 左侧宝可梦详情 + 吞噬融合抽屉 + 右上角锁定徽章
  if (isUnitInspectorVisible(app) && selectedUnit) {
    const mods = computeMetaModifiers(app.metaSave);
    const locked = isUnitLocked(app.enhancements, selectedUnit.instanceId);
    const relCheck = canReleaseUnit(run.roster, selectedUnit.instanceId, app.enhancements.lockedUnitIds);
    app.hits.inspector = drawUnitInspector(ctx, store, selectedUnit, "none", {
      feeder: feederUnit,
      sameElementBonus: getCombinedSameElementBonus(app),
      awakeningLv: mods.awakeningLv,
      isLocked: locked,
      releaseGold: isIncubatingEgg(selectedUnit) ? null : getUnitReleaseGold(selectedUnit),
      canRelease: relCheck.ok,
      selectedReplaceSlotIndex: app.pendingReplaceSlotIndex,
      hoveredTarget: app.hoveredInspectorTarget,
      timeSec: app.timeSec,
    });
    app.hits.lockButton = drawLockBadgeButton(
      ctx,
      UNIT_DETAIL_PANEL_RECT.x + UNIT_DETAIL_PANEL_RECT.w - 54,
      UNIT_DETAIL_PANEL_RECT.y + 42,
      locked,
    );
  } else {
    app.hits.inspector = null;
    app.hits.lockButton = null;
  }

  // 5b) 编队超员红底警示条（置于战斗控制小组件之前，确保展开「试炼」下拉时不被遮挡）
  if (run.phase === "prep" && !canStartCap && combatUnitCount > app.enhancements.commandLimit) {
    const warnText = `编队超员（${combatUnitCount}/${app.enhancements.commandLimit}）！点底部宝可梦 → 点左侧「吞噬」或「放生」`;
    ctx.save();
    ctx.font = '900 12.5px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
    const warnW = Math.min(620, ctx.measureText(warnText).width + 36);
    const warnX = Math.round((LOGICAL_WIDTH - warnW) / 2);
    const warnY = app.absorbToast ? 196 : 162;
    ctx.fillStyle = "#18181B";
    ctx.fillRect(warnX, warnY, warnW, 34);
    ctx.fillStyle = "#DC2626";
    ctx.fillRect(warnX + 4, warnY + 4, warnW - 8, 26);
    ctx.fillStyle = "#FCA5A5";
    ctx.fillRect(warnX + 4, warnY + 4, warnW - 8, 2);
    ctx.fillStyle = "#FFFDF5";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(warnText, warnX + warnW / 2, warnY + 17.5);
    ctx.restore();
  }

  // 6) 战斗控制小组件（编队上限 / 1x·2x·4x 倍速 / 道馆试炼 Fate Stones）
  const fateViews: FateStoneView[] = app.enhancements.activeFateStones.map((entry) => {
    const def = FATE_STONES[entry.stoneId];
    return {
      stoneId: entry.stoneId,
      name: def?.name ?? entry.stoneId,
      tier: def?.tier ?? "C",
      progress: entry.progress,
      questTarget: def?.questTarget ?? 1,
      completed: entry.completed,
      questDescription: def?.questDescription,
      rewardDescription: def?.rewardDescription,
    };
  });
  const activeWave = getCurrentWave(run);
  const affixBadges = (activeWave.affixes ?? []).map((id) => ({
    name: ENEMY_AFFIX_DEFS[id].name,
    color: ENEMY_AFFIX_DEFS[id].colorHex,
  }));
  const renderMods = computeMetaModifiers(app.metaSave);
  if (app.battleSpeed > renderMods.maxBattleSpeed) {
    app.battleSpeed = renderMods.maxBattleSpeed;
  }
  app.hits.battleChips = drawBattleControlChips(ctx, {
    rosterCount: combatUnitCount,
    commandLimit: app.enhancements.commandLimit,
    speed: app.battleSpeed,
    maxUnlockedSpeed: renderMods.maxBattleSpeed,
    fateStones: fateViews,
    fateStonesExpanded: app.fateStonesExpanded,
    crystals: app.crystalState.crystals,
    shopOpen: app.shopOpen,
    hoveredChip: app.hoveredChip,
    affixBadges,
    assets: store,
    timeSec: app.timeSec,
  });

  // 7) 吞噬结算 Toast
  if (app.absorbToast) {
    app.hits.absorbToast = drawAbsorbResultToast(ctx, app.absorbToast.result, {
      timeSec: app.timeSec,
    });
  } else {
    app.hits.absorbToast = null;
  }

  // 7c) 右下角双槽装备栏（核心 X/M + 商店宝物 Y/N，整备/战斗常驻，悬停查看完整描述）
  app.hits.activeCoreBar = drawActiveCoreBar(ctx, {
    coreIds: app.enhancements.activeCoreIds,
    maxCores: renderMods.maxActiveCores,
    relicIds: app.crystalState.equippedRelics,
    maxRelics: renderMods.maxCrystalRelics,
    assets: store,
    hoveredCoreId: app.hoveredActiveCoreId,
    hoveredRelicIndex: app.hoveredActiveRelicIndex,
    hoveredEmptyKind: app.hoveredEmptyLoadoutKind,
    timeSec: app.timeSec,
  });

  // 8) 顶部 HUD 状态条
  const wave = getCurrentWave(run);
  const totalWaves = (run.waves ?? WAVES).length;
  const stageBadge = `${STAGE_MAPS[app.activeMapId].name}·${DIFFICULTIES[app.activeDifficultyId].name}`;
  app.hits.topHud = drawTopHud(ctx, store, {
    waveNumber: wave.waveNumber,
    totalWaves,
    endlessMode: run.endlessMode === true,
    stageLabel: stageBadge,
    waveTitle: wave.title,
    isBossWave: wave.isBossWave || isJudgmentWave(wave.waveNumber),
    gold: run.gold,
    baseHp: run.baseHp,
    maxBaseHp: run.maxBaseHp,
    phase: app.spinningTimer > 0 ? "spinning" : run.phase,
    paused: app.paused,
    muted: app.sfx.isMuted(),
    bgmMuted: app.bgm.isMuted(),
    spinsThisWave: run.spinsThisWave,
    timeSec: app.timeSec,
  });

  // 9) 胜利 / 失败 / 暂停遮罩
  if (run.phase === "victory" || run.phase === "defeat" || app.paused) {
    const rb = app.runRewardAwarded;
    const isEndlessDefeat = run.phase === "defeat" && run.endlessMode === true;
    const runAchBonus = app.runAchievementsUnlocked.reduce((s, a) => s + a.stardustReward, 0);
    const endlessAchBonus = app.endlessAchievementsUnlocked.reduce((s, a) => s + a.stardustReward, 0);
    const baseVictoryTotal = (rb?.total ?? 0) + runAchBonus;
    const endlessNewTotal = app.endlessBonusStardust + endlessAchBonus;
    const rewardTotal = baseVictoryTotal + endlessNewTotal;
    const endlessExtraCleared = Math.max(
      0,
      Math.max(run.baseWaveCount ?? DIFFICULTIES[app.activeDifficultyId].waveCount, run.waveIndex) -
        (run.baseWaveCount ?? DIFFICULTIES[app.activeDifficultyId].waveCount),
    );
    let rewardDetail: string | undefined;
    if (!app.paused && rb) {
      if (isEndlessDefeat) {
        const parts: string[] = [`通关已入账 +${baseVictoryTotal}`, `无尽追加 +${app.endlessBonusStardust}`];
        if (endlessAchBonus > 0) parts.push(`成就 +${endlessAchBonus}`);
        rewardDetail = parts.join(" · ");
      } else {
        const progressSum = rb.waveReward + rb.judgmentBonus + rb.victoryBonus;
        const mult = rb.stageMultiplier ?? 1;
        const firstClear = rb.firstClearBonus ?? 0;
        const jCount = rb.judgmentCount ?? (rb.judgmentBonus > 0 ? 1 : 0);
        const bCount = rb.bossCount ?? 0;
        const nodeTag = `审判×${jCount}/Boss×${bCount}`;
        const parts: string[] = [
          Math.abs(mult - 1) > 0.001
            ? `${nodeTag} ${progressSum}×${mult.toFixed(2).replace(/\.?0+$/, "")}`
            : `${nodeTag} ${progressSum}`,
        ];
        if (rb.newPokedexBonus > 0) parts.push(`+ 图鉴 ${rb.newPokedexBonus}`);
        if (firstClear > 0) parts.push(`+ 首通 ${firstClear}`);
        if (runAchBonus > 0) parts.push(`+ 成就 ${runAchBonus}`);
        rewardDetail = `星尘明细：${parts.join(" ")} = +${baseVictoryTotal}`;
      }
    }
    const activeAchList = isEndlessDefeat
      ? app.endlessAchievementsUnlocked
      : app.runAchievementsUnlocked;
    const achievementBanner =
      !app.paused && activeAchList.length > 0
        ? `解锁成就：${activeAchList.map((a) => `${a.name}(+${a.stardustReward})`).join("、")}`
        : undefined;
    app.hits.resultOverlay = drawResultOverlay(ctx, {
      kind:
        run.phase === "victory"
          ? "victory"
          : run.phase === "defeat"
            ? "defeat"
            : "paused",
      waveNumber: wave.waveNumber,
      totalWaves,
      endlessMode: run.endlessMode === true,
      endlessExtraCleared,
      gold: run.gold,
      baseHp: run.baseHp,
      maxBaseHp: run.maxBaseHp,
      totalSpins: run.totalSpins,
      primaryLabel:
        app.paused
          ? "继续战斗"
          : run.phase === "victory"
            ? `继续无尽（第 ${totalWaves + 1} 波）`
            : isEndlessDefeat
              ? endlessNewTotal > 0
                ? `返回大厅（无尽 +${endlessNewTotal} 已入账）`
                : "返回大厅"
              : `返回大厅（+${rewardTotal} 已入账）`,
      secondaryLabel:
        !app.paused && run.phase === "victory"
          ? `返回大厅（+${baseVictoryTotal} 已入账）`
          : undefined,
      subtitle:
        !app.paused && app.lastWaveMvpLabel
          ? `本局 MVP：${app.lastWaveMvpLabel}`
          : undefined,
      rewardDetail,
      achievementBanner,
      timeSec: app.timeSec,
    });
  } else {
    app.hits.resultOverlay = null;
  }

  // 10) 转盘核心 Core 3 选 1 弹窗（第 2/4/7 波通关，支持消耗秘境水晶刷新）
  if (app.enhancements.pendingCoreChoices && app.enhancements.pendingCoreChoices.length > 0) {
    const cards: CoreChoiceCardView[] = app.enhancements.pendingCoreChoices.map((coreId) => {
      const def = getCoreDef(coreId);
      return {
        coreId,
        name: def?.name ?? coreId,
        description: def?.description ?? "",
        rarity: def?.rarity ?? "rare",
      };
    });
    const rerollCost = getCoreRerollCost(app.crystalState.coreRerollsUsed);
    app.hits.coreModal = drawCoreChoiceModal(ctx, {
      choices: cards,
      hoveredCoreId: app.hoveredCoreId,
      crystals: app.crystalState.crystals,
      rerollCost,
      canReroll: app.crystalState.crystals >= rerollCost,
      hoveredReroll: app.hoveredCoreReroll,
      activeCoreIds: app.enhancements.activeCoreIds,
      maxCores: renderMods.maxActiveCores,
      pendingReplaceCoreId: app.pendingReplaceCoreId,
      hoveredReplaceSlotIndex: app.hoveredCoreReplaceIndex,
      hoveredSkip: app.hoveredCoreSkip,
      hoveredCancelReplace: app.hoveredCoreCancelReplace,
      feedbackBanner: app.modalToast
        ? { text: app.modalToast.text, tone: app.modalToast.tone }
        : null,
      assets: store,
      timeSec: app.timeSec,
    });
  } else {
    app.hits.coreModal = null;
  }

  // 10.2) 秘境水晶商店弹窗
  if (app.shopOpen) {
    const offerViews: CrystalShopOfferView[] = app.crystalState.shopOffers.map((offer, idx) => {
      const def = CRYSTAL_SHOP_ITEMS[offer.itemId];
      return {
        index: idx,
        itemId: offer.itemId,
        category: def.category,
        name: def.name,
        cost: def.cost,
        description: def.description,
        shortTag: def.shortTag,
        accentColor: def.accentColor,
        iconKind: def.iconKind,
        purchased: offer.purchased,
        affordable: app.crystalState.crystals >= def.cost,
        disabledReason:
          offer.itemId === "full_restore" && run.baseHp >= run.maxBaseHp
            ? "道馆生命已满"
            : undefined,
      };
    });
    app.hits.crystalShop = drawCrystalShopModal(ctx, {
      crystals: app.crystalState.crystals,
      offers: offerViews,
      rerollCost: CRYSTAL_SHOP_REROLL_COST,
      canReroll: app.crystalState.crystals >= CRYSTAL_SHOP_REROLL_COST,
      bonusSummary: buildCrystalBonusSummary(app.crystalState, renderMods.maxCrystalRelics),
      equippedRelics: app.crystalState.equippedRelics,
      maxRelics: renderMods.maxCrystalRelics,
      pendingReplaceOfferIndex: app.pendingShopReplaceOfferIndex,
      hoveredReplaceSlotIndex: app.hoveredShopReplaceIndex,
      hoveredCancelReplace: app.hoveredShopCancelReplace,
      hoveredOfferIndex: app.hoveredShopIndex,
      hoveredReroll: app.hoveredShopReroll,
      hoveredClose: app.hoveredShopClose,
      feedbackBanner: app.modalToast
        ? { text: app.modalToast.text, tone: app.modalToast.tone }
        : null,
      assets: store,
      timeSec: app.timeSec,
    });
  } else {
    app.hits.crystalShop = null;
  }

  // 10.5) 左侧紧凑像素阵营羁绊条（支持悬停展开 2/4/6 效果提示面板）
  {
    const mods = computeMetaModifiers(app.metaSave);
    const activeList = computeActiveFactions(run.roster, mods.unlockedFactions);
    if (activeList.length > 0 && !isUnitInspectorVisible(app)) {
      app.hits.factionBar = drawFactionSynergyBar(ctx, {
        entries: activeList,
        hoveredFactionId: app.hoveredFactionId,
        timeSec: app.timeSec,
      });
    } else {
      app.hits.factionBar = null;
    }
  }

  // 10.6) 左侧详情面板悬停说明浮层（流派/阵营 · 刻印 · 携带道具 · 突破进阶）
  if (
    isUnitInspectorVisible(app) &&
    selectedUnit &&
    app.hoveredInspectorTarget &&
    app.hoveredInspectorRect &&
    !hasBlockingModal(app)
  ) {
    const mods = computeMetaModifiers(app.metaSave);
    const activeList = computeActiveFactions(run.roster, mods.unlockedFactions);
    drawInspectorHoverTooltip(ctx, {
      unit: selectedUnit,
      target: app.hoveredInspectorTarget,
      anchorRect: app.hoveredInspectorRect,
      activeFactions: activeList,
      awakeningLv: mods.awakeningLv,
    });
  }

  // 11) 觉醒携带道具 3 选 1 弹窗（最高层模态）
  const modalUnit = getRosterUnit(app, app.heldItemModalUnitId);
  if (modalUnit && modalUnit.pendingHeldItemChoices && modalUnit.pendingHeldItemChoices.length > 0) {
    const mods = computeMetaModifiers(app.metaSave);
    app.hits.heldItemModal = drawHeldItemModalDetailed(ctx, {
      unit: modalUnit,
      choices: modalUnit.pendingHeldItemChoices,
      awakeningLv: getAwakeningLvForRarity(modalUnit.rarity, mods.awakeningLv),
      assets: store,
      hoveredItemId: app.hoveredItemId,
      timeSec: app.timeSec,
    });
  } else {
    app.hits.heldItemModal = null;
  }

  // 11b) 限界突破双属性 & 被动属性技能进阶 3 选 1 弹窗
  const ascUnit = getRosterUnit(app, app.ascensionModalUnitId);
  if (ascUnit && ascUnit.pendingAscensionChoices && ascUnit.pendingAscensionChoices.length === 3) {
    const form = getCurrentEvolutionForm(ascUnit);
    app.hits.ascensionModal = drawAscensionChoiceModal(ctx, {
      unitName: form.name,
      speciesId: ascUnit.speciesId,
      primaryType: ascUnit.element,
      choices: ascUnit.pendingAscensionChoices,
      hoveredSkillId: app.hoveredAscensionSkillId,
      timeSec: app.timeSec,
    });
  } else {
    app.hits.ascensionModal = null;
  }

  // 12) 二阶「进化流派二选一」像素弹窗（已接入 inRunWidgets.drawPromotionChoiceModal）
  const promoUnit = getRosterUnit(app, app.promotionModalUnitId);
  if (promoUnit && promoUnit.pendingPromotionChoices && promoUnit.pendingPromotionChoices.length === 2) {
    const mods = computeMetaModifiers(app.metaSave);
    const branches = getSpeciesPromotionBranches(promoUnit.speciesId);
    if (branches) {
      const form = getCurrentEvolutionForm(promoUnit);
      const curSummary = computeActiveFactions(run.roster, mods.unlockedFactions);
      const options = [0, 1].map((i): PromotionChoiceOptionView => {
        const branch = branches[i];
        const effId = resolveEffectiveFaction(branch.factionId, branch.fallbackFaction, mods.unlockedFactions);
        const currentCount = curSummary.find((f) => f.factionId === effId)?.count ?? 0;
        const fallbackNote =
          effId !== branch.factionId
            ? `(进阶阵营未解锁，暂计入${FACTIONS[effId].shortName})`
            : undefined;
        return {
          branchId: branch.id,
          branchName: branch.name,
          skillName: branch.skillName,
          description: branch.description,
          factionId: branch.factionId,
          effectiveFactionId: effId,
          currentCount,
          fallbackNote,
        };
      }) as [PromotionChoiceOptionView, PromotionChoiceOptionView];

      const pendingPromoCount = run.roster.filter(
        (u) => u.pendingPromotionChoices && u.pendingPromotionChoices.length === 2,
      ).length;
      app.hits.promotionModal = drawPromotionChoiceModal(ctx, {
        unitName: form.name,
        options,
        hoveredBranchId: app.hoveredBranchId,
        queueRemaining: pendingPromoCount,
        timeSec: app.timeSec,
      });
    } else {
      app.hits.promotionModal = null;
    }
  } else {
    app.hits.promotionModal = null;
  }

  // 13) 顶部居中「↻」二次确认像素横幅（置于最顶层，避免被老虎机或暂停遮罩挡住）
  if (app.timeSec <= app.restartConfirmUntilSec) {
    const remaining = Math.max(0, app.restartConfirmUntilSec - app.timeSec);
    const label = `再点一次右上角「↻」确认放弃本局返回大厅（${Math.max(1, Math.ceil(remaining))}s）`;
    const bw = 468;
    const bh = 38;
    const bx = Math.round((LOGICAL_WIDTH - bw) / 2);
    const by = 80;
    ctx.save();
    ctx.fillStyle = "#422006";
    ctx.fillRect(bx + 3, by + 3, bw, bh);
    ctx.fillStyle = "#FEF08A";
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = "#FEF9C3";
    ctx.fillRect(bx + 3, by + 3, bw - 6, 4);
    ctx.strokeStyle = "#713F12";
    ctx.lineWidth = 3;
    ctx.strokeRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
    ctx.font = '900 13px "Zpix", "Segoe UI", "Microsoft YaHei", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#422006";
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }
}

function render(app: AppState): void {
  if (!app.store) {
    renderLoadingScreen(app);
    return;
  }

  const scale = resizeCanvas(app.canvas);
  app.ctx.save();
  app.ctx.imageSmoothingEnabled = false;
  app.ctx.setTransform(scale, 0, 0, scale, 0, 0);

  if (app.screen === "menu") {
    renderMenu(app);
  } else {
    renderGame(app);
  }

  app.ctx.restore();
}

// ---------------------------------------------------------------------------
// 启动流程与 PWA Service Worker 注册
// ---------------------------------------------------------------------------

function advanceBackgroundSimulation(app: AppState, maxCatchupSec = 6.0): number {
  if (!app.store || app.screen !== "game" || app.paused) return 0;
  const now = performance.now();
  const rawDt = Math.max(0, (now - app.lastFrameNow) / 1000);
  app.lastFrameNow = now;
  let remaining = Math.min(maxCatchupSec, rawDt);
  let advanced = 0;
  while (remaining > 0.0001) {
    const step = Math.min(MAX_FRAME_DT, remaining);
    remaining -= step;
    const wasActive = app.run.phase === "battle" || app.spinningTimer > 0;
    update(app, step);
    if (wasActive) advanced += step;
    if (app.run.phase !== "battle" && app.spinningTimer <= 0) {
      break;
    }
  }
  return advanced;
}

function startLoop(app: AppState): void {
  app.lastFrameNow = performance.now();
  const tick = (now: number): void => {
    const rawDt = (now - app.lastFrameNow) / 1000;
    app.lastFrameNow = now;
    const dt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));

    update(app, dt);
    render(app);

    app.rafId = window.requestAnimationFrame(tick);
  };
  app.rafId = window.requestAnimationFrame(tick);

  // 切到后台标签页时主线程 rAF 与 setInterval 会被浏览器深度节流，
  // 优先启用轻量内联 Blob Web Worker 维持 200ms 心跳推进战斗与转盘。
  try {
    const workerSrc = "const id = setInterval(() => postMessage(0), 200); self.onmessage = (e) => { if (e.data === 'stop') clearInterval(id); };";
    const blob = new Blob([workerSrc], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => {
      if (!document.hidden) return;
      app.hiddenBgAdvancedSec += advanceBackgroundSimulation(app, 6.0);
    };
    app.bgWorker = worker;
  } catch {
    app.bgIntervalId = window.setInterval(() => {
      if (!document.hidden) return;
      app.hiddenBgAdvancedSec += advanceBackgroundSimulation(app, 6.0);
    }, 200);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      unlockAudio(app);
      app.hiddenBgAdvancedSec += advanceBackgroundSimulation(app, 12.0);
      app.lastFrameNow = performance.now();
      if (app.hiddenBgAdvancedSec >= 1.0 && app.screen === "game") {
        spawnFloatingText(app.fx, {
          x: LOGICAL_WIDTH / 2,
          y: 168,
          text: `后台已持续推进 ${Math.round(app.hiddenBgAdvancedSec)} 秒`,
          color: "#7DD3FC",
          strokeColor: "#0C4A6E",
          size: 16,
          vy: -20,
          duration: 1.8,
        });
      }
      app.hiddenBgAdvancedSec = 0;
      render(app);
    }
  });
}

async function boot(): Promise<void> {
  registerSkillVfxPack(FIRE_WATER_GRASS_SKILLS);
  registerSkillVfxPack(ELECTRIC_PSYCHIC_ENEMY_SKILLS);
  registerSkillVfxPack(NEW_ENEMY_SKILLS);
  registerSkillVfxPack(NEW_ALLY_SKILLS);

  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("Missing #game-canvas element in index.html");
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to acquire 2D canvas rendering context");
  }

  const metaSave = loadMetaSave();
  const audioPrefs = loadAudioPrefs();
  const sfx = createSfxPlayer({ volume: 0.7, muted: audioPrefs.sfxMuted });
  const bgm = createBgmPlayer(sfx, { volume: 0.75, muted: audioPrefs.bgmMuted });
  const initialSeed = (Date.now() >>> 0) || 1;
  const baseDefault = createNewRun(1).slotConfig;

  const app: AppState = {
    canvas,
    ctx,
    store: null,
    pixelSheets: null,
    loadError: null,
    loadProgress: { loaded: 0, total: 446 },
    sfx,
    bgm,
    pointer: null,
    metaSave,
    screen: "menu",
    menuModal: "none",
    metaBranch: "command",
    pokedexFilter: "all",
    pokedexPage: 0,
    hoveredStarterId: null,
    hoveredMenuButton: null,
    hoveredElementPoolEl: null,
    hoveredElementPoolAction: null,
    hoveredStageMapId: null,
    hoveredStageDiffId: null,
    hoveredStageAction: null,
    activeMapId: getSelectedMapId(metaSave),
    activeDifficultyId: getSelectedDifficulty(metaSave),
    hoveredMetaNodeId: null,
    selectedMetaNodeId: null,
    deniedMetaNodeId: null,
    deniedMetaNodeAtSec: -10,
    hoveredCoreId: null,
    hoveredCoreReroll: false,
    hoveredCoreSkip: false,
    pendingReplaceCoreId: null,
    hoveredCoreReplaceIndex: null,
    hoveredCoreCancelReplace: false,
    hoveredActiveCoreId: null,
    hoveredActiveRelicIndex: null,
    hoveredEmptyLoadoutKind: null,
    hoveredChip: null,
    run: createNewRun(initialSeed, { starterSpeciesId: metaSave.selectedStarterId }),
    activeRunElements: [...BASE_SLOT_ELEMENTS],
    baseMetaSlotConfig: buildMetaBaseSlotConfig(metaSave, baseDefault),
    enhancements: createInRunEnhancements(),
    crystalState: createCrystalRunState(initialSeed ^ 0x4242),
    shopOpen: false,
    pendingShopReplaceOfferIndex: null,
    hoveredShopReplaceIndex: null,
    hoveredShopCancelReplace: false,
    hoveredShopIndex: null,
    hoveredShopReroll: false,
    hoveredShopClose: false,
    battleSpeed: 1,
    fateStonesExpanded: false,
    clearedJudgment: false,
    waveBaseHpAtStart: INITIAL_BASE_HP,
    freeSpinsAvailable: 0,
    appliedFateGold: 0,
    appliedFateFreeSpins: 0,
    claimedPaylinesThisSpin: new Set(),
    nudgeColOffsets: [0, 0, 0],
    latestMatchedPaylineIds: new Set(),
    extraNudgesBoughtThisWave: 0,
    eggNestNudgesThisWave: 0,
    spinRebatesThisWave: 0,
    multiLineOverclockThisWave: 0,
    coresOfferedCount: 0,
    showOddsPopover: false,
    pendingReplaceSlotIndex: null,
    newPokedexKeysThisRun: [],
    runRewardAwarded: null,
    endlessExtraSettled: false,
    endlessBonusStardust: 0,
    runAchievementsUnlocked: [],
    endlessAchievementsUnlocked: [],
    restartConfirmUntilSec: 0,
    shownAbsorbTipThisRun: false,
    lastWaveMvpLabel: null,
    timeSec: 0,
    paused: false,
    selectedUnitId: null,
    feederId: null,
    rosterPage: 0,
    spinningTimer: 0,
    reelTickAccum: 0,
    spinSeed: 1,
    stoppedReelCount: 0,
    nudgeAnim: null,
    pendingSpinOutcome: null,
    promotionModalUnitId: null,
    hoveredBranchId: null,
    hoveredFactionId: null,
    hoveredInspectorTarget: null,
    hoveredInspectorRect: null,
    pinnedTooltip: false,
    heldItemModalUnitId: null,
    hoveredItemId: null,
    ascensionModalUnitId: null,
    hoveredAscensionSkillId: null,
    absorbToast: null,
    modalToast: null,
    dragState: null,
    fx: createBattleEffectsState(),
    lastHitSfxSec: -1,
    lastKoSfxSec: -1,
    lastSkillSfxSec: -1,
    hits: {
      startMenu: null,
      metaTree: null,
      pokedex: null,
      stageSelect: null,
      elementPool: null,
      topHud: null,
      slot: null,
      battleChips: null,
      lockButton: null,
      roster: null,
      inspector: null,
      heldItemModal: null,
      coreModal: null,
      activeCoreBar: null,
      crystalShop: null,
      factionBar: null,
      promotionModal: null,
      ascensionModal: null,
      absorbToast: null,
      resultOverlay: null,
    },
    lastFrameNow: 0,
    rafId: null,
    bgIntervalId: null,
    bgWorker: null,
    hiddenBgAdvancedSec: 0,
  };

  window.addEventListener("resize", () => render(app));
  renderLoadingScreen(app);

  // 分批并发加载（iOS WebKit 友好）并驱动真实加载进度条
  let assetDone = 0;
  let assetTotal = 290;
  let sheetDone = 0;
  let sheetTotal = 156;
  let lastPaintCount = 0;
  const syncProgress = (force = false): void => {
    const loaded = assetDone + sheetDone;
    const total = Math.max(1, assetTotal + sheetTotal);
    app.loadProgress = { loaded, total };
    if (force || loaded - lastPaintCount >= 8 || loaded >= total) {
      lastPaintCount = loaded;
      renderLoadingScreen(app);
    }
  };

  try {
    const [assetStore, sheetStore] = await Promise.all([
      loadAssetStore("assets/manifest.json", {
        concurrency: 16,
        onProgress: (done, total) => {
          assetDone = done;
          assetTotal = total;
          syncProgress();
        },
      }),
      loadPixelSheetStore("assets/sheets/sheets.json", {
        concurrency: 16,
        onProgress: (done, total) => {
          sheetDone = done;
          sheetTotal = total;
          syncProgress();
        },
      }),
    ]);
    syncProgress(true);
    app.store = assetStore;
    app.pixelSheets = sheetStore;
  } catch (err) {
    app.loadError = err instanceof Error ? err.message : String(err);
    renderLoadingScreen(app);
    return;
  }

  wireSaveBackupModal(app);

  app.pointer = createPointerController({
    target: canvas,
    onAction: (action) => handleInputAction(app, action),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
  });

  canvas.addEventListener("pointerdown", () => {
    unlockAudio(app);
  });
  window.addEventListener("touchend", () => {
    unlockAudio(app);
  }, { passive: true });
  window.addEventListener("keydown", () => {
    unlockAudio(app);
  }, { passive: true });

  canvas.addEventListener("pointermove", (ev: PointerEvent) => {
    if (!app.pointer || ev.pointerType === "touch") return;
    const pt = app.pointer.toLogicalPoint(ev.clientX, ev.clientY);
    handlePointerHover(app, pt.x, pt.y);
  });

  // 仅在生产构建注册离线 PWA Service Worker
  const isProd = (import.meta as { env?: { PROD?: boolean } }).env?.PROD === true;
  if (isProd && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
    });
  }

  startLoop(app);
}

void boot();

// ---------------------------------------------------------------------------
// 触屏提示锁定清理 & 大厅存档备份弹窗（iOS PWA 防丢保护）
// ---------------------------------------------------------------------------

function clearPinnedTooltips(app: AppState): void {
  app.pinnedTooltip = false;
  app.hoveredInspectorTarget = null;
  app.hoveredInspectorRect = null;
  app.hoveredActiveCoreId = null;
  app.hoveredActiveRelicIndex = null;
  app.hoveredFactionId = null;
}

function openSaveBackupModal(app: AppState): void {
  const modal = document.getElementById("save-backup-modal");
  const ta = document.getElementById("save-backup-textarea") as HTMLTextAreaElement | null;
  const status = document.getElementById("save-backup-status");
  if (!modal || !ta) return;
  const code = exportMetaSaveCode(app.metaSave);
  ta.value = code;
  if (status) status.textContent = `已生成压缩存档短码（${code.length} 字），可直接复制或粘贴旧版 JSON 导入。`;
  modal.classList.add("open");
}

function wireSaveBackupModal(app: AppState): void {
  const modal = document.getElementById("save-backup-modal");
  const ta = document.getElementById("save-backup-textarea") as HTMLTextAreaElement | null;
  const status = document.getElementById("save-backup-status");
  const btnCopy = document.getElementById("save-backup-copy");
  const btnImport = document.getElementById("save-backup-import");
  const btnClose = document.getElementById("save-backup-close");
  if (!modal || !ta || !btnCopy || !btnImport || !btnClose) return;

  const close = (): void => {
    modal.classList.remove("open");
    app.sfx.play("ui_cancel");
  };

  modal.addEventListener("click", (ev) => {
    if (ev.target === modal) close();
  });
  btnClose.addEventListener("click", close);

  btnCopy.addEventListener("click", () => {
    const code = exportMetaSaveCode(app.metaSave);
    ta.value = code;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard
        .writeText(code)
        .then(() => {
          if (status) status.textContent = `已复制压缩短码（${code.length} 字）！可发微信文件传输助手或粘贴到备忘录。`;
          app.sfx.play("ui_confirm");
        })
        .catch(() => {
          ta.focus();
          ta.select();
          if (status) status.textContent = `已全选压缩短码（${code.length} 字），请长按/Ctrl+C 手动复制。`;
        });
    } else {
      ta.focus();
      ta.select();
      if (status) status.textContent = `已全选压缩短码（${code.length} 字），请长按/Ctrl+C 手动复制。`;
    }
  });

  btnImport.addEventListener("click", () => {
    const raw = ta.value.trim();
    if (!raw) {
      if (status) status.textContent = "请先粘贴存档码再点击导入。";
      app.sfx.play("error");
      return;
    }
    const imported = importMetaSaveCode(raw);
    if (!imported) {
      if (status) status.textContent = "存档码格式无效或已损坏，未覆盖当前进度。";
      app.sfx.play("error");
      return;
    }
    app.metaSave = imported;
    persistMetaSave(app.metaSave);
    if (status) status.textContent = `导入成功！星尘 ${imported.stardust} · 已更新存档。`;
    app.sfx.play("ui_confirm");
    render(app);
  });
}
