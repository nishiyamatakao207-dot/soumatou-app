import { useEffect, useState } from 'react';
import { a2hsDismissed, dismissA2hs, inIOSSafari, isStandalone } from '../lib/firstRun';
import { SAMPLE_ID, deleteSample, hasSample, realMemoryCount } from '../lib/sample';
import { filterToQuery } from '../lib/filter';
import { navigate } from '../router';

/** Safari で開いているとき：ホーム画面への追加を、やさしくおすすめする（「このまま使う」で出さない） */
export function HomeScreenTip() {
  const [show, setShow] = useState(() => inIOSSafari() && !a2hsDismissed());
  const [hasRecords, setHasRecords] = useState(false);
  useEffect(() => {
    if (show) realMemoryCount().then((n) => setHasRecords(n > 0));
  }, [show]);
  // 案内のスライドで「このままSafariで使う」を選んだら、すぐ消す
  useEffect(() => {
    const on = () => setShow(false);
    window.addEventListener('meguru-a2hs-dismissed', on);
    return () => window.removeEventListener('meguru-a2hs-dismissed', on);
  }, []);
  if (!show) return null;
  return (
    <div className="first-card a2hs">
      <p>
        <b>ホーム画面に追加して使うのがおすすめです。</b>記録が消えにくくなり、ふつうのアプリのように開けます。
        {hasRecords && (
          <>
            <br />
            <small>今のSafariの記録は、ホーム画面のアプリには自動で移りません。追加したら、バックアップから移してください。</small>
          </>
        )}
      </p>
      <div className="row">
        <button className="btn small primary" onClick={() => navigate('/guide?step=a2hs')}>
          追加の手順を見る
        </button>
        <button
          className="btn small ghost"
          onClick={() => {
            dismissA2hs();
            setShow(false);
          }}
        >
          このまま使う
        </button>
      </div>
    </div>
  );
}

/** ホーム画面のアプリで、記録がまだないとき：Safari から移す方法 */
export function MoveFromSafariHint() {
  if (!isStandalone()) return null;
  return (
    <p className="muted small move-hint">
      Safariで記録していた場合は、Safariで「設定 → バックアップ」からファイルを作り、ここで「バックアップから戻す」をすると移せます。
    </p>
  );
}

/** サンプルの思い出があるとき：再生してみる・ワンタップで消す */
export function SampleCard() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const check = () => void hasSample().then(setShow);
    check();
    window.addEventListener('meguru-data-changed', check);
    return () => window.removeEventListener('meguru-data-changed', check);
  }, []);
  if (!show) return null;
  return (
    <div className="first-card sample">
      <p>
        <b>サンプルの思い出が入っています。</b>まずは走馬灯を見てみましょう。
      </p>
      <div className="row">
        <button className="btn small primary" onClick={() => navigate(`/play?${filterToQuery({ tags: [], period: 'all', memory: SAMPLE_ID })}`)}>
          ▶ 走馬灯を見てみる
        </button>
        <button
          className="btn small ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await deleteSample();
            setShow(false);
          }}
        >
          サンプルを消す
        </button>
      </div>
    </div>
  );
}
