import * as THREE from 'three';
import type { ShipRule } from '../sim/rules';
import { MeshBuilder, type V3, wood } from './meshBuilder';
import { all, GOLD, hex, IRON, pennant, SKIN, TIMBER, UNIT_SCALE, type UnitShape } from './unitParts';

/**
 * Modely řiditelných lodí. Kreslí se ve čtvercích mapy, příď míří po ose x a hladina je v nule; na měřítko postav se převedou až nakonec.
 * Trup je z plaňkových pásů, vesla a plachta jsou zvlášť, aby se hýbaly.
 */
const shade = (c: THREE.Color, k: number): THREE.Color => c.clone().multiplyScalar(k);
const PLANK = wood('#a67c4f');
const ROPE = hex('#d2bb8c');
const CLOTH = hex('#f1e8d2');

export interface Lines { half: number; beam: number; /** Výška boku uprostřed a o kolik stoupá na přídi a na zádi. */ side: number; bow: number; stern: number; /** Jak plné jsou konce a jak široká je záď. */ full: number; transom: number; deck: number; /** Barvy pásů odspodu. */ strakes: THREE.Color[]; rim: THREE.Color; /** O kolik příď předsahuje nad vodou. */ rake: number }
/** Šířka a výška boku v místě t od −1 (záď) do 1 (příď). */
function rib(l: Lines, t: number): { x: number; b: number; y: number } {
  const b = (l.beam / 2) * Math.max(t > 0 ? 0.03 : l.transom, Math.sqrt(1 - Math.abs(t) ** l.full));
  return { x: t * l.half, b, y: l.side + (t > 0 ? l.bow : l.stern) * Math.abs(t) ** 2.4 };
}
export function hull(m: MeshBuilder, l: Lines): void {
  const n = 18;
  const k = l.strakes.length;
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const r = rib(l, (i / n) * 2 - 1);
    const t = (i / n) * 2 - 1;
    // Od kýlu k okraji se bok rozevírá; příď a záď se nahoře předklání.
    return Array.from({ length: k + 1 }, (_, j) => { const v = j / k; return { x: r.x * (1 - l.rake * (1 - v) * Math.abs(t)), y: -0.14 + (r.y + 0.14) * v, b: r.b * (0.35 + 0.65 * Math.sin((v * Math.PI) / 2)) }; });
  });
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (let j = 0; j < k; j++) {
    const [a, b, c, d] = [rings[i]![j]!, rings[i + 1]![j]!, rings[i + 1]![j + 1]!, rings[i]![j + 1]!];
    // Každý pás trochu přesahuje přes ten pod ním.
    const q = (p: typeof a, out: number): V3 => [p.x, p.y, s * (p.b + out)];
    const col = shade(l.strakes[j]!, 0.94 + 0.1 * ((i * 7 + j * 3) % 3) / 2);
    const pts: [V3, V3, V3, V3] = [q(a, 0.012), q(b, 0.012), q(c, 0), q(d, 0)];
    if (s > 0) m.quad(pts[3], pts[2], pts[1], pts[0], col); else m.quad(pts[0], pts[1], pts[2], pts[3], col);
    const inner = shade(PLANK, 0.78);
    const w: [V3, V3, V3, V3] = [[a.x, a.y, s * a.b * 0.95], [b.x, b.y, s * b.b * 0.95], [c.x, c.y, s * c.b * 0.95], [d.x, d.y, s * d.b * 0.95]];
    if (s > 0) m.quad(w[0], w[1], w[2], w[3], inner); else m.quad(w[3], w[2], w[1], w[0], inner);
  }
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const [a, b] = [rings[i]![k]!, rings[i + 1]![k]!]; m.branch([a.x, a.y, s * a.b], [b.x, b.y, s * b.b], 0.018, 0.018, l.rim, 5); }
  // Zadní stěna.
  const e = rings[0]!;
  for (let j = 0; j < k; j++) { const [a, d] = [e[j]!, e[j + 1]!]; m.quad([a.x, a.y, -a.b], [a.x, a.y, a.b], [d.x, d.y, d.b], [d.x, d.y, -d.b], shade(l.strakes[j]!, 0.85)); m.quad([d.x, d.y, -d.b], [d.x, d.y, d.b], [a.x, a.y, a.b], [a.x, a.y, -a.b], shade(PLANK, 0.75)); }
  planks(m, l, -0.97, 0.95, l.deck);
  // Přední vaz a kýl.
  const f = rings[n]!;
  m.branch([f[0]!.x - 0.04, -0.14, 0], [f[k]!.x + 0.015, f[k]!.y + 0.04, 0], 0.026, 0.02, l.rim, 5, true);
}
/** Podlaha z prken mezi boky. */
function planks(m: MeshBuilder, l: Lines, from: number, to: number, y: number): void {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const [p, q] = [rib(l, from + ((to - from) * i) / n), rib(l, from + ((to - from) * (i + 1)) / n)];
    const w = 0.9;
    m.quad([p.x * 0.985, y, p.b * w], [q.x * 0.985, y, q.b * w], [q.x * 0.985, y, -q.b * w], [p.x * 0.985, y, -p.b * w], shade(PLANK, i % 2 ? 1 : 0.9));
  }
}
/** Námořník; sitting = sedí na lavici u vesla. */
function sailor(m: MeshBuilder, x: number, y: number, z: number, coat: string, sitting = true): void {
  const h = sitting ? 0.13 : 0.22;
  if (sitting) { m.box(x, z, 0.06, 0.1, y, y + 0.05, hex('#6b4a2c')); m.box(x + 0.05, z, 0.1, 0.07, y + 0.05, y + 0.085, hex('#5a4a3a')); } else m.box(x, z, 0.05, 0.08, y, y + 0.1, hex('#5a4a3a'));
  m.prism(x, z, 7, 0.052, 0.038, y + h - 0.08, y + h + 0.055, all(coat));
  m.blob(x, y + h + 0.095, z, 0.036, 0.04, 0.036, 0, 1, SKIN, 1);
  m.prism(x, z, 7, 0.04, 0.012, y + h + 0.108, y + h + 0.145, all('#b8392e'));
}
const COATS = ['#c9b083', '#7d8f6a', '#a8684a', '#8b93a0'];
/** Veslo leží podél osy z, otáčí se v počátku o bok lodi. */
function oar(out: number, inside: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.branch([0, 0, -inside], [0, 0, out], 0.011, 0.01, shade(PLANK, 1.15), 5, true);
  m.box(0, out + 0.05, 0.05, 0.14, -0.006, 0.006, shade(PLANK, 1.3));
  return m.build();
}
/** Čtvercová plachta visí z ráhna v počátku a nadouvá se dopředu. */
function squareSail(wide: number, drop: number, side: string, belly: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const [nx, ny] = [8, 7];
  const at = (i: number, j: number): V3 => { const [u, v] = [i / nx, j / ny]; return [0.03 + belly * Math.sin(v * Math.PI * 0.85 + 0.2) * Math.sin(u * Math.PI) ** 0.6, -v * drop, (u - 0.5) * wide * (1 - 0.1 * v)]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const col = i % 2 === 0 ? CLOTH : hex(side);
    m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), col);
    m.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), shade(col, 0.9));
  }
  return m.build();
}
function mast(m: MeshBuilder, x: number, y: number, top: number, yard: number, wide: number, beam: number): void {
  m.branch([x, y, 0], [x, top, 0], 0.034, 0.018, TIMBER, 7, true);
  m.branch([x + 0.03, yard, -wide / 2 - 0.05], [x + 0.03, yard, wide / 2 + 0.05], 0.018, 0.018, TIMBER, 6, true);
  for (const s of [-1, 1]) for (const k of [-0.22, 0, 0.22]) m.branch([x, top - 0.08, 0], [x - 0.06 + k, y + 0.12, (s * beam) / 2 * 0.95], 0.005, 0.005, ROPE, 3);
}
const empty = (): THREE.BufferGeometry => { const m = new MeshBuilder(); m.box(0, 0, 0.001, 0.001, 0, 0.001, TIMBER); return m.build(); };

const REST = [0, 0, 0, 0] as const;
interface Rig { oar?: { shape: THREE.BufferGeometry; at: V3[] }; sail?: { shape: THREE.BufferGeometry; at: V3 }; top: number }
/** Ovál stejně široké čáry na hladině. */
function outline(a: number, b: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(1, 2, 56, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const [x, y] = [p.getX(i), p.getY(i)]; const l = Math.hypot(x, y); const w = l > 1.5 ? 0.045 : 0; p.setXY(i, (x / l) * (a + w), (y / l) * (b + w)); }
  return g.rotateX(-Math.PI / 2);
}
/** Převede loď z čtverců mapy do měřítka postav. */
function finish(r: ShipRule, m: MeshBuilder, { oar: o, sail, top }: Rig): UnitShape {
  const k = 1 / UNIT_SCALE;
  const up = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(k, k, k);
  const pose = sail ? ([sail.at[0] * k, sail.at[1] * k, sail.at[2] * k, 0] as const) : REST;
  return {
    body: up(m.build()), tool: sail ? up(sail.shape) : empty(), rest: pose, load: pose, aim: pose, wide: (r.length / 2 + 0.1) * k, tall: (top + 0.18) * k,
    ship: { ...(o ? { oar: up(o.shape), oars: o.at.map(([x, y, z]): V3 => [x * k, y * k, z * k]) } : {}), sail: sail !== undefined, floor: r.floor * k, ring: up(outline(r.length / 2 + 0.12, r.beam / 2 + 0.16)) },
  };
}

/** Říční veslice: malá pro dva veslaře, větší pro osm. */
export function riverBoat(r: ShipRule, side: string, big: boolean): UnitShape {
  const m = new MeshBuilder();
  const base = hex(big ? '#8f6238' : '#9c7145');
  const l: Lines = { half: r.length / 2, beam: r.beam, side: r.floor + 0.1, bow: big ? 0.16 : 0.1, stern: big ? 0.1 : 0.06, full: big ? 3.2 : 2.8, transom: 0.34, deck: r.floor, strakes: [shade(base, 0.7), shade(base, 0.9), hex(side)], rim: shade(PLANK, 1.15), rake: 0.16 };
  hull(m, l);
  const pairs = big ? 4 : 1;
  const at: V3[] = [];
  for (let i = 0; i < pairs; i++) {
    const x = big ? 0.54 - i * 0.34 : 0.3;
    const b = rib(l, x / l.half).b;
    m.box(x - 0.02, 0, 0.055, b * 1.84, r.floor + 0.035, r.floor + 0.05, shade(PLANK, 1.1));
    for (const s of [-1, 1]) { sailor(m, x - 0.05, r.floor, big ? s * b * 0.66 : s * 0.1, COATS[(i * 2 + (s + 1) / 2) % 4]!); at.push([x + 0.08, r.floor + 0.14, s * (b + 0.01)]); m.box(x + 0.08, s * b, 0.03, 0.02, r.floor + 0.09, r.floor + 0.15, TIMBER); }
  }
  // Kormidelník s dlouhým veslem na zádi.
  if (big) { sailor(m, -l.half * 0.84, r.floor, 0, '#35506e', false); m.branch([-l.half * 0.7, r.floor + 0.24, 0.02], [-l.half - 0.35, -0.08, 0.16], 0.012, 0.012, TIMBER, 5, true); m.box(-l.half - 0.34, 0.16, 0.16, 0.014, -0.12, -0.02, TIMBER); }
  pennant(m, [-l.half * 0.95, l.side, 0], big ? 0.46 : 0.34, side);
  return finish(r, m, { oar: { shape: oar(big ? 0.42 : 0.34, 0.12), at }, top: big ? 0.7 : 0.55 });
}

/** Námořní veslice: dlouhá galéra se sedmi páry vesel, klounem na přídi a plachtou. */
export function galley(r: ShipRule, side: string): UnitShape {
  const m = new MeshBuilder();
  const red = hex('#a8402f');
  const l: Lines = { half: r.length / 2, beam: r.beam, side: r.floor + 0.12, bow: 0.16, stern: 0.3, full: 3.4, transom: 0.3, deck: r.floor, strakes: [hex('#5c3d26'), hex('#7d5533'), red, hex('#e6c25a'), hex(side)], rim: shade(PLANK, 1.1), rake: 0.1 };
  hull(m, l);
  // Kloun nad hladinou a stočená záď.
  m.branch([l.half * 0.93, 0.13, 0], [l.half + 0.36, 0.1, 0], 0.045, 0.012, TIMBER, 6, true);
  m.branch([l.half + 0.2, 0.113, 0], [l.half + 0.38, 0.1, 0], 0.032, 0.006, IRON, 6, true);
  let p: V3 = [-l.half * 0.99, l.side + l.stern, 0];
  for (let i = 1; i <= 6; i++) { const f = i * 0.42; const q: V3 = [-l.half - 0.16 * Math.sin(f) + 0.02 * i, l.side + l.stern + 0.2 * (1 - Math.cos(f)) * 0.9, 0]; m.branch(p, q, 0.03 - i * 0.003, 0.027 - i * 0.003, hex('#e6c25a'), 6, true); p = q; }
  const at: V3[] = [];
  for (let i = 0; i < 7; i++) {
    const x = 0.98 - i * 0.29;
    const b = rib(l, x / l.half).b;
    for (const s of [-1, 1]) { sailor(m, x - 0.04, r.floor - 0.02, s * b * 0.8, COATS[(i + s + 1) % 4]!); at.push([x + 0.07, r.floor + 0.15, s * (b + 0.02)]); }
  }
  // Vyložené zábradlí, o které se vesla opírají.
  for (const s of [-1, 1]) m.branch([1.12, r.floor + 0.14, s * (r.beam / 2 + 0.035)], [-0.86, r.floor + 0.14, s * (r.beam / 2 + 0.035)], 0.018, 0.018, TIMBER, 5, true);
  mast(m, 0.18, r.floor, r.floor + 1.45, r.floor + 1.28, 1, r.beam);
  pennant(m, [0.18, r.floor + 1.42, 0], 0.26, side);
  // Pruhovaný přístřešek kapitána.
  const [a, z] = [-l.half * 0.8, 0.17];
  for (const x of [a - 0.14, a + 0.18]) for (const s of [-1, 1]) m.branch([x, r.floor, s * z], [x, r.floor + 0.4, s * z], 0.01, 0.01, GOLD, 4);
  for (let i = 0; i < 6; i++) {
    const [x0, x1, col] = [a - 0.17 + i * 0.062, a - 0.17 + (i + 1) * 0.062, i % 2 ? CLOTH : hex(side)];
    for (const s of [-1, 1]) { const q: [V3, V3, V3, V3] = [[x0, r.floor + 0.39, s * (z + 0.03)], [x1, r.floor + 0.39, s * (z + 0.03)], [x1, r.floor + 0.53, 0], [x0, r.floor + 0.53, 0]]; m.quad(q[0], q[1], q[2], q[3], col); m.quad(q[3], q[2], q[1], q[0], shade(col, 0.9)); }
  }
  sailor(m, a + 0.02, r.floor, 0, '#35506e', false);
  return finish(r, m, { oar: { shape: oar(0.5, 0.14), at }, sail: { shape: squareSail(0.96, 0.86, side, 0.24), at: [0.21, r.floor + 1.27, 0] }, top: r.floor + 1.68 });
}

/** Koga: oblá nákladní loď s vysokými boky, jednou velkou plachtou a dřevěnými kastely s cimbuřím. */
export function cog(r: ShipRule, side: string): UnitShape {
  const m = new MeshBuilder();
  const oak = hex('#8a5f38');
  const l: Lines = { half: r.length / 2, beam: r.beam, side: r.floor + 0.2, bow: 0.2, stern: 0.2, full: 3.6, transom: 0.4, deck: r.floor, strakes: [shade(oak, 0.62), shade(oak, 0.78), shade(oak, 0.95), shade(oak, 0.84), shade(oak, 1.05)], rim: TIMBER, rake: 0.2 };
  hull(m, l);
  // Konce trámů, které drží boky.
  for (const x of [-0.72, -0.24, 0.24, 0.72]) { const b = rib(l, x / l.half).b; for (const s of [-1, 1]) m.box(x, s * (b + 0.01), 0.07, 0.06, r.floor - 0.03, r.floor + 0.04, TIMBER); }
  // Kastely na zádi a na přídi.
  for (const [x, long, wide, lift] of [[-l.half * 0.8, 0.62, r.beam * 0.74, 0.3], [l.half * 0.84, 0.46, r.beam * 0.5, 0.26]] as const) {
    const y = l.side + lift;
    for (const i of [-1, 1]) for (const s of [-1, 1]) m.branch([x + i * long * 0.42, r.floor, s * wide * 0.4], [x + i * long * 0.45, y, s * wide * 0.45], 0.022, 0.022, TIMBER, 5);
    m.box(x, 0, long, wide, y - 0.03, y, shade(PLANK, 1.05));
    for (const s of [-1, 1]) { m.box(x, (s * wide) / 2, long, 0.025, y, y + 0.1, shade(oak, 1.15)); for (let i = 0; i < 4; i++) m.box(x + ((i + 0.5) / 4 - 0.5) * long, (s * wide) / 2, long / 8, 0.028, y + 0.1, y + 0.17, i % 2 ? hex(side) : shade(oak, 1.15)); }
    for (const i of [-1, 1]) { m.box(x + (i * long) / 2, 0, 0.025, wide, y, y + 0.1, shade(oak, 1.1)); for (let j = 0; j < 4; j++) m.box(x + (i * long) / 2, ((j + 0.5) / 4 - 0.5) * wide, 0.028, wide / 8, y + 0.1, y + 0.17, shade(oak, 1.15)); }
  }
  sailor(m, -l.half * 0.8, l.side + 0.3, 0, '#35506e', false);
  sailor(m, l.half * 0.84, l.side + 0.26, 0.06, COATS[2]!, false);
  // Kormidlo na zádi.
  m.box(-l.half - 0.04, 0, 0.12, 0.03, -0.14, l.side + 0.06, TIMBER);
  m.branch([-l.half - 0.02, l.side + 0.1, 0], [-l.half + 0.34, l.side + 0.16, 0], 0.016, 0.014, TIMBER, 5, true);
  const top = r.floor + 2.15;
  mast(m, 0.05, r.floor, top, r.floor + 1.85, 1.5, r.beam);
  m.prism(0.05, 0, 10, 0.1, 0.13, top - 0.16, top - 0.02, (i) => (i % 2 ? hex(side) : CLOTH));
  m.branch([l.half * 0.8, l.side + 0.2, 0], [l.half + 0.42, l.side + 0.52, 0], 0.022, 0.014, TIMBER, 6, true);
  m.branch([0.05, top - 0.1, 0], [l.half + 0.4, l.side + 0.5, 0], 0.005, 0.005, ROPE, 3);
  m.branch([0.05, top - 0.1, 0], [-l.half * 0.95, l.side + 0.46, 0], 0.005, 0.005, ROPE, 3);
  pennant(m, [0.05, top - 0.04, 0], 0.34, side);
  return finish(r, m, { sail: { shape: squareSail(1.44, 1.24, side, 0.34), at: [0.08, r.floor + 1.84, 0] }, top: top + 0.34 });
}
