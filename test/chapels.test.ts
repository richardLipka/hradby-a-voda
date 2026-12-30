import { describe, expect, it } from 'vitest';
import { churchBody, isMasonry, unitTiles } from '../src/sim/houses';
import { housePlan } from '../src/sim/housePlan';
import { CHAPELS, chapelKind } from '../src/render/chapel';
import { SAHEL, sahelKind } from '../src/render/sahel';
import { houseModel } from '../src/render/houseModel';
import { MeshBuilder } from '../src/render/meshBuilder';
import { survey } from '../src/render/survey';
import type { World } from '../src/sim/world';
import { flat, materials, type S } from './houseHelpers';

const box = (x0: number, y0: number, x1: number, y1: number, style: string, floors: string[], unit = 9): S[] => {
  const out: S[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ type: 'house', x, y, house: { style, floors, unit } } as S);
  return out;
};
const marks = (w: World, x: number, y: number): Map<string, number> => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, y)); return m.marks; };
const unitOf = (of: (u: number) => number, kind: number): number => { let u = 1; while (of(u) !== kind) u++; return u; };
/** Prvky, které patří jen zděné gotice a obkládané mešitě. */
const GRAND = ['vysoka', 'okno:gothic', 'okno:paired', 'jehlan', 'mozaika', 'kupole', 'badgir'];
const HUMBLE = ['drevo', 'hrazdeni', 'hlina'];

describe('kaple', () => {
  it.each(HUMBLE)('%s: i jediný čtverec o jednom podlaží je kaple, zděný ne', (m) => {
    const w = flat([...box(3, 3, 3, 3, 'gotika', [m], 1), ...box(7, 7, 8, 7, 'gotika', ['kamen', 'cihla'], 2)]);
    expect(churchBody(w, unitTiles(w, 3, 3))).toMatchObject({ n: 1, aisles: 0, stuff: materials[m]!.style });
    expect(churchBody(w, unitTiles(w, 7, 7))).toBeNull();
  });
  it('rozhoduje materiál nejvyššího podlaží lodi', () => {
    const w = flat([...box(3, 3, 6, 4, 'gotika', ['kamen', 'drevo', 'drevo'], 1), ...box(3, 8, 6, 9, 'gotika', ['kamen', 'kamen', 'cihla'], 2)]);
    expect(churchBody(w, unitTiles(w, 3, 3))!.stuff).toBe('wood');
    expect(churchBody(w, unitTiles(w, 3, 8))!.stuff).toBe('stone');
  });
  for (const m of HUMBLE) for (const kind of [0, 1, 2]) it(`${m}, druh ${kind}: má zvon a kříže, ale žádnou gotiku, s věží, bočními loděmi i křídlem`, () => {
    const u = unitOf(chapelKind, kind);
    const w = flat([...box(3, 3, 7, 5, 'gotika', [m, m, m], u), ...box(2, 4, 2, 4, 'gotika', [m, m, m, m], u), ...box(5, 6, 5, 8, 'gotika', [m], u)]);
    const found = marks(w, 3, 3);
    for (const g of GRAND) expect(found.has(g), g).toBe(false);
    expect(found.has('zvonice')).toBe(true);
    expect(found.has('okno:kaple')).toBe(true);
    const info = survey(w, 3, 3)!;
    expect(info.title).toBe('Kaple');
    expect(info.features.join()).toContain('Trojlodní');
    expect(CHAPELS[churchBody(w, unitTiles(w, 3, 3))!.stuff as 'wood']).toHaveLength(3);
  });
  it('druhy se liší a kámen s cihlou si gotiku nechají', () => {
    for (const m of HUMBLE) {
      const sizes = [0, 1, 2].map((k) => { const w = flat(box(3, 3, 5, 3, 'gotika', [m, m], unitOf(chapelKind, k))); const b = new MeshBuilder(); houseModel(b, w, unitTiles(w, 3, 3)); return b.build().getAttribute('position').count; });
      expect(new Set(sizes).size).toBe(3);
    }
    for (const m of ['kamen', 'cihla']) expect(isMasonry(materials[m]!) && marks(flat(box(3, 3, 8, 5, 'gotika', [m, m, m, m])), 3, 3).has('vysoka')).toBe(true);
  });
});

describe('hliněná mešita', () => {
  it.each([0, 1, 2])('druh %i: trámy, kužely a věže místo kachlů a kupolí', (kind) => {
    const u = unitOf(sahelKind, kind);
    const w = flat([...box(3, 3, 8, 6, 'islam', ['hlina', 'hlina'], u), ...box(9, 4, 9, 4, 'islam', Array(4).fill('hlina'), u)]);
    const found = marks(w, 3, 3);
    for (const g of GRAND) expect(found.has(g), g).toBe(false);
    for (const g of ['toron', 'kuzel', 'hlinena_vez']) expect(found.has(g), g).toBe(true);
    expect(housePlan(w, unitTiles(w, 3, 3)).body).toMatchObject({ aisles: 0, stuff: 'mud' });
    const info = survey(w, 3, 3)!;
    expect(info.title).toBe('Hliněná mešita');
    expect(info.features.join()).toContain(SAHEL[kind]!);
  });
  it('cihlová a kamenná mešita má dál mozaiky a kupoli', () => {
    for (const m of ['kamen', 'cihla']) { const found = marks(flat(box(3, 3, 8, 5, 'islam', [m, m, m])), 3, 3); expect(found.has('mozaika') && found.has('kupole') && !found.has('toron')).toBe(true); }
  });
  it('hliněné domy v poušti mají na nárožích kužely', () => {
    for (const style of ['poustni_vesnice', 'poustni', 'poustni_hrad']) expect(marks(flat(box(3, 3, 4, 4, style, ['hlina', 'hlina'])), 3, 3).get('kuzel')).toBe(4);
  });
});
