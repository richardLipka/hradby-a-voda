import { describe, expect, it } from 'vitest';
import { modelOf } from '../src/render/clutterView';
import { slotKey } from '../src/sim/clutter';
import { rampartProblem, rampartSpot } from '../src/sim/ramparts';
import { World } from '../src/sim/world';
import { flat, type S } from './houseHelpers';
import { rules } from './helpers';

const wall = (x: number, y: number, thick = 2): S => ({ type: 'wall', x, y, kind: 'kamen', thick, high: 1 });
const row = (thick = 2): S[] => [4, 5, 6, 7, 8].map((x) => wall(x, 6, thick));
const place = (w: World, x: number, y: number, slot: number, kind = 'kos_hradba'): boolean => { w.apply({ type: 'clutter', tile: w.tile(x, y), slot, kind }); return w.clutter.get(slotKey(w, x, y, slot)) === kind; };

describe('ohně na hradbách', () => {
  it('stojí u zábradlí ochozu, ne napříč, na tenké zdi ani na zemi', () => {
    const w = flat(row());
    expect(place(w, 6, 6, 1)).toBe(true);
    expect(place(w, 6, 6, 3, 'pochoden_hradba')).toBe(true);
    expect(place(w, 6, 6, 0)).toBe(false);
    expect(place(w, 6, 9, 1)).toBe(false);
    expect(place(w, 6, 6, 1, 'lavicka')).toBe(false);
    expect(rampartProblem(flat(row(0)), 6, 6, 1)).toMatch(/ochoz/);
    const spot = rampartSpot(w, 6, 6, 1);
    expect(spot.h).toBeCloseTo(w.ground(6.5, 6.5) + rules.walls.kamen!.heights[1] * 0.5);
    expect(spot.z).toBeGreaterThan(6.5);
    expect(spot.z).toBeLessThan(6.5 + rules.walls.kamen!.widths[2] / 2);
  });

  it('zmizí se zdí a na věži smí být jen bez střechy', () => {
    const w = flat(row());
    place(w, 6, 6, 1);
    w.apply({ type: 'erase', tiles: [w.tile(6, 6)] });
    expect(w.clutter.size).toBe(0);
    const tower = (roof: boolean): World => flat([{ type: 'tower', x: 6, y: 6, kind: 'kamen', size: 0, roof }]);
    expect(place(tower(false), 6, 6, 1)).toBe(true);
    expect(place(tower(true), 6, 6, 1)).toBe(false);
  });

  it('náhodné vybavení je rozestaví a uložení je zachová', () => {
    const w = flat(row());
    w.apply({ type: 'furnish', x0: 2, y0: 2, x1: 12, y1: 12, groups: ['hradby'], density: 0.7, land: null });
    expect(w.clutter.size).toBeGreaterThan(0);
    for (const kind of w.clutter.values()) expect(rules.clutter.items[kind]!.rampart).toBe(true);
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect([...back.clutter]).toEqual([...w.clutter]);
  });
});

it('látkový pavilon kreslí jen prostřední z devíti stanů a je širší než dva čtverce', () => {
  const size = (pool: object): number => { const p = modelOf('stan_gotika', { seed: 1, season: 'summer', pool } as never).build().getAttribute('position'); let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.abs(p.getX(i))); return p.count ? r : 0; };
  const base = { open: [], corners: [], pavilion: true };
  expect(size(base)).toBe(0);
  expect(size({ ...base, center: { x: 0, z: 0 } })).toBeGreaterThan(1.3);
});
