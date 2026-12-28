/**
 * SpinLegion Web Audio 合成音效模块（C05a）。
 *
 * 设计约束：
 * - **零外部音频资源依赖**：全部音效由 Web Audio API 现场合成（振荡器 + 噪声缓冲 + 滤波器 + 增益包络），
 *   不加载任何 mp3 / ogg / wav，天然适配 Vite `base: "./"` 与 iPad 离线 PWA；
 * - **全链路安全降级**：浏览器不支持 Web Audio、尚未用户手势解锁、静音、已销毁时，
 *   所有方法都是空操作，绝不抛出异常（不影响核心玩法）；
 * - **惰性创建 + 手势解锁**：`AudioContext` 在首次 `unlock()` / `play()` 时才创建，
 *   必须在 pointerdown / tap 等用户手势中调用 `unlock()` 以解除浏览器自动播放限制；
 * - 仅使用标准 Web Audio API，不反向依赖 core / engine / render / data。
 */

export const SFX_IDS = [
  // 界面
  "ui_tap",
  "ui_confirm",
  "ui_cancel",
  "error",
  // 老虎机
  "spin_start",
  "reel_tick",
  "reel_stop",
  "match",
  "summon",
  "coin",
  // 战斗
  "attack",
  "hit",
  "crit",
  "ko",
  // 吞噬 / 刻印 / 进化
  "absorb",
  "imprint",
  "evolve",
  "held_item",
  "egg_hatch",
  // 战斗大招 / 无尽
  "skill_cast",
  "endless_enter",
  // 波次 / 胜负
  "wave_start",
  "wave_clear",
  "victory",
  "defeat"
] as const;

export type SfxId = (typeof SFX_IDS)[number];

export interface SfxPlayOptions {
  /** 额外音量倍率（默认 1，夹取到 0..2） */
  volume?: number;
  /** 音高倍率（默认 1，夹取到 0.25..4；可用于同一音效的轻微随机化） */
  pitch?: number;
  /** 延迟播放（毫秒，默认 0） */
  delayMs?: number;
}

export interface SfxOptions {
  /** 主音量 0..1，默认 0.7 */
  volume?: number;
  /** 初始静音状态，默认 false */
  muted?: boolean;
}

export interface SfxPlayer {
  /** 在用户手势回调中调用：创建 / 恢复 AudioContext；不可用时安全 resolve */
  unlock(): Promise<void>;
  /** 合成并播放指定音效；未解锁 / 静音 / 不支持时安全跳过 */
  play(id: SfxId, options?: SfxPlayOptions): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  /** 主音量 0..1（越界自动夹取） */
  setVolume(volume: number): void;
  getVolume(): number;
  /** 当前环境是否具备 Web Audio 能力 */
  isSupported(): boolean;
  /** 获取底层共享 AudioContext（可供 BGM 复用；不支持或已销毁返回 null） */
  getContext(): AudioContext | null;
  /** 关闭 AudioContext 并释放缓存；之后所有调用均为空操作 */
  dispose(): void;
}

interface ToneSpec {
  /** 振荡器波形 */
  wave: OscillatorType;
  /** 起始频率（Hz） */
  freq: number;
  /** 扫频终点频率（Hz）；省略表示定频 */
  toFreq?: number;
  /** 相对音效起点的延迟（秒） */
  at: number;
  /** 持续时长（秒） */
  dur: number;
  /** 峰值增益（0..1，再乘以主音量） */
  gain: number;
  /** 起音时长（秒）；省略为快速打击起音 */
  attack?: number;
  /** 扫频曲线；默认指数（听感更自然） */
  slew?: "exp" | "linear";
}

interface NoiseSpec {
  /** 相对音效起点的延迟（秒） */
  at: number;
  /** 持续时长（秒） */
  dur: number;
  /** 峰值增益（0..1） */
  gain: number;
  /** 滤波类型，默认 "bandpass" */
  filter?: "lowpass" | "highpass" | "bandpass";
  /** 滤波起始中心频率（Hz） */
  filterFreq?: number;
  /** 滤波扫频终点频率（Hz）；省略表示定频 */
  filterToFreq?: number;
  /** 滤波器 Q 值，默认 0.8 */
  q?: number;
}

interface SfxRecipe {
  tones: readonly ToneSpec[];
  noises?: readonly NoiseSpec[];
}

type AudioContextConstructor = new () => AudioContext;

const DEFAULT_VOLUME = 0.7;
const NOISE_BUFFER_SECONDS = 0.6;

/**
 * 音效配方表：全部为合成器参数（频率 / 时长 / 增益），无任何外部素材。
 * 风格取向：明快、短促、偏卡通街机的电子提示音，贴合宝可梦赛璐璐动画气质。
 */
const RECIPES: Record<SfxId, SfxRecipe> = {
  // —— 界面 ——
  ui_tap: {
    tones: [{ wave: "sine", freq: 880, toFreq: 660, at: 0, dur: 0.06, gain: 0.22 }]
  },
  ui_confirm: {
    tones: [
      { wave: "triangle", freq: 660, at: 0, dur: 0.07, gain: 0.2 },
      { wave: "triangle", freq: 990, at: 0.07, dur: 0.11, gain: 0.2 }
    ]
  },
  ui_cancel: {
    tones: [
      { wave: "triangle", freq: 440, toFreq: 330, at: 0, dur: 0.12, gain: 0.2 },
      { wave: "sine", freq: 220, toFreq: 165, at: 0, dur: 0.14, gain: 0.1 }
    ]
  },
  error: {
    tones: [
      { wave: "square", freq: 196, at: 0, dur: 0.09, gain: 0.12 },
      { wave: "square", freq: 155, at: 0.11, dur: 0.13, gain: 0.12 }
    ]
  },
  // —— 老虎机 ——
  spin_start: {
    tones: [
      { wave: "sawtooth", freq: 160, toFreq: 640, at: 0, dur: 0.28, gain: 0.14 },
      { wave: "triangle", freq: 320, toFreq: 1280, at: 0, dur: 0.28, gain: 0.1 }
    ],
    noises: [
      {
        at: 0,
        dur: 0.28,
        gain: 0.07,
        filter: "bandpass",
        filterFreq: 400,
        filterToFreq: 3200,
        q: 1.4
      }
    ]
  },
  reel_tick: {
    tones: [{ wave: "sine", freq: 1400, toFreq: 1100, at: 0, dur: 0.03, gain: 0.12 }],
    noises: [{ at: 0, dur: 0.02, gain: 0.06, filter: "highpass", filterFreq: 2500 }]
  },
  reel_stop: {
    tones: [{ wave: "sine", freq: 200, toFreq: 70, at: 0, dur: 0.14, gain: 0.34 }],
    noises: [{ at: 0, dur: 0.05, gain: 0.2, filter: "lowpass", filterFreq: 500 }]
  },
  match: {
    tones: [
      { wave: "triangle", freq: 523.25, at: 0, dur: 0.09, gain: 0.2 },
      { wave: "triangle", freq: 659.25, at: 0.08, dur: 0.09, gain: 0.2 },
      { wave: "triangle", freq: 783.99, at: 0.16, dur: 0.14, gain: 0.22 },
      { wave: "sine", freq: 1046.5, at: 0.24, dur: 0.18, gain: 0.1 }
    ]
  },
  summon: {
    tones: [
      { wave: "sine", freq: 660, toFreq: 1320, at: 0, dur: 0.18, gain: 0.16 },
      { wave: "triangle", freq: 990, toFreq: 1980, at: 0.06, dur: 0.2, gain: 0.1 },
      { wave: "sine", freq: 1760, at: 0.18, dur: 0.16, gain: 0.08 }
    ],
    noises: [{ at: 0.1, dur: 0.22, gain: 0.05, filter: "highpass", filterFreq: 4000 }]
  },
  coin: {
    tones: [
      { wave: "square", freq: 987.77, at: 0, dur: 0.07, gain: 0.12 },
      { wave: "square", freq: 1318.51, at: 0.07, dur: 0.22, gain: 0.12 }
    ]
  },
  // —— 战斗 ——
  attack: {
    tones: [{ wave: "sawtooth", freq: 320, toFreq: 90, at: 0, dur: 0.08, gain: 0.12 }],
    noises: [
      {
        at: 0,
        dur: 0.07,
        gain: 0.16,
        filter: "bandpass",
        filterFreq: 1400,
        filterToFreq: 600,
        q: 1.2
      }
    ]
  },
  hit: {
    tones: [{ wave: "sine", freq: 170, toFreq: 55, at: 0, dur: 0.1, gain: 0.32 }],
    noises: [{ at: 0, dur: 0.07, gain: 0.18, filter: "lowpass", filterFreq: 900 }]
  },
  crit: {
    tones: [
      { wave: "sine", freq: 210, toFreq: 60, at: 0, dur: 0.12, gain: 0.34 },
      { wave: "triangle", freq: 1568, at: 0, dur: 0.12, gain: 0.12 },
      { wave: "square", freq: 2093, at: 0.03, dur: 0.1, gain: 0.06 }
    ],
    noises: [{ at: 0, dur: 0.08, gain: 0.2, filter: "highpass", filterFreq: 1200 }]
  },
  ko: {
    tones: [
      { wave: "sawtooth", freq: 440, toFreq: 110, at: 0, dur: 0.32, gain: 0.18 },
      { wave: "triangle", freq: 220, toFreq: 55, at: 0, dur: 0.32, gain: 0.16 }
    ],
    noises: [{ at: 0, dur: 0.22, gain: 0.12, filter: "lowpass", filterFreq: 700 }]
  },
  // —— 吞噬 / 刻印 / 进化 ——
  absorb: {
    tones: [
      { wave: "sine", freq: 180, toFreq: 540, at: 0, dur: 0.2, gain: 0.2 },
      { wave: "triangle", freq: 270, toFreq: 810, at: 0.05, dur: 0.22, gain: 0.14 },
      { wave: "sine", freq: 720, toFreq: 1440, at: 0.16, dur: 0.18, gain: 0.1 }
    ],
    noises: [
      {
        at: 0,
        dur: 0.28,
        gain: 0.08,
        filter: "bandpass",
        filterFreq: 300,
        filterToFreq: 1600,
        q: 1.6
      }
    ]
  },
  imprint: {
    tones: [
      { wave: "triangle", freq: 784, at: 0, dur: 0.1, gain: 0.18 },
      { wave: "triangle", freq: 1046.5, at: 0.08, dur: 0.1, gain: 0.18 },
      { wave: "sine", freq: 1568, at: 0.16, dur: 0.2, gain: 0.12 }
    ]
  },
  evolve: {
    tones: [
      { wave: "triangle", freq: 523.25, at: 0, dur: 0.16, gain: 0.2 },
      { wave: "triangle", freq: 659.25, at: 0.12, dur: 0.16, gain: 0.2 },
      { wave: "triangle", freq: 783.99, at: 0.24, dur: 0.16, gain: 0.2 },
      { wave: "triangle", freq: 1046.5, at: 0.36, dur: 0.22, gain: 0.24 },
      { wave: "sine", freq: 2093, at: 0.5, dur: 0.32, gain: 0.1 }
    ],
    noises: [{ at: 0.42, dur: 0.36, gain: 0.06, filter: "highpass", filterFreq: 3000 }]
  },
  held_item: {
    tones: [
      { wave: "sine", freq: 987.77, at: 0, dur: 0.09, gain: 0.18 },
      { wave: "sine", freq: 1318.51, at: 0.09, dur: 0.2, gain: 0.16 },
      { wave: "triangle", freq: 1975.53, at: 0.09, dur: 0.18, gain: 0.07 }
    ]
  },
  // —— 波次 / 胜负 ——
  wave_start: {
    tones: [
      { wave: "sawtooth", freq: 196, at: 0, dur: 0.38, gain: 0.12, attack: 0.04 },
      { wave: "sawtooth", freq: 246.94, at: 0, dur: 0.38, gain: 0.1, attack: 0.04 },
      { wave: "sawtooth", freq: 293.66, at: 0, dur: 0.38, gain: 0.1, attack: 0.04 },
      { wave: "sine", freq: 98, at: 0, dur: 0.42, gain: 0.16, attack: 0.04 }
    ],
    noises: [{ at: 0, dur: 0.3, gain: 0.06, filter: "bandpass", filterFreq: 600, q: 0.9 }]
  },
  wave_clear: {
    tones: [
      { wave: "triangle", freq: 523.25, at: 0, dur: 0.12, gain: 0.18 },
      { wave: "triangle", freq: 659.25, at: 0.07, dur: 0.12, gain: 0.18 },
      { wave: "triangle", freq: 783.99, at: 0.14, dur: 0.12, gain: 0.18 },
      { wave: "triangle", freq: 1046.5, at: 0.21, dur: 0.2, gain: 0.2 }
    ]
  },
  victory: {
    tones: [
      { wave: "triangle", freq: 523.25, at: 0, dur: 0.16, gain: 0.2 },
      { wave: "triangle", freq: 659.25, at: 0.14, dur: 0.16, gain: 0.2 },
      { wave: "triangle", freq: 783.99, at: 0.28, dur: 0.18, gain: 0.22 },
      { wave: "triangle", freq: 1046.5, at: 0.42, dur: 0.22, gain: 0.24 },
      { wave: "triangle", freq: 1318.51, at: 0.58, dur: 0.36, gain: 0.24 },
      { wave: "sine", freq: 523.25, at: 0.58, dur: 0.5, gain: 0.1 },
      { wave: "sine", freq: 783.99, at: 0.58, dur: 0.5, gain: 0.1 },
      { wave: "sine", freq: 1046.5, at: 0.58, dur: 0.5, gain: 0.1 }
    ],
    noises: [{ at: 0.58, dur: 0.4, gain: 0.05, filter: "highpass", filterFreq: 3500 }]
  },
  defeat: {
    tones: [
      { wave: "triangle", freq: 392, at: 0, dur: 0.26, gain: 0.2 },
      { wave: "triangle", freq: 329.63, at: 0.22, dur: 0.26, gain: 0.2 },
      { wave: "triangle", freq: 261.63, at: 0.44, dur: 0.3, gain: 0.2 },
      { wave: "triangle", freq: 196, at: 0.68, dur: 0.52, gain: 0.22 },
      { wave: "sine", freq: 98, at: 0.68, dur: 0.6, gain: 0.14 }
    ]
  },
  // —— 大招 / 破壳 / 无尽 ——
  skill_cast: {
    tones: [
      { wave: "triangle", freq: 440, toFreq: 987.77, at: 0, dur: 0.16, gain: 0.18 },
      { wave: "sine", freq: 880, toFreq: 1760, at: 0.05, dur: 0.18, gain: 0.12 }
    ],
    noises: [
      { at: 0, dur: 0.14, gain: 0.08, filter: "bandpass", filterFreq: 900, filterToFreq: 2800, q: 1.5 }
    ]
  },
  egg_hatch: {
    tones: [
      { wave: "square", freq: 620, toFreq: 380, at: 0, dur: 0.045, gain: 0.1 },
      { wave: "square", freq: 760, toFreq: 420, at: 0.11, dur: 0.05, gain: 0.1 },
      { wave: "triangle", freq: 523.25, at: 0.22, dur: 0.14, gain: 0.2 },
      { wave: "triangle", freq: 659.25, at: 0.3, dur: 0.14, gain: 0.2 },
      { wave: "triangle", freq: 783.99, at: 0.38, dur: 0.2, gain: 0.22 },
      { wave: "sine", freq: 1046.5, at: 0.44, dur: 0.26, gain: 0.14 }
    ]
  },
  endless_enter: {
    tones: [
      { wave: "sawtooth", freq: 146.83, toFreq: 293.66, at: 0, dur: 0.28, gain: 0.14, attack: 0.04 },
      { wave: "triangle", freq: 293.66, at: 0.24, dur: 0.22, gain: 0.2 },
      { wave: "triangle", freq: 440, at: 0.36, dur: 0.26, gain: 0.22 },
      { wave: "sine", freq: 587.33, at: 0.48, dur: 0.42, gain: 0.16 }
    ],
    noises: [{ at: 0.24, dur: 0.24, gain: 0.07, filter: "highpass", filterFreq: 2200 }]
  }
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function getAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const host = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return host.AudioContext ?? host.webkitAudioContext ?? null;
}

function scheduleTone(
  context: AudioContext,
  destination: AudioNode,
  spec: ToneSpec,
  baseTime: number,
  pitch: number,
  gainScale: number
): void {
  const duration = Math.max(0.01, spec.dur);
  const start = baseTime + Math.max(0, spec.at);
  const end = start + duration;

  const osc = context.createOscillator();
  osc.type = spec.wave;

  const startFreq = Math.max(20, spec.freq * pitch);
  osc.frequency.setValueAtTime(startFreq, start);
  if (spec.toFreq !== undefined) {
    const endFreq = Math.max(20, spec.toFreq * pitch);
    if (spec.slew === "linear") {
      osc.frequency.linearRampToValueAtTime(endFreq, end);
    } else {
      osc.frequency.exponentialRampToValueAtTime(endFreq, end);
    }
  }

  const rawAttack = spec.attack ?? Math.min(0.006, duration * 0.25);
  const attack = Math.min(Math.max(0.001, rawAttack), duration * 0.6);
  const peak = Math.max(0.0002, spec.gain * gainScale);

  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(peak, start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(envelope);
  envelope.connect(destination);
  osc.start(start);
  osc.stop(end + 0.02);
  osc.onended = (): void => {
    osc.disconnect();
    envelope.disconnect();
  };
}

function scheduleNoise(
  context: AudioContext,
  destination: AudioNode,
  spec: NoiseSpec,
  buffer: AudioBuffer,
  baseTime: number,
  pitch: number,
  gainScale: number
): void {
  const duration = Math.max(0.01, spec.dur);
  const start = baseTime + Math.max(0, spec.at);
  const end = start + duration;

  const source = context.createBufferSource();
  source.buffer = buffer;

  const filter = context.createBiquadFilter();
  filter.type = spec.filter ?? "bandpass";
  const startFreq = Math.max(30, (spec.filterFreq ?? 1200) * pitch);
  filter.frequency.setValueAtTime(startFreq, start);
  if (spec.filterToFreq !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(30, spec.filterToFreq * pitch),
      end
    );
  }
  filter.Q.value = spec.q ?? 0.8;

  const attack = Math.min(Math.max(0.001, duration * 0.2), duration * 0.5);
  const peak = Math.max(0.0002, spec.gain * gainScale);

  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(peak, start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);

  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  source.start(start);
  source.stop(end + 0.02);
  source.onended = (): void => {
    source.disconnect();
    filter.disconnect();
    envelope.disconnect();
  };
}

/**
 * 创建独立的音效播放器实例。
 * 不立即创建 AudioContext（遵守浏览器自动播放策略），在首次 `unlock()` 或 `play()` 时惰性创建。
 */
export function createSfxPlayer(options: SfxOptions = {}): SfxPlayer {
  let alive = true;
  let muted = options.muted ?? false;
  let volume = clamp(options.volume ?? DEFAULT_VOLUME, 0, 1);

  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let silentUnlocked = false;

  const applyMasterGain = (): void => {
    if (!context || !masterGain) {
      return;
    }
    // 使用短时间常数平滑过渡，避免开关静音 / 调音量时产生爆音
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, context.currentTime, 0.012);
  };

  const ensureNoiseBuffer = (ctx: AudioContext): AudioBuffer => {
    if (noiseBuffer) {
      return noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_BUFFER_SECONDS));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  };

  const ensureContext = (): AudioContext | null => {
    if (context) {
      return context;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }

    let created: AudioContext;
    try {
      created = new Ctor();
    } catch {
      return null;
    }

    const master = created.createGain();
    master.gain.value = muted ? 0 : volume;

    // 动态压缩作为总线保护，避免多音叠加削波
    const compressor = created.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    master.connect(compressor);
    compressor.connect(created.destination);

    context = created;
    masterGain = master;
    // iOS 切后台/来电后可能进入 "interrupted"，状态恢复监听保障无异常
    created.addEventListener("statechange", () => {
      if (!alive || muted) return;
      if (created.state === "running") {
        applyMasterGain();
      }
    });
    return context;
  };

  const unlock = async (): Promise<void> => {
    if (!alive) {
      return;
    }
    const ctx = ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state !== "running") {
      try {
        await ctx.resume();
      } catch {
        // 浏览器拒绝恢复时保持静默，等待下一次用户手势重试
      }
    }
    // iOS Safari 首次触摸播放 1 采样静音缓冲以唤醒硬件音频通道
    if (!silentUnlocked && ctx.state === "running") {
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        silentUnlocked = true;
      } catch {
        // 忽略静音唤醒异常
      }
    }
  };

  const play = (id: SfxId, playOptions: SfxPlayOptions = {}): void => {
    if (!alive || muted || volume <= 0) {
      return;
    }
    const recipe = RECIPES[id];
    if (!recipe) {
      return;
    }

    const ctx = ensureContext();
    if (!ctx) {
      return;
    }
    const destination = masterGain;
    if (!destination) {
      return;
    }

    // 尚未解锁 / 被系统挂起：尝试恢复但不把本次音效排队积压，避免解锁瞬间“音爆”
    if (ctx.state !== "running") {
      void ctx.resume().catch(() => {
        // 忽略：等待下一次用户手势
      });
      return;
    }

    const pitch = clamp(playOptions.pitch ?? 1, 0.25, 4);
    const gainScale = clamp(playOptions.volume ?? 1, 0, 2);
    const delaySeconds = Math.max(0, playOptions.delayMs ?? 0) / 1000;
    const baseTime = ctx.currentTime + 0.005 + delaySeconds;

    for (const tone of recipe.tones) {
      scheduleTone(ctx, destination, tone, baseTime, pitch, gainScale);
    }

    if (recipe.noises && recipe.noises.length > 0) {
      const buffer = ensureNoiseBuffer(ctx);
      for (const noise of recipe.noises) {
        scheduleNoise(ctx, destination, noise, buffer, baseTime, pitch, gainScale);
      }
    }
  };

  const setMuted = (next: boolean): void => {
    muted = next;
    applyMasterGain();
  };

  const setVolume = (next: number): void => {
    volume = clamp(Number.isFinite(next) ? next : DEFAULT_VOLUME, 0, 1);
    applyMasterGain();
  };

  const dispose = (): void => {
    if (!alive) {
      return;
    }
    alive = false;
    if (context) {
      try {
        void context.close().catch(() => {
          // 忽略关闭失败
        });
      } catch {
        // 忽略：上下文可能已处于关闭状态
      }
    }
    context = null;
    masterGain = null;
    noiseBuffer = null;
  };

  return {
    unlock,
    play,
    setMuted,
    isMuted: (): boolean => muted,
    setVolume,
    getVolume: (): number => volume,
    isSupported: (): boolean => getAudioContextCtor() !== null,
    getContext: (): AudioContext | null => (alive ? ensureContext() : null),
    dispose
  };
}
