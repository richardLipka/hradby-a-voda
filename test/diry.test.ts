import { expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { unitTiles } from '../src/sim/houses';
import type { World } from '../src/sim/world';
import { najdiDiry } from './diry';
import { custom, rules } from './helpers';

/** Podíl paprsků z očí postav kolem staveb, které vidí skrz model. */
function skrz(w: World): number {
  const body: [number, number][] = [];
  for (let y = 1; y < w.h - 1; y++) for (let x = 1; x < w.w - 1; x++) {
    if ([-1, 0, 1].some((j) => [-1, 0, 1].some((i) => w.structureAt(x + i, y + j)))) body.push([x + 0.27, y + 0.31], [x + 0.71, y + 0.63]);
  }
  const { podil, oci } = najdiDiry(structuresGeometry(w).getAttribute('position').array, (x, z) => w.ground(x, z), body, (x, z) => !w.structureAt(Math.floor(x), Math.floor(z)));
  expect(oci).toBeGreaterThan(20);
  return podil;
}

it.each(Object.keys(rules.houses.styles))('dům %s s nárožím a vyšší částí nemá škvíry', (style) => {
  const w = custom(14, () => 2);
  const plan = [[1, 1, 1, 1], [1, 3, 1, 1], [1, 1, 0, 2]];
  for (let k = 1; k <= 3; k++) {
    const tiles = plan.flatMap((r, j) => r.flatMap((n, i) => (n >= k ? [w.tile(4 + i, 4 + j)] : [])));
    w.apply({ type: 'build', structure: 'house', tiles, free: true, spec: { style, material: 'kamen' } } as never);
  }
  expect(unitTiles(w, 4, 4).length).toBeGreaterThan(1);
  expect(skrz(w)).toBeLessThan(0.004);
});

it.each([['ochoz', { gallery: true }], ['ochoz za zdí', { inner: 1 }], ['cimbuří', { crenel: true }], ['pro povoz', { thick: 2, crenel: true }]])('hradba s rohy a křížením (%s) nemá škvíry', (_, spec) => {
  const w = custom(16, () => 2);
  const line = [[4, 4], [5, 4], [6, 4], [7, 4], [7, 5], [7, 6], [6, 6], [5, 6], [4, 6], [4, 5], [8, 5], [9, 6], [10, 7]].map(([x, y]) => w.tile(x!, y!));
  w.apply({ type: 'build', structure: 'wall', tiles: line, free: true, spec: { kind: 'kamen', thick: 1, high: 1, ...spec } } as never);
  expect(w.structureAt(7, 5)?.type).toBe('wall');
  expect(skrz(w)).toBeLessThan(0.004);
});
