import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { coversAt, obstacleAt } from '../src/sim/army/cover';
import { chance, clear, cover, inView, zones, wound } from '../src/sim/army/shooting';
import { homeAt } from '../src/sim/homes';
import { validateRules } from '../src/sim/rules';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, rules, run } from './helpers';

const { combat, units } = rules;
const luk = units.archer!.ranks!;
const kuse = units.crossbow!.ranks!;
type Side = 0 | 1 | 2 | 3;
const squad = (w: World, x: number, y: number, side: Side, kind = 'archer', floor: 0 | 1 | 2 = 0, rank = 1): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, squad: true, rank, place: { floor } }); return w.units.slice(n).map((u) => u.id); };
const one = (w: World, x: number, y: number, side: Side, kind = 'archer', floor: 0 | 1 | 2 = 0, rank = 1): number => { w.apply({ type: 'recruit', x, y, kind, side, rank, place: { floor } }); return w.units.at(-1)!.id; };
const order = (w: World, ids: number[], o: Order): void => w.apply({ type: 'order', units: ids, order: o });
const wall = (w: World, y: number, high = 1, thick = 1): void => w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: w.w - 2 }, (_, i) => w.tile(i + 1, y)), free: true, spec: { kind: 'kamen', thick, high } } as never);
const house = (w: World, xs: number[], y: number, floors = 1): void => { for (let i = 0; i < floors; i++) w.apply({ type: 'build', structure: 'house', tiles: xs.map((x) => w.tile(x, y)), free: true, spec: { style: 'mestska', material: 'kamen' } } as never); };
const count = (w: World, side: number): number => w.units.filter((u) => w.army.side(u) === side).length;
const at = (x: number, h: number): { x: number; y: number; h: number } => ({ x, y: 0, h });

describe('počty střelby', () => {
  it('dostřel se řídí šikmým vrhem, šance klesá s dálkou a zbroj ubírá zranění', () => {
    const gun = { ...luk[0]!, range: 6, far: 8, least: 1 };
    expect(zones(gun, 0)).toEqual({ least: 1, aimed: 6, far: 8 });
    // Vrh pod 45°: y = x − x²/R dopadne o dh níž právě ve vzdálenosti R·√(1 + 2·dh/R) až na malý rozdíl; nejlepší úhel dává přesně tuhle.
    const best = (dh: number): number => { let m = 0; for (let a = 1; a < 89; a += 0.1) { const t = Math.tan((a * Math.PI) / 180); const k = (1 + t * t) / (2 * 8); m = Math.max(m, (t + Math.sqrt(Math.max(0, t * t + 4 * k * dh))) / (2 * k)); } return m; };
    for (const dh of [0, 1, 3]) expect(zones(gun, dh).far).toBeCloseTo(best(dh), 2);
    expect(zones(gun, -1).far).toBeLessThan(8);
    expect(zones(gun, -5).far).toBe(0);
    const p = (d: number, h = 0): number => chance(combat, gun, at(0, h), at(d, 0), [], false);
    expect(p(2)).toBeGreaterThan(p(4));
    expect(p(4)).toBeGreaterThan(p(6));
    // Za dobře mířitelnou vzdáleností šance rychle padá, pod nejmenší není žádná.
    expect(p(6) - p(7)).toBeGreaterThan(1.3 * (p(5) - p(6)));
    expect([p(0.5), p(8.2), p(8.2, 1) > 0]).toEqual([0, 0, true]);
    expect([wound(combat, 12, 0, 0), wound(combat, 12, 0, 5), wound(combat, 24, 4, 3), wound(combat, 5, 0, 9)]).toEqual([12, 4.5, 24, 2]);
  });
  it('zub kryje nabíjejícího víc než mířícího, shora míň a zezadu vůbec', () => {
    const zub = [{ kind: 'cimburi' as const, dir: [1, 0] as [number, number] }];
    const c = (h: number, aiming: boolean, x = 5): number => cover(combat, zub, at(x, h), at(0, 1), aiming);
    expect(c(1, false)).toBeGreaterThan(0.7);
    expect(c(1, true)).toBeLessThan(0.3);
    expect(c(4, false)).toBeLessThan(c(1, false));
    expect(c(1, false, -5)).toBe(0);
  });
  it('ze střílny je vidět jen před sebe', () => {
    const s = [{ kind: 'strilna' as const, dir: [1, 0] as [number, number] }];
    const see = (x: number, y: number): boolean => inView(combat, s, at(0, 0), { x, y, h: 0 });
    expect([see(4, 0), see(4, 2), see(4, 4), see(-3, 1)]).toEqual([true, true, false, true]);
  });
  it('lučištník nízkou zeď přestřelí, kušičník ne; přes vysokou nevidí ani jeden', () => {
    const w = custom(16, () => 2);
    wall(w, 8);
    const g = w.ground(4.5, 4.5);
    const shot = (arc: number, from = 5.5, to = 11.5): boolean => clear((x, y) => obstacleAt(w, x, y), { x: 7.5, y: from, h: g }, { x: 7.5, y: to, h: g }, arc);
    expect([shot(units.archer!.shot!.arc), shot(units.crossbow!.shot!.arc)]).toEqual([true, false]);
    // Těsně za zdí je mrtvý úhel.
    expect(shot(units.archer!.shot!.arc, 5.5, 9.2)).toBe(false);
    const v = custom(16, () => 2);
    wall(v, 8, 3);
    expect(clear((x, y) => obstacleAt(v, x, y), { x: 7.5, y: 5.5, h: g }, { x: 7.5, y: 11.5, h: g }, 0.18)).toBe(false);
  });
  it('zábrany odpovídají stavbě pod nohama', () => {
    const w = custom(16, () => 2);
    wall(w, 8);
    house(w, [5, 6], 3, 2);
    expect(coversAt(w, 7, 8, 1).map((c) => [c.kind, c.dir!.map((v) => Math.round(v) || 0)])).toEqual([['cimburi', [0, 1]], ['cimburi', [0, -1]]]);
    expect(coversAt(w, 7, 11, 0)).toEqual([]);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(3, 8)], free: true, spec: { kind: 'kamen', high: 1, size: 0 } } as never);
    expect(coversAt(w, 3, 8, 1)).toEqual([{ kind: 'cimburi' }]);
  });
});

/** Odehraje několik bitev a vrátí podíl výher první strany a kolik lidí průměrně zbude. */
function fight(make: (w: World) => void, games = 14): { win: number; left: [number, number] } {
  let win = 0;
  const left: [number, number] = [0, 0];
  for (let k = 0; k < games; k++) {
    const w = custom(16, () => 2);
    // Jiná čísla lidí znamenají jinou náhodu.
    for (let i = 0; i < k * 13; i++) w.apply({ type: 'recruit', x: 1, y: 1, place: { floor: 0 } });
    w.apply({ type: 'dismiss', units: w.units.map((u) => u.id) });
    if (k > 0) (w as unknown as { nextUnit: number }).nextUnit += k * 40;
    make(w);
    for (let t = 0; t < 200 && count(w, 0) && count(w, 1); t++) run(w, 1);
    if (count(w, 0) > 0 && count(w, 1) === 0) win++;
    left[0] += count(w, 0) / games; left[1] += count(w, 1) / games;
  }
  return { win: win / games, left };
}

describe('bitvy vycházejí jako v tabulce návrhu', () => {
  it('na rovině nemá nikdo výhodu', () => { const { win } = fight((w) => { squad(w, 7, 4, 0); squad(w, 7, 9, 1); }, 24); expect(win).toBeGreaterThan(0.25); expect(win).toBeLessThan(0.75); }, 30000);
  it('hradba vydá zhruba za dvojnásobek lidí a trojnásobná přesila ji vezme', () => {
    const { win, left } = fight((w) => { wall(w, 4); squad(w, 7, 4, 0, 'archer', 1); squad(w, 6, 9, 1); squad(w, 8, 9, 1); }, 8);
    expect(win).toBeGreaterThan(0.5);
    expect(left[1]).toBeLessThan(6);
    expect(fight((w) => { wall(w, 4); squad(w, 7, 4, 0, 'archer', 1); for (const x of [5, 7, 9]) squad(w, x, 9, 1); }, 4).win).toBeLessThan(0.3);
  }, 30000);
  it('hejtmané porazí dvojnásobek nováčků a kušičníci lučištníky stejné úrovně', () => {
    expect(fight((w) => { squad(w, 7, 4, 0, 'archer', 0, 5); squad(w, 6, 9, 1); squad(w, 8, 9, 1); }, 6).win).toBeGreaterThan(0.6);
    expect(fight((w) => { squad(w, 7, 4, 0, 'crossbow'); squad(w, 7, 9, 1); }, 24).win).toBeGreaterThan(0.5);
  }, 30000);
});

describe('střelba ve hře', () => {
  it('stejný začátek dá stejnou bitvu a uložení uprostřed ji nerozbije', () => {
    const play = (): string => { const w = custom(16, () => 2); squad(w, 7, 4, 0); squad(w, 7, 9, 1); run(w, 12); return JSON.stringify(w.save()); };
    const a = play();
    expect(play()).toBe(a);
    const w = World.load(JSON.parse(a), rules);
    run(w, 5);
    expect(w.units.length).toBeGreaterThan(5);
  });
  it('nestřílet znamená nestřílet, určený cíl má přednost a po jeho pádu se vybírá znovu', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 7, 4, 0);
    const foes = [one(w, 5, 9, 1), one(w, 9, 9, 1)];
    order(w, [...a, ...foes], { do: 'fire', free: false });
    run(w, 8);
    expect(w.army.battle.shots).toEqual([]);
    order(w, a, { do: 'target', unit: foes[1]! });
    run(w, 25);
    expect(w.units.map((u) => u.id)).toEqual([...a, foes[0]]);
    expect(w.army.hp(w.units.at(-1)!)).toBe(50);
  });
  it('kdo na cíl nedostřelí, dojde blíž, leda má držet místo; kdo jde, nestřílí', () => {
    const w = custom(24, () => 2);
    const a = squad(w, 4, 4, 0);
    const foe = one(w, 19, 19, 1);
    order(w, [foe], { do: 'fire', free: false });
    order(w, a, { do: 'stay', on: true });
    order(w, a, { do: 'target', unit: foe });
    expect(w.units.every((u) => u.path.length === 0)).toBe(true);
    order(w, a, { do: 'stay', on: false });
    order(w, a, { do: 'target', unit: foe });
    for (let i = 0; i < 60; i++) { run(w, 0.1); if (w.units[0]!.path.length > 0) expect(w.army.soldier(w.units[0]!).phase).toBe('load'); }
    run(w, 30);
    expect(count(w, 1)).toBe(0);
  });
  it('salva vyletí naráz', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 7, 4, 0, 'archer', 0, 2);
    const b = squad(w, 7, 9, 1);
    order(w, b, { do: 'fire', free: false });
    order(w, a, { do: 'salvo' });
    let most = 0;
    let last = 0;
    for (let i = 0; i < 180; i++) { run(w, 1 / 30); const ids = w.army.battle.shots.filter((s) => s.age <= 1 / 30 + 1e-9).length; most = Math.max(most, ids); last += ids > 0 && most < 7 ? 1 : 0; }
    expect(most).toBeGreaterThanOrEqual(7);
    order(w, b, { do: 'salvo' });
    expect(w.events.map((e) => e.text).join()).toMatch('druhé úrovně');
  });
  it('zkušený lučištník střílí přes zeď na cíl, který vidí spolubojovník, nováček ne', () => {
    const play = (rank: number): number => {
      const w = custom(16, () => 2);
      wall(w, 8, 3);
      w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(7, 8)], free: true, spec: { kind: 'kamen', high: 0, size: 0 } } as never);
      const spy = one(w, 7, 8, 0, 'archer', 1, 1);
      const back = one(w, 7, 5, 0, 'archer', 0, rank);
      order(w, [spy, back], { do: 'form' });
      const foe = one(w, 7, 11, 1);
      order(w, [foe], { do: 'fire', free: false });
      w.army.soldier(w.units.find((u) => u.id === foe)!);
      let blind = 0;
      for (let i = 0; i < 240; i++) { run(w, 1 / 30); if (w.army.battle.shots.some((s) => s.by === back)) blind++; }
      return blind;
    };
    expect(play(1)).toBe(0);
    expect(play(3)).toBeGreaterThan(0);
  });
  it('kušičník od třetí úrovně si v poli postaví pavézu, na hradbě ne', () => {
    const w = custom(16, () => 2);
    wall(w, 4);
    const [field, up] = [one(w, 9, 6, 0, 'crossbow', 0, 3), one(w, 7, 4, 0, 'crossbow', 1, 3)];
    const foe = one(w, 8, 10, 1);
    order(w, [foe], { do: 'fire', free: false });
    run(w, 3);
    const has = (id: number): boolean => w.army.battle.shielded(w.units.find((u) => u.id === id)!);
    expect([has(field), has(up)]).toEqual([true, false]);
  });
  it('zápalné šípy zapálí trávu v místě dopadu', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 7, 4, 0, 'archer', 0, 5);
    const b = squad(w, 7, 9, 1, 'crossbow', 0, 5);
    order(w, b, { do: 'fire', free: false });
    order(w, a, { do: 'flame', on: true });
    run(w, 14);
    expect(w.fire).not.toBeNull();
  });
});

describe('zkušenosti a povyšování', () => {
  it('zkušenost dává způsobené zranění a úroveň zvýší životy i přesnost', () => {
    const w = custom(16, () => 2);
    const id = one(w, 7, 4, 0);
    const u = w.units[0]!;
    for (let i = 0; i < 2; i++) { const foe = one(w, 7, 7, 1); order(w, [foe], { do: 'fire', free: false }); run(w, 40); expect(count(w, 1)).toBe(0); }
    expect(w.army.soldier(u).xp).toBeGreaterThanOrEqual(99);
    expect(w.army.ready(u)).toBe(true);
    // Bez stavění zdarma se výstroj vyzvedává doma a platí se.
    order(w, [id], { do: 'promote', free: false });
    expect([w.army.rank(u), w.events.map((e) => e.text).join()]).toEqual([1, expect.stringMatching('vyzvedává v domě')]);
    house(w, [3, 4], 4);
    w.apply({ type: 'enter', unit: id, tile: w.tile(4, 4) });
    run(w, 15);
    expect(u.home).toBeDefined();
    const wood = w.stock.wood!;
    order(w, [id], { do: 'promote', free: false });
    expect([w.army.rank(u), w.army.maxHp(u), wood - w.stock.wood!]).toEqual([2, 53, 6]);
    expect(w.army.whyNoRank(u, true)).toMatch('zkušeností');
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect([back.army.rank(back.units[0]!), back.army.hp(back.units[0]!)]).toEqual([2, w.army.hp(u)]);
  });
  it('každá úroveň je lepší než předchozí a pravidla popíšou chybu v úrovních', () => {
    for (const l of [luk, kuse]) l.slice(1).forEach((r, i) => { const p = l[i]!; expect(r.xp).toBeGreaterThan(p.xp); expect(r.accuracy).toBeGreaterThan(p.accuracy); expect(r.reload).toBeLessThan(p.reload); expect(r.hp).toBeGreaterThan(p.hp); });
    const broken = structuredClone(rules);
    broken.units.archer!.ranks![1]!.xp = 0;
    broken.units.archer!.ranks![2]!.skill = 'kouzlo';
    broken.units.lancer!.charge!.from = 0;
    broken.combat.covers.paveza.hide = 0;
    expect(validateRules(broken).filter((e) => /units\/|combat\.json/.test(e)).length).toBeGreaterThanOrEqual(4);
  });
});

describe('dýky a dobývání', () => {
  it('kdo se dostane na dosah, bojuje dýkou místo střelby', () => {
    const w = custom(16, () => 2);
    const [a, b] = [squad(w, 7, 7, 0), one(w, 8, 7, 1)];
    run(w, 12);
    expect(count(w, 1)).toBe(0);
    expect(a).not.toContain(b);
    expect(w.army.battle.shots.every((s) => s.by !== b)).toBe(true);
  });
  it('dobytý dům změní vlajku', () => {
    const w = custom(18, () => 2);
    house(w, [8, 9], 8, 2);
    const flag = (): (number | null)[] => [...w.army.holders().values()].map((h) => h.side);
    const guard = [one(w, 8, 12, 1), one(w, 9, 12, 1)];
    for (const unit of guard) w.apply({ type: 'enter', unit, tile: w.tile(8, 8) });
    run(w, 20);
    expect(flag()).toEqual([1]);
    const a = squad(w, 8, 14, 0);
    order(w, a, { do: 'fire', free: false });
    for (const unit of a) w.apply({ type: 'enter', unit, tile: w.tile(8, 8) });
    let hidden = false;
    for (let i = 0; i < 50; i++) { run(w, 1); hidden ||= w.units.some((u) => w.army.brawls(u)); }
    expect(hidden).toBe(true);
    expect([count(w, 1), flag()]).toEqual([0, [0]]);
    expect(count(w, 0)).toBeGreaterThan(5);
  });
  it('do domu plného soupeřů se dá vtrhnout, do plného vlastních lidí ne', () => {
    const w = custom(18, () => 2);
    house(w, [8], 8);
    const { capacity } = homeAt(w, 8, 8)!;
    for (let i = 0; i < capacity; i++) { const id = one(w, 5 + i, 12, 1, 'worker'); w.apply({ type: 'enter', unit: id, tile: w.tile(8, 8) }); }
    run(w, 25);
    const [friend, foe] = [one(w, 9, 12, 1), one(w, 10, 12, 0)];
    w.events = [];
    w.apply({ type: 'enter', unit: friend, tile: w.tile(8, 8) });
    expect(w.events.map((e) => e.text).join()).toMatch('Dům je plný');
    w.events = [];
    w.apply({ type: 'enter', unit: foe, tile: w.tile(8, 8) });
    expect(w.events).toEqual([]);
  });
  it('věž se vezme útokem po hradbě, i když jsou na ní všechna místa obsazená', () => {
    const w = custom(16, () => 2);
    wall(w, 8);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(7, 8)], free: true, spec: { kind: 'kamen', high: 1, size: 0 } } as never);
    for (let i = 0; i < 4; i++) order(w, [one(w, 7, 8, 1, 'archer', 1)], { do: 'fire', free: false });
    const a = squad(w, 3, 8, 0, 'archer', 1, 3);
    order(w, a, { do: 'fire', free: false });
    w.apply({ type: 'march', units: a, node: w.tile(7, 8) + w.w * w.h });
    run(w, 45);
    expect(count(w, 1)).toBe(0);
    expect([...w.army.holders().values()].map((h) => h.side)).toEqual([0]);
  });
});

describe('na křivé síti', () => {
  it('platí stejná střelba: hradba kryje, vysoká zeď zastaví šíp a dům se dá dobýt', () => {
    const g = vytvor({ velikost: 8 });
    const os = new Osada(g, rules);
    const t = rovina(g);
    t.urovne.fill(2);
    os.vysky = t.urovne;
    const o = prazdna();
    const [dum, vez] = [nejblizsiBunka(g, -5, 0), nejblizsiBunka(g, 3, 0)];
    os.postav(o, dum, { style: 'mestska', material: 'kamen' });
    expect(postavHradbu(os, o, vez, 'tower', { kind: 'kamen', high: 1 } as never)).toBeNull();
    const hori: number[] = [];
    const p = new Postavy(os, () => o, () => {}, () => {}, (b) => hori.push(b));
    const straz = [0, 1, 2, 3].map(() => p.postav('archer', { b: vez, patro: 1 }, 1)!);
    const q = p.postavOddil('archer', { b: nejblizsiBunka(g, 3, 5), patro: 0 }, 0, 1);
    const jede = (s: number, dt = 0.05): void => { for (let i = 0; i < s / dt; i++) p.krok(dt); };
    let strely = 0;
    for (let i = 0; i < 200; i++) { p.krok(0.05); strely = Math.max(strely, p.vojsko.battle.shots.length); }
    expect(strely).toBeGreaterThan(1);
    const hp = (l: typeof q): number => l.reduce((n, u) => n + p.vojsko.hp(u), 0) / l.length;
    expect(hp(straz)).toBeGreaterThan(hp(q));
    p.rozkaz(q.map((u) => u.id), { do: 'fire', free: false });
    p.propust(straz);
    const obrana = p.postav('archer', { b: nejblizsiBunka(g, -5, 4), patro: 0 }, 2)!;
    p.rozkaz([obrana.id], { do: 'fire', free: false });
    expect(p.vejit(obrana, dum)).toBe(true);
    jede(20, 0.2);
    expect(p.drzi(dum)).toMatch('žlutá');
    const zivi = p.lide.filter((u) => u !== obrana);
    expect(zivi.length).toBeGreaterThan(2);
    for (const u of zivi) p.vejit(u, dum);
    jede(60, 0.2);
    expect(p.drzi(dum)).toMatch('modrá');
    expect(hori).toEqual([]);
  });
});
