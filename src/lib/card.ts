import { getMedia, getMemory, loadFile, thumbKey } from '../data/repository';
import { DEFAULT_PALETTE, extractPalette } from './palette';
import { drawShaped, type PhotoShape } from './shape';
import { SEASON_TINT } from './season';
import { ACCENT_SEASON, accentDots, accentFor, type SeasonMode } from './seasonAccent';
import type { Slide } from './movie';
import { CAPTION_FONTS, canvasFont, type CaptionFont } from './captionFont';
import { formatDot } from './format';

/* 1枚カード：記録の中の写真1枚を、走馬灯と同じ見た目（写真の形・ぼかした背景・季節の色と粒・字幕・日付）で
 * 縦長（9:16）の1枚の画像にする。LINE などに送ったり、写真アプリに保存したりできる。 */

export const CARD_W = 1080;
export const CARD_H = 1920;
const FONT = `-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", sans-serif`;
const NO_LINE_START = '、。，．・：；？！ー」』）】〉》ぁぃぅぇぉっゃゅょァィゥェォッャュョ';

export interface CardOptions {
  shape: PhotoShape;
  /** 季節の光（設定） */
  seasonMode: SeasonMode;
  /** 字幕の文字（設定）と、読み込めたか */
  captionFont: CaptionFont;
  fontOk: boolean;
  showDate: boolean;
  /** 隅に小さく「めぐる」と入れる */
  mark: boolean;
}

export interface CardSource {
  image: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  key: string;
  caption: string;
  date: number;
  tags: string[];
}

/** カードにする写真（動画は最初のコマ）と言葉を読み込む */
export async function loadCardSource(mediaId: string): Promise<CardSource | null> {
  const m = await getMedia(mediaId);
  if (!m || m.missing) return null;
  const memory = await getMemory(m.memoryId);
  const blob = m.kind === 'photo' ? await loadFile(m.id) : m.hasThumb ? await loadFile(thumbKey(m.id)) : null;
  if (!blob) return null;
  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await createImageBitmap(blob);
  } catch {
    const url = URL.createObjectURL(blob);
    image = new Image();
    image.src = url;
    await image.decode();
    URL.revokeObjectURL(url);
  }
  const [width, height] = 'naturalWidth' in image ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  return {
    image,
    width,
    height,
    key: m.id,
    caption: (m.caption || memory?.text || '').trim(),
    date: m.takenAt ?? memory?.date ?? Date.now(),
    tags: memory?.tags ?? [],
  };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > width && line && !NO_LINE_START.includes(ch)) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].slice(0, -1) + '…';
    return cut;
  }
  return lines;
}

function shadowText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, blur: number) {
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

/** カードを描く */
export function drawCard(src: CardSource, o: CardOptions): HTMLCanvasElement {
  const W = CARD_W;
  const H = CARD_H;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const pal = (() => {
    try {
      return extractPalette(src.image);
    } catch {
      return DEFAULT_PALETTE;
    }
  })();
  // 季節：再生画面と同じ決め方（言葉 → 色 → 撮影した時期。迷ったら出さない）
  const slideLike = { key: src.key, memory: { tags: src.tags, text: '' }, comment: src.caption, date: src.date, media: { kind: 'photo' } } as unknown as Slide;
  const accent = accentFor(slideLike, pal, o.seasonMode);
  const season = accent ? ACCENT_SEASON[accent] : null;

  // 背景：写真の色の地＋大きくぼかした写真＋光＋季節の色＋周辺を暗く（走馬灯の背景と同じ作り）
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, W, H);
  {
    // ぼかし：とても小さく縮めてから大きく引きのばす（どの端末でも同じようにぼける）
    const tiny = document.createElement('canvas');
    tiny.width = 24;
    tiny.height = Math.round((24 * H) / W);
    const t = tiny.getContext('2d')!;
    const ts = Math.max(tiny.width / src.width, tiny.height / src.height) * 1.2;
    t.drawImage(src.image, (tiny.width - src.width * ts) / 2, (tiny.height - src.height * ts) / 2, src.width * ts, src.height * ts);
    // 一気に引きのばすと四角い模様が出るので、2段階で大きくし、少しずつずらして重ねてなめらかにする
    const mid = document.createElement('canvas');
    mid.width = 120;
    mid.height = Math.round((120 * H) / W);
    const mc = mid.getContext('2d')!;
    mc.imageSmoothingQuality = 'high';
    mc.globalAlpha = 0.2;
    for (const [dx, dy] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]]) mc.drawImage(tiny, dx, dy, mid.width, mid.height);
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.42;
    ctx.drawImage(mid, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
    ctx.restore();
  }
  const glow = (cx: number, cy: number, r: number, color: string, alpha: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  };
  glow(W * 0.22, H * 0.25, W * 0.75, pal.glow1, 0.3);
  glow(W * 0.8, H * 0.76, W * 0.7, pal.glow2, 0.3);
  for (const t of season ? SEASON_TINT[season] : []) {
    ctx.save();
    ctx.translate(W * t.x, H * t.y);
    ctx.scale(1, (H * t.ry) / (W * t.rx));
    const r = W * t.rx;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, t.color);
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  {
    const v = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.3, W / 2, H * 0.45, H * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0.05)');
    v.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  // 季節の光（星と同じ、ぼんやりした光の粒を少しだけ）
  if (accent) {
    for (const d of accentDots(src.key, accent)) {
      const r = d.size * 2.4;
      const x = d.x * W;
      const y = d.y * H;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#fff8ec');
      g.addColorStop(0.24, d.color);
      g.addColorStop(0.7, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
  }

  // タグ（上に小さく）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (src.tags.length) {
    ctx.font = `34px ${FONT}`;
    shadowText(ctx, src.tags.map((t) => `#${t}`).join('  '), W / 2, 170, 'rgba(240,228,212,0.9)', 18);
  }

  // 写真（選んだ形で）・日付・字幕を、ひとかたまりで縦の真ん中あたりに置く
  const size = Math.round(W * 0.84);
  // 字幕の文字（手書き風など）。フォントによる大きさの見え方の違いをそろえる
  const capFont = canvasFont(o.captionFont, 48, o.fontOk);
  const lineH = 80 * (o.fontOk ? CAPTION_FONTS[o.captionFont].scale : 1);
  ctx.font = capFont;
  const lines = src.caption ? wrap(ctx, src.caption, W * 0.8, 5) : [];
  const gap = o.shape === 'polaroid' ? 10 : -10;
  const block = size + gap + (o.showDate ? 70 : 0) + lines.length * lineH + (lines.length ? 20 : 0);
  const py = Math.max(230, Math.round((H - block) / 2 - 40));
  const photo = document.createElement('canvas');
  photo.width = photo.height = size;
  drawShaped(photo.getContext('2d')!, src.image, src.width, src.height, size, o.shape, src.key);
  ctx.drawImage(photo, (W - size) / 2, py);

  let y = py + size + gap;
  if (o.showDate) {
    ctx.font = `34px ${FONT}`;
    shadowText(ctx, formatDot(src.date), W / 2, y + 20, 'rgba(255,246,232,0.7)', 16);
    y += 70;
  }
  ctx.font = capFont;
  lines.forEach((line, n) => shadowText(ctx, line, W / 2, y + 30 + n * lineH, '#fbf3e6', 22));

  // 隅に小さく「めぐる」
  if (o.mark) {
    ctx.textAlign = 'right';
    ctx.font = `600 30px ${FONT}`;
    ctx.globalAlpha = 0.6;
    shadowText(ctx, 'めぐる', W - 48, H - 60, '#f0c27b', 10);
    ctx.globalAlpha = 1;
  }
  return c;
}

export const cardBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, ng) => c.toBlob((b) => (b ? ok(b) : ng(new Error('画像を作れませんでした'))), 'image/jpeg', 0.92));
