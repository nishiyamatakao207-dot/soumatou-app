import { useCallback, useEffect, useState } from 'react';
import { migrateBgm, type BgmChoice } from './music';
import type { SeasonMode } from './seasonAccent';
import type { MotionMode } from './motion';
import type { CaptionFont } from './captionFont';
import type { PhotoShape } from './shape';
import type { ExportMode, ExportQuality } from './exporter';

/* アプリの設定（この端末だけに保存） */

export interface Settings {
  /** 再生中に写真の日付を表示する */
  showDate: boolean;
  /** BGM */
  bgm: BgmChoice;
  /** 自分の曲のファイル名（表示用） */
  customBgmName: string;
  /** 前回の記録で使ったタグ（新しい記録で最初から選んでおく） */
  lastTags: string[];
  /** アプリを開いたときに「今日のひとめぐり」を流す */
  dailyDigest: boolean;
  /** 「◯年前の今日」の記録があればお知らせする */
  onThisDay: boolean;
  /** 再生するときの写真の形 */
  photoShape: PhotoShape;
  /** 動画の書き出し：画質 */
  exportQuality: ExportQuality;
  /** 動画の書き出し：方法（きれいに書き出す／再生しながら録画） */
  exportMode: ExportMode;
  /** 動画の書き出し：動画素材の元の音（子どもの声など）を入れる */
  exportVideoSound: boolean;
  /** 書き出しで、写真の表示時間を自動で短くして5分以内に収める */
  exportFit5min: boolean;
  /** 写真1枚の表示時間（秒） */
  photoSec: number;
  /** 字幕が長い写真は、自動で表示時間を延ばす */
  autoLongCaption: boolean;
  /** 動画を取り込むとき、720p に縮めて保存する */
  videoCompress: boolean;
  /** 1枚カードの隅に小さく「めぐる」と入れる */
  cardMark: boolean;
  /** 季節の光：おまかせ／星だけ／季節たっぷり */
  seasonMode: SeasonMode;
  /** 写真の動き：ゆっくり動く／動かさない */
  photoMotion: MotionMode;
  /** 字幕（気持ちの言葉）の文字 */
  captionFont: CaptionFont;
}

const DEFAULTS: Settings = { showDate: true, bgm: 'yasuragi', customBgmName: '', lastTags: [], dailyDigest: true, onThisDay: true, photoShape: 'circle', exportQuality: 'standard', exportMode: 'encode', exportVideoSound: true, exportFit5min: false, photoSec: 7, autoLongCaption: true, videoCompress: true, cardMark: true, seasonMode: 'auto', photoMotion: 'gentle', captionFont: 'default' };

/** 画面の外（起動時の判定など）から設定を読む */
export const readSetting = <K extends keyof Settings>(key: K): Settings[K] => read()[key];
const KEY = 'meguru.settings';

function read(): Settings {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Settings;
    // 前の版の BGM の名前（やさしい・明るい・ピアノなど）を、新しい曲に読み替える
    s.bgm = migrateBgm(s.bgm);
    return s;
  } catch {
    return DEFAULTS;
  }
}

export function useSetting<K extends keyof Settings>(key: K): [Settings[K], (v: Settings[K]) => void] {
  const [value, setValue] = useState<Settings[K]>(() => read()[key]);
  useEffect(() => {
    const on = () => setValue(read()[key]);
    window.addEventListener('meguru-settings', on);
    return () => window.removeEventListener('meguru-settings', on);
  }, [key]);
  const set = useCallback(
    (v: Settings[K]) => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ ...read(), [key]: v }));
      } catch {
        /* 保存できなくても今回の画面では反映 */
      }
      setValue(v);
      window.dispatchEvent(new Event('meguru-settings'));
    },
    [key],
  );
  return [value, set];
}
