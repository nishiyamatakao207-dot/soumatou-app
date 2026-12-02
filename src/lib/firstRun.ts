/* はじめて使う人への案内の状態（この端末だけに保存） */

const ONBOARDED_KEY = 'meguru.onboarded';
const A2HS_KEY = 'meguru.a2hsDismissed';

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 保存できなくても、今回は閉じる */
  }
};

/** iPhone・iPad */
export const isIOSDevice = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** ホーム画面に追加したアプリとして開いているか */
export const isStandalone = () =>
  !!(navigator as unknown as { standalone?: boolean }).standalone || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);

/** iPhone の Safari で開いている（ホーム画面への追加をおすすめする相手） */
export const inIOSSafari = () => isIOSDevice() && !isStandalone();

export const onboarded = () => !!get(ONBOARDED_KEY);
export const markOnboarded = () => set(ONBOARDED_KEY, String(Date.now()));

/** 「このまま使う」を選んだ（一覧のおすすめを出さない） */
export const a2hsDismissed = () => !!get(A2HS_KEY);
export const dismissA2hs = () => {
  set(A2HS_KEY, String(Date.now()));
  window.dispatchEvent(new Event('meguru-a2hs-dismissed'));
};
