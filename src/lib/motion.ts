import { FADE_MS, photoDwell, seeded, type PhotoTiming, type Slide } from './movie';

/* 写真の動き（ケン・バーンズ効果）：枠の中の写真だけを、表示時間の最初から最後まで一定の速さで、ゆっくり寄る／引く。
 * 再生画面と動画の書き出しで、同じ計算を使う（「その写真の表示時間のうち、今どの割合か」から倍率を出す）。 */

export type MotionKind = 'in' | 'out' | 'none';
export type MotionMode = 'gentle' | 'still';

export interface Motion {
  kind: MotionKind;
  /** いちばん大きいときの倍率から 1 を引いた量（例：0.1 → 1.1倍） */
  amp: number;
  /** ゆっくり斜めに流れる向き（-1〜1）。0 なら流れない */
  panX: number;
  panY: number;
}

export const NO_MOTION: Motion = { kind: 'none', amp: 0, panX: 0, panY: 0 };

/** 斜めに流れる量の上限（写真の幅に対する割合） */
const PAN_MAX = 0.05;

/** iPhone の「視差効果を減らす」がオンか */
export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 実際に使う動き（「視差効果を減らす」がオンなら、いつも動かさない） */
export const effectiveMotion = (mode: MotionMode): MotionMode => (prefersReducedMotion() ? 'still' : mode);

/** 表示時間（写真と次の写真の間隔）に合わせた、動きの大きさ */
function ampFor(intervalMs: number): number {
  const sec = intervalMs / 1000;
  if (sec <= 3.5) return 0.06; // 短いときは控えめに
  if (sec <= 5.5) return 0.08;
  if (sec < 10) return 0.1;
  if (sec < 14) return 0.12;
  return 0.15; // 長いときは、1.15倍くらいまで
}

/**
 * 再生を始めるときに、全部の写真の動きを決めておく（写真ごとに毎回同じ）。
 * 寄る4割5分・引く3割5分・動かさない2割。同じ動きが3回続かないようにする。字幕が長い写真は控えめに。動画は動かさない。
 * 動く写真の半分くらいは、ゆっくり斜めにも流れる（写真の幅の5%以内）。
 */
export function planMotions(slides: Slide[], pt: PhotoTiming, mode: MotionMode): Map<string, Motion> {
  const plan = new Map<string, Motion>();
  let last: MotionKind | null = null;
  let run = 0;
  for (const s of slides) {
    if (mode === 'still' || s.media?.kind !== 'photo') {
      plan.set(s.key, NO_MOTION);
      continue;
    }
    const rnd = seeded(`motion-${s.key}`);
    const r = rnd();
    let kind: MotionKind = r < 0.45 ? 'in' : r < 0.8 ? 'out' : 'none';
    // 同じ動きが3回続かないように
    if (kind === last && run >= 2) kind = kind === 'in' ? 'out' : 'in';
    run = kind === last ? run + 1 : 1;
    last = kind;
    let amp = kind === 'none' ? 0 : ampFor(photoDwell(s, pt) - FADE_MS);
    if ([...s.comment].length > 40) amp *= 0.5; // 字幕が長い写真は、読みやすいよう控えめに
    // 斜めに流れる向き（半分くらいの写真だけ）
    let panX = 0;
    let panY = 0;
    if (kind !== 'none' && rnd() < 0.5) {
      const a = rnd() * Math.PI * 2;
      panX = Math.cos(a);
      panY = Math.sin(a) * 0.7;
    }
    plan.set(s.key, { kind, amp, panX, panY });
  }
  return plan;
}

/** ゆるやかに加速して、ゆるやかに減速する曲線（なめらかな ease-in-out） */
const easeInOut = (p: number) => p * p * (3 - 2 * p);

export interface Frame {
  /** 倍率（1 以上） */
  zoom: number;
  /** 写真をずらす量（枠の幅に対する割合）。拡大でできた余白の中だけで動くので、枠のふちが見えることはない */
  ox: number;
  oy: number;
}

/**
 * progress（その写真の表示時間のうち、今の割合 0〜1。フェードインの始まりが 0、フェードアウトの終わりが 1）から、
 * そのときの倍率とずれを出す。最初から最後まで止まらず、始めと終わりはゆるやかに。
 * 寄る：1 → 1+amp、引く：1+amp → 1
 */
export function frameAt(m: Motion | undefined, progress: number): Frame {
  if (!m || m.kind === 'none' || !m.amp) return { zoom: 1, ox: 0, oy: 0 };
  const e = easeInOut(Math.min(1, Math.max(0, progress)));
  const zoom = m.kind === 'in' ? 1 + m.amp * e : 1 + m.amp * (1 - e);
  // 斜めの流れは、拡大でできた余白（(zoom-1)/2）の中だけで動かす
  const room = (zoom - 1) / 2;
  const k = Math.min(PAN_MAX, room * 0.9);
  const t = e * 2 - 1; // -1 → 1 へ流れる
  return { zoom, ox: m.panX * k * t, oy: m.panY * k * t };
}

/** 倍率だけ（前の版との互換） */
export const zoomAt = (m: Motion | undefined, progress: number) => frameAt(m, progress).zoom;
