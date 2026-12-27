import { Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { pick } from '../src/render/view';
import { structuresGeometry } from '../src/render/structureModels';
import { validateWalls, type WallRule } from '../src/sim/rules';
import { costOf, walkwayCost } from '../src/sim/walls';
import { type MapFile, World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';

type S = NonNullable<MapFile['structures']>[number];
const kinds = (change: Partial<WallRule>): Record<string, WallRule> => ({ ...rules.walls, kamen: { ...rules.walls.kamen!, ...change } });
/** Koryto x = 6 až 12 přehrazené zdí na řádku 9, nad ní voda. mid nahradí zdi, které překryje. */
const dam = (mid: Partial<S> & { x: number }, change: Partial<WallRule> = {}, thick = 1): World => {
  const { x, ...rest } = mid;
  const cover = rest.type === 'gate' ? { 3: [x], 4: [x, x + 1], 5: [x - 1, x, x + 1] }[rest.size as 3 | 4 | 5]! : [x];
  return custom(18, (px, y) => (px >= 6 && px <= 13 && y >= 3 ? 2 : 6), {
    wallRules: kinds(change),
    structures: [...Array.from({ length: 9 }, (_, i) => i + 5).filter((k) => !cover.includes(k)).map((k): S => ({ type: 'wall', x: k, y: 9, thick, kind: 'kamen' })), { type: 'wall', x, y: 9, kind: 'kamen', thick, ...rest }],
    water: [{ x: 6, y: 3, w: 7, h: 6, level: 3.6 }],
  });
};
const through = (w: World, seconds: number): number => {
  run(w, seconds);
  let v = w.water.drained;
  for (let y = 48; y < 85; y++) for (let x = 25; x < 70; x++) v += w.water.depth[y * w.water.nx + x]! * 0.04;
  expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
  return v;
};
const visit = (w: World, x: number, y: number, up = false, seconds = 40): boolean => {
  const u = w.units[0]!;
  w.apply({ type: 'move', unit: u.id, x, y, up });
  run(w, seconds);
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};
const gate = (size: number, open = false): Partial<S> & { x: number } => ({ type: 'gate', x: 9, size, dir: 0, open });

describe('průtok vrat a propustku', () => {
  it('se řídí nastavením druhu hradby', () => {
    const pipe = through(dam({ x: 9, culvert: true }), 8);
    const half = through(dam({ x: 9, culvert: true }, { culvertFlow: 0.5 }), 8);
    expect(half / pipe).toBeGreaterThan(0.4);
    expect(half / pipe).toBeLessThan(0.65);
    const leaks = [0, 0.15, 0.4].map((gateLeak) => through(dam(gate(3), { gateLeak }), 8));
    expect(leaks[0]).toBeLessThan(1e-9);
    expect(leaks[1]! / pipe).toBeLessThan(0.3);
    expect(leaks[2]).toBeGreaterThan(leaks[1]! * 1.7);
  });
  it('platí hned po změně v editoru a starší druhy bez údaje dostanou výchozí', () => {
    const w = dam(gate(4), { gateLeak: 0 });
    expect(through(w, 4)).toBeLessThan(1e-9);
    w.apply({ type: 'wallRules', walls: kinds({ gateLeak: 1 }) });
    expect(through(w, 4)).toBeGreaterThan(0.01);
    const { culvertFlow: _c, gateLeak: _g, ...old } = rules.walls.kamen!;
    expect(validateWalls({ kamen: old })).toEqual([]);
    expect(validateWalls(kinds({ gateLeak: 1.5 })).length).toBe(1);
    expect(validateWalls(kinds({ culvertFlow: 0 })).length).toBe(1);
  });
});

describe('vodní brána na 3 dílky', () => {
  it.each([0, 1, 2])('s tloušťkou %i těsní, prosakuje jen středem a otevřená pustí skoro totéž co dvoudílková', (thick) => {
    for (const size of [3, 4, 5]) expect(through(dam(gate(size), { gateLeak: 0 }, thick), 6)).toBeLessThan(1e-9);
    const leak = through(dam(gate(5), {}, thick), 8) / through(dam(gate(4), {}, thick), 8);
    expect(leak).toBeGreaterThan(0.7);
    expect(leak).toBeLessThan(1.4);
    const ratio = through(dam(gate(5, true), {}, thick), 3) / through(dam(gate(4, true), {}, thick), 3);
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.3);
  });
  it('je souměrná kolem prostředního čtverce a projde se jen jím', () => {
    for (const dir of [0, 1]) {
      const at = (a: number, b: number): [number, number] => (dir === 0 ? [a, b] : [b, a]);
      const w = custom(16, () => 2, { units: [{ kind: 'worker', x: at(8, 12)[0], y: at(8, 12)[1] }] });
      w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 14 }, (_, i) => w.tile(...at(i + 1, 8))), free: true });
      w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(...at(8, 8))], free: true, spec: { size: 5 } });
      expect([6, 7, 8, 9, 10].map((a) => w.structureAt(...at(a, 8))?.type)).toEqual(['wall', 'gate', 'gate', 'gate', 'wall']);
      const row = (): number[] => Array.from({ length: 80 }, (_, i) => { const [x, y] = dir === 0 ? [i, 42] : [42, i]; return w.water.bed[y * w.water.nx + x]!; }).slice(35, 50);
      expect(row()).toEqual(row().reverse());
      expect(visit(w, ...at(8, 4))).toBe(false);
      w.apply({ type: 'gate', tile: w.tile(...at(7, 8)), open: true });
      expect(row()).toEqual(row().reverse());
      expect(row().filter((h) => h === 1).length).toBe(9);
      expect(visit(w, ...at(8, 4))).toBe(true);
      expect(visit(w, ...at(7, 8))).toBe(false);
      w.apply({ type: 'erase', tiles: [w.tile(...at(9, 8))] });
      expect([7, 8, 9].map((a) => w.structureAt(...at(a, 8)))).toEqual([null, null, null]);
    }
  });
});

describe('lávka na vratech', () => {
  const make = (size: number, walkway: boolean, dir = 0): { w: World; at: (a: number, b: number) => [number, number] } => {
    const at = (a: number, b: number): [number, number] => (dir === 0 ? [a, b] : [b, a]);
    const w = custom(18, () => 2, { units: [{ kind: 'worker', x: at(4, 12)[0], y: at(4, 12)[1] }] });
    w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 13 }, (_, i) => w.tile(...at(i + 2, 8))), free: true });
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(...at(4, 8))], free: true });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(...at(9, 8))], free: true, spec: { size, walkway } });
    return { w, at };
  };
  it.each([3, 4, 5])('velikost %i: po zavřených vratech se přejde, po otevřených ne', (size) => {
    for (const dir of [0, 1]) {
      const { w, at } = make(size, true, dir);
      let low = Infinity;
      expect(visit(w, ...at(7, 8), true)).toBe(true);
      w.apply({ type: 'move', unit: 1, x: at(13, 8)[0], y: at(13, 8)[1], up: true });
      run(w, 20, () => { low = Math.min(low, w.unitHeight(w.units[0]!)); });
      expect(Math.floor(w.units[0]![dir === 0 ? 'x' : 'y'])).toBe(13);
      expect(low).toBeCloseTo(2, 6);
      w.apply({ type: 'gate', tile: w.tile(...at(9, 8)), open: true });
      expect(visit(w, ...at(7, 8), true)).toBe(false);
      w.apply({ type: 'gate', tile: w.tile(...at(9, 8)), open: false });
      expect(visit(w, ...at(7, 8), true)).toBe(true);
      const bare = make(size, false, dir);
      expect(visit(bare.w, ...bare.at(13, 8), true)).toBe(false);
    }
  });
  it('vrata se pod jednotkou neotevřou, lávka se nesundá a jednotka před otevřenými zastaví', () => {
    const { w, at } = make(5, true);
    const t = w.tile(...at(9, 8));
    expect(visit(w, ...at(9, 8), true)).toBe(true);
    w.apply({ type: 'gate', tile: t, open: true });
    w.apply({ type: 'walkway', tile: t, on: false, free: true });
    expect(w.structureAt(...at(9, 8))).toMatchObject({ open: false, walkway: true });
    expect(w.events.at(-1)!.text).toMatch(/lávce/);
    expect(visit(w, ...at(7, 8), true)).toBe(true);
    w.apply({ type: 'move', unit: 1, x: 13, y: 8, up: true });
    w.apply({ type: 'gate', tile: t, open: true });
    run(w, 6, () => { expect(w.unitHeight(w.units[0]!)).toBeCloseTo(2, 6); });
    expect(w.units[0]!.x).toBeLessThan(9);
  });
  it('přidá se i dodatečně, za příplatek, a jen na vodní bránu', () => {
    const { w, at } = make(4, false);
    const spec = { kind: 'kamen', thick: 1, high: 1, size: 4, dir: 0 };
    const wood = (list: [string, number][]): number => list.find(([r]) => r === 'wood')?.[1] ?? 0;
    expect(wood(costOf(rules, 'gate', { ...spec, walkway: true })) - wood(costOf(rules, 'gate', spec))).toBe(wood(walkwayCost(rules, 4)));
    w.stock = { wood: 100, stone: 0 };
    w.apply({ type: 'walkway', tile: w.tile(...at(10, 8)), on: true, free: false });
    expect(w.stock.wood).toBe(100 - wood(walkwayCost(rules, 4)));
    expect([9, 10].map((x) => w.structureAt(x, 8)!.walkway)).toEqual([true, true]);
    w.apply({ type: 'walkway', tile: w.tile(6, 8), on: true, free: true });
    expect(w.events.at(-1)!.text).toMatch(/vodní bránu/);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(13, 8)], free: true, spec: { size: 1, walkway: true } });
    expect(w.structureAt(13, 8)!.walkway ?? false).toBe(false);
    const again = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(again.structureAt(10, 8)).toEqual(w.structureAt(10, 8));
  });
  it('model se vejde mezi čtverce brány, má platné souřadnice a po změně se překreslí', () => {
    for (const size of [3, 4, 5]) {
      const { w, at } = make(size, false);
      const t = w.tile(...at(9, 8));
      const look = (): number[] => { const p = [...structuresGeometry(w).getAttribute('position').array]; expect(p.every(Number.isFinite)).toBe(true); return p; };
      const looks = [look()];
      w.apply({ type: 'walkway', tile: t, on: true, free: true });
      looks.push(look());
      w.apply({ type: 'gate', tile: t, open: true });
      looks.push(look());
      expect(new Set(looks.map(String)).size).toBe(3);
    }
  });
});

it('myš zavřená vrata trefí po celé šířce, i ve spáře, kudy prosakuje voda', () => {
  for (const size of [3, 4, 5]) for (const walkway of [false, true]) {
    const w = dam({ ...gate(size), walkway });
    const middle = size === 4 ? 10 : 9.5;
    const half = size === 3 ? 0.25 : 0.75;
    for (let o = -half; o <= half; o += 0.05) for (const y of [1.3, 1.9]) {
      const to = new Vector3(middle + o, y, 9.5);
      const from = new Vector3(middle + o, y + 6, 15);
      const hit = pick(w, new Ray(from, to.sub(from).normalize()), true)!;
      expect(Math.floor(hit.z)).toBe(9);
    }
  }
});

describe('přebírání vlastností hradby', () => {
  it('brána je převezme všechny, nebo žádnou', () => {
    for (const size of [0, 1, 2, 3, 4, 5]) for (const auto of [true, false]) {
      const w = custom(16, () => 2, {});
      w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 12 }, (_, i) => w.tile(8, i + 2)), free: true, spec: { kind: 'cihla', thick: 2, high: 0 } });
      w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(8, 8)], free: true, spec: { size, auto, kind: 'drevo', thick: 1, high: 1 } });
      expect(w.structureAt(8, 8)).toMatchObject(auto ? { type: 'gate', kind: 'cihla', thick: 2, high: 0, dir: 1 } : { type: 'gate', kind: 'drevo', thick: 1, high: 1, dir: 1 });
    }
  });
  it('ukázková mapa má vrata s lávkou, na kterou se dá dojít', () => {
    const w = new World(loadMap('mosty'), rules);
    expect(w.structureAt(20, 7)).toMatchObject({ type: 'gate', walkway: true });
    expect(visit(w, 20, 7, true, 60)).toBe(true);
  });
});
