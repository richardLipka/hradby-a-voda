import { describe, expect, it } from 'vitest';
import type { Point } from '../src/sim/landscape';
import { type Massif, type MassifKind, massifLevels, massifOf, MASSIFS, massifSize, ROCK } from '../src/sim/massif';
import { massifShape } from '../src/sim/shaping';
import type { World } from '../src/sim/world';
import { PREDVOLBY, vytvor } from '../src/sit/generator';
import { NastrojeKrajiny, type Hostitel } from '../src/sit/nastrojeKrajiny';
import { rovina } from '../src/sit/krajina';
import { custom, rules, run } from './helpers';

const KINDS = Object.keys(MASSIFS) as MassifKind[];
const make = (w: World, m: Massif, a: Point, b: Point) => { const s = massifShape(w, m, a, b); if (typeof s === 'string') throw new Error(s); w.apply({ type: 'sculpt', verts: s.verts, levels: s.levels }); if (s.soil) w.apply({ type: 'soil', ...s.soil }); return s; };
const at = (w: World, x: number, y: number): number => w.levels[y * (w.w + 1) + x]!;
const of = (kind: MassifKind, more: Partial<Massif> = {}): Massif => ({ ...massifOf(kind), ...more });

describe('hory a údolí', () => {
  it('každý tvar změní terén, drží se v mezích a stejné nastavení dá totéž', () => {
    // Bez světa: počítají se jen úrovně, jinak by test trval zbytečně dlouho.
    const pts: Point[] = Array.from({ length: 49 * 49 }, (_, i) => [i % 49, Math.floor(i / 49)]);
    const flat = new Int8Array(pts.length).fill(4);
    for (const kind of KINDS) for (const noise of [0, 0.5, 1]) for (let seed = 1; seed < 5; seed++) {
      const [a, b]: [Point, Point] = [[14, 24], MASSIFS[kind].line ? [36, 26] : [14, 24]];
      const m = of(kind, { noise, seed });
      const r = massifLevels(m, pts, flat, a, b);
      if (typeof r === 'string') throw new Error(r);
      expect(massifLevels(m, pts, flat, a, b)).toEqual(r);
      const levels = [...r.levels.values()];
      const top = Math.max(...levels), low = Math.min(...levels);
      expect(levels.every((l) => Number.isInteger(l) && l >= -10 && l <= 15), kind).toBe(true);
      if (MASSIFS[kind].dig) { expect(top, kind).toBeLessThan(4); expect(low, kind).toBe(4 - m.height); } else { expect(low, kind).toBeGreaterThan(4); expect(Math.abs(top - Math.min(15, 4 + m.height)), `${kind} ${noise} ${seed}`).toBeLessThanOrEqual(kind === 'volcano' || kind === 'mesa' || kind === 'cliff' ? 1 : 0); }
    }
  });
  it('hora má vrchol ve středu, základnu na poloměru a tah od středu ji zvětší', () => {
    const w = custom(48, () => 2);
    make(w, of('mountain', { noise: 0, radius: 8, height: 9 }), [24, 24], [24, 24]);
    expect([at(w, 24, 24), at(w, 32, 24), at(w, 24, 15)]).toEqual([11, 2, 2]);
    expect(at(w, 28, 24)).toBeGreaterThan(3);
    expect(massifSize(of('mountain'), [10, 10], [10, 22]).radius).toBe(12);
    expect(massifSize(of('ridge'), [10, 10], [10, 22]).radius).toBe(MASSIFS.ridge.radius);
  });
  it('hora na kopci se pod strop mapy stlačí, neuřízne', () => {
    const w = custom(48, () => 8);
    const s = make(w, of('mountain', { radius: 10, height: 15, noise: 0.3 }), [24, 24], [24, 24]);
    expect(s.note).toMatch(/stlačil/);
    expect(s.levels.filter((l) => l === 15).length).toBeLessThan(12);
    expect(Math.min(...s.levels)).toBeGreaterThan(8);
  });
  it('sopka má kráter, který udrží vodu, a stolová hora rovný vršek', () => {
    const w = custom(48, () => 3);
    for (let seed = 1; seed < 6; seed++) {
      const v = custom(48, () => 3);
      make(v, of('volcano', { noise: 1, seed }), [24, 24], [24, 24]);
      // Cesta ven z kráteru vede přes okraj, který je všude výš než dno.
      const ring = Array.from({ length: 48 }, (_, i) => { const u = (i / 48) * 2 * Math.PI; return Math.max(...[2, 3, 4].map((r) => at(v, Math.round(24 + Math.cos(u) * r), Math.round(24 + Math.sin(u) * r)))); });
      expect(Math.min(...ring)).toBeGreaterThan(at(v, 24, 24) + 1);
    }
    make(w, of('mesa'), [24, 24], [24, 24]);
    for (let j = 22; j <= 26; j++) for (let i = 22; i <= 26; i++) expect(at(w, i, j)).toBe(9);
  });
  it('dno údolí i kaňonu klesá k nižšímu konci, ať se táhne kterýmkoli směrem, a voda jím odteče do moře', () => {
    for (const kind of ['valley', 'canyon'] as const) for (const [a, b] of [[[8, 24], [46, 24]], [[46, 24], [8, 24]]] as [Point, Point][]) {
      const w = custom(48, (x) => Math.max(0, Math.min(9, Math.round(9 - x / 5))));
      make(w, of(kind, { noise: 0.5 }), a, b);
      const bed = Array.from({ length: 34 }, (_, i) => Math.min(...Array.from({ length: 30 }, (_, j) => at(w, 10 + i, 9 + j))));
      for (let i = 1; i < bed.length; i++) expect(bed[i], `${kind} ${i}`).toBeLessThanOrEqual(bed[i - 1]!);
    }
    const w = custom(48, (x) => Math.max(0, Math.min(9, Math.round(9 - x / 5))));
    make(w, of('canyon'), [8, 24], [46, 24]);
    w.apply({ type: 'source', tile: w.tile(12, 24), rate: 2 });
    run(w, 60);
    expect(w.water.drained).toBeGreaterThan(5);
  });
  it('sráz zvedne jen levou stranu a podlouhlý tvar potřebuje tah', () => {
    const w = custom(48, () => 3);
    make(w, of('cliff', { noise: 0 }), [10, 24], [38, 24]);
    expect(at(w, 24, 23)).toBe(9); expect(at(w, 24, 25)).toBe(3); expect(at(w, 24, 12)).toBeLessThan(5);
    expect(massifShape(w, of('ridge'), [10, 10], [10, 10])).toMatch(/Táhni/);
  });
  it('na srázech zůstane skála, jen když si ji hráč přeje', () => {
    const [w, v] = [custom(48, () => 2), custom(48, () => 2)];
    expect(make(w, of('alps'), [12, 24], [36, 24]).soil?.soil).toBe(ROCK);
    expect(make(v, of('alps', { rock: false }), [12, 24], [36, 24]).soil).toBeUndefined();
  });
});

describe('hory a údolí na křivé síti', () => {
  it('nástroj postaví tvar až po puštění, jako jeden krok, a zrušený tah nic nezmění', () => {
    const g = vytvor({ ...PREDVOLBY['Trochu křivá']!, velikost: 14 });
    for (const kind of KINDS) {
      const teren = rovina(g);
      teren.urovne.fill(3);
      const log: string[] = [];
      let bod: Point = [-4, 0];
      const nic = (): void => {};
      const h = { g, teren, rules, krajina: { vyskaMista: () => 0 }, S: { zem: () => ({ bunka: 0, bod }), ukaz: nic, ukazKruh: nic, cary: nic }, pred: () => log.push('pred'), po: (_: string, hotovo: boolean) => log.push(`po ${hotovo}`), hlas: nic, panel: nic } as unknown as Hostitel;
      const n = new NastrojeKrajiny(h);
      n.hory = of(kind, { radius: 5 });
      const e = {} as PointerEvent;
      const tah = (): void => { bod = [-4, 0]; n.dolu('hory', e); if (MASSIFS[kind].line) { bod = [6, 1]; n.posun('hory', e); } };
      tah(); n.zrus(); n.nahoru();
      expect([log, teren.urovne.every((l) => l === 3)], kind).toEqual([[], true]);
      tah(); n.nahoru();
      expect(log, kind).toEqual(['pred', 'po true']);
      expect(teren.urovne.some((l) => l !== 3), kind).toBe(true);
      expect(n.hory.seed).toBe(2);
    }
  });
  it('na čtvercích i na síti vyjde z týchž bodů totéž', () => {
    const pts: Point[] = Array.from({ length: 900 }, (_, i) => [i % 30, Math.floor(i / 30)]);
    const r = massifLevels(of('mountain'), pts, new Int8Array(900).fill(3), [15, 15], [15, 15]);
    const back = massifLevels(of('mountain'), [...pts].reverse(), new Int8Array(900).fill(3), [15, 15], [15, 15]);
    if (typeof r === 'string' || typeof back === 'string') throw new Error('nejde');
    expect(new Map([...back.levels].map(([i, l]) => [899 - i, l]).sort((a, b) => a[0]! - b[0]!) as [number, number][])).toEqual(new Map([...r.levels].sort((a, b) => a[0] - b[0])));
  });
});
