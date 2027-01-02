import { FROZEN } from '../sim/world';
import * as THREE from 'three';
import { nearestTrim, siteTrims, type Trim, trimsAround } from '../render/trims';
import { CENTER, clutterProblem, edgeKey, fenceProblem, fieldProblem, slotKey, SLOTS } from '../sim/clutter';
import { LEVEL_H as VYSKA, SUB } from '../sim/constants';
import { cutAt, cutProblem, type CutExtra, type CutLook, doorAt, type DoorKind, doorProblem, nextOpening, openingAt, type Opening, isGone, isMasonry, ARBOR, BARE_ARBOR, lookFits, trimBit, type VineKind, vineProblem, wayThrough } from '../sim/houses';
import { bareField, dressFields } from '../sim/fieldItems';
import type { Land, Season } from '../sim/rules';
import { itemSpot, turnSpot } from '../sim/place';
import { fillGap } from '../sim/stairs';
import type { Command, TreeState, World } from '../sim/world';
import { pitchProblem, slotFor } from '../sim/camp';
import { smazHradbu, uklid } from './hradby';
import { doSides, type Mapka, MAPKA, zeSides } from './mapka';
import { naSit } from './obecModel';
import { smazZMostu } from './mosty';
import type { Obec, Osada, Prostranstvi } from './osada';
import type { Dlazba } from './scena';
import { hrana, mostNad, otocMisto, otocPosun, policka, prikaz } from './vrstvy';

/** Nástroje, které na síť pokládají drobnosti, rostliny a dveře. Každý jen přeloží místo v síti na čtverec mapky a pustí příkaz hry. */
const S = MAPKA;
const xy = (t: number): [number, number] => [t % S, Math.floor(t / S)];
/** Místo v buňce: zlomky podle krajina.zlomky. */
export interface Bodik { b: number; u: number; v: number }
/** Kousek od kraje, aby bod nespadl do vedlejšího čtverce. */
const dovnitr = (n: number): number => Math.min(0.999, Math.max(0.001, n));

// ---------------------------------------------------------------- vybavení

export interface Vec { m: Mapka; items: [number, string][]; ploty: [number, string][]; bunky: number[]; proc: string | null }
interface Misto { w: World; m: Mapka; x: number; y: number; slot: number }
/** Kam by věc padla. Mapka s jedinou buňkou má její natočení, takže zlomky jsou rovnou souřadnice čtverce. */
function misto(os: Osada, o: Obec, { b, u, v }: Bodik, kind: string, turn: number): Misto {
  // Střechy domu mají správnou výšku jen na mapce, kde je dům celý.
  const dum = os.rules.clutter.items[kind]!.roof && o.domy.has(b) ? os.mapka(os.dum(o, b)) : null;
  if (dum) {
    const w = os.nahraj(dum, o, true);
    const t = policka(dum, b);
    const [x, y] = xy(t);
    const [p, q] = otocPosun(dovnitr(u) - 0.5, dovnitr(v) - 0.5, -dum.rot[t]!);
    return { w, m: dum, ...itemSpot(w, kind, turn, x + 0.5 + p * 0.99, y + 0.5 + q * 0.99) };
  }
  const m = os.mapka([b])!;
  const w = os.nahraj(m, o, true);
  const [x, y] = xy(m.pole[0]!);
  return { w, m, ...itemSpot(w, kind, turn, x + dovnitr(u), y + dovnitr(v)) };
}
/** Místo věci na síti: buňka × 8 + místo. */
const klic = ({ m, x, y, slot }: Misto): number => { const t = y * S + x; return m.bunka[t]! < 0 ? -1 : m.bunka[t]! * SLOTS + otocMisto(slot, m.rot[t]!); };

export function nahledVeci(os: Osada, o: Obec, kde: Bodik, kind: string, turn: number): Vec {
  const p = misto(os, o, kde, kind, turn);
  const { w, m, x, y, slot } = p;
  const b = m.bunka[y * S + x]!;
  if (b < 0) return { m, items: [], ploty: [], bunky: [kde.b], proc: 'Tady síť končí.' };
  const mezera = fillGap(w, kind, x, y, slot);
  if (mezera) return { m, items: mezera.tiles.map((t) => [t * SLOTS + mezera.slot, mezera.kind]), ploty: [], bunky: mezera.tiles.map((t) => m.bunka[t]!).filter((c) => c >= 0), proc: null };
  const key = slotKey(w, x, y, slot);
  const uz = w.clutter.get(key) === kind;
  return { m, items: uz ? [] : [[key, kind]], ploty: [], bunky: [b], proc: uz ? null : clutterProblem(w, kind, x, y, slot) };
}
/** Položí věc; stejnou věc na tomhle místě otočí. minule = klíč místa, kam přibyla minulým klikem. Vrací důvod, nebo klíč nového místa. */
export function polozVec(os: Osada, o: Obec, kde: Bodik, kind: string, turn: number, otacet: boolean, minule = -1): { proc: string | null; klic: number; turn?: number } {
  const p = misto(os, o, kde, kind, turn);
  const { w, m, x, y, slot } = p;
  const t = y * S + x;
  if (m.bunka[t]! < 0) return { proc: 'Tady síť končí.', klic: -1 };
  const bunky = os.rules.clutter.items[kind]!.roof && o.domy.has(kde.b) ? os.dum(o, kde.b) : [kde.b];
  const dal = Math.max(1, Math.abs(x - m.x0) + Math.abs(y - m.y0) + 1);
  const { joins } = os.rules.clutter.items[kind]!;
  const minuly = minule >= 0 && Math.floor(minule / SLOTS) === m.bunka[t]! ? otocMisto(minule % SLOTS, -m.rot[t]!) : -1;
  const otoc = otacet && !joins ? turnSpot(w, kind, x, y, slot, minuly) : null;
  if (otoc) {
    if (otoc.to === null) return { proc: 'Jinam se to tady otočit nedá.', klic: -1 };
    const [from, to] = [otoc.from, otoc.to];
    const proc = prikaz(os, o, bunky, () => [{ type: 'clutter', tile: t, slot: from, kind: null }, { type: 'clutter', tile: t, slot: to, kind }], dal);
    return { proc, klic: klic({ ...p, slot: to }), ...(to >= CENTER ? { turn: to - CENTER } : {}) };
  }
  if (w.clutter.get(slotKey(w, x, y, slot)) === kind) return { proc: '', klic: -1 };
  return { proc: prikaz(os, o, bunky, () => ({ type: 'clutter', tile: t, slot, kind }), Math.max(3, dal)), klic: klic(p) };
}

/** Klíč plotu na mapce jediné buňky b; k = hrana buňky. */
const plotKey = (w: World, m: Mapka, k: number): number => edgeKey(w, ...xy(m.pole[0]!), doSides(k));
/** Hrany buněk [b, k], na kterých plot stát smí. */
export function volneHrany(os: Osada, o: Obec, hrany: readonly [number, number][], kind: string): { smi: [number, number][]; proc: string | null } {
  let proc: string | null = null;
  const smi = hrany.filter(([b, k]) => { const m = os.mapka([b])!; const w = os.nahraj(m, o, true); const ne = fenceProblem(w, ...xy(m.pole[0]!), doSides(k), kind); proc ??= ne; return ne === null; });
  return { smi, proc: smi.length > 0 ? null : proc };
}
export function polozPlot(os: Osada, o: Obec, hrany: readonly [number, number][], kind: string): string | null {
  const p = hrany.map(([b, k]) => prikaz(os, o, [b], (w, m) => ({ type: 'fence', edges: [plotKey(w, m, k)], kind }), 1));
  return p.some((x) => x === null) ? null : p[0] ?? 'Tady plot být nemůže.';
}
export const smiPole = (os: Osada, o: Obec, b: number): boolean => { if (o.pole.has(b)) return true; const m = os.mapka([b])!; return fieldProblem(os.nahraj(m, o, true), ...xy(m.pole[0]!)) === null; };

/** Provede příkaz po kusech, které se dají rozvinout. */
function poKusech(os: Osada, o: Obec, bunky: readonly number[], f: Parameters<typeof prikaz>[3]): string | null {
  const chci = new Set(bunky);
  const p = os.kusy((b) => chci.has(b), () => true).map((k) => prikaz(os, o, k, f, 0, 5));
  return p.some((x) => x === null) ? null : p.find((x) => x) ?? 'Tady to nejde.';
}
export const osej = (os: Osada, o: Obec, bunky: readonly number[], crop: string): string | null => poKusech(os, o, bunky, (_, m) => ({ type: 'field', tiles: m.pole, crop }));
/** Zaseje a občas přidá strašáka, nářadí nebo stoh; podle čísla buňky, ne políčka mapky. crop = null pole zruší. */
export function zasej(os: Osada, o: Obec, bunky: readonly number[], crop: string | null, season: Season): string | null {
  if (crop === null) { const pole = bunky.filter((b) => o.pole.has(b)); for (const b of pole) { o.pole.delete(b); o.poslap.delete(b); bareField(os.rules, b, o.veci); } return pole.length > 0 ? null : 'Žádné pole tu není.'; }
  // Znovu oseté pole začíná s plnou úrodou.
  let znovu = false;
  for (const b of bunky) if (o.pole.get(b) === crop && o.poslap.delete(b)) znovu = true;
  const osel = osej(os, o, bunky, crop);
  const proc = znovu ? null : osel;
  if (proc === null) dressFields(os.rules, season, bunky.filter((b) => o.pole.get(b) === crop).map((b) => [b, crop] as const), o.veci);
  return proc;
}
/** Loubí na buňce: klíč věci, nebo −1. */
export const loubiNa = (os: Osada, o: Obec, b: number): number => { for (let k = CENTER; k < SLOTS; k++) if (os.rules.clutter.items[o.veci.get(b * SLOTS + k) ?? '']?.arbor) return b * SLOTS + k; return -1; };
/** Pustí po loubí popínavku; stejná ji odstraní. */
export function osadLoubi(o: Obec, klic: number, kind: VineKind | null): null { o.veci.set(klic, kind === null || o.veci.get(klic) === ARBOR + kind ? BARE_ARBOR : ARBOR + kind); return null; }
/** Popínavka na hradbě, věži nebo bráně; d je číslo hrany buňky. */
function naHradbe(o: Obec, b: number, e: number, kind: VineKind | null): void {
  const { vines = [], ...f } = o.hradby.get(b)!;
  const l = vines.filter((v) => v.d !== e);
  if (kind !== null) l.push({ d: e, kind });
  o.hradby.set(b, { ...f, ...(l.length > 0 ? { vines: l.sort((p, q) => p.d - q.d) } : {}) });
}
/** Zasadí ke zdi popínavku; stejná ji odstraní. */
export function popinavka(os: Osada, o: Obec, z: Zed, kind: VineKind | null): string | null {
  const { b, e } = z;
  if (!o.hradby.has(b)) return naDum(os, o, z, kind);
  const ma = o.hradby.get(b)!.vines?.find((v) => v.d === e)?.kind;
  const proc = kind === null || ma === kind ? null : popinavkaProc(os, o, z);
  if (proc === null) naHradbe(o, b, e, ma === kind ? null : kind);
  return proc;
}
const naDum = (os: Osada, o: Obec, { b, e }: Zed, kind: VineKind | null): string | null => prikaz(os, o, os.dum(o, b), (w, m) => {
  const t = policka(m, b);
  const side = strana(m, t, e);
  const ma = w.structures[t]!.house!.vines?.find((v) => v.d === side)?.kind;
  return { type: 'vine', tile: t, side, kind: ma === kind ? null : kind };
}, 0, 5);
export function popinavkaProc(os: Osada, o: Obec, { b, e }: Zed): string | null { if (!o.domy.has(b)) { const m = os.mapka([b])!; const t = m.pole[0]!; return vineProblem(os.nahraj(m, o, true), ...xy(t), strana(m, t, e)); } const { w, m, t } = naDome(os, o, b); return vineProblem(w, ...xy(t), strana(m, t, e)); }
export const uklidVybaveni = (os: Osada, o: Obec, bunky: readonly number[], domy = true): string | null => {
  let n = 0;
  // Lavice u zdí a lodě drží domy; mola zůstanou, ta patří ke vchodu z vody.
  const dum = (b: number, strany: number[]): void => {
    const h = o.domy.get(b);
    if (!h) return;
    const gone = strany.reduce((x, d) => x | trimBit('doplnek', d) | trimBit('lod', d) | trimBit('pradlo', d) | trimBit('pramice', d), h.gone ?? 0);
    if (gone !== h.gone) { o.domy.set(b, { ...h, gone }); n++; }
  };
  if (domy) for (const b of bunky) { dum(b, [0, 1, 2, 3]); if (!o.domy.has(b)) for (let e = 0; e < 4; e++) { const s = os.prejdi({ b, r: 0 }, e); if (s) dum(s.b, [doSides((e + 2 + s.r) % 4)]); } }
  for (const b of bunky) {
    for (let k = 0; k < SLOTS; k++) if (o.veci.delete(b * SLOTS + k)) n++;
    for (let k = 0; k < 4; k++) if (o.ploty.delete(hrana(os, b, k))) n++;
    if (o.pole.delete(b)) { n++; o.poslap.delete(b); }
    o.paty.delete(b);
  }
  return n > 0 ? null : 'Tady žádné vybavení není.';
};
/** Náhodně vybaví oblast; vrátí hlášku a počty. */
export function vybav(os: Osada, o: Obec, bunky: readonly number[], wish: { groups: string[]; density: number; land: Land | null }): string {
  const kolik = (): number[] => [o.veci.size, o.ploty.size, o.pole.size];
  const pred = kolik();
  poKusech(os, o, bunky, (_, m) => ({ type: 'furnish', x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, ...wish }));
  const [veci, ploty, pole] = kolik().map((n, i) => n - pred[i]!);
  return veci === 0 && ploty === 0 && pole === 0 ? 'Tady nebylo co přidat. Vybavení potřebuje poblízku domy, náměstí nebo volnou zem pro pole.' : `Přibylo: věcí ${veci}, dílů plotu ${ploty}, čtverců pole ${pole}.`;
}

// ---------------------------------------------------------------- tábor

export type TaborPrace = { do: 'pitch'; kind: string; turn: number | null; gear: boolean } | { do: 'strike' | 'tidy' | 'turn' } | { do: 'equip'; land: Land | null };
/** Stany a jejich vybavení na buňkách; postup je společný s rovnou mapou. */
export function tabor(os: Osada, o: Obec, bunky: readonly number[], prace: TaborPrace): string | null {
  const chci = new Set(bunky);
  const bylo = new Set(o.veci.keys());
  const stany = prace.do === 'strike' ? bunky.filter((b) => stanNa(os, o, b)) : [];
  // Jediný klik uklízí i dvě buňky šikmo, tedy čtyři kroky daleko.
  const p = os.kusy((b) => chci.has(b), () => true).map((k) => prikaz(os, o, k, (_, m): Command => ({ type: 'camp', ...prace, tiles: m.pole }), 4, 6));
  // U nepravidelného rohu leží na mapce vedle sebe i buňky, které spolu nesousedí; co se tak dostalo daleko od stanů, zmizí.
  const kolem = (b: number): Set<number> => { const s = new Set([b]); for (let r = 0; r < 2; r++) for (const c of [...s]) for (const j of os.g.sousedi[c]!) if (j >= 0) s.add(j); return s; };
  const blizko = new Set(stany.flatMap((b) => [...kolem(b)]));
  for (const [k, kind] of [...o.veci]) { const b = Math.floor(k / SLOTS); if (os.rules.clutter.items[kind]?.camp && (!bylo.has(k) || blizko.has(b)) && ![...kolem(b)].some((c) => stanNa(os, o, c))) o.veci.delete(k); }
  return p.some((x) => x === null) ? null : p.find((x) => x) ?? 'Tady to nejde.';
}
/** Stan na buňce. */
export const stanNa = (os: Osada, o: Obec, b: number): string | null => { for (let s = CENTER; s < SLOTS; s++) { const k = o.veci.get(b * SLOTS + s); if (k && os.rules.clutter.items[k]?.tent) return k; } return null; };
/** Kam se z buněk stany vejdou a jak budou natočené, pro náhled. */
export function smiStany(os: Osada, o: Obec, bunky: readonly number[], kind: string, turn: number | null): { smi: number[]; m: Mapka; items: [number, string][] } | null {
  const m = os.mapka(bunky, 2);
  if (!m) return null;
  const w = os.nahraj(m, o, true);
  const slot = turn === null ? slotFor(w, m.pole, kind) : CENTER + (os.rules.clutter.items[kind]!.tent === 'any' ? 0 : turn);
  const pole = m.pole.filter((t) => pitchProblem(w, t, kind, slot) === null);
  return { smi: pole.map((t) => m.bunka[t]!), m, items: pole.map((t) => [t * SLOTS + slot, kind]) };
}

// ---------------------------------------------------------------- rostliny a skály

export interface Sazeni { species: string[]; size: number | null; state: TreeState; forest: boolean; water: boolean; shrink: number }
/** Zasadí jednu z rostlin, které na buňce růst mohou; vrátí důvod, když žádná. */
export function zasad(os: Osada, o: Obec, b: number, { species, ...jak }: Sazeni, nahoda = Math.random): string | null {
  if (species.length === 0) return 'Zaškrtni aspoň jeden druh rostliny.';
  if (os.voda?.teren.prameny.has(b)) return 'Na zastavěný dílek se nesází.';
  return prikaz(os, o, [b], (w, m) => {
    const tile = m.pole[0]!;
    const smi = species.filter((id) => w.cannotPlant(tile, id, jak.water) === null);
    return smi.length === 0 ? w.cannotPlant(tile, species[0]!, jak.water)! : { type: 'tree', tile, species: smi[Math.floor(nahoda() * smi.length)]!, ...jak };
  }, 0);
}
export const skala = (os: Osada, o: Obec, b: number): string | null => (o.skaly.get(b) === 60 ? 'Skála tu už stojí.' : prikaz(os, o, [b], (_, m) => ({ type: 'rock', tile: m.pole[0]!, amount: 60 }), 0));

export function propustek(os: Osada, o: Obec, b: number): string | null {
  const s = o.hradby.get(b)?.s;
  return prikaz(os, o, [b], (_, m) => ({ type: 'culvert', tile: m.pole[0]!, on: !s?.culvert }), 0);
}

// ---------------------------------------------------------------- dveře a lodžie

/** Zeď domu: hrana buňky e a podlaží k. */
export interface Zed { b: number; e: number; k: number }
function naDome(os: Osada, o: Obec, b: number): { w: World; m: Mapka; t: number } { const m = os.mapka(os.dum(o, b))!; return { w: os.nahraj(m, o, true), m, t: policka(m, b) }; }
const strana = (m: Mapka, t: number, e: number): number => doSides((e - m.rot[t]! + 4) % 4);
export function dvereProc(os: Osada, o: Obec, { b, e, k }: Zed): string | null { const { w, m, t } = naDome(os, o, b); return doorProblem(w, ...xy(t), strana(m, t, e), k); }
/** Dá na zeď dveře nebo okno, u stejného vystřídá tvar. Vrací důvod; hlaska = co k tomu říct, novy = co na zdi zůstalo. */
export function dvere(os: Osada, o: Obec, { b, e, k }: Zed, kind: DoorKind | null, shape: string | null = null): { proc: string | null; hlaska: string; novy: Opening | null } {
  let pruchod = false;
  let novy: Opening | null = null;
  const proc = prikaz(os, o, os.dum(o, b), (w, m) => {
    const t = policka(m, b);
    const side = strana(m, t, e);
    const ne = doorProblem(w, ...xy(t), side, k);
    if (ne) return ne;
    novy = nextOpening(openingAt(w, ...xy(t), side, k), kind, shape);
    return { type: 'houseDoor', tile: t, side, floor: k, kind: novy?.kind ?? null, shape: novy?.shape };
  }, 0, 5);
  if (proc === null && kind === 'vrata' && k === 0) { const { w, m, t } = naDome(os, o, b); pruchod = doorAt(w, ...xy(t), strana(m, t, e), 0) === 'vrata' && wayThrough(w, ...xy(t), strana(m, t, e)) !== null; }
  return { proc, hlaska: pruchod ? 'Tudy teď vede průjezd na nádvoří.' : '', novy };
}
export function blokProc(os: Osada, o: Obec, b: number, k: number): string | null { const { w, t } = naDome(os, o, b); return cutAt(w, ...xy(t), k) ? null : cutProblem(w, ...xy(t), k); }
/** Vyřízne blok, nebo ho zazdí, když už takhle vypadá. mazat = jen vyříznout. */
export function vyrizni(os: Osada, o: Obec, b: number, k: number, look: CutLook | null, extras: CutExtra[] | null, mazat = false): { proc: string | null; hlaska: string } {
  const h = o.domy.get(b)!;
  const old = h.cuts?.find((c) => c.k === k);
  const same = !mazat && old !== undefined && (old.look ?? null) === look && [...(old.extras ?? ['auto'])].sort().join() === [...(extras ?? ['auto'])].sort().join();
  const zdene = isMasonry(os.rules.houses.materials[h.floors[k]!]!);
  const proc = prikaz(os, o, os.dum(o, b), (_, m) => (mazat ? { type: 'cut', tile: policka(m, b), floor: k, on: true } : { type: 'cut', tile: policka(m, b), floor: k, on: !same, look, extras, free: os.zdarma }), 0, 5);
  return { proc, hlaska: proc === null && !same && look && !lookFits(look, zdene) ? (zdene ? 'Trámy patří k dřevěným a hrázděným domům, zděný si vybere tvar sám.' : 'Oblouky potřebují zdivo, dřevo si vybere tvar samo.') : '' };
}

// ---------------------------------------------------------------- mazání

/** Drobnosti kolem buňky pod myší; dokud se obec nezmění a myš zůstává na buňce, nehledají se znovu. */
let kolemMysi: { o: Obec; b: number; m: Mapka; drobnosti: Trim[] } | null = null;
/** Drobnost domu pod myší. oko je kamera, bod a y místo, kam míří; paprsek se převede do rovné mapky kolem něj. */
export function drobnostU(os: Osada, o: Obec, p: () => Prostranstvi, { b, u, v }: Bodik, oko: readonly [number, number, number], y: number): { trim: Trim; m: Mapka; b: number; d: number } | null {
  const vez = [...o.rybniky].find(([, r]) => r.b === b || os.prejdi({ b: r.b, r: 0 }, zeSides(r.d))?.b === b);
  const neco = (j: number): boolean => o.domy.has(j) || o.hradby.get(j)?.vines !== undefined;
  if (!vez && !os.g.sousedi[b]!.some(neco) && !neco(b)) return null;
  if (kolemMysi?.o !== o || kolemMysi.b !== b) {
    const nova = os.mapka([b], 4);
    if (!nova) return null;
    const w = os.svetPro(nova, o, p(), undefined, true);
    const t = policka(nova, b);
    const drobnosti = trimsAround(w, t % MAPKA, Math.floor(t / MAPKA), 2).filter((d) => nova.bunka[d.tile]! >= 0 && d.what !== 'rybnik' && d.what !== 'pramice');
    const s = vez ? nova.bunka.indexOf(vez[1].b) : -1;
    if (vez && s >= 0) drobnosti.push(...siteTrims(w, { kind: 'rybnik', style: 'prosty', x: s % MAPKA, y: Math.floor(s / MAPKA), d: (vez[1].d - nova.rot[s]! + 4) % 4, base: 0, inset: 0, desert: false, seed: vez[0], top: 0, room: [false, false], lead: 0, bare: isGone(o.domy.get(vez[0]), 'pramice') }, s));
    kolemMysi = { o, b, m: nova, drobnosti };
  }
  const { m, drobnosti } = kolemMysi;
  const t = policka(m, b);
  const [du, dv] = otocPosun(u - 0.5, v - 0.5, -m.rot[t]!);
  const [x, z] = [(t % MAPKA) + 0.5 + du, Math.floor(t / MAPKA) + 0.5 + dv];
  const e = 0.02;
  const [c, cx, cz] = [naSit(m, x, z), naSit(m, x + e, z), naSit(m, x, z + e)];
  const [a11, a21, a12, a22] = [(cx[0] - c[0]) / e, (cx[1] - c[1]) / e, (cz[0] - c[0]) / e, (cz[1] - c[1]) / e];
  const det = a11 * a22 - a12 * a21 || 1;
  const [gx, gz] = [oko[0] - c[0], oko[2] - c[1]];
  const hit = new THREE.Vector3(x, y, z);
  const from = new THREE.Vector3(x + (a22 * gx - a12 * gz) / det, oko[1], z + (a11 * gz - a21 * gx) / det);
  const ray = new THREE.Ray(from, hit.clone().sub(from).normalize());
  const trim = nearestTrim(drobnosti, ray, hit);
  if (!trim) return null;
  const naRybniku = trim.what === 'rybnik' || trim.what === 'pramice';
  return { trim, m, b: naRybniku ? vez![0] : m.bunka[trim.tile]!, d: naRybniku ? 0 : (trim.side + m.rot[trim.tile]!) % 4 };
}
/** Uklidí drobnost; molo zmizí hned, ne až při další obchůzce břehu. */
export function smazDrobnost(os: Osada, o: Obec, { trim: { what, side }, m, b, d: strana }: NonNullable<ReturnType<typeof drobnostU>>): string | null {
  if (what === 'popinavka' && o.hradby.has(b)) { naHradbe(o, b, zeSides(strana), null); return null; }
  if (what === 'popinavka') { const { vines, ...h } = o.domy.get(b)!; const zbyle = vines?.filter((v) => v.d !== strana); o.domy.set(b, { ...h, ...(zbyle?.length ? { vines: zbyle } : {}) }); return null; }
  for (const c of what === 'molo' || what === 'rybnik' || what === 'pramice' ? os.dum(o, b) : [b]) {
    // Molo zmizí z celé strany domu a každá buňka ji má natočenou po svém.
    const t = what === 'molo' ? m.bunka.indexOf(c) : -1;
    const d = t >= 0 ? (side + m.rot[t]!) % 4 : strana;
    const { shore, ...h } = o.domy.get(c)!;
    const zbyle = shore?.filter((e) => what !== 'molo' || e.d !== d || e.kind === 'kolo');
    o.domy.set(c, { ...h, gone: (h.gone ?? 0) | trimBit(what, d), ...(zbyle?.length ? { shore: zbyle } : {}) });
  }
  if (what === 'rybnik') o.rybniky.delete(b);
  return null;
}

/** Věc nebo plot co nejblíž místu, na které se ukazuje. */
export function vecU(os: Osada, o: Obec, { b, u, v }: Bodik): { co: 'veci' | 'ploty'; klic: number; k: number } | null {
  const [x, y] = [u - 0.5, v - 0.5];
  // Hrany buňky: 0 nahoře, 1 vpravo, 2 dole, 3 vlevo; vzdálenost od kraje.
  const kraje = [v, 1 - u, 1 - v, u];
  let best: { co: 'veci' | 'ploty'; klic: number; k: number; dal: number } | null = null;
  const zkus = (co: 'veci' | 'ploty', key: number, k: number, dal: number): void => { if (o[co].has(key) && dal < (best?.dal ?? 0.45)) best = { co, klic: key, k, dal }; };
  for (let e = 0; e < 4; e++) { zkus('ploty', hrana(os, b, e), e, kraje[e]!); zkus('veci', b * SLOTS + doSides(e), doSides(e), Math.abs(kraje[e]! - 0.18)); }
  for (let k = CENTER; k < SLOTS; k++) zkus('veci', b * SLOTS + k, k, Math.hypot(x, y) * 0.7);
  return best;
}
export function smazVec(os: Osada, o: Obec, b: number, t: NonNullable<ReturnType<typeof vecU>>): string | null {
  if (t.co === 'ploty') { o.ploty.delete(t.klic); return null; }
  // Schodiště mezi střechami patří domu, mapka proto musí být celého domu a strana je v ní natočená.
  if (o.domy.has(b)) return o.veci.delete(t.klic) ? null : 'Tady nic není.';
  return prikaz(os, o, [b], (_, m) => ({ type: 'clutter', tile: m.pole[0]!, slot: t.k, kind: null }), 3);
}
/** Smaže, co na buňce je: vybavení, stavbu, most, rostliny, nakonec cestu. naMost = myš míří na mostovku. */
export function smazBunku(os: Osada, o: Obec, b: number, cely: boolean, naMost: boolean): string | null {
  const most = mostNad(o, b);
  const veci = uklidVybaveni(os, o, [b], false) === null;
  if (o.hradby.has(b)) { smazHradbu(os, o, b); return null; }
  if (!cely && o.domy.get(b)?.frozen) return FROZEN;
  if (o.domy.has(b)) { os.smaz(o, b, cely); uklid(os, o); return null; }
  if (most && naMost) return smazZMostu(os, o, b);
  if (veci) return null;
  if (o.stromy.delete(b) || o.skaly.delete(b)) { o.skaly.delete(b); return null; }
  if (o.cesty.has(b)) return os.poloz(o, b, null);
  return most ? smazZMostu(os, o, b) : 'Tady nic není.';
}

// ---------------------------------------------------------------- nábřeží v terénu

/** Jak vysoko leží dlažba nábřeží, i s šikmými kraji a zapuštěnými schody. */
export function dlazby(os: Osada, o: Obec): Map<number, Dlazba> {
  const out = new Map<number, Dlazba>();
  if (o.nabrezi.size === 0) return out;
  const kolem = new Set<number>();
  for (const b of o.nabrezi.keys()) for (const j of os.g.sousedi[b]!) if (j >= 0 && !o.nabrezi.has(j)) kolem.add(j);
  const schody = new Set([...o.veci].filter(([, kind]) => os.rules.clutter.items[kind]?.cut).map(([k]) => Math.floor(k / SLOTS)));
  for (const b of [...o.nabrezi.keys(), ...kolem]) {
    const h = o.nabrezi.get(b);
    if (h !== undefined && !schody.has(b)) { out.set(b, { h: h * VYSKA }); continue; }
    const m = os.mapka([b])!;
    const w = os.nahraj(m, o);
    const [x, y] = xy(m.pole[0]!);
    const roh = w.bevels[m.pole[0]!]!;
    if (roh) { const [dx, dy] = [roh === 1 || roh === 4 ? -1 : 1, roh <= 2 ? -1 : 1]; const n = [m.bunka[y * S + x + dx]!, m.bunka[(y + dy) * S + x]!].map((c) => o.nabrezi.get(c)).find((q) => q !== undefined); if (n !== undefined) out.set(b, { h: n * VYSKA, roh: roh - 1 }); }
    else if (schody.has(b)) out.set(b, { h: (h ?? 0) * VYSKA, pole: Array.from({ length: SUB * SUB }, (_, i) => w.ground(x + ((i % SUB) + 0.5) / SUB, y + (Math.floor(i / SUB) + 0.5) / SUB)) });
  }
  return out;
}
/** Nábřeží, které zasypala zem, přestane být potřeba. Vrátí, jestli nějaké zmizelo. */
export function zasypana(os: Osada, o: Obec, urovne: Int8Array): number[] { return [...o.nabrezi].filter(([b, h]) => Math.min(...os.g.quads[b]!.map((p) => urovne[p]!)) >= h).map(([b]) => b); }
