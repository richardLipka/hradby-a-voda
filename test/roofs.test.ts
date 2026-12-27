import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { allPiers, clearBelow, pierHalf, towerRoof } from '../src/sim/viaducts';
import { type MapFile, World } from '../src/sim/world';
import { custom, rules, run } from './helpers';

const look = (w: World): number[] => { const p = [...structuresGeometry(w).getAttribute('position').array]; expect(p.length).toBeGreaterThan(0); expect(p.every(Number.isFinite)).toBe(true); return p; };
const peak = (p: number[]): number => p.reduce((h, v, i) => (i % 3 === 1 ? Math.max(h, v) : h), -Infinity);
const reload = (w: World): World[] => [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)];

describe('střecha věží a bran', () => {
  it.each(['drevo', 'kamen', 'cihla'])('%s: jde zvolit při stavbě i později a přežije uložení', (kind) => {
    for (const [structure, size] of [['tower', 0], ['tower', 1], ['tower', 2], ['gate', 1], ['gate', 2]] as const) for (const round of [true, false]) {
      const make = (roof?: boolean): World => {
        const w = custom(14, () => 2);
        w.apply({ type: 'build', structure, tiles: [w.tile(6, 6)], free: true, spec: { kind, size, round, auto: false, ...(roof === undefined ? {} : { roof }) } });
        return w;
      };
      const [on, off] = [make(true), make(false)];
      expect(peak(look(on))).toBeGreaterThan(peak(look(off)) + 0.2);
      expect(look(make())).toEqual(look(rules.walls[kind]!.top === 'roof' ? on : off));
      for (const o of reload(off)) expect(look(o)).toEqual(look(off));
      const before = look(on);
      const [bed, stock] = [[...on.water.bed], { ...on.stock }];
      on.apply({ type: 'roof', tile: on.tile(6, 6), on: false });
      expect(look(on)).toEqual(look(off));
      expect(on.structures.filter(Boolean).every((s) => s!.roof === false)).toBe(true);
      on.apply({ type: 'roof', tile: on.tile(6, 6), on: true });
      expect(look(on)).toEqual(before);
      expect([...on.water.bed]).toEqual(bed);
      expect(on.stock).toEqual(stock);
    }
  });
  it('zdi, vrátek ani vodní brány se netýká a změna materiálu volbu nechá', () => {
    const w = custom(14, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: [2, 3, 4, 5, 6, 7, 8, 9, 10].map((x) => w.tile(x, 6)), free: true });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(4, 6)], free: true, spec: { size: 0, roof: true } });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(6, 6)], free: true, spec: { size: 3, roof: true } });
    for (const x of [2, 4, 6]) { w.apply({ type: 'roof', tile: w.tile(x, 6), on: true }); expect(w.structureAt(x, 6)!.roof).toBeUndefined(); }
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(9, 6)], free: true, spec: { roof: false } });
    w.apply({ type: 'material', tile: w.tile(9, 6), auto: false, kind: 'drevo', free: true });
    expect(w.structureAt(9, 6)).toMatchObject({ kind: 'drevo', roof: false });
  });
});

/** Údolí ve směru sever–jih, dno x = 5 až 13. */
const valley = (depth: number, extra: Partial<MapFile> = {}): World => custom(18, (x) => (x < 5 || x > 13 ? 9 : 9 - depth), { units: [{ kind: 'worker', x: 2, y: 8 }], ...extra });
const span = (w: World, kind: string): void => { w.apply({ type: 'span', kind, x0: 2, y0: 8, x1: 16, y1: 8, free: true }); expect(w.viaducts.length).toBe(1); };
const tower = (w: World, x: number, high = 0, roof?: boolean): void => w.apply({ type: 'bridgeTower', tile: w.tile(x, 8), on: true, high, free: true, ...(roof === undefined ? {} : { roof }) });

describe('mostní věže', () => {
  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: střecha se dá přidat i sundat', (kind) => {
    for (const high of [0, 1]) {
      const w = valley(3);
      span(w, kind);
      tower(w, 8, high, true);
      const v = w.viaducts[0]!;
      const roofed = peak(look(w));
      w.apply({ type: 'roof', tile: w.tile(8, 8), on: false });
      expect(peak(look(w))).toBeLessThan(roofed - 0.05);
      for (const o of reload(w)) { expect(o.viaducts).toEqual(w.viaducts); expect(look(o)).toEqual(look(w)); }
      tower(w, 8, 1 - high);
      expect(v.towers[0]).toMatchObject({ high: 1 - high, roof: false });
      expect(towerRoof(rules.spans[kind]!, { i: 0, high, open: true })).toBe(kind !== 'kamenny' || high === 1);
    }
  });

  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: vrata zavírají oba konce stejně', (kind) => {
    const w = valley(3);
    span(w, kind);
    tower(w, 8);
    const at = (): Set<string> => { const p = look(w); return new Set(Array.from({ length: p.length / 3 }, (_, i) => p.slice(i * 3, i * 3 + 3).map((n) => n.toFixed(3)).join())); };
    const open = at();
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
    const leaves = [...at()].filter((q) => !open.has(q)).map((q) => Number(q.split(',')[0]));
    expect(leaves.filter((x) => Math.abs(x - 8.1) < 0.06).length).toBeGreaterThan(20);
    expect(leaves.filter((x) => Math.abs(x - 8.9) < 0.06).length).toBe(leaves.filter((x) => Math.abs(x - 8.1) < 0.06).length);
  });

  it('kamenná věž má pod sebou vždy pilíř široký jako ona, bez věže se vrátí původní', () => {
    for (const kind of ['kamenny', 'velky']) for (const depth of [3, 6, 9]) for (let x = 4; x <= 13; x++) {
      const w = valley(depth);
      span(w, kind);
      const v = w.viaducts[0]!;
      const rule = rules.spans[kind]!;
      const bed = [...w.water.bed];
      const before = allPiers(rule, v);
      tower(w, x);
      const p = allPiers(rule, v).find((q) => q.tower)!;
      const c = x - v.x + 0.5;
      expect(p.c - p.half).toBeLessThanOrEqual(c - 0.35);
      expect(p.c + p.half).toBeGreaterThanOrEqual(c + 0.35);
      expect(pierHalf(rule, v, p, 0)).toBeGreaterThanOrEqual(kind === 'velky' && depth === 3 ? 0.98 : depth === 9 ? 0.33 : 0.49);
      expect(clearBelow(w, rule, v, x, 8)).toBe(false);
      look(w);
      w.apply({ type: 'erase', tiles: [w.tile(x, 8)] });
      expect(allPiers(rule, v)).toEqual(before);
      expect([...w.water.bed]).toEqual(bed);
    }
  });

  it('ani věže na všech dílcích vodu nezastaví a bilance sedí', () => {
    for (const kind of ['kamenny', 'velky']) {
      const w = valley(3, { sources: [{ x: 9, y: 3, rate: 2 }] });
      span(w, kind);
      run(w, 15);
      for (let x = 4; x <= 13; x++) tower(w, x);
      expect(w.viaducts[0]!.towers.length).toBe(10);
      const drained = w.water.drained;
      run(w, 30);
      expect(w.water.drained - drained).toBeGreaterThan(20);
      expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
      look(w);
    }
  });

  it('nezazdí jednotku pod mostem a vedle pilíře se dá projít', () => {
    const w = valley(6, { units: [{ kind: 'worker', x: 8, y: 8 }] });
    span(w, 'kamenny');
    const u = w.units[0]!;
    if (!clearBelow(w, rules.spans.kamenny!, w.viaducts[0]!, 8, 8)) throw new Error('pilíř');
    tower(w, 8);
    expect(w.viaducts[0]!.towers).toEqual([]);
    expect(w.events.at(-1)!.text).toMatch(/zazdil/);
    w.apply({ type: 'move', unit: u.id, x: 8, y: 11, up: false });
    run(w, 10);
    tower(w, 8);
    expect(w.viaducts[0]!.towers.length).toBe(1);
    w.apply({ type: 'move', unit: u.id, x: 8, y: 5, up: false });
    run(w, 25);
    expect([Math.floor(u.x), Math.floor(u.y), u.up ?? false]).toEqual([8, 5, false]);
  });

  it('krátký úsek vedle padacího dílu zůstane průtočný', () => {
    const w = valley(3);
    span(w, 'kamenny');
    w.apply({ type: 'draw', tile: w.tile(5, 8), on: true, free: true });
    const before = [...w.water.bed];
    tower(w, 4);
    expect(w.viaducts[0]!.towers.length).toBe(1);
    expect([...w.water.bed]).toEqual(before);
    look(w);
  });
});
