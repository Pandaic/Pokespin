/**
 * Deterministic pseudo-random number generator (Mulberry32).
 *
 * Pure TypeScript only — zero DOM / Node dependency, zero Math.random().
 * The returned generator yields floats in [0, 1) and is fully reproducible
 * for a given seed, which keeps the slot engine deterministic across runs.
 */

/** Returns a float in [0, 1). */
export type RngFn = () => number;

/**
 * Create a deterministic RNG function seeded with `seed`.
 * The same seed always yields the same sequence of values.
 */
export function createSeededRng(seed: number): RngFn {
  let state = Math.floor(seed) >>> 0;

  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
