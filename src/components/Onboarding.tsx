import { useEffect, useState } from 'react';
import { inIOSSafari, dismissA2hs } from '../lib/firstRun';
import { realMemoryCount } from '../lib/sample';
import { navigate } from '../router';

/* はじめて開いたときの案内（数枚のスライド）。設定の「使い方の案内」からも見返せる。 */

/** iPhone の共有ボタン（四角から上向きの矢印） */
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className="ob-share">
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17.5 10H16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** 「ホーム画面に追加」の手順（図つき） */
export function AddToHomeSteps({ hasRecords }: { hasRecords: boolean }) {
  return (
    <div className="ob-steps">
      <ol>
        <li>
          <span className="ob-num">1</span>
          <span>
            画面の下（または上）の <b className="ob-key"><ShareIcon /> 共有ボタン</b> を押す
          </span>
        </li>
        <li>
          <span className="ob-num">2</span>
          <span>
            メニューを下になぞって <b className="ob-key">⊞ ホーム画面に追加</b> を押す
          </span>
        </li>
        <li>
          <span className="ob-num">3</span>
          <span>
            右上の <b className="ob-key">追加</b> を押す
          </span>
        </li>
        <li>
          <span className="ob-num">4</span>
          <span>
            これからは、ホーム画面の <span className="ob-app ob-app-small">め</span>「めぐる」のアイコンから開く
          </span>
        </li>
      </ol>
      {hasRecords && (
        <p className="ob-warn">
          このSafariにある記録は、ホーム画面のアプリには<b>自動で移りません</b>。先にここで「バックアップ」を作り、ホーム画面のアプリで「バックアップから戻す」をしてください。
        </p>
      )}
    </div>
  );
}

interface Slide {
  title: string;
  body: React.ReactNode;
}

/**
 * 案内のスライド。
 * mode：first＝はじめて開いたとき／review＝設定から見返す／a2hs＝ホーム画面への追加の手順だけ
 */
export function Onboarding({ mode = 'first', onDone }: { mode?: 'first' | 'review' | 'a2hs'; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [hasRecords, setHasRecords] = useState(false);
  useEffect(() => {
    realMemoryCount().then((n) => setHasRecords(n > 0));
  }, []);
  const safari = inIOSSafari();

  const slides: Slide[] = [
    {
      title: '「めぐる」へようこそ',
      body: (
        <ul className="ob-list">
          <li>
            <span className="ob-icon">📷</span>
            <span>
              写真・動画と、<b>その時の気持ち</b>を残せます。
              <small>一言だけ・声だけ・写真だけでも大丈夫</small>
            </span>
          </li>
          <li>
            <span className="ob-icon">▶</span>
            <span>
              残した思い出が<b>走馬灯のように流れて</b>、ゆったり見返せます。
              <small>BGM・字幕つき。サンプルの思い出で試せます</small>
            </span>
          </li>
          <li>
            <span className="ob-icon">🎬</span>
            <span>
              <b>動画にして家族に送ったり</b>、何年も先に開く<b>未来への手紙</b>にしたりできます。
            </span>
          </li>
        </ul>
      ),
    },
    {
      title: '記録は、このiPhoneの中だけに',
      body: (
        <>
          <div className="ob-figure">
            <div className="ob-phone">
              <span className="ob-phone-label">このiPhone</span>
              <span className="ob-phone-items">📷 📝 🎬</span>
              <span className="ob-phone-sub">めぐるの記録</span>
            </div>
            <div className="ob-cloud">
              {/* 雲に×（インターネットには送らない） */}
              <svg viewBox="0 0 64 44" width="64" height="44" aria-hidden="true">
                <path d="M18 38h30a10 10 0 0 0 1-19.9A14 14 0 0 0 22 14a11 11 0 0 0-4 24z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
                <path d="M24 16l16 16M40 16 24 32" stroke="#e2735f" strokeWidth="3.5" strokeLinecap="round" />
              </svg>
              <small>インターネット
                <br />
                には送りません</small>
            </div>
          </div>
          <p>
            写真や言葉は、このiPhoneの中だけに保存されます。外に出さないので安心です。
            <br />
            そのかわり、<b>iPhoneの中から消えると、元に戻せません</b>。
          </p>
        </>
      ),
    },
    {
      title: 'Safariとホーム画面のアプリは、記録が別々',
      body: (
        <>
          <div className="ob-figure ob-two">
            <div className="ob-box">
              <span className="ob-box-icon">🧭</span>
              <b>Safariで開いためぐる</b>
              <small>記録 A</small>
            </div>
            <div className="ob-wall">
              <span>別々</span>
            </div>
            <div className="ob-box">
              <span className="ob-box-icon ob-app">め</span>
              <b>ホーム画面のめぐる</b>
              <small>記録 B</small>
            </div>
          </div>
          <p>
            同じiPhoneでも、片方で残した記録は、もう片方には出てきません。
            <br />
            <b>どちらか一方で使いましょう</b>。おすすめは、記録が消えにくい<b>ホーム画面のアプリ</b>です。
          </p>
        </>
      ),
    },
    {
      title: '機種変更の前には、バックアップ',
      body: (
        <>
          <div className="ob-figure ob-flow">
            <span className="ob-step">📱<small>今のiPhone</small></span>
            <span className="ob-arrow">→</span>
            <span className="ob-step">📦<small>バックアップ</small></span>
            <span className="ob-arrow">→</span>
            <span className="ob-step">☁<small>iCloud Drive</small></span>
            <span className="ob-arrow">→</span>
            <span className="ob-step">📱<small>新しいiPhone</small></span>
          </div>
          <p>
            記録はiCloudには自動で保存されません。<b>設定 →「バックアップ」</b>でファイルを作り、iCloud Driveなどに保管してください。新しいiPhoneでは、そのファイルから戻せます。
          </p>
          <p className="ob-note">アプリのアイコンを削除したときや、Safariの「履歴とWebサイトデータを消去」をしたときも、記録は消えてしまいます。</p>
        </>
      ),
    },
  ];
  // Safari で開いているときは、最後にホーム画面への追加をおすすめする
  if (safari || mode === 'a2hs') {
    slides.push({
      title: 'ホーム画面に追加して使うのがおすすめ',
      body: (
        <>
          <p>記録を始める前に、ホーム画面に追加しておくと、記録が消えにくくなり、ふつうのアプリのように開けます。</p>
          <AddToHomeSteps hasRecords={hasRecords} />
        </>
      ),
    });
  } else {
    slides.push({
      title: 'さっそく始めましょう',
      body: (
        <ul className="ob-list">
          <li>
            <span className="ob-icon">▶</span>
            <span>
              まずは<b>サンプルの思い出</b>を再生して、走馬灯を見てみましょう。
              <small>サンプルは、一覧からワンタップで消せます</small>
            </span>
          </li>
          <li>
            <span className="ob-icon">＋</span>
            <span>
              最初の記録は、<b>写真を選んで保存するだけ</b>でOK。
              <small>気持ちの言葉は、あとから足せます</small>
            </span>
          </li>
        </ul>
      ),
    });
  }
  const shown = mode === 'a2hs' ? slides.slice(-1) : slides;
  const s = shown[Math.min(i, shown.length - 1)];
  const last = i >= shown.length - 1;
  const a2hsSlide = (safari || mode === 'a2hs') && last;

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-label="使い方の案内">
      <div className="ob-sheet">
        <div className="ob-top">
          {shown.length > 1 && (
            <div className="ob-dots" aria-hidden="true">
              {shown.map((_, k) => (
                <span key={k} className={k === i ? 'on' : ''} />
              ))}
            </div>
          )}
          {!last && (
            <button className="btn ghost small" onClick={() => setI(shown.length - 1)}>
              とばす
            </button>
          )}
        </div>
        <h2 className="ob-title">{s.title}</h2>
        <div className="ob-body">{s.body}</div>
        <div className="ob-actions">
          {i > 0 && (
            <button className="btn" onClick={() => setI(i - 1)}>
              ‹ 戻る
            </button>
          )}
          {!last ? (
            <button className="btn primary big" onClick={() => setI(i + 1)}>
              次へ ›
            </button>
          ) : a2hsSlide ? (
            <div className="ob-final">
              {hasRecords && (
                <button className="btn primary big" onClick={() => (onDone(), navigate('/backup'))}>
                  先にバックアップを作る
                </button>
              )}
              <button className={`btn big ${hasRecords ? '' : 'primary'}`} onClick={onDone}>
                追加しました／あとで追加する
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  dismissA2hs();
                  onDone();
                }}
              >
                このままSafariで使う
              </button>
            </div>
          ) : (
            <button className="btn primary big" onClick={onDone}>
              {mode === 'review' ? '閉じる' : 'はじめる'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
