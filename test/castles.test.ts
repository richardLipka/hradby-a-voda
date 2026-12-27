import { describe, expect, it } from 'vitest';
import { churchBody, doorOf, exitsOf, passages, unitTiles } from '../src/sim/houses';
import { housePlan } from '../src/render/housePlan';
import { structuresGeometry } from '../src/render/structureModels';
import { World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';
import { flat, type S, tops } from './houseHelpers';

const house = (x: number, y: number, style: string, floors: string[], unit = 9, plaster?: string): S => ({ type: 'house', x, y, house: { style, floors, unit, ...(plaster ? { plaster } : {}) } }) as S;
const box = (x0: number, y0: number, x1: number, y1: number, style: string, n: number, material = 'kamen', unit = 9): S[] => {
  const out: S[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(house(x, y, style, Array(n).fill(material), unit));
  return out;
};
const wall = (x: number, y: number): S => ({ type: 'wall', kind: 'kamen', thick: 1, high: 1, x, y }) as S;
const row = (x0: number, x1: number, y: number): S[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => wall(x0 + i, y));
const order = (w: World, x: number, y: number, up: boolean): void => { w.apply({ type: 'move', unit: w.units[0]!.id, x, y, up }); };

describe('lodě kostela', () => {
  for (const style of ['gotika', 'islam']) {
    it.each([[1, 0], [2, 0], [3, 1], [4, 1], [5, 2], [7, 2]] as const)(`${style}: na šířku %i má po stranách %i lodí`, (wide, aisles) => {
      const w = flat(box(3, 3, 10, 2 + wide, style, 4));
      const b = churchBody(w, unitTiles(w, 3, 3))!;
      expect([b.aisles, b.along]).toEqual([aisles, 0]);
    });
  }
  it('klášterní křídla a věž do lodi nepatří a portál je v ose průčelí', () => {
    const w = flat([...box(5, 3, 11, 5, 'gotika', 4), house(4, 4, 'gotika', Array(5).fill('kamen')), ...box(5, 6, 5, 9, 'gotika', 2), ...box(6, 9, 11, 9, 'gotika', 2), ...box(11, 6, 11, 8, 'gotika', 2)]);
    const tiles = unitTiles(w, 5, 3);
    expect(churchBody(w, tiles)).toMatchObject({ x0: 5, y0: 3, x1: 11, y1: 5 });
    expect(doorOf(w, tiles)).toEqual({ x: 4, y: 4, d: 2 });
    const two = flat([...box(5, 3, 11, 7, 'gotika', 4), house(4, 4, 'gotika', Array(5).fill('kamen')), house(4, 6, 'gotika', Array(5).fill('kamen'))]);
    expect(doorOf(two, unitTiles(two, 5, 3))).toEqual({ x: 5, y: 5, d: 2 });
  });
  it('hlavní loď je vyšší než boční', () => {
    const w = flat(box(3, 3, 10, 7, 'gotika', 4));
    const at = (z: number): number => tops(w, 5.52, z)[0]!;
    expect(at(5.5)).toBeGreaterThan(at(4.5) + 0.3);
    expect(at(4.5)).toBeGreaterThan(at(3.5) + 0.3);
  });
});

describe('hrad na hradbě', () => {
  it.each(['hradni', 'poustni_hrad', 'gotika', 'islam'])('%s: vedle hradby i na jejím konci má východ a dělník jím vyjde na ochoz', (style) => {
    for (const s of [[...row(3, 12, 8), ...box(5, 6, 8, 7, style, 3)], [...row(3, 8, 8), ...box(9, 7, 11, 9, style, 3)]]) {
      const w = custom(16, () => 1, { structures: s, units: [{ kind: 'worker', x: 7, y: 3 }] });
      expect(passages(w).out.size).toBeGreaterThan(0);
      order(w, 4, 8, true);
      run(w, 40);
      expect([Math.floor(w.units[0]!.x), Math.floor(w.units[0]!.y), w.units[0]!.up]).toEqual([4, 8, true]);
    }
  });
  it('městský dům ani volně stojící hrad východ nemají', () => {
    const w = flat([...row(3, 12, 8), ...box(5, 7, 7, 7, 'mestska', 3), ...box(4, 2, 7, 4, 'hradni', 3, 'kamen', 12)]);
    expect(exitsOf(w, 5, 7)).toEqual([]);
    expect(passages(w).inside.size).toBe(0);
  });
});

describe('paláce a omítky', () => {
  const ring = (x0: number, y0: number, x1: number, y1: number, style: string, n: number, material: string): S[] => box(x0, y0, x1, y1, style, n, material).filter((s) => s.x === x0 || s.x === x1 || s.y === y0 || s.y === y1);
  it('velký palác má nejvýš dvě větrné věže, menší jednu, dům žádnou', () => {
    const winds = (s: S[]): number => { const w = flat(s); return housePlan(w, unitTiles(w, s[0]!.x, s[0]!.y)).winds.length; };
    expect(winds(ring(3, 3, 9, 9, 'poustni', 2, 'cihla'))).toBe(2);
    expect(winds(box(3, 3, 5, 5, 'poustni', 2, 'cihla'))).toBe(1);
    expect(winds(box(3, 3, 4, 4, 'poustni', 2, 'cihla'))).toBe(0);
    expect(winds(box(3, 3, 10, 9, 'poustni_hrad', 3, 'cihla'))).toBe(2);
  });
  it('arkády jsou nejvýš ve třech patrech', () => {
    // Ve výšce čtvrtého arkádového podlaží už sloupky do dvora nevystupují.
    const w = flat(ring(3, 3, 8, 8, 'poustni_hrad', 5, 'kamen'));
    const p = structuresGeometry(w).getAttribute('position').array;
    let high = 0;
    for (let i = 0; i < p.length; i += 3) if (p[i]! > 4.05 && p[i]! < 7.95 && p[i + 2]! > 4.05 && p[i + 2]! < 7.95) high = Math.max(high, p[i + 1]!);
    const base = w.baseHeight(3, 3);
    expect(high).toBeGreaterThan(base + 2 * 0.78);
    expect(high).toBeLessThan(base + 3 * 0.78 + 0.45);
  });
  it('přebarví celý dům, barva přežije uložení a hrad ji nemá', () => {
    const w = flat([...box(3, 3, 5, 3, 'mestska', 2, 'cihla'), ...box(3, 8, 5, 9, 'hradni', 2, 'kamen', 12)]);
    w.apply({ type: 'plaster', tiles: [w.tile(4, 3), w.tile(3, 8)], plaster: 'modra' });
    expect(w.structureAt(3, 3)!.house!.plaster).toBe('modra');
    expect(w.structureAt(3, 8)!.house!.plaster).toBeUndefined();
    expect(World.load(w.save(), rules).structureAt(5, 3)!.house!.plaster).toBe('modra');
    w.apply({ type: 'plaster', tiles: [w.tile(4, 3)], plaster: 'neznama' });
    expect(w.structureAt(3, 3)!.house!.plaster).toBe('modra');
    w.apply({ type: 'plaster', tiles: [w.tile(4, 3)], plaster: null });
    expect(w.structureAt(3, 3)!.house!.plaster).toBeUndefined();
  });
  it('ukázková mapa se načte a vykreslí bez děr v souřadnicích', () => {
    const w = new World(loadMap('kostely'), rules);
    const p = structuresGeometry(w).getAttribute('position').array;
    expect(p.every(Number.isFinite)).toBe(true);
  });
});
