/**
 * 《套色 / SEPARATIONS》程序化环境声引擎
 * 纯 Web Audio API，无外部音频文件、零依赖。
 *
 * 用法：
 *   import { createAudioEngine } from './audio.js';
 *   const audio = createAudioEngine();
 *   button.onclick = () => audio.start().catch(console.warn); // 必须在用户手势后调用
 *   audio.setPlate('plate2');                  // 平滑切换声景（也接受 'plate-2'）
 *   audio.setFocus(2);                         // 只突出第 3 块印版的声音层
 *   audio.setFocus(null);                      // 恢复全混音
 *   audio.trigger('stamp');                    // 一次性点缀音效
 *
 * 声层顺序与 PLATE_INFO[slug].layers 一致（默认 5 层），对应 main.js 中
 * normalizeInks() 按 KIND_ORDER 由浅到深排序后的 inkIndex：
 *   0 奶油 / 1 鼠尾草 / 2 雾蓝 / 3 朱砂 / 4 墨
 */

export const PLATE_IDS = Object.freeze(['plate1', 'plate2', 'plate3', 'plate4', 'plate5', 'plate6']);
export const SFX_NAMES = Object.freeze(['stamp', 'snap', 'whoosh']);

/** 各画作的声层元数据（inkIndex 对应 layers 数组下标） */
export const PLATE_INFO = Object.freeze({
  plate1: Object.freeze({
    slug: 'plate1',
    title: '海边市集',
    layers: Object.freeze([
      Object.freeze({
        id: 'chimes',
        name: '轻风与风铃',
        color: '奶油',
        level: 0.24,
        pan: 0.28,
        description: '带通粉噪的轻风，加稀疏的柔和正弦风铃泛音。',
      }),
      Object.freeze({
        id: 'leaves',
        name: '树叶沙沙',
        color: '鼠尾草',
        level: 0.26,
        pan: -0.32,
        description: '带通白噪的阵发沙沙声，配极轻的持续叶隙底噪。',
      }),
      Object.freeze({
        id: 'tide',
        name: '缓慢海浪',
        color: '雾蓝',
        level: 0.34,
        pan: -0.18,
        description: '低通粉噪的海浪起伏，叠一层随慢 LFO 开合的白色浪花。',
      }),
      Object.freeze({
        id: 'ferry',
        name: '渡轮汽笛与摊位',
        color: '朱砂',
        level: 0.26,
        pan: 0.16,
        description: '船体低鸣与码头空气打底，远处渡轮低音柔包络汽笛，间或几声摊位轻响。',
      }),
      Object.freeze({
        id: 'crowd',
        name: '远景人声底噪',
        color: '墨',
        level: 0.26,
        pan: 0.0,
        description: '低频粉噪与棕噪铺出的远处人群底噪感，不含可辨语句。',
      }),
    ]),
  }),

  plate2: Object.freeze({
    slug: 'plate2',
    title: '山间邮局',
    layers: Object.freeze([
      Object.freeze({
        id: 'birds',
        name: '鸟鸣',
        color: '奶油',
        level: 0.26,
        pan: 0.3,
        description: '晨间空气底噪上，短促正弦 chirp 合成的 2–4 声一组轻柔鸟鸣。',
      }),
      Object.freeze({
        id: 'train',
        name: '远轨节奏',
        color: '鼠尾草',
        level: 0.26,
        pan: -0.22,
        description: '远处轨道低鸣打底，低频噪声与短正弦组成的成对铁轨咔嗒声，像远处经过的火车。',
      }),
      Object.freeze({
        id: 'valley-wind',
        name: '风过山谷',
        color: '雾蓝',
        level: 0.36,
        pan: -0.1,
        description: '带通粉噪随极慢 LFO 起伏，低处垫一层山谷空气。',
      }),
      Object.freeze({
        id: 'postmark',
        name: '邮戳与柜台铃',
        color: '朱砂',
        level: 0.26,
        pan: 0.2,
        description: '纸面与柜台底噪上，柔和的邮戳闷响与稀疏的双泛音柜台铃。',
      }),
      Object.freeze({
        id: 'cabin',
        name: '木屋与山谷底噪',
        color: '墨',
        level: 0.24,
        pan: 0.0,
        description: '低通粉噪、棕噪和一丝高空气流组成的木屋室内底噪。',
      }),
    ]),
  }),

  plate3: Object.freeze({
    slug: 'plate3',
    title: '夜航电车',
    layers: Object.freeze([
      Object.freeze({
        id: 'tram-bell',
        name: '电车双音铃',
        color: '奶油',
        level: 0.26,
        pan: 0.26,
        description: '车厢低频嗡鸣与 98 Hz 线圈底音上，G5 + C6 双音铃两连击，柔和起音与长衰减。',
      }),
      Object.freeze({
        id: 'crickets',
        name: '夜虫',
        color: '鼠尾草',
        level: 0.24,
        pan: -0.3,
        description: '约 2.6–3.2 kHz 的极轻正弦脉冲串，3–5 下一组。',
      }),
      Object.freeze({
        id: 'rails',
        name: '轨道隆隆',
        color: '雾蓝',
        level: 0.34,
        pan: -0.05,
        description: '棕噪低通与低频带通叠出的持续轨道隆隆，带极轻的轮缘气流。',
      }),
      Object.freeze({
        id: 'clock',
        name: '远处钟声',
        color: '朱砂',
        level: 0.28,
        pan: 0.12,
        description: '夜风与低频空气打底，低沉泛音列加低通的长衰减钟声，每次两响。',
      }),
      Object.freeze({
        id: 'river',
        name: '河水与夜风',
        color: '墨',
        level: 0.26,
        pan: -0.16,
        description: '带通粉噪的河水、细碎水光与低通棕噪夜风。',
      }),
    ]),
  }),

  plate4: Object.freeze({
    slug: 'plate4',
    title: '湖畔书屋',
    layers: Object.freeze([
      Object.freeze({
        id: 'pages',
        name: '纸页与木椅',
        color: '奶油',
        level: 0.24,
        pan: 0.26,
        description: '室内低噪上，短促的高频纸页摩擦声，间或一声木椅轻响，间隔不规则。',
      }),
      Object.freeze({
        id: 'reeds',
        name: '荷叶与芦苇',
        color: '鼠尾草',
        level: 0.26,
        pan: -0.3,
        description: '带通白噪的阵发沙沙，像风掀起荷叶与芦苇，底层留一层叶隙底噪。',
      }),
      Object.freeze({
        id: 'lake',
        name: '湖面水声',
        color: '雾蓝',
        level: 0.32,
        pan: -0.1,
        description: '低通粉噪的缓慢起伏，叠一层极轻的水光碎响，随很慢的 LFO 呼吸。',
      }),
      Object.freeze({
        id: 'heron',
        name: '白鹭与水响',
        color: '朱砂',
        level: 0.24,
        pan: 0.18,
        description: '偶尔一声短促的鸟鸣，间或水花轻溅，中间留很长的安静。',
      }),
      Object.freeze({
        id: 'dock',
        name: '旧栈桥',
        color: '墨',
        level: 0.26,
        pan: 0.0,
        description: '低频木头底噪打底，脚步踩过旧桥板的闷响，偶一声木头吱呀。',
      }),
    ]),
  }),

  plate5: Object.freeze({
    slug: 'plate5',
    title: '雪后山村',
    layers: Object.freeze([
      Object.freeze({
        id: 'hearth',
        name: '炉火与木柴',
        color: '奶油',
        level: 0.26,
        pan: 0.24,
        description: '低通棕噪的炉火呼呼，偶一声木柴塌落与极轻的噼啪。',
      }),
      Object.freeze({
        id: 'pines',
        name: '松枝落雪',
        color: '鼠尾草',
        level: 0.22,
        pan: -0.28,
        description: '细碎的高频颗粒落下声，像雪从松枝上抖落，散而无律。',
      }),
      Object.freeze({
        id: 'snowwind',
        name: '雪原的风',
        color: '雾蓝',
        level: 0.34,
        pan: -0.12,
        description: '宽频低通的旷野风声，起伏很大，尾端带一点空气的呜声。',
      }),
      Object.freeze({
        id: 'bell',
        name: '钟楼钟声',
        color: '朱砂',
        level: 0.28,
        pan: 0.14,
        description: '低沉泛音列加长衰减的钟声，两响一组，敲完留很长的余韵。',
      }),
      Object.freeze({
        id: 'sleigh',
        name: '雪橇与脚步',
        color: '墨',
        level: 0.26,
        pan: 0.0,
        description: '雪被踩实的闷响与木橇板的吱呀，节奏疏，落点少。',
      }),
    ]),
  }),

  plate6: Object.freeze({
    slug: 'plate6',
    title: '黄昏麦田',
    layers: Object.freeze([
      Object.freeze({
        id: 'wheat',
        name: '麦浪沙沙',
        color: '奶油',
        level: 0.28,
        pan: 0.22,
        description: '高频带通白噪连成一片，像风推着麦穗从一垄走到下一垄。',
      }),
      Object.freeze({
        id: 'windmill',
        name: '风车吱呀',
        color: '鼠尾草',
        level: 0.24,
        pan: -0.26,
        description: '缓慢的木头吱声，间或叶片扫过空气的一声轻呼。',
      }),
      Object.freeze({
        id: 'wind',
        name: '旷野长风',
        color: '雾蓝',
        level: 0.32,
        pan: -0.1,
        description: '低频宽风从远处推来，起伏很大，中间留白。',
      }),
      Object.freeze({
        id: 'roosting-birds',
        name: '归鸟',
        color: '朱砂',
        level: 0.24,
        pan: 0.16,
        description: '三两声短促的鸟鸣与拍翅，随暮色渐远，密度很低。',
      }),
      Object.freeze({
        id: 'barn',
        name: '谷仓木门',
        color: '墨',
        level: 0.26,
        pan: 0.0,
        description: '低频暮色底噪上，谷仓木门偶尔的一声吱呀与闷响。',
      }),
    ]),
  }),
});

const DEFAULT_LAYER_COUNT = 5;
const MASTER_VOLUME = 0.78;
const SFX_BUS_GAIN = 0.9;
const START_FADE = 0.45;
const STOP_FADE = 0.5;
const SCENE_FADE_IN = 1.1;
const SCENE_FADE_OUT = 0.55;
const FOCUS_BOOST = 1.25;
const FOCUS_DUCK = 0.12;
const LOOKAHEAD = 0.4;
const SCHEDULER_MS = 100;
const EPS = 0.0001;

const NOISE_SECONDS = 3.2;
const NOISE_SEEDS = { white: 101, pink: 202, brown: 303 };

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function normalizeSlug(slug) {
  if (slug === null || slug === undefined) return null;
  const s = String(slug).trim().toLowerCase();
  if (s === '1' || s === 'plate1' || s === 'plate-1' || s === 'plate_1') return 'plate1';
  if (s === '2' || s === 'plate2' || s === 'plate-2' || s === 'plate_2') return 'plate2';
  if (s === '3' || s === 'plate3' || s === 'plate-3' || s === 'plate_3') return 'plate3';
  if (s === '4' || s === 'plate4' || s === 'plate-4' || s === 'plate_4') return 'plate4';
  if (s === '5' || s === 'plate5' || s === 'plate-5' || s === 'plate_5') return 'plate5';
  if (s === '6' || s === 'plate6' || s === 'plate-6' || s === 'plate_6') return 'plate6';
  return null;
}

function normalizeLayerCount(count) {
  if (count === null || count === undefined) return DEFAULT_LAYER_COUNT;
  const n = Math.round(Number(count));
  if (!Number.isFinite(n)) return DEFAULT_LAYER_COUNT;
  return clamp(n, 1, DEFAULT_LAYER_COUNT);
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 生成带循环首尾交叉淡化的噪声通道（白 / 粉 / 棕） */
function makeNoiseChannel(length, color, rng, sampleRate) {
  const fade = Math.min(Math.floor(length / 4), Math.floor(sampleRate * 0.25));
  const total = length + fade;
  const raw = new Float32Array(total);

  if (color === 'white') {
    for (let i = 0; i < total; i++) raw[i] = rng() * 2 - 1;
  } else if (color === 'pink') {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < total; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    let last = 0;
    for (let i = 0; i < total; i++) {
      const w = rng() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      raw[i] = last * 3.5;
    }
  }

  let peak = 0;
  for (let i = 0; i < total; i++) {
    const a = Math.abs(raw[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0 ? 0.9 / peak : 1;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = raw[i] * scale;
  for (let i = 0; i < fade; i++) {
    const alpha = i / fade;
    out[i] = (raw[i] * alpha + raw[length + i] * (1 - alpha)) * scale;
  }
  return out;
}

export function createAudioEngine() {
  let ctx = null;
  let master = null;
  let masterTone = null;
  let masterLimiter = null;
  let sfxBus = null;
  let currentScene = null;
  let schedulerId = null;
  let startPromise = null;

  let desiredPlate = 'plate1';
  let layerCount = DEFAULT_LAYER_COUNT;
  let focus = null;
  let muted = false;
  /** stopped | starting | running | stopping */
  let phase = 'stopped';
  let lifecycleToken = 0;
  let sceneToken = 0;
  let transitionToken = 0;

  const noiseCache = new Map();
  const oneShotSources = new Set();

  // ───────────────────────── 基础工具 ─────────────────────────

  function ensureContext() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    if (ctx && ctx.state !== 'closed') return true;
    try {
      try {
        ctx = new AC({ latencyHint: 'interactive' });
      } catch (_) {
        ctx = new AC();
      }
    } catch (_) {
      ctx = null;
      return false;
    }
    noiseCache.clear();
    return true;
  }

  function getNoise(color) {
    const key = color === 'pink' || color === 'brown' ? color : 'white';
    let buf = noiseCache.get(key);
    if (buf) return buf;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * NOISE_SECONDS);
    buf = ctx.createBuffer(2, length, sr);
    const rng = mulberry32(NOISE_SEEDS[key]);
    for (let ch = 0; ch < 2; ch++) {
      const data = makeNoiseChannel(length, key, rng, sr);
      if (typeof buf.copyToChannel === 'function') buf.copyToChannel(data, ch);
      else buf.getChannelData(ch).set(data);
    }
    noiseCache.set(key, buf);
    return buf;
  }

  /** 平滑改写 AudioParam，避免任何阶跃爆音 */
  function smoothParam(param, value, duration, now) {
    const t = now === undefined ? ctx.currentTime : now;
    const end = t + Math.max(0.01, duration);
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(t);
      } else {
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
      }
    } catch (_) {
      try {
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
      } catch (_) {
        /* 忽略 */
      }
    }
    try {
      param.linearRampToValueAtTime(value, end);
    } catch (_) {
      /* 忽略 */
    }
  }

  function ephemeral(tracker, sources, nodes, cleanupSource) {
    const set = tracker.sources;
    for (const s of sources) set.add(s);
    cleanupSource.addEventListener(
      'ended',
      () => {
        for (const s of sources) {
          set.delete(s);
          try {
            s.disconnect();
          } catch (_) {
            /* 忽略 */
          }
        }
        for (const n of nodes) {
          try {
            n.disconnect();
          } catch (_) {
            /* 忽略 */
          }
        }
      },
      { once: true }
    );
  }

  // ───────────────────────── 一次性音色构件 ─────────────────────────

  function playTone(tracker, dest, opts) {
    const {
      freq,
      gain = 0.06,
      attack = 0.015,
      decay = 1.4,
      when,
      type = 'sine',
      lowpass = 0,
      detune = 0,
    } = opts;
    const t = Math.max(when, ctx.currentTime + 0.001);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(EPS, t + attack + decay);

    const nodes = [g];
    let tail = osc;
    if (lowpass > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      lp.Q.value = 0.4;
      osc.connect(lp);
      tail = lp;
      nodes.push(lp);
    }
    tail.connect(g);
    g.connect(dest);

    const stopAt = t + attack + decay + 0.04;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], nodes, osc);
  }

  function playNoiseBurst(tracker, dest, opts) {
    const {
      color = 'white',
      filterType = 'bandpass',
      freq = 1400,
      q = 1,
      gain = 0.1,
      attack = 0.03,
      decay = 0.3,
      when,
      endFreq = 0,
      lowpass = 0,
    } = opts;
    const t = Math.max(when, ctx.currentTime + 0.001);
    const buf = getNoise(color);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, freq), t);
    if (endFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + attack + decay);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(EPS, t + attack + decay);

    const nodes = [filter, g];
    let tail = filter;
    src.connect(filter);
    if (lowpass > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      lp.Q.value = 0.4;
      tail.connect(lp);
      tail = lp;
      nodes.push(lp);
    }
    tail.connect(g);
    g.connect(dest);

    const stopAt = t + attack + decay + 0.04;
    src.start(t, Math.random() * buf.duration);
    src.stop(stopAt);
    ephemeral(tracker, [src], nodes, src);
  }

  function playThump(tracker, dest, opts) {
    const {
      when,
      freq = 100,
      endFreq = 55,
      gain = 0.1,
      attack = 0.008,
      decay = 0.2,
      type = 'sine',
    } = opts;
    const t = Math.max(when, ctx.currentTime + 0.001);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + decay);

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(EPS, t + attack + decay);

    osc.connect(g);
    g.connect(dest);
    const stopAt = t + attack + decay + 0.04;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], [g], osc);
  }

  function playChirp(tracker, dest, when, f0, fPeak, f1, dur, gain) {
    const t = Math.max(when, ctx.currentTime + 0.001);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, fPeak), t + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);

    const g = ctx.createGain();
    const attack = Math.min(0.018, dur * 0.25);
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(EPS, t + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    lp.Q.value = 0.5;
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);

    const stopAt = t + dur + 0.03;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], [lp, g], osc);
  }

  function playFerryHorn(tracker, dest, when) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const attack = 0.55;
    const hold = 1.6 + Math.random() * 0.7;
    const release = 1.45;
    const peak = 0.075;

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(EPS, t + attack + hold + release);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 620;
    lp.Q.value = 0.5;
    lp.connect(g);
    g.connect(dest);

    const stopAt = t + attack + hold + release + 0.05;
    const specs = [
      [146.83, 'triangle', 1.0],
      [220.0, 'sine', 0.5],
      [293.66, 'sine', 0.28],
      [148.05, 'sine', 0.35],
    ];
    const sources = [];
    const nodes = [lp, g];
    for (const [freq, type, weight] of specs) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      const mix = ctx.createGain();
      mix.gain.value = weight;
      osc.connect(mix);
      mix.connect(lp);
      osc.start(t);
      osc.stop(stopAt);
      sources.push(osc);
      nodes.push(mix);
    }
    ephemeral(tracker, sources, nodes, sources[0]);
  }

  function playTrainClack(tracker, dest, when, strength) {
    playNoiseBurst(tracker, dest, {
      color: 'brown',
      filterType: 'bandpass',
      freq: 185,
      q: 1.1,
      gain: 0.12 * strength,
      attack: 0.012,
      decay: 0.19,
      when,
      lowpass: 620,
    });
    playThump(tracker, dest, {
      when,
      freq: 78,
      endFreq: 48,
      gain: 0.07 * strength,
      attack: 0.01,
      decay: 0.17,
    });
  }

  function playStamp(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    playThump(tracker, dest, {
      when: t,
      freq: 118,
      endFreq: 62,
      gain: 0.26 * strength,
      attack: 0.006,
      decay: 0.16,
    });
    playNoiseBurst(tracker, dest, {
      color: 'brown',
      filterType: 'bandpass',
      freq: 360,
      q: 0.9,
      gain: 0.13 * strength,
      attack: 0.005,
      decay: 0.085,
      when: t,
      lowpass: 1100,
    });
    playNoiseBurst(tracker, dest, {
      color: 'pink',
      filterType: 'bandpass',
      freq: 900,
      q: 0.8,
      gain: 0.035 * strength,
      attack: 0.01,
      decay: 0.11,
      when: t + 0.01,
      lowpass: 1800,
    });
  }

  function playCounterBell(tracker, dest, when) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    playTone(tracker, dest, { freq: 783.99, gain: 0.036, attack: 0.008, decay: 1.35, when: t, lowpass: 2200 });
    playTone(tracker, dest, { freq: 1174.66, gain: 0.022, attack: 0.008, decay: 1.05, when: t, lowpass: 2300 });
    playTone(tracker, dest, { freq: 1567.98, gain: 0.007, attack: 0.008, decay: 0.7, when: t, lowpass: 2400 });
  }

  function playTramBell(tracker, dest, when) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    for (let stroke = 0; stroke < 2; stroke++) {
      const w = t + stroke * 0.19;
      const amp = stroke === 0 ? 1 : 0.86;
      playTone(tracker, dest, { freq: 783.99, gain: 0.05 * amp, attack: 0.006, decay: 1.05, when: w, lowpass: 2400 });
      playTone(tracker, dest, { freq: 1046.5, gain: 0.034 * amp, attack: 0.006, decay: 0.85, when: w, lowpass: 2500 });
      playTone(tracker, dest, { freq: 1567.98, gain: 0.009 * amp, attack: 0.006, decay: 0.45, when: w, lowpass: 2600 });
    }
  }

  function playCricketChirp(tracker, dest, when, freq) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const pulses = 3 + Math.floor(Math.random() * 3);
    const step = 0.058;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4600;
    lp.Q.value = 0.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    for (let i = 0; i < pulses; i++) {
      const p = t + i * step;
      const peak = 0.023 * (i === 0 ? 0.72 : 1);
      g.gain.setValueAtTime(EPS, p);
      g.gain.linearRampToValueAtTime(peak, p + 0.011);
      g.gain.linearRampToValueAtTime(EPS, p + 0.034);
    }
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);

    const stopAt = t + pulses * step + 0.04;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], [lp, g], osc);
  }

  function playDistantBell(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const partials = [
      [196.0, 0.06, 4.2],
      [294.0, 0.028, 3.0],
      [392.5, 0.015, 2.0],
      [588.0, 0.007, 1.25],
    ];
    for (const [freq, gain, decay] of partials) {
      playTone(tracker, dest, {
        freq,
        gain: gain * strength,
        attack: 0.022,
        decay,
        when: t,
        lowpass: 1100,
      });
    }
  }

  // ───────────────────────── 一次性点缀音效 ─────────────────────────

  function playSnap(tracker, dest, when) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    playNoiseBurst(tracker, dest, {
      color: 'white',
      filterType: 'bandpass',
      freq: 1550,
      q: 1.8,
      gain: 0.11,
      attack: 0.003,
      decay: 0.045,
      when: t,
      lowpass: 2600,
    });
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.005);
    g.gain.exponentialRampToValueAtTime(EPS, t + 0.09);
    osc.connect(g);
    g.connect(dest);
    const stopAt = t + 0.12;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], [g], osc);
    playThump(tracker, dest, { when: t, freq: 170, endFreq: 95, gain: 0.05, attack: 0.004, decay: 0.08 });
  }

  function playWhoosh(tracker, dest, when) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const buf = getNoise('pink');
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1450, t + 0.26);
    bp.frequency.exponentialRampToValueAtTime(560, t + 0.62);

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.2);
    g.gain.exponentialRampToValueAtTime(EPS, t + 0.64);

    const nodes = [bp, g];
    src.connect(bp);
    bp.connect(g);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(-0.32, t);
      panner.pan.linearRampToValueAtTime(0.32, t + 0.55);
      g.connect(panner);
      panner.connect(dest);
      nodes.push(panner);
    } else {
      g.connect(dest);
    }

    const stopAt = t + 0.68;
    src.start(t, Math.random() * buf.duration);
    src.stop(stopAt);
    ephemeral(tracker, [src], nodes, src);
  }

  // ───────────────────────── 场景节点工具 ─────────────────────────

  function makeSceneKit(scene) {
    const own = (node) => {
      scene.nodes.add(node);
      return node;
    };
    return {
      noiseSource(color, { rate = 1 } = {}) {
        const buf = getNoise(color);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.playbackRate.value = rate;
        src.start(ctx.currentTime + 0.02, Math.random() * buf.duration);
        scene.sources.add(src);
        return src;
      },
      tone(type, freq) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.start(ctx.currentTime + 0.02);
        scene.sources.add(osc);
        return osc;
      },
      gain(value = 1) {
        const g = ctx.createGain();
        g.gain.value = value;
        return own(g);
      },
      filter(type, freq, q = 0.7) {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        return own(f);
      },
      lfo(freq, depth, param) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = depth;
        osc.connect(g);
        g.connect(param);
        osc.start(ctx.currentTime + 0.02);
        scene.sources.add(osc);
        scene.nodes.add(g);
        return osc;
      },
    };
  }

  // ───────────────────────── plate1 海边市集 ─────────────────────────

  function buildP1Tide({ dest, mk }) {
    const body = mk.noiseSource('pink', { rate: 0.85 });
    const hp = mk.filter('highpass', 70, 0.5);
    const lp = mk.filter('lowpass', 460, 0.6);
    const swell = mk.gain(0.5);
    body.connect(hp);
    hp.connect(lp);
    lp.connect(swell);
    swell.connect(dest);
    mk.lfo(0.085, 0.28, swell.gain);
    mk.lfo(0.053, 110, lp.frequency);

    const foam = mk.noiseSource('white', { rate: 0.7 });
    const bp = mk.filter('bandpass', 1150, 0.7);
    const foamGain = mk.gain(0.06);
    foam.connect(bp);
    bp.connect(foamGain);
    foamGain.connect(dest);
    mk.lfo(0.11, 0.048, foamGain.gain);
    mk.lfo(0.067, 320, bp.frequency);
  }

  function buildP1Chimes({ scene, layer, dest, mk }) {
    const wind = mk.noiseSource('pink', { rate: 0.8 });
    const bp = mk.filter('bandpass', 540, 0.65);
    const windGain = mk.gain(0.12);
    wind.connect(bp);
    bp.connect(windGain);
    windGain.connect(dest);
    mk.lfo(0.07, 0.045, windGain.gain);
    mk.lfo(0.043, 140, bp.frequency);

    const scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66];
    layer.state.chimeAt = ctx.currentTime + 1.5 + Math.random() * 2.2;
    return {
      tick(now, until) {
        if (layer.state.chimeAt > until) return;
        const t = Math.max(layer.state.chimeAt, now + 0.05);
        const notes = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < notes; i++) {
          const freq = scale[Math.floor(Math.random() * scale.length)];
          const when = t + i * (0.16 + Math.random() * 0.22);
          const peak = 0.05 + Math.random() * 0.022;
          const decay = 1.5 + Math.random() * 0.9;
          playTone(scene, dest, { freq, gain: peak, attack: 0.02, decay, when, lowpass: 2400 });
          playTone(scene, dest, {
            freq: freq * 2,
            gain: peak * 0.16,
            attack: 0.02,
            decay: decay * 0.55,
            when,
            lowpass: 2600,
          });
        }
        layer.state.chimeAt = t + notes * 0.25 + 2.3 + Math.random() * 3.4;
      },
    };
  }

  function buildP1Leaves({ scene, layer, dest, mk }) {
    const bed = mk.noiseSource('white', { rate: 0.6 });
    const bp = mk.filter('bandpass', 1450, 0.9);
    const bedGain = mk.gain(0.032);
    bed.connect(bp);
    bp.connect(bedGain);
    bedGain.connect(dest);
    mk.lfo(0.13, 0.016, bedGain.gain);

    layer.state.rustleAt = ctx.currentTime + 0.9 + Math.random() * 1.1;
    return {
      tick(now, until) {
        if (layer.state.rustleAt > until) return;
        const t = Math.max(layer.state.rustleAt, now + 0.04);
        const bursts = Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < bursts; i++) {
          playNoiseBurst(scene, dest, {
            color: 'white',
            filterType: 'bandpass',
            freq: 1350 + Math.random() * 1150,
            q: 1.4,
            gain: 0.085 + Math.random() * 0.055,
            attack: 0.07 + Math.random() * 0.06,
            decay: 0.34 + Math.random() * 0.34,
            when: t + i * (0.28 + Math.random() * 0.2),
          });
        }
        layer.state.rustleAt = t + 0.55 + Math.random() * 1.3;
      },
    };
  }

  function buildP1Ferry({ scene, layer, dest, mk }) {
    // 极轻的船体低鸣与码头空气，让聚焦该层时不至于长时间无声
    const hull = mk.noiseSource('brown', { rate: 0.6 });
    const hullLp = mk.filter('lowpass', 160, 0.7);
    const hullGain = mk.gain(0.12);
    hull.connect(hullLp);
    hullLp.connect(hullGain);
    hullGain.connect(dest);
    mk.lfo(0.09, 0.035, hullGain.gain);

    const dock = mk.noiseSource('pink', { rate: 0.65 });
    const dockBp = mk.filter('bandpass', 420, 0.8);
    const dockGain = mk.gain(0.045);
    dock.connect(dockBp);
    dockBp.connect(dockGain);
    dockGain.connect(dest);
    mk.lfo(0.11, 0.015, dockGain.gain);

    layer.state.hornAt = ctx.currentTime + 3.6 + Math.random() * 4;
    layer.state.stallAt = ctx.currentTime + 1.0 + Math.random() * 2.2;
    return {
      tick(now, until) {
        if (layer.state.stallAt <= until) {
          const t = Math.max(layer.state.stallAt, now + 0.04);
          const count = Math.random() < 0.3 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            playTone(scene, dest, {
              freq: 720 + Math.random() * 420,
              gain: 0.02 + Math.random() * 0.012,
              attack: 0.006,
              decay: 0.16 + Math.random() * 0.14,
              when: t + i * 0.09,
              lowpass: 1800,
            });
          }
          layer.state.stallAt = t + 2.4 + Math.random() * 3.2;
        }
        if (layer.state.hornAt <= until) {
          const t = Math.max(layer.state.hornAt, now + 0.05);
          playFerryHorn(scene, dest, t);
          layer.state.hornAt = t + 11 + Math.random() * 8;
        }
      },
    };
  }

  function buildP1Crowd({ dest, mk }) {
    const murmur = mk.noiseSource('pink', { rate: 0.55 });
    const bp = mk.filter('bandpass', 360, 0.7);
    const g1 = mk.gain(0.13);
    murmur.connect(bp);
    bp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.17, 0.035, g1.gain);
    mk.lfo(0.09, 55, bp.frequency);

    const bed = mk.noiseSource('brown', { rate: 0.8 });
    const lp = mk.filter('lowpass', 240, 0.6);
    const g2 = mk.gain(0.11);
    bed.connect(lp);
    lp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.06, 0.025, g2.gain);

    const air = mk.noiseSource('pink', { rate: 0.7 });
    const formant = mk.filter('bandpass', 640, 1.1);
    const g3 = mk.gain(0.032);
    air.connect(formant);
    formant.connect(g3);
    g3.connect(dest);
    mk.lfo(0.23, 0.012, g3.gain);
    mk.lfo(0.13, 70, formant.frequency);
  }

  // ───────────────────────── plate2 山间邮局 ─────────────────────────

  function buildP2ValleyWind({ dest, mk }) {
    const air = mk.noiseSource('pink', { rate: 0.65 });
    const hp = mk.filter('highpass', 85, 0.5);
    const bp = mk.filter('bandpass', 390, 0.7);
    const g1 = mk.gain(0.55);
    air.connect(hp);
    hp.connect(bp);
    bp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.055, 0.2, g1.gain);
    mk.lfo(0.041, 150, bp.frequency);

    const low = mk.noiseSource('brown', { rate: 0.9 });
    const lp = mk.filter('lowpass', 260, 0.6);
    const g2 = mk.gain(0.18);
    low.connect(lp);
    lp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.032, 0.05, g2.gain);
  }

  function buildP2Birds({ scene, layer, dest, mk }) {
    const air = mk.noiseSource('pink', { rate: 0.6 });
    const hp = mk.filter('highpass', 500, 0.5);
    const lp = mk.filter('lowpass', 1500, 0.5);
    const airGain = mk.gain(0.032);
    air.connect(hp);
    hp.connect(lp);
    lp.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.06, 0.012, airGain.gain);

    layer.state.birdAt = ctx.currentTime + 1.6 + Math.random() * 2.4;
    return {
      tick(now, until) {
        if (layer.state.birdAt > until) return;
        const t = Math.max(layer.state.birdAt, now + 0.05);
        const count = 2 + Math.floor(Math.random() * 3);
        const base = 1550 + Math.random() * 420;
        const tilt = 1.18 + Math.random() * 0.18;
        let cursor = t;
        for (let i = 0; i < count; i++) {
          const dur = 0.07 + Math.random() * 0.07;
          const f0 = base * (0.94 + Math.random() * 0.12);
          const fPeak = Math.min(3000, f0 * tilt);
          const f1 = f0 * (0.98 + Math.random() * 0.1);
          playChirp(scene, dest, cursor, f0, fPeak, f1, dur, 0.06 + Math.random() * 0.02);
          cursor += dur + 0.08 + Math.random() * 0.1;
        }
        layer.state.birdAt = cursor + 2.6 + Math.random() * 3.6;
      },
    };
  }

  function buildP2Train({ scene, layer, dest, mk }) {
    const far = mk.noiseSource('brown', { rate: 0.65 });
    const lp = mk.filter('lowpass', 140, 0.65);
    const farGain = mk.gain(0.13);
    far.connect(lp);
    lp.connect(farGain);
    farGain.connect(dest);
    mk.lfo(0.06, 0.045, farGain.gain);

    const trackAir = mk.noiseSource('pink', { rate: 0.6 });
    const bp = mk.filter('bandpass', 320, 0.8);
    const airGain = mk.gain(0.025);
    trackAir.connect(bp);
    bp.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.08, 0.01, airGain.gain);

    layer.state.trainAt = ctx.currentTime + 4.2 + Math.random() * 4;
    return {
      tick(now, until) {
        if (layer.state.trainAt > until) return;
        const t = Math.max(layer.state.trainAt, now + 0.05);
        for (let p = 0; p < 3; p++) {
          const pair = t + p * 1.04;
          playTrainClack(scene, dest, pair, 1.0);
          playTrainClack(scene, dest, pair + 0.27, 0.78);
        }
        layer.state.trainAt = t + 11.7 + Math.random() * 5;
      },
    };
  }

  function buildP2Postmark({ scene, layer, dest, mk }) {
    const paper = mk.noiseSource('pink', { rate: 0.6 });
    const lp = mk.filter('lowpass', 520, 0.6);
    const paperGain = mk.gain(0.075);
    paper.connect(lp);
    lp.connect(paperGain);
    paperGain.connect(dest);
    mk.lfo(0.07, 0.02, paperGain.gain);

    layer.state.stampAt = ctx.currentTime + 1.5 + Math.random() * 2.6;
    layer.state.bellAt = ctx.currentTime + 5.5 + Math.random() * 4;
    return {
      tick(now, until) {
        if (layer.state.stampAt <= until) {
          const t = Math.max(layer.state.stampAt, now + 0.04);
          playStamp(scene, dest, t, 0.82);
          layer.state.stampAt = t + 3.8 + Math.random() * 3.2;
        }
        if (layer.state.bellAt <= until) {
          const t = Math.max(layer.state.bellAt, now + 0.05);
          playCounterBell(scene, dest, t);
          layer.state.bellAt = t + 9 + Math.random() * 6;
        }
      },
    };
  }

  function buildP2Cabin({ dest, mk }) {
    const low = mk.noiseSource('pink', { rate: 0.6 });
    const lp = mk.filter('lowpass', 300, 0.6);
    const g1 = mk.gain(0.22);
    low.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.08, 0.05, g1.gain);

    const wood = mk.noiseSource('brown', { rate: 0.85 });
    const bp = mk.filter('bandpass', 420, 0.75);
    const g2 = mk.gain(0.055);
    wood.connect(bp);
    bp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.11, 0.022, g2.gain);
    mk.lfo(0.06, 45, bp.frequency);

    const air = mk.noiseSource('pink', { rate: 0.5 });
    const hp = mk.filter('highpass', 600, 0.5);
    const g3 = mk.gain(0.018);
    air.connect(hp);
    hp.connect(g3);
    g3.connect(dest);
    mk.lfo(0.047, 0.009, g3.gain);
  }

  // ───────────────────────── plate3 夜航电车 ─────────────────────────

  function buildP3Rails({ dest, mk }) {
    const rumble = mk.noiseSource('brown', { rate: 0.75 });
    const lp = mk.filter('lowpass', 170, 0.7);
    const g1 = mk.gain(0.55);
    rumble.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.13, 0.09, g1.gain);
    mk.lfo(0.07, 25, lp.frequency);

    const low = mk.noiseSource('pink', { rate: 0.6 });
    const bp = mk.filter('bandpass', 95, 1.1);
    const g2 = mk.gain(0.22);
    low.connect(bp);
    bp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.21, 0.05, g2.gain);

    const wash = mk.noiseSource('white', { rate: 0.5 });
    const bp2 = mk.filter('bandpass', 520, 0.9);
    const g3 = mk.gain(0.03);
    wash.connect(bp2);
    bp2.connect(g3);
    g3.connect(dest);
    mk.lfo(0.17, 0.012, g3.gain);
    mk.lfo(0.09, 110, bp2.frequency);
  }

  function buildP3TramBell({ scene, layer, dest, mk }) {
    // 车厢低频嗡鸣与 98 Hz 线圈底音
    const hum = mk.noiseSource('brown', { rate: 0.7 });
    const lp = mk.filter('lowpass', 210, 0.7);
    const humGain = mk.gain(0.11);
    hum.connect(lp);
    lp.connect(humGain);
    humGain.connect(dest);
    mk.lfo(0.08, 0.03, humGain.gain);

    const coil = mk.tone('sine', 98);
    const coilGain = mk.gain(0.014);
    coil.connect(coilGain);
    coilGain.connect(dest);
    mk.lfo(0.05, 0.004, coilGain.gain);

    layer.state.bellAt = ctx.currentTime + 3.2 + Math.random() * 4.2;
    return {
      tick(now, until) {
        if (layer.state.bellAt > until) return;
        const t = Math.max(layer.state.bellAt, now + 0.05);
        playTramBell(scene, dest, t);
        layer.state.bellAt = t + 7.5 + Math.random() * 5.5;
      },
    };
  }

  function buildP3Crickets({ scene, layer, dest }) {
    layer.state.chirpAt = ctx.currentTime + 0.9 + Math.random() * 0.9;
    return {
      tick(now, until) {
        if (layer.state.chirpAt > until) return;
        const t = Math.max(layer.state.chirpAt, now + 0.04);
        if (Math.random() < 0.86) {
          const freq = 2650 + Math.random() * 550;
          playCricketChirp(scene, dest, t, freq);
        }
        layer.state.chirpAt = t + 0.75 + Math.random() * 0.9;
      },
    };
  }

  function buildP3Clock({ scene, layer, dest, mk }) {
    const nightAir = mk.noiseSource('pink', { rate: 0.55 });
    const bp = mk.filter('bandpass', 320, 0.7);
    const airGain = mk.gain(0.11);
    nightAir.connect(bp);
    bp.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.05, 0.035, airGain.gain);

    const low = mk.noiseSource('brown', { rate: 0.6 });
    const lp = mk.filter('lowpass', 180, 0.6);
    const lowGain = mk.gain(0.1);
    low.connect(lp);
    lp.connect(lowGain);
    lowGain.connect(dest);
    mk.lfo(0.04, 0.03, lowGain.gain);

    layer.state.clockAt = ctx.currentTime + 5.5 + Math.random() * 5;
    return {
      tick(now, until) {
        if (layer.state.clockAt > until) return;
        const t = Math.max(layer.state.clockAt, now + 0.05);
        playDistantBell(scene, dest, t, 1);
        playDistantBell(scene, dest, t + 2.6, 0.82);
        layer.state.clockAt = t + 19 + Math.random() * 10;
      },
    };
  }

  function buildP3River({ dest, mk }) {
    const river = mk.noiseSource('pink', { rate: 0.7 });
    const hp = mk.filter('highpass', 180, 0.5);
    const bp = mk.filter('bandpass', 620, 0.65);
    const g1 = mk.gain(0.24);
    river.connect(hp);
    hp.connect(bp);
    bp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.09, 0.07, g1.gain);
    mk.lfo(0.047, 90, bp.frequency);

    const shimmer = mk.noiseSource('white', { rate: 0.55 });
    const bp2 = mk.filter('bandpass', 1500, 1.0);
    const g2 = mk.gain(0.028);
    shimmer.connect(bp2);
    bp2.connect(g2);
    g2.connect(dest);
    mk.lfo(0.33, 0.012, g2.gain);
    mk.lfo(0.19, 260, bp2.frequency);

    const night = mk.noiseSource('brown', { rate: 0.8 });
    const lp = mk.filter('lowpass', 250, 0.6);
    const g3 = mk.gain(0.1);
    night.connect(lp);
    lp.connect(g3);
    g3.connect(dest);
    mk.lfo(0.05, 0.04, g3.gain);
  }

  // ───────────────────────── 04–06 追加音色构件 ─────────────────────────

  /** 纸页摩擦：极短的高频擦响，成组出现 */
  function playPaperRustle(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    playNoiseBurst(tracker, dest, {
      color: 'white',
      filterType: 'bandpass',
      freq: 3800 + Math.random() * 2000,
      q: 0.7,
      gain: 0.026 * strength,
      attack: 0.012,
      decay: 0.09 + Math.random() * 0.07,
      when: t,
      lowpass: 9000,
    });
    playNoiseBurst(tracker, dest, {
      color: 'white',
      filterType: 'highpass',
      freq: 5200,
      q: 0.6,
      gain: 0.016 * strength,
      attack: 0.008,
      decay: 0.06 + Math.random() * 0.05,
      when: t + 0.018,
    });
  }

  /**
   * 木头吱呀：窄带共振的噪声，频率一路下滑。
   * steps 段越多越像一段木料在磨，段数少则更像单声门轴。
   */
  function playWoodCreak(tracker, dest, when, opts = {}) {
    const {
      freq = 620,
      endFreq = 300,
      gain = 0.035,
      attack = 0.05,
      decay = 0.7,
      steps = 3,
      q = 7,
      color = 'brown',
    } = opts;
    const t = Math.max(when, ctx.currentTime + 0.005);
    const stepDur = Math.max(0.06, decay / Math.max(1, steps));
    for (let i = 0; i < steps; i++) {
      const f0 = freq + (endFreq - freq) * (i / steps);
      const f1 = freq + (endFreq - freq) * ((i + 1) / steps);
      const amp = gain * (0.5 + 0.5 * Math.sin((i / steps) * Math.PI));
      playNoiseBurst(tracker, dest, {
        color,
        filterType: 'bandpass',
        freq: Math.max(60, f0),
        q,
        gain: amp,
        attack: Math.min(attack, stepDur * 0.6),
        decay: stepDur * 1.15,
        when: t + i * stepDur * 0.9,
        endFreq: Math.max(60, f1),
      });
    }
  }

  /** 雪被踩实：一小簇高频颗粒 */
  function playSnowCrunch(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const grains = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < grains; i++) {
      playNoiseBurst(tracker, dest, {
        color: 'white',
        filterType: 'bandpass',
        freq: 2400 + Math.random() * 2600,
        q: 0.8,
        gain: (0.018 + Math.random() * 0.014) * strength,
        attack: 0.004,
        decay: 0.04 + Math.random() * 0.05,
        when: t + i * (0.016 + Math.random() * 0.03),
      });
    }
  }

  /** 钟楼钟声：比夜航电车的钟更闷、更长、敲得更稀 */
  function playVillageBell(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const partials = [
      [146.83, 0.052, 7.2],
      [220.0, 0.028, 5.4],
      [293.66, 0.013, 3.8],
      [392.0, 0.005, 2.4],
    ];
    for (const [freq, gain, decay] of partials) {
      playTone(tracker, dest, {
        freq,
        gain: gain * strength,
        attack: 0.03,
        decay,
        when: t,
        lowpass: 520,
        type: 'sine',
      });
    }
  }

  /** 白鹭的哑叫：一声粗糙的下行滑音 */
  function playHeronCall(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const dur = 0.24 + Math.random() * 0.1;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(410, t + dur);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, t);
    bp.frequency.exponentialRampToValueAtTime(680, t + dur);
    bp.Q.value = 1.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.03 * strength, t + 0.014);
    g.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(bp);
    bp.connect(g);
    g.connect(dest);

    const stopAt = t + dur + 0.04;
    osc.start(t);
    osc.stop(stopAt);
    ephemeral(tracker, [osc], [bp, g], osc);
  }

  /** 水花轻溅 */
  function playWaterSplash(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    playNoiseBurst(tracker, dest, {
      color: 'white',
      filterType: 'bandpass',
      freq: 900,
      q: 0.7,
      gain: 0.028 * strength,
      attack: 0.008,
      decay: 0.2,
      when: t,
      endFreq: 2200,
    });
    playNoiseBurst(tracker, dest, {
      color: 'pink',
      filterType: 'bandpass',
      freq: 480,
      q: 0.9,
      gain: 0.015 * strength,
      attack: 0.012,
      decay: 0.3,
      when: t + 0.02,
    });
  }

  /** 炉火噼啪：几粒极短的爆响 */
  function playFireCrackle(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const n = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      playNoiseBurst(tracker, dest, {
        color: 'white',
        filterType: 'bandpass',
        freq: 1700 + Math.random() * 2400,
        q: 1.6,
        gain: (0.014 + Math.random() * 0.01) * strength,
        attack: 0.003,
        decay: 0.018 + Math.random() * 0.028,
        when: t + i * (0.03 + Math.random() * 0.06),
      });
    }
  }

  /** 松枝上的雪抖落：一粒高频颗粒 */
  function playSnowTick(tracker, dest, when, strength = 1) {
    playNoiseBurst(tracker, dest, {
      color: 'white',
      filterType: 'bandpass',
      freq: 4600 + Math.random() * 3200,
      q: 1.1,
      gain: (0.02 + Math.random() * 0.014) * strength,
      attack: 0.002,
      decay: 0.02 + Math.random() * 0.03,
      when,
      lowpass: 12000,
    });
  }

  /** 归鸟的拍翅：极轻的一串低频扑打 */
  function playWingFlap(tracker, dest, when, strength = 1) {
    const t = Math.max(when, ctx.currentTime + 0.005);
    const beats = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < beats; i++) {
      playNoiseBurst(tracker, dest, {
        color: 'pink',
        filterType: 'bandpass',
        freq: 170 + Math.random() * 130,
        q: 1.2,
        gain: (0.014 + Math.random() * 0.009) * strength,
        attack: 0.012,
        decay: 0.085,
        when: t + i * (0.13 + Math.random() * 0.05),
      });
    }
  }

  // ───────────────────────── plate4 湖畔书屋 ─────────────────────────

  function buildP4Pages({ scene, layer, dest, mk }) {
    // 屋里的空气：低通粉噪，很轻
    const room = mk.noiseSource('pink', { rate: 0.55 });
    const lp = mk.filter('lowpass', 420, 0.6);
    const roomGain = mk.gain(0.075);
    room.connect(lp);
    lp.connect(roomGain);
    roomGain.connect(dest);
    mk.lfo(0.05, 0.018, roomGain.gain);

    layer.state.pageAt = ctx.currentTime + 2.4 + Math.random() * 3;
    layer.state.chairAt = ctx.currentTime + 7 + Math.random() * 6;
    return {
      tick(now, until) {
        if (layer.state.pageAt <= until) {
          const t = Math.max(layer.state.pageAt, now + 0.04);
          const pages = 2 + Math.floor(Math.random() * 4);
          for (let i = 0; i < pages; i++) {
            playPaperRustle(scene, dest, t + i * (0.09 + Math.random() * 0.09), 0.8 + Math.random() * 0.5);
          }
          layer.state.pageAt = t + 5 + Math.random() * 7;
        }
        if (layer.state.chairAt <= until) {
          const t = Math.max(layer.state.chairAt, now + 0.05);
          // 木椅：一记闷响，带一小段空腔吱呀
          playThump(scene, dest, { when: t, freq: 210, endFreq: 120, gain: 0.028, attack: 0.004, decay: 0.13 });
          playWoodCreak(scene, dest, t + 0.09, {
            freq: 470, endFreq: 330, gain: 0.022, attack: 0.03, decay: 0.4, steps: 2, q: 7,
          });
          layer.state.chairAt = t + 9 + Math.random() * 11;
        }
      },
    };
  }

  function buildP4Reeds({ scene, layer, dest, mk }) {
    // 叶隙底噪：比海边的树叶更低、更宽
    const bed = mk.noiseSource('white', { rate: 0.5 });
    const bp = mk.filter('bandpass', 980, 0.7);
    const bedGain = mk.gain(0.026);
    bed.connect(bp);
    bp.connect(bedGain);
    bedGain.connect(dest);
    mk.lfo(0.09, 0.01, bedGain.gain);
    mk.lfo(0.06, 120, bp.frequency);

    const sway = mk.noiseSource('pink', { rate: 0.45 });
    const lp = mk.filter('lowpass', 320, 0.6);
    const swayGain = mk.gain(0.05);
    sway.connect(lp);
    lp.connect(swayGain);
    swayGain.connect(dest);
    mk.lfo(0.043, 0.02, swayGain.gain);

    layer.state.gustAt = ctx.currentTime + 1.6 + Math.random() * 2;
    return {
      tick(now, until) {
        if (layer.state.gustAt > until) return;
        const t = Math.max(layer.state.gustAt, now + 0.04);
        const blades = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < blades; i++) {
          playNoiseBurst(scene, dest, {
            color: 'white',
            filterType: 'bandpass',
            freq: 700 + Math.random() * 900,
            q: 0.8,
            gain: 0.05 + Math.random() * 0.04,
            attack: 0.09 + Math.random() * 0.08,
            decay: 0.4 + Math.random() * 0.45,
            when: t + i * (0.3 + Math.random() * 0.35),
          });
        }
        layer.state.gustAt = t + 1.6 + Math.random() * 2.6;
      },
    };
  }

  function buildP4Lake({ scene, layer, dest, mk }) {
    // 湖面：很慢的起伏，周期比海浪长得多
    const body = mk.noiseSource('pink', { rate: 0.6 });
    const lp = mk.filter('lowpass', 330, 0.7);
    const swell = mk.gain(0.42);
    body.connect(lp);
    lp.connect(swell);
    swell.connect(dest);
    mk.lfo(0.037, 0.16, swell.gain);
    mk.lfo(0.024, 90, lp.frequency);

    const air = mk.noiseSource('brown', { rate: 0.8 });
    const lp2 = mk.filter('lowpass', 180, 0.6);
    const airGain = mk.gain(0.16);
    air.connect(lp2);
    lp2.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.031, 0.05, airGain.gain);

    layer.state.glintAt = ctx.currentTime + 2 + Math.random() * 2.4;
    return {
      tick(now, until) {
        if (layer.state.glintAt > until) return;
        const t = Math.max(layer.state.glintAt, now + 0.04);
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          playNoiseBurst(scene, dest, {
            color: 'white',
            filterType: 'bandpass',
            freq: 2400 + Math.random() * 2200,
            q: 1.3,
            gain: 0.014 + Math.random() * 0.012,
            attack: 0.006,
            decay: 0.09 + Math.random() * 0.1,
            when: t + i * (0.13 + Math.random() * 0.2),
          });
        }
        layer.state.glintAt = t + 2.4 + Math.random() * 3.4;
      },
    };
  }

  function buildP4Heron({ scene, layer, dest, mk }) {
    // 湖边的空气，保证聚焦这一层时不是全静
    const air = mk.noiseSource('brown', { rate: 0.7 });
    const lp = mk.filter('lowpass', 200, 0.6);
    const airGain = mk.gain(0.075);
    air.connect(lp);
    lp.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.045, 0.025, airGain.gain);

    layer.state.callAt = ctx.currentTime + 5.5 + Math.random() * 6;
    layer.state.splashAt = ctx.currentTime + 12 + Math.random() * 8;
    return {
      tick(now, until) {
        if (layer.state.callAt <= until) {
          const t = Math.max(layer.state.callAt, now + 0.05);
          const calls = Math.random() < 0.35 ? 2 : 1;
          for (let i = 0; i < calls; i++) {
            playHeronCall(scene, dest, t + i * (0.38 + Math.random() * 0.22), 0.9 + Math.random() * 0.3);
          }
          layer.state.callAt = t + 9 + Math.random() * 13;
        }
        if (layer.state.splashAt <= until) {
          const t = Math.max(layer.state.splashAt, now + 0.05);
          playWaterSplash(scene, dest, t, 0.8 + Math.random() * 0.4);
          layer.state.splashAt = t + 11 + Math.random() * 15;
        }
      },
    };
  }

  function buildP4Dock({ scene, layer, dest, mk }) {
    // 旧木头的低频底噪
    const wood = mk.noiseSource('brown', { rate: 0.65 });
    const lp = mk.filter('lowpass', 220, 0.65);
    const g1 = mk.gain(0.19);
    wood.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.07, 0.045, g1.gain);

    const hollow = mk.noiseSource('pink', { rate: 0.5 });
    const bp = mk.filter('bandpass', 260, 1.4);
    const g2 = mk.gain(0.05);
    hollow.connect(bp);
    bp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.053, 0.018, g2.gain);

    layer.state.stepAt = ctx.currentTime + 3 + Math.random() * 3;
    layer.state.creakAt = ctx.currentTime + 8 + Math.random() * 6;
    return {
      tick(now, until) {
        if (layer.state.stepAt <= until) {
          const t = Math.max(layer.state.stepAt, now + 0.04);
          const steps = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < steps; i++) {
            const w = t + i * (0.46 + Math.random() * 0.16);
            playThump(scene, dest, { when: w, freq: 88, endFreq: 52, gain: 0.042, attack: 0.006, decay: 0.19 });
            playNoiseBurst(scene, dest, {
              color: 'brown',
              filterType: 'bandpass',
              freq: 300,
              q: 1.0,
              gain: 0.015,
              attack: 0.005,
              decay: 0.12,
              when: w,
              lowpass: 900,
            });
          }
          layer.state.stepAt = t + 6.5 + Math.random() * 7;
        }
        if (layer.state.creakAt <= until) {
          const t = Math.max(layer.state.creakAt, now + 0.05);
          // 桥板空腔的高频吱呀（与雪橇的木擦、谷仓的门轴区分）
          playWoodCreak(scene, dest, t, {
            freq: 720, endFreq: 360, gain: 0.033, attack: 0.04, decay: 0.85, steps: 3, q: 8,
          });
          layer.state.creakAt = t + 8 + Math.random() * 10;
        }
      },
    };
  }

  // ───────────────────────── plate5 雪后山村 ─────────────────────────

  function buildP5Hearth({ scene, layer, dest, mk }) {
    // 炉膛里的呼呼声
    const fire = mk.noiseSource('brown', { rate: 0.6 });
    const lp = mk.filter('lowpass', 420, 0.7);
    const fireGain = mk.gain(0.16);
    fire.connect(lp);
    lp.connect(fireGain);
    fireGain.connect(dest);
    mk.lfo(0.13, 0.05, fireGain.gain);
    mk.lfo(0.08, 120, lp.frequency);

    const hiss = mk.noiseSource('white', { rate: 0.45 });
    const hp = mk.filter('highpass', 900, 0.6);
    const hissGain = mk.gain(0.014);
    hiss.connect(hp);
    hp.connect(hissGain);
    hissGain.connect(dest);
    mk.lfo(0.19, 0.006, hissGain.gain);

    layer.state.crackAt = ctx.currentTime + 0.9 + Math.random() * 1.4;
    layer.state.collapseAt = ctx.currentTime + 9 + Math.random() * 8;
    return {
      tick(now, until) {
        if (layer.state.crackAt <= until) {
          const t = Math.max(layer.state.crackAt, now + 0.03);
          playFireCrackle(scene, dest, t, 0.7 + Math.random() * 0.6);
          layer.state.crackAt = t + 0.35 + Math.random() * 1.1;
        }
        if (layer.state.collapseAt <= until) {
          const t = Math.max(layer.state.collapseAt, now + 0.05);
          // 一根木柴塌落
          playThump(scene, dest, { when: t, freq: 130, endFreq: 58, gain: 0.052, attack: 0.005, decay: 0.28 });
          playNoiseBurst(scene, dest, {
            color: 'brown',
            filterType: 'bandpass',
            freq: 420,
            q: 0.8,
            gain: 0.028,
            attack: 0.008,
            decay: 0.35,
            when: t,
            lowpass: 1400,
          });
          for (let i = 0; i < 3; i++) {
            playFireCrackle(scene, dest, t + 0.08 + i * (0.05 + Math.random() * 0.05), 0.5 + Math.random() * 0.5);
          }
          layer.state.collapseAt = t + 12 + Math.random() * 12;
        }
      },
    };
  }

  function buildP5Pines({ scene, layer, dest, mk }) {
    // 屋外雪夜的空气
    const night = mk.noiseSource('pink', { rate: 0.5 });
    const lp = mk.filter('lowpass', 260, 0.6);
    const nightGain = mk.gain(0.08);
    night.connect(lp);
    lp.connect(nightGain);
    nightGain.connect(dest);
    mk.lfo(0.04, 0.02, nightGain.gain);

    layer.state.dropAt = ctx.currentTime + 1.4 + Math.random() * 2;
    return {
      tick(now, until) {
        if (layer.state.dropAt > until) return;
        const t = Math.max(layer.state.dropAt, now + 0.03);
        const n = 2 + Math.floor(Math.random() * 5);
        for (let i = 0; i < n; i++) {
          playSnowTick(scene, dest, t + i * (0.06 + Math.random() * 0.22), 0.6 + Math.random() * 0.7);
        }
        layer.state.dropAt = t + 1.8 + Math.random() * 3.6;
      },
    };
  }

  function buildP5SnowWind({ scene, layer, dest, mk }) {
    // 旷野的风：低通很宽，起伏比山谷风更大更慢
    const wind = mk.noiseSource('pink', { rate: 0.55 });
    const lp = mk.filter('lowpass', 900, 0.6);
    const g1 = mk.gain(0.34);
    wind.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.031, 0.16, g1.gain);
    mk.lfo(0.017, 260, lp.frequency);

    const low = mk.noiseSource('brown', { rate: 0.85 });
    const lp2 = mk.filter('lowpass', 200, 0.7);
    const g2 = mk.gain(0.14);
    low.connect(lp2);
    lp2.connect(g2);
    g2.connect(dest);
    mk.lfo(0.023, 0.05, g2.gain);

    layer.state.howlAt = ctx.currentTime + 7 + Math.random() * 7;
    return {
      tick(now, until) {
        if (layer.state.howlAt > until) return;
        const t = Math.max(layer.state.howlAt, now + 0.05);
        // 风尾端的一缕空气呜声
        playNoiseBurst(scene, dest, {
          color: 'pink',
          filterType: 'bandpass',
          freq: 620,
          q: 5.5,
          gain: 0.026,
          attack: 0.9,
          decay: 1.6,
          when: t,
          endFreq: 1350,
        });
        layer.state.howlAt = t + 14 + Math.random() * 16;
      },
    };
  }

  function buildP5Bell({ scene, layer, dest, mk }) {
    // 雪原的空旷：一点极低频空气，让钟声有空间感
    const air = mk.noiseSource('brown', { rate: 0.7 });
    const lp = mk.filter('lowpass', 150, 0.6);
    const airGain = mk.gain(0.1);
    air.connect(lp);
    lp.connect(airGain);
    airGain.connect(dest);
    mk.lfo(0.036, 0.03, airGain.gain);

    layer.state.bellAt = ctx.currentTime + 10 + Math.random() * 10;
    return {
      tick(now, until) {
        if (layer.state.bellAt > until) return;
        const t = Math.max(layer.state.bellAt, now + 0.05);
        // 两响一组，敲完留很长的余韵
        playVillageBell(scene, dest, t, 1);
        playVillageBell(scene, dest, t + 3.4, 0.76);
        layer.state.bellAt = t + 34 + Math.random() * 22;
      },
    };
  }

  function buildP5Sleigh({ scene, layer, dest, mk }) {
    const cold = mk.noiseSource('brown', { rate: 0.7 });
    const lp = mk.filter('lowpass', 190, 0.6);
    const g1 = mk.gain(0.15);
    cold.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.05, 0.04, g1.gain);

    const drift = mk.noiseSource('pink', { rate: 0.5 });
    const bp = mk.filter('bandpass', 340, 0.8);
    const g2 = mk.gain(0.03);
    drift.connect(bp);
    bp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.07, 0.012, g2.gain);

    layer.state.stepAt = ctx.currentTime + 5 + Math.random() * 5;
    layer.state.creakAt = ctx.currentTime + 13 + Math.random() * 9;
    return {
      tick(now, until) {
        if (layer.state.stepAt <= until) {
          const t = Math.max(layer.state.stepAt, now + 0.04);
          const steps = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < steps; i++) {
            const w = t + i * (0.55 + Math.random() * 0.2);
            playSnowCrunch(scene, dest, w, 0.8 + Math.random() * 0.4);
            playThump(scene, dest, { when: w, freq: 74, endFreq: 46, gain: 0.03, attack: 0.006, decay: 0.15 });
          }
          layer.state.stepAt = t + 8 + Math.random() * 9;
        }
        if (layer.state.creakAt <= until) {
          const t = Math.max(layer.state.creakAt, now + 0.05);
          // 雪橇木橇板：几段短促的木擦声（比栈桥的空腔吱呀更高更干）
          for (let i = 0; i < 3; i++) {
            playWoodCreak(scene, dest, t + i * (0.22 + Math.random() * 0.1), {
              freq: 980 - i * 90,
              endFreq: 700 - i * 80,
              gain: 0.024,
              attack: 0.012,
              decay: 0.2,
              steps: 2,
              q: 9,
            });
          }
          layer.state.creakAt = t + 10 + Math.random() * 13;
        }
      },
    };
  }

  // ───────────────────────── plate6 黄昏麦田 ─────────────────────────

  function buildP6Wheat({ scene, layer, dest, mk }) {
    // 麦浪：连成一片的高频沙沙，两条支路错开相位，像一垄走到下一垄
    const hiss = mk.noiseSource('white', { rate: 0.65 });
    const bp = mk.filter('bandpass', 3800, 0.6);
    const g1 = mk.gain(0.06);
    hiss.connect(bp);
    bp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.075, 0.02, g1.gain);
    mk.lfo(0.041, 700, bp.frequency);

    const hiss2 = mk.noiseSource('white', { rate: 0.5 });
    const bp2 = mk.filter('bandpass', 5400, 0.8);
    const g2 = mk.gain(0.028);
    hiss2.connect(bp2);
    bp2.connect(g2);
    g2.connect(dest);
    mk.lfo(0.052, 0.012, g2.gain);
    mk.lfo(0.029, 900, bp2.frequency);

    const low = mk.noiseSource('brown', { rate: 0.85 });
    const lp = mk.filter('lowpass', 230, 0.6);
    const g3 = mk.gain(0.1);
    low.connect(lp);
    lp.connect(g3);
    g3.connect(dest);
    mk.lfo(0.038, 0.03, g3.gain);

    layer.state.swishAt = ctx.currentTime + 3.5 + Math.random() * 3;
    return {
      tick(now, until) {
        if (layer.state.swishAt > until) return;
        const t = Math.max(layer.state.swishAt, now + 0.05);
        // 一道风推过去
        playNoiseBurst(scene, dest, {
          color: 'white',
          filterType: 'bandpass',
          freq: 2600,
          q: 0.7,
          gain: 0.022,
          attack: 0.5,
          decay: 1.1,
          when: t,
          endFreq: 5200,
        });
        layer.state.swishAt = t + 7 + Math.random() * 9;
      },
    };
  }

  function buildP6Windmill({ scene, layer, dest, mk }) {
    // 风车的木梁
    const beam = mk.noiseSource('brown', { rate: 0.6 });
    const bp = mk.filter('bandpass', 240, 2.2);
    const g1 = mk.gain(0.07);
    beam.connect(bp);
    bp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.043, 0.022, g1.gain);
    mk.lfo(0.029, 70, bp.frequency);

    const field = mk.noiseSource('pink', { rate: 0.5 });
    const lp = mk.filter('lowpass', 320, 0.6);
    const g2 = mk.gain(0.06);
    field.connect(lp);
    lp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.06, 0.02, g2.gain);

    layer.state.creakAt = ctx.currentTime + 3 + Math.random() * 3;
    layer.state.whooshAt = ctx.currentTime + 6.5 + Math.random() * 5;
    return {
      tick(now, until) {
        if (layer.state.creakAt <= until) {
          const t = Math.max(layer.state.creakAt, now + 0.05);
          // 很慢的一声木梁吱呀
          playWoodCreak(scene, dest, t, {
            freq: 380, endFreq: 210, gain: 0.026, attack: 0.07, decay: 1.0, steps: 3, q: 6,
          });
          layer.state.creakAt = t + 6.5 + Math.random() * 9;
        }
        if (layer.state.whooshAt <= until) {
          const t = Math.max(layer.state.whooshAt, now + 0.05);
          // 叶片扫过空气的一声轻呼
          playNoiseBurst(scene, dest, {
            color: 'pink',
            filterType: 'bandpass',
            freq: 320,
            q: 0.9,
            gain: 0.024,
            attack: 0.42,
            decay: 0.85,
            when: t,
            endFreq: 1250,
          });
          layer.state.whooshAt = t + 8 + Math.random() * 7;
        }
      },
    };
  }

  function buildP6Wind({ scene, layer, dest, mk }) {
    // 旷野的风：低频宽风，周期很长，中间留白
    const gust = mk.noiseSource('pink', { rate: 0.5 });
    const lp = mk.filter('lowpass', 340, 0.6);
    const g1 = mk.gain(0.2);
    gust.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.026, 0.14, g1.gain);
    mk.lfo(0.015, 110, lp.frequency);

    const low = mk.noiseSource('brown', { rate: 0.9 });
    const lp2 = mk.filter('lowpass', 130, 0.7);
    const g2 = mk.gain(0.13);
    low.connect(lp2);
    lp2.connect(g2);
    g2.connect(dest);
    mk.lfo(0.019, 0.05, g2.gain);

    const hiss = mk.noiseSource('white', { rate: 0.55 });
    const bp = mk.filter('bandpass', 720, 0.7);
    const g3 = mk.gain(0.016);
    hiss.connect(bp);
    bp.connect(g3);
    g3.connect(dest);
    mk.lfo(0.034, 0.01, g3.gain);

    layer.state.swellAt = ctx.currentTime + 5.5 + Math.random() * 6;
    return {
      tick(now, until) {
        if (layer.state.swellAt > until) return;
        const t = Math.max(layer.state.swellAt, now + 0.05);
        // 一阵从远处推来的宽风
        playNoiseBurst(scene, dest, {
          color: 'pink',
          filterType: 'lowpass',
          freq: 180,
          q: 0.6,
          gain: 0.065,
          attack: 2.2,
          decay: 3.4,
          when: t,
          endFreq: 620,
        });
        layer.state.swellAt = t + 13 + Math.random() * 12;
      },
    };
  }

  function buildP6Birds({ scene, layer, dest, mk }) {
    // 黄昏的空气
    const dusk = mk.noiseSource('pink', { rate: 0.5 });
    const lp = mk.filter('lowpass', 300, 0.6);
    const g1 = mk.gain(0.07);
    dusk.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.04, 0.018, g1.gain);

    layer.state.callAt = ctx.currentTime + 4 + Math.random() * 4;
    layer.state.flapAt = ctx.currentTime + 6.5 + Math.random() * 5;
    return {
      tick(now, until) {
        if (layer.state.callAt <= until) {
          const t = Math.max(layer.state.callAt, now + 0.05);
          // 高空的一记短促单声（比山间邮局的晨鸟更高、更少、尾巴往下走）
          const base = 2400 + Math.random() * 520;
          playChirp(scene, dest, t, base, base * 0.74, base * 0.56, 0.1 + Math.random() * 0.05, 0.024);
          if (Math.random() < 0.4) {
            playChirp(scene, dest, t + 0.32 + Math.random() * 0.2, base * 1.05, base * 0.76, base * 0.58, 0.09, 0.018);
          }
          layer.state.callAt = t + 8 + Math.random() * 12;
        }
        if (layer.state.flapAt <= until) {
          const t = Math.max(layer.state.flapAt, now + 0.05);
          // 很轻的一串拍翅
          playWingFlap(scene, dest, t, 0.5 + Math.random() * 0.3);
          layer.state.flapAt = t + 9 + Math.random() * 13;
        }
      },
    };
  }

  function buildP6Barn({ scene, layer, dest, mk }) {
    // 暮色底噪
    const dusk = mk.noiseSource('brown', { rate: 0.75 });
    const lp = mk.filter('lowpass', 170, 0.65);
    const g1 = mk.gain(0.2);
    dusk.connect(lp);
    lp.connect(g1);
    g1.connect(dest);
    mk.lfo(0.055, 0.05, g1.gain);

    const hollow = mk.noiseSource('pink', { rate: 0.5 });
    const bp = mk.filter('bandpass', 180, 1.6);
    const g2 = mk.gain(0.045);
    hollow.connect(bp);
    bp.connect(g2);
    g2.connect(dest);
    mk.lfo(0.033, 0.016, g2.gain);

    layer.state.doorAt = ctx.currentTime + 9 + Math.random() * 9;
    return {
      tick(now, until) {
        if (layer.state.doorAt > until) return;
        const t = Math.max(layer.state.doorAt, now + 0.05);
        // 谷仓木门：一声低而长的门轴吱呀，末尾一记闷响
        playWoodCreak(scene, dest, t, {
          freq: 210, endFreq: 105, gain: 0.038, attack: 0.28, decay: 1.5, steps: 4, q: 7,
        });
        playThump(scene, dest, { when: t + 1.35, freq: 96, endFreq: 54, gain: 0.05, attack: 0.006, decay: 0.3 });
        layer.state.doorAt = t + 13 + Math.random() * 14;
      },
    };
  }

  const BUILDERS = {
    // 顺序与 PLATE_INFO 一致：奶油 / 鼠尾草 / 雾蓝 / 朱砂 / 墨
    plate1: [buildP1Chimes, buildP1Leaves, buildP1Tide, buildP1Ferry, buildP1Crowd],
    plate2: [buildP2Birds, buildP2Train, buildP2ValleyWind, buildP2Postmark, buildP2Cabin],
    plate3: [buildP3TramBell, buildP3Crickets, buildP3Rails, buildP3Clock, buildP3River],
    plate4: [buildP4Pages, buildP4Reeds, buildP4Lake, buildP4Heron, buildP4Dock],
    plate5: [buildP5Hearth, buildP5Pines, buildP5SnowWind, buildP5Bell, buildP5Sleigh],
    plate6: [buildP6Wheat, buildP6Windmill, buildP6Wind, buildP6Birds, buildP6Barn],
  };

  // ───────────────────────── 场景 / 总线生命周期 ─────────────────────────

  function layerTarget(layer) {
    let mul = 1;
    if (focus !== null) mul = layer.index === focus ? FOCUS_BOOST : FOCUS_DUCK;
    return layer.def.level * mul;
  }

  function buildMaster() {
    const now = ctx.currentTime;
    master = ctx.createGain();
    master.gain.setValueAtTime(EPS, now);
    master.gain.linearRampToValueAtTime(muted ? 0 : MASTER_VOLUME, now + START_FADE);

    masterTone = ctx.createBiquadFilter();
    masterTone.type = 'highshelf';
    masterTone.frequency.value = 5200;
    masterTone.gain.value = -4;

    masterLimiter = ctx.createDynamicsCompressor();
    masterLimiter.threshold.value = -14;
    masterLimiter.knee.value = 16;
    masterLimiter.ratio.value = 6;
    masterLimiter.attack.value = 0.006;
    masterLimiter.release.value = 0.28;

    sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime(SFX_BUS_GAIN, now);

    master.connect(masterTone);
    masterTone.connect(masterLimiter);
    masterLimiter.connect(ctx.destination);
    sfxBus.connect(master);
  }

  function teardownMaster() {
    if (sfxBus) {
      try {
        sfxBus.disconnect();
      } catch (_) {
        /* 忽略 */
      }
      sfxBus = null;
    }
    if (master) {
      try {
        master.disconnect();
      } catch (_) {
        /* 忽略 */
      }
      master = null;
    }
    if (masterTone) {
      try {
        masterTone.disconnect();
      } catch (_) {
        /* 忽略 */
      }
      masterTone = null;
    }
    if (masterLimiter) {
      try {
        masterLimiter.disconnect();
      } catch (_) {
        /* 忽略 */
      }
      masterLimiter = null;
    }
  }

  function killOneShots() {
    for (const s of Array.from(oneShotSources)) {
      try {
        s.stop();
      } catch (_) {
        /* 忽略 */
      }
    }
    oneShotSources.clear();
  }

  function destroyScene(scene) {
    if (!scene || scene.disposed) return;
    scene.disposed = true;
    for (const s of Array.from(scene.sources)) {
      try {
        s.stop();
      } catch (_) {
        /* 忽略 */
      }
    }
    for (const n of Array.from(scene.nodes)) {
      try {
        n.disconnect();
      } catch (_) {
        /* 忽略 */
      }
    }
    scene.sources.clear();
    scene.nodes.clear();
    scene.layers.length = 0;
  }

  function killScene() {
    sceneToken++;
    transitionToken = 0;
    if (currentScene) {
      destroyScene(currentScene);
      currentScene = null;
    }
  }

  function buildScene(slug, count, fadeIn) {
    const info = PLATE_INFO[slug];
    const builders = BUILDERS[slug];
    const now = ctx.currentTime;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(EPS, now);
    bus.gain.linearRampToValueAtTime(1, now + fadeIn);
    bus.connect(master);

    const scene = {
      slug,
      bus,
      layers: [],
      sources: new Set(),
      nodes: new Set([bus]),
      disposed: false,
      tick: null,
    };
    const mk = makeSceneKit(scene);

    for (let i = 0; i < count; i++) {
      const def = info.layers[i];
      const layerGain = ctx.createGain();
      layerGain.gain.setValueAtTime(EPS, now);
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(def.pan, now);
      layerGain.connect(panner);
      panner.connect(bus);
      scene.nodes.add(layerGain);
      scene.nodes.add(panner);

      const layer = { index: i, def, gain: layerGain, panner, state: {}, tick: null };
      scene.layers.push(layer);

      const built = builders[i]({ scene, layer, dest: layerGain, mk });
      if (built && typeof built.tick === 'function') layer.tick = built.tick;

      const target = layerTarget(layer);
      const startAt = now + 0.05 + i * 0.07;
      layerGain.gain.setValueAtTime(EPS, now);
      layerGain.gain.setValueAtTime(EPS, startAt);
      layerGain.gain.linearRampToValueAtTime(target, startAt + 0.85);
    }

    scene.tick = (nowT, until) => {
      for (const layer of scene.layers) {
        if (!layer.tick) continue;
        try {
          layer.tick(nowT, until);
        } catch (err) {
          console.warn('[audio] layer tick failed:', layer.def.id, err);
        }
      }
    };
    return scene;
  }

  function stopScheduler() {
    if (schedulerId !== null) {
      clearInterval(schedulerId);
      schedulerId = null;
    }
  }

  function startScheduler() {
    stopScheduler();
    const run = () => {
      if (phase !== 'running' || !ctx || !currentScene || ctx.state !== 'running') return;
      try {
        const now = ctx.currentTime;
        currentScene.tick(now, now + LOOKAHEAD);
      } catch (err) {
        console.warn('[audio] scheduler failed:', err);
      }
    };
    schedulerId = setInterval(run, SCHEDULER_MS);
    run();
  }

  async function doStart() {
    const token = ++lifecycleToken;
    phase = 'starting';
    stopScheduler();
    killOneShots();
    killScene();

    if (!ensureContext()) {
      if (token === lifecycleToken) phase = 'stopped';
      throw new Error('Web Audio API 不可用');
    }
    try {
      if (ctx.state !== 'running') await ctx.resume();
    } catch (_) {
      /* 浏览器可能因缺少手势拒绝恢复，下面统一检查状态 */
    }
    if (token !== lifecycleToken) return false;
    if (ctx.state !== 'running') {
      if (token === lifecycleToken) {
        teardownMaster();
        phase = 'stopped';
      }
      throw new Error('AudioContext 未能启动（可能被浏览器自动播放策略拦截）');
    }

    teardownMaster();
    buildMaster();
    const scene = buildScene(desiredPlate, layerCount, SCENE_FADE_IN);
    currentScene = scene;
    phase = 'running';
    startScheduler();
    return true;
  }

  // ───────────────────────── 公开 API ─────────────────────────

  /**
   * 创建/恢复 AudioContext 并淡入。请在用户手势后调用。
   * 成功 resolve(true)；不支持或被自动播放策略拦截时 reject(Error)；被 stop 打断 resolve(false)。
   */
  function start() {
    if (phase === 'running') {
      if (!ctx) return Promise.reject(new Error('AudioContext 不可用'));
      if (ctx.state === 'running') return Promise.resolve(true);
      if (startPromise) return startPromise;
      const p = (async () => {
        try {
          await ctx.resume();
        } catch (_) {
          /* 下面统一检查状态 */
        }
        if (ctx && ctx.state === 'running') {
          startScheduler();
          return true;
        }
        throw new Error('AudioContext 未能恢复（可能被浏览器自动播放策略拦截）');
      })().finally(() => {
        if (startPromise === p) startPromise = null;
      });
      startPromise = p;
      return p;
    }
    if (phase === 'starting' && startPromise) return startPromise;
    const p = doStart().finally(() => {
      if (startPromise === p) startPromise = null;
    });
    startPromise = p;
    return p;
  }

  /** 淡出总音量、释放场景节点并暂停 AudioContext。返回 Promise<boolean>。 */
  async function stop() {
    if (phase === 'stopped') return true;
    const token = ++lifecycleToken;
    phase = 'stopping';
    stopScheduler();

    if (ctx && master) {
      smoothParam(master.gain, 0, STOP_FADE, ctx.currentTime);
      if (ctx.state === 'running') await wait(STOP_FADE * 1000 + 60);
    }
    if (token !== lifecycleToken) return false;

    killOneShots();
    killScene();
    teardownMaster();
    phase = 'stopped';
    if (ctx && ctx.state === 'running') {
      try {
        await ctx.suspend();
      } catch (_) {
        /* 忽略 */
      }
    }
    return true;
  }

  /**
   * 切换画作声景。先淡出旧场景，再淡入新场景。
   * @param {string} slug 'plate1' … 'plate6'（也接受 '1' 等简写）
   * @param {number} [count] 生效声层数 1–5，省略时按 5 层
   * @returns {Promise<boolean>}
   */
  function setPlate(slug, count) {
    const nextSlug = normalizeSlug(slug);
    if (!nextSlug) return Promise.resolve(false);
    const nextCount = normalizeLayerCount(count);
    desiredPlate = nextSlug;
    layerCount = nextCount;
    if (focus !== null && focus >= layerCount) focus = null;

    if (phase !== 'running' || !ctx || !currentScene) return Promise.resolve(true);
    // 已在播放同一画作与层数，且没有进行中的过渡：无需先淡出再淡入
    if (
      transitionToken === 0 &&
      currentScene.slug === desiredPlate &&
      currentScene.layers.length === layerCount
    ) {
      return Promise.resolve(true);
    }

    const myToken = ++sceneToken;
    transitionToken = myToken;
    const myLifecycle = lifecycleToken;
    return (async () => {
      const oldScene = currentScene;
      if (oldScene) {
        smoothParam(oldScene.bus.gain, 0, SCENE_FADE_OUT, ctx.currentTime);
        await wait(SCENE_FADE_OUT * 1000 + 50);
        if (myToken !== sceneToken || myLifecycle !== lifecycleToken || phase !== 'running' || !ctx) {
          if (transitionToken === myToken) transitionToken = 0;
          return false;
        }
        if (currentScene === oldScene) currentScene = null;
        destroyScene(oldScene);
      }
      try {
        if (myToken !== sceneToken || myLifecycle !== lifecycleToken || phase !== 'running' || !ctx) {
          return false;
        }
        const scene = buildScene(desiredPlate, layerCount, SCENE_FADE_IN);
        currentScene = scene;
        return true;
      } catch (err) {
        console.warn('[audio] build scene failed:', err);
        return false;
      } finally {
        if (transitionToken === myToken) transitionToken = 0;
      }
    })();
  }

  /**
   * 聚焦某块印版对应的声层：该层略提升，其它层压低；传 null 恢复全混音。
   * @param {number|null} inkIndex 0..layerCount-1
   * @returns {number|null} 归一化后的 focus
   */
  function setFocus(inkIndex) {
    let next = null;
    if (inkIndex !== null && inkIndex !== undefined) {
      const n = Number(inkIndex);
      if (Number.isInteger(n) && n >= 0 && n < layerCount) next = n;
    }
    focus = next;
    if (phase === 'running' && ctx && currentScene) {
      const now = ctx.currentTime;
      for (const layer of currentScene.layers) {
        smoothParam(layer.gain.gain, layerTarget(layer), 0.28, now);
      }
    }
    return focus;
  }

  /** 静音 / 取消静音（保留当前播放状态）。 */
  function setMuted(value) {
    muted = !!value;
    if (phase === 'running' && ctx && master) {
      smoothParam(master.gain, muted ? 0 : MASTER_VOLUME, 0.18, ctx.currentTime);
    }
    return muted;
  }

  /**
   * 触发一次性点缀音效：'stamp' 盖印 | 'snap' 归位 | 'whoosh' 翻页。
   * @returns {boolean} 是否已排程（未运行、静音或未知名称返回 false）
   */
  function trigger(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!SFX_NAMES.includes(key)) return false;
    if (phase !== 'running' || !ctx || !sfxBus || muted) return false;
    const t = ctx.currentTime + 0.015;
    const tracker = { sources: oneShotSources };
    if (key === 'stamp') {
      playStamp(tracker, sfxBus, t, 1);
      return true;
    }
    if (key === 'snap') {
      playSnap(tracker, sfxBus, t);
      return true;
    }
    if (key === 'whoosh') {
      playWhoosh(tracker, sfxBus, t);
      return true;
    }
    return false;
  }

  /** 返回当前引擎状态快照（纯数据，不会启动音频）。 */
  function getState() {
    const info = PLATE_INFO[desiredPlate];
    const layers = currentScene
      ? currentScene.layers.map((layer) => ({
          index: layer.index,
          id: layer.def.id,
          name: layer.def.name,
          color: layer.def.color,
          description: layer.def.description,
          pan: layer.def.pan,
          targetGain: round4(layerTarget(layer)),
          gain: round4(layer.gain.gain.value),
        }))
      : info.layers.slice(0, layerCount).map((def, i) => ({
          index: i,
          id: def.id,
          name: def.name,
          color: def.color,
          description: def.description,
          pan: def.pan,
          targetGain: round4(
            focus === null ? def.level : i === focus ? def.level * FOCUS_BOOST : def.level * FOCUS_DUCK
          ),
          gain: 0,
        }));

    return {
      supported: !!(globalThis.AudioContext || globalThis.webkitAudioContext),
      started: phase === 'running',
      running: phase === 'running',
      phase,
      contextState: ctx ? ctx.state : 'none',
      plate: desiredPlate,
      title: info.title,
      layerCount,
      focus,
      muted,
      masterVolume: MASTER_VOLUME,
      masterGain: master ? round4(master.gain.value) : 0,
      sceneActive: !!currentScene,
      activeSfx: oneShotSources.size,
      layers,
    };
  }

  return {
    start,
    stop,
    setPlate,
    setFocus,
    setMuted,
    trigger,
    getState,
  };
}

export default createAudioEngine;
