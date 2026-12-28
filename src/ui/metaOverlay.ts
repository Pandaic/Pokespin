/**
 * SpinLegion 局外界面（C08 → P11a 像素风）：
 * 1. 开始大厅（标题 / 星尘余额 / 图鉴进度 / 5 御三家自选卡片 / 入口按钮）；
 * 2. 5 分支星尘天赋树弹窗（统帅 / 经济 / 转盘 / 觉醒 / 阵营）；
 * 3. 60 形态分页宝可梦图鉴弹窗（属性筛选 / 收集里程碑加成 / 未遇见剪影）。
 *
 * 设计语言与 `slotPanel.ts` / `hudPanel.ts` 完全一致：GBA / DS 复古像素风 UI ——
 * 全局 Zpix 像素字体、4px 深墨黑硬描边（#18181B）、像素阶梯切角、内嵌亮暗倒角
 * 与硬偏移像素阴影；绘制像素图前强制 `ctx.imageSmoothingEnabled = false`。
 * 全部坐标处于 1280×720 逻辑坐标系；所有导出绘制函数均为纯函数：只读取
 * ViewModel 入参、不读写任何全局状态或存储，并返回每个可点击控件的精确
 * 逻辑命中矩形（UiRect = { x, y, w, h }）。交互仅依赖单击，零右键 / 零键盘依赖。
 */

import type { ElementType, EvolutionStage, RarityId } from "../core/types";
import {
  DEFAULT_DIFFICULTY_ID,
  DEFAULT_STAGE_MAP_ID,
  DIFFICULTIES,
  ELEMENT_COLORS,
  ELEMENT_LABELS,
  POKEMON_SPECIES,
  RARITY_COLORS,
  RARITY_LABELS,
  STAGE_MAPS,
} from "../data";
import type { DifficultyId, StageMapId } from "../data";
import type { LoadedAssetStore } from "../render/assetLoader";
import { drawSprite } from "../render/placeholderRenderer";

type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------
// 公共类型与固定布局常量
// ---------------------------------------------------------------------------

/** 逻辑命中矩形（1280×720 逻辑坐标） */
export interface UiRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
/** 像素风统一硬描边色（深墨黑，替代旧暖深棕） */
const OUTLINE = "#18181B";
/** 像素风统一字体栈（`zpix.woff2` 由 index.html 的 @font-face 加载） */
const FONT_FAMILY = '"Zpix", "Segoe UI", "Microsoft YaHei", monospace';
/** 像素倒角亮边（顶 / 左）—— GBA RPG 双框亮白 */
const PIXEL_LIGHT = "#FFFFFF";
/** 像素倒角暗边（底 / 右）—— GBA RPG 钢灰 */
const PIXEL_DARK = "#94A3B8";

const COLORS = {
  parchment: "#F1F5F9",
  parchmentLight: "#F8FAFC",
  parchmentShade: "#E2E8F0",
  card: "#FFFFFF",
  cardSoft: "#EDF2F7",
  divider: "#CBD5E1",
  ink: "#18181B",
  inkSoft: "#334155",
  inkMuted: "#64748B",
  gold: "#F5B82E",
  goldLight: "#FFD65C",
  goldDark: "#D9931A",
  goldDeep: "#B7791F",
  crimson: "#D8412F",
  crimsonLight: "#F25C45",
  crimsonDark: "#A92B20",
  blue: "#3E7BEA",
  blueDark: "#2B5FC9",
  violet: "#8B5CF6",
  green: "#22A857",
  greenDark: "#166534",
  steel: "#CBD5E1",
  steelDark: "#64748B",
  white: "#FFFDF5",
} as const;

const ELEMENT_PASTEL: Readonly<Record<ElementType, string>> = {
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
};

const ELEMENT_ORDER: readonly ElementType[] = [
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
];

/** 5 位可选御三家（首形态物种 ID，按大厅卡片展示顺序排列） */
export const STARTER_SPECIES_IDS: readonly string[] = [
  "charmander",
  "squirtle",
  "bulbasaur",
  "pichu",
  "abra",
];

/** 大厅默认解锁的初始御三家（其余 4 只由天赋树「御三家解放」解锁） */
export const DEFAULT_UNLOCKED_STARTER_ID = "charmander";

/** 图鉴里程碑：每点亮 6 个独立形态，全队 +2% ATK / +2% HP */
export const POKEDEX_MILESTONE_STEP = 6;
export const POKEDEX_MILESTONE_BONUS_PCT = 2;
/** 图鉴每页卡片数（4 列 × 3 行） */
export const POKEDEX_PAGE_SIZE = 12;

// ---------------------------------------------------------------------------
// 通用绘制工具（自包含，沿用 slotPanel / hudPanel 风格）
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
  outlineWidth = 0,
  outlineColor: string = OUTLINE
): void {
  const lw = Math.max(0, Math.round(outlineWidth));
  if (lw > 0 && w > lw * 2 && h > lw * 2) {
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = outlineColor;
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

/** 像素硬边描边框（4 条实心边带，无抗锯齿） */
function strokeRoundRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  width: number,
  color: string
): void {
  void r;
  const lw = Math.max(1, Math.round(width));
  const bx = Math.round(x);
  const by = Math.round(y);
  const bw = Math.round(w);
  const bh = Math.round(h);
  ctx.fillStyle = color;
  ctx.fillRect(bx, by, bw, lw);
  ctx.fillRect(bx, by + bh - lw, bw, lw);
  ctx.fillRect(bx, by + lw, lw, Math.max(0, bh - lw * 2));
  ctx.fillRect(bx + bw - lw, by + lw, lw, Math.max(0, bh - lw * 2));
}

function ellipsePath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, Math.PI * 2);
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

function fillCircle(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  outlineWidth = 0,
  outlineColor: string = OUTLINE
): void {
  const lw = Math.max(0, Math.round(outlineWidth));
  if (lw > 0) {
    pixelDisc(ctx, cx, cy, r, outlineColor);
    pixelDisc(ctx, cx, cy, Math.max(0.5, r - lw), fill);
    return;
  }
  pixelDisc(ctx, cx, cy, r, fill);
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

/** 像素菱形（阶梯逐行铺色，替代旧矢量菱形） */
function drawDiamond(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  outlineWidth = 2
): void {
  const rr = Math.max(2, Math.round(r));
  const lw = Math.max(0, Math.round(outlineWidth));
  const step = rr >= 10 ? 2 : 1;
  const rows = Math.max(1, Math.round(rr / step));
  const paint = (radius: number, color: string): void => {
    ctx.fillStyle = color;
    for (let i = -rows; i < rows; i += 1) {
      const t = 1 - Math.abs(i + 0.5) / rows;
      const half = Math.max(1, Math.round((radius * t) / step) * step);
      ctx.fillRect(Math.round(cx - half), Math.round(cy + i * step), half * 2, step);
    }
  };
  if (lw > 0) {
    paint(rr, OUTLINE);
    paint(Math.max(1, rr - lw), fill);
    return;
  }
  paint(rr, fill);
}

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
  if (maxWidth <= 0 || ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/** 自动换行（连续 ASCII 数字 / 符号作为一个整体，句读标点不出现在行首） */
function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  const tokens: string[] = [];
  let asciiRun = "";
  for (const ch of text) {
    if (ch === "\n") {
      if (asciiRun) {
        tokens.push(asciiRun);
        asciiRun = "";
      }
      tokens.push("\n");
    } else if (/[A-Za-z0-9+\-.%]/.test(ch)) {
      asciiRun += ch;
    } else {
      if (asciiRun) {
        tokens.push(asciiRun);
        asciiRun = "";
      }
      tokens.push(ch);
    }
  }
  if (asciiRun) {
    tokens.push(asciiRun);
  }
  const noLineStart = new Set([
    "，",
    "。",
    "、",
    "；",
    "：",
    "！",
    "？",
    "）",
    "》",
    "”",
    "%",
    "·",
  ]);
  const lines: string[] = [];
  let current = "";
  for (const token of tokens) {
    if (token === "\n") {
      lines.push(current.trimEnd());
      current = "";
      continue;
    }
    if (current === "") {
      if (token === " ") {
        continue;
      }
      current = token;
      continue;
    }
    const candidate = current + token;
    const isClosingPunct = token.length === 1 && noLineStart.has(token);
    if (ctx.measureText(candidate).width > maxWidth) {
      if (isClosingPunct && current.length > 1) {
        lines.push(current.slice(0, -1).trimEnd());
        current = current.slice(-1) + token;
      } else {
        lines.push(current.trimEnd());
        current = token === " " ? "" : token;
      }
    } else {
      current = candidate;
    }
  }
  if (current.length > 0 || lines.length === 0) {
    lines.push(current.trimEnd());
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 内置矢量图标
// ---------------------------------------------------------------------------

function drawPokeballGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  topColor: string,
  bottomColor: string = COLORS.white,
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

/** 星尘徽记：金色四角星晶 */
function drawStardustIcon(ctx: Ctx, cx: number, cy: number, r: number): void {
  // 像素星尘徽记：硬描边金环 + 浅金内盘 + 像素十字星
  fillCircle(ctx, cx, cy, r * 0.94, COLORS.gold, Math.max(2, r * 0.22));
  fillCircle(ctx, cx, cy, r * 0.72, "#FFF3C4", 0);
  const arm = Math.max(1, Math.round(r * 0.62));
  const thick = Math.max(1, Math.round(r * 0.2));
  ctx.fillStyle = COLORS.goldDeep;
  ctx.fillRect(Math.round(cx - thick), Math.round(cy - arm), thick * 2, arm * 2);
  ctx.fillRect(Math.round(cx - arm), Math.round(cy - thick), arm * 2, thick * 2);
  ctx.fillStyle = COLORS.goldLight;
  const inner = Math.max(1, thick - 1);
  ctx.fillRect(Math.round(cx - inner), Math.round(cy - arm + 1), inner * 2, arm * 2 - 2);
  ctx.fillRect(Math.round(cx - arm + 1), Math.round(cy - inner), arm * 2 - 2, inner * 2);
  const hl = Math.max(1, Math.round(r * 0.14));
  ctx.fillStyle = "rgba(255, 253, 245, 0.95)";
  ctx.fillRect(Math.round(cx - r * 0.3), Math.round(cy - r * 0.3), hl, hl);
}

/** 挂锁图标（closed = 闭合金锁，open = 打开灰锁） */
function drawLockGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  closed: boolean,
  bodyColor: string,
  shackleColor: string
): void {
  // 像素挂锁：方拱锁环（开锁时向右错位）+ 硬描边锁体 + 像素锁孔
  const u = Math.max(1, Math.round(size / 18));
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  const shift = closed ? 0 : 3 * u;
  // 锁环（描边层 + 本体层）
  for (const [color, pad] of [
    [OUTLINE, u],
    [shackleColor, 0]
  ] as const) {
    ctx.fillStyle = color;
    const left = ox - 5 * u + shift;
    const right = ox + 3 * u + shift;
    const top = oy - 11 * u;
    ctx.fillRect(left - pad, top - pad, 2 * u + pad * 2, 8 * u + pad * 2);
    ctx.fillRect(right - pad, top - pad, 2 * u + pad * 2, 8 * u + pad * 2);
    ctx.fillRect(left - pad, top - pad, right - left + 2 * u + pad * 2, 2 * u + pad * 2);
  }
  // 锁体
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(ox - 8 * u, oy - 3 * u, 16 * u, 12 * u);
  ctx.fillStyle = bodyColor;
  ctx.fillRect(ox - 7 * u, oy - 2 * u, 14 * u, 10 * u);
  // 高光
  ctx.fillStyle = "rgba(255, 253, 245, 0.4)";
  ctx.fillRect(ox - 6 * u, oy - 1 * u, 12 * u, 2 * u);
  // 锁孔
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(ox - u, oy + 1 * u, 2 * u, 4 * u);
}

/** 五行属性小徽记（无素材时的兜底精灵图形） */
function drawElementGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  element: ElementType
): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (element) {
    case "fire": {
      ctx.beginPath();
      ctx.moveTo(1, -16);
      ctx.bezierCurveTo(8, -8, 13, -2, 11, 6);
      ctx.bezierCurveTo(9, 13, 4, 16, 0, 16);
      ctx.bezierCurveTo(-7, 16, -13, 11, -12, 4);
      ctx.bezierCurveTo(-11, -2, -5, -6, 1, -16);
      ctx.closePath();
      ctx.fillStyle = "#F0522B";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.bezierCurveTo(4, 2, 6, 5, 5, 9);
      ctx.bezierCurveTo(3, 13, -4, 13, -6, 8);
      ctx.bezierCurveTo(-7, 4, -2, 2, 0, -2);
      ctx.closePath();
      ctx.fillStyle = "#FFC83D";
      ctx.fill();
      break;
    }
    case "water": {
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.bezierCurveTo(6, -7, 13, -1, 13, 6);
      ctx.bezierCurveTo(13, 12, 7, 16, 0, 16);
      ctx.bezierCurveTo(-7, 16, -13, 12, -13, 6);
      ctx.bezierCurveTo(-13, -1, -6, -7, 0, -16);
      ctx.closePath();
      ctx.fillStyle = "#3B9EFF";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-5, 3, 2.6, 4.6, 0.1, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 253, 245, 0.85)";
      ctx.fill();
      break;
    }
    case "grass": {
      ctx.beginPath();
      ctx.moveTo(-13, 12);
      ctx.bezierCurveTo(-14, -3, -4, -14, 14, -13);
      ctx.bezierCurveTo(14, 3, 5, 13, -13, 12);
      ctx.closePath();
      ctx.fillStyle = "#35C15A";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-8, 8);
      ctx.lineTo(9, -9);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#1E7F3C";
      ctx.stroke();
      break;
    }
    case "electric": {
      ctx.beginPath();
      ctx.moveTo(4, -16);
      ctx.lineTo(-10, 2);
      ctx.lineTo(-2, 2);
      ctx.lineTo(-5, 16);
      ctx.lineTo(11, -4);
      ctx.lineTo(3, -4);
      ctx.lineTo(7, -16);
      ctx.closePath();
      ctx.fillStyle = "#FFD21F";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      break;
    }
    case "psychic": {
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.quadraticCurveTo(0, -13, 15, 0);
      ctx.quadraticCurveTo(0, 13, -15, 0);
      ctx.closePath();
      ctx.fillStyle = "#F5ECFF";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      fillCircle(ctx, 0, 0, 6.2, COLORS.violet, 2);
      fillCircle(ctx, 1.8, -2, 1.6, COLORS.white, 0);
      break;
    }
    case "ice":
    case "dragon":
    case "fighting":
    case "steel":
    case "dark":
    case "normal": {
      const col = ELEMENT_COLORS[element];
      const lbl = ELEMENT_LABELS[element].slice(0, 1);
      fillCircle(ctx, 0, 0, 12, col, 2.4);
      outlinedText(ctx, lbl, 0, 1, font(900, 12), "#FFFDF5", OUTLINE, 2.4);
      break;
    }
  }
  ctx.restore();
}

/** 无素材时的通用精灵兜底（圆身 + 双耳，呼应赛璐璐占位风） */
function drawFallbackCreature(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  element: ElementType,
  silhouette = false
): void {
  const r = size / 2;
  const body = silhouette ? "#4A382E" : ELEMENT_PASTEL[element];
  const inner = silhouette ? "#5E4838" : "#FFFDF5";
  ctx.save();
  ellipsePath(ctx, cx, cy + r * 0.38, r * 0.44, r * 0.14);
  ctx.fillStyle = silhouette ? "rgba(20, 12, 10, 0.35)" : "rgba(43, 30, 26, 0.16)";
  ctx.fill();
  // 双耳
  ctx.fillStyle = body;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + dir * r * 0.52, cy - r * 0.34);
    ctx.lineTo(cx + dir * r * 0.74, cy - r * 0.96);
    ctx.lineTo(cx + dir * r * 0.12, cy - r * 0.66);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = silhouette ? 0 : 3;
    ctx.strokeStyle = OUTLINE;
    ctx.lineJoin = "round";
    if (!silhouette) {
      ctx.stroke();
    }
  }
  // 身体
  fillCircle(ctx, cx, cy + r * 0.04, r * 0.66, body, silhouette ? 0 : 3.2);
  if (!silhouette) {
    fillCircle(ctx, cx, cy + r * 0.2, r * 0.42, inner, 0);
    drawElementGlyph(ctx, cx, cy + r * 0.2, r * 0.5, element);
  }
  ctx.restore();
}

/** 分支徽记（统帅/经济/转盘/觉醒） */
function drawBranchGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  branch: MetaBranchId
): void {
  const s = size / 20;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (branch) {
    case "command": {
      // 小旗
      ctx.beginPath();
      ctx.moveTo(-6, -10);
      ctx.lineTo(-6, 10);
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, -9);
      ctx.lineTo(9, -4);
      ctx.lineTo(-5, 1);
      ctx.closePath();
      ctx.fillStyle = COLORS.crimson;
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      break;
    }
    case "economy": {
      fillCircle(ctx, 0, 0, 9.5, COLORS.gold, 2.6);
      fillCircle(ctx, 0, 0, 5.8, "#FFF3C4", 0);
      starPath(ctx, 0, 0.4, 4.2, 1.8, 5);
      ctx.fillStyle = COLORS.goldDark;
      ctx.fill();
      break;
    }
    case "slot": {
      ctx.beginPath();
      roundRectPath(ctx, -10, -9, 20, 18, 4.5);
      ctx.fillStyle = COLORS.blue;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      for (const [dx, dy] of [
        [-4.6, -3.8],
        [0, -3.8],
        [4.6, -3.8],
        [-4.6, 3.4],
        [0, 3.4],
        [4.6, 3.4]
      ] as const) {
        fillCircle(ctx, dx, dy, 2, "#FFF9E8", 0);
      }
      break;
    }
    case "awakening": {
      starPath(ctx, 0, 0, 11, 4.6, 5);
      ctx.fillStyle = "#FFE08A";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      drawSparkle(ctx, 7, -7, 3.5, COLORS.white, 0.9);
      break;
    }
    case "factions": {
      // 像素军团徽章（盾形旗 + 中央星徽），与其余 4 个分支页签风格统一
      ctx.beginPath();
      ctx.moveTo(-8.5, -9);
      ctx.lineTo(8.5, -9);
      ctx.lineTo(8.5, 1.5);
      ctx.lineTo(0, 9.5);
      ctx.lineTo(-8.5, 1.5);
      ctx.closePath();
      ctx.fillStyle = "#EC4899";
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.lineJoin = "round";
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      // 顶部亮条（像素高光）
      ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
      ctx.fillRect(-6.5, -7.2, 13, 2.4);
      // 中央星徽
      starPath(ctx, 0, -1.4, 5.2, 2.2, 5);
      ctx.fillStyle = "#FFF3C4";
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      break;
    }
    case "cores": {
      // 翡翠六角核心徽记
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = "#10B981";
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = "#A7F3D0";
      ctx.fillRect(-3, -3, 6, 6);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-1, -1, 2, 2);
      break;
    }
    case "elements": {
      // 冰蓝菱形属性池徽记
      drawDiamond(ctx, 0, 0, 9.5, "#06B6D4", 2.2);
      fillCircle(ctx, 0, 0, 3.2, "#ECFEFF", 0);
      break;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1. 开始大厅（Start Menu）
// ---------------------------------------------------------------------------

export interface StarterUnlockView {
  speciesId: string;
  unlocked: boolean;
}

export interface StarterCardHit {
  speciesId: string;
  rect: UiRect;
  /** 是否已解锁（未解锁卡片显示锁标提示，点击由输入层决定拦截或提示） */
  unlocked: boolean;
}

export interface StartMenuHitBoxes {
  startRunButton: UiRect;
  metaTreeButton: UiRect;
  pokedexButton: UiRect;
  stageSelectButton: UiRect;
  /** 仅当已解锁额外属性（unlockedElements.length > 5）时才存在 */
  elementPoolButton?: UiRect | null;
  /** 存档备份 / 恢复弹窗入口（iOS PWA 防丢保护） */
  backupButton?: UiRect | null;
  /** 大厅背景音乐开关按钮 */
  bgmButton?: UiRect | null;
  /** 大厅音效开关按钮 */
  sfxButton?: UiRect | null;
  starterCards: StarterCardHit[];
}

export interface StartMenuViewModel {
  /** 当前星尘余额 */
  stardust: number;
  /** 已点亮图鉴形态数（用于 `图鉴 X / 114` 进度） */
  pokedexUnlockedCount: number;
  /** 图鉴总形态数，默认 POKEDEX_TOTAL_FORMS */
  totalPokedexForms?: number;
  /** 当前选中的初始御三家物种 ID */
  selectedStarterId?: string | null;
  /** 5 御三家的解锁状态；缺省时仅小火龙解锁 */
  starterUnlocks?: readonly StarterUnlockView[];
  /** 当前已解锁属性池（仅 length > 5 时才显示自选属性池入口） */
  unlockedElements?: readonly ElementType[];
  /** 玩家偏好的本局自选属性列表（最多 3 个） */
  selectedSlotElements?: readonly ElementType[];
  /** 当前选中的出征地图 ID */
  selectedMapId?: StageMapId;
  /** 当前选中的难度 ID */
  selectedDifficulty?: DifficultyId;
  /** 已通关档位数量 / 总档位数量 */
  clearedStageCount?: number;
  totalStageCount?: number;
  /** 已达成成就数量 / 总成就数量 */
  achievementCount?: number;
  achievementTotal?: number;
  /** 单局无尽爬塔最高额外推进波数 */
  bestEndlessExtra?: number;
  /** 单局无尽爬塔到达过的最高波次（含进入当波未通关） */
  bestEndlessWave?: number;
  /** 悬停高亮的御三家物种 ID（纯视觉，可选） */
  hoveredStarterId?: string | null;
  /** 悬停高亮的主按钮（纯视觉，可选） */
  hoveredButton?: "start" | "metaTree" | "pokedex" | "stageSelect" | "elementPool" | "backup" | "bgm" | "sfx" | null;
  /** 背景音乐是否静音 */
  bgmMuted?: boolean;
  /** 音效是否静音 */
  sfxMuted?: boolean;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

/** 优先绘制已加载的 64×64 / 全尺寸像素 UI 贴图 */
function tryDrawUiAsset(
  ctx: Ctx,
  store: LoadedAssetStore | null | undefined,
  key: string,
  cx: number,
  cy: number,
  size: number,
): boolean {
  if (!store || !store.getImage(key)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawSprite(ctx, store, key, cx, cy, { width: size, height: size, shadow: false });
  ctx.restore();
  return true;
}

function drawStartBackdrop(ctx: Ctx, store: LoadedAssetStore | null, timeSec: number): void {
  const bgImg = store?.getImage("bg_title");
  if (bgImg && store) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    drawSprite(ctx, store, "bg_title", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, {
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      shadow: false,
    });
    // 轻微暗角层（提高卡片与按钮对比度，无模糊）
    ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  } else {
    // 无贴图回退：阶梯纯色像素黄昏（零 createLinearGradient）
    const bands: Array<[number, number, string]> = [
      [0, 120, "#2E1065"],
      [120, 120, "#4C1D95"],
      [240, 110, "#9D174D"],
      [350, 90, "#C2410C"],
      [440, 110, "#1E293B"],
      [550, 170, "#0F172A"],
    ];
    for (const [by, bh, col] of bands) {
      ctx.fillStyle = col;
      ctx.fillRect(0, by, LOGICAL_WIDTH, bh);
    }
  }

  // 像素十字星闪烁
  const stars: ReadonlyArray<readonly [number, number, number]> = [
    [102, 134, 6],
    [236, 60, 4],
    [334, 170, 4],
    [900, 158, 5],
    [1112, 246, 5],
    [1214, 430, 4],
    [118, 448, 5],
    [340, 648, 4],
    [980, 686, 5],
    [1146, 590, 6],
    [70, 680, 4],
    [860, 660, 4],
  ];
  stars.forEach(([sx, sy, sr], i) => {
    const tw = 0.55 + 0.35 * Math.sin(timeSec * 2.4 + i * 1.3);
    drawSparkle(ctx, sx, sy, sr, "#FEF08A", tw);
  });
}

function drawLobbyChip(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  rect: UiRect,
  label: string,
  icon: "stardust" | "pokedex"
): void {
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: COLORS.parchmentLight,
    outlineWidth: 4,
    shadow: 4
  });
  if (icon === "stardust") {
    if (!tryDrawUiAsset(ctx, store, "ui_stardust", rect.x + 25, rect.y + rect.h / 2, 28)) {
      drawStardustIcon(ctx, rect.x + 25, rect.y + rect.h / 2, 14);
    }
  } else {
    if (!tryDrawUiAsset(ctx, store, "ui_pokeball", rect.x + 25, rect.y + rect.h / 2, 26)) {
      drawPokeballGlyph(
        ctx,
        rect.x + 25,
        rect.y + rect.h / 2,
        12.5,
        COLORS.crimson,
        COLORS.white,
        2.8
      );
    }
  }
  ctx.save();
  ctx.font = font(900, 15);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(
    fitText(ctx, label, rect.w - 52),
    rect.x + 45,
    rect.y + rect.h / 2 + 1
  );
  ctx.restore();
}

function drawLobbyPrimaryButton(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  rect: UiRect,
  hovered: boolean,
  timeSec: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
  // 呼吸金环（像素硬边外框）
  strokeRoundRect(
    ctx,
    rect.x - 6,
    rect.y - 6,
    rect.w + 12,
    rect.h + 12,
    16,
    4,
    `rgba(255, 224, 138, ${(0.3 + pulse * 0.35 + (hovered ? 0.2 : 0)).toFixed(3)})`
  );
  // 像素金色主体（禁用渐变：改为平涂 + 亮暗倒角）
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: hovered ? "#FFD65C" : COLORS.gold,
    light: "#FFFDF5",
    dark: COLORS.goldDeep,
    outlineWidth: 4,
    shadow: 6
  });
  // 顶部像素硬边高光条
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.fillRect(rect.x + 12, rect.y + 8, rect.w - 24, 4);

  // 左侧精灵球像素图标
  const cy = rect.y + rect.h / 2;
  if (!tryDrawUiAsset(ctx, store, "ui_pokeball", rect.x + 48, cy, 38)) {
    drawPokeballGlyph(ctx, rect.x + 48, cy, 20, COLORS.crimson, COLORS.white, 3.8);
  }
  // 右侧速度星
  drawSparkle(ctx, rect.x + rect.w - 38, cy - 2, 8 + pulse * 2, "#FFF7D6", 0.95);

  outlinedText(
    ctx,
    "开始冒险",
    rect.x + rect.w / 2 + 14,
    cy + 2,
    font(900, 28),
    COLORS.ink,
    "rgba(255, 252, 232, 0.55)",
    0
  );
}

function drawLobbySecondaryButton(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  rect: UiRect,
  label: string,
  fill: string,
  icon: "stardust" | "pokedex",
  hovered: boolean
): void {
  if (hovered) {
    strokeRoundRect(ctx, rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8, 16, 4, "rgba(255, 224, 138, 0.85)");
  }
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill,
    light: "rgba(255, 255, 255, 0.42)",
    dark: "rgba(24, 24, 27, 0.38)",
    outlineWidth: 4,
    shadow: 5
  });
  ctx.fillStyle = COLORS.gold;
  ctx.fillRect(rect.x + 10, rect.y + rect.h / 2 - 2, 4, 4);
  ctx.fillRect(rect.x + rect.w - 14, rect.y + rect.h / 2 - 2, 4, 4);
  const cy = rect.y + rect.h / 2;
  if (icon === "stardust") {
    if (!tryDrawUiAsset(ctx, store, "ui_stardust", rect.x + 38, cy, 26)) {
      drawStardustIcon(ctx, rect.x + 38, cy, 13);
    }
  } else {
    if (!tryDrawUiAsset(ctx, store, "ui_pokeball", rect.x + 38, cy, 26)) {
      drawPokeballGlyph(ctx, rect.x + 38, cy, 12, COLORS.goldLight, COLORS.white, 2.8);
    }
  }
  outlinedText(
    ctx,
    label,
    rect.x + rect.w / 2 + 12,
    cy + 1,
    font(900, 18),
    COLORS.parchmentLight,
    OUTLINE,
    4.4
  );
}

function drawStarterCard(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  rect: UiRect,
  speciesId: string,
  unlocked: boolean,
  selected: boolean,
  hovered: boolean,
  timeSec: number
): void {
  const species = POKEMON_SPECIES[speciesId];
  if (!species) {
    return;
  }
  const firstForm = species.forms[0];
  const lift = selected ? -6 : hovered && unlocked ? -4 : 0;
  const w = rect.w;
  const h = rect.h;
  const bx = rect.x;
  const by = rect.y;
  const x = bx;
  const y = by + lift;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
  const element = species.element;
  const elemColor = ELEMENT_COLORS[element];
  const elemPastel = ELEMENT_PASTEL[element];

  // 硬偏移阴影（留在原位，不随卡片抬起）
  ctx.beginPath();
  roundRectPath(ctx, bx + 4, by + 8, w, h, 16);
  ctx.fillStyle = "rgba(24, 24, 27, 0.42)";
  ctx.fill();

  if (selected) {
    strokeRoundRect(
      ctx,
      x - 5,
      y - 5,
      w + 10,
      h + 10,
      16,
      4,
      `rgba(245, 184, 46, ${(0.62 + pulse * 0.3).toFixed(2)})`
    );
  } else if (hovered && unlocked) {
    strokeRoundRect(ctx, x - 3, y - 3, w + 6, h + 6, 16, 4, "rgba(245, 184, 46, 0.75)");
  }

  // 卡片底（像素硬描边 + 倒角）
  pixelPanel(ctx, x, y, w, h, {
    fill: unlocked ? COLORS.card : "#E6DAC3",
    outline: selected ? COLORS.gold : OUTLINE,
    outlineWidth: 4,
    shadow: 0
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 16);
  ctx.clip();
  ctx.fillStyle = unlocked ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0.3)";
  ctx.fillRect(x, y, w, 26);
  ctx.fillStyle = "rgba(217, 147, 26, 0.12)";
  ctx.fillRect(x, y + h - 52, w, 52);
  ctx.restore();

  // 头像框
  const portrait: UiRect = { x: x + 10, y: y + 10, w: w - 20, h: 148 };
  fillRoundRect(ctx, portrait.x + 1, portrait.y + 3, portrait.w, portrait.h, 14, "rgba(27, 18, 24, 0.14)");
  fillRoundRect(
    ctx,
    portrait.x,
    portrait.y,
    portrait.w,
    portrait.h,
    14,
    unlocked ? elemPastel : "#D4C6AE",
    3.2,
    OUTLINE
  );
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, portrait.x, portrait.y, portrait.w, portrait.h, 14);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
  ctx.fillRect(portrait.x, portrait.y, portrait.w, 12);
  // 地面软影
  ellipsePath(
    ctx,
    portrait.x + portrait.w / 2,
    portrait.y + portrait.h - 20,
    portrait.w * 0.34,
    11
  );
  ctx.fillStyle = unlocked ? "rgba(43, 30, 26, 0.13)" : "rgba(43, 30, 26, 0.22)";
  ctx.fill();
  const pcx = portrait.x + portrait.w / 2;
  if (unlocked) {
    if (store) {
      ctx.imageSmoothingEnabled = false;
      drawSprite(ctx, store, firstForm.assetKey, pcx, portrait.y + 130, { width: 112 });
    } else {
      drawFallbackCreature(ctx, pcx, portrait.y + 76, 92, element);
    }
  } else {
    // 未解锁：剪影占位
    if (store) {
      ctx.imageSmoothingEnabled = false;
      drawSprite(ctx, store, firstForm.assetKey, pcx, portrait.y + 130, { width: 112 });
      ctx.fillStyle = "rgba(43, 30, 26, 0.74)";
      ctx.fillRect(portrait.x, portrait.y, portrait.w, portrait.h);
    } else {
      drawFallbackCreature(ctx, pcx, portrait.y + 78, 92, element, true);
    }
    // 锁标徽章
    fillCircle(ctx, pcx, portrait.y + 74, 24, "rgba(15, 9, 12, 0.4)", 0);
    fillCircle(ctx, pcx, portrait.y + 70, 24, COLORS.gold, 4, OUTLINE);
    fillCircle(ctx, pcx, portrait.y + 70, 19, "#FFE08A", 0);
    drawLockGlyph(ctx, pcx, portrait.y + 72, 22, true, COLORS.goldDeep, COLORS.goldLight);
  }
  ctx.restore();

  // 出战中角标
  if (selected) {
    const badge: UiRect = { x: x + w - 70, y: y + 12, w: 60, h: 24 };
    fillRoundRect(ctx, badge.x + 1, badge.y + 2, badge.w, badge.h, 12, "rgba(16, 9, 12, 0.3)");
    fillRoundRect(ctx, badge.x, badge.y, badge.w, badge.h, 12, COLORS.crimson, 2.8, OUTLINE);
    ctx.save();
    ctx.font = font(900, 11);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText("出战中", badge.x + badge.w / 2, badge.y + badge.h / 2 + 0.6);
    ctx.restore();
  }

  // 名称（首形态官方正名）
  ctx.save();
  ctx.font = font(900, 21);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = unlocked ? COLORS.ink : COLORS.inkSoft;
  ctx.fillText(fitText(ctx, firstForm.name, w - 24), x + w / 2, y + 180);
  ctx.restore();

  // 属性 / 稀有度胶囊
  const tagY = y + 196;
  const elemW = 46;
  const rareW = 50;
  const tagGap = 6;
  const tagStart = x + (w - (elemW + rareW + tagGap)) / 2;
  const drawTag = (tx: number, tw: number, text: string, bg: string): void => {
    fillRoundRect(ctx, tx, tagY, tw, 20, 10, bg, 2.2, OUTLINE);
    ctx.save();
    ctx.font = font(800, 10.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText(text, tx + tw / 2, tagY + 10.6);
    ctx.restore();
  };
  drawTag(tagStart, elemW, ELEMENT_LABELS[element], elemColor);
  drawTag(tagStart + elemW + tagGap, rareW, RARITY_LABELS[species.rarity], RARITY_COLORS[species.rarity]);

  // 进化链文本
  ctx.save();
  ctx.font = font(700, 10.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = unlocked ? COLORS.inkMuted : "#9A805B";
  const chain = species.forms.map((f) => f.name).join(" → ");
  ctx.fillText(fitText(ctx, chain, w - 22), x + w / 2, y + 234);
  ctx.restore();

  // 底部状态胶囊
  const action: UiRect = { x: x + 16, y: y + h - 50, w: w - 32, h: 36 };
  if (!unlocked) {
    fillRoundRect(ctx, action.x, action.y, action.w, action.h, 18, "#D8C9AE", 3, "#8C7458");
    drawLockGlyph(ctx, action.x + 26, action.y + action.h / 2, 15, true, "#9CA3AF", "#6B7280");
    ctx.save();
    ctx.font = font(800, 12.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#6B5A44";
    ctx.fillText(
      fitText(ctx, "未解锁 · 天赋树", action.w - 46),
      action.x + 40,
      action.y + action.h / 2 + 0.6
    );
    ctx.restore();
  } else if (selected) {
    fillRoundRect(ctx, action.x, action.y, action.w, action.h, 18, COLORS.gold, 3.6, OUTLINE);
    fillRoundRect(ctx, action.x + 10, action.y + 5, action.w - 20, 9, 4.5, "rgba(255, 252, 232, 0.55)");
    ctx.save();
    ctx.font = font(900, 13);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText("当前出战", action.x + action.w / 2 + 8, action.y + action.h / 2 + 0.6);
    ctx.restore();
    starPath(ctx, action.x + 26, action.y + action.h / 2, 6, 2.6, 5);
    ctx.fillStyle = COLORS.crimson;
    ctx.fill();
  } else {
    fillRoundRect(
      ctx,
      action.x,
      action.y,
      action.w,
      action.h,
      18,
      hovered ? "#FFE9B8" : "#F7EACD",
      3.2,
      hovered ? COLORS.goldDark : "#C9B185"
    );
    ctx.save();
    ctx.font = font(800, 13);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(hovered ? "点击选择" : "选择出战", action.x + action.w / 2, action.y + action.h / 2 + 0.6);
    ctx.restore();
  }

  if (selected) {
    drawSparkle(ctx, x + 20, y + 22, 7 + pulse * 1.6, "#FFF3B0", 0.95);
  }
}

/**
 * 绘制开始大厅：标题 `Pokespin`、星尘余额、图鉴进度 `X / 48`、
 * 5 御三家自选卡片（未解锁显示锁标）与「开始冒险 / 天赋树 / 图鉴」入口。
 * 返回主按钮与 5 张御三家卡片的精确命中矩形。
 */
export function drawStartMenu(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  vm: StartMenuViewModel
): StartMenuHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const totalForms = Math.max(1, Math.floor(vm.totalPokedexForms ?? POKEDEX_TOTAL_FORMS));
  const unlockedCount = clamp(Math.floor(vm.pokedexUnlockedCount), 0, totalForms);
  const stardust = Math.max(0, Math.floor(vm.stardust));
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.6);

  // 解锁表
  const unlockById = new Map<string, boolean>();
  unlockById.set(DEFAULT_UNLOCKED_STARTER_ID, true);
  if (vm.starterUnlocks) {
    for (const item of vm.starterUnlocks) {
      unlockById.set(item.speciesId, item.unlocked === true);
    }
  }

  // 固定布局
  const stageSelectButton: UiRect = { x: 26, y: 30, w: 342, h: 52 };
  const hasExtraElements = (vm.unlockedElements?.length ?? 5) > 5;
  const elementPoolButton: UiRect | null = hasExtraElements
    ? { x: 26, y: 88, w: 342, h: 36 }
    : null;
  const startRunButton: UiRect = { x: 480, y: 572, w: 320, h: 72 };
  const metaTreeButton: UiRect = { x: 216, y: 582, w: 240, h: 52 };
  const pokedexButton: UiRect = { x: 824, y: 582, w: 240, h: 52 };
  const backupButton: UiRect = { x: 1082, y: 582, w: 158, h: 52 };
  const bgmButton: UiRect = { x: 40, y: 582, w: 74, h: 52 };
  const sfxButton: UiRect = { x: 122, y: 582, w: 74, h: 52 };

  const panel: UiRect = { x: 64, y: 186, w: 1152, h: 364 };
  const starterCards: StarterCardHit[] = [];
  const cardW = 204;
  const cardH = 304;
  const cardGap = 16;
  const cardsTotalW = STARTER_SPECIES_IDS.length * cardW + (STARTER_SPECIES_IDS.length - 1) * cardGap;
  const cardsStartX = panel.x + (panel.w - cardsTotalW) / 2;
  const cardsY = panel.y + 40;

  ctx.save();
  try {
    drawStartBackdrop(ctx, store, timeSec);

    // ---- 标题横幅（GBA 像素硬边牌匾，零渐变）----
    const banner: UiRect = { x: 392, y: 28, w: 496, h: 84 };
    pixelPanel(ctx, banner.x, banner.y, banner.w, banner.h, {
      fill: "#C8232C",
      light: "#F87171",
      dark: "#7F1D1D",
      outlineWidth: 4,
      shadow: 6,
    });
    // 顶部像素金边条与底边暗槽
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(banner.x + 8, banner.y + 6, banner.w - 16, 4);
    ctx.fillRect(banner.x + 8, banner.y + banner.h - 10, banner.w - 16, 4);
    // 左右精灵球徽章
    if (!tryDrawUiAsset(ctx, store, "ui_pokeball", banner.x + 38, banner.y + banner.h / 2, 34)) {
      fillCircle(ctx, banner.x + 38, banner.y + banner.h / 2, 10, COLORS.gold, 3, OUTLINE);
    }
    if (!tryDrawUiAsset(ctx, store, "ui_pokeball", banner.x + banner.w - 38, banner.y + banner.h / 2, 34)) {
      fillCircle(ctx, banner.x + banner.w - 38, banner.y + banner.h / 2, 10, COLORS.gold, 3, OUTLINE);
    }
    // 标题字（硬投影 + 实色像素金）
    ctx.save();
    ctx.font = font(900, 52);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = OUTLINE;
    ctx.fillText("Pokespin", banner.x + banner.w / 2 + 4, banner.y + banner.h / 2 + 6);
    ctx.lineJoin = "miter";
    ctx.lineWidth = 8;
    ctx.strokeStyle = OUTLINE;
    ctx.strokeText("Pokespin", banner.x + banner.w / 2, banner.y + banner.h / 2 + 2);
    ctx.fillStyle = "#FFD65C";
    ctx.fillText("Pokespin", banner.x + banner.w / 2, banner.y + banner.h / 2 + 2);
    ctx.restore();
    drawSparkle(ctx, banner.x + 76, banner.y + 20, 6, "#FEF08A", 0.95);
    drawSparkle(ctx, banner.x + banner.w - 76, banner.y + 20, 5, "#FEF08A", 0.9);

    // 副标题
    outlinedText(
      ctx,
      "宝可梦 × 属性老虎机 · 肉鸽自走棋",
      LOGICAL_WIDTH / 2,
      146,
      font(800, 16),
      COLORS.parchmentLight,
      OUTLINE,
      4.6
    );

    // ---- 左上角出征地图与难度选择条 ----
    const selMap = STAGE_MAPS[vm.selectedMapId ?? DEFAULT_STAGE_MAP_ID] ?? STAGE_MAPS[DEFAULT_STAGE_MAP_ID];
    const selDiff = DIFFICULTIES[vm.selectedDifficulty ?? DEFAULT_DIFFICULTY_ID] ?? DIFFICULTIES[DEFAULT_DIFFICULTY_ID];
    const stageHovered = vm.hoveredButton === "stageSelect";
    if (stageHovered) {
      strokeRoundRect(
        ctx,
        stageSelectButton.x - 3,
        stageSelectButton.y - 3,
        stageSelectButton.w + 6,
        stageSelectButton.h + 6,
        14,
        3.5,
        COLORS.goldLight,
      );
    }
    pixelPanel(ctx, stageSelectButton.x, stageSelectButton.y, stageSelectButton.w, stageSelectButton.h, {
      fill: stageHovered ? "#FFF3C4" : COLORS.parchmentLight,
      outline: stageHovered ? COLORS.gold : OUTLINE,
      outlineWidth: 4,
      shadow: 4,
    });
    // 地图色标方块
    pixelPanel(ctx, stageSelectButton.x + 10, stageSelectButton.y + 10, 32, 32, {
      fill: selMap.accentColor,
      outline: OUTLINE,
      light: "rgba(255,255,255,0.45)",
      dark: "rgba(24,24,27,0.35)",
      outlineWidth: 2.5,
      shadow: 0,
    });
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFDF5";
    ctx.fillText(String(selMap.order), stageSelectButton.x + 26, stageSelectButton.y + 27);
    ctx.font = font(900, 14.5);
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(
      fitText(ctx, selMap.name, 142),
      stageSelectButton.x + 50,
      stageSelectButton.y + 20,
    );
    ctx.font = font(700, 11);
    ctx.fillStyle = COLORS.inkMuted;
    const clearTag =
      vm.clearedStageCount !== undefined && vm.totalStageCount !== undefined
        ? `星尘×${selMap.stardustMult} · 通关 ${vm.clearedStageCount}/${vm.totalStageCount}`
        : `星尘 ×${selMap.stardustMult}`;
    ctx.fillText(clearTag, stageSelectButton.x + 50, stageSelectButton.y + 38);
    // 难度徽章
    const dPill: UiRect = { x: stageSelectButton.x + 204, y: stageSelectButton.y + 13, w: 62, h: 26 };
    pixelPanel(ctx, dPill.x, dPill.y, dPill.w, dPill.h, {
      fill: selDiff.accentColor,
      outline: OUTLINE,
      light: "rgba(255,255,255,0.35)",
      dark: "rgba(24,24,27,0.35)",
      outlineWidth: 2.5,
      shadow: 0,
    });
    ctx.font = font(900, 12.5);
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFDF5";
    ctx.fillText(selDiff.name, dPill.x + dPill.w / 2, dPill.y + dPill.h / 2 + 1);
    ctx.font = font(900, 12);
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText("切换▸", stageSelectButton.x + stageSelectButton.w - 38, stageSelectButton.y + stageSelectButton.h / 2 + 1);
    ctx.restore();

    // ---- 仅当解锁了额外属性（>5）时才渲染「属性池（自选3+随机2）」入口 ----
    if (elementPoolButton && vm.unlockedElements) {
      const epHovered = vm.hoveredButton === "elementPool";
      pixelPanel(ctx, elementPoolButton.x, elementPoolButton.y, elementPoolButton.w, elementPoolButton.h, {
        fill: epHovered ? "#CFFAFE" : "#ECFEFF",
        outline: epHovered ? "#0891B2" : "#0E7490",
        light: "#FFFFFF",
        dark: "#67E8F9",
        outlineWidth: 3,
        shadow: 3,
      });
      const starterEl = vm.selectedStarterId
        ? POKEMON_SPECIES[vm.selectedStarterId]?.element
        : undefined;
      const pickedCount = Math.min(
        3,
        new Set([
          ...(starterEl ? [starterEl] : []),
          ...(vm.selectedSlotElements ?? []).filter((e) => vm.unlockedElements?.includes(e)),
        ]).size
      );
      ctx.save();
      ctx.font = font(900, 12.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#164E63";
      ctx.fillText(
        fitText(
          ctx,
          `属性池 · 已解锁${vm.unlockedElements.length}系 (自选${pickedCount}/3 + 随机2)`,
          elementPoolButton.w - 64
        ),
        elementPoolButton.x + 12,
        elementPoolButton.y + elementPoolButton.h / 2 + 1
      );
      ctx.font = font(900, 11.5);
      ctx.textAlign = "right";
      ctx.fillStyle = "#0891B2";
      ctx.fillText("配置▸", elementPoolButton.x + elementPoolButton.w - 10, elementPoolButton.y + elementPoolButton.h / 2 + 1);
      ctx.restore();
    }

    // ---- 右上角资源胶囊 ----
    const stardustChip: UiRect = { x: 898, y: 34, w: 172, h: 44 };
    const pokedexChip: UiRect = { x: 1082, y: 34, w: 172, h: 44 };
    drawLobbyChip(ctx, store, stardustChip, `星尘 ${stardust}`, "stardust");
    drawLobbyChip(ctx, store, pokedexChip, `图鉴 ${unlockedCount}/${totalForms}`, "pokedex");

    // ---- 成就 & 无尽记录徽章条 ----
    if (vm.achievementTotal && vm.achievementTotal > 0) {
      const achCount = Math.max(0, Math.floor(vm.achievementCount ?? 0));
      const endlessBest = Math.max(0, Math.floor(vm.bestEndlessExtra ?? 0));
      const endlessWave = Math.max(0, Math.floor(vm.bestEndlessWave ?? 0));
      const badgeRect: UiRect = { x: 898, y: 84, w: 356, h: 26 };
      pixelPanel(ctx, badgeRect.x, badgeRect.y, badgeRect.w, badgeRect.h, {
        fill: "#F3E8FF",
        outline: "#5B21B6",
        light: "#FAF5FF",
        dark: "#C4B5FD",
        outlineWidth: 2.5,
        shadow: 2,
      });
      ctx.save();
      ctx.font = font(800, 11.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#4C1D95";
      const badgeText =
        endlessBest > 0
          ? `成就 ${achCount}/${vm.achievementTotal} · 无尽最高 第${endlessWave || endlessBest}波(+${endlessBest})`
          : endlessWave > 0
            ? `成就 ${achCount}/${vm.achievementTotal} · 无尽记录 第${endlessWave}波`
            : `成就 ${achCount}/${vm.achievementTotal}`;
      ctx.fillText(badgeText, badgeRect.x + badgeRect.w / 2, badgeRect.y + badgeRect.h / 2 + 1);
      ctx.restore();
    }

    // ---- 御三家选择面板（GBA 双框像素窗）----
    pixelPanel(ctx, panel.x, panel.y, panel.w, panel.h, {
      fill: "rgba(241, 245, 249, 0.96)",
      light: "#FFFFFF",
      dark: "#94A3B8",
      outline: OUTLINE,
      outlineWidth: 4,
      shadow: 6,
    });
    // 内嵌像素次级边框（GBA RPG 对话框质感）
    strokeRoundRect(ctx, panel.x + 8, panel.y + 8, panel.w - 16, panel.h - 16, 0, 2, "#64748B");
    for (const [sx, sy] of [
      [panel.x + 18, panel.y + 18],
      [panel.x + panel.w - 26, panel.y + 18],
      [panel.x + 18, panel.y + panel.h - 26],
      [panel.x + panel.w - 26, panel.y + panel.h - 26],
    ] as const) {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(sx, sy, 8, 8);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(sx + 2, sy + 2, 4, 4);
    }

    // 面板标题缎带（像素硬边）
    const ribbon: UiRect = { x: LOGICAL_WIDTH / 2 - 160, y: panel.y - 22, w: 320, h: 46 };
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: "#C8232C",
      light: "#F87171",
      dark: "#7F1D1D",
      outlineWidth: 4,
      shadow: 4,
    });
    for (const studX of [ribbon.x + 16, ribbon.x + ribbon.w - 24]) {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(studX, Math.round(ribbon.y + ribbon.h / 2 - 4), 8, 8);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(studX + 2, Math.round(ribbon.y + ribbon.h / 2 - 2), 4, 4);
    }
    outlinedText(
      ctx,
      "选择初始宝可梦",
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 20),
      "#FFFDF5",
      OUTLINE,
      4
    );

    // 5 张御三家卡片
    STARTER_SPECIES_IDS.forEach((speciesId, i) => {
      const rect: UiRect = {
        x: cardsStartX + i * (cardW + cardGap),
        y: cardsY,
        w: cardW,
        h: cardH
      };
      const unlocked = unlockById.get(speciesId) === true;
      const selected = vm.selectedStarterId === speciesId;
      const hovered = vm.hoveredStarterId === speciesId;
      drawStarterCard(ctx, store, rect, speciesId, unlocked, selected, hovered, timeSec);
      starterCards.push({ speciesId, rect, unlocked });
    });

    // ---- 底部按钮 ----
    drawLobbySecondaryButton(
      ctx,
      store,
      metaTreeButton,
      "星尘天赋树",
      COLORS.crimson,
      "stardust",
      vm.hoveredButton === "metaTree"
    );
    drawLobbySecondaryButton(
      ctx,
      store,
      pokedexButton,
      "宝可梦图鉴",
      COLORS.blue,
      "pokedex",
      vm.hoveredButton === "pokedex"
    );
    drawLobbyPrimaryButton(ctx, store, startRunButton, vm.hoveredButton === "start", timeSec);

    // 左下角「音乐」「音效」独立开关按钮（GBA 像素风格）
    const drawAudioLobbyButton = (
      rect: UiRect,
      kind: "bgm" | "sfx",
      isMuted: boolean,
      hovered: boolean
    ): void => {
      if (hovered) {
        strokeRoundRect(
          ctx,
          rect.x - 3,
          rect.y - 3,
          rect.w + 6,
          rect.h + 6,
          12,
          3,
          COLORS.goldLight
        );
      }
      const onFill = kind === "bgm" ? "#0F766E" : "#0369A1";
      const onLight = kind === "bgm" ? "#2DD4BF" : "#38BDF8";
      const onDark = kind === "bgm" ? "#115E59" : "#075985";
      pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
        fill: isMuted ? "#334155" : onFill,
        light: isMuted ? "#64748B" : onLight,
        dark: isMuted ? "#1E293B" : onDark,
        outline: OUTLINE,
        outlineWidth: 4,
        shadow: 4,
      });
      const icx = rect.x + rect.w / 2;
      const icy = rect.y + 18;
      ctx.save();
      ctx.fillStyle = isMuted ? "#CBD5E1" : COLORS.white;
      ctx.strokeStyle = isMuted ? "#CBD5E1" : COLORS.white;
      if (kind === "bgm") {
        ctx.beginPath();
        ctx.ellipse(icx - 4.5, icy + 4, 3.2, 2.4, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(icx + 4.5, icy + 2.5, 3.2, 2.4, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(icx - 1.5, icy + 3.5);
        ctx.lineTo(icx - 1.5, icy - 6);
        ctx.lineTo(icx + 7.5, icy - 7.5);
        ctx.lineTo(icx + 7.5, icy + 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(icx - 7.5, icy - 2.5);
        ctx.lineTo(icx - 4, icy - 2.5);
        ctx.lineTo(icx + 0.5, icy - 6);
        ctx.lineTo(icx + 0.5, icy + 6);
        ctx.lineTo(icx - 4, icy + 2.5);
        ctx.lineTo(icx - 7.5, icy + 2.5);
        ctx.closePath();
        ctx.fill();
        if (!isMuted) {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(icx + 2, icy, 4, -Math.PI * 0.34, Math.PI * 0.34);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(icx + 2, icy, 7, -Math.PI * 0.34, Math.PI * 0.34);
          ctx.stroke();
        }
      }
      if (isMuted) {
        ctx.beginPath();
        ctx.moveTo(icx - 9, icy - 7);
        ctx.lineTo(icx + 9, icy + 7);
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#F87171";
        ctx.stroke();
      }
      ctx.restore();
      outlinedText(
        ctx,
        kind === "bgm" ? "音乐" : "音效",
        rect.x + rect.w / 2,
        rect.y + 39,
        font(900, 11.5),
        isMuted ? "#CBD5E1" : COLORS.white,
        OUTLINE,
        2.5
      );
    };

    drawAudioLobbyButton(bgmButton, "bgm", vm.bgmMuted === true, vm.hoveredButton === "bgm");
    drawAudioLobbyButton(sfxButton, "sfx", vm.sfxMuted === true, vm.hoveredButton === "sfx");

    // 右下角「存档备份」紧凑按钮（iOS PWA 防丢保护）
    const backupHovered = vm.hoveredButton === "backup";
    if (backupHovered) {
      strokeRoundRect(
        ctx,
        backupButton.x - 3,
        backupButton.y - 3,
        backupButton.w + 6,
        backupButton.h + 6,
        12,
        3,
        COLORS.goldLight
      );
    }
    pixelPanel(ctx, backupButton.x, backupButton.y, backupButton.w, backupButton.h, {
      fill: backupHovered ? "#475569" : "#334155",
      light: "#94A3B8",
      dark: "#1E293B",
      outline: OUTLINE,
      outlineWidth: 4,
      shadow: 4,
    });
    outlinedText(
      ctx,
      "存档备份",
      backupButton.x + backupButton.w / 2,
      backupButton.y + backupButton.h / 2 + 1,
      font(900, 15.5),
      COLORS.white,
      OUTLINE,
      3
    );

    // 底部提示
    ctx.save();
    ctx.font = font(700, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(255, 233, 201, ${(0.68 + pulse * 0.08).toFixed(2)})`;
    ctx.fillText(
      fitText(
        ctx,
        "单击选择御三家与功能入口 · 天赋树永久强化 · 图鉴每点亮 6 个形态全队 +2% ATK / +2% HP",
        980
      ),
      LOGICAL_WIDTH / 2,
      678
    );
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return {
    startRunButton,
    metaTreeButton,
    pokedexButton,
    stageSelectButton,
    elementPoolButton,
    backupButton,
    bgmButton,
    sfxButton,
    starterCards,
  };
}

// ---------------------------------------------------------------------------
// 2. 星尘天赋树弹窗（单屏全景星尘技能树 · 方案 1）
// ---------------------------------------------------------------------------

export type MetaBranchId = "command" | "economy" | "slot" | "awakening" | "factions" | "cores" | "elements";

export const META_BRANCH_IDS: readonly MetaBranchId[] = [
  "command",
  "economy",
  "slot",
  "awakening",
  "factions",
  "cores",
  "elements",
];

export const META_BRANCH_LABELS: Readonly<Record<MetaBranchId, string>> = {
  command: "统帅",
  economy: "经济",
  slot: "转盘",
  awakening: "觉醒",
  factions: "阵营",
  cores: "核心库",
  elements: "属性池",
};

const BRANCH_STYLE: Readonly<
  Record<MetaBranchId, { color: string; light: string; tint: string }>
> = {
  command: { color: "#EF4444", light: "#FCA5A5", tint: "#FFE3D3" },
  economy: { color: "#F5B82E", light: "#FDE68A", tint: "#FFF3C4" },
  slot: { color: "#38BDF8", light: "#BAE6FD", tint: "#DCEBFF" },
  awakening: { color: "#A855F7", light: "#D8B4FE", tint: "#EEE0FF" },
  factions: { color: "#EC4899", light: "#F9A8D4", tint: "#FCE7F3" },
  cores: { color: "#10B981", light: "#6EE7B7", tint: "#D1FAE5" },
  elements: { color: "#06B6D4", light: "#67E8F9", tint: "#CFFAFE" },
};

export interface MetaNodeView {
  id: string;
  branch: MetaBranchId;
  name: string;
  description: string;
  /** 当前等级（0 .. maxRank） */
  rank: number;
  maxRank: number;
  /** 下一级消耗星尘（已满级时仍可传入，仅用于展示占位） */
  cost: number;
  /** 可选：外部（C06 `canUpgradeMetaNode`）给出的可购买判定；省略时按前置与星尘自动推导 */
  canBuy?: boolean;
  /** 可选：前置节点 ID 列表；未满足时卡片显示锁定态 */
  requires?: readonly string[];
  /** 可选：覆盖前置未满足提示文案（否则自动用前置节点名拼接） */
  lockedReason?: string;
}

export interface MetaBranchTabHit {
  branchId: MetaBranchId;
  rect: UiRect;
}

export interface MetaNodeButtonHit {
  nodeId: string;
  rect: UiRect;
  canBuy: boolean;
}

export interface MetaTreeHitBoxes {
  closeButton: UiRect;
  branchTabs: MetaBranchTabHit[];
  nodeButtons: MetaNodeButtonHit[];
  /** 可选：右侧详情卡「升级」按钮的独立命中信息（同时已按 nodeId 记入 nodeButtons） */
  upgradeButton?: { nodeId: string; rect: UiRect; canBuy: boolean } | null;
}

export interface MetaTreeViewModel {
  /** 当前星尘余额 */
  stardust: number;
  /** 当前激活 / 聚焦的分支 Tab，默认 "command" */
  activeBranch?: MetaBranchId;
  /** 全部天赋节点 */
  nodes: readonly MetaNodeView[];
  /** 悬停高亮的节点 ID（纯视觉，可选） */
  hoveredNodeId?: string | null;
  /** 当前选中的节点 ID（未传时默认第一个可买节点或第一个节点） */
  selectedNodeId?: string | null;
  /** 可选：已加载资源库（用于 icon_meta_* 像素图标，缺失自动回退内置像素图） */
  assets?: LoadedAssetStore | null;
  /** 可选：最近一次被「星尘不足 / 不可购买」拦截的节点 ID（触发红字抖动反馈） */
  deniedNodeId?: string | null;
  /** 可选：被拦截瞬间的 `timeSec`（与 timeSec 配合计算约 0.45s 抖动，缺省不抖动） */
  deniedAtSec?: number;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

// ---------------------------------------------------------------------------
// 2.1 单屏全景布局数据（全部坐标为左侧 680×510 星夜画布局部坐标）
// ---------------------------------------------------------------------------

interface MetaTreeLayoutEntry {
  x: number;
  y: number;
  /** 节点下方极简短名 */
  short: string;
}

const META_TREE_ROOT = { x: 340, y: 260, size: 56 } as const;
const META_NODE_SIZE = 46;
const META_CANVAS_BG = "#1B1528";

const META_TREE_LAYOUT: Readonly<Record<string, MetaTreeLayoutEntry>> = {
  // 统帅（红 · 正上 / 左上）
  cmd_limit_1: { x: 340, y: 172, short: "编队I" },
  cmd_limit_2: { x: 268, y: 104, short: "编队II" },
  cmd_limit_3: { x: 196, y: 36, short: "秘境晶" },
  gym_hp: { x: 232, y: 178, short: "道馆盾" },
  battle_speed_2x: { x: 404, y: 92, short: "2x加速" },
  battle_speed_4x: { x: 488, y: 40, short: "4x加速" },
  // 经济（金 · 右上）
  start_gold: { x: 450, y: 170, short: "启动金" },
  spin_discount: { x: 560, y: 116, short: "节俭转" },
  bounty: { x: 552, y: 220, short: "赏金" },
  // 转盘（蓝 · 右下）
  nudge_cap: { x: 450, y: 310, short: "轻推" },
  joker_rate: { x: 540, y: 400, short: "蛋亲和" },
  core_luck: { x: 626, y: 350, short: "核共振" },
  core_slot_cap: { x: 620, y: 454, short: "核心槽" },
  // 经济（金 · 右上）
  relic_slot_cap: { x: 636, y: 170, short: "宝物槽" },
  // 觉醒（紫 · 左下）
  starter_unlock: { x: 130, y: 282, short: "御三家" },
  same_elem_refine: { x: 150, y: 392, short: "吞噬精炼" },
  dormant_power: { x: 62, y: 190, short: "潜在力" },
  legendary_spark: { x: 66, y: 356, short: "幸运星" },
  // 阵营（粉 · 正下 / 中下）
  faction_arcane: { x: 272, y: 368, short: "秘法" },
  faction_curse: { x: 404, y: 368, short: "诅咒" },
  faction_workshop: { x: 212, y: 462, short: "工坊" },
  faction_berserk: { x: 466, y: 462, short: "舍身" },
  faction_wish: { x: 338, y: 452, short: "祈愿" },
};

interface MetaTreeLinkDef {
  from: "root" | string;
  to: string;
  branch: MetaBranchId;
  /** 像素正交折线路径点（局部坐标，起止可落在节点中心，节点本体随后覆盖） */
  pts: ReadonlyArray<readonly [number, number]>;
}

const META_TREE_LINKS: readonly MetaTreeLinkDef[] = [
  // 统帅（红）：树根 → cmd_limit_1 → cmd_limit_2 → cmd_limit_3；旁枝 树根 → gym_hp
  { from: "root", to: "cmd_limit_1", branch: "command", pts: [[340, 232], [340, 172]] },
  { from: "cmd_limit_1", to: "cmd_limit_2", branch: "command", pts: [[340, 172], [268, 172], [268, 104]] },
  { from: "cmd_limit_2", to: "cmd_limit_3", branch: "command", pts: [[268, 104], [240, 104], [240, 36], [196, 36]] },
  { from: "root", to: "gym_hp", branch: "command", pts: [[312, 244], [300, 244], [300, 178], [232, 178]] },
  { from: "root", to: "battle_speed_2x", branch: "command", pts: [[368, 232], [376, 232], [376, 134], [404, 134], [404, 92]] },
  { from: "battle_speed_2x", to: "battle_speed_4x", branch: "command", pts: [[404, 92], [404, 40], [488, 40]] },
  // 经济（金）：树根 → start_gold → spin_discount / bounty
  { from: "root", to: "start_gold", branch: "economy", pts: [[368, 238], [390, 238], [390, 170], [450, 170]] },
  { from: "start_gold", to: "spin_discount", branch: "economy", pts: [[450, 170], [524, 170], [524, 116], [560, 116]] },
  { from: "start_gold", to: "bounty", branch: "economy", pts: [[450, 170], [476, 170], [476, 220], [552, 220]] },
  { from: "start_gold", to: "relic_slot_cap", branch: "economy", pts: [[450, 170], [636, 170]] },
  // 转盘（蓝）：树根 → nudge_cap / joker_rate → core_luck / core_slot_cap
  { from: "root", to: "nudge_cap", branch: "slot", pts: [[368, 270], [394, 270], [394, 310], [450, 310]] },
  { from: "root", to: "joker_rate", branch: "slot", pts: [[368, 284], [500, 284], [500, 400], [540, 400]] },
  { from: "nudge_cap", to: "core_luck", branch: "slot", pts: [[450, 310], [612, 310], [612, 350]] },
  { from: "joker_rate", to: "core_luck", branch: "slot", pts: [[540, 400], [540, 350], [626, 350]] },
  { from: "nudge_cap", to: "core_slot_cap", branch: "slot", pts: [[450, 310], [450, 454], [620, 454]] },
  // 觉醒（紫）：树根 → starter_unlock / same_elem_refine → dormant_power / legendary_spark
  { from: "root", to: "starter_unlock", branch: "awakening", pts: [[312, 252], [170, 252], [170, 282], [130, 282]] },
  { from: "root", to: "same_elem_refine", branch: "awakening", pts: [[312, 268], [193, 268], [193, 392], [150, 392]] },
  { from: "starter_unlock", to: "dormant_power", branch: "awakening", pts: [[130, 282], [95, 282], [95, 190], [62, 190]] },
  { from: "same_elem_refine", to: "legendary_spark", branch: "awakening", pts: [[150, 392], [150, 356], [66, 356]] },
  // 阵营（粉）：树根 → arcane / curse；两支各自延伸并共同汇合到 faction_wish
  { from: "root", to: "faction_arcane", branch: "factions", pts: [[326, 288], [326, 312], [272, 312], [272, 368]] },
  { from: "root", to: "faction_curse", branch: "factions", pts: [[354, 288], [354, 330], [404, 330], [404, 368]] },
  { from: "faction_arcane", to: "faction_workshop", branch: "factions", pts: [[272, 368], [224, 368], [224, 462]] },
  { from: "faction_curse", to: "faction_berserk", branch: "factions", pts: [[404, 368], [466, 368], [466, 462]] },
  { from: "faction_arcane", to: "faction_wish", branch: "factions", pts: [[272, 368], [306, 368], [306, 452], [338, 452]] },
  { from: "faction_curse", to: "faction_wish", branch: "factions", pts: [[404, 368], [370, 368], [370, 452], [338, 452]] }
];

/** 专属「核心库」星图布局（activeBranch === "cores" 时独立渲染 7 枚核心包节点，清爽零重叠） */
const META_CORES_LAYOUT: Readonly<Record<string, MetaTreeLayoutEntry>> = {
  unlock_core_egg:     { x: 340, y: 120, short: "孵蛋核包" },
  unlock_core_tycoon:  { x: 184, y: 206, short: "熔炉核包" },
  unlock_core_alchemy: { x: 124, y: 344, short: "炼金核包" },
  unlock_core_nudge:   { x: 496, y: 206, short: "微调核包" },
  unlock_core_gambler: { x: 556, y: 344, short: "豪赌核包" },
  unlock_core_combo:   { x: 256, y: 392, short: "连击核包" },
  unlock_core_thorns:  { x: 424, y: 392, short: "反震核包" },
};

const META_CORES_LINKS: readonly MetaTreeLinkDef[] = [
  { from: "root", to: "unlock_core_egg", branch: "cores", pts: [[340, 232], [340, 120]] },
  { from: "root", to: "unlock_core_tycoon", branch: "cores", pts: [[312, 250], [184, 250], [184, 206]] },
  { from: "unlock_core_tycoon", to: "unlock_core_alchemy", branch: "cores", pts: [[184, 206], [124, 206], [124, 344]] },
  { from: "root", to: "unlock_core_nudge", branch: "cores", pts: [[368, 250], [496, 250], [496, 206]] },
  { from: "unlock_core_nudge", to: "unlock_core_gambler", branch: "cores", pts: [[496, 206], [556, 206], [556, 344]] },
  { from: "root", to: "unlock_core_combo", branch: "cores", pts: [[322, 286], [256, 286], [256, 392]] },
  { from: "unlock_core_combo", to: "unlock_core_thorns", branch: "cores", pts: [[256, 392], [424, 392]] },
];

/** 专属「属性池」星图布局（activeBranch === "elements" 时独立渲染 6 枚新属性解锁节点） */
const META_ELEMENTS_LAYOUT: Readonly<Record<string, MetaTreeLayoutEntry>> = {
  unlock_elem_normal:   { x: 184, y: 154, short: "一般系" },
  unlock_elem_ice:      { x: 340, y: 112, short: "冰系" },
  unlock_elem_fighting: { x: 496, y: 154, short: "格斗系" },
  unlock_elem_steel:    { x: 184, y: 368, short: "钢系" },
  unlock_elem_dark:     { x: 340, y: 408, short: "恶系" },
  unlock_elem_dragon:   { x: 496, y: 368, short: "龙系" },
};

const META_ELEMENTS_LINKS: readonly MetaTreeLinkDef[] = [
  { from: "root", to: "unlock_elem_ice", branch: "elements", pts: [[340, 232], [340, 112]] },
  { from: "root", to: "unlock_elem_normal", branch: "elements", pts: [[312, 248], [184, 248], [184, 154]] },
  { from: "root", to: "unlock_elem_fighting", branch: "elements", pts: [[368, 248], [496, 248], [496, 154]] },
  { from: "root", to: "unlock_elem_steel", branch: "elements", pts: [[312, 272], [184, 272], [184, 368]] },
  { from: "root", to: "unlock_elem_dark", branch: "elements", pts: [[340, 288], [340, 408]] },
  { from: "root", to: "unlock_elem_dragon", branch: "elements", pts: [[368, 272], [496, 272], [496, 368]] },
];

interface MetaNodeRuntimeState {
  maxRank: number;
  rank: number;
  maxed: boolean;
  prereqOk: boolean;
  unmetIds: string[];
  affordable: boolean;
  canBuy: boolean;
  insufficient: boolean;
  shortfall: number;
}

function computeMetaNodeState(
  node: MetaNodeView,
  rankById: ReadonlyMap<string, number>,
  stardust: number
): MetaNodeRuntimeState {
  const maxRank = Math.max(1, Math.floor(node.maxRank));
  const rank = clamp(Math.floor(node.rank), 0, maxRank);
  const maxed = rank >= maxRank;
  const unmetIds = (node.requires ?? []).filter(
    (reqId) => (rankById.get(reqId) ?? 0) < 1
  );
  const prereqOk = unmetIds.length === 0;
  const affordable = stardust >= node.cost;
  const canBuy = !maxed && prereqOk && (node.canBuy ?? affordable);
  const insufficient = !maxed && prereqOk && stardust < node.cost;
  const shortfall = Math.max(0, node.cost - stardust);
  return { maxRank, rank, maxed, prereqOk, unmetIds, affordable, canBuy, insufficient, shortfall };
}

// ---------------------------------------------------------------------------
// 2.2 公共弹窗外壳工具（关闭按钮 / 遮罩 / 羊皮纸外壳 / 标题缎带）
// ---------------------------------------------------------------------------

function drawCloseButton(ctx: Ctx, rect: UiRect, hovered = false): void {
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: hovered ? COLORS.goldLight : COLORS.parchmentLight,
    outlineWidth: 4,
    shadow: 3
  });
  // 像素 ×（阶梯对角线）
  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(rect.y + rect.h / 2);
  ctx.fillStyle = COLORS.ink;
  for (let i = -7; i <= 7; i += 2) {
    ctx.fillRect(cx + i - 2, cy + i - 2, 4, 4);
    ctx.fillRect(cx + i - 2, cy - i - 2, 4, 4);
  }
}

function drawModalBackdrop(ctx: Ctx, timeSec: number, tint = "18, 11, 20"): void {
  ctx.fillStyle = `rgba(${tint}, 0.72)`;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const stars: ReadonlyArray<readonly [number, number, number]> = [
    [96, 112, 6.5],
    [210, 610, 5],
    [1128, 150, 7],
    [1050, 610, 5.5],
    [332, 66, 4.5],
    [960, 46, 4.5],
    [1216, 396, 4.5],
    [60, 380, 4]
  ];
  stars.forEach(([sx, sy, sr], i) => {
    drawSparkle(ctx, sx, sy, sr, "#FFE08A", 0.32 + 0.28 * Math.sin(timeSec * 3 + i * 1.1));
  });
}

function drawModalShell(ctx: Ctx, modal: UiRect, accentTint: string): void {
  // 像素外壳：硬偏移阴影 + 4px 硬描边 + 内嵌亮暗倒角
  pixelPanel(ctx, modal.x, modal.y, modal.w, modal.h, {
    fill: COLORS.parchment,
    outlineWidth: 4,
    shadow: 6
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, modal.x + 4, modal.y + 4, modal.w - 8, modal.h - 8, 16);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 253, 240, 0.74)";
  ctx.fillRect(modal.x, modal.y, modal.w, 112);
  ctx.fillStyle = accentTint;
  ctx.fillRect(modal.x, modal.y + modal.h - 70, modal.w, 70);
  // 像素斜纹装饰（阶梯像素块）
  ctx.fillStyle = "rgba(217, 147, 26, 0.1)";
  for (let i = 0; i < 5; i += 1) {
    for (let st = 0; st < 8; st += 1) {
      ctx.fillRect(modal.x + modal.w - 70 - i * 58 + st * 12, modal.y + modal.h - 16 - st * 12, 12, 12);
    }
  }
  ctx.restore();
  // 四角像素铆钉
  for (const [sx, sy] of [
    [modal.x + 24, modal.y + 24],
    [modal.x + modal.w - 24, modal.y + 24],
    [modal.x + 24, modal.y + modal.h - 24],
    [modal.x + modal.w - 24, modal.y + modal.h - 24]
  ] as const) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(sx - 6, sy - 6, 12, 12);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(sx - 4, sy - 4, 8, 8);
    ctx.fillStyle = PIXEL_LIGHT;
    ctx.fillRect(sx - 4, sy - 4, 2, 2);
  }
}

function drawModalRibbon(
  ctx: Ctx,
  centerX: number,
  y: number,
  w: number,
  label: string,
  fill: string,
  textFill: string,
  textStroke: string,
  strokeWidth: number
): void {
  const h = 54;
  const ribbon: UiRect = { x: centerX - w / 2, y, w, h };
  pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
    fill,
    light: "rgba(255, 255, 255, 0.35)",
    dark: "rgba(24, 24, 27, 0.3)",
    outlineWidth: 4,
    shadow: 4
  });
  for (const studX of [ribbon.x + 20, ribbon.x + ribbon.w - 24]) {
    const sy = Math.round(ribbon.y + ribbon.h / 2 - 2);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(studX - 2, sy - 2, 8, 8);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(studX, sy, 4, 4);
  }
  outlinedText(
    ctx,
    label,
    ribbon.x + ribbon.w / 2,
    ribbon.y + ribbon.h / 2 + 1,
    font(900, 23),
    textFill,
    textStroke,
    strokeWidth
  );
}

// ---------------------------------------------------------------------------
// 2.3 像素图标与连线绘制工具
// ---------------------------------------------------------------------------

/** 若资源库中存在 `key` 的真实 PNG，则按中心对齐绘制（关闭平滑）并返回 true */
function tryDrawMetaSprite(
  ctx: Ctx,
  assets: LoadedAssetStore | null,
  key: string,
  cx: number,
  cy: number,
  size: number
): boolean {
  if (!assets) {
    return false;
  }
  const entry = assets.getEntry(key);
  const image = assets.getImage(key);
  if (!entry || !image) {
    return false;
  }
  const w = size;
  const h = size;
  const drawX = cx + w * ((entry.anchorX ?? 0.5) - 0.5);
  const drawY = cy + h * ((entry.anchorY ?? 0.5) - 0.5);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawSprite(ctx, assets, key, drawX, drawY, { width: w, height: h });
  ctx.restore();
  return true;
}

/** 像素实心折线（正交 / 45° 均可；起止端点各外扩半个线宽保证转角无缝） */
function drawMetaPolylineSolid(
  ctx: Ctx,
  pts: ReadonlyArray<readonly [number, number]>,
  width: number,
  color: string
): void {
  const half = width / 2;
  ctx.fillStyle = color;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (Math.abs(ax - bx) < 0.01) {
      const top = Math.min(ay, by);
      ctx.fillRect(
        Math.round(ax - half),
        Math.round(top - half),
        Math.round(width),
        Math.round(Math.abs(by - ay) + width)
      );
    } else if (Math.abs(ay - by) < 0.01) {
      const left = Math.min(ax, bx);
      ctx.fillRect(
        Math.round(left - half),
        Math.round(ay - half),
        Math.round(Math.abs(bx - ax) + width),
        Math.round(width)
      );
    } else {
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)));
      for (let s = 0; s <= steps; s += 1) {
        const t = s / Math.max(1, steps);
        ctx.fillRect(
          Math.round(ax + (bx - ax) * t - half),
          Math.round(ay + (by - ay) * t - half),
          Math.round(width),
          Math.round(width)
        );
      }
    }
  }
}

/** 像素虚线折线（沿整条折线连续推进相位，用于「可解锁目标」的脉冲虚线） */
function drawMetaPolylineDashed(
  ctx: Ctx,
  pts: ReadonlyArray<readonly [number, number]>,
  width: number,
  color: string,
  dashOn: number,
  dashOff: number,
  offset: number,
  alpha: number
): void {
  const period = dashOn + dashOff;
  const half = width / 2;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  ctx.fillStyle = color;
  let traveled = ((offset % period) + period) % period;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      continue;
    }
    const ux = dx / len;
    const uy = dy / len;
    let pos = 0;
    while (pos < len - 0.01) {
      const phase = (traveled + pos) % period;
      if (phase < dashOn) {
        const segLen = Math.min(len - pos, dashOn - phase);
        const x1 = ax + ux * pos;
        const y1 = ay + uy * pos;
        const x2 = ax + ux * (pos + segLen);
        const y2 = ay + uy * (pos + segLen);
        if (Math.abs(uy) < 0.01) {
          ctx.fillRect(
            Math.round(Math.min(x1, x2) - half),
            Math.round(y1 - half),
            Math.round(Math.abs(x2 - x1) + width),
            Math.round(width)
          );
        } else if (Math.abs(ux) < 0.01) {
          ctx.fillRect(
            Math.round(x1 - half),
            Math.round(Math.min(y1, y2) - half),
            Math.round(width),
            Math.round(Math.abs(y2 - y1) + width)
          );
        } else {
          const steps = Math.max(1, Math.ceil(Math.abs(x2 - x1)));
          for (let s = 0; s <= steps; s += 1) {
            const t = s / steps;
            ctx.fillRect(
              Math.round(x1 + (x2 - x1) * t - half),
              Math.round(y1 + (y2 - y1) * t - half),
              Math.round(width),
              Math.round(width)
            );
          }
        }
        pos += segLen;
      } else {
        pos += Math.min(len - pos, period - phase);
      }
    }
    traveled += len;
  }
  ctx.restore();
}

/** 统帅分支旗帜底图（8×8 像素图，右下角叠加 1/2/3 级小方点） */
const META_CMD_FLAG_ICON: readonly string[] = [
  "..#####.",
  "..#+++#.",
  "..#+++#.",
  "..#####.",
  "..#.....",
  "..#.....",
  "..#.....",
  "..#....."
];

/** 19 个天赋节点各自的 8×8 语义像素图标（# = 分支主色，+ = 亮色，w = 暖白） */
const META_NODE_ICONS: Readonly<Record<string, readonly string[]>> = {
  gym_hp: [
    ".######.",
    "#++++++#",
    "#+#++#+#",
    "#++++++#",
    ".#++++#.",
    ".#++++#.",
    "..#++#..",
    "...##..."
  ],
  start_gold: [
    "..####..",
    ".#++++#.",
    "#++##++#",
    "#+#++#+#",
    "#+#++#+#",
    "#++##++#",
    ".#++++#.",
    "..####.."
  ],
  spin_discount: [
    ".##...##",
    "#..#..#.",
    "....#...",
    "...#....",
    "..#.....",
    ".#......",
    "#..#..#.",
    "##...##."
  ],
  bounty: [
    "...##...",
    "...##...",
    ".######.",
    "##++++##",
    ".######.",
    "..####..",
    ".##..##.",
    "........"
  ],
  nudge_cap: [
    "...##...",
    "..#++#..",
    ".#++++#.",
    "...##...",
    "...##...",
    ".#++++#.",
    "..#++#..",
    "...##..."
  ],
  joker_rate: [
    "...##...",
    "..####..",
    ".#++++#.",
    ".#+##+#.",
    "#++##++#",
    "#++++++#",
    ".#++++#.",
    "..####.."
  ],
  core_luck: [
    "#......#",
    ".#....#.",
    "..####..",
    ".#++++#.",
    ".#+##+#.",
    ".#++++#.",
    "..####..",
    ".#....#."
  ],
  starter_unlock: [
    "..####..",
    ".#++++#.",
    "#++++++#",
    "##wwww##",
    "#++ww++#",
    "#++ww++#",
    ".#++++#.",
    "..####.."
  ],
  same_elem_refine: [
    "...##...",
    "..#++#..",
    ".#++++#.",
    ".#+##+#.",
    "#++##++#",
    "#++##++#",
    ".#++++#.",
    "..####.."
  ],
  dormant_power: [
    "..####..",
    ".#++##..",
    ".#+#....",
    ".#+#....",
    ".#++##..",
    "..####..",
    "...##...",
    "..####.."
  ],
  legendary_spark: [
    "...#....",
    "..###...",
    ".#+++#..",
    "#++##++#",
    ".#+++#..",
    "..###...",
    "...#....",
    "........"
  ],
  core_slot_cap: [
    "###..###",
    "#+#..#+#",
    "###..###",
    "........",
    "###..###",
    "#+#..#+#",
    "###..###",
    "........"
  ],
  relic_slot_cap: [
    ".######.",
    "#++##++#",
    "#++++++#",
    "########",
    "#.#++#.#",
    "#.#++#.#",
    "#..##..#",
    ".######."
  ],
  battle_speed_2x: [
    "#...#...",
    "##..##..",
    "#+#.#+#.",
    "#++##++#",
    "#+#.#+#.",
    "##..##..",
    "#...#...",
    "........"
  ],
  battle_speed_4x: [
    "w..w..w.",
    "##.##.##",
    "#++#++#+",
    "#+w#+w#w",
    "#++#++#+",
    "##.##.##",
    "w..w..w.",
    "........"
  ],
  faction_arcane: [
    "...##...",
    "..#++#..",
    ".#++++#.",
    "#++##++#",
    "#++##++#",
    ".#++++#.",
    "..#++#..",
    "...##..."
  ],
  faction_curse: [
    "..####..",
    ".#++++#.",
    "#+#++#+#",
    "#+#++#+#",
    "#++++++#",
    ".#++++#.",
    ".#.##.#.",
    "..#..#.."
  ],
  faction_berserk: [
    "#..#..#.",
    ".#.#.#..",
    "..###...",
    "###+###.",
    "..###...",
    ".#.#.#..",
    "#..#..#.",
    "........"
  ],
  faction_workshop: [
    ".#.##.#.",
    "..####..",
    ".#++++#.",
    "##++++##",
    ".#++++#.",
    "..####..",
    ".#.##.#.",
    "........"
  ],
  faction_wish: [
    ".....##.",
    "....##+.",
    "..###+..",
    ".##+++##",
    "..###+..",
    "....##+.",
    ".....##.",
    "........"
  ],
  unlock_core_egg: [
    "..####..",
    ".#++++#.",
    "#++##++#",
    "#++++++#",
    "#+#++#+#",
    "#++++++#",
    ".#++++#.",
    "..####.."
  ],
  unlock_core_tycoon: [
    "..####..",
    ".######.",
    "#++##++#",
    "#++++++#",
    "#.####.#",
    "#++++++#",
    ".#++++#.",
    "..####.."
  ],
  unlock_core_nudge: [
    "...##...",
    "..####..",
    ".#+##+#.",
    "..####..",
    "..#++#..",
    ".#+##+#.",
    "..####..",
    "...##..."
  ],
  unlock_core_combo: [
    ".....##.",
    "....#+#.",
    "...#+#..",
    "..#+#...",
    ".#+##+#.",
    "##+##+..",
    ".#.#....",
    "........"
  ],
  unlock_core_alchemy: [
    "..####..",
    "...##...",
    "..#++#..",
    ".#++++#.",
    "#+#++#+#",
    "#++++++#",
    ".#++++#.",
    "..####.."
  ],
  unlock_core_thorns: [
    ".######.",
    "#++##++#",
    "#++++++#",
    "#+#++#+#",
    ".#+##+#.",
    "..#++#..",
    "...##...",
    "........"
  ],
  unlock_core_gambler: [
    ".######.",
    "#++++++#",
    "#+#++#+#",
    "#++++++#",
    "#+####+#",
    "#++++++#",
    "#++++++#",
    ".######."
  ],
  unlock_elem_ice: [
    "...##...",
    ".#.##.#.",
    "..####..",
    "###ww###",
    "..####..",
    ".#.##.#.",
    "...##...",
    "........"
  ],
  unlock_elem_dragon: [
    "..####..",
    ".#+ww+#.",
    "###++###",
    ".##++##.",
    "..#++#..",
    ".##++##.",
    "#..##..#",
    "........"
  ],
  unlock_elem_fighting: [
    "..####..",
    ".#++++#.",
    ".#++++#.",
    ".#+##+#.",
    "..####..",
    ".##++##.",
    ".#++++#.",
    "........"
  ],
  unlock_elem_steel: [
    "..####..",
    ".#wwww#.",
    "#w++++w#",
    "#w+##+w#",
    "#w+##+w#",
    "#w++++w#",
    ".#wwww#.",
    "..####.."
  ],
  unlock_elem_dark: [
    "..####..",
    ".##+++..",
    "##++....",
    "##+.....",
    "##++....",
    ".##+++..",
    "..####..",
    "........"
  ],
  unlock_elem_normal: [
    "..####..",
    ".#++++#.",
    "#++ww++#",
    "#+w++w+#",
    "#+w++w+#",
    "#++ww++#",
    ".#++++#.",
    "..####.."
  ],
  __fallback: [
    "...##...",
    "..#++#..",
    ".#++++#.",
    "#++++++#",
    ".#++++#.",
    "..#++#..",
    "...##...",
    "........"
  ]
};

/** 节点语义像素图标（缺失资源时的兜底，每个节点图形均不相同） */
function drawMetaPixelIcon(
  ctx: Ctx,
  nodeId: string,
  cx: number,
  cy: number,
  size: number,
  accent: string,
  light: string,
  locked: boolean
): void {
  const cell = Math.max(2, Math.floor(size / 8));
  const total = cell * 8;
  const x0 = Math.round(cx - total / 2);
  const y0 = Math.round(cy - total / 2);
  const pal: Readonly<Record<string, string>> = locked
    ? { "#": "#6B6B7E", "+": "#9C9CAF", w: "#C9C9D6" }
    : { "#": accent, "+": light, w: "#FFF9E8" };
  const put = (gx: number, gy: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x0 + gx * cell, y0 + gy * cell, cell, cell);
  };
  const paintMap = (map: readonly string[]): void => {
    map.forEach((row, gy) => {
      for (let gx = 0; gx < row.length && gx < 8; gx += 1) {
        const ch = row[gx];
        if (ch === ".") {
          continue;
        }
        const color = pal[ch];
        if (color) {
          put(gx, gy, color);
        }
      }
    });
  };
  if (nodeId.startsWith("cmd_limit_")) {
    paintMap(META_CMD_FLAG_ICON);
    const pipCount = nodeId === "cmd_limit_1" ? 1 : nodeId === "cmd_limit_2" ? 2 : 3;
    const pipColor = locked ? "#9C9CAF" : "#FFE08A";
    for (let i = 0; i < pipCount; i += 1) {
      put(6 - i, 6, pipColor);
    }
    return;
  }
  paintMap(META_NODE_ICONS[nodeId] ?? META_NODE_ICONS.__fallback);
}

/** 星尘核心树根节点（56×56 像素框；优先 icon_meta_root，缺失时画发光星尘核心像素图） */
function drawMetaRootNode(
  ctx: Ctx,
  assets: LoadedAssetStore | null,
  cx: number,
  cy: number,
  pulse: number
): void {
  const size = META_TREE_ROOT.size;
  const boxX = Math.round(cx - size / 2);
  const boxY = Math.round(cy - size / 2);
  // 像素方环光晕（无 shadowBlur，纯描边叠加）
  const auraA = 0.3 + 0.26 * pulse;
  strokeRoundRect(
    ctx,
    boxX - 8,
    boxY - 8,
    size + 16,
    size + 16,
    14,
    2,
    `rgba(168, 85, 247, ${(auraA * 0.55).toFixed(2)})`
  );
  strokeRoundRect(
    ctx,
    boxX - 4,
    boxY - 4,
    size + 8,
    size + 8,
    12,
    2,
    `rgba(245, 184, 46, ${auraA.toFixed(2)})`
  );
  // 主体像素框
  fillRoundRect(ctx, boxX, boxY, size, size, 12, "#241B3F", 4, "#F5B82E");
  strokeRoundRect(ctx, boxX + 6, boxY + 6, size - 12, size - 12, 8, 2, "rgba(168, 85, 247, 0.85)");
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fillRect(boxX + 6, boxY + 5, size - 12, 2);

  const gcx = Math.round(cx);
  const gcy = Math.round(cy);
  if (!tryDrawMetaSprite(ctx, assets, "icon_meta_root", gcx, gcy, 44)) {
    // 兜底：像素四芒星尘核心
    ctx.fillStyle = "rgba(255, 224, 138, 0.95)";
    ctx.fillRect(gcx - 2, gcy - 21, 4, 42);
    ctx.fillRect(gcx - 21, gcy - 2, 42, 4);
    drawDiamond(ctx, gcx, gcy, 17, "#F5B82E", 0);
    drawDiamond(ctx, gcx, gcy, 13, "#FFE08A", 0);
    drawDiamond(ctx, gcx, gcy, 8, "#FFF9E8", 0);
    drawSparkle(ctx, gcx - 16, gcy - 16, 3, "#FFE08A", 0.9);
    drawSparkle(ctx, gcx + 16, gcy - 14, 2, "#FDE68A", 0.85);
    drawSparkle(ctx, gcx - 15, gcy + 15, 2, "#FDE68A", 0.85);
    drawSparkle(ctx, gcx + 15, gcy + 16, 3, "#FFE08A", 0.9);
  }
}

interface DrawMetaNodeParams {
  ctx: Ctx;
  assets: LoadedAssetStore | null;
  nodeId: string;
  branch: MetaBranchId;
  state: MetaNodeRuntimeState;
  gx: number;
  gy: number;
  shortName: string;
  focused: boolean;
  selected: boolean;
  pulse: number;
}

/** 绘制单个 46×46 星图节点（图标 + 右下角 r/max 角标 + 下方短名 + 状态描边） */
function drawMetaTreeNode(p: DrawMetaNodeParams): void {
  const { ctx, assets, nodeId, branch, state, gx, gy, shortName, focused, selected, pulse } = p;
  const style = BRANCH_STYLE[branch];
  const locked = !state.maxed && !state.prereqOk;
  const half = META_NODE_SIZE / 2;
  const boxX = Math.round(gx - half);
  const boxY = Math.round(gy - half);
  const dimAlpha = focused || selected ? 1 : 0.62;

  ctx.save();
  ctx.globalAlpha *= dimAlpha;

  // 可买：脉冲亮金外框
  if (state.canBuy) {
    const pulseA = (0.42 + 0.4 * pulse).toFixed(2);
    strokeRoundRect(ctx, boxX - 5, boxY - 5, META_NODE_SIZE + 10, META_NODE_SIZE + 10, 10, 3, `rgba(245, 184, 46, ${pulseA})`);
  }

  // 本体面板
  const fill = locked ? "#262232" : state.maxed ? "#1E2F25" : "#241C3A";
  const border = state.maxed ? "#FFD65C" : locked ? "#4A4658" : style.color;
  fillRoundRect(ctx, boxX, boxY, META_NODE_SIZE, META_NODE_SIZE, 8, fill, 3, border);
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(boxX + 4, boxY + 4, META_NODE_SIZE - 8, 2);
  if (state.maxed) {
    // 满级金绿双边框：外金 + 内绿
    strokeRoundRect(ctx, boxX + 3, boxY + 3, META_NODE_SIZE - 6, META_NODE_SIZE - 6, 5, 2, "#22C55E");
  } else if (!locked) {
    ctx.fillStyle = style.color;
    ctx.fillRect(boxX + 6, boxY + 3, META_NODE_SIZE - 12, 2);
  }

  // 图标 32×32（资源优先，缺失回退语义像素图）
  const iconCx = gx;
  const iconCy = gy - 2;
  if (!tryDrawMetaSprite(ctx, assets, `icon_meta_${nodeId}`, iconCx, iconCy, 32)) {
    drawMetaPixelIcon(ctx, nodeId, iconCx, iconCy, 32, style.color, style.light, locked);
  }

  // 锁定：左上角小锁徽章
  if (locked) {
    fillCircle(ctx, boxX + 9, boxY + 9, 8, "#18181B", 2, "#4A4658");
    drawLockGlyph(ctx, boxX + 9, boxY + 12, 9, true, "#9CA3AF", "#6B7280");
  }

  // 右下角迷你 r/max 角标
  const badge: UiRect = { x: boxX + 22, y: boxY + 32, w: 22, h: 12 };
  fillRoundRect(
    ctx,
    badge.x,
    badge.y,
    badge.w,
    badge.h,
    5,
    state.maxed ? "#166534" : "#18181B",
    1.5,
    state.maxed ? "#4ADE80" : locked ? "#4A4658" : border
  );
  ctx.save();
  ctx.font = font(800, 9);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = state.maxed ? "#D9F99D" : locked ? "#9CA3AF" : "#FFF7E0";
  ctx.fillText(`${state.rank}/${state.maxRank}`, badge.x + badge.w / 2, badge.y + badge.h / 2 + 0.6);
  ctx.restore();

  ctx.restore();

  // 极简短名（节点正下方）
  ctx.save();
  ctx.font = font(800, 10.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = selected
    ? "#FFFFFF"
    : locked
      ? "#8F8AA3"
      : focused
        ? "#EDE7FB"
        : "#BDB6D6";
  ctx.fillText(fitText(ctx, shortName, 66), gx, gy + 33);
  ctx.restore();

  // 选中：白色粗框 + 四角像素点缀（最上层、不降暗）
  if (selected) {
    strokeRoundRect(ctx, boxX - 4, boxY - 4, META_NODE_SIZE + 8, META_NODE_SIZE + 8, 10, 3, "#FFF9E8");
    ctx.fillStyle = "#FFF9E8";
    ctx.fillRect(boxX - 6, boxY - 6, 6, 3);
    ctx.fillRect(boxX - 6, boxY - 6, 3, 6);
    ctx.fillRect(boxX + META_NODE_SIZE, boxY - 6, 6, 3);
    ctx.fillRect(boxX + META_NODE_SIZE + 3, boxY - 6, 3, 6);
    ctx.fillRect(boxX - 6, boxY + META_NODE_SIZE + 3, 6, 3);
    ctx.fillRect(boxX - 6, boxY + META_NODE_SIZE, 3, 6);
    ctx.fillRect(boxX + META_NODE_SIZE, boxY + META_NODE_SIZE + 3, 6, 3);
    ctx.fillRect(boxX + META_NODE_SIZE + 3, boxY + META_NODE_SIZE, 3, 6);
  }
}

/**
 * 绘制单屏全景星尘天赋树弹窗：
 * - 左侧 680×510 深蓝紫星夜画布：中央发光「星尘核心」树根 + 5 条彩色枝干
 *   （统帅红 / 经济金 / 转盘蓝 / 觉醒紫 / 阵营粉）+ 19 个 46×46 像素节点；
 * - 顶部 5 个分支图例/筛选徽章（点击高亮聚焦对应枝干，其余分支轻微降暗）；
 * - 右侧 316×548 羊皮纸「节点详情与升级卡」（当前悬停 / 选中节点的大图标、
 *   分支徽章、完整名称、等级菱形、完整效果、前置依赖与升级按钮）；
 * - 返回关闭按钮、分支 Tab、19 个树节点 + 详情卡升级按钮（同 nodeId）的命中矩形，
 *   并额外暴露 `upgradeButton`。
 */
export function drawMetaTreeModal(ctx: Ctx, vm: MetaTreeViewModel): MetaTreeHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const stardust = Math.max(0, Math.floor(vm.stardust));
  const assets = vm.assets ?? null;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.4);
  const modal: UiRect = { x: 120, y: 58, w: 1040, h: 604 };
  const closeButton: UiRect = { x: modal.x + modal.w - 48, y: modal.y - 12, w: 38, h: 38 };
  /** 左侧星夜像素画布（680×506） */
  const canvas: UiRect = { x: modal.x + 16, y: modal.y + 70, w: 680, h: 506 };
  /** 右侧固定节点详情与升级卡（316×548） */
  const card: UiRect = { x: modal.x + 708, y: modal.y + 36, w: 316, h: 548 };
  const branchTabs: MetaBranchTabHit[] = [];
  const nodeButtons: MetaNodeButtonHit[] = [];
  let upgradeButton: { nodeId: string; rect: UiRect; canBuy: boolean } | null = null;

  const activeBranch: MetaBranchId = META_BRANCH_IDS.includes(
    vm.activeBranch as MetaBranchId
  )
    ? (vm.activeBranch as MetaBranchId)
    : "command";

  // 索引表
  const nodeById = new Map<string, MetaNodeView>();
  const rankById = new Map<string, number>();
  const nameById = new Map<string, string>();
  const stateById = new Map<string, MetaNodeRuntimeState>();
  for (const node of vm.nodes) {
    nodeById.set(node.id, node);
    rankById.set(node.id, node.rank);
    nameById.set(node.id, node.name);
  }
  // 前置节点可能排在后方：先收集完整等级表，再逐节点计算状态
  for (const node of vm.nodes) {
    stateById.set(node.id, computeMetaNodeState(node, rankById, stardust));
  }

  const isCoresTab = activeBranch === "cores";
  const isElementsTab = activeBranch === "elements";
  const branchNodes = vm.nodes.filter((n) => n.branch === activeBranch);
  const hoveredNode = vm.hoveredNodeId ? nodeById.get(vm.hoveredNodeId) ?? null : null;
  const rawExplicitSelected = vm.selectedNodeId ? nodeById.get(vm.selectedNodeId) ?? null : null;
  const explicitSelected =
    rawExplicitSelected &&
    (rawExplicitSelected.branch === activeBranch ||
      (!isCoresTab && !isElementsTab && rawExplicitSelected.id in META_TREE_LAYOUT))
      ? rawExplicitSelected
      : null;
  const firstBranchBuyable = branchNodes.find((n) => stateById.get(n.id)?.canBuy) ?? null;
  const firstBuyable = vm.nodes.find((n) => stateById.get(n.id)?.canBuy) ?? null;
  const focusNode =
    hoveredNode ??
    explicitSelected ??
    firstBranchBuyable ??
    branchNodes[0] ??
    firstBuyable ??
    vm.nodes[0] ??
    null;
  const focusState = focusNode ? stateById.get(focusNode.id) ?? null : null;

  ctx.save();
  try {
    drawModalBackdrop(ctx, timeSec);

    // 弹窗外壳
    drawModalShell(ctx, modal, "rgba(245, 184, 46, 0.14)");
    drawModalRibbon(
      ctx,
      modal.x + modal.w / 2,
      modal.y - 22,
      340,
      "星尘天赋树",
      COLORS.gold,
      COLORS.ink,
      "rgba(255, 252, 232, 0.65)",
      0
    );

    // 关闭按钮
    drawCloseButton(ctx, closeButton, vm.hoveredNodeId === "__close__");

    // -----------------------------------------------------------------------
    // 顶部 7 个分支图例 / 筛选徽章（点击高亮聚焦对应枝干）
    // -----------------------------------------------------------------------
    const tabY = modal.y + 36;
    const tabH = 30;
    const tabGap = 6;
    const tabW = Math.floor((canvas.w - (META_BRANCH_IDS.length - 1) * tabGap) / META_BRANCH_IDS.length);
    META_BRANCH_IDS.forEach((branchId, i) => {
      const rect: UiRect = {
        x: canvas.x + i * (tabW + tabGap),
        y: tabY,
        w: tabW,
        h: tabH
      };
      branchTabs.push({ branchId, rect: { x: rect.x, y: rect.y - 2, w: rect.w, h: rect.h + 4 } });
      const active = branchId === activeBranch;
      const style = BRANCH_STYLE[branchId];
      const branchNodes = vm.nodes.filter((n) => n.branch === branchId);
      const totalRank = branchNodes.reduce(
        (sum, n) => sum + clamp(Math.floor(n.rank), 0, Math.max(1, n.maxRank)),
        0
      );
      const totalMax = branchNodes.reduce((sum, n) => sum + Math.max(1, n.maxRank), 0);

      if (active) {
        strokeRoundRect(
          ctx,
          rect.x - 2,
          rect.y - 2,
          rect.w + 4,
          rect.h + 4,
          8,
          2,
          `rgba(245, 184, 46, ${(0.42 + 0.38 * pulse).toFixed(2)})`
        );
      }
      pixelPanel(ctx, rect.x, rect.y + (active ? 0 : 2), rect.w, rect.h, {
        fill: active ? style.color : "#EFE0C2",
        light: active ? "rgba(255, 255, 255, 0.4)" : PIXEL_LIGHT,
        dark: active ? "rgba(24, 24, 27, 0.35)" : PIXEL_DARK,
        outlineWidth: 3,
        shadow: active ? 0 : 2
      });
      const cy = rect.y + (active ? 0 : 2) + tabH / 2;
      fillCircle(ctx, rect.x + 14, cy, 8, active ? "rgba(255, 253, 245, 0.92)" : style.tint, 2, OUTLINE);
      drawBranchGlyph(ctx, rect.x + 14, cy, 10, branchId);
      ctx.save();
      ctx.font = font(900, 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? COLORS.white : COLORS.ink;
      ctx.fillText(META_BRANCH_LABELS[branchId], rect.x + 25, cy + 1);
      ctx.restore();
      ctx.save();
      ctx.font = font(800, 9.5);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? "rgba(255, 253, 245, 0.92)" : COLORS.inkMuted;
      ctx.fillText(`${totalRank}/${totalMax}`, rect.x + rect.w - 6, cy + 1);
      ctx.restore();
    });

    // -----------------------------------------------------------------------
    // 左侧 680×510 星夜画布：星尘核心 + 5 条彩色枝干 + 19 个节点
    // -----------------------------------------------------------------------
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, canvas.x + 4, canvas.y + 4, canvas.w, canvas.h, 14);
    ctx.fillStyle = "rgba(24, 24, 27, 0.42)";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    roundRectPath(ctx, canvas.x, canvas.y, canvas.w, canvas.h, 14);
    ctx.fillStyle = OUTLINE;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, canvas.x + 4, canvas.y + 4, canvas.w - 8, canvas.h - 8, 12);
    ctx.clip();
    ctx.fillStyle = META_CANVAS_BG;
    ctx.fillRect(canvas.x + 4, canvas.y + 4, canvas.w - 8, canvas.h - 8);

    // 像素网格暗纹
    ctx.fillStyle = "rgba(168, 139, 250, 0.06)";
    for (let gx = 0; gx <= canvas.w; gx += 24) {
      ctx.fillRect(canvas.x + gx, canvas.y + 4, 1, canvas.h - 8);
    }
    for (let gy = 0; gy <= canvas.h; gy += 24) {
      ctx.fillRect(canvas.x + 4, canvas.y + gy, canvas.w - 8, 1);
    }
    // 微弱星点（确定性坐标 + sin 闪烁，禁止随机）
    for (let i = 0; i < 46; i += 1) {
      const sx = 10 + ((i * 149 + 37) % 660);
      const sy = 10 + ((i * 83 + 53) % 486);
      const twinkle = 0.5 + 0.5 * Math.sin(timeSec * 2.4 + i * 1.7);
      const alpha = 0.16 + 0.32 * twinkle;
      ctx.fillStyle =
        i % 5 === 0
          ? `rgba(255, 224, 138, ${alpha.toFixed(2)})`
          : `rgba(214, 202, 255, ${(alpha * 0.85).toFixed(2)})`;
      const dot = i % 7 === 0 ? 3 : 2;
      ctx.fillRect(Math.round(canvas.x + sx), Math.round(canvas.y + sy), dot, dot);
      if (i % 11 === 0) {
        ctx.fillRect(Math.round(canvas.x + sx) - 2, Math.round(canvas.y + sy) + 1, dot + 4, 1);
      }
    }

    const isCoresView = activeBranch === "cores";
    const isElementsView = activeBranch === "elements";
    const activeLinks = isCoresView
      ? META_CORES_LINKS
      : isElementsView
        ? META_ELEMENTS_LINKS
        : META_TREE_LINKS;
    const activeLayoutMap = isCoresView
      ? META_CORES_LAYOUT
      : isElementsView
        ? META_ELEMENTS_LAYOUT
        : META_TREE_LAYOUT;

    // 枝干连线（在节点下层，端点自然被节点本体遮住）
    for (const link of activeLinks) {
      if (link.from !== "root" && !nodeById.has(link.from)) {
        continue;
      }
      const targetNode = nodeById.get(link.to);
      const targetState = stateById.get(link.to);
      if (!targetNode || !targetState) {
        continue;
      }
      const sourceRank = link.from === "root" ? 1 : rankById.get(link.from) ?? 0;
      const targetRank = rankById.get(link.to) ?? 0;
      const sourceActive = sourceRank >= 1;
      const targetActive = targetRank >= 1;
      const style = BRANCH_STYLE[link.branch];
      const focusAlpha = link.branch === activeBranch ? 1 : 0.78;
      const pts = link.pts.map(([px, py]) => [canvas.x + px, canvas.y + py] as const);

      ctx.save();
      ctx.globalAlpha *= focusAlpha;
      if (sourceActive && targetActive) {
        // 前置已激活：4px 亮色实线 + 内芯高光
        drawMetaPolylineSolid(ctx, pts, 4, style.color);
        drawMetaPolylineSolid(ctx, pts, 2, "rgba(255, 248, 225, 0.55)");
      } else if (sourceActive && targetState.prereqOk) {
        // 可解锁目标：脉冲虚线
        const offset = (timeSec * 34) % 18;
        drawMetaPolylineDashed(ctx, pts, 4, style.color, 9, 9, offset, 0.65 + 0.35 * pulse);
      } else {
        // 未解锁前置连线：保留分支色相与足够对比度，确保全景五色与汇合路径清晰可读
        drawMetaPolylineSolid(ctx, pts, 4, "#120D1C");
        drawMetaPolylineSolid(ctx, pts, 2.5, "#6E6591");
        drawMetaPolylineDashed(ctx, pts, 2, style.color, 6, 6, 0, 0.62);
      }
      ctx.restore();
    }

    // 祈愿双前置汇合标记（仅 5 分支主星图显示）
    if (!isCoresView && !isElementsView) {
      const wishLayout = META_TREE_LAYOUT.faction_wish;
      if (wishLayout) {
        const mx = canvas.x + wishLayout.x;
        const my = canvas.y + wishLayout.y - 31;
        drawDiamond(ctx, mx, my, 5, "#F472B6", 1.5);
      }
    }

    // 中央发光「星尘核心」树根
    drawMetaRootNode(
      ctx,
      assets,
      canvas.x + META_TREE_ROOT.x,
      canvas.y + META_TREE_ROOT.y,
      pulse
    );

    // 节点绘制（主星图 21 节点 / 核心库专属 7 节点）
    for (const node of vm.nodes) {
      const layout = activeLayoutMap[node.id];
      const state = stateById.get(node.id);
      if (!layout || !state) {
        continue;
      }
      const gx = canvas.x + layout.x;
      const gy = canvas.y + layout.y;
      nodeButtons.push({
        nodeId: node.id,
        rect: { x: gx - 25, y: gy - 25, w: 50, h: 50 },
        canBuy: state.canBuy
      });
      drawMetaTreeNode({
        ctx,
        assets,
        nodeId: node.id,
        branch: node.branch,
        state,
        gx,
        gy,
        shortName: layout.short,
        focused: node.branch === activeBranch,
        selected: focusNode !== null && focusNode.id === node.id,
        pulse
      });
    }
    ctx.restore(); // end canvas clip

    // -----------------------------------------------------------------------
    // 右侧 316×548 羊皮纸「节点详情与升级卡」
    // -----------------------------------------------------------------------
    pixelPanel(ctx, card.x, card.y, card.w, card.h, {
      fill: COLORS.parchmentLight,
      outline: OUTLINE,
      outlineWidth: 4,
      shadow: 5
    });
    const focusBranchId: MetaBranchId = focusNode ? focusNode.branch : activeBranch;
    const focusStyle = BRANCH_STYLE[focusBranchId];
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, card.x + 4, card.y + 4, card.w - 8, card.h - 8, 14);
    ctx.clip();
    ctx.globalAlpha *= 0.6;
    ctx.fillStyle = focusStyle.tint;
    ctx.fillRect(card.x, card.y, card.w, 76);
    ctx.globalAlpha = 1;
    ctx.fillStyle = focusStyle.color;
    ctx.fillRect(card.x, card.y, card.w, 5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.fillRect(card.x, card.y + 5, card.w, 2);
    // 底部像素斜纹装饰
    ctx.fillStyle = "rgba(217, 147, 26, 0.08)";
    for (let st = 0; st < 6; st += 1) {
      ctx.fillRect(card.x + card.w - 84 - st * 20, card.y + card.h - 14 - st * 12, 84, 12);
    }
    ctx.restore();

    // 星尘余额胶囊（卡顶）
    const dustChip: UiRect = { x: card.x + 14, y: card.y + 22, w: card.w - 28, h: 32 };
    pixelPanel(ctx, dustChip.x, dustChip.y, dustChip.w, dustChip.h, {
      fill: "#FFF3C4",
      outline: "#B7791F",
      outlineWidth: 3,
      shadow: 2
    });
    drawStardustIcon(ctx, dustChip.x + 18, dustChip.y + 16, 11);
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(fitText(ctx, `持有星尘 ${stardust}`, dustChip.w - 48), dustChip.x + 34, dustChip.y + 17);
    ctx.restore();

    if (!focusNode || !focusState) {
      ctx.save();
      ctx.font = font(800, 14);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("暂无可展示的天赋节点", card.x + card.w / 2, card.y + card.h / 2);
      ctx.restore();
    } else {
      // 分支徽章 + 节点详情标
      const pill: UiRect = { x: card.x + 14, y: card.y + 62, w: 96, h: 22 };
      fillRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 10, focusStyle.color, 2.4, OUTLINE);
      fillCircle(ctx, pill.x + 12, pill.y + 11, 7, "rgba(255, 253, 245, 0.92)", 1.5, OUTLINE);
      drawBranchGlyph(ctx, pill.x + 12, pill.y + 11, 9, focusBranchId);
      ctx.save();
      ctx.font = font(800, 11);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.white;
      ctx.fillText(`${META_BRANCH_LABELS[focusBranchId]}分支`, pill.x + 23, pill.y + 12);
      ctx.restore();
      ctx.save();
      ctx.font = font(700, 11);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("节点详情", card.x + card.w - 16, pill.y + 12);
      ctx.restore();

      // 64×64 大号像素图标框
      const iconFrame: UiRect = { x: card.x + 16, y: card.y + 96, w: 64, h: 64 };
      fillRoundRect(ctx, iconFrame.x, iconFrame.y, iconFrame.w, iconFrame.h, 12, "#241C3A", 3, focusStyle.color);
      strokeRoundRect(ctx, iconFrame.x + 6, iconFrame.y + 6, 52, 52, 8, 1.5, "rgba(255, 255, 255, 0.12)");
      const fIconX = iconFrame.x + 32;
      const fIconY = iconFrame.y + 32;
      if (!tryDrawMetaSprite(ctx, assets, `icon_meta_${focusNode.id}`, fIconX, fIconY, 50)) {
        drawMetaPixelIcon(ctx, focusNode.id, fIconX, fIconY, 48, focusStyle.color, focusStyle.light, false);
      }

      // 完整名称 + 等级菱形 r/max
      const nameX = iconFrame.x + iconFrame.w + 12;
      const nameMaxW = card.x + card.w - 16 - nameX;
      ctx.save();
      ctx.font = font(900, 18);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, focusNode.name, nameMaxW), nameX, iconFrame.y + 16);
      ctx.restore();
      for (let i = 0; i < focusState.maxRank; i += 1) {
        drawDiamond(
          ctx,
          nameX + 8 + i * 17,
          iconFrame.y + 42,
          5.5,
          i < focusState.rank ? COLORS.gold : "#E2CFA8",
          2
        );
      }
      ctx.save();
      ctx.font = font(800, 12);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = focusState.maxed ? COLORS.greenDark : COLORS.inkSoft;
      ctx.fillText(`Lv ${focusState.rank}/${focusState.maxRank}`, card.x + card.w - 16, iconFrame.y + 42);
      ctx.restore();

      // 完整效果描述面板
      const descPanel: UiRect = { x: card.x + 14, y: card.y + 174, w: card.w - 28, h: 116 };
      fillRoundRect(ctx, descPanel.x, descPanel.y, descPanel.w, descPanel.h, 10, COLORS.card, 2.4, "#D8C49E");
      ctx.save();
      ctx.font = font(800, 11);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("效果说明", descPanel.x + 12, descPanel.y + 15);
      ctx.restore();
      ctx.fillStyle = "#E2CFA8";
      ctx.fillRect(descPanel.x + 10, descPanel.y + 25, descPanel.w - 20, 1);
      ctx.save();
      ctx.font = font(600, 13);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#5B4636";
      const descLines = wrapText(ctx, focusNode.description, descPanel.w - 24).slice(0, 4);
      descLines.forEach((line, li) => {
        ctx.fillText(fitText(ctx, line, descPanel.w - 22), descPanel.x + 12, descPanel.y + 42 + li * 19);
      });
      ctx.restore();

      // 前置依赖面板
      const reqPanel: UiRect = { x: card.x + 14, y: card.y + 300, w: card.w - 28, h: 96 };
      fillRoundRect(ctx, reqPanel.x, reqPanel.y, reqPanel.w, reqPanel.h, 10, "#F7EACD", 2.4, "#D0BB94");
      ctx.save();
      ctx.font = font(800, 11);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkSoft;
      ctx.fillText("前置依赖", reqPanel.x + 12, reqPanel.y + 15);
      ctx.restore();
      ctx.fillStyle = "#D0BB94";
      ctx.fillRect(reqPanel.x + 10, reqPanel.y + 25, reqPanel.w - 20, 1);
      const reqIds = focusNode.requires ?? [];
      ctx.save();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      if (reqIds.length === 0) {
        ctx.font = font(600, 12);
        ctx.fillStyle = COLORS.inkSoft;
        ctx.fillText(
          fitText(ctx, "无前置条件 · 星尘核心直属", reqPanel.w - 24),
          reqPanel.x + 12,
          reqPanel.y + 44
        );
        if (focusNode.lockedReason) {
          ctx.font = font(600, 11);
          ctx.fillStyle = "#B45309";
          ctx.fillText(fitText(ctx, focusNode.lockedReason, reqPanel.w - 24), reqPanel.x + 12, reqPanel.y + 64);
        }
      } else {
        reqIds.slice(0, 3).forEach((reqId, i) => {
          const reqRank = rankById.get(reqId) ?? 0;
          const ok = reqRank >= 1;
          const reqName = nameById.get(reqId) ?? reqId;
          const ly = reqPanel.y + 42 + i * 18;
          ctx.font = font(800, 12);
          ctx.fillStyle = ok ? "#166534" : "#B91C1C";
          ctx.fillText(ok ? "✓" : "✗", reqPanel.x + 12, ly);
          ctx.font = font(600, 12);
          ctx.fillStyle = ok ? "#166534" : "#B45309";
          ctx.fillText(
            fitText(ctx, `${reqName} · ${ok ? "已解锁" : "未解锁"}`, reqPanel.w - 46),
            reqPanel.x + 28,
            ly
          );
        });
      }
      ctx.restore();

      // 状态 / 星尘不足红字提示
      let statusText: string;
      let statusColor: string;
      if (focusState.maxed) {
        statusText = "已达到最高等级 · 效果全部激活";
        statusColor = "#166534";
      } else if (!focusState.prereqOk) {
        const names = focusState.unmetIds.map((id) => nameById.get(id) ?? id).join("、");
        statusText = focusNode.lockedReason ?? `需先解锁：${names}`;
        statusColor = "#B45309";
      } else if (focusState.canBuy) {
        statusText = "星尘充足 · 可立即升级";
        statusColor = "#B45309";
      } else if (focusState.insufficient) {
        statusText = focusState.shortfall > 0 ? `星尘不足 · 还差 ${focusState.shortfall} 星尘` : "星尘不足";
        statusColor = "#B91C1C";
      } else {
        statusText = "暂不可升级";
        statusColor = COLORS.inkMuted;
      }
      ctx.save();
      ctx.font = font(800, 12.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = statusColor;
      ctx.fillText(fitText(ctx, statusText, card.w - 36), card.x + card.w / 2, 519);
      ctx.restore();

      // 底部大号「升级 · 消耗 XX 星尘」像素按钮（星尘不足红框 + 横向抖动）
      const denied =
        vm.deniedNodeId === focusNode.id &&
        vm.deniedAtSec != null &&
        timeSec >= vm.deniedAtSec &&
        timeSec - vm.deniedAtSec < 0.45;
      const denyT = denied && vm.deniedAtSec != null ? timeSec - vm.deniedAtSec : 0;
      const shakeDx = denied ? Math.round(Math.sin(denyT * 78) * 5 * (1 - denyT / 0.45)) : 0;
      const upRect: UiRect = { x: card.x + 14, y: 544, w: card.w - 28, h: 54 };
      const btnX = upRect.x + shakeDx;
      upgradeButton = { nodeId: focusNode.id, rect: upRect, canBuy: focusState.canBuy };
      nodeButtons.push({ nodeId: focusNode.id, rect: upRect, canBuy: focusState.canBuy });

      if (focusState.maxed) {
        fillRoundRect(ctx, btnX, upRect.y, upRect.w, upRect.h, 14, "#22A857", 3.6, OUTLINE);
        fillRoundRect(ctx, btnX + 10, upRect.y + 6, upRect.w - 20, 10, 5, "rgba(255, 255, 255, 0.28)");
        outlinedText(
          ctx,
          "已满级 ✓",
          btnX + upRect.w / 2,
          upRect.y + upRect.h / 2 + 1,
          font(900, 17),
          COLORS.white,
          OUTLINE,
          3.4
        );
      } else if (!focusState.prereqOk) {
        fillRoundRect(ctx, btnX, upRect.y, upRect.w, upRect.h, 14, "#E5DBC8", 3, "#8C7458");
        drawLockGlyph(ctx, btnX + 40, upRect.y + upRect.h / 2 + 2, 15, true, "#9CA3AF", "#6B7280");
        ctx.save();
        ctx.font = font(900, 14);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#6B5A44";
        ctx.fillText(fitText(ctx, "前置未满足", upRect.w - 78), btnX + 60, upRect.y + upRect.h / 2 + 1);
        ctx.restore();
      } else {
        const isAffordable = focusState.canBuy;
        const flashRed = focusState.insufficient && denied;
        const fill = isAffordable ? COLORS.gold : "#EFE2CE";
        const border = isAffordable ? OUTLINE : flashRed ? "#B91C1C" : "#8C7458";
        if (flashRed) {
          strokeRoundRect(
            ctx,
            btnX - 4,
            upRect.y - 4,
            upRect.w + 8,
            upRect.h + 8,
            16,
            3,
            `rgba(185, 28, 28, ${(0.4 + 0.5 * (1 - denyT / 0.45)).toFixed(2)})`
          );
        }
        fillRoundRect(ctx, btnX, upRect.y, upRect.w, upRect.h, 14, fill, 3.6, border);
        if (isAffordable) {
          fillRoundRect(ctx, btnX + 12, upRect.y + 6, upRect.w - 24, 10, 5, "rgba(255, 252, 232, 0.55)");
          drawSparkle(ctx, btnX + 22, upRect.y + 17, 5 + pulse * 1.2, "#FFF7D6", 0.95);
          drawSparkle(ctx, btnX + upRect.w - 22, upRect.y + upRect.h - 14, 4 + pulse, "#FFF7D6", 0.8);
        }
        drawStardustIcon(ctx, btnX + 30, upRect.y + upRect.h / 2, 11);
        ctx.save();
        ctx.font = font(900, 15);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isAffordable ? COLORS.ink : focusState.insufficient ? "#991B1B" : "#6B5A44";
        ctx.fillText(
          fitText(ctx, `升级 · 消耗 ${focusNode.cost} 星尘`, upRect.w - 58),
          btnX + 48,
          upRect.y + upRect.h / 2 + 1
        );
        ctx.restore();
      }

      // 卡底说明
      ctx.save();
      ctx.font = font(700, 11);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("升级立即生效 · 跨局永久保留", card.x + card.w / 2, 615);
      ctx.restore();
    }

    // -----------------------------------------------------------------------
    // 弹窗底部提示
    // -----------------------------------------------------------------------
    ctx.save();
    ctx.font = font(700, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(
      fitText(ctx, "仅击破审判波(第5/15/25波)、Boss波(第10/20/30波)与新图鉴产出星尘 · 已购天赋永久生效", canvas.w - 40),
      canvas.x + canvas.w / 2,
      647
    );
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return {
    closeButton,
    branchTabs,
    nodeButtons,
    upgradeButton
  };
}

// ---------------------------------------------------------------------------
// 3. 宝可梦图鉴弹窗（60 形态分页，形态数由 POKEMON_SPECIES 推导）
// ---------------------------------------------------------------------------

export interface PokedexFormDef {
  /** 独立形态资源键（与 manifest / C06 图鉴记录键一致） */
  assetKey: string;
  /** 官方正名 */
  name: string;
  speciesId: string;
  element: ElementType;
  rarity: RarityId;
  stage: EvolutionStage;
}

/** 全部独立官方形态清单（按物种表 / 进化链顺序，当前 30 物种 / 60 形态） */
export const POKEDEX_FORMS: readonly PokedexFormDef[] = Object.values(
  POKEMON_SPECIES
).flatMap((species) =>
  species.forms.map((form) => ({
    assetKey: form.assetKey,
    name: form.name,
    speciesId: species.id,
    element: species.element,
    rarity: species.rarity,
    stage: form.stage,
  }))
);

export const POKEDEX_TOTAL_FORMS = POKEDEX_FORMS.length;

/** 图鉴中单个形态的收集记录（与 C06 `PokedexEntry` 字段兼容） */
export interface PokedexEntryView {
  /** 遇见次数（> 0 即视为已遇见） */
  seenCount: number;
  /** 历史最高 Absorb LV */
  maxAbsorbLv: number;
  /** 首次遇见波次（可选，仅预留） */
  firstUnlockedAtWave?: number;
}

export type PokedexElementFilter = ElementType | "all";

export interface PokedexElementTabHit {
  element: PokedexElementFilter;
  rect: UiRect;
}

export interface PokedexHitBoxes {
  closeButton: UiRect;
  elementTabs: PokedexElementTabHit[];
  /** 上一页箭头命中矩形（是否可用请看 canPrev） */
  prevPage: UiRect;
  /** 下一页箭头命中矩形（是否可用请看 canNext） */
  nextPage: UiRect;
  /** 当前页码（0 起，已按筛选后页数钳制） */
  page: number;
  pageCount: number;
  canPrev: boolean;
  canNext: boolean;
  /** 已点亮形态数 / 形态总数 / 当前图鉴加成百分比 */
  unlockedCount: number;
  totalForms: number;
  bonusPct: number;
}

export interface PokedexViewModel {
  /** 以形态 assetKey 为键的图鉴记录表 */
  entries: Readonly<Record<string, PokedexEntryView>>;
  /** 属性筛选，默认 "all" */
  elementFilter?: PokedexElementFilter;
  /** 当前页码（0 起），默认 0；越界自动钳制 */
  page?: number;
  /** 悬停高亮的形态 assetKey（纯视觉，可选） */
  hoveredAssetKey?: string | null;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

function isEntrySeen(entry: PokedexEntryView | undefined): entry is PokedexEntryView {
  return entry !== undefined && (entry.seenCount > 0 || entry.maxAbsorbLv > 0);
}

function drawPokedexCard(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  rect: UiRect,
  form: PokedexFormDef,
  entry: PokedexEntryView | undefined,
  hovered: boolean
): void {
  const seen = isEntrySeen(entry);
  const x = rect.x;
  const y = rect.y;
  const w = rect.w;
  const h = rect.h;
  const element = form.element;
  const elemColor = ELEMENT_COLORS[element];

  // 像素卡片底（硬偏移阴影 + 硬描边 + 倒角）
  pixelPanel(ctx, x, y, w, h, {
    fill: seen ? COLORS.card : "#EFE3CC",
    outline: hovered ? COLORS.gold : OUTLINE,
    outlineWidth: 4,
    shadow: 4
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 16);
  ctx.clip();
  ctx.fillStyle = seen ? "rgba(255, 255, 255, 0.5)" : "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(x, y, w, 14);
  // 左缘属性色条
  ctx.fillStyle = elemColor;
  ctx.globalAlpha *= seen ? 0.9 : 0.35;
  ctx.fillRect(x, y, 6, h);
  ctx.restore();

  // 头像框
  const portrait: UiRect = { x: x + 12, y: y + 8, w: 88, h: h - 16 };
  if (seen) {
    fillRoundRect(
      ctx,
      portrait.x,
      portrait.y,
      portrait.w,
      portrait.h,
      12,
      ELEMENT_PASTEL[element],
      3,
      OUTLINE
    );
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, portrait.x, portrait.y, portrait.w, portrait.h, 12);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.fillRect(portrait.x, portrait.y, portrait.w, 10);
    ellipsePath(
      ctx,
      portrait.x + portrait.w / 2,
      portrait.y + portrait.h - 15,
      portrait.w * 0.32,
      8
    );
    ctx.fillStyle = "rgba(43, 30, 26, 0.14)";
    ctx.fill();
    const pcx = portrait.x + portrait.w / 2;
    if (store) {
      ctx.imageSmoothingEnabled = false;
      drawSprite(ctx, store, form.assetKey, pcx, portrait.y + portrait.h - 14, { width: 74 });
    } else {
      drawFallbackCreature(ctx, pcx, portrait.y + portrait.h / 2 - 4, 58, element);
    }
    // 进化阶小星标（左下角）
    for (let i = 0; i < 3; i += 1) {
      const sx = portrait.x + 13 + i * 11;
      const sy = portrait.y + portrait.h - 11;
      starPath(ctx, sx, sy, 3.8, 1.6, 5);
      ctx.fillStyle = i < form.stage ? COLORS.gold : "rgba(255, 255, 255, 0.5)";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = i < form.stage ? OUTLINE : "#B79D75";
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // 未遇见：深色剪影占位
    fillRoundRect(ctx, portrait.x, portrait.y, portrait.w, portrait.h, 12, "#3A2B24", 3, OUTLINE);
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, portrait.x, portrait.y, portrait.w, portrait.h, 12);
    ctx.clip();
    const pcx = portrait.x + portrait.w / 2;
    const pcy = portrait.y + portrait.h / 2 + 2;
    ctx.fillStyle = "#554034";
    ellipsePath(ctx, pcx, pcy + 14, 22, 20);
    ctx.fill();
    fillCircle(ctx, pcx, pcy - 6, 17, "#554034", 0);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(pcx + dir * 8, pcy - 16);
      ctx.lineTo(pcx + dir * 18, pcy - 34);
      ctx.lineTo(pcx + dir * 22, pcy - 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255, 224, 138, 0.55)";
    ctx.font = font(900, 26);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", pcx, pcy + 2);
    drawSparkle(ctx, portrait.x + portrait.w - 14, portrait.y + 14, 4.5, "#FFE08A", 0.5);
    ctx.restore();
  }

  // ---- 右侧文字信息 ----
  const tx = x + 110;
  const textW = w - 120;
  // 名称
  ctx.save();
  ctx.font = font(900, seen ? 16 : 18);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = seen ? COLORS.ink : "#8A6B4A";
  ctx.fillText(fitText(ctx, seen ? form.name : "???", textW), tx, y + 25);
  ctx.restore();

  // 属性 / 稀有度胶囊
  const chipY = y + 38;
  const elemW = 40;
  const rareW = 44;
  const drawMiniTag = (cx: number, cw: number, text: string, bg: string, alpha: number): void => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    fillRoundRect(ctx, cx, chipY, cw, 18, 9, bg, 2, OUTLINE);
    ctx.font = font(800, 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText(text, cx + cw / 2, chipY + 9.6);
    ctx.restore();
  };
  drawMiniTag(tx, elemW, ELEMENT_LABELS[element], elemColor, seen ? 1 : 0.72);
  drawMiniTag(tx + elemW + 5, rareW, RARITY_LABELS[form.rarity], RARITY_COLORS[form.rarity], seen ? 1 : 0.72);

  // 分割线
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tx, y + 65);
  ctx.lineTo(x + w - 12, y + 65);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = COLORS.divider;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  // 最高 Absorb LV / 遇见次数
  ctx.save();
  ctx.font = font(800, 11.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = seen ? "#4A3428" : "#9A805B";
  ctx.fillText(
    fitText(ctx, seen ? `最高 Absorb LV ${Math.max(0, Math.floor(entry?.maxAbsorbLv ?? 0))}` : "最高 Absorb LV —", textW),
    tx,
    y + 82
  );
  ctx.fillStyle = seen ? COLORS.inkSoft : COLORS.inkMuted;
  ctx.fillText(
    fitText(ctx, seen ? `遇见 ×${Math.max(1, Math.floor(entry?.seenCount ?? 0))}` : "尚未遇见 · 继续探索", textW),
    tx,
    y + 101
  );
  ctx.restore();

  if (seen) {
    drawSparkle(ctx, x + w - 16, y + 16, 5.5, COLORS.gold, 0.85);
  }
}

/**
 * 绘制宝可梦图鉴弹窗：分页网格展示全部 60 个独立官方形态
 * （未遇见显示剪影占位 + `???`；已遇见调用 `drawSprite` 并显示官方正名、
 * 最高 Absorb LV、遇见次数），顶部显示属性筛选 Tab 与收集里程碑加成
 * （每点亮 6 个形态全队 +2% ATK / +2% HP）。
 * 返回关闭按钮、属性 Tab 与左右翻页按钮的精确命中矩形。
 */
export function drawPokedexModal(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  vm: PokedexViewModel
): PokedexHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
  const modal: UiRect = { x: 54, y: 52, w: 1172, h: 624 };
  const closeButton: UiRect = { x: modal.x + modal.w - 56, y: modal.y + 20, w: 40, h: 40 };
  const entries = vm.entries ?? {};

  // 统计：已点亮数量 + 各属性收集进度
  let unlockedCount = 0;
  const seenByElement: Record<ElementType, number> = {
    fire: 0,
    water: 0,
    grass: 0,
    electric: 0,
    psychic: 0,
    ice: 0,
    dragon: 0,
    fighting: 0,
    steel: 0,
    dark: 0,
    normal: 0,
  };
  const totalByElement: Record<ElementType, number> = {
    fire: 0,
    water: 0,
    grass: 0,
    electric: 0,
    psychic: 0,
    ice: 0,
    dragon: 0,
    fighting: 0,
    steel: 0,
    dark: 0,
    normal: 0,
  };
  for (const form of POKEDEX_FORMS) {
    totalByElement[form.element] += 1;
    if (isEntrySeen(entries[form.assetKey])) {
      unlockedCount += 1;
      seenByElement[form.element] += 1;
    }
  }

  const activeFilter: PokedexElementFilter =
    vm.elementFilter === undefined ||
    vm.elementFilter === "all" ||
    ELEMENT_ORDER.includes(vm.elementFilter)
      ? (vm.elementFilter ?? "all")
      : "all";

  const filteredForms =
    activeFilter === "all"
      ? POKEDEX_FORMS
      : POKEDEX_FORMS.filter((f) => f.element === activeFilter);
  const pageCount = Math.max(1, Math.ceil(filteredForms.length / POKEDEX_PAGE_SIZE));
  const rawPage = Number.isFinite(vm.page ?? 0) ? Math.floor(vm.page ?? 0) : 0;
  const page = clamp(rawPage, 0, pageCount - 1);
  const canPrev = page > 0;
  const canNext = page < pageCount - 1;
  const pageForms = filteredForms.slice(
    page * POKEDEX_PAGE_SIZE,
    page * POKEDEX_PAGE_SIZE + POKEDEX_PAGE_SIZE
  );

  const bonusPct =
    Math.floor(unlockedCount / POKEDEX_MILESTONE_STEP) * POKEDEX_MILESTONE_BONUS_PCT;

  // 固定布局：2×6 双行元素筛选 Tab（适配 11 属性 + 全部）
  const tabs: PokedexElementTabHit[] = [];
  const tabDefs: readonly PokedexElementFilter[] = ["all", ...ELEMENT_ORDER];
  const tabsInnerX = modal.x + 28;
  const tabsInnerW = modal.w - 56;
  const tabGap = 8;
  const tabCols = 6;
  const tabW = (tabsInnerW - (tabCols - 1) * tabGap) / tabCols;
  const tabsY = modal.y + 74;
  const tabH = 30;
  const tabRowGap = 6;

  // 网格几何
  const cols = 4;
  const rows = 3;
  const cardW = 258;
  const cardH = 122;
  const gapX = 16;
  const gapY = 10;
  const gridW = cols * cardW + (cols - 1) * gapX;
  const gridX = modal.x + (modal.w - gridW) / 2;
  const gridY = modal.y + 148;

  // 翻页按钮
  const pagerCy = modal.y + modal.h - 50;
  const prevCx = modal.x + modal.w / 2 - 200;
  const nextCx = modal.x + modal.w / 2 + 200;
  const prevPage: UiRect = { x: prevCx - 22, y: pagerCy - 22, w: 44, h: 44 };
  const nextPage: UiRect = { x: nextCx - 22, y: pagerCy - 22, w: 44, h: 44 };

  ctx.save();
  try {
    drawModalBackdrop(ctx, timeSec);

    // 外壳
    drawModalShell(ctx, modal, "rgba(216, 65, 47, 0.1)");
    drawModalRibbon(
      ctx,
      modal.x + modal.w / 2,
      modal.y - 22,
      320,
      "宝可梦图鉴",
      COLORS.crimson,
      COLORS.parchmentLight,
      OUTLINE,
      5
    );
    drawCloseButton(ctx, closeButton);

    // ---- 收集进度胶囊 ----
    const progressChip: UiRect = { x: modal.x + 28, y: modal.y + 24, w: 278, h: 44 };
    pixelPanel(ctx, progressChip.x, progressChip.y, progressChip.w, progressChip.h, {
      fill: COLORS.parchmentLight,
      outlineWidth: 4,
      shadow: 3
    });
    drawPokeballGlyph(ctx, progressChip.x + 25, progressChip.y + progressChip.h / 2, 13, COLORS.crimson, COLORS.white, 2.8);
    ctx.save();
    ctx.font = font(900, 15.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(
      fitText(ctx, `已点亮 ${unlockedCount} / ${POKEDEX_TOTAL_FORMS}`, progressChip.w - 52),
      progressChip.x + 45,
      progressChip.y + progressChip.h / 2 + 1
    );
    ctx.restore();

    // ---- 里程碑加成胶囊 ----
    const bonusChip: UiRect = {
      x: progressChip.x + progressChip.w + 14,
      y: modal.y + 24,
      w: modal.x + modal.w - 74 - (progressChip.x + progressChip.w + 14),
      h: 44
    };
    fillRoundRect(ctx, bonusChip.x + 1, bonusChip.y + 3, bonusChip.w, bonusChip.h, 22, "rgba(27, 18, 24, 0.18)");
    fillRoundRect(ctx, bonusChip.x, bonusChip.y, bonusChip.w, bonusChip.h, 22, "#FFF3C4", 3.4, OUTLINE);
    fillRoundRect(ctx, bonusChip.x + 8, bonusChip.y + 4, bonusChip.w - 16, 10, 5, "rgba(255, 255, 255, 0.55)");
    drawStardustIcon(ctx, bonusChip.x + 25, bonusChip.y + bonusChip.h / 2, 13.5);
    ctx.save();
    ctx.font = font(800, 13);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#6B3A0E";
    const bonusText = `收集加成 +${bonusPct}% ATK / +${bonusPct}% HP · 每点亮 ${POKEDEX_MILESTONE_STEP} 个形态 +${POKEDEX_MILESTONE_BONUS_PCT}%`;
    ctx.fillText(
      fitText(ctx, bonusText, bonusChip.w - 130),
      bonusChip.x + 44,
      bonusChip.y + bonusChip.h / 2 + 1
    );
    ctx.restore();
    // 当前周期 6 个进度点
    const cycleFilled =
      unlockedCount >= POKEDEX_TOTAL_FORMS
        ? POKEDEX_MILESTONE_STEP
        : unlockedCount % POKEDEX_MILESTONE_STEP;
    for (let i = 0; i < POKEDEX_MILESTONE_STEP; i += 1) {
      const cx = bonusChip.x + bonusChip.w - 92 + i * 13;
      const cy = bonusChip.y + bonusChip.h / 2;
      if (i < cycleFilled) {
        fillCircle(ctx, cx, cy, 4.6, COLORS.gold, 2, OUTLINE);
        fillCircle(ctx, cx - 1.3, cy - 1.3, 1.3, "rgba(255, 253, 245, 0.9)", 0);
      } else {
        fillCircle(ctx, cx, cy, 4.6, "#F1E2BF", 2, "#B79D75");
      }
    }

    // ---- 2×6 属性筛选 Tab ----
    tabDefs.forEach((def, i) => {
      const tCol = i % tabCols;
      const tRow = Math.floor(i / tabCols);
      const rect: UiRect = {
        x: tabsInnerX + tCol * (tabW + tabGap),
        y: tabsY + tRow * (tabH + tabRowGap),
        w: tabW,
        h: tabH
      };
      tabs.push({ element: def, rect });
      const active = def === activeFilter;
      const baseColor = def === "all" ? COLORS.crimson : ELEMENT_COLORS[def];
      const count =
        def === "all"
          ? `${unlockedCount}/${POKEDEX_TOTAL_FORMS}`
          : `${seenByElement[def]}/${totalByElement[def]}`;
      const label = def === "all" ? "全部" : ELEMENT_LABELS[def];

      if (active) {
        strokeRoundRect(
          ctx,
          rect.x - 3,
          rect.y - 3,
          rect.w + 6,
          rect.h + 6,
          16,
          4,
          `rgba(245, 184, 46, ${(0.5 + pulse * 0.3).toFixed(2)})`
        );
      }
      pixelPanel(ctx, rect.x, rect.y + (active ? 0 : 2), rect.w, rect.h, {
        fill: active ? baseColor : "#F1E2BF",
        light: active ? "rgba(255, 255, 255, 0.4)" : PIXEL_LIGHT,
        dark: active ? "rgba(24, 24, 27, 0.35)" : PIXEL_DARK,
        outlineWidth: 4,
        shadow: active ? 0 : 3
      });
      // 选中态 / 未选中态都补绘属性圆标，保证 6 个页签视觉语言一致
      if (def !== "all") {
        fillCircle(
          ctx,
          rect.x + 20,
          rect.y + (active ? 0 : 2) + rect.h / 2,
          6,
          ELEMENT_COLORS[def],
          2,
          OUTLINE
        );
      }
      ctx.save();
      ctx.font = font(900, 15);
      ctx.textAlign = def === "all" ? "center" : "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? COLORS.white : COLORS.inkSoft;
      const labelX = def === "all" ? rect.x + rect.w / 2 - 20 : rect.x + 33;
      const labelW = ctx.measureText(label).width;
      ctx.fillText(label, labelX, rect.y + (active ? 0 : 2) + rect.h / 2 + 0.6);
      ctx.restore();
      ctx.save();
      ctx.font = font(800, 11.5);
      const countW = ctx.measureText(count).width;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? "rgba(255, 253, 245, 0.92)" : COLORS.inkMuted;
      ctx.fillText(count, rect.x + rect.w - 12, rect.y + (active ? 0 : 2) + rect.h / 2 + 0.6);
      ctx.restore();
      // 选中态闪光：按实测标签 / 计数宽度夹在两者之间，彻底避开 `0/60` 等尾数
      if (active) {
        const labelEnd = def === "all" ? labelX + labelW / 2 : labelX + labelW;
        const countStart = rect.x + rect.w - 12 - countW;
        const sparkleX = Math.max(labelEnd + 12, Math.min(countStart - 12, rect.x + rect.w - 30));
        drawSparkle(ctx, sparkleX, rect.y + rect.h / 2, 4.5 + pulse, "#FFF3B0", 0.9);
      }
    });

    // ---- 形态卡片网格 ----
    pageForms.forEach((form, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rect: UiRect = {
        x: gridX + col * (cardW + gapX),
        y: gridY + row * (cardH + gapY),
        w: cardW,
        h: cardH
      };
      drawPokedexCard(
        ctx,
        store,
        rect,
        form,
        entries[form.assetKey],
        vm.hoveredAssetKey === form.assetKey
      );
    });

    if (pageForms.length === 0) {
      const empty: UiRect = { x: gridX, y: gridY, w: gridW, h: rows * cardH + (rows - 1) * gapY };
      fillRoundRect(ctx, empty.x, empty.y, empty.w, empty.h, 20, "#F2E5C6", 3, "#C9B185");
      ctx.save();
      ctx.font = font(800, 16);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("该属性暂无形态记录", empty.x + empty.w / 2, empty.y + empty.h / 2);
      ctx.restore();
    }

    // ---- 翻页区 ----
    const drawPagerButton = (rect: UiRect, enabled: boolean, direction: -1 | 1): void => {
      const cx = rect.x + rect.w / 2;
      const cy = rect.y + rect.h / 2;
      if (enabled) {
        strokeRoundRect(
          ctx,
          rect.x - 3,
          rect.y - 3,
          rect.w + 6,
          rect.h + 6,
          25,
          3,
          `rgba(245, 184, 46, ${(0.35 + pulse * 0.35).toFixed(2)})`
        );
      }
      fillCircle(ctx, cx, cy + 3, rect.w / 2, "rgba(27, 18, 24, 0.25)", 0);
      fillCircle(ctx, cx, cy, rect.w / 2, enabled ? COLORS.gold : "#CFC3AC", 3.6, enabled ? OUTLINE : "#8C7458");
      if (enabled) {
        fillCircle(ctx, cx, cy - 3, rect.w / 2 - 8, "rgba(255, 252, 232, 0.35)", 0);
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(direction, 1);
      ctx.beginPath();
      ctx.moveTo(-4.5, -8);
      ctx.lineTo(6, 0);
      ctx.lineTo(-4.5, 8);
      ctx.closePath();
      ctx.fillStyle = enabled ? COLORS.ink : "#9A805B";
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = enabled ? COLORS.ink : "#8C7458";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    };
    drawPagerButton(prevPage, canPrev, -1);
    drawPagerButton(nextPage, canNext, 1);

    // 页码指示
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    const filterLabel = activeFilter === "all" ? "全部" : `${ELEMENT_LABELS[activeFilter]}系`;
    ctx.fillText(
      fitText(
        ctx,
        `${filterLabel} · 第 ${page + 1} / ${pageCount} 页 · 共 ${filteredForms.length} 个形态`,
        320
      ),
      modal.x + modal.w / 2,
      pagerCy + 0.5
    );
    ctx.restore();

    // 底部提示
    ctx.save();
    ctx.font = font(700, 11.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(
      "局内召唤或进化到新形态即永久点亮图鉴 · 单击左右箭头翻页",
      modal.x + modal.w / 2,
      modal.y + modal.h - 18
    );
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return {
    closeButton,
    elementTabs: tabs,
    prevPage,
    nextPage,
    page,
    pageCount,
    canPrev,
    canNext,
    unlockedCount,
    totalForms: POKEDEX_TOTAL_FORMS,
    bonusPct,
  };
}

// ---------------------------------------------------------------------------
// 4. 地图与难度选择弹窗（4 梯度地图 × 3 难度）
// ---------------------------------------------------------------------------

export interface StageSelectMapView {
  id: StageMapId;
  order: number;
  name: string;
  accentColor: string;
  stardustMult: number;
  envTag: string;
  envDescription: string;
  unlocked: boolean;
  requiresMapName?: string;
  clearedDiffs: Record<DifficultyId, boolean>;
}

export interface StageSelectDifficultyView {
  id: DifficultyId;
  name: string;
  accentColor: string;
  enemyHpMult: number;
  enemyAtkMult: number;
  stardustMult: number;
  firstClearBonus: number;
  waveCount?: number;
  note: string;
  unlocked: boolean;
  cleared: boolean;
  lockReason?: string;
}

export interface StageSelectViewModel {
  maps: readonly StageSelectMapView[];
  difficulties: readonly StageSelectDifficultyView[];
  selectedMapId: StageMapId;
  selectedDifficulty: DifficultyId;
  clearedCount: number;
  totalCount: number;
  hoveredMapId?: StageMapId | null;
  hoveredDifficultyId?: DifficultyId | null;
  hoveredAction?: "close" | "confirm" | "start" | null;
  assets?: LoadedAssetStore | null;
  timeSec?: number;
}

export interface StageSelectHitBoxes {
  backdrop: UiRect;
  modal: UiRect;
  closeButton: UiRect;
  mapCards: Array<{ mapId: StageMapId; rect: UiRect; unlocked: boolean }>;
  difficultyCards: Array<{ difficultyId: DifficultyId; rect: UiRect; unlocked: boolean }>;
  confirmButton: UiRect;
  startNowButton: UiRect;
}

/** 卡片顶部迷你像素生态缩略图（优先显示真实地图像素贴图） */
function drawMiniBiomePreview(
  ctx: Ctx,
  mapId: StageMapId,
  rect: UiRect,
  assets: LoadedAssetStore | null | undefined,
): void {
  const { x, y, w, h } = rect;
  const bgKey = STAGE_MAPS[mapId]?.bgAssetKey;
  const realImg = bgKey ? assets?.getImage(bgKey) : undefined;
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, 4);
  ctx.clip();
  if (realImg && assets && bgKey) {
    ctx.imageSmoothingEnabled = false;
    drawSprite(ctx, assets, bgKey, x + w / 2, y + h / 2, {
      width: w,
      height: Math.round((w / 1280) * 720),
      shadow: false,
    });
    ctx.restore();
    strokeRoundRect(ctx, x, y, w, h, 4, 2.5, OUTLINE);
    return;
  }
  if (mapId === "viridian_gym") {
    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(x, y, w, h * 0.52);
    ctx.fillStyle = "#22A857";
    ctx.fillRect(x, y + h * 0.52, w, h * 0.48);
    ctx.fillStyle = "#166534";
    ctx.fillRect(x + 12, y + 18, 28, 24);
    ctx.fillRect(x + w - 42, y + 22, 32, 22);
    ctx.fillStyle = "#D6C096";
    ctx.fillRect(x, y + h * 0.64, w, 16);
  } else if (mapId === "cinnabar_volcano") {
    ctx.fillStyle = "#7C1D1A";
    ctx.fillRect(x, y, w, h * 0.5);
    ctx.fillStyle = "#EA580C";
    ctx.fillRect(x, y + h * 0.48, w, 16);
    ctx.fillStyle = "#291D20";
    ctx.fillRect(x, y + h * 0.62, w, h * 0.38);
    ctx.fillStyle = "#3B131A";
    ctx.fillRect(x + 56, y + 14, 58, 32);
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(x + 76, y + 12, 18, 12);
    ctx.fillRect(x + 28, y + h * 0.53, 38, 4);
    ctx.fillRect(x + 124, y + h * 0.53, 44, 4);
  } else if (mapId === "seafoam_island") {
    ctx.fillStyle = "#0369A1";
    ctx.fillRect(x, y, w, h * 0.52);
    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(x, y + h * 0.52, w, 12);
    ctx.fillStyle = "#93C5FD";
    ctx.fillRect(x, y + h * 0.64, w, h * 0.36);
    ctx.fillStyle = "#F0F9FF";
    ctx.fillRect(x + 24, y + 16, 48, 30);
    ctx.fillRect(x + 118, y + 10, 62, 36);
    ctx.fillStyle = "#6EE7B7";
    ctx.fillRect(x + 14, y + 6, 68, 5);
  } else if (mapId === "power_plant") {
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(x, y, w, h * 0.6);
    ctx.fillStyle = "#334155";
    ctx.fillRect(x, y + h * 0.6, w, h * 0.4);
    ctx.fillStyle = "#F59E0B";
    ctx.fillRect(x + 22, y + 12, 16, 40);
    ctx.fillRect(x + w - 40, y + 12, 16, 40);
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(x + w / 2 - 14, y + 16, 28, 12);
    ctx.fillStyle = "#38BDF8";
    for (let hx = x; hx < x + w; hx += 18) {
      ctx.fillRect(hx, y + h * 0.6, 10, 4);
    }
  } else if (mapId === "sky_pillar") {
    ctx.fillStyle = "#134E5E";
    ctx.fillRect(x, y, w, h * 0.56);
    ctx.fillStyle = "#2DD4BF";
    ctx.fillRect(x, y + h * 0.56, w, h * 0.44);
    ctx.fillStyle = "#0F766E";
    ctx.fillRect(x + 20, y + 10, 18, 44);
    ctx.fillRect(x + w - 40, y + 10, 18, 44);
    ctx.fillStyle = "#FEF08A";
    ctx.fillRect(x + 20, y + 20, 18, 4);
    ctx.fillRect(x + w - 40, y + 20, 18, 4);
    ctx.fillStyle = "#ECFEFF";
    ctx.fillRect(x + w / 2 - 22, y + 18, 44, 10);
  } else {
    ctx.fillStyle = "#1F1436";
    ctx.fillRect(x, y, w, h * 0.62);
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(x, y + h * 0.62, w, h * 0.38);
    ctx.fillStyle = "#A855F7";
    ctx.fillRect(x + 30, y + 14, 22, 32);
    ctx.fillRect(x + w - 52, y + 14, 22, 32);
    ctx.fillStyle = "#DC2626";
    ctx.fillRect(x + w / 2 - 12, y + 16, 24, 24);
    ctx.fillStyle = "#FACC15";
    for (let hx = x; hx < x + w; hx += 20) {
      ctx.fillRect(hx, y + h * 0.6, 10, 4);
    }
  }
  ctx.restore();
  strokeRoundRect(ctx, x, y, w, h, 8, 2.5, OUTLINE);
}

export function drawStageSelectModal(
  ctx: Ctx,
  vm: StageSelectViewModel,
): StageSelectHitBoxes {
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal: UiRect = { x: 96, y: 46, w: 1088, h: 628 };
  const closeButton: UiRect = { x: modal.x + modal.w - 54, y: modal.y + 18, w: 36, h: 34 };
  const confirmButton: UiRect = { x: modal.x + modal.w / 2 - 228, y: modal.y + modal.h - 56, w: 204, h: 42 };
  const startNowButton: UiRect = { x: modal.x + modal.w / 2 + 12, y: modal.y + modal.h - 56, w: 236, h: 42 };
  const mapCards: Array<{ mapId: StageMapId; rect: UiRect; unlocked: boolean }> = [];
  const difficultyCards: Array<{ difficultyId: DifficultyId; rect: UiRect; unlocked: boolean }> = [];

  ctx.save();
  try {
    ctx.fillStyle = "rgba(18, 12, 22, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    pixelPanel(ctx, modal.x, modal.y, modal.w, modal.h, {
      fill: COLORS.parchment,
      outline: OUTLINE,
      outlineWidth: 4,
      shadow: 6,
    });

    // 标题缎带
    const ribbon: UiRect = { x: modal.x + (modal.w - 420) / 2, y: modal.y - 24, w: 420, h: 52 };
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: COLORS.crimson,
      light: COLORS.crimsonLight,
      dark: COLORS.crimsonDark,
      outlineWidth: 4,
      shadow: 4,
    });
    outlinedText(
      ctx,
      "选择出征地图与难度",
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 22),
      COLORS.white,
      OUTLINE,
      3.5,
    );

    // 左上角通关进度
    const progPill: UiRect = { x: modal.x + 24, y: modal.y + 19, w: 146, h: 32 };
    pixelPanel(ctx, progPill.x, progPill.y, progPill.w, progPill.h, {
      fill: "#FFF3C4",
      outline: OUTLINE,
      outlineWidth: 3,
      shadow: 2,
    });
    ctx.save();
    ctx.font = font(900, 12.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(`通关进度 ${vm.clearedCount}/${vm.totalCount}`, progPill.x + progPill.w / 2, progPill.y + progPill.h / 2 + 1);
    ctx.restore();

    // 右上角关闭按钮
    pixelPanel(ctx, closeButton.x, closeButton.y, closeButton.w, closeButton.h, {
      fill: vm.hoveredAction === "close" ? "#F87171" : "#EF4444",
      outline: OUTLINE,
      light: "#FCA5A5",
      dark: "#991B1B",
      outlineWidth: 3,
      shadow: 2,
    });
    outlinedText(ctx, "×", closeButton.x + closeButton.w / 2, closeButton.y + closeButton.h / 2, font(900, 20), COLORS.white, "#7F1D1D", 2);

    // 小标题 1：选择地图
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText("1. 选择地图（通关前一张任意难度解锁下一张）", modal.x + 30, modal.y + 72);
    ctx.restore();

    // 6 张地图卡片（3×2 紧凑横排网格）
    const cols = 3;
    const mW = 332;
    const mH = 142;
    const mColGap = 14;
    const mRowGap = 10;
    const mTotalW = cols * mW + (cols - 1) * mColGap;
    const mStartX = modal.x + (modal.w - mTotalW) / 2;
    const mStartY = modal.y + 88;

    vm.maps.forEach((map, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rect: UiRect = {
        x: mStartX + col * (mW + mColGap),
        y: mStartY + row * (mH + mRowGap),
        w: mW,
        h: mH,
      };
      mapCards.push({ mapId: map.id, rect, unlocked: map.unlocked });
      const selected = vm.selectedMapId === map.id;
      const hovered = vm.hoveredMapId === map.id;
      const lift = selected ? -3 : hovered && map.unlocked ? -2 : 0;
      const y = rect.y + lift;

      if (selected) {
        strokeRoundRect(ctx, rect.x - 3, y - 3, rect.w + 6, rect.h + 6, 12, 3.5, COLORS.gold);
      } else if (hovered && map.unlocked) {
        strokeRoundRect(ctx, rect.x - 2, y - 2, rect.w + 4, rect.h + 4, 12, 2.5, "rgba(245,184,46,0.75)");
      }
      pixelPanel(ctx, rect.x, y, rect.w, rect.h, {
        fill: !map.unlocked ? "#E5DEC9" : selected ? "#FFFDF5" : COLORS.cardSoft,
        outline: selected ? map.accentColor : OUTLINE,
        outlineWidth: 3,
        shadow: 3,
      });

      drawMiniBiomePreview(ctx, map.id, { x: rect.x + 10, y: y + 10, w: 108, h: 76 }, vm.assets);

      // 环境标签
      fillRoundRect(ctx, rect.x + 14, y + 14, 62, 18, 9, map.accentColor, 2, OUTLINE);
      ctx.save();
      ctx.font = font(900, 9.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFDF5";
      ctx.fillText(map.envTag, rect.x + 45, y + 23.5);

      // 名称（右侧）
      const tx = rect.x + 128;
      const tw = rect.w - 138;
      ctx.font = font(900, 15.5);
      ctx.textAlign = "left";
      ctx.fillStyle = map.unlocked ? COLORS.ink : "#6B5A44";
      ctx.fillText(fitText(ctx, map.name, tw), tx, y + 22);

      // 星尘倍率
      ctx.font = font(800, 11.5);
      ctx.fillStyle = "#B45309";
      ctx.fillText(`星尘 ×${map.stardustMult}`, tx, y + 42);

      // 说明（最多 3 行）
      ctx.font = font(600, 10.5);
      ctx.fillStyle = map.unlocked ? "#5B4636" : "#786958";
      const lines = wrapText(ctx, map.envDescription, tw).slice(0, 3);
      lines.forEach((line, li) => {
        ctx.fillText(fitText(ctx, line, tw), tx, y + 62 + li * 15);
      });

      // 三难度通关星标（底栏居中横排）
      const badgeOrder: Array<[DifficultyId, string, string]> = [
        ["easy", "简", "#22C55E"],
        ["normal", "普", "#3B82F6"],
        ["hard", "困", "#EF4444"],
      ];
      badgeOrder.forEach(([dId, lbl, col], bi) => {
        const bx = rect.x + 12 + bi * 106;
        const by = y + rect.h - 36;
        const done = map.clearedDiffs[dId];
        pixelPanel(ctx, bx, by, 96, 26, {
          fill: done ? col : "#E2CFA8",
          outline: done ? OUTLINE : "#9C8464",
          outlineWidth: 2,
          shadow: 0,
        });
        ctx.font = font(900, 11);
        ctx.textAlign = "center";
        ctx.fillStyle = done ? "#FFFDF5" : "#6B5A44";
        ctx.fillText(done ? `${lbl} ✓` : lbl, bx + 48, by + 13.5);
      });
      ctx.restore();

      if (!map.unlocked) {
        ctx.fillStyle = "rgba(24, 24, 27, 0.56)";
        ctx.fillRect(rect.x + 3, y + 3, rect.w - 6, rect.h - 6);
        drawLockGlyph(ctx, rect.x + rect.w / 2, y + rect.h / 2 - 14, 22, true, "#D1D5DB", "#4B5563");
        outlinedText(
          ctx,
          map.requiresMapName ? `通关「${map.requiresMapName}」解锁` : "未解锁",
          rect.x + rect.w / 2,
          y + rect.h / 2 + 18,
          font(900, 12),
          "#FEF08A",
          OUTLINE,
          2.5,
        );
      }
    });

    // 小标题 2：选择难度
    const activeMap = vm.maps.find((m) => m.id === vm.selectedMapId) ?? vm.maps[0];
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(`2. 选择「${activeMap?.name ?? ""}」难度（通关普通解锁困难）`, modal.x + 30, modal.y + 402);
    ctx.restore();

    // 3 张难度卡片
    const dW = 330;
    const dH = 128;
    const dGap = 16;
    const dTotalW = vm.difficulties.length * dW + Math.max(0, vm.difficulties.length - 1) * dGap;
    const dStartX = modal.x + (modal.w - dTotalW) / 2;
    const dY = modal.y + 422;

    vm.difficulties.forEach((diff, idx) => {
      const rect: UiRect = { x: dStartX + idx * (dW + dGap), y: dY, w: dW, h: dH };
      difficultyCards.push({ difficultyId: diff.id, rect, unlocked: diff.unlocked });
      const selected = vm.selectedDifficulty === diff.id;
      const hovered = vm.hoveredDifficultyId === diff.id;

      if (selected) {
        strokeRoundRect(ctx, rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8, 14, 4, COLORS.gold);
      } else if (hovered && diff.unlocked) {
        strokeRoundRect(ctx, rect.x - 3, rect.y - 3, rect.w + 6, rect.h + 6, 14, 3, "rgba(245,184,46,0.75)");
      }
      pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
        fill: !diff.unlocked ? "#E5DEC9" : selected ? "#FFFDF5" : COLORS.cardSoft,
        outline: selected ? diff.accentColor : OUTLINE,
        outlineWidth: 3.5,
        shadow: 3,
      });

      // 顶部色带
      fillRoundRect(ctx, rect.x + 14, rect.y + 12, 74, 26, 10, diff.accentColor, 2.5, OUTLINE);
      ctx.save();
      ctx.font = font(900, 14);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFDF5";
      ctx.fillText(diff.name, rect.x + 51, rect.y + 26);

      if (diff.waveCount !== undefined) {
        fillRoundRect(ctx, rect.x + 96, rect.y + 13, 62, 24, 8, "#FEF3C7", 2, OUTLINE);
        ctx.font = font(900, 11.5);
        ctx.textAlign = "center";
        ctx.fillStyle = "#92400E";
        ctx.fillText(`${diff.waveCount} 波`, rect.x + 127, rect.y + 26);
      }

      if (diff.cleared) {
        ctx.font = font(900, 12);
        ctx.textAlign = "right";
        ctx.fillStyle = COLORS.greenDark;
        ctx.fillText("已通关 ✓", rect.x + rect.w - 14, rect.y + 26);
      }

      ctx.font = font(800, 12.5);
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(
        `敌方血量 ×${diff.enemyHpMult} · 敌方攻击 ×${diff.enemyAtkMult}`,
        rect.x + 14,
        rect.y + 56,
      );
      ctx.font = font(700, 12);
      ctx.fillStyle = COLORS.inkSoft;
      ctx.fillText(`规则：${diff.note}`, rect.x + 14, rect.y + 78);
      ctx.font = font(800, 12);
      ctx.fillStyle = "#B45309";
      const totalMult = activeMap ? (activeMap.stardustMult * diff.stardustMult).toFixed(2) : diff.stardustMult.toFixed(2);
      ctx.fillText(`总星尘 ×${totalMult} · 首通 +${diff.firstClearBonus} 星尘`, rect.x + 14, rect.y + 102);
      ctx.restore();

      if (!diff.unlocked) {
        ctx.fillStyle = "rgba(24, 24, 27, 0.52)";
        ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, rect.h - 8);
        outlinedText(
          ctx,
          diff.lockReason ?? "通关普通难度解锁",
          rect.x + rect.w / 2,
          rect.y + rect.h / 2 + 2,
          font(900, 13.5),
          "#FEF08A",
          OUTLINE,
          2.8,
        );
      }
    });

    // 底部操作按钮
    pixelPanel(ctx, confirmButton.x, confirmButton.y, confirmButton.w, confirmButton.h, {
      fill: vm.hoveredAction === "confirm" ? "#60A5FA" : COLORS.blue,
      outline: OUTLINE,
      light: "#BFDBFE",
      dark: COLORS.blueDark,
      outlineWidth: 3.5,
      shadow: 3,
    });
    outlinedText(ctx, "确认选择", confirmButton.x + confirmButton.w / 2, confirmButton.y + confirmButton.h / 2 + 1, font(900, 15.5), COLORS.white, OUTLINE, 2.5);

    pixelPanel(ctx, startNowButton.x, startNowButton.y, startNowButton.w, startNowButton.h, {
      fill: vm.hoveredAction === "start" ? COLORS.goldLight : COLORS.gold,
      outline: OUTLINE,
      light: "#FFFDF5",
      dark: COLORS.goldDeep,
      outlineWidth: 3.5,
      shadow: 3,
    });
    outlinedText(ctx, "立即开始冒险", startNowButton.x + startNowButton.w / 2, startNowButton.y + startNowButton.h / 2 + 1, font(900, 16), COLORS.ink, "", 0);
  } finally {
    ctx.restore();
  }

  return {
    backdrop,
    modal,
    closeButton,
    mapCards,
    difficultyCards,
    confirmButton,
    startNowButton,
  };
}

// ---------------------------------------------------------------------------
// 5. 本局属性池配置弹窗（仅当 unlockedElements.length > 5 时启用）
// ---------------------------------------------------------------------------

export interface ElementPoolModalViewModel {
  unlockedElements: readonly ElementType[];
  selectedElements: readonly ElementType[];
  starterElement: ElementType;
  hoveredElement?: ElementType | null;
  hoveredAction?: "close" | "confirm" | null;
  timeSec?: number;
}

export interface ElementPoolModalHitBoxes {
  backdrop: UiRect;
  modal: UiRect;
  closeButton: UiRect;
  confirmButton: UiRect;
  elementCards: Array<{ element: ElementType; rect: UiRect; locked: boolean }>;
}

export function drawElementPoolModal(
  ctx: Ctx,
  vm: ElementPoolModalViewModel
): ElementPoolModalHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal: UiRect = { x: 180, y: 112, w: 920, h: 496 };
  const closeButton: UiRect = { x: modal.x + modal.w - 50, y: modal.y - 12, w: 38, h: 38 };
  const confirmButton: UiRect = { x: modal.x + modal.w / 2 - 120, y: modal.y + modal.h - 68, w: 240, h: 48 };
  const elementCards: Array<{ element: ElementType; rect: UiRect; locked: boolean }> = [];

  const unlockedSet = new Set(vm.unlockedElements);
  const effectiveSelected = new Set<ElementType>([vm.starterElement]);
  for (const el of vm.selectedElements) {
    if (effectiveSelected.size >= 3) break;
    if (unlockedSet.has(el)) effectiveSelected.add(el);
  }

  ctx.save();
  try {
    drawModalBackdrop(ctx, timeSec);
    drawModalShell(ctx, modal, "rgba(6, 182, 212, 0.14)");
    drawModalRibbon(
      ctx,
      modal.x + modal.w / 2,
      modal.y - 22,
      420,
      "本局属性池（自选3 + 随机2）",
      "#0891B2",
      COLORS.white,
      OUTLINE,
      4
    );
    drawCloseButton(ctx, closeButton, vm.hoveredAction === "close");

    ctx.save();
    ctx.font = font(800, 13.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(
      `已解锁 ${vm.unlockedElements.length} 个属性 · 自选 ${effectiveSelected.size}/3 个（含初始御三家锁定）· 开局其余属性随机补齐 2 个`,
      modal.x + modal.w / 2,
      modal.y + 52
    );
    ctx.font = font(700, 12);
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(
      "每局老虎机始终保持 5 个激活属性，出现几率严格维持 19.7% × 5 + 幸运蛋 1.5% = 100%",
      modal.x + modal.w / 2,
      modal.y + 76
    );
    ctx.restore();

    const cols = 4;
    const cardW = 200;
    const cardH = 82;
    const gapX = 16;
    const gapY = 14;
    const gridW = cols * cardW + (cols - 1) * gapX;
    const startX = modal.x + (modal.w - gridW) / 2;
    const startY = modal.y + 102;

    vm.unlockedElements.forEach((el, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const rect: UiRect = {
        x: startX + c * (cardW + gapX),
        y: startY + r * (cardH + gapY),
        w: cardW,
        h: cardH,
      };
      const isStarter = el === vm.starterElement;
      const isSelected = effectiveSelected.has(el);
      const isHovered = vm.hoveredElement === el;
      elementCards.push({ element: el, rect, locked: isStarter });

      pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
        fill: isSelected ? ELEMENT_PASTEL[el] : isHovered ? "#F8FAFC" : "#EDE9E0",
        outline: isSelected ? ELEMENT_COLORS[el] : isHovered ? COLORS.gold : OUTLINE,
        light: "#FFFFFF",
        dark: isSelected ? ELEMENT_COLORS[el] : PIXEL_DARK,
        outlineWidth: isSelected ? 4 : 3,
        shadow: isSelected ? 2 : 3,
      });

      fillCircle(ctx, rect.x + 36, rect.y + rect.h / 2, 20, ELEMENT_COLORS[el], 3, OUTLINE);
      outlinedText(
        ctx,
        ELEMENT_LABELS[el].slice(0, 1),
        rect.x + 36,
        rect.y + rect.h / 2 + 1,
        font(900, 18),
        COLORS.white,
        OUTLINE,
        3
      );

      ctx.save();
      ctx.font = font(900, 18);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(ELEMENT_LABELS[el], rect.x + 68, rect.y + 30);

      const badgeText = isStarter ? "初始锁定" : isSelected ? "已自选" : "未选中";
      const badgeColor = isStarter ? COLORS.crimson : isSelected ? "#0891B2" : COLORS.inkMuted;
      fillRoundRect(ctx, rect.x + 68, rect.y + 46, 78, 22, 6, badgeColor, 2, OUTLINE);
      ctx.font = font(800, 11);
      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.white;
      ctx.fillText(badgeText, rect.x + 107, rect.y + 58);
      ctx.restore();
    });

    pixelPanel(ctx, confirmButton.x, confirmButton.y, confirmButton.w, confirmButton.h, {
      fill: vm.hoveredAction === "confirm" ? COLORS.goldLight : COLORS.gold,
      outline: OUTLINE,
      light: "#FFFDF5",
      dark: COLORS.goldDeep,
      outlineWidth: 3.5,
      shadow: 3,
    });
    outlinedText(
      ctx,
      "确定保存",
      confirmButton.x + confirmButton.w / 2,
      confirmButton.y + confirmButton.h / 2 + 1,
      font(900, 16),
      COLORS.ink,
      "",
      0
    );
  } finally {
    ctx.restore();
  }

  return {
    backdrop,
    modal,
    closeButton,
    confirmButton,
    elementCards,
  };
}
