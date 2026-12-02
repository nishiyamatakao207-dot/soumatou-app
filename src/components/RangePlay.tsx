import { useState } from 'react';
import { dateKey, describeRange, playUrl, withRange, type FilterState } from '../lib/filter';
import { navigate } from '../router';

/**
 * 「期間をえらんでめぐる」：開始日と終了日を選んで、その期間だけを再生する（旅行など、何日かにわたる記録に）。
 * 今のタグ・言葉の絞り込みはそのまま使う（例：8月の「子ども」だけ）。
 */
export function RangePlay({ filter, latest }: { filter: FilterState; latest?: number }) {
  const [open, setOpen] = useState(false);
  const base = latest ?? Date.now();
  const [from, setFrom] = useState(() => dateKey(base - 2 * 864e5));
  const [to, setTo] = useState(() => dateKey(base));
  const ok = !!from && !!to && from <= to;
  if (!open)
    return (
      <button className="range-open link" onClick={() => setOpen(true)}>
        📅 期間をえらんでめぐる（旅行など）
      </button>
    );
  return (
    <div className="range-play">
      <div className="range-row">
        <label>
          <small>はじまり</small>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <span>〜</span>
        <label>
          <small>おわり</small>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {!ok && <p className="error small">おわりの日を、はじまりの日と同じか、あとにしてください</p>}
      <div className="row">
        <button className="btn primary" disabled={!ok} onClick={() => navigate(playUrl(withRange(filter, from, to)))}>
          ▶ この期間をめぐる
        </button>
        <button className="btn ghost small" onClick={() => setOpen(false)}>
          閉じる
        </button>
      </div>
      {ok && (
        <p className="muted small">
          {describeRange(from, to)}
          {filter.tags.length > 0 && `・${filter.tags.map((t) => `#${t}`).join(' ')}`}
          {filter.q && `・「${filter.q}」`} の写真・動画が流れます
        </p>
      )}
    </div>
  );
}
