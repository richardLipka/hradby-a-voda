import { DX, SUB } from '../sim/constants';
import { craftOf } from '../sim/crafts';
import { hash } from '../sim/hash';
import { COURT_MAX, floorProblem, houseTile, type HouseTile, setYards, unitTiles } from '../sim/houses';
import { DEFAULT_MOSAIC, MAX_MOSAICS, type Mosaic, sameMosaic } from '../sim/mosaic';
import { frontage, type Frontage, NOTHING, setFrontage, setGround, SQUARE, STREET } from '../sim/roads';
import type { QuayWish } from '../sim/quays';
import type { Rules } from '../sim/rules';
import { armsOn, sideOf, type Walls } from '../sim/innerWalk';
import { isGateSide, isPassage, links, structure } from '../sim/walls';
import { type BuildSpec, type MapFile, type Structure, World } from '../sim/world';
import type { Mesto } from './domy';
import type { Mrizka } from './generator';
import type { Bod } from './sit';
import { type Dno, type Krajina, stredBunky } from './krajina';
import { doSides, KROK, type Mapka, MAPKA, type Misto, zeSides } from './mapka';
import { kopieVrstev, type Nalozeno, nahrajVrstvy, otocDum, prazdneVrstvy, nactiVrstvy, pred, prikaz, vratZmeny, type Vrstvy, zapisVrstev, type ZapisVrstev } from './vrstvy';
import { type Dil, nactiHradby, otoc, zapisHradeb } from './hradby';

/**
 * Domy, cesty a hradby podle pravidel hry na libovolné síti čtyřúhelníků.
 *
 * Pravidla se nepřepisují. Kus sítě kolem domu se rozvine do rovné mapky čtverců, na ní rozhodne kód hry a výsledek se ohne zpátky.
 * Jde to, dokud se kus dá rozvinout bez roztržení; dům přes uzel, kde se potkává jiný počet dílků než čtyři, se proto rozdělí na dva.
 * Co záleží na větším okolí (dvory, náměstí, vchody sousedů), se počítá na celé síti a mapka to dostane hotové.
 *
 * Strany dílku: na mapce 0 sever, 1 východ, 2 jih, 3 západ; v síti hrana k vede z rohu k do k + 1.
 */
export interface Obec extends Vrstvy { domy: Map<number, HouseTile>; /** Druhy cest z roads.json. */ cesty: Map<number, string>; /** Hradby, věže, brány a padací mosty (hradby.ts). */ hradby: Map<number, Dil>; /** Domy postavené rovnou jako trosky. */ trosky: Set<number>; /** Kolik surovin se zaplatilo a kolik přinesli dělníci; na skladě je začátek hry − první + druhé. */ utraceno: Zasoby; natezeno: Zasoby }
export type Zasoby = Record<string, number>
export const prazdna = (): Obec => ({ domy: new Map(), cesty: new Map(), hradby: new Map(), trosky: new Set(), utraceno: {}, natezeno: {}, ...prazdneVrstvy() });
export const kopieObce = (o: Obec): Obec => ({ domy: new Map(o.domy), cesty: new Map(o.cesty), hradby: new Map(o.hradby), trosky: new Set(o.trosky), utraceno: { ...o.utraceno }, natezeno: { ...o.natezeno }, ...kopieVrstev(o) });

export { MAPKA, type Mapka, type Misto } from './mapka';
const NEJVIC = 20;
const PRAZDNA = {} as Mapka;
const S = MAPKA;

export class Osada {
  /** Buňky kolem uzlu. */
  private readonly kolem = new Map<number, number[]>();
  private readonly mapky = new Map<string, Mapka | null>();
  readonly svet: World;
  private zaplatyHotove: number[][] | null = null;
  /** Úrovně uzlů sítě; null = rovina. */
  vysky: Int8Array | null = null;
  /** Odkud berou pravidla hry vodu; null = všude je sucho. */
  voda: Krajina | null = null;
  /** Vzory mozaik, které se kdy na síti objevily; jejich pořadí platí pro všechny mapky. */
  vzory: Mosaic[] = [DEFAULT_MOSAIC];
  /** Staví se zadarmo? Jinak se za stavby platí ze skladu obce. */
  zdarma = true;
  /** Co naposledy položilo nahraj. */
  nalozeno: Nalozeno | null = null;

  /** cislo = číslo nového domu podle buňky; závisí na něm vzhled a délka řady. */
  constructor(readonly g: Mrizka, public rules: Rules, private readonly cislo: (i: number) => number = (i) => i + 1) {
    g.quads.forEach((q, i) => { for (const p of q) { const l = this.kolem.get(p); if (l) l.push(i); else this.kolem.set(p, [i]); } });
    const map: MapFile = { format: 'hradby-mapa', id: 'mapka', name: '', description: '', width: S, height: S, seed: 1, levels: Array.from({ length: S + 1 }, () => '0'.repeat(S + 1)) };
    this.svet = new World(map, rules);
  }

  /** Potkávají se v uzlu právě čtyři buňky a leží uvnitř sítě? */
  pravidelny(p: number): boolean { return !this.g.rim.has(p) && this.kolem.get(p)!.length === 4; }

  /**
   * Souvislý obdélník mezi středy dvou buněk. Měří se v ploše mapy, ne kroky po síti: kolem uzlu, kde se nepotkávají čtyři buňky,
   * vede ke stejnému místu víc různě dlouhých cest a vybraly by se i buňky odjinud. Strany má podle převládajícího směru sítě mezi oběma konci.
   */
  obdelnik(a: number, b: number): number[] {
    if (a === b) return [a];
    const { g } = this;
    this.stredy ??= g.quads.map((q, i) => {
      const [p, r, s, t] = q.map((n) => g.P[n]!) as [Bod, Bod, Bod, Bod];
      // Čtvrtotočka směr hrany nemění, proto se průměruje čtyřnásobek úhlu.
      const uhel = 4 * Math.atan2(r[1] + s[1] - p[1] - t[1], r[0] + s[0] - p[0] - t[0]);
      return { c: stredBunky(g, i), smer: [Math.cos(uhel), Math.sin(uhel)], velka: Math.sqrt(Math.abs((s[0] - p[0]) * (t[1] - r[1]) - (t[0] - r[0]) * (s[1] - p[1])) / 2) };
    });
    const { stredy } = this;
    const [od, po] = [stredy[a]!.c, stredy[b]!.c];
    const [mx, mz, dosah] = [(od[0] + po[0]) / 2, (od[1] + po[1]) / 2, Math.hypot(po[0] - od[0], po[1] - od[1]) / 2 + 0.01];
    let [sx, sz] = [0, 0];
    for (const { c, smer } of stredy) if (Math.hypot(c[0] - mx, c[1] - mz) <= dosah) { sx += smer[0]!; sz += smer[1]!; }
    const f = Math.atan2(sz, sx) / 4;
    const na = ([x, z]: Bod): Bod => [(x - mx) * Math.cos(f) + (z - mz) * Math.sin(f), (z - mz) * Math.cos(f) - (x - mx) * Math.sin(f)];
    const [pu, pv] = na(po).map(Math.abs) as [number, number];
    const uvnitr = new Set(stredy.flatMap(({ c, velka }, i) => { const [u, v] = na(c); const okraj = velka * 0.35; return i === a || i === b || (Math.abs(u) <= pu + okraj && Math.abs(v) <= pv + okraj) ? [i] : []; }));
    let out = this.souvisle(a, uvnitr);
    // Úzký pruh šikmo přes síť nebo záliv na kraji mapy: konce spojí nejpřímější cesta po buňkách.
    if (!out.has(b)) { for (const i of this.spojnice(a, b)) uvnitr.add(i); out = this.souvisle(a, uvnitr); }
    return [...out];
  }
  private stredy: { c: Bod; smer: number[]; velka: number }[] | null = null;
  /** Buňky z výběru, na které se dá z a dojít přes strany. */
  private souvisle(a: number, vyber: ReadonlySet<number>): Set<number> {
    const out = new Set([a]);
    for (const i of out) for (const n of this.g.sousedi[i]!) if (n >= 0 && vyber.has(n)) out.add(n);
    return out;
  }
  private spojnice(a: number, b: number): number[] {
    const stredy = this.stredy!;
    const [[ax, az], [bx, bz]] = [stredy[a]!.c, stredy[b]!.c];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const mimo = ([x, z]: Bod): number => Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l;
    const cena = new Map([[a, 0]]);
    const pred = new Map<number, number>();
    const ceka = new Set([a]);
    while (ceka.size > 0) {
      let i = -1;
      for (const k of ceka) if (i < 0 || cena.get(k)! < cena.get(i)!) i = k;
      ceka.delete(i);
      if (i === b) break;
      for (const n of this.g.sousedi[i]!) {
        if (n < 0) continue;
        const c = cena.get(i)! + Math.hypot(stredy[n]!.c[0] - stredy[i]!.c[0], stredy[n]!.c[1] - stredy[i]!.c[1]) + mimo(stredy[n]!.c);
        if (c < (cena.get(n) ?? Infinity)) { cena.set(n, c); pred.set(n, i); ceka.add(n); }
      }
    }
    const out: number[] = [];
    for (let i: number | undefined = pred.has(b) ? b : undefined; i !== undefined; i = pred.get(i)) out.push(i);
    return out;
  }

  /** Co má obec na skladě. */
  sklad(o: Obec): Zasoby { return Object.fromEntries(Object.entries(this.rules.resources).map(([id, r]) => [id, r.start + (o.natezeno[id] ?? 0) - (o.utraceno[id] ?? 0)])); }
  /** Zapíše obci, co se na mapce zaplatilo. */
  zaplat(o: Obec, w: World): void {
    if (this.zdarma) return;
    for (const [id, r] of Object.entries(this.rules.resources)) { const n = r.start + (o.natezeno[id] ?? 0) - w.stock[id]!; if (n !== 0) o.utraceno[id] = n; else delete o.utraceno[id]; }
  }

  /** Přes stranu e políčka s buňkou m do sousední buňky. */
  prejdi({ b, r }: Misto, e: number): Misto | null {
    const k = (e + r) % 4;
    const j = this.g.sousedi[b]![k]!;
    if (j < 0) return null;
    const [p, q] = [this.g.quads[b]![k]!, this.g.quads[b]![(k + 1) % 4]!];
    const n = this.g.quads[j]!;
    const m = n.findIndex((v, i) => v === q && n[(i + 1) % 4] === p);
    return m < 0 ? null : { b: j, r: (m - e + 6) % 4 };
  }

  /** Rozvine buňky a jejich okolí do vzdálenosti dosah. null = nejde to bez roztržení, nebo je kus moc velký. */
  mapka(bunky: readonly number[], dosah = 5): Mapka | null {
    const key = `${dosah}:${[...bunky].sort((a, b) => a - b).join()}`;
    let m = this.mapky.get(key);
    if (m === undefined) { if (this.mapky.size > 6000 + 4 * this.g.quads.length) this.mapky.clear(); this.mapky.set(key, m = this.rozvin([...bunky].sort((a, b) => a - b), dosah)); }
    return m;
  }

  /** Dá se kus sítě rozvinout? Totéž co mapka(bunky, 1) !== null, jen se nic nestaví. */
  jde(bunky: readonly number[]): boolean { return this.rozvin([...bunky].sort((a, b) => a - b), 0) !== null; }

  /** dosah 0 = jen ověří, že to jde; mapka je pak prázdná. */
  private rozvin(vlastni: number[], dosah: number): Mapka | null {
    const own = new Set(vlastni);
    const W = 256;
    const at = (x: number, y: number): number => (y + 128) * W + x + 128;
    const xy = (t: number): [number, number] => [(t % W) - 128, Math.floor(t / W) - 128];
    const kde = new Map<number, Misto>();
    const doma = new Map<number, number>();
    // Vlastní buňky: každá na jediném políčku a na každém políčku jediná.
    const fronta = [at(0, 0)];
    kde.set(fronta[0]!, { b: vlastni[0]!, r: 0 });
    doma.set(vlastni[0]!, fronta[0]!);
    for (const t of fronta) {
      const [x, y] = xy(t);
      for (let e = 0; e < 4; e++) {
        const n = this.prejdi(kde.get(t)!, e);
        if (!n || !own.has(n.b)) continue;
        const o = at(x + KROK[e]![0], y + KROK[e]![1]);
        if (doma.has(n.b) || kde.has(o)) { if (doma.get(n.b) !== o || kde.get(o)?.b !== n.b) return null; continue; }
        kde.set(o, n); doma.set(n.b, o); fronta.push(o);
        if (Math.abs(x) > NEJVIC || Math.abs(y) > NEJVIC) return null;
      }
    }
    if (doma.size !== own.size) return null;
    const pole = fronta.map(xy);
    const [x0, x1, y0, y1] = [Math.min(...pole.map((p) => p[0])), Math.max(...pole.map((p) => p[0])), Math.min(...pole.map((p) => p[1])), Math.max(...pole.map((p) => p[1]))];
    if (x1 - x0 >= NEJVIC || y1 - y0 >= NEJVIC) return null;
    // Sousedé přes hranu a přes pravidelný roh musí vyjít jednoznačně, kraj sítě taky.
    const kraj = new Set<number>();
    const kruh: number[] = [];
    const pridej = (o: number, n: Misto | null): boolean => {
      if (!n) { if (kde.has(o)) return false; kraj.add(o); return true; }
      const old = kde.get(o);
      if (kraj.has(o) || (old && (old.b !== n.b || old.r !== n.r)) || (!old && own.has(n.b))) return false;
      if (!old) { kde.set(o, n); kruh.push(o); }
      return true;
    };
    for (const t of fronta) { const [x, y] = xy(t); for (let e = 0; e < 4; e++) if (!pridej(at(x + KROK[e]![0], y + KROK[e]![1]), this.prejdi(kde.get(t)!, e))) return null; }
    const rohy: [number, number, number][] = [];
    for (const t of fronta) {
      const [x, y] = xy(t);
      const m = kde.get(t)!;
      for (let c = 0; c < 4; c++) {
        const [a, b] = [KROK[c]!, KROK[(c + 3) % 4]!];
        const o = at(x + a[0] + b[0], y + a[1] + b[1]);
        if (!this.pravidelny(this.g.quads[m.b]![(c + m.r) % 4]!)) { rohy.push([t, c, o]); continue; }
        const n = this.prejdi(m, c);
        const d = n && this.prejdi(n, (c + 3) % 4);
        if (!d || !pridej(o, d)) return null;
      }
    }
    if (dosah === 0) return PRAZDNA;
    // Za nepravidelným rohem leží víc buněk najednou; rozhodne se podle toho, co na nich stojí.
    const jinak = new Map<number, number[]>();
    for (const [t, c, o] of rohy) {
      if (own.has(kde.get(o)?.b ?? -1)) continue;
      const m = kde.get(t)!;
      const choice: number[] = [];
      for (const [e, f] of [[c, (c + 3) % 4], [(c + 3) % 4, c]] as const) {
        const n = this.prejdi(m, e);
        const d = n && this.prejdi(n, f);
        if (!d || own.has(d.b)) continue;
        choice.push(d.b);
        if (!kde.has(o) && !kraj.has(o)) { kde.set(o, d); kruh.push(o); }
      }
      if (choice.length > 0 && kde.has(o) && !kraj.has(o)) jinak.set(o, [...new Set([...jinak.get(o) ?? [], ...choice])]);
    }
    // Hra losuje drobnosti na zdech podle políčka; kdyby každý dům ležel uprostřed, měly by je všechny stejné.
    const posun = (delka: number, sul: number): number => { const mez = Math.max(0, Math.min(4, Math.floor((S - delka) / 2) - 6)); return Math.floor((S - delka) / 2) + Math.floor(hash(vlastni[0]!, sul) * (2 * mez + 1)) - mez; };
    const [ox, oy] = [posun(x1 - x0 + 1, 201) - x0, posun(y1 - y0 + 1, 202) - y0];
    const uvnitr = (x: number, y: number): boolean => x + ox > 0 && y + oy > 0 && x + ox < S - 1 && y + oy < S - 1;
    for (let i = 0, konec = kruh.length, d = 1; d < dosah && i < kruh.length; d++, konec = kruh.length) for (; i < konec; i++) {
      const [x, y] = xy(kruh[i]!);
      for (let e = 0; e < 4; e++) {
        const o = at(x + KROK[e]![0], y + KROK[e]![1]);
        const n = kde.has(o) || kraj.has(o) || !uvnitr(...xy(o)) ? null : this.prejdi(kde.get(kruh[i]!)!, e);
        if (n && !own.has(n.b)) { kde.set(o, n); kruh.push(o); }
      }
    }

    const [bunka, rot, voids] = [new Int32Array(S * S).fill(-1), new Uint8Array(S * S), new Uint8Array(S * S).fill(1)];
    const P = new Float32Array((S + 1) * (S + 1) * 2).fill(NaN);
    const V = new Int32Array((S + 1) * (S + 1)).fill(-1);
    const seams = new Set<number>();
    const naMapku = (t: number): number => { const [x, y] = xy(t); return (y + oy) * S + x + ox; };
    for (const t of [...fronta, ...kruh]) {
      const { b, r } = kde.get(t)!;
      const s = naMapku(t);
      bunka[s] = b; rot[s] = r; voids[s] = 0;
      const [x, y] = [s % S, Math.floor(s / S)];
      const v = [0, 1, S + 2, S + 1].map((o) => y * (S + 1) + x + o);
      const id = v.map((_, c) => this.g.quads[b]![(c + r) % 4]!);
      const sedi = v.every((i, c) => V[i] === -1 || V[i] === id[c]);
      v.forEach((i, c) => {
        if (!this.pravidelny(id[c]!)) seams.add(i);
        if (sedi && V[i] === -1) { V[i] = id[c]!; P.set(this.g.P[id[c]!]!, 2 * i); }
      });
    }
    const [mx0, my0, mx1, my1] = [x0 + ox, y0 + oy, x1 + ox, y1 + oy];
    protahni(P, mx0 - 4, my0 - 4, mx1 + 5, my1 + 5);
    rozlej(V);
    return { bunka, rot, voids, seams, P, V, vlastni: fronta.map((t) => kde.get(t)!.b), pole: fronta.map(naMapku), jinak: new Map([...jinak].map(([t, l]) => [naMapku(t), l])), x0: mx0, y0: my0, x1: mx1, y1: my1 };
  }

  /** Pořadí vzoru mozaiky. */
  vzor(z: Mosaic): number { const i = this.vzory.findIndex((o) => sameMosaic(o, z)); return i >= 0 ? i : this.vzory.push(z) - 1; }

  // ---------------------------------------------------------------- co na síti stojí

  /** Buňky domu, do kterého buňka patří. */
  dum(o: Obec, i: number): number[] {
    const h = o.domy.get(i);
    if (!h) return [];
    const out = [i];
    const seen = new Set(out);
    for (const c of out) for (const j of this.g.sousedi[c]!) {
      const n = j < 0 || seen.has(j) ? undefined : o.domy.get(j);
      if (n?.unit === h.unit && n.style === h.style) { seen.add(j); out.push(j); }
    }
    return out.sort((a, b) => a - b);
  }
  domy(o: Obec): number[][] {
    const seen = new Set<number>();
    const out: number[][] = [];
    for (const i of [...o.domy.keys()].sort((a, b) => a - b)) if (!seen.has(i)) { const d = this.dum(o, i); for (const j of d) seen.add(j); out.push(d); }
    return out;
  }

  /** Dvory, náměstí a strany ochozů na celé síti, stejně jako ve hře na celé mapě. */
  prostranstvi(o: Obec): Prostranstvi {
    const n = this.g.quads.length;
    const [dvur, vnitrek, zem, seen] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    const dvory: Prostranstvi['dvory'] = [];
    const plno = (i: number): boolean => { const f = o.hradby.get(i); return o.domy.has(i) || (f !== undefined && f.s.type !== 'bridge'); };
    for (let s = 0; s < n; s++) {
      if (seen[s] || plno(s)) continue;
      seen[s] = 1;
      const list = [s];
      let [open, gate, domu, zdi] = [false, false, 0, 0];
      for (const i of list) for (const j of this.g.sousedi[i]!) {
        if (j < 0) { open = true; continue; }
        if (plno(j)) { zdi++; if (o.domy.has(j)) domu++; else if (this.pruchod(o, j)) gate = true; continue; }
        if (!seen[j]) { seen[j] = 1; list.push(j); }
      }
      if (open || domu * 2 < zdi) continue;
      dvory.push({ tiles: list, gate });
      for (const i of list) { if (list.length <= COURT_MAX || !gate) vnitrek[i] = 1; if (list.length <= COURT_MAX) dvur[i] = 1; }
    }
    const paved = (i: number): boolean => { const r = o.cesty.get(i); return r !== undefined && !o.domy.has(i) && this.projde(o, i) && this.rules.roads[r]?.half === null; };
    for (const i of o.cesty.keys()) if (paved(i)) zem[i] = Math.max(zem[i]!, STREET);
    for (const i of o.cesty.keys()) {
      if (!paved(i) || this.g.quads[i]!.some((p) => this.g.rim.has(p))) continue;
      const blok = new Set(this.g.quads[i]!.flatMap((p) => this.kolem.get(p)!));
      if ([...blok].every((j) => paved(j) && (o.hradby.get(j)?.s.type ?? 'bridge') === 'bridge')) for (const j of blok) zem[j] = SQUARE;
    }
    return { dvur, vnitrek, dvory, zem, strany: this.strany(o) };
  }
  /** Vede buňkou průjezd brány? */
  pruchod(o: Obec, i: number): boolean { const f = o.hradby.get(i); return f !== undefined && isPassage({ ...f.s, at: f.at }); }

  /** Smí buňkou vést cesta? Mezi hradbami jen branou a pod padacím mostem. */
  projde(o: Obec, i: number): boolean { return !o.hradby.has(i) || o.hradby.get(i)!.s.type === 'bridge' || this.pruchod(o, i); }

  /** Hradby celé sítě pro pravidla ochozů za zdí. Směry má každá buňka podle svého natočení 0. */
  hradbyJakoSit(o: Obec): Walls {
    const ramena = new Map<number, { arms: boolean[]; links: boolean[] }>();
    const kolem = (t: number): { arms: boolean[]; links: boolean[] } => {
      let r = ramena.get(t);
      if (!r) {
        const m = this.mapka([t])!;
        const w = this.nahraj(m, o);
        const [x, y] = [m.pole[0]! % S, Math.floor(m.pole[0]! / S)];
        ramena.set(t, r = { arms: armsOn(w, x, y), links: links(w, x, y) });
      }
      return r;
    };
    const { P, quads } = this.g;
    const spot = (t: number): [number, number] => [0, 1].map((c) => quads[t]!.reduce((n, p) => n + P[p]![c]!, 0) / 4) as [number, number];
    return {
      at: (t) => o.hradby.get(t)?.s ?? null,
      links: (t) => kolem(t).links,
      arms: (t) => kolem(t).arms,
      step: (t, d) => {
        const a = this.prejdi({ b: t, r: 0 }, zeSides(d >> 1));
        const n = a && d % 2 === 1 ? this.prejdi(a, zeSides(((d >> 1) + 1) % 4)) : a;
        return n && [n.b, (d + 4 + 2 * n.r) % 8];
      },
      spot,
      way: (t, d) => {
        const q = quads[t]!;
        const [x, y] = spot(t);
        const k = zeSides(d >> 1);
        const [a, b] = d % 2 === 1 ? [P[q[(k + 1) % 4]!]!, P[q[(k + 1) % 4]!]!] : [P[q[k]!]!, P[q[(k + 1) % 4]!]!];
        const [i, j] = [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y];
        const l = Math.hypot(i, j) || 1;
        return [i / l, j / l];
      },
      houses: (t) => { const [x, y] = spot(t); return [...o.domy.keys()].map(spot).filter(([a, b]) => Math.hypot(a - x, b - y) < 7); },
      center: [0, 0],
    };
  }
  /** Na které straně ramen každého dílu leží ochoz za zdí; z rozvinutého kusu by to u dlouhé hradby nebylo vidět. */
  private strany(o: Obec): Map<number, number[]> {
    const out = new Map<number, number[]>();
    let sit: Walls | null = null;
    for (const [i, { s }] of o.hradby) if (s.inner !== undefined) { sit ??= this.hradbyJakoSit(o); out.set(i, Array.from({ length: 8 }, (_, d) => sideOf(sit!, i, d))); }
    return out;
  }

  /** Které buňky skutečně leží na políčku: přes nepravidelný uzel přednostně volná, aby roh domu nesplynul s cizím. */
  private stoji(m: Mapka, o: Obec, s: number): number { return m.jinak.get(s)?.find((b) => !o.domy.has(b) && !o.hradby.has(b)) ?? m.bunka[s]!; }

  /** Naplní mapku stavbami a cestami; vrátí svět, na který se dají pustit pravidla hry. Platí do dalšího volání. */
  nahraj(m: Mapka, o: Obec, kopie = false, sVodou = kopie): World {
    const w = this.svet;
    w.structures.fill(null);
    w.roads.fill(0);
    w.net = m;
    this.vyskyDo(w, m);
    const kdo = new Int32Array(S * S).fill(-1);
    for (let s = 0; s < S * S; s++) {
      if (m.bunka[s]! < 0) continue;
      const b = kdo[s] = this.stoji(m, o, s);
      const h = o.domy.get(b);
      if (h) { const x = otocDum(h, -m.rot[s]!); w.structures[s] = { ...this.kostra, house: kopie ? structuredClone(x) : x, ...(o.trosky.has(b) ? { ruined: true } : {}) }; }
      else { const f = o.hradby.get(b); if (f) w.structures[s] = otoc(f, m.rot[s]!); }
      const r = o.cesty.get(b);
      if (r !== undefined) w.roads[s] = w.roadIds.indexOf(r) + 1;
    }
    if (!this.zdarma) w.stock = this.sklad(o);
    w.rev.structures++;
    w.rev.roads++;
    this.nalozeno = nahrajVrstvy(this, m, o, w, kdo);
    this.voduDo(w, m, sVodou);
    return w;
  }
  /** Hladina a proud ve čtvercích mapky, aby příkazy hry poznaly břeh. */
  private voduDo(w: World, m: Mapka, chci: boolean): void {
    const { water } = w;
    if (!this.voda || !chci) { if (this.mokra) for (const a of [water.depth, water.qx, water.qy]) a.fill(0); this.mokra = false; return; }
    this.mokra = true;
    for (let s = 0; s < S * S; s++) {
      const [x, y] = [s % S, Math.floor(s / S)];
      const b = m.bunka[s]!;
      // V suché buňce mezi suchými sousedy není co hledat.
      const sucho = b >= 0 && this.voda.hloubka(b) === 0 && this.g.sousedi[b]!.every((j) => j < 0 || this.voda!.hloubka(j) === 0);
      const q = b < 0 ? null : this.g.quads[b]!.map((_, c) => this.g.P[this.g.quads[b]![(c + m.rot[s]!) % 4]!]!);
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const k = (y * SUB + j) * water.nx + x * SUB + i;
        water.qx[k] = 0; water.qy[k] = 0; water.depth[k] = 0;
        if (!q) continue;
        const [u, v] = [(i + 0.5) * DX, (j + 0.5) * DX];
        const at = (c: 0 | 1): number => (q[0]![c]! * (1 - u) + q[1]![c]! * u) * (1 - v) + (q[3]![c]! * (1 - u) + q[2]![c]! * u) * v;
        const p = sucho ? null : this.voda.hladinaV(at(0), at(1));
        const zem = w.ground(x + u, y + v);
        water.bed[k] = zem;
        if (!p || p.hladina - zem <= 0.01) continue;
        water.depth[k] = p.hladina - zem;
        // Osy políčka v síti: proud se do nich promítne.
        const [ax, az, bx, bz] = [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1], q[3]![0] - q[0]![0], q[3]![1] - q[0]![1]];
        const [la, lb] = [Math.hypot(ax, az) || 1, Math.hypot(bx, bz) || 1];
        water.qx[k] = (p.qx * ax + p.qz * az) / la; water.qy[k] = (p.qx * bx + p.qz * bz) / lb;
      }
    }
  }
  private mokra = false;
  /** Terén mapky. Zářezy pod zdmi nemá, protože ani zem sítě se pod nimi neřeže. */
  private vyskyDo(w: World, m: Mapka): void {
    w['cuts'].fill(0);
    w['slants'].fill(0);
    if (this.vysky) for (let i = 0; i < m.V.length; i++) w.levels[i] = m.V[i]! < 0 ? 0 : this.vysky[m.V[i]!]!;
    else w.levels.fill(0);
  }
  /** Jak vysoko stojí vlastní buňky mapky ve vodě: 5 × 5 polí v souřadnicích buňky. Platí pro svět, který vrátilo svetPro. */
  dno(w: World, m: Mapka, jen: (b: number) => boolean = () => true): [number, Dno][] {
    return m.pole.flatMap((t, k): [number, Dno][] => {
      if (!jen(m.vlastni[k]!)) return [];
      const [x, y] = [t % S, Math.floor(t / S)];
      const s = w.structures[t];
      w['refreshTileBed'](x, y);
      const top = new Float64Array(SUB * SUB).fill(-Infinity);
      const pipe = new Float64Array(SUB * SUB);
      const e = SUB - 1;
      const [a, b, c, d] = [w.vertexHeight(x, y), w.vertexHeight(x + 1, y), w.vertexHeight(x + 1, y + 1), w.vertexHeight(x, y + 1)];
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const n = (y * SUB + j) * w.water.nx + x * SUB + i;
        const [u, v] = [[i, j], [e - j, i], [e - i, e - j], [j, e - i]][m.rot[t]!] as [number, number];
        pipe[v * SUB + u] = w.water.pipe[n]!;
        const [fx, fy] = [(i + 0.5) * DX, (j + 0.5) * DX];
        const zem = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + c * fx) * fy;
        if (w.water.bed[n]! > zem + 1e-6) top[v * SUB + u] = w.water.bed[n]!;
      }
      return [[m.vlastni[k]!, { top, pipe: pipe.some((f) => f > 0) ? pipe : null, presne: !s || (s.open && (isPassage(s) || isGateSide(s))), zed: s?.type === 'wall' }]];
    });
  }
  private get kostra() { return (this._kostra ??= structure({ type: 'house' }, this.rules)); }
  private _kostra: ReturnType<typeof structure> | null = null;

  /** Mapka připravená ke kreslení i s dvory a náměstím celé sítě. */
  svetPro(m: Mapka, o: Obec, p: Prostranstvi, vchody?: Vchody, sVodou = false): World {
    const w = this.nahraj(m, o, false, sVodou);
    const sides = p.strany.size > 0 ? new Int8Array(S * S * 8) : null;
    if (sides) w.net = { ...m, sides };
    const [map, inner, zem] = [new Uint8Array(S * S), new Uint8Array(S * S), new Uint8Array(S * S)];
    const kde = new Map<number, number>();
    for (let s = 0; s < S * S; s++) {
      if (m.bunka[s]! < 0) continue;
      const b = this.stoji(m, o, s);
      if (!kde.has(b)) kde.set(b, s);
      map[s] = p.dvur[b]!; inner[s] = p.vnitrek[b]!; zem[s] = p.zem[b] ?? NOTHING;
      const str = sides && p.strany.get(b);
      if (str) for (let d = 0; d < 8; d++) sides[s * 8 + d] = str[(d + 2 * m.rot[s]!) % 8]!;
    }
    // Průjezd se hledá jen do dvora, který je na mapce celý.
    setYards(w, map, inner, p.dvory.filter((d) => d.tiles.every((b) => kde.has(b))).map((d) => ({ tiles: d.tiles.map((b) => kde.get(b)!), gate: d.gate })));
    setGround(w, zem);
    if (vchody) {
      const f: Frontage = { doors: new Set(), rows: new Set() };
      for (let s = 0; s < S * S; s++) if (m.bunka[s]! >= 0) for (let k = 0; k < 4; k++) {
        const id = m.bunka[s]! * 4 + k;
        const d = s * 4 + doSides((k - m.rot[s]! + 4) % 4);
        if (vchody.dvere.has(id)) f.doors.add(d);
        if (vchody.rady.has(id)) f.rows.add(d);
      }
      setFrontage(w, f);
    }
    return w;
  }

  /** Vchody a průčelí jednoho domu nebo věže, jak je vybrala pravidla hry: buňka × 4 + hrana. */
  vchody(w: World, m: Mapka): Vchody {
    const f = frontage(w);
    const own = new Set(m.pole);
    const back = (l: Set<number>): Set<number> => new Set([...l].filter((v) => own.has(v >> 2)).map((v) => { const s = v >> 2; return m.bunka[s]! * 4 + ((zeSides(v & 3) + m.rot[s]!) % 4); }));
    return { dvere: back(f.doors), rady: back(f.rows) };
  }

  /** Řemeslo domu na mapce; null = žádné. */
  remeslo(w: World, m: Mapka): string | null { return craftOf(w, m.pole[0]! % S, Math.floor(m.pole[0]! / S)); }

  /** Rozdělí celou síť na co největší rovné záplaty; cesty na nich mají souvislý vzor dlažby. */
  zaplaty(): number[][] { return (this.zaplatyHotove ??= this.kusy(() => true, () => true)); }
  /** Souvislé kusy z vybraných buněk, které se dají rozvinout bez roztržení. */
  kusy(ma: (b: number) => boolean, spolu: (a: number, b: number) => boolean, nejvic = 36): number[][] {
    const kam = new Uint8Array(this.g.quads.length);
    const out: number[][] = [];
    for (let i = 0; i < kam.length; i++) {
      if (kam[i] || !ma(i)) continue;
      const list = [i];
      kam[i] = 1;
      const zkus = [i];
      for (const c of zkus) for (const j of this.g.sousedi[c]!) {
        if (j < 0 || kam[j] || !ma(j) || !spolu(c, j) || list.length >= nejvic || !this.jde([...list, j])) continue;
        list.push(j); zkus.push(j); kam[j] = 1;
      }
      out.push(list.sort((a, b) => a - b));
    }
    return out;
  }

  // ---------------------------------------------------------------- stavění

  private noveCislo(o: Obec, i: number): number {
    const used = new Set([...o.domy.values()].map((h) => h.unit));
    let u = this.cislo(i);
    while (used.has(u)) u += 1e5;
    return u;
  }

  /** Postaví dům nebo přidá podlaží podle pravidel hry; vrátí důvod, proč to nejde. */
  postav(o: Obec, i: number, spec: BuildSpec, trosky = false): string | null {
    // Trosky nová stavba nahradí; na stojící dům se trosky postavit nedají.
    const old = o.trosky.has(i) ? undefined : o.domy.get(i);
    if (trosky && old) return 'Tady už dům stojí.';
    const m = this.mapka([i])!;
    const w = this.nahraj(m, o, true);
    const t = m.pole[0]!;
    const [n, p] = [this.nalozeno!, pred(w, m, this.nalozeno!)];
    w.events.length = 0;
    w.apply({ type: 'build', structure: 'house', tiles: [t], spec, ruined: trosky, free: this.zdarma });
    const h = w.structures[t]?.house;
    const [e] = w.events;
    if (!h || (!old && (w.structures[t]!.ruined === true) !== trosky) || (e && (!old || h.floors.length === old.floors.length))) return e?.text ?? 'Tady stavět nejde.';
    delete h.shore;
    vratZmeny(this, m, o, w, n, p);
    this.zaplat(o, w);
    if (trosky) o.trosky.add(i); else o.trosky.delete(i);
    if (old) { o.domy.set(i, { ...old, floors: h.floors }); return null; }
    // Ke kterým domům se nová buňka přidala, řekla pravidla; jestli se spojený dům dá rozvinout, řekne síť.
    const kin = new Set(unitTiles(w, t % S, Math.floor(t / S)).map(([x, y]) => m.bunka[y * S + x]!).filter((b) => b !== i));
    const all = [...new Set([i, ...[...kin].flatMap((b) => this.dum(o, b))])];
    o.domy.set(i, h);
    if (kin.size > 0 && this.mapka(all, 1)) {
      // Číslo zůstane po domu, ke kterému se přidalo; nové dostane, když by splynulo s jiným sousedem.
      const unit = [...kin].some((b) => o.domy.get(b)!.unit === h.unit) ? h.unit : this.noveCislo(o, i);
      for (const b of all) o.domy.set(b, { ...o.domy.get(b)!, unit });
    } else h.unit = this.noveCislo({ ...o, domy: new Map([...o.domy].filter(([b]) => b !== i)) }, i);
    return null;
  }

  /** Strhne horní podlaží, nebo celý dům; pod nejmenší výšku zástavby padne buňka celá. Bez domu odstraní cestu. */
  smaz(o: Obec, i: number, cely = false): void {
    const h = o.domy.get(i);
    if (!h) { this.poloz(o, i, null); return; }
    if (cely) { for (const b of this.dum(o, i)) o.domy.delete(b); return; }
    if (h.floors.length <= this.rules.houses.styles[h.style]!.minFloors) { o.domy.delete(i); return; }
    // Lodžie, která zůstane nahoře, se zazdí; houseTile ji i s dveřmi strženého patra vynechá.
    o.domy.set(i, houseTile({ ...h, floors: h.floors.slice(0, -1) }, this.rules));
  }

  /** Položí cestu; null ji odstraní. Pod domem se cesta nemění. */
  poloz(o: Obec, i: number, cesta: string | null): string | null {
    if (o.domy.has(i)) return 'Tady stojí dům.';
    if (cesta !== null && !this.projde(o, i)) return 'Tady stojí hradba. Cesta projde jen branou nebo pod padacím mostem.';
    if (cesta === null) { o.cesty.delete(i); o.nabrezi.delete(i); o.mozaiky.delete(i); } else o.cesty.set(i, cesta);
    return null;
  }
  /** Vydláždí buňky i s mozaikou a nábřežím; cesta null je odstraní. Vrací důvod, když nejde ani jedna. */
  vydlazdi(o: Obec, bunky: readonly number[], cesta: string | null, jak: { mosaic: Mosaic; quay: QuayWish; quayLevel: number | null }): string | null {
    let proc: string | null = 'Tady to tak už je.';
    let hotovo = false;
    if (cesta !== null && this.rules.roads[cesta]?.look === 'mosaic' && !this.uvolniVzor(o, jak.mosaic)) return `Na mapě už je ${MAX_MOSAICS} různých mozaik, další vzor se nevejde.`;
    const zbyva = new Set<number>();
    for (const i of bunky) {
      const ne = o.domy.has(i) ? 'Tady stojí dům.' : cesta !== null && !this.projde(o, i) ? 'Tady stojí hradba. Cesta projde jen branou nebo pod padacím mostem.' : null;
      if (ne) proc = ne; else zbyva.add(i);
    }
    // Buňka celá pod vodou přebírá výšku nábřeží od sousedky, proto se projdou znovu, dokud nějaká přibývá.
    for (let znovu = true; znovu && zbyva.size > 0;) {
      znovu = false;
      for (const i of [...zbyva]) {
        const p = prikaz(this, o, [i], (_w, m) => ({ type: 'road', tiles: [m.pole[0]!], road: cesta, mosaic: jak.mosaic, quay: jak.quay, quayLevel: jak.quayLevel }));
        if (p === null) hotovo = true;
        if (o.nabrezi.has(i)) { zbyva.delete(i); znovu = true; }
      }
    }
    return hotovo ? null : proc;
  }
  /** Najde místo pro vzor; vzory, které už na síti nikde nejsou, přitom zahodí. */
  private uvolniVzor(o: Obec, z: Mosaic): boolean {
    if (this.vzory.some((e) => sameMosaic(e, z))) return true;
    if (this.vzory.length >= MAX_MOSAICS) {
      const nove: Mosaic[] = [DEFAULT_MOSAIC];
      for (const e of o.mozaiky.values()) if (!nove.some((q) => sameMosaic(q, e))) nove.push(e);
      this.vzory = nove;
    }
    if (this.vzory.length >= MAX_MOSAICS) return false;
    this.vzory.push(z);
    return true;
  }

  /** Z rozvržení zkušebního města udělá domy a ulice hry. */
  zMesta(mesto: Mesto, v: { zastavba: string; material: string; ulice: string }): Obec {
    const o = prazdna();
    for (const i of mesto.ulice) o.cesty.set(i, v.ulice);
    const { styles, materials } = this.rules.houses;
    const rule = styles[v.zastavba]!;
    const skupiny = new Map<number, number[]>();
    mesto.podlazi.forEach((n, i) => { if (n > 0) { const u = mesto.dum[i]!; skupiny.set(u, [...skupiny.get(u) ?? [], i]); } });
    for (const [u, list] of skupiny) {
      const smes = rule.look === 'desert' ? ['hlina', 'hlina', 'kamen'] : rule.rank === 'village' ? ['hrazdeni', 'hrazdeni', 'drevo'] : rule.rank === 'town' ? ['hrazdeni', 'hrazdeni', 'cihla', 'kamen'] : ['kamen'];
      const horni = v.material === SMES ? smes[Math.floor(hash(u, 7) * smes.length)]! : v.material;
      const dolni = v.material === SMES && rule.rank === 'town' && hash(u, 8) < 0.7 ? 'kamen' : horni;
      let part: number[] = [];
      let unit = 0;
      for (const i of list) {
        const h = houseTile({ style: v.zastavba, floors: [materials[dolni] ? dolni : Object.keys(materials)[0]!] }, this.rules);
        while (h.floors.length < mesto.podlazi[i]! && !floorProblem(this.rules, h, horni)) h.floors.push(horni);
        // Dům nesmí být delší, než zástavba dovolí, ani se zlomit přes nepravidelný uzel.
        if (part.length >= Math.max(1, rule.tiles) || !this.jde([...part, i])) part = [];
        part.push(i);
        if (part.length === 1) unit = i + 1;
        o.domy.set(i, { ...h, unit });
      }
    }
    return o;
  }

  /** Přečte uloženou obec; co na síť nebo do pravidel nepatří, vynechá. */
  nacti(x: unknown): Obec {
    const o = prazdna();
    const { domy, cesty } = (typeof x === 'object' && x !== null ? x : {}) as { domy?: unknown; cesty?: unknown };
    const ok = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < this.g.quads.length;
    for (const e of Array.isArray(domy) ? domy : []) if (Array.isArray(e) && ok(e[0]) && typeof e[1] === 'object' && e[1] !== null) {
      const h = houseTile(e[1] as Partial<HouseTile>, this.rules);
      // Náhony a mola na rybníku drží vlastní vrstvy.
      const shore = h.shore?.filter((e) => e.kind !== 'rybnik').map(({ d, kind }) => ({ d, kind }));
      if (shore?.length) h.shore = shore; else delete h.shore;
      o.domy.set(e[0], { ...h, unit: Number.isInteger(h.unit) && h.unit > 0 ? h.unit : e[0] + 1 });
    }
    for (const e of Array.isArray(cesty) ? cesty : []) if (Array.isArray(e) && ok(e[0]) && typeof e[1] === 'string' && this.rules.roads[e[1]]) o.cesty.set(e[0], e[1]);
    // Mosty napřed: hradby a padací mosty se o ně smějí opřít.
    nactiVrstvy(this, o, x);
    const { trosky, utraceno, natezeno } = (x ?? {}) as { trosky?: unknown; utraceno?: unknown; natezeno?: unknown };
    for (const i of Array.isArray(trosky) ? trosky : []) if (ok(i) && o.domy.has(i)) o.trosky.add(i);
    for (const [kam, z] of [[o.utraceno, utraceno], [o.natezeno, natezeno]] as [Zasoby, Zasoby | undefined][]) if (typeof z === 'object' && z !== null) for (const id of Object.keys(this.rules.resources)) if (Number.isFinite(z[id]) && z[id] !== 0) kam[id] = z[id]!;
    nactiHradby(this, o, (x as { hradby?: unknown } | null)?.hradby);
    // Dům, který by se na téhle síti roztrhl, se rozpadne na samostatné buňky.
    for (const d of this.domy(o)) if (!this.jde(d)) for (const i of d) { const u = this.noveCislo(o, i); o.domy.set(i, { ...o.domy.get(i)!, unit: u }); }
    return o;
  }
}
export const SMES = 'smes';
export const zapis = (o: Obec): { domy: [number, HouseTile][]; cesty: [number, string][]; hradby?: [number, number, Partial<Structure>, ([number, number, string][])?][]; trosky?: number[]; utraceno?: Zasoby; natezeno?: Zasoby } & ZapisVrstev => ({ domy: [...o.domy], cesty: [...o.cesty], ...(o.hradby.size > 0 ? { hradby: zapisHradeb(o) } : {}), ...(o.trosky.size > 0 ? { trosky: [...o.trosky] } : {}), ...(Object.keys(o.utraceno).length > 0 ? { utraceno: o.utraceno } : {}), ...(Object.keys(o.natezeno).length > 0 ? { natezeno: o.natezeno } : {}), ...zapisVrstev(o) });

export interface Prostranstvi { dvur: Uint8Array; vnitrek: Uint8Array; dvory: { tiles: number[]; /** Vede do něj brána? */ gate: boolean }[]; zem: Uint8Array; /** Buňka → strana ochozu za zdí pro každý z osmi směrů. */ strany: Map<number, number[]> }

export interface Vchody { dvere: Set<number>; rady: Set<number> }

/** Nejmenší vzdálenost dvou stejných řemesel, která vznikla sama (ve hrách čtverce, tady průměrné buňky). */
export const ROZESTUP = { village: 10, town: 6 } as const;

/** Rohům mimo rozvinutý kus dá uzel nejbližšího známého rohu, aby terén kolem staveb neskákal na nulu. */
function rozlej(V: Int32Array): void {
  const W = S + 1;
  const fronta: number[] = [];
  V.forEach((v, i) => { if (v >= 0) fronta.push(i); });
  for (const i of fronta) for (const [dx, dy] of KROK) {
    const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy];
    if (x < 0 || y < 0 || x >= W || y >= W || V[y * W + x]! >= 0) continue;
    V[y * W + x] = V[i]!;
    fronta.push(y * W + x);
  }
}

/** Doplní neznámé rohy v obdélníku tak, aby síť pokračovala rovně. */
function protahni(P: Float32Array, x0: number, y0: number, x1: number, y1: number): void {
  const W = S + 1;
  const ok = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= S && y <= S && !Number.isNaN(P[2 * (y * W + x)]!);
  for (let again = true; again;) {
    again = false;
    const nove: [number, number, number][] = [];
    for (let y = Math.max(0, y0); y <= Math.min(S, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(S, x1); x++) {
      if (ok(x, y)) continue;
      let [n, sx, sz] = [0, 0, 0];
      for (const [dx, dy] of KROK) if (ok(x + dx, y + dy) && ok(x + 2 * dx, y + 2 * dy)) {
        const [a, b] = [2 * ((y + dy) * W + x + dx), 2 * ((y + 2 * dy) * W + x + 2 * dx)];
        n++; sx += 2 * P[a]! - P[b]!; sz += 2 * P[a + 1]! - P[b + 1]!;
      }
      if (n > 0) nove.push([2 * (y * W + x), sx / n, sz / n]);
    }
    for (const [i, a, b] of nove) { P[i] = a; P[i + 1] = b; again = true; }
  }
  for (let i = 0; i < P.length; i++) if (Number.isNaN(P[i]!)) P[i] = 0;
}
