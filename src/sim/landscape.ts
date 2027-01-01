import { LEVEL_H, MAX_LEVEL, MIN_LEVEL, SEA_LEVEL } from './constants';
import { hash } from './hash';
import { hasForestShape, type Rules } from './rules';
import type { Tree } from './world';

/**
 * Generátor krajiny. Pracuje jen s body a buňkami v rovině, takže tentýž zápis vytvoří terén na klasické mapě i na křivé síti.
 * Stejné nastavení dá vždycky stejnou krajinu. Vzdálenosti jsou v dílcích od středu mapy, výšky v úrovních.
 */
export type Point = readonly [number, number];

export const LANDS = {
  prazdna: 'Prázdná',  rovina: 'Rovina', ostrov: 'Ostrov', souostrovi: 'Souostroví', pobrezi: 'Pobřeží', udoli: 'Údolí s řekou', laguna: 'Laguna', sopka: 'Sopka',
  pahorkatina: 'Pahorkatina', jezera: 'Jezerní kraj', fjordy: 'Fjordy', kanon: 'Kaňon', hory: 'Hory', poust: 'Poušť s oázou',
} as const;
export type LandKind = keyof typeof LANDS;
export const LAND_HINTS: Record<LandKind, string> = {
  prazdna: 'Holá rovná země, všechno si uděláš.', rovina: 'Skoro rovná země, ideální na velké město.', ostrov: 'Jeden ostrov s horami uprostřed a mořem kolem.', souostrovi: 'Víc ostrovů různé velikosti.',
  pobrezi: 'Moře na jedné straně, země od pláže stoupá do kopců.', udoli: 'Hlavní řeka teče přes celou mapu, přítoky k ní sbíhají ze svahů.', laguna: 'Ploché ostrůvky a kanály jako v Benátkách, středem se vine velký kanál.',
  sopka: 'Kužel s kráterem, ve kterém může být jezero.', pahorkatina: 'Mírné zalesněné kopce.', jezera: 'Zvlněná země s napuštěnými jezery.', fjordy: 'Hory, do kterých se zařezávají úzké mořské zálivy.',
  kanon: 'Náhorní plošina rozříznutá hlubokou řekou se stupňovitými stěnami.', hory: 'Ostré hřebeny a údolí mezi nimi.', poust: 'Písečné duny kolem oázy s palmami.',
};

/** Jedno výškové pásmo porostu; sahá od konce předchozího po top, což je díl nejvyšší výšky. */
export interface Band { top: number; species: string[]; density: number }
export interface Plants {
  on: boolean;
  /** Násobek hustoty všech pásem. */ density: number;
  /** 0 = rovnoměrně, 1 = husté lesy a mezi nimi louky. */ clumps: number;
  /** Rákosí a stromy u vody. */ shore: { species: string[]; density: number };
  /** Od nejnižšího; nad posledním už nic neroste. */ bands: Band[];
}
export interface Landscape {
  kind: LandKind; seed: number;
  /** Nejvyšší úroveň země. */ height: number;
  /** Úroveň nížiny. */ base: number;
  /** Jak moc je terén rozeklaný. */ rough: number;
  /** Šířka kopců, u laguny ostrůvků. */ scale: number;
  /** Díl mapy, který zabere moře. */ sea: number;
  /** Šířka řeky, kanálů nebo zálivů. */ river: number;
  /** Klikatost řeky. */ meander: number;
  /** Hloubka koryta. */ depth: number;
  /** Přítoky, ostrovy, jezera nebo zálivy, podle druhu. */ count: number;
  /** Šířka kráteru. */ crater: number;
  /** Jak velké jsou rovné plošiny mezi svahy. */ flat: number;
  /** Na kolika dílcích u okraje mapy země klesne k moři. */ edge: number;
  /** Odkud přichází moře nebo řeka: 0 sever, 1 východ, 2 jih, 3 západ. */ side: number;
  /** Prameny řek a napuštěná jezera. */ water: boolean;
  /** Písek na plážích a skála na srázech. */ soils: boolean;
  plants: Plants;
}
type NumKey = { [K in keyof Landscape]: Landscape[K] extends number ? K : never }[keyof Landscape];
export const LIMITS: Record<NumKey, readonly [number, number, number]> = {
  seed: [1, 9999, 1], height: [1, MAX_LEVEL, 1], base: [1, 8, 1], rough: [0, 1, 0.05], scale: [3, 24, 1], sea: [0, 0.8, 0.05], river: [1, 10, 0.5], meander: [0, 1, 0.05],
  depth: [1, 8, 1], count: [0, 12, 1], crater: [0.05, 0.5, 0.05], flat: [0, 1, 0.05], edge: [0, 10, 1], side: [0, 3, 1],
};
/** Která nastavení má smysl u druhu ukázat; ostatní na něj nemají vliv. */
const COMMON = ['height', 'rough', 'scale', 'flat', 'edge'] as const satisfies readonly NumKey[];
export const USES: Record<LandKind, readonly NumKey[]> = {
  prazdna: ['base', 'edge'], rovina: ['base', 'rough', 'scale', 'edge'], ostrov: ['height', 'rough', 'scale', 'flat', 'sea'], souostrovi: ['height', 'count', 'sea', 'rough', 'scale', 'flat'],
  pobrezi: ['side', 'sea', 'river', 'meander', ...COMMON], udoli: ['side', 'river', 'depth', 'meander', 'count', 'base', ...COMMON], laguna: ['scale', 'river', 'depth', 'sea', 'meander', 'height', 'rough'],
  sopka: ['height', 'crater', 'sea', 'rough'], pahorkatina: ['base', ...COMMON], jezera: ['count', 'river', 'depth', 'base', ...COMMON],
  fjordy: ['side', 'sea', 'count', 'river', 'meander', 'depth', ...COMMON], kanon: ['side', 'river', 'depth', 'meander', 'count', ...COMMON], hory: ['base', ...COMMON], poust: ['river', 'depth', 'base', ...COMMON],
};
/** U kterých druhů je co napouštět. */
export const HAS_WATER: ReadonlySet<LandKind> = new Set<LandKind>(['pobrezi', 'udoli', 'sopka', 'jezera', 'kanon', 'poust', 'fjordy']);
/** Popisek posuvníku podle druhu krajiny. */
export function labelOf(k: NumKey, kind: LandKind): string {
  if (k === 'count') return ({ souostrovi: 'Ostrovů', jezera: 'Jezer', fjordy: 'Zálivů' } as Partial<Record<LandKind, string>>)[kind] ?? 'Přítoků';
  if (k === 'river') return ({ laguna: 'Šířka kanálů', jezera: 'Velikost jezer', poust: 'Velikost oázy', fjordy: 'Šířka zálivů' } as Partial<Record<LandKind, string>>)[kind] ?? 'Šířka řeky';
  if (k === 'scale' && kind === 'laguna') return 'Velikost ostrůvků';
  if (k === 'side') return ['udoli', 'kanon'].includes(kind) ? 'Odkud řeka teče' : 'Kde je moře';
  return { seed: 'Semínko', height: 'Nejvyšší místo', base: 'Výška nížiny', rough: 'Členitost', scale: 'Šířka kopců', sea: 'Podíl moře', meander: 'Klikatost', depth: 'Hloubka', crater: 'Šířka kráteru', flat: 'Rovné plošiny', edge: 'Pláž kolem mapy' }[k];
}

const TEMPERATE: Plants = {
  on: true, density: 0.6, clumps: 0.6, shore: { species: ['rakos', 'orobinec', 'vrba', 'olse'], density: 0.35 },
  bands: [{ top: 0.35, species: ['dub', 'lipa', 'buk', 'javor', 'liska', 'bez'], density: 0.35 }, { top: 0.6, species: ['buk', 'briza', 'jerab', 'jedle', 'smrk', 'sipek'], density: 0.6 }, { top: 0.85, species: ['smrk', 'borovice', 'modrin'], density: 0.5 }],
};
const SOUTHERN: Plants = {
  on: true, density: 0.5, clumps: 0.5, shore: { species: ['kokos', 'zumara'], density: 0.2 },
  bands: [{ top: 0.25, species: ['zumara', 'washingtonie', 'trnka'], density: 0.3 }, { top: 0.6, species: ['borovice', 'dub', 'liska'], density: 0.55 }, { top: 0.8, species: ['borovice', 'tis'], density: 0.3 }],
};
const DESERT: Plants = {
  on: true, density: 0.6, clumps: 0.4, shore: { species: ['datlovnik', 'washingtonie', 'rakos'], density: 0.8 },
  bands: [{ top: 0.4, species: ['opuncie', 'zlatysud', 'mamilarie'], density: 0.1 }, { top: 0.8, species: ['saguaro', 'varhanovec', 'opuncie'], density: 0.08 }],
};
/** Hotové sady porostu; hráč je pak může měnit. */
export const PLANT_SETS = { mirne: ['Mírný pás', TEMPERATE], jih: ['Teplé pobřeží', SOUTHERN], poust: ['Poušť', DESERT] } as const;

const START: Landscape = {
  kind: 'ostrov', seed: 1, height: 8, base: 2, rough: 0.5, scale: 9, sea: 0.3, river: 2.5, meander: 0.5, depth: 2, count: 3, crater: 0.2, flat: 0.4, edge: 0, side: 0, water: true, soils: true, plants: TEMPERATE,
};
const OWN: Record<LandKind, Partial<Landscape>> = {
  prazdna: { height: 8, base: 2, soils: false, plants: { ...TEMPERATE, on: false } }, rovina: { height: 4, rough: 0.2, plants: { ...TEMPERATE, density: 0.25 } }, ostrov: {}, souostrovi: { height: 6, count: 6, sea: 0.45, scale: 7, plants: SOUTHERN }, pobrezi: { sea: 0.35, height: 9 },
  udoli: { height: 10, base: 4, river: 3, depth: 2 }, laguna: { height: 1, scale: 8, river: 1.5, depth: 2, sea: 0.25, rough: 0.6, meander: 0.7, plants: { ...TEMPERATE, density: 0.2, shore: { species: ['rakos', 'orobinec'], density: 0.12 } } },
  sopka: { height: 14, sea: 0.25, crater: 0.2, rough: 0.4, plants: SOUTHERN }, pahorkatina: { height: 7, scale: 11, flat: 0.5 }, jezera: { height: 6, base: 3, count: 5, river: 5, depth: 3 },
  fjordy: { height: 12, sea: 0.2, count: 4, river: 2.5, depth: 4, rough: 0.6 }, kanon: { height: 10, river: 3, depth: 2, count: 2, scale: 12, flat: 0.6, plants: DESERT }, hory: { height: 14, base: 3, rough: 0.8, scale: 13, flat: 0.25 },
  poust: { height: 5, base: 2, river: 4, depth: 2, scale: 8, plants: DESERT },
};
export const landscapeOf = (kind: LandKind, seed = 1): Landscape => structuredClone({ ...START, ...OWN[kind], kind, seed });

/** Doplní chybějící a ořízne nesmyslné hodnoty, třeba z cizího souboru. */
export function readLandscape(x: unknown): Landscape {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const out = landscapeOf(typeof o.kind === 'string' && Object.hasOwn(LANDS, o.kind) ? o.kind as LandKind : 'ostrov');
  const num = (v: unknown, lo: number, hi: number, old: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : old);
  for (const [k, [lo, hi, step]] of Object.entries(LIMITS) as [NumKey, readonly [number, number, number]][]) { const n = num(o[k], lo, hi, out[k]); out[k] = step === 1 ? Math.round(n) : n; }
  for (const k of ['water', 'soils'] as const) if (typeof o[k] === 'boolean') out[k] = o[k];
  out.plants = readPlants(o.plants, out.plants);
  return out;
}
export function readPlants(x: unknown, old: Plants = structuredClone(TEMPERATE)): Plants {
  if (typeof x !== 'object' || x === null) return old;
  const p = x as Partial<Plants>;
  const part = (v: unknown, d: number, hi = 1): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : d);
  const kinds = (l: unknown, d: string[]): string[] => (Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string').slice(0, 60) : d);
  return {
    on: typeof p.on === 'boolean' ? p.on : old.on, density: part(p.density, old.density), clumps: part(p.clumps, old.clumps),
    shore: { species: kinds(p.shore?.species, old.shore.species), density: part(p.shore?.density, old.shore.density) },
    bands: Array.isArray(p.bands) ? p.bands.slice(0, 6).filter((b) => typeof b === 'object' && b !== null).map((b) => ({ top: part(b.top, 1), density: part(b.density, 0.3), species: kinds(b.species, []) })).sort((a, b) => a.top - b.top) : old.bands,
  };
}

// ---------------------------------------------------------------- tvar

export const smooth = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Plynulý šum od −1 do 1. */
export function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - i), smooth(y - j)];
  const h = (a: number, b: number): number => hash(a, b, seed) * 2 - 1;
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
}
/** Několik vrstev šumu; rough přidává jemné. */
export function fbm(x: number, y: number, seed: number, rough: number): number {
  let [sum, all, k, f] = [0, 0, 1, 1];
  for (let n = 0; n < 4; n++) { sum += k * noise(x * f + n * 17.3, y * f - n * 9.1, seed + n * 31); all += k; k *= 0.2 + rough * 0.4; f *= 2; }
  return Math.min(1, Math.max(-1, (sum / all) * 1.6));
}
/** Potok: body s úrovní dna. */
interface Stream { path: [number, number, number][]; half: number }
function nearest(s: Stream, x: number, z: number): { d: number; bed: number } {
  let [d, bed] = [Infinity, 0];
  for (let i = 0; i + 1 < s.path.length; i++) {
    const [a, b] = [s.path[i]!, s.path[i + 1]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const e = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (e < d) { d = e; bed = mix(a[2], b[2], t); }
  }
  return { d, bed };
}
interface Field {
  /** Úroveň v místě, ještě nezaokrouhlená. */ level(x: number, z: number): number;
  /** Teče nebo stojí tu voda, i když zem leží nad mořem? */ wet(x: number, z: number): boolean;
  springs: { at: Point; rate: number }[];
  lakes: Point[];
  /** Co je za okrajem mapy, když si to mapa umí vybrat. */ around: 'more' | 'odteka';
}

function fieldOf(l: Landscape, hx: number, hz: number, fromEdge: (x: number, z: number) => number): Field {
  const { seed, height, base, rough, scale, meander, depth } = l;
  const n = (x: number, z: number): number => fbm(x / scale, z / scale, seed, rough);
  const up = (x: number, z: number): number => (n(x, z) + 1) / 2;
  const warp = (x: number, z: number): number => fbm(x / 6, z / 6, seed + 500, rough) * (0.3 + rough);
  const half = l.river / 2;
  const none = (): boolean => false;
  const land: Field = { level: () => base, wet: none, springs: [], lakes: [], around: 'odteka' };
  // Souřadnice natočené tak, že v roste od zvolené strany k protější a u jde podél ní.
  const across = l.side % 2 === 1;
  const [U, V] = across ? [hz, hx] : [hx, hz];
  const sign = l.side === 0 || l.side === 3 ? 1 : -1;
  const uv = (x: number, z: number): [number, number] => (across ? [z, x * sign] : [x, z * sign]);
  const xz = (u: number, v: number): [number, number] => (across ? [v * sign, u] : [u, v * sign]);
  const small = Math.min(hx, hz);
  /** Země podle vzdálenosti od pobřeží: pláž, pak svah k výšce top; do moře dno klesá. */
  const coast = (d: number, top: number): number => (d < 0 ? Math.max(-4, -0.6 + d * 0.7) : d < 1 ? 1 : Math.max(1, top));
  const bend = (t: number, s: number): number => meander * (Math.sin(t * Math.PI * 2 * (0.7 + hash(seed, s) * 0.6) + hash(seed, s, 1) * 6.3) * 0.7 + noise(t * 4, s, seed + 70) * 0.5);
  const rate = Math.min(3, Math.round((0.3 + l.river * 0.35) * 10) / 10);
  /** Řeka přes celou mapu a její přítoky. */
  const rivers = (from: number, to: number, reach: number): Stream[] => {
    const main: Stream = { half, path: [] };
    const steps = Math.max(8, Math.round(V));
    const v0 = -V + Math.min(3, V * 0.2);
    for (let i = 0; i <= steps; i++) { const t = i / steps; const [x, z] = xz(bend(t, 1) * Math.min(U * 0.45, V * 0.4), mix(v0, V + 2, t)); main.path.push([x, z, mix(from, to, t)]); }
    const out = [main];
    for (let k = 0; k < l.count; k++) {
      const t = (k + 0.6 + hash(seed, k, 5) * 0.5) / (l.count + 0.6);
      const [mx, mz, bed] = main.path[Math.min(steps, Math.round(t * steps))]!;
      const [mu, mv] = uv(mx, mz);
      const s = k % 2 ? 1 : -1;
      const far = Math.max(2, (s > 0 ? U - mu : U + mu) - 2);
      const path: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) { const a = i / 10; path.push([...xz(mu + s * far * a, mv - a * V * 0.35 + noise(a * 3, k, seed + 90) * 3 * meander), bed + a * reach]); }
      out.push({ half: Math.max(0.6, half * 0.55), path });
    }
    return out;
  };
  const carve = (level: number, list: Stream[], x: number, z: number, steep: number): number => {
    for (const s of list) { const { d, bed } = nearest(s, x, z); level = Math.min(level, d < s.half ? bed : bed + depth + (d - s.half) * steep); }
    return level;
  };
  const inRiver = (list: Stream[]) => (x: number, z: number): boolean => list.some((s) => nearest(s, x, z).d < s.half + 0.2);
  const heads = (list: Stream[]): Field['springs'] => (l.water ? list.map((s, i) => ({ at: i === 0 ? [s.path[0]![0], s.path[0]![1]] as const : [s.path[8]![0], s.path[8]![1]] as const, rate: i === 0 ? rate : Math.max(0.2, Math.round(rate * 3) / 10) })) : []);

  switch (l.kind) {
    case 'prazdna': return land;
    case 'rovina': return { ...land, level: (x, z) => base + n(x, z) * rough * 2.5 };
    case 'pahorkatina': return { ...land, level: (x, z) => base + (height - base) * up(x, z) ** 1.3 };
    case 'hory': return { ...land, level: (x, z) => { const r = 1 - Math.abs(n(x, z)); return base + (height - base) * (r * r * 0.75 + 0.25 * up(x * 2, z * 2) * r); } };
    case 'ostrov': {
      const R = small * (1.02 - l.sea * 0.75);
      return { ...land, around: 'more', level: (x, z) => {
        const d = R * (1 + warp(x, z) * 0.35) - Math.hypot((x * small) / hx, (z * small) / hz);
        return coast(d, 1 + (height - 1) * smooth(d / (R * 0.85)) * (0.55 + 0.45 * up(x, z)) * 1.1);
      } };
    }
    case 'souostrovi': {
      const isles: [number, number, number][] = [];
      const count = Math.max(1, l.count);
      const R0 = small * Math.sqrt((1 - l.sea) / count) * 0.95;
      for (let k = 0; k < count; k++) {
        const r = R0 * (0.65 + hash(seed, k, 3) * 0.6);
        // Z několika náhodných míst vyhraje to, kde je kolem nejvíc moře.
        let [best, room] = [[0, 0] as [number, number], -Infinity];
        for (let q = 0; q < 14; q++) {
          const p: [number, number] = [(hash(seed, k, q, 1) * 2 - 1) * Math.max(0, hx - r), (hash(seed, k, q, 2) * 2 - 1) * Math.max(0, hz - r)];
          const m = Math.min(99, ...isles.map(([a, b, c]) => Math.hypot(a - p[0], b - p[1]) - c - r));
          if (m > room) [best, room] = [p, m];
        }
        isles.push([...best, r]);
      }
      return { ...land, around: 'more', level: (x, z) => {
        let [d, r] = [-Infinity, 1];
        for (const [a, b, c] of isles) { const e = c * (1 + warp(x, z) * 0.45) - Math.hypot(x - a, z - b); if (e > d) [d, r] = [e, c]; }
        return coast(d, 1 + (height - 1) * smooth(d / r) * (0.5 + 0.5 * up(x, z)) * Math.min(1, r / R0));
      } };
    }
    case 'pobrezi': {
      const shore = -V + 2 * V * l.sea;
      const list = rivers(Math.max(2, height * 0.4), -1, 2).slice(0, 1).map((s) => ({ ...s, path: s.path.map(([x, z, b]): [number, number, number] => { const [u, v] = uv(x, z); return [...xz(u, -v), b]; }) }));
      return { level: (x, z) => {
        const [, v] = uv(x, z);
        const d = v - shore + warp(x, z) * scale * 0.5;
        const top = 1 + (height - 1) * smooth(d / (2 * V * (1 - l.sea) * 0.85)) * (0.45 + 0.55 * up(x, z)) * 1.1;
        return d < 0 ? coast(d, 1) : l.water ? Math.max(-1, carve(coast(d, top), list, x, z, 0.9)) : coast(d, top);
      }, wet: l.water ? inRiver(list) : none, springs: heads(list), lakes: [], around: 'more' };
    }
    case 'udoli': {
      const list = rivers(Math.max(2, base), 0, Math.max(1, height * 0.35));
      return { level: (x, z) => {
        const { d, bed } = nearest(list[0]!, x, z);
        const floor = half + 1.5 + U * 0.12 * (0.5 + up(x, z));
        const side = bed + depth + Math.max(0, height - bed - depth) * smooth((d - floor) / Math.max(4, U * 0.75)) * (0.55 + 0.45 * up(x, z));
        return carve(side, list, x, z, 0.7);
      }, wet: inRiver(list), springs: heads(list), lakes: [], around: 'odteka' };
    }
    case 'kanon': {
      const floor = 2;
      const list = rivers(floor, 0, Math.max(1, height * 0.5));
      return { level: (x, z) => {
        const top = height - (1 - up(x, z)) * 2 * (0.5 + rough);
        let out = top;
        list.forEach((s, i) => {
          const { d, bed } = nearest(s, x, z);
          if (d < s.half) { out = Math.min(out, bed); return; }
          // Stěny jdou po stupních: sráz, lavice, sráz.
          const wide = (i === 0 ? 1 : 0.6) * (2.5 + warp(x, z));
          const step = (d - s.half - 0.8) / Math.max(1.2, wide);
          const rise = Math.max(2, (top - bed - depth) / 2.5);
          out = Math.min(out, bed + depth + Math.max(0, Math.floor(step) + smooth((step - Math.floor(step) - 0.55) / 0.45)) * rise);
        });
        return out;
      }, wet: inRiver(list), springs: heads(list), lakes: [], around: 'odteka' };
    }
    case 'fjordy': {
      const shore = -V + 2 * V * l.sea;
      const count = Math.max(1, l.count);
      const list: Stream[] = Array.from({ length: count }, (_, k) => {
        const u0 = -U + ((k + 0.5) / count) * 2 * U;
        const long = 2 * V * (1 - l.sea) * (0.45 + 0.4 * hash(seed, k, 8));
        return { half, path: Array.from({ length: 13 }, (_, i): [number, number, number] => { const t = i / 12; return [...xz(u0 + bend(t, k + 2) * U * 0.5 / Math.sqrt(count) - bend(0, k + 2) * U * 0.5 / Math.sqrt(count), shore - 2 + long * t), mix(-depth, -1, t)]; }) };
      });
      return { ...land, around: 'more', level: (x, z) => {
        const [, v] = uv(x, z);
        const d = v - shore + warp(x, z) * 3;
        const r = 1 - Math.abs(n(x, z));
        let out = coast(d, 1 + (height - 1) * smooth((d + 1) / (V * 0.5)) * (0.45 + 0.55 * r));
        for (const s of list) { const { d: e, bed } = nearest(s, x, z); const w = s.half * (1.15 - 0.4 * ((bed + depth) / Math.max(1, depth - 1))); out = Math.min(out, e < w ? bed : 1 + (e - w) * 1.8); }
        return out;
      } };
    }
    case 'laguna': {
      const grand: Stream = { half: l.river * 1.1 + 0.4, path: Array.from({ length: 25 }, (_, i): [number, number, number] => { const t = i / 24; return [Math.sin((t - 0.5) * Math.PI * 2 * (0.6 + meander * 0.6)) * hx * 0.5 * meander, mix(-hz - 2, hz + 2, t), 0]; }) };
      return { ...land, around: 'more', level: (x, z) => {
        const [i, j] = [Math.floor(x / scale), Math.floor(z / scale)];
        const near: [number, number, number, number, number][] = [];
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const [p, q] = [i + a, j + b]; const [cx, cz] = [(p + 0.5 + (hash(seed, p, q, 1) - 0.5) * 0.7) * scale, (q + 0.5 + (hash(seed, p, q, 2) - 0.5) * 0.7) * scale]; near.push([Math.hypot(cx - x, cz - z), p, q, cx, cz]); }
        near.sort((a, b) => a[0] - b[0]);
        const [c, o] = [near[0]!, near[1]!];
        // Vzdálenost ke hranici se sousedním ostrůvkem.
        const gap = (o[0] ** 2 - c[0] ** 2) / (2 * Math.hypot(o[3] - c[3], o[4] - c[4]) || 1);
        const rho = Math.max(Math.abs(c[3]) / hx, Math.abs(c[4]) / hz);
        const missing = hash(seed, c[1], c[2], 3) < l.sea * (0.4 + rho * rho);
        const d = Math.min(gap - half * (0.75 + 0.35 * noise(x / 5, z / 5, seed + 9)), nearest(grand, x, z).d - grand.half, Math.min(hx - Math.abs(x), hz - Math.abs(z)) - 1.2 - warp(x, z));
        if (missing) return Math.min(-1, -depth + 1);
        return d < 0 ? -depth : 1 + (height - 1) * smooth(d / (scale * 0.4)) * hash(seed, c[1], c[2], 4);
      } };
    }
    case 'sopka': {
      const R = small * (1.02 - l.sea * 0.7);
      const Rc = Math.max(1.5, R * l.crater);
      const [ox, oz] = [(hash(seed, 1, 1) - 0.5) * R * 0.25, (hash(seed, 1, 2) - 0.5) * R * 0.25];
      const deep = Math.max(2, height * 0.3);
      return { level: (x, z) => {
        const r = Math.hypot(x - ox, z - oz);
        // Svahy rozrývají žlaby, které míří od kráteru dolů.
        const ribs = noise(Math.atan2(z - oz, x - ox) * 2.4 + 9, r / (R * 0.8), seed + 3) * rough;
        const d = R * (1 + warp(x, z) * 0.3) - Math.hypot(x, z);
        const cone = 1 + (height - 1) * (1 - smooth((r - Rc) / Math.max(1, R - Rc)) ) ** 1.5 * (1 + ribs * 0.35 * smooth((r - Rc) / 3));
        return r < Rc ? height - 0.4 - deep * (1 - (r / Rc) ** 2) : coast(d, Math.min(height, cone));
      }, wet: (x, z) => l.water && Math.hypot(x - ox, z - oz) < Rc * 0.8, springs: [], lakes: l.water ? [[ox, oz]] : [], around: 'more' };
    }
    case 'jezera': case 'poust': {
      const oasis = l.kind === 'poust';
      const pools: [number, number, number][] = [];
      for (let k = 0; k < (oasis ? 1 : l.count); k++) {
        const r = half * (oasis ? 1.3 : 0.8 + hash(seed, k, 3) * 0.7);
        let [best, room] = [[0, 0] as [number, number], -Infinity];
        for (let q = 0; q < 12; q++) {
          const s = oasis ? 0.35 : 1;
          const p: [number, number] = [(hash(seed, k, q, 1) * 2 - 1) * Math.max(0, hx - r - 3) * s, (hash(seed, k, q, 2) * 2 - 1) * Math.max(0, hz - r - 3) * s];
          const m = Math.min(99, fromEdge(...p) - r, ...pools.map(([a, b, c]) => Math.hypot(a - p[0], b - p[1]) - c - r));
          if (m > room) [best, room] = [p, m];
        }
        // Jezero, které by zasahovalo do jiného, se vynechá.
        if (room >= 2) pools.push([...best, r]);
      }
      const ground = (x: number, z: number): number => (oasis ? base + (height - base) * (1 - Math.abs(fbm(x / scale + z / scale / 2.5, z / (scale * 2.2), seed, rough * 0.4))) ** 2.2 : base + (height - base) * up(x, z) ** 1.4);
      return { level: (x, z) => {
        let out = ground(x, z);
        let bed = Infinity;
        for (const [a, b, r] of pools) {
          const d = Math.hypot(x - a, z - b) - r * (1 + warp(x, z) * 0.3);
          const rim = Math.round(ground(a, b) * 0.5 + base * 0.5);
          // Břeh kolem jezera se srovná, aby v něm voda držela. Dno má přednost před břehem sousedního jezera.
          if (d < 0) bed = Math.min(bed, rim - 1 - (depth - 1) * smooth(-d / (r * 0.7)));
          else out = mix(Math.max(rim, rim * 0.6 + out * 0.4), out, smooth((d - 1.5) / 4));
        }
        out = Math.min(out, bed);
        return out;
      }, wet: (x, z) => pools.some(([a, b, r]) => Math.hypot(x - a, z - b) < r * 0.9), springs: [], lakes: l.water ? pools.map(([a, b]) => [a, b] as const) : [], around: 'odteka' };
    }
  }
}

// ---------------------------------------------------------------- výsledek

/** Mapa, na kterou se krajina vytváří: body, a buňky ze čtyř bodů. */
export interface Ground { nodes: readonly Point[]; cells: readonly (readonly number[])[] }
export interface BuiltLand {
  levels: Int8Array;
  /** Povrch buněk, které nemají ten výchozí. */ soils: Map<number, string>;
  springs: Map<number, number>;
  /** Buňky, ve kterých se mají napustit jezera po okraj. */ lakes: number[];
  /** Buňky s vodou: moře, řeky a jezera. Jen odhad, než voda opravdu doteče. */ wet: Set<number>;
  around: 'more' | 'odteka';
}
/** Vzdálenost od okraje mapy; mapa nemusí být obdélník. Mimo mapu je záporná. */
function edgeOf(g: Ground, cx: number, cz: number): (x: number, z: number) => number {
  const sides = new Map<string, readonly [number, number]>();
  for (const q of g.cells) q.forEach((a, i) => { const b = q[(i + 1) % q.length]!; const k = a < b ? `${a},${b}` : `${b},${a}`; if (sides.has(k)) sides.delete(k); else sides.set(k, [a, b]); });
  const rim = [...sides.values()].map(([a, b]) => [g.nodes[a]![0] - cx, g.nodes[a]![1] - cz, g.nodes[b]![0] - cx, g.nodes[b]![1] - cz] as const);
  return (x, z) => {
    let [d, inside] = [Infinity, false];
    for (const [ax, az, bx, bz] of rim) {
      d = Math.min(d, Math.hypot(ax - x, az - z));
      if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
    }
    return inside ? d : -d;
  };
}
const centreOf = (g: Ground, i: number): Point => { const q = g.cells[i]!; let [x, z] = [0, 0]; for (const p of q) { x += g.nodes[p]![0]; z += g.nodes[p]![1]; } return [x / q.length, z / q.length]; };

export function buildLand(l: Landscape, g: Ground, soils: Rules['soils']): BuiltLand {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of g.nodes) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const [cx, cz, hx, hz] = [(x0 + x1) / 2, (z0 + z1) / 2, Math.max(2, (x1 - x0) / 2), Math.max(2, (z1 - z0) / 2)];
  const f = fieldOf(l, hx, hz, edgeOf(g, cx, cz));
  const at = ([x, z]: Point): [number, number] => [x - cx, z - cz];
  const levels = Int8Array.from(g.nodes, (p) => {
    const [x, z] = at(p);
    let v = f.level(x, z);
    if (v > 1.5 && l.flat > 0 && USES[l.kind].includes('flat')) {
      // Plošiny: většina každého stupně je rovná a svah mezi nimi o to prudší.
      const s = 2 + l.flat;
      const k = (v - 1) / s;
      const i = Math.floor(k);
      v = mix(v, 1 + s * (i + smooth((k - i - 0.5 * l.flat) / (1 - 0.5 * l.flat))), l.flat);
    }
    if (l.edge > 0 && USES[l.kind].includes('edge') && v > 1) v = mix(1, v, smooth(Math.min(hx - Math.abs(x), hz - Math.abs(z)) / l.edge));
    return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(v)));
  });
  const wet = new Set<number>();
  const centres = g.cells.map((_, i) => at(centreOf(g, i)));
  g.cells.forEach((q, i) => { let sum = 0; for (const p of q) sum += levels[p]!; if ((sum / q.length) * LEVEL_H < SEA_LEVEL || f.wet(...centres[i]!)) wet.add(i); });
  const out: BuiltLand = { levels, soils: new Map(), springs: new Map(), lakes: [], wet, around: f.around };
  const nearestCell = ([x, z]: Point): number => { let [b, d] = [0, Infinity]; centres.forEach(([a, c], i) => { const e = Math.hypot(a - x, c - z); if (e < d) [b, d] = [i, e]; }); return b; };
  for (const s of f.springs) out.springs.set(nearestCell(s.at), s.rate);
  for (const p of f.lakes) out.lakes.push(nearestCell(p));
  if (l.soils) {
    const shore = nearWater(g, wet, l.kind === 'poust' ? 3 : 1);
    const ids = Object.keys(soils);
    const put = (i: number, id: string): void => { if (ids.includes(id) && id !== ids[0]) out.soils.set(i, id); };
    g.cells.forEach((q, i) => {
      const c = q.map((p) => levels[p]!);
      const [lo, hi] = [Math.min(...c), Math.max(...c)];
      if (hi - lo >= 4 || (l.kind === 'sopka' && hi > l.height * 0.62) || (l.kind === 'hory' && hi > l.height * 0.85)) put(i, 'skala');
      else if (l.kind === 'poust') { if (!shore.has(i)) put(i, 'pisek'); } else if (f.around === 'more' && l.kind !== 'laguna' && hi <= 1 && shore.has(i)) put(i, 'pisek');
      else if (l.kind === 'kanon' && hi < l.height * 0.7) put(i, 'jil');
    });
  }
  return out;
}

/** Suché buňky do vzdálenosti steps od vody. */
function nearWater(g: Ground, wet: ReadonlySet<number>, steps: number): Set<number> {
  const byNode = new Map<number, number[]>();
  g.cells.forEach((q, i) => { for (const p of q) { const l = byNode.get(p); if (l) l.push(i); else byNode.set(p, [i]); } });
  const out = new Set<number>();
  let edge = [...wet];
  const seen = new Set(wet);
  for (let k = 0; k < steps; k++) {
    const next: number[] = [];
    for (const i of edge) for (const p of g.cells[i]!) for (const j of byNode.get(p)!) if (!seen.has(j)) { seen.add(j); out.add(j); next.push(j); }
    edge = next;
  }
  return out;
}

/** Jedna rostlina generátoru. Kam přesně v buňce padne, rozhodne až pravidlo pro sázení. */
export interface Plant { cell: number; species: string; size: number; forest: boolean }

/** Rostliny jako stromy na mapě; víc rostlin v buňce se rozestoupí. */
export function treesOf(plants: readonly Plant[], seed: number, rules: Rules['trees']): Map<number, Tree[]> {
  const out = new Map<number, Tree[]>();
  for (const { cell, species, size, forest } of plants) {
    let l = out.get(cell);
    if (!l) out.set(cell, l = []);
    const r = (k: number): number => hash(seed, cell, 77, k);
    const [a, d] = [(r(1) + l.length / 3) * Math.PI * 2, 0.12 + 0.2 * r(2 + l.length)];
    l.push({ species, size, seed: Math.floor(r(9 + l.length) * (1 << 30)), ox: Math.cos(a) * d, oy: Math.sin(a) * d, state: 'alive', wet: 0, ...(forest && hasForestShape(rules[species]) ? { forest: true } : {}) });
  }
  return out;
}

/** Meze pásem v úrovních pro krajinu s danou nejvyšší výškou; pásmo i sahá do [i]. */
export const bandTops = (p: Plants, height: number): number[] => p.bands.map((b) => 1 + (height - 1) * b.top);

/** Porost podle výškových pásem. free řekne, kde se sázet nesmí (stavby, skály). */
export function growPlants(p: Plants, seed: number, height: number, g: Ground, levels: ArrayLike<number>, wet: ReadonlySet<number>, trees: Rules['trees'], free: (cell: number) => boolean = () => true): Plant[] {
  const out: Plant[] = [];
  if (!p.on) return out;
  const known = (l: string[]): string[] => l.filter((id) => trees[id] !== undefined);
  const bands = p.bands.map((b) => ({ ...b, species: known(b.species) }));
  const tops = bandTops(p, height);
  const shore = nearWater(g, wet, 1);
  const shoreKinds = known(p.shore.species);
  g.cells.forEach((q, i) => {
    if (!free(i)) return;
    const c = q.map((v) => levels[v]!);
    const [lo, hi] = [Math.min(...c), Math.max(...c)];
    const [x, z] = centreOf(g, i);
    const r = (k: number): number => hash(seed, Math.round(x * 50), Math.round(z * 50), k);
    const pick = (l: string[], k: number): string => l[Math.min(l.length - 1, Math.floor(r(k) * l.length))]!;
    if (wet.has(i)) return;
    if (shore.has(i) && shoreKinds.length > 0 && hi - lo <= 3) {
      if (r(1) < p.shore.density * Math.min(1, p.density * 1.6)) out.push({ cell: i, species: pick(shoreKinds, 2), size: Math.floor(r(3) * 4), forest: false });
      return;
    }
    // Na srázu nic neudrží kořeny a hranice pásem se vlní, ale nejvýš o půl úrovně.
    if (hi - lo > 3 || hi < 0) return;
    const mid = (lo + hi) / 2 + noise(x / 5, z / 5, seed + 40) * 0.5;
    const b = tops.findIndex((t) => mid <= t);
    if (b < 0 || bands[b]!.species.length === 0) return;
    const { species, density } = bands[b]!;
    const patch = smooth((fbm(x / 7, z / 7, seed + 60, 0.4) + 0.25) / 0.6);
    const chance = density * p.density * 2 * mix(1, patch * 2, p.clumps);
    const forest = chance > 0.75;
    const many = Math.min(3, Math.floor(chance) + (r(4) < chance % 1 ? 1 : 0));
    for (let k = 0; k < many; k++) {
      const id = pick(species, 10 + k);
      const kind = trees[id]!.kind;
      if (k > 0 && (kind === 'cactus' || kind === 'palm')) break;
      out.push({ cell: i, species: id, size: Math.floor(r(20 + k) * 4), forest: forest && kind !== 'shrub' });
    }
  });
  return out;
}
