import { describe, expect, it } from "vitest";
import { STAGE_MAP_LIST } from "../data/stages";
import { createBgmPlayer, resolveBgmTrack } from "./bgm";
import { BGM_TRACK_IDS, BGM_TRACKS, midiToFreq } from "./bgmTracks";
import { createSfxPlayer } from "./sfx";

describe("BGM tracks & resolver", () => {
  it("provides all 8 valid 64-step chiptune tracks covering lobby, every map, and boss", () => {
    expect(BGM_TRACK_IDS).toHaveLength(8);
    expect(BGM_TRACKS.lobby).toBeDefined();
    expect(BGM_TRACKS.boss).toBeDefined();
    for (const map of STAGE_MAP_LIST) {
      expect(BGM_TRACKS[map.id]).toBeDefined();
    }

    for (const id of BGM_TRACK_IDS) {
      const track = BGM_TRACKS[id];
      expect(track.id).toBe(id);
      expect(track.bpm).toBeGreaterThanOrEqual(80);
      expect(track.bpm).toBeLessThanOrEqual(220);
      expect(track.lead).toHaveLength(64);
      expect(track.harmony).toHaveLength(64);
      expect(track.bass).toHaveLength(64);
      expect(track.drums).toHaveLength(64);

      const activeLead = track.lead.filter((n) => typeof n === "number" && n > 0).length;
      expect(activeLead).toBeGreaterThan(8);
    }
  });

  it("converts MIDI notes to accurate Hz frequencies", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
  });

  it("resolves track and mood across lobby, prep, battle, boss, pause, and end states", () => {
    expect(
      resolveBgmTrack({
        screen: "menu",
        mapId: "cinnabar_volcano",
        phase: "prep",
        isBossWave: false,
        paused: false,
      }),
    ).toEqual({ track: "lobby", mood: "lobby" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "seafoam_island",
        phase: "prep",
        isBossWave: false,
        paused: false,
      }),
    ).toEqual({ track: "seafoam_island", mood: "prep" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "power_plant",
        phase: "battle",
        isBossWave: false,
        paused: false,
      }),
    ).toEqual({ track: "power_plant", mood: "battle" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "rocket_hq",
        phase: "battle",
        isBossWave: true,
        paused: false,
      }),
    ).toEqual({ track: "boss", mood: "battle" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "rocket_hq",
        phase: "battle",
        isBossWave: true,
        paused: true,
      }),
    ).toEqual({ track: "boss", mood: "prep" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "sky_pillar",
        phase: "victory",
        isBossWave: true,
        paused: false,
      }),
    ).toEqual({ track: "sky_pillar", mood: "prep" });

    expect(
      resolveBgmTrack({
        screen: "game",
        mapId: "viridian_gym",
        phase: "defeat",
        isBossWave: false,
        paused: false,
      }),
    ).toEqual({ track: "viridian_gym", mood: "prep" });
  });

  it("degrades safely in Node without Web Audio", () => {
    const sfx = createSfxPlayer();
    expect(sfx.getContext()).toBeNull();

    const bgm = createBgmPlayer(sfx, { volume: 0.8, muted: false });
    bgm.setTrack("boss");
    bgm.setMood("battle");
    bgm.setMuted(true);
    bgm.setVolume(1.5);
    bgm.ensureStarted();
    expect(bgm.getTrack()).toBe("boss");
    expect(bgm.getMood()).toBe("battle");
    expect(bgm.isMuted()).toBe(true);
    expect(bgm.getVolume()).toBe(1);
    bgm.dispose();
    sfx.dispose();
  });
});
