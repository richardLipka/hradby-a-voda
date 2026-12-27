import { expect, it } from 'vitest';
import { run, world } from './helpers';

it('naplní nádrž uzavřenou terénem a přeteče nejnižším místem', () => {
  const w = world('plneni');
  run(w, 30);
  expect(w.depthAt(25.5, 21.5)).toBe(0);
  run(w, 90);
  expect(w.water.surface(w.cellAt(11, 23))).toBeGreaterThan(1.5);
  expect(w.depthAt(25.5, 21.5)).toBeGreaterThan(0.2);
});
