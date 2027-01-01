import { describe, expect, it } from 'vitest';
import { piecesOf } from '../src/render/clutterView';
import { MeshBuilder } from '../src/render/meshBuilder';
import { houseModel } from '../src/render/houseModel';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { isGone, unitTiles, vinesAt } from '../src/sim/houses';
import type { Season } from '../src/sim/rules';
import { type Command, type MapFile, type SaveFile, validateMap, World } from '../src/sim/world';
import { PREDVOLBY, vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { Osada, prazdna, zapis } from '../src/sit/osada';
import { popinavka, zasej } from '../src/sit/pokladani';
import { custom, rules } from './helpers';

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const KINDS = Object.entries(rules.clutter.items).filter(([, r]) => r.place !== 'edge').map(([id]) => id);
const CROPS = Object.keys(rules.clutter.crops);
const VINE_KINDS = ['brectan', 'ruze', 'vistarie'] as const;

/** Svah nahoře, rovina dole: každá plodina na obojím, dům se schodištěm na střeše, popínavky na všem, kde být smějí, a loubí. */
function garden(): World {
  const w = custom(48, (_x, y) => Math.max(3, 9 - Math.floor(y / 2)));
  const go = (c: unknown): void => { w.events.length = 0; w.apply(c as Command); expect(w.events.map((e) => e.text), JSON.stringify(c)).toEqual([]); };
  CROPS.forEach((crop, i) => { for (const y of [4, 20]) go({ type: 'field', tiles: [0, 1, 2, 3, 4, 5].map((k) => w.tile(1 + i * 3 + (k % 2), y + (k >> 1))), crop, dress: true }); });
  const house = (x: number, n: number): void => { for (let k = 0; k < n; k++) go({ type: 'build', structure: 'house', tiles: [w.tile(x, 30)], free: true, spec: { style: 'poustni_hrad', material: 'kamen', join: true } }); };
  house(5, 2); house(6, 3);
  w.structureAt(6, 30)!.house!.unit = w.structureAt(5, 30)!.house!.unit;
  go({ type: 'clutter', tile: w.tile(5, 30), slot: 0, kind: 'schody_strecha_kamen' });
  for (const [i, kind] of VINE_KINDS.entries()) go({ type: 'vine', tile: w.tile(5, 30), side: i + 1, kind });
  go({ type: 'trim', tile: w.tile(5, 30), side: 1, what: 'doplnek' });
  for (const [x, structure, spec] of [[12, 'wall', { thick: 1, high: 1 }], [16, 'tower', { size: 1 }], [20, 'gate', { size: 0 }]] as const) {
    go({ type: 'build', structure, tiles: [w.tile(x, 30)], free: true, spec: { kind: 'kamen', ...spec } });
    const side = [1, 0, 2, 3].find((d) => { w.events.length = 0; w.apply({ type: 'vine', tile: w.tile(x, 30), side: d, kind: 'vistarie' }); return w.events.length === 0; });
    expect(side, structure).toBeDefined();
  }
  ['prouti', ...VINE_KINDS].forEach((v, i) => go({ type: 'clutter', tile: w.tile(24 + i, 31), slot: CENTER, kind: `loubi_${v}` }));
  return w;
}
const fields = (w: World): (string | null)[] => [...w.fields].map((k) => (k ? w.cropIds[k - 1]! : null));
const vines = (w: World): unknown[] => w.structures.flatMap((s, t) => (s ? [[t, vinesAt(w, t % w.w, Math.floor(t / w.w)), s.house?.gone ?? 0]] : []));
const things = (w: World): [number, string][] => [...w.clutter].sort((a, b) => a[0] - b[0]);
/** Nakreslená pole a věci: počet vrcholů a jejich součet. */
const drawn = (w: World): number[] => { const { solid, soft } = piecesOf(w, { items: things(w), fences: [], fields: [...w.fields].flatMap((k, t) => (k ? [t] : [])) }, new Map()); return [solid, soft].flatMap((m) => { const p = m.part().position; return [p.length, p.reduce((a, b) => a + b, 0)]; }); };

describe('ukládání nových věcí, klasická mapa', () => {
  it('uložená hra i mapa vrátí plodiny, věci v polích, popínavky, loubí i schodiště na střechách, v každém období', () => {
    const w = garden();
    for (const season of ['summer', 'winter'] as Season[]) {
      w.apply({ type: 'climate', change: { season } });
      const copies = [World.load(json(w.save()) as SaveFile, rules)];
      const map = json(w.toMap('x', 'x', '')) as MapFile;
      expect(validateMap(map)).toEqual([]);
      copies.push(new World(map, rules));
      for (const b of copies) {
        expect(fields(b)).toEqual(fields(w));
        expect(things(b)).toEqual(things(w));
        expect(vines(b)).toEqual(vines(w));
        expect(b.climate.season).toBe(season);
        expect(drawn(b)).toEqual(drawn(w));
        const [h1, h2] = [w, b].map((o) => { const m = new MeshBuilder(); houseModel(m, o, unitTiles(o, 5, 30)); return [...m.part().position]; });
        expect(h2).toEqual(h1);
        expect(isGone(b.structureAt(5, 30)!.house, 'doplnek', 1)).toBe(true);
      }
    }
    expect(new Set(fields(w).filter(Boolean)).size).toBe(CROPS.length);
  });
  it('každý druh vybavení se uloží pod svým jménem', () => {
    const w = custom(32, () => 3);
    // Co potřebuje hradbu, střechu nebo hranu nábřeží, mapa bez opory právem vynechá; schodiště na střeše hlídá test výš.
    KINDS.filter((k) => { const r = rules.clutter.items[k]!; return !r.rampart && !r.cut; }).forEach((kind, i) => w.clutter.set(w.tile(2 + (i % 14) * 2, 2 + Math.floor(i / 14) * 2) * SLOTS + (rules.clutter.items[kind]!.place === 'center' ? CENTER + (i % 4) : i % 4), kind));
    expect(things(World.load(json(w.save()) as SaveFile, rules))).toEqual(things(w));
    expect(things(new World(json(w.toMap('x', 'x', '')) as MapFile, rules))).toEqual(things(w));
  });
});

describe('ukládání nových věcí, křivá síť', () => {
  it('zápis obce vrátí plodiny, věci, popínavky na domech i hradbách a uklizené drobnosti', () => {
    const os = new Osada(vytvor({ ...PREDVOLBY['Trochu křivá']!, velikost: 8 }), rules);
    const o = prazdna();
    const n = os.g.quads.length;
    const inner = [...Array(n).keys()].filter((b) => os.g.sousedi[b]!.every((j) => j >= 0));
    // Stavby dál od sebe, aby zbyly volné zdi.
    const spots: number[] = [];
    for (const b of inner) if (spots.length < 5 && spots.every((c) => c !== b && !os.g.sousedi[c]!.includes(b) && !os.g.sousedi[c]!.some((d) => os.g.sousedi[d]!.includes(b)))) spots.push(b);
    expect(spots).toHaveLength(5);
    const [dum, hradba, vez, brana, druhy] = spots as [number, number, number, number, number];
    for (const b of [dum, druhy]) o.domy.set(b, { style: 'mestska', floors: ['kamen', 'kamen'], unit: b + 1 });
    for (const [b, t] of [[hradba, 'wall'], [vez, 'tower'], [brana, 'gate']] as const) expect(postavHradbu(os, o, b, t, { size: 0 })).toBeNull();
    for (const [i, b] of [dum, hradba, vez, brana].entries()) {
      const e = [0, 1, 2, 3].find((d) => popinavka(os, o, { b, e: d, k: 0 }, VINE_KINDS[i % 3]!) === null);
      expect(e, `stavba ${i}`).toBeDefined();
    }
    o.domy.get(druhy)!.gone = 5;
    const volne = inner.filter((b) => !spots.includes(b) && !spots.some((c) => os.g.sousedi[c]!.includes(b)));
    CROPS.forEach((c, i) => { zasej(os, o, [volne[i]!], c, 'summer'); expect(o.pole.get(volne[i]!)).toBe(c); });
    o.veci.set(volne[20]! * SLOTS + CENTER, 'loubi_vistarie');
    o.veci.set(volne[21]! * SLOTS + CENTER + 1, 'strasak');
    const b = os.nacti(json(zapis(o)));
    expect([...b.pole].sort()).toEqual([...o.pole].sort());
    expect([...b.veci].sort()).toEqual([...o.veci].sort());
    expect([...b.hradby].sort((p, q) => p[0] - q[0]).map(([k, d]) => [k, d.vines])).toEqual([...o.hradby].sort((p, q) => p[0] - q[0]).map(([k, d]) => [k, d.vines]));
    expect(b.domy.get(dum)!.vines).toEqual(o.domy.get(dum)!.vines);
    expect(b.domy.get(dum)!.vines).toHaveLength(1);
    expect(b.domy.get(druhy)!.gone).toBe(5);
    expect(zapis(b)).toEqual(zapis(o));
  });
  it('každý druh vybavení přežije uložení', () => {
    const os = new Osada(vytvor({ ...PREDVOLBY['Trochu křivá']!, velikost: 8 }), rules);
    const o = prazdna();
    const n = os.g.quads.length;
    KINDS.forEach((kind, i) => o.veci.set((i % n) * SLOTS + (rules.clutter.items[kind]!.place === 'center' ? CENTER : 0) + Math.floor(i / n), kind));
    expect([...os.nacti(json(zapis(o))).veci].sort((a, b) => a[0] - b[0])).toEqual([...o.veci].sort((a, b) => a[0] - b[0]));
  });
});
