import type * as THREE from 'three';
import type { CropRule, Season } from '../sim/rules';
import { c } from './clutterParts';
import { tint } from './houseParts';
import { hash, type MeshBuilder, type V3, wood } from './meshBuilder';

/**
 * Citrusová zahrada, jak se stavěla v Limone: stromky v řadě pod konstrukcí z kůlů a trámů. V zimě se konstrukce zakryje prkny
 * a mezi kůly se zasadí sklo, na jaře se zase odkryje.
 */
const POST = wood('#8a6a48');
const BEAM = wood('#75583a');
const BOARD = wood('#9a7a55');
const LEAF = c('#3f7a3a');
const BLOSSOM = c('#f6f2e6');
/** Výška konstrukce vpředu, kam svah padá, a vzadu. */
const [FRONT, BACK] = [0.66, 0.78];

export interface Bed {
  at: (u: number, v: number, y: number) => V3;
  quad: (a: V3, b: V3, d: V3, e: V3, k: THREE.Color) => void;
  soil: (u: number, v: number) => number;
  /** Rozsah záhonu podél řady a napříč. */
  u: [number, number];
  v: [number, number];
  /** Kde pokračuje stejná zahrada bez přerušení (u −, u +, v −, v +); tam se nezasklívá. */
  open: readonly [boolean, boolean, boolean, boolean];
}

function tree(m: MeshBuilder, crop: CropRule, season: Season, seed: number, [x, y, z]: V3): void {
  const { state, height, color, accent } = crop.seasons[season];
  const r = 0.135 + 0.03 * hash(seed, 1);
  const top = height * (0.94 + 0.12 * hash(seed, 2));
  const mid = top - r * 0.9;
  m.branch([x, y - 0.03, z], [x + 0.015, y + mid, z], 0.02, 0.014, c('#6b513a'), 5);
  m.blob(x, y + mid, z, r, r * 0.9, r, 0.16, seed, tint(c(color), 0.92 + 0.16 * hash(seed, 3)), 1);
  m.blob(x + r * 0.35, y + mid + r * 0.45, z - r * 0.25, r * 0.6, r * 0.55, r * 0.6, 0.2, seed + 1, tint(LEAF, 1.15), 0);
  const on = (i: number, k: number): V3 => { const [a, b] = [hash(seed, i, k) * Math.PI * 2, -0.55 + 1.3 * hash(seed, i, k + 1)]; const q = r * 1.02 * Math.cos(b); return [x + Math.cos(a) * q, y + mid + Math.sin(b) * r * 0.92, z + Math.sin(a) * q]; };
  if (state === 'ripe') for (let i = 0; i < 9; i++) { const p = on(i, 5); m.blob(...p, 0.023, crop.code === 'i' ? 0.029 : 0.024, 0.023, 0.05, i, tint(c(accent), 0.92 + 0.16 * hash(seed, i, 8)), 0); }
  if (season === 'spring') for (let i = 0; i < 8; i++) m.blob(...on(i, 11), 0.012, 0.012, 0.012, 0, i, BLOSSOM, -1);
}

export function orangery(m: MeshBuilder, crop: CropRule, season: Season, seed: number, o: Bed): void {
  const { at, soil } = o;
  const [u0, u1] = o.u;
  const [v0, v1] = o.v;
  const mid = (v0 + v1) / 2;
  const winter = season === 'winter';
  m.sheltered = winter;
  const n = u1 - u0 > 0.8 ? 2 : 1;
  for (let i = 0; i < n; i++) { const u = u0 + ((i + 0.5) * (u1 - u0)) / n; tree(m, crop, season, Math.floor(hash(seed, i, 21) * 1e6), at(u, mid, soil(u, mid))); }

  const [f, b] = [v1 - 0.05, v0 + 0.05];
  // Kůly vlastní čtverec na začátku řady; na konci jen tam, kde zahrada nepokračuje.
  const posts = [u0 + 0.025, (u0 + u1) / 2, ...(o.open[1] ? [] : [u1 - 0.025])];
  const head = (u: number, v: number): number => soil(u, mid) + FRONT + ((BACK - FRONT) * (f - v)) / (f - b);
  for (const u of posts) {
    for (const v of [f, b]) { m.branch(at(u, v, soil(u, v) - 0.06), at(u, v, head(u, v) + 0.015), 0.021, 0.018, tint(POST, 0.92 + 0.16 * hash(seed, Math.round(u * 40), v > 0 ? 1 : 0)), 4); }
    m.branch(at(u, f + 0.04, head(u, f + 0.04) + 0.02), at(u, b - 0.04, head(u, b - 0.04) + 0.02), 0.014, 0.014, BEAM, 4);
    // Šikmá vzpěra pod trámem.
    m.branch(at(u, f, head(u, f) - 0.14), at(u, f - 0.13, head(u, f - 0.13)), 0.009, 0.009, BEAM, 4);
  }
  const a = u0 - 0.002;
  for (const v of [f, mid, b]) m.branch(at(a, v, head(a, v)), at(u1, v, head(u1, v)), 0.015, 0.015, tint(BEAM, v === mid ? 1.12 : 1), 4);
  if (!winter) {
    // Přes léto zbudou jen latě, prkna leží srovnaná u kůlu.
    for (const k of [0.25, 0.75]) { const v = b + (f - b) * k; m.branch(at(a, v, head(a, v) + 0.03), at(u1, v, head(u1, v) + 0.03), 0.007, 0.007, BOARD, 3); }
    return;
  }
  // Sníh leží jen na prknech.
  m.sheltered = false;
  // Prkna od zadního trámu k přednímu, mezi nimi tenká spára.
  const boards = Math.round((u1 - u0) / 0.125);
  for (let i = 0; i < boards; i++) {
    const [p, q] = [u0 + ((u1 - u0) * i) / boards, u0 + ((u1 - u0) * (i + 0.94)) / boards];
    const lift = 0.036 + 0.008 * hash(seed, i, 31);
    const k = tint(BOARD, 0.84 + 0.3 * hash(seed, i, 32));
    const c0 = (u: number, v: number, h: number): V3 => at(u, v, head(u, v) + h);
    const [s, e] = [f + 0.06, b - 0.05];
    o.quad(c0(p, s, lift), c0(q, s, lift), c0(q, e, lift), c0(p, e, lift), k);
    o.quad(c0(p, e, lift - 0.014), c0(q, e, lift - 0.014), c0(q, s, lift - 0.014), c0(p, s, lift - 0.014), tint(k, 0.7));
    o.quad(c0(p, s, lift - 0.014), c0(q, s, lift - 0.014), c0(q, s, lift), c0(p, s, lift), tint(k, 0.85));
  }
  m.sheltered = true;
  /** Zasklené pole mezi dvěma kůly: dole prkno, nad ním tabulky v dřevěných příčlích. */
  const glaze = (x: (t: number) => [number, number]): void => {
    const p = (t: number, h: number): V3 => { const [u, v] = x(t); const y = soil(u, v); return at(u, v, y + (head(u, v) - y) * h); };
    const sill = 0.16;
    for (const t of [0, 1]) m.branch(p(t, 0), p(t, 1), 0.01, 0.01, BEAM, 4);
    for (const h of [0.02, sill, 0.58, 0.98]) m.branch(p(0, h), p(1, h), 0.009, 0.009, BEAM, 4);
    for (const t of [0.25, 0.5, 0.75]) m.branch(p(t, sill), p(t, 0.98), 0.006, 0.006, BEAM, 3);
    m.quad(p(0, 0), p(1, 0), p(1, sill), p(0, sill), tint(BOARD, 0.9));
    m.quad(p(0, sill), p(1, sill), p(1, 0), p(0, 0), tint(BOARD, 0.75));
    m.pane(p(0, sill), p(1, sill), p(1, 0.98), p(0, 0.98));
  };
  const half = (u0 + u1) / 2;
  const ends: [number, number][] = [[u0 + 0.025, half], [half, o.open[1] ? u1 : u1 - 0.025]];
  if (!o.open[3]) for (const [p, q] of ends) glaze((t) => [p + (q - p) * t, f]);
  if (!o.open[2]) for (const [p, q] of ends) glaze((t) => [p + (q - p) * t, b]);
  if (!o.open[0]) glaze((t) => [u0 + 0.02, b + (f - b) * t]);
  if (!o.open[1]) glaze((t) => [u1 - 0.02, b + (f - b) * t]);
  m.sheltered = false;
}
