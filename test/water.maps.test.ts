import { describe, expect, it } from 'vitest';
import { World, validateMap } from '../src/sim/world';
import { loadMap, mapIds, rules, run, world } from './helpers';

describe.each(mapIds)('mapa %s', (id) => {
  it('je platná, objem vody sedí s bilancí a voda neteče do kopce', () => {
    expect(validateMap(loadMap(id))).toEqual([]);
    const w = world(id);
    const { water } = w;
    const before = new Float64Array(water.n);
    let uphill = 0;
    let negative = 0;
    // Každý průtok musí vést od vyšší hladiny k nižší (hladiny z okamžiku před krokem).
    const step = water.step.bind(water);
    water.step = (dt: number): void => {
      for (let i = 0; i < water.n; i++) before[i] = water.surface(i);
      step(dt);
      for (let i = 0; i < water.n; i++) {
        if (water.qx[i]! !== 0 && water.qx[i]! * (before[i]! - before[i + 1]!) <= 0) uphill++;
        if (water.qy[i]! !== 0 && water.qy[i]! * (before[i]! - before[i + water.nx]!) <= 0) uphill++;
        if (water.depth[i]! < 0) negative++;
      }
    };
    run(w, 45);
    expect(uphill).toBe(0);
    expect(negative).toBe(0);
    const rate = w.sources.reduce((s, x) => s + x.rate, 0);
    expect(water.added).toBeCloseTo(rate * 45, 9);
    expect(Math.abs(water.balanceError())).toBeLessThan(1e-9 * Math.max(1, water.initial + water.added));
  });
});

it('uložená a načtená hra pokračuje bitově stejně', () => {
  const a = world('hraz');
  run(a, 5);
  a.apply({ type: 'erase', tiles: [a.tile(20, 16)] });
  run(a, 5);
  const b = World.load(JSON.parse(JSON.stringify(a.save())), rules);
  run(a, 10);
  run(b, 10);
  expect(b.save()).toEqual(a.save());
});
