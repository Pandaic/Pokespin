/**
 * SpinLegion V5 新增 12 只敌方专属宝可梦像素技能特效包（P15，P22 多阶段升级）。
 *
 * 严格约束：零 `ctx.shadowBlur` / 零 `ctx.filter` / 零渐变，
 * 成对 `save()`/`restore()`，所有坐标有限且对齐 4px 像素网格。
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

function drawBurstSquares(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  size: number,
  color: string,
  highlight: string,
  phase: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = phase + (i / count) * Math.PI * 2;
    const x = q(cx + Math.cos(a) * radius);
    const y = q(cy + Math.sin(a) * radius * 0.65);
    drawBlock(ctx, x, y, size * 2, color, highlight);
  }
}

function drawBeamRect(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  outerColor: string,
  coreColor: string,
  width: number,
): void {
  const steps = Math.max(6, Math.min(28, Math.round(Math.hypot(x2 - x1, y2 - y1) / 14)));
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
    ctx.fillStyle = outerColor;
    ctx.fillRect(x - Math.floor(w / 2), y - Math.floor(w / 2), w, w);
    ctx.fillStyle = coreColor;
    ctx.fillRect(x - Math.floor(cw / 2), y - Math.floor(cw / 2), cw, cw);
  }
}

function makePixelProjectile(outer: string, mid: string, core: string, size = 12) {
  return (ctx: CanvasRenderingContext2D, proj: SkillProjectileRenderSpec, timeSec: number): void => {
    ctx.save();
    const x = q(proj.x);
    const y = q(proj.y - BODY_LIFT);
    const pulse = Math.sin(timeSec * 16) > 0 ? 4 : 0;
    const s = Math.max(8, size + pulse);
    const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
    for (let i = 2; i >= 1; i -= 1) {
      const tx = q(x - Math.cos(angle) * i * 10);
      const ty = q(y - Math.sin(angle) * i * 10);
      ctx.globalAlpha = 0.55 - i * 0.16;
      drawBlock(ctx, tx, ty, Math.max(4, s - i * 4), mid);
    }
    ctx.globalAlpha = 1;
    drawBlock(ctx, x, y, s, outer, core);
    ctx.restore();
  };
}

export const NEW_ENEMY_SKILLS: Readonly<Record<string, SpeciesSkillVfxSpec>> = {
  // ==================== 图 2：红莲火山 ====================
  magcargo: {
    moveName: "熔岩自爆",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.35) {
        // 蓄力：壳体熔岩闪烁膨胀
        const cp = p / 0.35;
        drawBlock(ctx, anim.fromX, anim.fromY - BODY_LIFT, 20 + cp * 18, "#EA580C", "#FEF08A");
        drawPixelRing(ctx, anim.fromX, anim.fromY - 8, 12 + cp * 24, 4, "#F97316");
      } else {
        // 爆发：双层火环 + 熔渣四溅
        const bp = (p - 0.35) / 0.65;
        const r = 12 + bp * 58;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, r, 8, "#DC2626");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, r * 0.68, 4, "#FACC15");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, r * 0.78, 8, 4, "#F97316", "#FEF08A", bp * 5);
        if (bp < 0.4) {
          drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 20, 8, "#EA580C", "#FEF9C3");
        }
      }
      ctx.restore();
    },
  },
  golem: {
    moveName: "滚动碾压",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const travel = Math.min(1, p * 1.25);
      const bx = q(lerp(anim.fromX, anim.toX, travel));
      const by = q(lerp(anim.fromY, anim.toY, travel) - 18 - Math.sin(travel * Math.PI) * 20);
      // 滚石残影
      if (p < 0.8) {
        const px = q(lerp(anim.fromX, anim.toX, Math.max(0, travel - 0.16)));
        ctx.globalAlpha = 0.4;
        drawBlock(ctx, px, by + 4, 24, "#57534E");
        ctx.globalAlpha = 1;
        drawBlock(ctx, bx, by, 32, "#78716C", "#D6D3D1");
        const stripe = Math.floor(p * 12) % 2 === 0 ? -8 : 4;
        ctx.fillStyle = "#44403C";
        ctx.fillRect(bx + stripe, by - 12, 6, 24);
      }
      if (p > 0.55) {
        const ip = (p - 0.55) / 0.45;
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 16 + ip * 52, 6, "#A8A29E");
        drawBurstSquares(ctx, anim.toX, anim.toY - 14, 12 + ip * 44, 6, 4, "#78716C", "#F5F5F4", ip * 4);
      }
      ctx.restore();
    },
  },
  torkoal: {
    moveName: "熔灰庇护",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      // 自身套盾熔灰环 + 灼热喷射光束
      drawPixelRing(ctx, anim.fromX, anim.fromY - 12, 16 + p * 44, 6, "#FB923C");
      drawBurstSquares(ctx, anim.fromX, anim.fromY - 26 - p * 18, 18 + p * 16, 4, 4, "#57534E", "#D6D3D1", p * 3);
      if (p > 0.2) {
        const bp = (p - 0.2) / 0.8;
        const ex = lerp(anim.fromX, anim.toX, Math.min(1, bp * 1.3));
        const ey = lerp(anim.fromY, anim.toY, Math.min(1, bp * 1.3));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, ex, ey - BODY_LIFT, "#DC2626", "#FDE047", 12);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#DC2626", "#FB923C", "#FEF08A", 12),
  },
  boss_groudon: {
    moveName: "断崖之剑",
    duration: 0.62,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      // 地面裂隙预警 → 五连巨型赤金岩刃破土 → 熔岩震波
      const ringR = 20 + p * 76;
      drawPixelRing(ctx, anim.toX, anim.toY - 8, ringR, 8, "#DC2626");
      if (p > 0.15) {
        const sp = clamp01((p - 0.15) / 0.5);
        for (let i = 0; i < 5; i += 1) {
          const sx = q(anim.toX + (i - 2) * 28);
          const delay = Math.abs(i - 2) * 0.12;
          const localP = clamp01((sp - delay) / 0.65);
          if (localP <= 0) continue;
          const h = q((34 + (2 - Math.abs(i - 2)) * 18) * localP);
          ctx.fillStyle = OUTLINE;
          ctx.fillRect(sx - 10, q(anim.toY - h - 4), 20, h + 6);
          ctx.fillStyle = "#B91C1C";
          ctx.fillRect(sx - 8, q(anim.toY - h), 16, h);
          ctx.fillStyle = "#FACC15";
          ctx.fillRect(sx - 4, q(anim.toY - h), 8, Math.max(4, q(h * 0.5)));
          ctx.fillStyle = "#FEF9C3";
          ctx.fillRect(sx - 2, q(anim.toY - h), 4, Math.max(4, q(h * 0.25)));
        }
      }
      if (p > 0.45) {
        const bp = (p - 0.45) / 0.55;
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 20 + bp * 60, 8, 6, "#EA580C", "#FEF08A", bp * 5);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#B91C1C", "#F97316", "#FEF08A", 16),
  },

  // ==================== 图 3：双子冰岛 ====================
  sneasel: {
    moveName: "暗影切袭",
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      const tx = q(anim.toX);
      const ty = q(anim.toY - BODY_LIFT);
      ctx.save();
      // 突袭虚影残线 + 三道暗影利爪横斩
      if (p < 0.4) {
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, tx, ty, "#312E81", "#A78BFA", 8);
      }
      const slashes = 3;
      for (let i = 0; i < slashes; i += 1) {
        const lp = clamp01((p - i * 0.12) / 0.55);
        if (localShown(lp)) {
          const len = q(24 + lp * 36);
          const ox = tx - Math.floor(len / 2) + (i - 1) * 12;
          const oy = ty - 16 + i * 12;
          ctx.fillStyle = OUTLINE;
          ctx.fillRect(ox - 2, oy - 2, len + 4, 10);
          ctx.fillStyle = "#312E81";
          ctx.fillRect(ox, oy, len, 6);
          ctx.fillStyle = "#C4B5FD";
          ctx.fillRect(ox + 4, oy + 2, Math.max(4, len - 8), 2);
        }
      }
      ctx.restore();
    },
  },
  dewgong: {
    moveName: "暴风雪",
    duration: 0.56,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawPixelRing(ctx, anim.toX, anim.toY - 8, 18 + p * 60, 6, "#7DD3FC");
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + p * 56, 8, 4, "#38BDF8", "#FFFFFF", p * 7);
      for (let i = 0; i < 4; i += 1) {
        const ang = p * 6 + i * (Math.PI / 2);
        const sx = q(anim.toX + Math.cos(ang) * (20 + p * 34));
        const sy = q(anim.toY - BODY_LIFT + Math.sin(ang) * (10 + p * 20));
        drawCrossStar(ctx, sx, sy, 8, 4, "#0EA5E9", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#0284C7", "#38BDF8", "#FFFFFF", 12),
  },
  cloyster: {
    moveName: "冰锥连射",
    duration: 0.5,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      for (let i = -1; i <= 1; i += 1) {
        const localP = clamp01(p * 1.25 - (i + 1) * 0.12);
        if (localP <= 0) continue;
        const x = q(lerp(anim.fromX, anim.toX, localP));
        const y = q(lerp(anim.fromY, anim.toY, localP) - BODY_LIFT + i * 16);
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x - 18, y - 6, 36, 12);
        ctx.fillStyle = "#0284C7";
        ctx.fillRect(x - 16, y - 4, 32, 8);
        ctx.fillStyle = "#E0F2FE";
        ctx.fillRect(x - 12, y - 2, 20, 4);
      }
      if (p > 0.65) {
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 16, 4, "#38BDF8", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#0369A1", "#38BDF8", "#E0F2FE", 10),
  },
  boss_kyogre: {
    moveName: "根源波动",
    duration: 0.62,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const ex = lerp(anim.fromX, anim.toX, Math.min(1, p * 1.35));
      const ey = lerp(anim.fromY, anim.toY, Math.min(1, p * 1.35));
      drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, ex, ey - BODY_LIFT, "#0369A1", "#7DD3FC", 20);
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 22 + p * 78, 8, "#0284C7");
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + p * 54, 4, "#E0F2FE");
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 18 + p * 60, 8, 6, "#0EA5E9", "#FFFFFF", -p * 6);
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#0369A1", "#38BDF8", "#E0F2FE", 16),
  },

  // ==================== 图 4：火箭基地 ====================
  gengar: {
    moveName: "暗影瞬袭",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, anim.toX, anim.toY - BODY_LIFT, "#581C87", "#E879F9", 12);
      drawPixelRing(ctx, anim.toX, anim.toY - 12, 12 + p * 48, 6, "#7E22CE");
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 40, 6, 4, "#6D28D9", "#F5D0FE", bp * 5);
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14, 4, "#A855F7", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#581C87", "#A855F7", "#F0ABFC", 12),
  },
  scizor: {
    moveName: "子弹拳斩",
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      const tx = q(anim.toX);
      const ty = q(anim.toY - BODY_LIFT);
      ctx.save();
      // 红钢双钳交叉夹击 + 金属爆闪
      const spread = q(28 - Math.sin(p * Math.PI) * 24);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(tx - spread - 22, ty - 16, 24, 12);
      ctx.fillRect(tx + spread - 2, ty + 4, 24, 12);
      ctx.fillStyle = "#DC2626";
      ctx.fillRect(tx - spread - 20, ty - 14, 20, 8);
      ctx.fillRect(tx + spread, ty + 6, 20, 8);
      ctx.fillStyle = "#FCA5A5";
      ctx.fillRect(tx - spread - 16, ty - 12, 12, 4);
      ctx.fillRect(tx + spread + 4, ty + 8, 12, 4);
      if (p > 0.3) {
        drawCrossStar(ctx, tx, ty, 18, 4, "#FACC15", "#FFFFFF");
        drawBurstSquares(ctx, tx, ty, 10 + (p - 0.3) * 44, 6, 4, "#EF4444", "#FEF08A", p * 8);
      }
      ctx.restore();
    },
  },
  tyranitar: {
    moveName: "扬沙壁垒",
    duration: 0.56,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawPixelRing(ctx, anim.fromX, anim.fromY - 12, 20 + p * 64, 6, "#84CC16");
      drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + p * 46, 4, "#D9F99D");
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + p * 46, 8, 4, "#65A30D", "#FEF08A", p * 5);
      // 落石方块
      const ry = q(lerp(anim.toY - 96, anim.toY - 16, clamp01(p * 1.4)));
      drawBlock(ctx, anim.toX, ry, 20, "#4D7C0F", "#BEF264");
      ctx.restore();
    },
  },
  dragonite: {
    moveName: "破坏光线",
    duration: 0.6,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.25) {
        const cp = p / 0.25;
        drawCrossStar(ctx, anim.fromX - 18, anim.fromY - BODY_LIFT, 10 + cp * 16, 4, "#F59E0B", "#FFFFFF");
      } else {
        const bp = (p - 0.25) / 0.75;
        const endX = q(lerp(anim.fromX, anim.toX - 180, Math.min(1, bp * 1.3)));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, "#EA580C", "#FEF08A", 20);
        drawPixelRing(ctx, anim.toX, anim.toY - 12, 16 + bp * 58, 6, "#FACC15");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 48, 8, 4, "#F97316", "#FFFFFF", bp * 6);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#EA580C", "#FACC15", "#FFFFFF", 14),
  },

  // ==================== P26 新增 26 只敌怪专属像素技能 VFX ====================
  raticate: {
    moveName: "怒之门牙",
    duration: 0.42,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.35) {
        const cp = p / 0.35;
        const dashX = q(lerp(anim.fromX, anim.toX, cp * 0.7));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, dashX, anim.toY - BODY_LIFT, "#A16207", "#FDE047", 8);
        drawCrossStar(ctx, dashX, anim.toY - BODY_LIFT, 8 + cp * 8, 4, "#F59E0B", "#FFFFFF");
      } else {
        const bp = (p - 0.35) / 0.65;
        const jawGap = q(lerp(24, 4, Math.min(1, bp * 1.8)));
        for (let i = -1; i <= 1; i += 1) {
          drawBlock(ctx, anim.toX + i * 10, anim.toY - BODY_LIFT - jawGap, 10, "#92400E", "#FFFFFF");
          drawBlock(ctx, anim.toX + i * 10, anim.toY - BODY_LIFT + jawGap, 10, "#92400E", "#FFFFFF");
        }
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 8 + bp * 32, 6, 4, "#B45309", "#FEF08A", bp * 5);
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 10, 4, "#F59E0B", "#FFFFFF");
      }
      ctx.restore();
    },
  },
  nidoking: {
    moveName: "大地之力",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.3) {
        const cp = p / 0.3;
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 10 + cp * 38, 6, "#581C87");
        drawBlock(ctx, anim.fromX, anim.fromY - 12, 16 + cp * 8, "#7E22CE", "#F0ABFC");
      } else {
        const bp = (p - 0.3) / 0.7;
        const colH = q(Math.sin(Math.min(1, bp * 1.2) * Math.PI) * 92 + 24);
        drawBeamRect(ctx, anim.toX, anim.toY - 8, anim.toX, anim.toY - colH, "#7E22CE", "#F5D0FE", 20);
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 16 + bp * 60, 6, "#A855F7");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 48, 8, 4, "#9333EA", "#FEF08A", bp * 6);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#7E22CE", "#A855F7", "#F5D0FE", 12),
  },
  jolteon: {
    moveName: "十万伏特",
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const segs = 6;
      let prevX = anim.fromX;
      let prevY = anim.fromY - BODY_LIFT;
      const maxSeg = Math.max(1, Math.ceil(segs * Math.min(1, p * 1.6)));
      for (let i = 1; i <= maxSeg; i += 1) {
        const t = i / segs;
        const nx = q(lerp(anim.fromX, anim.toX, t));
        const zig = i === segs ? 0 : (i % 2 === 0 ? -1 : 1) * q(14 * (1 - Math.abs(t - 0.5)));
        const ny = q(lerp(anim.fromY, anim.toY, t) - BODY_LIFT + zig);
        drawBeamRect(ctx, prevX, prevY, nx, ny, "#CA8A04", "#FEF08A", p > 0.5 ? 12 : 8);
        prevX = nx;
        prevY = ny;
      }
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 18, 4, "#FACC15", "#FFFFFF");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 10 + bp * 38, 4, "#EAB308");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#CA8A04", "#FACC15", "#FFFFFF", 10),
  },
  flareon: {
    moveName: "闪焰冲锋",
    duration: 0.48,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const headX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.5)));
      const headY = q(lerp(anim.fromY, anim.toY, Math.min(1, p * 1.5)) - BODY_LIFT);
      if (p < 0.6) {
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, headX, headY, "#EA580C", "#FEF08A", 14);
        drawBurstSquares(ctx, headX, headY, 14 + p * 22, 5, 4, "#DC2626", "#FDE047", p * 10);
      } else {
        const bp = (p - 0.6) / 0.4;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + bp * 54, 6, "#DC2626");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 10 + bp * 34, 4, "#FACC15");
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 18 + bp * 10, 6, "#F97316", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#DC2626", "#F97316", "#FEF08A", 12),
  },
  snorlax: {
    moveName: "泰山压顶",
    duration: 0.56,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.45) {
        const cp = p / 0.45;
        const bodyY = q(lerp(anim.toY - 120, anim.toY - BODY_LIFT, cp * cp));
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 14 + cp * 30, 4, "#1E293B");
        drawBlock(ctx, anim.toX, bodyY, 36, "#1E293B", "#64748B");
      } else {
        const bp = (p - 0.45) / 0.55;
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 22 + bp * 76, 8, "#334155");
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 14 + bp * 48, 4, "#CBD5E1");
        drawBurstSquares(ctx, anim.toX, anim.toY - 12, 16 + bp * 56, 8, 5, "#475569", "#F8FAFC", bp * 5);
      }
      ctx.restore();
    },
  },
  typhlosion: {
    moveName: "喷火风暴",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.3) {
        const cp = p / 0.3;
        drawBurstSquares(ctx, anim.fromX, anim.fromY - 40, 8 + cp * 24, 6, 4, "#DC2626", "#FEF08A", cp * 8);
      } else {
        const bp = (p - 0.3) / 0.7;
        for (let i = -1; i <= 1; i += 1) {
          const px = q(anim.toX + i * 26);
          const h = q(36 + Math.sin(bp * Math.PI) * (i === 0 ? 96 : 64));
          drawBeamRect(ctx, px, anim.toY - 8, px, anim.toY - h, "#DC2626", "#FEF08A", i === 0 ? 18 : 12);
        }
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 18 + bp * 66, 8, "#EA580C");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 16 + bp * 52, 8, 4, "#F97316", "#FFFFFF", bp * 7);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#B91C1C", "#F97316", "#FEF08A", 12),
  },
  crobat: {
    moveName: "剧毒十字",
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.45) {
        const fp = p / 0.45;
        const fx = q(lerp(anim.fromX, anim.toX, fp));
        const fy = q(lerp(anim.fromY, anim.toY, fp) - BODY_LIFT);
        drawBeamRect(ctx, fx - 14, fy - 14, fx + 14, fy + 14, "#6D28D9", "#F0ABFC", 8);
        drawBeamRect(ctx, fx - 14, fy + 14, fx + 14, fy - 14, "#6D28D9", "#F0ABFC", 8);
      } else {
        const bp = (p - 0.45) / 0.55;
        const span = q(18 + bp * 26);
        drawBeamRect(ctx, anim.toX - span, anim.toY - BODY_LIFT - span, anim.toX + span, anim.toY - BODY_LIFT + span, "#7E22CE", "#F5D0FE", 10);
        drawBeamRect(ctx, anim.toX - span, anim.toY - BODY_LIFT + span, anim.toX + span, anim.toY - BODY_LIFT - span, "#7E22CE", "#F5D0FE", 10);
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + bp * 42, 4, "#A855F7");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#6D28D9", "#A855F7", "#F5D0FE", 10),
  },
  heracross: {
    moveName: "超级角击",
    duration: 0.46,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.35) {
        const cp = p / 0.35;
        drawCrossStar(ctx, anim.fromX - 10, anim.fromY - BODY_LIFT, 8 + cp * 14, 4, "#2563EB", "#FFFFFF");
        drawPixelRing(ctx, anim.fromX, anim.fromY - 12, 8 + cp * 22, 4, "#60A5FA");
      } else {
        const bp = (p - 0.35) / 0.65;
        const tipX = q(lerp(anim.fromX, anim.toX, Math.min(1, bp * 1.6)));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, tipX, anim.toY - BODY_LIFT, "#1D4ED8", "#93C5FD", 14);
        drawBlock(ctx, tipX, anim.toY - BODY_LIFT, 18, "#1E40AF", "#FFFFFF");
        if (bp > 0.45) {
          const hp = (bp - 0.45) / 0.55;
          drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 16 + hp * 18, 6, "#3B82F6", "#FFFFFF");
          drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 10 + hp * 36, 6, 4, "#2563EB", "#BFDBFE", hp * 6);
        }
      }
      ctx.restore();
    },
  },
  skarmory: {
    moveName: "钢翼飞羽",
    duration: 0.48,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const featherOffsets = [-28, -14, 0, 14, 28];
      for (let i = 0; i < featherOffsets.length; i += 1) {
        const delay = i * 0.05;
        const lp = clamp01((p - delay) / 0.65);
        if (!localShown(lp)) continue;
        const lx = q(lerp(anim.fromX, anim.toX, lp));
        const ly = q(lerp(anim.fromY, anim.toY, lp) - BODY_LIFT + featherOffsets[i] * (1 - lp * 0.45));
        drawBeamRect(ctx, lx - 10, ly, lx + 10, ly, "#475569", "#F8FAFC", 8);
      }
      if (p > 0.45) {
        const bp = (p - 0.45) / 0.55;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 14, 4, "#CBD5E1", "#FFFFFF");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 10 + bp * 38, 4, "#94A3B8");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#475569", "#94A3B8", "#F8FAFC", 10),
  },
  kingdra: {
    moveName: "龙星水炮",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.28) {
        const cp = p / 0.28;
        drawBlock(ctx, anim.fromX - 12, anim.fromY - BODY_LIFT, 14 + cp * 16, "#0369A1", "#E0F2FE");
      } else {
        const bp = (p - 0.28) / 0.72;
        const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, bp * 1.45)));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, "#0284C7", "#E0F2FE", 18);
        for (let i = 0; i < 4; i += 1) {
          const t = clamp01(bp - i * 0.14);
          if (t <= 0) continue;
          const sx = q(lerp(anim.fromX, endX, t));
          const sy = q(anim.toY - BODY_LIFT + Math.sin(t * Math.PI * 4 + i) * 14);
          drawBlock(ctx, sx, sy, 10, "#1D4ED8", "#7DD3FC");
        }
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + bp * 54, 6, "#38BDF8");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#0369A1", "#38BDF8", "#E0F2FE", 12),
  },
  donphan: {
    moveName: "重轮撞击",
    duration: 0.48,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const bx = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.35)));
      const by = q(lerp(anim.fromY, anim.toY, Math.min(1, p * 1.35)) - BODY_LIFT);
      drawPixelRing(ctx, bx, by + 10, 16, 6, "#334155");
      drawBlock(ctx, bx, by, 26, "#475569", "#CBD5E1");
      drawBurstSquares(ctx, bx + 12, by + 10, 8 + p * 20, 4, 4, "#94A3B8", "#E2E8F0", p * 10);
      if (p > 0.55) {
        const bp = (p - 0.55) / 0.45;
        drawPixelRing(ctx, anim.toX, anim.toY - 8, 16 + bp * 52, 6, "#64748B");
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 12, 4, "#CBD5E1", "#FFFFFF");
      }
      ctx.restore();
    },
  },
  porygon2: {
    moveName: "三重攻击",
    duration: 0.5,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const colors: Array<[string, string, number]> = [
        ["#EF4444", "#FEF08A", -12],
        ["#38BDF8", "#E0F2FE", 0],
        ["#FACC15", "#FFFFFF", 12],
      ];
      const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      for (const [outer, core, oy] of colors) {
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT + oy, endX, anim.toY - BODY_LIFT + oy * 0.4, outer, core, 8);
      }
      if (p > 0.4) {
        const bp = (p - 0.4) / 0.6;
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + bp * 42, 6, 5, "#EC4899", "#FFFFFF", bp * 8);
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + bp * 42, 4, "#38BDF8");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#EC4899", "#38BDF8", "#FEF08A", 11),
  },
  boss_raikou: {
    moveName: "雷霆万钧",
    duration: 0.64,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      // 雷云聚集
      const cloudY = q(anim.toY - 178);
      drawBlock(ctx, anim.toX - 36, cloudY, 32, "#1E293B", "#475569");
      drawBlock(ctx, anim.toX, cloudY - 8, 40, "#0F172A", "#64748B");
      drawBlock(ctx, anim.toX + 36, cloudY, 32, "#1E293B", "#475569");
      if (p < 0.28) {
        const cp = p / 0.28;
        drawCrossStar(ctx, anim.toX, cloudY + 12, 10 + cp * 18, 4, "#FACC15", "#FFFFFF");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + cp * 48, 4, "#EAB308");
      } else {
        const bp = (p - 0.28) / 0.72;
        const strikes = [-44, 0, 44];
        for (let i = 0; i < strikes.length; i += 1) {
          const lp = clamp01((bp - i * 0.1) / 0.65);
          if (lp <= 0) continue;
          const bx = q(anim.toX + strikes[i]);
          const botY = q(lerp(cloudY + 16, anim.toY - 8, Math.min(1, lp * 2.2)));
          drawBeamRect(ctx, bx, cloudY + 16, bx, botY, "#CA8A04", "#FEF08A", i === 1 ? 20 : 14);
        }
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 22 + bp * 86, 8, "#FACC15");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 18 + bp * 66, 8, 6, "#EAB308", "#FFFFFF", bp * 8);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#CA8A04", "#FACC15", "#FFFFFF", 16),
  },
  blaziken: {
    moveName: "闪焰飞踢",
    duration: 0.46,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const arcX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.4)));
      const arcY = q(lerp(anim.fromY, anim.toY, Math.min(1, p * 1.4)) - BODY_LIFT - Math.sin(Math.min(1, p * 1.4) * Math.PI) * 56);
      drawBeamRect(ctx, anim.fromX, anim.fromY - 40, arcX, arcY, "#B91C1C", "#FACC15", 14);
      drawBlock(ctx, arcX, arcY, 20, "#DC2626", "#FEF08A");
      if (p > 0.48) {
        const bp = (p - 0.48) / 0.52;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 16 + bp * 20, 6, "#F97316", "#FEF9C3");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 14 + bp * 48, 6, "#DC2626");
      }
      ctx.restore();
    },
  },
  aggron: {
    moveName: "铁壁重撞",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      for (let i = 0; i < 3; i += 1) {
        const lp = clamp01((p - i * 0.14) / 0.55);
        if (lp <= 0) continue;
        const sx = q(lerp(anim.fromX, anim.toX, (i + 1) / 3));
        const h = q(Math.sin(Math.min(1, lp) * Math.PI) * (28 + i * 16) + 12);
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(sx - 10, q(anim.toY - h - 2), 20, h + 4);
        ctx.fillStyle = "#52525B";
        ctx.fillRect(sx - 8, q(anim.toY - h), 16, h);
        ctx.fillStyle = "#D4D4D8";
        ctx.fillRect(sx - 4, q(anim.toY - h), 6, Math.max(4, q(h * 0.65)));
      }
      drawPixelRing(ctx, anim.toX, anim.toY - 8, 16 + p * 56, 8, "#71717A");
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + p * 44, 6, 4, "#A1A1AA", "#F4F4F5", p * 5);
      ctx.restore();
    },
  },
  manectric: {
    moveName: "电磁风暴",
    duration: 0.48,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const radius = 16 + p * 52;
      drawPixelRing(ctx, anim.toX, anim.toY - 10, radius, 6, "#F59E0B");
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + p * 46, 6, 4, "#FACC15", "#FFFFFF", p * 10);
      if (p > 0.25) {
        const bp = (p - 0.25) / 0.75;
        drawBeamRect(ctx, anim.toX, anim.toY - 110, anim.toX, anim.toY - 8, "#D97706", "#FEF08A", 12 * (1 - bp * 0.4));
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 12, 4, "#FACC15", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#D97706", "#FACC15", "#FEF9C3", 11),
  },
  sharpedo: {
    moveName: "暗影咬碎",
    duration: 0.42,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.45) {
        const fp = p / 0.45;
        const wx = q(lerp(anim.fromX, anim.toX, fp));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, wx, anim.toY - BODY_LIFT, "#1D4ED8", "#93C5FD", 14);
        drawCrossStar(ctx, wx, anim.toY - BODY_LIFT, 12, 4, "#60A5FA", "#FFFFFF");
      } else {
        const bp = (p - 0.45) / 0.55;
        const gap = q(lerp(28, 4, Math.min(1, bp * 1.9)));
        for (let i = -2; i <= 2; i += 1) {
          drawBlock(ctx, anim.toX + i * 10, anim.toY - BODY_LIFT - gap, 10, "#1E3A8A", "#E0F2FE");
          drawBlock(ctx, anim.toX + i * 10, anim.toY - BODY_LIFT + gap, 10, "#1E3A8A", "#E0F2FE");
        }
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + bp * 42, 4, "#3B82F6");
      }
      ctx.restore();
    },
  },
  flygon: {
    moveName: "沙暴龙息",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, "#16A34A", "#BEF264", 12);
      // 沙龙卷旋涡环
      for (let i = 0; i < 3; i += 1) {
        drawPixelRing(ctx, anim.toX, anim.toY - 10 - i * 18, 12 + i * 6 + p * 28, 4, i % 2 === 0 ? "#84CC16" : "#D97706");
      }
      drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 10 + p * 46, 6, 4, "#A3E635", "#FEF08A", p * 9);
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#15803D", "#4ADE80", "#FEF08A", 11),
  },
  milotic: {
    moveName: "极光水幕",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      drawPixelRing(ctx, anim.fromX, anim.fromY - 12, 16 + p * 54, 6, "#7DD3FC");
      drawPixelRing(ctx, anim.toX, anim.toY - 12, 12 + p * 48, 4, "#F5D0FE");
      for (let i = 0; i < 6; i += 1) {
        const a = p * 5 + (i / 6) * Math.PI * 2;
        const px = q(anim.toX + Math.cos(a) * (16 + p * 38));
        const py = q(anim.toY - BODY_LIFT - Math.sin(p * Math.PI) * 18 + Math.sin(a) * 18);
        drawBlock(ctx, px, py, 12, i % 2 === 0 ? "#38BDF8" : "#F0ABFC", "#FFFFFF");
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#0284C7", "#7DD3FC", "#F5D0FE", 12),
  },
  absol: {
    moveName: "暗袭要害",
    duration: 0.44,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const span = q(lerp(10, 48, Math.min(1, p * 1.4)));
      drawBeamRect(ctx, anim.toX - span, anim.toY - BODY_LIFT + span * 0.6, anim.toX + span, anim.toY - BODY_LIFT - span * 0.6, "#1E293B", "#E2E8F0", 12);
      if (p > 0.35) {
        const bp = (p - 0.35) / 0.65;
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 16 + bp * 16, 6, "#475569", "#FFFFFF");
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 12 + bp * 42, 4, "#94A3B8");
      }
      ctx.restore();
    },
  },
  metagross: {
    moveName: "彗星拳",
    duration: 0.56,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.48) {
        const cp = p / 0.48;
        const sy = q(lerp(anim.toY - 170, anim.toY - BODY_LIFT, cp * cp));
        drawBeamRect(ctx, anim.toX + 24, sy - 32, anim.toX, sy, "#0284C7", "#E0F2FE", 16);
        drawBlock(ctx, anim.toX, sy, 32, "#0369A1", "#FFFFFF");
      } else {
        const bp = (p - 0.48) / 0.52;
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 18 + bp * 72, 8, "#38BDF8");
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 20 + bp * 16, 6, "#7DD3FC", "#FFFFFF");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 54, 8, 5, "#0284C7", "#E0F2FE", bp * 6);
      }
      ctx.restore();
    },
  },
  latios: {
    moveName: "洁净光芒",
    duration: 0.56,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.3) {
        const cp = p / 0.3;
        drawCrossStar(ctx, anim.fromX - 10, anim.fromY - BODY_LIFT, 12 + cp * 18, 6, "#60A5FA", "#FFFFFF");
        drawPixelRing(ctx, anim.fromX, anim.fromY - 12, 10 + cp * 26, 4, "#93C5FD");
      } else {
        const bp = (p - 0.3) / 0.7;
        const endX = q(lerp(anim.fromX, anim.toX, Math.min(1, bp * 1.45)));
        drawBeamRect(ctx, anim.fromX, anim.fromY - BODY_LIFT, endX, anim.toY - BODY_LIFT, "#2563EB", "#E0F2FE", 22);
        drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + bp * 62, 6, "#93C5FD");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 48, 6, 4, "#3B82F6", "#FFFFFF", bp * 7);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#1D4ED8", "#60A5FA", "#FFFFFF", 14),
  },
  garchomp: {
    moveName: "龙神俯冲",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const headX = q(lerp(anim.fromX, anim.toX, Math.min(1, p * 1.45)));
      const headY = q(lerp(anim.fromY - 76, anim.toY - 14, Math.min(1, p * 1.45)));
      drawBeamRect(ctx, anim.fromX, anim.fromY - 76, headX, headY, "#1E3A8A", "#F87171", 16);
      if (p > 0.45) {
        const bp = (p - 0.45) / 0.55;
        drawBeamRect(ctx, anim.toX - 28, anim.toY - BODY_LIFT - 22, anim.toX + 28, anim.toY - BODY_LIFT + 14, "#DC2626", "#FEF08A", 8);
        drawBeamRect(ctx, anim.toX - 28, anim.toY - BODY_LIFT - 6, anim.toX + 28, anim.toY - BODY_LIFT + 30, "#2563EB", "#FFFFFF", 8);
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + bp * 54, 8, 5, "#2563EB", "#FEF08A", bp * 7);
      }
      ctx.restore();
    },
  },
  rhyperior: {
    moveName: "岩石炮",
    duration: 0.54,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.25) {
        const cp = p / 0.25;
        drawBlock(ctx, anim.fromX - 18, anim.fromY - BODY_LIFT, 14 + cp * 18, "#7C2D12", "#FDBA74");
      } else {
        const bp = (p - 0.25) / 0.75;
        const bx = q(lerp(anim.fromX, anim.toX, Math.min(1, bp * 1.45)));
        const by = q(lerp(anim.fromY, anim.toY, Math.min(1, bp * 1.45)) - BODY_LIFT - Math.sin(Math.min(1, bp * 1.45) * Math.PI) * 24);
        drawBlock(ctx, bx, by, 28, "#9A3412", "#FDBA74");
        if (bp > 0.5) {
          const hp = (bp - 0.5) / 0.5;
          drawPixelRing(ctx, anim.toX, anim.toY - 10, 16 + hp * 64, 6, "#EA580C");
          drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + hp * 52, 8, 5, "#C2410C", "#FED7AA", hp * 6);
        }
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#7C2D12", "#C2410C", "#FDBA74", 14),
  },
  mamoswine: {
    moveName: "冰柱坠击",
    duration: 0.52,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      const spikes = [
        { ox: -34, maxH: 42, delay: 0.0 },
        { ox: 0, maxH: 68, delay: 0.1 },
        { ox: 34, maxH: 52, delay: 0.2 },
      ];
      for (const s of spikes) {
        const lp = clamp01((p - s.delay) / 0.6);
        if (lp <= 0) continue;
        const sx = q(anim.toX + s.ox);
        const h = q(s.maxH * Math.min(1, lp * 1.5));
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(sx - 10, q(anim.toY - h - 2), 20, h + 4);
        ctx.fillStyle = "#38BDF8";
        ctx.fillRect(sx - 8, q(anim.toY - h), 16, h);
        ctx.fillStyle = "#E0F2FE";
        ctx.fillRect(sx - 4, q(anim.toY - h), 6, Math.max(4, q(h * 0.65)));
      }
      drawPixelRing(ctx, anim.toX, anim.toY - 8, 14 + p * 54, 4, "#BAE6FD");
      ctx.restore();
    },
  },
  boss_palkia: {
    moveName: "亚空裂斩",
    duration: 0.64,
    drawCast(ctx, anim) {
      const p = progress(anim);
      ctx.save();
      if (p < 0.32) {
        const cp = p / 0.32;
        drawPixelRing(ctx, anim.toX, anim.toY - BODY_LIFT, 12 + cp * 50, 6, "#A21CAF");
        drawCrossStar(ctx, anim.toX, anim.toY - BODY_LIFT, 14 + cp * 24, 6, "#E879F9", "#FFFFFF");
      } else {
        const bp = (p - 0.32) / 0.68;
        const span = q(lerp(36, 92, Math.min(1, bp * 1.4)));
        drawBeamRect(ctx, anim.toX - span, anim.toY - 96, anim.toX + span, anim.toY + 12, "#86198F", "#F5D0FE", 20);
        drawBeamRect(ctx, anim.toX - span, anim.toY + 12, anim.toX + span, anim.toY - 96, "#A21CAF", "#FFFFFF", 14);
        drawPixelRing(ctx, anim.toX, anim.toY - 14, 24 + bp * 92, 8, "#E879F9");
        drawBurstSquares(ctx, anim.toX, anim.toY - BODY_LIFT, 20 + bp * 74, 8, 6, "#C026D3", "#FFFFFF", -bp * 7);
      }
      ctx.restore();
    },
    drawProjectile: makePixelProjectile("#86198F", "#E879F9", "#FFFFFF", 16),
  },
};

function localShown(lp: number): boolean {
  return lp > 0 && lp < 1;
}
