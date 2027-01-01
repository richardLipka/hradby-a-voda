import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { homeAt, peopleIn, spotOf } from '../src/sim/homes';
import { housePlan } from '../src/sim/housePlan';
import { unitTiles } from '../src/sim/houses';
import { MAX_UNITS, World } from '../src/sim/world';
import { at, flat, shaped, tops } from './houseHelpers';
import { loadMap, mapIds, rules, run, world } from './helpers';

const recruit = (w: World, x: number, y: number, n = 1): void => { for (let i = 0; i < n; i++) w.apply({ type: 'recruit', x, y }); };
const enter = (w: World, x: number, y: number, unit = w.units[0]!.id): void => w.apply({ type: 'enter', unit, tile: w.tile(x, y) });
const block = (style: string, floors: string[]): World => flat([at(6, 6, style, floors), at(7, 6, style, floors)]);

describe('postavy v domech', () => {
  it('dělník dojde ke dveřím, vejde a na příkaz zase vyjde ven', () => {
    const w = block('vesnicka', ['drevo']);
    recruit(w, 3, 11);
    enter(w, 6, 6);
    expect(w.units[0]!.path.length).toBeGreaterThan(0);
    run(w, 15);
    const home = homeAt(w, 6, 6)!;
    expect(w.homeOf(w.units[0]!)).toBe(home);
    expect(peopleIn(w, home)).toHaveLength(1);
    // Sedlová střecha bez lodžie: není kde ho vidět.
    expect(home.spots).toEqual([]);
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 3, y: 11 });
    expect(w.units[0]!.home).toBeUndefined();
    run(w, 15);
    expect([Math.floor(w.units[0]!.x), Math.floor(w.units[0]!.y)]).toEqual([3, 11]);
  });

  it('dům pojme lidi jen do své kapacity, ostatní zůstanou venku', () => {
    const w = block('vesnicka', ['drevo']);
    const home = homeAt(w, 6, 6)!;
    expect(home.capacity).toBe(2 * rules.houses.styles.vesnicka!.people);
    recruit(w, 6, 11, home.capacity + 2);
    for (const u of w.units) enter(w, 6, 6, u.id);
    run(w, 20);
    expect(peopleIn(w, homeAt(w, 6, 6)!)).toHaveLength(home.capacity);
    const out = w.units.filter((u) => !u.home);
    expect(out).toHaveLength(2);
    for (const u of out) expect(w.structureAt(Math.floor(u.x), Math.floor(u.y))).toBeNull();
    w.events.length = 0;
    enter(w, 6, 6, out[0]!.id);
    expect(w.events.at(-1)!.text).toMatch(/plný/);
  });

  it('na plochou střechu vyjde a stojí přesně na ní, každý jinde', () => {
    const w = shaped(block('poustni', ['kamen', 'kamen']), 'terrace');
    w.rev.structures++;
    recruit(w, 6, 11, 2);
    for (const u of w.units) enter(w, 6, 6, u.id);
    const seen = new Set<string>();
    run(w, 60, () => {
      const spots = w.units.map((u) => (u.home ? spotOf(w, u.home) : null));
      for (const [i, s] of spots.entries()) if (s) { seen.add(s.kind); expect(w.unitHeight(w.units[i]!)).toBe(s.h); expect(w.units[i]!.x).toBe(s.x); }
      if (spots[0] && spots[1]) expect(spots[0]).not.toBe(spots[1]);
    });
    expect(seen.has('strecha')).toBe(true);
    const [s] = homeAt(w, 6, 6)!.spots;
    expect(tops(w, s!.x, s!.y).some((h) => Math.abs(h - s!.h) < 0.04)).toBe(true);
  });

  it('v domě s lodžií se objeví i v ní', () => {
    const w = block('mestska', ['kamen', 'kamen', 'kamen']);
    w.apply({ type: 'cut', tile: w.tile(6, 6), floor: 1, on: true });
    expect(homeAt(w, 6, 6)!.spots.map((s) => s.kind)).toContain('lodzie');
    recruit(w, 6, 11);
    enter(w, 6, 6);
    const seen = new Set<string>();
    run(w, 50, () => { const s = w.units[0]!.home && spotOf(w, w.units[0]!.home); if (s) seen.add(s.kind); });
    expect(seen.has('lodzie')).toBe(true);
  });

  it('do domu bez dveří ani do trosek nevejde', () => {
    const w = flat([at(6, 6, 'vesnicka', ['drevo'])]);
    for (let side = 0; side < 4; side++) w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side, floor: 0, kind: 'zadne' });
    recruit(w, 6, 11);
    enter(w, 6, 6);
    expect(w.events.at(-1)!.text).toMatch(/dveře/);
    w.structureAt(6, 6)!.ruined = true;
    enter(w, 6, 6);
    expect(w.events.at(-1)!.text).toMatch(/troskách/);
  });

  it('když dům zmizí, člověk zůstane na zemi a dá se s ním dál hýbat', () => {
    const w = block('vesnicka', ['drevo']);
    recruit(w, 6, 11);
    enter(w, 6, 6);
    run(w, 12);
    expect(w.units[0]!.home).toBeDefined();
    w.apply({ type: 'erase', tiles: [w.tile(6, 6), w.tile(7, 6)], whole: true });
    run(w, 1);
    expect(w.units[0]!.home).toBeUndefined();
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 3, y: 11 });
    run(w, 12);
    expect(Math.floor(w.units[0]!.y)).toBe(11);
  });

  it('uložená hra pokračuje stejně a mapa postaví člověka před dveře', () => {
    const w = shaped(block('poustni', ['kamen', 'kamen']), 'terrace');
    recruit(w, 6, 11, 2);
    for (const u of w.units) enter(w, 6, 6, u.id);
    run(w, 20);
    const twin = World.load(w.save(), w.rules);
    run(w, 40);
    run(twin, 40);
    expect(twin.units).toEqual(w.units);
    const map = w.toMap('m', 'm', '');
    for (const u of map.units!) expect(w.structureAt(u.x, u.y)).toBeNull();
  });

  it('dělníků nepřibude víc, než mapa unese', () => {
    const w = flat();
    recruit(w, 8, 8, MAX_UNITS + 3);
    expect(w.units).toHaveLength(MAX_UNITS);
  });
});

describe('místa pro lidi na ukázkových mapách', () => {
  it.each(mapIds)('mapa %s: na střeše a v lodžii mají pevnou zem pod nohama a nestojí ve zdi', (id) => {
    const w = world(id);
    const position = structuresGeometry(w).getAttribute('position').array;
    const seen = new Set<unknown>();
    const wrong: string[] = [];
    let n = 0;
    w.structures.forEach((s, t) => {
      const home = s?.type === 'house' ? homeAt(w, t % w.w, Math.floor(t / w.w)) : null;
      if (!home || seen.has(home)) return;
      seen.add(home);
      expect(home.capacity).toBeGreaterThan(0);
      for (const o of home.spots) {
        if (o.kind === 'arkada' && Math.abs(o.h - w.ground(o.x, o.y)) < 1e-6) continue;
        if (n++ % 5 !== 0 && home.spots.length > 6) continue;
        const all = tops(w, o.x, o.y, position);
        const floor = all.some((h) => Math.abs(h - o.h) < 0.045);
        if (!floor) wrong.push(`${o.kind} ${o.x.toFixed(2)},${o.y.toFixed(2)} h=${o.h.toFixed(2)} [${all.map((h) => h.toFixed(2))}] ${housePlan(w, unitTiles(w, t % w.w, Math.floor(t / w.w))).parts.map((p) => p.shape)}`);
      }
    });
    expect(wrong).toEqual([]);
  }, 30000);
  it('mapy mají dohromady střechy, ochozy, lodžie, arkády i podloubí', () => {
    const kinds = new Set(mapIds.flatMap((id) => { const w = new World(loadMap(id), rules); return w.structures.flatMap((s, t) => (s?.type === 'house' ? homeAt(w, t % w.w, Math.floor(t / w.w))?.spots.map((o) => o.kind) ?? [] : [])); }));
    expect([...kinds].sort()).toEqual(['arkada', 'balkon', 'lodzie', 'ochoz', 'podloubi', 'strecha']);
  });
});
