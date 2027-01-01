import { describe, expect, it } from 'vitest';
import { homeAt, roofAt, spotNear, spotOf } from '../src/sim/homes';
import { postsAt } from '../src/sim/posts';
import { World } from '../src/sim/world';
import { at, flat, shaped } from './houseHelpers';
import { custom, rules, run } from './helpers';

const FLAT = ['kamen', 'kamen'];
/** Pouštní dům 3 × 2 s terasou. */
const terrace = (more: ReturnType<typeof at>[] = []): World => { const w = shaped(flat([...[6, 7, 8].flatMap((x) => [6, 7].map((y) => at(x, y, 'poustni_vesnice', FLAT))), ...more]), 'terrace'); w.rev.structures++; return w; };
const add = (w: World, kind: string, x: number, y: number): number => { w.apply({ type: 'recruit', x, y, kind }); return w.units.at(-1)!.id; };
const gap = (w: World): number => Math.min(...w.units.flatMap((a, i) => w.units.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
const tileOf = (w: World, i = 0): [number, number] => [Math.floor(w.units[i]!.x), Math.floor(w.units[i]!.y)];

describe('ploché střechy', () => {
  it('po schodech domem vyjde na střechu, přejde po ní a zase sejde', () => {
    const w = terrace();
    const id = add(w, 'archer', 3, 11);
    w.apply({ type: 'move', unit: id, x: 6, y: 6, roof: true });
    expect(w.events).toEqual([]);
    let inside = 0;
    run(w, 25, () => { if (w.units[0]!.home) inside++; });
    const u = w.units[0]!;
    expect(inside).toBeGreaterThan(5);
    expect(u.roof).toBe(true);
    expect(tileOf(w)).toEqual([6, 6]);
    expect(w.unitHeight(u)).toBeCloseTo(roofAt(w, 6, 6)!);
    // Přes celou střechu bez návratu do domu.
    w.apply({ type: 'move', unit: id, x: 8, y: 7, roof: true });
    run(w, 6, () => expect(u.home).toBeUndefined());
    expect(tileOf(w)).toEqual([8, 7]);
    w.apply({ type: 'move', unit: id, x: 3, y: 11 });
    run(w, 25);
    expect([tileOf(w), u.up ?? false, u.roof]).toEqual([[3, 11], false, undefined]);
  });
  it('na čtverec střechy i země se jich vejde devět, další stojí vedle', () => {
    for (const roof of [true, false]) {
      const w = terrace();
      const [x, y] = roof ? [7, 6] : [4, 11];
      for (let i = 0; i < 10; i++) w.apply({ type: 'move', unit: add(w, i % 2 ? 'archer' : 'worker', 10, 12), x, y, ...(roof ? { roof } : {}) });
      run(w, 40);
      expect(w.units.filter((u, i) => tileOf(w, i).join() === `${x},${y}` && (u.roof ?? false) === roof)).toHaveLength(9);
      expect(w.units.every((u) => (u.roof ?? false) === roof)).toBe(true);
      expect(gap(w)).toBeGreaterThan(0.2);
    }
  });
  it('domem se nechodí na druhou stranu, když se jde jen po zemi', () => {
    const w = terrace();
    const id = add(w, 'worker', 7, 10);
    w.apply({ type: 'move', unit: id, x: 7, y: 4 });
    run(w, 20, () => expect(w.units[0]!.home).toBeUndefined());
    expect(tileOf(w)).toEqual([7, 4]);
  });
  it('nový lučištník se postaví rovnou na střechu, na ochoz i na zem; na šikmou střechu ne', () => {
    const w = terrace();
    w.apply({ type: 'recruit', kind: 'archer', x: 7, y: 6, place: { floor: 2 } });
    expect([tileOf(w), w.units[0]!.roof]).toEqual([[7, 6], true]);
    w.apply({ type: 'recruit', kind: 'archer', x: 7, y: 6, place: { floor: 0 } });
    expect(w.units).toHaveLength(1);
    expect(w.events.at(-1)!.text).toBe('Tady se nedá stát.');
    const wall = custom(16, () => 1, { structures: [{ type: 'wall', x: 6, y: 6, kind: 'kamen', thick: 1, high: 1 } as never, { type: 'wall', x: 7, y: 6, kind: 'kamen', thick: 1, high: 1 } as never] });
    for (let i = 0; i < 9; i++) wall.apply({ type: 'recruit', kind: 'archer', x: 6, y: 6, place: { floor: 1 } });
    // Na zeď bez schodů se jinak nedostanou; víc než se vejde jich nepřibude.
    const room = [6, 7].reduce((n, x) => n + postsAt(wall, x, 6)!.length, 0);
    expect(wall.units).toHaveLength(room);
    expect(gap(wall)).toBeGreaterThan(0.2);
    run(wall, 2);
    expect(wall.units.every((u) => u.up)).toBe(true);
  });
  it('po přestavbě domu zůstane na střeše, po zboření spadne na zem', () => {
    const w = terrace();
    w.apply({ type: 'recruit', kind: 'archer', x: 7, y: 6, place: { floor: 2 } });
    w.apply({ type: 'erase', tiles: [6, 7, 8].flatMap((x) => [6, 7].map((y) => w.tile(x, y))), whole: true });
    run(w, 1);
    const u = w.units[0]!;
    expect([u.roof, u.up, u.home]).toEqual([undefined, false, undefined]);
    expect(w.unitHeight(u)).toBeCloseTo(w.ground(u.x, u.y));
  });
  it('uložená hra i mapa si pamatují, kde stojí', () => {
    const w = terrace();
    w.apply({ type: 'recruit', kind: 'archer', x: 7, y: 6, place: { floor: 2 } });
    w.apply({ type: 'move', unit: add(w, 'worker', 3, 11), x: 6, y: 7, roof: true });
    run(w, 3);
    const twin = World.load(w.save(), w.rules);
    run(w, 30); run(twin, 30);
    expect(twin.units).toEqual(w.units);
    const again = new World(w.toMap('m', 'm', ''), w.rules);
    run(again, 1);
    expect(again.units.map((u) => [u.kind, u.roof])).toEqual([['archer', true], ['worker', true]]);
  });
});

describe('lučištník', () => {
  it('netěží, dělník ano', () => {
    const w = flat();
    w.apply({ type: 'rock', tile: w.tile(9, 9), amount: 20 });
    w.apply({ type: 'gather', unit: add(w, 'archer', 5, 5), tile: w.tile(9, 9) });
    expect(w.events.at(-1)!.text).toMatch(/netěží/);
    w.apply({ type: 'gather', unit: add(w, 'worker', 5, 5), tile: w.tile(9, 9) });
    expect(w.units[1]!.job.type).toBe('gather');
  });
  it('v lodžii zůstane stát, kam ho hráč postavil; druhý si stoupne vedle a třetí se nevejde', () => {
    const w = flat([at(6, 6, 'mestska', ['kamen', 'kamen', 'kamen'])]);
    w.apply({ type: 'cut', tile: w.tile(6, 6), floor: 1, on: true });
    const home = homeAt(w, 6, 6)!;
    const s = home.spots.find((o) => o.kind === 'lodzie')!;
    const spot = spotNear(home.spots, s.x, s.y, s.h + 0.1)!;
    expect(home.spots[spot]!.kind).toBe('lodzie');
    const id = add(w, 'archer', 6, 11);
    w.apply({ type: 'enter', unit: id, tile: w.tile(6, 6), spot });
    run(w, 15);
    expect(spotOf(w, w.units[0]!.home!)).toBe(home.spots[spot]);
    run(w, 90);
    expect(spotOf(w, w.units[0]!.home!)).toBe(home.spots[spot]);
    w.apply({ type: 'recruit', kind: 'archer', x: 6, y: 6, place: { floor: 1, spot } });
    expect(w.units).toHaveLength(2);
    expect(gap(w)).toBeGreaterThan(0.2);
    const map = new World(w.toMap('m', 'm', ''), rules);
    run(map, 5);
    expect(map.units.map((u) => u.home?.spot)).toEqual(w.units.map((u) => u.home!.spot));
  });
});
