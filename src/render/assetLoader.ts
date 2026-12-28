/**
 * SpinLegion 资源清单加载器（C03）。
 *
 * 职责：
 * - 读取 `assets/manifest.json`（默认相对路径，兼容 Vite `base: "./"` 与 iPad 离线 PWA）；
 * - 只对 `status === "ready"` 的条目真正创建 `HTMLImageElement` 并加载 PNG；
 * - 任一图片加载失败仅 `console.warn` 并跳过，绝不 reject 整个 Promise（调用方会自动回退到程序化占位图）；
 * - 只有清单本身请求 / 解析失败时才抛出带清晰说明的 Error。
 */

import type { AssetEntry, AssetManifest } from "../core/types";

export interface AssetStoreStats {
  /** 清单中登记的资产总数 */
  total: number;
  /** 清单中标记为 `status === "ready"` 的数量 */
  readyInManifest: number;
  /** 实际成功解码 / 加载完成的真实图片数量 */
  loadedImages: number;
}

export interface LoadedAssetStore {
  manifest: AssetManifest;
  getEntry(key: string): AssetEntry | undefined;
  /** 仅当该 key 对应真实 PNG 且加载成功时返回图片，否则返回 undefined（渲染层据此降级到占位图） */
  getImage(key: string): HTMLImageElement | undefined;
  /** 该 key 是否有可用的真实图片（与 `entry.status === "ready"` 且加载成功等价） */
  isReady(key: string): boolean;
  getStats(): AssetStoreStats;
}

function isAssetManifestLike(value: unknown): value is AssetManifest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { assets?: unknown };
  return Array.isArray(candidate.assets);
}

/**
 * 加载单张图片：成功 resolve 为图片元素，失败仅告警并 resolve 为 null（永不 reject）。
 */
function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";

    let settled = false;
    const finish = (result: HTMLImageElement | null): void => {
      if (settled) {
        return;
      }
      settled = true;
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };

    image.onload = () => finish(image);
    image.onerror = () => {
      console.warn(`[assetLoader] 图片加载失败，已回退到程序化占位图：${src}`);
      finish(null);
    };

    image.src = src;
  });
}

export interface LoadAssetStoreOptions {
  /** 并发加载上限（默认 16，防止 iOS WebKit 同时发起过多请求超时） */
  concurrency?: number;
  /** 进度回调（每完成一张图片触发一次） */
  onProgress?: (loaded: number, total: number) => void;
}

/**
 * 读取资源清单并按需加载 ready 状态的图片。
 *
 * @param manifestUrl 清单地址，默认 `"assets/manifest.json"`
 * @param options 并发上限与进度回调
 * @throws 仅在清单请求失败、HTTP 非 2xx、JSON 解析失败或结构非法时抛出
 */
export async function loadAssetStore(
  manifestUrl = "assets/manifest.json",
  options: LoadAssetStoreOptions = {}
): Promise<LoadedAssetStore> {
  let rawManifest: unknown;
  try {
    const response = await fetch(manifestUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    rawManifest = await response.json();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`[assetLoader] 无法加载资源清单 "${manifestUrl}"：${reason}`);
  }

  if (!isAssetManifestLike(rawManifest)) {
    throw new Error(`[assetLoader] 资源清单格式无效："${manifestUrl}" 缺少 assets 数组`);
  }

  const manifest: AssetManifest = rawManifest;
  const entries = new Map<string, AssetEntry>();
  for (const entry of manifest.assets) {
    if (entry && typeof entry.key === "string" && entry.key.length > 0) {
      entries.set(entry.key, entry);
    }
  }

  const images = new Map<string, HTMLImageElement>();
  const readyEntries = manifest.assets.filter((entry) => entry.status === "ready");

  // 非浏览器环境（例如 Vitest 的 node 环境）没有 Image 构造器：直接跳过真实图片加载，
  // store 仍然可用，渲染层会走占位图分支。
  if (typeof Image !== "undefined" && readyEntries.length > 0) {
    const concurrency = Math.max(1, Math.floor(options.concurrency ?? 16));
    let cursor = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      while (cursor < readyEntries.length) {
        const idx = cursor;
        cursor += 1;
        const entry = readyEntries[idx];
        const image = await loadImageElement(entry.path);
        if (image) {
          images.set(entry.key, image);
        }
        done += 1;
        options.onProgress?.(done, readyEntries.length);
      }
    };
    const workers = Array.from(
      { length: Math.min(concurrency, readyEntries.length) },
      () => worker()
    );
    await Promise.all(workers);
  }

  return {
    manifest,
    getEntry: (key: string): AssetEntry | undefined => entries.get(key),
    getImage: (key: string): HTMLImageElement | undefined => images.get(key),
    isReady: (key: string): boolean => images.has(key),
    getStats: (): AssetStoreStats => ({
      total: manifest.assets.length,
      readyInManifest: readyEntries.length,
      loadedImages: images.size
    })
  };
}
