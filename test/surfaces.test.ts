import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { tint } from '../src/render/houseParts';
import { joinParts, MeshBuilder, paint, Surface, surfaceOf } from '../src/render/meshBuilder';
import { structuresGeometry } from '../src/render/structureModels';
import { drawSurface, SURFACES } from '../src/render/surfaces';
import { World } from '../src/sim/world';
import { custom } from './helpers';

const N = 256;
/** Kolik trojúhelníků má který povrch. */
const count = (w: World): number[] => {
  const g = structuresGeometry(w);
  const s = g.getAttribute('aSurface');
  expect(s.count).toBe(g.getAttribute('position').count);
  const all = Array(Surface.Patch + 1).fill(0) as number[];
  for (let i = 0; i < s.count; i += 3) all[s.getX(i)]!++;
  return all;
};

describe('kreslené povrchy', () => {
  it.each(SURFACES.map((s) => [s]))('vzor %i nemění světlost, navazuje a je pokaždé stejný', (kind) => {
    const d = drawSurface(kind, N);
    expect(d).toEqual(drawSurface(kind, N));
    // 127,5 znamená násobek barvy 1.
    expect(Math.abs(d.reduce((a, b) => a + b, 0) / d.length - 127.5)).toBeLessThan(1);
    expect(Math.max(...d) - Math.min(...d)).toBeGreaterThan(30);
    // Protější okraje na sebe navazují: buď skok není větší než skoky uvnitř, nebo okraj sedí líp než jakkoli posunutý.
    const at = (x: number, y: number, turned: boolean): number => (turned ? d[x * N + y]! : d[y * N + x]!);
    for (const turned of [false, true]) {
      const jump = (from: number, to: number, shift = 0): number => { let s = 0; for (let y = 0; y < N; y++) s += Math.abs(at(from, y, turned) - at(to, (y + shift) % N, turned)); return s; };
      const seam = jump(N - 1, 0);
      const usual = Math.max(...Array.from({ length: N - 1 }, (_, i) => jump(i, i + 1)));
      const shifted = Math.min(...Array.from({ length: N - 16 }, (_, i) => jump(N - 1, 0, i + 8)));
      expect(seam).toBeLessThanOrEqual(Math.max(usual, shifted));
    }
  });
  it('povrch jde s barvou: odstín ho zachová, kopie zahodí, sloučené díly si ho nechají', () => {
    const c = paint(new THREE.Color('#fff'), Surface.Roof);
    expect(surfaceOf(tint(c, 0.5))).toBe(Surface.Roof);
    expect(surfaceOf(c.clone())).toBe(Surface.Plain);
    const make = (color: THREE.Color): MeshBuilder => { const m = new MeshBuilder(); m.tri([0, 0, 0], [1, 0, 0], [0, 1, 0], color); return m; };
    const g = joinParts([make(c).part(), make(new THREE.Color('#fff')).part()]);
    expect([...g.getAttribute('aSurface').array]).toEqual([1, 1, 1, 0, 0, 0]);
  });
  it('kamenná hradba má kvádry, dřevěná ne', () => {
    const wall = (kind: string): number[] => {
      const w = custom(14, () => 2);
      w.apply({ type: 'build', structure: 'wall', tiles: [3, 4, 5, 6].map((x) => w.tile(x, 6)), free: true, spec: { kind } });
      return count(w);
    };
    expect(wall('kamen')[Surface.Blocks]).toBeGreaterThan(0);
    expect(wall('drevo')[Surface.Blocks]).toBe(0);
    expect(wall('drevo')[Surface.Wood]).toBeGreaterThan(0);
    expect(wall('cihla')[Surface.Brick]).toBeGreaterThan(0);
  });
  it.each(['vesnicka', 'mestska', 'hradni', 'poustni'])('%s: podezdívka je z kyklopského zdiva', (style) => {
    const w = custom(14, (x) => (x < 7 ? 2 : 3));
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(6, 6)], free: true, spec: { kind: 'kamen', style } });
    expect(w.structureAt(6, 6)?.house?.style).toBe(style);
    expect(count(w)[Surface.Cyclopean]).toBeGreaterThan(0);
  });
  it('léta běží podél trámu, ať leží, stojí nebo míří k severu', () => {
    const c = paint(new THREE.Color('#fff'), Surface.Wood);
    const longest = (x: number, z: number, h: number): number[] => { const m = new MeshBuilder(); m.box(0, 0, x, z, 0, h, c); const p = m.part(); return [0, 1, 2].map((axis) => { let s = 0; for (let i = 0; i < p.surface.length; i += 3) if (Math.abs(p.normal[i * 3 + axis]!) > 0.9) s |= p.surface[i] === Surface.WoodUp ? 2 : 1; return s; }); };
    // Pro stěny kolmé k x, vodorovné a kolmé k z: 1 podél, 2 svisle nebo k severu.
    expect(longest(1, 0.1, 0.05)).toEqual([1, 1, 1]);
    expect(longest(0.05, 0.1, 1)[0]).toBe(2);
    expect(longest(0.05, 0.1, 1)[2]).toBe(2);
    expect(longest(0.1, 1, 0.05)[1]).toBe(2);
  });
});
