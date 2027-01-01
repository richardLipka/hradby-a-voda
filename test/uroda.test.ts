import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { fireWeather } from '../src/sim/fuel';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { type Obec, Osada, prazdna } from '../src/sit/osada';
import { zasej } from '../src/sit/pokladani';
import { pozar, shor } from '../src/sit/pozar';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { kopieVrstev, nactiVrstvy, zapisVrstev } from '../src/sit/vrstvy';
import { custom, rules, run } from './helpers';

const one = (w: World, x: number, y: number, kind: string, side = 0): number => { w.apply({ type: 'recruit', x, y, kind, side, place: { floor: 0 } }); return w.units.at(-1)!.id; };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
const sow = (w: World, x0: number, y0: number, x1: number, y1: number, crop = 'psenice'): void => { const tiles: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push(w.tile(x, y)); w.apply({ type: 'field', tiles, crop }); };
const reload = (w: World): World => World.load(JSON.parse(JSON.stringify(w.save())), rules);
const said = (w: World): string => w.events.map((e) => e.text).join();
/** Rovina s řekou u levého kraje. */
const river = (): World => custom(24, (x) => (x >= 3 && x <= 4 ? 0 : 2), { water: [{ x: 3, y: 1, w: 1, h: 22, level: 1.5 }], climate: { temperature: 20 } });

describe('úroda na mapě', () => {
  it('spočítá, kolik zbývá, zvlášť obilí a zvlášť každou plodinu', () => {
    const w = custom(20, () => 2);
    expect(w.harvest()).toMatchObject({ total: 0, share: 1 });
    sow(w, 5, 5, 8, 8); sow(w, 11, 5, 12, 8, 'zeli');
    expect(w.harvest()).toMatchObject({ total: 24, left: 24, share: 1, grain: { total: 16, left: 16 }, crops: { zeli: { total: 8 } } });
    w.trample(w.tile(5, 5), 1);
    w.trample(w.tile(6, 5), 9);
    expect(w.harvest()).toMatchObject({ total: 24, left: 22.8, lost: 1, grain: { left: 14.8 } });
    // Na strništi není co zachraňovat.
    w.apply({ type: 'climate', change: { season: 'autumn' } } as never);
    expect(w.harvest().crops['psenice']).toBeUndefined();
  });
  it('pátý průchod vojáků políčko zničí, dělník neškodí', () => {
    const w = custom(20, () => 2);
    sow(w, 9, 1, 9, 18);
    const t = w.tile(9, 10);
    const walk = (id: number, x: number): void => { w.apply({ type: 'march', units: [id], node: w.tile(x, 10) }); run(w, 6); };
    const man = one(w, 7, 10, 'swordsman');
    for (let i = 1; i <= 4; i++) { walk(man, i % 2 ? 11 : 7); expect(w.worn.get(t)).toBe(i); }
    expect(w.cropLeft(t)).toBe('psenice');
    walk(man, 11);
    expect(w.cropLeft(t)).toBeNull();
    const before = w.harvest().left;
    const worker = one(w, 7, 12, 'worker');
    w.apply({ type: 'move', unit: worker, x: 11, y: 12 });
    run(w, 6);
    expect(Math.floor(unit(w, worker).x)).toBe(11);
    expect(w.harvest().left).toBe(before);
  });
  it('opatrný voják ve vinici nic neponičí', () => {
    for (const careful of [false, true]) {
      const w = custom(20, () => 2);
      sow(w, 9, 1, 9, 18, 'vinice');
      const man = one(w, 7, 10, 'swordsman');
      order(w, [man], { do: 'careful', on: careful });
      w.apply({ type: 'march', units: [man], node: w.tile(11, 10) });
      run(w, 8);
      expect(Math.floor(unit(w, man).x)).toBe(11);
      expect(w.worn.size).toBe(careful ? 0 : 1);
    }
  });
  it('vojáci na povel vydrancují celé pole, ale jen to jedno', () => {
    const w = custom(20, () => 2);
    sow(w, 8, 8, 10, 10); sow(w, 14, 8, 15, 9);
    const men = [one(w, 5, 9, 'swordsman'), one(w, 5, 10, 'archer'), one(w, 5, 11, 'worker')];
    order(w, men, { do: 'plunder', node: w.tile(2, 2) });
    expect(said(w)).toMatch('žádná úroda');
    order(w, men, { do: 'plunder', node: w.tile(9, 9) });
    run(w, 5);
    const back = reload(w);
    for (const m of [w, back]) {
      run(m, 45);
      expect(m.harvest()).toMatchObject({ total: 13, left: 4, lost: 9 });
      expect(m.units.every((u) => m.army.soldier(u).chore === undefined)).toBe(true);
    }
    order(w, [men[2]!], { do: 'plunder', node: w.tile(14, 8) });
    expect(said(w)).toMatch('jen vojáci');
  });
  it('shořelé pole se počítá jako ztracené a všechno přežije uložení i krok zpět', () => {
    const w = custom(20, () => 2, { climate: { temperature: 34 } });
    sow(w, 6, 6, 9, 9);
    const mark = w.mark();
    w.trample(w.tile(6, 6), 2);
    w.apply({ type: 'ignite', tiles: [w.tile(9, 9)] });
    for (let i = 0; i < 300; i++) w.fire!.step(1 / 3, fireWeather(w.climate));
    const h = w.harvest();
    expect(h.total).toBe(16);
    expect(h.left).toBeLessThan(15);
    expect(reload(w).harvest()).toEqual(h);
    expect(new World(w.toMap('a', 'a', ''), rules).harvest()).toEqual(h);
    w.restore(mark);
    expect(w.harvest()).toMatchObject({ total: 16, left: 16 });
  });
  it('znovu oseté pole má plnou úrodu a vydrancované nehoří', () => {
    const w = custom(20, () => 2);
    sow(w, 6, 6, 6, 6);
    w.trample(w.tile(6, 6), 5);
    w.apply({ type: 'ignite', tiles: [w.tile(6, 6)] });
    expect(said(w)).toMatch('není co zapálit');
    sow(w, 6, 6, 6, 6);
    expect(w.harvest().share).toBe(1);
  });
});

describe('hašení kbelíky', () => {
  it('kbelík hasí asi napůl, hořlavé hůř', () => {
    const w = river();
    w.apply({ type: 'ignite', tiles: [w.tile(12, 12)] });
    expect(w.fire!.chance(w.tile(12, 12))).toBeCloseTo(0.5, 1);
    let out = 0;
    for (let i = 0; i < 400; i++) { w.apply({ type: 'ignite', tiles: [w.tile(12, 12)] }); if (w.splash(w.tile(12, 12))) out++; }
    expect(out / 400).toBeGreaterThan(0.4);
    expect(out / 400).toBeLessThan(0.6);
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(16, 16)], spec: { style: 'vesnicka', material: 'drevo' }, free: true } as never);
    w.apply({ type: 'ignite', tiles: [w.tile(16, 16)] });
    if (w.fire!.alight(w.tile(16, 16))) expect(w.fire!.chance(w.tile(16, 16))).toBeLessThan(0.45);
  });
  it('pěší nosí vodu, oheň uhasí a vrátí se', () => {
    const w = river();
    const men = [6, 8, 10, 12, 14, 16].flatMap((y) => [one(w, 7, y, 'worker'), one(w, 8, y, 'spearman')]);
    const rider = one(w, 8, 19, 'hussar');
    // Přes pole k vodě: hasiči úrodu nešlapou.
    sow(w, 9, 1, 9, 22);
    order(w, men, { do: 'douse' });
    expect(said(w)).toMatch('Nikde nehoří');
    w.apply({ type: 'ignite', tiles: [w.tile(11, 11), w.tile(12, 11), w.tile(11, 12)] });
    order(w, [rider], { do: 'douse' });
    expect(said(w)).toMatch('jen pěší');
    order(w, [...men, rider], { do: 'douse' });
    let full = 0;
    run(w, 90, () => { full = Math.max(full, w.units.filter((u) => w.army.soldier(u).chore?.full).length); });
    expect(full).toBeGreaterThan(5);
    expect(w.worn.size).toBe(0);
    expect(w.fire!.burning).toBe(0);
    expect(w.fire!.scorched).toBeLessThan(40);
    expect(w.units.every((u) => w.army.soldier(u).chore === undefined)).toBe(true);
    expect(Math.abs(unit(w, men[0]!).x - 7.5) + Math.abs(unit(w, men[0]!).y - 6.5)).toBeLessThan(2);
  });
  it('jiný povel hašení zruší, studna stačí místo řeky a bez vody to nejde', () => {
    const w = custom(20, () => 2);
    const id = one(w, 6, 10, 'worker');
    w.apply({ type: 'ignite', tiles: [w.tile(12, 10)] });
    order(w, [id], { do: 'douse' });
    expect(said(w)).toMatch('K vodě');
    w.apply({ type: 'clutter', tile: w.tile(5, 10), slot: 4, kind: 'studna' } as never);
    order(w, [id], { do: 'douse' });
    run(w, 3);
    expect(w.army.soldier(unit(w, id)).chore?.full).toBe(true);
    expect(reload(w).army.soldier(unit(w, id)).chore).toBeDefined();
    const back = reload(w);
    expect(back.army.soldier(unit(back, id)).chore?.full).toBe(true);
    w.apply({ type: 'move', unit: id, x: 3, y: 3 });
    expect(w.army.soldier(unit(w, id)).chore).toBeUndefined();
  });
});

describe('křivá síť', () => {
  const g = vytvor({ algoritmus: 'mesto', velikost: 7, semeno: 3, sila: 0.6, uhlazeni: 30 } as never);
  function mesto(): { os: Osada; o: Obec; p: Postavy; k: Krajina; b: (x: number, z: number) => number } {
    const os = new Osada(g, rules);
    const k = new Krajina(g, rules, rovina(g));
    os.voda = k;
    const drzak = { o: prazdna() };
    k.ohen = pozar({ get osada() { return os; }, get obec() { return drzak.o; }, get krajina() { return k; } } as never, (bunky) => { shor(os, drzak.o, bunky); });
    const p = new Postavy(os, () => drzak.o, () => {}, () => {}, (b) => { k.ohen!.ignite(b); });
    return { os, o: drzak.o, p, k, b: (x, z) => nejblizsiBunka(g, x, z) };
  }
  const krok = (p: Postavy, s: number, each?: () => void): void => { for (let i = 0; i < s * 10; i++) { p.krok(0.1); each?.(); } };
  it('voják pole pošlape, na povel vydrancuje a počty se uloží', () => {
    const { os, o, p, b } = mesto();
    const pole = [...new Set([b(0, 0), ...g.sousedi[b(0, 0)]!.filter((c) => c >= 0)])];
    expect(zasej(os, o, pole, 'psenice', 'summer')).toBeNull();
    expect(p.sklizen()).toMatchObject({ total: pole.length, left: pole.length });
    const u = p.postav('swordsman', { b: b(-5, 0), patro: 0 }, 0)!;
    p.pochod([u.id], { b: b(5, 0), patro: 0 });
    krok(p, 12);
    const slapano = p.sklizen();
    expect(slapano.left).toBeLessThan(pole.length);
    expect(slapano.lost).toBe(0);
    const znovu = { ...o, ...kopieVrstev(o), pole: new Map(), poslap: new Map() } as Obec;
    nactiVrstvy(os, znovu, JSON.parse(JSON.stringify(zapisVrstev(o))));
    expect([...znovu.poslap]).toEqual([...o.poslap]);
    expect(p.rozkaz([u.id], { do: 'plunder', node: pole[0]! })).toBe(true);
    krok(p, 40);
    expect(p.sklizen()).toMatchObject({ total: pole.length, left: 0 });
  });
  it('pěší uhasí požár vodou ze studny', () => {
    const { o, p, k, b } = mesto();
    o.veci.set(b(-3, 0) * 8 + 4, 'studna');
    const ids = [0, 1, 2, 3, 4, 5].map((i) => p.postav(i % 2 ? 'worker' : 'archer', { b: b(-4, i - 3), patro: 0 }, 0)!.id);
    expect(p.rozkaz(ids, { do: 'douse' })).toBe(false);
    k.ohen!.ignite(b(2, 0));
    expect(p.rozkaz(ids, { do: 'douse' })).toBe(true);
    krok(p, 60);
    expect(k.ohen!.burning).toBe(0);
    expect(p.lide.every((u) => p.vojsko.soldier(u).chore === undefined)).toBe(true);
  });
});
