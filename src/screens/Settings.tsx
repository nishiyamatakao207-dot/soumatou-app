import { useEffect, useState } from 'react';
import { BgmPicker } from '../components/BgmPicker';
import { ShapePicker } from '../components/ShapePicker';
import { PhotoTimePicker } from '../components/PhotoTimePicker';
import { StorageCard } from '../components/StorageCard';
import { CaptionFontPicker } from '../components/CaptionFontPicker';
import { SEASON_MODE_OPTIONS } from '../lib/seasonAccent';
import { prefersReducedMotion } from '../lib/motion';
import { MIC_HINT_TIMES, resetMicHint } from '../lib/micHint';
import { digestAvailable } from '../lib/digest';
import { useSetting } from '../lib/settings';
import { navigate } from '../router';
import { lastBackupAt } from '../lib/backup';
import { formatDate } from '../lib/format';

/** 設定 */
export function Settings() {
  const [dailyDigest, setDailyDigest] = useSetting('dailyDigest');
  const [showDate, setShowDate] = useSetting('showDate');
  const [onThisDay, setOnThisDay] = useSetting('onThisDay');
  const [hintReset, setHintReset] = useState(false);
  const [seasonMode, setSeasonMode] = useSetting('seasonMode');
  const [photoMotion, setPhotoMotion] = useSetting('photoMotion');
  const [videoCompress, setVideoCompress] = useSetting('videoCompress');
  const [canDigest, setCanDigest] = useState(false);
  const last = lastBackupAt();
  useEffect(() => {
    digestAvailable().then(setCanDigest);
  }, []);

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn ghost" onClick={() => history.back()}>
          ‹ 戻る
        </button>
        <h1 className="title">設定</h1>
        <span style={{ width: 64 }} />
      </header>
      <main className="form">
        <section className="setting">
          <label className="setting-row">
            <span>
              <strong>今日のひとめぐり</strong>
              <small>アプリを開いたとき、過去の思い出からランダムに約1分の走馬灯を流します</small>
            </span>
            <input type="checkbox" className="toggle" checked={dailyDigest} onChange={(e) => setDailyDigest(e.target.checked)} />
          </label>
          <button className="btn" disabled={!canDigest} onClick={() => navigate('/digest')}>
            ▶ 今すぐ見る
          </button>
          {!canDigest && <p className="muted small">写真が3枚以上になると見られます。</p>}
        </section>
        <section className="setting">
          <label className="setting-row">
            <span>
              <strong>◯年前の今日</strong>
              <small>去年やおととしの同じ日の記録があれば、アプリを開いたときにお知らせします</small>
            </span>
            <input type="checkbox" className="toggle" checked={onThisDay} onChange={(e) => setOnThisDay(e.target.checked)} />
          </label>
        </section>
        <section className="setting">
          <label className="setting-row">
            <span>
              <strong>写真の日付を表示</strong>
              <small>再生中、字幕の上に小さく日付を出します</small>
            </span>
            <input type="checkbox" className="toggle" checked={showDate} onChange={(e) => setShowDate(e.target.checked)} />
          </label>
        </section>
        <section className="setting">
          <ShapePicker />
        </section>
        <section className="setting">
          <PhotoTimePicker />
        </section>
        <section className="setting">
          <CaptionFontPicker />
        </section>
        <section className="setting">
          <fieldset className="choice bare">
            <legend>
              <strong>季節の光</strong>
            </legend>
            {SEASON_MODE_OPTIONS.map((o) => (
              <label key={o.value} className="choice-row">
                <input type="radio" name="seasonMode" checked={seasonMode === o.value} onChange={() => setSeasonMode(o.value)} />
                <span>
                  <strong>{o.label}</strong>
                  <small>{o.note}</small>
                </span>
              </label>
            ))}
          </fieldset>
        </section>
        <section className="setting">
          <fieldset className="choice bare">
            <legend>
              <strong>写真の動き</strong>
            </legend>
            <label className="choice-row">
              <input type="radio" name="photoMotion" checked={photoMotion === 'gentle'} onChange={() => setPhotoMotion('gentle')} />
              <span>
                <strong>ゆっくり動く（おすすめ）</strong>
                <small>枠はそのままで、中の写真だけがゆっくり寄ったり引いたりします（写真によっては動かしません）</small>
              </span>
            </label>
            <label className="choice-row">
              <input type="radio" name="photoMotion" checked={photoMotion === 'still'} onChange={() => setPhotoMotion('still')} />
              <span>
                <strong>動かさない</strong>
                <small>写真の中は動かしません</small>
              </span>
            </label>
            {prefersReducedMotion() && <p className="muted small">iPhoneの「視差効果を減らす」がオンなので、いまは動かさない設定になっています。</p>}
          </fieldset>
        </section>
        <section className="setting">
          <BgmPicker />
        </section>
        <section className="setting">
          <div className="setting-row" role="button" tabIndex={0} onClick={() => (resetMicHint(), setHintReset(true))}>
            <span>
              <strong>「話して入力」の案内をもう一度出す</strong>
              <small>
                「話して入力」は、iPhoneのキーボードの🎤（音声入力）を使います。はじめの{MIC_HINT_TIMES}回だけ出る「キーボードの🎤を押して話してください」の案内を、また出します。
                {hintReset && ' ✓ 次から出します'}
              </small>
            </span>
            <span className="chev">›</span>
          </div>
        </section>
        <section className="setting">
          <div className="setting-row" onClick={() => navigate('/guide')} role="button" tabIndex={0}>
            <span>
              <strong>使い方の案内を見る</strong>
              <small>はじめに出た案内（記録の保存場所・ホーム画面への追加・バックアップ）をもう一度見られます</small>
            </span>
            <span className="chev">›</span>
          </div>
        </section>
        <section className="setting">
          <StorageCard />
        </section>
        <section className="setting">
          <fieldset className="choice bare">
            <legend>
              <strong>動画を取り込むとき</strong>
            </legend>
            <label className="choice-row">
              <input type="radio" name="videoCompress" checked={videoCompress} onChange={() => setVideoCompress(true)} />
              <span>
                <strong>縮めて保存する（おすすめ）</strong>
                <small>スマホで見るのに十分な画質（720p）にします。容量が約5分の1〜10分の1になり、1分の動画で約20MBです。縮めるのに少し時間がかかります</small>
              </span>
            </label>
            <label className="choice-row">
              <input type="radio" name="videoCompress" checked={!videoCompress} onChange={() => setVideoCompress(false)} />
              <span>
                <strong>元の画質のまま保存する</strong>
                <small>きれいなまま残せますが、容量を多く使います（1分で約60〜170MB。100MBまで）</small>
              </span>
            </label>
          </fieldset>
        </section>
        <section className="setting">
          <div className="setting-row" onClick={() => navigate('/backup')} role="button" tabIndex={0}>
            <span>
              <strong>バックアップ</strong>
              <small>{last ? `前回のバックアップ：${formatDate(last)}` : 'まだバックアップしていません'}</small>
            </span>
            <span className="chev">›</span>
          </div>
        </section>
        <p className="muted small app-version">めぐる　版：{__BUILD__}</p>
        <p className="muted small app-version">BGM：Geminiで作成</p>
      </main>
    </div>
  );
}
