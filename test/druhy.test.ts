import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { validateRules } from '../src/sim/rules';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { rovina } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { unitRules } from '../src/units';
import { modelOf } from '../src/units/models';
import { custom, rules, run } from './helpers';

const kinds = Object.keys(unitRules);
type Side = 0 | 1;
const squad = (w: World, x: number, y: number, side: Side, kind: string, rank = 1): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, squad: true, rank, place: { floor: 0 } }); return w.units.slice(n).map((u) => u.id); };
const order = (w: World, ids: number[], o: Order): void => w.apply({ type: 'order', units: ids, order: o });
const count = (w: World, side: number): number => w.units.filter((u) => w.army.side(u) === side).length;
const said = (w: World): string => w.events.map((e) => e.text).join();

describe('moduly druhů', () => {
  it('každá složka má vlastnosti, chování i vzhled a hra ji najde sama', () => {
    const folders = readdirSync(new URL('../src/units', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect([...kinds].sort()).toEqual(folders.sort());
    expect(kinds[0]).toBe('worker');
    for (const f of folders) expect(readdirSync(new URL(`../src/units/${f}`, import.meta.url)).sort()).toEqual(['model.ts', 'rules.json', 'unit.ts']);
    expect(validateRules(rules)).toEqual([]);
  });
  it('vojáci mají pět úrovní, čtyři popsané schopnosti a na každé úrovni jiný vzhled', () => {
    for (const k of kinds) {
      const { ranks, skills, mounted, charge } = unitRules[k]!;
      if (!ranks) continue;
      expect(ranks).toHaveLength(5);
      expect(ranks.flatMap((r) => r.skill ?? []).sort()).toEqual(Object.keys(skills!).sort());
      ranks.slice(1).forEach((r, i) => { const p = ranks[i]!; expect(r.hp).toBeGreaterThan(p.hp); expect(r.armor).toBeGreaterThanOrEqual(p.armor); expect(r.melee).toBeGreaterThanOrEqual(p.melee); if (charge) expect(r.charge).toBeGreaterThan(p.charge!); });
      const looks = ranks.map((_, i) => { const s = modelOf(k).shape('#3566a8', i + 1); expect(s.mount !== undefined).toBe(mounted === true); const at = [s.body, s.tool, s.mount].flatMap((g) => (g ? [...(g.getAttribute('position').array as Float32Array)] : [])); expect(at.every(Number.isFinite)).toBe(true); return at.length + at.reduce((n, v) => n + Math.abs(v), 0); });
      expect(new Set(looks).size).toBe(5);
    }
  });
});

/** Bitva dvou oddílů; kdo se bije zblízka, dostane rozkaz k útoku. Vrátí, kolikrát vyhrál první. */
function duel(a: string, b: string, games = 4, line = false, size = 20): number {
  let win = 0;
  for (let k = 0; k < games; k++) {
    const w = custom(size, () => 2);
    (w as unknown as { nextUnit: number }).nextUnit += k * 40;
    const [ya, yb] = k % 2 ? [13, 6] : [6, 13];
    const [p, q] = [squad(w, 10, ya, 0, a), squad(w, 10, yb, 1, b)];
    if (line) order(w, p, { do: 'line', on: true }); else if (!unitRules[a]!.shot) order(w, p, { do: 'target', unit: q[4]! });
    if (!unitRules[b]!.shot) order(w, q, { do: 'target', unit: p[4]! });
    for (let t = 0; t < 60 && count(w, 0) && count(w, 1); t++) run(w, 1);
    if (count(w, 0) > count(w, 1)) win++;
  }
  return win / games;
}
describe('základní rozdělení sil', () => {
  it('jízda porazí střelce a šermíře', () => { for (const a of ['lancer', 'hussar', 'horsearcher']) for (const b of ['archer', 'crossbow', 'swordsman']) expect(duel(a, b, 4, false, a === 'horsearcher' ? 26 : 20), `${a} ${b}`).toBeGreaterThan(0.7); }, 30000);
  it('šermíři porazí střelce', () => { for (const b of ['archer', 'crossbow']) expect(duel('swordsman', b), b).toBeGreaterThan(0.7); }, 30000);
  it('kopiníci porazí jízdu, v řadě i bez ní', () => { for (const b of ['lancer', 'hussar']) for (const l of [true, false]) expect(duel('spearman', b, 4, l), b).toBeGreaterThan(0.7); }, 30000);
  it('střelci porazí kopiníky', () => { for (const a of ['archer', 'crossbow']) expect(duel(a, 'spearman', 6), a).toBeGreaterThan(0.6); }, 30000);
});

describe('řada kopí', () => {
  /** Kopiníci hledí na jih; jízda přijede z daného směru. Vrátí, kolik životů kopiníci ztratili a kolik jezdci. */
  const attack = (dy: number): [number, number] => {
    const w = custom(24, () => 2);
    const p = squad(w, 12, 12, 0, 'spearman');
    w.apply({ type: 'march', units: p, node: w.tile(12, 12), facing: Math.PI / 2 });
    order(w, p, { do: 'line', on: true });
    run(w, 6);
    const q = squad(w, 12, 12 + dy, 1, 'lancer');
    run(w, 0.1);
    expect(p.every((id) => w.army.battle.inLine(w.units.find((u) => u.id === id)!))).toBe(true);
    order(w, q, { do: 'target', unit: p[4]! });
    run(w, 3.5);
    const lost = (ids: number[], hp: number): number => ids.reduce((n, id) => { const u = w.units.find((o) => o.id === id); return n + hp - (u ? w.army.hp(u) : 0); }, 0);
    return [lost(p, 58), lost(q, 85)];
  };
  it('zepředu nájezd rozbije, zezadu ne', () => {
    const [front, back] = [attack(8), attack(-8)];
    expect(front[1]).toBeGreaterThan(back[1] * 1.3);
    expect(front[0]).toBeLessThan(back[0]);
  });
  it('postaví se do řady vedle sebe, za pochodu se rozpadne a uložení si ji pamatuje', () => {
    const w = custom(20, () => 2);
    const p = squad(w, 10, 8, 0, 'spearman');
    order(w, p, { do: 'line', on: true });
    run(w, 6);
    expect(w.army.squadOf(p[0]!)!.shape).toBe('rada');
    expect(Math.max(...w.units.map((u) => u.y)) - Math.min(...w.units.map((u) => u.y))).toBeLessThan(0.7);
    const b = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    run(b, 2);
    expect(b.units.every((u) => b.army.battle.inLine(u))).toBe(false); // bez soupeře se neměří
    squad(b, 2, 2, 1, 'worker');
    run(b, 2);
    expect(b.units.filter((u) => u.kind === 'spearman').every((u) => b.army.battle.inLine(u))).toBe(true);
    b.apply({ type: 'march', units: p, node: b.tile(10, 15) });
    run(b, 1);
    expect(b.units.some((u) => u.kind === 'spearman' && b.army.battle.inLine(u))).toBe(false);
    const w2 = custom(12, () => 2);
    order(w2, squad(w2, 5, 5, 0, 'archer'), { do: 'line', on: true });
    expect(said(w2)).toMatch('jen kopiníci');
  });
});

describe('jízda', () => {
  it('první náraz s rozjezdem bolí, bez rozjezdu ne', () => {
    const hit = (from: number): number => {
      const w = custom(20, () => 2);
      const p = squad(w, 10, 5, 0, 'lancer').slice(0, 1);
      w.apply({ type: 'dismiss', units: w.units.slice(1).map((u) => u.id) });
      const foe = w.units.length;
      w.apply({ type: 'recruit', x: 10, y: 5 + from, kind: 'worker', side: 1, place: { floor: 0 } });
      order(w, p, { do: 'target', unit: w.units[foe]!.id });
      let crash = false;
      for (let i = 0; i < 300 && count(w, 1); i++) { w.step(); crash ||= w.army.battle.crashes.length > 0; }
      expect(count(w, 1)).toBe(0);
      return Number(crash);
    };
    expect([hit(7), hit(1)]).toEqual([1, 0]);
  });
  it('drží rozestup, nesmí na hradbu ani do domu a s pěšími do oddílu', () => {
    const w = custom(20, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: [4, 5, 6].map((x) => w.tile(x, 4)), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(12, 4)], free: true, spec: { style: 'mestska', material: 'kamen' } } as never);
    const p = squad(w, 9, 10, 0, 'hussar');
    expect(p).toHaveLength(9);
    run(w, 4);
    for (const a of w.units) for (const b of w.units) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.38);
    const no = (): void => { expect(said(w)).toMatch('Jezdci na hradbu'); w.events = []; };
    w.apply({ type: 'march', units: p, node: w.tile(5, 4) + w.w * w.h }); no();
    w.apply({ type: 'enter', unit: p[0]!, tile: w.tile(12, 4) }); no();
    w.apply({ type: 'recruit', x: 5, y: 4, kind: 'lancer', place: { floor: 1 } }); no();
    const q = squad(w, 14, 14, 0, 'archer');
    order(w, [p[0]!, q[0]!], { do: 'form' });
    expect(said(w)).toMatch('pěší do stejného oddílu');
    w.apply({ type: 'march', units: p, node: w.tile(9, 16), facing: 0 });
    run(w, 6);
    expect(w.units.filter((u) => p.includes(u.id)).every((u) => u.path.length === 0 && u.y > 13)).toBe(true);
  });
  it('jízdní lučištníci střílejí za jízdy a ujíždějí', () => {
    const w = custom(32, () => 2);
    const [p, q] = [squad(w, 16, 12, 0, 'horsearcher'), squad(w, 16, 17, 1, 'swordsman')];
    order(w, q, { do: 'target', unit: p[0]! });
    let riding = false;
    for (let i = 0; i < 600; i++) { w.step(); for (const s of w.army.battle.shots) if (s.age < 0.04 && (w.units.find((u) => u.id === s.by)?.path.length ?? 0) > 0) riding = true; }
    expect(riding).toBe(true);
    expect(count(w, 0)).toBeGreaterThan(5);
  });
});

describe('boj zblízka', () => {
  it('sám vyrazí jen na dohled, po boji se oddíl srovná a s rozkazem držet místo zůstane', () => {
    const go = (o: Order | null): number => {
      const w = custom(24, () => 2);
      const p = squad(w, 12, 6, 0, 'swordsman');
      if (o) order(w, p, o);
      w.apply({ type: 'recruit', x: 12, y: 11, kind: 'worker', side: 1, place: { floor: 0 } });
      run(w, 25);
      expect(w.units.filter((u) => u.kind === 'swordsman').every((u) => u.path.length === 0)).toBe(true);
      return count(w, 1);
    };
    expect([go(null), go({ do: 'stay', on: true }), go({ do: 'fire', free: false })]).toEqual([0, 1, 1]);
  });
  it('k nedosažitelnému soupeři na hradbě neběhá dokola a hra nezpomalí', () => {
    const w = custom(40, () => 2);
    w.apply({ type: 'build', structure: 'wall', tiles: [18, 19, 20, 21, 22].map((x) => w.tile(x, 20)), free: true, spec: { kind: 'kamen', thick: 1, high: 2 } } as never);
    for (let i = 0; i < 6; i++) w.apply({ type: 'recruit', x: 19 + (i % 3), y: 20, kind: 'worker', side: 1, place: { floor: 1 } });
    for (const x of [14, 18, 22, 26]) squad(w, x, 24, 0, 'swordsman');
    const t = performance.now();
    run(w, 10);
    expect(performance.now() - t).toBeLessThan(4000);
    expect(count(w, 1)).toBe(6);
  });
});

describe('na křivé síti', () => {
  it('platí totéž: nájezd, řada kopí i zákaz jízdy na hradby', () => {
    const g = vytvor({ velikost: 10 });
    const os = new Osada(g, rules);
    const t = rovina(g);
    t.urovne.fill(2);
    os.vysky = t.urovne;
    const o = prazdna();
    const vez = nejblizsiBunka(g, 6, 0);
    expect(postavHradbu(os, o, vez, 'tower', { kind: 'kamen', high: 1 } as never)).toBeNull();
    const rekl: string[] = [];
    const p = new Postavy(os, () => o, (s) => rekl.push(s));
    expect(p.postav('lancer', { b: vez, patro: 1 })).toBeNull();
    expect(rekl.join()).toMatch('Jezdci na hradbu');
    const jizda = p.postavOddil('hussar', { b: nejblizsiBunka(g, -3, -6), patro: 0 }, 0);
    const luk = p.postavOddil('archer', { b: nejblizsiBunka(g, -3, 1), patro: 0 }, 1);
    expect(jizda).toHaveLength(9);
    expect(p.pochod(jizda.map((u) => u.id), { b: vez, patro: 1 })).toBe(false);
    p.rozkaz(jizda.map((u) => u.id), { do: 'target', unit: luk[0]!.id });
    let naraz = 0;
    for (let i = 0; i < 500; i++) { p.krok(0.05); naraz = Math.max(naraz, p.vojsko.battle.crashes.length); }
    expect(naraz).toBeGreaterThan(0);
    const zive = (s: number): number => p.lide.filter((u) => p.vojsko.side(u) === s).length;
    expect([zive(0) > 4, zive(1)]).toEqual([true, 0]);
    const kopi = p.postavOddil('spearman', { b: nejblizsiBunka(g, 2, 6), patro: 0 }, 1);
    p.rozkaz(kopi.map((u) => u.id), { do: 'line', on: true });
    for (let i = 0; i < 120; i++) p.krok(0.05);
    p.rozkaz(p.lide.filter((u) => u.kind === 'hussar').map((u) => u.id), { do: 'target', unit: kopi[4]!.id });
    for (let i = 0; i < 600; i++) p.krok(0.05);
    expect(zive(1)).toBeGreaterThan(zive(0));
  }, 20000);
});
