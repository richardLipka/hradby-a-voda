import { spanOf } from '../sim/bridges';
import { DIRS } from '../sim/constants';
import { flipped, INNER_AUTO, orient } from '../sim/innerWalk';
import { cleanVines, type Vine } from '../sim/houses';
import { carriesGallery, DOOR_AUTO, footprint, galleryAcross, startLevel, structure, WIDE_WATER_GATE } from '../sim/walls';
import type { BuildSpec, Structure, World } from '../sim/world';
import { MAPKA, type Misto } from './mapka';
import type { Obec, Osada } from './osada';
import { doSides } from './mapka';
import { pred as stav, vratZmeny } from './vrstvy';

/**
 * Hradby, věže, brány a padací mosty na libovolné síti. O tom, co kde smí stát a jak to vypadá, rozhoduje kód hry na rovné mapce
 * kolem buňky; tady se jen hlídá, co se na síti nedá narovnat, a pamatuje se natočení.
 */
export interface Dil {
  /** Buňka, od které se stavba počítá. */
  hlavni: number;
  /** Natočení téhle buňky na mapce, ve které stavba vznikla. V ní platí i směry v s. */
  rot: number;
  /** Posun od hlavní buňky, stejný jako ve hře. */
  at: [number, number];
  /** Popínavky na hranách buňky; d je číslo hrany, na natočení mapky tedy nezáleží. */
  vines?: Vine[];
  /** Společné všem buňkám stavby; nemění se, úprava ho vždycky nahradí novým. */
  s: Structure;
}
type Druh = 'wall' | 'tower' | 'gate' | 'bridge';
const S = MAPKA;

/** Stavba, jak vypadá na mapce, kde má buňka natočení rot. */
export function otoc(dil: Dil, rot: number): Structure {
  const out = otocStavbu(dil, rot);
  if (dil.vines) out.vines = dil.vines.map((v) => ({ ...v, d: doSides((v.d - rot + 4) % 4) })).sort((a, b) => a.d - b.d);
  return out;
}
function otocStavbu({ s, at, rot: puvodni }: Dil, rot: number): Structure {
  const q = (rot - puvodni + 4) % 4;
  if (q === 0) return { ...s, at };
  const kolem = ([x, y]: readonly [number, number]): [number, number] => { let v: [number, number] = [x, y]; for (let i = 0; i < q; i++) v = [v[1], -v[0] || 0]; return v; };
  const velka = s.type === 'tower' && s.size === 2;
  // Velká věž a vodní brána přes dva dílky se počítají od severozápadního rohu, a ten je po otočení jinde.
  const all = velka || (s.type === 'gate' && s.size === WIDE_WATER_GATE) ? footprint(s.type, s.size, s.dir).map(kolem) : [];
  const [mx, my] = [Math.min(0, ...all.map((p) => p[0])), Math.min(0, ...all.map((p) => p[1]))];
  const posun = (p: readonly [number, number]): [number, number] => { const [x, y] = kolem(p); return [x - mx, y - my]; };
  const out: Structure = { ...s, at: posun(at) };
  if (s.type === 'gate' || s.type === 'bridge') out.dir = (s.dir + q) % 2;
  if (s.inner !== undefined && s.inner >= 0) out.inner = (s.inner - 2 * q + 8) % 8;
  if (s.type === 'tower' && s.door >= 0) {
    const d = (s.door % 4 - q + 4) % 4;
    // Dveře velké věže mají číslo i podle toho, ve které půlce strany jsou.
    const pul = s.door >= 4 ? 1 : 0;
    const p = velka ? posun(DIRS[(s.door % 4) * 2]![0] === 0 ? [pul, s.door % 4 === 1 ? 1 : 0] : [s.door % 4 === 0 ? 1 : 0, pul]) : [0, 0];
    out.door = d + 4 * (DIRS[d * 2]![0] === 0 ? p[0]! : p[1]!);
  }
  return out;
}

const STRANA: Record<string, number> = { '0,-1': 0, '1,0': 1, '0,1': 2, '-1,0': 3 };
/** Buňky stavby, když její hlavní buňka leží na mapce takhle; null = síť se tu láme nebo končí. */
export function clenove(os: Osada, main: Misto, s: Structure): { b: number; rot: number; at: [number, number] }[] | null {
  const out: { b: number; rot: number; at: [number, number] }[] = [];
  for (const at of footprint(s.type, s.size, s.dir)) {
    const [x, y] = at;
    let n: Misto | null = main;
    if (x !== 0 && y !== 0) {
      const [a, b] = [os.prejdi(main, 1), os.prejdi(main, 2)];
      const [p, q] = [a && os.prejdi(a, 2), b && os.prejdi(b, 1)];
      n = p && q && p.b === q.b && p.r === q.r ? p : null;
    } else if (x !== 0 || y !== 0) n = os.prejdi(main, STRANA[`${x},${y}`]!);
    if (!n || out.some((o) => o.b === n.b)) return null;
    out.push({ b: n.b, rot: n.r, at: [x, y] });
  }
  return out.length === 1 || os.mapka(out.map((c) => c.b), 1) ? out : null;
}
/** Všechny buňky stavby, do které buňka patří. */
export function stavba(o: Obec, i: number): number[] {
  const f = o.hradby.get(i);
  if (!f) return [];
  if (f.s.size === 0 || f.s.type === 'wall' || f.s.type === 'bridge') return [i];
  return [...o.hradby].filter(([, d]) => d.hlavni === f.hlavni).map(([b]) => b);
}
/** Každá stavba jednou, buňky podle pořadí. */
export function stavby(o: Obec): number[][] {
  const out = new Map<number, number[]>();
  for (const [b, d] of o.hradby) { const l = out.get(d.hlavni); if (l) l.push(b); else out.set(d.hlavni, [b]); }
  return [...out.values()].map((l) => l.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
}
export function nahrad(o: Obec, i: number, zmena: Partial<Structure>): void {
  const s = { ...o.hradby.get(i)!.s, ...zmena };
  for (const k of Object.keys(s) as (keyof Structure)[]) if (s[k] === undefined) delete s[k];
  for (const b of stavba(o, i)) o.hradby.set(b, { ...o.hradby.get(b)!, s });
}

export interface Prani extends BuildSpec { /** Brána: natočit napříč k tomu, co by si vybrala sama. */ napric?: boolean; /** Věž rovnou jako trosky. */ ruined?: boolean }
const PROC: Record<Druh, string> = {
  wall: 'Tahle hradba už tu stojí, nebo je místo obsazené.',
  tower: 'Tady věž stát nemůže, místo je obsazené.',
  gate: 'Tady brána stát nemůže, místo je obsazené.',
  bridge: 'Padací most potřebuje z obou stran ochoz, věž nebo patrový dům a aspoň na jedné straně něco vyššího, na čem bude viset.',
};

/** Podle jaké výšky se drží vršek zarovnané hradby, která začíná na téhle buňce. */
export function vrsekOd(os: Osada, o: Obec, i: number, sama: boolean): number {
  const m = os.mapka([i])!;
  return startLevel(os.nahraj(m, o, true), m.pole[0]! % S, Math.floor(m.pole[0]! / S), sama);
}
/** Postaví díl podle pravidel hry; vrátí důvod, proč to nejde. */
export function postavHradbu(os: Osada, o: Obec, i: number, type: Druh, { napric, ruined, ...prani }: Prani): string | null {
  const m = os.mapka([i])!;
  const t = m.pole[0]!;
  const velka = (type === 'tower' || type === 'gate') && prani.size === 2;
  let proc = PROC[type];
  // Velká věž se zkusí na všechny čtyři strany od vybrané buňky.
  for (const od of type === 'tower' && velka ? [t, t - 1, t - S, t - S - 1] : [t]) {
    const w = os.nahraj(m, o, true);
    const [x, y] = [od % S, Math.floor(od / S)];
    const spec: BuildSpec = { ...prani };
    if (napric) spec.dir = 1 - w.completeSpec(type, x, y, spec).dir;
    const pred = w.structures.slice();
    const druhy = pred.map((s) => s?.kind);
    const [n, bylo] = [os.nalozeno!, stav(w, m, os.nalozeno!)];
    w.events.length = 0;
    w.apply({ type: 'build', structure: type, tiles: [od], spec, ruined: type === 'tower' && ruined === true, free: os.zdarma });
    const s = w.structures[od];
    if (!s || s === pred[od] || s.type !== type) { proc = w.events[0]?.text ?? proc; continue; }
    const cast = m.bunka[od]! < 0 ? null : clenove(os, { b: m.bunka[od]!, r: m.rot[od]! }, s);
    const sedi = cast?.every((c) => m.bunka[od + c.at[0] + c.at[1] * S] === c.b);
    if (!cast || !sedi) { proc = `${type === 'tower' ? 'Velká věž potřebuje čtyři buňky kolem jednoho pravidelného rohu' : `Tahle brána potřebuje ${s.size === 4 ? 'dvě buňky' : 'tři buňky'} v řadě`}, tady se síť láme nebo končí.`; continue; }
    const old = o.hradby.get(i);
    if (s.inner !== undefined) s.inner = old?.s.inner ?? INNER_AUTO;
    const nove: Structure = { ...s, at: [0, 0] };
    for (const c of cast) o.hradby.set(c.b, { hlavni: cast.find((k) => k.at[0] === 0 && k.at[1] === 0)!.b, rot: c.rot, at: c.at, s: nove, ...(type === 'wall' && o.hradby.get(c.b)?.vines ? { vines: o.hradby.get(c.b)!.vines! } : {}) });
    vratZmeny(os, m, o, w, n, bylo);
    os.zaplat(o, w);
    prevezmi(os, o, w, m.bunka, druhy, cast.map((c) => c.b));
    srovnejOchozy(os, o);
    uklid(os, o);
    return null;
  }
  return proc;
}
/** Věže a brány, které přebírají materiál z hradby, ho změní s ní. */
function prevezmi(os: Osada, o: Obec, w: World, bunka: Int32Array, druhy: (string | undefined)[], nove: number[]): void {
  const rohy = new Set(nove.flatMap((b) => os.g.quads[b]!));
  w.structures.forEach((s, t) => {
    const b = bunka[t]!;
    // Ochoz tenké hradby pokračuje přes její vrátka a kraje vodní brány.
    const ted = b < 0 || nove.includes(b) ? undefined : o.hradby.get(b)?.s;
    if (s?.type === 'gate' && ted?.type === 'gate' && s.gallery !== ted.gallery && os.g.quads[b]!.some((p) => rohy.has(p))) nahrad(o, b, { gallery: s.gallery });
    if (!s?.auto || b < 0 || s.kind === druhy[t] || nove.includes(b) || !o.hradby.get(b)?.s.auto || !os.g.quads[b]!.some((p) => rohy.has(p))) return;
    nahrad(o, b, { kind: s.kind });
  });
}
/** Ochozy za zdí, které si stranu ještě nevybraly, se srovnají podle celého tahu hradby. */
export function srovnejOchozy(os: Osada, o: Obec): void {
  const list = [...o.hradby].filter(([, d]) => d.s.inner === INNER_AUTO).map(([b]) => b);
  if (list.length > 0) orient(os.hradbyJakoSit(o), list, (t, inner) => nahrad(o, t, { inner }));
}
/** Prohodí stranu ochozu za zdí v celém tahu. */
export function prohod(os: Osada, o: Obec, i: number): boolean {
  if (o.hradby.get(i)?.s.inner === undefined) return false;
  for (const [t, inner] of flipped(os.hradbyJakoSit(o), [i])) nahrad(o, t, { inner });
  return true;
}
/** Otevře nebo zavře bránu, spustí nebo zvedne most. */
export function prepni(o: Obec, i: number): boolean {
  const s = o.hradby.get(i)?.s;
  if (s?.type !== 'gate' && s?.type !== 'bridge') return false;
  if (s.type === 'gate' && s.open && (s.dent ?? 0) >= 1) return false;
  nahrad(o, i, { open: !s.open });
  return true;
}
export function smazHradbu(os: Osada, o: Obec, i: number): boolean {
  const list = stavba(o, i);
  for (const b of list) o.hradby.delete(b);
  if (list.length > 0) uklid(os, o);
  return list.length > 0;
}
/** Padací mosty, kterým zmizela opora, spadnou. Vrátí, kolik jich bylo. */
export function uklid(os: Osada, o: Obec): number {
  let n = 0;
  for (const b of [...o.trosky]) if (!o.domy.has(b)) o.trosky.delete(b);
  for (const [b, d] of [...o.hradby]) {
    if (d.s.type !== 'bridge') continue;
    const m = os.mapka([b])!;
    const t = m.pole[0]!;
    const w = os.nahraj(m, o);
    const s = w.structures[t]!;
    if (!spanOf(w, t % S, Math.floor(t / S), s.size, s.dir)) { o.hradby.delete(b); n++; }
  }
  return n;
}

/** Popínavky na všech buňkách stavby: buňka, hrana a druh. */
const popinavkyStavby = (o: Obec, i: number): [] | [[number, number, string][]] => { const l = stavba(o, i).flatMap((b) => (o.hradby.get(b)!.vines ?? []).map((v): [number, number, string] => [b, v.d, v.kind])); return l.length > 0 ? [l] : []; };
/** Co structure() doplní samo, se neukládá, aby se město vešlo do adresy stránky. */
const SAMO: Partial<Structure> = { ruined: false, wet: 0, open: false, culvert: false, auto: false, size: 0, dir: 0, door: DOOR_AUTO };
export const zapisHradeb = (o: Obec): [number, number, Partial<Structure>, ([number, number, string][])?][] => [...o.hradby].filter(([b, d]) => d.hlavni === b)
  .map(([b, d]) => [b, d.rot, Object.fromEntries(Object.entries(d.s).filter(([k, x]) => k !== 'at' && x !== SAMO[k as keyof Structure])) as Partial<Structure>, ...popinavkyStavby(o, b)]);
/** Přečte uložené hradby; co se na síť nevejde nebo nedává smysl, vynechá. */
export function nactiHradby(os: Osada, o: Obec, x: unknown): void {
  const cele = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < max;
  for (const e of Array.isArray(x) ? x : []) {
    if (!Array.isArray(e) || !cele(e[0], os.g.quads.length) || !cele(e[1], 4) || typeof e[2] !== 'object' || e[2] === null) continue;
    const raw = e[2] as Partial<Structure>;
    if (raw.type !== 'wall' && raw.type !== 'tower' && raw.type !== 'gate' && raw.type !== 'bridge') continue;
    const { house: _, vines: __, ...cista } = raw;
    const s = structure({ ...cista, type: raw.type, at: [0, 0] }, os.rules);
    const cast = clenove(os, { b: e[0], r: e[1] }, s);
    if (!cast || cast.some((c) => o.domy.has(c.b) || o.hradby.has(c.b))) continue;
    for (const c of cast) {
      const vines = cleanVines((Array.isArray(e[3]) ? e[3] : []).flatMap((v: unknown) => (Array.isArray(v) && v[0] === c.b ? [{ d: v[1], kind: v[2] }] : [])));
      o.hradby.set(c.b, { hlavni: e[0], rot: c.rot, at: c.at, s, ...(vines.length > 0 && s.type !== 'bridge' ? { vines } : {}) });
    }
  }
  srovnejOchozy(os, o);
  // Starší města o ochozu na vrátkách nevědí.
  for (const [b, d] of [...o.hradby]) {
    if (d.hlavni !== b || !carriesGallery(d.s) || d.s.gallery) continue;
    const m = os.mapka([b])!;
    if (galleryAcross(os.nahraj(m, o), m.pole[0]! % S, Math.floor(m.pole[0]! / S))) nahrad(o, b, { gallery: true });
  }
  uklid(os, o);
}
