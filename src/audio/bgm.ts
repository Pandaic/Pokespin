/**
 * Pokespin Web Audio 实时芯片音乐（Chiptune BGM）播放器。
 *
 * 特性：
 * - 与 `sfx.ts` 共享同一个已解锁的 `AudioContext`（iOS Safari / iPad 零额外通道限制）；
 * - 40ms lookahead 调度器（0.15s 前瞻），后台切回自动防爆音追帧；
 * - 备战 / 大厅 / 战斗三档动态低通滤波 + 音量呼吸；
 * - 切换曲目自动平滑淡入淡出（0.22s），偏好持久化到 localStorage。
 */

import type { GamePhase } from "../core/types";
import type { StageMapId } from "../data/stages";
import { BGM_TRACKS, midiToFreq, type BgmDrumHit, type BgmTrackId } from "./bgmTracks";
import type { SfxPlayer } from "./sfx";

export type BgmMood = "lobby" | "prep" | "battle";

export interface BgmResolveInput {
  screen: "menu" | "game";
  mapId: StageMapId;
  phase: GamePhase;
  isBossWave: boolean;
  paused: boolean;
}

export interface BgmResolveResult {
  track: BgmTrackId;
  mood: BgmMood;
}

export interface AudioPrefs {
  bgmMuted: boolean;
  sfxMuted: boolean;
}

export const AUDIO_PREFS_STORAGE_KEY = "pokespin_audio_prefs_v1";

export interface BgmPlayer {
  setTrack(trackId: BgmTrackId): void;
  getTrack(): BgmTrackId;
  setMood(mood: BgmMood): void;
  getMood(): BgmMood;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setVolume(volume: number): void;
  getVolume(): number;
  ensureStarted(): void;
  dispose(): void;
}

const DEFAULT_BGM_VOLUME = 0.75;
const MASTER_SCALE = 0.24;
const LOOKAHEAD_SEC = 0.15;
const SCHEDULER_INTERVAL_MS = 40;
const STALL_RESET_THRESHOLD_SEC = 0.35;
const NOISE_BUFFER_SECONDS = 0.5;

const MOOD_PARAMS: Readonly<Record<BgmMood, { gain: number; cutoffHz: number }>> = {
  lobby: { gain: 0.82, cutoffHz: 7500 },
  prep: { gain: 0.52, cutoffHz: 1850 },
  battle: { gain: 1.0, cutoffHz: 14000 },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** 读取本地音频偏好（全容错）。 */
export function loadAudioPrefs(): AudioPrefs {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage || typeof storage.getItem !== "function") {
      return { bgmMuted: false, sfxMuted: false };
    }
    const raw = storage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) {
      return { bgmMuted: false, sfxMuted: false };
    }
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      bgmMuted: parsed?.bgmMuted === true,
      sfxMuted: parsed?.sfxMuted === true,
    };
  } catch {
    return { bgmMuted: false, sfxMuted: false };
  }
}

/** 保存本地音频偏好（全容错）。 */
export function saveAudioPrefs(prefs: AudioPrefs): void {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage || typeof storage.setItem !== "function") {
      return;
    }
    storage.setItem(
      AUDIO_PREFS_STORAGE_KEY,
      JSON.stringify({
        bgmMuted: prefs.bgmMuted === true,
        sfxMuted: prefs.sfxMuted === true,
      }),
    );
  } catch {
    // 忽略隐私模式 / 配额异常
  }
}

/** 根据当前界面 / 地图 / 波次 / 阶段解析应播放的 BGM 与氛围档位（纯函数）。 */
export function resolveBgmTrack(input: BgmResolveInput): BgmResolveResult {
  if (input.screen === "menu") {
    return { track: "lobby", mood: "lobby" };
  }
  if (input.phase === "victory" || input.phase === "defeat") {
    return { track: input.mapId, mood: "prep" };
  }
  if (input.paused) {
    return {
      track: input.isBossWave && input.phase === "battle" ? "boss" : input.mapId,
      mood: "prep",
    };
  }
  if (input.phase === "battle" && input.isBossWave) {
    return { track: "boss", mood: "battle" };
  }
  if (input.phase === "battle") {
    return { track: input.mapId, mood: "battle" };
  }
  return { track: input.mapId, mood: "prep" };
}

function getSustainSteps(steps: readonly (number | null)[], index: number): number {
  let count = 1;
  let next = (index + 1) % steps.length;
  while (count < steps.length && steps[next] === -1) {
    count += 1;
    next = (next + 1) % steps.length;
  }
  return count;
}

function scheduleSynthNote(
  ctx: AudioContext,
  destination: AudioNode,
  wave: OscillatorType,
  midi: number,
  startTime: number,
  durationSec: number,
  peakGain: number,
): void {
  const osc = ctx.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(midiToFreq(midi), startTime);

  const env = ctx.createGain();
  const attack = Math.min(0.008, durationSec * 0.2);
  const peak = Math.max(0.0002, peakGain);
  const sustain = Math.max(0.0002, peak * 0.62);
  const releaseAt = Math.max(startTime + attack, startTime + durationSec - 0.015);
  const end = startTime + Math.max(0.025, durationSec);

  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.exponentialRampToValueAtTime(peak, startTime + attack);
  env.gain.exponentialRampToValueAtTime(sustain, releaseAt);
  env.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(env);
  env.connect(destination);
  osc.start(startTime);
  osc.stop(end + 0.02);
  osc.onended = (): void => {
    osc.disconnect();
    env.disconnect();
  };
}

function scheduleDrumHit(
  ctx: AudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  hit: BgmDrumHit,
  startTime: number,
  gainScale: number,
): void {
  if (!hit || gainScale <= 0) {
    return;
  }
  if (hit === "K") {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.085);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainScale * 1.15), startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);

    osc.connect(env);
    env.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + 0.13);
    osc.onended = (): void => {
      osc.disconnect();
      env.disconnect();
    };
    return;
  }
  if (hit === "S") {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1850, startTime);
    filter.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainScale * 0.72), startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);
    noise.connect(filter);
    filter.connect(env);
    env.connect(destination);
    noise.start(startTime);
    noise.stop(startTime + 0.11);
    noise.onended = (): void => {
      noise.disconnect();
      filter.disconnect();
      env.disconnect();
    };

    const thump = ctx.createOscillator();
    thump.type = "triangle";
    thump.frequency.setValueAtTime(210, startTime);
    thump.frequency.exponentialRampToValueAtTime(110, startTime + 0.055);
    const tEnv = ctx.createGain();
    tEnv.gain.setValueAtTime(0.0001, startTime);
    tEnv.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainScale * 0.45), startTime + 0.003);
    tEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.065);
    thump.connect(tEnv);
    tEnv.connect(destination);
    thump.start(startTime);
    thump.stop(startTime + 0.08);
    thump.onended = (): void => {
      thump.disconnect();
      tEnv.disconnect();
    };
    return;
  }

  // H / O 踩镲
  const isOpen = hit === "O";
  const dur = isOpen ? 0.11 : 0.032;
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.setValueAtTime(isOpen ? 5600 : 7200, startTime);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, gainScale * (isOpen ? 0.36 : 0.24)),
    startTime + 0.002,
  );
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
  noise.connect(filter);
  filter.connect(env);
  env.connect(destination);
  noise.start(startTime);
  noise.stop(startTime + dur + 0.02);
  noise.onended = (): void => {
    noise.disconnect();
    filter.disconnect();
    env.disconnect();
  };
}

/** 创建共享 sfx AudioContext 的 4 声道芯片音乐播放器。 */
export function createBgmPlayer(
  sfx: SfxPlayer,
  options: { volume?: number; muted?: boolean } = {},
): BgmPlayer {
  let alive = true;
  let muted = options.muted === true;
  let volume = clamp(options.volume ?? DEFAULT_BGM_VOLUME, 0, 1);
  let activeTrack: BgmTrackId = "lobby";
  let pendingTrack: BgmTrackId | null = null;
  let mood: BgmMood = "lobby";
  let stepIndex = 0;
  let nextStepTime = 0;
  let switchReadyAt = 0;
  let timerId: ReturnType<typeof setInterval> | null = null;

  let boundContext: AudioContext | null = null;
  let trackGain: GainNode | null = null;
  let moodFilter: BiquadFilterNode | null = null;
  let moodGain: GainNode | null = null;
  let masterGain: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  const applyMasterGain = (): void => {
    if (!boundContext || !masterGain) {
      return;
    }
    masterGain.gain.setTargetAtTime(muted ? 0 : volume * MASTER_SCALE, boundContext.currentTime, 0.03);
  };

  const applyMood = (): void => {
    if (!boundContext || !moodFilter || !moodGain) {
      return;
    }
    const params = MOOD_PARAMS[mood];
    const now = boundContext.currentTime;
    moodFilter.frequency.setTargetAtTime(params.cutoffHz, now, 0.14);
    moodGain.gain.setTargetAtTime(params.gain, now, 0.14);
  };

  const ensureNodes = (): AudioContext | null => {
    if (!alive) {
      return null;
    }
    const ctx = sfx.getContext();
    if (!ctx) {
      return null;
    }
    if (boundContext === ctx && trackGain) {
      return ctx;
    }

    // 绑定（或重新绑定）信号链：trackGain -> moodFilter -> moodGain -> masterGain -> compressor -> destination
    const tGain = ctx.createGain();
    tGain.gain.value = 1;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.7;
    filter.frequency.value = MOOD_PARAMS[mood].cutoffHz;

    const mGain = ctx.createGain();
    mGain.gain.value = MOOD_PARAMS[mood].gain;

    const master = ctx.createGain();
    master.gain.value = muted ? 0 : volume * MASTER_SCALE;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 16;
    comp.ratio.value = 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;

    tGain.connect(filter);
    filter.connect(mGain);
    mGain.connect(master);
    master.connect(comp);
    comp.connect(ctx.destination);

    const len = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SECONDS));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i += 1) {
      ch[i] = Math.random() * 2 - 1;
    }

    boundContext = ctx;
    trackGain = tGain;
    moodFilter = filter;
    moodGain = mGain;
    masterGain = master;
    compressor = comp;
    noiseBuffer = buf;
    nextStepTime = ctx.currentTime + 0.04;
    return ctx;
  };

  const tick = (): void => {
    if (!alive) {
      return;
    }
    const ctx = ensureNodes();
    if (!ctx || !trackGain || !noiseBuffer || ctx.state !== "running") {
      return;
    }

    const now = ctx.currentTime;
    // 处理平滑切曲淡入淡出
    if (pendingTrack !== null && now >= switchReadyAt) {
      activeTrack = pendingTrack;
      pendingTrack = null;
      stepIndex = 0;
      nextStepTime = now + 0.025;
      trackGain.gain.setTargetAtTime(1, now, 0.09);
    }

    // 切后台 / 锁屏回来防爆音追帧
    if (nextStepTime < now - STALL_RESET_THRESHOLD_SEC) {
      nextStepTime = now + 0.04;
    }

    if (pendingTrack !== null) {
      return;
    }

    const track = BGM_TRACKS[activeTrack];
    const stepDur = 60 / track.bpm / 4;

    while (nextStepTime < now + LOOKAHEAD_SEC) {
      const leadMidi = track.lead[stepIndex];
      if (leadMidi !== null && leadMidi > 0) {
        const span = getSustainSteps(track.lead, stepIndex);
        scheduleSynthNote(
          ctx,
          trackGain,
          track.leadWave,
          leadMidi,
          nextStepTime,
          Math.max(0.04, span * stepDur * 0.92),
          track.leadGain,
        );
      }

      const harmMidi = track.harmony[stepIndex];
      if (harmMidi !== null && harmMidi > 0) {
        const span = getSustainSteps(track.harmony, stepIndex);
        scheduleSynthNote(
          ctx,
          trackGain,
          track.harmonyWave,
          harmMidi,
          nextStepTime,
          Math.max(0.035, span * stepDur * 0.85),
          track.harmonyGain,
        );
      }

      const bassMidi = track.bass[stepIndex];
      if (bassMidi !== null && bassMidi > 0) {
        const span = getSustainSteps(track.bass, stepIndex);
        scheduleSynthNote(
          ctx,
          trackGain,
          track.bassWave,
          bassMidi,
          nextStepTime,
          Math.max(0.04, span * stepDur * 0.9),
          track.bassGain,
        );
      }

      const drum = track.drums[stepIndex];
      if (drum) {
        scheduleDrumHit(ctx, trackGain, noiseBuffer, drum, nextStepTime, track.drumGain);
      }

      nextStepTime += stepDur;
      stepIndex = (stepIndex + 1) % track.lead.length;
    }
  };

  const ensureStarted = (): void => {
    if (!alive) {
      return;
    }
    const ctx = ensureNodes();
    if (!ctx) {
      return;
    }
    applyMood();
    applyMasterGain();
    if (timerId === null && typeof setInterval === "function") {
      timerId = setInterval(tick, SCHEDULER_INTERVAL_MS);
    }
    if (ctx.state === "running") {
      tick();
    }
  };

  const setTrack = (trackId: BgmTrackId): void => {
    if (trackId === activeTrack && pendingTrack === null) {
      return;
    }
    if (trackId === pendingTrack) {
      return;
    }
    if (!boundContext || !trackGain || boundContext.state !== "running") {
      activeTrack = trackId;
      pendingTrack = null;
      stepIndex = 0;
      return;
    }
    pendingTrack = trackId;
    const now = boundContext.currentTime;
    trackGain.gain.setTargetAtTime(0.0001, now, 0.06);
    switchReadyAt = now + 0.22;
  };

  const setMood = (nextMood: BgmMood): void => {
    if (nextMood === mood) {
      return;
    }
    mood = nextMood;
    applyMood();
  };

  const setMuted = (nextMuted: boolean): void => {
    muted = nextMuted === true;
    applyMasterGain();
  };

  const setVolume = (nextVolume: number): void => {
    volume = clamp(Number.isFinite(nextVolume) ? nextVolume : DEFAULT_BGM_VOLUME, 0, 1);
    applyMasterGain();
  };

  const dispose = (): void => {
    if (!alive) {
      return;
    }
    alive = false;
    if (timerId !== null && typeof clearInterval === "function") {
      clearInterval(timerId);
      timerId = null;
    }
    for (const node of [trackGain, moodFilter, moodGain, masterGain, compressor]) {
      try {
        node?.disconnect();
      } catch {
        // 忽略断开异常
      }
    }
    boundContext = null;
    trackGain = null;
    moodFilter = null;
    moodGain = null;
    masterGain = null;
    compressor = null;
    noiseBuffer = null;
  };

  return {
    setTrack,
    getTrack: (): BgmTrackId => pendingTrack ?? activeTrack,
    setMood,
    getMood: (): BgmMood => mood,
    setMuted,
    isMuted: (): boolean => muted,
    setVolume,
    getVolume: (): number => volume,
    ensureStarted,
    dispose,
  };
}
