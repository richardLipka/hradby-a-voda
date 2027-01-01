import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { type Clovek, Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, rules, run } from './helpers';

const squad = (w: World, x: number, y: number, kind: string, side = 0, rank = 1): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, rank, squad: true, place: { floor: 0 } }); return w.units.slice(n).map((u) => u.id); };
const one = (w: World, x: number, y: number, kind: string, side = 0, rank = 1, floor: 0 | 1 = 0): number => { w.apply({ type: 'recruit', x, y, kind, side, rank, place: { floor } }); return w.units.at(-1)!.id; };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
const mean = (w: World, ids: number[]): [number, number] => { const l = w.units.filter((u) => ids.includes(u.id)); return [l.reduce((n, u) => n + u.x, 0) / l.length, l.reduce((n, u) => n + u.y, 0) / l.length]; };
const row = (w: World, y: number, a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => w.tile(a + i, y));

describe('cesty a déšť', () => {
  const walk = (road: string | null, rain: number, season = 'summer'): number => {
    const w = custom(30, () => 2);
    if (road) w.apply({ type: 'road', tiles: row(w, 10, 2, 27), road, free: true } as never);
    w.climate.rain = rain; w.climate.season = season as never; if (season === 'winter') w.climate.temperature = -5;
    const id = one(w, 3, 10, 'worker');
    w.apply({ type: 'move', unit: id, x: 26, y: 10 });
    const x = unit(w, id).x;
    run(w, 4);
    return unit(w, id).x - x;
  };
  it('po zpevněné cestě se jde rychleji a v dešti stejně, půda se rozmočí', () => {
    const [soil, mud, stone, wet, path, pathWet] = [walk(null, 0), walk(null, 0.003), walk('kamenna', 0), walk('kamenna', 0.003), walk('pesina', 0), walk('pesina', 0.003)];
    expect(stone / soil).toBeCloseTo(1.2, 1);
    expect(wet).toBeCloseTo(stone, 2);
    expect(mud / soil).toBeCloseTo(0.65, 1);
    expect(path).toBeGreaterThan(soil);
    expect(pathWet).toBeLessThan(soil);
    // Za mrazu sněží a zem zůstane tvrdá.
    expect(walk(null, 0.003, 'winter')).toBeCloseTo(soil, 1);
  });
  it('totéž na křivé síti a cesta se vyplatí i kousek oklikou', () => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 8, uvolnit: 0 });
    const t = rovina(g);
    const os = new Osada(g, rules);
    os.vysky = t.urovne;
    os.voda = new Krajina(g, rules, t);
    const o = prazdna();
    const b = (x: number, z: number): number => nejblizsiBunka(g, x + 0.5, z + 0.5);
    for (let x = -7; x < 7; x++) o.cesty.set(b(x, 1), 'kamenna');
    const go = (z: number, dest: number): number => {
      const p = new Postavy(os, () => o);
      p.dest = dest;
      const u = p.postav('worker', { b: b(-6, z), patro: 0 })!;
      p.jit(u, b(5, z), false);
      const x = u.misto[0];
      for (let i = 0; i < 40; i++) p.krok(0.1);
      return u.misto[0] - x;
    };
    expect(go(1, 0) / go(-4, 0)).toBeCloseTo(1.2, 1);
    expect(go(1, 0.003)).toBeCloseTo(go(1, 0), 2);
    expect(go(-4, 0.003)).toBeLessThan(go(-4, 0) * 0.72);
    const p = new Postavy(os, () => o);
    const u = p.postav('worker', { b: b(-6, 0), patro: 0 })!;
    p.jit(u, b(5, 0), false);
    expect(u.cesta.filter((n) => o.cesty.has(n)).length).toBeGreaterThan(8);
  });
});

describe('opatrný pohyb', () => {
  it('obejde pole, ostatní jím projdou', () => {
    const over = (careful: boolean): number => {
      const w = custom(20, () => 2);
      w.apply({ type: 'field', tiles: Array.from({ length: 15 }, (_, i) => w.tile(8 + (i % 3), 6 + Math.floor(i / 3))), crop: 'psenice' } as never);
      expect([...w.fields].filter((k) => k > 0)).toHaveLength(15);
      const id = one(w, 4, 8, 'archer');
      order(w, [id], { do: 'careful', on: careful });
      w.apply({ type: 'march', units: [id], node: w.tile(14, 8) });
      let n = 0;
      run(w, 20, () => { const u = unit(w, id); if (w.fields[w.tile(Math.floor(u.x), Math.floor(u.y))]! > 0) n++; });
      expect(unit(w, id).x).toBeGreaterThan(14);
      expect(World.load(JSON.parse(JSON.stringify(w.save())), rules).army.careful(unit(w, id))).toBe(careful);
      return n;
    };
    expect(over(false)).toBeGreaterThan(20);
    expect(over(true)).toBe(0);
  });
  it('na terase jde po pěšině, na křivé síti taky', () => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 8, uvolnit: 0 });
    const t = rovina(g);
    g.P.forEach(([, z], i) => { t.urovne[i] = Math.round(5 - z / 2); });
    const os = new Osada(g, rules);
    os.vysky = t.urovne;
    os.voda = new Krajina(g, rules, t);
    const o = prazdna();
    const b = (x: number, z: number): number => nejblizsiBunka(g, x + 0.5, z + 0.5);
    for (let x = -4; x < 4; x++) for (let z = -3; z < 3; z++) o.pole.set(b(x, z), 'vinice');
    const off = (careful: boolean): { trail: number[][]; u: Clovek } => {
      const p = new Postavy(os, () => o);
      const u = p.postav('archer', { b: b(0, 4), patro: 0 })!;
      p.rozkaz([u.id], { do: 'careful', on: careful });
      p.pochod([u.id], { b: b(0, -5), patro: 0 });
      const trail: number[][] = [];
      for (let i = 0; i < 300; i++) { p.krok(0.1); if (o.pole.has(u.b) && u.misto[2] > -2.5 && u.misto[2] < 2.5) trail.push([...u.misto]); }
      expect(u.misto[2]).toBeLessThan(-4);
      return { trail, u };
    };
    const beside = ({ trail }: { trail: number[][] }): number => trail.filter(([x]) => { const f = x! - Math.floor(x!); return Math.min(f, 1 - f) < 0.25; }).length / Math.max(1, trail.length);
    expect(beside(off(false))).toBeLessThan(0.3);
    const care = off(true);
    expect(care.trail.length).toBeGreaterThan(5);
    expect(beside(care)).toBeGreaterThan(0.9);
  });
});

describe('míra agrese', () => {
  it('pluk vyrazí jen na určenou vzdálenost a od svého místa se nevzdálí', () => {
    const w = custom(40, () => 2);
    const ids = [...squad(w, 10, 14, 'swordsman', 0, 5), ...squad(w, 10, 16, 'swordsman', 0, 5)];
    order(w, ids, { do: 'enroll' });
    order(w, ids, { do: 'zeal', reach: 6, stray: 8 });
    run(w, 8);
    const [x0] = mean(w, ids);
    const foe = one(w, 15, 15, 'hussar', 1);
    order(w, [foe], { do: 'stay', on: true });
    order(w, [foe], { do: 'fire', free: false });
    let far = 0;
    w.apply({ type: 'march', units: [foe], node: w.tile(36, 15) });
    run(w, 12, () => { for (const id of ids) far = Math.max(far, unit(w, id).x - x0); });
    expect(far).toBeGreaterThan(1.5);
    expect(far).toBeLessThan(12);
    run(w, 25);
    expect(Math.abs(mean(w, ids)[0] - x0)).toBeLessThan(0.7);
    expect(w.units.filter((u) => ids.includes(u.id)).every((u) => Math.abs(u.x - x0) < 4)).toBe(true);
  });
  it('držet: nikdo se nehne; střelci střílejí jen tak daleko, jak smějí', () => {
    const w = custom(30, () => 2);
    const ids = [...squad(w, 8, 10, 'swordsman'), ...squad(w, 7, 10, 'archer')];
    order(w, ids, { do: 'enroll' });
    order(w, ids, { do: 'zeal', reach: 0, stray: 0, fire: 3 });
    run(w, 8);
    const before = mean(w, ids);
    const foes = squad(w, 13, 10, 'spearman', 1);
    order(w, foes, { do: 'stay', on: true });
    run(w, 6);
    expect(w.army.battle.shots).toHaveLength(0);
    expect(Math.hypot(mean(w, ids)[0] - before[0], mean(w, ids)[1] - before[1])).toBeLessThan(0.1);
    order(w, ids, { do: 'zeal', fire: 0 });
    run(w, 6);
    expect(w.units.filter((u) => foes.includes(u.id)).some((u) => w.army.health(u) < 1)).toBe(true);
  });
});

describe('ústup a úprk', () => {
  const scene = (x = 23): { w: World; ids: number[]; foes: number[] } => {
    const w = custom(50, () => 2);
    const ids = [...squad(w, 20, 24, 'swordsman', 0, 3), ...squad(w, 18, 24, 'archer', 0, 3)];
    order(w, ids, { do: 'enroll' });
    w.army.wholeTroop(ids)!.facing = 0;
    run(w, 6);
    const foes = [...squad(w, x, 24, 'swordsman', 1), ...squad(w, x, 25, 'swordsman', 1)];
    return { w, ids, foes };
  };
  it('ústup je pomalý, čelem k soupeři a střelci ho kryjí', () => {
    const { w, ids } = scene(26);
    const x = mean(w, ids)[0];
    order(w, ids, { do: 'withdraw' });
    let [covered, shots, facing, all] = [0, 0, 0, 0];
    run(w, 6, () => { for (const id of ids) { const u = w.units.find((o) => o.id === id); if (!u) continue; const s = w.army.soldier(u); if (s.cover) covered++; if (s.retreat && !s.cover && u.path.length > 0) { all++; if (u.heading[0] > 0) facing++; } } shots = Math.max(shots, w.army.battle.shots.length); });
    expect(mean(w, ids)[0]).toBeLessThan(x - 1);
    expect(covered).toBeGreaterThan(0);
    expect(shots).toBeGreaterThan(0);
    expect(facing / all).toBeGreaterThan(0.8);
    order(w, ids, { do: 'halt' });
    expect(w.units.some((u) => w.army.soldier(u).retreat)).toBe(false);
  });
  it('úprk je nejrychlejší a nestřílí se při něm; skončí, až je soupeř daleko', () => {
    const { w, ids, foes } = scene();
    order(w, foes, { do: 'stay', on: true });
    const x = mean(w, ids)[0];
    order(w, ids, { do: 'flee' });
    let fired = false;
    run(w, 4, () => { if (w.army.battle.shots.some((s) => ids.includes(s.by) && s.age === 0)) fired = true; });
    expect(x - mean(w, ids)[0]).toBeGreaterThan(5);
    expect(fired).toBe(false);
    run(w, 30);
    expect(w.units.filter((u) => ids.includes(u.id)).some((u) => w.army.soldier(u).retreat)).toBe(false);
    expect(mean(w, foes)[0] - mean(w, ids)[0]).toBeGreaterThan(9);
  });
  it('klik při ústupu určí, kam', () => {
    const { w, ids, foes } = scene();
    order(w, foes, { do: 'stay', on: true });
    order(w, ids, { do: 'flee' });
    w.apply({ type: 'march', units: ids, node: w.tile(20, 40) });
    expect(w.army.soldier(unit(w, ids[0]!)).retreat).toBe('flee');
    run(w, 25);
    expect(mean(w, ids)[1]).toBeGreaterThan(37);
  });
  it('bez soupeře není před kým couvat', () => {
    const w = custom(20, () => 2);
    const ids = squad(w, 10, 10, 'archer');
    order(w, ids, { do: 'withdraw' });
    expect(w.events.at(-1)!.text).toMatch('není před kým');
  });
});

describe('střelba z hradby a na místo', () => {
  const walled = (): World => {
    const w = custom(24, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: row(w, 10, 4, 20), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    return w;
  };
  it('k patě vlastní hradby se nedostřelí, dál a ze sousední hradby ano', () => {
    const hit = (x: number, y: number): boolean => {
      const w = walled();
      one(w, 12, 10, 'archer', 0, 5, 1);
      const foe = one(w, x, y, 'spearman', 1);
      order(w, [foe], { do: 'stay', on: true });
      run(w, 15);
      return !w.units.some((u) => u.id === foe) || w.army.health(unit(w, foe)) < 1;
    };
    expect(hit(12, 11)).toBe(false);
    expect(hit(12, 14)).toBe(true);
    expect(hit(16, 11)).toBe(true);
  });
  it('pálí na čtverec, i když na mapě nikdo není, a dojde si blíž', () => {
    const w = custom(30, () => 2);
    const ids = squad(w, 5, 10, 'archer', 0, 2);
    order(w, ids, { do: 'spot', node: w.tile(18, 10) });
    const land: [number, number][] = [];
    run(w, 20, () => { for (const s of w.army.battle.shots) if (s.age >= s.time) land.push([s.to.x, s.to.y]); });
    expect(land.length).toBeGreaterThan(10);
    expect(land.every(([x, y]) => Math.hypot(x - 18.5, y - 10.5) < 0.55)).toBe(true);
    // Kdo tam zrovna stojí, toho to zasáhne.
    const foes = squad(w, 18, 10, 'worker', 1);
    for (const id of foes) order(w, [id], { do: 'stay', on: true });
    run(w, 15);
    expect(foes.some((id) => { const u = w.units.find((o) => o.id === id); return !u || w.army.health(u) < 1; })).toBe(true);
    order(w, ids, { do: 'halt' });
    run(w, 8);
    expect(w.units.filter((u) => ids.includes(u.id)).some((u) => w.army.soldier(u).spot)).toBe(false);
  });
  it('zápalné šípy na místo občas založí požár', () => {
    const w = custom(30, () => 2);
    w.apply({ type: 'field', tiles: Array.from({ length: 9 }, (_, i) => w.tile(12 + (i % 3), 9 + Math.floor(i / 3))), crop: 'psenice' } as never);
    const ids = squad(w, 8, 10, 'archer', 0, 5);
    order(w, ids, { do: 'flame', on: true });
    order(w, ids, { do: 'spot', node: w.tile(13, 10) });
    let [n, lit] = [0, 0];
    const seen = new Set<number>();
    run(w, 40, () => { for (const s of w.army.battle.shots) seen.add(s.id); if (lit === 0 && w.fire) { lit = seen.size; } n = seen.size; });
    expect(lit).toBeGreaterThan(0);
    expect(n).toBeGreaterThan(30);
  });
});
