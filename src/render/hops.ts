import type * as THREE from 'three';
import type { CropRule, Season } from '../sim/rules';
import { c, IRON } from './clutterParts';
import type { Bed } from './citrus';
import { tint } from './houseParts';
import { hash, type MeshBuilder, type V3, wood } from './meshBuilder';

/**
 * Chmelnice: dvě řady vysokých kůlů, nahoře spojené dráty a trámky. Chmel se na jaře vydá po šňůrách vzhůru, v létě dosáhne na drát,
 * na podzim visí plný šištic a v zimě zbudou jen holé kůly.
 */
const POLE = wood('#8b6a48');
const STRING = c('#b9a47c');
/** Výška drátů nad půdou. */
export const HOP_POLES = 1.5;

export function hopGarden(m: MeshBuilder, crop: CropRule, season: Season, seed: number, o: Omit<Bed, 'quad'>): void {
  const { at, soil } = o;
  const { state, height, color, accent } = crop.seasons[season];
  const [u0, u1] = o.u;
  const [v0, v1] = o.v;
  const rows = [0.24, 0.76].map((k) => v0 + (v1 - v0) * k);
  const width = u1 - u0;
  const top = (u: number): number => soil(u, (v0 + v1) / 2) + HOP_POLES;
  const posts = [u0 + 0.04, ...(o.open[1] ? [] : [u1 - 0.04])];
  for (const [r, v] of rows.entries()) {
    for (const u of posts) m.branch(at(u, v, soil(u, v) - 0.08), at(u, v, top(u) + 0.05), 0.022, 0.015, tint(POLE, 0.9 + 0.2 * hash(seed, r, Math.round(u * 9))), 5);
    // Krajní kůly drží šikmá kotva.
    for (const [open, u, out] of [[o.open[0], u0 + 0.04, 0.2], [o.open[1], u1 - 0.04, -0.2]] as const) if (!open) m.branch(at(u + out, v, soil(u + out, v)), at(u, v, top(u) - 0.25), 0.007, 0.007, POLE, 3);
    for (const k of [0, -0.45]) m.branch(at(u0, v, top(u0) + k), at(u1, v, top(u1) + k), 0.004, 0.004, IRON, 3);
    const hills = width > 0.8 ? 4 : 3;
    for (let i = 0; i < hills; i++) {
      const u = u0 + ((i + 0.5) * width) / hills;
      const id = seed * 7 + r * 31 + i;
      const y = soil(u, v);
      if (state === 'bare') { m.blob(...at(u, v, y + 0.01), 0.05, 0.025, 0.045, 0.2, id, tint(c(crop.soil), 1.12), -1); continue; }
      // Šňůra se nahoře rozchází do stran, aby měla každá rostlina světlo.
      const lean = (i % 2 ? 1 : -1) * 0.05;
      const on = (h: number): V3 => at(u, v + (lean * h) / HOP_POLES, y + h);
      m.branch(on(0), at(u, v + lean, top(u)), 0.003, 0.003, STRING, 3);
      const long = Math.min(HOP_POLES, height * (0.9 + 0.18 * hash(id, 1)));
      const clumps = Math.max(2, Math.round(long / 0.17));
      for (let k = 0; k < clumps; k++) {
        const h = ((k + 0.45) * long) / clumps;
        // U země je rostlina tenká, nahoře se rozkošatí.
        const wide = (0.042 + 0.045 * (h / HOP_POLES)) * (0.85 + 0.35 * hash(id, k, 2)) * (k === clumps - 1 ? 0.75 : 1);
        const [x, hh, z] = on(h);
        const turn = k * 2.1 + id;
        m.blob(x + Math.cos(turn) * 0.016, hh, z + Math.sin(turn) * 0.016, wide, long / clumps * 0.62, wide, 0.3, id + k * 3, tint(c(color), 0.84 + 0.32 * hash(id, k, 3)), 0);
        if (state === 'ripe' && h > 0.35) for (let q = 0; q < 3; q++) { const f = turn + q * 2.1; cone(m, x + Math.cos(f) * wide * 1.02, hh - 0.03 * hash(id, k, q), z + Math.sin(f) * wide * 1.02, c(accent)); }
      }
      if (long < HOP_POLES * 0.93) continue;
      // Kdo dorostl k drátu, pokračuje po něm a přepadá dolů.
      for (const s of [-1, 1]) m.blob(...at(u + s * 0.07, v + lean * 0.6, top(u) + 0.01), 0.08, 0.045, 0.06, 0.3, id + s, tint(c(color), 1.06), 0);
    }
  }
  // Příčné trámky drží řady od sebe.
  for (const u of posts) m.branch(at(u, v0 + 0.02, top(u) + 0.02), at(u, v1 - 0.02, top(u) + 0.02), 0.011, 0.011, POLE, 4);
}
/** Chmelová šištice. */
function cone(m: MeshBuilder, x: number, y: number, z: number, color: THREE.Color): void { m.prism(x, z, 5, 0.006, 0.019, y - 0.05, y - 0.016, () => color, x * 9); m.prism(x, z, 5, 0.019, 0.005, y - 0.016, y, () => tint(color, 1.12), x * 9); }
