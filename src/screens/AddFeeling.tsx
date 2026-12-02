import { useEffect, useRef, useState } from 'react';
import { getMediaFor, getMemory, updateMemoryText } from '../data/repository';
import type { MediaItem, Memory } from '../data/types';
import { Thumb } from '../components/Thumb';
import { VoiceText } from '../components/VoiceText';
import { FeelingChips, appendWord } from '../components/FeelingChips';
import { formatDate } from '../lib/format';
import { clearDraft, loadDraft, saveDraft } from '../lib/draft';

/** 写真だけで保存した記録に、あとから気持ちを足す画面（声でも文字でも） */
export function AddFeeling({ id }: { id: string }) {
  const [memory, setMemory] = useState<Memory>();
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const m = await getMemory(id);
      if (!m) return history.back();
      setMemory(m);
      // 書きかけて保存していなかった言葉があれば戻す
      const d = loadDraft(`feel:${id}`);
      setText(d && d.at > m.updatedAt ? d.text : m.text);
      setMedia(await getMediaFor(m));
      ready.current = true;
    })();
  }, [id]);
  // 書きかけの言葉を取っておく（保存し忘れても消えないように）
  const ready = useRef(false);
  useEffect(() => {
    if (!ready.current) return;
    const t = setTimeout(() => ready.current && saveDraft(`feel:${id}`, { text, captions: {} }), 400);
    return () => clearTimeout(t);
  }, [text, id]);

  async function save() {
    setBusy(true);
    await updateMemoryText(id, text.trim());
    ready.current = false;
    clearDraft(`feel:${id}`);
    history.back();
  }

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn ghost" onClick={() => history.back()}>
          キャンセル
        </button>
        <h1 className="title">気持ちを足す</h1>
        <button className="btn primary" disabled={busy || !text.trim()} onClick={save}>
          保存
        </button>
      </header>
      <main className="form">
        {memory && <p className="feel-date">{formatDate(memory.date)}</p>}
        {media.length > 0 && (
          <div className="feel-strip">
            {media.slice(0, 8).map((m) => (
              <Thumb key={m.id} item={m} />
            ))}
          </div>
        )}
        <section>
          <h2 className="label">その時の気持ち</h2>
          <VoiceText value={text} onChange={setText} rows={5} placeholder="一言でOK（例：うれしかった！）" />
          <FeelingChips onPick={(w) => setText((t) => appendWord(t, w))} />
        </section>
      </main>
    </div>
  );
}
