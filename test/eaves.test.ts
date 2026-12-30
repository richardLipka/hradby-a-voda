import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { housePlan } from '../src/render/housePlan';
import { MeshBuilder } from '../src/render/meshBuilder';
import { type Eaves, unitTiles } from '../src/sim/houses';
import { type SaveFile, World } from '../src/sim/world';
import { custom, rules } from './helpers';

const row = (style: string, material: string, x0: number, floors: number, n = 2): World => {
  const w = custom(20, () => 3);
  for (let k = 0; k < floors; k++) for (let x = x0; x < x0 + n; x++) w.apply({ type: 'build', tiles: [w.tile(x, 6)], structure: 'house', spec: { style, material }, free: true });
  return w;
};
const wish = (w: World, x: number, eaves: Eaves | null): void => w.apply({ type: 'dress', tiles: [w.tile(x, 6)], eaves });
const plan = (w: World, x: number): ReturnType<typeof housePlan> => housePlan(w, unitTiles(w, x, 6));
const model = (w: World, x: number): MeshBuilder => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, 6)); return m; };

describe('převislé střechy', () => {
  it('třípodlažní zděné domy je mají často, nízké a dřevěné samy nikdy', () => {
    const kinds = Array.from({ length: 14 }, (_, i) => plan(row('mestska', 'kamen', i + 1, 3), i + 1).parts[0]!.eaves);
    expect(new Set(kinds)).toEqual(new Set(['krakorce', 'tramy', null]));
    for (let x = 1; x < 15; x++) {
      expect(plan(row('mestska', 'kamen', x, 2), x).parts[0]!.eaves).toBeNull();
      expect(plan(row('mestska', 'hrazdeni', x, 3), x).parts[0]!.eaves).toBeNull();
      expect(plan(row('mestska', 'cihla', x, 3), x).parts[0]!.eaves).not.toBe('krakorce');
    }
  });
  it('na přání jsou i na dvoupodlažním, střecha nepřesáhne čtverec a volba se uloží', () => {
    for (const style of ['mestska', 'hradni', 'poustni']) for (const x of [2, 5, 8, 11]) for (const eaves of ['krakorce', 'tramy'] as const) {
      const w = row(style, 'kamen', x, 2);
      wish(w, x, eaves);
      const p = plan(w, x).parts[0]!;
      const none = ['dome', 'cupolas'].includes(p.shape) || (style === 'hradni' && ['battlement', 'parapet'].includes(p.shape));
      expect(p.eaves).toBe(none ? null : eaves);
      const m = model(w, x);
      expect(m.marks.has('previs')).toBe(!none);
      expect(m.part().position.every(Number.isFinite)).toBe(true);
      expect(World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules).structureAt(x, 6)!.house!.eaves).toBe(eaves);
      wish(w, x, 'ne');
      expect(model(w, x).marks.has('previs')).toBe(false);
    }
  });
});
