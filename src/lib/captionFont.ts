/* 字幕（気持ちの言葉）の文字。いつもの文字のほか、手書き風・まるもじを選べる。
 *
 * フォントはすべて Google Fonts の、SIL Open Font License 1.1（商用利用できる）のもの：
 *   Klee One（Fontworks）／Yomogi（Satsuyako）／Zen Kurenaido（大平善道）／Yusei Magic（たぬきざむらい）／Hachi Maru Pop（Nonty）
 *
 * 日本語のフォントは大きいので、全部は読み込まない：
 * - Google Fonts は日本語フォントを細かく分けて配っていて、ブラウザは「使う文字が入っている分」だけを読み込む
 * - 見本（設定画面）は、見本の文字だけを入れた、とても小さいフォントを読み込む
 * - 読み込めなかったとき（電波がない・時間切れ）は、いつもの文字で表示する */

export type CaptionFont = 'default' | 'klee' | 'yomogi' | 'kurenaido' | 'yusei' | 'hachimaru';

/** いつもの文字（今までの字幕と同じ） */
export const DEFAULT_FONT = `-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", sans-serif`;

interface FontDef {
  label: string;
  /** Google Fonts の名前（いつもの文字は null） */
  family: string | null;
  /** 太さ */
  weight: number;
  /** 大きさの見え方をそろえる倍率（いつもの文字を 1 として） */
  scale: number;
}

export const CAPTION_FONTS: Record<CaptionFont, FontDef> = {
  default: { label: 'いつもの文字', family: null, weight: 400, scale: 1 },
  klee: { label: '手書き風（えんぴつ）', family: 'Klee One', weight: 600, scale: 1.04 },
  yomogi: { label: '手書き風（ペン）', family: 'Yomogi', weight: 400, scale: 1.08 },
  kurenaido: { label: '手書き風（筆ペン）', family: 'Zen Kurenaido', weight: 400, scale: 1.06 },
  yusei: { label: '手書き風（マジック）', family: 'Yusei Magic', weight: 400, scale: 1 },
  hachimaru: { label: 'まるもじ', family: 'Hachi Maru Pop', weight: 400, scale: 0.92 },
};

export const CAPTION_FONT_ORDER: CaptionFont[] = ['default', 'klee', 'yomogi', 'kurenaido', 'yusei', 'hachimaru'];

/** 見本の文字 */
export const SAMPLE_TEXT = '海で笑った、楽しい一日。また行こうね';

const cssUrl = (f: FontDef, text?: string) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.family!)}:wght@${f.weight}&display=swap${text ? `&text=${encodeURIComponent(text)}` : ''}`;

/** フォントの一覧（CSS）を読み込む。届くまで待てるようにする（届く前に読み込みを頼んでも、何も読み込まれないため） */
const added = new Map<string, Promise<boolean>>();
function addCss(url: string): Promise<boolean> {
  let p = added.get(url);
  if (!p) {
    p = new Promise<boolean>((ok) => {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = url;
      l.onload = () => ok(true);
      l.onerror = () => {
        added.delete(url); // 次の機会にもう一度試せるように
        l.remove();
        ok(false);
      };
      document.head.appendChild(l);
    });
    added.set(url, p);
  }
  return p;
}

/** 見本だけを読み込むときのフォント名（本番の字幕のフォントとまざらないよう、名前を分ける） */
export const previewFamily = (id: CaptionFont) => `${CAPTION_FONTS[id].family} Preview`;

/** 設定画面の見本：見本の文字だけを入れた小さいフォントを読み込む */
export async function loadPreview(id: CaptionFont): Promise<boolean> {
  const f = CAPTION_FONTS[id];
  if (!f.family) return true;
  try {
    const css = await (await fetch(cssUrl(f, SAMPLE_TEXT))).text();
    const src = css.match(/src:\s*url\(([^)]+)\)/)?.[1];
    if (!src) return false;
    const face = new FontFace(previewFamily(id), `url(${src})`, { weight: String(f.weight) });
    document.fonts.add(await face.load());
    return true;
  } catch {
    return false;
  }
}

/** 字幕に使う CSS の font-family（読み込めなかったときは、いつもの文字になる） */
export const captionFamily = (id: CaptionFont) => {
  const f = CAPTION_FONTS[id];
  return f.family ? `"${f.family}", ${DEFAULT_FONT}` : DEFAULT_FONT;
};

/**
 * 字幕のフォントを用意する（texts：使う文字。その文字が入っている分だけが読み込まれる）。
 * 読み込めたら true。時間切れ・電波がないときは false（いつもの文字で表示する）。
 */
export async function ensureCaptionFont(id: CaptionFont, texts: string[], timeoutMs = 6000): Promise<boolean> {
  const f = CAPTION_FONTS[id];
  if (!f.family) return true;
  const text = [...new Set([...texts.join('')])].join('') || 'あ';
  try {
    const ok = await Promise.race([
      (async () => {
        if (!(await addCss(cssUrl(f)))) return false;
        return (await document.fonts.load(`${f.weight} 16px "${f.family}"`, text)).length > 0;
      })(),
      new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs)),
    ]);
    return ok && document.fonts.check(`${f.weight} 16px "${f.family}"`, text);
  } catch {
    return false;
  }
}

/** キャンバスで使う font の指定（例：600 48px "Klee One", …） */
export const canvasFont = (id: CaptionFont, px: number, ok = true) => {
  const f = CAPTION_FONTS[id];
  if (!f.family || !ok) return `${px}px ${DEFAULT_FONT}`;
  return `${f.weight} ${Math.round(px * f.scale)}px "${f.family}", ${DEFAULT_FONT}`;
};
