import { describe, expect, it } from 'vitest';
import { poolsOf } from '../src/render/clutterView';
import { housePlan } from '../src/render/housePlan';
import { structuresGeometry } from '../src/render/structureModels';
import { CENTER } from '../src/sim/clutter';
import { clock, skyAt } from '../src/sim/day';
import { doorAt, doorsOf, isShed, leanOf, SHED_HIGH, unitTiles, waysOf } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';
import { at, flat } from './houseHelpers';

const finite = (w: World): void => expect([...structuresGeometry(w).getAttribute('position').array].every(Number.isFinite)).toBe(true);
/** Hrad kolem dvora 4 × 4. */
const castle = (style = 'hradni'): World => custom(16, () => 1, { units: [{ kind: 'worker', x: 2, y: 2 }], structures: [4, 5, 6, 7, 8, 9].flatMap((y) => [4, 5, 6, 7, 8, 9].filter((x) => x === 4 || x === 9 || y === 4 || y === 9).map((x) => at(x, y, style, ['kamen', 'kamen', 'kamen']))) });

describe('průjezd na nádvoří', () => {
  it.each(['hradni', 'poustni_hrad'])('%s: uzavřené nádvoří má průjezd a dělník jím projde dovnitř i ven', (style) => {
    const w = castle(style);
    const [way, ...more] = waysOf(w).list;
    expect(more).toEqual([]);
    expect(way!.tiles.length).toBe(1);
    expect(doorsOf(w, unitTiles(w, 4, 4)).some((d) => d.back)).toBe(true);
    finite(w);
    for (const [x, y] of [[7, 7], [2, 2]] as const) {
      w.apply({ type: 'move', unit: w.units[0]!.id, x, y });
      run(w, 25);
      expect([Math.floor(w.units[0]!.x), Math.floor(w.units[0]!.y)]).toEqual([x, y]);
    }
  });
  it('vrata na zdi hradu určí, kudy průjezd povede, a zazdění ho odežene', () => {
    const w = castle();
    w.apply({ type: 'houseDoor', tile: w.tile(9, 6), side: 0, floor: 0, kind: 'vrata' });
    expect(waysOf(w).list.map((v) => [v.tiles, v.out])).toEqual([[[[9, 6]], 0]]);
    w.apply({ type: 'houseDoor', tile: w.tile(9, 6), side: 0, floor: 0, kind: 'zadne' });
    expect(waysOf(w).list[0]!.tiles).not.toEqual([[9, 6]]);
  });
  it('dvůr s bránou ani městské domy průjezd nepotřebují', () => {
    const w = castle();
    w.apply({ type: 'erase', tiles: [w.tile(4, 6)] });
    for (let i = 0; i < 3; i++) if (w.structureAt(4, 6)) w.apply({ type: 'erase', tiles: [w.tile(4, 6)] });
    expect(waysOf(w).list).toEqual([]);
    expect(waysOf(castle('mestska')).list).toEqual([]);
  });
});

describe('paláce', () => {
  const block = (nx: number, floors: string[], extra = {}): World => { const w = flat([]); for (let k = 0; k < floors.length; k++) w.apply({ type: 'build', structure: 'house', tiles: Array.from({ length: nx * 3 }, (_, i) => w.tile(4 + (i % nx), 4 + Math.floor(i / nx))), free: true, spec: { style: 'mestska', material: floors[k]!, big: true, ...extra } }); return w; };
  const grand = (w: World): boolean => housePlan(w, unitTiles(w, 4, 4)).grand;
  it('vysoká okna má jen velký jednolitý dům, hráč to může změnit', () => {
    const stone = ['kamen', 'cihla', 'cihla'];
    expect(grand(block(1, stone))).toBe(false);
    for (const tall of [true, false]) { const w = block(4, stone, { tall }); expect(grand(w)).toBe(tall); finite(w); }
    const w = block(4, stone);
    w.apply({ type: 'dress', tiles: [w.tile(4, 4)], tall: true, quoins: true });
    expect(unitTiles(w, 4, 4).every(([x, y]) => w.structureAt(x, y)!.house!.tall && w.structureAt(x, y)!.house!.quoins)).toBe(true);
    w.apply({ type: 'dress', tiles: [w.tile(5, 5)], tall: null });
    expect(w.structureAt(4, 4)!.house!.tall).toBeUndefined();
  });
});

describe('ručně umístěné dveře', () => {
  it('dům má právě ty dveře, které dostal, a po zrušení zase svoje', () => {
    const w = flat([at(5, 5, 'mestska', ['kamen', 'cihla'])]);
    const own = doorsOf(w, unitTiles(w, 5, 5));
    for (const d of [0, 1, 2, 3]) {
      w.apply({ type: 'houseDoor', tile: w.tile(5, 5), side: d, floor: 0, kind: 'dvere' });
      expect(doorsOf(w, unitTiles(w, 5, 5)).some((e) => e.d === d)).toBe(true);
      expect(doorsOf(w, unitTiles(w, 5, 5)).length).toBe(d + 1);
    }
    w.apply({ type: 'houseDoor', tile: w.tile(5, 5), side: 2, floor: 1, kind: 'vrata' });
    finite(w);
    for (const d of [0, 1, 2, 3]) w.apply({ type: 'houseDoor', tile: w.tile(5, 5), side: d, floor: 0, kind: null });
    expect(doorsOf(w, unitTiles(w, 5, 5))).toEqual(own);
    expect(doorAt(w, 5, 5, 2, 1)).toBe('vrata');
  });
  it('do zdi mezi domy a nad střechu dveře nejdou', () => {
    const w = flat([at(5, 5, 'mestska', ['kamen']), at(6, 5, 'mestska', ['kamen'])]);
    w.apply({ type: 'houseDoor', tile: w.tile(5, 5), side: 0, floor: 0, kind: 'dvere' });
    w.apply({ type: 'houseDoor', tile: w.tile(5, 5), side: 2, floor: 1, kind: 'dvere' });
    expect(w.structureAt(5, 5)!.house!.doors).toBeUndefined();
    expect(w.events.length).toBe(2);
  });
});

describe('kůlny', () => {
  it('ve městě je kůlnou každá přízemní dřevěná stavba, na vsi jen přilepená', () => {
    const w = flat([at(5, 5, 'mestska', ['kamen', 'cihla']), at(5, 6, 'mestska', ['drevo']), at(9, 9, 'mestska', ['drevo', 'drevo']), at(2, 10, 'vesnicka', ['drevo']), at(5, 10, 'vesnicka', ['drevo'])]);
    for (const x of [1, 2, 3]) w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(x, 11)], free: true, spec: { kind: 'kamen', thick: 1, high: 1, auto: false } });
    expect([[5, 5], [5, 6], [9, 9], [2, 10], [5, 10]].map(([x, y]) => isShed(w, x!, y!))).toEqual([false, true, false, true, false]);
    expect(leanOf(w, [[5, 6]])?.d).toBe(3);
    expect(leanOf(w, [[2, 10]])?.d).toBe(1);
    expect(housePlan(w, [[5, 6]]).rule.floorHeight).toBe(SHED_HIGH);
    finite(w);
  });
});

describe('den a noc', () => {
  it('v noci se svítí, ve dne ne a čas běží jen se souhlasem', () => {
    const w = flat([]);
    expect(skyAt(rules.weather, { ...w.climate, time: 0 }).night).toBe(true);
    expect(skyAt(rules.weather, { ...w.climate, time: 12 }).night).toBe(false);
    const { time } = w.climate;
    run(w, 3);
    expect(w.climate.time).toBe(time);
    w.climate.flows = true;
    run(w, 3);
    expect(w.climate.time).toBeGreaterThan(time);
    expect(clock(14.5)).toBe('14:30');
  });
});

it('vedlejší bazény se spojí v jeden, jiný druh zůstane zvlášť', () => {
  const w = new World(loadMap('zahrady'), rules);
  w.clutter.clear();
  for (const [x, kind] of [[5, 'nadrz_gotika'], [6, 'nadrz_gotika'], [7, 'bazen_islam']] as const) w.clutter.set(w.tile(x, 5) * 8 + CENTER, kind);
  const pools = [...poolsOf(w, w.clutter).values()].map((p) => p.joins.filter(Boolean).length);
  expect(pools).toEqual([1, 1, 0]);
});
