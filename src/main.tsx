import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { migrateLegacyMedia, requestPersistentStorage } from './data/repository';
import { clearOldBgmCache } from './lib/music';
import './styles.css';

requestPersistentStorage();
// 前の版でアプリの中で作ったBGMの取り置きは、もう使わないので片づける
void clearOldBgmCache();

/* 新しい版が届いたら、開いた直後だけ自動で読み込み直す。
 * アプリは一度取っておいた古い画面から開くため、新しい版が届いても、その回は古いまま表示される。
 * そのままSafariで「ホーム画面に追加」をすると、古いアイコンが使われてしまう。
 * 使っている途中（書き出し・バックアップなど）を邪魔しないよう、開いてから20秒以内で、一覧の画面のときだけにする。 */
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const openedAt = Date.now();
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const onTimeline = location.hash === '' || location.hash === '#/' || location.hash.startsWith('#/?');
    if (reloaded || !onTimeline || Date.now() - openedAt > 20_000) return;
    reloaded = true;
    location.reload();
  });
}

// 以前の版で保存したデータを新しい保存形式に移してから画面を出す
migrateLegacyMedia()
  .catch(() => {})
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
