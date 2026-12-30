import * as THREE from 'three';
import { DIRS } from '../sim/constants';
import { type BridgeEnd, hingeAtA, spanOf } from '../sim/bridges';
import type { Structure, World } from '../sim/world';
import { ROAD_LIFT } from './roadModel';
import { hash, type MeshBuilder, paint, surfaceOf, type V3, wood } from './meshBuilder';

const PLANK = wood('#7d5a38');
const BEAM = wood('#5a3f2b');
const IRON = new THREE.Color('#3f4348');
const THICK = 0.06;
const tone = (c: THREE.Color, ...seed: number[]): THREE.Color => paint(c.clone().multiplyScalar(0.86 + 0.28 * hash(...seed)), surfaceOf(c));

/** Padací most: pevné nájezdy na březích, sklopná mostovka a řetězy. */
export function bridgeModel(m: MeshBuilder, w: World, x: number, y: number, s: Structure): void {
  const span = spanOf(w, x, y, s.size, s.dir);
  if (!span) return;
  const [ux, uz] = DIRS[s.dir * 2]!;
  const half = s.size === 1 ? 0.17 : 0.3;
  // t měří délku od západní (severní) hrany čtverce, o napříč.
  const at = (t: number, o: number, h: number): V3 => [x + 0.5 + ux * (t - 0.5) - uz * o, h, y + 0.5 + uz * (t - 0.5) + ux * o];
  const slab = (t0: number, t1: number, h0: number, h1: number, r: number, thick: number, c: THREE.Color): void => {
    m.quad(at(t0, -r, h0), at(t0, r, h0), at(t1, r, h1), at(t1, -r, h1), c);
    m.quad(at(t1, -r, h1 - thick), at(t1, r, h1 - thick), at(t0, r, h0 - thick), at(t0, -r, h0 - thick), c);
    m.quad(at(t0, -r, h0 - thick), at(t0, -r, h0), at(t1, -r, h1), at(t1, -r, h1 - thick), c);
    m.quad(at(t1, r, h1 - thick), at(t1, r, h1), at(t0, r, h0), at(t0, r, h0 - thick), c);
    m.quad(at(t1, r, h1 - thick), at(t1, -r, h1 - thick), at(t1, -r, h1), at(t1, r, h1), c);
    m.quad(at(t0, -r, h0 - thick), at(t0, r, h0 - thick), at(t0, r, h0), at(t0, -r, h0), c);
  };
  const angle = Math.atan2(uz, ux);
  const post = (t: number, o: number, y0: number, y1: number): void => { const [px, , pz] = at(t, o, 0); m.box(px, pz, 0.07, 0.07, y0, y1, BEAM, angle); };
  const planks = (t0: number, t1: number, h0: number, h1: number, seed: number): void => {
    const n = Math.max(1, Math.round((t1 - t0) / 0.12));
    for (let i = 0; i < n; i++) {
      const a = t0 + ((t1 - t0) * i) / n;
      const b = t0 + ((t1 - t0) * (i + 0.9)) / n;
      const h = (t: number): number => h0 + ((h1 - h0) * (t - t0)) / (t1 - t0);
      slab(a, b, h(a), h(b), half, THICK * 0.6, tone(PLANK, x, y, seed, i));
    }
    for (const o of [-half * 0.7, half * 0.7]) {
      const c = tone(BEAM, x, y, seed, o);
      const [p, q] = [at(t0, o, h0 - THICK), at(t1, o, h1 - THICK)];
      m.branch(p, q, 0.03, 0.03, c);
    }
  };
  // Pevný nájezd po svahu až na břeh.
  const ramp = (e: BridgeEnd, first: boolean): void => {
    if (e.solid || e.reach < 0.05) return;
    const [t0, t1] = first ? [-e.reach, 0] : [1, 1 + e.reach];
    planks(t0, t1, e.h + 0.01, e.h + 0.01, first ? 1 : 2);
    const edge = first ? 0.03 : 0.97;
    const [gx, , gz] = at(edge, 0, 0);
    for (const o of [-half, half]) post(edge, o, w.ground(gx, gz) - 0.1, e.h);
  };
  ramp(span.a, true);
  ramp(span.b, false);

  const t0 = span.a.solid ? -span.a.reach - 0.02 : 0;
  const t1 = 1 + (span.b.solid ? span.b.reach + 0.02 : 0);
  const onA = hingeAtA(span);
  const [hinge, far] = onA ? [span.a, span.b] : [span.b, span.a];
  const [th, tf] = onA ? [t0, t1] : [t1, t0];
  const dir = Math.sign(tf - th);
  const len = Math.abs(tf - th);
  // Těsně nad prahem, aby plochy neproblikávaly; most položený na cestu leží až na jejím povrchu.
  const lift = s.size === 0 && w.roads[w.tile(x, y)]! > 0 ? 2 * ROAD_LIFT : 0.014;
  const anchor = hinge.h + (s.size === 1 ? 0.5 : 0.85);
  // Věž nese řetězy sama, na hradbě a na břehu pro ně stojí rám.
  const framed = !hinge.solid || (s.size === 1 && hinge.solid.type !== 'tower' && hinge.solid.type !== 'house');
  if (framed) for (const o of [-half - 0.05, half + 0.05]) post(th + dir * 0.05, o, hinge.h - 0.15, anchor + 0.06);
  if (s.open) {
    const [h0, h1] = [span.a.h + lift, span.b.h + lift];
    planks(t0, t1, h0, h1, 3);
    for (const o of [-half - 0.02, half + 0.02]) m.branch(at(tf - dir * len * 0.2, o, far.h), !framed ? at(th - dir * 0.04, o * 0.5, anchor) : at(th + dir * 0.03, o, anchor), 0.012, 0.012, IRON);
    return;
  }
  // Zvednutá mostovka stojí u závěsu, prkna míří ven.
  const n = Math.round(len / 0.12);
  const [cx, , cz] = at(th + dir * 0.06, 0, 0);
  for (let i = 0; i < n; i++) m.box(cx, cz, THICK, half * 2, hinge.h + (len * i) / n, hinge.h + (len * (i + 0.92)) / n, tone(PLANK, x, y, 3, i), angle);
  for (const o of [-half * 0.7, half * 0.7]) { const [px, , pz] = at(th + dir * 0.11, o, 0); m.box(px, pz, 0.04, 0.05, hinge.h, hinge.h + len, BEAM, angle); }
}
