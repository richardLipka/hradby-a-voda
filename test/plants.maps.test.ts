import { describe, expect, it } from 'vitest';
import type { World } from '../src/sim/world';
import { rules, run, world } from './helpers';

describe('lesní mapy', () => {
  const kinds = (w: World, from: number, to: number): Map<string, number> => {
    const m = new Map<string, number>();
    w.trees.forEach((l, t) => { const h = w.ground((t % w.w) + 0.5, Math.floor(t / w.w) + 0.5) / 0.5; if (h >= from && h < to) for (const x of l) m.set(x.species, (m.get(x.species) ?? 0) + 1); });
    return m;
  };
  const most = (m: Map<string, number>): string => [...m].sort((a, b) => b[1] - a[1])[0]![0];

  it('výšková pásma: dub, buk, smrk a nad nimi holo', () => {
    const w = world('pasma');
    expect([most(kinds(w, 2.5, 4)), most(kinds(w, 5, 7)), most(kinds(w, 8, 9.5))]).toEqual(['dub', 'buk', 'smrk']);
    expect(kinds(w, 13, 99).size).toBe(0);
    w.trees.forEach((l) => { for (const t of l) if (['buk', 'smrk'].includes(t.species) && t.size === 3) expect(t.forest).toBe(true); });
  });

  it('svahy: na jedné straně jehličnany, na druhé listnáče, vesnice volná', () => {
    const w = world('lesy');
    const count = (y0: number, y1: number, kind: string): number => w.trees.reduce((n, l, t) => n + (Math.floor(t / w.w) >= y0 && Math.floor(t / w.w) < y1 ? l.filter((x) => rules.trees[x.species]!.kind === kind).length : 0), 0);
    expect(count(6, 14, 'conifer')).toBeGreaterThan(3 * count(6, 14, 'broadleaf'));
    expect(count(34, 42, 'broadleaf')).toBeGreaterThan(3 * count(34, 42, 'conifer'));
    w.structures.forEach((s, t) => { if (s) expect(w.trees[t]).toEqual([]); });
  });

  it.each(['lesy', 'pasma'])('%s: potok les nezatopí a voda sedí', (id) => {
    const w = world(id);
    run(w, 90);
    expect(w.trees.flat().length).toBeGreaterThan(1000);
    expect(w.trees.flat().filter((t) => t.state === 'dead').length).toBe(0);
    expect(w.structures.some((s) => s?.ruined)).toBe(false);
    expect(w.water.balanceError()).toBeCloseTo(0, 8);
    expect(w.water.drained).toBeGreaterThan(0);
  });
});
