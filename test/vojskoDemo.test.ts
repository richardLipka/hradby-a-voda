import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { armyDemoMap, PLANS } from '../src/sim/armyDemo';
import { type MapFile, MAX_UNITS, validateMap, World } from '../src/sim/world';
import { uprav, vytvor } from '../src/sit/generator';
import { Krajina, nactiTeren } from '../src/sit/krajina';
import { MAPY } from '../src/sit/mapy';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { terenVojska, vojskoPlanu } from '../src/sit/ukazkaVojska';
import { mapIds, rules, run } from './helpers';

const file = (id: string): URL => new URL(`../public/data/maps/${id}.json`, import.meta.url);
/** Jeden údaj na řádek, dlouhé seznamy po položkách. */
const pretty = (m: object): string => `{\n${Object.entries(m).map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) && ['levels', 'soils', 'roads', 'fields', 'structures', 'trees', 'units'].includes(k) && v.length > 0 ? `[\n  ${v.map((x) => JSON.stringify(x)).join(',\n  ')}\n ]` : JSON.stringify(v)}`).join(',\n')}\n}\n`;
const count = (l: readonly { men?: readonly (readonly [string, number, number?])[] }[]): number => l.reduce((n, b) => n + (b.men ?? []).reduce((k, m) => k + m[1], 0), 0);

describe('ukázkové mapy pro vojsko', () => {
  it.each(PLANS.map((p) => [p.id, p] as const))('%s: všichni stojí na svém a bitva čeká na hráče', (id, p) => {
    if (process.env.ZAPIS) writeFileSync(file(id), pretty(armyDemoMap(p, rules)));
    expect(mapIds).toContain(id);
    const map = JSON.parse(readFileSync(file(id), 'utf8')) as MapFile;
    expect(validateMap(map)).toEqual([]);
    expect([map.name, map.description]).toEqual([p.name, p.about]);
    // Velikosti stromů jsou jen čtyři; jiná by se nedala nakreslit.
    expect((map.trees ?? []).every((t) => [0, 1, 2, 3].includes(t.tree.size))).toBe(true);
    const w = new World(map, rules);
    const total = count(p.bands) + count(p.ships ?? []) + (p.ships?.length ?? 0);
    expect(w.units.length).toBeGreaterThanOrEqual(total + (p.engines?.length ?? 0));
    expect(w.units.length).toBeLessThanOrEqual(MAX_UNITS);
    if (!p.engines) expect(w.units.length).toBe(total);
    run(w, 8);
    expect(w.units.every((u) => w.army.health(u) === 1)).toBe(true);
    for (const b of p.bands) {
      if (b.loose) continue;
      const [kind, , rank = 1] = b.men[0]!;
      const near = w.units.filter((u) => u.kind === kind && w.army.side(u) === b.side && w.army.rank(u) === rank && Math.hypot(u.x - b.x, u.y - b.y) < 7);
      expect(near.length, `${kind} ${b.x},${b.y}`).toBeGreaterThan(0);
      expect(w.army.troops.troop(near[0]!.id)).toBeDefined();
    }
    for (const v of p.ships ?? []) {
      const u = w.units.filter((s) => s.kind === v.kind && w.army.side(s) === v.side).sort((a, c) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(c.x - v.x, c.y - v.y))[0]!;
      expect(Math.hypot(u.x - v.x, u.y - v.y)).toBeLessThan(3);
      expect(w.army.fleet.state(u)).toMatchObject({ aboard: count([v]) });
    }
    for (const e of p.engines ?? []) expect(w.units.some((u) => u.kind === e.kind && w.army.side(u) === e.side && w.army.siege.state(u)!.crew >= rules.units[e.kind]!.engine!.crew[1])).toBe(true);
  }, 60_000);

  it.each(PLANS.filter((p) => ['vylodeni', 'pristav', 'bitvavelka'].includes(p.id)).map((p) => [p.id, p] as const))('%s: totéž vojsko stojí i na křivé síti', (_, p) => {
    const g = vytvor(uprav(MAPY[p.name]!.sit));
    const krajina = new Krajina(g, rules, { ...nactiTeren(g, rules, {}), ...terenVojska(g, p) });
    const os = new Osada(g, rules);
    os.voda = krajina;
    const o = prazdna();
    const hlasky: string[] = [];
    const l = new Postavy(os, () => o, (t) => hlasky.push(t));
    vojskoPlanu(g, krajina, l, p);
    for (let i = 0; i < 60; i++) l.krok(0.05);
    expect(l.lide.length, hlasky.join('|')).toBeGreaterThanOrEqual(count(p.bands) + count(p.ships ?? []) + (p.ships?.length ?? 0) + (p.engines?.length ?? 0));
    expect(l.vojsko.troops.all.size).toBe(p.bands.filter((b) => !b.loose).length);
    const lode = l.lide.filter((u) => l.vojsko.ship(u));
    expect(lode.reduce((n, u) => n + l.vojsko.fleet.state(u)!.aboard, 0)).toBe(count(p.ships ?? []));
    expect(l.lide.every((u) => l.vojsko.health(u) === 1)).toBe(true);
  }, 60_000);

  const open = (id: string): World => new World(JSON.parse(readFileSync(file(id), 'utf8')) as MapFile, rules);
  const until = (w: World, seconds: number, ok: () => boolean): boolean => { for (let i = 0; i < seconds * 30; i++) { w.step(); if (i % 15 === 0 && ok()) return true; } return ok(); };
  const ship = (w: World, kind: string): World['units'][number] => w.units.find((u) => u.kind === kind)!;
  const load = (w: World, s: World['units'][number], men: number[]): void => {
    w.apply({ type: 'order', units: men, order: { do: 'board', unit: s.id } });
    expect(until(w, 90, () => w.army.fleet.state(s)!.aboard === men.length), `${s.kind}: ${w.army.fleet.state(s)!.aboard} z ${men.length}; ${w.events.map((e) => e.text).join('|')}`).toBe(true);
  };
  const land = (w: World, s: World['units'][number], men: number[], x: number, y: number): void => {
    w.apply({ type: 'march', units: [s.id], node: w.tile(x, y) });
    expect(until(w, 90, () => { const st = w.army.fleet.state(s)!; return st.doing !== 'pluje' && st.shore; }), 'nedoplula').toBe(true);
    w.apply({ type: 'order', units: [s.id], order: { do: 'unload' } });
    expect(until(w, 60, () => w.army.fleet.state(s)!.aboard === 0), 'nevylodili se').toBe(true);
    for (const id of men) { const u = w.units.find((o) => o.id === id)!; expect(Math.hypot(u.x - x, u.y - y)).toBeLessThan(8); }
  };
  it('přístav: pluk s lučištníky převeze galéra a jezdce koga na ostrov', () => {
    const w = open('pristav');
    for (const [kind, who] of [['galley', ['swordsman', 'archer']], ['cog', ['lancer', 'hussar']]] as const) {
      const men = w.units.filter((u) => (who as readonly string[]).includes(u.kind)).map((u) => u.id);
      load(w, ship(w, kind), men);
      land(w, ship(w, kind), men, 29, 16);
    }
  }, 60_000);
  it('brod: říční loď propluje mělčinou, pěší řeku přejdou jen brodem', () => {
    const w = open('brod');
    const s = ship(w, 'riverboat');
    const men = w.units.filter((u) => u.kind === 'swordsman' && u.x < 14).map((u) => u.id);
    load(w, s, men);
    land(w, s, men, 36, 11);
    const walkers = w.units.filter((u) => u.kind === 'swordsman' && u.x > 18 && u.y > 20).map((u) => u.id);
    w.apply({ type: 'march', units: walkers, node: w.tile(10, 8) });
    let wet = 0;
    run(w, 25, () => { for (const u of w.units) if (walkers.includes(u.id) && Math.abs(u.y - 15 - Math.sin(u.x / 7) * 1.6) < 2) { wet++; expect(Math.abs(u.x - 24)).toBeLessThan(5); } });
    expect(wet).toBeGreaterThan(0);
  }, 60_000);
  it('vylodění: galéra s posádkou dopluje na východní břeh', () => {
    const w = open('vylodeni');
    run(w, 1);
    const s = ship(w, 'galley');
    const men = w.units.filter((u) => w.army.soldier(u).aboard === s.id).map((u) => u.id);
    expect(men.length).toBe(24);
    w.apply({ type: 'march', units: [s.id], node: w.tile(28, 15) });
    expect(until(w, 90, () => { const st = w.army.fleet.state(s)!; return st.doing !== 'pluje' && st.shore; })).toBe(true);
  }, 60_000);
});
