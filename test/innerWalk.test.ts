import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { spanOf } from '../src/sim/bridges';
import { climbProblem } from '../src/sim/climbs';
import { validateWalls } from '../src/sim/rules';
import { innerToward } from '../src/sim/innerWalk';
import { hasWalk, riseOf, TALL, towerTop, walkHeight } from '../src/sim/walls';
import { type MapFile, World } from '../src/sim/world';
import { custom, rules, run } from './helpers';
import { tops } from './houseHelpers';

type S = NonNullable<MapFile['structures']>[number];
const thin = { type: 'wall' as const, kind: 'kamen', thick: 0, high: 1 };
const line = (xs: number[], y: number, o: Partial<S> = {}): S[] => xs.map((x) => ({ ...thin, x, y, ...o }));
/** Uzavřený čtverec hradeb 4–10. */
const ring = (o: Partial<S> = {}): S[] => { const out: S[] = []; for (let y = 4; y <= 10; y++) for (let x = 4; x <= 10; x++) if (x === 4 || x === 10 || y === 4 || y === 10) out.push({ ...thin, x, y, ...o }); return out; };
const inner = { gallery: true, inner: -1 };
const make = (structures: S[], at = { x: 7, y: 7 }): World => custom(16, () => 1, { structures, units: [{ kind: 'worker', ...at }] });
const go = (w: World, x: number, y: number, up: boolean, each?: () => void): boolean => {
  w.apply({ type: 'move', unit: w.units[0]!.id, x, y, up });
  run(w, 40, each);
  const u = w.units[0]!;
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};

describe('ochoz za zdí', () => {
  it.each(['kamen', 'cihla', 'drevo'])('%s: v uzavřené hradbě leží všude uvnitř', (kind) => {
    const w = make(ring({ ...inner, kind }));
    for (let i = 5; i < 10; i++) {
      expect([innerToward(w, i, 4, 2), innerToward(w, i, 10, 6), innerToward(w, 4, i, 0), innerToward(w, 10, i, 4)]).toEqual([true, true, true, true]);
      expect([innerToward(w, i, 4, 6), innerToward(w, i, 10, 2)]).toEqual([false, false]);
    }
    const h = walkHeight(w, 7, 4) + 0.014;
    // Podlaha je i v rohu, venku žádná není a zeď nad ni ční.
    for (const [x, z] of [[7.52, 4.75], [4.75, 7.52], [4.75, 4.76], [10.24, 10.23]] as const) expect(tops(w, x, z)[0]).toBeCloseTo(h, 2);
    expect(tops(w, 7.52, 4.25)).toEqual([]);
    expect(tops(w, 7.52, 4.5)[0]).toBeGreaterThan(h + 0.15);
  });
  it('šikmá hradba a osmiúhelník drží jednu stranu', () => {
    const p = [[6, 4], [7, 4], [8, 4], [9, 5], [10, 6], [10, 7], [10, 8], [9, 9], [8, 10], [7, 10], [6, 10], [5, 9], [4, 8], [4, 7], [4, 6], [5, 5]];
    const w = make(p.map(([x, y]) => ({ ...thin, x: x!, y: y!, ...inner })));
    for (const [x, y] of p) { const [a, b] = [Math.sign(7 - x!), Math.sign(7 - y!)]; if (a !== 0) expect(innerToward(w, x!, y!, a > 0 ? 0 : 4)).toBe(true); if (b !== 0) expect(innerToward(w, x!, y!, b > 0 ? 2 : 6)).toBe(true); }
    expect([...structuresGeometry(w).getAttribute('position').array].every(Number.isFinite)).toBe(true);
  });
  it('jde přidat později, přetočit, přistavět po kouskách a sundat', () => {
    const w = make(ring());
    const all = ring().map((s) => w.tile(s.x, s.y));
    const wood = w.stock.wood!;
    w.apply({ type: 'wallExtras', tiles: [w.tile(7, 4)], inner: true, crenel: true, loops: true, free: false });
    expect(wood - w.stock.wood!).toBe(rules.buildings.gallery.cost.wood);
    expect(innerToward(w, 7, 4, 2)).toBe(true);
    expect(w.structureAt(7, 4)).toMatchObject({ gallery: true, crenel: true, loops: true });
    w.apply({ type: 'wallExtras', tiles: [w.tile(7, 4)], flip: true, free: true });
    expect(innerToward(w, 7, 4, 6)).toBe(true);
    // Zbytek se přidá ke straně, která už stojí.
    w.apply({ type: 'wallExtras', tiles: all, inner: true, free: true });
    expect([innerToward(w, 8, 10, 2), innerToward(w, 4, 7, 4), innerToward(w, 10, 7, 0)]).toEqual([true, true, true]);
    w.apply({ type: 'wallExtras', tiles: all, flip: true, free: true });
    expect([innerToward(w, 7, 4, 2), innerToward(w, 8, 10, 6), innerToward(w, 4, 7, 0), innerToward(w, 10, 7, 4)]).toEqual([true, true, true, true]);
    w.apply({ type: 'wallExtras', tiles: all, gallery: false, free: true });
    expect(all.some((t) => hasWalk(w.structures[t]!))).toBe(false);
  });
  it('tažení stejné hradby přes hotovou zaplatí jen ochoz', () => {
    const w = make(line([5, 6, 7], 8));
    const [wood, stone] = [w.stock.wood!, w.stock.stone!];
    w.apply({ type: 'build', structure: 'wall', tiles: [5, 6, 7].map((x) => w.tile(x, 8)), free: false, spec: { kind: 'kamen', thick: 0, high: 1, ...inner } });
    expect([wood - w.stock.wood!, stone - w.stock.stone!]).toEqual([3 * rules.buildings.gallery.cost.wood!, 0]);
    expect(w.structureAt(6, 8)!.inner).toBeGreaterThanOrEqual(0);
  });
  it('chodí se po něm celým okruhem mimo zeď a sejde se po schodišti', () => {
    const w = make(ring({ ...inner, kind: 'drevo' }));
    expect(climbProblem(w, 7, 4, 3)).toMatch(/druhé strany/);
    w.apply({ type: 'clutter', tile: w.tile(7, 4), slot: 1, kind: 'schody_hradba_drevo' });
    expect(w.clutter.size).toBe(1);
    let [last, jump, inside] = [w.unitHeight(w.units[0]!), 0, true];
    const watch = (): void => { const u = w.units[0]!; const h = w.unitHeight(u); jump = Math.max(jump, Math.abs(h - last)); last = h; if (u.up) inside &&= u.x > 4.55 && u.x < 10.45 && u.y > 4.55 && u.y < 10.45; };
    expect(go(w, 10, 9, true, watch)).toBe(true);
    expect(go(w, 7, 7, false, watch)).toBe(true);
    expect(jump).toBeLessThan(0.15);
    expect(inside).toBe(true);
  });
  it('uložení i mapa zachovají stranu, cimbuří a výšku', () => {
    const w = make(ring({ ...inner, high: TALL, crenel: true, loops: true }));
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    const map = new World(JSON.parse(JSON.stringify(w.toMap('a', 'a', ''))) as MapFile, rules);
    for (const o of [back, map]) expect(o.structures).toEqual(w.structures);
  });
});

describe('cimbuří a nejvyšší hradba', () => {
  it('cimbuří je jen na tenké zděné hradbě a v modelu je vidět', () => {
    const w = make(line([5, 6, 7], 8, { crenel: true }));
    expect(w.structureAt(6, 8)!.crenel).toBe(true);
    const h = walkHeight(w, 6, 8);
    const high = Array.from({ length: 20 }, (_, i) => tops(w, 6.02 + i * 0.049, 8.51)[0]!);
    expect(Math.max(...high)).toBeGreaterThan(h + 0.1);
    expect(Math.min(...high)).toBeLessThan(h + 0.05);
    for (const o of [{ kind: 'drevo' }, { thick: 1 }, { high: 2 }, { gallery: true }]) expect(make(line([5, 6, 7], 8, { crenel: true, ...o })).structureAt(6, 8)!.crenel).toBeUndefined();
  });
  it('nejvyšší hradba má 3 úrovně, věž u ní i brána vyrostou s ní', () => {
    expect(riseOf(rules.walls.kamen!, TALL)).toBeCloseTo(1.5);
    const tower: S = { type: 'tower', x: 8, y: 8, kind: 'drevo' };
    const low = make([...line([5, 6, 7], 8, { kind: 'drevo' }), tower]);
    const tall = make([...line([5, 6, 7], 8, { kind: 'drevo', high: TALL }), tower]);
    expect(towerTop(tall, 8, 8)).toBeGreaterThan(walkHeight(tall, 7, 8) + 0.5);
    expect(towerTop(low, 8, 8)).toBeLessThan(towerTop(tall, 8, 8));
    const w = make(line([5, 6, 7, 8, 9], 8, { thick: 1, high: TALL }));
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(7, 8)], free: true, spec: { size: 1 } });
    expect(w.structureAt(7, 8)!.high).toBe(TALL);
    w.apply({ type: 'wallHigh', tiles: [w.tile(5, 8)], high: 0 });
    expect(w.structureAt(5, 8)!.high).toBe(0);
  });
  it('druhy hradeb ze starších map bez třetí výšky platí', () => {
    const walls = structuredClone(rules.walls);
    for (const r of Object.values(walls)) r.heights = [1, 2];
    expect(validateWalls(walls)).toEqual([]);
    expect(riseOf(walls.kamen!, TALL)).toBeCloseTo(1.5);
    walls.kamen!.heights = [1, 2, 1.5];
    expect(validateWalls(walls)).not.toEqual([]);
  });
});

describe('padací most z ochozu', () => {
  it.each([{ inner: -1 }, {}])('spojí dva stejně vysoké ochozy, i za zdí: %o', (o) => {
    const wall = (y: number): S[] => line([5, 6, 7, 8, 9], y, { gallery: true, loops: true, ...o });
    const w = make([...wall(6), ...wall(8)], { x: 7, y: 3 });
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(7, 7)], free: true, spec: { size: 1 } });
    expect(w.structureAt(7, 7)).toMatchObject({ type: 'bridge', size: 1, dir: 1 });
    const span = spanOf(w, 7, 7, 1, 1)!;
    expect(span.a.h).toBeCloseTo(walkHeight(w, 7, 6));
    // Pod mostovkou nic nepřekáží: zeď i zábradlí mají mezeru.
    const clear = (from: number, to: number): void => { for (let z = from; z < to; z += 0.05) expect(tops(w, 7.52, z).filter((h) => h > span.a.h + 0.06 && h < span.a.h + 0.45), `${z}`).toEqual([]); };
    clear(6.65, 8.35);
    // Z ochozu na druhé straně vede most ven mezerou ve zdi.
    w.apply({ type: 'wallExtras', tiles: [5, 6, 7, 8, 9].map((x) => w.tile(x, 6)), flip: true, crenel: true, free: true });
    clear(6.2, 8.35);
    for (const d of [3, 1]) for (const x of [6, 8]) if (w.clutter.size === 0) w.apply({ type: 'clutter', tile: w.tile(x, 6), slot: d, kind: 'schody_hradba_drevo' });
    if (w.clutter.size > 0) expect(go(w, 9, 8, true)).toBe(true);
  });
});

describe('strana ochozu a křížení', () => {
  const build = (w: World, tiles: [number, number][], kind = 'kamen'): void => w.apply({ type: 'build', structure: 'wall', tiles: tiles.map(([x, y]) => w.tile(x, y)), free: true, spec: { kind, thick: 0, high: 1, ...inner, crenel: true } });
  const flip = (w: World, x: number, y: number): void => w.apply({ type: 'wallExtras', tiles: [w.tile(x, y)], flip: true, free: true });
  const span = (from: number, to: number, at: (n: number) => [number, number]): [number, number][] => Array.from({ length: to - from + 1 }, (_, i) => at(from + i));

  it('na směru tažení nezáleží, ani když stojí dům jen u jednoho konce', () => {
    const lines: [number, number][][] = [span(3, 12, (x) => [x, 8]), span(3, 12, (y) => [8, y]), span(3, 12, (n) => [n, n]), [...span(3, 8, (x) => [x, 4]), ...span(5, 9, (y) => [8, y])], [...span(4, 8, (y) => [8, y]), ...span(9, 12, (n) => [n, n])]];
    for (const l of lines) for (const houses of [[], [{ type: 'house' as const, x: 5, y: 10 }]]) {
      const [a, b] = [make(houses), make(houses)];
      build(a, l);
      build(b, [...l].reverse());
      for (const [x, y] of l) for (const d of [0, 2, 4, 6]) expect(innerToward(a, x, y, d), `${x},${y},${d}`).toBe(innerToward(b, x, y, d));
    }
  });
  it('prohození jednoho dílu otočí celý tah a zase zpátky', () => {
    const w = make([]);
    const l: [number, number][] = [...span(3, 8, (x) => [x, 4]), ...span(5, 9, (y) => [8, y])];
    build(w, l);
    const state = (): boolean[] => l.map(([x, y]) => innerToward(w, x, y, x < 8 ? 2 : 4));
    expect(new Set(state()).size).toBe(1);
    const before = state()[0]!;
    flip(w, 5, 4);
    expect(state().every((v) => v === !before)).toBe(true);
    flip(w, 8, 8);
    expect(state().every((v) => v === before)).toBe(true);
  });

  const crossed = (shape: 'T' | 'X', kind: string): World => {
    const w = make([]);
    build(w, span(4, 12, (x) => [x, 8]), kind);
    build(w, span(shape === 'T' ? 8 : 4, 12, (y) => [8, y]), kind);
    return w;
  };
  it.each((['T', 'X'] as const).flatMap((shape) => ['kamen', 'drevo'].flatMap((kind) => [0, 1, 2, 3].map((n) => [shape, kind, n] as const))))('%s, %s, prohození %i: ochozy navazují', (shape, kind, n) => {
    const w = crossed(shape, kind);
    if (n & 1) flip(w, 6, 8);
    if (n & 2) flip(w, 8, 11);
    // Sousední díly mají ochoz na téže straně jako křížení u jejich ramene: podlaha se na hraně nepřetrhne.
    const ends: [number, number][] = [[5, 8], [11, 8], [8, 11], ...(shape === 'X' ? [[8, 5] as [number, number]] : [])];
    const u = w.units[0]!;
    [u.x, u.y] = [5.5, 8.5];
    u.up = true;
    const deck = walkHeight(w, 8, 8);
    for (const [x, y] of [...ends, ...ends.slice().reverse(), ends[0]!]) {
      w.apply({ type: 'move', unit: u.id, x, y, up: true });
      run(w, 25, () => {
        if (Math.hypot(u.x - 8.5, u.y - 8.5) > 1.2 || u.path.length === 0) return;
        const over = tops(w, u.x + 0.003, u.y + 0.004);
        // Mezi prkny jsou úzké škvíry, proto stačí jeden ze tří blízkých bodů.
        expect([[0, 0], [0.02, 0.02], [-0.02, -0.02]].some(([a, b]) => tops(w, u.x + 0.003 + a!, u.y + 0.004 + b!).some((h) => Math.abs(h - deck) < 0.05)), `podlaha ${u.x.toFixed(2)},${u.y.toFixed(2)}`).toBe(true);
        expect(over.filter((h) => h > deck + 0.06 && h < deck + 0.45), `překážka ${u.x.toFixed(2)},${u.y.toFixed(2)}`).toEqual([]);
      });
      expect([Math.floor(u.x), Math.floor(u.y), u.up]).toEqual([x, y, true]);
    }
  }, 30000);
  it('na odbočce jde prohodit každý tah zvlášť a schodiště se na křížení nestaví', () => {
    const w = crossed('T', 'kamen');
    const [main, branch] = [innerToward(w, 6, 8, 2), innerToward(w, 8, 11, 0)];
    flip(w, 8, 11);
    expect([innerToward(w, 6, 8, 2), innerToward(w, 11, 8, 2), innerToward(w, 8, 11, 0)]).toEqual([main, main, !branch]);
    flip(w, 11, 8);
    expect([innerToward(w, 6, 8, 2), innerToward(w, 11, 8, 2), innerToward(w, 8, 11, 0)]).toEqual([!main, !main, !branch]);
    expect(climbProblem(w, 8, 8, 3)).toMatch(/křížení/);
  });
});
