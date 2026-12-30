import * as THREE from 'three';
import type { WaterStyle } from '../sim/crafts';
import { alt, barrel, crate, type Draw, IRON, type Pool, sack } from './clutterParts';
import { STONE, TILE, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, type V3, wood } from './meshBuilder';
import { FLAME } from './snow';

/** Lodě, kůly a mola. Hladina je v y = 0, loď leží podél osy x; stejné modely kreslí domy u vody i vybavení. */

const c = (hex: string): THREE.Color => new THREE.Color(hex);
const PLANK = wood('#8a6643');
const WET = wood('#54402c');
const CLOTH = c('#e9e0cb');
const WHITE = c('#efece2');
const TAN = c('#a8532f');
const SAND = c('#cdb184');
export const PAINT = ['#b8372f', '#2f5a94', '#2f7a58'].map(c);
const GOLD = c('#d8b04a');

interface Hull { half: number; beam: number; /** Výška boku uprostřed a o kolik stoupá ke koncům. */ side: number; rise: number; /** Jak plné jsou konce: 2 = špičaté, 8 = skoro hranaté. */ full: number; color: THREE.Color; rim: THREE.Color; /** Zakončení místo špičky rovnou deskou. */ blunt?: number }
function hull(m: MeshBuilder, h: Hull): void {
  const n = 12;
  const at = (i: number): { x: number; b: number; y: number } => { const t = (i / n) * 2 - 1; return { x: t * h.half, b: h.beam * Math.max(h.blunt ?? 0.12, (1 - Math.abs(t) ** h.full) ** 0.5), y: h.side + h.rise * Math.abs(t) ** 3 }; };
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)];
    for (const k of [-1, 1]) {
      const a: V3[] = [[p.x * 0.96, -0.06 + p.y * 0.25, k * p.b * 0.6], [q.x * 0.96, -0.06 + q.y * 0.25, k * q.b * 0.6], [q.x, q.y, k * q.b], [p.x, p.y, k * p.b]];
      m.quad(a[0]!, a[1]!, a[2]!, a[3]!, h.color);
      m.quad(a[3]!, a[2]!, a[1]!, a[0]!, tint(h.color, 1.3));
      m.branch([p.x, p.y, k * p.b], [q.x, q.y, k * q.b], 0.009, 0.009, h.rim, 4);
    }
    m.quad([p.x, 0.012 + p.y * 0.15, p.b * 0.75], [q.x, 0.012 + q.y * 0.15, q.b * 0.75], [q.x, 0.012 + q.y * 0.15, -q.b * 0.75], [p.x, 0.012 + p.y * 0.15, -p.b * 0.75], tint(PLANK, 0.8 + 0.1 * (i % 2)));
  }
  for (const i of [0, n]) { const p = at(i); m.box(p.x * 0.985, 0, 0.02, p.b * 2, -0.03, p.y, h.color); }
}

/** Člunek pro dva; upside = leží na břehu dnem vzhůru. */
export function smallBoat(m: MeshBuilder, seed: number, upside = false): void {
  const paint = [c('#8a5a34'), c('#4d6f7d'), c('#8c3f33'), c('#5d7447')][seed % 4]!;
  if (upside) {
    const n = 10;
    const ring = (i: number): V3[] => { const t = (i / n) * 2 - 1; const b = 0.1 * Math.max(0.1, Math.sqrt(1 - Math.abs(t) ** 3)); return [[t * 0.33, 0.04, b], [t * 0.31, 0.125, b * 0.6], [t * 0.31, 0.125, -b * 0.6], [t * 0.33, 0.04, -b]]; };
    for (let i = 0; i < n; i++) { const [p, q] = [ring(i), ring(i + 1)]; for (let k = 0; k < 3; k++) m.quad(p[k]!, q[k]!, q[k + 1]!, p[k + 1]!, tint(paint, k === 1 ? 1.1 : 0.9 + 0.08 * (i % 2))); }
    m.box(0, 0, 0.6, 0.014, 0.12, 0.14, tint(paint, 0.7));
    return;
  }
  hull(m, { half: 0.32, beam: 0.09, side: 0.065, rise: 0.045, full: 3, color: paint, rim: tint(paint, 1.35) });
  for (const x of [-0.17, 0.2]) m.box(x, 0, 0.045, 0.14, 0.045, 0.058, PLANK);
  for (const k of [-1, 1]) m.branch([-0.2, 0.075, k * 0.035], [0.17, 0.08, k * 0.045], 0.006, 0.009, tint(PLANK, 1.3), 4);
}

export function gondola(m: MeshBuilder): void {
  hull(m, { half: 0.5, beam: 0.07, side: 0.05, rise: 0.12, full: 4, color: c('#23262b'), rim: c('#3a3d42') });
  // Železný hřeben na přídi, stočená záď, sedátko a veslo.
  const steel = c('#c9ced2');
  m.box(0.505, 0, 0.018, 0.012, 0.13, 0.28, steel);
  for (let i = 0; i < 4; i++) m.box(0.522, 0, 0.03, 0.01, 0.15 + i * 0.026, 0.163 + i * 0.026, steel);
  m.branch([-0.49, 0.16, 0], [-0.53, 0.25, 0], 0.012, 0.006, c('#23262b'));
  m.box(-0.08, 0, 0.1, 0.09, 0.02, 0.07, c('#9c2f35'));
  m.box(-0.135, 0, 0.015, 0.09, 0.02, 0.13, c('#9c2f35'));
  m.branch([-0.4, 0.2, 0.06], [0.05, 0.03, 0.15], 0.007, 0.01, PLANK);
}
/** Široký severský nákladní člun s postranními ploutvemi, sbalenou plachtou a nákladem. */
export function barge(m: MeshBuilder, seed = 1): void {
  const paint = [c('#2f5d4a'), c('#37506e'), c('#7a3a2c')][seed % 3]!;
  hull(m, { half: 0.48, beam: 0.15, side: 0.1, rise: 0.05, full: 7, color: c('#4a3527'), rim: paint, blunt: 0.42 });
  for (const k of [-1, 1]) {
    // Ploutev zvednutá nad vodou.
    m.prism(-0.02, k * 0.168, 7, 0.008, 0.008, 0.05, 0.12, () => IRON);
    const f = (t: number): [number, number] => [-0.1 - Math.cos(t) * 0.11 + 0.05, 0.075 + Math.sin(t) * 0.05];
    for (let i = 0; i < 8; i++) { const [p, q] = [f((i / 8) * Math.PI * 2), f(((i + 1) / 8) * Math.PI * 2)]; const o: V3 = [-0.05, 0.075, k * 0.17]; const t: [V3, V3] = [[p[0], p[1], k * 0.17], [q[0], q[1], k * 0.17]]; m.tri(o, t[0], t[1], WHITE); m.tri(o, t[1], t[0], WHITE); }
  }
  // Kajuta na zádi, stěžeň s vratipněm a hnědou plachtou.
  m.box(-0.3, 0, 0.17, 0.17, 0.03, 0.17, tint(PLANK, 1.1));
  m.box(-0.3, 0, 0.2, 0.2, 0.17, 0.19, paint);
  m.branch([0.13, 0.02, 0], [0.13, 0.86, 0], 0.014, 0.008, TIMBER);
  m.branch([0.13, 0.26, 0], [-0.42, 0.33, 0], 0.01, 0.008, TIMBER);
  m.branch([0.11, 0.29, 0], [-0.38, 0.36, 0], 0.026, 0.02, TAN, 6);
  m.branch([0.13, 0.84, 0], [0.47, 0.15, 0], 0.003, 0.003, c('#c9b083'), 3);
  m.branch([0.13, 0.84, 0], [-0.42, 0.33, 0], 0.003, 0.003, c('#c9b083'), 3);
  m.quad([0.13, 0.8, 0.001], [0.03, 0.81, 0.001], [0.03, 0.86, 0.001], [0.13, 0.855, 0.001], PAINT[seed % 3]!);
  m.quad([0.13, 0.855, -0.001], [0.03, 0.86, -0.001], [0.03, 0.81, -0.001], [0.13, 0.8, -0.001], PAINT[seed % 3]!);
  barrel(m, 0.27, 0.05, 0.03, 0.045, 0.1);
  barrel(m, 0.27, -0.06, 0.03, 0.045, 0.1);
  crate(m, 0.02, -0.05, 0.03, 0.09, 0.09, 0.2);
  sack(m, 0.0, 0.07, 0.03, 0.045, seed);
}
export function felucca(m: MeshBuilder): void {
  hull(m, { half: 0.42, beam: 0.1, side: 0.055, rise: 0.08, full: 3.5, color: c('#8f5d35'), rim: c('#3f8f8c') });
  m.branch([0.06, 0.01, 0], [0.09, 0.52, 0], 0.012, 0.009, TIMBER);
  m.branch([0.3, 0.2, 0.01], [-0.2, 0.62, 0.01], 0.008, 0.006, TIMBER);
  m.branch([0.26, 0.22, 0.012], [-0.16, 0.57, 0.012], 0.02, 0.016, CLOTH, 5);
  for (const x of [-0.2, 0.2]) m.box(x, 0, 0.05, 0.17, 0.05, 0.065, PLANK);
}
export function rowboat(m: MeshBuilder): void {
  hull(m, { half: 0.34, beam: 0.095, side: 0.06, rise: 0.05, full: 3, color: c('#7a5a3c'), rim: c('#a5835a') });
  for (const x of [-0.17, 0, 0.16]) m.box(x, 0, 0.055, 0.16, 0.045, 0.058, PLANK);
  for (const k of [-1, 1]) { m.branch([-0.16, 0.07, k * 0.03], [0.17, 0.075, k * 0.07], 0.006, 0.006, tint(PLANK, 1.3), 4); m.box(0.2, k * 0.075, 0.07, 0.03, 0.068, 0.076, tint(PLANK, 1.3)); }
}
/** Pramice: nízká hranatá loďka s plochým dnem a bidlem. */
export function punt(m: MeshBuilder): void {
  hull(m, { half: 0.29, beam: 0.09, side: 0.045, rise: 0.045, full: 14, color: c('#6b5038'), rim: c('#8f7350'), blunt: 0.72 });
  for (const x of [-0.13, 0.12]) m.box(x, 0, 0.05, 0.16, 0.035, 0.047, PLANK);
  m.branch([-0.36, 0.09, 0.05], [0.3, 0.06, 0.02], 0.006, 0.006, tint(PLANK, 1.25), 4);
  barrel(m, 0.0, -0.035, 0.012, 0.028, 0.05);
}
export function boatOf(style: WaterStyle, seed: number): MeshBuilder {
  const m = new MeshBuilder();
  if (style === 'benatky') gondola(m); else if (style === 'sever') barge(m, seed); else if (style === 'arab') felucca(m); else rowboat(m);
  return m;
}

/** Kůl k uvázání: v Benátkách pruhovaný se zlatou koulí, na severu silný s bílou hlavou, jinde obyčejný. */
export function mooring(m: MeshBuilder, x: number, z: number, foot: number, y: number, style: WaterStyle, seed: number): void {
  if (style === 'benatky') {
    const paint = PAINT[seed % 3]!;
    m.prism(x, z, 6, 0.02, 0.02, foot, y, () => WET);
    for (let i = 0; i < 6; i++) m.prism(x, z, 6, 0.02, 0.02, y + i * 0.075, y + (i + 1) * 0.075, () => (i % 2 ? CLOTH : paint));
    m.blob(x, y + 0.47, z, 0.027, 0.027, 0.027, 0, 1, GOLD, 0);
    return;
  }
  const north = style === 'sever';
  const [r, h] = north ? [0.034, 0.2] : [0.02, 0.22];
  m.prism(x, z, 7, r, r, foot, y + h, (i) => alt(north ? c('#3b3029') : WET, i));
  if (north) { m.prism(x, z, 7, r * 1.15, r * 1.15, y + h - 0.05, y + h, () => WHITE); m.branch([x - 0.06, y + h * 0.55, z], [x + 0.06, y + h * 0.55, z], 0.009, 0.009, IRON); } else m.prism(x, z, 6, r * 1.2, r * 1.2, y + h * 0.6, y + h * 0.7, () => c('#c9b083'));
}

/** Bod na straně d (pořadí SIDES): o od středu ven, u podél. */
const at = (d: number, o: number, u: number, y: number): V3 => (d === 0 ? [o, y, u] : d === 1 ? [-u, y, o] : d === 2 ? [-o, y, -u] : [u, y, -o]);
const ALONE: Pool = { joins: [false, false, false, false], corners: [false, false, false, false], center: { x: 0, z: 0, size: 1 } };
/** Molo na jeden čtverec; sousední navazují a k břehu vede lávka. */
function pier(m: MeshBuilder, p: Pool, stone: boolean, seed: number): void {
  const edge = (d: number): number => (p.joins[d] || p.bank === d ? 0.5 : 0.38);
  const [x0, x1, z0, z1] = [-edge(2), edge(0), -edge(3), edge(1)];
  const y = stone ? 0.12 : 0.09;
  if (stone) {
    m.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, -0.95, y - 0.02, SAND);
    m.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + (p.joins[0] || p.joins[2] ? 0 : 0.03), z1 - z0 + (p.joins[1] || p.joins[3] ? 0 : 0.03), y - 0.02, y, tint(SAND, 1.12));
  } else {
    // Prkna leží napříč delším směrem.
    const long = (p.joins[0] || p.joins[2] || p.bank === 0 || p.bank === 2) && !(p.joins[1] || p.joins[3]);
    const n = 13;
    for (let i = 0; i < n; i++) {
      const col = tint(PLANK, 0.85 + 0.25 * hash(seed, i));
      if (long) { const w = (x1 - x0) / n; m.box(x0 + (i + 0.5) * w, (z0 + z1) / 2, w - 0.006, z1 - z0, y - 0.022, y, col); } else { const w = (z1 - z0) / n; m.box((x0 + x1) / 2, z0 + (i + 0.5) * w, x1 - x0, w - 0.006, y - 0.022, y, col); }
    }
    for (const x of [x0 + 0.05, x1 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) m.prism(x, z, 6, 0.024, 0.024, -0.95, y + 0.03, (i) => alt(WET, i));
  }
  for (let d = 0; d < 4; d++) {
    if (p.bank === d) {
      // Lávka na břeh.
      const w = 0.2;
      const q = (o: number, u: number, h: number): V3 => at(d, o, u, h);
      m.quad(q(0.5, w, y), q(1.02, w, y + 0.09), q(1.02, -w, y + 0.09), q(0.5, -w, y), stone ? tint(SAND, 1.1) : tint(PLANK, 1.05));
      m.quad(q(0.5, -w, y - 0.03), q(1.02, -w, y + 0.06), q(1.02, w, y + 0.06), q(0.5, w, y - 0.03), WET);
      for (const k of [-1, 1]) { const [a, b]: [V3, V3] = [q(0.5, k * w, y - 0.012), q(1.02, k * w, y + 0.078)]; m.branch(a, b, 0.016, 0.016, stone ? SAND : TIMBER); }
      continue;
    }
    if (p.joins[d]) continue;
    // Na volném nároží stojí uvazovací kůl, u kamenného mola sloupek s kachlem.
    if (!p.joins[(d + 1) % 4] && p.bank !== (d + 1) % 4) {
      const [x, , z] = at(d, 0.36, 0.36, 0);
      if (stone) { m.box(x, z, 0.09, 0.09, 0, y + 0.13, SAND); m.box(x, z, 0.105, 0.105, y + 0.13, y + 0.16, TILE); if (d === 0) m.prism(x, z, 6, 0.018, 0.026, y + 0.17, y + 0.23, () => FLAME); } else mooring(m, x, z, -0.9, y - 0.06, 'prosty', seed);
    }
    if (stone) for (const u of [-0.22, 0, 0.22]) { const [a, b, e, f] = [at(d, edge(d) + 0.002, u + 0.05, 0.02), at(d, edge(d) + 0.002, u - 0.05, 0.02), at(d, edge(d) + 0.002, u - 0.05, 0.09), at(d, edge(d) + 0.002, u + 0.05, 0.09)]; m.quad(a, b, e, f, TILE); }
  }
}

/** Koželužská lávka: káď a namočené kůže přes bidlo. */
function tannery(m: MeshBuilder, seed: number): void {
  for (let i = 0; i < 10; i++) m.box(0, -0.27 + i * 0.06, 0.62, 0.054, 0.065, 0.088, tint(PLANK, 0.85 + 0.25 * hash(seed, i)));
  for (const x of [-0.27, 0.27]) for (const z of [-0.25, 0.25]) m.prism(x, z, 6, 0.022, 0.022, -0.95, 0.07, () => WET);
  m.prism(-0.15, 0.1, 9, 0.085, 0.095, 0.088, 0.23, (i) => alt(PLANK, i), 0, false);
  m.prism(-0.15, 0.1, 9, 0.09, 0.09, 0.19, 0.21, () => c('#6b4a2c'));
  for (const x of [-0.05, 0.27]) m.box(x, -0.17, 0.024, 0.024, 0.088, 0.42, TIMBER);
  m.branch([-0.08, 0.41, -0.17], [0.3, 0.41, -0.17], 0.012, 0.012, TIMBER);
  for (const [i, x] of [0.02, 0.13, 0.22].entries()) m.box(x, -0.17, 0.085, 0.034, 0.16 + 0.03 * i, 0.425, tint(c('#c79a6b'), 0.85 + 0.15 * i));
}

/** Otočný nábřežní jeřáb: sloup, rameno, rumpál, hák a náklad. */
function crane(m: MeshBuilder, seed: number): void {
  m.box(0, 0, 0.42, 0.42, -0.12, 0.06, STONE);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) m.branch([x * 0.19, 0.05, z * 0.19], [x * 0.03, 0.42, z * 0.03], 0.02, 0.018, TIMBER);
  m.branch([0, 0.05, 0], [0, 1.16, 0], 0.036, 0.028, tint(TIMBER, 1.15), 6);
  m.branch([0.0, 0.62, 0], [0, 0.98, 0.38], 0.018, 0.016, TIMBER);
  m.branch([0, 1.1, -0.2], [0, 1.02, 0.48], 0.024, 0.018, tint(TIMBER, 1.15));
  m.branch([0, 1.18, 0], [0, 1.03, 0.45], 0.004, 0.004, IRON, 3);
  // Rumpál s klikami.
  m.branch([-0.13, 0.34, -0.1], [0.13, 0.34, -0.1], 0.036, 0.036, PLANK, 8);
  for (const k of [-1, 1]) { m.box(k * 0.1, -0.1, 0.02, 0.03, 0.05, 0.4, TIMBER); for (const [y, z] of [[0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09]] as const) m.branch([k * 0.14, 0.34, -0.1], [k * 0.14, 0.34 + y, -0.1 + z], 0.008, 0.008, PLANK, 4); }
  const rope = c('#c9b083');
  m.branch([0, 0.37, -0.1], [0, 1.1, -0.17], 0.004, 0.004, rope, 3);
  m.branch([0, 1.0, 0.46], [0, 0.44, 0.46], 0.004, 0.004, rope, 3);
  m.branch([0, 0.45, 0.46], [0, 0.41, 0.46], 0.008, 0.008, IRON, 4);
  if (seed % 2) { m.box(0, 0.42, 0.14, 0.14, 0.24, 0.36, PLANK); for (const k of [-1, 1]) m.branch([k * 0.06, 0.36, 0.44], [0, 0.41, 0.46], 0.004, 0.004, rope, 3); } else barrel(m, 0, 0.43, 0.24, 0.06, 0.15);
}

export const BOATS: Record<string, Draw> = {
  gondola: (m) => gondola(m),
  clun: (m, o) => barge(m, o.seed),
  plachetnice: (m) => felucca(m),
  veslice: (m) => rowboat(m),
  pramice: (m) => punt(m),
  kuly_pruhovane(m, o) { for (const [i, [x, z]] of ([[-0.2, 0.05], [0.02, -0.14], [0.2, 0.1]] as const).entries()) mooring(m, x, z, -0.95, -0.02 + 0.05 * i, 'benatky', o.seed + i); },
  kuly(m, o) { for (const [x, z] of [[-0.16, 0.06], [0.15, -0.06]] as const) mooring(m, x, z, -0.95, 0, 'sever', o.seed); },
  molo_prkna: (m, o) => pier(m, o.pool ?? ALONE, false, o.seed),
  molo_kamen: (m, o) => pier(m, o.pool ?? ALONE, true, o.seed),
  lavka_kozeluh: (m, o) => tannery(m, o.seed),
  jerab: (m, o) => crane(m, o.seed),
};
