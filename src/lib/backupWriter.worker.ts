/* バックアップのファイルを、端末の中のアプリ専用の場所（OPFS）に少しずつ書き込む係。
 * 画面とは別の流れ（ワーカー）で動く。ここでしか使えない「すぐ書ける書き込み口」を使うため。
 * 全部をメモリに載せずに済むので、大きなバックアップでも iPhone で落ちにくい。 */

/* eslint-disable @typescript-eslint/no-explicit-any */
const DIR = 'meguru-backup';
let handle: any = null;
let pos = 0;

self.onmessage = async (e: MessageEvent) => {
  const { id, op, name, data } = e.data as { id: number; op: 'open' | 'write' | 'close'; name?: string; data?: Uint8Array[] };
  try {
    if (op === 'open') {
      if (handle) handle.close();
      const root = await (navigator as any).storage.getDirectory();
      const dir = await root.getDirectoryHandle(DIR, { create: true });
      const fh = await dir.getFileHandle(name, { create: true });
      handle = await fh.createSyncAccessHandle();
      handle.truncate(0);
      pos = 0;
    } else if (op === 'write') {
      for (const d of data ?? []) {
        let off = 0;
        while (off < d.length) {
          const n = handle.write(d.subarray(off), { at: pos });
          if (!n) throw new DOMException('書き込めませんでした', 'QuotaExceededError');
          off += n;
          pos += n;
        }
      }
    } else if (op === 'close') {
      handle?.flush();
      handle?.close();
      handle = null;
    }
    (self as any).postMessage({ id, ok: true, size: pos });
  } catch (err) {
    try {
      handle?.close();
    } catch {
      /* もう閉じている */
    }
    handle = null;
    (self as any).postMessage({ id, ok: false, name: (err as Error)?.name ?? 'Error', message: String((err as Error)?.message ?? err) });
  }
};
