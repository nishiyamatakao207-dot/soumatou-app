import type { Slide } from './movie';
import { seeded } from './movie';
import type { Palette } from './palette';
import type { Season } from './season';

/* 季節の光：走馬灯の主役は星（写真の色の光の粒）。季節の粒は「ときどき・少しだけ」、星と同じぼんやりした光で添える。
 *
 * どの季節にするかは、日付だけで決めない：
 *  ① タグや気持ちの言葉（雪・スキー → 雪、桜・お花見 → 桜、紅葉 → 紅葉、海・花火・夏 → ほたるの光）
 *  ② 写真の色と合わないときは出さない（白・青っぽい写真に紅葉、オレンジっぽい写真に雪 など）
 *  ③ 言葉がないときは撮影月で決めるが、季節感の強い時期だけ
 *     （3月下旬〜4月：桜、7〜8月：ほたる、11月：紅葉、12〜2月：雪）。それ以外は出さない
 *  迷ったら出さない（星だけ）。 */

export type Accent = 'sakura' | 'firefly' | 'koyo' | 'snow';
/** 設定：おまかせ／星だけ／季節たっぷり */
export type SeasonMode = 'auto' | 'stars' | 'rich';

export const SEASON_MODE_OPTIONS: { value: SeasonMode; label: string; note: string }[] = [
  { value: 'auto', label: 'おまかせ（おすすめ）', note: '写真の言葉・色・撮影した時期から判断して、ときどき（写真3〜5枚に1回くらい）季節の光を少しだけ添えます' },
  { value: 'stars', label: '星だけ', note: '季節の光は出さず、写真の色の星（光の粒）だけにします' },
  { value: 'rich', label: '季節たっぷり', note: '季節の光を毎回添えます' },
];

/** それぞれの光の色（星と同じ、ぼんやりした光の粒にする） */
export const ACCENT_COLORS: Record<Accent, string[]> = {
  sakura: ['#ffc2d6', '#ffd6e4', '#f7a8c6'],
  firefly: ['#d8ff8a', '#eaffa0', '#fff3a0'],
  koyo: ['#f29a52', '#e8743f', '#f5b45a'],
  snow: ['#ffffff', '#eef5ff', '#dfeaff'],
};

/** 背景にうっすら重ねる季節の色に使う季節 */
export const ACCENT_SEASON: Record<Accent, Season> = { sakura: 'spring', firefly: 'summer', koyo: 'autumn', snow: 'winter' };

/** 季節を表す言葉（タグ・気持ちの言葉から探す） */
const WORDS: [Accent, string[]][] = [
  ['snow', ['雪', 'ゆき', 'スキー', 'スノー', 'そり', '雪だるま', 'かまくら']],
  ['sakura', ['桜', 'さくら', 'サクラ', 'お花見', '花見']],
  ['koyo', ['紅葉', 'もみじ', 'こうよう', '落ち葉', 'いちょう', '銀杏', '秋']],
  ['firefly', ['花火', 'はなび', '海', '夏', 'ほたる', '蛍', '夏祭り', 'プール', '七夕', 'キャンプ', 'かき氷']],
];

function fromWords(text: string): Accent | null {
  // 先に出てくる言葉を優先する（「雪の日に見た紅葉」は雪）
  let best: { a: Accent; at: number } | null = null;
  for (const [a, words] of WORDS) {
    for (const w of words) {
      const at = text.indexOf(w);
      if (at >= 0 && (!best || at < best.at)) best = { a, at };
    }
  }
  return best?.a ?? null;
}

/** 撮影月から：季節感の強い時期だけ（それ以外は null） */
function fromDate(ms: number): Accent | null {
  const d = new Date(ms);
  const m = d.getMonth() + 1;
  if ((m === 3 && d.getDate() >= 20) || m === 4) return 'sakura';
  if (m === 7 || m === 8) return 'firefly';
  if (m === 11) return 'koyo';
  if (m === 12 || m <= 2) return 'snow';
  return null;
}

/** 'rgb(r,g,b)' → 色相（0〜360）・彩度・明るさ（0〜1） */
function hsl(color: string): { h: number; s: number; l: number } | null {
  const m = color.match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const [r, g, b] = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/** 写真の色と合うか（合わない組み合わせだけ止める。わからないときは合うとみなす） */
function fitsColor(a: Accent, pal?: Palette): boolean {
  if (!pal) return true;
  const c = hsl(pal.glow1);
  if (!c) return true;
  const cool = (c.h >= 170 && c.h <= 260 && c.s > 0.15) || (c.l > 0.82 && c.s < 0.2); // 青っぽい・白っぽい
  const warm = (c.h <= 45 || c.h >= 340) && c.s > 0.35 && c.l < 0.8; // オレンジ・赤っぽい
  const green = c.h >= 75 && c.h <= 160 && c.s > 0.3;
  if (a === 'koyo') return !cool;
  if (a === 'snow') return !warm && !green;
  if (a === 'sakura') return !(c.h >= 20 && c.h <= 50 && c.s > 0.5); // 強いオレンジ（夕焼け・紅葉）には合わない
  return true;
}

/**
 * この写真の季節（言葉 → 撮影月の順。写真の色と合わなければ null）。
 * 背景にうっすら重ねる季節の色にも使う（迷ったら重ねない）。
 */
export function accentFor(slide: Slide, pal: Palette | undefined, mode: SeasonMode): Accent | null {
  if (mode === 'stars') return null;
  const words = [...slide.memory.tags, slide.comment, slide.memory.text].join(' ');
  let a = fromWords(words) ?? fromDate(slide.date);
  // 季節たっぷり：言葉も時期もはっきりしないときは、撮影した季節で
  if (!a && mode === 'rich') {
    const m = new Date(slide.date).getMonth() + 1;
    a = m >= 3 && m <= 5 ? 'sakura' : m >= 6 && m <= 9 ? 'firefly' : m <= 11 ? 'koyo' : 'snow';
  }
  return a && fitsColor(a, pal) ? a : null;
}

/** スライドの key から、毎回同じになる数（0〜1） */
const hashOf = (key: string, salt: string) => seeded(`${salt}-${key}`)();

/**
 * この写真に季節の光を添えるか（おまかせ：だいたい4枚に1回。季節たっぷり：毎回）。動画には添えない。
 * 添えるときは、季節と、光の粒の並び（3〜6個）を返す。
 */
export function accentShow(slide: Slide, pal: Palette | undefined, mode: SeasonMode): { accent: Accent; dots: AccentDot[] } | null {
  if (mode === 'stars' || slide.media?.kind === 'video') return null;
  if (mode === 'auto' && hashOf(slide.key, 'accent-on') > 0.27) return null;
  const accent = accentFor(slide, pal, mode);
  if (!accent) return null;
  return { accent, dots: accentDots(slide.key, accent) };
}

/** 季節の光の粒1つ。位置は画面に対する割合、動きは星と同じように行ったり来たり */
export interface AccentDot {
  x: number;
  y: number;
  /** 大きさ（論理px） */
  size: number;
  color: string;
  /** 漂う周期（秒）と、動きの始まり */
  dur: number;
  phase: number;
  /** 漂う向き（px） */
  dx: number;
  dy: number;
}

export function accentDots(key: string, accent: Accent): AccentDot[] {
  const rnd = seeded(`accent-dots-${key}`);
  const n = 3 + Math.floor(rnd() * 4); // 3〜6個
  const colors = ACCENT_COLORS[accent];
  return Array.from({ length: n }, () => ({
    x: 0.06 + rnd() * 0.88,
    y: 0.08 + rnd() * 0.84,
    size: (accent === 'snow' ? 16 : 20) + rnd() * 18,
    color: colors[Math.floor(rnd() * colors.length)],
    dur: 9 + rnd() * 6,
    phase: rnd(),
    dx: (rnd() - 0.5) * 50,
    dy: -10 - rnd() * 30, // 少しだけ上へ（ふわっと漂う）
  }));
}

/** 写真が出てから季節の光が出るまで（ミリ秒）と、出る・消える速さ */
export const ACCENT_DELAY_MS = 2000;
export const ACCENT_FADE_MS = 1400;
/** 写真より先に消える：次の写真が出始めるこの時間前には消え終わる */
export const ACCENT_END_EARLY_MS = 600;

/**
 * 写真が出てから t ミリ秒のときの、季節の光の明るさ（0〜1）。
 * interval：この写真から次の写真が出始めるまで（ミリ秒）
 */
export function accentAlpha(t: number, interval: number): number {
  const end = interval - ACCENT_END_EARLY_MS;
  const inA = Math.min(1, Math.max(0, (t - ACCENT_DELAY_MS) / ACCENT_FADE_MS));
  const outA = Math.min(1, Math.max(0, (end - t) / ACCENT_FADE_MS));
  return Math.min(inA, outA);
}
