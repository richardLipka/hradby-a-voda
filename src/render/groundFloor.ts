import * as THREE from 'three';
import { isMasonry } from '../sim/houses';
import type { HouseMaterialRule, HouseStyleRule } from '../sim/rules';
import { archAt, arched, type ArchShape, bar, block, DARK, FRAME, panel, roomGlass, type Seg, spot, STONE, TIMBER, tint, VARIANTS } from './houseParts';
import { barrel, crate } from './clutterParts';
import { hash, type MeshBuilder, paint, Surface, wood } from './meshBuilder';

/**
 * Rozmanitější přízemí. Dům má jeden hlavní druh oken (nebo zůstane u malých) a na některých čtvercích doplněk:
 * sklepní okénko, lavici, opěrák, výkladní okenici… Všechno se vejde do vlastního čtverce domu, takže nepřekáží v ulici.
 */

/** Světlejší kov, na tmavém skle by se černá mříž ztratila. */
const IRON = new THREE.Color('#8f969d');
/** Hrubé kované železo venkovních mříží. */
const ROUGH = new THREE.Color('#6d7278');
/** Opěráky jsou z kvádrů, i když je dům omítnutý. */
const ASHLAR = paint(new THREE.Color('#aca495'), Surface.Blocks);
const SLATS = wood('#8a6643');
const PALE = wood('#b99467');
const ROPE = new THREE.Color('#c9b083');
const WATER = new THREE.Color('#5f9fc4');
const EARTH = new THREE.Color('#5f4633');
const LEAF = new THREE.Color('#5f8f45');
const BLOOMS = ['#c9405a', '#e8b53c', '#f0ece0'].map((c) => new THREE.Color(c));

export const GROUND_WINDOWS = ['mriz', 'hruba', 'dvojice', 'oblouk', 'late', 'okenice', 'masrabija', 'podkova'] as const;
export type GroundWindow = (typeof GROUND_WINDOWS)[number];
/** nika a pult nahrazují okna čtverce, ostatní stojí vedle nich. */
export const GROUND_EXTRAS = ['nika', 'pult', 'sklep', 'operak', 'lavice', 'polena', 'uvaziste', 'sudy', 'truhlik', 'kolo', 'stolek'] as const;
export type GroundExtra = (typeof GROUND_EXTRAS)[number];
/** Doplňky, které stojí na zemi; na svahu by visely nad ní. Hodnota je jméno pro hráče. */
export const STANDING: Partial<Record<GroundExtra, string>> = { lavice: 'Lavice u zdi', polena: 'Narovnané dříví', uvaziste: 'Úvaziště pro koně', sudy: 'Sudy u zdi', truhlik: 'Květiny u zdi', kolo: 'Opřené kolo', stolek: 'Stolek s lavicí' };
/** Jak je upravená celá zeď přízemí: kvádrová bosáž, barevný nebo prkenný sokl. */
export const GROUND_DRESS = ['bosaz', 'sokl', 'prkna'] as const;
export type GroundDress = (typeof GROUND_DRESS)[number];
export interface GroundLook { window: GroundWindow | null; extra: GroundExtra | null; variant: number }
/** Úpravu zdi má celý dům stejnou, přízemní domky, hrady a kostely jsou bez ní. */
export function groundDress(rule: HouseStyleRule, mat: HouseMaterialRule, floors: number, seed: number): GroundDress | null {
  if (rule.rank === 'church' || rule.rank === 'castle' || floors < 2) return null;
  const r = hash(seed, 147);
  if (!isMasonry(mat)) return r < 0.35 ? 'prkna' : null;
  return rule.look === 'desert' || mat.style === 'mud' ? (r < 0.4 ? 'sokl' : null) : r < 0.3 ? 'bosaz' : r < 0.5 ? 'sokl' : null;
}
/** Obloží zeď přízemí od rohu k rohu; okna a dveře leží nad obkladem. */
export function dressWall(m: MeshBuilder, s: Seg, dress: GroundDress, base: number, h: number, c: THREE.Color, seed: number, desert: boolean, /** Stejné pro celý dům, vybírá barvu soklu. */ house: number): void {
  m.mark(`zed:${dress}`);
  if (dress === 'bosaz') {
    const rows = 5;
    const high = (h - 0.06) / rows;
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? 0.13 : 0;
      const [y0, y1] = [base + r * high + 0.008, base + (r + 1) * high - 0.004];
      for (let u = -shift; u < s.len; u += 0.26) { const [a, b] = [Math.max(0, u + 0.006), Math.min(s.len, u + 0.254)]; if (b - a > 0.03) panel(m, s, a, b, y0, y1, 0.007, tint(c, 0.98 + 0.12 * hash(seed, r, Math.round(u * 100), 148))); }
    }
    block(m, s, 0, s.len, 0, 0.02, base + h - 0.05, base + h - 0.02, tint(STONE, 1.04));
  } else if (dress === 'sokl') {
    const paints = desert ? ['#3f7f9a', '#b8683f', '#5b8a63'] : ['#8c6a52', '#6f7d86', '#a0564a', '#7c8660'];
    const color = new THREE.Color(paints[Math.floor(hash(house, 149) * paints.length)]!);
    panel(m, s, 0, s.len, base, base + 0.15, 0.006, color);
    panel(m, s, 0, s.len, base + 0.15, base + 0.162, 0.007, tint(color, 1.45));
  } else {
    const n = Math.max(2, Math.round(s.len / 0.075));
    for (let i = 0; i < n; i++) panel(m, s, (i * s.len) / n + 0.003, ((i + 1) * s.len) / n - 0.003, base, base + 0.145, 0.007, tint(SLATS, 0.8 + 0.3 * hash(seed, i, 150)));
    block(m, s, 0, s.len, 0, 0.016, base + 0.145, base + 0.165, TIMBER);
  }
}

/** Co je na jednom čtverci přízemí. Okno má celý dům stejné, doplněk se střídá. */
export function groundLook(rule: HouseStyleRule, mat: HouseMaterialRule, floors: number, seed: number, x: number, y: number, d: number): GroundLook {
  const none = { window: null, extra: null, variant: 0 };
  if (rule.rank === 'church') return none;
  const [masonry, desert] = [isMasonry(mat), rule.look === 'desert'];
  const castle = rule.rank === 'castle';
  const pick = <T,>(list: readonly T[], ...key: number[]): T => list[Math.floor(hash(seed, ...key) * list.length)]!;
  const windows: readonly (GroundWindow | null)[] = desert
    ? castle ? [null, null, 'podkova', 'hruba'] : masonry ? ['masrabija', 'masrabija', 'podkova', 'hruba', null] : ['masrabija', 'masrabija', 'podkova', null]
    : castle ? [null, null, 'mriz', 'hruba']
      : masonry ? ['mriz', 'mriz', 'hruba', 'hruba', 'dvojice', 'oblouk', 'oblouk', null] : ['late', 'okenice', null];
  const extras: readonly GroundExtra[] = desert
    ? castle ? ['operak', 'uvaziste'] : masonry ? ['nika', 'lavice', 'lavice', 'operak', 'uvaziste', 'truhlik', 'stolek'] : ['lavice', 'lavice', 'polena', 'uvaziste', 'sudy']
    : castle ? ['operak', 'sklep', 'uvaziste', 'uvaziste', 'sudy']
      : rule.rank === 'village' ? ['lavice', 'lavice', 'polena', 'uvaziste', 'sudy', 'truhlik', 'kolo', ...(masonry ? ['operak' as const] : [])]
        : masonry ? ['nika', 'pult', 'sklep', 'sklep', 'operak', 'lavice', 'lavice', 'uvaziste', 'sudy', 'truhlik', 'stolek'] : ['pult', 'lavice', 'lavice', 'polena', 'uvaziste', 'sudy', 'truhlik', 'stolek'];
  // Přízemní dům má už teď pořádná okna, zůstanou mu.
  return {
    window: floors > 1 ? pick(windows, 141) : null,
    extra: hash(seed, x, y, d, 142) < (castle ? 0.32 : 0.55) ? pick(extras, x, y, d, 143) : null,
    variant: Math.floor(hash(seed, 144) * VARIANTS),
  };
}

/** Mříž v obdélníku: 0 čtvercová, 1 kosá, 2 koš vysazený před zeď. */
function grille(m: MeshBuilder, s: Seg, u0: number, u1: number, y0: number, y1: number, v: number, c = IRON): void {
  const [w, h] = [u1 - u0, y1 - y0];
  const off = v === 2 ? 0.052 : 0.03;
  if (v === 1) {
    const [n, k] = [Math.max(2, Math.round(w / 0.07)), Math.max(2, Math.round(h / 0.07))];
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const [p, q, lo, hi] = [u0 + (w * i) / n, u0 + (w * (i + 1)) / n, y0 + (h * j) / k, y0 + (h * (j + 1)) / k];
      bar(m, s, [p, lo], [q, hi], 0.0042, off, c);
      bar(m, s, [p, hi], [q, lo], 0.0042, off, c);
    }
    return;
  }
  const n = Math.max(3, Math.round(w / 0.05));
  for (let i = v === 2 ? 0 : 1; i <= (v === 2 ? n : n - 1); i++) { const u = u0 + (w * i) / n; block(m, s, u - 0.0045, u + 0.0045, off - 0.006, off, y0, y1, c); }
  const rows = Math.max(2, Math.round(h / 0.09));
  for (let i = v === 2 ? 0 : 1; i <= (v === 2 ? rows : rows - 1); i++) {
    const y = y0 + (h * i) / rows;
    block(m, s, u0 - 0.003, u1 + 0.003, off - 0.004, off + 0.002, y - 0.0045, y + 0.0045, c);
    // Koš drží na zdi příčkami po stranách.
    if (v === 2) for (const u of [u0, u1]) block(m, s, u - 0.003, u + 0.003, 0, off, y - 0.0035, y + 0.0035, c);
  }
}

/** Hrubá mříž před lícem zdi: rovné silné pruty přesahují okno a jejich konce jsou zapuštěné do kamene. */
function roughGrille(m: MeshBuilder, s: Seg, u0: number, u1: number, y0: number, y1: number, cols: number, rows: number): void {
  const [r, over, near, far] = [0.0075, 0.034, 0.038, 0.053];
  for (let i = 0; i < rows; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / rows;
    block(m, s, u0 - over, u1 + over, near - 0.013, near, y - r, y + r, ROUGH);
    for (const u of [u0 - over, u1 + over - 2 * r]) block(m, s, u, u + 2 * r, 0, near, y - r, y + r, ROUGH);
  }
  for (let i = 0; i < cols; i++) {
    const u = u0 + ((u1 - u0) * (i + 0.5)) / cols;
    block(m, s, u - r, u + r, near, far, y0 - over, y1 + over, ROUGH);
    for (const y of [y0 - over, y1 + over - 2 * r]) block(m, s, u - r, u + r, 0, near, y, y + 2 * r, ROUGH);
  }
}

/** Mříž pod obloukem: svislé pruty až ke klenbě a dvě příčky. */
function archGrille(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, spring: number, shape: ArchShape, v: number): void {
  const n = v === 1 ? 4 : 5;
  for (let i = 1; i < n; i++) { const t = (2 * i) / n - 1; panel(m, s, u + (t * w) / 2 - 0.0045, u + (t * w) / 2 + 0.0045, lo, spring + archAt(shape, t) * w - 0.004, 0.03, IRON); }
  for (const y of v === 2 ? [lo + (spring - lo) * 0.5, spring] : [lo + (spring - lo) / 3, lo + ((spring - lo) * 2) / 3, spring]) panel(m, s, u - w / 2, u + w / 2, y - 0.0045, y + 0.0045, 0.031, IRON);
}

const sill = (m: MeshBuilder, s: Seg, u: number, w: number, y: number, c: THREE.Color): void => block(m, s, u - w / 2 - 0.035, u + w / 2 + 0.035, 0, 0.034, y - 0.04, y - 0.018, c);

/** Šířka okna, podle které se pozná, jestli se na zeď vejde. */
const WIDE: Record<GroundWindow, number> = { mriz: 0.29, hruba: 0.35, dvojice: 0.21, oblouk: 0.33, late: 0.3, okenice: 0.4, masrabija: 0.3, podkova: 0.3 };

export function groundWindow(m: MeshBuilder, s: Seg, kind: GroundWindow, v: number, u: number, y0: number, shutter: THREE.Color, solid: boolean): void {
  m.mark(`okno:${kind}`);
  const lo = y0 + 0.17;
  const glass = roomGlass(s, lo);
  switch (kind) {
    case 'mriz': case 'dvojice': {
      const [w, hi] = [kind === 'mriz' ? 0.23 : 0.15, lo + (kind === 'mriz' ? 0.27 : 0.23)];
      panel(m, s, u - w / 2 - 0.024, u + w / 2 + 0.024, lo - 0.02, hi + 0.024, 0.016, STONE);
      panel(m, s, u - w / 2, u + w / 2, lo, hi, 0.02, glass);
      grille(m, s, u - w / 2, u + w / 2, lo, hi, v);
      sill(m, s, u, w, lo, STONE);
      if (kind === 'mriz') block(m, s, u - w / 2 - 0.03, u + w / 2 + 0.03, 0, 0.026, hi + 0.022, hi + 0.045, STONE);
      return;
    }
    case 'hruba': {
      // Holý otvor v kameni bez římsy: skoro čtvercový, vysoký, nebo nízký a široký.
      const [w, h, cols, rows] = ([[0.23, 0.24, 4, 3], [0.18, 0.28, 3, 4], [0.27, 0.18, 5, 2]] as const)[v]!;
      const y = lo + (v === 2 ? 0.05 : 0);
      panel(m, s, u - w / 2 - 0.02, u + w / 2 + 0.02, y - 0.02, y + h + 0.02, 0.012, STONE);
      panel(m, s, u - w / 2, u + w / 2, y, y + h, 0.016, glass);
      roughGrille(m, s, u - w / 2, u + w / 2, y, y + h, cols, rows);
      return;
    }
    case 'oblouk': {
      const [w, spring] = [0.27, lo + 0.15];
      arched(m, s, u, w + 0.05, lo - 0.02, spring, 0.016, STONE);
      arched(m, s, u, w, lo, spring, 0.02, glass);
      archGrille(m, s, u, w, lo, spring, 'round', v);
      sill(m, s, u, w, lo, STONE);
      if (v > 0) block(m, s, u - 0.018, u + 0.018, 0, 0.034, spring + w / 2 - 0.004, spring + w / 2 + 0.045, tint(STONE, 1.08));
      return;
    }
    case 'podkova': {
      const [w, spring] = [0.22, lo + 0.12];
      arched(m, s, u, w + 0.045, lo - 0.02, spring, 0.016, tint(STONE, 1.1), 'horseshoe');
      arched(m, s, u, w, lo, spring, 0.02, glass, 'horseshoe');
      archGrille(m, s, u, w, lo, spring, 'horseshoe', v);
      sill(m, s, u, w, lo, tint(STONE, 1.1));
      return;
    }
    case 'late': {
      // Široké okno s dřevěnými latěmi: svisle, křížem, nebo nahusto.
      const [w, hi] = [0.24, lo + 0.23];
      panel(m, s, u - w / 2 - 0.022, u + w / 2 + 0.022, lo - 0.022, hi + 0.022, 0.016, TIMBER);
      panel(m, s, u - w / 2, u + w / 2, lo, hi, 0.02, glass);
      if (v === 1) grille(m, s, u - w / 2, u + w / 2, lo, hi, 1, SLATS);
      else {
        const n = v === 2 ? 8 : 5;
        for (let i = 0; i < n; i++) { const p = u - w / 2 + (w * (i + 0.5)) / n; block(m, s, p - 0.006, p + 0.006, 0.02, 0.032, lo, hi, SLATS); }
        block(m, s, u - w / 2, u + w / 2, 0.024, 0.038, (lo + hi) / 2 - 0.007, (lo + hi) / 2 + 0.007, SLATS);
      }
      sill(m, s, u, w, lo, TIMBER);
      return;
    }
    case 'okenice': {
      // Široké trojdílné okno mezi velkými prkennými okenicemi.
      const [w, hi] = [0.22, lo + 0.23];
      panel(m, s, u - w / 2 - 0.016, u + w / 2 + 0.016, lo - 0.02, hi + 0.018, 0.016, solid ? STONE : TIMBER);
      panel(m, s, u - w / 2, u + w / 2, lo, hi, 0.02, glass);
      for (const x of [-w / 6, w / 6]) panel(m, s, u + x - 0.005, u + x + 0.005, lo, hi, 0.024, FRAME);
      panel(m, s, u - w / 2, u + w / 2, lo + 0.14, lo + 0.15, 0.024, FRAME);
      for (const side of [-1, 1]) {
        const [p, q] = side < 0 ? [u - w / 2 - 0.1, u - w / 2 - 0.02] : [u + w / 2 + 0.02, u + w / 2 + 0.1];
        block(m, s, p, q, 0, 0.022, lo - 0.01, hi + 0.01, shutter);
        const dark = tint(shutter, 0.68);
        if (v !== 1) for (const y of [lo + 0.03, hi - 0.03]) panel(m, s, p, q, y - 0.008, y + 0.008, 0.026, dark);
        if (v > 0) bar(m, s, side < 0 ? [p + 0.008, lo + 0.03] : [q - 0.008, lo + 0.03], side < 0 ? [q - 0.008, hi - 0.03] : [p + 0.008, hi - 0.03], 0.007, 0.0255, dark);
      }
      sill(m, s, u, w, lo, TIMBER);
      return;
    }
    default: {
      // Mašrabíja: vysazená skříňka z řezaného dřeva na konzolách.
      const [w, hi, deep] = [0.25, lo + 0.25, 0.075];
      block(m, s, u - w / 2, u + w / 2, 0, deep, lo - 0.02, hi + 0.02, SLATS);
      panel(m, s, u - w / 2 + 0.02, u + w / 2 - 0.02, lo + 0.01, hi - 0.01, deep + 0.003, glass);
      const [p, q, a, b] = [u - w / 2 + 0.02, u + w / 2 - 0.02, lo + 0.01, hi - 0.01];
      const [n, k] = v === 1 ? [4, 5] : v === 2 ? [8, 4] : [6, 6];
      if (v === 1) for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
        const [x0, x1, z0, z1] = [p + ((q - p) * i) / n, p + ((q - p) * (i + 1)) / n, a + ((b - a) * j) / k, a + ((b - a) * (j + 1)) / k];
        bar(m, s, [x0, z0], [x1, z1], 0.005, deep + 0.008, PALE);
        bar(m, s, [x0, z1], [x1, z0], 0.005, deep + 0.008, PALE);
      } else {
        for (let i = 1; i < n; i++) { const x = p + ((q - p) * i) / n; panel(m, s, x - 0.005, x + 0.005, a, b, deep + 0.007, PALE); }
        for (let j = 1; j < k; j++) { const y = a + ((b - a) * j) / k; panel(m, s, p, q, y - 0.005, y + 0.005, deep + 0.008, PALE); }
      }
      block(m, s, u - w / 2 - 0.02, u + w / 2 + 0.02, 0, deep + 0.02, hi + 0.02, hi + 0.04, TIMBER);
      for (const x of [-0.08, 0.08]) block(m, s, u + x - 0.012, u + x + 0.012, 0, deep * 0.7, lo - 0.06, lo - 0.02, TIMBER);
    }
  }
}

/** Zkosený opěrák od země do tří čtvrtin podlaží. */
function buttress(m: MeshBuilder, s: Seg, u: number, low: number, top: number, c: THREE.Color): void {
  const [w, deep] = [0.085, 0.115];
  const at = (x: number, y: number, o: number) => spot(s, u + x, y, o);
  m.quad(at(-w, low, deep), at(w, low, deep), at(w, top - 0.1, 0.05), at(-w, top - 0.1, 0.05), c);
  m.quad(at(-w, top - 0.1, 0.05), at(w, top - 0.1, 0.05), at(w, top, 0), at(-w, top, 0), tint(STONE, 1.02));
  for (const k of [-1, 1]) {
    const [a, b, d, e, f] = [at(k * w, low, 0), at(k * w, low, deep), at(k * w, top - 0.1, 0.05), at(k * w, top, 0), at(k * w, top - 0.1, 0)];
    if (k > 0) { m.quad(b, a, f, d, c); m.tri(d, f, e, c); } else { m.quad(a, b, d, f, c); m.tri(f, d, e, c); }
  }
}

export interface GroundOptions {
  rule: HouseStyleRule; mat: HouseMaterialRule; look: GroundLook; color: THREE.Color; shutter: THREE.Color;
  /** Podlaha, výška podlaží a pata zdi. */
  base: number; h: number; low: number; seed: number;
  /** Kde smí být okno: střed zdi, nebo nic (dlouhá zeď u nároží). */
  center: number | null;
  /** Nestojí před zdí arkáda, podloubí ani voda? */
  open: boolean;
}
/** Vymodeluje čtverec přízemí. Vrátí false, když mají zůstat obyčejná okna. */
export function groundWall(m: MeshBuilder, s: Seg, o: GroundOptions): boolean {
  const { look, base, h, center } = o;
  if (center === null || s.len < 0.5) return false;
  const solid = isMasonry(o.mat);
  const v = look.variant;
  const fits = (u: number, w: number): boolean => u - w / 2 > 0.03 && u + w / 2 < s.len - 0.03;
  /** Na svahu by lavice i polena visely vysoko nad zemí. */
  const flat = o.open && base - o.low < 0.32;
  let { extra } = look;
  if (extra && STANDING[extra] && !flat) extra = null;
  if ((extra === 'operak' || extra === 'pult') && !o.open) extra = null;
  if (extra && !fits(center, 0.36)) extra = null;
  if (extra) m.mark(`prizemi:${extra}`);
  if (extra && STANDING[extra]) m.trims.push({ x: s.x, y: s.y, d: s.d, h: o.low + 0.27, name: STANDING[extra]! });
  /** Druh kusu na čtverci; okna má dům stejná, lavice a úvaziště ne. */
  const own = Math.floor(hash(o.seed, 151) * 3);

  if (extra === 'nika') {
    // Slepý oblouk s malým zamřížovaným oknem uvnitř.
    const desert = o.rule.look === 'desert';
    const shape: ArchShape = desert ? 'keel' : v === 1 ? 'pointed' : 'round';
    const spring = base + h - (shape === 'round' ? 0.27 : 0.36);
    arched(m, s, center, 0.35, base + 0.05, spring, 0.012, STONE, shape);
    arched(m, s, center, 0.29, base + 0.05, spring, 0.016, tint(o.color, 0.86), shape);
    panel(m, s, center - 0.065, center + 0.065, base + 0.19, base + 0.33, 0.018, STONE);
    panel(m, s, center - 0.048, center + 0.048, base + 0.205, base + 0.315, 0.022, roomGlass(s, base));
    grille(m, s, center - 0.048, center + 0.048, base + 0.205, base + 0.315, v === 1 ? 1 : 0);
    return true;
  }
  if (extra === 'pult') {
    // Kupecké okno: spodní okenice sklopená jako pult, horní vyklopená jako stříška.
    const [lo, hi, w] = [base + 0.19, base + 0.42, 0.14];
    panel(m, s, center - w - 0.02, center + w + 0.02, lo - 0.02, hi + 0.02, 0.014, solid ? STONE : TIMBER);
    panel(m, s, center - w, center + w, lo, hi, 0.018, DARK);
    block(m, s, center - w, center + w, 0, 0.12, lo - 0.014, lo, SLATS);
    for (const k of [-1, 1]) bar(m, shiftOut(s, 0.1), [center + k * (w - 0.02) - 0.004, lo - 0.014], [center + k * (w - 0.05), lo - 0.09], 0.006, 0, TIMBER);
    const [a, b, c, d] = [spot(s, center - w, hi, 0.016), spot(s, center + w, hi, 0.016), spot(s, center + w, hi + 0.03, 0.13), spot(s, center - w, hi + 0.03, 0.13)];
    m.quad(a, b, c, d, tint(SLATS, 0.8));
    m.quad(d, c, b, a, SLATS);
    for (const k of [-1, 1]) m.branch(spot(s, center + k * (w - 0.01), lo, 0.112), spot(s, center + k * (w - 0.01), hi + 0.024, 0.112), 0.005, 0.005, TIMBER, 4);
    // Pár věcí na prodej.
    for (let i = 0; i < 4; i++) { const u = center - w + 0.04 + i * 0.066; block(m, s, u - 0.018, u + 0.018, 0.04, 0.085, lo, lo + 0.02 + 0.025 * hash(o.seed, i, 145), i % 2 ? PALE : tint(o.shutter, 1.15)); }
    return true;
  }
  if (extra === 'sklep') {
    // Klenuté okénko do sklepa těsně nad podezdívkou.
    arched(m, s, center, 0.17, base + 0.045, base + 0.075, 0.014, STONE);
    arched(m, s, center, 0.13, base + 0.055, base + 0.075, 0.018, DARK);
    for (const k of [-0.035, 0, 0.035]) panel(m, s, center + k - 0.003, center + k + 0.003, base + 0.055, base + 0.075 + archAt('round', k / 0.065) * 0.13, 0.024, IRON);
  } else if (extra === 'operak') buttress(m, s, center, o.low, base + h * 0.78, o.mat.style === 'mud' ? o.color : ASHLAR);
  else if (extra === 'lavice') {
    const c = solid || o.rule.look === 'desert' ? STONE : SLATS;
    // Třetina lavic má opěradlo z prken nebo polštáře.
    if (own === 1) for (const y of [0.15, 0.19]) block(m, s, center - 0.22, center + 0.22, 0.004, 0.022, base + y, base + y + 0.028, c === STONE ? PALE : SLATS);
    if (own === 2) for (const k of [-0.11, 0.11]) block(m, s, center + k - 0.07, center + k + 0.07, 0.02, 0.09, base + 0.108, base + 0.122, tint(o.shutter, 1.25));
    if (c === STONE) block(m, s, center - 0.22, center + 0.22, 0, 0.085, o.low, base + 0.1, tint(STONE, 0.95));
    else for (const k of [-0.17, 0.17]) block(m, s, center + k - 0.012, center + k + 0.012, 0.01, 0.075, o.low, base + 0.088, TIMBER);
    block(m, s, center - 0.23, center + 0.23, 0, 0.095, base + 0.088, base + 0.108, c);
  } else if (extra === 'polena') {
    // Narovnané dříví; konce polen míří ven.
    const ground = o.low + 0.15;
    for (let r = 0; r < 4; r++) for (let i = 0; i < 8 - r; i++) {
      const u = center - 0.18 + r * 0.024 + i * 0.048;
      m.branch(spot(s, u, ground + 0.022 + r * 0.042, 0.004), spot(s, u, ground + 0.022 + r * 0.042, 0.085 + 0.012 * hash(o.seed, r, i)), 0.023, 0.023, tint(PALE, 0.86 + 0.24 * hash(o.seed, i, r, 146)), 6, true);
    }
  }

  else if (extra === 'uvaziste') hitch(m, s, center, o.low + 0.15, own, o.seed);
  else if (extra === 'sudy') {
    const ground = o.low + 0.15;
    const at = (u: number, off: number): [number, number] => { const p = spot(s, u, 0, off); return [p[0], p[2]]; };
    barrel(m, ...at(center - 0.13, 0.07), ground, 0.055, 0.15);
    if (own !== 1) barrel(m, ...at(center - 0.01, 0.066), ground, 0.05, 0.13);
    if (own !== 0) crate(m, ...at(center + 0.12, 0.066), ground, 0.11, 0.1, s.d % 2 === 0 ? 0 : Math.PI / 2);
    if (own === 2) barrel(m, ...at(center - 0.07, 0.064), ground + 0.14, 0.042, 0.11);
  } else if (extra === 'truhlik') {
    // Květiny v truhlíku, nebo růže vyvázaná na laťkách.
    const ground = o.low + 0.15;
    block(m, s, center - 0.17, center + 0.17, 0.008, 0.09, ground, ground + 0.07, solid ? tint(STONE, 0.95) : SLATS);
    block(m, s, center - 0.155, center + 0.155, 0.02, 0.078, ground + 0.07, ground + 0.074, EARTH);
    const high = own === 0 ? 0.34 : 0.06;
    if (own === 0) { for (const k of [-0.1, 0, 0.1]) bar(m, s, [center + k * 0.4, ground + 0.07], [center + k * 1.3, ground + 0.4], 0.004, 0.012, TIMBER); }
    for (let i = 0; i < (own === 0 ? 16 : 9); i++) {
      const [u, y] = [center + (hash(o.seed, i, 152) - 0.5) * 0.28, ground + 0.09 + hash(o.seed, i, 153) * high];
      const p = spot(s, u, y, own === 0 ? 0.022 : 0.03 + 0.04 * hash(o.seed, i, 154));
      m.blob(p[0], p[1], p[2], 0.024, 0.022, 0.018, 0.2, i, LEAF, 0);
      const q = spot(s, u, y + 0.014, own === 0 ? 0.042 : 0.068);
      if (i % 2 === 0) m.blob(q[0], q[1], q[2], 0.011, 0.011, 0.011, 0, i, BLOOMS[(o.seed + own) % 3]!, 0);
    }
  } else if (extra === 'kolo') {
    // Kolo od vozu opřené o zeď a pár hrábí vedle něj.
    const [u, r] = [center - 0.05, 0.125];
    const y = o.low + 0.15 + r;
    const at = (f: number, q: number): ReturnType<typeof spot> => spot(s, u + Math.cos(f) * q, y + Math.sin(f) * q, 0.05 - Math.sin(f) * q * 0.28);
    for (let i = 0; i < 12; i++) { const [f, g] = [(i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2]; m.branch(at(f, r), at(g, r), 0.011, 0.011, TIMBER, 4); if (i % 2 === 0) m.branch(at(0, 0), at(f, r), 0.006, 0.006, SLATS, 3); }
    m.branch(at(Math.PI / 2, 0.02), at(-Math.PI / 2, 0.02), 0.024, 0.024, TIMBER, 6, true);
    m.branch(spot(s, center + 0.15, o.low + 0.15, 0.08), spot(s, center + 0.13, base + 0.38, 0.012), 0.006, 0.006, SLATS, 4);
    m.branch(spot(s, center + 0.09, base + 0.38, 0.014), spot(s, center + 0.17, base + 0.38, 0.014), 0.006, 0.006, TIMBER, 4);
  } else if (extra === 'stolek') {
    const ground = o.low + 0.15;
    block(m, s, center - 0.24, center + 0.02, 0, 0.07, ground + 0.075, ground + 0.092, SLATS);
    for (const k of [-0.22, 0]) block(m, s, center + k - 0.01, center + k + 0.01, 0.01, 0.06, ground, ground + 0.075, TIMBER);
    const p = spot(s, center + 0.13, 0, 0.066);
    m.prism(p[0], p[2], 6, 0.014, 0.014, ground, ground + 0.13, () => TIMBER);
    m.prism(p[0], p[2], 8, 0.066, 0.066, ground + 0.13, ground + 0.145, () => SLATS);
    for (const [k, off] of [[0.1, 0.05], [0.155, 0.08]] as const) { const q = spot(s, center + k, 0, off); m.prism(q[0], q[2], 6, 0.012, 0.01, ground + 0.145, ground + 0.175, () => tint(STONE, 0.9)); }
  }

  if (!look.window) return extra === 'operak';
  // Opěrák stojí uprostřed, okna se rozestoupí do dvojice, nebo tu žádné není.
  const kind = extra === 'operak' && look.window !== 'dvojice' && solid && o.rule.look !== 'desert' ? 'dvojice' : look.window;
  if (extra === 'operak' && kind !== 'dvojice') return true;
  let made = false;
  for (const u of kind === 'dvojice' && Math.abs(center - s.mid) < 1e-6 ? [s.mid - 0.25, s.mid + 0.25] : [center]) if (fits(u, WIDE[kind])) { groundWindow(m, s, kind, v, u, base, o.shutter, solid); made = true; }
  return made;
}

/** Úvaziště pro koně: břevno na sloupcích s korýtkem, železné kruhy v kamenných patkách, nebo sloupek s uvázaným provazem. */
function hitch(m: MeshBuilder, s: Seg, u: number, ground: number, kind: number, seed: number): void {
  const ring = (v: number, y: number, off: number): void => { const at = (f: number): ReturnType<typeof spot> => spot(s, v + Math.cos(f) * 0.021, y - 0.021 + Math.sin(f) * 0.021, off); for (let i = 0; i < 7; i++) m.branch(at((i / 7) * Math.PI * 2), at(((i + 1) / 7) * Math.PI * 2), 0.0045, 0.0045, IRON, 3); };
  if (kind === 1) {
    for (const k of [-0.15, 0.15]) { block(m, s, u + k - 0.03, u + k + 0.03, 0, 0.022, ground + 0.24, ground + 0.3, STONE); ring(u + k, ground + 0.27, 0.032); }
    // Kámen, ze kterého se nasedá.
    block(m, s, u - 0.07, u + 0.07, 0.01, 0.125, ground - 0.1, ground + 0.06, tint(STONE, 0.95));
    block(m, s, u - 0.07, u, 0.01, 0.125, ground + 0.06, ground + 0.11, STONE);
    return;
  }
  const posts = kind === 0 ? [-0.2, 0.2] : [-0.2, 0, 0.2];
  for (const k of posts) { block(m, s, u + k - 0.014, u + k + 0.014, 0.088, 0.116, ground - 0.1, ground + 0.27, TIMBER); }
  m.branch(spot(s, u - 0.26, ground + 0.255, 0.102), spot(s, u + 0.26, ground + 0.255, 0.102), 0.014, 0.014, SLATS, 6, true);
  if (kind === 0) {
    // Korýtko s vodou pod břevnem.
    block(m, s, u - 0.15, u + 0.15, 0.012, 0.078, ground, ground + 0.085, SLATS);
    block(m, s, u - 0.138, u + 0.138, 0.022, 0.068, ground + 0.085, ground + 0.087, WATER);
  }
  const v = u - 0.1 + 0.2 * hash(seed, 155);
  m.branch(spot(s, v, ground + 0.27, 0.118), spot(s, v + 0.02, ground + 0.12, 0.122), 0.005, 0.005, ROPE, 3);
  m.branch(spot(s, v + 0.03, ground + 0.27, 0.118), spot(s, v + 0.02, ground + 0.12, 0.122), 0.005, 0.005, ROPE, 3);
}

/** Týž kus zdi posunutý před líc. */
const shiftOut = (s: Seg, off: number): Seg => { const p = spot(s, 0, 0, off); return { ...s, a: [p[0], p[2]] }; };
