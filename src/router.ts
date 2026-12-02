import { useEffect, useState } from 'react';

/* とても小さな画面切り替え（URLの # 以降で管理）。
 * 戻るボタンが効き、ネイティブ化してもそのまま動く。 */

export type Route =
  | { name: 'timeline'; query: string }
  | { name: 'new'; prompt?: string }
  | { name: 'feel'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'play'; query: string }
  | { name: 'export'; query: string }
  | { name: 'digest' }
  | { name: 'letter'; id: string }
  | { name: 'settings' }
  | { name: 'backup' }
  | { name: 'guide'; a2hs: boolean }
  | { name: 'card'; mediaId: string; caption?: string };

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const seg = path.split('/').filter(Boolean);
  if (seg[0] === 'new') {
    const q = new URLSearchParams(query);
    // odai：思い出のお題（お題が入った状態で開く）
    return { name: 'new', prompt: q.get('odai') ?? undefined };
  }
  if (seg[0] === 'feel' && seg[1]) return { name: 'feel', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'edit' && seg[1]) return { name: 'edit', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'play') return { name: 'play', query };
  if (seg[0] === 'export') return { name: 'export', query };
  if (seg[0] === 'digest') return { name: 'digest' };
  if (seg[0] === 'letter' && seg[1]) return { name: 'letter', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'settings') return { name: 'settings' };
  if (seg[0] === 'backup') return { name: 'backup' };
  if (seg[0] === 'card' && seg[1]) return { name: 'card', mediaId: decodeURIComponent(seg[1]), caption: new URLSearchParams(query).get('c') ?? undefined };
  if (seg[0] === 'guide') return { name: 'guide', a2hs: new URLSearchParams(query).get('step') === 'a2hs' };
  return { name: 'timeline', query };
}

export function navigate(to: string, replace = false) {
  const hash = to.startsWith('#') ? to : `#${to}`;
  if (replace) location.replace(hash);
  else location.hash = hash;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
