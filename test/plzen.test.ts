import { expect, test } from 'vitest';
import { churchBody, courtyards } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { loadMap, rules, world } from './helpers';

const map = loadMap('plzen');
const houses = (style: string) => map.structures!.filter((s) => s.house?.style === style);

test('Plzeň má kostel uprostřed náměstí a dva kláštery, všechny jako trojlodní nebo pětilodní', () => {
  const w = new World(map, rules);
  const units = new Map<number, [number, number][]>();
  for (const s of houses('gotika')) { const u = s.house!.unit!; units.set(u, [...(units.get(u) ?? []), [s.x, s.y]]); }
  expect(units.size).toBe(3);
  expect([...units.values()].map((t) => churchBody(w, t)?.aisles).sort()).toEqual([1, 1, 2]);
});

test('domy s průčelím do náměstí mají tři podlaží a zástavba nestojí v příkopu', () => {
  const [x0, y0, x1, y1] = [45, 44, 68, 76];
  const front = houses('mestska').filter((s) => s.x >= x0 - 1 && s.x <= x1 + 1 && s.y >= y0 - 1 && s.y <= y1 + 1);
  expect(front.length).toBeGreaterThan(60);
  expect(new Set(front.map((s) => s.house!.floors!.length))).toEqual(new Set([3]));
  const w = world('plzen');
  for (const s of map.structures!) if (s.house) expect(w.probe(s.x + 0.5, s.y + 0.5).depth).toBeLessThan(0.01);
});

test('každou branou se dojde z náměstí přes most ven', () => {
  for (const [x, y] of [[100, 44], [5, 76], [44, 109], [68, 6]] as const) {
    const w = world('plzen');
    w.apply({ type: 'move', unit: w.units[0]!.id, x, y, up: false });
    expect(w.units[0]!.path.length, `${x},${y}`).toBeGreaterThan(20);
  }
});

test('kláštery mají rajský dvůr', () => {
  const yards = courtyards(world('plzen'));
  for (const [x, y] of [[47, 18], [75, 91]] as const) expect(yards[y * map.width + x]).toBe(1);
});
