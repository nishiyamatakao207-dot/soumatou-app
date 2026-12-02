import { forwardRef, useEffect, useState, type ReactNode } from 'react';
import { NO_MIC_HELP } from '../lib/micHint';

/**
 * 画面の下から出る「話して入力」のパネル。
 * 別のページに移らず、今の画面の上に出す。キーボードが出たら、その上に乗るように位置を合わせる。
 * 開くときは、ボタンのタップの処理の中で、パネルを表示してすぐ入力欄を focus() する（openVoiceSheet を参照）。
 * そうすると iPhone では、ボタン1回でキーボードが出て、あとはキーボードの🎤を押すだけになる。
 */
export const VoiceSheet = forwardRef<
  HTMLTextAreaElement,
  {
    title: string;
    value: string;
    onChange: (v: string) => void;
    onClose: () => void;
    placeholder?: string;
    /** 「キーボードの🎤を押して話してください」の案内を出すか */
    showHint: boolean;
    /** 下のボタン（保存など） */
    actions: ReactNode;
  }
>(function VoiceSheet({ title, value, onChange, onClose, placeholder, showHint, actions }, ref) {
  /** キーボードの高さ（画面の見えている部分の大きさから求める） */
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const place = () => setKb(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
  }, []);
  const [hint, setHint] = useState(showHint);

  return (
    <div className="voice-sheet-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div className="voice-sheet-backdrop" onClick={onClose} />
      <div className="voice-sheet" style={{ bottom: kb }}>
        <div className="voice-sheet-head">
          <strong>{title}</strong>
          <button type="button" className="btn ghost small" onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
            閉じる
          </button>
        </div>
        <textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} rows={5} placeholder={placeholder} enterKeyHint="done" />
        {hint ? (
          <div className="voice-sheet-hint" role="status">
            <button type="button" className="mic-bubble-close" aria-label="案内を閉じる" onMouseDown={(e) => e.preventDefault()} onClick={() => setHint(false)}>
              ✕
            </button>
            <b>キーボードの🎤を押して、話してください。</b>
            <br />
            🎤は、すぐ下のキーボードの右下（機種によってはスペースの左）にあります。
            <span className="mic-bubble-arrow" aria-hidden="true">↘</span>
          </div>
        ) : null}
        <p className="voice-sheet-help">{NO_MIC_HELP}</p>
        <div className="voice-sheet-actions">{actions}</div>
      </div>
    </div>
  );
});
