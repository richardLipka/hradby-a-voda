import { DX, LEVEL_H, MAX_LEVEL, MIN_LEVEL, OUTER_LEVEL, SEA_LEVEL, SUB, TICKS_PER_SECOND, WATER_SUBSTEPS } from '../sim/constants';
import { evaporationAt, type Rules } from '../sim/rules';
import { Water } from '../sim/water';
import { encodeLevel } from '../sim/world';
import type { Mrizka } from './generator';
import type { Bod } from './sit';

/**
 * Terén a voda na křivé síti.
 *
 * Výšku mají uzly sítě ve stejných úrovních jako body mapy ve hře. Voda o buňkách sítě neví: teče po jemné čtvercové mřížce pod nimi,
 * kterou počítá beze změny kód hry. Krajina jen řekne, jak vysoko je v každé její buňce dno.
 */
export const OKOLI = { more: 'moře', odteka: 'nic, voda přeteče přes okraj', drzi: 'nic, okraj vodu drží' } as const;
export interface Teren {
  /** Úroveň každého uzlu sítě. */ urovne: Int8Array;
  /** Povrch buněk, které nemají trávu. */ pudy: Map<number, string>;
  /** Buňka → vydatnost za sekundu. */ prameny: Map<number, number>;
  /** Napuštěná jezera: buňka a výška hladiny, null = po okraj. */ jezera: Map<number, number | null>;
  okoli: keyof typeof OKOLI; dest: number; vsak: boolean; vypar: boolean; teplota: number;
}
export const rovina = (g: Mrizka): Teren => ({ urovne: new Int8Array(g.P.length), pudy: new Map(), prameny: new Map(), jezera: new Map(), okoli: 'more', dest: 0, vsak: false, vypar: false, teplota: 20 });
export const kopieTerenu = (t: Teren): Teren => ({ ...t, urovne: t.urovne.slice(), pudy: new Map(t.pudy), prameny: new Map(t.prameny), jezera: new Map(t.jezera) });
export const uroven = (n: number): number => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(n)));
export const MEZE_PRAMENE = [0.1, 3, 0.1] as const;

const KODY = Array.from({ length: MAX_LEVEL - MIN_LEVEL + 1 }, (_, i) => encodeLevel(i + MIN_LEVEL)).join('');
export type ZapisTerenu = { urovne?: string; pudy?: Record<string, number[]>; prameny?: [number, number][]; jezera?: [number, number | null][] } & Partial<Pick<Teren, 'okoli' | 'dest' | 'vsak' | 'vypar' | 'teplota'>>;
/** Jen to, co se liší od suché roviny u moře. */
export function zapisTeren(t: Teren): ZapisTerenu {
  const pudy: Record<string, number[]> = {};
  for (const [i, id] of [...t.pudy].sort((a, b) => a[0] - b[0])) (pudy[id] ??= []).push(i);
  return {
    ...(t.urovne.some((n) => n !== 0) ? { urovne: Array.from(t.urovne, encodeLevel).join('') } : {}), ...(t.pudy.size > 0 ? { pudy } : {}),
    ...(t.prameny.size > 0 ? { prameny: [...t.prameny] } : {}), ...(t.jezera.size > 0 ? { jezera: [...t.jezera] } : {}),
    ...(t.okoli !== 'more' ? { okoli: t.okoli } : {}), ...(t.dest > 0 ? { dest: t.dest } : {}), ...(t.vsak ? { vsak: true } : {}), ...(t.vypar ? { vypar: true } : {}), ...(t.teplota !== 20 ? { teplota: t.teplota } : {}),
  };
}
/** Přečte uložený terén; co na síť nepatří, vynechá. */
export function nactiTeren(g: Mrizka, rules: Pick<Rules, 'soils'>, x: unknown): Teren {
  const t = rovina(g);
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const ok = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < g.quads.length;
  const cislo = (n: unknown, lo: number, hi: number, jinak: number): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : jinak);
  const dvojice = (l: unknown): [unknown, unknown][] => (Array.isArray(l) ? l.filter((e): e is [unknown, unknown] => Array.isArray(e)) : []);
  if (typeof o.urovne === 'string' && o.urovne.length === g.P.length) t.urovne.set([...o.urovne].map((c) => { const i = KODY.indexOf(c); return i < 0 ? 0 : i + MIN_LEVEL; }));
  if (typeof o.pudy === 'object' && o.pudy !== null) for (const [id, l] of Object.entries(o.pudy)) if (Object.hasOwn(rules.soils, id) && id !== Object.keys(rules.soils)[0] && Array.isArray(l)) for (const i of l) if (ok(i)) t.pudy.set(i, id);
  for (const [i, n] of dvojice(o.prameny)) if (ok(i)) t.prameny.set(i, cislo(n, MEZE_PRAMENE[0], MEZE_PRAMENE[1], 0.6));
  for (const [i, n] of dvojice(o.jezera)) if (ok(i)) t.jezera.set(i, n === null ? null : cislo(n, MIN_LEVEL * LEVEL_H, MAX_LEVEL * LEVEL_H, 0));
  if (typeof o.okoli === 'string' && Object.hasOwn(OKOLI, o.okoli)) t.okoli = o.okoli as Teren['okoli'];
  t.dest = cislo(o.dest, 0, 0.02, 0);
  t.vsak = o.vsak === true; t.vypar = o.vypar === true;
  t.teplota = cislo(o.teplota, -20, 40, 20);
  return t;
}

/** Kde se město samo stavět nemá: pod vodou, v korytě, kudy voda teprve poteče, a na prudkém svahu. */
export function nevhodne(k: Krajina): Set<number> { const out = k.tok(); k.g.quads.forEach((_, b) => { if (k.prevyseni(b) > 2 || k.mokro(b) >= 0.2) out.add(b); }); return out; }

/** Leží bod v buňce (i na její hraně)? */
export const vBunce = (g: Mrizka, i: number, x: number, z: number): boolean => { const q = g.quads[i]!; return q.every((a, k) => { const [s, t] = [g.P[a]!, g.P[q[(k + 1) % 4]!]!]; return (t[0] - s[0]) * (z - s[1]) - (t[1] - s[1]) * (x - s[0]) >= -1e-9; }); };
/** Místo uvnitř buňky: u roste od rohu 0 k rohu 1, v od rohu 0 k rohu 3. */
export function zlomky(g: Mrizka, i: number, x: number, z: number): Bod {
  const [a, b, c, d] = g.quads[i]!.map((p) => g.P[p]!) as [Bod, Bod, Bod, Bod];
  let [u, v] = [0.5, 0.5];
  for (let n = 0; n < 12; n++) {
    const at = (k: 0 | 1): number => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v;
    const [ex, ez] = [at(0) - x, at(1) - z];
    if (Math.abs(ex) + Math.abs(ez) < 1e-9) break;
    const du = (k: 0 | 1): number => (b[k] - a[k]) * (1 - v) + (c[k] - d[k]) * v;
    const dv = (k: 0 | 1): number => (d[k] - a[k]) * (1 - u) + (c[k] - b[k]) * u;
    const det = du(0) * dv(1) - du(1) * dv(0);
    if (Math.abs(det) < 1e-12) break;
    u = Math.min(1, Math.max(0, u - (ex * dv(1) - ez * dv(0)) / det));
    v = Math.min(1, Math.max(0, v - (ez * du(0) - ex * du(1)) / det));
  }
  return [u, v];
}
/** Bod buňky ve zlomcích u, v (jako zlomky) v síti. */
export function bodBunky(g: Mrizka, i: number, u: number, v: number): Bod { const [a, b, c, d] = g.quads[i]!.map((p) => g.P[p]!) as [Bod, Bod, Bod, Bod]; return [0, 1].map((k) => (a[k as 0]! * (1 - u) + b[k as 0]! * u) * (1 - v) + (d[k as 0]! * (1 - u) + c[k as 0]! * u) * v) as Bod; }
/** Výška holé země tamtéž; urovne null = rovina. */
export function vyskaBunky(g: Mrizka, urovne: Int8Array | null, i: number, u: number, v: number): number { if (!urovne) return 0; const [a, b, c, d] = g.quads[i]!.map((p) => urovne[p]! * LEVEL_H) as [number, number, number, number]; return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v; }
export const stredBunky = (g: Mrizka, i: number): Bod => [0, 1].map((c) => g.quads[i]!.reduce((n, p) => n + g.P[p]![c]!, 0) / 4) as Bod;
/** Hrany na okraji sítě, uzly v pořadí po směru buněk. */
export function okraj(g: Mrizka): [number, number][] { return g.quads.flatMap((q, i) => q.flatMap((a, k): [number, number][] => (g.sousedi[i]![k]! < 0 ? [[a, q[(k + 1) % 4]!]] : []))); }

/** Jak daleko od okraje sítě klesne břeh na dno moře. */
export const PLAZ = 1.2;
/** Volné místo kolem sítě v dílcích. */
const LEM = 2;
const DNO = OUTER_LEVEL * LEVEL_H;

/** Kde v síti leží body jemné mřížky. Buňka −1 = mimo síť, pak platí nejbližší hrana okraje. */
interface Body { bunka: Int32Array; u: Float32Array; v: Float32Array; /** Okrajová hrana, podíl její délky a vzdálenost od ní. */ hrana: Int32Array; t: Float32Array; dal: Float32Array }
/** Stavba v buňce: výška vršku v 5 × 5 polích, −Infinity = volno. presne = průjezd, který se nesmí ucpat zaokrouhlením. */
export interface Dno { top: Float64Array; /** Otvor u dna (propustek, netěsná vrata) ve stejných polích, 0 = žádný. */ pipe: Float64Array | null; presne: boolean; zed: boolean }
export interface Napusteno { hladina: number; objem: number; bunky: number[]; /** Přání bylo výš, než kotlina udrží. */ snizeno: boolean }

export class Krajina {
  readonly x0: number; readonly z0: number; readonly w: number; readonly h: number;
  readonly water: Water;
  /** Buňka sítě pod každou buňkou vody. */
  readonly kde: Int32Array;
  private readonly stredy: Body;
  private readonly rohy: Body;
  private readonly rim: [number, number][];
  private readonly vyska: Float64Array;
  private readonly zed: Uint8Array;
  private readonly polevody: number[][];
  teren: Teren;
  // Jen kvůli kreslení hladiny kódem hry.
  readonly quays: number[] = [];

  constructor(readonly g: Mrizka, readonly rules: Rules, teren: Teren) {
    const [xs, zs] = [g.P.map((p) => p[0]), g.P.map((p) => p[1])];
    this.x0 = Math.floor(Math.min(...xs)) - LEM; this.z0 = Math.floor(Math.min(...zs)) - LEM;
    this.w = Math.ceil(Math.max(...xs)) + LEM - this.x0; this.h = Math.ceil(Math.max(...zs)) + LEM - this.z0;
    this.water = new Water(this.w * SUB, this.h * SUB, rules.water.gravity, rules.water.friction);
    this.rim = okraj(g);
    this.stredy = this.body(this.water.nx, this.water.ny, 0.5);
    this.rohy = this.body(this.water.nx + 1, this.water.ny + 1, 0);
    this.kde = this.stredy.bunka;
    this.vyska = new Float64Array(g.P.length);
    this.zed = new Uint8Array(this.water.n);
    this.polevody = g.quads.map(() => []);
    this.kde.forEach((b, i) => { if (b >= 0) this.polevody[b]!.push(i); });
    this.teren = teren;
    this.pouzij(teren);
  }

  private body(nx: number, ny: number, off: number): Body {
    const { g, x0, z0 } = this;
    const n = nx * ny;
    const o: Body = { bunka: new Int32Array(n).fill(-1), u: new Float32Array(n), v: new Float32Array(n), hrana: new Int32Array(n).fill(-1), t: new Float32Array(n), dal: new Float32Array(n).fill(1e9) };
    const okno = (pts: Bod[], r: number, f: (i: number, x: number, z: number) => void): void => {
      const lim = (k: 0 | 1, m: number): [number, number] => { const l = pts.map((p) => p[k]); const s = k === 0 ? x0 : z0; return [Math.max(0, Math.ceil((Math.min(...l) - r - s) * SUB - off)), Math.min(m - 1, Math.floor((Math.max(...l) + r - s) * SUB - off))]; };
      const [[a, b], [c, d]] = [lim(0, nx), lim(1, ny)];
      for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) f(y * nx + x, x0 + (x + off) * DX, z0 + (y + off) * DX);
    };
    g.quads.forEach((q, b) => okno(q.map((p) => g.P[p]!), 1e-6, (i, x, z) => { if (o.bunka[i]! >= 0 || !vBunce(g, b, x, z)) return; o.bunka[i] = b; [o.u[i], o.v[i]] = zlomky(g, b, x, z); }));
    this.rim.forEach(([a, b], e) => {
      const [p, q] = [g.P[a]!, g.P[b]!];
      const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
      okno([p, q], PLAZ + 0.4, (i, x, z) => {
        if (o.bunka[i]! >= 0) return;
        const t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z);
        if (d < o.dal[i]!) { o.dal[i] = d; o.hrana[i] = e; o.t[i] = t; }
      });
    });
    return o;
  }

  private vyskaBodu(o: Body, i: number): number {
    const { vyska, g } = this;
    const b = o.bunka[i]!;
    if (b >= 0) { const q = g.quads[b]!; const [u, v] = [o.u[i]!, o.v[i]!]; return (vyska[q[0]!]! * (1 - u) + vyska[q[1]!]! * u) * (1 - v) + (vyska[q[3]!]! * (1 - u) + vyska[q[2]!]! * u) * v; }
    const e = o.hrana[i]!;
    if (e < 0) return DNO;
    const [p, q] = this.rim[e]!;
    const kraj = vyska[p]! + (vyska[q]! - vyska[p]!) * o.t[i]!;
    return this.teren.okoli === 'more' ? kraj + (DNO - kraj) * Math.min(1, o.dal[i]! / PLAZ) : kraj;
  }

  /** Přepočítá dno podle terénu a staveb. Voda, která už na místě je, zůstane. */
  pouzij(teren: Teren, stavby?: ReadonlyMap<number, Dno>): void {
    this.teren = teren;
    const { water, stredy, g, rules, zed } = this;
    for (let p = 0; p < g.P.length; p++) this.vyska[p] = teren.urovne[p]! * LEVEL_H;
    const trava = Object.values(rules.soils)[0]!;
    const vytlaceno: number[] = [];
    const venku = teren.okoli === 'odteka' ? SEA_LEVEL : 1000;
    for (let i = 0; i < water.n; i++) {
      const b = stredy.bunka[i]!;
      const zem = this.vyskaBodu(stredy, i);
      zed[i] = 0;
      if (b < 0) {
        const kraj = i % water.nx === 0 || i % water.nx === water.nx - 1 || i < water.nx || i >= water.n - water.nx;
        const dno = teren.okoli === 'more' ? zem : venku;
        water.setBed(i, kraj && teren.okoli === 'more' ? DNO : dno, teren.okoli !== 'more' || kraj || zem < SEA_LEVEL);
        water.soak[i] = 0;
        continue;
      }
      const s = stavby?.get(b);
      let top = zem;
      let otvor = 0;
      if (s) {
        const [u, v] = [stredy.u[i]!, stredy.v[i]!];
        // Šikmo položená tenká zeď musí těsnit i přes rohy buněk vody, proto se hledá i kousek vedle.
        for (const [a, c] of s.presne ? [[0, 0]] as const : OKOLO) {
          const z = s.top[pole(v + c) * SUB + pole(u + a)]!;
          if (z > top) { top = z; if (s.zed) zed[i] = 1; }
        }
        // Otvor musí projít až na druhou stranu, i když je mřížka vody pootočená.
        if (s.pipe) for (const [a, c] of OKOLO) otvor = Math.max(otvor, s.pipe[pole(v + c) * SUB + pole(u + a)]!);
        if (otvor > 0) { top = zem; zed[i] = 0; }
      }
      water.setPipe(i, otvor);
      const soil = rules.soils[teren.pudy.get(b) ?? ''] ?? trava;
      // Voda, kterou by nábřeží nebo dům zvedly s sebou, se odsune vedle.
      if (stavby && top > zem && water.depth[i]! > 0 && top > water.bed[i]! + 0.02) vytlaceno.push(i);
      water.setBed(i, top, false);
      water.soak[i] = top > zem ? 0 : soil.soak; water.capacity[i] = soil.capacity; water.deep[i] = soil.deep;
    }
    if (vytlaceno.length > 0) this.odsun(vytlaceno);
  }
  /** Přelije vodu z buněk do okolní hladiny; když žádná není, jen zmizí. */
  private odsun(z: number[]): void {
    const { depth, sea, nx, n } = this.water;
    let objem = 0;
    for (const i of z) { objem += depth[i]!; depth[i] = 0; }
    const seen = new Set(z);
    const kam: number[] = [];
    const fronta = [...seen];
    for (let k = 0; k < fronta.length && kam.length < 4000; k++) for (const j of [fronta[k]! - 1, fronta[k]! + 1, fronta[k]! - nx, fronta[k]! + nx]) {
      if (j < 0 || j >= n || seen.has(j) || depth[j]! < 0.02) continue;
      seen.add(j);
      if (sea[j]) { this.water.drained += objem * DX * DX; this.klid(seen); return; }
      fronta.push(j);
      kam.push(j);
    }
    if (kam.length === 0) this.water.drained += objem * DX * DX; else for (const j of kam) depth[j]! += objem / kam.length;
    this.klid(seen);
  }

  /** Výška terénu v bodě jemné mřížky; x a y jsou v dílcích od jejího rohu, jako na mapě hry. */
  ground(x: number, y: number): number {
    const [i, j] = [Math.round(x * SUB * 2), Math.round(y * SUB * 2)];
    return i % 2 === 0 ? this.vyskaBodu(this.rohy, (j / 2) * (this.water.nx + 1) + i / 2) : this.vyskaBodu(this.stredy, ((j - 1) / 2) * this.water.nx + (i - 1) / 2);
  }
  /** Výška země v místě sítě, zaokrouhleně na jemnou mřížku. */
  vyskaMista(x: number, z: number): number { const c = (n: number, max: number): number => Math.min(max, Math.max(0, Math.round(n * SUB))); return this.vyskaBodu(this.rohy, c(z - this.z0, this.water.ny) * (this.water.nx + 1) + c(x - this.x0, this.water.nx)); }
  /** Hladina a průtok v místě sítě; null = sucho nebo mimo. */
  hladinaV(x: number, z: number): { hladina: number; qx: number; qz: number; more: boolean } | null {
    const { water } = this;
    const [i, j] = [Math.floor((x - this.x0) * SUB), Math.floor((z - this.z0) * SUB)];
    if (i < 1 || j < 1 || i >= water.nx - 1 || j >= water.ny - 1) return null;
    const c = j * water.nx + i;
    return water.depth[c]! > 0.004 ? { hladina: water.surface(c), qx: (water.qx[c]! + water.qx[c - 1]!) / 2, qz: (water.qy[c]! + water.qy[c - water.nx]!) / 2, more: water.sea[c] === 1 } : null;
  }
  jeZed(i: number): boolean { return this.zed[i] === 1; }

  /** Průměrná hloubka vody v buňce. */
  hloubka(b: number): number { const l = this.polevody[b]!; let n = 0; for (const i of l) n += this.water.depth[i]!; return l.length === 0 ? 0 : n / l.length; }
  /** Jaký díl buňky je pod vodou. */
  mokro(b: number): number { const l = this.polevody[b]!; return l.length === 0 ? 0 : l.filter((i) => this.water.depth[i]! > 0.05).length / l.length; }
  /** Rozdíl nejvyššího a nejnižšího rohu buňky v úrovních. */
  prevyseni(b: number): number { const l = this.g.quads[b]!.map((p) => this.teren.urovne[p]!); return Math.max(...l) - Math.min(...l); }
  private uprostred(b: number): number { const [x, z] = stredBunky(this.g, b); return Math.floor((z - this.z0) * SUB) * this.water.nx + Math.floor((x - this.x0) * SUB); }

  // ---------------------------------------------------------------- voda

  /** Jeden krok hry: počasí, prameny a dva kroky vody. */
  krok(): void {
    const { water, teren } = this;
    const dt = 1 / TICKS_PER_SECOND;
    const { weather } = this.rules;
    if (teren.dest > 0 || teren.vsak || teren.vypar) water.weather(dt, teren.dest, teren.vypar ? evaporationAt(weather, teren.teplota) : 0, weather.soilEvaporation, teren.vsak);
    for (let k = 0; k < WATER_SUBSTEPS; k++) {
      for (const [b, n] of teren.prameny) {
        const i = this.uprostred(b);
        for (const o of [0, -1, 1, -water.nx, water.nx]) water.add(i + o, (n * dt) / WATER_SUBSTEPS / 5);
      }
      water.step(dt / WATER_SUBSTEPS);
    }
  }

  /** Nejvyšší hladina, kterou kotlina kolem buňky udrží, než voda přeteče pryč ze sítě. */
  okrajKotliny(b: number): number {
    const { water: { bed, sea, nx, n }, kde } = this;
    const halda = new Halda();
    const byl = new Uint8Array(n);
    const start = this.uprostred(b);
    halda.pridej(bed[start]!, start);
    byl[start] = 1;
    let hladina = -Infinity;
    for (;;) {
      const dalsi = halda.vezmi();
      if (!dalsi) return hladina;
      const [z, i] = dalsi;
      hladina = Math.max(hladina, z);
      for (const j of [i - 1, i + 1, i - nx, i + nx]) {
        // Moře je níž než každá hráz; kde okraj vodu drží, bere se jako přepad vršek jeho nejnižšího místa.
        if (sea[j] || kde[j]! < 0) return Math.max(hladina, SEA_LEVEL);
        if (!byl[j]) { byl[j] = 1; halda.pridej(bed[j]!, j); }
      }
    }
  }

  /** Buňky, kterými poteče voda z pramenů. Pozná se z tvaru dna, takže nezáleží na tom, kam už voda dotekla. */
  tok(): Set<number> {
    const out = new Set<number>();
    if (this.teren.prameny.size === 0) return out;
    const { water: { bed, sea, nx, n }, kde } = this;
    // Zaplavuje se od okraje dovnitř: každé místo dostane hladinu, při které voda odteče, a souseda, přes kterého to bude.
    const hladina = new Float64Array(n).fill(NaN);
    const dal = new Int32Array(n).fill(-1);
    const halda = new Halda();
    const suse = (i: number): boolean => kde[i]! >= 0 && !sea[i];
    for (let i = 0; i < n; i++) if (suse(i) && [i - 1, i + 1, i - nx, i + nx].some((j) => !suse(j))) { hladina[i] = bed[i]!; halda.pridej(bed[i]!, i); }
    for (let d = halda.vezmi(); d; d = halda.vezmi()) for (const j of [d[1] - 1, d[1] + 1, d[1] - nx, d[1] + nx]) if (suse(j) && Number.isNaN(hladina[j]!)) { hladina[j] = Math.max(d[0], bed[j]!); dal[j] = d[1]; halda.pridej(hladina[j]!, j); }
    const mokre = new Set<number>();
    for (const b of this.teren.prameny.keys()) for (let i = this.uprostred(b); i >= 0 && !mokre.has(i); i = dal[i]!) mokre.add(i);
    // Cestou se naplní prohlubně a potok zabere i dno vedle.
    const koryto = [...mokre];
    for (const i of mokre) for (const j of [i - 1, i + 1, i - nx, i + nx]) if (suse(j) && hladina[j]! - bed[j]! > 0.05) mokre.add(j);
    for (const i of koryto) for (let y = -SUB; y <= SUB; y++) for (let x = -SUB; x <= SUB; x++) { const j = i + y * nx + x; if (suse(j) && bed[j]! < bed[i]! + 0.35) mokre.add(j); }
    for (const i of mokre) out.add(kde[i]!);
    return out;
  }

  /** Co by se zalilo; vrátí důvod, když tu voda stát nemůže. */
  zkusNapustit(b: number, prani: number | null): (Napusteno & { pole: number[] }) | string {
    const { water, kde, teren } = this;
    const start = this.uprostred(b);
    const okrajem = this.okrajKotliny(b);
    const dno = water.bed[start]!;
    // Kde okraj sítě vodu drží, smí hladina vystoupit i nad něj.
    const strop = teren.okoli === 'drzi' && prani !== null ? Infinity : okrajem - 0.02;
    const hladina = Math.min(prani ?? Infinity, strop);
    if (strop < dno + 0.05) return okrajem <= SEA_LEVEL ? 'Tohle místo zalévá moře.' : 'Tady voda nemá kde stát. Vyhlub nejdřív prohlubeň, nebo zvol „Vyhloubit a naplnit“.';
    if (hladina < dno + 0.02) return 'Zvolená hladina je pod zemí. Zvyš ji, nebo klikni na níž položené místo.';
    const seen = new Uint8Array(water.n);
    const list = [start];
    seen[start] = 1;
    let objem = 0;
    const bunky = new Set<number>();
    for (const i of list) {
      objem += hladina - water.bed[i]!;
      bunky.add(kde[i]!);
      for (const j of [i - 1, i + 1, i - water.nx, i + water.nx]) if (!seen[j] && kde[j]! >= 0 && water.bed[j]! < hladina) { seen[j] = 1; list.push(j); }
    }
    return { hladina, objem: objem * DX * DX, bunky: [...bunky], snizeno: prani !== null && prani > hladina + 1e-6, pole: list };
  }

  /** Napustí kotlinu a zapamatuje si jezero, aby se po načtení nebo obnovení vody naplnilo znovu. */
  napust(b: number, prani: number | null): Napusteno | string {
    const r = this.zkusNapustit(b, prani);
    if (typeof r === 'string') return r;
    this.nalij(r);
    for (const j of this.teren.jezera.keys()) if (r.bunky.includes(j)) this.teren.jezera.delete(j);
    this.teren.jezera.set(b, naTisiciny(r.hladina));
    return r;
  }
  private nalij({ pole: list, hladina }: { pole: number[]; hladina: number }): void {
    const { water } = this;
    for (const i of list) { const d = hladina - water.bed[i]!; water.added += (d - water.depth[i]!) * DX * DX; water.depth[i] = d; }
    this.klid(list);
  }
  /** Vodu na místech zastaví, aby si nová hladina nepamatovala starý proud. */
  private klid(list: Iterable<number>): void {
    const { qx, qy, px, py, nx } = this.water;
    for (const i of list) for (const [q, p] of [[qx, px], [qy, py]] as const) for (const j of [i, i - (q === qx ? 1 : nx)]) { q[j] = 0; p[j] = 0; }
    this.water.wakeAll();
  }

  /** Vypustí souvislou vodu, ve které buňka leží; vrátí objem. */
  vysus(b: number): number {
    const { water, kde, teren } = this;
    const list = this.polevody[b]!.filter((i) => water.depth[i]! > 0.004);
    const seen = new Set(list);
    for (const i of list) for (const j of [i - 1, i + 1, i - water.nx, i + water.nx]) if (!seen.has(j) && kde[j]! >= 0 && water.depth[j]! > 0) { seen.add(j); list.push(j); }
    let objem = 0;
    for (const i of list) { objem += water.depth[i]!; water.depth[i] = 0; teren.jezera.delete(kde[i]!); }
    water.drained += objem * DX * DX;
    this.klid(list);
    return objem * DX * DX;
  }

  /** Voda jako na začátku: jezera plná, jinde sucho. prazdna = i jezera zmizí. */
  obnovVodu(): void {
    const { water, teren } = this;
    for (let i = 0; i < water.n; i++) if (!water.sea[i]) water.depth[i] = 0;
    for (const a of [water.qx, water.qy, water.px, water.py, water.moisture]) a.fill(0);
    water.wakeAll();
    for (const [b, hladina] of teren.jezera) {
      const r = this.zkusNapustit(b, hladina);
      if (typeof r === 'string') continue;
      this.nalij(r);
      // Okraj se hledá jen jednou. Jinak by po stavbě hradeb jezero stouplo až k nim a zatopilo město.
      if (hladina === null) teren.jezera.set(b, naTisiciny(r.hladina));
    }
    Object.assign(water, { initial: water.volume(), added: 0, drained: 0, fromSea: 0, rained: 0, evaporated: 0, percolated: 0 });
  }
}
const OKOLO: readonly (readonly [number, number])[] = [[0, 0], [0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]];
const pole = (u: number): number => Math.min(SUB - 1, Math.max(0, Math.floor(u * SUB)));

const naTisiciny = (n: number): number => Math.round(n * 1000) / 1000;

/** Vydává čísla od nejnižší výšky. */
export class Halda {
  private readonly z: number[] = [];
  private readonly i: number[] = [];
  pridej(z: number, i: number): void {
    let k = this.z.length;
    for (; k > 0; ) { const p = (k - 1) >> 1; if (this.z[p]! <= z) break; this.z[k] = this.z[p]!; this.i[k] = this.i[p]!; k = p; }
    this.z[k] = z; this.i[k] = i;
  }
  vezmi(): [number, number] | null {
    if (this.z.length === 0) return null;
    const out: [number, number] = [this.z[0]!, this.i[0]!];
    const [z, i] = [this.z.pop()!, this.i.pop()!];
    const n = this.z.length;
    if (n > 0) {
      let k = 0;
      for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && this.z[c + 1]! < this.z[c]!) c++; if (this.z[c]! >= z) break; this.z[k] = this.z[c]!; this.i[k] = this.i[c]!; k = c; }
      this.z[k] = z; this.i[k] = i;
    }
    return out;
  }
}
