import { describe, expect, it } from 'vitest';
import { SEA_LEVEL } from '../src/sim/constants';
import type { World } from '../src/sim/world';
import { custom, run, world } from './helpers';

const surfaceAt = (w: World, x: number, y: number): number => w.water.surface(w.cellAt(x, y));
/** Hladiny všech mokrých buněk v kruhu, bez staveb. */
function levels(w: World, cx: number, cy: number, r: number): number[] {
  const out: number[] = [];
  for (let y = cy - r; y <= cy + r; y += 0.2) {
    for (let x = cx - r; x <= cx + r; x += 0.2) if (w.depthAt(x, y) > 0.02) out.push(surfaceAt(w, x, y));
  }
  return out;
}
const spread = (a: number[]): number => Math.max(...a) - Math.min(...a);

describe('klidná voda', () => {
  it('jezero bez pramene se nehne', () => {
    const w = world('nadrz');
    const v = w.water.volume();
    run(w, 30);
    expect(w.water.volume()).toBeCloseTo(v, 9);
    expect(spread(levels(w, 20, 20, 12))).toBeLessThan(1e-6);
    expect(Math.max(...w.water.qx.map(Math.abs), ...w.water.qy.map(Math.abs))).toBeLessThan(1e-6);
  });

  it('nerovná hladina se v uzavřené nádrži srovná', () => {
    const w = custom(16, (x, y) => (x > 2 && y > 2 && x < 14 && y < 14 ? 0 : 5), { water: [{ x: 3, y: 3, w: 4, h: 10, level: 2 }] });
    const v = w.water.volume();
    run(w, 60);
    expect(w.water.volume()).toBeCloseTo(v, 9);
    expect(spread(levels(w, 8, 8, 4))).toBeLessThan(0.01);
  });
});

describe('pramen', () => {
  it('nikdy nezaplaví místo výš než vlastní pramen', () => {
    const w = custom(24, (x) => Math.min(5, Math.max(0, Math.round((x - 4) / 3))), { sources: [{ x: 12, y: 11, rate: 0.5 }] });
    run(w, 40);
    let highest = -9;
    for (let i = 0; i < w.water.n; i++) if (w.water.depth[i]! > 0 && !w.water.sea[i]) highest = Math.max(highest, w.water.surface(i));
    expect(highest).toBeLessThanOrEqual(surfaceAt(w, 12.5, 11.5) + 0.08);
  });
});

describe('svahy v osmi směrech', () => {
  // Rovina ve výšce 2 nakloněná do daného směru: těžiště vody se musí posunout po spádu.
  it.each([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]])('sklon (%i, %i)', (dx, dy) => {
    const w = custom(12, (x, y) => Math.min(5, Math.max(0, Math.round(2.5 - (dx * (x - 6) + dy * (y - 6)) / (dx && dy ? 2 : 1)))), { sources: [{ x: 5, y: 5, rate: 0.1 }] });
    run(w, 6);
    let sx = 0; let sy = 0; let m = 0;
    for (let i = 0; i < w.water.n; i++) {
      if (w.water.sea[i]) continue;
      const d = w.water.depth[i]!;
      sx += d * (((i % 60) + 0.5) / 5 - 5.5);
      sy += d * ((Math.floor(i / 60) + 0.5) / 5 - 5.5);
      m += d;
    }
    const along = (sx * dx + sy * dy) / m;
    const across = Math.abs(sx * dy - sy * dx) / m;
    expect(along).toBeGreaterThan(0.5);
    expect(across).toBeLessThan(0.35 * along);
  });
});

describe('hradby', () => {
  const lake = { water: [{ x: 1, y: 1, w: 8, h: 18, level: 1.6 }] };
  it('rovná i lomená šikmá hradba těsní', () => {
    for (const line of [(_: number) => 9, (y: number) => 9 + Math.abs(((y - 1) % 6) - 3)]) {
      const w = custom(20, (_x, y) => (y <= 1 || y >= 19 ? 5 : 0), {
        structures: Array.from({ length: 18 }, (_, k) => ({ type: 'wall' as const, x: line(k + 1), y: k + 1 })), ...lake,
      });
      run(w, 20);
      let leaked = 0;
      for (let y = 1.1; y < 19; y += 0.2) for (let x = line(Math.floor(y)) + 1.1; x < 19; x += 0.2) leaked += w.depthAt(x, y);
      expect(leaked).toBe(0);
    }
  });

  it('voda vyplní i část pole před hradbou, za ní zůstane sucho', () => {
    const w = custom(20, () => 0, { structures: Array.from({ length: 18 }, (_, k) => ({ type: 'wall' as const, x: 9, y: k + 1 })), sources: [{ x: 5, y: 9, rate: 1 }] });
    run(w, 10);
    expect(w.depthAt(9.3, 9.5)).toBeGreaterThan(0.02);
    expect(w.depthAt(9.7, 9.5)).toBe(0);
  });

  it('věž voda obteče', () => {
    const w = custom(20, () => 0, { structures: [{ type: 'tower', x: 9, y: 9 }], sources: [{ x: 6, y: 9, rate: 1 }] });
    run(w, 25);
    expect(w.depthAt(10.1, 9.5)).toBeGreaterThan(0.005);
    expect(w.depthAt(9.5, 9.5)).toBe(0);
  });
});

describe('zásahy do krajiny', () => {
  it('terén ani stavby vodu nevytvoří ani nezničí', () => {
    const w = world('nadrz');
    const v = w.water.volume();
    w.apply({ type: 'level', x0: 14, y0: 14, x1: 18, y1: 18, level: 5 });
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(22, 22)], free: true });
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(24, 20), w.tile(25, 21)], free: true });
    expect(w.water.volume()).toBe(v);
    run(w, 5);
    expect(w.water.balanceError()).toBeCloseTo(0, 9);
  });

  it('otevřený pobřežní val vypustí vodu do moře', () => {
    const w = world('nadrz');
    w.apply({ type: 'level', x0: 20, y0: 1, x1: 22, y1: 14, level: 0 });
    run(w, 40);
    expect(w.water.drained).toBeGreaterThan(20);
    expect(w.water.balanceError()).toBeCloseTo(0, 9);
    expect(surfaceAt(w, 0.3, 0.3)).toBeCloseTo(SEA_LEVEL, 12);
  });

  it('protržená hráz zničí domy, jehličnany uschnou a vrby přežijí', () => {
    const w = world('hraz');
    run(w, 20);
    expect(w.structures.some((s) => s?.ruined)).toBe(false);
    for (const [x, sp] of [[19, 'smrk'], [20, 'vrba']] as const) { w.apply({ type: 'erase', tiles: [w.tile(x, 19)] }); w.apply({ type: 'tree', tile: w.tile(x, 19), species: sp, size: 2, state: 'alive' }); }
    w.apply({ type: 'erase', tiles: [18, 19, 20, 21].map((x) => w.tile(x, 16)) });
    run(w, 40);
    expect(w.structures.filter((s) => s?.type === 'house' && s.ruined).length).toBeGreaterThan(0);
    expect(w.trees[w.tile(19, 19)]![0]!.state).toBe('dead');
    expect(w.trees[w.tile(20, 19)]![0]!.state).toBe('alive');
  });
});
