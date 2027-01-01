import { CENTER, SLOTS } from '../sim/clutter';
import { MAX_LEVEL, MIN_LEVEL } from '../sim/constants';
import { type HouseTile, turnGone } from '../sim/houses';
import { type Mosaic, mosaicOf, sameMosaic } from '../sim/mosaic';
import { bevelAt, NO_QUAY } from '../sim/quays';
import { type Stair, stairOf } from '../sim/stairs';
import { type BridgeTower, deckEdge, END_LOOKS, spanTile, type Viaduct } from '../sim/viaducts';
import type { Command, Structure, Tree, World } from '../sim/world';
import { RACE_CALM, type Race } from '../sim/crafts';
import { nahrad } from './hradby';
import { type Mapka, MAPKA, type Misto } from './mapka';
import type { Obec, Osada } from './osada';

/**
 * Všechno, co na síti leží vedle domů, cest a hradeb: mosty přes údolí, vybavení, ploty, pole, mozaiky, nábřeží, stromy a skály.
 *
 * Každá vrstva se pamatuje v souřadnicích buněk. Pro pravidla hry se přenese na mapku, tam proběhne obyčejný příkaz hry
 * a co se po něm změnilo, se vrátí na síť.
 */
export interface Vrstvy {
  /** Podle buňky, kde most začíná. */
  mosty: Map<number, Most>;
  /** Drobnosti: buňka × 8 + místo, 0–3 u stran, 4–7 uprostřed s natočením. */
  veci: Map<number, string>;
  /** Ploty: hrana podle hrana(). */
  ploty: Map<number, string>;
  pole: Map<number, string>;
  /** Kolikrát přes pole někdo prošel a co na shořelých polích rostlo. */
  poslap: Map<number, number>;
  popel: Map<number, string>;
  /** Vzor mozaiky na buňce; bez záznamu platí výchozí. */
  mozaiky: Map<number, Mosaic>;
  /** Úroveň nábřeží. */
  nabrezi: Map<number, number>;
  /** Výška paty vyříznutých schodišť. */
  paty: Map<number, number>;
  /** Posun stromu od středu je v osách buňky. */
  stromy: Map<number, Tree[]>;
  skaly: Map<number, number>;
  /** Náhony mlýnských kol: buňka domu × 4 + strana v pořadí SIDES. */
  nahony: Map<number, Nahon>;
  /** Mola s pramicí: buňka domu → břeh, na kterém molo stojí, a strana k vodě. */
  rybniky: Map<number, { b: number; d: number }>;
}
/** Náhon jako Race ve hře, jen body mají místo souřadnic buňku a zlomky v ní. */
export interface Nahon { cesta: [b: number, u: number, v: number, h: number][]; level: number; gap: number; calm: number }
export const VRSTVY = ['mosty', 'veci', 'ploty', 'pole', 'poslap', 'popel', 'mozaiky', 'nabrezi', 'paty', 'stromy', 'skaly', 'nahony', 'rybniky'] as const;
/** Most s natočením, jaké má první buňka; x a y se doplní až na mapce. */
export interface Most { v: Omit<Viaduct, 'x' | 'y'>; /** Buňky v pořadí spanTiles a jejich natočení v téhle mapce. */ bunky: { b: number; r: number }[] }

export const prazdneVrstvy = (): Vrstvy => ({ mosty: new Map(), veci: new Map(), ploty: new Map(), pole: new Map(), poslap: new Map(), popel: new Map(), mozaiky: new Map(), nabrezi: new Map(), paty: new Map(), stromy: new Map(), skaly: new Map(), nahony: new Map(), rybniky: new Map() });
/** Hodnoty se nikdy nemění na místě, stačí tedy mělké kopie. */
export const kopieVrstev = (o: Vrstvy): Vrstvy => Object.fromEntries(VRSTVY.map((k) => [k, new Map(o[k] as Map<number, unknown>)])) as unknown as Vrstvy;

const S = MAPKA;
const mod4 = (n: number): number => ((n % 4) + 4) % 4;
/** Místo drobnosti otočené o q čtvrtin. */
export const otocMisto = (s: number, q: number): number => (s < CENTER ? mod4(s + q) : CENTER + mod4(s - CENTER + q));
/** Posun z os mapky do os buňky (q = natočení), nebo zpátky (−q). */
export function otocPosun(x: number, y: number, q: number): [number, number] { let v: [number, number] = [x, y]; for (let i = 0; i < mod4(q); i++) v = [-v[1] || 0, v[0]]; return v; }

/** Číslo hrany buňky, stejné z obou stran. */
export function hrana(os: Osada, b: number, k: number): number {
  const n = os.prejdi({ b, r: 0 }, k);
  return n ? Math.min(b * 4 + k, n.b * 4 + mod4(k + 2 + n.r)) : b * 4 + k;
}
/** Hrana mapky (klíč plotu ve hře) jako hrana sítě; −1 = žádná tu není. */
export function hranaMapky(os: Osada, m: Mapka, e: number): number {
  const s = e >> 1;
  const [dx, strana] = e & 1 ? [S, 2] : [1, 1];
  if (m.bunka[s]! >= 0) return hrana(os, m.bunka[s]!, (strana + m.rot[s]!) % 4);
  const n = s + dx;
  return n < S * S && m.bunka[n]! >= 0 ? hrana(os, m.bunka[n]!, (strana + 2 + m.rot[n]!) % 4) : -1;
}

/** Dům s dveřmi a břehem otočenými o q čtvrtin. */
export function otocDum(h: HouseTile, q: number): HouseTile {
  if (mod4(q) === 0 || (!h.doors && !h.shore && !h.gone && !h.vines)) return h;
  return { ...h, ...(h.vines ? { vines: h.vines.map((v) => ({ ...v, d: mod4(v.d + q) })).sort((a, b) => a.d - b.d) } : {}), ...(h.gone ? { gone: turnGone(h.gone, q) } : {}), ...(h.doors ? { doors: h.doors.map((e) => ({ ...e, d: mod4(e.d + q) })).sort((a, b) => a.k - b.k || a.d - b.d) } : {}), ...(h.shore ? { shore: h.shore.map((e) => ({ ...e, d: mod4(e.d + q) })) } : {}) };
}

// ---------------------------------------------------------------- mosty

/** Most, jak vypadá na mapce, kde jeho k-tá buňka leží na políčku s s natočením rot. */
function mostNaMapku(m: Most, tiles: number, k: number, s: number, rot: number): Viaduct {
  const { v } = m;
  const q = mod4(rot - m.bunky[k]!.r);
  /** Kam na mapce míří strana, která v původní mapce mířila na e. */
  const kam = (e: number): number => mod4(e - q);
  const [podel, napric] = [kam(v.dir === 0 ? 1 : 2), kam(v.dir === 0 ? 2 : 1)];
  const zpet = podel === 0 || podel === 3;
  const [i, r] = [Math.floor(k / tiles), k % tiles];
  const [ni, nr] = [zpet ? v.len - 1 - i : i, napric === 0 || napric === 3 ? tiles - 1 - r : r];
  const dir = podel % 2 === 1 ? 0 : 1;
  const [x, y] = [s % S, Math.floor(s / S)];
  const misto = dir === 0 ? { x: x - ni, y: y - nr } : { x: x - nr, y: y - ni };
  const towers = v.towers.map((t) => ({ ...t, i: zpet ? v.len - 1 - t.i : t.i })).sort((a, b) => a.i - b.i);
  return {
    ...v, dir, ...misto, towers, ...(zpet ? { ha: v.hb, hb: v.ha, draw: v.draw < 0 ? -1 : v.len - 1 - v.draw } : {}),
    ...(v.end ? { end: { ...v.end, at: (zpet ? 1 - v.end.at : v.end.at) as 0 | 1 } } : {}),
  };
}
/** Most z mapky na síť; null = síť se pod ním láme nebo končí. */
export function mostZMapky(os: Osada, m: Mapka, v: Viaduct): Most | null {
  const tiles = os.rules.spans[v.kind]!.tiles;
  const bunky: Most['bunky'] = [];
  for (let k = 0; k < v.len * tiles; k++) {
    const [i, r] = [Math.floor(k / tiles), k % tiles];
    const [x, y] = spanTile(v, i, r);
    const s = y * S + x;
    if (x < 1 || y < 1 || x > S - 2 || y > S - 2 || m.bunka[s]! < 0) return null;
    const ted = { b: m.bunka[s]!, r: m.rot[s]! };
    // Sousední dílky mostu musí sousedit i v síti.
    for (const [o, e] of [[r > 0 ? k - 1 : -1, v.dir === 0 ? 2 : 1], [i > 0 ? k - tiles : -1, v.dir === 0 ? 1 : 2]] as const) {
      if (o < 0) continue;
      const n = os.prejdi(bunky[o]!, e);
      if (n?.b !== ted.b || n.r !== ted.r) return null;
    }
    bunky.push(ted);
  }
  if (new Set(bunky.map((c) => c.b)).size < bunky.length || !os.mapka(bunky.map((c) => c.b), 1)) return null;
  const { x: _x, y: _y, ...zbytek } = v;
  return { v: { ...zbytek, towers: v.towers.map((t) => ({ ...t })) }, bunky };
}
/** Most, který nad buňkou vede, a kolikátá jeho buňka to je. */
export function mostNad(o: Vrstvy, b: number): { id: number; most: Most; k: number } | null {
  for (const [id, most] of o.mosty) { const k = most.bunky.findIndex((c) => c.b === b); if (k >= 0) return { id, most, k }; }
  return null;
}
/** Výška mostovky u vyššího kraje dílku nad buňkou. */
export function mostovka(os: Osada, { most: { v }, k }: { most: Most; k: number }): number {
  const { tiles } = os.rules.spans[v.kind]!;
  return deckEdge({ ...v, x: 0, y: 0 }, ...spanTile({ ...v, x: 0, y: 0 }, Math.floor(k / tiles), k % tiles), true);
}

// ---------------------------------------------------------------- na mapku a zpátky

/** Mosty na mapce, která se právě naplnila, a jejich čísla. */
export interface Nalozeno { /** Která buňka na políčku leží; −1 = žádná. */ kdo: Int32Array; mosty: { id: number; v: Viaduct }[] }

/** Přenese vrstvy na mapku. kdo = buňky na políčkách. Mění jen vrstvy, stavby a terén už na místě jsou. */
export function nahrajVrstvy(os: Osada, m: Mapka, o: Obec, w: World, kdo: Int32Array): Nalozeno {
  const over = w['over'];
  if (w.viaducts.length > 0) over.fill(0);
  w.viaducts = [];
  const out: Nalozeno = { kdo, mosty: [] };
  if (o.mosty.size > 0) {
    const kde = new Map<number, [number, Most, number]>();
    for (const [id, most] of o.mosty) most.bunky.forEach((c, k) => kde.set(c.b, [id, most, k]));
    const jsou = new Map<string, number>();
    for (let s = 0; s < S * S; s++) {
      const n = kdo[s]! < 0 ? undefined : kde.get(kdo[s]!);
      if (!n) continue;
      const [id, most, k] = n;
      const v = mostNaMapku(most, os.rules.spans[most.v.kind]!.tiles, k, s, m.rot[s]!);
      const key = `${id},${v.x},${v.y},${v.dir}`;
      let i = jsou.get(key);
      if (i === undefined) { w.viaducts.push(v); jsou.set(key, i = w.viaducts.length); out.mosty.push({ id, v }); }
      over[s] = i;
    }
  }
  w.clutter.clear(); w.fences.clear(); w.fields.fill(0); w.worn.clear(); w.quays.fill(NO_QUAY); w.stairFeet.clear(); w.rocks.fill(0); w.inlay.fill(0);
  w['bevels'].fill(0);
  if (w.stairs.size > 0) w.stairs = new Map();
  for (let s = 0; s < S * S; s++) if (w.trees[s]!.length > 0) w.trees[s] = [];
  const [veci, pole, nabrezi, stromy, skaly, mozaiky] = [o.veci.size > 0, o.pole.size > 0, o.nabrezi.size > 0, o.stromy.size > 0, o.skaly.size > 0, o.cesty.size > 0];
  if (veci || pole || nabrezi || stromy || skaly || mozaiky) for (let s = 0; s < S * S; s++) {
    const b = kdo[s]!;
    if (b < 0) continue;
    const rot = m.rot[s]!;
    if (veci) for (let k = 0; k < SLOTS; k++) { const kind = o.veci.get(b * SLOTS + k); if (kind) w.clutter.set(s * SLOTS + otocMisto(k, -rot), kind); }
    const pata = o.paty.get(b);
    if (pata !== undefined) w.stairFeet.set(s, pata);
    if (pole) { const c = o.pole.get(b); if (c) { w.fields[s] = w.cropIds.indexOf(c) + 1; const n = o.poslap.get(b); if (n) w.worn.set(s, n); } }
    if (nabrezi) { const h = o.nabrezi.get(b); if (h !== undefined) w.quays[s] = h; }
    if (stromy) { const l = o.stromy.get(b); if (l) w.trees[s] = l.map((t) => { const [ox, oy] = otocPosun(t.ox, t.oy, -rot); return { ...t, ox, oy }; }); }
    if (skaly) w.rocks[s] = o.skaly.get(b) ?? 0;
    if (mozaiky) { const z = o.mozaiky.get(b); if (z) w.inlay[s] = os.vzor(z); }
  }
  w.mosaics.splice(0, w.mosaics.length, ...os.vzory);
  if (o.ploty.size > 0) for (let e = 0; e < S * S * 2; e++) { const h = hranaMapky(os, m, e); const kind = h < 0 ? undefined : o.ploty.get(h); if (kind) w.fences.set(e, kind); }
  for (const k of ['clutter', 'terrain', 'trees', 'rocks'] as const) w.rev[k]++;
  if (nabrezi) {
    const zkos = (): void => { for (let s = 0; s < S * S; s++) if (kdo[s]! >= 0) w['bevels'][s] = bevelAt(w, s % S, Math.floor(s / S)); };
    zkos();
    if (o.paty.size > 0) {
      const schody = new Map<number, Stair>();
      for (const [k, kind] of w.clutter) if (os.rules.clutter.items[kind]?.cut) { const t = Math.floor(k / SLOTS); const st = stairOf(w, kind, t % S, Math.floor(t / S), k % SLOTS); if (st) schody.set(t, st); }
      w.stairs = schody;
      if (schody.size > 0) zkos();
    }
  }
  w['stairSeen'] = '';
  if (o.nahony.size + o.rybniky.size > 0) brehyNaMapku(m, o, w, kdo);
  return out;
}

/** Náhony a mola na rybníku, jak si je pamatuje dům ve hře. */
function brehyNaMapku(m: Mapka, o: Obec, w: World, kdo: Int32Array): void {
  const kde = new Map<number, number>();
  kdo.forEach((b, s) => { if (b >= 0 && !kde.has(b)) kde.set(b, s); });
  const zmen = (s: number, f: (shore: NonNullable<HouseTile['shore']>) => NonNullable<HouseTile['shore']>): void => { const st = w.structures[s]; if (st?.house) w.structures[s] = { ...st, house: { ...st.house, shore: f(st.house.shore ?? []) } }; };
  for (const [k, n] of o.nahony) {
    const s = kde.get(k >> 2);
    if (s === undefined) continue;
    const path = cestaNaMapku(m, kde, n);
    if (path.length === 0) continue;
    const d = mod4((k & 3) - m.rot[s]!);
    zmen(s, (l) => l.map((e) => (e.kind === 'kolo' && e.d === d ? { ...e, race: { path, level: n.level, gap: n.gap, calm: n.calm } } : e)));
  }
  for (const [b, r] of o.rybniky) {
    const [s, t] = [kde.get(b), kde.get(r.b)];
    if (s !== undefined && t !== undefined) zmen(s, (l) => [...l, { d: mod4(r.d - m.rot[t]!), kind: 'rybnik', at: [t % S, Math.floor(t / S)] }]);
  }
}
/** Body náhonu na mapce. Co na ni nesahá, chybí; začátek u kola na ní ale vždycky je. */
export function cestaNaMapku(m: Mapka, kde: ReadonlyMap<number, number>, n: Nahon): Race['path'] {
  const path: Race['path'] = [];
  for (const [b, u, v, h] of n.cesta) { const t = kde.get(b); if (t === undefined) break; const [x, y] = otocPosun(u - 0.5, v - 0.5, -m.rot[t]!); path.push([(t % S) + 0.5 + x, Math.floor(t / S) + 0.5 + y, h]); }
  return path;
}
/** Náhon kola z mapky na síť; null = síť se pod ním láme. */
export function nahonZMapky(os: Osada, m: Mapka, r: Race): Nahon | null {
  const cesta: Nahon['cesta'] = [];
  let pred: Misto | null = null;
  for (const [x, z, h] of r.path) {
    const [i, j] = [Math.floor(x), Math.floor(z)];
    const s = j * S + i;
    const b = m.bunka[s] ?? -1;
    if (b < 0) return null;
    const ted: Misto = { b, r: m.rot[s]! };
    if (pred && ![0, 1, 2, 3].some((e) => { const n = os.prejdi(pred!, e); return n?.b === ted.b && n.r === ted.r; })) return null;
    pred = ted;
    const [u, v] = otocPosun(x - i - 0.5, z - j - 0.5, ted.r);
    cesta.push([b, tisic(0.5 + u), tisic(0.5 + v), h]);
  }
  const bunky = [...new Set(cesta.map((c) => c[0]))];
  return r.calm < RACE_CALM || os.mapka(bunky, 1) ? { cesta, level: r.level, gap: r.gap, calm: r.calm } : null;
}


interface Policko { cesta: string | null; vzor: Mosaic | null; pole: string | null; nabrezi: number | null; pata: number | null; skala: number; stromy: Tree[]; veci: (string | null)[] }
/** Obsah políčka v natočení jeho buňky. */
function policko(w: World, s: number, rot: number): Policko {
  const r = w.roads[s]! > 0 ? w.roadIds[w.roads[s]! - 1]! : null;
  const veci: (string | null)[] = Array.from({ length: SLOTS }, () => null);
  for (let k = 0; k < SLOTS; k++) veci[otocMisto(k, rot)] = w.clutter.get(s * SLOTS + k) ?? null;
  return {
    cesta: r, vzor: r && w.rules.roads[r]!.look === 'mosaic' ? w.mosaics[w.inlay[s]!] ?? null : null, pole: w.fields[s]! > 0 ? w.cropIds[w.fields[s]! - 1]! : null, nabrezi: w.quays[s] === NO_QUAY ? null : w.quays[s]!,
    pata: w.stairFeet.get(s) ?? null, skala: w.rocks[s]!, stromy: w.trees[s]!.map((t) => { const [ox, oy] = otocPosun(t.ox, t.oy, rot); return { ...t, ox: tisic(ox), oy: tisic(oy), ...(t.scale === undefined ? {} : { scale: tisic(t.scale) }) }; }), veci,
  };
}
/** Stav okolí před příkazem. */
export interface Pred { policka: Map<number, string>; ploty: Map<number, string | undefined>; stavby: Map<number, string>; mosty: string[] }
const uloz = <T>(m: Map<number, T>, k: number, x: T | null | undefined): void => { if (x === null || x === undefined) m.delete(k); else m.set(k, x); };

/** Políčka blízko vlastních buněk; dál už pravidla nevidí celé okolí. */
function blizka(m: Mapka, kdo: Int32Array, dal: number): number[] {
  const out: number[] = [];
  for (let y = Math.max(1, m.y0 - dal); y <= Math.min(S - 2, m.y1 + dal); y++) for (let x = Math.max(1, m.x0 - dal); x <= Math.min(S - 2, m.x1 + dal); x++) {
    const s = y * S + x;
    if (kdo[s]! >= 0 && m.pole.some((t) => Math.abs((t % S) - x) <= dal && Math.abs(Math.floor(t / S) - y) <= dal)) out.push(s);
  }
  const od = (s: number): number => Math.min(...m.pole.map((t) => Math.abs((t % S) - (s % S)) + Math.abs(Math.floor(t / S) - Math.floor(s / S))));
  return out.sort((a, b) => od(a) - od(b));
}
const stavbaText = (s: Structure | null | undefined): string => (s ? JSON.stringify(s) : '');
export function pred(w: World, m: Mapka, n: Nalozeno, dal = 2): Pred {
  const list = blizka(m, n.kdo, dal);
  const ploty = new Map<number, string | undefined>();
  for (const s of list) for (const e of [s * 2, s * 2 + 1, (s - 1) * 2, (s - S) * 2 + 1]) ploty.set(e, w.fences.get(e));
  return { policka: new Map(list.map((s) => [s, JSON.stringify(policko(w, s, m.rot[s]!))])), ploty, stavby: new Map(list.map((s) => [s, stavbaText(w.structures[s])])), mosty: n.mosty.map((x) => JSON.stringify(x.v)) };
}
/** Vrátí na síť, co příkazy změnily. stavby = i domy a hradby; ty, které mají vlastní pravidla pro síť, se vracejí jinde. */
export function vratZmeny(os: Osada, m: Mapka, o: Obec, w: World, n: Nalozeno, p: Pred, stavby = false): boolean {
  let zmena = false;
  const hotove = new Set<number>();
  for (const [s, bylo] of p.policka) {
    const b = n.kdo[s]!;
    const ted = policko(w, s, m.rot[s]!);
    if (JSON.stringify(ted) !== bylo && !hotove.has(b)) {
      hotove.add(b);
      const pr = JSON.parse(bylo) as Policko;
      zmena = true;
      uloz(o.cesty, b, ted.cesta); uloz(o.mozaiky, b, ted.vzor); if (ted.pole !== pr.pole) { o.poslap.delete(b); if (ted.pole) o.popel.delete(b); } uloz(o.pole, b, ted.pole); uloz(o.nabrezi, b, ted.nabrezi); uloz(o.paty, b, ted.pata);
      uloz(o.skaly, b, ted.skala || null); uloz(o.stromy, b, ted.stromy.length > 0 ? ted.stromy : null);
      ted.veci.forEach((k, i) => { if (k !== pr.veci[i]) uloz(o.veci, b * SLOTS + i, k); });
    }
    const st = w.structures[s];
    if (!stavby || stavbaText(st) === p.stavby.get(s)) continue;
    const d = o.hradby.get(b);
    if (st?.type === 'house') {
      if (!o.domy.has(b)) continue;
      // Břeh si dům pamatuje v osách své buňky a příkazy ho nemění.
      const { shore: _, ...dum } = otocDum(st.house!, m.rot[s]!);
      const { shore } = o.domy.get(b)!;
      o.domy.set(b, { ...dum, ...(shore ? { shore } : {}) });
      zmena = true;
    } else if (st && d) {
      // Směry se nemění a každý kus stavby je má jinak, proto se vrací jen to, co je všem společné.
      const zm = Object.fromEntries(Object.entries(st).filter(([k, x]) => !['at', 'dir', 'inner', 'door', 'house', 'vines'].includes(k) && x !== d.s[k as keyof Structure])) as Partial<Structure>;
      for (const k of ['walkway', 'roof', 'gallery', 'loops', 'crenel', 'merlon'] as const) if (st[k] === undefined && d.s[k] !== undefined) (zm as Record<string, unknown>)[k] = undefined;
      if (Object.keys(zm).length > 0) { nahrad(o, b, zm); zmena = true; }
    }
  }
  for (const [e, bylo] of p.ploty) {
    const ted = w.fences.get(e);
    if (ted === bylo) continue;
    const h = hranaMapky(os, m, e);
    if (h >= 0) { uloz(o.ploty, h, ted); zmena = true; }
  }
  n.mosty.forEach(({ id, v }, i) => {
    if (JSON.stringify(v) === p.mosty[i]) return;
    const novy = mostZMapky(os, m, v);
    if (novy) { o.mosty.delete(id); o.mosty.set(novy.bunky[0]!.b, novy); zmena = true; }
  });
  return zmena;
}

/**
 * Provede příkazy hry na mapce kolem buněk a výsledek vrátí na síť. Vrací důvod, proč se nic nestalo, nebo null.
 * dal = jak daleko od vlastních buněk se smí něco změnit.
 */
export function prikaz(os: Osada, o: Obec, bunky: readonly number[], f: (w: World, m: Mapka) => Command[] | Command | string, dal = 2, dosah = dal + 3): string | null {
  const m = os.mapka(bunky, dosah);
  if (!m) return 'Tady se síť láme, zkus to o kousek vedle.';
  const w = os.nahraj(m, o, true);
  const n = os.nalozeno!;
  const p = pred(w, m, n, dal);
  w.events.length = 0;
  const c = f(w, m);
  if (typeof c === 'string') return c;
  for (const x of Array.isArray(c) ? c : [c]) w.apply(x);
  const duvod = w.events[0]?.text;
  if (!vratZmeny(os, m, o, w, n, p, true)) return duvod ?? 'Tady to nejde.';
  os.zaplat(o, w);
  return null;
}
/** Políčko buňky na mapce. */
export const policka = (m: Mapka, b: number): number => m.pole[m.vlastni.indexOf(b)]!;

/** Smaže most i se vším, co na něm stojí. */
export function smazMost(o: Obec, id: number): void {
  const most = o.mosty.get(id);
  if (!most) return;
  o.mosty.delete(id);
  for (const { b } of most.bunky) { o.hradby.delete(b); o.domy.delete(b); }
}

// ---------------------------------------------------------------- ukládání

type Skupiny = Record<string, number[]>;
export interface ZapisVrstev {
  mosty?: [b: number, r: number, v: Most['v']][]; veci?: Skupiny; ploty?: Skupiny; pole?: Skupiny; poslap?: [number, number][]; popel?: Skupiny; mozaiky?: [Mosaic, number[]][]; nabrezi?: Skupiny; paty?: [number, number][];
  stromy?: [b: number, druh: string, velikost: number, semeno: number, ox: number, oy: number, stav: Tree['state'], les: number, meritko: number, spaleny?: 1][]; skaly?: [number, number][];
  nahony?: [number, Nahon][]; rybniky?: [number, number, number][];
}
const tisic = (n: number): number => Math.round(n * 1000) / 1000;
export function zapisVrstev(o: Vrstvy): ZapisVrstev {
  const skupiny = (m: Map<number, string | number>): Skupiny => { const out: Skupiny = {}; for (const [k, x] of [...m].sort((a, b) => a[0] - b[0])) (out[x] ??= []).push(k); return out; };
  const mozaiky: [Mosaic, number[]][] = [];
  for (const [b, z] of o.mozaiky) { const l = mozaiky.find((e) => sameMosaic(e[0], z)); if (l) l[1].push(b); else mozaiky.push([z, [b]]); }
  const out: ZapisVrstev = {
    mosty: [...o.mosty.values()].map(({ v, bunky }) => [bunky[0]!.b, bunky[0]!.r, v]), veci: skupiny(o.veci), ploty: skupiny(o.ploty), pole: skupiny(o.pole), poslap: [...o.poslap].filter(([b]) => o.pole.has(b)), popel: skupiny(o.popel), mozaiky, nabrezi: skupiny(o.nabrezi),
    paty: [...o.paty].map(([b, h]) => [b, tisic(h)]), stromy: [...o.stromy].flatMap(([b, l]) => l.map((t) => [b, t.species, t.size, t.seed, tisic(t.ox), tisic(t.oy), t.state, t.forest ? 1 : 0, tisic(t.scale ?? 0), ...(t.burnt ? [1] : [])] as NonNullable<ZapisVrstev['stromy']>[number])),
    skaly: [...o.skaly], nahony: [...o.nahony], rybniky: [...o.rybniky].map(([k, r]) => [k, r.b, r.d]),
  };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => (Array.isArray(x) ? x.length : Object.keys(x).length) > 0));
}

/** Přečte uložené vrstvy do obce, která už má domy, cesty a hradby. Co na síť nebo do pravidel nepatří, vynechá. */
export function nactiVrstvy(os: Osada, o: Obec, x: unknown): void {
  const z = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const n = os.g.quads.length;
  const { rules } = os;
  const { items, crops } = rules.clutter;
  const cele = (i: unknown, od: number, pred: number): i is number => Number.isInteger(i) && (i as number) >= od && (i as number) < pred;
  const cislo = (i: unknown): i is number => typeof i === 'number' && Number.isFinite(i);
  const radky = (l: unknown): unknown[][] => (Array.isArray(l) ? l.filter((e): e is unknown[] => Array.isArray(e)) : []);
  const skupiny = (l: unknown, max: number, f: (k: number, id: string) => void): void => { if (typeof l === 'object' && l !== null && !Array.isArray(l)) for (const [id, ks] of Object.entries(l)) for (const k of Array.isArray(ks) ? ks : []) if (cele(k, 0, max)) f(k, id); };
  const ma = <T extends object>(r: T, id: unknown): id is keyof T & string => typeof id === 'string' && Object.hasOwn(r, id);

  for (const [b, r, raw] of radky(z.mosty)) {
    if (!cele(b, 0, n) || !cele(r, 0, 4) || typeof raw !== 'object' || raw === null) continue;
    const v = raw as Partial<Viaduct>;
    if (!ma(rules.spans, v.kind) || !cele(v.dir, 0, 2) || !cele(v.len, 1, 19) || !cislo(v.ha) || !cislo(v.hb) || Math.max(Math.abs(v.ha), Math.abs(v.hb)) > 12 || !cele(v.draw, -1, v.len) || !cele(v.tiers, 1, 12)) continue;
    const { len, dir } = v;
    const towers = (Array.isArray(v.towers) ? v.towers : []).filter((t: Partial<BridgeTower> | null): t is BridgeTower => t !== null && cele(t?.i, 0, len) && cele(t.high, 0, 2)).map((t) => ({ i: t.i, high: t.high, open: t.open === true, ...(typeof t.roof === 'boolean' ? { roof: t.roof } : {}) }));
    const end = v.end && cele(v.end.at, 0, 2) && END_LOOKS.includes(v.end.look) ? { end: { at: v.end.at, look: v.end.look } } : {};
    const { tiles } = rules.spans[v.kind]!;
    const [podel, napric] = dir === 0 ? [1, 2] : [2, 1];
    const bunky: Most['bunky'] = [];
    let start: Misto | null = { b, r };
    for (let i = 0; i < len && start; i++) {
      let m: Misto | null = start;
      for (let k = 0; k < tiles && m; k++) { bunky.push({ b: m.b, r: m.r }); m = k + 1 < tiles ? os.prejdi(m, napric) : m; if (!m) break; }
      start = os.prejdi(start, podel);
    }
    const ids = bunky.map((c) => c.b);
    if (bunky.length < len * tiles || new Set(ids).size < ids.length || ids.some((c) => mostNad(o, c)) || !os.mapka(ids, 1)) continue;
    o.mosty.set(b, { v: { kind: v.kind, dir, len, ha: v.ha, hb: v.hb, draw: v.draw, open: v.open === true, tiers: v.tiers, towers, ...end }, bunky });
  }
  skupiny(z.veci, n * SLOTS, (k, id) => { if (ma(items, id) && items[id]!.place !== 'edge') o.veci.set(k, id); });
  skupiny(z.ploty, n * 4, (k, id) => { if (ma(items, id) && items[id]!.place === 'edge') o.ploty.set(hrana(os, k >> 2, k & 3), id); });
  skupiny(z.pole, n, (b, id) => { if (ma(crops, id) && !o.domy.has(b) && !o.hradby.has(b)) o.pole.set(b, id); });
  for (const [b, k] of radky(z.poslap)) if (cele(b, 0, n) && cele(k, 1, 100) && o.pole.has(b)) o.poslap.set(b, Math.min(rules.combat.plunder.passes, k));
  skupiny(z.popel, n, (b, id) => { if (ma(crops, id)) o.popel.set(b, id); });
  const cesta = (b: number) => rules.roads[o.cesty.get(b) ?? ''];
  for (const [m, l] of radky(z.mozaiky)) if (typeof m === 'object' && m !== null && Array.isArray(l)) { const vzor = mosaicOf(m as Partial<Mosaic>); for (const b of l) if (cele(b, 0, n) && cesta(b)?.look === 'mosaic') o.mozaiky.set(b, vzor); }
  skupiny(z.nabrezi, n, (b, id) => { const h = Number(id); if (cele(h, MIN_LEVEL, MAX_LEVEL + 1) && cesta(b)?.quay) o.nabrezi.set(b, h); });
  for (const [b, h] of radky(z.paty)) if (cele(b, 0, n) && cislo(h)) o.paty.set(b, h);
  for (const [b, species, size, seed, ox, oy, state, les, scale, spaleny] of radky(z.stromy)) {
    if (!cele(b, 0, n) || !ma(rules.trees, species) || !cele(size, 0, 4) || !cislo(seed) || !cislo(ox) || !cislo(oy) || Math.max(Math.abs(ox), Math.abs(oy)) > 0.5 || !['alive', 'dead', 'stump'].includes(state as string)) continue;
    o.stromy.set(b, [...o.stromy.get(b) ?? [], { species, size, seed, ox, oy, state: state as Tree['state'], wet: 0, ...(les ? { forest: true } : {}), ...(cislo(scale) && scale > 0 && scale <= 1 ? { scale } : {}), ...(spaleny === 1 ? { burnt: true } : {}) }]);
  }
  for (const [b, k] of radky(z.skaly)) if (cele(b, 0, n) && cele(k, 1, 1000)) o.skaly.set(b, k);
  for (const [k, raw] of radky(z.nahony)) {
    const r = raw as Partial<Nahon> | null;
    if (!cele(k, 0, n * 4) || !o.domy.has(k >> 2) || !Array.isArray(r?.cesta) || r.cesta.length === 0 || !r.cesta.every((p) => Array.isArray(p) && p.length === 4 && cele(p[0], 0, n) && p.every(cislo)) || !cislo(r.level) || !cislo(r.gap) || !cislo(r.calm)) continue;
    o.nahony.set(k, { cesta: r.cesta, level: r.level, gap: r.gap, calm: r.calm });
  }
  for (const [k, b, d] of radky(z.rybniky)) if (cele(k, 0, n) && o.domy.has(k) && cele(b, 0, n) && cele(d, 0, 4)) o.rybniky.set(k, { b, d });
}
