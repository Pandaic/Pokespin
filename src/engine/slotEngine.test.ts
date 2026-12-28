import { describe, it, expect } from "vitest";
import type { RarityId, SlotConfig, SlotGrid, SlotSymbolId } from "../core/types";
import { createSeededRng } from "./prng";
import {
  PAYLINES,
  calculateSpinCost,
  evaluateGrid,
  pickWeightedRarity,
  pickWeightedSymbol,
  spinSlotMachine,
} from "./slotEngine";

const TEST_CONFIG: SlotConfig = {
  baseSpinCost: 10,
  spinCostStep: 5,
  symbolWeights: {
    fire: 18,
    water: 18,
    grass: 18,
    electric: 18,
    psychic: 18,
    ice: 0,
    dragon: 0,
    fighting: 0,
    steel: 0,
    dark: 0,
    normal: 0,
    joker: 10,
  },
  rarityWeights: {
    common: 44,
    uncommon: 30,
    rare: 16,
    epic: 7,
    legendary: 3,
  },
};

function blankGrid(): SlotSymbolId[][] {
  return [
    ["fire", "water", "grass"],
    ["electric", "psychic", "fire"],
    ["water", "grass", "electric"],
  ];
}

function asSlotGrid(rows: SlotSymbolId[][]): SlotGrid {
  return [
    [rows[0][0], rows[0][1], rows[0][2]],
    [rows[1][0], rows[1][1], rows[1][2]],
    [rows[2][0], rows[2][1], rows[2][2]],
  ];
}

describe("slotEngine (Pokémon elements)", () => {
  it("defines 8 unique paylines", () => {
    expect(PAYLINES).toHaveLength(8);
    const ids = new Set(PAYLINES.map((p) => p.id));
    expect(ids.size).toBe(8);
    const signatures = new Set(
      PAYLINES.map((p) => p.cells.map(([r, c]) => `${r},${c}`).join("|")),
    );
    expect(signatures.size).toBe(8);
  });

  it("escalates spin cost within a wave and clamps negative inputs", () => {
    expect(calculateSpinCost(10, 5, -3)).toBe(10);
    expect(calculateSpinCost(10, 5, 0)).toBe(10);
    expect(calculateSpinCost(10, 5, 1)).toBe(15);
    expect(calculateSpinCost(10, 5, 2)).toBe(20);
    expect(calculateSpinCost(10, 5, 5)).toBe(35);
  });

  it("matches all 3 rows, 3 cols, and 2 diagonals independently", () => {
    for (const line of PAYLINES) {
      const g = blankGrid();
      for (const [r, c] of line.cells) {
        g[r][c] = "psychic";
      }
      const matches = evaluateGrid(asSlotGrid(g), "fire");
      expect(matches.some((m) => m.paylineId === line.id && m.resolvedElement === "psychic")).toBe(true);
    }
  });

  it("resolves 1, 2, and 3 jokers accurately and rejects mixed elements with joker", () => {
    const g1 = blankGrid();
    g1[0] = ["water", "joker", "water"];
    expect(evaluateGrid(asSlotGrid(g1), "fire")).toContainEqual(
      expect.objectContaining({ paylineId: "row0", resolvedElement: "water", usedJokerCount: 1 }),
    );

    const gMix = blankGrid();
    gMix[0] = ["water", "joker", "grass"];
    expect(evaluateGrid(asSlotGrid(gMix), "fire").find((m) => m.paylineId === "row0")).toBeUndefined();

    const g2 = blankGrid();
    g2[1] = ["joker", "electric", "joker"];
    expect(evaluateGrid(asSlotGrid(g2), "fire")).toContainEqual(
      expect.objectContaining({ paylineId: "row1", resolvedElement: "electric", usedJokerCount: 2 }),
    );

    const g3 = blankGrid();
    g3[2] = ["joker", "joker", "joker"];
    expect(evaluateGrid(asSlotGrid(g3), "grass")).toContainEqual(
      expect.objectContaining({ paylineId: "row2", resolvedElement: "grass", usedJokerCount: 3 }),
    );
  });

  it("matches all 8 paylines when the entire grid shares one element", () => {
    const fullFire: SlotGrid = [
      ["fire", "fire", "fire"],
      ["fire", "fire", "fire"],
      ["fire", "fire", "fire"],
    ];
    const matches = evaluateGrid(fullFire, "water");
    expect(matches).toHaveLength(8);
    expect(matches.every((m) => m.resolvedElement === "fire")).toBe(true);
  });

  it("never picks zero-weight symbols/rarities and throws on all-zero weights", () => {
    const rng = createSeededRng(42);
    const onlyWater: Record<SlotSymbolId, number> = {
      fire: 0,
      water: 100,
      grass: 0,
      electric: 0,
      psychic: 0,
      ice: 0,
      dragon: 0,
      fighting: 0,
      steel: 0,
      dark: 0,
      normal: 0,
      joker: 0,
    };
    for (let i = 0; i < 30; i += 1) {
      expect(pickWeightedSymbol(onlyWater, rng)).toBe("water");
    }

    const zeroSymbols: Record<SlotSymbolId, number> = {
      fire: 0,
      water: 0,
      grass: 0,
      electric: 0,
      psychic: 0,
      ice: 0,
      dragon: 0,
      fighting: 0,
      steel: 0,
      dark: 0,
      normal: 0,
      joker: 0,
    };
    expect(() => pickWeightedSymbol(zeroSymbols, rng)).toThrow();

    const onlyLegendary: Record<RarityId, number> = {
      common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 10,
    };
    expect(pickWeightedRarity(onlyLegendary, rng)).toBe("legendary");

    const zeroRarities: Record<RarityId, number> = {
      common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0,
    };
    expect(() => pickWeightedRarity(zeroRarities, rng)).toThrow();
  });

  it("reproduces identical SpinResult for identical seeds", () => {
    const a = spinSlotMachine(TEST_CONFIG, 2, 987654, "electric");
    const b = spinSlotMachine(TEST_CONFIG, 2, 987654, "electric");
    expect(a).toEqual(b);
    expect(a.spinCostPaid).toBe(20);
    expect(a.nextSpinCost).toBe(25);
    expect(a.summonedElements).toHaveLength(a.matches.length);
  });
});
