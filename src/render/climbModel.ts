import * as THREE from 'three';
import { type Climb, CLIMB_WIDE, LANDING } from '../sim/climbs';
import { hash, type MeshBuilder, paint, Surface, type V3, wood } from './meshBuilder';

/** Schodiště na hradbu: dřevěné na schodnicích a sloupcích, kamenné plné až k zemi. */

const TREAD = wood('#8a6643');
const BEAM = wood('#5a3f2b');
const BLOCKS = paint(new THREE.Color('#a39c90'), Surface.Blocks);
const STEP = new THREE.Color('#b9b2a5');
const END = 0.5;

/** Souřadnice: u podél zdi (kladné nahoru k podestě), o ven od osy zdi. */
export function climbModel(m: MeshBuilder, x: number, z: number, side: readonly [number, number], c: Climb, stone: boolean, seed: number): void {
  const at = (u: number, o: number, h: number): V3 => [x + side[0] * o + c.along[0] * c.up * u, h, z + side[1] * o + c.along[1] * c.up * u];
  const angle = Math.atan2(c.along[1], c.along[0]);
  const box = (u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, k: THREE.Color): void => { const p = at((u0 + u1) / 2, (o0 + o1) / 2, 0); m.box(p[0], p[2], u1 - u0, o1 - o0, y0, y1, k, angle); };
  const vary = (k: THREE.Color, i: number): THREE.Color => { const t = k.clone().multiplyScalar(0.9 + 0.2 * hash(seed, i)); return stone && k === STEP ? t : paint(t, stone ? Surface.Blocks : Surface.Wood); };
  const [o0, o1] = [c.face, c.face + CLIMB_WIDE];
  const rise = c.top - c.foot;
  // Schod je nejvýš tak vysoký, aby ho vyšel i hráč při procházce.
  const n = Math.max(2, Math.ceil(rise / 0.11));
  const run = LANDING + END;
  const u = (i: number): number => -END + (run * i) / (n - 1);
  const h = (i: number): number => c.foot + (rise * (i + 1)) / n;
  if (stone) {
    for (let i = 0; i < n - 1; i++) {
      box(u(i), u(i + 1), o0, o1, c.foot - 0.19, h(i) - 0.025, vary(BLOCKS, i));
      box(u(i) - 0.012, u(i + 1), o0, o1 + 0.012, h(i) - 0.025, h(i), vary(STEP, i + 40));
    }
    box(LANDING, END, o0, o1, c.foot - 0.19, c.top - 0.03, vary(BLOCKS, 90));
    box(LANDING - 0.012, END, o0, o1 + 0.012, c.top - 0.03, c.top, vary(STEP, 91));
    return;
  }
  for (let i = 0; i < n - 1; i++) box(u(i) - 0.015, u(i + 1) + 0.012, o0 + 0.004, o1, h(i) - 0.022, h(i), vary(TREAD, i));
  for (const o of [o0 + 0.03, o1 - 0.025]) m.branch(at(-END + 0.01, o, c.foot - 0.02), at(LANDING, o, c.top - 0.07), 0.024, 0.024, BEAM, 4);
  for (let i = 0; i < 3; i++) box(LANDING + (i * (END - LANDING)) / 3, LANDING + ((i + 0.94) * (END - LANDING)) / 3, o0, o1, c.top - 0.024, c.top, vary(TREAD, i + 50));
  for (const p of [LANDING + 0.03, END - 0.03]) {
    box(p - 0.02, p + 0.02, o0, o1, c.top - 0.065, c.top - 0.024, BEAM);
    box(p - 0.022, p + 0.022, o1 - 0.05, o1 - 0.006, c.foot - 0.19, c.top + 0.24, BEAM);
  }
  // Zábradlí jen na vnější straně; u zdi drží ona.
  const rail = o1 - 0.018;
  box(LANDING, END, rail - 0.013, rail + 0.013, c.top + 0.2, c.top + 0.23, BEAM);
  box(END - 0.035, END - 0.009, o0, o1, c.top + 0.2, c.top + 0.23, BEAM);
  box(-END + 0.02, -END + 0.055, rail - 0.018, rail + 0.018, c.foot - 0.1, c.foot + 0.3, BEAM);
  m.branch(at(-END + 0.03, rail, c.foot + 0.28), at(LANDING + 0.03, rail, c.top + 0.215), 0.015, 0.015, BEAM, 4);
}
