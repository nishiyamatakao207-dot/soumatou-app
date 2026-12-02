/* 「キーボードの🎤を押して話してください」の案内。数回出したら、自動で出なくする（設定でまた出せる） */

const KEY = 'meguru.micHintShown';
/** この回数まで案内を出す */
export const MIC_HINT_TIMES = 3;

const count = () => {
  try {
    return Number(localStorage.getItem(KEY) ?? 0);
  } catch {
    return 0;
  }
};

/** 案内を出すか */
export const shouldShowMicHint = () => count() < MIC_HINT_TIMES;

/** 案内を1回出した */
export function noteMicHintShown() {
  try {
    localStorage.setItem(KEY, String(count() + 1));
  } catch {
    /* 覚えられなくても、毎回出るだけ */
  }
}

/** 設定から：案内をまた出す */
export function resetMicHint() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* なにもしない */
  }
}

/** キーボードに🎤がない人向けの短い案内 */
export const NO_MIC_HELP = '🎤がないときは：iPhoneの「設定」→「一般」→「キーボード」→「音声入力」をオン';
