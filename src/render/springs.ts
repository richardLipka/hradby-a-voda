import { alt, c, disc, type Draw, jet, LEAF, WATER, WOOD } from './clutterParts';
import { DARK, STONE, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder } from './meshBuilder';

/** Vesnické prameny: voda vytéká ze svahu nebo ze dřeva a sbírá se v korytě, nebo v tůňce. */
const MOSS = c('#6d8a4a');
const SAND = c('#b9a478');
const stones = (m: MeshBuilder, seed: number, n: number, rx: number, rz: number, size: number, skip: (f: number) => boolean = () => false): void => {
  for (let i = 0; i < n; i++) {
    const f = (i / n) * Math.PI * 2;
    if (skip(f)) continue;
    const r = size * (0.75 + 0.5 * hash(seed, i));
    m.blob(Math.cos(f) * rx, r * 0.35, Math.sin(f) * rz, r, r * 0.75, r * 0.9, 0.2, seed + i, tint(i % 5 === 0 ? MOSS : STONE, 0.8 + 0.3 * hash(seed, i, 1)), 0);
  }
};

export const SPRINGS: Record<string, Draw> = {
  pramen_korytko(m, o) {
    // Dřevěný sloupek s rourou, pod ním dlabané koryto a z něj voda přepadá do nižšího.
    m.prism(-0.34, 0, 6, 0.055, 0.045, -0.1, 0.5, (i) => alt(TIMBER, i));
    m.prism(-0.34, 0, 6, 0.06, 0, 0.5, 0.56, (i) => alt(WOOD, i));
    m.branch([-0.36, 0.38, 0], [-0.2, 0.36, 0], 0.024, 0.02, WOOD, 6, true);
    const trough = (x0: number, x1: number, y: number, w: number): void => {
      const [x, l] = [(x0 + x1) / 2, x1 - x0];
      m.box(x, 0, l, w, y, y + 0.03, WOOD);
      for (const k of [-1, 1]) m.box(x, k * (w / 2 - 0.013), l, 0.026, y + 0.03, y + 0.12, tint(WOOD, k > 0 ? 1 : 0.9));
      for (const e of [x0 + 0.014, x1 - 0.014]) m.box(e, 0, 0.028, w, y + 0.03, y + 0.115, tint(WOOD, 0.85));
      m.box(x, 0, l - 0.05, w - 0.05, y + 0.03, y + 0.095, WATER);
    };
    trough(-0.27, 0.12, 0.12, 0.2);
    for (const x of [-0.2, 0.05]) m.box(x, 0, 0.05, 0.22, -0.08, 0.12, tint(TIMBER, 0.9));
    trough(0.15, 0.43, 0.0, 0.22);
    jet(m, [-0.19, 0.355, 0], [-0.13, 0.217, 0], 0.012);
    jet(m, [0.12, 0.225, 0], [0.21, 0.097, 0], 0.012);
    stones(m, o.seed, 9, 0.4, 0.2, 0.045, (f) => Math.abs(Math.sin(f)) < 0.3);
  },
  pramen_tunka(m, o) {
    // Ze skalky stéká pramen do malé tůňky s kameny a rákosem.
    for (let i = 0; i < 6; i++) { const r = 0.1 - 0.008 * i; m.blob(-0.28 + 0.05 * hash(o.seed, i, 4), 0.03 + 0.055 * i, -0.16 + 0.14 * (i % 3), r, r * 0.8, r, 0.2, o.seed + i * 7, tint(i % 3 === 1 ? MOSS : STONE, 0.85 + 0.25 * hash(o.seed, i, 5)), 0); }
    m.prism(0.06, 0.02, 11, 0.38, 0.34, -0.1, 0.025, () => SAND, 0, false);
    disc(m, 0.06, 0.02, 11, 0.35, 0.026, tint(DARK, 1.4));
    disc(m, 0.06, 0.02, 11, 0.33, 0.032, WATER);
    for (let i = 0; i < 11; i++) { const f = (i / 11) * Math.PI * 2; if (Math.cos(f) < -0.75) continue; const r = 0.05 * (0.7 + 0.5 * hash(o.seed, i, 6)); m.blob(0.06 + Math.cos(f) * 0.36, 0.02, 0.02 + Math.sin(f) * 0.36, r, r * 0.7, r, 0.2, o.seed + i, tint(i % 4 === 0 ? MOSS : STONE, 0.85 + 0.25 * hash(o.seed, i, 8)), 0); }
    jet(m, [-0.24, 0.27, 0.01], [-0.16, 0.16, 0.01], 0.01);
    m.blob(-0.17, 0.1, 0.01, 0.055, 0.045, 0.06, 0.1, 3, tint(STONE, 0.75), 0);
    jet(m, [-0.15, 0.15, 0.01], [-0.06, 0.036, 0.01], 0.012);
    for (let i = 0; i < 9; i++) {
      const [x, z] = [0.24 + 0.1 * hash(o.seed, i, 9), (i < 5 ? -0.2 : 0.22) + 0.08 * hash(o.seed, i, 10)];
      const h = 0.16 + 0.14 * hash(o.seed, i, 11);
      m.branch([x, 0.01, z], [x + 0.04 * (hash(o.seed, i, 12) - 0.5), h, z + 0.03], 0.007, 0.002, tint(LEAF.summer, 0.85 + 0.3 * hash(o.seed, i, 13)), 3);
      if (i % 3 === 0) m.branch([x, h * 0.8, z + 0.015], [x, h * 1.1, z + 0.02], 0.011, 0.01, c('#6b4a2c'), 4, true);
    }
  },
};
