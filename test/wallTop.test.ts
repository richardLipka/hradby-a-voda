import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { innerShift, laneSide } from '../src/sim/innerWalk';
import { costOf, crestMiddle, footMiddle, hasWalk, riseOf, structure, towerTop, walkHeight } from '../src/sim/walls';
import { type BuildSpec, type MapFile, World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { nactiHradby, postavHradbu, vrsekOd, zapisHradeb } from '../src/sit/hradby';
import { Osada, prazdna } from '../src/sit/osada';
import { custom, rules, run } from './helpers';
import { tops } from './houseHelpers';

const thin: BuildSpec = { kind: 'kamen', thick: 0, high: 1 };
const row = (w: World, a: number, b: number, y = 8): number[] => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => w.tile(a + Math.sign(b - a) * i, y));
const wall = (w: World, tiles: number[], spec: BuildSpec): void => w.apply({ type: 'build', structure: 'wall', tiles, free: true, spec });
const put = (w: World, type: 'tower' | 'gate', x: number, y: number, spec: BuildSpec): void => w.apply({ type: 'build', structure: type, tiles: [w.tile(x, y)], free: true, spec });
const flat = (units: MapFile['units'] = []): World => custom(20, () => 1, { units: units! });

const WALKS = { 'na zdi': { ...thin, gallery: true }, 'za zdí': { ...thin, gallery: true, inner: -1 }, 'palisáda': { ...thin, kind: 'drevo', gallery: true, inner: -1 } } satisfies Record<string, BuildSpec>;
const MIDDLES: [string, 'tower' | 'gate', BuildSpec][] = [
  ['malá kulatá věž', 'tower', { size: 0, round: true }], ['malá hranatá věž', 'tower', { size: 0, round: false }], ['vysoká věž', 'tower', { size: 1 }], ['velká věž', 'tower', { size: 2 }],
  ['vrátka', 'gate', { size: 0 }], ['střední brána', 'gate', { size: 1 }], ['velká brána s věžemi', 'gate', { size: 2 }],
  ['vodní brána 1', 'gate', { size: 3, walkway: true }], ['vodní brána 2', 'gate', { size: 4, walkway: true }], ['vodní brána 3', 'gate', { size: 5, walkway: true }],
];

describe.each(Object.entries(WALKS))('dřevěný ochoz %s', (_, spec) => {
  it.each(MIDDLES)('pokračuje přes %s', (_, type, size) => {
    const w = flat([{ kind: 'worker', x: 4, y: 10 }]);
    wall(w, row(w, 3, 16), spec);
    put(w, type, 9, 8, size);
    const u = w.units[0]!;
    // Začne nahoře na levém konci a dojde na pravý, aniž by slezl nebo poskočil.
    Object.assign(u, { x: 3.5, y: 8.5, up: true });
    w.apply({ type: 'move', unit: u.id, x: 16, y: 8, up: true });
    let last = w.unitHeight(u);
    let jump = 0;
    run(w, 40, () => { if (!u.up) throw new Error('slezl'); const h = w.unitHeight(u); const s = w.structureAt(Math.floor(u.x), Math.floor(u.y)); if (s?.type !== 'tower' && u.path.length > 0) jump = Math.max(jump, Math.abs(h - last)); last = h; });
    expect([Math.floor(u.x), u.up]).toEqual([16, true]);
    if (type === 'gate' && size.size !== 2) expect(jump).toBeLessThan(0.12);
    expect([...structuresGeometry(w).getAttribute('position').array].every(Number.isFinite)).toBe(true);
  });
});

describe('návaznost ochozu za zdí', () => {
  const inner = WALKS['za zdí'];
  it.each([0, 3, 4, 5])('přes bránu velikosti %i drží stejnou stranu i podlahu', (size) => {
    const w = flat();
    wall(w, row(w, 3, 16), inner);
    put(w, 'gate', 9, 8, { size, walkway: true });
    const [ax, ay] = innerShift(w, 5, 8);
    expect(innerShift(w, 9, 8)).toEqual([ax, ay]);
    expect(laneSide(w, 9, 8, 0)).toBe(-laneSide(w, 9, 8, 4));
    const h = walkHeight(w, 9, 8);
    // Podlaha vede bez mezery po celé délce.
    for (let x = 6.03; x < 14; x += 0.07) { const t = [0, 0.02].flatMap((e) => tops(w, x + e, 8.5 + ay * 0.9)); // mezi prkny lávky jsou spáry
      expect(t.some((v) => Math.abs(v - h) < 0.06), `x ${x.toFixed(2)}: ${t.join(' ')}`).toBe(true); }
  });
  it('nízká vrátka ochoz nepřenesou, po jeho odebrání zmizí i z vrátek', () => {
    const w = flat();
    wall(w, row(w, 3, 16), inner);
    put(w, 'gate', 9, 8, { size: 0 });
    expect(hasWalk(w.structureAt(9, 8))).toBe(true);
    w.apply({ type: 'wallExtras', tiles: row(w, 3, 16), gallery: false, free: true });
    expect(hasWalk(w.structureAt(9, 8))).toBe(false);
    expect(structure({ type: 'gate', thick: 0, high: 0, size: 0, gallery: true }, rules).gallery).toBeUndefined();
  });
});

/** Údolí mezi x = 6 a 13, hluboké tři úrovně; vpravo je plošina o úroveň výš. */
const valley = (): World => custom(20, (x) => (x <= 5 || x === 14 ? 5 : x >= 15 ? 6 : x === 6 || x === 13 ? 4 : x === 7 || x === 12 ? 3 : 2));

describe('hradba se zarovnaným vrškem', () => {
  const kinds: BuildSpec[] = [{ kind: 'kamen', thick: 1, high: 1 }, { ...thin, gallery: true, inner: -1 }, { kind: 'drevo', thick: 0, high: 1 }];
  it.each(kinds)('přes údolí doroste, na kopci sleduje terén: %o', (spec) => {
    const w = valley();
    wall(w, row(w, 3, 17), { ...spec, align: true });
    const rise = riseOf(rules.walls[spec.kind!]!, 1);
    const top = (x: number): number => crestMiddle(w, x, 8) + rise;
    for (let x = 3; x <= 13; x++) expect(top(x)).toBeCloseTo(2.5 + rise, 5);
    expect(footMiddle(w, 9, 8)).toBe(1);
    expect(top(16)).toBeCloseTo(3 + rise, 5);
    // Vidět je totéž: koruna v údolí je stejně vysoko jako na kraji.
    expect(tops(w, 9.5, 8.5)[0]).toBeCloseTo(tops(w, 4.5, 8.5)[0]!, 1);
  });
  it('drží výšku prvního dílku, ať se táhne odkudkoliv, a další kus na ni naváže', () => {
    const w = valley();
    wall(w, row(w, 16, 9), { ...thin, align: true });
    expect(w.structureAt(9, 8)!.level).toBe(3);
    wall(w, row(w, 8, 4), { ...thin, align: true });
    expect(w.structureAt(4, 8)!.level).toBe(3);
  });
  it('když začne na svahu, drží se jeho horní hrany', () => {
    const w = valley();
    wall(w, row(w, 5, 14), { ...thin, align: true });
    expect(footMiddle(w, 5, 8)).toBe(2.25);
    expect(w.structureAt(9, 8)!.level).toBe(2.5);
  });
  it('zadrží vodu až po zarovnaný vršek', () => {
    const w = valley();
    wall(w, [8].flatMap((x) => Array.from({ length: 18 }, (_, i) => w.tile(x, i + 1))), { kind: 'kamen', thick: 1, high: 1, level: 2.5 });
    const t = (w as unknown as { bed: Float32Array }).bed;
    if (t) expect(Math.max(...t)).toBeGreaterThan(3);
    expect(walkHeight(w, 8, 8)).toBeCloseTo(3.5, 5);
  });
  it('brána i věž v ní dosáhnou aspoň stejně vysoko, průchod zůstane dole', () => {
    const w = valley();
    wall(w, row(w, 3, 14), { kind: 'kamen', thick: 1, high: 1, align: true });
    put(w, 'tower', 8, 8, { size: 0 });
    put(w, 'gate', 10, 8, { size: 1 });
    expect(towerTop(w, 8, 8)).toBeGreaterThan(walkHeight(w, 7, 8) + 0.5);
    expect(walkHeight(w, 10, 8)).toBeGreaterThanOrEqual(walkHeight(w, 9, 8));
    expect(footMiddle(w, 10, 8)).toBe(1);
    w.apply({ type: 'gate', tile: w.tile(10, 8), open: true });
    expect(w.walkable(10, 8, 0)).toBe(true);
  });
  it('jde zapnout i vypnout na hotové hradbě a dozdění se platí', () => {
    const w = valley();
    const all = row(w, 3, 14);
    wall(w, all, { kind: 'kamen', thick: 1, high: 1 });
    expect(crestMiddle(w, 9, 8)).toBe(1);
    w.stock.kamen = 1000; w.stock.stone = 1000;
    const before = JSON.stringify(w.stock);
    w.apply({ type: 'wallExtras', tiles: all, level: 2.5, free: false });
    expect(crestMiddle(w, 9, 8)).toBe(2.5);
    expect(JSON.stringify(w.stock)).not.toBe(before);
    w.apply({ type: 'wallHigh', tiles: all, high: 0 });
    expect(crestMiddle(w, 9, 8)).toBe(2.5);
    w.apply({ type: 'wallExtras', tiles: all, level: null, free: true });
    expect(w.structureAt(9, 8)!.level).toBeUndefined();
    expect(crestMiddle(w, 9, 8)).toBe(1);
    const s = { kind: 'kamen', thick: 1, high: 1, size: 0, dir: 0 };
    expect(costOf(rules, 'wall', s, 3)[0]![1]).toBeGreaterThan(costOf(rules, 'wall', s)[0]![1]);
  });
  it('přežije uložení mapy', () => {
    const w = valley();
    wall(w, row(w, 3, 14), { ...thin, gallery: true, align: true });
    put(w, 'gate', 9, 8, { size: 0 });
    const again = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))) as MapFile, rules);
    expect(again.structureAt(8, 8)!.level).toBe(2.5);
    expect(again.structureAt(9, 8)!.gallery).toBe(true);
    expect(walkHeight(again, 9, 8)).toBe(walkHeight(w, 9, 8));
    expect(structure({ type: 'wall', level: NaN }, rules).level).toBeUndefined();
  });
});

describe('totéž na křivé síti', () => {
  it('hradba se zarovná podle první buňky, vrátka převezmou ochoz a obojí se uloží', () => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 10, uvolnit: 0 });
    const mid = g.quads.map((q) => q.reduce((n, p) => n + g.P[p]![0]!, 0) / 4);
    const y = g.quads.map((q) => q.reduce((n, p) => n + g.P[p]![1]!, 0) / 4);
    const os = new Osada(g, rules, (i) => i);
    const o = prazdna();
    const center = mid.reduce((a, b) => a + b, 0) / mid.length;
    os.vysky = Int8Array.from(g.P, (p) => (Math.abs(p[0]! - center) < 1.6 ? 1 : 4));
    const line = g.quads.map((_, i) => i).filter((i) => Math.abs(y[i]! - y[Math.floor(g.quads.length / 2)]!) < 0.01).sort((a, b) => mid[a]! - mid[b]!);
    const spec: BuildSpec = { ...thin, gallery: true, align: true, level: vrsekOd(os, o, line[0]!, false) };
    for (const b of line) expect(postavHradbu(os, o, b, 'wall', spec)).toBeNull();
    expect(new Set(line.map((b) => o.hradby.get(b)!.s.level))).toEqual(new Set([2]));
    const c = line[Math.floor(line.length / 2)]!;
    expect(postavHradbu(os, o, c, 'gate', { size: 0 })).toBeNull();
    expect(o.hradby.get(c)!.s.gallery).toBe(true);
    const p = prazdna();
    nactiHradby(os, p, JSON.parse(JSON.stringify(zapisHradeb(o))));
    expect(p.hradby.get(line[1]!)!.s.level).toBe(2);
    expect(p.hradby.get(c)!.s.gallery).toBe(true);
  });
});
