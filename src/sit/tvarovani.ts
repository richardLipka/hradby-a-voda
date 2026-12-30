import { hash } from '../sim/hash';
import { type Mound, moundLift } from '../sim/shaping';
import type { Mrizka } from './generator';
import { rovina, stredBunky, type Teren, uroven, vBunce, zlomky } from './krajina';
import type { Bod } from './sit';

/** Tvarování terénu křivé sítě. Funkce mění jen úrovně uzlů; tah myší se počítá vždy od terénu, jaký byl na jeho začátku. */

/** Uzly do vzdálenosti r; vždy aspoň ten nejbližší. */
export function uzlyKolem(g: Mrizka, [x, z]: Bod, r: number): number[] {
  let [best, least] = [0, Infinity];
  const out: number[] = [];
  g.P.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d <= r) out.push(i); if (d < least) [best, least] = [i, d]; });
  return out.length > 0 ? out : [best];
}
/** Přidá do tahu kopec se středem v bodě; z překrytých platí ten vyšší, takže tažením vznikne hřeben. */
export function pridejKopec(g: Mrizka, tah: Map<number, number>, m: Mound, [x, z]: Bod): void {
  g.P.forEach((p, i) => { const l = moundLift(m, Math.hypot(p[0] - x, p[1] - z)); if (Math.abs(l) > Math.abs(tah.get(i) ?? 0)) tah.set(i, l); });
}
export function sousedniUzly(g: Mrizka): number[][] {
  const out: Set<number>[] = g.P.map(() => new Set());
  for (const q of g.quads) q.forEach((a, k) => { const b = q[(k + 1) % 4]!; out[a]!.add(b); out[b]!.add(a); });
  return out.map((s) => [...s]);
}
/** Buňky, jejichž střed leží v obdélníku mezi dvěma místy. Strany jsou rovnoběžné s obrazovkou; uhel = natočení kamery. */
export function bunkyVObdelniku(g: Mrizka, a: Bod, b: Bod, uhel: number): number[] {
  const [c, n] = [Math.cos(uhel), Math.sin(uhel)];
  const osy = ([x, z]: Bod): Bod => [x * c - z * n, x * n + z * c];
  const [p, q] = [osy(a), osy(b)];
  return g.quads.flatMap((_, i) => { const s = osy(stredBunky(g, i)); return [0, 1].every((k) => s[k]! >= Math.min(p[k]!, q[k]!) && s[k]! <= Math.max(p[k]!, q[k]!)) ? [i] : []; });
}

/** Průměr s okolím; body se srovnávají k sobě, dokud svah není plynulý. */
export function vyhlad(g: Mrizka, urovne: Int8Array, uzly: Iterable<number>): void {
  const okoli = sousedniUzly(g);
  const old = urovne.slice();
  for (const i of uzly) { const l = okoli[i]!; if (l.length > 0) urovne[i] = uroven((old[i]! + l.reduce((n, j) => n + old[j]!, 0)) / (l.length + 1)); }
}
/** Nejkratší cesta po hranách sítě. */
export function cestaUzlu(g: Mrizka, okoli: number[][], a: number, b: number): number[] {
  const [dal, z, ceka] = [new Map([[a, 0]]), new Map<number, number>(), new Set([a])];
  while (ceka.size > 0) {
    let c = -1;
    for (const i of ceka) if (c < 0 || dal.get(i)! < dal.get(c)!) c = i;
    if (c === b) break;
    ceka.delete(c);
    for (const j of okoli[c]!) { const n = dal.get(c)! + Math.hypot(g.P[j]![0] - g.P[c]![0], g.P[j]![1] - g.P[c]![1]); if (n < (dal.get(j) ?? Infinity) - 1e-9) { dal.set(j, n); z.set(j, c); ceka.add(j); } }
  }
  if (!z.has(b)) return [a];
  const out = [b];
  while (out[0] !== a) out.unshift(z.get(out[0]!)!);
  return out;
}
/** Koryto podél cesty. Dno od vyššího konce k nižšímu nikde nestoupá, takže jím voda odteče. */
export function koryto(g: Mrizka, urovne: Int8Array, cesta: readonly number[], hloubka: number, siroke: boolean): void {
  const old = urovne.slice();
  const dolu = old[cesta[0]!]! >= old[cesta[cesta.length - 1]!]! ? cesta : [...cesta].reverse();
  let dno = Infinity;
  const okoli = siroke ? sousedniUzly(g) : null;
  for (const i of dolu) {
    dno = Math.min(dno, old[i]! - hloubka);
    for (const j of okoli ? [i, ...okoli[i]!] : [i]) urovne[j] = uroven(Math.min(urovne[j]!, dno));
  }
}

/** Plynulý šum −1 až 1; délka vlny v dílcích. */
function sum(x: number, z: number, vlna: number, seminko: number): number {
  const [a, b] = [x / vlna, z / vlna];
  const [i, j] = [Math.floor(a), Math.floor(b)];
  const s = (t: number): number => t * t * (3 - 2 * t);
  const at = (p: number, q: number): number => hash((p + 500) * 1009 + q + 500, seminko) * 2 - 1;
  const [u, v] = [s(a - i), s(b - j)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
export interface NahodnaKrajina { vyska: number; vlna: number; seminko: number }
/** Zvlněná krajina, která u okraje klesne ke břehu. */
export function nahodna(g: Mrizka, { vyska, vlna, seminko }: NahodnaKrajina): Int8Array {
  const R = polomer(g);
  return Int8Array.from(g.P, ([x, z]) => {
    const n = sum(x, z, vlna, seminko) * 0.7 + sum(x, z, vlna / 2.3, seminko + 1) * 0.3;
    const kraj = Math.min(1, Math.max(0, (1 - Math.hypot(x, z) / R) * 5));
    return uroven((0.35 + n * 1.1) * vyska * kraj);
  });
}
const polomer = (g: Mrizka): number => Math.max(...g.P.map((p) => Math.hypot(...p)));
export const nejblizsiBunka = (g: Mrizka, x: number, z: number): number => { let [b, d] = [0, Infinity]; g.quads.forEach((_, i) => { const [a, c] = stredBunky(g, i); const e = Math.hypot(a - x, c - z); if (e < d) [b, d] = [i, e]; }); return b; };

/** Hotové terény; přizpůsobí se velikosti a tvaru sítě. */
export const UKAZKY_TERENU: Record<string, (g: Mrizka) => Partial<Teren>> = {
  'Rovina': () => ({}),
  'Jezero v kotlině': (g) => {
    const R = polomer(g);
    return { urovne: Int8Array.from(g.P, ([x, z]) => { const r = Math.hypot(x, z) / R; return uroven(r < 0.22 ? -1 : r < 0.36 ? -1 + ((r - 0.22) / 0.14) * 4 : r < 0.72 ? 3 : 3 - ((r - 0.72) / 0.28) * 3); }), jezera: new Map([[nejblizsiBunka(g, 0, 0), null]]) };
  },
  'Hora s jezírkem': (g) => {
    const R = polomer(g);
    const [a, b] = [R * 0.3, R * 0.12];
    return { urovne: Int8Array.from(g.P, ([x, z]) => { const r = Math.hypot(x + a, z + b) / R; return uroven(r < 0.12 ? 5 : r < 0.24 ? 5 + ((r - 0.12) / 0.12) * 4 : Math.max(0, 9 - ((r - 0.24) / 0.45) * 9)); }), jezera: new Map([[nejblizsiBunka(g, -a, -b), null]]) };
  },
  'Údolí s řekou': (g) => {
    const R = polomer(g);
    const reka = (z: number): number => R * 0.16 * Math.cos((z / R) * 4);
    // Od severu k jihu země klesá, voda proto teče přes celou mapu do moře.
    const urovne = Int8Array.from(g.P, ([x, z]) => { const dno = 3.4 - ((z / R + 1) / 2) * 5; const d = Math.abs(x - reka(z)); return uroven(Math.max(dno, Math.min(dno + 5, dno + (d - 1.1) * 1.3))); });
    const zdroj = g.quads.map((_, i) => i).filter((i) => { const [x, z] = stredBunky(g, i); return Math.abs(x - reka(z)) < 0.9 && z < 0; }).sort((p, q) => stredBunky(g, p)[1] - stredBunky(g, q)[1])[0];
    return { urovne, prameny: new Map(zdroj === undefined ? [] : [[zdroj, 1.6]]) };
  },
  'Zvlněná krajina': (g) => ({ urovne: nahodna(g, { vyska: 6, vlna: 8, seminko: 4 }) }),
};

/** Terén pro rozšířenou síť: na staré části se nezmění nic, nové uzly pokračují ve výšce nejbližšího místa starého okraje. */
export function rozsirTeren(z: Mrizka, t: Teren, g: Mrizka): Teren {
  const urovne = new Int8Array(g.P.length);
  urovne.set(t.urovne);
  const rim = [...z.rim];
  for (let i = z.P.length; i < g.P.length; i++) {
    const [x, y] = g.P[i]!;
    let [best, d] = [rim[0]!, Infinity];
    for (const p of rim) { const e = Math.hypot(z.P[p]![0] - x, z.P[p]![1] - y); if (e < d) [best, d] = [p, e]; }
    urovne[i] = t.urovne[best]!;
  }
  return { ...t, urovne, pudy: new Map(t.pudy), prameny: new Map(t.prameny), jezera: new Map(t.jezera) };
}
/** Táž síť se středem v počátku; hotové terény se měří od středu a rozšířená mapa ho má jinde. */
export function vystred(g: Mrizka): Mrizka {
  const [x, y] = [0, 1].map((c) => { const l = g.P.map((p) => p[c]!); return (Math.min(...l) + Math.max(...l)) / 2; }) as Bod;
  return Math.hypot(x, y) < 0.01 ? g : { ...g, P: g.P.map(([a, b]): Bod => [a - x, b - y]) };
}

/** Přenese terén na jinou síť. Posunuté rohy si výšku nechají, na jiné síti se výška vezme z téhož místa. */
export function prenes(z: Mrizka, t: Teren, g: Mrizka): Teren {
  if (z === g) return t;
  if (z.quads.length === g.quads.length && z.P.length === g.P.length && z.quads.every((q, i) => q.every((p, k) => p === g.quads[i]![k]))) return t;
  const nic = rovina(g);
  const out: Teren = { ...t, urovne: nic.urovne, pudy: nic.pudy, prameny: nic.prameny, jezera: nic.jezera };
  if (t.urovne.some((n) => n !== 0)) {
    let posledni = 0;
    g.P.forEach(([x, y], p) => {
      const b = vBunce(z, posledni, x, y) ? posledni : z.quads.findIndex((_, i) => vBunce(z, i, x, y));
      if (b < 0) { out.urovne[p] = t.urovne[uzlyKolem(z, [x, y], 0)[0]!]!; return; }
      posledni = b;
      const [u, v] = zlomky(z, b, x, y);
      const l = z.quads[b]!.map((q) => t.urovne[q]!);
      out.urovne[p] = uroven((l[0]! * (1 - u) + l[1]! * u) * (1 - v) + (l[3]! * (1 - u) + l[2]! * u) * v);
    });
  }
  if (t.pudy.size > 0) g.quads.forEach((_, i) => { const s = stredBunky(g, i); const b = z.quads.findIndex((_, j) => vBunce(z, j, ...s)); const id = t.pudy.get(b); if (id) out.pudy.set(i, id); });
  for (const k of ['prameny', 'jezera'] as const) for (const [b, n] of t[k]) (out[k] as Map<number, number | null>).set(nejblizsiBunka(g, ...stredBunky(z, b)), n);
  return out;
}
