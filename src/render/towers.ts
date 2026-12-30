import * as THREE from 'three';
import { roofedTower } from '../sim/housePlan';
import { dome } from './houseRoof';
import { hatch } from './battlement';
import { GOLD } from './church';
import { DARK, STONE, TIMBER, tint } from './houseParts';
import type { HousePlan, Part } from '../sim/housePlan';
import { hash, type MeshBuilder, wood } from './meshBuilder';

/** Věže domů: malá věžička na vesnickém statku a čtvercová věž města, v Evropě ve slohu renesanční Itálie, v poušti islámská. */

const BOARDS = wood('#8f6c46');
const BELL = new THREE.Color('#a8843c');
const FOUR = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
const HALF = Math.SQRT2;
/** Stanová střecha nad čtvercem o poloviční straně r, s mírně zdviženým okapem. */
function tent(m: MeshBuilder, x: number, z: number, r: number, y: number, high: number, c: THREE.Color, top = 0): void {
  m.prism(x, z, 4, r * HALF, r * HALF, y - 0.025, y, () => tint(c, 0.6), Math.PI / 4);
  m.prism(x, z, 4, r * HALF, r * 0.62 * HALF, y, y + high * 0.3, (i) => tint(c, i % 2 ? 1.05 : 0.92), Math.PI / 4);
  m.prism(x, z, 4, r * 0.62 * HALF, top * HALF, y + high * 0.3, y + high, (i) => tint(c, i % 2 ? 1.05 : 0.92), Math.PI / 4);
}
/** Oblouk mezi dvěma pilíři z krátkých kvádrů; axis 0 = otvor podél x. */
function archHead(m: MeshBuilder, x: number, z: number, wide: number, thick: number, y0: number, y1: number, axis: 0 | 1, c: THREE.Color): void {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * 2 - 1;
    const low = y0 + (y1 - y0 - 0.02) * Math.sqrt(1 - u * u);
    const at = (u * wide) / 2;
    m.box(x + (axis === 0 ? at : 0), z + (axis === 0 ? 0 : at), axis === 0 ? wide / n : thick, axis === 0 ? thick : wide / n, low, y1, c);
  }
}

export function turret(m: MeshBuilder, x: number, z: number, ridge: number, y0: number, seed: number, roof: THREE.Color, wall: THREE.Color, desert: boolean): void {
  m.mark('vezicka');
  const r = 0.15;
  if (desert) {
    // V poušti větrací věžička s oblouky a malou kupolí.
    m.box(x, z, r * 2, r * 2, y0 - 0.02, y0 + 0.16, wall);
    for (const [i, j] of FOUR) m.box(x + i * (r - 0.025), z + j * (r - 0.025), 0.05, 0.05, y0 + 0.16, y0 + 0.4, wall);
    for (const s of [-1, 1]) { archHead(m, x, z + s * (r - 0.025), r * 2 - 0.1, 0.05, y0 + 0.28, y0 + 0.4, 0, wall); archHead(m, x + s * (r - 0.025), z, r * 2 - 0.1, 0.05, y0 + 0.28, y0 + 0.4, 1, wall); }
    m.box(x, z, r * 2 + 0.05, r * 2 + 0.05, y0 + 0.4, y0 + 0.435, tint(wall, 1.15));
    dome(m, x, z, r * 0.86, y0 + 0.435, 0.02, tint(wall, 1.08), wall, false);
    return;
  }
  const foot = ridge - 0.3;
  const kind = Math.floor(hash(seed, 132) * 3);
  // Pobitý spodek prorůstá hřebenem.
  m.box(x, z, r * 2, r * 2, foot, ridge + 0.1, tint(BOARDS, 0.85));
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const u = (i - 2) * ((r * 2) / 5);
    m.box(x + u, z + s * r, (r * 2) / 5 - 0.008, 0.012, foot, ridge + 0.1, tint(BOARDS, 0.9 + 0.2 * hash(seed, i, s + 2)));
    m.box(x + s * r, z + u, 0.012, (r * 2) / 5 - 0.008, foot, ridge + 0.1, tint(BOARDS, 0.9 + 0.2 * hash(seed, i, s + 5)));
  }
  m.box(x, z, r * 2 + 0.05, r * 2 + 0.05, ridge + 0.1, ridge + 0.125, tint(TIMBER, 1.2));
  const top = ridge + (kind === 1 ? 0.33 : 0.36);
  if (kind === 1) {
    // Holubník: uzavřený, s řadou vletových otvorů a bidýlek.
    m.box(x, z, r * 1.9, r * 1.9, ridge + 0.125, top, tint(new THREE.Color('#d9cdb2'), 0.98));
    for (const s of [-1, 1]) for (const u of [-0.07, 0, 0.07]) {
      m.box(x + u, z + s * r * 0.95, 0.035, 0.012, ridge + 0.19, ridge + 0.25, DARK);
      m.box(x + s * r * 0.95, z + u, 0.012, 0.035, ridge + 0.19, ridge + 0.25, DARK);
    }
    for (const s of [-1, 1]) { m.box(x, z + s * r * 1.02, r * 1.7, 0.03, ridge + 0.17, ridge + 0.182, TIMBER); m.box(x + s * r * 1.02, z, 0.03, r * 1.7, ridge + 0.17, ridge + 0.182, TIMBER); }
    for (const [i, j] of FOUR) m.box(x + i * r * 0.95, z + j * r * 0.95, 0.03, 0.03, ridge + 0.125, top, TIMBER);
  } else {
    // Otevřená zvonička na čtyřech sloupcích.
    for (const [i, j] of FOUR) m.box(x + i * (r - 0.02), z + j * (r - 0.02), 0.035, 0.035, ridge + 0.125, top, TIMBER);
    for (const s of [-1, 1]) {
      m.box(x, z + s * (r - 0.02), r * 2, 0.025, top - 0.04, top, TIMBER); m.box(x + s * (r - 0.02), z, 0.025, r * 2, top - 0.04, top, TIMBER);
      if (kind === 2) { m.box(x, z + s * (r - 0.02), r * 2, 0.02, ridge + 0.18, ridge + 0.2, TIMBER); m.box(x + s * (r - 0.02), z, 0.02, r * 2, ridge + 0.18, ridge + 0.2, TIMBER); }
    }
    m.box(x, z, r * 2, 0.022, top - 0.06, top - 0.035, TIMBER);
    m.prism(x, z, 8, 0.055, 0.03, top - 0.16, top - 0.09, () => BELL);
    m.prism(x, z, 8, 0.03, 0.012, top - 0.09, top - 0.06, () => BELL);
  }
  const high = kind === 2 ? 0.5 : 0.34;
  tent(m, x, z, r + 0.065, top, high, roof);
  m.box(x, z, 0.014, 0.014, top + high - 0.03, top + high + 0.12, tint(TIMBER, 0.8));
  // Korouhvička.
  m.box(x + 0.035, z, 0.07, 0.008, top + high + 0.07, top + high + 0.11, tint(TIMBER, 0.7));
}

/** Římsa kolem celé věže. */
const course = (m: MeshBuilder, x: number, z: number, half: number, y0: number, y1: number, out: number, c: THREE.Color): void => m.box(x, z, (half + out) * 2, (half + out) * 2, y0, y1, c);


/** Pás obrázků po obvodu: count kousků na každou stranu ve vzdálenosti e od osy. */
function around(count: number, span: number, put: (u: number, side: number, axis: 0 | 1) => void): void {
  for (const side of [-1, 1]) for (const axis of [0, 1] as const) for (let i = 0; i < count; i++) put((count === 1 ? 0 : i / (count - 1) - 0.5) * span, side, axis);
}
/** Kvádr na obvodu věže: u podél strany, e od osy. */
function onSide(m: MeshBuilder, x: number, z: number, u: number, e: number, side: number, axis: 0 | 1, wide: number, deep: number, y0: number, y1: number, c: THREE.Color): void {
  if (axis === 0) m.box(x + u, z + side * e, wide, deep, y0, y1, c); else m.box(x + side * e, z + u, deep, wide, y0, y1, c);
}

/** Vršek a římsy městské věže; half = polovina strany nejvyššího podlaží, joined = kolik podlaží se na které straně dotýká souseda. */
export function cityTower(m: MeshBuilder, plan: HousePlan, p: Part, half: number, wall: THREE.Color, joined: number[]): void {
  const { rule, unit, base } = plan;
  const desert = rule.look === 'desert';
  const [x, z] = [p.tiles[0]![0] + 0.5, p.tiles[0]![1] + 0.5];
  const h = rule.floorHeight;
  const y0 = base + p.n * h;
  const roof = tint(new THREE.Color(rule.roof.colors[Math.floor(hash(unit, 8) * rule.roof.colors.length)]!), 1.05);
  const pale = desert ? tint(wall, 1.22) : tint(STONE, 1.1);
  m.mark(desert ? 'arabska_vez' : 'renesance');
  const roofed = roofedTower(plan);
  if (!roofed) m.mark('plosina');
  // Kde se věž zvedne nad sousedy, obíhá ji úzká římsa.
  if (p.free > 0) course(m, x, z, half, base + p.free * h - 0.016, base + p.free * h + 0.01, 0.014, pale);
  // Zdivo, které sahalo až k sousedovi, končí nad jeho střechou: zakryje ho jen úzký pruh v barvě zdi.
  joined.forEach((k, d) => {
    if (k <= 0 || k >= p.n) return;
    const wide = 0.5 - half;
    onSide(m, x, z, 0, half + wide / 2, d < 2 ? 1 : -1, d % 2 === 0 ? 1 : 0, half * 2, wide, base + k * h - 0.02, base + k * h + 0.003, tint(wall, 1.04));
  });
  // Patra dělí kordonové římsy.
  for (let k = p.free + 1; k < p.n; k++) course(m, x, z, half, base + k * h - 0.03, base + k * h + 0.012, 0.028, pale);
  if (desert) arabCrown(m, x, z, half, y0, h, unit, roofed, roof, wall, pale);
  else italianCrown(m, x, z, half, y0, unit, roofed, roof, wall, pale);
}

/** Islámská věž: pruhované zdivo nejvyššího patra a nad ním kiosk s kupolí, nebo plošina se stupňovitým cimbuřím. */
function arabCrown(m: MeshBuilder, x: number, z: number, half: number, y0: number, h: number, unit: number, roofed: boolean, roof: THREE.Color, wall: THREE.Color, pale: THREE.Color): void {
  // Ablak: střídání světlých a tmavých vrstev kamene.
  for (let i = 0; i < 4; i++) course(m, x, z, half, y0 - h + 0.05 + i * 0.14, y0 - h + 0.12 + i * 0.14, 0.004, i % 2 ? pale : tint(wall, 0.72));
  // Stupňovitá konzolová římsa nahrazuje krápníky.
  for (let i = 0; i < 3; i++) course(m, x, z, half, y0 - 0.075 + i * 0.032, y0 - 0.043 + i * 0.032, 0.02 + i * 0.022, i % 2 ? wall : pale);
  const e = half + 0.04;
  const floor = y0 + 0.021;
  const kind = Math.floor(hash(unit, 135) * 2);
  /** Stupňovité zuby, na nárožích vyšší. */
  const merlons = (): void => {
    around(1, 0, (u, side, axis) => onSide(m, x, z, u, e - 0.025, side, axis, e * 2, 0.05, floor, floor + 0.08, wall));
    around(5, e * 2 - 0.1, (u, side, axis) => { for (const [i, wide] of [0.115, 0.075, 0.035].entries()) onSide(m, x, z, u, e - 0.025, side, axis, wide, 0.05, floor + 0.08 + i * 0.035, floor + 0.115 + i * 0.035, i === 2 ? pale : wall); });
  };
  /** Ažurová balustráda mezi nárožními pilířky s koulí. */
  const balustrade = (): void => {
    for (const [a, b] of [[0, 0.03], [0.12, 0.15]] as const) around(1, 0, (u, side, axis) => onSide(m, x, z, u, e - 0.02, side, axis, e * 2, 0.04, floor + a, floor + b, pale));
    around(8, e * 2 - 0.16, (u, side, axis) => onSide(m, x, z, u, e - 0.02, side, axis, 0.026, 0.026, floor + 0.03, floor + 0.12, wall));
    for (const [i, j] of FOUR) { m.box(x + i * (e - 0.03), z + j * (e - 0.03), 0.075, 0.075, floor, floor + 0.2, wall); m.blob(x + i * (e - 0.03), floor + 0.225, z + j * (e - 0.03), 0.035, 0.035, 0.035, 0, 1, pale, 0); }
  };
  if (!roofed) { if (kind === 0) merlons(); else balustrade(); hatch(m, x - half * 0.36, z - half * 0.36, floor, 0.2); return; }
  if (kind === 0) {
    // Otevřený kiosk s podkovovitými oblouky a kupolí uprostřed ochozu.
    balustrade();
    const r = half * 0.62;
    const [spring, top] = [floor + 0.24, floor + 0.4];
    for (const [i, j] of FOUR) m.box(x + i * (r - 0.03), z + j * (r - 0.03), 0.06, 0.06, floor, top, wall);
    for (const s of [-1, 1]) { archHead(m, x, z + s * (r - 0.03), r * 2 - 0.12, 0.06, spring, top, 0, wall); archHead(m, x + s * (r - 0.03), z, r * 2 - 0.12, 0.06, spring, top, 1, wall); }
    course(m, x, z, r, top, top + 0.035, 0.04, pale);
    dome(m, x, z, r * 0.88, top + 0.035, 0.04, roof, wall);
    return;
  }
  // Osmiboký tambur s okny a vysoká kupole za cimbuřím.
  merlons();
  const r = half * 0.68;
  m.prism(x, z, 8, r, r, floor, floor + 0.3, (i) => tint(wall, i % 2 ? 1.08 : 0.98), Math.PI / 8);
  for (let i = 0; i < 8; i++) { const f = (i / 8) * Math.PI * 2; m.box(x + Math.cos(f) * r * 0.925, z + Math.sin(f) * r * 0.925, 0.02, 0.055, floor + 0.11, floor + 0.24, DARK, f); }
  m.prism(x, z, 8, r * 1.1, r * 1.1, floor + 0.3, floor + 0.33, () => pale, Math.PI / 8);
  dome(m, x, z, r * 0.94, floor + 0.33, 0.02, roof, wall);
}

/** Renesanční vršek: tři podoby se střechou, dvě s plošinou. */
function italianCrown(m: MeshBuilder, x: number, z: number, half: number, y0: number, unit: number, roofed: boolean, roof: THREE.Color, wall: THREE.Color, pale: THREE.Color): void {
  const kind = roofed ? Math.floor(hash(unit, 133) * 3) : hash(unit, 135) < 0.6 ? 1 : 3;
  if (kind === 3) {
    // Terasa s kuželkovou balustrádou a vázami na nárožích.
    hatch(m, x - half * 0.36, z - half * 0.36, y0 + 0.025, 0.2);
    course(m, x, z, half, y0 - 0.06, y0 - 0.02, 0.035, pale);
    course(m, x, z, half, y0 - 0.02, y0 + 0.025, 0.07, pale);
    const e = half + 0.02;
    around(1, 0, (u, side, axis) => { onSide(m, x, z, u, e, side, axis, e * 2, 0.06, y0 + 0.025, y0 + 0.05, pale); onSide(m, x, z, u, e, side, axis, e * 2, 0.06, y0 + 0.165, y0 + 0.195, pale); });
    around(7, e * 2 - 0.17, (u, side, axis) => { const [a, b] = axis === 0 ? [x + u, z + side * e] : [x + side * e, z + u]; m.prism(a, b, 6, 0.012, 0.022, y0 + 0.05, y0 + 0.09, () => pale); m.prism(a, b, 6, 0.022, 0.011, y0 + 0.09, y0 + 0.165, () => pale); });
    for (const [i, j] of FOUR) { m.box(x + i * e, z + j * e, 0.09, 0.09, y0 + 0.025, y0 + 0.215, pale); m.prism(x + i * e, z + j * e, 8, 0.018, 0.04, y0 + 0.215, y0 + 0.28, () => pale); m.blob(x + i * e, y0 + 0.29, z + j * e, 0.036, 0.03, 0.036, 0, 1, pale, 0); }
    return;
  }
  if (kind === 0) {
    // Altána: otevřená lodžie s oblouky pod nízkou stanovou střechou.
    course(m, x, z, half, y0 - 0.05, y0 - 0.015, 0.04, pale);
    course(m, x, z, half, y0 - 0.015, y0 + 0.03, 0.075, pale);
    const [low, spring, top] = [y0 + 0.13, y0 + 0.33, y0 + 0.47];
    const e = half - 0.035;
    for (const s of [-1, 1]) {
      m.box(x, z + s * e, half * 2, 0.055, y0 + 0.03, low, wall);
      m.box(x + s * e, z, 0.055, half * 2, y0 + 0.03, low, wall);
      m.box(x, z + s * e, half * 2 + 0.02, 0.075, low, low + 0.018, pale);
      m.box(x + s * e, z, 0.075, half * 2 + 0.02, low, low + 0.018, pale);
      const bay = (half * 2 - 0.09) / 3;
      for (const i of [-1, 0, 1]) { archHead(m, x + i * bay, z + s * e, bay, 0.06, spring, top, 0, wall); archHead(m, x + s * e, z + i * bay, bay, 0.06, spring, top, 1, wall); }
      for (const i of [-0.5, 0.5]) for (const [cx, cz] of [[x + i * bay, z + s * e], [x + s * e, z + i * bay]] as const) {
        m.prism(cx, cz, 8, 0.021, 0.017, low + 0.018, spring - 0.02, () => pale);
        m.box(cx, cz, 0.06, 0.06, spring - 0.02, spring + 0.004, pale);
      }
    }
    for (const [i, j] of FOUR) m.box(x + i * e, z + j * e, 0.085, 0.085, y0 + 0.03, top, wall);
    course(m, x, z, half, top, top + 0.035, 0.03, pale);
    tent(m, x, z, half + 0.12, top + 0.06, 0.26, roof);
    m.blob(x, top + 0.34, z, 0.03, 0.03, 0.03, 0, 1, GOLD, 0);
    return;
  }
  if (kind === 1) {
    // Florentský ochoz na krakorcích s cimbuřím a užší nástavbou.
    const out = 0.075;
    const n = 6;
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * (half * 2 + 0.06);
      for (const [step, o] of [[0, 0.03], [1, 0.06]] as const) {
        m.box(x + u, z + s * (half + o / 2), 0.04, o, y0 - 0.12 + step * 0.05, y0 - 0.02, pale);
        m.box(x + s * (half + o / 2), z + u, o, 0.04, y0 - 0.12 + step * 0.05, y0 - 0.02, pale);
      }
    }
    course(m, x, z, half, y0 - 0.02, y0 + 0.02, out, pale);
    const e = half + out - 0.03;
    for (const s of [-1, 1]) {
      m.box(x, z + s * e, e * 2 + 0.06, 0.06, y0 + 0.02, y0 + 0.13, wall);
      m.box(x + s * e, z, 0.06, e * 2 + 0.06, y0 + 0.02, y0 + 0.13, wall);
      for (let i = 0; i < 5; i++) {
        const u = (i / 4 - 0.5) * (e * 2 - 0.03);
        m.box(x + u, z + s * e, 0.085, 0.06, y0 + 0.13, y0 + 0.22, wall); m.box(x + s * e, z + u, 0.06, 0.085, y0 + 0.13, y0 + 0.22, wall);
        m.box(x + u, z + s * e, 0.095, 0.07, y0 + 0.22, y0 + 0.235, pale); m.box(x + s * e, z + u, 0.07, 0.095, y0 + 0.22, y0 + 0.235, pale);
      }
    }
    if (!roofed) {
      // Vlaštovčí ocasy: zuby se nahoře rozeklávají. Uprostřed plošiny je jen poklop.
      around(5, e * 2 - 0.03, (u, side, axis) => { for (const v of [-0.03, 0.03]) onSide(m, x, z, u + v, e, side, axis, 0.025, 0.06, y0 + 0.235, y0 + 0.275, wall); });
      hatch(m, x - half * 0.36, z - half * 0.36, y0 + 0.02, 0.2);
      return;
    }
    const r = half * 0.52;
    m.box(x, z, r * 2, r * 2, y0 + 0.02, y0 + 0.42, wall);
    for (const s of [-1, 1]) for (const u of [-0.42, 0.42]) { m.box(x + u * r, z + s * r, r * 0.42, 0.014, y0 + 0.2, y0 + 0.36, DARK); m.box(x + s * r, z + u * r, 0.014, r * 0.42, y0 + 0.2, y0 + 0.36, DARK); }
    course(m, x, z, r, y0 + 0.42, y0 + 0.45, 0.03, pale);
    tent(m, x, z, r + 0.06, y0 + 0.475, 0.2, roof);
    m.box(x, z, 0.012, 0.012, y0 + 0.65, y0 + 0.82, GOLD);
    return;
  }
  // Hlavní římsa na konzolách, plochá stanová střecha a osmiboká lucerna.
  const n = 7;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n - 0.5) * half * 2;
    m.box(x + u, z + s * (half + 0.045), 0.03, 0.09, y0 - 0.075, y0 - 0.02, tint(TIMBER, 1.3)); m.box(x + s * (half + 0.045), z + u, 0.09, 0.03, y0 - 0.075, y0 - 0.02, tint(TIMBER, 1.3));
  }
  course(m, x, z, half, y0 - 0.11, y0 - 0.075, 0.03, pale);
  tent(m, x, z, half + 0.13, y0 + 0.005, 0.27, roof, half * 0.3);
  const y = y0 + 0.27;
  m.prism(x, z, 8, 0.12, 0.12, y - 0.04, y + 0.03, () => pale);
  m.prism(x, z, 8, 0.085, 0.085, y + 0.03, y + 0.2, (i) => (i % 2 ? pale : DARK));
  m.prism(x, z, 8, 0.115, 0.115, y + 0.2, y + 0.225, () => pale);
  for (const [r0, r1, a, b] of [[0.1, 0.085, 0, 0.05], [0.085, 0.045, 0.05, 0.095], [0.045, 0, 0.095, 0.115]] as const) m.prism(x, z, 8, r0, r1, y + 0.225 + a, y + 0.225 + b, (i) => tint(roof, i % 2 ? 1 : 0.9));
  m.box(x, z, 0.012, 0.012, y + 0.33, y + 0.45, GOLD);
}
