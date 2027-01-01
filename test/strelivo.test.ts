import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { outline } from '../src/sim/army/ranges';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, rules, run } from './helpers';

const one = (w: World, x: number, y: number, kind: string, side = 0, rank = 1): number => { w.apply({ type: 'recruit', x, y, kind, side, rank, place: { floor: 0 } }); return w.units.at(-1)!.id; };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
/** Stroj s obsluhou, která už u něj stojí. */
function manned(kind: string, men: number, x = 8, y = 10): { w: World; id: number } {
  const w = custom(34, () => 2);
  const id = one(w, x, y, kind);
  for (let i = 0; i < men; i++) one(w, x - 1, y, 'swordsman');
  order(w, [id], { do: 'crew', on: true });
  run(w, 4);
  expect(w.army.siege.state(unit(w, id))!.ready).toBe(men);
  return { w, id };
}
const fired = (w: World, seconds: number): number => { const seen = new Set<number>(); run(w, seconds, () => { for (const s of w.army.battle.shots) seen.add(s.id); }); return seen.size; };

describe('nabíjení', () => {
  it('nabije jen plná obsluha, nabitou ránu vystřelí i jeden', () => {
    for (const [kind, full] of [['trebuchet', 5], ['ballista', 3]] as const) {
      const few = manned(kind, 1);
      order(few.w, [few.id], { do: 'spot', node: few.w.tile(15, 10) });
      expect(few.w.events.map((e) => e.text).join()).toMatch('plná obsluha');
      expect(fired(few.w, 30), kind).toBe(1);
      const almost = manned(kind, full - 1);
      order(almost.w, [almost.id], { do: 'spot', node: almost.w.tile(15, 10) });
      expect(fired(almost.w, 30), kind).toBe(1);
      const all = manned(kind, full);
      order(all.w, [all.id], { do: 'spot', node: all.w.tile(15, 10) });
      expect(fired(all.w, 30), kind).toBeGreaterThan(3);
    }
  });
  it('vybitý stroj zůstane vybitý i po uložení', () => {
    const { w, id } = manned('trebuchet', 1);
    order(w, [id], { do: 'spot', node: w.tile(15, 10) });
    run(w, 3);
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(r, 1);
    expect(r.army.siege.state(unit(r, id))!.loaded).toBeLessThan(0.1);
  });
});

describe('hořící stroje', () => {
  it('bez obsluhy shoří, obsluha ho uhasí a mezitím nestřílí', () => {
    const empty = manned('trebuchet', 0);
    empty.w.army.siege.light(unit(empty.w, empty.id));
    run(empty.w, 60);
    expect(unit(empty.w, empty.id)).toBeUndefined();
    const { w, id } = manned('trebuchet', 5);
    w.army.siege.light(unit(w, id));
    order(w, [id], { do: 'spot', node: w.tile(15, 10) });
    expect(fired(w, 1)).toBe(0);
    // Oheň přežije uložení.
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(r, 0.2);
    expect(r.army.siege.burning(unit(r, id))).toBeGreaterThan(0);
    run(w, 15);
    expect(w.army.siege.burning(unit(w, id))).toBe(0);
    expect(w.army.health(unit(w, id))).toBeGreaterThan(0.85);
  });
  it('zápalné šípy stroj časem zapálí, obyčejné nikdy; chytá hůř než dům', () => {
    const { combat } = rules;
    expect(combat.blaze.hit).toBeLessThan(combat.shooting.kindle);
    const burnt = (flame: boolean): boolean => {
      const w = custom(20, () => 2);
      const t = one(w, 13, 10, 'trebuchet', 1);
      const men = Array.from({ length: 9 }, () => one(w, 8, 10, 'archer'));
      order(w, men, { do: 'flame', on: flame });
      order(w, men, { do: 'target', unit: t });
      let on = false;
      run(w, 40, () => { const u = unit(w, t); on ||= u !== undefined && w.army.siege.burning(u) > 0; });
      return on;
    };
    expect([burnt(true), burnt(false)]).toEqual([true, false]);
  });
  it('zápalné šípy umí každý lučištník, kušičník ne; zkrátí mu dostřel a zpomalí ho', () => {
    const w = custom(16, () => 2);
    const [a, h, c] = [one(w, 5, 5, 'archer'), one(w, 6, 5, 'archer', 0, 5), one(w, 7, 5, 'crossbow')];
    const gun = (id: number): { range: number; reload: number } => w.army.battle.gun(unit(w, id))!;
    const was = [gun(a), gun(h)];
    order(w, [a, h, c], { do: 'flame', on: true });
    expect([a, h, c].map((id) => w.army.battle.flaming(unit(w, id)))).toEqual([true, true, false]);
    expect(gun(a).range).toBeLessThan(was[0]!.range);
    expect(gun(a).reload).toBeGreaterThan(was[0]!.reload);
    expect(gun(h)).toEqual(was[1]);
    order(w, [c], { do: 'flame', on: true });
    expect(w.events.map((e) => e.text).join()).toMatch('jen lučištníci');
  });
});

describe('střely trebuchetu', () => {
  it('zápalná založí požár, kámen ne', () => {
    const lit = (load: string): boolean => {
      const { w, id } = manned('trebuchet', 5);
      w.apply({ type: 'field', tiles: Array.from({ length: 49 }, (_, i) => w.tile(13 + (i % 7), 7 + Math.floor(i / 7))), crop: 'psenice' } as never);
      order(w, [id], { do: 'load', load });
      order(w, [id], { do: 'spot', node: w.tile(16, 10) });
      run(w, 45);
      return w.fire !== null && (w.fire.burning > 0 || w.fire.scorched > 0);
    };
    expect([lit('ohen'), lit('kamen')]).toEqual([true, false]);
  });
  it('mrtvá kráva otráví lidi v mraku na obou stranách, kdo stojí dál, je zdravý', () => {
    const { w, id } = manned('trebuchet', 5);
    order(w, [id], { do: 'load', load: 'krava' });
    expect(w.army.siege.state(unit(w, id))!.loaded).toBeLessThan(0.1);
    order(w, [id], { do: 'spot', node: w.tile(17, 10) });
    const [foe, own, far] = [one(w, 17, 11, 'worker', 1), one(w, 17, 9, 'worker', 0), one(w, 25, 20, 'worker', 1)];
    let cloud = false;
    run(w, 20, () => { cloud ||= w.army.battle.clouds.length > 0; });
    expect(cloud).toBe(true);
    for (const n of [foe, own]) { const u = w.units.find((o) => o.id === n); expect(!u || w.army.health(u) < 0.9).toBe(true); }
    expect(w.army.health(unit(w, far))).toBe(1);
    // Otrava i zvolená střela zůstanou v souboru.
    const sick = one(w, 17, 10, 'swordsman');
    run(w, 1);
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(r.army.soldier(unit(r, sick)).sick).toBeGreaterThan(5);
    expect(r.army.siege.state(unit(r, id))!.load).toBe('krava');
    const hp = r.army.hp(unit(r, sick));
    run(r, 20);
    expect(r.army.hp(unit(r, sick))).toBeLessThan(hp - 10);
    expect(r.army.soldier(unit(r, sick)).sick).toBeUndefined();
  });
  it('totéž na křivé síti', () => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 9, uvolnit: 0 });
    const os = new Osada(g, rules);
    os.voda = new Krajina(g, rules, rovina(g));
    const o = prazdna();
    const lit: number[] = [];
    const b = (x: number, z: number): number => nejblizsiBunka(g, x + 0.5, z + 0.5);
    const p: Postavy = new Postavy(os, () => o, () => {}, () => p.zapomen(), (n) => lit.push(n));
    const m = p.postav('trebuchet', { b: b(-5, 0), patro: 0 })!;
    for (let i = 0; i < 5; i++) p.postav('swordsman', { b: b(-6, 0), patro: 0 });
    const step = (s: number): void => { for (let i = 0; i < s * 10; i++) p.krok(0.1); };
    p.rozkaz([m.id], { do: 'load', load: 'krava' });
    p.rozkaz([m.id], { do: 'spot', node: b(4, 0) });
    const foe = p.postav('swordsman', { b: b(4, 1), patro: 0 }, 1)!;
    step(20);
    expect(p.vojsko.health(foe)).toBeLessThan(0.95);
    p.rozkaz([m.id], { do: 'load', load: 'ohen' });
    step(40);
    expect(lit.length).toBeGreaterThan(0);
    expect(p.vojsko.outline([m.id]).length).toBeGreaterThan(50);
  });
});

describe('obrysy dostřelu', () => {
  const gun = { range: 6, far: 8, least: 1 };
  it('na rovině jsou to tři kruhy, do nížiny se natáhnou', () => {
    const flat = outline([{ at: { x: 0, y: 0, h: 0 }, gun }], () => 0);
    for (const [zone, r] of [['least', 1], ['aimed', 6], ['far', 8]] as const) { const l = flat.filter((e) => e.zone === zone); expect(l).toHaveLength(96); for (const e of l) expect(Math.hypot(e.a.x, e.a.y)).toBeCloseTo(r); }
    const hill = outline([{ at: { x: 0, y: 0, h: 3 }, gun }], (x) => (x > 2 ? 0 : 3)).filter((e) => e.zone === 'far');
    expect(Math.max(...hill.map((e) => e.a.x))).toBeGreaterThan(10);
    expect(Math.min(...hill.map((e) => e.a.x))).toBeCloseTo(-8);
  });
  it('skupina má jeden společný obrys a mimo mapu se nekreslí', () => {
    const two = outline([{ at: { x: 0, y: 0, h: 0 }, gun }, { at: { x: 5, y: 0, h: 0 }, gun }], () => 0);
    for (const e of two) if (e.zone === 'aimed') for (const x of [0, 5]) expect(Math.hypot(e.a.x - x, e.a.y)).toBeGreaterThan(5.99);
    expect(outline([{ at: { x: 0, y: 0, h: 0 }, gun }], (x) => (x > 0 ? -Infinity : 0)).every((e) => e.a.x <= 1e-9)).toBe(true);
  });
});
