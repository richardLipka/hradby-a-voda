import type { Paint } from './mosaicAtlas';
import type { ArcadeEnds } from './arcades';
import * as THREE from 'three';
import { ARCADE_DEPTH } from '../sim/housePlan';
import { type DoorShape, isMasonry, roofingOf, seedOf, SIDES, stepOf } from '../sim/houses';
import type { HouseMaterialRule, HouseStyleRule } from '../sim/rules';
import type { World } from '../sim/world';
import type { Roofing } from '../sim/rules';
import { hash, type MeshBuilder, paint, Surface, surfaceOf, type V3, wood } from './meshBuilder';
import { PANES } from './snow';

/** Katalog oken, střílen a dveří. Všechno jsou ploché dílky kousek před lícem zdi. */

export const PLINTH = new THREE.Color('#857e74');
/** Podezdívka domu; schody a nájezdy zůstávají z hladkého kamene (PLINTH). */
export const FOUNDATION = paint(new THREE.Color('#857e74'), Surface.Cyclopean);
export const TIMBER = wood('#5a3f2b');
export const FRAME = new THREE.Color('#d8ccb0');
export const STONE = new THREE.Color('#c2b9a8');
/** Sklo právě kresleného okna; barva rozhoduje, jestli se za ním v noci svítí. */
let GLASS = PANES[0]!;
const lamp = (s: Seg, y: number, hall = false): void => { const r = hash(s.x, s.y, s.d, Math.floor(y * 2.5), Math.floor(s.a[0] * 3 + s.a[1] * 5)); GLASS = PANES[hall ? (r < 0.6 ? 0 : 1) : r < 0.32 ? 0 : r < 0.76 ? 1 : 2]!; };
export const DARK = new THREE.Color('#33291f');
export const CLOTH = ['#a8433a', '#3f6b58', '#c08a3a', '#4a6488'].map((c) => new THREE.Color(c));

export const TILE = new THREE.Color('#2f7f86');
const PLANKS = wood('#7a5230');
const BLOOM = ['#c8463e', '#e0b03c', '#d77fa0'].map((c) => new THREE.Color(c));

export const tint = (c: THREE.Color, k: number): THREE.Color => paint(c.clone().multiplyScalar(k), surfaceOf(c));

/** Krytina šikmé střechy nad čtvercem domu a její barva. Kůlna a pouštní kupole mají barvy svých pravidel. */
export function coverOf(w: World, x: number, y: number, rule: HouseStyleRule, shed = false): { kind: Roofing; color: THREE.Color } {
  const h = w.structureAt(x, y)!.house!;
  const kind = shed ? 'sindel' : rule.look === 'desert' ? 'taska' : roofingOf(w.rules, h);
  const colors = (shed ? undefined : w.rules.houses.roofings[kind].colors) ?? rule.roof.colors;
  return { kind, color: paint(new THREE.Color(colors[Math.floor(hash(seedOf(h), 8) * colors.length)]!), kind === 'doska' ? Surface.Thatch : kind === 'sindel' ? Surface.Shingle : Surface.Roof) };
}

/** Rovný kus zdi v jednom čtverci. */
export interface Seg { /** Tvar dveří, který na zeď vybral hráč. */ shape?: string;
  x: number;
  y: number;
  /** Pořadí strany v SIDES. */
  d: number;
  /** Čtverec a strana pro náhodu, když je dům kopie z knihovny. */
  seed?: [number, number, number];
  /** Začátek při pohledu zvenku vlevo; u roste doprava. */
  a: [number, number];
  len: number;
  /** Kde na zdi leží střed čtverce. */
  mid: number;
  /** Společná zeď s cizím domem v řadě. */
  party: boolean;
  /** Zeď vlastního domu, za kterou je vyříznutá lodžie. */
  cut?: boolean;
  /** Výška podlahy před zdí, když před ní není terén: dílna v lodžii a ve výklenku. */
  floor?: number;
  /** Končí zeď vlevo a vpravo rohem, nebo pokračuje na dalším čtverci? */
  ends: [boolean, boolean];
}

/** Zeď na straně d: line je její poloha napříč, lo a hi rozsah podél osy mapy. */
export function segOf(x: number, y: number, d: number, line: number, lo: number, hi: number): Seg {
  const flip = d === 0 || d === 3;
  const start = flip ? hi : lo;
  const c = (d % 2 === 0 ? y : x) + 0.5;
  return { x, y, d, a: d % 2 === 0 ? [line, start] : [start, line], len: hi - lo, mid: flip ? hi - c : c - lo, party: false, ends: [true, true] };
}

/** Čtverec a strana, ze kterých se losují drobnosti na zdi. */
export const seedAt = (s: Seg): [number, number, number] => s.seed ?? [s.x, s.y, s.d];
/** Bod na zdi: u podél, y výška, off před líc. */
export const spot = (s: Seg, u: number, y: number, off = 0): V3 => {
  const [nx, nz] = SIDES[s.d]!;
  return [s.a[0] + nz * u + nx * off, y, s.a[1] - nx * u + nz * off];
};
/** Plocha na zdi, o off před lícem. Na nároží přesáhne o stejný kus, aby se potkala s plochou za rohem a nezůstala mezi nimi škvíra. */
export const panel = (m: MeshBuilder, s: Seg, u0: number, u1: number, y0: number, y1: number, off: number, c: THREE.Color): void => {
  if (off > 0 && off < 0.03) {
    if (s.ends[0] && Math.abs(u0) < 1e-6) u0 = -off;
    if (s.ends[1] && Math.abs(u1 - s.len) < 1e-6) u1 = s.len + off;
  }
  m.quad(spot(s, u0, y0, off), spot(s, u1, y0, off), spot(s, u1, y1, off), spot(s, u0, y1, off), c);
};
/** Kvádr na zdi; o0 a o1 jsou vzdálenosti před lícem. */
export const block = (m: MeshBuilder, s: Seg, u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, c: THREE.Color): void => {
  const p = spot(s, (u0 + u1) / 2, 0, (o0 + o1) / 2);
  const [along, across] = [u1 - u0, o1 - o0];
  m.box(p[0], p[2], s.d % 2 === 0 ? across : along, s.d % 2 === 0 ? along : across, y0, y1, c);
};

/** Šikmý proužek mezi dvěma body zdi. */
export const bar = (m: MeshBuilder, s: Seg, p: [number, number], q: [number, number], t: number, off: number, c: THREE.Color): void => {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [nu, ny] = [(-(q[1] - p[1]) / l) * t, ((q[0] - p[0]) / l) * t];
  m.quad(spot(s, p[0] - nu, p[1] - ny, off), spot(s, q[0] - nu, q[1] - ny, off), spot(s, q[0] + nu, q[1] + ny, off), spot(s, p[0] + nu, p[1] + ny, off), c);
};

/** Půlkruh, lomený oblouk, podkova a oslí hřbet. */
export type ArchShape = 'round' | 'pointed' | 'horseshoe' | 'keel';
/** Obrys oblouku zprava doleva od paty; jednotkou je šířka otvoru. */
const archLine = (shape: ArchShape): [number, number][] => {
  if (shape === 'round') return Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) / 2, Math.sin((i / 8) * Math.PI) / 2]);
  if (shape === 'horseshoe') return Array.from({ length: 11 }, (_, i) => { const f = -0.6 + (i / 10) * (Math.PI + 1.2); return [Math.cos(f) * 0.56, (Math.sin(f) + Math.sin(0.6)) * 0.56]; });
  const right: [number, number][] = shape === 'pointed'
    ? [0, 1, 2, 3].map((i) => { const f = (i / 4) * (Math.PI / 3); return [Math.cos(f) - 0.5, Math.sin(f)]; })
    : [[0.5, 0], [0.47, 0.2], [0.36, 0.38], [0.2, 0.52], [0.08, 0.64]];
  return [...right, [0, shape === 'pointed' ? Math.sqrt(3) / 2 : 0.82], ...right.map(([x, y]): [number, number] => [-x, y]).reverse()];
};
/** Výška oblouku nad patou v půlce, na rameni a u kraje; t jde od −1 do 1. */
export function archAt(shape: ArchShape, t: number): number {
  const x = Math.abs(t) / 2;
  if (shape === 'round' || shape === 'horseshoe') return Math.sqrt(Math.max(0, 0.25 - x * x)) * (shape === 'round' ? 1 : 1.25);
  if (shape === 'pointed') return Math.sqrt(Math.max(0, 1 - (x + 0.5) ** 2));
  const line = archLine('keel').slice(0, 6);
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i]!, line[i + 1]!];
    if (x <= p[0] && x >= q[0]) return p[1] + ((q[1] - p[1]) * (p[0] - x)) / (p[0] - q[0]);
  }
  return 0;
}

/** Otvor s obloukem. */
export function arched(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, spring: number, off: number, c: THREE.Color, shape: ArchShape = 'round'): void {
  const line = archLine(shape);
  const foot = line[0]![0] * w;
  if (spring > lo) panel(m, s, u - foot, u + foot, lo, spring, off, c);
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i]!, line[i + 1]!];
    m.tri(spot(s, u, spring, off), spot(s, u + p[0] * w, spring + p[1] * w, off), spot(s, u + q[0] * w, spring + q[1] * w, off), c);
  }
}
/** Obklad mozaikou v obdélníku zdi. Uprostřed leží hvězda a do šířky se vejde celý počet půlek vzoru, takže jsou oba konce stejné; size je rozteč hvězd. */
export function tilePanel(m: MeshBuilder, s: Seg, u0: number, u1: number, y0: number, y1: number, off: number, paint: Paint, size: number): void {
  const w = u1 - u0;
  if (w < 0.03 || y1 - y0 < 0.02) return;
  const half = Math.max(1, Math.round((2 * w) / (paint.period[0] * size))) / 4;
  const v = (half * paint.period[0] * (y1 - y0)) / (w * paint.period[1]);
  m.tiled([spot(s, u0, y0, off), spot(s, u1, y0, off), spot(s, u1, y1, off), spot(s, u0, y1, off)], [[-half, -v], [half, -v], [half, v], [-half, v]], paint.layer);
}
/** Mozaika v poli s obloukem nahoře: slepá nika nebo tympanon. */
export function tileArch(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, spring: number, off: number, paint: Paint, size: number, shape: ArchShape): void {
  const line = archLine(shape);
  const mid = (lo + spring + w / 2) / 2;
  const at = (x: number, y: number): [number, number] => [(x - u) / (paint.period[0] * size), (y - mid) / (paint.period[1] * size)];
  const face = (...p: [number, number][]): void => m.tiled(p.map(([x, y]) => spot(s, x, y, off)), p.map(([x, y]) => at(x, y)), paint.layer);
  const foot = line[0]![0] * w;
  if (spring > lo) face([u - foot, lo], [u + foot, lo], [u + foot, spring], [u - foot, spring]);
  for (let i = 0; i + 1 < line.length; i++) face([u, spring], [u + line[i]![0] * w, spring + line[i]![1] * w], [u + line[i + 1]![0] * w, spring + line[i + 1]![1] * w]);
}
/** Vodorovný pás mozaiky mezi dvěma lištami. */
export function tileFrieze(m: MeshBuilder, s: Seg, u0: number, u1: number, y0: number, y1: number, paint: Paint, frame: THREE.Color): void {
  if (u1 - u0 < 0.1) return;
  m.mark('mozaika');
  for (const y of [y0, y1]) block(m, s, u0, u1, 0, 0.022, y - 0.012, y + 0.012, frame);
  tilePanel(m, s, u0, u1, y0, y1, 0.009, paint, (y1 - y0) / Math.min(1.2, paint.period[1]));
}

/** Zeď nad obloukem arkády: od oblouku nahoru po top, tlustá od o0 do o1. */
export function archPlate(m: MeshBuilder, s: Seg, u0: number, u1: number, spring: number, top: number, o0: number, o1: number, shape: ArchShape, c: THREE.Color): void {
  const n = 8;
  const w = u1 - u0;
  const at = (i: number): [number, number] => [u0 + (w * i) / n, Math.min(top - 0.01, spring + archAt(shape, (2 * i) / n - 1) * w)];
  for (let i = 0; i < n; i++) {
    const [[a, ya], [b, yb]] = [at(i), at(i + 1)];
    m.quad(spot(s, a, ya, o1), spot(s, b, yb, o1), spot(s, b, top, o1), spot(s, a, top, o1), c);
    m.quad(spot(s, b, yb, o0), spot(s, a, ya, o0), spot(s, a, top, o0), spot(s, b, top, o0), c);
    m.quad(spot(s, a, ya, o0), spot(s, b, yb, o0), spot(s, b, yb, o1), spot(s, a, ya, o1), tint(c, 0.75));
  }
}
function disc(m: MeshBuilder, s: Seg, u: number, y: number, r: number, off: number, c: THREE.Color): void {
  const at = (i: number): V3 => spot(s, u + Math.cos((i / 8) * Math.PI * 2) * r, y + Math.sin((i / 8) * Math.PI * 2) * r, off);
  for (let i = 0; i < 8; i++) m.tri(spot(s, u, y, off), at(i), at(i + 1), c);
}

export const WINDOWS = ['shutters', 'double', 'arch', 'cross', 'paired', 'gothic', 'small', 'horseshoe', 'lattice', 'vent'] as const;
/** sash je vysoké bílé okno severských domů u vody; windowKind ho nevybírá. */
export type WindowKind = (typeof WINDOWS)[number] | 'sash' | 'bifora' | 'ajimez';
export const LOOPS = ['slit', 'crosslet', 'keyhole', 'level'] as const;
export type LoopKind = (typeof LOOPS)[number];
/** Každý druh okna i střílny má tolik podob. */
export const VARIANTS = 3;
export const variantOf = (seed: number, k: number): number => Math.floor(hash(seed, k, 56) * VARIANTS);

/**
 * Které okno patří do podlaží k domu s n podlažími; o zástavbě rozhodují pravidla, o zbytku materiál a číslo domu.
 * Přízemí vícepodlažních domů má jen malá okna, na hradě střílny. Hezká okna patří do pater.
 */
export function windowKind(rule: HouseStyleRule, mat: HouseMaterialRule, k: number, n: number, seed: number): WindowKind | LoopKind {
  const masonry = isMasonry(mat);
  const r = hash(seed, 54);
  if (rule.rank === 'church' && mat.style === 'mud') return rule.look === 'desert' ? 'vent' : 'small';
  if (rule.rank === 'church') return rule.look === 'desert' ? (masonry ? 'horseshoe' : 'lattice') : masonry ? (k === 0 && n > 1 ? 'arch' : r < 0.5 ? 'gothic' : 'paired') : 'double';
  if (rule.rank === 'castle' && k === 0) return masonry ? LOOPS[Math.floor(hash(seed, 51) * LOOPS.length)]! : 'level';
  if (rule.rank === 'village' && rule.look === 'desert') return k === 0 && n > 1 ? 'vent' : r < 0.7 ? 'lattice' : 'horseshoe';
  if (rule.look === 'castle') {
    if (!masonry) return 'double';
    if (mat.style === 'brick' && hash(seed, 57) < 0.6) return 'gothic';
    return k === 1 && hash(seed, 52) < 0.7 ? 'cross' : 'paired';
  }
  if (k === 0 && n > 1) return rule.look === 'desert' ? 'vent' : 'small';
  if (rule.look === 'desert') return !masonry || r < 0.35 ? 'lattice' : 'horseshoe';
  if (mat.style === 'frame') return hash(seed, 53) < 0.75 ? 'double' : 'shutters';
  if (rule.look === 'town' && masonry) return k > 0 && r < 0.35 ? 'cross' : k > 0 && r < 0.6 ? 'paired' : 'arch';
  return 'shutters';
}

const WIDTH: Record<WindowKind | LoopKind, number> = { shutters: 0.12, double: 0.17, sash: 0.2, bifora: 0.2, ajimez: 0.2, arch: 0.13, cross: 0.16, paired: 0.18, gothic: 0.16, small: 0.09, horseshoe: 0.14, lattice: 0.15, vent: 0.1, slit: 0.05, crosslet: 0.14, keyhole: 0.08, level: 0.17 };

export interface WindowStyle { rule: HouseStyleRule; kind: WindowKind | LoopKind; variant: number; shutter: THREE.Color }
/** Okna jednoho kusu zdi. Sedí na pevných místech čtverce, takže jsou nad sebou a ve stejných rozestupech; věž má jediné uprostřed. */
/** Dvojice oken, která by o kousek přesáhla kratší zeď, se posune dovnitř. */
export function fitted(s: Seg, look: WindowStyle, places: number[]): number[] {
  const edge = WIDTH[look.kind] / 2 + 0.03;
  return places.map((u) => (u < edge && u > edge - 0.1 ? edge : u > s.len - edge && u < s.len - edge + 0.1 ? s.len - edge : u));
}
export function windows(m: MeshBuilder, s: Seg, look: WindowStyle, y0: number, door: boolean, single = false, places?: number[]): void {
  const village = look.rule.look === 'village';
  const at = village ? 0.2 : 0.25;
  // Vedle dveří chaty zbývá místo jen na úzké okno.
  const kind = door && village && look.kind === 'double' ? 'shutters' : look.kind;
  const w = WIDTH[kind];
  for (const u of places ?? (single ? (door ? [] : [s.len / 2]) : [s.mid - at, s.mid + at])) {
    if (u - w / 2 < 0.028 || u + w / 2 > s.len - 0.028) continue;
    m.mark(`okno:${kind}`);
    windowAt(m, s, kind, look.variant, u, y0 + (village ? 0.24 : 0.2), village ? 0.19 : 0.29, door ? null : look.shutter);
  }
}

/** Barva skla vysokého okna; v sále se svítí častěji než v obyčejném pokoji. */
export const hallGlass = (s: Seg, y: number): THREE.Color => { lamp(s, y, true); return GLASS; };

/** Sklo obyčejného pokoje. */
export const roomGlass = (s: Seg, y: number): THREE.Color => { lamp(s, y); return GLASS; };

/** Vysoké gotické (v poušti podkovové) okno; hi je vrchol oblouku. */
export function tallWindow(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, hi: number, variant: number, desert: boolean): void {
  m.mark('vysoka');
  const shape: ArchShape = desert ? 'horseshoe' : 'pointed';
  const spring = hi - w * (desert ? 0.88 : 0.87);
  lamp(s, lo, true);
  arched(m, s, u, w + 0.04, lo - 0.025, spring, 0.016, STONE, shape);
  arched(m, s, u, w, lo, spring, 0.02, GLASS, shape);
  if (desert) {
    for (let y = lo + 0.05; y < spring - 0.02; y += 0.06) for (const v of [-1, 0]) { bar(m, s, [u + v * w * 0.45, y - 0.03], [u + (v + 1) * w * 0.45, y + 0.02], 0.005, 0.024, TILE); bar(m, s, [u + v * w * 0.45, y + 0.02], [u + (v + 1) * w * 0.45, y - 0.03], 0.005, 0.024, TILE); }
    return;
  }
  const mullions = variant === 1 ? [-w / 6, w / 6] : [0];
  for (const v of mullions) panel(m, s, u + v - 0.006, u + v + 0.006, lo, spring + (variant === 1 ? w * 0.3 : 0.02), 0.024, STONE);
  for (let y = lo + 0.16; y < spring - 0.05; y += 0.18) panel(m, s, u - w / 2, u + w / 2, y - 0.005, y + 0.005, 0.024, STONE);
  const eye = spring + w * 0.38;
  if (variant === 0) { disc(m, s, u, eye, w * 0.2, 0.024, STONE); disc(m, s, u, eye, w * 0.13, 0.028, GLASS); }
  if (variant === 2) for (let i = 0; i < 3; i++) { const f = Math.PI / 2 + (i * Math.PI * 2) / 3; const [p, q] = [u + Math.cos(f) * w * 0.13, spring + w * 0.32 + Math.sin(f) * w * 0.13]; disc(m, s, p, q, w * 0.12, 0.024, STONE); disc(m, s, p, q, w * 0.07, 0.028, GLASS); }
}

export function windowAt(m: MeshBuilder, s: Seg, kind: WindowKind | LoopKind, v: number, u: number, lo: number, h: number, shutter: THREE.Color | null): void {
  const w = WIDTH[kind];
  const [a, b, hi] = [u - w / 2, u + w / 2, lo + h];
  lamp(s, lo);
  const row = (y: number, t: number, c: THREE.Color, off = 0.024): void => panel(m, s, a, b, y - t, y + t, off, c);
  const post = (x: number, t: number, c: THREE.Color, off = 0.024): void => panel(m, s, x - t, x + t, lo, hi, off, c);
  switch (kind) {
    case 'sash': {
      const white = new THREE.Color('#f1eee4');
      panel(m, s, a - 0.018, b + 0.018, lo - 0.02, hi + 0.018, 0.016, white);
      panel(m, s, a, b, lo, hi, 0.02, GLASS);
      post(u, 0.008, white);
      row(lo + h * 0.55, 0.009, white);
      for (const x of [u - w / 4, u + w / 4]) post(x, 0.003, white, 0.023);
      for (const f of [0.28, 0.78]) row(lo + h * f, 0.003, white, 0.023);
      block(m, s, a - 0.03, b + 0.03, 0, 0.032, lo - 0.036, lo - 0.018, STONE);
      // Kamenný překlad s klenákem.
      block(m, s, a - 0.025, b + 0.025, 0, 0.02, hi + 0.018, hi + 0.045, STONE);
      block(m, s, u - 0.016, u + 0.016, 0, 0.03, hi + 0.014, hi + 0.06, tint(STONE, 1.08));
      return;
    }
    case 'shutters':
      panel(m, s, a - 0.018, b + 0.018, lo - 0.025, hi + 0.018, 0.016, FRAME);
      panel(m, s, a, b, lo, hi, 0.02, GLASS);
      post(u, 0.006, FRAME);
      if (v === 2) { row(lo + h * 0.34, 0.005, FRAME); row(lo + h * 0.67, 0.005, FRAME); } else row(lo + h * 0.6, 0.007, FRAME);
      if (v === 1) {
        // Truhlík s květinami.
        block(m, s, a - 0.02, b + 0.02, 0, 0.05, lo - 0.055, lo - 0.02, TIMBER);
        for (let i = 0; i < 4; i++) block(m, s, a + (i * w) / 4, a + ((i + 0.8) * w) / 4, 0.01, 0.05, lo - 0.02, lo + 0.01 + 0.012 * (i % 2), i % 2 ? BLOOM[i % 3]! : new THREE.Color('#5f8a48'));
      }
      if (shutter) for (const [p, q] of [[a - 0.062, a - 0.014], [b + 0.014, b + 0.062]] as const) {
        if (p < 0 || q > s.len) continue;
        panel(m, s, p, q, lo - 0.01, hi + 0.01, 0.022, shutter);
        if (v === 2) bar(m, s, [p + 0.006, lo + 0.01], [q - 0.006, hi - 0.01], 0.005, 0.026, tint(shutter, 0.7));
        else panel(m, s, p + 0.008, q - 0.008, lo + h * 0.45, lo + h * 0.55, 0.026, tint(shutter, 0.75));
      }
      return;
    case 'double':
      panel(m, s, a - 0.016, b + 0.016, lo - 0.02, hi + 0.016, 0.016, TIMBER);
      if (v === 1) {
        // Kosočtverečné tabulky v olovu.
        panel(m, s, a, b, lo, hi, 0.02, GLASS);
        for (let i = 0; i < 3; i++) for (const k of [0, 1]) {
          const [y0, y1] = [lo + (h * i) / 3, lo + (h * (i + 1)) / 3];
          const [p, q] = k ? [u, b] : [a, u];
          bar(m, s, [p, y0], [q, y1], 0.003, 0.023, FRAME);
          bar(m, s, [p, y1], [q, y0], 0.003, 0.023, FRAME);
        }
        post(u, 0.01, TIMBER, 0.025);
      } else {
        const n = v === 2 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const [p, q] = [a + (w * i) / n + (i ? 0.007 : 0), a + (w * (i + 1)) / n - (i < n - 1 ? 0.007 : 0)];
          panel(m, s, p, q, lo, hi, 0.02, GLASS);
          panel(m, s, p, q, lo + h * 0.62, lo + h * 0.62 + 0.01, 0.024, FRAME);
          if (n === 2) panel(m, s, (p + q) / 2 - 0.004, (p + q) / 2 + 0.004, lo, hi, 0.024, FRAME);
        }
      }
      block(m, s, a - 0.025, b + 0.025, 0, 0.035, lo - 0.03, lo - 0.012, TIMBER);
      return;
    case 'arch':
      arched(m, s, u, w + 0.036, lo - 0.02, hi - w / 2, 0.016, STONE);
      if (v === 1) {
        // Dvě úzká okénka pod společným obloukem.
        for (const k of [-1, 1]) arched(m, s, u + k * w * 0.27, w * 0.42, lo, hi - w * 0.55, 0.02, GLASS);
        disc(m, s, u, hi - w * 0.2, 0.014, 0.02, GLASS);
        return;
      }
      arched(m, s, u, w, lo, hi - w / 2, 0.02, GLASS);
      post(u, 0.006, FRAME);
      row(hi - w / 2 - 0.006, 0.006, FRAME);
      if (v === 2) {
        block(m, s, u - 0.017, u + 0.017, 0, 0.032, hi - 0.004, hi + 0.045, STONE);
        block(m, s, a - 0.03, b + 0.03, 0, 0.035, lo - 0.04, lo - 0.018, STONE);
        row(lo + (h - w / 2) / 2, 0.005, FRAME);
      }
      return;
    case 'cross':
      panel(m, s, a - 0.022, b + 0.022, lo - 0.022, hi + 0.045, 0.016, STONE);
      panel(m, s, a, b, lo, hi + 0.022, 0.02, GLASS);
      panel(m, s, u - 0.011, u + 0.011, lo, hi + 0.022, 0.024, STONE);
      if (v === 2) { row(lo + h * 0.38, 0.009, STONE); row(lo + h * 0.74, 0.009, STONE); } else row(lo + h * 0.66, 0.011, STONE);
      block(m, s, a - 0.03, b + 0.03, 0, 0.032, hi + 0.045, hi + 0.062, STONE);
      if (v === 1) m.tri(spot(s, a - 0.03, hi + 0.062, 0.02), spot(s, b + 0.03, hi + 0.062, 0.02), spot(s, u, hi + 0.125, 0.02), STONE);
      return;
    case 'ajimez': {
      // Islámské sdružené okno: dva podkovovité oblouky na sloupku v pravoúhlém rámu s modrým pásem.
      const spring = lo + 0.17;
      block(m, s, u - 0.125, u + 0.125, 0, 0.016, lo - 0.03, spring + 0.13, tint(STONE, 1.12));
      block(m, s, u - 0.105, u + 0.105, 0.016, 0.02, spring + 0.075, spring + 0.115, TILE);
      for (const side of [-1, 1]) arched(m, s, u + side * 0.05, 0.074, lo, spring, 0.021, GLASS, 'horseshoe');
      block(m, s, u - 0.011, u + 0.011, 0.016, 0.034, lo, spring, tint(STONE, 1.2));
      block(m, s, u - 0.14, u + 0.14, 0, 0.035, lo - 0.045, lo - 0.022, tint(STONE, 1.12));
      return;
    }
    case 'bifora': {
      // Renesanční sdružené okno: dva půlkruhové oblouky na sloupku pod společným obloukem, nad nimi okulus.
      const spring = lo + 0.21;
      arched(m, s, u, 0.23, lo - 0.02, spring, 0.016, STONE, 'round');
      block(m, s, u - 0.135, u + 0.135, 0, 0.035, lo - 0.045, lo - 0.018, STONE);
      for (const side of [-1, 1]) arched(m, s, u + side * 0.048, 0.076, lo, spring - 0.03, 0.02, GLASS, 'round');
      block(m, s, u - 0.01, u + 0.01, 0.016, 0.034, lo, spring - 0.03, tint(STONE, 1.12));
      disc(m, s, u, spring + 0.05, 0.022, 0.022, GLASS);
      return;
    }
    case 'paired': {
      const spring = lo + 0.2;
      if (v === 2) {
        // Jediné štíhlé okno s trojlistem.
        arched(m, s, u, 0.13, lo - 0.02, spring, 0.016, STONE, 'pointed');
        arched(m, s, u, 0.095, lo, spring - 0.03, 0.02, GLASS, 'pointed');
        for (const [p, q] of [[0, 0.075], [-0.02, 0.045], [0.02, 0.045]] as const) disc(m, s, u + p, spring + q - 0.01, 0.015, 0.024, FRAME);
        return;
      }
      arched(m, s, u, w + 0.03, lo - 0.02, spring, 0.016, STONE, 'pointed');
      if (v === 1) {
        for (const k of [-1, 0, 1]) arched(m, s, u + k * 0.058, 0.044, lo, spring + (k === 0 ? 0.045 : -0.02), 0.02, GLASS, 'pointed');
        return;
      }
      for (const side of [-1, 1]) arched(m, s, u + side * 0.045, 0.068, lo, spring - 0.02, 0.02, GLASS, 'pointed');
      disc(m, s, u, spring + 0.075, 0.024, 0.02, GLASS);
      return;
    }
    case 'gothic':
      tallWindow(m, s, u, w - 0.03, lo - 0.05, lo + 0.45, v, false);
      return;
    case 'small': {
      const y = lo + 0.12;
      if (v === 2) { disc(m, s, u, y + 0.03, 0.052, 0.014, STONE); disc(m, s, u, y + 0.03, 0.035, 0.018, GLASS); panel(m, s, u - 0.004, u + 0.004, y - 0.005, y + 0.065, 0.022, DARK); return; }
      if (v === 1) { arched(m, s, u, 0.105, y - 0.02, y + 0.035, 0.014, STONE); arched(m, s, u, 0.07, y - 0.005, y + 0.035, 0.018, GLASS); panel(m, s, u - 0.004, u + 0.004, y - 0.005, y + 0.07, 0.022, DARK); return; }
      panel(m, s, u - 0.055, u + 0.055, y - 0.02, y + 0.085, 0.014, STONE);
      panel(m, s, u - 0.038, u + 0.038, y - 0.004, y + 0.069, 0.018, GLASS);
      for (const k of [-0.013, 0.013]) panel(m, s, u + k - 0.003, u + k + 0.003, y - 0.004, y + 0.069, 0.022, DARK);
      return;
    }
    case 'horseshoe': {
      const shape: ArchShape = v === 1 ? 'keel' : 'horseshoe';
      if (v === 2) panel(m, s, a - 0.03, b + 0.03, lo - 0.03, hi + 0.035, 0.014, TILE);
      arched(m, s, u, w + 0.03, lo - 0.015, hi - w * 0.85, 0.017, v === 2 ? FRAME : STONE, shape);
      arched(m, s, u, w * 0.88, lo, hi - w * 0.85, 0.021, GLASS, shape);
      panel(m, s, u - 0.004, u + 0.004, lo, hi - 0.02, 0.025, PLANKS);
      for (const f of [0.22, 0.44]) panel(m, s, u - w * 0.4, u + w * 0.4, lo + h * f - 0.004, lo + h * f + 0.004, 0.025, PLANKS);
      return;
    }
    case 'lattice': {
      // Mašrabíja: dřevěná mříž, v zadu tma.
      panel(m, s, a - 0.014, b + 0.014, lo - 0.02, hi + 0.014, 0.018, PLANKS);
      panel(m, s, a, b, lo, hi, 0.022, GLASS);
      if (v === 1) for (let i = 0; i < 4; i++) for (const k of [0, 1]) {
        const [y0, y1] = [lo + (h * i) / 4, lo + (h * (i + 1)) / 4];
        const [p, q] = k ? [u, b] : [a, u];
        bar(m, s, [p, y0], [q, y1], 0.005, 0.026, PLANKS);
        bar(m, s, [p, y1], [q, y0], 0.005, 0.026, PLANKS);
      } else {
        for (let i = 1; i < 4; i++) post(a + (w * i) / 4, 0.005, PLANKS, 0.026);
        for (let i = 1; i < (v === 2 ? 4 : 7); i++) row(lo + (h * i) / (v === 2 ? 4 : 7), 0.005, PLANKS, 0.027);
      }
      if (v === 2) arched(m, s, u, w * 0.6, hi + 0.014, hi + 0.014, 0.018, PLANKS, 'keel');
      return;
    }
    case 'vent': {
      const y = lo + 0.16;
      if (v === 0) for (const [p, q] of [[0, 0.045], [-0.03, 0], [0.03, 0]] as const) m.tri(spot(s, u + p - 0.02, y + q, 0.014), spot(s, u + p + 0.02, y + q, 0.014), spot(s, u + p, y + q + 0.035, 0.014), DARK);
      else if (v === 1) for (const k of [-0.032, 0, 0.032]) panel(m, s, u + k - 0.008, u + k + 0.008, y - 0.03, y + 0.06, 0.014, DARK);
      else for (const f of [0, Math.PI / 4]) {
        const at = (i: number): V3 => spot(s, u + Math.cos(f + (i * Math.PI) / 2) * 0.042, y + 0.02 + Math.sin(f + (i * Math.PI) / 2) * 0.042, 0.014 + f * 0.001);
        m.quad(at(0), at(1), at(2), at(3), DARK);
      }
      return;
    }
    default: {
      // Střílny: kamenné ostění a v něm tmavá škvíra.
      const y = lo + 0.14;
      if (kind === 'level') {
        panel(m, s, a, b, y - 0.035, y + 0.035, 0.014, STONE);
        if (v === 1) for (const k of [-1, 1]) panel(m, s, u + k * 0.036 - 0.026, u + k * 0.036 + 0.026, y - 0.014, y + 0.014, 0.018, DARK);
        else panel(m, s, a + 0.018, b - 0.018, y - 0.014, y + 0.014, 0.018, DARK);
        if (v === 2) disc(m, s, u, y, 0.026, 0.019, DARK);
        return;
      }
      panel(m, s, u - 0.03, u + 0.03, lo - 0.015, lo + 0.295, 0.012, STONE);
      if (kind === 'slit' && v === 1) m.tri(spot(s, u - 0.026, lo + 0.004, 0.0185), spot(s, u + 0.026, lo + 0.004, 0.0185), spot(s, u, lo + 0.08, 0.0185), DARK);
      if (kind === 'slit' && v === 2) { panel(m, s, u - 0.045, u + 0.045, lo + 0.295, lo + 0.315, 0.014, STONE); panel(m, s, u - 0.045, u + 0.045, lo - 0.035, lo - 0.015, 0.014, STONE); }
      if (kind === 'crosslet') for (const [z, r] of v === 1 ? [[y - 0.045, 0.055], [y + 0.055, 0.04]] as const : [[y, 0.055]] as const) {
        panel(m, s, u - r - 0.015, u + r + 0.015, z - 0.005, z + 0.055, 0.0125, STONE);
        panel(m, s, u - r, u + r, z + 0.013, z + 0.037, 0.018, DARK);
        if (v === 2) for (const k of [-1, 1]) disc(m, s, u + k * r, z + 0.025, 0.018, 0.0185, DARK);
      }
      if (kind === 'keyhole') for (const z of v === 1 ? [lo + 0.03, lo + 0.25] : [lo + 0.03]) {
        if (v === 2) { panel(m, s, u - 0.045, u + 0.045, z - 0.045, z + 0.045, 0.0125, STONE); panel(m, s, u - 0.028, u + 0.028, z - 0.028, z + 0.028, 0.018, DARK); } else { disc(m, s, u, z, 0.045, 0.0125, STONE); disc(m, s, u, z, 0.029, 0.018, DARK); }
      }
      panel(m, s, u - 0.012, u + 0.012, lo + 0.005, lo + 0.275, 0.019, DARK);
    }
  }
}

/** Okénko ve štítu. */
export function atticWindow(m: MeshBuilder, s: Seg, u: number, y: number, masonry: boolean): void {
  lamp(s, y);
  if (masonry) { disc(m, s, u, y + 0.06, 0.055, 0.012, STONE); disc(m, s, u, y + 0.06, 0.038, 0.016, GLASS); return; }
  panel(m, s, u - 0.05, u + 0.05, y, y + 0.12, 0.012, TIMBER);
  panel(m, s, u - 0.035, u + 0.035, y + 0.015, y + 0.105, 0.016, GLASS);
}
/** Okno vikýře. */
export function dormerWindow(m: MeshBuilder, s: Seg, u: number, y0: number, y1: number, off: number): void {
  lamp(s, y0);
  panel(m, s, u - 0.052, u + 0.052, y0, y1, off + 0.008, FRAME);
  panel(m, s, u - 0.038, u + 0.038, y0 + 0.014, y1 - 0.014, off + 0.012, GLASS);
  panel(m, s, u - 0.005, u + 0.005, y0 + 0.014, y1 - 0.014, off + 0.016, FRAME);
}

/** Tvary dveří vybrané hráčem: jak vypadá jejich vršek. */
const DOOR_TOPS: Record<DoorShape, ArchShape | 'flat'> = { rovne: 'flat', oblouk: 'round', lomeny: 'pointed', podkova: 'horseshoe', osli: 'keel' };
export const doorTop = (shape: string | undefined): ArchShape | 'flat' | undefined => DOOR_TOPS[shape as DoorShape];
/** Výška oblouku nad patou na jednotku šířky. */
const RISE: Record<ArchShape, number> = { round: 0.5, pointed: 0.87, horseshoe: 0.88, keel: 0.82 };
/** Ostění a dveře zvoleného tvaru; hi je vrchol otvoru. Vrací, kam až sahá rovná část. */
export function doorLeaf(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, hi: number, top: ArchShape | 'flat', off: number, rim: THREE.Color, leaf: THREE.Color): number {
  if (top === 'flat') {
    panel(m, s, u - w / 2 - 0.025, u + w / 2 + 0.025, lo, hi + 0.025, off, rim);
    panel(m, s, u - w / 2, u + w / 2, lo, hi, off + 0.005, leaf);
    return hi;
  }
  const spring = hi - w * RISE[top];
  arched(m, s, u, w + 0.05, lo, spring, off, rim, top);
  arched(m, s, u, w, lo, spring, off + 0.005, leaf, top);
  return spring;
}

/** Vchod: prkenné dveře, klenuté dveře městského domu, nebo hradní portál; small = zadní dvířka. at = posun od středu čtverce. */
export function doorway(m: MeshBuilder, w: World, s: Seg, rule: HouseStyleRule, mat: HouseMaterialRule, base: number, at: number, stairs = true, small = false): void {
  const castle = rule.look === 'castle' && !small;
  const wide = small ? 0.066 : castle ? 0.13 : 0.085;
  const high = small ? Math.min(0.38, rule.floorHeight - 0.13) : rule.floorHeight - (castle ? 0.12 : 0.09);
  const u = s.mid + at;
  const masonry = isMasonry(mat);
  const wood = tint(TIMBER, castle ? 0.95 : 1.15);
  const chosen = doorTop(s.shape);
  let straight = 0;
  if (chosen) straight = doorLeaf(m, s, u, wide * 2, base, base + high, chosen, 0.027, masonry ? STONE : TIMBER, wood);
  else if (rule.look === 'desert') {
    // Kachlové ostění a dveře pod podkovou.
    const spring = base + high - wide * 2.1;
    panel(m, s, u - wide - 0.06, u + wide + 0.06, base, base + high + 0.03, 0.024, masonry && rule.rank !== 'village' && !(rule.rank === 'church' && mat.style === 'mud') ? TILE : PLANKS);
    arched(m, s, u, wide * 2 + 0.035, base, spring, 0.028, FRAME, 'horseshoe');
    arched(m, s, u, wide * 2 - 0.02, base, spring, 0.032, PLANKS, 'horseshoe');
  } else if (masonry && rule.look !== 'village') {
    arched(m, s, u, wide * 2 + (castle ? 0.08 : 0.05), base, base + high - wide, 0.026, STONE);
    if (castle) arched(m, s, u, wide * 2 + 0.035, base, base + high - wide, 0.029, PLINTH);
    arched(m, s, u, wide * 2, base, base + high - wide, 0.032, wood);
  } else {
    panel(m, s, u - wide - 0.025, u + wide + 0.025, base, base + high + 0.025, 0.026, masonry ? STONE : TIMBER);
    panel(m, s, u - wide, u + wide, base, base + high, 0.032, wood);
  }
  const top = chosen ? straight : base + high - (rule.look === 'desert' ? wide * 1.6 : masonry ? wide : 0);
  if (castle) {
    panel(m, s, u - 0.005, u + 0.005, base, base + high - 0.01, 0.036, DARK);
    for (const y of [0.12, 0.34]) panel(m, s, u - wide, u + wide, base + y, base + y + 0.022, 0.035, DARK);
  } else {
    for (const v of [-wide / 3, wide / 3]) panel(m, s, u + v - 0.003, u + v + 0.003, base, top, 0.035, DARK);
    for (const y of [0.1, 0.27]) panel(m, s, u - wide * 0.7, u + wide * 0.6, base + y, base + y + 0.014, 0.036, DARK);
  }
  panel(m, s, u + wide * (castle ? 0.15 : 0.62), u + wide * (castle ? 0.3 : 0.82), base + 0.22, base + 0.245, 0.04, FRAME);

  if (!stairs) return;
  const out = spot(s, u, 0, 0.12);
  const drop = base - stepOf(w, s.x, s.y, out[0], out[2]);
  if (drop < 0.05) return;
  const n = Math.min(10, Math.ceil(drop / 0.1));
  const deep = Math.min(0.07, 0.35 / n);
  for (let i = 0; i < n; i++) {
    block(m, s, u - wide - 0.05, u + wide + 0.05, 0, deep * (n - i) + 0.02, base - drop - 0.25, base - drop + (drop * (i + 1)) / n, tint(PLINTH, 1.08 - 0.03 * (i % 2)));
  }
}

/** Krám v přízemí městského domu: otevřený výklad s pultem a plátěnou stříškou. */
export function shop(m: MeshBuilder, s: Seg, u: number, base: number, masonry: boolean, seed: number, awning = true): void {
  m.mark('kram');
  const w = 0.27;
  const [lo, hi] = [base + 0.2, base + 0.5];
  if (masonry) {
    arched(m, s, u, w + 0.04, lo - 0.02, hi - w / 2 + 0.05, 0.016, STONE);
    arched(m, s, u, w, lo, hi - w / 2 + 0.05, 0.02, DARK);
  } else {
    panel(m, s, u - w / 2 - 0.02, u + w / 2 + 0.02, lo - 0.02, hi + 0.02, 0.016, TIMBER);
    panel(m, s, u - w / 2, u + w / 2, lo, hi, 0.02, DARK);
  }
  block(m, s, u - w / 2 - 0.02, u + w / 2 + 0.02, 0, 0.09, lo - 0.025, lo, TIMBER);
  // Zboží na pultu.
  for (let i = 0; i < 4; i++) {
    const c = CLOTH[Math.floor(hash(seed, i, 62) * CLOTH.length)]!;
    const v = u - w / 2 + 0.035 + i * 0.066;
    block(m, s, v - 0.02, v + 0.02, 0.03, 0.07, lo, lo + 0.025 + 0.03 * hash(seed, i, 63), c);
  }
  if (!awning) return;
  const cloth = CLOTH[Math.floor(hash(seed, 64) * CLOTH.length)]!;
  const n = 6;
  const [a, step] = [u - w / 2 - 0.02, (w + 0.04) / n];
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? FRAME : cloth;
    const [p, q] = [a + i * step, a + (i + 1) * step];
    const [t0, t1, e1, e0] = [spot(s, p, hi + 0.07, 0.025), spot(s, q, hi + 0.07, 0.025), spot(s, q, hi - 0.01, 0.15), spot(s, p, hi - 0.01, 0.15)];
    m.quad(e0, e1, t1, t0, c);
    m.quad(t0, t1, e1, e0, tint(c, 0.7));
  }
}

/** Část zdi mezi u0 a u1 posunutá o off před líc: arkýř, rizalit. */
export function shifted(s: Seg, u0: number, u1: number, off: number): Seg {
  const p = spot(s, u0, 0, off);
  return { ...s, a: [p[0], p[2]], len: u1 - u0, mid: (u1 - u0) / 2, party: false, ends: [true, true] };
}

/** Prosté dveře v patře: na arkádu, na balkon a na terasu. */
export function plainDoor(m: MeshBuilder, s: Seg, u: number, y0: number, masonry: boolean, desert: boolean): void {
  const chosen = doorTop(s.shape);
  if (chosen) doorLeaf(m, s, u, 0.12, y0, y0 + 0.36, chosen, 0.018, masonry ? STONE : TIMBER, masonry ? TIMBER : tint(TIMBER, 1.3));
  else if (masonry) {
    arched(m, s, u, 0.16, y0, y0 + 0.28, 0.018, STONE, desert ? 'keel' : 'round');
    arched(m, s, u, 0.12, y0, y0 + 0.28, 0.022, TIMBER, desert ? 'keel' : 'round');
  } else {
    panel(m, s, u - 0.08, u + 0.08, y0, y0 + 0.4, 0.018, TIMBER);
    panel(m, s, u - 0.06, u + 0.06, y0, y0 + 0.38, 0.022, tint(TIMBER, 1.3));
  }
  panel(m, s, u - 0.003, u + 0.003, y0, y0 + (chosen ? 0.24 : 0.32), 0.026, DARK);
}

const bays = (u0: number, u1: number): number => Math.max(2, Math.round((u1 - u0) / 0.34));
/** Střed oblouku arkády, který je nejblíž místu u. */
export function bayAt(u0: number, u1: number, u: number): number {
  const step = (u1 - u0) / bays(u0, u1);
  return u0 + (Math.min(bays(u0, u1) - 1, Math.max(0, Math.floor((u - u0) / step))) + 0.5) * step;
}

/** Jak daleko před zeď arkáda sahá. */
export { ARCADE_DEPTH };
/** Vodorovná nebo šikmá deska arkády, na rozích seříznutá po úhlopříčce; off = kam až sahá. */
export function arcadePlate(m: MeshBuilder, s: Seg, e: ArcadeEnds, off: number, front: number, back: number, c: THREE.Color, up = true): void {
  const at = (i: 0 | 1, off: number): number => e.back[i] + ((e.edge[i] - e.back[i]) * off) / ARCADE_DEPTH;
  const [a, b, p, q] = [spot(s, at(0, off), front, off), spot(s, at(1, off), front, off), spot(s, at(1, -0.01), back, -0.01), spot(s, at(0, -0.01), back, -0.01)];
  if (up) m.quad(a, b, p, q, c); else m.quad(q, p, b, a, c);
}
/** Jedno podlaží arkády před zdí: podlaha, zábradlí, sloupky a oblouky; dřevěný dům má pavlač. Konce viz arcades.ts. */
export function arcade(m: MeshBuilder, w: World, s: Seg, e: ArcadeEnds, y0: number, h: number, o: { masonry: boolean; shape: ArchShape; color: THREE.Color; ground: boolean; hanging: boolean; last: boolean; roof: THREE.Color }): void {
  m.mark('arkada');
  const D = ARCADE_DEPTH;
  const [u0, u1] = e.front;
  const c = o.masonry ? tint(o.color, 1.1) : TIMBER;
  const top = y0 + h - (o.last ? 0.13 : 0.05);
  const n = bays(u0, u1);
  const step = (u1 - u0) / n;
  const rail = o.ground ? 0 : 0.15;
  /** Boky, kde arkáda končí ve vzduchu. */
  const sides = ([0, 1] as const).filter((i) => e.open[i]).map((i): [number, number] => (i ? [e.back[1] - 0.03, e.back[1]] : [e.back[0], e.back[0] + 0.03]));
  if (!o.ground) {
    arcadePlate(m, s, e, D, y0, y0, tint(c, 0.95));
    arcadePlate(m, s, e, D, y0 - 0.05, y0 - 0.05, tint(c, 0.65), false);
    panel(m, s, u0, u1, y0 - 0.05, y0, D, tint(c, 0.95));
    for (const [a, b] of sides) block(m, s, a, b, 0, D - 0.001, y0 - 0.049, y0 - 0.001, tint(c, 0.95));
    if (o.masonry) {
      block(m, s, u0, u1, D - 0.03, D, y0, y0 + rail - 0.015, tint(o.color, 1.02)); block(m, s, u0, u1, D - 0.04, D + 0.01, y0 + rail - 0.015, y0 + rail, c);
      for (const [a, b] of sides) { block(m, s, a, b, 0, D - 0.03, y0, y0 + rail - 0.015, tint(o.color, 1.02)); block(m, s, a, b, 0, D - 0.04, y0 + rail - 0.015, y0 + rail, c); }
    } else {
      block(m, s, u0, u1, D - 0.03, D, y0 + rail - 0.02, y0 + rail, c);
      for (let i = 0; i < n * 4; i++) { const u = u0 + ((i + 0.5) * step) / 4; block(m, s, u - 0.007, u + 0.007, D - 0.022, D - 0.008, y0, y0 + rail - 0.02, c); }
      for (const [a, b] of sides) { block(m, s, a, b, 0, D - 0.03, y0 + rail - 0.02, y0 + rail, c); for (let i = 1; i < 3; i++) block(m, s, (a + b) / 2 - 0.007, (a + b) / 2 + 0.007, (i * D) / 3 - 0.007, (i * D) / 3 + 0.007, y0, y0 + rail - 0.02, c); }
    }
    if (o.hanging) for (let i = 0; i <= n; i++) { const u = Math.min(Math.min(u1, e.back[1]) - 0.025, Math.max(Math.max(u0, e.back[0]) + 0.025, u0 + i * step)); block(m, s, u - 0.022, u + 0.022, 0, 0.16, y0 - 0.09, y0 - 0.05, c); block(m, s, u - 0.022, u + 0.022, 0, 0.09, y0 - 0.14, y0 - 0.09, c); }
  }
  const spring = top - step * (o.shape === 'keel' ? 0.84 : o.shape === 'pointed' ? 0.8 : 0.64);
  for (let i = 0; i <= n; i++) {
    const u = Math.min(u1 - 0.02, Math.max(u0 + 0.02, u0 + i * step));
    const p = spot(s, u, 0, D - 0.02);
    block(m, s, u - 0.02, u + 0.02, D - 0.04, D, o.ground ? Math.min(y0, w.ground(p[0], p[2]) - 0.05) : y0 + rail, o.masonry ? spring : top, c);
    if (o.masonry) block(m, s, u - 0.032, u + 0.032, D - 0.05, D + 0.01, spring - 0.025, spring, tint(c, 1.08));
  }
  for (let i = 0; i < n; i++) {
    if (o.masonry) archPlate(m, s, u0 + i * step, u0 + (i + 1) * step, spring, top, D - 0.04, D, o.shape, o.color);
    else for (const [a, b] of [[u0 + i * step + 0.02, 0.08], [u0 + (i + 1) * step - 0.02, -0.08]] as const) m.branch(spot(s, a, top - 0.1, D - 0.02), spot(s, a + b, top - 0.01, D - 0.02), 0.012, 0.012, TIMBER);
  }
  block(m, s, u0, u1, D - 0.045, D + 0.005, top - 0.005, top + 0.03, c);
  for (const [a, b] of sides) block(m, s, a, b, 0, D - 0.045, top - 0.005, top + 0.03, c);
  if (!o.last) return;
  arcadePlate(m, s, e, D + 0.03, top + 0.03, y0 + h - 0.015, o.roof);
  arcadePlate(m, s, e, D + 0.03, top + 0.015, y0 + h - 0.04, tint(o.roof, 0.6), false);
  // Čelo okapu mezi střechou a podhledem.
  const lip = (i: 0 | 1, y: number): V3 => spot(s, e.back[i] + ((e.edge[i] - e.back[i]) * (D + 0.03)) / D, y, D + 0.03);
  m.quad(lip(0, top + 0.015), lip(1, top + 0.015), lip(1, top + 0.03), lip(0, top + 0.03), tint(o.roof, 0.75));
  for (const i of [0, 1] as const) {
    if (!e.cap[i]) continue;
    const u = (off: number): number => e.back[i] + ((e.edge[i] - e.back[i]) * off) / D;
    const [a, b, d] = [spot(s, u(D + 0.03), top + 0.03, D + 0.03), spot(s, e.back[i], y0 + h - 0.015, 0), spot(s, e.back[i], top + 0.015, 0)];
    m.tri(a, b, d, c);
    m.tri(d, b, a, c);
  }
}

/** Arkýř přes jedno nebo víc podlaží: skříňka na konzolách s okny ze tří stran a vlastní stříškou. */
export function oriel(m: MeshBuilder, s: Seg, y0: number, h: number, floors: number, look: WindowStyle, wall: THREE.Color, roof: THREE.Color): void {
  m.mark('arkyr');
  const desert = look.rule.look === 'desert';
  const [half, D] = [0.17, 0.13];
  const [u0, u1] = [s.mid - half, s.mid + half];
  const c = desert ? PLANKS : wall;
  const [lo, hi] = [y0 + 0.06, y0 + h * floors - 0.12];
  block(m, s, u0, u1, 0, D, lo, hi, c);
  m.quad(spot(s, u0, lo, D), spot(s, u0, lo, 0), spot(s, u1, lo, 0), spot(s, u1, lo, D), tint(c, 0.6));
  // Konzoly se směrem dolů zužují.
  for (let i = 0; i < 3; i++) block(m, s, u0 + 0.03 + i * 0.03, u1 - 0.03 - i * 0.03, 0, D * (0.8 - i * 0.25), lo - 0.045 * (i + 1), lo - 0.045 * i, tint(desert ? PLANKS : STONE, 0.95 - i * 0.05));
  const front = shifted(s, u0, u1, D);
  for (let k = 0; k < floors; k++) {
    const y = y0 + k * h + (k === 0 ? 0.1 : 0.06);
    const tall = k === floors - 1 ? 0.3 : 0.34;
    if (desert) windowAt(m, front, 'lattice', look.variant, half, y + 0.03, tall, null);
    else {
      lamp(s, y);
      panel(m, front, 0.03, 2 * half - 0.03, y + 0.05, y + tall + 0.05, 0.004, STONE);
      for (let i = 0; i < 3; i++) panel(m, front, 0.045 + i * 0.087, 0.12 + i * 0.087, y + 0.065, y + tall + 0.035, 0.008, GLASS);
      for (const [d, a, b] of [[u1, 0.03, D - 0.03], [u0, D - 0.03, 0.03]] as const) m.quad(spot(s, d + (d === u1 ? 0.004 : -0.004), y + 0.065, b), spot(s, d + (d === u1 ? 0.004 : -0.004), y + 0.065, a), spot(s, d + (d === u1 ? 0.004 : -0.004), y + tall + 0.035, a), spot(s, d + (d === u1 ? 0.004 : -0.004), y + tall + 0.035, b), GLASS);
    }
    block(m, s, u0 - 0.008, u1 + 0.008, 0, D + 0.008, y + tall + 0.055, y + tall + 0.075, tint(c, 1.12));
  }
  // Stříška na tři strany.
  const [a, b, t0, t1] = [spot(s, u0 - 0.02, hi, D + 0.025), spot(s, u1 + 0.02, hi, D + 0.025), spot(s, u0 + 0.05, hi + 0.1, 0), spot(s, u1 - 0.05, hi + 0.1, 0)];
  m.quad(a, b, t1, t0, roof);
  m.quad(spot(s, u0 - 0.02, hi, 0), spot(s, u1 + 0.02, hi, 0), b, a, tint(roof, 0.55));
  m.tri(b, spot(s, u1 + 0.02, hi, 0), t1, roof);
  m.tri(spot(s, u0 - 0.02, hi, 0), a, t0, roof);
}

/** Balkon nade dveřmi. */
export function balcony(m: MeshBuilder, s: Seg, y0: number, masonry: boolean, desert: boolean): void {
  m.mark('balkon');
  const c = masonry && !desert ? STONE : TIMBER;
  const [u0, u1, D] = [s.mid - 0.2, s.mid + 0.2, 0.16];
  block(m, s, u0, u1, 0, D, y0 - 0.04, y0, c);
  m.quad(spot(s, u0, y0 - 0.04, D), spot(s, u0, y0 - 0.04, 0), spot(s, u1, y0 - 0.04, 0), spot(s, u1, y0 - 0.04, D), tint(c, 0.6));
  for (const u of [u0 + 0.05, u1 - 0.05]) block(m, s, u - 0.02, u + 0.02, 0, 0.1, y0 - 0.1, y0 - 0.04, tint(c, 0.9));
  block(m, s, u0, u1, D - 0.02, D, y0 + 0.14, y0 + 0.16, c);
  for (const u of [u0, u1 - 0.02]) block(m, s, u, u + 0.02, 0, D, y0 + 0.14, y0 + 0.16, c);
  for (let i = 0; i <= 8; i++) { const u = u0 + 0.01 + ((u1 - u0 - 0.02) * i) / 8; block(m, s, u - 0.007, u + 0.007, D - 0.017, D - 0.003, y0, y0 + 0.14, c); }
  plainDoor(m, s, s.mid, y0, masonry, desert);
}

/** Vývěsní štít krámu. */
export function sign(m: MeshBuilder, s: Seg, u: number, y: number, seed: number): void {
  block(m, s, u - 0.006, u + 0.006, 0, 0.15, y, y + 0.012, DARK);
  const c = CLOTH[Math.floor(hash(seed, 65) * CLOTH.length)]!;
  block(m, s, u - 0.008, u + 0.008, 0.04, 0.14, y - 0.1, y - 0.01, c);
}
