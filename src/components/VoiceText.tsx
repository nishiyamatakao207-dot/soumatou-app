import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { VoiceSheet } from './VoiceSheet';
import { noteMicHintShown, shouldShowMicHint } from '../lib/micHint';

/**
 * 文字入力欄＋「🎙 話して入力」ボタン。
 * ボタンを押すと、画面の下から入力パネルが出て、すぐキーボードが出る（iPhone のキーボードの🎤で話す）。
 * ＝「ボタン → キーボードの🎤」の2タップで話せる。
 * （アプリの中の音声認識は、iPhone で2回目以降に反応しなくなることがあるため使わない）
 */
export function VoiceText({
  value,
  onChange,
  placeholder,
  rows = 4,
  compact,
  sheetTitle = '話して入力',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  compact?: boolean;
  /** 入力パネルの見出し */
  sheetTitle?: string;
}) {
  const sheetArea = useRef<HTMLTextAreaElement>(null);
  const [sheet, setSheet] = useState<{ hint: boolean } | null>(null);
  const open = useVoiceSheetOpener(sheetArea, (hint) => setSheet({ hint }));

  return (
    <div className={`voicetext ${compact ? 'compact' : ''}`}>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows} placeholder={placeholder} />
      <button type="button" className={`btn mic ${compact ? 'small' : 'big'}`} onMouseDown={(e) => e.preventDefault()} onClick={open}>
        🎙 話して入力
      </button>
      <p className="muted small voice-hint-text">キーボードの🎤で話すと、言葉が文字になります</p>
      {sheet && (
        <VoiceSheet
          ref={sheetArea}
          title={sheetTitle}
          value={value}
          onChange={onChange}
          onClose={() => setSheet(null)}
          placeholder={placeholder}
          showHint={sheet.hint}
          actions={
            <button type="button" className="btn primary big" onClick={() => setSheet(null)}>
              完了
            </button>
          }
        />
      )}
    </div>
  );
}

/**
 * 「話して入力」パネルを開く処理を作る。
 * iPhone は、ボタンのタップの処理の中で（待ったりページを移ったりせずに）入力欄を focus() したときだけキーボードを出す。
 * そこで flushSync でパネルをその場で画面に出してから、すぐ focus() する。
 */
export function useVoiceSheetOpener(area: React.RefObject<HTMLTextAreaElement | null>, show: (hint: boolean) => void) {
  return () => {
    const hint = shouldShowMicHint();
    if (hint) noteMicHintShown();
    flushSync(() => show(hint));
    const el = area.current;
    if (!el) return;
    el.focus();
    // 書いてある文字の最後にカーソルを置く（続けて話せるように）
    el.setSelectionRange(el.value.length, el.value.length);
  };
}
