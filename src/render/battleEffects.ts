/**
 * SpinLegion 战斗特效、投射物与战场引导覆盖层渲染器（C05c）。
 *
 * 职责：
 * - 维护短生命周期的纯视觉特效（伤害/状态飘字、扩散光环、能量束/闪电链、居中横幅、震屏/红闪）；
 * - 绘制投射物、敌方异常状态（灼烧 / 减速 / 麻痹）、道馆防线与整备区站位引导；
 * - 严格遵守分层铁律：仅依赖 `../core/types` 与 `../data`，不包含任何业务数值逻辑。
 */

import type { GamePhase, PokemonType } from "../core/types";
import { POKEMON_TYPE_COLORS } from "../data";
import { getSpeciesSkillVfx } from "./skillVfxTypes";
import { drawPixelNormalAttack, drawPixelNormalProjectile } from "./pixelNormalAttacks";
import type {
  ActiveSkillAnim,
  SkillCastRequest,
  SkillProjectileRenderSpec,
} from "./skillVfxTypes";

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const OUTLINE_COLOR = "#18181B";
const UI_OUTLINE_COLOR = "#2B1E1A";
const FONT_FAMILY = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

export interface BattlefieldOverlayBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  prepMinX: number;
  prepMaxX: number;
  prepMinY: number;
  prepMaxY: number;
}

const DEFAULT_BOUNDS: BattlefieldOverlayBounds = {
  minX: 110,
  maxX: 1190,
  minY: 416,
  maxY: 488,
  prepMinX: 170,
  prepMaxX: 540,
  prepMinY: 422,
  prepMaxY: 482,
};

export type ProjectileVisual = SkillProjectileRenderSpec;

export interface FloatingText {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  strokeColor: string;
  size: number;
  age: number;
  duration: number;
  mergeKey?: string;
  numericValue?: number;
  prefix?: string;
  suffix?: string;
}

export interface RingPulse {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: string;
  lineWidth: number;
  age: number;
  duration: number;
}

export interface EnergyBeam {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  age: number;
  duration: number;
  /** 可选：锯齿闪电风格（用于电系连锁） */
  jagged?: boolean;
}

export interface CenterBanner {
  title: string;
  subtitle?: string;
  accentColor: string;
  age: number;
  duration: number;
}

export interface BattleEffectsState {
  floatingTexts: FloatingText[];
  ringPulses: RingPulse[];
  energyBeams: EnergyBeam[];
  skillAnims: ActiveSkillAnim[];
  nextSkillAnimSeq: number;
  banners: CenterBanner[];
  shakeTimer: number;
  shakeDuration: number;
  shakeIntensity: number;
  redFlashTimer: number;
  redFlashDuration: number;
}

export function createBattleEffectsState(): BattleEffectsState {
  return {
    floatingTexts: [],
    ringPulses: [],
    energyBeams: [],
    skillAnims: [],
    nextSkillAnimSeq: 1,
    banners: [],
    shakeTimer: 0,
    shakeDuration: 0,
    shakeIntensity: 0,
    redFlashTimer: 0,
    redFlashDuration: 0,
  };
}

export function clearBattleEffects(fx: BattleEffectsState): void {
  fx.floatingTexts.length = 0;
  fx.ringPulses.length = 0;
  fx.energyBeams.length = 0;
  fx.skillAnims.length = 0;
  fx.banners.length = 0;
  fx.shakeTimer = 0;
  fx.shakeDuration = 0;
  fx.shakeIntensity = 0;
  fx.redFlashTimer = 0;
  fx.redFlashDuration = 0;
}

export function spawnFloatingText(
  fx: BattleEffectsState,
  opts: {
    x: number;
    y: number;
    text: string;
    subText?: string;
    color: string;
    strokeColor?: string;
    size?: number;
    vx?: number;
    vy?: number;
    duration?: number;
    mergeKey?: string;
    numericValue?: number;
    prefix?: string;
    suffix?: string;
  },
): void {
  // 战斗伤害数字短窗合批，避免 4× / 群战时数字雪崩重叠
  if (opts.mergeKey && typeof opts.numericValue === "number") {
    for (let i = fx.floatingTexts.length - 1; i >= 0; i -= 1) {
      const existing = fx.floatingTexts[i];
      if (
        existing.mergeKey === opts.mergeKey &&
        existing.age < 0.16 &&
        typeof existing.numericValue === "number"
      ) {
        existing.numericValue += opts.numericValue;
        const prefix = opts.prefix ?? existing.prefix ?? "-";
        const suffix = opts.suffix ?? existing.suffix ?? "";
        existing.prefix = prefix;
        existing.suffix = suffix;
        existing.text = `${prefix}${existing.numericValue}${suffix}`;
        existing.age = Math.min(existing.age, 0.04);
        existing.size = Math.min(24, Math.max(existing.size, opts.size ?? 18) + 1);
        if (opts.subText) existing.subText = opts.subText;
        return;
      }
    }
  }

  // 限制最大同屏飘字数，避免极端密集战斗遮挡画面
  if (fx.floatingTexts.length >= 36) {
    fx.floatingTexts.shift();
  }

  // 分道错开：若附近已有刚生成的飘字，自动向上微调 Y 避免盖成一团
  let spawnY = opts.y;
  for (let pass = 0; pass < 3; pass += 1) {
    const crowded = fx.floatingTexts.some(
      (t) =>
        t.age < 0.35 &&
        Math.abs(t.x - opts.x) < 28 &&
        Math.abs(t.y - spawnY) < 18,
    );
    if (!crowded) break;
    spawnY -= 18;
  }

  fx.floatingTexts.push({
    x: opts.x,
    y: spawnY,
    vx: opts.vx ?? 0,
    vy: opts.vy ?? -56,
    text: opts.text,
    subText: opts.subText,
    color: opts.color,
    strokeColor: opts.strokeColor ?? UI_OUTLINE_COLOR,
    size: opts.size ?? 20,
    age: 0,
    duration: opts.duration ?? 0.9,
    mergeKey: opts.mergeKey,
    numericValue: opts.numericValue,
    prefix: opts.prefix,
    suffix: opts.suffix,
  });
}

export function spawnRingPulse(
  fx: BattleEffectsState,
  opts: {
    x: number;
    y: number;
    startR: number;
    endR: number;
    color: string;
    lineWidth?: number;
    duration?: number;
  },
): void {
  if (fx.ringPulses.length >= 48) {
    fx.ringPulses.shift();
  }
  fx.ringPulses.push({
    x: opts.x,
    y: opts.y,
    startR: opts.startR,
    endR: opts.endR,
    color: opts.color,
    lineWidth: opts.lineWidth ?? 4,
    age: 0,
    duration: opts.duration ?? 0.45,
  });
}

export function spawnEnergyBeam(
  fx: BattleEffectsState,
  opts: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color: string;
    duration?: number;
    jagged?: boolean;
  },
): void {
  if (fx.energyBeams.length >= 24) {
    fx.energyBeams.shift();
  }
  fx.energyBeams.push({
    fromX: opts.fromX,
    fromY: opts.fromY,
    toX: opts.toX,
    toY: opts.toY,
    color: opts.color,
    age: 0,
    duration: opts.duration ?? 0.42,
    jagged: opts.jagged,
  });
}

export function spawnCenterBanner(
  fx: BattleEffectsState,
  opts: {
    title: string;
    subtitle?: string;
    accentColor: string;
    duration?: number;
  },
): void {
  // 新横幅直接取代旧横幅，保持画面清爽
  fx.banners.length = 0;
  fx.banners.push({
    title: opts.title,
    subtitle: opts.subtitle,
    accentColor: opts.accentColor,
    age: 0,
    duration: opts.duration ?? 2.2,
  });
}

export function triggerScreenShake(
  fx: BattleEffectsState,
  duration: number,
  intensity: number,
  redFlash = false,
): void {
  fx.shakeTimer = Math.max(fx.shakeTimer, duration);
  fx.shakeDuration = Math.max(fx.shakeDuration, duration);
  fx.shakeIntensity = Math.max(fx.shakeIntensity, intensity);
  if (redFlash) {
    fx.redFlashTimer = Math.max(fx.redFlashTimer, 0.28);
    fx.redFlashDuration = 0.28;
  }
}

export function getScreenShakeOffset(
  fx: BattleEffectsState,
  timeSec: number,
): { dx: number; dy: number } {
  if (fx.shakeTimer <= 0 || fx.shakeDuration <= 0) {
    return { dx: 0, dy: 0 };
  }
  const ratio = Math.max(0, fx.shakeTimer / fx.shakeDuration);
  const amp = fx.shakeIntensity * ratio;
  return {
    dx: Math.sin(timeSec * 58) * amp,
    dy: Math.cos(timeSec * 49) * amp * 0.75,
  };
}

export function spawnSummonEffect(
  fx: BattleEffectsState,
  x: number,
  y: number,
  element: PokemonType,
  name: string,
  rarityColor: string,
): void {
  const elemColor = POKEMON_TYPE_COLORS[element] ?? "#FDE047";
  spawnRingPulse(fx, {
    x,
    y: y - 10,
    startR: 12,
    endR: 68,
    color: rarityColor,
    lineWidth: 6,
    duration: 0.6,
  });
  spawnRingPulse(fx, {
    x,
    y: y - 10,
    startR: 8,
    endR: 48,
    color: elemColor,
    lineWidth: 4,
    duration: 0.45,
  });
  spawnFloatingText(fx, {
    x,
    y: y - 54,
    text: `召唤 ${name}!`,
    color: rarityColor,
    size: 19,
    vy: -42,
    duration: 1.25,
  });
}

export function spawnAscensionProcEffect(
  fx: BattleEffectsState,
  req: {
    skillType: PokemonType;
    skillName: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
  },
): void {
  const color = POKEMON_TYPE_COLORS[req.skillType] ?? "#FACC15";
  spawnRingPulse(fx, {
    x: req.toX,
    y: req.toY - 12,
    startR: 12,
    endR: 62,
    color,
    lineWidth: 5,
    duration: 0.42,
  });
  spawnEnergyBeam(fx, {
    fromX: req.fromX,
    fromY: req.fromY - 22,
    toX: req.toX,
    toY: req.toY - 18,
    color,
    duration: 0.24,
    jagged: true,
  });
  spawnFloatingText(fx, {
    x: req.toX,
    y: req.toY - 54,
    text: `✦ ${req.skillName}!`,
    color,
    strokeColor: OUTLINE_COLOR,
    size: 13,
    vy: -32,
    duration: 0.8,
  });
}

export function spawnAbsorbEffect(
  fx: BattleEffectsState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  lvGained: number,
  evolvedName?: string,
): void {
  spawnEnergyBeam(fx, {
    fromX,
    fromY: fromY - 24,
    toX,
    toY: toY - 24,
    color: "#F5B82E",
    duration: 0.55,
  });
  spawnRingPulse(fx, {
    x: toX,
    y: toY - 18,
    startR: 16,
    endR: 78,
    color: "#F5B82E",
    lineWidth: 6,
    duration: 0.6,
  });
  spawnFloatingText(fx, {
    x: toX,
    y: toY - 62,
    text: `Absorb +${lvGained} LV`,
    color: "#FDE047",
    size: 22,
    vy: -44,
    duration: 1.35,
  });

  if (evolvedName) {
    spawnRingPulse(fx, {
      x: toX,
      y: toY - 20,
      startR: 10,
      endR: 112,
      color: "#FFF3B0",
      lineWidth: 7,
      duration: 0.9,
    });
    spawnRingPulse(fx, {
      x: toX,
      y: toY - 20,
      startR: 26,
      endR: 92,
      color: "#F59E0B",
      lineWidth: 5,
      duration: 0.78,
    });
    spawnFloatingText(fx, {
      x: toX,
      y: toY - 94,
      text: `进化！${evolvedName}!`,
      color: "#FFF7D6",
      strokeColor: "#B45309",
      size: 26,
      vy: -36,
      duration: 1.9,
    });
    triggerScreenShake(fx, 0.22, 4, false);
  }
}

export function spawnHeldItemAwakeningEffect(
  fx: BattleEffectsState,
  x: number,
  y: number,
  itemName: string,
): void {
  spawnRingPulse(fx, {
    x,
    y: y - 16,
    startR: 14,
    endR: 96,
    color: "#FACC15",
    lineWidth: 7,
    duration: 0.75,
  });
  spawnRingPulse(fx, {
    x,
    y: y - 16,
    startR: 22,
    endR: 72,
    color: "#EC4899",
    lineWidth: 4,
    duration: 0.62,
  });
  spawnFloatingText(fx, {
    x,
    y: y - 78,
    text: `装备「${itemName}」!`,
    color: "#FDE047",
    strokeColor: "#92400E",
    size: 22,
    vy: -38,
    duration: 1.7,
  });
}

export function spawnSkillCastAnim(
  fx: BattleEffectsState,
  req: SkillCastRequest,
): void {
  if (fx.skillAnims.length >= 64) {
    fx.skillAnims.shift();
  }
  const isSkill = req.isSkill === true;
  const spec = isSkill ? getSpeciesSkillVfx(req.speciesId) : undefined;
  const id = fx.nextSkillAnimSeq;
  fx.nextSkillAnimSeq += 1;
  fx.skillAnims.push({
    id,
    speciesId: req.speciesId,
    evolutionStage: req.evolutionStage ?? 1,
    element: req.element,
    fromX: req.fromX,
    fromY: req.fromY,
    toX: req.toX,
    toY: req.toY,
    age: 0,
    duration: isSkill ? (spec ? Math.max(0.22, spec.duration) : 0.34) : 0.22,
    isCrit: req.isCrit === true,
    isAoe: req.isAoe === true,
    isRanged: req.isRanged === true,
    isSkill,
    seed: ((id * 2654435761) >>> 0) % 10000,
  });
}

export function updateBattleEffects(fx: BattleEffectsState, dt: number): void {
  const safeDt = Math.max(0, Math.min(0.25, dt));

  for (let i = fx.skillAnims.length - 1; i >= 0; i -= 1) {
    const anim = fx.skillAnims[i];
    anim.age += safeDt;
    if (anim.age >= anim.duration) {
      fx.skillAnims.splice(i, 1);
    }
  }

  for (let i = fx.floatingTexts.length - 1; i >= 0; i -= 1) {
    const item = fx.floatingTexts[i];
    item.age += safeDt;
    item.x += item.vx * safeDt;
    item.y += item.vy * safeDt;
    item.vy *= Math.pow(0.28, safeDt);
    if (item.age >= item.duration) {
      fx.floatingTexts.splice(i, 1);
    }
  }

  for (let i = fx.ringPulses.length - 1; i >= 0; i -= 1) {
    const ring = fx.ringPulses[i];
    ring.age += safeDt;
    if (ring.age >= ring.duration) {
      fx.ringPulses.splice(i, 1);
    }
  }

  for (let i = fx.energyBeams.length - 1; i >= 0; i -= 1) {
    const beam = fx.energyBeams[i];
    beam.age += safeDt;
    if (beam.age >= beam.duration) {
      fx.energyBeams.splice(i, 1);
    }
  }

  for (let i = fx.banners.length - 1; i >= 0; i -= 1) {
    const banner = fx.banners[i];
    banner.age += safeDt;
    if (banner.age >= banner.duration) {
      fx.banners.splice(i, 1);
    }
  }

  if (fx.shakeTimer > 0) {
    fx.shakeTimer = Math.max(0, fx.shakeTimer - safeDt);
    if (fx.shakeTimer === 0) {
      fx.shakeIntensity = 0;
      fx.shakeDuration = 0;
    }
  }

  if (fx.redFlashTimer > 0) {
    fx.redFlashTimer = Math.max(0, fx.redFlashTimer - safeDt);
    if (fx.redFlashTimer === 0) {
      fx.redFlashDuration = 0;
    }
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * 绘制道馆防线与整备区阵地引导覆盖层。
 */
export function drawBattlefieldOverlays(
  ctx: CanvasRenderingContext2D,
  phase: GamePhase,
  timeSec: number,
  dragHoverPos: { x: number; y: number } | null = null,
  bounds: BattlefieldOverlayBounds = DEFAULT_BOUNDS,
  inspectorOpen = false,
): void {
  ctx.save();

  // 1) 左侧道馆防线（x = bounds.minX）
  const linePulse = 0.55 + 0.25 * Math.sin(timeSec * 3.4);
  ctx.save();
  ctx.strokeStyle = `rgba(239, 68, 68, ${linePulse.toFixed(2)})`;
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.moveTo(bounds.minX, bounds.minY - 12);
  ctx.lineTo(bounds.minX, bounds.maxY + 24);
  ctx.stroke();
  ctx.restore();

  // 防线小盾牌角标
  const shieldX = bounds.minX;
  const shieldY = bounds.minY - 24;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(shieldX, shieldY - 14);
  ctx.lineTo(shieldX + 12, shieldY - 9);
  ctx.lineTo(shieldX + 10, shieldY + 6);
  ctx.lineTo(shieldX, shieldY + 14);
  ctx.lineTo(shieldX - 10, shieldY + 6);
  ctx.lineTo(shieldX - 12, shieldY - 9);
  ctx.closePath();
  ctx.fillStyle = "#EF4444";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE_COLOR;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.fillStyle = "#FFFDF5";
  ctx.font = `900 10px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("守", shieldX, shieldY);
  ctx.restore();

  // 2) 整备阶段我方阵地虚线框
  if (phase === "prep" || phase === "spinning") {
    const px = bounds.prepMinX - 24;
    const py = bounds.prepMinY - 24;
    const pw = bounds.prepMaxX - bounds.prepMinX + 48;
    const ph = bounds.prepMaxY - bounds.prepMinY + 52;

    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = dragHoverPos
      ? "rgba(250, 204, 21, 0.14)"
      : "rgba(255, 253, 245, 0.12)";
    ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = dragHoverPos
      ? "rgba(245, 184, 46, 0.85)"
      : "rgba(255, 253, 245, 0.52)";
    ctx.stroke();
    ctx.restore();

    // 阵地标题小贴纸（移至阵型下方空白区，避免挡住宝可梦头顶与等级）
    const tagText = dragHoverPos ? "松开调整站位 · 拖到同伴身上可吞噬" : "我方布阵区（可拖拽 / 点击查看）";
    ctx.save();
    ctx.font = `800 12px ${FONT_FAMILY}`;
    const tagW = ctx.measureText(tagText).width + 24;
    const minTagX = inspectorOpen ? 378 : px + 8;
    const desiredX = px + (pw - tagW) / 2;
    const tagX = Math.max(minTagX, Math.round(desiredX));
    const tagY = py + ph + 8;
    ctx.beginPath();
    roundRectPath(ctx, tagX, tagY, tagW, 24, 12);
    ctx.fillStyle = dragHoverPos ? "rgba(43, 30, 26, 0.78)" : "rgba(43, 30, 26, 0.56)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = dragHoverPos ? "rgba(250, 204, 21, 0.9)" : "rgba(255, 253, 245, 0.65)";
    ctx.stroke();
    ctx.fillStyle = "#FFFDF5";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagText, tagX + tagW / 2, tagY + 12.5);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 绘制敌方异常状态视觉（灼烧火苗 / 减速冰环 / 麻痹电星）。
 */
export function drawEnemyStatusEffects(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isBoss: boolean,
  burnTimer: number,
  slowTimer: number,
  stunTimer: number,
  timeSec: number,
): void {
  const scale = isBoss ? 1.45 : 1;

  if (slowTimer > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 28 * scale, 10 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -timeSec * 28;
    ctx.stroke();
    ctx.restore();
  }

  if (burnTimer > 0) {
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      const phase = timeSec * 7 + i * 2.1;
      const fx = Math.round((x + Math.sin(phase * 0.9) * 18 * scale) / 2) * 2;
      const fy = Math.round((y - 16 * scale - ((phase * 18) % (38 * scale))) / 2) * 2;
      const s = Math.max(4, Math.round((6 - ((phase * 2) % 2.5)) * scale / 2) * 2);
      const half = Math.round(s / 2);
      ctx.fillStyle = "#18181B";
      ctx.fillRect(fx - half - 2, fy - half - 2, s + 4, s + 4);
      ctx.fillStyle = i % 2 === 0 ? "#F97316" : "#EF4444";
      ctx.fillRect(fx - half, fy - half, s, s);
      ctx.fillStyle = "#FEF08A";
      ctx.fillRect(fx - Math.max(1, half - 2), fy - Math.max(1, half - 2), Math.max(2, s - 4), Math.max(2, s - 4));
    }
    ctx.restore();
  }

  if (stunTimer > 0) {
    ctx.save();
    const orbitY = y - 58 * scale;
    for (let i = 0; i < 3; i += 1) {
      const angle = timeSec * 8 + (i * Math.PI * 2) / 3;
      const sx = Math.round((x + Math.cos(angle) * 20 * scale) / 2) * 2;
      const sy = Math.round((orbitY + Math.sin(angle) * 6 * scale) / 2) * 2;
      ctx.fillStyle = OUTLINE_COLOR;
      ctx.fillRect(sx - 6, sy - 2, 12, 4);
      ctx.fillRect(sx - 2, sy - 6, 4, 12);
      ctx.fillStyle = "#FACC15";
      ctx.fillRect(sx - 4, sy - 1, 8, 2);
      ctx.fillRect(sx - 1, sy - 4, 2, 8);
      ctx.fillStyle = "#FFFDF5";
      ctx.fillRect(sx - 1, sy - 1, 2, 2);
    }
    ctx.restore();
  }
}

/**
 * 绘制战场上的全部投射物（优先调用物种专属投射物渲染器，缺失时回退默认属性光球）。
 */
export function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  projectiles: readonly ProjectileVisual[],
  timeSec = 0,
): void {
  if (projectiles.length === 0) return;

  ctx.save();
  for (const proj of projectiles) {
    // 满蓝大招投射物走物种专属特效；瞬发雷柱技（未定义 drawProjectile）跳过默认弹体
    if (proj.isSkill) {
      const customSpec = proj.speciesId ? getSpeciesSkillVfx(proj.speciesId) : undefined;
      if (customSpec) {
        if (customSpec.drawProjectile) {
          ctx.save();
          try {
            customSpec.drawProjectile(ctx, proj, timeSec);
          } finally {
            ctx.restore();
          }
        }
        continue;
      }
    } else {
      ctx.save();
      try {
        drawPixelNormalProjectile(ctx, proj, timeSec);
      } finally {
        ctx.restore();
      }
      continue;
    }

    // 未注册大招投射物的像素回退弹体（4px 网格对齐 + 硬黑边 + 尾迹方块）
    const color = proj.team === "enemy" ? "#A855F7" : (POKEMON_TYPE_COLORS[proj.element] ?? proj.colorHex);
    const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
    const size = proj.isSkill ? 12 : proj.aoeRadius > 0 ? 10 : 8;
    const px = Math.round(proj.x / 2) * 2;
    const py = Math.round(proj.y / 2) * 2;

    for (let i = 3; i >= 1; i -= 1) {
      const tx = Math.round((px - Math.cos(angle) * i * 7) / 2) * 2;
      const ty = Math.round((py - Math.sin(angle) * i * 7) / 2) * 2;
      const ts = Math.max(4, size - i * 2);
      ctx.globalAlpha = 0.25 + (3 - i) * 0.16;
      ctx.fillStyle = color;
      ctx.fillRect(tx - Math.round(ts / 2), ty - Math.round(ts / 2), ts, ts);
    }

    ctx.globalAlpha = 1;
    const half = Math.round(size / 2);
    ctx.fillStyle = OUTLINE_COLOR;
    ctx.fillRect(px - half - 2, py - half - 2, size + 4, size + 4);
    ctx.fillStyle = color;
    ctx.fillRect(px - half, py - half, size, size);
    ctx.fillStyle = "#FFFDF5";
    ctx.fillRect(px - half + 1, py - half + 1, Math.max(2, half - 1), Math.max(2, half - 1));
  }
  ctx.restore();
}

/**
 * 绘制全部短生命周期视觉特效：专属技能动画、像素普攻、能量束、光环、飘字、受击红边、居中波次横幅。
 */
export function drawBattleEffects(
  ctx: CanvasRenderingContext2D,
  fx: BattleEffectsState,
): void {
  // 0) 普攻走轻快像素打击；满蓝技能走物种专属大招演出 + 像素爆发方环
  for (const anim of fx.skillAnims) {
    if (!anim.isSkill) {
      ctx.save();
      try {
        drawPixelNormalAttack(ctx, anim);
      } finally {
        ctx.restore();
      }
      continue;
    }

    const t = Math.min(1, anim.age / Math.max(0.01, anim.duration));
    if (t < 0.35) {
      const burst = Math.round(16 + t * 80);
      const bx = Math.round(anim.fromX) - Math.round(burst / 2);
      const by = Math.round(anim.fromY - 24) - Math.round(burst / 2);
      ctx.save();
      ctx.globalAlpha = (1 - t / 0.35) * 0.75;
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 4;
      ctx.strokeRect(bx, by, burst, burst);
      ctx.restore();
    }

    const spec = getSpeciesSkillVfx(anim.speciesId);
    if (spec) {
      ctx.save();
      try {
        spec.drawCast(ctx, anim);
      } finally {
        ctx.restore();
      }
    } else {
      const color = POKEMON_TYPE_COLORS[anim.element] ?? "#FDE047";
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = OUTLINE_COLOR;
      ctx.lineWidth = 6;
      ctx.strokeRect(anim.toX - 20 - t * 18, anim.toY - 40 - t * 18, 40 + t * 36, 40 + t * 36);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(anim.toX - 20 - t * 18, anim.toY - 40 - t * 18, 40 + t * 36, 40 + t * 36);
      ctx.restore();
    }
  }

  // 1) 能量束 / 闪电链
  for (const beam of fx.energyBeams) {
    const t = Math.min(1, beam.age / beam.duration);
    const alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const traceBeam = (): void => {
      ctx.beginPath();
      ctx.moveTo(beam.fromX, beam.fromY);
      if (beam.jagged) {
        const segs = 4;
        for (let i = 1; i < segs; i += 1) {
          const p = i / segs;
          const bx = beam.fromX + (beam.toX - beam.fromX) * p;
          const by = beam.fromY + (beam.toY - beam.fromY) * p;
          const offset = i % 2 === 0 ? -10 : 10;
          ctx.lineTo(bx + offset * 0.5, by + offset);
        }
      }
      ctx.lineTo(beam.toX, beam.toY);
    };

    traceBeam();
    ctx.strokeStyle = OUTLINE_COLOR;
    ctx.lineWidth = 10 * (1 - t * 0.45);
    ctx.stroke();

    traceBeam();
    ctx.strokeStyle = beam.color;
    ctx.lineWidth = 6 * (1 - t * 0.45);
    ctx.stroke();

    traceBeam();
    ctx.strokeStyle = "#FFFDF5";
    ctx.lineWidth = 2.5 * (1 - t * 0.45);
    ctx.stroke();
    ctx.restore();
  }

  // 2) 扩散光环
  for (const ring of fx.ringPulses) {
    const t = Math.min(1, ring.age / ring.duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const r = ring.startR + (ring.endR - ring.startR) * eased;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.lineWidth * (1 - t * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // 3) 伤害 / 状态飘字
  for (const ft of fx.floatingTexts) {
    const t = Math.min(1, ft.age / ft.duration);
    const popScale = t < 0.14 ? 0.7 + (t / 0.14) * 0.48 : Math.max(0.95, 1.18 - (t - 0.14) * 0.55);
    const alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ft.x, ft.y);
    ctx.scale(popScale, popScale);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.font = `900 ${ft.size}px ${FONT_FAMILY}`;
    ctx.lineWidth = Math.max(4, ft.size * 0.24);
    ctx.strokeStyle = ft.strokeColor;
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, 0, 0);

    if (ft.subText) {
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = UI_OUTLINE_COLOR;
      ctx.strokeText(ft.subText, 0, -ft.size * 0.72);
      ctx.fillStyle = "#FFF7D6";
      ctx.fillText(ft.subText, 0, -ft.size * 0.72);
    }
    ctx.restore();
  }

  // 4) 受击 / 防线突破红边闪屏
  if (fx.redFlashTimer > 0 && fx.redFlashDuration > 0) {
    const alpha = Math.min(0.45, (fx.redFlashTimer / fx.redFlashDuration) * 0.45);
    ctx.save();
    ctx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 28;
    ctx.strokeRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }

  // 5) 居中波次 / Boss 警告 / 通关横幅
  for (const banner of fx.banners) {
    const t = Math.min(1, banner.age / banner.duration);
    const enter = t < 0.14 ? t / 0.14 : 1;
    const exit = t > 0.8 ? (1 - t) / 0.2 : 1;
    const alpha = Math.min(enter, exit);
    const y = 166 + (1 - enter) * -18;
    const w = 520;
    const h = banner.subtitle ? 84 : 62;
    const x = (LOGICAL_WIDTH - w) / 2;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    // 阴影
    ctx.beginPath();
    roundRectPath(ctx, x + 3, y + 7, w, h, 22);
    ctx.fillStyle = "rgba(27, 18, 24, 0.35)";
    ctx.fill();
    // 主体
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fillStyle = "#FFF9E8";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = UI_OUTLINE_COLOR;
    ctx.stroke();

    // 左侧色条
    ctx.beginPath();
    roundRectPath(ctx, x + 8, y + 8, 12, h - 16, 6);
    ctx.fillStyle = banner.accentColor;
    ctx.fill();
    // 右侧色条
    ctx.beginPath();
    roundRectPath(ctx, x + w - 20, y + 8, 12, h - 16, 6);
    ctx.fillStyle = banner.accentColor;
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.font = `900 28px ${FONT_FAMILY}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = UI_OUTLINE_COLOR;
    ctx.strokeText(banner.title, LOGICAL_WIDTH / 2, banner.subtitle ? y + 30 : y + h / 2 + 1);
    ctx.fillStyle = banner.accentColor;
    ctx.fillText(banner.title, LOGICAL_WIDTH / 2, banner.subtitle ? y + 30 : y + h / 2 + 1);

    if (banner.subtitle) {
      ctx.font = `800 14px ${FONT_FAMILY}`;
      ctx.fillStyle = "#6B4A2F";
      ctx.fillText(banner.subtitle, LOGICAL_WIDTH / 2, y + 60);
    }
    ctx.restore();
  }
}
