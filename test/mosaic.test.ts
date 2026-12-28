import { describe, expect, it } from 'vitest';
import { DEFAULT_MOSAIC, MAX_MOSAICS, mosaicImage, mosaicLines, mosaicOf, type Net, NETS, randomMosaic, WALL_LAYERS, wallMosaic } from '../src/sim/mosaic';
import { roadGeometry } from '../src/render/roadModel';
import { structuresMeshes } from '../src/render/structureModels';
import { type SaveFile, validateMap, World } from '../src/sim/world';
import { custom, loadMap, rules, world } from './helpers';

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const nets = Object.keys(NETS) as Net[];

describe('generátor mozaik', () => {
  it.each(nets)('síť %s vyplní rovinu mnohoúhelníky beze zbytku', (net) => {
    const { plan } = mosaicLines(mosaicOf({ net }));
    const area = plan.polys.reduce((n, p) => n + p.pts.reduce((a, [x, y], i) => { const [u, v] = p.pts[(i + 1) % p.pts.length]!; return a + x * v - u * y; }, 0) / 2, 0);
    expect(area).toBeCloseTo(plan.w * plan.h, 6);
  });

  it.each(nets)('v síti %s na sebe pásky navazují ve všech úhlech', (net) => {
    for (const depth of [1, 2, 3]) for (const angle of [36, 45, 54, 60, 66, 75]) {
      const { plan, lines } = mosaicLines(mosaicOf({ net, depth, angle }));
      // Každý konec čáry sdílí ještě jiná čára, vzor tedy nikde nekončí naslepo.
      const ends = new Map<string, number>();
      const near = (v: number, m: number): number => { const r = ((v % m) + m) % m; return Math.round((r > m - 1e-4 ? 0 : r) * 1000); };
      for (const l of lines) for (const [x, y] of l) { const k = `${near(x, plan.w)},${near(y, plan.h)}`; ends.set(k, (ends.get(k) ?? 0) + 1); }
      expect([...ends.values()].filter((n) => n < 2).length, `${depth} ${angle}`).toBe(0);
      expect(lines.flat(2).every(Number.isFinite)).toBe(true);
    }
  });

  it('ze stejného zadání je vždy stejný obrázek a náhodné vzory se liší', () => {
    const of = (m: ReturnType<typeof mosaicOf>): string => mosaicImage(m, 48).join();
    expect(of(randomMosaic(5))).toBe(of(randomMosaic(5)));
    expect(new Set(Array.from({ length: 12 }, (_, i) => of(randomMosaic(i)))).size).toBe(12);
    expect(new Set(Array.from({ length: WALL_LAYERS }, (_, i) => of(wallMosaic(i)))).size).toBeGreaterThan(WALL_LAYERS - 3);
  });

  it('nesmyslné zadání srovná', () => {
    expect(mosaicOf({ net: 'nic' as never, angle: NaN, depth: 9, strap: -1, tint: 'x' as never, size: 99 })).toEqual({ ...DEFAULT_MOSAIC, depth: 3, strap: 0, size: 4 });
    expect(mosaicOf(null)).toEqual(DEFAULT_MOSAIC);
  });
});

describe('mozaiková dlažba', () => {
  const lay = (w: World, tiles: number[], seed: number): void => w.apply({ type: 'road', tiles, road: 'mozaika', mosaic: randomMosaic(seed) });

  it('každý čtverec si drží svůj vzor i po uložení hry a mapy', () => {
    const w = custom(12, () => 1);
    lay(w, [w.tile(3, 3), w.tile(4, 3)], 1); lay(w, [w.tile(4, 3), w.tile(5, 3)], 2);
    w.apply({ type: 'road', tiles: [w.tile(7, 7)], road: 'mozaika' });
    const seen = (v: World): string => JSON.stringify([[3, 3], [4, 3], [5, 3], [7, 7]].map(([x, y]) => v.mosaics[v.inlay[v.tile(x!, y!)]!]));
    expect(seen(w)).toBe(JSON.stringify([1, 2, 2].map((n) => randomMosaic(n)).concat(DEFAULT_MOSAIC)));
    const m = json(w.toMap('k', 'k', ''));
    expect(validateMap(m)).toEqual([]);
    for (const v of [World.load(json(w.save()) as SaveFile, rules), new World(m, rules)]) { expect(seen(v)).toBe(seen(w)); expect(v.laidMosaics()).toEqual(w.laidMosaics()); }
    w.apply({ type: 'road', tiles: [w.tile(3, 3)], road: null });
    expect(w.laidMosaics().map((l) => l.design)).not.toContainEqual(randomMosaic(1));
  });

  it('starší hra bez vzorů se načte a chybný záznam v mapě se ohlásí', () => {
    const w = custom(12, () => 1);
    lay(w, [w.tile(3, 3)], 4);
    const { mosaics: _, ...old } = w.save();
    expect(World.load(old, rules).laidMosaics()[0]!.design).toEqual(DEFAULT_MOSAIC);
    expect(validateMap({ ...w.toMap('k', 'k', ''), mosaics: [{ design: DEFAULT_MOSAIC, tiles: [-1] }] })[0]).toContain('mosaics');
  });

  it('při plné zásobě další vzor odmítne, po odstranění jednoho ho přijme', () => {
    const w = custom(12, () => 1);
    for (let i = 0; i < MAX_MOSAICS - 1; i++) lay(w, [w.tile(1 + (i % 10), 1 + Math.floor(i / 10))], 50 + i);
    lay(w, [w.tile(5, 9)], 999);
    expect(w.roads[w.tile(5, 9)]).toBe(0);
    expect(w.events.at(-1)!.text).toContain('mozaik');
    w.apply({ type: 'road', tiles: [w.tile(1, 1)], road: null });
    lay(w, [w.tile(5, 9)], 999);
    expect(w.mosaics[w.inlay[w.tile(5, 9)]!]).toEqual(randomMosaic(999));
    expect(w.mosaics[w.inlay[w.tile(2, 1)]!]).toEqual(randomMosaic(51));
  });

  it('lem je na kraji a mezi dvěma vzory, uvnitř ne', () => {
    const w = custom(12, () => 1);
    lay(w, [w.tile(3, 3), w.tile(4, 3)], 1); lay(w, [w.tile(5, 3)], 2);
    const g = roadGeometry(w);
    const [way, tile] = [g.getAttribute('aWay').array, g.getAttribute('aTile').array];
    const arms = (x: number): number => { for (let i = 0; i < tile.length / 2; i++) if (tile[i * 2] === x) return way[i * 4 + 1]!; return -1; };
    expect([arms(3), arms(4), arms(5)]).toEqual([0b1110, 0b1011, 0b1111]);
  });
});

describe('nástěnné mozaiky', () => {
  it('mají je kostely a mešity, ostatní domy ne', () => {
    const count = (style: string): number => {
      const structures = Array.from({ length: 15 }, (_, i) => ({ type: 'house' as const, x: 4 + (i % 5), y: 4 + Math.floor(i / 5), house: { style, floors: ['kamen', 'kamen', 'kamen'], unit: 5 } }));
      const t = structuresMeshes(custom(14, () => 1, { structures })).tiles;
      const [p, m] = [t.getAttribute('position').array, t.getAttribute('aMosaic').array];
      expect(p.length).toBe(m.length);
      expect([...p, ...m].every(Number.isFinite)).toBe(true);
      for (let i = 2; i < m.length; i += 3) { expect(m[i]).toBeGreaterThanOrEqual(MAX_MOSAICS); expect(m[i]).toBeLessThan(MAX_MOSAICS + WALL_LAYERS); }
      return p.length / 9;
    };
    expect(count('islam')).toBeGreaterThan(40);
    expect(count('gotika')).toBeGreaterThan(5);
    expect(count('poustni_hrad')).toBe(0);
    expect(count('hradni')).toBe(0);
  });

  it('obklady leží těsně před zdí stavby na mapě kostelů', () => {
    const { solid, tiles } = structuresMeshes(world('kostely'));
    solid.computeBoundingBox(); tiles.computeBoundingBox();
    expect(solid.boundingBox!.containsBox(tiles.boundingBox!)).toBe(true);
    expect(loadMap('kostely').mosaics!.length).toBe(3);
  });
});
