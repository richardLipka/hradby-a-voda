import { describe, expect, it } from 'vitest';
import { type Command, World } from '../src/sim/world';
import { historyKey, StepHistory } from '../src/ui/history';
import { run, world } from './helpers';

/** Všechno, co hráč na mapě vidí a umí změnit, bez vody a postav. */
const map = (w: World): string => { const { water, units, climate, soilRules, wallRules, ...rest } = w.mark(); return JSON.stringify([Object.entries(rest).map(([k, v]) => [k, ArrayBuffer.isView(v) ? Array.from(v as Int8Array) : v]), { ...climate, time: 0 }]); };
let seed = 1;
const N = 14;
const rnd = (n: number): number => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0; return (seed >>> 0) % n; };
function randomCommand(w: World): Command {
  const [x, y] = [2 + rnd(w.w - 6), 2 + rnd(w.h - 6)];
  const tile = w.tile(x, y);
  const row = [0, 1, 2].map((i) => w.tile(x + i, y));
  const list: Command[] = [
    { type: 'build', structure: 'house', tiles: row, free: true, spec: { style: ['mestska', 'vesnicka'][rnd(2)]!, material: 'hrazdeni' } },
    { type: 'build', structure: 'wall', tiles: row, free: true, spec: { gallery: true, inner: -1, thick: 0 } }, { type: 'build', structure: 'tower', tiles: [tile], free: true }, { type: 'build', structure: 'gate', tiles: [tile], free: true },
    { type: 'build', structure: 'bridge', tiles: [tile], free: true, spec: { size: 0 } }, { type: 'level', x0: x, y0: y, x1: x + 3, y1: y + 2, level: rnd(6) - 1 }, { type: 'raise', verts: [y * (w.w + 1) + x], delta: 2 },
    { type: 'road', tiles: row, road: Object.keys(w.rules.roads)[rnd(6)]!, quay: 'on', quayLevel: 1 }, { type: 'road', tiles: row, road: 'mozaika' }, { type: 'soil', tiles: row, soil: w.soilIds[rnd(w.soilIds.length)]! },
    { type: 'source', tile, rate: 1 }, { type: 'rock', tile, amount: 60 }, { type: 'tree', tile, species: Object.keys(w.rules.trees)[rnd(10)]!, size: 2, state: 'alive' },
    { type: 'furnish', x0: x, y0: y, x1: x + 3, y1: y + 3, groups: Object.keys(w.rules.clutter.groups), density: 1, land: null }, { type: 'span', kind: 'kamenny', x0: x, y0: y, x1: x + 3, y1: y, free: true },
    { type: 'erase', tiles: row, whole: rnd(2) === 0 }, { type: 'climate', change: { rain: rnd(2) * 0.005, temperature: rnd(30), season: 'winter' } }, { type: 'gate', tile, open: false },
  ];
  return list[rnd(list.length)]!;
}

describe('kroky Zpět a Znovu', () => {
  it.each(['mlyny', 'reka', 'mosty', 'namesti'])('%s: po sérii změn se mapa vrátí krok po kroku a pak zase dopředu', (id) => {
    seed = 7;
    const w = world(id);
    const states: string[] = [map(w)];
    const h = new StepHistory<ReturnType<World['mark']>>((m) => { const now = w.mark(); w.restore(m); return now; });
    for (let i = 0; i < N; i++) { h.add(w.mark()); w.apply(randomCommand(w)); w.events = []; states.push(map(w)); }
    for (let i = N - 1; i >= 0; i--) { expect(h.undo()).toBe(true); expect(map(w), `zpět ${i}`).toBe(states[i]); }
    expect(h.undo()).toBe(false);
    for (let i = 1; i <= N; i++) { expect(h.redo()).toBe(true); expect(map(w), `znovu ${i}`).toBe(states[i]); }
    expect(h.redo()).toBe(false);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
  });

  it('voda se vrátí s terénem a hradbou, kvůli domku zůstane; čas a postavy běží dál', () => {
    const w = world('hraz');
    run(w, 5);
    const before = w.mark();
    const depth = Float32Array.from(w.water.depth);
    w.apply({ type: 'level', x0: 5, y0: 5, x1: w.w - 6, y1: w.h - 6, level: -4 });
    run(w, 8);
    const [tick, near] = [w.tick, (a: ArrayLike<number>, b: ArrayLike<number>): boolean => Array.from(a).every((v, i) => Math.abs(v - b[i]!) < 1e-5)];
    expect(near(w.water.depth, depth)).toBe(false);
    w.restore(before);
    expect(near(w.water.depth, depth)).toBe(true);
    expect(w.tick).toBe(tick);
    const free = w.structures.findIndex((s, t) => !s && w.houseProblem(t, { style: 'mestska', material: 'kamen' }) === null);
    const step = w.mark();
    w.apply({ type: 'build', structure: 'house', tiles: [free], free: true, spec: { style: 'mestska', material: 'kamen' } });
    run(w, 4);
    const now = Float32Array.from(w.water.depth);
    w.restore(step);
    expect(w.structures[free]).toBeNull();
    expect(near(w.water.depth, now)).toBe(true);
    run(w, 5);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
  });

  it('nová změna zahodí kroky dopředu, historie má strop a zkratky platí podle písmene', () => {
    let now = 0;
    const h = new StepHistory<number>((s) => { const old = now; now = s; return old; }, undefined, () => 3);
    const set = (v: number): void => { h.add(now); now = v; };
    [1, 2, 3, 4, 5].forEach(set);
    h.undo(); h.undo();
    expect([now, h.canRedo]).toEqual([3, true]);
    set(9);
    expect([h.canRedo, h.redo(), now]).toEqual([false, false, 9]);
    h.undo(); h.undo();
    expect([now, h.undo()]).toEqual([2, false]);
    const key = (k: string, o: object = {}) => historyKey({ key: k, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...o });
    expect([key('z'), key('Z', { shiftKey: true }), key('y'), key('z', { ctrlKey: false }), key('z', { altKey: true })]).toEqual(['undo', 'redo', 'redo', null, null]);
  });
});
