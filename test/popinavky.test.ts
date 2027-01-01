import { describe, expect, it } from 'vitest';
import { ghostGeometry } from '../src/render/clutterView';
import { MeshBuilder } from '../src/render/meshBuilder';
import { trimsAround } from '../src/render/trims';
import { wallVines } from '../src/render/vines';
import { wallModel } from '../src/render/wallModels';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { vineProblem, vinesAt, VINES, type VineKind } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { custom, rules } from './helpers';

const KINDS = Object.keys(VINES) as VineKind[];
const wall = (spec: object, type: 'wall' | 'tower' | 'gate' = 'wall'): World => {
  const w = custom(16, () => 3);
  const row = [5, 6, 7, 8, 9].map((x) => w.tile(x, 8));
  w.apply({ type: 'build', structure: 'wall', tiles: row, free: true, spec });
  if (type !== 'wall') w.apply({ type: 'build', structure: type, tiles: [w.tile(7, 8)], free: true });
  return w;
};
const vine = (w: World, x = 7, side = 1, kind: VineKind | null = 'brectan'): void => w.apply({ type: 'vine', tile: w.tile(x, 8), side, kind });
const drawn = (w: World, x = 7): number[] => { const m = new MeshBuilder(); wallVines(m, w, x, 8); return [...m.points(0)]; };
const of = (p: number[], k: number): number[] => p.filter((_, i) => i % 3 === k);

describe('popínavky na hradbách', () => {
  it('rostou po hradbě, věži i bráně, každá síla zdi má svůj líc', () => {
    for (const kind of KINDS) for (const spec of [{ thick: 0, high: 1 }, { thick: 1, high: 0 }, { thick: 2, high: 3 }]) {
      const w = wall(spec);
      vine(w, 7, 1, kind);
      const p = drawn(w);
      expect(p.length, `${kind} ${JSON.stringify(spec)}`).toBeGreaterThan(900);
      expect(p.every(Number.isFinite)).toBe(true);
      expect(Math.min(...of(p, 2))).toBeGreaterThan(8.5);
      expect(Math.min(...of(p, 0))).toBeGreaterThan(6.85); expect(Math.max(...of(p, 0))).toBeLessThan(8.15);
      expect(Math.max(...of(p, 1)) - w.ground(7.5, 9)).toBeGreaterThan(0.5);
      // Rostlina leží na zdi, nevisí ve vzduchu před ní.
      const m = new MeshBuilder();
      wallModel(m, w, 7, 8, w.structureAt(7, 8)!);
      expect(Math.max(...of(p, 2))).toBeLessThan(Math.max(...of([...m.points(0)], 2)) + 0.12);
    }
    for (const type of ['tower', 'gate'] as const) {
      const w = wall({ thick: 1, high: 1 }, type);
      vine(w);
      const p = drawn(w);
      expect(p.length, type).toBeGreaterThan(300);
      // Vrata zůstanou volná.
      if (type === 'gate') expect(p.filter((_, i) => i % 3 === 0 && Math.abs(p[i]! - 7.5) < 0.1 && p[i + 1]! - w.ground(7.5, 9) < 0.3)).toHaveLength(0);
    }
  });
  it('nesází se k sousední hradbě, uloží se, vydrží přestavbu zdi a smaže se jako drobnost', () => {
    const w = wall({ thick: 1, high: 1 });
    expect(vineProblem(w, 7, 8, 0)).not.toBeNull();
    vine(w, 7, 1, 'ruze'); vine(w, 7, 3, 'vistarie');
    const again = World.load(structuredClone(w.save()), rules);
    expect(vinesAt(again, 7, 8)).toEqual([{ d: 1, kind: 'ruze' }, { d: 3, kind: 'vistarie' }]);
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(7, 8)], free: true, spec: { thick: 1, high: 3 } });
    expect(vinesAt(w, 7, 8)).toHaveLength(2);
    const trims = trimsAround(w, 7, 8, 1).filter((t) => t.what === 'popinavka');
    expect(trims.map((t) => t.name).sort()).toEqual(['Popínavá růže', 'Vistárie']);
    w.apply({ type: 'trim', tile: trims[0]!.tile, side: trims[0]!.side, what: 'popinavka' });
    expect(vinesAt(w, 7, 8)).toHaveLength(1);
  });
});

describe('proutěné loubí', () => {
  const at = (w: World, x: number, y: number, kind: string, slot = CENTER): void => w.apply({ type: 'clutter', tile: w.tile(x, y), slot, kind });
  const shape = (w: World, x: number, y: number, kind = 'loubi_prouti', slot = CENTER): Float32Array => ghostGeometry(w, [[w.tile(x, y) * SLOTS + slot, kind]], []).getAttribute('position').array as Float32Array;
  it('osází se popínavkou a zase vyčistí, zůstane na svém místě', () => {
    const w = custom(16, () => 3);
    at(w, 5, 5, 'loubi_prouti', CENTER + 1);
    const key = w.tile(5, 5) * SLOTS + CENTER + 1;
    for (const kind of KINDS) { w.apply({ type: 'vine', tile: w.tile(5, 5), side: -1, kind }); expect(w.clutter.get(key)).toBe(`loubi_${kind}`); }
    w.apply({ type: 'vine', tile: w.tile(5, 5), side: -1, kind: null });
    expect(w.clutter.get(key)).toBe('loubi_prouti');
  });
  it('navazuje na sousedy s jinou popínavkou a zatočí se', () => {
    const w = custom(16, () => 3);
    for (const [x, y, k] of [[4, 5, 'loubi_ruze'], [5, 5, 'loubi_prouti'], [5, 6, 'loubi_vistarie']] as const) at(w, x, y, k);
    const p = shape(w, 5, 5);
    // Oblouk mezi západem a jihem nechává severovýchodní roh volný, ale k oběma stranám dojde.
    const near = (x: number, z: number, r: number): number => { let n = 0; for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i]! - x, p[i + 2]! - z) < r) n++; return n; };
    expect(near(6, 5, 0.3)).toBe(0);
    expect(near(5, 5.15, 0.15)).toBeGreaterThan(0);
    expect(near(5.85, 6, 0.15)).toBeGreaterThan(0);
  });
  it('průchod tunelem je volný i v křížení', () => {
    const w = custom(16, () => 3);
    for (const [x, y] of [[5, 5], [4, 5], [6, 5], [5, 4], [5, 6]] as const) at(w, x, y, 'loubi_prouti');
    const p = shape(w, 5, 5);
    const floor = w.ground(5.5, 5.5);
    for (let i = 0; i < p.length; i += 3) {
      const [x, h, z] = [p[i]! - 5.5, p[i + 1]! - floor, p[i + 2]! - 5.5];
      if (h < 0.5) expect(Math.min(Math.abs(x), Math.abs(z))).toBeGreaterThan(0.28);
    }
  });
});
