/**
 * Pokespin V1.0 Phase B — 30 新增我方宝可梦专属像素技能特效包（冰/龙/格斗/钢/恶/一般 × 5 物种）。
 *
 * 严格约束：
 * - 零 `ctx.shadowBlur` / 零 `ctx.filter` / 零 `createLinearGradient` / 零 `Math.random()`；
 * - 成对 `ctx.save()` / `ctx.restore()`；
 * - 所有坐标有限且对齐 4px 网格。
 */

import type {
  ActiveSkillAnim,
  SkillProjectileRenderSpec,
  SpeciesSkillVfxSpec,
} from "./skillVfxTypes";

const OUTLINE = "#18181B";
const BODY_LIFT = 22;
const CELL = 4;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function progress(anim: ActiveSkillAnim): number {
  return anim.duration > 0 ? clamp01(anim.age / anim.duration) : 1;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function q(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) / CELL) * CELL;
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  outer: string,
  core?: string,
): void {
  const s = Math.max(CELL, q(size));
  const x = q(cx - s / 2);
  const y = q(cy - s / 2);
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - 2, y - 2, s + 4, s + 4);
  ctx.fillStyle = outer;
  ctx.fillRect(x, y, s, s);
  if (core) {
    const cs = Math.max(CELL, q(s * 0.5));
    ctx.fillStyle = core;
    ctx.fillRect(q(cx - cs / 2), q(cy - cs / 2), cs, cs);
  }
}

function drawCrossStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  arm: number,
  thick: number,
  color: string,
  core: string,
): void {
  const x = q(cx);
  const y = q(cy);
  const a = Math.max(CELL, q(arm));
  const t = Math.max(CELL, q(thick));
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - a - 2, y - t / 2 - 2, a * 2 + 4, t + 4);
  ctx.fillRect(x - t / 2 - 2, y - a - 2, t + 4, a * 2 + 4);
  ctx.fillStyle = color;
  ctx.fillRect(x - a, y - t / 2, a * 2, t);
  ctx.fillRect(x - t / 2, y - a, t, a * 2);
  ctx.fillStyle = core;
  ctx.fillRect(x - t / 2, y - t / 2, t, t);
}

function drawPixelRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  color: string,
): void {
  const r = Math.max(4, Math.round(radius));
  const t = Math.max(4, q(thickness));
  const count = 16;
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const x = q(cx + Math.cos(a) * r);
    const y = q(cy + Math.sin(a) * r * 0.52);
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - Math.floor(t / 2) - 2, y - Math.floor(t / 2) - 2, t + 4, t + 4);
    ctx.fillStyle = color;
    ctx.fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t);
  }
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  size: number,
  outer: string,
  core: string,
  phase: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = phase + (i / count) * Math.PI * 2;
    drawBlock(ctx, q(cx + Math.cos(a) * radius), q(cy + Math.sin(a) * radius * 0.65), size, outer, core);
  }
}

function drawBeam(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  outer: string,
  core: string,
  width: number,
): void {
  const steps = Math.max(6, Math.min(26, Math.round(Math.hypot(x2 - x1, y2 - y1) / 14)));
  const w = Math.max(8, q(width));
  const cw = Math.max(4, q(w * 0.5));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = q(lerp(x1, x2, t));
    const y = q(lerp(y1, y2, t));
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - Math.floor(w / 2) - 2, y - Math.floor(w / 2) - 2, w + 4, w + 4);
  }
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = q(lerp(x1, x2, t));
    const y = q(lerp(y1, y2, t));
    ctx.fillStyle = outer;
    ctx.fillRect(x - Math.floor(w / 2), y - Math.floor(w / 2), w, w);
    ctx.fillStyle = core;
    ctx.fillRect(x - Math.floor(cw / 2), y - Math.floor(cw / 2), cw, cw);
  }
}

function makeProj(outer: string, mid: string, core: string, size = 12) {
  return (ctx: CanvasRenderingContext2D, proj: SkillProjectileRenderSpec, timeSec: number): void => {
    ctx.save();
    const x = q(proj.x);
    const y = q(proj.y - BODY_LIFT);
    const pulse = Math.sin(timeSec * 16) > 0 ? 4 : 0;
    const s = Math.max(8, size + pulse);
    const a = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
    for (let i = 2; i >= 1; i -= 1) {
      ctx.globalAlpha = 0.55 - i * 0.16;
      drawBlock(ctx, q(x - Math.cos(a) * i * 10), q(y - Math.sin(a) * i * 10), Math.max(4, s - i * 4), mid);
    }
    ctx.globalAlpha = 1;
    drawBlock(ctx, x, y, s, outer, core);
    ctx.restore();
  };
}

function makeIceCast(moveName: string, primary: string, bright: string, ranged = false): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.35) {
        const cp = p / 0.35;
        const hx = q(lerp(anim.fromX, anim.toX, cp));
        const hy = q(lerp(anim.fromY, anim.toY, cp) - BODY_LIFT);
        drawBeam(ctx, anim.fromX, anim.fromY - BODY_LIFT, hx, hy, primary, bright, 12);
      } else {
        const bp = (p - 0.35) / 0.65;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + bp * 58, 6, primary);
        drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 10 + bp * 48, 6, 12, primary, bright, bp * 6);
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 18, 4, bright, "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: ranged ? makeProj("#0284C7", primary, bright, 12) : undefined,
  };
}

function makeDragonCast(moveName: string, outer: string, core: string, ranged = false): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      drawBeam(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, outer, core, 16);
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + bp * 64, 6, outer);
        drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 54, 8, 12, outer, core, bp * 7);
      }
      ctx.restore();
    },
    drawProjectile: ranged ? makeProj(outer, "#818CF8", core, 14) : undefined,
  };
}

function makeFightingCast(moveName: string, outer: string, core: string): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const fx = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.55)));
      drawBlock(ctx, fx, anim.toY - BODY_LIFT, 20, outer, core);
      if (p > 0.32) {
        const bp = (p - 0.32) / 0.68;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 22, 6, outer, core);
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + bp * 50, 6, outer);
        drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 10 + bp * 42, 6, 10, outer, "#FFFFFF", bp * 8);
      }
      ctx.restore();
    },
  };
}

function makeSteelCast(moveName: string, outer: string, core: string, ranged = false): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.5,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawPixelRing(ctx, anim.fromX, anim.fromY - 10, 12 + p * 36, 6, outer);
      if (ranged) {
        const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.5)));
        drawBeam(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, outer, core, 14);
      }
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 16, 6, "#94A3B8", core);
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + bp * 56, 6, outer);
      }
      ctx.restore();
    },
    drawProjectile: ranged ? makeProj("#334155", outer, core, 12) : undefined,
  };
}

function makeDarkCast(moveName: string, outer: string, core: string, ranged = false): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.5,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.35) {
        const cp = p / 0.35;
        drawPixelRing(ctx, anim.toX, anim.toY - BODY_LIFT, 46 - cp * 26, 6, outer);
        drawBlock(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + cp * 12, "#0F172A", core);
      } else {
        const bp = (p - 0.35) / 0.65;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + bp * 64, 8, outer);
        drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 50, 8, 12, outer, core, -bp * 7);
      }
      ctx.restore();
    },
    drawProjectile: ranged ? makeProj("#0F172A", outer, core, 12) : undefined,
  };
}

function makeNormalCast(moveName: string, outer: string, core: string, ranged = false): SpeciesSkillVfxSpec {
  return {
    moveName,
    duration: 0.46,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const tx = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      if (ranged) {
        drawBeam(ctx, anim.fromX, anim.fromY - BODY_LIFT, tx, anim.toY - BODY_LIFT, outer, core, 10);
      }
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + p * 56, 6, outer);
      drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + p * 16, 4, outer, core);
      ctx.restore();
    },
    drawProjectile: ranged ? makeProj("#57534E", outer, core, 10) : undefined,
  };
}

export const NEW_ALLY_SKILLS: Readonly<Record<string, SpeciesSkillVfxSpec>> = {
  // Ice (5)
  snorunt: makeIceCast("冰砾 / 绝对冰封", "#38BDF8", "#E0F2FE", true),
  spheal: makeIceCast("冰球 / 暴风雪", "#0EA5E9", "#BAE6FD", false),
  snover: makeIceCast("冰冻之风 / 暴雪王域", "#0284C7", "#E0F2FE", true),
  glaceon: makeIceCast("冰晶光束", "#7DD3FC", "#FFFFFF", true),
  regice: {
    moveName: "绝对零度",
    duration: 0.62,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      for (let i = -1; i <= 1; i += 1) {
        const sx = q(anim.toX + i * 36);
        const h = q(Math.sin(Math.min(1, p * 1.2) * Math.PI) * (i === 0 ? 110 : 72) + 16);
        drawBeam(ctx, sx, anim.toY - 8, sx, anim.toY - h, "#0284C7", "#E0F2FE", i === 0 ? 20 : 12);
      }
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 20 + p * 84, 8, "#38BDF8");
      drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 18 + p * 20, 6, "#BAE6FD", "#FFFFFF");
      ctx.restore();
    },
    drawProjectile: makeProj("#0369A1", "#38BDF8", "#FFFFFF", 16),
  },

  // Dragon (5)
  swablu: makeDragonCast("龙息 / 月亮歌谣", "#6366F1", "#E0E7FF", true),
  bagon: makeDragonCast("龙爪 / 逆鳞 / 暴飞俯冲", "#4F46E5", "#FEF08A", false),
  axew: makeDragonCast("二连劈 / 龙尾 / 逆鳞斩", "#4338CA", "#F87171", false),
  latias: makeDragonCast("薄雾球", "#818CF8", "#FFFFFF", true),
  rayquaza: {
    moveName: "画龙点睛",
    duration: 0.64,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const headX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      const headY = q(lerp(anim.fromY - 90, anim.toY - 14, Math.min(1, p * 1.45)));
      drawBeam(ctx, anim.fromX, anim.fromY - 90, headX, headY, "#059669", "#FEF08A", 20);
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawPixelRing(ctx, anim.toX, anim.toY - 12, 24 + bp * 92, 8, "#10B981");
        drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 20 + bp * 72, 8, 16, "#34D399", "#FEF08A", bp * 8);
      }
      ctx.restore();
    },
    drawProjectile: makeProj("#047857", "#10B981", "#FEF08A", 16),
  },

  // Fighting (5)
  mankey: makeFightingCast("空手劈 / 十字劈", "#EA580C", "#FEF08A"),
  machop: makeFightingCast("爆裂拳 / 地球上投 / 近身战", "#C2410C", "#FDBA74"),
  riolu: {
    moveName: "发劲 / 波导弹",
    duration: 0.5,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const bx = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.4)));
      drawBlock(ctx, bx, anim.toY - BODY_LIFT, 22, "#0284C7", "#E0F2FE");
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + p * 54, 6, "#38BDF8");
      ctx.restore();
    },
    drawProjectile: makeProj("#0369A1", "#38BDF8", "#FFFFFF", 14),
  },
  makuhita: makeFightingCast("猛推 / 铁掌震击", "#D97706", "#FEF3C7"),
  terrakion: {
    moveName: "圣剑",
    duration: 0.58,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawBeam(ctx, anim.toX - 64, anim.toY - 84, anim.toX + 64, anim.toY + 8, "#92400E", "#FEF08A", 16);
      drawBeam(ctx, anim.toX - 64, anim.toY + 8, anim.toX + 64, anim.toY - 84, "#B45309", "#FFFFFF", 10);
      drawPixelRing(ctx, anim.toX, anim.toY - 12, 18 + p * 76, 8, "#F59E0B");
      ctx.restore();
    },
  },

  // Steel (5)
  bronzor: makeSteelCast("陀螺球 / 神通力", "#64748B", "#E2E8F0", true),
  mawile: makeSteelCast("铁头咬碎", "#475569", "#F8FAFC", false),
  shieldon: makeSteelCast("铁壁 / 金属爆炸", "#94A3B8", "#FFFFFF", false),
  pineco: makeSteelCast("陀螺风暴 / 大爆炸", "#64748B", "#FDE047", true),
  registeel: {
    moveName: "铁蹄光线",
    duration: 0.6,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawBeam(ctx, anim.fromX, anim.fromY - BODY_LIFT, anim.toX, anim.toY - BODY_LIFT, "#475569", "#FFFFFF", 20);
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 20 + p * 82, 8, "#CBD5E1");
      drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 20 + p * 18, 6, "#94A3B8", "#FFFFFF");
      ctx.restore();
    },
  },

  // Dark (5)
  poochyena: makeDarkCast("咬碎 / 暗影突袭", "#334155", "#A855F7", false),
  murkrow: makeDarkCast("黑夜魔影 / 突袭", "#1E293B", "#C084FC", true),
  umbreon: makeDarkCast("大声咆哮", "#334155", "#FACC15", false),
  spiritomb: makeDarkCast("恶之波动", "#581C87", "#F0ABFC", true),
  darkrai: {
    moveName: "暗黑洞",
    duration: 0.64,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawPixelRing(ctx, anim.toX, anim.toY - BODY_LIFT, 24 + p * 88, 10, "#581C87");
      drawPixelRing(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + p * 54, 6, "#A855F7");
      drawBlock(ctx, anim.toX, anim.toY - BODY_LIFT, 28, "#020617", "#F0ABFC");
      drawBurst(ctx, anim.toX, anim.toY - BODY_LIFT, 18 + p * 68, 8, 12, "#312E81", "#E879F9", -p * 8);
      ctx.restore();
    },
    drawProjectile: makeProj("#0F172A", "#6D28D9", "#F5D0FE", 16),
  },

  // Normal (5)
  pidgey: makeNormalCast("烈暴风 / 空气斩 / 暴风", "#A8A29E", "#FFFFFF", true),
  jigglypuff: makeNormalCast("魅惑之声 / 巨声", "#F472B6", "#FEF08A", true),
  kangaskhan: makeNormalCast("增强拳", "#B45309", "#FEF3C7", false),
  slakoth: makeNormalCast("泰山压顶 / 终极冲击", "#78716C", "#FFFFFF", false),
  arceus: {
    moveName: "制裁光砾",
    duration: 0.66,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      for (let i = -2; i <= 2; i += 1) {
        const sx = q(anim.toX + i * 28);
        const sy = q(lerp(anim.toY - 170, anim.toY - 10, clamp01(p * 1.4 - Math.abs(i) * 0.08)));
        drawBeam(ctx, sx, sy - 44, sx, sy, "#CA8A04", "#FFFFFF", i === 0 ? 18 : 10);
      }
      drawPixelRing(ctx, anim.toX, anim.toY - 12, 24 + p * 96, 8, "#FACC15");
      drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 24 + p * 22, 8, "#FDE047", "#FFFFFF");
      ctx.restore();
    },
    drawProjectile: makeProj("#CA8A04", "#FACC15", "#FFFFFF", 16),
  },
};
