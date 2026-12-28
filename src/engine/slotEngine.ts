/**
 * SpinLegion (Pokémon × Slotbound) 3×3 element slot machine — deterministic engine.
 *
 * Pure TypeScript only — zero DOM / Canvas / Node imports, zero Math.random().
 */

import type {
  ElementType,
  GridCoord,
  PaylineDefinition,
  PaylineMatch,
  RarityId,
  SlotConfig,
  SlotGrid,
  SlotRow,
  SlotSymbolId,
  SpinResult,
} from "../core/types";
import { createSeededRng } from "./prng";
import type { RngFn } from "./prng";

const GRID_SIZE = 3;

/** Fixed symbol iteration order so weighted picks stay deterministic. */
const SYMBOL_ORDER: readonly SlotSymbolId[] = [
  "fire",
  "water",
  "grass",
  "electric",
  "psychic",
  "ice",
  "dragon",
  "fighting",
  "steel",
  "dark",
  "normal",
  "joker",
];

const RARITY_ORDER: readonly RarityId[] = [
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
];

function cell(row: number, col: number): GridCoord {
  return [row, col];
}

/** All 8 paylines: 3 rows, 3 columns, 2 diagonals. Coordinates are [row, col]. */
export const PAYLINES: readonly PaylineDefinition[] = [
  { id: "row0", cells: [cell(0, 0), cell(0, 1), cell(0, 2)] },
  { id: "row1", cells: [cell(1, 0), cell(1, 1), cell(1, 2)] },
  { id: "row2", cells: [cell(2, 0), cell(2, 1), cell(2, 2)] },
  { id: "col0", cells: [cell(0, 0), cell(1, 0), cell(2, 0)] },
  { id: "col1", cells: [cell(0, 1), cell(1, 1), cell(2, 1)] },
  { id: "col2", cells: [cell(0, 2), cell(1, 2), cell(2, 2)] },
  { id: "diagMain", cells: [cell(0, 0), cell(1, 1), cell(2, 2)] },
  { id: "diagAnti", cells: [cell(0, 2), cell(1, 1), cell(2, 0)] },
];

export function calculateSpinCost(
  baseSpinCost: number,
  spinCostStep: number,
  spinsTakenThisWave: number,
): number {
  return baseSpinCost + spinCostStep * Math.max(0, Math.floor(spinsTakenThisWave));
}

function pickFromWeightedOrder<K extends string>(
  order: readonly K[],
  weights: Record<K, number>,
  rng: RngFn,
  label: string,
): K {
  let totalWeight = 0;
  const positive: Array<{ key: K; weight: number }> = [];

  for (const key of order) {
    const raw = weights[key];
    const weight = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
    if (weight > 0) {
      totalWeight += weight;
      positive.push({ key, weight });
    }
  }

  if (totalWeight <= 0 || positive.length === 0) {
    throw new Error(`${label}: total weight must be greater than 0.`);
  }

  const roll = rng() * totalWeight;
  let cumulative = 0;
  let lastKey = positive[positive.length - 1].key;

  for (const entry of positive) {
    cumulative += entry.weight;
    if (roll < cumulative) {
      return entry.key;
    }
    lastKey = entry.key;
  }

  return lastKey;
}

export function pickWeightedSymbol(
  weights: Record<SlotSymbolId, number>,
  rng: RngFn,
): SlotSymbolId {
  return pickFromWeightedOrder(SYMBOL_ORDER, weights, rng, "pickWeightedSymbol");
}

export function pickWeightedRarity(
  weights: Record<RarityId, number>,
  rng: RngFn,
): RarityId {
  return pickFromWeightedOrder(RARITY_ORDER, weights, rng, "pickWeightedRarity");
}

export function generateSlotGrid(
  weights: Record<SlotSymbolId, number>,
  rng: RngFn,
): SlotGrid {
  const rows: SlotRow[] = [];
  for (let rowIndex = 0; rowIndex < GRID_SIZE; rowIndex += 1) {
    const symbols: SlotSymbolId[] = [];
    for (let colIndex = 0; colIndex < GRID_SIZE; colIndex += 1) {
      symbols.push(pickWeightedSymbol(weights, rng));
    }
    rows.push([symbols[0], symbols[1], symbols[2]]);
  }
  return [rows[0], rows[1], rows[2]];
}

/**
 * Evaluate all 8 paylines on a 3×3 element grid.
 * - 0 jokers: 3 identical elements → that element.
 * - 1 joker: other 2 non-joker symbols identical → that element.
 * - 2 jokers: the single remaining element → that element.
 * - 3 jokers: fallbackElement (usedJokerCount = 3).
 */
export function evaluateGrid(
  grid: SlotGrid,
  fallbackElement: ElementType = "fire",
): PaylineMatch[] {
  const matches: PaylineMatch[] = [];

  for (const payline of PAYLINES) {
    const symbols: SlotSymbolId[] = payline.cells.map(
      ([rowIndex, colIndex]) => grid[rowIndex][colIndex],
    );

    let jokerCount = 0;
    let firstElement: ElementType | null = null;
    let allNonJokersEqual = true;

    for (const symbol of symbols) {
      if (symbol === "joker") {
        jokerCount += 1;
        continue;
      }
      if (firstElement === null) {
        firstElement = symbol;
      } else if (symbol !== firstElement) {
        allNonJokersEqual = false;
      }
    }

    let resolvedElement: ElementType | null = null;
    if (jokerCount === 3) {
      resolvedElement = fallbackElement;
    } else if (firstElement !== null && allNonJokersEqual) {
      resolvedElement = firstElement;
    }

    if (resolvedElement !== null) {
      const s0 = grid[payline.cells[0][0]][payline.cells[0][1]];
      const s1 = grid[payline.cells[1][0]][payline.cells[1][1]];
      const s2 = grid[payline.cells[2][0]][payline.cells[2][1]];
      matches.push({
        paylineId: payline.id,
        resolvedElement,
        usedJokerCount: jokerCount,
        cells: payline.cells,
        symbols: [s0, s1, s2],
      });
    }
  }

  return matches;
}

export function spinSlotMachine(
  config: SlotConfig,
  spinsTakenThisWave: number,
  seed: number,
  fallbackElement: ElementType = "fire",
): SpinResult {
  const rng = createSeededRng(seed);
  const grid = generateSlotGrid(config.symbolWeights, rng);
  const matches = evaluateGrid(grid, fallbackElement);

  const spinCostPaid = calculateSpinCost(
    config.baseSpinCost,
    config.spinCostStep,
    spinsTakenThisWave,
  );
  const nextSpinCost = calculateSpinCost(
    config.baseSpinCost,
    config.spinCostStep,
    spinsTakenThisWave + 1,
  );
  const summonedElements: ElementType[] = matches.map((m) => m.resolvedElement);

  return {
    grid,
    matches,
    summonedElements,
    spinCostPaid,
    nextSpinCost,
    seedUsed: seed,
  };
}
