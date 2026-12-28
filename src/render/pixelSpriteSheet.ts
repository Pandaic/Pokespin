/**
 * SpinLegion 像素精灵表动画加载与渲染器（P11-Base）。
 *
 * 读取 `assets/sheets/sheets.json` 与 52 张来自 PMDCollab/SpriteCollab 的多帧像素精灵表：
 * - `idle`（待机呼吸）/ `walk`（移动）/ `attack`（普通攻击）/ `skill`（满蓝施法）/ `hurt`（受击）；
 * - 全部使用 `imageSmoothingEnabled = false` + 整数坐标采样，确保边缘锐利无糊化；
 * - 严禁 `ctx.shadowBlur` / `ctx.filter`，确保 4x 倍速流畅 60fps；
 * - 任一精灵表加载失败仅告警跳过，调用方自动回退 `drawSprite` 静态像素图。
 */

import type { EvolutionStage } from "../core/types";

export type PixelAnimClipName = "idle" | "walk" | "attack" | "skill" | "hurt";

export interface PixelClipMeta {
  y: number;
  frameW: number;
  frameH: number;
  frames: number;
  /** 每一帧的持续 tick 数（1 tick = 1/60 秒） */
  durations: number[];
}

export interface PixelSheetEntry {
  path: string;
  footRatio: number;
  clips: Record<PixelAnimClipName, PixelClipMeta>;
}

export type PixelSheetsManifest = Record<string, PixelSheetEntry>;

export interface LoadedPixelSheetStore {
  has(assetKey: string): boolean;
  getEntry(assetKey: string): PixelSheetEntry | undefined;
  getImage(assetKey: string): HTMLImageElement | undefined;
  getLoadedCount(): number;
}

export interface DrawPixelUnitOptions {
  /** 整数倍像素缩放系数（建议 2.0 ~ 3.2） */
  scale?: number;
  alpha?: number;
  /** 地面稀有度像素环颜色 */
  rarityColor?: string;
  /** 是否处于受击闪白帧 */
  hitFlash?: boolean;
  /** 是否为 Boss（绘制像素暗紫光晕底座） */
  isBoss?: boolean;
  /** 护盾比例 0..1 */
  shieldRatio?: number;
  /** 进化星标 1..3 */
  evolutionStage?: EvolutionStage;
  /** 是否持有携带道具 */
  hasHeldItem?: boolean;
  /** 等级角标 */
  level?: number;
  /** 生命比例 0..1（undefined 时不绘制血条） */
  hpRatio?: number;
  /** 蓝条比例 0..1（undefined 时不绘制蓝条，一阶无技能单位必须传 undefined） */
  manaRatio?: number;
  /** 是否正处于满蓝高亮 / 施法中 */
  manaGlow?: boolean;
  /** 是否绘制地面像素阴影 */
  shadow?: boolean;
}

const OUTLINE = "#18181B";
const PIXEL_FONT = '"Zpix", "Segoe UI", "Microsoft YaHei", monospace';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    let done = false;
    const finish = (res: HTMLImageElement | null): void => {
      if (done) return;
      done = true;
      img.onload = null;
      img.onerror = null;
      resolve(res);
    };
    img.onload = () => finish(img);
    img.onerror = () => {
      console.warn(`[pixelSpriteSheet] 加载失败，已回退静态像素图: ${src}`);
      finish(null);
    };
    img.src = src;
  });
}

export interface LoadPixelSheetStoreOptions {
  /** 并发加载上限（默认 16，防止 iOS WebKit 同时发起过多请求超时） */
  concurrency?: number;
  /** 进度回调（每完成一张精灵表触发一次） */
  onProgress?: (loaded: number, total: number) => void;
}

export async function loadPixelSheetStore(
  manifestUrl = "assets/sheets/sheets.json",
  options: LoadPixelSheetStoreOptions = {},
): Promise<LoadedPixelSheetStore> {
  let manifest: PixelSheetsManifest = {};
  try {
    const resp = await fetch(manifestUrl);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const raw: unknown = await resp.json();
    if (typeof raw === "object" && raw !== null) {
      manifest = raw as PixelSheetsManifest;
    }
  } catch (err) {
    console.warn(`[pixelSpriteSheet] 无法加载精灵表清单 ${manifestUrl}:`, err);
    return {
      has: () => false,
      getEntry: () => undefined,
      getImage: () => undefined,
      getLoadedCount: () => 0,
    };
  }

  const images = new Map<string, HTMLImageElement>();
  const entries = Object.entries(manifest);
  if (typeof Image !== "undefined" && entries.length > 0) {
    const concurrency = Math.max(1, Math.floor(options.concurrency ?? 16));
    let cursor = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      while (cursor < entries.length) {
        const idx = cursor;
        cursor += 1;
        const [key, entry] = entries[idx];
        if (entry && typeof entry.path === "string") {
          const img = await loadImage(entry.path);
          if (img) {
            images.set(key, img);
          }
        }
        done += 1;
        options.onProgress?.(done, entries.length);
      }
    };
    const workers = Array.from(
      { length: Math.min(concurrency, entries.length) },
      () => worker(),
    );
    await Promise.all(workers);
  }

  return {
    has: (assetKey: string): boolean => Boolean(manifest[assetKey] && images.has(assetKey)),
    getEntry: (assetKey: string): PixelSheetEntry | undefined => manifest[assetKey],
    getImage: (assetKey: string): HTMLImageElement | undefined => images.get(assetKey),
    getLoadedCount: (): number => images.size,
  };
}

function resolveFrameIndex(
  clipMeta: PixelClipMeta,
  clipName: PixelAnimClipName,
  animTimeSec: number,
): number {
  const count = Math.max(1, clipMeta.frames);
  if (count === 1) return 0;

  const durs = clipMeta.durations.length > 0 ? clipMeta.durations : [8];
  let totalTicks = 0;
  for (let i = 0; i < count; i += 1) {
    totalTicks += Math.max(1, durs[i % durs.length]);
  }
  const totalSec = totalTicks / 60;
  const looping = clipName === "idle" || clipName === "walk";
  const safeT = Math.max(0, animTimeSec);
  const tTicks = looping
    ? ((safeT % Math.max(0.01, totalSec)) * 60)
    : Math.min(totalTicks - 0.01, safeT * 60);

  let acc = 0;
  for (let i = 0; i < count; i += 1) {
    acc += Math.max(1, durs[i % durs.length]);
    if (tTicks < acc) return i;
  }
  return count - 1;
}

/** 像素化矩形条（2px 深黑硬边框 + 顶部 1px 高光） */
function drawPixelBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fill: string,
  bg: string,
  highlight?: string,
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  const fillW = Math.round((rw - 2) * clamped);

  ctx.fillStyle = OUTLINE;
  ctx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);
  ctx.fillStyle = bg;
  ctx.fillRect(rx, ry, rw, rh);
  if (fillW > 0) {
    ctx.fillStyle = fill;
    ctx.fillRect(rx + 1, ry + 1, fillW, Math.max(1, rh - 2));
    if (highlight && rh >= 4) {
      ctx.fillStyle = highlight;
      ctx.fillRect(rx + 1, ry + 1, fillW, 1);
    }
  }
}

export function drawPixelSheetFrame(
  ctx: CanvasRenderingContext2D,
  store: LoadedPixelSheetStore,
  assetKey: string,
  clip: PixelAnimClipName,
  x: number,
  y: number,
  animTimeSec: number,
  opts: DrawPixelUnitOptions = {},
): boolean {
  const entry = store.getEntry(assetKey);
  const img = store.getImage(assetKey);
  if (!entry || !img) return false;

  const clipMeta = entry.clips[clip] ?? entry.clips.idle;
  if (!clipMeta) return false;

  const frameIdx = resolveFrameIndex(clipMeta, clip, animTimeSec);
  const scale = opts.scale ?? 2.2;
  const dw = Math.round(clipMeta.frameW * scale);
  const dh = Math.round(clipMeta.frameH * scale);
  const footAnchor = Math.round(dh * entry.footRatio);
  const rx = Math.round(x);
  const ry = Math.round(y);
  const drawX = Math.round(rx - dw / 2);
  const drawY = Math.round(ry - footAnchor);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (opts.alpha !== undefined) {
    ctx.globalAlpha *= Math.max(0, Math.min(1, opts.alpha));
  }

  // 1) 地面像素阴影块（替代平滑椭圆）
  if (opts.shadow !== false) {
    const sw = opts.isBoss ? 52 : 34;
    ctx.fillStyle = "rgba(24, 24, 27, 0.32)";
    ctx.fillRect(rx - Math.round(sw / 2), ry - 3, sw, 6);
    ctx.fillRect(rx - Math.round(sw / 2) + 4, ry - 5, sw - 8, 10);
  }

  // 2) Boss / 稀有度像素底座光框
  if (opts.isBoss) {
    ctx.fillStyle = "rgba(192, 38, 211, 0.32)";
    ctx.fillRect(rx - 30, ry - 6, 60, 12);
    ctx.fillStyle = "#C026D3";
    ctx.fillRect(rx - 32, ry - 2, 4, 4);
    ctx.fillRect(rx + 28, ry - 2, 4, 4);
  } else if (opts.rarityColor) {
    ctx.fillStyle = opts.rarityColor;
    ctx.globalAlpha *= 0.36;
    ctx.fillRect(rx - 20, ry - 2, 40, 4);
    ctx.globalAlpha = opts.alpha ?? 1;
  }

  // 3) 受击轻抖 + 帧绘制
  const hitJitter = opts.hitFlash ? (Math.floor(animTimeSec * 40) % 2 === 0 ? -3 : 3) : 0;
  ctx.drawImage(
    img,
    frameIdx * clipMeta.frameW,
    clipMeta.y,
    clipMeta.frameW,
    clipMeta.frameH,
    drawX + hitJitter,
    drawY,
    dw,
    dh,
  );

  // 4) 受击像素闪白条纹（无 filter / shadowBlur）
  if (opts.hitFlash) {
    ctx.fillStyle = "rgba(255, 253, 245, 0.55)";
    ctx.fillRect(rx - 14 + hitJitter, drawY + Math.round(dh * 0.25), 28, Math.round(dh * 0.45));
  }

  // 5) 护盾像素气泡方框
  if (opts.shieldRatio && opts.shieldRatio > 0) {
    ctx.strokeStyle = "#7DD3FC";
    ctx.lineWidth = 3;
    ctx.strokeRect(rx - 26, ry - 58, 52, 56);
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.fillRect(rx - 26, ry - 58, 52, 56);
  }

  // 6) 头顶像素血条 + 蓝条（仅当 manaRatio !== undefined 时绘制蓝条！）
  const headY = ry - Math.max(46, Math.round(entry.clips.idle.frameH * scale * 0.66));
  const barW = opts.isBoss ? 68 : 42;
  const barX = rx - Math.round(barW / 2);

  if (opts.hpRatio !== undefined) {
    const hpColor = opts.isBoss
      ? "#E879F9"
      : opts.hpRatio > 0.5
        ? "#4ADE80"
        : opts.hpRatio > 0.25
          ? "#FACC15"
          : "#EF4444";
    const hpHi = opts.isBoss ? "#FAE8FF" : "#DCFCE7";
    drawPixelBar(ctx, barX, headY - 8, barW, 7, opts.hpRatio, hpColor, "#1F2937", hpHi);
  }

  if (opts.manaRatio !== undefined) {
    const manaFill = opts.manaGlow ? "#7DD3FC" : "#38BDF8";
    const manaHi = opts.manaGlow ? "#FFFFFF" : "#BAE6FD";
    drawPixelBar(ctx, barX, headY, barW, 5, opts.manaRatio, manaFill, "#0C4A6E", manaHi);
  }

  // 7) 进化星标 + 等级像素小徽章
  if (opts.level !== undefined) {
    const badgeY = opts.hpRatio !== undefined ? headY - 19 : headY - 9;
    ctx.font = `bold 10px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lvText = `Lv${opts.level}`;
    ctx.fillStyle = OUTLINE;
    ctx.fillText(lvText, rx + 1, badgeY + 1);
    ctx.fillStyle = opts.evolutionStage && opts.evolutionStage >= 3
      ? "#FDE047"
      : opts.evolutionStage === 2
        ? "#7DD3FC"
        : "#FFFDF5";
    ctx.fillText(lvText, rx, badgeY);
  }

  // 8) 携带道具像素金点
  if (opts.hasHeldItem) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rx + 18, ry - 12, 10, 10);
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(rx + 20, ry - 10, 6, 6);
    ctx.fillStyle = "#FEF9C3";
    ctx.fillRect(rx + 20, ry - 10, 2, 2);
  }

  ctx.restore();
  return true;
}
