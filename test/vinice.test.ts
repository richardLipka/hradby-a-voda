import { describe, expect, it } from 'vitest';
import { CLUTTER } from '../src/render/clutterModels';
import { arcAt, dropAt, ringAt } from '../src/render/jets';
import { climbModel } from '../src/render/climbModel';
import { MeshBuilder } from '../src/render/meshBuilder';
import { SPRINGS } from '../src/render/springs';
import { fieldFloor, plantVineyard, plotOf } from '../src/render/vineyard';
import { fieldProblem } from '../src/sim/clutter';
import type { World } from '../src/sim/world';
import { custom, rules } from './helpers';

const sow = (w: World, x0: number, y0: number, x1: number, y1: number): void => { const tiles: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push(w.tile(x, y)); w.apply({ type: 'field', tiles, crop: 'vinice' } as never); };
const plots = (w: World, xs: number[], ys: number[], along = false): ReturnType<typeof plotOf>[] => ys.flatMap((y) => xs.map((x) => plotOf(w, x, y, along)));
const span = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe('vinice', () => {
  // Svah padá k jihu, sever je nahoře.
  const hill = (): World => { const w = custom(16, (_x, y) => Math.max(1, 9 - Math.floor(y / 2))); sow(w, 2, 2, 9, 9); return w; };
  it('ve svahu vedou řádky po vrstevnici a pěšina po každých dvou čtvercích kolmo nahoru', () => {
    const w = hill();
    expect(w.fields[w.tile(5, 5)]).toBeTruthy();
    const all = plots(w, span(2, 9), span(2, 9));
    expect(all.every((p) => p.slope && p.axis === 0)).toBe(true);
    for (let j = 0; j < 8; j++) {
      const line = all.slice(j * 8, j * 8 + 8).map((p) => p.path !== 0);
      expect(line).toEqual([false, false, true, false, true, false, true, false]);
    }
  });
  it('na rovině vede pěšina mezi řádky', () => {
    const w = custom(16, () => 3);
    sow(w, 2, 2, 9, 7);
    const all = plots(w, span(2, 9), span(2, 7));
    expect(all.every((p) => !p.slope && p.axis === 0)).toBe(true);
    for (let j = 0; j < 6; j++) expect(new Set(all.slice(j * 8, j * 8 + 8).map((p) => p.path !== 0)).size).toBe(1);
    expect(all.filter((p) => p.path !== 0)).toHaveLength(16);
  });
  it('do svahu se seje všechno, na útes nic', () => {
    const w = hill();
    const cliff = custom(16, (x) => (x < 8 ? 9 : 1));
    const steep = custom(16, (x) => Math.max(1, 9 - 2 * Math.floor(x / 2)));
    expect(span(1, 6).every((x) => fieldProblem(steep, x, 5) === null)).toBe(true);
    expect(fieldProblem(cliff, 7, 5)).not.toBeNull();
    expect(w.fields[w.tile(2, 2)]).toBeTruthy();
  });
  it('model drží ve svém čtverci a není v něm nesmysl', () => {
    const w = hill();
    const crop = rules.clutter.crops.vinice!;
    for (const x of [2, 4, 9]) {
      const m = new MeshBuilder();
      plantVineyard(m, w, x, 5, crop, 'summer', 3, () => false);
      const p = m.part().position;
      expect(p.length).toBeGreaterThan(300);
      for (let i = 0; i < p.length; i += 3) {
        expect(p.slice(i, i + 3).every(Number.isFinite)).toBe(true);
        expect(p[i]).toBeGreaterThan(x - 0.1); expect(p[i]).toBeLessThan(x + 1.1);
        expect(p[i + 2]).toBeGreaterThan(4.85); expect(p[i + 2]).toBeLessThan(6.15);
      }
    }
  });
  it('chmelnice je vysoká a má kamennou zídku, pole má terasy z hlíny, citrusy kamenné cestičky', () => {
    const w = custom(16, (_x, y) => Math.max(1, 9 - Math.floor(y / 2)));
    const build = (crop: string, season: 'summer' | 'winter' = 'summer'): MeshBuilder => {
      w.apply({ type: 'field', tiles: span(2, 9).flatMap((x) => span(2, 9).map((y) => w.tile(x, y))), crop });
      const m = new MeshBuilder();
      plantVineyard(m, w, 4, 5, rules.clutter.crops[crop]!, season, 3, () => false);
      return m;
    };
    /** Kolik vrcholů je šedých jako kámen. */
    const grey = (m: MeshBuilder): number => { const c = m.part().color; let n = 0; for (let i = 0; i < c.length; i += 3) if (c[i]! > 0.1 && (Math.max(c[i]!, c[i + 1]!, c[i + 2]!) - Math.min(c[i]!, c[i + 1]!, c[i + 2]!)) / c[i]! < 0.45) n++; return n; };
    const height = (m: MeshBuilder): number => { const y = [...m.part().position].filter((_, i) => i % 3 === 1); return Math.max(...y) - Math.min(...y); };
    const [hops, bare, wheat, citrus] = [build('chmelnice'), build('chmelnice', 'winter'), build('psenice'), build('citrony')];
    expect(height(hops)).toBeGreaterThan(1.4);
    expect(height(bare)).toBeGreaterThan(1.4);
    expect(hops.part().position.length).toBeGreaterThan(bare.part().position.length * 1.5);
    expect(grey(hops)).toBeGreaterThan(50);
    expect(grey(wheat)).toBe(0);
    expect(grey(citrus)).toBeGreaterThan(50);
    // Rostliny obilí stojí na stupni, ne ve svahu: nejnižší půda terasy je výš než terén u dolní hrany.
    expect(fieldFloor(w, 4, 5)!).toBeGreaterThan(w.ground(4.5, 5.9));
  });
});

describe('tekoucí voda a zábradlí', () => {
  it('kapka letí od hubice k hladině a všechno se opakuje', () => {
    const j = { a: [0, 1, 0], b: [1, 0, 2], up: 0.3 } as never;
    expect(arcAt(j, 0)).toEqual([0, 1, 0]);
    arcAt(j, 1).forEach((v, i) => expect(v).toBeCloseTo([1, 0, 2][i]!));
    expect(arcAt(j, 0.5)[1]).toBeCloseTo(0.8);
    for (let t = 0; t < 20; t += 0.37) for (const f of [dropAt(t, 3, 2), ringAt(t, 3)]) { expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(1); }
  });
  it('kašny i prameny mají pramínky a posunou se s modelem', () => {
    for (const kind of ['kasna', ...Object.keys(SPRINGS)]) {
      const g = new MeshBuilder();
      CLUTTER[kind]!(g, { seed: 4, season: 'summer' } as never);
      expect(g.jets.length, kind).toBeGreaterThan(0);
    }
    expect(Object.keys(SPRINGS).every((k) => rules.clutter.items[k])).toBe(true);
  });
  it('kamenné schodiště má dřevěné zábradlí', () => {
    const m = new MeshBuilder();
    climbModel(m, 3, 3, [0, 1], { d: 1, up: 1, along: [1, 0], face: 0.2, top: 2.2, foot: 1 }, true, 5);
    const p = m.part().position;
    // Zábradlí přesahuje horní stupeň, samotné schody by skončily u něj.
    expect(Math.max(...p.filter((_, i) => i % 3 === 1))).toBeGreaterThan(2.35);
  });
});
