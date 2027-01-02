import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { DRAWS } from '../src/render/details';
import { MeshBuilder } from '../src/render/meshBuilder';
import { survey } from '../src/render/survey';
import { cleanDetails, DETAIL, DETAILS, pickDetails } from '../src/sim/details';
import { houseTile, roofingOf, unitTiles } from '../src/sim/houses';
import { fuelOf } from '../src/sim/fuel';
import { ROOFINGS } from '../src/sim/rules';
import type { World } from '../src/sim/world';
import { custom, rules } from './helpers';

const MATERIAL = { wood: 'drevo', frame: 'hrazdeni', mud: 'hlina', brick: 'cihla', stone: 'kamen' } as const;
const at = (w: World, x: number, y: number) => w.structureAt(x, y)!.house!;
function build(w: World, x: number, y: number, wide: number, deep: number, style: string, material: string, floors: number, unit: number): void {
  const tiles: number[] = [];
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) tiles.push(w.tile(x + i, y + j));
  for (let k = 0; k < floors; k++) w.apply({ type: 'build', structure: 'house', tiles, ruined: false, free: true, spec: { style, material } });
  for (const t of tiles) if (w.structures[t]?.house) w.structures[t]!.house!.unit = unit;
}
const drawn = (w: World, x: number, y: number): { ids: string[]; m: MeshBuilder } => {
  const m = new MeshBuilder();
  houseModel(m, w, unitTiles(w, x, y));
  return { ids: [...m.marks.keys()].filter((k) => k.startsWith('prvek:')).map((k) => k.slice(6)), m };
};
const size = (style: string): [number, number, number] => { const { rank } = rules.houses.styles[style]!; return rank === 'church' ? [3, 2, 2] : rank === 'castle' ? [2, 2, 2] : rank === 'town' ? [2, 1, 2] : [2, 1, 1]; };

describe('vlastní prvky zástavby a materiálu', () => {
  it('každá kombinace má tři a žádný se neopakuje', () => {
    expect(Object.keys(DETAILS).sort()).toEqual(Object.keys(rules.houses.styles).sort());
    const count = Object.keys(rules.houses.styles).length * Object.keys(rules.houses.materials).length * 3;
    expect(DETAIL.size).toBe(count);
    expect(new Set([...DETAIL.values()].map((d) => d.name)).size).toBe(count);
    expect(Object.keys(DRAWS).sort()).toEqual([...DETAIL.keys()].sort());
  });
  it('dům si vybírá náhodně, vždycky aspoň jeden, a stejný dům pokaždé stejně', () => {
    for (const [style, all] of Object.entries(DETAILS)) for (const material of Object.keys(all)) {
      const seen = new Map<string, number>();
      for (let unit = 1; unit <= 200; unit++) {
        const ids = pickDetails({ style, unit }, material);
        expect(ids.length).toBeGreaterThan(0);
        expect(pickDetails({ style, unit }, material)).toEqual(ids);
        for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
      }
      expect(seen.size).toBe(3);
      for (const n of seen.values()) { expect(n).toBeGreaterThan(40); expect(n).toBeLessThan(170); }
    }
  });
  it.each(Object.keys(DETAILS))('%s: všechny tři jsou z každého materiálu vidět a cizí nikde', (style) => {
    const missing: string[] = [];
    for (const [stuff, list] of Object.entries(DETAILS[style]!)) {
      const [a, b, n] = size(style);
      const seen = new Set<string>();
      for (let unit = 1; unit <= 24 && seen.size < 3; unit++) {
        const w = custom(12, () => 2);
        build(w, 4, 4, a, b, style, MATERIAL[stuff as keyof typeof MATERIAL], n, unit * 37);
        w.apply({ type: 'dress', tiles: [w.tile(4, 4)], details: 'vsechny' });
        const { ids, m } = drawn(w, 4, 4);
        for (const id of ids) { expect(list.map(([k]) => k)).toContain(id); seen.add(id); }
        expect(m.points(0).every(Number.isFinite)).toBe(true);
      }
      missing.push(...list.map(([id]) => id).filter((id) => !seen.has(id)));
    }
    expect(missing).toEqual([]);
  });
  it('volba hráče: žádné, jen vybrané a zase podle domu; uloží se', () => {
    const w = custom(12, () => 2);
    build(w, 4, 4, 2, 1, 'vesnicka', 'drevo', 1, 77);
    const tiles = [w.tile(4, 4)];
    w.apply({ type: 'dress', tiles, details: 'zadne' });
    expect(drawn(w, 4, 4).ids).toEqual([]);
    w.apply({ type: 'dress', tiles, details: ['zhlavi', 'nesmysl', 'krajka'] });
    expect(at(w, 5, 4).details).toEqual(['krajka', 'zhlavi']);
    expect(drawn(w, 4, 4).ids).toEqual(['zhlavi']);
    expect(survey(w, 4, 4)!.features).toContain('Křížená zhlaví klád na nároží');
    expect(houseTile(JSON.parse(JSON.stringify(at(w, 4, 4))), rules)).toEqual(at(w, 4, 4));
    w.apply({ type: 'dress', tiles, details: null });
    expect(at(w, 4, 4).details).toBeUndefined();
    expect(cleanDetails('cokoli')).toBeUndefined();
  });
});

describe('krytina střechy', () => {
  const share = (style: string, material: string, kind: string): number => { let n = 0; for (let unit = 1; unit <= 400; unit++) if (roofingOf(rules, houseTile({ style, floors: [material], unit }, rules)) === kind) n++; return n / 400; };
  it('vesnice a chudé materiály mají šindel a došky, kamenné město tašky', () => {
    for (const m of ['drevo', 'hrazdeni', 'hlina']) expect(share('vesnicka', m, 'taska')).toBeLessThan(0.1);
    expect(share('vesnicka', 'hlina', 'doska')).toBeGreaterThan(0.7);
    expect(share('mestska', 'drevo', 'sindel')).toBeGreaterThan(0.7);
    expect(share('mestska', 'kamen', 'taska')).toBe(1);
    expect(share('hradni', 'kamen', 'taska')).toBe(1);
  });
  it('hráčova volba platí pro celý dům, převezme ji přístavba a jde zrušit', () => {
    const w = custom(12, () => 2);
    build(w, 4, 4, 2, 1, 'vesnicka', 'kamen', 1, 77);
    w.apply({ type: 'dress', tiles: [w.tile(4, 4)], roofing: 'doska' });
    expect(at(w, 5, 4).roofing).toBe('doska');
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(6, 4)], ruined: false, free: true, spec: { style: 'vesnicka', material: 'kamen' } });
    expect(at(w, 6, 4).roofing).toBe('doska');
    expect(survey(w, 4, 4)!.style).toContainEqual(['Krytina', 'došky']);
    expect(houseTile(JSON.parse(JSON.stringify(at(w, 4, 4))), rules).roofing).toBe('doska');
    expect(houseTile({ roofing: 'plech' as never }, rules).roofing).toBeUndefined();
    w.apply({ type: 'dress', tiles: [w.tile(4, 4)], roofing: null });
    expect(at(w, 6, 4).roofing).toBeUndefined();
  });
  it('došky hoří nejsnáz, pak šindel, nakonec tašky', () => {
    const of = (roofing: (typeof ROOFINGS)[number]) => rules.fire.roofs[rules.houses.roofings[roofing].fuel];
    for (const k of ['ignite', 'heat', 'embers'] as const) { expect(of('doska')[k]).toBeGreaterThan(of('sindel')[k]); expect(of('sindel')[k]).toBeGreaterThan(of('taska')[k]); }
    const w = custom(12, () => 2);
    build(w, 4, 4, 1, 1, 'mestska', 'kamen', 2, 77);
    const roof = (): number => fuelOf(rules, { structure: w.structureAt(4, 4), trees: [], items: [], fences: [] } as never, 'summer')[3]!.ignite;
    const tiles = [w.tile(4, 4)];
    const list = ROOFINGS.map((roofing) => { w.apply({ type: 'dress', tiles, roofing }); return roof(); });
    expect(list[0]).toBeLessThan(list[1]!);
    expect(list[1]).toBeLessThan(list[2]!);
  });
});
