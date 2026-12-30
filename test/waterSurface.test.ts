import { describe, expect, it } from 'vitest';
import { WaterSurface } from '../src/render/waterSurface';
import type { World } from '../src/sim/world';
import { custom, run, world } from './helpers';

/** Všechny vrcholy hladiny jako [x, výška, y, hloubka]. */
function verts(s: WaterSurface): number[][] {
  return Array.from({ length: s.quads * 4 }, (_, k) => [s.pos[k * 3]!, s.pos[k * 3 + 1]!, s.pos[k * 3 + 2]!, s.data[k * 4]!]);
}
const build = (w: World): WaterSurface => { const s = new WaterSurface(w); s.update(); return s; };

describe('plocha hladiny', () => {
  it('klidné jezero je úplně vodorovné a sahá až ke břehu', () => {
    const w = world('nadrz');
    const v = verts(build(w)).filter(([x, , y]) => Math.hypot(x! - 20, y! - 20) < 16);
    for (const [x, h, y] of v) expect(h!, `${x},${y}`).toBeCloseTo(1.25, 5);
    // Vnější okraj plochy leží pod terénem, takže u břehu nevznikne mezera.
    const s = build(w);
    const count = new Map<string, number>();
    for (const [x, , y] of verts(s)) { const k = `${x!.toFixed(1)},${y!.toFixed(1)}`; count.set(k, (count.get(k) ?? 0) + 1); }
    for (const [k, n] of count) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      if (n < 4 && Math.hypot(x - 20, y - 20) < 16) expect(w.ground(x, y), k).toBeGreaterThanOrEqual(1.25 - 1e-6);
    }
  });

  it('na svazích hladina neleze nad vodu ani se nevznáší', () => {
    const w = world('svahy');
    run(w, 12);
    const s = build(w);
    let highest = 0;
    for (let i = 0; i < w.water.n; i++) if (w.water.depth[i]! > 0 && !w.water.sea[i]) highest = Math.max(highest, w.water.depth[i]!);
    for (const [x, h, y, d] of verts(s)) {
      if (x! < 1 || y! < 1 || x! > 39 || y! > 39) continue;
      expect(Number.isFinite(h!)).toBe(true);
      // Vrchol nesmí být nad zemí výš než nejhlubší voda + převýšení půlky buňky na nejstrmějším útesu.
      expect(h! - w.ground(x!, y!), `${x},${y}`).toBeLessThan(highest + 0.26);
      expect(d!).toBeGreaterThanOrEqual(0);
    }
  });

  it('voda u hradby (i šikmé) je jen na své straně a sahá až ke zdi', () => {
    for (const diagonal of [false, true]) {
      const line = (y: number): number => (diagonal ? y : 9);
      const w = custom(20, () => 0, { structures: Array.from({ length: 18 }, (_, k) => ({ type: 'wall' as const, x: line(k + 1), y: k + 1, kind: 'kamen', thick: 0, high: 1 })) });
      // Voda jen vlevo od osy hradby, v libovolné hloubce.
      for (let i = 0; i < w.water.n; i++) {
        const x = ((i % 100) + 0.5) / 5; const y = (Math.floor(i / 100) + 0.5) / 5;
        const left = diagonal ? x < y - 0.05 : x < 9.5 - 0.05;
        if (!w.water.sea[i] && left && w.water.bed[i]! < 0.5) w.water.depth[i] = 0.6;
      }
      const v = verts(build(w)).filter(([x, , y]) => x! > 2 && y! > 2 && x! < 18 && y! < 18);
      const past = v.map(([x, , y]) => (diagonal ? (x! - y!) / Math.SQRT2 : x! - 9.5));
      const closest = Math.max(...past);
      const half = w.rules.walls.kamen!.widths[0] / 2;
      expect(closest).toBeLessThan(half);        // nepřesáhne stěnu na suché straně
      expect(closest).toBeGreaterThan(-half);    // a nenechá mezeru na mokré
      for (const [, h] of v) expect(h!).toBeCloseTo(0.6, 5);
    }
  });
});
