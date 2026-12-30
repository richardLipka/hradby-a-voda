import { Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { pick } from '../src/render/view';
import { doorOf, doorsOf, SIDES, unitTiles, unitBase } from '../src/sim/houses';
import { frontage, roadFills, roadLinks } from '../src/sim/roads';
import { spanTiles } from '../src/sim/viaducts';
import { World } from '../src/sim/world';
import { custom, loadMap, rules, run, world } from './helpers';

const HALF = 'hrazdeni';
/** Údolí mezi x 6 a 14 a přes něj most vedený řádkem 10. */
function valley(kind = 'velky', deep = 3): World {
  const w = custom(20, (x) => (x > 6 && x < 14 ? 6 - deep : 6));
  w.apply({ type: 'span', kind, x0: 4, y0: 10, x1: 16, y1: 10, free: true });
  expect(w.viaducts.length).toBe(1);
  return w;
}
const build = (w: World, x: number, y: number, material = HALF, style = 'mestska'): string => {
  w.events.length = 0;
  w.apply({ type: 'build', structure: 'house', tiles: [w.tile(x, y)], free: true, spec: { style, material } });
  return w.events.map((e) => e.text).join();
};
const road = (w: World, id: string, ...tiles: [number, number][]): void => { w.apply({ type: 'road', tiles: tiles.map(([x, y]) => w.tile(x, y)), road: id }); };
const door = (w: World, x: number, y: number): string | null => { const e = doorOf(w, unitTiles(w, x, y)); return e && `${e.x},${e.y},${e.d}`; };

describe('domy na mostě', () => {
  it('na kraj širokého mostu se vejdou dvě hrázděná nebo dřevěná podlaží, třetí ne', () => {
    for (const m of [HALF, 'drevo']) {
      const w = valley();
      expect(build(w, 9, 9, m)).toBe('');
      expect(build(w, 9, 9, m)).toBe('');
      expect(build(w, 9, 9, m)).toMatch(/nejvýš 2/);
      expect(w.structureAt(9, 9)!.house!.floors).toEqual([m, m]);
      expect(unitBase(w, 9, 9)).toBeCloseTo(3);
    }
  });

  it('odmítne střed, zdivo, jinou zástavbu, užší most i most o více patrech', () => {
    const w = valley();
    expect(build(w, 9, 10)).toMatch(/Prostředkem/);
    expect(build(w, 9, 9, 'kamen')).toMatch(/těžké/);
    expect(build(w, 9, 9, HALF, 'vesnicka')).toMatch(/zástavba/);
    expect(build(valley('kamenny'), 9, 10)).toMatch(/velký/);
    expect(build(valley('velky', 6), 9, 9)).toMatch(/úzký/);
    expect(w.structures.every((s) => s === null)).toBe(true);
  });

  it('s hradbou, věží a padacím dílem se vzájemně vylučují', () => {
    const w = valley();
    build(w, 9, 9);
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(9, 10), w.tile(10, 10)], free: true, spec: { kind: 'drevo' } });
    expect(w.structureAt(9, 10)).toBeNull();
    expect(w.structureAt(10, 10)?.type).toBe('wall');
    expect(build(w, 10, 11)).toMatch(/hradba/);
    w.apply({ type: 'bridgeTower', tile: w.tile(9, 10), on: true, high: 0, free: true });
    expect(w.viaducts[0]!.towers).toEqual([]);
  });

  it('lodžie v přízemí nic nenechá viset pod mostem a ke kraji má zábradlí', () => {
    const under = (w: World): number => { const p = structuresGeometry(w).getAttribute('position').array; let n = 0; for (let i = 1; i < p.length; i += 3) if (p[i]! < 3 - 0.3) n++; return n; };
    for (const slope of [0, 1]) for (const [x, y] of [[9, 9], [9, 11], [10, 9]] as const) {
      const w = slope ? custom(20, (i) => (i > 6 && i < 14 ? 4 : i <= 6 ? 6 : 7)) : valley();
      if (slope) w.apply({ type: 'span', kind: 'velky', x0: 4, y0: 10, x1: 16, y1: 10, free: true });
      build(w, x, y); build(w, x, y);
      expect(w.structureAt(x, y)!.house!.floors).toHaveLength(2);
      const before = under(w);
      const size = structuresGeometry(w).getAttribute('position').count;
      w.apply({ type: 'cut', tile: w.tile(x, y), floor: 0, on: true, look: 'tramy', extras: [] });
      expect(w.structureAt(x, y)!.house!.cuts).toHaveLength(1);
      expect(structuresGeometry(w).getAttribute('position').count).not.toBe(size);
      expect(under(w), `${x},${y},${slope}`).toBe(before);
    }
  });

  it('dveře má do cesty, projde se kolem něj a voda pod ním teče dál', () => {
    const w = valley();
    const bed = [...w.water.bed];
    for (let x = 7; x <= 12; x++) for (const y of [9, 11]) build(w, x, y);
    expect([...w.water.bed]).toEqual(bed);
    expect(door(w, 9, 9)).toMatch(/,9,1$/);
    expect(door(w, 9, 11)).toMatch(/,11,3$/);
    w.units.push({ id: 90, kind: 'worker', x: 3.5, y: 10.5, heading: [0, 1], path: [], job: { type: 'idle' }, working: false });
    w.apply({ type: 'move', unit: 90, x: 17, y: 10, up: false } as never);
    run(w, 30);
    expect(Math.floor(w.units.at(-1)!.x)).toBe(17);
  });

  it('mazání bere nejdřív podlaží, pak dům a nakonec most; uložení dům zachová', () => {
    const w = valley();
    build(w, 9, 9); build(w, 9, 9);
    expect(World.load(w.save(), rules).structureAt(9, 9)!.house!.floors.length).toBe(2);
    const erase = (): void => { w.apply({ type: 'erase', tiles: [w.tile(9, 9)] }); };
    erase(); expect(w.structureAt(9, 9)!.house!.floors.length).toBe(1);
    erase(); expect([w.structureAt(9, 9), w.viaducts.length]).toEqual([null, 1]);
    erase(); expect(w.viaducts.length).toBe(0);
  });

  it('myš s nástrojem Dům trefí krajní dílek i vedle úzké mostovky', () => {
    const w = valley();
    for (const [z, lane] of [[11.1, 11], [11.7, 11], [9.8, 9], [9.2, 9], [10.5, 10]] as const) {
      const from = new Vector3(9.5, 12, z + 6);
      const hit = pick(w, new Ray(from, new Vector3(9.5, 3, z).sub(from).normalize()), z !== 9.2, true)!;
      expect([Math.floor(hit.x), Math.floor(hit.z)], `${z}`).toEqual([9, lane]);
      expect(hit.y).toBeCloseTo(3, 1);
    }
  });

  it('dům na břehu a dům na mostě zůstanou dva domy', () => {
    const w = valley();
    const v = w.viaducts[0]!;
    build(w, v.x, 9); build(w, v.x - 1, 9);
    expect(w.structureAt(v.x, 9)!.house!.unit).not.toBe(w.structureAt(v.x - 1, 9)!.house!.unit);
  });
});

describe('cesty ke stavbám', () => {
  it('cesta, která dojde k samostatnému domu z kterékoli strany, si vynutí dveře a navazuje na ně', () => {
    SIDES.forEach(([dx, dy], d) => {
      const w = custom(20, () => 3);
      build(w, 10, 10, HALF, 'vesnicka');
      road(w, 'pesina', [10 + dx, 10 + dy], [10 + 2 * dx, 10 + 2 * dy]);
      expect(door(w, 10, 10)).toBe(`10,10,${d}`);
      expect(roadLinks(w, 10 + dx, 10 + dy)[((d + 2) % 4) * 2]).toBe(true);
    });
  });

  it('dvě cesty ze dvou stran znamenají dvoje dveře, cesta kolem jen jedny s odbočkou', () => {
    const w = custom(20, () => 3);
    build(w, 10, 10, HALF, 'vesnicka'); build(w, 11, 10, HALF, 'vesnicka');
    road(w, 'pesina', [9, 10], [8, 10]);
    road(w, 'pesina', [11, 11], [11, 12]);
    expect(doorsOf(w, unitTiles(w, 10, 10)).map((e) => e.d).sort()).toEqual([1, 2]);
    const past = custom(20, () => 3);
    build(past, 10, 10, HALF, 'vesnicka');
    road(past, 'vozova', ...Array.from({ length: 7 }, (_, i): [number, number] => [7 + i, 11]));
    expect(doorsOf(past, unitTiles(past, 10, 10)).map((e) => e.d)).toEqual([1]);
    expect(past.roads.reduce((n, _, t) => n + (roadLinks(past, t % 20, Math.floor(t / 20))[6] ? 1 : 0), 0)).toBe(1);
  });

  it('v řadě domů cesta sahá až ke zdem do ulice, do uzavřeného dvora ne', () => {
    const w = custom(24, () => 3);
    for (let y = 8; y <= 12; y++) for (let x = 6; x <= 14; x++) if (y === 8 || y === 12 || x === 6 || x === 14) build(w, x, y, 'cihla');
    road(w, 'vozova', ...Array.from({ length: 13 }, (_, i): [number, number] => [4 + i, 13]));
    road(w, 'vozova', ...Array.from({ length: 5 }, (_, i): [number, number] => [8 + i, 11]));
    for (let x = 7; x <= 13; x++) expect(roadFills(w, x, 13)).toBe(8);
    for (let x = 8; x <= 12; x++) { expect(roadFills(w, x, 11)).toBe(0); expect(roadLinks(w, x, 11)[2]).toBe(x === 8 || x === 12); }
    for (const x of [7, 10, 13]) expect(door(w, x, 12)).toMatch(/,12,1$/);
  });

  it('zadní dvířka dostane dům tam, kam ve dvoře dovedeš pěšinu, a hlavní dveře zůstanou do ulice', () => {
    // malý dvůr 7 × 3 i velký 11 × 7, který už nádvoří s arkádami není
    for (const [x1, y1] of [[14, 12], [18, 16]] as const) {
      const w = custom(24, () => 3);
      for (let y = 8; y <= y1; y++) for (let x = 6; x <= x1; x++) if (y === 8 || y === y1 || x === 6 || x === x1) build(w, x, y, 'cihla');
      const backs = (): string[] => [...new Set(w.structures.flatMap((s, t) => (s ? doorsOf(w, unitTiles(w, t % 24, Math.floor(t / 24))).filter((e) => e.back).map((e) => `${e.x},${e.y},${e.d}`) : [])))];
      const main = door(w, 10, 8);
      expect(main).toMatch(/,8,3$/);
      expect(backs()).toEqual([]);
      road(w, 'pesina', [10, 9], [10, 10]);
      expect(backs()).toEqual(['10,8,1']);
      expect(door(w, 10, 8)).toBe(main);
      expect(roadLinks(w, 10, 9)[6]).toBe(true);
      // pěšina prodloužená napříč celým dvorem má dvířka na obou koncích
      road(w, 'pesina', ...Array.from({ length: y1 - 9 }, (_, i): [number, number] => [10, 9 + i]));
      expect(backs().sort()).toEqual([`10,${y1},3`, '10,8,1']);
    }
  });

  it('dlažba ve dvoře dvířka nedělá a pěšina do rohu patří domu, na který míří', () => {
    const w = custom(24, () => 3);
    for (let y = 8; y <= 12; y++) for (let x = 6; x <= 14; x++) if (y === 8 || y === 12 || x === 6 || x === 14) build(w, x, y, 'cihla');
    const back = (x: number, y: number): string[] => doorsOf(w, unitTiles(w, x, y)).filter((e) => e.back).map((e) => `${e.x},${e.y},${e.d}`);
    road(w, 'kocici', [10, 9]);
    expect(w.roads[w.tile(10, 9)]).toBeTruthy();
    expect(back(10, 8)).toEqual([]);
    road(w, 'pesina', [7, 9], [8, 9], [8, 10]);
    expect(back(6, 9)).toEqual(['6,9,0']);
    expect(back(7, 8)).toEqual([]);
  });

  it('naváže na most, padací most, bránu i dveře věže, na mostní hradbu a skrz zeď ne', () => {
    for (const kind of ['lavka', 'kamenny', 'velky']) {
      const w = valley(kind);
      const v = w.viaducts[0]!;
      road(w, 'vozova', [v.x - 1, 10], [v.x + v.len, 10]);
      expect(roadLinks(w, v.x - 1, 10)[0], kind).toBe(true);
      expect(roadLinks(w, v.x + v.len, 10)[4], kind).toBe(true);
    }
    const w = custom(20, () => 3);
    for (let x = 5; x <= 12; x++) w.apply({ type: 'build', structure: x === 8 ? 'gate' : 'wall', tiles: [w.tile(x, 10)], free: true, spec: { kind: 'kamen' } });
    road(w, 'vozova', [8, 11], [6, 11]);
    expect(roadLinks(w, 8, 11)[6]).toBe(true);
    expect(roadLinks(w, 6, 11)[6]).toBe(false);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(15, 5)], free: true, spec: { kind: 'kamen', size: 0 } });
    road(w, 'pesina', [15, 6]);
    expect(roadLinks(w, 15, 6)[6]).toBe(true);
    const d = custom(20, (x) => (x === 10 || x === 11 ? 2 : 4));
    d.apply({ type: 'build', structure: 'bridge', tiles: [d.tile(10, 8)], free: true, spec: { size: 0, dir: 0 } });
    expect(d.structureAt(10, 8)?.type).toBe('bridge');
    road(d, 'vozova', [9, 8], [11, 8]);
    expect([roadLinks(d, 9, 8)[0], roadLinks(d, 11, 8)[4]]).toEqual([true, true]);
  });
});

it('ukázková mapa: domy na mostě splňují pravidla a každá cesta ve vsi vede ke dveřím', () => {
  const w = world('podmosti');
  const m = loadMap('podmosti');
  const v = w.viaducts[0]!;
  const on = spanTiles(w.spanRule(v), v).filter(([x, y]) => w.structureAt(x, y));
  expect(on.length).toBe(15);
  for (const [x, y] of on) { expect(w.structureAt(x, y)!.house!.floors.length).toBeLessThanOrEqual(2); expect(y).not.toBe(12); }
  expect(w.viaducts.length).toBe(m.bridges!.length);
  const { doors } = frontage(w);
  for (const [x, y] of [[5, 24], [12, 25], [7, 31], [9, 37], [5, 29], [33, 14]] as const) expect(SIDES.some((_, d) => doors.has(w.tile(x, y) * 4 + d)), `${x},${y}`).toBe(true);
  expect(doorsOf(w, unitTiles(w, 11, 30)).length).toBe(2);
});
