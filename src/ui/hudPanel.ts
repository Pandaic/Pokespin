/**
 * SpinLegion（宝可梦 × Slotbound）HUD / 阵容 / 吞噬 / Lv.30 携带道具 UI（C05b → P11a 像素风）。
 *
 * 设计语言：GBA / DS 复古像素风 —— 全局 Zpix 像素字体、4px 深墨黑硬描边（#18181B）、
 * 像素阶梯切角、内嵌亮暗倒角（bevel）与硬偏移像素阴影；绘制像素图前强制
 * `ctx.imageSmoothingEnabled = false`。所有坐标均处于 1280×720 逻辑坐标系；
 * 每个绘制函数都会返回其可点击控件的精确命中矩形（HudRect），供输入层直接做命中选择。
 *
 * 本文件只负责「画」与「命中矩形」，不推进任何游戏状态、不读写全局状态。
 */

import type {
  ElementType,
  FactionId,
  GamePhase,
  HeldItemDef,
  HeldItemId,
  ImprintSkillDef,
  ImprintTrigger,
  RarityId,
  UnitInstance,
  UnitRole,
} from "../core/types";
import {
  ASCENSION_TRIGGER_LABELS,
  AWAKENING_ABSORB_LV,
  ELEMENT_COLORS,
  FACTIONS,
  getAscensionSkillDef,
  getCanonicalSecondaryType,
  getPromotionBranch,
  getSpeciesPromotionBranches,
  hasStab,
  HELD_ITEMS,
  IMPRINT_SKILLS,
  MAX_IMPRINT_LEVEL,
  OVERFLOW_ABSORB_BONUS,
  POKEMON_SPECIES,
  POKEMON_TYPE_COLORS,
  POKEMON_TYPE_LABELS,
  RARITY_ABSORB_GAIN,
  RARITY_COLORS,
  RARITY_LABELS,
  resolveLegendaryFactions,
  SAME_ELEMENT_ABSORB_BONUS,
  WAVES,
} from "../data";
import {
  getAwakeningLvForRarity,
  getCurrentEvolutionForm,
  getLimitBreakLvForRarity,
  getUnitMaxMana,
  hasActiveSkill,
  isIncubatingEgg,
  RARITY_XP_COST_MULT,
} from "../engine";
import type { AbsorptionResult, ActiveFactionSummary } from "../engine";
import type { LoadedAssetStore } from "../render/assetLoader";
import { drawHealthBar, drawSprite } from "../render/placeholderRenderer";

type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------
// 公共类型与固定布局常量
// ---------------------------------------------------------------------------

export interface HudRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 顶部 HUD 状态条（波次 / 道馆生命 / 宝可币 / 阶段 / 暂停） */
export const HUD_TOP_RECT: HudRect = { x: 14, y: 8, w: 1252, h: 64 };
/** 底部宝可梦阵容图鉴托盘 */
export const ROSTER_BAR_RECT: HudRect = { x: 14, y: 602, w: 1252, h: 110 };
/** 左侧宝可梦详情 + 吞噬融合抽屉面板（右侧 356 宽留给老虎机面板） */
export const UNIT_DETAIL_PANEL_RECT: HudRect = { x: 14, y: 94, w: 352, h: 500 };
/** Lv.30 携带道具三选一觉醒弹窗 */
export const HELD_ITEM_MODAL_RECT: HudRect = { x: 250, y: 132, w: 780, h: 456 };
/** 每页最多显示的阵容卡片数（超出后由翻页箭头切换） */
export const ROSTER_CARDS_PER_PAGE = 9;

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
/** 蓝条主色（已解锁主动技能） */
const MANA_BLUE = "#38BDF8";

const COLORS = {
  parchment: "#F1F5F9",
  parchmentLight: "#F8FAFC",
  card: "#FFFFFF",
  cardSoft: "#EDF2F7",
  divider: "#CBD5E1",
  ink: "#18181B",
  inkSoft: "#334155",
  inkMuted: "#64748B",
  gold: "#F5B82E",
  goldLight: "#FFE08A",
  goldDark: "#D9931A",
  goldDeep: "#B7791F",
  crimson: "#D8412F",
  blue: "#3E7BEA",
  blueDark: "#2B5FC9",
  indigo: "#4F46E5",
  green: "#22A857",
  greenDark: "#166534",
  sky: "#38BDF8",
  white: "#FFFDF5",
  tray: "#A92B20"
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

const RARITY_PASTEL: Readonly<Record<RarityId, string>> = {
  common: "#F4EFE6",
  uncommon: "#E3F8E8",
  rare: "#E1EDFF",
  epic: "#EFE3FF",
  legendary: "#FFF0C7"
};

const ROLE_LABELS: Readonly<Record<UnitRole, string>> = {
  melee: "近战",
  ranged: "远程",
  aoe: "范围",
  charger: "冲锋"
};

const PHASE_STYLE: Readonly<
  Record<GamePhase, { label: string; bg: string; fg: string }>
> = {
  prep: { label: "整备阶段", bg: "#F7B928", fg: "#2B1E1A" },
  spinning: { label: "转动中", bg: "#3B82F6", fg: "#FFFDF5" },
  battle: { label: "战斗中", bg: "#E0432F", fg: "#FFFDF5" },
  victory: { label: "胜利！", bg: "#22A857", fg: "#FFFDF5" },
  defeat: { label: "失败", bg: "#57534E", fg: "#FFFDF5" }
};

// ---------------------------------------------------------------------------
// 基础绘图工具（自包含，避免跨模块耦合）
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

function strokeCircle(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  width: number,
  color: string
): void {
  pixelRing(ctx, cx, cy, r, width, color);
}

/** 像素描边圆环（外盘 + 内盘镂空为透明） */
function pixelRing(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  width: number,
  color: string
): void {
  const lw = Math.max(1, Math.round(width));
  const outer = Math.max(1, r);
  const inner = Math.max(0, outer - lw);
  const step = outer >= 12 ? 2 : 1;
  const n = Math.ceil(outer / step);
  ctx.fillStyle = color;
  for (let iy = -n; iy < n; iy += 1) {
    const yc = iy * step + step / 2;
    const o2 = outer * outer - yc * yc;
    if (o2 <= 0) continue;
    const halfOut = Math.floor(Math.sqrt(o2) / step) * step;
    if (halfOut <= 0) continue;
    const i2 = inner * inner - yc * yc;
    const halfIn = i2 > 0 ? Math.floor(Math.sqrt(i2) / step) * step : 0;
    const y0 = Math.round(cy + iy * step);
    const x0 = Math.round(cx);
    if (halfIn <= 0) {
      ctx.fillRect(x0 - halfOut, y0, halfOut * 2, step);
    } else {
      ctx.fillRect(x0 - halfOut, y0, halfOut - halfIn, step);
      ctx.fillRect(x0 + halfIn, y0, halfOut - halfIn, step);
    }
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

/** 像素进度 / 蓝条：硬描边 + 2px 步进填充 + 顶部亮带 */
function pixelBar(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fill: string,
  track = "#3F332D"
): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  const bw = Math.round(w);
  const bh = Math.round(h);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
  ctx.fillStyle = track;
  ctx.fillRect(bx, by, bw, bh);
  const clamped = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  const fw = Math.floor((clamped * bw) / 2) * 2;
  if (fw > 0) {
    ctx.fillStyle = fill;
    ctx.fillRect(bx, by, fw, bh);
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.fillRect(bx, by, fw, Math.max(2, Math.floor(bh / 3)));
  }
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

/**
 * 自动换行（适配中文与数字 / 符号混排的说明文字）：
 * - 连续的 ASCII 数字 / 符号（如 "+12%"、"185%"）作为一个不可拆分的整体；
 * - 句读标点不允许出现在行首（必要时允许极小幅溢出，视觉上更自然）。
 */
const HUD_NO_BREAK_TERMS: readonly string[] = [
  "宝可梦",
  "宝可币",
  "生命值",
  "最大化",
  "最大",
  "生命",
  "星尘",
  "核心",
  "吸收",
  "刻印",
  "暴击",
  "攻速",
  "移速",
  "效果",
  "概率",
  "护盾",
  "自动",
  "回复",
  "属性",
  "技能",
];

function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      tokens.push("\n");
      i += 1;
      continue;
    }
    const matchedTerm = HUD_NO_BREAK_TERMS.find((term) => text.startsWith(term, i));
    if (matchedTerm) {
      tokens.push(matchedTerm);
      i += matchedTerm.length;
      continue;
    }
    if (/[A-Za-z0-9+\-.%]/.test(ch)) {
      let run = ch;
      i += 1;
      while (i < text.length && /[A-Za-z0-9+\-.%]/.test(text[i])) {
        run += text[i];
        i += 1;
      }
      tokens.push(run);
      continue;
    }
    tokens.push(ch);
    i += 1;
  }

  const noLineStart = new Set(["，", "。", "、", "；", "：", "！", "？", "）", "》", "”", "%", "·"]);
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
    if (ctx.measureText(candidate).width > maxWidth && !isClosingPunct) {
      lines.push(current.trimEnd());
      current = token === " " ? "" : token;
    } else {
      current = candidate;
    }
  }
  if (current.length > 0 || lines.length === 0) {
    lines.push(current.trimEnd());
  }
  return lines;
}

function rectAt(ox: number, oy: number, x: number, y: number, w: number, h: number): HudRect {
  return { x: ox + x, y: oy + y, w, h };
}

function formatGain(value: number): string {
  const rounded = Number(value.toFixed(2));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function unitHpRatio(unit: UnitInstance): number {
  if (!(unit.maxHp > 0)) {
    return 0;
  }
  return clamp(unit.hp / unit.maxHp, 0, 1);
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

/** 像素爱心位图（8×6），按 size 等比放大为整数像素块 */
const HEART_BITMAP: readonly string[] = [
  "01100110",
  "11111111",
  "11111111",
  "01111110",
  "00111100",
  "00011000"
];

function drawHeartIcon(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  filled: boolean,
  pulse = 0
): void {
  const cell = Math.max(1, Math.round((size / 8) * (1 + pulse * 0.08)));
  const rows = HEART_BITMAP;
  const w = 8 * cell;
  const h = rows.length * cell;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);
  const fill = filled ? "#E5383B" : "#E3D2B4";
  const outline = filled ? OUTLINE : "#8C7458";

  // 先铺一层外扩 1 格的硬描边
  ctx.fillStyle = outline;
  for (let ry = 0; ry < rows.length; ry += 1) {
    for (let rx = 0; rx < 8; rx += 1) {
      if (rows[ry][rx] !== "1") continue;
      ctx.fillRect(x0 + (rx - 1) * cell, y0 + (ry - 1) * cell, cell * 3, cell * 3);
    }
  }
  // 再铺填充色
  ctx.fillStyle = fill;
  for (let ry = 0; ry < rows.length; ry += 1) {
    for (let rx = 0; rx < 8; rx += 1) {
      if (rows[ry][rx] !== "1") continue;
      ctx.fillRect(x0 + rx * cell, y0 + ry * cell, cell, cell);
    }
  }
  if (filled) {
    // 像素高光
    ctx.fillStyle = "rgba(255, 253, 245, 0.9)";
    ctx.fillRect(x0 + cell, y0 + cell, cell, cell);
    ctx.fillRect(x0 + cell, y0 + cell * 2, cell, cell);
  }
}

function drawCoinIcon(ctx: Ctx, cx: number, cy: number, r: number): void {
  fillCircle(ctx, cx, cy, r, COLORS.gold, Math.max(2, r * 0.26));
  strokeCircle(ctx, cx, cy, r * 0.64, Math.max(1, r * 0.15), COLORS.goldDeep);
  starPath(ctx, cx, cy + r * 0.04, r * 0.4, r * 0.17, 5);
  ctx.fillStyle = COLORS.goldDark;
  ctx.fill();
  // 像素高光块
  const hl = Math.max(1, Math.round(r * 0.2));
  ctx.fillStyle = "rgba(255, 253, 245, 0.9)";
  ctx.fillRect(Math.round(cx - r * 0.5), Math.round(cy - r * 0.55), hl, hl);
  ctx.fillRect(Math.round(cx - r * 0.5 + hl), Math.round(cy - r * 0.55), hl, hl);
}

function drawLockIcon(ctx: Ctx, cx: number, cy: number, size: number, color: string): void {
  const u = Math.max(1, Math.round(size / 16));
  const bx = Math.round(cx - 8 * u);
  const by = Math.round(cy - 3 * u);
  // 锁环（像素方拱）
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(cx - 5 * u), Math.round(cy - 9 * u), 2 * u, 6 * u);
  ctx.fillRect(Math.round(cx + 3 * u), Math.round(cy - 9 * u), 2 * u, 6 * u);
  ctx.fillRect(Math.round(cx - 5 * u), Math.round(cy - 11 * u), 10 * u, 2 * u);
  // 锁体（硬描边 + 填充）
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(bx - u, by - u, 16 * u + 2 * u, 12 * u + 2 * u);
  ctx.fillStyle = color;
  ctx.fillRect(bx, by, 16 * u, 12 * u);
  // 锁孔
  ctx.fillStyle = COLORS.white;
  ctx.fillRect(Math.round(cx - u), Math.round(cy + 2 * u), 2 * u, 3 * u);
}

// ---------------------------------------------------------------------------
// 1. 顶部 HUD 状态条
// ---------------------------------------------------------------------------

export interface HudTopOptions {
  /** 当前波次（1 起） */
  waveNumber: number;
  /** 总波数，默认 WAVES.length（10） */
  totalWaves?: number;
  /** 是否处于终局无尽爬塔模式 */
  endlessMode?: boolean;
  /** 可选：地图与难度短标题（传入后标题区改为清晰双行排版，避免截断） */
  stageLabel?: string;
  waveTitle: string;
  isBossWave?: boolean;
  gold: number;
  baseHp: number;
  maxBaseHp: number;
  phase: GamePhase;
  paused?: boolean;
  /** 音效是否处于静音状态（仅影响右上角音效静音按钮图标） */
  muted?: boolean;
  /** 背景音乐是否处于静音状态（仅影响右上角 BGM 按钮图标） */
  bgmMuted?: boolean;
  /** 本波已转次数（显示在波次标题下方） */
  spinsThisWave?: number;
  /** 呼吸 / 低血量心跳用累计时间（秒） */
  timeSec?: number;
}

/** 顶部 HUD 状态条的全部命中矩形（`drawTopHud` 的返回值） */
export interface TopHudHitBoxes {
  bar: HudRect;
  /** 暂停 / 继续按钮（始终可点击） */
  pauseButton: HudRect;
  /** 背景音乐开关按钮 */
  bgmButton: HudRect;
  /** 静音 / 取消静音按钮 */
  muteButton: HudRect;
  /** 重开一局按钮 */
  restartButton: HudRect;
  phaseChip: HudRect;
  goldChip: HudRect;
}

export type HudTopHitRects = TopHudHitBoxes;

/**
 * 绘制顶部 HUD 状态条：波次缎带、波次标题、道馆生命红心、宝可币、
 * 关卡进度圆点、阶段胶囊，以及右上角「暂停 / 静音 / 重开」按钮。
 * 返回精确命中矩形。
 */
export function drawHudTopBar(ctx: Ctx, options: HudTopOptions): HudTopHitRects {
  const bar = { ...HUD_TOP_RECT };
  const timeSec = options.timeSec ?? 0;
  const totalWaves = Math.max(1, options.totalWaves ?? WAVES.length);
  const x = bar.x;
  const y = bar.y;
  const w = bar.w;
  const h = bar.h;

  ctx.save();
  try {
    // 像素底板（硬偏移阴影 + 4px 硬描边 + 内嵌倒角）
    pixelPanel(ctx, x, y, w, h, {
      fill: COLORS.parchment,
      outlineWidth: 4,
      shadow: 5
    });
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 16);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 253, 240, 0.72)";
    ctx.fillRect(x, y, w, 28);
    ctx.fillStyle = "rgba(217, 147, 26, 0.14)";
    ctx.fillRect(x, y + h - 14, w, 14);
    // 纸面像素小点装饰
    ctx.fillStyle = "rgba(217, 147, 26, 0.35)";
    for (const [dx, dy] of [
      [330, 12],
      [618, 48],
      [838, 12]
    ] as const) {
      ctx.fillRect(x + dx, y + dy, 4, 4);
    }
    ctx.restore();

    // ---- 波次缎带（加宽避免双位数「第 20/20 波」截断，BOSS 徽章居中置于顶边不压关卡名） ----
    const ribbon = { x: x + 10, y: y + 10, w: 126, h: 44 };
    const isEndless = options.endlessMode === true;
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: isEndless ? "#6D28D9" : COLORS.crimson,
      light: isEndless ? "#A78BFA" : "#F25C45",
      dark: isEndless ? "#4C1D95" : "#8C1E16",
      outlineWidth: 4,
      shadow: 3
    });
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(ribbon.x + 6, ribbon.y + ribbon.h / 2 - 2, 4, 4);
    ctx.fillRect(ribbon.x + ribbon.w - 10, ribbon.y + ribbon.h / 2 - 2, 4, 4);
    ctx.save();
    ctx.font = font(900, 14);
    const waveText = fitText(
      ctx,
      isEndless ? `无尽 ${options.waveNumber}` : `第 ${options.waveNumber}/${totalWaves} 波`,
      ribbon.w - 18,
    );
    ctx.restore();
    outlinedText(
      ctx,
      waveText,
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 14),
      COLORS.white,
      OUTLINE,
      3.2
    );

    if (options.isBossWave) {
      const badge = {
        x: ribbon.x + Math.round((ribbon.w - 46) / 2),
        y: ribbon.y - 10,
        w: 46,
        h: 18,
      };
      fillRoundRect(ctx, badge.x, badge.y, badge.w, badge.h, 6, "#7F1D1D", 2.5);
      ctx.save();
      ctx.font = font(900, 10.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.goldLight;
      ctx.fillText("BOSS", badge.x + badge.w / 2, badge.y + badge.h / 2 + 0.5);
      ctx.restore();
      drawSparkle(ctx, badge.x + 4, badge.y + 3, 4, COLORS.goldLight, 0.95);
    }

    // ---- 波次标题（传入 stageLabel 时使用双行排版避免长地图名被截断） ----
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if (options.stageLabel) {
      ctx.font = font(900, 14);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, options.stageLabel, 236), x + 146, y + 21);
      ctx.font = font(700, 12);
      ctx.fillStyle = COLORS.inkSoft;
      const line2 =
        options.spinsThisWave !== undefined
          ? `${options.waveTitle} · 已转 ${options.spinsThisWave} 次`
          : options.waveTitle;
      ctx.fillText(fitText(ctx, line2, 236), x + 146, y + 45);
    } else {
      ctx.font = font(900, 19);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, options.waveTitle, 236), x + 146, y + 27);
      if (options.spinsThisWave !== undefined) {
        ctx.font = font(700, 11.5);
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText(`本波已转 ${options.spinsThisWave} 次`, x + 147, y + 47);
      }
    }
    ctx.restore();

    // ---- 道馆生命红心 ----
    const hpX = x + 392;
    const maxHp = Math.max(1, Math.floor(options.maxBaseHp));
    const hp = clamp(Math.floor(options.baseHp), 0, maxHp);
    const lowHp = hp <= 3;
    ctx.save();
    ctx.font = font(800, 12);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = lowHp ? "#B91C1C" : "#7A4A2A";
    ctx.fillText(`道馆生命 ${hp} / ${maxHp}`, hpX, y + 21);
    ctx.restore();
    const heartSpan = 232;
    const heartStep = maxHp > 1 ? Math.min(23.5, (heartSpan - 22) / (maxHp - 1)) : 0;
    const heartSize = Math.min(22, maxHp > 1 ? heartStep * 0.96 : 22);
    const pulse = lowHp && hp > 0 ? 0.5 + 0.5 * Math.sin(timeSec * 8) : 0;
    for (let i = 0; i < maxHp; i += 1) {
      const cx = hpX + 11 + i * heartStep;
      const cy = y + 43;
      drawHeartIcon(ctx, cx, cy, heartSize, i < hp, i < hp && lowHp ? pulse : 0);
    }

    // ---- 宝可币 ----
    const goldChip: HudRect = { x: x + 636, y: y + 12, w: 136, h: 40 };
    fillRoundRect(ctx, goldChip.x + 1, goldChip.y + 3, goldChip.w, goldChip.h, 20, "rgba(27, 18, 24, 0.16)");
    fillRoundRect(ctx, goldChip.x, goldChip.y, goldChip.w, goldChip.h, 20, COLORS.parchmentLight, 3.4);
    drawCoinIcon(ctx, goldChip.x + 25, goldChip.y + 20, 14);
    ctx.save();
    ctx.font = font(900, 22);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(fitText(ctx, String(Math.max(0, Math.floor(options.gold))), 80), goldChip.x + 48, goldChip.y + 21);
    ctx.restore();

    // ---- 关卡进度（≤12 波圆点；>12 波紧凑像素进度条 + 每 5 波里程碑刻度） ----
    const progressX = x + 786;
    ctx.save();
    ctx.font = font(800, 11.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#7A4A2A";
    ctx.fillText(
      isEndless
        ? `无尽 +${Math.max(1, options.waveNumber - (totalWaves > 30 ? 30 : totalWaves > 20 ? 20 : 10))}`
        : totalWaves > 12
          ? `进度 ${options.waveNumber}/${totalWaves}`
          : "关卡进度",
      progressX,
      y + 21,
    );
    ctx.restore();
    if (totalWaves > 12) {
      const barW = 148;
      const barH = 12;
      const barY = y + 37;
      const ratio = clamp(options.waveNumber / Math.max(1, totalWaves), 0, 1);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(progressX, barY, barW, barH);
      ctx.fillStyle = "#F1E2BF";
      ctx.fillRect(progressX + 2, barY + 2, barW - 4, barH - 4);
      const fillW = Math.round((barW - 4) * ratio);
      if (fillW > 0) {
        ctx.fillStyle = COLORS.gold;
        ctx.fillRect(progressX + 2, barY + 2, fillW, barH - 4);
        ctx.fillStyle = "#FEF08A";
        ctx.fillRect(progressX + 2, barY + 2, fillW, 2);
      }
      for (let m = 5; m < totalWaves; m += 5) {
        const mx = Math.round(progressX + 2 + ((barW - 4) * m) / totalWaves);
        ctx.fillStyle = m % 10 === 0 ? COLORS.crimson : OUTLINE;
        ctx.fillRect(mx, barY - 2, 2, barH + 4);
      }
    } else {
      const dotCount = Math.min(12, totalWaves);
      const dotStep = dotCount > 10 ? 12 : 14;
      for (let i = 0; i < dotCount; i += 1) {
        const cx = progressX + 5 + i * dotStep;
        const cy = y + 43;
        if (i < options.waveNumber - 1) {
          fillCircle(ctx, cx, cy, 4.6, COLORS.gold, 2.2);
        } else if (i === options.waveNumber - 1) {
          fillCircle(ctx, cx, cy, 6.2, COLORS.crimson, 2.4);
          fillCircle(ctx, cx, cy, 2.1, COLORS.white, 0);
        } else {
          fillCircle(ctx, cx, cy, 4.6, "#F1E2BF", 2.2, "#B79D75");
        }
      }
    }

    // ---- 阶段胶囊 ----
    const paused = options.paused === true && options.phase === "battle";
    const style = paused
      ? { label: "已暂停", bg: "#64748B", fg: COLORS.white }
      : PHASE_STYLE[options.phase];
    const phaseChip: HudRect = { x: x + 948, y: y + 15, w: 110, h: 34 };
    fillRoundRect(ctx, phaseChip.x, phaseChip.y, phaseChip.w, phaseChip.h, 16, style.bg, 3.2);
    if (options.phase === "battle" && !paused) {
      const dotPulse = 0.55 + 0.45 * Math.sin(timeSec * 6);
      fillCircle(ctx, phaseChip.x + 16, phaseChip.y + 17, 4.2, "rgba(255, 253, 245, " + (0.5 + dotPulse * 0.5).toFixed(2) + ")", 0);
    }
    ctx.save();
    ctx.font = font(900, 13.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const phaseLabel = fitText(ctx, style.label, phaseChip.w - (options.phase === "battle" && !paused ? 26 : 16));
    const phaseTextX = phaseChip.x + phaseChip.w / 2 + (options.phase === "battle" && !paused ? 7 : 0);
    if (style.fg === COLORS.white) {
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgba(43, 30, 26, 0.55)";
      ctx.strokeText(phaseLabel, phaseTextX, phaseChip.y + phaseChip.h / 2 + 0.5);
    }
    ctx.fillStyle = style.fg;
    ctx.fillText(phaseLabel, phaseTextX, phaseChip.y + phaseChip.h / 2 + 0.5);
    ctx.restore();

    // ---- 右上角四个按钮：暂停 / BGM / 音效 / 重开（38×40，间距 6）----
    const pausedNow = options.paused === true;
    const bgmMutedNow = options.bgmMuted === true;
    const mutedNow = options.muted === true;
    const pauseButton: HudRect = { x: x + 1070, y: y + 12, w: 38, h: 40 };
    const bgmButton: HudRect = { x: x + 1114, y: y + 12, w: 38, h: 40 };
    const muteButton: HudRect = { x: x + 1158, y: y + 12, w: 38, h: 40 };
    const restartButton: HudRect = { x: x + 1202, y: y + 12, w: 38, h: 40 };

    /** 通用按钮底板（落影 + 圆角主体 + 高光） */
    const drawButtonPlate = (rect: HudRect, active: boolean): void => {
      fillRoundRect(ctx, rect.x + 1, rect.y + 3, rect.w, rect.h, 12.5, "rgba(27, 18, 24, 0.2)");
      fillRoundRect(
        ctx,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        12.5,
        active ? COLORS.gold : COLORS.parchmentLight,
        3.4
      );
      fillRoundRect(ctx, rect.x + 4, rect.y + 4, rect.w - 8, 8, 4, "rgba(255, 253, 240, 0.55)");
    };

    // 暂停 / 继续
    drawButtonPlate(pauseButton, pausedNow);
    const pcx = pauseButton.x + pauseButton.w / 2;
    const pcy = pauseButton.y + pauseButton.h / 2;
    ctx.save();
    ctx.fillStyle = COLORS.ink;
    ctx.strokeStyle = COLORS.ink;
    if (pausedNow) {
      // 播放三角形
      ctx.beginPath();
      ctx.moveTo(pcx - 6, pcy - 9);
      ctx.lineTo(pcx + 9, pcy);
      ctx.lineTo(pcx - 6, pcy + 9);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 3.4;
      ctx.fill();
      ctx.stroke();
    } else {
      // 暂停双竖条
      fillRoundRect(ctx, pcx - 8.5, pcy - 9, 6, 18, 3, COLORS.ink);
      fillRoundRect(ctx, pcx + 2.5, pcy - 9, 6, 18, 3, COLORS.ink);
    }
    ctx.restore();

    // 背景音乐（双八分音符 + 静音斜杠）
    drawButtonPlate(bgmButton, bgmMutedNow);
    const bcx = bgmButton.x + bgmButton.w / 2;
    const bcy = bgmButton.y + bgmButton.h / 2;
    ctx.save();
    ctx.fillStyle = COLORS.ink;
    ctx.strokeStyle = COLORS.ink;
    // 左/右符头
    ctx.beginPath();
    ctx.ellipse(bcx - 5.5, bcy + 6, 4.2, 3.2, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bcx + 5.5, bcy + 4, 4.2, 3.2, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // 符干 + 横梁
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bcx - 2, bcy + 5.5);
    ctx.lineTo(bcx - 2, bcy - 8.5);
    ctx.lineTo(bcx + 9, bcy - 10.5);
    ctx.lineTo(bcx + 9, bcy + 3.5);
    ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(bcx - 2, bcy - 8.5);
    ctx.lineTo(bcx + 9, bcy - 10.5);
    ctx.stroke();
    if (bgmMutedNow) {
      ctx.beginPath();
      ctx.moveTo(bcx - 10, bcy - 9);
      ctx.lineTo(bcx + 11, bcy + 9);
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = COLORS.crimson;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();

    // 静音 / 取消静音（扬声器 + 声波或斜杠）
    drawButtonPlate(muteButton, mutedNow);
    const mcx = muteButton.x + muteButton.w / 2;
    const mcy = muteButton.y + muteButton.h / 2;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // 扬声器主体
    ctx.beginPath();
    ctx.moveTo(mcx - 11, mcy - 4);
    ctx.lineTo(mcx - 6, mcy - 4);
    ctx.lineTo(mcx, mcy - 9);
    ctx.lineTo(mcx, mcy + 9);
    ctx.lineTo(mcx - 6, mcy + 4);
    ctx.lineTo(mcx - 11, mcy + 4);
    ctx.closePath();
    ctx.fillStyle = COLORS.ink;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = COLORS.ink;
    ctx.stroke();
    if (mutedNow) {
      // 红色斜杠 + 叉
      ctx.beginPath();
      ctx.moveTo(mcx + 3, mcy - 7);
      ctx.lineTo(mcx + 12, mcy + 7);
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = COLORS.crimson;
      ctx.stroke();
    } else {
      // 两道声波弧
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = COLORS.ink;
      ctx.beginPath();
      ctx.arc(mcx + 1, mcy, 5.5, -Math.PI * 0.32, Math.PI * 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mcx + 1, mcy, 9.5, -Math.PI * 0.32, Math.PI * 0.32);
      ctx.stroke();
    }
    ctx.restore();

    // 重开一局（环形箭头）
    drawButtonPlate(restartButton, false);
    const rcx = restartButton.x + restartButton.w / 2;
    const rcy = restartButton.y + restartButton.h / 2;
    ctx.save();
    ctx.lineWidth = 3.6;
    ctx.lineCap = "round";
    ctx.strokeStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(rcx, rcy, 9.5, -Math.PI * 0.62, Math.PI * 1.12);
    ctx.stroke();
    // 箭头头部
    const ax = rcx + Math.cos(-Math.PI * 0.62) * 9.5;
    const ay = rcy + Math.sin(-Math.PI * 0.62) * 9.5;
    ctx.beginPath();
    ctx.moveTo(ax - 6.5, ay - 1.5);
    ctx.lineTo(ax + 5.5, ay - 0.5);
    ctx.lineTo(ax - 0.5, ay + 6.8);
    ctx.closePath();
    ctx.fillStyle = COLORS.ink;
    ctx.fill();
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return {
    bar,
    pauseButton: { x: x + 1070, y: y + 12, w: 38, h: 40 },
    bgmButton: { x: x + 1114, y: y + 12, w: 38, h: 40 },
    muteButton: { x: x + 1158, y: y + 12, w: 38, h: 40 },
    restartButton: { x: x + 1202, y: y + 12, w: 38, h: 40 },
    phaseChip: { x: x + 948, y: y + 15, w: 110, h: 34 },
    goldChip: { x: x + 636, y: y + 12, w: 136, h: 40 }
  };
}

// ---------------------------------------------------------------------------
// 2. 底部阵容图鉴托盘
// ---------------------------------------------------------------------------

export interface RosterBarOptions {
  roster: readonly UnitInstance[];
  /** 当前检视 / 选中的单位 */
  selectedUnitId?: string | null;
  /** 已选为吞噬祭品的单位 */
  feederId?: string | null;
  /** 已选为吞噬目标的单位 */
  targetId?: string | null;
  /** 指定页码（0 起）；省略时自动翻到选中单位所在页 */
  page?: number;
  assets?: LoadedAssetStore | null;
  timeSec?: number;
}

export interface RosterCardHit {
  /** 单位实例 ID（UnitInstance.instanceId） */
  unitId: string;
  rect: HudRect;
  /** 该卡片在完整阵容中的索引 */
  rosterIndex: number;
}

export interface RosterHitRects {
  bar: HudRect;
  cards: RosterCardHit[];
  prevPage: HudRect | null;
  nextPage: HudRect | null;
  page: number;
  pageCount: number;
}

const ROSTER_CARD_W = 122;
const ROSTER_CARD_H = 94;
const ROSTER_CARD_GAP = 7;
const ROSTER_CARD_Y_OFFSET = 8;
const ROSTER_CARDS_START_X = 44;

interface CardHighlightFlags {
  selected: boolean;
  feeder: boolean;
  target: boolean;
}

function drawUnitCard(
  ctx: Ctx,
  unit: UnitInstance,
  rect: HudRect,
  flags: CardHighlightFlags,
  assets: LoadedAssetStore | null,
  timeSec: number
): void {
  const focused = flags.selected || flags.feeder || flags.target;
  const lift = focused ? -4 : 0;
  const x = rect.x;
  const y = rect.y + lift;
  const w = rect.w;
  const h = rect.h;
  const accent = flags.feeder
    ? "#3B82F6"
    : flags.target
      ? "#E0432F"
      : flags.selected
        ? COLORS.gold
        : OUTLINE;

  // 底部硬偏移阴影（留在托盘上，不随卡片抬起）
  ctx.beginPath();
  roundRectPath(ctx, rect.x + 3, rect.y + 5, w, h, 16);
  ctx.fillStyle = "rgba(24, 24, 27, 0.42)";
  ctx.fill();

  if (focused) {
    const glow = flags.feeder
      ? "rgba(59, 130, 246, 0.75)"
      : flags.target
        ? "rgba(255, 224, 138, 0.85)"
        : "rgba(245, 184, 46, 0.8)";
    strokeRoundRect(ctx, x - 3, y - 3, w + 6, h + 6, 18, 3, glow);
  }

  // 卡片主体（像素硬描边 + 按稀有度淡色底 + 内嵌倒角）
  pixelPanel(ctx, x, y, w, h, {
    fill: RARITY_PASTEL[unit.rarity],
    outline: focused ? accent : OUTLINE,
    outlineWidth: 4,
    shadow: 0
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 16);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.fillRect(x, y, w, 20);
  ctx.fillStyle = "rgba(217, 147, 26, 0.12)";
  ctx.fillRect(x, y + h - 14, w, 14);
  ctx.restore();

  // 头像区
  const isEgg = isIncubatingEgg(unit);
  const portrait = { x: x + 6, y: y + 5, w: w - 12, h: 44 };
  fillRoundRect(ctx, portrait.x, portrait.y, portrait.w, portrait.h, 11, isEgg ? "#FEF3C7" : ELEMENT_PASTEL[unit.element], 2.4);
  const form = getCurrentEvolutionForm(unit);
  const pcx = x + w / 2;
  if (assets) {
    ctx.imageSmoothingEnabled = false;
    drawSprite(ctx, assets, isEgg ? "poke_egg" : form.assetKey, pcx, portrait.y + 37, { width: 48 });
  } else {
    fillCircle(ctx, pcx, portrait.y + 22, 17, "rgba(255, 255, 255, 0.6)", 0);
    drawPokeballGlyph(ctx, pcx, portrait.y + 22, 14, ELEMENT_COLORS[unit.element], COLORS.white, 2.8);
  }

  // 稀有度宝石（左上，孵蛋中隐藏真实稀有度）
  drawDiamond(ctx, x + 15, y + 14, 5.6, isEgg ? "#CA8A04" : RARITY_COLORS[unit.rarity], 2);

  // Lv.30 携带道具待选提示（右上）
  if (unit.pendingHeldItemChoices) {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
    strokeCircle(ctx, x + w - 15, y + 14, 9.5, 2.6, `rgba(245, 184, 46, ${(0.35 + pulse * 0.5).toFixed(2)})`);
    fillCircle(ctx, x + w - 15, y + 14, 8, COLORS.gold, 2.2);
    ctx.save();
    ctx.font = font(900, 11);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText("!", x + w - 15, y + 14.5);
    ctx.restore();
  } else if (unit.heldItemId) {
    // 已装备道具：名字首字小徽章（右下）
    const item = HELD_ITEMS[unit.heldItemId];
    fillCircle(ctx, x + w - 15, y + 38, 8.6, COLORS.parchmentLight, 2.2);
    ctx.save();
    ctx.font = font(800, 9.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(item.name.charAt(0), x + w - 15, y + 38.6);
    ctx.restore();
  }

  // 名称（进化当前形态名 / 神秘蛋 / ★6V 孵化标注）
  const cardDisplayName = isEgg ? "神秘蛋" : unit.isEggHatched ? `★${form.name}` : form.name;
  ctx.save();
  ctx.font = font(800, 13);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(fitText(ctx, cardDisplayName, 61), x + 8, y + 63);
  ctx.restore();

  // 等级胶囊（孵蛋中显示剩余波数）
  const lvPill = { x: x + w - 48, y: y + 53, w: 42, h: 18 };
  const awakened = unit.absorbLv >= AWAKENING_ABSORB_LV;
  const eggRem = unit.eggWavesRemaining ?? 1;
  fillRoundRect(
    ctx,
    lvPill.x,
    lvPill.y,
    lvPill.w,
    lvPill.h,
    9,
    isEgg ? "#FACC15" : awakened ? COLORS.gold : "#3B2B5C",
    2.4
  );
  ctx.save();
  ctx.font = font(800, 10.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isEgg || awakened ? COLORS.ink : COLORS.goldLight;
  ctx.fillText(
    fitText(ctx, isEgg ? `剩${eggRem}波` : `Lv.${unit.absorbLv}`, 36),
    lvPill.x + lvPill.w / 2,
    lvPill.y + lvPill.h / 2 + 0.6
  );
  ctx.restore();

  // 生命条
  drawHealthBar(ctx, x + 8, y + 74, w - 16, 9, unitHpRatio(unit), false);

  // 祭品 / 目标角标
  if (flags.feeder || flags.target) {
    const tag = flags.feeder
      ? { text: "祭品", bg: "#3B82F6" }
      : { text: "目标", bg: "#E0432F" };
    const tagRect = { x: x + w / 2 - 18, y: y - 8, w: 36, h: 16 };
    fillRoundRect(ctx, tagRect.x, tagRect.y, tagRect.w, tagRect.h, 8, tag.bg, 2.6);
    ctx.save();
    ctx.font = font(800, 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText(tag.text, tagRect.x + tagRect.w / 2, tagRect.y + tagRect.h / 2 + 0.6);
    ctx.restore();
  }
}

function drawPagerArrow(
  ctx: Ctx,
  cx: number,
  cy: number,
  enabled: boolean,
  direction: -1 | 1
): void {
  fillCircle(ctx, cx, cy + 2, 16, "rgba(27, 18, 24, 0.25)", 0);
  fillCircle(ctx, cx, cy, 16, enabled ? COLORS.gold : "#B56A5C", 3.2, enabled ? OUTLINE : "#7E2F24");
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(direction, 1);
  ctx.beginPath();
  ctx.moveTo(-3.5, -6.5);
  ctx.lineTo(5, 0);
  ctx.lineTo(-3.5, 6.5);
  ctx.closePath();
  ctx.fillStyle = enabled ? COLORS.ink : "#F0C8BE";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = enabled ? COLORS.ink : "#7E2F24";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

/**
 * 绘制底部阵容图鉴托盘（最多 9 张/页，超出自动翻页），返回每张卡片与
 * 左右翻页箭头的精确命中矩形。
 */
export function drawRosterBar(ctx: Ctx, options: RosterBarOptions): RosterHitRects {
  const timeSec = options.timeSec ?? 0;
  const assets = options.assets ?? null;
  const total = options.roster.length;
  const pageCount = Math.max(1, Math.ceil(total / ROSTER_CARDS_PER_PAGE));

  let page = 0;
  if (options.page !== undefined && Number.isFinite(options.page)) {
    page = Math.floor(options.page);
  } else {
    const focusId = options.selectedUnitId ?? options.targetId ?? options.feederId ?? null;
    if (focusId) {
      const focusIdx = options.roster.findIndex((u) => u.instanceId === focusId);
      if (focusIdx >= 0) {
        page = Math.floor(focusIdx / ROSTER_CARDS_PER_PAGE);
      }
    }
  }
  page = clamp(page, 0, pageCount - 1);
  const bar = { ...ROSTER_BAR_RECT };
  const pagerCy = bar.y + bar.h / 2;
  const prevCx = bar.x + 22;
  const nextCx = bar.x + bar.w - 22;
  const canPrev = page > 0;
  const canNext = page < pageCount - 1;
  const startIndex = page * ROSTER_CARDS_PER_PAGE;
  const pageUnits = options.roster.slice(startIndex, startIndex + ROSTER_CARDS_PER_PAGE);
  const cards: RosterCardHit[] = pageUnits.map((unit, i) => ({
    unitId: unit.instanceId,
    rosterIndex: startIndex + i,
    rect: {
      x: bar.x + ROSTER_CARDS_START_X + i * (ROSTER_CARD_W + ROSTER_CARD_GAP),
      y: bar.y + ROSTER_CARD_Y_OFFSET,
      w: ROSTER_CARD_W,
      h: ROSTER_CARD_H
    }
  }));

  ctx.save();
  try {
    // 红色图鉴托盘（像素硬描边 + 倒角 + 硬偏移阴影）
    pixelPanel(ctx, bar.x, bar.y, bar.w, bar.h, {
      fill: COLORS.crimson,
      light: "#F25C45",
      dark: "#8C1E16",
      outlineWidth: 4,
      shadow: 5
    });
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, bar.x + 4, bar.y + 4, bar.w - 8, bar.h - 8, 16);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 236, 210, 0.14)";
    ctx.fillRect(bar.x, bar.y, bar.w, 24);
    ctx.fillStyle = "rgba(130, 24, 16, 0.35)";
    ctx.fillRect(bar.x, bar.y + bar.h - 18, bar.w, 18);
    ctx.restore();
    // 内嵌深红托盘槽
    fillRoundRect(ctx, bar.x + 36, bar.y + 6, bar.w - 72, bar.h - 12, 16, COLORS.tray, 3, "#7E1F16");
    // 金色像素角钉装饰
    for (const [dx, dy] of [
      [12, 12],
      [bar.w - 16, 12]
    ] as const) {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(bar.x + dx - 2, bar.y + dy - 2, 8, 8);
      ctx.fillStyle = COLORS.goldLight;
      ctx.fillRect(bar.x + dx, bar.y + dy, 4, 4);
    }

    // 翻页箭头
    drawPagerArrow(ctx, prevCx, pagerCy, canPrev, -1);
    drawPagerArrow(ctx, nextCx, pagerCy, canNext, 1);

    // 当前页卡片
    pageUnits.forEach((unit, i) => {
      const flags: CardHighlightFlags = {
        selected: options.selectedUnitId === unit.instanceId,
        feeder: options.feederId === unit.instanceId,
        target: options.targetId === unit.instanceId
      };
      drawUnitCard(ctx, unit, cards[i].rect, flags, assets, timeSec);
    });

    if (total === 0) {
      ctx.save();
      ctx.font = font(800, 15);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFE9C9";
      ctx.fillText("阵容为空 · 转动属性老虎机召唤宝可梦", bar.x + bar.w / 2, bar.y + bar.h / 2);
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }

  return {
    bar,
    cards,
    prevPage: canPrev ? { x: prevCx - 17, y: pagerCy - 17, w: 34, h: 34 } : null,
    nextPage: canNext ? { x: nextCx - 17, y: pagerCy - 17, w: 34, h: 34 } : null,
    page,
    pageCount
  };
}

// ---------------------------------------------------------------------------
// 3. 右侧宝可梦详情 + 吞噬融合面板
// ---------------------------------------------------------------------------

export type AbsorbMode = "none" | "upgrade" | "equip" | "max_overflow" | "replace_or_overflow";

export type InspectorHoverTarget =
  | { kind: "faction_branch" }
  | { kind: "imprint"; index: number; skillId: string; level: number }
  | { kind: "held_item" }
  | { kind: "ascension" };

export interface ImprintHoverHit {
  index: number;
  skillId: string;
  level: number;
  rect: HudRect;
}

export interface UnitDetailOptions {
  /** 当前检视的宝可梦；null 时显示空状态引导 */
  unit: UnitInstance | null;
  /** 已选为祭品的宝可梦 */
  feeder?: UnitInstance | null;
  /** 已选为吞噬目标的宝可梦；省略时若 unit 与 feeder 不同则自动以 unit 为目标 */
  target?: UnitInstance | null;
  /** 调用方声明的吞噬模式（仅在尚未形成祭品→目标配对时用于提示文案） */
  absorbMode?: AbsorbMode;
  /** 动态同属性吞噬加成比例（例如 0.25 表示 +25%），缺省取全局常量 */
  sameElementBonus?: number;
  /** 动态觉醒 Absorb LV 阈值（例如 20 / 30），缺省取全局常量 */
  awakeningLv?: number;
  /** 当前检视单位是否被锁定（锁定态禁作祭品/放生） */
  isLocked?: boolean;
  /** 放生返还金币数量；null 表示隐藏放生按钮 */
  releaseGold?: number | null;
  /** 是否允许执行放生 */
  canRelease?: boolean;
  /** 满槽替换二次确认选中的槽位下标 */
  selectedReplaceSlotIndex?: number | null;
  /** 当前鼠标悬停的详情区目标（流派 / 刻印 / 携带道具 / 突破进阶） */
  hoveredTarget?: InspectorHoverTarget | null;
  assets?: LoadedAssetStore | null;
  timeSec?: number;
  originX?: number;
  originY?: number;
}

export interface SlotReplaceHit {
  /** 可被替换的刻印槽下标（对应 UnitInstance.imprints 的索引） */
  slotIndex: number;
  rect: HudRect;
}

export interface UnitDetailHitRects {
  panel: HudRect;
  /**
   * 主吞噬按钮：
   * - 已形成祭品→目标配对且模式为 upgrade / equip：与 confirmAbsorb 相同（「确认吞噬」）；
   * - 尚未配对：本卡为存活单位时给出「以此为祭品吞噬」（尚无祭品）或
   *   「设为目标并吞噬」（已有其他祭品）；本卡本身就是祭品时为 null。
   */
  absorbButton: HudRect | null;
  /** 「设为目标」按钮：存在其他祭品、本卡可作为目标时与 absorbButton 同矩形，否则 null */
  setTargetButton: HudRect | null;
  /** Lv.30 携带道具待选时的「去选择」按钮 */
  awakeningButton: HudRect | null;
  /** 二阶进化流派待选时的「去选择」按钮 */
  promotionButton: HudRect | null;
  /** 限界突破双属性进阶待选时的「去选择」按钮 */
  ascensionButton: HudRect | null;
  /** 当前吞噬判定模式（无配对时为 none） */
  absorbMode: AbsorbMode;
  /** 直接吞噬确认按钮（mode 为 upgrade / equip 时存在） */
  confirmAbsorb: HudRect | null;
  /** 槽位已满时，可点击的替换槽位按钮（编号 1..N，mode 为 replace_or_overflow 时存在） */
  replaceSlots: SlotReplaceHit[];
  /** 「转化为额外 Absorb LV」按钮 */
  convertOverflow: HudRect | null;
  /** 取消当前祭品/目标选择 */
  cancelAbsorb: HudRect | null;
  /** 「放生 +X 币」按钮（Scheme A 防超员卡手） */
  releaseButton: HudRect | null;
  /** 悬停区域：阵营与流派招式栏 */
  factionBoxRect: HudRect | null;
  /** 悬停区域：已装备刻印行 */
  imprintHoverRects: ImprintHoverHit[];
  /** 悬停区域：携带道具卡 */
  heldItemCardRect: HudRect | null;
  /** 悬停区域：突破进阶卡 */
  ascensionCardRect: HudRect | null;
}

interface AbsorbPreview {
  mode: Exclude<AbsorbMode, "none">;
  feeder: UnitInstance;
  target: UnitInstance;
  feederName: string;
  targetName: string;
  skillName: string;
  gain: number;
  rawGain: number;
  sameElement: boolean;
  sameElementBonusPct: number;
  baseLvGain: number;
  existingLevel: number | null;
}

function computeAbsorbPreview(
  feeder: UnitInstance,
  target: UnitInstance,
  sameElementBonus: number = SAME_ELEMENT_ABSORB_BONUS,
): AbsorbPreview {
  const feederForm = getCurrentEvolutionForm(feeder);
  const targetForm = getCurrentEvolutionForm(target);
  const feederSpecies = POKEMON_SPECIES[feeder.speciesId];
  const skillId = feederSpecies?.imprintSkillId ?? "";
  const skillName = IMPRINT_SKILLS[skillId]?.name ?? "未知刻印";
  const inheritedFromLv = Number((Math.max(0, feeder.absorbLv - 1) * 0.8).toFixed(4));
  const gain = Number((RARITY_ABSORB_GAIN[feeder.rarity] + inheritedFromLv).toFixed(4));
  const sameElement = feeder.element === target.element;
  const preDiminish = sameElement ? gain * (1 + sameElementBonus) : gain;
  const highLvMult =
    target.absorbLv >= 40
      ? 0.18
      : target.absorbLv >= 30
        ? 0.32
        : target.absorbLv >= 20
          ? 0.55
          : 1;
  const rawGain = Number(((preDiminish * highLvMult) / RARITY_XP_COST_MULT[target.rarity]).toFixed(4));
  const baseLvGain = Math.floor(target.absorbProgress + rawGain);
  const existing = target.imprints.find((imp) => imp.skillId === skillId) ?? null;
  const overflowBonus = OVERFLOW_ABSORB_BONUS[feeder.rarity];
  let mode: AbsorbPreview["mode"];
  if (existing && existing.level < MAX_IMPRINT_LEVEL) {
    mode = "upgrade";
  } else if (existing && existing.level >= MAX_IMPRINT_LEVEL) {
    mode = "max_overflow";
  } else if (!existing && target.imprints.length < target.maxImprintSlots) {
    mode = "equip";
  } else {
    mode = "replace_or_overflow";
  }
  return {
    mode,
    feeder,
    target,
    feederName: feederForm.name,
    targetName: targetForm.name,
    skillName,
    gain: overflowBonus,
    rawGain,
    sameElement,
    sameElementBonusPct: Math.round(sameElementBonus * 100),
    baseLvGain,
    existingLevel: existing ? existing.level : null
  };
}

function resolveAbsorbPair(
  unit: UnitInstance | null,
  feeder: UnitInstance | null,
  explicitTarget: UnitInstance | null
): { feeder: UnitInstance; target: UnitInstance } | null {
  if (!feeder || !feeder.alive) {
    return null;
  }
  const target =
    explicitTarget ?? (unit && feeder.instanceId !== unit.instanceId ? unit : null);
  if (!target || target.instanceId === feeder.instanceId || !target.alive) {
    return null;
  }
  return { feeder, target };
}

function drawDrawerShell(ctx: Ctx, ox: number, oy: number, w: number, h: number): void {
  // 像素外壳：硬偏移阴影 + 4px 硬描边 + 内嵌亮暗倒角
  pixelPanel(ctx, ox, oy, w, h, {
    fill: COLORS.parchment,
    outlineWidth: 4,
    shadow: 6
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, ox + 4, oy + 4, w - 8, h - 8, 16);
  ctx.clip();
  ctx.fillStyle = "rgba(255, 253, 240, 0.72)";
  ctx.fillRect(ox, oy, w, 128);
  ctx.fillStyle = "rgba(62, 123, 234, 0.07)";
  ctx.fillRect(ox, oy + h - 84, w, 84);
  ctx.restore();
  // 四角像素铆钉
  for (const [sx, sy] of [
    [ox + 18, oy + 16],
    [ox + w - 18, oy + 16],
    [ox + 18, oy + h - 16],
    [ox + w - 18, oy + h - 16]
  ] as const) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(sx - 5, sy - 5, 10, 10);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
    ctx.fillStyle = PIXEL_LIGHT;
    ctx.fillRect(sx - 3, sy - 3, 2, 2);
  }
}

function drawDrawerTitle(ctx: Ctx, ox: number, oy: number, w: number, title: string): void {
  const tab = { x: ox + (w - 208) / 2, y: oy - 20, w: 208, h: 48 };
  pixelPanel(ctx, tab.x, tab.y, tab.w, tab.h, {
    fill: COLORS.blue,
    light: "#7FB0FF",
    dark: COLORS.blueDark,
    outlineWidth: 4,
    shadow: 4
  });
  for (const studX of [tab.x + 17, tab.x + tab.w - 17]) {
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
    title,
    tab.x + tab.w / 2,
    tab.y + tab.h / 2 + 1,
    font(900, 22),
    COLORS.parchmentLight,
    OUTLINE,
    4
  );
}

/** 像素阵营徽章：`[日]` 方章 + 阵营名（硬描边）；返回占用宽度 */
function drawFactionBadge(
  ctx: Ctx,
  x: number,
  y: number,
  factionId: FactionId,
  labelMode: "full" | "short" | "none" = "full"
): number {
  const def = FACTIONS[factionId];
  const size = 20;
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = def.colorHex;
  ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  ctx.fillRect(x + 2, y + 2, size - 4, 2);
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#18181B";
  ctx.fillText(def.badge, x + size / 2, y + size / 2 + 1);
  ctx.restore();
  if (labelMode === "none") return size;
  const label = labelMode === "short" ? def.shortName : def.name;
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(label, x + size + 6, y + size / 2 + 1);
  const nameW = ctx.measureText(label).width;
  ctx.restore();
  return size + 6 + nameW;
}

function drawSectionDivider(
  ctx: Ctx,
  ox: number,
  oy: number,
  label: string,
  baselineY: number
): void {
  ctx.save();
  ctx.font = font(800, 13.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = COLORS.inkSoft;
  ctx.fillText(label, ox + 18, oy + baselineY);
  const endX = ox + 18 + ctx.measureText(label).width + 10;
  if (endX < ox + 338) {
    ctx.beginPath();
    ctx.moveTo(endX, oy + baselineY - 5);
    ctx.lineTo(ox + 338, oy + baselineY - 5);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = COLORS.divider;
    ctx.stroke();
  }
  ctx.restore();
}

function drawSkillGem(ctx: Ctx, cx: number, cy: number, element: ElementType, r = 6): void {
  drawDiamond(ctx, cx, cy, r, ELEMENT_COLORS[element], 2);
  fillCircle(ctx, cx - r * 0.24, cy - r * 0.26, r * 0.2, "rgba(255, 253, 245, 0.85)", 0);
}

/**
 * 绘制右侧「宝可梦详情 + 刻印 / 携带道具 / 吞噬融合」抽屉面板。
 * 返回觉醒按钮、吞噬确认 / 替换槽位 / 转化 / 取消等精确命中矩形。
 */
export function drawUnitDetailPanel(ctx: Ctx, options: UnitDetailOptions): UnitDetailHitRects {
  const ox = options.originX ?? UNIT_DETAIL_PANEL_RECT.x;
  const oy = options.originY ?? UNIT_DETAIL_PANEL_RECT.y;
  const w = UNIT_DETAIL_PANEL_RECT.w;
  const h = UNIT_DETAIL_PANEL_RECT.h;
  const panel: HudRect = { x: ox, y: oy, w, h };
  const timeSec = options.timeSec ?? 0;
  const assets = options.assets ?? null;

  const hits: UnitDetailHitRects = {
    panel,
    absorbButton: null,
    setTargetButton: null,
    awakeningButton: null,
    promotionButton: null,
    ascensionButton: null,
    absorbMode: "none",
    confirmAbsorb: null,
    replaceSlots: [],
    convertOverflow: null,
    cancelAbsorb: null,
    releaseButton: null,
    factionBoxRect: null,
    imprintHoverRects: [],
    heldItemCardRect: null,
    ascensionCardRect: null
  };

  ctx.save();
  try {
    // 先画外壳（之后再画内容以避免内容被底板覆盖）
    drawDrawerShell(ctx, ox, oy, w, h);

    const unit = options.unit;
    if (!unit) {
      // ---- 空状态引导 ----
      fillRoundRect(ctx, ox + 26, oy + 52, w - 52, h - 78, 20, "rgba(255, 253, 245, 0.72)", 3, "#D8C49E");
      const cx = ox + w / 2;
      const cy = oy + 196;
      ctx.save();
      ctx.globalAlpha *= 0.85;
      drawPokeballGlyph(ctx, cx, cy, 44, "#C9B185", "#F7EBD2", 4.5);
      ctx.restore();
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkSoft;
      ctx.font = font(900, 17);
      ctx.fillText("尚未选择宝可梦", cx, oy + 276);
      ctx.font = font(700, 12.5);
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("点击下方阵容卡片查看详情", cx, oy + 306);
      ctx.fillText("连续点选两只即可吞噬融合", cx, oy + 328);
      ctx.restore();
      drawSparkle(ctx, cx - 78, oy + 150, 7, COLORS.gold, 0.85);
      drawSparkle(ctx, cx + 82, oy + 178, 5.5, COLORS.gold, 0.7);
      drawDrawerTitle(ctx, ox, oy, w, "宝可梦详情");
      return hits;
    }

    const form = getCurrentEvolutionForm(unit);
    const isEgg = isIncubatingEgg(unit);

    // ---- A. 头部信息卡 ----
    fillRoundRect(ctx, ox + 12, oy + 36, 328, 106, 18, COLORS.card, 3, "#D8C49E");
    const portrait: HudRect = rectAt(ox, oy, 20, 44, 90, 90);
    fillRoundRect(
      ctx,
      portrait.x,
      portrait.y,
      portrait.w,
      portrait.h,
      16,
      isEgg ? "#FEF3C7" : ELEMENT_PASTEL[unit.element],
      3.4
    );
    fillRoundRect(ctx, portrait.x + 7, portrait.y + 7, portrait.w - 14, 12, 6, "rgba(255, 255, 255, 0.55)");
    ellipsePath(ctx, portrait.x + portrait.w / 2, portrait.y + portrait.h - 14, 30, 8);
    ctx.fillStyle = "rgba(43, 30, 26, 0.12)";
    ctx.fill();
    if (assets) {
      ctx.imageSmoothingEnabled = false;
      drawSprite(
        ctx,
        assets,
        isEgg ? "poke_egg" : form.assetKey,
        portrait.x + portrait.w / 2,
        oy + 124,
        { width: 82 }
      );
    } else {
      fillCircle(ctx, portrait.x + 45, portrait.y + 46, 28, "rgba(255, 255, 255, 0.5)", 0);
      drawPokeballGlyph(
        ctx,
        portrait.x + 45,
        portrait.y + 46,
        24,
        ELEMENT_COLORS[unit.element],
        COLORS.white,
        3.6
      );
    }

    // 名称
    const inspectorName = isEgg
      ? "神秘宝可梦蛋"
      : unit.isEggHatched
        ? `★6V ${form.name}`
        : form.name;
    ctx.save();
    ctx.font = font(900, 19);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(fitText(ctx, inspectorName, 204), ox + 121, oy + 57);
    ctx.restore();

    // 稀有度 / 属性 / 定位胶囊
    const rarityRect = rectAt(ox, oy, 120, 69, 50, 18);
    fillRoundRect(
      ctx,
      rarityRect.x,
      rarityRect.y,
      rarityRect.w,
      rarityRect.h,
      9,
      isEgg ? "#CA8A04" : RARITY_COLORS[unit.rarity],
      2.2
    );
    ctx.save();
    ctx.font = font(800, 10.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText(
      fitText(ctx, isEgg ? "孵蛋中" : RARITY_LABELS[unit.rarity], 42),
      rarityRect.x + rarityRect.w / 2,
      rarityRect.y + 9.6
    );
    ctx.restore();

    const hasDualType = !isEgg && unit.secondaryType != null && unit.secondaryType !== unit.element;
    const elemRect = rectAt(ox, oy, 175, 69, hasDualType ? 38 : 44, 18);
    fillRoundRect(
      ctx,
      elemRect.x,
      elemRect.y,
      elemRect.w,
      elemRect.h,
      9,
      isEgg ? "#78716C" : POKEMON_TYPE_COLORS[unit.element],
      2.2
    );
    ctx.save();
    ctx.font = font(800, 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText(isEgg ? "未知" : POKEMON_TYPE_LABELS[unit.element], elemRect.x + elemRect.w / 2, elemRect.y + 9.6);
    ctx.restore();

    let roleX = 224;
    if (hasDualType && unit.secondaryType) {
      const secRect = rectAt(ox, oy, 216, 69, 38, 18);
      fillRoundRect(
        ctx,
        secRect.x,
        secRect.y,
        secRect.w,
        secRect.h,
        9,
        POKEMON_TYPE_COLORS[unit.secondaryType],
        2.2
      );
      ctx.save();
      ctx.font = font(800, 10);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.white;
      ctx.fillText(POKEMON_TYPE_LABELS[unit.secondaryType], secRect.x + secRect.w / 2, secRect.y + 9.6);
      ctx.restore();
      roleX = 258;
    }

    const role = POKEMON_SPECIES[unit.speciesId]?.role ?? "melee";
    const roleRect = rectAt(ox, oy, roleX, 69, hasDualType ? 44 : 50, 18);
    fillRoundRect(ctx, roleRect.x, roleRect.y, roleRect.w, roleRect.h, 9, "#EFE3CC", 2.2, "#B79D75");
    ctx.save();
    ctx.font = font(800, 10.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(isEgg ? "待孵化" : ROLE_LABELS[role], roleRect.x + roleRect.w / 2, roleRect.y + 9.6);
    ctx.restore();

    // Absorb LV 与进度条
    ctx.save();
    ctx.font = font(800, 10.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText("Absorb LV", ox + 121, oy + 103);
    ctx.font = font(900, 27);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(String(unit.absorbLv), ox + 121, oy + 124);
    ctx.restore();

    const barX = ox + 176;
    const barY = oy + 112;
    const barW = 152;
    const barH = 12;
    const progressRatio = clamp(unit.absorbProgress, 0, 1);
    pixelBar(ctx, barX, barY, barW, barH, progressRatio, COLORS.sky, "#3A2A22");

    // Absorb LV 成长节点刻度（按稀有度动态展示二阶进化 / 觉醒携带道具 / 极限突破）
    const unitAwakeningLv = getAwakeningLvForRarity(unit.rarity, options.awakeningLv);
    const unitLimitLv = getLimitBreakLvForRarity(unit.rarity);
    const xpMult = RARITY_XP_COST_MULT[unit.rarity];
    const lvRulerY = oy + 101;
    const lvRulerH = 4;
    const lvMax = unitLimitLv;
    const curLv = clamp(unit.absorbLv, 0, lvMax);
    ctx.save();
    // 刻度尺底槽
    ctx.fillStyle = "#E7D9BD";
    ctx.fillRect(barX, lvRulerY, barW, lvRulerH);
    // 已达成部分（金）
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(barX, lvRulerY, Math.round((barW * curLv) / lvMax), lvRulerH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.fillRect(barX, lvRulerY, Math.round((barW * curLv) / lvMax), 2);
    const stage2Req = POKEMON_SPECIES[unit.speciesId]?.forms[1]?.requiredAbsorbLv;
    const milestones: Array<[number, string, boolean]> = [];
    if (stage2Req && stage2Req > 1) {
      milestones.push([stage2Req, `Lv.${stage2Req}`, unit.absorbLv >= stage2Req]);
    }
    milestones.push([unitAwakeningLv, `Lv.${unitAwakeningLv}`, unit.absorbLv >= unitAwakeningLv]);
    milestones.push([unitLimitLv, `Lv.${unitLimitLv}`, unit.absorbLv >= unitLimitLv]);
    ctx.font = font(800, 9);
    ctx.textBaseline = "middle";
    for (const [lv, label, reached] of milestones) {
      const tx = barX + Math.round((barW * lv) / lvMax);
      const tickX = Math.min(barX + barW - 2, Math.max(barX, tx));
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(tickX - 1, lvRulerY - 3, 4, lvRulerH + 6);
      ctx.fillStyle = reached ? "#22A857" : "#8C7458";
      ctx.fillRect(tickX, lvRulerY - 2, 2, lvRulerH + 4);
      ctx.fillStyle = reached ? "#166534" : "#8A6B4A";
      ctx.textAlign = lv === unitLimitLv ? "right" : lv === stage2Req ? "left" : "center";
      const labelX = lv === unitLimitLv ? barX + barW : lv === stage2Req ? barX : tickX + 1;
      ctx.fillText(label, labelX, lvRulerY - 9);
    }
    ctx.restore();

    ctx.save();
    ctx.font = font(700, 10.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = unit.pendingHeldItemChoices ? "#B45309" : COLORS.inkMuted;
    const xpHint = xpMult > 1 ? ` · 耗经验×${xpMult}` : "";
    const barCaption = unit.pendingHeldItemChoices
      ? "可觉醒携带道具！"
      : unit.absorbProgress > 0
        ? `升级进度 ${Math.round(progressRatio * 100)}%${xpHint}`
        : `吸收祭品积攒进度${xpHint}`;
    ctx.fillText(fitText(ctx, barCaption, 184), barX, oy + 136);
    ctx.restore();

    // 进化阶段小星标（右下角；孵蛋中隐藏以避免泄露阶段数）
    if (!isEgg) {
      const maxStage = POKEMON_SPECIES[unit.speciesId]?.forms.length ?? 1;
      const stageCount = clamp(maxStage, 1, 3);
      for (let i = 0; i < stageCount; i += 1) {
        const sx = portrait.x + portrait.w - 12 - (stageCount - 1 - i) * 13;
        const sy = portrait.y + portrait.h - 11;
        starPath(ctx, sx, sy, 5, 2.1, 5);
        ctx.fillStyle = i < unit.evolutionStage ? COLORS.gold : "rgba(255, 255, 255, 0.55)";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = i < unit.evolutionStage ? OUTLINE : "#B79D75";
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    }

    // ---- A2. 技能 / 蓝条状态栏 + 阵营流派徽章（P11a 必做功能点） ----
    // 严格遵循引擎规则：一阶无蓝条无技能；二阶+ / 传说 / 单形态史诗 LV≥6 自动满蓝放技能。
    const skillBox = rectAt(ox, oy, 14, 146, 324, 64);
    const skillUnlocked = hasActiveSkill(unit);
    const maxMana = getUnitMaxMana(unit);
    const speciesDef = POKEMON_SPECIES[unit.speciesId];
    const isSingleForm = (speciesDef?.forms.length ?? 1) <= 1;
    const isLegendaryUnit = unit.rarity === "legendary" || speciesDef?.rarity === "legendary";
    const branchDef = getPromotionBranch(unit.speciesId, unit.promotionBranchId);

    const hasPendingPromo =
      !isEgg &&
      unit.pendingPromotionChoices != null &&
      unit.pendingPromotionChoices.length === 2;
    const hoveredTarget = options.hoveredTarget ?? null;
    hits.factionBoxRect = skillBox;

    fillRoundRect(
      ctx,
      skillBox.x,
      skillBox.y,
      skillBox.w,
      skillBox.h,
      0,
      isEgg ? "#FEF9C3" : hasPendingPromo ? "#F59E0B" : skillUnlocked ? "#E0F2FE" : "#EFE3CC",
      2,
      OUTLINE
    );
    if (hoveredTarget?.kind === "faction_branch") {
      strokeRoundRect(ctx, skillBox.x - 1, skillBox.y - 1, skillBox.w + 2, skillBox.h + 2, 0, 2.5, "#F5B82E");
    }

    if (hasPendingPromo) {
      const promoPulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
      strokeRoundRect(
        ctx,
        skillBox.x - 2,
        skillBox.y - 2,
        skillBox.w + 4,
        skillBox.h + 4,
        0,
        3,
        `rgba(245, 184, 46, ${(0.45 + promoPulse * 0.45).toFixed(2)})`
      );
      fillRoundRect(ctx, skillBox.x + 6, skillBox.y + 4, skillBox.w - 12, 8, 0, "rgba(255, 252, 232, 0.4)");
      drawSparkle(ctx, skillBox.x + 24, skillBox.y + skillBox.h / 2, 6 + promoPulse * 1.5, "#FFF7D6", 0.95);
      drawSparkle(ctx, skillBox.x + skillBox.w - 24, skillBox.y + skillBox.h / 2, 6 + promoPulse * 1.5, "#FFF7D6", 0.95);
      ctx.save();
      ctx.font = font(900, 14);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#18181B";
      ctx.fillText("选择二阶进化流派（2 选 1）", skillBox.x + skillBox.w / 2, skillBox.y + skillBox.h / 2 + 1);
      ctx.restore();
      hits.promotionButton = skillBox;
    } else if (isEgg) {
      const eggRem = unit.eggWavesRemaining ?? 1;
      const hatchProgress = clamp((2 - eggRem) / 2, 0.15, 0.9);
      ctx.save();
      ctx.font = font(900, 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#92400E";
      ctx.fillText("神秘宝可梦蛋 · 孵化期间不参与战斗", skillBox.x + 6, skillBox.y + 18);
      ctx.restore();

      const eggBarX = skillBox.x + 6;
      const eggBarY = skillBox.y + 36;
      const eggBarW = 72;
      const eggBarH = 8;
      pixelBar(ctx, eggBarX, eggBarY, eggBarW, eggBarH, hatchProgress, "#FACC15", "#713F12");
      ctx.save();
      ctx.font = font(800, 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#A16207";
      ctx.fillText(
        fitText(
          ctx,
          `剩 ${eggRem} 波 · 必出★6V 史诗/传说`,
          skillBox.x + skillBox.w - 6 - (eggBarX + eggBarW + 8)
        ),
        eggBarX + eggBarW + 8,
        eggBarY + eggBarH / 2 + 1
      );
      ctx.restore();
    } else {
      // 第一行：阵营徽章（传说神兽显示双阵营）+ 流派分支名 + 招式名
      const factionIds: FactionId[] = [];
      if (unit.factionId) factionIds.push(unit.factionId);
      if (unit.secondaryFactionId && !factionIds.includes(unit.secondaryFactionId)) {
        factionIds.push(unit.secondaryFactionId);
      }
      if (factionIds.length === 0) {
        const innate = resolveLegendaryFactions(unit.speciesId);
        if (innate) {
          factionIds.push(innate.primary);
          if (innate.secondary !== innate.primary) factionIds.push(innate.secondary);
        }
      }
      const badgeY = skillBox.y + 5;
      const row1Cy = badgeY + 10;
      // 先量出右侧招式名占用宽度，给中间的流派分支名留出精确空间
      let skillTextW = 0;
      if (branchDef) {
        ctx.save();
        ctx.font = font(900, 12);
        skillTextW = Math.min(128, Math.ceil(ctx.measureText(`招式「${branchDef.skillName}」`).width));
        ctx.restore();
      }
      let badgeX = skillBox.x + 6;
      if (factionIds.length === 0 && !branchDef) {
        ctx.save();
        ctx.font = font(800, 12);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText("尚未选择流派 · 升至二阶二选一", badgeX, row1Cy);
        ctx.restore();
      } else {
        factionIds.forEach((fid, i) => {
          badgeX +=
            drawFactionBadge(ctx, badgeX, badgeY, fid, i === 0 ? "full" : "short") + 6;
        });
      }
      if (branchDef) {
        // 流派分支名（完整显示，避免选完无法回查）
        const branchMaxW = Math.max(
          0,
          skillBox.x + skillBox.w - 6 - skillTextW - 14 - badgeX
        );
        if (branchMaxW > 24) {
          ctx.save();
          ctx.font = font(800, 12);
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#B45309";
          ctx.fillText(fitText(ctx, `流派·${branchDef.name}`, branchMaxW), badgeX, row1Cy);
          ctx.restore();
        }
        ctx.save();
        ctx.font = font(900, 12);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#0284C7";
        ctx.fillText(
          fitText(ctx, `招式「${branchDef.skillName}」`, 128),
          skillBox.x + skillBox.w - 6,
          row1Cy
        );
        ctx.restore();
      }

      // 第二行：亮蓝像素蓝条（已解锁）/ 灰色像素条（未解锁）+ 说明文字
      const manaBarX = skillBox.x + 6;
      const manaBarY = skillBox.y + 30;
      const manaBarW = 88;
      const manaBarH = 8;
      const manaTextX = manaBarX + manaBarW + 10;
      const manaTextMaxW = skillBox.x + skillBox.w - 6 - manaTextX;
      if (skillUnlocked) {
        pixelBar(ctx, manaBarX, manaBarY, manaBarW, manaBarH, 1, MANA_BLUE, "#0C4A6E");
        ctx.save();
        ctx.font = font(900, 12);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#0369A1";
        ctx.fillText(
          fitText(ctx, `满蓝自动放技能（上限 ${maxMana}）`, manaTextMaxW),
          manaTextX,
          manaBarY + manaBarH / 2 + 1
        );
        ctx.restore();
      } else {
        pixelBar(ctx, manaBarX, manaBarY, manaBarW, manaBarH, 0, "#9CA3AF", "#3F332D");
        ctx.save();
        ctx.font = font(800, 12);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#6B5A44";
        const lockedText =
          isSingleForm && !isLegendaryUnit
            ? "仅普攻 · 升至 LV.6 解锁技能"
            : "一阶仅普攻 · 升至二阶解锁技能";
        ctx.fillText(
          fitText(ctx, lockedText, manaTextMaxW),
          manaTextX,
          manaBarY + manaBarH / 2 + 1
        );
        ctx.restore();
      }

      // 第三行：已选流派招式效果（完整回查）；未选流派时给出升阶提示
      ctx.save();
      ctx.font = font(600, 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      if (branchDef) {
        ctx.fillStyle = "#5B4636";
        ctx.fillText(
          fitText(ctx, `招式效果：${branchDef.description}`, skillBox.w - 14),
          skillBox.x + 7,
          skillBox.y + 52
        );
      } else {
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText(
          fitText(ctx, "升至二阶可二选一解锁阵营流派与专属招式", skillBox.w - 14),
          skillBox.x + 7,
          skillBox.y + 52
        );
      }
      ctx.restore();
    }

    // 解析吞噬配对（在刻印区之前，用于高亮可替换槽位）
    const activeSameBonus = options.sameElementBonus ?? SAME_ELEMENT_ABSORB_BONUS;
    const activeSameBonusPct = Math.round(activeSameBonus * 100);
    const activeAwakeningLv = getAwakeningLvForRarity(unit.rarity, options.awakeningLv);
    const pair = resolveAbsorbPair(unit, options.feeder ?? null, options.target ?? null);
    const preview = pair ? computeAbsorbPreview(pair.feeder, pair.target, activeSameBonus) : null;
    if (preview) {
      hits.absorbMode = preview.mode;
    }
    const replaceMode = preview?.mode === "replace_or_overflow";
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);

    // ---- B. 刻印槽 ----
    drawSectionDivider(ctx, ox, oy, "刻印槽", 225);
    ctx.save();
    ctx.font = font(800, 14);
    const imprintLabelWidth = ctx.measureText("刻印槽").width;
    ctx.font = font(800, 12);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = COLORS.blue;
    const countLabel = `${unit.imprints.length}/${unit.maxImprintSlots}`;
    const countX = ox + 18 + imprintLabelWidth + 10;
    ctx.fillText(countLabel, countX, oy + 225);
    // 进度点
    const pipStartX = countX + ctx.measureText(countLabel).width + 12;
    for (let i = 0; i < unit.maxImprintSlots; i += 1) {
      fillCircle(
        ctx,
        pipStartX + i * 11,
        oy + 221,
        3.4,
        i < unit.imprints.length ? COLORS.gold : "#E2CFA8",
        1.8,
        i < unit.imprints.length ? OUTLINE : "#B79D75"
      );
    }
    ctx.font = font(700, 9.5);
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#8C7458";
    ctx.fillText("悬停看详情", ox + 336, oy + 225);
    ctx.restore();

    for (let i = 0; i < unit.maxImprintSlots; i += 1) {
      const rowRect = rectAt(ox, oy, 14, 231 + i * 21, 324, 19);
      const imp = unit.imprints[i];
      if (imp) {
        hits.imprintHoverRects.push({
          index: i,
          skillId: imp.skillId,
          level: imp.level,
          rect: rowRect,
        });
        const skill = IMPRINT_SKILLS[imp.skillId];
        const elem: ElementType = skill?.element ?? unit.element;
        fillRoundRect(ctx, rowRect.x, rowRect.y, rowRect.w, rowRect.h, 8, ELEMENT_PASTEL[elem], 2.4, "#4A3428");
        if (hoveredTarget?.kind === "imprint" && hoveredTarget.index === i) {
          strokeRoundRect(ctx, rowRect.x - 1, rowRect.y - 1, rowRect.w + 2, rowRect.h + 2, 8, 2.5, "#F5B82E");
        }
        if (replaceMode) {
          strokeRoundRect(
            ctx,
            rowRect.x - 1.5,
            rowRect.y - 1.5,
            rowRect.w + 3,
            rowRect.h + 3,
            9,
            3.6,
            `rgba(245, 184, 46, ${(0.55 + pulse * 0.45).toFixed(2)})`
          );
        }
        drawSkillGem(ctx, rowRect.x + 14, rowRect.y + 9.5, elem, 6);
        ctx.save();
        ctx.font = font(800, 12.5);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(fitText(ctx, skill?.name ?? imp.skillId, 196), rowRect.x + 28, rowRect.y + 9.5);
        ctx.restore();
        ctx.save();
        ctx.font = font(900, 12);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = imp.level >= MAX_IMPRINT_LEVEL ? "#D97706" : COLORS.blueDark;
        ctx.fillText(
          imp.level >= MAX_IMPRINT_LEVEL ? `Lv.${imp.level} MAX` : `Lv.${imp.level}`,
          rowRect.x + rowRect.w - 10,
          rowRect.y + 9.5
        );
        ctx.restore();
      } else {
        fillRoundRect(ctx, rowRect.x, rowRect.y, rowRect.w, rowRect.h, 8, "#F2E5C6", 0);
        ctx.save();
        ctx.setLineDash([5, 4]);
        strokeRoundRect(ctx, rowRect.x, rowRect.y, rowRect.w, rowRect.h, 8, 2.2, "#B79D75");
        ctx.restore();
        ctx.save();
        ctx.font = font(700, 11.5);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#A88D64";
        ctx.fillText("空刻印槽", rowRect.x + 28, rowRect.y + 9.5);
        ctx.restore();
      }
    }

    // ---- C. 携带道具 & 限界突破双属性进阶 ----
    drawSectionDivider(ctx, ox, oy, "携带道具 / 突破进阶", 344);
    ctx.save();
    ctx.font = font(700, 9.5);
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#8C7458";
    ctx.fillText("悬停看详情", ox + 336, oy + 344);
    ctx.restore();
    const heldCard = rectAt(ox, oy, 14, 348, 204, 44);
    const ascCard = rectAt(ox, oy, 224, 348, 114, 44);
    hits.heldItemCardRect = heldCard;
    hits.ascensionCardRect = ascCard;
    if (unit.heldItemId) {
      const item = HELD_ITEMS[unit.heldItemId];
      fillRoundRect(ctx, heldCard.x, heldCard.y, heldCard.w, heldCard.h, 10, COLORS.card, 2.8, "#4A3428");
      ctx.imageSmoothingEnabled = false;
      if (!tryDrawHeldItemSprite(ctx, assets, item, heldCard.x + 17, heldCard.y + 22, 26)) {
        fillCircle(ctx, heldCard.x + 17, heldCard.y + 22, 10, COLORS.gold, 2.2);
        starPath(ctx, heldCard.x + 17, heldCard.y + 22.5, 4.8, 2.0, 5);
        ctx.fillStyle = COLORS.parchmentLight;
        ctx.fill();
      }
      ctx.save();
      ctx.font = font(900, 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, item.name, 120), heldCard.x + 34, heldCard.y + 14);
      ctx.font = font(600, 10);
      ctx.fillStyle = "#7A6047";
      ctx.fillText(fitText(ctx, item.description, 164), heldCard.x + 34, heldCard.y + 31);
      ctx.restore();
    } else if (unit.pendingHeldItemChoices) {
      strokeRoundRect(
        ctx,
        heldCard.x - 2,
        heldCard.y - 2,
        heldCard.w + 4,
        heldCard.h + 4,
        12,
        3,
        `rgba(245, 184, 46, ${(0.35 + pulse * 0.5).toFixed(2)})`
      );
      fillRoundRect(ctx, heldCard.x, heldCard.y, heldCard.w, heldCard.h, 10, COLORS.gold, 3.2);
      ctx.save();
      ctx.font = font(900, 12.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(
        fitText(ctx, `Lv.${activeAwakeningLv} 道具 3 选 1`, heldCard.w - 18),
        heldCard.x + heldCard.w / 2,
        heldCard.y + heldCard.h / 2 + 1
      );
      ctx.restore();
      hits.awakeningButton = heldCard;
    } else {
      fillRoundRect(ctx, heldCard.x, heldCard.y, heldCard.w, heldCard.h, 10, "#F2E5C6", 2.2, "#D0BB94");
      drawLockIcon(ctx, heldCard.x + 18, heldCard.y + 22, 13, "#B79D75");
      ctx.save();
      ctx.font = font(700, 10.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#9A805B";
      ctx.fillText(
        fitText(ctx, `Lv.${activeAwakeningLv} 终阶觉醒道具`, 160),
        heldCard.x + 34,
        heldCard.y + 23
      );
      ctx.restore();
    }

    // 右侧：限界突破双属性 & 被动属性技能进阶卡
    const ascSkill = getAscensionSkillDef(unit.ascensionSkillId);
    if (unit.pendingAscensionChoices && unit.pendingAscensionChoices.length === 3) {
      strokeRoundRect(
        ctx,
        ascCard.x - 2,
        ascCard.y - 2,
        ascCard.w + 4,
        ascCard.h + 4,
        12,
        3,
        `rgba(168, 85, 247, ${(0.45 + pulse * 0.45).toFixed(2)})`
      );
      fillRoundRect(ctx, ascCard.x, ascCard.y, ascCard.w, ascCard.h, 10, "#A855F7", 3.2);
      ctx.save();
      ctx.font = font(900, 12);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.white;
      ctx.fillText("突破进阶", ascCard.x + ascCard.w / 2, ascCard.y + 15);
      ctx.font = font(800, 10.5);
      ctx.fillStyle = "#FEF08A";
      ctx.fillText("双属性 3 选 1", ascCard.x + ascCard.w / 2, ascCard.y + 31);
      ctx.restore();
      hits.ascensionButton = ascCard;
    } else if (ascSkill) {
      const ascColor = POKEMON_TYPE_COLORS[ascSkill.type];
      fillRoundRect(ctx, ascCard.x, ascCard.y, ascCard.w, ascCard.h, 10, COLORS.card, 2.4, ascColor);
      ctx.save();
      ctx.fillStyle = ascColor;
      ctx.fillRect(ascCard.x + 6, ascCard.y + 7, 30, 13);
      ctx.font = font(900, 9.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.white;
      ctx.fillText(POKEMON_TYPE_LABELS[ascSkill.type], ascCard.x + 21, ascCard.y + 13.5);
      ctx.textAlign = "left";
      ctx.font = font(900, 10.5);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, ascSkill.name, 70), ascCard.x + 40, ascCard.y + 14);
      ctx.font = font(700, 9.5);
      ctx.fillStyle = "#64748B";
      ctx.fillText(ASCENSION_TRIGGER_LABELS[ascSkill.trigger], ascCard.x + 7, ascCard.y + 31);
      ctx.restore();
    } else {
      fillRoundRect(ctx, ascCard.x, ascCard.y, ascCard.w, ascCard.h, 10, "#F2E5C6", 2.2, "#D0BB94");
      ctx.save();
      ctx.font = font(700, 10);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#9A805B";
      ctx.fillText(`Lv.${unitLimitLv} 突破`, ascCard.x + ascCard.w / 2, ascCard.y + 16);
      ctx.fillText("双属性进阶", ascCard.x + ascCard.w / 2, ascCard.y + 31);
      ctx.restore();
    }
    if (hoveredTarget?.kind === "held_item") {
      strokeRoundRect(ctx, heldCard.x - 1, heldCard.y - 1, heldCard.w + 2, heldCard.h + 2, 10, 2.5, "#F5B82E");
    } else if (hoveredTarget?.kind === "ascension") {
      strokeRoundRect(ctx, ascCard.x - 1, ascCard.y - 1, ascCard.w + 2, ascCard.h + 2, 10, 2.5, "#F5B82E");
    }

    // ---- D. 吞噬融合 ----
    drawSectionDivider(ctx, ox, oy, "吞噬融合", 408);

    if (isEgg) {
      const hintBox = rectAt(ox, oy, 14, 412, 324, 56);
      fillRoundRect(ctx, hintBox.x, hintBox.y, hintBox.w, hintBox.h, 12, "#FEF9C3", 0);
      ctx.save();
      ctx.setLineDash([6, 4]);
      strokeRoundRect(ctx, hintBox.x, hintBox.y, hintBox.w, hintBox.h, 12, 2.3, "#CA8A04");
      ctx.restore();
      const midX = hintBox.x + hintBox.w / 2;
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font(900, 13);
      ctx.fillStyle = "#92400E";
      ctx.fillText("神秘蛋正在孵化中", midX, hintBox.y + 20);
      ctx.font = font(600, 11);
      ctx.fillStyle = "#A16207";
      ctx.fillText("破壳成为 ★6V 伙伴后即可参与吞噬与战斗", midX, hintBox.y + 39);
      ctx.restore();
      hits.absorbButton = null;
      hits.setTargetButton = null;
    } else if (!preview || !pair) {
      const feeder = options.feeder ?? null;
      const feederIsSelf = feeder !== null && feeder.instanceId === unit.instanceId;
      const hasOtherFeeder = feeder !== null && !feederIsSelf && feeder.alive;
      const hintBox = rectAt(ox, oy, 14, 412, 324, 46);
      fillRoundRect(ctx, hintBox.x, hintBox.y, hintBox.w, hintBox.h, 12, COLORS.cardSoft, 0);
      ctx.save();
      ctx.setLineDash([6, 4]);
      strokeRoundRect(ctx, hintBox.x, hintBox.y, hintBox.w, hintBox.h, 12, 2.3, "#C9B185");
      ctx.restore();
      const midX = hintBox.x + hintBox.w / 2;
      let hintTitle: string;
      let hintSub: string;
      if (feederIsSelf) {
        hintTitle = "已选为祭品 · 请点选目标宝可梦";
        hintSub = `祭品的刻印将写入目标，同属性额外 +${activeSameBonusPct}% 进度`;
      } else if (hasOtherFeeder) {
        hintTitle = `祭品「${getCurrentEvolutionForm(feeder).name}」已就绪`;
        hintSub = "点下方按钮或直接点选本卡，作为吞噬目标";
      } else {
        hintTitle = "先点选祭品，再点选目标宝可梦";
        hintSub =
          options.absorbMode === "replace_or_overflow"
            ? "目标刻印槽已满：可替换槽位或转化为额外 LV"
            : `同属性吞噬额外 +${activeSameBonusPct}% 进度加成`;
      }
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font(800, 12.5);
      ctx.fillStyle = COLORS.inkSoft;
      ctx.fillText(fitText(ctx, hintTitle, hintBox.w - 24), midX, hintBox.y + 16);
      ctx.font = font(600, 11);
      ctx.fillStyle = "#9A805B";
      ctx.fillText(fitText(ctx, hintSub, hintBox.w - 24), midX, hintBox.y + 33);
      ctx.restore();

      // 「以此为祭品吞噬」/「设为目标并吞噬」+「放生 +X 币」按钮
      if (unit.alive && !feederIsSelf) {
        const showRelease = !hasOtherFeeder && options.releaseGold != null;
        const absorbW = showRelease ? 214 : 324;
        const absorbRect: HudRect = { x: ox + 14, y: oy + 462, w: absorbW, h: 30 };
        const lockedAsFeeder = !hasOtherFeeder && options.isLocked === true;
        const label = hasOtherFeeder
          ? "设为目标并吞噬"
          : lockedAsFeeder
            ? "已锁定（禁祭品）"
            : "以此为祭品吞噬";
        fillRoundRect(
          ctx,
          absorbRect.x,
          absorbRect.y + 3,
          absorbRect.w,
          absorbRect.h,
          17,
          "rgba(27, 18, 24, 0.22)"
        );
        fillRoundRect(
          ctx,
          absorbRect.x,
          absorbRect.y,
          absorbRect.w,
          absorbRect.h,
          17,
          lockedAsFeeder ? "#D6CBB8" : COLORS.gold,
          3.6,
          lockedAsFeeder ? "#7D6F5C" : OUTLINE
        );
        if (!lockedAsFeeder) {
          fillRoundRect(
            ctx,
            absorbRect.x + 10,
            absorbRect.y + 5,
            absorbRect.w - 20,
            10,
            5,
            "rgba(255, 252, 232, 0.55)"
          );
        }
        outlinedText(
          ctx,
          label,
          absorbRect.x + absorbRect.w / 2,
          absorbRect.y + absorbRect.h / 2 + 1,
          font(900, showRelease ? 13 : 15.5),
          lockedAsFeeder ? "#7D6F5C" : COLORS.ink,
          "rgba(255, 252, 232, 0.6)",
          0
        );
        hits.absorbButton = absorbRect;
        if (hasOtherFeeder) {
          hits.setTargetButton = absorbRect;
        }

        if (showRelease) {
          const releaseRect: HudRect = { x: ox + 234, y: oy + 462, w: 104, h: 30 };
          const canRel = options.canRelease === true;
          fillRoundRect(
            ctx,
            releaseRect.x,
            releaseRect.y,
            releaseRect.w,
            releaseRect.h,
            12,
            canRel ? "#FEE2E2" : "#E5DBC8",
            3,
            canRel ? "#991B1B" : "#8C7D68"
          );
          ctx.save();
          ctx.font = font(900, 11.5);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = canRel ? "#991B1B" : "#7D6F5C";
          ctx.fillText(
            fitText(ctx, `放生+${options.releaseGold}币`, releaseRect.w - 10),
            releaseRect.x + releaseRect.w / 2,
            releaseRect.y + releaseRect.h / 2 + 0.5
          );
          ctx.restore();
          hits.releaseButton = releaseRect;
        }
      }
    } else {
      // 祭品 / 目标 胶囊
      const feederChip = rectAt(ox, oy, 14, 412, 134, 20);
      const targetChip = rectAt(ox, oy, 204, 412, 134, 20);
      fillRoundRect(ctx, feederChip.x, feederChip.y, feederChip.w, feederChip.h, 11, ELEMENT_PASTEL[pair.feeder.element], 2.6, "#4A3428");
      fillRoundRect(ctx, targetChip.x, targetChip.y, targetChip.w, targetChip.h, 11, ELEMENT_PASTEL[pair.target.element], 2.6, "#4A3428");
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font(800, 11);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, `祭品 · ${preview.feederName}`, 122), feederChip.x + feederChip.w / 2, feederChip.y + 10.5);
      ctx.fillText(fitText(ctx, `目标 · ${preview.targetName}`, 122), targetChip.x + targetChip.w / 2, targetChip.y + 10.5);
      ctx.restore();
      // 中间箭头
      const arrowY = oy + 422;
      ctx.save();
      ctx.strokeStyle = COLORS.inkMuted;
      ctx.fillStyle = COLORS.inkMuted;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(ox + 157, arrowY);
      ctx.lineTo(ox + 189, arrowY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox + 186, arrowY - 6);
      ctx.lineTo(ox + 196, arrowY);
      ctx.lineTo(ox + 186, arrowY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 第一行预览
      const line1 = `进度 +${formatGain(preview.rawGain)}${preview.sameElement ? `（同属性+${preview.sameElementBonusPct}%）` : ""} → Absorb LV +${preview.baseLvGain}`;
      ctx.save();
      ctx.font = font(800, 11.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = preview.sameElement ? "#B45309" : "#4A3428";
      ctx.fillText(fitText(ctx, line1, 316), ox + 18, oy + 444);
      ctx.restore();

      // 第二行结果预览
      const selSlot =
        preview.mode === "replace_or_overflow" &&
        options.selectedReplaceSlotIndex != null &&
        options.selectedReplaceSlotIndex >= 0 &&
        options.selectedReplaceSlotIndex < pair.target.imprints.length
          ? options.selectedReplaceSlotIndex
          : null;
      let line2: string;
      let line2Color: string;
      if (preview.mode === "upgrade") {
        line2 = `刻印「${preview.skillName}」Lv.${preview.existingLevel ?? 1} → Lv.${(preview.existingLevel ?? 1) + 1}`;
        line2Color = COLORS.greenDark;
      } else if (preview.mode === "equip") {
        line2 = `直接刻印「${preview.skillName}」Lv.1，占用空槽位`;
        line2Color = COLORS.greenDark;
      } else if (preview.mode === "max_overflow") {
        line2 = `「${preview.skillName}」已满级(MAX) · 溢出转化 +${preview.gain} LV`;
        line2Color = "#B45309";
      } else if (selSlot !== null) {
        const oldImp = pair.target.imprints[selSlot];
        const oldName = IMPRINT_SKILLS[oldImp.skillId]?.name ?? "刻印";
        line2 = `将替换槽${selSlot + 1}「${oldName}」→「${preview.skillName} Lv.1」`;
        line2Color = "#B91C1C";
      } else {
        line2 = `槽位已满：先点选 1~${pair.target.imprints.length} 预览替换，或直接转化 +${preview.gain} LV`;
        line2Color = "#B91C1C";
      }
      ctx.save();
      ctx.font = font(800, 11.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = line2Color;
      ctx.fillText(fitText(ctx, line2, 316), ox + 18, oy + 460);
      ctx.restore();

      // 按钮区
      const btnY = oy + 466;
      const btnH = 30;
      if (preview.mode === "upgrade" || preview.mode === "equip" || preview.mode === "max_overflow") {
        // 确认吞噬（MAX 溢出也走单步安全确认）
        const confirmRect: HudRect = { x: ox + 14, y: btnY, w: 220, h: btnH };
        fillRoundRect(ctx, confirmRect.x, confirmRect.y + 3, confirmRect.w, confirmRect.h, 17, "rgba(27, 18, 24, 0.25)");
        fillRoundRect(ctx, confirmRect.x, confirmRect.y, confirmRect.w, confirmRect.h, 17, COLORS.gold, 3.8);
        fillRoundRect(ctx, confirmRect.x + 10, confirmRect.y + 5, confirmRect.w - 20, 11, 5.5, "rgba(255, 252, 232, 0.55)");
        ctx.save();
        ctx.font = font(900, 15);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        ctx.fillText(
          preview.mode === "max_overflow" ? `转化 +${preview.gain} LV` : "确认吞噬",
          confirmRect.x + confirmRect.w / 2,
          confirmRect.y + confirmRect.h / 2 + 1
        );
        ctx.restore();
        hits.confirmAbsorb = confirmRect;
        hits.absorbButton = confirmRect;

        // 取消
        const cancelRect: HudRect = { x: ox + 242, y: btnY, w: 96, h: btnH };
        fillRoundRect(ctx, cancelRect.x, cancelRect.y, cancelRect.w, cancelRect.h, 17, "#EFE0C2", 3.2, "#6B4A2F");
        ctx.save();
        ctx.font = font(800, 13);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.inkSoft;
        ctx.fillText("取消", cancelRect.x + cancelRect.w / 2, cancelRect.y + cancelRect.h / 2 + 0.5);
        ctx.restore();
        hits.cancelAbsorb = cancelRect;
      } else {
        // 槽位替换按钮 1..N（两步确认：先选中预览，再点确认替换）
        const slotCount = pair.target.imprints.length;
        for (let i = 0; i < slotCount; i += 1) {
          const isPicked = selSlot === i;
          const slotRect: HudRect = { x: ox + 14 + i * 31, y: btnY, w: 28, h: btnH };
          fillRoundRect(
            ctx,
            slotRect.x,
            slotRect.y,
            slotRect.w,
            slotRect.h,
            10,
            isPicked ? "#EF4444" : COLORS.gold,
            3.2
          );
          ctx.save();
          ctx.font = font(900, 14);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isPicked ? "#FFFDF5" : COLORS.ink;
          ctx.fillText(String(i + 1), slotRect.x + slotRect.w / 2, slotRect.y + slotRect.h / 2 + 1);
          ctx.restore();
          hits.replaceSlots.push({ slotIndex: i, rect: slotRect });
        }
        // 已选槽位则显示「确认替换」；否则显示「转化 +X LV」
        const actionRect: HudRect = { x: ox + 174, y: btnY, w: 104, h: btnH };
        if (selSlot !== null) {
          fillRoundRect(ctx, actionRect.x, actionRect.y, actionRect.w, actionRect.h, 12, "#FCA5A5", 3.2, "#991B1B");
          ctx.save();
          ctx.font = font(900, 12.5);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#7F1D1D";
          ctx.fillText(`确认替槽${selSlot + 1}`, actionRect.x + actionRect.w / 2, actionRect.y + actionRect.h / 2 + 0.6);
          ctx.restore();
          hits.confirmAbsorb = actionRect;
        } else {
          fillRoundRect(ctx, actionRect.x, actionRect.y, actionRect.w, actionRect.h, 12, "#FFE08A", 3.2, "#8A5A12");
          ctx.save();
          ctx.font = font(900, 12.5);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#5B3A09";
          ctx.fillText(fitText(ctx, `转化 +${preview.gain} LV`, actionRect.w - 14), actionRect.x + actionRect.w / 2, actionRect.y + actionRect.h / 2 + 0.6);
          ctx.restore();
          hits.convertOverflow = actionRect;
        }

        // 取消
        const cancelRect: HudRect = { x: ox + 284, y: btnY, w: 54, h: btnH };
        fillRoundRect(ctx, cancelRect.x, cancelRect.y, cancelRect.w, cancelRect.h, 12, "#EFE0C2", 3, "#6B4A2F");
        ctx.save();
        ctx.font = font(800, 12.5);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.inkSoft;
        ctx.fillText("取消", cancelRect.x + cancelRect.w / 2, cancelRect.y + cancelRect.h / 2 + 0.6);
        ctx.restore();
        hits.cancelAbsorb = cancelRect;
      }
    }

    drawDrawerTitle(ctx, ox, oy, w, "宝可梦详情");
  } finally {
    ctx.restore();
  }

  return hits;
}

// ---------------------------------------------------------------------------
// 4. Lv.30 携带道具三选一觉醒弹窗
// ---------------------------------------------------------------------------

export interface HeldItemModalOptions {
  /** 触发觉醒的宝可梦 */
  unit: UnitInstance;
  /** 3 个候选道具（来自 UnitInstance.pendingHeldItemChoices） */
  choices: readonly HeldItemId[];
  assets?: LoadedAssetStore | null;
  /** 当前悬停 / 高亮的道具（可选，纯视觉） */
  hoveredItemId?: HeldItemId | null;
  /** 可选：该单位稀有度对应的动态觉醒等级（缺省取 AWAKENING_ABSORB_LV） */
  awakeningLv?: number;
  timeSec?: number;
}

/** 单张携带道具选择卡的命中矩形（`drawHeldItemModal` 的返回元素） */
export interface HeldItemModalHitBox {
  itemId: HeldItemId;
  rect: HudRect;
}

export type HeldItemChoiceHit = HeldItemModalHitBox;

export interface HeldItemModalHitRects {
  /** 全屏遮罩（可拦截点击穿透） */
  backdrop: HudRect;
  modal: HudRect;
  items: HeldItemChoiceHit[];
}

/** 优先绘制 `assets` 中的原版携带道具像素图；缺失 / 未加载时返回 false（回退旧 drawHeldItemIcon） */
function tryDrawHeldItemSprite(
  ctx: Ctx,
  assets: LoadedAssetStore | null,
  item: HeldItemDef,
  cx: number,
  cy: number,
  size: number
): boolean {
  if (!assets) {
    return false;
  }
  const key = `icon_item_${item.id}`;
  const entry = assets.getEntry(key);
  const image = assets.getImage(key);
  if (!entry || !image) {
    return false;
  }
  const drawX = cx + size * ((entry.anchorX ?? 0.5) - 0.5);
  const drawY = cy + size * ((entry.anchorY ?? 0.5) - 0.5);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawSprite(ctx, assets, key, drawX, drawY, { width: size, height: size });
  ctx.restore();
  return true;
}

/** 绘制 10 种携带道具的赛璐璐小图标（设计坐标约 ±18） */
function drawHeldItemIcon(ctx: Ctx, item: HeldItemDef, cx: number, cy: number, r: number): void {
  const s = r / 18;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const outline = (lw: number): void => {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  };

  switch (item.id) {
    case "life_orb": {
      fillCircle(ctx, 0, 0, 15, "#EC4899", 3.2);
      ellipsePath(ctx, 0, 1, 9, 9);
      ctx.fillStyle = "#A21CAF";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 1, 9, Math.PI * 1.05, Math.PI * 1.7);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "rgba(255, 253, 245, 0.85)";
      ctx.stroke();
      fillCircle(ctx, -7, -7, 3.2, "rgba(255, 253, 245, 0.9)", 0);
      drawSparkle(ctx, 13, -13, 4, "#F9A8D4", 0.95);
      break;
    }
    case "leftovers": {
      // 苹果核 / 吃剩的苹果
      fillCircle(ctx, 0, 3, 13.5, "#F87171", 3.2);
      ellipsePath(ctx, 4, 6, 4.2, 6.2);
      ctx.fillStyle = "rgba(254, 202, 202, 0.65)";
      ctx.fill();
      // 缺口
      ctx.beginPath();
      ctx.moveTo(7, -9);
      ctx.quadraticCurveTo(15, -6, 14, 3);
      ctx.quadraticCurveTo(10, -1, 9, -8);
      ctx.closePath();
      ctx.fillStyle = "#FFFDF5";
      ctx.fill();
      outline(2.4);
      // 果梗 + 叶子
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.quadraticCurveTo(1, -15, 4, -17);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = "#78350F";
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(9, -13, 6.5, 3.2, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = "#22C55E";
      ctx.fill();
      outline(2.2);
      fillCircle(ctx, -5, -3, 2.6, "rgba(255, 253, 245, 0.85)", 0);
      break;
    }
    case "choice_scarf": {
      // 飘动的围巾
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.quadraticCurveTo(-4, -13, 6, -6);
      ctx.quadraticCurveTo(14, -1, 17, -8);
      ctx.lineTo(17, 2);
      ctx.quadraticCurveTo(11, 8, 4, 3);
      ctx.quadraticCurveTo(-5, -3, -16, 4);
      ctx.closePath();
      ctx.fillStyle = "#E0432F";
      ctx.fill();
      outline(3);
      // 白色条纹
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(-10, 2);
      ctx.moveTo(2, -6);
      ctx.lineTo(0, 2);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "#FFF6E0";
      ctx.stroke();
      // 垂下的飘带
      ctx.beginPath();
      ctx.moveTo(2, 1);
      ctx.lineTo(-4, 15);
      ctx.lineTo(6, 13);
      ctx.lineTo(7, 2);
      ctx.closePath();
      ctx.fillStyle = "#C4301F";
      ctx.fill();
      outline(2.6);
      break;
    }
    case "scope_lens": {
      fillCircle(ctx, 0, 0, 14, "#FFF6E0", 3.2);
      fillCircle(ctx, 0, 0, 9, "#60A5FA", 2.4);
      fillCircle(ctx, 0, 0, 4, "#1D4ED8", 0);
      // 十字准星
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(15, 0);
      ctx.moveTo(0, -15);
      ctx.lineTo(0, 15);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = "#DC2626";
      ctx.stroke();
      fillCircle(ctx, -4, -4, 2.2, "rgba(255, 253, 245, 0.9)", 0);
      break;
    }
    case "focus_sash": {
      // 头带 / 气势披带
      ctx.beginPath();
      ctx.moveTo(-17, -4);
      ctx.quadraticCurveTo(0, -11, 17, -4);
      ctx.lineTo(17, 5);
      ctx.quadraticCurveTo(0, -2, -17, 5);
      ctx.closePath();
      ctx.fillStyle = "#3B82F6";
      ctx.fill();
      outline(3);
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(-1, 2);
      ctx.moveTo(8, -6);
      ctx.lineTo(11, 2);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "#FFF6E0";
      ctx.stroke();
      // 飘带
      ctx.beginPath();
      ctx.moveTo(14, 1);
      ctx.lineTo(17, 15);
      ctx.lineTo(9, 13);
      ctx.lineTo(8, 2);
      ctx.closePath();
      ctx.fillStyle = "#2563EB";
      ctx.fill();
      outline(2.6);
      fillCircle(ctx, -11, -1, 2.2, "rgba(255, 253, 245, 0.8)", 0);
      break;
    }
    case "charcoal": {
      ctx.beginPath();
      ctx.moveTo(-16, 6);
      ctx.lineTo(-9, -8);
      ctx.lineTo(3, -11);
      ctx.lineTo(10, -1);
      ctx.lineTo(4, 12);
      ctx.lineTo(-10, 13);
      ctx.closePath();
      ctx.fillStyle = "#374151";
      ctx.fill();
      outline(3);
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(11, -15);
      ctx.lineTo(17, -5);
      ctx.lineTo(8, 1);
      ctx.closePath();
      ctx.fillStyle = "#4B5563";
      ctx.fill();
      outline(2.6);
      // 余烬
      fillCircle(ctx, -4, 2, 2.6, "#FB923C", 0);
      fillCircle(ctx, 9, -7, 2, "#FBBF24", 0);
      drawSparkle(ctx, -12, -10, 3.5, "#FDBA74", 0.9);
      break;
    }
    case "mystic_water": {
      ctx.beginPath();
      ctx.moveTo(0, -17);
      ctx.bezierCurveTo(7, -7, 14, 0, 14, 6);
      ctx.bezierCurveTo(14, 14, 8, 17, 0, 17);
      ctx.bezierCurveTo(-8, 17, -14, 14, -14, 6);
      ctx.bezierCurveTo(-14, 0, -7, -7, 0, -17);
      ctx.closePath();
      ctx.fillStyle = "#3B9EFF";
      ctx.fill();
      outline(3);
      ctx.beginPath();
      ctx.ellipse(-5, 6, 3, 5.4, 0.15, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 253, 245, 0.85)";
      ctx.fill();
      fillCircle(ctx, 5, 10, 1.8, "rgba(255, 253, 245, 0.75)", 0);
      break;
    }
    case "miracle_seed": {
      // 嫩芽 + 种子
      ellipsePath(ctx, 0, 7, 11, 9);
      ctx.fillStyle = "#B45309";
      ctx.fill();
      outline(2.8);
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.quadraticCurveTo(0, -9, 0, -10);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = "#15803D";
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-8, -12, 7.5, 4, 0.45, 0, Math.PI * 2);
      ctx.fillStyle = "#4ADE80";
      ctx.fill();
      outline(2.4);
      ctx.beginPath();
      ctx.ellipse(8, -12, 7.5, 4, -0.45, 0, Math.PI * 2);
      ctx.fillStyle = "#22C55E";
      ctx.fill();
      outline(2.4);
      fillCircle(ctx, -4, 6, 2, "rgba(255, 253, 245, 0.55)", 0);
      break;
    }
    case "magnet": {
      // U 形磁铁
      ctx.beginPath();
      ctx.arc(0, -1, 11, 0, Math.PI, false);
      ctx.lineTo(11, 2);
      ctx.arc(0, 2, 11, 0, Math.PI, true);
      ctx.lineTo(-11, -1);
      ctx.arc(0, -1, 11, Math.PI, 0, true);
      // 简化为粗弧 + 两端
      ctx.beginPath();
      ctx.arc(0, 0, 11, Math.PI, 0, false);
      ctx.lineWidth = 8;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 11, Math.PI, 0, false);
      ctx.lineWidth = 4.4;
      ctx.strokeStyle = "#E0432F";
      ctx.stroke();
      // 两端磁极
      fillRoundRect(ctx, -15, 0, 8.4, 10, 2.4, "#E5E7EB", 2.8);
      fillRoundRect(ctx, 6.6, 0, 8.4, 10, 2.4, "#E5E7EB", 2.8);
      // 磁力线
      drawSparkle(ctx, 0, -14, 4, "#FFF6E0", 0.9);
      break;
    }
    case "twisted_spoon": {
      // 弯曲汤匙
      ctx.beginPath();
      ctx.moveTo(-13, 16);
      ctx.bezierCurveTo(-7, 8, -4, 2, 1, -3);
      ctx.lineWidth = 8;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-13, 16);
      ctx.bezierCurveTo(-7, 8, -4, 2, 1, -3);
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = "#CBD5E1";
      ctx.stroke();
      ctx.save();
      ctx.translate(6, -8);
      ctx.rotate(-0.65);
      ellipsePath(ctx, 0, 0, 9.5, 6.5);
      ctx.fillStyle = "#E2E8F0";
      ctx.fill();
      outline(3);
      ellipsePath(ctx, -1.5, -1, 4.2, 2.4);
      ctx.fillStyle = "rgba(255, 253, 245, 0.85)";
      ctx.fill();
      ctx.restore();
      drawSparkle(ctx, 14, 8, 3.6, "#C4B5FD", 0.95);
      break;
    }
    case "never_melt_ice":
    case "dragon_fang":
    case "black_belt":
    case "metal_coat":
    case "black_glasses":
    case "silk_scarf": {
      const spec: Readonly<Record<"never_melt_ice" | "dragon_fang" | "black_belt" | "metal_coat" | "black_glasses" | "silk_scarf", [string, string, string]>> = {
        never_melt_ice: ["#22D3EE", "#ECFEFF", "冰"],
        dragon_fang: ["#6366F1", "#E0E7FF", "龙"],
        black_belt: ["#1F2937", "#DC2626", "带"],
        metal_coat: ["#94A3B8", "#F1F5F9", "钢"],
        black_glasses: ["#18181B", "#A855F7", "镜"],
        silk_scarf: ["#F8FAFC", "#A8A29E", "巾"],
      };
      const [bg, fg, ch] = spec[item.id];
      fillRoundRect(ctx, -14, -14, 28, 28, 6, bg, 3);
      fillRoundRect(ctx, -10, -10, 20, 20, 4, fg, 0);
      outlinedText(ctx, ch, 0, 1, font(900, 14), bg, OUTLINE, 2.4);
      break;
    }
  }
  ctx.restore();
}

function itemThemeColor(item: HeldItemDef): string {
  if (item.elementAffinity) {
    return ELEMENT_COLORS[item.elementAffinity];
  }
  return COLORS.indigo;
}

/**
 * 绘制 Lv.30 觉醒「携带道具 3 选 1」模态弹窗（完整版）。返回遮罩、弹窗与三张道具卡片的
 * 精确命中矩形；点击遮罩不建议关闭（必须选 1 件）。
 */
export function drawHeldItemModalDetailed(
  ctx: Ctx,
  options: HeldItemModalOptions
): HeldItemModalHitRects {
  const backdrop: HudRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal = { ...HELD_ITEM_MODAL_RECT };
  const items: HeldItemChoiceHit[] = [];
  const timeSec = options.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5);
  const form = getCurrentEvolutionForm(options.unit);
  const choices = options.choices.slice(0, 3);

  ctx.save();
  try {
    // 全屏半透明遮罩
    ctx.fillStyle = "rgba(22, 14, 28, 0.66)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    // 遮罩上的星点
    const stars: ReadonlyArray<readonly [number, number, number]> = [
      [120, 120, 7],
      [190, 560, 5],
      [1090, 150, 8],
      [1010, 600, 5.5],
      [340, 660, 4.5],
      [960, 70, 5],
      [860, 640, 4]
    ];
    stars.forEach(([sx, sy, sr], i) => {
      drawSparkle(ctx, sx, sy, sr, "#FFE08A", 0.35 + 0.3 * Math.sin(timeSec * 3 + i));
    });

    // 弹窗主体（像素硬描边 + 倒角 + 硬偏移阴影）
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
    ctx.fillRect(modal.x, modal.y, modal.w, 110);
    ctx.fillStyle = "rgba(245, 184, 46, 0.14)";
    ctx.fillRect(modal.x, modal.y + modal.h - 88, modal.w, 88);
    // 像素斜纹装饰
    ctx.fillStyle = "rgba(217, 147, 26, 0.12)";
    for (let i = 0; i < 5; i += 1) {
      for (let s = 0; s < 8; s += 1) {
        ctx.fillRect(modal.x + modal.w - 60 - i * 56 + s * 12, modal.y + modal.h - 16 - s * 12, 12, 12);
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

    // 标题缎带
    const ribbon = { x: modal.x + (modal.w - 470) / 2, y: modal.y - 26, w: 470, h: 58 };
    fillRoundRect(ctx, ribbon.x + 2, ribbon.y + 5, ribbon.w, ribbon.h, 20, "rgba(27, 18, 24, 0.28)");
    fillRoundRect(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, 20, COLORS.gold, 5);
    fillRoundRect(ctx, ribbon.x + 12, ribbon.y + 6, ribbon.w - 24, 14, 7, "rgba(255, 252, 232, 0.55)");
    fillCircle(ctx, ribbon.x + 22, ribbon.y + ribbon.h / 2, 5.5, COLORS.crimson, 2.2);
    fillCircle(ctx, ribbon.x + ribbon.w - 22, ribbon.y + ribbon.h / 2, 5.5, COLORS.crimson, 2.2);
    outlinedText(
      ctx,
      `Lv.${options.awakeningLv ?? AWAKENING_ABSORB_LV} 觉醒 · 携带道具 3 选 1`,
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 22),
      COLORS.ink,
      "rgba(255, 252, 232, 0.7)",
      0
    );

    // 副标题
    ctx.save();
    ctx.font = font(800, 14.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(
      fitText(ctx, `为「${form.name}」选择 1 件携带道具，选择后立即装备`, modal.w - 80),
      modal.x + modal.w / 2,
      modal.y + 58
    );
    ctx.restore();

    // 三张卡片
    const cardW = 224;
    const cardH = 276;
    const gap = 22;
    const n = Math.max(1, choices.length);
    const totalW = n * cardW + (n - 1) * gap;
    const startX = modal.x + (modal.w - totalW) / 2;
    const cardY = modal.y + 78;

    choices.forEach((itemId, i) => {
      const item = HELD_ITEMS[itemId];
      const baseRect: HudRect = {
        x: startX + i * (cardW + gap),
        y: cardY,
        w: cardW,
        h: cardH
      };
      items.push({ itemId, rect: baseRect });
      const hovered = options.hoveredItemId === itemId;
      const lift = hovered ? -8 : 0;
      const x = baseRect.x;
      const y = baseRect.y + lift;
      const theme = itemThemeColor(item);
      const affinityItem = item.elementAffinity !== undefined;
      const isSignature = affinityItem && item.elementAffinity === options.unit.element;

      // 落影（不随悬停抬起）
      fillRoundRect(ctx, baseRect.x + 2, baseRect.y + 8, cardW, cardH, 20, "rgba(27, 18, 24, 0.32)");
      if (hovered) {
        strokeRoundRect(ctx, x - 4, y - 4, cardW + 8, cardH + 8, 23, 4, `rgba(245, 184, 46, ${(0.6 + pulse * 0.35).toFixed(2)})`);
      }

      // 卡片底
      ctx.beginPath();
      roundRectPath(ctx, x, y, cardW, cardH, 20);
      ctx.fillStyle = COLORS.card;
      ctx.fill();
      // 顶部主题色块（裁剪在圆角内）
      ctx.save();
      ctx.clip();
      ctx.fillStyle = theme;
      ctx.fillRect(x, y, cardW, 86);
      ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
      ctx.fillRect(x, y, cardW, 20);
      ctx.fillStyle = "rgba(43, 30, 26, 0.16)";
      ctx.fillRect(x, y + 78, cardW, 8);
      ctx.restore();
      strokeRoundRect(ctx, x, y, cardW, cardH, 20, hovered ? 5 : 4, hovered ? COLORS.gold : OUTLINE);

      // 图标圆章
      fillCircle(ctx, x + cardW / 2, y + 44, 27, COLORS.white, 3.6);
      ctx.imageSmoothingEnabled = false;
      if (!tryDrawHeldItemSprite(ctx, options.assets ?? null, item, x + cardW / 2, y + 44, 44)) {
        drawHeldItemIcon(ctx, item, x + cardW / 2, y + 44, 18);
      }

      // 类型标签
      const tagRect = { x: x + 10, y: y + 9, w: 62, h: 20 };
      fillRoundRect(
        ctx,
        tagRect.x,
        tagRect.y,
        tagRect.w,
        tagRect.h,
        10,
        isSignature ? "rgba(245, 184, 46, 0.95)" : "rgba(27, 18, 24, 0.34)",
        0
      );
      ctx.save();
      ctx.font = font(800, 10);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = isSignature ? COLORS.ink : COLORS.white;
      ctx.fillText(
        isSignature ? "本系专属" : affinityItem ? "属性道具" : "通用道具",
        tagRect.x + tagRect.w / 2,
        tagRect.y + tagRect.h / 2 + 0.5
      );
      ctx.restore();

      // 道具名
      ctx.save();
      ctx.font = font(900, 19);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, item.name, cardW - 26), x + cardW / 2, y + 114);
      ctx.restore();

      // 名称下小饰条
      fillRoundRect(ctx, x + cardW / 2 - 24, y + 130, 48, 4, 2, theme);

      // 说明文字（自动换行居中）
      ctx.save();
      ctx.font = font(600, 13);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#5B4636";
      const lines = wrapText(ctx, item.description, cardW - 22);
      const shown = lines.slice(0, 4);
      const firstLineY = shown.length === 1 ? y + 170 : y + 158;
      shown.forEach((line, li) => {
        ctx.fillText(fitText(ctx, line, cardW - 8), x + cardW / 2, firstLineY + li * 21);
      });
      ctx.restore();

      // 机制数值摘要（底部小胶囊）
      const summaryParts: string[] = [];
      if (item.atkBonusPct !== undefined) {
        summaryParts.push(`攻击+${Math.round(item.atkBonusPct * 100)}%`);
      }
      if (item.atkSpeedBonusPct !== undefined) {
        summaryParts.push(`攻速+${Math.round(item.atkSpeedBonusPct * 100)}%`);
      }
      if (item.moveSpeedBonusPct !== undefined) {
        summaryParts.push(`移速+${Math.round(item.moveSpeedBonusPct * 100)}%`);
      }
      if (item.regenPctPerSec !== undefined) {
        summaryParts.push(`每秒回血${(item.regenPctPerSec * 100).toFixed(1)}%`);
      }
      if (item.critChanceBonus !== undefined) {
        summaryParts.push(`暴击+${Math.round(item.critChanceBonus * 100)}%`);
      }
      if (item.critMultiplier !== undefined) {
        summaryParts.push(`暴伤${Math.round(item.critMultiplier * 100)}%`);
      }
      if (item.elementSkillBonusPct !== undefined) {
        summaryParts.push(`本系刻印+${Math.round(item.elementSkillBonusPct * 100)}%`);
      }
      if (item.focusSashOnce) {
        summaryParts.push("每波免死 1 次");
      }
      if (summaryParts.length > 0) {
        const summary = summaryParts.join(" · ");
        const pill = { x: x + 12, y: y + cardH - 44, w: cardW - 24, h: 28 };
        fillRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 14, "#F7EACD", 2.4, "#D0BB94");
        ctx.save();
        ctx.font = font(800, 11);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.inkSoft;
        ctx.fillText(fitText(ctx, summary, pill.w - 14), pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.6);
        ctx.restore();
      }

      if (hovered) {
        drawSparkle(ctx, x + cardW - 18, y + 12, 8 + pulse * 2, "#FFF3B0", 0.95);
      }
    });

    // 底部提示
    ctx.save();
    ctx.font = font(700, 12.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText("点击卡片立即装备 · 携带道具不可替换，请谨慎选择", modal.x + modal.w / 2, modal.y + modal.h - 34);
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return { backdrop, modal, items };
}

// ---------------------------------------------------------------------------
// 5. 吞噬结算提示条（Toast）
// ---------------------------------------------------------------------------

export interface AbsorbToastOptions {
  timeSec?: number;
  /** 覆盖默认位置（默认位于中部战场上方，避开左右抽屉） */
  x?: number;
  y?: number;
  w?: number;
}

export interface AbsorbToastHitRects {
  /** 提示条整体矩形（可作为「点击关闭」热区） */
  toast: HudRect;
}

function describeAbsorbResult(result: AbsorptionResult): string {
  const skillName = IMPRINT_SKILLS[result.imprintSkillId]?.name ?? "刻印";
  let text: string;
  switch (result.imprintAction) {
    case "equipped":
      text = `获得刻印「${skillName}」Lv.1`;
      break;
    case "upgraded": {
      const lv =
        result.updatedTarget.imprints.find((imp) => imp.skillId === result.imprintSkillId)?.level ?? 2;
      text = `刻印「${skillName}」升至 Lv.${lv}`;
      break;
    }
    case "replaced":
      text = `刻印槽替换为「${skillName}」Lv.1`;
      break;
    case "converted_to_lv":
      text = `刻印槽已满 · 额外 Absorb LV +${result.bonusLvFromOverflow}`;
      break;
  }
  if (result.evolvedToStage !== null) {
    const form = getCurrentEvolutionForm(result.updatedTarget);
    text += ` · 进化为「${form.name}」！`;
  }
  if (result.awakenedHeldItemChoices) {
    text += " · 解锁 Lv.30 携带道具！";
  }
  return text;
}

/**
 * 绘制吞噬结算提示条（非模态，可点击关闭）。返回提示条矩形。
 */
export function drawAbsorbResultToast(
  ctx: Ctx,
  result: AbsorptionResult,
  options: AbsorbToastOptions = {}
): AbsorbToastHitRects {
  const toast: HudRect = {
    x: options.x ?? 374,
    y: options.y ?? 84,
    w: options.w ?? 530,
    h: 76
  };
  const timeSec = options.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);

  ctx.save();
  try {
    strokeRoundRect(
      ctx,
      toast.x - 3,
      toast.y - 3,
      toast.w + 6,
      toast.h + 6,
      21,
      3.5,
      `rgba(245, 184, 46, ${(0.3 + pulse * 0.45).toFixed(2)})`
    );
    pixelPanel(ctx, toast.x, toast.y, toast.w, toast.h, {
      fill: COLORS.parchmentLight,
      outlineWidth: 4,
      shadow: 5
    });

    // 左侧金章
    const emblemX = toast.x + 40;
    const emblemY = toast.y + toast.h / 2;
    fillCircle(ctx, emblemX, emblemY, 25, COLORS.gold, 4);
    starPath(ctx, emblemX, emblemY + 1, 13, 5.6, 5);
    ctx.fillStyle = COLORS.parchmentLight;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.goldDeep;
    ctx.stroke();
    drawSparkle(ctx, emblemX + 15, emblemY - 17, 6 + pulse * 1.5, "#FFF7D6", 0.95);

    // 主标题
    const sameBonus = result.sameElementBonusApplied ? "（同属性 +15%）" : "";
    const title = `吞噬成功！Absorb LV +${result.absorbLvGained}${sameBonus}`;
    ctx.save();
    ctx.font = font(900, 18);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(fitText(ctx, title, toast.w - 86), toast.x + 76, toast.y + 27);
    ctx.restore();

    // 详情行
    const detail = describeAbsorbResult(result);
    ctx.save();
    ctx.font = font(700, 12.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#5B4636";
    ctx.fillText(fitText(ctx, detail, toast.w - 86), toast.x + 76, toast.y + 51);
    ctx.restore();

    // 右上角关闭小叉
    ctx.save();
    ctx.strokeStyle = "#B79D75";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    const closeX = toast.x + toast.w - 20;
    const closeY = toast.y + 17;
    ctx.beginPath();
    ctx.moveTo(closeX - 5, closeY - 5);
    ctx.lineTo(closeX + 5, closeY + 5);
    ctx.moveTo(closeX + 5, closeY - 5);
    ctx.lineTo(closeX - 5, closeY + 5);
    ctx.stroke();
    ctx.restore();
  } finally {
    ctx.restore();
  }

  return { toast };
}

// ---------------------------------------------------------------------------
// 6. 结算 / 暂停遮罩
// ---------------------------------------------------------------------------

export type ResultOverlayKind = "victory" | "defeat" | "paused";

export interface ResultOverlayOptions {
  kind: ResultOverlayKind;
  waveNumber?: number;
  totalWaves?: number;
  /** 是否处于无尽爬塔模式（影响失败弹窗止步文案） */
  endlessMode?: boolean;
  /** 本局无尽模式下已额外通关的无尽波数 */
  endlessExtraCleared?: number;
  gold?: number;
  baseHp?: number;
  maxBaseHp?: number;
  totalSpins?: number;
  /** 主按钮文案；缺省按 kind 自动取「再来一局 / 重新挑战 / 继续战斗」 */
  primaryLabel?: string;
  /** 可选副按钮文案（传入时底部呈双按钮并排布局，如「继续无尽」+「返回大厅」） */
  secondaryLabel?: string;
  /** 覆盖标题文案 */
  title?: string;
  /** 可选副标题（如终局 MVP 播报） */
  subtitle?: string;
  /** 可选星尘结算明细（如「基础 100 × 1.35 + 首通 40 = +175 星尘」） */
  rewardDetail?: string;
  /** 可选成就解锁提示条 */
  achievementBanner?: string;
  timeSec?: number;
}

export interface ResultOverlayHitRects {
  backdrop: HudRect;
  panel: HudRect;
  primaryButton: HudRect;
  secondaryButton?: HudRect | null;
}

/**
 * 绘制胜利 / 失败 / 暂停遮罩。返回遮罩、面板与主按钮的精确命中矩形。
 */
export function drawResultOverlay(
  ctx: Ctx,
  options: ResultOverlayOptions
): ResultOverlayHitRects {
  const backdrop: HudRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const timeSec = options.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4);
  const kind = options.kind;

  const hasRewardDetail = kind !== "paused" && Boolean(options.rewardDetail);
  const hasAchievementBanner = kind !== "paused" && Boolean(options.achievementBanner);
  const panel: HudRect =
    kind === "paused"
      ? { x: 420, y: 235, w: 440, h: 250 }
      : hasRewardDetail && hasAchievementBanner
        ? { x: 360, y: 162, w: 560, h: 396 }
        : hasRewardDetail || hasAchievementBanner
          ? { x: 360, y: 176, w: 560, h: 368 }
          : { x: 360, y: 190, w: 560, h: 340 };

  const theme =
    kind === "victory"
      ? { ribbon: COLORS.gold, ribbonText: COLORS.ink }
      : kind === "defeat"
        ? { ribbon: "#57534E", ribbonText: COLORS.white }
        : { ribbon: COLORS.blue, ribbonText: COLORS.white };

  const defaultTitle =
    kind === "victory" ? "全波通关！" : kind === "defeat" ? "挑战失败" : "暂停中";
  const title = options.title ?? defaultTitle;
  const defaultLabel =
    kind === "victory" ? "再来一局" : kind === "defeat" ? "重新挑战" : "继续战斗";
  const label = options.primaryLabel ?? defaultLabel;

  const totalWaves = Math.max(1, options.totalWaves ?? WAVES.length);
  const stats: string[] = [];
  if (kind === "victory") {
    stats.push(`通关波次    ${totalWaves} / ${totalWaves}`);
    if (options.baseHp !== undefined && options.maxBaseHp !== undefined) {
      stats.push(`剩余道馆生命    ${Math.max(0, options.baseHp)} / ${options.maxBaseHp}`);
    }
    if (options.totalSpins !== undefined) {
      stats.push(`累计转动    ${options.totalSpins} 次`);
    }
    if (options.gold !== undefined) {
      stats.push(`最终宝可币    ${Math.max(0, options.gold)}`);
    }
  } else if (kind === "defeat") {
    if (options.waveNumber !== undefined) {
      if (options.endlessMode) {
        const extraCleared = Math.max(0, Math.floor(options.endlessExtraCleared ?? 0));
        stats.push(`无尽止步    第 ${options.waveNumber} 波（已通关 +${extraCleared} 无尽波）`);
      } else {
        stats.push(`止步于    第 ${options.waveNumber} / ${totalWaves} 波`);
      }
    }
    if (options.totalSpins !== undefined) {
      stats.push(`累计转动    ${options.totalSpins} 次`);
    }
    if (options.gold !== undefined) {
      stats.push(`剩余宝可币    ${Math.max(0, options.gold)}`);
    }
  }

  let primaryButton: HudRect = {
    x: panel.x + panel.w / 2 - 120,
    y: panel.y + panel.h - 84,
    w: 240,
    h: 52
  };
  let secondaryButton: HudRect | null = null;
  ctx.save();
  try {
    // 遮罩
    ctx.fillStyle =
      kind === "paused" ? "rgba(18, 14, 26, 0.56)" : "rgba(18, 12, 22, 0.66)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (kind === "paused") {
      // 暂停时四周柔和的四角星
      for (const [sx, sy, sr] of [
        [140, 130, 8],
        [1130, 160, 7],
        [180, 600, 6],
        [1100, 590, 8]
      ] as const) {
        drawSparkle(ctx, sx, sy, sr, "#FFE08A", 0.35 + 0.25 * Math.sin(timeSec * 3 + sx));
      }
    }

    // 面板（像素硬描边 + 倒角 + 硬偏移阴影）
    pixelPanel(ctx, panel.x, panel.y, panel.w, panel.h, {
      fill: COLORS.parchment,
      outlineWidth: 4,
      shadow: 6
    });
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, panel.x + 4, panel.y + 4, panel.w - 8, panel.h - 8, 16);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 253, 240, 0.72)";
    ctx.fillRect(panel.x, panel.y, panel.w, 120);
    ctx.fillStyle = "rgba(245, 184, 46, 0.15)";
    ctx.fillRect(panel.x, panel.y + panel.h - 90, panel.w, 90);
    ctx.restore();
    // 四角像素铆钉
    for (const [sx, sy] of [
      [panel.x + 24, panel.y + 24],
      [panel.x + panel.w - 24, panel.y + 24],
      [panel.x + 24, panel.y + panel.h - 24],
      [panel.x + panel.w - 24, panel.y + panel.h - 24]
    ] as const) {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(sx - 6, sy - 6, 12, 12);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
      ctx.fillStyle = PIXEL_LIGHT;
      ctx.fillRect(sx - 4, sy - 4, 2, 2);
    }

    // 标题缎带
    const ribbonW = kind === "paused" ? 250 : 340;
    const ribbon = { x: panel.x + (panel.w - ribbonW) / 2, y: panel.y - 26, w: ribbonW, h: 58 };
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: theme.ribbon,
      light: kind === "victory" ? "#FFE08A" : kind === "defeat" ? "#78716C" : "#7FB0FF",
      dark: kind === "victory" ? "#B7791F" : kind === "defeat" ? "#292524" : COLORS.blueDark,
      outlineWidth: 4,
      shadow: 4
    });
    outlinedText(
      ctx,
      title,
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 27),
      theme.ribbonText,
      kind === "victory" ? "rgba(255, 252, 232, 0.65)" : OUTLINE,
      kind === "victory" ? 0 : 4.5
    );

    // 内容
    const centerX = panel.x + panel.w / 2;
    if (kind === "paused") {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = font(800, 15);
      ctx.fillStyle = COLORS.inkSoft;
      ctx.fillText("战斗已暂停", centerX, panel.y + 84);
      ctx.font = font(600, 12.5);
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("点击下方按钮继续当前波次战斗", centerX, panel.y + 112);
      ctx.restore();
    } else {
      // 顶部装饰徽记
      const emblemY = panel.y + 80;
      if (kind === "victory") {
        drawSparkle(ctx, centerX - 92, emblemY, 8, COLORS.gold, 0.9);
        drawSparkle(ctx, centerX + 92, emblemY, 8, COLORS.gold, 0.9);
        starPath(ctx, centerX, emblemY, 21, 9, 5);
        ctx.fillStyle = COLORS.gold;
        ctx.fill();
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = OUTLINE;
        ctx.lineJoin = "round";
        ctx.stroke();
        fillCircle(ctx, centerX - 5, emblemY - 4, 3, "rgba(255, 253, 245, 0.85)", 0);
      } else {
        fillCircle(ctx, centerX, emblemY, 21, "#EFE0C2", 3.6, "#6B4A2F");
        // 裂开的精灵球
        ctx.beginPath();
        ctx.arc(centerX, emblemY, 12, Math.PI * 0.15, Math.PI * 0.95);
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = "#B91C1C";
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(centerX - 7, emblemY - 7);
        ctx.lineTo(centerX - 1, emblemY - 1);
        ctx.lineTo(centerX - 6, emblemY + 4);
        ctx.lineTo(centerX + 2, emblemY + 10);
        ctx.strokeStyle = "#6B4A2F";
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }

      // 数据行
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lineStart = hasRewardDetail ? panel.y + 120 : panel.y + 126;
      const lineStep = hasRewardDetail ? 26 : 29;
      stats.forEach((line, i) => {
        ctx.font = font(800, 15);
        ctx.fillStyle = "#4A3428";
        ctx.fillText(fitText(ctx, line, panel.w - 90), centerX, lineStart + i * lineStep);
      });
      if (hasRewardDetail && options.rewardDetail) {
        ctx.font = font(800, 12.5);
        const detailText = fitText(ctx, options.rewardDetail, panel.w - 96);
        const pillW = clamp(Math.ceil(ctx.measureText(detailText).width) + 32, 220, panel.w - 64);
        const pillH = 28;
        const pillX = Math.round(centerX - pillW / 2);
        const pillY = hasAchievementBanner ? panel.y + panel.h - 178 : panel.y + panel.h - 154;
        pixelPanel(ctx, pillX, pillY, pillW, pillH, {
          fill: "#FEF3C7",
          outline: "#D97706",
          light: "#FFFBEB",
          dark: "#F59E0B",
          outlineWidth: 2.5,
          shadow: 0
        });
        ctx.fillStyle = "#92400E";
        ctx.fillText(detailText, centerX, pillY + pillH / 2 + 1);
      }
      if (hasAchievementBanner && options.achievementBanner) {
        ctx.font = font(800, 12);
        const achText = fitText(ctx, options.achievementBanner, panel.w - 96);
        const achW = clamp(Math.ceil(ctx.measureText(achText).width) + 32, 220, panel.w - 64);
        const achH = 26;
        const achX = Math.round(centerX - achW / 2);
        const achY = hasRewardDetail ? panel.y + panel.h - 144 : panel.y + panel.h - 150;
        pixelPanel(ctx, achX, achY, achW, achH, {
          fill: "#F3E8FF",
          outline: "#7C3AED",
          light: "#FAF5FF",
          dark: "#A78BFA",
          outlineWidth: 2.5,
          shadow: 0
        });
        ctx.fillStyle = "#5B21B6";
        ctx.fillText(achText, centerX, achY + achH / 2 + 1);
      }
      const flavor =
        options.subtitle ||
        (kind === "victory"
          ? "联盟冠军诞生！调整阵容与刻印，向更高难度进发吧。"
          : kind === "defeat"
            ? "同属性吞噬 +15% 进度，试试替换槽位扭转战局！"
            : "");
      if (flavor) {
        ctx.font = font(options.subtitle ? 800 : 600, options.subtitle ? 13 : 12.5);
        ctx.fillStyle = options.subtitle ? "#B45309" : COLORS.inkMuted;
        ctx.fillText(fitText(ctx, flavor, panel.w - 64), centerX, panel.y + panel.h - 106);
      }
      ctx.restore();
    }

    // 主按钮 / 可选双按钮并排（如胜利界面：左侧「继续无尽」紫金 + 右侧「返回大厅」金色）
    if (options.secondaryLabel && kind !== "paused") {
      const btnW = 224;
      const btnH = 52;
      const gap = 20;
      const leftX = Math.round(centerX - btnW - gap / 2);
      const rightX = Math.round(centerX + gap / 2);
      const btnY = panel.y + panel.h - 80;
      primaryButton = { x: leftX, y: btnY, w: btnW, h: btnH };
      secondaryButton = { x: rightX, y: btnY, w: btnW, h: btnH };

      pixelPanel(ctx, primaryButton.x, primaryButton.y, primaryButton.w, primaryButton.h, {
        fill: "#7C3AED",
        light: "#C4B5FD",
        dark: "#4C1D95",
        outlineWidth: 4,
        shadow: 4,
      });
      ctx.save();
      ctx.font = font(900, 15.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFDF5";
      ctx.fillText(
        fitText(ctx, label, primaryButton.w - 24),
        primaryButton.x + primaryButton.w / 2,
        primaryButton.y + primaryButton.h / 2 + 1,
      );
      ctx.restore();

      pixelPanel(ctx, secondaryButton.x, secondaryButton.y, secondaryButton.w, secondaryButton.h, {
        fill: COLORS.gold,
        light: "#FFE08A",
        dark: "#B7791F",
        outlineWidth: 4,
        shadow: 4,
      });
      ctx.save();
      ctx.font = font(900, 15.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(
        fitText(ctx, options.secondaryLabel, secondaryButton.w - 24),
        secondaryButton.x + secondaryButton.w / 2,
        secondaryButton.y + secondaryButton.h / 2 + 1,
      );
      ctx.restore();
    } else {
      const maxBtnW = panel.w - 64;
      ctx.save();
      ctx.font = font(900, 19);
      const labelWidth = ctx.measureText(label).width;
      let labelFontSize = 19;
      let buttonW = clamp(Math.ceil(labelWidth) + 104, 240, maxBtnW);
      if (labelWidth > buttonW - 96) {
        // 极长文案：依次收紧字号，仍保证整句完整不截断
        labelFontSize = 15;
        ctx.font = font(900, labelFontSize);
        buttonW = clamp(Math.ceil(ctx.measureText(label).width) + 96, 240, maxBtnW);
      }
      ctx.restore();
      const button: HudRect = {
        x: centerX - buttonW / 2,
        y: panel.y + panel.h - 84,
        w: buttonW,
        h: 52
      };
      primaryButton = button;
      strokeRoundRect(
        ctx,
        button.x - 4,
        button.y - 4,
        button.w + 8,
        button.h + 8,
        31,
        3.5,
        `rgba(245, 184, 46, ${(0.3 + pulse * 0.4).toFixed(2)})`
      );
      fillRoundRect(ctx, button.x, button.y + 4, button.w, button.h, 26, "rgba(27, 18, 24, 0.28)");
      fillRoundRect(ctx, button.x, button.y, button.w, button.h, 26, COLORS.gold, 4.6);
      fillRoundRect(ctx, button.x + 12, button.y + 6, button.w - 24, 14, 7, "rgba(255, 252, 232, 0.55)");
      fillRoundRect(ctx, button.x + 16, button.y + button.h - 12, button.w - 32, 6, 3, "rgba(183, 121, 31, 0.4)");
      ctx.save();
      ctx.font = font(900, labelFontSize);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(fitText(ctx, label, button.w - 88), button.x + button.w / 2, button.y + button.h / 2 + 1);
      ctx.restore();
      drawSparkle(ctx, button.x + 24, button.y + 14, 6 + pulse * 1.5, "#FFF7D6", 0.95);
      drawSparkle(ctx, button.x + button.w - 24, button.y + 15, 5 + pulse, "#FFF7D6", 0.85);
    }
  } finally {
    ctx.restore();
  }

  return {
    backdrop,
    panel,
    primaryButton,
    secondaryButton
  };
}

// ---------------------------------------------------------------------------
// 命中测试工具
// ---------------------------------------------------------------------------

/** 点是否落在矩形内（逻辑坐标，含边界） */
export function isPointInHudRect(rect: HudRect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/** 从阵容命中结果中找出被点击的宝可梦实例 ID */
export function hitTestRosterCard(
  hit: RosterHitRects,
  x: number,
  y: number
): string | null {
  for (const card of hit.cards) {
    if (isPointInHudRect(card.rect, x, y)) {
      return card.unitId;
    }
  }
  return null;
}

/** 从道具三选一命中结果中找出被点击的道具 ID */
export function hitTestHeldItemChoice(
  hit: HeldItemModalHitRects,
  x: number,
  y: number
): HeldItemId | null {
  for (const item of hit.items) {
    if (isPointInHudRect(item.rect, x, y)) {
      return item.itemId;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 任务卡 C05b 主出入口（供 C05c main.ts 直接调用）
// ---------------------------------------------------------------------------

/** `drawTopHud` 的信息入参（即 HudTopOptions：波次 / 标题 / Boss / 宝可币 / 道馆生命 / 阶段 / 静音…） */
export type TopHudInfo = HudTopOptions;

/**
 * 顶部状态栏（任务卡 C05b 签名）：显示 `波次 X/10（标题 / Boss 标记）`、宝可币、
 * 道馆生命，以及右上角「暂停 / 静音 / 重开」按钮命中区。
 * `store` 预留给未来正式 UI 贴图，当前全部为矢量绘制。
 */
export function drawTopHud(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  info: TopHudInfo
): TopHudHitBoxes {
  void store;
  return drawHudTopBar(ctx, info);
}

/** `drawUnitInspector` 的可选扩展参数（祭品 / 目标 / 资源 / 时间 / 原点微调） */
export interface InspectorExtras {
  /** 已选为祭品的宝可梦；提供后按引擎公式实时预览吞噬结果 */
  feeder?: UnitInstance | null;
  /** 显式指定吞噬目标；省略时若 unit 与 feeder 不同则自动以 unit 为目标 */
  target?: UnitInstance | null;
  /** 动态同属性吞噬加成比例（例如 0.25 表示 +25%） */
  sameElementBonus?: number;
  /** 动态觉醒 Absorb LV 阈值（例如 20 / 30） */
  awakeningLv?: number;
  isLocked?: boolean;
  releaseGold?: number | null;
  canRelease?: boolean;
  selectedReplaceSlotIndex?: number | null;
  /** 当前鼠标悬停的详情区目标 */
  hoveredTarget?: InspectorHoverTarget | null;
  /** 资源仓库（`store` 为 null 时的兜底） */
  assets?: LoadedAssetStore | null;
  timeSec?: number;
  originX?: number;
  originY?: number;
}

/** `drawUnitInspector` 的返回值（与 UnitDetailHitRects 相同，含 absorbButton / setTargetButton） */
export type InspectorHitBoxes = UnitDetailHitRects;

/**
 * 宝可梦详情 / 吞噬面板（任务卡 C05b 签名）：
 * 显示当前进化形态名称、属性 / 稀有度 / 定位标签、Absorb LV 与小数进度条、
 * 进化阶段星标、1~5 个刻印槽（技能名 + Lv.1..5 / 空槽虚线）、携带道具，
 * 以及吞噬区的 `absorbButton`（「以此为祭品吞噬」/「确认吞噬」）与 `setTargetButton`。
 *
 * 交互流程（供 C05c 参考）：
 * 1) 无祭品时点击 `absorbButton` → 把 `unit` 记为祭品；
 * 2) 选中祭品后，点击另一只宝可梦的 `absorbButton`（即 `setTargetButton`）→ 将其设为目标并吞噬；
 * 3) 若同时传入 `extras.feeder`，面板会用引擎规则实时计算 `absorbMode`
 *    （upgrade / equip / replace_or_overflow）并给出对应按钮（confirmAbsorb / replaceSlots / convertOverflow）。
 */
export function drawUnitInspector(
  ctx: Ctx,
  store: LoadedAssetStore | null,
  unit: UnitInstance | null,
  absorbMode: AbsorbMode = "none",
  extras: InspectorExtras = {}
): InspectorHitBoxes {
  return drawUnitDetailPanel(ctx, {
    unit,
    feeder: extras.feeder ?? null,
    target: extras.target ?? null,
    absorbMode,
    sameElementBonus: extras.sameElementBonus,
    awakeningLv: extras.awakeningLv,
    isLocked: extras.isLocked,
    releaseGold: extras.releaseGold,
    canRelease: extras.canRelease,
    selectedReplaceSlotIndex: extras.selectedReplaceSlotIndex,
    hoveredTarget: extras.hoveredTarget ?? null,
    assets: store ?? extras.assets ?? null,
    timeSec: extras.timeSec,
    originX: extras.originX,
    originY: extras.originY
  });
}

/** `drawHeldItemModal` 的可选参数 */
export interface HeldItemModalCallOptions {
  assets?: LoadedAssetStore | null;
  hoveredItemId?: HeldItemId | null;
  timeSec?: number;
}

/**
 * Lv.30 觉醒「携带道具 3 选 1」弹窗（任务卡 C05b 签名）：
 * 绘制居中半透明遮罩 + 3 张宝可梦赛璐璐风道具选择卡，返回每张卡的 `{ itemId, rect }` 命中矩形。
 * 需要完整弹窗信息（backdrop / modal）时可改用 `drawHeldItemModalDetailed`。
 */
export function drawHeldItemModal(
  ctx: Ctx,
  unit: UnitInstance,
  choices: readonly HeldItemId[],
  options: HeldItemModalCallOptions = {}
): HeldItemModalHitBox[] {
  return drawHeldItemModalDetailed(ctx, {
    unit,
    choices,
    assets: options.assets ?? null,
    hoveredItemId: options.hoveredItemId ?? null,
    timeSec: options.timeSec
  }).items;
}

// ---------------------------------------------------------------------------
// 5. 详情面板悬停说明浮层（流派 / 阵营 / 刻印 / 携带道具 / 突破进阶）
// ---------------------------------------------------------------------------

export interface InspectorTooltipOptions {
  unit: UnitInstance;
  target: InspectorHoverTarget;
  anchorRect: HudRect;
  activeFactions?: readonly ActiveFactionSummary[];
  awakeningLv?: number;
  panelRightX?: number;
}

const IMPRINT_TRIGGER_LABELS: Readonly<Record<ImprintTrigger, string>> = {
  on_attack: "攻击触发",
  on_hit: "受击触发",
  on_kill: "击杀触发",
  on_battle_start: "开战光环",
  periodic: "周期触发",
};

function formatImprintNumericLine(def: ImprintSkillDef, level: number): string {
  const power = def.basePower + (Math.max(1, level) - 1) * def.perLevelPower;
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const chancePart = def.procChance < 1 ? ` · 概率 ${pct(def.procChance)}` : "";
  const durPart = def.durationSec ? ` · 持续 ${def.durationSec}s` : "";
  const radPart = def.radius ? ` · 半径 ${def.radius}px` : "";
  switch (def.effect) {
    case "burn":
      return `当前 Lv.${level}：每秒 ${Math.round(power)} 灼烧${chancePart}${durPart}`;
    case "slow":
      return `当前 Lv.${level}：减速 ${pct(power)}${chancePart}${durPart}`;
    case "stun_chain":
      return `当前 Lv.${level}：跳电 ${pct(power)} 攻${chancePart}${durPart}${radPart}`;
    case "lifesteal":
      return `当前 Lv.${level}：吸血 ${pct(power)}${chancePart}`;
    case "shield":
      return `当前 Lv.${level}：护盾 ${pct(power)} 生命${chancePart}${durPart}`;
    case "aoe_blast":
      return `当前 Lv.${level}：范围伤害 ${pct(power)} 攻${chancePart}${radPart}`;
    case "crit_boost":
      return `当前 Lv.${level}：暴击率 +${pct(power)}${chancePart}`;
    case "atk_speed_aura":
      return `当前 Lv.${level}：全队攻速 +${pct(power)}${chancePart}`;
    case "execute":
      return `当前 Lv.${level}：残血处决 +${pct(power)} 攻${chancePart}`;
  }
}

interface TooltipLine {
  text: string;
  color: string;
  bold?: boolean;
  size?: number;
  spaceBefore?: number;
}

/**
 * 纯函数像素说明浮层：悬停左侧详情面板的「流派/阵营」、「刻印」、「携带道具」
 * 或「突破进阶」时，在面板右侧紧贴弹出动态自适应高度的详细说明卡。
 */
export function drawInspectorHoverTooltip(
  ctx: Ctx,
  options: InspectorTooltipOptions
): HudRect {
  const { unit, target, anchorRect } = options;
  const isEgg = isIncubatingEgg(unit);
  const activeFactions = options.activeFactions ?? [];
  const activeAwakeningLv = getAwakeningLvForRarity(unit.rarity, options.awakeningLv);
  const unitLimitLv = getLimitBreakLvForRarity(unit.rarity);
  const boxW = 336;
  const padX = 14;
  const innerW = boxW - padX * 2;
  const boxX = Math.min(
    LOGICAL_WIDTH - boxW - 12,
    (options.panelRightX ?? UNIT_DETAIL_PANEL_RECT.x + UNIT_DETAIL_PANEL_RECT.w) + 10
  );

  let title = "";
  let accent: string = COLORS.gold;
  let badge = "";
  const lines: TooltipLine[] = [];

  const pushWrapped = (text: string, color: string, size = 11.5, bold = false, spaceBefore = 0): void => {
    ctx.save();
    ctx.font = font(bold ? 800 : 600, size);
    const wrapped = wrapText(ctx, text, innerW);
    ctx.restore();
    wrapped.forEach((line, idx) => {
      lines.push({
        text: line,
        color,
        bold,
        size,
        spaceBefore: idx === 0 ? spaceBefore : 0,
      });
    });
  };

  if (target.kind === "faction_branch") {
    if (isEgg) {
      title = "神秘宝可梦蛋";
      accent = "#CA8A04";
      badge = `剩 ${unit.eggWavesRemaining ?? 1} 波`;
      pushWrapped("孵化期间不占出战上限、无法吞噬或放生，也不参与战斗。", "#57534E", 11.5, false, 2);
      pushWrapped("破壳奖励：出生 Lv.6 · ★6V 全属性 +25% · 自带 Lv.2 本系刻印（史诗自动触发流派二选一，传说直带双阵营）。", "#92400E", 11.5, true, 6);
    } else {
      const branchDef = getPromotionBranch(unit.speciesId, unit.promotionBranchId);
      if (branchDef) {
        title = `流派 · ${branchDef.name}`;
        badge = `招式「${branchDef.skillName}」`;
        accent = FACTIONS[branchDef.factionId]?.colorHex ?? "#0284C7";
        pushWrapped(branchDef.description, COLORS.ink, 11.5, false, 2);
        const bonuses: string[] = [];
        if (branchDef.skillDamageMult && branchDef.skillDamageMult !== 1) {
          bonuses.push(`技能倍率 ×${branchDef.skillDamageMult.toFixed(2)}`);
        }
        if (branchDef.atkSpeedBonusPct) bonuses.push(`攻速 +${branchDef.atkSpeedBonusPct}%`);
        if (branchDef.rangeDelta) bonuses.push(`射程 ${branchDef.rangeDelta > 0 ? `+${branchDef.rangeDelta}` : branchDef.rangeDelta}`);
        if (branchDef.startShieldPct) bonuses.push(`开战护盾 +${branchDef.startShieldPct}%`);
        if (branchDef.lifestealPct) bonuses.push(`吸血 +${branchDef.lifestealPct}%`);
        if (branchDef.manaOnKill) bonuses.push(`击杀回蓝 +${branchDef.manaOnKill}`);
        if (bonuses.length > 0) {
          pushWrapped(`流派加成：${bonuses.join(" · ")}`, "#0369A1", 11, true, 5);
        }
      } else {
        const pair = getSpeciesPromotionBranches(unit.speciesId);
        title = "二阶进化流派（未解锁）";
        accent = "#64748B";
        badge = "2 选 1";
        pushWrapped("升至二阶进化形态后，可从两条专属流派中任选其一，解锁主动技能与阵营羁绊。", COLORS.inkSoft, 11.5, false, 2);
        if (pair) {
          for (const b of pair) {
            const fName = FACTIONS[b.factionId]?.shortName ?? b.factionId;
            pushWrapped(`• [${fName}] ${b.name}（招式「${b.skillName}」）`, "#B45309", 11, true, 4);
            pushWrapped(`  ${b.description}`, "#57534E", 10.5, false, 0);
          }
        }
      }

      const factionIds: FactionId[] = [];
      if (unit.factionId) factionIds.push(unit.factionId);
      if (unit.secondaryFactionId && !factionIds.includes(unit.secondaryFactionId)) {
        factionIds.push(unit.secondaryFactionId);
      }
      if (factionIds.length === 0) {
        const innate = resolveLegendaryFactions(unit.speciesId);
        if (innate) {
          factionIds.push(innate.primary);
          if (innate.secondary !== innate.primary) factionIds.push(innate.secondary);
        }
      }
      for (const fid of factionIds) {
        const fdef = FACTIONS[fid];
        if (!fdef) continue;
        const summary = activeFactions.find((s) => s.factionId === fid);
        const tierLabel = summary
          ? `场上 ${summary.count} 个${summary.activeTier > 0 ? ` · 已激活 ${summary.activeTier} 件` : " · 未凑齐 2 件"}`
          : "阵营羁绊";
        pushWrapped(`【${fdef.name}】${tierLabel}`, fdef.colorHex, 11.5, true, 8);
        pushWrapped(fdef.description, "#475569", 10.5, false, 2);
        for (const t of fdef.tiers) {
          const active = summary !== undefined && summary.activeTier >= t.threshold;
          pushWrapped(
            `${active ? "✓ " : "· "}(${t.threshold}) ${t.summary}`,
            active ? "#15803D" : "#64748B",
            10.5,
            active,
            1
          );
        }
      }
    }
  } else if (target.kind === "imprint") {
    const def = IMPRINT_SKILLS[target.skillId];
    if (def) {
      title = def.name;
      accent = ELEMENT_COLORS[def.element];
      badge = `${RARITY_LABELS[def.rarity]} · Lv.${target.level}${target.level >= MAX_IMPRINT_LEVEL ? " MAX" : "/5"}`;
      pushWrapped(
        `触发：${IMPRINT_TRIGGER_LABELS[def.trigger]} · 属性：${POKEMON_TYPE_LABELS[def.element]}系`,
        "#475569",
        11,
        true,
        2
      );
      pushWrapped(def.description, COLORS.ink, 11.5, false, 4);
      pushWrapped(formatImprintNumericLine(def, target.level), "#0369A1", 11, true, 6);
      if (def.perLevelPower > 0 && target.level < MAX_IMPRINT_LEVEL) {
        pushWrapped("吸收同名刻印可升至下一级（上限 Lv.5，继续重复溢出转为额外 LV）。", "#64748B", 10.5, false, 3);
      }
      if (hasStab(def.element, unit.element, unit.secondaryType)) {
        pushWrapped("✓ 符合本系（含副属性），伤害享 STAB +30%！", "#15803D", 10.5, true, 4);
      }
      const held = unit.heldItemId ? HELD_ITEMS[unit.heldItemId] : null;
      if (held && held.elementAffinity === def.element) {
        pushWrapped(`✓ 携带道具「${held.name}」额外 +${Math.round((held.elementSkillBonusPct ?? 0) * 100)}%！`, "#B45309", 10.5, true, 2);
      }
    } else {
      title = target.skillId;
      accent = "#64748B";
      badge = `Lv.${target.level}`;
      pushWrapped("未知刻印效果。", COLORS.inkSoft, 11.5, false, 2);
    }
  } else if (target.kind === "held_item") {
    const held = unit.heldItemId ? HELD_ITEMS[unit.heldItemId] : null;
    if (held) {
      title = `携带道具 · ${held.name}`;
      accent = held.elementAffinity ? ELEMENT_COLORS[held.elementAffinity] : COLORS.indigo;
      badge = held.elementAffinity ? `${POKEMON_TYPE_LABELS[held.elementAffinity]}系专属` : "通用道具";
      pushWrapped(held.description, COLORS.ink, 11.5, false, 2);
      const tags: string[] = [];
      if (held.atkBonusPct) tags.push(`攻击 +${Math.round(held.atkBonusPct * 100)}%`);
      if (held.atkSpeedBonusPct) tags.push(`攻速 +${Math.round(held.atkSpeedBonusPct * 100)}%`);
      if (held.moveSpeedBonusPct) tags.push(`移速 +${Math.round(held.moveSpeedBonusPct * 100)}%`);
      if (held.regenPctPerSec) tags.push(`回血 ${Math.round(held.regenPctPerSec * 100)}%/s`);
      if (held.critChanceBonus) tags.push(`暴击 +${Math.round(held.critChanceBonus * 100)}%`);
      if (held.critMultiplier) tags.push(`暴伤 ×${held.critMultiplier}`);
      if (held.focusSashOnce) tags.push("致命免死 1 次");
      if (held.elementAffinity && held.elementSkillBonusPct) {
        tags.push(`${POKEMON_TYPE_LABELS[held.elementAffinity]}系刻印 +${Math.round(held.elementSkillBonusPct * 100)}%`);
      }
      if (tags.length > 0) {
        pushWrapped(`效果摘要：${tags.join(" · ")}`, "#0369A1", 11, true, 5);
      }
    } else {
      title = unit.pendingHeldItemChoices ? `Lv.${activeAwakeningLv} 道具待选` : `Lv.${activeAwakeningLv} 觉醒携带道具`;
      accent = COLORS.goldDark;
      badge = unit.pendingHeldItemChoices ? "点击选择" : "未解锁";
      pushWrapped(
        `吞噬升至 Lv.${activeAwakeningLv} 后触发携带道具 3 选 1（保底包含 1 件本属性专属道具 + 2 件通用道具）。`,
        COLORS.ink,
        11.5,
        false,
        2
      );
      if (unit.pendingHeldItemChoices) {
        pushWrapped("点击左侧金色「道具 3 选 1」按钮立即选取！", "#B45309", 11, true, 5);
      }
    }
  } else {
    const ascSkill = getAscensionSkillDef(unit.ascensionSkillId);
    if (ascSkill) {
      title = `突破进阶 · ${ascSkill.name}`;
      accent = POKEMON_TYPE_COLORS[ascSkill.type];
      badge = `${RARITY_LABELS[ascSkill.rarity]} · ${POKEMON_TYPE_LABELS[ascSkill.type]}系`;
      pushWrapped(
        `已解锁副属性：${POKEMON_TYPE_LABELS[ascSkill.type]}系（双本系技能/刻印/进阶享 STAB +30%）`,
        "#15803D",
        11,
        true,
        2
      );
      let triggerText = ASCENSION_TRIGGER_LABELS[ascSkill.trigger];
      if (ascSkill.triggerEveryN) triggerText += `（每 ${ascSkill.triggerEveryN} 次攻击）`;
      else if (ascSkill.cooldownSec) triggerText += `（冷却 ${ascSkill.cooldownSec}s）`;
      pushWrapped(`触发方式：${triggerText}`, "#475569", 11, true, 4);
      pushWrapped(ascSkill.description, COLORS.ink, 11.5, false, 4);
      const meta: string[] = [`威力系数 ${Math.round(ascSkill.powerMult * 100)}%`];
      if (ascSkill.radius) meta.push(`范围 ${ascSkill.radius}px`);
      pushWrapped(meta.join(" · "), "#0369A1", 11, true, 5);
      pushWrapped("限界突破常驻：全属性 ×1.50 · 蓝耗 -15。", "#7E22CE", 10.5, true, 3);
    } else {
      const canon = getCanonicalSecondaryType(unit.speciesId);
      title = unit.pendingAscensionChoices ? "限界突破 · 待选择" : `Lv.${unitLimitLv} 限界突破进阶`;
      accent = "#A855F7";
      badge = unit.pendingAscensionChoices ? "点击选择" : "未解锁";
      pushWrapped(
        `升至 Lv.${unitLimitLv} 后激活限界突破（全属性 ×1.50 · 蓝耗 -15），并弹出双属性与被动特性技能 3 选 1。`,
        COLORS.ink,
        11.5,
        false,
        2
      );
      if (canon) {
        pushWrapped(`第 1 槽保底原版副属性：${POKEMON_TYPE_LABELS[canon]}系。`, "#7E22CE", 11, true, 5);
      }
      if (unit.pendingAscensionChoices) {
        pushWrapped("点击左侧紫色「突破进阶」按钮立即选取！", "#7E22CE", 11, true, 4);
      }
    }
  }

  const headerH = 38;
  let bodyH = 10;
  for (const line of lines) {
    bodyH += (line.spaceBefore ?? 0) + ((line.size ?? 11.5) + 5);
  }
  const boxH = Math.max(96, headerH + bodyH + 10);
  const boxY = Math.round(clamp(anchorRect.y - 8, 78, LOGICAL_HEIGHT - 124 - boxH));
  const rect: HudRect = { x: Math.round(boxX), y: boxY, w: boxW, h: boxH };

  ctx.save();
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: "#FFFBF0",
    outline: OUTLINE,
    light: "#FFFFFF",
    dark: "#CBB692",
    outlineWidth: 4,
    shadow: 6,
  });

  // 顶部色带标题
  ctx.fillStyle = accent;
  ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 28);
  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 3);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(rect.x + 4, rect.y + 32, rect.w - 8, 2);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = font(900, 13);
  const badgeReserve = badge ? 104 : 16;
  outlinedText(
    ctx,
    fitText(ctx, title, rect.w - badgeReserve - 16),
    rect.x + padX,
    rect.y + 18,
    font(900, 13),
    COLORS.white,
    OUTLINE,
    2.6,
    "left"
  );
  if (badge) {
    ctx.font = font(800, 10.5);
    const bw = Math.min(118, Math.ceil(ctx.measureText(badge).width) + 12);
    const bx = rect.x + rect.w - bw - 10;
    const by = rect.y + 9;
    fillRoundRect(ctx, bx, by, bw, 18, 4, "rgba(24, 24, 27, 0.72)", 1.5, OUTLINE);
    ctx.textAlign = "center";
    ctx.fillStyle = "#FEF08A";
    ctx.fillText(fitText(ctx, badge, bw - 8), bx + bw / 2, by + 9.5);
  }

  // 正文
  let curY = rect.y + headerH + 8;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const line of lines) {
    curY += line.spaceBefore ?? 0;
    const sz = line.size ?? 11.5;
    ctx.font = font(line.bold ? 800 : 600, sz);
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, rect.x + padX, curY);
    curY += sz + 5;
  }
  ctx.restore();

  return rect;
}
