import { describe, expect, it } from 'vitest';
import { careOf, tuneCare } from '../src/sim/army/tuning';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, pocasiOhne, rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { tabor } from '../src/sit/pokladani';
import { Postavy } from '../src/sit/postavy';
import { pozar } from '../src/sit/pozar';
import { custom, rules, run } from './helpers';

const { healing, heat } = rules.combat;
const flat = (): World => custom(20, () => 2, { climate: { temperature: 28 } });
const add = (w: World, x: number, y: number, kind = 'swordsman', side = 0): number => { w.apply({ type: 'recruit', x, y, kind, side, place: { floor: 0 } }); return w.units.at(-1)!.id; };
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
const hp = (w: World, id: number): number => w.army.hp(unit(w, id));
const tent = (w: World, x: number, y: number, kind = 'stan_acko'): void => w.apply({ type: 'camp', do: 'pitch', tiles: [w.tile(x, y)], kind, turn: null, gear: false });
const same = (a: unknown): unknown => JSON.parse(JSON.stringify(a));

describe('léčení', () => {
  it('ve stanu začne až po chvíli klidu, venku vůbec; léčí i jezdce', () => {
    const w = flat();
    tent(w, 6, 6); tent(w, 12, 6, 'stan_arab');
    const ids = [add(w, 6, 6), add(w, 12, 6, 'hussar'), add(w, 9, 12)];
    for (const id of ids) w.army.hurt(unit(w, id), 30);
    const was = ids.map((id) => hp(w, id));
    run(w, healing.rest - 1);
    expect(ids.map((id) => hp(w, id))).toEqual(was);
    expect(w.army.care.state(unit(w, ids[0]!))).toMatchObject({ where: 'tent', left: expect.closeTo(1, 1) });
    run(w, 11);
    expect(hp(w, ids[0]!) - was[0]!).toBeCloseTo(10 * healing.tent, 0);
    expect(hp(w, ids[1]!) - was[1]!).toBeCloseTo(10 * healing.tent, 0);
    expect(hp(w, ids[2]!)).toBe(was[2]);
    expect(w.army.care.state(unit(w, ids[2]!))).toBeNull();
  });
  it('pohyb a poplach odpočinek přeruší a uložená hra si ho pamatuje', () => {
    const w = flat();
    tent(w, 6, 6);
    const id = add(w, 6, 6);
    w.army.hurt(unit(w, id), 30);
    run(w, healing.rest - 2);
    const b = World.load(same(w.save()) as ReturnType<World['save']>, rules);
    for (const v of [w, b]) run(v, 5);
    expect(hp(b, id)).toBe(hp(w, id));
    expect(hp(w, id)).toBeGreaterThan(35);
    w.apply({ type: 'march', units: [id], node: w.tile(7, 6) });
    run(w, 3);
    w.apply({ type: 'march', units: [id], node: w.tile(6, 6) });
    run(w, 3);
    const now = hp(w, id);
    run(w, healing.rest - 4);
    expect(hp(w, id)).toBe(now);
  });
  it('v domě své strany', () => {
    const w = flat();
    for (const material of ['kamen', 'hrazdeni']) w.apply({ type: 'build', structure: 'house', tiles: [w.tile(8, 8)], spec: { style: 'mestska', material }, ruined: false, free: true });
    const u = unit(w, add(w, 8, 11));
    w.apply({ type: 'enter', unit: u.id, tile: w.tile(8, 8) });
    run(w, 6);
    expect(u.home).toBeDefined();
    w.army.hurt(u, 30);
    const was = w.army.hp(u);
    run(w, healing.rest + 10);
    expect(w.army.hp(u) - was).toBeCloseTo(10 * healing.home, 0);
  });
});

describe('oheň zraňuje', () => {
  const blaze = (w: World, x0: number, y0: number, x1: number, y1: number): void => { const tiles: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push(w.tile(x, y)); w.apply({ type: 'ignite', tiles }); };
  it('kdo stojí v ohni, ztrácí životy a uteče; kdo stojí stranou, nic', () => {
    const w = flat();
    const [id, far] = [add(w, 8, 8), add(w, 17, 17)];
    blaze(w, 7, 7, 9, 9);
    run(w, 1);
    expect(hp(w, id)).toBeLessThan(65);
    run(w, 4);
    expect(unit(w, id)).toBeDefined();
    expect(Math.hypot(unit(w, id).x - 8.5, unit(w, id).y - 8.5)).toBeGreaterThan(1.5);
    expect(hp(w, id)).toBeGreaterThan(30);
    expect(hp(w, far)).toBe(65);
  });
  it('cesta vede kolem ohně, když to jde', () => {
    const w = flat();
    const id = add(w, 4, 10);
    blaze(w, 9, 8, 10, 12);
    run(w, 0.5);
    const path = w.route(unit(w, id), (n) => n === w.tile(15, 10), 15, 10)!;
    expect(path.every((n) => w.heatAt(n) === 0)).toBe(true);
  });
  it('v hořícím domě to pálí a lidé vyběhnou ven', () => {
    const w = flat();
    for (const material of ['drevo', 'drevo']) w.apply({ type: 'build', structure: 'house', tiles: [w.tile(8, 8)], spec: { style: 'vesnicka', material }, ruined: false, free: true });
    const id = add(w, 8, 11);
    w.apply({ type: 'enter', unit: id, tile: w.tile(8, 8) });
    run(w, 6);
    if (!unit(w, id).home) throw new Error(`do domu nedošel: ${w.events.map((e) => e.text).join('|')}`);
    w.apply({ type: 'ignite', tiles: [w.tile(8, 8)] });
    let least = 65;
    run(w, 25, () => { const u = w.units[0]; if (u) least = Math.min(least, w.army.hp(u)); });
    expect(least).toBeLessThan(65);
    expect(unit(w, id)?.home).toBeUndefined();
    expect(hp(w, id)).toBeGreaterThan(0);
  });
  it('na křivé síti platí totéž', () => {
    const g = vytvor({ velikost: 8 });
    const t = rovina(g);
    t.urovne.fill(2); t.teplota = 28;
    const k = new Krajina(g, rules, t);
    const os = new Osada(g, rules);
    os.vysky = t.urovne; os.voda = k;
    const o = prazdna();
    const p = new Postavy(os, () => o);
    k.ohen = pozar({ osada: os, obec: o, krajina: k }, () => {});
    const list = g.quads.map((_, i) => i);
    const ve = list.find((b) => tabor(os, o, [b], { do: 'pitch', kind: 'stan_acko', turn: null, gear: false }) === null)!;
    const [a, c] = [p.postav('swordsman', { b: ve, patro: 0 })!, p.postav('swordsman', { b: list.at(-40)!, patro: 0 })!];
    p.vojsko.hurt(a, 30);
    for (let i = 0; i < (healing.rest + 10) * 20; i++) p.krok(0.05);
    expect(p.vojsko.hp(a) - 35).toBeCloseTo(10 * healing.tent, 0);
    const b = c.b;
    for (const i of [b, ...g.sousedi[b]!]) if (i >= 0) k.ohen.ignite(i);
    for (let i = 0; i < 120; i++) { p.krok(0.05); if (i % 7 === 0) k.ohen.step(1 / 3, pocasiOhne(t)); }
    expect(p.vojsko.hp(c)).toBeLessThan(65);
    expect(p.vojsko.hp(c)).toBeGreaterThan(20);
    expect(c.b).not.toBe(b);
  });
});

describe('nastavení péče', () => {
  it('uloží se jen rozdíl, platí hned, jde vrátit a nesmysly se vynechají', () => {
    const w = flat();
    expect(w.tuning()).toEqual({});
    const mark = w.mark();
    w.apply({ type: 'unitRules', units: { '*': { care: { tent: 5, rest: 0, open: 0 } } } });
    expect(w.tuning()).toEqual({ '*': { care: { tent: 5, rest: 0, open: 0 } } });
    for (const b of [World.load(same(w.save()) as ReturnType<World['save']>, rules), new World(same(w.toMap('m', 'm', '')) as ReturnType<World['toMap']>, rules)]) expect(careOf(b.rules.combat)).toEqual({ ...careOf(rules.combat), tent: 5, rest: 0, open: 0 });
    tent(w, 6, 6);
    const id = add(w, 6, 6);
    w.army.hurt(unit(w, id), 30);
    run(w, 2);
    expect(hp(w, id) - 35).toBeCloseTo(10, 0);
    w.restore(mark);
    expect(w.rules.combat).toEqual(rules.combat);
    for (const bad of [null, 3, { '*': null }, { '*': { care: 'x' } }, { '*': { care: { home: 'x', drak: 3 } } }]) expect(careOf(tuneCare(rules.combat, bad))).toEqual(careOf(rules.combat));
    expect(tuneCare(rules.combat, { '*': { care: { home: -4, open: 9999 } } })).toMatchObject({ healing: { home: 0 }, heat: { open: 40, inside: heat.inside } });
  });
});
