import type { FinishedGame } from '../table/types.js';

/** Finished games on this device, as played. Numbers are worked out from them when they are shown. */
export interface SavedGame { id: string; savedAt: number; practice: boolean; game: FinishedGame }

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('sauda', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const tx = db.transaction('games', mode);
      const r = work(tx.objectStore('games'));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
}

/** The same game saved twice is one game. */
export const archive = (game: FinishedGame, practice: boolean): Promise<IDBValidKey> =>
  run('readwrite', (s) => s.put({ id: `${game.record.seed}:${game.record.startedAt}`, savedAt: Date.now(), practice, game } satisfies SavedGame));
export const savedGames = async (): Promise<SavedGame[]> =>
  (await run<SavedGame[]>('readonly', (s) => s.getAll() as IDBRequest<SavedGame[]>)).sort((a, b) => a.game.record.startedAt - b.game.record.startedAt);
export const wipe = (): Promise<undefined> => run('readwrite', (s) => s.clear());
