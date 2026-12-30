import { describe, expect, it } from 'vitest';
import { ghostGeometry } from '../src/render/clutterView';
import { type Wish, Walker } from '../src/render/walker';
import { structuresGeometry } from '../src/render/structureModels';
import { survey } from '../src/render/survey';
import { CLIMB_WIDE, climbOf, climbProblem, climbSpot } from '../src/sim/climbs';
import { slotKey } from '../src/sim/clutter';
import { costOf, hasWalk } from '../src/sim/walls';
import { wallOnSpan } from '../src/sim/viaducts';
import { type MapFile, World } from '../src/sim/world';
import { custom, rules, run } from './helpers';
import { tops } from './houseHelpers';

type S = NonNullable<MapFile['structures']>[number];
const row = (o: Partial<S> = {}): S[] => [4, 5, 6, 7, 8, 9, 10].map((x) => ({ type: 'wall' as const, x, y: 8, kind: 'kamen', thick: 0, high: 1, ...o }));
const make = (o: Partial<S> = {}, extra: Partial<MapFile> = {}): World => custom(16, () => 1, { structures: row(o), units: [{ kind: 'worker', x: 7, y: 5 }], ...extra });
const stairs = (w: World, x: number, y: number, slot: number, kind = 'schody_hradba_drevo'): boolean => { w.apply({ type: 'clutter', tile: w.tile(x, y), slot, kind }); return w.clutter.get(slotKey(w, x, y, slot)) === kind; };
const go = (w: World, x: number, y: number, up: boolean, seconds = 40): boolean => {
  w.apply({ type: 'move', unit: w.units[0]!.id, x, y, up });
  run(w, seconds);
  const u = w.units[0]!;
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};
const extras = (w: World, o: { gallery?: boolean; loops?: boolean }, x = 7, free = true): void => w.apply({ type: 'wallExtras', tiles: [w.tile(x, 8)], free, ...o });

describe('dřevěný ochoz a střílny', () => {
  it('ochoz patří jen na tenkou zděnou hradbu a dá se po něm chodit', () => {
    expect(hasWalk(make().structureAt(7, 8))).toBe(false);
    expect(hasWalk(make({ gallery: true }).structureAt(7, 8))).toBe(true);
    for (const o of [{ thick: 1 }, { high: 2 }]) expect(make({ ...o, gallery: true }).structureAt(7, 8)!.gallery).toBeUndefined();
    expect(make({ kind: 'drevo', loops: true }).structureAt(7, 8)!.loops).toBeUndefined();
    expect(make({ thick: 2, loops: true }).structureAt(7, 8)!.loops).toBe(true);
  });
  it('jde přidat i sundat později, platí se dřevem a se změnou tvaru zmizí', () => {
    const w = make();
    const before = w.stock.wood!;
    extras(w, { gallery: true, loops: true }, 7, false);
    expect(w.structureAt(7, 8)).toMatchObject({ gallery: true, loops: true });
    expect(before - w.stock.wood!).toBe(rules.buildings.gallery.cost.wood);
    extras(w, { gallery: false });
    expect(w.structureAt(7, 8)!.gallery).toBeUndefined();
    expect(w.structureAt(7, 8)!.loops).toBe(true);
    extras(w, { gallery: true });
    w.apply({ type: 'wallHigh', tiles: [w.tile(7, 8)], high: 2 });
    expect(w.structureAt(7, 8)!.gallery ?? w.structureAt(7, 8)!.loops).toBeUndefined();
    const spec = { kind: 'cihla', thick: 0, high: 1, size: 0, dir: 0 };
    expect(Object.fromEntries(costOf(rules, 'wall', { ...spec, gallery: true })).wood).toBe(Object.fromEntries(costOf(rules, 'wall', spec)).wood! + rules.buildings.gallery.cost.wood!);
  });
  it('přestaví se tažením hradby přes starou a vodu drží dál', () => {
    const w = make();
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(7, 8)], free: true, spec: { kind: 'kamen', thick: 0, high: 1, gallery: true, loops: true } });
    expect(w.structureAt(7, 8)).toMatchObject({ gallery: true, loops: true });
    expect([...w.water.bed]).toEqual([...make().water.bed]);
  });
  it('v modelu je podlaha po obou stranách zdi, i v rohu a na šikmé hradbě', () => {
    const plain = make();
    const w = make({ gallery: true, loops: true });
    expect(tops(plain, 7.5, 8.7)).toEqual([]);
    for (const z of [8.3, 8.7]) expect(tops(w, 7.52, z)[0]).toBeCloseTo(0.5 + 1 + 0.014, 3);
    const corner = custom(16, () => 1, { structures: [...row({ gallery: true, loops: true }), { type: 'wall', x: 10, y: 9, kind: 'kamen', thick: 0, high: 1, gallery: true }, { type: 'wall', x: 11, y: 10, kind: 'kamen', thick: 0, high: 1, gallery: true, loops: true }] });
    expect([...structuresGeometry(corner).getAttribute('position').array].every(Number.isFinite)).toBe(true);
  });
});

describe('schodiště na hradbu', () => {
  it.each([[{ gallery: true }], [{ thick: 1 }], [{ thick: 2, high: 0 }], [{ kind: 'drevo', thick: 1 }]] as Partial<S>[][])('po schodišti se vyjde nahoru a zase dolů: %o', (o) => {
    const w = make(o);
    expect(go(w, 5, 8, true)).toBe(false);
    expect(stairs(w, 7, 8, 3)).toBe(true);
    let jump = 0;
    let last = w.unitHeight(w.units[0]!);
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 5, y: 8, up: true });
    run(w, 40, () => { const h = w.unitHeight(w.units[0]!); jump = Math.max(jump, Math.abs(h - last)); last = h; });
    expect(w.units[0]!.up).toBe(true);
    expect(Math.floor(w.units[0]!.x)).toBe(5);
    expect(jump).toBeLessThan(0.15);
    expect(go(w, 7, 4, false)).toBe(true);
  });
  it('odmítne tenkou zeď, směr hradby, zastavěné místo i šikmou hradbu', () => {
    expect(climbProblem(make(), 7, 8, 3)).toMatch(/nemá ochoz/);
    const w = make({ gallery: true });
    expect(climbProblem(w, 7, 8, 0)).toMatch(/pokračuje/);
    expect(climbProblem(w, 7, 8, 3)).toBeNull();
    expect(climbProblem(w, 7, 4, 3)).toMatch(/hradbě/);
    const near = custom(16, () => 1, { structures: [...row({ gallery: true }), { type: 'tower', x: 7, y: 7, size: 0 }] });
    expect(climbProblem(near, 7, 8, 3)).not.toBeNull();
    const slant = custom(16, () => 1, { structures: [4, 5, 6].map((k) => ({ type: 'wall' as const, x: k, y: k, kind: 'kamen', thick: 1, high: 1 })) });
    expect([0, 1, 2, 3].every((d) => climbProblem(slant, 5, 5, d) !== null)).toBe(true);
  });
  it('podesta míří tam, kde ochoz pokračuje, a v zábradlí je u ní mezera', () => {
    const w = make({ thick: 1 });
    expect([climbOf(w, 4, 8, 3).along[0] * climbOf(w, 4, 8, 3).up, climbOf(w, 10, 8, 3).along[0] * climbOf(w, 10, 8, 3).up]).toEqual([1, -1]);
    const count = (): number => structuresGeometry(w).getAttribute('position').count;
    const before = count();
    stairs(w, 7, 8, 1);
    expect(count()).toBeLessThan(before);
    w.apply({ type: 'clutter', tile: w.tile(7, 8), slot: 1, kind: null });
    expect(count()).toBe(before);
  });
  it('zmizí s ochozem a uložení zachová ochoz, střílny i schody', () => {
    const w = make({ gallery: true, loops: true });
    stairs(w, 7, 8, 3, 'schody_hradba_kamen');
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(back.structureAt(7, 8)).toEqual(w.structureAt(7, 8));
    expect([...back.clutter]).toEqual([...w.clutter]);
    const map = new World(JSON.parse(JSON.stringify(w.toMap('a', 'a', ''))) as MapFile, rules);
    expect(map.structureAt(7, 8)).toEqual(w.structureAt(7, 8));
    expect([...map.clutter]).toEqual([...w.clutter]);
    expect(survey(w, 7, 8)!.features).toEqual(expect.arrayContaining(['Dřevěný ochoz na konzolách', 'Střílny', 'Schodiště na ochoz: 1']));
    extras(w, { gallery: false });
    expect(w.clutter.size).toBe(0);
  });
  it('mimo schodiště se nikdo za přechod nepovažuje', () => {
    const w = make({ gallery: true });
    stairs(w, 7, 8, 3);
    expect(climbSpot(w, 7.5, 8.5)).toBeNull();
    expect(climbSpot(w, 7.8, 8.5)).toBeNull();
    expect(climbSpot(w, 7.5, 8.2)).not.toBeNull();
  });
});

describe('krytý most', () => {
  const valley = (kind: string): World => { const w = custom(16, (x) => (x > 5 && x < 11 ? 0 : 3), { units: [{ kind: 'worker', x: 2, y: 7 }] }); w.apply({ type: 'span', kind, x0: 4, y0: 7, x1: 12, y1: 7, free: true }); return w; };
  it.each(['kryta_lavka', 'kryty'])('%s má střechu nad cestou, projde se a hradbu neunese', (kind) => {
    const w = valley(kind);
    const v = w.viaducts[0]!;
    const rule = rules.spans[kind]!;
    expect(v.kind).toBe(kind);
    const [x, z] = [v.x + v.len / 2, 7.52];
    const roof = tops(w, x, z)[0]!;
    expect(roof - v.ha).toBeGreaterThan(0.8);
    expect(roof - v.ha).toBeLessThan(1.3);
    // Mezi mostovkou a vazným trámem se projde i hráč.
    expect(tops(w, x + 0.2, z).filter((h) => h > v.ha + 0.02 && h < v.ha + 0.6)).toEqual([]);
    expect(wallOnSpan(rule, v, v.x + 1, 7, rules.walls.drevo!, 0)).toMatch(/střechu/);
    expect(go(w, 13, 7, false)).toBe(true);
    expect(survey(w, v.x + 1, 7)!.features).toContain('Krytý šindelovou střechou');
  });
  it('na dílku s věží a padacím dílem je střecha přerušená', () => {
    const w = valley('kryty');
    const v = w.viaducts[0]!;
    const count = structuresGeometry(w).getAttribute('position').count;
    w.apply({ type: 'draw', tile: w.tile(v.x + 2, 7), on: true, free: true });
    expect(v.draw).toBe(2);
    expect(structuresGeometry(w).getAttribute('position').count).toBeLessThan(count);
    expect(tops(w, v.x + 2.5, 7.52).every((h) => h < v.ha + 0.5)).toBe(true);
  });
});

describe('procházka v první osobě', () => {
  const STILL: Wish = { ahead: 0, aside: 0, rise: 0, jump: false, fast: false };
  const solid = (w: World): (() => Float32Array) => {
    const parts = [structuresGeometry(w), ghostGeometry(w, [...w.clutter], [])].map((g) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array as Float32Array);
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((n, p) => { all.set(p, n); return n + p.length; }, 0);
    return () => all;
  };
  it.each(['schody_hradba_drevo', 'schody_hradba_kamen'])('%s vyjde i hráč a z podesty vstoupí na ochoz', (kind) => {
    const w = make({ gallery: true });
    expect(stairs(w, 7, 8, 1, kind)).toBe(true);
    const c = climbOf(w, 7, 8, 1);
    const [ax] = [c.along[0] * c.up];
    const o = 8.5 + c.face + CLIMB_WIDE / 2;
    const p = new Walker(w, solid(w));
    p.place(7.5 - ax * 0.8, o, -Math.PI / 2 * ax);
    for (let i = 0; i < 60 * 3 && (p.pos.x - 7.5) * ax < 0.32; i++) p.update(1 / 60, { ...STILL, ahead: 1 });
    expect(p.pos.y).toBeCloseTo(c.top, 1);
    p.yaw = 0; // na sever, k ose hradby
    for (let i = 0; i < 40 && p.pos.z > 8.5; i++) p.update(1 / 60, { ...STILL, ahead: 1 });
    expect(p.pos.z).toBeLessThan(8.6);
    expect(p.pos.y).toBeCloseTo(c.top, 1);
  });
});

describe('tenká zeď a střílny u paty', () => {
  it('kamenná a cihlová tenká zeď je výrazně užší než ochoz pro pěší, i šikmo', () => {
    for (const id of ['kamen', 'cihla']) for (const diagonal of [false, true]) {
      const wide = (thick: number): number => {
        const w = custom(16, () => 1, { structures: Array.from({ length: 6 }, (_, i) => ({ type: 'wall' as const, x: 4 + i, y: diagonal ? 4 + i : 8, kind: id, thick, high: 1 })) });
        const p = structuresGeometry(w).getAttribute('position').array;
        // Šířka líce v půli výšky, mimo krycí desku a cimbuří.
        let far = 0;
        for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!]; if (x > 5.6 && x < 7.4 && y > 0.6 && y < 1.3) far = Math.max(far, diagonal ? Math.abs(x - z) / Math.SQRT2 : Math.abs(z - 8.5)); }
        return far * 2;
      };
      expect(wide(0)).toBeCloseTo(0.16, 3);
      expect(wide(1)).toBeCloseTo(0.36, 3);
    }
  });
  it('s dřevěným ochozem jsou střílny jen nad jeho podlahou, bez něj zůstanou u paty', () => {
    const low = (o: object): number => {
      const at = (loops: boolean): number => {
        const w = custom(16, () => 1, { structures: Array.from({ length: 6 }, (_, i) => ({ type: 'wall' as const, x: 4 + i, y: 8, kind: 'kamen', thick: 0, high: 1, ...o, ...(loops ? { loops: true } : {}) })) });
        const p = structuresGeometry(w).getAttribute('position').array;
        let n = 0;
        for (let i = 1; i < p.length; i += 3) if (p[i]! > 0.55 && p[i]! < 1.4) n++;
        return n;
      };
      return at(true) - at(false);
    };
    expect(low({})).toBeGreaterThan(0);
    expect(low({ gallery: true })).toBe(0);
    expect(low({ gallery: true, inner: 2 })).toBe(0);
    expect(low({ thick: 1 })).toBeGreaterThan(0);
  });
});
