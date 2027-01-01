import * as THREE from 'three';
import { alt, c, disc, type Draw, IRON, PALE, RUGS, STRAW, WOOD } from './clutterParts';
import { DARK, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';

/** Prosté stany, které se prodlužují v řadě, a táborové vybavení. Místní osa +z míří k vchodu, prodlužuje se podél osy uvedené v rules (line, row). */

const IVORY = c('#efe6d0');
const CANVAS = [c('#d8cdb0'), c('#c4b48c'), c('#b9b39c')];
const BOLD = [c('#a8322f'), c('#2f5a94'), c('#2f6d4a')];
const ROPE = c('#c9b083');
const GOLD = c('#d9ac45');
const BREAD = c('#b5743c');

/** Plátno je vidět z obou stran. */
export const cloth = (m: MeshBuilder, a: V3, b: V3, e: V3, f: V3, col: THREE.Color): void => { m.quad(a, b, e, f, col); m.quad(f, e, b, a, tint(col, 0.72)); };
export const gore = (m: MeshBuilder, a: V3, b: V3, e: V3, col: THREE.Color): void => { m.tri(a, b, e, col); m.tri(e, b, a, tint(col, 0.72)); };
const rope = (m: MeshBuilder, a: V3, b: V3): void => { m.branch(a, b, 0.004, 0.004, ROPE, 3); m.box(b[0], b[2], 0.02, 0.02, b[1] - 0.05, b[1] + 0.045, TIMBER); };
/** Kam až díl sahá dozadu a dopředu; k sousedovi se dotáhne až na hranu. */
const ends = (o: Parameters<Draw>[1], free: number): { back: boolean; front: boolean; z0: number; z1: number; tone: number } => {
  const [back, front] = [o.pool?.run?.behind ?? false, o.pool?.run?.ahead ?? false];
  return { back, front, z0: back ? -0.5 : -free, z1: front ? 0.5 : free, tone: o.pool?.tone ?? o.seed };
};

/** Nízký stolek se džbánem, chlebem a mísou. */
function meal(m: MeshBuilder, x: number, y: number, z: number, seed: number): void {
  const k = Math.floor(hash(seed, 5) * 3);
  if (k === 0) { m.prism(x, z, 7, 0.022, 0.034, y, y + 0.05, () => c('#a5613a')); m.prism(x, z, 7, 0.02, 0.026, y + 0.05, y + 0.07, () => c('#8c4f2e')); } else if (k === 1) m.blob(x, y + 0.022, z, 0.045, 0.026, 0.032, 0.12, seed, BREAD, 1); else { m.prism(x, z, 8, 0.026, 0.045, y, y + 0.022, () => tint(WOOD, 1.1)); m.blob(x, y + 0.024, z, 0.034, 0.014, 0.034, 0.1, seed, c('#c98a3c'), 0); }
  m.prism(x + 0.065, z + 0.05, 6, 0.014, 0.017, y, y + 0.034, () => tint(IRON, 1.7));
}

export const LINE_TENTS: Record<string, Draw> = {
  stan_acko(m, o) {
    const { back, front, z0, z1, tone } = ends(o, 0.38);
    const col = CANVAS[tone % 3]!;
    const [W, H] = [0.27, 0.46];
    for (const k of [-1, 1]) {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const [a, b] = [z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n];
        const shade = tint(col, (k > 0 ? 1 : 0.92) * (i % 2 ? 0.965 : 1));
        // Plátno se mezi hřebenem a zemí trochu prověsí.
        const mid = (z: number): V3 => [k * W * 0.46, H * 0.5, z];
        if (k > 0) { cloth(m, [W, -0.03, b], [W, -0.03, a], mid(a), mid(b), shade); cloth(m, mid(b), mid(a), [0, H, a], [0, H, b], tint(shade, 1.04)); } else { cloth(m, [-W, -0.03, a], [-W, -0.03, b], mid(b), mid(a), shade); cloth(m, mid(a), mid(b), [0, H, b], [0, H, a], tint(shade, 1.04)); }
      }
      for (const z of [z0 + 0.05, (z0 + z1) / 2, z1 - 0.05]) rope(m, [k * W, 0.02, z], [k * (W + 0.1), -0.01, z]);
    }
    if (!back) gore(m, [W, -0.03, z0], [-W, -0.03, z0], [0, H, z0], tint(col, 0.85));
    if (!front) {
      m.tri([-W, -0.02, z1 - 0.03], [W, -0.02, z1 - 0.03], [0, H - 0.02, z1 - 0.03], DARK);
      gore(m, [-W, -0.03, z1], [-0.09, 0, z1 + 0.05], [0, H, z1], tint(col, 1.06));
      gore(m, [0.12, 0, z1 + 0.04], [W, -0.03, z1], [0, H, z1], tint(col, 1.06));
      if (hash(o.seed, 3) < 0.5) { m.branch([0.24, -0.02, z1 + 0.06], [0.2, 0.62, z1 - 0.02], 0.008, 0.007, WOOD); m.prism(0.2, z1 - 0.02, 4, 0.016, 0, 0.62, 0.71, () => IRON); }
    }
    for (const [z, joined] of [[z0 - (back ? 0 : 0.01), back], [z1 + (front ? 0 : 0.01), front]] as const) m.branch([0, -0.05, z], [0, H + (joined ? 0.03 : 0.07), z], 0.013, 0.011, TIMBER);
    m.branch([0, H, z0 - (back ? 0 : 0.03)], [0, H, z1 + (front ? 0 : 0.03)], 0.012, 0.012, TIMBER);
  },
  stan_zvon(m, o) {
    const col = CANVAS[o.seed % 3]!;
    const trim = BOLD[Math.floor(hash(o.seed, 4) * 3)]!;
    const n = 14;
    const p = (i: number, r: number, y: number): V3 => { const f = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(f) * r, y, Math.sin(f) * r]; };
    // Vchod je dílek, který míří k +z.
    const door = Math.round(n / 4 - 0.5 - 0.5);
    const rings: [number, number][] = [[0.42, 0.24], [0.27, 0.42], [0.12, 0.66], [0.02, 0.86]];
    for (let i = 0; i < n; i++) {
      if (i !== door) cloth(m, p(i + 1, 0.42, -0.04), p(i, 0.42, -0.04), p(i, 0.42, 0.24), p(i + 1, 0.42, 0.24), alt(col, i, 0.03));
      else { m.quad(p(i + 1, 0.4, -0.04), p(i, 0.4, -0.04), p(i, 0.4, 0.26), p(i + 1, 0.4, 0.26), DARK); gore(m, p(i, 0.43, 0.25), p(i, 0.47, 0), [p(i, 0.43, 0.25)[0] * 0.5 + p(i + 1, 0.43, 0.25)[0] * 0.5, 0.25, 0.43], tint(col, 1.08)); }
      for (let k = 0; k < 3; k++) { const [[a, ya], [b, yb]] = [rings[k]!, rings[k + 1]!]; cloth(m, p(i + 1, a, ya), p(i, a, ya), p(i, b, yb), p(i + 1, b, yb), alt(tint(col, 1.05), i, 0.035)); }
      cloth(m, p(i + 1, 0.435, 0.205), p(i, 0.435, 0.205), p(i, 0.428, 0.25), p(i + 1, 0.428, 0.25), i % 2 ? trim : IVORY);
      if (i % 2) { const [a, b] = [p(i, 0.42, 0.24), p(i, 0.5, 0)]; rope(m, a, b); }
    }
    m.branch([0, -0.05, 0], [0, 0.98, 0], 0.014, 0.01, TIMBER, 6);
    m.blob(0, 0.98, 0, 0.02, 0.02, 0.02, 0, 1, GOLD, 0);
    gore(m, [0, 0.95, 0], [0, 0.88, 0], [0.13, 0.915, 0.02], trim);
  },
  stan_jidelna(m, o) {
    const { back, front, z0, z1, tone } = ends(o, 0.42);
    const col = BOLD[tone % 3]!;
    const [W, E, H] = [0.42, 0.44, 0.66];
    const n = 4;
    for (const k of [-1, 1]) for (let i = 0; i < n; i++) {
      const [a, b] = [z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n];
      const s = i % 2 ? col : IVORY;
      const [x0, x1] = [k * (W + 0.04), 0];
      if (k > 0) cloth(m, [x0, E, b], [x0, E, a], [x1, H, a], [x1, H, b], s); else cloth(m, [x0, E, a], [x0, E, b], [x1, H, b], [x1, H, a], tint(s, 0.95));
      // Volán se zoubky.
      cloth(m, [x0, E - 0.06, a], [x0, E - 0.06, b], [x0, E + 0.004, b], [x0, E + 0.004, a], i % 2 ? IVORY : col);
      gore(m, [x0, E - 0.095, (a + b) / 2], [x0, E - 0.06, a], [x0, E - 0.06, b], i % 2 ? IVORY : col);
    }
    for (const [z, joined] of [[z0, back], [z1, front]] as const) {
      // Sloupky jen na vlastním začátku, aby je sousední díl nekreslil podruhé.
      if (joined && z > 0) continue;
      for (const k of [-1, 1]) { m.branch([k * W, -0.05, z * 0.98], [k * W, E + 0.02, z * 0.98], 0.014, 0.012, TIMBER, 6); if (!joined) rope(m, [k * W, E, z * 0.98], [k * 0.49, 0, z * 1.14]); }
      m.branch([0, -0.05, z * 0.98], [0, H + (joined ? 0 : 0.05), z * 0.98], 0.016, 0.013, TIMBER, 6);
      if (!joined) gore(m, [-W - 0.04, E, z], [W + 0.04, E, z], [0, H, z], tint(IVORY, 0.94));
    }
    // Dlouhý stůl na kozách a dvě lavice.
    const [t0, t1] = [back ? -0.5 : -0.33, front ? 0.5 : 0.33];
    const [mid, len] = [(t0 + t1) / 2, t1 - t0];
    m.box(0, mid, 0.2, len, 0.165, 0.185, PALE);
    for (const z of [t0 + 0.08, t1 - 0.08]) for (const k of [-1, 1]) m.branch([k * 0.09, -0.02, z], [k * 0.02, 0.17, z], 0.012, 0.012, WOOD, 4);
    for (const k of [-1, 1]) { m.box(k * 0.21, mid, 0.075, len, 0.085, 0.1, WOOD); for (const z of [t0 + 0.07, t1 - 0.07]) m.box(k * 0.21, z, 0.06, 0.02, -0.02, 0.085, TIMBER); }
    for (let i = 0; i < 4; i++) meal(m, (i % 2 ? 0.04 : -0.05), 0.185, t0 + (len * (i + 0.5)) / 4, o.seed * 7 + i);
  },
  stan_jidelna_arab(m, o) {
    const { back, front, z0, z1, tone } = ends(o, 0.44);
    const col = [c('#8f3a2c'), c('#2f7d78'), c('#b5762c')][tone % 3]!;
    const SAND = c('#d9bf8f');
    const [W, E, H] = [0.44, 0.34, 0.5];
    const n = 5;
    for (const k of [-1, 1]) for (let i = 0; i < n; i++) {
      const [a, b] = [z0 + ((z1 - z0) * i) / n, z0 + ((z1 - z0) * (i + 1)) / n];
      const s = i % 2 ? col : SAND;
      // Plachta visí od hřebene k oběma okrajům v mírném oblouku.
      const q = (u: number, z: number): V3 => [k * u, H - (H - E) * Math.sin((u / W) * (Math.PI / 2)) - 0.03 * Math.sin((u / W) * Math.PI), z];
      for (const [u, v] of [[0, 0.22], [0.22, W]] as const) { if (k > 0) cloth(m, q(v, b), q(v, a), q(u, a), q(u, b), s); else cloth(m, q(v, a), q(v, b), q(u, b), q(u, a), tint(s, 0.95)); }
      for (let j = 0; j < 2; j++) m.branch([k * W, E, a + ((b - a) * (j + 0.5)) / 2], [k * W, E - 0.045, a + ((b - a) * (j + 0.5)) / 2], 0.007, 0.003, j ? GOLD : col, 3);
    }
    for (const [z, joined] of [[z0, back], [z1, front]] as const) {
      if (joined && z > 0) continue;
      for (const k of [-1, 1]) { m.branch([k * W, -0.05, z * 0.97], [k * W, E + 0.02, z * 0.97], 0.012, 0.011, TIMBER, 5); if (!joined) rope(m, [k * W, E, z * 0.97], [k * 0.49, 0, z * 1.1]); }
      m.branch([0, -0.05, z * 0.97], [0, H + 0.03, z * 0.97], 0.014, 0.012, TIMBER, 5);
      if (!joined) m.blob(0, H + 0.04, z * 0.97, 0.018, 0.018, 0.018, 0, 1, GOLD, 0);
    }
    const rug = RUGS[tone % RUGS.length]!;
    const [mid, len] = [(z0 + z1) / 2, z1 - z0];
    m.box(0, mid, 0.74, len - (back || front ? 0 : 0.06), -0.02, 0.01, rug);
    m.box(0, mid, 0.62, len - 0.1, 0.01, 0.013, GOLD);
    m.box(0, mid, 0.57, len - 0.15, 0.013, 0.016, tint(rug, 0.82));
    // Nízký kulatý stolek s konvicí a kolem polštáře.
    m.prism(0, mid, 10, 0.1, 0.12, 0.05, 0.068, () => tint(GOLD, 0.95));
    m.prism(0, mid, 6, 0.05, 0.03, 0.016, 0.05, () => WOOD);
    m.blob(0, 0.095, mid, 0.03, 0.03, 0.03, 0, 1, GOLD, 1);
    m.branch([0.02, 0.09, mid], [0.065, 0.12, mid], 0.008, 0.005, GOLD, 4);
    for (const f of [0.8, 2.2, 3.9]) m.prism(Math.cos(f) * 0.08, mid + Math.sin(f) * 0.08, 5, 0.01, 0.013, 0.068, 0.09, () => c('#3f8f8a'));
    for (let i = 0; i < 6; i++) { const k = i % 2 ? 1 : -1; const z = mid + (Math.floor(i / 2) - 1) * 0.26; m.box(k * 0.24, z, 0.11, 0.17, 0.016, 0.06, RUGS[(tone + 1 + i) % RUGS.length]!, (hash(o.seed, i) - 0.5) * 0.3); m.box(k * 0.31, z, 0.045, 0.17, 0.05, 0.13, RUGS[(tone + 2 + i) % RUGS.length]!); }
  },
  plachta(m, o) {
    // Šikmá plachta: vpředu na tyčích, vzadu přikolíkovaná k zemi.
    const [left, right] = [o.pool?.run?.behind ?? false, o.pool?.run?.ahead ?? false];
    const [x0, x1] = [left ? -0.5 : -0.42, right ? 0.5 : 0.42];
    const tone = o.pool?.tone ?? o.seed;
    const col = [c('#c4b48c'), c('#a89a78'), c('#9a7a58')][tone % 3]!;
    const n = 4;
    const q = (x: number, t: number): V3 => [x, 0.02 + 0.5 * t - 0.055 * Math.sin(t * Math.PI), -0.4 + 0.68 * t];
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n]; cloth(m, q(a, (j + 1) / 3), q(b, (j + 1) / 3), q(b, j / 3), q(a, j / 3), tint(col, (i + j) % 2 ? 1.04 : 0.95)); }
    // Záplata a převislý přední okraj.
    { const [a, b] = [x0 + (x1 - x0) * (0.25 + 0.4 * hash(o.seed, 2)), 0.1]; const e = (x: number, t: number): V3 => { const v = q(x, t); return [v[0], v[1] + 0.006, v[2]]; }; cloth(m, e(a, 0.62), e(a + b, 0.62), e(a + b, 0.45), e(a, 0.45), tint(col, 0.75)); }
    cloth(m, [x0, 0.47, 0.285], [x1, 0.47, 0.285], [x1, 0.52, 0.28], [x0, 0.52, 0.28], tint(col, 0.88));
    for (const [x, joined] of [[x0, left], [x1, right]] as const) {
      if (joined && x > 0) continue;
      m.branch([x * 0.97, -0.05, 0.28], [x * 0.97, 0.56, 0.28], 0.014, 0.011, TIMBER, 5);
      if (!joined) rope(m, [x * 0.97, 0.53, 0.28], [x * 1.1, 0, 0.46]);
    }
    m.branch([x0, 0.52, 0.28], [x1, 0.52, 0.28], 0.01, 0.01, TIMBER, 4);
    for (let i = 0; i < 4; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / 4; m.box(x, -0.42, 0.018, 0.018, -0.05, 0.05, TIMBER); }
    // Co se pod ni schovalo: slamník, sud nebo bedna.
    const k = Math.floor(hash(o.seed, 6) * 3);
    if (k < 2) { m.box(-0.1, 0.02, 0.24, 0.42, -0.01, 0.03, STRAW); m.box(-0.1, 0.07, 0.25, 0.28, 0.03, 0.05, RUGS[o.seed % RUGS.length]!); } else m.box(-0.14, 0.05, 0.22, 0.18, -0.01, 0.15, WOOD);
    m.prism(0.22, 0.06, 9, 0.065, 0.075, -0.01, 0.08, (i) => alt(WOOD, i)); m.prism(0.22, 0.06, 9, 0.075, 0.065, 0.08, 0.17, (i) => alt(WOOD, i));
    for (const y of [0.03, 0.13]) m.prism(0.22, 0.06, 9, 0.077, 0.077, y, y + 0.014, () => IRON);
  },
  stan_maly_arab(m, o) {
    // Nízký beduínský stan: široké plátno na tyčích, vpředu otevřené, do stran pokračuje.
    const [left, right] = [o.pool?.run?.behind ?? false, o.pool?.run?.ahead ?? false];
    const tone = o.pool?.tone ?? o.seed;
    const col = [c('#4a3a32'), c('#8a6a45'), c('#c4a878')][tone % 3]!;
    const xs = [left ? -0.5 : -0.44, -0.16, 0.16, right ? 0.5 : 0.44];
    const [front, ridge] = [[left ? 0.25 : 0.2, 0.31, 0.31, right ? 0.25 : 0.2], [left ? 0.37 : 0.3, 0.45, 0.45, right ? 0.37 : 0.3]];
    for (let i = 0; i < 3; i++) {
      const k = i % 2 ? RUGS[tone % RUGS.length]! : col;
      cloth(m, [xs[i]!, front[i]!, 0.36], [xs[i + 1]!, front[i + 1]!, 0.36], [xs[i + 1]!, ridge[i + 1]!, 0.02], [xs[i]!, ridge[i]!, 0.02], k);
      cloth(m, [xs[i + 1]!, -0.03, -0.34], [xs[i]!, -0.03, -0.34], [xs[i]!, ridge[i]!, 0.02], [xs[i + 1]!, ridge[i + 1]!, 0.02], tint(k, 0.92));
    }
    for (const x of xs.slice(1, 3)) { m.branch([x, -0.05, 0.02], [x, 0.47, 0.02], 0.012, 0.012, TIMBER); m.branch([x, -0.05, 0.35], [x, 0.31, 0.35], 0.01, 0.01, TIMBER); }
    for (const [x, joined] of [[-0.44, left], [0.44, right]] as const) {
      if (joined) continue;
      gore(m, [x, -0.03, -0.34], [x, -0.03, 0.02], [x, 0.3, 0.02], tint(col, 0.85));
      rope(m, [x, 0.2, 0.36], [x * 1.13, 0, 0.44]);
      m.branch([x, -0.04, 0.02], [x, 0.3, 0.02], 0.01, 0.01, TIMBER);
    }
    m.box(0, 0.08, 0.5, 0.3, 0, 0.014, RUGS[(o.seed + 1) % RUGS.length]!);
    for (const x of [-0.15, 0.13]) m.box(x, -0.06, 0.13, 0.09, 0.014, 0.065, RUGS[(o.seed + 3) % RUGS.length]!);
  },
};

/** Štít s polovinami; leží nebo se opírá, normála míří k +z. */
function shield(m: MeshBuilder, x: number, y: number, z: number, r: number, col: THREE.Color): void {
  const n = 10;
  const at = (i: number, k: number, d: number): V3 => { const f = (i / n) * Math.PI * 2; return [x + Math.cos(f) * r * k, y + Math.sin(f) * r * k, z + d - 0.18 * (Math.sin(f) * r * k)]; };
  for (let i = 0; i < n; i++) { m.tri([x, y, z + 0.022], at(i, 1, 0), at(i + 1, 1, 0), i % 5 < 3 ? col : IVORY); m.tri(at(i + 1, 1, 0), at(i, 1, 0), [x, y, z - 0.004], TIMBER); m.branch(at(i, 1, 0), at(i + 1, 1, 0), 0.006, 0.006, IRON, 3); }
  m.blob(x, y, z + 0.022, 0.02, 0.02, 0.014, 0, 1, IRON, 0);
}

export const GEAR: Record<string, Draw> = {
  rozen(m, o) {
    for (let i = 0; i < 8; i++) { const f = (i / 8) * Math.PI * 2; m.blob(Math.cos(f) * 0.17, 0.02, Math.sin(f) * 0.13, 0.045, 0.035, 0.04, 0.2, o.seed + i, c('#8f8a80'), 0); }
    disc(m, 0, 0, 9, 0.14, 0.012, c('#3a332c'));
    for (let i = 0; i < 4; i++) m.branch([-0.12 + i * 0.08, 0.02, -0.07], [-0.1 + i * 0.07, 0.05, 0.07], 0.018, 0.014, i % 2 ? c('#4a3425') : WOOD, 5);
    // Dvě vidlice, rožeň a selátko.
    for (const k of [-1, 1]) { m.branch([k * 0.3, -0.05, 0], [k * 0.3, 0.3, 0], 0.014, 0.012, TIMBER); for (const s of [-1, 1]) m.branch([k * 0.3, 0.27, 0], [k * 0.3, 0.34, s * 0.04], 0.009, 0.007, TIMBER, 4); }
    m.branch([-0.38, 0.3, 0], [0.38, 0.3, 0], 0.009, 0.009, IRON, 5, true);
    m.branch([0.38, 0.3, 0], [0.38, 0.22, 0], 0.008, 0.008, IRON, 4); m.branch([0.38, 0.22, 0], [0.44, 0.22, 0], 0.008, 0.008, WOOD, 4);
    const meat = c('#a85c34');
    m.blob(0, 0.3, 0, 0.15, 0.062, 0.062, 0.08, o.seed, meat, 1);
    m.blob(0.165, 0.305, 0, 0.05, 0.04, 0.04, 0.05, o.seed, tint(meat, 1.1), 1);
    for (const x of [-0.09, 0.09]) for (const s of [-1, 1]) m.branch([x, 0.28, s * 0.04], [x + 0.03, 0.22, s * 0.06], 0.014, 0.008, tint(meat, 0.85), 4);
  },
  drevo_tabor(m, o) {
    m.prism(-0.2, 0.12, 9, 0.1, 0.095, -0.02, 0.15, (i) => alt(c('#6b4d34'), i));
    disc(m, -0.2, 0.12, 9, 0.092, 0.152, PALE);
    m.branch([-0.2, 0.17, 0.12], [-0.02, 0.33, 0.16], 0.011, 0.011, WOOD, 5, true);
    m.box(-0.22, 0.115, 0.09, 0.016, 0.13, 0.2, tint(IRON, 1.5), 0.2);
    // Hranice polen a pár naštípaných vedle.
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) { const x = 0.04 + r * 0.045 + i * 0.09; const y = 0.035 + r * 0.075; m.branch([x, y, -0.34], [x, y, -0.06], 0.042, 0.042, alt(c('#7a5638'), i + r), 7, true); }
    for (let i = 0; i < 4; i++) { const f = hash(o.seed, i) * 6.28; const [x, z] = [-0.05 + 0.22 * hash(o.seed, i, 2), 0.2 + 0.16 * hash(o.seed, i, 3)]; m.branch([x, 0.018, z], [x + Math.cos(f) * 0.13, 0.018, z + Math.sin(f) * 0.13], 0.022, 0.018, i % 2 ? PALE : WOOD, 4, true); }
  },
  terc(m, o) {
    for (const k of [-1, 1]) m.branch([k * 0.18, -0.05, 0.06], [k * 0.04, 0.58, -0.04], 0.014, 0.012, TIMBER);
    m.branch([0, -0.05, -0.28], [0, 0.56, -0.05], 0.014, 0.012, TIMBER);
    const n = 16;
    const p = (i: number, r: number, d: number): V3 => { const f = (i / n) * Math.PI * 2; const y = Math.sin(f) * r; return [Math.cos(f) * r, 0.34 + y, 0.05 - y * 0.16 + d]; };
    for (let i = 0; i < n; i++) m.quad(p(i, 0.2, 0), p(i, 0.2, 0.05), p(i + 1, 0.2, 0.05), p(i + 1, 0.2, 0), alt(STRAW, i));
    for (const [r, col] of [[0.2, STRAW], [0.155, IVORY], [0.11, BOLD[0]!], [0.065, IVORY], [0.028, BOLD[0]!]] as const) for (let i = 0; i < n; i++) m.tri([0, 0.34, 0.052 + (0.2 - r) * 0.02], p(i, r, 0.052 + (0.2 - r) * 0.02), p(i + 1, r, 0.052 + (0.2 - r) * 0.02), col);
    for (let i = 0; i < n; i++) m.tri(p(i + 1, 0.2, 0), p(i, 0.2, 0), [0, 0.34, 0], tint(STRAW, 0.8));
    for (let i = 0; i < 4; i++) { const [x, y] = [(hash(o.seed, i) - 0.5) * 0.22, 0.34 + (hash(o.seed, i, 2) - 0.5) * 0.22]; m.branch([x, y, 0.06], [x + 0.01, y + 0.03, 0.22], 0.004, 0.004, PALE, 3); m.box(x + 0.01, 0.205, 0.016, 0.04, y + 0.015, y + 0.04, IVORY); }
  },
  uvaziste(m) {
    for (const x of [-0.38, 0, 0.38]) m.branch([x, -0.06, -0.14], [x, 0.3, -0.14], 0.02, 0.017, TIMBER, 6, true);
    m.branch([-0.44, 0.27, -0.14], [0.44, 0.27, -0.14], 0.016, 0.016, WOOD, 6, true);
    for (const x of [-0.2, 0.18]) { m.branch([x, 0.28, -0.12], [x + 0.03, 0.12, -0.1], 0.005, 0.005, ROPE, 3); m.branch([x - 0.02, 0.28, -0.155], [x + 0.02, 0.28, -0.125], 0.019, 0.019, ROPE, 5); }
    // Žlab s vodou a hromada sena.
    m.box(-0.18, 0.12, 0.38, 0.17, 0.02, 0.05, WOOD);
    for (const s of [-1, 1]) m.box(-0.18, 0.12 + s * 0.078, 0.38, 0.018, 0.02, 0.13, WOOD);
    for (const s of [-1, 1]) m.box(-0.18 + s * 0.182, 0.12, 0.018, 0.17, -0.02, 0.13, tint(WOOD, 0.85));
    m.box(-0.18, 0.12, 0.34, 0.14, 0.05, 0.105, c('#4f93b8'));
    m.blob(0.23, 0.05, 0.14, 0.16, 0.1, 0.13, 0.25, 5, STRAW, 1);
  },
  jezek(m) {
    m.branch([-0.46, 0.2, 0], [0.46, 0.2, 0], 0.03, 0.03, WOOD, 7, true);
    for (let i = 0; i < 6; i++) { const x = -0.38 + i * 0.152; const s = i % 2 ? 1 : -1; m.branch([x, -0.03, -0.26 * s], [x, 0.43, 0.26 * s], 0.019, 0.016, alt(TIMBER, i), 5); m.branch([x, 0.43, 0.26 * s], [x, 0.5, 0.335 * s], 0.016, 0.001, PALE, 5); m.branch([x, -0.03, 0.26 * s], [x, 0.24, -0.04 * s], 0.014, 0.014, tint(TIMBER, 1.1), 4); }
  },
  koberec_caj(m, o) {
    const rug = RUGS[o.seed % RUGS.length]!;
    m.box(0, 0, 0.8, 0.62, -0.02, 0.01, rug);
    m.box(0, 0, 0.7, 0.52, 0.01, 0.013, GOLD);
    m.box(0, 0, 0.65, 0.47, 0.013, 0.016, tint(rug, 0.8));
    for (const x of [-0.18, 0, 0.18]) m.quad([x, 0.018, -0.08], [x - 0.07, 0.018, 0], [x, 0.018, 0.08], [x + 0.07, 0.018, 0], GOLD);
    for (const k of [-1, 1]) for (let i = 0; i < 14; i++) m.box(k * 0.415, -0.29 + i * 0.045, 0.03, 0.008, 0, 0.006, IVORY);
    // Tác s konvicí a pohárky, kolem polštáře a vodní dýmka.
    m.prism(0.02, 0, 10, 0.1, 0.11, 0.02, 0.03, () => tint(GOLD, 0.95));
    m.blob(0.02, 0.065, 0, 0.034, 0.036, 0.034, 0, 1, GOLD, 1); m.prism(0.02, 0, 6, 0.012, 0.004, 0.098, 0.125, () => GOLD); m.branch([0.045, 0.06, 0], [0.095, 0.1, 0], 0.009, 0.005, GOLD, 4);
    for (const f of [1.2, 2.6, 4.4]) m.prism(0.02 + Math.cos(f) * 0.075, Math.sin(f) * 0.075, 5, 0.01, 0.013, 0.03, 0.052, () => c('#3f8f8a'));
    for (const [x, z, f] of [[-0.27, -0.12, 0.2], [-0.26, 0.14, -0.3], [0.1, -0.21, 1.4], [0.13, 0.22, 1.7]] as const) { m.box(x, z, 0.12, 0.17, 0.016, 0.06, RUGS[(o.seed + 1 + Math.round(x * 10 + 9)) % RUGS.length]!, f); m.box(x, z, 0.05, 0.1, 0.06, 0.068, GOLD, f); }
    m.prism(0.3, 0.02, 8, 0.035, 0.02, 0.016, 0.07, () => c('#2f7d78')); m.branch([0.3, 0.07, 0.02], [0.3, 0.19, 0.02], 0.008, 0.008, GOLD, 5); m.prism(0.3, 0.02, 6, 0.012, 0.02, 0.19, 0.21, () => c('#8f3a2c')); m.branch([0.3, 0.1, 0.02], [0.22, 0.03, 0.12], 0.005, 0.005, c('#8f3a2c'), 3);
  },
  stojan_zbrani(m, o) {
    const z = 0.15;
    for (const k of [-1, 1]) { m.branch([k * 0.3, -0.05, z + 0.08], [k * 0.3, 0.38, z], 0.015, 0.012, TIMBER); m.branch([k * 0.3, -0.05, z - 0.08], [k * 0.3, 0.38, z], 0.015, 0.012, TIMBER); }
    for (const y of [0.16, 0.36]) m.branch([-0.34, y, z], [0.34, y, z], 0.012, 0.012, WOOD, 5, true);
    for (let i = 0; i < 5; i++) {
      const x = -0.24 + i * 0.12;
      const h = 0.66 + 0.1 * hash(o.seed, i);
      m.branch([x, -0.02, z + 0.05], [x + 0.01, h, z - 0.02], 0.007, 0.006, PALE, 4);
      if (i === 2) { m.box(x + 0.035, z - 0.02, 0.07, 0.012, h - 0.1, h - 0.01, tint(IRON, 1.6)); m.prism(x + 0.01, z - 0.02, 4, 0.01, 0, h, h + 0.07, () => tint(IRON, 1.6)); } else m.prism(x + 0.01, z - 0.02, 4, 0.016, 0, h, h + 0.085, () => tint(IRON, 1.6));
    }
    const col = BOLD[o.seed % 3]!;
    shield(m, -0.15, 0.11, z + 0.1, 0.11, col);
    shield(m, 0.14, 0.11, z + 0.1, 0.11, BOLD[(o.seed + 1) % 3]!);
  },
  bedny_tabor(m, o) {
    const box = (x: number, z: number, y: number, s: number, f: number): void => { m.box(x, z, s, s * 0.8, y, y + s * 0.7, PALE, f); m.box(x, z, s * 1.03, s * 0.83, y + s * 0.28, y + s * 0.38, TIMBER, f); m.box(x, z, s * 1.05, s * 0.85, y + s * 0.68, y + s * 0.74, tint(WOOD, 0.9), f); };
    box(-0.2, 0.15, -0.01, 0.24, 0.06); box(-0.17, 0.14, 0.16, 0.18, -0.25);
    m.prism(0.08, 0.14, 9, 0.072, 0.085, -0.01, 0.1, (i) => alt(WOOD, i)); m.prism(0.08, 0.14, 9, 0.085, 0.072, 0.1, 0.21, (i) => alt(WOOD, i)); disc(m, 0.08, 0.14, 9, 0.07, 0.205, tint(WOOD, 0.8));
    for (const y of [0.04, 0.16]) m.prism(0.08, 0.14, 9, 0.088, 0.088, y, y + 0.014, () => IRON);
    for (let i = 0; i < 2 + (o.seed % 2); i++) { const [x, z, y] = [[0.26, 0.13, 0.06], [0.33, 0.22, 0.05], [0.28, 0.16, 0.16]][i]! as [number, number, number]; m.blob(x, y, z, 0.085, 0.07, 0.065, 0.14, o.seed + i, alt(c('#c9b48a'), i), 1); m.blob(x, y + 0.07, z, 0.022, 0.022, 0.022, 0.1, i, ROPE, 0); }
  },
  sedla(m, o) {
    const z = 0.16;
    for (const k of [-1, 1]) for (const s of [-1, 1]) m.branch([k * 0.32, -0.04, z + s * 0.1], [k * 0.3, 0.24, z], 0.014, 0.012, TIMBER);
    m.branch([-0.38, 0.24, z], [0.38, 0.24, z], 0.02, 0.02, WOOD, 6, true);
    for (const [i, x] of [-0.17, 0.15].entries()) {
      const col = [c('#7a4a2e'), c('#5a3422'), c('#8f5a34')][(o.seed + i) % 3]!;
      const rug = [BOLD[(o.seed + i) % 3]!, RUGS[(o.seed + i) % RUGS.length]!][i]!;
      for (const s of [-1, 1]) { cloth(m, s > 0 ? [x - 0.11, 0.06, z + 0.09] : [x + 0.11, 0.06, z - 0.09], s > 0 ? [x + 0.11, 0.06, z + 0.09] : [x - 0.11, 0.06, z - 0.09], s > 0 ? [x + 0.11, 0.265, z + 0.01] : [x - 0.11, 0.265, z - 0.01], s > 0 ? [x - 0.11, 0.265, z + 0.01] : [x + 0.11, 0.265, z - 0.01], rug); m.branch([x, 0.2, z + s * 0.065], [x, 0.07, z + s * 0.11], 0.005, 0.005, TIMBER, 3); m.box(x, z + s * 0.11, 0.04, 0.02, 0.05, 0.07, IRON); }
      m.blob(x, 0.275, z, 0.09, 0.035, 0.065, 0, 1, col, 1);
      m.box(x + 0.085, z, 0.022, 0.07, 0.27, 0.345, tint(col, 0.8)); m.box(x - 0.085, z, 0.022, 0.1, 0.27, 0.335, tint(col, 0.8));
    }
  },
  korouhev(m, o) {
    const col = BOLD[o.seed % 3]!;
    const z = 0.1;
    m.branch([0, -0.1, z], [0, 1.24, z], 0.016, 0.011, TIMBER, 6);
    for (let i = 0; i < 3; i++) { const f = i * 2.09 + 0.5; m.branch([Math.cos(f) * 0.09, -0.02, z + Math.sin(f) * 0.08], [0, 0.16, z], 0.012, 0.01, WOOD, 4); }
    m.branch([-0.15, 1.13, z], [0.15, 1.13, z], 0.009, 0.009, GOLD, 5, true);
    m.blob(0, 1.25, z, 0.024, 0.024, 0.024, 0, 1, GOLD, 0);
    // Svislá korouhev s pruhem a dvěma cípy.
    const q = (x: number, y: number): V3 => [x, y, z + 0.016 + 0.02 * Math.sin(y * 9)];
    for (let i = 0; i < 4; i++) { const [a, b] = [1.12 - i * 0.12, 1.12 - (i + 1) * 0.12]; for (const [x0, x1, s] of [[-0.14, -0.045, col], [-0.045, 0.045, IVORY], [0.045, 0.14, col]] as const) cloth(m, q(x0, b), q(x1, b), q(x1, a), q(x0, a), i % 2 ? tint(s, 0.95) : s); }
    for (const k of [-1, 1]) gore(m, q(k * 0.1, 0.52), k > 0 ? q(0.14, 0.64) : q(0, 0.64), k > 0 ? q(0, 0.64) : q(-0.14, 0.64), col);
  },
  dzbany_tabor(m, o) {
    const jar = (x: number, z: number, k: number, col: THREE.Color): void => { m.prism(x, z, 9, 0.03 * k, 0.075 * k, -0.01, 0.09 * k, () => col); m.prism(x, z, 9, 0.075 * k, 0.032 * k, 0.09 * k, 0.19 * k, () => tint(col, 1.06)); m.prism(x, z, 9, 0.032 * k, 0.042 * k, 0.19 * k, 0.225 * k, () => col); disc(m, x, z, 9, 0.034 * k, 0.222 * k, DARK); };
    jar(-0.28, 0.12, 1.15, c('#b5764a')); jar(-0.12, 0.17, 0.9, c('#c98f5c')); jar(-0.2, 0.28, 0.7, c('#3f8f8a'));
    // Trojnožka s koženým měchem.
    const [x, z] = [0.18, 0.18];
    for (let i = 0; i < 3; i++) { const f = i * 2.09 + 0.5; m.branch([x + Math.cos(f) * 0.15, -0.04, z + Math.sin(f) * 0.13], [x, 0.46, z], 0.011, 0.009, TIMBER); }
    m.blob(x, 0.25, z, 0.07, 0.095, 0.055, 0.06, o.seed, c('#7a5230'), 1); m.branch([x, 0.33, z], [x, 0.45, z], 0.012, 0.005, c('#5a3a22'), 4);
  },
};
