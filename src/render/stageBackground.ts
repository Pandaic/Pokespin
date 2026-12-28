/**
 * SpinLegion 多地图像素风战场背景渲染器（无缝支持 PNG 贴图覆盖 + 程序像素场景回退）。
 *
 * - 当 `manifest.json` 中存在对应地图 `bgAssetKey` 的图片资源时（如美术 Agent 后续产出的
 *   `bg_volcano.png`、`bg_ice_island.png`、`bg_rocket_base.png`），自动优先绘制贴图；
 * - 否则绘制风格统一的 GBA/DS 像素风生态场景（匹配 `BATTLEFIELD_BOUNDS.minY=416..maxY=488`）；
 * - 所有生态均叠加轻量级像素天气粒子（火星、飘雪、暗影电弧），零 `shadowBlur`/`filter`。
 */

import type { StageMapId } from "../data/stages";
import { STAGE_MAPS } from "../data/stages";
import type { LoadedAssetStore } from "./assetLoader";
import { drawSprite } from "./placeholderRenderer";

const W = 1280;
const H = 720;

function drawVolcanoBiome(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // 炽红黄昏天空阶梯色带
  const skyBands: Array<[number, number, string]> = [
    [0, 74, "#2A0C18"],
    [74, 70, "#4A121C"],
    [144, 68, "#7C1D1A"],
    [212, 62, "#B43716"],
    [274, 56, "#D96118"],
    [330, 56, "#F59E0B"],
  ];
  for (const [y, h, color] of skyBands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  }

  // 远景火山剪影与发光岩浆裂纹
  ctx.fillStyle = "#3B131A";
  const farPeaks: Array<[number, number, number]> = [
    [0, 260, 220],
    [180, 175, 290],
    [430, 132, 340],
    [740, 196, 260],
    [940, 148, 360],
  ];
  for (const [px, py, pw] of farPeaks) {
    const steps = 8;
    const stepH = Math.ceil((386 - py) / steps);
    for (let i = 0; i < steps; i += 1) {
      const shrink = Math.floor((steps - 1 - i) * (pw / (steps * 2.2)));
      ctx.fillRect(px + shrink, py + i * stepH, pw - shrink * 2, stepH + 2);
    }
  }
  // 火山口岩浆光
  const lavaPulse = 0.65 + 0.35 * Math.sin(timeSec * 3.1);
  ctx.fillStyle = `rgba(251, 146, 60, ${lavaPulse.toFixed(2)})`;
  ctx.fillRect(548, 130, 104, 16);
  ctx.fillRect(584, 146, 20, 48);
  ctx.fillRect(598, 194, 16, 64);
  ctx.fillRect(1080, 148, 84, 14);
  ctx.fillRect(1110, 162, 16, 72);

  // 岩浆河带
  ctx.fillStyle = "#7F1D1D";
  ctx.fillRect(0, 344, W, 44);
  ctx.fillStyle = "#EA580C";
  ctx.fillRect(0, 354, W, 24);
  ctx.fillStyle = "#FACC15";
  const flowOffset = Math.floor(timeSec * 28) % 96;
  for (let x = -96 + flowOffset; x < W; x += 96) {
    ctx.fillRect(x, 360, 44, 6);
    ctx.fillRect(x + 56, 368, 28, 4);
  }

  // 黑曜石路缘与玄武岩战斗道（对齐 y=388..548）
  ctx.fillStyle = "#291D20";
  ctx.fillRect(0, 388, W, 160);
  ctx.fillStyle = "#442828";
  ctx.fillRect(0, 388, W, 14);
  ctx.fillStyle = "#332225";
  ctx.fillRect(0, 402, W, 104);
  // 像素地砖缝隙
  for (let y = 402; y < 510; y += 26) {
    ctx.fillStyle = "#241618";
    ctx.fillRect(0, y, W, 2);
    const shift = ((y - 402) / 26) % 2 === 0 ? 0 : 40;
    for (let x = shift; x < W; x += 80) {
      ctx.fillRect(x, y, 2, 26);
    }
  }
  // 偶尔透出热裂纹
  ctx.fillStyle = `rgba(249, 115, 22, ${(0.35 + lavaPulse * 0.25).toFixed(2)})`;
  ctx.fillRect(240, 452, 42, 4);
  ctx.fillRect(620, 426, 34, 4);
  ctx.fillRect(790, 478, 48, 4);

  // 道馆石柱与底部岩坪
  for (const colX of [92, 344, 616, 868]) {
    ctx.fillStyle = "#18181B";
    ctx.fillRect(colX - 2, 304, 28, 92);
    ctx.fillStyle = "#573B3B";
    ctx.fillRect(colX, 306, 24, 88);
    ctx.fillStyle = "#7C524E";
    ctx.fillRect(colX + 4, 306, 6, 88);
    ctx.fillStyle = "#F97316";
    ctx.fillRect(colX + 4, 314, 16, 10);
  }
  ctx.fillStyle = "#1C1214";
  ctx.fillRect(0, 508, W, H - 508);
  ctx.fillStyle = "#4A2321";
  ctx.fillRect(0, 508, W, 10);
}

function drawIceIslandBiome(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // 极寒冰海天空阶梯色带
  const skyBands: Array<[number, number, string]> = [
    [0, 74, "#0C2D48"],
    [74, 70, "#145374"],
    [144, 68, "#1E6F9F"],
    [212, 62, "#3898C6"],
    [274, 56, "#7DD3FC"],
    [330, 56, "#BAE6FD"],
  ];
  for (const [y, h, color] of skyBands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  }

  // 像素极光微带
  const auroraX = Math.floor(Math.sin(timeSec * 0.6) * 40);
  ctx.fillStyle = "rgba(110, 231, 183, 0.22)";
  ctx.fillRect(140 + auroraX, 42, 340, 20);
  ctx.fillRect(620 - auroraX, 62, 420, 18);

  // 远景冰川尖峰
  const peaks: Array<[number, number, number, string]> = [
    [0, 224, 240, "#E0F2FE"],
    [190, 148, 300, "#F0F9FF"],
    [450, 196, 260, "#BAE6FD"],
    [680, 136, 320, "#F0F9FF"],
    [950, 178, 330, "#E0F2FE"],
  ];
  for (const [px, py, pw, color] of peaks) {
    const steps = 8;
    const stepH = Math.ceil((348 - py) / steps);
    for (let i = 0; i < steps; i += 1) {
      const shrink = Math.floor((steps - 1 - i) * (pw / (steps * 2.2)));
      ctx.fillStyle = color;
      ctx.fillRect(px + shrink, py + i * stepH, pw - shrink * 2, stepH + 2);
      ctx.fillStyle = "#7DD3FC";
      ctx.fillRect(px + shrink + Math.floor((pw - shrink * 2) * 0.55), py + i * stepH, Math.floor((pw - shrink * 2) * 0.45), stepH + 2);
    }
  }

  // 冻结冰海面
  ctx.fillStyle = "#0369A1";
  ctx.fillRect(0, 344, W, 44);
  ctx.fillStyle = "#38BDF8";
  const glintShift = Math.floor(timeSec * 20) % 120;
  for (let x = -120 + glintShift; x < W; x += 120) {
    ctx.fillRect(x, 356, 54, 4);
    ctx.fillRect(x + 70, 370, 32, 4);
  }

  // 霜石战斗道（对齐 y=388..548）
  ctx.fillStyle = "#DBEAFE";
  ctx.fillRect(0, 388, W, 14);
  ctx.fillStyle = "#93C5FD";
  ctx.fillRect(0, 402, W, 106);
  ctx.fillStyle = "#BFDBFE";
  for (let y = 402; y < 508; y += 26) {
    const shift = ((y - 402) / 26) % 2 === 0 ? 0 : 48;
    for (let x = shift; x < W; x += 96) {
      ctx.fillRect(x + 2, y + 2, 92, 22);
    }
  }
  ctx.fillStyle = "#60A5FA";
  ctx.fillRect(0, 508, W, 10);
  ctx.fillStyle = "#1E3A5F";
  ctx.fillRect(0, 518, W, H - 518);

  // 冰晶柱
  for (const colX of [100, 360, 626, 860]) {
    ctx.fillStyle = "#0C4A6E";
    ctx.fillRect(colX - 2, 306, 26, 90);
    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(colX, 308, 22, 86);
    ctx.fillStyle = "#E0F2FE";
    ctx.fillRect(colX + 4, 308, 8, 86);
  }
}

function drawRocketBaseBiome(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // 紫黑火箭队基地背景墙
  const wallBands: Array<[number, number, string]> = [
    [0, 96, "#140D24"],
    [96, 104, "#1F1436"],
    [200, 108, "#2A1B47"],
    [308, 82, "#1E1632"],
  ];
  for (const [y, h, color] of wallBands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  }

  // 钢桁架横梁与竖梁
  ctx.fillStyle = "#18181B";
  for (let x = 80; x < W; x += 220) {
    ctx.fillRect(x, 0, 26, 390);
    ctx.fillStyle = "#334155";
    ctx.fillRect(x + 4, 0, 18, 390);
    ctx.fillStyle = "#18181B";
  }
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 82, W, 16);
  ctx.fillRect(0, 240, W, 14);

  // 紫色培养舱与火箭队像素「R」徽记
  const pulse = 0.55 + 0.45 * Math.sin(timeSec * 3.8);
  for (const podX of [190, 410, 630, 850]) {
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(podX - 4, 152, 64, 140);
    ctx.fillStyle = `rgba(168, 85, 247, ${(0.35 + pulse * 0.28).toFixed(2)})`;
    ctx.fillRect(podX + 4, 166, 48, 112);
    ctx.fillStyle = "#E9D5FF";
    ctx.fillRect(podX + 10, 174, 8, 90);
    ctx.fillStyle = "#475569";
    ctx.fillRect(podX - 4, 152, 64, 14);
    ctx.fillRect(podX - 4, 278, 64, 14);
  }
  // 基地旗帜 R
  ctx.fillStyle = "#18181B";
  ctx.fillRect(548, 108, 44, 54);
  ctx.fillStyle = "#DC2626";
  ctx.fillRect(558, 116, 20, 6);
  ctx.fillRect(558, 116, 6, 34);
  ctx.fillRect(574, 122, 6, 10);
  ctx.fillRect(558, 132, 20, 6);
  ctx.fillRect(572, 138, 6, 12);

  // 金属格栅战斗甲板（对齐 y=388..548）
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(0, 388, W, 122);
  ctx.fillStyle = "#334155";
  for (let y = 402; y < 508; y += 26) {
    for (let x = 0; x < W; x += 64) {
      ctx.fillRect(x + 2, y + 2, 60, 22);
      ctx.fillStyle = "#475569";
      ctx.fillRect(x + 6, y + 6, 4, 4);
      ctx.fillRect(x + 54, y + 6, 4, 4);
      ctx.fillStyle = "#334155";
    }
  }
  // 黄黑警戒条
  for (let x = 0; x < W; x += 48) {
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(x, 388, 24, 10);
    ctx.fillStyle = "#18181B";
    ctx.fillRect(x + 24, 388, 24, 10);
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(x, 506, 24, 10);
    ctx.fillStyle = "#18181B";
    ctx.fillRect(x + 24, 506, 24, 10);
  }
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 516, W, H - 516);
}

function drawPowerPlantBiome(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // 深青灰发电厂墙体
  const bands: Array<[number, number, string]> = [
    [0, 96, "#0F172A"],
    [96, 108, "#1E293B"],
    [204, 104, "#273549"],
    [308, 82, "#1A2535"],
  ];
  for (const [y, h, color] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  }
  // 金属横梁与通风百叶
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 80, W, 14);
  ctx.fillRect(0, 224, W, 14);
  for (let x = 60; x < W; x += 260) {
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(x, 120, 96, 72);
    ctx.fillStyle = "#334155";
    for (let ly = 128; ly < 186; ly += 12) {
      ctx.fillRect(x + 6, ly, 84, 6);
    }
  }
  // 4 座金青特斯拉线圈塔
  const pulse = 0.55 + 0.45 * Math.sin(timeSec * 6.5);
  for (const tx of [140, 390, 640, 840]) {
    ctx.fillStyle = "#18181B";
    ctx.fillRect(tx - 6, 148, 36, 240);
    ctx.fillStyle = "#475569";
    ctx.fillRect(tx, 154, 24, 232);
    // 铜金线圈环
    for (let ry = 180; ry < 320; ry += 28) {
      ctx.fillStyle = "#F59E0B";
      ctx.fillRect(tx - 4, ry, 32, 10);
      ctx.fillStyle = "#FEF08A";
      ctx.fillRect(tx, ry + 2, 14, 4);
    }
    // 顶球发光体
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(tx - 8, 124, 40, 30);
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.55 + pulse * 0.45).toFixed(2)})`;
    ctx.fillRect(tx - 4, 128, 32, 22);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(tx + 2, 132, 10, 6);
  }
  // 绝缘钢板战斗道（y=388..516）
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(0, 388, W, 124);
  ctx.fillStyle = "#334155";
  for (let y = 402; y < 508; y += 26) {
    for (let x = 0; x < W; x += 72) {
      ctx.fillRect(x + 2, y + 2, 68, 22);
    }
  }
  // 青金高压警示带
  for (let x = 0; x < W; x += 48) {
    ctx.fillStyle = "#EAB308";
    ctx.fillRect(x, 388, 24, 10);
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(x + 24, 388, 24, 10);
    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(x, 506, 20, 8);
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(x + 20, 506, 28, 8);
  }
  ctx.fillStyle = "#0B1120";
  ctx.fillRect(0, 514, W, H - 514);
}

function drawSkyPillarBiome(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // 高空翡翠靛青天空阶梯色带
  const skyBands: Array<[number, number, string]> = [
    [0, 68, "#0F2942"],
    [68, 68, "#134E5E"],
    [136, 68, "#1E7874"],
    [204, 68, "#38A39D"],
    [272, 60, "#7CE0C3"],
    [332, 58, "#CCFBF1"],
  ];
  for (const [y, h, color] of skyBands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  }
  // 流动像素云海
  const cloudShift = Math.floor(timeSec * 14) % 160;
  ctx.fillStyle = "#ECFEFF";
  for (let x = -160 + cloudShift; x < W + 160; x += 180) {
    ctx.fillRect(x, 282, 92, 22);
    ctx.fillRect(x + 16, 266, 56, 18);
    ctx.fillRect(x - 20, 326, 124, 24);
  }
  // 远景天空之柱翡翠金石柱群
  for (const px of [96, 336, 604, 836]) {
    ctx.fillStyle = "#134E4A";
    ctx.fillRect(px - 4, 108, 48, 282);
    ctx.fillStyle = "#0F766E";
    ctx.fillRect(px, 112, 40, 276);
    ctx.fillStyle = "#2DD4BF";
    ctx.fillRect(px + 6, 112, 10, 276);
    // 金色龙纹符带
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(px - 2, 126, 44, 8);
    ctx.fillRect(px - 2, 224, 44, 8);
    ctx.fillRect(px - 2, 322, 44, 8);
  }
  // 浮空古石星纹战道
  ctx.fillStyle = "#115E59";
  ctx.fillRect(0, 388, W, 16);
  ctx.fillStyle = "#CCFBF1";
  ctx.fillRect(0, 402, W, 106);
  ctx.fillStyle = "#99F6E4";
  for (let y = 402; y < 508; y += 26) {
    const shift = ((y - 402) / 26) % 2 === 0 ? 0 : 48;
    for (let x = shift; x < W; x += 96) {
      ctx.fillRect(x + 2, y + 2, 92, 22);
    }
  }
  // 中央金色星符纹
  ctx.fillStyle = "#EAB308";
  ctx.fillRect(0, 388, W, 6);
  ctx.fillRect(0, 506, W, 6);
  ctx.fillStyle = "#042F2E";
  ctx.fillRect(0, 512, W, H - 512);
}

function drawWeatherParticles(
  ctx: CanvasRenderingContext2D,
  mapId: StageMapId,
  timeSec: number,
): void {
  if (mapId === "viridian_gym") {
    return;
  }
  ctx.save();
  if (mapId === "cinnabar_volcano") {
    for (let i = 0; i < 18; i += 1) {
      const seed = i * 73.1;
      const px = Math.round(((seed * 17 + timeSec * (18 + (i % 4) * 6)) % 920) + 12);
      const py = Math.round(540 - ((seed * 11 + timeSec * (34 + (i % 5) * 9)) % 460));
      ctx.fillStyle = i % 3 === 0 ? "#FEF08A" : "#FB923C";
      ctx.fillRect(px, py, i % 2 === 0 ? 4 : 3, i % 2 === 0 ? 4 : 3);
    }
  } else if (mapId === "seafoam_island") {
    for (let i = 0; i < 22; i += 1) {
      const seed = i * 59.7;
      const px = Math.round(((seed * 19 + Math.sin(timeSec + i) * 24) % 920) + 12);
      const py = Math.round(((seed * 13 + timeSec * (26 + (i % 4) * 8)) % 520) + 64);
      ctx.fillStyle = i % 3 === 0 ? "#FFFFFF" : "#BAE6FD";
      ctx.fillRect(px, py, i % 2 === 0 ? 4 : 3, i % 2 === 0 ? 4 : 3);
    }
  } else if (mapId === "rocket_hq") {
    // 6 道闪烁暗影紫白锯齿像素闪电弧
    const arcBases: ReadonlyArray<readonly [number, number]> = [
      [110, 86],
      [256, 112],
      [412, 78],
      [564, 104],
      [718, 92],
      [854, 118],
    ];
    arcBases.forEach(([baseX, baseY], idx) => {
      const cycle = Math.sin(timeSec * (5.2 + idx * 0.7) + idx * 1.9);
      if (cycle < 0.08) return;
      const shiftX = Math.round(Math.sin(timeSec * 3.1 + idx * 2.4) * 18);
      let ax = baseX + shiftX;
      let ay = baseY;
      const segments = 3 + (idx % 2);
      for (let seg = 0; seg < segments; seg += 1) {
        const segH = 26 + ((idx + seg) % 3) * 10;
        const dir = ((seg + Math.floor(timeSec * 6) + idx) % 2 === 0 ? 1 : -1) * (10 + (seg % 2) * 6);
        // 外层霓虹紫光描边
        ctx.fillStyle = "#A855F7";
        ctx.fillRect(ax - 2, ay, 6, segH);
        const midY = ay + segH - 4;
        ctx.fillRect(Math.min(ax, ax + dir) - 1, midY, Math.abs(dir) + 4, 6);
        // 内层紫白高光核心
        ctx.fillStyle = cycle > 0.55 ? "#FFFFFF" : "#F5D0FE";
        ctx.fillRect(ax, ay, 2, segH);
        ctx.fillRect(Math.min(ax, ax + dir), midY + 2, Math.abs(dir) + 2, 2);
        ax += dir;
        ay += segH;
      }
    });
    // 14 颗漂浮静电像素火花
    for (let i = 0; i < 14; i += 1) {
      const seed = i * 83.3;
      const flicker = Math.sin(timeSec * 9.5 + i * 2.1);
      if (flicker < -0.1) continue;
      const px = Math.round(((seed * 23 + timeSec * 14) % 860) + 40);
      const py = Math.round(((seed * 17 + Math.sin(timeSec * 2 + i) * 18) % 320) + 84);
      const size = i % 3 === 0 ? 4 : 3;
      ctx.fillStyle = "#E879F9";
      ctx.fillRect(px - 1, py - 1, size + 2, size + 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(px, py, size, size);
    }
  } else if (mapId === "power_plant") {
    for (let i = 0; i < 16; i += 1) {
      const seed = i * 67.3;
      const flicker = Math.sin(timeSec * 12 + i * 2.3);
      if (flicker < 0.05) continue;
      const px = Math.round(((seed * 29 + timeSec * 18) % 880) + 28);
      const py = Math.round(((seed * 19 + Math.cos(timeSec * 3 + i) * 20) % 340) + 84);
      ctx.fillStyle = "#FACC15";
      ctx.fillRect(px - 2, py, 8, 3);
      ctx.fillRect(px + 1, py - 3, 3, 9);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(px + 1, py, 3, 3);
    }
  } else if (mapId === "sky_pillar") {
    for (let i = 0; i < 20; i += 1) {
      const seed = i * 79.1;
      const px = Math.round(((seed * 17 + timeSec * (10 + (i % 4) * 5)) % 920) + 12);
      const py = Math.round(520 - ((seed * 13 + timeSec * (22 + (i % 3) * 8)) % 440));
      const twinkle = Math.sin(timeSec * 4 + i);
      if (twinkle < -0.2) continue;
      ctx.fillStyle = i % 2 === 0 ? "#FEF08A" : "#5EEAD4";
      ctx.fillRect(px, py, i % 3 === 0 ? 4 : 3, i % 3 === 0 ? 4 : 3);
    }
  }
  ctx.restore();
}

/**
 * 绘制指定地图的战场背景：
 * - 优先使用已加载的 PNG 资源（`mapDef.bgAssetKey`），美术 Agent 后续产出贴图后零代码无缝切换；
 * - 缺失时绘制风格统一的程序化像素生态场景，并叠加生态天气粒子。
 */
export function drawStageBackground(
  ctx: CanvasRenderingContext2D,
  store: LoadedAssetStore,
  mapId: StageMapId,
  timeSec: number,
  shakeDx = 0,
  shakeDy = 0,
): void {
  const mapDef = STAGE_MAPS[mapId] ?? STAGE_MAPS.viridian_gym;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (store.getImage(mapDef.bgAssetKey)) {
    drawSprite(
      ctx,
      store,
      mapDef.bgAssetKey,
      W / 2 + shakeDx,
      H / 2 + shakeDy,
      {
        width: W + 16,
        height: H + 16,
        shadow: false,
      },
    );
  } else {
    ctx.translate(shakeDx, shakeDy);
    if (mapId === "cinnabar_volcano") {
      drawVolcanoBiome(ctx, timeSec);
    } else if (mapId === "seafoam_island") {
      drawIceIslandBiome(ctx, timeSec);
    } else if (mapId === "power_plant") {
      drawPowerPlantBiome(ctx, timeSec);
    } else if (mapId === "rocket_hq") {
      drawRocketBaseBiome(ctx, timeSec);
    } else if (mapId === "sky_pillar") {
      drawSkyPillarBiome(ctx, timeSec);
    } else {
      drawSprite(ctx, store, "bg_battlefield", W / 2, H / 2, {
        width: W + 16,
        height: H + 16,
        shadow: false,
      });
    }
  }
  drawWeatherParticles(ctx, mapId, timeSec);
  ctx.restore();
}
