import { describe, it, expect } from "vitest";
import type { WaveConfig } from "../core/types";
import {
  ALL_FACTION_IDS,
  ASCENSION_SKILLS,
  CORES,
  HELD_ITEMS,
  POKEMON_SPECIES,
  PRESET_BUILDS,
  STAB_MULTIPLIER,
  TYPE_ADVANTAGE_MULTIPLIER,
  TYPE_DISADVANTAGE_MULTIPLIER,
  TYPE_DUAL_ADVANTAGE_CAP,
  TYPE_DUAL_DISADVANTAGE_FLOOR,
  TYPE_IMMUNE_SOFT_MULTIPLIER,
  getTypeEffectiveness,
  hasStab,
} from "../data";
import { createUnitInstance } from "./absorption";
import {
  BATTLEFIELD_BOUNDS,
  computeWaveLeakDamage,
  createBattleState,
  getUnitMaxMana,
  hasActiveSkill,
  stepBattle,
} from "./battleSim";

describe("battleSim (Pokémon × Slotbound)", () => {
  it("uses full 18-type effectiveness chart with roguelike multipliers and softened immunities", () => {
    expect(TYPE_ADVANTAGE_MULTIPLIER).toBe(1.25);
    expect(TYPE_DISADVANTAGE_MULTIPLIER).toBe(0.82);
    expect(TYPE_IMMUNE_SOFT_MULTIPLIER).toBe(0.55);
    expect(STAB_MULTIPLIER).toBe(1.3);

    expect(getTypeEffectiveness("fire", "grass")).toBe(1.25);
    expect(getTypeEffectiveness("water", "fire")).toBe(1.25);
    expect(getTypeEffectiveness("grass", "water")).toBe(1.25);
    expect(getTypeEffectiveness("electric", "water")).toBe(1.25);
    expect(getTypeEffectiveness("fire", "water")).toBe(0.82);
    expect(getTypeEffectiveness("electric", "fire")).toBe(1.0);

    // Dual-type weaknesses cap at 1.50, dual resistances floor at 0.68, immunities soften to 0.55
    expect(getTypeEffectiveness("ice", "dragon", "flying")).toBe(TYPE_DUAL_ADVANTAGE_CAP);
    expect(getTypeEffectiveness("fire", "water", "dragon")).toBe(TYPE_DUAL_DISADVANTAGE_FLOOR);
    expect(getTypeEffectiveness("electric", "ground")).toBe(0.55);
    expect(getTypeEffectiveness("normal", "ghost")).toBe(0.55);
    expect(getTypeEffectiveness("dragon", "fairy")).toBe(0.55);
    expect(getTypeEffectiveness("ground", "flying")).toBe(0.55);
    expect(getTypeEffectiveness("fighting", "normal", "dark")).toBe(TYPE_DUAL_ADVANTAGE_CAP);
    // Cancel out: ground vs grass/rock -> 0.82 * 1.25 ≈ 1.02 (IEEE-754 rounded)
    expect(getTypeEffectiveness("ground", "grass", "rock")).toBeCloseTo(1.02, 2);

    // STAB checks primary and secondary type
    expect(hasStab("fire", "fire", null)).toBe(true);
    expect(hasStab("flying", "fire", "flying")).toBe(true);
    expect(hasStab("water", "fire", "flying")).toBe(false);
  });

  it("produces deterministic results for identical seeds", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "测试波",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [{ enemyId: "rattata", count: 3, delaySec: 0, intervalSec: 0.4 }],
    };
    const roster = [
      { ...createUnitInstance("squirtle", "u1", 440, 360, 4), imprints: [{ skillId: "water_pulse_slow", level: 2 }] },
      { ...createUnitInstance("charmander", "u2", 260, 350, 4), imprints: [{ skillId: "ember_burn", level: 2 }] },
    ];

    const s1 = createBattleState(roster, wave, 10, 10, 555);
    const s2 = createBattleState(roster, wave, 10, 10, 555);
    const e1 = [];
    const e2 = [];
    for (let i = 0; i < 600 && s1.status === "running"; i += 1) {
      e1.push(...stepBattle(s1, 0.05));
    }
    for (let i = 0; i < 600 && s2.status === "running"; i += 1) {
      e2.push(...stepBattle(s2, 0.05));
    }

    expect(s1.status).toBe(s2.status);
    expect(s1.goldEarned).toBe(s2.goldEarned);
    expect(e1).toEqual(e2);
  });

  it("triggers Aqua Ring shield at battle start and Focus Sash survives one lethal hit at 1 HP", () => {
    const tank = {
      ...createUnitInstance("squirtle", "t1", 460, 360, 1),
      imprints: [{ skillId: "aqua_ring_shield", level: 1 }],
      heldItemId: "focus_sash" as const,
    };
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "护盾与披带",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const state = createBattleState([tank], wave, 10, 10, 1);
    expect(state.units[0].shieldHp).toBeGreaterThan(0);

    // Spawn an enemy with massive ATK right next to tank
    state.enemies.push({
      instanceId: "e_nuke",
      enemyId: "onix",
      element: "fire",
      isBoss: false,
      maxHp: 5000,
      hp: 5000,
      atk: 9999,
      attackRange: 100,
      attackInterval: 0.5,
      moveSpeed: 0,
      goldReward: 5,
      x: 500,
      y: 360,
      cooldown: 0,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    // First hit breaks shield + triggers Focus Sash leaving HP at 1
    stepBattle(state, 0.05);
    expect(state.units[0].shieldHp).toBe(0);
    expect(state.units[0].hp).toBe(1);
    expect(state.units[0].alive).toBe(true);
    expect(state.units[0].focusSashUsed).toBe(true);

    // Second lethal hit defeats the unit
    for (let i = 0; i < 15 && state.units[0].alive; i += 1) {
      stepBattle(state, 0.05);
    }
    expect(state.units[0].alive).toBe(false);
  });

  it("triggers Leech Seed lifesteal and deals tiered damage (1 + 2 Boss bonus = 3) on boss breach", () => {
    const grass = {
      ...createUnitInstance("bulbasaur", "g1", 460, 360, 3),
      imprints: [{ skillId: "leech_seed", level: 2 }],
    };
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "寄生种子测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const state = createBattleState([grass], wave, 3, 6, 42);
    state.units[0].hp = 40;
    state.enemies.push({
      instanceId: "e1",
      enemyId: "onix",
      element: "fire",
      isBoss: false,
      maxHp: 500,
      hp: 500,
      atk: 1,
      attackRange: 60,
      attackInterval: 5,
      moveSpeed: 0,
      goldReward: 5,
      x: 500,
      y: 360,
      cooldown: 5,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    const events = stepBattle(state, 0.05);
    expect(events.some((e) => e.type === "imprint_proc" && e.effect === "lifesteal")).toBe(true);
    expect(state.units[0].hp).toBeGreaterThan(40);

    // Boss breach deals tiered 1 + 2 Boss bonus = 3 damage -> defeat
    state.enemies.push({
      instanceId: "boss1",
      enemyId: "boss_mewtwo",
      element: "psychic",
      isBoss: true,
      maxHp: 1000,
      hp: 1000,
      atk: 10,
      attackRange: 50,
      attackInterval: 2,
      moveSpeed: 100,
      goldReward: 50,
      x: BATTLEFIELD_BOUNDS.minX + 1,
      y: 360,
      cooldown: 2,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 100,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });
    const breachEvents = stepBattle(state, 0.05);
    expect(breachEvents.some((e) => e.type === "base_breached" && e.damage === 3)).toBe(true);
    expect(state.status).toBe("defeat");
  });

  it("keeps Stage 1 multi-form units mana-free with normal attacks only", () => {
    const stage1 = createUnitInstance("charmander", "c1", 300, 450, 1);
    expect(hasActiveSkill(stage1)).toBe(false);
    expect(getUnitMaxMana(stage1)).toBe(0);

    const wave: WaveConfig = {
      waveNumber: 1,
      title: "一阶无蓝条",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const state = createBattleState([stage1], wave, 10, 10, 7);
    expect(state.units[0].maxMana).toBe(0);
    state.enemies.push({
      instanceId: "e_dummy",
      enemyId: "onix",
      element: "water",
      isBoss: false,
      maxHp: 5000,
      hp: 5000,
      atk: 1,
      attackRange: 60,
      attackInterval: 5,
      moveSpeed: 0,
      goldReward: 5,
      x: 420,
      y: 450,
      cooldown: 5,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    const castEvents = [];
    for (let i = 0; i < 120; i += 1) {
      castEvents.push(...stepBattle(state, 0.05).filter((e) => e.type === "attack_cast"));
    }
    expect(castEvents.length).toBeGreaterThan(2);
    expect(castEvents.every((e) => e.type === "attack_cast" && !e.isSkill)).toBe(true);
    expect(state.units[0].mana).toBe(0);
  });

  it("charges mana on Stage 2 units and auto-casts skill when full", () => {
    const stage2 = createUnitInstance("charmander", "c2", 300, 450, 8);
    expect(stage2.evolutionStage).toBe(2);
    expect(hasActiveSkill(stage2)).toBe(true);
    expect(getUnitMaxMana(stage2)).toBe(100);

    const wave: WaveConfig = {
      waveNumber: 1,
      title: "二阶自动放技能",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const state = createBattleState([stage2], wave, 10, 10, 9);
    expect(state.units[0].maxMana).toBe(100);
    state.enemies.push({
      instanceId: "e_dummy2",
      enemyId: "onix",
      element: "water",
      isBoss: false,
      maxHp: 5000,
      hp: 5000,
      atk: 1,
      attackRange: 60,
      attackInterval: 5,
      moveSpeed: 0,
      goldReward: 5,
      x: 420,
      y: 450,
      cooldown: 5,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    let sawNormal = false;
    let sawSkill = false;
    let resetAfterSkill = false;
    for (let i = 0; i < 160; i += 1) {
      const evs = stepBattle(state, 0.05);
      for (const e of evs) {
        if (e.type === "attack_cast" && e.team === "ally") {
          if (e.isSkill) {
            sawSkill = true;
            if (state.units[0].mana < 10) resetAfterSkill = true;
          } else {
            sawNormal = true;
          }
        }
      }
      if (sawNormal && sawSkill) break;
    }
    expect(sawNormal).toBe(true);
    expect(sawSkill).toBe(true);
    expect(resetAfterSkill).toBe(true);
  });

  it("gives Legendaries innate mana skills and unlocks single-form Epics at LV.6", () => {
    const moltres = createUnitInstance("moltres", "m1", 300, 450, 1);
    expect(hasActiveSkill(moltres)).toBe(true);
    expect(getUnitMaxMana(moltres)).toBe(90);

    const laprasLv1 = createUnitInstance("lapras", "l1", 300, 450, 1);
    const laprasLv6 = createUnitInstance("lapras", "l6", 300, 450, 6);
    expect(hasActiveSkill(laprasLv1)).toBe(false);
    expect(getUnitMaxMana(laprasLv1)).toBe(0);
    expect(hasActiveSkill(laprasLv6)).toBe(true);
    expect(getUnitMaxMana(laprasLv6)).toBe(100);
  });

  it("fires ranged crit imprint_proc once on impact (not twice) and preserves isCrit on damage event", () => {
    // Give ranged unit guaranteed crit via thunderbolt_crit + guaranteed proc via leech_seed (procChance 1)
    const shooter = {
      ...createUnitInstance("vulpix", "v1", 260, 450, 1),
      imprints: [
        { skillId: "thunderbolt_crit", level: 20 },
        { skillId: "leech_seed", level: 1 },
      ],
    };
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "远程暴击单次触发",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const state = createBattleState([shooter], wave, 10, 10, 11);
    state.enemies.push({
      instanceId: "e_far",
      enemyId: "onix",
      element: "grass",
      isBoss: false,
      maxHp: 5000,
      hp: 5000,
      atk: 1,
      attackRange: 60,
      attackInterval: 5,
      moveSpeed: 0,
      goldReward: 5,
      x: 420,
      y: 450,
      cooldown: 5,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    // Freeze shooter cooldown after first shot
    const allEvents = [];
    for (let i = 0; i < 20; i += 1) {
      const evs = stepBattle(state, 0.05);
      allEvents.push(...evs);
      if (state.units[0].cooldown > 0) {
        state.units[0].cooldown = 99;
      }
    }
    const lifestealProcs = allEvents.filter((e) => e.type === "imprint_proc" && e.effect === "lifesteal");
    const critDamages = allEvents.filter((e) => e.type === "damage" && e.team === "ally" && e.isCrit === true);
    expect(lifestealProcs).toHaveLength(1);
    expect(critDamages.length).toBeGreaterThanOrEqual(1);
  });

  it("applies workshop faction bonus to on_battle_start shields and burn_aoe hits nearby enemies with sun mult", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "工坊与日照AOE灼烧",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const shieldBaseUnit = {
      ...createUnitInstance("squirtle", "s1", 260, 450, 1),
      imprints: [{ skillId: "aqua_ring_shield", level: 1 }],
    };
    const ws1 = { ...shieldBaseUnit, factionId: "workshop" as const };
    const ws2 = { ...createUnitInstance("abra", "a1", 240, 450, 1), factionId: "workshop" as const };

    const withoutWs = createBattleState([shieldBaseUnit], wave, 10, 10, 1);
    const withWs = createBattleState([ws1, ws2], wave, 10, 10, 1, { unlockedFactions: ["workshop"] });
    expect(withWs.units[0].shieldHp).toBeGreaterThan(withoutWs.units[0].shieldHp);

    // burn_aoe + sun 2-piece
    const char = {
      ...createUnitInstance("charmander", "c_sun", 260, 450, 8),
      promotionBranchId: "charmander_sun",
      factionId: "sun" as const,
    };
    const vulpix = { ...createUnitInstance("vulpix", "v_sun", 200, 450, 1), factionId: "sun" as const };
    const bState = createBattleState([char, vulpix], wave, 10, 10, 5, { unlockedFactions: ["sun"] });
    bState.units[0].mana = bState.units[0].maxMana;
    bState.enemies.push(
      {
        instanceId: "e1",
        enemyId: "onix",
        element: "grass",
        isBoss: false,
        maxHp: 5000,
        hp: 5000,
        atk: 1,
        attackRange: 60,
        attackInterval: 5,
        moveSpeed: 0,
        goldReward: 5,
        x: 420,
        y: 450,
        cooldown: 5,
        alive: true,
        burnTimer: 0,
        burnDps: 0,
        burnTickAccum: 0,
        slowTimer: 0,
        slowFactor: 0,
        stunTimer: 0,
        hitFlashTimer: 0,
        attackAnimTimer: 0,
        maxMana: 0,
        mana: 0,
        skillAnimTimer: 0,
        moving: false,
      },
      {
        instanceId: "e2",
        enemyId: "onix",
        element: "grass",
        isBoss: false,
        maxHp: 5000,
        hp: 5000,
        atk: 1,
        attackRange: 60,
        attackInterval: 5,
        moveSpeed: 0,
        goldReward: 5,
        x: 465,
        y: 450,
        cooldown: 5,
        alive: true,
        burnTimer: 0,
        burnDps: 0,
        burnTickAccum: 0,
        slowTimer: 0,
        slowFactor: 0,
        stunTimer: 0,
        hitFlashTimer: 0,
        attackAnimTimer: 0,
        maxMana: 0,
        mana: 0,
        skillAnimTimer: 0,
        moving: false,
      },
    );
    stepBattle(bState, 0.05);
    expect(bState.enemies[0].burnTimer).toBeGreaterThan(0);
    expect(bState.enemies[1].burnTimer).toBeGreaterThan(0);
    expect(bState.enemies[0].burnDps).toBeCloseTo(bState.units[0].atk * 0.22 * 1.4, 2);
  });

  it("emits combat_proc events for focus_sash and wish_revive", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "保命事件测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const u1 = {
      ...createUnitInstance("squirtle", "u_w1", 400, 450, 1),
      factionId: "wish" as const,
      heldItemId: "focus_sash" as const,
    };
    const u2 = {
      ...createUnitInstance("bulbasaur", "u_w2", 180, 450, 1),
      factionId: "wish" as const,
    };
    const state = createBattleState([u1, u2], wave, 10, 10, 3, { unlockedFactions: ["wish"] });
    state.enemies.push({
      instanceId: "e_big",
      enemyId: "onix",
      element: "fire",
      isBoss: false,
      maxHp: 9999,
      hp: 9999,
      atk: 9999,
      attackRange: 100,
      attackInterval: 0.2,
      moveSpeed: 0,
      goldReward: 5,
      x: 440,
      y: 450,
      cooldown: 0,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });

    const events = [];
    for (let i = 0; i < 15; i += 1) {
      events.push(...stepBattle(state, 0.05));
    }
    expect(events.some((e) => e.type === "combat_proc" && e.kind === "focus_sash")).toBe(true);
    expect(events.some((e) => e.type === "combat_proc" && e.kind === "wish_revive")).toBe(true);
  });

  it("gives Bosses halved stun + post-stun CC immunity, 1s telegraph before ultimate, and tracks damage dealt", () => {
    const wave: WaveConfig = {
      waveNumber: 10,
      title: "Boss 测试",
      isBossWave: true,
      clearGoldBonus: 100,
      groups: [],
    };
    const u1 = {
      ...createUnitInstance("electabuzz", "e_u1", 320, 450, 8),
      factionId: "overdrive" as const,
      imprints: [{ skillId: "thunder_wave_chain", level: 5 }],
    };
    const u2 = {
      ...createUnitInstance("pichu", "e_u2", 260, 450, 8),
      factionId: "overdrive" as const,
    };
    const state = createBattleState([u1, u2], wave, 10, 10, 555);
    state.enemies.push({
      instanceId: "boss_1",
      enemyId: "boss_mewtwo",
      element: "psychic",
      isBoss: true,
      maxHp: 50000,
      hp: 50000,
      atk: 10,
      attackRange: 300,
      attackInterval: 1.0,
      moveSpeed: 0,
      goldReward: 100,
      x: 500,
      y: 450,
      cooldown: 0,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 100,
      mana: 100,
      skillAnimTimer: 0,
      moving: false,
    });

    const firstEvents = stepBattle(state, 0.05);
    expect(firstEvents.some((e) => e.type === "boss_telegraph")).toBe(true);
    expect(state.enemies[0].bossTelegraphTimer).toBeGreaterThan(0);

    // Advance past 1s telegraph -> Boss fires ultimate and resets mana
    let sawBossSkill = false;
    for (let i = 0; i < 30; i += 1) {
      const evs = stepBattle(state, 0.05);
      if (evs.some((e) => e.type === "attack_cast" && e.team === "enemy" && e.isSkill)) {
        sawBossSkill = true;
      }
    }
    expect(sawBossSkill).toBe(true);
    expect(state.unitDamageDealt.e_u1).toBeGreaterThan(0);

    // Boss stun resistance: first stun sets ccImmunityTimer and halves duration
    state.enemies[0].stunTimer = 0;
    state.enemies[0].ccImmunityTimer = 0;
    state.units[0].mana = state.units[0].maxMana;
    state.units[0].cooldown = 0;
    stepBattle(state, 0.05);
    expect(state.enemies[0].stunTimer).toBeLessThanOrEqual(0.35);
    expect((state.enemies[0].ccImmunityTimer ?? 0)).toBeGreaterThan(0);

    // Clearing a wave attaches MVP unitId and damage directly onto wave_cleared event
    const easyWave: WaveConfig = {
      waveNumber: 1,
      title: "MVP 事件测试",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [],
    };
    const mvpState = createBattleState([u1], easyWave, 10, 10, 99);
    mvpState.enemies.push({
      instanceId: "weak_1",
      enemyId: "rattata",
      element: "grass",
      isBoss: false,
      maxHp: 5,
      hp: 5,
      atk: 1,
      attackRange: 50,
      attackInterval: 2,
      moveSpeed: 0,
      goldReward: 5,
      x: 360,
      y: 450,
      cooldown: 0,
      alive: true,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      slowTimer: 0,
      slowFactor: 0,
      stunTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      maxMana: 0,
      mana: 0,
      skillAnimTimer: 0,
      moving: false,
    });
    let clearEv: Extract<ReturnType<typeof stepBattle>[number], { type: "wave_cleared" }> | undefined;
    for (let i = 0; i < 40 && !clearEv; i += 1) {
      const evs = stepBattle(mvpState, 0.05);
      clearEv = evs.find((e): e is typeof e & { type: "wave_cleared" } => e.type === "wave_cleared");
    }
    expect(clearEv).toBeDefined();
    expect(clearEv!.mvpUnitId).toBe("e_u1");
    expect(clearEv!.mvpDamage).toBeGreaterThan(0);
  });

  it("applies teamStartMana only to units with active skills and caps at maxMana", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "开战初始蓝量测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [],
    };
    const stage1 = createUnitInstance("charmander", "u_s1", 240, 450, 1); // no skill
    const stage2 = createUnitInstance("charmander", "u_s2", 300, 450, 8); // maxMana 100
    const state = createBattleState([stage1, stage2], wave, 10, 10, 99, { teamStartMana: 50 });

    const b1 = state.units.find((u) => u.instanceId === "u_s1")!;
    const b2 = state.units.find((u) => u.instanceId === "u_s2")!;
    expect(b1.maxMana).toBe(0);
    expect(b1.mana).toBe(0);
    expect(b2.maxMana).toBe(100);
    expect(b2.mana).toBe(50);

    const capped = createBattleState([stage2], wave, 10, 10, 99, { teamStartMana: 200 });
    expect(capped.units[0].mana).toBe(capped.units[0].maxMana);
  });

  it("applies Lv.50 Limit Break stats (-15 maxMana, floor 60) and enemy wave affixes", () => {
    const waveWithAffixes: WaveConfig = {
      waveNumber: 22,
      title: "词缀高压测试",
      isBossWave: false,
      clearGoldBonus: 50,
      affixes: ["iron_wall", "regen"],
      groups: [{ enemyId: "magcargo", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 1, atkScale: 1 }],
    };
    const lv41 = createUnitInstance("charmander", "u_41", 240, 450, 41);
    const lv42 = createUnitInstance("charmander", "u_42", 280, 450, 42);
    expect(lv41.limitBroken).toBeFalsy();
    expect(lv42.limitBroken).toBe(true);
    expect(lv42.maxHp).toBeGreaterThan(Math.round(lv41.maxHp * 1.2));

    const bState = createBattleState([lv42], waveWithAffixes, 10, 10, 123);
    stepBattle(bState, 0.05);
    expect(bState.units[0].maxMana).toBe(75);
    const mag = bState.enemies[0];
    expect(mag.shieldHp).toBeGreaterThan(0);
    expect(mag.affixes).toEqual(["iron_wall", "regen"]);

    // Regen ticks heal wounded enemy over time
    mag.shieldHp = 0;
    mag.hp = Math.floor(mag.maxHp * 0.5);
    const beforeHp = mag.hp;
    mag.x = 1200; // keep out of melee range
    bState.units[0].cooldown = 10;
    for (let i = 0; i < 10; i += 1) {
      stepBattle(bState, 0.1);
    }
    expect(mag.hp).toBeGreaterThan(beforeHp);
  });

  it("supports new enemy behaviors: Cloyster shell DR and Groudon/Kyogre boss phases", () => {
    const wave: WaveConfig = {
      waveNumber: 20,
      title: "海陆 Boss 机制测试",
      isBossWave: true,
      bossPhaseTier: 2,
      clearGoldBonus: 120,
      groups: [
        { enemyId: "cloyster", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 2, atkScale: 1 },
        { enemyId: "boss_kyogre", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 1, atkScale: 1 },
      ],
    };
    const u1 = createUnitInstance("pichu", "u_p", 260, 450, 30);
    const state = createBattleState([u1], wave, 10, 10, 777);
    stepBattle(state, 0.05);
    const cloyster = state.enemies.find((e) => e.enemyId === "cloyster")!;
    const kyogre = state.enemies.find((e) => e.enemyId === "boss_kyogre")!;
    expect(cloyster.shellArmorTimer).toBeGreaterThan(0);

    // Put attacker in range with Kyogre at 50% HP so the next hit triggers phase guard summon + heal
    const initialCount = state.enemies.length;
    kyogre.hp = Math.floor(kyogre.maxHp * 0.5);
    cloyster.x = 1200;
    const attacker = state.units[0];
    attacker.x = kyogre.x - 40;
    attacker.y = kyogre.y;
    attacker.cooldown = 0;
    for (let i = 0; i < 20 && !kyogre.bossPhaseTriggered; i += 1) {
      stepBattle(state, 0.05);
    }
    expect(state.enemies.length).toBeGreaterThan(initialCount);
    expect(kyogre.bossPhaseTriggered).toBe(true);
  });

  it("respects custom bossBreachDamage (Boss extra penalty) on tiered leak damage", () => {
    const bossWave: WaveConfig = {
      waveNumber: 10,
      title: "Boss 漏怪伤害测试",
      isBossWave: true,
      clearGoldBonus: 50,
      groups: [{ enemyId: "boss_mewtwo", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 1, atkScale: 1 }],
    };
    const u1 = createUnitInstance("bulbasaur", "u_b", 500, 450, 1);
    u1.alive = false;
    const state = createBattleState([u1], bossWave, 6, 6, 55, { bossBreachDamage: 1 });
    stepBattle(state, 0.05);
    const boss = state.enemies[0];
    boss.x = BATTLEFIELD_BOUNDS.minX + 1;
    stepBattle(state, 0.1);
    // 1 boss leaked => tier 1 + bossExtra 1 = 2 damage (6 -> 4)
    expect(state.baseHp).toBe(4);
  });

  it("validates 8 preset builds and verifies Curse teamwide amp, Berserk+Wish double blast, and Overdrive shock", () => {
    expect(PRESET_BUILDS.length).toBeGreaterThanOrEqual(8);
    for (const b of PRESET_BUILDS) {
      for (const f of b.keyFactions) expect(ALL_FACTION_IDS).toContain(f.factionId);
      for (const c of b.keyCoreIds) expect(CORES[c]).toBeDefined();
      for (const it of b.keyHeldItemIds) expect(HELD_ITEMS[it]).toBeDefined();
      for (const sp of b.keySpeciesIds) expect(POKEMON_SPECIES[sp]).toBeDefined();
    }

    // Overdrive deals bonus shock damage + slow even against unstoppable enemies
    const odWave: WaveConfig = {
      waveNumber: 21,
      title: "过载破霸体测试",
      isBossWave: false,
      clearGoldBonus: 20,
      affixes: ["unstoppable"],
      groups: [{ enemyId: "tyranitar", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 10, atkScale: 0.1 }],
    };
    const uOd1 = { ...createUnitInstance("pichu", "od1", 260, 450, 20), factionId: "overdrive" as const };
    const uOd2 = { ...createUnitInstance("voltorb", "od2", 240, 480, 20), factionId: "overdrive" as const };
    const odState = createBattleState([uOd1, uOd2], odWave, 10, 10, 321);
    stepBattle(odState, 0.05);
    odState.enemies[0].x = 400;
    odState.enemies[0].y = 450;
    odState.units[0].mana = odState.units[0].maxMana;
    odState.units[0].cooldown = 0;
    stepBattle(odState, 0.05);
    expect(odState.enemies[0].hp).toBeLessThan(odState.enemies[0].maxHp);
    expect(odState.enemies[0].slowTimer).toBeGreaterThan(0);

    // Berserk + Wish: dying berserk unit emits berserk_blast AND revives via wish
    const bkWave: WaveConfig = {
      waveNumber: 1,
      title: "舍身祈愿双爆测试",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [{ enemyId: "onix", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 50, atkScale: 80 }],
    };
    const uBk1 = { ...createUnitInstance("charmander", "bk1", 400, 450, 10), factionId: "berserk" as const };
    const uBk2 = { ...createUnitInstance("magikarp", "bk2", 380, 450, 10), factionId: "berserk" as const };
    const uW1 = { ...createUnitInstance("ralts", "w1", 180, 450, 10), factionId: "wish" as const };
    const uW2 = { ...createUnitInstance("mew", "w2", 180, 480, 10), factionId: "wish" as const };
    const bkState = createBattleState([uBk1, uBk2, uW1, uW2], bkWave, 10, 10, 111, {
      unlockedFactions: ALL_FACTION_IDS,
    });
    stepBattle(bkState, 0.05);
    bkState.enemies[0].x = 430;
    bkState.enemies[0].y = 450;
    bkState.enemies[0].cooldown = 0;
    const allEvs = [];
    for (let i = 0; i < 20; i += 1) allEvs.push(...stepBattle(bkState, 0.05));
    expect(allEvs.some((e) => e.type === "combat_proc" && e.kind === "berserk_blast")).toBe(true);
    expect(allEvs.some((e) => e.type === "combat_proc" && e.kind === "wish_revive")).toBe(true);

    // Curse: casting a skill curses target & nearby enemies for teamwide damage amp
    const cWave: WaveConfig = {
      waveNumber: 1,
      title: "诅咒易伤测试",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [{ enemyId: "onix", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 50, atkScale: 0.1 }],
    };
    const uC1 = { ...createUnitInstance("vulpix", "c1", 260, 450, 10), factionId: "curse" as const };
    const uC2 = { ...createUnitInstance("houndour", "c2", 240, 480, 10), factionId: "curse" as const };
    const cState = createBattleState([uC1, uC2], cWave, 10, 10, 222, {
      unlockedFactions: ALL_FACTION_IDS,
    });
    stepBattle(cState, 0.05);
    cState.enemies[0].x = 400;
    cState.enemies[0].y = 450;
    cState.units[0].mana = cState.units[0].maxMana;
    cState.units[0].cooldown = 0;
    stepBattle(cState, 0.05);
    expect(cState.enemies[0].cursedTimer).toBeGreaterThan(0);
  });

  it("validates 14 preset builds (7 core_engine + 7 faction_synergy) and applies teamSkillDmgPct", () => {
    expect(PRESET_BUILDS).toHaveLength(14);
    expect(PRESET_BUILDS.filter((b) => b.kind === "core_engine")).toHaveLength(7);
    expect(PRESET_BUILDS.filter((b) => b.kind === "faction_synergy")).toHaveLength(7);

    const wave: WaveConfig = {
      waveNumber: 1,
      title: "水晶超频技伤测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [{ enemyId: "onix", count: 1, delaySec: 0, intervalSec: 0.5, hpScale: 80, atkScale: 0.1 }],
    };
    const caster = createUnitInstance("charmander", "sk_u1", 260, 450, 10);
    const baseState = createBattleState([caster], wave, 10, 10, 888);
    const boostState = createBattleState([caster], wave, 10, 10, 888, { teamSkillDmgPct: 80 });
    stepBattle(baseState, 0.05);
    stepBattle(boostState, 0.05);
    baseState.enemies[0].x = 380;
    baseState.enemies[0].y = 450;
    boostState.enemies[0].x = 380;
    boostState.enemies[0].y = 450;
    baseState.units[0].mana = baseState.units[0].maxMana;
    baseState.units[0].cooldown = 0;
    boostState.units[0].mana = boostState.units[0].maxMana;
    boostState.units[0].cooldown = 0;
    for (let i = 0; i < 10; i += 1) {
      stepBattle(baseState, 0.05);
      stepBattle(boostState, 0.05);
    }
    const baseDmg = baseState.enemies[0].maxHp - baseState.enemies[0].hp;
    const boostDmg = boostState.enemies[0].maxHp - boostState.enemies[0].hp;
    expect(baseDmg).toBeGreaterThan(0);
    expect(boostDmg).toBeGreaterThan(Math.round(baseDmg * 1.4));
  });

  it("computes tiered wave leak damage (1-2 -> 1, 3-5 -> 2, 6+ -> 3, +Boss extra)", () => {
    expect(computeWaveLeakDamage(0, 0).damage).toBe(0);
    expect(computeWaveLeakDamage(1, 0).damage).toBe(1);
    expect(computeWaveLeakDamage(2, 0).damage).toBe(1);
    expect(computeWaveLeakDamage(3, 0).damage).toBe(2);
    expect(computeWaveLeakDamage(5, 0).damage).toBe(2);
    expect(computeWaveLeakDamage(6, 0).damage).toBe(3);
    expect(computeWaveLeakDamage(12, 0).damage).toBe(3);
    // Boss extra penalty
    expect(computeWaveLeakDamage(0, 1, 1).damage).toBe(2);
    expect(computeWaveLeakDamage(0, 1, 2).damage).toBe(3);
    expect(computeWaveLeakDamage(2, 1, 1).damage).toBe(3);
    expect(computeWaveLeakDamage(2, 1, 2).damage).toBe(4);
    expect(computeWaveLeakDamage(5, 1, 1).damage).toBe(4);
    expect(computeWaveLeakDamage(5, 1, 2).damage).toBe(5);
  });

  it("deducts tiered leak damage incrementally mid-battle without overcharging", () => {
    const wave: WaveConfig = {
      waveNumber: 2,
      title: "分档漏怪增量扣血测试",
      isBossWave: false,
      clearGoldBonus: 10,
      // Keep one unspawned enemy far in the future so the wave stays running across leaks
      groups: [{ enemyId: "onix", count: 1, delaySec: 99, intervalSec: 1, hpScale: 1, atkScale: 1 }],
    };
    const u = createUnitInstance("bulbasaur", "inc_u", 650, 300, 1);
    const state = createBattleState([u], wave, 6, 6, 101);
    const pushLeak = (id: string) => {
      state.enemies.push({
        instanceId: id,
        enemyId: "rattata",
        element: "grass",
        isBoss: false,
        maxHp: 100,
        hp: 100,
        atk: 1,
        attackRange: 50,
        attackInterval: 5,
        moveSpeed: 100,
        goldReward: 2,
        x: BATTLEFIELD_BOUNDS.minX + 1,
        y: 500,
        cooldown: 5,
        alive: true,
        burnTimer: 0,
        burnDps: 0,
        burnTickAccum: 0,
        slowTimer: 0,
        slowFactor: 0,
        stunTimer: 0,
        hitFlashTimer: 0,
        attackAnimTimer: 0,
        maxMana: 0,
        mana: 0,
        skillAnimTimer: 0,
        moving: false,
      });
    };

    pushLeak("l1");
    let evs = stepBattle(state, 0.05);
    expect(state.baseHp).toBe(5); // 1 leaked -> -1 total
    expect(evs.find((e) => e.type === "base_breached")?.damage).toBe(1);

    pushLeak("l2");
    evs = stepBattle(state, 0.05);
    expect(state.baseHp).toBe(5); // 2 leaked -> still -1 total (delta 0)
    expect(evs.find((e) => e.type === "base_breached")?.damage).toBe(0);

    pushLeak("l3");
    evs = stepBattle(state, 0.05);
    expect(state.baseHp).toBe(4); // 3 leaked -> -2 total (delta 1)
    expect(evs.find((e) => e.type === "base_breached")?.damage).toBe(1);

    pushLeak("l4");
    pushLeak("l5");
    stepBattle(state, 0.05);
    expect(state.baseHp).toBe(4); // 5 leaked -> still -2 total

    pushLeak("l6");
    evs = stepBattle(state, 0.05);
    expect(state.baseHp).toBe(3); // 6 leaked -> -3 total (delta 1)
    expect(evs.find((e) => e.type === "base_breached")?.damage).toBe(1);
  });

  it("instantly resolves remaining enemies as leaked on team wipe with summary event", () => {
    const wave: WaveConfig = {
      waveNumber: 4,
      title: "团灭快结测试",
      isBossWave: false,
      clearGoldBonus: 15,
      groups: [
        { enemyId: "rattata", count: 2, delaySec: 0, intervalSec: 0.2, hpScale: 1, atkScale: 1 },
        { enemyId: "onix", count: 3, delaySec: 10, intervalSec: 1, hpScale: 1, atkScale: 1 },
      ],
    };
    const u = createUnitInstance("bulbasaur", "wipe_u", 300, 450, 1);
    const state = createBattleState([u], wave, 6, 6, 202);
    stepBattle(state, 0.05); // spawn 1st rattata
    // Simulate team wipe while enemies are still alive + unspawned
    state.units[0].alive = false;
    state.units[0].hp = 0;

    const evs = stepBattle(state, 0.05);
    // Total enemies = 5 (tier 2 damage) -> 6 - 2 = 4 HP remaining
    expect(state.baseHp).toBe(4);
    expect(state.status).toBe("victory");
    const wipeEv = evs.find((e) => e.type === "base_breached" && e.isWipeSummary);
    expect(wipeEv).toBeDefined();
    if (wipeEv && wipeEv.type === "base_breached") {
      expect(wipeEv.totalWaveLeaked).toBe(5);
      expect(wipeEv.totalWaveDamage).toBe(2);
    }
    const clearEv = evs.find((e) => e.type === "wave_cleared");
    expect(clearEv).toBeDefined();
    if (clearEv && clearEv.type === "wave_cleared") {
      expect(clearEv.wiped).toBe(true);
      expect(clearEv.leakedCount).toBe(5);
      expect(clearEv.hpLostAmount).toBe(2);
    }
  });

  it("triggers P26 combo-crit (phantom_strike) and shield-thorns (shield_nova) core mechanics", () => {
    const wave: WaveConfig = {
      waveNumber: 1,
      title: "P26 连击与反震核心测试",
      isBossWave: false,
      clearGoldBonus: 10,
      groups: [{ enemyId: "snorlax", count: 1, delaySec: 0, intervalSec: 1, hpScale: 20, atkScale: 2 }],
    };

    // Combo-crit: phantom_barrage triggers extra strike on 4th normal attack
    const striker = createUnitInstance("bulbasaur", "cb_1", 400, 450, 5);
    const cbState = createBattleState([striker], wave, 6, 6, 707, {
      teamAtkSpeedPct: 20,
      teamCritRatePct: 100,
      teamCritDmgPct: 35,
      critManaGain: 6,
      doubleStrikeEveryN: 4,
    });
    stepBattle(cbState, 0.05);
    cbState.enemies[0].x = 440;
    cbState.enemies[0].y = 450;
    let sawPhantom = false;
    for (let i = 0; i < 40; i += 1) {
      const evs = stepBattle(cbState, 0.1);
      if (evs.some((e) => e.type === "combat_proc" && e.kind === "phantom_strike")) {
        sawPhantom = true;
      }
    }
    expect(sawPhantom).toBe(true);

    // Shield-thorns: opening shield + thorns reflect + nova burst on shield break
    const tank = createUnitInstance("squirtle", "th_1", 400, 450, 5);
    const thState = createBattleState([tank], wave, 6, 6, 808, {
      startShieldHpPct: 16,
      shieldedAtkPct: 12,
      thornsReflectPct: 35,
      thornsManaGain: 5,
      shieldNovaBurst: true,
    });
    expect(thState.units[0].shieldHp).toBeGreaterThan(0);
    stepBattle(thState, 0.05);
    thState.enemies[0].x = 440;
    thState.enemies[0].y = 450;
    // Set shield low so the next enemy strike breaks shield and fires shield_nova
    thState.units[0].shieldHp = 1;
    let sawNova = false;
    for (let i = 0; i < 30; i += 1) {
      const evs = stepBattle(thState, 0.1);
      if (evs.some((e) => e.type === "combat_proc" && e.kind === "shield_nova")) {
        sawNova = true;
        break;
      }
    }
    expect(sawNova).toBe(true);
    expect(thState.enemies[0].hp).toBeLessThan(thState.enemies[0].maxHp);
  });

  it("triggers ascension passive skills (every_n_attacks / on_skill_cast / periodic) and dual-type STAB", () => {
    const wave: WaveConfig = {
      waveNumber: 12,
      title: "进阶技测试",
      isBossWave: false,
      clearGoldBonus: 20,
      groups: [{ enemyId: "snorlax", count: 2, delaySec: 0, intervalSec: 0.1, hpScale: 4, atkScale: 0.5 }],
    };
    const ascFlying = ASCENSION_SKILLS.asc_flying_slash;
    expect(ascFlying.trigger).toBe("every_n_attacks");

    const charizard = {
      ...createUnitInstance("charmander", "asc_c", 360, 450, 42),
      secondaryType: "flying" as const,
      ascensionSkillId: ascFlying.id,
    };
    const bState = createBattleState([charizard], wave, 6, 6, 909);
    stepBattle(bState, 0.05);
    stepBattle(bState, 0.1);
    bState.enemies[0].x = 430;
    bState.enemies[0].y = 450;
    bState.enemies[1].x = 470;
    bState.enemies[1].y = 450;

    let sawAscProc = false;
    for (let i = 0; i < 60; i += 1) {
      const evs = stepBattle(bState, 0.1);
      if (evs.some((e) => e.type === "ascension_proc" && e.skillId === ascFlying.id && e.skillType === "flying")) {
        sawAscProc = true;
        break;
      }
    }
    expect(sawAscProc).toBe(true);

    // Periodic ascension skill fires automatically on cooldown
    const periodicUnit = {
      ...createUnitInstance("lapras", "asc_l", 360, 450, 46),
      secondaryType: "ice" as const,
      ascensionSkillId: "asc_ice_blizzard",
    };
    const pState = createBattleState([periodicUnit], wave, 6, 6, 910);
    stepBattle(pState, 0.05);
    pState.enemies[0].x = 440;
    pState.enemies[0].y = 450;
    let sawPeriodic = false;
    for (let i = 0; i < 70; i += 1) {
      const evs = stepBattle(pState, 0.1);
      if (evs.some((e) => e.type === "ascension_proc" && e.skillId === "asc_ice_blizzard")) {
        sawPeriodic = true;
        break;
      }
    }
    expect(sawPeriodic).toBe(true);
  });
});
