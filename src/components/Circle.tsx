import { useEffect, useRef } from 'react';
import { drawShaped, shapedDrawer, type PhotoShape } from '../lib/shape';
import { frameAt, type Motion } from '../lib/motion';

/* 写真・動画を丸く切り抜き、ふちを外へ向かってふんわり透明にする。
 * ブラウザのマスク機能は機種差があるため、キャンバスに自分で描く。 */

const pixelSize = (d: number) => Math.round(d * Math.min(2, window.devicePixelRatio || 1));

export function CircleImage({
  src,
  diameter,
  shape = 'circle',
  shapeKey = '',
  onLoad,
  motion,
  getProgress,
}: {
  src: string;
  diameter: number;
  /** 写真の形（設定で選んだもの） */
  shape?: PhotoShape;
  /** 写真ごとの値（ポラロイド風の傾き） */
  shapeKey?: string;
  onLoad?: (img: HTMLImageElement) => void;
  /** 写真の動き（ゆっくり寄る・引く）。枠はそのままで、枠の中の写真だけを拡大・縮小する */
  motion?: Motion;
  /** その写真の表示時間のうち、今の割合（0〜1） */
  getProgress?: () => number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;
  const progressRef = useRef(getProgress);
  progressRef.current = getProgress;
  const moving = !!motion && motion.kind !== 'none' && motion.amp > 0;
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      const ctx = c?.getContext('2d');
      if (cancelled || !c || !ctx || !img.naturalWidth) return;
      // 動く写真は、拡大しても粗く見えないよう、画面の細かさいっぱい（最大3倍）で描く
      const size = moving ? Math.round(diameter * Math.min(3, window.devicePixelRatio || 1)) : pixelSize(diameter);
      c.width = c.height = size;
      onLoadRef.current?.(img);
      if (!moving) {
        drawShaped(ctx, img, img.naturalWidth, img.naturalHeight, size, shape, shapeKey);
        return;
      }
      // 枠の中の写真だけを、毎コマ少しずつ拡大・縮小する（台紙・型紙は最初に1回だけ作る）
      const draw = shapedDrawer(img, img.naturalWidth, img.naturalHeight, size, shape, shapeKey);
      let last = '';
      const tick = () => {
        if (cancelled) return;
        // 毎コマ、その写真の表示時間のうち今の割合から、倍率とずれを計算する（止まらず、なめらかに）
        const f = frameAt(motion, progressRef.current?.() ?? 0);
        const sig = `${f.zoom.toFixed(5)}|${f.ox.toFixed(5)}|${f.oy.toFixed(5)}`;
        if (sig !== last) {
          draw(ctx, f.zoom, f.ox, f.oy);
          last = sig;
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    };
    img.src = src;
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [src, diameter, shape, shapeKey, moving, motion]);
  return <canvas ref={ref} className="circle" style={{ width: diameter, height: diameter }} />;
}

/**
 * 動画も丸く。見えない <video> を再生し、そのコマを丸いキャンバスに描き続ける。
 */
export function CircleVideo({
  src,
  diameter,
  shape = 'circle',
  shapeKey = '',
  playing,
  muted,
  onDuration,
  onEnded,
  onVideo,
}: {
  src: string;
  diameter: number;
  shape?: PhotoShape;
  shapeKey?: string;
  playing: boolean;
  muted: boolean;
  onDuration?: (sec: number) => void;
  onEnded?: () => void;
  /** 動画の部品を渡す（再生画面が、動画の音を合わせて鳴らすため） */
  onVideo?: (v: HTMLVideoElement | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const onVideoRef = useRef(onVideo);
  onVideoRef.current = onVideo;
  useEffect(() => {
    onVideoRef.current?.(videoRef.current);
    return () => onVideoRef.current?.(null);
  }, [src]);

  // コマを描き続ける（再生中だけ）
  useEffect(() => {
    const v = videoRef.current;
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!v || !c || !ctx) return;
    const size = pixelSize(diameter);
    c.width = c.height = size;
    let stop = false;
    let handle = 0;
    const draw = () => {
      if (stop) return;
      if (v.videoWidth) {
        drawShaped(ctx, v, v.videoWidth, v.videoHeight, size, shape, shapeKey);
      }
      schedule();
    };
    const vv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void };
    const schedule = () => {
      handle = vv.requestVideoFrameCallback ? vv.requestVideoFrameCallback(draw) : requestAnimationFrame(draw);
    };
    v.addEventListener('loadeddata', draw, { once: true });
    v.addEventListener('seeked', draw);
    schedule();
    return () => {
      stop = true;
      v.removeEventListener('seeked', draw);
      if (vv.cancelVideoFrameCallback) vv.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
    };
  }, [diameter, src, shape, shapeKey]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!playing) {
      v.pause();
      return;
    }
    v.muted = muted;
    v.play().catch(() => {
      // 音ありの自動再生が止められたら消音で再生
      v.muted = true;
      v.play().catch(() => {});
    });
  }, [playing, muted, src]);

  return (
    <>
      <canvas ref={canvasRef} className="circle" style={{ width: diameter, height: diameter }} />
      <video
        ref={videoRef}
        className="circle-source"
        src={src}
        playsInline
        muted={muted}
        preload="auto"
        onLoadedMetadata={(e) => onDuration?.(e.currentTarget.duration)}
        onEnded={onEnded}
        onError={onEnded}
      />
    </>
  );
}
