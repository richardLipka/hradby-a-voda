import { describe, expect, it } from 'vitest';
import { METERS, survey } from '../src/render/survey';
import { World } from '../src/sim/world';
import ids from '../public/data/maps/index.json';
import { at, flat, shaped, styles } from './houseHelpers';
import { loadMap, rules } from './helpers';

const cube = METERS ** 3;

describe('popis stavby', () => {
  it('objem domu odpovídá půdorysu, výšce a střeše', () => {
    const w = shaped(flat([at(6, 6, 'mestska', ['cihla', 'cihla'])]), 'hip');
    // Samostatný zděný sloupec by jinak byl renesanční věž s vlastním vrškem.
    w.structureAt(6, 6)!.house!.tower = false;
    const s = survey(w, 6, 6)!;
    const { inset, floorHeight, roof } = styles.mestska!;
    const side = 1 - 2 * inset;
    expect(s.volume!.floors / cube).toBeCloseTo(side ** 2 * 2 * floorHeight, 5);
    // Jehlan nad zdí s okapem o kousek před ní: mezi jehlanem na zdi a jehlanem na okapu.
    const pyramid = (a: number): number => (a ** 2 * (a / 2) * roof.pitch) / 3;
    expect(s.volume!.roof / cube).toBeGreaterThan(pyramid(side) * 0.9);
    expect(s.volume!.roof / cube).toBeLessThan(pyramid(side + 0.14) * 1.4);
    expect(s.volume!.total).toBeCloseTo(s.volume!.floors + s.volume!.roof, 6);
  });

  it('plochá střecha objem nepřidá a lodžie se vykáže zvlášť', () => {
    const w = shaped(flat([at(6, 6, 'mestska', ['kamen', 'cihla', 'cihla'])]), 'terrace');
    w.structureAt(6, 6)!.house!.tower = false;
    expect(survey(w, 6, 6)!.volume!.roof).toBeLessThan(0.05 * survey(w, 6, 6)!.volume!.floors);
    expect(survey(w, 6, 6)!.volume!.open).toBe(0);
    w.apply({ type: 'cut', tile: w.tile(6, 6), floor: 1, on: true, look: 'sloupky', extras: ['lucerna'] });
    const s = survey(w, 6, 6)!;
    expect(s.volume!.open).toBeCloseTo(s.volume!.floors / 3, 5);
    expect(s.features.join()).toMatch(/Lodžie, bloků 1: štíhlé sloupky s překladem; lucerna/);
  });

  it('úsek hradby se sečte celý a jiná hradba k němu nepatří', () => {
    const wall = (x: number, thick: number) => ({ type: 'wall' as const, x, y: 6, kind: 'kamen', thick, high: 1 });
    const w = flat([4, 5, 6, 7].map((x) => wall(x, 2)).concat([wall(8, 0)]));
    const s = survey(w, 5, 6)!;
    expect(s.tiles).toHaveLength(4);
    const { widths, heights } = rules.walls.kamen!;
    expect(s.volume!.total / cube).toBeCloseTo(3.5 * widths[2] * heights[1] * 0.5, 5);
    expect(survey(w, 1, 1)).toBeNull();
  });

  it('popíše každou stavbu na všech mapách', () => {
    const seen = new Set<string>();
    for (const id of ids) {
      const w = new World(loadMap(id), rules);
      const done = new Set<number>();
      for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
        const t = w.tile(x, y);
        if (done.has(t) || (!w.structureAt(x, y) && !w.viaductAt(x, y))) continue;
        const s = survey(w, x, y)!;
        const where = `${id} ${x},${y} ${s.title}`;
        expect(s.tiles, where).toContain(t);
        for (const i of s.tiles) done.add(i);
        seen.add(s.title);
        const text = JSON.stringify([s.size, s.style, s.features]);
        expect(text, where).not.toMatch(/undefined|NaN|null|Infinity/);
        if (s.volume) { expect(s.volume.total, where).toBeGreaterThan(1); expect(s.volume.roof, where).toBeGreaterThanOrEqual(0); expect(s.volume.roof, where).toBeLessThan(s.volume.floors * 3); expect(s.volume.open, where).toBeLessThan(s.volume.floors); }
      }
    }
    for (const t of ['Kostel', 'Mešita', 'Kůlna', 'Větrný mlýn', 'Most', 'Brána', 'Věž', 'Úsek hradby']) expect(seen, t).toContain(t);
  }, 100_000);
});
