import * as THREE from 'three';
import type { BodyStuff } from '../sim/houses';
import { arched, bar, block, DARK, FOUNDATION, FRAME, panel, PLINTH, type Seg, spot, STONE, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, paint, Surface, surfaceOf, type V3, wood } from './meshBuilder';
import { PANES } from './snow';

/**
 * Kaple ze dřeva, hrázdění a vepřovic. Půdorys, lodě a závěr mají společné s kostelem (church.ts),
 * odtud pocházejí stěny, malá okna, vchody, věžičky a náboženské prvky. Klenutá gotika zůstává kameni a cihle.
 */

export type ChapelStuff = Exclude<BodyStuff, 'stone'>;
/** Každý materiál má tři druhy kaplí; pořadí odpovídá variantě ze semínka domu. */
export const CHAPELS: Record<ChapelStuff, [string, string, string]> = {
  wood: ['roubená kaple se stanovou věžičkou', 'roubený kostelík s jehlou', 'sloupový kostel se stupňovitými střechami'],
  frame: ['hrázděná kaple s jehlou', 'hrázděná kaple se zvoničkou', 'hrázděná kaple se stanovou stříškou'],
  mud: ['bílená kaple se zvonovým štítem', 'hliněná kaple s oblou věžičkou', 'bílená kaple s modrou podrovnávkou a jehlancem'],
};
export const chapelKind = (unit: number): 0 | 1 | 2 => Math.floor(hash(unit, 151) * 3) as 0 | 1 | 2;

const GOLD = new THREE.Color('#c9a54a');
const BRONZE = new THREE.Color('#a9803c');
const LIME = new THREE.Color('#f1ead9');
const BLUE = new THREE.Color('#4f79ad');
const GLASS = PANES[0]!;
const SHINGLE = wood('#6e5a48');
const ROBES = ['#8f3b46', '#3c5f8f', '#5b7a55'].map((c) => new THREE.Color(c));

/** Střecha dřevěné kaple je ze šindele, hliněné s oblou věžičkou z došků, ostatní z tašek. */
export function chapelRoof(stuff: ChapelStuff, unit: number, roof: THREE.Color): THREE.Color {
  if (stuff === 'wood') return paint(new THREE.Color('#7d6651').multiplyScalar(0.92 + 0.2 * hash(unit, 152)), Surface.Roof);
  if (stuff === 'mud' && chapelKind(unit) === 1) return paint(new THREE.Color('#b0925a'), Surface.Roof);
  return roof;
}
export function chapelColor(stuff: ChapelStuff, unit: number, c: THREE.Color): THREE.Color {
  if (stuff === 'mud' && chapelKind(unit) !== 1) return paint(c.clone().lerp(LIME, 0.82), surfaceOf(c));
  if (stuff === 'wood' && chapelKind(unit) === 2) return tint(c, 0.86);
  return c;
}

/** Zeď kaple: roubení, svislá prkna, hrázdění nebo líčená hlína; foot je výška kamenného soklu. */
export function chapelWall(m: MeshBuilder, s: Seg, y0: number, y1: number, stuff: ChapelStuff, kind: number, c: THREE.Color, seed: number, foot: number, corners = true): void {
  if (y1 - y0 < 0.01) return;
  if (foot > y0) {
    const f = Math.min(foot, y1);
    panel(m, s, 0, s.len, y0, f, 0, FOUNDATION);
    block(m, s, -0.02, s.len + 0.02, -0.02, 0.03, y0, f, FOUNDATION);
    y0 = f;
    if (y1 - y0 < 0.02) return;
  }
  const h = y1 - y0;
  if (stuff === 'wood' && kind !== 2) {
    // Kulatina: klády se v rozích kříží, proto každá druhá přečnívá.
    const n = Math.max(2, Math.round(h / 0.095));
    panel(m, s, 0, s.len, y0, y1, 0, tint(c, 0.62));
    for (let i = 0; i < n; i++) {
      const [a, b] = [y0 + (h * i) / n, y0 + (h * (i + 1)) / n];
      const over = corners && s.len > 0.4 ? (i % 2 ? 0.035 : 0) : -0.002;
      block(m, s, -over, s.len + over, -0.03, 0.008, a + 0.006, b - 0.006, tint(c, 0.92 + 0.2 * hash(seed, i, 153)));
    }
    return;
  }
  if (stuff === 'wood') {
    const n = Math.max(1, Math.round(s.len / 0.1));
    const board = paint(c.clone(), Surface.Wood);
    for (let i = 0; i < n; i++) panel(m, s, (i * s.len) / n, ((i + 1) * s.len) / n, y0, y1, 0, tint(board, 0.86 + 0.26 * hash(seed, i, 154)));
    for (let i = 0; i <= n; i++) { const u = (i * s.len) / n; panel(m, s, Math.max(0, u - 0.009), Math.min(s.len, u + 0.009), y0, y1, 0.012, TIMBER); }
    for (const y of [y0, y1 - 0.05]) block(m, s, 0, s.len, 0, 0.026, y, y + 0.05, TIMBER);
    if (corners) for (const u of [0.02, s.len - 0.02]) block(m, s, u - 0.04, u + 0.04, -0.03, 0.035, y0, y1, TIMBER);
    return;
  }
  panel(m, s, 0, s.len, y0, y1, 0, c);
  if (stuff === 'mud') {
    if (kind === 2) { panel(m, s, 0, s.len, y0, Math.min(y1, y0 + 0.17), 0.006, BLUE); panel(m, s, 0, s.len, y0 + 0.17, Math.min(y1, y0 + 0.185), 0.007, tint(BLUE, 0.7)); }
    // Nerovnosti ručně hlazené omítky.
    for (let i = 0; i < Math.round(s.len * 4); i++) { const u = hash(seed, i, 155) * (s.len - 0.2); const y = y0 + 0.22 + hash(seed, i, 156) * (h - 0.35); if (u > 0 && h > 0.45) panel(m, s, u, u + 0.2, y, y + 0.03, 0.004, tint(c, hash(seed, i, 157) > 0.5 ? 1.04 : 0.95)); }
    return;
  }
  // Hrázdění: sloupky, ližiny po podlažích a podle druhu kaple vzpěry, ondřejské kříže nebo kosočtverce.
  const rows = Math.max(1, Math.round(h / 0.62));
  const cols = Math.max(1, Math.round(s.len / 0.36));
  const [dy, du] = [h / rows, s.len / cols];
  for (let r = 0; r <= rows; r++) { const y = Math.min(y1 - 0.045, y0 + r * dy); panel(m, s, 0, s.len, y, y + 0.045, 0.014, TIMBER); }
  for (let i = 0; i <= cols; i++) { const u = Math.min(s.len - 0.02, Math.max(0.02, i * du)); panel(m, s, u - 0.02, u + 0.02, y0, y1, 0.012, TIMBER); }
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const [u, y] = [i * du + 0.02, y0 + r * dy + 0.045];
    const [v, z] = [u + du - 0.04, y + Math.min(dy - 0.06, 0.28)];
    if (kind === 0 && (i === 0 || i === cols - 1)) { if (i === 0) bar(m, s, [u, z], [v, y], 0.014, 0.01, TIMBER); else bar(m, s, [u, y], [v, z], 0.014, 0.01, TIMBER); }
    if (kind === 1 && r === 0) { bar(m, s, [u, y], [v, z], 0.013, 0.01, TIMBER); bar(m, s, [u, z], [v, y], 0.013, 0.011, TIMBER); }
    if (kind === 2 && r === 0) { const [p, q] = [(u + v) / 2, (y + z) / 2]; for (const [a, b] of [[[u, q], [p, z]], [[p, z], [v, q]], [[v, q], [p, y]], [[p, y], [u, q]]] as [[number, number], [number, number]][]) bar(m, s, a, b, 0.012, 0.01, TIMBER); }
  }
}

/** Štít nad zdí; hrot leží uprostřed. */
export function chapelGable(m: MeshBuilder, s: Seg, y: number, crown: number, stuff: ChapelStuff, kind: number, c: THREE.Color): void {
  const v = s.len / 2;
  const face = stuff === 'wood' ? paint(tint(c, 0.95), Surface.Wood) : c;
  m.tri(spot(s, 0, y), spot(s, s.len, y), spot(s, v, y + crown), face);
  const high = (u: number): number => y + crown * (1 - Math.abs(u - v) / v);
  if (stuff === 'wood') {
    const n = Math.max(2, Math.round(s.len / 0.11));
    for (let i = 1; i < n; i++) { const u = (i * s.len) / n; panel(m, s, u - 0.007, u + 0.007, y, high(u) - 0.01, 0.01, TIMBER); }
  } else if (stuff === 'frame') {
    panel(m, s, 0, s.len, y, y + 0.045, 0.014, TIMBER);
    for (const u of [v - v * 0.5, v, v + v * 0.5]) panel(m, s, u - 0.018, u + 0.018, y, high(u) - 0.02, 0.012, TIMBER);
    if (crown > 0.4) { bar(m, s, [v * 0.55, y + 0.05], [v, y + crown * 0.6], 0.014, 0.011, TIMBER); bar(m, s, [s.len - v * 0.55, y + 0.05], [v, y + crown * 0.6], 0.014, 0.011, TIMBER); }
  }
  // Okénko, křížové okno nebo výklenek se světcem.
  if (crown < 0.42) return;
  if (kind === 0) roundWindow(m, s, v, y + crown * 0.36, Math.min(0.085, crown * 0.14));
  else if (kind === 1) { panel(m, s, v - 0.016, v + 0.016, y + crown * 0.2, y + crown * 0.52, 0.02, GLASS); panel(m, s, v - 0.06, v + 0.06, y + crown * 0.37, y + crown * 0.37 + 0.03, 0.021, GLASS); }
  else saint(m, s, v, y + crown * 0.14, Math.min(0.24, crown * 0.42), s.len > 1 ? 1 : 0);
}

export function roundWindow(m: MeshBuilder, s: Seg, u: number, y: number, r: number): void {
  const n = 12;
  const at = (i: number, q: number, off: number): V3 => spot(s, u + Math.cos((i / n) * Math.PI * 2) * q, y + Math.sin((i / n) * Math.PI * 2) * q, off);
  for (let i = 0; i < n; i++) { m.tri(at(0, 0, 0.018), at(i, r * 1.28, 0.018), at(i + 1, r * 1.28, 0.018), FRAME); m.tri(at(0, 0, 0.022), at(i, r, 0.022), at(i + 1, r, 0.022), GLASS); }
  panel(m, s, u - 0.006, u + 0.006, y - r, y + r, 0.026, FRAME);
  panel(m, s, u - r, u + r, y - 0.006, y + 0.006, 0.026, FRAME);
}

/** Výklenek se sochou světce pod stříškou. */
function saint(m: MeshBuilder, s: Seg, u: number, y: number, h: number, which: number): void {
  m.mark('svetec');
  const w = h * 0.62;
  arched(m, s, u, w * 1.3, y, y + h * 0.62, 0.016, FRAME);
  arched(m, s, u, w, y + 0.012, y + h * 0.62, 0.02, tint(BLUE, 0.55));
  block(m, s, u - w * 0.7, u + w * 0.7, 0, 0.055, y - 0.02, y + 0.012, STONE);
  const p = spot(s, u, 0, 0.038);
  m.prism(p[0], p[2], 6, w * 0.2, w * 0.1, y + 0.012, y + h * 0.52, () => ROBES[which % 3]!);
  m.blob(p[0], y + h * 0.6, p[2], w * 0.11, w * 0.13, w * 0.11, 0, 1, new THREE.Color('#e3bf98'), 0);
  panel(m, s, u - w * 0.2, u + w * 0.2, y + h * 0.5, y + h * 0.74, 0.024, GOLD);
}

/** Malá okna místo gotických; ve vysoké zdi dvě řady. */
export function chapelWindow(m: MeshBuilder, s: Seg, u: number, from: number, to: number, stuff: ChapelStuff, kind: number): void {
  m.mark('okno:kaple');
  const h = Math.min(0.32, to - from - 0.04);
  const rows = to - from > 1.25 ? [from + (to - from) * 0.12, from + (to - from) * 0.62] : [from + (to - from - h) * 0.6];
  const w = stuff === 'mud' ? 0.12 : 0.15;
  for (const y of rows) {
    const [a, b] = [u - w / 2, u + w / 2];
    if (stuff === 'mud') {
      // Hluboké okénko s oblým záklenkem v líčeném rámu.
      const spring = y + h - w / 2;
      arched(m, s, u, w + 0.07, y - 0.035, spring, 0.012, kind === 2 ? BLUE : tint(LIME, 1.02));
      arched(m, s, u, w, y, spring, 0.016, GLASS);
      panel(m, s, u - 0.005, u + 0.005, y, y + h - 0.01, 0.02, TIMBER);
      panel(m, s, a, b, y + h * 0.45, y + h * 0.45 + 0.01, 0.02, TIMBER);
      continue;
    }
    block(m, s, a - 0.025, b + 0.025, 0, 0.026, y - 0.025, y + h + 0.025, stuff === 'wood' ? tint(TIMBER, 1.25) : TIMBER);
    panel(m, s, a, b, y, y + h, 0.03, GLASS);
    panel(m, s, u - 0.006, u + 0.006, y, y + h, 0.034, FRAME);
    for (const t of kind === 1 ? [0.33, 0.66] : [0.6]) panel(m, s, a, b, y + h * t, y + h * t + 0.012, 0.034, FRAME);
    block(m, s, a - 0.045, b + 0.045, 0, 0.05, y + h + 0.025, y + h + 0.04, TIMBER);
  }
}

/** Závěsný krucifix pod dvěma prkénky. */
export function crucifix(m: MeshBuilder, s: Seg, u: number, y: number): void {
  m.mark('krucifix');
  block(m, s, u - 0.013, u + 0.013, 0.018, 0.04, y, y + 0.32, TIMBER);
  block(m, s, u - 0.08, u + 0.08, 0.018, 0.04, y + 0.2, y + 0.225, TIMBER);
  panel(m, s, u - 0.01, u + 0.01, y + 0.08, y + 0.22, 0.045, FRAME);
  panel(m, s, u - 0.06, u + 0.06, y + 0.205, y + 0.219, 0.045, FRAME);
  for (const e of [-1, 1]) { const [p, q, r, t] = [spot(s, u, y + 0.37, 0), spot(s, u + e * 0.12, y + 0.27, 0), spot(s, u + e * 0.12, y + 0.27, 0.09), spot(s, u, y + 0.37, 0.09)]; if (e > 0) m.quad(q, p, t, r, SHINGLE); else m.quad(p, q, r, t, SHINGLE); }
}

/** Vchod kaple: přístřešek na sloupcích, dveře s ondřejským křížem, nebo bílený žudr. */
export function chapelDoor(m: MeshBuilder, s: Seg, u: number, base: number, ground: number, room: number, stuff: ChapelStuff, kind: number, c: THREE.Color, roof: THREE.Color): void {
  m.mark('vchod_kaple');
  const w = Math.min(0.27, s.len * 0.4);
  const h = Math.min(0.5, room - 0.1);
  const deep = 0.17;
  const [a, b] = [u - w / 2, u + w / 2];
  if (stuff === 'mud') {
    // Žudr: předsazená klenutá předsíňka.
    const t = 0.085;
    const top = base + h + 0.09;
    for (const [p, q] of [[a - t, a], [b, b + t]] as const) block(m, s, p, q, 0, deep, ground - 0.1, top, c);
    block(m, s, a, b, 0, deep, base + h, top, c);
    arched(m, s, u, w, base, base + h - w / 2, 0.012, TIMBER);
    // Nadpraží vyplní rohy nad obloukem.
    for (const e of [-1, 1]) m.tri(spot(s, e < 0 ? a : u + w * 0.2, base + h, deep - 0.002), spot(s, e < 0 ? a : b, base + h - w * 0.34, deep - 0.002), spot(s, e < 0 ? u - w * 0.2 : b, base + h, deep - 0.002), c);
    const line = kind === 1 ? tint(c, 0.7) : BLUE;
    for (const [p, q] of [[a - t, a], [b, b + t]] as const) { panel(m, s, p, q, ground, base + 0.12, deep + 0.003, line); m.tri(spot(s, p + 0.02, base + 0.2, deep + 0.004), spot(s, q - 0.02, base + 0.2, deep + 0.004), spot(s, (p + q) / 2, base + 0.32, deep + 0.004), line); }
    const [l, r] = [a - t - 0.025, b + t + 0.025];
    const tip = top + w * 0.62;
    m.tri(spot(s, l, top, deep), spot(s, r, top, deep), spot(s, u, tip - 0.01, deep), c);
    for (const e of [-1, 1]) { const x = e < 0 ? l : r; const [p, q, o, i] = [spot(s, x, top - 0.01, deep + 0.03), spot(s, u, tip, deep + 0.03), spot(s, u, tip, 0), spot(s, x, top - 0.01, 0)]; if (e > 0) { m.quad(p, q, o, i, roof); m.quad(i, o, q, p, roof); } else { m.quad(q, p, i, o, roof); m.quad(o, i, p, q, roof); } }
    panel(m, s, u - 0.008, u + 0.008, top + 0.02, top + 0.12, deep + 0.004, line);
    panel(m, s, u - 0.032, u + 0.032, top + 0.075, top + 0.09, deep + 0.004, line);
  } else {
    block(m, s, a - 0.03, b + 0.03, 0, 0.03, base, base + h + 0.03, tint(TIMBER, 1.2));
    panel(m, s, a, b, base, base + h, 0.034, stuff === 'wood' ? tint(TIMBER, 0.85) : wood('#8a4a34'));
    panel(m, s, u - 0.006, u + 0.006, base, base + h, 0.038, DARK);
    for (const [p, q] of [[a, u], [u, b]] as const) { bar(m, s, [p + 0.012, base + 0.03], [q - 0.012, base + h - 0.03], 0.008, 0.039, tint(TIMBER, 1.5)); bar(m, s, [p + 0.012, base + h - 0.03], [q - 0.012, base + 0.03], 0.008, 0.04, tint(TIMBER, 1.5)); }
    const [l, r, eave] = [a - 0.1, b + 0.1, base + h + 0.04];
    const tip = eave + (r - l) * 0.52;
    for (const p of [l + 0.03, r - 0.03]) { block(m, s, p - 0.016, p + 0.016, deep - 0.03, deep, ground - 0.1, eave, TIMBER); bar(m, s, [p, eave - 0.1], [p + (p < u ? 0.1 : -0.1), eave], 0.01, deep - 0.012, TIMBER); }
    block(m, s, l, r, deep - 0.03, deep, eave, eave + 0.025, TIMBER);
    m.tri(spot(s, l, eave + 0.02, deep - 0.01), spot(s, r, eave + 0.02, deep - 0.01), spot(s, u, tip - 0.02, deep - 0.01), stuff === 'wood' ? c : tint(c, 1.02));
    for (const e of [-1, 1]) { const x = e < 0 ? l - 0.03 : r + 0.03; const [p, q, o, i] = [spot(s, x, eave - 0.02, deep + 0.03), spot(s, u, tip, deep + 0.03), spot(s, u, tip, 0), spot(s, x, eave - 0.02, 0)]; if (e > 0) { m.quad(p, q, o, i, roof); m.quad(i, o, q, p, tint(roof, 0.55)); } else { m.quad(q, p, i, o, roof); m.quad(o, i, p, q, tint(roof, 0.55)); } }
    const g = spot(s, u, 0, deep + 0.01);
    m.box(g[0], g[2], 0.016, 0.016, tip - 0.02, tip + 0.13, GOLD);
    block(m, s, u - 0.04, u + 0.04, deep + 0.002, deep + 0.018, tip + 0.07, tip + 0.085, GOLD);
  }
  const n = Math.min(8, Math.max(1, Math.ceil((base - ground) / 0.08)));
  for (let i = 0; i < n; i++) block(m, s, a - 0.05, b + 0.05, 0, deep + 0.05 * (n - i), ground - 0.2, ground + ((base - ground) * (i + 1)) / n, tint(PLINTH, 1.1 - 0.05 * (i % 2)));
}

/** Kříž na hřebeni. */
export function chapelCross(m: MeshBuilder, x: number, z: number, y: number, alongX: boolean): void {
  m.box(x, z, 0.02, 0.02, y, y + 0.27, GOLD);
  m.box(x, z, alongX ? 0.02 : 0.13, alongX ? 0.13 : 0.02, y + 0.16, y + 0.18, GOLD);
}
function rooster(m: MeshBuilder, x: number, z: number, y: number): void {
  m.box(x, z, 0.01, 0.01, y, y + 0.12, DARK);
  m.tri([x - 0.06, y + 0.12, z], [x + 0.05, y + 0.12, z], [x + 0.07, y + 0.2, z], GOLD);
  m.tri([x + 0.05, y + 0.12, z], [x - 0.06, y + 0.12, z], [x + 0.07, y + 0.2, z], GOLD);
  m.tri([x - 0.05, y + 0.12, z], [x, y + 0.13, z], [x - 0.07, y + 0.21, z], GOLD);
  m.tri([x, y + 0.13, z], [x - 0.05, y + 0.12, z], [x - 0.07, y + 0.21, z], GOLD);
}
function bell(m: MeshBuilder, x: number, z: number, y: number, r: number): void {
  m.mark('zvon');
  m.prism(x, z, 8, r, r * 0.62, y, y + r * 1.1, () => BRONZE);
  m.prism(x, z, 8, r * 0.62, r * 0.2, y + r * 1.1, y + r * 1.6, () => tint(BRONZE, 1.1));
  m.box(x, z, r * 0.3, r * 0.3, y - r * 0.25, y, DARK);
}

type Helm = 'spire' | 'pyramid' | 'cone';
/** Helmice věže nad kruhem o poloměru r; vrací výšku hrotu. */
function helm(m: MeshBuilder, x: number, z: number, r: number, y: number, kind: Helm, c: THREE.Color, slim = 1): number {
  m.mark('helmice');
  const shade = (i: number): THREE.Color => tint(c, i % 2 ? 1.06 : 0.92);
  const turn = Math.PI / 8;
  if (kind === 'pyramid') m.disc(x, z, 4, r * 1.6, y, tint(c, 0.6), Math.PI / 4);
  if (kind === 'pyramid') {
    m.prism(x, z, 4, r * 1.6, r * 1.1, y, y + r * 0.4, shade, Math.PI / 4, false);
    m.prism(x, z, 4, r * 1.1, 0, y + r * 0.4, y + r * 1.9 * slim, shade, Math.PI / 4, false);
    return y + r * 1.9 * slim;
  }
  if (kind === 'cone') { m.prism(x, z, 10, r * 1.3, 0, y, y + r * 2.1, shade, 0, false); return y + r * 2.1; }
  m.prism(x, z, 8, r * 1.3, r * 0.88, y, y + r * 0.42, shade, turn, false);
  m.prism(x, z, 8, r * 0.88, 0, y + r * 0.42, y + r * 4.6 * slim, shade, turn, false);
  return y + r * 4.6 * slim;
}

/** Sedlová stříška nad obdélníkem se středem x, z. */
function saddle(m: MeshBuilder, x: number, z: number, long: number, half: number, y: number, rise: number, alongX: boolean, roof: THREE.Color, wall: THREE.Color): void {
  const at = (a: number, k: number, h: number): V3 => (alongX ? [x + a, h, z + k] : [x - k, h, z + a]);
  const o = 0.05;
  const low = y - (rise / half) * o;
  for (const e of [-1, 1]) {
    const pts: V3[] = [at(-long - o, half + o, low), at(long + o, half + o, low), at(long + o, 0, y + rise), at(-long - o, 0, y + rise)];
    const [p, q, r, t] = (e > 0 ? pts : [at(long + o, -half - o, low), at(-long - o, -half - o, low), at(-long - o, 0, y + rise), at(long + o, 0, y + rise)]) as [V3, V3, V3, V3];
    m.quad(p, q, r, t, roof);
    m.quad(t, r, q, p, tint(roof, 0.55));
    const [i, j, k] = [at(e * long, e * half, y), at(e * long, -e * half, y), at(e * long, 0, y + rise)];
    m.tri(i, j, k, wall);
  }
}

/** Dračí hlava na konci hřebene sloupového kostela; dx, dz míří ven. */
function dragon(m: MeshBuilder, x: number, y: number, z: number, dx: number, dz: number): void {
  const pts: [number, number, number][] = [[0, 0, 0.022], [0.09, 0.09, 0.02], [0.13, 0.19, 0.016], [0.2, 0.24, 0.02], [0.28, 0.21, 0.006]];
  for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i]!, pts[i + 1]!]; m.branch([x + dx * a[0], y + a[1], z + dz * a[0]], [x + dx * b[0], y + b[1], z + dz * b[0]], a[2], b[2], TIMBER); }
}

export interface RidgeAt { /** Bod nad hřebenem v podílu délky od průčelí. */ at: (t: number) => [number, number]; /** Výška hřebene. */ y: number; alongX: boolean; /** Půlka šířky hlavní lodi a délka hřebene. */ half: number; long: number; /** Směr od závěru k průčelí. */ out: [number, number]; /** Stojí před průčelím věž nebo křídlo? */ blocked: boolean; pitch: number }

/** Co kapli vyrůstá z hřebene: věžička, zvonička, zvonový štít nebo další patra střech. */
export function chapelRidge(m: MeshBuilder, r: RidgeAt, stuff: ChapelStuff, kind: number, wall: THREE.Color, roof: THREE.Color): void {
  const [fx, fz] = r.at(0);
  const [ox, oz] = r.out;
  const size = Math.min(0.17, 0.09 + r.half * 0.11);
  if (stuff === 'wood' && kind === 2) {
    // Stupňovité střechy: menší dům na hřebeni většího, nakonec věžička.
    const [x, z] = r.at(0.5);
    let y = r.y;
    let half = r.half;
    let long = r.long / 2;
    m.mark('stupne_strech');
    for (let i = 0; i < 2; i++) {
      const [h2, l2] = [half * 0.56, Math.max(half * 0.6, long * 0.62)];
      const foot = y - h2 * r.pitch;
      const top = y + 0.1 + h2 * 0.35;
      m.box(x, z, r.alongX ? l2 * 2 : h2 * 2, r.alongX ? h2 * 2 : l2 * 2, foot - 0.02, top, tint(wall, 0.95));
      saddle(m, x, z, l2, h2, top, h2 * r.pitch, r.alongX, roof, wall);
      [half, long, y] = [h2, l2, top + h2 * r.pitch];
      if (i === 0) for (const e of [-1, 1]) dragon(m, x + ox * e * l2, y - 0.02, z + oz * e * l2, ox * e, oz * e);
    }
    const tip = helm(m, x, z, Math.min(0.12, half * 0.7), y - half * 0.4, 'spire', roof, 0.9);
    chapelCross(m, x, z, tip - 0.03, r.alongX);
    if (!r.blocked) dragon(m, fx, r.y - 0.02, fz, ox, oz);
    const [bx, bz] = r.at(1);
    dragon(m, bx, r.y - 0.02, bz, -ox, -oz);
    return;
  }
  if (stuff === 'mud' && kind === 0 && !r.blocked) {
    // Zvonový štít: zídka s okny pro zvony nad průčelím.
    m.mark('zvonovy_stit');
    const w = Math.min(0.62, r.half * 1.1);
    const [x, z] = [fx - ox * 0.07, fz - oz * 0.07];
    const put = (u: number, sw: number, y0: number, y1: number, deep = 0.11, c = wall): void => m.box(x + (r.alongX ? 0 : u), z + (r.alongX ? u : 0), r.alongX ? deep : sw, r.alongX ? sw : deep, y0, y1, c);
    const foot = r.y - (w / 2) * r.pitch - 0.05;
    put(0, w, foot, r.y + 0.06);
    const holes = w > 0.44 ? [-w / 4, w / 4] : [0];
    const gap = 0.13;
    const edges = [-w / 2, ...holes.flatMap((h) => [h - gap / 2, h + gap / 2]), w / 2];
    for (let i = 0; i < edges.length; i += 2) put((edges[i]! + edges[i + 1]!) / 2, edges[i + 1]! - edges[i]!, r.y + 0.06, r.y + 0.3);
    for (const h of holes) bell(m, x + (r.alongX ? 0 : h), z + (r.alongX ? h : 0), r.y + 0.13, 0.045);
    put(0, w + 0.05, r.y + 0.3, r.y + 0.34, 0.15, tint(wall, 0.92));
    put(0, w * 0.6, r.y + 0.34, r.y + 0.42);
    put(0, w * 0.3, r.y + 0.42, r.y + 0.5);
    chapelCross(m, x, z, r.y + 0.48, r.alongX);
    return;
  }
  const [x, z] = r.at(stuff === 'frame' && !r.blocked ? Math.min(0.5, (size + 0.1) / r.long) : stuff === 'mud' && !r.blocked ? Math.min(0.5, (size + 0.16) / r.long) : 0.5);
  const foot = r.y - size * r.pitch - 0.03;
  const body = stuff === 'wood' ? paint(tint(wall, 0.9), Surface.Wood) : wall;
  const round = stuff === 'mud' && kind === 1;
  const floor = r.y + 0.08;
  if (round) m.prism(x, z, 10, size * 1.15, size, foot - size * 0.4, floor + 0.05, () => body); else m.box(x, z, size * 2, size * 2, foot, floor, body);
  if (stuff === 'frame') for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * size, z + j * size, 0.026, 0.026, foot, floor, TIMBER);
  // Otevřené zvonicové patro se zvonem.
  const high = floor + 0.25;
  const post = stuff === 'mud' ? wall : TIMBER;
  if (round) { for (let i = 0; i < 6; i++) { const f = (i / 6) * Math.PI * 2; m.box(x + Math.cos(f) * size * 0.88, z + Math.sin(f) * size * 0.88, 0.05, 0.05, floor + 0.05, high, post, f); } } else for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * (size - 0.018), z + j * (size - 0.018), 0.036, 0.036, floor, high, post);
  m.box(x, z, size * 2 + 0.04, size * 2 + 0.04, floor - 0.012, floor + 0.012, stuff === 'mud' ? tint(wall, 0.92) : TIMBER);
  bell(m, x, z, floor + 0.075, size * 0.42);
  let tip: number;
  if (stuff === 'frame' && kind === 1) { saddle(m, x, z, size, size, high, size * 1.5, r.alongX, roof, wall); tip = high + size * 1.5; } else {
    const tent = (kind === 0 && stuff === 'wood') || kind === 2;
    tip = helm(m, x, z, size * (tent ? 1 : 1.12), high, round ? 'cone' : tent ? 'pyramid' : 'spire', roof, tent ? 1.7 : 1);
  }
  if (stuff === 'frame' && kind === 0) { rooster(m, x, z, tip - 0.02); if (!r.blocked) chapelCross(m, fx, fz, r.y - 0.03, r.alongX); } else chapelCross(m, x, z, tip - 0.03, r.alongX);
}

/** Vršek věže kaple: převislé zvonicové patro a helmice podle materiálu. */
export function chapelSteeple(m: MeshBuilder, x: number, z: number, y0: number, half: number, stuff: ChapelStuff, kind: number, wall: THREE.Color, roof: THREE.Color): void {
  m.mark('zvonice');
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  if (stuff === 'wood' && kind === 2) {
    // Patra jako u sloupového kostela: každé menší a s vlastní stříškou.
    let [r, y] = [half, y0];
    for (let i = 0; i < 3; i++) {
      m.prism(x, z, 4, (r + 0.1) * Math.SQRT2, r * 0.68 * Math.SQRT2, y - 0.06, y + 0.2, (k) => tint(roof, k % 2 ? 1.05 : 0.92), Math.PI / 4, false);
      r *= 0.68;
      m.box(x, z, r * 2, r * 2, y + 0.14, y + 0.46, paint(tint(wall, 0.95), Surface.Wood));
      for (const [a, b] of corners) m.box(x + a * r, z + b * r, 0.035, 0.035, y + 0.14, y + 0.46, TIMBER);
      y += 0.46;
    }
    chapelCross(m, x, z, helm(m, x, z, r * 1.2, y, 'spire', roof, 0.8) - 0.03, true);
    return;
  }
  if (stuff === 'frame') {
    // Hrázděná věž je prostá: žádné přesahy, jen okna s okenicemi pro zvon a strmá střecha.
    const top = y0 + 0.36;
    m.box(x, z, half * 2, half * 2, y0 - 0.02, top, wall);
    for (const [a, b] of corners) m.box(x + a * (half - 0.012), z + b * (half - 0.012), 0.05, 0.05, y0, top, TIMBER);
    for (const y of [y0 - 0.02, top - 0.045]) m.box(x, z, half * 2 + 0.03, half * 2 + 0.03, y, y + 0.045, TIMBER);
    for (const e of [-1, 1]) {
      m.box(x + e * half, z, 0.03, 0.22, y0 + 0.05, top - 0.07, DARK);
      m.box(x, z + e * half, 0.22, 0.03, y0 + 0.05, top - 0.07, DARK);
      for (let i = 0; i < 3; i++) { const y = y0 + 0.08 + i * 0.065; m.box(x + e * (half + 0.008), z, 0.03, 0.2, y, y + 0.022, TIMBER); m.box(x, z + e * (half + 0.008), 0.2, 0.03, y, y + 0.022, TIMBER); }
    }
    if (kind === 1) { saddle(m, x, z, half, half, top, half * 1.5, true, roof, wall); chapelCross(m, x, z, top + half * 1.5 - 0.03, true); return; }
    const tip = helm(m, x, z, kind === 0 ? half * 1.02 : half * 0.97, top, kind === 0 ? 'spire' : 'pyramid', roof, kind === 0 ? 0.85 : 1.35);
    if (kind === 0) rooster(m, x, z, tip - 0.02); else chapelCross(m, x, z, tip - 0.03, true);
    return;
  }
  const wide = half + (stuff === 'mud' ? 0.02 : 0.1);
  const high = 0.5;
  const board = stuff === 'wood' ? paint(tint(wall, 0.82), Surface.Wood) : wall;
  if (stuff !== 'mud') {
    // Podsebití: zvonicové patro přesahuje dřík na vzpěrách.
    m.prism(x, z, 4, half * Math.SQRT2, wide * Math.SQRT2, y0 - 0.12, y0, () => tint(TIMBER, 1.1), Math.PI / 4, false);
    m.box(x, z, wide * 2, wide * 2, y0, y0 + 0.2, board);
    m.box(x, z, wide * 2 + 0.03, wide * 2 + 0.03, y0 + 0.2, y0 + 0.225, TIMBER);
    for (const [a, b] of corners) m.box(x + a * (wide - 0.025), z + b * (wide - 0.025), 0.05, 0.05, y0, y0 + high, TIMBER);
    for (const e of [-1, 1]) for (const t of [-0.33, 0.33]) { m.box(x + e * (wide - 0.02), z + t * wide, 0.035, 0.035, y0 + 0.2, y0 + high, TIMBER); m.box(x + t * wide, z + e * (wide - 0.02), 0.035, 0.035, y0 + 0.2, y0 + high, TIMBER); }
  } else {
    m.box(x, z, wide * 2 + 0.05, wide * 2 + 0.05, y0 - 0.03, y0 + 0.03, tint(wall, 0.9));
    for (const [a, b] of corners) m.box(x + a * (wide - 0.09), z + b * (wide - 0.09), 0.18, 0.18, y0 + 0.03, y0 + high, wall);
    m.box(x, z, wide * 2, wide * 2, y0 + high - 0.08, y0 + high, wall);
    m.box(x, z, wide * 2 + 0.05, wide * 2 + 0.05, y0 + high, y0 + high + 0.03, tint(wall, 0.9));
  }
  m.box(x, z, wide * 1.6, wide * 1.6, y0 + high - 0.03, y0 + high, TIMBER);
  bell(m, x, z, y0 + 0.24, 0.13);
  const y = y0 + high;
  let tip: number;
  if (kind === 1 && stuff === 'wood') {
    // Štíhlá jehla se čtyřmi nárožními věžičkami.
    for (const [a, b] of corners) helm(m, x + a * (wide - 0.06), z + b * (wide - 0.06), 0.08, y, 'spire', roof, 0.8);
    tip = helm(m, x, z, wide * 0.92, y, 'spire', roof, 0.95);
  } else tip = helm(m, x, z, wide * 0.94, y, 'pyramid', roof, stuff === 'mud' ? (kind === 2 ? 1.5 : 1) : 1.6);
  chapelCross(m, x, z, tip - 0.03, true);
}
