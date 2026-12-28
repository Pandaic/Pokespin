import { describe, expect, it } from "vitest";
import { BASE_FACTION_IDS, POKEMON_SPECIES } from "../data";
import type { ElementType } from "../core/types";
import {
  EGG_HATCH_ABSORB_LV,
  EGG_HATCH_STAT_MULTIPLIER,
  EGG_INCUBATION_WAVES,
  canAbsorb,
  computeUnitStats,
  createMysteryEggUnit,
  createUnitInstance,
  hatchEggUnit,
  isIncubatingEgg,
  resolveEvolutionStage,
} from "./absorption";
import { createBattleState, hasActiveSkill } from "./battleSim";
import { buildSlotConfigForActiveElements } from "./metaProgression";
import { createNewRun, startWaveBattle, summonElementsToRoster, tickRunBattle } from "./runState";

describe("Pokémon Egg wildcard & 2-wave incubation -> ★6V hatch", () => {
  it("keeps incubating eggs non-combatant, unabsorbable, and skill-less", () => {
    const egg = createMysteryEggUnit("egg_1", 200, 450, EGG_INCUBATION_WAVES, 1234, BASE_FACTION_IDS);
    const ally = createUnitInstance("charmander", "u1", 300, 450, 1);

    expect(isIncubatingEgg(egg)).toBe(true);
    expect(egg.eggWavesRemaining).toBe(2);
    expect(hasActiveSkill(egg)).toBe(false);
    expect(canAbsorb(egg, ally).ok).toBe(false);
    expect(canAbsorb(ally, egg).ok).toBe(false);

    const run = createNewRun(101);
    const battle = createBattleState([ally, egg], {
      waveNumber: 1,
      title: "孵蛋隔离测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    }, 10, 10, 99);

    expect(run.roster.length).toBeGreaterThan(0);
    expect(battle.units).toHaveLength(1);
    expect(battle.units[0].instanceId).toBe("u1");
  });

  it("hatches after 2 cleared waves as ★6V Lv.6 Epic/Legendary with +25% stats & Lv.2 imprint", () => {
    const egg = createMysteryEggUnit("egg_2", 220, 450, 2, 777, BASE_FACTION_IDS);
    const species = POKEMON_SPECIES[egg.speciesId];
    expect(["epic", "legendary"]).toContain(species.rarity);

    const hatched = hatchEggUnit(egg, 999, BASE_FACTION_IDS);
    expect(isIncubatingEgg(hatched)).toBe(false);
    expect(hatched.isEggHatched).toBe(true);
    expect(hatched.absorbLv).toBe(EGG_HATCH_ABSORB_LV);
    expect(hatched.imprints).toHaveLength(1);
    expect(hatched.imprints[0].level).toBe(2);

    const evoStage = resolveEvolutionStage(species, EGG_HATCH_ABSORB_LV);
    const normalStats = computeUnitStats(species, EGG_HATCH_ABSORB_LV, evoStage, false);
    const eggStats = computeUnitStats(species, EGG_HATCH_ABSORB_LV, evoStage, true);
    expect(hatched.maxHp).toBe(eggStats.maxHp);
    expect(hatched.atk).toBe(eggStats.atk);
    expect(hatched.maxHp).toBeGreaterThan(normalStats.maxHp);
    expect(hatched.atk).toBeGreaterThan(normalStats.atk);
    expect(hatched.maxHp / normalStats.maxHp).toBeCloseTo(EGG_HATCH_STAT_MULTIPLIER, 1);
    expect(hatched.atk / normalStats.atk).toBeCloseTo(EGG_HATCH_STAT_MULTIPLIER, 1);

    if (species.rarity === "epic") {
      expect(hatched.pendingPromotionChoices).toHaveLength(2);
    } else {
      expect(hatched.factionId).not.toBeNull();
    }
  });

  it("decrements eggWavesRemaining on wave clear and hatches cleanly at 0", () => {
    const baseRun = createNewRun(555, { starterSpeciesId: "charmander" });
    const { run: withEgg, summoned } = summonElementsToRoster(baseRun, [], { eggCount: 1 });
    expect(summoned).toHaveLength(1);
    expect(summoned[0].eggWavesRemaining).toBe(2);

    // Clear wave 1 (empty groups -> instant victory on step)
    let r = withEgg;
    for (let w = 0; w < 2; w += 1) {
      r = startWaveBattle(r);
      // Force empty enemies so wave clears deterministically
      r.battle!.spawnQueue = [];
      r.battle!.enemies = [];
      const res = tickRunBattle(r, 0.05);
      r = res.run;
      if (w === 0) {
        const midEgg = r.roster.find((u) => u.instanceId === summoned[0].instanceId)!;
        expect(midEgg.eggWavesRemaining).toBe(1);
      } else {
        const doneEgg = r.roster.find((u) => u.instanceId === summoned[0].instanceId)!;
        expect(isIncubatingEgg(doneEgg)).toBe(false);
        expect(doneEgg.isEggHatched).toBe(true);
        expect(r.lastHatchedUnitIds).toContain(doneEgg.instanceId);
      }
    }
  });

  it("instantly hatches a Triple-Egg pulled on the final Boss wave (wave 10)", () => {
    const wave10Run = { ...createNewRun(888), waveIndex: 9 };
    const { summoned } = summonElementsToRoster(wave10Run, [], { eggCount: 1 });
    expect(summoned).toHaveLength(1);
    expect(isIncubatingEgg(summoned[0])).toBe(false);
    expect(summoned[0].isEggHatched).toBe(true);
    expect(summoned[0].absorbLv).toBe(EGG_HATCH_ABSORB_LV);
  });

  it("restricts Mystery Egg species to the active slot elements of the current run", () => {
    const baseFive: ElementType[] = ["fire", "water", "grass", "electric", "psychic"];
    const baseFiveSet = new Set<ElementType>(baseFive);
    for (let s = 1; s <= 60; s += 1) {
      const baseRun = createNewRun(1000 + s * 17, { starterSpeciesId: "charmander" });
      const { summoned } = summonElementsToRoster(baseRun, [], { eggCount: 1 });
      expect(summoned).toHaveLength(1);
      expect(
        baseFiveSet.has(summoned[0].element),
        `egg leaked locked element ${summoned[0].element} (${summoned[0].speciesId}) on seed ${s}`,
      ).toBe(true);
    }

    const customFive: ElementType[] = ["fire", "ice", "dragon", "steel", "dark"];
    const customSet = new Set<ElementType>(customFive);
    const customCfg = buildSlotConfigForActiveElements(createNewRun(1).slotConfig, customFive);
    for (let s = 1; s <= 60; s += 1) {
      const customRun = createNewRun(5000 + s * 23, {
        starterSpeciesId: "charmander",
        slotConfig: customCfg,
      });
      const { summoned } = summonElementsToRoster(customRun, [], {
        eggCount: 1,
        effectiveSlotConfig: customCfg,
      });
      expect(summoned).toHaveLength(1);
      expect(
        customSet.has(summoned[0].element),
        `egg leaked inactive element ${summoned[0].element} (${summoned[0].speciesId}) on seed ${s}`,
      ).toBe(true);
    }
  });
});
