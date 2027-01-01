import { describe, expect, it } from 'vitest';
import type { Order } from '../src/sim/army/army';
import { postavHradbu, prepni } from '../src/sit/hradby';
import { vytvor } from '../src/sit/generator';
import { rovina, stredBunky } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { type Clovek, Postavy } from '../src/sit/postavy';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { World } from '../src/sim/world';
import { custom, rules, run } from './helpers';

const squad = (w: World, x: number, y: number, side = 0, kind = 'archer', floor: 0 | 1 | 2 = 0): number[] => { const n = w.units.length; w.apply({ type: 'recruit', x, y, kind, side, squad: true, place: { floor } }); return w.units.slice(n).map((u) => u.id); };
const order = (w: World, units: number[], o: Order): void => w.apply({ type: 'order', units, order: o });
const wall = (w: World, y: number, xs: number[], thick = 1): void => w.apply({ type: 'build', structure: 'wall', tiles: xs.map((x) => w.tile(x, y)), free: true, spec: { kind: 'kamen', thick, high: 1 } } as never);
const walking = (w: World): boolean => w.units.some((u) => u.path.length > 0);
/** Nejmenší vzdálenost dvou lidí. */
const closest = (l: readonly { x: number; y: number }[]): number => Math.min(...l.flatMap((a, i) => l.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

describe('sestavení oddílu', () => {
  it('postaví devět naráz, nevezme dělníky, cizí stranu ani desátého', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 4, 4);
    expect(a).toHaveLength(9);
    expect(w.army.squadOf(a[0]!)!.members).toEqual(a);
    w.apply({ type: 'recruit', x: 8, y: 8, kind: 'worker', place: { floor: 0 } });
    w.apply({ type: 'recruit', x: 9, y: 8, kind: 'crossbow', side: 1, place: { floor: 0 } });
    w.apply({ type: 'recruit', x: 9, y: 9, kind: 'crossbow', place: { floor: 0 } });
    const [d, red, k] = w.units.slice(9).map((u) => u.id) as [number, number, number];
    expect(w.army.whyNot([a[0]!, d])).toMatch('Dělníci');
    expect(w.army.whyNot([a[0]!, red])).toMatch('stejné strany');
    expect(w.army.whyNot([...a, k])).toMatch('nejvýš 9');
    // Lučištník a kušičník smí být spolu; kdo přejde jinam, z dosavadního oddílu odejde.
    order(w, [a[8]!, k], { do: 'form' });
    expect(w.army.squadOf(k)!.members).toEqual([a[8], k]);
    expect(w.army.squadOf(a[0]!)!.members).toHaveLength(8);
    order(w, a.slice(0, 8), { do: 'split' });
    expect([w.army.squadOf(a[0]!)!.members.length, w.army.squadOf(a[7]!)!.members.length]).toEqual([4, 4]);
    order(w, a, { do: 'disband' });
    expect(w.army.squads.all.size).toBe(0);
  });
  it('změna strany a propuštění člověka z oddílu vyřadí', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 4, 4);
    w.apply({ type: 'side', units: [a[0]!], side: 1 });
    order(w, a, { do: 'fire', free: false });
    w.apply({ type: 'dismiss', units: [a[1]!] });
    run(w, 0.1);
    expect(w.army.squadOf(a[2]!)!.members).toEqual(a.slice(2));
    expect(w.army.squadOf(a[0]!)).toBeUndefined();
  });
});

describe('pochod', () => {
  it('na volném poli jde pohromadě, nepřekrývá se a postaví se čelem, kam má', () => {
    const w = custom(22, () => 2);
    const a = squad(w, 3, 3);
    w.apply({ type: 'march', units: a, node: w.tile(16, 14), facing: Math.PI / 2 });
    let [spread, close, looks] = [0, 0, 0];
    for (let i = 0; i < 80 && walking(w); i++) { run(w, 0.25); const x = w.units.map((u) => u.x + u.y); spread = Math.max(spread, Math.max(...x) - Math.min(...x)); looks++; if (closest(w.units) < 0.1) close++; }
    expect(walking(w)).toBe(false);
    expect(spread).toBeLessThan(3);
    // Míjejí se jen výjimečně, když se řadí na začátku a na konci.
    expect(close / looks).toBeLessThan(0.2);
    run(w, 2);
    expect(new Set(w.units.map((u) => w.nodeOf(u)))).toEqual(new Set([w.tile(16, 14)]));
    expect(closest(w.units)).toBeGreaterThan(0.25);
    for (const u of w.units) expect(u.heading[1]).toBeGreaterThan(0.99);
  });
  it('projde bránou, vyjde na hradbu a rozestaví se bez překrývání', () => {
    const w = custom(18, () => 2);
    wall(w, 8, [2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14]);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(9, 8)], free: true, spec: { kind: 'kamen', high: 1, size: 0, dir: 0 } } as never);
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(8, 8)], free: true, spec: { kind: 'kamen', thick: 1, high: 1 } } as never);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(5, 8)], free: true, spec: { kind: 'kamen', high: 1, size: 0, door: 3 } } as never);
    const gate = w.structures.findIndex((s) => s?.type === 'gate');
    expect(gate).toBeGreaterThan(0);
    w.apply({ type: 'gate', tile: gate, open: true });
    const a = squad(w, 9, 13);
    w.apply({ type: 'march', units: a, node: w.tile(9, 4) });
    run(w, 25);
    expect(w.units.every((u) => u.y < 6)).toBe(true);
    w.apply({ type: 'march', units: a, node: w.tile(11, 8) + w.w * w.h });
    expect(w.events).toEqual([]);
    run(w, 60);
    expect(w.units.every((u) => u.up && u.path.length === 0 && Math.abs(u.y - 8.5) < 0.5)).toBe(true);
    expect(closest(w.units)).toBeGreaterThan(0.15);
    // Devět lidí zabere tři čtverce ochozu.
    expect(new Set(w.units.map((u) => w.nodeOf(u))).size).toBe(3);
  });
  it('tvary se liší: řada stojí po třech vedle sebe, volně po dvou', () => {
    const w = custom(18, () => 2);
    const a = squad(w, 8, 8);
    w.apply({ type: 'march', units: a, node: w.tile(8, 9), facing: 0 });
    run(w, 4);
    const tiles = (): number => new Set(w.units.map((u) => w.nodeOf(u))).size;
    expect(tiles()).toBe(1);
    order(w, a, { do: 'shape', shape: 'rada' });
    run(w, 8);
    expect(tiles()).toBe(3);
    // Nikdo nestojí za druhým.
    expect(new Set(w.units.map((u) => u.x.toFixed(1))).size).toBe(1);
    order(w, a, { do: 'shape', shape: 'volne' });
    run(w, 8);
    expect(tiles()).toBe(5);
    expect(closest(w.units)).toBeGreaterThan(0.4);
  });
  it('dva oddíly na jedno místo se vedle sebe vejdou a zavřená brána ohlásí, že cesta nevede', () => {
    const w = custom(18, () => 2);
    const [a, b] = [squad(w, 3, 3), squad(w, 14, 3)];
    for (const units of [a, b]) w.apply({ type: 'march', units, node: w.tile(8, 10) });
    run(w, 14);
    expect(walking(w)).toBe(false);
    expect(closest(w.units)).toBeGreaterThan(0.2);
    wall(w, 14, Array.from({ length: 18 }, (_, x) => x));
    w.apply({ type: 'march', units: a, node: w.tile(8, 16) });
    expect(w.events.map((e) => e.text)).toContain('Tam se nedá dojít.');
  });
  it('při ústupu běží a po doběhnutí chvíli nestřílí', () => {
    const w = custom(20, () => 2);
    const time = (run_: boolean): number => { const v = custom(20, () => 2); const a = squad(v, 3, 3); v.apply({ type: 'march', units: a, node: v.tile(15, 3), run: run_ }); let t = 0; while (walking(v) && t < 40) { run(v, 0.1); t += 0.1; } return t; };
    expect(time(true)).toBeLessThan(time(false) * 0.9);
    expect(w.units).toHaveLength(0);
  });
});

describe('ukládání oddílů', () => {
  it('hra i mapa si pamatují oddíl, tvar, rozkazy a úroveň; krok zpět oddíl nerozpustí', () => {
    const w = custom(16, () => 2);
    const a = squad(w, 4, 4, 2, 'crossbow');
    order(w, a, { do: 'shape', shape: 'rada' });
    order(w, a, { do: 'stay', on: true });
    w.apply({ type: 'march', units: a, node: w.tile(9, 9), facing: 1 });
    run(w, 2);
    const twin = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(twin.army.save()).toEqual(w.army.save());
    expect(twin.army.squadOf(a[0]!)).toMatchObject({ members: a, shape: 'rada' });
    run(twin, 15);
    expect(walking(twin)).toBe(false);
    const map = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules);
    expect([...map.army.squads.all.values()].map((q) => [q.members.length, q.shape])).toEqual([[9, 'rada']]);
    const mark = w.mark();
    w.restore(mark);
    run(w, 0.1);
    expect(w.army.squadOf(a[0]!)!.members).toEqual(a);
  });
});

describe('na křivé síti', () => {
  it('oddíl dojde pohromadě, projde bránou, vyjde na hradbu a uloží se', () => {
    const g = vytvor({ velikost: 8 });
    const os = new Osada(g, rules);
    const t = rovina(g);
    t.urovne.fill(2);
    os.vysky = t.urovne;
    const o = prazdna();
    const hlasky: string[] = [];
    // Hradba napříč celou sítí: buňky, které protne osa z = 0, spojené přes hrany.
    const [od, kam] = [nejblizsiBunka(g, -9, 0), nejblizsiBunka(g, 9, 0)];
    const pred = new Map([[od, -1]]);
    for (const b of pred.keys()) for (const n of g.sousedi[b]!) if (n >= 0 && !pred.has(n) && Math.abs(stredBunky(g, n)[1]) < 1.3) pred.set(n, b);
    const rada: number[] = [];
    for (let b = kam; b >= 0; b = pred.get(b) ?? -1) rada.push(b);
    // Brána potřebuje hradbu po dvou protějších stranách.
    const rovne = rada.flatMap((b, i) => { const s = g.sousedi[b]!; return i > 5 && i < rada.length - 6 && Math.abs(s.indexOf(rada[i - 1]!) - s.indexOf(rada[i + 1]!)) === 2 ? [i] : []; });
    const [brana, vez] = [rada[rovne[0]!]!, rada[rovne[0]! + 3]!];
    for (const b of rada) if (b !== brana && b !== vez) expect(postavHradbu(os, o, b, 'wall', { kind: 'kamen', thick: 1, high: 1 } as never)).toBeNull();
    expect(postavHradbu(os, o, vez, 'tower', { kind: 'kamen', high: 1 } as never)).toBeNull();
    expect(postavHradbu(os, o, brana, 'gate', { kind: 'kamen', high: 1, size: 0 } as never)).toBeNull();
    if (!o.hradby.get(brana)!.s.open) prepni(o, brana);
    const p = new Postavy(os, () => o, (x) => hlasky.push(x));
    const q = p.postavOddil('archer', { b: nejblizsiBunka(g, 0, 5), patro: 0 }, 1, 2);
    expect(q).toHaveLength(9);
    const ids = q.map((u) => u.id);
    const stoji = (s: number): void => { for (let i = 0; i < s * 20; i++) p.krok(0.05); };
    const mista = (l: Clovek[]): { x: number; y: number }[] => l.map((u) => ({ x: u.misto[0], y: u.misto[2] }));
    const cil = nejblizsiBunka(g, 0, -4);
    const zbran = p.pochod(ids, { b: cil, patro: 0 }, 0);
    expect(zbran).toBe(true);
    stoji(40);
    expect(p.lide.every((u) => u.cesta.length === 0 && u.misto[2] < 0)).toBe(true);
    expect(closest(mista(p.lide))).toBeGreaterThan(0.15);
    for (const u of p.lide) if (!o.hradby.has(u.b)) expect(u.smer[0]).toBeGreaterThan(0.95);
    // Na ochoz se jde věží.
    const nahoru = p.pochod(ids, { b: rada[rovne[0]! + 4]!, patro: 1 });
    if (nahoru) { stoji(60); expect(p.lide.every((u) => u.up && u.cesta.length === 0)).toBe(true); expect(closest(mista(p.lide))).toBeGreaterThan(0.12); }
    expect(nahoru, hlasky.join()).toBe(true);
    const r = new Postavy(os, () => o);
    r.nacti(JSON.parse(JSON.stringify(p.zapis())));
    expect([...r.vojsko.squads.all.values()].map((s) => s.members.length)).toEqual([9]);
    expect(r.zapis()).toEqual(p.zapis());
  });
});
