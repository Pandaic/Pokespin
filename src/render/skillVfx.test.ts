import { describe, expect, it } from "vitest";
import type { EvolutionStage, PokemonType } from "../core/types";
import { ENEMY_ARCHETYPES, POKEMON_SPECIES } from "../data";
import {
  getRegisteredSkillVfxCount,
  getSpeciesSkillVfx,
  registerSkillVfxPack,
} from "./skillVfxTypes";
import { FIRE_WATER_GRASS_SKILLS } from "./skillsFireWaterGrass";
import { ELECTRIC_PSYCHIC_ENEMY_SKILLS } from "./skillsElectricPsychicEnemy";
import { NEW_ENEMY_SKILLS } from "./skillsNewEnemies";
import { NEW_ALLY_SKILLS } from "./skillsNewAllies";
import { drawPixelNormalAttack, drawPixelNormalProjectile } from "./pixelNormalAttacks";

interface MockCtxResult {
  ctx: CanvasRenderingContext2D;
  getSaveDepth: () => number;
  getDrawCalls: () => number;
  resetDrawCalls: () => void;
  violations: string[];
  nonFiniteCalls: string[];
}

function createMockCtx(): MockCtxResult {
  let saveDepth = 0;
  let drawCalls = 0;
  const violations: string[] = [];
  const nonFiniteCalls: string[] = [];
  const state: Record<string, unknown> = {};

  const checkFinite = (name: string, args: unknown[]): void => {
    for (let i = 0; i < args.length; i += 1) {
      const val = args[i];
      if (typeof val === "number" && !Number.isFinite(val)) {
        nonFiniteCalls.push(`${name}(arg[${i}]=${String(val)})`);
      }
    }
  };

  const checkRadius = (name: string, r: unknown, label: string): void => {
    if (typeof r === "number" && (!Number.isFinite(r) || r < 0)) {
      nonFiniteCalls.push(`${name}(${label}=${String(r)})`);
    }
  };

  const gradientStub = {
    addColorStop: (...args: unknown[]) => {
      checkFinite("addColorStop", args);
    },
  };

  const numericMethods = new Set([
    "moveTo",
    "lineTo",
    "rect",
    "fillRect",
    "strokeRect",
    "quadraticCurveTo",
    "bezierCurveTo",
    "translate",
    "scale",
    "rotate",
    "roundRect",
  ]);

  const drawMethods = new Set([
    "fill",
    "stroke",
    "fillRect",
    "strokeRect",
    "fillText",
    "strokeText",
  ]);

  const proxy = new Proxy(state, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "save") {
        return () => {
          saveDepth += 1;
        };
      }
      if (prop === "restore") {
        return () => {
          saveDepth -= 1;
          if (saveDepth < 0) {
            violations.push(`saveDepth went negative (${saveDepth})`);
          }
        };
      }
      if (prop === "arc") {
        return (...args: unknown[]) => {
          checkFinite("arc", args);
          checkRadius("arc", args[2], "radius");
        };
      }
      if (prop === "ellipse") {
        return (...args: unknown[]) => {
          checkFinite("ellipse", args);
          checkRadius("ellipse", args[2], "radiusX");
          checkRadius("ellipse", args[3], "radiusY");
        };
      }
      if (prop === "createLinearGradient" || prop === "createRadialGradient") {
        return (...args: unknown[]) => {
          checkFinite(prop, args);
          return gradientStub;
        };
      }
      if (prop === "measureText") {
        return () => ({ width: 40 });
      }
      if (prop === "setLineDash" || prop === "beginPath" || prop === "closePath" || prop === "clip") {
        return () => undefined;
      }
      if (prop === "fillText" || prop === "strokeText") {
        return (...args: unknown[]) => {
          drawCalls += 1;
          checkFinite(prop, args.slice(1));
        };
      }
      if (numericMethods.has(prop)) {
        return (...args: unknown[]) => {
          if (drawMethods.has(prop)) {
            drawCalls += 1;
          }
          checkFinite(prop, args);
        };
      }
      if (drawMethods.has(prop)) {
        return () => {
          drawCalls += 1;
        };
      }
      if (prop in state) {
        return state[prop];
      }
      return 0;
    },
    set(_target, prop, value) {
      if (prop === "shadowBlur" && typeof value === "number" && value !== 0) {
        violations.push(`forbidden shadowBlur=${value}`);
      }
      if (prop === "filter" && value !== "none" && value !== "") {
        violations.push(`forbidden filter=${String(value)}`);
      }
      if (typeof prop === "string") {
        state[prop] = value;
      }
      return true;
    },
  });

  return {
    ctx: proxy as unknown as CanvasRenderingContext2D,
    getSaveDepth: () => saveDepth,
    getDrawCalls: () => drawCalls,
    resetDrawCalls: () => {
      drawCalls = 0;
    },
    violations,
    nonFiniteCalls,
  };
}

describe("skillVfx 102-species registry & mock canvas smoke test", () => {
  it("registers all 60 ally + 42 enemy species with zero overlap", () => {
    const fwgKeys = Object.keys(FIRE_WATER_GRASS_SKILLS);
    const epeKeys = Object.keys(ELECTRIC_PSYCHIC_ENEMY_SKILLS);
    const newEnemyKeys = Object.keys(NEW_ENEMY_SKILLS);
    const newAllyKeys = Object.keys(NEW_ALLY_SKILLS);

    expect(fwgKeys).toHaveLength(18);
    expect(epeKeys).toHaveLength(16);
    expect(newEnemyKeys).toHaveLength(38);
    expect(newAllyKeys).toHaveLength(30);

    const overlap1 = fwgKeys.filter((k) => k in ELECTRIC_PSYCHIC_ENEMY_SKILLS);
    const overlap2 = newEnemyKeys.filter(
      (k) => k in FIRE_WATER_GRASS_SKILLS || k in ELECTRIC_PSYCHIC_ENEMY_SKILLS,
    );
    const overlap3 = newAllyKeys.filter(
      (k) =>
        k in FIRE_WATER_GRASS_SKILLS ||
        k in ELECTRIC_PSYCHIC_ENEMY_SKILLS ||
        k in NEW_ENEMY_SKILLS,
    );
    expect(overlap1).toHaveLength(0);
    expect(overlap2).toHaveLength(0);
    expect(overlap3).toHaveLength(0);

    registerSkillVfxPack(FIRE_WATER_GRASS_SKILLS);
    registerSkillVfxPack(ELECTRIC_PSYCHIC_ENEMY_SKILLS);
    registerSkillVfxPack(NEW_ENEMY_SKILLS);
    registerSkillVfxPack(NEW_ALLY_SKILLS);
    expect(getRegisteredSkillVfxCount()).toBe(102);

    const allSpeciesIds = [
      ...Object.keys(POKEMON_SPECIES),
      ...Object.keys(ENEMY_ARCHETYPES),
    ];
    expect(allSpeciesIds).toHaveLength(102);

    for (const speciesId of allSpeciesIds) {
      const spec = getSpeciesSkillVfx(speciesId);
      expect(spec, `missing VFX spec for ${speciesId}`).toBeDefined();
      expect(spec!.moveName.trim().length, `empty moveName for ${speciesId}`).toBeGreaterThan(0);
      expect(spec!.duration, `duration out of range for ${speciesId}`).toBeGreaterThanOrEqual(0.25);
      expect(spec!.duration, `duration out of range for ${speciesId}`).toBeLessThanOrEqual(0.7);
    }
  });

  it("renders all 102 species across stages 1-3 cleanly with balanced save/restore and no forbidden APIs", () => {
    registerSkillVfxPack(FIRE_WATER_GRASS_SKILLS);
    registerSkillVfxPack(ELECTRIC_PSYCHIC_ENEMY_SKILLS);
    registerSkillVfxPack(NEW_ENEMY_SKILLS);
    registerSkillVfxPack(NEW_ALLY_SKILLS);

    const entries: Array<{ speciesId: string; element: PokemonType; team: "ally" | "enemy" }> = [
      ...Object.values(POKEMON_SPECIES).map((s) => ({
        speciesId: s.id,
        element: s.element,
        team: "ally" as const,
      })),
      ...Object.values(ENEMY_ARCHETYPES).map((e) => ({
        speciesId: e.id,
        element: e.element,
        team: "enemy" as const,
      })),
    ];

    const stages: readonly EvolutionStage[] = [1, 2, 3];
    const castProgresses = [0, 0.25, 0.5, 0.75, 1];
    const projTimes = [0, 0.45, 1.1];

    for (const entry of entries) {
      const spec = getSpeciesSkillVfx(entry.speciesId);
      expect(spec).toBeDefined();

      for (const evolutionStage of stages) {
        for (const p of castProgresses) {
          const mock = createMockCtx();
          spec!.drawCast(mock.ctx, {
            id: 1,
            speciesId: entry.speciesId,
            evolutionStage,
            element: entry.element,
            fromX: 300,
            fromY: 450,
            toX: 820,
            toY: 450,
            age: p * spec!.duration,
            duration: spec!.duration,
            isCrit: p === 0.5,
            isAoe: true,
            isRanged: true,
            isSkill: true,
            seed: 42,
          });
          const label = `${entry.speciesId} stage=${evolutionStage} p=${p}`;
          expect(mock.getSaveDepth(), `unbalanced save/restore in ${label}`).toBe(0);
          expect(mock.violations, `forbidden API in ${label}`).toEqual([]);
          expect(mock.nonFiniteCalls, `non-finite draw call in ${label}`).toEqual([]);
          if (p === 0.25 || p === 0.5) {
            expect(mock.getDrawCalls(), `empty frame in ${label}`).toBeGreaterThan(0);
          }
        }

        if (spec!.drawProjectile) {
          for (const timeSec of projTimes) {
            const mock = createMockCtx();
            spec!.drawProjectile(
              mock.ctx,
              {
                x: 520,
                y: 440,
                targetX: 820,
                targetY: 450,
                element: entry.element,
                team: entry.team,
                aoeRadius: 60,
                colorHex: "#F97316",
                speciesId: entry.speciesId,
                evolutionStage,
              },
              timeSec,
            );
            const label = `${entry.speciesId} proj stage=${evolutionStage} t=${timeSec}`;
            expect(mock.getSaveDepth(), `unbalanced save/restore in ${label}`).toBe(0);
            expect(mock.violations, `forbidden API in ${label}`).toEqual([]);
            expect(mock.nonFiniteCalls, `non-finite draw call in ${label}`).toEqual([]);
          }
        }
      }
    }
  });

  it("renders pixel normal attacks and projectiles across all 18 Pokémon types cleanly", () => {
    const elements: readonly PokemonType[] = [
      "normal",
      "fire",
      "water",
      "grass",
      "electric",
      "ice",
      "fighting",
      "poison",
      "ground",
      "flying",
      "psychic",
      "bug",
      "rock",
      "ghost",
      "dragon",
      "dark",
      "steel",
      "fairy",
    ];
    const progresses = [0, 0.25, 0.5, 0.75, 1];
    const teams: ReadonlyArray<"ally" | "enemy"> = ["ally", "enemy"];
    const projTimes = [0, 0.4, 1.0];

    for (const element of elements) {
      for (const isRanged of [false, true]) {
        for (const p of progresses) {
          const mock = createMockCtx();
          drawPixelNormalAttack(mock.ctx, {
            id: 1,
            speciesId: "pikachu",
            evolutionStage: 1,
            element,
            fromX: 300,
            fromY: 450,
            toX: isRanged ? 820 : 420,
            toY: 450,
            age: p * 0.22,
            duration: 0.22,
            isCrit: p === 0.5,
            isAoe: false,
            isRanged,
            isSkill: false,
            seed: 42,
          });
          const label = `normalAttack ${element} ranged=${String(isRanged)} p=${p}`;
          expect(mock.getSaveDepth(), `unbalanced save/restore in ${label}`).toBe(0);
          expect(mock.violations, `forbidden API in ${label}`).toEqual([]);
          expect(mock.nonFiniteCalls, `non-finite draw call in ${label}`).toEqual([]);
          if (p === 0.25 || p === 0.5) {
            expect(mock.getDrawCalls(), `empty frame in ${label}`).toBeGreaterThan(0);
          }
        }
      }

      for (const team of teams) {
        for (const t of projTimes) {
          const mock = createMockCtx();
          drawPixelNormalProjectile(
            mock.ctx,
            {
              x: 520,
              y: 440,
              targetX: 820,
              targetY: 450,
              element,
              team,
              aoeRadius: team === "ally" ? 40 : 0,
              colorHex: "#F97316",
              speciesId: "pikachu",
              evolutionStage: 1,
              isSkill: false,
            },
            t,
          );
          const label = `normalProj ${element} team=${team} t=${t}`;
          expect(mock.getSaveDepth(), `unbalanced save/restore in ${label}`).toBe(0);
          expect(mock.violations, `forbidden API in ${label}`).toEqual([]);
          expect(mock.nonFiniteCalls, `non-finite draw call in ${label}`).toEqual([]);
          expect(mock.getDrawCalls(), `empty frame in ${label}`).toBeGreaterThan(0);
        }
      }
    }
  });
});
