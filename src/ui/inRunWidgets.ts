/**
 * SpinLegion 局内小组件（C08 → P11a 像素风）：
 * 1. 转盘核心 Cores 3 选 1 弹窗（第 2/4/7 波通关后弹出）；
 * 2. 转盘轻推 Nudge 控件（紧贴 SLOT_PANEL_RECT 左侧的 3 列 ↑/↓ 按钮 + 剩余次数胶囊）；
 * 3. 战斗控制小组件（编队上限胶囊 + 1x~4x 倍速按钮 + 道馆试炼 Fate Stones 徽章条）；
 * 4. 锁定 / 解锁徽章按钮（供单位详情面板右上角或阵容卡片角标复用）；
 * 5. 二阶「进化流派二选一」像素弹窗 `drawPromotionChoiceModal`（P11a 新增，供 P11c 接管 main.ts）；
 * 6. 左侧紧凑像素阵营羁绊条 `drawFactionSynergyBar`（P11a 新增，供 P11c 接管 main.ts）。
 *
 * 设计语言与 `slotPanel.ts` / `hudPanel.ts` 完全一致：GBA / DS 复古像素风 UI ——
 * 全局 Zpix 像素字体、4px 深墨黑硬描边（#18181B）、像素阶梯切角、内嵌亮暗倒角
 * 与硬偏移像素阴影。全部坐标处于 1280×720 逻辑坐标系；所有导出绘制函数均为纯函数：
 * 只读取 ViewModel / 参数，不读写全局状态或存储，并返回每个可点击控件的精确逻辑
 * 命中矩形（UiRect = { x, y, w, h }）。全部触控目标 ≥ 36×36，仅依赖单击。
 */

import type { FactionId, PokemonType, RarityId } from "../core/types";
import {
  ASCENSION_TRIGGER_LABELS,
  CRYSTAL_SHOP_ITEMS,
  FACTIONS,
  getAscensionSkillDef,
  getCanonicalSecondaryType,
  getCoreDef,
  MAX_ACTIVE_CORES,
  MAX_CRYSTAL_RELICS,
  POKEMON_TYPE_COLORS,
  POKEMON_TYPE_LABELS,
  RARITY_COLORS,
  RARITY_LABELS,
} from "../data";
import type { CrystalShopCategory, CrystalShopIconKind, CrystalShopItemId } from "../data";
import type { LoadedAssetStore } from "../render/assetLoader";
import { drawSprite } from "../render/placeholderRenderer";
import { HUD_TOP_RECT, ROSTER_BAR_RECT } from "./hudPanel";
import type { UiRect } from "./metaOverlay";
import { SLOT_PANEL_RECT } from "./slotPanel";

type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------
// 常量与调色板
// ---------------------------------------------------------------------------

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
  indigo: "#4F46E5",
  violet: "#8B5CF6",
  green: "#22A857",
  greenLight: "#4ADE80",
  greenDark: "#166534",
  white: "#FFFDF5",
} as const;

// ---------------------------------------------------------------------------
// 基础绘图工具（自包含，与 slotPanel / hudPanel 视觉语言一致）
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

/** 换行时禁止从中间拆开的专业词（最长优先匹配，如「宝可币」不再被劈成「宝可 / 币」） */
const NO_BREAK_TERMS: readonly string[] = [
  "宝可币",
  "宝可梦",
  "星尘",
  "转盘",
  "核心",
  "刻印",
  "轻推",
  "技能",
  "进化",
  "水晶",
  "宝物",
];

/** 自动换行（连续 ASCII 数字 / 符号作为整体，句读标点不出现在行首，专业词不拆词） */
function wrapText(ctx: Ctx, text: string, maxWidth: number): string[] {
  const tokens: string[] = [];
  let asciiRun = "";
  for (let i = 0; i < text.length; ) {
    const ch = text[i];
    if (ch === "\n") {
      if (asciiRun) {
        tokens.push(asciiRun);
        asciiRun = "";
      }
      tokens.push("\n");
      i += 1;
    } else if (/[A-Za-z0-9+\-.%]/.test(ch)) {
      asciiRun += ch;
      i += 1;
    } else {
      if (asciiRun) {
        tokens.push(asciiRun);
        asciiRun = "";
      }
      const protectedTerm = NO_BREAK_TERMS.find((term) => text.startsWith(term, i));
      if (protectedTerm) {
        tokens.push(protectedTerm);
        i += protectedTerm.length;
      } else {
        tokens.push(ch);
        i += 1;
      }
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
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(ox - 8 * u, oy - 3 * u, 16 * u, 12 * u);
  ctx.fillStyle = bodyColor;
  ctx.fillRect(ox - 7 * u, oy - 2 * u, 14 * u, 10 * u);
  ctx.fillStyle = "rgba(255, 253, 245, 0.4)";
  ctx.fillRect(ox - 6 * u, oy - 1 * u, 12 * u, 2 * u);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(ox - u, oy + 1 * u, 2 * u, 4 * u);
}

export interface ModalFeedbackBanner {
  text: string;
  tone: "error" | "info";
}

function drawModalFeedbackBanner(
  ctx: Ctx,
  modal: UiRect,
  banner: ModalFeedbackBanner | null | undefined,
): void {
  if (!banner || !banner.text) return;
  const isError = banner.tone === "error";
  ctx.save();
  ctx.font = font(900, 12.5);
  const text = fitText(ctx, banner.text, modal.w - 190);
  const pillW = clamp(Math.ceil(ctx.measureText(text).width) + 38, 180, modal.w - 160);
  const pillH = 30;
  const pillX = Math.round(modal.x + (modal.w - pillW) / 2);
  const pillY = Math.round(modal.y + 52);
  pixelPanel(ctx, pillX, pillY, pillW, pillH, {
    fill: isError ? "#FEE2E2" : "#E0F2FE",
    outline: isError ? "#DC2626" : "#0284C7",
    light: isError ? "#FEF2F2" : "#F0F9FF",
    dark: isError ? "#FCA5A5" : "#7DD3FC",
    outlineWidth: 3,
    shadow: 3,
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isError ? "#991B1B" : "#0C4A6E";
  ctx.fillText(text, pillX + pillW / 2, pillY + pillH / 2 + 1);
  ctx.restore();
}

function summarizeCoreShortTag(coreId: string): string {
  const def = getCoreDef(coreId);
  if (!def) return coreId;
  const tags: string[] = [];
  if (def.symbolWeightDelta) {
    const labelMap: Readonly<Record<string, string>> = {
      fire: "火权",
      water: "水权",
      grass: "草权",
      electric: "电权",
      psychic: "超权",
      ice: "冰权",
      dragon: "龙权",
      fighting: "斗权",
      steel: "钢权",
      dark: "恶权",
      normal: "普权",
      joker: "蛋权",
    };
    for (const [k, v] of Object.entries(def.symbolWeightDelta)) {
      if (v) tags.push(`${labelMap[k] ?? k}${v > 0 ? `+${v}` : v}`);
    }
  }
  if (def.rarityWeightDelta) tags.push("高稀有↑");
  if (def.baseSpinCostDelta) tags.push(`抽费${def.baseSpinCostDelta > 0 ? `+${def.baseSpinCostDelta}` : def.baseSpinCostDelta}`);
  if (def.nudgesPerWaveDelta) tags.push(`轻推+${def.nudgesPerWaveDelta}`);
  if (def.goldClearBonusPct) tags.push(`金币+${def.goldClearBonusPct}%`);
  if (def.sameElementBonusPct) tags.push(`同属+${def.sameElementBonusPct}%`);
  if (def.initialAbsorbLvDelta) tags.push(`初始LV+${def.initialAbsorbLvDelta}`);
  if (def.eggDoubleSummon) tags.push("蛋联×2");
  if (def.eggIncubationDelta) tags.push(`孵波${def.eggIncubationDelta}`);
  if (def.eggHatchBonusLv) tags.push(`破壳LV+${def.eggHatchBonusLv}`);
  if (def.eggUpgradeRarity) tags.push("蛋升1档");
  if (def.eggMatchGoldBonus) tags.push(`返币+${def.eggMatchGoldBonus}`);
  if (def.eggHatchExtraStatPct) tags.push(`破壳+${def.eggHatchExtraStatPct}%`);
  if (def.eggHatchTeamProgress) tags.push(`全队+${def.eggHatchTeamProgress}`);
  if (def.eggHatchCrystalBonus) tags.push(`水晶+${def.eggHatchCrystalBonus}`);
  if (def.eggNestGoldBonus) tags.push(`见蛋+${def.eggNestGoldBonus}币`);
  if (def.eggNestNudgeMaxPerWave) tags.push("双蛋+推");
  if (def.multiMatchFullRebateMaxPerWave) tags.push("连中返费");
  if (def.goldToStatPctPer10) tags.push("囤币增伤");
  if (def.nudgeUpgradeRarity) tags.push("轻推升稀");
  if (def.multiLineTeamProgress) tags.push("多线+晶");
  if (def.absorbGainBonusPct) tags.push(`吞噬+${def.absorbGainBonusPct}%`);
  if (def.releaseGoldMultiplier && def.releaseGoldMultiplier > 1) tags.push(`放生×${def.releaseGoldMultiplier}`);
  if (def.allInDoubleSummonChance) tags.push(`${Math.round(def.allInDoubleSummonChance * 100)}%双倍`);
  if (def.crystalSkillDmgPctPer) tags.push("水晶超频");
  if (def.waveStartGoldBonus) tags.push(`每波+${def.waveStartGoldBonus}币`);
  if (def.releaseGoldFlatBonus) tags.push(`放生+${def.releaseGoldFlatBonus}`);
  if (def.matchGoldBonus) tags.push(`连线+${def.matchGoldBonus}币`);
  if (def.teamAtkPct) tags.push(`攻+${def.teamAtkPct}%`);
  if (def.waveInterestPct) tags.push(`利息${def.waveInterestPct}%`);
  if (def.killGoldBonus) tags.push(`击杀+${def.killGoldBonus}币`);
  if (def.startManaBonus) tags.push(`初蓝+${def.startManaBonus}`);
  return tags.length > 0 ? tags.join("·") : def.name;
}

function drawModalBackdrop(ctx: Ctx, timeSec: number): void {
  ctx.fillStyle = "rgba(16, 10, 18, 0.68)";
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  const stars: ReadonlyArray<readonly [number, number, number]> = [
    [96, 112, 6.5],
    [212, 610, 5],
    [1132, 150, 7],
    [1048, 612, 5.5],
    [332, 66, 4.5],
    [964, 48, 4.5],
    [1216, 396, 4.5],
    [60, 380, 4]
  ];
  stars.forEach(([sx, sy, sr], i) => {
    drawSparkle(ctx, sx, sy, sr, "#FFE08A", 0.32 + 0.28 * Math.sin(timeSec * 3 + i * 1.1));
  });
}

// ---------------------------------------------------------------------------
// 1. 转盘核心 Cores 3 选 1 弹窗
// ---------------------------------------------------------------------------

export interface CoreChoiceCardView {
  coreId: string;
  /** 核心名（如「火焰增幅器」「轻推蓄电池」） */
  name: string;
  /** 清晰效果描述 */
  description: string;
  /** 稀有度（决定顶部色带与标签），默认 "rare" */
  rarity?: RarityId;
  /** 可选：图标徽章上叠加的短字符（1 个字符，如「火」「⚡」） */
  badgeGlyph?: string;
  /** 可选：主题强调色（缺省按 coreId 自动推断） */
  accentColor?: string;
  /** 可选：底部数值摘要胶囊文案（如「火权重 +8」） */
  effectSummary?: string;
}

export interface CoreChoiceHit {
  coreId: string;
  rect: UiRect;
}

export interface CoreChoiceHitBoxes {
  /** 全屏遮罩（拦截点击穿透） */
  backdrop: UiRect;
  /** 弹窗主体矩形 */
  modal: UiRect;
  /** 至多 3 张核心卡的命中矩形（按传入顺序） */
  choices: CoreChoiceHit[];
  /** 水晶刷新核心按钮命中矩形（未传入 rerollCost 时为 null） */
  rerollButton?: UiRect | null;
  /** 槽满时「保留旧核心（跳过）」按钮命中矩形 */
  skipButton?: UiRect | null;
  /** 替换二级弹窗中的旧核心槽位命中矩形 */
  replaceSlots?: Array<{ slotIndex: number; coreId: string; rect: UiRect }>;
  /** 替换二级弹窗中的「返回重选」按钮命中矩形 */
  cancelReplaceButton?: UiRect | null;
}

export interface CoreChoiceViewModel {
  choices: readonly CoreChoiceCardView[];
  /** 触发里程碑的波次（用于副标题「第 2 波通关奖励」），可选 */
  waveNumber?: number;
  /** 悬停 / 高亮的核心 ID（纯视觉，可选） */
  hoveredCoreId?: string | null;
  /** 当前持有秘境水晶数量 */
  crystals?: number;
  /** 本次刷新消耗的水晶数（传入时显示底部刷新按钮） */
  rerollCost?: number;
  /** 是否允许刷新 */
  canReroll?: boolean;
  /** 是否悬停在刷新按钮上 */
  hoveredReroll?: boolean;
  /** 当前已装备核心列表（用于展示 X/2 上限与替换界面） */
  activeCoreIds?: readonly string[];
  /** 核心槽位上限（默认 MAX_ACTIVE_CORES） */
  maxCores?: number;
  /** 二级替换流程中选中的新核心 ID */
  pendingReplaceCoreId?: string | null;
  /** 替换界面中悬停的旧核心槽位索引 */
  hoveredReplaceSlotIndex?: number | null;
  /** 是否悬停在「跳过」按钮上 */
  hoveredSkip?: boolean;
  /** 是否悬停在「返回重选」按钮上 */
  hoveredCancelReplace?: boolean;
  /** 可选：弹窗顶层内联提示条（确保报错/成功反馈永远不被遮罩遮挡） */
  feedbackBanner?: ModalFeedbackBanner | null;
  /** 可选：已加载资源库（用于 icon_core_* 像素核心图，缺失自动回退旧矢量图标） */
  assets?: LoadedAssetStore | null;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

/** 按 coreId 推断核心主题色与图形类别 */
function inferCoreTheme(coreId: string, accentColor?: string): {
  accent: string;
  icon:
    | "flame"
    | "droplet"
    | "leaf"
    | "bolt"
    | "eye"
    | "masterball"
    | "nudge"
    | "charm"
    | "harmony"
    | "filter"
    | "book"
    | "star";
  glyph: string;
} {
  const id = coreId.toLowerCase();
  if (id.includes("fire")) {
    return { accent: accentColor ?? "#F0522B", icon: "flame", glyph: "火" };
  }
  if (id.includes("water")) {
    return { accent: accentColor ?? "#3B9EFF", icon: "droplet", glyph: "水" };
  }
  if (id.includes("grass")) {
    return { accent: accentColor ?? "#35C15A", icon: "leaf", glyph: "草" };
  }
  if (id.includes("electric") || id.includes("volt")) {
    return { accent: accentColor ?? "#F5B82E", icon: "bolt", glyph: "电" };
  }
  if (id.includes("psychic") || id.includes("psy")) {
    return { accent: accentColor ?? "#8B5CF6", icon: "eye", glyph: "超" };
  }
  if (id.startsWith("ice_") || id === "ice_amp") {
    return { accent: accentColor ?? "#22D3EE", icon: "droplet", glyph: "冰" };
  }
  if (id.startsWith("dragon_") || id === "dragon_amp") {
    return { accent: accentColor ?? "#6366F1", icon: "star", glyph: "龙" };
  }
  if (id.startsWith("fighting_") || id === "fighting_amp") {
    return { accent: accentColor ?? "#DC2626", icon: "harmony", glyph: "斗" };
  }
  if (id.startsWith("steel_") || id === "steel_amp") {
    return { accent: accentColor ?? "#64748B", icon: "filter", glyph: "钢" };
  }
  if (id.startsWith("dark_") || id === "dark_amp") {
    return { accent: accentColor ?? "#4B5563", icon: "eye", glyph: "恶" };
  }
  if (id.startsWith("normal_") || id === "normal_amp") {
    return { accent: accentColor ?? "#A8A29E", icon: "charm", glyph: "普" };
  }
  if (id.includes("egg")) {
    return { accent: accentColor ?? "#F59E0B", icon: "star", glyph: "蛋" };
  }
  if (id.includes("spin_rebate")) {
    return { accent: accentColor ?? "#0EA5E9", icon: "nudge", glyph: "返" };
  }
  if (id.includes("gold_to_power")) {
    return { accent: accentColor ?? "#F59E0B", icon: "charm", glyph: "熔" };
  }
  if (id.includes("multi_line")) {
    return { accent: accentColor ?? "#06B6D4", icon: "bolt", glyph: "多" };
  }
  if (id.includes("gluttony")) {
    return { accent: accentColor ?? "#DC2626", icon: "harmony", glyph: "食" };
  }
  if (id.includes("release")) {
    return { accent: accentColor ?? "#10B981", icon: "charm", glyph: "炼" };
  }
  if (id.includes("all_in") || id.includes("gambler")) {
    return { accent: accentColor ?? "#A855F7", icon: "filter", glyph: "赌" };
  }
  if (id.includes("crystal")) {
    return { accent: accentColor ?? "#38BDF8", icon: "star", glyph: "晶" };
  }
  if (id.includes("coin") || id.includes("penny") || id.includes("cashback") || id.includes("interest") || id.includes("bounty")) {
    return { accent: accentColor ?? "#EAB308", icon: "charm", glyph: "币" };
  }
  if (id.includes("ration")) {
    return { accent: accentColor ?? "#22A857", icon: "leaf", glyph: "盒" };
  }
  if (id.includes("weight")) {
    return { accent: accentColor ?? "#64748B", icon: "harmony", glyph: "重" };
  }
  if (id.includes("mana")) {
    return { accent: accentColor ?? "#06B6D4", icon: "droplet", glyph: "蓝" };
  }
  if (id.includes("joker") || id.includes("magnet")) {
    return { accent: accentColor ?? "#8B5CF6", icon: "masterball", glyph: "★" };
  }
  if (id.includes("nudge") || id.includes("battery")) {
    return { accent: accentColor ?? "#3E7BEA", icon: "nudge", glyph: "推" };
  }
  if (id.includes("eco") || id.includes("motor")) {
    return { accent: accentColor ?? "#22A857", icon: "bolt", glyph: "省" };
  }
  if (id.includes("harvest") || id.includes("charm")) {
    return { accent: accentColor ?? "#D9931A", icon: "charm", glyph: "金" };
  }
  if (id.includes("harmony") || id.includes("catalyst")) {
    return { accent: accentColor ?? "#E0432F", icon: "harmony", glyph: "同" };
  }
  if (id.includes("rarity") || id.includes("filter")) {
    return { accent: accentColor ?? "#A855F7", icon: "filter", glyph: "稀" };
  }
  if (id.includes("manual") || id.includes("trainer")) {
    return { accent: accentColor ?? "#4F46E5", icon: "book", glyph: "训" };
  }
  return { accent: accentColor ?? "#F5B82E", icon: "star", glyph: "核" };
}

function drawCoreIcon(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  icon: ReturnType<typeof inferCoreTheme>["icon"],
  accent: string,
  badgeGlyph: string | undefined
): void {
  const s = size / 28;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (badgeGlyph) {
    // 指定字符徽章优先（描边 + 白字）
    ctx.font = font(900, 24);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 6;
    ctx.strokeStyle = OUTLINE;
    ctx.strokeText(badgeGlyph.slice(0, 1), 0, 1);
    ctx.fillStyle = "#FFE08A";
    ctx.fillText(badgeGlyph.slice(0, 1), 0, 1);
    ctx.restore();
    return;
  }
  switch (icon) {
    case "flame": {
      ctx.beginPath();
      ctx.moveTo(1, -18);
      ctx.bezierCurveTo(9, -9, 15, -2, 13, 6);
      ctx.bezierCurveTo(11, 14, 5, 18, 0, 18);
      ctx.bezierCurveTo(-8, 18, -15, 12, -14, 4);
      ctx.bezierCurveTo(-13, -3, -6, -7, 1, -18);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1, -2);
      ctx.bezierCurveTo(5, 3, 7, 6, 6, 10);
      ctx.bezierCurveTo(4, 14, -4, 14, -6, 9);
      ctx.bezierCurveTo(-7, 5, -2, 2, 1, -2);
      ctx.closePath();
      ctx.fillStyle = "#FFE08A";
      ctx.fill();
      break;
    }
    case "droplet": {
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.bezierCurveTo(7, -8, 15, -1, 15, 7);
      ctx.bezierCurveTo(15, 14, 8, 18, 0, 18);
      ctx.bezierCurveTo(-8, 18, -15, 14, -15, 7);
      ctx.bezierCurveTo(-15, -1, -7, -8, 0, -18);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ellipsePath(ctx, -6, 3, 3, 5.4);
      ctx.fillStyle = "rgba(255, 253, 245, 0.85)";
      ctx.fill();
      break;
    }
    case "leaf": {
      ctx.beginPath();
      ctx.moveTo(-15, 14);
      ctx.bezierCurveTo(-16, -3, -4, -16, 16, -15);
      ctx.bezierCurveTo(16, 3, 6, 15, -15, 14);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9, 9);
      ctx.lineTo(10, -10);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "#166534";
      ctx.stroke();
      break;
    }
    case "bolt": {
      ctx.beginPath();
      ctx.moveTo(5, -18);
      ctx.lineTo(-12, 2);
      ctx.lineTo(-2, 2);
      ctx.lineTo(-6, 18);
      ctx.lineTo(13, -4);
      ctx.lineTo(3, -4);
      ctx.lineTo(8, -18);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      break;
    }
    case "eye": {
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.quadraticCurveTo(0, -15, 18, 0);
      ctx.quadraticCurveTo(0, 15, -18, 0);
      ctx.closePath();
      ctx.fillStyle = "#F5ECFF";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      fillCircle(ctx, 0, 0, 7.2, accent, 2.6);
      fillCircle(ctx, 2, -2, 1.8, COLORS.white, 0);
      break;
    }
    case "masterball": {
      drawPokeballGlyph(ctx, 0, 0, 16, accent, COLORS.white, 3.2);
      starPath(ctx, -9, -8, 3.4, 1.4, 4, 0);
      ctx.fillStyle = "rgba(255, 253, 245, 0.9)";
      ctx.fill();
      break;
    }
    case "nudge": {
      // 上 / 下双箭头
      fillCircle(ctx, -8, 0, 7.4, accent, 2.6);
      fillRoundRect(ctx, -2, -3.4, 6, 6.8, 2, accent, 2.4);
      for (const [dx, dir] of [
        [-8, -1],
        [8, 1]
      ] as const) {
        ctx.save();
        ctx.translate(dx, 0);
        ctx.scale(dir, 1);
        ctx.beginPath();
        ctx.moveTo(3, 0);
        ctx.lineTo(-2, -4.4);
        ctx.lineTo(-2, 4.4);
        ctx.closePath();
        ctx.fillStyle = COLORS.white;
        ctx.fill();
        ctx.restore();
      }
      // 右侧上下小箭头
      for (const dir of [-1, 1] as const) {
        ctx.save();
        ctx.translate(0, dir * 2);
        ctx.beginPath();
        ctx.moveTo(-17, 0);
        ctx.lineTo(-11, 0);
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = "rgba(255, 253, 245, 0.65)";
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "charm": {
      fillCircle(ctx, 0, 0, 15, accent, 3, OUTLINE);
      fillCircle(ctx, 0, 0, 10.4, "#FFF3C4", 0);
      starPath(ctx, 0, 0.6, 7.2, 3, 5);
      ctx.fillStyle = COLORS.goldDeep;
      ctx.fill();
      fillCircle(ctx, -5, -5, 2.2, "rgba(255, 253, 245, 0.9)", 0);
      break;
    }
    case "harmony": {
      // 两个交错圆环
      for (const [dx, color] of [
        [-7, accent],
        [7, "#F5B82E"]
      ] as const) {
        ellipsePath(ctx, dx, 0, 9.6, 9.6);
        ctx.lineWidth = 5;
        ctx.strokeStyle = OUTLINE;
        ctx.stroke();
        ellipsePath(ctx, dx, 0, 9.6, 9.6);
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      drawSparkle(ctx, 0, -11, 4.4, "#FFF3B0", 0.95);
      break;
    }
    case "filter": {
      ctx.beginPath();
      ctx.moveTo(-16, -13);
      ctx.lineTo(16, -13);
      ctx.lineTo(5, 2);
      ctx.lineTo(5, 15);
      ctx.lineTo(-5, 11);
      ctx.lineTo(-5, 2);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      drawDiamond(ctx, -8, -5, 3.4, "#FFE08A", 1.8);
      drawSparkle(ctx, 12, 8, 4.2, "#FFE08A", 0.95);
      break;
    }
    case "book": {
      ctx.beginPath();
      roundRectPath(ctx, -14, -13, 28, 26, 4);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      fillRoundRect(ctx, -9, -15, 4.4, 30, 2, COLORS.gold, 2);
      ctx.beginPath();
      ctx.moveTo(-1, -5);
      ctx.lineTo(8, -5);
      ctx.moveTo(-1, 1);
      ctx.lineTo(8, 1);
      ctx.lineTo(6, 6);
      ctx.moveTo(-1, 1);
      ctx.lineTo(2, 6);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = COLORS.white;
      ctx.stroke();
      break;
    }
    case "star": {
      starPath(ctx, 0, 0, 16, 6.6, 5);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      fillCircle(ctx, -4, -4, 2.2, "rgba(255, 253, 245, 0.9)", 0);
      break;
    }
  }
  ctx.restore();
}

/** 优先绘制已加载的 64×64 像素 UI 贴图（如 ui_crystal / ui_pokeball / icon_shop_*） */
function tryDrawUiSprite(
  ctx: Ctx,
  assets: LoadedAssetStore | null | undefined,
  key: string,
  cx: number,
  cy: number,
  size: number,
): boolean {
  if (!assets || !assets.getImage(key)) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawSprite(ctx, assets, key, cx, cy, { width: size, height: size, shadow: false });
  ctx.restore();
  return true;
}

/** 优先绘制 `assets` 中的原版核心像素图；缺失 / 未加载时返回 false（走旧 drawCoreIcon 兜底） */
function tryDrawCoreSprite(
  ctx: Ctx,
  assets: LoadedAssetStore | null,
  coreId: string,
  cx: number,
  cy: number,
  size: number
): boolean {
  if (!assets) {
    return false;
  }
  const key = `icon_core_${coreId}`;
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

function drawCoreChoiceCard(
  ctx: Ctx,
  assets: LoadedAssetStore | null,
  rect: UiRect,
  card: CoreChoiceCardView,
  index: number,
  hovered: boolean,
  timeSec: number
): void {
  const cardW = rect.w;
  const cardH = rect.h;
  const lift = hovered ? -8 : 0;
  const x = rect.x;
  const y = rect.y + lift;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
  const rarity: RarityId = card.rarity ?? "rare";
  const rarityColor = RARITY_COLORS[rarity];
  const theme = inferCoreTheme(card.coreId, card.accentColor);

  // 硬偏移阴影（不随悬停抬起）
  ctx.beginPath();
  roundRectPath(ctx, rect.x + 5, rect.y + 9, cardW, cardH, 16);
  ctx.fillStyle = "rgba(24, 24, 27, 0.42)";
  ctx.fill();
  if (hovered) {
    strokeRoundRect(
      ctx,
      x - 5,
      y - 5,
      cardW + 10,
      cardH + 10,
      16,
      4,
      `rgba(245, 184, 46, ${(0.62 + pulse * 0.32).toFixed(2)})`
    );
  }

  // 卡片底（像素硬描边 + 倒角）
  pixelPanel(ctx, x, y, cardW, cardH, {
    fill: COLORS.card,
    outline: hovered ? COLORS.gold : OUTLINE,
    outlineWidth: 4,
    shadow: 0
  });
  ctx.save();
  ctx.beginPath();
  roundRectPath(ctx, x + 4, y + 4, cardW - 8, cardH - 8, 16);
  ctx.clip();
  // 顶部稀有度色带
  ctx.fillStyle = rarityColor;
  ctx.fillRect(x, y, cardW, 104);
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(x, y, cardW, 18);
  ctx.fillStyle = "rgba(27, 18, 24, 0.2)";
  ctx.fillRect(x, y + 96, cardW, 8);
  // 像素斜向高光阶梯
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  for (let st = 0; st < 8; st += 1) {
    ctx.fillRect(x + 60 - st * 8, y + 8 + st * 12, 64, 12);
  }
  ctx.restore();

  // 稀有度标签
  const rarityPill: UiRect = { x: x + 10, y: y + 10, w: 56, h: 22 };
  fillRoundRect(ctx, rarityPill.x, rarityPill.y, rarityPill.w, rarityPill.h, 11, "rgba(27, 18, 24, 0.55)", 2, "#FFFDF5");
  ctx.save();
  ctx.font = font(800, 11);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.white;
  ctx.fillText(RARITY_LABELS[rarity], rarityPill.x + rarityPill.w / 2, rarityPill.y + rarityPill.h / 2 + 0.6);
  ctx.restore();

  // 序号标签
  const indexPill: UiRect = { x: x + cardW - 66, y: y + 10, w: 56, h: 22 };
  fillRoundRect(ctx, indexPill.x, indexPill.y, indexPill.w, indexPill.h, 11, "rgba(255, 253, 245, 0.9)", 2, OUTLINE);
  ctx.save();
  ctx.font = font(800, 10.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(`核心 ${index + 1}`, indexPill.x + indexPill.w / 2, indexPill.y + indexPill.h / 2 + 0.6);
  ctx.restore();

  // 原版 64×64 像素核心图直接绘制（不再套黑边白圆）；仅缺失时回退圆形徽章 + drawCoreIcon
  const iconCx = x + cardW / 2;
  const iconCy = y + 66;
  ctx.imageSmoothingEnabled = false;
  if (!tryDrawCoreSprite(ctx, assets, card.coreId, iconCx, iconCy, 64)) {
    fillCircle(ctx, iconCx, iconCy + 3, 35, "rgba(27, 18, 24, 0.28)", 0);
    fillCircle(ctx, iconCx, iconCy, 35, COLORS.white, 4.2, OUTLINE);
    fillCircle(ctx, iconCx, iconCy, 28, `${theme.accent}22`, 0);
    drawCoreIcon(ctx, iconCx, iconCy, 34, theme.icon, theme.accent, card.badgeGlyph);
  }
  if (hovered) {
    drawSparkle(ctx, x + cardW - 24, y + 118, 7 + pulse * 2, "#FFF3B0", 0.95);
    drawSparkle(ctx, x + 22, y + 112, 5 + pulse * 1.4, "#FFF3B0", 0.85);
  }

  // 核心名
  ctx.save();
  ctx.font = font(900, 20);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(fitText(ctx, card.name, cardW - 28), x + cardW / 2, y + 132);
  ctx.restore();

  // 名称下主题饰条
  fillRoundRect(ctx, x + cardW / 2 - 26, y + 148, 52, 4, 2, rarityColor);

  // 效果说明（自动换行居中，超行自动缩字确保关键数值 100% 完整无截断）
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#5B4636";
  const summary = card.effectSummary?.trim() ?? "";
  const maxLines = summary.length > 0 ? 4 : 5;
  let descFontSize = 13;
  let descLineStep = 21;
  ctx.font = font(600, descFontSize);
  let lines = wrapText(ctx, card.description, cardW - 34);
  if (lines.length > maxLines) {
    descFontSize = 11.5;
    descLineStep = 18;
    ctx.font = font(600, descFontSize);
    lines = wrapText(ctx, card.description, cardW - 28).slice(0, maxLines);
  }
  const startDescY = lines.length >= 4 ? y + 168 : y + 173;
  lines.forEach((line, li) => {
    ctx.fillText(line, x + cardW / 2, startDescY + li * descLineStep);
  });
  ctx.restore();

  // 数值摘要胶囊
  if (summary.length > 0) {
    const pill: UiRect = { x: x + 12, y: y + cardH - 90, w: cardW - 24, h: 26 };
    fillRoundRect(ctx, pill.x, pill.y, pill.w, pill.h, 13, "#F7EACD", 2.4, "#D0BB94");
    ctx.save();
    ctx.font = font(800, 11);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(fitText(ctx, summary, pill.w - 16), pill.x + pill.w / 2, pill.y + pill.h / 2 + 0.6);
    ctx.restore();
  }

  // 选择按钮
  const btn: UiRect = { x: x + 14, y: y + cardH - 54, w: cardW - 28, h: 38 };
  fillRoundRect(ctx, btn.x, btn.y + 3, btn.w, btn.h, 19, "rgba(27, 18, 24, 0.24)");
  fillRoundRect(
    ctx,
    btn.x,
    btn.y,
    btn.w,
    btn.h,
    19,
    hovered ? "#FFE08A" : COLORS.gold,
    3.6,
    OUTLINE
  );
  fillRoundRect(ctx, btn.x + 10, btn.y + 5, btn.w - 20, 10, 5, "rgba(255, 252, 232, 0.55)");
  ctx.save();
  ctx.font = font(900, 15);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText("选择此核心", btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
  ctx.restore();
}

/**
 * 绘制第 2/4/7 波通关后的「转盘核心 3 选 1」弹窗：展示核心名、图标徽章、
 * 稀有度色带与清晰效果描述。返回遮罩、弹窗与每张核心卡的精确命中矩形。
 */
export function drawCoreChoiceModal(
  ctx: Ctx,
  vm: CoreChoiceViewModel
): CoreChoiceHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const hasReroll = vm.rerollCost !== undefined;
  const modal: UiRect = hasReroll
    ? { x: 186, y: 112, w: 908, h: 512 }
    : { x: 186, y: 122, w: 908, h: 486 };
  const choices: CoreChoiceHit[] = [];
  const cards = vm.choices.slice(0, 3);
  const count = cards.length;
  const cardW = 256;
  const cardH = 340;
  const gap = 26;
  const totalW = count * cardW + Math.max(0, count - 1) * gap;
  const startX = modal.x + (modal.w - totalW) / 2;
  const cardY = modal.y + 82;
  const maxCores = vm.maxCores ?? MAX_ACTIVE_CORES;
  const activeCoreIds = vm.activeCoreIds ?? [];
  const isCoreFull = activeCoreIds.length >= maxCores;
  const showSkip = isCoreFull;
  const footerBtnY = modal.y + modal.h - 72;
  const rerollButton: UiRect | null = hasReroll
    ? showSkip
      ? { x: Math.round(modal.x + modal.w / 2 - 280), y: footerBtnY, w: 268, h: 40 }
      : { x: Math.round(modal.x + (modal.w - 280) / 2), y: footerBtnY, w: 280, h: 40 }
    : null;
  const skipButton: UiRect | null = showSkip
    ? hasReroll
      ? { x: Math.round(modal.x + modal.w / 2 + 12), y: footerBtnY, w: 220, h: 40 }
      : { x: Math.round(modal.x + (modal.w - 220) / 2), y: footerBtnY, w: 220, h: 40 }
    : null;
  const replaceSlots: Array<{ slotIndex: number; coreId: string; rect: UiRect }> = [];
  let cancelReplaceButton: UiRect | null = null;

  ctx.save();
  try {
    drawModalBackdrop(ctx, timeSec);

    // 弹窗外壳（像素硬描边 + 倒角 + 硬偏移阴影）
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
    ctx.fillStyle = "rgba(245, 184, 46, 0.14)";
    ctx.fillRect(modal.x, modal.y + modal.h - 70, modal.w, 70);
    // 像素斜纹装饰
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

    // 标题缎带
    const ribbonW = 470;
    const ribbon: UiRect = {
      x: modal.x + (modal.w - ribbonW) / 2,
      y: modal.y - 26,
      w: ribbonW,
      h: 56
    };
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: COLORS.gold,
      light: "#FFF6DF",
      dark: COLORS.goldDeep,
      outlineWidth: 4,
      shadow: 4
    });
    for (const studX of [ribbon.x + 18, ribbon.x + ribbon.w - 26]) {
      const sy = Math.round(ribbon.y + ribbon.h / 2 - 4);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(studX - 2, sy - 2, 12, 12);
      ctx.fillStyle = COLORS.crimson;
      ctx.fillRect(studX, sy, 8, 8);
    }
    outlinedText(
      ctx,
      "转盘核心 · 3 选 1",
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 23),
      COLORS.ink,
      "rgba(255, 252, 232, 0.7)",
      0
    );

    // 副标题
    ctx.save();
    ctx.font = font(800, 14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isCoreFull ? "#B45309" : COLORS.inkSoft;
    const subtitle = isCoreFull
      ? `核心槽已满（${activeCoreIds.length}/${maxCores}）· 选择新核心后需替换 1 个旧核心`
      : vm.waveNumber !== undefined
        ? `第 ${vm.waveNumber} 波通关奖励 · 选择 1 个转盘核心（${activeCoreIds.length}/${maxCores}）`
        : `选择 1 个转盘核心（${activeCoreIds.length}/${maxCores}），本局内永久生效`;
    ctx.fillText(fitText(ctx, subtitle, modal.w - 240), modal.x + modal.w / 2, modal.y + 40);
    ctx.restore();

    // 左上角核心槽位容量徽章
    const capPill: UiRect = { x: modal.x + 26, y: modal.y + 24, w: 98, h: 30 };
    pixelPanel(ctx, capPill.x, capPill.y, capPill.w, capPill.h, {
      fill: isCoreFull ? "#FEF3C7" : "#F7EACD",
      outline: isCoreFull ? "#D97706" : OUTLINE,
      light: "#FFFDF5",
      dark: isCoreFull ? "#F59E0B" : "#D0BB94",
      outlineWidth: 3,
      shadow: 2,
    });
    ctx.save();
    ctx.font = font(900, 12.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isCoreFull ? "#92400E" : COLORS.ink;
    ctx.fillText(`槽位 ${activeCoreIds.length}/${maxCores}`, capPill.x + capPill.w / 2, capPill.y + capPill.h / 2 + 1);
    ctx.restore();

    // 右上角秘境水晶余额徽章
    if (vm.crystals !== undefined) {
      const pill: UiRect = { x: modal.x + modal.w - 134, y: modal.y + 24, w: 108, h: 30 };
      pixelPanel(ctx, pill.x, pill.y, pill.w, pill.h, {
        fill: "#E0F2FE",
        outline: "#0369A1",
        light: "#F0F9FF",
        dark: "#7DD3FC",
        outlineWidth: 3,
        shadow: 2,
      });
      if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", pill.x + 20, pill.y + pill.h / 2, 20)) {
        drawDiamond(ctx, pill.x + 20, pill.y + pill.h / 2, 9, "#38BDF8", 2);
      }
      ctx.save();
      ctx.font = font(900, 13);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0C4A6E";
      ctx.fillText(`${vm.crystals} 水晶`, pill.x + 34, pill.y + pill.h / 2 + 1);
      ctx.restore();
    }

    // 核心卡片
    cards.forEach((card, i) => {
      const rect: UiRect = {
        x: startX + i * (cardW + gap),
        y: cardY,
        w: cardW,
        h: cardH
      };
      choices.push({ coreId: card.coreId, rect });
      drawCoreChoiceCard(ctx, vm.assets ?? null, rect, card, i, vm.hoveredCoreId === card.coreId, timeSec);
    });

    if (count === 0) {
      ctx.save();
      ctx.font = font(800, 15);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("暂无可选核心", modal.x + modal.w / 2, modal.y + modal.h / 2);
      ctx.restore();
    }

    // 底部水晶刷新按钮
    if (rerollButton && vm.rerollCost !== undefined) {
      const canReroll = vm.canReroll === true;
      const hoveredReroll = vm.hoveredReroll === true && canReroll;
      pixelPanel(ctx, rerollButton.x, rerollButton.y, rerollButton.w, rerollButton.h, {
        fill: canReroll ? (hoveredReroll ? "#38BDF8" : "#0EA5E9") : "#CBD5E1",
        outline: canReroll ? (hoveredReroll ? "#FDE047" : OUTLINE) : "#64748B",
        light: canReroll ? "#BAE6FD" : "#E2E8F0",
        dark: canReroll ? "#0369A1" : "#94A3B8",
        outlineWidth: 3.5,
        shadow: 3,
      });
      if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", rerollButton.x + 26, rerollButton.y + rerollButton.h / 2, 20)) {
        drawDiamond(
          ctx,
          rerollButton.x + 26,
          rerollButton.y + rerollButton.h / 2,
          9,
          canReroll ? "#E0F2FE" : "#94A3B8",
          2,
        );
      }
      outlinedText(
        ctx,
        canReroll
          ? `刷新 3 项核心（消耗 ${vm.rerollCost} 水晶）`
          : `水晶不足（需 ${vm.rerollCost} 水晶）`,
        rerollButton.x + rerollButton.w / 2 + 10,
        rerollButton.y + rerollButton.h / 2 + 1,
        font(900, 13.5),
        canReroll ? "#FFFDF5" : "#475569",
        canReroll ? "#0C4A6E" : "",
        canReroll ? 3 : 0,
      );
    }

    // 槽满时右侧「保留旧核心（跳过）」按钮
    if (skipButton) {
      const hSkip = vm.hoveredSkip === true;
      pixelPanel(ctx, skipButton.x, skipButton.y, skipButton.w, skipButton.h, {
        fill: hSkip ? "#F59E0B" : "#E2CFA8",
        outline: hSkip ? "#FDE047" : OUTLINE,
        light: "#FFFDF5",
        dark: "#B0966E",
        outlineWidth: 3.5,
        shadow: 3,
      });
      ctx.save();
      ctx.font = font(900, 13.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText("保留旧核心（跳过）", skipButton.x + skipButton.w / 2, skipButton.y + skipButton.h / 2 + 1);
      ctx.restore();
    }

    // 底部提示
    ctx.save();
    ctx.font = font(700, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkMuted;
    ctx.fillText(
      isCoreFull
        ? "核心上限 2 个 · 单击新核心后可选择要替换的旧核心"
        : "单击卡片立即装载核心 · 核心效果全程自动叠加，无需重复操作",
      modal.x + modal.w / 2,
      modal.y + modal.h - 18
    );
    ctx.restore();

    // 二级替换面板：核心槽已满时，玩家已选中新核心，选择要替换的旧核心（4~6 槽自动 2×3 网格）
    if (vm.pendingReplaceCoreId && activeCoreIds.length > 0) {
      const incoming = getCoreDef(vm.pendingReplaceCoreId);
      const slotCount = activeCoreIds.length;
      const isGrid = slotCount > 3;
      const panelW = isGrid ? 780 : 700;
      const panelH = isGrid ? 426 : 356;
      const panelX = Math.round(modal.x + (modal.w - panelW) / 2);
      const panelY = Math.round(modal.y + (modal.h - panelH) / 2 + 6);

      ctx.fillStyle = "rgba(18, 12, 22, 0.72)";
      ctx.fillRect(modal.x + 4, modal.y + 4, modal.w - 8, modal.h - 8);

      pixelPanel(ctx, panelX, panelY, panelW, panelH, {
        fill: "#FFF9E8",
        outline: "#D97706",
        light: "#FFFFFF",
        dark: "#E2CFA8",
        outlineWidth: 4,
        shadow: 6,
      });

      outlinedText(
        ctx,
        `核心槽已满（${activeCoreIds.length}/${maxCores}）· 选择要替换的旧核心`,
        panelX + panelW / 2,
        panelY + 28,
        font(900, 17),
        "#92400E",
        "",
        0,
      );

      // 即将装入的新核心预览条
      const preview: UiRect = { x: panelX + 26, y: panelY + 50, w: panelW - 52, h: 48 };
      pixelPanel(ctx, preview.x, preview.y, preview.w, preview.h, {
        fill: "#E0F2FE",
        outline: "#0284C7",
        light: "#F0F9FF",
        dark: "#7DD3FC",
        outlineWidth: 3,
        shadow: 0,
      });
      ctx.imageSmoothingEnabled = false;
      if (!tryDrawCoreSprite(ctx, vm.assets ?? null, vm.pendingReplaceCoreId, preview.x + 30, preview.y + preview.h / 2, 32)) {
        const theme = inferCoreTheme(vm.pendingReplaceCoreId);
        drawCoreIcon(ctx, preview.x + 30, preview.y + preview.h / 2, 18, theme.icon, theme.accent, undefined);
      }
      ctx.save();
      ctx.font = font(900, 13);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0C4A6E";
      ctx.fillText(
        fitText(ctx, `新核心：${incoming?.name ?? vm.pendingReplaceCoreId} — ${incoming?.description ?? ""}`, preview.w - 64),
        preview.x + 54,
        preview.y + preview.h / 2 + 1,
      );
      ctx.restore();

      const cols = isGrid ? 3 : slotCount;
      const rGapX = isGrid ? 16 : 20;
      const rGapY = 12;
      const rCardW = isGrid
        ? Math.floor((panelW - 52 - (cols - 1) * rGapX) / cols)
        : Math.min(290, Math.floor((panelW - 52 - (slotCount - 1) * rGapX) / Math.max(1, slotCount)));
      const rCardH = isGrid ? 120 : 178;
      const rTotalW = cols * rCardW + Math.max(0, cols - 1) * rGapX;
      const rStartX = panelX + Math.round((panelW - rTotalW) / 2);
      const rStartY = panelY + (isGrid ? 110 : 114);

      activeCoreIds.forEach((oldId, idx) => {
        const oldDef = getCoreDef(oldId);
        const rarity: RarityId = oldDef?.rarity ?? "rare";
        const rColor = RARITY_COLORS[rarity];
        const hovered = vm.hoveredReplaceSlotIndex === idx;
        const colIdx = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const rect: UiRect = {
          x: rStartX + colIdx * (rCardW + rGapX),
          y: rStartY + rowIdx * (rCardH + rGapY),
          w: rCardW,
          h: rCardH,
        };
        replaceSlots.push({ slotIndex: idx, coreId: oldId, rect });

        if (hovered) {
          strokeRoundRect(ctx, rect.x - 3, rect.y - 3, rect.w + 6, rect.h + 6, 12, 3, "#EF4444");
        }
        pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
          fill: hovered ? "#FEE2E2" : "#FFFDF5",
          outline: hovered ? "#DC2626" : rColor,
          light: "#FFFFFF",
          dark: "#E2CFA8",
          outlineWidth: 3,
          shadow: 2,
        });
        ctx.imageSmoothingEnabled = false;
        const iconX = isGrid ? rect.x + 28 : rect.x + rect.w / 2;
        const iconY = isGrid ? rect.y + 30 : rect.y + 38;
        if (!tryDrawCoreSprite(ctx, vm.assets ?? null, oldId, iconX, iconY, isGrid ? 32 : 42)) {
          const theme = inferCoreTheme(oldId);
          drawCoreIcon(ctx, iconX, iconY, isGrid ? 16 : 22, theme.icon, theme.accent, undefined);
        }
        ctx.save();
        ctx.font = font(900, isGrid ? 13 : 15);
        ctx.textAlign = isGrid ? "left" : "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        if (isGrid) {
          ctx.fillText(fitText(ctx, oldDef?.name ?? oldId, rect.w - 60), rect.x + 50, rect.y + 24);
          ctx.font = font(700, 10.5);
          ctx.fillStyle = "#5B4636";
          ctx.fillText(fitText(ctx, summarizeCoreShortTag(oldId), rect.w - 60), rect.x + 50, rect.y + 42);
        } else {
          ctx.fillText(fitText(ctx, oldDef?.name ?? oldId, rect.w - 20), rect.x + rect.w / 2, rect.y + 74);
          ctx.font = font(600, 11.5);
          ctx.fillStyle = "#5B4636";
          const descLines = wrapText(ctx, oldDef?.description ?? "", rect.w - 24).slice(0, 2);
          descLines.forEach((line, li) => {
            ctx.fillText(fitText(ctx, line, rect.w - 18), rect.x + rect.w / 2, rect.y + 92 + li * 15);
          });
        }
        const oldTag = summarizeCoreShortTag(oldId);
        const newTag = summarizeCoreShortTag(vm.pendingReplaceCoreId!);
        const diffRect: UiRect = {
          x: rect.x + 10,
          y: rect.y + rect.h - (isGrid ? 60 : 68),
          w: rect.w - 20,
          h: 20,
        };
        ctx.fillStyle = "#FEF3C7";
        ctx.fillRect(diffRect.x, diffRect.y, diffRect.w, diffRect.h);
        strokeRoundRect(ctx, diffRect.x, diffRect.y, diffRect.w, diffRect.h, 0, 1.5, "#D97706");
        ctx.textAlign = "center";
        ctx.font = font(800, 9.5);
        ctx.fillStyle = "#92400E";
        ctx.fillText(
          fitText(ctx, `失:${oldTag} → 得:${newTag}`, diffRect.w - 8),
          diffRect.x + diffRect.w / 2,
          diffRect.y + diffRect.h / 2 + 0.5,
        );
        ctx.restore();

        const btnRect: UiRect = {
          x: rect.x + 14,
          y: rect.y + rect.h - (isGrid ? 35 : 42),
          w: rect.w - 28,
          h: isGrid ? 26 : 32,
        };
        pixelPanel(ctx, btnRect.x, btnRect.y, btnRect.w, btnRect.h, {
          fill: hovered ? "#EF4444" : "#DC2626",
          outline: OUTLINE,
          light: "#FCA5A5",
          dark: "#991B1B",
          outlineWidth: 2.5,
          shadow: 0,
        });
        outlinedText(
          ctx,
          `替换 #${idx + 1}`,
          btnRect.x + btnRect.w / 2,
          btnRect.y + btnRect.h / 2 + 1,
          font(900, isGrid ? 11.5 : 12.5),
          "#FFFDF5",
          "#7F1D1D",
          2,
        );
      });

      cancelReplaceButton = { x: Math.round(panelX + (panelW - 160) / 2), y: panelY + panelH - 50, w: 160, h: 36 };
      pixelPanel(ctx, cancelReplaceButton.x, cancelReplaceButton.y, cancelReplaceButton.w, cancelReplaceButton.h, {
        fill: vm.hoveredCancelReplace ? "#CBD5E1" : "#E2E8F0",
        outline: OUTLINE,
        light: "#FFFFFF",
        dark: "#94A3B8",
        outlineWidth: 3,
        shadow: 2,
      });
      ctx.save();
      ctx.font = font(900, 13);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1E293B";
      ctx.fillText("返回重选", cancelReplaceButton.x + cancelReplaceButton.w / 2, cancelReplaceButton.y + cancelReplaceButton.h / 2 + 1);
      ctx.restore();
    }

    drawModalFeedbackBanner(ctx, modal, vm.feedbackBanner);
  } finally {
    ctx.restore();
  }

  return {
    backdrop,
    modal,
    choices,
    rerollButton,
    skipButton,
    replaceSlots,
    cancelReplaceButton,
  };
}

// ---------------------------------------------------------------------------
// 2. 转盘轻推 Nudge 控件（紧贴 SLOT_PANEL_RECT 左侧）
// ---------------------------------------------------------------------------

export interface NudgeDockLayout {
  /** 整个控件的可见底板矩形 */
  dock: UiRect;
  /** 「轻推 ×N」次数胶囊（展示用，非交互） */
  pill: UiRect;
  /** 3 列列号小胶囊 */
  columnLabels: [UiRect, UiRect, UiRect];
  /** 3 列 ↑ 按钮（上移该列 1 格） */
  upButtons: [UiRect, UiRect, UiRect];
  /** 3 列 ↓ 按钮（下移该列 1 格） */
  downButtons: [UiRect, UiRect, UiRect];
}

export interface NudgeHitBoxes {
  /** 3 列 ↑ 按钮命中矩形；禁用 / 无剩余次数时为 0 面积矩形 */
  upButtons: [UiRect, UiRect, UiRect];
  /** 3 列 ↓ 按钮命中矩形；禁用 / 无剩余次数时为 0 面积矩形 */
  downButtons: [UiRect, UiRect, UiRect];
  /** 「轻推 ×N」剩余次数胶囊 */
  pill: UiRect;
  /** 底板矩形（不含命中，仅用于避让 / 排版） */
  dock: UiRect;
  /** 当前是否可点击（enabled 且 nudgesRemaining > 0） */
  enabled: boolean;
  nudgesRemaining: number;
}

/**
 * 计算 Nudge 控件的几何布局（纯函数）。控件紧贴老虎机面板左缘，纵向从
 * 面板顶部下方展开，完全位于 `SLOT_PANEL_RECT` 之外，不遮挡 3×3 符号格、
 * 状态条与底部双按钮。
 */
export function getNudgeDockLayout(
  slotOriginX: number = SLOT_PANEL_RECT.x,
  slotOriginY: number = SLOT_PANEL_RECT.y
): NudgeDockLayout {
  const dockW = 152;
  const gapToPanel = 6;
  const pad = 10;
  const colW = 40;
  const colGap = 6;
  const dock: UiRect = {
    x: slotOriginX - gapToPanel - dockW,
    y: slotOriginY + 48,
    w: dockW,
    h: 178
  };
  const startX = dock.x + pad;
  const innerW = dock.w - pad * 2;
  const pill: UiRect = { x: startX, y: slotOriginY + 58, w: innerW, h: 36 };
  const labelY = slotOriginY + 146;
  const upY = slotOriginY + 100;
  const downY = slotOriginY + 170;
  const makeCols = (y: number): [UiRect, UiRect, UiRect] => [
    { x: startX, y, w: colW, h: 44 },
    { x: startX + (colW + colGap), y, w: colW, h: 44 },
    { x: startX + (colW + colGap) * 2, y, w: colW, h: 44 }
  ];
  return {
    dock,
    pill,
    columnLabels: makeCols(labelY).map((r) => ({ ...r, h: 22 })) as [
      UiRect,
      UiRect,
      UiRect
    ],
    upButtons: makeCols(upY),
    downButtons: makeCols(downY)
  };
}

function drawNudgeArrow(
  ctx: Ctx,
  rect: UiRect,
  direction: "up" | "down",
  active: boolean
): void {
  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(rect.y + rect.h / 2);
  // 像素按钮底板（可点态亮金 / 禁用态降明度）
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: active ? COLORS.gold : "#E5DBC8",
    light: active ? "#FFF6DF" : "#F5EFE2",
    dark: active ? COLORS.goldDeep : "#8C7458",
    outline: active ? OUTLINE : "#8C7458",
    outlineWidth: 4,
    shadow: active ? 3 : 2
  });
  // 像素箭头（阶梯三角 + 竖杆）：up 尖端朝上、down 尖端朝下
  const arrowColor = active ? COLORS.ink : "#A08B70";
  ctx.fillStyle = arrowColor;
  if (direction === "up") {
    // 三角：顶端窄、向下逐行变宽（尖端朝上）
    for (let i = 0; i < 4; i += 1) {
      const half = 2 + i * 2;
      ctx.fillRect(cx - half, cy - 6 + i * 2, half * 2, 2);
    }
    // 竖杆接在三角下方
    ctx.fillRect(cx - 2, cy + 2, 4, 8);
  } else {
    // 三角：顶端宽、向下逐行收窄（尖端朝下）
    for (let i = 0; i < 4; i += 1) {
      const half = 8 - i * 2;
      ctx.fillRect(cx - half, cy - 6 + i * 2, half * 2, 2);
    }
    // 竖杆接在三角上方
    ctx.fillRect(cx - 2, cy - 10, 4, 8);
  }
}

/**
 * 绘制转盘轻推 Nudge 控件：紧贴 `SLOT_PANEL_RECT` 左侧的「轻推 ×N」次数胶囊 +
 * 3 列列号 + 3 列 ↑/↓ 按钮。当 `enabled=false` 或 `nudgesRemaining<=0` 时按钮
 * 呈灰色禁用态，返回的 upButtons / downButtons 为 0 面积矩形（不可命中）。
 */
export function drawNudgeControls(
  ctx: Ctx,
  slotOriginX: number,
  slotOriginY: number,
  nudgesRemaining: number,
  enabled: boolean
): NudgeHitBoxes {
  const layout = getNudgeDockLayout(slotOriginX, slotOriginY);
  const remaining = Math.max(0, Math.floor(Number.isFinite(nudgesRemaining) ? nudgesRemaining : 0));
  const active = enabled === true && remaining > 0;
  const { dock, pill } = layout;

  ctx.save();
  try {
    // 底板（像素羊皮纸小面板，与 slotPanel 同语言）
    pixelPanel(ctx, dock.x, dock.y, dock.w, dock.h, {
      fill: COLORS.parchment,
      outlineWidth: 4,
      shadow: 5
    });
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, dock.x + 4, dock.y + 4, dock.w - 8, dock.h - 8, 16);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 253, 240, 0.7)";
    ctx.fillRect(dock.x, dock.y, dock.w, 58);
    ctx.fillStyle = "rgba(217, 147, 26, 0.12)";
    ctx.fillRect(dock.x, dock.y + dock.h - 22, dock.w, 22);
    ctx.restore();
    // 顶部像素铆钉
    for (const sx of [dock.x + 12, dock.x + dock.w - 16]) {
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(sx - 2, dock.y + 11, 8, 8);
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(sx, dock.y + 13, 4, 4);
    }

    // 「轻推 ×N」次数胶囊
    pixelPanel(ctx, pill.x, pill.y, pill.w, pill.h, {
      fill: active ? COLORS.gold : "#E5DBC8",
      light: active ? "#FFF6DF" : "#F5EFE2",
      dark: active ? COLORS.goldDeep : "#8C7458",
      outline: active ? OUTLINE : "#8C7458",
      outlineWidth: 4,
      shadow: 3
    });
    // 左侧小箭头徽记
    const iconX = pill.x + 19;
    const iconY = pill.y + pill.h / 2;
    starPath(ctx, iconX, iconY, 7.4, 3, 4, 0);
    ctx.fillStyle = active ? COLORS.crimson : "#9A805B";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = active ? OUTLINE : "#7A6650";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.save();
    ctx.font = font(900, 15);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = active ? COLORS.ink : "#6B5A44";
    ctx.fillText(
      fitText(ctx, `轻推 ×${remaining}`, pill.w - 44),
      pill.x + pill.w / 2 + 9,
      pill.y + pill.h / 2 + 0.8
    );
    ctx.restore();

    // 3 列列号 + 箭头
    for (let col = 0; col < 3; col += 1) {
      const labelRect = layout.columnLabels[col];
      fillRoundRect(ctx, labelRect.x, labelRect.y, labelRect.w, labelRect.h, 10, "#EAD8B2", 2, "#B79D75");
      ctx.save();
      ctx.font = font(800, 10.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = active ? COLORS.inkSoft : "#8A7A66";
      ctx.fillText(`列${col + 1}`, labelRect.x + labelRect.w / 2, labelRect.y + labelRect.h / 2 + 0.5);
      ctx.restore();

      drawNudgeArrow(ctx, layout.upButtons[col], "up", active);
      drawNudgeArrow(ctx, layout.downButtons[col], "down", active);
    }
  } finally {
    ctx.restore();
  }

  const zeroAt = (r: UiRect): UiRect => ({ x: r.x, y: r.y, w: 0, h: 0 });
  return {
    upButtons: active
      ? ([
          { ...layout.upButtons[0] },
          { ...layout.upButtons[1] },
          { ...layout.upButtons[2] }
        ] as [UiRect, UiRect, UiRect])
      : ([
          zeroAt(layout.upButtons[0]),
          zeroAt(layout.upButtons[1]),
          zeroAt(layout.upButtons[2])
        ] as [UiRect, UiRect, UiRect]),
    downButtons: active
      ? ([
          { ...layout.downButtons[0] },
          { ...layout.downButtons[1] },
          { ...layout.downButtons[2] }
        ] as [UiRect, UiRect, UiRect])
      : ([
          zeroAt(layout.downButtons[0]),
          zeroAt(layout.downButtons[1]),
          zeroAt(layout.downButtons[2])
        ] as [UiRect, UiRect, UiRect]),
    pill: { ...pill },
    dock: { ...dock },
    enabled: active,
    nudgesRemaining: remaining
  };
}

// ---------------------------------------------------------------------------
// 3. 战斗控制小组件（编队上限 / 1x·2x 倍速 / 道馆试炼 Fate Stones）
// ---------------------------------------------------------------------------

export interface FateStoneView {
  stoneId: string;
  name: string;
  /** 试炼评级（C / B / A），默认 "C" */
  tier?: "C" | "B" | "A";
  /** 当前进度值；questTarget 缺省时按 1 处理（可直接传 0..1 比例） */
  progress: number;
  /** 目标进度值，默认 1 */
  questTarget?: number;
  /** 是否已达成（达成后进度条满格并显示「已达成」） */
  completed?: boolean;
  /** 可选：任务条件描述（悬停 / 展开时展示） */
  questDescription?: string;
  /** 可选：奖励描述（展开行右侧展示） */
  rewardDescription?: string;
}

/** 战斗倍速档位（1x / 2x / 4x，最高 4x 保证像素动画清晰流畅） */
export type BattleSpeedMultiplier = 1 | 2 | 4;

export interface BattleChipViewModel {
  /** 当前阵容数量 */
  rosterCount: number;
  /** 当前编队上限（基础 5，可被天赋树提升至 6） */
  commandLimit: number;
  /** 当前战斗倍速：1 / 2 / 4 */
  speed: BattleSpeedMultiplier;
  /** 已解锁的最高战斗倍速（默认 4，传入 1/2 时展示锁定徽标与悬停提示） */
  maxUnlockedSpeed?: BattleSpeedMultiplier;
  /** 已接取的道馆试炼卡列表 */
  fateStones?: readonly FateStoneView[];
  /** 试炼徽章条是否处于展开状态（悬停由 vm.hoveredChip === "fate_stones" 驱动） */
  fateStonesExpanded?: boolean;
  /** 秘境水晶余额（传入时在右侧展示「商店 N」按钮） */
  crystals?: number;
  /** 水晶商店弹窗是否展开 */
  shopOpen?: boolean;
  /** 当前悬停的小组件（纯视觉 + 试炼悬停展开） */
  hoveredChip?: "formation" | "speed" | "fate_stones" | "shop" | null;
  /** 当前高亮的试炼卡 ID（纯视觉，可选） */
  activeFateStoneId?: string | null;
  /** 当前波次敌方词缀徽章（战斗中展示） */
  affixBadges?: ReadonlyArray<{ name: string; color: string }>;
  /** 可选：已加载资源库（用于 ui_pokeball / ui_crystal 像素图标） */
  assets?: LoadedAssetStore | null;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

export interface BattleChipHitBoxes {
  /** 1x / 2x 倍速切换按钮 */
  speedButton: UiRect;
  /** 道馆试炼 Fate Stones 徽章条（点击 / 悬停展开进度面板） */
  fateStoneToggle: UiRect;
  /** 编队上限胶囊（展示用，非交互） */
  formationPill: UiRect;
  /** 展开后的试炼进度面板矩形；未展开为 null */
  fateStonePanel: UiRect | null;
  /** 秘境水晶商店按钮 */
  shopButton?: UiRect | null;
}

const TIER_COLORS: Readonly<Record<"C" | "B" | "A", string>> = {
  C: "#3E7BEA",
  B: "#8B5CF6",
  A: "#E0431F",
};

function drawFateCrystal(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  // 六边形水晶徽记
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // 切面高光
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.72);
  ctx.lineTo(r * 0.52, -r * 0.08);
  ctx.lineTo(0, r * 0.18);
  ctx.lineTo(-r * 0.52, -r * 0.08);
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
  ctx.fill();
  fillCircle(ctx, -r * 0.28, -r * 0.34, Math.max(1, r * 0.16), "rgba(255, 253, 245, 0.92)", 0);
  ctx.restore();
}

function drawFastForwardGlyph(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  double: boolean,
  color: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  const s = size / 10;
  const drawOne = (ox: number): void => {
    ctx.beginPath();
    ctx.moveTo(ox - 4 * s, -5 * s);
    ctx.lineTo(ox + 4 * s, 0);
    ctx.lineTo(ox - 4 * s, 5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  if (double) {
    drawOne(-4 * s);
    drawOne(3.4 * s);
  } else {
    drawOne(0);
  }
  ctx.restore();
}

function drawFormationPill(
  ctx: Ctx,
  rect: UiRect,
  rosterCount: number,
  commandLimit: number,
  hovered: boolean
): void {
  const count = Math.max(0, Math.floor(rosterCount));
  const limit = Math.max(1, Math.floor(commandLimit));
  const full = count >= limit;
  if (hovered) {
    strokeRoundRect(ctx, rect.x - 3, rect.y - 3, rect.w + 6, rect.h + 6, 16, 3, "rgba(245, 184, 46, 0.8)");
  }
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill: COLORS.parchmentLight,
    outlineWidth: 4,
    shadow: 3
  });
  drawPokeballGlyph(
    ctx,
    rect.x + 22,
    rect.y + rect.h / 2,
    12,
    full ? COLORS.crimson : COLORS.blue,
    COLORS.white,
    2.8
  );
  ctx.save();
  ctx.font = font(900, 14.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = full ? "#B42B20" : COLORS.ink;
  ctx.fillText(
    fitText(ctx, `队 ${count}/${limit}`, rect.w - 44),
    rect.x + 40,
    rect.y + rect.h / 2 + 1
  );
  ctx.restore();
  if (full) {
    fillCircle(ctx, rect.x + rect.w - 13, rect.y + 12, 4.2, COLORS.crimson, 1.8, OUTLINE);
  }
}

function drawSpeedChip(
  ctx: Ctx,
  rect: UiRect,
  speed: BattleSpeedMultiplier,
  hovered: boolean,
  timeSec: number,
  maxUnlockedSpeed: BattleSpeedMultiplier = 4
): void {
  const fast = speed > 1;
  const lockedAll = maxUnlockedSpeed <= 1;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * (3.8 + speed * 1.1));
  const fill =
    speed === 4
      ? "#A855F7"
      : speed === 2
        ? COLORS.gold
        : COLORS.parchmentLight;
  const haloColor =
    speed === 4
      ? `rgba(168, 85, 247, ${(0.45 + pulse * 0.4).toFixed(2)})`
      : `rgba(245, 184, 46, ${(0.4 + pulse * 0.35).toFixed(2)})`;
  const textColor = speed >= 4 ? COLORS.white : fast ? COLORS.ink : COLORS.inkSoft;
  const iconColor = speed >= 4 ? "#FDE047" : fast ? COLORS.crimson : lockedAll ? "#94A3B8" : COLORS.inkSoft;

  if (fast) {
    strokeRoundRect(
      ctx,
      rect.x - 3,
      rect.y - 3,
      rect.w + 6,
      rect.h + 6,
      16,
      4,
      haloColor
    );
  } else if (hovered) {
    strokeRoundRect(
      ctx,
      rect.x - 3,
      rect.y - 3,
      rect.w + 6,
      rect.h + 6,
      16,
      3,
      lockedAll ? "rgba(148, 163, 184, 0.85)" : "rgba(245, 184, 46, 0.8)"
    );
  }
  pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
    fill,
    light: fast ? "rgba(255, 252, 232, 0.5)" : PIXEL_LIGHT,
    dark: fast ? "rgba(24, 24, 27, 0.35)" : PIXEL_DARK,
    outlineWidth: 4,
    shadow: 3
  });
  drawFastForwardGlyph(
    ctx,
    rect.x + 21,
    rect.y + rect.h / 2,
    15,
    fast,
    iconColor
  );
  ctx.save();
  ctx.font = font(900, 16);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = textColor;
  ctx.fillText(`${speed}x`, rect.x + 46, rect.y + rect.h / 2 + 1);
  ctx.restore();

  if (lockedAll) {
    // 右上角像素小锁（纯 fillRect，禁用 shadowBlur / 渐变）
    const lx = Math.round(rect.x + rect.w - 15);
    const ly = Math.round(rect.y + 4);
    ctx.fillStyle = "#475569";
    ctx.fillRect(lx + 2, ly, 6, 2);
    ctx.fillRect(lx + 1, ly + 2, 2, 3);
    ctx.fillRect(lx + 7, ly + 2, 2, 3);
    ctx.fillStyle = "#18181B";
    ctx.fillRect(lx - 1, ly + 4, 12, 9);
    ctx.fillStyle = "#F59E0B";
    ctx.fillRect(lx, ly + 5, 10, 7);
    ctx.fillStyle = "#18181B";
    ctx.fillRect(lx + 4, ly + 7, 2, 3);
  }
}

function drawSpeedTooltip(
  ctx: Ctx,
  anchor: UiRect,
  maxUnlockedSpeed: BattleSpeedMultiplier
): void {
  const text =
    maxUnlockedSpeed <= 1
      ? "星尘天赋树解锁 2x / 4x 加速"
      : "已解锁 2x · 星尘树可解锁 4x";
  ctx.save();
  ctx.font = font(900, 11.5);
  const w = Math.max(198, Math.ceil(ctx.measureText(text).width) + 22);
  const h = 28;
  const x = Math.round(Math.min(902 - w, Math.max(374, anchor.x + anchor.w / 2 - w / 2)));
  const y = Math.round(anchor.y + anchor.h + 8);
  ctx.fillStyle = "#18181B";
  ctx.fillRect(x + 2, y + 2, w, h);
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = maxUnlockedSpeed <= 1 ? "#F59E0B" : "#38BDF8";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FEF3C7";
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function drawFateStoneRow(
  ctx: Ctx,
  row: UiRect,
  stone: FateStoneView,
  active: boolean,
  timeSec: number
): void {
  const tier = stone.tier ?? "C";
  const tierColor = TIER_COLORS[tier];
  const target = stone.questTarget !== undefined && stone.questTarget > 0 ? stone.questTarget : 1;
  const rawProgress = Number.isFinite(stone.progress) ? stone.progress : 0;
  const completed = stone.completed === true;
  const ratio = completed ? 1 : clamp(rawProgress / target, 0, 1);
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4 + row.y * 0.05);

  const x = row.x;
  const y = row.y;
  const w = row.w;
  const h = row.h;

  // 行底板
  fillRoundRect(ctx, x, y, w, h, 12, completed ? "#E5F6E9" : active ? "#FFF3C4" : "#FBEFD3", 2.6, active || completed ? OUTLINE : "#D8C49E");

  // 评级圆章
  fillCircle(ctx, x + 22, y + 16, 11, tierColor, 2.4, OUTLINE);
  ctx.save();
  ctx.font = font(900, 11);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.white;
  ctx.lineJoin = "round";
  ctx.lineWidth = 2;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText(tier, x + 22, y + 16.6);
  ctx.fillText(tier, x + 22, y + 16.6);
  ctx.restore();
  if (active) {
    drawSparkle(ctx, x + 32, y + 7, 4 + pulse * 1.2, "#FFF3B0", 0.95);
  }

  // 名称
  ctx.save();
  ctx.font = font(900, 12.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = completed ? COLORS.greenDark : COLORS.ink;
  ctx.fillText(fitText(ctx, stone.name, w - 116), x + 40, y + 16);
  ctx.restore();

  // 右侧状态
  if (completed) {
    const tag: UiRect = { x: x + w - 60, y: y + 6, w: 52, h: 20 };
    fillRoundRect(ctx, tag.x, tag.y, tag.w, tag.h, 10, COLORS.green, 2.2, OUTLINE);
    ctx.save();
    ctx.font = font(900, 10.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.white;
    ctx.fillText("已达成", tag.x + tag.w / 2, tag.y + tag.h / 2 + 0.5);
    ctx.restore();
  } else {
    ctx.save();
    ctx.font = font(800, 11);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText(
      fitText(ctx, `${Math.max(0, Math.floor(rawProgress))}/${Math.max(1, Math.floor(target))}`, 58),
      x + w - 8,
      y + 16.5
    );
    ctx.restore();
  }

  // 进度条
  const barX = x + 40;
  const barY = y + 29;
  const barW = 160;
  const barH = 9;
  fillRoundRect(ctx, barX, barY, barW, barH, 5, "#E2CFA8", 2.2, OUTLINE);
  const fillW = Math.max(0, (barW - 4) * ratio);
  if (fillW > 1) {
    fillRoundRect(
      ctx,
      barX + 2,
      barY + 2,
      Math.max(4, fillW),
      barH - 4,
      3,
      completed ? COLORS.green : tierColor,
      0
    );
    fillRoundRect(
      ctx,
      barX + 2,
      barY + 2,
      Math.max(4, fillW),
      2.4,
      1.2,
      "rgba(255, 253, 245, 0.55)",
      0
    );
  }

  // 任务提示（置于进度条右侧，严格按剩余宽度裁剪）
  const questText = stone.questDescription?.trim() ?? "";
  const rewardText = stone.rewardDescription?.trim() ?? "";
  if (questText.length > 0 && questText !== rewardText) {
    const questX = barX + barW + 10;
    const questMaxW = x + w - questX - 10;
    if (questMaxW > 40) {
      ctx.save();
      ctx.font = font(600, 10.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = completed ? COLORS.greenDark : COLORS.inkSoft;
      ctx.fillText(fitText(ctx, questText, questMaxW), questX, barY + barH / 2 + 0.5);
      ctx.restore();
    }
  }

  // 奖励说明（独立第三行，完整可用宽度 w - 52）
  const detailLine =
    rewardText.length > 0 ? `奖励：${rewardText}` : questText;
  if (detailLine.length > 0) {
    const detailMaxW = x + w - barX - 12;
    ctx.save();
    ctx.font = font(700, 11);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = completed ? COLORS.greenDark : COLORS.inkMuted;
    ctx.fillText(fitText(ctx, detailLine, detailMaxW), barX, barY + 19);
    ctx.restore();
  }
}

/**
 * 绘制战斗控制小组件：编队上限胶囊（`队 3/5`）、战斗倍速按钮（`1x` / `2x`）与
 * 道馆试炼 Fate Stones 紧凑徽章条。徽章条悬停（`hoveredChip === "fate_stones"`）
 * 或 `fateStonesExpanded=true` 时展开进度面板。整体避开 `HUD_TOP_RECT` 与
 * `ROSTER_BAR_RECT`，并与 Nudge 控件横向错开不重叠。
 */
export function drawBattleControlChips(
  ctx: Ctx,
  vm: BattleChipViewModel
): BattleChipHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4);
  const chipY = HUD_TOP_RECT.y + HUD_TOP_RECT.h + 12;
  const chipH = 42;
  const formationPill: UiRect = { x: 374, y: chipY, w: 118, h: chipH };
  const speedButton: UiRect = { x: 500, y: chipY, w: 74, h: chipH };
  const fateStoneToggle: UiRect = { x: 582, y: chipY, w: 166, h: chipH };
  const shopButton: UiRect | null =
    vm.crystals !== undefined ? { x: 756, y: chipY, w: 142, h: chipH } : null;

  const stones = vm.fateStones ?? [];
  const completedCount = stones.filter((s) => s.completed === true).length;
  const expanded =
    vm.fateStonesExpanded === true || vm.hoveredChip === "fate_stones";
  // 1x / 2x / 4x 三档倍速；非法值回退到 1x
  const maxUnlockedSpeed: BattleSpeedMultiplier =
    vm.maxUnlockedSpeed === 1 || vm.maxUnlockedSpeed === 2 ? vm.maxUnlockedSpeed : 4;
  const speed: BattleSpeedMultiplier =
    vm.speed === 2 || vm.speed === 4 ? vm.speed : 1;

  // 展开面板几何（位于徽章条下方，右边缘 898 与商店按钮对齐，避开 910 老虎机面板）
  const panelX = 374;
  const panelY = chipY + chipH + 8;
  const panelW = 524;
  const rowH = 62;
  const rowStep = 68;
  const maxPanelBottom = ROSTER_BAR_RECT.y - 12;
  const maxPanelH = Math.max(96, maxPanelBottom - panelY);
  const maxRows = Math.max(1, Math.floor((maxPanelH - 42) / rowStep));
  const visibleStones = stones.slice(0, maxRows);
  const panelBodyH = visibleStones.length > 0 ? visibleStones.length * rowStep : 42;
  const panelWantedH = 32 + panelBodyH + 10;
  const panelH = Math.min(panelWantedH, maxPanelH);
  const fateStonePanel: UiRect | null = expanded
    ? { x: panelX, y: panelY, w: panelW, h: panelH }
    : null;

  ctx.save();
  try {
    // ---- 编队上限胶囊 ----
    drawFormationPill(
      ctx,
      formationPill,
      vm.rosterCount,
      vm.commandLimit,
      vm.hoveredChip === "formation"
    );

    // ---- 1x / 2x / 4x 倍速按钮 ----
    drawSpeedChip(
      ctx,
      speedButton,
      speed,
      vm.hoveredChip === "speed",
      timeSec,
      maxUnlockedSpeed
    );

    // ---- 道馆试炼 Fate Stones 徽章条 ----
    const toggleActive = expanded || vm.hoveredChip === "fate_stones";
    if (toggleActive) {
      strokeRoundRect(
        ctx,
        fateStoneToggle.x - 3,
        fateStoneToggle.y - 3,
        fateStoneToggle.w + 6,
        fateStoneToggle.h + 6,
        24,
        3,
        `rgba(245, 184, 46, ${(0.45 + pulse * 0.35).toFixed(2)})`
      );
    }
    pixelPanel(ctx, fateStoneToggle.x, fateStoneToggle.y, fateStoneToggle.w, fateStoneToggle.h, {
      fill: expanded ? "#FFF3C4" : COLORS.parchmentLight,
      outlineWidth: 4,
      shadow: 3
    });
    const crystalColor =
      completedCount > 0 && completedCount >= stones.length && stones.length > 0
        ? COLORS.green
        : COLORS.violet;
    drawFateCrystal(ctx, fateStoneToggle.x + 21, fateStoneToggle.y + fateStoneToggle.h / 2, 11, crystalColor);
    ctx.save();
    ctx.font = font(900, 13.5);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.ink;
    const toggleLabel = stones.length > 0 ? `试炼 ${completedCount}/${stones.length}` : "试炼 0";
    ctx.fillText(fitText(ctx, toggleLabel, fateStoneToggle.w - 62), fateStoneToggle.x + 38, fateStoneToggle.y + fateStoneToggle.h / 2 + 1);
    ctx.restore();
    // 展开 / 收起小箭头
    const caretX = fateStoneToggle.x + fateStoneToggle.w - 17;
    const caretY = fateStoneToggle.y + fateStoneToggle.h / 2;
    ctx.save();
    ctx.translate(caretX, caretY);
    if (expanded) {
      ctx.scale(1, -1);
    }
    ctx.beginPath();
    ctx.moveTo(-5, -2.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(5, -2.5);
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = COLORS.inkSoft;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();

    // ---- 展开的试炼进度面板 ----
    if (fateStonePanel) {
      const p = fateStonePanel;
      pixelPanel(ctx, p.x, p.y, p.w, p.h, {
        fill: COLORS.parchmentLight,
        outlineWidth: 4,
        shadow: 5
      });
      ctx.save();
      ctx.beginPath();
      roundRectPath(ctx, p.x + 4, p.y + 4, p.w - 8, p.h - 8, 16);
      ctx.clip();
      ctx.fillStyle = "rgba(245, 184, 46, 0.16)";
      ctx.fillRect(p.x, p.y, p.w, 30);
      ctx.restore();
      // 标题行
      ctx.save();
      ctx.font = font(900, 13);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.ink;
      ctx.fillText("道馆试炼 · Fate Stones", p.x + 24, p.y + 16);
      ctx.font = font(700, 10.5);
      ctx.textAlign = "right";
      ctx.fillStyle = COLORS.inkMuted;
      ctx.fillText("达成条件自动激活", p.x + p.w - 14, p.y + 16.5);
      ctx.restore();

      if (visibleStones.length > 0) {
        visibleStones.forEach((stone, i) => {
          const row: UiRect = {
            x: p.x + 8,
            y: p.y + 36 + i * rowStep,
            w: p.w - 16,
            h: rowH
          };
          drawFateStoneRow(
            ctx,
            row,
            stone,
            vm.activeFateStoneId === stone.stoneId,
            timeSec
          );
        });
      } else {
        ctx.save();
        ctx.font = font(700, 12);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.inkMuted;
        ctx.fillText("本局尚未接取道馆试炼", p.x + p.w / 2, p.y + 54);
        ctx.restore();
      }
    }

    // ---- 秘境水晶商店按钮（位于 x=756..898，避开老虎机面板）----
    if (shopButton && vm.crystals !== undefined) {
      const shopActive = vm.shopOpen === true || vm.hoveredChip === "shop";
      if (shopActive) {
        strokeRoundRect(
          ctx,
          shopButton.x - 3,
          shopButton.y - 3,
          shopButton.w + 6,
          shopButton.h + 6,
          16,
          3.5,
          `rgba(56, 189, 248, ${(0.55 + pulse * 0.35).toFixed(2)})`,
        );
      }
      pixelPanel(ctx, shopButton.x, shopButton.y, shopButton.w, shopButton.h, {
        fill: vm.shopOpen ? "#BAE6FD" : "#E0F2FE",
        outline: shopActive ? "#0284C7" : OUTLINE,
        light: "#F0F9FF",
        dark: "#7DD3FC",
        outlineWidth: 4,
        shadow: 3,
      });
      if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", shopButton.x + 22, shopButton.y + shopButton.h / 2, 24)) {
        drawDiamond(ctx, shopButton.x + 22, shopButton.y + shopButton.h / 2, 10, "#0EA5E9", 2.2);
        ctx.fillStyle = "#F0F9FF";
        ctx.fillRect(shopButton.x + 19, shopButton.y + shopButton.h / 2 - 5, 3, 3);
      }
      ctx.save();
      ctx.font = font(900, 14);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#0C4A6E";
      ctx.fillText(
        fitText(ctx, `商店 ${vm.crystals}`, shopButton.w - 48),
        shopButton.x + 39,
        shopButton.y + shopButton.h / 2 + 1,
      );
      ctx.restore();
      if (vm.crystals >= 2 && !vm.shopOpen) {
        fillCircle(ctx, shopButton.x + shopButton.w - 13, shopButton.y + 12, 4.5, "#0EA5E9", 1.8, OUTLINE);
      }
    }

    // ---- 敌方波次词缀徽章条（仅未展开试炼面板时显示） ----
    if (!expanded && vm.affixBadges && vm.affixBadges.length > 0) {
      let ax = 374;
      const ay = chipY + chipH + 8;
      ctx.save();
      ctx.font = font(900, 11.5);
      for (const badge of vm.affixBadges) {
        const label = `词缀·${badge.name}`;
        const bw = Math.max(76, Math.ceil(ctx.measureText(label).width) + 20);
        const bh = 24;
        fillRoundRect(ctx, ax, ay, bw, bh, 6, badge.color, 2.5, OUTLINE);
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.fillRect(ax + 3, ay + 3, bw - 6, 3);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.white;
        ctx.fillText(label, ax + bw / 2, ay + bh / 2 + 1);
        ax += bw + 8;
      }
      ctx.restore();
    }

    // ---- 悬停倍速按钮且未解锁全部档位时，在顶层绘制锁定/升级提示条 ----
    if (vm.hoveredChip === "speed" && maxUnlockedSpeed < 4) {
      drawSpeedTooltip(ctx, speedButton, maxUnlockedSpeed);
    }
  } finally {
    ctx.restore();
  }

  return {
    speedButton,
    fateStoneToggle,
    formationPill,
    fateStonePanel,
    shopButton,
  };
}

// ---------------------------------------------------------------------------
// 4. 锁定 / 解锁徽章按钮
// ---------------------------------------------------------------------------

/** 锁定徽章按钮边长（≥ 36 最小触控目标） */
export const LOCK_BADGE_SIZE = 40;

/**
 * 绘制紧凑锁定 / 解锁图标按钮（40×40）：
 * - `locked=true`：深色底板 + 金锁（已锁定防误吞）；
 * - `locked=false`：羊皮纸底板 + 灰色开锁（可被吞噬）。
 * `x, y` 为按钮左上角逻辑坐标；返回按钮命中矩形 `{ x, y, w: 40, h: 40 }`。
 */
export function drawLockBadgeButton(
  ctx: Ctx,
  x: number,
  y: number,
  locked: boolean
): UiRect {
  const rect: UiRect = { x, y, w: LOCK_BADGE_SIZE, h: LOCK_BADGE_SIZE };
  const cx = x + rect.w / 2;
  const cy = y + rect.h / 2;
  ctx.save();
  try {
    if (locked) {
      // 金锁：像素深棕底板 + 金色内框
      strokeRoundRect(ctx, x - 3, y - 3, rect.w + 6, rect.h + 6, 16, 3, "rgba(245, 184, 46, 0.6)");
      pixelPanel(ctx, x, y, rect.w, rect.h, {
        fill: "#3A2A22",
        light: "rgba(255, 224, 138, 0.3)",
        dark: "#1C1410",
        outlineWidth: 4,
        shadow: 3
      });
      strokeRoundRect(ctx, x + 5, y + 5, rect.w - 10, rect.h - 10, 16, 2, COLORS.gold);
      drawLockGlyph(ctx, cx, cy + 1.5, 24, true, COLORS.goldLight, COLORS.gold);
      drawSparkle(ctx, x + rect.w - 10, y + 9, 4.4, "#FFF3B0", 0.95);
    } else {
      // 灰开锁：像素羊皮纸底板 + 灰色开锁
      pixelPanel(ctx, x, y, rect.w, rect.h, {
        fill: "#EFE0C2",
        outlineWidth: 4,
        shadow: 3
      });
      drawLockGlyph(ctx, cx - 0.5, cy + 1.5, 24, false, "#9CA3AF", "#6B7280");
    }
  } finally {
    ctx.restore();
  }
  return rect;
}

// ---------------------------------------------------------------------------
// 5. 二阶「进化流派二选一」像素弹窗（P11a 新增，供 P11c 接管 main.ts 兜底渲染）
// ---------------------------------------------------------------------------

/** 二选一弹窗中的单张流派卡片视图 */
export interface PromotionChoiceOptionView {
  /** 分支 ID（`PromotionBranchDef.id`） */
  branchId: string;
  /** 分支名（如「太阳之力」） */
  branchName: string;
  /** 分支招式名（如「大字爆炎」） */
  skillName: string;
  /** 效果描述 */
  description: string;
  /** 分支原始阵营 ID（进阶阵营可能尚未解锁） */
  factionId: FactionId;
  /** 实际生效阵营 ID（未解锁时为回退后的基础阵营） */
  effectiveFactionId: FactionId;
  /** 当前阵容中该生效阵营的羁绊计数（用于展示 `cur → cur+1`） */
  currentCount: number;
  /** 可选：未解锁回退提示（如「进阶阵营未解锁，暂计入日照」） */
  fallbackNote?: string;
}

export interface PromotionChoiceHit {
  branchId: string;
  rect: UiRect;
}

export interface PromotionChoiceHitBoxes {
  /** 全屏遮罩（拦截点击穿透） */
  backdrop: UiRect;
  /** 弹窗主体矩形 */
  modal: UiRect;
  /** 2 张流派卡的命中矩形（按传入顺序） */
  choices: PromotionChoiceHit[];
}

export interface PromotionChoiceViewModel {
  /** 升阶形态名（用于标题「升阶进化 · {unitName} 流派二选一」） */
  unitName: string;
  /** 2 个候选分支（来自 `getSpeciesPromotionBranches` + `resolveEffectiveFaction`） */
  options: readonly [PromotionChoiceOptionView, PromotionChoiceOptionView];
  /** 悬停高亮的分支 ID（纯视觉，可选） */
  hoveredBranchId?: string | null;
  /** 可选：当前待选升阶流派的宝可梦总数（>1 时展示队列提示） */
  queueRemaining?: number;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

/** 按背景色亮度挑选可读的前景色（浅底用墨黑，深底用亮米白） */
function readableOn(hexColor: string): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (!m) return "#18181B";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.52 ? "#FFF9E8" : "#18181B";
}

/** 像素阵营徽章：`[日]` 方章 + 阵营名（硬描边）；返回占用宽度 */
function drawFactionBadge(
  ctx: Ctx,
  x: number,
  y: number,
  factionId: FactionId,
  labelMode: "full" | "short" | "none" = "full",
  labelColor: string = COLORS.ink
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
  ctx.fillStyle = readableOn(def.colorHex);
  ctx.fillText(def.badge, x + size / 2, y + size / 2 + 1);
  ctx.restore();
  if (labelMode === "none") return size;
  const label = labelMode === "short" ? def.shortName : def.name;
  ctx.save();
  ctx.font = font(900, 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = labelColor;
  ctx.fillText(label, x + size + 6, y + size / 2 + 1);
  const nameW = ctx.measureText(label).width;
  ctx.restore();
  return size + 6 + nameW;
}

function drawPromotionCard(
  ctx: Ctx,
  rect: UiRect,
  option: PromotionChoiceOptionView,
  hovered: boolean,
  timeSec: number
): void {
  const def = FACTIONS[option.effectiveFactionId];
  const isFallback = option.effectiveFactionId !== option.factionId;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
  const x = rect.x;
  const y = rect.y;
  const w = rect.w;
  const h = rect.h;

  if (hovered) {
    strokeRoundRect(
      ctx,
      x - 4,
      y - 4,
      w + 8,
      h + 8,
      16,
      4,
      `rgba(245, 184, 46, ${(0.55 + pulse * 0.35).toFixed(2)})`
    );
  }
  pixelPanel(ctx, x, y, w, h, {
    fill: COLORS.card,
    outline: hovered ? COLORS.gold : OUTLINE,
    outlineWidth: 4,
    shadow: 5
  });

  // 顶部阵营色带
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x + 4, y + 4, w - 8, 46);
  ctx.fillStyle = def.colorHex;
  ctx.fillRect(x + 4, y + 4, w - 8, 42);
  ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
  ctx.fillRect(x + 4, y + 4, w - 8, 4);

  // 阵营徽章 + 名称（色带上按底色亮度取可读前景）
  drawFactionBadge(
    ctx,
    x + 12,
    y + 14,
    option.effectiveFactionId,
    "full",
    readableOn(def.colorHex)
  );

  // 实时羁绊计数 cur → cur+1
  ctx.save();
  ctx.font = font(900, 14);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFFDF5";
  ctx.fillText(`${option.currentCount} → ${option.currentCount + 1}`, x + w - 14, y + 25);
  ctx.restore();

  // 分支名
  ctx.save();
  ctx.font = font(900, 18);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(fitText(ctx, option.branchName, w - 32), x + 16, y + 74);
  ctx.restore();

  // 招式名
  ctx.save();
  ctx.font = font(900, 14);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0284C7";
  ctx.fillText(fitText(ctx, `技能：${option.skillName}`, w - 32), x + 16, y + 102);
  ctx.restore();

  // 效果描述（自动换行）
  ctx.save();
  ctx.font = font(600, 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#4B3B2E";
  const lines = wrapText(ctx, option.description, w - 32).slice(0, 3);
  lines.forEach((line, li) => {
    ctx.fillText(fitText(ctx, line, w - 32), x + 16, y + 126 + li * 18);
  });
  ctx.restore();

  // 跨档激活醒目提示：选此项会让生效阵营跨过 2 / 4 / 6 激活档时高亮
  const nextCount = option.currentCount + 1;
  const crossedTier =
    def.tiers.find(
      (tier) => option.currentCount < tier.threshold && nextCount >= tier.threshold
    )?.threshold ?? null;
  if (crossedTier !== null) {
    const tag: UiRect = { x: x + 14, y: y + 174, w: w - 28, h: 22 };
    pixelPanel(ctx, tag.x, tag.y, tag.w, tag.h, {
      fill: COLORS.crimson,
      light: "#F87171",
      dark: "#7F1D1D",
      outlineWidth: 2,
      shadow: 2
    });
    drawSparkle(ctx, tag.x + 16, tag.y + tag.h / 2, 4.5 + pulse * 1.2, "#FFF7D6", 0.95);
    drawSparkle(ctx, tag.x + tag.w - 16, tag.y + tag.h / 2, 4 + pulse, "#FFF7D6", 0.9);
    ctx.save();
    ctx.font = font(900, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFF9E8";
    ctx.fillText(
      fitText(ctx, `选此项立即激活 ${crossedTier} 档！`, tag.w - 44),
      tag.x + tag.w / 2,
      tag.y + tag.h / 2 + 0.5
    );
    ctx.restore();
  }

  // 未解锁回退提示
  if (isFallback) {
    ctx.save();
    ctx.font = font(800, 12);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#B45309";
    const note = option.fallbackNote ?? `进阶阵营未解锁，暂计入${def.shortName}`;
    ctx.fillText(fitText(ctx, note, w - 32), x + 16, y + (crossedTier !== null ? 207 : 190));
    ctx.restore();
  }

  // 选择按钮
  const btn: UiRect = { x: x + 16, y: y + h - 50, w: w - 32, h: 36 };
  pixelPanel(ctx, btn.x, btn.y, btn.w, btn.h, {
    fill: def.colorHex,
    light: "rgba(255, 255, 255, 0.45)",
    dark: "rgba(24, 24, 27, 0.35)",
    outlineWidth: 4,
    shadow: hovered ? 4 : 3
  });
  ctx.save();
  ctx.font = font(900, 16);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = readableOn(def.colorHex);
  ctx.fillText("选择此流派", btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
  ctx.restore();
}

/**
 * 绘制二阶「进化流派二选一」像素弹窗：展示两张流派卡片（阵营徽章、分支名、
 * 招式名、效果描述、实时羁绊计数 `cur → cur+1` 与未解锁回退提示）。
 * 返回遮罩、弹窗与两张卡片的精确命中矩形。
 */
export function drawPromotionChoiceModal(
  ctx: Ctx,
  vm: PromotionChoiceViewModel
): PromotionChoiceHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal: UiRect = { x: 290, y: 162, w: 700, h: 396 };
  const choices: PromotionChoiceHit[] = [];
  const cardW = 304;
  const cardH = 268;
  const gap = 28;
  const startX = modal.x + Math.round((modal.w - (cardW * 2 + gap)) / 2);
  const cardY = modal.y + 102;

  ctx.save();
  try {
    // 全屏遮罩
    ctx.fillStyle = "rgba(24, 24, 27, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 弹窗外壳
    pixelPanel(ctx, modal.x, modal.y, modal.w, modal.h, {
      fill: COLORS.parchment,
      outlineWidth: 4,
      shadow: 6
    });
    // 顶部红色标题带
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(modal.x + 4, modal.y + 4, modal.w - 8, 56);
    ctx.fillStyle = COLORS.crimson;
    ctx.fillRect(modal.x + 4, modal.y + 4, modal.w - 8, 52);
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.fillRect(modal.x + 4, modal.y + 4, modal.w - 8, 4);

    ctx.save();
    ctx.font = font(900, 20);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFF9E8";
    ctx.fillText(
      fitText(ctx, `升阶进化 · ${vm.unitName} 流派二选一`, modal.w - 40),
      modal.x + modal.w / 2,
      modal.y + 30
    );
    ctx.restore();

    ctx.save();
    ctx.font = font(800, 12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.inkSoft;
    ctx.fillText("选择所属阵营并解锁满蓝自动释放的主动技能", modal.x + modal.w / 2, modal.y + 78);
    ctx.restore();

    if ((vm.queueRemaining ?? 0) > 1) {
      const qPill: UiRect = { x: modal.x + modal.w - 166, y: modal.y + 66, w: 146, h: 24 };
      fillRoundRect(ctx, qPill.x, qPill.y, qPill.w, qPill.h, 8, "#FEF3C7", 2.5, OUTLINE);
      ctx.save();
      ctx.font = font(900, 11);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#92400E";
      ctx.fillText(`待选队列 · 剩 ${vm.queueRemaining} 只`, qPill.x + qPill.w / 2, qPill.y + qPill.h / 2 + 0.5);
      ctx.restore();
    }

    vm.options.forEach((option, i) => {
      const rect: UiRect = {
        x: startX + i * (cardW + gap),
        y: cardY,
        w: cardW,
        h: cardH
      };
      choices.push({ branchId: option.branchId, rect });
      drawPromotionCard(ctx, rect, option, vm.hoveredBranchId === option.branchId, timeSec);
    });
  } finally {
    ctx.restore();
  }

  return { backdrop, modal, choices };
}

// ---------------------------------------------------------------------------
// 6. 左侧紧凑像素阵营羁绊条（P11a 新增，供 P11c 接管 main.ts 兜底渲染）
// ---------------------------------------------------------------------------

export interface FactionSynergyEntryView {
  factionId: FactionId;
  /** 当前阵容中该阵营的独立单位数（`computeActiveFactions` 的 count） */
  count: number;
  /** 当前已激活档位：0 / 2 / 4 / 6 */
  activeTier: 0 | 2 | 4 | 6;
  /** 下一档阈值；已满 6 时为 null */
  nextThreshold: 2 | 4 | 6 | null;
}

export interface FactionSynergyRowHit {
  factionId: FactionId;
  rect: UiRect;
}

export interface FactionSynergyBarHitBoxes {
  /** 整条羁绊条的外框矩形（避让用） */
  bar: UiRect;
  /** 每行阵营的命中矩形（悬停提示用） */
  rows: FactionSynergyRowHit[];
  /** 当前悬停展开的提示面板矩形；无悬停时为 null */
  tooltip: UiRect | null;
}

export interface FactionSynergyBarViewModel {
  /** 已激活及进行中的阵营摘要（建议传 `computeActiveFactions` 结果） */
  entries: readonly FactionSynergyEntryView[];
  /** 悬停高亮的阵营 ID（纯视觉 + 展开提示面板） */
  hoveredFactionId?: FactionId | null;
  /** 左上角原点 X，默认 14（紧贴左侧详情面板左缘） */
  originX?: number;
  /** 左上角原点 Y，默认 152 */
  originY?: number;
  /** 最多显示的行数，默认 5 */
  maxRows?: number;
  /** 呼吸 / 闪烁动画累计时间（秒），默认 0 */
  timeSec?: number;
}

const SYNERGY_ROW_W = 136;
const SYNERGY_ROW_H = 30;
const SYNERGY_ROW_GAP = 8;
const SYNERGY_TOOLTIP_W = 300;

/**
 * 绘制左侧紧凑像素阵营羁绊条：每行展示 `[徽章] 阵营简称  count/next`，
 * 已激活（≥2）行高亮金色进度，未激活行保持灰底；悬停时在右侧展开阵营说明
 * 与 2/4/6 三档效果。返回整条外框、每行命中矩形与悬停提示面板矩形。
 */
export function drawFactionSynergyBar(
  ctx: Ctx,
  vm: FactionSynergyBarViewModel
): FactionSynergyBarHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4);
  const ox = vm.originX ?? 14;
  const oy = vm.originY ?? 152;
  const maxRows = Math.max(1, Math.floor(vm.maxRows ?? 5));
  const entries = vm.entries.filter((e) => FACTIONS[e.factionId] !== undefined).slice(0, maxRows);
  const rows: FactionSynergyRowHit[] = [];

  const bar: UiRect = {
    x: ox - 2,
    y: oy - 2,
    w: SYNERGY_ROW_W + 4,
    h: Math.max(SYNERGY_ROW_H, entries.length * (SYNERGY_ROW_H + SYNERGY_ROW_GAP) - SYNERGY_ROW_GAP) + 4
  };

  let tooltip: UiRect | null = null;

  ctx.save();
  try {
    entries.forEach((entry, i) => {
      const def = FACTIONS[entry.factionId];
      const isActive = entry.activeTier >= 2;
      const rect: UiRect = {
        x: ox,
        y: oy + i * (SYNERGY_ROW_H + SYNERGY_ROW_GAP),
        w: SYNERGY_ROW_W,
        h: SYNERGY_ROW_H
      };
      rows.push({ factionId: entry.factionId, rect });
      const hovered = vm.hoveredFactionId === entry.factionId;

      if (hovered) {
        strokeRoundRect(
          ctx,
          rect.x - 3,
          rect.y - 3,
          rect.w + 6,
          rect.h + 6,
          16,
          3,
          `rgba(245, 184, 46, ${(0.55 + pulse * 0.35).toFixed(2)})`
        );
      }
      // 行底板（像素硬描边；已激活暖棕 / 未激活灰褐）
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4);
      ctx.fillStyle = isActive ? "#2B1E1A" : "#3F332D";
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      // 左侧阵营色块
      ctx.fillStyle = def.colorHex;
      ctx.fillRect(rect.x, rect.y, 24, rect.h);
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
      ctx.fillRect(rect.x, rect.y, 24, 2);

      ctx.save();
      ctx.font = font(900, 12);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = readableOn(def.colorHex);
      ctx.fillText(def.badge, rect.x + 12, rect.y + rect.h / 2 + 1);
      ctx.textAlign = "left";
      ctx.fillStyle = isActive ? "#FDE047" : "#E5E7EB";
      ctx.fillText(def.shortName, rect.x + 32, rect.y + rect.h / 2 + 1);
      ctx.textAlign = "right";
      const countLabel = entry.nextThreshold
        ? `${entry.count}/${entry.nextThreshold}`
        : `${entry.count}MAX`;
      ctx.fillStyle = isActive ? "#4ADE80" : "#CBD5E1";
      ctx.fillText(countLabel, rect.x + rect.w - 6, rect.y + rect.h / 2 + 1);
      ctx.restore();

      // 2/4/6 档位像素进度点
      for (let t = 0; t < 3; t += 1) {
        const threshold = (t + 1) * 2;
        const on = entry.count >= threshold;
        ctx.fillStyle = on ? "#4ADE80" : "#6B5A44";
        ctx.fillRect(rect.x + rect.w - 8 - (2 - t) * 8, rect.y + rect.h - 6, 6, 3);
      }
    });

    // 悬停提示面板
    const hoveredEntry = entries.find((e) => e.factionId === vm.hoveredFactionId);
    if (hoveredEntry) {
      const def = FACTIONS[hoveredEntry.factionId];
      const rowIndex = entries.indexOf(hoveredEntry);
      const tipH = 152;
      const tipX = ox + SYNERGY_ROW_W + 12;
      const tipY = Math.max(
        8,
        Math.min(
          LOGICAL_HEIGHT - tipH - 8,
          oy + rowIndex * (SYNERGY_ROW_H + SYNERGY_ROW_GAP) - 8
        )
      );
      tooltip = { x: tipX, y: tipY, w: SYNERGY_TOOLTIP_W, h: tipH };
      const tip = tooltip;
      pixelPanel(ctx, tip.x, tip.y, tip.w, tip.h, {
        fill: "#2B1E1A",
        light: "rgba(255, 246, 223, 0.25)",
        dark: "#120C0A",
        outlineWidth: 4,
        shadow: 4
      });
      // 标题行：阵营徽章 + 亮米白阵营全名（深底可读）
      drawFactionBadge(
        ctx,
        tip.x + 12,
        tip.y + 12,
        hoveredEntry.factionId,
        "full",
        "#FFF9E8"
      );
      ctx.save();
      ctx.font = font(800, 12);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = hoveredEntry.activeTier >= 2 ? "#FFD65C" : "#CBD5E1";
      ctx.fillText(
        fitText(
          ctx,
          hoveredEntry.nextThreshold
            ? `已激活 ${hoveredEntry.activeTier} · 下一档 ${hoveredEntry.nextThreshold}`
            : `已激活 ${hoveredEntry.activeTier} · 已满档`,
          tip.w - 24
        ),
        tip.x + tip.w - 12,
        tip.y + 22
      );
      // 分隔细线（亮金 2px 硬边）
      ctx.fillStyle = "rgba(255, 246, 223, 0.22)";
      ctx.fillRect(tip.x + 12, tip.y + 38, tip.w - 24, 2);
      // 阵营说明（放大到 14px，2 行）
      ctx.textAlign = "left";
      ctx.fillStyle = "#FFF9E8";
      ctx.font = font(600, 13);
      const descLines = wrapText(ctx, def.description, tip.w - 24).slice(0, 2);
      descLines.forEach((line, li) => {
        ctx.fillText(fitText(ctx, line, tip.w - 24), tip.x + 12, tip.y + 54 + li * 20);
      });
      // 2/4/6 档位效果（14px 高亮当前已激活档）
      def.tiers.forEach((tier, ti) => {
        const on = hoveredEntry.count >= tier.threshold;
        ctx.font = font(800, 13);
        ctx.fillStyle = on ? "#FFE08A" : "#A8A09B";
        ctx.fillText(
          fitText(ctx, `(${tier.threshold}) ${tier.summary}`, tip.w - 24),
          tip.x + 12,
          tip.y + 102 + ti * 18
        );
      });
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }

  return { bar, rows, tooltip };
}

// ---------------------------------------------------------------------------
// 7. 右下角双槽装备栏（核心 X/2 + 商店宝物 Y/3）+ 悬停说明浮窗
// ---------------------------------------------------------------------------

export interface ActiveCoreBarViewModel {
  coreIds: readonly string[];
  maxCores?: number;
  relicIds?: readonly CrystalShopItemId[];
  maxRelics?: number;
  assets?: LoadedAssetStore | null;
  hoveredCoreId?: string | null;
  hoveredRelicIndex?: number | null;
  hoveredEmptyKind?: "core" | "relic" | null;
  timeSec?: number;
}

export interface ActiveCoreBarHitBoxes {
  tray: UiRect;
  items: Array<{ coreId: string; rect: UiRect }>;
  relicItems: Array<{ index: number; itemId: CrystalShopItemId; rect: UiRect }>;
  emptyCoreRects: UiRect[];
  emptyRelicRects: UiRect[];
}

/** 缩放绘制商店像素图标，适合 40×40 槽位或 36×36 浮窗缩略图 */
function drawShopItemIconScaled(
  ctx: Ctx,
  kind: CrystalShopIconKind,
  cx: number,
  cy: number,
  accent: string,
  scale: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  drawShopItemPixelIcon(ctx, kind, 0, 0, accent);
  ctx.restore();
}

/**
 * 在主战场右下角（右侧紧贴老虎机 `x=898`、底边位于阵容托盘 `y=602` 上方）
 * 常驻绘制「核心 X/2」与「商店宝物 Y/3」双槽像素图标栏，鼠标悬停任一槽位时弹出说明浮窗。
 */
export function drawActiveCoreBar(
  ctx: Ctx,
  vm: ActiveCoreBarViewModel,
): ActiveCoreBarHitBoxes {
  const maxCores = Math.max(1, vm.maxCores ?? MAX_ACTIVE_CORES);
  const maxRelics = Math.max(1, vm.maxRelics ?? MAX_CRYSTAL_RELICS);
  const relicIds = vm.relicIds ?? [];

  const stacked = maxCores + maxRelics > 6;
  const iconSize = stacked ? 30 : 40;
  const gap = stacked ? 5 : 6;
  const padX = 8;
  const padY = stacked ? 5 : 6;
  const labelW = stacked ? 44 : 30;
  const dividerGap = stacked ? 0 : 14;
  const rightEdge = 898;
  const rowGap = 5;
  const trayH = stacked ? iconSize * 2 + rowGap + padY * 2 : iconSize + padY * 2;
  const trayY = ROSTER_BAR_RECT.y - trayH - 8;

  const coreSlotsW = maxCores * iconSize + Math.max(0, maxCores - 1) * gap;
  const relicSlotsW = maxRelics * iconSize + Math.max(0, maxRelics - 1) * gap;
  const trayW = stacked
    ? padX * 2 + labelW + 6 + Math.max(coreSlotsW, relicSlotsW)
    : padX * 2 + labelW + 4 + coreSlotsW + dividerGap + labelW + 4 + relicSlotsW;
  const trayX = Math.max(372, rightEdge - trayW);
  const tray: UiRect = { x: trayX, y: trayY, w: trayW, h: trayH };

  const items: Array<{ coreId: string; rect: UiRect }> = [];
  const relicItems: Array<{ index: number; itemId: CrystalShopItemId; rect: UiRect }> = [];
  const emptyCoreRects: UiRect[] = [];
  const emptyRelicRects: UiRect[] = [];
  const timeSec = vm.timeSec ?? 0;

  ctx.save();
  try {
    pixelPanel(ctx, tray.x, tray.y, tray.w, tray.h, {
      fill: "rgba(38, 30, 43, 0.92)",
      outline: OUTLINE,
      light: "#64536E",
      dark: "#140E17",
      outlineWidth: 3.5,
      shadow: 3,
    });

    // ---- 核心区标签 + 槽位 ----
    const coreRowY = tray.y + padY;
    let curX = tray.x + padX;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(900, stacked ? 9.5 : 10.5);
    ctx.fillStyle = vm.coreIds.length >= maxCores ? "#FBBF24" : "#FDE047";
    if (stacked) {
      ctx.fillText(`核 ${vm.coreIds.length}/${maxCores}`, curX + labelW / 2, coreRowY + iconSize / 2 + 0.5);
    } else {
      ctx.fillText("核心", curX + labelW / 2, tray.y + tray.h / 2 - 8);
      ctx.font = font(800, 9.5);
      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(`${vm.coreIds.length}/${maxCores}`, curX + labelW / 2, tray.y + tray.h / 2 + 9);
    }
    ctx.restore();
    curX += labelW + (stacked ? 6 : 4);

    let hoveredCoreRect: UiRect | null = null;
    let hoveredCoreId: string | null = null;
    let hoveredRelicRect: UiRect | null = null;
    let hoveredRelicIdx: number | null = null;
    let hoveredEmptyRect: UiRect | null = null;

    for (let i = 0; i < maxCores; i += 1) {
      const coreId = vm.coreIds[i];
      const rect: UiRect = { x: curX, y: coreRowY, w: iconSize, h: iconSize };
      if (coreId) {
        const def = getCoreDef(coreId);
        const rarity: RarityId = def?.rarity ?? "rare";
        const rarityColor = RARITY_COLORS[rarity];
        const hovered = vm.hoveredCoreId === coreId;
        const lift = hovered ? -2 : 0;
        items.push({ coreId, rect });
        if (hovered) {
          hoveredCoreRect = rect;
          hoveredCoreId = coreId;
          strokeRoundRect(ctx, rect.x - 2, rect.y + lift - 2, rect.w + 4, rect.h + 4, 8, 3, "#FDE047");
        }
        pixelPanel(ctx, rect.x, rect.y + lift, rect.w, rect.h, {
          fill: hovered ? "#3B2D44" : "#2D2433",
          outline: hovered ? "#FDE047" : rarityColor,
          light: "rgba(255, 253, 245, 0.25)",
          dark: "rgba(15, 10, 20, 0.55)",
          outlineWidth: 2.5,
          shadow: 0,
        });
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + lift + rect.h / 2;
        ctx.imageSmoothingEnabled = false;
        if (!tryDrawCoreSprite(ctx, vm.assets ?? null, coreId, cx, cy, stacked ? 24 : 32)) {
          const theme = inferCoreTheme(coreId);
          drawCoreIcon(ctx, cx, cy, stacked ? 14 : 18, theme.icon, theme.accent, undefined);
        }
      } else {
        emptyCoreRects.push(rect);
        if (vm.hoveredEmptyKind === "core" && !hoveredEmptyRect) {
          hoveredEmptyRect = rect;
        }
        pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
          fill: "#1B1520",
          outline: "#4A3E52",
          light: "#2B2233",
          dark: "#0F0A14",
          outlineWidth: 2,
          shadow: 0,
        });
        ctx.save();
        ctx.font = font(800, stacked ? 12 : 14);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#5B4E66";
        ctx.fillText("+", rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
        ctx.restore();
      }
      curX += iconSize + gap;
    }

    // ---- 分隔线（单行竖线 / 双行横线） ----
    const relicRowY = stacked ? coreRowY + iconSize + rowGap : tray.y + padY;
    if (stacked) {
      ctx.fillStyle = "rgba(255, 246, 223, 0.16)";
      ctx.fillRect(tray.x + 8, coreRowY + iconSize + 2, tray.w - 16, 1);
      curX = tray.x + padX;
    } else {
      const divX = curX - gap + Math.floor(dividerGap / 2);
      ctx.fillStyle = "rgba(255, 246, 223, 0.22)";
      ctx.fillRect(divX, tray.y + 8, 2, tray.h - 16);
      curX = curX - gap + dividerGap;
    }

    // ---- 水晶商店宝物区标签 + 槽位 ----
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(900, stacked ? 9.5 : 10.5);
    ctx.fillStyle = relicIds.length >= maxRelics ? "#38BDF8" : "#7DD3FC";
    if (stacked) {
      ctx.fillText(`宝 ${relicIds.length}/${maxRelics}`, curX + labelW / 2, relicRowY + iconSize / 2 + 0.5);
    } else {
      ctx.fillText("宝物", curX + labelW / 2, tray.y + tray.h / 2 - 8);
      ctx.font = font(800, 9.5);
      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(`${relicIds.length}/${maxRelics}`, curX + labelW / 2, tray.y + tray.h / 2 + 9);
    }
    ctx.restore();
    curX += labelW + (stacked ? 6 : 4);

    for (let i = 0; i < maxRelics; i += 1) {
      const itemId = relicIds[i];
      const rect: UiRect = { x: curX, y: relicRowY, w: iconSize, h: iconSize };
      if (itemId) {
        const def = CRYSTAL_SHOP_ITEMS[itemId];
        const accent = def?.accentColor ?? "#38BDF8";
        const hovered = vm.hoveredRelicIndex === i;
        const lift = hovered ? -2 : 0;
        relicItems.push({ index: i, itemId, rect });
        if (hovered) {
          hoveredRelicRect = rect;
          hoveredRelicIdx = i;
          strokeRoundRect(ctx, rect.x - 2, rect.y + lift - 2, rect.w + 4, rect.h + 4, 8, 3, "#7DD3FC");
        }
        pixelPanel(ctx, rect.x, rect.y + lift, rect.w, rect.h, {
          fill: hovered ? "#164E63" : "#1E293B",
          outline: hovered ? "#7DD3FC" : accent,
          light: "rgba(224, 242, 254, 0.28)",
          dark: "rgba(8, 47, 73, 0.65)",
          outlineWidth: 2.5,
          shadow: 0,
        });
        if (def) {
          if (
            !tryDrawUiSprite(
              ctx,
              vm.assets,
              `icon_shop_${itemId}`,
              rect.x + rect.w / 2,
              rect.y + lift + rect.h / 2,
              stacked ? 22 : 30,
            )
          ) {
            drawShopItemIconScaled(
              ctx,
              def.iconKind,
              rect.x + rect.w / 2,
              rect.y + lift + rect.h / 2,
              accent,
              stacked ? 0.44 : 0.58,
            );
          }
        }
      } else {
        emptyRelicRects.push(rect);
        if (vm.hoveredEmptyKind === "relic" && !hoveredEmptyRect) {
          hoveredEmptyRect = rect;
        }
        pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
          fill: "#111827",
          outline: "#334155",
          light: "#1E293B",
          dark: "#0B1120",
          outlineWidth: 2,
          shadow: 0,
        });
        ctx.save();
        ctx.font = font(800, stacked ? 12 : 14);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#475569";
        ctx.fillText("+", rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
        ctx.restore();
      }
      curX += iconSize + gap;
    }

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5);

    // ---- 悬停浮窗：核心 ----
    if (hoveredCoreId && hoveredCoreRect) {
      const def = getCoreDef(hoveredCoreId);
      const rarity: RarityId = def?.rarity ?? "rare";
      const rarityColor = RARITY_COLORS[rarity];
      const tipW = 286;
      const desc = def?.description ?? "已激活的转盘核心效果";
      ctx.save();
      ctx.font = font(600, 12.5);
      const descLines = wrapText(ctx, desc, tipW - 28).slice(0, 5);
      ctx.restore();
      const tipH = 62 + descLines.length * 19 + 12;
      const tipX = clamp(hoveredCoreRect.x + hoveredCoreRect.w / 2 - tipW / 2, 16, rightEdge - tipW);
      const tipY = Math.max(82, tray.y - tipH - 10);

      strokeRoundRect(ctx, tipX - 2, tipY - 2, tipW + 4, tipH + 4, 12, 2.5, `rgba(253, 224, 71, ${(0.35 + pulse * 0.25).toFixed(2)})`);
      pixelPanel(ctx, tipX, tipY, tipW, tipH, {
        fill: "#261E2B",
        outline: rarityColor,
        light: "#64536E",
        dark: "#120C16",
        outlineWidth: 3.5,
        shadow: 5,
      });

      ctx.imageSmoothingEnabled = false;
      if (!tryDrawCoreSprite(ctx, vm.assets ?? null, hoveredCoreId, tipX + 30, tipY + 30, 36)) {
        const theme = inferCoreTheme(hoveredCoreId);
        drawCoreIcon(ctx, tipX + 30, tipY + 30, 20, theme.icon, theme.accent, undefined);
      }

      ctx.save();
      ctx.font = font(900, 14.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFF9E8";
      ctx.fillText(fitText(ctx, def?.name ?? hoveredCoreId, tipW - 128), tipX + 54, tipY + 24);

      const tagW = 54;
      const tagRect: UiRect = { x: tipX + tipW - tagW - 12, y: tipY + 14, w: tagW, h: 20 };
      fillRoundRect(ctx, tagRect.x, tagRect.y, tagRect.w, tagRect.h, 10, rarityColor, 2, OUTLINE);
      ctx.font = font(900, 10.5);
      ctx.textAlign = "center";
      ctx.fillStyle = "#FFFDF5";
      ctx.fillText(RARITY_LABELS[rarity], tagRect.x + tagRect.w / 2, tagRect.y + tagRect.h / 2 + 0.5);

      ctx.font = font(700, 10.5);
      ctx.textAlign = "left";
      ctx.fillStyle = "#FDE047";
      ctx.fillText(`已装备核心 · 槽位上限 ${maxCores}`, tipX + 54, tipY + 42);

      ctx.fillStyle = "rgba(255, 246, 223, 0.2)";
      ctx.fillRect(tipX + 14, tipY + 56, tipW - 28, 2);

      ctx.font = font(600, 12.5);
      ctx.fillStyle = "#F5EFE0";
      descLines.forEach((line, i) => {
        ctx.fillText(fitText(ctx, line, tipW - 28), tipX + 14, tipY + 72 + i * 19);
      });
      ctx.restore();
    } else if (hoveredRelicIdx !== null && hoveredRelicRect) {
      // ---- 悬停浮窗：水晶商店宝物 ----
      const itemId = relicIds[hoveredRelicIdx];
      const def = CRYSTAL_SHOP_ITEMS[itemId];
      if (def) {
        const tipW = 296;
        ctx.save();
        ctx.font = font(600, 12.5);
        const descLines = wrapText(ctx, def.description, tipW - 28).slice(0, 5);
        ctx.restore();
        const tipH = 62 + descLines.length * 19 + 12;
        const tipX = clamp(hoveredRelicRect.x + hoveredRelicRect.w / 2 - tipW / 2, 16, rightEdge - tipW);
        const tipY = Math.max(82, tray.y - tipH - 10);

        strokeRoundRect(ctx, tipX - 2, tipY - 2, tipW + 4, tipH + 4, 12, 2.5, `rgba(125, 211, 252, ${(0.4 + pulse * 0.25).toFixed(2)})`);
        pixelPanel(ctx, tipX, tipY, tipW, tipH, {
          fill: "#0F172A",
          outline: def.accentColor,
          light: "#38BDF8",
          dark: "#020617",
          outlineWidth: 3.5,
          shadow: 5,
        });

        if (
          !tryDrawUiSprite(
            ctx,
            vm.assets,
            `icon_shop_${itemId}`,
            tipX + 30,
            tipY + 30,
            34,
          )
        ) {
          drawShopItemIconScaled(ctx, def.iconKind, tipX + 30, tipY + 30, def.accentColor, 0.56);
        }

        ctx.save();
        ctx.font = font(900, 14.5);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#F0F9FF";
        ctx.fillText(fitText(ctx, def.name, tipW - 150), tipX + 54, tipY + 24);

        const tagW = 86;
        const tagRect: UiRect = { x: tipX + tipW - tagW - 12, y: tipY + 14, w: tagW, h: 20 };
        fillRoundRect(ctx, tagRect.x, tagRect.y, tagRect.w, tagRect.h, 10, def.accentColor, 2, OUTLINE);
        ctx.font = font(900, 10);
        ctx.textAlign = "center";
        ctx.fillStyle = "#FFFDF5";
        ctx.fillText(fitText(ctx, def.shortTag, tagW - 8), tagRect.x + tagRect.w / 2, tagRect.y + tagRect.h / 2 + 0.5);

        ctx.font = font(700, 10.5);
        ctx.textAlign = "left";
        ctx.fillStyle = "#7DD3FC";
        ctx.fillText(`商店宝物 · 槽位 #${hoveredRelicIdx + 1}/${maxRelics}`, tipX + 54, tipY + 42);

        ctx.fillStyle = "rgba(125, 211, 252, 0.25)";
        ctx.fillRect(tipX + 14, tipY + 56, tipW - 28, 2);

        ctx.font = font(600, 12.5);
        ctx.fillStyle = "#E0F2FE";
        descLines.forEach((line, i) => {
          ctx.fillText(fitText(ctx, line, tipW - 28), tipX + 14, tipY + 72 + i * 19);
        });
        ctx.restore();
      }
    } else if (vm.hoveredEmptyKind && hoveredEmptyRect) {
      // ---- 悬停浮窗：空槽说明 ----
      const text =
        vm.hoveredEmptyKind === "core"
          ? `核心空槽（上限 ${maxCores}）· 转动充能（第 5/12/22… 转）三选一，满槽可替换`
          : `宝物空槽（上限 ${maxRelics}）· 顶部「商店」消耗水晶购买，满槽可替换`;
      ctx.save();
      ctx.font = font(700, 12);
      const tipW = Math.min(410, ctx.measureText(text).width + 28);
      const tipH = 34;
      const tipX = clamp(hoveredEmptyRect.x + hoveredEmptyRect.w / 2 - tipW / 2, 16, rightEdge - tipW);
      const tipY = tray.y - tipH - 8;
      pixelPanel(ctx, tipX, tipY, tipW, tipH, {
        fill: "#1E293B",
        outline: vm.hoveredEmptyKind === "core" ? "#FDE047" : "#38BDF8",
        light: "#475569",
        dark: "#0F172A",
        outlineWidth: 2.5,
        shadow: 3,
      });
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#F8FAFC";
      ctx.fillText(text, tipX + tipW / 2, tipY + tipH / 2 + 1);
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }

  return { tray, items, relicItems, emptyCoreRects, emptyRelicRects };
}

// ---------------------------------------------------------------------------
// 8. 秘境水晶商店弹窗（Slotbound Crystal Shop 像素风格）
// ---------------------------------------------------------------------------

export interface CrystalShopOfferView {
  index: number;
  itemId: CrystalShopItemId;
  category: CrystalShopCategory;
  name: string;
  cost: number;
  description: string;
  shortTag: string;
  accentColor: string;
  iconKind: CrystalShopIconKind;
  purchased: boolean;
  affordable: boolean;
  /** 可选：禁用原因（如满血时急救包显示「道馆生命已满」并置灰不可买） */
  disabledReason?: string;
}

export interface CrystalShopViewModel {
  crystals: number;
  offers: readonly CrystalShopOfferView[];
  rerollCost: number;
  canReroll: boolean;
  bonusSummary: string;
  equippedRelics?: readonly CrystalShopItemId[];
  maxRelics?: number;
  pendingReplaceOfferIndex?: number | null;
  hoveredReplaceSlotIndex?: number | null;
  hoveredCancelReplace?: boolean;
  hoveredOfferIndex?: number | null;
  hoveredReroll?: boolean;
  hoveredClose?: boolean;
  /** 可选：弹窗顶层内联提示条（确保报错/成功反馈永远不被商店弹窗遮挡） */
  feedbackBanner?: ModalFeedbackBanner | null;
  assets?: LoadedAssetStore | null;
  timeSec?: number;
}

export interface CrystalShopHitBoxes {
  backdrop: UiRect;
  modal: UiRect;
  closeButton: UiRect;
  rerollButton: UiRect;
  offers: Array<{ index: number; rect: UiRect; buyButton: UiRect }>;
  replaceSlots?: Array<{ slotIndex: number; itemId: CrystalShopItemId; rect: UiRect }>;
  cancelReplaceButton?: UiRect | null;
}

/** 10×10 简洁像素风商店道具图标（无外部贴图依赖，保持 manifest 117 项稳定） */
function drawShopItemPixelIcon(
  ctx: Ctx,
  kind: CrystalShopIconKind,
  cx: number,
  cy: number,
  accent: string,
): void {
  const s = 4;
  const px = (gx: number, gy: number, gw: number, gh: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + gx * s), Math.round(cy + gy * s), Math.round(gw * s), Math.round(gh * s));
  };

  ctx.save();
  switch (kind) {
    case "candy": // 神奇糖果
      px(-4, -3, 8, 6, OUTLINE);
      px(-3, -2, 6, 4, "#38BDF8");
      px(-3, -2, 2, 2, "#E0F2FE");
      px(-6, -2, 2, 4, "#0284C7");
      px(4, -2, 2, 4, "#0284C7");
      px(-1, -1, 2, 2, "#FFFDF5");
      break;
    case "potion": // PP极限提升剂
      px(-2, -6, 4, 2, OUTLINE);
      px(-1, -5, 2, 2, "#E2E8F0");
      px(-4, -3, 8, 8, OUTLINE);
      px(-3, -2, 6, 6, "#06B6D4");
      px(-3, -2, 6, 2, "#A5F3FC");
      px(-2, 1, 2, 2, "#ECFEFF");
      break;
    case "bracer": // 力量护腕
      px(-5, -3, 10, 6, OUTLINE);
      px(-4, -2, 8, 4, "#F97316");
      px(-4, -2, 8, 1, "#FDBA74");
      px(-2, -4, 4, 2, "#FDE047");
      px(-1, 2, 2, 2, "#9A3412");
      break;
    case "vest": // 特防背心
      px(-5, -5, 10, 10, OUTLINE);
      px(-4, -4, 3, 2, "#22C55E");
      px(1, -4, 3, 2, "#22C55E");
      px(-4, -2, 8, 6, "#16A34A");
      px(-2, -1, 4, 4, "#86EFAC");
      break;
    case "lucky_egg": // 幸运蛋
      px(-4, -5, 8, 10, OUTLINE);
      px(-3, -4, 6, 8, "#FEF3C7");
      px(-3, -4, 6, 3, "#FFFDF5");
      px(-2, -1, 4, 3, "#FACC15");
      px(-1, -2, 2, 1, "#FDE047");
      break;
    case "coin": // 护符金币
      px(-5, -5, 10, 10, OUTLINE);
      px(-4, -4, 8, 8, "#EAB308");
      px(-3, -3, 6, 6, "#FDE047");
      px(-1, -2, 2, 4, "#B45309");
      px(-2, -1, 4, 1, "#B45309");
      px(-3, -3, 2, 2, "#FEF9C3");
      break;
    case "claw": // 先制之爪
      px(-5, 1, 10, 4, OUTLINE);
      px(-4, 2, 8, 2, "#EC4899");
      px(-4, -4, 2, 6, OUTLINE);
      px(-3, -3, 1, 4, "#FDF2F8");
      px(-1, -5, 2, 7, OUTLINE);
      px(0, -4, 1, 5, "#FDF2F8");
      px(2, -3, 2, 5, OUTLINE);
      px(3, -2, 1, 3, "#FBCFE8");
      break;
    case "lever": // 大师轻推器
      px(-5, 2, 10, 3, OUTLINE);
      px(-4, 3, 8, 1, "#64748B");
      px(-1, -4, 2, 7, OUTLINE);
      px(0, -3, 1, 5, "#CBD5E1");
      px(-3, -6, 6, 4, OUTLINE);
      px(-2, -5, 4, 2, "#3B82F6");
      px(-1, -5, 1, 1, "#DBEAFE");
      break;
    case "medkit": // 道馆急救包
      px(-5, -4, 10, 8, OUTLINE);
      px(-4, -3, 8, 6, "#FFFDF5");
      px(-2, -6, 4, 2, "#EF4444");
      px(-1, -2, 2, 4, "#EF4444");
      px(-2, -1, 4, 2, "#EF4444");
      break;
    case "egg": // 神秘孵蛋箱
      px(-4, -5, 8, 10, OUTLINE);
      px(-3, -4, 6, 8, "#FFFBEB");
      px(-2, -2, 2, 2, "#22C55E");
      px(1, 0, 2, 2, "#EAB308");
      px(-3, 2, 2, 2, "#38BDF8");
      break;
    case "nugget": // 金珠礼包
      px(-4, -3, 8, 7, OUTLINE);
      px(-3, -2, 6, 5, "#F59E0B");
      px(-2, -3, 4, 2, "#FDE047");
      px(-2, -1, 2, 2, "#FEF08A");
      px(1, 1, 2, 1, "#B45309");
      break;
    case "disc": // 技能光盘
      px(-5, -5, 10, 10, OUTLINE);
      px(-4, -4, 8, 8, "#A855F7");
      px(-3, -3, 3, 2, "#E9D5FF");
      px(1, 1, 3, 2, "#E9D5FF");
      px(-2, -2, 4, 4, OUTLINE);
      px(-1, -1, 2, 2, "#FFFDF5");
      break;
    default:
      px(-4, -4, 8, 8, accent);
      break;
  }
  ctx.restore();
}

export function drawCrystalShopModal(
  ctx: Ctx,
  vm: CrystalShopViewModel,
): CrystalShopHitBoxes {
  const timeSec = vm.timeSec ?? 0;
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal: UiRect = { x: 186, y: 106, w: 908, h: 506 };
  const closeButton: UiRect = { x: modal.x + modal.w - 54, y: modal.y + 18, w: 36, h: 34 };
  const rerollButton: UiRect = {
    x: Math.round(modal.x + (modal.w - 266) / 2),
    y: modal.y + modal.h - 62,
    w: 266,
    h: 40,
  };
  const offers: Array<{ index: number; rect: UiRect; buyButton: UiRect }> = [];
  const replaceSlots: Array<{ slotIndex: number; itemId: CrystalShopItemId; rect: UiRect }> = [];
  let cancelReplaceButton: UiRect | null = null;
  const equippedRelics = vm.equippedRelics ?? [];
  const maxRelics = vm.maxRelics ?? MAX_CRYSTAL_RELICS;
  const isRelicsFull = equippedRelics.length >= maxRelics;

  const cardW = 266;
  const cardH = 324;
  const gap = 22;
  const totalW = vm.offers.length * cardW + Math.max(0, vm.offers.length - 1) * gap;
  const startX = modal.x + (modal.w - totalW) / 2;
  const cardY = modal.y + 96;

  ctx.save();
  try {
    drawModalBackdrop(ctx, timeSec);

    pixelPanel(ctx, modal.x, modal.y, modal.w, modal.h, {
      fill: "#F0F9FF",
      outline: OUTLINE,
      light: "#FFFFFF",
      dark: "#7DD3FC",
      outlineWidth: 4,
      shadow: 6,
    });

    // 顶部青蓝缎带标题
    const ribbonW = 420;
    const ribbon: UiRect = {
      x: modal.x + (modal.w - ribbonW) / 2,
      y: modal.y - 26,
      w: ribbonW,
      h: 54,
    };
    pixelPanel(ctx, ribbon.x, ribbon.y, ribbon.w, ribbon.h, {
      fill: "#0EA5E9",
      light: "#BAE6FD",
      dark: "#0369A1",
      outlineWidth: 4,
      shadow: 4,
    });
    if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", ribbon.x + 42, ribbon.y + ribbon.h / 2, 26)) {
      drawDiamond(ctx, ribbon.x + 42, ribbon.y + ribbon.h / 2, 11, "#E0F2FE", 2.4);
    }
    if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", ribbon.x + ribbon.w - 42, ribbon.y + ribbon.h / 2, 26)) {
      drawDiamond(ctx, ribbon.x + ribbon.w - 42, ribbon.y + ribbon.h / 2, 11, "#E0F2FE", 2.4);
    }
    outlinedText(
      ctx,
      "秘境水晶商店",
      ribbon.x + ribbon.w / 2,
      ribbon.y + ribbon.h / 2 + 1,
      font(900, 23),
      "#FFFDF5",
      "#0C4A6E",
      3,
    );

    // 左上角水晶余额徽章
    const balPill: UiRect = { x: modal.x + 24, y: modal.y + 19, w: 126, h: 32 };
    pixelPanel(ctx, balPill.x, balPill.y, balPill.w, balPill.h, {
      fill: "#0C4A6E",
      outline: OUTLINE,
      light: "#0284C7",
      dark: "#082F49",
      outlineWidth: 3,
      shadow: 2,
    });
    if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", balPill.x + 22, balPill.y + balPill.h / 2, 22)) {
      drawDiamond(ctx, balPill.x + 22, balPill.y + balPill.h / 2, 9.5, "#38BDF8", 2);
    }
    ctx.save();
    ctx.font = font(900, 14);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#E0F2FE";
    ctx.fillText(`${vm.crystals} 水晶`, balPill.x + 38, balPill.y + balPill.h / 2 + 1);
    ctx.restore();

    // 宝物槽容量徽章
    const relicPill: UiRect = { x: balPill.x + balPill.w + 10, y: modal.y + 19, w: 112, h: 32 };
    pixelPanel(ctx, relicPill.x, relicPill.y, relicPill.w, relicPill.h, {
      fill: isRelicsFull ? "#FEF3C7" : "#E0F2FE",
      outline: isRelicsFull ? "#D97706" : "#0369A1",
      light: "#FFFFFF",
      dark: isRelicsFull ? "#F59E0B" : "#7DD3FC",
      outlineWidth: 3,
      shadow: 2,
    });
    ctx.save();
    ctx.font = font(900, 12.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isRelicsFull ? "#92400E" : "#0C4A6E";
    ctx.fillText(`宝物 ${equippedRelics.length}/${maxRelics}`, relicPill.x + relicPill.w / 2, relicPill.y + relicPill.h / 2 + 1);
    ctx.restore();

    // 右上角关闭按钮
    pixelPanel(ctx, closeButton.x, closeButton.y, closeButton.w, closeButton.h, {
      fill: vm.hoveredClose ? "#F87171" : "#EF4444",
      outline: OUTLINE,
      light: "#FCA5A5",
      dark: "#991B1B",
      outlineWidth: 3,
      shadow: 2,
    });
    outlinedText(
      ctx,
      "×",
      closeButton.x + closeButton.w / 2,
      closeButton.y + closeButton.h / 2,
      font(900, 20),
      "#FFFDF5",
      "#7F1D1D",
      2,
    );

    // 被动加成摘要条
    ctx.save();
    ctx.font = font(800, 12.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#0C4A6E";
    ctx.fillText(
      fitText(ctx, vm.bonusSummary, modal.w - 80),
      modal.x + modal.w / 2,
      modal.y + 66,
    );
    ctx.restore();

    // 商品卡片
    vm.offers.forEach((offer, i) => {
      const x = startX + i * (cardW + gap);
      const hovered = vm.hoveredOfferIndex === offer.index && !offer.purchased;
      const lift = hovered ? -5 : 0;
      const y = cardY + lift;
      const rect: UiRect = { x, y: cardY, w: cardW, h: cardH };
      const buyButton: UiRect = { x: x + 16, y: cardY + cardH - 54, w: cardW - 32, h: 40 };
      offers.push({ index: offer.index, rect, buyButton });

      if (hovered) {
        strokeRoundRect(ctx, x - 4, y - 4, cardW + 8, cardH + 8, 16, 3.5, "#FDE047");
      }

      pixelPanel(ctx, x, y, cardW, cardH, {
        fill: offer.purchased ? "#E2E8F0" : COLORS.card,
        outline: hovered ? "#0284C7" : OUTLINE,
        light: "#FFFFFF",
        dark: offer.purchased ? "#CBD5E1" : "#E2CFA8",
        outlineWidth: 4,
        shadow: 4,
      });

      // 顶部色带
      ctx.save();
      ctx.beginPath();
      roundRectPath(ctx, x + 4, y + 4, cardW - 8, cardH - 8, 14);
      ctx.clip();
      ctx.fillStyle = offer.purchased ? "#94A3B8" : offer.accentColor;
      ctx.fillRect(x, y, cardW, 96);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(x, y, cardW, 18);
      ctx.restore();

      // 短标签
      fillRoundRect(
        ctx,
        x + 12,
        y + 10,
        106,
        22,
        11,
        "rgba(24,24,27,0.62)",
        2,
        "#FFFDF5",
      );
      ctx.save();
      ctx.font = font(800, 10.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFDF5";
      ctx.fillText(fitText(ctx, offer.shortTag, 94), x + 65, y + 21.5);
      ctx.restore();

      // 右上角类别徽章（区分「装备宝物」占槽 vs「即时消耗」）
      const isPassive = offer.category === "passive";
      fillRoundRect(
        ctx,
        x + cardW - 76,
        y + 10,
        64,
        22,
        11,
        isPassive ? "#0C4A6E" : "#3F6212",
        2,
        "#FFFDF5",
      );
      ctx.save();
      ctx.font = font(800, 10);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = isPassive ? "#7DD3FC" : "#BEF264";
      ctx.fillText(isPassive ? "装备宝物" : "即时消耗", x + cardW - 44, y + 21.5);
      ctx.restore();

      // 像素图标圆底座（优先使用 A06 icon_shop_* 像素贴图）
      const iconCx = x + cardW / 2;
      const iconCy = y + 72;
      fillCircle(ctx, iconCx, iconCy, 34, offer.purchased ? "#CBD5E1" : "#FFFDF5", 4, OUTLINE);
      ctx.save();
      if (offer.purchased) ctx.globalAlpha = 0.45;
      if (!tryDrawUiSprite(ctx, vm.assets, `icon_shop_${offer.itemId}`, iconCx, iconCy, 48)) {
        drawShopItemPixelIcon(ctx, offer.iconKind, iconCx, iconCy, offer.accentColor);
      }
      ctx.restore();

      // 名称
      ctx.save();
      ctx.font = font(900, 19);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = offer.purchased ? "#64748B" : COLORS.ink;
      ctx.fillText(fitText(ctx, offer.name, cardW - 24), x + cardW / 2, y + 132);
      ctx.restore();

      // 效果描述（自适应字号与行距，避免长描述被截断成省略号）
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = offer.purchased ? "#64748B" : "#5B4636";
      ctx.font = font(600, 12.5);
      let descLines = wrapText(ctx, offer.description, cardW - 32);
      let lineStep = 19;
      let startY = y + 162;
      if (descLines.length > 4) {
        ctx.font = font(600, 11);
        descLines = wrapText(ctx, offer.description, cardW - 26).slice(0, 5);
        lineStep = 16.5;
        startY = y + 158;
      }
      descLines.forEach((line, li) => {
        ctx.fillText(fitText(ctx, line, cardW - 18), x + cardW / 2, startY + li * lineStep);
      });
      ctx.restore();

      // 购买按钮
      const isDisabled = Boolean(offer.disabledReason) && !offer.purchased;
      const canBuy = !offer.purchased && offer.affordable && !isDisabled;
      const drawBtnY = buyButton.y + lift;
      pixelPanel(ctx, buyButton.x, drawBtnY, buyButton.w, buyButton.h, {
        fill: offer.purchased
          ? "#CBD5E1"
          : canBuy
            ? hovered
              ? "#22C55E"
              : "#16A34A"
            : "#94A3B8",
        outline: OUTLINE,
        light: canBuy ? "#86EFAC" : "#E2E8F0",
        dark: canBuy ? "#15803D" : "#64748B",
        outlineWidth: 3.5,
        shadow: 2,
      });
      if (!offer.purchased && !isDisabled) {
        if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", buyButton.x + 30, drawBtnY + buyButton.h / 2, 20)) {
          drawDiamond(ctx, buyButton.x + 30, drawBtnY + buyButton.h / 2, 8.5, "#7DD3FC", 2);
        }
      }
      outlinedText(
        ctx,
        offer.purchased
          ? "已售罄"
          : isDisabled
            ? (offer.disabledReason ?? "不可购买")
            : canBuy
              ? `购买 · ${offer.cost} 水晶`
              : `水晶不足（${offer.cost}）`,
        buyButton.x + buyButton.w / 2 + (offer.purchased || isDisabled ? 0 : 8),
        drawBtnY + buyButton.h / 2 + 1,
        font(900, 14),
        offer.purchased ? "#475569" : "#FFFDF5",
        offer.purchased ? "" : canBuy ? "#14532D" : "#334155",
        offer.purchased ? 0 : 2.5,
      );
    });

    // 底部刷新货架按钮
    const canReroll = vm.canReroll;
    const hoveredReroll = vm.hoveredReroll === true && canReroll;
    pixelPanel(ctx, rerollButton.x, rerollButton.y, rerollButton.w, rerollButton.h, {
      fill: canReroll ? (hoveredReroll ? "#38BDF8" : "#0EA5E9") : "#CBD5E1",
      outline: canReroll ? (hoveredReroll ? "#FDE047" : OUTLINE) : "#64748B",
      light: canReroll ? "#BAE6FD" : "#E2E8F0",
      dark: canReroll ? "#0369A1" : "#94A3B8",
      outlineWidth: 3.5,
      shadow: 3,
    });
    if (!tryDrawUiSprite(ctx, vm.assets, "ui_crystal", rerollButton.x + 26, rerollButton.y + rerollButton.h / 2, 20)) {
      drawDiamond(
        ctx,
        rerollButton.x + 26,
        rerollButton.y + rerollButton.h / 2,
        9,
        canReroll ? "#E0F2FE" : "#94A3B8",
        2,
      );
    }
    outlinedText(
      ctx,
      canReroll
        ? `刷新货架（消耗 ${vm.rerollCost} 水晶）`
        : `水晶不足（需 ${vm.rerollCost} 水晶）`,
      rerollButton.x + rerollButton.w / 2 + 10,
      rerollButton.y + rerollButton.h / 2 + 1,
      font(900, 13.5),
      canReroll ? "#FFFDF5" : "#475569",
      canReroll ? "#0C4A6E" : "",
      canReroll ? 3 : 0,
    );

    // 二级替换面板：宝物槽已满时购入被动宝物，选择要替换的旧宝物（4~6 槽自动 2×3 网格）
    if (
      vm.pendingReplaceOfferIndex !== null &&
      vm.pendingReplaceOfferIndex !== undefined &&
      equippedRelics.length > 0
    ) {
      const incomingOffer = vm.offers[vm.pendingReplaceOfferIndex];
      const rCount = equippedRelics.length;
      const isGrid = rCount > 3;
      const panelW = isGrid ? 820 : 796;
      const panelH = isGrid ? 430 : 368;
      const panelX = Math.round(modal.x + (modal.w - panelW) / 2);
      const panelY = Math.round(modal.y + (modal.h - panelH) / 2 + 6);

      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(modal.x + 4, modal.y + 4, modal.w - 8, modal.h - 8);

      pixelPanel(ctx, panelX, panelY, panelW, panelH, {
        fill: "#F0F9FF",
        outline: "#0284C7",
        light: "#FFFFFF",
        dark: "#7DD3FC",
        outlineWidth: 4,
        shadow: 6,
      });

      outlinedText(
        ctx,
        `宝物槽已满（${equippedRelics.length}/${maxRelics}）· 选择要替换的旧宝物`,
        panelX + panelW / 2,
        panelY + 28,
        font(900, 17),
        "#0C4A6E",
        "",
        0,
      );

      if (incomingOffer) {
        const preview: UiRect = { x: panelX + 24, y: panelY + 50, w: panelW - 48, h: 48 };
        pixelPanel(ctx, preview.x, preview.y, preview.w, preview.h, {
          fill: "#E0F2FE",
          outline: incomingOffer.accentColor,
          light: "#FFFFFF",
          dark: "#BAE6FD",
          outlineWidth: 3,
          shadow: 0,
        });
        if (
          !tryDrawUiSprite(
            ctx,
            vm.assets,
            `icon_shop_${incomingOffer.itemId}`,
            preview.x + 30,
            preview.y + preview.h / 2,
            32,
          )
        ) {
          drawShopItemIconScaled(
            ctx,
            incomingOffer.iconKind,
            preview.x + 30,
            preview.y + preview.h / 2,
            incomingOffer.accentColor,
            0.5,
          );
        }
        ctx.save();
        ctx.font = font(900, 12.5);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#0C4A6E";
        ctx.fillText(
          fitText(
            ctx,
            `新购入：${incomingOffer.name}（${incomingOffer.cost} 水晶）— ${incomingOffer.shortTag} · ${incomingOffer.description}`,
            preview.w - 64,
          ),
          preview.x + 54,
          preview.y + preview.h / 2 + 1,
        );
        ctx.restore();
      }

      const cols = isGrid ? 3 : rCount;
      const rGapX = isGrid ? 16 : 18;
      const rGapY = 12;
      const rCardW = isGrid
        ? Math.floor((panelW - 48 - (cols - 1) * rGapX) / cols)
        : Math.min(234, Math.floor((panelW - 48 - (rCount - 1) * rGapX) / Math.max(1, rCount)));
      const rCardH = isGrid ? 122 : 186;
      const rTotalW = cols * rCardW + Math.max(0, cols - 1) * rGapX;
      const rStartX = panelX + Math.round((panelW - rTotalW) / 2);
      const rStartY = panelY + (isGrid ? 112 : 118);

      equippedRelics.forEach((oldId, idx) => {
        const oldDef = CRYSTAL_SHOP_ITEMS[oldId];
        const hovered = vm.hoveredReplaceSlotIndex === idx;
        const colIdx = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const rect: UiRect = {
          x: rStartX + colIdx * (rCardW + rGapX),
          y: rStartY + rowIdx * (rCardH + rGapY),
          w: rCardW,
          h: rCardH,
        };
        replaceSlots.push({ slotIndex: idx, itemId: oldId, rect });

        if (hovered) {
          strokeRoundRect(ctx, rect.x - 3, rect.y - 3, rect.w + 6, rect.h + 6, 12, 3, "#EF4444");
        }
        pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
          fill: hovered ? "#FEE2E2" : "#FFFDF5",
          outline: hovered ? "#DC2626" : oldDef?.accentColor ?? "#38BDF8",
          light: "#FFFFFF",
          dark: "#CBD5E1",
          outlineWidth: 3,
          shadow: 2,
        });
        if (oldDef) {
          const ix = isGrid ? rect.x + 28 : rect.x + rect.w / 2;
          const iy = isGrid ? rect.y + 30 : rect.y + 38;
          if (!tryDrawUiSprite(ctx, vm.assets, `icon_shop_${oldId}`, ix, iy, isGrid ? 30 : 40)) {
            drawShopItemIconScaled(ctx, oldDef.iconKind, ix, iy, oldDef.accentColor, isGrid ? 0.44 : 0.56);
          }
        }
        ctx.save();
        ctx.font = font(900, isGrid ? 13 : 14.5);
        ctx.textAlign = isGrid ? "left" : "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        if (isGrid) {
          ctx.fillText(fitText(ctx, oldDef?.name ?? oldId, rect.w - 60), rect.x + 50, rect.y + 24);
          ctx.font = font(800, 10.5);
          ctx.fillStyle = "#0369A1";
          ctx.fillText(fitText(ctx, oldDef?.shortTag ?? "", rect.w - 60), rect.x + 50, rect.y + 42);
        } else {
          ctx.fillText(fitText(ctx, oldDef?.name ?? oldId, rect.w - 16), rect.x + rect.w / 2, rect.y + 74);
          ctx.font = font(800, 11);
          ctx.fillStyle = "#0369A1";
          ctx.fillText(fitText(ctx, oldDef?.shortTag ?? "", rect.w - 16), rect.x + rect.w / 2, rect.y + 94);
          ctx.font = font(600, 11);
          ctx.fillStyle = "#5B4636";
          const descLines = wrapText(ctx, oldDef?.description ?? "", rect.w - 20).slice(0, 1);
          descLines.forEach((line, li) => {
            ctx.fillText(fitText(ctx, line, rect.w - 16), rect.x + rect.w / 2, rect.y + 111 + li * 15);
          });
        }
        if (incomingOffer) {
          const diffRect: UiRect = {
            x: rect.x + 10,
            y: rect.y + rect.h - (isGrid ? 60 : 66),
            w: rect.w - 20,
            h: 20,
          };
          ctx.fillStyle = "#FEF3C7";
          ctx.fillRect(diffRect.x, diffRect.y, diffRect.w, diffRect.h);
          strokeRoundRect(ctx, diffRect.x, diffRect.y, diffRect.w, diffRect.h, 0, 1.5, "#D97706");
          ctx.textAlign = "center";
          ctx.font = font(800, 9.5);
          ctx.fillStyle = "#92400E";
          ctx.fillText(
            fitText(ctx, `失:${oldDef?.shortTag ?? ""} → 得:${incomingOffer.shortTag}`, diffRect.w - 8),
            diffRect.x + diffRect.w / 2,
            diffRect.y + diffRect.h / 2 + 0.5,
          );
        }
        ctx.restore();

        const btnRect: UiRect = {
          x: rect.x + 14,
          y: rect.y + rect.h - (isGrid ? 35 : 40),
          w: rect.w - 28,
          h: isGrid ? 26 : 30,
        };
        pixelPanel(ctx, btnRect.x, btnRect.y, btnRect.w, btnRect.h, {
          fill: hovered ? "#EF4444" : "#DC2626",
          outline: OUTLINE,
          light: "#FCA5A5",
          dark: "#991B1B",
          outlineWidth: 2.5,
          shadow: 0,
        });
        outlinedText(
          ctx,
          `替换 #${idx + 1}`,
          btnRect.x + btnRect.w / 2,
          btnRect.y + btnRect.h / 2 + 1,
          font(900, isGrid ? 11.5 : 12),
          "#FFFDF5",
          "#7F1D1D",
          2,
        );
      });

      cancelReplaceButton = {
        x: Math.round(panelX + (panelW - 160) / 2),
        y: panelY + panelH - 48,
        w: 160,
        h: 36,
      };
      pixelPanel(ctx, cancelReplaceButton.x, cancelReplaceButton.y, cancelReplaceButton.w, cancelReplaceButton.h, {
        fill: vm.hoveredCancelReplace ? "#CBD5E1" : "#E2E8F0",
        outline: OUTLINE,
        light: "#FFFFFF",
        dark: "#94A3B8",
        outlineWidth: 3,
        shadow: 2,
      });
      ctx.save();
      ctx.font = font(900, 13);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1E293B";
      ctx.fillText("取消购买", cancelReplaceButton.x + cancelReplaceButton.w / 2, cancelReplaceButton.y + cancelReplaceButton.h / 2 + 1);
      ctx.restore();
    }

    drawModalFeedbackBanner(ctx, modal, vm.feedbackBanner);
  } finally {
    ctx.restore();
  }

  return {
    backdrop,
    modal,
    closeButton,
    rerollButton,
    offers,
    replaceSlots,
    cancelReplaceButton,
  };
}

// ---------------------------------------------------------------------------
// 8. 限界突破进阶 3 选 1 弹窗（双属性觉醒 + 18 属性被动特性技能）
// ---------------------------------------------------------------------------

export interface AscensionChoiceModalViewModel {
  unitName: string;
  speciesId: string;
  primaryType: PokemonType;
  choices: readonly [string, string, string];
  hoveredSkillId?: string | null;
  timeSec?: number;
}

export interface AscensionChoiceCardHit {
  skillId: string;
  rect: UiRect;
}

export interface AscensionChoiceHitBoxes {
  backdrop: UiRect;
  modal: UiRect;
  cards: AscensionChoiceCardHit[];
}

export function drawAscensionChoiceModal(
  ctx: Ctx,
  vm: AscensionChoiceModalViewModel
): AscensionChoiceHitBoxes {
  const backdrop: UiRect = { x: 0, y: 0, w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT };
  const modal: UiRect = { x: 168, y: 118, w: 944, h: 484 };
  const canonicalType = getCanonicalSecondaryType(vm.speciesId);
  const pulse = 0.5 + 0.5 * Math.sin((vm.timeSec ?? 0) * 5);

  ctx.save();
  try {
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    pixelPanel(ctx, modal.x, modal.y, modal.w, modal.h, {
      fill: "#F8FAFC",
      outline: OUTLINE,
      light: "#FFFFFF",
      dark: "#CBD5E1",
      outlineWidth: 5,
      shadow: 6,
    });

    // 顶部紫金标题带
    ctx.fillStyle = "#581C87";
    ctx.fillRect(modal.x + 5, modal.y + 5, modal.w - 10, 82);
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(modal.x + 5, modal.y + 84, modal.w - 10, 4);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(900, 22);
    ctx.fillStyle = "#FEF08A";
    ctx.fillText(
      `限界突破 · ${vm.unitName} 双属性与特性进阶（3 选 1）`,
      modal.x + modal.w / 2,
      modal.y + 34
    );
    ctx.font = font(700, 12.5);
    ctx.fillStyle = "#E9D5FF";
    ctx.fillText(
      "已激活突破强化：全属性 ×1.50 · 蓝耗 -15 · 选择后获得对应第二属性（双本系 STAB +30%）",
      modal.x + modal.w / 2,
      modal.y + 64
    );

    const cardW = 282;
    const cardH = 344;
    const gap = 22;
    const startX = Math.round(modal.x + (modal.w - (cardW * 3 + gap * 2)) / 2);
    const startY = modal.y + 112;
    const cards: AscensionChoiceCardHit[] = [];

    vm.choices.forEach((skillId, i) => {
      const def = getAscensionSkillDef(skillId);
      const rect: UiRect = { x: startX + i * (cardW + gap), y: startY, w: cardW, h: cardH };
      cards.push({ skillId, rect });
      if (!def) return;

      const hovered = vm.hoveredSkillId === skillId;
      const typeColor = POKEMON_TYPE_COLORS[def.type];
      const rarColor = RARITY_COLORS[def.rarity];
      const isCanonical = def.type === canonicalType;

      if (hovered) {
        strokeRoundRect(
          ctx,
          rect.x - 4,
          rect.y - 4,
          rect.w + 8,
          rect.h + 8,
          0,
          4,
          `rgba(250, 204, 21, ${(0.55 + pulse * 0.4).toFixed(2)})`
        );
      }

      pixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, {
        fill: hovered ? "#FFFBEB" : "#FFFFFF",
        outline: rarColor,
        light: "#FFFFFF",
        dark: "#E2E8F0",
        outlineWidth: 4,
        shadow: 4,
      });

      // 顶部属性色带
      ctx.fillStyle = typeColor;
      ctx.fillRect(rect.x + 4, rect.y + 4, rect.w - 8, 52);

      // 稀有度角标
      ctx.fillStyle = rarColor;
      ctx.fillRect(rect.x + rect.w - 62, rect.y + 12, 50, 22);
      ctx.font = font(900, 11);
      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.white;
      ctx.fillText(RARITY_LABELS[def.rarity], rect.x + rect.w - 37, rect.y + 23);

      // 属性标签
      ctx.textAlign = "left";
      ctx.font = font(900, 16);
      ctx.fillStyle = COLORS.white;
      ctx.fillText(`${POKEMON_TYPE_LABELS[def.type]}系`, rect.x + 14, rect.y + 24);
      ctx.font = font(700, 10.5);
      ctx.fillStyle = "#FEF9C3";
      ctx.fillText(
        def.type === vm.primaryType ? "同系强化（STAB +30%）" : "解锁副属性（双 STAB +30%）",
        rect.x + 14,
        rect.y + 44
      );

      if (isCanonical) {
        ctx.fillStyle = "#FACC15";
        ctx.fillRect(rect.x + 14, rect.y + 68, 92, 20);
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2;
        ctx.strokeRect(rect.x + 14, rect.y + 68, 92, 20);
        ctx.font = font(900, 10.5);
        ctx.textAlign = "center";
        ctx.fillStyle = OUTLINE;
        ctx.fillText("★ 原版副属性", rect.x + 60, rect.y + 78.5);
      }

      // 触发方式胶囊
      const trigText = ASCENSION_TRIGGER_LABELS[def.trigger];
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(rect.x + rect.w - 92, rect.y + 68, 78, 20);
      ctx.font = font(800, 10.5);
      ctx.textAlign = "center";
      ctx.fillStyle = "#1E293B";
      ctx.fillText(trigText, rect.x + rect.w - 53, rect.y + 78.5);

      // 技能名称
      ctx.font = font(900, 20);
      ctx.textAlign = "center";
      ctx.fillStyle = OUTLINE;
      ctx.fillText(def.name, rect.x + rect.w / 2, rect.y + 124);

      // 效果说明（自适应完整换行，不省略截断）
      ctx.font = font(700, 13);
      ctx.fillStyle = "#334155";
      const lines = wrapText(ctx, def.description, rect.w - 34);
      lines.slice(0, 5).forEach((line, li) => {
        ctx.fillText(line, rect.x + rect.w / 2, rect.y + 166 + li * 22);
      });

      // 底部选择按钮
      const btnY = rect.y + rect.h - 56;
      pixelPanel(ctx, rect.x + 22, btnY, rect.w - 44, 38, {
        fill: hovered ? "#FACC15" : typeColor,
        outline: OUTLINE,
        light: "rgba(255,255,255,0.45)",
        dark: "rgba(24,24,27,0.28)",
        outlineWidth: 3,
        shadow: 2,
      });
      ctx.font = font(900, 14);
      ctx.fillStyle = hovered ? OUTLINE : COLORS.white;
      ctx.fillText("选择并觉醒", rect.x + rect.w / 2, btnY + 20);
    });

    return { backdrop, modal, cards };
  } finally {
    ctx.restore();
  }
}
