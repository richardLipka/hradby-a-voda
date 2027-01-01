import type { Rules } from './sim/rules';
import { validateRules } from './sim/rules';
import type { MapFile, SaveFile } from './sim/world';
import type { Volby } from './sit/generator';
import { unitRules } from './units';

async function json<T>(path: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${path}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Soubor data/${path}.json se nepodařilo načíst (${res.status}).`);
  const text = await res.text();
  try { return JSON.parse(text) as T; } catch (e) { throw new Error(`V souboru data/${path}.json je chyba: ${(e as Error).message}`); }
}

export async function loadRules(): Promise<Rules> {
  const [resources, buildings, trees, water, soils, weather, walls, spans, houses, roads, clutter, fire, combat] = await Promise.all([
    json<Rules['resources']>('resources'), json<Rules['buildings']>('buildings'), json<Rules['trees']>('trees'), json<Rules['water']>('water'),
    json<Rules['soils']>('soils'), json<Rules['weather']>('weather'), json<Rules['walls']>('walls'), json<Rules['spans']>('bridges'), json<Rules['houses']>('houses'), json<Rules['roads']>('roads'), json<Rules['clutter']>('clutter'), json<Rules['fire']>('fire'), json<Rules['combat']>('combat'),
  ]);
  const rules = { resources, buildings, trees, units: unitRules, water, soils, weather, walls, spans, houses, roads, clutter, fire, combat };
  const errors = validateRules(rules);
  if (errors.length > 0) throw new Error(errors.join('\n'));
  return rules;
}

export async function loadBuiltInMaps(): Promise<MapFile[]> {
  return Promise.all((await json<string[]>('maps/index')).map((id) => json<MapFile>(`maps/${id}`)));
}

// ------------------------------------------------ úložiště v prohlížeči

export interface SavedGame { name: string; date: number; data: SaveFile; /** Tvar mapy, když se hrálo na křivé. */ krivost?: Partial<Volby> }
type Store = 'games' | 'maps';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('hradby', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('games', { keyPath: 'name' }); r.result.createObjectStore('maps', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

async function run<T>(store: Store, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, fail) => {
      const tx = db.transaction(store, mode);
      const r = f(tx.objectStore(store));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = () => fail(tx.error);
      tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}

export const db = {
  all: <T>(s: Store): Promise<T[]> => run(s, 'readonly', (o) => o.getAll() as IDBRequest<T[]>),
  put: (s: Store, v: unknown): Promise<unknown> => run(s, 'readwrite', (o) => o.put(v)),
  remove: (s: Store, key: string): Promise<unknown> => run(s, 'readwrite', (o) => o.delete(key)),
};

export function download(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^\p{L}\p{N}-]+/gu, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
