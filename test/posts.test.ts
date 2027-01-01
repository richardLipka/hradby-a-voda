import { describe, expect, it } from 'vitest';
import { postsAt } from '../src/sim/posts';
import { World } from '../src/sim/world';
import { custom, mapIds, rules, run, world } from './helpers';

/** Hradba se vstupní věží na západním konci. */
const fort = (wall: object, n = 5): World => custom(20, () => 1, { structures: [{ type: 'tower' as const, x: 4, y: 8, kind: 'kamen', size: 0 }, ...Array.from({ length: n }, (_, i) => ({ type: 'wall' as const, x: 5 + i, y: 8, kind: 'kamen', thick: 1, high: 1, ...wall }))] });
const send = (w: World, n: number, x: number, y: number): void => { for (let i = 0; i < n; i++) { w.apply({ type: 'recruit', x: 4, y: 11 }); w.apply({ type: 'move', unit: w.units.at(-1)!.id, x, y, up: true }); } };
const on = (w: World, x: number, y: number): number => w.units.filter((u) => u.up && Math.floor(u.x) === x && Math.floor(u.y) === y).length;
const gap = (w: World): number => Math.min(...w.units.flatMap((a, i) => w.units.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

describe('místa na ochozu', () => {
  it.each([['užší', { thick: 1 }, 3], ['dřevěný za zdí', { thick: 0, gallery: true, inner: 2 }, 3], ['dřevěný na konzolách', { thick: 0, gallery: true }, 3], ['pro povoz', { thick: 2 }, 6]] as const)('ochoz %s pojme správný počet lidí a další jdou vedle', (_, wall, room) => {
    const w = fort(wall);
    expect(postsAt(w, 7, 8)).toHaveLength(room);
    send(w, room + 1, 7, 8);
    run(w, 25);
    expect(on(w, 7, 8)).toBe(room);
    expect(w.units.every((u) => u.up)).toBe(true);
    expect(gap(w)).toBeGreaterThan(0.2);
    expect(w.events).toEqual([]);
    const h = w.units.map((u) => w.unitHeight(u));
    expect(Math.max(...h) - Math.min(...h)).toBeLessThan(1e-6);
  });
  it('na užším stojí tři vedle sebe podél zdi', () => {
    const [a, b, c] = postsAt(fort({}), 7, 8)!;
    expect(a!.y).toBeCloseTo(b!.y);
    expect(Math.abs(a!.x - b!.x)).toBeCloseTo(0.44);
    expect(c!.x).toBeCloseTo((a!.x + b!.x) / 2);
  });
  it('plná hradba další lidi odmítne', () => {
    const w = fort({}, 1);
    send(w, 7, 5, 8);
    // Dva na konci hradby, čtyři na věži.
    expect(w.events.map((e) => e.text)).toEqual(['Na ochozu už není místo.']);
    run(w, 25);
    expect(w.units.filter((u) => u.up)).toHaveLength(6);
    expect(gap(w)).toBeGreaterThan(0.2);
  });
  it('po zúžení hradby si přebyteční najdou místo vedle a po uložení stojí stejně', () => {
    const w = fort({ thick: 2 });
    send(w, 6, 7, 8);
    run(w, 25);
    expect(on(w, 7, 8)).toBe(6);
    for (let x = 5; x < 10; x++) w.structureAt(x, 8)!.thick = 1;
    run(w, 5);
    expect(on(w, 7, 8)).toBe(3);
    const twin = World.load(w.save(), rules);
    run(w, 3); run(twin, 3);
    expect(twin.units).toEqual(w.units);
  });
  it('na všech mapách leží místa ve svém čtverci a nepřekrývají se', () => {
    for (const id of mapIds) {
      const w = world(id);
      w.structures.forEach((s, t) => {
        const [x, y] = [t % w.w, Math.floor(t / w.w)];
        const posts = s && postsAt(w, x, y);
        if (!posts) return;
        for (const [i, p] of posts.entries()) {
          expect([Math.floor(p.x), Math.floor(p.y)], `${id} ${x},${y}`).toEqual([x, y]);
          for (const q of posts.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y), `${id} ${x},${y} ${JSON.stringify(s)}`).toBeGreaterThan(0.15);
        }
      });
    }
  });
});
