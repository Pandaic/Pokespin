/**
 * SpinLegion 火 / 水 / 草 18 物种招牌技能动画特效包（P11b 像素风升级版，原 C10a）。
 *
 * 严格遵循 `skillVfxTypes.ts` 契约：
 * - 零 DOM 状态、零业务数值逻辑，仅依赖契约类型；
 * - **严禁** `ctx.shadowBlur` / `ctx.filter`（保障 4x 倍速流畅 60fps）；
 * - **严禁** `Math.random()`，全部抖动/旋转偏移基于 `anim.seed` 的确定性哈希或 `timeSec` 三角函数；
 * - 每个 `drawCast` / `drawProjectile` 入口 `ctx.save()`、出口 `ctx.restore()` 成对闭合；
 * - **像素风铁律**：全部图形由 2px / 4px 网格对齐的 `fillRect` 像素块、像素十字闪星、
 *   阶梯像素点阵环 / 方环、硬炭黑 `#18181B` 像素轮廓拼成；不使用 `arc` / `ellipse` 平滑曲线。
 *
 * 18 物种（按 `evolutionStage` 区分 1/2/3 阶进化形态规模）：
 * - 火：vulpix 鬼火、growlithe 蓄能焰袭、charmander 火花→喷射火焰→大字爆炎、
 *       magmar 熔岩爆弹、moltres 神鸟猛击、houndour 恶之波动 / 炼狱
 * - 水：magikarp 水溅跃→破坏水炮、psyduck 水枪、squirtle 水枪→水之波动→加农水炮、
 *       lapras 冰冻光束、articuno 暴风雪、staryu 力量宝石 / 高速水炮
 * - 草：oddish 溶解液、bellsprout 飞叶快刀、bulbasaur 藤鞭→飞叶风暴→日光束、
 *       exeggutor 炸蛋、celebi 魔法叶、shroomish 蘑菇孢子 / 音速拳
 */

import type {
  ActiveSkillAnim,
  SkillAnimRenderer,
  SkillProjectileRenderer,
  SpeciesSkillVfxSpec,
} from "./skillVfxTypes";

/* ------------------------------------------------------------------ */
/* 常量                                                                */
/* ------------------------------------------------------------------ */

const OUTLINE = "#18181B";
const WHITE = "#FFFDF5";
const TAU = Math.PI * 2;
/** 主像素网格（4px） */
const CELL = 4;
/** 细像素网格（2px，用于高光芯 / 细碎屑） */
const CELL2 = 2;

const FIRE_RED = "#EF4444";
const FIRE_ORANGE = "#F97316";
const FIRE_LIGHT = "#FDBA74";
const FIRE_CORE = "#FEF3C7";

const WATER_DEEP = "#1E3A8A";
const WATER_BLUE = "#2563EB";
const WATER_LIGHT = "#93C5FD";
const WATER_MIST = "#E0F2FE";

const ICE_BLUE = "#7DD3FC";
const ICE_PALE = "#E0F2FE";

const GRASS_DEEP = "#15803D";
const GRASS_GREEN = "#22C55E";
const GRASS_LIGHT = "#86EFAC";
const LEAF_LIME = "#A3E635";
const SUN_GOLD = "#FDE047";

const DARK_PURPLE = "#7E22CE";
const DARK_VIOLET = "#C084FC";

const RAINBOW = ["#F472B6", "#FACC15", "#4ADE80", "#38BDF8", "#A78BFA", "#FB923C"];

/* ------------------------------------------------------------------ */
/* 通用工具（确定性、无随机）                                          */
/* ------------------------------------------------------------------ */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOut(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function easeInOut(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/** 确定性哈希（0..1），替代 Math.random()。 */
function hash01(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function castProgress(anim: ActiveSkillAnim): number {
  return clamp01(anim.age / Math.max(0.01, anim.duration));
}

/** 1 / 2 / 3 阶进化形态规模系数。 */
function stageScale(stage: number): number {
  return stage >= 3 ? 1.32 : stage === 2 ? 1.15 : 1;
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
/* 像素绘制原语（全部 fillRect，硬边无渐变）                           */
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

/** 像素十字闪星：横竖硬边条 + 中心高光。 */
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

/** 像素方环：四条硬边矩形围成的空心方框。 */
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

/** 阶梯像素点阵环：沿圆周撒 4px 像素点，天然锯齿颗粒感。 */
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

/** 阶梯点阵椭圆环（地面透视用，ry 压扁）。 */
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

/** 阶梯像素折线（斩击 / 轨迹 / 光束芯），两遍绘制保证黑边在外。 */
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

/** 阶梯像素光束（起点半宽 w0 → 终点半宽 w1），三遍：黑边 / 色芯 / 高光芯。 */
function pixelBeam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  fill: string,
  core?: string,
): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.round(len / CELL));
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const p = i / steps;
      const w = Math.max(CELL, q(lerp(w0, w1, p) * 2));
      const x = q(lerp(x0, x1, p) - w / 2);
      const y = q(lerp(y0, y1, p) - w / 2);
      if (pass === 0) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x - CELL, y - CELL, w + CELL * 2, w + CELL * 2);
      } else if (pass === 1) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, w);
      } else if (core) {
        const c = Math.max(CELL2, q2(w * 0.4));
        ctx.fillStyle = core;
        ctx.fillRect(q2(x + w / 2 - c / 2), q2(y + w / 2 - c / 2), c, c);
      }
    }
  }
}

/** 阶梯像素弧（沿圆弧撒方块，size 递减形成月牙 / 斩痕）。 */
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

/** 位图精灵（`#` = 像素点），用于「火」字 / 冰晶 / 翅膀等固定造型。 */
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
/* 像素造型（全部由方块拼成）                                          */
/* ------------------------------------------------------------------ */

/** 像素火苗（底部宽、向上收窄的阶梯火舌；sway = ±1 摇曳）。 */
function pixelFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  sway: number,
  outer: string,
  inner: string,
  core: string,
): void {
  const s = Math.max(CELL, q(size));
  const sw = Math.round(sway) * CELL;
  const rows: Array<[number, number, number, string]> = [
    [0, 0, 3, outer],
    [sw, -s, 2, inner],
    [sw, -s * 2, 1, core],
  ];
  ctx.fillStyle = OUTLINE;
  for (const [dx, dy, cells] of rows) {
    const w = s * cells;
    ctx.fillRect(q(x + dx - w / 2 - CELL), q(y + dy - CELL), w + CELL * 2, s + CELL * 2);
  }
  for (const [dx, dy, cells, color] of rows) {
    const w = s * cells;
    ctx.fillStyle = color;
    ctx.fillRect(q(x + dx - w / 2), q(y + dy), w, s);
  }
}

/** 像素水滴（尖端朝上）。 */
function pixelDroplet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
  highlight: string,
): void {
  const s = Math.max(CELL, q(size));
  const rows: Array<[number, number, string]> = [
    [-s * 2, 1, highlight],
    [-s, 2, fill],
    [0, 3, fill],
  ];
  ctx.fillStyle = OUTLINE;
  for (const [dy, cells] of rows) {
    const w = s * cells;
    ctx.fillRect(q(x - w / 2 - CELL), q(y + dy - CELL), w + CELL * 2, s + CELL * 2);
  }
  for (const [dy, cells, color] of rows) {
    const w = s * cells;
    ctx.fillStyle = color;
    ctx.fillRect(q(x - w / 2), q(y + dy), w, s);
  }
  ctx.fillStyle = WHITE;
  ctx.fillRect(q2(x - s / 2), q2(y + s * 0.5), q2(s), q2(s));
}

/** 像素叶片（阶梯斜叶，dir = ±1 控制朝向）。 */
function pixelLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  dir: number,
  fill: string,
  vein: string,
): void {
  const s = Math.max(CELL, q(size));
  const d = dir >= 0 ? 1 : -1;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < 3; i += 1) {
      const px = q(x + d * (i - 1) * s);
      const py = q(y - (i - 1) * s * 0.5);
      const w = i === 1 ? s * 3 : s * 2;
      if (pass === 0) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(px - w / 2 - CELL, py - s / 2 - CELL, w + CELL * 2, s + CELL * 2);
      } else {
        ctx.fillStyle = i === 1 ? vein : fill;
        ctx.fillRect(px - w / 2, py - s / 2, w, s);
      }
    }
  }
}

/** 像素镰叶飞镖（飞叶快刀）。 */
function pixelSickle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  dir: number,
  fill: string,
): void {
  const s = Math.max(CELL, q(size));
  const d = dir >= 0 ? 1 : -1;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < 4; i += 1) {
      const px = q(x + d * (i - 1.5) * s);
      const py = q(y + (i - 1.5) * s * (i < 2 ? -0.5 : 0.5));
      const w = i === 1 || i === 2 ? s * 2 : s;
      if (pass === 0) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(px - w / 2 - CELL, py - s / 2 - CELL, w + CELL * 2, s + CELL * 2);
      } else {
        ctx.fillStyle = fill;
        ctx.fillRect(px - w / 2, py - s / 2, w, s);
      }
    }
  }
}

/** 像素水泡（方块外框 + 白色高光块）。 */
function pixelBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
  wobble: number,
): void {
  const s = Math.max(CELL, q(size));
  const off = Math.round(wobble) * CELL;
  block(ctx, x, y, s, fill);
  block(ctx, x + off, y - off, q(s * 0.5), WHITE);
}

/** 像素孢子（方块 + 中心暗核）。 */
function pixelSpore(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
  core: string,
): void {
  block(ctx, x, y, size, fill, core);
}

/** 像素雪花（十字 + 四角对角点）。 */
function pixelSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
): void {
  const rr = Math.max(CELL, q(r));
  crossStar(ctx, x, y, rr, CELL, color, WHITE);
  const d = q(rr * 0.7);
  block(ctx, x + d, y + d, CELL, color);
  block(ctx, x + d, y - d, CELL, color);
  block(ctx, x - d, y + d, CELL, color);
  block(ctx, x - d, y - d, CELL, color);
}

/** 像素熔岩球（暗红方块盘 + 橙色裂纹块）。 */
function pixelLavaBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rotation: number,
): void {
  const rr = Math.max(CELL, q(r));
  pixelDisc(ctx, x, y, rr, rr, "#7C2D12");
  block(ctx, x + Math.cos(rotation) * rr * 0.4, y + Math.sin(rotation) * rr * 0.4, q(rr * 0.5), FIRE_ORANGE);
  block(ctx, x - Math.cos(rotation + 1) * rr * 0.4, y - Math.sin(rotation + 1) * rr * 0.4, q(rr * 0.4), FIRE_CORE);
}

/** 像素椰子蛋（蛋形位图）。 */
const EGG_BITMAP: readonly string[] = [
  "..##..",
  ".####.",
  "######",
  "######",
  "######",
  ".####.",
];

/** 像素碎蛋壳（三角阶梯块）。 */
function pixelShard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string,
): void {
  const s = Math.max(CELL, q(size));
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(q(x - s / 2 - CELL), q(y - s - CELL), s + CELL * 2, s * 2 + CELL * 2);
  ctx.fillStyle = fill;
  ctx.fillRect(q(x - s / 2), q(y - s), s, s);
  ctx.fillRect(q(x - s / 2), q(y), s, s);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(q(x - s / 2), q(y - s / 2 - CELL2), s, CELL2);
}

/** 像素火焰翼（锯齿飞羽位图，flip = ±1 上下镜像）。 */
const WING_BITMAP: readonly string[] = [
  "..####..",
  ".######.",
  "########",
  "##.##.##",
  "#..##..#",
];

function pixelWing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  flip: number,
  fill: string,
  inner: string,
): void {
  const c = Math.max(CELL, q(cell));
  const rows = flip >= 0 ? WING_BITMAP : [...WING_BITMAP].reverse();
  pixelBitmap(ctx, x, y, rows, c, fill, inner);
}

/** 喷火龙「大」字爆炎位图。 */
const DA_BITMAP: readonly string[] = [
  "....#....",
  "....#....",
  "#########",
  "....#....",
  "...#.#...",
  "..#...#..",
  ".#.....#.",
  "#.......#",
];

/* ------------------------------------------------------------------ */
/* 火系 6 物种                                                         */
/* ------------------------------------------------------------------ */

/** 六尾：3 团像素狐火蛇形飘飞，命中绽放 3 瓣狐尾像素焰 + 点阵环。 */
const drawVulpixCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const travel = clamp01(t / 0.7);
  const y0 = anim.fromY - 24 * scale;
  const y1 = anim.toY - 18 * scale;
  for (let i = 0; i < 3; i += 1) {
    const p = clamp01(travel * 1.22 - i * 0.11);
    if (p <= 0.02 || p >= 0.99) continue;
    const bob = Math.sin(t * 11 + i * 2.1 + anim.seed * 0.013) * 8 * scale;
    pixelFlame(
      ctx,
      lerp(anim.fromX, anim.toX, p),
      lerp(y0, y1, p) + bob,
      (8 - i) * scale,
      Math.sin(t * 14 + i) > 0 ? 1 : -1,
      FIRE_ORANGE,
      FIRE_LIGHT,
      FIRE_CORE,
    );
  }
  const hit = clamp01((t - 0.62) / 0.38);
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 18 * scale;
    const reach = (8 + easeOut(hit) * 20) * scale;
    for (let i = 0; i < 3; i += 1) {
      const a = -Math.PI / 2 + (i - 1) * 0.82;
      pixelFlame(
        ctx,
        cx + Math.cos(a) * reach,
        cy + Math.sin(a) * reach + 8 * scale,
        (10 - hit * 4) * scale,
        i === 1 ? 0 : i === 0 ? -1 : 1,
        FIRE_ORANGE,
        FIRE_LIGHT,
        FIRE_CORE,
      );
    }
    if (hit < 0.8) {
      dotRing(ctx, cx, cy, (8 + hit * 24) * scale, 10, CELL, FIRE_LIGHT, hit * 2);
    }
  }
  ctx.restore();
};

const drawVulpixProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  pixelFlame(
    ctx,
    proj.x,
    proj.y + 8 * scale,
    8 * scale,
    Math.sin(timeSec * 14) > 0 ? 1 : -1,
    FIRE_ORANGE,
    FIRE_LIGHT,
    FIRE_CORE,
  );
  block(ctx, proj.x, proj.y - 16 * scale, q(4 * scale), FIRE_CORE);
  ctx.restore();
};

/** 卡蒂狗 / 风速狗：像素冲锋残影弧 + 三道阶梯爪击 + 十字闪星。 */
const drawGrowlitheCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const p = easeOut(clamp01(t / 0.55));
  const midX = (anim.fromX + anim.toX) / 2;
  const midY = (anim.fromY + anim.toY) / 2 - 38 * scale;
  const steps = 10;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const u = (i / steps) * p;
      const inv = 1 - u;
      const x = inv * inv * anim.fromX + 2 * inv * u * midX + u * u * anim.toX;
      const y =
        inv * inv * (anim.fromY - 16 * scale) +
        2 * inv * u * midY +
        u * u * (anim.toY - 18 * scale);
      const fade = 1 - clamp01((t - 0.6) / 0.4) * 0.6;
      const s = q(Math.max(CELL, (12 - i * 0.6) * scale * fade));
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, i % 3 === 0 ? FIRE_RED : FIRE_ORANGE, i % 2 === 0 ? FIRE_CORE : undefined);
      }
    }
  }
  if (t < 0.7) {
    pixelFlame(
      ctx,
      lerp(anim.fromX, anim.toX, p),
      lerp(anim.fromY - 16 * scale, anim.toY - 18 * scale, p) - Math.sin(p * Math.PI) * 30 * scale,
      10 * scale,
      0,
      FIRE_RED,
      FIRE_ORANGE,
      FIRE_CORE,
    );
  }
  const hit = clamp01((t - 0.32) / 0.55);
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 20 * scale;
    const reach = (14 + easeOut(hit) * 20) * scale;
    for (let i = 0; i < 3; i += 1) {
      const off = (i - 1) * 12 * scale;
      pixelArc(
        ctx,
        cx + off,
        cy,
        reach,
        -1.0,
        1.0,
        q((7 - hit * 3) * scale),
        i === 1 ? FIRE_ORANGE : FIRE_RED,
        FIRE_CORE,
      );
    }
    if (hit < 0.8) {
      crossStar(ctx, cx, cy, (10 + easeOut(hit) * 12) * scale, CELL, SUN_GOLD, WHITE);
    }
  }
  ctx.restore();
};

/** 小火龙 / 火恐龙 / 喷火龙：像素火花 → 阶梯火柱 → 天空「大」字像素爆炎 + 双层方环热浪。 */
const drawCharmanderCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const stage = anim.evolutionStage;
  const scale = stageScale(stage);
  ctx.save();
  if (stage <= 1) {
    const p = clamp01(t / 0.68);
    const hit = clamp01((t - 0.6) / 0.4);
    const cx = lerp(anim.fromX, anim.toX, p);
    const cy = lerp(anim.fromY - 20, anim.toY - 18, p) - Math.sin(p * Math.PI) * 14 * scale;
    if (p < 1) {
      for (let i = 0; i < 5; i += 1) {
        const a = hash01(anim.seed, i) * TAU + t * 9;
        const r = (6 + hash01(anim.seed, i + 7) * 9) * scale;
        block(
          ctx,
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          q((4 + (i % 2) * 4) * scale),
          i % 2 === 0 ? FIRE_ORANGE : FIRE_CORE,
        );
      }
      pixelFlame(ctx, cx, cy + 8 * scale, 9 * scale, Math.sin(t * 20) > 0 ? 1 : -1, FIRE_RED, FIRE_ORANGE, FIRE_CORE);
    }
    if (hit > 0) {
      squareFrame(ctx, anim.toX, anim.toY - 18, (8 + hit * 24) * scale, CELL, FIRE_ORANGE);
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * TAU + anim.seed * 0.01;
        const d = easeOut(hit) * 24 * scale;
        block(
          ctx,
          anim.toX + Math.cos(a) * d,
          anim.toY - 18 + Math.sin(a) * d,
          q(Math.max(CELL, 6 * scale * (1 - hit * 0.5))),
          FIRE_CORE,
        );
      }
    }
  } else if (stage === 2) {
    const head = clamp01(t / 0.42);
    const fade = 1 - clamp01((t - 0.72) / 0.28);
    const x0 = anim.fromX + 10 * scale;
    const y0 = anim.fromY - 26 * scale;
    const x1 = lerp(x0, anim.toX, head);
    const y1 = lerp(y0, anim.toY - 20 * scale, head);
    const pulse = 1 + Math.sin(t * 30 + anim.seed) * 0.08;
    const w = 8 * scale * pulse * fade;
    pixelBeam(ctx, x0, y0, x1, y1, w * 0.6, w, FIRE_RED, FIRE_CORE);
    pixelBeam(ctx, x0, y0, x1, y1, w * 0.4, w * 0.66, FIRE_ORANGE, FIRE_LIGHT);
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    for (let i = 1; i <= 5; i += 1) {
      const u = i / 6;
      const side = i % 2 === 0 ? 1 : -1;
      pixelFlame(
        ctx,
        lerp(x0, x1, u) + nx * w * 1.4 * side,
        lerp(y0, y1, u) + ny * w * 1.4 * side + 4 * scale,
        6 * scale * fade,
        i % 2 === 0 ? 1 : -1,
        FIRE_ORANGE,
        FIRE_LIGHT,
        FIRE_CORE,
      );
    }
    if (head >= 1) {
      squareFrame(ctx, anim.toX, anim.toY - 20 * scale, (12 + (1 - fade) * 16) * scale, CELL, FIRE_ORANGE);
    }
  } else {
    const grow = easeOut(clamp01(t / 0.3));
    const fade = 1 - clamp01((t - 0.78) / 0.22);
    const cx = anim.toX;
    const cy = anim.toY - 56 * scale;
    const cell = Math.max(CELL, q(4 * scale * (0.6 + grow * 0.4)));
    if (t < 0.34) {
      const up = clamp01(t / 0.3);
      const sy = anim.fromY - 30 * scale;
      pixelBeam(
        ctx,
        anim.fromX,
        sy,
        lerp(anim.fromX, cx, up),
        lerp(sy, cy, up),
        4 * scale,
        8 * scale * up,
        FIRE_ORANGE,
        FIRE_CORE,
      );
    }
    if (fade > 0.1) {
      pixelBitmap(ctx, cx, cy, DA_BITMAP, cell, FIRE_RED, FIRE_CORE);
    }
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + t * 3;
      pixelFlame(
        ctx,
        cx + Math.cos(a) * 34 * scale,
        cy + Math.sin(a) * 28 * scale,
        7 * scale * fade,
        Math.sin(t * 22 + i) > 0 ? 1 : -1,
        FIRE_ORANGE,
        FIRE_LIGHT,
        FIRE_CORE,
      );
    }
    for (let i = 0; i < 2; i += 1) {
      const rt = clamp01((t - 0.25 - i * 0.16) / 0.5);
      if (rt <= 0 || rt >= 1) continue;
      dotEllipseRing(
        ctx,
        cx,
        anim.toY - 6,
        (14 + rt * 52) * scale,
        (6 + rt * 18) * scale,
        14,
        CELL,
        i === 0 ? FIRE_ORANGE : FIRE_LIGHT,
        rt * 2,
      );
    }
  }
  ctx.restore();
};

const drawCharmanderProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const stage = proj.evolutionStage ?? 1;
  const scale = stageScale(stage);
  ctx.save();
  if (stage <= 1) {
    for (let i = 0; i < 4; i += 1) {
      const a = timeSec * 12 + (i / 4) * TAU;
      block(ctx, proj.x + Math.cos(a) * 8, proj.y + Math.sin(a) * 8, CELL, i % 2 === 0 ? FIRE_ORANGE : FIRE_CORE);
    }
    block(ctx, proj.x, proj.y, q(8 * scale), FIRE_RED, FIRE_CORE);
  } else {
    const size = stage >= 3 ? 13 : 10;
    pixelFlame(
      ctx,
      proj.x,
      proj.y + size * scale,
      size * scale,
      Math.sin(timeSec * 16) > 0 ? 1 : -1,
      FIRE_RED,
      FIRE_ORANGE,
      FIRE_CORE,
    );
    block(ctx, proj.x, proj.y + size * scale * 0.4, q(6 * scale), FIRE_CORE);
  }
  ctx.restore();
};

/** 鸭嘴火兽 / 鸭嘴炎兽：抛射像素熔岩球，落地溅出岩浆像素块与点阵环。 */
const drawMagmarCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const p = clamp01(t / 0.62);
  const hit = clamp01((t - 0.58) / 0.42);
  const startY = anim.fromY - 30 * scale;
  const endY = anim.toY - 12 * scale;
  if (p < 1) {
    for (let i = 1; i <= 3; i += 1) {
      const tp = clamp01(p - i * 0.09);
      block(
        ctx,
        lerp(anim.fromX, anim.toX, tp),
        lerp(startY, endY, tp) - Math.sin(tp * Math.PI) * 56 * scale - i * 4,
        q((8 - i * 1.5) * scale),
        "#78716C",
      );
    }
    pixelLavaBall(
      ctx,
      lerp(anim.fromX, anim.toX, p),
      lerp(startY, endY, p) - Math.sin(p * Math.PI) * 56 * scale,
      12 * scale,
      t * 9 + anim.seed * 0.01,
    );
  }
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 10 * scale;
    const grow = easeOut(hit);
    pixelDisc(ctx, cx, cy + 6 * scale, (16 + grow * 20) * scale, (6 + grow * 6) * scale, "#9A3412", FIRE_ORANGE);
    for (let i = 0; i < 7; i += 1) {
      const a = -Math.PI * (0.1 + 0.8 * hash01(anim.seed, i + 3));
      const d = (12 + grow * (26 + hash01(anim.seed, i + 11) * 16)) * scale;
      block(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d + hit * hit * 22 * scale,
        q(Math.max(CELL, (8 - hit * 4) * scale)),
        i % 2 === 0 ? FIRE_ORANGE : SUN_GOLD,
        i % 2 === 0 ? FIRE_CORE : undefined,
      );
    }
    if (hit < 0.8) {
      dotRing(ctx, cx, cy, (10 + hit * 34) * scale, 12, CELL, FIRE_RED, hit * 2);
    }
  }
  ctx.restore();
};

const drawMagmarProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  block(ctx, proj.x, proj.y, q(6 * scale), "#78716C");
  pixelLavaBall(ctx, proj.x, proj.y, 9 * scale, timeSec * 10);
  ctx.restore();
};

/** 火焰鸟：像素火焰双翼横向扫荡 + 飞羽火星方块拖尾。 */
const drawMoltresCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const sweep = easeInOut(clamp01(t / 0.72));
  const fade = 1 - clamp01((t - 0.74) / 0.26);
  const dir = anim.toX >= anim.fromX ? 1 : -1;
  const endX = anim.toX + dir * 26 * scale;
  const cx = lerp(anim.fromX, endX, sweep);
  const cy = anim.toY - 30 * scale - Math.sin(sweep * Math.PI) * 12 * scale;
  for (let i = 0; i < 8; i += 1) {
    const lag = clamp01(sweep - 0.06 - i * 0.05);
    if (lag <= 0) continue;
    pixelFlame(
      ctx,
      lerp(anim.fromX, endX, lag),
      anim.toY - 30 * scale + (hash01(anim.seed, i) - 0.5) * 60 * scale - Math.sin(lag * Math.PI) * 12 * scale,
      Math.max(CELL, (7 - i * 0.5) * scale * fade),
      i % 2 === 0 ? 1 : -1,
      i % 2 === 0 ? FIRE_ORANGE : FIRE_RED,
      FIRE_LIGHT,
      FIRE_CORE,
    );
  }
  if (fade > 0.1) {
    const flap = Math.sin(t * 18) > 0 ? 1 : -1;
    pixelWing(ctx, cx, cy - 16 * scale * flap, q(6 * scale), 1, FIRE_RED, FIRE_ORANGE);
    pixelWing(ctx, cx, cy + 16 * scale * flap, q(6 * scale), -1, FIRE_ORANGE, FIRE_CORE);
    block(ctx, cx, cy, q(10 * scale), FIRE_CORE);
  }
  const hit = clamp01((t - 0.62) / 0.38);
  if (hit > 0) {
    if (hit < 0.8) {
      dotEllipseRing(
        ctx,
        anim.toX,
        anim.toY - 8,
        (18 + hit * 50) * scale,
        (8 + hit * 18) * scale,
        16,
        CELL,
        FIRE_ORANGE,
        hit * 2,
      );
    }
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI * (0.15 + 0.7 * (i / 4));
      const d = (16 + easeOut(hit) * 30) * scale;
      pixelFlame(
        ctx,
        anim.toX + Math.cos(a) * d,
        anim.toY - 12 + Math.sin(a) * d * 0.8,
        Math.max(CELL, (9 - hit * 4) * scale),
        i % 2 === 0 ? 1 : -1,
        FIRE_ORANGE,
        FIRE_LIGHT,
        FIRE_CORE,
      );
    }
  }
  ctx.restore();
};

const drawMoltresProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  ctx.save();
  const flap = Math.sin(timeSec * 20) > 0 ? 1 : -1;
  pixelWing(ctx, proj.x, proj.y - 8 * flap, CELL, 1, FIRE_RED, FIRE_ORANGE);
  pixelWing(ctx, proj.x, proj.y + 8 * flap, CELL, -1, FIRE_ORANGE, FIRE_CORE);
  block(ctx, proj.x, proj.y, q(8), FIRE_CORE);
  ctx.restore();
};

/** 戴鲁比 / 黑鲁加：阶梯方环恶之波动 + 紫橙像素爆点。 */
const drawHoundourCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const cx = anim.toX;
  const cy = anim.toY - 22 * scale;
  const rings = anim.evolutionStage >= 2 ? 3 : 2;
  for (let i = 0; i < rings; i += 1) {
    const p = clamp01(t * 1.4 - i * 0.22);
    if (p <= 0 || p >= 1) continue;
    squareFrame(ctx, cx, cy, (10 + p * 36) * scale, CELL, i % 2 === 0 ? DARK_PURPLE : FIRE_RED);
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + t * 5;
    const d = (12 + t * 28) * scale;
    block(
      ctx,
      cx + Math.cos(a) * d,
      cy + Math.sin(a) * d * 0.65,
      q(8 * scale),
      i % 2 === 0 ? FIRE_ORANGE : DARK_VIOLET,
      i % 2 === 0 ? FIRE_CORE : WHITE,
    );
  }
  if (t < 0.85) {
    crossStar(ctx, cx, cy, q((8 + t * 10) * scale), CELL, DARK_VIOLET, WHITE);
  }
  ctx.restore();
};

const drawHoundourProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  ctx.save();
  const sz = q(12 + Math.sin(timeSec * 18) * 4);
  block(ctx, proj.x, proj.y, sz, DARK_PURPLE, FIRE_RED);
  block(ctx, proj.x, proj.y, q(sz * 0.4), FIRE_CORE);
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* 水系 6 物种                                                         */
/* ------------------------------------------------------------------ */

/** 鲤鱼王：像素小水花；暴鲤龙：粗大螺旋像素破坏水炮。 */
const drawMagikarpCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const stage = anim.evolutionStage;
  const scale = stageScale(stage);
  ctx.save();
  if (stage <= 1) {
    const cx = anim.toX;
    const cy = anim.toY - 6;
    const up = clamp01(t / 0.5);
    const fall = clamp01((t - 0.5) / 0.5);
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + (i - 2) * 0.42;
      const dist = (10 + up * 26) * (1 - fall * 0.4);
      pixelDroplet(
        ctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * (1 - fall * 0.9),
        q(Math.max(CELL, (6 - Math.abs(i - 2)) * (1 - fall * 0.35))),
        WATER_LIGHT,
        WATER_MIST,
      );
    }
    dotEllipseRing(ctx, cx, cy + 4, 8 + t * 26, 3 + t * 8, 12, CELL, WATER_LIGHT, t * 2);
    if (t < 0.6) {
      dotEllipseRing(ctx, cx, cy + 4, 4 + t * 16, 2 + t * 5, 8, CELL2, WHITE, -t * 2);
    }
  } else {
    const head = clamp01(t / 0.4);
    const fade = 1 - clamp01((t - 0.76) / 0.24);
    const x0 = anim.fromX + 12 * scale;
    const y0 = anim.fromY - 34 * scale;
    const x1 = lerp(x0, anim.toX, head);
    const y1 = lerp(y0, anim.toY - 20 * scale, head);
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    const w = 10 * scale * (1 + Math.sin(t * 28 + anim.seed) * 0.07) * fade;
    pixelBeam(ctx, x0, y0, x1, y1, w * 0.45, w, WATER_DEEP, WATER_MIST);
    pixelBeam(ctx, x0, y0, x1, y1, w * 0.3, w * 0.7, WATER_BLUE, WATER_LIGHT);
    // 螺旋：沿光束两侧交替的白色像素块
    const segs = 14;
    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      if (u > head) break;
      const amp = Math.sin(u * Math.PI * 5 - t * 22) * w * 1.3;
      block(ctx, lerp(x0, x1, u) + nx * amp, lerp(y0, y1, u) + ny * amp, q(4 * scale * fade), WHITE);
    }
    for (let i = 1; i <= 3; i += 1) {
      const u = ((i / 4) + t * 1.6) % 1;
      if (u > head) continue;
      squareFrame(ctx, lerp(x0, x1, u), lerp(y0, y1, u), q(w * 1.3), CELL, WATER_LIGHT);
    }
    if (head >= 1) {
      const hit = clamp01((t - 0.38) / 0.62);
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * TAU + anim.seed * 0.01;
        const d = (14 + easeOut(hit) * 34) * scale;
        pixelDroplet(
          ctx,
          anim.toX + Math.cos(a) * d,
          anim.toY - 20 * scale + Math.sin(a) * d * 0.7,
          q(Math.max(CELL, (7 - hit * 3) * scale)),
          i % 2 === 0 ? WATER_LIGHT : WATER_BLUE,
          WATER_MIST,
        );
      }
      if (hit < 0.8) {
        dotRing(ctx, anim.toX, anim.toY - 20 * scale, (12 + hit * 40) * scale, 14, CELL, WATER_MIST, hit * 2);
      }
    }
  }
  ctx.restore();
};

/** 可达鸭 / 哥达鸭：摇晃像素水泡弹，命中炸开像素水花。 */
const drawPsyduckCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const p = clamp01(t / 0.66);
  const hit = clamp01((t - 0.6) / 0.4);
  if (p < 1) {
    pixelBubble(
      ctx,
      lerp(anim.fromX, anim.toX, p),
      lerp(anim.fromY - 24 * scale, anim.toY - 18 * scale, p) + Math.sin(p * Math.PI * 3) * 8 * scale,
      q((12 + Math.sin(t * 20) * 4) * scale),
      WATER_LIGHT,
      Math.sin(t * 16 + anim.seed) > 0 ? 1 : -1,
    );
  }
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 18 * scale;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.3;
      const d = (8 + easeOut(hit) * 22) * scale;
      pixelDroplet(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d,
        q(Math.max(CELL, (6 - hit * 2) * scale)),
        WATER_LIGHT,
        WATER_MIST,
      );
    }
    if (hit < 0.8) {
      dotRing(ctx, cx, cy, (8 + hit * 24) * scale, 12, CELL, WHITE, hit * 2);
    }
  }
  ctx.restore();
};

const drawPsyduckProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  pixelBubble(
    ctx,
    proj.x,
    proj.y + Math.sin(timeSec * 13) * 4,
    q(12 * scale),
    WATER_LIGHT,
    Math.sin(timeSec * 15) > 0 ? 1 : -1,
  );
  ctx.restore();
};

/** 杰尼龟 / 卡咪龟 / 水箭龟：细像素水枪 → 双圈方环水波 → 肩炮双束像素加农水炮 + 白色水雾。 */
const drawSquirtleCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const stage = anim.evolutionStage;
  const scale = stageScale(stage);
  ctx.save();
  if (stage <= 1) {
    const head = clamp01(t / 0.45);
    const fade = 1 - clamp01((t - 0.7) / 0.3);
    const x0 = anim.fromX + 8;
    const y0 = anim.fromY - 22;
    const x1 = lerp(x0, anim.toX, head);
    const y1 = lerp(y0, anim.toY - 18, head);
    pixelBeam(ctx, x0, y0, x1, y1, 3, 4.5, WATER_BLUE, WHITE);
    if (head >= 1) {
      squareFrame(ctx, anim.toX, anim.toY - 18, q(8 + (1 - fade) * 18), CELL, WATER_LIGHT);
    }
  } else if (stage === 2) {
    for (let i = 0; i < 2; i += 1) {
      const p = clamp01((t - i * 0.16) / 0.62);
      if (p <= 0 || p >= 1) continue;
      squareFrame(
        ctx,
        lerp(anim.fromX, anim.toX, p),
        lerp(anim.fromY - 22 * scale, anim.toY - 18 * scale, p),
        q((10 + p * 14) * scale),
        CELL,
        i === 0 ? WATER_BLUE : WATER_LIGHT,
      );
    }
    const hit = clamp01((t - 0.5) / 0.5);
    if (hit > 0) {
      squareFrame(ctx, anim.toX, anim.toY - 18, q((10 + hit * 32) * scale), CELL, WATER_LIGHT);
      squareFrame(ctx, anim.toX, anim.toY - 18, q((4 + hit * 18) * scale), CELL2, WHITE);
    }
  } else {
    const head = clamp01(t / 0.36);
    const fade = 1 - clamp01((t - 0.78) / 0.22);
    const pulse = 1 + Math.sin(t * 32 + anim.seed) * 0.06;
    for (const side of [-1, 1]) {
      const sx = anim.fromX + 6 * scale;
      const sy = anim.fromY - 34 * scale + side * 11 * scale;
      const ex = lerp(sx, anim.toX, head);
      const ey = lerp(sy, anim.toY - 20 * scale, head) + side * 5 * scale * (1 - head);
      const w = 9 * scale * pulse * fade;
      pixelBeam(ctx, sx, sy, ex, ey, w * 0.55, w, WATER_BLUE, WATER_MIST);
      squareFrame(ctx, sx, sy, q((8 + (1 - fade) * 4) * scale), CELL, WHITE);
    }
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + t * 2 + anim.seed * 0.01;
      const d = (16 + easeOut(head) * 18) * scale;
      block(
        ctx,
        anim.toX + Math.cos(a) * d,
        anim.toY - 16 * scale + Math.sin(a) * d * 0.6,
        q(Math.max(CELL, (8 - (1 - fade) * 3) * scale)),
        WHITE,
        WATER_MIST,
      );
    }
    if (head >= 1) {
      dotEllipseRing(
        ctx,
        anim.toX,
        anim.toY - 8,
        (18 + (1 - fade) * 40) * scale,
        (8 + (1 - fade) * 14) * scale,
        16,
        CELL,
        WATER_LIGHT,
        t * 2,
      );
    }
  }
  ctx.restore();
};

const drawSquirtleProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const stage = proj.evolutionStage ?? 1;
  const scale = stageScale(stage);
  ctx.save();
  pixelDroplet(
    ctx,
    proj.x,
    proj.y,
    q((stage >= 3 ? 10 : stage === 2 ? 8 : 7) * scale),
    WATER_BLUE,
    WATER_MIST,
  );
  if (stage >= 2) {
    squareFrame(ctx, proj.x, proj.y, q((13 + Math.sin(timeSec * 12) * 2) * scale), CELL, WATER_LIGHT);
  }
  block(ctx, proj.x, proj.y - 16 * scale, CELL, WHITE);
  ctx.restore();
};

/** 拉普拉斯：阶梯锯齿像素冰棱光束 + 目标脚下像素冰晶与雪花。 */
const drawLaprasCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const head = clamp01(t / 0.42);
  const fade = 1 - clamp01((t - 0.76) / 0.24);
  const x0 = anim.fromX + 8 * scale;
  const y0 = anim.fromY - 30 * scale;
  const x1 = lerp(x0, anim.toX, head);
  const y1 = lerp(y0, anim.toY - 18 * scale, head);
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len;
  const ny = (x1 - x0) / len;
  const segs = 7;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      if (u > head) break;
      const jitter = i === 0 || i === segs ? 0 : (i % 2 === 0 ? 1 : -1) * (6 + hash01(anim.seed, i) * 5) * scale;
      const x = lerp(x0, x1, u) + nx * jitter;
      const y = lerp(y0, y1, u) + ny * jitter;
      const s = q(Math.max(CELL, 9 * scale * fade));
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, ICE_BLUE, ICE_PALE);
      }
    }
  }
  for (let i = 1; i < segs; i += 1) {
    const u = i / segs;
    if (u > head) break;
    const jitter = (i % 2 === 0 ? 1 : -1) * (6 + hash01(anim.seed, i) * 5) * scale;
    crossStar(
      ctx,
      lerp(x0, x1, u) + nx * (jitter + 10 * scale),
      lerp(y0, y1, u) + ny * (jitter + 10 * scale),
      q(4 * scale * fade),
      CELL2,
      WHITE,
      ICE_PALE,
    );
  }
  const hit = clamp01((t - 0.34) / 0.66);
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 4;
    const r = (14 + easeOut(hit) * 30) * scale;
    pixelDisc(ctx, cx, cy, r, r * 0.45, ICE_BLUE, ICE_PALE);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + hit * 0.8;
      block(ctx, cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 0.55, q(4 * scale), WHITE);
    }
    pixelSnowflake(ctx, cx, cy - 26 * scale, (9 + hit * 7) * scale, WHITE);
  }
  ctx.restore();
};

const drawLaprasProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  block(ctx, proj.x, proj.y, q(12 * scale), ICE_BLUE, WHITE);
  block(ctx, proj.x, proj.y, q(6 * scale), WHITE);
  block(ctx, proj.x + Math.sin(timeSec * 10) * 8, proj.y - 8, CELL, ICE_PALE);
  ctx.restore();
};

/** 急冻鸟：多枚像素雪花冰晶旋转飞掠横道 + 寒雾方环扩散。 */
const drawArticunoCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const fade = 1 - clamp01((t - 0.8) / 0.2);
  const overshoot = (anim.toX >= anim.fromX ? 30 : -30) * scale;
  for (let i = 0; i < 7; i += 1) {
    const p = clamp01(t * 1.25 - i * 0.07);
    if (p <= 0 || p >= 1) continue;
    const lane = (hash01(anim.seed, i) - 0.5) * 56 * scale;
    pixelSnowflake(
      ctx,
      lerp(anim.fromX, anim.toX + overshoot, p),
      lerp(anim.fromY - 26 * scale, anim.toY - 20 * scale, p) + lane,
      (8 + hash01(anim.seed, i + 20) * 5) * scale * fade,
      i % 2 === 0 ? WHITE : ICE_PALE,
    );
  }
  for (let i = 0; i < 2; i += 1) {
    const rt = clamp01((t - 0.2 - i * 0.2) / 0.6);
    if (rt <= 0 || rt >= 1) continue;
    squareFrame(
      ctx,
      anim.toX,
      anim.toY - 18 * scale,
      q((12 + rt * 40) * scale),
      CELL,
      i === 0 ? ICE_PALE : WHITE,
    );
  }
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * TAU + t * 1.6;
    const d = (20 + easeOut(t) * 16) * scale;
    block(
      ctx,
      anim.toX + Math.cos(a) * d,
      anim.toY - 14 * scale + Math.sin(a) * d * 0.5,
      q(Math.max(CELL, 8 * scale * fade)),
      "#F0F9FF",
      WHITE,
    );
  }
  ctx.restore();
};

const drawArticunoProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  pixelSnowflake(ctx, proj.x, proj.y, 9 * scale, WHITE);
  squareFrame(ctx, proj.x, proj.y, q((13 + Math.sin(timeSec * 14) * 2) * scale), CELL2, ICE_PALE);
  block(ctx, proj.x, proj.y - 16 * scale, CELL, WHITE);
  ctx.restore();
};

/** 海星星 / 宝石海星：像素宝石棱镜光束 + 十字星爆。 */
const drawStaryuCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const fx = anim.fromX;
  const fy = anim.fromY - 22 * scale;
  const tx = anim.toX;
  const ty = anim.toY - 22 * scale;
  const segs = 12;
  const head = clamp01(t * 1.5);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= segs; i += 1) {
      const f = i / segs;
      if (f > head) continue;
      const x = lerp(fx, tx, f);
      const y = lerp(fy, ty, f);
      const s = q(8 * scale);
      if (pass === 0) {
        block(ctx, x, y, s, OUTLINE);
      } else {
        block(ctx, x, y, s, i % 2 === 0 ? "#38BDF8" : "#F472B6", i % 2 === 0 ? WHITE : "#E0F2FE");
      }
    }
  }
  if (t > 0.25) {
    const sp = q((8 + t * 18) * scale);
    crossStar(ctx, tx, ty, sp, CELL, WATER_MIST, WHITE);
    squareFrame(ctx, tx, ty, q(sp * 0.8), CELL2, "#38BDF8");
  }
  ctx.restore();
};

const drawStaryuProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  ctx.save();
  const flicker = Math.floor(Math.abs(timeSec) * 12) % 2 === 0;
  block(ctx, proj.x, proj.y, q(12), flicker ? "#38BDF8" : "#F472B6", WHITE);
  crossStar(ctx, proj.x, proj.y, q(10), CELL2, WHITE, "#E0F2FE");
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* 草系 6 物种                                                         */
/* ------------------------------------------------------------------ */

/** 走路草 / 臭臭花 / 霸王花：翠绿像素孢子飘飞，命中飘出像素绿叶。 */
const drawOddishCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const hit = clamp01((t - 0.58) / 0.42);
  if (hit < 1) {
    for (let i = 0; i < 4; i += 1) {
      const p = clamp01(t / 0.62 - i * 0.08);
      if (p <= 0 || p >= 1) continue;
      pixelSpore(
        ctx,
        lerp(anim.fromX, anim.toX, p),
        lerp(anim.fromY - 22 * scale, anim.toY - 18 * scale, p) +
          Math.sin(p * Math.PI * 2 + i * 1.7 + anim.seed) * 9 * scale,
        q((8 + (i % 2) * 4) * scale),
        GRASS_LIGHT,
        GRASS_DEEP,
      );
    }
  }
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 18 * scale;
    if (hit < 0.8) {
      dotRing(ctx, cx, cy, (8 + hit * 26) * scale, 12, CELL, GRASS_LIGHT, hit * 2);
    }
    for (let i = 0; i < 3; i += 1) {
      const a = -Math.PI / 2 + (i - 1) * 0.9;
      const d = (12 + easeOut(hit) * 26) * scale;
      pixelLeaf(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d - hit * 10 * scale,
        q(5 * scale),
        i === 1 ? 1 : -1,
        GRASS_GREEN,
        GRASS_LIGHT,
      );
    }
  }
  ctx.restore();
};

const drawOddishProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  pixelSpore(
    ctx,
    proj.x,
    proj.y + Math.sin(timeSec * 9) * 4,
    q(10 * scale),
    GRASS_LIGHT,
    GRASS_DEEP,
  );
  ctx.restore();
};

/** 喇叭芽 / 口呆花 / 大食花：旋转像素镰叶飞镖（带绿色切风尾迹）。 */
const drawBellsproutCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const hit = clamp01((t - 0.55) / 0.45);
  if (hit < 1) {
    const dirAngle = Math.atan2(anim.toY - anim.fromY, anim.toX - anim.fromX);
    for (let i = 0; i < 3; i += 1) {
      const p = clamp01(t / 0.6 - i * 0.1);
      if (p <= 0 || p >= 1) continue;
      const x = lerp(anim.fromX, anim.toX, p);
      const y =
        lerp(anim.fromY - 24 * scale, anim.toY - 18 * scale, p) -
        Math.sin(p * Math.PI) * 16 * scale +
        (i - 1) * 7 * scale;
      steppedLine(
        ctx,
        x - Math.cos(dirAngle) * 30 * scale,
        y - Math.sin(dirAngle) * 30 * scale,
        x,
        y,
        q(4 * scale),
        GRASS_LIGHT,
      );
      pixelSickle(
        ctx,
        x,
        y,
        q(5 * scale),
        Math.sin(t * 22 + i * 2) > 0 ? 1 : -1,
        GRASS_GREEN,
      );
    }
  }
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 20 * scale;
    for (let i = 0; i < 2; i += 1) {
      const a = i === 0 ? 0.7 : -0.7;
      const len = (22 + easeOut(hit) * 18) * scale;
      const dx = Math.cos(a) * len;
      const dy = Math.sin(a) * len;
      steppedLine(
        ctx,
        cx - dx,
        cy - dy,
        cx + dx,
        cy + dy,
        q(Math.max(CELL, (6 - hit * 3) * scale)),
        i === 0 ? GRASS_LIGHT : GRASS_GREEN,
        LEAF_LIME,
      );
    }
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * TAU + 0.6;
      const d = easeOut(hit) * 30 * scale;
      pixelLeaf(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d,
        q(4 * scale),
        i % 2 === 0 ? 1 : -1,
        GRASS_GREEN,
        GRASS_LIGHT,
      );
    }
  }
  ctx.restore();
};

const drawBellsproutProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
  ctx.save();
  steppedLine(
    ctx,
    proj.x - Math.cos(angle) * 24 * scale,
    proj.y - Math.sin(angle) * 24 * scale,
    proj.x,
    proj.y,
    q(4 * scale),
    GRASS_LIGHT,
  );
  pixelSickle(ctx, proj.x, proj.y, q(5 * scale), Math.sin(timeSec * 24) > 0 ? 1 : -1, GRASS_GREEN);
  ctx.restore();
};

/** 妙蛙种子 / 妙蛙草 / 妙蛙花：像素藤鞭 → 旋转叶浪 → 聚光蓄能粗壮金绿像素日光束。 */
const drawBulbasaurCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const stage = anim.evolutionStage;
  const scale = stageScale(stage);
  ctx.save();
  if (stage <= 1) {
    const reach = easeOut(clamp01(t / 0.45));
    const fade = 1 - clamp01((t - 0.62) / 0.38);
    const midX = (anim.fromX + anim.toX) / 2;
    const midY = Math.min(anim.fromY, anim.toY) - 46 * scale;
    const endX = lerp(anim.fromX, anim.toX, reach);
    const endY = lerp(anim.fromY - 22, anim.toY - 18, reach) - Math.sin(reach * Math.PI) * 10;
    const steps = 12;
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i <= steps; i += 1) {
        const u = (i / steps) * reach;
        const inv = 1 - u;
        const x = inv * inv * anim.fromX + 2 * inv * u * midX + u * u * endX;
        const y = inv * inv * (anim.fromY - 22) + 2 * inv * u * midY + u * u * endY;
        const s = q(Math.max(CELL, 7 * fade));
        if (pass === 0) {
          block(ctx, x, y, s, OUTLINE);
        } else {
          block(ctx, x, y, s, i % 2 === 0 ? GRASS_DEEP : GRASS_GREEN, GRASS_LIGHT);
        }
      }
    }
    for (let i = 2; i <= steps; i += 3) {
      const u = (i / steps) * reach;
      if (u <= 0) continue;
      const inv = 1 - u;
      const x = inv * inv * anim.fromX + 2 * inv * u * midX + u * u * endX;
      const y = inv * inv * (anim.fromY - 22) + 2 * inv * u * midY + u * u * endY;
      pixelLeaf(ctx, x, y - 8, q(4), i % 2 === 0 ? 1 : -1, GRASS_GREEN, GRASS_LIGHT);
    }
    if (reach >= 1) {
      squareFrame(ctx, anim.toX, anim.toY - 18, q(8 + (1 - fade) * 18), CELL, GRASS_LIGHT);
    }
  } else if (stage === 2) {
    const p = clamp01(t / 0.7);
    const fade = 1 - clamp01((t - 0.72) / 0.28);
    const cx = lerp(anim.fromX, anim.toX, p);
    const cy = lerp(anim.fromY - 22 * scale, anim.toY - 18 * scale, p);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + t * 14 + anim.seed * 0.01;
      const r = (16 + (i % 2) * 8) * scale;
      pixelLeaf(
        ctx,
        cx + Math.cos(a) * r,
        cy + Math.sin(a) * r * 0.8,
        q(5 * scale),
        i % 2 === 0 ? 1 : -1,
        i % 2 === 0 ? GRASS_GREEN : GRASS_LIGHT,
        LEAF_LIME,
      );
    }
    if (fade > 0.1) {
      dotRing(ctx, cx, cy, 20 * scale, 12, CELL, GRASS_LIGHT, t * 4);
    }
    if (p >= 1) {
      squareFrame(ctx, anim.toX, anim.toY - 18 * scale, q((10 + (1 - fade) * 26) * scale), CELL, GRASS_GREEN);
    }
  } else {
    const charge = clamp01(t / 0.3);
    const beam = clamp01((t - 0.24) / 0.22);
    const fade = 1 - clamp01((t - 0.8) / 0.2);
    const sx = anim.fromX + 6 * scale;
    const sy = anim.fromY - 40 * scale;
    if (t < 0.4) {
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * TAU + t * 8;
        const d = (36 - charge * 28) * scale;
        crossStar(
          ctx,
          sx + Math.cos(a) * d,
          sy + Math.sin(a) * d * 0.8,
          q(4 * scale * (0.5 + charge)),
          CELL2,
          i % 2 === 0 ? SUN_GOLD : GRASS_LIGHT,
          WHITE,
        );
      }
      block(ctx, sx, sy, q((8 + charge * 12) * scale), SUN_GOLD, WHITE);
    }
    if (beam > 0) {
      const ex = lerp(sx, anim.toX, beam);
      const ey = lerp(sy, anim.toY - 20 * scale, beam);
      const w = 14 * scale * (1 + Math.sin(t * 30) * 0.06) * fade;
      pixelBeam(ctx, sx, sy, ex, ey, w * 0.4, w, GRASS_DEEP, "#FEF9C3");
      pixelBeam(ctx, sx, sy, ex, ey, w * 0.28, w * 0.72, LEAF_LIME, SUN_GOLD);
      if (beam >= 1) {
        const hit = clamp01((t - 0.46) / 0.54);
        if (hit < 0.85) {
          dotRing(ctx, anim.toX, anim.toY - 20 * scale, (14 + hit * 42) * scale, 14, CELL, SUN_GOLD, hit * 2);
        }
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * TAU + hit * 2;
          const d = easeOut(hit) * 36 * scale;
          pixelLeaf(
            ctx,
            anim.toX + Math.cos(a) * d,
            anim.toY - 20 * scale + Math.sin(a) * d * 0.7,
            q(5 * scale),
            i % 2 === 0 ? 1 : -1,
            GRASS_LIGHT,
            LEAF_LIME,
          );
        }
      }
    }
  }
  ctx.restore();
};

const drawBulbasaurProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const stage = proj.evolutionStage ?? 1;
  const scale = stageScale(stage);
  ctx.save();
  if (stage >= 3) {
    block(ctx, proj.x, proj.y, q(14 * scale), SUN_GOLD, WHITE);
    squareFrame(ctx, proj.x, proj.y, q(16 * scale), CELL2, LEAF_LIME);
  } else {
    pixelLeaf(ctx, proj.x, proj.y, q(6 * scale), Math.sin(timeSec * 18) > 0 ? 1 : -1, GRASS_GREEN, GRASS_LIGHT);
    pixelLeaf(ctx, proj.x, proj.y - 10 * scale, q(4 * scale), Math.sin(timeSec * 18) > 0 ? -1 : 1, GRASS_LIGHT, LEAF_LIME);
  }
  ctx.restore();
};

/** 椰蛋树：弧线抛射像素椰子蛋，命中碎裂像素蛋壳与黄绿方环冲击波。 */
const drawExeggutorCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const p = clamp01(t / 0.64);
  const hit = clamp01((t - 0.6) / 0.4);
  if (p < 1) {
    pixelBitmap(
      ctx,
      lerp(anim.fromX, anim.toX, p),
      lerp(anim.fromY - 40 * scale, anim.toY - 16 * scale, p) - Math.sin(p * Math.PI) * 64 * scale,
      EGG_BITMAP,
      q(4 * scale),
      "#FEF3C7",
      "#FDE68A",
    );
  }
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 16 * scale;
    if (hit < 0.85) {
      dotEllipseRing(
        ctx,
        cx,
        cy + 8 * scale,
        (16 + hit * 50) * scale,
        (8 + hit * 20) * scale,
        16,
        CELL,
        LEAF_LIME,
        hit * 2,
      );
      squareFrame(ctx, cx, cy, q((10 + hit * 34) * scale), CELL, SUN_GOLD);
    }
    block(ctx, cx, cy, q((14 + easeOut(hit) * 6) * scale * (1 - hit * 0.4)), "#FACC15", WHITE);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.4;
      const d = (14 + easeOut(hit) * (30 + hash01(anim.seed, i) * 12)) * scale;
      pixelShard(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d * 0.8 + hit * hit * 16 * scale,
        q(5 * scale),
        i % 2 === 0 ? "#FEF3C7" : "#FDE68A",
      );
    }
  }
  ctx.restore();
};

const drawExeggutorProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  ctx.save();
  pixelBitmap(ctx, proj.x, proj.y, EGG_BITMAP, q(3 * scale), "#FEF3C7", "#FDE68A");
  block(ctx, proj.x, proj.y, CELL, Math.sin(timeSec * 10) > 0 ? "#A16207" : "#FEF3C7");
  ctx.restore();
};

/** 时拉比：彩虹像素叶群螺旋飞舞 + 灵动点阵星环。 */
const drawCelebiCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const travel = clamp01(t / 0.72);
  for (let i = 0; i < 6; i += 1) {
    const p = clamp01(travel * 1.15 - i * 0.05);
    if (p <= 0 || p >= 1) continue;
    const spiral = Math.sin(p * Math.PI * 3 + i * 1.05 + anim.seed * 0.01) * 22 * scale;
    const x = lerp(anim.fromX, anim.toX, p);
    const y = lerp(anim.fromY - 26 * scale, anim.toY - 20 * scale, p) + spiral;
    pixelLeaf(
      ctx,
      x,
      y,
      q(5 * scale),
      i % 2 === 0 ? 1 : -1,
      RAINBOW[i % RAINBOW.length],
      WHITE,
    );
    crossStar(ctx, x + 10 * scale, y - 10 * scale, q(4 * scale), CELL2, WHITE, RAINBOW[(i + 2) % RAINBOW.length]);
  }
  const hit = clamp01((t - 0.55) / 0.45);
  if (hit > 0) {
    const cx = anim.toX;
    const cy = anim.toY - 20 * scale;
    for (let i = 0; i < 2; i += 1) {
      const rt = clamp01(hit - i * 0.2);
      if (rt <= 0 || rt >= 1) continue;
      dotRing(
        ctx,
        cx,
        cy,
        (12 + rt * 44) * scale,
        14,
        CELL,
        RAINBOW[(i * 2 + 2) % RAINBOW.length],
        rt * 2,
      );
    }
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + hit * 3;
      const d = (10 + easeOut(hit) * 34) * scale;
      crossStar(
        ctx,
        cx + Math.cos(a) * d,
        cy + Math.sin(a) * d * 0.8,
        q(Math.max(CELL, (7 - hit * 3) * scale)),
        CELL2,
        RAINBOW[i % RAINBOW.length],
        WHITE,
      );
    }
  }
  ctx.restore();
};

const drawCelebiProjectile: SkillProjectileRenderer = (ctx, proj, timeSec) => {
  const scale = stageScale(proj.evolutionStage ?? 1);
  const colorIndex = Math.floor(Math.abs(timeSec) * 8) % RAINBOW.length;
  ctx.save();
  pixelLeaf(
    ctx,
    proj.x,
    proj.y,
    q(6 * scale),
    Math.sin(timeSec * 14) > 0 ? 1 : -1,
    RAINBOW[colorIndex],
    WHITE,
  );
  crossStar(ctx, proj.x + 10 * scale, proj.y - 10 * scale, q(4 * scale), CELL2, WHITE, RAINBOW[colorIndex]);
  ctx.restore();
};

/** 蘑蘑菇 / 斗笠菇：扩散像素孢子方点 + 音速拳像素冲击块。 */
const drawShroomishCast: SkillAnimRenderer = (ctx, anim) => {
  const t = castProgress(anim);
  const scale = stageScale(anim.evolutionStage);
  ctx.save();
  const tx = anim.toX;
  const ty = anim.toY - 22 * scale;
  const count = anim.evolutionStage >= 2 ? 8 : 5;
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * TAU + anim.seed * 0.1;
    const dist = (8 + easeOut(t) * 38) * scale;
    pixelSpore(
      ctx,
      tx + Math.cos(a) * dist,
      ty + Math.sin(a) * dist * 0.65,
      q(8 * scale),
      i % 2 === 0 ? GRASS_LIGHT : SUN_GOLD,
      i % 2 === 0 ? GRASS_DEEP : WHITE,
    );
  }
  if (t < 0.65) {
    const punch = (18 * (1 - t)) * scale;
    block(ctx, tx - punch, ty, q(20 * scale), GRASS_GREEN, "#FEF3C7");
    crossStar(ctx, tx, ty, q(12 * scale), CELL, WHITE, "#FEF3C7");
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* 导出：火 / 水 / 草 18 物种专属技能特效包（像素风）                  */
/* ------------------------------------------------------------------ */

export const FIRE_WATER_GRASS_SKILLS: Readonly<Record<string, SpeciesSkillVfxSpec>> = {
  // ===== 火系 =====
  vulpix: {
    moveName: "鬼火",
    duration: 0.42,
    drawCast: drawVulpixCast,
    drawProjectile: drawVulpixProjectile,
  },
  growlithe: {
    moveName: "蓄能焰袭",
    duration: 0.36,
    drawCast: drawGrowlitheCast,
  },
  charmander: {
    moveName: "火花 / 喷射火焰 / 大字爆炎",
    duration: 0.52,
    drawCast: drawCharmanderCast,
    drawProjectile: drawCharmanderProjectile,
  },
  magmar: {
    moveName: "熔岩爆弹",
    duration: 0.5,
    drawCast: drawMagmarCast,
    drawProjectile: drawMagmarProjectile,
  },
  moltres: {
    moveName: "神鸟猛击",
    duration: 0.52,
    drawCast: drawMoltresCast,
    drawProjectile: drawMoltresProjectile,
  },
  houndour: {
    moveName: "恶之波动 / 炼狱",
    duration: 0.44,
    drawCast: drawHoundourCast,
    drawProjectile: drawHoundourProjectile,
  },

  // ===== 水系 =====
  magikarp: {
    moveName: "水溅跃 / 破坏水炮",
    duration: 0.44,
    drawCast: drawMagikarpCast,
  },
  psyduck: {
    moveName: "水枪",
    duration: 0.42,
    drawCast: drawPsyduckCast,
    drawProjectile: drawPsyduckProjectile,
  },
  squirtle: {
    moveName: "水枪 / 水之波动 / 加农水炮",
    duration: 0.48,
    drawCast: drawSquirtleCast,
    drawProjectile: drawSquirtleProjectile,
  },
  lapras: {
    moveName: "冰冻光束",
    duration: 0.48,
    drawCast: drawLaprasCast,
    drawProjectile: drawLaprasProjectile,
  },
  articuno: {
    moveName: "暴风雪",
    duration: 0.56,
    drawCast: drawArticunoCast,
    drawProjectile: drawArticunoProjectile,
  },
  staryu: {
    moveName: "力量宝石 / 高速水炮",
    duration: 0.42,
    drawCast: drawStaryuCast,
    drawProjectile: drawStaryuProjectile,
  },

  // ===== 草系 =====
  oddish: {
    moveName: "溶解液",
    duration: 0.46,
    drawCast: drawOddishCast,
    drawProjectile: drawOddishProjectile,
  },
  bellsprout: {
    moveName: "飞叶快刀",
    duration: 0.4,
    drawCast: drawBellsproutCast,
    drawProjectile: drawBellsproutProjectile,
  },
  bulbasaur: {
    moveName: "藤鞭 / 飞叶风暴 / 日光束",
    duration: 0.5,
    drawCast: drawBulbasaurCast,
    drawProjectile: drawBulbasaurProjectile,
  },
  exeggutor: {
    moveName: "炸蛋",
    duration: 0.5,
    drawCast: drawExeggutorCast,
    drawProjectile: drawExeggutorProjectile,
  },
  celebi: {
    moveName: "魔法叶",
    duration: 0.58,
    drawCast: drawCelebiCast,
    drawProjectile: drawCelebiProjectile,
  },
  shroomish: {
    moveName: "蘑菇孢子 / 音速拳",
    duration: 0.4,
    drawCast: drawShroomishCast,
  },
};
