import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_LIST } from "../data/achievements";
import { META_NODE_LIST } from "../data/metaTree";
import { POKEMON_LIST } from "../data/pokemon";
import { DIFFICULTY_LIST, STAGE_MAP_LIST } from "../data/stages";
import {
  computeMetaModifiers,
  createDefaultMetaSave,
  type MetaSaveData,
} from "../engine/metaProgression";
import {
  exportMetaSaveCode,
  exportMetaSaveJson,
  importMetaSaveCode,
  SAVE_CODE_PREFIX,
} from "./saveStore";

function buildRichSave(): MetaSaveData {
  const nodeRanks: Record<string, number> = {};
  // Point 18+ nodes including starter_unlock and all element unlock nodes.
  for (const node of META_NODE_LIST) {
    if (
      node.id === "starter_unlock" ||
      node.branch === "elements" ||
      Object.keys(nodeRanks).length < 18
    ) {
      nodeRanks[node.id] = node.maxRank;
    }
  }

  const pokedex: MetaSaveData["pokedex"] = {};
  const allForms: string[] = [];
  for (const sp of POKEMON_LIST) {
    for (const form of sp.forms) {
      if (!allForms.includes(form.assetKey)) {
        allForms.push(form.assetKey);
      }
    }
  }
  for (let i = 0; i < 32 && i < allForms.length; i += 1) {
    const entry: MetaSaveData["pokedex"][string] = {
      seenCount: i + 1,
      maxAbsorbLv: 1 + (i % 12),
    };
    if (i === 0) {
      entry.firstUnlockedAtWave = 0;
    } else if (i % 3 !== 0) {
      entry.firstUnlockedAtWave = i;
    }
    pokedex[allForms[i]] = entry;
  }
  pokedex.poke_custom_test = {
    seenCount: 4,
    maxAbsorbLv: 9,
    firstUnlockedAtWave: 17,
  };

  const clearedStages: Record<string, boolean> = {};
  for (let m = 0; m < Math.min(3, STAGE_MAP_LIST.length); m += 1) {
    for (let d = 0; d < DIFFICULTY_LIST.length; d += 1) {
      if ((m + d) % 2 === 0 || m === 0) {
        clearedStages[`${STAGE_MAP_LIST[m].id}:${DIFFICULTY_LIST[d].id}`] = true;
      }
    }
  }

  const claimedAchievements: Record<string, boolean> = {};
  for (let a = 0; a < Math.min(5, ACHIEVEMENT_LIST.length); a += 1) {
    claimedAchievements[ACHIEVEMENT_LIST[a].id] = true;
  }

  const draft: MetaSaveData = {
    version: 1,
    stardust: 12345,
    totalRuns: 42,
    bestWave: 50,
    victories: 9,
    nodeRanks,
    pokedex,
    selectedStarterId: "squirtle",
    selectedMapId: STAGE_MAP_LIST[1].id,
    selectedDifficulty: "hard",
    clearedStages,
    claimedAchievements,
    bestEndlessExtra: 18,
    bestEndlessWave: 68,
  };
  const unlocked = computeMetaModifiers(draft).unlockedElements;
  draft.selectedSlotElements = unlocked.slice(0, 3);
  return draft;
}

describe("saveStore PS1 compressed short code", () => {
  it("round-trips the default save with PS1: prefix", () => {
    const fresh = createDefaultMetaSave();
    const code = exportMetaSaveCode(fresh);
    expect(code.startsWith(SAVE_CODE_PREFIX)).toBe(true);
    const decoded = importMetaSaveCode(code);
    expect(decoded).toEqual(fresh);
  });

  it("round-trips a rich save with high compression ratio (< 25% of JSON)", () => {
    const rich = buildRichSave();
    const json = exportMetaSaveJson(rich);
    const code = exportMetaSaveCode(rich);
    const ratio = code.length / json.length;
    // Log sizes so test output clearly reports achieved compression ratio.
    console.info(
      `PS1 compression: JSON=${json.length} chars -> PS1=${code.length} chars (${(ratio * 100).toFixed(1)}%, saved ${((1 - ratio) * 100).toFixed(1)}%)`,
    );
    expect(code.startsWith(SAVE_CODE_PREFIX)).toBe(true);
    expect(code.length).toBeLessThan(json.length * 0.25);

    const decoded = importMetaSaveCode(code);
    expect(decoded).toEqual(rich);
  });

  it("tolerates whitespace, newlines, and lowercase ps1: prefix", () => {
    const rich = buildRichSave();
    const code = exportMetaSaveCode(rich);
    const lower = "ps1:" + code.slice(4);
    const wrapped = lower.match(/.{1,12}/g)!.join("\n  \t");
    expect(importMetaSaveCode(wrapped)).toEqual(rich);
  });

  it("rejects corrupted, truncated, or trailing-garbage PS1: codes", () => {
    const rich = buildRichSave();
    const code = exportMetaSaveCode(rich);

    // Flip a character near the middle of the body.
    const idx = Math.floor(code.length / 2);
    const flippedChar = code[idx] === "A" ? "B" : "A";
    const tampered = code.slice(0, idx) + flippedChar + code.slice(idx + 1);
    expect(importMetaSaveCode(tampered)).toBeNull();

    // Truncate.
    expect(importMetaSaveCode(code.slice(0, code.length - 5))).toBeNull();

    // Append garbage.
    expect(importMetaSaveCode(code + "ABCD")).toBeNull();

    // Empty / invalid prefix body.
    expect(importMetaSaveCode("")).toBeNull();
    expect(importMetaSaveCode("PS1:")).toBeNull();
    expect(importMetaSaveCode("PS1:!!!")).toBeNull();
  });

  it("remains backward-compatible with legacy JSON backups", () => {
    const rich = buildRichSave();
    const json = exportMetaSaveJson(rich);
    expect(importMetaSaveCode(json)).toEqual(rich);
  });
});
