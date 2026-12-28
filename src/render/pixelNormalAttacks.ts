/**
 * SpinLegion 像素风普通攻击动画库（P11b）。
 *
 * 职责：为「普通攻击」（一阶 / 未满蓝时的轻量打击）提供 **4px 网格量化** 的硬边像素演出，
 * 与 `skillsFireWaterGrass.ts` / `skillsElectricPsychicEnemy.ts` 中的满蓝大招形成强烈反差。
 *
 * 铁律：
 * - 仅依赖 `skillVfxTypes.ts` 契约类型，零 DOM 状态、零业务数值；
 * - **严禁** `ctx.shadowBlur` / `ctx.filter` / `Math.random()`；
 *   所有微抖基于 `anim.seed` 确定性哈希或 `timeSec` 三角函数；
 * - 全部图形由 `fillRect` 像素块 / 像素十字 / 像素方环 / 阶梯点阵构成，不使用 `arc` / `ellipse`
 *   （彻底规避负半径与非有限值风险）；
 * - 入口 `ctx.save()`、出口 `ctx.restore()` 严格成对闭合。
 *
 * 5 属性 × 近战 / 远程：
 * - 火：像素火苗（阶梯方块火舌） + 火星十字
 * - 水：像素水滴 + 方环水波
 * - 草：像素叶片（阶梯斜叶） + 十字星
 * - 电：像素电花（阶梯锯齿短弧） + 十字闪星
 * - 超能：像素念波点 + 阶梯方环
 */

import type { PokemonType } from "../core/types";
import type {
  ActiveSkillAnim,
  SkillProjectileRenderSpec,
} from "./skillVfxTypes";

/* ------------------------------------------------------------------ */
/* 常量与通用工具                                                      */
/* ------------------------------------------------------------------ */

const OUTLINE = "#18181B";
const WHITE = "#FFFDF5";
const TAU = Math.PI * 2;
/** 像素网格边长（普攻统一 4px 量化，保持街机颗粒感） */
const CELL = 4;

interface ElementPalette {
  deep: string;
  main: string;
  light: string;
  core: string;
}

const PALETTES: Readonly<Record<PokemonType, ElementPalette>> = {
  normal: { deep: "#57534E", main: "#A8A29E", light: "#E7E5E4", core: "#FFFFFF" },
  fire: { deep: "#DC2626", main: "#F97316", light: "#FDBA74", core: "#FEF3C7" },
  water: { deep: "#1E3A8A", main: "#2563EB", light: "#93C5FD", core: "#E0F2FE" },
  grass: { deep: "#15803D", main: "#22C55E", light: "#86EFAC", core: "#FEF9C3" },
  electric: { deep: "#F59E0B", main: "#FACC15", light: "#FEF08A", core: "#FFFFFF" },
  ice: { deep: "#0284C7", main: "#38BDF8", light: "#BAE6FD", core: "#FFFFFF" },
  fighting: { deep: "#7C2D12", main: "#C2410C", light: "#FDBA74", core: "#FEF3C7" },
  poison: { deep: "#581C87", main: "#9333EA", light: "#E879F9", core: "#FAE8FF" },
  ground: { deep: "#78350F", main: "#B45309", light: "#FCD34D", core: "#FEF9C3" },
  flying: { deep: "#1D4ED8", main: "#60A5FA", light: "#BFDBFE", core: "#FFFFFF" },
  psychic: { deep: "#7E22CE", main: "#A855F7", light: "#E879F9", core: "#DDD6FE" },
  bug: { deep: "#3F6212", main: "#65A30D", light: "#BEF264", core: "#FEF9C3" },
  rock: { deep: "#44403C", main: "#78716C", light: "#D6D3D1", core: "#F5F5F4" },
  ghost: { deep: "#312E81", main: "#4F46E5", light: "#A5B4FC", core: "#E0E7FF" },
  dragon: { deep: "#1E1B4B", main: "#4338CA", light: "#818CF8", core: "#E0E7FF" },
  dark: { deep: "#0F172A", main: "#334155", light: "#94A3B8", core: "#E2E8F0" },
  steel: { deep: "#334155", main: "#64748B", light: "#CBD5E1", core: "#FFFFFF" },
  fairy: { deep: "#BE185D", main: "#EC4899", light: "#FBCFE8", core: "#FFFFFF" },
};

function paletteOf(element: PokemonType): ElementPalette {
  return PALETTES[element] ?? PALETTES.fire;
}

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

/** 确定性哈希（0..1），替代 Math.random()。 */
function hash01(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** 量化到 CELL 网格。 */
function q(v: number): number {
  return Math.round(v / CELL) * CELL;
}

function safe(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/** 居中像素方块（硬炭黑描边 + 平涂 + 可选高光芯）。 */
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

/** 像素十字闪星（横竖硬边条 + 中心高光）。 */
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

/** 阶梯点阵圆环（沿圆周撒 4px 像素点，天然锯齿颗粒感）。 */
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

/** 阶梯像素折线（锯齿短弧 / 电花 / 斩击轨迹）。 */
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
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.round(len / (size * 0.9)));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i <= steps; i += 1) {
      const p = i / steps;
      const x = lerp(x0, x1, p);
      const y = lerp(y0, y1, p);
      if (pass === 0) {
        block(ctx, x, y, size, OUTLINE);
      } else {
        block(ctx, x, y, size, color, core);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 属性专属像素元素（全部由 4px 方块拼成）                              */
/* ------------------------------------------------------------------ */

/** 像素火苗（自下而上收窄的阶梯火舌，flicker 控制摇曳）。 */
function pixelFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pal: ElementPalette,
  flicker: number,
): void {
  const s = Math.max(CELL, q(size));
  const sway = Math.round(flicker) * CELL;
  const rows: Array<[number, number, number]> = [
    [0, 0, 3],
    [sway, -s, 2],
    [sway, -s * 2, 1],
  ];
  for (const [dx, dy, cells] of rows) {
    const w = s * cells;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(q(x + dx - w / 2 - CELL), q(y + dy - CELL), w + CELL * 2, s + CELL * 2);
  }
  for (let i = 0; i < rows.length; i += 1) {
    const [dx, dy, cells] = rows[i];
    const w = s * cells;
    ctx.fillStyle = i === 0 ? pal.main : i === 1 ? pal.light : pal.core;
    ctx.fillRect(q(x + dx - w / 2), q(y + dy), w, s);
  }
}

/** 像素水滴（尖端朝上）。 */
function pixelDroplet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pal: ElementPalette,
): void {
  const s = Math.max(CELL, q(size));
  const rows: Array<[number, number, number]> = [
    [0, -s * 2, 1],
    [0, -s, 2],
    [0, 0, 3],
  ];
  for (const [, dy, cells] of rows) {
    const w = s * cells;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(q(x - w / 2 - CELL), q(y + dy - CELL), w + CELL * 2, s + CELL * 2);
  }
  for (let i = 0; i < rows.length; i += 1) {
    const [, dy, cells] = rows[i];
    const w = s * cells;
    ctx.fillStyle = i === 0 ? pal.light : i === 1 ? pal.main : pal.main;
    ctx.fillRect(q(x - w / 2), q(y + dy), w, s);
  }
  ctx.fillStyle = pal.core;
  ctx.fillRect(q(x - s / 2), q(y + s * 0.5), s, s);
}

/** 像素叶片（阶梯斜叶，dir = ±1 控制左右朝向）。 */
function pixelLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pal: ElementPalette,
  dir: number,
): void {
  const s = Math.max(CELL, q(size));
  const d = dir >= 0 ? 1 : -1;
  const steps = 3;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < steps; i += 1) {
      const px = q(x + d * (i - 1) * s);
      const py = q(y - (i - 1) * s * 0.5);
      const w = i === 0 ? s * 3 : s * 2;
      if (pass === 0) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(px - w / 2 - CELL, py - s / 2 - CELL, w + CELL * 2, s + CELL * 2);
      } else {
        ctx.fillStyle = i === 1 ? pal.light : pal.main;
        ctx.fillRect(px - w / 2, py - s / 2, w, s);
      }
    }
  }
}

/** 像素电花（4 道阶梯锯齿短弧）。 */
function pixelSpark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  reach: number,
  pal: ElementPalette,
  seed: number,
  rotation: number,
): void {
  for (let i = 0; i < 4; i += 1) {
    const a = rotation + (i / 4) * TAU;
    const mid = reach * 0.55;
    const jag = (hash01(seed, i) - 0.5) * reach * 0.5;
    const mx = x + Math.cos(a) * mid - Math.sin(a) * jag;
    const my = y + Math.sin(a) * mid + Math.cos(a) * jag;
    const ex = x + Math.cos(a) * reach;
    const ey = y + Math.sin(a) * reach;
    steppedLine(ctx, x, y, mx, my, CELL, pal.main);
    steppedLine(ctx, mx, my, ex, ey, CELL, pal.light, pal.core);
  }
}

/** 像素念波点（内芯方块 + 外圈阶梯点阵）。 */
function pixelPsyDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pal: ElementPalette,
  rotation: number,
): void {
  block(ctx, x, y, size, pal.main, pal.core);
  dotRing(ctx, x, y, size * 1.5, 6, CELL, pal.light, rotation);
}

/* ------------------------------------------------------------------ */
/* 命中爆点（按属性区分，轻快利落）                                    */
/* ------------------------------------------------------------------ */

function drawHitBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  element: PokemonType,
  local: number,
  seed: number,
): void {
  const pal = paletteOf(element);
  const k = easeOut(local);
  const fade = local > 0.7 ? 0.5 : 1;

  // 通用：像素十字闪星（命中瞬间）
  if (local < 0.75) {
    crossStar(ctx, x, y, q(8 + k * 12), CELL, pal.core, WHITE);
  }

  switch (element) {
    case "fire": {
      for (let i = 0; i < 3; i += 1) {
        const dx = (i - 1) * 12;
        const dy = -q(6 + k * 18);
        pixelFlame(
          ctx,
          x + dx,
          y + dy,
          q(4 + (1 - local) * 4),
          pal,
          Math.sin(local * 30 + i * 2 + seed * 0.01) > 0 ? 1 : -1,
        );
      }
      break;
    }
    case "water": {
      squareFrame(ctx, x, y, q(8 + k * 16), CELL, fade > 0.5 ? pal.light : pal.main);
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * TAU + 0.78;
        const d = q(10 + k * 20);
        pixelDroplet(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, CELL, pal);
      }
      break;
    }
    case "grass": {
      for (let i = 0; i < 3; i += 1) {
        const a = -Math.PI / 2 + (i - 1) * 0.9;
        const d = q(10 + k * 20);
        pixelLeaf(
          ctx,
          x + Math.cos(a) * d,
          y + Math.sin(a) * d,
          CELL,
          pal,
          i === 0 ? 1 : -1,
        );
      }
      break;
    }
    case "electric": {
      pixelSpark(ctx, x, y, q(14 + k * 18), pal, seed, local * 3);
      break;
    }
    case "psychic": {
      squareFrame(ctx, x, y, q(10 + k * 14), CELL, pal.main);
      dotRing(ctx, x, y, q(18 + k * 20), 8, CELL, pal.light, -local * 4);
      break;
    }
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* 普攻施法 / 命中瞬间动画                                             */
/* ------------------------------------------------------------------ */

/**
 * 绘制像素风普通攻击瞬间特效（一阶 / 未满蓝时使用）。
 *
 * - 近战：阶梯像素斩击弧（沿攻击方向逐格揭示）+ 命中像素十字与属性爆点；
 * - 远程：施法者身前像素枪口十字 + 3 格像素弹道残影 + 命中属性爆点。
 */
export function drawPixelNormalAttack(
  ctx: CanvasRenderingContext2D,
  anim: ActiveSkillAnim,
): void {
  const t = clamp01(safe(anim.age) / Math.max(0.01, safe(anim.duration)));
  const pal = paletteOf(anim.element);
  const dir = anim.toX >= anim.fromX ? 1 : -1;
  const fx = safe(anim.fromX);
  const fy = safe(anim.fromY) - 20;
  const tx = safe(anim.toX);
  const ty = safe(anim.toY) - 20;

  ctx.save();

  if (anim.isRanged) {
    // 枪口：4px 像素十字火星
    if (t < 0.4) {
      const arm = q(4 + (t / 0.4) * 8);
      crossStar(ctx, fx + dir * 20, fy - 4, arm, CELL, pal.main, pal.core);
    }

    // 弹道：3 格像素残影方块（轻快推进，不遮挡单位）
    const travel = clamp01(t / 0.55);
    if (travel > 0 && travel < 1) {
      for (let i = 2; i >= 0; i -= 1) {
        const p = clamp01(travel - i * 0.12);
        if (p <= 0) continue;
        const x = lerp(fx + dir * 20, tx, p);
        const y = lerp(fy - 4, ty, p);
        const s = q(8 - i * 2);
        block(ctx, x, y, s, i === 0 ? pal.main : i === 1 ? pal.light : pal.deep, i === 0 ? pal.core : undefined);
      }
    }
  } else {
    // 近战：阶梯像素斩击弧（6 格逐格揭示，弧顶略抬）
    const steps = 6;
    const reveal = Math.floor(clamp01(t / 0.45) * steps + 0.001);
    for (let i = 0; i < steps; i += 1) {
      if (i >= reveal) break;
      const f = i / (steps - 1);
      const x = tx + dir * q(-18 + f * 30);
      const y = ty + q(-22 + f * 40) - q(Math.sin(f * Math.PI) * 8);
      const s = q(8 - Math.abs(f - 0.5) * 4);
      block(ctx, x, y, s, i % 2 === 0 ? WHITE : pal.main, i % 2 === 0 ? pal.core : undefined);
    }
  }

  // 命中爆点
  const hitStart = anim.isRanged ? 0.45 : 0.3;
  if (t > hitStart) {
    const local = clamp01((t - hitStart) / (1 - hitStart));
    drawHitBurst(ctx, tx, ty, anim.element, local, safe(anim.seed));
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 普攻飞行弹体                                                        */
/* ------------------------------------------------------------------ */

/**
 * 绘制像素风普通攻击飞行弹体（4px 网格量化 + 硬黑边 + 阶梯尾迹方块）。
 *
 * 按 5 属性区分弹体造型；敌方弹体额外叠加深紫描边色块以示区分。
 */
export function drawPixelNormalProjectile(
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
): void {
  const pal = paletteOf(proj.element);
  const x = q(safe(proj.x));
  const y = q(safe(proj.y));
  const angle = Math.atan2(safe(proj.targetY) - y, safe(proj.targetX) - x);
  const t = safe(timeSec);
  const flicker = Math.floor(Math.abs(t) * 16) % 2 === 0;
  const big = safe(proj.aoeRadius) > 0 ? 1 : 0;
  const head = q(8 + big * 4);

  ctx.save();

  // 尾迹：3 格递减像素方块
  for (let i = 3; i >= 1; i -= 1) {
    const back = i * 8;
    const bx = x - Math.cos(angle) * back;
    const by = y - Math.sin(angle) * back;
    const s = q(Math.max(CELL, head - i * 2));
    block(ctx, bx, by, s, i === 3 ? pal.deep : i === 2 ? pal.main : pal.light);
  }

  // 敌方弹体：外圈深紫警示点阵
  if (proj.team === "enemy") {
    dotRing(ctx, x, y, head + CELL * 2, 4, CELL, "#7E22CE", t * 6);
  }

  // 弹体本体（按属性造型）
  switch (proj.element) {
    case "fire": {
      pixelFlame(ctx, x, y + head / 2, q(head / 2), pal, flicker ? 1 : -1);
      break;
    }
    case "water": {
      pixelDroplet(ctx, x, y, q(head / 2), pal);
      break;
    }
    case "grass": {
      pixelLeaf(ctx, x, y, q(head / 2), pal, Math.cos(angle) >= 0 ? 1 : -1);
      break;
    }
    case "electric": {
      block(ctx, x, y, head, flicker ? pal.main : pal.light, pal.core);
      const off = q(head / 2 + CELL);
      block(ctx, x + off, y - off, CELL, flicker ? pal.light : pal.main);
      block(ctx, x - off, y + off, CELL, flicker ? pal.main : pal.light);
      break;
    }
    case "psychic": {
      pixelPsyDot(ctx, x, y, head, pal, t * 8);
      break;
    }
    default: {
      block(ctx, x, y, head, pal.main, pal.core);
      break;
    }
  }

  ctx.restore();
}
