import { Heap } from '../sim/lakes';
import { LEVEL_H, OUTER_LEVEL } from '../sim/constants';
import { Rng } from '../sim/rng';
import type { Fill, Gully, Moat, Terraces, Trim } from '../sim/shaping';
import { BATTLEMENT, footMiddle, HEIGHTS, isFort, isPassage, isWaterGate, riseOf } from '../sim/walls';
import type { Mrizka } from './generator';
import { type Krajina, stredBunky, type Teren, uroven } from './krajina';
import { MAPKA } from './mapka';
import type { Obec, Osada } from './osada';
import type { Bod } from './sit';

/**
 * Příkop, oříznutí svahu, vyplnění, terasy a samotekoucí koryto na libovolné síti. Pravidla i volby jsou stejné jako v src/sim/shaping.ts,
 * jen místo čtverců a bodů mapy pracují s buňkami a uzly. Funkce nic nemění, spočítají tvar pro náhled i pro provedení.
 */
export interface Tvar {
  /** Uzel → nová úroveň. */
  uzly: Map<number, number>;
  puda?: { bunky: number[]; soil: string };
  /** Buňky, na kterých má stát hradba. */
  hradby?: number[];
  vysky?: { b: number; high: number }[];
  pramen?: number;
  /** Uzly dna koryta, po kterých voda poteče. */
  cesta?: number[];
  zprava?: string;
}
/** Místo tvaru důvod, proč to nejde. */
export type Vytvarovano = Tvar | string;
export interface Misto { os: Osada; obec: Obec; teren: Teren; krajina: Krajina }

/** Sousedství sítě přes hrany i přes rohy. */
interface Sousedi { bunky: number[][]; uzly8: number[][]; uzly4: number[][]; bunky8: number[][] }
const hotove = new WeakMap<Mrizka, Sousedi>();
export function sousedi(g: Mrizka): Sousedi {
  const old = hotove.get(g);
  if (old) return old;
  const bunky: number[][] = g.P.map(() => []);
  g.quads.forEach((q, i) => { for (const p of q) bunky[p]!.push(i); });
  const [u8, u4] = [g.P.map(() => new Set<number>()), g.P.map(() => new Set<number>())];
  for (const q of g.quads) q.forEach((a, k) => { for (const b of q) if (a !== b) u8[a]!.add(b); const b = q[(k + 1) % 4]!; u4[a]!.add(b); u4[b]!.add(a); });
  const out = { bunky, uzly8: u8.map((s) => [...s]), uzly4: u4.map((s) => [...s]), bunky8: g.quads.map((q, i) => [...new Set(q.flatMap((p) => bunky[p]!))].filter((j) => j !== i)) };
  hotove.set(g, out);
  return out;
}

const jenZmeny = (t: Teren, now: Map<number, number>): Map<number, number> => new Map([...now].filter(([p, l]) => t.urovne[p] !== l).sort((a, b) => a[0] - b[0]));
const hradba = (o: Obec, b: number): boolean => isFort(o.hradby.get(b)?.s ?? null);
const stoji = (o: Obec, b: number): boolean => o.domy.has(b) || o.hradby.has(b);

/** Celá souvislá hradba, ke které buňka patří. */
export function beh(os: Osada, o: Obec, b: number): Set<number> {
  if (b < 0 || !hradba(o, b)) return new Set();
  const { bunky8 } = sousedi(os.g);
  const run = new Set([b]);
  for (const c of run) for (const j of bunky8[c]!) if (hradba(o, j)) run.add(j);
  return run;
}

// ---------------------------------------------------------------- pás podél hradby

interface Pas { dal: Map<number, number>; pata: Map<number, number>; uzavrena: boolean; casti: { uzly: number[]; venku: boolean; blizko: number }[]; podrz(kopat: Set<number>): void }
function pas({ os: { g }, obec, teren }: Misto, run: Set<number>, cast: Set<number>, dosah: number, [x, z]: Bod, konce: boolean): Pas {
  const { bunky, uzly8, uzly4, bunky8 } = sousedi(g);
  // Co je venku: kam se dá od kraje sítě dojít, aniž by se hradba překročila.
  const venku = new Set<number>();
  g.sousedi.forEach((l, i) => { if (!run.has(i) && l.some((j) => j < 0)) venku.add(i); });
  for (const i of venku) for (const j of g.sousedi[i]!) if (j >= 0 && !run.has(j)) venku.add(j);
  const [dal, pata] = [new Map<number, number>(), new Map<number, number>()];
  for (const b of cast) {
    const q = g.quads[b]!;
    const top = Math.max(...q.map((p) => teren.urovne[p]!));
    for (const p of q) { dal.set(p, 0); pata.set(p, Math.min(pata.get(p) ?? Infinity, top)); }
  }
  for (const [p, d] of dal) if (d < dosah) for (const r of uzly8[p]!) { if (g.rim.has(r) || dal.has(r)) continue; dal.set(r, d + 1); pata.set(r, pata.get(p)!); }
  const uzavrena = [...run].some((b) => bunky8[b]!.some((j) => !run.has(j) && !venku.has(j)));
  const spicky = uzavrena && cast.size === run.size ? [] : [...cast].flatMap((b) => {
    const l = bunky8[b]!.filter((j) => cast.has(j));
    if (l.length !== 1) return [];
    const [a, c] = [stredBunky(g, b), stredBunky(g, l[0]!)];
    return [{ a, d: [c[0] - a[0], c[1] - a[1]] }];
  });
  const zaKoncem = ([i, j]: Bod): boolean => konce && spicky.some(({ a, d }) => Math.hypot(i - a[0], j - a[1]) <= dosah + 2 && (i - a[0]) * d[0]! + (j - a[1]) * d[1]! < -0.1);
  const smi = (p: number, d: number): boolean => {
    if (g.rim.has(p) || zaKoncem(g.P[p]!)) return false;
    const l = bunky[p]!;
    return d === 0 ? l.every((b) => !stoji(obec, b) || run.has(b)) && l.some((b) => !run.has(b)) : l.every((b) => !stoji(obec, b));
  };
  const volne = new Set([...dal].filter(([p, d]) => smi(p, d)).map(([p]) => p));
  /** Vede mezi dvěma sousedními uzly zeď? */
  const pres = (p: number, r: number): boolean => { const l = bunky[p]!.filter((b) => bunky[r]!.includes(b)); return l.length === 2 && l.every((b) => run.has(b)); };
  const casti: Pas['casti'] = [];
  const seen = new Set<number>();
  for (const p of volne) {
    if (seen.has(p)) continue;
    seen.add(p);
    const uzly = [p];
    for (const r of uzly) for (const n of uzly4[r]!) if (volne.has(n) && !seen.has(n) && !pres(r, n)) { seen.add(n); uzly.push(n); }
    casti.push({ uzly, venku: uzly.some((r) => bunky[r]!.some((b) => venku.has(b))), blizko: Math.min(...uzly.map((r) => Math.hypot(g.P[r]![0] - x, g.P[r]![1] - z))) });
  }
  casti.sort((a, b) => a.blizko - b.blizko);
  const podrz = (kopat: Set<number>): void => {
    for (const b of run) { const vlastni = g.quads[b]!.filter((p) => !bunky[p]!.every((j) => run.has(j))); if (vlastni.every((p) => kopat.has(p))) vlastni.forEach((p) => kopat.delete(p)); }
  };
  return { dal, pata, uzavrena, casti, podrz };
}

// ---------------------------------------------------------------- příkop a oříznutí

export function prikop(m: Misto, b: number, bod: Bod, v: Moat): Vytvarovano {
  const { os, obec, teren } = m;
  const { g } = os;
  const { bunky } = sousedi(g);
  const run = beh(os, obec, b);
  if (run.size === 0) return 'Klikni na hradbu, kolem které má příkop vést.';
  const kolmo = v.gap === 0;
  const dosah = kolmo ? Math.max(1, v.width) : 1 + v.gap + v.width;
  const p = pas(m, run, run, dosah, bod, v.side !== 'both');
  const kope = (u: number): boolean => { const d = p.dal.get(u)!; return kolmo ? d <= v.width : d >= 1 + v.gap; };
  /** Strana, kde smí stěna příkopu jít kolmo dolů; na druhé by hradba neměla na čem stát. */
  const hlavni = (q: Pas, c: Pas['casti'][number]): boolean => (q.uzavrena ? c.venku : c === q.casti[0]);
  const kopat = new Set<number>();
  for (const c of p.casti) if (v.side === 'both' || (v.side === 'outer') === hlavni(p, c)) c.uzly.filter(kope).forEach((u) => kopat.add(u));
  if (kolmo && v.side === 'both') {
    const q = p.uzavrena ? p : pas(m, run, run, 1, bod, true);
    const drzi = new Set(q.casti.filter((c) => hlavni(q, c)).flatMap((c) => c.uzly));
    for (const u of [...kopat]) if (p.dal.get(u) === 0 && !drzi.has(u)) kopat.delete(u);
    if (v.width === 0) for (const c of q.casti) if (!hlavni(q, c)) c.uzly.forEach((u) => { if (q.dal.get(u) === 1) kopat.add(u); });
  }
  if (v.dam) for (const c of run) {
    const f = obec.hradby.get(c)!;
    if (!isPassage({ ...f.s, at: f.at }) || isWaterGate(f.s)) continue;
    for (const smer of f.s.dir === 0 ? [0, 2] : [1, 3]) {
      let n: { b: number; r: number } | null = { b: c, r: f.rot };
      for (let k = 0; n && k <= dosah + 1; k++) { g.quads[n.b]!.forEach((u) => kopat.delete(u)); n = os.prejdi(n, smer); }
    }
  }
  p.podrz(kopat);
  if (kopat.size === 0) return v.side === 'inner' && !p.uzavrena ? 'Na druhé straně hradby není pro příkop místo.' : 'Kolem téhle hradby není pro příkop místo.';
  const vysky = [...kopat].map((u) => p.pata.get(u)!).sort((a, c) => a - c);
  // Pár nejnižších míst se přeskočí, jinak by jediný důlek stáhl celé dno dolů.
  const dno = vysky[Math.floor(vysky.length / 10)]! - v.depth;
  const uzly = jenZmeny(teren, new Map([...kopat].map((u) => [u, uroven(Math.min(teren.urovne[u]!, v.even ? dno : p.pata.get(u)! - v.depth))])));
  const dnem = new Set<number>();
  for (const u of kopat) for (const c of bunky[u]!) if (!stoji(obec, c) || run.has(c)) dnem.add(c);
  const prvni = Object.keys(os.rules.soils)[0]!;
  if (uzly.size === 0 && [...dnem].every((c) => (teren.pudy.get(c) ?? prvni) === v.lining || v.lining === null)) return 'Takový příkop už tu je.';
  return { uzly, ...(v.lining && os.rules.soils[v.lining] ? { puda: { bunky: [...dnem], soil: v.lining } } : {}), ...(!v.even && vysky[vysky.length - 1]! > vysky[0]! ? { zprava: 'Dno příkopu sleduje svah, voda steče k jeho nejnižšímu místu.' } : {}) };
}

/** Rovný úsek hradby, na kterém buňka leží. */
function rovne(os: Osada, run: Set<number>, b: number): Set<number> {
  const jdi = (e: number): number[] => { const out: number[] = []; for (let n = os.prejdi({ b, r: 0 }, e); n && run.has(n.b) && n.b !== b && !out.includes(n.b); n = os.prejdi(n, e)) out.push(n.b); return out; };
  const [podel, pres] = [[...jdi(0), ...jdi(2)], [...jdi(1), ...jdi(3)]];
  return new Set([b, ...(podel.length >= pres.length ? podel : pres)]);
}

export function orizni(m: Misto, b: number, bod: Bod, v: Trim): Vytvarovano {
  const { os, obec, teren } = m;
  const run = beh(os, obec, b);
  if (run.size === 0) return 'Klikni na hradbu, která má svah oříznout.';
  const p = pas(m, run, v.whole ? run : rovne(os, run, b), v.reach, bod, true);
  const { uzly4 } = sousedi(os.g);
  const na = new Map<number, number>();
  for (const u of p.casti.flatMap((c) => c.uzly).sort((a, c) => p.dal.get(c)! - p.dal.get(a)!)) {
    const d = p.dal.get(u)!;
    na.set(u, Math.min(teren.urovne[u]!, ...uzly4[u]!.filter((o) => p.dal.get(o) === d + 1 && na.has(o)).map((o) => na.get(o)!)));
  }
  const zisk = (c: Pas['casti'][number]): number => c.uzly.reduce((n, u) => n + teren.urovne[u]! - na.get(u)!, 0);
  const cast = v.side === 'click' ? p.casti[0] : [...p.casti].sort((a, c) => zisk(c) - zisk(a))[0];
  if (!cast) return 'U téhle hradby není volný terén.';
  const kopat = new Set(cast.uzly.filter((u) => na.get(u)! < teren.urovne[u]!));
  p.podrz(kopat);
  if (kopat.size === 0) return v.side === 'click' ? 'Na téhle straně hradby žádný svah není.' : 'U téhle hradby není žádný svah k oříznutí.';
  return { uzly: new Map([...kopat].map((u) => [u, na.get(u)!])) };
}

// ---------------------------------------------------------------- vyplnění

const NEJDAL = 24;
export function vypln({ os, obec, teren }: Misto, b: number, v: Fill): Vytvarovano {
  const { g } = os;
  const { bunky, bunky8 } = sousedi(g);
  if (b < 0) return 'Klikni na zem mezi hradbami.';
  if (hradba(obec, b)) return 'Klikni vedle hradby, do prostoru, který se má vyplnit.';
  const rozlij = (uvnitr: (c: number) => boolean): Set<number> => { const out = new Set([b]); for (const c of out) for (const j of g.sousedi[c]!) if (j >= 0 && !hradba(obec, j) && uvnitr(j)) out.add(j); return out; };
  let plocha = rozlij(() => true);
  const uzavrena = [...plocha].every((c) => g.sousedi[c]!.every((j) => j >= 0));
  if (!uzavrena || !v.all) {
    /** Kolik buněk je v daném směru mezi dvěma hradbami. */
    const mezera = (c: number, e: number, max: number): number => {
      let n = 1;
      for (const s of [e, e + 2]) for (let q = os.prejdi({ b: c, r: 0 }, s); ; q = os.prejdi(q, s)) { if (!q || n > max) return Infinity; if (hradba(obec, q.b)) break; n++; }
      return n;
    };
    const tady = Math.min(mezera(b, 0, NEJDAL), mezera(b, 1, NEJDAL));
    if (tady === Infinity) return 'Tohle místo neleží mezi dvěma hradbami.';
    const max = 2 * tady + 1;
    plocha = rozlij((c) => mezera(c, 0, max) <= max || mezera(c, 1, max) <= max);
  }
  const uzly = new Set<number>();
  // Průjezd brány zůstane, kde je, jinak by jím nešlo projít.
  for (const c of plocha) for (const p of g.quads[c]!) if (!g.rim.has(p) && !bunky[p]!.some((j) => { const f = obec.hradby.get(j); return f && isFort(f.s) && isPassage({ ...f.s, at: f.at }); })) uzly.add(p);
  const zdi = new Set<number>();
  for (const c of plocha) for (const j of bunky8[c]!) if (obec.hradby.get(j)?.s.type === 'wall') zdi.add(j);
  const patou = (c: number): number => { const m = os.mapka([c])!; const w = os.nahraj(m, obec); const t = m.pole[0]!; return footMiddle(w, t % MAPKA, Math.floor(t / MAPKA)); };
  const paty = new Map([...zdi].map((c) => [c, patou(c)]));
  const vrsek = (c: number): number => { const { s } = obec.hradby.get(c)!; return Math.max(paty.get(c)!, s.level ?? -Infinity) + riseOf(os.rules.walls[s.kind]!, s.high); };
  const cele = [...zdi].filter((c) => !obec.hradby.get(c)!.s.ruined);
  if (v.level === null && cele.length === 0) return 'Kolem není hradba, podle které by se dala určit výška. Zvol ji posuvníkem.';
  const u = uroven(v.level ?? Math.floor(Math.min(...cele.map(vrsek)) / LEVEL_H + 1e-6));
  const nove = jenZmeny(teren, new Map([...uzly].map((p) => [p, Math.max(u, teren.urovne[p]!)])));
  if (nove.size === 0) return 'Terén už tu tak vysoko je.';
  const vysky = !v.keep ? [] : [...zdi].flatMap((c) => {
    if (!g.quads[c]!.some((p) => nove.has(p)) || u * LEVEL_H <= paty.get(c)!) return [];
    const { s } = obec.hradby.get(c)!;
    const chyba = (high: number): number => Math.abs(Math.max(u * LEVEL_H, s.level ?? -Infinity) + riseOf(os.rules.walls[s.kind]!, high) - vrsek(c));
    const high = HEIGHTS.map((_, h) => h).reduce((a, h) => (chyba(h) < chyba(a) ? h : a), BATTLEMENT);
    return high === s.high ? [] : [{ b: c, high }];
  });
  return { uzly: nove, ...(vysky.length > 0 ? { vysky } : {}), ...(uzavrena ? {} : { zprava: 'Hotovo. Kde pruh mezi hradbami končí, zůstal svah.' }) };
}

// ---------------------------------------------------------------- terasy

/** Osy buňky, na které tažení začalo: u roste podél její první hrany. */
function osy(g: Mrizka, b: number): [Bod, Bod] {
  const q = g.quads[b]!.map((p) => g.P[p]!);
  const u: Bod = [q[1]![0] + q[2]![0] - q[0]![0] - q[3]![0], q[1]![1] + q[2]![1] - q[0]![1] - q[3]![1]];
  const l = Math.hypot(...u) || 1;
  return [[u[0] / l, u[1] / l], [-u[1] / l, u[0] / l]];
}
/** Buňky obdélníku mezi dvěma místy; strany má podle buňky, na které tažení začalo. */
export function obdelnik(g: Mrizka, b: number, od: Bod, po: Bod): number[] {
  const [e, f] = osy(g, b);
  const na = ([x, z]: Bod): Bod => [x * e[0] + z * e[1], x * f[0] + z * f[1]];
  const [p, r] = [na(od), na(po)];
  const mez = [0, 1].map((k) => [Math.min(p[k]!, r[k]!), Math.max(p[k]!, r[k]!)] as const);
  return g.quads.flatMap((_, i) => { const s = na(stredBunky(g, i)); return i === b || mez.every(([lo, hi], k) => s[k]! >= lo - 0.3 && s[k]! <= hi + 0.3) ? [i] : []; });
}

export function terasy({ os: { g }, obec, teren }: Misto, b: number, od: Bod, po: Bod, t: Omit<Terraces, 'x0' | 'y0' | 'x1' | 'y1'>): Vytvarovano {
  const { bunky, bunky8 } = sousedi(g);
  const plocha = new Set(obdelnik(g, b, od, po));
  const uvnitr = new Set<number>();
  for (const c of plocha) for (const p of g.quads[c]!) if (!g.rim.has(p) && bunky[p]!.every((j) => plocha.has(j))) uvnitr.add(p);
  if (uvnitr.size < 4) return 'Táhni přes oblast aspoň 3 × 3 buňky.';
  const [e, f] = osy(g, b);
  const [du, dv] = [(po[0] - od[0]) * e[0] + (po[1] - od[1]) * e[1], (po[0] - od[0]) * f[0] + (po[1] - od[1]) * f[1]];
  /** Podíl cesty od začátku ke konci v ose, −0,5 až 0,5 napříč. */
  const podil = ([x, z]: Bod, [a, c]: Bod, d: number): number => ((x - od[0]) * a + (z - od[1]) * c) / (d || 1);
  const sklon = (o: Bod, d: number): number => { const [lo, hi]: [number[], number[]] = [[], []]; for (const p of uvnitr) { const k = podil(g.P[p]!, o, d); if (k < 0.34) lo.push(teren.urovne[p]!); else if (k > 0.66) hi.push(teren.urovne[p]!); } const avg = (l: number[]): number => l.reduce((n, x) => n + x, 0) / (l.length || 1); return avg(hi) - avg(lo); };
  const [su, sv] = [sklon(e, du), sklon(f, dv)].map(Math.abs) as [number, number];
  const podelU = t.axis === 'auto' ? (Math.abs(su - sv) < 0.3 ? Math.abs(du) >= Math.abs(dv) : su > sv) : t.axis === 'x';
  const [o, d] = podelU ? [e, du] : [f, dv];
  const [no, nd] = podelU ? [f, dv] : [e, du];
  const steps = Math.max(1, Math.min(t.steps, Math.floor(Math.abs(d) / 2)));
  const stupen = (p: Bod): number => Math.min(steps - 1, Math.max(0, Math.floor(podil(p, o, d) * steps)));
  /** Výška země uprostřed začátku (0) nebo konce (1) tahu. */
  const zeme = (k: 0 | 1): number => {
    const [x, z]: Bod = [od[0] + o[0] * d * k + (no[0] * nd) / 2, od[1] + o[1] * d * k + (no[1] * nd) / 2];
    const c = [...plocha].reduce((m, i) => { const [p, r] = stredBunky(g, i); const l = Math.hypot(p - x, r - z); return l < m[0] ? [l, i] as const : m; }, [Infinity, b] as readonly [number, number])[1];
    return Math.min(...g.quads[c]!.map((p) => teren.urovne[p]!));
  };
  const prvni = t.level ?? zeme(0);
  const zdvih = steps < 2 ? 0 : t.rise ?? Math.round((zeme(1) - prvni) / (steps - 1));
  const now = new Map([...uvnitr].map((p) => [p, uroven(prvni + stupen(g.P[p]!) * zdvih)]));
  const zdi: number[] = [];
  for (const c of plocha) {
    const l = g.quads[c]!.map((p) => now.get(p) ?? teren.urovne[p]!);
    const spad = Math.max(...l) - Math.min(...l);
    const lem = bunky8[c]!.some((j) => !plocha.has(j)) || g.quads[c]!.some((p) => g.rim.has(p));
    const jina = obec.domy.has(c) || (obec.hradby.has(c) && obec.hradby.get(c)!.s.type !== 'wall');
    const s = stredBunky(g, c);
    const pruchod = t.ramp && !lem && spad <= 2 && Math.abs(podil(s, no, nd) - 0.5) * Math.abs(nd) < 0.6;
    if (!jina && !pruchod && (spad > 0 || (lem && t.walls === 'all'))) zdi.push(c);
  }
  const uzly = jenZmeny(teren, now);
  const stavet = t.walls === 'none' ? [] : zdi.filter((c) => !obec.hradby.has(c));
  if (uzly.size === 0 && stavet.length === 0) return 'Takové stupně už tu jsou.';
  return { uzly, ...(stavet.length > 0 ? { hradby: stavet } : {}), ...(steps < t.steps ? { zprava: `Vešlo se jen stupňů: ${steps}. Každý potřebuje aspoň 2 buňky.` } : {}) };
}

// ---------------------------------------------------------------- koryto vymleté vodou

/** Z hlubší kotliny než tolik úrovní si voda cestu ven neprorazí. */
const MAX_PRAH = 3;
export function samoKoryto({ os: { g }, obec, teren, krajina }: Misto, bod: Bod, v: Gully): Vytvarovano {
  const { bunky, uzly8 } = sousedi(g);
  const n = g.P.length;
  let start = 0;
  for (let p = 1; p < n; p++) if (Math.hypot(g.P[p]![0] - bod[0], g.P[p]![1] - bod[1]) < Math.hypot(g.P[start]![0] - bod[0], g.P[start]![1] - bod[1])) start = p;
  const more = teren.okoli !== 'drzi';
  if (g.rim.has(start)) return 'Koryto začíná na pevnině.';
  const rng = new Rng(v.seed);
  const [stop, mokro, z] = [new Uint8Array(n), new Uint8Array(n), new Float64Array(n)];
  const { urovne } = teren;
  for (let p = 0; p < n; p++) {
    const hrbol = rng.next();
    if (g.rim.has(p)) { if (more) { z[p] = OUTER_LEVEL * 2; mokro[p] = 1; } else stop[p] = 1; continue; }
    if (bunky[p]!.some((b) => stoji(obec, b) && obec.hradby.get(b)?.s.type !== 'bridge')) stop[p] = 1;
    const [x, y] = g.P[p]!;
    const h = krajina.hladinaV(x, y);
    if (h && h.hladina - krajina.vyskaMista(x, y) > 0.15) mokro[p] = 1;
    z[p] = 0.55 * urovne[p]! + (0.45 * uzly8[p]!.reduce((s, r) => s + urovne[r]!, 0)) / uzly8[p]!.length + 0.9 * v.wild * (hrbol - 0.5);
  }
  if (stop[start]) return 'Tady stojí stavba, koryto začni vedle ní.';
  if (mokro[start]) return 'Tady už voda je, klikni výš na svah.';
  const dal = (a: number, b: number): number => Math.hypot(g.P[a]![0] - g.P[b]![0], g.P[a]![1] - g.P[b]![1]);
  /** Od cílů proti proudu: přes jak vysoké místo a kudy voda z každého uzlu odteče. */
  const zaplav = (cil: (p: number) => boolean): { pres: Float64Array; kam: Int32Array } => {
    const [pres, cena, kam, hotovo, halda] = [new Float64Array(n).fill(Infinity), new Float64Array(n).fill(Infinity), new Int32Array(n).fill(-1), new Uint8Array(n), new Heap()];
    // Halda řadí jen podle výšky; malý přídavek za délku rozhodne na rovině.
    for (let p = 0; p < n; p++) if (cil(p) && !stop[p]) { pres[p] = z[p]!; cena[p] = 0; halda.push(z[p]!, p); }
    for (let q = halda.pop(); q; q = halda.pop()) {
      const p = q[1];
      if (hotovo[p]) continue;
      hotovo[p] = 1;
      for (const r of uzly8[p]!) {
        if (hotovo[r] || stop[r]) continue;
        const o = Math.max(z[r]!, pres[p]!);
        const c = (o > pres[p]! ? 0 : cena[p]!) + dal(p, r);
        if (o < pres[r]! || (o === pres[r]! && c < cena[r]!)) { pres[r] = o; cena[r] = c; kam[r] = p; halda.push(o + c * 1e-6, r); }
      }
    }
    return { pres, kam };
  };
  const proud = (od: number, cil: (p: number) => boolean): { cesta: number[]; konec: boolean } => {
    const { pres, kam } = zaplav(cil);
    const cesta = [od];
    let p = od;
    let plno = Infinity;
    while (!cil(p) && cesta.length < n) {
      if (kam[p]! < 0) return { cesta, konec: false };
      let dalsi = -1;
      if (pres[p]! < plno) {
        let best = 0;
        for (const r of uzly8[p]!) { if (stop[r] || pres[r]! > pres[p]!) continue; const spad = (z[p]! - z[r]!) / dal(p, r); if (spad > best) { best = spad; dalsi = r; } }
        if (dalsi < 0) { if (pres[p]! - z[p]! > MAX_PRAH) return { cesta, konec: false }; plno = pres[p]!; }
      }
      p = dalsi < 0 ? kam[p]! : dalsi;
      cesta.push(p);
    }
    return { cesta, konec: true };
  };
  const dno = new Map<number, number>();
  const sniz = (p: number, l: number): void => { if (!stop[p] && !g.rim.has(p)) dno.set(p, Math.min(dno.get(p) ?? Infinity, uroven(l))); };
  const vykopej = (cesta: number[], sirka: number, nejniz: number): void => {
    let pred = Infinity;
    cesta.forEach((p, i) => {
      const h = urovne[p]!;
      let l = Math.min(pred, h - Math.min(v.depth, 1 + Math.floor(i / 2)));
      if (h >= 0 && pred >= -1) l = Math.max(l, -1);
      l = g.rim.has(p) ? pred : Math.min(pred, Math.max(l, nejniz));
      sniz(p, l);
      if (i >= 3 && sirka > 1) for (const r of uzly8[p]!) if (dal(p, r) <= (sirka === 2 ? 1.15 : 1.7)) sniz(r, l);
      const posledni = cesta[i - 1];
      // Šikmý krok by přehradilo sedlo uprostřed buňky, proto se sníží i nižší z obou rohů vedle.
      if (posledni !== undefined) { const spol = bunky[p]!.filter((b) => bunky[posledni]!.includes(b)); if (spol.length === 1) { const [a, b] = g.quads[spol[0]!]!.filter((r) => r !== p && r !== posledni) as [number, number]; sniz(stop[a] || (!stop[b] && z[b]! < z[a]!) ? b : a, pred); } }
      pred = l;
    });
  };
  const hlavni = proud(start, (p) => mokro[p] === 1);
  if (hlavni.cesta.length < 3) return hlavni.konec ? 'Voda je hned vedle, klikni výš na svah.' : 'Tady je dno kotliny, voda nemá kam téct.';
  vykopej(hlavni.cesta, v.width, -Infinity);
  const koryto = new Set(hlavni.cesta);
  for (let hotovo = 0, pokus = 0; hotovo < v.branches && pokus < 60; pokus++) {
    const u = hlavni.cesta[1 + rng.int(Math.max(1, Math.floor(hlavni.cesta.length * 0.8)))]!;
    const p = rng.int(n);
    const d = dal(p, u);
    if (g.rim.has(p) || stop[p] || mokro[p] || d < 3 || d > 10 || urovne[p]! <= urovne[u]! || dno.has(p) || uzly8[p]!.some((r) => dno.has(r))) continue;
    const vedle = proud(p, (r) => mokro[r] === 1 || koryto.has(r));
    const usti = vedle.cesta[vedle.cesta.length - 1]!;
    if (!vedle.konec || vedle.cesta.length < 4 || !koryto.has(usti)) continue;
    vykopej(vedle.cesta, Math.max(1, v.width - 1), dno.get(usti) ?? -Infinity);
    vedle.cesta.forEach((r) => koryto.add(r));
    hotovo++;
  }
  // Podemleté břehy se sesunou: na buňku nejvýš dvě úrovně.
  const fronta = [...dno.keys()];
  for (const p of fronta) { const l = dno.get(p)! + 2; for (const r of uzly8[p]!) { if (g.rim.has(r) || stop[r] || (dno.get(r) ?? urovne[r]!) <= l) continue; dno.set(r, l); fronta.push(r); } }
  const vyska = (b: number): number => Math.min(...g.quads[b]!.map((p) => dno.get(p) ?? urovne[p]!));
  const pramen = bunky[start]!.filter((b) => !stoji(obec, b)).sort((a, b) => vyska(a) - vyska(b))[0];
  return { uzly: jenZmeny(teren, dno), cesta: [...koryto], ...(v.spring && pramen !== undefined ? { pramen } : {}), ...(hlavni.konec ? {} : { zprava: 'Koryto končí v kotlině, voda v ní udělá jezero.' }) };
}

/** Čáry náhledu: hrany sítě u změněných uzlů v nové výšce. */
export function caryTvaru(g: Mrizka, t: Teren, { uzly, hradby, cesta }: Tvar): number[] {
  const { uzly4 } = sousedi(g);
  const v = (p: number): number => (uzly.get(p) ?? t.urovne[p]!) * LEVEL_H + 0.05;
  const out: number[] = [];
  const usecka = (a: number, b: number, o = 0): void => { out.push(g.P[a]![0], v(a) + o, g.P[a]![1], g.P[b]![0], v(b) + o, g.P[b]![1]); };
  const byla = new Set<string>();
  for (const p of uzly.keys()) for (const r of uzly4[p]!) { const k = p < r ? `${p},${r}` : `${r},${p}`; if (!byla.has(k)) { byla.add(k); usecka(p, r); } }
  for (const b of hradby ?? []) { const q = g.quads[b]!; q.forEach((p, k) => usecka(p, q[(k + 1) % 4]!, 0.35)); }
  if (cesta) for (const p of cesta) out.push(g.P[p]![0], v(p), g.P[p]![1], g.P[p]![0], v(p) + 0.25, g.P[p]![1]);
  return out;
}
