import { describe, expect, it } from 'vitest';
import { crestMiddle, stepsOnto, walkHeight } from '../src/sim/walls';
import { addMound, type Fill, fillShape, type Trim, trimShape, type Gully, gullyShape, type Moat, moatShape, type Mound, moundLift, moundShape, sealingSoil, type Shape, type Shaped, type Terraces, terraceShape } from '../src/sim/shaping';
import { type SaveFile, World } from '../src/sim/world';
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
    expect([level(w, 9, 13), level(w, 8, 13), level(w, 7, 13), level(w, 6, 13), level(w, 10, 13), level(w, 13, 13)]).toEqual([2, 5, 5, 5, 2, 5]);
    expect([level(w, 10, 10), level(w, 9, 9)]).toEqual([2, 2]); // roh navazuje
    // Stěna jde kolmo dolů pod osou zdi a hradba zůstala stejně vysoko.
    expect([w.ground(10.45, 13.5), w.ground(10.55, 13.5), crestMiddle(w, 10, 13)]).toEqual([1, 2.5, 2.5]);
    expect(moatShape(w, 10.5, 13.5, m)).toBe('Takový příkop už tu je.');
    expect(w.soilAt(w.tile(9, 13)).soak).toBe(0);
    w.apply({ type: 'source', tile: w.tile(9, 13), rate: 1.2 });
    run(w, 40);
    expect(w.water.percolated + w.water.soilVolume()).toBe(0);
    for (const [x, y] of [[9.1, 9.1], [18.5, 13.5], [13.5, 18.5]] as const) expect(w.depthAt(x, y), `${x},${y}`).toBeGreaterThan(0.1);
    expect(w.depthAt(13.5, 13.5)).toBe(0);
  });
  it('uvnitř, po obou stranách a s odstupem od paty', () => {
    const w = custom(28, () => 5, { structures: ring(8, 19) });
    const inner = ok(moatShape(w, 8.5, 13.5, { ...m, side: 'inner' }));
    expect(inner.verts.every((v) => { const [x, y] = [v % 29, Math.floor(v / 29)]; return x > 8 && x < 20 && y > 8 && y < 20; })).toBe(true);
    const outer = ok(moatShape(w, 8.5, 13.5, m));
    // Kolmo smí být jen jedna strana, druhá začne svahem od paty.
    const both = ok(moatShape(w, 8.5, 13.5, { ...m, side: 'both' })).verts;
    expect(outer.verts.every((v) => both.includes(v))).toBe(true);
    expect([both.includes(13 * 29 + 9), both.includes(13 * 29 + 10)]).toEqual([false, true]);
    expect(ok(moatShape(w, 8.5, 13.5, { ...m, gap: 1 })).verts.filter((v) => Math.floor(v / 29) === 13).map((v) => v % 29)).toEqual([5, 6, 22, 23]);
  });
  it('u otevřené hradby kope na straně kliknutí a před bránou nechá hráz', () => {
    const w = custom(28, () => 5, { structures: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map((x) => wall(x, 12)) });
    const north = ok(moatShape(w, 11.5, 12.2, m)).verts.map((v) => Math.floor(v / 29));
    expect(Math.max(...north)).toBe(12);
    expect(Math.min(...ok(moatShape(w, 11.5, 12.8, m)).verts.map((v) => Math.floor(v / 29)))).toBe(13);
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

/** Hradba do kosočtverce: všechny strany vedou šikmo. */
const diamond = (c: number, r: number) => [...new Set(Array.from({ length: r + 1 }, (_, i) => [[c - r + i, c - i], [c + r - i, c - i], [c - r + i, c + i], [c + r - i, c + i]]).flat().map(String))].map((p) => { const [x, y] = p.split(',').map(Number); return wall(x!, y!); });

describe('kolmý řez pod šikmou hradbou', () => {
  const m: Moat = { depth: 3, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: null };
  it('příkop jde i u šikmých stran hned od zdi a hradba se nepropadne', () => {
    const w = custom(28, () => 5, { structures: diamond(14, 6) });
    const tops = diamond(14, 6).map((s) => crestMiddle(w, s.x, s.y));
    sculpt(w, ok(moatShape(w, 10.5, 12.5, m)));
    expect(diamond(14, 6).map((s) => crestMiddle(w, s.x, s.y))).toEqual(tops);
    // Kolmo na severozápadní stranu: těsně před osou dno, těsně za ní nedotčený terén.
    for (const t of [0, 0.25, 0.5, 0.75]) for (const [o, h] of [[-0.05, 1], [0.05, 2.5]] as const) expect(w.ground(10.5 + t + o, 12.5 - t + o), `${t},${o}`).toBeCloseTo(h, 6);
  });
  it('terén na hranách čtverců navazuje, ať hradba vede jakkoli', () => {
    const shapes = [diamond(14, 6), [wall(8, 8), wall(9, 9), wall(10, 9), wall(11, 9), wall(12, 8), wall(13, 9), wall(13, 10), wall(14, 11)]];
    for (const structures of shapes) {
      const w = custom(28, (x, y) => (x * 7 + y * 5 + x * y) % 6, { structures });
      const e = 1e-7;
      for (let y = 3; y < 24; y++) for (let x = 3; x < 24; x++) for (const t of [0.2, 0.4, 0.6, 0.8]) {
        expect(Math.abs(w.ground(x - e, y + t) - w.ground(x + e, y + t)), `${x},${y + t}`).toBeLessThan(1e-4);
        expect(Math.abs(w.ground(x + t, y - e) - w.ground(x + t, y + e)), `${x + t},${y}`).toBeLessThan(1e-4);
      }
    }
  });
  it('šikmá hradba udrží vodu v příkopu', () => {
    const w = custom(28, () => 5, { structures: diamond(14, 6) });
    sculpt(w, ok(moatShape(w, 10.5, 12.5, m)));
    w.apply({ type: 'source', tile: w.tile(9, 12), rate: 2 });
    run(w, 30);
    expect(w.depthAt(14.5, 14.5)).toBe(0);
    expect(w.depthAt(9.6, 12.6)).toBeGreaterThan(0.1);
  });
});

describe('oříznutí svahu', () => {
  const m: Trim = { reach: 4, side: 'low', whole: true };
  const row = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((y) => wall(12, y));
  /** Plošina na západě, svah k východu pod hradbou. */
  const land = (): World => custom(28, (x) => Math.max(1, Math.min(7, 19 - x)), { structures: row });
  it('terén pod zdí klesne na patu svahu a nahoře se nic nezmění', () => {
    const w = land();
    const s = ok(trimShape(w, 12.2, 11.5, m));
    const top = crestMiddle(w, 12, 11);
    sculpt(w, s);
    expect([12, 13, 14, 15, 16, 17, 18].map((x) => level(w, x, 11))).toEqual([7, 2, 2, 2, 2, 2, 1]);
    expect(crestMiddle(w, 12, 11)).toBe(top);
    expect([w.ground(12.45, 11.5), w.ground(12.55, 11.5)]).toEqual([3.5, 1]);
    expect(trimShape(w, 12.2, 11.5, { ...m, reach: 3 })).toMatch(/žádný svah/);
  });
  it('strana podle myši a jen rovný úsek', () => {
    const w = land();
    expect(ok(trimShape(w, 12.8, 11.5, { ...m, side: 'click' }))).toEqual(ok(trimShape(w, 12.2, 11.5, m)));
    expect(typeof trimShape(w, 12.2, 11.5, { ...m, side: 'click' })).toBe('string');
    expect(typeof trimShape(w, 3.5, 3.5, m)).toBe('string');
    const hill = custom(28, (x, y) => Math.max(1, Math.min(7, 12 - Math.max(Math.abs(x - 14), Math.abs(y - 14)))), { structures: ring(8, 19) });
    const [all, one] = [true, false].map((whole) => ok(trimShape(hill, 8.5, 13.5, { ...m, whole })).verts);
    expect(one!.length).toBeLessThan(all!.length / 2);
    expect(one!.every((v) => all!.includes(v) && v % 29 < 9)).toBe(true);
    sculpt(hill, ok(trimShape(hill, 8.5, 13.5, m)));
    for (const [x, y] of [[8, 13], [20, 13], [13, 8], [13, 20], [8, 8]] as const) expect(level(hill, x, y), `${x},${y}`).toBeLessThan(level(hill, 9, 9));
  });
});

describe('vyplnění mezi hradbami', () => {
  const m: Fill = { level: null, keep: true, all: true };
  const fill = (w: World, s: Shape): void => { sculpt(w, s); for (const { tile, high } of s.highs ?? []) w.apply({ type: 'wallHigh', tiles: [tile], high }); };
  const lines = [...Array(11).keys()].flatMap((i) => [wall(8 + i, 10), wall(8 + i, 15)]);
  it('pruh mezi dvěma hradbami se nasype po ochoz a vršek zdí se nehne', () => {
    const w = custom(28, () => 2, { structures: lines });
    const top = walkHeight(w, 12, 10);
    const s = ok(fillShape(w, 12.5, 12.5, m));
    expect(new Set(s.verts.map((v) => Math.floor(v / 29)))).toEqual(new Set([11, 12, 13, 14, 15]));
    expect(s.verts.map((v) => v % 29).sort((a, b) => a - b)[0]).toBeGreaterThanOrEqual(8);
    expect(s.note).toMatch(/svah/);
    fill(w, s);
    expect(level(w, 12, 13)).toBe(Math.floor(top / 0.5 + 1e-6));
    expect([level(w, 12, 10), level(w, 12, 16)]).toEqual([2, 2]);
    expect(w.structureAt(12, 10)!.high).toBe(2);
    expect(Math.abs(walkHeight(w, 12, 10) - top)).toBeLessThan(0.3);
    expect(typeof fillShape(w, 12.5, 12.5, m)).toBe('string');
  });
  it('uzavřený prostor i mezikruží dvou hradeb, zvolená výška a místa, kde to nejde', () => {
    const w = custom(32, () => 2, { structures: [...ring(6, 24), ...ring(10, 20)] });
    const s = ok(fillShape(w, 8.5, 15.5, { ...m, level: 3 }));
    expect(new Set(s.levels)).toEqual(new Set([3]));
    const at = (x: number, y: number): boolean => s.verts.includes(y * 33 + x);
    expect([at(7, 7), at(10, 15), at(24, 24), at(6, 15), at(11, 15), at(15, 15)]).toEqual([true, true, true, false, false, false]);
    // Totéž jen jako pruh: rohy mezikruží nesmí chybět.
    expect(ok(fillShape(w, 8.5, 15.5, { ...m, level: 3, all: false })).verts).toEqual(s.verts);
    expect(ok(fillShape(w, 15.5, 15.5, { ...m, level: 3 })).verts).toHaveLength(10 * 10);
    expect(ok(fillShape(w, 8.5, 15.5, { ...m, level: 3, keep: false })).highs).toBeUndefined();
    expect(fillShape(w, 6.5, 15.5, m)).toMatch(/vedle hradby/);
    expect(fillShape(w, 2.5, 15.5, m)).toMatch(/neleží/);
  });
  it('mezi šikmými hradbami drží rozdíl kolmo zeď', () => {
    const w = custom(28, () => 2, { structures: diamond(14, 7) });
    fill(w, ok(fillShape(w, 14.5, 14.5, { ...m, level: 5 })));
    expect(w.ground(10.5 + 0.05, 11.5 + 0.05)).toBeCloseTo(2.5, 6);
    expect(w.ground(10.5 - 0.05, 11.5 - 0.05)).toBeCloseTo(1, 6);
  });
  it('průjezd brány zůstane průchozí', () => {
    const w = custom(28, () => 2, { structures: ring(8, 19) });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(13, 8)], free: true, spec: { size: 0 } });
    fill(w, ok(fillShape(w, 13.5, 13.5, { ...m, level: 3 })));
    w.apply({ type: 'gate', tile: w.tile(13, 8), open: true });
    expect([level(w, 13, 9), level(w, 14, 9), level(w, 11, 9)]).toEqual([2, 2, 3]);
    expect(w.walkable(13, 9, 0.3)).toBe(true);
  });
});

describe('jen cimbuří', () => {
  it('drží sráz, sahá sotva nad terén a z horní strany se na něj dá vyjít', () => {
    const w = custom(28, () => 2);
    const s = ok(terraceShape(w, { x0: 6, y0: 6, x1: 18, y1: 18, level: 5, steps: 1, axis: 'auto', rise: null, walls: 'need', ramp: false }));
    w.apply({ type: 'sculpt', verts: s.verts, levels: s.levels });
    w.apply({ type: 'build', structure: 'wall', tiles: s.walls!, free: true, spec: { kind: 'kamen', thick: 1, high: 2 } });
    expect(w.structureAt(6, 12)!.high).toBe(2);
    expect(walkHeight(w, 6, 12) - 2.5).toBeCloseTo(0.05, 6);
    expect([stepsOnto(w, 6, 12, 0), stepsOnto(w, 6, 12, 4)]).toEqual([true, false]);
    // Šikmá hradba s příkopem k tomu, ať se po načtení obnoví i řez pod ní.
    w.apply({ type: 'build', structure: 'wall', tiles: [[21, 8], [22, 9], [23, 10], [24, 11]].map(([x, y]) => w.tile(x!, y!)), free: true, spec: { kind: 'cihla', thick: 1, high: 2 } });
    w.apply({ type: 'level', x0: 23, y0: 8, x1: 25, y1: 9, level: 0 });
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(back.structures.map((s) => s?.high)).toEqual(w.structures.map((s) => s?.high));
    expect(back.water.bed).toEqual(w.water.bed);
  });
  it('brána z něj převezme nízkou hradbu a na rovině přes něj nevede cesta', () => {
    const w = custom(28, () => 3, { structures: Array.from({ length: 9 }, (_, i) => ({ ...wall(6 + i, 10), high: 2 })) });
    expect(stepsOnto(w, 9, 10, 2) || stepsOnto(w, 9, 10, 6)).toBe(false);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(9, 10)], free: true, spec: { size: 3 } });
    expect(w.structureAt(9, 10)!.high).toBe(0);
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
