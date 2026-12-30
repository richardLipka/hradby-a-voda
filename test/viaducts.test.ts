import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { allPiers, bridgeTowerCost, finishAt, planSpan, spanCost, spanHeight, tierHalf, tiersOf, type Viaduct } from '../src/sim/viaducts';
import { bankDoor, bankTower } from '../src/sim/walls';
import { type MapFile, World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';

type S = NonNullable<MapFile['structures']>[number];
/** Údolí ve směru sever–jih: břehy ve výšce 9, dno v pásu x = 5 až 13 o depth níž, svahy na jeden dílek. */
const valley = (depth: number, right = 9) => (x: number): number => (x < 5 ? 9 : x > 13 ? right : 9 - depth);
const worker = [{ kind: 'worker', x: 2, y: 8 }];
const span = (w: World, kind: string, y = 8, x0 = 2, x1 = 16): string | undefined => {
  w.events.length = 0;
  w.apply({ type: 'span', kind, x0, y0: y, x1, y1: y, free: true });
  return w.events[0]?.text;
};
const visit = (w: World, x: number, y: number, up = false, seconds = 40): boolean => {
  const u = w.units[0]!;
  w.apply({ type: 'move', unit: u.id, x, y, up });
  run(w, seconds);
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};
const make = (depth: number, extra: Partial<MapFile> = {}, right = 9): World => custom(18, valley(depth, right), { units: worker, ...extra });

describe('volný konec mostu', () => {
  const looks = ['molo', 'stavba'] as const;
  const build = (w: World, kind: string, look: typeof looks[number], x0: number, x1: number): string | undefined => { w.events.length = 0; w.apply({ type: 'span', kind, x0, y0: 8, x1, y1: 8, free: true, end: look }); return w.events[0]?.text; };
  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: skončí nad vodou, dá se po něm dojít na konec a dál ne', (kind) => {
    for (const look of looks) for (const back of [false, true]) {
      const w = make(3, { units: [{ kind: 'worker', x: back ? 16 : 2, y: 8 }] });
      expect(build(w, kind, look, back ? 16 : 2, back ? 10 : 8)).toBeUndefined();
      expect(w.viaducts).toMatchObject([back ? { x: 10, len: 4, ha: 4.5, hb: 4.5, end: { at: 0, look } } : { x: 4, len: 5, ha: 4.5, hb: 4.5, end: { at: 1, look } }]);
      expect([...structuresGeometry(w).getAttribute('position').array].every(Number.isFinite)).toBe(true);
      expect(visit(w, back ? 10 : 8, 8, true)).toBe(true);
      expect(visit(w, 8, 8 + 5)).toBe(false);
      for (const o of [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)]) expect(o.viaducts).toEqual(w.viaducts);
    }
  });
  it('nezačne ve vodě, neskončí na břehu a konec nejde udělat padací', () => {
    expect(build(make(3), 'povozy', 'molo', 8, 11)).toMatch(/Začni táhnout/);
    expect(build(make(3), 'povozy', 'molo', 2, 16)).toMatch(/už je břeh/);
    const w = make(3);
    build(w, 'povozy', 'molo', 2, 8);
    w.apply({ type: 'draw', tile: w.tile(8, 8), on: true, free: true });
    expect(w.viaducts[0]!.draw).toBe(-1);
    w.apply({ type: 'draw', tile: w.tile(6, 8), on: true, free: true });
    expect(w.viaducts[0]!.draw).toBe(2);
  });
  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: nedokončený most jde prodloužit a dostavět z obou stran', (kind) => {
    for (const back of [false, true]) {
      const m = (x: number): number => (back ? 18 - x : x);
      const whole = make(3);
      whole.apply({ type: 'span', kind, x0: 2, y0: 8, x1: 16, y1: 8, free: true });
      const start = (): World => { const w = make(3); expect(build(w, kind, 'stavba', m(2), m(6))).toBeUndefined(); return w; };
      const w = start();
      const len = w.viaducts[0]!.len;
      // Druh určuje rozestavěný most, ne nabídka.
      expect(build(w, 'lavka', 'stavba', m(6), m(9))).toBeUndefined();
      expect(w.viaducts).toMatchObject([{ kind, len: len + 3, end: { at: back ? 0 : 1, look: 'stavba' } }]);
      w.apply({ type: 'span', kind: 'lavka', x0: m(9), y0: 8, x1: m(16), y1: 8, free: true });
      expect(w.viaducts).toEqual(whole.viaducts);
      expect(visit(w, m(16), 8, false)).toBe(true);
      const o = start();
      o.apply({ type: 'span', kind: 'lavka', x0: m(16), y0: 8, x1: m(6), y1: 8, free: true });
      expect(o.viaducts).toEqual(whole.viaducts);
      const q = start();
      const far = finishAt(q, q.viaducts[0]!)!;
      expect(far.plan.span).toEqual(whole.viaducts[0]);
    }
  });
  it('při dostavbě se platí jen nové dílky a věž i padací díl zůstanou na místě', () => {
    const w = make(3);
    build(w, 'kamenny', 'stavba', 16, 8);
    const old = w.viaducts[0]!;
    w.apply({ type: 'bridgeTower', tile: w.tile(10, 8), on: true, high: 0, free: true });
    w.apply({ type: 'draw', tile: w.tile(12, 8), on: true, free: true });
    const { cost, span } = planSpan(w, rules, 'kamenny', 8, 8, 2, 8);
    expect(cost).toEqual(spanCost(rules.spans.kamenny!, span!.len, span!.tiers).map(([r, n]) => [r, n - Object.fromEntries(spanCost(rules.spans.kamenny!, old.len, old.tiers))[r]!]));
    w.apply({ type: 'span', kind: 'kamenny', x0: 8, y0: 8, x1: 2, y1: 8, free: true });
    const v = w.viaducts[0]!;
    expect(v.end).toBeUndefined();
    expect([v.x + v.draw, v.x + v.towers[0]!.i]).toEqual([12, 10]);
    w.events.length = 0;
    const u = make(3);
    build(u, 'povozy', 'stavba', 2, 8);
    u.apply({ type: 'span', kind: 'povozy', x0: 8, y0: 8, x1: 10, y1: 8, free: true });
    expect(u.events[0]?.text).toMatch(/pevný a rovný břeh/);
    expect(u.viaducts[0]!.end).toBeDefined();
  });
  it('ukázková mola a nedostavěné mosty odpovídají tomu, co jde postavit', () => {
    const w = new World(loadMap('podmosti'), rules);
    const loose = w.viaducts.filter((v) => v.end);
    expect(loose.length).toBe(4);
    for (const v of loose) {
      const only = new World({ ...loadMap('podmosti'), bridges: [] }, rules);
      const mid = v.kind === 'velky' ? 1 : 0;
      const [a, b] = [0, v.len - 1].map((i) => (v.dir === 0 ? [v.x + i, v.y + mid] : [v.x + mid, v.y + i]) as [number, number]) as [[number, number], [number, number]];
      const [from, to] = v.end!.at === 1 ? [a, b] : [b, a];
      const { span: s, problem } = planSpan(only, only.rules, v.kind, ...from, ...to, v.end!.look);
      expect(problem).toBeNull();
      expect(s).toEqual(v);
    }
  });
});

describe('stavba mostu přes údolí', () => {
  it('sám odřízne rovné břehy a drží se výšky břehu', () => {
    const w = make(3);
    expect(span(w, 'povozy')).toBeUndefined();
    expect(w.viaducts).toEqual([{ kind: 'povozy', dir: 0, x: 4, y: 8, len: 10, ha: 4.5, hb: 4.5, draw: -1, open: true, tiers: 1, towers: [] }]);
    // opačným směrem vyjde stejný most
    const back = make(3);
    back.apply({ type: 'span', kind: 'povozy', x0: 16, y0: 8, x1: 2, y1: 8, free: true });
    expect(back.viaducts).toEqual(w.viaducts);
  });

  it('konce se smí lišit o 1 úroveň, víc ne', () => {
    expect(span(make(3, {}, 8), 'povozy')).toBeUndefined();
    expect(span(make(3, {}, 7), 'povozy')).toMatch(/liší o 2/);
  });

  it('dřevo unese pilíře do 3 úrovní, kámen do 9 ve třech patrech', () => {
    for (const kind of ['lavka', 'povozy']) { expect(span(make(3), kind)).toBeUndefined(); expect(span(make(4), kind)).toMatch(/nejvýš 3/); }
    for (const kind of ['kamenny', 'velky']) {
      for (const [depth, tiers] of [[2, 1], [3, 1], [4, 2], [6, 2], [7, 3], [9, 3]] as const) {
        const w = make(depth);
        expect(span(w, kind)).toBeUndefined();
        expect(tiersOf(w, rules.spans[kind]!, w.viaducts[0]!)).toBe(tiers);
        expect(w.viaducts[0]!.tiers).toBe(tiers);
        // nahoře plná šířka, cesta pro povoz, lávka; každé nižší patro je širší
        const half = Array.from({ length: tiers }, (_, i) => tierHalf(rules.spans[kind]!, w.viaducts[0]!, i));
        expect(half[0]).toBe([rules.spans[kind]!.half, 0.36, 0.21][tiers - 1]);
        half.slice(1).forEach((h, i) => expect(h).toBeGreaterThan(half[i]!));
        expect(spanHeight(w, rules.spans[kind]!, w.viaducts[0]!)).toBeCloseTo(depth / 2, 9);
      }
      const deep = custom(18, (x) => (x < 5 || x > 13 ? 9 : 0), { units: worker });
      deep.apply({ type: 'raise', verts: Array.from({ length: 17 * 17 }, (_, i) => (1 + Math.floor(i / 17)) * 19 + 1 + (i % 17)).filter((v) => v % 19 < 5 || v % 19 > 13), delta: 1 });
      expect(span(deep, kind)).toMatch(/nejvýš 9/);
    }
  });

  it('široký most má tři dílky, střední celý a z krajních třetinu až polovinu', () => {
    const w = make(3);
    span(w, 'velky');
    expect(w.viaducts[0]).toMatchObject({ x: 4, y: 7, len: 10 });
    expect([6, 7, 8, 9, 10].map((y) => w.viaductAt(9, y) !== null)).toEqual([false, true, true, true, false]);
    const side = rules.spans.velky!.half - 0.5;
    expect(side).toBeGreaterThan(1 / 3);
    expect(side).toBeLessThanOrEqual(0.5);
    // jednotka na krajním dílku stojí na mostovce, ne vedle ní
    expect(visit(w, 9, 7, true)).toBe(true);
    expect(Math.abs(w.units[0]!.y - 8.5)).toBeLessThan(rules.spans.velky!.half - 0.1);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(4.5, 9);
  });

  it('odmítne rovinu, kopec, překážku i křížení a za stavbu zaplatí', () => {
    expect(span(custom(18, () => 3, {}), 'lavka')).toMatch(/není co přemostit/);
    expect(span(custom(18, (x) => (x < 5 || x > 13 ? 4 : x === 9 ? 6 : 2)), 'kamenny')).toMatch(/kopec/);
    expect(span(make(3, { structures: [{ type: 'house', x: 9, y: 8 }] }), 'kamenny')).toMatch(/něco stojí/);
    const w = make(3);
    span(w, 'kamenny');
    expect(span(w, 'velky', 7)).toMatch(/jeden most/);
    w.stock = { wood: 0, stone: 100 };
    w.apply({ type: 'span', kind: 'kamenny', x0: 2, y0: 4, x1: 16, y1: 4, free: false });
    expect(w.stock.stone).toBe(100 - spanCost(rules.spans.kamenny!, 10, 1)[0]![1]);
    w.apply({ type: 'span', kind: 'velky', x0: 2, y0: 12, x1: 16, y1: 12, free: false });
    expect(w.viaducts.length).toBe(2);
  });

  it('terén pod mostem se smí měnit jen tak, aby most držel', () => {
    const w = make(3);
    span(w, 'povozy');
    const h = (x: number, y = 8): number => w.levels[y * 19 + x]!;
    w.apply({ type: 'raise', verts: [8 * 19 + 9], delta: 2 });
    expect(h(9)).toBe(8);
    w.apply({ type: 'raise', verts: [8 * 19 + 9], delta: 2 });
    w.apply({ type: 'raise', verts: [8 * 19 + 7], delta: -1 });
    w.apply({ type: 'raise', verts: [8 * 19 + 4], delta: -1 });
    expect([h(9), h(7), h(4)]).toEqual([8, 6, 9]);
    expect(w.events.at(-1)!.text).toMatch(/drží most/);
  });
});

describe('chůze po mostě a pod ním', () => {
  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s převede jednotku ve výšce břehu na druhou stranu', (kind) => {
    const w = custom(18, (x) => (x === 6 || x === 7 ? 6 : 9), { units: worker, water: [{ x: 5, y: 1, w: 3, h: 16, level: 8 }] });
    expect(visit(w, 15, 8)).toBe(false);
    expect(span(w, kind)).toBeUndefined();
    let low = Infinity;
    w.apply({ type: 'move', unit: 1, x: 15, y: 8 });
    run(w, 20, () => { low = Math.min(low, w.unitHeight(w.units[0]!)); });
    expect(Math.floor(w.units[0]!.x)).toBe(15);
    expect(w.units[0]!.up).toBe(false);
    expect(low).toBeGreaterThan(4.4);
    expect(visit(w, 6, 8, true)).toBe(true);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(4.5, 9);
  });

  it('pod vysokým mostem se dá projít mezi pilíři, skrz pilíř ne', () => {
    for (const kind of ['povozy', 'kamenny']) {
      const w = custom(18, valley(3), { units: [{ kind: 'worker', x: 8, y: 13 }] });
      span(w, kind);
      const u = w.units[0]!;
      const rule = rules.spans[kind]!;
      const piers = allPiers(rule, w.viaducts[0]!);
      w.apply({ type: 'move', unit: 1, x: 8, y: 3 });
      run(w, 25, () => {
        if (Math.floor(u.y) !== 8) return;
        expect(u.up ?? false).toBe(false);
        expect(w.unitHeight(u)).toBeCloseTo(3, 6);
        for (const p of piers) expect(Math.abs(u.x - 4 - p.c)).toBeGreaterThan(p.half);
      });
      expect(Math.floor(u.y)).toBe(3);
    }
  });

  it('padací díl: zvednutý nepustí, s jednotkou se nezvedne, jednotka před ním nespadne', () => {
    for (const kind of ['lavka', 'kamenny', 'velky']) {
      const w = make(3);
      span(w, kind);
      const t = w.tile(9, 8);
      w.apply({ type: 'draw', tile: t, on: true, free: true });
      expect(w.viaducts[0]!.draw).toBe(5);
      expect(visit(w, 9, 8, true)).toBe(true);
      w.apply({ type: 'gate', tile: t, open: false });
      expect(w.viaducts[0]!.open).toBe(true);
      expect(visit(w, 2, 8)).toBe(true);
      w.apply({ type: 'move', unit: 1, x: 13, y: 8, up: true });
      while (w.units[0]!.x < 8.7) w.step();
      w.apply({ type: 'gate', tile: t, open: false });
      expect(w.viaducts[0]!.open).toBe(false);
      run(w, 5);
      expect(w.units[0]!.x).toBeLessThan(9);
      expect(w.unitHeight(w.units[0]!)).toBeCloseTo(4.5, 6);
      expect(visit(w, 13, 8, true)).toBe(false);
      w.apply({ type: 'gate', tile: t, open: true });
      expect(visit(w, 13, 8, true)).toBe(true);
      w.apply({ type: 'draw', tile: w.tile(5, 8), on: false, free: true });
      expect(w.viaducts[0]!.draw).toBe(-1);
    }
  });

  it('most vede i do věže a do otevřené brány', () => {
    const tower = make(3, { structures: [{ type: 'tower', x: 14, y: 8 }] });
    expect(span(tower, 'povozy', 8, 2, 14)).toBeUndefined();
    expect(visit(tower, 14, 8, true)).toBe(true);
    expect(visit(tower, 2, 8)).toBe(true);
    const gate = make(3, { structures: [{ type: 'gate', x: 14, y: 8, dir: 1, size: 1, open: true }, { type: 'wall', x: 14, y: 7 }, { type: 'wall', x: 14, y: 9 }] });
    expect(span(gate, 'povozy', 8, 2, 14)).toBeUndefined();
    expect(visit(gate, 16, 8)).toBe(true);
    gate.apply({ type: 'gate', tile: gate.tile(14, 8), open: false });
    expect(visit(gate, 2, 8)).toBe(false);
  });

  it('zbouraný most jednotku pustí na zem', () => {
    const w = make(3);
    span(w, 'povozy');
    expect(visit(w, 9, 8, true)).toBe(true);
    w.apply({ type: 'erase', tiles: [w.tile(6, 8)] });
    run(w, 1);
    expect(w.viaducts.length).toBe(0);
    expect(w.units[0]!.up).toBe(false);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(3, 9);
  });
});

describe('hradba na mostě', () => {
  const wall = (w: World, tiles: number[], spec: object): void => w.apply({ type: 'build', structure: 'wall', tiles, free: true, spec });

  it('platí pořadí kámen, cihla, dřevo a šířka lávky', () => {
    const ok = (bridge: string, kind: string, thick = 1): boolean => { const w = make(3); span(w, bridge); wall(w, [w.tile(8, 8)], { kind, thick }); return w.structureAt(8, 8) !== null; };
    for (const b of ['kamenny', 'velky']) for (const k of ['kamen', 'cihla', 'drevo']) expect(ok(b, k, 2)).toBe(true);
    for (const b of ['lavka', 'povozy']) { expect(ok(b, 'kamen')).toBe(false); expect(ok(b, 'cihla')).toBe(false); expect(ok(b, 'drevo')).toBe(true); }
    expect(ok('lavka', 'drevo', 2)).toBe(false);
    expect(ok('povozy', 'drevo', 2)).toBe(true);
    const w = make(3);
    span(w, 'kamenny');
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(8, 8)], free: true });
    expect(w.structureAt(8, 8)).toBeNull();
  });

  it('ochoz navazuje na hradbu na břehu, voda pod ním teče a dole se projde', () => {
    const structures: S[] = [{ type: 'tower', x: 2, y: 8 }, { type: 'wall', x: 3, y: 8 }, { type: 'wall', x: 14, y: 8 }];
    const w = custom(18, valley(3), { structures, units: [{ kind: 'worker', x: 2, y: 12 }] });
    w.apply({ type: 'span', kind: 'kamenny', x0: 4, y0: 8, x1: 13, y1: 8, free: true });
    const bed = [...w.water.bed];
    wall(w, Array.from({ length: 10 }, (_, i) => w.tile(i + 4, 8)), { kind: 'kamen', thick: 1, high: 1 });
    // hradba na mostě vodě nepřekáží; změní se jen rameno břehové zdi směrem k mostu
    for (let y = 40; y < 45; y++) for (let x = 20; x < 70; x++) expect(w.water.bed[y * w.water.nx + x]).toBe(bed[y * w.water.nx + x]);
    expect(visit(w, 14, 8, true)).toBe(true);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(5.5, 9);
    // zeď vedle mostu dole se s ním nespojí
    wall(w, [w.tile(8, 9)], { kind: 'kamen' });
    expect(w.wallLinks(8, 9).some(Boolean)).toBe(false);
  });

  it('po velkém mostě vede hradba středem a cesta po stranách, na užším patře už jen hradba', () => {
    const w = make(3);
    span(w, 'velky');
    wall(w, [w.tile(8, 7), w.tile(8, 9)], { kind: 'cihla' });
    expect([w.structureAt(8, 7), w.structureAt(8, 9)]).toEqual([null, null]);
    wall(w, Array.from({ length: 10 }, (_, i) => w.tile(i + 4, 8)), { kind: 'cihla', thick: 2 });
    expect(visit(w, 9, 8, true)).toBe(false);
    expect(visit(w, 15, 9)).toBe(true);
    const high = make(6);
    span(high, 'velky');
    expect(high.hasUp(9, 7)).toBe(false);
    expect(visit(high, 15, 8)).toBe(true);
    wall(high, [high.tile(9, 8)], { kind: 'cihla', thick: 2 });
    expect(high.structureAt(9, 8)?.thick).toBe(2);
    expect(visit(high, 2, 8)).toBe(false);
    // na třípatrovém je nahoře jen lávka a povoz se na ni nevejde
    const top = make(9);
    span(top, 'velky');
    wall(top, [top.tile(9, 8)], { kind: 'cihla', thick: 2 });
    expect(top.structureAt(9, 8)).toBeNull();
    wall(top, [top.tile(9, 8)], { kind: 'cihla', thick: 1 });
    expect(top.structureAt(9, 8)).not.toBeNull();
  });

  it('nejdřív se smaže hradba, potom most; most vezme hradbu s sebou', () => {
    const w = make(3);
    span(w, 'kamenny');
    wall(w, [w.tile(8, 8), w.tile(9, 8)], {});
    w.apply({ type: 'erase', tiles: [w.tile(8, 8)] });
    expect([w.structureAt(8, 8), w.viaducts.length]).toEqual([null, 1]);
    w.apply({ type: 'erase', tiles: [w.tile(8, 8)] });
    expect([w.structureAt(9, 8), w.viaducts.length]).toEqual([null, 0]);
  });
});

describe('mostní věže', () => {
  const tower = (w: World, x: number, high = 0, free = true): void => w.apply({ type: 'bridgeTower', tile: w.tile(x, 8), on: true, high, free });
  const gate = (w: World, x: number, open: boolean): void => w.apply({ type: 'gate', tile: w.tile(x, 8), open });

  it.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: na kraji i uprostřed, zavřená brána nepustí', (kind) => {
    for (const x of [4, 9]) {
      const w = make(3);
      span(w, kind);
      const bed = [...w.water.bed];
      tower(w, x);
      expect(w.viaducts[0]!.towers).toEqual([{ i: x - 4, high: 0, open: true }]);
      // dřevo vodě nepřekáží, pod kamennou věží je zesílený pilíř
      if (rules.spans[kind]!.material === 'wood') expect([...w.water.bed]).toEqual(bed); else expect([...w.water.bed]).not.toEqual(bed);
      expect(visit(w, 15, 8)).toBe(true);
      gate(w, x, false);
      expect(w.viaducts[0]!.towers[0]!.open).toBe(false);
      expect(visit(w, 2, 8)).toBe(false);
      gate(w, x, true);
      expect(visit(w, 2, 8)).toBe(true);
    }
  });

  describe.each(['lavka', 'povozy', 'kamenny', 'velky'])('%s: hradba z břehu', (kind) => {
    /** Kde hradba k věži na začátku mostu přijde a kterým směrem se k ní dotáhne; e je počet čtverců od středu mostu. */
    const side = rules.spans[kind]!.tiles === 3 ? 2 : 1;
    const cases: [string, [number, number][], number][] = [
      ['zboku', [[4, 8 - side], [4, 7 - side]], 2],
      ['z druhé strany', [[4, 8 + side], [4, 9 + side]], 6],
      ['zepředu', [[3, 9 - side], [2, 9 - side]], 0],
      ...(side === 1 ? [['šikmo k nároží', [[3, 7], [3, 6]], 1]] as [string, [number, number][], number][] : []),
    ];
    const built = (tiles: [number, number][], spec = {}): World => {
      const w = make(3);
      span(w, kind);
      w.apply({ type: 'build', structure: 'wall', tiles: tiles.map(([x, y]) => w.tile(x, y)), free: true, spec: { kind: 'kamen', thick: 1, high: 1, ...spec } });
      expect(w.structureAt(...tiles[0]!)?.type).toBe('wall');
      return w;
    };
    it.each(cases)('%s navazuje i s ochozem', (_, tiles, d) => {
      const w = built(tiles);
      const [x, y] = tiles[0]!;
      const next = (t: number): number[] => { const out: number[] = []; w.steps(t, 0.3, (n) => out.push(n)); return out; };
      const [up, inside] = [w.w * w.h + w.tile(x, y), w.w * w.h + w.tile(4, side === 1 ? 8 : y < 8 ? 7 : 9)];
      const size = structuresGeometry(w).getAttribute('position').count;
      expect(bankTower(w, x, y, d)).toBeNull();
      expect(next(up)).not.toContain(inside);
      tower(w, 4);
      expect(bankTower(w, x, y, d)).toBe(w.viaducts[0]);
      expect(next(up)).toContain(inside);
      if (side === 1) expect(next(inside)).toContain(up);
      expect(structuresGeometry(w).getAttribute('position').count).toBeGreaterThan(size);
      // Postupné kreslení dá totéž co nové od začátku.
      const fresh = World.load(JSON.parse(JSON.stringify(w.save())), rules);
      expect(structuresGeometry(fresh).getAttribute('position').array).toEqual(structuresGeometry(w).getAttribute('position').array);
      expect([...fresh.water.bed]).toEqual([...w.water.bed]);
      // Zeď přes cestu úzkého mostu dělníka na most nepustí, jinak se věží vyjde na ochoz a zase dolů.
      if (d !== 0 || side === 2) {
        expect(visit(w, 4, 8, true)).toBe(true);
        expect(visit(w, x, y, true)).toBe(true);
        expect(visit(w, 1, 8)).toBe(true);
      }
      w.apply({ type: 'bridgeTower', tile: w.tile(4, 8), on: false, high: 0, free: true });
      expect(bankTower(w, x, y, d)).toBeNull();
      expect(structuresGeometry(w).getAttribute('position').count).toBe(size);
    });
    it('nízká hradba pod mostem dojde jen k pilíři kamenného mostu a dveře do věže nemá', () => {
      const w = make(6);
      if (span(w, kind) !== undefined) return;
      w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(8, 8 - side)], free: true, spec: { kind: 'kamen', thick: 1, high: 0 } });
      tower(w, 8);
      expect(w.viaducts[0]!.towers).toHaveLength(1);
      expect(bankTower(w, 8, 8 - side, 2) !== null).toBe(rules.spans[kind]!.material === 'stone');
      expect(bankDoor(w, 8, 8 - side, 2)).toBe(false);
    });
  });

  it('mezera mezi břehovou hradbou a věží širokého mostu je utěsněná', () => {
    const w = make(3);
    span(w, 'velky');
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(4, 6), w.tile(4, 5)], free: true, spec: { kind: 'kamen', thick: 1, high: 1 } });
    const at = (z: number): number => w.water.bed[w.cellAt(4.5, z)]!;
    const before = at(7.1);
    tower(w, 4);
    for (const z of [6.9, 7.1, 7.3]) expect(at(z), `${z}`).toBeGreaterThan(4.5);
    expect(at(7.1)).toBeGreaterThan(before);
  });

  it('brána se nezavře na jednotce a jednotka před zavřenou zastaví', () => {
    const w = make(3);
    span(w, 'velky');
    tower(w, 9);
    expect(visit(w, 9, 8, true)).toBe(true);
    gate(w, 9, false);
    expect(w.viaducts[0]!.towers[0]!.open).toBe(true);
    expect(visit(w, 2, 8)).toBe(true);
    w.apply({ type: 'move', unit: 1, x: 13, y: 8, up: true });
    while (w.units[0]!.x < 8.4) w.step();
    gate(w, 9, false);
    run(w, 5);
    expect(w.units[0]!.x).toBeLessThan(9);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(4.5, 6);
  });

  it('má dvě výšky, stojí peníze, nesnese se s padacím dílem a maže se před mostem', () => {
    const w = make(3);
    span(w, 'kamenny');
    w.stock = { wood: 0, stone: 25 };
    tower(w, 6, 0, false);
    expect(w.stock.stone).toBe(25 - bridgeTowerCost(rules.spans.kamenny!, 0)[0]![1]);
    tower(w, 6, 1, false);
    expect(w.viaducts[0]!.towers[0]!.high).toBe(0);
    tower(w, 6, 1);
    expect(w.viaducts[0]!.towers).toEqual([{ i: 2, high: 1, open: true }]);
    w.apply({ type: 'draw', tile: w.tile(6, 8), on: true, free: true });
    expect(w.viaducts[0]!.draw).toBe(-1);
    w.apply({ type: 'draw', tile: w.tile(8, 8), on: true, free: true });
    tower(w, 8);
    expect(w.viaducts[0]!.towers.length).toBe(1);
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(6, 8)], free: true });
    expect(w.structureAt(6, 8)).toBeNull();
    w.apply({ type: 'erase', tiles: [w.tile(6, 8)] });
    expect([w.viaducts.length, w.viaducts[0]!.towers.length]).toEqual([1, 0]);
    w.apply({ type: 'erase', tiles: [w.tile(6, 8)] });
    expect(w.viaducts.length).toBe(0);
    tower(w, 2);
    expect(w.events.at(-1)!.text).toMatch(/patří na most/);
  });

  it('z věže se vyjde na ochoz hradby na mostě, i když je brána zavřená z druhé strany', () => {
    const w = make(3);
    span(w, 'kamenny');
    tower(w, 6);
    w.apply({ type: 'build', structure: 'wall', tiles: [7, 8, 9].map((x) => w.tile(x, 8)), free: true, spec: { kind: 'cihla' } });
    expect(visit(w, 9, 8, true)).toBe(true);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(5.5, 9);
    gate(w, 6, false);
    expect(visit(w, 2, 8)).toBe(false);
    gate(w, 6, true);
    expect(visit(w, 2, 8)).toBe(true);
  });
});

describe('starší uložené mosty', () => {
  it('dvoudílkový velký most se rozšíří a hradba zůstane na místě uprostřed', () => {
    const old = { kind: 'velky', dir: 0, x: 4, y: 8, len: 10, ha: 4.5, hb: 4.5, draw: -1, open: true } as unknown as Viaduct;
    const structures: S[] = Array.from({ length: 10 }, (_, i) => ({ type: 'wall', x: i + 4, y: 8, kind: 'cihla', thick: 2 }));
    const w = make(3, { bridges: [old], structures });
    expect(w.viaducts).toMatchObject([{ y: 7, tiers: 1, towers: [] }]);
    expect(w.structures.filter(Boolean).length).toBe(10);
    expect(w.structureAt(9, 8)?.kind).toBe('cihla');
    // bez hradby se rozšíří na druhou stranu; podruhé už se nic nemění
    const bare = make(3, { bridges: [old] });
    expect(bare.viaducts[0]!.y).toBe(8);
    expect(World.load(JSON.parse(JSON.stringify(bare.save())), rules).viaducts).toEqual(bare.viaducts);
  });
});

describe('voda pod mostem', () => {
  const river = (kind: string | null): World => {
    const w = custom(18, valley(3), { sources: [{ x: 9, y: 3, rate: 2 }] });
    if (kind) expect(span(w, kind)).toBeUndefined();
    run(w, 40);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
    return w;
  };
  it('dřevěné kůly nepřekážejí, kamenné pilíře vodu vzdují, ale nezastaví', () => {
    const above = (w: World): number => { let v = 0; for (let y = 5; y < 8; y++) for (let x = 5; x < 13; x++) v += w.depthAt(x + 0.5, y + 0.5); return v; };
    const free = river(null);
    expect([...river('povozy').water.depth]).toEqual([...free.water.depth]);
    const stone = river('kamenny');
    expect(above(stone)).toBeGreaterThan(above(free));
    expect(stone.water.drained).toBeGreaterThan(free.water.drained * 0.5);
  });
  it('most přes jediný dílek příkop neucpe', () => {
    // příkop s kolmými stěnami, které drží hradby
    const structures: S[] = Array.from({ length: 14 }, (_, k) => [8, 10].map((x) => ({ type: 'wall' as const, x, y: k + 2, thick: 0 }))).flat();
    const w = custom(18, (x) => (x === 9 || x === 10 ? 2 : 5), { structures });
    expect(span(w, 'kamenny', 8, 9, 9)).toBeUndefined();
    expect(w.viaducts[0]).toMatchObject({ x: 9, len: 1, ha: 2.5, hb: 2.5 });
    const row = [...w.water.bed].slice(42 * w.water.nx + 45, 42 * w.water.nx + 50);
    expect(row).toEqual([2.5, 1, 1, 1, 2.5]);
  });
});

describe('vodní brána', () => {
  // koryto široké tři dílky přehrazené zdí, uprostřed brána, propustek, nebo nic
  const dam = (mid: Partial<S>, high = 1): World => custom(18, (x, y) => (x >= 8 && x <= 11 && y >= 3 ? 2 : 6), {
    structures: [...[7, 8, 10, 11].map((x) => ({ type: 'wall' as const, x, y: 9, high, kind: 'kamen' })), { type: 'wall', x: 9, y: 9, high, kind: 'kamen', ...mid }],
    water: [{ x: 8, y: 3, w: 3, h: 6, level: 3.6 }],
  });
  const through = (w: World, seconds: number): number => { const v = w.water.volume(); run(w, seconds); let below = w.water.drained; for (let y = 48; y < 85; y++) for (let x = 35; x < 60; x++) below += w.water.depth[y * w.water.nx + x]! * 0.04; expect(w.water.volume() + w.water.drained - w.water.fromSea).toBeCloseTo(v, 6); return below; };
  it.each(['kamen', 'cihla', 'drevo'])('%s: zavřená prosakuje jen málo proti propustku, otevřená pustí víc', (kind) => {
    const wall = through(dam({}), 10);
    const pipe = through(dam({ culvert: true, kind }), 10);
    const shut = through(dam({ type: 'gate', size: 3, dir: 0, kind }), 10);
    const open = through(dam({ type: 'gate', size: 3, dir: 0, kind, open: true }), 10);
    expect(wall).toBeLessThan(1e-9);
    expect(shut / pipe).toBeGreaterThan(0.08);
    expect(shut / pipe).toBeLessThan(0.3);
    expect(open).toBeGreaterThan(pipe * 2);
  });
  it('dvoudílková zavřená prosakuje jako úzká, otevřená pustí víc než úzká', () => {
    // koryto široké čtyři dílky, pro obě brány stejné
    const wide = (parts: Partial<S>[]): World => custom(18, (x, y) => (x >= 7 && x <= 11 && y >= 3 ? 2 : 6), {
      structures: [6, 7, 10, 11].map((x): S => ({ type: 'wall', x, y: 9 })).concat(parts.map((p) => ({ type: 'wall', x: 8, y: 9, ...p }))),
      water: [{ x: 7, y: 3, w: 4, h: 6, level: 3.6 }],
    });
    const narrow = (open: boolean): World => wide([{ type: 'gate', size: 3, dir: 0, open }, { x: 9 }]);
    const double = (open: boolean): World => wide([{ type: 'gate', size: 4, dir: 0, open }]);
    const d = double(false);
    expect([8, 9].map((x) => d.structureAt(x, 9)?.type)).toEqual(['gate', 'gate']);
    const leak = through(d, 10) / through(narrow(false), 10);
    expect(leak).toBeGreaterThan(0.7);
    expect(leak).toBeLessThan(1.4);
    expect(through(double(true), 4)).toBeGreaterThan(through(narrow(true), 4) * 1.4);
  });
  it('dvoudílková se otevírá celá z kteréhokoli čtverce a projde se oběma', () => {
    for (const dir of [0, 1]) {
      const at = (a: number, b: number): [number, number] => (dir === 0 ? [a, b] : [b, a]);
      const w = custom(16, () => 2, { units: [{ kind: 'worker', x: at(8, 12)[0], y: at(8, 12)[1] }] });
      w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 14 }, (_, i) => w.tile(...at(i + 1, 8))), free: true, spec: { thick: 1 } });
      w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(...at(8, 8))], free: true, spec: { size: 4 } });
      expect([7, 8, 9, 10].map((a) => w.structureAt(...at(a, 8))?.type)).toEqual(['wall', 'gate', 'gate', 'wall']);
      expect(visit(w, ...at(8, 4))).toBe(false);
      w.apply({ type: 'gate', tile: w.tile(...at(9, 8)), open: true });
      expect([8, 9].map((a) => w.structureAt(...at(a, 8))!.open)).toEqual([true, true]);
      expect(visit(w, ...at(8, 8))).toBe(true);
      expect(visit(w, ...at(9, 4))).toBe(true);
      expect(visit(w, ...at(9, 8))).toBe(true);
      w.apply({ type: 'gate', tile: w.tile(...at(8, 8)), open: false });
      expect(w.structureAt(...at(8, 8))!.open).toBe(true);
      expect(structuresGeometry(w).getAttribute('position').count).toBeGreaterThan(0);
    }
  });
  it('přeruší ochoz a projde se jí jen otevřenou', () => {
    const structures: S[] = [{ type: 'tower', x: 5, y: 8 }, ...[1, 2, 3, 4, 6, 7, 9, 10, 11, 12, 13, 14].map((x) => ({ type: 'wall' as const, x, y: 8 })), { type: 'gate', x: 8, y: 8, size: 3, dir: 0, open: true }];
    const w = custom(16, () => 2, { structures, units: [{ kind: 'worker', x: 8, y: 12 }] });
    expect(visit(w, 7, 8, true)).toBe(true);
    expect(visit(w, 9, 8, true)).toBe(false);
    expect(visit(w, 8, 4)).toBe(true);
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
    expect(visit(w, 8, 12)).toBe(false);
  });
});

describe('závěs horního padacího mostu', () => {
  const build = (left: Partial<S>, right: Partial<S>): boolean => {
    const w = custom(16, () => 0, { structures: [{ type: 'wall', x: 4, y: 8, ...left }, { type: 'wall', x: 6, y: 8, ...right }] });
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(5, 8)], free: true, spec: { size: 1 } });
    return w.structureAt(5, 8) !== null;
  };
  it('chce aspoň na jedné straně věž, bránu nebo vyšší hradbu', () => {
    expect(build({}, {})).toBe(false);
    expect(build({ high: 0 }, { high: 0 })).toBe(false);
    expect(build({ high: 0 }, { high: 1 })).toBe(true);
    expect(build({ type: 'tower' }, {})).toBe(true);
    expect(build({}, { type: 'gate', size: 1, dir: 1 })).toBe(true);
  });
  it('spadne, když se vyšší hradba sníží', () => {
    const w = custom(16, () => 0, { structures: [{ type: 'wall', x: 4, y: 8, high: 0 }, { type: 'bridge', x: 5, y: 8, size: 1, dir: 0, open: true }, { type: 'wall', x: 6, y: 8, high: 1 }] });
    expect(w.structureAt(5, 8)?.type).toBe('bridge');
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(6, 8)], free: true, spec: { high: 0 } });
    expect(w.structureAt(5, 8)).toBeNull();
    expect(w.events.at(-1)!.text).toMatch(/spadl/);
  });
});

describe('ukládání a modely mostů', () => {
  it('ukázková mapa přežije uložení i převod na mapu a je celá funkční', () => {
    const map = loadMap('mosty');
    const w = new World(map, rules);
    expect(w.viaducts.length).toBe(5);
    for (const v of w.viaducts) {
      // stejný most by hra postavila sama
      const bare = new World({ ...map, bridges: [], structures: [] }, rules);
      const mid = v.y + (rules.spans[v.kind]!.tiles - 1) / 2;
      const p = planSpan(bare, rules, v.kind, v.x - 1, mid, v.x + v.len, mid);
      expect(p.problem).toBeNull();
      expect({ ...p.span!, draw: v.draw, towers: v.towers }).toEqual(v);
    }
    w.apply({ type: 'gate', tile: w.tile(w.viaducts[1]!.x + 4, w.viaducts[1]!.y), open: false });
    for (const o of [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)]) {
      expect(o.viaducts).toEqual(w.viaducts);
      expect(o.structures.filter(Boolean).length).toBe(w.structures.filter(Boolean).length);
      expect([...o.water.bed]).toEqual([...w.water.bed]);
    }
  });

  it('modely mají platné souřadnice, vejdou se do svých dílků a po změně se překreslí', () => {
    for (const depth of [1, 3, 5, 9]) for (const kind of Object.keys(rules.spans)) {
      const w = make(depth);
      if (span(w, kind)) { expect(depth).toBeGreaterThan(3); continue; }
      const v = w.viaducts[0]!;
      const reach = rules.spans[kind]!.tiles === 3 ? 1.1 : 0.62;
      const look = (): Float32Array => {
        const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
        expect(p.length).toBeGreaterThan(0);
        for (let i = 0; i < p.length; i += 3) {
          if (!(p[i]! > 3.7 && p[i]! < 14.3 && Math.abs(p[i + 2]! - 8.5) < reach && p[i + 1]! > 4 - depth / 2 && p[i + 1]! < 9 && Number.isFinite(p[i + 1]))) throw new Error(`${kind} ${depth}: ${p.slice(i, i + 3)}`);
        }
        return p;
      };
      const plain = look().length;
      for (const high of [0, 1]) {
        w.apply({ type: 'bridgeTower', tile: w.tile(v.x + 2, 8), on: true, high, free: true });
        const open = look();
        w.apply({ type: 'gate', tile: w.tile(v.x + 2, 8), open: false });
        expect([...look()]).not.toEqual([...open]);
        w.apply({ type: 'gate', tile: w.tile(v.x + 2, 8), open: true });
      }
      w.apply({ type: 'draw', tile: w.tile(v.x + 5, v.y), on: true, free: true });
      const open = look();
      expect(open.length).not.toBe(plain);
      w.apply({ type: 'gate', tile: w.tile(v.x + 5, v.y), open: false });
      expect([...look()]).not.toEqual([...open]);
    }
  });
});
