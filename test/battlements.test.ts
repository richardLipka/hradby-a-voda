import * as THREE from 'three';
import { merlon } from '../src/render/battlement';
import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { MeshBuilder } from '../src/render/meshBuilder';
import { structuresGeometry } from '../src/render/structureModels';
import { doorsOf, unitTiles } from '../src/sim/houses';
import { validateWalls } from '../src/sim/rules';
import { hasMerlons, type Merlon, MERLONS, merlonOf } from '../src/sim/walls';
import { World } from '../src/sim/world';
import { at, flat, sides } from './houseHelpers';
import { custom, rules } from './helpers';

const kinds = Object.keys(MERLONS) as Merlon[];
const fort = (o: object): World => custom(16, () => 1, { structures: Array.from({ length: 5 }, (_, i) => ({ type: 'wall' as const, x: 4 + i, y: 8, kind: 'kamen', thick: 0, high: 1, crenel: true, ...o })) });
const points = (w: World): number[] => [...structuresGeometry(w).getAttribute('position').array];
const height = (w: World): number => Math.max(...points(w).filter((_, i) => i % 3 === 1));

describe('tvary cimbuří', () => {
  it('každý tvar vypadá jinak, na tenké zdi, na ochozu, na věži i na bráně', () => {
    const cases: ((merlon: Merlon) => World)[] = [
      (merlon) => fort({ merlon }), (merlon) => fort({ merlon, thick: 1, crenel: false }), (merlon) => fort({ merlon, gallery: true, inner: 2 }),
      (merlon) => custom(16, () => 1, { structures: [{ type: 'tower', x: 6, y: 6, kind: 'kamen', size: 1, merlon }] }),
      (merlon) => custom(16, () => 1, { structures: [{ type: 'tower', x: 6, y: 6, kind: 'kamen', size: 1, round: false, merlon }] }),
      (merlon) => custom(16, () => 1, { structures: [{ type: 'gate', x: 6, y: 6, kind: 'kamen', size: 1, thick: 1, high: 1, roof: false, merlon }] }),
    ];
    for (const make of cases) {
      const all = kinds.map((k) => points(make(k)).map((v) => v.toFixed(3)).join());
      expect(new Set(all).size).toBe(3);
      expect(all.join()).not.toContain('NaN');
      // Zub nikde nevyroste do nesmyslné výšky.
      const [a, b, c] = kinds.map((k) => height(make(k)));
      expect(Math.max(a!, b!, c!) - Math.min(a!, b!, c!)).toBeLessThan(0.08);
    }
  });
  it('benátský zub je nejvyšší na krajích a nejnižší uprostřed, lícem ven', () => {
    const m = new MeshBuilder();
    merlon(m, 'benatske', { x: 0, z: 0, step: 1, depth: 0.2, y: 0, high: 1, angle: 0 }, new THREE.Color('#fff'));
    const g = m.build();
    const p = g.getAttribute('position');
    const top = (u: number): number => Math.max(...Array.from({ length: p.count }, (_, i) => (Math.abs(p.getX(i) - u) < 1e-6 ? p.getY(i) : 0)));
    expect([top(-0.42), top(0), top(0.42)].map((v) => +v.toFixed(3))).toEqual([1, 0.3, 1]);
    // Uzavřený tvar kromě spodku: objem z trojúhelníků vyjde kladný a menší než celý kvádr.
    let volume = 0;
    for (let i = 0; i < p.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)); volume += a!.dot(b!.cross(c!)) / 6; }
    expect(volume).toBeGreaterThan(0.84 * 0.2 * 0.6);
    expect(volume).toBeLessThan(0.84 * 0.2);
  });
  it('bez volby platí tvar druhu hradby: kámen gotický, pískovec islámský', () => {
    expect(validateWalls(rules.walls)).toEqual([]);
    expect(merlonOf(rules.walls.kamen!)).toBe('goticke');
    expect(merlonOf(rules.walls.piskovec!)).toBe('islamske');
    expect(points(fort({ kind: 'piskovec' }))).toEqual(points(fort({ kind: 'piskovec', merlon: 'islamske' })));
    expect(validateWalls({ kamen: { ...rules.walls.kamen!, merlon: 'x' as Merlon } })).toHaveLength(1);
  });
  it('příkaz změní hotovou hradbu i celou velkou věž, null volbu zruší a uložení ji zachová', () => {
    const w = custom(16, () => 1, { structures: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ({ type: 'tower' as const, x: 5 + x!, y: 5 + y!, kind: 'kamen', size: 2, at: [x!, y!] as [number, number] })) });
    w.apply({ type: 'merlon', tiles: [w.tile(5, 5)], merlon: 'benatske' });
    const got = (v: World): unknown[] => [[5, 5], [6, 5], [5, 6], [6, 6]].map(([x, y]) => v.structureAt(x!, y!)!.merlon);
    expect(got(w)).toEqual(Array(4).fill('benatske'));
    expect(got(World.load(w.save(), rules))).toEqual(got(w));
    expect(got(new World(w.toMap('a', 'a', ''), rules))).toEqual(got(w));
    w.apply({ type: 'merlon', tiles: [w.tile(5, 5)], merlon: null });
    expect(got(w)).toEqual(Array(4).fill(undefined));
  });
  it('věž převezme tvar z hradby a dřevo zuby nemá', () => {
    const w = fort({ merlon: 'benatske' });
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(6, 8)], free: true, spec: { size: 0 } });
    expect(w.structureAt(6, 8)!.merlon).toBe('benatske');
    expect(hasMerlons(rules.walls.drevo!, { type: 'tower', thick: 0, high: 0, size: 1 })).toBe(false);
  });
});

describe('poklop na věži', () => {
  const marks = (w: World): number => structuresGeometry(w).getAttribute('position').count;
  it('má ho jen věž bez střechy, malá i velká', () => {
    for (const size of [0, 1, 2]) {
      const make = (roof: boolean): World => { const w = flat(); w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(6, 6)], free: true, spec: { kind: 'kamen', auto: false, size, roof, round: false } }); return w; };
      const wood = (w: World): boolean => { const g = structuresGeometry(w); const [p, c] = [g.getAttribute('position'), g.getAttribute('color')]; const top = 0.5 + rules.walls.kamen!.towers[size]! * 0.5; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - top) < 0.06 && c.getX(i) > c.getZ(i) * 1.9) return true; return false; };
      expect(marks(make(false))).toBeGreaterThan(0);
      expect(wood(make(false))).toBe(true);
    }
  });
});

describe('zazdění oken', () => {
  const windows = (w: World, z: number): number => sides(w, 1.0, z).length;
  const model = (w: World): number => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, 6, 6)); return m.build().getAttribute('position').count; };
  it('slepá zeď přijde o okna v tom podlaží, zákaz dveří okna nechá', () => {
    const w = flat([at(6, 6, 'vesnicka', ['kamen', 'kamen'])]);
    const before = model(w);
    const free = [0, 1, 2, 3].filter((d) => doorsOf(w, [[6, 6]])[0]!.d !== d);
    w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: free[0]!, floor: 1, kind: 'zadne' });
    expect(model(w)).toBe(before);
    w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: free[0]!, floor: 1, kind: 'slepa' });
    const one = model(w);
    expect(one).toBeLessThan(before);
    w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: free[1]!, floor: 0, kind: 'slepa' });
    expect(model(w)).toBeLessThan(one);
    expect(windows(w, 6.5)).toBeGreaterThan(0);
    expect(World.load(w.save(), rules).structureAt(6, 6)!.house!.doors).toEqual(w.structureAt(6, 6)!.house!.doors);
    for (const [side, floor] of [[free[0]!, 1], [free[1]!, 0]] as const) w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side, floor, kind: null });
    expect(model(w)).toBe(before);
  });
  it('na zazděné zdi dveře samy nevzniknou', () => {
    const w = flat([at(6, 6, 'vesnicka', ['kamen'])]);
    const { d } = doorsOf(w, [[6, 6]])[0]!;
    w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: d, floor: 0, kind: 'slepa' });
    expect(doorsOf(w, [[6, 6]])[0]!.d).not.toBe(d);
  });
});
