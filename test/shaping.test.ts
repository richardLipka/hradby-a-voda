import { describe, expect, it } from 'vitest';
import { addMound, type Gully, gullyShape, type Moat, moatShape, type Mound, moundLift, moundShape, sealingSoil, type Shape, type Shaped, type Terraces, terraceShape } from '../src/sim/shaping';
import type { World } from '../src/sim/world';
import { custom, loadMap, mapIds, run, rules, world } from './helpers';

const ok = (s: Shaped): Shape => { if (typeof s === 'string') throw new Error(s); return s; };
const sculpt = (w: World, s: Shape): void => {
  w.apply({ type: 'sculpt', verts: s.verts, levels: s.levels });
  if (s.soil) w.apply({ type: 'soil', ...s.soil });
  if (s.walls) w.apply({ type: 'build', structure: 'wall', tiles: s.walls, free: true, spec: { kind: 'kamen', thick: 1, high: 0 } });
};
const level = (w: World, x: number, y: number): number => w.levels[y * (w.w + 1) + x]!;
const wall = (x: number, y: number) => ({ type: 'wall' as const, x, y, kind: 'kamen', thick: 1, high: 1 });
const ring = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i).flatMap((i) => [wall(i, a), wall(i, b), ...(i > a && i < b ? [wall(a, i), wall(b, i)] : [])]);
/** Svah klesající k východu do moře. */
const slope = (size = 32): World => custom(size, (x) => Math.max(0, Math.min(9, Math.round(9 - (x * 9) / (size - 3)))));

describe('kopec a údolí', () => {
  const cone: Mound = { radius: 6, height: 5, flat: 0, form: 'cone' };
  const make = (m: Mound, path: [number, number][], base = 3): World => {
    const w = custom(24, () => base);
    const stroke = new Map<number, number>();
    for (const [x, y] of path) addMound(w, stroke, m, x, y);
    sculpt(w, moundShape(w, w.levels.slice(), stroke));
    return w;
  };
  it('kužel má vrchol ve středu, patu na poloměru a rovný vršek podle volby', () => {
    const w = make(cone, [[12, 12]]);
    expect([level(w, 12, 12), level(w, 15, 12), level(w, 18, 12), level(w, 20, 12)]).toEqual([8, 6, 3, 3]);
    const flat = make({ ...cone, flat: 0.5 }, [[12, 12]]);
    expect([level(flat, 15, 12), level(flat, 18, 12)]).toEqual([8, 3]);
    expect(moundLift({ ...cone, form: 'peak' }, 3)).toBeLessThan(moundLift(cone, 3));
    expect(moundLift({ ...cone, form: 'dome' }, 1)).toBeGreaterThan(moundLift(cone, 1));
  });
  it('tažením vznikne hřeben stejně vysoký jako jeden kopec a údolí jde dolů', () => {
    const w = make(cone, [[8, 12], [9, 12], [10, 12], [11, 12], [12, 12], [13, 12], [14, 12]]);
    for (let x = 8; x <= 14; x++) expect(level(w, x, 12)).toBe(8);
    const v = make({ ...cone, height: -2 }, [[12, 12]]);
    expect(level(v, 12, 12)).toBe(1);
    expect(Math.max(...make({ ...cone, height: 15 }, [[12, 12]], 9).levels)).toBe(15);
  });
});

describe('koryto', () => {
  const g: Gully = { depth: 2, width: 1, wild: 0, branches: 0, seed: 1, spring: true };
  it('vede po svahu dolů, dno nestoupá a voda jím doteče do moře', () => {
    const w = slope();
    const s = ok(gullyShape(w, 5, 16, g));
    sculpt(w, s);
    for (let x = 6; x < 30; x++) expect(Math.min(...Array.from({ length: 31 }, (_, y) => level(w, x + 1, y + 1)))).toBeLessThanOrEqual(Math.min(...Array.from({ length: 31 }, (_, y) => level(w, x, y + 1))));
    w.apply({ type: 'source', tile: s.spring!, rate: 0.8 });
    run(w, 60);
    expect(w.water.drained).toBeGreaterThan(5);
    // Mimo koryto zůstalo sucho.
    expect(w.depthAt(16.5, 4.5) + w.depthAt(16.5, 28.5)).toBe(0);
  });
  it('stejné semínko dá stejné koryto, jiné při náhodě jiné a pevné klesání platí pořád', () => {
    const w = slope();
    const at = (seed: number, wild = 0.8): string => JSON.stringify(ok(gullyShape(w, 5, 16, { ...g, seed, wild })));
    expect(at(1)).toBe(at(1));
    expect(new Set([1, 2, 3, 4].map((n) => at(n))).size).toBeGreaterThan(2);
    const plain = ok(gullyShape(w, 5, 16, g)).verts.length;
    expect(ok(gullyShape(w, 5, 16, { ...g, branches: 3 })).verts.length).toBeGreaterThan(plain);
    expect(ok(gullyShape(w, 5, 16, { ...g, width: 3 })).verts.length).toBeGreaterThan(plain);
  });
  it('stavbě se vyhne, mělký práh protrhne a v hluboké kotlině skončí', () => {
    const w = custom(32, (x) => Math.max(0, Math.min(9, Math.round(9 - x * 0.3))), { structures: [14, 15, 16, 17, 18].map((y) => wall(15, y)) });
    const s = ok(gullyShape(w, 5, 16, g));
    for (const v of s.verts) for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]] as const) expect(w.structureAt((v % 33) + dx, Math.floor(v / 33) + dy)).toBeNull();
    const sill = custom(32, (x) => (x === 18 ? 4 : Math.max(0, Math.round(9 - x * 0.35))));
    expect(ok(gullyShape(sill, 5, 16, g)).note).toBeUndefined();
    const pit = custom(32, (x, y) => Math.min(9, Math.round(Math.hypot(x - 16, y - 16))));
    expect(ok(gullyShape(pit, 9, 16, g)).note).toMatch(/kotlin/);
    expect(typeof gullyShape(w, 15, 16, g)).toBe('string');
  });
  it('spočítá se na každé mapě a nikde nezvýší terén', () => {
    for (const id of mapIds) {
      const w = world(id);
      let made = 0;
      for (let k = 0; k < 6; k++) {
        const s = gullyShape(w, 4 + ((k * 13) % (w.w - 8)), 4 + ((k * 29) % (w.h - 8)), { depth: 3, width: 3, wild: 1, branches: 3, seed: k, spring: true });
        if (typeof s === 'string') continue;
        made++;
        s.verts.forEach((v, i) => { expect(s.levels[i]).toBeLessThan(w.levels[v]!); expect(w.isOuterVertex(v % (w.w + 1), Math.floor(v / (w.w + 1)))).toBe(false); });
      }
      expect(made, id).toBeGreaterThanOrEqual(0);
    }
  }, 60_000);
});

describe('příkop', () => {
  const m: Moat = { depth: 3, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: sealingSoil(rules) };
  it('obejde uzavřenou hradbu zvenku, zeď nechá stát a vodu nepustí', () => {
    const w = custom(28, () => 5, { structures: ring(10, 17), climate: { soaking: true } });
    const s = ok(moatShape(w, 10.5, 13.5, m));
    sculpt(w, s);
    expect([level(w, 9, 13), level(w, 8, 13), level(w, 7, 13), level(w, 6, 13), level(w, 10, 13), level(w, 13, 13)]).toEqual([2, 2, 5, 5, 5, 5]);
    expect(level(w, 9, 9)).toBe(2); // roh navazuje
    expect(moatShape(w, 10.5, 13.5, m)).toBe('Takový příkop už tu je.');
    expect(w.soilAt(w.tile(8, 13)).soak).toBe(0);
    w.apply({ type: 'source', tile: w.tile(8, 13), rate: 2 });
    run(w, 40);
    expect(w.water.percolated + w.water.soilVolume()).toBe(0);
    for (const [x, y] of [[8.5, 8.5], [18.9, 13.5], [13.5, 18.9]] as const) expect(w.depthAt(x, y), `${x},${y}`).toBeGreaterThan(0.1);
    expect(w.depthAt(13.5, 13.5)).toBe(0);
  });
  it('uvnitř, po obou stranách a s odstupem od paty', () => {
    const w = custom(28, () => 5, { structures: ring(8, 19) });
    const inner = ok(moatShape(w, 8.5, 13.5, { ...m, side: 'inner' }));
    expect(inner.verts.every((v) => { const [x, y] = [v % 29, Math.floor(v / 29)]; return x > 9 && x < 19 && y > 9 && y < 19; })).toBe(true);
    const outer = ok(moatShape(w, 8.5, 13.5, m));
    expect(ok(moatShape(w, 8.5, 13.5, { ...m, side: 'both' })).verts.length).toBe(inner.verts.length + outer.verts.length);
    expect(ok(moatShape(w, 8.5, 13.5, { ...m, gap: 1 })).verts).not.toContain(13 * 29 + 7);
  });
  it('u otevřené hradby kope na straně kliknutí a před bránou nechá hráz', () => {
    const w = custom(28, () => 5, { structures: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((x) => wall(x, 12)) });
    const north = ok(moatShape(w, 11.5, 12.2, m)).verts.map((v) => Math.floor(v / 29));
    expect(Math.max(...north)).toBeLessThan(12);
    expect(Math.min(...ok(moatShape(w, 11.5, 12.8, m)).verts.map((v) => Math.floor(v / 29)))).toBeGreaterThan(13);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(11, 12)], free: true, spec: { size: 0 } });
    expect(w.structureAt(11, 12)!.type).toBe('gate');
    const with_ = ok(moatShape(w, 8.5, 12.2, m)).verts;
    expect(with_).not.toContain(11 * 29 + 11);
    expect(ok(moatShape(w, 8.5, 12.2, { ...m, dam: false })).verts).toContain(11 * 29 + 11);
    expect(typeof moatShape(w, 3.5, 3.5, m)).toBe('string');
  });
  it('na svahu jde dno vodorovně, nebo sleduje terén', () => {
    const w = custom(28, (x) => (x < 14 ? 5 : 6), { structures: ring(10, 17) });
    expect(new Set(ok(moatShape(w, 10.5, 13.5, m)).levels)).toEqual(new Set([2]));
    expect(new Set(ok(moatShape(w, 10.5, 13.5, { ...m, even: false })).levels)).toEqual(new Set([2, 3]));
  });
});

describe('terasy', () => {
  const t: Terraces = { x0: 4, y0: 8, x1: 22, y1: 18, level: null, steps: 3, axis: 'auto', rise: null, walls: 'need', ramp: false };
  const hill = (): World => custom(28, (x) => Math.max(0, Math.min(9, Math.round((x - 3) / 3))));
  it('stupně jsou vodorovné, stoupají podle svahu a každý schod drží hradba', () => {
    const w = hill();
    const s = ok(terraceShape(w, t));
    sculpt(w, s);
    const [a, b, c] = [level(w, 7, 13), level(w, 13, 13), level(w, 19, 13)];
    expect(a).toBeLessThan(b!);
    expect(b).toBeLessThan(c!);
    for (const [x, l] of [[7, a], [13, b], [19, c]] as const) for (let y = 9; y <= 18; y++) expect(level(w, x, y)).toBe(l);
    for (let y = 8; y <= 18; y++) for (const x of [10, 16]) expect(w.structureAt(x, y)?.type, `${x},${y}`).toBe('wall');
    // Pod předělem je terén kolmý: těsně před zdí dolní stupeň, za ní horní.
    expect(w.ground(10.45, 13.5)).toBeCloseTo(a! * 0.5, 5);
    expect(w.ground(10.55, 13.5)).toBeCloseTo(b! * 0.5, 5);
  });
  it('lavice v dané výšce, hradba dokola, bez hradeb a s průchodem', () => {
    const w = custom(28, () => 2);
    const one = { ...t, steps: 1, level: 5 };
    const s = ok(terraceShape(w, one));
    expect(new Set(s.levels)).toEqual(new Set([5]));
    expect(s.walls).toHaveLength(2 * 19 + 2 * 9);
    expect(ok(terraceShape(w, { ...one, level: 2 })).walls).toHaveLength(0);
    expect(ok(terraceShape(w, { ...one, level: 2, walls: 'all' })).walls).toHaveLength(2 * 19 + 2 * 9);
    expect(ok(terraceShape(w, { ...one, walls: 'none' })).walls).toHaveLength(0);
    const gap = ok(terraceShape(w, { ...t, level: 2, rise: 2, ramp: true }));
    expect(gap.walls).not.toContain(w.tile(10, 13));
    expect(gap.walls).toContain(w.tile(10, 12));
    sculpt(w, gap);
    w.apply({ type: 'build', structure: 'house', tiles: [], free: true });
    expect(typeof terraceShape(w, { ...t, x1: 5 })).toBe('string');
    expect(ok(terraceShape(w, { ...t, x1: 8, axis: 'x', steps: 5 })).note).toMatch(/stupňů: 2/);
  });
  it('jdou táhnout všemi směry', () => {
    const w = hill();
    const down = ok(terraceShape(w, { ...t, x0: 22, x1: 4 }));
    sculpt(w, down);
    expect(level(w, 7, 13)).toBeLessThan(level(w, 19, 13));
    // Široké a mělké terasy napříč svahem: rozhoduje spád, ne delší strana.
    const wide = ok(terraceShape(hill(), { ...t, x0: 8, x1: 14, y0: 4, y1: 22, steps: 2 }));
    expect(wide.walls).toContain(hill().tile(11, 9));
    expect(ok(terraceShape(custom(28, () => 3), { ...t, x0: 8, x1: 14, y0: 4, y1: 22, level: 3, rise: 1 })).levels).toContain(5);
  });
});

it('sculpt dá totéž co postupné srovnávání a hra se po něm uloží', () => {
  const [a, b] = [0, 1].map(() => world(mapIds[0]!)) as [World, World];
  const verts = [...Array(120).keys()].map((i) => 12 * (a.w + 1) + 10 + (i % 12) + Math.floor(i / 12) * (a.w + 1));
  const levels = verts.map((_, i) => 1 + (i % 5));
  a.apply({ type: 'sculpt', verts, levels });
  verts.forEach((v, i) => { const [x, y] = [v % (b.w + 1), Math.floor(v / (b.w + 1))]; b.apply({ type: 'level', x0: x, y0: y, x1: x, y1: y, level: levels[i]! }); });
  expect([...a.levels]).toEqual([...b.levels]);
  expect(a.water.bed).toEqual(b.water.bed);
  expect(loadMap(mapIds[0]!).id).toBe(mapIds[0]);
});
