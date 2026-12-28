/**
 * SpinLegion 2D 宝可梦动画赛璐璐风程序化占位渲染器（P02）。
 *
 * 在 A01 正式 PNG 就绪前，为 manifest.json 中全部 29 个 key 提供可直接上屏的
 * 简洁明快 2D 宝可梦动画赛璐璐风占位图形：
 * - 统一深炭黑粗描边 #18181B（见 docs/ART_SPEC.md 铁律 1）；
 * - 明快平涂色 + 单层硬边暗面（cel shading）+ 左上角硬高光；
 * - 可辨识的宝可梦剪影（御三家三段进化 / 皮丘系 / 凯西系 / 小拉达 / 大岩蛇 /
 *   阿柏怪 / 暗影超梦 / 6 枚属性与大师球符号 / 道馆转盘框 / 宝可币 / 生命心 /
 *   阳光道场背景）。
 * - 支持可选状态叠层：`rarityColor` 稀有度光环、`shieldRatio` 护盾泡、 
 *   `evolutionStage` 进化星标、`hasHeldItem` 携带道具球。
 *
 * 本文件只负责「画」，不包含任何业务数值逻辑。
 */

import type { AssetEntry, EvolutionStage } from "../core/types";
import type { LoadedAssetStore } from "./assetLoader";

/** 全局统一描边色：深炭黑墨线 */
export const OUTLINE_COLOR = "#18181B";
/** 全局统一高光：暖白 */
export const HIGHLIGHT_COLOR = "#FFFDF5";
/** 金色（宝可币 / 星标 / 大师球纹章） */
export const GOLD_COLOR = "#F5B82E";

const C = {
  white: HIGHLIGHT_COLOR,
  cream: "#FEF3C7",
  creamDark: "#FDE68A",
  creamLine: "#E7C46B",
  // 火
  orange: "#F97316",
  orangeDark: "#C2410C",
  red: "#EF4444",
  redDark: "#B91C1C",
  crimson: "#DC2626",
  crimsonDark: "#991B1B",
  flameYellow: "#FDE047",
  flameOrange: "#FB923C",
  // 水
  skyBlue: "#60A5FA",
  blue: "#3B82F6",
  blueDark: "#2563EB",
  blueDeep: "#1D4ED8",
  navy: "#1E40AF",
  aqua: "#38BDF8",
  // 草 / 青绿
  teal: "#10B981",
  tealDark: "#047857",
  tealDeep: "#065F46",
  tealLight: "#5EEAD4",
  tealMid: "#14B8A6",
  emerald: "#22C55E",
  greenDark: "#15803D",
  grassLight: "#86EFAC",
  grassMid: "#4ADE80",
  lime: "#A3E635",
  bud: "#65A30D",
  budDark: "#4D7C0F",
  pink: "#F472B6",
  pinkDark: "#DB2777",
  pinkSoft: "#F9A8D4",
  // 电
  yellow: "#FACC15",
  yellowDark: "#EAB308",
  yellowDeep: "#CA8A04",
  paleYellow: "#FEF08A",
  amber: "#F59E0B",
  amberDark: "#D97706",
  // 超能
  purple: "#A855F7",
  purpleDark: "#9333EA",
  purpleDeep: "#7E22CE",
  purpleNight: "#581C87",
  violet: "#8B5CF6",
  lavender: "#C4B5FD",
  paleLavender: "#EDE9FE",
  magenta: "#FF4DF0",
  // 岩石 / 金属
  rock: "#78716C",
  rockDark: "#57534E",
  rockLight: "#A8A29E",
  bone: "#D6D3D1",
  steel: "#CBD5E1",
  steelDark: "#94A3B8",
  steelLight: "#E2E8F0",
  // 棕色
  brown: "#B45309",
  brownDark: "#92400E",
  brownDeep: "#78350F",
  // 金
  gold: GOLD_COLOR,
  goldLight: "#FDE047",
  goldDark: "#D9931A",
  goldDeep: "#B45309",
  // 背景
  skyTop: "#38BDF8",
  skyMid: "#7DD3FC",
  skyLow: "#BAE6FD",
  sand: "#F5E6BF",
  sandLight: "#FBF0D2",
  sandLine: "#E6CE9C"
} as const;

type Ctx = CanvasRenderingContext2D;
type PathFn = (ctx: Ctx) => void;

/** 占位绘制使用的归一化设计宽度：所有形状都按 100 宽的设计坐标系书写（高按宽高比推导） */
const DESIGN_WIDTH = 100;
const DEG = Math.PI / 180;

export interface DrawSpriteOptions {
  /** 绘制目标宽（逻辑像素）；缺省：单位 72 / Boss 116 / 符号 84 / UI 与背景取清单尺寸 */
  width?: number;
  /** 绘制目标高；缺省按 entry 宽高比推导 */
  height?: number;
  /** 水平翻转（以锚点为轴） */
  flipX?: boolean;
  /** 透明度（0..1） */
  alpha?: number;
  /** 受击闪白 */
  hitFlash?: boolean;
  /** 是否绘制脚底动态椭圆阴影；`units` / `enemies` 默认 true，其余默认 false */
  shadow?: boolean;
  /** 可选：等级角标 */
  level?: number;
  /** 可选：血条比例 0..1 */
  hpRatio?: number;
  /** 可选：稀有度主题色 —— 精灵背后的稀有度光环与脚底光环（单位 / 敌人） */
  rarityColor?: string;
  /** 可选：护盾比例 0..1 —— 精灵外围的清水护盾泡与剩余量弧线 */
  shieldRatio?: number;
  /** 可选：进化阶段 1 | 2 | 3 —— 以金色星标数量表示当前阶数 */
  evolutionStage?: EvolutionStage;
  /** 可选：是否携带道具 —— 脚边绘制金色携带道具球 */
  hasHeldItem?: boolean;
}

/** 单位 / 敌人占位图的简称标签（绘制在左上角的小圆角吊牌上） */
const PLACEHOLDER_LABELS: Readonly<Record<string, string>> = {
  poke_charmander: "小火龙",
  poke_charmeleon: "火恐龙",
  poke_charizard: "喷火龙",
  poke_squirtle: "杰尼龟",
  poke_wartortle: "卡咪龟",
  poke_blastoise: "水箭龟",
  poke_bulbasaur: "妙蛙种子",
  poke_ivysaur: "妙蛙草",
  poke_venusaur: "妙蛙花",
  poke_pichu: "皮丘",
  poke_pikachu: "皮卡丘",
  poke_raichu: "雷丘",
  poke_abra: "凯西",
  poke_kadabra: "勇基拉",
  poke_alakazam: "胡地",
  enemy_rattata: "小拉达",
  enemy_onix: "大岩蛇",
  enemy_arbok: "阿柏怪",
  enemy_boss_mewtwo: "暗影超梦"
};

// ---------------------------------------------------------------------------
// 基础绘图工具（路径构造均不带 beginPath，便于 cel / celUnion 复用）
// ---------------------------------------------------------------------------

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/** 追加圆角矩形子路径 */
function rr(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.min(Math.abs(w), Math.abs(h)) / 2));
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 追加椭圆子路径（带 moveTo 起点，避免多子路径相连产生杂线） */
function ell(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot = 0
): void {
  const rX = Math.max(0.01, rx);
  const rY = Math.max(0.01, ry);
  ctx.moveTo(cx + Math.cos(rot) * rX, cy + Math.sin(rot) * rX);
  ctx.ellipse(cx, cy, rX, rY, rot, 0, Math.PI * 2);
  ctx.closePath();
}

/** 追加闭合多边形子路径 */
function poly(ctx: Ctx, pts: ReadonlyArray<readonly [number, number]>): void {
  pts.forEach(([px, py], index) => {
    if (index === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  });
  ctx.closePath();
}

/** 追加星形子路径 */
function star(
  ctx: Ctx,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5,
  rotation = -Math.PI / 2
): void {
  const total = points * 2;
  for (let i = 0; i < total; i++) {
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

/** 追加叶片 / 胡须状的梭形子路径（base -> tip，bulge 控制两侧鼓起程度） */
function leafPath(
  ctx: Ctx,
  bx: number,
  by: number,
  tx: number,
  ty: number,
  bulge: number
): void {
  const mx = (bx + tx) / 2;
  const my = (by + ty) / 2;
  const dx = tx - bx;
  const dy = ty - by;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * bulge;
  const ny = (dx / len) * bulge;
  ctx.moveTo(bx, by);
  ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty);
  ctx.quadraticCurveTo(mx - nx * 0.85, my - ny * 0.85, bx, by);
  ctx.closePath();
}

/** 仅描边当前路径（深炭黑粗线） */
function strokeInk(ctx: Ctx, lw = 4): void {
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

/** 仅描边当前路径（自定义颜色） */
function strokeColored(ctx: Ctx, color: string, lw: number): void {
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

/** 填充当前路径，并用深炭黑描边勾边（lw=0 表示不描边） */
function paint(ctx: Ctx, fill: string, lw = 4): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0) {
    strokeInk(ctx, lw);
  }
}

/** 仅填充椭圆（用于硬边暗面 / 高光 / 色块） */
function fillEll(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  rot = 0
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** 仅填充圆角矩形 */
function fillRR(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string
): void {
  ctx.beginPath();
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

/** 仅填充直角矩形 */
function fillRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** 仅填充多边形 */
function fillPoly(
  ctx: Ctx,
  pts: ReadonlyArray<readonly [number, number]>,
  color: string
): void {
  ctx.beginPath();
  poly(ctx, pts);
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * 单层赛璐璐着色：平涂底色 → 裁剪到形状内叠加硬边暗面 → 最后统一粗描边。
 * 描边压在最上层，保证深炭黑墨线干净不被暗面盖住。
 */
function cel(
  ctx: Ctx,
  pathFn: PathFn,
  base: string,
  shadeFn?: (c: Ctx) => void,
  lw = 4
): void {
  ctx.beginPath();
  pathFn(ctx);
  ctx.fillStyle = base;
  ctx.fill();
  if (shadeFn) {
    ctx.save();
    ctx.beginPath();
    pathFn(ctx);
    ctx.clip();
    shadeFn(ctx);
    ctx.restore();
  }
  if (lw > 0) {
    ctx.beginPath();
    pathFn(ctx);
    strokeInk(ctx, lw);
  }
}

/**
 * 多形状并集着色（如头 + 吻部）：先用两倍线宽描边每个子形状，再整体填色覆盖内侧，
 * 只留下外轮廓的粗墨线，避免内部接缝。
 */
function celUnion(
  ctx: Ctx,
  paths: readonly PathFn[],
  base: string,
  shadeFn?: (c: Ctx) => void,
  lw = 4
): void {
  for (const p of paths) {
    ctx.beginPath();
    p(ctx);
    strokeInk(ctx, lw * 2);
  }
  ctx.beginPath();
  for (const p of paths) {
    p(ctx);
  }
  ctx.fillStyle = base;
  ctx.fill();
  if (shadeFn) {
    ctx.save();
    ctx.beginPath();
    for (const p of paths) {
      p(ctx);
    }
    ctx.clip();
    shadeFn(ctx);
    ctx.restore();
  }
}

/** 椭圆形赛璐璐着色（暗面为右下偏移的硬边月牙） */
function celEll(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  base: string,
  shadeColor?: string,
  lw = 4,
  rot = 0
): void {
  cel(
    ctx,
    (c) => ell(c, cx, cy, rx, ry, rot),
    base,
    shadeColor
      ? (c) => {
          fillEll(c, cx + rx * 0.4, cy + ry * 0.44, rx * 1.02, ry * 0.9, shadeColor);
        }
      : undefined,
    lw
  );
}

/** 左上角硬边高光 */
function gloss(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot = 0,
  alpha = 0.5
): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  fillEll(ctx, x, y, rx, ry, HIGHLIGHT_COLOR, rot);
  ctx.restore();
}

/** 圆头粗线段（含深炭黑外轮廓） */
function capsule(
  ctx: Ctx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thick: number,
  color: string,
  outlineExtra = 6
): void {
  ctx.lineCap = "round";
  if (outlineExtra > 0) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = thick + outlineExtra;
    ctx.strokeStyle = OUTLINE_COLOR;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = thick;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** 任意路径描边（含深炭黑外轮廓）：用于尾巴、鞭尾等曲线肢体 */
function strokeOutlinedPath(
  ctx: Ctx,
  pathFn: PathFn,
  thick: number,
  color: string,
  outlineExtra = 6.5
): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  pathFn(ctx);
  ctx.lineWidth = thick + outlineExtra;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.stroke();
  ctx.beginPath();
  pathFn(ctx);
  ctx.lineWidth = thick;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** 二次贝塞尔曲线肢体描边（含深炭黑外轮廓） */
function strokeOutlinedCurve(
  ctx: Ctx,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  thick: number,
  color: string,
  outlineExtra = 6.5
): void {
  strokeOutlinedPath(
    ctx,
    (c) => {
      c.moveTo(x1, y1);
      c.quadraticCurveTo(cx, cy, x2, y2);
    },
    thick,
    color,
    outlineExtra
  );
}

/** 卡通大眼：白色眼球 + 虹膜 + 瞳孔 + 高光 */
function drawEye(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  look: 1 | -1 | 0 = 1,
  lw = 2.4,
  iris: string = OUTLINE_COLOR
): void {
  ctx.beginPath();
  ell(ctx, cx, cy, rx, ry);
  paint(ctx, C.white, lw);
  fillEll(ctx, cx + look * rx * 0.26, cy + ry * 0.08, rx * 0.58, ry * 0.68, iris);
  fillEll(
    ctx,
    cx + look * rx * 0.26 - rx * 0.2,
    cy - ry * 0.26,
    rx * 0.26,
    ry * 0.26,
    "#FFFFFF"
  );
}

/** 三枚白色小利爪 */
function drawClaws(ctx: Ctx, x: number, y: number, dir: 1 | -1, len = 5): void {
  for (const dy of [-2.8, 0, 2.8]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy - 1.5);
    ctx.lineTo(x + dir * len, y + dy);
    ctx.lineTo(x, y + dy + 1.5);
    ctx.closePath();
    paint(ctx, C.white, 1.8);
  }
}

/** 尾焰 / 火焰：外焰（含暗面）+ 内焰亮芯 */
function drawFlame(
  ctx: Ctx,
  x: number,
  y: number,
  scale: number,
  outer: string,
  mid: string,
  inner: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  cel(
    ctx,
    (c) => {
      c.moveTo(0, 11);
      c.bezierCurveTo(-10, 11, -13, 0, -6, -5);
      c.quadraticCurveTo(-2, -9, -3, -14);
      c.quadraticCurveTo(2, -11, 3, -7);
      c.quadraticCurveTo(8, -10, 7, -15);
      c.bezierCurveTo(15, -7, 14, 6, 4, 11);
      c.closePath();
    },
    outer,
    (c) => {
      fillEll(c, 4, 6, 11, 8, mid);
    },
    3.4
  );
  cel(
    ctx,
    (c) => {
      c.moveTo(0, 8);
      c.bezierCurveTo(-5, 8, -6, 2, -1, -3);
      c.quadraticCurveTo(1, -7, 1, -10);
      c.quadraticCurveTo(4, -4, 6, -1);
      c.bezierCurveTo(9, 4, 6, 8, 0, 8);
      c.closePath();
    },
    inner,
    undefined,
    0
  );
  ctx.restore();
}

/** 弯折银勺（胡地 / 勇基拉手持） */
function drawSpoon(ctx: Ctx, hx: number, hy: number, rot: number): void {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(rot);
  capsule(ctx, 0, 2, 0, -13, 3.2, C.steelLight, 5.2);
  cel(
    ctx,
    (c) => ell(c, 3.2, -18.2, 6.2, 4.4, 0.3),
    C.steelLight,
    (c) => {
      fillEll(c, 4.8, -19.2, 5.2, 3.8, C.steelDark);
    },
    2.8
  );
  ctx.restore();
}

/** 水箭龟肩炮：局部竖直向上（-y），按 rot 顺时针倾斜 */
function drawCannon(ctx: Ctx, x: number, y: number, rot: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  cel(
    ctx,
    (c) => rr(c, -5.5, -16, 11, 26, 4.5),
    C.steel,
    (c) => {
      fillRect(c, 0.5, -16, 5, 26, C.steelDark);
    },
    3.6
  );
  cel(
    ctx,
    (c) => rr(c, -7.5, -21, 15, 8, 3.5),
    C.steelLight,
    (c) => {
      fillRect(c, 0.5, -21, 7, 8, C.steelDark);
    },
    3.4
  );
  fillEll(ctx, 0, -18.4, 4.2, 1.9, "#334155");
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 我方宝可梦占位（朝右）
// ---------------------------------------------------------------------------

/** 小火龙：橙色双足小火蜥 + 奶油肚皮 + 尾尖火苗 */
function drawPokeCharmander(ctx: Ctx): void {
  // 尾巴（后层）
  strokeOutlinedCurve(ctx, 40, 74, 8, 86, 19, 52, 7, C.orange, 7);
  drawFlame(ctx, 18, 40, 1.12, C.flameOrange, C.orange, C.flameYellow);

  // 双腿
  cel(ctx, (c) => rr(c, 31, 76, 14, 12, 6), C.orange, (c) => fillEll(c, 36, 85, 12, 6, C.orangeDark), 3.8);
  cel(ctx, (c) => rr(c, 51, 77, 14, 11, 5.5), C.orange, (c) => fillEll(c, 59, 85, 11, 5, C.orangeDark), 3.8);

  // 身体
  celEll(ctx, 45, 63, 15, 17, C.orange, C.orangeDark, 4);
  // 小短手
  capsule(ctx, 56, 60, 66, 65, 6, C.orange, 6);
  // 奶油肚皮
  cel(ctx, (c) => ell(c, 51, 66, 9, 13), C.cream, (c) => fillEll(c, 57, 72, 9, 9, C.creamDark), 2.4);

  // 头部 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 49, 34, 19.5, 17), (c) => ell(c, 64, 39, 10, 7.2)],
    C.orange,
    (c) => {
      fillEll(c, 40, 48, 22, 12, C.orangeDark);
      fillEll(c, 66, 47, 12, 6, C.orangeDark);
    },
    4
  );
  gloss(ctx, 42, 25, 7, 3.6, -0.55, 0.5);
  drawEye(ctx, 55, 33, 2.8, 3.7, 1, 2.2);
  drawEye(ctx, 65, 33, 3.2, 4.2, 1, 2.4);
  // 微笑 + 鼻孔
  ctx.beginPath();
  ctx.moveTo(61, 42.5);
  ctx.quadraticCurveTo(66, 46, 71, 42);
  strokeInk(ctx, 2.2);
  fillEll(ctx, 71.5, 38.2, 0.9, 0.9, C.orangeDark);
}

/** 火恐龙：绯红火蜥 + 头后小角 + 利爪 + 更大尾焰 */
function drawPokeCharmeleon(ctx: Ctx): void {
  // 尾巴与大尾焰
  strokeOutlinedCurve(ctx, 40, 72, 6, 78, 18, 48, 7.6, C.crimson, 7.2);
  drawFlame(ctx, 14, 35, 1.3, C.orange, C.crimson, C.flameYellow);

  // 头后小角（先画在头后，绯红竖角避开尾焰）
  cel(
    ctx,
    (c) => poly(c, [[45, 19], [33, 2], [54, 13]]),
    C.crimson,
    (c) => fillPoly(c, [[45, 17], [37, 8], [51, 13]], C.crimsonDark),
    3.6
  );

  // 双腿
  cel(ctx, (c) => rr(c, 30, 74, 14, 14, 6), C.crimson, (c) => fillEll(c, 36, 84, 12, 7, C.crimsonDark), 3.8);
  cel(ctx, (c) => rr(c, 52, 75, 14, 13, 6), C.crimson, (c) => fillEll(c, 60, 85, 12, 6, C.crimsonDark), 3.8);

  // 身体
  celEll(ctx, 46, 60, 14.5, 17, C.crimson, C.crimsonDark, 4);
  // 带爪前臂
  capsule(ctx, 55, 53, 67, 58, 6.4, C.crimson, 6);
  drawClaws(ctx, 69, 58.5, 1);
  // 肚皮
  cel(ctx, (c) => ell(c, 51, 64, 8.6, 12), C.cream, (c) => fillEll(c, 57, 70, 8.5, 8, C.creamDark), 2.4);

  // 头部 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 48, 32, 19, 16), (c) => ell(c, 63, 36.5, 10.5, 7)],
    C.crimson,
    (c) => {
      fillEll(c, 40, 46, 22, 11, C.crimsonDark);
      fillEll(c, 65, 45, 12, 5, C.crimsonDark);
    },
    4
  );
  gloss(ctx, 41, 24, 6.5, 3.2, -0.55, 0.45);
  // 凶悍眉眼
  drawEye(ctx, 54, 31, 2.6, 3.2, 1, 2.2);
  drawEye(ctx, 64, 31.5, 3, 3.6, 1, 2.4);
  ctx.beginPath();
  ctx.moveTo(49, 26.2);
  ctx.lineTo(58, 28.8);
  strokeInk(ctx, 2.6);
  ctx.beginPath();
  ctx.moveTo(70, 26.6);
  ctx.lineTo(62, 28.8);
  strokeInk(ctx, 2.4);
  // 咧嘴
  ctx.beginPath();
  ctx.moveTo(60, 40.5);
  ctx.quadraticCurveTo(66, 44, 71.5, 40);
  strokeInk(ctx, 2.2);
  fillEll(ctx, 71, 35.8, 0.9, 0.9, C.crimsonDark);
}

/** 喷火龙的翼膜：外框橙色 + 内翼青绿 */
function drawCharizardWing(ctx: Ctx, right: boolean): void {
  const outer: PathFn = right
    ? (c) => {
        c.moveTo(58, 48);
        c.quadraticCurveTo(74, 30, 90, 10);
        c.quadraticCurveTo(92, 22, 84, 26);
        c.quadraticCurveTo(88, 34, 76, 36);
        c.quadraticCurveTo(80, 44, 66, 48);
        c.closePath();
      }
    : (c) => {
        c.moveTo(42, 48);
        c.quadraticCurveTo(26, 30, 10, 10);
        c.quadraticCurveTo(8, 22, 16, 26);
        c.quadraticCurveTo(12, 34, 24, 36);
        c.quadraticCurveTo(20, 44, 34, 48);
        c.closePath();
      };
  const inner: PathFn = right
    ? (c) => {
        c.moveTo(61, 45);
        c.quadraticCurveTo(75, 29, 85, 16);
        c.quadraticCurveTo(86, 23, 80, 27);
        c.quadraticCurveTo(83, 33, 74, 35);
        c.quadraticCurveTo(76, 41, 66, 45);
        c.closePath();
      }
    : (c) => {
        c.moveTo(39, 45);
        c.quadraticCurveTo(25, 29, 15, 16);
        c.quadraticCurveTo(14, 23, 20, 27);
        c.quadraticCurveTo(17, 33, 26, 35);
        c.quadraticCurveTo(24, 41, 34, 45);
        c.closePath();
      };
  cel(
    ctx,
    outer,
    C.orange,
    (c) => {
      fillEll(c, right ? 70 : 30, 40, 20, 12, C.orangeDark);
    },
    3.8
  );
  cel(
    ctx,
    inner,
    C.tealLight,
    (c) => {
      fillEll(c, right ? 76 : 24, 38, 14, 10, C.tealMid);
    },
    2.4
  );
}

/** 喷火龙：橙色双翼飞龙 + 青绿内翼 + 奶油肚皮 + 尾焰 */
function drawPokeCharizard(ctx: Ctx): void {
  // 尾巴与尾焰（左下后方）
  strokeOutlinedCurve(ctx, 42, 74, 24, 88, 15, 72, 7.4, C.orange, 7);
  drawFlame(ctx, 14, 63, 1.25, C.flameOrange, C.orange, C.flameYellow);

  // 双翼（后层）
  drawCharizardWing(ctx, false);
  drawCharizardWing(ctx, true);

  // 双腿
  cel(ctx, (c) => rr(c, 36, 73, 15, 15, 6.5), C.orange, (c) => fillEll(c, 43, 85, 13, 7, C.orangeDark), 3.9);
  cel(ctx, (c) => rr(c, 52, 74, 15, 14, 6.5), C.orange, (c) => fillEll(c, 59, 86, 13, 6, C.orangeDark), 3.9);

  // 脖颈 + 身体
  cel(ctx, (c) => rr(c, 48, 32, 14, 20, 7), C.orange, (c) => fillRect(c, 54, 32, 10, 20, C.orangeDark), 3.8);
  celEll(ctx, 52, 62, 15.5, 18, C.orange, C.orangeDark, 4.2);
  // 前伸带爪手臂
  capsule(ctx, 58, 52, 69, 58, 6.8, C.orange, 6);
  drawClaws(ctx, 71, 59, 1, 4.6);
  // 奶油肚皮
  cel(ctx, (c) => ell(c, 56, 65, 10, 14.5), C.cream, (c) => fillEll(c, 62, 72, 10, 10, C.creamDark), 2.4);

  // 头角（先画在头后）
  cel(
    ctx,
    (c) => poly(c, [[50, 17], [40, 6], [54, 13]]),
    C.cream,
    (c) => fillPoly(c, [[50, 16], [44, 10], [52, 13]], C.creamDark),
    3.2
  );
  cel(
    ctx,
    (c) => poly(c, [[58, 15], [60, 3], [65, 15]]),
    C.cream,
    (c) => fillPoly(c, [[60, 13], [61, 7], [64, 14]], C.creamDark),
    3.2
  );

  // 头 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 57, 25, 15.5, 12.5), (c) => ell(c, 70, 29, 9, 6.2)],
    C.orange,
    (c) => {
      fillEll(c, 50, 34, 18, 8, C.orangeDark);
      fillEll(c, 70, 36, 10, 5, C.orangeDark);
    },
    4
  );
  gloss(ctx, 50, 17, 5.5, 2.6, -0.5, 0.45);
  // 凶眼
  drawEye(ctx, 60, 23, 2.8, 3.1, 1, 2.2);
  drawEye(ctx, 69, 24, 3, 3.3, 1, 2.4);
  ctx.beginPath();
  ctx.moveTo(55, 18.2);
  ctx.lineTo(63, 20.6);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(75, 18.8);
  ctx.lineTo(68, 20.8);
  strokeInk(ctx, 2.2);
  // 嘴 + 小尖牙
  ctx.beginPath();
  ctx.moveTo(64, 32);
  ctx.quadraticCurveTo(70, 35, 76, 31.5);
  strokeInk(ctx, 2.1);
  cel(
    ctx,
    (c) => poly(c, [[69, 33], [72, 33.4], [70.4, 36.2]]),
    C.white,
    undefined,
    1.4
  );
  fillEll(ctx, 76.5, 28.4, 0.8, 0.8, C.orangeDark);
}

/** 杰尼龟：浅蓝小龟 + 棕色龟壳 + 奶油腹甲 + 卷尾 */
function drawPokeSquirtle(ctx: Ctx): void {
  // 卷曲小尾巴
  strokeOutlinedPath(
    ctx,
    (c) => {
      c.moveTo(32, 74);
      c.quadraticCurveTo(12, 82, 16, 66);
      c.quadraticCurveTo(19, 56, 28, 62);
    },
    6,
    C.skyBlue,
    6.4
  );
  // 龟壳（后层）
  cel(ctx, (c) => ell(c, 39, 64, 19, 19), C.brown, (c) => fillEll(c, 46, 72, 21, 17, C.brownDark), 4);
  cel(ctx, (c) => ell(c, 39, 64, 12.5, 13), "#D97706", (c) => fillEll(c, 45, 71, 14, 11, C.brown), 2.4);
  // 壳面分隔纹
  ctx.beginPath();
  ctx.moveTo(27.5, 61);
  ctx.lineTo(50.5, 61);
  ctx.moveTo(39, 52);
  ctx.lineTo(39, 76);
  strokeColored(ctx, C.brownDark, 2);

  // 双腿
  cel(ctx, (c) => rr(c, 36, 78, 14, 10.5, 5), C.skyBlue, (c) => fillEll(c, 42, 87, 11, 4.5, C.blue), 3.6);
  cel(ctx, (c) => rr(c, 52, 79, 14, 10, 5), C.skyBlue, (c) => fillEll(c, 59, 87, 11, 4.5, C.blue), 3.6);

  // 身体
  celEll(ctx, 52, 65, 13.5, 15, C.skyBlue, C.blue, 4);
  capsule(ctx, 59, 58, 69, 62, 6, C.skyBlue, 6);
  // 奶油腹甲
  cel(ctx, (c) => ell(c, 56, 67, 8.8, 12), C.cream, (c) => fillEll(c, 61, 72, 8.5, 8, C.creamDark), 2.4);
  ctx.beginPath();
  ctx.moveTo(49, 63);
  ctx.quadraticCurveTo(56, 65, 63, 63);
  ctx.moveTo(49, 69.5);
  ctx.quadraticCurveTo(56, 71.5, 63, 69.5);
  strokeColored(ctx, C.creamLine, 1.8);

  // 大头
  cel(ctx, (c) => ell(c, 56, 34, 19, 16.5), C.skyBlue, (c) => fillEll(c, 50, 44, 22, 10, C.blue), 4);
  gloss(ctx, 47, 24, 7.5, 3.6, -0.5, 0.55);
  // 水汪汪大眼 + 微笑
  drawEye(ctx, 50, 32, 3.8, 4.8, 1, 2.4);
  drawEye(ctx, 66, 32.5, 4.4, 5.2, 1, 2.6);
  ctx.beginPath();
  ctx.moveTo(58, 42);
  ctx.quadraticCurveTo(63, 45.5, 68, 42);
  strokeInk(ctx, 2.2);
}

/** 卡咪龟：中蓝龟 + 白色蓬松鳍耳与卷云尾 + 棕壳 */
function drawPokeWartortle(ctx: Ctx): void {
  // 蓬松白色卷云尾（左侧上扬）
  celUnion(
    ctx,
    [
      (c) => ell(c, 30, 74, 11, 10),
      (c) => ell(c, 20, 64, 10, 9.5),
      (c) => ell(c, 17, 52, 8.5, 8.5),
      (c) => ell(c, 24, 43, 6.5, 7)
    ],
    "#F8FAFC",
    (c) => {
      fillEll(c, 27, 74, 24, 13, "#CBD5E1");
    },
    3.8
  );
  // 尾巴内卷纹
  ctx.beginPath();
  ctx.arc(23, 58, 6, 0.4, 3.8);
  strokeColored(ctx, C.steelDark, 2.2);

  // 龟壳
  cel(ctx, (c) => ell(c, 42, 64, 18, 18.5), C.brown, (c) => fillEll(c, 49, 72, 20, 17, C.brownDark), 4);
  cel(ctx, (c) => ell(c, 42, 64, 12, 12.5), "#D97706", (c) => fillEll(c, 48, 71, 14, 11, C.brown), 2.4);

  // 白色鳍状耳（先画在头后）
  cel(
    ctx,
    (c) => poly(c, [[45, 24], [29, 6], [35, 25], [41, 28]]),
    "#F8FAFC",
    (c) => fillPoly(c, [[43, 24], [33, 12], [37, 25]], "#CBD5E1"),
    3.6
  );
  cel(
    ctx,
    (c) => poly(c, [[64, 22], [80, 5], [74, 23], [68, 27]]),
    "#F8FAFC",
    (c) => fillPoly(c, [[66, 22], [76, 11], [72, 24]], "#CBD5E1"),
    3.6
  );

  // 双腿
  cel(ctx, (c) => rr(c, 36, 78, 14, 10.5, 5), C.blue, (c) => fillEll(c, 42, 87, 11, 4.5, C.blueDeep), 3.6);
  cel(ctx, (c) => rr(c, 52, 79, 14, 10, 5), C.blue, (c) => fillEll(c, 59, 87, 11, 4.5, C.blueDeep), 3.6);

  // 身体
  celEll(ctx, 52, 65, 13.5, 15, C.blue, C.blueDeep, 4);
  capsule(ctx, 59, 58, 69, 62, 6, C.blue, 6);
  // 奶油腹甲
  cel(ctx, (c) => ell(c, 56, 67, 8.8, 12), C.cream, (c) => fillEll(c, 61, 72, 8.5, 8, C.creamDark), 2.4);
  ctx.beginPath();
  ctx.moveTo(49, 63);
  ctx.quadraticCurveTo(56, 65, 63, 63);
  ctx.moveTo(49, 69.5);
  ctx.quadraticCurveTo(56, 71.5, 63, 69.5);
  strokeColored(ctx, C.creamLine, 1.8);

  // 大头
  cel(ctx, (c) => ell(c, 55, 35, 18, 16), C.blue, (c) => fillEll(c, 49, 46, 21, 11, C.blueDeep), 4);
  gloss(ctx, 46, 25, 7, 3.4, -0.5, 0.45);
  drawEye(ctx, 49, 33, 3.4, 4.4, 1, 2.4);
  drawEye(ctx, 64, 33, 4, 5, 1, 2.6);
  // 自信微笑
  ctx.beginPath();
  ctx.moveTo(56, 43);
  ctx.quadraticCurveTo(61, 45.8, 66, 42.6);
  strokeInk(ctx, 2.2);
}

/** 水箭龟：重甲蓝龟 + 大龟壳 + 双肩银色水炮 */
function drawPokeBlastoise(ctx: Ctx): void {
  // 大龟壳
  cel(ctx, (c) => ell(c, 42, 62, 24, 22), C.brownDark, (c) => fillEll(c, 50, 72, 26, 20, C.brownDeep), 4.2);
  cel(ctx, (c) => ell(c, 42, 62, 16.5, 15.5), C.brown, (c) => fillEll(c, 49, 70, 18, 14, C.brownDark), 2.6);
  ctx.beginPath();
  ctx.moveTo(26, 62);
  ctx.lineTo(58, 62);
  ctx.moveTo(42, 47);
  ctx.lineTo(42, 77);
  strokeColored(ctx, C.brownDeep, 2);

  // 双肩水炮（先画，根部被壳与身体遮住；双炮口并列露出便于辨识）
  drawCannon(ctx, 30, 42, 0.08);
  drawCannon(ctx, 43, 39, 0.28);

  // 双腿
  cel(ctx, (c) => rr(c, 30, 74, 17, 14, 6), C.blueDeep, (c) => fillEll(c, 38, 86, 14, 6, C.navy), 3.9);
  cel(ctx, (c) => rr(c, 52, 75, 17, 13, 6), C.blueDeep, (c) => fillEll(c, 60, 86, 14, 6, C.navy), 3.9);

  // 身体
  celEll(ctx, 50, 64, 17, 17, C.blueDeep, C.navy, 4);
  capsule(ctx, 60, 56, 72, 61, 6.8, C.blueDeep, 6.2);
  // 奶油腹甲
  cel(ctx, (c) => ell(c, 55, 67, 10, 12.5), C.cream, (c) => fillEll(c, 61, 73, 10, 9, C.creamDark), 2.4);
  ctx.beginPath();
  ctx.moveTo(46, 62);
  ctx.lineTo(64, 62);
  ctx.moveTo(46, 68);
  ctx.lineTo(64, 68);
  strokeColored(ctx, C.creamLine, 1.8);

  // 头部 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 62, 36, 15, 13), (c) => ell(c, 71, 40, 8, 6.5)],
    C.blueDeep,
    (c) => {
      fillEll(c, 56, 46, 17, 8, C.navy);
      fillEll(c, 70, 46, 10, 5, C.navy);
    },
    4
  );
  gloss(ctx, 55, 28, 5.5, 2.8, -0.5, 0.4);
  // 凶眼 + 咧笑 + 小尖牙
  drawEye(ctx, 60, 33.5, 2.6, 3, 1, 2.2);
  drawEye(ctx, 69, 34.5, 2.8, 3.2, 1, 2.4);
  ctx.beginPath();
  ctx.moveTo(56, 29.2);
  ctx.lineTo(64, 31.4);
  strokeInk(ctx, 2.3);
  ctx.beginPath();
  ctx.moveTo(75, 30);
  ctx.lineTo(68, 31.6);
  strokeInk(ctx, 2.1);
  ctx.beginPath();
  ctx.moveTo(62, 44);
  ctx.quadraticCurveTo(68, 47, 74, 43);
  strokeInk(ctx, 2.2);
  cel(ctx, (c) => poly(c, [[68, 45], [71.4, 45.4], [70, 48.6]]), C.white, undefined, 1.4);
}

/** 妙蛙种子：青绿四足 + 深色斑纹 + 背上绿色鳞茎 */
function drawPokeBulbasaur(ctx: Ctx): void {
  // 四足（先画，上端被身体遮住）
  for (const [lx, ly, lw, lh] of [
    [24, 76, 13, 12],
    [38, 79, 13, 10],
    [58, 79, 14, 10],
    [72, 77, 13, 11]
  ] as const) {
    cel(
      ctx,
      (c) => rr(c, lx, ly, lw, lh, 4.5),
      C.teal,
      (c) => fillEll(c, lx + lw * 0.7, ly + lh, lw, lh * 0.6, C.tealDark),
      3.6
    );
  }
  // 身体
  cel(ctx, (c) => ell(c, 48, 69, 27, 14.5), C.teal, (c) => fillEll(c, 52, 77, 29, 12, C.tealDark), 4.2);
  fillEll(ctx, 60, 67, 4.2, 3.2, C.tealDeep);
  fillEll(ctx, 34, 72, 3.6, 2.8, C.tealDeep);

  // 背部鳞茎
  cel(
    ctx,
    (c) => {
      c.moveTo(40, 20);
      c.bezierCurveTo(60, 22, 66, 44, 51, 57);
      c.bezierCurveTo(38, 64, 18, 54, 21, 38);
      c.bezierCurveTo(23, 28, 31, 21, 40, 20);
      c.closePath();
    },
    C.bud,
    (c) => {
      fillEll(c, 50, 52, 22, 15, C.budDark);
    },
    4.2
  );
  gloss(ctx, 32, 31, 6.5, 3.4, -0.6, 0.5);
  ctx.beginPath();
  ctx.moveTo(40, 23);
  ctx.quadraticCurveTo(34, 38, 40, 54);
  ctx.moveTo(40, 23);
  ctx.quadraticCurveTo(50, 34, 50, 50);
  strokeColored(ctx, C.budDark, 2.2);

  // 耳朵（先画）
  cel(
    ctx,
    (c) => poly(c, [[58, 48], [54, 34], [67, 47]]),
    C.teal,
    (c) => fillPoly(c, [[59, 46], [56, 38], [64, 46]], C.tealDark),
    3.4
  );
  cel(
    ctx,
    (c) => poly(c, [[84, 48], [90, 34], [75, 47]]),
    C.teal,
    (c) => fillPoly(c, [[83, 46], [87, 38], [78, 46]], C.tealDark),
    3.4
  );
  // 头
  cel(ctx, (c) => ell(c, 72, 58, 19, 15), C.teal, (c) => fillEll(c, 68, 68, 22, 10, C.tealDark), 4.2);
  gloss(ctx, 63, 48, 6, 3, -0.4, 0.45);
  fillEll(ctx, 76, 48, 3.4, 2.6, C.tealDeep);
  // 红瞳 + 温和笑
  drawEye(ctx, 66, 56, 3, 3.6, 0, 2.3, C.red);
  drawEye(ctx, 78, 56.5, 3.2, 3.8, 0, 2.4, C.red);
  ctx.beginPath();
  ctx.moveTo(62, 65.5);
  ctx.quadraticCurveTo(74, 70.5, 85, 65);
  strokeInk(ctx, 2.3);
}

/** 妙蛙草：青绿四足 + 扇形绿叶 + 粉色花苞 */
function drawPokeIvysaur(ctx: Ctx): void {
  // 四足
  for (const [lx, ly, lw, lh] of [
    [22, 76, 13, 12],
    [36, 79, 13, 10],
    [58, 79, 14, 10],
    [72, 77, 13, 11]
  ] as const) {
    cel(
      ctx,
      (c) => rr(c, lx, ly, lw, lh, 4.5),
      C.teal,
      (c) => fillEll(c, lx + lw * 0.7, ly + lh, lw, lh * 0.6, C.tealDark),
      3.6
    );
  }
  // 背部扇形绿叶
  const leaves: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [38, 50, 12, 26, 6.5],
    [40, 48, 26, 14, 6],
    [42, 48, 60, 18, 6.5],
    [40, 50, 68, 34, 6],
    [38, 52, 14, 40, 5.5]
  ];
  for (const [bx, by, tx, ty, bulge] of leaves) {
    cel(
      ctx,
      (c) => leafPath(c, bx, by, tx, ty, bulge),
      C.emerald,
      (c) => fillEll(c, tx, ty, 13, 11, C.greenDark),
      3.4
    );
  }
  // 粉色花苞
  cel(
    ctx,
    (c) => {
      c.moveTo(40, 12);
      c.bezierCurveTo(56, 16, 60, 36, 50, 48);
      c.bezierCurveTo(44, 54, 36, 54, 30, 48);
      c.bezierCurveTo(20, 36, 24, 16, 40, 12);
      c.closePath();
    },
    C.pink,
    (c) => {
      fillEll(c, 48, 44, 18, 14, C.pinkDark);
    },
    4
  );
  gloss(ctx, 33, 24, 5, 3.2, -0.5, 0.55);
  ctx.beginPath();
  ctx.moveTo(40, 15);
  ctx.quadraticCurveTo(33, 32, 35, 47);
  ctx.moveTo(40, 15);
  ctx.quadraticCurveTo(47, 32, 45, 47);
  strokeColored(ctx, C.pinkDark, 2.2);

  // 身体
  cel(ctx, (c) => ell(c, 48, 69, 26, 14), C.teal, (c) => fillEll(c, 52, 77, 28, 12, C.tealDark), 4.2);
  fillEll(ctx, 60, 67, 4, 3, C.tealDeep);
  fillEll(ctx, 34, 72, 3.4, 2.6, C.tealDeep);

  // 耳朵 + 头
  cel(
    ctx,
    (c) => poly(c, [[58, 48], [54, 34], [67, 47]]),
    C.teal,
    (c) => fillPoly(c, [[59, 46], [56, 38], [64, 46]], C.tealDark),
    3.4
  );
  cel(
    ctx,
    (c) => poly(c, [[84, 48], [90, 34], [75, 47]]),
    C.teal,
    (c) => fillPoly(c, [[83, 46], [87, 38], [78, 46]], C.tealDark),
    3.4
  );
  cel(ctx, (c) => ell(c, 72, 58, 18, 14), C.teal, (c) => fillEll(c, 68, 67, 21, 9.5, C.tealDark), 4.2);
  gloss(ctx, 63, 48, 5.6, 2.8, -0.4, 0.45);
  fillEll(ctx, 76, 48.5, 3.2, 2.4, C.tealDeep);
  drawEye(ctx, 66, 56, 2.9, 3.5, 0, 2.3, C.red);
  drawEye(ctx, 78, 56.5, 3.1, 3.7, 0, 2.4, C.red);
  ctx.beginPath();
  ctx.moveTo(62, 65.5);
  ctx.quadraticCurveTo(74, 70.5, 85, 65);
  strokeInk(ctx, 2.3);
}

/** 妙蛙花：厚实青绿巨蛙 + 背生红底黄斑巨花 */
function drawPokeVenusaur(ctx: Ctx): void {
  // 四足（粗壮）
  for (const [lx, ly, lw, lh] of [
    [18, 74, 16, 14],
    [33, 78, 15, 11],
    [58, 79, 16, 11],
    [74, 76, 15, 13]
  ] as const) {
    cel(
      ctx,
      (c) => rr(c, lx, ly, lw, lh, 5),
      "#059669",
      (c) => fillEll(c, lx + lw * 0.72, ly + lh, lw, lh * 0.6, C.tealDark),
      3.8
    );
  }
  // 背部大叶片
  const leaves: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [38, 46, 6, 30, 7],
    [38, 44, 12, 8, 7],
    [40, 42, 30, 2, 6.5],
    [44, 42, 58, 4, 7],
    [44, 46, 70, 22, 6.5]
  ];
  for (const [bx, by, tx, ty, bulge] of leaves) {
    cel(
      ctx,
      (c) => leafPath(c, bx, by, tx, ty, bulge),
      C.emerald,
      (c) => fillEll(c, tx, ty, 14, 12, C.greenDark),
      3.4
    );
  }
  // 巨花花瓣（6 瓣放射）
  const petalAngles = [-150, -90, -30, 30, 90, 150];
  for (const deg of petalAngles) {
    const ang = deg * DEG;
    ctx.save();
    ctx.translate(36 + Math.cos(ang) * 12, 28 + Math.sin(ang) * 12);
    ctx.rotate(ang);
    cel(
      ctx,
      (c) => ell(c, 0, 0, 12.6, 9.4),
      "#F43F5E",
      (c) => {
        fillEll(c, 3.2, 4, 13.5, 9.2, "#BE123C");
      },
      3.6
    );
    // 花瓣奶黄斑点
    fillEll(ctx, -3.6, -2.4, 2.1, 1.5, C.creamDark);
    fillEll(ctx, 3.4, -1.8, 1.7, 1.3, C.creamDark);
    fillEll(ctx, 0.2, 3.2, 1.9, 1.4, C.creamDark);
    gloss(ctx, -4.5, -4.5, 4.2, 1.8, -0.3, 0.35);
    ctx.restore();
  }
  // 花心
  celEll(ctx, 36, 28, 8.6, 7.6, C.goldLight, C.amber, 3.2);
  for (const [sx, sy] of [
    [32.5, 26],
    [38, 26.5],
    [35, 30.5],
    [39.5, 31],
    [33, 32.5]
  ] as const) {
    fillEll(ctx, sx, sy, 1.2, 1, C.amberDark);
  }

  // 身体
  cel(ctx, (c) => ell(c, 48, 72, 27, 15), "#059669", (c) => fillEll(c, 52, 80, 29, 12, C.tealDark), 4.4);
  fillEll(ctx, 60, 70, 4.4, 3.2, C.tealDeep);
  fillEll(ctx, 34, 74, 3.8, 2.8, C.tealDeep);

  // 耳朵 + 头
  cel(
    ctx,
    (c) => poly(c, [[60, 52], [56, 38], [70, 51]]),
    "#059669",
    (c) => fillPoly(c, [[61, 50], [58, 42], [67, 50]], C.tealDark),
    3.4
  );
  cel(
    ctx,
    (c) => poly(c, [[88, 52], [94, 38], [79, 51]]),
    "#059669",
    (c) => fillPoly(c, [[87, 50], [91, 42], [82, 50]], C.tealDark),
    3.4
  );
  cel(ctx, (c) => ell(c, 74, 63, 19, 13.5), "#059669", (c) => fillEll(c, 70, 72, 22, 8.5, C.tealDark), 4.2);
  gloss(ctx, 65, 53, 5.8, 2.6, -0.4, 0.42);
  fillEll(ctx, 79, 53, 3.2, 2.4, C.tealDeep);
  // 严厉红瞳
  drawEye(ctx, 67, 61, 2.9, 3.2, 0, 2.3, C.red);
  drawEye(ctx, 80, 61.5, 3.1, 3.4, 0, 2.4, C.red);
  ctx.beginPath();
  ctx.moveTo(60, 55.5);
  ctx.lineTo(69, 57.8);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(87, 55.5);
  ctx.lineTo(78, 57.8);
  strokeInk(ctx, 2.4);
  // 大嘴 + 小尖牙
  ctx.beginPath();
  ctx.moveTo(60, 70);
  ctx.quadraticCurveTo(75, 75.5, 90, 69.5);
  strokeInk(ctx, 2.4);
  cel(ctx, (c) => poly(c, [[65, 72], [68.4, 72.4], [66.8, 75.4]]), C.white, undefined, 1.4);
  cel(ctx, (c) => poly(c, [[81, 72], [84.4, 72], [82.8, 75]]), C.white, undefined, 1.4);
}

/** 皮丘：淡黄小鼠 + 巨大黑尖耳 + 粉脸颊 + 黑色锯齿围脖 */
function drawPokePichu(ctx: Ctx): void {
  // 左耳（黑尖）
  capsule(ctx, 40, 34, 22, 12, 9, C.paleYellow, 6.4);
  cel(ctx, (c) => ell(c, 20, 10.8, 8.5, 5.4, 0.9), "#27272A", undefined, 2.2);
  // 右耳
  capsule(ctx, 60, 34, 78, 12, 9, C.paleYellow, 6.4);
  cel(ctx, (c) => ell(c, 80, 10.8, 8.5, 5.4, -0.9), "#27272A", undefined, 2.2);

  // 黑色小尾巴（右后方）
  cel(
    ctx,
    (c) => poly(c, [[62, 74], [76, 68], [72, 76], [84, 74], [74, 86], [70, 79], [62, 84]]),
    "#27272A",
    undefined,
    2.8
  );

  // 身体
  celEll(ctx, 50, 74, 13.5, 11.5, C.paleYellow, C.yellowDark, 3.8);
  // 小短手
  capsule(ctx, 40, 72, 32, 76, 5, C.paleYellow, 5.6);
  capsule(ctx, 60, 72, 68, 76, 5, C.paleYellow, 5.6);
  // 小脚
  celEll(ctx, 42, 85.5, 7.5, 4.8, C.paleYellow, C.yellowDark, 3.2);
  celEll(ctx, 58, 85.5, 7.5, 4.8, C.paleYellow, C.yellowDark, 3.2);

  // 黑色锯齿围脖
  cel(
    ctx,
    (c) =>
      poly(c, [
        [28, 61],
        [37, 68],
        [45, 62],
        [50, 69],
        [55, 62],
        [63, 68],
        [72, 61],
        [69, 73],
        [60, 69],
        [50, 76],
        [40, 69],
        [31, 73]
      ]),
    "#27272A",
    undefined,
    3.2
  );

  // 大头
  cel(ctx, (c) => ell(c, 50, 47, 21, 17), C.paleYellow, (c) => fillEll(c, 54, 58, 23, 11, C.yellowDark), 4.2);
  gloss(ctx, 40, 36, 7, 3.4, -0.5, 0.55);
  // 粉红脸颊
  cel(ctx, (c) => ell(c, 32, 55, 5, 4.6), C.pink, undefined, 2.4);
  cel(ctx, (c) => ell(c, 68, 55, 5, 4.6), C.pink, undefined, 2.4);
  // 眼睛 + 小嘴
  drawEye(ctx, 42, 45, 3.4, 4.4, 1, 2.4);
  drawEye(ctx, 59, 45, 3.4, 4.4, 1, 2.4);
  ctx.beginPath();
  ctx.moveTo(46, 52.5);
  ctx.quadraticCurveTo(50.5, 56, 55, 52.5);
  strokeInk(ctx, 2.2);
}

/** 皮卡丘：亮黄电鼠 + 长黑尖耳 + 红脸颊 + 闪电尾巴 */
function drawPokePikachu(ctx: Ctx): void {
  // 闪电尾巴（左侧后方）
  cel(
    ctx,
    (c) =>
      poly(c, [
        [38, 84],
        [18, 78],
        [26, 68],
        [8, 60],
        [24, 52],
        [14, 30],
        [36, 42],
        [32, 52],
        [44, 48],
        [40, 66],
        [48, 70]
      ]),
    C.flameYellow,
    (c) => {
      fillEll(c, 16, 72, 26, 28, C.yellowDark);
    },
    3.8
  );
  // 尾巴棕色根部
  capsule(ctx, 46, 82, 34, 78, 7, C.brownDark, 6);

  // 长耳朵（黑尖）
  capsule(ctx, 39, 28, 24, 10, 9, C.yellow, 6.4);
  cel(ctx, (c) => ell(c, 21, 7.5, 8, 5.2, 0.85), "#18181B", undefined, 2.2);
  capsule(ctx, 61, 28, 76, 10, 9, C.yellow, 6.4);
  cel(ctx, (c) => ell(c, 79, 7.5, 8, 5.2, -0.85), "#18181B", undefined, 2.2);

  // 身体
  celEll(ctx, 50, 73, 13.5, 12, C.yellow, C.yellowDark, 3.8);
  capsule(ctx, 39, 71, 32, 75, 5, C.yellow, 5.6);
  capsule(ctx, 61, 71, 68, 75, 5, C.yellow, 5.6);
  celEll(ctx, 41, 85.5, 8, 4.8, C.yellow, C.yellowDark, 3.2);
  celEll(ctx, 59, 85.5, 8, 4.8, C.yellow, C.yellowDark, 3.2);

  // 大头
  cel(ctx, (c) => ell(c, 50, 42, 21, 18), C.yellow, (c) => fillEll(c, 55, 54, 23, 11, C.yellowDark), 4.2);
  gloss(ctx, 40, 30, 7.5, 3.6, -0.5, 0.55);
  // 红脸颊
  cel(ctx, (c) => ell(c, 31, 50, 5.2, 4.8), C.red, (c) => fillEll(c, 33, 53, 5, 3, C.redDark), 2.4);
  cel(ctx, (c) => ell(c, 69, 50, 5.2, 4.8), C.red, (c) => fillEll(c, 71, 53, 5, 3, C.redDark), 2.4);
  // 眼睛 + 鼻子 + 嘴巴
  drawEye(ctx, 41, 40, 3.4, 4.2, 1, 2.4);
  drawEye(ctx, 59, 40, 3.4, 4.2, 1, 2.4);
  fillEll(ctx, 50, 46.5, 1.2, 0.9, OUTLINE_COLOR);
  ctx.beginPath();
  ctx.moveTo(45.5, 50);
  ctx.quadraticCurveTo(48, 53.5, 50, 50);
  ctx.quadraticCurveTo(52, 53.5, 54.5, 50);
  strokeInk(ctx, 2.1);
}

/** 雷丘：橙黄电鼠 + 卷曲深色耳尖 + 长鞭闪电尾 */
function drawPokeRaichu(ctx: Ctx): void {
  // 长鞭尾（身后向上）
  strokeOutlinedCurve(ctx, 40, 78, 6, 86, 12, 58, 4.2, C.brownDark, 6);
  // 尾端闪电
  cel(
    ctx,
    (c) =>
      poly(c, [
        [16, 58],
        [2, 42],
        [9, 38],
        [3, 18],
        [22, 32],
        [14, 37],
        [24, 46],
        [12, 52]
      ]),
    C.goldLight,
    (c) => {
      fillEll(c, 10, 46, 16, 14, C.amber);
    },
    3.2
  );

  // 卷曲的深色耳尖
  capsule(ctx, 39, 26, 26, 19, 8, C.amber, 6.2);
  cel(ctx, (c) => ell(c, 20, 16, 8, 4.8, 0.5), "#7C2D12", undefined, 2.2);
  capsule(ctx, 61, 26, 74, 19, 8, C.amber, 6.2);
  cel(ctx, (c) => ell(c, 80, 16, 8, 4.8, -0.5), "#7C2D12", undefined, 2.2);

  // 身体
  celEll(ctx, 48, 68, 15, 17, C.amber, C.amberDark, 4);
  // 奶油肚皮
  cel(ctx, (c) => ell(c, 52, 70, 9, 12), C.cream, (c) => fillEll(c, 57, 76, 9, 8, C.creamDark), 2.4);
  // 手臂
  capsule(ctx, 56, 60, 68, 64, 6, C.amber, 6);
  capsule(ctx, 42, 60, 31, 65, 6, C.amber, 6);
  // 脚
  celEll(ctx, 40, 85.5, 9, 5, C.amber, C.amberDark, 3.4);
  celEll(ctx, 58, 85.5, 9, 5, C.amber, C.amberDark, 3.4);

  // 头
  cel(ctx, (c) => ell(c, 48, 38, 19, 16.5), C.amber, (c) => fillEll(c, 52, 49, 21, 10, C.amberDark), 4.2);
  gloss(ctx, 38, 26, 7, 3.4, -0.5, 0.5);
  // 黄色脸颊
  cel(ctx, (c) => ell(c, 31, 46, 4.8, 4.4), C.goldLight, undefined, 2.4);
  cel(ctx, (c) => ell(c, 65, 46, 4.8, 4.4), C.goldLight, undefined, 2.4);
  // 眼睛 + 自信笑
  drawEye(ctx, 40, 36, 3.2, 3.9, 1, 2.4);
  drawEye(ctx, 57, 36, 3.2, 3.9, 1, 2.4);
  fillEll(ctx, 48, 42, 1.2, 0.9, OUTLINE_COLOR);
  ctx.beginPath();
  ctx.moveTo(43, 46);
  ctx.quadraticCurveTo(48, 50.5, 53.5, 46);
  strokeInk(ctx, 2.2);
}

/** 凯西：悬浮的金黄超能狐 + 闭眼安睡 + 棕色肩甲 */
function drawPokeAbra(ctx: Ctx): void {
  // 念力小星点（背景层）
  for (const [sx, sy, sr] of [
    [14, 44, 3.6],
    [86, 48, 3.2],
    [18, 68, 2.8],
    [80, 72, 2.6]
  ] as const) {
    cel(ctx, (c) => star(c, sx, sy, sr, sr * 0.36, 4, 0), C.lavender, undefined, 1.6);
  }

  // 小尾巴
  capsule(ctx, 58, 68, 76, 60, 4.4, C.amber, 6);

  // 长尖耳
  cel(
    ctx,
    (c) => poly(c, [[39, 23], [26, 5], [47, 17]]),
    "#FBBF24",
    (c) => fillPoly(c, [[39, 21], [32, 11], [44, 17]], C.amberDark),
    3.4
  );
  cel(
    ctx,
    (c) => poly(c, [[59, 20], [78, 4], [67, 22]]),
    "#FBBF24",
    (c) => fillPoly(c, [[62, 19], [73, 10], [66, 20]], C.amberDark),
    3.4
  );

  // 悬浮盘坐的身体
  celEll(ctx, 48, 62, 13.5, 15, "#FBBF24", C.amberDark, 4);
  // 棕色肩甲
  cel(ctx, (c) => ell(c, 36, 50, 8.5, 6.5, -0.3), C.brownDark, (c) => fillEll(c, 38, 53, 8, 5, C.brownDeep), 3.2);
  cel(ctx, (c) => ell(c, 61, 49, 8.5, 6.5, 0.3), C.brownDark, (c) => fillEll(c, 63, 52, 8, 5, C.brownDeep), 3.2);
  // 胸甲
  cel(ctx, (c) => rr(c, 38, 50, 21, 11, 5), C.brownDark, (c) => fillRect(c, 38, 56, 21, 5, C.brownDeep), 2.6);
  // 手臂
  capsule(ctx, 38, 58, 29, 67, 5.6, "#FBBF24", 6);
  capsule(ctx, 59, 58, 69, 65, 5.6, "#FBBF24", 6);
  // 盘腿（悬浮不落地）
  celEll(ctx, 41, 77, 10, 5.5, "#FBBF24", C.amberDark, 3.2);
  celEll(ctx, 58, 78, 10, 5.5, "#FBBF24", C.amberDark, 3.2);

  // 头 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 49, 33, 18, 15), (c) => ell(c, 65, 37, 9, 6.4)],
    "#FBBF24",
    (c) => {
      fillEll(c, 42, 45, 21, 10, C.amberDark);
      fillEll(c, 66, 44, 11, 5, C.amberDark);
    },
    4
  );
  gloss(ctx, 40, 24, 6, 3, -0.5, 0.5);
  // 闭眼安睡
  ctx.beginPath();
  ctx.moveTo(50, 33);
  ctx.quadraticCurveTo(53, 36, 56, 33);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(62, 34.5);
  ctx.quadraticCurveTo(65, 37.5, 68, 34.5);
  strokeInk(ctx, 2.4);
  // 鼻尖 + 小嘴
  fillEll(ctx, 73, 35.5, 0.9, 0.9, C.amberDark);
  ctx.beginPath();
  ctx.moveTo(66, 40.5);
  ctx.quadraticCurveTo(69, 42, 71.5, 40.5);
  strokeInk(ctx, 1.8);
}

/** 勇基拉：黄超能狐 + 棕色八字胡 + 额头红星 + 蓬松尾 + 单把弯银勺 */
function drawPokeKadabra(ctx: Ctx): void {
  // 蓬松大尾巴（左后方）
  strokeOutlinedCurve(ctx, 38, 78, 8, 74, 17, 50, 10, C.brownDark, 6.6);
  cel(ctx, (c) => ell(c, 27, 64, 7, 3.4, -0.55), C.brownDeep, undefined, 2);

  // 双腿站立
  capsule(ctx, 44, 72, 38, 85, 7.2, C.yellow, 6.2);
  capsule(ctx, 54, 72, 60, 85, 7.2, C.yellow, 6.2);
  celEll(ctx, 34, 88, 7.5, 4, C.yellow, C.yellowDeep, 3.2);
  celEll(ctx, 64, 88, 7.5, 4, C.yellow, C.yellowDeep, 3.2);

  // 身体
  celEll(ctx, 48, 58, 13, 17, C.yellow, C.yellowDeep, 4);
  // 棕色胸甲
  cel(ctx, (c) => rr(c, 37, 48, 22, 13, 6), C.brownDark, (c) => fillRect(c, 37, 56, 22, 5, C.brownDeep), 2.6);
  ctx.beginPath();
  ctx.moveTo(41, 54);
  ctx.lineTo(55, 54);
  strokeColored(ctx, C.brownDeep, 1.8);
  // 肩甲
  cel(ctx, (c) => ell(c, 36, 47, 6.5, 5.2, -0.3), C.brownDark, undefined, 2.6);
  cel(ctx, (c) => ell(c, 60, 46, 6.5, 5.2, 0.3), C.brownDark, undefined, 2.6);

  // 左臂
  capsule(ctx, 39, 52, 27, 44, 5.6, C.yellow, 6);
  // 右臂举起弯银勺
  capsule(ctx, 57, 52, 70, 38, 5.8, C.yellow, 6);
  drawSpoon(ctx, 72, 36, 0.72);

  // 耳朵（先画）
  cel(
    ctx,
    (c) => poly(c, [[36, 18], [24, 4], [44, 14]]),
    C.yellow,
    (c) => fillPoly(c, [[36, 16], [29, 8], [42, 14]], C.yellowDeep),
    3.2
  );
  cel(
    ctx,
    (c) => poly(c, [[56, 16], [68, 2], [60, 18]]),
    C.yellow,
    (c) => fillPoly(c, [[57, 15], [64, 6], [60, 16]], C.yellowDeep),
    3.2
  );

  // 头 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 46, 30, 17, 15), (c) => ell(c, 61, 34, 9, 6.2)],
    C.yellow,
    (c) => {
      fillEll(c, 40, 41, 20, 10, C.yellowDeep);
      fillEll(c, 62, 40, 10, 5, C.yellowDeep);
    },
    4
  );
  gloss(ctx, 38, 21, 5.5, 2.8, -0.5, 0.5);
  // 额头红星
  cel(ctx, (c) => star(c, 47, 20, 5.6, 2.4), C.red, undefined, 2);
  // 锐利眼睛
  drawEye(ctx, 39, 29, 2.8, 3.2, 1, 2.2);
  drawEye(ctx, 52, 29, 2.8, 3.2, 1, 2.2);
  // 棕色八字胡（主须 + 副须）
  cel(ctx, (c) => leafPath(c, 42, 36, 24, 46, 3.2), C.brownDark, undefined, 2.4);
  cel(ctx, (c) => leafPath(c, 51, 36, 69, 44, 3.2), C.brownDark, undefined, 2.4);
  cel(ctx, (c) => leafPath(c, 41, 37, 28, 53, 2.2), C.brownDark, undefined, 2);
  cel(ctx, (c) => leafPath(c, 52, 37, 65, 52, 2.2), C.brownDark, undefined, 2);
  fillEll(ctx, 69, 32.5, 0.9, 0.9, C.yellowDeep);
}

/** 胡地：高瘦黄超能贤者 + 长须 + 棕色胸甲 + 双持弯银勺 */
function drawPokeAlakazam(ctx: Ctx): void {
  // 修长双腿
  capsule(ctx, 44, 66, 37, 84, 7, C.goldLight, 6);
  capsule(ctx, 56, 66, 63, 84, 7, C.goldLight, 6);
  celEll(ctx, 32, 87.5, 8.5, 4.2, C.goldLight, C.yellowDeep, 3.2);
  celEll(ctx, 67, 87.5, 8.5, 4.2, C.goldLight, C.yellowDeep, 3.2);

  // 修长身体
  celEll(ctx, 50, 52, 12, 17, C.goldLight, C.yellowDark, 4);
  // 棕色胸甲（三段）
  cel(ctx, (c) => rr(c, 39, 42, 22, 7.5, 3.5), C.brownDark, (c) => fillRect(c, 39, 46.5, 22, 3, C.brownDeep), 2.4);
  cel(ctx, (c) => rr(c, 40.5, 50, 19, 6.5, 3), C.brownDark, (c) => fillRect(c, 40.5, 54, 19, 2.5, C.brownDeep), 2.4);
  cel(ctx, (c) => rr(c, 42, 57, 16, 5.5, 2.7), C.brownDark, undefined, 2.2);
  // 肩甲
  cel(ctx, (c) => ell(c, 37, 42, 6.8, 5.4, -0.3), C.brownDark, (c) => fillEll(c, 38, 45, 6, 4, C.brownDeep), 2.6);
  cel(ctx, (c) => ell(c, 63, 42, 6.8, 5.4, 0.3), C.brownDark, (c) => fillEll(c, 64, 45, 6, 4, C.brownDeep), 2.6);

  // 双臂平举，各持一把弯银勺
  capsule(ctx, 40, 46, 24, 40, 5.6, C.goldLight, 6);
  capsule(ctx, 60, 46, 76, 40, 5.6, C.goldLight, 6);
  drawSpoon(ctx, 22, 38, -0.65);
  drawSpoon(ctx, 78, 38, 0.65);

  // 耳朵（先画）
  cel(
    ctx,
    (c) => poly(c, [[41, 14], [28, 2], [46, 10]]),
    C.goldLight,
    (c) => fillPoly(c, [[41, 12], [33, 6], [44, 10]], C.yellowDark),
    3.2
  );
  cel(
    ctx,
    (c) => poly(c, [[59, 14], [72, 2], [54, 10]]),
    C.goldLight,
    (c) => fillPoly(c, [[59, 12], [67, 6], [56, 10]], C.yellowDark),
    3.2
  );

  // 头 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 50, 24, 14, 12.5), (c) => ell(c, 62, 27.5, 7.5, 5.4)],
    C.goldLight,
    (c) => {
      fillEll(c, 45, 34, 17, 9, C.yellowDark);
      fillEll(c, 64, 33, 8, 4, C.yellowDark);
    },
    4
  );
  gloss(ctx, 43, 16, 5, 2.4, -0.5, 0.5);
  // 锐眼
  drawEye(ctx, 44, 23.5, 2.4, 2.8, 1, 2);
  drawEye(ctx, 55, 23.5, 2.4, 2.8, 1, 2);
  // 垂胸长须
  cel(ctx, (c) => leafPath(c, 45, 29, 28, 58, 3.6), C.brownDark, undefined, 2.4);
  cel(ctx, (c) => leafPath(c, 53, 29, 71, 56, 3.6), C.brownDark, undefined, 2.4);
  cel(ctx, (c) => leafPath(c, 44, 30, 34, 52, 2), C.brownDark, undefined, 2);
  cel(ctx, (c) => leafPath(c, 54, 30, 64, 50, 2), C.brownDark, undefined, 2);
  fillEll(ctx, 68, 26.5, 0.8, 0.8, C.yellowDeep);
}

// ---------------------------------------------------------------------------
// 敌方占位（朝左）
// ---------------------------------------------------------------------------

/** 小拉达：紫色小鼠 + 奶油肚皮 + 长胡须 + 卷尾 + 醒目大门牙 */
function drawEnemyRattata(ctx: Ctx): void {
  // 卷尾（右后方）
  strokeOutlinedPath(
    ctx,
    (c) => {
      c.moveTo(74, 76);
      c.bezierCurveTo(96, 78, 98, 58, 86, 54);
      c.bezierCurveTo(78, 52, 78, 62, 86, 62);
    },
    4.4,
    "#C084FC",
    6
  );

  // 耳朵（先画）
  cel(ctx, (c) => ell(c, 51, 36, 8, 10, 0.35), C.purple, (c) => fillEll(c, 53, 39, 7, 8, C.purpleDeep), 3.4);
  cel(ctx, (c) => ell(c, 51, 37, 4, 5.6, 0.35), C.pinkSoft, undefined, 1.8);
  cel(ctx, (c) => ell(c, 35, 38, 7.5, 9.5, -0.25), C.purple, (c) => fillEll(c, 37, 41, 6.5, 8, C.purpleDeep), 3.4);
  cel(ctx, (c) => ell(c, 35, 39, 3.8, 5.2, -0.25), C.pinkSoft, undefined, 1.8);

  // 四足
  for (const [fx, fy] of [
    [42, 86],
    [54, 87],
    [68, 86],
    [79, 84]
  ] as const) {
    cel(ctx, (c) => ell(c, fx, fy, 6.2, 4.2), C.purple, (c) => fillEll(c, fx + 2, fy + 2, 6, 3, C.purpleDeep), 3);
  }

  // 身体
  celEll(ctx, 60, 72, 24, 14, C.purple, C.purpleDeep, 4.2);
  // 奶油肚皮
  cel(ctx, (c) => ell(c, 56, 79, 12.5, 5.4), C.cream, (c) => fillEll(c, 60, 82, 13, 4, C.creamDark), 2.2);

  // 头 + 尖吻
  celUnion(
    ctx,
    [(c) => ell(c, 39, 55, 16.5, 14), (c) => ell(c, 25, 61, 10, 6.4)],
    C.purple,
    (c) => {
      fillEll(c, 42, 64, 17, 8, C.purpleDeep);
      fillEll(c, 24, 65, 9, 4, C.purpleDeep);
    },
    4
  );
  gloss(ctx, 33, 46, 5.5, 2.8, -0.5, 0.45);
  // 长胡须
  ctx.beginPath();
  ctx.moveTo(19, 58);
  ctx.lineTo(2, 52);
  ctx.moveTo(18, 61);
  ctx.lineTo(1, 61);
  ctx.moveTo(19, 64);
  ctx.lineTo(3, 70);
  strokeInk(ctx, 1.5);
  // 红瞳 + 怒眉
  drawEye(ctx, 31, 52, 3.2, 3.8, -1, 2.3, C.red);
  drawEye(ctx, 44, 50.5, 2.8, 3.4, -1, 2.2, C.red);
  ctx.beginPath();
  ctx.moveTo(25, 45.5);
  ctx.lineTo(35, 48.5);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(49, 44.5);
  ctx.lineTo(41, 47.5);
  strokeInk(ctx, 2.2);
  // 大门牙
  cel(ctx, (c) => rr(c, 15, 63, 6.4, 9, 2), C.white, undefined, 2.2);
  // 嘴角
  ctx.beginPath();
  ctx.moveTo(14, 66);
  ctx.quadraticCurveTo(20, 69, 25, 66.5);
  strokeInk(ctx, 1.8);
}

/** 大岩蛇的岩块链（从尾到头逐节叠画） */
const ONIX_ROCKS: ReadonlyArray<readonly [number, number, number, number]> = [
  [86, 76, 7.5, 0.2],
  [78, 79, 8.5, 0.7],
  [67, 79, 9.5, 0.1],
  [56, 78, 10, 0.5],
  [46, 72, 10.5, 0.9],
  [45, 61, 11.5, 0.3],
  [56, 54, 11.5, 0.7],
  [69, 54, 11, 0.15],
  [78, 45, 10.5, 0.55],
  [73, 34, 10, 0.9],
  [61, 30, 10.5, 0.25],
  [49, 31, 10, 0.65]
];

/** 生成不规则七边形岩块顶点 */
function rockPoints(
  cx: number,
  cy: number,
  r: number,
  rot: number,
  seedIdx: number
): Array<readonly [number, number]> {
  const count = 7;
  const mult = [1.0, 0.92, 1.06, 0.9, 1.02, 0.94, 0.98];
  const pts: Array<readonly [number, number]> = [];
  for (let i = 0; i < count; i++) {
    const ang = rot + (i / count) * Math.PI * 2;
    const rad = r * mult[(i + seedIdx) % mult.length];
    pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
  }
  return pts;
}

/** 大岩蛇：盘绕的灰色巨石蛇 + 头角 + 严厉眼神 */
function drawEnemyOnix(ctx: Ctx): void {
  // 头角（先画，位于头后）
  cel(
    ctx,
    (c) => poly(c, [[33, 24], [46, 4], [43, 24]]),
    C.bone,
    (c) => fillPoly(c, [[36, 22], [44, 9], [42, 23]], C.rockLight),
    3.6
  );

  // 岩石蛇身（逐节叠画）
  ONIX_ROCKS.forEach(([x, y, r, rot], idx) => {
    const base = idx % 2 === 0 ? "#7C7671" : "#87817C";
    const pts = rockPoints(x, y, r, rot, idx);
    cel(
      ctx,
      (c) => poly(c, pts),
      base,
      (c) => {
        fillEll(c, x + r * 0.42, y + r * 0.45, r * 1.08, r * 0.95, C.rockDark);
        fillPoly(
          c,
          [
            [x - r * 0.55, y - r * 0.15],
            [x - r * 0.15, y - r * 0.62],
            [x + r * 0.12, y - r * 0.28],
            [x - r * 0.32, y + r * 0.08]
          ],
          "rgba(214, 211, 209, 0.5)"
        );
      },
      3.6
    );
  });

  // 头部 + 吻部
  celUnion(
    ctx,
    [(c) => ell(c, 32, 34, 16, 12.5), (c) => ell(c, 19, 37, 9.5, 7)],
    C.rockLight,
    (c) => {
      fillEll(c, 34, 42, 19, 8, C.rockDark);
      fillEll(c, 17, 42, 9, 4, C.rockDark);
    },
    4
  );
  gloss(ctx, 26, 26, 6, 2.6, -0.4, 0.35);
  // 凶眼
  drawEye(ctx, 27, 32, 3.4, 3.8, -1, 2.3);
  drawEye(ctx, 39, 31.5, 3, 3.4, -1, 2.2);
  ctx.beginPath();
  ctx.moveTo(21, 25.5);
  ctx.lineTo(32, 28.5);
  strokeInk(ctx, 2.6);
  ctx.beginPath();
  ctx.moveTo(45, 25);
  ctx.lineTo(36, 28);
  strokeInk(ctx, 2.4);
  // 嘴线 + 小尖牙
  ctx.beginPath();
  ctx.moveTo(10, 39.5);
  ctx.quadraticCurveTo(20, 43, 30, 40.5);
  strokeInk(ctx, 2.2);
  cel(ctx, (c) => poly(c, [[14, 40], [19, 40], [16, 45]]), C.white, undefined, 1.6);
}

/** 阿柏怪：盘绕紫色眼镜蛇 + 展开兜帽黄红脸谱 + 分叉信子 */
function drawEnemyArbok(ctx: Ctx): void {
  // 尾端（右后方扬起）
  strokeOutlinedCurve(ctx, 80, 74, 96, 74, 90, 58, 6, C.purpleDeep, 6.2);

  // 下层盘绕
  cel(ctx, (c) => ell(c, 58, 79, 28, 10), C.purpleDeep, (c) => fillEll(c, 62, 86, 30, 9, C.purpleNight), 4.2);
  ctx.save();
  ctx.beginPath();
  ell(ctx, 58, 79, 28, 10);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(42, 72);
  ctx.quadraticCurveTo(56, 70, 70, 74);
  strokeColored(ctx, C.gold, 2.6);
  ctx.beginPath();
  ctx.moveTo(46, 84);
  ctx.quadraticCurveTo(62, 86, 80, 80);
  strokeColored(ctx, C.red, 2.6);
  ctx.restore();

  // 上层盘绕
  cel(ctx, (c) => ell(c, 60, 67, 22, 8.5), C.purple, (c) => fillEll(c, 64, 72, 23, 7, C.purpleDeep), 4);
  ctx.save();
  ctx.beginPath();
  ell(ctx, 60, 67, 22, 8.5);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(44, 64);
  ctx.quadraticCurveTo(60, 61, 76, 65);
  strokeColored(ctx, C.gold, 2.4);
  ctx.restore();

  // 展开的兜帽
  cel(
    ctx,
    (c) => {
      c.moveTo(34, 58);
      c.quadraticCurveTo(5, 56, 9, 33);
      c.quadraticCurveTo(13, 12, 40, 11);
      c.quadraticCurveTo(68, 12, 71, 33);
      c.quadraticCurveTo(75, 52, 54, 58);
      c.closePath();
    },
    C.purpleDeep,
    (c) => {
      fillEll(c, 56, 54, 26, 22, C.purpleNight);
    },
    4.2
  );
  // 兜帽脸谱花纹（黄底红眼）
  cel(ctx, (c) => ell(c, 40, 35, 19, 12.5), C.gold, (c) => fillEll(c, 46, 42, 18, 9, C.amber), 3);
  cel(ctx, (c) => poly(c, [[25, 29], [36, 33.5], [26, 37]]), C.red, undefined, 1.8);
  cel(ctx, (c) => poly(c, [[55, 29], [44, 33.5], [54, 37]]), C.red, undefined, 1.8);
  cel(
    ctx,
    (c) => poly(c, [[31, 41], [49, 41], [45, 45.5], [35, 45.5]]),
    C.purpleNight,
    undefined,
    1.6
  );

  // 头部（前层，朝左）
  celUnion(
    ctx,
    [(c) => ell(c, 25, 30, 15, 11.5), (c) => ell(c, 13, 33, 8, 5.6)],
    C.purpleDark,
    (c) => {
      fillEll(c, 28, 38, 17, 7, C.purpleNight);
      fillEll(c, 12, 37, 8, 4, C.purpleNight);
    },
    4
  );
  // 凶眼 + 怒眉
  drawEye(ctx, 21, 27.5, 3.2, 3.6, -1, 2.2, C.goldLight);
  ctx.beginPath();
  ctx.moveTo(15, 22);
  ctx.lineTo(26, 24.5);
  strokeInk(ctx, 2.5);
  ctx.beginPath();
  ctx.moveTo(38, 21.5);
  ctx.lineTo(29, 24);
  strokeInk(ctx, 2.2);
  // 嘴线 + 尖牙
  ctx.beginPath();
  ctx.moveTo(6, 36);
  ctx.quadraticCurveTo(14, 39.5, 23, 37);
  strokeInk(ctx, 2);
  cel(ctx, (c) => poly(c, [[9, 36.2], [13.5, 36.6], [11, 41]]), C.white, undefined, 1.5);
  // 分叉红信子
  const tongue = (c: Ctx): void => {
    c.moveTo(6, 35);
    c.lineTo(1.5, 35);
    c.moveTo(3.8, 35);
    c.lineTo(1.2, 32);
    c.moveTo(3.8, 35);
    c.lineTo(1.2, 38);
  };
  ctx.beginPath();
  tongue(ctx);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  tongue(ctx);
  strokeColored(ctx, C.red, 1.2);
}

/** 暗影超梦 Boss：暗紫超能人形猫 + 发光洋红眼 + 粗长紫尾 + 暗影气场 */
function drawEnemyBossMewtwo(ctx: Ctx): void {
  const base = "#6D28D9";
  const shade = "#4C1D95";
  const midDark = "#5B21B6";
  const belly = "#A78BFA";
  const footDeep = "#3B0F73";

  // 暗影超能气场（背景层）
  ctx.save();
  fillEll(ctx, 50, 52, 45, 43, "rgba(76, 29, 149, 0.2)");
  ctx.beginPath();
  ctx.ellipse(50, 52, 42, 40, 0, 0, Math.PI * 2);
  strokeColored(ctx, "rgba(192, 38, 211, 0.55)", 2.6);
  ctx.beginPath();
  ctx.ellipse(50, 52, 38, 36, 0, 0, Math.PI * 2);
  strokeColored(ctx, "rgba(255, 77, 240, 0.35)", 1.6);
  // 暗影焰须
  fillPoly(
    ctx,
    [
      [12, 70],
      [6, 62],
      [15, 62],
      [10, 52],
      [20, 60],
      [17, 68]
    ],
    "rgba(88, 28, 135, 0.55)"
  );
  fillPoly(
    ctx,
    [
      [84, 26],
      [92, 18],
      [88, 28],
      [96, 28],
      [86, 36]
    ],
    "rgba(192, 38, 211, 0.42)"
  );
  ctx.restore();

  // 粗长紫色尾巴（右侧卷起）
  strokeOutlinedPath(
    ctx,
    (c) => {
      c.moveTo(58, 72);
      c.bezierCurveTo(88, 82, 97, 62, 88, 46);
      c.bezierCurveTo(84, 38, 74, 40, 76, 48);
    },
    7,
    "#7C3AED",
    6.6
  );

  // 远侧手臂（后层，向右下收）
  capsule(ctx, 56, 44, 69, 55, 6.6, midDark, 6);
  capsule(ctx, 69, 55, 64, 66, 6, midDark, 5.6);

  // 双腿（屈膝站姿）
  capsule(ctx, 55, 68, 66, 76, 8, midDark, 6.4);
  capsule(ctx, 66, 76, 63, 87, 6.6, midDark, 6);
  celEll(ctx, 62, 87.5, 8.5, 4.4, midDark, footDeep, 3.2);
  capsule(ctx, 45, 68, 36, 77, 8.4, base, 6.6);
  capsule(ctx, 36, 77, 40, 87, 7, base, 6.2);
  celEll(ctx, 33, 87.5, 9, 4.6, base, shade, 3.4);

  // 髋部与修长躯干
  celEll(ctx, 50, 67, 12.5, 7.5, base, shade, 3.8);
  celEll(ctx, 50, 53, 11.5, 17.5, base, shade, 4.2);
  // 浅紫胸腹
  cel(
    ctx,
    (c) => ell(c, 48.5, 52, 5.8, 11.5),
    belly,
    (c) => fillEll(c, 51, 58, 6, 8, C.violet),
    2.2
  );
  // 肩部
  celEll(ctx, 44, 42, 7, 5.6, base, shade, 3.2, -0.3);
  celEll(ctx, 57, 42, 6.6, 5.2, base, shade, 3.2, 0.3);

  // 近侧手臂（向左前伸出，三指利爪）
  capsule(ctx, 42, 43, 28, 48, 7, base, 6.2);
  capsule(ctx, 28, 48, 17, 42, 6.2, base, 5.8);
  celEll(ctx, 15, 41, 5.2, 4.6, base, shade, 2.8);
  for (const [fx, fy] of [
    [11, 37],
    [10, 41],
    [12.5, 45]
  ] as const) {
    cel(
      ctx,
      (c) => poly(c, [[fx - 2, fy - 1], [fx - 6, fy], [fx - 1.6, fy + 1.8]]),
      belly,
      undefined,
      1.6
    );
  }

  // 颈部
  cel(ctx, (c) => rr(c, 43, 34, 10, 10, 4), base, (c) => fillRect(c, 44, 40, 10, 5, shade), 3.6);
  // 头角（后层）
  cel(
    ctx,
    (c) => poly(c, [[52, 17], [60, 2], [60, 19]]),
    base,
    (c) => fillPoly(c, [[54, 16], [59, 6], [59, 17]], shade),
    3.4
  );
  cel(
    ctx,
    (c) => poly(c, [[58, 20], [70, 7], [65, 23]]),
    base,
    (c) => fillPoly(c, [[60, 19], [67, 10], [64, 21]], shade),
    3.4
  );

  // 头部 + 短吻（朝左）
  celUnion(
    ctx,
    [(c) => ell(c, 45, 24, 13, 11.5), (c) => ell(c, 33, 27, 8, 5.6)],
    base,
    (c) => {
      fillEll(c, 48, 32, 15, 7, shade);
      fillEll(c, 32, 32, 8, 4, shade);
    },
    4
  );
  gloss(ctx, 40, 16, 5.5, 2.4, -0.4, 0.35);

  // 发光洋红双眼
  fillEll(ctx, 38.5, 23, 5.2, 4.6, "rgba(255, 77, 240, 0.38)");
  fillEll(ctx, 49, 22.5, 4.6, 4.2, "rgba(255, 77, 240, 0.38)");
  cel(ctx, (c) => ell(c, 38.5, 23, 3.4, 3), C.magenta, undefined, 2);
  cel(ctx, (c) => ell(c, 49, 22.5, 3, 2.7), C.magenta, undefined, 2);
  fillEll(ctx, 37.6, 22.2, 1, 0.9, "#FFFFFF");
  fillEll(ctx, 48.2, 21.8, 0.9, 0.8, "#FFFFFF");

  // 怒眉 + 嘴
  ctx.beginPath();
  ctx.moveTo(34, 18);
  ctx.lineTo(42, 21);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(54, 17.5);
  ctx.lineTo(45, 20.5);
  strokeInk(ctx, 2.4);
  ctx.beginPath();
  ctx.moveTo(26, 31);
  ctx.quadraticCurveTo(33, 34, 39, 31.5);
  strokeInk(ctx, 1.8);
}

// ---------------------------------------------------------------------------
// 老虎机符号徽记（正面居中）
// ---------------------------------------------------------------------------

/** 火符号：红橙外焰 + 明黄内焰 */
function drawSymFire(ctx: Ctx): void {
  cel(
    ctx,
    (c) => {
      c.moveTo(50, 93);
      c.bezierCurveTo(24, 93, 8, 75, 14, 55);
      c.bezierCurveTo(17, 45, 26, 41, 28, 28);
      c.bezierCurveTo(34, 37, 38, 39, 40, 24);
      c.bezierCurveTo(44, 12, 54, 6, 61, 2);
      c.bezierCurveTo(58, 16, 68, 24, 74, 36);
      c.bezierCurveTo(84, 50, 87, 75, 68, 87);
      c.bezierCurveTo(62, 91, 56, 93, 50, 93);
      c.closePath();
    },
    C.red,
    (c) => {
      fillEll(c, 66, 82, 36, 34, C.redDark);
    },
    4.4
  );
  cel(
    ctx,
    (c) => {
      c.moveTo(52, 83);
      c.bezierCurveTo(38, 83, 30, 73, 34, 63);
      c.bezierCurveTo(37, 55, 44, 53, 46, 43);
      c.bezierCurveTo(54, 51, 67, 57, 69, 69);
      c.bezierCurveTo(71, 77, 62, 83, 52, 83);
      c.closePath();
    },
    C.goldLight,
    (c) => {
      fillEll(c, 62, 78, 18, 14, C.amber);
    },
    3
  );
  gloss(ctx, 40, 72, 5, 7, 0.5, 0.4);
}

/** 水符号：亮蓝水滴 + 白色波光 */
function drawSymWater(ctx: Ctx): void {
  cel(
    ctx,
    (c) => {
      c.moveTo(50, 7);
      c.bezierCurveTo(58, 26, 82, 42, 82, 62);
      c.bezierCurveTo(82, 80, 68, 93, 50, 93);
      c.bezierCurveTo(32, 93, 18, 80, 18, 62);
      c.bezierCurveTo(18, 42, 42, 26, 50, 7);
      c.closePath();
    },
    C.blue,
    (c) => {
      fillEll(c, 68, 78, 34, 32, C.blueDeep);
    },
    4.4
  );
  gloss(ctx, 37, 58, 6.5, 11, 0.45, 0.75);
  fillEll(ctx, 32, 76, 2.4, 3.2, "rgba(255, 253, 245, 0.75)", 0.3);
}

/** 草符号：翠绿叶片 + 中央主脉与侧脉 */
function drawSymGrass(ctx: Ctx): void {
  // 叶柄
  capsule(ctx, 16, 84, 8, 95, 5, C.greenDark, 5.4);
  // 叶片主体
  cel(
    ctx,
    (c) => {
      c.moveTo(15, 85);
      c.quadraticCurveTo(8, 34, 88, 9);
      c.quadraticCurveTo(96, 68, 15, 85);
      c.closePath();
    },
    C.emerald,
    (c) => {
      fillEll(c, 52, 80, 44, 28, C.greenDark);
    },
    4.4
  );
  gloss(ctx, 38, 46, 9, 4.5, -0.75, 0.5);
  // 主叶脉 + 侧脉
  ctx.beginPath();
  ctx.moveTo(18, 83);
  ctx.quadraticCurveTo(46, 54, 82, 17);
  strokeColored(ctx, C.greenDark, 3);
  ctx.beginPath();
  ctx.moveTo(32, 68);
  ctx.quadraticCurveTo(28, 56, 30, 46);
  ctx.moveTo(46, 54);
  ctx.quadraticCurveTo(46, 42, 50, 32);
  ctx.moveTo(60, 40);
  ctx.quadraticCurveTo(66, 32, 70, 24);
  ctx.moveTo(40, 62);
  ctx.quadraticCurveTo(52, 66, 64, 66);
  ctx.moveTo(54, 48);
  ctx.quadraticCurveTo(68, 50, 78, 44);
  strokeColored(ctx, C.greenDark, 2.2);
}

/** 电符号：明黄闪电 + 硬边暗面 + 白色高光 */
function drawSymElectric(ctx: Ctx): void {
  cel(
    ctx,
    (c) =>
      poly(c, [
        [64, 4],
        [24, 54],
        [46, 54],
        [36, 96],
        [80, 42],
        [58, 42],
        [72, 4]
      ]),
    C.goldLight,
    (c) => {
      fillEll(c, 62, 74, 26, 30, C.yellowDark);
    },
    4.4
  );
  ctx.beginPath();
  ctx.moveTo(60, 13);
  ctx.lineTo(35, 48);
  strokeColored(ctx, "rgba(255, 253, 245, 0.85)", 3);
}

/** 超能符号：淡紫眼形徽记 + 深紫螺旋虹膜 */
function drawSymPsychic(ctx: Ctx): void {
  const eyeOutline = (c: Ctx): void => {
    c.moveTo(6, 50);
    c.quadraticCurveTo(50, 3, 94, 50);
    c.quadraticCurveTo(50, 97, 6, 50);
    c.closePath();
  };
  // 眼形外框
  cel(ctx, eyeOutline, C.paleLavender, (c) => {
    fillEll(c, 56, 66, 42, 26, C.lavender);
  }, 4.4);

  // 螺旋虹膜（裁剪在眼形内）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(10, 50);
  ctx.quadraticCurveTo(50, 9, 90, 50);
  ctx.quadraticCurveTo(50, 91, 10, 50);
  ctx.closePath();
  ctx.clip();
  fillEll(ctx, 50, 50, 27, 27, "#D8B4FE");
  const traceSpiral = (): void => {
    ctx.beginPath();
    const steps = 56;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = -0.9 + t * Math.PI * 3.2;
      const rad = 2.2 + t * 25;
      const px = 50 + Math.cos(ang) * rad * 0.94;
      const py = 50 + Math.sin(ang) * rad * 0.8;
      if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  traceSpiral();
  strokeInk(ctx, 8.4);
  ctx.beginPath();
  traceSpiral();
  strokeColored(ctx, C.purpleDark, 4.2);
  ctx.restore();

  // 眼形外描边（压回螺旋之上）
  ctx.beginPath();
  eyeOutline(ctx);
  strokeInk(ctx, 4.4);
  gloss(ctx, 26, 30, 6, 2.8, -0.5, 0.85);
}

/** 大师球符号：紫白球体 + 黑腰线 + 金色 M 纹章 + 粉色侧凸 */
function drawSymJoker(ctx: Ctx): void {
  // 粉色侧凸（后层）
  cel(ctx, (c) => ell(c, 12, 54, 10, 13), C.pink, (c) => fillEll(c, 14, 60, 10, 10, C.pinkDark), 3.8);
  cel(ctx, (c) => ell(c, 88, 54, 10, 13), C.pink, (c) => fillEll(c, 90, 60, 10, 10, C.pinkDark), 3.8);

  // 球体本色（白）
  cel(ctx, (c) => ell(c, 50, 54, 40, 40), "#F8FAFC", (c) => fillEll(c, 62, 72, 40, 34, C.steel), 0);

  // 裁剪到球体内绘制上半紫、下半暗部、黑腰线与高光
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(50, 54, 40, 40, 0, 0, Math.PI * 2);
  ctx.clip();
  fillRect(ctx, 0, 0, 100, 52, C.purple);
  fillEll(ctx, 68, 30, 34, 26, C.purpleDeep);
  fillEll(ctx, 66, 74, 34, 22, C.steel);
  fillEll(ctx, 42, 26, 15, 8, "rgba(255, 253, 245, 0.35)", -0.3);
  fillRect(ctx, 0, 45, 100, 13, OUTLINE_COLOR);
  ctx.restore();

  // 球体粗描边
  ctx.beginPath();
  ell(ctx, 50, 54, 40, 40);
  strokeInk(ctx, 4.6);

  // 金色 M 纹章
  strokeOutlinedPath(
    ctx,
    (c) => {
      c.moveTo(38, 41);
      c.lineTo(38, 20);
      c.lineTo(50, 33);
      c.lineTo(62, 20);
      c.lineTo(62, 41);
    },
    3.8,
    C.gold,
    3.2
  );

  // 中心按钮
  cel(ctx, (c) => ell(c, 50, 52, 9.5, 9.5), "#F8FAFC", (c) => fillEll(c, 52, 56, 9, 7, C.steel), 3.4);
  gloss(ctx, 46.5, 48.5, 2.6, 2, -0.5, 0.9);

  // 球体高光弧
  ctx.beginPath();
  ctx.arc(50, 54, 33, Math.PI * 1.1, Math.PI * 1.42);
  strokeColored(ctx, "rgba(255, 253, 245, 0.55)", 3.2);
}

// ---------------------------------------------------------------------------
// UI 占位
// ---------------------------------------------------------------------------

/** 道馆转盘框：红底白条纹 + 金色护角与铆钉 + 中央透明镂空窗 */
function drawUiSlotFrame(ctx: Ctx): void {
  // 红色外框（evenodd 挖出透明中窗）
  ctx.save();
  ctx.beginPath();
  rr(ctx, 4, 4, 92, 92, 18);
  rr(ctx, 16, 16, 68, 68, 12);
  ctx.fillStyle = C.red;
  ctx.fill("evenodd");
  ctx.clip("evenodd");
  // 底部 / 右侧硬边暗面
  fillRect(ctx, 0, 82, 100, 18, C.redDark);
  fillRect(ctx, 82, 0, 18, 100, C.redDark);
  // 四边白色场馆条纹
  fillRR(ctx, 37, 5.5, 26, 10, 4, C.white);
  fillRR(ctx, 37, 84.5, 26, 10, 4, C.white);
  fillRR(ctx, 5.5, 37, 10, 26, 4, C.white);
  fillRR(ctx, 84.5, 37, 10, 26, 4, C.white);
  ctx.restore();

  // 四角金色护角圆章
  for (const [cx, cy] of [
    [11.5, 11.5],
    [88.5, 11.5],
    [11.5, 88.5],
    [88.5, 88.5]
  ] as const) {
    cel(ctx, (c) => ell(c, cx, cy, 6.2, 6.2), C.gold, (c) => fillEll(c, cx + 2.2, cy + 2.2, 5.4, 4.6, C.goldDark), 2.5);
    gloss(ctx, cx - 1.9, cy - 1.9, 1.7, 1.2, -0.6, 0.9);
  }
  // 四边中点金铆钉
  for (const [rx, ry] of [
    [50, 10],
    [50, 90],
    [10, 50],
    [90, 50]
  ] as const) {
    cel(ctx, (c) => ell(c, rx, ry, 3, 3), C.goldLight, undefined, 1.8);
  }

  // 内窗金色压边 + 内外粗描边
  ctx.beginPath();
  rr(ctx, 18.8, 18.8, 62.4, 62.4, 10);
  strokeColored(ctx, C.gold, 2.4);
  ctx.beginPath();
  rr(ctx, 4, 4, 92, 92, 18);
  strokeInk(ctx, 4.6);
  ctx.beginPath();
  rr(ctx, 16, 16, 68, 68, 12);
  strokeInk(ctx, 4.2);
}

/** 宝可币：厚实金币 + 内环 + 浮雕星徽 + 暖白高光 */
function drawUiCoin(ctx: Ctx): void {
  cel(ctx, (c) => ell(c, 50, 50, 42, 42), C.gold, (c) => fillEll(c, 64, 66, 38, 32, C.goldDark), 4.8);
  // 内环压印
  ctx.beginPath();
  ctx.arc(50, 50, 32.5, 0, Math.PI * 2);
  strokeColored(ctx, C.goldDeep, 3.2);
  // 浮雕星徽
  cel(ctx, (c) => star(c, 50, 51, 17, 7.6), C.goldLight, (c) => fillEll(c, 56, 58, 18, 14, C.gold), 2.8);
  // 暖白高光弧 + 亮点
  ctx.beginPath();
  ctx.arc(50, 50, 35.5, Math.PI * 1.1, Math.PI * 1.44);
  strokeColored(ctx, "rgba(255, 253, 245, 0.9)", 4.2);
  gloss(ctx, 29, 27, 3, 3, 0, 0.9);
}

/** 道馆生命：饱满绯红爱心 + 果冻高光 */
function drawUiHeart(ctx: Ctx): void {
  cel(
    ctx,
    (c) => {
      c.moveTo(50, 89);
      c.bezierCurveTo(8, 62, 10, 18, 50, 35);
      c.bezierCurveTo(90, 18, 92, 62, 50, 89);
      c.closePath();
    },
    C.red,
    (c) => {
      fillEll(c, 64, 72, 36, 28, C.redDark);
    },
    5
  );
  gloss(ctx, 34, 36, 7.5, 11, -0.55, 0.85);
  fillEll(ctx, 45, 26, 3.2, 3.2, "rgba(255, 253, 245, 0.9)");
  ctx.beginPath();
  ctx.arc(50, 54, 28, Math.PI * 0.12, Math.PI * 0.38);
  strokeColored(ctx, "rgba(153, 27, 27, 0.5)", 3);
}

// ---------------------------------------------------------------------------
// 阳光道场背景占位（宽 100，高 dh ≈ 56.25）
// ---------------------------------------------------------------------------

function drawCloud(ctx: Ctx, cx: number, cy: number, scale: number): void {
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.beginPath();
  ell(ctx, cx, cy, 7.2 * scale, 2.9 * scale);
  ell(ctx, cx + 5.2 * scale, cy - 1.5 * scale, 4.8 * scale, 3.4 * scale);
  ell(ctx, cx - 5.4 * scale, cy - 0.6 * scale, 4.4 * scale, 2.8 * scale);
  ctx.fill();
  fillEll(ctx, cx + 0.5 * scale, cy + 1.3 * scale, 7.6 * scale, 1.5 * scale, "rgba(186, 230, 253, 0.7)");
}

function drawTree(ctx: Ctx, x: number, baseY: number, h: number): void {
  // 树干
  fillRect(ctx, x - h * 0.09, baseY - h * 0.42, h * 0.18, h * 0.42, "#8B5A2B");
  // 分层圆形树冠
  fillEll(ctx, x, baseY - h * 0.66, h * 0.42, h * 0.36, C.greenDark);
  fillEll(ctx, x - h * 0.2, baseY - h * 0.52, h * 0.32, h * 0.28, C.emerald);
  fillEll(ctx, x + h * 0.22, baseY - h * 0.56, h * 0.3, h * 0.26, C.emerald);
  fillEll(ctx, x, baseY - h * 0.72, h * 0.36, h * 0.3, C.grassMid);
  fillEll(ctx, x - h * 0.1, baseY - h * 0.78, h * 0.18, h * 0.14, C.grassLight);
}

/** 球场看台边缘：红白条纹雨棚 + 座位色点 + 小彩旗（mirror=true 时贴右侧） */
function drawStadiumEdge(ctx: Ctx, horizon: number, mirror: boolean): void {
  ctx.save();
  if (mirror) {
    ctx.translate(100, 0);
    ctx.scale(-1, 1);
  }
  // 看台主体
  fillRect(ctx, 0, horizon - 9, 14, 9.5, "#E2E8F0");
  fillRect(ctx, 0, horizon - 4.5, 14, 1.2, C.steel);
  // 座位色点
  for (let i = 0; i < 6; i++) {
    fillRect(ctx, 1 + i * 2.2, horizon - 6.8, 1.2, 1.2, i % 2 === 0 ? C.red : C.blue);
  }
  // 红白条纹雨棚
  for (let i = 0; i < 7; i++) {
    fillRect(ctx, i * 2, horizon - 13, 2, 4.2, i % 2 === 0 ? C.red : "#FFFFFF");
  }
  ctx.strokeStyle = "#1F2937";
  ctx.lineWidth = 0.7;
  ctx.strokeRect(0.35, horizon - 13, 13.3, 4.2);
  ctx.strokeRect(0.35, horizon - 9, 13.3, 9.5);
  // 小彩旗
  ctx.beginPath();
  ctx.moveTo(13.5, horizon - 13);
  ctx.lineTo(13.5, horizon - 18);
  strokeColored(ctx, "#1F2937", 0.9);
  fillPoly(
    ctx,
    [
      [13.5, horizon - 18],
      [18.5, horizon - 16.4],
      [13.5, horizon - 14.8]
    ],
    C.red
  );
  ctx.restore();
}

/** 阳光宝可梦道场：三段蓝天 + 暖阳白云 + 球场看台 + 低对比浅沙对战带 */
function drawBgBattlefield(ctx: Ctx, dh: number): void {
  const horizon = dh * 0.58;

  // 三段平涂天空
  fillRect(ctx, 0, 0, 100, dh, C.skyTop);
  fillRect(ctx, 0, dh * 0.2, 100, dh * 0.22, C.skyMid);
  fillRect(ctx, 0, dh * 0.42, 100, horizon - dh * 0.42 + 0.4, C.skyLow);

  // 左上暖阳光晕
  fillEll(ctx, 15, 9.5, 9.5, 9.5, "rgba(254, 249, 195, 0.55)");
  fillEll(ctx, 15, 9.5, 6.6, 6.6, "rgba(254, 240, 138, 0.85)");
  fillEll(ctx, 15, 9.5, 4.6, 4.6, C.goldLight);

  // 云朵
  drawCloud(ctx, 36, 9, 1);
  drawCloud(ctx, 66, 6.2, 0.78);
  drawCloud(ctx, 84, 12.5, 0.62);

  // 远景缓丘
  ctx.beginPath();
  ctx.moveTo(0, horizon + 0.5);
  ctx.quadraticCurveTo(18, horizon - 7.5, 36, horizon - 2.5);
  ctx.quadraticCurveTo(56, horizon - 8.5, 78, horizon - 2);
  ctx.quadraticCurveTo(90, horizon - 5, 100, horizon - 2.5);
  ctx.lineTo(100, horizon + 2);
  ctx.lineTo(0, horizon + 2);
  ctx.closePath();
  ctx.fillStyle = "#A7F3D0";
  ctx.fill();

  // 中景林带
  ctx.beginPath();
  ctx.moveTo(16, horizon + 1.2);
  for (let i = 0; i < 9; i++) {
    const bx = 16 + i * 7.6;
    ctx.quadraticCurveTo(bx + 2, horizon - 5.5 - (i % 2) * 1.6, bx + 4, horizon - 2.4);
    ctx.quadraticCurveTo(bx + 6, horizon - 4.4, bx + 7.6, horizon + 1.2);
  }
  ctx.lineTo(16, horizon + 1.2);
  ctx.closePath();
  ctx.fillStyle = C.grassMid;
  ctx.fill();

  // 两侧小树
  drawTree(ctx, 27, horizon + 0.5, 13);
  drawTree(ctx, 74, horizon + 0.5, 12);

  // 左右球场看台（红白雨棚 + 彩旗）
  drawStadiumEdge(ctx, horizon, false);
  drawStadiumEdge(ctx, horizon, true);

  // 地面：软绿草底 + 浅沙对战场 + 中央更亮的行进带
  const fieldTop = horizon + 0.8;
  const fieldBottom = dh - 4.4;
  fillRect(ctx, 0, horizon, 100, dh - horizon, C.grassLight);
  fillRect(ctx, 0, fieldTop, 100, fieldBottom - fieldTop, C.sand);
  fillRect(ctx, 0, fieldTop + 1.8, 100, fieldBottom - fieldTop - 3.6, C.sandLight);
  fillRect(ctx, 0, fieldTop, 100, 0.7, C.grassMid);
  fillRect(ctx, 0, fieldBottom - 0.7, 100, 0.7, C.grassMid);

  // 场地低对比标记
  ctx.beginPath();
  ctx.ellipse(50, (fieldTop + fieldBottom) / 2, 15, 3.6, 0, 0, Math.PI * 2);
  strokeColored(ctx, C.sandLine, 1.1);
  for (const [cx, cy, rx, ry] of [
    [14, fieldTop + 4, 5, 1.1],
    [32, fieldBottom - 3, 6, 1.2],
    [68, fieldTop + 3.4, 5.4, 1.1],
    [86, fieldBottom - 4, 5, 1.2],
    [24, fieldTop + 8.5, 4, 1]
  ] as const) {
    fillEll(ctx, cx, cy, rx, ry, "rgba(230, 206, 156, 0.75)");
  }

  // 前景草带 + 草簇
  const fgTop = dh - 4.4;
  fillRect(ctx, 0, fgTop, 100, dh - fgTop, C.grassMid);
  fillRect(ctx, 0, fgTop, 100, 0.9, C.greenDark);
  ctx.strokeStyle = C.greenDark;
  ctx.lineWidth = 0.7;
  ctx.lineCap = "round";
  for (let i = 0; i < 20; i++) {
    const gx = 2.5 + i * 5;
    const bladeH = 1.3 + (i % 3) * 0.55;
    ctx.beginPath();
    ctx.moveTo(gx - 1, dh - 1.2);
    ctx.lineTo(gx, dh - 1.2 - bladeH);
    ctx.lineTo(gx + 1, dh - 1.2);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// 状态叠层（稀有度光环 / 护盾泡 / 进化星标 / 携带道具球）
// ---------------------------------------------------------------------------

function hexToRgba(color: string, alpha: number): string {
  const hex = color.trim();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!match) {
    return color;
  }
  let h = match[1];
  if (h.length === 3) {
    h = h
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 稀有度光环：角色背后柔和光晕 + 脚底稀有度指示环 */
function drawRarityAura(ctx: Ctx, entry: AssetEntry, dh: number, color: string): void {
  const isChar = entry.category === "units" || entry.category === "enemies";
  const cy = isChar ? 50 : dh / 2;
  ctx.save();
  const grad = ctx.createRadialGradient(50, cy, 6, 50, cy, 48);
  grad.addColorStop(0, hexToRgba(color, 0.42));
  grad.addColorStop(0.55, hexToRgba(color, 0.2));
  grad.addColorStop(1, hexToRgba(color, 0));
  ctx.beginPath();
  ctx.arc(50, cy, 48, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  if (isChar) {
    // 脚底稀有度光环（锚点位于地面 y=88 附近）
    ctx.beginPath();
    ctx.ellipse(50, 89, 29, 7, 0, 0, Math.PI * 2);
    strokeColored(ctx, hexToRgba(color, 0.32), 5.5);
    ctx.beginPath();
    ctx.ellipse(50, 89, 29, 7, 0, 0, Math.PI * 2);
    strokeColored(ctx, color, 2.4);
    ctx.beginPath();
    ctx.ellipse(50, 89, 21, 4.4, 0, 0, Math.PI * 2);
    strokeColored(ctx, hexToRgba(C.white, 0.75), 1.4);
  }
  ctx.restore();
}

/** 清水护盾泡：淡蓝护盾椭球 + 顶部高光弧 + 按比例填充的护盾量弧线 */
function drawShieldBubble(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ratio: number
): void {
  const r = clampUnit(ratio);
  ctx.save();
  // 护盾泡底色（剩余越多越亮）
  ctx.beginPath();
  ell(ctx, cx, cy, rx, ry);
  ctx.fillStyle = `rgba(125, 211, 252, ${(0.1 + 0.16 * r).toFixed(3)})`;
  ctx.fill();
  // 淡白外圈
  ctx.beginPath();
  ell(ctx, cx, cy, rx, ry);
  strokeColored(ctx, "rgba(224, 242, 254, 0.9)", 2.2);
  // 护盾剩余量弧线（从顶部顺时针）
  if (r > 0.001) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r);
    strokeColored(ctx, C.aqua, 4);
  }
  // 左上高光弧
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(1, rx - 5.5), Math.max(1, ry - 6), 0, Math.PI * 1.06, Math.PI * 1.42);
  strokeColored(ctx, "rgba(255, 255, 255, 0.8)", 2.6);
  ctx.restore();
}

/** 携带道具球：金色圆球 + 顶部翠绿小叶 + 高光 */
function drawHeldItemOrb(ctx: Ctx, cx: number, cy: number): void {
  ctx.save();
  fillEll(ctx, cx, cy, 11.5, 11.5, "rgba(250, 204, 21, 0.28)");
  // 叶片
  ctx.save();
  ctx.translate(cx + 2.2, cy - 7.2);
  ctx.rotate(-0.55);
  ctx.beginPath();
  ell(ctx, 0, 0, 4.8, 2.7);
  paint(ctx, C.emerald, 2);
  ctx.restore();
  // 圆球
  cel(
    ctx,
    (c) => ell(c, cx, cy + 1.5, 7.4, 7.4),
    C.gold,
    (c) => {
      fillEll(c, cx + 2.6, cy + 4.2, 7, 5.4, C.goldDark);
    },
    2.8
  );
  fillEll(ctx, cx - 2.4, cy - 0.8, 1.9, 1.5, "rgba(255, 253, 245, 0.9)", -0.5);
  ctx.restore();
}

/** 进化星标：金色四角星，数量 = 进化阶数 1..3，自右上角向左排列 */
function drawEvolutionStars(ctx: Ctx, stage: number, rightX: number, y: number): void {
  const count = Math.max(1, Math.min(3, Math.round(stage)));
  for (let i = 0; i < count; i++) {
    const cx = rightX - i * 10.5;
    cel(
      ctx,
      (c) => star(c, cx, y, 5.2, 2.2, 4, 0),
      C.yellow,
      (c) => fillEll(c, cx + 1.2, y + 1.4, 5.2, 4.2, C.amber),
      2.2
    );
    fillEll(ctx, cx - 1.2, y - 1.2, 1.1, 1.1, "rgba(255, 253, 245, 0.85)");
  }
}

/** 角色叠层总入口（在 100 宽设计坐标系中绘制，位于占位原画 / 正式图之上） */
function drawOverlaySet(
  ctx: Ctx,
  entry: AssetEntry,
  dh: number,
  options: DrawSpriteOptions
): void {
  const isChar = entry.category === "units" || entry.category === "enemies";
  const centerY = isChar ? 52 : dh / 2;

  if (options.shieldRatio !== undefined) {
    drawShieldBubble(ctx, 50, centerY, 42, 46, options.shieldRatio);
  }
  if (isChar && options.hasHeldItem) {
    // 我方放右脚边，敌方（朝左、尾在右）放左脚边
    const orbX = entry.category === "enemies" ? 12 : 88;
    drawHeldItemOrb(ctx, orbX, 82);
  }
  if (isChar && options.evolutionStage !== undefined) {
    drawEvolutionStars(ctx, options.evolutionStage, 95, 8.5);
  }
}

// ---------------------------------------------------------------------------
// 吊牌 / 阴影 / 角标 / 血条 / 兜底
// ---------------------------------------------------------------------------

/** 左上角小圆角吊牌（主题色圆点 + 简称标签） */
function drawNameChip(ctx: Ctx, text: string, dotColor: string): void {
  ctx.save();
  ctx.font = '900 9px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  const textWidth = ctx.measureText(text).width;
  const chipW = textWidth + 16;
  const chipH = 12.5;
  const x = 1.5;
  const y = 1.5;

  ctx.beginPath();
  rr(ctx, x, y, chipW, chipH, 6);
  ctx.fillStyle = "rgba(255, 253, 245, 0.95)";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineJoin = "round";
  ctx.stroke();

  // 主题色小圆点
  ctx.beginPath();
  ctx.arc(x + 5.6, y + chipH / 2, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = dotColor || C.red;
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.stroke();

  ctx.fillStyle = OUTLINE_COLOR;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 9.6, y + chipH / 2 + 0.5);
  ctx.restore();
}

/** 脚底动态椭圆阴影（锚点位于阴影中心） */
function drawGroundShadow(ctx: Ctx, width: number, height: number): void {
  ctx.save();
  ctx.globalAlpha *= 0.24;
  fillEll(ctx, 0, 0, width * 0.35, Math.max(2.5, height * 0.07), OUTLINE_COLOR);
  ctx.restore();
}

/** 等级角标：亮金圆章 + 深炭黑粗描边数字 */
function drawLevelBadge(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  level: number
): void {
  ctx.save();
  ctx.beginPath();
  ell(ctx, cx, cy, radius, radius);
  paint(ctx, C.yellow, Math.max(2, radius * 0.24));
  // 内圈暖高光
  ctx.beginPath();
  ctx.arc(cx, cy - radius * 0.16, radius * 0.56, Math.PI * 1.1, Math.PI * 1.9);
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.2, radius * 0.16);
  ctx.strokeStyle = "rgba(255, 253, 245, 0.85)";
  ctx.stroke();

  const text = level > 99 ? "99+" : String(Math.max(1, Math.round(level)));
  ctx.font = `900 ${Math.round(radius * 1.2)}px "Segoe UI", "Microsoft YaHei", sans-serif`;
  ctx.fillStyle = OUTLINE_COLOR;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + radius * 0.08);
  ctx.restore();
}

/**
 * 卡通风粗描边血条（供战斗渲染复用）。
 * 已内置 ctx.save() / ctx.restore()，不污染调用方画布状态。
 */
export function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  isEnemy = false
): void {
  if (!(w > 0) || !(h > 0)) {
    return;
  }
  const clamped = clampUnit(ratio);
  ctx.save();
  try {
    const radius = h / 2;
    // 底槽
    ctx.beginPath();
    roundRectOnly(ctx, x, y, w, h, radius);
    ctx.fillStyle = "#3F3F46";
    ctx.fill();

    const inset = Math.max(1, h * 0.2);
    const innerH = Math.max(0.5, h - inset * 2);
    const innerW = (w - inset * 2) * clamped;
    if (innerW > 0.5) {
      ctx.beginPath();
      roundRectOnly(ctx, x + inset, y + inset, innerW, innerH, innerH / 2);
      ctx.fillStyle = isEnemy ? "#EF4444" : "#22C55E";
      ctx.fill();

      // 顶部高光条
      ctx.beginPath();
      roundRectOnly(
        ctx,
        x + inset,
        y + inset,
        innerW,
        Math.max(0.5, innerH * 0.42),
        innerH * 0.21
      );
      ctx.fillStyle = "rgba(255, 253, 245, 0.5)";
      ctx.fill();
    }

    // 深炭黑外描边
    ctx.beginPath();
    roundRectOnly(ctx, x, y, w, h, radius);
    ctx.lineWidth = Math.max(1.5, h * 0.24);
    ctx.strokeStyle = OUTLINE_COLOR;
    ctx.lineJoin = "round";
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

/** 血条专用的圆角矩形 beginPath 封装 */
function roundRectOnly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  rr(ctx, x, y, w, h, r);
}

/** 未知 key 的醒目兜底圆牌（带 ?），绝不抛异常 */
function drawUnknownBadge(ctx: Ctx, x: number, y: number): void {
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.beginPath();
    ell(ctx, 0, 0, 21, 21);
    paint(ctx, C.crimson, 4.4);
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    strokeColored(ctx, HIGHLIGHT_COLOR, 2.4);
    ctx.font = '900 24px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = HIGHLIGHT_COLOR;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, 1.5);
  } finally {
    ctx.restore();
  }
}

function defaultSpriteWidth(entry: AssetEntry, logicalWidth?: number): number {
  switch (entry.category) {
    case "units":
      return 72;
    case "enemies":
      return entry.key === "enemy_boss_mewtwo" ? 116 : 72;
    case "symbols":
      return 84;
    case "backgrounds":
      return logicalWidth && logicalWidth > 0 ? logicalWidth : entry.width;
    case "ui":
      return entry.width;
    default:
      return 72;
  }
}

/**
 * 已知类别但未单独绘制分支的 key 的通用徽章兜底（正常不会触发，
 * 仅在未来新增资产时保证不白屏）。
 */
function drawCategoryFallback(ctx: Ctx, entry: AssetEntry, dh: number): void {
  const cy = dh / 2;
  cel(
    ctx,
    (c) => ell(c, 50, cy, 34, Math.min(34, dh * 0.42)),
    entry.colorHex || C.purple,
    undefined,
    4.4
  );
  ctx.beginPath();
  ctx.arc(50, cy, 26, 0, Math.PI * 2);
  strokeColored(ctx, HIGHLIGHT_COLOR, 2.4);
  const glyph = entry.label.trim().charAt(0) || "?";
  ctx.font = '900 34px "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillStyle = HIGHLIGHT_COLOR;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, 50, cy + 2);
}

// ---------------------------------------------------------------------------
// 分支分发（全部 29 个 key）
// ---------------------------------------------------------------------------

function renderPlaceholderArt(ctx: Ctx, entry: AssetEntry, dh: number): void {
  switch (entry.key) {
    // 我方：火
    case "poke_charmander":
      drawPokeCharmander(ctx);
      return;
    case "poke_charmeleon":
      drawPokeCharmeleon(ctx);
      return;
    case "poke_charizard":
      drawPokeCharizard(ctx);
      return;
    // 我方：水
    case "poke_squirtle":
      drawPokeSquirtle(ctx);
      return;
    case "poke_wartortle":
      drawPokeWartortle(ctx);
      return;
    case "poke_blastoise":
      drawPokeBlastoise(ctx);
      return;
    // 我方：草
    case "poke_bulbasaur":
      drawPokeBulbasaur(ctx);
      return;
    case "poke_ivysaur":
      drawPokeIvysaur(ctx);
      return;
    case "poke_venusaur":
      drawPokeVenusaur(ctx);
      return;
    // 我方：电
    case "poke_pichu":
      drawPokePichu(ctx);
      return;
    case "poke_pikachu":
      drawPokePikachu(ctx);
      return;
    case "poke_raichu":
      drawPokeRaichu(ctx);
      return;
    // 我方：超能
    case "poke_abra":
      drawPokeAbra(ctx);
      return;
    case "poke_kadabra":
      drawPokeKadabra(ctx);
      return;
    case "poke_alakazam":
      drawPokeAlakazam(ctx);
      return;
    // 敌方
    case "enemy_rattata":
      drawEnemyRattata(ctx);
      return;
    case "enemy_onix":
      drawEnemyOnix(ctx);
      return;
    case "enemy_arbok":
      drawEnemyArbok(ctx);
      return;
    case "enemy_boss_mewtwo":
      drawEnemyBossMewtwo(ctx);
      return;
    // 老虎机符号
    case "sym_fire":
      drawSymFire(ctx);
      return;
    case "sym_water":
      drawSymWater(ctx);
      return;
    case "sym_grass":
      drawSymGrass(ctx);
      return;
    case "sym_electric":
      drawSymElectric(ctx);
      return;
    case "sym_psychic":
      drawSymPsychic(ctx);
      return;
    case "sym_joker":
      drawSymJoker(ctx);
      return;
    // UI
    case "ui_slot_frame":
      drawUiSlotFrame(ctx);
      return;
    case "ui_coin":
      drawUiCoin(ctx);
      return;
    case "ui_heart":
      drawUiHeart(ctx);
      return;
    // 背景
    case "bg_battlefield":
      drawBgBattlefield(ctx, dh);
      return;
    default:
      drawCategoryFallback(ctx, entry, dh);
      return;
  }
}

/**
 * 程序化占位绘制（自包含：内部完成锚点对齐、翻转、透明度、脚底阴影、受击闪白
 * 以及稀有度光环 / 护盾泡 / 进化星标 / 携带道具球叠层；
 * 不绘制血条 / 等级角标，这两项由 `drawSprite` 统一叠加）。
 */
export function drawPlaceholderSprite(
  ctx: CanvasRenderingContext2D,
  entry: AssetEntry,
  x: number,
  y: number,
  options: DrawSpriteOptions = {}
): void {
  ctx.save();
  try {
    const width = options.width ?? defaultSpriteWidth(entry);
    const height = options.height ?? width * (entry.height / Math.max(1, entry.width));
    const showShadow =
      options.shadow ?? (entry.category === "units" || entry.category === "enemies");

    ctx.translate(x, y);
    if (options.flipX) {
      ctx.scale(-1, 1);
    }
    ctx.globalAlpha *= clampUnit(options.alpha ?? 1);
    if (showShadow) {
      drawGroundShadow(ctx, width, height);
    }

    // 对齐锚点并进入 100 宽归一化设计坐标系（高 = dh）
    ctx.translate(-width * entry.anchorX, -height * entry.anchorY);
    ctx.scale(width / DESIGN_WIDTH, width / DESIGN_WIDTH);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const designHeight = DESIGN_WIDTH * (height / Math.max(1, width));

    // 稀有度光环位于原画后层
    if (options.rarityColor) {
      drawRarityAura(ctx, entry, designHeight, options.rarityColor);
    }

    renderPlaceholderArt(ctx, entry, designHeight);

    if (options.hitFlash) {
      ctx.fillStyle = "rgba(255, 253, 245, 0.55)";
      ctx.fillRect(18, designHeight * 0.2, 64, designHeight * 0.55);
    }

    // 状态叠层（奇数翻转时做镜像补偿，保证叠层保持世界正向）
    ctx.save();
    if (options.flipX) {
      ctx.translate(DESIGN_WIDTH, 0);
      ctx.scale(-1, 1);
    }
    drawOverlaySet(ctx, entry, designHeight, options);
    ctx.restore();

    // 单位 / 敌人左上角简称吊牌（镜像翻转时做反向补偿，保证文字不镜像）
    const label =
      PLACEHOLDER_LABELS[entry.key] ??
      (entry.category === "units" || entry.category === "enemies" ? entry.label : undefined);
    if (label) {
      if (options.flipX) {
        ctx.save();
        ctx.translate(DESIGN_WIDTH, 0);
        ctx.scale(-1, 1);
        drawNameChip(ctx, label, entry.colorHex);
        ctx.restore();
      } else {
        drawNameChip(ctx, label, entry.colorHex);
      }
    }
  } finally {
    ctx.restore();
  }
}

/** 真实 PNG 绘制：锚点对齐 + 脚下阴影 + 受击闪白 + 可选状态叠层 */
function drawImageSprite(
  ctx: Ctx,
  image: HTMLImageElement,
  entry: AssetEntry,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: {
    flipX?: boolean;
    hitFlash?: boolean;
    shadow: boolean;
    rarityColor?: string;
    shieldRatio?: number;
    evolutionStage?: EvolutionStage;
    hasHeldItem?: boolean;
  }
): void {
  const designHeight = DESIGN_WIDTH * (height / Math.max(1, width));
  ctx.save();
  try {
    ctx.translate(x, y);
    if (opts.flipX) {
      ctx.scale(-1, 1);
    }
    if (opts.shadow) {
      drawGroundShadow(ctx, width, height);
    }

    // 1) 稀有度光环（原画后层，设计坐标系）
    if (opts.rarityColor) {
      ctx.save();
      ctx.translate(-width * entry.anchorX, -height * entry.anchorY);
      ctx.scale(width / DESIGN_WIDTH, width / DESIGN_WIDTH);
      drawRarityAura(ctx, entry, designHeight, opts.rarityColor);
      ctx.restore();
    }

    // 2) 正式 PNG（像素风最近邻锐利采样）
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, -width * entry.anchorX, -height * entry.anchorY, width, height);
    if (opts.hitFlash) {
      ctx.fillStyle = "rgba(255, 253, 245, 0.55)";
      ctx.fillRect(
        Math.round(-width * entry.anchorX + width * 0.18),
        Math.round(-height * entry.anchorY + height * 0.2),
        Math.round(width * 0.64),
        Math.round(height * 0.55),
      );
    }

    // 3) 状态叠层（保持世界正向）
    ctx.save();
    ctx.translate(-width * entry.anchorX, -height * entry.anchorY);
    ctx.scale(width / DESIGN_WIDTH, width / DESIGN_WIDTH);
    if (opts.flipX) {
      ctx.translate(DESIGN_WIDTH, 0);
      ctx.scale(-1, 1);
    }
    drawOverlaySet(ctx, entry, designHeight, {
      rarityColor: opts.rarityColor,
      shieldRatio: opts.shieldRatio,
      evolutionStage: opts.evolutionStage,
      hasHeldItem: opts.hasHeldItem
    });
    ctx.restore();
  } finally {
    ctx.restore();
  }
}

/**
 * 统一精灵绘制入口：优先真实 PNG，缺失 / 未就绪 / 加载失败时无缝降级到宝可梦赛璐璐占位图。
 * 任意情况下都不抛异常；内部保证 ctx.save() / ctx.restore() 成对。
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  store: LoadedAssetStore,
  key: string,
  x: number,
  y: number,
  options: DrawSpriteOptions = {}
): void {
  ctx.save();
  try {
    ctx.globalAlpha *= clampUnit(options.alpha ?? 1);

    const entry = store.getEntry(key);
    if (!entry) {
      // 未知 key：醒目兜底圆牌，不抛异常
      drawUnknownBadge(ctx, x, y);
      return;
    }

    const width =
      options.width ??
      defaultSpriteWidth(entry, store.manifest.logicalResolution?.width);
    const height = options.height ?? width * (entry.height / Math.max(1, entry.width));
    const showShadow =
      options.shadow ?? (entry.category === "units" || entry.category === "enemies");

    const image = store.getImage(key);
    if (image) {
      drawImageSprite(ctx, image, entry, x, y, width, height, {
        flipX: options.flipX,
        hitFlash: options.hitFlash,
        shadow: showShadow,
        rarityColor: options.rarityColor,
        shieldRatio: options.shieldRatio,
        evolutionStage: options.evolutionStage,
        hasHeldItem: options.hasHeldItem
      });
    } else {
      // 占位图：alpha 已在外层乘入，这里不再重复传 options.alpha
      drawPlaceholderSprite(ctx, entry, x, y, {
        width,
        height,
        flipX: options.flipX,
        hitFlash: options.hitFlash,
        shadow: showShadow,
        rarityColor: options.rarityColor,
        shieldRatio: options.shieldRatio,
        evolutionStage: options.evolutionStage,
        hasHeldItem: options.hasHeldItem
      });
    }

    if (options.hpRatio !== undefined) {
      const barW = width * 0.72;
      const barH = Math.max(6, width * 0.09);
      const barX = x - barW / 2;
      const barY = y + Math.max(3, height * 0.02);
      drawHealthBar(ctx, barX, barY, barW, barH, options.hpRatio, entry.category === "enemies");
    }

    if (options.level !== undefined) {
      const badgeRadius = Math.max(10, width * 0.16);
      const badgeX = x + width * entry.anchorX - badgeRadius * 0.72;
      const badgeY = y - height * entry.anchorY + badgeRadius * 0.72;
      drawLevelBadge(ctx, badgeX, badgeY, badgeRadius, options.level);
    }
  } finally {
    ctx.restore();
  }
}
