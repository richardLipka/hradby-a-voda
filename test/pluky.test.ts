import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { type Formation, FORMATIONS, type Part, PARTS, slots } from '../src/sim/army/formation';
import { MOODS } from '../src/sim/army/troops';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { stredBunky } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, rules, run } from './helpers';

const squad = (w: World, x: number, y: number, kind: string, side = 0, rank = 1): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, rank, squad: true, place: { floor: 0 } }); return w.units.slice(n).map((u) => u.id); };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const troop = (w: World, ...ids: number[][]): number[] => { order(w, ids.flat(), { do: 'enroll' }); return ids.flat(); };
const march = (w: World, units: number[], x: number, y: number, facing?: number): void => w.apply({ type: 'march', units, node: w.tile(x, y), ...(facing === undefined ? {} : { facing }) });
const walking = (w: World): boolean => w.units.some((u) => u.path.length > 0) || [...w.army.troops.all.values()].some((t) => t.legs);
const settle = (w: World, most = 90): void => { run(w, 1); for (let i = 0; i < most && walking(w); i++) run(w, 1); run(w, 1); };
const of = (w: World, ids: number[], ...kinds: string[]): World['units'] => w.units.filter((u) => ids.includes(u.id) && kinds.includes(u.kind));
const mean = (l: readonly { x: number; y: number }[]): [number, number] => [l.reduce((n, u) => n + u.x, 0) / l.length, l.reduce((n, u) => n + u.y, 0) / l.length];
const closest = (l: readonly { x: number; y: number }[]): number => Math.min(...l.flatMap((a, i) => l.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
const count = (w: World, side: number): number => w.units.filter((u) => w.army.side(u) === side).length;

describe('tvary formací', () => {
  const shapes = Object.keys(FORMATIONS) as Formation[];
  const army = (spear: number, foot: number, shooter: number, rider: number, archer: number): Record<Part, number> => ({ spear, foot, shooter, rider, archer });
  it('každý dostane své místo a nikdo nestojí na jiném', () => {
    for (const s of shapes) for (const n of [army(9, 9, 9, 9, 9), army(0, 0, 9, 0, 0), army(0, 0, 0, 20, 0), army(1, 0, 0, 0, 1), army(40, 0, 41, 0, 0), army(0, 5, 30, 0, 3)]) for (const d of [1, 2, 4]) {
      const l = slots(n, s, d);
      for (const p of PARTS) expect(l.filter((o) => o.part === p), `${s} ${p}`).toHaveLength(n[p]);
      expect(closest(l.map((o) => ({ x: o.f, y: o.r }))), s).toBeGreaterThan(0.25);
    }
  });
  it('střelci jsou vždycky za obranou, v kruhu uvnitř', () => {
    for (const s of shapes) for (const d of [1, 2, 3]) {
      const l = slots(army(7, 8, 14, 6, 4), s, d);
      const front = l.filter((o) => o.part === 'spear' || o.part === 'foot');
      const back = l.filter((o) => o.part === 'shooter');
      if (s === 'kruh') expect(Math.max(...back.map((o) => Math.hypot(o.f, o.r)))).toBeLessThan(Math.min(...front.map((o) => Math.hypot(o.f, o.r))));
      else expect(Math.max(...back.map((o) => o.f)), s).toBeLessThanOrEqual(Math.min(...front.map((o) => o.f)) + 0.01);
    }
    // V řadě stojí jízda na obou křídlech.
    const l = slots(army(9, 9, 0, 6, 0), 'rada', 2);
    const edge = Math.max(...l.filter((o) => o.part !== 'rider').map((o) => Math.abs(o.r)));
    const wings = l.filter((o) => o.part === 'rider').map((o) => o.r);
    expect(wings.every((r) => Math.abs(r) > edge)).toBe(true);
    expect([wings.filter((r) => r > 0).length, wings.filter((r) => r < 0).length]).toEqual([3, 3]);
  });
});

describe('sestavení pluku', () => {
  it('spojí pěší i jezdce, odmítne dělníky a cizí, čísla se uvolňují', () => {
    const w = custom(30, () => 2);
    const [a, b, c, e] = [squad(w, 5, 5, 'archer'), squad(w, 9, 5, 'lancer'), squad(w, 13, 5, 'spearman'), squad(w, 17, 5, 'archer', 1)];
    w.apply({ type: 'recruit', x: 20, y: 5, kind: 'worker', place: { floor: 0 } });
    expect(w.army.whyNoTroop([a[0]!, w.units.at(-1)!.id])).toMatch('Dělníci');
    expect(w.army.whyNoTroop([...a, ...e])).toMatch('stejné strany');
    expect(w.army.whyNoTroop([a[0]!])).toMatch('aspoň dva');
    troop(w, a, b);
    troop(w, c);
    expect([...w.army.troops.all.keys()]).toEqual([1, 2]);
    expect(w.army.mates(a[0]!)).toEqual([...a, ...b]);
    // Kdo přejde do jiného pluku, z dosavadního odejde; spojením vznikne jeden.
    troop(w, c, [a[0]!]);
    expect(w.army.troopOf(a[1]!)!.members).toHaveLength(a.length + b.length - 1);
    troop(w, a, b, c);
    expect([...w.army.troops.all.values()].map((t) => t.members.length)).toEqual([a.length + b.length + c.length]);
    order(w, a, { do: 'dismantle' });
    expect(w.army.troops.all.size).toBe(0);
    // Oddíly uvnitř zůstanou.
    expect(w.army.squadOf(a[0]!)!.members).toHaveLength(9);
  });
  it('mrtví, propuštění a přeběhlíci z pluku odejdou', () => {
    const w = custom(20, () => 2);
    const a = troop(w, squad(w, 5, 5, 'archer'));
    w.army.hurt(w.units[0]!, 999);
    w.apply({ type: 'dismiss', units: [a[1]!] });
    w.apply({ type: 'side', units: [a[2]!], side: 1 });
    run(w, 0.2);
    expect(w.army.troopOf(a[5]!)!.members).toEqual(a.slice(3));
  });
});

describe('pochod ve formaci', () => {
  it('střelci zůstanou za kopiníky i cestou, nikdo se nepřekrývá a nakonec se dívají, kam mají', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 6, 6, 'archer'), squad(w, 9, 6, 'spearman'), squad(w, 12, 6, 'swordsman'));
    settle(w);
    march(w, ids, 28, 8);
    let [bad, seen] = [0, 0];
    for (let i = 0; i < 60 && (walking(w) || i < 2); i++) {
      run(w, 0.5);
      const [k, a] = [mean(of(w, ids, 'spearman')), mean(of(w, ids, 'archer'))];
      // Uprostřed cesty, když už jdou srovnaní.
      if (k[0] > 13 && k[0] < 26) { seen++; if (k[0] - a[0] < 0.5) bad++; }
    }
    expect(seen).toBeGreaterThan(5);
    expect(bad).toBe(0);
    settle(w);
    expect(closest(w.units)).toBeGreaterThan(0.25);
    for (const u of w.units) expect(u.heading[0]).toBeGreaterThan(0.95);
    const back = Math.max(...of(w, ids, 'archer').map((u) => u.x));
    expect(Math.min(...of(w, ids, 'spearman', 'swordsman').map((u) => u.x))).toBeGreaterThan(back);
    const [x, y] = mean(w.units);
    expect(Math.hypot(x - 28.5, y - 8.5)).toBeLessThan(1);
  });
  it('tažením se otočí, tvar se změní na místě a řada je přes několik čtverců', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 18, 18, 'spearman'), squad(w, 21, 18, 'spearman'));
    order(w, ids, { do: 'depth', depth: 1 });
    order(w, ids, { do: 'turn', by: 0 });
    march(w, ids, 20, 20, 0);
    settle(w);
    const size = (): [number, number] => { const [x, y] = [w.units.map((u) => u.x), w.units.map((u) => u.y)]; return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };
    expect(size()[0]).toBeLessThan(0.4);
    expect(size()[1]).toBeGreaterThan(5);
    order(w, ids, { do: 'turn', by: 90 });
    settle(w);
    expect(size()[0]).toBeGreaterThan(5);
    order(w, ids, { do: 'formation', formation: 'ctverec' });
    settle(w);
    expect(Math.max(...size())).toBeLessThan(2.5);
    order(w, ids, { do: 'line', on: true });
    order(w, ids, { do: 'formation', formation: 'kruh' });
    settle(w);
    // V kruhu míří kopí ven.
    const [x, y] = mean(w.units);
    for (const u of w.units) { const d = Math.hypot(u.x - x, u.y - y); expect(((u.x - x) * u.heading[0] + (u.y - y) * u.heading[1]) / d).toBeGreaterThan(0.7); }
  });
  it('projde bránou ve zdi a za ní se zase srovná', () => {
    const w = custom(30, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 30 }, (_, x) => w.tile(x, 14)), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(14, 14)], free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);

    w.apply({ type: 'gate', tile: w.tile(14, 14), open: true });
    const ids = troop(w, squad(w, 12, 6, 'archer'), squad(w, 15, 6, 'spearman'), squad(w, 18, 6, 'lancer'));
    settle(w);
    march(w, ids, 14, 21);
    settle(w, 120);
    expect(w.units.every((u) => u.y > 16)).toBe(true);
    expect(mean(of(w, ids, 'spearman'))[1]).toBeGreaterThan(mean(of(w, ids, 'archer'))[1]);
    expect(closest(w.units)).toBeGreaterThan(0.25);
  }, 20000);
  it('část pluku jde na vlastní rozkaz a s dalším rozkazem celku se vrátí', () => {
    const w = custom(30, () => 2);
    const [a, k] = [squad(w, 8, 8, 'archer'), squad(w, 11, 8, 'spearman')];
    const ids = troop(w, a, k);
    settle(w);
    march(w, a, 22, 22);
    settle(w);
    expect(mean(of(w, ids, 'archer'))[0]).toBeGreaterThan(20);
    expect(mean(of(w, ids, 'spearman'))[0]).toBeLessThan(12);
    expect(w.army.troopOf(a[0]!)!.members).toHaveLength(18);
    march(w, ids, 14, 14);
    settle(w);
    const [p, q] = [mean(of(w, ids, 'archer')), mean(of(w, ids, 'spearman'))];
    expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(2);
  });
  it('zastaví se na povel a na útěku nečeká na srovnání', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 8, 8, 'archer'), squad(w, 11, 8, 'spearman'));
    settle(w);
    march(w, ids, 30, 30);
    run(w, 6);
    order(w, ids, { do: 'halt' });
    run(w, 1);
    const at = mean(w.units);
    run(w, 4);
    expect(Math.hypot(mean(w.units)[0] - at[0], mean(w.units)[1] - at[1])).toBeLessThan(0.2);
    expect(at[0]).toBeLessThan(25);
  });
});

describe('boj pluku', () => {
  it('smíšený pluk jde na soupeře ve formaci a střelci zůstanou za obranou', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 6, 18, 'archer'), squad(w, 9, 18, 'spearman'), squad(w, 6, 22, 'swordsman'));
    order(w, ids, { do: 'turn', by: 'foe' });
    const foes = squad(w, 28, 20, 'swordsman', 1);
    order(w, foes, { do: 'stay', on: true });
    settle(w);
    order(w, ids, { do: 'target', unit: foes[0]! });
    let first = 0;
    for (let i = 0; i < 160 && count(w, 1) === 9; i++) { run(w, 0.25); if (!first && w.units.some((u) => w.army.side(u) === 1 && w.army.health(u) < 1)) { first = 1; expect(mean(of(w, ids, 'spearman', 'swordsman'))[0]).toBeGreaterThan(mean(of(w, ids, 'archer'))[0] + 0.4); } }
    expect(first).toBe(1);
    for (let i = 0; i < 40 && count(w, 1) > 0; i++) run(w, 1);
    expect(count(w, 1)).toBe(0);
    expect(count(w, 0)).toBeGreaterThan(18);
    // Po boji se zase srovnají.
    run(w, 25);
    expect(mean(of(w, ids, 'spearman'))[0]).toBeGreaterThan(mean(of(w, ids, 'archer'))[0] + 0.3);
  }, 20000);
  it('kopiníci v pluku kryjí střelce před jízdou líp, než když střelci stojí sami', () => {
    const left = (guard: boolean): number => {
      const w = custom(36, () => 2);
      const a = squad(w, 16, 16, 'archer');
      const k = guard ? [...squad(w, 18, 16, 'spearman'), ...squad(w, 20, 16, 'spearman')] : squad(w, 18, 16, 'archer');
      const ids = troop(w, a, k);
      march(w, ids, 17, 16, 0);
      if (guard) order(w, ids, { do: 'line', on: true });
      settle(w);
      const foes = troop(w, squad(w, 29, 15, 'lancer', 1), squad(w, 29, 18, 'lancer', 1));
      order(w, foes, { do: 'target', unit: ids[9]! });
      run(w, 45);
      return of(w, a, 'archer').length;
    };
    expect(left(true)).toBeGreaterThan(left(false) + 2);
  }, 30000);
  it('nájezd: jezdci se srovnají, vyrazí naráz a zraní víc soupeřů najednou', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 6, 16, 'lancer'), squad(w, 6, 22, 'lancer'));
    const foes = [...squad(w, 24, 19, 'swordsman', 1), ...squad(w, 24, 20, 'swordsman', 1)];
    order(w, foes, { do: 'stay', on: true });
    settle(w);
    order(w, ids, { do: 'charge', unit: foes[4]! });
    let hit = 0;
    let when = 0;
    for (let i = 0; i < 400 && (when === 0 || i - when < 12); i++) {
      run(w, 0.1);
      if (when === 0 && w.army.battle.crashes.length > 0) { when = i; const x = of(w, ids, 'lancer').map((u) => u.x); expect(Math.max(...x) - Math.min(...x)).toBeLessThan(5); }
    }
    hit = 18 - w.units.filter((u) => foes.includes(u.id) && w.army.health(u) === 1).length;
    expect(when).toBeGreaterThan(0);
    expect(hit).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 60 && count(w, 1) > 0; i++) run(w, 1);
    expect(count(w, 1)).toBe(0);
  }, 20000);
  it('nájezd na místo jede i bez soupeře, pěší zůstanou a jezdci se k nim vrátí', () => {
    const w = custom(40, () => 2);
    const ids = troop(w, squad(w, 8, 18, 'spearman'), squad(w, 8, 21, 'hussar'));
    settle(w);
    const before = mean(of(w, ids, 'spearman'));
    w.apply({ type: 'march', units: ids, node: w.tile(26, 20), charge: true });
    let far = 0;
    for (let i = 0; i < 30; i++) { run(w, 1); far = Math.max(far, mean(of(w, ids, 'hussar'))[0]); }
    expect(far).toBeGreaterThan(24);
    expect(mean(of(w, ids, 'spearman'))[0]).toBeCloseTo(before[0], 0);
    run(w, 20);
    expect(mean(of(w, ids, 'hussar'))[0]).toBeLessThan(13);
    w.events.length = 0;
    w.apply({ type: 'march', units: of(w, ids, 'spearman').map((u) => u.id), node: w.tile(26, 20), charge: true });
    expect(w.events.map((e) => e.text).join()).toMatch('Nájezd umí jen');
    // Za zeď bez brány se nedojede a hra to řekne.
    w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 40 }, (_, y) => w.tile(18, y)), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    w.events.length = 0;
    w.apply({ type: 'march', units: ids, node: w.tile(26, 20), charge: true });
    expect(w.events.map((e) => e.text).join()).toMatch('nedá dojet');
  });
  it('kdo drží tvar, za vzdáleným soupeřem sám neběží', () => {
    const gone = (tight: boolean): number => {
      const w = custom(30, () => 2);
      const ids = troop(w, squad(w, 10, 14, 'swordsman'), squad(w, 10, 16, 'swordsman'));
      order(w, ids, { do: 'zeal', ...MOODS[tight ? 'opatrne' : 'bezhlave'][2] });
      settle(w);
      const x = mean(of(w, ids, 'swordsman'))[0];
      const foes = squad(w, 14, 15, 'spearman', 1);
      order(w, foes, { do: 'stay', on: true });
      run(w, 4);
      return mean(of(w, ids, 'swordsman'))[0] - x;
    };
    expect(gone(true)).toBeLessThan(0.5);
    expect(gone(false)).toBeGreaterThan(1);
  });
});

describe('ukládání a krok zpět', () => {
  it('pluk s formací, čelem a číslem přežije uložení', () => {
    const w = custom(30, () => 2);
    const one = troop(w, squad(w, 8, 8, 'archer'), squad(w, 11, 8, 'spearman'));
    const two = troop(w, squad(w, 20, 20, 'lancer'));
    order(w, one, { do: 'formation', formation: 'kruh' });
    order(w, two, { do: 'depth', depth: 3 });
    order(w, two, { do: 'zeal', reach: 7, stray: 30, fire: 5 });
    march(w, two, 15, 20, 1);
    settle(w);
    const r = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    const [a, b] = [r.army.troopOf(one[0]!)!, r.army.troopOf(two[0]!)!];
    expect([a.id, a.shape, a.members]).toEqual([1, 'kruh', one]);
    expect([b.id, b.shape, b.depth, b.zeal, b.members]).toEqual([2, 'klin', 3, { reach: 7, stray: 30, fire: 5 }, two]);
    expect(b.facing).toBeCloseTo(1, 1);
    // Poškozený zápis se ignoruje.
    const bad = JSON.parse(JSON.stringify(w.save())) as { army: [number, { troop?: unknown }][] };
    bad.army[0]![1].troop = [999, 'nic'];
    bad.army[1]![1].troop = 'x';
    expect(World.load(bad as never, rules).army.troopOf(one[3]!)).toBeDefined();
  });
  it('propuštěné vrátí krok zpět i do pluku', () => {
    const w = custom(20, () => 2);
    const ids = troop(w, squad(w, 8, 8, 'archer'));
    const mark = w.mark();
    w.apply({ type: 'dismiss', units: ids.slice(0, 3) });
    run(w, 0.2);
    expect(w.army.troopOf(ids[4]!)!.members).toHaveLength(6);
    w.restore(mark);
    expect([...w.army.troopOf(ids[4]!)!.members].sort((a, b) => a - b)).toEqual(ids);
  });
});

describe('na křivé síti', () => {
  const g = vytvor({ sirka: 30, vyska: 24, nepravidelnost: 0.5 } as never);
  const os = new Osada(g, rules);
  const o = prazdna();
  os.vysky = null;
  const near = (x: number, z: number): number => nejblizsiBunka(g, x, z);
  const [cx, cz] = [0, 1].map((k) => g.quads.map((_, b) => stredBunky(g, b)[k]!).reduce((a, b) => a + b, 0) / g.quads.length) as [number, number];
  const go = (p: Postavy, s: number): void => { for (let i = 0; i < s * 30; i++) p.krok(1 / 30); };
  it('pluk drží formaci, střelci za kopiníky, a uloží se', () => {
    const rekl: string[] = [];
    const p = new Postavy(os, () => o, (s) => rekl.push(s));
    const ids = (['archer', 'spearman', 'hussar'] as const).flatMap((k, i) => p.postavOddil(k, { b: near(cx - 5 + i * 2.5, cz - 3), patro: 0 }).map((u) => u.id));
    expect(p.rozkaz(ids, { do: 'enroll' })).toBe(true);
    go(p, 8);
    p.pochod(ids, { b: near(cx + 3, cz + 2), patro: 0 }, 0);
    for (let i = 0; i < 60 && (i < 2 || p.lide.some((u) => u.cesta.length > 0) || p.vojsko.troopOf(ids[0]!)!.legs); i++) go(p, 1);
    go(p, 2);
    const l = (k: string): { x: number; y: number }[] => p.lide.filter((u) => u.kind === k).map((u) => ({ x: u.misto[0], y: u.misto[2] }));
    expect(mean(l('spearman'))[0]).toBeGreaterThan(mean(l('archer'))[0] + 0.3);
    expect(closest(p.lide.map((u) => ({ x: u.misto[0], y: u.misto[2] })))).toBeGreaterThan(0.12);
    for (const u of p.lide) expect(u.smer[0]).toBeGreaterThan(0.9);
    const q = new Postavy(os, () => o);
    q.nacti(JSON.parse(JSON.stringify(p.zapis())));
    go(q, 3);
    expect(q.vojsko.troopOf(q.lide[0]!.id)!.members).toHaveLength(ids.length);
    q.lide.forEach((u, i) => expect(Math.hypot(u.misto[0] - p.lide[i]!.misto[0], u.misto[2] - p.lide[i]!.misto[2])).toBeLessThan(0.4));
    expect(rekl).toEqual([]);
    // Nájezd jede i tady.
    const foe = p.postavOddil('swordsman', { b: near(cx - 5, cz + 2), patro: 0 }, 1).map((u) => u.id);
    p.rozkaz(foe, { do: 'stay', on: true });
    expect(p.rozkaz(ids, { do: 'charge', unit: foe[0]! })).toBe(true);
    let crash = 0;
    for (let i = 0; i < 20 * 30; i++) { p.krok(1 / 30); crash = Math.max(crash, p.vojsko.battle.crashes.length); }
    expect(crash).toBeGreaterThan(1);
  }, 30000);
});
