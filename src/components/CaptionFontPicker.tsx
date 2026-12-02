import { useEffect, useState } from 'react';
import { CAPTION_FONTS, CAPTION_FONT_ORDER, DEFAULT_FONT, SAMPLE_TEXT, loadPreview, previewFamily, type CaptionFont } from '../lib/captionFont';
import { useSetting } from '../lib/settings';

/** 設定の「字幕の文字」：見本の文字を見ながら選ぶ */
export function CaptionFontPicker() {
  const [font, setFont] = useSetting('captionFont');
  const [ready, setReady] = useState<Partial<Record<CaptionFont, boolean>>>({ default: true });
  useEffect(() => {
    // 見本の文字だけを入れた、とても小さいフォントを読み込む
    for (const id of CAPTION_FONT_ORDER) if (id !== 'default') loadPreview(id).then((ok) => setReady((r) => ({ ...r, [id]: ok })));
  }, []);
  return (
    <fieldset className="choice bare caption-fonts">
      <legend>
        <strong>字幕の文字</strong>
      </legend>
      <p className="muted small">走馬灯の再生・動画の書き出し・1枚カードの、気持ちの言葉に使います。</p>
      {CAPTION_FONT_ORDER.map((id) => {
        const f = CAPTION_FONTS[id];
        const r = ready[id];
        return (
          <label key={id} className={`choice-row font-row ${font === id ? 'on' : ''}`}>
            <input type="radio" name="captionFont" checked={font === id} onChange={() => setFont(id)} />
            <span>
              <strong>{f.label}</strong>
              <span
                className="font-sample"
                style={{ fontFamily: f.family ? `"${previewFamily(id)}", ${DEFAULT_FONT}` : DEFAULT_FONT, fontWeight: f.weight, fontSize: `${17 * f.scale}px` }}
              >
                {r === false ? '（いまは見本を表示できません。電波のあるところでお試しください）' : r ? SAMPLE_TEXT : '見本を読み込んでいます…'}
              </span>
            </span>
          </label>
        );
      })}
      <p className="muted small">手書き風の文字は、はじめて使うときにインターネットから読み込みます（使う文字の分だけ）。読み込めないときは、いつもの文字で表示します。</p>
    </fieldset>
  );
}
