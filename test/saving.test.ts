import { describe, expect, it } from 'vitest';
import { doorAt, doorsOf, isShed, unitTiles } from '../src/sim/houses';
import { CENTER } from '../src/sim/clutter';
import { type MapFile, type SaveFile, validateMap, World } from '../src/sim/world';
import ids from '../public/data/maps/index.json';
import { loadMap, rules, run } from './helpers';

const open = (id: string): World => new World(loadMap(id), rules);
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const again = (w: World): World => World.load(json(w.save()) as SaveFile, rules);
/** Všechno, co je na světě vidět nebo co ovlivní další vývoj. */
const state = (w: World): Record<string, string> => Object.fromEntries(Object.entries({ ...w.save(), bed: [...w.water.bed], doors: w.structures.map((s, t) => (s?.house ? [doorsOf(w, unitTiles(w, t % w.w, Math.floor(t / w.w))), isShed(w, t % w.w, Math.floor(t / w.w))] : null)) }).map(([k, v]) => [k, JSON.stringify(v, sorted)]));
/** Pořadí údajů v objektu nehraje roli. */
const sorted = (_k: string, v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
/** Které části se liší; celé texty by při chybě zaplavily výpis. */
const differ = (a: World, b: World): string[] => { const [p, q] = [state(a), state(b)]; return Object.keys(p).filter((k) => p[k] !== q[k]); };

/** Na každé mapě se něco od každého druhu postaví a změní, ať se ukládá i to, co mapa sama nemá. */
function mess(w: World): void {
  const free: number[] = [];
  for (let y = 3; y < w.h - 6 && free.length < 5; y++) for (let x = 3; x < w.w - 6 && free.length < 5; x++) {
    let ok = true;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const t = w.tile(x + i, y + j); if (w.structures[t] || w.viaductAt(x + i, y + j) || free.some((f) => Math.abs((f % w.w) - x) < 5 && Math.abs(Math.floor(f / w.w) - y) < 5)) ok = false; }
    if (ok) free.push(w.tile(x, y));
  }
  const at = (n: number, dx: number, dy: number): number => (free[n] ?? free[0]!) + dx + dy * w.w;
  const spec = { style: 'mestska', material: 'kamen', plaster: 'okr', quoins: true, tall: false };
  for (let i = 0; i < 3; i++) w.apply({ type: 'build', structure: 'house', tiles: [at(0, 1, 1), at(0, 2, 1)], free: true, spec });
  w.apply({ type: 'build', structure: 'house', tiles: [at(0, 1, 2)], free: true, spec: { style: 'mestska', material: 'drevo' } });
  for (const [k, kind] of [[0, 'vrata'], [1, 'dvere'], [2, 'zadne']] as const) w.apply({ type: 'houseDoor', tile: at(0, 1, 1), side: 3, floor: k, kind });
  w.apply({ type: 'cut', tile: at(0, 2, 1), floor: 1, on: true, look: 'sloupky', extras: ['lucerna'] });
  w.apply({ type: 'dress', tiles: [at(0, 1, 1)], tall: true });
  w.apply({ type: 'build', structure: 'tower', tiles: [at(1, 1, 1)], free: true, spec: { kind: 'cihla', size: 1, round: false, roof: true, auto: false } });
  w.apply({ type: 'clutter', tile: at(2, 1, 1), slot: CENTER + 3, kind: 'susak_strecha' });
  w.apply({ type: 'clutter', tile: at(2, 2, 1), slot: CENTER, kind: 'bazen_islam' });
  w.apply({ type: 'road', tiles: [at(2, 0, 3), at(2, 1, 3)], road: 'cihlova' });
  w.climate.time = 21.25;
  w.climate.flows = true;
  run(w, 5);
}

describe('uložení hry a mapy', () => {
  it.each(ids)('%s: načtená hra je stejná a stejně pokračuje', (id) => {
    const w = open(id);
    for (let round = 0; round < 2; round++) {
      const b = again(w);
      expect(differ(w, b)).toEqual([]);
      if (round === 0) mess(w);
      else { run(w, 5); run(b, 5); expect(differ(w, b)).toEqual([]); }
    }
  });
  it.each(ids)('%s: uložená mapa obnoví terén, stavby, vybavení i vodu', (id) => {
    const w = open(id);
    mess(w);
    const map = json(w.toMap('x', 'x', '')) as MapFile;
    expect(validateMap(map)).toEqual([]);
    const b = new World(map, rules);
    const { waterDepth: _, ...rest } = map;
    const { waterDepth: __, ...back } = json(b.toMap('x', 'x', '')) as MapFile;
    expect(back).toEqual(rest);
    expect([...b.water.bed]).toEqual([...w.water.bed]);
    expect(Math.abs(b.water.volume() - w.water.volume())).toBeLessThan(1e-3 * Math.max(1, w.water.volume()));
  });
  it('dům si pamatuje dveře v každém patře a ozdoby', () => {
    const w = again(open('palace'));
    const [x, y] = [14, 25];
    w.apply({ type: 'houseDoor', tile: w.tile(x, y), side: 3, floor: 1, kind: 'dvere' });
    expect(doorAt(again(w), x, y, 3, 1)).toBe('dvere');
    // Se zbouraným patrem zmizí i jeho dveře.
    const top = w.structureAt(13, 25)!.house!;
    expect(top.doors).toEqual([{ d: 3, k: 2, kind: 'vrata' }]);
    w.apply({ type: 'erase', tiles: [w.tile(13, 25)] });
    expect(top.floors.length).toBe(2);
    expect(top.doors).toBeUndefined();
  });
  it('hra uložená starší verzí bez nových údajů jde načíst', () => {
    const f = json(open('domy').save()) as unknown as Omit<SaveFile, 'climate'> & { climate: Record<string, unknown> };
    delete f.climate.time; delete f.climate.flows;
    const w = World.load(f as unknown as SaveFile, rules);
    expect([w.climate.time, w.climate.flows]).toEqual([14.5, false]);
  });
});
