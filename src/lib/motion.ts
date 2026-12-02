import { FADE_MS, photoDwell, seeded, type PhotoTiming, type Slide } from './movie';

/* 写真の動き（ケン・バーンズ効果）：枠の中の写真だけを、表示時間の最初から最後まで一定の速さで、ゆっくり寄る／引く。
 * 再生画面と動画の書き出しで、同じ計算を使う（「その写真の表示時間のうち、今どの割合か」から倍率を出す）。 */

export type MotionKind = 'in' | 'out' | 'none';
export type MotionMode = 'gentle' | 'still';

export interface Motion {
  kind: MotionKind;
  /** いちばん大きいときの倍率から 1 を引いた量（例：0.05 → 1.05倍） */
  amp: number;
}

export const NO_MOTION: Motion = { kind: 'none', amp: 0 };

/** iPhone の「視差効果を減らす」がオンか */
export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 実際に使う動き（「視差効果を減らす」がオンなら、いつも動かさない） */
export const effectiveMotion = (mode: MotionMode): MotionMode => (prefersReducedMotion() ? 'still' : mode);

/** 表示時間（写真と次の写真の間隔）に合わせた、動きの大きさ */
function ampFor(intervalMs: number): number {
  const sec = intervalMs / 1000;
  if (sec <= 3.5) return 0.015; // 短いときは、ほんの少しだけ
  if (sec <= 5.5) return 0.03;
  if (sec < 10) return 0.055;
  return 0.08; // 長いときだけ、1.08倍くらいまで
}

/**
 * 再生を始めるときに、全部の写真の動きを決めておく（写真ごとに毎回同じ）。
 * 寄る4割・引く3割・動かさない3割。同じ動きが3回続かないようにする。字幕が長い写真は控えめに。動画は動かさない。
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
    const r = seeded(`motion-${s.key}`)();
    let kind: MotionKind = r < 0.4 ? 'in' : r < 0.7 ? 'out' : 'none';
    // 同じ動きが3回続かないように
    if (kind === last && run >= 2) kind = kind === 'in' ? 'out' : 'in';
    run = kind === last ? run + 1 : 1;
    last = kind;
    let amp = kind === 'none' ? 0 : ampFor(photoDwell(s, pt) - FADE_MS);
    if ([...s.comment].length > 40) amp *= 0.5; // 字幕が長い写真は、読みやすいよう控えめに
    plan.set(s.key, { kind, amp });
  }
  return plan;
}

/**
 * 倍率：progress（その写真の表示時間のうち、今の割合 0〜1）から、一定の速さで。
 * 寄る：1 → 1+amp、引く：1+amp → 1
 */
export function zoomAt(m: Motion | undefined, progress: number): number {
  if (!m || m.kind === 'none' || !m.amp) return 1;
  const p = Math.min(1, Math.max(0, progress));
  return m.kind === 'in' ? 1 + m.amp * p : 1 + m.amp * (1 - p);
}
