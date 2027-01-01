import { alt, c, type Draw, log, PALE, STRAW, WICKER, WOOD, CLAY, IRON, LINEN, pick, wheel } from './clutterParts';
import { STONE, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder } from './meshBuilder';

/** Věci v polích: strašák, nářadí, kameny, stohy, panáky, kupky a žebřiňák. */

/** Snop nebo panák: stébla svázaná v pase. */
function sheaf(m: MeshBuilder, x: number, z: number, h: number, seed: number): void {
  const k = tint(STRAW, 0.9 + 0.2 * hash(seed, 1));
  m.prism(x, z, 7, 0.085, 0.032, -0.02, h * 0.6, (i) => alt(k, i, 0.1), seed, false);
  m.prism(x, z, 7, 0.032, 0.088, h * 0.6, h, (i) => alt(tint(k, 1.1), i, 0.1), seed);
  m.prism(x, z, 7, 0.04, 0.04, h * 0.57, h * 0.64, () => tint(STRAW, 0.68), seed, false);
}
function heap(m: MeshBuilder, x: number, z: number, r: number, h: number, seed: number): void {
  m.prism(x, z, 8, r, r * 0.86, -0.06, h * 0.45, (i) => tint(STRAW, 0.86 + 0.2 * hash(i, seed)), seed, false);
  m.prism(x, z, 8, r * 0.86, r * 0.1, h * 0.45, h, (i) => tint(STRAW, 0.96 + 0.18 * hash(i, seed, 2)), seed + 0.3);
}

export const FIELD: Record<string, Draw> = {
  strasak(m, o) {
    const coat = pick([c('#7d4f3a'), c('#51697c'), c('#7c7440'), c('#8a4a4a')], o.seed, 1);
    m.branch([0, -0.1, 0], [0, 0.62, 0], 0.018, 0.015, TIMBER, 5);
    log(m, [-0.27, 0.46, 0], [0.27, 0.48, 0], 0.013, WOOD, 5);
    m.prism(0, 0, 6, 0.125, 0.06, 0.2, 0.5, (i) => alt(coat, i, 0.07), 0.3);
    for (const s of [-1, 1]) {
      m.branch([s * 0.04, 0.475, 0], [s * 0.21, 0.46, 0], 0.045, 0.036, tint(coat, 1.06), 6);
      for (let i = 0; i < 4; i++) m.branch([s * 0.2, 0.46, 0], [s * 0.27, 0.41 + i * 0.03, (i - 1.5) * 0.025], 0.005, 0.003, STRAW, 3);
    }
    m.blob(0, 0.585, 0, 0.062, 0.07, 0.062, 0.1, o.seed, tint(LINEN[1]!, 0.95), 0);
    m.prism(0, 0, 9, 0.125, 0.115, 0.625, 0.638, () => tint(STRAW, 0.8));
    m.prism(0, 0, 8, 0.062, 0.022, 0.638, 0.75, (i) => alt(tint(STRAW, 0.78), i));
    m.box(0, 0.06, 0.016, 0.01, 0.59, 0.605, c('#2e2620'));
    m.prism(0.045, 0.1, 5, 0.022, 0.022, 0.3, 0.335, () => tint(coat, 1.45));
    // Vrána, která se nebojí.
    if (hash(o.seed, 2) < 0.5) { m.blob(0.2, 0.53, 0, 0.032, 0.026, 0.02, 0, 1, c('#2c2a30'), 0); m.blob(0.23, 0.562, 0, 0.016, 0.016, 0.015, 0, 1, c('#2c2a30'), 0); m.branch([0.24, 0.562, 0], [0.265, 0.557, 0], 0.005, 0.002, c('#d9a13c'), 3); }
  },
  naradi_pole(m, o) {
    m.branch([-0.14, -0.06, 0.06], [0.02, 0.44, -0.06], 0.011, 0.009, PALE, 4);
    log(m, [-0.05, 0.44, -0.03], [0.1, 0.45, -0.09], 0.01, WOOD, 4);
    for (let i = 0; i < 5; i++) m.branch([-0.05 + i * 0.037, 0.445, -0.03 - i * 0.015], [-0.07 + i * 0.037, 0.4, -0.055 - i * 0.015], 0.005, 0.003, WOOD, 3);
    m.branch([0.16, -0.06, 0.08], [0.0, 0.46, -0.04], 0.011, 0.009, WOOD, 4);
    m.tri([0, 0.46, -0.04], [-0.24, 0.36, 0.02], [-0.01, 0.415, -0.035], tint(IRON, 1.7));
    m.tri([-0.01, 0.415, -0.035], [-0.24, 0.36, 0.02], [0, 0.46, -0.04], tint(IRON, 1.4));
    m.prism(0.2, 0.2, 8, 0.04, 0.065, 0, 0.08, (i) => alt(CLAY, i, 0.05), 0, false);
    m.prism(0.2, 0.2, 8, 0.065, 0.028, 0.08, 0.14, (i) => alt(CLAY, i, 0.05), 0, false);
    m.prism(0.2, 0.2, 8, 0.034, 0.034, 0.14, 0.165, () => tint(CLAY, 0.8));
    m.blob(-0.2, 0.035, 0.22, 0.08, 0.04, 0.055, 0.15, o.seed, LINEN[4 % LINEN.length]!, 0);
  },
  kameny_pole(m, o) {
    for (let i = 0; i < 13; i++) {
      const [f, r] = [i * 2.4, i < 8 ? 0.2 : 0.08];
      const s = 0.055 + 0.045 * hash(o.seed, i);
      m.blob(Math.cos(f) * r, (i < 8 ? 0.03 : 0.11) + s * 0.2, Math.sin(f) * r, s * 1.2, s * 0.85, s, 0.25, o.seed + i, tint(STONE, 0.78 + 0.26 * hash(o.seed, i, 2)), 0);
    }
  },
  stoh(m, o) {
    // Vysoký kulatý stoh kolem žerdi se stříškou z došků.
    const k = (i: number, n: number): ReturnType<typeof tint> => tint(STRAW, 0.84 + 0.22 * hash(i, n, o.seed));
    m.prism(0, 0, 11, 0.3, 0.36, -0.06, 0.24, (i) => k(i, 1), 0, false);
    m.prism(0, 0, 11, 0.36, 0.33, 0.24, 0.46, (i) => k(i, 2), 0.2, false);
    m.prism(0, 0, 11, 0.39, 0.37, 0.43, 0.47, (i) => tint(k(i, 3), 0.8), 0.1);
    m.prism(0, 0, 11, 0.38, 0.05, 0.47, 0.86, (i) => tint(k(i, 4), 1.08), 0.1, false);
    m.branch([0, 0.78, 0], [0, 1, 0], 0.014, 0.01, TIMBER, 4);
    for (let i = 0; i < 4; i++) { const f = i * 1.57 + 0.5; m.branch([Math.cos(f) * 0.07, 0.86, Math.sin(f) * 0.07], [Math.cos(f) * 0.39, 0.5, Math.sin(f) * 0.39], 0.008, 0.008, WOOD, 3); }
    for (const z of [0.1, 0.19]) m.branch([0.44, -0.04, z], [0.26, 0.56, z - 0.02], 0.01, 0.009, WOOD, 4);
    for (let i = 1; i < 6; i++) { const t = i / 6; log(m, [0.44 - 0.18 * t, 0.6 * t - 0.04, 0.1], [0.44 - 0.18 * t, 0.6 * t - 0.04, 0.19], 0.007, WOOD, 3); }
  },
  snopy(m, o) {
    // Panák: snopy opřené o sebe a jeden navrchu.
    for (const [q, [x, z]] of ([[-0.17, -0.12], [0.18, 0.12]] as const).entries()) {
      for (let i = 0; i < 5; i++) { const f = (i / 5) * Math.PI * 2 + q; sheaf(m, x + Math.cos(f) * 0.095, z + Math.sin(f) * 0.095, 0.3 + 0.05 * hash(o.seed, i, q), o.seed + i + q * 7); }
      m.prism(x, z, 8, 0.15, 0.02, 0.27, 0.42, (i) => alt(tint(STRAW, 0.95), i, 0.1));
    }
    log(m, [-0.06, 0.04, 0.3], [0.2, 0.04, 0.36], 0.045, tint(STRAW, 0.95), 7);
    log(m, [0.055, 0.04, 0.33], [0.085, 0.04, 0.337], 0.05, tint(STRAW, 0.65), 7);
  },
  kupky_pole(m, o) {
    for (const [i, [x, z, r]] of ([[-0.22, -0.2, 0.17], [0.2, -0.06, 0.2], [-0.12, 0.24, 0.18]] as const).entries()) heap(m, x, z, r, r * 1.45 * (0.9 + 0.25 * hash(o.seed, i)), o.seed + i * 5);
    m.branch([0.38, -0.03, 0.12], [0.2, 0.42, 0.02], 0.009, 0.008, PALE, 4);
    for (const s of [-1, 1]) m.branch([0.37, 0, 0.115], [0.4, -0.05, 0.12 + s * 0.03], 0.006, 0.004, WOOD, 3);
  },
  zebrinak(m, o) {
    for (const x of [-0.19, 0.19]) for (const z of [-0.24, 0.22]) wheel(m, x, 0.115, z, 0.115);
    for (const z of [-0.24, 0.22]) log(m, [-0.19, 0.115, z], [0.19, 0.115, z], 0.014, TIMBER, 5);
    m.box(0, 0, 0.24, 0.74, 0.14, 0.17, WOOD);
    for (const s of [-1, 1]) {
      for (const y of [0.2, 0.37]) log(m, [s * (0.12 + y * 0.22), y, -0.4], [s * (0.12 + y * 0.22), y, 0.38], 0.011, TIMBER, 4);
      for (let i = 0; i < 7; i++) { const z = -0.37 + i * 0.12; m.branch([s * 0.15, 0.16, z], [s * 0.205, 0.4, z], 0.007, 0.007, PALE, 3); }
    }
    m.branch([0, 0.15, 0.35], [0, 0.03, 0.5], 0.014, 0.011, TIMBER, 4);
    m.blob(0, 0.34, 0, 0.2, 0.19, 0.4, 0.14, o.seed, STRAW, 1);
    m.blob(0.02, 0.48, 0.02, 0.15, 0.1, 0.3, 0.16, o.seed + 3, tint(STRAW, 1.1), 1);
    log(m, [0, 0.585, -0.42], [0, 0.575, 0.4], 0.012, WOOD, 4);
  },
  kose_sklizen(m, o) {
    const fruit = [c('#d9793a'), c('#a8433a'), c('#8aa548'), c('#c9a63c')];
    for (const [i, [x, z, k]] of ([[-0.17, 0.05, 1], [0.13, -0.13, 1.1], [0.14, 0.18, 0.9]] as const).entries()) {
      m.prism(x, z, 8, 0.095 * k, 0.13 * k, -0.02, 0.14 * k, (j) => alt(WICKER, j, 0.09), 0, false);
      m.prism(x, z, 8, 0.138 * k, 0.138 * k, 0.13 * k, 0.15 * k, () => tint(WICKER, 0.8), 0);
      for (let j = 0; j < 7; j++) { const f = j * 0.9; const r = j === 0 ? 0 : 0.075 * k; m.blob(x + Math.cos(f) * r, 0.165 * k + (j === 0 ? 0.03 : 0), z + Math.sin(f) * r, 0.042, 0.036, 0.042, 0.08, j, tint(fruit[(i + Math.floor(o.seed)) % 4]!, 0.9 + 0.2 * hash(o.seed, i, j)), 0); }
    }
  },
};
