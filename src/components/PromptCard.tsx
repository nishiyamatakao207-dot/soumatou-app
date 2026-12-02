import { useState } from 'react';
import { pickPrompt } from '../lib/prompts';
import { navigate } from '../router';

/** 一覧の「思い出のお題」：何を残すか迷ったときのきっかけ。タップでお題が入った記録の画面が開く */
export function PromptCard() {
  const [p, setP] = useState(() => pickPrompt());
  return (
    <div className="prompt-card">
      <button className="prompt-main" onClick={() => navigate(`/new?odai=${encodeURIComponent(p)}`)}>
        <small>思い出のお題</small>
        <span>「{p}」</span>
        <em>これを残す ›</em>
      </button>
      <button className="prompt-again" aria-label="ほかのお題にする" onClick={() => setP(pickPrompt(p))}>
        ↻
      </button>
    </div>
  );
}
