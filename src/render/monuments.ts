import * as THREE from 'three';
import { FRAME, STONE, TIMBER, tint } from './houseParts';
import { alt, c, type Draw, IRON, log, PALE, STRAW, WOOD } from './clutterParts';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';

/** Sochy, krucifixy, morové sloupy, milíře a sušáky na seno. */

const GOLD = c('#e2b64a');
const SAND = c('#cdb88f');
const SKIN = c('#d9b48c');
const SOIL = c('#4a4038');
const SMOKE = c('#c9c6c2');

/** Postava v dlouhém rouchu vysoká h; ruce sahají do stran podle arms, nahoru podle up. */
function figure(m: MeshBuilder, x: number, y: number, z: number, h: number, col: THREE.Color, arms: [number, number][] = [[-0.12, 0.42], [0.12, 0.42]]): void {
  m.prism(x, z, 7, h * 0.17, h * 0.1, y, y + h * 0.55, (i) => alt(col, i, 0.06), 0, false);
  m.prism(x, z, 7, h * 0.1, h * 0.14, y + h * 0.55, y + h * 0.76, (i) => alt(col, i, 0.05), 0, true);
  m.blob(x, y + h * 0.89, z + h * 0.01, h * 0.075, h * 0.095, h * 0.08, 0, 1, tint(col, 1.08), 0);
  for (const [side, high] of arms) {
    const s = Math.sign(side) || 1;
    m.branch([x + s * h * 0.12, y + h * 0.73, z], [x + side * h, y + h * high, z + h * 0.13], h * 0.04, h * 0.028, tint(col, 0.95), 5);
  }
}
/** Tělo na kříži; střed břevna je ve výšce y. */
function corpus(m: MeshBuilder, y: number, z: number, h: number, col: THREE.Color): void {
  for (const s of [-1, 1]) {
    m.branch([s * h * 0.07, y - h * 0.08, z], [s * h * 0.42, y + h * 0.02, z], h * 0.035, h * 0.025, col, 4);
    m.branch([s * h * 0.05, y - h * 0.42, z], [s * h * 0.015, y - h * 0.88, z + h * 0.02], h * 0.042, h * 0.028, col, 4);
  }
  m.prism(0, z, 6, h * 0.06, h * 0.1, y - h * 0.45, y - h * 0.06, (i) => alt(col, i, 0.05));
  m.prism(0, z, 6, h * 0.09, h * 0.075, y - h * 0.52, y - h * 0.38, () => tint(FRAME, 1.05));
  m.blob(h * 0.02, y + h * 0.05, z + h * 0.02, h * 0.06, h * 0.08, h * 0.065, 0, 1, tint(col, 0.95), 0);
}
function cross(m: MeshBuilder, y0: number, y1: number, bar: number, w: number, t: number, col: THREE.Color): void {
  m.box(0, 0, t, t, y0, y1, col);
  m.box(0, 0, w, t * 0.98, bar - t / 2, bar + t / 2, tint(col, 1.05));
}
function steps(m: MeshBuilder, r: number, n: number, h: number, sides: number, col = STONE): number {
  const turn = sides === 4 ? Math.PI / 4 : Math.PI / sides;
  for (let i = 0; i < n; i++) m.prism(0, 0, sides, r * (1 - i * 0.17), r * (1 - i * 0.17), i === 0 ? -0.12 : i * h, (i + 1) * h, (k) => alt(tint(col, 0.94 + i * 0.04), k, 0.04), turn);
  return n * h;
}
/** Podstavec s římsou; vrátí výšku, kde stojí socha. */
function plinth(m: MeshBuilder, y: number, w: number, h: number, col = STONE): number {
  m.box(0, 0, w * 1.15, w * 1.15, y, y + h * 0.16, tint(col, 0.95));
  m.box(0, 0, w * 0.86, w * 0.86, y + h * 0.16, y + h * 0.86, col);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) m.box(dx * w * 0.432, dz * w * 0.432, dx ? 0.006 : w * 0.56, dz ? 0.006 : w * 0.56, y + h * 0.28, y + h * 0.74, tint(col, 0.84));
  m.box(0, 0, w * 1.12, w * 1.12, y + h * 0.86, y + h, tint(col, 1.08));
  return y + h;
}
/** Kupa oblaků kolem sloupu. */
const clouds = (m: MeshBuilder, y: number, r: number, n: number, seed: number, col: THREE.Color): void => { for (let i = 0; i < n; i++) { const f = (i / n) * Math.PI * 2 + seed; m.blob(Math.cos(f) * r, y + 0.02 * Math.sin(i * 2.4), Math.sin(f) * r, r * 0.62, r * 0.5, r * 0.62, 0.12, i + seed, col, 0); } };
/** Zlatá svatozář s paprsky v rovině xy. */
function halo(m: MeshBuilder, x: number, y: number, z: number, r: number, n = 10): void {
  for (let i = 0; i < n; i++) {
    const f = (i / n) * Math.PI * 2;
    m.branch([x + Math.cos(f) * r * 0.5, y + Math.sin(f) * r * 0.5, z], [x + Math.cos(f) * r * (i % 2 ? 1 : 1.35), y + Math.sin(f) * r * (i % 2 ? 1 : 1.35), z], r * 0.09, r * 0.03, GOLD, 3);
  }
}
/** Čtyři tyče jehlanu nebo plochy sena položené přes bidla. */
function hayWall(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, seed: number): void {
  const n = 7;
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
    const [u, v] = [(i + 0.5) / n, (j + 0.5) / 3];
    m.blob(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z0 + (z1 - z0) * v, ((x1 - x0) / n) * 0.68, ((y1 - y0) / 3) * 0.6, 0.05, 0.3, seed + i + j * 9, tint(STRAW, 0.8 + 0.3 * hash(seed, i, j)), 0);
  }
}

export const MONUMENTS: Record<string, Draw> = {
  // ------------------------------------------------ hospodářství
  milir(m, o) {
    // Kopule z polen zakrytá drnem a hlínou; nahoře a u paty prosvítá kouř.
    m.prism(0, 0, 12, 0.47, 0.44, -0.12, 0.06, (i) => tint(SOIL, 0.9 + 0.3 * hash(i, o.seed)));
    m.prism(0, 0, 12, 0.43, 0.33, 0.05, 0.3, (i) => tint(i % 3 ? SOIL : c('#5d6a3c'), 0.9 + 0.25 * hash(i, o.seed, 1)), 0.1);
    m.prism(0, 0, 12, 0.33, 0.12, 0.3, 0.48, (i) => tint(i % 4 ? SOIL : c('#5d6a3c'), 0.95 + 0.25 * hash(i, o.seed, 2)), 0.1);
    m.prism(0, 0, 8, 0.12, 0.1, 0.48, 0.5, () => c('#2a2320'));
    m.prism(0, 0, 6, 0.06, 0.05, 0.495, 0.505, () => c('#d8662c'));
    for (let i = 0; i < 9; i++) { const f = (i / 9) * Math.PI * 2 + 0.2; m.branch([Math.cos(f) * 0.36, 0.05, Math.sin(f) * 0.36], [Math.cos(f) * 0.465, 0.03, Math.sin(f) * 0.465], 0.022, 0.022, tint(WOOD, 0.75), 5); }
    for (let i = 0; i < 4; i++) m.blob(0.02 * i + 0.03 * Math.sin(i * 2), 0.6 + i * 0.12, 0.02 * i, 0.05 + i * 0.02, 0.055, 0.05 + i * 0.018, 0.25, i + o.seed, SMOKE, 0);
    m.branch([0.3, -0.02, 0.33], [0.2, 0.52, 0.24], 0.013, 0.013, PALE, 4);
    m.branch([0.42, -0.02, 0.22], [0.32, 0.5, 0.14], 0.013, 0.013, PALE, 4);
    for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.17; const at = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; m.branch(at([0.3, -0.02, 0.33], [0.2, 0.52, 0.24]), at([0.42, -0.02, 0.22], [0.32, 0.5, 0.14]), 0.009, 0.009, WOOD, 3); }
  },
  milir_otevreny(m, o) {
    m.prism(0, 0, 12, 0.46, 0.45, -0.1, 0.02, () => SOIL);
    m.branch([0, 0, 0], [0, 0.66, 0], 0.018, 0.014, TIMBER, 5);
    for (const [r, n, h, y] of [[0.36, 24, 0.27, 0], [0.24, 17, 0.27, 0.01], [0.2, 15, 0.24, 0.25], [0.1, 9, 0.24, 0.26]] as const) for (let i = 0; i < n; i++) {
      const f = (i / n) * Math.PI * 2 + r;
      if (r === 0.36 && i > 16) continue; // vepředu ještě chybí polena, je vidět dovnitř
      m.branch([Math.cos(f) * r, y, Math.sin(f) * r], [Math.cos(f) * r * 0.78, y + h, Math.sin(f) * r * 0.78], 0.032, 0.028, tint(i % 3 ? WOOD : PALE, 0.8 + 0.35 * hash(o.seed, i, r)), 5);
    }
    for (let i = 0; i < 6; i++) log(m, [0.24, 0.03 + (i > 2 ? 0.05 : 0), -0.36 + (i % 3) * 0.055], [0.45, 0.03 + (i > 2 ? 0.05 : 0), -0.24 + (i % 3) * 0.055], 0.026, i % 2 ? PALE : WOOD);
  },
  susak_sena(m, o) {
    // Dvě šikmé stěny z tyčí opřené o hřeben, přes bidla visí seno.
    for (const x of [-0.42, 0, 0.42]) for (const s of [-1, 1]) m.branch([x, -0.1, s * 0.26], [x, 0.64, s * -0.025], 0.016, 0.013, TIMBER, 5);
    log(m, [-0.5, 0.6, 0], [0.5, 0.6, 0], 0.015, WOOD, 5);
    for (const s of [-1, 1]) for (const y of [0.16, 0.36]) log(m, [-0.48, y, s * (0.25 - y * 0.38)], [0.48, y, s * (0.25 - y * 0.38)], 0.011, WOOD, 4);
    for (const s of [-1, 1]) hayWall(m, -0.4, 0.4, 0.13, 0.58, s * 0.23, s * 0.06, o.seed + s);
  },
  susak_strecha(m, o) {
    for (const x of [-0.42, 0, 0.42]) { m.box(x, 0, 0.045, 0.045, -0.15, 0.8, TIMBER); for (const s of [-1, 1]) m.branch([x, 0.62, 0], [x, 0.76, s * 0.18], 0.012, 0.012, TIMBER, 4); }
    for (const y of [0.16, 0.32, 0.48, 0.63]) log(m, [-0.48, y, 0.03], [0.48, y, 0.03], 0.012, WOOD, 4);
    hayWall(m, -0.4, 0.4, 0.12, 0.62, 0.06, 0.05, o.seed);
    hayWall(m, -0.4, 0.4, 0.12, 0.62, -0.05, -0.04, o.seed + 40);
    const [e, r] = [0.74, 0.96];
    for (let i = 0; i < 6; i++) {
      const [a, b] = [-0.52 + i * 0.1734, -0.52 + (i + 1) * 0.1734];
      const col = tint(c('#8d6a48'), 0.88 + 0.25 * hash(i, 3));
      m.quad([a, e, 0.27], [b, e, 0.27], [b, r, 0], [a, r, 0], col);
      m.quad([b, e, -0.27], [a, e, -0.27], [a, r, 0], [b, r, 0], tint(col, 0.9));
      m.quad([b, e - 0.012, 0.27], [a, e - 0.012, 0.27], [a, r - 0.012, 0], [b, r - 0.012, 0], tint(col, 0.6));
      m.quad([a, e - 0.012, -0.27], [b, e - 0.012, -0.27], [b, r - 0.012, 0], [a, r - 0.012, 0], tint(col, 0.6));
    }
  },
  // ------------------------------------------------ kříže
  krucifix(m) {
    m.box(0, 0, 0.16, 0.16, -0.12, 0.05, tint(STONE, 0.9));
    cross(m, 0, 0.98, 0.76, 0.44, 0.05, TIMBER);
    corpus(m, 0.76, 0.045, 0.4, SKIN);
    // Stříška ze dvou prken a záda, ať na tělo neprší.
    for (const s of [-1, 1]) {
      const [a, b, d, e]: V3[] = [[0, 1.04, 0.13], [0, 1.04, -0.05], [s * 0.3, 0.84, -0.05], [s * 0.3, 0.84, 0.13]];
      if (s > 0) { m.quad(a!, e!, d!, b!, c('#7a5a3e')); m.quad(b!, d!, e!, a!, c('#4d3826')); } else { m.quad(a!, b!, d!, e!, c('#8a6748')); m.quad(e!, d!, b!, a!, c('#4d3826')); }
    }
    m.box(0, 0.035, 0.1, 0.012, 0.9, 0.93, FRAME);
    for (const [x, col] of [[-0.05, '#d95f6a'], [0.02, '#f0c94e'], [0.07, '#e9e4f2']] as const) m.blob(x, 0.08, 0.09, 0.03, 0.03, 0.03, 0.2, x * 50, c(col), 0);
  },
  krucifix_kamen(m) {
    const y = plinth(m, steps(m, 0.34, 2, 0.055, 4), 0.24, 0.32);
    cross(m, y, y + 0.72, y + 0.52, 0.42, 0.065, SAND);
    for (const [x, h] of [[-0.21, y + 0.52], [0.21, y + 0.52], [0, y + 0.72]] as const) m.blob(x, h, 0, 0.045, 0.045, 0.04, 0, 1, SAND, 0);
    corpus(m, y + 0.52, 0.05, 0.36, tint(SAND, 1.12));
  },
  krucifix_zlaceny(m) {
    const y = plinth(m, steps(m, 0.32, 1, 0.06, 4), 0.26, 0.4);
    m.prism(0, 0, 6, 0.05, 0.02, y, y + 0.1, () => IRON);
    cross(m, y + 0.06, y + 0.76, y + 0.55, 0.42, 0.028, IRON);
    for (const [x, h] of [[-0.21, y + 0.55], [0.21, y + 0.55], [0, y + 0.76]] as const) for (const [dx, dy] of [[0, 0], [0.026, 0], [-0.026, 0], [0, 0.026]] as const) m.blob(x + dx, h + dy, 0, 0.018, 0.018, 0.014, 0, 1, GOLD, -1);
    halo(m, 0, y + 0.55, 0, 0.11, 12);
    corpus(m, y + 0.55, 0.026, 0.34, GOLD);
  },
  kriz_smirci(m, o) {
    // Nízký hrubý kámen, trochu nakloněný, s vytesaným mečem.
    const lean = 0.05 * (hash(o.seed, 2) - 0.5);
    const col = tint(STONE, 0.86);
    m.prism(0, 0, 4, 0.13, 0.11, -0.15, 0.24, (i) => alt(col, i, 0.05), Math.PI / 4, true, [lean, 0]);
    m.box(lean, 0, 0.42, 0.13, 0.22, 0.36, col);
    m.box(lean, 0, 0.16, 0.13, 0.36, 0.5, tint(col, 1.05));
    m.box(lean, 0.068, 0.018, 0.008, 0.1, 0.42, tint(col, 0.65));
    m.box(lean, 0.068, 0.09, 0.008, 0.33, 0.348, tint(col, 0.65));
  },
  krucifix_zed(m) {
    m.box(0, 0.016, 0.036, 0.03, 0.26, 0.78, TIMBER);
    m.box(0, 0.016, 0.28, 0.029, 0.62, 0.656, TIMBER);
    corpus(m, 0.638, 0.045, 0.27, SKIN);
    for (const s of [-1, 1]) m.branch([0, 0.86, 0.05], [s * 0.18, 0.74, 0.05], 0.03, 0.03, c('#7a5a3e'), 4);
    m.box(0, 0.05, 0.16, 0.09, 0.17, 0.19, WOOD);
    for (const x of [-0.04, 0.04]) m.blob(x, 0.21, 0.055, 0.03, 0.03, 0.03, 0.2, x * 90, x < 0 ? c('#d95f6a') : c('#e9e4f2'), 0);
  },
  // ------------------------------------------------ sochy
  socha_svetec(m, o) {
    const y = plinth(m, steps(m, 0.3, 1, 0.05, 4), 0.28, 0.34);
    figure(m, 0, y, 0, 0.56, SAND, [[-0.2, 0.55], [0.16, 0.5]]);
    // Berla nebo kniha podle toho, který světec to je.
    if (hash(o.seed, 4) < 0.5) { m.branch([-0.12, y, 0.09], [-0.12, y + 0.6, 0.08], 0.01, 0.01, GOLD, 4); for (let i = 0; i < 5; i++) { const f = i * 0.8; m.branch([-0.12 + Math.sin(f) * 0.04, y + 0.64 - Math.cos(f) * 0.04, 0.08], [-0.12 + Math.sin(f + 0.8) * 0.04, y + 0.64 - Math.cos(f + 0.8) * 0.04, 0.08], 0.009, 0.009, GOLD, 3); } } else m.box(0.09, 0.11, 0.09, 0.03, y + 0.26, y + 0.37, tint(SAND, 0.8), 0.2);
    halo(m, 0, y + 0.5, -0.05, 0.07, 8);
  },
  socha_madona(m) {
    const y = plinth(m, steps(m, 0.28, 1, 0.05, 8), 0.26, 0.38);
    m.blob(0, y + 0.03, 0, 0.12, 0.05, 0.11, 0.05, 3, tint(SAND, 0.9), 1);
    figure(m, 0, y + 0.05, 0, 0.54, tint(SAND, 1.12), [[0.12, 0.6], [-0.1, 0.5]]);
    m.prism(0, -0.02, 7, 0.085, 0.045, y + 0.42, y + 0.6, (i) => alt(c('#8fa7bd'), i, 0.05));
    m.blob(0, y + 0.53, 0.02, 0.04, 0.05, 0.04, 0, 1, tint(SAND, 1.2), 0);
    figure(m, 0.07, y + 0.32, 0.085, 0.17, tint(SAND, 1.2), []);
    halo(m, 0, y + 0.55, -0.05, 0.09, 12);
  },
  socha_rytir(m) {
    const y = plinth(m, steps(m, 0.33, 2, 0.05, 4), 0.3, 0.32);
    const col = c('#8b8f94');
    for (const x of [-0.045, 0.045]) m.prism(x, 0, 6, 0.036, 0.045, y, y + 0.24, (i) => alt(col, i));
    m.prism(0, 0, 7, 0.1, 0.075, y + 0.2, y + 0.32, (i) => alt(tint(col, 0.9), i));
    m.prism(0, 0, 7, 0.075, 0.1, y + 0.32, y + 0.46, (i) => alt(col, i));
    m.prism(0, 0, 7, 0.05, 0.055, y + 0.47, y + 0.56, (i) => alt(col, i));
    m.prism(0, 0, 7, 0.055, 0, y + 0.56, y + 0.62, () => tint(col, 1.1));
    m.box(0, 0.052, 0.07, 0.012, y + 0.51, y + 0.522, c('#2a2a2c'));
    m.branch([-0.09, y + 0.44, 0], [-0.13, y + 0.32, 0.09], 0.026, 0.022, col, 5);
    m.branch([0.09, y + 0.44, 0], [0.03, y + 0.36, 0.12], 0.026, 0.022, col, 5);
    m.box(0.02, 0.13, 0.022, 0.012, y - 0.0, y + 0.36, tint(col, 1.25));
    m.box(0.02, 0.13, 0.1, 0.016, y + 0.35, y + 0.368, GOLD);
    for (let i = 0; i < 4; i++) m.box(-0.14, 0.1 - i * 0.004, 0.13 - i * 0.03, 0.014, y + 0.36 - i * 0.05, y + 0.41 - i * 0.05, i % 2 ? c('#e8e0cc') : c('#a8433a'));
  },
  socha_lev(m) {
    const y = plinth(m, steps(m, 0.4, 1, 0.05, 4), 0.42, 0.24);
    const col = SAND;
    m.blob(0, y + 0.16, -0.05, 0.085, 0.09, 0.19, 0.06, 2, col, 1);
    m.blob(0, y + 0.27, 0.13, 0.105, 0.12, 0.09, 0.22, 5, tint(col, 0.82), 1);
    m.blob(0, y + 0.29, 0.2, 0.06, 0.065, 0.055, 0.03, 1, tint(col, 1.08), 1);
    for (const x of [-0.06, 0.06]) { m.branch([x, y + 0.2, 0.1], [x, y + 0.02, 0.17], 0.035, 0.028, col, 5); m.branch([x, y + 0.14, -0.15], [x * 1.3, y + 0.02, -0.12], 0.042, 0.03, col, 5); }
    m.branch([0, y + 0.18, -0.21], [0.09, y + 0.3, -0.21], 0.014, 0.012, col, 4);
    m.blob(0.1, y + 0.32, -0.21, 0.026, 0.03, 0.026, 0.1, 1, tint(col, 0.8), 0);
  },
  // ------------------------------------------------ morové sloupy
  morovy_sloup(m) {
    const y = plinth(m, steps(m, 0.46, 3, 0.05, 8), 0.27, 0.34);
    m.prism(0, 0, 10, 0.07, 0.055, y, y + 0.62, (i) => alt(SAND, i, 0.05));
    for (const [r, a, b] of [[0.085, 0, 0.03], [0.075, 0.58, 0.61], [0.1, 0.61, 0.66]] as const) m.prism(0, 0, 8, r, r * 1.06, y + a, y + b, () => tint(SAND, 1.1));
    clouds(m, y + 0.69, 0.05, 6, 1, tint(FRAME, 1.05));
    figure(m, 0, y + 0.7, 0, 0.32, GOLD, [[-0.16, 0.62], [0.16, 0.62]]);
    halo(m, 0, y + 0.99, 0, 0.075, 12);
  },
  morovy_sloup_velky(m) {
    // Kolem sloupu čtyři světci na vlastních podstavcích, mezi nimi zábradlí.
    const y0 = steps(m, 0.5, 3, 0.05, 8);
    for (let i = 0; i < 4; i++) {
      const f = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const [x, z] = [Math.cos(f) * 0.27, Math.sin(f) * 0.27];
      m.box(x, z, 0.12, 0.12, y0 - 0.02, y0 + 0.15, STONE, f);
      m.box(x, z, 0.145, 0.145, y0 + 0.15, y0 + 0.175, tint(STONE, 1.1), f);
      figure(m, x, y0 + 0.175, z, 0.3, tint(SAND, i % 2 ? 1 : 1.12), i % 2 ? [[-0.2, 0.75], [0.12, 0.45]] : [[-0.12, 0.45], [0.22, 0.7]]);
      const g = f + Math.PI / 2;
      m.branch([x, y0 + 0.13, z], [Math.cos(g) * 0.27, y0 + 0.13, Math.sin(g) * 0.27], 0.018, 0.018, tint(STONE, 1.05), 4);
    }
    const y = plinth(m, y0, 0.24, 0.5);
    m.prism(0, 0, 10, 0.075, 0.06, y, y + 0.66, (i) => alt(SAND, i, 0.05));
    for (let i = 0; i < 7; i++) { const f = i * 1.3; m.blob(Math.cos(f) * 0.07, y + 0.08 + i * 0.08, Math.sin(f) * 0.07, 0.045, 0.035, 0.045, 0.12, i, tint(FRAME, 1.02), 0); }
    m.prism(0, 0, 8, 0.075, 0.11, y + 0.66, y + 0.73, (i) => alt(tint(SAND, 1.1), i));
    m.blob(0, y + 0.8, 0, 0.075, 0.075, 0.075, 0, 1, GOLD, 1);
    figure(m, 0, y + 0.85, 0, 0.32, GOLD, [[-0.12, 0.5], [0.2, 0.75]]);
    halo(m, 0, y + 1.14, 0, 0.08, 14);
  },
  morovy_sloup_trojice(m) {
    // Trojboký obelisk v oblacích, nahoře zlaté paprsky a kříž.
    const y = steps(m, 0.5, 3, 0.055, 6);
    m.prism(0, 0, 3, 0.3, 0.24, y, y + 0.36, (i) => alt(STONE, i, 0.07), Math.PI / 6);
    m.prism(0, 0, 3, 0.31, 0.31, y + 0.36, y + 0.4, () => tint(STONE, 1.12), Math.PI / 6);
    m.prism(0, 0, 3, 0.17, 0.07, y + 0.4, y + 1.22, (i) => alt(SAND, i, 0.07), Math.PI / 6);
    for (let i = 0; i < 12; i++) { const f = i * 2.1; const t = i / 12; m.blob(Math.cos(f) * (0.13 - 0.06 * t), y + 0.48 + t * 0.68, Math.sin(f) * (0.13 - 0.06 * t), 0.06 - 0.02 * t, 0.045, 0.06 - 0.02 * t, 0.12, i, tint(FRAME, 0.98 + 0.08 * (i % 2)), 0); }
    for (let i = 0; i < 3; i++) { const f = (i / 3) * Math.PI * 2 + Math.PI / 6; figure(m, Math.cos(f) * 0.22, y + 0.4, Math.sin(f) * 0.22, 0.28, tint(SAND, 1.12), [[-0.16, 0.7], [0.14, 0.4]]); }
    clouds(m, y + 1.22, 0.075, 7, 2, tint(FRAME, 1.06));
    for (const s of [-1, 1]) figure(m, s * 0.055, y + 1.23, 0.01, 0.2, s < 0 ? GOLD : tint(GOLD, 1.15), [[s * 0.2, 0.7]]);
    halo(m, 0, y + 1.42, -0.03, 0.13, 16);
    m.box(0, 0, 0.02, 0.02, y + 1.42, y + 1.62, GOLD);
    m.box(0, 0, 0.11, 0.02, y + 1.54, y + 1.56, GOLD);
  },
};

