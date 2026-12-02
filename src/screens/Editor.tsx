import { useEffect, useRef, useState } from 'react';
import { deleteMemory, getMediaFor, getMemory, isSealed, listTags, newId, saveMemory } from '../data/repository';
import { dayStart, tomorrow, yearsLater } from '../lib/letter';
import { navigate } from '../router';
import { filterToQuery } from '../lib/filter';
import type { DateSource, MediaDraft, Memory } from '../data/types';
import { Thumb } from '../components/Thumb';
import { TagPicker } from '../components/TagPicker';
import { importFile, isVideoFile } from '../lib/media';
import { formatBytes, lowSpace } from '../lib/storage';
import { readSetting } from '../lib/settings';
import { realMemoryCount } from '../lib/sample';
import { pickPrompt, promptLead } from '../lib/prompts';
import { VoiceText } from '../components/VoiceText';
import { clearDraft, loadDraft, saveDraft } from '../lib/draft';
import { toLocalInput } from '../lib/format';
import { FeelingChips, appendWord } from '../components/FeelingChips';
import { useSetting } from '../lib/settings';



/**
 * 記録の作成・編集。
 */
export function Editor({ id, prompt }: { id?: string; prompt?: string }) {
  /** 思い出のお題（一覧のお題から開いたとき） */
  const [odai, setOdai] = useState(prompt);
  /** 書きかけを取っておく場所（新しい記録／この記録） */
  const draftKey = id ? `edit:${id}` : prompt ? 'new-odai' : 'new';
  /** 書きかけを戻したことの知らせ */
  const [restored, setRestored] = useState(false);
  /** 書きかけを戻すまでは、取っておかない（空で上書きしないように） */
  const draftReady = useRef(false);
  const [lastTags, setLastTags] = useSetting('lastTags');
  const [memory, setMemory] = useState<Memory>();
  const [media, setMedia] = useState<MediaDraft[]>([]);
  const [text, setText] = useState('');
  // 新しい記録では、前回使ったタグを最初から選んでおく
  const [tags, setTags] = useState<string[]>(() => (id ? [] : lastTags));
  const presetTags = !id && lastTags.length > 0;
  const [date, setDate] = useState(() => Date.now());
  /** 日付を自分で変えたら、写真の撮影日で上書きしない */
  const [dateTouched, setDateTouched] = useState(false);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  /** 取り込みの進み具合（動画を縮めているとき） */
  const [importing, setImporting] = useState<{ label: string; ratio: number | null } | null>(null);
  /** 端末の残りが少ないとき、残りの目安（バイト） */
  const [spaceLeft, setSpaceLeft] = useState<number | null>(null);
  useEffect(() => {
    lowSpace().then(setSpaceLeft);
  }, []);
  // 書きかけの言葉を取っておく（保存し忘れても消えないように）
  useEffect(() => {
    if (!draftReady.current) return;
    const t = setTimeout(() => draftReady.current && saveDraft(draftKey, { text, captions: Object.fromEntries(media.map((m) => [m.id, m.caption ?? ''])) }), 400);
    return () => clearTimeout(t);
  }, [text, media, draftKey]);

  /** はじめての記録（サンプル以外にまだ記録がない）：細かい設定はたたんでおく */
  const [firstRecord, setFirstRecord] = useState(false);
  useEffect(() => {
    if (!id) realMemoryCount().then((n) => setFirstRecord(n === 0));
  }, [id]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // 未来への手紙
  const [isLetter, setIsLetter] = useState(false);
  const [letterTo, setLetterTo] = useState('');
  const [openOn, setOpenOn] = useState(() => yearsLater(1));
  const [confirmSeal, setConfirmSeal] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  /** 差し替え中の写真ID */
  const replacing = useRef<string | null>(null);

  useEffect(() => {
    listTags().then(setKnownTags);
    if (!id) {
      // お題から開いたとき：お題を書き出しに入れておく（続けて話したり書いたりできるように）
      if (prompt) {
        setText(promptLead(prompt));
        draftReady.current = true;
        return;
      }
      // 新しい記録：前に書きかけて保存しなかった言葉があれば戻す
      const d = loadDraft('new');
      if (d?.text.trim()) {
        setText(d.text);
        setRestored(true);
      }
      draftReady.current = true;
      return;
    }
    (async () => {
      const m = await getMemory(id);
      if (!m) return history.back();
      // 封をした手紙は、日付が来るまで中身を見せない（封筒の画面へ）
      if (isSealed(m)) return navigate(`/letter/${encodeURIComponent(m.id)}`, true);
      setMemory(m);
      setText(m.text);
      setTags(m.tags);
      setDate(m.date);
      setDateTouched(true);
      const list = await getMediaFor(m);
      // この記録で書きかけて保存しなかった言葉があれば戻す（保存したあとの書きかけだけ）
      const d = loadDraft(`edit:${m.id}`);
      if (d && d.at > m.updatedAt) {
        setText(d.text);
        setMedia(list.map((x) => (d.captions[x.id] != null ? { ...x, caption: d.captions[x.id] } : x)));
        setRestored(true);
      } else setMedia(list);
      draftReady.current = true;
    })();
  }, [id]);

  // 記録の日付は、写真・動画のいちばん古い日付を自動で入れる
  useEffect(() => {
    if (dateTouched) return;
    const taken = media.filter((m) => m.takenAt && m.dateSource !== 'memory').map((m) => m.takenAt!);
    if (taken.length) setDate(Math.min(...taken));
  }, [media, dateTouched]);

  /** 写真1枚の日付を手で直す */
  const setMediaDate = (id: string, t: number) =>
    setMedia((l) => l.map((x) => (x.id === id ? { ...x, takenAt: t, dateSource: 'manual' as const } : x)));

  const sortByDate = () => setMedia((l) => [...l].sort((a, b) => (a.takenAt ?? date) - (b.takenAt ?? date)));
  const outOfOrder = media.some((m, i) => i > 0 && (m.takenAt ?? date) < (media[i - 1].takenAt ?? date));

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setNotice(undefined);
    const added: MediaDraft[] = [];
    const errors: string[] = [];
    const list = Array.from(files);
    const videos = list.filter(isVideoFile);
    const compress = readSetting('videoCompress');
    let v = 0;
    for (const f of list) {
      const isVideo = isVideoFile(f);
      if (isVideo) v++;
      const label =
        isVideo && compress
          ? `動画を縮めています${videos.length > 1 ? `（${v}/${videos.length}本目）` : ''}…`
          : `読み込み中…${list.length > 1 ? `（${added.length + errors.length + 1}/${list.length}）` : ''}`;
      setImporting({ label, ratio: null });
      try {
        added.push(await importFile(f, (r) => setImporting({ label, ratio: r })));
      } catch (e) {
        errors.push(e instanceof Error ? e.message : '読み込めないファイルがありました');
      }
    }
    setImporting(null);
    setMedia((m) => [...m, ...added]);
    if (errors.length) setNotice([...new Set(errors)].join('\n'));
    setBusy(false);
    lowSpace().then(setSpaceLeft);
  }

  /** 見つからなくなった写真を、別のファイルで差し替える（コメントは残す） */
  async function onReplace(files: FileList | null) {
    const targetId = replacing.current;
    replacing.current = null;
    const f = files?.[0];
    if (!f || !targetId) return;
    setBusy(true);
    setNotice(undefined);
    try {
      const fresh = await importFile(f);
      setMedia((list) => list.map((x) => (x.id === targetId ? { ...fresh, caption: x.caption } : x)));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '読み込めませんでした');
    }
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    const now = Date.now();
    const base: Memory = memory
      ? { ...memory, text: text.trim(), tags, date }
      : { id: newId(), text: text.trim(), tags, date, mediaIds: [], createdAt: now, updatedAt: now };
    const m: Memory = isLetter ? { ...base, sealedUntil: dayStart(openOn), letterTo: letterTo.trim() || undefined, openedAt: undefined } : base;
    try {
      setLastTags(tags);
      await saveMemory(
        m,
        media.map((x) => ({
          ...x,
          caption: x.caption?.trim() || undefined,
          // 日付がわからない写真は、記録の日付を使う
          ...(!x.takenAt || x.dateSource === 'memory' ? { takenAt: date, dateSource: 'memory' as const } : {}),
        })),
      );
      // 保存できたので、書きかけは捨てる
      draftReady.current = false;
      clearDraft(draftKey);
      history.back();
    } catch (e) {
      setBusy(false);
      setNotice(
        e instanceof Error && (e.name === 'QuotaExceededError' || e.name === 'QuotaExceeded' || /quota/i.test(e.message))
          ? '端末の保存容量が足りません'
          : e instanceof Error && e.message.includes('保存に失敗')
            ? e.message
            : '保存できませんでした',
      );
    }
  }

  async function remove() {
    if (!memory) return;
    await deleteMemory(memory.id);
    draftReady.current = false;
    clearDraft(draftKey);
    history.back();
  }

  const move = (i: number, d: number) =>
    setMedia((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const canSave = !busy && (media.length > 0 || text.trim().length > 0);
  const letterOk = !!openOn && dayStart(openOn) > Date.now();
  const [oy, om, od] = openOn ? openOn.split('-').map(Number) : [0, 0, 0];

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn ghost" onClick={() => history.back()}>
          キャンセル
        </button>
        <h1 className="title">{memory ? '思い出を編集' : '思い出を記録'}</h1>
        <button className="btn primary" disabled={!canSave || (isLetter && !letterOk)} onClick={() => (isLetter ? setConfirmSeal(true) : save())}>
          保存
        </button>
      </header>

      {confirmSeal && (
        <div className="otd-modal" role="dialog" aria-modal="true" aria-label="封をする">
          <div className="otd-sheet">
            <p className="otd-kicker">未来への手紙</p>
            <h2 className="otd-title" style={{ fontSize: 20 }}>封をしますか？</h2>
            <p className="small">
              {oy}年{om}月{od}日 まで、あなたも含めて誰も中身を見られません。
              <br />
              その日が来たら、アプリを開いたときにお知らせします。
            </p>
            <p className="muted small">
              手紙はこの端末の中だけに保存されます。機種変更や初期化で消えないよう、設定の「バックアップ」で保管してください。
            </p>
            <button
              className="btn primary big"
              onClick={() => {
                setConfirmSeal(false);
                void save();
              }}
            >
              ✉ 封をする
            </button>
            <button className="btn ghost" onClick={() => setConfirmSeal(false)}>
              もう少し書く
            </button>
          </div>
        </div>
      )}

      <main className="form">
        {odai && !memory && (
          <div className="odai-bar">
            <span>
              <small>思い出のお題</small>
              {odai}
            </span>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                const next = pickPrompt(odai);
                // 書き出しがお題のままなら、新しいお題に入れかえる
                setText((t) => (t.startsWith(promptLead(odai)) ? promptLead(next) + t.slice(promptLead(odai).length) : t));
                setOdai(next);
              }}
            >
              ↻ 引き直す
            </button>
            <button
              type="button"
              className="link small"
              onClick={() => {
                setText((t) => (t.startsWith(promptLead(odai)) ? t.slice(promptLead(odai).length) : t));
                setOdai(undefined);
              }}
            >
              お題なし
            </button>
          </div>
        )}
        {memory && memory.mediaIds.length > 0 && (
          <button type="button" className="btn play-record" onClick={() => navigate(`/play?${filterToQuery({ tags: [], period: 'all', memory: memory.id })}`)}>
            ▶ この記録をめぐる
          </button>
        )}
        {restored && (
          <p className="draft-note">
            前に書きかけて保存していなかった言葉を戻しました。
            <button
              type="button"
              className="link"
              onClick={() => {
                setText(memory?.text ?? '');
                if (memory) getMediaFor(memory).then(setMedia);
                clearDraft(draftKey);
                setRestored(false);
              }}
            >
              戻さない
            </button>
          </p>
        )}
        <section>
          <h2 className="label">写真・動画</h2>
          {!memory && <p className="easy-hint">📷 写真だけでも保存できます。✎ 気持ちは、あとから足せます。</p>}
          <div className="media-list">
            {media.map((m, i) => (
              <div key={m.id} className="media-row">
                <div className="media-cell">
                  <Thumb item={m} />
                  {m.missing && (
                    <button
                      type="button"
                      className="btn small replace-btn"
                      onClick={() => {
                        replacing.current = m.id;
                        replaceRef.current?.click();
                      }}
                      disabled={busy}
                    >
                      差し替え
                    </button>
                  )}
                  <div className="media-actions">
                    <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="前へ">‹</button>
                    <button onClick={() => setMedia((l) => l.filter((x) => x.id !== m.id))} aria-label="外す">×</button>
                    <button onClick={() => move(i, 1)} disabled={i === media.length - 1} aria-label="後へ">›</button>
                  </div>
                </div>
                <div className="media-meta">
                  <div className="media-date">
                    <input
                      type="datetime-local"
                      aria-label="この写真の日付"
                      value={toLocalInput(m.takenAt && m.dateSource !== 'memory' ? m.takenAt : date)}
                      onChange={(e) => {
                        const t = new Date(e.target.value).getTime();
                        if (!isNaN(t)) setMediaDate(m.id, t);
                      }}
                    />
                    <span className={`date-source ${weakSource(m) ? 'weak' : ''}`}>{sourceLabel(m)}</span>
                  </div>
                  <VoiceText
                    compact
                    sheetTitle="この写真のコメント"
                    rows={3}
                    value={m.caption ?? ''}
                    onChange={(v) => setMedia((l) => l.map((x) => (x.id === m.id ? { ...x, caption: v } : x)))}
                    placeholder="一言でOK（例：うれしかった！）"
                  />
                  {memory?.mediaIds.includes(m.id) && !m.missing && (
                    <button
                      type="button"
                      className="btn small card-btn"
                      onClick={() => navigate(`/card/${encodeURIComponent(m.id)}?c=${encodeURIComponent(m.caption?.trim() || text.trim())}`)}
                    >
                      🖼 1枚カードにする
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {outOfOrder && (
            <button type="button" className="btn small" onClick={sortByDate}>
              日付順に並べ替える
            </button>
          )}
          <div className="row">
            <button className="btn big" onClick={() => cameraRef.current?.click()} disabled={busy}>
              📷 撮影する
            </button>
            <button className="btn big" onClick={() => libraryRef.current?.click()} disabled={busy}>
              🖼 ライブラリから
            </button>
          </div>
          <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
          <input ref={replaceRef} type="file" accept="image/*,video/*" hidden onChange={(e) => (onReplace(e.target.files), (e.target.value = ''))} />
          <input ref={libraryRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
          {importing ? (
            <div className="import-progress" aria-live="polite">
              <p className="muted small">
                {importing.label}
                {importing.ratio != null && ` ${Math.floor(importing.ratio * 100)}%`}
              </p>
              {importing.ratio != null && (
                <div className="bar">
                  <div className="bar-fill" style={{ transform: `scaleX(${importing.ratio.toFixed(3)})` }} />
                </div>
              )}
              {importing.label.startsWith('動画を縮めて') && <p className="muted small">長い動画は少し時間がかかります。この画面のままお待ちください</p>}
            </div>
          ) : (
            busy && <p className="muted small">読み込み中…</p>
          )}
          {spaceLeft != null && (
            <p className="space-warn">
              この端末で使える容量が少なくなってきました（あと約{formatBytes(spaceLeft)}）。
              <a href="#/backup">バックアップ</a>を作っておくと安心です。
              {!readSetting('videoCompress') && '設定で「動画を縮めて保存する」にすると、容量を節約できます。'}
            </p>
          )}
        </section>

        <section id="feeling-text">
          <h2 className="label">その時の気持ち</h2>
          <VoiceText sheetTitle="その時の気持ち" value={text} onChange={setText} rows={4} placeholder="一言でOK。写真だけ先に保存して、あとから足すこともできます" />
          <FeelingChips onPick={(w) => setText((t) => appendWord(t, w))} />
        </section>

        {(() => {
          const details = (
            <>
        <section>
          <h2 className="label">記録の日付</h2>
          <input
            type="datetime-local"
            value={toLocalInput(date)}
            onChange={(e) => {
              const t = new Date(e.target.value).getTime();
              if (!isNaN(t)) {
                setDate(t);
                setDateTouched(true);
              }
            }}
          />
          <p className="muted small">
            {!dateTouched && media.some((m) => m.takenAt && m.dateSource !== 'memory')
              ? 'いちばん古い写真・動画の日付を自動で入れました。'
              : ''}
            日付がわからない写真や、文字だけの記録はこの日付になります。
          </p>
        </section>

        <section>
          <h2 className="label">タグ</h2>
          {presetTags && tags.length > 0 && <p className="muted small">前回のタグを選んでいます。タップで外せます。</p>}
          <TagPicker value={tags} onChange={setTags} known={knownTags} />
        </section>

        {(!memory || !memory.openedAt) && (
          <section className={`letter-option ${isLetter ? 'on' : ''}`}>
            <label className="setting-row">
              <span>
                <strong>✉ 未来への手紙にする</strong>
                <small>決めた日が来るまで、中身（写真・言葉）を見られなくします。例：子どもが20歳になる日に開く手紙</small>
              </span>
              <input type="checkbox" className="toggle" checked={isLetter} onChange={(e) => setIsLetter(e.target.checked)} />
            </label>
            {isLetter && (
              <div className="letter-fields">
                <label className="field">
                  <span className="label">宛名</span>
                  <input value={letterTo} onChange={(e) => setLetterTo(e.target.value)} placeholder="例：20歳の〇〇へ" maxLength={40} />
                </label>
                <div className="field">
                  <span className="label">開けられる日</span>
                  <div className="chips">
                    {[1, 3, 10, 20].map((n) => (
                      <button key={n} type="button" className={`chip ${openOn === yearsLater(n) ? 'on' : ''}`} onClick={() => setOpenOn(yearsLater(n))}>
                        {n}年後
                      </button>
                    ))}
                  </div>
                  <input type="date" value={openOn} min={tomorrow()} onChange={(e) => setOpenOn(e.target.value)} />
                  {!letterOk && <p className="error small">明日以降の日付を選んでください</p>}
                </div>
              </div>
            )}
          </section>
        )}

            </>
          );
          // はじめての記録では、日付・タグ・手紙などの細かい設定はたたんでおく（そのままで保存できる）
          return firstRecord && !isLetter ? (
            <details className="more-settings">
              <summary>細かい設定（日付・タグ・未来への手紙）は、そのままでも大丈夫です</summary>
              {details}
            </details>
          ) : (
            details
          );
        })()}

        {!memory && (
          <div className="save-bottom">
            <button className="btn primary big" disabled={!canSave || (isLetter && !letterOk)} onClick={() => (isLetter ? setConfirmSeal(true) : save())}>
              保存する
            </button>
            <p className="muted small">{media.length ? '写真だけでも保存できます。気持ちはあとから足せます。' : '写真を選ぶか、一言書くと保存できます。'}</p>
          </div>
        )}

        {notice && <p className="error">{notice}</p>}

        {memory &&
          (confirmDelete ? (
            <div className="confirm">
              <p>この思い出を削除しますか？元に戻せません。</p>
              <div className="row">
                <button className="btn" onClick={() => setConfirmDelete(false)}>
                  やめる
                </button>
                <button className="btn danger" onClick={remove}>
                  削除する
                </button>
              </div>
            </div>
          ) : (
            <button className="btn danger" onClick={() => setConfirmDelete(true)}>
              この思い出を削除
            </button>
          ))}
      </main>
    </div>
  );
}

const SOURCE_LABELS: Record<DateSource, string> = {
  exif: '撮影日（写真のデータ）',
  video: '撮影日（動画のデータ）',
  file: 'ファイルの日付（撮影日が見つかりません）',
  memory: '撮影日が見つかりません（記録の日付）',
  manual: '手で入力した日付',
};

function sourceLabel(m: MediaDraft): string {
  if (!m.takenAt) return SOURCE_LABELS.memory;
  return m.dateSource ? SOURCE_LABELS[m.dateSource] : '以前に保存した日付';
}

/** 撮影日ではない（あてにならない）日付か */
const weakSource = (m: MediaDraft) => !m.takenAt || m.dateSource === 'file' || m.dateSource === 'memory';
