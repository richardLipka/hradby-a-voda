import { describe, expect, it } from 'vitest';
import { evaporationAt, validateRules } from '../src/sim/rules';
import { type Climate, type MapFile, World } from '../src/sim/world';
import { custom, rules, run, world } from './helpers';

const SOILS = Object.entries(rules.soils);
/** Uzavřená rovná nádrž 10×10 s vodou hlubokou 0,4 na jednom povrchu. */
function pool(code: string, climate: Partial<Climate>, water = true): World {
  const extra: Partial<MapFile> = { soils: Array.from({ length: 16 }, () => code.repeat(16)), climate };
  if (water) extra.water = [{ x: 2, y: 2, w: 12, h: 12, level: 0.8 }];
  return custom(16, (x, y) => (x > 2 && y > 2 && x < 14 && y < 14 ? 0 : 5), extra);
}
const total = (w: World): number => w.water.volume() + w.water.soilVolume();

describe('vsakování', () => {
  it.each(SOILS)('%s: vsákne tolik, kolik má, a nic se neztratí', (_id, s) => {
    const w = pool(s.code, { soaking: true });
    const start = w.water.volume();
    run(w, 10);
    const soaked = start - w.water.volume();
    if (s.soak === 0) expect(soaked).toBeCloseTo(0, 9);
    else expect(soaked).toBeGreaterThan(0);
    expect(w.water.soilVolume() + w.water.percolated).toBeCloseTo(soaked, 9);
    expect(w.water.balanceError()).toBeCloseTo(0, 9);
  });

  it('písek pohltí vodu nejrychleji, pak tráva, jíl a skála vůbec', () => {
    const left = ['p', 't', 'j', 's'].map((c) => { const w = pool(c, { soaking: true }); run(w, 15); return w.water.volume(); });
    expect(left).toEqual([...left].sort((a, b) => a - b));
    expect(new Set(left).size).toBe(4);
  });

  it('nasycená půda už pustí jen to, co odteče do hloubky', () => {
    const w = pool('t', { soaking: true });
    run(w, 60); // kapacita 0,12 se rychlostí 0,004 naplní za 30 s
    const v = w.water.volume();
    run(w, 10);
    const rate = (v - w.water.volume()) / 10;
    expect(rate).toBeLessThan(0.0006 * 16 * 16);
    expect(rate).toBeGreaterThan(0);
  });

  it('pod stavbou se nevsakuje', () => {
    const w = pool('p', { soaking: true }, false);
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(8, 8)], free: true });
    w.apply({ type: 'climate', change: { rain: 0.006 } });
    run(w, 5);
    expect(w.water.moisture[w.cellAt(8.5, 8.5)]).toBe(0);
    expect(w.water.moisture[w.cellAt(6.5, 6.5)]).toBeGreaterThan(0);
  });
});

describe('odpařování', () => {
  it('roste s teplotou a v mrazu ustane', () => {
    const lost = [-5, 10, 20, 30, 40].map((temperature) => {
      const w = pool('s', { evaporation: true, temperature });
      const v = w.water.volume();
      run(w, 10);
      expect(v - w.water.volume()).toBeCloseTo(w.water.evaporated, 9);
      return w.water.evaporated;
    });
    expect(lost[0]).toBe(0);
    for (let i = 1; i < lost.length; i++) expect(lost[i]!).toBeGreaterThan(lost[i - 1]!);
  });

  it('mezi hodnotami v JSON počítá přímku', () => {
    expect(evaporationAt(rules.weather, 15)).toBeCloseTo(0.0007, 12);
    expect(evaporationAt(rules.weather, 99)).toBe(0.0045);
  });

  it('kaluž zmizí úplně a pak vysychá i půda', () => {
    const w = custom(12, () => 1, { climate: { rain: 0.006, soaking: true, evaporation: true, temperature: 40 } });
    run(w, 10);
    w.apply({ type: 'climate', change: { rain: 0 } });
    run(w, 8);
    expect(w.water.volume()).toBe(0);
    const m = w.water.soilVolume();
    run(w, 5);
    expect(w.water.soilVolume()).toBeLessThan(m);
    expect(w.water.balanceError()).toBeCloseTo(0, 9);
  });
});

describe('déšť', () => {
  it('padá všude stejně, i na střechy', () => {
    const w = pool('s', { rain: 0.006 }, false);
    run(w, 10);
    let cells = 0;
    for (let i = 0; i < w.water.n; i++) if (!w.water.sea[i]) cells++;
    expect(w.water.rained).toBeCloseTo(0.006 * 10 * cells * 0.04, 9);
    expect(total(w) + w.water.drained).toBeCloseTo(w.water.rained, 9);
  });

  it('stéká ze svahu dolů', () => {
    const w = custom(20, (x) => Math.max(0, Math.min(5, 6 - Math.round(x / 2))), { soils: Array.from({ length: 20 }, () => 's'.repeat(20)), climate: { rain: 0.006 } });
    run(w, 20);
    expect(w.depthAt(5.5, 10.5)).toBeGreaterThan(0);
    expect(w.depthAt(12.3, 10.5)).toBeGreaterThan(3 * w.depthAt(5.5, 10.5));
    expect(w.water.qx[w.cellAt(6.5, 10.5)]!).toBeGreaterThan(0);
  });

  it('naplní jezero v horách', () => {
    const w = world('dest');
    run(w, 40);
    expect(w.depthAt(20, 28)).toBeGreaterThan(0.05);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-8);
  });
});

describe('povrch a počasí v datech', () => {
  it('chyba v JSON se ohlásí', () => {
    const bad = structuredClone(rules);
    bad.soils.pisek!.code = 't';
    bad.weather.evaporation = [[10, 1], [5, 1]];
    expect(validateRules(bad)).toHaveLength(2);
  });

  it('uloží se do hry i do mapy a hra pokračuje bitově stejně', () => {
    const a = world('dest');
    a.apply({ type: 'soil', tiles: [a.tile(5, 5)], soil: 'pisek' });
    a.apply({ type: 'climate', change: { temperature: 31 } });
    run(a, 5);
    const b = World.load(JSON.parse(JSON.stringify(a.save())), rules);
    run(a, 5); run(b, 5);
    expect(b.save()).toEqual(a.save());
    const m = a.toMap('x', 'X', '');
    expect(m.soils![5]![5]).toBe('p');
    expect(m.climate!.temperature).toBe(31);
  });

  it('hra uložená před přidáním počasí jde načíst', () => {
    const old = JSON.parse(JSON.stringify(world('nadrz').save()));
    delete old.soils; delete old.climate;
    for (const k of ['moisture', 'rained', 'evaporated', 'percolated']) delete old.water[k];
    const w = World.load(old, rules);
    const v = w.water.volume();
    run(w, 2);
    expect(w.water.volume()).toBeCloseTo(v, 9);
  });
});
