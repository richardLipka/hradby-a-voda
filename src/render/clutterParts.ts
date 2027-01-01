import * as THREE from 'three';
import type { Season } from '../sim/rules';
import { CLOTH, FRAME, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, type V3, wood } from './meshBuilder';

/** Společné kousky modelů drobné zástavby: sudy, kola, květiny, nádrže. */
export interface Look { seed: number; /** Loubí bez sousedů: 0 = tunel vede podél osy z, 1 = podél x. */ axis?: number; /** Schodiště klesá na druhou stranu. */ flip?: boolean; season: Season; /** Pokračuje plot za koncem −x a +x? */ ends?: [boolean, boolean]; /** Nádrž, stan nebo molo spojené se sousedními čtverci. */ pool?: Pool; /** Věc na hraně nad vodou: o kolik níž končí schody, kolik místa má na délku a z čeho je kraj. */ foot?: number; room?: number; quay?: 'stone' | 'sand' | 'wood'; /** Oheň bez plamenů; ty se ve hře mihotají zvlášť. */ cold?: boolean }
/** joins = pokračuje na stranu (pořadí SIDES), corners = i na čtverec za rohem po této straně, center = kde stojí ozdoba a jak je velká. */
export interface Pool { joins: boolean[]; corners: boolean[]; center: { x: number; z: number; size: number } | null;
  /** Stan, který se prodlužuje jen jedním směrem: pokračuje ve směru své osy a proti ní? */
  run?: { ahead: boolean; behind: boolean };
  /** Devět stanů do čtverce: pavilon s otevřenými stěnami, celý ho kreslí prostřední čtverec. */
  pavilion?: boolean;
  /** Strana s vchodem do stanu, když je na tomhle čtverci. */
  door?: number;
  /** Číslo společné celé skupině, aby měla jednu barvu. */
  tone?: number;
  /** Skupina je přesně čtverec 2 × 2. */
  round?: boolean;
  /** Strana, na kterou z mola vede lávka na břeh. */
  bank?: number;
  /** Výška hladiny pod molem. */
  level?: number;
}
export type Draw = (m: MeshBuilder, o: Look) => void;

export const c = (hex: string): THREE.Color => new THREE.Color(hex);
export const WATER = c('#4f93b8');
export const WOOD = wood('#9a7347');
export const PALE = wood('#b99467');
export const IRON = c('#4b4a4c');
export const STRAW = c('#d9bb63');
export const CLAY = c('#b5764a');
export const MUD = c('#c9a06d');
export const WICKER = c('#a9824c');
export const LINEN = [FRAME, c('#f0ece0'), c('#9db4c4'), c('#e6d9bd'), ...CLOTH];
export const RUGS = ['#9c2f2f', '#2f5f7d', '#b5762c', '#5a2f54', '#2f6d57'].map(c);
export const LEAF: Record<Season, THREE.Color> = { spring: c('#7fae4c'), summer: c('#5f9440'), autumn: c('#a5813a'), winter: c('#7a6b50') };
export const EVER = c('#4f8042');
export const BLOOM = ['#d95f6a', '#f0c94e', '#e9e4f2', '#b277c4', '#ee8d4c'].map(c);
export const pick = <T>(list: T[], ...n: number[]): T => list[Math.floor(hash(...n) * list.length)]!;
export const alt = (col: THREE.Color, i: number, by = 0.08): THREE.Color => tint(col, i % 2 ? 1 + by : 1 - by);

export function disc(m: MeshBuilder, x: number, z: number, n: number, r: number, y: number, col: THREE.Color, turn = 0): void {
  for (let i = 0; i < n; i++) {
    const at = (k: number): V3 => { const f = turn + (k / n) * Math.PI * 2; return [x + Math.cos(f) * r, y, z + Math.sin(f) * r]; };
    m.tri([x, y, z], at(i + 1), at(i), col);
  }
}
/** Nádrž: obvodová zeď s n stranami a hladina. */
export function basin(m: MeshBuilder, n: number, r: number, h: number, col: THREE.Color, turn = 0, x = 0, z = 0, y = 0): void {
  m.prism(x, z, n, r, r, y - 0.12, y + h, (i) => alt(col, i, 0.05), turn, false);
  for (let i = 0; i < n; i++) {
    const at = (k: number, q: number, v: number): V3 => { const f = turn + (k / n) * Math.PI * 2; return [x + Math.cos(f) * q, v, z + Math.sin(f) * q]; };
    m.quad(at(i, r * 0.84, y + h), at(i + 1, r * 0.84, y + h), at(i + 1, r, y + h), at(i, r, y + h), tint(col, 1.15));
    m.quad(at(i, r * 0.84, y + h * 0.6), at(i + 1, r * 0.84, y + h * 0.6), at(i + 1, r * 0.84, y + h), at(i, r * 0.84, y + h), tint(col, 0.75));
  }
  disc(m, x, z, n, r * 0.84, y + h * 0.72, WATER, turn);
}
/** Pramínek vody obloukem z bodu a do bodu b. */
export function jet(m: MeshBuilder, a: V3, b: V3, up = 0.05): void {
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < 4; i++) m.branch(at(i / 4), at((i + 1) / 4), 0.01, 0.01, c('#a9d6ea'), 3);
  m.jets.push({ a, b, up });
}
/** Vodotrysk kolmo vzhůru; voda padá zpátky do téhož místa. */
export function spout(m: MeshBuilder, x: number, z: number, y: number, h: number, r: number): void {
  m.branch([x, y, z], [x, y + h, z], r, r * 0.55, c('#a9d6ea'), 4);
  m.jets.push({ a: [x, y + 0.02, z], b: [x + r * 2.5, y + 0.02, z], up: h });
  m.jets.push({ a: [x, y + 0.02, z], b: [x - r * 2.5, y + 0.02, z], up: h * 0.9 });
}
export function barrel(m: MeshBuilder, x: number, z: number, y: number, r: number, h: number, col = WOOD): void {
  m.prism(x, z, 8, r * 0.86, r, y, y + h / 2, (i) => alt(col, i), 0, false);
  m.prism(x, z, 8, r, r * 0.86, y + h / 2, y + h, (i) => alt(col, i), 0, false);
  disc(m, x, z, 8, r * 0.85, y + h - 0.012, tint(col, 0.8));
  for (const t of [0.2, 0.74]) m.prism(x, z, 8, r * 0.975, r * 0.975, y + h * t, y + h * t + 0.02, () => IRON, 0, false);
}
/** Ležící válec mezi dvěma body. */
export const log = (m: MeshBuilder, a: V3, b: V3, r: number, col: THREE.Color, n = 6): void => m.branch(a, b, r, r, col, n);
export function wheel(m: MeshBuilder, x: number, y: number, z: number, r: number): void {
  const n = 10;
  for (let i = 0; i < n; i++) {
    const at = (k: number): V3 => { const f = (k / n) * Math.PI * 2; return [x, y + Math.sin(f) * r, z + Math.cos(f) * r]; };
    m.branch(at(i), at(i + 1), 0.016, 0.016, tint(WOOD, 0.75), 4);
    if (i % 2 === 0) m.branch([x, y, z], at(i), 0.009, 0.009, WOOD, 3);
  }
}
/** Rostlina v truhlíku nebo na záhonu. */
export function flowers(m: MeshBuilder, x: number, z: number, y: number, r: number, o: Look, k: number, bloom = true): void {
  if (o.season === 'winter') { m.branch([x, y, z], [x + 0.01, y + r * 1.2, z], 0.005, 0.003, LEAF.winter, 3); return; }
  m.blob(x, y + r * 0.7, z, r, r * 0.85, r, 0.25, o.seed * 9 + k, tint(LEAF[o.season], 0.9 + 0.25 * hash(o.seed, k)), 0);
  if (!bloom || o.season === 'autumn') return;
  const col = pick(BLOOM, o.seed, k, 5);
  for (let i = 0; i < 4; i++) { const f = i * 1.6 + k; m.prism(x + Math.cos(f) * r * 0.55, z + Math.sin(f) * r * 0.55, 4, r * 0.3, 0, y + r * 1.15, y + r * 1.55, () => col, f); }
}
export function pot(m: MeshBuilder, x: number, z: number, r: number, h: number, col = CLAY): void {
  m.prism(x, z, 7, r * 0.7, r, 0, h, (i) => alt(col, i, 0.05), 0, false);
  disc(m, x, z, 7, r * 0.96, h - 0.012, c('#5b4630'));
}
/** Kus látky visící z tyče podél osy x. */
export function hang(m: MeshBuilder, x0: number, x1: number, y: number, drop: number, z: number, col: THREE.Color, sway = 0.02): void {
  const [a, b, d, e]: V3[] = [[x0, y - drop, z + sway], [x1, y - drop * 0.94, z - sway], [x1, y, z], [x0, y, z]];
  m.quad(a!, b!, d!, e!, col);
  m.quad(b!, a!, e!, d!, tint(col, 0.85));
}
export function sack(m: MeshBuilder, x: number, z: number, y: number, r: number, seed: number): void {
  m.blob(x, y + r * 0.9, z, r, r * 1.05, r * 0.85, 0.12, seed, c('#c4ad82'), 0);
  m.prism(x, z, 5, r * 0.3, r * 0.45, y + r * 1.75, y + r * 2.1, () => c('#b39a6e'));
}
export function crate(m: MeshBuilder, x: number, z: number, y: number, s: number, h: number, turn: number): void {
  m.box(x, z, s, s, y, y + h, PALE, turn);
  for (const t of [0.12, 0.8]) m.box(x, z, s + 0.012, s + 0.012, y + h * t, y + h * (t + 0.1), tint(WOOD, 0.8), turn);
}
export function cushion(m: MeshBuilder, x: number, z: number, y: number, w: number, d: number, col: THREE.Color, turn = 0): void {
  m.box(x, z, w, d, y, y + 0.045, col, turn);
  m.box(x, z, w * 0.7, d * 0.7, y + 0.045, y + 0.062, tint(col, 1.2), turn);
}
export function awning(m: MeshBuilder, w: number, d: number, y0: number, y1: number, col: THREE.Color): void {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const [a, b] = [-w / 2 + (w * i) / n, -w / 2 + (w * (i + 1)) / n];
    const k = i % 2 ? c('#efe8d8') : col;
    m.quad([a, y0, d / 2], [b, y0, d / 2], [b, y1, -d / 2], [a, y1, -d / 2], k);
    m.quad([b, y0 - 0.006, d / 2], [a, y0 - 0.006, d / 2], [a, y1 - 0.006, -d / 2], [b, y1 - 0.006, -d / 2], tint(k, 0.72));
    m.quad([a, y0 - 0.055, d / 2], [b, y0 - 0.055, d / 2], [b, y0, d / 2], [a, y0, d / 2], tint(k, 0.92));
    m.quad([b, y0 - 0.055, d / 2 - 0.004], [a, y0 - 0.055, d / 2 - 0.004], [a, y0, d / 2 - 0.004], [b, y0, d / 2 - 0.004], tint(k, 0.7));
  }
}
export function posts(m: MeshBuilder, w: number, d: number, front: number, back: number, col = TIMBER): void {
  for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) { m.box(x, d / 2 - 0.03, 0.03, 0.03, -0.1, front, col); m.box(x, -d / 2 + 0.03, 0.03, 0.03, -0.1, back, col); }
}
export function bench(m: MeshBuilder, col: THREE.Color, stone: boolean): void {
  if (stone) {
    for (const x of [-0.2, 0.2]) m.box(x, 0.1, 0.07, 0.13, -0.08, 0.11, tint(col, 0.9));
    m.box(0, 0.1, 0.56, 0.17, 0.11, 0.15, tint(col, 1.1));
    return;
  }
  for (const x of [-0.22, 0.22]) { m.box(x, 0.05, 0.03, 0.03, -0.08, 0.27, tint(col, 0.8)); m.box(x, 0.17, 0.03, 0.03, -0.08, 0.12, tint(col, 0.8)); }
  for (const z of [0.07, 0.12, 0.17]) m.box(0, z, 0.54, 0.042, 0.12, 0.137, col);
  for (const y of [0.18, 0.235]) m.box(0, 0.045, 0.54, 0.014, y, y + 0.04, tint(col, 1.08));
}
/** Sloupky na koncích a tělo plotu; kde plot pokračuje, stačí jeden sloupek. */
export function ends(o: Look, f: (x: number) => void): void { f(-0.5); if (!o.ends?.[1]) f(0.5); }
export function wicket(m: MeshBuilder, h: number, col: THREE.Color): void {
  // Branka pootevřená, aby bylo vidět, že se tudy chodí.
  const turn = 0.55;
  const at = (u: number, y: number): V3 => [-0.17 + Math.cos(turn) * u, y, Math.sin(turn) * u];
  for (let i = 0; i < 5; i++) { const u = 0.03 + i * 0.07; m.branch(at(u, 0.03), at(u, h * (0.88 + 0.12 * Math.sin((i / 4) * Math.PI))), 0.018, 0.018, alt(col, i), 4); }
  for (const y of [h * 0.25, h * 0.7]) m.branch(at(0, y), at(0.33, y), 0.012, 0.012, tint(col, 0.8), 4);
}
