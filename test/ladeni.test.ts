import { describe, expect, it } from 'vitest';
import { fit, growth, LIMITS, plainKeys, power, rankKeys, scaleRanks, setGrowth, tune, tuningOf } from '../src/sim/army/tuning';
import { World } from '../src/sim/world';
import { unitRules } from '../src/units';
import { custom, rules } from './helpers';

const flat = (): World => custom(20, () => 2);
const soldier = (w: World, kind: string, x: number, y: number, side = 0, rank = 1): number => { w.apply({ type: 'recruit', x, y, kind, side, rank, place: { floor: 0 } }); return w.units.at(-1)!.id; };
const unit = (w: World, id: number): World['units'][number] => w.units.find((u) => u.id === id)!;

describe('ladění jednotek', () => {
  it('základní hodnoty sedí na kroky a meze editoru', () => {
    for (const [id, u] of Object.entries(unitRules)) {
      for (const k of plainKeys(u)) expect([id, k, fit(k, u[k]!)]).toEqual([id, k, u[k]]);
      u.ranks?.forEach((r, i) => { for (const k of rankKeys(u)) expect([id, i, k, fit(k, r[k]!)]).toEqual([id, i, k, r[k]]); });
      for (const v of Object.values(u.against ?? {})) expect([id, fit('against', v)]).toEqual([id, v]);
    }
  });
  it('úpravy se zapíšou jen jako rozdíl a složí se zpátky', () => {
    expect(tuningOf(unitRules, structuredClone(unitRules))).toEqual({});
    expect(tune(unitRules, undefined)).toBe(unitRules);
    const mine = structuredClone(unitRules);
    mine.archer!.ranks![2]!.hp = 99;
    mine.archer!.ranks![1]!.cost = { wood: 9 };
    mine.archer!.against = { jizda: 0.5 };
    mine.worker!.speed = 3;
    const t = tuningOf(unitRules, mine);
    expect(t).toEqual({ archer: { against: { kopinik: 1, stroj: 1, lod: 1, jizda: 0.5 }, ranks: [null, { cost: { wood: 9 } }, { hp: 99 }, null, null] }, worker: { plain: { speed: 3 } } });
    expect(tune(unitRules, JSON.parse(JSON.stringify(t)))).toEqual(mine);
    expect(unitRules.archer!.ranks![2]!.hp).toBe(56);
  });
  it('poškozený zápis hru nerozbije', () => {
    for (const bad of [null, 3, 'x', [], { archer: null }, { archer: { ranks: 'x', against: 5 } }, { nikdo: {} }, { constructor: {} }]) expect(tune(unitRules, bad)).toEqual(unitRules);
    const u = tune(unitRules, { archer: { against: { jizda: 'x', drak: 3 }, ranks: [{ hp: -5, speed: 99, xp: 50, cost: { wood: 5 } }, { xp: 1, reload: NaN, cost: { zlato: 5 } }, { xp: 20 }] } }).archer!;
    expect(u.ranks![0]).toMatchObject({ hp: LIMITS.hp[0], speed: LIMITS.speed[1], xp: 0 });
    expect(u.ranks![0]!.cost).toBeUndefined();
    expect(u.ranks!.map((r) => r.xp)).toEqual([0, 10, 20, 300, 550]);
    expect(Object.keys(u.ranks![1]!.cost!)).toEqual(['wood']);
    expect(u.against).toEqual(unitRules.archer!.against);
    expect([u.hp, u.speed]).toEqual([10, 6]);
  });
  it('posuvníky mění úrovně společně', () => {
    const base = unitRules.swordsman!.ranks!;
    const mine = structuredClone(base);
    scaleRanks(mine, ['hp'], 2);
    expect(mine.map((r) => r.hp)).toEqual(base.map((r) => r.hp * 2));
    expect(growth(base, mine)).toBeCloseTo(1);
    setGrowth(base, mine, 0);
    expect(new Set(mine.map((r) => r.hp))).toEqual(new Set([130]));
    expect(new Set(mine.map((r) => r.armor))).toEqual(new Set([base[0]!.armor]));
    setGrowth(base, mine, 1);
    expect(mine.map((r) => r.hp)).toEqual(base.map((r) => r.hp * 2));
  });
  it('změna platí hned, drží podíl životů, jde vrátit a uloží se', () => {
    const w = flat();
    const id = soldier(w, 'swordsman', 5, 5);
    (w.army.soldier(unit(w, id)) as { hp: number }).hp = 32.5;
    const mark = w.mark();
    // Podle rev pozná hra, že je co vracet.
    const rev = w.rev.units;
    w.apply({ type: 'unitRules', units: { swordsman: { ranks: [{ hp: 200, speed: 4 }] } } });
    expect(w.rev.units).toBeGreaterThan(rev);
    expect([w.army.hp(unit(w, id)), w.army.maxHp(unit(w, id)), w.army.speed(unit(w, id))]).toEqual([100, 200, 4]);
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(back.army.maxHp(back.units[0]!)).toBe(200);
    expect(back.army.hp(back.units[0]!)).toBe(100);
    const map = new World(JSON.parse(JSON.stringify(w.toMap('m', 'm', ''))), rules);
    expect(map.rules.units.swordsman!.ranks![0]!.hp).toBe(200);
    w.restore(mark);
    expect([w.army.hp(unit(w, id)), w.army.maxHp(unit(w, id))]).toEqual([32.5, 65]);
    expect(w.rules.units).toEqual(unitRules);
  });
  it('rychlost úrovně i útok proti typu se projeví na mapě', () => {
    const w = flat();
    const ids = [soldier(w, 'swordsman', 2, 4), soldier(w, 'swordsman', 2, 12, 0, 2)];
    w.apply({ type: 'unitRules', units: { swordsman: { ranks: [null, { speed: 4.2 }] } } });
    const from = ids.map((id) => unit(w, id).x);
    ids.forEach((id, i) => w.apply({ type: 'march', units: [id], node: w.tile(16, [4, 12][i]!) }));
    for (let i = 0; i < 90; i++) w.step();
    const way = ids.map((id, i) => unit(w, id).x - from[i]!);
    expect(way[1]! / way[0]!).toBeGreaterThan(1.7);

    const hurt = (k: number): number => {
      const v = flat();
      v.apply({ type: 'unitRules', units: { swordsman: { against: { kopinik: k } }, spearman: { ranks: [{ hp: 400 }] } } });
      const [a, b] = [soldier(v, 'swordsman', 8, 8), soldier(v, 'spearman', 9, 8, 1)];
      v.apply({ type: 'order', units: [a], order: { do: 'target', unit: b } });
      for (let i = 0; i < 240; i++) v.step();
      return 400 - v.army.hp(unit(v, b));
    };
    expect(hurt(3) / hurt(1)).toBeCloseTo(3, 0);
  });
  it('odhad síly zná zbroj, průraznost i typ soupeře', () => {
    const { archer, crossbow, swordsman, spearman } = unitRules;
    const at = (u: typeof archer, i = 0): NonNullable<NonNullable<typeof archer>['ranks']>[number] => u!.ranks![i]!;
    expect(power(rules.combat, archer!, at(archer), spearman!, at(spearman))).toBeGreaterThan(power(rules.combat, archer!, at(archer), swordsman!, at(swordsman)));
    expect(power(rules.combat, archer!, at(archer, 4))).toBeGreaterThan(power(rules.combat, archer!, at(archer)));
    const lost = (u: typeof archer): number => power(rules.combat, u!, at(u), swordsman!, at(swordsman, 4)) / power(rules.combat, u!, at(u));
    expect(lost(crossbow)).toBeGreaterThan(lost(archer));
  });
});
