import { Zip, ZipPassThrough, inflateSync, strFromU8, strToU8 } from 'fflate';
import { db, type LegacyMediaRow } from '../data/db';
import type { MediaItem, Memory, StoredFile } from '../data/types';

/* バックアップ（.meguru ファイル）を作る・戻す。
 *
 * ファイルの中身は ZIP 形式：
 *   manifest.json … アプリ名・形式・作った日時・件数・（鍵をかけたとき）鍵の情報
 *   memories.json … 記録（言葉・日付・タグ・未来への手紙など）
 *   media.json    … 写真・動画の情報（コメント・日付など）
 *   files.json    … ファイルの一覧（種類）
 *   files/…       … 写真・動画・サムネイル・自分の曲 の中身
 *
 * パスワードを決めたときは、manifest 以外のすべてを AES-256（暗号化の標準的な方式）で暗号化する。
 * パスワードから鍵を作る方法は PBKDF2（何十万回もくり返して、総当たりで当てにくくする）。 */

const FORMAT = 2;
const ITERATIONS = 310_000;
const CHECK_TEXT = 'meguru-backup-ok';
const LAST_BACKUP_KEY = 'meguru.backup.last';

interface Manifest {
  app: 'meguru';
  format: number;
  createdAt: number;
  counts: { memories: number; media: number; files: number };
  encryption?: { salt: string; iterations: number; check: string };
  /** 分けて保存したときの、ひと組の目印・何番目か・全部でいくつか（形式2から） */
  set?: string;
  part?: number;
  parts?: number;
  partFiles?: number;
}

// ---------------------------------------------------------------- 暗号化

const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 暗号化の関数に渡すための型合わせ */
const bs = (u: Uint8Array) => u as unknown as BufferSource;

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', bs(strToU8(password)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bs(salt), iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** 暗号化：先頭12バイトがランダムな番号（IV）、そのあとが暗号文 */
async function encrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(iv) }, key, bs(data)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

async function decrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bs(data.subarray(0, 12)) }, key, bs(data.subarray(12))));
}

// ---------------------------------------------------------------- 作る

/** 写真・動画のファイル名（ZIP の中）。種類（写真か動画か）も名前に入れておく */
const entryName = (id: string, type: string) => `files/${encodeURIComponent(id)}~${encodeURIComponent(type)}`;
function parseEntryName(name: string): { id: string; type: string } {
  const [id, type = ''] = name.slice('files/'.length).split('~');
  return { id: decodeURIComponent(id), type: decodeURIComponent(type) };
}
/** 作った曲の一時保存はバックアップに入れない（また作れるため） */
const isCache = (id: string) => id.startsWith('bgm:cache:');
/** 写真・動画そのもの（サムネイルと自分の曲以外）。進み具合の「◯ / ◯」に数える */
const isMainFile = (id: string) => !id.endsWith(':thumb') && !id.startsWith('bgm:');

export interface BackupSummary {
  memories: number;
  media: number;
  files: number;
  bytes: number;
  /** ファイルごとの大きさ（分け方を決めるのに使う） */
  sizes: Record<string, number>;
}

/** バックアップに入る量（画面に出す目安） */
export async function backupSummary(): Promise<BackupSummary> {
  const memories = await db.memories.count();
  const media = await db.media.count();
  let bytes = 0;
  let files = 0;
  const sizes: Record<string, number> = {};
  await db.files.each((f) => {
    if (isCache(f.id)) return;
    sizes[f.id] = f.data.byteLength;
    bytes += f.data.byteLength;
    files++;
  });
  return { memories, media, files, bytes, sizes };
}

/** 1つのファイルの大きさの上限（標準150MB）。
 * iPhone の共有メニューは、渡したファイルを一度メモリに読み込むため、大きすぎると落ちやすい。
 * 途中で止まったことがあると、次は小さく分ける（最小50MB）。 */
const PART_MB_KEY = 'meguru.backup.partMB';
export const DEFAULT_PART_MB = 150;
export function partMB(): number {
  try {
    const v = Number(localStorage.getItem(PART_MB_KEY));
    if (v >= 10) return v;
  } catch {
    /* 読めなければ標準 */
  }
  return DEFAULT_PART_MB;
}
export function shrinkPartMB() {
  try {
    localStorage.setItem(PART_MB_KEY, String(Math.max(50, Math.round(partMB() / 2))));
  } catch {
    /* 保存できなくても動く */
  }
}

/** 作っている途中の目印（アプリが落ちて画面が読み込み直されたかを、次に開いたときに知るため） */
const RUNNING_KEY = 'meguru.backup.running';
export function setBackupRunning(on: boolean) {
  try {
    if (on) localStorage.setItem(RUNNING_KEY, String(Date.now()));
    else localStorage.removeItem(RUNNING_KEY);
  } catch {
    /* 保存できなくても動く */
  }
}
export function wasBackupInterrupted(): boolean {
  try {
    return !!localStorage.getItem(RUNNING_KEY);
  } catch {
    return false;
  }
}

export type BackupStep = 'prepare' | 'key' | 'pack' | 'finish' | 'done';
export interface BackupProgress {
  ratio: number;
  label: string;
  step?: BackupStep;
  /** 小さく添える説明 */
  detail?: string;
}

export interface BackupPart {
  index: number;
  name: string;
  file: File;
}

/* ---- 書き込み先 ----
 * できれば、端末の中のアプリ専用の場所（OPFS）に少しずつ書く（メモリに全部を載せない）。
 * 使えないときは、メモリの中で組み立てる（小さく分けているので、それでも落ちにくい）。 */

const TEMP_DIR = 'meguru-backup';

interface Sink {
  push(chunk: Uint8Array): void;
  /** たまった分を書き込み終わるまで待つ */
  flush(): Promise<void>;
  close(): Promise<File>;
}

function memorySink(name: string): Sink {
  const chunks: Uint8Array[] = [];
  return {
    push: (c) => void chunks.push(c),
    flush: async () => {},
    close: async () => new File(chunks as BlobPart[], name, { type: 'application/zip' }),
  };
}

class OpfsWriter {
  private worker: Worker;
  private seq = 0;
  private waits = new Map<number, { res: () => void; rej: (e: unknown) => void }>();
  constructor() {
    this.worker = new Worker(new URL('./backupWriter.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const w = this.waits.get(e.data.id);
      if (!w) return;
      this.waits.delete(e.data.id);
      if (e.data.ok) w.res();
      else w.rej(new DOMException(e.data.message, e.data.name));
    };
    this.worker.onerror = (e) => {
      for (const w of this.waits.values()) w.rej(new Error(e.message || '書き込み係が止まりました'));
      this.waits.clear();
    };
  }
  call(msg: object, transfer: Transferable[] = []) {
    const id = ++this.seq;
    return new Promise<void>((res, rej) => {
      this.waits.set(id, { res, rej });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }
  terminate() {
    this.worker.terminate();
  }
  async sink(name: string): Promise<Sink> {
    await this.call({ op: 'open', name });
    let pending: Uint8Array[] = [];
    const flush = async () => {
      if (!pending.length) return;
      const data = pending.map((c) => (c.byteOffset === 0 && c.byteLength === c.buffer.byteLength ? c : c.slice()));
      pending = [];
      await this.call({ op: 'write', data }, data.map((d) => d.buffer as ArrayBuffer));
    };
    return {
      push: (c) => void pending.push(c),
      flush,
      close: async () => {
        await flush();
        await this.call({ op: 'close' });
        const root = await navigator.storage.getDirectory();
        const f = await (await (await root.getDirectoryHandle(TEMP_DIR)).getFileHandle(name)).getFile();
        return new File([f], name, { type: 'application/zip' });
      },
    };
  }
}

function opfsAvailable() {
  return (
    typeof Worker !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createSyncAccessHandle' in FileSystemFileHandle.prototype
  );
}

/** 作業用に置いたバックアップのファイルを片づける */
export async function clearBackupTemp() {
  try {
    if (!navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(TEMP_DIR, { recursive: true });
  } catch {
    /* なければそのまま */
  }
}

export class BackupSpaceError extends Error {
  constructor() {
    super('iPhoneの空き容量が足りません');
    this.name = 'BackupSpaceError';
  }
}
const isQuota = (e: unknown) => e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22);

const stamp = () => {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  return `meguru-backup-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
};

/**
 * バックアップを作る。大きいときは、一定の大きさ（標準150MB）ごとに別々のファイルに分ける。
 * 1つ目のファイルに記録の中身、すべてのファイルに写真・動画を入れる。戻すときは全部をまとめて選ぶ。
 */
export async function createBackup(
  password: string | null,
  onProgress: (p: BackupProgress) => void,
  opts: { sizes?: Record<string, number>; partBytes?: number } = {},
): Promise<BackupPart[]> {
  onProgress({ ratio: 0, step: 'prepare', label: 'まとめる準備をしています' });
  await clearBackupTemp();
  const memories = await db.memories.toArray();
  const mediaRows = (await db.media.toArray()).map(({ blob: _b, thumb: _t, ...rest }: LegacyMediaRow) => rest as MediaItem);
  const fileIds = ((await db.files.toCollection().primaryKeys()) as string[]).filter((id) => !isCache(id));

  let sizes = opts.sizes;
  if (!sizes) {
    sizes = {};
    const s = sizes;
    await db.files.each((f) => {
      if (!isCache(f.id)) s[f.id] = f.data.byteLength;
    });
  }
  const partBytes = opts.partBytes ?? partMB() * 1024 * 1024;

  // 分け方を決める（順番どおりに詰めて、上限を超えそうなら次のファイルへ）
  const plan: string[][] = [[]];
  let cur = 0;
  for (const id of fileIds) {
    const sz = sizes[id] ?? 0;
    if (plan[plan.length - 1].length && cur + sz > partBytes) {
      plan.push([]);
      cur = 0;
    }
    plan[plan.length - 1].push(id);
    cur += sz;
  }
  const total = fileIds.reduce((n, id) => n + (sizes[id] ?? 0), 0) || 1;
  const mainTotal = fileIds.filter(isMainFile).length;

  let key: CryptoKey | null = null;
  let encryption: Manifest['encryption'];
  if (password) {
    onProgress({ ratio: 0.01, step: 'key', label: 'パスワードから鍵を作っています' });
    const salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKey(password, salt, ITERATIONS);
    encryption = { salt: b64(salt), iterations: ITERATIONS, check: b64(await encrypt(key, strToU8(CHECK_TEXT))) };
  }
  const seal = async (data: Uint8Array) => (key ? encrypt(key, data) : data);
  const json = (v: unknown) => strToU8(JSON.stringify(v));

  const set = b64(crypto.getRandomValues(new Uint8Array(6))).replace(/[^a-zA-Z0-9]/g, 'x');
  const base = stamp();
  const n = plan.length;
  const createdAt = Date.now();
  let writer: OpfsWriter | null = opfsAvailable() ? new OpfsWriter() : null;
  const parts: BackupPart[] = [];
  let doneBytes = 0;
  let doneMain = 0;

  try {
    for (let p = 0; p < n; p++) {
      const name = n === 1 ? `${base}.meguru` : `${base}-${p + 1}of${n}.meguru`;
      let sink: Sink;
      if (writer) {
        try {
          sink = await writer.sink(name);
        } catch (e) {
          if (isQuota(e)) throw new BackupSpaceError();
          // この端末では使えない（プライベートブラウズなど）→ メモリの中で組み立てる
          writer.terminate();
          writer = null;
          sink = memorySink(name);
        }
      } else sink = memorySink(name);

      let zipError: unknown;
      const zip = new Zip((err, chunk) => {
        if (err) zipError = err;
        else sink.push(chunk);
      });
      const put = (entry: string, data: Uint8Array) => {
        const f = new ZipPassThrough(entry); // 写真・動画はもう圧縮されているので、そのまま入れる
        zip.add(f);
        f.push(data, true);
        if (zipError) throw zipError;
      };

      const manifest: Manifest = {
        app: 'meguru',
        format: FORMAT,
        createdAt,
        counts: { memories: memories.length, media: mediaRows.length, files: fileIds.length },
        set,
        part: p + 1,
        parts: n,
        partFiles: plan[p].length,
      };
      if (encryption) manifest.encryption = encryption;
      put('manifest.json', json(manifest));
      if (p === 0) {
        put('memories.json', await seal(json(memories)));
        put('media.json', await seal(json(mediaRows)));
      }
      const index: { id: string; type: string }[] = [];
      for (const id of plan[p]) {
        const f = await db.files.get(id);
        if (f) {
          index.push({ id: f.id, type: f.type });
          put(entryName(f.id, f.type), await seal(new Uint8Array(f.data)));
          await sink.flush();
        }
        doneBytes += sizes[id] ?? 0;
        if (isMainFile(id)) doneMain++;
        onProgress({
          ratio: 0.02 + 0.95 * (doneBytes / total),
          step: 'pack',
          label: `写真と動画をまとめています（${doneMain} / ${mainTotal}）`,
          detail: [n > 1 ? `ファイル ${p + 1} / ${n}` : '', key ? '1つずつ鍵をかけています' : ''].filter(Boolean).join('・'),
        });
      }
      put('files.json', await seal(json(index)));
      zip.end();
      if (zipError) throw zipError;
      onProgress({ ratio: 0.02 + 0.95 * (doneBytes / total), step: 'finish', label: 'ファイルを準備しています', detail: n > 1 ? `ファイル ${p + 1} / ${n}` : '' });
      try {
        parts.push({ index: p + 1, name, file: await sink.close() });
      } catch (e) {
        if (isQuota(e)) throw new BackupSpaceError();
        throw e;
      }
    }
  } catch (e) {
    if (isQuota(e)) throw new BackupSpaceError();
    throw e;
  } finally {
    writer?.terminate();
  }
  onProgress({ ratio: 1, step: 'done', label: '保存の準備ができました' });
  return parts;
}

const LAST_INFO_KEY = 'meguru.backup.lastInfo';
export interface LastBackupInfo {
  files: number;
  bytes: number;
}

/** 保存できたことを記録する（前回のバックアップの日付と、ファイルの数・大きさ） */
export function markBackedUp(info?: LastBackupInfo) {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
    if (info) localStorage.setItem(LAST_INFO_KEY, JSON.stringify(info));
    else localStorage.removeItem(LAST_INFO_KEY);
  } catch {
    /* 保存できなくても動く */
  }
}

export function lastBackupInfo(): LastBackupInfo | null {
  try {
    const v = localStorage.getItem(LAST_INFO_KEY);
    return v ? (JSON.parse(v) as LastBackupInfo) : null;
  } catch {
    return null;
  }
}

const SNOOZE_KEY = 'meguru.backup.snooze';
/** 前回から1か月たったら */
const REMIND_AFTER = 30 * 864e5;
/** 前回から新しい記録がこれだけ増えたら */
export const REMIND_NEW = 30;
/** 「あとで」を押したら、しばらく（2週間）出さない */
const SNOOZE_DAYS = 14;

export type BackupReason = 'never' | 'month' | 'many';

/**
 * バックアップをおすすめするか、その理由。
 * - まだ作っていない（記録が3件以上あるとき）
 * - 前回から1か月たった
 * - 前回から新しい記録が30件以上増えた
 * 「あとで」から2週間は出さない
 */
export function backupReminderReason(memories: number, newSinceLast: number): BackupReason | null {
  if (memories < 3) return null;
  try {
    if (Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now()) return null;
  } catch {
    /* 読めなくても判定は続ける */
  }
  const last = lastBackupAt();
  if (!last) return 'never';
  if (newSinceLast >= REMIND_NEW) return 'many';
  if (Date.now() - last > REMIND_AFTER) return 'month';
  return null;
}

export function snoozeBackupReminder() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 864e5));
  } catch {
    /* 保存できなくても動く */
  }
}

export function lastBackupAt(): number | null {
  try {
    const v = localStorage.getItem(LAST_BACKUP_KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 戻す

export class WrongPasswordError extends Error {
  constructor() {
    super('パスワードが違います');
    this.name = 'WrongPasswordError';
  }
}
export class NeedPasswordError extends Error {
  constructor() {
    super('このバックアップにはパスワードの鍵がかかっています');
    this.name = 'NeedPasswordError';
  }
}

export interface RestoreResult {
  added: number;
  skipped: number;
  files: number;
}

/* ---- ZIP の読み方 ----
 * ファイルの最後にある「目次」（セントラルディレクトリ）から、中のファイルの位置と大きさを読み、
 * 1つずつ切り出して読む（全部を一度にメモリに載せない）。
 * 前は先頭から順に読んでいたが、その読み方は「1つのファイルの終わり」を目印の並びで探すため、
 * 写真や動画のデータの中に偶然その並びがあると、途中で切れて読み違えることがあった。 */

interface ZipEntry {
  name: string;
  method: number;
  compSize: number;
  headerOffset: number;
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

async function readZipIndex(file: Blob): Promise<ZipEntry[]> {
  const tailLen = Math.min(file.size, 65_557);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ファイルが最後までそろっていません（保存の途中で切れたか、別の種類のファイルです）');
  let count = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  // とても大きなファイル（ZIP64）のとき
  if (cdOffset === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new Error('ファイルの目次が読めません');
    const z64At = Number(tail.getBigUint64(loc + 8, true));
    const z = new DataView(await file.slice(z64At, z64At + 56).arrayBuffer());
    count = Number(z.getBigUint64(32, true));
    cdSize = Number(z.getBigUint64(40, true));
    cdOffset = Number(z.getBigUint64(48, true));
  }
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const entries: ZipEntry[] = [];
  let o = 0;
  for (let i = 0; i < count; i++) {
    if (u32(cd, o) !== 0x02014b50) throw new Error('ファイルの目次が壊れています');
    const method = u16(cd, o + 10);
    let compSize = u32(cd, o + 20);
    const uncompSize = u32(cd, o + 24);
    const nameLen = u16(cd, o + 28);
    const extraLen = u16(cd, o + 30);
    const commentLen = u16(cd, o + 32);
    let headerOffset = u32(cd, o + 42);
    const name = strFromU8(new Uint8Array(cd.buffer, cd.byteOffset + o + 46, nameLen));
    // ZIP64 の追加情報
    let e = o + 46 + nameLen;
    const end = e + extraLen;
    while (e + 4 <= end) {
      const id = u16(cd, e);
      const len = u16(cd, e + 2);
      if (id === 1) {
        let q = e + 4;
        if (uncompSize === 0xffffffff) q += 8;
        if (compSize === 0xffffffff) (compSize = Number(cd.getBigUint64(q, true))), (q += 8);
        if (headerOffset === 0xffffffff) headerOffset = Number(cd.getBigUint64(q, true));
      }
      e += 4 + len;
    }
    entries.push({ name, method, compSize, headerOffset });
    o = end + commentLen;
  }
  return entries;
}

async function readZipEntry(file: Blob, en: ZipEntry): Promise<Uint8Array> {
  const h = new DataView(await file.slice(en.headerOffset, en.headerOffset + 30).arrayBuffer());
  if (u32(h, 0) !== 0x04034b50) throw new Error('ファイルの中身が壊れています');
  const start = en.headerOffset + 30 + u16(h, 26) + u16(h, 28);
  const raw = new Uint8Array(await file.slice(start, start + en.compSize).arrayBuffer());
  if (en.method === 0) return raw;
  if (en.method === 8) return inflateSync(raw);
  throw new Error('読めない形式のファイルが入っています');
}

/** 先に読む順番（記録の中身が先、写真・動画はあと） */
const entryOrder = (name: string) => (name === 'manifest.json' ? 0 : name === 'memories.json' ? 1 : name === 'media.json' ? 2 : 3);

/** ZIP の中身を1つずつ取り出す（大きなファイルでも全部を一度に読まない） */
async function readEntries(file: Blob, onEntry: (name: string, data: Uint8Array) => Promise<void>, onRead: (ratio: number) => void) {
  const entries = (await readZipIndex(file)).sort((a, b) => entryOrder(a.name) - entryOrder(b.name));
  let done = 0;
  for (const en of entries) {
    await onEntry(en.name, await readZipEntry(file, en));
    done += en.compSize;
    onRead(Math.min(1, done / (file.size || 1)));
  }
}

/** バックアップか確かめて、鍵がかかっているかを返す */
export async function inspectBackup(file: Blob): Promise<Manifest> {
  let m: Manifest | null = null;
  try {
    const en = (await readZipIndex(file)).find((e) => e.name === 'manifest.json');
    if (en) m = JSON.parse(strFromU8(await readZipEntry(file, en)));
  } catch (e) {
    if (e instanceof Error && /そろって|目次|壊れて/.test(e.message)) throw e;
  }
  if (!m || m.app !== 'meguru') throw new Error('めぐるのバックアップファイルではありません');
  if (m.format > FORMAT) throw new Error('新しい版のアプリで作られたバックアップです。アプリを新しくしてからお試しください');
  return m;
}

export interface RestoreSet {
  /** 1番目から順に並べたファイル */
  files: File[];
  manifest: Manifest;
  /** 全部でいくつに分かれているか */
  parts: number;
  /** 足りない番号 */
  missing: number[];
}

/** 選んだファイルを調べて、ひと組のバックアップとして順番に並べる */
export async function inspectRestoreSet(files: File[]): Promise<RestoreSet> {
  const list: { file: File; m: Manifest }[] = [];
  for (const file of files) {
    try {
      list.push({ file, m: await inspectBackup(file) });
    } catch (e) {
      throw new Error(`${file.name}：${e instanceof Error ? e.message : '読み込めませんでした'}`);
    }
  }
  const sets = new Set(list.map((x) => x.m.set ?? `single:${x.m.createdAt}`));
  if (sets.size > 1) throw new Error('別々の日に作ったバックアップが混ざっています。1回分のファイルだけを選んでください');
  const parts = list[0].m.parts ?? 1;
  const byPart = new Map<number, { file: File; m: Manifest }>();
  for (const x of list) byPart.set(x.m.part ?? 1, x);
  const missing: number[] = [];
  for (let i = 1; i <= parts; i++) if (!byPart.has(i)) missing.push(i);
  const ordered = [...byPart.entries()].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  return { files: ordered.map((x) => x.file), manifest: (byPart.get(1) ?? ordered[0]).m, parts, missing };
}

/**
 * バックアップから戻す。すでにある記録（同じもの）はそのまま残し、ないものだけを足す。
 * 分けて保存したバックアップは、1番目から順に全部を読む（1番目に記録の中身が入っている）。
 */
export async function restoreBackup(
  input: File | File[],
  password: string | null,
  onProgress: (p: BackupProgress) => void,
): Promise<RestoreResult> {
  const { files, manifest, missing, parts } = await inspectRestoreSet(Array.isArray(input) ? input : [input]);
  if (missing.length) throw new Error(`${parts}つに分けたバックアップのうち、${missing.join('・')}番目のファイルが選ばれていません`);
  let key: CryptoKey | null = null;
  if (manifest.encryption) {
    if (!password) throw new NeedPasswordError();
    onProgress({ ratio: 0, label: 'パスワードを確かめています' });
    key = await deriveKey(password, unb64(manifest.encryption.salt), manifest.encryption.iterations);
    try {
      const ok = strFromU8(await decrypt(key, unb64(manifest.encryption.check)));
      if (ok !== CHECK_TEXT) throw new WrongPasswordError();
    } catch {
      throw new WrongPasswordError();
    }
  }
  const open = async (data: Uint8Array) => (key ? decrypt(key, data) : data);

  const existing = new Set((await db.memories.toCollection().primaryKeys()) as string[]);
  let memories: Memory[] = [];
  let newMemoryIds = new Set<string>();
  /** 足す記録に入っている写真・動画のファイル */
  const wantedFiles = new Set<string>();
  const pendingFiles: StoredFile[] = [];
  let mediaRows: MediaItem[] = [];
  let filesWritten = 0;

  const flushFiles = async () => {
    if (!pendingFiles.length) return;
    await db.files.bulkPut(pendingFiles.splice(0));
  };

  const totalSize = files.reduce((n, f) => n + f.size, 0) || 1;
  let before = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    await readEntries(
      file,
      async (name, raw) => {
        if (name === 'manifest.json') return;
        if (name === 'memories.json') {
          memories = JSON.parse(strFromU8(await open(raw)));
          newMemoryIds = new Set(memories.filter((m) => !existing.has(m.id)).map((m) => m.id));
          return;
        }
        if (name === 'media.json') {
          mediaRows = JSON.parse(strFromU8(await open(raw)));
          for (const m of mediaRows) {
            if (!newMemoryIds.has(m.memoryId)) continue;
            wantedFiles.add(m.id);
            wantedFiles.add(`${m.id}:thumb`);
          }
          // 自分の曲は、まだ端末にないときだけ戻す
          if (!(await db.files.get('bgm:custom'))) wantedFiles.add('bgm:custom');
          return;
        }
        if (name === 'files.json') return; // 一覧（中身の確認用）
        if (name.startsWith('files/')) {
          const { id, type } = parseEntryName(name);
          if (!wantedFiles.has(id)) return;
          const data = await open(raw);
          pendingFiles.push({ id, data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, type });
          filesWritten++;
          if (pendingFiles.length >= 4) await flushFiles();
        }
      },
      (ratio) =>
        onProgress({
          ratio: ((before + ratio * file.size) / totalSize) * 0.95,
          label: files.length > 1 ? `読み込んでいます（ファイル ${i + 1} / ${files.length}）` : '読み込んでいます',
        }),
    );
    await flushFiles();
    before += file.size;
  }

  // 記録と写真の情報を足す
  const add = memories.filter((m) => newMemoryIds.has(m.id));
  await db.transaction('rw', db.memories, db.media, async () => {
    await db.media.bulkPut(mediaRows.filter((m) => newMemoryIds.has(m.memoryId)));
    await db.memories.bulkPut(add);
  });
  onProgress({ ratio: 1, label: '完了' });
  return { added: add.length, skipped: memories.length - add.length, files: filesWritten };
}
