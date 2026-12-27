import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { validateWalls } from '../src/sim/rules';
import { crest, footprint, groundDoor, hasWalk, walkHeight } from '../src/sim/walls';
import { type MapFile, World } from '../src/sim/world';
import { straighten } from '../src/ui/tools';
import { custom, rules, run, world } from './helpers';

type S = NonNullable<MapFile['structures']>[number];
const KINDS = Object.keys(rules.walls);
/** Hradba přes celou mapu 16×16 v řadě y = 8; na x = 8 může být něco jiného. */
const across = (o: Partial<S>, middle?: Partial<S>): S[] => Array.from({ length: 14 }, (_, k) => ({ type: 'wall' as const, x: k + 1, y: 8, ...o, ...(k === 7 ? middle : {}) }));
const go = (w: World, x: number, y: number, up = false): boolean => {
  w.apply({ type: 'move', unit: w.units[0]!.id, x, y, up });
  run(w, 40);
  const u = w.units[0]!;
  return Math.floor(u.x) === x && Math.floor(u.y) === y && (u.up ?? false) === up;
};
const worker = [{ kind: 'worker', x: 8, y: 4 }];

describe('hradby a voda', () => {
  const lake = { water: [{ x: 1, y: 1, w: 14, h: 7, level: 0.8 }] };
  const behind = (w: World): number => { let v = 0; for (let y = 9; y < 15; y++) for (let x = 1; x < 15; x++) v += w.depthAt(x + 0.5, y + 0.5); return v; };

  it.each(KINDS.flatMap((kind) => [0, 1, 2].flatMap((thick) => [0, 1].map((high) => [kind, thick, high] as const))))('%s, tloušťka %i, výška %i: neprosakuje', (kind, thick, high) => {
    const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 4 : 0), { structures: across({ kind, thick, high }), ...lake });
    run(w, 12);
    expect(behind(w)).toBe(0);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-8);
  });

  it.each([0, 1, 2])('šikmá hradba tloušťky %i neprosakuje', (thick) => {
    const w = custom(16, () => 0, { structures: Array.from({ length: 14 }, (_, k) => ({ type: 'wall' as const, x: k + 1, y: k + 1, thick })) });
    for (let i = 0; i < w.water.n; i++) {
      const x = ((i % 80) + 0.5) / 5; const y = (Math.floor(i / 80) + 0.5) / 5;
      if (!w.water.sea[i] && x < y - 0.8 && w.water.bed[i]! < 0.1) w.water.depth[i] = 0.35;
    }
    run(w, 3);
    let leaked = 0;
    for (let i = 0; i < w.water.n; i++) if (!w.water.sea[i] && ((i % 80) + 0.5) / 5 > (Math.floor(i / 80) + 0.5) / 5 + 0.8) leaked += w.water.depth[i]!;
    expect(leaked).toBe(0);
  });

  it.each([0, 1, 2])('propustek v tloušťce %i vodu pustí, jednotku ne', (thick) => {
    const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 4 : 0), { structures: across({ thick }, { culvert: true }), units: worker, ...lake });
    run(w, 10);
    expect(behind(w)).toBeGreaterThan(0.3);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-8);
    expect(w.walkable(8, 8, 9)).toBe(false);
  });

  it('propustek pustí méně než otevřená brána a zavřená brána nepustí nic', () => {
    const flow = (m: Partial<S>): number => {
      const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 4 : 0), { structures: across({ thick: 1 }, m), ...lake });
      run(w, 4);
      return behind(w);
    };
    const pipe = flow({ culvert: true });
    expect(flow({ type: 'gate', size: 1, open: true })).toBeGreaterThan(pipe * 1.5);
    for (const size of [0, 1]) expect(flow({ type: 'gate', size, open: false })).toBe(0);
  });
});

describe('zeď drží schod v terénu', () => {
  const step = (o: Partial<S> = {}): World => custom(16, (_x, y) => (y >= 9 ? 3 : 1), { structures: across(o) });

  it('terén je uříznutý kolmo v půlce čtverce a na obou stranách rovný', () => {
    const w = step();
    for (const x of [3.2, 8.5, 11.9]) {
      for (const y of [8.01, 8.3, 8.49]) expect(w.ground(x, y)).toBeCloseTo(0.5, 9);
      for (const y of [8.51, 8.7, 8.99]) expect(w.ground(x, y)).toBeCloseTo(1.5, 9);
    }
    w.apply({ type: 'erase', tiles: [w.tile(8, 8)] });
    expect(w.ground(8.5, 8.5)).toBeCloseTo(1, 9); // bez zdi je to zase svah
  });

  it('nízká zeď je z nižší strany vysoká o ten schod víc', () => {
    const w = step({ high: 0 });
    expect(walkHeight(w, 8, 8)).toBeCloseTo(1.5 + 0.5, 9); // 3 úrovně nad spodní stranou
  });

  it('terén na hranách čtverců navazuje i v rohu hradby', () => {
    const structures = [...Array.from({ length: 8 }, (_, k) => ({ type: 'wall' as const, x: k + 1, y: 8 })), ...Array.from({ length: 6 }, (_, k) => ({ type: 'wall' as const, x: 8, y: k + 9 }))];
    const w = custom(16, (x, y) => (y >= 9 && x <= 8 ? 4 : 1), { structures });
    for (let i = 1; i < 14; i++) {
      for (const t of [0.1, 0.3, 0.45, 0.55, 0.7, 0.9]) {
        for (let j = 1; j < 15; j++) {
          expect(w.ground(i + 1 - 1e-9, j + t), `svislá hrana ${i + 1},${j + t}`).toBeCloseTo(w.ground(i + 1, j + t), 6);
          expect(w.ground(j + t, i + 1 - 1e-9), `vodorovná hrana ${j + t},${i + 1}`).toBeCloseTo(w.ground(j + t, i + 1), 6);
        }
      }
    }
  });
});

describe('věže a brány', () => {
  it('velká věž a brána zaberou správné čtverce a smažou se celé', () => {
    const w = custom(16, () => 0);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(3, 3)], free: true, spec: { size: 2 } });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(8, 8)], free: true, spec: { size: 2, dir: 1 } });
    expect(w.structures.filter(Boolean)).toHaveLength(7);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(4, 4), w.tile(8, 6)], free: true, spec: { size: 2 } }); // nevejde se
    expect(w.structures.filter(Boolean)).toHaveLength(7);
    w.apply({ type: 'erase', tiles: [w.tile(4, 4), w.tile(8, 9)] });
    expect(w.structures.filter(Boolean)).toHaveLength(0);
  });

  it('brána vložená do hradby převezme její tvar a směr', () => {
    const w = custom(16, () => 0, { structures: Array.from({ length: 9 }, (_, k) => ({ type: 'wall' as const, x: 8, y: k + 3, kind: 'cihla', thick: 2, high: 0 })) });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(8, 7)], free: true, spec: { kind: 'drevo', size: 1 } });
    expect(w.structureAt(8, 7)).toMatchObject({ type: 'gate', kind: 'cihla', thick: 2, high: 0, dir: 1, open: false });
  });

  describe('materiál věží a bran', () => {
    const line = (kind: string, skip: number[] = []): S[] => Array.from({ length: 9 }, (_, k) => ({ type: 'wall' as const, x: k + 3, y: 8, kind })).filter((s) => !skip.includes(s.x));
    const build = (w: World, structure: 'tower' | 'gate' | 'wall', x: number, spec: object): void => w.apply({ type: 'build', structure, tiles: [w.tile(x, 8)], free: true, spec });

    it.each(['tower', 'gate'] as const)('%s ho převezme z hradby, nebo dostane vlastní', (type) => {
      for (const size of [0, 1, 2]) {
        const w = custom(16, () => 0, { structures: line('cihla') });
        build(w, type, 6, { kind: 'drevo', size });
        expect(w.structureAt(6, 8)).toMatchObject({ type, kind: 'cihla', auto: true });
        const o = custom(16, () => 0, { structures: line('cihla') });
        build(o, type, 6, { kind: 'drevo', size, auto: false });
        const all = o.structures.filter((s) => s?.type === type);
        expect(all).toHaveLength(footprint(type, size, 0).length);
        for (const s of all) expect(s).toMatchObject({ kind: 'drevo', auto: false, high: 1 });
        expect(o.wallLinks(10, 8).filter(Boolean)).toHaveLength(2);
      }
    });

    it('po přestavbě hradby se přizpůsobí jen stavba, která materiál přebírá', () => {
      const w = custom(16, () => 0, { structures: line('kamen') });
      build(w, 'tower', 5, {});
      build(w, 'gate', 9, { kind: 'drevo', auto: false });
      build(w, 'wall', 4, { kind: 'cihla' });
      expect(w.structureAt(5, 8)!.kind).toBe('kamen'); // z druhé strany je pořád kámen
      for (const x of [6, 7, 8, 10]) build(w, 'wall', x, { kind: 'cihla' });
      expect(w.structureAt(5, 8)!.kind).toBe('cihla');
      expect(w.structureAt(9, 8)!.kind).toBe('drevo');
    });

    it('samostatná věž se přizpůsobí, až k ní hradba dorazí', () => {
      const w = custom(16, () => 0);
      build(w, 'tower', 8, { size: 2, kind: 'kamen' });
      build(w, 'wall', 7, { kind: 'drevo' });
      expect(w.structures.filter((s) => s?.type === 'tower').map((s) => s!.kind)).toEqual(['drevo', 'drevo', 'drevo', 'drevo']);
    });

    it('hotové stavbě se změní celé, za suroviny, a uloží se', () => {
      const w = custom(16, () => 0, { structures: line('kamen') });
      build(w, 'gate', 7, { size: 2 });
      w.apply({ type: 'gate', tile: w.tile(7, 8), open: true });
      w.stock = { wood: 0, stone: 0 };
      w.apply({ type: 'material', tile: w.tile(6, 8), auto: false, kind: 'drevo', free: false });
      expect(w.structureAt(7, 8)).toMatchObject({ kind: 'kamen', auto: true });
      w.stock = { wood: 500, stone: 0 };
      w.apply({ type: 'material', tile: w.tile(6, 8), auto: false, kind: 'drevo', free: false });
      expect(w.stock.wood).toBeLessThan(500);
      for (const x of [6, 7, 8]) expect(w.structureAt(x, 8)).toMatchObject({ kind: 'drevo', auto: false });
      expect(w.structureAt(7, 8)!.open).toBe(true);
      const a = World.load(JSON.parse(JSON.stringify(w.save())), rules);
      expect([...a.water.bed]).toEqual([...w.water.bed]);
      expect(a.structureAt(7, 8)).toMatchObject({ kind: 'drevo', auto: false });
      a.apply({ type: 'material', tile: a.tile(8, 8), auto: true, free: true });
      for (const x of [6, 7, 8]) expect(a.structureAt(x, 8)).toMatchObject({ kind: 'kamen', auto: true });
    });
  });

  it('Shift srovná řadu do nejbližšího z osmi směrů', () => {
    expect(straighten(5, 5, 11, 6)).toEqual([11, 5]);
    expect(straighten(5, 5, 4, 12)).toEqual([5, 12]);
    expect(straighten(5, 5, 9, 2)).toEqual([9, 1]);
    expect(straighten(5, 5, 5, 5)).toEqual([5, 5]);
  });

  it('postup z nápovědy: srovnaná plošina a zeď po svahu dají kolmou stěnu i v rohu', () => {
    const w = custom(16, () => 1);
    w.apply({ type: 'level', x0: 6, y0: 6, x1: 10, y1: 10, level: 4 });
    const ring: number[] = [];
    for (let i = 5; i <= 10; i++) ring.push(w.tile(i, 5), w.tile(i, 10), w.tile(5, i), w.tile(10, i));
    w.apply({ type: 'build', structure: 'wall', tiles: ring, free: true });
    for (const t of [6.2, 7.5, 9.8]) {
      for (const [a, b] of [[5.49, 5.51], [10.51, 10.49]] as const) {
        expect(w.ground(t, a)).toBeCloseTo(0.5, 9);
        expect(w.ground(t, b)).toBeCloseTo(2, 9);
        expect(w.ground(a, t)).toBeCloseTo(0.5, 9);
        expect(w.ground(b, t)).toBeCloseTo(2, 9);
      }
    }
    // hradba má všude stejnou výšku, i ve všech čtyřech rozích
    for (const t of ring) {
      const [x, y] = [t % w.w, Math.floor(t / w.w)];
      w.wallLinks(x, y).forEach((on, d) => { if (on) for (const k of [0, 0.1, 0.5]) expect(crest(w, x, y, d, k), `rameno ${x},${y},${d}`).toBeCloseTo(2, 9); });
      expect(walkHeight(w, x, y), `ochoz ${x},${y}`).toBeCloseTo(3, 9);
      expect(w.water.bed[w.cellAt(x + 0.5, y + 0.5)], `voda ${x},${y}`).toBeCloseTo(3, 9);
    }
    expect(w.ground(5.3, 5.3)).toBeCloseTo(0.5, 9);
    expect(w.ground(5.7, 5.7)).toBeCloseTo(2, 9);
  });

  it('jednotka projde jen otevřenou branou a na ochoz jen věží', () => {
    for (const size of [0, 1]) {
      const w = custom(16, () => 0, { structures: across({}, { type: 'gate', size }), units: worker });
      expect(go(w, 8, 12)).toBe(false);
      w.apply({ type: 'gate', tile: w.tile(8, 8), open: true });
      expect(go(w, 8, 12)).toBe(true);
    }
    const w = custom(16, () => 0, { structures: across({}), units: worker });
    expect(go(w, 5, 8, true)).toBe(false); // bez věže nahoru nevede cesta
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(8, 8)], free: true });
    expect(groundDoor(w, 8, 8)).toEqual({ x: 8, y: 8, d: 2 });
    w.units[0]!.y = 12.5; // vchod je z jihu
    expect(go(w, 5, 8, true)).toBe(true);
    expect(w.unitHeight(w.units[0]!)).toBeCloseTo(1, 9);
    expect(go(w, 8, 12)).toBe(true);
  });

  it('po tenké zdi se nechodí, přes velkou věž a velkou bránu ano', () => {
    const structures: S[] = [{ type: 'tower', x: 2, y: 7, size: 2 }, { type: 'wall', x: 4, y: 8, thick: 2 }, { type: 'gate', x: 6, y: 8, size: 2, thick: 2 }, { type: 'wall', x: 8, y: 8, thick: 1 }, { type: 'wall', x: 9, y: 8, thick: 0 }];
    const w = custom(16, () => 0, { structures, units: [{ kind: 'worker', x: 3, y: 11 }] });
    expect(go(w, 8, 8, true)).toBe(true);
    expect(hasWalk(w.structureAt(9, 8))).toBe(false);
    expect(go(w, 9, 8, true)).toBe(false);
  });

  it('zbouraný ochoz jednotku vrátí na zem a brána nikoho nepřivře', () => {
    const w = custom(16, () => 0, { structures: [{ type: 'tower', x: 7, y: 8 }, { type: 'wall', x: 8, y: 8 }, { type: 'wall', x: 9, y: 8 }], units: worker });
    expect(go(w, 9, 8, true)).toBe(true);
    w.apply({ type: 'erase', tiles: [w.tile(9, 8)] });
    run(w, 1);
    expect(w.units[0]!.up).toBe(false);
    const g = custom(16, () => 0, { structures: across({}, { type: 'gate', size: 1, open: true }), units: worker });
    expect(go(g, 8, 8)).toBe(true);
    g.apply({ type: 'gate', tile: g.tile(8, 8), open: false });
    expect(g.structureAt(8, 8)!.open).toBe(true);
  });

  it('voda zničí celou velkou věž najednou', () => {
    const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 9 : 0), { structures: [{ type: 'tower', x: 7, y: 7, size: 2 }], water: [{ x: 1, y: 1, w: 14, h: 14, level: 4 }] });
    run(w, 6);
    expect(w.structures.filter((s) => s?.ruined)).toHaveLength(4);
  });
});

describe('pravidla a ukládání', () => {
  it('stará mapa bez podrobností dostane původní kamennou hradbu', () => {
    const w = custom(12, () => 0, { structures: [{ type: 'wall', x: 5, y: 5 }] });
    expect(w.structureAt(5, 5)).toMatchObject({ kind: 'kamen', thick: 1, high: 1, culvert: false });
    expect(w.water.bed[w.cellAt(5.5, 5.5)]).toBeCloseTo(1, 9);
  });

  it('hra i mapa si pamatují všechny volby a vlastní druhy', () => {
    const w = world('hradiste');
    const walls = structuredClone(w.rules.walls);
    walls.hrad = { ...walls.kamen!, name: 'Hrad', heights: [1.5, 3] };
    w.apply({ type: 'wallRules', walls });
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(10, 22)], free: true, spec: { kind: 'hrad' } });
    run(w, 1);
    const a = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    const b = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules);
    for (const o of [a, b]) {
      expect(o.structures.map((s) => s && { ...s, wet: 0 })).toEqual(w.structures.map((s) => s && { ...s, wet: 0 }));
      expect([...o.water.bed]).toEqual([...w.water.bed]);
    }
    delete walls.hrad;
    w.apply({ type: 'wallRules', walls });
    expect(w.structureAt(10, 22)!.kind).toBe(Object.keys(walls)[0]);
  });

  it('chybné druhy se odmítnou', () => {
    const walls = structuredClone(rules.walls);
    walls.drevo!.widths[2] = 0.4; walls.kamen!.heights = [3, 1]; walls.cihla!.color = 'red';
    expect(validateWalls(walls)).toHaveLength(3);
  });

  it('zapamatované modely se po každé změně shodují s čerstvě složenými', () => {
    const w = world('hradiste');
    structuresGeometry(w);
    const near = w.tile(19, 12);
    const steps: (() => void)[] = [
      () => w.apply({ type: 'gate', tile: w.tile(16, 12), open: true }),
      () => w.apply({ type: 'erase', tiles: [w.tile(12, 8)] }),
      () => w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(18, 5)], free: true, spec: { size: 2 } }),
      () => w.apply({ type: 'build', structure: 'wall', tiles: [near, w.tile(20, 13), w.tile(21, 14)], free: true, spec: { thick: 2, high: 0 } }),
      () => w.apply({ type: 'raise', verts: [18, 19, 20, 21].map((x) => 27 * (w.w + 1) + x), delta: 1 }),
      () => w.apply({ type: 'culvert', tile: w.tile(15, 12), on: true }),
      () => { const walls = structuredClone(w.rules.walls); walls.kamen!.widths[1] = 0.32; w.apply({ type: 'wallRules', walls }); },
    ];
    for (const [i, step] of steps.entries()) {
      step();
      const a = structuresGeometry(w);
      const b = structuresGeometry(World.load(JSON.parse(JSON.stringify(w.save())), rules));
      for (const name of ['position', 'color', 'normal']) expect(Buffer.from(a.getAttribute(name).array.buffer).equals(Buffer.from(b.getAttribute(name).array.buffer)), `krok ${i} ${name}`).toBe(true);
    }
  });

  it('modely všech druhů a tvarů mají platné souřadnice a stojí na svém místě', () => {
    const g = structuresGeometry(world('hradiste')).getAttribute('position');
    expect(g.count).toBeGreaterThan(1000);
    for (let i = 0; i < g.count; i++) {
      if (!(Number.isFinite(g.getX(i)) && Number.isFinite(g.getY(i)) && Number.isFinite(g.getZ(i)))) throw new Error(`vrchol ${i}`);
      if (g.getX(i) < 1 || g.getX(i) > 39 || g.getY(i) > 8) throw new Error(`vrchol ${i} mimo mapu`);
    }
    expect(footprint('gate', 2, 1)).toEqual([[0, -1], [0, 0], [0, 1]]);
  });
});
