/* 書きかけの言葉を、保存し忘れても消えないよう、この端末に取っておく（文字だけ。写真・動画は取っておけない） */

export interface Draft {
  /** 記録のひとこと（その時の気持ち） */
  text: string;
  /** 写真ごとのコメント（写真の id → 文字） */
  captions: Record<string, string>;
  at: number;
}

const k = (key: string) => `meguru.draft.${key}`;

export function loadDraft(key: string): Draft | null {
  try {
    const v = localStorage.getItem(k(key));
    return v ? (JSON.parse(v) as Draft) : null;
  } catch {
    return null;
  }
}

export function saveDraft(key: string, d: Omit<Draft, 'at'>) {
  try {
    const empty = !d.text.trim() && !Object.values(d.captions).some((c) => c.trim());
    if (empty) localStorage.removeItem(k(key));
    else localStorage.setItem(k(key), JSON.stringify({ ...d, at: Date.now() }));
  } catch {
    /* 取っておけなくても、入力はそのまま使える */
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(k(key));
  } catch {
    /* なにもしない */
  }
}
