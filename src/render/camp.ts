import * as THREE from 'three';
import { alt, c, disc, type Draw, IRON, type Pool, RUGS, WOOD } from './clutterParts';
import { DARK, STONE, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';
import { FLAME } from './snow';
import { cloth, GEAR, gore, LINE_TENTS } from './campModels';

/** Tábor: ohně, vojenské stany a šlechtické stany, které se se sousedními spojí do jednoho. */

const EMBER = c('#e8722a');
const IVORY = c('#efe6d0');
const GOLD = c('#d9ac45');
const FELT = c('#e3d6ba');

/** Kde v modelu hoří a jak velkým plamenem; plameny se kreslí zvlášť, aby se mihotaly. */
export const FIRES: Record<string, [number, number, number, number][]> = {
  ohniste: [[0, 0.07, 0, 0.85]], ohen_kotlik: [[0, 0.06, 0, 0.6]], vatra: [[0, 0.3, 0, 2.1]], kos_ohen: [[0, 0.46, 0.17, 0.75]], rozen: [[0, 0.04, 0, 0.7]], pochoden: [[0, 0.62, 0.1, 0.45]],
  pochoden_hradba: [[0, 0.47, 0.015, 0.5]], kos_hradba: [[0, 0.3, 0.055, 0.95]],
};
/** Jazyky plamene od bodu nahoru; k = velikost. */
export function flames(m: MeshBuilder, x: number, y: number, z: number, k: number, seed: number): void {
  for (let i = 0; i < 6; i++) {
    const f = i * 1.05 + hash(seed, i);
    const r = i === 0 ? 0 : 0.055 * k;
    const h = k * (i === 0 ? 0.27 : 0.12 + 0.1 * hash(seed, i, 2));
    m.prism(x + Math.cos(f) * r, z + Math.sin(f) * r, 5, 0.036 * k, 0, y, y + h, () => (i % 2 ? EMBER : FLAME), f, true, [0.02 * k * Math.cos(f * 2), 0.02 * k * Math.sin(f * 2)]);
  }
}
function hearth(m: MeshBuilder, r: number, seed: number): void {
  for (let i = 0; i < 9; i++) { const f = (i / 9) * Math.PI * 2; m.blob(Math.cos(f) * r, 0.025, Math.sin(f) * r, 0.05, 0.04, 0.045, 0.2, seed + i, tint(STONE, 0.75 + 0.3 * hash(seed, i)), 0); }
  disc(m, 0, 0, 9, r, 0.012, c('#3a332c'));
  for (let i = 0; i < 5; i++) { const f = (i / 5) * Math.PI * 2 + 0.3; m.branch([Math.cos(f) * r * 0.85, 0.02, Math.sin(f) * r * 0.85], [0, 0.1, 0], 0.022, 0.014, i % 2 ? c('#4a3425') : WOOD, 5); }
}

/** Bod na straně d (pořadí SIDES): o od středu ven, u podél. */
const at = (d: number, o: number, u: number, y: number): V3 => (d === 0 ? [o, y, u] : d === 1 ? [-u, y, o] : d === 2 ? [-o, y, -u] : [u, y, -o]);
const ALONE: Pool = { joins: [false, false, false, false], corners: [false, false, false, false], center: { x: 0, z: 0, size: 1 }, door: 1 };

interface Tent { eave: number; peak: number; saddle: number; colors: [THREE.Color, THREE.Color]; trim: THREE.Color; ropes: boolean; entry(d: number): void; top(x: number, z: number, y: number, big: number): void }
/**
 * Díl stanu na jednom čtverci: uprostřed stožár, na volných stranách svislé stěny s volánem, k sousedům střecha plynule pokračuje.
 * Výšky na společné hraně vycházejí oběma dílům stejně, takže na sebe navazují v libovolném půdorysu.
 */
function tent(m: MeshBuilder, p: Pool, t: Tent): void {
  const R = 0.44;
  const out = (d: number): number => (p.joins[d] ? 0.5 : R);
  // Osm bodů obvodu: střed strany a za ním roh.
  const rim: V3[] = [];
  for (let d = 0; d < 4; d++) {
    const n = (d + 1) % 4;
    rim.push(at(d, out(d), 0, p.joins[d] ? t.saddle : t.eave), at(d, out(d), out(n), p.joins[d] && p.joins[n] && p.corners[d] ? t.saddle - 0.06 : t.eave));
  }
  const mid = (a: V3): V3 => [a[0] * 0.45, a[1] + (t.peak - a[1]) * 0.42, a[2] * 0.45];
  const peak: V3 = [0, t.peak, 0];
  for (let i = 0; i < 8; i++) {
    const [a, b] = [rim[i]!, rim[(i + 1) % 8]!];
    const col = t.colors[i % 2]!;
    gore(m, peak, mid(b), mid(a), col);
    cloth(m, a, mid(a), mid(b), b, col);
  }
  m.branch([0, -0.05, 0], [0, t.peak + 0.03, 0], 0.016, 0.014, TIMBER);
  for (let d = 0; d < 4; d++) {
    const [before, after] = [(d + 3) % 4, (d + 1) % 4];
    if (p.joins[d]) {
      // V koutě, kde stan uhýbá, drží střechu sloupek.
      if (p.joins[after] && !p.corners[d]) { const q = at(d, 0.48, 0.48, 0); m.branch([q[0], -0.05, q[2]], [q[0], t.eave + 0.02, q[2]], 0.018, 0.018, TIMBER); }
      continue;
    }
    const [u0, u1] = [-out(before), out(after)];
    const n = 6;
    const u = (i: number): number => u0 + ((u1 - u0) * i) / n;
    const open = p.door === d;
    for (let i = 0; i < n; i++) {
      if (open && (i === 2 || i === 3)) continue;
      cloth(m, at(d, R, u(i + 1), -0.06), at(d, R, u(i), -0.06), at(d, R, u(i), t.eave), at(d, R, u(i + 1), t.eave), t.colors[i % 2]!);
    }
    // Volán se zoubky.
    for (let i = 0; i < n * 2; i++) {
      const [a, b] = [u0 + ((u1 - u0) * i) / (n * 2), u0 + ((u1 - u0) * (i + 1)) / (n * 2)];
      const [y1, y0] = [t.eave + 0.012, t.eave - 0.05];
      cloth(m, at(d, R + 0.02, b, y0), at(d, R + 0.02, a, y0), at(d, R + 0.008, a, y1), at(d, R + 0.008, b, y1), i % 2 ? t.trim : t.colors[0]!);
      gore(m, at(d, R + 0.022, (a + b) / 2, y0 - 0.035), at(d, R + 0.022, a, y0), at(d, R + 0.022, b, y0), i % 2 ? t.trim : t.colors[0]!);
    }
    if (open) {
      // Vchod: tma uvnitř a rozhrnuté závěsy.
      m.quad(at(d, R - 0.02, u(4), -0.05), at(d, R - 0.02, u(2), -0.05), at(d, R - 0.02, u(2), t.eave), at(d, R - 0.02, u(4), t.eave), DARK);
      for (const [i, k] of [[2, 1], [4, -1]] as const) { const q = u(i); gore(m, at(d, R + 0.015, q, t.eave), at(d, R + 0.015, q + k * 0.1, t.eave), at(d, R + 0.015, q, 0.05), tint(t.trim, 1.1)); gore(m, at(d, R + 0.015, q + k * 0.1, t.eave), at(d, R + 0.015, q, t.eave), at(d, R + 0.015, q, 0.05), tint(t.trim, 1.1)); }
      t.entry(d);
    }
    if (t.ropes && !p.joins[after]) { const [a, b] = [at(d, R, R, t.eave), at(d, 0.505, 0.5, 0)]; m.branch(a, b, 0.004, 0.004, c('#c9b083'), 3); m.box(b[0], b[2], 0.02, 0.02, -0.05, 0.05, TIMBER); }
  }
  t.top(0, 0, t.peak, 0);
  if (p.center && (p.center.x !== 0 || p.center.z !== 0 || p.center.size > 1)) t.top(p.center.x, p.center.z, p.center.x === 0 && p.center.z === 0 ? t.peak : t.saddle, p.center.size);
}
/** Ozdoba na stožáru s praporcem; big > 0 je hlavní stožár spojeného stanu. */
function pennant(m: MeshBuilder, x: number, z: number, y: number, big: number, col: THREE.Color): void {
  const h = big > 0 ? 0.36 + 0.08 * big : 0.24;
  m.branch([x, y - 0.05, z], [x, y + h, z], 0.01, 0.007, TIMBER, 5);
  m.blob(x, y + 0.03, z, 0.028, 0.028, 0.028, 0, 1, GOLD, 0);
  m.blob(x, y + h, z, 0.014, 0.014, 0.014, 0, 1, GOLD, 0);
  const [a, L] = [y + h - 0.02, big > 0 ? 0.26 : 0.17];
  for (const k of [-1, 1]) gore(m, [x, a - 0.045 * k, z], [x + L * (k < 0 ? 1 : 0.85), a - 0.05, z + 0.03], [x, a - (k > 0 ? 0.0 : 0.1), z], col);
}

/** Kulatá jurta přes čtyři čtverce: mřížová stěna s vyšívanými pásy, plstěná kupole a kruh na kouř. */
function yurt(m: MeshBuilder, x: number, z: number, seed: number): void {
  const [n, r, wall] = [20, 0.92, 0.52];
  const main = RUGS[seed % RUGS.length]!;
  const other = RUGS[(seed + 2) % RUGS.length]!;
  const p = (i: number, q: number, y: number): V3 => { const f = ((i + 0.5) / n) * Math.PI * 2; return [x + Math.cos(f) * q, y, z + Math.sin(f) * q]; };
  const band = (y0: number, y1: number, q: number, col: (i: number) => THREE.Color): void => { for (let i = 0; i < n; i++) if (Math.abs(i - (n / 4 - 0.5)) > 1) m.quad(p(i + 1, q, y0), p(i, q, y0), p(i, q, y1), p(i + 1, q, y1), col(i)); };
  const door = (i: number): boolean => Math.abs(i - (n / 4 - 0.5)) <= 1;
  band(-0.08, wall, r, (i) => alt(FELT, i, 0.03));
  band(0.03, 0.1, r + 0.008, () => main);
  band(wall - 0.13, wall - 0.03, r + 0.008, (i) => (i % 2 ? main : other));
  // Kosočtverce na pásech a křížení mřížoví.
  for (let i = 0; i < n; i++) {
    if (door(i)) continue;
    const g = (t: number, y: number): V3 => { const [a, b] = [p(i, r + 0.013, y), p(i + 1, r + 0.013, y)]; return [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]; };
    m.quad(g(0.5, wall - 0.125), g(0.25, wall - 0.08), g(0.5, wall - 0.035), g(0.75, wall - 0.08), GOLD);
    m.branch(g(0, 0.11), g(1, wall - 0.14), 0.007, 0.007, tint(FELT, 0.72), 3);
    m.branch(g(1, 0.11), g(0, wall - 0.14), 0.007, 0.007, tint(FELT, 0.72), 3);
  }
  // Kupole.
  const rings: [number, number][] = [[r + 0.05, wall - 0.03], [r * 0.82, wall + 0.24], [r * 0.52, wall + 0.42], [r * 0.2, wall + 0.52]];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const [[a, ya], [b, yb]] = [rings[k]!, rings[k + 1]!]; m.quad(p(i + 1, a, ya), p(i, a, ya), p(i, b, yb), p(i + 1, b, yb), k === 1 && i % 2 ? tint(main, 1.1) : alt(tint(FELT, 1.05), i, 0.03)); }
  for (let i = 0; i < n; i++) m.quad(p(i, r, wall - 0.03), p(i, r + 0.05, wall - 0.03), p(i + 1, r + 0.05, wall - 0.03), p(i + 1, r, wall - 0.03), tint(FELT, 0.6));
  for (let i = 0; i < n; i += 2) m.branch(p(i, r + 0.052, wall), p(i, r * 0.21, wall + 0.53), 0.008, 0.006, other, 3);
  m.prism(x, z, 10, r * 0.2, r * 0.2, wall + 0.5, wall + 0.58, (i) => (i % 2 ? main : GOLD), 0, false);
  disc(m, x, z, 10, r * 0.19, wall + 0.56, DARK);
  // Vyřezávané dveře s rohoží.
  const dz = z + r * 0.965;
  m.box(x, dz - 0.03, 0.62, 0.05, -0.05, wall + 0.02, tint(FELT, 0.95));
  m.box(x, dz, 0.36, 0.05, -0.05, 0.47, TIMBER);
  for (const k of [-1, 1]) { m.box(x + k * 0.075, dz + 0.026, 0.135, 0.02, 0.01, 0.43, main); m.box(x + k * 0.075, dz + 0.038, 0.07, 0.008, 0.1, 0.35, GOLD); }
  m.box(x, dz + 0.1, 0.34, 0.16, -0.02, 0.012, other);
}

/** Látkový pavilon přes devět čtverců: střecha na sloupech, stěny jen ze svázaných závěsů, uvnitř koberec a prostřený stůl. */
function pavilion(m: MeshBuilder, x: number, z: number, col: THREE.Color, seed: number, desert = false): void {
  const pale = desert ? c('#dcc08c') : IVORY;
  const R = 1.4;
  const SIDE = 6;
  const N = SIDE * 4;
  /** Bod obvodu čtverce: i jde dokola, k zmenšuje ke středu, kde se půdorys zaoblí. */
  const p = (i: number, k: number, y: number): V3 => {
    const e = ((i % N) + N) % N;
    const q = at(Math.floor(e / SIDE), R, -R + (2 * R * (e % SIDE)) / SIDE, y);
    const l = Math.hypot(q[0], q[2]);
    const round = 1 + ((R * 1.12) / l - 1) * (1 - k);
    return [x + q[0] * k * round, y, z + q[2] * k * round];
  };
  // Gotický pavilon je špičatý, sultánův stan má nižší střechu s boulí jako cibule.
  const rings: [number, number][] = desert ? [[1, 0.72], [0.74, 0.84], [0.5, 0.96], [0.4, 1.2], [0.3, 1.42], [0.14, 1.62], [0.03, 1.9]] : [[1, 0.82], [0.7, 0.98], [0.42, 1.22], [0.2, 1.52], [0.04, 1.9]];
  const drop = desert ? 0.1 : 0;
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < N; i++) {
    const [[k0, y0], [k1, y1]] = [rings[r]!, rings[r + 1]!];
    cloth(m, p(i, k0, y0), p(i, k1, y1), p(i + 1, k1, y1), p(i + 1, k0, y0), i % 2 ? col : pale);
  }
  // Zlatý lem na zlomu střechy a volán se zoubky kolem dokola.
  for (let i = 0; i < N; i++) m.branch(p(i, 0.7, desert ? 0.868 : 0.985), p(i + 1, 0.7, desert ? 0.868 : 0.985), 0.011, 0.011, GOLD, 4);
  for (let i = 0; i < N * 2; i++) {
    const half = (j: number, k: number, y: number): V3 => { const [a, b] = [p(Math.floor(j / 2), k, y), p(Math.floor(j / 2) + 1, k, y)]; return j % 2 ? [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2] : a; };
    const [a, b, a1, b1] = [half(i, 1.005, 0.83 - drop), half(i + 1, 1.005, 0.83 - drop), half(i, 1.018, 0.72 - drop), half(i + 1, 1.018, 0.72 - drop)];
    const c2 = i % 2 ? GOLD : col;
    cloth(m, a1, a, b, b1, c2);
    gore(m, [(a1[0] + b1[0]) / 2, 0.66 - drop, (a1[2] + b1[2]) / 2], a1, b1, c2);
  }
  // Sloupy: po třetinách stran, v rozích silnější s praporcem, a stožár uprostřed.
  for (let d = 0; d < 4; d++) for (let j = 0; j < 3; j++) {
    const q = at(d, R - 0.03, -R + 0.03 + (j * (2 * R - 0.06)) / 3, 0);
    const [px, pz] = [x + q[0], z + q[2]];
    const big = j === 0;
    m.branch([px, -0.06, pz], [px, 0.83 - drop, pz], big ? 0.028 : 0.02, big ? 0.024 : 0.018, TIMBER, 6);
    m.prism(px, pz, 6, 0.036, 0.036, 0.5, 0.53, () => GOLD);
    // Závěs svázaný ke sloupu: nahoře široký, v pase stažený.
    const next = at((d + 1) % 4, 1, 0, 0);
    for (const s of big ? [1] : [1, -1]) {
      const [ux, uz] = [next[0] * s, next[2] * s];
      const [top, waist, foot]: V3[] = [[px + ux * 0.26, 0.8 - drop, pz + uz * 0.26], [px + ux * 0.05, 0.42, pz + uz * 0.05], [px + ux * 0.13, 0.03, pz + uz * 0.13]] as V3[];
      cloth(m, [px, 0.42, pz], [px, 0.8 - drop, pz], top!, waist!, j % 2 ? col : pale);
      cloth(m, [px, 0.03, pz], [px, 0.42, pz], waist!, foot!, j % 2 ? col : pale);
    }
    if (big) {
      const out: V3 = [px + Math.sign(q[0]) * 0.08, 0, pz + Math.sign(q[2]) * 0.08];
      m.branch([px, 0.82 - drop, pz], [out[0], 0, out[2]], 0.005, 0.005, c('#c9b083'), 3);
      m.box(out[0], out[2], 0.025, 0.025, -0.05, 0.06, TIMBER);
      pennant(m, px, pz, 0.84 - drop, 0, col);
    }
  }
  m.branch([x, -0.05, z], [x, 1.94, z], 0.034, 0.024, TIMBER, 8);
  for (const y of [0.35, 0.7, 1.05]) m.prism(x, z, 8, 0.042, 0.042, y, y + 0.03, () => GOLD);
  pennant(m, x, z, 1.92, 2.2, col);
  // Vnitřek: koberec, stůl kolem stožáru, křeslo a truhlice.
  m.box(x, z, 2.3, 2.3, 0, 0.008, RUGS[seed % RUGS.length]!);
  m.box(x, z, 2.14, 2.14, 0.008, 0.011, GOLD);
  m.box(x, z, 2.06, 2.06, 0.011, 0.014, tint(RUGS[seed % RUGS.length]!, 0.8));
  m.prism(x, z, 10, 0.36, 0.36, 0.235, 0.26, (i) => alt(WOOD, i, 0.05));
  m.prism(x, z, 10, 0.4, 0.37, 0.16, 0.262, () => IVORY, 0, false);
  for (let i = 0; i < 6; i++) { const f = i * 1.047 + 0.3; const [a, b] = [x + Math.cos(f) * 0.26, z + Math.sin(f) * 0.26]; m.prism(a, b, 6, 0.014, 0.024, 0.262, 0.31, () => GOLD); }
  for (const f of [0.9, 2.6, 4.1]) { const [a, b] = [x + Math.cos(f) * 0.17, z + Math.sin(f) * 0.17]; m.prism(a, b, 7, 0.05, 0.05, 0.262, 0.27, () => tint(IRON, 1.7)); m.blob(a, 0.285, b, 0.034, 0.02, 0.028, 0.15, seed, c('#b5743c'), 0); }
  for (const f of [1.6, 3.4, 5]) { const [a, b] = [x + Math.cos(f) * 0.56, z + Math.sin(f) * 0.56]; m.box(a, b, 0.16, 0.16, 0.13, 0.15, WOOD, -f); for (const k of [-1, 1]) for (const e of [-1, 1]) m.box(a + k * 0.06, b + e * 0.06, 0.02, 0.02, 0, 0.13, TIMBER); }
  { const [a, b] = [x, z - 0.72]; m.box(a, b, 0.3, 0.24, 0, 0.17, tint(WOOD, 0.8)); m.box(a, b, 0.25, 0.2, 0.17, 0.195, col); m.box(a, b - 0.11, 0.3, 0.04, 0.17, 0.52, tint(WOOD, 0.8)); m.box(a, b - 0.087, 0.22, 0.012, 0.22, 0.47, col); for (const k of [-1, 1]) { m.box(a + k * 0.14, b, 0.03, 0.22, 0.26, 0.285, GOLD); m.blob(a + k * 0.14, 0.54, b - 0.11, 0.024, 0.024, 0.024, 0, 1, GOLD, 0); } }
  m.box(x + 0.86, z - 0.8, 0.36, 0.2, 0, 0.17, WOOD); m.box(x + 0.86, z - 0.8, 0.38, 0.22, 0.17, 0.2, tint(WOOD, 0.75)); m.box(x + 0.86, z - 0.69, 0.05, 0.02, 0.1, 0.18, GOLD);
}

/** Velký kulatý stan přes čtyři čtverce: svislé stěny v pruzích, volán a vysoká špičatá střecha. */
function marquee(m: MeshBuilder, x: number, z: number, col: THREE.Color): void {
  const [n, r, wall] = [24, 0.9, 0.56];
  const p = (i: number, q: number, y: number): V3 => { const f = (i / n) * Math.PI * 2; return [x + Math.cos(f) * q, y, z + Math.sin(f) * q]; };
  const stripe = (i: number): THREE.Color => (Math.floor(i / 2) % 2 ? col : IVORY);
  // Dva dílky na jih jsou rozhrnutý vchod.
  const door = (i: number): boolean => i === n / 4 - 1 || i === n / 4;
  const rings: [number, number][] = [[r + 0.03, wall], [r * 0.66, wall + 0.3], [r * 0.34, wall + 0.68], [r * 0.12, wall + 1.06], [0.02, wall + 1.3]];
  for (let i = 0; i < n; i++) {
    if (!door(i)) cloth(m, p(i + 1, r, -0.06), p(i, r, -0.06), p(i, r, wall), p(i + 1, r, wall), stripe(i)); else m.quad(p(i + 1, r - 0.03, -0.05), p(i, r - 0.03, -0.05), p(i, r - 0.03, wall), p(i + 1, r - 0.03, wall), DARK);
    for (let k = 0; k + 1 < rings.length; k++) { const [[a, ya], [b, yb]] = [rings[k]!, rings[k + 1]!]; cloth(m, p(i + 1, a, ya), p(i, a, ya), p(i, b, yb), p(i + 1, b, yb), stripe(i)); }
    const t = i % 2 ? GOLD : col;
    cloth(m, p(i + 1, r + 0.045, wall - 0.08), p(i, r + 0.045, wall - 0.08), p(i, r + 0.03, wall + 0.01), p(i + 1, r + 0.03, wall + 0.01), t);
    gore(m, p(i + 0.5, r + 0.047, wall - 0.13), p(i, r + 0.045, wall - 0.08), p(i + 1, r + 0.045, wall - 0.08), t);
    m.branch(p(i, r * 0.66, wall + 0.305), p(i + 1, r * 0.66, wall + 0.305), 0.009, 0.009, GOLD, 3);
    if (i % 3 === 0) { const [a, b] = [p(i, r + 0.02, wall), p(i, r + 0.09, 0)]; m.branch(a, b, 0.004, 0.004, c('#c9b083'), 3); m.box(b[0], b[2], 0.022, 0.022, -0.05, 0.05, TIMBER); }
  }
  for (const k of [-1, 1]) { const u = x + k * 0.235; const q = z + r + 0.005; cloth(m, [u - k * 0.02, 0, q], [u - k * 0.02, wall, q], [u - k * 0.2, wall, q + 0.01], [u - k * 0.05, 0.25, q + 0.03], tint(col, 1.08)); m.branch([u, -0.05, q + 0.02], [u, wall + 0.02, q + 0.02], 0.016, 0.014, GOLD, 5); }
  m.box(x, z + r + 0.08, 0.36, 0.2, -0.02, 0.012, RUGS[0]!);
  m.branch([x, wall + 1, z], [x, wall + 1.34, z], 0.02, 0.016, TIMBER, 6);
  pennant(m, x, z, wall + 1.32, 1.8, col);
}

/** Šíp opřený o kraj vědra; pakl s dehtem na špičce. */
function fireArrow(m: MeshBuilder, x: number, z: number, y: number, f: number, h: number): void {
  const tip: V3 = [x + Math.cos(f) * 0.045, y + h, z + Math.sin(f) * 0.045];
  m.branch([x, y, z], tip, 0.004, 0.004, c('#c8a878'), 3);
  m.blob(...tip, 0.012, 0.02, 0.012, 0, 1, c('#2f2722'), 0);
}

export const CAMP: Record<string, Draw> = {
  ...LINE_TENTS,
  ...GEAR,
  rozen(m, o) { GEAR.rozen!(m, o); if (!o.cold) flames(m, ...FIRES.rozen![0]!, o.seed); },
  pochoden_hradba(m, o) {
    // Železná objímka u zábradlí a v ní smolná louč nakloněná ven.
    m.branch([0, -0.03, 0.04], [0, 0.42, 0.015], 0.013, 0.017, TIMBER, 6);
    for (const y of [0.06, 0.15]) { m.box(0, 0.032, 0.045, 0.045, y, y + 0.018, IRON); m.box(0, 0.005, 0.02, 0.05, y, y + 0.018, IRON); }
    m.prism(0, 0.015, 7, 0.02, 0.04, 0.4, 0.49, (i) => alt(c('#6b5038'), i));
    m.prism(0, 0.015, 7, 0.034, 0.034, 0.425, 0.44, () => IRON);
    if (!o.cold) flames(m, ...FIRES.pochoden_hradba![0]!, o.seed);
  },
  kos_hradba(m, o) {
    const z = 0.055;
    for (let i = 0; i < 3; i++) { const f = (i / 3) * Math.PI * 2 + Math.PI / 2; m.branch([Math.cos(f) * 0.08, -0.02, z + Math.sin(f) * 0.08], [Math.cos(f) * 0.045, 0.2, z + Math.sin(f) * 0.045], 0.01, 0.01, IRON); }
    for (const [y, r] of [[0.19, 0.05], [0.26, 0.075], [0.33, 0.092]] as const) for (let i = 0; i < 8; i++) { const p = (k: number): V3 => { const f = (k / 8) * Math.PI * 2; return [Math.cos(f) * r, y, z + Math.sin(f) * r]; }; m.branch(p(i), p(i + 1), 0.007, 0.007, IRON, 3); }
    for (let i = 0; i < 8; i++) { const f = (i / 8) * Math.PI * 2; m.branch([Math.cos(f) * 0.05, 0.19, z + Math.sin(f) * 0.05], [Math.cos(f) * 0.094, 0.35, z + Math.sin(f) * 0.094], 0.006, 0.006, IRON, 3); }
    m.prism(0, z, 8, 0.046, 0.074, 0.2, 0.29, () => c('#4a2a1c'));
    if (!o.cold) flames(m, ...FIRES.kos_hradba![0]!, o.seed);
    // Vědro se šípy omotanými koudelí, hrnec smoly a luk opřený o cimbuří.
    m.prism(0.18, 0.035, 8, 0.042, 0.05, 0, 0.13, (i) => alt(WOOD, i));
    m.prism(0.18, 0.035, 8, 0.052, 0.052, 0.09, 0.105, () => IRON);
    for (let i = 0; i < 7; i++) fireArrow(m, 0.18, 0.035, 0.06, i * 0.9, 0.24 + 0.03 * hash(o.seed, i));
    m.prism(-0.17, 0.045, 8, 0.036, 0.05, 0, 0.07, () => IRON);
    disc(m, -0.17, 0.045, 8, 0.042, 0.068, c('#17130f'));
    const bow = (t: number): V3 => [-0.17 + 0.05 * Math.cos((t - 0.5) * Math.PI), 0.02 + 0.44 * t, -0.01];
    for (let i = 0; i < 6; i++) m.branch(bow(i / 6), bow((i + 1) / 6), 0.008, 0.008, TIMBER, 4);
    m.branch(bow(0), bow(1), 0.002, 0.002, IVORY, 3);
  },
  ohniste(m, o) {
    hearth(m, 0.17, o.seed);
    if (!o.cold) flames(m, ...FIRES.ohniste![0]!, o.seed);
    // Klády k sezení.
    m.branch([-0.2, 0.05, 0.36], [0.2, 0.05, 0.38], 0.05, 0.05, WOOD, 7);
    m.branch([-0.38, 0.05, -0.18], [-0.36, 0.05, 0.16], 0.05, 0.05, tint(WOOD, 0.85), 7);
  },
  ohen_kotlik(m, o) {
    hearth(m, 0.16, o.seed);
    if (!o.cold) flames(m, ...FIRES.ohen_kotlik![0]!, o.seed);
    for (let i = 0; i < 3; i++) { const f = (i / 3) * Math.PI * 2 + 0.5; m.branch([Math.cos(f) * 0.27, -0.04, Math.sin(f) * 0.27], [0, 0.62, 0], 0.014, 0.011, TIMBER); }
    m.branch([0, 0.6, 0], [0, 0.36, 0], 0.005, 0.005, IRON, 3);
    m.prism(0, 0, 9, 0.055, 0.095, 0.21, 0.27, () => IRON, 0, false);
    m.prism(0, 0, 9, 0.095, 0.085, 0.27, 0.35, () => tint(IRON, 0.85), 0, false);
    disc(m, 0, 0, 9, 0.085, 0.335, c('#a8743a'));
    m.branch([0.02, 0.33, 0.01], [0.1, 0.47, 0.03], 0.007, 0.007, WOOD, 4);
  },
  vatra(m, o) {
    // Hranice do kříže a kolem opřené klády.
    for (let k = 0; k < 4; k++) for (const e of [-0.13, 0.13]) { const y = 0.04 + k * 0.075; if (k % 2) m.branch([e, y, -0.23], [e, y, 0.23], 0.036, 0.036, tint(WOOD, 0.8 + 0.1 * k), 6); else m.branch([-0.23, y, e], [0.23, y, e], 0.036, 0.036, tint(WOOD, 0.85), 6); }
    for (let i = 0; i < 7; i++) { const f = (i / 7) * Math.PI * 2; m.branch([Math.cos(f) * 0.31, -0.02, Math.sin(f) * 0.31], [Math.cos(f) * 0.05, 0.56, Math.sin(f) * 0.05], 0.026, 0.017, i % 2 ? c('#4a3425') : WOOD, 5); }
    if (!o.cold) flames(m, ...FIRES.vatra![0]!, o.seed);
    for (let i = 0; i < 12; i++) { const f = (i / 12) * Math.PI * 2; m.blob(Math.cos(f) * 0.41, 0.02, Math.sin(f) * 0.41, 0.05, 0.04, 0.05, 0.2, o.seed + i, tint(STONE, 0.75 + 0.3 * hash(o.seed, i)), 0); }
  },
  kos_ohen(m, o) {
    const z = 0.17;
    for (let i = 0; i < 3; i++) { const f = (i / 3) * Math.PI * 2 + Math.PI / 2; m.branch([Math.cos(f) * 0.13, -0.04, z + Math.sin(f) * 0.13], [Math.cos(f) * 0.05, 0.34, z + Math.sin(f) * 0.05], 0.012, 0.012, IRON); }
    for (const [y, r] of [[0.33, 0.06], [0.42, 0.09], [0.5, 0.11]] as const) for (let i = 0; i < 8; i++) { const p = (k: number): V3 => { const f = (k / 8) * Math.PI * 2; return [Math.cos(f) * r, y, z + Math.sin(f) * r]; }; m.branch(p(i), p(i + 1), 0.008, 0.008, IRON, 3); }
    for (let i = 0; i < 8; i++) { const f = (i / 8) * Math.PI * 2; m.branch([Math.cos(f) * 0.06, 0.33, z + Math.sin(f) * 0.06], [Math.cos(f) * 0.112, 0.53, z + Math.sin(f) * 0.112], 0.007, 0.007, IRON, 3); }
    m.prism(0, z, 8, 0.055, 0.09, 0.34, 0.46, () => c('#4a2a1c'));
    if (!o.cold) flames(m, ...FIRES.kos_ohen![0]!, o.seed);
  },
  pochoden(m, o) {
    m.branch([0, -0.08, 0.1], [0, 0.56, 0.1], 0.016, 0.02, TIMBER, 6);
    m.prism(0, 0.1, 7, 0.022, 0.042, 0.54, 0.64, (i) => alt(c('#6b5038'), i));
    m.prism(0, 0.1, 7, 0.036, 0.036, 0.57, 0.585, () => IRON);
    if (!o.cold) flames(m, ...FIRES.pochoden![0]!, o.seed);
  },
  stan_gotika(m, o) {
    const p = o.pool ?? ALONE;
    const col = [c('#a8322f'), c('#2f5a94'), c('#2f6d4a')][(p.tone ?? o.seed) % 3]!;
    if (p.pavilion) { if (p.center) pavilion(m, p.center.x, p.center.z, col, p.tone ?? o.seed); return; }
    if (p.round) { if (p.center) marquee(m, p.center.x, p.center.z, col); return; }
    tent(m, p, {
      eave: 0.42, peak: 0.92, saddle: 0.74, colors: [IVORY, col], trim: GOLD, ropes: true,
      entry(d) {
        // Lomený oblouk nad vchodem a dva štíty vedle něj.
        for (const k of [-1, 1]) { m.branch(at(d, 0.47, k * 0.15, 0), at(d, 0.47, k * 0.15, 0.3), 0.012, 0.012, GOLD); m.branch(at(d, 0.47, k * 0.15, 0.3), at(d, 0.47, 0, 0.47), 0.012, 0.012, GOLD); }
        for (const k of [-1, 1]) { const u = k * 0.29; const q = (e: number, y: number): V3 => at(d, 0.468, u + e, y); m.quad(q(0.055, 0.17), q(-0.055, 0.17), q(-0.055, 0.28), q(0.055, 0.28), col); m.tri(q(0, 0.09), q(-0.055, 0.17), q(0.055, 0.17), col); m.quad(q(0.012, 0.13), q(-0.012, 0.13), q(-0.012, 0.28), q(0.012, 0.28), GOLD); }
      },
      top: (x, z, y, big) => pennant(m, x, z, y, big, col),
    });
  },
  stan_arab(m, o) {
    const p = o.pool ?? ALONE;
    if (p.round) { if (p.center) yurt(m, p.center.x, p.center.z, p.tone ?? o.seed); return; }
    const col = [c('#8f3a2c'), c('#2f7d78'), c('#b5762c')][(p.tone ?? o.seed) % 3]!;
    if (p.pavilion) { if (p.center) pavilion(m, p.center.x, p.center.z, col, p.tone ?? o.seed, true); return; }
    tent(m, p, {
      eave: 0.34, peak: 0.72, saddle: 0.6, colors: [c('#d9bf8f'), col], trim: c('#3a2c28'), ropes: true,
      entry(d) {
        // Koberec před vchodem a polštáře.
        const [a, b, e, f] = [at(d, 0.51, 0.14, 0.014), at(d, 0.51, -0.14, 0.014), at(d, 0.4, -0.14, 0.014), at(d, 0.4, 0.14, 0.014)];
        m.quad(a, b, e, f, RUGS[(o.seed + 1) % RUGS.length]!);
        for (const k of [-1, 1]) { const q = at(d, 0.47, k * 0.24, 0); m.box(q[0], q[2], 0.06, 0.06, 0, 0.05, RUGS[(o.seed + 2 + k) % RUGS.length]!, 0.4); }
      },
      top(x, z, y, big) {
        m.branch([x, y - 0.04, z], [x, y + (big ? 0.24 : 0.14), z], 0.009, 0.007, TIMBER, 5);
        const h = y + (big ? 0.27 : 0.17);
        for (let i = 0; i < 6; i++) { const g = (k: number): V3 => { const f = Math.PI * (0.75 + (k / 6) * 1.5); return [x + Math.cos(f) * 0.035, h + Math.sin(f) * 0.035, z]; }; m.branch(g(i), g(i + 1), 0.008, 0.008, GOLD, 4); }
      },
    });
  },
  pokryvky(m, o) {
    // Dvě až tři lůžka z dek, u hlavy ranec, vedle nich výstroj.
    const n = 2 + (o.seed % 2);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.27;
      const z = 0.03 * (hash(o.seed, i) - 0.5);
      const col = [c('#7a4a3a'), c('#5c6b52'), c('#8a7a5c'), c('#4f5f78')][Math.floor(hash(o.seed, i, 2) * 4)]!;
      m.box(x, z, 0.21, 0.56, -0.02, 0.014, c('#c4b48c'));
      m.box(x, z + 0.07, 0.2, 0.4, 0.014, 0.034, col);
      m.box(x, z - 0.1, 0.2, 0.07, 0.034, 0.044, tint(col, 1.25));
      m.branch([x - 0.075, 0.05, z - 0.22], [x + 0.075, 0.05, z - 0.22], 0.04, 0.04, tint(col, 0.8), 7);
    }
    const e = (n * 0.27) / 2 + 0.03;
    if (hash(o.seed, 8) < 0.6) { m.prism(-e, -0.3, 10, 0.075, 0.075, 0.0, 0.02, (i) => (i % 2 ? c('#a8322f') : IVORY)); m.blob(-e, 0.024, -0.3, 0.02, 0.014, 0.02, 0, 1, IRON, 0); }
    m.branch([e - 0.03, 0.02, 0.22], [e - 0.03, 0.02, -0.12], 0.008, 0.006, tint(IRON, 1.6), 4);
    m.branch([e - 0.08, 0.022, -0.12], [e + 0.02, 0.022, -0.12], 0.007, 0.007, GOLD, 4);
  },
};
