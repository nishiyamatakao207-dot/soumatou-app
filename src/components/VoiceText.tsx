import { useEffect, useRef, useState } from 'react';
import { KeyboardMicHint } from './KeyboardMicHint';
import { noteMicHintShown, shouldShowMicHint } from '../lib/micHint';

/**
 * 文字入力欄＋「声で入力」ボタン。
 * 「声で入力」は、iPhone のキーボードの音声入力（🎤）を使う：ボタンを押すと入力欄にカーソルを置いてキーボードを出し、
 * はじめの数回は「キーボードの🎤を押して話してください」と案内する。
 * （アプリの中の音声認識は、iPhone で2回目以降に反応しなくなることがあるため使わない）
 */
export function VoiceText({
  value,
  onChange,
  placeholder,
  rows = 4,
  compact,
  keyboardNow,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  compact?: boolean;
  /** 画面を開いたらすぐキーボードを出す（一覧の「声で入力」から来たとき） */
  keyboardNow?: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [hint, setHint] = useState(false);

  /** キーボードを出して、案内を出す（ボタンを押したその場で呼ぶ：iPhone はそうしないとキーボードが出ない） */
  const openKeyboard = () => {
    const el = area.current;
    if (!el) return;
    el.focus();
    // 書いてある文字の最後にカーソルを置く（続けて話せるように）
    el.setSelectionRange(el.value.length, el.value.length);
    if (shouldShowMicHint()) {
      noteMicHintShown();
      setHint(true);
    }
  };

  useEffect(() => {
    if (keyboardNow) openKeyboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboardNow]);

  return (
    <div className={`voicetext ${compact ? 'compact' : ''}`}>
      <textarea
        ref={area}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setHint(false)}
        rows={rows}
        placeholder={placeholder}
        enterKeyHint="done"
      />
      <button type="button" className={`btn mic ${compact ? 'small' : 'big'}`} onMouseDown={(e) => e.preventDefault()} onClick={openKeyboard}>
        🎙 声で入力
      </button>
      <p className="muted small voice-hint-text">キーボードの🎤で話すと、言葉が文字になります</p>
      {hint && <KeyboardMicHint onClose={() => setHint(false)} />}
    </div>
  );
}
