import { db } from '../data/db';
import { deleteMemory, saveMemory } from '../data/repository';
import type { MediaDraft, Memory } from '../data/types';

/* はじめて開いたときに入れておく「サンプルの思い出」。すぐに走馬灯を体験できるように。
 * 写真は、人物の写っていない風景を、アプリがその場で描いて作る（よそから持ってきた素材は使わない）。 */

export const SAMPLE_ID = 'sample-memory';
const ADDED_KEY = 'meguru.samplesAdded';

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const W = 1600;
const H = 1200;

/** 毎回同じになる乱数 */
function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** 夕方の海 */
const sea: Painter = (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#3b3a6e');
  sky.addColorStop(0.45, '#c86b7a');
  sky.addColorStop(1, '#f6b26b');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // 夕日
  const sun = c.createRadialGradient(w * 0.62, h * 0.56, 0, w * 0.62, h * 0.56, h * 0.42);
  sun.addColorStop(0, 'rgba(255,240,200,1)');
  sun.addColorStop(0.18, 'rgba(255,214,150,0.95)');
  sun.addColorStop(0.5, 'rgba(255,170,110,0.25)');
  sun.addColorStop(1, 'rgba(255,170,110,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  // 海
  const seaG = c.createLinearGradient(0, h * 0.6, 0, h);
  seaG.addColorStop(0, '#d98c74');
  seaG.addColorStop(0.3, '#6b5a86');
  seaG.addColorStop(1, '#24304f');
  c.fillStyle = seaG;
  c.fillRect(0, h * 0.6, w, h * 0.4);
  // 光の道と波
  const r = rand(7);
  for (let i = 0; i < 140; i++) {
    const y = h * 0.61 + Math.pow(r(), 1.6) * h * 0.38;
    const spread = (y - h * 0.6) * 0.9 + 20;
    const x = w * 0.62 + (r() - 0.5) * spread * 1.4;
    c.fillStyle = `rgba(255,${200 + r() * 40},${150 + r() * 60},${0.25 + r() * 0.4})`;
    c.fillRect(x, y, 20 + r() * 70, 3 + r() * 3);
  }
  // 遠くの小島
  c.fillStyle = 'rgba(60,40,70,0.75)';
  c.beginPath();
  c.ellipse(w * 0.18, h * 0.605, w * 0.12, h * 0.03, 0, Math.PI, 0);
  c.fill();
};

/** 桜 */
const sakura: Painter = (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#9fd0ee');
  sky.addColorStop(1, '#e8f3f8');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // 枝
  c.strokeStyle = '#5b3d33';
  c.lineCap = 'round';
  const branch = (x: number, y: number, len: number, ang: number, width: number, depth: number, r: () => number) => {
    if (depth === 0 || width < 2) return;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * 40, (y + y2) / 2 + (r() - 0.5) * 40, x2, y2);
    c.stroke();
    branch(x2, y2, len * 0.72, ang - 0.4 - r() * 0.3, width * 0.65, depth - 1, r);
    branch(x2, y2, len * 0.7, ang + 0.3 + r() * 0.3, width * 0.6, depth - 1, r);
  };
  const r = rand(11);
  branch(-40, h * 0.25, w * 0.32, 0.15, 46, 6, r);
  branch(w + 40, h * 0.08, w * 0.28, Math.PI - 0.35, 38, 6, r);
  // 花のかたまり
  for (let i = 0; i < 900; i++) {
    const cx = r() < 0.55 ? r() * w * 0.75 : w * 0.45 + r() * w * 0.55;
    const cy = Math.pow(r(), 1.3) * h * 0.75;
    const s = 8 + r() * 18;
    c.fillStyle = `hsla(${340 + r() * 15}, ${55 + r() * 25}%, ${82 + r() * 12}%, ${0.55 + r() * 0.4})`;
    c.beginPath();
    c.arc(cx, cy, s, 0, Math.PI * 2);
    c.fill();
  }
  // 舞う花びら
  for (let i = 0; i < 60; i++) {
    c.fillStyle = `rgba(255,${200 + r() * 30},${215 + r() * 25},0.85)`;
    c.beginPath();
    c.ellipse(r() * w, h * 0.4 + r() * h * 0.6, 10, 6, r() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
};

/** 星空と山 */
const stars: Painter = (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0b1330');
  sky.addColorStop(0.6, '#26305e');
  sky.addColorStop(1, '#5a4a78');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const r = rand(23);
  // 天の川
  for (let i = 0; i < 2600; i++) {
    const t = r();
    const x = t * w;
    const y = h * 0.75 - t * h * 0.7 + (r() - 0.5) * h * 0.25 * (0.4 + r());
    c.fillStyle = `rgba(255,255,255,${r() * 0.18})`;
    c.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 380; i++) {
    const s = r() < 0.92 ? 1.5 + r() * 1.5 : 3 + r() * 3;
    c.fillStyle = `rgba(255,${240 + r() * 15},${210 + r() * 45},${0.5 + r() * 0.5})`;
    c.beginPath();
    c.arc(r() * w, r() * h * 0.8, s, 0, Math.PI * 2);
    c.fill();
  }
  // 月
  const moon = c.createRadialGradient(w * 0.8, h * 0.18, 0, w * 0.8, h * 0.18, 160);
  moon.addColorStop(0, 'rgba(255,248,220,1)');
  moon.addColorStop(0.3, 'rgba(255,240,200,0.95)');
  moon.addColorStop(0.36, 'rgba(255,240,200,0.25)');
  moon.addColorStop(1, 'rgba(255,240,200,0)');
  c.fillStyle = moon;
  c.fillRect(0, 0, w, h);
  // 山なみ（2重）
  const ridge = (base: number, amp: number, color: string, seed: number) => {
    const rr = rand(seed);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 40) c.lineTo(x, base - Math.sin(x / 260 + seed) * amp - rr() * amp * 0.3);
    c.lineTo(w, h);
    c.fill();
  };
  ridge(h * 0.78, 70, '#2c2546', 3);
  ridge(h * 0.88, 50, '#17142a', 5);
};

/** 3枚とも「きのう」の、昼・夕方・夜（同じ1日の思い出になるように） */
const SAMPLES: { paint: Painter; caption: string; hour: number }[] = [
  { paint: sakura, caption: '桜がきれいで、ずっと見上げていた', hour: 13 },
  { paint: sea, caption: '夕方の海。波の音がやさしかった', hour: 17 },
  { paint: stars, caption: '帰り道の星空。また来ようね', hour: 20 },
];

async function paint(p: Painter, size: number, quality: number): Promise<Blob> {
  const c = document.createElement('canvas');
  const s = size / W;
  c.width = Math.round(W * s);
  c.height = Math.round(H * s);
  const ctx = c.getContext('2d')!;
  ctx.scale(s, s);
  p(ctx, W, H);
  return new Promise((ok, ng) => c.toBlob((b) => (b ? ok(b) : ng(new Error('画像を作れませんでした'))), 'image/jpeg', quality));
}

/** はじめて開いたとき（記録がまだ1つもないとき）だけ、サンプルを入れる。一度入れたら、消しても二度と入れない */
export async function ensureSamples(): Promise<void> {
  try {
    if (localStorage.getItem(ADDED_KEY)) return;
    localStorage.setItem(ADDED_KEY, String(Date.now()));
  } catch {
    return;
  }
  if ((await db.memories.count()) > 0) return;
  const now = Date.now();
  const y = new Date(now - 864e5);
  const at = (hour: number) => new Date(y.getFullYear(), y.getMonth(), y.getDate(), hour, 0).getTime();
  const media: MediaDraft[] = [];
  for (const [i, s] of SAMPLES.entries()) {
    media.push({
      id: `sample-photo-${i + 1}`,
      memoryId: SAMPLE_ID,
      kind: 'photo',
      file: await paint(s.paint, 1600, 0.86),
      thumbFile: await paint(s.paint, 480, 0.75),
      hasThumb: true,
      takenAt: at(s.hour),
      dateSource: 'manual',
      caption: s.caption,
    });
  }
  const memory: Memory = {
    id: SAMPLE_ID,
    date: media[0].takenAt!,
    text: 'これはサンプルの思い出です。「▶ 再生」で走馬灯を見てみましょう',
    tags: ['サンプル'],
    mediaIds: [],
    createdAt: now,
    updatedAt: now,
    sample: true,
  };
  await saveMemory(memory, media);
  window.dispatchEvent(new Event('meguru-data-changed'));
}

/** サンプルが入っているか */
export const hasSample = async () => !!(await db.memories.get(SAMPLE_ID));

/** サンプルを消す（ワンタップ） */
export async function deleteSample(): Promise<void> {
  await deleteMemory(SAMPLE_ID);
  window.dispatchEvent(new Event('meguru-data-changed'));
}

/** サンプル以外の記録の数（「最初の1件」かどうか） */
export async function realMemoryCount(): Promise<number> {
  let n = 0;
  await db.memories.each((m) => {
    if (!m.sample) n++;
  });
  return n;
}

