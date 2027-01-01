import * as THREE from 'three';
import { MeshBuilder, type V3, wood } from './meshBuilder';

/** Společné díly postav: kosti figurky, zbraně, koně a barvy. Jednotlivé druhy si z nich skládá src/units/druh/model.ts. Dívají se ve směru +x. */

/** Zmenšení postav, aby se jich na čtverec vešlo devět. */
export const UNIT_SCALE = 0.86;
/** Výška sedla: o kolik výš sedí jezdec. */
export const SADDLE = 0.2;
export type Pose = readonly [x: number, y: number, z: number, /** Sklon zbraně nahoru a dolů. */ tilt: number];
export interface UnitShape {
  body: THREE.BufferGeometry;
  /** Nářadí nebo zbraň a jak se drží v klidu, při nabíjení nebo ve střehu a při míření. */
  tool: THREE.BufferGeometry; rest: Pose; load: Pose; aim: Pose;
  /** Rána zblízka: nápřah a konec. Bez ní se bojuje dýkou. */ swing?: readonly [Pose, Pose];
  /** Řada kopí. */ line?: Pose;
  /** Kopí skloněné k nájezdu. */ couch?: Pose;
  /** Šíp nebo šipka na tětivě, vidět jen při míření, a kde proti zbrani leží. */
  nock?: THREE.BufferGeometry; nockAt?: readonly [number, number];
  dagger?: THREE.BufferGeometry;
  /** Pavéza: na zádech, nebo postavená před sebou. */
  shield?: THREE.BufferGeometry;
  /** Stroj: kolo a kde jsou nápravy, šířka a výška, a jak se hýbe to, co je v tool. Trup se při přistavení protáhne z výšky grows. */
  wheel?: THREE.BufferGeometry; axles?: readonly (readonly [x: number, z: number])[]; wide?: number; tall?: number; grows?: number;
  work?(now: { /** Sekund od poslední rány. */ beat: number; /** Natažený od 0 do 1. */ loaded: number; docked: boolean; /** Jak vysoko je hradba. */ deck: number }): Pose;
  /** Loď: veslo a kde jsou jeho vidlice, jestli má plachtu (je v tool) a výška paluby. */ ship?: { oar?: THREE.BufferGeometry; oars?: V3[]; sail: boolean; floor: number; /** Obrys kolem vybrané lodi. */ ring: THREE.BufferGeometry };
  /** Kůň: trup a jedna noha, která se nakreslí čtyřikrát. */ mount?: THREE.BufferGeometry; hoof?: THREE.BufferGeometry;
}
/** Vzhled druhu, soubor src/units/druh/model.ts. */
export interface UnitModel {
  /** Obrázek do panelu, viz ui/icons.ts. */ icon: string;
  /** Tělo a zbraň v barvě strany; rank je úroveň 1 až 5. */ shape(side: string, rank: number): UnitShape;
}

/** Rám na kolech. */
export function chassis(b: MeshBuilder, long: number, wide: number, y: number): void {
  for (const z of [-wide / 2, wide / 2]) b.box(0, z, long, 0.05, y, y + 0.06, TIMBER);
  for (const x of [-0.42, 0, 0.42]) b.box(x * long, 0, 0.05, wide, y + 0.005, y + 0.05, hex('#6b4a2c'));
}
/** Kolo ve svislé rovině, osa je v počátku. */
export function wheel(r: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.branch([0, 0, -0.02], [0, 0, 0.02], r, r, hex('#6b4a2c'), 12, true);
  m.branch([0, 0, -0.023], [0, 0, 0.023], r * 0.78, r * 0.78, hex('#a87a4c'), 12, true);
  for (const f of [0, 1]) m.box(0, 0, f ? r * 1.5 : 0.028, 0.052, f ? -0.014 : -r * 0.75, f ? 0.014 : r * 0.75, hex('#6b4a2c'));
  m.branch([0, 0, -0.033], [0, 0, 0.033], r * 0.22, r * 0.22, IRON, 7, true);
  return m.build();
}
/** Praporek strany na žerdi. */
export function pennant(b: MeshBuilder, [x, y, z]: V3, long: number, side: string): void {
  b.branch([x, y, z], [x, y + long, z], 0.009, 0.007, TIMBER, 4, true);
  const p: V3[] = [[x, y + long, z], [x, y + long - 0.13, z], [x - 0.22, y + long - 0.065, z]];
  b.tri(p[0]!, p[1]!, p[2]!, hex(side)); b.tri(p[2]!, p[1]!, p[0]!, hex(side));
}

export const TIMBER = wood('#5a3f2b');
export const hex = (c: string): THREE.Color => new THREE.Color(c);
export const all = (c: THREE.Color | string): (() => THREE.Color) => { const k = typeof c === 'string' ? hex(c) : c; return () => k; };
/** Prošívání: střídavě světlejší a tmavší pruhy. */
export const quilted = (c: string): ((i: number) => THREE.Color) => { const [a, b] = [hex(c), hex(c).multiplyScalar(0.8)]; return (i) => (i % 2 ? a : b); };
export const [SKIN, HIDE, STEEL, IRON, MAIL, GOLD, STRING] = ['#e2b48c', '#7a5230', '#cfd6dc', '#8b949c', '#9aa3ab', '#e2b545', '#efe9da'].map(hex) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
export const TOP = 5;

export function legs(b: MeshBuilder, color: string, wide = 0.045): void { for (const z of [-wide, wide]) b.box(0, z, 0.068, 0.056, 0, 0.13, hex(color)); }
/** Péro za pokrývkou hlavy a praporek na zádech: znaky hejtmana. */
export function captain(b: MeshBuilder, side: string): void {
  b.branch([-0.03, 0.46, 0.05], [-0.13, 0.56, 0.06], 0.014, 0.003, hex('#f4f0e4'), 4, true);
  b.branch([-0.02, 0.45, 0.045], [-0.08, 0.57, 0.05], 0.011, 0.003, hex('#d8493c'), 4, true);
  b.branch([-0.1, 0.14, -0.05], [-0.115, 0.78, -0.05], 0.008, 0.006, TIMBER, 4);
  b.box(-0.2, -0.05, 0.17, 0.008, 0.62, 0.77, hex(side));
  b.box(-0.2, -0.05, 0.17, 0.01, 0.682, 0.708, hex('#f3ead2'));
  b.blob(-0.115, 0.79, -0.05, 0.013, 0.013, 0.013, 0, 1, GOLD, 0);
}
/** Nýty ve dvou řadách kolem těla. */
export function studs(b: MeshBuilder, r: number): void { for (const y of [0.2, 0.25]) for (let i = 0; i < 10; i++) { const f = (i / 10) * Math.PI * 2; b.box(Math.cos(f) * r, Math.sin(f) * r, 0.011, 0.011, y, y + 0.011, GOLD, f); } }

/** Velký štít s opěrou, v poli stojí na zemi. */
export function pavise(side: string): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const [w, h] = [0.24, 0.4];
  m.box(0, 0, 0.018, w, 0, h, hex(side));
  m.box(0.012, 0, 0.012, 0.05, 0, h + 0.014, hex('#f3ead2'));
  for (const z of [-w / 2, w / 2]) m.box(0.002, z, 0.024, 0.016, 0, h, HIDE);
  for (const y of [0, h - 0.012]) m.box(0.002, 0, 0.024, w, y, y + 0.014, HIDE);
  m.branch([-0.006, h * 0.7, 0], [-0.1, 0, 0], 0.009, 0.009, TIMBER, 4);
  return m.build();
}
export function dagger(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.branch([0, 0, 0], [0.035, 0, 0], 0.009, 0.009, HIDE, 5, true);
  m.box(0.038, 0, 0.01, 0.05, -0.007, 0.007, IRON);
  m.branch([0.04, 0, 0], [0.15, 0, 0], 0.011, 0.002, STEEL, 4, true);
  return m.build();
}
/** Šíp nebo šipka; hrot je v počátku a míří ve směru +x. */
export function arrow(kind: 'sip' | 'sipka', long = kind === 'sip' ? 0.24 : 0.13, steel = false): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const thick = kind === 'sip' ? 0.0065 : 0.009;
  m.branch([-long, 0, 0], [-0.03, 0, 0], thick, thick, wood('#c8a878'), 4);
  m.branch([-0.036, 0, 0], [0, 0, 0], thick * 2, 0.001, steel ? STEEL : IRON, 4, true);
  for (const f of [0, 1, 2]) { const a = (f / 3) * Math.PI * 2; const r = thick * 3.4; m.quad([-long, 0, 0], [-long * 0.76, 0, 0], [-long * 0.8, Math.cos(a) * r, Math.sin(a) * r], [-long * 1.02, Math.cos(a) * r, Math.sin(a) * r], hex(f ? '#f4f0e4' : '#d8493c')); m.quad([-long * 1.02, Math.cos(a) * r, Math.sin(a) * r], [-long * 0.8, Math.cos(a) * r, Math.sin(a) * r], [-long * 0.76, 0, 0], [-long, 0, 0], hex(f ? '#f4f0e4' : '#d8493c')); }
  return m.build();
}

/** Hlava s krkem. */
export const head = (b: MeshBuilder, x = 0.012): void => b.blob(x, 0.38, 0, 0.06, 0.066, 0.06, 0, 1, SKIN);
/** Ruka od ramene k zápěstí; s = strana, 1 pravá (+z). */
export function arm(b: MeshBuilder, s: number, to: V3, sleeve: THREE.Color, glove = SKIN): void { b.branch([0.01, 0.285, s * 0.078], to, 0.024, 0.018, sleeve, 5, true); b.blob(...to, 0.019, 0.019, 0.019, 0, 1, glove, 0); }
/** Nohy jezdce obkročmo. */
export function astride(b: MeshBuilder, color: string, boot = '#4a3423'): void { for (const s of [-1, 1]) { b.branch([0, 0.13, s * 0.05], [0.05, 0.05, s * 0.115], 0.034, 0.028, hex(color), 5, true); b.branch([0.05, 0.05, s * 0.115], [0.03, -0.06, s * 0.12], 0.026, 0.022, hex(boot), 5, true); b.box(0.045, s * 0.12, 0.07, 0.034, -0.082, -0.056, hex(boot)); } }
/** Štít na levé ruce (−z), líc ven dopředu: kulatý, nebo trojúhelníkový. */
export function shield(b: MeshBuilder, side: string, o: { round?: boolean; size: number; rim: THREE.Color; at?: V3; boss?: boolean }): void {
  const [x, y, z] = o.at ?? [0.105, 0.21, -0.085];
  const n = 14;
  const edge = (k: number, r: number): V3 => {
    if (o.round) { const f = (k / n) * Math.PI * 2; return [0, Math.sin(f) * r, Math.cos(f) * r]; }
    // Kapkovitý štít: nahoře rovný, dole do špičky.
    const f = k / n; const s = f < 0.5 ? -1 : 1; const t = f < 0.5 ? f * 2 : 2 - f * 2;
    return [0, r * (t < 0.25 ? 0.85 : 0.85 - 2.1 * ((t - 0.25) / 0.75) ** 1.5), s * r * (t < 0.25 ? t * 3.2 : 0.8 * (1 - ((t - 0.25) / 0.75) ** 2))];
  };
  const put = (p: V3, dx: number): V3 => [x + dx + p[2] * -0.35, y + p[1], z + p[2]];
  for (const [r, dx, c] of [[o.size, 0, o.rim], [o.size * 0.86, 0.007, hex(side)]] as const) for (let k = 0; k < n; k++) {
    const [p, q, m] = [put(edge(k, r), dx), put(edge((k + 1) % n, r), dx), put([0, 0, 0], dx + 0.014)];
    b.tri(q, p, m, c); b.tri(p, q, put([0, 0, 0], dx - 0.008), hex('#6b4a2c'));
  }
  const c = hex('#f3ead2');
  if (o.round) b.blob(...put([0, 0, 0], 0.018), 0.018, 0.022, 0.022, 0, 1, o.boss ? GOLD : IRON, 0);
  else { const [w, h] = [o.size * 0.13, o.size * 0.6]; const face = (u: number, v: number): V3 => put([0, v, u], 0.026 - Math.abs(u) * 0.03 - Math.abs(v) * 0.05); b.quad(face(w, -h), face(-w, -h), face(-w, h), face(w, h), c); b.quad(face(h, -w + 0.02), face(-h, -w + 0.02), face(-h, w + 0.02), face(h, w + 0.02), c); }
}
/** Meč nebo šavle; jílec je v počátku, čepel míří nahoru (+y). curve = prohnutí šavle. */
export function blade(long: number, o: { curve?: number; gold?: boolean; wide?: number } = {}): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const [n, w, bend] = [6, o.wide ?? 0.013, o.curve ?? 0];
  const metal = o.gold ? GOLD : IRON;
  m.branch([0, -0.045, 0], [0, 0.012, 0], 0.0085, 0.0085, HIDE, 5, true);
  m.blob(0, -0.052, 0, 0.013, 0.013, 0.013, 0, 1, metal, 0);
  if (bend) m.branch([0.03, 0.006, 0], [-0.014, 0.016, 0], 0.006, 0.007, metal, 4, true); else m.box(0, 0, 0.074, 0.016, 0.01, 0.022, metal);
  const at = (k: number): number => -bend * (k / n) ** 2;
  for (let k = 0; k < n; k++) m.branch([at(k), 0.02 + (long * k) / n, 0], [at(k + 1), 0.02 + (long * (k + 1)) / n, 0], w * (1 - 0.12 * (k / n)), k === n - 1 ? 0.002 : w * (1 - 0.12 * ((k + 1) / n)), STEEL, 4, k === 0 || k === n - 1);
  return m.build();
}
/** Kopí ve směru +x, ruka je v počátku: kolik ho čouhá vpředu a vzadu. */
export function spear(front: number, back: number, o: { side?: string; hook?: boolean; stripes?: string; grip?: boolean; thick?: number } = {}): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const r = o.thick ?? 0.009;
  const n = o.stripes ? 9 : 1;
  for (let k = 0; k < n; k++) { const x = (f: number): number => -back + (front + back) * f; m.branch([x(k / n), 0, 0], [x((k + 1) / n), 0, 0], r, r * (k === n - 1 ? 0.8 : 1), o.stripes ? hex(k % 2 ? '#f3ead2' : o.stripes) : TIMBER, 5, true); }
  m.branch([front - 0.012, 0, 0], [front + 0.028, 0, 0], r * 0.9, r * 2.1, STEEL, 4, true);
  m.branch([front + 0.028, 0, 0], [front + 0.1, 0, 0], r * 2.1, 0.001, STEEL, 4, true);
  if (o.hook) { m.branch([front, 0, 0], [front + 0.012, -0.05, 0], 0.008, 0.006, STEEL, 4, true); m.branch([front + 0.012, -0.05, 0], [front - 0.026, -0.058, 0], 0.006, 0.002, STEEL, 4, true); }
  if (o.grip) m.branch([0.05, 0, 0], [0.085, 0, 0], r * 1.2, 0.034, STEEL, 8, true);
  if (o.side) {
    const [a, c, d, t] = [front - 0.015, front - 0.15, 0.075, 0.0025];
    for (const z of [-t, t]) { const p: V3[] = [[a, 0.004, z], [a, d, z], [c, d * 0.5, z]]; if (z > 0) m.tri(p[2]!, p[1]!, p[0]!, hex(o.side)); else m.tri(p[0]!, p[1]!, p[2]!, hex(o.side)); }
  }
  return m.build();
}

/** Kůň stojící na zemi; čabraka v barvě strany a zbroj podle toho, kdo na něm sedí. */
export function horse(coat: string, o: { mane: string; cloth?: string; drape?: number; armor?: THREE.Color; plume?: string; trim?: THREE.Color; hide?: string } ): { mount: THREE.BufferGeometry; hoof: THREE.BufferGeometry } {
  const b = new MeshBuilder();
  const [c, dark] = [hex(coat), hex(o.mane)];
  b.branch([-0.15, 0.235, 0], [0.13, 0.235, 0], 0.074, 0.07, c, 9, true);
  b.blob(-0.15, 0.24, 0, 0.066, 0.076, 0.073, 0, 1, c);
  b.blob(0.13, 0.24, 0, 0.066, 0.078, 0.069, 0, 2, c);
  // Krk, hlava s nozdrami, uši, hříva a ocas.
  b.branch([0.14, 0.255, 0], [0.225, 0.4, 0], 0.062, 0.04, c, 7, true);
  b.branch([0.215, 0.41, 0], [0.32, 0.345, 0], 0.04, 0.026, c, 7, true);
  b.blob(0.322, 0.343, 0, 0.026, 0.024, 0.024, 0, 3, hex(coat).multiplyScalar(0.72), 0);
  for (const z of [-0.02, 0.02]) { b.branch([0.205, 0.435, z], [0.2, 0.478, z * 1.3], 0.012, 0.002, c, 4, true); b.blob(0.258, 0.397, z * 1.6, 0.007, 0.008, 0.006, 0, 4, hex('#241a14'), 0); }
  for (let k = 0; k < 5; k++) b.blob(0.105 + k * 0.022, 0.31 + k * 0.036, 0, 0.026, 0.026, 0.016, 0.1, k, dark, 0);
  b.branch([-0.205, 0.265, 0], [-0.255, 0.2, 0], 0.016, 0.026, dark, 5, true);
  b.branch([-0.255, 0.2, 0], [-0.25, 0.08, 0], 0.026, 0.006, dark, 5, true);
  // Uzda a sedlo.
  const strap = o.trim ?? HIDE;
  b.branch([0.284, 0.362, -0.034], [0.284, 0.362, 0.034], 0.007, 0.007, strap, 4, true);
  for (const z of [-0.036, 0.036]) b.branch([0.28, 0.36, z], [0.06, 0.33, z * 0.7], 0.004, 0.004, strap, 3);
  b.box(-0.005, 0, 0.13, 0.105, 0.3, 0.325, HIDE);
  for (const x of [-0.07, 0.06]) b.box(x, 0, 0.022, 0.095, 0.318, 0.352, HIDE);
  if (o.cloth) {
    // Čabraka: látka přes hřbet, čím vyšší drape, tím níž visí; u rytířů kryje i prsa a krk.
    const d = o.drape ?? 0.06;
    for (const z of [-0.081, 0.081]) { b.box(-0.02, z, 0.26, 0.008, 0.29 - d, 0.3, hex(o.cloth)); b.box(-0.02, z, 0.262, 0.01, 0.29 - d, 0.302 - d + 0.006, hex('#f3ead2')); }
    b.box(-0.02, 0, 0.26, 0.166, 0.296, 0.31, hex(o.cloth));
    if (d > 0.1) { b.box(0.203, 0, 0.012, 0.13, 0.17, 0.285, hex(o.cloth)); b.box(-0.216, 0, 0.012, 0.12, 0.2, 0.28, hex(o.cloth)); }
  }
  if (o.hide) for (const [x, y, z, r] of [[-0.12, 0.305, 0, 0.07], [-0.13, 0.27, 0.06, 0.04], [-0.13, 0.27, -0.06, 0.04], [-0.17, 0.29, 0, 0.05]] as const) b.blob(x, y, z, r, 0.03, r, 0.2, 3, hex(o.hide));
  if (o.armor) {
    b.branch([0.222, 0.428, 0], [0.3, 0.38, 0], 0.036, 0.026, o.armor, 6, true);
    b.branch([0.155, 0.285, 0], [0.215, 0.39, 0], 0.066, 0.046, o.armor, 8);
    b.blob(0.16, 0.235, 0, 0.056, 0.072, 0.074, 0, 5, o.armor);
  }
  if (o.plume) for (const [dx, dy] of [[-0.03, 0.09], [-0.055, 0.075], [-0.008, 0.095]] as const) b.branch([0.215, 0.45, 0], [0.215 + dx, 0.45 + dy, 0], 0.01, 0.004, hex(o.plume), 4, true);
  // Noha visí z počátku dolů.
  const l = new MeshBuilder();
  l.branch([0, 0.03, 0], [0.004, -0.09, 0], 0.034, 0.018, c, 5, true);
  l.branch([0.004, -0.09, 0], [0, -0.165, 0], 0.017, 0.015, hex(coat).multiplyScalar(0.7), 5);
  l.branch([0, -0.165, 0], [0.006, -0.19, 0], 0.019, 0.023, hex('#33281f'), 5, true);
  return { mount: b.build(), hoof: l.build() };
}
/** Kde má kůň nohy: podél a napříč, a v jaké části kroku se která zvedá. */
export const HOOVES = [[0.125, 0.04, 0], [0.125, -0.04, 0.5], [-0.15, 0.042, 0.55], [-0.15, -0.042, 0.05]] as const;
export const HIP = 0.19;
