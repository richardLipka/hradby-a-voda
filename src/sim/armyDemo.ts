import type { Army, Fighter, Order } from './army/army';
import type { Formation } from './army/formation';
import { MOODS } from './army/troops';
import { CENTER } from './clutter';
import { LEVEL_H } from './constants';
import type { Rules } from './rules';
import { type MapFile, World } from './world';

/** Ukázkové mapy pro vojsko: lodě a polní bitvy na rovině. Plán platí pro rovnou mapu i pro křivou síť (src/sit/ukazkaVojska.ts). */
export type Men = readonly [kind: string, count: number, rank?: number];
/** Pluk: kde stojí, kam se dívá ve stupních (0 = východ, 90 = jih), a kdo v něm je. */
export interface Band { side: number; x: number; y: number; look: number; shape?: Formation; depth?: number; mood?: keyof typeof MOODS; men: readonly Men[]; /** Nespojí je do pluku. */ loose?: true }
export interface Vessel { side: number; kind: string; x: number; y: number; dir?: number; men?: readonly Men[] }
export interface Plan {
  id: string; name: string; about: string; size: readonly [number, number];
  level: (x: number, y: number) => number;
  /** Hladina jezera nebo řeky v úrovních a bod, který pod ní leží. */
  water?: { level: number; x: number; y: number };
  bands: readonly Band[];
  ships?: readonly Vessel[];
  engines?: readonly { side: number; kind: string; x: number; y: number }[];
  /** Co na mapě stojí; jen na rovné mapě. */
  build?: (w: World) => void;
}

const FIELD: readonly [number, number] = [46, 34];
const flat = (): number => 2;
const rect = (w: World, x0: number, y0: number, x1: number, y1: number): number[] => { const out: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(w.tile(x, y)); return out; };
const houses = (w: World, style: string, list: readonly (readonly [number, number, readonly string[]])[]): void => { for (const [x, y, floors] of list) for (const material of floors) w.apply({ type: 'build', structure: 'house', tiles: [w.tile(x, y)], spec: { style, material }, ruined: false, free: true }); };
const pier = (w: World, y: number, x0: number, x1: number): void => { for (let x = x0; x <= x1; x++) w.apply({ type: 'clutter', tile: w.tile(x, y), slot: CENTER, kind: 'molo_prkna' }); };
const camp = (w: World, tiles: number[], kind: string): void => w.apply({ type: 'camp', do: 'pitch', tiles, kind, turn: null, gear: true });
/** Jezero se svažitým břehem: na dně 0, souš 3. r = vzdálenost od středu, 1 = břeh. */
const shore = (r: number): number => (r < 0.93 ? 0 : r < 1.06 ? 2 : 3);
const oval = (x: number, y: number, cx: number, cy: number, a: number, b: number): number => Math.hypot((x - cx) / a, (y - cy) / b);

export const PLANS: readonly Plan[] = [
  {
    id: 'pristav', name: 'Lodě: přístav', size: [44, 32],
    about: 'Klidné jezero, u mol čtyři lodě a na břehu vojáci i koně. Vyber pluk, klikni na loď a převez ho na ostrov. Koně uveze jen koga.',
    level: (x, y) => { const isle = oval(x, y, 32, 16, 5, 4.5); return isle < 1 ? 3 : isle < 1.3 ? 2 : shore(oval(x, y, 27, 16, 14.5, 12.5)); }, water: { level: 1.2, x: 20, y: 16 },
    build: (w) => {
      houses(w, 'vesnicka', [[4, 6, ['kamen', 'drevo']], [5, 6, ['kamen', 'drevo']], [4, 9, ['hrazdeni']], [7, 5, ['drevo']], [4, 21, ['kamen', 'hrazdeni']], [5, 21, ['kamen', 'hrazdeni']], [4, 25, ['drevo']], [7, 26, ['drevo']]]);
      pier(w, 12, 12, 17); pier(w, 19, 12, 17);
      w.apply({ type: 'road', tiles: [...rect(w, 9, 5, 9, 27), ...rect(w, 10, 12, 11, 12), ...rect(w, 10, 19, 11, 19)], road: 'pesina' });
      w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(33, 14)], spec: { kind: 'kamen', roof: true }, free: true });
      camp(w, rect(w, 31, 17, 32, 17), 'stan_acko');
    },
    bands: [
      { side: 0, x: 10, y: 9, look: 0, men: [['swordsman', 12, 2], ['archer', 8, 2]] },
      { side: 0, x: 10, y: 23, look: 0, men: [['lancer', 4, 2], ['hussar', 4]] },
      { side: 0, x: 11, y: 15, look: 0, men: [['worker', 4]], loose: true },
    ],
    ships: [{ side: 0, kind: 'cog', x: 15, y: 21 }, { side: 0, kind: 'galley', x: 15, y: 10 }, { side: 0, kind: 'riverboat', x: 15, y: 14 }, { side: 0, kind: 'rowboat', x: 14, y: 17 }],
  },
  {
    id: 'vylodeni', name: 'Lodě: vylodění', size: [48, 34],
    about: 'Modré loďstvo pluje na západě s celým vojskem na palubě. Na východním břehu čeká za palisádou Červená. Vyber lodě, klikni na břeh a pak vylož.',
    level: (x, y) => (x < 3 ? 3 : x < 4 ? 2 : x < 26 + Math.round(Math.sin(y / 4) * 1.5) ? (y < 3 || y > 31 ? 3 : y < 4 || y > 30 ? 2 : 0) : x < 28 + Math.round(Math.sin(y / 4) * 1.5) ? 2 : 3), water: { level: 1.2, x: 14, y: 17 },
    build: (w) => {
      for (const [a, b] of [[7, 13], [20, 26]] as const) w.apply({ type: 'build', structure: 'wall', tiles: rect(w, 35, a, 35, b), spec: { kind: 'drevo', thick: 0, high: 1 }, free: true });
      camp(w, rect(w, 41, 10, 42, 11), 'stan_gotika'); camp(w, rect(w, 41, 22, 43, 22), 'stan_acko'); camp(w, [w.tile(43, 16)], 'stan_zvon');
    },
    bands: [
      { side: 1, x: 32, y: 16, look: 180, mood: 'bojovne', men: [['spearman', 14, 2], ['swordsman', 8]] },
      { side: 1, x: 38, y: 11, look: 180, mood: 'opatrne', men: [['archer', 12, 2]] },
      { side: 1, x: 38, y: 22, look: 180, mood: 'opatrne', men: [['crossbow', 8, 2]] },
    ],
    ships: [
      { side: 0, kind: 'cog', x: 10, y: 9, men: [['lancer', 4, 3], ['swordsman', 12, 2]] },
      { side: 0, kind: 'galley', x: 11, y: 14, men: [['swordsman', 15, 2], ['spearman', 9]] },
      { side: 0, kind: 'galley', x: 11, y: 19, men: [['archer', 16, 2], ['crossbow', 8]] },
      { side: 0, kind: 'riverboat', x: 11, y: 24, men: [['archer', 10]] },
      { side: 0, kind: 'rowboat', x: 15, y: 27, men: [['swordsman', 4, 3]] },
    ],
  },
  {
    id: 'bitvalodi', name: 'Lodě: bitva na jezeře', size: [46, 34],
    about: 'Dvě loďstva plná střelců. Připluj na dostřel, střílej zápalnými šípy a hlídej, aby vlastní loď nezačala hořet daleko od břehu.',
    level: (x, y) => shore(oval(x, y, 23, 17, 20.5, 14.5)), water: { level: 1.2, x: 23, y: 17 },
    bands: [],
    ships: ([[0, 9, 0], [1, 37, Math.PI]] as const).flatMap(([side, x, dir]): Vessel[] => { const k = side ? -1 : 1; return [
      { side, kind: 'cog', x: x + 2 * k, y: 17, dir, men: [['crossbow', 10, 2], ['swordsman', 6]] },
      { side, kind: 'galley', x: x + 3 * k, y: 12, dir, men: [['archer', 16, 3]] },
      { side, kind: 'riverboat', x: x + 3 * k, y: 22, dir, men: [['archer', 8, 2]] },
      { side, kind: 'rowboat', x: x + 6 * k, y: 25, dir, men: [['swordsman', 4, 2]] },
    ]; }),
  },
  {
    id: 'brod', name: 'Lodě: řeka s brodem', size: [48, 30],
    about: 'Řeka dělí mapu na dvě půlky. Pěší ji přebrodí jen uprostřed, kde čekají kopiníci. Říční lodě proplují i přes brod a vysadí vojáky nepříteli v zádech.',
    level: (x, y) => { if (x < 3 || x > 45) return 3; const d = Math.abs(y - 15 - Math.sin(x / 7) * 1.6); return d < 3 ? (Math.abs(x - 24) < 3 ? 1 : 0) : d < 4 ? 2 : 3; }, water: { level: 1.4, x: 10, y: 16 },
    build: (w) => { houses(w, 'vesnicka', [[36, 5, ['hrazdeni']], [38, 5, ['kamen', 'drevo']], [40, 7, ['drevo']]]); camp(w, rect(w, 8, 26, 10, 26), 'stan_acko'); },
    bands: [
      { side: 0, x: 24, y: 25, look: 270, men: [['swordsman', 18, 2], ['archer', 9]] },
      { side: 0, x: 9, y: 22, look: 0, men: [['swordsman', 10, 3], ['archer', 6, 2]] },
      { side: 1, x: 24, y: 7, look: 90, mood: 'opatrne', depth: 3, men: [['spearman', 24, 2]] },
      { side: 1, x: 24, y: 4, look: 90, mood: 'opatrne', men: [['archer', 9, 2]] },
    ],
    ships: [{ side: 0, kind: 'riverboat', x: 8, y: 17 }, { side: 0, kind: 'rowboat', x: 11, y: 17 }, { side: 0, kind: 'rowboat', x: 13, y: 16 }],
  },
  {
    id: 'bitvapesi', name: 'Bitva: pěší proti pěším', size: FIELD, level: flat,
    about: 'Dvě stejná vojska na rovné louce: šermíři, kopiníci a střelci. Rozhodne formace, čelo a kdo zaútočí první.',
    bands: ([[0, 13, 0], [1, 33, 180]] as const).flatMap(([side, x, look]): Band[] => [
      { side, x, y: 17, look, men: [['spearman', 18], ['swordsman', 9], ['archer', 9]] },
      { side, x, y: 8, look, men: [['swordsman', 12, 2]] },
      { side, x, y: 26, look, men: [['swordsman', 12, 2]] },
      { side, x: side ? x + 5 : x - 5, y: 17, look, men: [['crossbow', 9]] },
    ]),
  },
  {
    id: 'bitvajizda', name: 'Bitva: jízda proti kopím', size: FIELD, level: flat,
    about: 'Modrá má jen jezdce, Červená kopiníky se střelci. Čelní nájezd do řady kopí je zkáza, obejdi ji z boku nebo ji rozstřílej jízdními lučištníky.',
    bands: [
      { side: 0, x: 11, y: 17, look: 0, shape: 'klin', men: [['lancer', 15, 2]] },
      { side: 0, x: 12, y: 8, look: 0, shape: 'klin', men: [['hussar', 12, 2]] },
      { side: 0, x: 12, y: 26, look: 0, shape: 'volne', men: [['horsearcher', 12, 2]] },
      { side: 1, x: 32, y: 17, look: 180, depth: 3, mood: 'drzet', men: [['spearman', 27, 2], ['crossbow', 12]] },
      { side: 1, x: 33, y: 26, look: 180, shape: 'kruh', mood: 'drzet', men: [['spearman', 12], ['archer', 9]] },
      { side: 1, x: 37, y: 9, look: 180, mood: 'opatrne', men: [['swordsman', 9]] },
    ],
  },
  {
    id: 'bitvastrelci', name: 'Bitva: souboj střelců', size: FIELD, level: flat,
    about: 'Rychlí lučištníci proti kušičníkům, kteří střílejí pomalu, ale prorazí zbroj. Mezi nimi jsou ploty a pár lehkých jezdců, kteří mohou střelce pobít.',
    build: (w) => { for (const y of [10, 17, 24]) w.apply({ type: 'build', structure: 'wall', tiles: rect(w, 23, y - 1, 23, y + 1), spec: { kind: 'kamen', thick: 0, high: 0 }, free: true }); },
    bands: [
      { side: 0, x: 13, y: 12, look: 0, men: [['archer', 24, 2]] },
      { side: 0, x: 13, y: 22, look: 0, men: [['archer', 12, 3], ['swordsman', 9]] },
      { side: 0, x: 8, y: 28, look: 0, men: [['hussar', 6]] },
      { side: 1, x: 33, y: 12, look: 180, men: [['crossbow', 21, 2]] },
      { side: 1, x: 33, y: 22, look: 180, men: [['crossbow', 9, 4], ['spearman', 12]] },
      { side: 1, x: 38, y: 6, look: 180, men: [['hussar', 6]] },
    ],
  },
  {
    id: 'bitvavelka', name: 'Bitva: všechny zbraně', size: [54, 40], level: flat,
    about: 'Sto čtyřicet vojáků: kopiníci a šermíři uprostřed, jízda na křídlech, za nimi střelci, balista a trebuchet s obsluhou.',
    build: (w) => { camp(w, rect(w, 4, 18, 5, 19), 'stan_gotika'); camp(w, rect(w, 49, 18, 50, 19), 'stan_arab'); },
    bands: ([[0, 15, 0], [1, 39, 180]] as const).flatMap(([side, x, look]): Band[] => { const back = side ? 1 : -1; return [
      { side, x, y: 20, look, men: side ? [['spearman', 18, 2], ['swordsman', 9, 3]] : [['spearman', 9, 3], ['swordsman', 18, 2]] },
      { side, x: x + 4 * back, y: 20, look, men: side ? [['crossbow', 15, 2]] : [['archer', 15, 2]] },
      { side, x: x + back, y: 9, look, shape: 'klin', men: [['lancer', 9, 2]] },
      { side, x: x + back, y: 31, look, shape: 'klin', men: side ? [['horsearcher', 9, 2]] : [['hussar', 9, 2]] },
    ]; }),
    engines: ([[0, 9], [1, 45]] as const).flatMap(([side, x]) => [{ side, kind: 'ballista', x, y: 14 }, { side, kind: 'trebuchet', x, y: 26 }]),
  },
  {
    id: 'bitvaveterani', name: 'Bitva: hrstka veteránů', size: FIELD, level: flat,
    about: 'Dvacet čtyři nejlepších vojáků proti osmdesáti nováčkům. Přesila se musí rozdělit, veteráni se nesmějí nechat obklíčit.',
    bands: [
      { side: 0, x: 12, y: 17, look: 0, men: [['swordsman', 8, 5], ['spearman', 6, 5], ['archer', 4, 5]] },
      { side: 0, x: 9, y: 23, look: 0, men: [['lancer', 6, 5]] },
      { side: 1, x: 32, y: 10, look: 180, mood: 'bojovne', men: [['swordsman', 27]] },
      { side: 1, x: 32, y: 18, look: 180, mood: 'bojovne', men: [['spearman', 27]] },
      { side: 1, x: 32, y: 26, look: 180, mood: 'opatrne', men: [['archer', 18], ['hussar', 8]] },
    ],
  },
  {
    id: 'cviciste', name: 'Bitva: cvičiště', size: FIELD, level: flat,
    about: 'Od každého druhu vojáka pět úrovní od nováčka po mistra a vedle obléhací stroje s obsluhou. Na východě stojí terče: nováčci, kteří se nehnou.',
    bands: [
      ...['archer', 'crossbow', 'swordsman', 'spearman', 'hussar', 'lancer', 'horsearcher'].map((kind, i): Band => ({ side: 0, x: 11, y: 5 + i * 4, look: 0, shape: 'rada', depth: 1, men: [5, 4, 3, 2, 1].map((rank): Men => [kind, 1, rank]) })),
      ...['swordsman', 'spearman', 'archer', 'hussar'].map((kind, i): Band => ({ side: 1, x: 37, y: 7 + i * 6, look: 180, mood: 'drzet', men: [[kind, 9]] })),
    ],
    engines: [{ side: 0, kind: 'ballista', x: 19, y: 7 }, { side: 0, kind: 'trebuchet', x: 19, y: 14 }, { side: 0, kind: 'ram', x: 19, y: 21 }, { side: 0, kind: 'siegetower', x: 19, y: 28 }],
  },
];
export const plan = (id: string): Plan => PLANS.find((p) => p.id === id)!;

/** Co na rozestavění vojska umí rovná mapa i křivá síť. */
export interface Ground {
  army: Army<Fighter>;
  /** Postaví vojáka co nejblíž místu a vrátí jeho číslo. */
  add: (kind: string, x: number, y: number, side: number, rank: number) => number | null;
  order: (ids: number[], o: Order) => void;
  march: (ids: number[], x: number, y: number, facing: number) => void;
  wait: (seconds: number) => void;
}
/** Rozestaví pluky a nechá je srovnat; po tu dobu nikdo nevyrazí a nevystřelí. */
export function muster(p: Plan, g: Ground): void {
  const done = p.bands.map((b) => {
    const men = b.men.flatMap(([kind, n, rank = 1]) => Array.from({ length: n }, () => [kind, rank] as const));
    const wide = Math.ceil(Math.sqrt(men.length / 2));
    const ids = men.flatMap(([kind, rank], i) => { const id = g.add(kind, b.x + (i % wide) - (wide - 1) / 2, b.y + (Math.floor(i / wide) % wide) - (wide - 1) / 2, b.side, rank); return id === null ? [] : [id]; });
    if (!b.loose) {
      g.order(ids, { do: 'enroll' });
      g.order(ids, { do: 'zeal', reach: 0, stray: 0, fire: 0.5 });
      if (b.depth) g.order(ids, { do: 'depth', depth: b.depth });
      if (b.shape) g.order(ids, { do: 'formation', formation: b.shape });
      g.march(ids, b.x, b.y, (b.look * Math.PI) / 180);
    }
    return { b, ids };
  });
  g.wait(25);
  for (const { b, ids } of done) if (!b.loose) g.order(ids, { do: 'zeal', ...MOODS[b.mood ?? 'opatrne'][2], fire: 0 });
}
/** Lidé na palubě, jak se zapisují do souboru; tag je číslo lodi v něm. */
export const crewOf = (v: Vessel, tag: number): { kind: string; side: number; rank: number; aboard: number }[] => (v.men ?? []).flatMap(([kind, n, rank = 1]) => Array.from({ length: n }, () => ({ kind, side: v.side, rank, aboard: tag })));

/** Klasická mapa podle plánu; do public/data/maps ji zapisuje test s proměnnou ZAPIS=1. */
export function armyDemoMap(p: Plan, rules: Rules): MapFile {
  const [W, H] = p.size;
  const level = (x: number, y: number): number => (x === 0 || y === 0 || x === W || y === H ? 0 : p.level(x, y));
  const open = (x: number, y: number): boolean => [0, 1].every((i) => [0, 1].every((j) => level(x + i, y + j) >= 2));
  /** Lem ze stromů, ať rovina není prázdná. */
  const forest: NonNullable<MapFile['forest']> = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const rim = Math.min(x - 1, y - 1, W - 2 - x, H - 2 - y);
    const k = (x * 7919 + y * 104729) % 97;
    if (rim < 2 && open(x, y) && k < (rim ? 18 : 34)) forest.push({ x, y, count: 1 + (k % 2), species: ['dub', 'buk', 'lipa', 'briza'].filter((s) => rules.trees[s]), size: [1, 3] });
  }
  const base: MapFile = {
    format: 'hradby-mapa', id: p.id, name: p.name, description: p.about, width: W, height: H, seed: 4100 + PLANS.indexOf(p),
    levels: Array.from({ length: H + 1 }, (_, y) => Array.from({ length: W + 1 }, (_, x) => level(x, y)).join('')), forest,
  };
  const w = new World(base, rules);
  if (p.water) { w.apply({ type: 'lake', tile: w.tile(p.water.x, p.water.y), level: p.water.level * LEVEL_H }); for (let i = 0; i < 30; i++) w.step(); }
  p.build?.(w);
  const last = (n: number): number | null => (w.units.length > n ? w.units.at(-1)!.id : null);
  for (const e of p.engines ?? []) w.apply({ type: 'recruit', x: e.x, y: e.y, kind: e.kind, side: e.side, squad: true, place: { floor: 0 } });
  muster(p, {
    army: w.army as unknown as Army<Fighter>,
    add: (kind, x, y, side, rank) => {
      const n = w.units.length;
      const [cx, cy] = [Math.round(x), Math.round(y)];
      // Plné místo přeskočí a zkusí vedlejší.
      for (let r = 0; r < 5 && w.units.length === n; r++) for (let j = -r; j <= r && w.units.length === n; j++) for (let i = -r; i <= r && w.units.length === n; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r) w.apply({ type: 'recruit', x: cx + i, y: cy + j, kind, side, rank, place: { floor: 0 } });
      return last(n);
    },
    order: (units, order) => w.apply({ type: 'order', units, order }),
    march: (units, x, y, facing) => w.apply({ type: 'march', units, node: w.tile(x, y), facing }),
    wait: (s) => { for (let i = 0; i < s * 30; i++) w.step(); },
  });
  const ships = (p.ships ?? []).map((v) => { const n = w.units.length; w.apply({ type: 'recruit', x: v.x, y: v.y, kind: v.kind, side: v.side, place: { floor: 0 } }); const id = last(n); if (id === null) throw new Error(`${p.id}: ${v.kind} ${v.x},${v.y} nemá vodu`); return { v, id }; });
  // Voda se při otevření napustí znovu z jezera, hloubka po buňkách by soubor jen nafoukla.
  const { waterDepth: ____, soilRules: _, wallRules: __, unitRules: ___, ...map } = w.toMap(p.id, p.name, p.about);
  const crew: NonNullable<MapFile['units']> = [];
  for (const { v, id } of ships) {
    const s = map.units!.find((u) => u.ship?.tag === id)!;
    if (v.dir !== undefined) s.ship!.dir = Math.round(v.dir * 1000) / 1000;
    crew.push(...crewOf(v, id).map((c) => ({ ...c, x: s.x, y: s.y })));
  }
  return { ...map, units: [...map.units!, ...crew] };
}
