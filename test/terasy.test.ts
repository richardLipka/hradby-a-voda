import { describe, expect, it } from 'vitest';
import { MeshBuilder, type V3 } from '../src/render/meshBuilder';
import { vineyardModel } from '../src/render/vineyard';
import { hash } from '../src/sim/hash';
import { Terraces } from '../src/sim/terraces';
import { type Mrizka, vytvor } from '../src/sit/generator';
import { Osada } from '../src/sit/osada';
import { rules } from './helpers';

type Height = (x: number, z: number) => number;
const HILLS: [string, Height][] = [
  ['hora', (x, z) => Math.max(0, Math.round(8 - Math.hypot(x, z) * 0.9))],
  ['šikmý svah', (x, z) => Math.round(6 + 0.5 * x + 0.35 * z)],
  ['hrboly', (x, z) => Math.round(4 + 2 * Math.sin(x * 0.9) * Math.cos(z * 0.8))],
  ['sedlo', (x, z) => Math.round(4 + (x * x - z * z) / 9)],
];
const NETS = { ctverce: (): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 7, uvolnit: 0 }), kriva: (): Mrizka => vytvor({ velikost: 7 }) };
function plant(g: Mrizka, f: Height, crop: string): { T: Terraces; where: (b: number, p: number, q: number) => [number, number] } {
  const os = new Osada(g, rules);
  const T = new Terraces({
    cells: g.quads.map((_, b) => b), crop: () => rules.clutter.crops[crop]!,
    corners: (b) => g.quads[b]!.map((u) => f(...g.P[u]!) * 0.5),
    next: (b, k) => { const n = os.prejdi({ b, r: 0 }, k); return n && { t: n.b, f: (k + 2 + n.r) % 4 }; },
  });
  const where = (b: number, p: number, q: number): [number, number] => { const k = [(1 - p) * (1 - q), p * (1 - q), p * q, (1 - p) * q]; return [0, 1].map((i) => g.quads[b]!.reduce((s, u, j) => s + g.P[u]![i]! * k[j]!, 0)) as [number, number]; };
  return { T, where };
}

describe('terasy na síti', () => {
  it('soused přes okraj je totéž místo, ať je síť jakkoli pootočená', () => {
    for (const make of Object.values(NETS)) for (const [, f] of HILLS) {
      const g = make();
      const { T, where } = plant(g, f, 'vinice');
      for (let b = 0; b < g.quads.length; b++) for (const d of ['u', 'v'] as const) for (const e of [-1, 1]) for (const w of [-0.4, 0.1]) {
        const o = T.beyond(b, d, e, w);
        if (!o) continue;
        const [u, v] = d === 'u' ? [e / 2, w] : [w, e / 2];
        const [p, q] = [where(b, ...T.point(b, u, v)), where(o.t, ...T.point(o.t, o.u, o.v))];
        expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1e-9);
        expect(T.ground(b, u, v)).toBeCloseTo(T.ground(o.t, o.u, o.v), 9);
      }
    }
  });
  it('terén z teras nevykukuje a schodiště v sousedních řádcích na sebe navazují', () => {
    for (const make of Object.values(NETS)) {
      const g = make();
      const { T } = plant(g, (_, z) => Math.round(8 - z), 'citrony');
      let [stairs, on] = [0, 0];
      for (let b = 0; b < g.quads.length; b++) {
        for (let u = -0.45; u < 0.5; u += 0.15) for (let v = -0.45; v < 0.5; v += 0.15) expect(T.top(b, u, v)).toBeGreaterThan(T.ground(b, u, v));
        const { path, slope } = T.plots.get(b)!;
        if (!slope || path === 0) continue;
        for (const e of [-1, 1]) { const n = T.beyond(b, 'v', e, path * 0.4); if (n) { stairs++; if (T.stairs(n.t, n.u)) on++; } }
      }
      expect(stairs).toBeGreaterThan(8);
      expect(on / stairs).toBeGreaterThan(make === NETS.ctverce ? 0.99 : 0.7);
    }
  });
  it('do teras není odnikud vidět dovnitř', () => {
    const report: string[] = [];
    for (const [net, make] of Object.entries(NETS)) for (const [hill, f] of HILLS) for (const crop of ['psenice', 'vinice', 'citrony']) {
      const g = make();
      const { T, where } = plant(g, f, crop);
      const m = new MeshBuilder();
      for (let b = 0; b < g.quads.length; b++) {
        const { axis, down } = T.plots.get(b)!;
        vineyardModel(m, rules.clutter.crops[crop]!, 'summer', b, { terraces: T, cell: b, flip: (axis === 0) !== (down > 0), at: (u, v, h): V3 => { const [x, z] = where(b, ...T.point(b, u, v)); return [x, h, z]; } });
      }
      const fields = m.part().position;
      // K tomu holý terén: kdyby prosvítal, je to také díra. Zespodu se na něj dívá jen paprsek, který minul kraj pole.
      const land: number[] = [];
      for (let b = 0; b < g.quads.length; b++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const at = (s: number, t: number): number[] => { const [x, z] = where(b, s / 4, t / 4); const [h0, h1, h2, h3] = T.net.corners(b) as [number, number, number, number]; return [x, (h0 * (4 - s) * (4 - t) + h1 * s * (4 - t) + h2 * s * t + h3 * (4 - s) * t) / 16, z]; };
        land.push(...at(i, j), ...at(i + 1, j + 1), ...at(i + 1, j), ...at(i, j), ...at(i, j + 1), ...at(i + 1, j + 1));
      }
      const p = [...fields, ...land];
      // Keře, kůly a trámky jsou drobné a na koncích otevřené, počítají se jen plochy půdy a zídek.
      const tri: number[] = [];
      for (let i = 0; i < p.length; i += 9) {
        const [a, b, c, d, e, h] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!, p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
        const area = Math.hypot(b * h - c * e, c * d - a * h, a * e - b * d);
        const long = Math.max(Math.hypot(a, b, c), Math.hypot(d, e, h));
        if (i >= fields.length || (area > 0.0035 && !(long > 0.3 && area / long < 0.03))) tri.push(i);
      }
      let [bad, all] = [0, 0];
      const where_: string[] = [];
      for (let n = 0; n < 160; n++) {
        const r = (k: number): number => hash(n, k, 5);
        // Míří se na půdu uprostřed pole, aby paprsek neprošel pod jeho krajem.
        const [x, z] = [(r(1) - 0.5) * 6, (r(2) - 0.5) * 6];
        const turn = r(3) * 6.283; const lean = 0.3 + 1.1 * r(4);
        const [dx, dy, dz] = [Math.cos(turn) * Math.cos(lean), -Math.sin(lean), Math.sin(turn) * Math.cos(lean)];
        const y = f(x, z) * 0.5 + 0.1;
        const [ox, oy, oz] = [x - dx * 12, y - dy * 12, z - dz * 12];
        let [near, back, bare, under] = [Infinity, false, false, Infinity];
        for (const i of tri) {
          const [ax, ay, az, bx, by, bz] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!, p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
          const [px, py, pz] = [dy * bz - dz * by, dz * bx - dx * bz, dx * by - dy * bx];
          const det = ax * px + ay * py + az * pz;
          if (Math.abs(det) < 1e-9) continue;
          const [tx, ty, tz] = [ox - p[i]!, oy - p[i + 1]!, oz - p[i + 2]!];
          const u = (tx * px + ty * py + tz * pz) / det;
          if (u < 0 || u > 1) continue;
          const [qx, qy, qz] = [ty * az - tz * ay, tz * ax - tx * az, tx * ay - ty * ax];
          const v = (dx * qx + dy * qy + dz * qz) / det;
          if (v < 0 || u + v > 1) continue;
          const t = (bx * qx + by * qy + bz * qz) / det;
          if (i >= fields.length && det < 0) { under = Math.min(under, t); continue; }
          // Dvě stěny zády k sobě leží ve stejném místě; vidět je z nich ta, která míří k oku.
          if (t > 0 && (t < near - 1e-5 || (t < near + 1e-5 && det > 0))) { near = t; back = det < 0; bare = i >= fields.length; }
        }
        if (near === Infinity || under < near + 0.15) continue;
        all++;
        if (back || bare) { bad++; where_.push(`${back ? 'rub' : 'terén'} ${[x, z, turn, lean].map((k) => k.toFixed(2)).join(' ')}`); }
      }
      expect(all, `${net} ${hill} ${crop}`).toBeGreaterThan(120);
      if (bad) report.push(`${net} ${hill} ${crop}: ${bad} ${where_.slice(0, 3).join(' | ')}`);
    }
    expect(report).toEqual([]);
  }, 120000);
});
