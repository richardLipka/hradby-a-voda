import * as THREE from 'three';
import { type CutExtra, type CutLook, cutAt, houseCovers, type HouseCut, housesMeet, isMasonry, lookFits, sameUnit, SIDES, spotSeed } from '../sim/houses';
import type { HouseMaterialRule, HouseStyleRule } from '../sim/rules';
import type { World } from '../sim/world';
import type { ArcadeEnds } from './arcades';
import { ARCADE_DEPTH, arcadePlate, archPlate, type ArchShape, block, CLOTH, panel, type Seg, spot, STONE, TILE, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder } from './meshBuilder';
import { FLAME } from './snow';

/**
 * Lodžie: blok vyříznutý z domu, nad kterým zůstalo patro. Zdi sousedních bloků ji uzavírají zezadu, dopředu je otevřená
 * a patro nad ní nesou podpěry, tím silnější, čím víc pater leží nahoře.
 */

const IRON = new THREE.Color('#4b4a4c');
const LEAVES = new THREE.Color('#5f9440');
const FLOWERS = ['#d95f6a', '#f0c94e', '#e9e4f2', '#b277c4'].map((c) => new THREE.Color(c));

/** Tvar otvorů: co chtěl hráč, jinak jeden z tvarů zástavby; musí se hodit k materiálu podlaží. */
export function lookOf(cut: HouseCut, rule: HouseStyleRule, mat: HouseMaterialRule, unit: number): CutLook {
  const masonry = isMasonry(mat);
  if (cut.look && lookFits(cut.look, masonry)) return cut.look;
  const list = rule.loggia.looks.filter((l) => lookFits(l, masonry));
  return list[Math.floor(hash(unit, cut.k, 131) * list.length)] ?? (masonry ? 'oblouky' : 'tramy');
}
/** Doplňky; balkon v přízemí smysl nemá. */
export function extrasOf(cut: HouseCut, rule: HouseStyleRule, unit: number): Set<CutExtra> {
  const all = cut.extras ?? (Object.entries(rule.loggia.extras) as [CutExtra, number][]).filter(([k, p]) => hash(unit, cut.k, k.length * 7 + k.charCodeAt(0)) < p).map(([k]) => k);
  return new Set(all.filter((k) => cut.k > 0 || (k !== 'balkon' && k !== 'kvetiny')));
}

/** Ke kterému sousednímu bloku vedou z lodžie dveře: nejraději naproti otvoru. Null, když za ní žádná zeď není. */
export function doorSide(w: World, x: number, y: number, k: number): number | null {
  const s = w.structureAt(x, y)!;
  const walls = [0, 1, 2, 3].filter((d) => { const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]]; return housesMeet(w, x, y, SIDES[d]![0], SIDES[d]![1], k) && sameUnit(s, w.structureAt(i, j)) && !cutAt(w, i, j, k); });
  const open = (d: number): boolean => !housesMeet(w, x, y, SIDES[d]![0], SIDES[d]![1], k);
  return walls.find((d) => open((d + 2) % 4)) ?? walls[0] ?? null;
}

export interface FrontLook {
  look: CutLook;
  extras: Set<CutExtra>;
  masonry: boolean;
  desert: boolean;
  color: THREE.Color;
  /** Kolik pater podpěry nesou. */
  load: number;
  /** Zábradlí: v patře, kde se nevychází na terasu, na most nebo na ochoz. */
  rail: boolean;
  /** Vysunutá podlaha a její konce; null = jen v líci zdi. */
  out: ArcadeEnds | null;
  seed: number;
}

const SHAPES: Partial<Record<CutLook, ArchShape>> = { oblouky: 'round', lomene: 'pointed', podkovy: 'horseshoe', osli: 'keel' };
const RISE: Record<ArchShape, number> = { round: 0.5, pointed: 0.87, horseshoe: 0.63, keel: 0.82 };

/** Podpěry, překlad, zábradlí a doplňky na jedné otevřené straně. */
export function cutFront(m: MeshBuilder, s: Seg, y0: number, h: number, o: FrontLook): void {
  const top = y0 + h;
  const T = Math.min(0.13, (o.look === 'sloupky' ? 0.05 : o.masonry ? 0.08 : 0.055) + 0.014 * (o.load - 1));
  const D = o.masonry ? T + 0.02 : T;
  const c = o.masonry ? tint(o.color, 1.06) : TIMBER;
  const pale = o.masonry ? (o.desert ? tint(o.color, 1.2) : STONE) : tint(TIMBER, 1.2);
  // Kousek zdi u vnitřního rohu domu je celý pilíř.
  if (s.len < 0.3) { block(m, s, 0, s.len, -D, 0, y0, top, c); return; }
  const shape = SHAPES[o.look];
  const wide = shape === 'round' && o.load === 1 && hash(o.seed, 133) < 0.5;
  const n = wide ? 1 : o.look === 'sloupky' ? 3 : 2;
  const post = (i: number): [number, number] => (i === 0 ? [0, s.ends[0] ? T : T / 2] : i === n ? [s.len - (s.ends[1] ? T : T / 2), s.len] : [(i * s.len) / n - T / 2, (i * s.len) / n + T / 2]);
  const gaps = Array.from({ length: n }, (_, i): [number, number] => [post(i)[1], post(i + 1)[0]]);
  const widest = Math.max(...gaps.map(([a, b]) => b - a));
  const beam = top - (o.masonry ? 0.1 : 0.085);
  const spring = shape ? Math.max(y0 + 0.2, top - 0.05 - widest * RISE[shape]) : beam;

  for (let i = 0; i <= n; i++) {
    const [a, b] = post(i);
    if (o.look === 'sloupky' && i > 0 && i < n) {
      const p = spot(s, (a + b) / 2, 0, -D / 2);
      m.prism(p[0], p[2], 8, T * 0.42, T * 0.36, y0 + 0.03, beam - 0.03, (j) => tint(pale, j % 2 ? 1.03 : 0.95), 0, false);
      block(m, s, a - 0.006, b + 0.006, -D, 0.004, y0, y0 + 0.035, pale);
      block(m, s, a - 0.012, b + 0.012, -D, 0.006, beam - 0.035, beam, pale);
      continue;
    }
    block(m, s, a, b, -D, 0, y0, spring, c);
    if (o.masonry) {
      block(m, s, a, b, -D - 0.008, 0.012, y0, y0 + 0.05, tint(c, 0.88));
      block(m, s, a, b, -D - 0.008, 0.012, spring - 0.026, spring, pale);
      if (o.look === 'podkovy') for (let j = 0; y0 + 0.09 + j * 0.08 < spring - 0.05; j++) block(m, s, a, b, -D - 0.003, 0.004, y0 + 0.07 + j * 0.08, y0 + 0.105 + j * 0.08, tint(o.color, 0.72));
      // Pod velkou tíhou má pilíř ještě předstupující příporu.
      if (o.load > 2 && s.ends[i === 0 ? 0 : 1] && (i === 0 || i === n)) block(m, s, a, b, 0, 0.03, y0, spring - 0.026, tint(c, 0.95));
    }
  }
  if (shape) {
    for (const [a, b] of gaps) archPlate(m, s, a, b, spring, top, -D, 0, shape, o.color);
    for (let i = 0; i <= n; i++) block(m, s, ...post(i), -D, 0, spring, top, o.color);
    panel(m, s, 0, s.len, top - 0.045, top - 0.022, 0.01, pale);
  } else {
    block(m, s, 0, s.len, -D, 0, beam, top, o.masonry ? o.color : TIMBER);
    block(m, s, 0, s.len, -D, 0.012, beam, beam + 0.022, pale);
  }
  if (o.look === 'lomene') for (const [a, b] of gaps) {
    // Kružba: prostřední prut a dva menší lomené oblouky.
    const [u, w] = [(a + b) / 2, (b - a) / 2];
    const at = (e: number, y: number): [number, number, number] => spot(s, e, y, -D / 2);
    m.branch(at(u, y0), at(u, spring + 0.02), 0.009, 0.009, pale, 5);
    for (const k of [0, 1]) for (const dir of [1, -1]) {
      // Oblouk opsaný z protější paty, jako u velkého.
      const p = (i: number): [number, number, number] => { const f = (i / 4) * (Math.PI / 3); return at(a + k * w + w / 2 - dir * (w / 2 - w * (1 - Math.cos(f))), spring + w * Math.sin(f)); };
      for (let i = 0; i < 4; i++) m.branch(p(i), p(i + 1), 0.008, 0.008, pale, 4);
    }
    const [r, y] = [w * 0.27, spring + w * 1.07];
    const ring = (i: number): [number, number, number] => at(u + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r);
    for (let i = 0; i < 8; i++) m.branch(ring(i), ring(i + 1), 0.008, 0.008, pale, 4);
  }
  if (!shape && !o.masonry) for (const [a, b] of gaps) for (const [u, k] of [[a, 1], [b, -1]] as const) {
    // Vzpěry roznesou trám; pod více patry sahají dál.
    const l = Math.min((b - a) * 0.45, 0.1 + 0.03 * o.load);
    m.branch(spot(s, u, beam - l, -D / 2), spot(s, u + k * l, beam + 0.01, -D / 2), T * 0.3, T * 0.3, tint(TIMBER, 1.1), 4);
  }
  if (o.look === 'mriz') for (const [a, b] of gaps) {
    // Pod překladem řezbovaná mříž.
    const [lo, hi] = [beam - 0.2, beam];
    const line = (u0: number, v0: number, u1: number, v1: number): void => m.branch(spot(s, u0, v0, -D * 0.4), spot(s, u1, v1, -D * 0.4), 0.006, 0.006, tint(TIMBER, 1.25), 3);
    const k = Math.max(3, Math.round((b - a) / 0.07));
    for (let i = 0; i <= k; i++) { const u = a + ((b - a) * i) / k; line(u, lo, u, hi); }
    for (let i = 0; i <= 3; i++) line(a, lo + ((hi - lo) * i) / 3, b, lo + ((hi - lo) * i) / 3);
    for (let i = 0; i < k; i++) { const [p, q] = [a + ((b - a) * i) / k, a + ((b - a) * (i + 1)) / k]; line(p, lo, q, lo + 0.067); line(q, lo, p, lo + 0.067); }
  }
  if (o.desert && o.masonry) for (let i = 0, k = Math.round(s.len / 0.09); i < k; i++) panel(m, s, (i * s.len) / k + 0.006, ((i + 1) * s.len) / k - 0.006, top - 0.02, top - 0.002, 0.011, i % 2 ? TILE : tint(o.color, 1.25));

  if (o.out) balconyOut(m, s, y0, o, o.out);
  else if (o.rail) for (const [a, b] of gaps) railing(m, s, a, b, -D * 0.75, -D * 0.3, y0, o);
  if (o.extras.has('zavesy')) for (const [i, [a, b]] of gaps.entries()) {
    const col = CLOTH[(o.seed + (i % 2)) % CLOTH.length]!;
    const hi = Math.min(beam, spring + 0.02);
    const w = (b - a) * 0.3;
    for (const [u, k] of [[a, 1], [b, -1]] as const) {
      const q = (e: number, y: number): [number, number, number] => spot(s, u + k * e, y, -D - 0.012);
      for (const [p0, p1, p2, p3] of [[q(0, hi - 0.14), q(w * 0.35, hi - 0.14), q(w, hi), q(0, hi)], [q(0, y0 + 0.03), q(w * 0.7, y0 + 0.03), q(w * 0.35, hi - 0.14), q(0, hi - 0.14)]] as const) { m.quad(p0, p1, p2, p3, k > 0 ? col : tint(col, 0.75)); m.quad(p3, p2, p1, p0, k > 0 ? tint(col, 0.75) : col); }
    }
    const [e, f] = [spot(s, a, hi, -D - 0.012), spot(s, b, hi, -D - 0.012)];
    m.branch(e, f, 0.006, 0.006, TIMBER, 4);
  }
}

/** Zábradlí mezi podpěrami podle tvaru lodžie. */
function railing(m: MeshBuilder, s: Seg, a: number, b: number, o0: number, o1: number, y0: number, o: FrontLook): void {
  const H = 0.16;
  const c = o.masonry && o.look !== 'mriz' ? tint(o.color, 1.12) : tint(TIMBER, 1.15);
  block(m, s, a, b, o0, o1, y0 + H - 0.02, y0 + H, c);
  const mid = (o0 + o1) / 2;
  if (o.look === 'lomene' || o.look === 'osli') {
    block(m, s, a, b, o0 + 0.004, o1 - 0.004, y0, y0 + H - 0.02, tint(c, 0.94));
    const n = Math.max(2, Math.round((b - a) / 0.09));
    for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) * (b - a)) / n; m.quad(spot(s, u, y0 + 0.03, o1), spot(s, u + 0.026, y0 + 0.07, o1), spot(s, u, y0 + 0.115, o1), spot(s, u - 0.026, y0 + 0.07, o1), o.desert ? TILE : tint(c, 0.62)); }
  } else if (o.look === 'mriz' || o.look === 'podkovy') {
    const n = Math.max(2, Math.round((b - a) / 0.07));
    for (let i = 0; i < n; i++) { const [p, q] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n]; m.branch(spot(s, p, y0, mid), spot(s, q, y0 + H - 0.02, mid), 0.006, 0.006, c, 3); m.branch(spot(s, q, y0, mid), spot(s, p, y0 + H - 0.02, mid), 0.006, 0.006, c, 3); }
  } else {
    const n = Math.max(2, Math.round((b - a) / (o.masonry ? 0.06 : 0.05)));
    for (let i = 0; i < n; i++) { const p = spot(s, a + ((i + 0.5) * (b - a)) / n, 0, mid); if (o.masonry) { m.prism(p[0], p[2], 6, 0.01, 0.017, y0, y0 + 0.05, () => c, 0, false); m.prism(p[0], p[2], 6, 0.017, 0.008, y0 + 0.05, y0 + H - 0.02, () => c, 0, false); } else m.box(p[0], p[2], 0.014, 0.014, y0, y0 + H - 0.02, c); }
  }
  if (!o.extras.has('kvetiny')) return;
  const [u0, u1] = [a + (b - a) * 0.12, b - (b - a) * 0.12];
  block(m, s, u0, u1, o1 + 0.002, o1 + 0.055, y0 + H - 0.075, y0 + H - 0.02, tint(TIMBER, 1.3));
  for (let i = 0, n = Math.max(2, Math.round((u1 - u0) / 0.07)); i < n; i++) { const p = spot(s, u0 + ((i + 0.5) * (u1 - u0)) / n, 0, o1 + 0.03); m.blob(p[0], y0 + H - 0.005, p[2], 0.034, 0.026, 0.03, 0.2, i + o.seed, i % 2 ? FLOWERS[(o.seed + (i >> 1)) % FLOWERS.length]! : LEAVES, 0); }
}

/** Podlaha vysunutá před líc na krakorcích; zábradlí jde s ní a na nároží se obě strany potkají. */
function balconyOut(m: MeshBuilder, s: Seg, y0: number, o: FrontLook, e: ArcadeEnds): void {
  const D = ARCADE_DEPTH;
  const c = o.masonry ? tint(o.color, 1.1) : TIMBER;
  arcadePlate(m, s, e, D, y0 + 0.002, y0 + 0.002, tint(c, 0.95));
  arcadePlate(m, s, e, D, y0 - 0.05, y0 - 0.05, tint(c, 0.62), false);
  panel(m, s, e.edge[0], e.edge[1], y0 - 0.05, y0 + 0.002, D, tint(c, 0.98));
  for (const i of [0, 1] as const) if (e.open[i]) {
    const [a, b] = i ? [e.back[1] - 0.025, e.back[1]] : [e.back[0], e.back[0] + 0.025];
    block(m, s, a, b, 0, D - 0.001, y0 - 0.049, y0 + 0.001, tint(c, 0.95));
    block(m, s, a, b, 0, D - 0.02, y0 + 0.14, y0 + 0.16, c);
    for (let j = 1; j < 4; j++) block(m, s, (a + b) / 2 - 0.007, (a + b) / 2 + 0.007, (j * D) / 4 - 0.007, (j * D) / 4 + 0.007, y0, y0 + 0.14, c);
  }
  railing(m, s, e.front[0], e.front[1], D - 0.032, D - 0.004, y0, o);
  // Krakorce: kamenné ve dvou stupních, dřevěné jako šikmé vzpěry.
  const n = 3;
  for (let i = 0; i < n; i++) {
    const u = 0.05 + (i * (s.len - 0.1)) / (n - 1);
    if (o.masonry) { block(m, s, u - 0.025, u + 0.025, 0, D * 0.8, y0 - 0.095, y0 - 0.05, c); block(m, s, u - 0.025, u + 0.025, 0, D * 0.45, y0 - 0.145, y0 - 0.095, tint(c, 0.92)); } else { block(m, s, u - 0.018, u + 0.018, 0, D - 0.01, y0 - 0.085, y0 - 0.05, TIMBER); m.branch(spot(s, u, y0 - 0.22, 0), spot(s, u, y0 - 0.06, D * 0.8), 0.015, 0.015, TIMBER, 4); }
  }
}

export interface RoomLook { look: CutLook; extras: Set<CutExtra>; masonry: boolean; desert: boolean; color: THREE.Color; inset: number; load: number; seed: number }
/** Podlaha, strop a vybavení vyříznutého bloku. Zdi kolem kreslí sousední bloky. */
export function cutRoom(m: MeshBuilder, w: World, x: number, y: number, k: number, y0: number, h: number, o: RoomLook): void {
  const line = [0, o.inset, 1 - o.inset, 1];
  const floor = y0 + (k === 0 ? 0.05 : 0.002);
  const roof = y0 + h - 0.006;
  const [low, high] = [o.desert ? tint(o.color, 0.95) : o.masonry ? tint(STONE, 0.92) : tint(TIMBER, 1.45), o.masonry && !['sloupky', 'mriz'].includes(o.look) ? tint(o.color, 1.02) : tint(TIMBER, 1.15)];
  let [x0, x1, z0, z1] = [1, 0, 1, 0];
  for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
    if (!houseCovers(w, x, y, a - 1, b - 1, k)) continue;
    const [ax, bx, az, bz] = [line[a]!, line[a + 1]!, line[b]!, line[b + 1]!];
    if (b === 1) [x0, x1] = [Math.min(x0, ax), Math.max(x1, bx)];
    if (a === 1) [z0, z1] = [Math.min(z0, az), Math.max(z1, bz)];
    m.quad([x + ax, roof, y + az], [x + bx, roof, y + az], [x + bx, roof, y + bz], [x + ax, roof, y + bz], high);
    // Dlaždice nebo prkna navazují přes hranice čtverců.
    const n = Math.max(1, Math.round((bx - ax) * 6));
    const r = o.masonry ? Math.max(1, Math.round((bz - az) * 6)) : 1;
    for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) {
      const [px, qx, pz, qz] = [x + ax + ((bx - ax) * i) / n, x + ax + ((bx - ax) * (i + 1)) / n, y + az + ((bz - az) * j) / r, y + az + ((bz - az) * (j + 1)) / r];
      const odd = (Math.round(px * 6) + Math.round(pz * 6)) % 2 === 0;
      m.quad([px, floor, qz], [qx, floor, qz], [qx, floor, pz], [px, floor, pz], o.desert && o.masonry && odd ? tint(TILE, 1.1) : tint(low, odd ? 1.05 : 0.93));
    }
  }
  if (high.equals(tint(o.color, 1.02))) {
    // Křížová žebra klenby a svorník.
    const mid: [number, number, number] = [x + (x0 + x1) / 2, roof - 0.02, y + (z0 + z1) / 2];
    for (const a of [x0 + 0.02, x1 - 0.02]) for (const b of [z0 + 0.02, z1 - 0.02]) m.branch([x + a, roof - 0.13, y + b], mid, 0.013, 0.013, tint(STONE, 0.95), 4);
    m.blob(...mid, 0.03, 0.02, 0.03, 0, 1, STONE, 0);
  } else {
    // V průčelí stropní trámy končí za překladem.
    const [a, b] = [z0 > 0 ? z0 + 0.03 : 0, z1 < 1 ? z1 - 0.03 : 1];
    for (let i = 0; i < 4; i++) m.box(x + x0 + ((i + 0.5) * (x1 - x0)) / 4, y + (a + b) / 2, 0.035, b - a, roof - 0.035, roof, TIMBER);
  }

  // Kde se rohem dotýkají čtyři vyříznuté bloky, nestojí nic: strop podepře sloup.
  const s = w.structureAt(x, y)!;
  if ([[1, 0], [0, 1], [1, 1]].every(([a, b]) => { const c = w.isLand(x + a!, y + b!) ? w.structureAt(x + a!, y + b!) : null; return sameUnit(s, c) && cutAt(w, x + a!, y + b!, k) !== null; })) {
    const r = (o.masonry ? 0.06 : 0.04) + 0.01 * o.load;
    if (o.masonry) {
      m.prism(x + 1, y + 1, 8, r, r * 0.88, floor, roof - 0.08, (i) => tint(o.color, i % 2 ? 1.1 : 1), Math.PI / 8, false);
      m.box(x + 1, y + 1, r * 2.5, r * 2.5, floor, floor + 0.04, STONE);
      m.prism(x + 1, y + 1, 8, r * 0.9, r * 1.7, roof - 0.12, roof, () => STONE, Math.PI / 8, false);
    } else {
      m.box(x + 1, y + 1, r * 1.7, r * 1.7, floor, roof, TIMBER);
      for (const [dx, dy] of SIDES) m.branch([x + 1, roof - 0.17, y + 1], [x + 1 + dx * 0.17, roof - 0.01, y + 1 + dy * 0.17], 0.016, 0.016, TIMBER, 4);
    }
  }
  const [cx, cz] = [x + (x0 + x1) / 2, y + (z0 + z1) / 2];
  if (o.extras.has('lucerna')) {
    const top = roof - 0.02;
    m.branch([cx, top, cz], [cx, top - 0.09, cz], 0.004, 0.004, IRON, 3);
    m.prism(cx, cz, 6, 0.036, 0.012, top - 0.1, top - 0.075, () => (o.desert ? new THREE.Color('#d9ac45') : IRON));
    m.prism(cx, cz, 6, 0.018, 0.026, top - 0.15, top - 0.1, () => FLAME);
    m.prism(cx, cz, 6, 0.02, 0.028, top - 0.162, top - 0.15, () => IRON);
  }
  if (!o.extras.has('posezeni')) return;
  const turn = hash(o.seed, ...spotSeed(w, x, y).slice(0, 2), 3) < 0.5 ? 0 : Math.PI / 2;
  if (o.desert) {
    m.box(cx, cz, 0.4, 0.3, floor, floor + 0.01, CLOTH[o.seed % CLOTH.length]!, turn);
    for (let i = 0; i < 4; i++) { const f = i * 1.57 + 0.78; m.box(cx + Math.cos(f) * 0.15, cz + Math.sin(f) * 0.15, 0.085, 0.085, floor + 0.01, floor + 0.045, CLOTH[(o.seed + 1 + i) % CLOTH.length]!, f); }
    m.prism(cx, cz, 8, 0.05, 0.055, floor + 0.05, floor + 0.065, () => tint(TIMBER, 1.5));
    m.prism(cx, cz, 6, 0.03, 0.03, floor, floor + 0.05, () => TIMBER);
    return;
  }
  const [ux, uz] = [Math.cos(turn), -Math.sin(turn)];
  m.box(cx, cz, 0.24, 0.13, floor + 0.15, floor + 0.17, tint(TIMBER, 1.4), turn);
  for (const e of [-0.09, 0.09]) m.box(cx + ux * e, cz + uz * e, 0.025, 0.09, floor, floor + 0.15, TIMBER, turn);
  for (const e of [-0.13, 0.13]) { m.box(cx + uz * e, cz + ux * e, 0.24, 0.055, floor + 0.08, floor + 0.095, tint(TIMBER, 1.25), turn); for (const g of [-0.09, 0.09]) m.box(cx + uz * e + ux * g, cz + ux * e + uz * g, 0.02, 0.04, floor, floor + 0.08, TIMBER, turn); }
  m.prism(cx + ux * 0.05, cz + uz * 0.05, 6, 0.02, 0.015, floor + 0.17, floor + 0.215, () => new THREE.Color('#b5764a'));
}
