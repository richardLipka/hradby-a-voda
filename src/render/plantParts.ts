import * as THREE from 'three';
import type { DetailRule, TreeRule } from '../sim/rules';
import type { MeshBuilder, V3 } from './meshBuilder';

export const DRY = new THREE.Color('#8b8073');
export const GOLDEN = 2.39996;

/** Podoba podle vzdálenosti: 0 = plný model, 3 = jen obrys pro nejvzdálenější rostliny. */
export type Lod = 0 | 1 | 2 | 3;
export const LODS = 4;

export interface Plant {
  m: MeshBuilder;
  rule: TreeRule;
  size: number;
  h: number;
  seed: number;
  rnd: (k: number) => number;
  /** Lesní tvar. */
  tall: boolean;
  lod: Lod;
  bark: THREE.Color;
  /** Zuhelnatělá po požáru. */
  burnt: boolean;
  /** Barva listí, null = holá koruna. */
  leaf: ((k: number) => THREE.Color) | null;
  /** Květy na jaře, plody v létě. Zdálky vidět nejsou, tam se nekreslí. */
  detail: DetailRule | null;
}

/** Jeden květ nebo plod v daném místě. */
export function ornament({ m, lod }: Plant, d: DetailRule, [x, y, z]: V3, scale: number): void {
  if (lod > 1) return;
  const s = d.size * scale;
  const c = new THREE.Color(d.color);
  // Osmistěn; visící a stojící jsou protažené. V menší podobě stačí trojboký.
  const n = lod === 0 ? 4 : 3;
  const [up, down] = d.form === 'dot' ? [s, s] : d.form === 'hang' ? [s * 0.3, s * 3] : [s * 3.4, s * 0.3];
  const at = (i: number): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * s, y, z + Math.sin(a) * s]; };
  const dark = c.clone().multiplyScalar(0.78);
  for (let i = 0; i < n; i++) {
    const a = at(i);
    const b = at((i + 1) % n);
    m.tri(b, a, [x, y + up, z], c);
    m.tri(a, b, [x, y - down, z], dark);
  }
}

/**
 * Barva plošek koruny s květy nebo plody. Do dálky, kde se jednotlivé květy nekreslí, se jejich barva
 * rozpustí do listí v poměru cover; koruna tak zůstane zdálky stejně bílá jako zblízka.
 */
export function blossomed(d: DetailRule | null, c: THREE.Color, lod: Lod, cover: number, rnd: (k: number) => number): THREE.Color | ((k: number) => THREE.Color) {
  if (!d) return c;
  const bloom = new THREE.Color(d.color);
  if (lod > 1) return (k) => c.clone().lerp(bloom, Math.min(1, cover * (0.7 + 0.6 * rnd(k))));
  return d.share ? (k) => (rnd(k) < d.share! ? bloom : c) : c;
}

/** Malá rostlina má květů a plodů méně, ale o něco větších, aby byly vidět. */
export const detailCount = (d: DetailRule, size: number, lod: Lod): number => Math.round(d.count * [0.35, 0.5, 0.75, 1][size]! * (lod === 0 ? 1 : 0.5));
export const detailScale = (size: number, lod: Lod): number => [0.8, 0.9, 1.05, 1.2][size]! * (lod === 0 ? 1 : 1.25);
