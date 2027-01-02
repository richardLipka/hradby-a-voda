import { describe, expect, it } from 'vitest';
import { flagSpot } from '../src/render/flagSpot';
import { onEmblem } from '../src/render/flags';
import { Army, type Battlefield, type Fighter } from '../src/sim/army/army';
import { holders, holdText } from '../src/sim/army/holders';
import { EMBLEMS, validateRules } from '../src/sim/rules';
import { homeAt } from '../src/sim/homes';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { custom, loadMap, rules, run } from './helpers';

const town = (floors = 2): World => {
  const w = custom(16, () => 2);
  w.apply({ type: 'build', structure: 'house', tiles: [w.tile(6, 6), w.tile(7, 6)], free: true, spec: { style: 'mestska', material: 'kamen' } } as never);
  for (let i = 1; i < floors; i++) w.apply({ type: 'build', structure: 'house', tiles: [w.tile(6, 6), w.tile(7, 6)], free: true, spec: { style: 'mestska', material: 'kamen' } } as never);
  return w;
};
const add = (w: World, x: number, y: number, side = 0, kind = 'archer'): number => { w.apply({ type: 'recruit', x, y, kind, side }); return w.units.at(-1)!.id; };
const enter = (w: World, unit: number): void => w.apply({ type: 'enter', unit, tile: w.tile(6, 6) });
const flags = (w: World): (number | null)[] => [...w.army.holders().values()].map((h) => h.side);

describe('držení budov', () => {
  it('drží strana, která má v budově nejvíc lidí; při rovnosti nikdo', () => {
    const at = { key: 1, house: true, craft: null };
    const hold = (sides: number[]): number | null => holders(sides, () => at, (s) => s).get(1)!.side;
    expect([hold([2]), hold([0, 1, 1]), hold([0, 1]), hold([0, 1, 2, 2]), hold([3, 3, 1, 1, 0])]).toEqual([2, 1, null, 2, null]);
    expect(holders([1], () => null, (s) => s).size).toBe(0);
    expect(holdText(undefined, rules.combat)).toBe('nikdo');
    expect(holdText(holders([1, 1, 0], () => at, (s) => s).get(1), rules.combat)).toBe('červená strana, 2 lidé');
    expect(holdText(holders([1, 0], () => at, (s) => s).get(1), rules.combat)).toBe('nikdo, je v ní stejně modrá a červená');
  });
  it('vejde-li někdo do domu, objeví se vlajka jeho strany, a po odchodu zmizí', () => {
    const w = town();
    const u = add(w, 5, 11, 1);
    run(w, 1);
    expect(flags(w)).toEqual([]);
    enter(w, u);
    run(w, 25);
    expect(w.units[0]!.home).toBeDefined();
    expect(flags(w)).toEqual([1]);
    w.apply({ type: 'side', units: [u], side: 3 });
    expect(flags(w)).toEqual([3]);
    w.apply({ type: 'leave', unit: u });
    run(w, 5);
    expect(flags(w)).toEqual([]);
  });
  it('věž drží posádka, ne ten, kdo jí jen prochází po hradbě', () => {
    const w = custom(16, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: [4, 5, 6, 8, 9, 10].map((x) => w.tile(x, 8)), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(7, 8)], free: true, spec: { kind: 'kamen', high: 1, size: 0 } } as never);
    w.apply({ type: 'recruit', x: 4, y: 8, kind: 'archer', side: 2, place: { floor: 1 } });
    expect(w.units).toHaveLength(1);
    const u = w.units[0]!;
    let through = false;
    w.apply({ type: 'move', unit: u.id, x: 10, y: 8, up: true });
    run(w, 8, () => { if (Math.floor(u.x) === 7) { through = true; expect(flags(w)).toEqual([]); } });
    expect([through, Math.floor(u.x)]).toEqual([true, 10]);
    w.apply({ type: 'move', unit: u.id, x: 7, y: 8, up: true });
    run(w, 6);
    expect(flags(w)).toEqual([2]);
  });
});

describe('životy', () => {
  it('zraněný se doma léčí, těžce zraněný jde pomaleji a padlý zmizí', () => {
    const w = town();
    const [u, foe] = [add(w, 5, 11), add(w, 9, 11, 1)];
    const [a, b] = [w.units[0]!, w.units[1]!];
    expect([w.army.hp(a), w.army.maxHp(a), w.army.pace(a)]).toEqual([50, 50, 1]);
    expect(w.army.hurt(a, 40)).toBe(false);
    expect(w.army.pace(a)).toBe(0.75);
    run(w, 3);
    expect(w.army.hp(a)).toBe(10);
    enter(w, u);
    run(w, 25 + rules.combat.healing.rest);
    const hp = w.army.hp(a);
    expect(hp).toBeGreaterThan(12);
    // Kdo je v domě, toho zvenku nikdo netrefí.
    expect(foe).toBe(b.id);
    expect(w.army.hurt(b, 1000)).toBe(true);
    run(w, 5);
    expect(w.units.map((o) => o.id)).toEqual([u]);
    expect(w.army.hp(a)).toBeCloseTo(Math.min(50, hp + 5), 0);
    run(w, 60);
    expect(w.army.hp(a)).toBe(50);
  });
  it('krok zpět vrátí propuštěného i stranu, ale ne padlého, a zranění nevyléčí', () => {
    const w = town();
    const [a, b, c] = [add(w, 5, 11, 1), add(w, 6, 11), add(w, 8, 11)];
    const mark = w.mark();
    w.army.hurt(w.units[0]!, 20);
    w.army.hurt(w.units[1]!, 99);
    run(w, 0.1);
    w.apply({ type: 'side', units: [a], side: 2 });
    w.apply({ type: 'dismiss', units: [c] });
    expect(w.units.map((u) => u.id)).toEqual([a]);
    w.restore(mark);
    expect(w.units.map((u) => [u.id, w.army.side(u), w.army.hp(u)])).toEqual([[a, 1, 30], [c, 0, 50]]);
    expect(w.army.fallen(b)).toBe(true);
  });
});

describe('ukládání', () => {
  it('hra i mapa si pamatují strany a životy a hra pokračuje stejně', () => {
    const w = town();
    const u = add(w, 5, 11, 3);
    add(w, 6, 11, 0, 'worker');
    w.army.hurt(w.units[0]!, 12.5);
    enter(w, u);
    run(w, 6);
    const twin = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(w, 8); run(twin, 8);
    expect(twin.units).toEqual(w.units);
    expect(twin.army.save()).toEqual(w.army.save());
    const again = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules);
    expect(again.units.map((o) => [again.army.side(o), again.army.hp(o)])).toEqual(w.units.map((o) => [w.army.side(o), w.army.hp(o)]));
  });
  it('starší hra bez stran se otevře se zdravými lidmi první strany a nesmysly v souboru nevadí', () => {
    const w = custom(12, () => 2, { units: [{ kind: 'worker', x: 4, y: 4, side: 9, hp: -3 }, { kind: 'archer', x: 5, y: 4, side: 1 }] });
    expect(w.units.map((u) => [w.army.side(u), w.army.hp(u)])).toEqual([[0, 40], [1, 50]]);
    const { army, ...old } = w.save();
    expect(army).toHaveLength(2);
    const back = World.load(old, rules);
    expect(back.units.map((u) => [back.army.side(u), back.army.hp(u)])).toEqual([[0, 40], [0, 50]]);
  });
  it('pravidla popíšou chybu v combat.json', () => {
    expect(validateRules(rules)).toEqual([]);
    const broken = { ...rules, combat: { ...rules.combat, sides: [{ name: '', color: 'red', mark: '#fff', emblem: 'drak' }], healing: { home: -1, crafts: ['kouzelnik'] } } } as never;
    expect(validateRules(broken).filter((e) => e.startsWith('combat.json')).length).toBeGreaterThanOrEqual(5);
  });
});

describe('na křivé síti', () => {
  const mesto = (): { os: Osada; p: Postavy; dum: number; vez: number } => {
    const g = vytvor({ velikost: 6 });
    const os = new Osada(g, rules);
    const t = rovina(g);
    t.urovne.fill(2);
    os.vysky = t.urovne;
    const o = prazdna();
    const [dum, vez] = [nejblizsiBunka(g, 0.4, 0.4), nejblizsiBunka(g, 4, 0)];
    os.postav(o, dum, { style: 'mestska', material: 'kamen' });
    expect(postavHradbu(os, o, vez, 'tower', { kind: 'kamen', high: 1 } as never)).toBeNull();
    return { os, p: new Postavy(os, () => o), dum, vez };
  };
  it('platí stejná pravidla: vlajka, léčení, uložení a krok zpět', () => {
    const { os, p, dum, vez } = mesto();
    const straz = p.postav('archer', { b: vez, patro: 1 }, 1)!;
    const u = p.privest([-4, -4], 'archer')!;
    p.vojsko.setSide(u, 2);
    p.rozkaz([u.id, straz.id], { do: 'fire', free: false });
    p.vojsko.hurt(u, 30);
    expect(p.vlajky().map((f) => f.side)).toEqual([1]);
    expect(p.drzi(vez)).toBe('červená strana, 1 člověk');
    expect(p.vejit(u, dum)).toBe(true);
    for (let i = 0; i < 600; i++) p.krok(0.05);
    expect(p.vlajky().map((f) => f.side).sort()).toEqual([1, 2]);
    expect(p.vojsko.hp(u)).toBeGreaterThan(25);
    for (const f of p.vlajky()) expect(Number.isFinite(f.x + f.y + f.z)).toBe(true);
    const q = new Postavy(os, () => (p as unknown as { obec(): ReturnType<typeof prazdna> }).obec());
    q.nacti(JSON.parse(JSON.stringify(p.zapis())));
    expect(q.zapis()).toEqual(p.zapis());
    const krok = p.kopie();
    p.vojsko.setSide(u, 0);
    p.vojsko.hurt(straz, 99);
    p.krok(0.05);
    expect(p.lide).toEqual([u]);
    p.vrat(krok, true);
    expect(p.lide.map((o) => [o.id, p.vojsko.side(o)])).toEqual([[u.id, 2]]);
    // Po přestavbě sítě zůstanou lidem čísla.
    const n = new Postavy(os, () => (p as unknown as { obec(): ReturnType<typeof prazdna> }).obec());
    n.navaz(p); n.prevezmi(p);
    expect(n.lide.map((o) => [o.id, n.vojsko.side(o)])).toEqual([[u.id, 2]]);
    n.vrat(krok, true);
    expect(n.lide).toHaveLength(1);
    expect(n.postav('worker', { b: vez, patro: 1 })!.id).toBeGreaterThan(u.id);
  });
});

describe('žerdě', () => {
  it('na každé budově zkušebních map stojí žerď na ní, ne ve vzduchu ani uvnitř', () => {
    for (const id of ['domy', 'plzen', 'palace', 'kostely', 'mlyny']) {
      const w = new World(loadMap(id), rules);
      const seen = new Set<number>();
      let n = 0;
      for (let t = 0; t < w.structures.length; t++) {
        const [x, y] = [t % w.w, Math.floor(t / w.w)];
        const home = homeAt(w, x, y);
        if (!home || seen.has(home.id)) continue;
        seen.add(home.id);
        const at = flagSpot(w, x, y);
        expect(at, `${id} ${x},${y}`).not.toBeNull();
        expect(home.tiles.some(([i, j]) => Math.floor(at!.x) === i && Math.floor(at!.y) === j)).toBe(true);
        expect(at!.h).toBeGreaterThan(w.ground(at!.x, at!.y) + 0.4);
        n++;
      }
      expect(n, id).toBeGreaterThan(2);
    }
  });
  it('znaky stran se od sebe liší a vyplní rozumnou část látky', () => {
    const area = EMBLEMS.map((e) => { let n = 0; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (onEmblem(e, (i + 0.5) / 40, (j + 0.5) / 40)) n++; return n / 1600; });
    for (const a of area) { expect(a).toBeGreaterThan(0.12); expect(a).toBeLessThan(0.55); }
  });
  it('modul nezná svět, stačí mu seznam lidí', () => {
    const people = [{ id: 1, kind: 'worker' }, { id: 2, kind: 'archer' }];
    const army = new Army({ people: () => people, place: () => ({ key: 5, house: true, craft: 'lekarnik' }), left: () => 0, busy: () => false } as unknown as Battlefield<Fighter>, () => rules);
    army.hurt(people[0]!, 9);
    army.step(1);
    expect(army.hp(people[0]!)).toBe(31);
    // Léčit se začne až po chvíli klidu.
    for (let i = 1; i < rules.combat.healing.rest; i++) army.step(1);
    expect(army.hp(people[0]!)).toBe(34);
  });
});
