import { useRef, useState } from 'react';
import { VoiceSheet } from './VoiceSheet';
import { useVoiceSheetOpener } from './VoiceText';
import { clearDraft, loadDraft, saveDraft } from '../lib/draft';
import { newId, saveMemory } from '../data/repository';
import { readSetting } from '../lib/settings';
import { navigate } from '../router';

/**
 * 一覧の「🎙 話して入力」：別のページに移らず、画面の下から入力パネルを出して、すぐキーボードを出す。
 * 話した言葉は、そのまま「言葉だけの記録」として保存するか、写真も選んで記録にできる。
 * 書きかけは端末に取っておく（閉じても、次に開いたとき戻る）。
 */
const DRAFT = 'quick';

export function useQuickVoice(onSaved: () => void) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [state, setState] = useState<{ hint: boolean } | null>(null);
  const [text, setTextState] = useState('');
  const [busy, setBusy] = useState(false);
  const setText = (v: string) => {
    setTextState(v);
    saveDraft(DRAFT, { text: v, captions: {} });
  };
  const opener = useVoiceSheetOpener(area, (hint) => {
    // 書きかけがあれば戻してから開く（同じ描き直しの中で）
    setTextState(loadDraft(DRAFT)?.text ?? '');
    setState({ hint });
  });

  async function save() {
    if (!text.trim()) return;
    setBusy(true);
    const now = Date.now();
    await saveMemory({ id: newId(), text: text.trim(), tags: readSetting('lastTags'), date: now, mediaIds: [], createdAt: now, updatedAt: now }, []);
    clearDraft(DRAFT);
    setBusy(false);
    setState(null);
    setTextState('');
    onSaved();
  }

  /** 写真も選ぶ：言葉を新しい記録の書きかけに移して、記録の画面へ */
  function withPhotos() {
    saveDraft('new', { text, captions: {} });
    clearDraft(DRAFT);
    setState(null);
    navigate('/new');
  }

  const sheet = state && (
    <VoiceSheet
      ref={area}
      title="話して入力"
      value={text}
      onChange={setText}
      onClose={() => setState(null)}
      placeholder="その時の気持ちを、一言でも"
      showHint={state.hint}
      actions={
        <>
          <button type="button" className="btn" onClick={withPhotos}>
            📷 写真も選ぶ
          </button>
          <button type="button" className="btn primary big" disabled={busy || !text.trim()} onClick={save}>
            保存する
          </button>
        </>
      }
    />
  );
  return { open: opener, sheet };
}
