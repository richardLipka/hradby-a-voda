import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { spanOf } from '../src/sim/bridges';
import { crest, DOOR_AUTO, DOOR_NONE, groundDoor, towerTop } from '../src/sim/walls';
import { type MapFile, World } from '../src/sim/world';
import { custom, rules, run } from './helpers';

type S = NonNullable<MapFile['structures']>[number];
const visit = (w: World, x: number, y: number, up = false, seconds = 40): boolean => {
  const u = w.units[0]!;
  w.apply({ type: 'move', unit: u.id, x, y, up });
  run(w, seconds);
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};
/** Příkop přes celou mapu: břeh 4, dno 0, svahy v řadách 7 a 9, dno v řadě 8. */
const ditch = (_x: number, y: number): number => (y === 8 || y === 9 ? 0 : 4);
const worker = [{ kind: 'worker', x: 8, y: 4 }];
const bridge = (o: Partial<S> = {}): S => ({ type: 'bridge', x: 8, y: 8, size: 0, dir: 1, open: true, ...o });

describe('padací most ve výšce terénu', () => {
  it('převede jednotku přes příkop i vodu jen spuštěný', () => {
    for (const water of [[], [{ x: 1, y: 7, w: 14, h: 3, level: 3 }]]) {
      const w = custom(16, ditch, { units: worker, water });
      expect(visit(w, 8, 12)).toBe(false);
      w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(8, 8)], free: true, spec: { size: 0 } });
      expect(w.structureAt(8, 8)).toMatchObject({ type: 'bridge', dir: 1, open: true });
      expect(visit(w, 8, 8)).toBe(true);
      expect(w.unitHeight(w.units[0]!)).toBeCloseTo(2, 6);
      expect(visit(w, 8, 12)).toBe(true);
      w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
      expect(visit(w, 8, 4)).toBe(false);
      expect(Math.floor(w.units[0]!.y)).toBeGreaterThan(8);
    }
  });

  it('jednotka jde celou cestu ve výšce břehu, nikdy ne dnem', () => {
    const w = custom(16, ditch, { units: worker, structures: [bridge()] });
    w.apply({ type: 'move', unit: 1, x: 8, y: 12 });
    let low = Infinity;
    for (let i = 0; i < 1200; i++) { w.step(); low = Math.min(low, w.unitHeight(w.units[0]!)); }
    expect(Math.floor(w.units[0]!.y)).toBe(12);
    expect(low).toBeGreaterThan(1.95);
  });

  it('nemění dno ani proud vody', () => {
    const make = (structures: S[]): World => custom(16, ditch, { structures, sources: [{ x: 3, y: 8, rate: 1 }], water: [{ x: 1, y: 8, w: 5, h: 1, level: 2 }] });
    const [a, b] = [make([]), make([bridge()])];
    run(a, 6); run(b, 6);
    expect([...b.water.bed]).toEqual([...a.water.bed]);
    expect([...b.water.depth]).toEqual([...a.water.depth]);
  });

  it('když se zvedne před jednotkou, ta do příkopu nespadne; s jednotkou na mostě se nezvedne', () => {
    const w = custom(16, ditch, { units: worker, structures: [bridge()] });
    w.apply({ type: 'move', unit: 1, x: 8, y: 12 });
    while (w.units[0]!.y < 7.3) w.step();
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
    run(w, 10);
    expect(w.units[0]!.y).toBeLessThan(8);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(2, 6);
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: true });
    expect(visit(w, 8, 8)).toBe(true);
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
    expect(w.structureAt(8, 8)!.open).toBe(true);
  });

  it('vede do brány v zdi, která drží břeh', () => {
    // svah 7 drží zeď s bránou, most přes jediný čtverec 8 na druhý břeh
    const level = (_x: number, y: number): number => (y === 8 ? 0 : 4);
    const structures: S[] = [...Array.from({ length: 14 }, (_, k) => ({ type: 'wall' as const, x: k + 1, y: 7 })).filter((s) => s.x !== 8), { type: 'gate', x: 8, y: 7, size: 1, open: true }];
    const w = custom(16, level, { units: worker, structures });
    expect(visit(w, 8, 12)).toBe(false);
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(8, 8)], free: true, spec: { size: 0 } });
    expect(w.structureAt(8, 8)!.dir).toBe(1);
    expect(visit(w, 8, 12)).toBe(true);
    w.apply({ type: 'gate', tile: w.tile(8, 7), open: false });
    expect(visit(w, 8, 4)).toBe(false);
  });

  it('věž si k mostu sama otočí vchod', () => {
    const w = custom(16, ditch, { units: [{ kind: 'worker', x: 8, y: 12 }], structures: [{ type: 'tower', x: 8, y: 7, round: false }, bridge()] });
    expect(groundDoor(w, 8, 7)).toEqual({ x: 8, y: 7, d: 2 });
    expect(visit(w, 8, 7, true)).toBe(true);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(towerTop(w, 8, 7), 9);
  });
});

describe('padací most ve výšce ochozu', () => {
  const base: S[] = [{ type: 'tower', x: 4, y: 8 }, { type: 'wall', x: 6, y: 8 }, { type: 'wall', x: 7, y: 8 }];
  const at = (o: Partial<S> = {}): S => bridge({ x: 5, size: 1, dir: 0, ...o });

  it.each([0, 1, 2])('spojí věž velikosti %i s hradbou a dole nechá průchod', (size) => {
    for (const round of [true, false]) {
      const structures: S[] = [size === 2 ? { type: 'tower', x: 3, y: 7, size, round } : { type: 'tower', x: 4, y: 8, size, round }, ...base.slice(1)];
      const w = custom(16, () => 0, { structures, units: [{ kind: 'worker', x: 4, y: 12 }] });
      expect(visit(w, 7, 8, true)).toBe(false);
      w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(5, 8)], free: true, spec: { size: 1 } });
      expect(w.structureAt(5, 8)).toMatchObject({ type: 'bridge', size: 1, dir: 0 });
      expect(visit(w, 5, 8, true)).toBe(true);
      expect(w.unitHeight(w.units[0]!)).toBeCloseTo(1, 9);
      expect(visit(w, 7, 8, true)).toBe(true);
      expect(visit(w, 5, 5)).toBe(true);
      expect(visit(w, 5, 8, false)).toBe(true); // pod mostem
      w.apply({ type: 'gate', tile: w.tile(5, 8), open: false });
      expect(visit(w, 7, 8, true)).toBe(false);
    }
  });

  it('potřebuje oporu z obou stran a bez ní spadne', () => {
    const w = custom(16, () => 0, { structures: base.slice(1), units: worker });
    const build = (): void => w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(5, 8)], free: true, spec: { size: 1 } });
    build();
    expect(w.structureAt(5, 8)).toBeNull();
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(4, 8)], free: true });
    build();
    expect(w.structureAt(5, 8)?.type).toBe('bridge');
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(6, 8)], free: true, spec: { kind: 'cihla' } });
    expect(w.structureAt(5, 8)?.type).toBe('bridge'); // přestavba na jiný ochoz nevadí
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(6, 8)], free: true, spec: { thick: 0 } });
    expect(w.structureAt(5, 8)).toBeNull();
  });

  it('dvě samostatné věže spojí ve výšce hradby', () => {
    const w = custom(16, () => 0, { structures: [base[0]!, at(), { type: 'tower', x: 6, y: 8 }], units: [{ kind: 'worker', x: 4, y: 12 }] });
    expect(spanOf(w, 5, 8, 1, 0)!.a.h).toBeCloseTo(1, 9);
    expect(visit(w, 6, 8, true)).toBe(true);
  });

  it('kdo stojí na zmizelém mostě, je na zemi', () => {
    const w = custom(16, () => 0, { structures: [...base, at()], units: [{ kind: 'worker', x: 4, y: 12 }] });
    expect(visit(w, 5, 8, true)).toBe(true);
    w.apply({ type: 'erase', tiles: [w.tile(5, 8)] });
    run(w, 1);
    expect(w.units[0]!.up).toBe(false);
  });
});

describe('tvar a vchod věže', () => {
  it('ruční vchod platí na každé straně, zastavěný zmizí a žádný znamená žádný', () => {
    for (const size of [0, 2]) {
      const w = custom(16, () => 0, { structures: [{ type: 'tower', x: 8, y: 8, size }] });
      const seen = new Set<string>();
      for (let door = 0; door < (size === 2 ? 8 : 4); door++) {
        w.apply({ type: 'tower', tile: w.tile(8, 8), door, free: true });
        const p = groundDoor(w, 8, 8)!;
        expect(p.d).toBe((door % 4) * 2);
        seen.add(`${p.x},${p.y},${p.d}`);
      }
      expect(seen.size).toBe(size === 2 ? 8 : 4);
      w.apply({ type: 'tower', tile: w.tile(8, 8), door: 2, free: true });
      w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(7, 8)], free: true });
      expect(groundDoor(w, 8, 8)).toBeNull();
      w.apply({ type: 'tower', tile: w.tile(8, 8), door: DOOR_AUTO, free: true });
      expect(groundDoor(w, 8, 8)).not.toBeNull();
      w.apply({ type: 'tower', tile: w.tile(8, 8), door: DOOR_NONE, free: true });
      expect(groundDoor(w, 8, 8)).toBeNull();
    }
  });

  it('oba tvary všech velikostí těsní s hradbou ze všech stran, i šikmo', () => {
    for (const kind of ['kamen', 'cihla', 'drevo']) for (const size of [0, 1, 2]) for (const round of [true, false]) {
      const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 4 : 0), {
        structures: [...Array.from({ length: 14 }, (_, k) => ({ type: 'wall' as const, x: k + 1, y: 8, kind })), { type: 'tower', x: 7, y: 8, size, round, kind }],
        water: [{ x: 1, y: 1, w: 14, h: 7, level: 0.8 }],
      });
      run(w, 3);
      let behind = 0;
      for (let y = 10; y < 15; y++) for (let x = 1; x < 15; x++) behind += w.depthAt(x + 0.5, y + 0.5);
      expect(behind, `${kind} ${size} ${round}`).toBe(0);
    }
  });

  it('tvar, vchod i most přežijí uložení a starší věže si nechají podobu', () => {
    const w = custom(16, ditch, { structures: [{ type: 'tower', x: 3, y: 3, size: 2 }, { type: 'tower', x: 8, y: 3 }, bridge()] });
    expect([w.structureAt(3, 3)!.round, w.structureAt(8, 3)!.round, w.structureAt(3, 3)!.door]).toEqual([false, true, DOOR_AUTO]);
    w.apply({ type: 'tower', tile: w.tile(4, 4), round: true, door: 6, free: true });
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false });
    const a = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    const b = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules);
    for (const o of [a, b]) {
      for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4]] as const) expect(o.structureAt(x, y)).toMatchObject({ round: true, door: 6 });
      expect(o.structureAt(8, 8)).toMatchObject({ type: 'bridge', size: 0, dir: 1, open: false });
    }
  });

  it('modely mostů a věží mají platné souřadnice a po změně se překreslí', () => {
    const w = custom(16, ditch, { structures: [{ type: 'tower', x: 3, y: 3, size: 2 }, bridge(), { type: 'tower', x: 6, y: 12 }, bridge({ x: 7, y: 12, size: 1, dir: 0 }), { type: 'wall', x: 8, y: 12 }] });
    let last = -1;
    const look = (): void => {
      const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
      expect(p.every(Number.isFinite)).toBe(true);
      const sum = p.reduce((a, v, i) => a + v * ((i % 7) + 1), 0);
      expect(sum).not.toBe(last);
      last = sum;
    };
    look();
    w.apply({ type: 'gate', tile: w.tile(8, 8), open: false }); look();
    w.apply({ type: 'gate', tile: w.tile(7, 12), open: false }); look();
    w.apply({ type: 'tower', tile: w.tile(3, 3), round: true, free: true }); look();
    w.apply({ type: 'tower', tile: w.tile(3, 3), door: 3, free: true }); look();
    expect(crest(w, 8, 12, 0, 0)).toBeCloseTo(2, 9);
  });
});

describe('výška mostu podle okolí', () => {
  const auto = (w: World, x: number, y: number): void => w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(x, y)], free: true, spec: { auto: true } });
  it('před bránou přes příkop leží na zemi a vede do průjezdu, i u brány s věžemi', () => {
    for (const size of [1, 2]) {
      const w = custom(16, ditch, { units: worker, structures: [{ type: 'gate', x: 8, y: 7, size, dir: 0, kind: 'kamen', open: true } as S] });
      w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(8, 8)], free: true, spec: { size: 1 } });
      expect(w.structureAt(8, 8)).toBeNull();
      expect(w.events.at(-1)!.text).toContain('Na zemi by tu most stát mohl');
      auto(w, 8, 8);
      expect(w.structureAt(8, 8)).toMatchObject({ type: 'bridge', size: 0, dir: 1 });
      expect(visit(w, 8, 12)).toBe(true);
    }
  });
  it('mezi ochozy a k bráně nad rovinou leží nahoře, na volném břehu na zemi', () => {
    const wall = (x: number, y: number): S => ({ type: 'wall', x, y, kind: 'kamen', thick: 1, high: 1 } as S);
    const w = custom(16, () => 2, { structures: [wall(5, 5), { type: 'tower', x: 7, y: 5, kind: 'kamen' } as S] });
    auto(w, 6, 5);
    expect(w.structureAt(6, 5)).toMatchObject({ type: 'bridge', size: 1, dir: 0 });
    const v = custom(16, ditch);
    auto(v, 8, 8);
    expect(v.structureAt(8, 8)).toMatchObject({ type: 'bridge', size: 0, dir: 1 });
  });
});
