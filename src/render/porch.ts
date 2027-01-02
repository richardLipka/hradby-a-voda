import * as THREE from 'three';
import { PORCH_DEEP } from '../sim/housePlan';
import { housesMeet, SIDES } from '../sim/houses';
import type { Porch } from '../sim/roads';
import type { World } from '../sim/world';
import { archPlate, block, type Seg, segOf, spot, STONE, TIMBER, tint } from './houseParts';
import type { MeshBuilder } from './meshBuilder';

/** Podloubí: zeď přízemí ustoupí, patra zůstanou stát na pilířích s oblouky a pod nimi se dá projít. */

/** Hloubka průchodu a tloušťka pilířů. */
export { PORCH_DEEP };
const THICK = 0.1;

/** Posune zeď přízemí za podloubí; inset je původní vzdálenost líce od kraje čtverce. */
export function recessed(w: World, segs: Seg[], porch: Porch, inset: number): Seg[] {
  const [dx, dy] = SIDES[porch.d]!;
  const sign = dx + dy;
  const inside = (x: number, y: number): boolean => porch.tiles.has(w.tile(x, y));
  const front = (x: number, y: number): number => (dx !== 0 ? x : y) + (sign > 0 ? 1 - inset : inset);
  const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
  const out = segs.map((s) => {
    if (!inside(s.x, s.y) || s.d % 2 === porch.d % 2) {
      if (s.d !== porch.d || !inside(s.x, s.y)) return s;
      const p = spot(s, 0, 0, -PORCH_DEEP);
      return { ...s, a: [p[0], p[2]] as [number, number] };
    }
    const even = s.d % 2 === 0;
    const [line, start] = even ? s.a : [s.a[1], s.a[0]];
    let [lo, hi] = s.d === 0 || s.d === 3 ? [start - s.len, start] : [start, start + s.len];
    if (sign > 0 && same(hi, front(s.x, s.y))) hi -= PORCH_DEEP;
    if (sign < 0 && same(lo, front(s.x, s.y))) lo += PORCH_DEEP;
    return { ...segOf(s.x, s.y, s.d, line, lo, hi), party: s.party, ends: s.ends, ...(s.seed ? { seed: s.seed } : {}) };
  });
  // Kde podloubí uvnitř domu končí, uzavře ho zeď vedlejšího čtverce.
  for (const t of porch.tiles) {
    const [x, y] = [t % w.w, Math.floor(t / w.w)];
    for (const [d, [ex, ey]] of SIDES.entries()) {
      if (d % 2 === porch.d % 2 || inside(x + ex, y + ey) || !housesMeet(w, x, y, ex, ey, 0)) continue;
      if (w.structureAt(x + ex, y + ey)!.house!.unit !== w.structureAt(x, y)!.house!.unit) continue;
      const f = front(x, y);
      const line = (d % 2 === 0 ? x : y) + (ex + ey > 0 ? 1 : 0);
      out.push({ ...segOf(x + ex, y + ey, (d + 2) % 4, line, Math.min(f, f - sign * PORCH_DEEP), Math.max(f, f - sign * PORCH_DEEP)), party: true });
    }
  }
  return out;
}

/** Kolik oblouků má podloubí na kusu zdi. */
export const bays = (len: number): number => Math.max(1, Math.round(len / 0.42));

/** Pilíře, oblouky, strop a podlaha jednoho čtverce; s je původní líc průčelí. */
export function porchModel(m: MeshBuilder, w: World, s: Seg, base: number, h: number, c: THREE.Color, pointed: boolean): void {
  const low = Math.min(...w.corners(s.x, s.y)) - 0.15;
  const floor = base + 0.014;
  const top = base + h - 0.05;
  const paving = tint(STONE, 0.88);
  block(m, s, 0, s.len, -PORCH_DEEP - 0.01, 0, low, floor, paving);
  const shape = pointed ? 'pointed' : 'round';
  const n = bays(s.len);
  const pillar = (i: number): [number, number] => {
    const u = (i * s.len) / n;
    if (i === 0) return [0, s.ends[0] ? THICK : THICK / 2];
    if (i === n) return [s.len - (s.ends[1] ? THICK : THICK / 2), s.len];
    return [u - THICK / 2, u + THICK / 2];
  };
  const spring = (wide: number): number => top - 0.035 - wide * (pointed ? 0.82 : 0.5);
  const lowest = Math.min(...Array.from({ length: n }, (_, i) => spring(pillar(i + 1)[0] - pillar(i)[1])));
  for (let i = 0; i <= n; i++) {
    const [a, b] = pillar(i);
    block(m, s, a, b, -THICK, 0, floor, top, c);
    block(m, s, a, b, -THICK, 0.012, low, base + 0.07, tint(c, 0.86));
    block(m, s, a, b, -THICK, 0.012, lowest - 0.03, lowest, tint(c, 1.14));
  }
  for (let i = 0; i < n; i++) archPlate(m, s, pillar(i)[1], pillar(i + 1)[0], lowest, top, -THICK, 0, shape, c);
  block(m, s, 0, s.len, -THICK, 0.012, top, base + h - 0.022, tint(c, 1.1));
  // Trámový strop.
  const y = base + h - 0.02;
  m.quad(spot(s, 0, y, -PORCH_DEEP), spot(s, s.len, y, -PORCH_DEEP), spot(s, s.len, y), spot(s, 0, y), tint(TIMBER, 0.95));
  const beams = Math.max(2, Math.round(s.len / 0.16));
  for (let i = 0; i < beams; i++) {
    const u = ((i + 0.5) * s.len) / beams;
    block(m, s, u - 0.014, u + 0.014, -PORCH_DEEP, -THICK, y - 0.035, y, TIMBER);
    m.quad(spot(s, u - 0.014, y - 0.035, -PORCH_DEEP), spot(s, u + 0.014, y - 0.035, -PORCH_DEEP), spot(s, u + 0.014, y - 0.035, -THICK), spot(s, u - 0.014, y - 0.035, -THICK), tint(TIMBER, 0.8));
  }
  // Na nároží se dá do podloubí vejít i z boku.
  const [nx, nz] = SIDES[s.d]!;
  for (const right of [false, true]) {
    if (!s.ends[right ? 1 : 0]) continue;
    const d = SIDES.findIndex(([x, z]) => x === (right ? nz : -nz) && z === (right ? -nx : nx));
    const [p, q] = [spot(s, right ? s.len : 0, 0), spot(s, right ? s.len : 0, 0, -PORCH_DEEP)];
    const [line, a, b] = d % 2 === 0 ? [p[0], p[2], q[2]] : [p[2], p[0], q[0]];
    const e = segOf(s.x, s.y, d, line, Math.min(a, b), Math.max(a, b));
    const start = spot(e, 0, 0);
    const near = Math.hypot(start[0] - p[0], start[2] - p[2]) < 1e-6;
    const [u0, u1] = near ? [THICK, e.len] : [0, e.len - THICK];
    archPlate(m, e, u0, u1, top - 0.035 - (u1 - u0) * (pointed ? 0.82 : 0.5), top, -THICK, 0, shape, c);
    block(m, e, 0, e.len, -THICK, 0.012, top, base + h - 0.022, tint(c, 1.1));
  }
}
