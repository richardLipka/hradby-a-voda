import * as THREE from 'three';
import { windmillAt } from '../sim/crafts';
import { SIDES } from '../sim/houses';
import type { World } from '../sim/world';
import { arched, type ArchShape, bar, block, CLOTH, DARK, FRAME, hallGlass, panel, type Seg, spot, STONE, TILE, TIMBER, tint } from './houseParts';
import type { HousePlan } from '../sim/housePlan';
import { hash, type MeshBuilder, type V3, wood } from './meshBuilder';
import { FLAME } from './snow';

/** Co dům dostane podle řemesla: vybavení u zdi, těleso větrného mlýna, vývěsní štít; a nárožní arkýř a vchod z vody. */

const IRON = new THREE.Color('#3b3f44');
const GOLD = new THREE.Color('#d8b04a');
const CLAY = new THREE.Color('#b8694a');
const PLANK = wood('#8a6643');
const HAY = new THREE.Color('#cdb25e');
const HIDE = new THREE.Color('#c79a6b');
const DYES = ['#3f5fa8', '#b8402f', '#d09a2c', '#4f8a5a'].map((c) => new THREE.Color(c));

// ---------------------------------------------------------------- vesnická řemesla

/** Kde u zdi pracuje řemeslník: rovný kus venku, nejraději vedle dveří a mimo cestu. */
export function workWall(w: World, plan: HousePlan, segs: Seg[]): Seg | null {
  const { door, more } = plan;
  const score = (s: Seg): number => {
    const [dx, dy] = SIDES[s.d]!;
    const [i, j] = [s.x + dx, s.y + dy];
    if (s.party || s.len < 0.45 || !w.isLand(i, j) || w.structureAt(i, j) || [door, ...more].some((e) => e && e.x === s.x && e.y === s.y && e.d === s.d)) return -Infinity;
    const p = spot(s, s.mid, 0, 0.3);
    if (Math.abs(plan.base - w.ground(p[0], p[2])) > 0.4 || w.depthAt(p[0], p[2]) > 0.03 || w.structureAt(s.x, s.y)!.house!.shore?.some((e) => e.d === s.d && e.kind !== 'rybnik')) return -Infinity;
    return (door?.d === s.d ? 3 : 0) - Math.hypot(s.x - (door?.x ?? s.x), s.y - (door?.y ?? s.y)) * 0.3 - (s.d === 3 ? 0.4 : 0);
  };
  const best = segs.map((s) => ({ s, v: score(s) })).reduce<{ s: Seg | null; v: number }>((a, b) => (b.v > a.v ? b : a), { s: null, v: -Infinity });
  return best.s;
}

function canopy(m: MeshBuilder, w: World, s: Seg, base: number, h: number, c: THREE.Color): void {
  // V lodžii je střechou patro.
  if (s.floor !== undefined) return;
  const [u0, u1, D] = [s.mid - 0.33, s.mid + 0.33, 0.4];
  const [hi, lo] = [base + Math.min(h - 0.06, 0.54), base + 0.42];
  for (const u of [u0 + 0.03, u1 - 0.03]) { const p = spot(s, u, 0, D - 0.03); m.box(p[0], p[2], 0.035, 0.035, w.ground(p[0], p[2]) - 0.05, lo, TIMBER); }
  block(m, s, u0, u1, D - 0.05, D - 0.01, lo - 0.02, lo + 0.015, TIMBER);
  const [a, b, d, e] = [spot(s, u0 - 0.03, lo, D + 0.05), spot(s, u1 + 0.03, lo, D + 0.05), spot(s, u1 + 0.03, hi, 0), spot(s, u0 - 0.03, hi, 0)];
  m.quad(a, b, d, e, c);
  m.quad(e, d, b, a, tint(c, 0.6));
}
const at = (w: World, s: Seg, u: number, off: number): V3 => { const p = spot(s, u, 0, off); return [p[0], s.floor ?? w.ground(p[0], p[2]), p[2]]; };
function barrel(m: MeshBuilder, p: V3, r: number, high: number): void {
  m.prism(p[0], p[2], 8, r * 0.82, r, p[1] - 0.02, p[1] + high / 2, () => PLANK);
  m.prism(p[0], p[2], 8, r, r * 0.82, p[1] + high / 2, p[1] + high, () => tint(PLANK, 1.06));
  for (const y of [0.25, 0.75]) m.prism(p[0], p[2], 8, r * 0.96, r * 0.96, p[1] + high * y - 0.007, p[1] + high * y + 0.007, () => IRON, 0, false);
}
/** Kolo opřené o zeď. */
function cartwheel(m: MeshBuilder, s: Seg, u: number, y: number, r: number): void {
  const n = 12;
  const pt = (i: number, k: number): V3 => { const f = (i / n) * Math.PI * 2; return spot(s, u + Math.cos(f) * r * k, y + Math.sin(f) * r * k, 0.05 - Math.sin(f) * r * 0.25 + r * 0.25); };
  for (let i = 0; i < n; i++) m.branch(pt(i, 1), pt(i + 1, 1), 0.014, 0.014, PLANK);
  for (let i = 0; i < n; i += 2) m.branch(spot(s, u, y, 0.05 + r * 0.25), pt(i, 1), 0.008, 0.008, TIMBER);
  m.branch(spot(s, u, y, 0.02 + r * 0.25), spot(s, u, y, 0.09 + r * 0.25), 0.022, 0.022, IRON, 6);
}

/** Vybavení řemeslníka u zdi s. */
export function craftYard(m: MeshBuilder, w: World, plan: HousePlan, s: Seg, craft: string, roof: THREE.Color): void {
  const { base, rule, unit } = plan;
  const h = rule.floorHeight;
  const c = rule.look === 'desert' ? HIDE : roof;
  if (craft === 'kovarna') {
    canopy(m, w, s, base, h, c);
    // Výheň s komínem, kovadlina na špalku a kád s vodou.
    const g = at(w, s, s.mid - 0.2, 0.1)[1];
    block(m, s, s.mid - 0.33, s.mid - 0.09, 0, 0.2, g - 0.05, base + 0.2, tint(STONE, 0.72));
    block(m, s, s.mid - 0.29, s.mid - 0.13, 0.04, 0.18, base + 0.2, base + 0.215, DARK);
    block(m, s, s.mid - 0.26, s.mid - 0.16, 0.07, 0.15, base + 0.215, base + 0.245, FLAME);
    block(m, s, s.mid - 0.3, s.mid - 0.12, 0, 0.11, base + 0.34, base + h + (s.floor === undefined ? 0.05 : -0.01), tint(STONE, 0.68));
    if (s.floor === undefined) {
    block(m, s, s.mid - 0.28, s.mid - 0.14, -0.03, 0.09, base + h + 0.05, base + h + 0.75, tint(STONE, 0.62));
    block(m, s, s.mid - 0.295, s.mid - 0.125, -0.045, 0.105, base + h + 0.75, base + h + 0.79, tint(STONE, 0.5));
    }
    const a = at(w, s, s.mid + 0.1, 0.24);
    m.prism(a[0], a[2], 7, 0.055, 0.05, a[1] - 0.03, a[1] + 0.12, () => TIMBER);
    block(m, s, s.mid + 0.07, s.mid + 0.13, 0.22, 0.26, a[1] + 0.12, a[1] + 0.15, IRON);
    block(m, s, s.mid + 0.02, s.mid + 0.18, 0.215, 0.265, a[1] + 0.15, a[1] + 0.185, tint(IRON, 1.25));
    barrel(m, at(w, s, s.mid + 0.27, 0.12), 0.06, 0.14);
    for (const u of [0.02, 0.08, 0.14]) panel(m, s, s.mid + u, s.mid + u + 0.012, base + 0.26, base + 0.4, 0.02, IRON);
  } else if (craft === 'hrncir') {
    // Pec ve tvaru úlu a police s hrnci.
    const o = at(w, s, s.mid - 0.17, 0.24);
    const seg = (r0: number, r1: number, y0: number, y1: number): void => m.prism(o[0], o[2], 10, r0, r1, o[1] + y0, o[1] + y1, (i) => tint(CLAY, 0.8 + 0.12 * hash(i, y0)), 0.3);
    seg(0.19, 0.185, -0.05, 0.14); seg(0.185, 0.14, 0.14, 0.28); seg(0.14, 0.05, 0.28, 0.37); seg(0.045, 0.04, 0.37, 0.48);
    const [nx, nz] = SIDES[s.d]!;
    m.box(o[0] + nx * 0.16, o[2] + nz * 0.16, nx ? 0.07 : 0.11, nx ? 0.11 : 0.07, o[1] - 0.02, o[1] + 0.12, DARK);
    m.box(o[0] + nx * 0.165, o[2] + nz * 0.165, nx ? 0.07 : 0.07, nx ? 0.07 : 0.07, o[1], o[1] + 0.05, FLAME);
    for (const [k, y] of [0.12, 0.3].entries()) {
      block(m, s, s.mid + 0.05, s.mid + 0.35, 0, 0.12, base + y - 0.015, base + y, PLANK);
      for (let i = 0; i < 4; i++) {
        const p = spot(s, s.mid + 0.09 + i * 0.073, 0, 0.065);
        const col = tint(CLAY, 0.85 + 0.4 * hash(unit, i, k));
        m.prism(p[0], p[2], 6, 0.018, 0.03, base + y, base + y + 0.05, () => col);
        m.prism(p[0], p[2], 6, 0.03, 0.016, base + y + 0.05, base + y + 0.085, () => col);
      }
    }
    for (const u of [0.06, 0.34]) block(m, s, s.mid + u - 0.01, s.mid + u + 0.01, 0.1, 0.12, at(w, s, s.mid + u, 0.11)[1] - 0.03, base + 0.36, TIMBER);
  } else if (craft === 'kolar') {
    for (const [u, r] of [[-0.23, 0.15], [0.07, 0.17], [0.29, 0.11]] as const) cartwheel(m, s, s.mid + u, at(w, s, s.mid + u, 0.1)[1] + r, r);
    const p = at(w, s, s.mid - 0.05, 0.33);
    for (let i = 0; i < 3; i++) m.branch([p[0], p[1] + 0.03 + i * 0.045, p[2]], [spot(s, s.mid + 0.3, 0, 0.33)[0], p[1] + 0.03 + i * 0.045, spot(s, s.mid + 0.3, 0, 0.33)[2]], 0.022, 0.018, PLANK, 5);
  } else if (craft === 'bednar') {
    canopy(m, w, s, base, h, c);
    for (const [u, o, r] of [[-0.24, 0.1, 0.075], [-0.08, 0.1, 0.075], [-0.16, 0.25, 0.07], [0.12, 0.11, 0.09], [0.28, 0.24, 0.055]] as const) barrel(m, at(w, s, s.mid + u, o), r, r * 2.5);
    const top = at(w, s, s.mid - 0.16, 0.1);
    barrel(m, [top[0], top[1] + 0.19, top[2]], 0.07, 0.17);
    for (const u of [0.02, 0.24]) { const n = 10; for (let i = 0; i < n; i++) { const f = (k: number): [number, number] => [s.mid + u + Math.cos((k / n) * Math.PI * 2) * 0.06, base + 0.33 + Math.sin((k / n) * Math.PI * 2) * 0.06]; bar(m, s, f(i), f(i + 1), 0.006, 0.02, IRON); } }
  } else if (craft === 'kozeluh') {
    for (const [i, u] of [-0.2, 0.17].entries()) {
      const g = at(w, s, s.mid + u, 0.26)[1];
      for (const e of [-0.14, 0.14]) m.branch(spot(s, s.mid + u + e, g - 0.03, 0.3), spot(s, s.mid + u + e, g + 0.42, 0.2), 0.012, 0.012, TIMBER);
      for (const [y, o] of [[0.06, 0.28], [0.4, 0.205]] as const) m.branch(spot(s, s.mid + u - 0.16, g + y, o), spot(s, s.mid + u + 0.16, g + y, o), 0.011, 0.011, TIMBER);
      const hide = tint(HIDE, i ? 0.8 : 1.1);
      const q: V3[] = [spot(s, s.mid + u - 0.1, g + 0.1, 0.275), spot(s, s.mid + u + 0.1, g + 0.09, 0.275), spot(s, s.mid + u + 0.08, g + 0.36, 0.215), spot(s, s.mid + u - 0.09, g + 0.37, 0.215)];
      m.quad(q[0]!, q[1]!, q[2]!, q[3]!, hide);
      m.quad(q[3]!, q[2]!, q[1]!, q[0]!, hide);
    }
    for (const u of [-0.02, 0.33]) vat(m, at(w, s, s.mid + u, 0.1), 0.075, tint(TIMBER, 0.7));
  } else if (craft === 'barvir') {
    for (const [i, u] of [-0.26, -0.07, 0.12].entries()) vat(m, at(w, s, s.mid + u, 0.27), 0.08, DYES[(i + unit) % DYES.length]!);
    for (const u of [-0.32, 0.32]) block(m, s, s.mid + u - 0.012, s.mid + u + 0.012, 0, 0.2, base + 0.5, base + 0.525, TIMBER);
    m.branch(spot(s, s.mid - 0.34, base + 0.535, 0.17), spot(s, s.mid + 0.34, base + 0.535, 0.17), 0.01, 0.01, TIMBER);
    for (let i = 0; i < 4; i++) {
      const [u0, long] = [s.mid - 0.29 + i * 0.15, 0.2 + 0.1 * hash(unit, i, 7)];
      block(m, s, u0, u0 + 0.12, 0.163, 0.177, base + 0.535 - long, base + 0.55, DYES[(i + unit + 1) % DYES.length]!);
    }
  }
}

/** Koželuhovo patro: mezi trámy jen řídké latě, za nimi visí kůže. */
export function dryLoft(m: MeshBuilder, s: Seg, y0: number, h: number, seed: number): void {
  const [a, b, lo, hi] = [0.05, s.len - 0.05, y0 + 0.1, y0 + h - 0.09];
  if (b - a < 0.2) return;
  panel(m, s, a, b, lo, hi, 0.014, DARK);
  const n = Math.max(2, Math.round((b - a) / 0.17));
  for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) * (b - a)) / n; panel(m, s, u - 0.055, u + 0.055, lo + 0.05 + 0.06 * hash(seed, i, 3), hi - 0.03, 0.018, tint(HIDE, 0.75 + 0.45 * hash(seed, i, s.d))); }
  for (let i = 0; i <= n * 2; i++) { const u = a + (i * (b - a)) / (n * 2); block(m, s, u - 0.009, u + 0.009, 0.012, 0.03, lo, hi, PLANK); }
  for (const y of [lo, hi]) block(m, s, a - 0.02, b + 0.02, 0.01, 0.036, y - 0.015, y + 0.015, TIMBER);
}
/** Barvířovy látky na bidlech z patra, dlouhé skoro až k zemi. */
export function clothPoles(m: MeshBuilder, s: Seg, y0: number, h: number, seed: number): void {
  if (s.len < 0.5) return;
  const y = y0 + h - 0.12;
  for (const u of [s.mid - 0.31, s.mid + 0.31]) { m.branch(spot(s, u, y, 0), spot(s, u, y, 0.2), 0.012, 0.01, TIMBER); m.branch(spot(s, u, y - 0.14, 0), spot(s, u, y, 0.14), 0.008, 0.008, TIMBER); }
  m.branch(spot(s, s.mid - 0.35, y + 0.012, 0.17), spot(s, s.mid + 0.35, y + 0.012, 0.17), 0.011, 0.011, TIMBER);
  for (let i = 0; i < 4; i++) {
    const u = s.mid - 0.29 + i * 0.15;
    const low = y - 0.42 - 0.14 * hash(seed, i, s.d);
    const c = DYES[(i + seed) % DYES.length]!;
    block(m, s, u, u + 0.13, 0.163, 0.177, low, y + 0.022, c);
    block(m, s, u, u + 0.13, 0.161, 0.179, low + 0.03, low + 0.05, tint(c, 1.5));
  }
}

/** Dílna městského řemeslníka před zdí, vejde se 0,17 na obě strany od u. */
export function townWork(m: MeshBuilder, w: World, plan: HousePlan, s: Seg, u: number, craft: string): void {
  const { base, unit } = plan;
  const g = (e: number, off: number): V3 => at(w, s, u + e, off);
  const [nx, nz] = SIDES[s.d]!;
  /** Police nebo pult na dvou nohách. */
  const bench = (o0: number, o1: number, y: number, c = PLANK): void => { block(m, s, u - 0.17, u + 0.17, o0, o1, base + y - 0.02, base + y, c); for (const e of [-0.15, 0.15]) block(m, s, u + e - 0.012, u + e + 0.012, o1 - 0.03, o1 - 0.006, g(e, o1)[1] - 0.03, base + y - 0.02, TIMBER); };
  switch (craft) {
    case 'hostinec': {
      const t = g(0, 0.26)[1];
      block(m, s, u - 0.15, u + 0.15, 0.21, 0.32, t + 0.15, t + 0.17, PLANK);
      for (const o of [0.12, 0.39]) block(m, s, u - 0.15, u + 0.15, o - 0.025, o + 0.025, t + 0.08, t + 0.1, tint(PLANK, 0.85));
      for (const e of [-0.12, 0.12]) block(m, s, u + e - 0.012, u + e + 0.012, 0.1, 0.41, t - 0.02, t + 0.08, TIMBER);
      for (const e of [-0.12, 0.12]) block(m, s, u + e - 0.012, u + e + 0.012, 0.255, 0.28, t, t + 0.15, TIMBER);
      for (const [e, o] of [[-0.08, 0.24], [0.02, 0.29], [0.1, 0.24]] as const) { const p = spot(s, u + e, 0, o); m.prism(p[0], p[2], 6, 0.013, 0.013, t + 0.17, t + 0.205, () => GOLD); }
      block(m, s, u - 0.008, u + 0.008, 0, 0.1, base + 0.5, base + 0.512, IRON);
      block(m, s, u - 0.025, u + 0.025, 0.07, 0.12, base + 0.41, base + 0.49, FLAME);
      barrel(m, g(-0.14, 0.05), 0.045, 0.12);
      break;
    }
    case 'pekar': {
      // Pec je půlkruhem vyklenutá ze zdi.
      const p = spot(s, u - 0.05, 0, 0.02);
      const low = g(-0.05, 0.15)[1] - 0.05;
      const brick = new THREE.Color('#b4694c');
      m.prism(p[0], p[2], 12, 0.16, 0.155, low, base + 0.2, (i) => tint(brick, 0.85 + 0.2 * hash(i, 1)));
      m.prism(p[0], p[2], 12, 0.155, 0.1, base + 0.2, base + 0.3, (i) => tint(brick, 0.9 + 0.2 * hash(i, 2)));
      m.prism(p[0], p[2], 12, 0.1, 0, base + 0.3, base + 0.35, () => brick);
      block(m, s, u - 0.1, u, 0.1, 0.182, base + 0.08, base + 0.19, DARK);
      block(m, s, u - 0.08, u - 0.02, 0.12, 0.186, base + 0.085, base + 0.115, FLAME);
      for (const [k, y] of [0.16, 0.32].entries()) { block(m, s, u + 0.1, u + 0.27, 0, 0.09, base + y - 0.012, base + y, PLANK); for (let i = 0; i < 3; i++) { const b = spot(s, u + 0.13 + i * 0.055, 0, 0.05); m.blob(b[0], base + y + 0.017, b[2], 0.024, 0.02, 0.024, 0, i + k, tint(new THREE.Color('#c98d45'), 0.85 + 0.3 * hash(unit, i, k)), 0); } }
      break;
    }
    case 'podkovar': {
      const low = g(-0.1, 0.1)[1] - 0.04;
      block(m, s, u - 0.17, u - 0.03, 0, 0.17, low, base + 0.2, tint(STONE, 0.7));
      block(m, s, u - 0.15, u - 0.05, 0.03, 0.14, base + 0.2, base + 0.23, FLAME);
      block(m, s, u - 0.17, u - 0.03, 0, 0.13, base + 0.38, base + 0.44, tint(STONE, 0.6));
      block(m, s, u - 0.14, u - 0.06, 0, 0.08, base + 0.44, base + plan.rule.floorHeight, tint(STONE, 0.65));
      const a = g(0.09, 0.2);
      m.prism(a[0], a[2], 7, 0.05, 0.045, a[1] - 0.03, a[1] + 0.12, () => TIMBER);
      block(m, s, u + 0.02, u + 0.16, 0.18, 0.225, a[1] + 0.13, a[1] + 0.17, tint(IRON, 1.25));
      block(m, s, u + 0.06, u + 0.12, 0.185, 0.22, a[1] + 0.11, a[1] + 0.13, IRON);
      // Podkovy na zdi.
      for (let i = 0; i < 3; i++) { const [cu, cy] = [u + 0.02 + i * 0.07, base + 0.4]; for (let k = 0; k < 6; k++) { const f = (q: number): [number, number] => { const v = Math.PI * (-0.2 + (1.4 * q) / 6); return [cu + Math.cos(v) * 0.025, cy + Math.sin(v) * 0.03]; }; bar(m, s, f(k), f(k + 1), 0.006, 0.02, IRON); } }
      break;
    }
    case 'krejci': {
      bench(0, 0.13, 0.2);
      for (let i = 0; i < 4; i++) m.branch(spot(s, u - 0.13 + i * 0.055, base + 0.222, 0.01), spot(s, u - 0.13 + i * 0.055, base + 0.222, 0.12), 0.022, 0.022, DYES[(i + unit) % DYES.length]!, 6);
      m.branch(spot(s, u - 0.1, base + 0.262, 0.01), spot(s, u - 0.1, base + 0.262, 0.12), 0.022, 0.022, DYES[(unit + 2) % DYES.length]!, 6);
      const p = g(0.12, 0.22);
      const dress = DYES[(unit + 1) % DYES.length]!;
      m.prism(p[0], p[2], 5, 0.05, 0.012, p[1] - 0.01, p[1] + 0.03, () => TIMBER);
      m.prism(p[0], p[2], 8, 0.075, 0.035, p[1] + 0.05, p[1] + 0.24, () => dress);
      m.prism(p[0], p[2], 8, 0.035, 0.05, p[1] + 0.24, p[1] + 0.34, () => tint(dress, 1.15));
      m.blob(p[0], p[1] + 0.38, p[2], 0.022, 0.028, 0.022, 0, 1, PLANK, 0);
      break;
    }
    case 'lekarnik': {
      panel(m, s, u - 0.17, u + 0.17, base + 0.17, base + 0.52, 0.012, TIMBER);
      panel(m, s, u - 0.15, u + 0.15, base + 0.19, base + 0.5, 0.016, DARK);
      for (const [k, y] of [0.19, 0.345].entries()) {
        block(m, s, u - 0.165, u + 0.165, 0, 0.065, base + y - 0.015, base + y, PLANK);
        for (let i = 0; i < 5; i++) { const p = spot(s, u - 0.12 + i * 0.06, 0, 0.038); const c = [DYES[0]!, DYES[3]!, GOLD, DYES[1]!, FRAME][(i + k * 2 + unit) % 5]!; m.prism(p[0], p[2], 6, 0.02, 0.017, base + y, base + y + 0.055, () => c); m.prism(p[0], p[2], 6, 0.007, 0.009, base + y + 0.055, base + y + 0.085, () => c); }
      }
      for (const e of [-0.13, 0, 0.13]) { const p = g(e, 0.15); m.prism(p[0], p[2], 7, 0.03, 0.042, p[1] - 0.02, p[1] + 0.07, () => CLAY); m.blob(p[0], p[1] + 0.11, p[2], 0.045, 0.05, 0.045, 0.3, Math.round(e * 100) + 20, new THREE.Color(e === 0 ? '#8a7fb0' : '#5f8a4a')); }
      break;
    }
    case 'zamecnik': {
      // Mříže opřené o zeď a ponk se svěrákem.
      for (const [i, e] of [-0.1, 0.02].entries()) {
        const low = g(e, 0.1)[1];
        for (let k = 0; k <= 4; k++) m.branch(spot(s, u + e - 0.07 + k * 0.035, low, 0.1 + i * 0.02), spot(s, u + e - 0.07 + k * 0.035, low + 0.42 - i * 0.05, 0.02 + i * 0.02), 0.005, 0.005, IRON, 3);
        for (const f of [0.1, 0.5, 0.9]) m.branch(spot(s, u + e - 0.08, low + (0.42 - i * 0.05) * f, 0.1 + i * 0.02 - 0.08 * f), spot(s, u + e + 0.08, low + (0.42 - i * 0.05) * f, 0.1 + i * 0.02 - 0.08 * f), 0.006, 0.006, IRON, 3);
      }
      const b = g(0.12, 0.24);
      m.box(b[0], b[2], nx ? 0.1 : 0.16, nx ? 0.16 : 0.1, b[1] + 0.16, b[1] + 0.185, PLANK);
      for (const e of [0.06, 0.18]) block(m, s, u + e - 0.012, u + e + 0.012, 0.22, 0.26, g(e, 0.24)[1] - 0.03, b[1] + 0.16, TIMBER);
      m.box(b[0], b[2], 0.035, 0.035, b[1] + 0.185, b[1] + 0.23, IRON);
      break;
    }
    case 'rybar': {
      // Síť na zdi a stojan s rybami.
      for (let i = 0; i <= 5; i++) { const e = -0.17 + i * 0.05; if (i < 5) { bar(m, s, [u + e, base + 0.16], [u + e + 0.05, base + 0.52], 0.004, 0.02, FRAME); bar(m, s, [u + e + 0.05, base + 0.16], [u + e, base + 0.52], 0.004, 0.024, FRAME); } }
      for (const y of [0.24, 0.32, 0.4, 0.48]) bar(m, s, [u - 0.17, base + y], [u + 0.08, base + y], 0.004, 0.022, FRAME);
      panel(m, s, u - 0.19, u + 0.1, base + 0.52, base + 0.54, 0.026, TIMBER);
      const y = g(0, 0.24)[1];
      for (const e of [-0.16, 0.16]) block(m, s, u + e - 0.01, u + e + 0.01, 0.23, 0.25, y - 0.03, y + 0.34, TIMBER);
      m.branch(spot(s, u - 0.18, y + 0.33, 0.24), spot(s, u + 0.18, y + 0.33, 0.24), 0.009, 0.009, TIMBER);
      for (let i = 0; i < 6; i++) { const p = spot(s, u - 0.125 + i * 0.05, 0, 0.24); m.blob(p[0], y + 0.26, p[2], 0.014, 0.045, 0.014, 0, i, new THREE.Color('#aebcc4'), 0); m.blob(p[0], y + 0.205, p[2], 0.02, 0.012, 0.02, 0, i, new THREE.Color('#8fa0aa'), 0); }
      break;
    }
    case 'vinar': {
      // Réva po zdi a ležící sudy.
      const green = new THREE.Color('#5f8a3f');
      m.branch(spot(s, u - 0.15, g(-0.15, 0.04)[1] - 0.03, 0.04), spot(s, u - 0.13, base + 0.5, 0.03), 0.014, 0.01, TIMBER);
      m.branch(spot(s, u - 0.13, base + 0.48, 0.03), spot(s, u + 0.17, base + 0.52, 0.03), 0.01, 0.007, TIMBER);
      for (let i = 0; i < 8; i++) { const e = i < 2 ? -0.14 : -0.14 + (i - 1) * 0.05; const p = spot(s, u + e, 0, 0.045); const y = base + (i < 2 ? 0.26 + i * 0.12 : 0.5 + 0.03 * hash(unit, i)); m.blob(p[0], y, p[2], 0.05, 0.045, 0.05, 0.3, i, tint(green, 0.85 + 0.3 * hash(i, 4))); if (i % 2) for (let k = 0; k < 3; k++) m.blob(p[0] + nx * 0.03, y - 0.05 - k * 0.018, p[2] + nz * 0.03, 0.018 - k * 0.004, 0.016, 0.018 - k * 0.004, 0, k, new THREE.Color('#6d3a7c'), 0); }
      for (const [e, up] of [[-0.06, 0], [0.08, 0], [0.01, 1]] as const) {
        const low = g(e, 0.17)[1] + 0.065 + up * 0.105;
        m.branch(spot(s, u + e, low, 0.08), spot(s, u + e, low, 0.26), 0.064, 0.064, PLANK, 9);
        const front = spot(s, u + e, low, 0.262);
        m.box(front[0], front[2], nx ? 0.006 : 0.07, nx ? 0.07 : 0.006, low - 0.035, low + 0.035, tint(PLANK, 1.25));
        for (const o of [0.11, 0.23]) m.branch(spot(s, u + e, low, o), spot(s, u + e, low, o + 0.012), 0.068, 0.068, IRON, 9);
      }
      break;
    }
    case 'svec': {
      bench(0.02, 0.14, 0.17);
      for (const [y, n] of [[0.17, 3], [0.36, 4]] as const) {
        if (y > 0.2) block(m, s, u - 0.17, u + 0.17, 0, 0.08, base + y - 0.012, base + y, PLANK);
        for (let i = 0; i < n; i++) { const v = u - 0.12 + (i * 0.25) / (n - 1); const c = tint(HIDE, 0.6 + 0.5 * hash(unit, i, n)); block(m, s, v - 0.012, v + 0.03, 0.03, 0.055, base + y, base + y + 0.02, c); block(m, s, v - 0.014, v + 0.006, 0.03, 0.055, base + y + 0.02, base + y + 0.07, c); }
      }
      for (const [i, e] of [-0.11, 0.1].entries()) panel(m, s, u + e - 0.045, u + e + 0.045, base + 0.45, base + 0.56, 0.014 + i * 0.002, tint(HIDE, i ? 0.8 : 1.1));
      const p = g(0.02, 0.24);
      m.prism(p[0], p[2], 7, 0.04, 0.045, p[1] - 0.02, p[1] + 0.09, () => PLANK);
      break;
    }
    case 'lazebnik': {
      const p = g(-0.05, 0.19);
      const copper = new THREE.Color('#b9703f');
      m.prism(p[0], p[2], 12, 0.11, 0.14, p[1] - 0.02, p[1] + 0.16, (i) => tint(copper, 0.9 + 0.2 * (i % 2)), 0, false);
      m.prism(p[0], p[2], 12, 0.135, 0.135, p[1] + 0.12, p[1] + 0.135, () => new THREE.Color('#8fc4d6'));
      m.prism(p[0], p[2], 12, 0.146, 0.146, p[1] + 0.145, p[1] + 0.16, () => tint(copper, 1.2), 0, false);
      for (let i = 0; i < 3; i++) m.blob(p[0] + 0.03 * (i - 1), p[1] + 0.22 + i * 0.07, p[2] + 0.02 * i, 0.03 + i * 0.012, 0.025 + i * 0.008, 0.03 + i * 0.012, 0.2, i, new THREE.Color('#eef2f3'), 0);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) { const e = 0.11 + i * 0.045 + r * 0.022; const y = g(0.15, 0.08)[1] + 0.02 + r * 0.038; m.branch(spot(s, u + e, y, 0.01), spot(s, u + e, y, 0.16), 0.02, 0.02, tint(PLANK, 0.8 + 0.3 * hash(r, i)), 6); }
      block(m, s, u - 0.17, u + 0.06, 0.03, 0.045, base + 0.5, base + 0.512, TIMBER);
      for (const e of [-0.15, -0.05]) block(m, s, u + e, u + e + 0.07, 0.028, 0.048, base + 0.34, base + 0.515, FRAME);
      break;
    }
  }
}

/** Dřevěný jeřáb nad vraty v patře: sloup u dveří, rameno, kladka a na laně náklad. */
export function loadCrane(m: MeshBuilder, s: Seg, y0: number, h: number, seed: number): void {
  m.mark('jerab');
  const wood = tint(TIMBER, 1.2);
  // Plošinka s nízkým bočním zábradlím, vpředu volná.
  block(m, s, s.mid - 0.19, s.mid + 0.19, 0, 0.17, y0 - 0.035, y0, PLANK);
  for (const e of [-0.15, 0.15]) m.branch(spot(s, s.mid + e, y0 - 0.17, 0), spot(s, s.mid + e, y0 - 0.03, 0.14), 0.013, 0.013, TIMBER);
  for (const e of [-0.185, 0.185]) { block(m, s, s.mid + e - 0.008, s.mid + e + 0.008, 0, 0.17, y0 + 0.12, y0 + 0.135, wood); block(m, s, s.mid + e - 0.008, s.mid + e + 0.008, 0.155, 0.17, y0, y0 + 0.12, wood); }
  panel(m, s, s.mid - 0.125, s.mid + 0.125, y0, y0 + 0.43, 0.018, TIMBER);
  panel(m, s, s.mid - 0.105, s.mid + 0.105, y0, y0 + 0.41, 0.022, PLANK);
  panel(m, s, s.mid - 0.105, s.mid - 0.02, y0, y0 + 0.41, 0.026, DARK);
  // Otočný sloup, rameno a vzpěra.
  const top = y0 + h - 0.13;
  const [u, tip] = [s.mid + 0.15, 0.4];
  m.branch(spot(s, u, y0 - 0.02, 0.05), spot(s, u, top + 0.02, 0.05), 0.02, 0.018, wood);
  for (const y of [y0 + 0.06, top - 0.06]) block(m, s, u - 0.026, u + 0.026, 0, 0.075, y - 0.01, y + 0.01, IRON);
  const end = spot(s, s.mid, top + 0.015, tip);
  m.branch(spot(s, u + 0.02, top, 0.01), end, 0.018, 0.014, wood);
  m.branch(spot(s, u, top - 0.2, 0.05), spot(s, s.mid + 0.06, top + 0.005, 0.26), 0.011, 0.011, wood);
  const p = spot(s, s.mid, 0, tip - 0.02);
  const [nx] = SIDES[s.d]!;
  m.box(p[0], p[2], nx ? 0.05 : 0.016, nx ? 0.016 : 0.05, top - 0.055, top - 0.005, IRON);
  const rope = new THREE.Color('#c9b083');
  const hook = y0 - 0.12 - 0.25 * hash(seed, 107);
  m.branch([p[0], top - 0.03, p[2]], [p[0], hook, p[2]], 0.004, 0.004, rope, 3);
  m.branch([p[0], hook, p[2]], [p[0], hook - 0.03, p[2]], 0.007, 0.007, IRON, 4);
  // Žok, sud, nebo jen prázdný hák.
  const load = hash(seed, 108);
  if (load < 0.4) { m.blob(p[0], hook - 0.09, p[2], 0.05, 0.06, 0.05, 0.12, 3, new THREE.Color('#d8c9a3')); m.prism(p[0], p[2], 6, 0.018, 0.018, hook - 0.045, hook - 0.03, () => rope); } else if (load < 0.75) barrel(m, [p[0], hook - 0.14, p[2]], 0.045, 0.11);
  else m.branch([p[0], hook - 0.03, p[2]], [p[0] + (nx ? 0 : 0.02), hook - 0.045, p[2] + (nx ? 0.02 : 0)], 0.006, 0.005, IRON, 4);
}

function vat(m: MeshBuilder, p: V3, r: number, c: THREE.Color): void {
  m.prism(p[0], p[2], 9, r, r * 1.08, p[1] - 0.03, p[1] + 0.13, () => PLANK, 0, false);
  m.prism(p[0], p[2], 9, r * 1.05, r * 1.05, p[1] + 0.1, p[1] + 0.115, () => c);
}

/** Stěna stodoly: ondřejské kříže, větrací škvíry a místo oken nic. */
export function barnWall(m: MeshBuilder, s: Seg, y0: number, h: number, seed: number): void {
  const [a, b, lo, hi] = [0.03, s.len - 0.03, y0 + 0.06, y0 + h - 0.05];
  if (s.len < 0.4) return;
  for (const u of [a, b]) panel(m, s, u - 0.018, u + 0.018, lo, hi, 0.012, TIMBER);
  bar(m, s, [a, lo], [b, hi], 0.014, 0.014, TIMBER);
  bar(m, s, [a, hi], [b, lo], 0.014, 0.016, TIMBER);
  for (let i = 0; i < 3; i++) { const u = s.mid - 0.09 + i * 0.09 + 0.01 * hash(seed, i); if (u > 0.05 && u < s.len - 0.05) panel(m, s, u - 0.006, u + 0.006, y0 + h * 0.62, y0 + h * 0.8, 0.02, DARK); }
}
/** Otvor na seno ve štítu nad vraty s kladkou. */
export function hayloft(m: MeshBuilder, w: World, s: Seg, base: number, h: number): void {
  block(m, s, s.mid - 0.012, s.mid + 0.012, 0, 0.26, base + h + 0.02, base + h + 0.05, TIMBER);
  const p = spot(s, s.mid + 0.42, 0, 0.12);
  const g = w.ground(p[0], p[2]);
  if (Math.abs(g - base) < 0.3) { m.blob(p[0], g + 0.06, p[2], 0.17, 0.13, 0.14, 0.2, 5, HAY); }
}

// ---------------------------------------------------------------- větrný mlýn

export const SMOCK = 0.72;
/** Těleso mlýna nad věží; lopatky přidává works.ts, protože se točí. */
export function millBody(m: MeshBuilder, w: World, plan: HousePlan, tiles: [number, number][], inset: number): void {
  const { x, y, d } = windmillAt(w, tiles);
  const n = w.structureAt(x, y)!.house!.floors.length;
  const y0 = plan.base + n * plan.rule.floorHeight;
  const [cx, cz] = [x + 0.5, y + 0.5];
  const half = 0.5 - inset;
  const wood = new THREE.Color('#7d6449');
  if (plan.rule.look === 'desert') {
    // Perský mlýn: mezi zdmi se kolem svislé hřídele otáčejí rákosové lopatky, přední zeď pouští vítr jen na jednu půlku.
    const c = new THREE.Color('#cfa877');
    const turn = SIDES[d]![0] !== 0 ? Math.PI / 2 : 0;
    const [nx, nz] = SIDES[d]!;
    m.box(cx, cz, 2 * half + 0.06, 2 * half + 0.06, y0 - 0.03, y0 + 0.05, tint(c, 1.08));
    for (const k of [-1, 1]) {
      const o = k * (half - 0.03);
      m.box(cx - nz * o, cz + nx * o, 0.06, 2 * half, y0 + 0.05, y0 + 0.9, tint(c, k > 0 ? 1 : 0.94), turn);
      for (let i = 0; i < 3; i++) m.box(cx - nz * o + nx * (i - 1) * half * 0.7, cz + nx * o + nz * (i - 1) * half * 0.7, 0.07, 0.07, y0 + 0.9, y0 + 0.96, c, turn);
    }
    m.box(cx + nx * (half - 0.03) - nz * half * 0.5, cz + nz * (half - 0.03) + nx * half * 0.5, half, 0.06, y0 + 0.05, y0 + 0.82, tint(c, 0.97), turn);
    m.box(cx, cz, 2 * half, 0.05, y0 + 0.84, y0 + 0.89, TIMBER, turn);
    return;
  }
  const body = (i: number): THREE.Color => tint(wood, 0.88 + 0.2 * hash(i, 3));
  const R = Math.min(0.4, half * 1.12);
  m.box(cx, cz, 2 * half + 0.05, 2 * half + 0.05, y0 - 0.03, y0 + 0.03, TIMBER);
  m.prism(cx, cz, 8, R, R * 0.72, y0 + 0.02, y0 + SMOCK, body, Math.PI / 8);
  for (const f of [0.33, 0.66]) m.prism(cx, cz, 8, R * (1 - 0.28 * f) + 0.012, R * (1 - 0.28 * f) + 0.008, y0 + SMOCK * f - 0.012, y0 + SMOCK * f + 0.012, () => TIMBER, Math.PI / 8, false);
  // Otočná čepice a hřídel.
  const cap = new THREE.Color('#5d4a38');
  m.prism(cx, cz, 8, R * 0.86, R * 0.8, y0 + SMOCK, y0 + SMOCK + 0.05, () => tint(cap, 0.8), Math.PI / 8);
  m.prism(cx, cz, 8, R * 0.8, R * 0.55, y0 + SMOCK + 0.05, y0 + SMOCK + 0.2, () => cap, Math.PI / 8);
  m.prism(cx, cz, 8, R * 0.55, 0, y0 + SMOCK + 0.2, y0 + SMOCK + 0.3, () => tint(cap, 1.1), Math.PI / 8);
  const [nx, nz] = SIDES[d]!;
  const hub = y0 + SMOCK + 0.09;
  m.branch([cx, hub, cz], [cx + nx * SAIL_OFF, hub, cz + nz * SAIL_OFF], 0.035, 0.03, TIMBER, 6);
  // Ocas, kterým se čepice natáčí po větru.
  m.branch([cx - nx * R * 0.7, hub + 0.02, cz - nz * R * 0.7], [cx - nx * 0.62, y0 + 0.12, cz - nz * 0.62], 0.016, 0.014, TIMBER);
  // Okénko.
  m.box(cx + nx * R * 0.86, cz + nz * R * 0.86, nx ? 0.05 : 0.09, nx ? 0.09 : 0.05, y0 + 0.22, y0 + 0.34, DARK);
}
/** Vzdálenost lopatek od osy věže a výška hřídele nad ní. */
export const SAIL_OFF = 0.52;
export const HUB = SMOCK + 0.09;

// ---------------------------------------------------------------- vývěsní štíty

/** Štít na kovaném rameni, kolmo ke zdi, se znakem řemesla z obou stran. */
export function shopSign(m: MeshBuilder, s: Seg, u: number, y: number, craft: string, seed: number, desert: boolean): void {
  block(m, s, u - 0.007, u + 0.007, 0, 0.27, y, y + 0.014, IRON);
  m.branch(spot(s, u, y - 0.1, 0.004), spot(s, u, y, 0.13), 0.005, 0.005, IRON);
  m.branch(spot(s, u, y + 0.012, 0.27), spot(s, u, y + 0.045, 0.245), 0.005, 0.004, IRON);
  const [C, R] = [0.16, 0.09];
  const mid = y - 0.115;
  for (const o of [C - 0.05, C + 0.05]) block(m, s, u - 0.002, u + 0.002, o - 0.002, o + 0.002, mid + R - 0.02, y, IRON);
  const plate = desert ? TILE : craft === 'hostinec' ? new THREE.Color('#3f5a3c') : CLOTH[Math.floor(hash(seed, 65) * CLOTH.length)]!;
  /** Plochý mnohoúhelník viditelný z obou stran; vrstva t je půlka tloušťky. */
  const flat = (p: [number, number][], t: number, c: THREE.Color): void => {
    const f = p.map(([a, b]): [number, number] => [C + a, mid + b]);
    for (let i = 1; i + 1 < f.length; i++) {
      m.tri(spot(s, u + t, f[0]![1], f[0]![0]), spot(s, u + t, f[i]![1], f[i]![0]), spot(s, u + t, f[i + 1]![1], f[i + 1]![0]), c);
      m.tri(spot(s, u + t, f[i + 1]![1], f[i + 1]![0]), spot(s, u + t, f[i]![1], f[i]![0]), spot(s, u + t, f[0]![1], f[0]![0]), c);
      m.tri(spot(s, u - t, f[0]![1], f[0]![0]), spot(s, u - t, f[i + 1]![1], f[i + 1]![0]), spot(s, u - t, f[i]![1], f[i]![0]), c);
      m.tri(spot(s, u - t, f[i]![1], f[i]![0]), spot(s, u - t, f[i + 1]![1], f[i + 1]![0]), spot(s, u - t, f[0]![1], f[0]![0]), c);
    }
  };
  const disc = (a: number, b: number, r: number, t: number, c: THREE.Color, rb = r, n = 10): void => flat(Array.from({ length: n }, (_, i): [number, number] => [a + Math.cos((i / n) * Math.PI * 2) * r, b + Math.sin((i / n) * Math.PI * 2) * rb]), t, c);
  const rect = (a0: number, a1: number, b0: number, b1: number, t: number, c: THREE.Color): void => flat([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], t, c);
  const line = (a: [number, number], b: [number, number], k: number, t: number, c: THREE.Color): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const [p, q] = [(-(b[1] - a[1]) / l) * k, ((b[0] - a[0]) / l) * k]; flat([[a[0] - p, a[1] - q], [b[0] - p, b[1] - q], [b[0] + p, b[1] + q], [a[0] + p, a[1] + q]], t, c); };
  if (desert) { disc(0, 0, R + 0.01, 0.004, GOLD); disc(0, 0, R, 0.006, plate); } else {
    const shield = (k: number): [number, number][] => [[-R * k, R * k], [-R * k, -R * 0.2 * k], [-R * 0.55 * k, -R * 0.8 * k], [0, -R * 1.1 * k], [R * 0.55 * k, -R * 0.8 * k], [R * k, -R * 0.2 * k], [R * k, R * k]];
    flat(shield(1.1), 0.004, GOLD);
    flat(shield(1), 0.006, plate);
  }
  const [T, T2] = [0.009, 0.011];
  switch (craft) {
    case 'hostinec': disc(0.035, -0.005, 0.03, T, GOLD); disc(0.035, -0.005, 0.018, T2 - 0.001, plate); rect(-0.045, 0.03, -0.05, 0.03, T2, GOLD); disc(-0.008, 0.035, 0.042, T2 + 0.001, FRAME, 0.018); break;
    case 'pekar': for (const [a, b] of [[-0.027, 0.012], [0.027, 0.012], [0, -0.028]] as const) { disc(a, b, 0.034, T, GOLD); } for (const [a, b] of [[-0.027, 0.012], [0.027, 0.012], [0, -0.028]] as const) disc(a, b, 0.018, T2, plate); break;
    case 'svec': rect(-0.035, 0.005, -0.045, 0.055, T, HIDE); flat([[-0.035, -0.05], [0.05, -0.05], [0.045, -0.022], [0.005, -0.01], [-0.035, -0.01]], T2, HIDE); rect(-0.04, 0.052, -0.058, -0.048, T2, DARK); break;
    case 'podkovar': disc(0, 0, 0.058, T, FRAME); disc(0, 0, 0.034, T2, plate); rect(-0.03, 0.03, -0.062, -0.02, T2, plate); break;
    case 'krejci': line([-0.035, -0.03], [0.04, 0.055], 0.007, T, FRAME); line([0.035, -0.03], [-0.04, 0.055], 0.007, T2, FRAME); for (const a of [-0.037, 0.037]) { disc(a, -0.042, 0.02, T, GOLD); disc(a, -0.042, 0.01, T2 + 0.001, plate); } break;
    case 'lekarnik': flat([[-0.028, -0.05], [0.028, -0.05], [0.045, 0.015], [-0.045, 0.015]], T, GOLD); line([0.005, 0], [0.045, 0.06], 0.008, T2, FRAME); break;
    case 'zamecnik': disc(-0.035, 0, 0.028, T, GOLD); disc(-0.035, 0, 0.014, T2, plate); rect(-0.01, 0.06, -0.007, 0.007, T, GOLD); rect(0.03, 0.04, -0.028, 0, T, GOLD); rect(0.048, 0.058, -0.028, 0, T, GOLD); break;
    case 'rybar': disc(-0.01, 0, 0.045, T, FRAME, 0.024); flat([[0.025, 0], [0.062, -0.028], [0.062, 0.028]], T, FRAME); disc(-0.034, 0.005, 0.006, T2, DARK, 0.006, 6); break;
    case 'vinar': for (const [a, b] of [[-0.027, 0.012], [0, 0.012], [0.027, 0.012], [-0.014, -0.012], [0.014, -0.012], [0, -0.036]] as const) disc(a, b, 0.0145, T, new THREE.Color('#7a3f86'), 0.0145, 7); flat([[0, 0.025], [0.035, 0.035], [0.015, 0.06], [-0.02, 0.055]], T, new THREE.Color('#6f9a4c')); break;
    case 'lazebnik': flat([[-0.055, 0.02], [-0.04, -0.03], [0.04, -0.03], [0.055, 0.02]], T, GOLD); rect(-0.06, 0.06, 0.016, 0.028, T2, GOLD); break;
  }
}

// ---------------------------------------------------------------- nárožní arkýř

/** Šestiboký až osmiboký arkýř na rohu: corner je roh domu, out míří ven od obou zdí. */
export function turret(m: MeshBuilder, at: Seg, corner: V3, out: [number, number], base: number, h: number, floors: number, wall: THREE.Color, roof: THREE.Color, desert: boolean): void {
  m.mark('arkyr_vez');
  const [x, , z] = corner;
  const [R, turn] = [0.165, Math.PI / 8];
  const c = desert ? new THREE.Color('#7a5230') : wall;
  const [lo, hi] = [base + h + 0.02, base + h * floors + 0.1];
  const trim = desert ? tint(c, 1.2) : STONE;
  m.prism(x, z, 8, 0.03, R * 0.6, lo - 0.22, lo - 0.1, () => tint(trim, 0.8), turn);
  m.prism(x, z, 8, R * 0.65, R + 0.012, lo - 0.1, lo, () => tint(trim, 0.92), turn);
  m.prism(x, z, 8, R, R, lo, hi, () => c, turn);
  for (let k = 1; k <= floors; k++) m.prism(x, z, 8, R + 0.012, R + 0.012, Math.min(hi, base + h * k + 0.05) - 0.03, Math.min(hi, base + h * k + 0.05), () => trim, turn, false);
  // Okna jen na stranách, které koukají ven.
  for (let i = 0; i < 8; i++) {
    const f = turn + ((i + 0.5) / 8) * Math.PI * 2;
    const [nx, nz] = [Math.cos(f), Math.sin(f)];
    if (nx * out[0] < -0.5 || nz * out[1] < -0.5) continue;
    const off = R * Math.cos(turn);
    const quad = (half: number, y0: number, y1: number, e: number, col: THREE.Color): void => { const p = (k: number, y: number): V3 => [x + nx * (off + e) + nz * k, y, z + nz * (off + e) - nx * k]; m.quad(p(-half, y0), p(half, y0), p(half, y1), p(-half, y1), col); };
    for (let k = 1; k < floors; k++) {
      const y0 = base + h * k + 0.2;
      const y1 = base + h * (k + 1) - 0.13;
      quad(0.045, y0 - 0.02, y1 + 0.02, 0.004, trim);
      quad(0.032, y0, y1, 0.008, hallGlass(at, y0 + i));
      if (desert) for (let r = 0; r < 4; r++) quad(0.032, y0 + 0.03 + (r * (y1 - y0)) / 4, y0 + 0.045 + (r * (y1 - y0)) / 4, 0.011, trim);
      else quad(0.004, y0, y1, 0.011, FRAME);
    }
  }
  if (desert) {
    for (const [r0, r1, a, b] of [[R + 0.02, R * 0.95, 0, 0.09], [R * 0.95, R * 0.6, 0.09, 0.18], [R * 0.6, 0, 0.18, 0.24]] as const) m.prism(x, z, 8, r0, r1, hi + a, hi + b, () => TILE, turn);
    m.branch([x, hi + 0.22, z], [x, hi + 0.33, z], 0.007, 0.004, GOLD);
    return;
  }
  m.prism(x, z, 8, R + 0.045, 0.05, hi, hi + 0.36, (i) => tint(roof, 0.92 + 0.12 * (i % 2)), turn);
  m.prism(x, z, 8, 0.05, 0, hi + 0.36, hi + 0.56, () => roof, turn);
  m.blob(x, hi + 0.57, z, 0.018, 0.018, 0.018, 0, 1, GOLD, 0);
}

// ---------------------------------------------------------------- vchod z vody

/** Portál, kterým se do domu vstupuje rovnou z lodi, a nad ním okna sálu. */
export function waterGate(m: MeshBuilder, s: Seg, base: number, h: number, masonry: boolean, desert: boolean): void {
  m.mark('vodni_vchod');
  const shape: ArchShape = desert ? 'horseshoe' : 'keel';
  const [w, spring] = [0.24, base + h * (desert ? 0.46 : 0.44)];
  if (desert) panel(m, s, s.mid - 0.19, s.mid + 0.19, base, base + h - 0.05, 0.02, TILE);
  arched(m, s, s.mid, w + 0.07, base, spring, 0.025, masonry || desert ? FRAME : TIMBER, shape);
  arched(m, s, s.mid, w, base, spring, 0.03, DARK, shape);
  // Mříž nebo dvoukřídlé dveře pootevřené do tmy.
  if (desert) for (const u of [-0.075, 0.075]) panel(m, s, s.mid + u - 0.035, s.mid + u + 0.035, base, spring, 0.034, tint(TIMBER, 1.25));
  else { for (let i = -2; i <= 2; i++) panel(m, s, s.mid + i * 0.045 - 0.004, s.mid + i * 0.045 + 0.004, base + 0.12, spring + 0.03, 0.034, IRON); for (const y of [0.12, 0.22]) panel(m, s, s.mid - w / 2, s.mid + w / 2, base + y, base + y + 0.008, 0.036, IRON); }
  block(m, s, s.mid - 0.17, s.mid + 0.17, 0, 0.07, base - 0.03, base + 0.005, STONE);
  for (const u of [-0.24, 0.24]) if (s.mid + u > 0.05 && s.mid + u < s.len - 0.05) block(m, s, s.mid + u - 0.015, s.mid + u + 0.015, 0, 0.06, base + 0.42, base + 0.5, desert ? GOLD : FLAME);
}
/** Benátské trojokno s balustrádou nad vchodem z vody. */
export function waterHall(m: MeshBuilder, s: Seg, y0: number, h: number): void {
  m.mark('sal');
  const [lo, spring] = [y0 + 0.03, y0 + h - 0.27];
  panel(m, s, s.mid - 0.25, s.mid + 0.25, y0 + 0.01, y0 + h - 0.07, 0.013, STONE);
  for (const u of [-0.155, 0, 0.155]) {
    arched(m, s, s.mid + u, 0.135, lo, spring, 0.017, FRAME, 'keel');
    arched(m, s, s.mid + u, 0.1, lo, spring, 0.021, hallGlass(s, y0 + u), 'keel');
  }
  block(m, s, s.mid - 0.27, s.mid + 0.27, 0, 0.1, y0 - 0.03, y0 + 0.005, STONE);
  block(m, s, s.mid - 0.27, s.mid + 0.27, 0.08, 0.1, y0 + 0.13, y0 + 0.15, FRAME);
  for (let i = 0; i <= 8; i++) { const u = s.mid - 0.26 + i * 0.065; block(m, s, u - 0.009, u + 0.009, 0.082, 0.098, y0 + 0.005, y0 + 0.13, FRAME); }
}
