import * as THREE from 'three';
import { arched, type ArchShape, archAt, bar, block, DARK, panel, type Seg, seedAt, spot, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';

/**
 * Kresba vlastních prvků zástavby a materiálu; jména a výběr jsou v src/sim/details.ts. Prvek se umí posadit na několik míst:
 * k oknům, na volné pole zdi, do pásu pod římsou, k patě zdi, na nároží a na vrchol střechy. Volá je houseModel, church a houseRoof.
 */

/** Zeď jednoho čtverce v jednom podlaží. */
export interface DetailWall {
  m: MeshBuilder; s: Seg; c: THREE.Color; seed: number; k: number;
  y0: number; y1: number;
  /** Je to nejnižší a nejvyšší podlaží? */
  first: boolean; last: boolean;
  /** Spodek a vršek volného pásu pod římsou. */
  b0: number; b1: number;
  /** Okna: střed, půlka šířky, spodek a vršek. */
  panes: readonly (readonly [number, number, number, number])[];
  /** Volná pole zdi: střed a kolik místa je do stran. */
  spots: readonly (readonly [number, number])[];
  /** Dveře, kterým se pásy u země vyhnou. */
  gap: readonly [number, number] | null;
  /** Kam až pod podlahu sahá zeď. */
  low: number;
  /** Která nároží (levé, pravé) kreslí tahle zeď; každé jen jedna z obou zdí. */
  corners: readonly [boolean, boolean];
}
interface Corner { m: MeshBuilder; x: number; z: number; /** Kterým rohem ven. */ dx: number; dz: number; y0: number; y1: number; first: boolean; last: boolean; low: number; c: THREE.Color; seed: number }
/** Vrchol střechy: konec hřebene, nebo roh ploché střechy. */
export interface Peak { m: MeshBuilder; x: number; y: number; z: number; /** Směr ven. */ dx: number; dz: number; i: number; seed: number; c: THREE.Color; flat: boolean }

interface Draw {
  okno?: (q: Pen, u: number, hw: number, lo: number, hi: number) => void;
  /** v je střed pole, r kolik se vejde do stran; svisle je místo aspoň 0,16 oběma směry. */
  pole?: (q: Pen, u: number, v: number, r: number, i: number) => void;
  /** Od y0 po y1 v délce u0 až u1. */
  pas?: (q: Pen, u0: number, u1: number, y0: number, y1: number) => void;
  pata?: (q: Pen, u0: number, u1: number, y0: number) => void;
  roh?: (q: Corner) => void;
  vrch?: (q: Peak) => void;
}

const col = (hex: string): THREE.Color => new THREE.Color(hex);
const [RED, WHITE, BLUE, GREEN, GOLD, OCHRE, TURQ, LAPIS, IRON, BLACK, STRAW, TERRA, BONE, SKIN] = ['#b5423a', '#f1ead9', '#4f79ad', '#5b7a55', '#c9a54a', '#d9a441', '#2f9a9c', '#2f5f9e', '#4a4d52', '#3d3a38', '#cfae68', '#c0704c', '#e6dcc4', '#e0b593'].map(col) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
const SHIELDS = [RED, LAPIS, OCHRE, GREEN];
const OAK = tint(TIMBER, 1.55);
const TAU = Math.PI * 2;
type P2 = [number, number];

/** Kreslení na zeď: u podél, y výška. Všechno leží kousek před lícem, zdvih lift rovná vrstvy nad sebe. */
class Pen {
  constructor(readonly m: MeshBuilder, readonly s: Seg, readonly c: THREE.Color, readonly seed: number, readonly out = 0.015) {}
  p(u0: number, u1: number, y0: number, y1: number, c: THREE.Color, lift = 0): void { if (u1 > u0 && y1 > y0) panel(this.m, this.s, u0, u1, y0, y1, this.out + lift, c); }
  b(u0: number, u1: number, y0: number, y1: number, deep: number, c: THREE.Color): void { if (u1 > u0 && y1 > y0) block(this.m, this.s, u0, u1, 0, this.out + deep, y0, y1, c); }
  at(u: number, y: number, o = 0): V3 { return spot(this.s, u, y, this.out + o); }
  /** Mnohoúhelník; na pořadí bodů nezáleží, musí být ale hvězdicový od prvního z nich. */
  poly(pts: P2[], c: THREE.Color, lift = 0): void {
    let area = 0;
    pts.forEach(([x, y], i) => { const [p, q] = pts[(i + 1) % pts.length]!; area += x * q - p * y; });
    const l = area < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i + 1 < l.length; i++) this.m.tri(this.at(...l[0]!, lift), this.at(...l[i]!, lift), this.at(...l[i + 1]!, lift), c);
  }
  l(p: P2, q: P2, t: number, c: THREE.Color, lift = 0.003): void { bar(this.m, this.s, p, q, t, this.out + lift, c); }
  /** Lomená čára. */
  path(pts: P2[], t: number, c: THREE.Color, lift = 0.003): void { for (let i = 0; i + 1 < pts.length; i++) this.l(pts[i]!, pts[i + 1]!, t, c, lift); }
  disc(u: number, y: number, r: number, c: THREE.Color, lift = 0, n = 10, turn = 0, ry = r): void { this.poly(Array.from({ length: n }, (_, i): P2 => [u + Math.cos(turn + (i / n) * TAU) * r, y + Math.sin(turn + (i / n) * TAU) * ry]), c, lift); }
  /** Hvězda o n cípech. */
  star(u: number, y: number, r: number, inner: number, n: number, c: THREE.Color, lift = 0, turn = Math.PI / 2): void {
    const at = (i: number): P2 => { const f = turn + (i / (2 * n)) * TAU; const k = i % 2 ? inner : r; return [u + Math.cos(f) * k, y + Math.sin(f) * k]; };
    for (let i = 0; i < 2 * n; i++) this.poly([[u, y], at(i), at(i + 1)], c, lift);
  }
  arch(u: number, w: number, lo: number, spring: number, c: THREE.Color, lift = 0, shape: ArchShape = 'round'): void { arched(this.m, this.s, u, w, lo, spring, this.out + lift, c, shape); }
  /** Tyč mezi dvěma body [u, y, před zdí]. */
  rod(a: V3, b: V3, r: number, c: THREE.Color, r1 = r, n = 4): void { this.m.branch(this.at(...a), this.at(...b), r, r1, c, n); }
  ball(u: number, y: number, o: number, r: number, c: THREE.Color, ry = r): void { const p = this.at(u, y, o); this.m.blob(p[0], p[1], p[2], r, ry, r, 0, 1, c, 0); }
  prism(u: number, o: number, n: number, r0: number, r1: number, y0: number, y1: number, c: THREE.Color): void { const p = this.at(u, 0, o); this.m.prism(p[0], p[2], n, r0, r1, y0, y1, () => c); }
  /** Rovnoměrně rozmístí kusy po délce. */
  row(u0: number, u1: number, step: number, f: (u: number, i: number, w: number) => void): void { const n = Math.max(1, Math.round((u1 - u0) / step)); for (let i = 0; i < n; i++) f(u0 + ((i + 0.5) * (u1 - u0)) / n, i, (u1 - u0) / n); }
  /** Klenáky v oblouku nad otvorem. */
  voussoirs(u: number, y: number, r: number, thick: number, n: number, a: THREE.Color, b: THREE.Color, squash = 1, lift = 0.003): void {
    const at = (i: number, k: number): P2 => { const f = Math.PI * (1 - i / n); return [u + Math.cos(f) * k, y + Math.sin(f) * k * squash]; };
    for (let i = 0; i < n; i++) this.poly([at(i, r), at(i + 1, r), at(i + 1, r + thick), at(i, r + thick)], i % 2 ? b : a, lift);
  }
  /** Obrys erbu. */
  shield(u: number, v: number, r: number, c: THREE.Color, lift = 0): void { this.poly([[u - r, v + r], [u + r, v + r], [u + r, v - r * 0.1], [u + r * 0.62, v - r * 0.75], [u, v - r * 1.25], [u - r * 0.62, v - r * 0.75], [u - r, v - r * 0.1]], c, lift); }
  /** Stojící postava v plášti. */
  figure(u: number, y: number, h: number, o: number, robe: THREE.Color, halo = true): void {
    this.prism(u, o, 6, h * 0.24, h * 0.13, y, y + h * 0.72, robe);
    this.ball(u, y + h * 0.84, o, h * 0.11, SKIN);
    if (halo) this.disc(u, y + h * 0.86, h * 0.2, GOLD, Math.max(0.002, o - 0.02), 8);
  }
}
/** Trojúhelník viditelný z obou stran. */
const both = (m: MeshBuilder, a: V3, b: V3, c: V3, k: THREE.Color): void => { m.tri(a, b, c, k); m.tri(c, b, a, k); };
/** Bod u vrcholu střechy: o ven, t do strany, h nahoru. */
const near = (q: Peak, o: number, t: number, h: number): V3 => [q.x + q.dx * o - q.dz * t, q.y + h, q.z + q.dz * o + q.dx * t];
/** Hranol složený z pásků; každý má poloměr dole, nahoře a konec. */
const turned = (m: MeshBuilder, x: number, z: number, y: number, list: readonly (readonly [number, number, number, THREE.Color])[], n = 8): void => { for (const [r0, r1, h, c] of list) { m.prism(x, z, n, r0, r1, y, y + h, () => c); y += h; } };
/** Pás jednoduchých „písmen“ z kolmých tahů. */
const letters = (q: Pen, u0: number, u1: number, y0: number, y1: number, c: THREE.Color, step: number, salt: number): void => q.row(u0, u1, step, (u, i, w) => {
  const h = y1 - y0;
  const t = w * 0.13;
  const r = hash(q.seed, i, salt);
  if (r < 0.12) return;
  q.p(u - w * 0.34, u - w * 0.34 + t * 2, y0, r < 0.6 ? y1 : y0 + h * 0.6, c, 0.006);
  if (r > 0.3) q.p(u + w * 0.1, u + w * 0.1 + t * 2, y0, r > 0.7 ? y1 : y0 + h * 0.7, c, 0.006);
  const v = r < 0.45 ? y0 : r < 0.75 ? y0 + h * 0.42 : y1 - t * 2;
  q.p(u - w * 0.34, u + w * 0.1, v, v + t * 2, c, 0.006);
});
/** Dvě proplétané vlny. */
const waves = (q: Pen, u0: number, u1: number, y0: number, y1: number, step: number, a: THREE.Color, b: THREE.Color | null, t: number): void => {
  const n = Math.max(1, Math.round((u1 - u0) / step)) * 4;
  const [mid, amp] = [(y0 + y1) / 2, (y1 - y0) / 2 - t];
  const wave = (k: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [u0 + ((u1 - u0) * i) / n, mid + k * amp * Math.sin((i / 4) * Math.PI)]);
  q.path(wave(1), t, a, 0.005);
  if (b) q.path(wave(-1), t, b, 0.008);
};
const flower = (q: Pen, u: number, y: number, r: number, c: THREE.Color, lift = 0.006): void => { q.poly([[u, y - r], [u + r * 0.8, y - r * 0.2], [u + r * 0.7, y + r], [u, y + r * 0.35], [u - r * 0.7, y + r], [u - r * 0.8, y - r * 0.2]], c, lift); };
/** Vodorovná deska nebo pás přes celou zeď. */
const strip = (q: Pen, u0: number, u1: number, y0: number, y1: number, c: THREE.Color): void => q.p(u0, u1, y0, y1, c);
/** Pás ve středu místa, nejvýš h vysoký. */
const slim = (y0: number, y1: number, h: number): P2 => { const k = Math.min(h, y1 - y0); return [y1 - k, y1]; };

export const DRAWS: Record<string, Draw> = {
  // ------------------------------------------------------------ vesnice
  konske_hlavy: { vrch: (q) => {
    if (q.flat) return;
    for (const e of [-1, 1]) {
      const [a, b] = [near(q, 0.015 * e, -0.11 * e, -0.1), near(q, 0.015 * e, 0.09 * e, 0.13)];
      q.m.branch(a, b, 0.016, 0.018, OAK, 4, true);
      q.m.branch(b, near(q, 0.015 * e, 0.17 * e, 0.11), 0.024, 0.014, OAK, 4, true);
      q.m.branch(near(q, 0.015 * e, 0.085 * e, 0.14), near(q, 0.015 * e, 0.075 * e, 0.175), 0.009, 0.002, OAK, 3);
    }
  } },
  srdicka: { okno: (q, u, hw, _lo, hi) => {
    const [y, w] = [hi + 0.018, hw + 0.03];
    q.b(u - w, u + w, y, y + 0.055, 0.012, OAK);
    q.poly([[u - w * 0.7, y + 0.055], [u + w * 0.7, y + 0.055], [u, y + 0.085]], OAK, 0.008);
    for (const e of [-1, 1]) { q.disc(u + e * 0.011, y + 0.04, 0.0135, RED, 0.016, 6); q.disc(u + e * w * 0.66, y + 0.028, 0.012, WHITE, 0.016, 6); }
    q.poly([[u - 0.024, y + 0.037], [u + 0.024, y + 0.037], [u, y + 0.01]], RED, 0.016);
  } },
  zhlavi: { roh: ({ m, x, z, dx, dz, y0, y1, c }) => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const [a, b] = [y0 + ((y1 - 0.03 - y0) * i) / n + 0.006, y0 + ((y1 - 0.03 - y0) * (i + 1)) / n - 0.006];
      const e = i % 2;
      m.box(x + dx * (e ? 0.035 : -0.012), z + dz * (e ? -0.012 : 0.035), e ? 0.1 : 0.055, e ? 0.055 : 0.1, a, b, tint(c, 0.9 + 0.1 * e));
    }
  } },
  tulipany: { okno: (q, u, _hw, lo) => {
    const y = lo - 0.14;
    for (const [e, c] of [[-0.06, RED], [0, LAPIS], [0.06, RED]] as const) {
      const h = e === 0 ? 0.075 : 0.055;
      q.l([u, y], [u + e, y + h], 0.004, GREEN);
      q.poly([[u + e * 0.5, y + h * 0.4], [u + e * 0.5 + 0.022, y + h * 0.7], [u + e * 0.5 + 0.004, y + h * 0.66]], GREEN, 0.004);
      flower(q, u + e, y + h + 0.017, 0.02, c);
    }
  } },
  ruzice_kriz: { pole: (q, u, v, r) => {
    for (const e of [-1, 1]) q.l([u - r * e, v - 0.15], [u + r * e, v + 0.15], 0.013, TIMBER);
    q.disc(u, v, Math.min(0.055, r * 0.8), WHITE, 0.007); q.star(u, v, Math.min(0.05, r * 0.7), 0.02, 6, RED, 0.01); q.disc(u, v, 0.013, GOLD, 0.013, 6);
  } },
  capi_hnizdo: { vrch: (q) => {
    if (q.i > 0) return;
    const { m } = q;
    const [x, , z] = near(q, -0.08, 0, 0);
    const y = q.y - 0.02;
    m.prism(x, z, 9, 0.07, 0.13, y, y + 0.08, (i) => tint(TIMBER, i % 2 ? 1.5 : 1.15));
    for (let i = 0; i < 7; i++) { const f = (i / 7) * TAU; m.branch([x + Math.cos(f) * 0.06, y + 0.05, z + Math.sin(f) * 0.06], [x + Math.cos(f + 0.5) * 0.17, y + 0.09, z + Math.sin(f + 0.5) * 0.17], 0.006, 0.004, tint(TIMBER, 1.3), 3); }
    for (const e of [-0.018, 0.018]) m.branch([x + e, y + 0.08, z], [x + e, y + 0.19, z], 0.005, 0.005, RED, 3);
    m.blob(x, y + 0.22, z, 0.055, 0.035, 0.035, 0, 1, WHITE, 1);
    m.branch([x - 0.04, y + 0.22, z], [x - 0.1, y + 0.2, z], 0.022, 0.006, BLACK, 4, true);
    m.branch([x + 0.04, y + 0.23, z], [x + 0.07, y + 0.32, z], 0.013, 0.01, WHITE, 4);
    m.blob(x + 0.075, y + 0.33, z, 0.019, 0.016, 0.016, 0, 1, WHITE, 0);
    m.branch([x + 0.085, y + 0.33, z], [x + 0.15, y + 0.31, z], 0.007, 0.002, RED, 3);
  } },
  podrovnavka: { pata: (q, u0, u1, y) => { q.p(u0, u1, y - 0.02, y + 0.1, BLUE); q.p(u0, u1, y + 0.1, y + 0.108, WHITE, 0.002); } },
  samprany: { okno: (q, u, hw, lo, hi) => {
    const w = hw + 0.012;
    for (const e of [-1, 1]) q.p(u + e * (w + 0.014) - 0.014, u + e * (w + 0.014) + 0.014, lo - 0.04, hi + 0.012, WHITE);
    q.p(u - w, u + w, lo - 0.04, lo - 0.016, WHITE);
    q.voussoirs(u, hi + 0.01, w, 0.028, 8, WHITE, WHITE, 0.42, 0);
    q.disc(u, hi + 0.03, 0.01, BLUE, 0.004, 6);
  } },
  kukurice: { pole: (q, u, v, r) => {
    q.rod([u - r * 0.8, v + 0.13, 0.03], [u + r * 0.8, v + 0.13, 0.03], 0.007, TIMBER);
    for (const e of [-0.6, -0.2, 0.2, 0.6]) {
      const x = u + e * r;
      const corn = Math.abs(e) > 0.4;
      for (let i = 0; i < 4; i++) q.ball(x + (i % 2 ? 0.008 : -0.008), v + 0.1 - i * 0.036, 0.028, corn ? 0.014 : 0.017, corn ? (i % 2 ? OCHRE : tint(OCHRE, 1.15)) : WHITE, corn ? 0.026 : 0.017);
    }
  } },
  zuborez: { pas: (q, u0, u1, y0, y1) => {
    const [a, b] = slim(y0, y1, 0.07);
    q.p(u0, u1, a, b, tint(q.c, 0.62));
    q.row(u0, u1, 0.05, (u, _i, w) => { q.m.tri(q.at(u - w * 0.42, a + 0.008, 0.002), q.at(u, a + 0.008, 0.026), q.at(u, b - 0.008, 0.026), tint(q.c, 1.2)); q.m.tri(q.at(u - w * 0.42, a + 0.008, 0.002), q.at(u, b - 0.008, 0.026), q.at(u - w * 0.42, b - 0.008, 0.002), tint(q.c, 1.2)); q.m.quad(q.at(u, a + 0.008, 0.026), q.at(u + w * 0.42, a + 0.008, 0.002), q.at(u + w * 0.42, b - 0.008, 0.002), q.at(u, b - 0.008, 0.026), tint(q.c, 0.95)); });
    q.b(u0, u1, a - 0.01, a + 0.004, 0.014, WHITE);
  } },
  dvojbarevny_oblouk: { okno: (q, u, hw, _lo, hi) => q.voussoirs(u, hi + 0.004, hw + 0.01, 0.04, 9, tint(q.c, 1.05), WHITE, 0.5) },
  kohout: { vrch: (q) => {
    if (q.i > 0) return;
    const { m } = q;
    m.branch(near(q, -0.03, 0, -0.03), near(q, -0.03, 0, 0.26), 0.008, 0.006, IRON, 4);
    m.branch(near(q, -0.03, -0.09, 0.15), near(q, -0.03, 0.09, 0.15), 0.005, 0.005, IRON, 3);
    const at = (t: number, h: number): V3 => near(q, -0.03, t, 0.24 + h);
    both(m, at(-0.05, 0.03), at(0.05, 0.03), at(0.01, -0.02), GOLD); both(m, at(-0.05, 0.03), at(-0.11, 0.1), at(-0.03, 0.05), RED); both(m, at(-0.06, 0.03), at(-0.12, 0.05), at(-0.03, 0.05), RED);
    both(m, at(0.02, 0.03), at(0.055, 0.03), at(0.055, 0.09), GOLD); both(m, at(0.04, 0.085), at(0.07, 0.085), at(0.055, 0.115), RED); both(m, at(0.055, 0.085), at(0.085, 0.072), at(0.055, 0.065), OCHRE);
  } },
  mlynsky_kamen: { pole: (q, u, v, r) => {
    const k = Math.min(0.1, r);
    q.disc(u, v, k, tint(q.c, 0.72), 0, 12); q.disc(u, v, k * 0.88, tint(q.c, 1.22), 0.008, 12);
    for (let i = 0; i < 6; i++) { const f = (i / 6) * TAU; q.l([u + Math.cos(f) * k * 0.25, v + Math.sin(f) * k * 0.25], [u + Math.cos(f + 0.25) * k * 0.82, v + Math.sin(f + 0.25) * k * 0.82], 0.004, tint(q.c, 0.75), 0.011); }
    q.disc(u, v, k * 0.2, DARK, 0.012, 8);
  } },
  okapnik: { okno: (q, u, hw, _lo, hi) => {
    const w = hw + 0.045;
    const c = tint(q.c, 1.15);
    const [a, b, d, e] = [q.at(u - w, hi + 0.012, 0.085), q.at(u + w, hi + 0.012, 0.085), q.at(u + w, hi + 0.06, 0), q.at(u - w, hi + 0.06, 0)];
    q.m.quad(a, b, d, e, c); q.m.quad(e, d, b, a, tint(c, 0.6));
    for (const x of [-0.7, 0.7]) q.b(u + x * w - 0.012, u + x * w + 0.012, hi, hi + 0.026, 0.045, tint(c, 0.9));
  } },
  balvany: { roh: ({ m, x, z, dx, dz, low, y0, first, seed }) => {
    if (!first) return;
    for (let i = 0; i < 4; i++) {
      const r = 0.085 - i * 0.012;
      const e = i % 2 ? 1 : -1;
      m.blob(x + dx * (0.01 + 0.03 * hash(seed, i, 1)) + dx * e * 0.03, Math.max(low + 0.16, y0 - 0.02) + i * 0.065 - 0.03, z + dz * (0.01 + 0.03 * hash(seed, i, 2)) - dz * e * 0.03, r, r * 0.72, r, 0.25, seed + i, tint(col('#9a958b'), 0.9 + 0.2 * hash(seed, i, 3)), 1);
    }
  } },

  // ------------------------------------------------------------ město
  krajka: { pas: (q, u0, u1, y0, y1) => {
    const h = Math.min(0.085, y1 - y0);
    q.b(u0, u1, y1 - 0.014, y1, 0.02, WHITE);
    q.row(u0, u1, 0.055, (u, _i, w) => { q.poly([[u - w / 2, y1 - 0.014], [u + w / 2, y1 - 0.014], [u + w * 0.3, y1 - h * 0.6], [u, y1 - h], [u - w * 0.3, y1 - h * 0.6]], WHITE, 0.014); q.disc(u, y1 - h * 0.48, w * 0.16, DARK, 0.017, 6); });
  } },
  soustruzeny_sloupek: { pole: (q, u, v) => {
    const p = q.at(u, 0, 0.012);
    const c = tint(OAK, 1.12);
    turned(q.m, p[0], p[2], v - 0.24, [[0.036, 0.036, 0.03, OAK], [0.018, 0.028, 0.07, c], [0.028, 0.018, 0.05, c], [0.032, 0.032, 0.018, RED], [0.018, 0.026, 0.11, c], [0.026, 0.018, 0.06, c], [0.03, 0.03, 0.016, RED], [0.02, 0.044, 0.05, c], [0.046, 0.046, 0.022, OAK]]);
  } },
  makovice: { vrch: (q) => {
    const p = near(q, q.flat ? 0 : -0.02, 0, 0);
    turned(q.m, p[0], p[2], p[1] - 0.05, [[0.026, 0.022, 0.1, OAK], [0.04, 0.04, 0.016, OAK], [0.018, 0.05, 0.035, TERRA], [0.05, 0.05, 0.02, TERRA], [0.05, 0.016, 0.04, TERRA], [0.022, 0.022, 0.014, GOLD], [0.014, 0, 0.07, GOLD]]);
  } },
  vejir: { pole: (q, u, v, r) => {
    const [y, k] = [v - 0.14, Math.min(r, 0.125)];
    q.p(u - r, u + r, y - 0.022, y, TIMBER, 0.002);
    for (let i = 0; i < 8; i++) { const at = (j: number, e: number): P2 => { const f = (j / 8) * Math.PI; return [u + Math.cos(f) * e, y + Math.sin(f) * e]; }; q.poly([[u, y], at(i, k), at(i + 1, k)], i % 2 ? RED : OCHRE, 0.003); }
    q.voussoirs(u, y, k, 0.014, 8, TIMBER, TIMBER, 1, 0.005);
    q.voussoirs(u, y, 0, k * 0.3, 6, GREEN, GREEN, 1, 0.006);
  } },
  letopocet: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.08); q.b(u0, u1, a, b, 0.012, TIMBER); letters(new Pen(q.m, q.s, q.c, q.seed, q.out + 0.01), u0 + 0.04, u1 - 0.04, a + 0.018, b - 0.018, GOLD, 0.04, 180); } },
  narozni_figura: { roh: ({ m, x, z, dx, dz, y0, y1, last, seed }) => {
    if (!last) return;
    const [px, pz] = [x + dx * 0.035, z + dz * 0.035];
    const y = y0 + (y1 - y0) * 0.3;
    const coat = SHIELDS[seed % 4]!;
    turned(m, px, pz, y - 0.12, [[0.006, 0.055, 0.09, OAK], [0.06, 0.06, 0.02, OAK], [0.05, 0.034, 0.1, coat], [0.034, 0.044, 0.06, coat], [0.018, 0.018, 0.016, SKIN]]);
    m.blob(px, y + 0.19, pz, 0.026, 0.03, 0.026, 0, 1, SKIN, 0);
    turned(m, px, pz, y + 0.205, [[0.046, 0.04, 0.01, TIMBER], [0.026, 0.02, 0.03, TIMBER]]);
    m.branch([px + dx * 0.03, y + 0.12, pz], [px + dx * 0.05, y + 0.22, pz + dz * 0.03], 0.01, 0.008, coat, 3);
  } },
  stukove_slunce: { pole: (q, u, v, r) => { const k = Math.min(0.11, r); q.star(u, v, k, k * 0.55, 12, OCHRE, 0.002); q.disc(u, v, k * 0.55, tint(OCHRE, 1.25), 0.006, 12); for (const e of [-1, 1]) q.disc(u + e * k * 0.2, v + k * 0.12, k * 0.07, DARK, 0.009, 5); q.path([[u - k * 0.22, v - k * 0.14], [u, v - k * 0.24], [u + k * 0.22, v - k * 0.14]], k * 0.035, DARK, 0.009); } },
  vlnovka: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.075); for (const y of [a, b - 0.008]) q.p(u0, u1, y, y + 0.008, WHITE); waves(q, u0, u1, a + 0.01, b - 0.01, 0.1, WHITE, null, 0.007); } },
  oble_narozi: { roh: ({ m, x, z, dx, dz, y0, y1, first, last }) => { m.prism(x - dx * 0.035, z - dz * 0.035, 12, 0.07, 0.07, first ? y0 - 0.04 : y0, y1 - 0.03, () => WHITE); if (last) m.prism(x - dx * 0.035, z - dz * 0.035, 12, 0.07, 0.085, y1 - 0.075, y1 - 0.03, () => tint(WHITE, 0.94)); } },
  prepalene_cihly: { pole: (q, u, v, r) => { const c = col('#56362f'); for (const k of [1, 0.55]) q.path([[u - r * k, v], [u, v + 0.17 * k], [u + r * k, v], [u, v - 0.17 * k], [u - r * k, v]], 0.0085, c); q.disc(u, v, 0.014, c, 0.003, 4); } },
  terakota: { okno: (q, u, hw, _lo, hi) => { const k = hw + 0.03; const y = hi + 0.02; q.b(u - k - 0.01, u + k + 0.01, y - 0.014, y, 0.03, TERRA); q.voussoirs(u, y, 0, k, 9, TERRA, tint(TERRA, 1.25), 0.6, 0.006); q.voussoirs(u, y, k, 0.014, 9, tint(TERRA, 0.8), tint(TERRA, 0.8), 0.6, 0.01); q.disc(u, y + 0.012, 0.016, WHITE, 0.012, 6); } },
  terakotove_vazy: { vrch: (q) => { const p = near(q, q.flat ? 0 : -0.03, 0, 0); turned(q.m, p[0], p[2], p[1] - 0.05, [[0.045, 0.045, 0.08, tint(TERRA, 0.8)], [0.02, 0.02, 0.02, TERRA], [0.022, 0.056, 0.05, TERRA], [0.056, 0.04, 0.03, TERRA], [0.05, 0.05, 0.012, tint(TERRA, 1.2)], [0.036, 0, 0.09, GREEN]]); } },
  domovni_znameni: { pole: (q, u, v, r) => {
    const k = Math.min(0.095, r);
    const field = SHIELDS[q.seed % 4]!;
    q.shield(u, v, k, tint(q.c, 1.3), 0.004); q.shield(u, v, k * 0.84, field, 0.01);
    const kind = Math.floor(hash(q.seed, 181) * 4);
    if (kind === 0) q.star(u, v, k * 0.55, k * 0.22, 5, GOLD, 0.014);
    else if (kind === 1) { q.l([u, v + k * 0.5], [u, v - k * 0.7], k * 0.08, GOLD, 0.014); q.disc(u, v + k * 0.42, k * 0.24, GOLD, 0.014, 8); q.disc(u, v + k * 0.42, k * 0.1, field, 0.017, 6); q.p(u, u + k * 0.34, v - k * 0.66, v - k * 0.5, GOLD, 0.014); q.p(u, u + k * 0.26, v - k * 0.4, v - k * 0.26, GOLD, 0.014); }
    else if (kind === 2) { q.poly([[u - k * 0.5, v - k * 0.35], [u + k * 0.5, v - k * 0.35], [u + k * 0.3, v - k * 0.1], [u + k * 0.22, v + k * 0.5], [u - k * 0.22, v + k * 0.5], [u - k * 0.3, v - k * 0.1]], GOLD, 0.014); q.disc(u, v - k * 0.48, k * 0.13, GOLD, 0.014, 6); }
    else { for (const e of [-0.36, 0, 0.36]) q.poly([[u + e * k, v + k * 0.5], [u + e * k + k * 0.2, v - k * 0.1], [u + e * k - k * 0.2, v - k * 0.1]], GOLD, 0.014); q.p(u - k * 0.56, u + k * 0.56, v - k * 0.35, v - k * 0.1, GOLD, 0.014); }
  } },
  frontony: { okno: (q, u, hw, _lo, hi) => { const w = hw + 0.045; const y = hi + 0.02; const c = tint(q.c, 1.28); q.b(u - w, u + w, y - 0.006, y + 0.008, 0.04, c); q.poly([[u - w * 0.94, y + 0.008], [u + w * 0.94, y + 0.008], [u, y + 0.07]], tint(q.c, 1.05), 0.008); for (const e of [-1, 1]) { const [a, b] = [q.at(u + e * w, y + 0.008, 0.04), q.at(u, y + 0.078, 0.04)]; const [d, f] = [q.at(u + e * w, y + 0.022, 0.005), q.at(u, y + 0.092, 0.005)]; if (e < 0) q.m.quad(a, b, f, d, c); else q.m.quad(b, a, d, f, c); q.l([u + e * w, y + 0.01], [u, y + 0.076], 0.007, c, 0.035); } q.disc(u, y + 0.03, 0.012, GOLD, 0.012, 6); } },
  narozni_madona: { roh: ({ m, x, z, dx, dz, y0, y1, last, c }) => {
    if (!last) return;
    const [px, pz] = [x + dx * 0.03, z + dz * 0.03];
    const y = y0 + (y1 - y0) * 0.28;
    const s = tint(c, 1.3);
    turned(m, px, pz, y - 0.13, [[0.01, 0.06, 0.1, s], [0.07, 0.07, 0.018, s], [0.05, 0.03, 0.12, BLUE], [0.032, 0.036, 0.04, BLUE]]);
    m.blob(px, y + 0.175, pz, 0.024, 0.028, 0.024, 0, 1, SKIN, 0);
    turned(m, px, pz, y + 0.185, [[0.03, 0.03, 0.012, GOLD], [0.03, 0.036, 0.012, GOLD]], 6);
    turned(m, px, pz, y + 0.235, [[0.08, 0.08, 0.02, s], [0.07, 0, 0.085, tint(s, 0.9)]], 6);
  } },

  // ------------------------------------------------------------ hrad
  hurdice: { roh: ({ m, x, z, dx, dz, y1, last, c }) => {
    if (!last) return;
    const [px, pz, a, b] = [x + dx * 0.02, z + dz * 0.02, y1 - 0.34, y1 - 0.05];
    m.box(px, pz, 0.25, 0.25, a, b, tint(c, 0.86)); m.box(px, pz, 0.29, 0.29, a - 0.02, a + 0.012, TIMBER); m.box(px, pz, 0.28, 0.28, b - 0.012, b + 0.008, TIMBER);
    for (const e of [-0.06, 0.06]) { m.box(px + dx * 0.126, pz + e, 0.006, 0.02, a + 0.12, a + 0.22, DARK); m.box(px + e, pz + dz * 0.126, 0.02, 0.006, a + 0.12, a + 0.22, DARK); }
    for (const [i, j] of [[0.9, -0.5], [-0.5, 0.9]] as const) m.branch([x - dx * 0.02, a - 0.17, z - dz * 0.02], [px + dx * i * 0.12, a - 0.01, pz + dz * j * 0.12], 0.014, 0.014, TIMBER, 4);
  } },
  stity_osadky: { pole: (q, u, v, r, i) => { const k = Math.min(0.085, r); const [a, b] = [SHIELDS[(q.seed + i) % 4]!, SHIELDS[(q.seed + i + 1) % 4]!]; q.disc(u, v, k, IRON, 0.016, 12); q.disc(u, v, k * 0.88, a, 0.02, 12); q.poly([[u, v], [u, v + k * 0.88], [u + k * 0.62, v + k * 0.62], [u + k * 0.88, v]], b, 0.023); q.poly([[u, v], [u, v - k * 0.88], [u - k * 0.62, v - k * 0.62], [u - k * 0.88, v]], b, 0.023); q.ball(u, v, 0.024, k * 0.26, GOLD); } },
  draci_hlavy: { vrch: (q) => {
    const p: V3[] = [near(q, -0.05, 0, -0.03), near(q, 0.03, 0, 0.06), near(q, 0.04, 0, 0.15), near(q, 0.1, 0, 0.2)];
    for (let i = 0; i < 3; i++) q.m.branch(p[i]!, p[i + 1]!, 0.032 - i * 0.005, 0.027 - i * 0.004, OAK, 4, true);
    for (const h of [0.025, -0.012]) q.m.branch(near(q, 0.1, 0, 0.2 + h * 0.4), near(q, 0.185, 0, 0.2 + h), 0.015, 0.006, h > 0 ? OAK : RED, 4, true);
    for (const e of [-1, 1]) q.m.branch(near(q, 0.08, e * 0.012, 0.215), near(q, 0.03, e * 0.03, 0.265), 0.008, 0.002, OAK, 3);
    for (const [o, h] of [[0.015, 0.09], [0.018, 0.14], [0.045, 0.19]] as const) both(q.m, near(q, o, 0, h - 0.015), near(q, o, 0, h + 0.02), near(q, o - 0.035, 0, h + 0.02), RED);
  } },
  vlys_erbu: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.1, y1 - y0); q.row(u0, u1, 0.105, (u, i) => { const k = h * 0.42; const v = y1 - h * 0.44; q.shield(u, v, k, WHITE, 0.003); q.shield(u, v, k * 0.82, SHIELDS[(i + q.seed) % 4]!, 0.006); if (i % 2) q.p(u - k * 0.74, u + k * 0.74, v + k * 0.1, v + k * 0.36, GOLD, 0.009); else q.p(u - k * 0.13, u + k * 0.13, v - k * 0.8, v + k * 0.76, GOLD, 0.009); }); } },
  klasova_vyzdivka: { pole: (q, u, v, r) => {
    q.p(u - r, u + r, v - 0.16, v + 0.16, TIMBER); q.p(u - r + 0.018, u + r - 0.018, v - 0.142, v + 0.142, col('#b0604a'), 0.003);
    const n = Math.max(2, Math.round((r * 2 - 0.036) / 0.05));
    for (let i = 0; i < n; i++) { const w = (r * 2 - 0.036) / n; const a = u - r + 0.018 + i * w; for (let j = 0; j < 6; j++) { const y = v - 0.14 + j * 0.044; const e = i % 2 ? [0.03, 0] : [0, 0.03]; q.l([a, y + e[0]!], [a + w, y + e[1]!], 0.0035, BONE, 0.006); } }
  } },
  kovany_praporec: { vrch: (q) => {
    if (q.i > 1) return;
    const o = -0.03;
    q.m.branch(near(q, o, 0, -0.04), near(q, o, 0, 0.3), 0.008, 0.006, IRON, 4); q.m.blob(...near(q, o, 0, 0.31), 0.014, 0.014, 0.014, 0, 1, GOLD, 0);
    const c = SHIELDS[q.seed % 4]!;
    const [a, b, d, e, f] = [near(q, o, 0, 0.28), near(q, o, 0, 0.17), near(q, o, 0.17, 0.27), near(q, o, 0.11, 0.225), near(q, o, 0.17, 0.18)];
    both(q.m, a, b, e, c); both(q.m, a, e, d, c); both(q.m, b, f, e, tint(c, 0.85));
    for (const y of [0.283, 0.167]) q.m.branch(near(q, o, 0, y), near(q, o, 0.17, y > 0.2 ? 0.273 : 0.177), 0.004, 0.003, GOLD, 3);
  } },
  hlineny_operak: { roh: ({ m, x, z, dx, dz, y0, y1, low, first, c }) => { if (!first) return; m.prism(x - dx * 0.02, z - dz * 0.02, 4, 0.19, 0.075, low, y0 + (y1 - y0) * 0.82, () => tint(c, 0.97), 0); m.prism(x - dx * 0.02, z - dz * 0.02, 4, 0.105, 0.06, y0 + (y1 - y0) * 0.8, y0 + (y1 - y0) * 0.88, () => tint(c, 0.8), 0); } },
  oblazky: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.08); q.p(u0, u1, a, b, tint(q.c, 0.8)); for (const [r, y] of [[0, a + (b - a) * 0.27], [1, a + (b - a) * 0.73]] as const) q.row(u0 + r * 0.02, u1 - 0.02 + r * 0.02, 0.045, (u, i) => q.disc(u, y, (b - a) * 0.23, tint(col('#a8a8a4'), 0.75 + 0.5 * hash(q.seed, i, r, 182)), 0.005, 6, 0.3)); } },
  parohy: { pole: (q, u, v, r) => {
    q.shield(u, v - 0.05, 0.036, OAK, 0.004); q.ball(u, v - 0.03, 0.02, 0.018, BONE, 0.032);
    for (const e of [-1, 1]) { const w = Math.min(0.1, r); q.rod([u, v - 0.01, 0.02], [u + e * w * 0.7, v + 0.03, 0.035], 0.007, BONE); q.rod([u + e * w * 0.7, v + 0.03, 0.035], [u + e * w, v + 0.13, 0.04], 0.006, BONE, 0.002); q.rod([u + e * w * 0.45, v + 0.018, 0.03], [u + e * w * 0.45, v + 0.09, 0.04], 0.005, BONE, 0.002); q.rod([u + e * w * 0.72, v + 0.035, 0.035], [u + e * w * 0.68, v + 0.12, 0.04], 0.005, BONE, 0.002); }
  } },
  obloucky: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.1, y1 - y0); q.p(u0, u1, y1 - h, y1, tint(q.c, 1.12), 0.012); q.row(u0, u1, 0.08, (u, _i, w) => { q.arch(u, w * 0.66, y1 - h, y1 - h * 0.5, WHITE, 0.015); q.b(u + w / 2 - w * 0.13, u + w / 2 + w * 0.13, y1 - h - 0.018, y1 - h + 0.006, 0.02, tint(q.c, 0.85)); }); } },
  slepe_lancety: { pole: (q, u, v, r) => { const w = Math.min(0.085, r * 0.8); for (const e of [-1, 1]) { const x = u + e * w * 0.56; q.arch(x, w, v - 0.17, v + 0.06, tint(q.c, 0.75), 0, 'pointed'); q.arch(x, w * 0.72, v - 0.155, v + 0.06, WHITE, 0.004, 'pointed'); } } },
  narozni_vizka: { roh: ({ m, x, z, dx, dz, y1, last, c }) => {
    if (!last) return;
    const [px, pz] = [x + dx * 0.02, z + dz * 0.02];
    turned(m, px, pz, y1 - 0.42, [[0.015, 0.1, 0.13, tint(c, 0.85)], [0.112, 0.112, 0.022, WHITE], [0.1, 0.1, 0.44, c], [0.115, 0.115, 0.026, WHITE], [0.122, 0, 0.27, col('#55606c')]], 10);
    for (let i = 0; i < 6; i++) { const f = (i / 6) * TAU + 0.3; m.box(px + Math.cos(f) * 0.097, pz + Math.sin(f) * 0.097, 0.01, 0.022, y1 - 0.18, y1 - 0.07, DARK, f); }
    m.blob(px, y1 + 0.47, pz, 0.014, 0.014, 0.014, 0, 1, GOLD, 0);
  } },
  maskaron: { pole: (q, u, v, r) => {
    const k = Math.min(0.08, r);
    const c = tint(q.c, 1.18);
    q.star(u, v, k * 1.25, k * 0.9, 9, tint(q.c, 0.85), 0.002); q.ball(u, v, 0.012, k * 0.75, c, k * 0.95);
    for (const e of [-1, 1]) { q.ball(u + e * k * 0.28, v + k * 0.2, k * 0.62, k * 0.13, DARK); q.rod([u + e * k * 0.08, v + k * 0.36, k * 0.7], [u + e * k * 0.5, v + k * 0.48, k * 0.45], k * 0.08, c); }
    q.ball(u, v - k * 0.42, k * 0.6, k * 0.2, DARK, k * 0.16); q.ball(u, v, k * 0.78, k * 0.13, c, k * 0.2);
  } },
  osli_hrbet: { okno: (q, u, hw, _lo, hi) => {
    const w = (hw + 0.03) * 2;
    const c = tint(q.c, 1.3);
    const y = hi - 0.04;
    const line = Array.from({ length: 13 }, (_, i): P2 => { const t = (i / 12) * 2 - 1; return [u + (t * w) / 2, y + archAt('keel', t) * w * 0.72]; });
    q.path(line, 0.009, c, 0.018);
    for (const e of [-1, 1]) q.b(u + (e * w) / 2 - 0.015, u + (e * w) / 2 + 0.015, y - 0.035, y + 0.004, 0.028, c);
    q.ball(u, y + 0.82 * w * 0.72 + 0.012, 0.018, 0.017, c);
  } },
  koule: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.075); q.b(u0, u1, b - 0.016, b, 0.034, tint(q.c, 1.2)); q.b(u0, u1, a, a + 0.014, 0.018, tint(q.c, 1.1)); q.row(u0, u1, 0.085, (u) => q.ball(u, (a + b) / 2, 0.012, (b - a) * 0.3, tint(q.c, 1.28))); } },

  // ------------------------------------------------------------ pouštní město
  latova_markyza: { okno: (q, u, hw, _lo, hi) => { const w = hw + 0.04; for (let i = 0; i < 6; i++) { const x = u - w + (i * 2 * w) / 5; q.rod([x, hi + 0.06, 0], [x, hi - 0.005, 0.12], 0.0065, i % 2 ? OAK : TURQ); } for (const t of [0.35, 0.95]) q.rod([u - w - 0.01, hi + 0.06 - 0.065 * t, 0.12 * t], [u + w + 0.01, hi + 0.06 - 0.065 * t, 0.12 * t], 0.006, TIMBER); for (const e of [-1, 1]) q.rod([u + e * w, hi - 0.07, 0], [u + e * w, hi - 0.003, 0.11], 0.005, TIMBER); } },
  hvezdny_vlys: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.085); q.b(u0, u1, a, b, 0.012, TIMBER); q.row(u0, u1, 0.09, (u, i) => { q.star(u, (a + b) / 2, (b - a) * 0.44, (b - a) * 0.27, 8, i % 2 ? TURQ : GOLD, 0.015); q.disc(u, (a + b) / 2, (b - a) * 0.13, WHITE, 0.018, 8); }); } },
  barevne_lampy: { pole: (q, u, v, _r, i) => {
    const c = [RED, TURQ, OCHRE, LAPIS][(q.seed + i) % 4]!;
    q.rod([u, v + 0.13, 0], [u, v + 0.15, 0.085], 0.008, IRON); q.rod([u, v + 0.15, 0.08], [u, v + 0.07, 0.08], 0.003, IRON);
    const p = q.at(u, 0, 0.08);
    turned(q.m, p[0], p[2], v - 0.06, [[0.01, 0.022, 0.018, GOLD], [0.022, 0.042, 0.04, tint(c, 1.3)], [0.042, 0.032, 0.045, tint(c, 1.3)], [0.036, 0.008, 0.035, GOLD]], 6);
  } },
  rohoz: { pole: (q, u, v, r) => {
    const k = Math.min(0.1, r);
    q.rod([u - k - 0.012, v + 0.155, 0.012], [u + k + 0.012, v + 0.155, 0.012], 0.008, TIMBER); q.p(u - k, u + k, v - 0.14, v + 0.155, STRAW, 0.006);
    for (const y of [0.09, 0, -0.09]) { q.path([[u - k * 0.8, v + y], [u, v + y + 0.04], [u + k * 0.8, v + y], [u, v + y - 0.04], [u - k * 0.8, v + y]], 0.006, RED, 0.009); q.disc(u, v + y, 0.014, LAPIS, 0.009, 4); }
    q.row(u - k, u + k, 0.025, (x) => q.l([x, v - 0.14], [x, v - 0.165], 0.003, STRAW, 0.006));
  } },
  tyrkysovy_ram: { okno: (q, u, hw, lo, hi) => { const w = hw + 0.012; for (const e of [-1, 1]) q.b(u + e * (w + 0.012) - 0.012, u + e * (w + 0.012) + 0.012, lo - 0.02, hi + 0.006, 0.012, TURQ); q.b(u - w - 0.03, u + w + 0.03, lo - 0.038, lo - 0.018, 0.03, TURQ); q.arch(u, w * 2 + 0.048, hi + 0.004, hi + 0.004, TURQ, 0.012, 'keel'); q.arch(u, w * 1.3, hi + 0.012, hi + 0.012, WHITE, 0.016, 'keel'); } },
  barevna_cela: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.06); q.row(u0, u1, 0.085, (u, i) => { q.b(u - 0.021, u + 0.021, a + 0.006, b - 0.006, 0.06, TIMBER); q.p(u - 0.019, u + 0.019, a + 0.008, b - 0.008, i % 2 ? RED : TURQ, 0.062); q.disc(u, (a + b) / 2, 0.008, GOLD, 0.064, 4); }); q.b(u0, u1, b - 0.008, b, 0.07, OAK); } },
  rohove_ruzky: { vrch: (q) => { const p: V3[] = [near(q, -0.03, 0, -0.04), near(q, -0.02, 0, 0.06), near(q, 0.01, 0, 0.14), near(q, 0.06, 0, 0.2)]; for (let i = 0; i < 3; i++) q.m.branch(p[i]!, p[i + 1]!, 0.05 - i * 0.015, 0.035 - i * 0.015, i === 2 ? WHITE : tint(q.c, 1.1), 6, true); } },
  vapenne_cikcaky: { pole: (q, u, v, r) => { for (const e of [-0.66, 0, 0.66]) q.path(Array.from({ length: 9 }, (_, i): P2 => [u + e * r + (i % 2 ? 0.016 : -0.016), v - 0.16 + i * 0.04]), 0.0055, WHITE); for (const y of [-0.175, 0.175]) q.p(u - r, u + r, v + y - 0.006, v + y + 0.006, WHITE); } },
  kamarija: { okno: (q, u, hw, _lo, hi) => { const k = hw + 0.012; const y = hi + 0.016; const glass = [RED, OCHRE, TURQ, LAPIS, GREEN]; q.voussoirs(u, y, 0, k + 0.016, 10, WHITE, WHITE, 0.62, 0.002); for (let i = 0; i < 5; i++) { const at = (j: number, e: number): P2 => { const f = Math.PI * (1 - j); return [u + Math.cos(f) * e, y + 0.006 + Math.sin(f) * e * 0.62]; }; q.poly([at((i + 0.1) / 5, k * 0.25), at((i + 0.9) / 5, k * 0.25), at((i + 0.9) / 5, k * 0.9), at((i + 0.1) / 5, k * 0.9)], tint(glass[i]!, 1.2), 0.006); } } },
  hazarbaf: { pole: (q, u, v, r) => {
    const k = Math.min(0.11, r);
    const n = 9;
    q.p(u - k, u + k, v - k, v + k, tint(q.c, 1.12));
    const a = (2 * k) / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      // Čtyřikrát otočený vzor působí jako čtvercové písmo.
      const [x, y] = [i - 4, j - 4];
      const [e, f] = x >= 0 && y > 0 ? [x, y] : y <= 0 && x > 0 ? [-y, x] : x <= 0 && y < 0 ? [-x, -y] : [y, -x];
      const edge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
      if (!edge && !(e === 0 && f === 0) && !(f % 2 === 1 ? hash(q.seed, e, f, 183) < 0.85 : hash(q.seed, e, f, 184) < 0.3)) continue;
      q.p(u - k + i * a, u - k + (i + 1) * a, v - k + j * a, v - k + (j + 1) * a, edge ? LAPIS : TURQ, 0.005);
    }
  } },
  pleteny_vlys: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.08); q.p(u0, u1, a, b, tint(q.c, 0.6)); q.row(u0, u1, 0.07, (u, i, w) => { for (const t of [0.14, 0.43, 0.72]) { if (i % 2) q.p(u - w * 0.46, u + w * 0.46, a + (b - a) * t, a + (b - a) * (t + 0.18), tint(q.c, 1.25), 0.005); else q.p(u + (t - 0.5) * w, u + (t - 0.32) * w, a + 0.004, b - 0.004, tint(q.c, 1.1), 0.005); } }); } },
  glazovany_sloupek: { roh: ({ m, x, z, dx, dz, y0, y1, first, last }) => { const [px, pz] = [x - dx * 0.006, z - dz * 0.006]; const n = 7; for (let i = 0; i < n; i++) m.prism(px, pz, 10, 0.036, 0.036, y0 + ((y1 - 0.05 - y0) * i) / n, y0 + ((y1 - 0.05 - y0) * (i + 1)) / n, () => (i % 2 ? LAPIS : TURQ)); if (last) turned(m, px, pz, y1 - 0.1, [[0.036, 0.062, 0.04, WHITE], [0.062, 0.062, 0.02, TURQ]], 10); if (first) turned(m, px, pz, y0, [[0.06, 0.06, 0.03, WHITE], [0.06, 0.038, 0.02, WHITE]], 10); } },
  ablak: {
    pata: (q, u0, u1, y) => { for (const i of [0, 1]) q.p(u0, u1, y + 0.02 + i * 0.075, y + 0.057 + i * 0.075, col('#8d5646')); },
    pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.09, y1 - y0); q.p(u0, u1, y1 - h, y1 - h * 0.58, col('#8d5646')); q.p(u0, u1, y1 - h * 0.58, y1 - h * 0.12, WHITE); },
  },
  mukarnas: { okno: (q, u, hw, _lo, hi) => { const c = tint(q.c, 1.3); for (const [i, n] of [[0, 2], [1, 3], [2, 4]] as const) { const w = hw * 0.55 + i * hw * 0.32; const y = hi + 0.006 + i * 0.027; q.b(u - w, u + w, y + 0.012, y + 0.027, 0.014 + i * 0.02, tint(c, 1 - i * 0.04)); q.row(u - w, u + w, (2 * w) / n, (x, _j, a) => q.m.branch(q.at(x, y - 0.006, i * 0.02), q.at(x, y + 0.014, 0.01 + i * 0.02), 0.002, a * 0.42, c, 4)); } } },
  hvezdny_medailon: { pole: (q, u, v, r) => { const k = Math.min(0.11, r); q.disc(u, v, k, tint(q.c, 0.7), 0, 14); q.disc(u, v, k * 0.9, tint(q.c, 1.3), 0.005, 14); q.star(u, v, k * 0.82, k * 0.5, 8, col('#8d5646'), 0.009); q.star(u, v, k * 0.52, k * 0.34, 8, tint(q.c, 1.35), 0.012, 0); q.ball(u, v, 0.012, k * 0.15, GOLD); } },

  // ------------------------------------------------------------ pouštní vesnice
  hadrove_praporky: { vrch: (q) => { const lean = near(q, 0.03, 0, 0.36); const a = near(q, -0.04, 0, -0.05); q.m.branch(a, lean, 0.01, 0.006, OAK, 4); for (const [i, t] of [0.95, 0.72, 0.5].entries()) { const p = a.map((v, j) => v + (lean[j]! - v) * t) as V3; const e = i % 2 ? -1 : 1; both(q.m, p, [p[0], p[1] - 0.065, p[2]], [p[0] - q.dz * 0.12 * e, p[1] - 0.05, p[2] + q.dx * 0.12 * e], SHIELDS[(q.i + i + q.seed) % 4]!); } } },
  datle: { pole: (q, u, v, r) => { q.rod([u - r * 0.8, v + 0.14, 0.035], [u + r * 0.8, v + 0.14, 0.035], 0.007, TIMBER); for (const e of [-0.55, 0, 0.55]) { const x = u + e * r; q.rod([x, v + 0.14, 0.035], [x, v - 0.06, 0.035], 0.0035, OCHRE); for (let i = 0; i < 6; i++) q.ball(x + (i % 2 ? 0.011 : -0.011), v + 0.1 - i * 0.03, 0.035, 0.0115, col(i % 3 ? '#8a4a26' : '#b0652f'), 0.017); } } },
  palmova_striska: { okno: (q, u, hw, _lo, hi) => { const w = hw + 0.05; for (let i = 0; i < 7; i++) { const t = (i / 6) * 2 - 1; const [a, b] = [u + t * w * 0.75, u + t * w * 1.05]; const c = tint(col(i % 2 ? '#8a9a4c' : '#a8a258'), 1); const [p, l, r0] = [q.at(a, hi + 0.075, 0.002), q.at(b - 0.022, hi - 0.01, 0.12), q.at(b + 0.022, hi - 0.01, 0.12)]; q.m.tri(l, r0, p, c); q.m.tri(p, r0, l, tint(c, 0.65)); } q.rod([u - w, hi + 0.025, 0.05], [u + w, hi + 0.025, 0.05], 0.007, TIMBER); } },
  prouti: { pole: (q, u, v, r) => { const k = Math.min(0.105, r); const [n, j] = [5, 9]; q.p(u - k, u + k, v - 0.15, v + 0.15, col('#6f5738')); const [a, b] = [(2 * k) / n, 0.3 / j]; for (let y = 0; y < j; y++) for (let x = 0; x < n; x++) if ((x + y) % 2) q.p(u - k + x * a - 0.004, u - k + (x + 1) * a + 0.004, v - 0.15 + y * b + 0.004, v - 0.15 + (y + 1) * b - 0.004, STRAW, 0.005); else q.p(u - k + (x + 0.3) * a, u - k + (x + 0.7) * a, v - 0.15 + y * b, v - 0.15 + (y + 1) * b, OAK, 0.003); for (const e of [-1, 1]) q.b(u + e * k - 0.008, u + e * k + 0.008, v - 0.16, v + 0.16, 0.012, TIMBER); } },
  rakosove_snopky: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.1); q.row(u0, u1, 0.045, (u, i) => q.rod([u, a - 0.02, 0.008], [u, b, 0.008], 0.018, tint(STRAW, i % 2 ? 1.06 : 0.9), 0.014, 5)); q.b(u0, u1, a + (b - a) * 0.45, a + (b - a) * 0.6, 0.03, OAK); } },
  palmovy_kmen: { roh: ({ m, x, z, y0, y1, first }) => { const n = 7; const h = y1 - 0.02 - y0; for (let i = 0; i < n; i++) m.prism(x, z, 7, 0.046, 0.056, y0 + (h * i) / n, y0 + (h * (i + 1)) / n, (k) => tint(col('#9a7448'), (k + i) % 2 ? 1.06 : 0.86), i * 0.4); if (first) m.prism(x, z, 7, 0.075, 0.05, y0 - 0.06, y0 + 0.05, () => col('#86643e')); } },
  holubnik: { vrch: (q) => {
    if (q.i > 0) return;
    const { m } = q;
    const [x, y, z] = near(q, -0.13, 0, -0.14);
    m.prism(x, z, 10, 0.12, 0.05, y, y + 0.42, (i) => tint(q.c, i % 2 ? 1.06 : 1)); m.prism(x, z, 10, 0.05, 0.012, y + 0.42, y + 0.5, () => WHITE);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const f = ((i + (j % 2) / 2) / 5) * TAU; const r = 0.12 - 0.07 * ((j + 1) / 4.2) - 0.004; m.box(x + Math.cos(f) * r, z + Math.sin(f) * r, 0.02, 0.022, y + 0.12 + j * 0.09, y + 0.148 + j * 0.09, DARK, f); m.branch([x + Math.cos(f) * r, y + 0.11 + j * 0.09, z + Math.sin(f) * r], [x + Math.cos(f) * (r + 0.045), y + 0.115 + j * 0.09, z + Math.sin(f) * (r + 0.045)], 0.005, 0.005, TIMBER, 3); }
    m.blob(x + 0.02, y + 0.53, z, 0.03, 0.022, 0.02, 0, 1, WHITE, 0);
  } },
  otisky_rukou: { pole: (q, u, v, r) => { for (const [e, y] of [[-0.45, -0.07], [0.4, 0.02], [-0.3, 0.1]] as const) { const x = u + e * r; q.disc(x, v + y, 0.02, BLUE, 0.002, 7); for (let i = 0; i < 4; i++) { const f = Math.PI / 2 + (i - 1.5) * 0.3; q.l([x + Math.cos(f) * 0.014, v + y + Math.sin(f) * 0.014], [x + Math.cos(f) * 0.042, v + y + Math.sin(f) * 0.042], 0.0042, BLUE); } q.l([x + 0.012, v + y], [x + 0.034, v + y + 0.01], 0.0045, BLUE); } } },
  trojuhelne_vetraky: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.065); q.row(u0, u1, 0.08, (u, i, w) => { const up = i % 2 === 0; q.poly([[u - w * 0.44, up ? a : b], [u + w * 0.44, up ? a : b], [u, up ? b : a]], tint(q.c, 1.2), 0.002); q.poly([[u - w * 0.27, up ? a + 0.008 : b - 0.008], [u + w * 0.27, up ? a + 0.008 : b - 0.008], [u, up ? b - 0.014 : a + 0.014]], DARK, 0.005); }); } },
  derovana_vazba: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.08); q.p(u0, u1, a, b, DARK); const h = (b - a) / 3; for (let j = 0; j < 3; j++) q.row(u0, u1, 0.07, (u, _i, w) => { const x = u + (j % 2 ? w / 2 : 0); if (x + w * 0.34 <= u1) q.b(x - w * 0.34, x + w * 0.34, a + j * h + 0.002, a + (j + 1) * h - 0.002, 0.018, tint(q.c, 1.12)); }); } },
  zelena_ruzice: { okno: (q, u, hw, _lo, hi) => { const k = Math.min(0.045, hw * 0.6); const y = hi + k * 0.95; for (let i = 0; i < 6; i++) { const f = (i / 6) * Math.PI + Math.PI / 12; q.poly([[u, y - k * 0.5], [u + Math.cos(f - 0.2) * k * 1.3, y - k * 0.5 + Math.sin(f - 0.2) * k * 1.3], [u + Math.cos(f) * k * 1.7, y - k * 0.5 + Math.sin(f) * k * 1.7], [u + Math.cos(f + 0.2) * k * 1.3, y - k * 0.5 + Math.sin(f + 0.2) * k * 1.3]], i % 2 ? GREEN : WHITE, 0.004); } q.disc(u, y - k * 0.4, k * 0.34, OCHRE, 0.008, 8); q.p(u - hw - 0.02, u + hw + 0.02, hi + 0.006, hi + 0.014, GREEN, 0.006); } },
  talire: { pole: (q, u, v, r) => { for (const [i, [e, y, k]] of ([[-0.45, 0.08, 0.045], [0.45, 0.02, 0.05], [-0.3, -0.09, 0.04]] as const).entries()) { const c = [TURQ, OCHRE, LAPIS, RED][(q.seed + i) % 4]!; q.disc(u + e * r, v + y, k, c, 0.008, 10); q.disc(u + e * r, v + y, k * 0.76, WHITE, 0.011, 10); q.star(u + e * r, v + y, k * 0.6, k * 0.25, 6, c, 0.014); } } },
  suche_narozi: { roh: ({ m, x, z, dx, dz, y0, y1, seed }) => { const n = 7; for (let i = 0; i < n; i++) { const [a, b] = [y0 + ((y1 - 0.03 - y0) * i) / n + 0.003, y0 + ((y1 - 0.03 - y0) * (i + 1)) / n - 0.003]; const e = i % 2; const k = 0.1 + 0.05 * hash(seed, i, 185); m.box(x - dx * (e ? k / 2 - 0.03 : 0.01), z - dz * (e ? 0.01 : k / 2 - 0.03), e ? k : 0.07, e ? 0.07 : k, a, b, tint(col('#b09c7c'), 0.82 + 0.34 * hash(seed, i, 186)), 0.08 * (hash(seed, i, 187) - 0.5)); } } },
  nika_dzban: { pole: (q, u, v, r) => { const w = Math.min(0.15, r * 1.6); q.arch(u, w + 0.03, v - 0.12, v + 0.05, tint(q.c, 1.25), 0, 'keel'); q.arch(u, w, v - 0.11, v + 0.045, DARK, 0.004, 'keel'); q.b(u - w / 2 - 0.02, u + w / 2 + 0.02, v - 0.135, v - 0.115, 0.05, tint(q.c, 1.2)); const p = q.at(u, 0, 0.022); turned(q.m, p[0], p[2], v - 0.115, [[0.016, 0.04, 0.04, TERRA], [0.04, 0.026, 0.035, TERRA], [0.014, 0.014, 0.02, TERRA], [0.022, 0.022, 0.008, TERRA]], 8); } },
  kozorozec: { vrch: (q) => { if (q.i > 1) return; q.m.branch(near(q, -0.03, 0, -0.04), near(q, -0.02, 0, 0.05), 0.03, 0.028, BONE, 5, true); q.m.branch(near(q, -0.01, 0, 0.05), near(q, 0.06, 0, 0.01), 0.024, 0.012, BONE, 4, true); for (const e of [-1, 1]) { const at = (i: number): V3 => { const f = i * 0.55; return near(q, -0.02 - Math.sin(f) * 0.09, e * (0.014 + i * 0.01), 0.06 + (1 - Math.cos(f)) * 0.1 + 0.04 * Math.sin(f)); }; for (let i = 0; i < 4; i++) q.m.branch(at(i), at(i + 1), 0.014 - i * 0.0025, 0.0115 - i * 0.0025, tint(OAK, 0.9), 4); } } },

  // ------------------------------------------------------------ pouštní hrad
  okovane_narozi: { roh: ({ m, x, z, dx, dz, y0, y1 }) => { for (const t of [0.14, 0.42, 0.7]) { const y = y0 + (y1 - y0) * t; m.box(x - dx * 0.055, z - dz * 0.055, 0.142, 0.142, y, y + 0.045, IRON); for (const e of [0.02, 0.07, 0.115]) { m.blob(x + dx * 0.016, y + 0.022, z + dz * (0.016 - e), 0.011, 0.011, 0.011, 0, 1, GOLD, 0); m.blob(x + dx * (0.016 - e), y + 0.022, z + dz * 0.016, 0.011, 0.011, 0.011, 0, 1, GOLD, 0); } } } },
  vyklapeci_okenice: { okno: (q, u, hw, lo, hi) => { const w = hw + 0.015; const y = lo + (hi - lo) * 0.45; const [a, b, d, e] = [q.at(u - w, y, 0.13), q.at(u + w, y, 0.13), q.at(u + w, hi + 0.02, 0.012), q.at(u - w, hi + 0.02, 0.012)]; q.m.quad(a, b, d, e, OAK); q.m.quad(e, d, b, a, tint(OAK, 0.6)); for (const t of [0.2, 0.75]) q.rod([u - w, hi + 0.02 - (hi + 0.02 - y) * t, 0.018 + 0.118 * t], [u + w, hi + 0.02 - (hi + 0.02 - y) * t, 0.018 + 0.118 * t], 0.007, IRON); for (const s of [-1, 1]) q.rod([u + s * w, y + 0.005, 0.125], [u + s * w, lo, 0.01], 0.004, IRON); } },
  savle: { pole: (q, u, v, r) => { const k = Math.min(0.1, r); for (const e of [-1, 1]) { const at = (t: number): P2 => [u + e * k * (1.9 * t - 0.95), v - 0.12 + 0.25 * t + 0.035 * Math.sin(t * Math.PI) * 1]; for (let i = 0; i < 5; i++) q.l(at(i / 5), at((i + 1) / 5), 0.0075 - i * 0.0009, col('#c9ced2'), 0.006 + (e > 0 ? 0.003 : 0)); q.l([at(0.02)[0] - 0.02, at(0.02)[1] + 0.018], [at(0.02)[0] + 0.02, at(0.02)[1] - 0.018 * 0], 0.006, GOLD, 0.011); } q.disc(u, v, k * 0.58, GOLD, 0.014, 12); q.disc(u, v, k * 0.48, SHIELDS[q.seed % 4]!, 0.018, 12); q.star(u, v, k * 0.36, k * 0.18, 8, GOLD, 0.021); q.ball(u, v, 0.022, k * 0.12, GOLD); } },
  strapce: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.1, y1 - y0); q.b(u0, u1, y1 - 0.02, y1 - 0.004, 0.014, RED); q.row(u0, u1, 0.065, (u, i, w) => { const c = [RED, OCHRE, TURQ, WHITE][i % 4]!; q.l([u - w / 2, y1 - 0.02], [u, y1 - h * 0.45], 0.003, OCHRE, 0.008); q.l([u, y1 - h * 0.45], [u + w / 2, y1 - 0.02], 0.003, OCHRE, 0.008); q.ball(u, y1 - h * 0.45, 0.014, 0.011, GOLD); q.poly([[u, y1 - h * 0.5], [u - 0.015, y1 - h], [u + 0.015, y1 - h]], c, 0.013); }); } },
  kosoctverecne_hrazdeni: { pole: (q, u, v, r) => { for (const e of [-1, 1]) for (const o of [-0.16, 0]) { q.l([u - e * r, v + o], [u + e * r, v + o + 0.16], 0.009, TIMBER); } for (const y of [-0.165, 0.165]) q.l([u - r, v + y], [u + r, v + y], 0.01, TIMBER, 0.006); for (const e of [-1, 1]) q.l([u + e * r, v - 0.17], [u + e * r, v + 0.17], 0.01, TIMBER, 0.006); q.disc(u, v, 0.022, TURQ, 0.008, 4); } },
  pulmesic: { vrch: (q) => { if (q.i > 1) return; const o = -0.04; q.m.branch(near(q, o, 0, -0.05), near(q, o, 0, 0.22), 0.01, 0.007, OAK, 5); for (const [h, r] of [[0.1, 0.024], [0.15, 0.018]] as const) q.m.blob(...near(q, o, 0, h), r, r, r, 0, 1, GOLD, 0); const at = (f: number): V3 => near(q, o, Math.cos(f) * 0.055, 0.28 + Math.sin(f) * 0.055); for (let i = 0; i < 8; i++) { const f = Math.PI * 0.72 + i * 0.49; const t = 1 - Math.abs(i - 3.5) / 4.6; q.m.branch(at(f), at(f + 0.49), 0.012 * t, 0.012 * t, GOLD, 4); } } },
  kasba_vezice: { roh: ({ m, x, z, dx, dz, y0, y1, low, first, last, c }) => {
    const [px, pz] = [x - dx * 0.03, z - dz * 0.03];
    m.box(px, pz, 0.17, 0.17, first ? low : y0, last ? y1 - 0.02 : y1, tint(c, 1.06));
    for (const t of [0.3, 0.62]) for (const [i, j] of [[1, 0], [0, 1]] as const) { const y = y0 + (y1 - y0) * t; const at = (u: number, h: number): V3 => [px + dx * i * 0.088 + j * u, y + h, pz + dz * j * 0.088 + i * u]; both(m, at(-0.05, 0), at(0.05, 0), at(0, 0.07), tint(c, 0.6)); both(m, at(-0.05, 0), at(0, -0.07), at(0.05, 0), tint(c, 0.6)); }
    if (!last) return;
    m.prism(px, pz, 4, 0.12, 0.098, y1 - 0.02, y1 + 0.3, () => tint(c, 1.06), Math.PI / 4);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { m.box(px + i * 0.052, pz + j * 0.052, 0.045, 0.045, y1 + 0.3, y1 + 0.36, tint(c, 1.1)); m.box(px + i * 0.056, pz + j * 0.056, 0.022, 0.022, y1 + 0.36, y1 + 0.4, tint(c, 1.1)); }
  } },
  ryte_pole: { pole: (q, u, v, r) => { const k = Math.min(0.085, r); q.p(u - k, u + k, v - 0.18, v + 0.18, tint(q.c, 0.74)); for (let i = 0; i < 3; i++) { const y = v - 0.115 + i * 0.115; q.poly([[u - k * 0.8, y], [u, y + 0.05], [u + k * 0.8, y], [u, y - 0.05]], tint(q.c, 1.2), 0.005); q.poly([[u - k * 0.36, y], [u, y + 0.023], [u + k * 0.36, y], [u, y - 0.023]], DARK, 0.009); } } },
  homole: { vrch: (q) => { const p = near(q, -0.05, 0, 0); turned(q.m, p[0], p[2], p[1] - 0.1, [[0.07, 0.072, 0.12, tint(q.c, 1.08)], [0.072, 0.06, 0.07, tint(q.c, 1.1)], [0.06, 0.032, 0.06, tint(q.c, 1.14)], [0.032, 0.006, 0.035, WHITE]], 9); } },
  zebrovana_basta: { roh: ({ m, x, z, dx, dz, y0, y1, low, first, last, c }) => { const [px, pz] = [x - dx * 0.03, z - dz * 0.03]; m.prism(px, pz, 16, 0.095, 0.095, first ? low : y0, y1 - (last ? 0.05 : 0), (i) => tint(c, i % 2 ? 1.18 : 0.78)); if (last) turned(m, px, pz, y1 - 0.06, [[0.11, 0.11, 0.03, WHITE], [0.1, 0.1, 0.16, tint(c, 1.1)], [0.112, 0.112, 0.03, TURQ], [0.095, 0.06, 0.06, TURQ], [0.06, 0.005, 0.05, TURQ]], 12); } },
  kuficky_pas: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.09); strip(q, u0, u1, a, b, TURQ); for (const y of [a, b - 0.008]) q.p(u0, u1, y, y + 0.008, LAPIS, 0.003); letters(q, u0 + 0.02, u1 - 0.02, a + 0.016, b - 0.016, WHITE, 0.045, 188); } },
  trojlist: { pole: (q, u, v, r) => { const k = Math.min(0.1, r); const shape = (g: number, c: THREE.Color, lift: number): void => { q.p(u - k * 0.62 * g, u + k * 0.62 * g, v - 0.16, v + 0.02, c, lift); for (const e of [-1, 1]) q.disc(u + e * k * 0.42, v + 0.03, k * 0.5 * g, c, lift, 10); q.disc(u, v + 0.03 + k * 0.6, k * 0.46 * g, c, lift, 10); }; shape(1.16, tint(q.c, 1.3), 0.002); shape(0.9, tint(q.c, 0.55), 0.006); q.star(u, v - 0.06, k * 0.36, k * 0.2, 8, TURQ, 0.01); } },
  lvi: { pole: (q, u, v, r, i) => {
    const e = (i % 2 ? -1 : 1) * Math.min(1, r / 0.12);
    const c = tint(q.c, 1.35);
    const at = (x: number, y: number): P2 => [u + x * e, v + y];
    q.p(u - Math.abs(e) * 0.125, u + Math.abs(e) * 0.125, v - 0.1, v + 0.1, tint(q.c, 0.78));
    q.poly([at(-0.085, -0.03), at(0.05, -0.035), at(0.06, 0.03), at(-0.07, 0.028)], c, 0.008);
    for (const x of [-0.075, -0.045, 0.02, 0.05]) q.l(at(x, -0.02), at(x + (x > 0 ? 0.012 : 0), -0.082), 0.009, c, 0.008);
    q.star(...at(0.07, 0.042), 0.045, 0.034, 9, tint(c, 0.82), 0.011); q.disc(...at(0.076, 0.04), 0.024, c, 0.015, 8); q.disc(...at(0.084, 0.048), 0.004, DARK, 0.018, 4);
    q.path([at(-0.08, 0.01), at(-0.108, 0.04), at(-0.09, 0.075)], 0.005, c, 0.008); q.disc(...at(-0.088, 0.078), 0.012, c, 0.01, 5);
  } },
  machikuli: { okno: (q, u, hw, _lo, hi) => { const w = hw + 0.035; const c = tint(q.c, 1.14); const y = hi + 0.04; q.b(u - w, u + w, y, y + 0.13, 0.1, c); q.b(u - w - 0.008, u + w + 0.008, y + 0.13, y + 0.15, 0.11, tint(q.c, 1.28)); for (const e of [-1, 1]) for (const [a, b, d] of [[-0.03, 0, 0.075], [-0.06, -0.03, 0.04]] as const) q.b(u + e * (w - 0.02) - 0.018, u + e * (w - 0.02) + 0.018, y + a, y + b, d, c); q.p(u - w * 0.55, u + w * 0.55, y - 0.004, y + 0.002, DARK, 0.05); for (const e of [-0.4, 0.4]) q.p(u + e * w - 0.008, u + e * w + 0.008, y + 0.045, y + 0.1, DARK, 0.103); } },
  retez: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.065, y1 - y0); const v = y1 - h / 2; q.row(u0, u1, 0.065, (u, i, w) => { if (i % 2) { q.b(u - w * 0.6, u + w * 0.6, v - h * 0.1, v + h * 0.1, 0.024, tint(q.c, 1.3)); return; } const [a, b] = [w * 0.62, h * 0.46]; q.path([[u - a, v], [u - a * 0.6, v + b], [u + a * 0.6, v + b], [u + a, v], [u + a * 0.6, v - b], [u - a * 0.6, v - b], [u - a, v]], h * 0.1, tint(q.c, 1.42), 0.012); }); } },

  // ------------------------------------------------------------ gotika
  draci_uponky: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.09); q.b(u0, u1, a, b, 0.01, tint(TIMBER, 0.9)); const pen = new Pen(q.m, q.s, q.c, q.seed, q.out + 0.01); waves(pen, u0 + 0.02, u1 - 0.02, a + 0.01, b - 0.01, 0.13, OAK, tint(OAK, 1.3), 0.0075); pen.row(u0, u1, 0.26, (u) => { pen.disc(u, (a + b) / 2, (b - a) * 0.16, RED, 0.011, 6); }); } },
  deskovy_obraz: { pole: (q, u, v, r) => {
    const k = Math.min(0.075, r);
    q.b(u - k, u + k, v - 0.11, v + 0.09, 0.014, TIMBER); q.p(u - k * 0.84, u + k * 0.84, v - 0.098, v + 0.078, GOLD, 0.016);
    q.poly([[u - k * 0.5, v - 0.098], [u + k * 0.5, v - 0.098], [u + k * 0.24, v + 0.01], [u - k * 0.24, v + 0.01]], SHIELDS[q.seed % 4]!, 0.019); q.disc(u, v + 0.032, 0.026, WHITE, 0.019, 8); q.disc(u, v + 0.03, 0.016, SKIN, 0.022, 7);
    for (const e of [-1, 1]) { const [a, b, d, f] = [q.at(u + e * (k + 0.03), v + 0.085, 0.075), q.at(u, v + 0.145, 0.075), q.at(u, v + 0.145, 0), q.at(u + e * (k + 0.03), v + 0.085, 0)]; if (e > 0) { q.m.quad(a, f, d, b, OAK); q.m.quad(b, d, f, a, TIMBER); } else { q.m.quad(f, a, b, d, OAK); q.m.quad(d, b, a, f, TIMBER); } }
  } },
  sloup_s_hlavou: { roh: ({ m, x, z, dx, dz, y0, y1, first, last }) => { m.prism(x, z, 9, 0.046, 0.046, y0, y1 - 0.02, () => OAK); if (first) turned(m, x, z, y0, [[0.066, 0.066, 0.05, TIMBER]], 9); if (!last) return; const y = y1 - 0.16; m.prism(x, z, 9, 0.06, 0.06, y - 0.06, y - 0.03, () => RED); m.blob(x + dx * 0.022, y + 0.03, z + dz * 0.022, 0.046, 0.062, 0.046, 0, 1, tint(OAK, 1.2), 1); for (const e of [-1, 1]) m.blob(x + dx * 0.058 + e * dz * 0.016 * dx * dz, y + 0.045, z + dz * 0.058 - e * 0.016 * dx * dz, 0.008, 0.008, 0.008, 0, 1, DARK, 0); m.branch([x + dx * 0.05, y, z + dz * 0.05], [x + dx * 0.045, y - 0.075, z + dz * 0.045], 0.026, 0.004, tint(OAK, 0.75), 4); } },
  malovany_andel: { pole: (q, u, v, r) => { const k = Math.min(0.11, r); q.p(u - k, u + k, v - 0.15, v + 0.14, TIMBER); q.p(u - k + 0.012, u + k - 0.012, v - 0.138, v + 0.128, WHITE, 0.003); for (const e of [-1, 1]) q.poly([[u, v + 0.02], [u + e * k * 0.8, v + 0.09], [u + e * k * 0.72, v - 0.06], [u + e * k * 0.3, v - 0.03]], OCHRE, 0.006); q.poly([[u - k * 0.45, v - 0.13], [u + k * 0.45, v - 0.13], [u + k * 0.16, v + 0.035], [u - k * 0.16, v + 0.035]], BLUE, 0.009); q.disc(u, v + 0.06, 0.032, GOLD, 0.009, 9); q.disc(u, v + 0.058, 0.02, SKIN, 0.012, 8); } },
  ctyrlisty: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.09); q.b(u0, u1, a, b, 0.01, TIMBER); q.row(u0, u1, 0.1, (u, i) => { const [v, k] = [(a + b) / 2, (b - a) * 0.19]; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) q.disc(u + x * k, v + y * k, k * 0.95, i % 2 ? RED : WHITE, 0.013, 7); q.disc(u, v, k * 0.5, GOLD, 0.016, 5); }); } },
  trojliste_prkno: { okno: (q, u, hw, lo) => { const w = hw + 0.02; q.b(u - w, u + w, lo - 0.13, lo - 0.022, 0.014, OAK); for (const e of [-0.5, 0.5]) { const x = u + e * w; const k = w * 0.2; q.p(x - k * 0.55, x + k * 0.55, lo - 0.12, lo - 0.075, DARK, 0.017); for (const [i, j] of [[-1, 0], [1, 0], [0, 1.1]] as const) q.disc(x + i * k * 0.8, lo - 0.072 + j * k * 0.9, k * 0.78, DARK, 0.017, 7); } } },
  rudkovy_pas: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.085); strip(q, u0, u1, a, b, col('#a5503a')); q.row(u0, u1, 0.1, (u) => { const [v, k] = [(a + b) / 2, (b - a) * 0.36]; q.p(u - 0.006, u + 0.006, v - k, v + k, WHITE, 0.004); q.p(u - k * 0.8, u + k * 0.8, v - 0.006, v + 0.006, WHITE, 0.004); }); } },
  nika_svetce: { pole: (q, u, v, r) => { const w = Math.min(0.14, r * 1.6); q.arch(u, w + 0.03, v - 0.14, v + 0.05, WHITE, 0); q.arch(u, w, v - 0.13, v + 0.05, BLUE, 0.004); q.b(u - w / 2 - 0.02, u + w / 2 + 0.02, v - 0.155, v - 0.135, 0.05, WHITE); q.figure(u, v - 0.135, 0.19, 0.022, SHIELDS[q.seed % 4]!); } },
  pilirek_s_krizem: { roh: ({ m, x, z, dx, dz, y0, y1, low, first }) => { if (!first) return; const [px, pz] = [x + dx * 0.012, z + dz * 0.012]; const t = y0 + (y1 - y0) * 0.62; m.box(px, pz, 0.15, 0.15, low, y0 + 0.1, WHITE); m.prism(px, pz, 4, 0.1, 0.086, y0 + 0.1, t, () => WHITE, Math.PI / 4); m.prism(px, pz, 4, 0.12, 0, t, t + 0.1, () => TERRA, Math.PI / 4); m.box(px, pz, 0.012, 0.012, t + 0.07, t + 0.19, GOLD); m.box(px, pz, 0.05, 0.05, t + 0.135, t + 0.147, GOLD); } },
  glazovana_mriz: { pole: (q, u, v, r) => { const c = col('#2f3b36'); const n = 4; for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const a = v - 0.17 + (i * 0.34) / n; q.l([u - e * r, a], [u + e * r, Math.min(v + 0.17, a + 0.17)], 0.0075, c); } for (const e of [-1, 1]) q.p(u + e * r - 0.005, u + e * r + 0.005, v - 0.17, v + 0.17, c, 0.005); } },
  protinane_oblouky: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.11, y1 - y0); q.p(u0, u1, y1 - h, y1, WHITE); const n = Math.max(2, Math.round((u1 - u0) / 0.07)); const w = (u1 - u0) / n; for (let i = 0; i + 1 < n; i++) { const a = u0 + i * w; const arc = Array.from({ length: 9 }, (_, j): P2 => { const t = j / 4 - 1; return [a + (1 + t) * w, y1 - h + h * 0.94 * (archAt('pointed', t) / archAt('pointed', 0))]; }); q.path(arc, 0.0065, tint(q.c, i % 2 ? 1.05 : 0.85), 0.006 + (i % 2) * 0.003); } } },
  glazovana_lizena: { roh: ({ m, x, z, dx, dz, y0, y1, first, last, c }) => { const n = 8; const top = last ? y1 - 0.14 : y1; const [px, pz] = [x - dx * 0.03, z - dz * 0.03]; for (let i = 0; i < n; i++) m.box(px, pz, 0.1, 0.1, y0 + ((top - y0) * i) / n, y0 + ((top - y0) * (i + 1)) / n, i % 2 ? col('#3f5d4a') : tint(c, 1.1)); if (first) m.box(px, pz, 0.13, 0.13, y0 - 0.03, y0 + 0.05, tint(c, 0.85)); if (last) { m.box(px, pz, 0.13, 0.13, top, top + 0.02, WHITE); m.prism(px, pz, 4, 0.085, 0, top + 0.02, top + 0.12, () => col('#3f5d4a'), Math.PI / 4); } } },
  baldachyn: { pole: (q, u, v) => { const s = tint(q.c, 1.25); const p = q.at(u, 0, 0.035); turned(q.m, p[0], p[2], v - 0.2, [[0.006, 0.045, 0.07, s], [0.052, 0.052, 0.014, s]], 6); q.figure(u, v - 0.116, 0.19, 0.035, tint(q.c, 1.38)); turned(q.m, p[0], p[2], v + 0.085, [[0.05, 0.056, 0.022, s], [0.056, 0.044, 0.012, s], [0.036, 0, 0.11, tint(q.c, 1.1)]], 6); for (let i = 0; i < 3; i++) { const e = (i - 1) * 0.036; q.rod([u + e, v + 0.1, 0.035 + (i === 1 ? 0.045 : 0.03)], [u + e, v + 0.15, 0.035 + (i === 1 ? 0.045 : 0.03)], 0.009, s, 0.001); } } },
  plamenkova_kruzba: { okno: (q, u, hw, lo) => { const w = hw + 0.025; const [a, b] = [lo - 0.145, lo - 0.025]; const c = tint(q.c, 1.32); q.p(u - w, u + w, a, b, tint(q.c, 0.62)); for (const x of [-1, 0, 1]) q.b(u + x * (w - 0.006) - 0.006, u + x * (w - 0.006) + 0.006, a, b, 0.016, c); for (const y of [a, b - 0.011]) q.b(u - w, u + w, y, y + 0.011, 0.016, c); for (const x of [-0.5, 0.5]) for (const e of [-1, 1]) q.path(Array.from({ length: 6 }, (_, i): P2 => { const t = i / 5; return [u + x * w + e * w * 0.36 * Math.sin(t * Math.PI) * (1 - t * 0.5) + w * 0.12 * Math.sin(t * TAU), a + 0.012 + (b - a - 0.024) * t]; }), 0.005, c, 0.008); } },
  svazkova_pripora: { roh: ({ m, x, z, dx, dz, y0, y1, first, last, c }) => { const s = tint(c, 1.22); for (const [i, j, r] of [[0.024, 0.024, 0.03], [0.026, -0.03, 0.021], [-0.03, 0.026, 0.021]] as const) { const [px, pz] = [x + dx * i, z + dz * j]; m.prism(px, pz, 8, r, r, y0, y1 - 0.03, () => s); if (last) turned(m, px, pz, y1 - 0.12, [[r, r * 1.7, 0.05, tint(s, 1.1)], [r * 1.8, r * 1.8, 0.03, s]], 8); else m.prism(px, pz, 8, r * 1.35, r * 1.35, y1 - 0.045, y1 - 0.02, () => tint(s, 1.1)); if (first) m.prism(px, pz, 8, r * 1.7, r * 1.4, y0, y0 + 0.05, () => s); } } },

  // ------------------------------------------------------------ islám
  zlaty_napis: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.09); q.b(u0, u1, a, b, 0.012, col('#2f4a3c')); const pen = new Pen(q.m, q.s, q.c, q.seed, q.out + 0.012); pen.p(u0, u1, a + 0.006, a + 0.011, GOLD, 0.002); pen.p(u0, u1, b - 0.011, b - 0.006, GOLD, 0.002); pen.row(u0 + 0.02, u1 - 0.02, 0.06, (u, i, w) => { const r = hash(q.seed, i, 189); const v = a + 0.024; pen.path(Array.from({ length: 5 }, (_, j): P2 => [u - w * 0.45 + (w * 0.9 * j) / 4, v + 0.009 * Math.sin((j / 4) * Math.PI * (r < 0.5 ? 1 : 2))]), 0.0042, GOLD, 0.003); if (r > 0.35) pen.l([u + w * 0.2, v], [u + w * 0.14, b - 0.02], 0.004, GOLD, 0.003); if (r < 0.7) pen.disc(u - w * 0.1, v + 0.026, 0.0045, GOLD, 0.003, 4); }); } },
  kundekari: { pole: (q, u, v, r) => { const k = Math.min(0.11, r); q.b(u - k, u + k, v - 0.15, v + 0.15, 0.012, TIMBER); q.p(u - k + 0.012, u + k - 0.012, v - 0.138, v + 0.138, OAK, 0.014); q.star(u, v, k * 0.82, k * 0.42, 10, tint(OAK, 1.35), 0.017); q.star(u, v, k * 0.42, k * 0.22, 10, TIMBER, 0.02, 0); q.disc(u, v, k * 0.13, BONE, 0.023, 8); for (const e of [-1, 1]) for (const y of [-1, 1]) { q.l([u + e * (k - 0.012), v + y * 0.06], [u + e * k * 0.3, v + y * 0.136], 0.004, BONE, 0.017); } } },
  lotosovy_sloup: { roh: ({ m, x, z, y0, y1, first, last }) => { const h = y1 - 0.02 - y0; const c = tint(OAK, 1.1); if (first) turned(m, x, z, y0, [[0.052, 0.052, 0.02, TIMBER], [0.028, 0.052, 0.03, c], [0.052, 0.026, 0.04, c]], 10); m.prism(x, z, 10, 0.03, 0.026, y0 + (first ? 0.09 : 0), y0 + h - (last ? 0.12 : 0), (i) => tint(c, i % 2 ? 1.1 : 0.88)); if (last) turned(m, x, z, y0 + h - 0.13, [[0.034, 0.034, 0.014, GOLD], [0.024, 0.062, 0.06, c], [0.062, 0.05, 0.016, GOLD], [0.07, 0.07, 0.035, TIMBER]], 8); else m.prism(x, z, 10, 0.042, 0.042, y0 + h - 0.02, y0 + h, () => TIMBER); } },
  cypris: { pole: (q, u, v, r) => { const k = Math.min(0.05, r * 0.6); const c = col('#3f6b4a'); q.poly([[u, v + 0.17], [u + k * 0.55, v + 0.07], [u + k, v - 0.03], [u + k * 0.7, v - 0.1], [u, v - 0.125], [u - k * 0.7, v - 0.1], [u - k, v - 0.03], [u - k * 0.55, v + 0.07]], c, 0.003); for (const y of [-0.06, -0.01, 0.04]) q.path([[u - k * 0.6, v + y], [u, v + y + 0.03], [u + k * 0.6, v + y]], 0.003, tint(c, 1.5), 0.006); q.p(u - 0.006, u + 0.006, v - 0.15, v - 0.12, TIMBER, 0.003); q.poly([[u - 0.03, v - 0.15], [u + 0.03, v - 0.15], [u + 0.02, v - 0.18], [u - 0.02, v - 0.18]], LAPIS, 0.005); } },
  tulipanovy_vlys: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.1); strip(q, u0, u1, a, b, WHITE); for (const y of [a, b - 0.01]) q.p(u0, u1, y, y + 0.01, LAPIS, 0.003); q.row(u0, u1, 0.085, (u, i) => { q.l([u, a + 0.012], [u, a + (b - a) * 0.55], 0.003, TURQ, 0.004); for (const e of [-1, 1]) q.poly([[u, a + 0.014], [u + e * 0.024, a + (b - a) * 0.5], [u + e * 0.008, a + (b - a) * 0.34]], TURQ, 0.004); flower(q, u, a + (b - a) * 0.66, (b - a) * 0.17, i % 2 ? LAPIS : RED, 0.007); }); } },
  pruhovany_sloupek: { roh: ({ m, x, z, y0, y1, last }) => { const n = 9; const h = y1 - 0.02 - y0; for (let i = 0; i < n; i++) m.prism(x, z, 8, 0.036, 0.036, y0 + (h * i) / n, y0 + (h * (i + 1)) / n, () => (i % 2 ? WHITE : TURQ)); if (last) turned(m, x, z, y1 - 0.09, [[0.05, 0.05, 0.016, GOLD], [0.04, 0.066, 0.05, RED]], 8); } },
  pstrosi_vejce: { roh: ({ m, x, z, dx, dz, y1, last, c }) => { if (!last) return; const [px, pz] = [x - dx * 0.05, z - dz * 0.05]; turned(m, px, pz, y1 - 0.04, [[0.07, 0.064, 0.14, c], [0.064, 0.02, 0.16, tint(c, 1.04)], [0.008, 0.008, 0.03, TIMBER]], 8); m.blob(px, y1 + 0.315, pz, 0.03, 0.042, 0.03, 0, 1, WHITE, 1); } },
  hvezda_z_kulu: { pole: (q, u, v, r) => { const k = Math.min(0.09, r); q.disc(u, v, k * 0.5, tint(q.c, 1.15), 0.004, 10); for (let i = 0; i < 8; i++) { const f = (i / 8) * TAU; const [x, y] = [Math.cos(f), Math.sin(f)]; q.rod([u + x * k * 0.3, v + y * k * 0.3, -0.01], [u + x * k, v + y * k, 0.07], 0.009, TIMBER, 0.008); } q.rod([u, v, -0.01], [u, v, 0.1], 0.012, TIMBER, 0.01); } },
  oble_niky: { pas: (q, u0, u1, y0, y1) => { const h = Math.min(0.085, y1 - y0); q.row(u0, u1, 0.085, (u, _i, w) => { q.arch(u, w * 0.74, y1 - h, y1 - h * 0.45, tint(q.c, 1.2), 0.002); q.arch(u, w * 0.5, y1 - h + 0.006, y1 - h * 0.48, tint(q.c, 0.5), 0.005); }); } },
  mukarnasovy_pas: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.095); const h = (b - a) / 2; for (const j of [0, 1]) { const y = a + j * h; q.b(u0, u1, y + h * 0.72, y + h, 0.018 + j * 0.022, WHITE); q.row(u0, u1, 0.06, (u, i, w) => { const x = u + (j ? w / 2 : 0); if (x + w * 0.4 > u1) return; q.m.branch(q.at(x, y, j * 0.018), q.at(x, y + h * 0.74, 0.008 + j * 0.022), 0.003, w * 0.4, (i + j) % 2 ? TURQ : tint(q.c, 1.3), 4); }); } } },
  samsa: { pole: (q, u, v, r) => { const k = Math.min(0.115, r); q.star(u, v, k, k * 0.74, 16, LAPIS, 0.002); q.disc(u, v, k * 0.72, WHITE, 0.005, 16); q.star(u, v, k * 0.66, k * 0.4, 12, TURQ, 0.008); q.disc(u, v, k * 0.34, GOLD, 0.011, 12); q.star(u, v, k * 0.28, k * 0.13, 6, LAPIS, 0.014); } },
  toceny_sloupek: { roh: ({ m, x, z, y0, y1, first, last }) => { const n = 12; const h = y1 - 0.02 - y0; for (let i = 0; i < n; i++) m.prism(x, z, 6, 0.04, 0.04, y0 + (h * i) / n, y0 + (h * (i + 1)) / n, (k) => (k % 2 ? TURQ : tint(LAPIS, 1.1)), i * 0.26); if (last) turned(m, x, z, y1 - 0.09, [[0.042, 0.066, 0.045, WHITE], [0.068, 0.068, 0.025, TURQ]], 8); if (first) turned(m, x, z, y0, [[0.066, 0.066, 0.04, WHITE]], 8); } },
  dvoubarevna_nika: { pole: (q, u, v, r) => { const w = Math.min(0.09, r * 0.75); q.p(u - w - 0.026, u + w + 0.026, v - 0.17, v + 0.01, tint(q.c, 1.2)); q.arch(u, w * 2, v - 0.16, v + 0.01, tint(q.c, 0.6), 0.004); q.voussoirs(u, v + 0.01, w, 0.034, 9, RED, WHITE, 1, 0.007); q.star(u, v - 0.03, w * 0.5, w * 0.3, 8, GOLD, 0.008); } },
  arabeska: { pas: (q, u0, u1, y0, y1) => { const [a, b] = slim(y0, y1, 0.095); strip(q, u0, u1, a, b, LAPIS); for (const y of [a, b - 0.007]) q.p(u0, u1, y, y + 0.007, GOLD, 0.003); waves(q, u0 + 0.01, u1 - 0.01, a + 0.014, b - 0.014, 0.12, GOLD, null, 0.005); q.row(u0, u1, 0.12, (u) => { for (const e of [-1, 1]) q.poly([[u + e * 0.03, (a + b) / 2], [u + e * 0.012, (a + b) / 2 + e * 0.02], [u - e * 0.006, (a + b) / 2 + e * 0.004]], tint(GOLD, 1.25), 0.008); }); } },
  dzali: { okno: (q, u, hw, lo) => { const w = hw + 0.02; const [a, b] = [lo - 0.14, lo - 0.022]; q.b(u - w, u + w, a, b, 0.012, WHITE); const n = Math.max(3, Math.round((2 * w) / 0.05)); for (let j = 0; j < 3; j++) for (let i = 0; i < n - (j % 2); i++) q.disc(u - w + ((i + 0.5 + (j % 2) / 2) * 2 * w) / n, a + ((j + 0.5) * (b - a)) / 3, 0.015, DARK, 0.015, 6, Math.PI / 6); } },
};

/** Nakreslí na zeď vybrané prvky. */
export function wallDetails(ids: readonly string[], w: DetailWall): void {
  const { m, s, c, seed, k, y0, y1 } = w;
  const q = new Pen(m, s, c, seed);
  for (const id of ids) {
    const d = DRAWS[id];
    if (!d) continue;
    const from = m.size;
    for (const [u, hw, lo, hi] of w.panes) d.okno?.(q, u, hw, lo, hi);
    if (d.pole) w.spots.forEach(([u, r], i) => { if (hash(seed, ...seedAt(s), k, i, 174) < 0.7) d.pole!(q, u, Math.min((y0 + w.b0) / 2 + 0.05, w.b0 - 0.17), Math.min(0.13, r), i); });
    if (d.pas && s.len > 0.2 && w.b1 - w.b0 > 0.02) d.pas(q, 0, s.len, w.b0, w.b1);
    if (d.pata && w.first) for (const [a, b] of w.gap ? [[0, w.gap[0]], [w.gap[1], s.len]] : [[0, s.len]]) if (b! - a! > 0.03) d.pata(q, a!, b!, y0);
    if (d.roh) for (const e of [0, 1] as const) {
      if (!w.corners[e]) continue;
      const p = spot(s, e ? s.len : 0, 0);
      const [n, t] = [spot({ ...s, a: [0, 0] }, 0, 0, 1), spot({ ...s, a: [0, 0] }, e ? 1 : -1, 0)];
      d.roh({ m, x: p[0], z: p[2], dx: Math.round(n[0] + t[0]), dz: Math.round(n[2] + t[2]), y0, y1, first: w.first, last: w.last, low: w.low, c, seed });
    }
    if (m.size > from) m.mark(`prvek:${id}`);
  }
}
/** Nakreslí vybrané prvky na vrcholy střechy. */
export function roofDetails(ids: readonly string[], m: MeshBuilder, peaks: readonly Omit<Peak, 'm' | 'i' | 'seed' | 'c' | 'flat'>[], seed: number, c: THREE.Color, flat: boolean): boolean {
  let any = false;
  for (const id of ids) {
    const d = DRAWS[id];
    if (!d?.vrch || peaks.length === 0) continue;
    const from = m.size;
    peaks.forEach((p, i) => d.vrch!({ ...p, m, i, seed, c, flat }));
    if (m.size > from) { m.mark(`prvek:${id}`); any = true; }
  }
  return any;
}
