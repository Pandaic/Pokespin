/**
 * SpinLegion 电 / 超能 10 物种 + 敌方 4 物种 + P12 新增 2 物种技能动画特效包
 * （P11b 像素风升级版，原 C10b）。
 *
 * 严格遵循 [skillVfxTypes.ts](file:///c:/AI%20work/AI%20code_slot%20bound%20transplant/src/render/skillVfxTypes.ts) 契约：
 * - 仅导出 `ELECTRIC_PSYCHIC_ENEMY_SKILLS`（由 `P11c` / `main.ts` 统一 `registerSkillVfxPack` 接入）；
 * - 零 DOM 状态、零业务数值，仅依赖本文件内的纯绘制工具；
 * - **性能铁律**：不使用 `ctx.shadowBlur` / `ctx.filter`，不使用 `Math.random()`，
 *   全部抖动来自 `anim.seed` 哈希与 `timeSec` 三角函数；
 * - **像素风铁律**：全部图形由 2px / 4px 网格对齐的 `fillRect` 像素块、像素十字闪星、
 *   阶梯像素点阵环 / 方环、硬炭黑 `#18181B` 像素轮廓拼成；不使用 `arc` / `ellipse` 平滑曲线，
 *   也不使用 `fillText` / `strokeText`（Zzz 等文字改用位图精灵）；
 * - 每个绘制函数入口 `ctx.save()`、出口 `ctx.restore()` 严格成对闭合。
 *
 * 坐标约定：`fromX/fromY`、`toX/toY` 为单位脚底坐标，绘制时统一上移约 `16px` 取躯干中心。
 */

import type {
  ActiveSkillAnim,
  SkillProjectileRenderSpec,
  SpeciesSkillVfxSpec,
} from "./skillVfxTypes";

/* ------------------------------------------------------------------ */
/* 常量                                                                */
/* ------------------------------------------------------------------ */

const OUTLINE = "#18181B";
const WHITE = "#FFFDF5";
const TAU = Math.PI * 2;
const CELL = 4;
const CELL2 = 2;
/** 躯干中心相对脚底的上移量 */
const BODY_LIFT = 16;

const ELEC_YELLOW = "#FACC15";
const ELEC_GOLD = "#F59E0B";
const ELEC_PALE = "#FEF08A";
const ELEC_CYAN = "#38BDF8";
const PSY_PINK = "#F472B6";
const PSY_PURPLE = "#A855F7";
const PSY_MAGENTA = "#E879F9";
const PSY_BLUE = "#60A5FA";
const PSY_PALE = "#DDD6FE";
const VENOM_DEEP = "#6B21A8";
const VENOM_GLOW = "#C084FC";
const ROCK_GRAY = "#78716C";
const ROCK_LIGHT = "#A8A29E";
const DUST_TAN = "#D6B88A";
const VOID_DARK = "#1E1B4B";
const VOID_MAGENTA = "#C026D3";

/* ------------------------------------------------------------------ */
/* 通用工具（确定性、无随机）                                          */
/* ------------------------------------------------------------------ */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

/** 确定性伪随机（0..1），基于 `seed` 与序号，替代 `Math.random()`。 */
function hash01(seed: number, index: number): number {
  const s = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function animProgress(anim: ActiveSkillAnim): number {
  return clamp01(anim.age / Math.max(0.01, anim.duration));
}

/** 量化到 4px 像素网格。 */
function q(v: number): number {
  return Math.round(v / CELL) * CELL;
}

/** 量化到 2px 像素网格。 */
function q2(v: number): number {
  return Math.round(v / CELL2) * CELL2;
}

/* ------------------------------------------------------------------ */
/* 像素绘制原语                                                        */
/* ------------------------------------------------------------------ */

/** 居中像素方块：硬炭黑描边 + 平涂色芯 + 可选高光芯。 */
function block(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  core?: string,
): void {
  const s = Math.max(CELL, q(size));
  const x = q(cx - s / 2);
  const y = q(cy - s / 2);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - CELL, y - CELL, s + CELL * 2, s + CELL * 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, s, s);
  if (core) {
    const c = Math.max(CELL, q(s / 2));
    ctx.fillStyle = core;
    ctx.fillRect(q(x + s / 2 - c / 2), q(y + s / 2 - c / 2), c, c);
  }
}

/** 像素十字闪星。 */
function crossStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  arm: number,
  thick: number,
  color: string,
  core: string,
): void {
  const a = Math.max(CELL, q(arm));
  const t = Math.max(CELL, q(thick));
  const x = q(cx);
  const y = q(cy);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - a - CELL, y - t / 2 - CELL, a * 2 + CELL * 2, t + CELL * 2);
  ctx.fillRect(x - t / 2 - CELL, y - a - CELL, t + CELL * 2, a * 2 + CELL * 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - a, y - t / 2, a * 2, t);
  ctx.fillRect(x - t / 2, y - a, t, a * 2);
  ctx.fillStyle = core;
  ctx.fillRect(x - t / 2, y - t / 2, t, t);
}

/** 像素方环（四条硬边矩形围成的空心方框）。 */
function squareFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  half: number,
  thick: number,
  color: string,
): void {
  const h = Math.max(CELL, q(half));
  const t = Math.max(CELL, q(thick));
  const x = q(cx - h);
  const y = q(cy - h);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - CELL, y - CELL, h * 2 + CELL * 2, t + CELL * 2);
  ctx.fillRect(x - CELL, y + h - t - CELL, h * 2 + CELL * 2, t + CELL * 2);
  ctx.fillRect(x - CELL, y - CELL, t + CELL * 2, h * 2 + CELL * 2);
  ctx.fillRect(x + h - t - CELL, y - CELL, t + CELL * 2, h * 2 + CELL * 2);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, h * 2, t);
  ctx.fillRect(x, y + h - t, h * 2, t);
  ctx.fillRect(x, y, t, h * 2);
  ctx.fillRect(x + h - t, y, t, h * 2);
}

/** 阶梯像素点阵环。 */
function dotRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  count: number,
  size: number,
  color: string,
  rotation: number,
): void {
  const rr = Math.max(CELL, q(r));
  const s = Math.max(CELL, q(size));
  for (let i = 0; i < count; i += 1) {
    const a = rotation + (i / count) * TAU;
    block(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s, color);
  }
}

/** 阶梯点阵椭圆环（地面透视，ry 压扁）。 */
function dotEllipseRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  size: number,
  color: string,
  rotation: number,
): void {
  const RX = Math.max(CELL, q(rx));
  const RY = Math.max(CELL, q(ry));
  const s = Math.max(CELL, q(size));
  for (let i = 0; i < count; i += 1) {
    const a = rotation + (i / count) * TAU;
    block(ctx, cx + Math.cos(a) * RX, cy + Math.sin(a) * RY, s, color);
  }
}

/** 阶梯像素实心盘（逐行扫描硬边圆盘，rx/ry 可不等形成透视压扁）。 */
function pixelDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  core?: string,
): void {
  const RX = Math.max(CELL, q(rx));
  const RY = Math.max(CELL, q(ry));
  const rows = Math.max(1, Math.round(RY / CELL));
  for (let pass = 0; pass < 2; pass += 1) {
    const grow = pass === 0 ? CELL : 0;
    const color = pass === 0 ? OUTLINE : fill;
    for (let i = -rows; i <= rows; i += 1) {
      const k = i / (rows + 0.5);
      const half = (RX + grow) * Math.sqrt(Math.max(0, 1 - k * k));
      const w = q(half * 2);
      if (w <= 0) continue;
      ctx.fillStyle = color;
      ctx.fillRect(q(cx - w / 2), q(cy + i * CELL - CELL / 2 - grow / 2), w, CELL + grow);
    }
  }
  if (core) {
    const c = Math.max(CELL, q(Math.min(RX, RY)));
    ctx.fillStyle = core;
    ctx.fillRect(q(cx - c / 2), q(cy - c / 2), c, c);
  }
}

/** 阶梯像素折线（两遍绘制保证黑边在外）。 */
function steppedLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  size: number,
  color: string,
  core?: string,
): void {
  const s = Math.max(CELL, q(size));
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.round(len / (s * 0.8)));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const p = i / steps;
      const x = lerp(x0, x1, p);
      const y = lerp(y0, y1, p);
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, color, core);
      }
    }
  }
}

/** 阶梯像素弧（沿圆弧撒方块，中段粗两端细）。 */
function pixelArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  size: number,
  color: string,
  core?: string,
): void {
  const rr = Math.max(CELL, q(r));
  const span = Math.abs(a1 - a0);
  const steps = Math.max(3, Math.round((span * rr) / CELL));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const p = i / steps;
      const a = lerp(a0, a1, p);
      const taper = Math.sin(p * Math.PI) * 0.6 + 0.4;
      const s = Math.max(CELL, q(size * taper));
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, color, core);
      }
    }
  }
}

/** 位图精灵（`#` = 像素点），用于拳头 / 勺子 / Zzz / 岩石等固定造型。 */
function pixelBitmap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rows: readonly string[],
  cell: number,
  fill: string,
  core?: string,
): void {
  const h = rows.length;
  const w = rows[0].length;
  const c = Math.max(CELL, q(cell));
  const ox = q(cx - (w * c) / 2);
  const oy = q(cy - (h * c) / 2);
  ctx.fillStyle = OUTLINE;
  for (let r = 0; r < h; r += 1) {
    for (let col = 0; col < w; col += 1) {
      if (rows[r][col] !== "#") continue;
      ctx.fillRect(ox + col * c - CELL, oy + r * c - CELL, c + CELL * 2, c + CELL * 2);
    }
  }
  for (let r = 0; r < h; r += 1) {
    for (let col = 0; col < w; col += 1) {
      if (rows[r][col] !== "#") continue;
      ctx.fillStyle = fill;
      ctx.fillRect(ox + col * c, oy + r * c, c, c);
    }
  }
  if (core) {
    for (let r = 0; r < h; r += 1) {
      for (let col = 0; col < w; col += 1) {
        if (rows[r][col] !== "#") continue;
        ctx.fillStyle = core;
        ctx.fillRect(ox + col * c + q2(c * 0.25), oy + r * c + q2(c * 0.25), q2(c * 0.5), q2(c * 0.5));
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 像素造型                                                            */
/* ------------------------------------------------------------------ */

/** 锯齿闪电折线点（确定性）。 */
function boltPoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  segs: number,
  amp: number,
  seed: number,
  wobble: number,
): number[] {
  const out: number[] = [];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 0; i <= segs; i += 1) {
    const p = i / segs;
    const edge = i === 0 || i === segs ? 0 : 1;
    const sign = i % 2 === 0 ? 1 : -1;
    const jitter = (hash01(seed, i) * 0.7 + 0.3) * sign * amp * edge;
    const wob = Math.sin(wobble + i * 1.7) * amp * 0.25 * edge;
    const off = jitter + wob;
    out.push(x0 + dx * p + nx * off, y0 + dy * p + ny * off);
  }
  return out;
}

/** 阶梯像素闪电（三层：黑边 / 色芯 / 白色高光芯）。 */
function pixelBolt(
  ctx: CanvasRenderingContext2D,
  pts: readonly number[],
  size: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.02 || pts.length < 4) return;
  const s = Math.max(CELL, q(size));
  const core = Math.max(CELL2, q2(s * 0.34));
  const passes = alpha >= 0.5 ? 3 : 2;
  for (let pass = 0; pass < passes; pass += 1) {
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = q(pts[i]);
      const y = q(pts[i + 1]);
      if (pass === 0) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x - s / 2 - CELL, y - s / 2 - CELL, s + CELL * 2, s + CELL * 2);
      } else if (pass === 1) {
        ctx.fillStyle = color;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      } else {
        ctx.fillStyle = WHITE;
        ctx.fillRect(q2(x - core / 2), q2(y - core / 2), core, core);
      }
    }
  }
}

/** 放射状短电弧爆散（像素版）。 */
function pixelSparkBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count: number,
  r0: number,
  r1: number,
  size: number,
  color: string,
  seed: number,
  wobble: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * TAU + hash01(seed, i) * 0.7;
    const pts = boltPoints(
      x + Math.cos(a) * r0,
      y + Math.sin(a) * r0,
      x + Math.cos(a) * r1,
      y + Math.sin(a) * r1,
      3,
      4,
      seed + i * 3,
      wobble,
    );
    pixelBolt(ctx, pts, size, color, 1);
  }
}

/** 像素螺旋（阶梯点阵，沿螺旋线撒方块）。 */
function pixelSpiral(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  turns: number,
  rotation: number,
  size: number,
  color: string,
): void {
  const steps = Math.max(10, Math.round(turns * 16));
  const s = Math.max(CELL, q(size));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const p = i / steps;
      const a = rotation + p * turns * TAU;
      const r = lerp(r0, r1, p);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, color);
      }
    }
  }
}

/** 像素十字星阵（多角星用阶梯方块拼成的放射十字 + 对角点）。 */
function pixelStarArray(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  core: string,
): void {
  const rr = Math.max(CELL, q(r));
  crossStar(ctx, cx, cy, rr, CELL, color, core);
  const d = q(rr * 0.62);
  block(ctx, cx + d, cy + d, CELL, color);
  block(ctx, cx + d, cy - d, CELL, color);
  block(ctx, cx - d, cy + d, CELL, color);
  block(ctx, cx - d, cy - d, CELL, color);
}

/* ------------------------------------------------------------------ */
/* 位图精灵定义                                                        */
/* ------------------------------------------------------------------ */

const FIST_BITMAP: readonly string[] = [
  "..####..",
  ".######.",
  "########",
  "########",
  "########",
  ".######.",
];

const SPOON_BITMAP: readonly string[] = [
  "##..",
  "##..",
  "##..",
  "####",
  "####",
  ".##.",
];

const Z_BITMAP: readonly string[] = [
  "####",
  "..#.",
  ".#..",
  "#...",
  "####",
];

const ROCK_BITMAP: readonly string[] = [
  "..##..",
  ".####.",
  "######",
  "######",
  "######",
];

const CLOUD_BITMAP: readonly string[] = [
  "..####....",
  ".######.##",
  "##########",
  "##########",
];

const TOOTH_BITMAP: readonly string[] = [
  "###",
  ".#.",
];

/* ------------------------------------------------------------------ */
/* 电系 5 物种                                                         */
/* ------------------------------------------------------------------ */

/** 小磁怪 / 三合一磁怪 —— 电磁波：明黄 / 青蓝像素方环从磁体扩散向目标。 */
function magnemiteCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fromY = anim.fromY - BODY_LIFT;
  const toY = anim.toY - BODY_LIFT;
  const dx = anim.toX - anim.fromX;
  const dy = toY - fromY;
  const waveCount = anim.evolutionStage >= 2 ? 5 : 4;

  ctx.save();

  // 磁体充能：双色方环向磁体收束
  if (t < 0.5) {
    block(ctx, anim.fromX, fromY, q(8 - t * 4), ELEC_YELLOW, WHITE);
    for (let i = 0; i < 2; i += 1) {
      const local = clamp01(t / 0.4 - i * 0.14);
      if (local <= 0 || local >= 1) continue;
      squareFrame(ctx, anim.fromX, fromY, q(30 - local * 18), CELL, i === 0 ? ELEC_YELLOW : ELEC_CYAN);
    }
  }

  // 电磁波纹方环沿连线扩散
  for (let i = 0; i < waveCount; i += 1) {
    const p = clamp01(t * 1.3 - i * 0.12);
    if (p <= 0 || p >= 1) continue;
    const x = anim.fromX + dx * p;
    const y = fromY + dy * p;
    const r = 9 + p * 15;
    squareFrame(ctx, x, y, q(r), CELL, ELEC_YELLOW);
    squareFrame(ctx, x, y, q(r * 0.58), CELL2, ELEC_CYAN);
  }

  // 命中：青蓝方环 + 短电弧
  if (t > 0.58) {
    const local = (t - 0.58) / 0.42;
    squareFrame(ctx, anim.toX, toY, q(10 + local * 26), CELL, ELEC_CYAN);
    pixelSparkBurst(ctx, anim.toX, toY, 4, 9 + local * 10, 22 + local * 12, CELL, ELEC_YELLOW, anim.seed, t * 30);
  }

  ctx.restore();
}

function magnemiteProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
  ctx.save();

  // 尾迹：两道渐弱像素方环
  for (let i = 1; i <= 2; i += 1) {
    const back = i * 13;
    const x = proj.x - Math.cos(angle) * back;
    const y = proj.y - Math.sin(angle) * back;
    squareFrame(ctx, x, y, q(11 - i * 2.5), CELL2, i % 2 === 0 ? ELEC_CYAN : ELEC_YELLOW);
  }

  squareFrame(ctx, proj.x, proj.y, q(10), CELL, ELEC_YELLOW);
  squareFrame(ctx, proj.x, proj.y, q(5.5), CELL2, ELEC_CYAN);
  block(ctx, proj.x, proj.y, CELL, WHITE);

  // 环绕短电弧
  for (let i = 0; i < 2; i += 1) {
    const a = timeSec * 9 + i * Math.PI;
    const pts = boltPoints(
      proj.x + Math.cos(a) * 9,
      proj.y + Math.sin(a) * 9,
      proj.x + Math.cos(a + 0.9) * 15,
      proj.y + Math.sin(a + 0.9) * 15,
      2,
      2.5,
      i + 1,
      timeSec * 24,
    );
    pixelBolt(ctx, pts, CELL, ELEC_YELLOW, 1);
  }

  ctx.restore();
}

/** 霹雳电球 / 顽皮雷弹 —— 电光一闪：近战像素雷球滚动撞击 + 迸发 4 道短电弧。 */
function voltorbCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const stage = anim.evolutionStage;
  const travel = clamp01(t / 0.6);
  const p = easeOutCubic(travel);
  const lift = Math.sin(p * Math.PI) * 20;
  const bx = lerp(anim.fromX, anim.toX, p);
  const by = lerp(anim.fromY - 14, anim.toY - BODY_LIFT, p) - lift;
  const r = stage >= 2 ? 15 : 12;
  const topColor = stage >= 2 ? "#3B82F6" : "#EF4444";
  const ang = Math.atan2(anim.toY - anim.fromY, anim.toX - anim.fromX);

  ctx.save();

  // 速度线（阶梯像素短条）
  if (travel < 1) {
    for (let i = 0; i < 3; i += 1) {
      const off = (i - 1) * 7;
      const nx = -Math.sin(ang) * off;
      const ny = Math.cos(ang) * off;
      const len = 16 + i * 5;
      steppedLine(
        ctx,
        bx - Math.cos(ang) * (r + 3) + nx,
        by - Math.sin(ang) * (r + 3) + ny,
        bx - Math.cos(ang) * (r + 3 + len) + nx,
        by - Math.sin(ang) * (r + 3 + len) + ny,
        CELL,
        ELEC_PALE,
      );
    }
  }

  // 像素雷球：上半彩色 / 下半白 + 中缝黑线
  const rr = q(r);
  const roll = Math.floor(p * 8) % 2 === 0;
  pixelDisc(ctx, bx, by, rr, rr, WHITE);
  ctx.fillStyle = topColor;
  ctx.fillRect(q(bx - rr / 2), q(by - rr / 2), rr, q(rr / 2));
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(q(bx - rr / 2), q(by - CELL2), rr, CELL2);
  if (roll) {
    block(ctx, bx - rr * 0.3, by - rr * 0.35, CELL, WHITE);
  } else {
    block(ctx, bx + rr * 0.3, by - rr * 0.35, CELL, WHITE);
  }

  // 撞击：像素十字星 + 4 道短电弧 + 方环
  if (t > 0.55) {
    const local = (t - 0.55) / 0.45;
    const cx = anim.toX;
    const cy = anim.toY - BODY_LIFT;
    crossStar(ctx, cx, cy, q(14 + local * 18), CELL, ELEC_PALE, WHITE);
    if (local < 0.8) {
      squareFrame(ctx, cx, cy, q(14 + local * 22), CELL, ELEC_YELLOW);
    }
    pixelSparkBurst(ctx, cx, cy, 4, 12 + local * 10, 26 + local * 12, CELL, ELEC_YELLOW, anim.seed, t * 28);
  }

  ctx.restore();
}

/** 皮丘 / 皮卡丘 / 雷丘 —— 电击 → 十万伏特（阶梯像素落雷柱）→ 伏特攻击（双叉暴雷）。 */
function pichuCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const stage = anim.evolutionStage;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;

  ctx.save();

  // 起手：脸颊像素电火花
  const charge = clamp01(t / 0.3);
  if (charge < 1) {
    const r = 5 + charge * 6;
    crossStar(ctx, anim.fromX - 10, anim.fromY - BODY_LIFT, q(r), CELL2, ELEC_YELLOW, WHITE);
    crossStar(ctx, anim.fromX + 10, anim.fromY - BODY_LIFT, q(r), CELL2, ELEC_YELLOW, WHITE);
  }

  if (stage <= 1) {
    // 1 阶皮丘：细短像素电火花
    const fade = t < 0.2 ? t / 0.2 : t > 0.75 ? (1 - t) / 0.25 : 1;
    if (fade > 0.05) {
      for (let i = 0; i < 3; i += 1) {
        const off = (i - 1) * 9;
        const pts = boltPoints(
          anim.fromX,
          anim.fromY - BODY_LIFT + off * 0.4,
          cx + off,
          cy + off * 0.3,
          5,
          7,
          anim.seed + i * 5,
          t * 34,
        );
        pixelBolt(ctx, pts, q(4), ELEC_YELLOW, fade);
      }
      crossStar(ctx, cx, cy, q(8 + t * 10), CELL, ELEC_PALE, WHITE);
    }
    ctx.restore();
    return;
  }

  const skyY = anim.toY - 205;
  const flicker = 0.78 + 0.22 * Math.sin(t * 46 + anim.seed);
  const strike = clamp01((t - 0.16) / 0.2);
  const fadeOut = t > 0.78 ? (1 - t) / 0.22 : 1;
  const alpha = strike * fadeOut * flicker;

  if (stage === 2) {
    // 2 阶皮卡丘：高空劈下阶梯状像素落雷柱
    if (alpha > 0.05) {
      // 阶梯光晕（半透明阶梯方块，不用 shadowBlur）
      const steps = 12;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const y = lerp(skyY, anim.toY - 2, u);
        const half = q(lerp(14, 20, u) * (flicker > 0.85 ? 1 : 0.8));
        ctx.fillStyle = ELEC_PALE;
        ctx.fillRect(q(cx - half), q(y - CELL), half * 2, CELL * 2);
      }
      const main = boltPoints(cx + 6, skyY, cx, anim.toY - 4, 8, 15, anim.seed, t * 40);
      pixelBolt(ctx, main, q(12), ELEC_YELLOW, alpha);
      const midX = main[8];
      const midY = main[9];
      pixelBolt(ctx, boltPoints(midX, midY, cx - 46, cy - 14, 4, 8, anim.seed + 11, t * 36), q(6), ELEC_GOLD, alpha);
      pixelBolt(ctx, boltPoints(midX, midY, cx + 44, cy - 26, 4, 8, anim.seed + 23, t * 36), q(6), ELEC_GOLD, alpha);
    }

    // 命中：地面点阵电环 + 十字闪星 + 短电弧
    if (t > 0.22) {
      const local = clamp01((t - 0.22) / 0.6);
      if (local < 0.85) {
        dotEllipseRing(ctx, cx, anim.toY, 16 + local * 34, 6 + local * 11, 14, CELL, ELEC_PALE, local * 2);
      }
      crossStar(ctx, cx, cy, q(20 + local * 16), CELL, WHITE, ELEC_PALE);
      pixelSparkBurst(ctx, cx, cy, 4, 18 + local * 12, 34 + local * 16, CELL, ELEC_YELLOW, anim.seed, t * 32);
    }
    ctx.restore();
    return;
  }

  // 3 阶雷丘：双叉暴雷 + 地面焦痕点阵闪电环
  if (alpha > 0.05) {
    pixelBolt(ctx, boltPoints(cx, skyY, cx - 30, anim.toY - 4, 8, 13, anim.seed + 3, t * 40), q(10), ELEC_YELLOW, alpha);
    pixelBolt(ctx, boltPoints(cx, skyY, cx + 30, anim.toY - 4, 8, 13, anim.seed + 17, t * 40), q(10), ELEC_GOLD, alpha);
    pixelBolt(ctx, boltPoints(cx, skyY, cx, anim.toY - 30, 5, 9, anim.seed + 29, t * 40), q(6), ELEC_PALE, alpha);
  }

  if (t > 0.24) {
    const local = clamp01((t - 0.24) / 0.62);
    // 焦痕：阶梯像素盘
    if (local < 0.8) {
      pixelDisc(ctx, cx, anim.toY, 30 + local * 14, 8 + local * 4, OUTLINE);
    }
    // 锯齿闪电环（阶梯点阵）
    if (local < 0.85) {
      const jag = boltPoints(cx, anim.toY, cx, anim.toY, 1, 0, anim.seed, 0);
      void jag;
      dotEllipseRing(ctx, cx, anim.toY, 28 + local * 26, 9 + local * 8, 16, CELL, ELEC_YELLOW, t * 6);
    }
    crossStar(ctx, cx, cy, q(22 + local * 14), CELL, WHITE, ELEC_PALE);
    pixelSparkBurst(ctx, cx, cy, 6, 20 + local * 12, 38 + local * 16, CELL, ELEC_GOLD, anim.seed, t * 32);
  }

  ctx.restore();
}

/** 电击兽 —— 雷电拳：近战像素雷拳印 + 硬黑边像素十字星爆。 */
function electabuzzCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;
  const ang = Math.atan2(cy - (anim.fromY - BODY_LIFT), cx - anim.fromX);
  const punch = clamp01(t / 0.45);
  const p = easeOutCubic(punch);
  const scale = anim.isCrit ? 1.25 : 1.05;

  ctx.save();

  // 拳风线（阶梯像素短条）
  if (punch < 1) {
    for (let i = 0; i < 3; i += 1) {
      const off = (i - 1) * 9;
      const nx = -Math.sin(ang) * off;
      const ny = Math.cos(ang) * off;
      const fx = lerp(anim.fromX, cx, p) + nx;
      const fy = lerp(anim.fromY - BODY_LIFT, cy, p) + ny;
      steppedLine(
        ctx,
        fx - Math.cos(ang) * 26,
        fy - Math.sin(ang) * 26,
        fx - Math.cos(ang) * 52,
        fy - Math.sin(ang) * 52,
        CELL,
        ELEC_PALE,
      );
    }
  }

  // 像素雷拳
  const fx = lerp(anim.fromX, cx, p) - Math.cos(ang) * 12;
  const fy = lerp(anim.fromY - BODY_LIFT, cy, p) - Math.sin(ang) * 12;
  if (t < 0.85) {
    pixelBitmap(ctx, fx, fy, FIST_BITMAP, q(4 * scale), ELEC_YELLOW, ELEC_PALE);
  }

  // 命中：像素星阵 + 短电弧
  if (t > 0.4) {
    const local = clamp01((t - 0.4) / 0.6);
    const outer = 20 + easeOutBack(local) * 26;
    pixelStarArray(ctx, cx, cy, outer, ELEC_YELLOW, WHITE);
    pixelStarArray(ctx, cx, cy, outer * 0.5, WHITE, ELEC_PALE);
    if (local < 0.8) {
      squareFrame(ctx, cx, cy, q(18 + local * 26), CELL, ELEC_GOLD);
    }
    pixelSparkBurst(ctx, cx, cy, 5, 24 + local * 12, 42 + local * 14, CELL, ELEC_YELLOW, anim.seed, t * 30);
  }

  ctx.restore();
}

/** 闪电鸟 —— 打雷：像素雷云 + 连续 3 道错位阶梯天雷劈落。 */
function zapdosCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const cx = anim.toX;
  const topY = anim.toY - 208;
  const groundY = anim.toY - 4;
  const flicker = 0.8 + 0.2 * Math.sin(t * 52 + anim.seed);

  ctx.save();

  // 像素雷云
  const cloudAlpha = (0.45 + 0.55 * clamp01(t / 0.15)) * (t > 0.85 ? (1 - t) / 0.15 : 1);
  if (cloudAlpha > 0.05) {
    pixelBitmap(ctx, cx, topY, CLOUD_BITMAP, q(6), flicker > 0.9 ? WHITE : ELEC_PALE, ELEC_YELLOW);
    crossStar(ctx, cx, topY - 4, q(14 + 8 * flicker), CELL, ELEC_YELLOW, WHITE);
  }

  // 3 道错位天雷
  const offsets = [-28, 0, 28];
  const starts = [0.06, 0.24, 0.42];
  for (let i = 0; i < 3; i += 1) {
    const local = clamp01((t - starts[i]) / 0.5);
    if (local <= 0 || local >= 1) continue;
    const strike = clamp01(local / 0.25);
    const fade = local > 0.6 ? (1 - local) / 0.4 : 1;
    const alpha = strike * fade * flicker;
    const x1 = cx + offsets[i];
    const x0 = cx + offsets[i] * 1.7;
    const pts = boltPoints(x0, topY + 12, x1, groundY, 8, 14, anim.seed + i * 7, t * 38);
    pixelBolt(ctx, pts, q(i === 1 ? 10 : 8), i === 1 ? ELEC_YELLOW : ELEC_GOLD, alpha);

    // 分叉
    const midX = pts[8];
    const midY = pts[9];
    pixelBolt(
      ctx,
      boltPoints(midX, midY, midX + (i === 0 ? -34 : 34), midY + 44, 4, 7, anim.seed + i * 13, t * 34),
      q(4),
      ELEC_PALE,
      alpha,
    );

    // 落点冲击
    if (fade > 0.05) {
      dotEllipseRing(ctx, x1, anim.toY, 12 + local * 24, 4 + local * 8, 12, CELL, ELEC_PALE, local * 2);
      crossStar(ctx, x1, groundY - 10, q(10 + local * 12), CELL, WHITE, ELEC_PALE);
    }
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 超能系 5 物种                                                       */
/* ------------------------------------------------------------------ */

/** 催眠貘 / 引梦貘人 —— 催眠术：粉紫像素螺旋波纹飘向目标 + 像素 Zzz。 */
function drowzeeCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fromY = anim.fromY - BODY_LIFT;
  const toY = anim.toY - BODY_LIFT;
  const dx = anim.toX - anim.fromX;
  const dy = toY - fromY;
  const stage = anim.evolutionStage;

  ctx.save();

  // 起手：2 阶引梦貘人摆动像素怀表
  if (stage >= 2 && t < 0.5) {
    const swing = Math.sin(t * 26) * 0.7;
    const px = anim.fromX + Math.sin(swing) * 22;
    const py = fromY - 20 + Math.cos(swing) * 10;
    steppedLine(ctx, anim.fromX, fromY - 14, px, py, CELL2, PSY_PURPLE);
    block(ctx, px, py, q(10), ELEC_PALE, WHITE);
  } else if (t < 0.6) {
    pixelSpiral(ctx, anim.fromX, fromY, 2, 9 + t * 12, 1.6, t * 12, CELL, PSY_PINK);
  }

  // 螺旋波纹飘向目标
  for (let i = 0; i < 3; i += 1) {
    const p = clamp01(t * 1.25 - i * 0.16);
    if (p <= 0 || p >= 1) continue;
    const x = anim.fromX + dx * p;
    const y = fromY + dy * p - Math.sin(p * Math.PI) * 10;
    const r = 8 + Math.sin(p * Math.PI) * 9;
    pixelSpiral(ctx, x, y, 2, r, 1.4, t * 10 + i * 2.1, CELL, i % 2 === 0 ? PSY_PINK : PSY_PURPLE);
  }

  // 命中：方环 + 扩散螺旋 + 像素 Zzz
  if (t > 0.55) {
    const local = (t - 0.55) / 0.45;
    if (local < 0.85) {
      squareFrame(ctx, anim.toX, toY, q(12 + local * 24), CELL, PSY_PINK);
    }
    if (local < 0.9) {
      pixelSpiral(ctx, anim.toX, toY, 4, 18 + local * 10, 1.6, local * 8, CELL, PSY_PURPLE);
    }
    for (let i = 0; i < 3; i += 1) {
      const zx = anim.toX + 10 + i * 9 + local * 8;
      const zy = toY - 20 - i * 10 - local * 16;
      if (local > 0.85) continue;
      pixelBitmap(ctx, zx, zy, Z_BITMAP, q(2 + i), i % 2 === 0 ? PSY_PINK : PSY_PALE, WHITE);
    }
  }

  ctx.restore();
}

function drowzeeProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
  ctx.save();

  for (let i = 1; i <= 2; i += 1) {
    const back = i * 14;
    const x = proj.x - Math.cos(angle) * back;
    const y = proj.y - Math.sin(angle) * back;
    squareFrame(ctx, x, y, q(11 - i * 2.5), CELL2, i % 2 === 0 ? PSY_PURPLE : PSY_PINK);
  }

  pixelSpiral(ctx, proj.x, proj.y, 2, 13, 1.6, timeSec * 11, CELL, PSY_PINK);
  pixelSpiral(ctx, proj.x, proj.y, 1, 8, 1.2, -timeSec * 13 + 1.5, CELL2, PSY_PURPLE);
  block(ctx, proj.x, proj.y, CELL, WHITE);

  ctx.restore();
}

/** 呆呆兽 / 呆壳兽 —— 念力：粉蓝双色像素念力泡泡冲击 + 小星星闪烁。 */
function slowpokeCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const stage = anim.evolutionStage;
  const p = easeOutCubic(clamp01(t / 0.62));
  const cx = lerp(anim.fromX, anim.toX, p);
  const cy = lerp(anim.fromY - BODY_LIFT, anim.toY - BODY_LIFT, p) - Math.sin(p * Math.PI) * 10;
  const wobble = Math.sin(t * 20 + anim.seed * 0.1) * 2.6;
  const r = (stage >= 2 ? 21 : 17) + wobble;
  const pop = t > 0.62 ? (t - 0.62) / 0.38 : 0;

  ctx.save();

  if (pop <= 0) {
    // 粉蓝双色像素泡泡
    pixelDisc(ctx, cx, cy, r, r * 0.88, "#FBCFE8");
    const inner = Math.max(CELL, q(r * 0.5));
    ctx.fillStyle = PSY_BLUE;
    ctx.fillRect(q(cx + r * 0.2 - inner / 2), q(cy + r * 0.2 - inner / 2), inner, inner);
    block(ctx, cx - r * 0.3, cy - r * 0.3, q(r * 0.3), WHITE);

    // 环绕小星星
    for (let i = 0; i < 3; i += 1) {
      const a = t * 9 + (i * TAU) / 3;
      crossStar(
        ctx,
        cx + Math.cos(a) * (r + 9),
        cy + Math.sin(a) * (r + 5),
        q(4),
        CELL2,
        i % 2 === 0 ? ELEC_PALE : PSY_PALE,
        WHITE,
      );
    }
  }

  // 命中爆散
  if (pop > 0) {
    const hx = anim.toX;
    const hy = anim.toY - BODY_LIFT;
    if (pop < 0.85) {
      squareFrame(ctx, hx, hy, q(16 + pop * 26), CELL, PSY_BLUE);
    }
    crossStar(ctx, hx, hy, q(14 + pop * 16), CELL, WHITE, PSY_PALE);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.3;
      const dist = 16 + pop * 26;
      block(
        ctx,
        hx + Math.cos(a) * dist,
        hy + Math.sin(a) * dist * 0.8,
        q(Math.max(CELL, 6 * (1 - pop * 0.5))),
        i % 2 === 0 ? "#FBCFE8" : PSY_BLUE,
        WHITE,
      );
    }
  }

  ctx.restore();
}

/** 凯西 / 勇基拉 / 胡地 —— 念力 → 幻象光线 → 精神强念（双勺交叉像素光束）。 */
function abraCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const stage = anim.evolutionStage;
  const fx = anim.fromX;
  const fy = anim.fromY - BODY_LIFT;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;
  const ang = Math.atan2(cy - fy, cx - fx);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);

  ctx.save();

  // 起手：眉心念力光
  const charge = clamp01(t / 0.25);
  if (charge < 1) {
    crossStar(ctx, fx, fy - 14, q(5 + charge * 7), CELL2, PSY_MAGENTA, WHITE);
  }

  if (stage <= 1) {
    // 1 阶凯西：紫色像素念波方环
    for (let i = 0; i < 4; i += 1) {
      const p = clamp01(t * 1.3 - i * 0.13);
      if (p <= 0 || p >= 1) continue;
      squareFrame(
        ctx,
        lerp(fx, cx, p),
        lerp(fy, cy, p),
        q(8 + p * 14),
        CELL,
        i % 2 === 0 ? PSY_PURPLE : PSY_MAGENTA,
      );
    }
    if (t > 0.55) {
      const local = (t - 0.55) / 0.45;
      if (local < 0.85) {
        squareFrame(ctx, cx, cy, q(12 + local * 26), CELL, PSY_PURPLE);
      }
      crossStar(ctx, cx, cy, q(12 + local * 12), CELL, PSY_PALE, WHITE);
    }
    ctx.restore();
    return;
  }

  const reach = easeOutCubic(clamp01((t - 0.12) / 0.38));
  const fadeOut = t > 0.8 ? (1 - t) / 0.2 : 1;
  const ex = lerp(fx, cx, reach);
  const ey = lerp(fy, cy, reach);

  if (stage === 2) {
    // 2 阶勇基拉：四色像素彩虹光线
    const bands = [PSY_PINK, ELEC_YELLOW, ELEC_CYAN, PSY_PURPLE];
    if (fadeOut > 0.05) {
      const bandW = q(4);
      const total = bandW * bands.length;
      // 黑边底带
      ctx.fillStyle = OUTLINE;
      for (let i = 0; i <= 8; i += 1) {
        const u = i / 8;
        ctx.fillRect(
          q(lerp(fx, ex, u) - total / 2 - CELL),
          q(lerp(fy, ey, u) - total / 2 - CELL),
          total + CELL * 2,
          total + CELL * 2,
        );
      }
      for (let b = 0; b < bands.length; b += 1) {
        const off = (b - (bands.length - 1) / 2) * bandW;
        ctx.fillStyle = bands[b];
        for (let i = 0; i <= 10; i += 1) {
          const u = i / 10;
          ctx.fillRect(
            q2(lerp(fx, ex, u) + nx * off - bandW / 2),
            q2(lerp(fy, ey, u) + ny * off - bandW / 2),
            bandW,
            bandW,
          );
        }
      }
    }

    if (t > 0.42) {
      const local = clamp01((t - 0.42) / 0.58);
      if (local < 0.85) {
        squareFrame(ctx, cx, cy, q(12 + local * 28), CELL, PSY_PINK);
        squareFrame(ctx, cx, cy, q(8 + local * 18), CELL2, ELEC_CYAN);
      }
      crossStar(ctx, cx, cy, q(14 + local * 14), CELL, ELEC_YELLOW, WHITE);
    }
    ctx.restore();
    return;
  }

  // 3 阶胡地：双勺交叉星阵 + 强力洋红精神强念像素光束
  if (fadeOut > 0.05) {
    const wave: number[] = [];
    const segs = 14;
    for (let i = 0; i <= segs; i += 1) {
      const p = i / segs;
      const off = Math.sin(p * 9 - t * 30) * 5 * Math.sin(p * Math.PI);
      wave.push(lerp(fx, ex, p) + nx * off, lerp(fy, ey, p) + ny * off);
    }
    pixelBolt(ctx, wave, q(11), PSY_MAGENTA, fadeOut);
  }

  // 双勺交叉星阵
  const spin = t * 7;
  const arrayAlpha = t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1;
  if (arrayAlpha > 0.05) {
    pixelStarArray(ctx, cx, cy, 30 + Math.sin(t * 20) * 2, PSY_PURPLE, PSY_PALE);
    const c = q(3);
    pixelBitmap(ctx, cx + Math.cos(spin) * 4, cy + Math.sin(spin) * 4, SPOON_BITMAP, c, PSY_PALE, PSY_MAGENTA);
    pixelBitmap(ctx, cx - Math.cos(spin) * 4, cy - Math.sin(spin) * 4, SPOON_BITMAP, c, PSY_PALE, PSY_MAGENTA);
    if (arrayAlpha > 0.5) {
      dotRing(ctx, cx, cy, 34 + t * 10, 12, CELL, PSY_MAGENTA, spin);
    }
  }

  if (t > 0.4) {
    const local = clamp01((t - 0.4) / 0.6);
    const outer = 18 + easeOutBack(local) * 22;
    pixelStarArray(ctx, cx, cy, outer, PSY_MAGENTA, WHITE);
    crossStar(ctx, cx, cy, q(12 + local * 10), CELL2, WHITE, PSY_PALE);
    if (local < 0.8) {
      squareFrame(ctx, cx, cy, q(20 + local * 30), CELL, PSY_PURPLE);
    }
  }

  ctx.restore();
}

function abraProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const stage = proj.evolutionStage ?? 1;
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);

  ctx.save();

  if (stage <= 1) {
    squareFrame(ctx, proj.x, proj.y, q(11), CELL, PSY_PURPLE);
    squareFrame(ctx, proj.x, proj.y, q(6), CELL2, PSY_MAGENTA);
    block(ctx, proj.x, proj.y, CELL, WHITE);
    ctx.restore();
    return;
  }

  if (stage === 2) {
    const bands = [PSY_PINK, ELEC_YELLOW, ELEC_CYAN, PSY_PURPLE];
    for (let i = 0; i < bands.length; i += 1) {
      const back = 16 + i * 3;
      block(
        ctx,
        proj.x - Math.cos(angle) * back,
        proj.y - Math.sin(angle) * back,
        q(8 - i),
        bands[i],
        WHITE,
      );
    }
    block(ctx, proj.x, proj.y, q(10), WHITE, PSY_PALE);
    crossStar(ctx, proj.x, proj.y, q(13), CELL2, PSY_PINK, WHITE);
    ctx.restore();
    return;
  }

  // 胡地：星阵光球
  pixelStarArray(ctx, proj.x, proj.y, 15, PSY_MAGENTA, PSY_PALE);
  block(ctx, proj.x, proj.y, q(8), WHITE, PSY_PALE);
  for (let i = 0; i < 2; i += 1) {
    const a = timeSec * 7 + i * Math.PI;
    const back = 20 + i * 6;
    block(
      ctx,
      proj.x - Math.cos(angle) * back,
      proj.y - Math.sin(angle) * back,
      q(6 - i),
      PSY_PURPLE,
      PSY_PALE,
    );
    crossStar(ctx, proj.x + Math.cos(a) * 17, proj.y + Math.sin(a) * 17, q(5), CELL2, PSY_PALE, WHITE);
  }

  ctx.restore();
}

/** 太阳伊布 —— 精神冲击：高速粉紫像素新月光刃 + 菱形星屑拖尾。 */
function espeonCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fx = anim.fromX;
  const fy = anim.fromY - BODY_LIFT;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;
  const ang = Math.atan2(cy - fy, cx - fx);
  const p = clamp01(t / 0.5);
  const e = 1 - (1 - p) * (1 - p);
  const bx = lerp(fx, cx, e);
  const by = lerp(fy, cy, e);

  ctx.save();

  // 起手：额前像素新月蓄力
  if (t < 0.3) {
    const local = t / 0.3;
    pixelArc(ctx, fx, fy - 12, 10 + local * 8, -Math.PI / 2 - 1.1, -Math.PI / 2 + 1.1, q(5), PSY_PINK, PSY_PALE);
  }

  // 菱形星屑拖尾
  if (p < 1) {
    for (let i = 1; i <= 5; i += 1) {
      const back = i * 12;
      const x = bx - Math.cos(ang) * back;
      const y = by - Math.sin(ang) * back;
      const size = q(Math.max(CELL, 8 - i));
      const color = i % 3 === 0 ? WHITE : i % 3 === 1 ? PSY_PINK : PSY_PURPLE;
      block(ctx, x, y, size, color);
      block(ctx, x, y, q(size * 0.5), WHITE);
    }
  }

  // 月刃本体
  if (p < 1) {
    pixelArc(ctx, bx, by, 24, ang - 1.15, ang + 1.15, q(8), PSY_PINK, PSY_PALE);
    pixelArc(ctx, bx, by, 18, ang - 0.95, ang + 0.95, q(5), PSY_PALE, WHITE);
  }

  // 命中：斩痕 + 星屑迸散
  if (t > 0.48) {
    const local = clamp01((t - 0.48) / 0.52);
    if (local < 0.85) {
      pixelArc(ctx, cx, cy, 26 + local * 6, ang + Math.PI / 2 - 1.15, ang + Math.PI / 2 + 1.15, q(8), PSY_PINK, PSY_PALE);
      squareFrame(ctx, cx, cy, q(14 + local * 26), CELL, PSY_PURPLE);
    }
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * TAU + 0.8;
      const dist = 14 + local * 26;
      crossStar(
        ctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist,
        q(6 * (1 - local * 0.4)),
        CELL2,
        i % 2 === 0 ? PSY_PINK : PSY_PALE,
        WHITE,
      );
    }
  }

  ctx.restore();
}

function espeonProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
  ctx.save();

  for (let i = 1; i <= 4; i += 1) {
    const back = i * 11;
    const x = proj.x - Math.cos(angle) * back;
    const y = proj.y - Math.sin(angle) * back;
    const size = q(Math.max(CELL, 8 - i));
    const color = i % 3 === 0 ? WHITE : i % 3 === 1 ? PSY_PINK : PSY_PURPLE;
    block(ctx, x, y, size, color);
  }

  pixelArc(ctx, proj.x, proj.y, 20, angle - 1.15, angle + 1.15, q(8), PSY_PINK, PSY_PALE);
  pixelArc(ctx, proj.x, proj.y, 15, angle - 0.95, angle + 0.95, q(5), PSY_PALE, WHITE);
  block(ctx, proj.x, proj.y, CELL, WHITE);
  void timeSec;

  ctx.restore();
}

/** 梦幻 —— 精神波 / 银河星辰：粉蓝金三色像素星尘漩涡与轨道星辰爆散。 */
function mewCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fx = anim.fromX;
  const fy = anim.fromY - BODY_LIFT;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;
  const colors = [PSY_PINK, PSY_BLUE, ELEC_YELLOW];

  ctx.save();

  // 起手：三色像素星尘漩涡
  const swirl = clamp01(t / 0.45);
  if (swirl < 1) {
    for (let i = 0; i < 3; i += 1) {
      pixelSpiral(ctx, fx, fy, 2, 12 + swirl * 18, 1.2, t * 12 + (i * TAU) / 3, CELL, colors[i]);
    }
  }

  // 星尘光球飞向目标
  const travel = clamp01(t / 0.5);
  const bx = lerp(fx, cx, easeOutCubic(travel));
  const by = lerp(fy, cy, easeOutCubic(travel)) - Math.sin(travel * Math.PI) * 16;
  if (travel < 1) {
    for (let i = 0; i < 6; i += 1) {
      const a = t * 16 + (i * TAU) / 6;
      const dist = 10 + 4 * Math.sin(t * 20 + i);
      block(ctx, bx + Math.cos(a) * dist, by + Math.sin(a) * dist, CELL, colors[i % 3]);
    }
    block(ctx, bx, by, q(10), WHITE, PSY_PALE);
  }

  // 命中：轨道星辰爆散
  if (t > 0.45) {
    const local = clamp01((t - 0.45) / 0.55);
    for (let i = 0; i < 3; i += 1) {
      if (local >= 0.85) break;
      dotRing(ctx, cx, cy, 12 + local * (30 + i * 12), 12, CELL, colors[i], local * 2 + i);
    }
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + local * 1.4;
      const dist = 14 + local * 34;
      crossStar(
        ctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * 0.85,
        q(Math.max(CELL, 8 * (1 - local * 0.45))),
        CELL2,
        colors[i % 3],
        WHITE,
      );
    }
    for (let i = 0; i < 3; i += 1) {
      if (local > 0.8) break;
      const a = t * 14 + (i * TAU) / 3;
      crossStar(ctx, cx + Math.cos(a) * 24, cy + Math.sin(a) * 9, q(5), CELL2, WHITE, colors[i]);
    }
  }

  ctx.restore();
}

function mewProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const colors = [PSY_PINK, PSY_BLUE, ELEC_YELLOW];
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);

  ctx.save();

  for (let i = 1; i <= 3; i += 1) {
    const back = i * 12;
    const x = proj.x - Math.cos(angle) * back;
    const y = proj.y - Math.sin(angle) * back;
    block(ctx, x, y, q(8 - i), colors[i % 3], WHITE);
  }

  // 三色旋转星尘弧（像素弧）
  for (let i = 0; i < 3; i += 1) {
    const a0 = timeSec * 9 + (i * TAU) / 3;
    pixelArc(ctx, proj.x, proj.y, 12, a0, a0 + 1.5, q(5), colors[i], WHITE);
  }

  block(ctx, proj.x, proj.y, q(10), WHITE, PSY_PALE);
  for (let i = 0; i < 3; i += 1) {
    const a = -timeSec * 8 + (i * TAU) / 3;
    crossStar(ctx, proj.x + Math.cos(a) * 17, proj.y + Math.sin(a) * 17, q(5), CELL2, colors[i], WHITE);
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 敌方 4 物种                                                         */
/* ------------------------------------------------------------------ */

/** 小拉达 —— 必杀门牙 / 撞击：锐利白色像素双交叉咬合斩痕 + 像素齿痕。 */
function rattataCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;
  const ang = Math.atan2(cy - (anim.fromY - BODY_LIFT), cx - anim.fromX);

  ctx.save();

  // 起手：门牙寒光
  if (t < 0.3) {
    const local = t / 0.3;
    pixelBitmap(ctx, anim.fromX + 8 + local * 3, anim.fromY - BODY_LIFT, TOOTH_BITMAP, q(3), WHITE);
  }

  const grow = easeOutBack(clamp01((t - 0.12) / 0.4));
  const fade = t > 0.7 ? (1 - t) / 0.3 : 1;
  if (grow > 0 && fade > 0.05) {
    // 双交叉咬合斩痕（像素弧）
    const r = 26 * grow;
    pixelArc(ctx, cx, cy, r, ang + 0.75 - 1.2, ang + 0.75 + 1.2, q(8), WHITE, "#FCA5A5");
    pixelArc(ctx, cx, cy, r, ang - 0.75 - 1.2, ang - 0.75 + 1.2, q(8), WHITE, "#FCA5A5");

    // 咬合齿痕
    for (let i = 0; i < 4; i += 1) {
      const a = ang + Math.PI + (i - 1.5) * 0.32;
      const dist = r * 0.42;
      pixelBitmap(ctx, cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, TOOTH_BITMAP, q(2), "#FCA5A5", WHITE);
    }

    crossStar(ctx, cx, cy, q(10 * grow), CELL, ELEC_PALE, WHITE);
  }

  ctx.restore();
}

/** 大岩蛇 —— 岩石封锁：灰色像素碎岩隆起撞击 + 土黄色像素尘土飞溅。 */
function onixCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const cx = anim.toX;
  const groundY = anim.toY + 2;
  const rocks = [
    { dx: -24, cell: 4, delay: 0 },
    { dx: 3, cell: 6, delay: 0.12 },
    { dx: 27, cell: 4, delay: 0.24 },
  ];
  const fade = t > 0.82 ? (1 - t) / 0.18 : 1;

  ctx.save();

  // 起手：地面裂纹（点阵椭圆环）
  if (t < 0.8) {
    dotEllipseRing(ctx, cx, groundY, 22 + t * 10, 5 + t * 2, 12, CELL2, ROCK_LIGHT, t * 2);
  }

  // 碎岩隆起
  if (fade > 0.05) {
    for (let i = 0; i < rocks.length; i += 1) {
      const rock = rocks[i];
      const local = clamp01((t - rock.delay) / 0.42);
      if (local <= 0) continue;
      const rise = easeOutBack(local);
      const h = q(rock.cell * 4 * rise);
      pixelBitmap(ctx, cx + rock.dx, groundY - h / 2, ROCK_BITMAP, q(rock.cell), ROCK_GRAY, ROCK_LIGHT);
    }
  }

  // 撞击冲击线
  const impact = clamp01((t - 0.1) / 0.5);
  if (impact > 0 && impact < 1) {
    dotEllipseRing(ctx, cx, groundY, 26 + impact * 34, 7 + impact * 9, 16, CELL, DUST_TAN, impact * 2);
  }

  // 尘土飞溅
  const dust = clamp01((t - 0.14) / 0.62);
  if (dust > 0 && dust < 1) {
    for (let i = 0; i < 8; i += 1) {
      const a = -Math.PI * (0.12 + (i / 7) * 0.76);
      const speed = 26 + hash01(anim.seed, i) * 22;
      const dist = speed * dust;
      const dx = Math.cos(a) * dist;
      const dy = Math.sin(a) * dist + dust * dust * 18;
      block(
        ctx,
        cx + dx,
        groundY + dy,
        q(Math.max(CELL, 6 * (1 - dust * 0.5))),
        i % 2 === 0 ? DUST_TAN : ROCK_LIGHT,
        WHITE,
      );
    }
  }

  ctx.restore();
}

/** 阿柏怪 —— 溶解液 / 剧毒牙：深紫像素毒液弹 + 紫色毒雾方环。 */
function arbokCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fx = anim.fromX;
  const fy = anim.fromY - BODY_LIFT;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;

  ctx.save();

  // 起手：毒牙蓄积
  if (t < 0.35) {
    block(ctx, fx + 6, fy - 4, q(6 + t * 10), VENOM_DEEP, VENOM_GLOW);
  }

  // 毒液喷射线
  const spit = clamp01(t / 0.42);
  const fadeLine = t > 0.42 ? (1 - t) / 0.3 : 1;
  if (spit > 0 && fadeLine > 0.05) {
    steppedLine(ctx, fx, fy, lerp(fx, cx, easeOutCubic(spit)), lerp(fy, cy, easeOutCubic(spit)), q(5), VENOM_DEEP, VENOM_GLOW);
  }

  // 命中：紫色毒雾方环 + 毒气泡 + 滴落
  if (t > 0.4) {
    const local = clamp01((t - 0.4) / 0.6);
    if (local < 0.85) {
      squareFrame(ctx, cx, cy, q(12 + local * 30), CELL, VENOM_DEEP);
      squareFrame(ctx, cx, cy, q(8 + local * 20), CELL2, VENOM_GLOW);
    }

    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + hash01(anim.seed, i);
      const dist = 12 + local * 24;
      const bx = cx + Math.cos(a) * dist;
      const by = cy + Math.sin(a) * dist * 0.8 - local * 14;
      block(
        ctx,
        bx,
        by,
        q(Math.max(CELL, 6 * (1 - local * 0.4))),
        i % 2 === 0 ? VENOM_GLOW : VENOM_DEEP,
        WHITE,
      );
    }

    for (let i = 0; i < 3; i += 1) {
      const dx = (i - 1) * 12;
      const dy = 8 + local * 26;
      block(ctx, cx + dx, cy + dy, q(4), VENOM_DEEP, VENOM_GLOW);
    }
  }

  ctx.restore();
}

function arbokProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);

  ctx.save();

  // 小毒气泡尾迹
  for (let i = 1; i <= 3; i += 1) {
    const back = i * 13;
    const wob = Math.sin(timeSec * 14 + i * 2) * 3;
    const x = proj.x - Math.cos(angle) * back - Math.sin(angle) * wob;
    const y = proj.y - Math.sin(angle) * back + Math.cos(angle) * wob;
    block(ctx, x, y, q(8 - i), i % 2 === 0 ? VENOM_DEEP : VENOM_GLOW, WHITE);
  }

  // 毒液弹本体（像素方块 + 拖尾尖角）
  block(ctx, proj.x, proj.y, q(16), VENOM_DEEP, VENOM_GLOW);
  block(ctx, proj.x - Math.cos(angle) * 12, proj.y - Math.sin(angle) * 12, q(8), VENOM_DEEP, VENOM_GLOW);
  block(ctx, proj.x + 2, proj.y - 3, CELL, WHITE);

  ctx.restore();
}

/** 暗影超梦 —— 精神击破（Boss 招牌）：像素旋转黑洞球 + 黑紫念力十字冲击波。 */
function mewtwoCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fx = anim.fromX;
  const fy = anim.fromY - BODY_LIFT;
  const cx = anim.toX;
  const cy = anim.toY - BODY_LIFT;

  ctx.save();

  // 起手：暗紫能量收束
  const charge = clamp01(t / 0.35);
  if (charge < 1) {
    for (let i = 0; i < 3; i += 1) {
      const local = clamp01(charge * 1.2 - i * 0.1);
      if (local <= 0 || local >= 1) continue;
      squareFrame(ctx, fx, fy, q(40 - local * 26 + i * 4), CELL, i % 2 === 0 ? VOID_MAGENTA : VOID_DARK);
    }
    crossStar(ctx, fx, fy, q(8 + charge * 10), CELL, VOID_MAGENTA, WHITE);
  }

  // 命中：黑紫念力十字冲击波 + 暗星环
  if (t > 0.36) {
    const local = clamp01((t - 0.36) / 0.64);
    const len = q(30 + easeOutBack(local) * 44);
    const thick = q(Math.max(CELL, 9 * (1 - local * 0.5)));

    // 横向 + 纵向阶梯十字光束
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(q(cx - len - CELL), q(cy - thick / 2 - CELL), len * 2 + CELL * 2, thick + CELL * 2);
    ctx.fillRect(q(cx - thick / 2 - CELL), q(cy - len - CELL), thick + CELL * 2, len * 2 + CELL * 2);
    ctx.fillStyle = VOID_DARK;
    ctx.fillRect(q(cx - len), q(cy - thick / 2), len * 2, thick);
    ctx.fillRect(q(cx - thick / 2), q(cy - len), thick, len * 2);
    ctx.fillStyle = VOID_MAGENTA;
    const core = q(Math.max(CELL, thick * 0.5));
    ctx.fillRect(q(cx - len * 0.62), q(cy - core / 2), q(len * 1.24), core);
    ctx.fillRect(q(cx - core / 2), q(cy - len * 0.62), core, q(len * 1.24));

    if (local < 0.85) {
      squareFrame(ctx, cx, cy, q(20 + local * 34), CELL, VOID_DARK);
      squareFrame(ctx, cx, cy, q(14 + local * 22), CELL2, VOID_MAGENTA);
    }

    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU - local * 1.6;
      const dist = 26 + local * 32;
      crossStar(
        ctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * 0.9,
        q(Math.max(CELL, 8 * (1 - local * 0.4))),
        CELL2,
        i % 2 === 0 ? VOID_DARK : VOID_MAGENTA,
        WHITE,
      );
    }
  }

  ctx.restore();
}

function mewtwoProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const spin = timeSec * 8;

  ctx.save();

  // 外层品红能量球
  pixelDisc(ctx, proj.x, proj.y, 22, 22, VOID_MAGENTA);

  // 吸积盘：阶梯点阵椭圆环
  dotEllipseRing(ctx, proj.x, proj.y, 30, 11, 16, CELL, PSY_MAGENTA, spin * 0.5);

  // 旋转旋臂（像素弧）
  for (let i = 0; i < 4; i += 1) {
    const a0 = spin + (i * TAU) / 4;
    pixelArc(ctx, proj.x, proj.y, 17, a0, a0 + 1.1, q(4), VOID_DARK);
  }

  // 内层黑洞核心
  pixelDisc(ctx, proj.x, proj.y, 12, 12, VOID_DARK);
  block(ctx, proj.x - 3, proj.y - 3, CELL, WHITE);

  // 环绕暗星
  for (let i = 0; i < 6; i += 1) {
    const a = -spin * 1.2 + (i * TAU) / 6;
    crossStar(
      ctx,
      proj.x + Math.cos(a) * 34,
      proj.y + Math.sin(a) * 16,
      q(6),
      CELL2,
      i % 2 === 0 ? VOID_DARK : PSY_MAGENTA,
      WHITE,
    );
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* P12-Base 新增 2 物种（像素硬边风）                                  */
/* ------------------------------------------------------------------ */

/** 咩利羊 / 茸茸羊 / 电龙 —— 电网脉冲 / 龙之波动：阶梯状像素雷光带 + 方形电环。 */
function mareepCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const fx = anim.fromX;
  const fy = anim.fromY - 22;
  const tx = anim.toX;
  const ty = anim.toY - 22;

  ctx.save();

  const segs = 14;
  const head = clamp01(t * 1.45);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= segs; i += 1) {
      const f = i / segs;
      if (f > head) continue;
      const j = Math.round(Math.sin(f * 18 + anim.seed + t * 20)) * 10;
      const bx = lerp(fx, tx, f);
      const by = lerp(fy, ty, f) + j;
      const s = q(10);
      if (pass === 0) {
        block(ctx, bx, by, s, OUTLINE);
      } else {
        block(ctx, bx, by, s, i % 2 === 0 ? ELEC_YELLOW : ELEC_CYAN, WHITE);
      }
    }
  }
  if (t > 0.2) {
    squareFrame(ctx, tx, ty, q(10 + t * 34), CELL, ELEC_PALE);
    squareFrame(ctx, tx, ty, q(6 + t * 20), CELL2, ELEC_CYAN);
  }
  if (t < 0.85) {
    crossStar(ctx, tx, ty, q(10 + t * 10), CELL, WHITE, ELEC_PALE);
  }

  ctx.restore();
}

function mareepProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  ctx.save();
  const flicker = Math.floor(Math.abs(timeSec) * 14) % 2 === 0;
  block(ctx, proj.x, proj.y, q(14), flicker ? ELEC_YELLOW : ELEC_CYAN, WHITE);
  squareFrame(ctx, proj.x, proj.y, q(11), CELL2, ELEC_PALE);
  ctx.restore();
}

/** 拉鲁拉丝 / 奇鲁莉安 / 沙奈朵 —— 月亮之力 / 预知未来：落下的像素明月光柱 + 星阵方环。 */
function raltsCast(ctx: CanvasRenderingContext2D, anim: ActiveSkillAnim): void {
  const t = animProgress(anim);
  const tx = anim.toX;
  const ty = anim.toY - 22;
  const moonR = anim.evolutionStage >= 3 ? 22 : 16;

  ctx.save();

  const topY = q(ty - 140 + easeOutCubic(t) * 80);
  // 像素月光柱（阶梯方块，自上而下）
  for (let i = 0; i < 6; i += 1) {
    const u = i / 5;
    const y = lerp(topY, ty, u);
    const half = q(moonR * (0.5 + u * 0.4));
    ctx.fillStyle = i % 2 === 0 ? PSY_PALE : WHITE;
    ctx.fillRect(q(tx - half), q(y - CELL), half * 2, CELL * 2);
  }
  // 像素明月
  pixelDisc(ctx, tx, topY, moonR, moonR, PSY_PINK, WHITE);
  block(ctx, tx, topY, q(moonR * 0.9), WHITE, PSY_PALE);
  // 底部星阵方环
  const ringHalf = q(16 + t * 40);
  squareFrame(ctx, tx, ty, ringHalf, CELL, PSY_MAGENTA);
  squareFrame(ctx, tx, ty, q(ringHalf * 0.6), CELL2, PSY_PURPLE);
  // 星屑
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + t * 4;
    const d = ringHalf + 8;
    crossStar(ctx, tx + Math.cos(a) * d, ty + Math.sin(a) * d * 0.5, q(5), CELL2, PSY_PALE, WHITE);
  }

  ctx.restore();
}

function raltsProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  ctx.save();
  const pulse = Math.round(Math.sin(timeSec * 16)) * 2;
  block(ctx, proj.x, proj.y, q(16 + pulse * 2), PSY_PURPLE, PSY_PINK);
  block(ctx, proj.x, proj.y, q(8), PSY_PINK, WHITE);
  squareFrame(ctx, proj.x, proj.y, q(12 + pulse), CELL2, PSY_PALE);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 导出：16 物种专属技能特效包（像素风）                               */
/* ------------------------------------------------------------------ */

export const ELECTRIC_PSYCHIC_ENEMY_SKILLS: Readonly<Record<string, SpeciesSkillVfxSpec>> = {
  // ===== 电系 5 物种 =====
  magnemite: {
    moveName: "电磁波",
    duration: 0.42,
    drawCast: magnemiteCast,
    drawProjectile: magnemiteProjectile,
  },
  voltorb: {
    moveName: "电光一闪",
    duration: 0.34,
    drawCast: voltorbCast,
  },
  pichu: {
    moveName: "电击 / 十万伏特 / 伏特攻击",
    duration: 0.52,
    drawCast: pichuCast,
  },
  electabuzz: {
    moveName: "雷电拳",
    duration: 0.36,
    drawCast: electabuzzCast,
  },
  zapdos: {
    moveName: "打雷",
    duration: 0.62,
    drawCast: zapdosCast,
  },

  // ===== 超能系 5 物种 =====
  drowzee: {
    moveName: "催眠术",
    duration: 0.5,
    drawCast: drowzeeCast,
    drawProjectile: drowzeeProjectile,
  },
  slowpoke: {
    moveName: "念力",
    duration: 0.44,
    drawCast: slowpokeCast,
  },
  abra: {
    moveName: "念力 / 幻象光线 / 精神强念",
    duration: 0.55,
    drawCast: abraCast,
    drawProjectile: abraProjectile,
  },
  espeon: {
    moveName: "精神冲击",
    duration: 0.32,
    drawCast: espeonCast,
    drawProjectile: espeonProjectile,
  },
  mew: {
    moveName: "精神波",
    duration: 0.64,
    drawCast: mewCast,
    drawProjectile: mewProjectile,
  },

  // ===== 敌方 4 物种 =====
  rattata: {
    moveName: "必杀门牙",
    duration: 0.3,
    drawCast: rattataCast,
  },
  onix: {
    moveName: "岩石封锁",
    duration: 0.48,
    drawCast: onixCast,
  },
  arbok: {
    moveName: "溶解液",
    duration: 0.46,
    drawCast: arbokCast,
    drawProjectile: arbokProjectile,
  },
  boss_mewtwo: {
    moveName: "精神击破",
    duration: 0.65,
    drawCast: mewtwoCast,
    drawProjectile: mewtwoProjectile,
  },

  // ===== P12-Base 新增 2 物种（像素硬边风） =====
  mareep: {
    moveName: "电网脉冲 / 龙之波动",
    duration: 0.48,
    drawCast: mareepCast,
    drawProjectile: mareepProjectile,
  },
  ralts: {
    moveName: "月亮之力 / 预知未来",
    duration: 0.52,
    drawCast: raltsCast,
    drawProjectile: raltsProjectile,
  },
};
