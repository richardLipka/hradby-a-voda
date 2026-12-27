import { expect, it } from 'vitest';
import { run, world } from './helpers';

it('v ohradě z hradeb hladina stále stoupá, až přeteče', () => {
  const w = world('ohrada');
  let last = 0;
  let dryOutside = true;
  for (let k = 0; k < 4; k++) {
    run(w, 10);
    const now = w.water.volume();
    expect(now - last).toBeCloseTo(12, 6); // 1,2 za sekundu, nic neuteče
    last = now;
    for (const [x, y] of [[19.5, 13.5], [12.5, 19.5], [26.5, 19.5], [14.5, 14.5], [25.5, 25.5]]) dryOutside &&= w.depthAt(x!, y!) === 0;
  }
  expect(dryOutside).toBe(true);
  run(w, 85);
  const inside = w.water.surface(w.cellAt(18.1, 18.1));
  expect(inside).toBeGreaterThan(2);       // vršek hradby = terén 1 + výška 1
  expect(inside).toBeLessThan(2.25);
  expect(w.water.drained).toBeGreaterThan(1);
});
