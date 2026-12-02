import { useEffect, useState } from 'react';
import { NO_MIC_HELP } from '../lib/micHint';

/**
 * キーボードのすぐ上に出す吹き出し。「キーボードの🎤を押して話してください」と、マイクのある右下を指す。
 * キーボードの高さは、画面の見えている部分（visualViewport）の大きさから求める。
 */
export function KeyboardMicHint({ onClose }: { onClose: () => void }) {
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const place = () => setBottom(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
    place();
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
    return () => {
      vv.removeEventListener('resize', place);
      vv.removeEventListener('scroll', place);
    };
  }, []);
  return (
    <div className="mic-bubble" style={{ bottom: bottom + 10 }} role="status">
      <button type="button" className="mic-bubble-close" aria-label="案内を閉じる" onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
        ✕
      </button>
      <p>
        <b>キーボードの🎤を押して、話してください。</b>
        <br />
        話した言葉が、入力欄に文字で入ります。🎤は、キーボードの右下（機種によってはスペースの左）にあります。
      </p>
      <p className="mic-bubble-sub">{NO_MIC_HELP}</p>
      <span className="mic-bubble-arrow" aria-hidden="true">↘</span>
    </div>
  );
}
