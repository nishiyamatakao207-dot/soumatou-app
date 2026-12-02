import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listDatedItems, thumbKey } from '../data/repository';
import { describeFilter, filterFromQuery, toMemoryFilter } from '../lib/filter';
import { formatDate, formatDot } from '../lib/format';
import { useSetting } from '../lib/settings';
import { pickDigest } from '../lib/digest';
import { tintCss } from '../lib/season';
import { ACCENT_DELAY_MS, ACCENT_END_EARLY_MS, ACCENT_FADE_MS, ACCENT_SEASON, accentFor, accentShow, type SeasonMode } from '../lib/seasonAccent';
import { effectiveMotion, planMotions, type Motion } from '../lib/motion';
import { CAPTION_FONTS, captionFamily, ensureCaptionFont } from '../lib/captionFont';
import { CAPTION_TOP, type PhotoShape } from '../lib/shape';
import { navigate } from '../router';
import { useStoredUrl } from '../lib/useStoredUrl';
import { DEFAULT_PALETTE, extractPalette, type Palette } from '../lib/palette';
import { CircleImage, CircleVideo } from '../components/Circle';
import { BgmPicker } from '../components/BgmPicker';
import { BgmPlayer } from '../lib/bgm';
import { AfterPlay } from '../components/AfterPlay';
import { PhotoTimePicker, usePhotoTiming } from '../components/PhotoTimePicker';
import { videoAudio } from '../lib/videoSound';
import { BG_FADE_MS, FADE_MS, STAR_MOTES, VIDEO_MAX_MS, PHOTO_MS, buildSlides, driftMs, photoDwell, photoIntervalMs, place, type Slide } from '../lib/movie';

/* 走馬灯：丸く切り抜いた写真が、画面のあちこちにふわっと現れては消えていく。
 * 前の写真が消えるのと次の写真が現れるのを重ねて、途切れずに流れる。
 * 背景は写真の色合いから作り、写真が変わるとゆっくり色が移り変わる。
 *
 * なめらかに動かすため、動き（フェード・漂い・光の粒）はすべてCSSのアニメーションで行い、
 * JavaScript は「いつ次へ進むか」だけを数える。 */

const moteStyle = (m: (typeof STAR_MOTES)[number]): React.CSSProperties => ({
  width: m.size,
  height: m.size,
  left: `${m.left.toFixed(1)}%`,
  top: `${m.top.toFixed(1)}%`,
  animationDuration: `${m.dur.toFixed(1)}s`,
  animationDelay: `${(-m.delay).toFixed(1)}s`,
});

function useViewport() {
  const get = () => ({ vw: window.innerWidth, vh: window.innerHeight });
  const [v, setV] = useState(get);
  useEffect(() => {
    const on = () => setV(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

/**
 * 走馬灯の再生。
 * digest：「今日のひとめぐり」（アプリを開いたときに自動で流す。音は最初は出さない）
 */
export function Player({ query, digest }: { query: string; digest?: boolean }) {
  const filter = useMemo(() => filterFromQuery(query), [query]);
  const [slides, setSlides] = useState<Slide[]>();
  const [memCount, setMemCount] = useState(0);
  const [started, setStarted] = useState(!!digest);
  const [paused, setPaused] = useState(false);
  // 開いたときに勝手に音を出すことはできない（iPhone の決まり）ので、ひとめぐりは消音で始める
  const [muted, setMuted] = useState(!!digest);
  const [, setDailyDigest] = useSetting('dailyDigest');
  const [finished, setFinished] = useState(false);
  const [cur, setCur] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [bgs, setBgs] = useState<number[]>([0]);
  const [palettes, setPalettes] = useState<Record<string, Palette>>({});
  const { vw, vh } = useViewport();
  const [showDate, setShowDate] = useSetting('showDate');
  const [bgmChoice] = useSetting('bgm');
  const [shape] = useSetting('photoShape');
  const timing = usePhotoTiming();
  const timingRef = useRef(timing);
  timingRef.current = timing;
  /** 再生中のメニュー（表示時間） */
  const [menu, setMenu] = useState(false);
  const [seasonMode] = useSetting('seasonMode');
  const [captionFont] = useSetting('captionFont');
  /** 字幕のフォントが読み込めたか（読み込めないときは、いつもの文字で表示する） */
  const [fontOk, setFontOk] = useState(false);
  const [photoMotion] = useSetting('photoMotion');
  const bgm = useRef<BgmPlayer | null>(null);
  /** 音の出口ができた（タップで音を起こした）ら増える */
  const [audioReady, setAudioReady] = useState(0);
  /** 今の動画の部品と、その音（読み込み中は undefined、音がない・読めないときは null） */
  const [curVideo, setCurVideo] = useState<HTMLVideoElement | null>(null);
  const [clipBuf, setClipBuf] = useState<AudioBuffer | null | undefined>(null);
  /** BGM の状態（画面の下に小さく出す） */
  const [bgmStatus, setBgmStatus] = useState<string>();
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      // 写真・動画1枚ごとの日付で、古い順に並べる
      const items = digest ? await pickDigest() : await listDatedItems(toMemoryFilter(filter));
      if (digest && !items) return navigate('/', true);
      const list = buildSlides(items ?? []);
      setMemCount(new Set(list.map((x) => x.memory.id)).size);
      if (digest) clock.current = { t: 0, dwell: list[0]?.media?.kind === 'video' ? VIDEO_MAX_MS : photoDwell(list[0], timingRef.current), leaving: false };
      setSlides(list);
    })();
  }, [filter]);

  // ---- 進行（いつ次へ進むか）----
  const clock = useRef({ t: 0, dwell: PHOTO_MS, leaving: false });
  /** 一時停止を除いて進む時計（写真の動きに使う）と、フェードで消えていく前の写真の進み具合 */
  const playMs = useRef(0);
  const leave = useRef<{ key: string; p0: number; ms: number; dwell: number } | null>(null);
  /** 今の写真の key。切り替えと同じ瞬間に変える（画面の描き直しを待たない） */
  const curKey = useRef<string | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const dwellFor = useCallback(
    (i: number) => {
      const s = slides?.[i];
      if (!s) return photoDwell(undefined, timingRef.current);
      if (s.media?.kind === 'video') return VIDEO_MAX_MS;
      return photoDwell(s, timingRef.current);
    },
    [slides],
  );
  // 字幕のフォントを、字幕に使う文字の分だけ読み込む（「はじめる」の画面のうちに）
  useEffect(() => {
    if (!slides) return;
    let alive = true;
    setFontOk(false);
    ensureCaptionFont(captionFont, slides.map((s) => s.comment)).then((ok) => alive && setFontOk(ok));
    return () => {
      alive = false;
    };
  }, [slides, captionFont]);
  const captionStyle: React.CSSProperties | undefined =
    fontOk && captionFont !== 'default'
      ? ({ fontFamily: captionFamily(captionFont), fontWeight: CAPTION_FONTS[captionFont].weight, ['--cap-scale' as string]: CAPTION_FONTS[captionFont].scale } as React.CSSProperties)
      : undefined;

  // ---- 写真の動き（ゆっくり寄る・引く）：再生を始めるときに、全部の写真の動きを決めておく
  const motions = useMemo(
    () => (slides ? planMotions(slides, timing, effectiveMotion(photoMotion)) : new Map<string, Motion>()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slides, photoMotion, timing.sec, timing.autoLong],
  );
  /** その写真の表示時間のうち、今の割合（今の写真は時計から、消えていく前の写真は消え始めたところから続けて） */
  const progressOf = useCallback(
    (key: string) => () => {
      const c = clock.current;
      if ((curKey.current ?? slides?.[0]?.key) === key) return c.dwell ? c.t / c.dwell : 0;
      const l = leave.current;
      if (l?.key === key) return l.p0 + (playMs.current - l.ms) / (l.dwell || 1);
      return 0;
    },
    [slides],
  );

  // アプリが裏に回ったら、一時停止する（演出も止まる）
  useEffect(() => {
    const on = () => document.visibilityState === 'hidden' && setPaused(true);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // 再生中に表示時間を変えたら、今の写真からすぐ反映する（動画はそのまま）
  useEffect(() => {
    const s = slides?.[cur];
    if (!s || s.media?.kind === 'video') return;
    clock.current.dwell = photoDwell(s, timing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timing.sec, timing.autoLong]);

  const goTo = useCallback(
    (n: number) => {
      if (!slides || n < 0 || n >= slides.length) return;
      const c = clock.current;
      if (slides[cur]) leave.current = { key: slides[cur].key, p0: c.dwell ? c.t / c.dwell : 0, ms: playMs.current, dwell: c.dwell };
      // 時計を次の写真の 0 秒に戻すのと同じ瞬間に、「今の写真」も切り替える。
      // （前は画面の描き直しを待っていたので、その間、前の写真が戻った時計を読んで、ズームが始めの大きさに戻っていた＝ビクッ）
      curKey.current = slides[n].key;
      setPrev(cur);
      setCur(n);
      setBgs((b) => [...b.filter((x) => x !== n).slice(-1), n]);
      clock.current = { t: 0, dwell: dwellFor(n), leaving: false };
    },
    [slides, cur, dwellFor],
  );

  // 前の写真はフェードが終わったら片付ける
  useEffect(() => {
    if (prev === null) return;
    const t = setTimeout(() => setPrev(null), FADE_MS + 100);
    return () => clearTimeout(t);
  }, [prev, cur]);
  // 背景も同じく
  useEffect(() => {
    if (bgs.length < 2) return;
    const t = setTimeout(() => setBgs((b) => b.slice(-1)), BG_FADE_MS + 200);
    return () => clearTimeout(t);
  }, [bgs]);

  useEffect(() => {
    if (!started || finished || !slides) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(80, now - last);
      last = now;
      const c = clock.current;
      if (!pausedRef.current) {
        c.t += dt;
        playMs.current += dt;
        // 表示時間の終わりごろに次の写真を重ねて出す
        if (cur < slides.length - 1 && c.t >= c.dwell - FADE_MS) {
          goTo(cur + 1);
          return;
        }
        if (cur === slides.length - 1 && c.t >= c.dwell) {
          setFinished(true);
          return;
        }
      }
      if (progressRef.current) {
        const p = (cur + Math.min(1, c.t / c.dwell)) / slides.length;
        progressRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [started, finished, slides, cur, goTo, dwellFor]);

  // 動画は長さに合わせて表示時間を決め、終わったら次へ
  const onVideoDuration = (i: number, sec: number) => {
    if (i === cur && isFinite(sec) && sec > 0) clock.current.dwell = Math.min(VIDEO_MAX_MS, sec * 1000 + FADE_MS);
  };
  const onVideoEnded = (i: number) => {
    if (i !== cur) return;
    const c = clock.current;
    c.t = Math.max(c.t, c.dwell - FADE_MS);
  };

  const onPalette = useCallback((key: string, img: HTMLImageElement) => {
    setPalettes((p) => (p[key] ? p : { ...p, [key]: extractPalette(img) }));
  }, []);

  // 画面を消さない
  useEffect(() => {
    if (!started || finished) return;
    let lock: { release(): Promise<void> } | undefined;
    (navigator as unknown as { wakeLock?: { request(t: string): Promise<typeof lock> } }).wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => {});
    return () => void lock?.release().catch(() => {});
  }, [started, finished]);

  const next = useCallback(() => {
    if (!slides || finished) return;
    if (cur >= slides.length - 1) setFinished(true);
    else goTo(cur + 1);
  }, [slides, finished, cur, goTo]);
  const back = useCallback(() => goTo(cur - 1), [cur, goTo]);

  useEffect(() => {
    const on = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowRight') next();
      else if (ev.key === 'ArrowLeft') back();
      else if (ev.key === ' ') setPaused((p) => !p);
      else if (ev.key === 'Escape') history.back();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [next, back]);

  // ---- BGM：一時停止・消音・終わりに合わせる ----
  useEffect(() => () => bgm.current?.dispose(), []);
  useEffect(() => {
    if (!bgm.current || finished) return;
    if (paused) bgm.current.pause();
    else bgm.current.resume();
  }, [paused, finished]);
  useEffect(() => bgm.current?.setMuted(muted), [muted]);
  useEffect(() => {
    if (finished) bgm.current?.fadeOut(2.5);
    // ひとめぐりは、終わったら一覧へ
  }, [finished, digest]);
  // 音のある動画が流れている間は BGM を小さく
  const curIsVideo = slides?.[cur]?.media?.kind === 'video';
  useEffect(() => bgm.current?.duck(curIsVideo && !muted), [curIsVideo, muted]);

  // ---- 動画の音：動画は消音で再生し、音は BGM と同じ出口で鳴らす（iPhone で、自動で次の動画になっても音が出るように）
  const curMedia = slides?.[cur]?.media;
  const curVideoId = curMedia?.kind === 'video' && !curMedia.missing ? curMedia.id : undefined;
  useEffect(() => {
    bgm.current?.stopClip();
    if (!curVideoId) return setClipBuf(null);
    setClipBuf(undefined);
    let alive = true;
    videoAudio(curVideoId).then((b) => alive && setClipBuf(b));
    // 次の動画の音も先に用意しておく
    const nextMedia = slides?.[cur + 1]?.media;
    if (nextMedia?.kind === 'video' && !nextMedia.missing) void videoAudio(nextMedia.id);
    return () => {
      alive = false;
      bgm.current?.stopClip();
    };
  }, [curVideoId, cur, slides]);
  useEffect(() => {
    const p = bgm.current;
    const v = curVideo;
    if (!clipBuf || !p || !v || finished) return;
    // 動画が動き出したら、その位置から音を鳴らす
    const start = () => p.playClip(clipBuf, v.currentTime);
    if (!v.paused && v.readyState >= 3) start();
    else v.addEventListener('playing', start, { once: true });
    return () => v.removeEventListener('playing', start);
  }, [clipBuf, curVideo, audioReady, finished]);
  useEffect(() => {
    if (finished) bgm.current?.stopClip();
  }, [finished]);

  /** ひとめぐり：タップで音を出す（iPhone ではタップの中で音を起こす） */
  const soundOn = () => {
    setMuted(false);
    if (!bgm.current) {
      // BGM なしでも、動画の音のために音の出口を起こしておく
      const p = new BgmPlayer();
      p.unlock();
      bgm.current = p;
      setAudioReady((n) => n + 1);
      if (bgmChoice !== 'none') void p.play(bgmChoice);
    }
  };

  const restart = () => {
    if (bgm.current) {
      bgm.current.resume();
      if (bgmChoice !== 'none') void bgm.current.play(bgmChoice);
    }
    setPrev(null);
    setCur(0);
    setBgs([0]);
    clock.current = { t: 0, dwell: dwellFor(0), leaving: false };
    curKey.current = slides?.[0]?.key ?? null;
    leave.current = null;
    setPaused(false);
    setFinished(false);
  };

  const onTap = (e: React.MouseEvent) => {
    const x = e.clientX / window.innerWidth;
    if (x < 0.25) back();
    else if (x > 0.75) next();
    else setPaused((p) => !p);
  };

  /** 何を流しているか（「2026年8月14日〜16日」など。再生前の画面と、再生の始まりに小さく出す） */
  const playTitle =
    filter.memory && filter.memory !== 'sample-memory'
      ? slides?.[0]?.memory.sealedUntil
        ? '未来への手紙'
        : `この思い出${slides?.[0] ? `（${formatDate(slides[0].memory.date)}）` : ''}`
      : describeFilter(filter);

  if (!slides) return <div className="player" />;

  if (!slides.length) {
    return (
      <div className="player center">
        <p>再生できる思い出がありません</p>
        <button className="btn" onClick={() => history.back()}>
          戻る
        </button>
      </div>
    );
  }

  if (!started) {
    return (
      <div className="player center intro">
        <div className="intro-mark" />
        <p className="intro-brand">めぐる</p>
        <p className="intro-sub">{playTitle}</p>
        <p className="intro-count">
          {formatDate(slides[0].date)}
          {slides.at(-1)!.date - slides[0].date > 864e5 / 2 && <> 〜 {formatDate(slides.at(-1)!.date)}</>}
          <br />
          {memCount}件の思い出
        </p>
        <button
          className="btn primary big"
          onClick={() => {
            clock.current = { t: 0, dwell: dwellFor(0), leaving: false };
            // iPhone では、このタップの中で音を起こしておく必要がある（BGM なしでも、動画の音に使う）
            const p = new BgmPlayer();
            p.unlock();
            bgm.current = p;
            setAudioReady((n) => n + 1);
            if (bgmChoice !== 'none') {
              setBgmStatus('♪ BGMを準備中…');
              void p.play(bgmChoice).then((ok) => {
                if (bgm.current !== p) return;
                setBgmStatus(ok ? undefined : `BGMを再生できませんでした（${p.lastError || '理由不明'}）`);
              });
            }
            setStarted(true);
          }}
        >
          ▶ はじめる
        </button>
        <BgmPicker dark />
        <button className="btn" onClick={() => navigate(`/export?${query}`)}>
          🎬 動画にして共有
        </button>
        <label className="switch">
          <input type="checkbox" checked={showDate} onChange={(e) => setShowDate(e.target.checked)} />
          <span>再生中に写真の日付を表示する</span>
        </label>
        <button className="btn ghost" onClick={() => history.back()}>
          戻る
        </button>
      </div>
    );
  }

  const current = slides[cur];
  const curPalette = palettes[current.key] ?? DEFAULT_PALETTE;

  return (
    <div className={`player soumatou ${paused ? 'is-paused' : ''}`}>
      {/* 背景：写真の色から作ったグラデーション。切り替わるとゆっくり移り変わる */}
      {bgs.map((n) => (
        <Background key={`bg${n}`} slide={slides[n]} palette={palettes[slides[n].key]} mode={seasonMode} />
      ))}
      <div className="motes" aria-hidden="true">
        <div className="motes-a" style={{ color: curPalette.glow1 }}>
          {STAR_MOTES.map((m, k) => (
            <span key={k} style={moteStyle(m)} />
          ))}
        </div>
      </div>
      {/* 季節の光：ときどき・少しだけ。写真の言葉・色・撮影した時期から判断する（迷ったら出さない） */}
      <AccentLayer key={`accent-${current.key}`} slide={current} palette={palettes[current.key]} mode={seasonMode} intervalMs={photoIntervalMs(current, timing)} />

      <div className="stage" onClick={finished ? undefined : onTap}>
        {/* 再生の始まりに、何を流しているかを小さく出して、ふわっと消す */}
        {!digest && <div className="play-title">{playTitle}</div>}
        {current.memory.tags.length > 0 && (
          <div key={current.memory.id} className="memory-date">
            <span>{current.memory.tags.map((t) => `#${t}`).join('  ')}</span>
          </div>
        )}

        {/* 消えていく写真と今の写真を、同じ並びの中に key つきで置く。
            こうすると、今の写真が「消えていく写真」になっても部品が作り直されず、
            漂い・字幕・ズームがそのまま続く（作り直すと、画像の読み込み直しと動きのやり直しで「ビクッ」となる） */}
        {[...new Set([prev, cur])]
          .filter((n): n is number => n !== null && !!slides[n])
          .map((n) => {
            const isCur = n === cur;
            const sl = slides[n];
            return (
              <SlideView
                key={sl.key}
                slide={sl}
                index={n}
                vw={vw}
                vh={vh}
                leaving={isCur ? finished : true}
                playing={isCur && !paused && !finished}
                muted={!isCur || muted || clipBuf !== null}
                onVideo={isCur ? setCurVideo : undefined}
                motion={motions.get(sl.key)}
                getProgress={progressOf(sl.key)}
                captionStyle={captionStyle}
                showDate={showDate}
                ago={!!filter.day}
                shape={shape}
                onImage={isCur ? onPalette : undefined}
                onVideoDuration={isCur ? onVideoDuration : undefined}
                onVideoEnded={isCur ? onVideoEnded : undefined}
              />
            );
          })}

        {paused && !finished && <div className="pause-mark">❚❚</div>}
        {bgmStatus && <div className="bgm-status">{bgmStatus}</div>}
      </div>

      <div className="player-top">
        <div className="progress">
          <div ref={progressRef} className="progress-bar" />
        </div>
        {digest ? (
          <div className="digest-bar">
            <div className="digest-title">
              今日のひとめぐり
              <span>過去の思い出から</span>
            </div>
            {muted && (
              <button className="pill" onClick={soundOn}>
                ♪ 音を出す
              </button>
            )}
            <button className="pill skip" onClick={() => navigate('/', true)}>
              スキップ ›
            </button>
          </div>
        ) : (
        <div className="player-buttons">
          <button
            className={`pill ${showDate ? 'on' : ''}`}
            onClick={() => setShowDate(!showDate)}
            aria-pressed={showDate}
            aria-label="日付の表示"
          >
            日付
          </button>
          <button className={`pill ${menu ? 'on' : ''}`} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="表示時間を変える">
            ⏱ {timing.sec}秒
          </button>
          <button onClick={() => setMuted((m) => !m)} aria-label={muted ? '音を出す' : '消音'}>
            {muted ? '🔇' : '🔊'}
          </button>
          <button onClick={() => history.back()} aria-label="閉じる">
            ✕
          </button>
        </div>
        )}
        {menu && !digest && (
          <div className="player-menu">
            <PhotoTimePicker dark />
            <button className="btn small" onClick={() => setMenu(false)}>
              閉じる
            </button>
          </div>
        )}
      </div>

      {digest && !finished && (
        <button className="digest-off" onClick={() => (setDailyDigest(false), navigate('/', true))}>
          次から表示しない
        </button>
      )}

      {finished && (
        <div className="ending">
          <AfterPlay
            slides={slides}
            digest={!!digest}
            filter={filter}
            onRestart={digest ? undefined : restart}
            onClose={() => (digest ? navigate('/', true) : history.back())}
          />
        </div>
      )}
    </div>
  );
}

/** 写真1枚分：ふわっと現れ、漂い、ふわっと消える。コメントは写真の下についていく */
function SlideView({
  slide,
  index,
  vw,
  vh,
  leaving,
  playing,
  muted,
  showDate,
  ago,
  shape,
  onImage,
  onVideoDuration,
  onVideoEnded,
  onVideo,
  motion,
  getProgress,
  captionStyle,
}: {
  /** 字幕の文字（手書き風など） */
  captionStyle?: React.CSSProperties;
  onVideo?: (v: HTMLVideoElement | null) => void;
  /** 写真の動き（ゆっくり寄る・引く） */
  motion?: Motion;
  getProgress?: () => number;
  slide: Slide;
  index: number;
  vw: number;
  vh: number;
  leaving: boolean;
  playing: boolean;
  muted: boolean;
  showDate: boolean;
  /** ◯年前の今日：日付の横に「◯年前」を出す */
  ago?: boolean;
  /** 写真の形 */
  shape: PhotoShape;
  onImage?: (key: string, img: HTMLImageElement) => void;
  onVideoDuration?: (i: number, sec: number) => void;
  onVideoEnded?: (i: number) => void;
}) {
  const p = useMemo(() => place(slide.key, vw, vh), [slide.key, vw, vh]);
  const timing = usePhotoTiming();
  const media = slide.media;
  const { url, missing } = useStoredUrl(media && !media.missing ? media.id : undefined);
  const lost = !!media && (media.missing || missing);

  return (
    <div className={`slide ${leaving ? 'out' : 'in'}`}>
      <div
        className="drift"
        style={{
          left: p.x,
          top: p.y,
          width: p.d,
          ['--dx' as string]: `${p.dx.toFixed(1)}px`,
          ['--dy' as string]: `${p.dy.toFixed(1)}px`,
          ['--dur' as string]: `${driftMs(slide, timing)}ms`,
        }}
      >
        <div className="circle-wrap" style={{ height: p.d }}>
          {(!media || lost) && (
            <div className="circle-text" style={{ width: p.d, height: p.d }}>
              {lost ? '画像が見つかりません' : slide.memory.text}
            </div>
          )}
          {!lost && media?.kind === 'photo' && url && (
            <CircleImage src={url} diameter={p.d} shape={shape} shapeKey={slide.key} motion={motion} getProgress={getProgress} onLoad={(img) => onImage?.(slide.key, img)} />
          )}
          {!lost && media?.kind === 'video' && url && (
            <CircleVideo
              src={url}
              diameter={p.d}
              shape={shape}
              shapeKey={slide.key}
              playing={playing}
              muted={muted}
              onDuration={(s) => onVideoDuration?.(index, s)}
              onEnded={() => onVideoEnded?.(index)}
              onVideo={onVideo}
            />
          )}
        </div>
        {((slide.comment && media) || showDate) && (
          <div className="slide-caption" style={{ left: p.commentLeft, width: p.commentWidth, top: p.d * CAPTION_TOP[shape] - 6 }}>
            {showDate && (
              <p className="slide-date">
                {formatDot(slide.date)}
                {ago && ` ・ ${new Date().getFullYear() - new Date(slide.date).getFullYear()}年前`}
              </p>
            )}
            {slide.comment && media && (
              <p className="slide-comment" style={captionStyle}>
                {slide.comment}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** 写真の色合いで作る背景：ぼかした写真＋光のグラデーション */
function Background({ slide, palette: pal, mode }: { slide: Slide; palette?: Palette; mode: SeasonMode }) {
  const palette = pal ?? DEFAULT_PALETTE;
  // 季節の色は、季節がはっきりしているときだけ、うっすら重ねる（迷ったら重ねない）
  const accent = pal ? accentFor(slide, pal, mode) : null;
  const m = slide.media;
  const { url } = useStoredUrl(m && !m.missing && m.hasThumb ? thumbKey(m.id) : undefined);
  return (
    <div className="bg" style={{ backgroundColor: palette.base }}>
      {url && <img className="bg-photo" src={url} alt="" />}
      {accent && <div className="bg-season" style={{ background: tintCss(ACCENT_SEASON[accent]) }} />}
      <div
        className="bg-glow"
        style={{
          background: `radial-gradient(ellipse 70% 50% at 22% 28%, ${palette.glow1} 0%, transparent 70%),
            radial-gradient(ellipse 65% 55% at 80% 74%, ${palette.glow2} 0%, transparent 70%)`,
        }}
      />
      <div className="bg-vignette" />
    </div>
  );
}

/**
 * 季節の光（ときどき・少しだけ）。星と同じ、ぼんやりした光の粒が3〜6個、ゆっくり漂う。
 * 写真が出てから2秒ほどで現れ、写真より先に消える。
 * 粒は、ぼかした丸（あらかじめ描いた模様）を、位置・大きさ・透明度だけで動かす（毎コマぼかしを計算しない）。
 */
function AccentLayer({ slide, palette, mode, intervalMs }: { slide: Slide; palette?: Palette; mode: SeasonMode; intervalMs: number }) {
  // 写真の色がわかってから判断する（色と合わない季節は出さない）
  const show = palette ? accentShow(slide, palette, mode) : null;
  if (!show) return null;
  const outAt = Math.max(ACCENT_DELAY_MS + ACCENT_FADE_MS, intervalMs - ACCENT_END_EARLY_MS - ACCENT_FADE_MS);
  return (
    <div
      className={`accent-layer accent-${show.accent}`}
      aria-hidden="true"
      style={{
        ['--in-delay' as string]: `${ACCENT_DELAY_MS}ms`,
        ['--fade' as string]: `${ACCENT_FADE_MS}ms`,
        ['--out-delay' as string]: `${outAt}ms`,
      }}
    >
      <div className="accent-out">
        {show.dots.map((d, i) => (
          <span
            key={i}
            style={{
              left: `${(d.x * 100).toFixed(1)}%`,
              top: `${(d.y * 100).toFixed(1)}%`,
              width: d.size,
              height: d.size,
              color: d.color,
              ['--dx' as string]: `${d.dx.toFixed(0)}px`,
              ['--dy' as string]: `${d.dy.toFixed(0)}px`,
              animationDuration: `${d.dur.toFixed(1)}s`,
              animationDelay: `${(-d.phase * d.dur).toFixed(1)}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
