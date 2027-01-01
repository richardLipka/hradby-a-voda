import { MAX_LEVEL, MIN_LEVEL } from './constants';
import { hash } from './hash';
import { fbm, noise, type Point, smooth } from './landscape';

/**
 * Velké tvary krajiny na jeden tah: hora, štíty, údolí, kaňon a další. Pracuje jen s body v rovině a jejich úrovněmi,
 * takže tentýž tvar vznikne na čtvercové mapě i na křivé síti. Nic nemění, jen spočítá nové úrovně pro náhled i pro provedení.
 */
export type MassifKind = 'mountain' | 'alps' | 'ridge' | 'volcano' | 'mesa' | 'hills' | 'valley' | 'canyon' | 'cliff';
export interface Massif {
  kind: MassifKind;
  /** Poloměr základny, u podlouhlých tvarů půl šířky. */ radius: number;
  /** Výška nebo hloubka v úrovních. */ height: number;
  /** 0 = pravidelný tvar, 1 = hodně rozeklaný. */ noise: number;
  seed: number;
  /** Na srázech holá skála. */ rock: boolean;
}
export interface MassifInfo {
  name: string; hint: string;
  /** Kreslí se tahem od začátku ke konci; ostatní se kladou kliknutím a tah jim určí základnu. */ line: boolean;
  /** Hloubí, nezvedá. */ dig?: boolean;
  /** Popisek poloměru. */ base: string;
  /** Výchozí rozměry. */ radius: number; height: number;
}
export const MASSIFS: Record<MassifKind, MassifInfo> = {
  mountain: { name: 'Hora', hint: 'Jedna hora s nepravidelnou patou a žebry.', line: false, base: 'Poloměr základny', radius: 9, height: 9 },
  alps: { name: 'Štíty', hint: 'Řada ostrých štítů spojených hřebenem, každý jinak vysoký.', line: true, base: 'Půl šířky pohoří', radius: 7, height: 11 },
  ridge: { name: 'Hřbet', hint: 'Dlouhý hřbet, který se vlní a na koncích klesá.', line: true, base: 'Půl šířky hřbetu', radius: 5, height: 6 },
  volcano: { name: 'Sopka', hint: 'Kužel s kráterem. Nástrojem Jezero ho napustíš.', line: false, base: 'Poloměr základny', radius: 10, height: 10 },
  mesa: { name: 'Stolová hora', hint: 'Rovná plošina se strmými stěnami, dobré místo pro hrad.', line: false, base: 'Poloměr základny', radius: 7, height: 6 },
  hills: { name: 'Pahorky', hint: 'Shluk oblých kopců na zvolené ploše.', line: false, base: 'Poloměr plochy', radius: 12, height: 4 },
  valley: { name: 'Údolí', hint: 'Široké údolí s plochým dnem. Dno klesá k nižšímu konci, takže jím voda odteče.', line: true, dig: true, base: 'Půl šířky údolí', radius: 7, height: 4 },
  canyon: { name: 'Kaňon', hint: 'Úzká klikatá rokle se stupňovitými stěnami. Dno klesá k nižšímu konci.', line: true, dig: true, base: 'Půl šířky kaňonu', radius: 4, height: 7 },
  cliff: { name: 'Sráz', hint: 'Kolmý zlom krajiny. Vyšší strana je vlevo od směru tahu a pozvolna klesá do okolí.', line: true, base: 'Délka zadního svahu', radius: 9, height: 6 },
};
export const MASSIF_RADIUS = [2, 24] as const;
export const massifOf = (kind: MassifKind, old?: Massif): Massif => ({ noise: 0.5, seed: 1, rock: true, ...old, kind, radius: MASSIFS[kind].radius, height: MASSIFS[kind].height });

const clamp = (l: number): number => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(l)));
const unit = (t: number): number => Math.min(1, Math.max(0, t));
/** Od téhle úrovně se příliš vysoké hory stlačují, aby jim strop mapy neuřízl vršek do roviny. */
const KNEE = 10;
/** Kratší tah je jen kliknutí. */
const CLICK = 1.5;

/** Poloměr podle tahu: kdo táhne od středu, kreslí základnu. */
export function massifSize(m: Massif, a: Point, b: Point): Massif {
  const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return MASSIFS[m.kind].line || far < CLICK ? m : { ...m, radius: Math.min(MASSIF_RADIUS[1], Math.max(MASSIF_RADIUS[0], Math.round(far))) };
}

/** Osa podlouhlého tvaru, mírně zvlněná. */
function axis(m: Massif, a: Point, b: Point): { points: Point[]; length: number } {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dz);
  const n = Math.max(2, Math.ceil(length / 1.2));
  const sway = m.noise * Math.min(m.radius * (m.kind === 'canyon' ? 0.9 : m.kind === 'cliff' ? 0.3 : 0.5), length * 0.18);
  const wave = Math.max(4, m.radius * 1.6);
  const points = Array.from({ length: n + 1 }, (_, i): Point => {
    const t = i / n;
    const off = sway * 1.6 * noise((t * length) / wave, 3.7, m.seed + 11) * smooth(Math.min(t, 1 - t) * 5);
    return [a[0] + dx * t - (dz / length) * off, a[1] + dz * t + (dx / length) * off];
  });
  return { points, length };
}
/** Nejbližší místo osy: vzdálenost, díl délky a strana (kladná vlevo). */
function beside(points: readonly Point[], x: number, z: number): { d: number; t: number; side: number } {
  let best = { d: Infinity, t: 0, side: 0 };
  for (let i = 0; i + 1 < points.length; i++) {
    const [[ax, az], [bx, bz]] = [points[i]!, points[i + 1]!];
    const [dx, dz] = [bx - ax, bz - az];
    const k = unit(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    const d = Math.hypot(x - ax - dx * k, z - az - dz * k);
    if (d < best.d) best = { d, t: (i + k) / (points.length - 1), side: (x - ax) * dz - (z - az) * dx };
  }
  return best;
}

/** Nové úrovně bodů, které se změní, nebo důvod, proč to nejde. low = hora se musela vejít pod strop mapy. */
export function massifLevels(m0: Massif, points: readonly Point[], levels: ArrayLike<number>, a: Point, b: Point): { levels: Map<number, number>; low: boolean } | string {
  const info = MASSIFS[m0.kind];
  const m = massifSize(m0, a, b);
  const { kind, radius: R, height: H, seed } = m;
  if (info.line && Math.hypot(b[0] - a[0], b[1] - a[1]) < CLICK) return 'Táhni od začátku ke konci, tímhle směrem tvar povede.';
  const at = ([x, z]: Point): number => { let [best, d] = [0, Infinity]; points.forEach(([p, q], i) => { const e = (p - x) ** 2 + (q - z) ** 2; if (e < d) [best, d] = [i, e]; }); return levels[best]!; };
  const grain = Math.max(2.5, R * 0.45);
  const rough = (x: number, z: number, k = 0): number => m.noise * fbm(x / grain, z / grain, seed + k, 0.5);
  /** Vzdálenost od středu nebo osy, kterou šum posune, aby pata nebyla podle kružítka. */
  const warped = (d: number, x: number, z: number): number => d * (1 + 0.6 * rough(x, z, 40));
  const out = new Map<number, number>();
  /** Spočítá cíl každého bodu v dosahu. */
  const each = (reach: number, line: readonly Point[], f: (x: number, z: number, old: number) => number): void => {
    const xs = line.map((p) => p[0]), zs = line.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach];
    points.forEach(([x, z], i) => { if (x >= x0 && x <= x1 && z >= z0 && z <= z1) out.set(i, f(x, z, levels[i]!)); });
  };
  /** Body zatím drží jen podíl výšky; nejvyšší z nich dostane celou. */
  const raise = (): void => { let top = 0.01; for (const v of out.values()) top = Math.max(top, v); for (const [i, v] of out) out.set(i, levels[i]! + (H * v) / top); };
  const far = R * (1 + m.noise);

  if (!info.line) {
    const centre = at(a);
    const middle = (x: number, z: number): number => Math.hypot(x - a[0], z - a[1]);
    if (kind === 'mountain') {
      each(far, [a], (x, z) => {
        const k = 1 - unit(warped(middle(x, z), x, z) / R);
        // Žebra a rýhy jsou jen na svazích.
        const ribs = 1 - 0.9 * m.noise * Math.abs(noise(x / (grain * 0.7), z / (grain * 0.7), seed + 7)) * smooth(middle(x, z) / (R * 0.45));
        return k * (0.7 + 0.3 * k) * ribs;
      });
      raise();
    }
    if (kind === 'volcano') {
      const rim = Math.max(1.6, R * 0.26);
      each(far, [a], (x, z, old) => {
        const d = middle(x, z);
        const k = ((1 - unit(warped(d, x, z) / R)) / (1 - rim / R)) ** 1.35;
        // Okraj kráteru drží výšku i přes šum, jinak by z něj voda vytekla.
        return old + H * (d < rim ? 1 - 0.45 * smooth((rim - d) / (rim * 0.8)) : d < rim + 1 ? 1 : Math.min(1, k));
      });
    }
    if (kind === 'mesa') each(far, [a], (x, z, old) => {
      const k = smooth((1 - unit(warped(middle(x, z), x, z) / R)) / Math.min(0.5, 1.8 / R));
      return Math.max(old, old + (centre + H - old) * k);
    });
    if (kind === 'hills') {
      const size = Math.max(3, R / 2.6);
      const bump = (x: number, z: number): number => smooth(0.5 + noise(x / size, z / size, seed + 21) * (0.6 + 0.6 * m.noise) + rough(x, z) * 0.3) * smooth((1 - unit(middle(x, z) / R)) * 2.2);
      each(R, [a], bump);
      raise();
    }
  } else {
    const { points: path, length } = axis(m, a, b);
    const near = (x: number, z: number): { d: number; t: number; side: number } => beside(path, x, z);
    if (kind === 'ridge') {
      each(far, path, (x, z) => {
        const { d, t } = near(x, z);
        const crest = 1 - m.noise * 0.35 * (1 + noise((t * length) / (R * 1.2), 5.3, seed + 3));
        return crest * (1 - unit(warped(d, x, z) / R)) ** 1.15 * (1 - 0.25 * smooth(d / 2) * Math.abs(rough(x, z)));
      });
      raise();
    }
    if (kind === 'alps') {
      const n = Math.max(2, Math.round(length / (R * 0.75)) + 1);
      const main = Math.floor(hash(seed, 1) * n);
      const peaks = Array.from({ length: n }, (_, i) => {
        const [x, z] = path[Math.round(((i + 0.5) / n) * (path.length - 1))]!;
        const off = (k: number): number => m.noise * R * 0.5 * (hash(seed, i, k) - 0.5);
        return { x: x + off(2), z: z + off(3), h: H * (i === main ? 1 : 1 - (0.1 + 0.4 * m.noise) * hash(seed, i, 4)), r: R * (0.8 + 0.3 * hash(seed, i, 5)) };
      });
      each(far * 1.2, path, (x, z) => {
        const { d } = near(x, z);
        let lift = H * 0.5 * (1 - unit(d / (R * 0.85))) ** 1.2;
        for (const p of peaks) lift = Math.max(lift, p.h * (1 - unit(warped(Math.hypot(x - p.x, z - p.z), x, z) / p.r)) ** 1.25);
        // Ostrá žebra mezi žlaby.
        const gully = Math.abs(noise(x / (grain * 0.6), z / (grain * 0.6), seed + 9));
        return (lift / H) * (1 - 0.7 * m.noise * gully * smooth(1.6 * (1 - lift / H)));
      });
      raise();
    }
    if (kind === 'cliff') each(far, path, (x, z, old) => {
      const { d, t, side } = near(x, z);
      const ends = smooth((Math.min(t, 1 - t) * length) / Math.min(R * 0.6, length * 0.3));
      return side <= 0 ? old : old + H * ends * (1 - smooth((warped(d, x, z) / R - 0.3) / 0.7));
    });
    if (info.dig) {
      const ground = path.map(at);
      const down = ground[0]! >= ground[ground.length - 1]!;
      // Dno klesá od vyššího konce k nižšímu, aby v něm voda nestála; na vyšším konci začíná mělce.
      const floor = new Array<number>(path.length);
      let low = Infinity;
      for (let n = 0; n < path.length; n++) {
        const i = down ? n : path.length - 1 - n;
        const start = 0.4 + 0.6 * smooth((n / (path.length - 1)) * length / Math.max(2, R * 0.8));
        floor[i] = low = Math.min(low, ground[i]! - H * start);
      }
      const [flat, strata] = [kind === 'canyon' ? 0.22 : 0.3, Math.min(4, Math.max(1, Math.round(H / 2.5)))];
      each(far, path, (x, z, old) => {
        const { d, t } = near(x, z);
        const s = t * (path.length - 1);
        const i = Math.min(path.length - 2, Math.floor(s));
        const bed = floor[i]! + (floor[i + 1]! - floor[i]!) * (s - i);
        const q = unit((warped(d, x, z) / R - flat) / (1 - flat));
        // Kaňon má stěny po stupních: plošina a nad ní sráz.
        const k = d < 0.75 ? 0 : kind === 'valley' ? smooth(q) : Math.min(1, (Math.floor(q * strata) + smooth(((q * strata) % 1) * 2 - 1)) / strata);
        return Math.min(old, bed + (old - bed) * k);
      });
    }
  }

  let top = -Infinity;
  for (const v of out.values()) top = Math.max(top, v);
  const low = !info.dig && Math.round(top) > MAX_LEVEL;
  const changed = new Map<number, number>();
  for (const [i, v] of out) {
    const old = levels[i]!;
    const l = clamp(low && v > KNEE ? Math.max(old, KNEE + ((v - KNEE) * (MAX_LEVEL - KNEE)) / (top - KNEE)) : v);
    if (l !== old) changed.set(i, l);
  }
  if (changed.size === 0) return info.dig ? 'Níž už to tady nejde.' : 'Výš už to tady nejde.';
  return { levels: changed, low };
}

/** Buňky tak prudké, že na nich zůstane jen skála: některá hrana stoupá aspoň o dvě úrovně. */
export function bareRock(cells: readonly (readonly number[])[], levels: ArrayLike<number>, now: ReadonlyMap<number, number>): number[] {
  return cells.flatMap((q, i) => { if (!q.some((p) => now.has(p))) return []; const l = q.map((p) => now.get(p) ?? levels[p]!); return l.some((h, k) => Math.abs(h - l[(k + 1) % l.length]!) >= 2) ? [i] : []; });
}
export const ROCK = 'skala';
export const SQUASHED = 'Nejvyšší úroveň mapy je 15, tvar se proto stlačil pod ni.';
