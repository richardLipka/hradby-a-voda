import { describe, expect, it } from 'vitest';
import { laundryAt } from '../src/render/laundry';
import { facadeOf, insetsOf } from '../src/render/houseModel';
import { LOOPS, segOf, VARIANTS, variantOf, windowAt, windowKind, WINDOWS } from '../src/render/houseParts';
import { housePlan, isFlat, roofShape } from '../src/render/housePlan';
import { MeshBuilder } from '../src/render/meshBuilder';
import { structuresGeometry } from '../src/render/structureModels';
import { spanOf } from '../src/sim/bridges';
import { courtyards, isHouseTower, isMasonry, leanOf, naveOf, unitBase, unitTiles, wallMeetsHouse } from '../src/sim/houses';
import type { World } from '../src/sim/world';
import { world } from './helpers';
import { at, flat, materials, type S, shaped, styles, tops } from './houseHelpers';

const wall = (x: number, y: number, o: Partial<S> = {}): S => ({ type: 'wall', x, y, kind: 'kamen', thick: 1, high: 1, ...o });
const line = (y: number, x0 = 2, x1 = 12): S[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => wall(x0 + i, y));
const ring = (x0: number, y0: number, x1: number, y1: number, style: string, f: string[], skip: [number, number][] = []): S[] => {
  const out: S[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x === x0 || x === x1 || y === y0 || y === y1) && !skip.some(([a, b]) => a === x && b === y)) out.push(at(x, y, style, f));
  return out;
};
const plan = (w: World, x: number, y: number): ReturnType<typeof housePlan> => housePlan(w, unitTiles(w, x, y));

describe('okna', () => {
  it('každý druh okna i střílny má tři různé podoby', () => {
    for (const kind of [...WINDOWS, ...LOOPS]) {
      const looks = Array.from({ length: VARIANTS }, (_, v) => { const m = new MeshBuilder(); windowAt(m, segOf(2, 2, 1, 3, 2, 3), kind, v, 0.5, 0.2, 0.29, null); return [...m.part().position].join(); });
      expect(new Set(looks).size, kind).toBe(3);
      expect(looks.every((l) => l.length > 0 && !l.includes('NaN'))).toBe(true);
    }
    expect(new Set(Array.from({ length: 40 }, (_, u) => variantOf(u, 1))).size).toBe(3);
  });

  it('přízemí patrových domů má jen malá okna, přízemní dům normální', () => {
    for (let u = 1; u < 60; u++) for (const s of Object.values(styles)) for (const m of Object.values(materials)) {
      if (s.rank === 'castle' || s.rank === 'church') continue;
      expect(['small', 'vent']).toContain(windowKind(s, m, 0, 2, u));
      expect(['small', 'vent']).not.toContain(windowKind(s, m, 0, 1, u));
      expect(['small', 'vent']).not.toContain(windowKind(s, m, 1, 2, u));
    }
  });

  it('lehká patra města vystupují nad ulici, zděná a hradní ne', () => {
    const of = (style: string, f: string[]): number[] => insetsOf(flat([at(5, 5, style, f)]), [[5, 5]], styles[style]!, f.length);
    const [a, b, c] = of('mestska', ['kamen', 'hrazdeni', 'drevo']);
    expect(a! > b! && b! > c! && c! >= 0.08).toBe(true);
    expect(new Set(of('mestska', ['kamen', 'cihla'])).size).toBe(1);
    expect(new Set(of('hradni', ['kamen', 'hrazdeni'])).size).toBe(1);
  });

  it('ve městě se vyskytují arkýře, rizality i balkony, na vesnici ne', () => {
    const of = (style: string): Set<unknown> => new Set(Array.from({ length: 60 }, (_, u) => facadeOf(styles[style]!, 3, 3, u)));
    expect(of('mestska')).toEqual(new Set(['risalit', 'oriel', 'balcony', null]));
    expect(of('vesnicka')).toEqual(new Set([null]));
  });
});

describe('věže, nádvoří, kostely a terasy', () => {
  it('věž je úzká, vysoká a volná ze všech stran', () => {
    const w = flat([at(3, 3, 'hradni', ['kamen', 'kamen', 'kamen']), at(6, 3, 'hradni', ['kamen', 'kamen']), at(9, 3, 'mestska', ['kamen', 'kamen', 'kamen']), at(10, 3, 'mestska', ['kamen', 'kamen', 'kamen'])]);
    expect([3, 6, 9].map((x) => isHouseTower(w, x, 3))).toEqual([true, false, false]);
  });

  it('nádvoří pozná jen uzavřené, s bránou ano, s dírou ne, a po zbourání zmizí', () => {
    const at2 = (w: World): number => courtyards(w)[w.tile(6, 6)]!;
    expect(at2(flat(ring(4, 4, 8, 8, 'mestska', ['kamen'])))).toBe(1);
    const gap = ring(4, 4, 8, 8, 'mestska', ['kamen'], [[6, 8]]);
    expect(at2(flat(gap))).toBe(0);
    const w = flat([...gap, { type: 'gate', x: 6, y: 8, kind: 'kamen', size: 1, dir: 0, open: true }]);
    expect(at2(w)).toBe(1);
    w.apply({ type: 'erase', tiles: [w.tile(4, 6)], whole: true });
    expect(at2(w)).toBe(0);
  });

  it('nad nádvořím mají patra arkády, venku ne', () => {
    for (const style of ['hradni', 'mestska', 'poustni']) {
      const f = ['kamen', 'kamen'];
      const closed = shaped(flat(ring(4, 4, 8, 8, style, f)), 'battlement');
      const open = shaped(flat(ring(4, 4, 8, 8, style, f, [[6, 8]])), 'battlement');
      // Podlaha arkády v prvním patře vyčnívá do dvora.
      const floor = 0.5 + styles[style]!.floorHeight;
      const has = (w: World): boolean => tops(w, 5 - styles[style]!.inset + 0.12, 6.37).some((y) => Math.abs(y - floor) < 0.01);
      expect([has(closed), has(open)], style).toEqual([true, false]);
    }
  });

  it('kostel je podlouhlá zděná loď s vyšší věží', () => {
    const nave = [4, 5, 6].map((x) => at(x, 5, 'hradni', ['cihla', 'cihla', 'cihla']));
    const tower = at(7, 5, 'hradni', ['kamen', 'kamen', 'kamen', 'kamen']);
    const of = (list: S[]): number | undefined => { const w = flat(list); return naveOf(w, unitTiles(w, 5, 5))?.length; };
    expect(of([...nave, tower])).toBe(3);
    expect(of(nave)).toBeUndefined();
    expect(of([...nave.slice(1), tower])).toBeUndefined();
    const w = flat([...nave, tower]);
    expect(plan(w, 5, 5).parts.map((p) => p.shape).sort()).toEqual(['gable', 'hip']);
  });

  it('nižší zděná část může mít rovnou terasu, dřevěná ne', () => {
    const of = (m: string): number => Array.from({ length: 60 }, (_, u) => roofShape(styles.mestska!, u, 1, isMasonry(materials[m]!), true)).filter(isFlat).length;
    expect(of('kamen')).toBeGreaterThan(10);
    expect(of('drevo')).toBe(0);
  });

  it('prádlo visí jen mezi stejně vysokými patrovými domy přes jeden dílek a jen někde', () => {
    const street = (a: string[], b: string[], gap = 2): number => {
      const w = flat(Array.from({ length: 12 }, (_, i) => [at(2 + i, 5, 'mestska', a), at(2 + i, 5 + gap, 'mestska', b)]).flat());
      return w.structures.filter((_, t) => laundryAt(w, t % 16, Math.floor(t / 16))).length;
    };
    const two = ['kamen', 'hrazdeni'];
    expect(street(two, two)).toBeGreaterThan(0);
    expect(street(two, two)).toBeLessThan(12);
    expect([street(two, ['kamen']), street(['kamen'], ['kamen']), street(two, two, 3)]).toEqual([0, 0, 0]);
  });
});

describe('domy a hradby', () => {
  it('městský dům se přilepí k rovné hradbě a střecha k ní stoupá, vesnický zůstane stranou', () => {
    for (const [style, sticks] of [['mestska', true], ['poustni', true], ['vesnicka', false]] as const) {
      const w = shaped(flat([...line(6), at(6, 7, style, ['kamen']), at(9, 5, style, ['kamen'])]), 'gable');
      expect(leanOf(w, [[6, 7]])?.d, style).toBe(sticks ? 3 : undefined);
      expect(leanOf(w, [[9, 5]])?.d, style).toBe(sticks ? 1 : undefined);
      if (!sticks) continue;
      const [near, mid, far] = [7 - 0.25, 7.2, 7.6].map((z) => tops(w, 6.2, z)[0]!);
      expect(near! > mid! && mid! > far!).toBe(true);
      // Mezi domem a hradbou neprojde voda.
      for (const z of [6.75, 6.95, 7.05]) expect(w.water.bed[w.cellAt(6.5, z)]!).toBeGreaterThan(1);
    }
  });

  it('střecha domu u hradby sahá k oběma sousedům, i když jsou jinak vysocí', () => {
    for (const y of [5, 7]) {
      const w = shaped(flat([...line(6), at(5, y, 'mestska', ['kamen']), at(6, y, 'mestska', ['kamen', 'kamen']), at(7, y, 'mestska', ['cihla'])]), 'gable');
      [5, 6, 7].forEach((x, i) => { w.structureAt(x, y)!.house!.unit = 900 + i; });
      const eaves = 0.5 + 2 * styles.mestska!.floorHeight;
      for (const x of [6.02, 6.98]) expect(tops(w, x, y + 0.45)[0]!).toBeGreaterThan(eaves);
    }
  });

  it('u hradby není mezi nižší a vyšší částí téhož domu spára', () => {
    for (const style of ['mestska', 'poustni']) for (const y of [5, 7]) {
      const w = shaped(flat([...line(6), at(5, y, style, ['kamen']), at(6, y, style, ['kamen', 'kamen'])]), style === 'poustni' ? 'terrace' : 'gable');
      for (const x of [5, 6]) w.structureAt(x, y)!.house!.unit = 900;
      expect(unitTiles(w, 5, y).length).toBe(2);
      const eaves = 0.5 + styles[style]!.floorHeight;
      for (const x of [5.97, 6.03, 6 + styles[style]!.inset - 0.02]) expect(tops(w, x, y + 0.45)[0]!, style).toBeGreaterThan(eaves - 0.01);
    }
  });

  it('bez hradby vzadu, u jejího konce a u nerovné řady se dům neopírá', () => {
    const w = flat([...line(6, 2, 7), at(7, 7, 'mestska', ['kamen']), at(10, 7, 'mestska', ['kamen'])]);
    expect([leanOf(w, [[7, 7]]), leanOf(w, [[10, 7]])]).toEqual([null, null]);
  });

  it('po zbourání hradby se dům i voda vrátí do původního stavu', () => {
    const [w, bare] = [flat([...line(6), at(6, 7, 'mestska', ['kamen'])]), flat([at(6, 7, 'mestska', ['kamen'])])];
    structuresGeometry(w);
    w.apply({ type: 'erase', tiles: Array.from({ length: 11 }, (_, i) => w.tile(2 + i, 6)) });
    expect([...w.water.bed]).toEqual([...bare.water.bed]);
    expect(leanOf(w, [[6, 7]])).toBeNull();
  });

  it('konec hradby dosáhne až ke zdi domu a voda mezi nimi neproteče', () => {
    for (const style of Object.keys(styles)) for (const thick of [0, 1, 2]) {
      const w = flat([...[3, 4, 5].map((x) => wall(x, 6, { thick })), at(6, 6, style, ['kamen', 'kamen'])]);
      expect(wallMeetsHouse(w, 5, 6, 0)).toBe(true);
      for (let x = 5.1; x < 7; x += 0.2) if (x < 6.8) expect(w.water.bed[w.cellAt(x, 6.5)]!, style).toBeGreaterThan(0.9);
      const face = 6 + styles[style]!.inset;
      expect(tops(w, face - 0.03, 6.49)[0]!).toBeGreaterThan(0.9);
    }
  });

  it('spodní i horní padací most smí končit u domu; bez něj spadne', () => {
    const f = ['kamen', 'kamen', 'kamen'];
    const w = flat([at(5, 5, 'hradni', f), at(5, 7, 'hradni', f), { type: 'tower', x: 7, y: 5, kind: 'kamen', size: 0 }]);
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(6, 5)], free: true, spec: { size: 1 } });
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(5, 6)], free: true, spec: { size: 0 } });
    expect(spanOf(w, 6, 5, 1, 0)!.a.h).toBeCloseTo(0.5 + styles.hradni!.floorHeight, 9);
    expect(spanOf(w, 5, 6, 0, w.structureAt(5, 6)!.dir)!.a.solid?.type).toBe('house');
    expect([w.structureAt(6, 5)?.type, w.structureAt(5, 6)?.type]).toEqual(['bridge', 'bridge']);
    expect(plan(w, 5, 5).bridge(5, 5, 0)).toBe(1);
    structuresGeometry(w);
    w.apply({ type: 'erase', tiles: [w.tile(5, 5)], whole: true });
    expect(w.structureAt(6, 5)).toBeNull();
  });
});

describe('pouštní zástavba', () => {
  it('má všechny materiály, ploché střechy i kupole a na věži minaret', () => {
    const w = world('nadvori');
    const shapes = new Set<string>();
    const mats = new Set<string>();
    w.structures.forEach((s, t) => {
      if (s?.house?.style !== 'poustni') return;
      s.house.floors.forEach((m) => mats.add(m));
      for (const p of plan(w, t % w.w, Math.floor(t / w.w)).parts) shapes.add(p.shape);
    });
    expect([...shapes].sort()).toEqual(['battlement', 'cupolas', 'dome', 'terrace']);
    expect([...mats].sort()).toEqual(Object.keys(materials).sort());
    expect(plan(w, 38, 6).sacred).toBe(true);
    expect(tops(w, 41.5, 6.5)[0]!).toBeGreaterThan(unitBase(w, 41, 6) + 5 * styles.poustni!.floorHeight + 0.7);
  });

  it('ukázka má nádvoří ve všech třech zástavbách, kostel, domy u hradby, prádlo a oba mosty', () => {
    const w = world('nadvori');
    const yards = courtyards(w);
    expect([[9, 9], [18, 26], [31, 7]].map(([x, y]) => yards[w.tile(x!, y!)])).toEqual([1, 1, 1]);
    expect(plan(w, 20, 7).sacred).toBe(true);
    expect([[6, 20], [9, 18], [31, 29]].map(([x, y]) => leanOf(w, unitTiles(w, x!, y!)) !== null)).toEqual([true, true, true]);
    expect([w.structureAt(9, 12)?.type, w.structureAt(13, 8)?.type]).toEqual(['bridge', 'bridge']);
    expect(w.structures.some((_, t) => laundryAt(w, t % w.w, Math.floor(t / w.w)))).toBe(true);
  });
});
