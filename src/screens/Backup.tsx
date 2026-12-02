import { useEffect, useRef, useState } from 'react';
import {
  BackupSpaceError,
  NeedPasswordError,
  WrongPasswordError,
  backupSummary,
  clearBackupTemp,
  createBackup,
  inspectRestoreSet,
  lastBackupAt,
  lastBackupInfo,
  markBackedUp,
  partMB,
  restoreBackup,
  setBackupRunning,
  shrinkPartMB,
  wasBackupInterrupted,
  type BackupPart,
  type BackupProgress,
  type BackupStep,
  type BackupSummary,
  type RestoreResult,
} from '../lib/backup';
import { formatDate } from '../lib/format';

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)}MB`;

interface Problem {
  title: string;
  reason?: string;
  next: string;
}

/** 残り時間の目安の言い方 */
function etaText(sec: number) {
  if (sec < 50) return '残り 1分たらず';
  const m = Math.round(sec / 60);
  return `残り 約${m}分`;
}

const STEPS: { step: BackupStep; label: string; pw?: boolean }[] = [
  { step: 'prepare', label: '準備' },
  { step: 'key', label: '鍵を作る', pw: true },
  { step: 'pack', label: '写真と動画をまとめる' },
  { step: 'finish', label: 'ファイルを準備' },
  { step: 'done', label: '保存の準備ができました' },
];

/** 画面が消えないようにする（できる端末だけ）。iPhoneは画面が消えると作業が止まるため */
async function keepAwake(): Promise<() => void> {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    const lock = await wl?.request('screen');
    return () => void lock?.release().catch(() => {});
  } catch {
    return () => {};
  }
}

/** バックアップを作る・戻す画面 */
export function Backup() {
  const [summary, setSummary] = useState<BackupSummary>();
  const [last, setLast] = useState(lastBackupAt());
  const [lastInfo, setLastInfo] = useState(lastBackupInfo());
  const [usePassword, setUsePassword] = useState(true);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string>();

  // 作る
  const [making, setMaking] = useState(false);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [parts, setParts] = useState<BackupPart[] | null>(null);
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [saveNote, setSaveNote] = useState<string>();
  const [interrupted, setInterrupted] = useState(false);
  const timing = useRef({ start: 0, packStart: 0, packRatio: 0, lastAt: 0 });
  const [, tick] = useState(0);

  // 戻す
  const fileRef = useRef<HTMLInputElement>(null);
  const [restoreFiles, setRestoreFiles] = useState<File[] | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [restorePw, setRestorePw] = useState('');
  const [restored, setRestored] = useState<RestoreResult | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<BackupProgress | null>(null);

  useEffect(() => {
    backupSummary().then(setSummary);
    // 前回、作っている途中でアプリが止まった（画面が読み込み直された）ようなら、今回は小さく分ける
    if (wasBackupInterrupted()) {
      shrinkPartMB();
      setBackupRunning(false);
      setInterrupted(true);
    }
    void clearBackupTemp();
    return () => {
      setBackupRunning(false);
      void clearBackupTemp();
    };
  }, []);

  // 残り時間・止まっていないかの表示を、1秒ごとに更新
  useEffect(() => {
    if (!making) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [making]);

  const pwOk = !usePassword || (pw.length >= 6 && pw === pw2);
  const busy = making || !!restoreProgress;

  function onProgress(p: BackupProgress) {
    const now = performance.now();
    const t = timing.current;
    if (p.step === 'pack' && !t.packStart) {
      t.packStart = now;
      t.packRatio = p.ratio;
    }
    t.lastAt = now;
    setProgress(p);
  }

  async function make() {
    setError(undefined);
    setProblem(null);
    setParts(null);
    setSaved(new Set());
    setSaveNote(undefined);
    setInterrupted(false);
    setMaking(true);
    timing.current = { start: performance.now(), packStart: 0, packRatio: 0, lastAt: performance.now() };
    setProgress({ ratio: 0, step: 'prepare', label: 'まとめる準備をしています' });
    setBackupRunning(true);
    const release = await keepAwake();
    try {
      const made = await createBackup(usePassword ? pw : null, onProgress, { sizes: summary?.sizes });
      setParts(made);
    } catch (e) {
      void clearBackupTemp();
      if (e instanceof BackupSpaceError) {
        setProblem({
          title: 'iPhoneの空き容量が足りません',
          reason: `バックアップを作るあいだ、写真と動画と同じくらいの空き（約${summary ? mb(summary.bytes) : '…'}）が一時的に必要です。`,
          next: '設定 → 一般 → iPhoneストレージ で空きを作ってから、もう一度「バックアップを作る」を押してください。',
        });
      } else {
        setProblem({
          title: 'バックアップを作れませんでした',
          reason: (e instanceof Error && (e.message || e.name)) || String(e),
          next: 'もう一度「バックアップを作る」を押してください。何度も止まるときは、ほかのアプリを閉じるか、iPhoneを再起動してから試してください。',
        });
      }
    } finally {
      release();
      setBackupRunning(false);
    }
  }

  function closeSheet() {
    if (parts && saved.size < parts.length && !confirm('まだ保存していないファイルがあります。閉じると、もう一度作り直すことになります。閉じますか？')) return;
    setMaking(false);
    setProgress(null);
    setProblem(null);
    setParts(null);
    void clearBackupTemp();
  }

  function markSaved(index: number) {
    setSaved((prev) => {
      const next = new Set(prev).add(index);
      if (parts && next.size === parts.length) {
        const info = { files: parts.length, bytes: parts.reduce((n, p) => n + p.file.size, 0) };
        markBackedUp(info);
        setLast(Date.now());
        setLastInfo(info);
      }
      return next;
    });
  }

  function download(part: BackupPart) {
    const url = URL.createObjectURL(part.file);
    const a = document.createElement('a');
    a.href = url;
    a.download = part.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    markSaved(part.index);
    setSaveNote('ダウンロードを始めました。「ファイル」アプリの「ダウンロード」フォルダに入ります。');
  }

  /** iPhoneは、ボタンを押した直後でないと共有メニューを出せない。なので、ここでは待たずにすぐ呼ぶ */
  function savePart(part: BackupPart) {
    setSaveNote(undefined);
    const canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [part.file] });
    if (!canShare) {
      download(part);
      return;
    }
    navigator.share({ files: [part.file] }).then(
      () => markSaved(part.index),
      (e: unknown) => {
        const name = e instanceof DOMException ? e.name : '';
        if (name === 'AbortError') setSaveNote('保存をやめました。もう一度「保存する」を押してください。');
        else if (name === 'NotAllowedError') setSaveNote('共有メニューを開けませんでした。もう一度「保存する」を押してください。');
        else setSaveNote('共有メニューが使えませんでした。下の「ダウンロードで保存」をお試しください。');
      },
    );
  }

  async function pickRestore(list: File[]) {
    setError(undefined);
    setRestored(null);
    setNeedPw(false);
    setRestorePw('');
    setRestoreFiles(null);
    if (!list.length) return;
    try {
      const set = await inspectRestoreSet(list);
      if (set.missing.length) {
        setError(
          `このバックアップは${set.parts}つのファイルに分かれています。${set.missing.join('・')}番目のファイルが選ばれていません。全部のファイルをまとめて選んでください。`,
        );
        return;
      }
      setRestoreFiles(set.files);
      if (set.manifest.encryption) setNeedPw(true);
      else await runRestore(set.files, null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '読み込めませんでした');
    }
  }

  async function runRestore(files: File[], password: string | null) {
    setError(undefined);
    setRestoreProgress({ ratio: 0, label: '読み込んでいます' });
    const release = await keepAwake();
    try {
      const r = await restoreBackup(files, password, setRestoreProgress);
      setRestored(r);
      setNeedPw(false);
      setRestoreFiles(null);
      setSummary(await backupSummary());
    } catch (e) {
      if (e instanceof WrongPasswordError) setError('パスワードが違います');
      else if (e instanceof NeedPasswordError) setNeedPw(true);
      else setError(`戻せませんでした（${e instanceof Error ? e.message : e}）`);
    } finally {
      release();
    }
    setRestoreProgress(null);
  }

  // 残り時間の目安
  let eta = '';
  let stalled = false;
  if (making && progress && !parts && !problem) {
    const t = timing.current;
    const now = performance.now();
    if (t.packStart && progress.ratio - t.packRatio > 0.02 && now - t.packStart > 3000) {
      const rate = (progress.ratio - t.packRatio) / (now - t.packStart);
      eta = etaText((1 - progress.ratio) / rate / 1000);
    }
    stalled = now - t.lastAt > 60_000;
  }

  const totalSaved = parts ? parts.reduce((n, p) => n + p.file.size, 0) : 0;
  const nextPart = parts?.find((p) => !saved.has(p.index));
  const allSaved = !!parts && !nextPart;
  const stepIndex = STEPS.findIndex((s) => s.step === (parts ? 'done' : progress?.step));

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn ghost" onClick={() => history.back()} disabled={busy}>
          ‹ 戻る
        </button>
        <h1 className="title">バックアップ</h1>
        <span style={{ width: 64 }} />
      </header>

      <main className="form">
        <section className="setting backup-info">
          <p>
            記録 {summary?.memories ?? '…'}件 ・ 写真と動画 {summary?.media ?? '…'}個 ・ 約{summary ? mb(summary.bytes) : '…'}
          </p>
          <p className={last ? 'muted small' : 'error small'}>
            {last
              ? `前回のバックアップ：${formatDate(last)}${lastInfo ? `（${lastInfo.files > 1 ? `${lastInfo.files}つのファイル・合計 ` : ''}${mb(lastInfo.bytes)}）` : ''}`
              : 'まだバックアップしていません'}
          </p>
          <p className="muted small">
            思い出はこの端末の中だけに保存されています（iCloud には自動で保存されません）。ときどきバックアップを作って、iCloud Drive などに保管してください。
          </p>
          <ul className="backup-notes small">
            <li>ホーム画面の<strong>アプリのアイコンを削除</strong>したり、iPhoneの設定で Safari の<strong>「履歴とWebサイトデータを消去」</strong>をしたりすると、記録が消えます。</li>
            <li><strong>機種変更</strong>のときは、新しいiPhoneでこのアプリを開き、下の「バックアップから戻す」で、保管したファイルから戻してください。</li>
          </ul>
        </section>

        {interrupted && (
          <p className="backup-warn small">
            前回、バックアップを作っている途中でアプリが止まったようです（写真や動画が多く、iPhoneのメモリが足りなくなった可能性があります）。今回は、ファイルをもっと小さく（{partMB()}MBごとに）分けて作ります。
          </p>
        )}

        {/* ---- 作る ---- */}
        <section className="setting">
          <h2 className="label">バックアップを作る</h2>
          <label className="setting-row">
            <span>
              <strong>パスワードで鍵をかける（おすすめ）</strong>
              <small>家族の写真や、まだ開けていない手紙の中身を守ります。パスワードを忘れると戻せなくなるので、必ず控えてください。</small>
            </span>
            <input type="checkbox" className="toggle" checked={usePassword} onChange={(e) => setUsePassword(e.target.checked)} />
          </label>
          {usePassword && (
            <div className="letter-fields">
              <label className="field">
                <span className="label">パスワード（6文字以上）</span>
                <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
              </label>
              <label className="field">
                <span className="label">もう一度</span>
                <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </label>
              {pw2 && pw !== pw2 && <p className="error small">パスワードが一致しません</p>}
            </div>
          )}
          {summary && summary.bytes > partMB() * 1024 * 1024 && (
            <p className="muted small">
              データが大きいので、{partMB()}MBごとに<strong>約{Math.ceil(summary.bytes / (partMB() * 1024 * 1024))}つのファイルに分けて</strong>作ります。戻すときは、全部のファイルをまとめて選びます。
            </p>
          )}
          <button className="btn primary big" onClick={make} disabled={busy || !pwOk || !summary?.memories}>
            ⤓ バックアップを作る
          </button>
        </section>

        {/* ---- 戻す ---- */}
        <section className="setting">
          <h2 className="label">バックアップから戻す</h2>
          <p className="muted small">この端末にない記録だけを足します。今ある記録はそのまま残ります（同じ記録が2つになることはありません）。</p>
          <p className="muted small">
            いくつかに分けて保存したときは、<strong>全部のファイルをまとめて</strong>選んでください（「ファイル」の画面で右上の「選択」を押すと、いくつも選べます）。
          </p>
          <button className="btn big" onClick={() => fileRef.current?.click()} disabled={busy}>
            ファイルを選んで戻す
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".meguru,application/zip,application/octet-stream"
            hidden
            onChange={(e) => (pickRestore([...(e.target.files ?? [])]), (e.target.value = ''))}
          />
          {needPw && restoreFiles && (
            <form
              className="letter-fields"
              onSubmit={(e) => {
                e.preventDefault();
                void runRestore(restoreFiles, restorePw);
              }}
            >
              {restoreFiles.length > 1 && <p className="muted small">{restoreFiles.length}つのファイルを、順番に読み込みます。</p>}
              <label className="field">
                <span className="label">このバックアップのパスワード</span>
                <input type="password" autoComplete="current-password" value={restorePw} onChange={(e) => setRestorePw(e.target.value)} />
              </label>
              <button className="btn primary big" type="submit" disabled={busy || !restorePw}>
                戻す
              </button>
            </form>
          )}
          {restored && (
            <p className="backup-made">
              ✓ {restored.added}件の記録を戻しました
              {restored.skipped > 0 && `（すでにあった${restored.skipped}件はそのまま）`}
            </p>
          )}
          {restoreProgress && (
            <div className="export-progress" aria-live="polite">
              <div className="bar">
                <div className="bar-fill" style={{ transform: `scaleX(${restoreProgress.ratio.toFixed(3)})` }} />
              </div>
              <p>
                {restoreProgress.label} {Math.floor(restoreProgress.ratio * 100)}%
              </p>
              <p className="muted small">この画面を閉じないでください</p>
            </div>
          )}
        </section>

        {error && <p className="error">{error}</p>}
      </main>

      {/* ---- 作っている間・保存するまでの画面（どこまでスクロールしていても見えるように、上に重ねて出す） ---- */}
      {making && (
        <div className="backup-sheet-wrap" role="dialog" aria-modal="true" aria-label="バックアップ">
          <div className="backup-sheet" aria-live="polite">
            {problem ? (
              <>
                <h2>⚠️ {problem.title}</h2>
                {problem.reason && <p className="muted small">理由：{problem.reason}</p>}
                <p>{problem.next}</p>
                <div className="backup-sheet-actions">
                  <button className="btn primary big" onClick={make}>
                    もう一度作る
                  </button>
                  <button className="btn big" onClick={closeSheet}>
                    閉じる
                  </button>
                </div>
              </>
            ) : !parts ? (
              <>
                <h2>バックアップを作っています</h2>
                <ol className="backup-steps">
                  {STEPS.filter((s) => !s.pw || usePassword).map((s) => {
                    const i = STEPS.indexOf(s);
                    return (
                      <li key={s.step} className={i < stepIndex ? 'done' : i === stepIndex ? 'now' : ''}>
                        {i < stepIndex ? '✓ ' : ''}
                        {s.label}
                      </li>
                    );
                  })}
                </ol>
                <p className="backup-now">{progress?.label}</p>
                {progress?.detail && <p className="muted small">{progress.detail}</p>}
                <div className="bar">
                  <div className="bar-fill" style={{ transform: `scaleX(${(progress?.ratio ?? 0).toFixed(3)})` }} />
                </div>
                <p className="backup-pct">
                  {Math.floor((progress?.ratio ?? 0) * 100)}%{eta && <span className="muted">　{eta}</span>}
                </p>
                <p className="backup-keep">この画面を閉じないでください。画面を消したり、ほかのアプリに切り替えたりすると、止まることがあります。</p>
                {stalled && (
                  <p className="error small">
                    1分以上、進んでいません。大きな動画を処理しているのかもしれません。しばらく待っても変わらないときは、アプリを閉じて開き直し、もう一度お試しください（次は小さく分けて作ります）。
                  </p>
                )}
              </>
            ) : (
              <>
                <h2>{allSaved ? '✓ 保存できました' : '✓ 保存の準備ができました'}</h2>
                <ul className="backup-files">
                  {parts.map((p) => (
                    <li key={p.index} className={saved.has(p.index) ? 'saved' : ''}>
                      <span>
                        {saved.has(p.index) ? '✓ ' : ''}
                        {p.name}
                      </span>
                      <span className="muted">{mb(p.file.size)}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted small">
                  {parts.length > 1 ? `${parts.length}つのファイル・` : ''}合計 {mb(totalSaved)}
                  {usePassword && '・鍵つき'}
                </p>
                {nextPart ? (
                  <>
                    <button className="btn primary big" onClick={() => savePart(nextPart)}>
                      保存する{parts.length > 1 && `（${nextPart.index} / ${parts.length}）`}
                    </button>
                    <p className="backup-guide small">
                      共有メニューが開いたら、<strong>「"ファイル"に保存」</strong>を選び、iCloud Drive などの場所を選んで「保存」を押してください。
                      {parts.length > 1 && '分けたファイルは、全部同じ場所に保存してください。1つ保存するごとに、このボタンをもう一度押します。'}
                    </p>
                    {saveNote && <p className="error small">{saveNote}</p>}
                    <details className="small">
                      <summary>共有メニューが出ないとき</summary>
                      <p className="muted">ダウンロードで保存できます（「ファイル」アプリの「ダウンロード」フォルダに入ります）。</p>
                      <button className="btn" onClick={() => download(nextPart)}>
                        ダウンロードで保存{parts.length > 1 && `（${nextPart.index} / ${parts.length}）`}
                      </button>
                    </details>
                  </>
                ) : (
                  <>
                    <p>
                      「前回のバックアップ：{formatDate(Date.now())}」に更新しました。
                      {parts.length > 1 && '戻すときは、この全部のファイルをまとめて選んでください。'}
                    </p>
                    <p className="muted small">念のため、「ファイル」アプリで、保存した場所にファイルがあり、大きさが上と同じかを確かめてください。</p>
                    {saveNote && <p className="muted small">{saveNote}</p>}
                  </>
                )}
                <button className="btn big" onClick={closeSheet}>
                  閉じる
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
