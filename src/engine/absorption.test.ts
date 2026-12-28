import { describe, it, expect } from "vitest";
import type { AssetManifest } from "../core/types";
import {
  ASCENSION_SKILLS,
  AWAKENING_ABSORB_LV,
  CORE_LIST,
  ENEMY_LIST,
  MAX_IMPRINT_LEVEL,
  OVERFLOW_ABSORB_BONUS,
  POKEMON_LIST,
  POKEMON_SPECIES,
  RARITY_ABSORB_GAIN,
  RARITY_IMPRINT_SLOTS,
  SAME_ELEMENT_ABSORB_BONUS,
  getCanonicalSecondaryType,
  rollAscensionChoices,
} from "../data";
import {
  LIMIT_BREAK_ABSORB_LV,
  RARITY_AWAKENING_LV,
  RARITY_LIMIT_BREAK_LV,
  RARITY_XP_COST_MULT,
  TEAM_SHARED_TRAINING_PROGRESS,
  absorbUnit,
  canAbsorb,
  chooseUnitAscension,
  computeActiveFactions,
  computeUnitStats,
  createUnitInstance,
  getAwakeningLvForRarity,
  getLimitBreakLvForRarity,
  grantDirectAbsorbLevels,
  selectHeldItem,
} from "./absorption";

describe("absorption, imprint, evolution, and Held Item Awakening", () => {
  it("sets rarity-based imprint slots matching Slotbound (1..5)", () => {
    expect(createUnitInstance("vulpix", "u1", 200, 300).maxImprintSlots).toBe(RARITY_IMPRINT_SLOTS.common);
    expect(createUnitInstance("growlithe", "u2", 200, 300).maxImprintSlots).toBe(RARITY_IMPRINT_SLOTS.uncommon);
    expect(createUnitInstance("charmander", "u3", 200, 300).maxImprintSlots).toBe(RARITY_IMPRINT_SLOTS.rare);
    expect(createUnitInstance("magmar", "u4", 200, 300).maxImprintSlots).toBe(RARITY_IMPRINT_SLOTS.epic);
    expect(createUnitInstance("moltres", "u5", 200, 300).maxImprintSlots).toBe(RARITY_IMPRINT_SLOTS.legendary);
    expect(RARITY_IMPRINT_SLOTS).toEqual({
      common: 1,
      uncommon: 2,
      rare: 3,
      epic: 4,
      legendary: 5,
    });
  });

  it("applies gentle +15% progress bonus on same-element absorb and scales XP cost by target rarity", () => {
    const target = createUnitInstance("vulpix", "t1", 300, 300, 1); // common (1.0x XP)
    const sameFeeder = createUnitInstance("charmander", "f1", 200, 300, 1); // fire, rare = 3 * 1.15 = 3.45
    const diffFeeder = createUnitInstance("oddish", "f2", 200, 340, 1); // grass, common = 1

    const r1 = absorbUnit([target, sameFeeder], "f1", "t1");
    expect(r1.sameElementBonusApplied).toBe(true);
    expect(r1.rawProgressGained).toBeCloseTo(
      RARITY_ABSORB_GAIN.rare * (1 + SAME_ELEMENT_ABSORB_BONUS) / RARITY_XP_COST_MULT.common,
      4,
    );
    expect(r1.absorbLvGained).toBe(3);
    expect(r1.updatedTarget.absorbProgress).toBeCloseTo(0.45, 4);
    expect(r1.imprintAction).toBe("equipped");

    // Rare target (1.3x XP) gains less progress from the same feeder than Common target (1.0x XP)
    const rareTarget = createUnitInstance("charmander", "t_rare", 300, 300, 1);
    const rRare = absorbUnit([rareTarget, diffFeeder], "f2", "t_rare");
    expect(rRare.sameElementBonusApplied).toBe(false);
    expect(rRare.rawProgressGained).toBeCloseTo(RARITY_ABSORB_GAIN.common / RARITY_XP_COST_MULT.rare, 4);
    expect(rRare.updatedTarget.absorbLv).toBe(1);
    expect(rRare.updatedTarget.imprints).toHaveLength(1);
  });

  it("upgrades duplicate imprint up to level 5 and converts overflow when slots are full", () => {
    let target = createUnitInstance("vulpix", "t1", 300, 300, 1); // common -> 1 slot

    // Equip first imprint
    let feeder = createUnitInstance("vulpix", "f1", 200, 300, 1);
    let res = absorbUnit([target, feeder], "f1", "t1");
    target = res.updatedTarget;
    expect(res.imprintAction).toBe("equipped");
    expect(target.imprints[0].level).toBe(1);

    // Upgrade same imprint up to MAX_IMPRINT_LEVEL (5)
    for (let expectedLv = 2; expectedLv <= MAX_IMPRINT_LEVEL; expectedLv += 1) {
      feeder = createUnitInstance("vulpix", `fu_${expectedLv}`, 200, 300, 1);
      res = absorbUnit([target, feeder], `fu_${expectedLv}`, "t1");
      target = res.updatedTarget;
      expect(res.imprintAction).toBe("upgraded");
      expect(target.imprints[0].level).toBe(expectedLv);
    }

    // Different imprint on full 1-slot unit without replaceSlotIndex -> converts to capped bonus Absorb LV!
    const prevLv = target.absorbLv;
    const otherFeeder = createUnitInstance("squirtle", "f_overflow", 200, 300, 1); // rare -> +1 overflow bonus
    res = absorbUnit([target, otherFeeder], "f_overflow", "t1");
    expect(res.imprintAction).toBe("converted_to_lv");
    expect(res.bonusLvFromOverflow).toBe(OVERFLOW_ABSORB_BONUS.rare);
    expect(res.updatedTarget.absorbLv).toBeGreaterThanOrEqual(prevLv + OVERFLOW_ABSORB_BONUS.rare);

    // Lv.5 MAX duplicate imprint ignores replaceSlotIndex and converts to overflow LV!
    const dupMaxFeeder = createUnitInstance("vulpix", "f_max_dup", 200, 300, 1);
    const dupRes = absorbUnit([res.updatedTarget, dupMaxFeeder], "f_max_dup", "t1", { replaceSlotIndex: 0 });
    expect(dupRes.imprintAction).toBe("converted_to_lv");
    expect(dupRes.updatedTarget.imprints[0]).toEqual({ skillId: "ember_burn", level: MAX_IMPRINT_LEVEL });

    // Explicit replaceSlotIndex swaps slot cleanly for a non-duplicate imprint
    const swapFeeder = createUnitInstance("oddish", "f_swap", 200, 300, 1);
    res = absorbUnit([res.updatedTarget, swapFeeder], "f_swap", "t1", { replaceSlotIndex: 0 });
    expect(res.imprintAction).toBe("replaced");
    expect(res.updatedTarget.imprints[0]).toEqual({ skillId: "leech_seed", level: 1 });
  });

  it("evolves Charmander -> Charmeleon (Lv8) -> Charizard (Lv18) and awakens Held Items at Lv30", () => {
    let target = createUnitInstance("charmander", "t1", 300, 300, 1);
    expect(target.evolutionStage).toBe(1);

    // Feed legendary moltres (+8 * 1.15 / 1.3 = 7.0769 -> Lv8) -> evolves to Stage 2
    const f1 = createUnitInstance("moltres", "f1", 200, 300, 1);
    let res = absorbUnit([target, f1], "f1", "t1", { seed: 111 });
    target = res.updatedTarget;
    expect(target.absorbLv).toBeGreaterThanOrEqual(8);
    expect(target.evolutionStage).toBe(2);
    expect(res.evolvedToStage).toBe(2);

    // Push past Lv18 -> evolves to Stage 3
    let seq = 1;
    while (target.absorbLv < 18) {
      const f = createUnitInstance("moltres", `f2_${seq}`, 200, 300, 1);
      seq += 1;
      res = absorbUnit([target, f], f.instanceId, "t1", { seed: 222 + seq });
      target = res.updatedTarget;
    }
    expect(target.evolutionStage).toBe(3);

    // Push past AWAKENING_ABSORB_LV (30 for rare) -> triggers 3 Held Item choices
    while (target.absorbLv < AWAKENING_ABSORB_LV) {
      const f = createUnitInstance("moltres", `fm_${seq}`, 200, 300, 1);
      seq += 1;
      res = absorbUnit([target, f], f.instanceId, "t1", { seed: 300 + seq });
      target = res.updatedTarget;
    }

    expect(target.pendingHeldItemChoices).not.toBeNull();
    expect(target.pendingHeldItemChoices).toHaveLength(3);
    // Fire unit's choice list includes Charcoal
    expect(target.pendingHeldItemChoices).toContain("charcoal");

    const chosenItem = target.pendingHeldItemChoices![0];
    const updatedRoster = selectHeldItem([target], target.instanceId, chosenItem);
    expect(updatedRoster[0].heldItemId).toBe(chosenItem);
    expect(updatedRoster[0].pendingHeldItemChoices).toBeNull();
  });

  it("softens stat growth past LV 30 and rejects invalid absorptions", () => {
    const species = POKEMON_SPECIES.charmander;
    const lv30 = computeUnitStats(species, 30, 3);
    const lv31 = computeUnitStats(species, 31, 3);
    const lv15 = computeUnitStats(species, 15, 3);
    const lv16 = computeUnitStats(species, 16, 3);
    expect(lv16.maxHp - lv15.maxHp).toBeGreaterThanOrEqual(lv31.maxHp - lv30.maxHp);

    const alive = createUnitInstance("charmander", "u1", 300, 300, 1);
    const dead = { ...createUnitInstance("vulpix", "u2", 200, 300, 1), alive: false };
    expect(canAbsorb(alive, alive).ok).toBe(false);
    expect(canAbsorb(dead, alive).ok).toBe(false);
    expect(RARITY_XP_COST_MULT.common).toBeLessThan(RARITY_XP_COST_MULT.uncommon);
    expect(RARITY_XP_COST_MULT.uncommon).toBeLessThan(RARITY_XP_COST_MULT.rare);
    expect(RARITY_XP_COST_MULT.rare).toBeLessThan(RARITY_XP_COST_MULT.epic);
    expect(RARITY_XP_COST_MULT.epic).toBeLessThan(RARITY_XP_COST_MULT.legendary);
    expect(RARITY_AWAKENING_LV.common).toBeLessThan(RARITY_AWAKENING_LV.uncommon);
    expect(RARITY_AWAKENING_LV.rare).toBe(AWAKENING_ABSORB_LV);
    expect(RARITY_AWAKENING_LV.epic).toBeLessThan(RARITY_AWAKENING_LV.legendary);
    expect(RARITY_LIMIT_BREAK_LV.common).toBeLessThan(RARITY_LIMIT_BREAK_LV.uncommon);
    expect(RARITY_LIMIT_BREAK_LV.rare).toBe(LIMIT_BREAK_ABSORB_LV);
    expect(RARITY_LIMIT_BREAK_LV.epic).toBeLessThan(RARITY_LIMIT_BREAK_LV.legendary);
    expect(getAwakeningLvForRarity("legendary", 20)).toBe(30);
    expect(RARITY_LIMIT_BREAK_LV).toEqual({
      common: 34,
      uncommon: 38,
      rare: 42,
      epic: 46,
      legendary: 52,
    });
    expect(getLimitBreakLvForRarity("legendary")).toBe(52);
    expect(() => absorbUnit([alive], "u1", "u1")).toThrow();
  });

  it("unlocks 3-choice dual-type ascension at limit break with canonical secondary type and rarity scaling", () => {
    const base = createUnitInstance("charmander", "asc_t", 300, 450, 41);
    expect(base.pendingAscensionChoices).toBeUndefined();

    const granted = grantDirectAbsorbLevels([base], "asc_t", 1, { seed: 777 });
    expect(granted.ascensionUnlocked).toBe(true);
    expect(granted.updatedUnit.limitBroken).toBe(true);
    const choices = granted.updatedUnit.pendingAscensionChoices!;
    expect(choices).toHaveLength(3);

    const defs = choices.map((id) => ASCENSION_SKILLS[id]);
    // Slot 1 guarantees canonical secondary type (charmander -> flying)
    expect(defs[0].type).toBe(getCanonicalSecondaryType("charmander"));
    expect(defs[0].type).toBe("flying");
    // All 3 choices have distinct types
    expect(new Set(defs.map((d) => d.type)).size).toBe(3);

    // Choose slot 1 -> unit gains secondaryType="flying" and ascensionSkillId
    const chosenRoster = chooseUnitAscension(granted.roster, "asc_t", choices[0]);
    const ascended = chosenRoster[0];
    expect(ascended.ascensionSkillId).toBe(choices[0]);
    expect(ascended.secondaryType).toBe("flying");
    expect(ascended.pendingAscensionChoices).toBeNull();

    // Higher rarity units roll significantly more epic/legendary ascension skills
    let commonHigh = 0;
    let legHigh = 0;
    for (let s = 1; s <= 150; s += 1) {
      const cPick = rollAscensionChoices("vulpix", "common", s * 17);
      const lPick = rollAscensionChoices("moltres", "legendary", s * 17);
      commonHigh += cPick.filter((id) => ["epic", "legendary"].includes(ASCENSION_SKILLS[id].rarity)).length;
      legHigh += lPick.filter((id) => ["epic", "legendary"].includes(ASCENSION_SKILLS[id].rarity)).length;
    }
    expect(legHigh).toBeGreaterThan(commonHigh * 2);
  });

  it("maps every evolution form 1:1 to a unique manifest assetKey with exact official Chinese name", async () => {
    const fsModuleName = "node:fs";
    const fsMod = (await import(/* @vite-ignore */ fsModuleName)) as {
      readFileSync(path: URL, encoding: string): string;
    };
    const manifestUrl = new URL("../../public/assets/manifest.json", import.meta.url);
    const manifest = JSON.parse(fsMod.readFileSync(manifestUrl, "utf8")) as AssetManifest;
    const entryByKey = new Map(manifest.assets.map((entry) => [entry.key, entry]));

    expect(manifest.assets).toHaveLength(290);
    for (const entry of manifest.assets) {
      expect(entry.status, `manifest entry ${entry.key} should have status "ready"`).toBe("ready");
    }
    expect(POKEMON_LIST).toHaveLength(60);

    const seenKeys = new Set<string>();
    const seenNames = new Set<string>();

    for (const species of POKEMON_LIST) {
      for (const form of species.forms) {
        expect(seenKeys.has(form.assetKey), `duplicate assetKey: ${form.assetKey}`).toBe(false);
        seenKeys.add(form.assetKey);

        expect(seenNames.has(form.name), `duplicate form name: ${form.name}`).toBe(false);
        seenNames.add(form.name);

        const entry = entryByKey.get(form.assetKey);
        expect(entry, `missing manifest entry for ${form.assetKey}`).toBeDefined();
        expect(entry!.label).toBe(form.name);
        expect(entry!.category).toBe("units");
      }
    }

    expect(seenKeys.size).toBe(114);
    expect(seenNames.size).toBe(114);

    expect(CORE_LIST).toHaveLength(45);
    for (const core of CORE_LIST) {
      const iconKey = `icon_core_${core.id}`;
      const coreEntry = entryByKey.get(iconKey);
      expect(coreEntry, `missing manifest entry for ${iconKey}`).toBeDefined();
      expect(coreEntry!.status, `core icon ${iconKey} should be ready`).toBe("ready");
    }
    const a11Keys = [
      "icon_meta_unlock_elem_ice",
      "icon_meta_unlock_elem_dragon",
      "icon_meta_unlock_elem_fighting",
      "icon_meta_unlock_elem_steel",
      "icon_meta_unlock_elem_dark",
      "icon_meta_unlock_elem_normal",
      "icon_item_never_melt_ice",
      "icon_item_dragon_fang",
      "icon_item_black_belt",
      "icon_item_metal_coat",
      "icon_item_black_glasses",
      "icon_item_silk_scarf",
    ];
    for (const key of a11Keys) {
      const a11Entry = entryByKey.get(key);
      expect(a11Entry, `missing manifest entry for ${key}`).toBeDefined();
      expect(a11Entry!.status, `A11 asset ${key} should be ready`).toBe("ready");
    }
    const a10MetaAndBgKeys = [
      "icon_meta_unlock_core_egg",
      "icon_meta_unlock_core_tycoon",
      "icon_meta_unlock_core_nudge",
      "icon_meta_unlock_core_combo",
      "icon_meta_unlock_core_alchemy",
      "icon_meta_unlock_core_thorns",
      "icon_meta_unlock_core_gambler",
      "bg_power_plant",
      "bg_sky_pillar",
    ];
    for (const key of a10MetaAndBgKeys) {
      const a10Entry = entryByKey.get(key);
      expect(a10Entry, `missing manifest entry for ${key}`).toBeDefined();
      expect(a10Entry!.status, `A10 asset ${key} should be ready`).toBe("ready");
    }
    expect(
      entryByKey.get("icon_meta_core_slot_cap"),
      "missing manifest entry for icon_meta_core_slot_cap",
    ).toBeDefined();
    expect(
      entryByKey.get("icon_meta_relic_slot_cap"),
      "missing manifest entry for icon_meta_relic_slot_cap",
    ).toBeDefined();

    // Lock 156/156 PMD multi-frame pixel sprite sheets (114 ally forms + 42 enemies)
    const sheetsUrl = new URL("../../public/assets/sheets/sheets.json", import.meta.url);
    const sheets = JSON.parse(fsMod.readFileSync(sheetsUrl, "utf8")) as Record<
      string,
      {
        path: string;
        footRatio: number;
        clips: Record<string, { y: number; frameW: number; frameH: number; frames: number; durations: number[] }>;
      }
    >;
    const existsSyncFn = (fsMod as unknown as { existsSync(path: URL): boolean }).existsSync;
    const requiredClips = ["idle", "walk", "attack", "skill", "hurt"] as const;
    expect(Object.keys(sheets)).toHaveLength(156);

    const allSpriteKeys = [
      ...POKEMON_LIST.flatMap((s) => s.forms.map((f) => f.assetKey)),
      ...ENEMY_LIST.map((e) => e.assetKey),
    ];
    expect(allSpriteKeys).toHaveLength(156);

    for (const spriteKey of allSpriteKeys) {
      const sheet = sheets[spriteKey];
      expect(sheet, `missing pixel sprite sheet entry for ${spriteKey}`).toBeDefined();
      const pngUrl = new URL(`../../public/${sheet.path}`, import.meta.url);
      expect(existsSyncFn(pngUrl), `missing sprite sheet PNG for ${spriteKey}: ${sheet.path}`).toBe(true);
      for (const clipName of requiredClips) {
        const clip = sheet.clips[clipName];
        expect(clip, `missing clip ${clipName} on ${spriteKey}`).toBeDefined();
        // poke_arcanine.idle is natively 1-frame in upstream PMDCollab; all other 509 clips are multi-frame
        const minFrames = spriteKey === "poke_arcanine" && clipName === "idle" ? 1 : 2;
        expect(clip.frames, `clip ${clipName} has <${minFrames} frames on ${spriteKey}`).toBeGreaterThanOrEqual(minFrames);
        expect(clip.durations.length, `clip ${clipName} missing durations on ${spriteKey}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("inherits 80% of trained Absorb LV from feeders above Lv.1", () => {
    const target = createUnitInstance("charmander", "t1", 300, 300, 1); // rare (1.3x XP cost)
    const trainedFeeder = createUnitInstance("squirtle", "f_lv11", 200, 300, 11); // rare(3) + (11-1)*0.8 = 11
    const res = absorbUnit([target, trainedFeeder], "f_lv11", "t1");
    expect(res.sameElementBonusApplied).toBe(false);
    expect(res.rawProgressGained).toBeCloseTo(11 / RARITY_XP_COST_MULT.rare, 4);
    expect(res.absorbLvGained).toBe(8);
    expect(res.updatedTarget.absorbLv).toBe(9);
  });

  it("assigns innate base faction to Stage-1 units and shares training progress with teammates", () => {
    const c1 = createUnitInstance("charmander", "c1", 200, 450, 1);
    const g1 = createUnitInstance("growlithe", "g1", 260, 450, 1);
    expect(c1.factionId).toBe("sun");
    expect(g1.factionId).toBe("sun");
    const active = computeActiveFactions([c1, g1]);
    expect(active.find((f) => f.factionId === "sun")?.activeTier).toBe(2);

    const feeder = createUnitInstance("vulpix", "f1", 320, 450, 1);
    const res = absorbUnit([c1, g1, feeder], "f1", "c1");
    expect(res.sharedTrainingCount).toBe(1);
    const teammate = res.roster.find((u) => u.instanceId === "g1")!;
    expect(teammate.absorbProgress).toBeCloseTo(
      TEAM_SHARED_TRAINING_PROGRESS / RARITY_XP_COST_MULT.uncommon,
      4,
    );

    // High-level diminishing returns above Lv.20 / Lv.40 (scaled by rare 1.3x XP cost)
    const highCarry = createUnitInstance("charmander", "hc", 200, 450, 22);
    const highFeeder = createUnitInstance("oddish", "hf", 260, 450, 1); // base 1 * 0.55 / 1.3
    const highRes = absorbUnit([highCarry, highFeeder], "hf", "hc");
    expect(highRes.rawProgressGained).toBeCloseTo(0.55 / RARITY_XP_COST_MULT.rare, 4);

    const endCarry = createUnitInstance("charmander", "ec", 200, 450, 42);
    const endFeeder = createUnitInstance("oddish", "ef", 260, 450, 1); // base 1 * 0.18 / 1.3
    const endRes = absorbUnit([endCarry, endFeeder], "ef", "ec");
    expect(endRes.rawProgressGained).toBeCloseTo(0.18 / RARITY_XP_COST_MULT.rare, 4);
  });
});
