import { describe, it, expect } from "vitest";
import { INITIAL_BASE_HP, INITIAL_GOLD, WAVES } from "../data";
import { createUnitInstance } from "./absorption";
import { BATTLEFIELD_BOUNDS } from "./battleSim";
import type { RunState } from "./runState";
import {
  chooseRunHeldItem,
  createNewRun,
  getCurrentWave,
  getNextSpinCost,
  getPreferredFallbackElement,
  performRunAbsorb,
  performRunSpin,
  repositionRosterUnit,
  startWaveBattle,
  tickRunBattle,
} from "./runState";

describe("runState (Pokémon × Slotbound)", () => {
  it("starts a new run with Charmander, initial gold, and prep phase", () => {
    const run = createNewRun(12345);
    expect(run.phase).toBe("prep");
    expect(run.waveIndex).toBe(0);
    expect(run.gold).toBe(INITIAL_GOLD);
    expect(run.baseHp).toBe(INITIAL_BASE_HP);
    expect(run.roster).toHaveLength(1);
    expect(run.roster[0].speciesId).toBe("charmander");
    expect(getCurrentWave(run).waveNumber).toBe(1);
  });

  it("deducts gold, escalates spin cost, summons Pokémon by element/rarity, and rejects broke spins", () => {
    let run = createNewRun(77);
    const firstCost = getNextSpinCost(run);
    expect(firstCost).toBe(run.slotConfig.baseSpinCost);

    const spin1 = performRunSpin(run);
    run = spin1.run;
    expect(run.gold).toBe(INITIAL_GOLD - firstCost);
    expect(run.spinsThisWave).toBe(1);
    expect(getNextSpinCost(run)).toBe(firstCost + run.slotConfig.spinCostStep);
    expect(spin1.summoned).toHaveLength(spin1.spinResult.summonedElements.length);

    expect(() => performRunSpin({ ...run, gold: 0 })).toThrow();
  });

  it("picks highest Absorb LV element as Joker fallback", () => {
    expect(getPreferredFallbackElement([])).toBe("fire");
    const roster = [
      createUnitInstance("charmander", "c1", 320, 300, 1),
      createUnitInstance("abra", "a1", 220, 300, 8),
      createUnitInstance("squirtle", "s1", 460, 300, 3),
    ];
    expect(getPreferredFallbackElement(roster)).toBe("psychic");
  });

  it("handles absorption, Held Item choice, and prep-zone clamping", () => {
    let run = {
      ...createNewRun(5),
      roster: [
        createUnitInstance("charmander", "u1", 330, 340, 29),
        createUnitInstance("moltres", "u2", 330, 390, 1),
      ],
    };

    const absorbed = performRunAbsorb(run, "u2", "u1");
    run = absorbed.run;
    expect(run.roster).toHaveLength(1);
    expect(absorbed.details.updatedTarget.pendingHeldItemChoices).toHaveLength(3);

    const pick = absorbed.details.updatedTarget.pendingHeldItemChoices![0];
    run = chooseRunHeldItem(run, "u1", pick);
    expect(run.roster[0].heldItemId).toBe(pick);
    expect(run.roster[0].pendingHeldItemChoices).toBeNull();

    const moved = repositionRosterUnit(run, "u1", 9999, -500);
    expect(moved.roster[0].x).toBe(BATTLEFIELD_BOUNDS.prepMaxX);
    expect(moved.roster[0].y).toBe(BATTLEFIELD_BOUNDS.prepMinY);

    const battleRun = startWaveBattle(moved);
    expect(() => performRunAbsorb(battleRun, "u1", "u2")).toThrow();
    expect(() => performRunSpin(battleRun)).toThrow();
  });

  it("advances wave, resets spinsThisWave, credits gold, and reaches final victory/defeat", () => {
    let run = {
      ...createNewRun(2026),
      spinsThisWave: 2,
      roster: [
        { ...createUnitInstance("charmander", "u1", 330, 350, 20), imprints: [{ skillId: "flamethrower_blast", level: 2 }] },
        { ...createUnitInstance("squirtle", "u2", 460, 350, 20), imprints: [{ skillId: "aqua_ring_shield", level: 2 }] },
      ],
    };
    const startGold = run.gold;
    run = startWaveBattle(run);
    for (let i = 0; i < 4000 && run.phase === "battle"; i += 1) {
      run = tickRunBattle(run, 0.05).run;
    }

    expect(run.phase).toBe("prep");
    expect(run.waveIndex).toBe(1);
    expect(run.spinsThisWave).toBe(0);
    expect(run.gold).toBeGreaterThan(startGold);

    let finalRun: RunState = {
      ...run,
      waveIndex: WAVES.length - 1,
      roster: [
        { ...createUnitInstance("moltres", "f1", 320, 340, 45), heldItemId: "life_orb" as const },
        { ...createUnitInstance("zapdos", "f2", 260, 380, 45), heldItemId: "choice_scarf" as const },
        { ...createUnitInstance("articuno", "f3", 440, 360, 45), heldItemId: "leftovers" as const },
      ],
    };
    finalRun = startWaveBattle(finalRun);
    for (let i = 0; i < 6000 && finalRun.phase === "battle"; i += 1) {
      finalRun = tickRunBattle(finalRun, 0.05).run;
    }
    expect(finalRun.phase).toBe("victory");

    let emptyRun = { ...createNewRun(99, { starterSpeciesId: null }), baseHp: 1, maxBaseHp: 10 };
    emptyRun = startWaveBattle(emptyRun);
    for (let i = 0; i < 4000 && emptyRun.phase === "battle"; i += 1) {
      emptyRun = tickRunBattle(emptyRun, 0.05).run;
    }
    expect(emptyRun.phase).toBe("defeat");
  });

  it("inflates base spin cost across waves to prevent late-game infinite spins", () => {
    const wave1 = createNewRun(77, { initialGold: 100 });
    expect(getNextSpinCost(wave1)).toBe(wave1.slotConfig.baseSpinCost);

    const wave5 = { ...wave1, waveIndex: 4, spinsThisWave: 0 };
    expect(getNextSpinCost(wave5)).toBe(wave1.slotConfig.baseSpinCost + 8);

    const spin = performRunSpin(wave5);
    expect(spin.spinResult.spinCostPaid).toBe(wave1.slotConfig.baseSpinCost + 8);
    expect(spin.spinResult.nextSpinCost).toBe(
      wave1.slotConfig.baseSpinCost + 8 + wave1.slotConfig.spinCostStep,
    );
  });
});
