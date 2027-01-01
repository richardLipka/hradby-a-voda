import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { postavHradbu } from '../src/sit/hradby';
import { Osada, prazdna } from '../src/sit/osada';
import { type Clovek, Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, rules, run } from './helpers';

const squad = (w: World, x: number, y: number, kind: string, side = 0, rank = 1): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, rank, squad: true, place: { floor: 0 } }); return w.units.slice(n).map((u) => u.id); };
const one = (w: World, x: number, y: number, kind: string, side = 0, rank = 1, floor: 0 | 1 = 0): number => { w.apply({ type: 'recruit', x, y, kind, side, rank, place: { floor } }); return w.units.at(-1)!.id; };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
const go = (w: World, units: number[], x: number, y: number): void => w.apply({ type: 'march', units, node: w.tile(x, y) });
const build = (w: World, structure: string, tiles: number[], spec: object): void => w.apply({ type: 'build', structure, tiles, free: true, spec } as never);
const row = (w: World, y: number, a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => w.tile(a + i, y));
const said = (w: World): string => w.events.map((e) => e.text).join('|');

describe('obsluha stroje', () => {
  it('bez vojáků se nehne, s nimi jede a oni s ním', () => {
    const w = custom(30, () => 2);
    const ram = one(w, 10, 10, 'ram');
    go(w, [ram], 16, 10);
    expect(said(w)).toMatch('není koho poslat');
    run(w, 5);
    expect(unit(w, ram).x).toBeCloseTo(10.5, 1);
    squad(w, 7, 10, 'swordsman');
    go(w, [ram], 16, 10);
    run(w, 20);
    expect(unit(w, ram).x).toBeGreaterThan(16);
    const st = w.army.siege.state(unit(w, ram))!;
    expect([st.ready, st.full]).toEqual([6, 6]);
    for (const id of w.army.siege.crewOf(ram)) expect(Math.hypot(unit(w, id).x - unit(w, ram).x, unit(w, id).y - unit(w, ram).y)).toBeLessThan(0.6);
    // Obsluha padne a stroj stojí.
    for (const id of [...w.army.siege.crewOf(ram)]) w.army.hurt(unit(w, id), 999);
    run(w, 1);
    for (const u of w.units) if (u.kind !== 'ram') w.army.hurt(u, 999);
    go(w, [ram], 20, 10);
    const { x } = unit(w, ram);
    run(w, 5);
    expect(unit(w, ram).x).toBeCloseTo(x, 1);
  });
  it('čím víc lidí, tím rychleji; kdo dostane jiný rozkaz, od stroje odejde', () => {
    const far = (n: number): number => {
      const w = custom(40, () => 2);
      const ram = one(w, 10, 10, 'ram');
      for (let i = 0; i < n; i++) one(w, 9, 10, 'swordsman');
      order(w, [ram], { do: 'crew', on: true });
      run(w, 4);
      go(w, [ram], 30, 10);
      run(w, 5);
      return unit(w, ram).x - 10.5;
    };
    const [one_, two, six] = [far(1), far(2), far(6)];
    expect(one_).toBe(0);
    expect(two).toBeGreaterThan(1);
    expect(six).toBeGreaterThan(two * 2);
    const w = custom(30, () => 2);
    const ram = one(w, 10, 10, 'ram');
    const men = squad(w, 8, 10, 'swordsman');
    order(w, [ram], { do: 'crew', on: true });
    run(w, 4);
    const crew = [...w.army.siege.crewOf(ram)];
    expect(crew).toHaveLength(6);
    go(w, crew.slice(0, 5), 20, 20);
    expect(w.army.siege.crewOf(ram)).toHaveLength(1);
    order(w, [ram], { do: 'crew', on: false });
    expect(w.army.siege.crewOf(ram)).toHaveLength(0);
    run(w, 15);
    expect(men.filter((id) => unit(w, id).x > 18)).toHaveLength(5);
  });
  it('obsluha přežije uložení i krok zpět', () => {
    const w = custom(30, () => 2);
    const ram = one(w, 10, 10, 'ram');
    squad(w, 8, 10, 'swordsman');
    order(w, [ram], { do: 'crew', on: true });
    run(w, 4);
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(r, 2);
    expect([...r.army.siege.crewOf(ram)].sort()).toEqual([...w.army.siege.crewOf(ram)].sort());
    expect(r.army.siege.state(unit(r, ram))!.ready).toBe(6);
  });
});

describe('boření', () => {
  const fort = (spec: object = {}): World => { const w = custom(30, () => 2); build(w, 'wall', row(w, 10, 4, 25), { kind: 'kamen', thick: 1, high: 1, ...spec }); return w; };
  it('beranidlo prorazí zeď, dřevo mnohem dřív než kámen', () => {
    const time = (kind: string): number => {
      const w = fort({ kind });
      const ram = one(w, 12, 13, 'ram');
      squad(w, 10, 14, 'swordsman');
      go(w, [ram], 12, 10);
      for (let t = 1; t < 120; t++) { run(w, 1); if (!w.structureAt(12, 10)) { expect(w.structureAt(11, 10)).not.toBeNull(); expect(said(w)).toMatch('zřítila'); return t; } }
      return Infinity;
    };
    const [wood, stone] = [time('drevo'), time('kamen')];
    expect(wood).toBeLessThan(40);
    expect(stone).toBeGreaterThan(wood * 1.5);
    expect(stone).toBeLessThan(90);
  });
  it('vyrazí vrata a ta už nejdou zavřít; poškození se ukládá', () => {
    const w = fort();
    build(w, 'gate', [w.tile(14, 10)], { kind: 'kamen', size: 0, dir: 0 });
    const ram = one(w, 14, 13, 'ram');
    squad(w, 12, 14, 'swordsman');
    go(w, [ram], 14, 10);
    run(w, 11);
    const left = w.bulwark(14, 10)!.left;
    expect(left).toBeLessThan(1);
    expect(World.load(JSON.parse(JSON.stringify(w.save())), rules).bulwark(14, 10)!.left).toBeCloseTo(left, 5);
    run(w, 30);
    expect(w.structureAt(14, 10)!.open).toBe(true);
    w.apply({ type: 'gate', tile: w.tile(14, 10), open: false });
    expect(w.structureAt(14, 10)!.open).toBe(true);
    expect(said(w)).toMatch('vyražená');
  });
  it('trebuchet hází přes překážky, na blízko ne, a zraní lidi kolem dopadu', () => {
    const w = fort();
    const t = one(w, 12, 20, 'trebuchet');
    squad(w, 10, 21, 'swordsman');
    go(w, [t], 12, 10);
    for (let i = 0; i < 200 && w.structureAt(12, 10); i++) run(w, 1);
    expect(w.structureAt(12, 10)).toBeNull();
    expect(unit(w, t).y).toBeCloseTo(20.5, 0);
    const foes = squad(w, 12, 8, 'worker', 1);
    for (let i = 0; i < 8; i++) { one(w, 12, 8, 'worker', 1); }
    order(w, [t], { do: 'spot', node: w.tile(12, 8) });
    run(w, 40);
    expect(w.units.filter((u) => w.army.side(u) === 1).some((u) => w.army.health(u) < 1) || w.units.filter((u) => w.army.side(u) === 1).length < foes.length + 8).toBe(true);
    // Na blízký cíl si musí popojet.
    order(w, [t], { do: 'spot', node: w.tile(13, 20) });
    run(w, 30);
    expect(Math.hypot(unit(w, t).x - 13.5, unit(w, t).y - 20.5)).toBeGreaterThan(3.9);
  });
  it('dům se zřítí celý a kdo stál na hradbě, spadne na zem', () => {
    const w = fort();
    build(w, 'house', [w.tile(8, 16)], { style: 'vesnice' });
    const ram = one(w, 8, 19, 'ram');
    squad(w, 6, 20, 'swordsman');
    go(w, [ram], 8, 16);
    run(w, 60);
    expect(w.structureAt(8, 16)!.ruined).toBe(true);
    const guard = one(w, 12, 10, 'archer', 0, 1, 1);
    for (let i = 0; i < 40; i++) w.batter(12, 10, 100);
    run(w, 1);
    expect(w.structureAt(12, 10)).toBeNull();
    expect(unit(w, guard).up).toBeFalsy();
  });
});

describe('balista', () => {
  it('bez rozkazu střílí po soupeři, prorazí dva za sebou', () => {
    const w = custom(30, () => 2);
    const b = one(w, 5, 10, 'ballista');
    squad(w, 3, 10, 'swordsman');
    order(w, [b], { do: 'crew', on: true });
    run(w, 4);
    const foes = squad(w, 15, 10, 'spearman', 1, 4);
    order(w, foes, { do: 'stay', on: true });
    let bolts = 0;
    run(w, 30, () => { bolts = Math.max(bolts, w.army.battle.shots.filter((s) => s.missile === 'strela').length); });
    expect(bolts).toBeGreaterThan(0);
    expect(w.units.filter((u) => foes.includes(u.id)).length).toBeLessThan(9);
  });
});

describe('obléhací věž', () => {
  it('přistaví se k hradbě a vojáci po ní vyběhnou na ochoz, soupeř ne', () => {
    const w = custom(30, () => 2);
    build(w, 'wall', row(w, 10, 8, 20), { kind: 'kamen', thick: 1, high: 2 });
    const T = w.w * w.h;
    const tower = one(w, 14, 14, 'siegetower');
    squad(w, 13, 16, 'swordsman');
    const men = squad(w, 16, 16, 'archer');
    w.apply({ type: 'march', units: men, node: w.tile(14, 10) + T });
    expect(said(w)).toMatch(/nedá/);
    go(w, [tower], 14, 10);
    run(w, 25);
    expect(w.army.siege.state(unit(w, tower))!.docked).toBe(true);
    const foe = one(w, 18, 16, 'archer', 1);
    expect(w.route(unit(w, foe), (n) => n === w.tile(14, 10) + T, 14, 10)).toBeNull();
    w.apply({ type: 'dismiss', units: [foe] });
    w.apply({ type: 'march', units: men, node: w.tile(14, 10) + T });
    run(w, 25);
    expect(w.units.filter((u) => men.includes(u.id) && u.up).length).toBeGreaterThan(6);
    // I po uložení je věž přistavená; když odjede, dolů se nedá.
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(r, 1);
    const top = w.units.find((u) => men.includes(u.id) && u.up)!.id;
    expect(r.route(unit(r, top), (n) => n === r.tile(14, 16), 14, 16)).not.toBeNull();
    go(w, [tower], 14, 15);
    run(w, 8);
    expect(w.route(unit(w, top), (n) => n === w.tile(14, 16), 14, 16)).toBeNull();
    expect(w.army.siege.state(unit(w, tower))!.docked).toBe(false);
  });
  it('do brány se nevejde, beranidlo ano', () => {
    const w = custom(24, () => 2);
    build(w, 'wall', row(w, 10, 1, 22), { kind: 'kamen', thick: 1, high: 1 });
    build(w, 'gate', [w.tile(12, 10)], { kind: 'kamen', size: 0, dir: 0 });
    w.apply({ type: 'gate', tile: w.tile(12, 10), open: true });
    const [a, b] = [one(w, 10, 13, 'siegetower'), one(w, 14, 13, 'ram')];
    squad(w, 10, 15, 'swordsman'); squad(w, 14, 15, 'swordsman');
    go(w, [a], 12, 6); go(w, [b], 13, 6);
    run(w, 25);
    expect(unit(w, a).y).toBeGreaterThan(11);
    expect(unit(w, b).y).toBeLessThan(8);
  });
});

describe('totéž na křivé síti', () => {
  const town = (): { p: Postavy; o: ReturnType<typeof prazdna>; b: (x: number, z: number) => number; os: Osada; hl: string[]; step: (s: number) => void } => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 9, uvolnit: 0 });
    const t = rovina(g);
    const os = new Osada(g, rules);
    os.voda = new Krajina(g, rules, t);
    const o = prazdna();
    const b = (x: number, z: number): number => nejblizsiBunka(g, x + 0.5, z + 0.5);
    for (let x = -6; x <= 5; x++) postavHradbu(os, o, b(x, 0), 'wall', { kind: 'drevo', thick: 1, high: 1 });
    const hl: string[] = [];
    const p: Postavy = new Postavy(os, () => o, (s) => hl.push(s), () => p.zapomen());
    return { p, o, b, os, hl, step: (s) => { for (let i = 0; i < s * 10; i++) p.krok(0.1); } };
  };
  it('beranidlo zeď prorazí a trebuchet ji rozstřílí', () => {
    for (const [kind, z] of [['ram', 4], ['trebuchet', 7]] as const) {
      const { p, o, b, hl, step } = town();
      const m = p.postav(kind, { b: b(0, z), patro: 0 })!;
      p.postavOddil('swordsman', { b: b(2, z), patro: 0 });
      p.pochod([m.id], { b: b(0, 0), patro: 1 });
      for (let i = 0; i < 90 && o.hradby.has(b(0, 0)); i++) step(1);
      expect(o.hradby.has(b(0, 0)), kind).toBe(false);
      expect(hl.join()).toMatch('zřítila');
    }
  });
  it('po obléhací věži se vyleze na ochoz a obsluha přežije uložení', () => {
    const { p, o, b, os, step } = town();
    const v = p.postav('siegetower', { b: b(1, 4), patro: 0 })!;
    p.postavOddil('swordsman', { b: b(1, 6), patro: 0 });
    const men = p.postavOddil('archer', { b: b(3, 6), patro: 0 });
    p.pochod([v.id], { b: b(1, 0), patro: 1 });
    step(20);
    expect(p.vojsko.siege.state(v)!.docked).toBe(true);
    p.pochod(men.map((u) => u.id), { b: b(1, 0), patro: 1 });
    step(20);
    expect(men.filter((u: Clovek) => u.up && u.misto[1] > 0.4).length).toBeGreaterThan(5);
    const q = new Postavy(os, () => o);
    q.nacti(JSON.parse(JSON.stringify(p.zapis())));
    for (let i = 0; i < 10; i++) q.krok(0.1);
    const w = q.lide.find((u) => u.kind === 'siegetower')!;
    expect(q.vojsko.siege.state(w)).toMatchObject({ docked: true, ready: 8 });
  });
});
