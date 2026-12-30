import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { CUT_LOOKS, cutAt, cutProblem, doorOf, houseTile, unitTiles } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { at, flat, put, type S, sides, tops } from './houseHelpers';
import { rules } from './helpers';

const [K, C, H, D] = ['kamen', 'cihla', 'hrazdeni', 'drevo'];
const block = (style: string, f: string[], w = 3, h = 2, unit = 7): S[] => Array.from({ length: w * h }, (_, i): S => { const s = at(6 + (i % w), 6 + Math.floor(i / w), style, f); (s as { house: { unit?: number; big?: boolean } }).house.unit = unit; (s as { house: { big?: boolean } }).house.big = true; return s; });
const cut = (w: World, x: number, y: number, floor: number, on = true, extra = {}): void => w.apply({ type: 'cut', tile: w.tile(x, y), floor, on, ...extra });
const clean = (w: World): boolean => structuresGeometry(w).getAttribute('position').array.every((v) => Number.isFinite(v));

describe('vyříznutý blok domu', () => {
  it('jde jen pod patrem a od kraje dovnitř', () => {
    const w = flat(block('mestska', [K!, C!, C!], 3, 3));
    expect(cutProblem(w, 7, 8, 2)).toMatch(/patro není/);
    expect(cutProblem(w, 7, 7, 1)).toMatch(/od kraje/);
    cut(w, 7, 8, 1);
    expect(cutAt(w, 7, 8, 1)).toEqual({ k: 1 });
    expect(cutProblem(w, 7, 7, 1)).toBeNull();
    cut(w, 7, 7, 2);
    expect(w.structureAt(7, 7)!.house!.cuts).toBeUndefined();
    expect(w.structureAt(7, 8)!.house!.floors).toHaveLength(3);
  });

  it('otevře průčelí, strop i podlaha zůstanou', () => {
    const w = flat(block('mestska', [K!, C!, C!]));
    const base = tops(w, 7.5, 7.3).length;
    // Paprsek podél x půl čtverce za průčelím: mezi bloky přibude zeď vedlejšího čtverce.
    const before = sides(w, 0.5 + 0.66 * 1.5, 7.5).filter((x) => x > 6.9 && x < 8.1).length;
    cut(w, 7, 7, 1, true, { look: 'oblouky', extras: [] });
    const after = sides(w, 0.5 + 0.66 * 1.5, 7.5).filter((x) => x > 6.9 && x < 8.1).length;
    expect(before).toBe(0);
    expect(after).toBeGreaterThanOrEqual(2);
    expect(tops(w, 7.5, 7.3).length).toBeGreaterThan(base);
    expect(clean(w)).toBe(true);
  });

  it('všechny tvary, zástavby a doplňky se nakreslí', () => {
    for (const [style, r] of Object.entries(rules.houses.styles)) {
      if (r.rank === 'church') continue;
      for (const f of [[K!, K!, K!], [C!, H!, D!]].map((l) => l.slice(0, Math.min(r.maxFloors, 3)))) for (const look of [undefined, ...Object.keys(CUT_LOOKS)]) {
        const w = flat(block(style, f, 3, 3));
        for (const k of f.length > 2 ? [0, 1] : [0]) for (const [x, y] of [[8, 8], [7, 8], [8, 7], [7, 7]] as const) cut(w, x, y, k, true, { look, extras: ['balkon', 'zavesy', 'kvetiny', 'lucerna', 'posezeni'] });
        expect(cutAt(w, 7, 7, 0), `${style} ${f} ${look}`).not.toBeNull();
        expect(clean(w), `${style} ${f} ${look}`).toBe(true);
      }
    }
  });

  it('dveře se vyříznutému přízemí vyhnou a ruční dveře zmizí se zdí', () => {
    const w = flat(block('mestska', [K!, C!], 3, 1));
    const door = doorOf(w, unitTiles(w, 6, 6))!;
    cut(w, door.x, door.y, 0);
    const next = doorOf(w, unitTiles(w, 6, 6))!;
    expect(next.x === door.x && next.y === door.y).toBe(false);
    w.apply({ type: 'houseDoor', tile: w.tile(next.x, next.y), side: next.d, floor: 0, kind: 'vrata' });
    cut(w, next.x, next.y, 0);
    expect(w.structureAt(next.x, next.y)!.house!.doors).toBeUndefined();
  });

  it('dům na pilířích nemá dveře a nespadne', () => {
    const w = flat(block('mestska', [K!, C!, C!], 2, 2));
    for (const [x, y] of [[6, 6], [7, 6], [6, 7], [7, 7]] as const) cut(w, x, y, 0);
    expect(doorOf(w, unitTiles(w, 6, 6))).toBeNull();
    expect(clean(w)).toBe(true);
  });

  it('klik shora strhne jen jedno podlaží a lodžie pod ním se zazdí', () => {
    const w = flat(block('mestska', [K!, C!, C!], 1, 1));
    cut(w, 6, 6, 1);
    w.apply({ type: 'erase', tiles: [w.tile(6, 6)] });
    expect(w.structureAt(6, 6)!.house!.floors).toEqual([K, C]);
    expect(w.structureAt(6, 6)!.house!.cuts).toBeUndefined();
    const v = flat(block('hradni', [K!, K!, K!], 1, 1));
    cut(v, 6, 6, 1);
    v.apply({ type: 'erase', tiles: [v.tile(6, 6)] });
    expect(v.structureAt(6, 6)!.house!.floors).toHaveLength(2);
    expect(v.structureAt(6, 6)!.house!.cuts).toBeUndefined();
  });

  it('zazdění stojí materiál toho podlaží a přístavba lodžii nezruší', () => {
    const w = flat(block('mestska', [K!, C!], 2, 1));
    cut(w, 7, 6, 0);
    put(w, 7, 6, 'mestska', C!);
    expect(cutAt(w, 7, 6, 0)).not.toBeNull();
    const before = { ...w.stock };
    cut(w, 7, 6, 0, false, { free: false });
    expect(cutAt(w, 7, 6, 0)).toBeNull();
    expect(w.stock).not.toEqual(before);
  });

  it('uložená data se očistí a lodžie přežije uložení', () => {
    const t = houseTile({ style: 'mestska', floors: [K, C], cuts: [{ k: 0, look: 'nesmysl', extras: ['lucerna', 'x'] }, { k: 1 }, { k: 0 }] } as never, rules);
    expect(t.cuts).toEqual([{ k: 0, extras: ['lucerna'] }]);
    const w = flat(block('mestska', [K!, C!, C!]));
    cut(w, 7, 7, 1, true, { look: 'sloupky', extras: ['zavesy'] });
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(cutAt(back, 7, 7, 1)).toEqual({ k: 1, look: 'sloupky', extras: ['zavesy'] });
  });
});
