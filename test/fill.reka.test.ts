import { expect, it } from 'vitest';
import type { World } from '../src/sim/world';
import { run, world } from './helpers';

/** Voda dál než 4 čtverce od osy koryta, případně za pramenem. */
function spilled(w: World): number {
  let s = 0;
  for (let y = 1.1; y < 39; y += 0.2) {
    for (let x = 1.1; x < 39; x += 0.2) if (x < 3 || Math.abs(y - 20 - 5 * Math.sin(x / 5)) > 4) s += w.depthAt(x, y);
  }
  return s;
}

it('řeka se ustálí: odtok do moře se vyrovná prameni', () => {
  const w = world('reka');
  run(w, 200);
  const d = w.water.drained;
  run(w, 20);
  // Po ustálení odtéká skoro vše, co přiteče, a nikdy víc.
  const out = (w.water.drained - d) / 20 / 0.6;
  expect(out).toBeGreaterThan(0.95);
  expect(out).toBeLessThan(1.01);
  expect(spilled(w)).toBeLessThan(0.1);
});
