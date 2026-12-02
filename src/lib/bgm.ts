import { db } from '../data/db';
import { loadFile } from '../data/repository';
import { loadTrack, SAMPLE_RATE, type BgmChoice } from './music';

/* BGMの音源を用意し、再生画面で鳴らす */

export const CUSTOM_BGM_ID = 'bgm:custom';
/** BGMの音量（動画の音より少し控えめ） */
export const BGM_VOLUME = 0.75;
/** 音のある動画を流している間の BGM の音量（元の何倍か） */
export const DUCK = 0.3;

/** 自分の音楽ファイルを、この端末の中に保存する */
export async function saveCustomBgm(file: File): Promise<void> {
  // 読めるかどうか先に確かめる（読めない形式なら保存しない）
  const data = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  await ctx.decodeAudioData(data.slice(0));
  await db.files.put({ id: CUSTOM_BGM_ID, data, type: file.type || 'audio/mpeg' });
}

/** 曲の終わりと次の始まりを重ねる長さ（秒）。走馬灯が曲より長いときに使う */
export const XFADE = 3;
/** 走馬灯の終わりで、曲を小さくしていく長さ（秒） */
export const END_FADE = 5;

/** くり返しの1回分：走馬灯の何秒目に曲の頭から鳴り始め、何秒目に終わるか */
export interface BgmSegment {
  start: number;
  end: number;
  first: boolean;
}

/** 曲（長さ dur 秒）を、total 秒のあいだ、終わりと始まりを XFADE 秒重ねながらくり返す並び */
export function bgmSegments(dur: number, total: number): BgmSegment[] {
  const step = dur > XFADE * 3 ? dur - XFADE : dur; // とても短い曲は重ねない
  const out: BgmSegment[] = [];
  for (let s = 0; s < total || out.length === 0; s += step) out.push({ start: s, end: s + dur, first: s === 0 });
  return out;
}

/** 重ねている間の音量（片方が小さくなり、もう片方が大きくなる。足しても音の大きさが落ちにくい曲線） */
const rise = (x: number) => Math.sin((Math.min(1, Math.max(0, x)) * Math.PI) / 2);

/** くり返しの1回分の、時刻 t（秒）での音量（0〜1）。hasNext：次の回と重なるか */
export function segmentGain(seg: BgmSegment, t: number, hasNext: boolean): number {
  let g = 1;
  if (!seg.first) g *= rise((t - seg.start) / XFADE);
  if (hasNext) g *= rise((seg.end - t) / XFADE);
  return g;
}

/** 重ねるところの音量の変化（Web Audio に渡す形） */
function fadeCurve(up: boolean, n = 64) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = rise(up ? i / (n - 1) : 1 - i / (n - 1));
  return c;
}

/** BGM の音（くり返して使う）。なしのときは null */
export async function bgmBuffer(choice: BgmChoice, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  if (choice === 'none') return null;
  if (choice === 'custom') {
    const blob = await loadFile(CUSTOM_BGM_ID);
    if (!blob) return null;
    return ctx.decodeAudioData(await blob.arrayBuffer());
  }
  return loadTrack(choice, ctx);
}

/**
 * iPhone の消音スイッチ（マナーモード）対策。
 * アプリが作った音（Web Audio）は消音スイッチで消えてしまうが、
 * 普通の音声プレーヤー（<audio>）で音を流している間は「音楽の再生」扱いになり、消音スイッチ中でも聞こえる。
 * そこで、タップしたその場で「無音の音声」をくり返し流しておく。
 */
let keepAlive: HTMLAudioElement | null = null;
let keepAliveUsers = 0;

function silentWavUrl(): string {
  const rate = 8000;
  const n = rate / 2; // 0.5秒
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
}

/** タップしたその場で呼ぶ：音が出るように準備する */
export function unlockAudioOutput() {
  preferPlaybackAudio();
  try {
    if (!keepAlive) {
      keepAlive = new Audio(silentWavUrl());
      keepAlive.loop = true;
      keepAlive.setAttribute('playsinline', '');
      keepAlive.preload = 'auto';
    }
    keepAliveUsers++;
    void keepAlive.play().catch(() => {});
  } catch {
    /* 音声プレーヤーが使えない環境 */
  }
}

export function releaseAudioOutput() {
  keepAliveUsers = Math.max(0, keepAliveUsers - 1);
  if (keepAliveUsers === 0) keepAlive?.pause();
}

/** iPhone のマナーモード（消音スイッチ）中でも音が出るようにお願いする（対応している iOS のみ） */
export function preferPlaybackAudio() {
  const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (s) {
    try {
      s.type = 'playback';
    } catch {
      /* 非対応 */
    }
  }
}

/** 動画を実時間で録画するときに、音を流すための AudioContext（ボタンを押したその場で呼ぶ） */
export function createExportAudioContext(): AudioContext | undefined {
  try {
    unlockAudioOutput();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC({ sampleRate: SAMPLE_RATE });
    void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return undefined;
  }
}

/**
 * 再生画面の BGM。
 * iPhone では、ボタンを押したその場で音を「起こす」必要があるので、
 * new したらすぐ（同じタップの中で）unlock() を呼ぶ。
 */
export class BgmPlayer {
  private ctx: AudioContext;
  private gain: GainNode;
  /** 鳴らしている（鳴らす予定の）くり返しの回 */
  private sources: { src: AudioBufferSourceNode; g: GainNode; start: number }[] = [];
  private buf?: AudioBuffer;
  private timer?: ReturnType<typeof setInterval>;
  /** 動画の音（BGM とは別の音量） */
  private clipGain: GainNode;
  private clip?: AudioBufferSourceNode;
  private muted = false;
  private ducked = false;
  private stopped = false;

  /** 最後に失敗した理由（画面に出す用） */
  lastError = '';

  constructor() {
    unlockAudioOutput();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(this.ctx.destination);
    this.clipGain = this.ctx.createGain();
    this.clipGain.connect(this.ctx.destination);
  }

  unlock() {
    void this.ctx.resume().catch(() => {});
  }

  private stopSources() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    for (const x of this.sources) {
      try {
        x.src.stop();
      } catch {
        /* 止まっている */
      }
    }
    this.sources = [];
  }

  /** くり返しの1回分を、時刻 at（AudioContext の時計）から鳴らす。first 以外は XFADE 秒かけて大きくなる */
  private startSegment(at: number, first: boolean) {
    const buf = this.buf!;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    if (first) g.gain.value = 1;
    else {
      g.gain.setValueAtTime(0, at);
      g.gain.setValueCurveAtTime(fadeCurve(true), at, XFADE);
    }
    src.connect(g).connect(this.gain);
    src.start(at);
    this.sources.push({ src, g, start: at });
    src.onended = () => (this.sources = this.sources.filter((x) => x.src !== src));
  }

  /** 次の回を前もって予約する（曲の終わりの XFADE 秒前から重ねる）。一時停止中は時計も止まるので、ずれない */
  private scheduleAhead() {
    const buf = this.buf;
    const last = this.sources[this.sources.length - 1];
    if (!buf || !last || this.stopped) return;
    if (buf.duration <= XFADE * 3) return; // とても短い曲：下の loop で流している
    const nextAt = last.start + buf.duration - XFADE;
    if (nextAt - this.ctx.currentTime > 15) return;
    last.g.gain.setValueCurveAtTime(fadeCurve(false), nextAt, XFADE);
    this.startSegment(nextAt, false);
  }

  /** 曲を最初から流す。曲より長いときは、終わりと始まりを XFADE 秒重ねてくり返す */
  async play(choice: BgmChoice): Promise<boolean> {
    this.stopSources();
    let buf: AudioBuffer | null = null;
    try {
      buf = await bgmBuffer(choice, this.ctx);
      if (!buf) this.lastError = choice === 'custom' ? '自分の曲が見つかりません' : '曲がありません';
    } catch (e) {
      this.lastError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
    if (!buf || this.stopped) return false;
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
    this.stopSources();
    this.buf = buf;
    const now = this.ctx.currentTime + 0.05;
    // 曲の頭のフェードインは音源に入っているので、ここでは足さない
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.level(), now);
    if (buf.duration <= XFADE * 3) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      src.connect(g).connect(this.gain);
      src.start(now);
      this.sources.push({ src, g, start: now });
      return true;
    }
    this.startSegment(now, true);
    this.timer = setInterval(() => this.scheduleAhead(), 1000);
    return true;
  }

  private level() {
    return this.muted ? 0 : BGM_VOLUME * (this.ducked ? DUCK : 1);
  }

  private apply(sec = 0.4) {
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(this.level(), now, sec / 3);
  }

  pause() {
    void this.ctx.suspend().catch(() => {});
  }
  resume() {
    void this.ctx.resume().catch(() => {});
  }
  setMuted(m: boolean) {
    this.muted = m;
    this.apply(0.2);
    this.clipGain.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  /**
   * 動画の音を、offset 秒の位置から鳴らす。
   * iPhone は、タップの直後でないと動画の音を自動で出せない（消音になる）。
   * そこで動画は消音で再生し、音だけを「はじめる」のタップで起こしておいたこの音の出口で鳴らす。
   * 一時停止（pause）すると、音も同じところで止まり、再開すると続きから鳴る。
   */
  playClip(buf: AudioBuffer, offset: number) {
    this.stopClip();
    if (offset >= buf.duration) return;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.clipGain);
    src.start(this.ctx.currentTime, Math.max(0, offset));
    this.clip = src;
  }
  stopClip() {
    try {
      this.clip?.stop();
    } catch {
      /* 止まっている */
    }
    this.clip = undefined;
  }
  /** 音のある動画の間は BGM を小さく */
  duck(on: boolean) {
    if (this.ducked === on) return;
    this.ducked = on;
    this.apply(0.6);
  }
  /** だんだん小さくして止める（走馬灯の終わり：曲の途中でも END_FADE 秒かけて） */
  fadeOut(sec = END_FADE) {
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(0, now + sec);
  }
  /** 音が鳴る状態か（画面に出す用） */
  get state() {
    return this.ctx.state;
  }

  dispose() {
    if (!this.stopped) releaseAudioOutput();
    this.stopped = true;
    this.stopSources();
    this.stopClip();
    void this.ctx.close().catch(() => {});
  }
}
