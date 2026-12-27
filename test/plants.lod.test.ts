import { describe, expect, it } from 'vitest';
import { LOD_PIXELS, lodFor } from '../src/render/forest';
import { type Lod, LODS } from '../src/render/plantParts';
import { treeGeometry } from '../src/render/treeModels';
import { hasForestShape, type Season, SEASONS, type TreeRule } from '../src/sim/rules';
import { rules } from './helpers';

const PLANTS = Object.entries(rules.trees);
const top = (p: Float32Array): number => { let m = -Infinity; for (let i = 1; i < p.length; i += 3) m = Math.max(m, p[i]!); return m; };

describe('úspornější podoby do dálky', () => {
  const shape = (r: TreeRule, size: number, v: number, season: Season, forest: boolean, lod: number, state: 'alive' | 'dead' | 'stump' = 'alive'): Float32Array => treeGeometry(r, size, v, state, season, forest, lod as Lod).getAttribute('position').array as Float32Array;
  const wide = (p: Float32Array): number => { let m = 0; for (let i = 0; i < p.length; i += 3) m = Math.max(m, Math.hypot(p[i]!, p[i + 2]!)); return m; };

  it.each(PLANTS)('%s: každá další má méně trojúhelníků a podobný obrys', (_id, r) => {
    for (const season of SEASONS) for (const forest of hasForestShape(r) ? [false, true] : [false]) for (let size = 0; size < 4; size++) {
      // Obrys se měří bez květů a plodů, ty se do dálky záměrně nekreslí.
      const { flower: _f, fruit: _p, ...plain } = r;
      const looks = Array.from({ length: LODS }, (_, lod) => shape(plain, size, 1, season, forest, lod));
      for (let lod = 1; lod < LODS; lod++) {
        const p = looks[lod]!;
        expect(p.every(Number.isFinite)).toBe(true);
        expect(p.length).toBeLessThan(looks[lod - 1]!.length);
        expect(Math.abs(top(p) / top(looks[0]!) - 1), `výška, ${season}, velikost ${size}, podoba ${lod}`).toBeLessThan(0.25);
        expect(wide(p) / wide(looks[0]!), `šířka, ${season}, velikost ${size}, podoba ${lod}`).toBeGreaterThan(0.55);
        expect(wide(p) / wide(looks[0]!)).toBeLessThan(1.35);
      }
      if (size === 3) expect(looks[3]!.length).toBeLessThan(looks[0]!.length * 0.3);
    }
    for (const state of ['dead', 'stump'] as const) for (let lod = 1; lod < LODS; lod++) expect(shape(r, 3, 0, 'summer', false, lod, state).length).toBeLessThanOrEqual(shape(r, 3, 0, 'summer', false, lod - 1, state).length);
  });

  it('kvetoucí a plodící koruna má ve všech podobách podobnou barvu', () => {
    for (const [id, r] of PLANTS.filter(([, p]) => p.crown.form === 'clumps')) for (const season of ['spring', 'summer'] as const) for (const size of [1, 3]) {
      // Průměrná barva plošek koruny vážená plochou, tedy to, co je vidět z dálky.
      const mean = (lod: number): number[] => {
        const g = treeGeometry(r, size, 0, 'alive', season, false, lod as Lod);
        const [p, c] = [g.getAttribute('position').array, g.getAttribute('color').array];
        const low = top(p as Float32Array) * 0.5;
        const sum = [0, 0, 0, 0];
        for (let i = 0; i < p.length; i += 9) {
          if ((p[i + 1]! + p[i + 4]! + p[i + 7]!) / 3 < low) continue;
          const [ax, ay, az, bx, by, bz] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!, p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
          const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
          sum[3]! += area;
          for (let k = 0; k < 3; k++) sum[k]! += area * c[i + k]!;
        }
        return sum.slice(0, 3).map((v) => v / sum[3]!);
      };
      const full = mean(0);
      for (let lod = 1; lod < LODS; lod++) mean(lod).forEach((v, k) => expect(Math.abs(v - full[k]!), `${id}, ${season}, velikost ${size}, podoba ${lod}, složka ${k}: ${v} místo ${full[k]}`).toBeLessThan(0.12));
    }
  });

  it('podoba se vybírá podle velikosti na obrazovce a na hranici nebliká', () => {
    expect([200, 60, 25, 5].map((px) => lodFor(px, 0))).toEqual([0, 1, 2, 3]);
    for (let px = 1; px < 200; px++) for (let was = 0; was < LODS; was++) {
      const now = lodFor(px, was);
      expect(lodFor(px, now)).toBe(now);
      expect(lodFor(px + 1, was)).toBeLessThanOrEqual(now);
    }
    for (const edge of LOD_PIXELS) for (const was of [lodFor(edge * 1.2, 0), lodFor(edge * 0.8, 3)]) for (const px of [edge * 0.97, edge * 1.03]) expect(lodFor(px, was)).toBe(was);
  });
});
