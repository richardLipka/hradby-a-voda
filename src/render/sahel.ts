import * as THREE from 'three';
import { block, DARK, panel, type Seg, spot, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder } from './meshBuilder';

/**
 * Hliněná architektura Sahelu: mešity podle Djenné, Timbuktu a Larabangy. Místo kachlů a kupolí ji zdobí
 * nárožní kužely, opěráky vytažené nad atiku a řady trčících trámů (toron), po kterých se omítka každý rok opravuje.
 */
export const SAHEL = ['mešita s věžemi v průčelí', 'bílená mešita s kužely', 'mešita s reliéfním průčelím'] as const;
export const sahelKind = (unit: number): 0 | 1 | 2 => Math.floor(hash(unit, 161) * 3) as 0 | 1 | 2;
const EGG = new THREE.Color('#f4eee0');
const LIME = new THREE.Color('#efe6d3');
const EARTH = new THREE.Color('#c98d57');
export const sahelColor = (unit: number, c: THREE.Color): THREE.Color => { const k = sahelKind(unit); const [r, t] = k === 1 ? [LIME, 0.75] as const : [EARTH, 0.4] as const; const out = tint(c, 1); out.lerp(r, t); return out; };

/** Pštrosí vejce na špičce chrání před deštěm a nese štěstí. */
export function egg(m: MeshBuilder, x: number, z: number, y: number, r = 0.028): void { m.blob(x, y + r * 0.9, z, r, r * 1.35, r, 0, 1, EGG, 0); }

/** Kužel nad opěrákem či nárožím. */
export function sahelCone(m: MeshBuilder, x: number, z: number, r: number, y: number, h: number, c: THREE.Color, tip = false): void {
  m.mark('kuzel');
  m.disc(x, z, 8, r, y, tint(c, 0.8));
  m.prism(x, z, 8, r, r * 0.86, y, y + h * 0.4, (i) => tint(c, i % 2 ? 1.05 : 0.98), 0, false);
  m.prism(x, z, 8, r * 0.86, r * 0.42, y + h * 0.4, y + h * 0.82, (i) => tint(c, i % 2 ? 1.05 : 0.98), 0, false);
  m.prism(x, z, 8, r * 0.42, 0, y + h * 0.82, y + h, () => tint(c, 1.05), 0, false);
  if (tip) egg(m, x, z, y + h - 0.01);
}
/** Oblý opěrák zužující se vzhůru, zakončený kuželem. */
export function sahelPillar(m: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, top: number, c: THREE.Color, tip = false): void {
  m.mark('opera_hlina');
  m.prism(x, z, 8, r * 1.35, r, y0, y1, (i) => tint(c, i % 2 ? 1.04 : 0.98), Math.PI / 8, false);
  sahelCone(m, x, z, r, y1, top, c, tip);
}
/** Řada trámů trčících ze zdi. */
export function toron(m: MeshBuilder, s: Seg, u0: number, u1: number, y: number, step = 0.17, out = 0.11): void {
  const n = Math.floor((u1 - u0) / step);
  if (n < 1) return;
  m.mark('toron');
  for (let i = 0; i < n; i++) { const u = (u0 + u1) / 2 + (i - (n - 1) / 2) * step; block(m, s, u - 0.013, u + 0.013, -0.02, out, y, y + 0.026, TIMBER); }
}
/** Malé hluboké okénko, někdy trojúhelné. */
export function sahelWindow(m: MeshBuilder, s: Seg, u: number, y: number, c: THREE.Color, three: boolean): void {
  m.mark('okno:sahel');
  if (three) { m.tri(spot(s, u - 0.075, y - 0.02, 0.006), spot(s, u + 0.075, y - 0.02, 0.006), spot(s, u, y + 0.17, 0.006), tint(c, 1.12)); m.tri(spot(s, u - 0.05, y, 0.01), spot(s, u + 0.05, y, 0.01), spot(s, u, y + 0.125, 0.01), DARK); return; }
  panel(m, s, u - 0.06, u + 0.06, y - 0.02, y + 0.2, 0.006, tint(c, 1.12));
  panel(m, s, u - 0.038, u + 0.038, y, y + 0.17, 0.01, DARK);
  panel(m, s, u - 0.038, u + 0.038, y + 0.08, y + 0.095, 0.014, tint(c, 0.95));
}

/** Hranolová věž průčelí či minaret: stupňovitě se zužuje, na každé straně řady trámů. */
export function sahelTower(m: MeshBuilder, x: number, z: number, half: number, y0: number, y1: number, c: THREE.Color, rows: number, from = y0, tip = true): void {
  const top = half * 0.62;
  m.mark('hlinena_vez');
  m.prism(x, z, 4, half * Math.SQRT2, top * Math.SQRT2, y0, y1, (i) => tint(c, i % 2 ? 1.03 : 0.97), Math.PI / 4);
  for (let k = 0; k < rows; k++) {
    const y = from + ((k + 0.55) * (y1 - from)) / rows;
    const r = half + (top - half) * ((y - y0) / (y1 - y0));
    m.mark('toron');
    for (const e of half > 0.16 ? [-0.5, 0, 0.5] : [-0.35, 0.35]) { m.box(x + e * r, z, 0.026, r * 2 + 0.18, y, y + 0.026, TIMBER); m.box(x, z + e * r, r * 2 + 0.18, 0.026, y + 0.03, y + 0.056, TIMBER); }
  }
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) sahelCone(m, x + a * top * 0.82, z + b * top * 0.82, top * 0.3, y1 - 0.02, top * 1.1, c);
  m.prism(x, z, 4, top * 0.95, top * 0.6, y1, y1 + top * 0.8, () => tint(c, 1.03), Math.PI / 4);
  sahelCone(m, x, z, top * 0.42, y1 + top * 0.8, top * 1.7, c, tip);
}

/** Hliněný dům v poušti: kužely na nárožích, u delší zdi opěrák uprostřed a řada trámů. */
export function sahelTrim(m: MeshBuilder, s: Seg, y0: number, y1: number, foot: number, left: boolean, right: boolean, c: THREE.Color): void {
  for (const [on, u] of [[left, 0.02], [right, s.len - 0.02]] as const) if (on) { const p = spot(s, u, 0, -0.03); sahelPillar(m, p[0], p[2], 0.05, foot, y1 + 0.08, 0.2, c); }
  if (y1 - y0 > 0.5) toron(m, s, 0.1, s.len - 0.1, y1 - 0.24, 0.18, 0.09);
}
