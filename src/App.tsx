import { useEffect, useState } from 'react';
import { Onboarding } from './components/Onboarding';
import { markOnboarded, onboarded } from './lib/firstRun';
import { ensureSamples } from './lib/sample';
import { navigate, useRoute } from './router';
import { Timeline } from './screens/Timeline';
import { Editor } from './screens/Editor';
import { Player } from './screens/Player';
import { Export } from './screens/Export';
import { AddFeeling } from './screens/AddFeeling';
import { Settings } from './screens/Settings';
import { Letter } from './screens/Letter';
import { Backup } from './screens/Backup';
import { VoiceCheck } from './screens/VoiceCheck';
import { readSetting } from './lib/settings';
import { DIGEST_AGAIN_MS, digestAvailable } from './lib/digest';
import { shouldAnnounce } from './lib/onThisDay';
import { readyLettersToAnnounce } from './lib/letterNotice';

/** 一覧画面にいるときだけ、「今日のひとめぐり」に切り替える */
async function maybeShowDigest() {
  // はじめての案内が終わるまでは流さない
  if (!readSetting('dailyDigest') || !onboarded()) return;
  const h = location.hash.replace(/^#/, '');
  const onTimeline = h === '' || h === '/' || h.startsWith('/?');
  if (!onTimeline) return;
  // 「未来への手紙」「◯年前の今日」のお知らせがある日は、そちらを優先する（一覧画面に出る）
  if ((await readyLettersToAnnounce()).length || (await shouldAnnounce())) return;
  // 「戻る」で同じ一覧が2回出ないよう、履歴を置きかえる
  if (await digestAvailable()) navigate('/digest', true);
}

export function App() {
  const route = useRoute();
  /** はじめて開いたときの案内を出すか */
  const [firstGuide, setFirstGuide] = useState(() => !onboarded());
  // はじめて開いたとき（記録がまだないとき）、サンプルの思い出を入れる
  useEffect(() => {
    void ensureSamples().catch(() => {});
  }, []);

  // アプリを開いたとき・しばらくぶりに戻ってきたときに流す
  useEffect(() => {
    void maybeShowDigest();
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= DIGEST_AGAIN_MS) void maybeShowDigest();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const screen = renderRoute(route);
  return (
    <>
      {screen}
      {firstGuide && route.name === 'timeline' && (
        <Onboarding
          onDone={() => {
            markOnboarded();
            setFirstGuide(false);
          }}
        />
      )}
    </>
  );
}

function renderRoute(route: ReturnType<typeof useRoute>) {
  switch (route.name) {
    case 'guide':
      return (
        <>
          <Timeline query="" />
          <Onboarding mode={route.a2hs ? 'a2hs' : 'review'} onDone={() => history.back()} />
        </>
      );
    case 'new':
      return <Editor key={route.voice ? 'voice' : route.keyboard ? 'kb' : 'new'} voice={route.voice} keyboard={route.keyboard} />;
    case 'feel':
      return <AddFeeling id={route.id} />;
    case 'edit':
      return <Editor key={route.id} id={route.id} />;
    case 'play':
      return <Player query={route.query} />;
    case 'digest':
      return <Player key="digest" query="" digest />;
    case 'export':
      return <Export query={route.query} />;
    case 'settings':
      return <Settings />;
    case 'backup':
      return <Backup />;
    case 'voicecheck':
      return <VoiceCheck />;
    case 'letter':
      return <Letter key={route.id} id={route.id} />;
    default:
      return <Timeline query={route.query} />;
  }
}
