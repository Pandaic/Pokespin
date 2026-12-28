/**
 * SpinLegion 宝可梦专属技能动画插件契约（C10-Base）。
 *
 * 供外部 Agent 并行实现的 `C10a`（火/水/草 15 物种）与 `C10b`（电/超能/敌方 14 物种）
 * 严格遵循此接口，零 DOM 状态、仅依赖 `../core/types` 与 `../data`。
 *
 * 性能铁律（保障 4x 倍速流畅 60fps）：
 * - 严禁使用 `ctx.shadowBlur` / `ctx.filter`；
 * - 所有随机视觉微抖必须基于 `anim.seed` 的确定性三角函数/哈希，严禁 `Math.random()`；
 * - 所有绘制函数必须保证 `ctx.save()` / `ctx.restore()` 成对闭合；
 * - 统一 2D 动画赛璐璐风格：深炭黑粗描边 `#18181B`、明快平涂色块与高对比高光。
 */

import type { EvolutionStage, PokemonType } from "../core/types";

export interface SkillCastRequest {
  speciesId: string;
  evolutionStage?: EvolutionStage;
  element: PokemonType;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  isRanged?: boolean;
  isAoe?: boolean;
  isCrit?: boolean;
  /** true = 满蓝自动释放主动技能；false/缺省 = 普通攻击 */
  isSkill?: boolean;
}

export interface ActiveSkillAnim {
  id: number;
  speciesId: string;
  evolutionStage: EvolutionStage;
  element: PokemonType;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** 已经过时间（秒） */
  age: number;
  /** 总持续时长（秒） */
  duration: number;
  isCrit: boolean;
  isAoe: boolean;
  isRanged: boolean;
  isSkill: boolean;
  /** 确定性演出种子（用于火焰/闪电/星屑等轻微偏移） */
  seed: number;
}

export interface SkillProjectileRenderSpec {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  element: PokemonType;
  team: "ally" | "enemy";
  aoeRadius: number;
  colorHex: string;
  speciesId?: string;
  evolutionStage?: EvolutionStage;
  isSkill?: boolean;
}

export type SkillAnimRenderer = (
  ctx: CanvasRenderingContext2D,
  anim: ActiveSkillAnim,
) => void;

export type SkillProjectileRenderer = (
  ctx: CanvasRenderingContext2D,
  proj: SkillProjectileRenderSpec,
  timeSec: number,
) => void;

export interface SpeciesSkillVfxSpec {
  /** 招式中文名（如「喷射火焰」「十万伏特」「精神击破」），仅供文档 / 调试 / 提示复用 */
  moveName: string;
  /** 施法动画标准时长（秒，建议 0.28 ~ 0.65） */
  duration: number;
  /** 施法/命中瞬间特效绘制（由 `anim.age / anim.duration` 驱动 0..1 进度） */
  drawCast: SkillAnimRenderer;
  /** 可选：飞行中投射物专属绘制；缺省时回退到默认属性光球 */
  drawProjectile?: SkillProjectileRenderer;
}

const REGISTRY = new Map<string, SpeciesSkillVfxSpec>();

/** 注册一组物种专属技能特效包（如 C10a / C10b）。 */
export function registerSkillVfxPack(
  pack: Readonly<Record<string, SpeciesSkillVfxSpec>>,
): void {
  for (const [speciesId, spec] of Object.entries(pack)) {
    REGISTRY.set(speciesId, spec);
  }
}

/** 读取某物种已注册的技能特效；未注册时返回 undefined（走默认兜底）。 */
export function getSpeciesSkillVfx(speciesId: string): SpeciesSkillVfxSpec | undefined {
  return REGISTRY.get(speciesId);
}

/** 返回已注册物种数量（供诊断 / 调试）。 */
export function getRegisteredSkillVfxCount(): number {
  return REGISTRY.size;
}
