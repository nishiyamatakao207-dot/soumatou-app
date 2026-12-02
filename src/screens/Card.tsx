import { useEffect, useState } from 'react';
import { cardBlob, drawCard, loadCardSource, type CardSource } from '../lib/card';
import { SHAPE_OPTIONS, type PhotoShape } from '../lib/shape';
import { ensureCaptionFont } from '../lib/captionFont';
import { useSetting } from '../lib/settings';

/** 1枚カードを作って、共有・保存する画面 */
/** caption：記録の画面で、まだ保存していない言葉（あれば、こちらを使う） */
export function Card({ mediaId, caption }: { mediaId: string; caption?: string }) {
  const [shapeSetting] = useSetting('photoShape');
  const [shape, setShape] = useState<PhotoShape>(shapeSetting);
  const [showDate, setShowDate] = useState(true);
  const [mark, setMark] = useSetting('cardMark');
  const [seasonMode] = useSetting('seasonMode');
  const [captionFont] = useSetting('captionFont');
  const [src, setSrc] = useState<CardSource | null | undefined>();
  const [made, setMade] = useState<{ file: File; url: string }>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    loadCardSource(mediaId).then((s) => setSrc(s && caption != null ? { ...s, caption } : s));
  }, [mediaId, caption]);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    let url = '';
    (async () => {
      // 字幕の文字を、字幕の分だけ読み込んでから描く（読み込めないときは、いつもの文字で）
      const fontOk = await ensureCaptionFont(captionFont, [src.caption]);
      if (!alive) return;
      const blob = await cardBlob(drawCard(src, { shape, showDate, mark, seasonMode, captionFont, fontOk }));
      if (!alive) return;
      const d = new Date(src.date);
      const name = `meguru_card_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.jpg`;
      url = URL.createObjectURL(blob);
      setMade({ file: new File([blob], name, { type: 'image/jpeg' }), url });
    })();
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, shape, showDate, mark, seasonMode, captionFont]);

  const canShare = !!made && typeof navigator.canShare === 'function' && navigator.canShare({ files: [made.file] });
  async function share() {
    if (!made) return;
    setNotice(undefined);
    try {
      await navigator.share({ files: [made.file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setNotice('共有メニューを開けませんでした。下の画像を長押しして保存してください');
    }
  }

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn ghost" onClick={() => history.back()}>
          ‹ 戻る
        </button>
        <h1 className="title">1枚カード</h1>
        <span style={{ width: 64 }} />
      </header>
      <main className="form card-screen">
        {src === null && <p className="error">この写真は読み込めませんでした</p>}
        {made ? <img className="card-preview" src={made.url} alt="できあがったカード" /> : src !== null && <div className="card-preview loading">カードを作っています…</div>}
        <div className="chips">
          {SHAPE_OPTIONS.map((o) => (
            <button key={o.value} className={`chip ${shape === o.value ? 'on' : ''}`} onClick={() => setShape(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
        <label className="switch dark">
          <input type="checkbox" checked={showDate} onChange={(e) => setShowDate(e.target.checked)} />
          <span>日付を入れる</span>
        </label>
        <label className="switch dark">
          <input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} />
          <span>隅に小さく「めぐる」と入れる</span>
        </label>
        {canShare && (
          <button className="btn primary big" onClick={share}>
            LINEなどに送る・写真に保存
          </button>
        )}
        {made && (
          <a className={`btn big ${canShare ? '' : 'primary'}`} href={made.url} download={made.file.name}>
            画像を保存する
          </a>
        )}
        <p className="muted small">共有メニューの「画像を保存」で写真アプリに入ります。上の画像を長押しして保存することもできます。</p>
        {notice && <p className="error">{notice}</p>}
      </main>
    </div>
  );
}
