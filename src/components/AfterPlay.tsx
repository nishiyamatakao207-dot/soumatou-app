import { useMemo, useState } from 'react';
import { Thumb } from './Thumb';
import type { Slide } from '../lib/movie';
import { formatDate } from '../lib/format';
import { filterToQuery, type FilterState } from '../lib/filter';
import { navigate } from '../router';

/**
 * 再生が終わったあとに、そっと出す次の行動の案内（小さめ・押しつけない）。
 * - この日の気持ちを一言足す：流れた記録から選んで、気持ちを足す画面へ
 * - 家族に送る：同じ内容で動画にする画面へ
 * - もう一度・閉じる
 */
export function AfterPlay({
  slides,
  digest,
  filter,
  onRestart,
  onClose,
}: {
  slides: Slide[];
  digest: boolean;
  /** 動画にするときの条件（ひとめぐりのときは、流れた記録だけ） */
  filter: FilterState;
  onRestart?: () => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState(false);
  // 流れた記録（重ならないように、流れた順に）
  const memories = useMemo(() => {
    const seen = new Map<string, Slide>();
    for (const s of slides) if (!seen.has(s.memory.id) && !s.memory.sample) seen.set(s.memory.id, s);
    return [...seen.values()];
  }, [slides]);
  const exportFilter: FilterState = digest ? { tags: [], period: 'all', ids: memories.map((s) => s.memory.id) } : filter;

  return (
    <div className="after-play" onClick={(e) => e.stopPropagation()}>
      <p className={`ending-title ${digest ? 'small' : ''}`}>{digest ? '今日のひとめぐり' : 'おしまい'}</p>
      {digest && <p className="after-sub">また明日も、思い出がめぐってきます</p>}
      {picking ? (
        <div className="after-pick">
          <p className="after-sub">気持ちを足す記録を選んでください</p>
          <div className="after-list">
            {memories.map((s) => (
              <button key={s.memory.id} className="after-item" onClick={() => navigate(`/feel/${encodeURIComponent(s.memory.id)}`)}>
                {s.media ? <Thumb item={s.media} /> : <span className="thumb text-only">✎</span>}
                <span>
                  <small>{formatDate(s.date)}</small>
                  {s.memory.text || s.comment || '（まだ言葉がありません）'}
                </span>
              </button>
            ))}
          </div>
          <button className="btn ghost small" onClick={() => setPicking(false)}>
            ‹ 戻る
          </button>
        </div>
      ) : (
        <div className="after-actions">
          {memories.length > 0 && (
            <button className="after-btn" onClick={() => (memories.length === 1 ? navigate(`/feel/${encodeURIComponent(memories[0].memory.id)}`) : setPicking(true))}>
              ✎ この日の気持ちを一言足す
            </button>
          )}
          {memories.length > 0 && (
            <button className="after-btn" onClick={() => navigate(`/export?${filterToQuery(exportFilter)}`)}>
              🎬 家族に送る
            </button>
          )}
          <div className="after-row">
            {onRestart && (
              <button className="btn small ghost" onClick={onRestart}>
                ↻ もう一度
              </button>
            )}
            <button className="btn small ghost" onClick={onClose}>
              閉じる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
