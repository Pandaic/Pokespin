/**
 * SpinLegion（宝可梦 × Slotbound）3×3 属性老虎机面板（C05b → P11a 像素风）。
 *
 * 设计语言（GBA / DS 复古像素风）：全局 Zpix 像素字体、4px 深墨黑硬描边
 * （#18181B）、像素阶梯切角、内嵌亮暗倒角（bevel）与硬偏移像素阴影；
 * 绘制像素图前强制 `ctx.imageSmoothingEnabled = false`。所有坐标均处于
 * 1280×720 逻辑坐标系，绘制函数同时返回每个可点击控件的精确命中矩形。
 *
 * 本文件只负责「画」与「命中矩形」，不推进任何游戏状态。
 */

import type {
  ElementType,
  GamePhase,
  PaylineMatch,
  SlotGrid,
  SlotSymbolId,
  SpinResult,
} from "../core/types";
import type { LoadedAssetStore } from "../render/assetLoader";
import type { SlotOddsSummary } from "../engine";
import { drawSprite } from "../render/placeholderRenderer";

type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------
// 常量与类型
// ---------------------------------------------------------------------------

export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 面板外框尺寸（逻辑像素） */
export const SLOT_PANEL_WIDTH = 356;
export const SLOT_PANEL_HEIGHT = 500;
/** 默认左上角位置：位于 1280×720 画面右侧，避开顶部 HUD 与底部阵容条 */
export const SLOT_PANEL_DEFAULT_X = 910;
export const SLOT_PANEL_DEFAULT_Y = 94;
/** 面板默认外框矩形（与任务卡 / 输入层共用的固定布局常量） */
export const SLOT_PANEL_RECT: SlotRect = {
  x: SLOT_PANEL_DEFAULT_X,
  y: SLOT_PANEL_DEFAULT_Y,
  w: SLOT_PANEL_WIDTH,
  h: SLOT_PANEL_HEIGHT
};
/** 战斗阶段收起后的横向状态条高度 */
export const SLOT_PANEL_COLLAPSED_HEIGHT = 64;

/** 垂直滚轮动画共享时序常量（供绘制层与主循环对齐） */
export const SLOT_REEL_START_OFFSETS: readonly [number, number, number] = [0, 0.04, 0.08];
export const SLOT_REEL_LAUNCH_SEC = 0.075;
export const SLOT_REEL_STOP_TIMES: readonly [number, number, number] = [0.56, 0.86, 1.18];
export const SLOT_REEL_BOUNCE_SEC = 0.16;
export const SLOT_SPIN_TOTAL_SEC = 1.34;
export const SLOT_NUDGE_ANIM_SEC = 0.2;

const REEL_PITCH = 87;
const REEL_TOTAL_STEPS: readonly [number, number, number] = [10, 16, 23];

/** 像素风统一硬描边色（深墨黑，替代旧暖深棕） */
const OUTLINE = "#18181B";
/** 像素风统一字体栈（`zpix.woff2` 由 index.html 的 @font-face 加载） */
const FONT_FAMILY = '"Zpix", "Segoe UI", "Microsoft YaHei", monospace';
/** 像素倒角亮边（顶 / 左）—— GBA 游戏城亮白 */
const PIXEL_LIGHT = "#FFFFFF";
/** 像素倒角暗边（底 / 右）—— GBA 游戏城钢灰 */
const PIXEL_DARK = "#94A3B8";

const COLORS = {
  parchment: "#F1F5F9",
  parchmentLight: "#F8FAFC",
  parchmentShade: "#E2E8F0",
  gold: "#F5B82E",
  goldLight: "#FFD65C",
  goldDark: "#D9931A",
  goldDeep: "#B7791F",
  crimson: "#C8232C",
  crimsonLight: "#EF4444",
  crimsonDark: "#991B1B",
  frameRim: "#7F1D1D",
  frameWindow: "#450A0A",
  ink: "#18181B",
  inkSoft: "#334155",
  inkMuted: "#64748B",
  steel: "#CBD5E1",
  steelDark: "#64748B",
  blue: "#3E7BEA",
  violet: "#8B5CF6",
  violetDeep: "#5B21B6",
  grass: "#35C15A",
  grassDark: "#1E7F3C",
  water: "#3B9EFF",
  sky: "#38BDF8",
  fire: "#F0522B",
  fireLight: "#FFC83D",
  electric: "#FFD21F",
  pink: "#F472B6",
  white: "#FFFDF5"
} as const;

const SYMBOL_ORDER: readonly SlotSymbolId[] = [
  "fire",
  "water",
  "grass",
  "electric",
  "psychic",
  "ice",
  "dragon",
  "fighting",
  "steel",
  "dark",
  "normal",
  "joker"
];

const SYMBOL_ASSET_KEY: Readonly<Record<SlotSymbolId, string>> = {
  fire: "sym_fire",
  water: "sym_water",
  grass: "sym_grass",
  electric: "sym_electric",
  psychic: "sym_psychic",
  ice: "sym_ice",
  dragon: "sym_dragon",
  fighting: "sym_fighting",
  steel: "sym_steel",
  dark: "sym_dark",
  normal: "sym_normal",
  joker: "sym_joker"
};

/** 每个符号格子的柔和赛璐璐底色（与 render/placeholderRenderer 的符号主色对应） */
const SYMBOL_CELL_FILL: Readonly<Record<SlotSymbolId, string>> = {
  fire: "#FFE3D3",
  water: "#DCEBFF",
  grass: "#DFF6D8",
  electric: "#FFF3C4",
  psychic: "#EEE0FF",
  ice: "#D8F6FA",
  dragon: "#E0D7FF",
  fighting: "#FCDAD4",
  steel: "#E4EAF1",
  dark: "#DFD7E2",
  normal: "#F3EFE5",
  joker: "#FFEFC2"
};

const PAYLINE_COLORS: readonly string[] = [
  "#F59E0B",
  "#EF4444",
  "#3B82F6",
  "#22C55E",
  "#A855F7",
  "#EC4899",
  "#06B6D4",
  "#F97316"
];

/** 面板几何布局（不含业务状态，可独立用于命中测试 / 排版） */
export interface SlotPanelLayout {
  originX: number;
  originY: number;
  /** 羊皮纸主面板 */
  panel: SlotRect;
  /** 顶部红色标题缎带（略微压在面板上沿） */
  titleTab: SlotRect;
  /** 红色道馆转盘外框 */
  frame: SlotRect;
  /** 外框中央的深色窗口 */
  window: SlotRect;
  /** 3×3 符号格，行优先（index = row * 3 + col） */
  cells: SlotRect[];
  /** 状态提示细条 */
  statusStrip: SlotRect;
  /** 嵌入式 3 列单向下推按钮（Slotbound 风格） */
  nudgeColumnButtons: [SlotRect, SlotRect, SlotRect];
  /** 面板顶部左侧「+推 XX币」购买按钮 */
  buyNudgeButton: SlotRect;
  /** 面板顶部右侧「概率」弹窗按钮 */
  oddsButton: SlotRect;
  /** 大号「转动！」按钮（含宝可币费用胶囊） */
  spinButton: SlotRect;
  /** 「开始战斗」按钮 */
  startWaveButton: SlotRect;
}

/** 单列轻推滑动动画状态 */
export interface SlotNudgeAnimState {
  column: 0 | 1 | 2;
  direction: "up" | "down";
  progress: number;
  /** 本次轻推滑出视窗的旧符号（使底部滑出与顶部新入衔接自然） */
  exitedSymbol?: SlotSymbolId | null;
}

/** `drawSlotPanel` 的业务状态入参（任务卡 C05b 规定字段） */
export interface SlotPanelState {
  /** 当前显示的 3×3 符号网格；null 时绘制待机空槽 */
  grid: SlotGrid | null;
  /** 本次转动命中的连线（来自 SpinResult.matches），用于高亮连线 */
  matches: readonly PaylineMatch[];
  /** 滚轮旋转动画剩余时间（秒）；> 0 时播放高速滚动动画 */
  spinningTimer: number;
  /** 本次转动消耗（宝可币），显示在转动按钮上 */
  spinCost: number;
  /** 宝可币是否足够、允许点击「转动」 */
  canSpin: boolean;
  /** 可选：当前是否因编队超员而禁止转动（用于禁用态显示更直观的「编队超员」提示） */
  spinBlockedByCap?: boolean;
  /** 是否已进入可开战状态（允许点击「开始战斗」） */
  canStartBattle: boolean;
  /** 当前游戏阶段；`battle` 时面板自动收起为顶部细条 */
  phase: GamePhase;
  /** 可选：本波已转次数（仅用于状态提示文案） */
  spinsThisWave?: number;
  /** 可选：动画 / 呼吸高光用累计时间（秒），默认 0 */
  timeSec?: number;
  /** 可选：面板左上角逻辑坐标，默认 SLOT_PANEL_RECT */
  originX?: number;
  originY?: number;
  /** 可选：整体透明度 0..1，默认 1 */
  alpha?: number;
  /** 可选：本次转动的目标终态 3×3 网格，使三列依序减速精准落位 */
  targetGrid?: SlotGrid | null;
  /** 可选：本次转动总时长（秒），默认 SLOT_SPIN_TOTAL_SEC */
  spinDuration?: number;
  /** 可选：确定性随机种子（每次转动递增，决定滚轮中间符号条） */
  spinSeed?: number;
  /** 可选：本局激活的 5 个属性（滚轮转动动画仅闪过激活属性 + 蛋） */
  activeElements?: readonly ElementType[];
  /** 可选：单列轻推（Nudge）垂直滑动动画状态 */
  nudgeAnim?: SlotNudgeAnimState | null;
  /** 可选：当前波次剩余轻推次数（嵌入式单向下推） */
  nudgesRemaining?: number;
  /** 可选：当前是否允许执行轻推 */
  canNudge?: boolean;
  /** 可选：花币购买额外 1 次轻推的价格；null 表示本波已达购买上限 */
  extraNudgeCost?: number | null;
  /** 可选：当前是否足够金币/允许购买额外轻推 */
  canBuyNudge?: boolean;
  /** 可选：最近一次转动/轻推新命中的 paylineId 集合（用于区分旧线高亮） */
  newlyMatchedPaylineIds?: ReadonlySet<string>;
  /** 可选：是否展开「属性与稀有度概率」浮层 */
  showOddsPopover?: boolean;
  /** 可选：当前生效的属性/稀有度概率数据 */
  oddsSummary?: SlotOddsSummary | null;
  /** 可选：基础属性/稀有度概率（用于浮层展示 ±Δ% 增幅） */
  baseOddsSummary?: SlotOddsSummary | null;
  /** 可选：鼠标悬停的轻推列（0/1/2，仅视觉高亮） */
  hoveredNudgeColumn?: 0 | 1 | 2 | null;
  /** 可选：鼠标是否悬停在「+推 XX 币」按钮上（仅视觉高亮） */
  hoveredBuyNudge?: boolean;
  /** 可选：鼠标是否悬停在「概率」按钮上（仅视觉高亮） */
  hoveredOddsButton?: boolean;
  /** 可选：概率浮层中悬停的属性符号行（仅视觉高亮） */
  hoveredOddsSymbolId?: SlotSymbolId | null;
  /** 可选：概率浮层中悬停的稀有度行（仅视觉高亮） */
  hoveredOddsRarityId?: string | null;
  /** 可选：转盘核心充能进度（Slotbound 风格按转动次数触发核心 3 选 1） */
  coreCharge?: { current: number; target: number; totalOffered: number } | null;
}

/** `drawSlotPanel` 的返回值：可见区域 + 可点击控件的精确命中矩形 */
export interface SlotPanelHitBoxes {
  /** 面板可见外框（战斗阶段收起时为细条矩形） */
  rect: SlotRect;
  /** 「转动（消耗 XX 币）」按钮命中区；收起或不可见时为 0 面积矩形 */
  spinButton: SlotRect;
  /** 「开始战斗」按钮命中区；收起或不可见时为 0 面积矩形 */
  startWaveButton: SlotRect;
  /** 3×3 符号格矩形（行优先，可用于格子点击或提示定位） */
  cells: SlotRect[];
  /** 状态提示细条 */
  statusStrip: SlotRect;
  /** 嵌入式 3 列单向下推按钮命中区 */
  nudgeColumnButtons: readonly [SlotRect, SlotRect, SlotRect];
  /** 「+推 XX币」购买按钮命中区；不可用/隐藏时为 null */
  buyNudgeButton: SlotRect | null;
  /** 「概率」开关按钮命中区 */
  oddsButton: SlotRect;
  /** 概率浮层关闭区（展开时存在） */
  oddsCloseRect: SlotRect | null;
  /** 当前是否处于战斗阶段「收起」状态 */
  collapsed: boolean;
  /** 转动按钮当前是否可点击（canSpin 且不在旋转动画中） */
  spinEnabled: boolean;
  /** 开始战斗按钮当前是否可点击（canStartBattle 且不在战斗 / 旋转中） */
  startBattleEnabled: boolean;
  /** 本次转动消耗（宝可币） */
  spinCost: number;
}

export type SlotHitTarget =
  | { kind: "spin" }
  | { kind: "start_wave" }
  | { kind: "nudge_col"; column: 0 | 1 | 2 }
  | { kind: "buy_nudge" }
  | { kind: "toggle_odds" }
  | { kind: "cell"; cellIndex: number }
  | null;

// ---------------------------------------------------------------------------
// 基础绘图工具
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function font(weight: number, size: number): string {
  // 像素字体在偶数字号下最清晰：统一吸附到偶数像素
  const px = Math.max(8, Math.round(size / 2) * 2);
  return `${weight} ${px}px ${FONT_FAMILY}`;
}

/** 像素阶梯切角边长（按旧圆角半径推导，调用点零改动） */
function pixelNotch(r: number, w: number, h: number): number {
  const minSide = Math.min(Math.abs(w), Math.abs(h));
  if (minSide < 8) return 0;
  const want = r >= 12 ? 4 : r > 0 ? 2 : 0;
  return Math.max(0, Math.min(want, Math.floor(minSide / 4)));
}

/**
 * 像素阶梯直角路径（保留旧名 `roundRectPath` 以兼容全部调用点）：
 * 四角各挖一个 n×n 像素缺口，形成 GBA / DS 常见的阶梯切角。
 */
function roundRectPath(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const n = pixelNotch(r, w, h);
  if (n <= 0) {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    return;
  }
  ctx.moveTo(x + n, y);
  ctx.lineTo(x + w - n, y);
  ctx.lineTo(x + w - n, y + n);
  ctx.lineTo(x + w, y + n);
  ctx.lineTo(x + w, y + h - n);
  ctx.lineTo(x + w - n, y + h - n);
  ctx.lineTo(x + w - n, y + h);
  ctx.lineTo(x + n, y + h);
  ctx.lineTo(x + n, y + h - n);
  ctx.lineTo(x, y + h - n);
  ctx.lineTo(x, y + n);
  ctx.lineTo(x + n, y + n);
  ctx.closePath();
}

/**
 * 填充像素面板（可选硬描边）：描边改为「外层描边色 + 内层填充色」双层实心矩形，
 * 边缘完全无抗锯齿。
 */
function fillRoundRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  outlineWidth = 0
): void {
  const lw = Math.max(0, Math.round(outlineWidth));
  if (lw > 0 && w > lw * 2 && h > lw * 2) {
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = OUTLINE;
    ctx.fill();
    ctx.beginPath();
    roundRectPath(ctx, x + lw, y + lw, w - lw * 2, h - lw * 2, r);
    ctx.fillStyle = fill;
    ctx.fill();
    return;
  }
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** 像素阶梯圆盘（按 1px / 2px 像素块逐行铺色，无抗锯齿） */
function pixelDisc(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  const rr = Math.max(0.5, r);
  const step = rr >= 12 ? 2 : 1;
  const n = Math.ceil(rr / step);
  ctx.fillStyle = color;
  for (let iy = -n; iy < n; iy += 1) {
    const yc = iy * step + step / 2;
    const inside = rr * rr - yc * yc;
    if (inside <= 0) continue;
    const half = Math.floor(Math.sqrt(inside) / step) * step;
    if (half <= 0) continue;
    ctx.fillRect(Math.round(cx - half), Math.round(cy + iy * step), half * 2, step);
  }
}

interface PixelPanelOptions {
  fill: string;
  outline?: string;
  light?: string;
  dark?: string;
  outlineWidth?: number;
  shadow?: number;
}

/** 像素面板：硬偏移阴影 + 硬描边 + 内嵌亮暗倒角（bevel） */
function pixelPanel(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: PixelPanelOptions
): void {
  const lw = Math.max(2, Math.round(opts.outlineWidth ?? 4));
  const shadow = Math.max(0, Math.round(opts.shadow ?? 4));
  if (shadow > 0) {
    ctx.beginPath();
    roundRectPath(ctx, x + shadow, y + shadow, w, h, 16);
    ctx.fillStyle = "rgba(24, 24, 27, 0.42)";
    ctx.fill();
  }
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fillStyle = opts.outline ?? OUTLINE;
  ctx.fill();
  const ix = x + lw;
  const iy = y + lw;
  const iw = w - lw * 2;
  const ih = h - lw * 2;
  if (iw <= 4 || ih <= 4) return;
  ctx.beginPath();
  roundRectPath(ctx, ix, iy, iw, ih, 16);
  ctx.fillStyle = opts.fill;
  ctx.fill();
  ctx.fillStyle = opts.light ?? PIXEL_LIGHT;
  ctx.fillRect(ix, iy, iw, 2);
  ctx.fillRect(ix, iy, 2, ih);
  ctx.fillStyle = opts.dark ?? PIXEL_DARK;
  ctx.fillRect(ix, iy + ih - 2, iw, 2);
  ctx.fillRect(ix + iw - 2, iy, 2, ih);
}

function ellipsePath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, Math.PI * 2);
}

function fillCircle(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  outlineWidth = 0
): void {
  const lw = Math.max(0, Math.round(outlineWidth));
  if (lw > 0) {
    pixelDisc(ctx, cx, cy, r, OUTLINE);
    pixelDisc(ctx, cx, cy, Math.max(0.5, r - lw), fill);
    return;
  }
  pixelDisc(ctx, cx, cy, r, fill);
}

function starPath(
  ctx: Ctx,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotation = -Math.PI / 2
): void {
  const total = points * 2;
  ctx.beginPath();
  for (let i = 0; i < total; i += 1) {
    const radius = i % 2 === 0 ? outerR : innerR;
    const angle = rotation + (i * Math.PI) / points;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

/** 像素十字闪光（硬边 plus 形，替代旧四角星） */
function drawSparkle(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  color: string,
  alpha = 1
): void {
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  const rr = Math.max(1, Math.round(r));
  const arm = Math.max(1, Math.round(rr / 2));
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(cx - arm), Math.round(cy - rr), arm * 2, rr * 2);
  ctx.fillRect(Math.round(cx - rr), Math.round(cy - arm), rr * 2, arm * 2);
  ctx.restore();
}

/** 带粗描边的标题文字（赛璐璐风格） */
function outlinedText(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  fontStr: string,
  fill: string,
  stroke: string,
  lineWidth: number,
  align: CanvasTextAlign = "center"
): void {
  ctx.save();
  ctx.font = fontStr;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function fitText(ctx: Ctx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

// ---------------------------------------------------------------------------
// 几何布局
// ---------------------------------------------------------------------------

/**
 * 计算老虎机面板的全部几何矩形（纯函数，不触碰 canvas）。
 */
export function getSlotPanelLayout(
  originX: number = SLOT_PANEL_DEFAULT_X,
  originY: number = SLOT_PANEL_DEFAULT_Y
): SlotPanelLayout {
  const ox = originX;
  const oy = originY;

  const panel: SlotRect = { x: ox, y: oy, w: SLOT_PANEL_WIDTH, h: SLOT_PANEL_HEIGHT };
  const titleTab: SlotRect = { x: ox + 88, y: oy - 20, w: 180, h: 44 };
  const buyNudgeButton: SlotRect = { x: ox + 12, y: oy + 8, w: 72, h: 24 };
  const oddsButton: SlotRect = { x: ox + 272, y: oy + 8, w: 72, h: 24 };

  // 正方形红色道馆转盘：306×306，居中放在 356 宽的面板里（左右各留 25）
  const frame: SlotRect = { x: ox + 25, y: oy + 40, w: 306, h: 306 };
  const windowRect: SlotRect = { x: ox + 44, y: oy + 59, w: 268, h: 268 };

  // 3×3 格子：80×80，间距 7 → 共 254，窗口内四周留 7
  const cells: SlotRect[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      cells.push({
        x: ox + 51 + col * 87,
        y: oy + 66 + row * 87,
        w: 80,
        h: 80
      });
    }
  }

  const nudgeColumnButtons: [SlotRect, SlotRect, SlotRect] = [
    { x: ox + 51, y: oy + 349, w: 80, h: 24 },
    { x: ox + 138, y: oy + 349, w: 80, h: 24 },
    { x: ox + 225, y: oy + 349, w: 80, h: 24 },
  ];
  const statusStrip: SlotRect = { x: ox + 22, y: oy + 377, w: 312, h: 21 };
  const spinButton: SlotRect = { x: ox + 22, y: oy + 402, w: 312, h: 48 };
  const startWaveButton: SlotRect = { x: ox + 22, y: oy + 454, w: 312, h: 38 };

  return {
    originX: ox,
    originY: oy,
    panel,
    titleTab,
    frame,
    window: windowRect,
    cells,
    statusStrip,
    nudgeColumnButtons,
    buyNudgeButton,
    oddsButton,
    spinButton,
    startWaveButton
  };
}

/** 点是否落在矩形内（逻辑坐标） */
export function isPointInSlotRect(rect: SlotRect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function expandSlotRect(rect: SlotRect, pad: number): SlotRect {
  return { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 };
}

/**
 * 精确命中测试：按「转动 → 开始战斗 → 格子」的顺序判定，
 * 只有当前可点击（且面板未收起）的按钮才会命中。
 * 针对小尺寸按钮（概率 / +推 / 列1-3 轻推）提供 +4px 隐形触控容错区，适配 iPhone/iPad 手指点击。
 */
export function hitTestSlotPanel(
  hit: SlotPanelHitBoxes,
  x: number,
  y: number
): SlotHitTarget {
  if (!hit.collapsed && isPointInSlotRect(expandSlotRect(hit.oddsButton, 4), x, y)) {
    return { kind: "toggle_odds" };
  }
  if (!hit.collapsed && hit.oddsCloseRect && isPointInSlotRect(hit.oddsCloseRect, x, y)) {
    return { kind: "toggle_odds" };
  }
  if (!hit.collapsed && hit.buyNudgeButton && isPointInSlotRect(expandSlotRect(hit.buyNudgeButton, 4), x, y)) {
    return { kind: "buy_nudge" };
  }
  if (!hit.collapsed) {
    for (let col = 0; col < 3; col += 1) {
      if (isPointInSlotRect(expandSlotRect(hit.nudgeColumnButtons[col], 4), x, y)) {
        return { kind: "nudge_col", column: col as 0 | 1 | 2 };
      }
    }
  }
  if (hit.spinEnabled && isPointInSlotRect(hit.spinButton, x, y)) {
    return { kind: "spin" };
  }
  if (hit.startBattleEnabled && isPointInSlotRect(hit.startWaveButton, x, y)) {
    return { kind: "start_wave" };
  }
  if (!hit.collapsed) {
    for (let i = 0; i < hit.cells.length; i += 1) {
      if (isPointInSlotRect(hit.cells[i], x, y)) {
        return { kind: "cell", cellIndex: i };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 矢量符号徽记（assets 缺省时的内置赛璐璐图形）
// ---------------------------------------------------------------------------

/** 标准精灵球小徽记（用于空槽水印 / 按钮装饰） */
function drawPokeballGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  topColor: string,
  bottomColor: string,
  lineWidth = 3
): void {
  const lw = Math.max(2, Math.round(lineWidth));
  // 像素球体：外圈硬描边 + 上半顶色 + 中央横带 + 像素按钮
  pixelDisc(ctx, cx, cy, r, OUTLINE);
  pixelDisc(ctx, cx, cy, Math.max(1, r - lw), bottomColor);
  ctx.save();
  ctx.beginPath();
  ctx.rect(Math.round(cx - r), Math.round(cy - r), Math.round(r * 2), Math.round(r));
  ctx.clip();
  pixelDisc(ctx, cx, cy, Math.max(1, r - lw), topColor);
  ctx.restore();
  const bandH = Math.max(2, Math.round(r * 0.3));
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(
    Math.round(cx - r + lw),
    Math.round(cy - bandH / 2),
    Math.round((r - lw) * 2),
    bandH
  );
  pixelDisc(ctx, cx, cy, Math.max(2, r * 0.36), OUTLINE);
  pixelDisc(ctx, cx, cy, Math.max(1, r * 0.36 - lw * 0.7), COLORS.white);
}

function drawFireEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // 外层主焰
  ctx.beginPath();
  ctx.moveTo(2, -31);
  ctx.bezierCurveTo(12, -18, 27, -6, 24, 11);
  ctx.bezierCurveTo(22, 25, 10, 31, 0, 31);
  ctx.bezierCurveTo(-12, 31, -25, 24, -24, 9);
  ctx.bezierCurveTo(-23, -3, -13, -11, -11, -19);
  ctx.bezierCurveTo(-5, -12, -2, -18, 2, -31);
  ctx.closePath();
  ctx.fillStyle = COLORS.fire;
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
  // 内层亮黄焰心
  ctx.beginPath();
  ctx.moveTo(1, -5);
  ctx.bezierCurveTo(7, 3, 13, 9, 10, 17);
  ctx.bezierCurveTo(7, 25, -8, 26, -11, 16);
  ctx.bezierCurveTo(-13, 8, -6, 3, -3, -2);
  ctx.bezierCurveTo(-1, 1, 0, -1, 1, -5);
  ctx.closePath();
  ctx.fillStyle = COLORS.fireLight;
  ctx.fill();
  // 高光
  ellipsePath(ctx, -9, 10, 3.4, 6.4);
  ctx.fillStyle = "rgba(255, 253, 245, 0.75)";
  ctx.fill();
  ctx.restore();
}

function drawWaterEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.bezierCurveTo(12, -14, 25, -2, 25, 11);
  ctx.bezierCurveTo(25, 23, 14, 31, 0, 31);
  ctx.bezierCurveTo(-14, 31, -25, 23, -25, 11);
  ctx.bezierCurveTo(-25, -2, -12, -14, 0, -31);
  ctx.closePath();
  ctx.fillStyle = COLORS.water;
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
  // 底部深色水波
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(8, 26, 26, 12, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = "#2563EB";
  ctx.fill();
  ctx.restore();
  // 白高光
  ellipsePath(ctx, -9, 3, 5, 9);
  ctx.fillStyle = "rgba(255, 253, 245, 0.85)";
  ctx.fill();
  fillCircle(ctx, 9, 14, 3, "rgba(255, 253, 245, 0.8)", 0);
  ctx.restore();
}

function drawGrassEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-25, 23);
  ctx.bezierCurveTo(-27, -4, -8, -27, 26, -26);
  ctx.bezierCurveTo(27, 4, 10, 25, -25, 23);
  ctx.closePath();
  ctx.fillStyle = COLORS.grass;
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
  // 主叶脉
  ctx.beginPath();
  ctx.moveTo(-16, 15);
  ctx.lineTo(17, -17);
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.strokeStyle = COLORS.grassDark;
  ctx.stroke();
  // 侧叶脉
  for (const [mx, my, dx, dy] of [
    [-4, 3, -1, -11],
    [6, -8, 11, 1]
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + dx, my + dy);
    ctx.stroke();
  }
  // 高光
  ctx.save();
  ctx.translate(-7, -9);
  ctx.rotate(-0.72);
  ellipsePath(ctx, 0, 0, 7, 3.4);
  ctx.fillStyle = "rgba(255, 253, 245, 0.55)";
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawElectricEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(8, -32);
  ctx.lineTo(-20, 4);
  ctx.lineTo(-4, 4);
  ctx.lineTo(-10, 32);
  ctx.lineTo(21, -8);
  ctx.lineTo(5, -8);
  ctx.lineTo(13, -32);
  ctx.closePath();
  ctx.fillStyle = COLORS.electric;
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
  // 内侧高光折线
  ctx.beginPath();
  ctx.moveTo(4, -20);
  ctx.lineTo(-8, -1);
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(255, 253, 245, 0.85)";
  ctx.stroke();
  ctx.restore();
}

function drawPsychicEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // 眼白杏仁形
  ctx.beginPath();
  ctx.moveTo(-29, 0);
  ctx.quadraticCurveTo(0, -26, 29, 0);
  ctx.quadraticCurveTo(0, 26, -29, 0);
  ctx.closePath();
  ctx.fillStyle = "#F5ECFF";
  ctx.fill();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
  // 紫色虹膜
  fillCircle(ctx, 0, 0, 12, COLORS.violet, 3.6);
  // 螺旋纹
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0.4, Math.PI * 1.65);
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#E9D5FF";
  ctx.stroke();
  fillCircle(ctx, 2, -1, 3.6, COLORS.violetDeep, 0);
  fillCircle(ctx, 3, -3.2, 1.5, COLORS.white, 0);
  // 周围星点
  drawSparkle(ctx, -25, -20, 5.5, "#C084FC", 1);
  drawSparkle(ctx, 26, -18, 4.5, "#C084FC", 1);
  drawSparkle(ctx, 22, 21, 4, "#C084FC", 0.9);
  ctx.restore();
}

function drawJokerEmblem(ctx: Ctx, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  const r = 28;
  // 球体
  ctx.save();
  ellipsePath(ctx, 0, 0, r, r);
  ctx.fillStyle = COLORS.white;
  ctx.fill();
  ctx.clip();
  // 上半紫色
  ctx.fillStyle = "#8B5CF6";
  ctx.fillRect(-r, -r, r * 2, r);
  // 下半米白已有；粉色球顶凸起
  fillCircle(ctx, -17, -19, 6.4, COLORS.pink, 2.4);
  fillCircle(ctx, 17, -19, 6.4, COLORS.pink, 2.4);
  // 中缝 + 按钮
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(-r, -3.4, r * 2, 6.8);
  fillCircle(ctx, 0, 0, 10, COLORS.white, 3.4);
  fillCircle(ctx, 0, 0, 4, COLORS.pink, 2);
  // 金色 M 字徽
  ctx.font = font(900, 15);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText("M", 0, -12);
  ctx.fillStyle = "#FDE68A";
  ctx.fillText("M", 0, -12);
  ctx.restore();
  // 外描边
  ellipsePath(ctx, 0, 0, r, r);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // 高光
  drawSparkle(ctx, -20, -8, 4.5, "rgba(255,253,245,0.9)", 1);
  ctx.restore();
}

/** 绘制矢量符号徽记（半展幅约 30px，按 size 缩放） */
function drawSlotElementBadge(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  symbol: SlotSymbolId
): void {
  const s = size / 30;
  switch (symbol) {
    case "fire":
      drawFireEmblem(ctx, cx, cy, s);
      return;
    case "water":
      drawWaterEmblem(ctx, cx, cy, s);
      return;
    case "grass":
      drawGrassEmblem(ctx, cx, cy, s);
      return;
    case "electric":
      drawElectricEmblem(ctx, cx, cy, s);
      return;
    case "psychic":
      drawPsychicEmblem(ctx, cx, cy, s);
      return;
    case "ice":
    case "dragon":
    case "fighting":
    case "steel":
    case "dark":
    case "normal": {
      const palette: Readonly<Record<"ice" | "dragon" | "fighting" | "steel" | "dark" | "normal", [string, string, string]>> = {
        ice: ["#67E8F9", "#ECFEFF", "冰"],
        dragon: ["#6366F1", "#E0E7FF", "龙"],
        fighting: ["#DC2626", "#FEE2E2", "斗"],
        steel: ["#64748B", "#F1F5F9", "钢"],
        dark: ["#374151", "#E5E7EB", "恶"],
        normal: ["#A8A29E", "#FAFAF9", "普"],
      };
      const [main, hi, glyph] = palette[symbol];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      fillCircle(ctx, 0, 0, 26, main, 4);
      fillCircle(ctx, 0, -2, 19, hi, 0);
      outlinedText(ctx, glyph, 0, 2, font(900, 24), main, OUTLINE, 3.5);
      ctx.restore();
      return;
    }
    case "joker":
      drawJokerEmblem(ctx, cx, cy, s);
      return;
  }
}

// ---------------------------------------------------------------------------
// 面板各部件
// ---------------------------------------------------------------------------

function drawPanelShell(ctx: Ctx, layout: SlotPanelLayout): void {
  const { panel } = layout;
  // 像素外壳：硬偏移阴影 + 4px 硬描边 + 内嵌倒角
  pixelPanel(ctx, panel.x, panel.y, panel.w, panel.h, {
    fill: COLORS.parchment,
    outlineWidth: 4,
    shadow: 6
  });

  // 内部明暗色块（裁剪在像素内框里）
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, panel.x + 4, panel.y + 4, panel.w - 8, panel.h - 8, 16);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 253, 240, 0.72)";
  ctx.fillRect(panel.x, panel.y, panel.w, 138);
  ctx.fillStyle = "rgba(217, 147, 26, 0.16)";
  ctx.fillRect(panel.x, panel.y + panel.h - 62, panel.w, 62);
  // 像素斜纹装饰（阶梯像素块，替代旧斜向线条）
  ctx.fillStyle = "rgba(217, 147, 26, 0.12)";
  for (let i = 0; i < 4; i += 1) {
    for (let s = 0; s < 6; s += 1) {
      ctx.fillRect(panel.x + 250 + i * 34 + s * 8, panel.y + panel.h - 30 - s * 8, 8, 8);
    }
  }
  ctx.restore();

  // 四角金色像素铆钉
  for (const [sx, sy] of [
    [panel.x + 18, panel.y + 16],
    [panel.x + panel.w - 18, panel.y + 16],
    [panel.x + 18, panel.y + panel.h - 16],
    [panel.x + panel.w - 18, panel.y + panel.h - 16]
  ] as const) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(sx - 5, sy - 5, 10, 10);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
    ctx.fillStyle = PIXEL_LIGHT;
    ctx.fillRect(sx - 3, sy - 3, 2, 2);
  }
}

function drawTitleTab(ctx: Ctx, layout: SlotPanelLayout): void {
  const tab = layout.titleTab;
  pixelPanel(ctx, tab.x, tab.y, tab.w, tab.h, {
    fill: COLORS.crimson,
    light: COLORS.crimsonLight,
    dark: COLORS.crimsonDark,
    outlineWidth: 4,
    shadow: 4
  });
  // 两端像素金钉
  for (const studX of [tab.x + 18, tab.x + tab.w - 18]) {
    const sy = tab.y + tab.h / 2;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(studX - 5, sy - 5, 10, 10);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(studX - 3, sy - 3, 6, 6);
    ctx.fillStyle = PIXEL_LIGHT;
    ctx.fillRect(studX - 3, sy - 3, 2, 2);
  }
  outlinedText(
    ctx,
    "属性老虎机",
    tab.x + tab.w / 2,
    tab.y + tab.h / 2 + 1,
    font(900, 24),
    COLORS.parchmentLight,
    OUTLINE,
    4
  );
}

function drawSlotFrame(ctx: Ctx, layout: SlotPanelLayout): void {
  const { frame, window: win } = layout;
  // 红色道馆像素外壳（硬描边 + 亮暗倒角 + 硬偏移阴影）
  pixelPanel(ctx, frame.x, frame.y, frame.w, frame.h, {
    fill: COLORS.crimson,
    light: COLORS.crimsonLight,
    dark: COLORS.crimsonDark,
    outlineWidth: 4,
    shadow: 4
  });
  // 下半暗红色块（裁剪在像素内框里）
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, frame.x + 4, frame.y + 4, frame.w - 8, frame.h - 8, 16);
  ctx.clip();
  ctx.fillStyle = "rgba(180, 43, 32, 0.55)";
  ctx.fillRect(frame.x, frame.y + frame.h * 0.62, frame.w, frame.h);
  // 左上像素高光阶梯
  ctx.fillStyle = "rgba(255, 246, 224, 0.3)";
  for (let s = 0; s < 6; s += 1) {
    ctx.fillRect(frame.x + 12 + s * 8, frame.y + 8 + s * 8, 64 - s * 8, 8);
  }
  ctx.restore();
  // 白色像素饰边（4 条硬边）
  const trim = 4;
  const tx = frame.x + 12;
  const ty = frame.y + 12;
  const tw = frame.w - 24;
  const th = frame.h - 24;
  ctx.fillStyle = "#FFF6E0";
  ctx.fillRect(tx, ty, tw, trim);
  ctx.fillRect(tx, ty + th - trim, tw, trim);
  ctx.fillRect(tx, ty + trim, trim, th - trim * 2);
  ctx.fillRect(tx + tw - trim, ty + trim, trim, th - trim * 2);
  // 四角像素金铆钉
  for (const [bx, by] of [
    [frame.x + 24, frame.y + 24],
    [frame.x + frame.w - 24, frame.y + 24],
    [frame.x + 24, frame.y + frame.h - 24],
    [frame.x + frame.w - 24, frame.y + frame.h - 24]
  ] as const) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(bx - 6, by - 6, 12, 12);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(bx - 4, by - 4, 8, 8);
    ctx.fillStyle = PIXEL_LIGHT;
    ctx.fillRect(bx - 4, by - 4, 2, 2);
  }
  // 中央深色窗口
  fillRoundRect(ctx, win.x, win.y, win.w, win.h, 15, COLORS.frameWindow, 4);
}

/** 机台右侧机械拉杆（转动启动时下压并回弹） */
function drawSlotLever(ctx: Ctx, layout: SlotPanelLayout, spinElapsed: number): void {
  const { frame } = layout;
  let pull = 0;
  if (spinElapsed >= 0) {
    if (spinElapsed < 0.14) {
      pull = Math.sin((spinElapsed / 0.14) * (Math.PI / 2));
    } else if (spinElapsed < 0.42) {
      const u = (spinElapsed - 0.14) / 0.28;
      pull = Math.max(0, Math.cos(u * Math.PI * 0.5) * (1 - u * 0.35));
    }
  }

  const mountX = frame.x + frame.w - 2;
  const mountY = frame.y + frame.h * 0.52;
  const pivotX = mountX + 7;
  const pivotY = mountY;
  const armLen = 58;
  // 从斜向上（-74°）摆动到斜向下（+66°）
  const angle = -1.29 + pull * 2.44;
  const knobX = pivotX + Math.cos(angle) * armLen * 0.22 + 9;
  const knobY = pivotY + Math.sin(angle) * armLen;

  ctx.save();
  // 安装座落影
  fillRoundRect(ctx, mountX - 1, mountY - 22, 13, 48, 6, "rgba(27, 18, 24, 0.24)");
  // 金属支架底座
  fillRoundRect(ctx, mountX - 2, mountY - 24, 13, 48, 6, "#CBD5E1", 3.6);
  fillRoundRect(ctx, mountX + 1, mountY - 20, 4, 20, 2, "rgba(255, 255, 255, 0.65)");
  // 铰链圆轴
  fillCircle(ctx, pivotX + 1, pivotY, 6, "#64748B", 2.6);

  // 拉杆阴影线
  ctx.beginPath();
  ctx.moveTo(pivotX + 2, pivotY + 3);
  ctx.lineTo(knobX + 2, knobY + 3);
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(27, 18, 24, 0.2)";
  ctx.stroke();

  // 金属拉杆外描边
  ctx.beginPath();
  ctx.moveTo(pivotX + 1, pivotY);
  ctx.lineTo(knobX, knobY);
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // 金属拉杆本体
  ctx.beginPath();
  ctx.moveTo(pivotX + 1, pivotY);
  ctx.lineTo(knobX, knobY);
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#E2E8F0";
  ctx.stroke();

  // 球头（迷你精灵球配色）
  drawPokeballGlyph(ctx, knobX, knobY, 10.5, COLORS.crimson, COLORS.white, 3.2);
  // 球头高光
  fillCircle(ctx, knobX - 3.2, knobY - 4, 2.4, "rgba(255, 255, 255, 0.78)", 0);
  ctx.restore();
}

function drawSlotCell(
  ctx: Ctx,
  rect: SlotRect,
  fill: string,
  matched: boolean,
  pulse: number
): void {
  // 深色窗沿底座
  ctx.beginPath();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 15);
  ctx.fillStyle = COLORS.frameRim;
  ctx.fill();

  // 内层浅色格子（下方留出 3px 窗沿）
  ctx.beginPath();
  roundRectPath(ctx, rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 6, 13);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();

  // 顶部高光
  ctx.beginPath();
  roundRectPath(ctx, rect.x + 9, rect.y + 7, rect.w - 18, 8, 4);
  ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
  ctx.fill();

  if (matched) {
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 5, 14);
    ctx.lineWidth = 4.5 + pulse * 1.2;
    ctx.strokeStyle = "rgba(245, 184, 46, 0.95)";
    ctx.stroke();
    ctx.restore();
    drawSparkle(
      ctx,
      rect.x + rect.w - 13,
      rect.y + 12,
      6.5 + pulse * 1.5,
      "#FFF3B0",
      0.95
    );
  }
}

function drawPaylineOverlay(
  ctx: Ctx,
  layout: SlotPanelLayout,
  match: PaylineMatch,
  color: string
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const points = match.cells.map(([row, col]) => {
    const cell = layout.cells[row * 3 + col];
    return { x: cell.x + cell.w / 2, y: cell.y + cell.h / 2 - 1 };
  });
  const trace = (): void => {
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    });
  };
  // 深色衬边
  trace();
  ctx.save();
  ctx.globalAlpha *= 0.26;
  ctx.lineWidth = 7.5;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.restore();
  // 彩色连线
  trace();
  ctx.save();
  ctx.globalAlpha *= 0.72;
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function getReelStripSymbol(
  k: number,
  col: number,
  totalSteps: number,
  startGrid: SlotGrid | null,
  targetGrid: SlotGrid | null,
  spinSeed: number,
  pool: readonly SlotSymbolId[]
): SlotSymbolId | null {
  const symPool = pool.length > 0 ? pool : SYMBOL_ORDER;
  if (k >= 0 && k <= 2) {
    if (targetGrid) {
      return targetGrid[k][col];
    }
    if (startGrid) {
      return startGrid[k][col];
    }
    return symPool[positiveMod(spinSeed + col * 3 + k, symPool.length)];
  }
  if (k >= totalSteps && k <= totalSteps + 2) {
    return startGrid ? startGrid[k - totalSteps][col] : null;
  }
  return symPool[
    positiveMod(spinSeed * 17 + col * 11 + k * 5 + Math.floor(k / 3), symPool.length)
  ];
}

interface ReelKinematics {
  scrollCells: number;
  speedNorm: number;
  phase: "idle" | "launch" | "spin" | "bounce" | "locked";
  bounceFlash: number;
}

function computeReelKinematics(col: 0 | 1 | 2, spinElapsed: number): ReelKinematics {
  const colStart = SLOT_REEL_START_OFFSETS[col];
  const launchEnd = colStart + SLOT_REEL_LAUNCH_SEC;
  const colStop = SLOT_REEL_STOP_TIMES[col];
  const bounceEnd = colStop + SLOT_REEL_BOUNCE_SEC;
  const totalSteps = REEL_TOTAL_STEPS[col];

  if (spinElapsed <= colStart) {
    return { scrollCells: 0, speedNorm: 0, phase: "idle", bounceFlash: 0 };
  }
  if (spinElapsed < launchEnd) {
    const u = (spinElapsed - colStart) / SLOT_REEL_LAUNCH_SEC;
    return {
      scrollCells: -0.16 * Math.sin(u * Math.PI),
      speedNorm: 0.14,
      phase: "launch",
      bounceFlash: 0
    };
  }
  if (spinElapsed < colStop) {
    const u = (spinElapsed - launchEnd) / (colStop - launchEnd);
    const progress = 1 - Math.pow(1 - u, 1.85);
    return {
      scrollCells: totalSteps * progress,
      speedNorm: clamp(Math.pow(1 - u, 0.85), 0, 1),
      phase: "spin",
      bounceFlash: 0
    };
  }
  if (spinElapsed < bounceEnd) {
    const b = (spinElapsed - colStop) / SLOT_REEL_BOUNCE_SEC;
    const overshoot = 0.2 * Math.sin(b * Math.PI * 1.5) * Math.pow(1 - b, 1.6);
    return {
      scrollCells: totalSteps + overshoot,
      speedNorm: 0,
      phase: "bounce",
      bounceFlash: clamp(1 - b * 2.4, 0, 1)
    };
  }
  return { scrollCells: totalSteps, speedNorm: 0, phase: "locked", bounceFlash: 0 };
}

function symbolsCanMatch(a: SlotSymbolId, b: SlotSymbolId): boolean {
  return a === b || a === "joker" || b === "joker";
}

function hasCol2Reach(targetGrid: SlotGrid | null): boolean {
  if (!targetGrid) {
    return false;
  }
  const pairs: readonly [[number, number], [number, number]][] = [
    [[0, 0], [0, 1]],
    [[1, 0], [1, 1]],
    [[2, 0], [2, 1]],
    [[0, 0], [1, 1]],
    [[2, 0], [1, 1]]
  ];
  return pairs.some(([[r1, c1], [r2, c2]]) =>
    symbolsCanMatch(targetGrid[r1][c1], targetGrid[r2][c2])
  );
}

function drawEmptySlotGlyph(ctx: Ctx, cx: number, cy: number): void {
  ctx.save();
  ctx.globalAlpha *= 0.32;
  drawPokeballGlyph(ctx, cx, cy, 23, "#D8C39A", "#FFF5DF", 3.6);
  ctx.restore();
}

function drawReelTile(
  ctx: Ctx,
  rect: SlotRect,
  symbol: SlotSymbolId | null,
  matched: boolean,
  pulse: number,
  assets: LoadedAssetStore | null,
  speedNorm: number
): void {
  const fill =
    symbol === null
      ? "#EFE3C8"
      : speedNorm > 0.4
        ? "#FAF1DA"
        : SYMBOL_CELL_FILL[symbol];
  drawSlotCell(ctx, rect, fill, matched, pulse);

  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2 - 1;
  if (!symbol) {
    drawEmptySlotGlyph(ctx, cx, cy);
    return;
  }

  if (speedNorm > 0.45) {
    // 垂直速度线
    ctx.save();
    ctx.globalAlpha *= 0.14 * speedNorm;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    for (const dx of [-28, 28]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx, rect.y + 12);
      ctx.lineTo(cx + dx, rect.y + rect.h - 12);
      ctx.stroke();
    }
    ctx.restore();

    // 轻微向上运动残影
    ctx.save();
    ctx.globalAlpha *= 0.22 * speedNorm;
    if (assets) {
      ctx.imageSmoothingEnabled = false;
      drawSprite(ctx, assets, SYMBOL_ASSET_KEY[symbol], cx, cy - 13 * speedNorm, { width: 62 });
    } else {
      drawSlotElementBadge(ctx, cx, cy - 13 * speedNorm, 25, symbol);
    }
    ctx.restore();
  }

  const scaleY = 1 + speedNorm * 0.16;
  const scaleX = 1 - speedNorm * 0.08;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, scaleY);
  if (assets) {
    ctx.imageSmoothingEnabled = false;
    drawSprite(ctx, assets, SYMBOL_ASSET_KEY[symbol], 0, 0, { width: 66 });
  } else {
    drawSlotElementBadge(ctx, 0, 0, 27, symbol);
  }
  ctx.restore();
}

function drawSlotGrid(
  ctx: Ctx,
  layout: SlotPanelLayout,
  state: SlotPanelState,
  assets: LoadedAssetStore | null,
  timeSec: number,
  isSpinning: boolean,
  spinElapsed: number,
  col2Reach: boolean
): void {
  const grid = state.grid ?? null;
  const nudgeAnim = !isSpinning ? (state.nudgeAnim ?? null) : null;
  const matches = !isSpinning && !nudgeAnim && state.matches ? state.matches : [];
  const matchedCells = new Set<number>();
  for (const match of matches) {
    for (const [row, col] of match.cells) {
      matchedCells.add(row * 3 + col);
    }
  }
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
  const trackY = layout.window.y + 3;
  const trackH = layout.window.h - 6;

  // 列间金属分隔筋
  for (const divCol of [0, 1]) {
    const divX = layout.originX + 133 + divCol * REEL_PITCH;
    ctx.fillStyle = "#3E1118";
    ctx.fillRect(divX, trackY + 2, 3, trackH - 4);
    ctx.fillStyle = "rgba(255, 224, 178, 0.2)";
    ctx.fillRect(divX + 1, trackY + 4, 1, trackH - 8);
  }

  // 三条独立裁剪的垂直滚轮通道
  for (let colIdx = 0; colIdx < 3; colIdx += 1) {
    const col = colIdx as 0 | 1 | 2;
    const trackX = layout.originX + 49 + col * REEL_PITCH;
    const trackW = 84;

    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, trackX, trackY, trackW, trackH, 10);
    ctx.clip();

    // 凹槽滚筒底色
    ctx.fillStyle = "#48141C";
    ctx.fillRect(trackX, trackY, trackW, trackH);

    if (isSpinning) {
      const kine = computeReelKinematics(col, spinElapsed);
      const totalSteps = REEL_TOTAL_STEPS[col];
      const kMin = Math.floor(totalSteps - kine.scrollCells) - 1;
      const kMax = Math.ceil(totalSteps - kine.scrollCells) + 3;

      for (let k = kMin; k <= kMax; k += 1) {
        const visualRow = k - totalSteps + kine.scrollCells;
        const cellRect: SlotRect = {
          x: layout.originX + 51 + col * REEL_PITCH,
          y: layout.originY + 66 + visualRow * REEL_PITCH,
          w: 80,
          h: 80
        };
        if (cellRect.y + cellRect.h < trackY - 6 || cellRect.y > trackY + trackH + 6) {
          continue;
        }
        const reelPool: readonly SlotSymbolId[] =
          state.activeElements && state.activeElements.length > 0
            ? [...state.activeElements, "joker"]
            : SYMBOL_ORDER;
        const symbol = getReelStripSymbol(
          k,
          col,
          totalSteps,
          grid,
          state.targetGrid ?? null,
          state.spinSeed ?? 1,
          reelPool
        );
        drawReelTile(ctx, cellRect, symbol, false, pulse, assets, kine.speedNorm);
      }

      if (kine.bounceFlash > 0.01) {
        ctx.save();
        ctx.beginPath();
        roundRectPath(ctx, trackX + 2, trackY + 2, trackW - 4, trackH - 4, 9);
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgba(255, 246, 200, ${(kine.bounceFlash * 0.72).toFixed(3)})`;
        ctx.stroke();
        ctx.restore();
      }
    } else if (nudgeAnim && nudgeAnim.column === col && grid) {
      const p = clamp(nudgeAnim.progress, 0, 1);
      const eased =
        p >= 1
          ? 1
          : 1 - Math.pow(1 - p, 3) + Math.sin(p * Math.PI) * 0.045 * (1 - p);
      const offsetCells = nudgeAnim.direction === "up" ? 1 - eased : -(1 - eased);
      const nudgeSpeed = (1 - p) * 0.35;

      for (let r = -1; r <= 3; r += 1) {
        let sym: SlotSymbolId;
        if (nudgeAnim.direction === "down" && r === 3) {
          sym = nudgeAnim.exitedSymbol ?? grid[0][col];
        } else if (nudgeAnim.direction === "up" && r === -1) {
          sym = nudgeAnim.exitedSymbol ?? grid[2][col];
        } else {
          sym = grid[positiveMod(r, 3)][col];
        }
        const cellRect: SlotRect = {
          x: layout.originX + 51 + col * REEL_PITCH,
          y: layout.originY + 66 + (r + offsetCells) * REEL_PITCH,
          w: 80,
          h: 80
        };
        if (cellRect.y + cellRect.h < trackY - 6 || cellRect.y > trackY + trackH + 6) {
          continue;
        }
        drawReelTile(ctx, cellRect, sym, false, pulse, assets, nudgeSpeed);
      }
    } else {
      for (let row = 0; row < 3; row += 1) {
        const idx = row * 3 + col;
        const symbol = grid ? grid[row][col] : null;
        drawReelTile(
          ctx,
          layout.cells[idx],
          symbol,
          matchedCells.has(idx),
          pulse,
          assets,
          0
        );
      }
    }

    // 滚筒上下阶梯像素暗带（替代旧 createLinearGradient）
    ctx.fillStyle = "rgba(24, 24, 27, 0.34)";
    ctx.fillRect(trackX, trackY, trackW, 6);
    ctx.fillStyle = "rgba(24, 24, 27, 0.2)";
    ctx.fillRect(trackX, trackY + 6, trackW, 6);
    ctx.fillStyle = "rgba(24, 24, 27, 0.1)";
    ctx.fillRect(trackX, trackY + 12, trackW, 6);

    ctx.fillStyle = "rgba(24, 24, 27, 0.1)";
    ctx.fillRect(trackX, trackY + trackH - 18, trackW, 6);
    ctx.fillStyle = "rgba(24, 24, 27, 0.22)";
    ctx.fillRect(trackX, trackY + trackH - 12, trackW, 6);
    ctx.fillStyle = "rgba(24, 24, 27, 0.36)";
    ctx.fillRect(trackX, trackY + trackH - 6, trackW, 6);

    // 顶部像素玻璃反光细条
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(trackX + 6, trackY + 4, trackW - 12, 4);

    ctx.restore();
  }

  // 第 3 轮「听牌 Reach」金色脉冲预警边框
  if (col2Reach) {
    const reachX = layout.originX + 49 + 2 * REEL_PITCH;
    const reachW = 84;
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, reachX + 1, trackY + 1, reachW - 2, trackH - 2, 10);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = `rgba(255, 214, 92, ${(0.65 + pulse * 0.35).toFixed(3)})`;
    ctx.stroke();
    ctx.restore();

    const spA = timeSec * 5;
    drawSparkle(
      ctx,
      reachX + 12 + Math.cos(spA) * 4,
      trackY + 12 + Math.sin(spA) * 3,
      6.5 + pulse * 2,
      "#FFF3B0",
      0.95
    );
    drawSparkle(
      ctx,
      reachX + reachW - 12 - Math.cos(spA) * 4,
      trackY + trackH - 12 - Math.sin(spA) * 3,
      6.5 + pulse * 2,
      "#FFF3B0",
      0.95
    );
  }

  // 连线高亮覆盖层：已领奖旧线降亮显示，新命中线全亮
  if (!isSpinning && !nudgeAnim && matches.length > 0) {
    const newSet = state.newlyMatchedPaylineIds;
    matches.forEach((match, i) => {
      const isFresh = !newSet ? true : newSet.has(match.paylineId);
      ctx.save();
      if (!isFresh) {
        ctx.globalAlpha *= 0.36;
      }
      drawPaylineOverlay(ctx, layout, match, PAYLINE_COLORS[i % PAYLINE_COLORS.length]);
      ctx.restore();
    });
  }
}

const SYMBOL_LABELS_ZH: Readonly<Record<SlotSymbolId, string>> = {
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
  joker: "蛋",
};

const SYMBOL_CHIP_COLORS: Readonly<Record<SlotSymbolId, string>> = {
  fire: "#F97316",
  water: "#3B82F6",
  grass: "#22C55E",
  electric: "#FACC15",
  psychic: "#A855F7",
  ice: "#22D3EE",
  dragon: "#6366F1",
  fighting: "#DC2626",
  steel: "#64748B",
  dark: "#4B5563",
  normal: "#A8A29E",
  joker: "#F59E0B",
};

const RARITY_LABELS_ZH: Readonly<Record<string, string>> = {
  common: "普通",
  uncommon: "优秀",
  rare: "稀有",
  epic: "史诗",
  legendary: "传说",
};

const RARITY_CHIP_COLORS: Readonly<Record<string, string>> = {
  common: "#94A3B8",
  uncommon: "#22C55E",
  rare: "#3B82F6",
  epic: "#A855F7",
  legendary: "#F59E0B",
};

function drawEmbeddedNudgeRow(
  ctx: Ctx,
  layout: SlotPanelLayout,
  state: SlotPanelState,
  isSpinning: boolean
): void {
  const remaining = Math.max(0, Math.floor(state.nudgesRemaining ?? 0));
  const enabled = !isSpinning && state.canNudge === true && remaining > 0;
  for (let col = 0; col < 3; col += 1) {
    const r = layout.nudgeColumnButtons[col];
    const hovered = enabled && state.hoveredNudgeColumn === col;
    pixelPanel(ctx, r.x, r.y, r.w, r.h, {
      fill: enabled ? (hovered ? "#FFE08A" : COLORS.gold) : "#E5DBC8",
      light: enabled ? (hovered ? "#FFFDF5" : "#FFF6DF") : "#F5EFE2",
      dark: enabled ? (hovered ? COLORS.goldDark : COLORS.goldDeep) : "#8C7458",
      outline: enabled ? OUTLINE : "#8C7458",
      outlineWidth: 2,
      shadow: enabled ? (hovered ? 3 : 2) : 0,
    });
    if (hovered) {
      // 悬停内高光（2px 硬边亮条，无模糊）
      ctx.fillStyle = "rgba(255, 253, 245, 0.75)";
      ctx.fillRect(r.x + 4, r.y + 3, r.w - 8, 2);
    }
    // 像素向下箭头 + 列号：按实测文字宽度整体居中（80×24 按钮内左右留白对称）
    const cy = Math.round(r.y + r.h / 2);
    ctx.save();
    ctx.font = font(900, 12);
    const label = `列${col + 1}`;
    const labelW = Math.ceil(ctx.measureText(label).width);
    const arrowW = 10;
    const arrowGap = 5;
    const groupW = arrowW + arrowGap + labelW;
    const startX = Math.round(r.x + (r.w - groupW) / 2);
    const arrowCx = startX + arrowW / 2;
    // 单向下移三角（Slotbound 风格：仅向下推动一格）
    const arrowColor = enabled ? COLORS.ink : "#8C7D68";
    ctx.fillStyle = arrowColor;
    ctx.fillRect(arrowCx - 2, cy - 7, 4, 6);
    ctx.fillRect(arrowCx - 6, cy - 1, 12, 2);
    ctx.fillRect(arrowCx - 4, cy + 1, 8, 2);
    ctx.fillRect(arrowCx - 2, cy + 3, 4, 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = enabled ? COLORS.ink : "#6B5A44";
    ctx.fillText(label, startX + arrowW + arrowGap, cy + 0.5);
    ctx.restore();
  }
  // 左侧轻推余量角标（与 3 列按钮同高同基线，像素对齐）
  const badgeX = layout.originX + 12;
  const badgeY = layout.nudgeColumnButtons[0].y;
  const badgeW = 34;
  const badgeH = 24;
  const hasLeft = remaining > 0;
  pixelPanel(ctx, badgeX, badgeY, badgeW, badgeH, {
    fill: hasLeft ? "#FFE08A" : "#E5DBC8",
    light: hasLeft ? "#FFF9E0" : "#F5EFE2",
    dark: hasLeft ? COLORS.goldDeep : "#8C7458",
    outline: hasLeft ? OUTLINE : "#8C7458",
    outlineWidth: 2,
    shadow: 0,
  });
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = hasLeft ? "#6B3A0E" : "#6B5A44";
  ctx.fillText(
    fitText(ctx, `×${remaining}`, badgeW - 6),
    badgeX + badgeW / 2,
    badgeY + badgeH / 2 + 0.5
  );
  ctx.restore();
}

function drawSlotHeaderWidgets(
  ctx: Ctx,
  layout: SlotPanelLayout,
  state: SlotPanelState,
  showBuyNudge: boolean
): void {
  if (showBuyNudge && state.extraNudgeCost != null) {
    const b = layout.buyNudgeButton;
    const ok = state.canBuyNudge === true;
    const hovered = ok && state.hoveredBuyNudge === true;
    pixelPanel(ctx, b.x, b.y, b.w, b.h, {
      fill: ok ? (hovered ? "#FFD65C" : COLORS.gold) : "#E5DBC8",
      light: ok ? (hovered ? "#FFFBE8" : "#FFF6DF") : "#F5EFE2",
      dark: ok ? (hovered ? COLORS.goldDark : COLORS.goldDeep) : "#8C7458",
      outline: ok ? OUTLINE : "#8C7458",
      outlineWidth: 2,
      shadow: ok ? 2 : 0,
    });
    ctx.save();
    ctx.font = font(900, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ok ? COLORS.ink : "#6B5A44";
    ctx.fillText(
      fitText(ctx, `+推${state.extraNudgeCost}币`, b.w - 10),
      b.x + b.w / 2,
      b.y + b.h / 2 + 0.5
    );
    ctx.restore();
  }

  // 「概率」开关：中性羊皮纸底（次要按钮）→ 展开态亮金 + 下沉阴影
  const ob = layout.oddsButton;
  const active = state.showOddsPopover === true;
  const hovered = !active && state.hoveredOddsButton === true;
  pixelPanel(ctx, ob.x, ob.y, ob.w, ob.h, {
    fill: active ? COLORS.gold : hovered ? "#FFFDF5" : "#FFF6DC",
    light: active ? "#FFF6DF" : "#FFFFFF",
    dark: active ? COLORS.goldDeep : COLORS.parchmentShade,
    outlineWidth: 2,
    shadow: active ? 0 : 2,
  });
  // 像素柱状图徽记（3 根自左向右递增高柱）
  const iconX = ob.x + 12;
  const iconCy = Math.round(ob.y + ob.h / 2);
  ctx.fillStyle = active ? COLORS.ink : COLORS.inkSoft;
  ctx.fillRect(iconX, iconCy + 1, 3, 4);
  ctx.fillRect(iconX + 5, iconCy - 3, 3, 8);
  ctx.fillRect(iconX + 10, iconCy - 1, 3, 6);
  ctx.fillStyle = active ? "#FFF3C4" : COLORS.gold;
  ctx.fillRect(iconX + 5, iconCy - 3, 3, 2);
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(active ? "收起" : "概率", ob.x + ob.w - 26, ob.y + ob.h / 2 + 0.5);
  ctx.restore();
}

function drawOddsPopoverPanel(
  ctx: Ctx,
  layout: SlotPanelLayout,
  odds: SlotOddsSummary,
  state: SlotPanelState
): SlotRect {
  const rect: SlotRect = {
    x: layout.frame.x + 4,
    y: layout.frame.y + 4,
    w: layout.frame.w - 8,
    h: layout.frame.h - 8,
  };
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: "#FFF9E8",
    light: "#FFFEFA",
    dark: "#D8C49E",
    outlineWidth: 4,
    shadow: 4,
  });

  // ---- 标题带（红底白字，与面板标题缎带同语言） ----
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 30);
  ctx.fillStyle = COLORS.crimson;
  ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 26);
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 3);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.font = font(900, 12);
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.parchmentLight;
  ctx.fillText("属性与稀有度概率", rect.x + 14, rect.y + 17.5);
  ctx.font = font(800, 8);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255, 246, 224, 0.86)";
  ctx.fillText("点此收起", rect.x + rect.w - 12, rect.y + 17.5);
  ctx.restore();

  // 行悬停高亮底带（像素硬边色块）
  const drawRowBand = (ry: number, bandH: number): void => {
    ctx.fillStyle = "rgba(245, 184, 46, 0.24)";
    ctx.fillRect(rect.x + 6, Math.round(ry - bandH / 2), rect.w - 12, bandH);
  };

  // ---- 属性符号概率 ----
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText("当前属性符号概率", rect.x + 14, rect.y + 48);
  ctx.restore();

  const baseOdds = state.baseOddsSummary ?? null;
  odds.symbols.forEach((entry, i) => {
    const ry = rect.y + 66 + i * 20;
    if (state.hoveredOddsSymbolId === entry.id) {
      drawRowBand(ry, 18);
    }
    const basePct = baseOdds?.symbols.find((b) => b.id === entry.id)?.pct ?? entry.pct;
    const delta = entry.pct - basePct;
    const showDelta = Math.abs(delta) >= 0.2;
    ctx.save();
    // 属性色块（硬描边 2px 像素方块）
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rect.x + 12, ry - 6, 14, 12);
    ctx.fillStyle = SYMBOL_CHIP_COLORS[entry.id];
    ctx.fillRect(rect.x + 14, ry - 4, 10, 8);
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.fillRect(rect.x + 14, ry - 4, 10, 2);

    ctx.font = font(800, 12);
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(SYMBOL_LABELS_ZH[entry.id], rect.x + 32, ry + 0.5);

    // 概率条：硬描边槽 + 实心进度
    const barX = rect.x + 76;
    const barW = showDelta ? 96 : 132;
    const fillW = Math.max(0, Math.min(barW, Math.round(barW * Math.min(1, entry.probability * 2.2))));
    ctx.fillStyle = "#C9B185";
    ctx.fillRect(barX - 1, ry - 6, barW + 2, 12);
    ctx.fillStyle = "#E7D9BD";
    ctx.fillRect(barX, ry - 5, barW, 10);
    ctx.fillStyle = SYMBOL_CHIP_COLORS[entry.id];
    ctx.fillRect(barX, ry - 5, fillW, 10);
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    ctx.fillRect(barX, ry - 5, fillW, 2);

    ctx.font = font(800, showDelta ? 10.5 : 12);
    ctx.textAlign = "right";
    if (showDelta) {
      ctx.fillStyle = delta > 0 ? "#15803D" : "#B45309";
      const sign = delta > 0 ? "+" : "";
      ctx.fillText(`${sign}${delta.toFixed(1)}%`, rect.x + rect.w - 58, ry + 0.5);
    }
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(`${entry.pct.toFixed(1)}%`, rect.x + rect.w - 14, ry + 0.5);
    ctx.restore();
  });

  // 分隔线
  ctx.fillStyle = "#D8C49E";
  ctx.fillRect(rect.x + 12, rect.y + 182, rect.w - 24, 2);

  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText("召唤稀有度概率", rect.x + 14, rect.y + 198);
  ctx.restore();

  odds.rarities.forEach((entry, i) => {
    const ry = rect.y + 214 + i * 16;
    if (state.hoveredOddsRarityId === entry.id) {
      drawRowBand(ry, 15);
    }
    const basePct = baseOdds?.rarities.find((b) => b.id === entry.id)?.pct ?? entry.pct;
    const delta = entry.pct - basePct;
    const showDelta = Math.abs(delta) >= 0.2;
    ctx.save();
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rect.x + 14, ry - 5, 10, 10);
    ctx.fillStyle = RARITY_CHIP_COLORS[entry.id] ?? "#94A3B8";
    ctx.fillRect(rect.x + 16, ry - 3, 6, 6);

    ctx.font = font(800, 12);
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(RARITY_LABELS_ZH[entry.id] ?? entry.id, rect.x + 32, ry + 0.5);

    const barX = rect.x + 76;
    const barW = showDelta ? 96 : 132;
    const fillW = Math.max(0, Math.min(barW, Math.round(barW * Math.min(1, entry.probability))));
    ctx.fillStyle = "#C9B185";
    ctx.fillRect(barX - 1, ry - 5, barW + 2, 10);
    ctx.fillStyle = "#E7D9BD";
    ctx.fillRect(barX, ry - 4, barW, 8);
    ctx.fillStyle = RARITY_CHIP_COLORS[entry.id] ?? "#94A3B8";
    ctx.fillRect(barX, ry - 4, fillW, 8);
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    ctx.fillRect(barX, ry - 4, fillW, 2);

    ctx.font = font(800, showDelta ? 10.5 : 12);
    ctx.textAlign = "right";
    if (showDelta) {
      ctx.fillStyle = delta > 0 ? "#15803D" : "#B45309";
      const sign = delta > 0 ? "+" : "";
      ctx.fillText(`${sign}${delta.toFixed(1)}%`, rect.x + rect.w - 58, ry + 0.5);
    }
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(`${entry.pct.toFixed(1)}%`, rect.x + rect.w - 14, ry + 0.5);
    ctx.restore();
  });

  return rect;
}

function drawStatusStrip(
  ctx: Ctx,
  layout: SlotPanelLayout,
  state: SlotPanelState,
  isSpinning: boolean,
  col2Reach: boolean
): void {
  const strip = layout.statusStrip;
  const totalMatches = !isSpinning && state.matches ? state.matches.length : 0;
  const newCount =
    !isSpinning && state.newlyMatchedPaylineIds
      ? state.newlyMatchedPaylineIds.size
      : totalMatches;
  const oldCount = Math.max(0, totalMatches - newCount);
  const hot = newCount > 0 || (isSpinning && col2Reach);
  pixelPanel(ctx, strip.x, strip.y, strip.w, strip.h, {
    fill: isSpinning && col2Reach ? "#FFE596" : hot ? "#FFE08A" : "#F1E2BF",
    outlineWidth: 2,
    shadow: 0
  });

  let text: string;
  if (isSpinning && col2Reach) {
    text = "听牌预警！第 3 轮即将落位…";
  } else if (isSpinning) {
    text = "转轮滚动中…点盘急停";
  } else if (newCount > 0 && oldCount > 0) {
    text = `新连线 ${newCount} 条！（另有 ${oldCount} 条已领）`;
  } else if (newCount > 0) {
    text = `命中 ${newCount} 条新连线！召唤宝可梦`;
  } else if (oldCount > 0) {
    text = `当前 ${oldCount} 条已领奖连线 · 可继续轻推`;
  } else if ((state.spinsThisWave ?? 0) > 0) {
    text = `本波已转 ${state.spinsThisWave} 次 · 未中返+3币`;
  } else {
    text = "转动转盘 · 轻推每列↓补连线";
  }

  const coreCharge = state.coreCharge ?? null;
  const textMaxW = coreCharge ? strip.w - 118 : strip.w - 20;
  const textCenterX = coreCharge ? strip.x + (strip.w - 106) / 2 : strip.x + strip.w / 2;
  ctx.save();
  ctx.font = font(800, 11.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = hot ? "#6B3A0E" : COLORS.inkSoft;
  ctx.fillText(fitText(ctx, text, textMaxW), textCenterX, strip.y + strip.h / 2 + 0.5);
  ctx.restore();

  if (coreCharge && coreCharge.target > 0) {
    const barW = 98;
    const barH = 13;
    const bx = strip.x + strip.w - barW - 5;
    const by = Math.round(strip.y + (strip.h - barH) / 2);
    const ratio = clamp(coreCharge.current / coreCharge.target, 0, 1);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = "#334155";
    ctx.fillRect(bx + 2, by + 2, barW - 4, barH - 4);
    const fillW = Math.round((barW - 4) * ratio);
    if (fillW > 0) {
      ctx.fillStyle = ratio >= 0.8 ? "#FDE047" : "#F59E0B";
      ctx.fillRect(bx + 2, by + 2, fillW, barH - 4);
    }
    ctx.save();
    ctx.font = font(900, 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFDF5";
    ctx.fillText(`核 ${coreCharge.current}/${coreCharge.target}`, bx + barW / 2, by + barH / 2 + 0.5);
    ctx.restore();
  }
}

function drawMiniCoin(ctx: Ctx, cx: number, cy: number, r: number, muted = false): void {
  const faceFill = muted ? "#A8A29E" : COLORS.gold;
  const ringStroke = muted ? "#78716C" : COLORS.goldDeep;
  const starFill = muted ? "#78716C" : COLORS.goldDark;
  const glint = muted ? "rgba(231, 229, 228, 0.7)" : "rgba(255, 253, 245, 0.88)";
  fillCircle(ctx, cx, cy, r, faceFill, Math.max(2.2, r * 0.28));
  // 内环
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1.4, r * 0.16);
  ctx.strokeStyle = ringStroke;
  ctx.stroke();
  // 星徽
  starPath(ctx, cx, cy + r * 0.04, r * 0.4, r * 0.18, 5);
  ctx.fillStyle = starFill;
  ctx.fill();
  // 高光
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, Math.PI * 1.08, Math.PI * 1.5);
  ctx.lineWidth = Math.max(1.4, r * 0.16);
  ctx.lineCap = "round";
  ctx.strokeStyle = glint;
  ctx.stroke();
}

function drawSpinButton(
  ctx: Ctx,
  layout: SlotPanelLayout,
  spinCost: number,
  spinEnabled: boolean,
  isSpinning: boolean,
  timeSec: number,
  spinBlockedByCap = false
): void {
  const b = layout.spinButton;
  const r = b.h / 2;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
  void r;

  if (spinEnabled) {
    // 呼吸金色像素外框（4 条硬边）
    const halo = 4;
    const hx = b.x - halo;
    const hy = b.y - halo;
    const hw = b.w + halo * 2;
    const hh = b.h + halo * 2;
    ctx.fillStyle = `rgba(245, 184, 46, ${(0.3 + pulse * 0.4).toFixed(3)})`;
    ctx.fillRect(hx, hy, hw, halo);
    ctx.fillRect(hx, hy + hh - halo, hw, halo);
    ctx.fillRect(hx, hy + halo, halo, hh - halo * 2);
    ctx.fillRect(hx + hw - halo, hy + halo, halo, hh - halo * 2);
  }

  // 像素按钮主体（可点态亮金 / 转动中偏暗 / 禁用态降明度）
  const bodyFill = spinEnabled ? COLORS.gold : isSpinning ? "#F5C451" : "#CFC3AC";
  pixelPanel(ctx, b.x, b.y, b.w, b.h, {
    fill: bodyFill,
    light: spinEnabled || isSpinning ? "#FFF6DF" : "#EFE7D6",
    dark: spinEnabled || isSpinning ? COLORS.goldDeep : "#8C8170",
    outlineWidth: 4,
    shadow: spinEnabled ? 4 : 2
  });

  // 左侧旋转球徽
  const iconX = b.x + 34;
  const iconY = b.y + b.h / 2;
  drawPokeballGlyph(
    ctx,
    iconX,
    iconY,
    14,
    spinEnabled ? COLORS.crimson : "#9C8F7B",
    spinEnabled ? COLORS.white : "#E7DCC8",
    3.2
  );
  if (isSpinning) {
    // 旋转闪星
    const angle = timeSec * 7;
    for (let i = 0; i < 3; i += 1) {
      const a = angle + (i * Math.PI * 2) / 3;
      drawSparkle(
        ctx,
        iconX + Math.cos(a) * 20,
        iconY + Math.sin(a) * 12,
        4,
        "#FFF3B0",
        0.95
      );
    }
  }

  // 按钮文字
  const overcapDisabled = !isSpinning && !spinEnabled && spinBlockedByCap;
  const label = isSpinning ? "急停！" : overcapDisabled ? "编队超员" : "转动！";
  const textFill = spinEnabled || isSpinning ? COLORS.ink : overcapDisabled ? "#991B1B" : "#7D6F5C";
  const labelX = b.x + 121;
  if (spinEnabled || isSpinning) {
    outlinedText(ctx, label, labelX, iconY + 1, font(900, 26), textFill, "rgba(255, 253, 245, 0.6)", 0);
  } else {
    ctx.save();
    ctx.font = font(900, overcapDisabled ? 19 : 26);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = textFill;
    ctx.fillText(label, labelX, iconY + 1);
    ctx.restore();
  }

  // 右侧费用胶囊（急停期间隐藏 -XX 费用标）
  if (!isSpinning) {
    const pill = { x: b.x + b.w - 118, y: b.y + 10, w: 106, h: b.h - 20 };
    const pillFill = spinEnabled ? "#FFF6DC" : "#E5DBC8";
    fillRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, pill.h / 2, pillFill, 3);
    drawMiniCoin(ctx, pill.x + 20, pill.y + pill.h / 2, 10, !spinEnabled);
    ctx.save();
    ctx.font = font(900, 17);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = spinEnabled ? COLORS.ink : "#7D6F5C";
    ctx.fillText(
      fitText(ctx, `-${spinCost}`, pill.w - 44),
      pill.x + 36,
      pill.y + pill.h / 2 + 1
    );
    ctx.restore();
  }
}

/** 小旗徽（「开始战斗」按钮左侧图标） */
function drawFlagIcon(ctx: Ctx, cx: number, cy: number, s: number, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // 旗杆
  ctx.beginPath();
  ctx.moveTo(-9, -11);
  ctx.lineTo(-9, 11);
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9, -11);
  ctx.lineTo(-9, 11);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#FFF6E0";
  ctx.stroke();
  // 旗面
  ctx.beginPath();
  ctx.moveTo(-8, -10);
  ctx.lineTo(11, -5.5);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.restore();
}

/** 大号触控友好的「开始战斗」按钮 */
function drawStartBattleButton(
  ctx: Ctx,
  layout: SlotPanelLayout,
  enabled: boolean,
  timeSec: number
): void {
  const b = layout.startWaveButton;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.6 + 0.8);

  if (enabled) {
    // 呼吸红色像素外框
    const halo = 4;
    const hx = b.x - halo;
    const hy = b.y - halo;
    const hw = b.w + halo * 2;
    const hh = b.h + halo * 2;
    ctx.fillStyle = `rgba(224, 67, 47, ${(0.25 + pulse * 0.35).toFixed(3)})`;
    ctx.fillRect(hx, hy, hw, halo);
    ctx.fillRect(hx, hy + hh - halo, hw, halo);
    ctx.fillRect(hx, hy + halo, halo, hh - halo * 2);
    ctx.fillRect(hx + hw - halo, hy + halo, halo, hh - halo * 2);
  }

  // 像素按钮主体（可点态亮红 / 禁用态降明度）
  pixelPanel(ctx, b.x, b.y, b.w, b.h, {
    fill: enabled ? COLORS.crimson : "#CFC3AC",
    light: enabled ? COLORS.crimsonLight : "#EFE7D6",
    dark: enabled ? COLORS.crimsonDark : "#8C8170",
    outlineWidth: 4,
    shadow: enabled ? 4 : 2
  });

  const cy = b.y + b.h / 2;
  // 左侧小旗
  drawFlagIcon(ctx, b.x + 30, cy, 1.05, enabled ? COLORS.goldLight : "#E7DCC8");

  // 文字
  if (enabled) {
    outlinedText(
      ctx,
      "开始战斗",
      b.x + b.w / 2 + 8,
      cy + 1,
      font(900, 19),
      COLORS.parchmentLight,
      OUTLINE,
      4.6
    );
    // 右侧小星芒
    drawSparkle(ctx, b.x + b.w - 32, cy, 6 + pulse * 1.2, "#FFE9A8", 0.9);
  } else {
    ctx.save();
    ctx.font = font(900, 19);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#7D6F5C";
    ctx.fillText("开始战斗", b.x + b.w / 2 + 8, cy + 1);
    ctx.restore();
  }
}

/** 战斗阶段「收起」状态下的顶部细条 */
function drawCollapsedBar(ctx: Ctx, layout: SlotPanelLayout, timeSec: number): void {
  const ox = layout.originX;
  const oy = layout.originY;
  const bar: SlotRect = { x: ox, y: oy, w: SLOT_PANEL_WIDTH, h: SLOT_PANEL_COLLAPSED_HEIGHT };
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.2);

  fillRoundRect(ctx, bar.x + 2, bar.y + 5, bar.w, bar.h, 22, "rgba(27, 18, 24, 0.28)");
  fillRoundRect(ctx, bar.x, bar.y, bar.w, bar.h, 22, COLORS.crimson, 4.6);
  fillRoundRect(ctx, bar.x + 12, bar.y + 6, bar.w - 24, 14, 7, "rgba(255, 236, 210, 0.32)");

  // 左侧旋转球徽
  drawPokeballGlyph(ctx, bar.x + 36, bar.y + bar.h / 2, 16, COLORS.gold, COLORS.parchmentLight, 3.4);

  // 文案
  ctx.save();
  ctx.font = font(900, 18);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText("属性老虎机", bar.x + 62, bar.y + 24);
  ctx.fillStyle = COLORS.parchmentLight;
  ctx.fillText("属性老虎机", bar.x + 62, bar.y + 24);
  ctx.font = font(700, 11);
  ctx.fillStyle = "rgba(255, 246, 224, 0.9)";
  ctx.fillText("战斗中已收起 · 波次结算后自动展开", bar.x + 63, bar.y + 44);
  ctx.restore();

  // 右侧小圆点指示灯
  fillCircle(ctx, bar.x + bar.w - 26, bar.y + bar.h / 2, 6, COLORS.goldLight, 2.6);
  fillCircle(ctx, bar.x + bar.w - 26, bar.y + bar.h / 2, 2.4 + pulse * 0.6, COLORS.white, 0);
}

// ---------------------------------------------------------------------------
// 主导出入口
// ---------------------------------------------------------------------------

/**
 * 绘制 3×3 属性老虎机面板，并返回全部可点击控件的精确命中矩形（1280×720 逻辑坐标）。
 *
 * - `store` 为已加载资源仓库（可为 null，此时全部使用内置赛璐璐矢量符号）；
 * - `state.spinningTimer > 0` 时播放高速滚动动画；
 * - 静止且有 `state.matches` 时以彩色发光连线高亮命中的每条连线；
 * - `state.phase === "battle"` 时面板收起为顶部细条，此时 spinButton / startWaveButton
 *   为 0 面积矩形、cells 为空数组，避免点击穿透。
 */
export function drawSlotPanel(
  ctx: CanvasRenderingContext2D,
  store: LoadedAssetStore | null,
  state: SlotPanelState
): SlotPanelHitBoxes {
  const ox = state.originX ?? SLOT_PANEL_DEFAULT_X;
  const oy = state.originY ?? SLOT_PANEL_DEFAULT_Y;
  const layout = getSlotPanelLayout(ox, oy);
  const timeSec = state.timeSec ?? 0;
  const alpha = clamp(state.alpha ?? 1, 0, 1);
  const isSpinning = state.spinningTimer > 0;
  const spinDuration = state.spinDuration ?? SLOT_SPIN_TOTAL_SEC;
  const spinElapsed = isSpinning
    ? clamp(spinDuration - state.spinningTimer, 0, spinDuration)
    : 0;
  const col2Reach =
    isSpinning &&
    spinElapsed >= SLOT_REEL_STOP_TIMES[1] &&
    spinElapsed < SLOT_REEL_STOP_TIMES[2] &&
    hasCol2Reach(state.targetGrid ?? null);
  const collapsed = state.phase === "battle";
  const spinEnabled = !collapsed && !isSpinning && state.canSpin === true;
  const startBattleEnabled =
    !collapsed && !isSpinning && state.canStartBattle === true;
  const showBuyNudge =
    !collapsed &&
    !isSpinning &&
    state.extraNudgeCost != null &&
    state.phase === "prep" &&
    state.grid !== null;
  let oddsCloseRect: SlotRect | null = null;

  ctx.save();
  try {
    ctx.globalAlpha *= alpha;
    if (collapsed) {
      drawCollapsedBar(ctx, layout, timeSec);
    } else {
      drawPanelShell(ctx, layout);
      drawSlotFrame(ctx, layout);
      drawSlotLever(ctx, layout, isSpinning ? spinElapsed : -1);
      drawSlotGrid(
        ctx,
        layout,
        state,
        store ?? null,
        timeSec,
        isSpinning,
        spinElapsed,
        col2Reach
      );
      drawEmbeddedNudgeRow(ctx, layout, state, isSpinning);
      drawStatusStrip(ctx, layout, state, isSpinning, col2Reach);
      drawSpinButton(
        ctx,
        layout,
        state.spinCost,
        spinEnabled,
        isSpinning,
        timeSec,
        state.spinBlockedByCap === true
      );
      drawStartBattleButton(ctx, layout, startBattleEnabled, timeSec);
      drawTitleTab(ctx, layout);
      drawSlotHeaderWidgets(ctx, layout, state, showBuyNudge);
      if (state.showOddsPopover && state.oddsSummary) {
        oddsCloseRect = drawOddsPopoverPanel(ctx, layout, state.oddsSummary, state);
      }
    }
  } finally {
    ctx.restore();
  }

  const collapsedRect: SlotRect = {
    x: ox,
    y: oy,
    w: SLOT_PANEL_WIDTH,
    h: SLOT_PANEL_COLLAPSED_HEIGHT
  };
  const zeroAt = (r: SlotRect): SlotRect => ({ x: r.x, y: r.y, w: 0, h: 0 });

  return {
    rect: collapsed ? collapsedRect : { ...layout.panel },
    spinButton: collapsed ? zeroAt(layout.spinButton) : { ...layout.spinButton },
    startWaveButton: collapsed
      ? zeroAt(layout.startWaveButton)
      : { ...layout.startWaveButton },
    cells: collapsed ? [] : layout.cells.map((c) => ({ ...c })),
    statusStrip: collapsed ? zeroAt(layout.statusStrip) : { ...layout.statusStrip },
    nudgeColumnButtons: collapsed
      ? [zeroAt(layout.nudgeColumnButtons[0]), zeroAt(layout.nudgeColumnButtons[1]), zeroAt(layout.nudgeColumnButtons[2])]
      : [{ ...layout.nudgeColumnButtons[0] }, { ...layout.nudgeColumnButtons[1] }, { ...layout.nudgeColumnButtons[2] }],
    buyNudgeButton: showBuyNudge ? { ...layout.buyNudgeButton } : null,
    oddsButton: collapsed ? zeroAt(layout.oddsButton) : { ...layout.oddsButton },
    oddsCloseRect,
    collapsed,
    spinEnabled,
    startBattleEnabled,
    spinCost: state.spinCost
  };
}

/**
 * 便捷方法：从 SpinResult 生成面板状态中与最近一次转动相关的片段
 * （网格 / 连线 / 费用）。填入 SlotPanelState 时其余字段由调用方提供。
 */
export function slotPanelStateFromSpin(
  spin: SpinResult | null
): Pick<SlotPanelState, "grid" | "matches" | "spinCost"> {
  if (!spin) {
    return { grid: null, matches: [], spinCost: 0 };
  }
  return {
    grid: spin.grid,
    matches: spin.matches,
    spinCost: spin.spinCostPaid
  };
}

/** 导出只读符号顺序，供调试 / 动画 / 测试使用 */
export const SLOT_SYMBOL_ORDER: readonly SlotSymbolId[] = SYMBOL_ORDER;
