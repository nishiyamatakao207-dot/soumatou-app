/* BGM：整えた10曲の音源（public/bgm の mp3）を使う。
 *
 * 曲は作者が Gemini の音楽生成で作り、音量・頭の無音の削除・フェードインを調整したもの。
 * アプリでは音そのものには手を加えず、くり返しのつなぎ（3秒重ねる）と、最後のフェードアウトだけを行う。
 * 一度読み込んだ曲は、端末に取っておく（次からは電波がなくても鳴る。vite.config.ts の bgm-tracks）。 */

import { db } from '../data/db';

export type BgmTrack =
  | 'yasuragi'
  | 'omoide'
  | 'nukumori'
  | 'yumegokochi'
  | 'yurameki'
  | 'yorunoyurikago'
  | 'korokoro'
  | 'wakuwaku'
  | 'ohisama'
  | 'pyonpyon';
/** BGM を選ぶ画面での分け方 */
export type BgmGroup = 'calm' | 'pop' | 'other';
export type BgmChoice = 'none' | BgmTrack | 'custom';

const FILES: Record<BgmTrack, string> = {
  yasuragi: '01-yasuragi.mp3',
  omoide: '02-omoide.mp3',
  nukumori: '03-nukumori.mp3',
  yumegokochi: '04-yumegokochi.mp3',
  korokoro: '05-korokoro.mp3',
  wakuwaku: '06-wakuwaku.mp3',
  ohisama: '07-ohisama.mp3',
  pyonpyon: '08-pyonpyon.mp3',
  yurameki: '09-yurameki.mp3',
  yorunoyurikago: '10-yorunoyurikago.mp3',
};

export const BGM_OPTIONS: { value: BgmChoice; label: string; note: string; group: BgmGroup }[] = [
  { value: 'yasuragi', label: 'やすらぎ', note: '', group: 'calm' },
  { value: 'omoide', label: 'おもいで', note: '', group: 'calm' },
  { value: 'nukumori', label: 'ぬくもり', note: '', group: 'calm' },
  { value: 'yumegokochi', label: 'ゆめごこち', note: '', group: 'calm' },
  { value: 'yurameki', label: 'ゆらめき', note: '', group: 'calm' },
  { value: 'yorunoyurikago', label: 'よるのゆりかご', note: '', group: 'calm' },
  { value: 'korokoro', label: 'ころころ', note: '', group: 'pop' },
  { value: 'wakuwaku', label: 'わくわく', note: '', group: 'pop' },
  { value: 'ohisama', label: 'おひさま', note: '', group: 'pop' },
  { value: 'pyonpyon', label: 'ぴょんぴょん', note: '', group: 'pop' },
  { value: 'none', label: 'なし', note: '', group: 'other' },
  { value: 'custom', label: '自分の曲', note: 'スマホの中の音楽ファイル', group: 'other' },
];
export const BGM_GROUPS: { value: BgmGroup; label: string }[] = [
  { value: 'calm', label: 'おちついた' },
  { value: 'pop', label: 'ポップ' },
  { value: 'other', label: 'そのほか' },
];
const TRACKS = Object.keys(FILES) as BgmTrack[];

/** 前の版の曲の名前を、新しい曲に読み替える（設定に残っている値のため） */
export function migrateBgm(v: string): BgmChoice {
  if (v === 'none' || v === 'custom' || (TRACKS as string[]).includes(v)) return v as BgmChoice;
  const old: Record<string, BgmTrack> = { warm: 'nukumori', guitar: 'nukumori', bright: 'nukumori', dream: 'yumegokochi', waku: 'wakuwaku', koro: 'korokoro', pyon: 'pyonpyon' };
  return old[v] ?? 'yasuragi'; // calm・nature・gentle・piano など
}

export const SAMPLE_RATE = 48000;

const bytesCache = new Map<BgmTrack, Promise<ArrayBuffer>>();

/** 曲のファイルを読み込む（読み込んだものは覚えておく） */
function fetchTrack(track: BgmTrack): Promise<ArrayBuffer> {
  let p = bytesCache.get(track);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}bgm/${FILES[track]}`).then((r) => {
      if (!r.ok) throw new Error(`曲を読み込めませんでした（${r.status}）`);
      return r.arrayBuffer();
    });
    p.catch(() => bytesCache.delete(track));
    bytesCache.set(track, p);
  }
  return p;
}

/** 曲の音。ctx で音のデータに直す */
export async function loadTrack(track: BgmTrack, ctx: BaseAudioContext): Promise<AudioBuffer> {
  const bytes = await fetchTrack(track);
  return ctx.decodeAudioData(bytes.slice(0));
}

let noisyCheck: Promise<boolean> | null = null;
/**
 * Safari の「指紋採取（フィンガープリント）対策」がはたらいていて、計算で作った音を読み取ると雑音が混ざる状態か。
 * iPhone のプライベートブラウズでは、はじめからこの対策がオンになっている（設定ですべてのページに広げることもできる）。
 * 何も鳴らさない（無音の）音を作って読み取り、0 以外が混ざっていれば対策がはたらいている。
 * （動画の書き出しで、音を組み立てて読み取るときに影響する）
 */
export function audioReadbackNoisy(): Promise<boolean> {
  noisyCheck ??= (async () => {
    // 動作確認用：対策がはたらいている端末と同じ動きにする
    if ((globalThis as { __meguruForceNoisyAudio?: boolean }).__meguruForceNoisyAudio) return true;
    try {
      const ctx = new OfflineAudioContext(1, 512, 44100);
      const buf = await ctx.startRendering();
      return buf.getChannelData(0).some((v) => v !== 0);
    } catch {
      return false;
    }
  })();
  return noisyCheck;
}

/** 曲を前もって読み込んでおく（再生前の画面を開いたときに呼ぶ） */
export function warmUp(choice: BgmChoice) {
  if (choice !== 'none' && choice !== 'custom') void fetchTrack(choice).catch(() => {});
}

/** 前の版で、アプリの中で作った曲を端末に取っておいたもの（もう使わない）を片づける */
export async function clearOldBgmCache() {
  try {
    const keys = (await db.files.toCollection().primaryKeys()) as string[];
    const old = keys.filter((k) => k.startsWith('bgm:cache:'));
    if (old.length) await db.files.bulkDelete(old);
  } catch {
    /* 片づけられなくても動く */
  }
}
