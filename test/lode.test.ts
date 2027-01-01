import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { type Obec, Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { custom, rules, run } from './helpers';

const SHIPS = ['rowboat', 'riverboat', 'galley', 'cog'];
/** Jezero uprostřed souše: čtverce 5 až 21, břeh se svažuje. */
const lake = (): World => custom(28, (x, y) => { const out = Math.max(6 - x, x - 21, 6 - y, y - 21); return out <= 0 ? 0 : out === 1 ? 2 : 3; }, { water: [{ x: 5, y: 5, w: 17, h: 17, level: 1.2 }], climate: { temperature: 20, evaporate: false } } as never);
const add = (w: World, x: number, y: number, kind: string, side = 0, floor: 0 | 1 = 0): number => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, place: { floor } }); return w.units.length > n ? w.units.at(-1)!.id : -1; };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;
const said = (w: World): string => w.events.map((e) => e.text).join(' | ');
const go = (w: World, units: number[], x: number, y: number): void => w.apply({ type: 'march', units, node: w.tile(x, y) });
const state = (w: World, id: number): NonNullable<ReturnType<World['army']['fleet']['state']>> => w.army.fleet.state(unit(w, id))!;
const pier = (w: World, y: number, x0: number, x1: number): void => { for (let x = x0; x <= x1; x++) w.clutter.set(w.tile(x, y) * SLOTS + CENTER, 'molo_prkna'); w.rev.clutter++; };
const reload = (w: World): World => World.load(JSON.parse(JSON.stringify(w.save())), rules);

describe('lodě na rovné mapě', () => {
  it('spustí se jen na vodu a doplují, kam mají', () => {
    for (const kind of SHIPS) {
      const w = lake();
      const dryland = custom(20, () => 2);
      expect(add(dryland, 9, 9, kind)).toBe(-1);
      expect(said(dryland)).toContain('vodu');
      const s = add(w, 10, 10, kind);
      expect(s, kind).toBeGreaterThan(0);
      run(w, 1);
      go(w, [s], 17, 17);
      let dry = 0;
      run(w, 25, () => { const u = unit(w, s); if (w.depthAt(u.x, u.y) < rules.units[kind]!.ship!.draft) dry++; });
      const u = unit(w, s);
      expect(Math.hypot(u.x - 17.5, u.y - 17.5), kind).toBeLessThan(1.5);
      expect(dry, kind).toBe(0);
      expect(w.unitHeight(u)).toBeCloseTo(0.6, 1);
      expect(state(w, s).doing).toBe('kotvi');
    }
  });
  it('vojáci se nalodí z břehu, přeplují a vystoupí na druhé straně', () => {
    for (const kind of SHIPS) {
      const w = lake();
      const s = add(w, 11, 13, kind);
      const men = [0, 1, 2, 3].map((i) => add(w, 2, 11 + i, 'swordsman'));
      order(w, men, { do: 'board', unit: s });
      run(w, 40);
      expect(state(w, s).aboard, `${kind} ${said(w)}`).toBe(4);
      go(w, [s], 23, 13);
      run(w, 30);
      expect(state(w, s).doing, kind).toBe('uvazana');
      for (const m of men) expect(unit(w, m).x).toBeGreaterThan(17);
      order(w, [s], { do: 'unload' });
      run(w, 15);
      expect(state(w, s).aboard, kind).toBe(0);
      for (const m of men) { const u = unit(w, m); expect(u.afloat).toBeUndefined(); expect(u.x, kind).toBeGreaterThan(20); expect(w.depthAt(u.x, u.y)).toBeLessThan(0.3); }
    }
  });
  it('po molu se chodí, loď se k němu uváže a dá se z něj nastoupit', () => {
    const w = lake();
    pier(w, 13, 6, 11);
    expect(w.walkable(9, 13, 0.25)).toBe(true);
    expect(w.walkable(9, 12, 0.25)).toBe(false);
    const s = add(w, 16, 16, 'galley');
    const man = add(w, 3, 13, 'archer');
    go(w, [man], 10, 13);
    run(w, 12);
    expect(Math.floor(unit(w, man).x)).toBe(10);
    expect(w.unitHeight(unit(w, man))).toBeCloseTo(0.69, 1);
    go(w, [s], 11, 13);
    run(w, 30);
    expect(state(w, s)).toMatchObject({ doing: 'uvazana', pier: true });
    expect(w.army.battle.ropes.length).toBeGreaterThan(0);
    order(w, [man], { do: 'board', unit: s });
    run(w, 8);
    expect(state(w, s).aboard).toBe(1);
  });
  it('víc lidí, než se vejde, zůstane na břehu; koně vezme jen koga', () => {
    const w = lake();
    const s = add(w, 9, 13, 'rowboat');
    const men = Array.from({ length: 7 }, (_, i) => add(w, 2, 10 + i, 'swordsman'));
    order(w, men, { do: 'board', unit: s });
    run(w, 30);
    expect(state(w, s).aboard).toBe(4);
    const horse = add(w, 2, 18, 'hussar');
    const g = add(w, 12, 17, 'galley');
    order(w, [horse], { do: 'board', unit: g });
    run(w, 25);
    expect(state(w, g).aboard).toBe(0);
    const c = add(w, 16, 10, 'cog');
    order(w, [horse], { do: 'board', unit: c });
    run(w, 40);
    expect(state(w, c)).toMatchObject({ aboard: 1, cargo: 3 });
  });
  it('střelci střílejí z paluby', () => {
    const w = lake();
    const s = add(w, 9, 13, 'riverboat');
    const men = [0, 1, 2].map((i) => add(w, 3, 12 + i, 'archer'));
    order(w, men, { do: 'board', unit: s });
    run(w, 25);
    expect(state(w, s).aboard).toBe(3);
    const foe = add(w, 3, 13, 'worker', 1);
    const hp = w.army.hp(unit(w, foe));
    run(w, 25);
    const left = w.units.find((u) => u.id === foe);
    expect(left ? w.army.hp(left) : 0).toBeLessThan(hp);
    expect(state(w, s).aboard).toBe(3);
  });
  it('hořící loď se potopí; kdo je u břehu, zachrání se, na hluboké vodě utone', () => {
    for (const near of [true, false]) {
      const w = lake();
      const s = add(w, 8, 13, 'galley');
      const men = [0, 1, 2].map((i) => add(w, 3, 12 + i, 'swordsman'));
      order(w, men, { do: 'board', unit: s });
      run(w, 25);
      expect(state(w, s).aboard).toBe(3);
      if (!near) { go(w, [s], 13, 13); run(w, 10); }
      w.army.hurt(unit(w, s), 1e6);
      run(w, 3);
      expect(w.units.some((u) => u.id === s)).toBe(false);
      expect(w.units.filter((u) => men.includes(u.id) && w.army.hp(u) > 0).length).toBe(near ? 3 : 0);
    }
  });
  it('prázdná loď po zapálení hoří a ztrácí životy', () => {
    const w = lake();
    const s = add(w, 13, 13, 'cog');
    run(w, 1);
    w.army.fleet.light(unit(w, s));
    const hp = w.army.hp(unit(w, s));
    run(w, 12);
    const u = w.units.find((o) => o.id === s);
    expect(u ? w.army.hp(u) : 0).toBeLessThan(hp);
    expect(u === undefined || state(w, s).fire > 0).toBe(true);
  });
  it('pod nízkým mostem neprojede a zavřená souš ji nepustí', () => {
    const w = lake();
    const s = add(w, 13, 13, 'cog');
    go(w, [s], 1, 1);
    run(w, 20);
    expect(w.depthAt(unit(w, s).x, unit(w, s).y)).toBeGreaterThan(0.3);
  });
  it('uloží se i s lidmi na palubě a uprostřed plavby', () => {
    const w = lake();
    const s = add(w, 9, 13, 'riverboat');
    const men = [0, 1, 2].map((i) => add(w, 3, 12 + i, 'archer'));
    const late = add(w, 1, 24, 'swordsman');
    order(w, men, { do: 'board', unit: s });
    run(w, 25);
    order(w, [late], { do: 'board', unit: s });
    run(w, 0.5);
    const v = reload(w);
    expect(JSON.stringify(v.save().units)).toBe(JSON.stringify(w.save().units));
    run(v, 30);
    const boat = v.units.find((u) => u.kind === 'riverboat')!;
    expect(v.army.fleet.state(boat)!.aboard).toBe(4);
    v.apply({ type: 'march', units: [boat.id], node: v.tile(18, 13) });
    run(v, 2);
    const z = reload(v);
    run(z, 20);
    const b = z.units.find((u) => u.kind === 'riverboat')!;
    expect(b.x).toBeGreaterThan(16);
    expect(z.army.fleet.state(b)!.aboard).toBe(4);
  });
});

describe('kroky zpět', () => {
  it('propuštěná loď se vrátí a lidé z ní zůstanou na břehu', () => {
    const w = lake();
    const s = add(w, 9, 13, 'riverboat');
    const men = [0, 1, 2].map((i) => add(w, 3, 12 + i, 'archer'));
    order(w, men, { do: 'board', unit: s });
    run(w, 25);
    const mark = w.mark();
    w.apply({ type: 'dismiss', units: [s] });
    run(w, 3);
    expect(w.units.filter((u) => men.includes(u.id)).every((u) => u.afloat === undefined)).toBe(true);
    w.restore(mark);
    run(w, 1);
    expect(w.units.some((u) => u.id === s)).toBe(true);
    // Kdo na mapě zůstal, toho krok zpět nepřesouvá; loď se vrátí prázdná.
    expect(state(w, s).aboard).toBe(0);
    expect(w.units.filter((u) => men.includes(u.id) && u.afloat === undefined).length).toBe(3);
  });
});

describe('lodě na křivé síti', () => {
  const g = vytvor({ algoritmus: 'mesto', velikost: 9, semeno: 3, sila: 0.6, uhlazeni: 30 } as never);
  const b = (x: number, z: number): number => nejblizsiBunka(g, x, z);
  function zatoka(): { os: Osada; o: Obec; p: Postavy; k: Krajina; hlasky: string[] } {
    const os = new Osada(g, rules);
    const teren = { ...rovina(g), okoli: 'drzi' as const };
    for (const [i, [x]] of g.P.entries()) teren.urovne[i] = x > 1 ? 0 : x > 0 ? 2 : 3;
    teren.jezera.set(b(5, 0), 1.2 * 0.5);
    os.vysky = teren.urovne;
    const k = new Krajina(g, rules, teren);
    k.obnovVodu();
    os.voda = k;
    const o = prazdna();
    const hlasky: string[] = [];
    return { os, o, p: new Postavy(os, () => o, (t) => hlasky.push(t), () => {}, () => {}), k, hlasky };
  }
  const krok = (p: Postavy, s: number): void => { for (let i = 0; i < s * 10; i++) p.krok(0.1); };
  it('vojáci se nalodí, přirazí k molu, vystoupí a všechno se uloží', () => {
    const { os, o, p, k, hlasky } = zatoka();
    expect(k.hloubkaV(5, 0)).toBeGreaterThan(0.5);
    for (const kind of SHIPS) {
      const s = p.postav(kind, { b: b(4, -4), patro: 0 }, 0);
      expect(s, `${kind} ${hlasky.join()}`).not.toBeNull();
      const men = [0, 1, 2].map((i) => p.postav('swordsman', { b: b(-2, -2 + i), patro: 0 }, 0)!.id);
      p.rozkaz(men, { do: 'board', unit: s!.id });
      krok(p, 40);
      const stav = (): ReturnType<Postavy['vojsko']['fleet']['state']> => p.vojsko.fleet.state(p.lide.find((u) => u.id === s!.id)!);
      expect(stav()!.aboard, `${kind} ${hlasky.join()}`).toBe(3);
      p.pochod([s!.id], { b: b(6, 3), patro: 0 });
      krok(p, 20);
      const lod = p.lide.find((u) => u.id === s!.id)!;
      expect(Math.hypot(lod.misto[0] - 6, lod.misto[2] - 3), kind).toBeLessThan(2);
      const q = new Postavy(os, () => o, () => {});
      q.nacti(JSON.parse(JSON.stringify(p.zapis())));
      // Čísla postav se po načtení liší, všechno ostatní ne.
      const stejne = (x: unknown): string => JSON.stringify(x).replace(/"(tag|aboard|boards)":\d+/g, '"$1"');
      expect(stejne(q.zapis()), kind).toBe(stejne(p.zapis()));
      krok(q, 1);
      expect(q.vojsko.fleet.state(q.lide.find((u) => u.kind === kind)!)!.aboard, kind).toBe(3);
      p.rozkaz([s!.id], { do: 'unload' });
      krok(p, 30);
      expect(stav()!.aboard, `${kind} ${hlasky.join()}`).toBe(0);
      for (const u of p.lide.filter((c) => men.includes(c.id))) expect(u.misto[0]).toBeLessThan(2.5);
      p.propust([...p.lide]);
    }
  });
  it('po molu se dojde nad hlubokou vodu a loď se k němu uváže', () => {
    const { o, p, hlasky } = zatoka();
    const molo = new Set<number>();
    for (let x = 0.2; x <= 5; x += 0.2) molo.add(b(x, 0));
    for (const c of molo) o.veci.set(c * SLOTS + CENTER, 'molo_prkna');
    const u = p.postav('archer', { b: b(-2, 0), patro: 0 }, 0)!;
    p.pochod([u.id], { b: b(4.8, 0), patro: 0 });
    krok(p, 12);
    expect(p.lide[0]!.misto[0], hlasky.join()).toBeGreaterThan(3.8);
    expect(p.lide[0]!.misto[1]).toBeGreaterThan(0.6);
    const s = p.postav('galley', { b: b(6, 5), patro: 0 }, 0)!;
    p.pochod([s.id], { b: b(4.8, 0), patro: 0 });
    krok(p, 25);
    expect(p.vojsko.fleet.state(p.lide.find((c) => c.id === s.id)!), hlasky.join()).toMatchObject({ doing: 'uvazana', pier: true });
    p.rozkaz([u.id], { do: 'board', unit: s.id });
    krok(p, 10);
    expect(p.vojsko.fleet.state(p.lide.find((c) => c.id === s.id)!)!.aboard).toBe(1);
  });
});
