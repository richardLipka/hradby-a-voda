import { Heap } from '../sim/lakes';
import { TICKS_PER_SECOND } from '../sim/constants';
import { climbSpot } from '../sim/climbs';
import { hash } from '../sim/hash';
import { homeAt, type Spot, threshold } from '../sim/homes';
import { SIDES, unitBase } from '../sim/houses';
import { postsAt } from '../sim/posts';
import { deckSpot } from '../sim/viaducts';
import { innerShift } from '../sim/innerWalk';
import { hasWalk } from '../sim/walls';
import { INDOORS, MAX_UNITS, type Unit, type World } from '../sim/world';
import { stredBunky, zlomky } from './krajina';
import { type Mapka, MAPKA } from './mapka';
import { naSit } from './obecModel';
import type { Obec, Osada, Prostranstvi } from './osada';
import type { Bod } from './sit';

/**
 * Lidé na křivé síti. Kam se dá vkročit, říkají pravidla hry na rovném kousku sítě; tady se kousky jen spojí do cesty přes celé město.
 * Uzel cesty je buňka na zemi, nebo buňka + počet buněk nahoře: na ochozu, ve věži, na mostě.
 */
type Bod3 = [number, number, number];
/** Úsek cesty rozdělený na drobné kroky: místa v síti a jak rychle se mezi nimi jde. */
interface Usek { body: Bod3[]; rychlost: number[]; i: number; t: number; cil: number | null }
export type Prace = { type: 'idle' } | { type: 'move' } | { type: 'enter'; b: number } | { type: 'gather'; b: number; co: 'strom' | 'skala'; cas: number };
export interface Clovek {
  id: number; kind: string;
  /** Buňka, ve které je, a jestli nahoře. */
  b: number; up: boolean;
  misto: Bod3; smer: [number, number];
  cesta: number[]; job: Prace; pracuje: boolean;
  /** V kterém domě je (jeho nejmenší buňka), na jakém místě, −1 = uvnitř, a do kdy. */
  doma?: { b: number; spot: number; until: number };
  post?: number;
}
interface Dum { b: number; bunky: number[]; vejde: number; mista: { kind: Spot['kind']; at: Bod3; smer: [number, number] }[]; vchody: { uzel: number; prah: Bod3 | null }[] }
interface Stani { at: Bod3; smer?: [number, number] }
export type ZapisLidi = { b: number; up?: 1; doma?: 1; kind?: string }[];

const DILKU = 12;
const xy = (t: number): [number, number] => [t % MAPKA, Math.floor(t / MAPKA)];

export class Postavy {
  lide: Clovek[] = [];
  /** Kolik čeho dělníci přinesli. */
  private dalsi = 1;
  private cas = 0;
  private useky = new WeakMap<Clovek, Usek>();
  private hrany = new Map<number, [number, number][]>();
  private zem = new Set<number>();
  private hotove = new Set<number>();
  private zaplataBunky: number[] = [];
  private domy = new Map<number, Dum | null>();
  private stani = new Map<number, Stani[] | null>();
  private vodaV = 0;
  private hloubky: Int16Array = new Int16Array(0);
  private prostor: Prostranstvi | null = null;
  private overit = false;

  /** obec vrací současné město, zmen ho po těžbě nechá překreslit. */
  constructor(readonly os: Osada, private readonly obec: () => Obec, private readonly hlas: (text: string) => void = () => {}, private readonly zmen: () => void = () => {}) {
    os.zaplaty().forEach((z, i) => { for (const b of z) this.zaplataBunky[b] = i; });
  }

  private get N(): number { return this.os.g.quads.length; }
  /** Po každé změně města nebo terénu: cesty se hledají znovu a kdo stojí na místě stavby, uhne. */
  zapomen(): void { this.prostor = null; this.zapomenCesty(); this.domy.clear(); this.stani.clear(); this.overit = true; }
  private zapomenCesty(): void { this.hrany.clear(); this.zem.clear(); this.hotove.clear(); this.vodaV = this.cas; this.hloubky = this.zmerVodu(); }
  /** Hloubka v každé buňce, jak ji poznají brody. */
  private zmerVodu(): Int16Array {
    const { g, voda } = this.os;
    if (!voda) return new Int16Array(g.quads.length);
    return Int16Array.from(g.quads, (_, b) => { const h = voda.hloubka(b); return h < 0.01 ? 0 : 1 + Math.round(h * 20); });
  }
  /** Voda se hýbe i bez staveb. Cesty se zapomenou jen tam, kde opravdu stoupla nebo klesla. */
  private hlidejVodu(): void {
    this.vodaV = this.cas;
    const [nove, stare] = [this.zmerVodu(), this.hloubky];
    this.hloubky = nove;
    for (const z of [...this.hotove]) {
      const l = this.os.zaplaty()[z]!;
      if (!this.os.mapka(l, 3)!.bunka.some((b) => b >= 0 && nove[b] !== stare[b])) continue;
      this.hotove.delete(z);
      for (const b of l) { this.hrany.delete(b); this.hrany.delete(b + this.N); this.zem.delete(b); }
    }
  }

  private svet(m: Mapka): World { const { os } = this; const o = this.obec(); return os.svetPro(m, o, this.prostor ??= os.prostranstvi(o), undefined, true); }
  private wade(kind: string): number { return this.os.rules.units[kind]!.maxWade; }

  /** Vede mezi buňkami krok přes roh? Jen přes pravidelný uzel, jinde není jasné, co leží naproti. */
  private pres(a: number, b: number): boolean { const { quads } = this.os.g; return quads[a]!.some((p) => quads[b]!.includes(p) && this.os.pravidelny(p)); }

  /** Spočítá kroky ze všech buněk rovného kousku sítě, ve kterém buňka leží. */
  private spocti(b: number): void {
    const z = this.zaplataBunky[b]!;
    if (this.hotove.has(z)) return;
    this.hotove.add(z);
    const m = this.os.mapka(this.os.zaplaty()[z]!, 3)!;
    const w = this.svet(m);
    const { kdo } = this.os.nalozeno!;
    const { sousedi } = this.os.g;
    const [T, wade] = [MAPKA * MAPKA, this.wade(Object.keys(this.os.rules.units)[0]!)];
    m.pole.forEach((t, k) => {
      const c = m.vlastni[k]!;
      const [x, y] = xy(t);
      if (w.walkable(x, y, wade)) this.zem.add(c);
      for (const up of [0, 1]) {
        const out: [number, number][] = [];
        if (!up || w.hasUp(x, y)) w.steps(t + up * T, wade, (n, cena) => { const j = kdo[n % T]!; if (j >= 0 && (j === c || sousedi[c]!.includes(j) || this.pres(c, j))) out.push([j + (n >= T ? this.N : 0), cena]); });
        this.hrany.set(c + up * this.N, out);
      }
    });
  }
  /** Uzly, kam se dá z uzlu vkročit, a cena kroku. */
  kroky(uzel: number): [number, number][] { this.spocti(uzel % this.N); return this.hrany.get(uzel)!; }
  /** Dá se po buňce chodit po zemi? Platí i pro průjezd domem. */
  schudna(b: number): boolean { this.spocti(b); return this.zem.has(b); }

  /** Nejkratší cesta k uzlu, který splní cil; bez výchozího uzlu, null = nevede. */
  hledej(od: number, cil: (uzel: number) => boolean): number[] | null {
    const cena = new Map<number, number>([[od, 0]]);
    const z = new Map<number, number>();
    const hotovo = new Set<number>();
    const halda = new Heap();
    halda.push(0, od);
    for (let e = halda.pop(); e; e = halda.pop()) {
      const [c, u] = e;
      if (hotovo.has(u)) continue;
      hotovo.add(u);
      if (cil(u)) { const out: number[] = []; for (let k = u; k !== od; k = z.get(k)!) out.push(k); return out.reverse(); }
      for (const [n, krok] of this.kroky(u)) if (c + krok < (cena.get(n) ?? Infinity)) { cena.set(n, c + krok); z.set(n, u); halda.push(c + krok, n); }
    }
    return null;
  }

  /** Dům, ve kterém buňka leží; null, když se v něm nebydlí. */
  dum(b: number): Dum | null {
    if (!this.obec().domy.has(b)) return null;
    let d = this.domy.get(b);
    if (d !== undefined) return d;
    const bunky = this.os.dum(this.obec(), b);
    const m = this.os.mapka(bunky);
    const w = m && this.svet(m);
    const home = w && homeAt(w, ...xy(m!.pole[0]!));
    d = null;
    if (m && w && home) {
      const { kdo } = this.os.nalozeno!;
      const T = MAPKA * MAPKA;
      const smer = (x: number, y: number, k: number): [number, number] => { const [a, c] = [naSit(m, x, y), naSit(m, x + SIDES[k]![0] * 0.05, y + SIDES[k]![1] * 0.05)]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
      const zaklad = unitBase(w, ...home.tiles[0]!);
      d = {
        b: Math.min(...bunky), bunky, vejde: home.capacity,
        mista: home.spots.map((s) => { const [x, z] = naSit(m, s.x, s.y); return { kind: s.kind, at: [x, s.h, z], smer: smer(s.x, s.y, s.d) }; }),
        vchody: w.entries(home, this.wade(Object.keys(this.os.rules.units)[0]!)).flatMap(({ node, door }) => {
          const j = kdo[node % T]!;
          if (j < 0) return [];
          let prah: Bod3 | null = null;
          if (door) { const [x, z] = naSit(m, ...threshold(w, door)); prah = [x, zaklad, z]; }
          return [{ uzel: j + (node >= T ? this.N : 0), prah }];
        }),
      };
    }
    for (const c of bunky) this.domy.set(c, d);
    return d;
  }
  obyvatele(d: Dum): Clovek[] { return this.lide.filter((u) => u.doma && d.bunky.includes(u.doma.b)); }

  /** Místa na ochozu; null = tady se nepočítají. */
  private mista(uzel: number): Stani[] | null {
    let l = this.stani.get(uzel);
    if (l !== undefined) return l;
    const m = this.os.mapka([uzel % this.N])!;
    const w = this.svet(m);
    const [x, y] = xy(m.pole[0]!);
    l = postsAt(w, x, y)?.map((p): Stani => {
      const [a, z] = naSit(m, p.x, p.y);
      const h = w.unitHeight({ up: true, path: [] } as unknown as Unit, p.x, p.y);
      if (!p.look) return { at: [a, h, z] };
      const [c, e] = naSit(m, p.x + p.look[0] * 0.05, p.y + p.look[1] * 0.05);
      const d = Math.hypot(c - a, e - z) || 1;
      return { at: [a, h, z], smer: [(c - a) / d, (e - z) / d] };
    }) ?? null;
    this.stani.set(uzel, l);
    return l;
  }
  /** Prostředek uzlu, kam se dochází, s výškou. */
  private stred(uzel: number): Bod3 {
    const up = uzel >= this.N;
    const m = this.os.mapka([uzel % this.N])!;
    const w = this.svet(m);
    const [x, y] = xy(m.pole[0]!);
    const [px, py] = cilUzlu(w, x, y, up);
    const [a, z] = naSit(m, px, py);
    return [a, w.unitHeight({ up, path: [1] } as unknown as Unit, px, py), z];
  }

  /** Úsek z místa, kde člověk stojí, do sousedního uzlu. null = mezitím tam cesta nevede. */
  private usek(u: Clovek, cil: number): Usek | null {
    const { os, N } = this;
    const m = os.mapka([u.b])!;
    const w = this.svet(m);
    const { kdo } = os.nalozeno!;
    const T = MAPKA * MAPKA;
    const t = m.pole[0]!;
    const [x, y] = xy(t);
    let kam = -1;
    w.steps(t + (u.up ? T : 0), this.wade(u.kind), (n) => { if (kdo[n % T] === cil % N && n >= T === cil >= N) kam = n; });
    if (kam < 0) return null;
    const nahoru = kam >= T;
    const [zu, zv] = zlomky(os.g, u.b, u.misto[0], u.misto[2]);
    const [ax, ay] = [x + zu, y + zv];
    const [bx, by] = cilUzlu(w, ...xy(kam % T), nahoru);
    const body: Bod3[] = [];
    const rychlost: number[] = [];
    let up = u.up;
    let byl = t;
    for (let k = 0; k <= DILKU; k++) {
      const [px, py] = [ax + ((bx - ax) * k) / DILKU, ay + ((by - ay) * k) / DILKU];
      const tady = w.tile(Math.floor(px), Math.floor(py));
      // Na okraji mostu se patro mění na hraně buňky, na schodišti hned, ve dveřích věže až uvnitř.
      if (tady !== byl && tady === kam % T && (w.viaductAt(...xy(tady)) || w.viaductAt(...xy(byl)))) up = nahoru;
      byl = tady;
      const schod = climbSpot(w, px, py);
      if (k === DILKU || (nahoru && schod)) up = nahoru;
      const h = schod?.h ?? w.unitHeight({ up, path: [1] } as unknown as Unit, px, py);
      const [sx, sz] = naSit(m, schod?.x ?? px, schod?.y ?? py);
      body.push([sx, h, sz]);
      rychlost.push(!up && w.depthAt(px, py) > 0.05 && w.deckAt(px, py) === null ? 0.5 : 1);
    }
    // Začíná se tam, kde člověk opravdu je, i když stál u zábradlí.
    body[0] = [...u.misto];
    return { body, rychlost, i: 0, t: 0, cil };
  }
  private rovne(u: Clovek, kam: Bod3, cil: number | null): Usek { return { body: [[...u.misto], kam], rychlost: [1, 1], i: 0, t: 0, cil }; }

  /** Posune člověka po úseku o vzdálenost go; true = došel na konec. */
  private jdi(u: Clovek, s: Usek, go: number): boolean {
    let zbyva = go;
    while (s.i < s.body.length - 1) {
      const [a, b] = [s.body[s.i]!, s.body[s.i + 1]!];
      const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const rovne = Math.hypot(dx, dz);
      // Po schodech je cesta delší, náhlý skok výšky (dveře věže) se nepočítá.
      const l = Math.max(1e-6, Math.abs(dy) < 0.5 ? Math.hypot(rovne, dy) : rovne) / s.rychlost[s.i]!;
      if (rovne > 1e-4) u.smer = [dx / rovne, dz / rovne];
      const k = Math.min(1, s.t + zbyva / l);
      zbyva -= (k - s.t) * l;
      s.t = k;
      u.misto = [a[0] + dx * k, a[1] + dy * k, a[2] + dz * k];
      if (k < 1) return false;
      s.i++; s.t = 0;
    }
    return true;
  }

  // ---------------------------------------------------------------- příkazy

  /** Přivede dělníka na nejbližší volné místo. */
  privest(bod: Bod, kind = Object.keys(this.os.rules.units)[0]!): Clovek | null {
    if (this.lide.length >= MAX_UNITS) { this.hlas(`Víc než ${MAX_UNITS} dělníků na mapě být nemůže.`); return null; }
    const plne = new Set(this.lide.filter((u) => !u.doma && !u.up).map((u) => u.b));
    const poradi = this.os.g.quads.map((_, b): [number, number] => { const [x, z] = stredBunky(this.os.g, b); return [Math.hypot(x - bod[0], z - bod[1]) + (plne.has(b) ? 1.5 : 0), b]; }).sort((p, q) => p[0] - q[0]);
    const kde = poradi.find(([, b]) => this.schudna(b) && !this.obec().domy.has(b))?.[1];
    if (kde === undefined) { this.hlas('Na téhle mapě není kam dělníka postavit.'); return null; }
    const u: Clovek = { id: this.dalsi++, kind, b: kde, up: false, misto: this.stred(kde), smer: [0, 1], cesta: [], job: { type: 'idle' }, pracuje: false };
    this.lide.push(u);
    return u;
  }

  private uzel(u: Clovek): number { return u.b + (u.up ? this.N : 0); }
  private cesta(u: Clovek, cil: (uzel: number) => boolean): number[] | null {
    // Z domu vedou kterékoli dveře, rozhodne nejkratší cesta. Kdo stojí ve dveřích, je na tom stejně.
    const d = u.doma ? this.dum(u.doma.b) : u.up || this.schudna(u.b) ? null : this.dum(u.b);
    if (!d) {
      const s = this.useky.get(u);
      // Rozejitý člověk nejdřív dojde, kam vykročil, aby neskočil zpátky.
      if (!s || s.cil === null) return this.hledej(this.uzel(u), cil);
      const p = this.hledej(s.cil, cil);
      return p && [s.cil, ...p];
    }
    let best: number[] | null = null;
    for (const v of d.vchody) { const p = this.hledej(v.uzel, cil); if (p && (!best || p.length + 1 < best.length)) best = [v.uzel, ...p]; }
    return best;
  }
  private vyraz(u: Clovek, cesta: number[], job: Prace): void {
    u.pracuje = false;
    delete u.post;
    u.job = job;
    const s = this.useky.get(u);
    if (s && s.cil !== null && s.cil === cesta[0]) { u.cesta = cesta; return; }
    this.useky.delete(u);
    const d = u.doma ? this.dum(u.doma.b) : u.up || this.schudna(u.b) ? null : this.dum(u.b);
    delete u.doma;
    u.cesta = cesta;
    if (!d || cesta.length === 0) return;
    const v = d.vchody.find((e) => e.uzel === cesta[0])!;
    // Dveřmi se vychází z prahu, hradem se projde rovnou.
    u.misto = v.prah ? [...v.prah] : this.stred(v.uzel);
    this.useky.set(u, this.rovne(u, v.prah ? this.stred(v.uzel) : u.misto, v.uzel));
  }

  /** Pošle člověka na zem, nebo nahoru na ochoz či most. */
  jit(u: Clovek, b: number, nahoru: boolean): boolean {
    const prani = b + (nahoru ? this.N : 0);
    const cil = nahoru ? this.volnyOchoz(u, prani) : prani;
    if (cil === null) { this.hlas('Na ochozu už není místo.'); return false; }
    const p = this.cesta(u, (n) => n === cil);
    if (!p) { this.hlas('Tam se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'move' });
    return true;
  }
  vejit(u: Clovek, b: number): boolean {
    const d = this.dum(b);
    if (!d) { this.hlas('Tady žádný dům nestojí.'); return false; }
    if (u.doma && d.bunky.includes(u.doma.b)) return false;
    if (this.obyvatele(d).length >= d.vejde) { this.hlas(`Dům je plný, vejde se do něj ${d.vejde} lidí.`); return false; }
    if (d.vchody.length === 0) { this.hlas('Do domu se teď nedá vejít, dveře nemá nebo k nim nevede cesta.'); return false; }
    const cile = new Set(d.vchody.map((v) => v.uzel));
    const p = this.cesta(u, (n) => cile.has(n));
    if (!p) { this.hlas('K domu se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'enter', b: d.b });
    return true;
  }
  vyjit(u: Clovek): boolean {
    if (!u.doma) return false;
    const p = this.cesta(u, (n) => !this.obec().domy.has(n % this.N));
    if (!p) { this.hlas('Z domu teď není kudy vyjít.'); return false; }
    this.vyraz(u, p, { type: 'move' });
    return true;
  }
  private maDrevo(b: number): boolean { return this.obec().stromy.get(b)?.some((t) => t.state !== 'stump' && (this.os.rules.trees[t.species]?.wood[t.size] ?? 0) > 0) ?? false; }
  /** Co se na buňce dá těžit. */
  surovina(b: number): 'strom' | 'skala' | null { return (this.obec().skaly.get(b) ?? 0) > 0 ? 'skala' : this.maDrevo(b) ? 'strom' : null; }
  tezit(u: Clovek, b: number, ticho = false): boolean {
    const co = this.surovina(b);
    if (!co) return false;
    const { g } = this.os;
    const rohy = new Set(g.quads[b]!);
    const p = this.cesta(u, (n) => n < this.N && g.quads[n]!.some((q) => rohy.has(q)));
    if (!p) { if (!ticho) this.hlas('K surovině se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'gather', b, co, cas: 0 });
    return true;
  }

  /** Nejbližší uzel ochozu, kde na člověka zbývá místo; počítají se i ti, kdo tam teprve jdou. */
  private volnyOchoz(u: Clovek, od: number): number | null {
    const kolik = new Map<number, number>();
    for (const o of this.lide) if (o !== u && !o.doma) { const k = o.cesta[o.cesta.length - 1] ?? this.uzel(o); kolik.set(k, (kolik.get(k) ?? 0) + 1); }
    const fronta = [od];
    const seen = new Set(fronta);
    for (const n of fronta) {
      const l = this.mista(n);
      if (l ? (kolik.get(n) ?? 0) < l.length : n === od) return n;
      for (const [k] of this.kroky(n)) if (k >= this.N && !seen.has(k)) { seen.add(k); fronta.push(k); }
    }
    return null;
  }

  // ---------------------------------------------------------------- čas

  /** Posune čas o dt sekund. Vrátí true, když se na obrazovce něco hýbe. */
  krok(dt: number): boolean {
    if (this.lide.length === 0) return false;
    this.cas += dt;
    // Voda stoupá a klesá i bez staveb, proto se brody jednou za čas zjistí znovu.
    if (this.cas - this.vodaV > 4) this.hlidejVodu();
    if (this.overit) { this.overit = false; for (const u of this.lide) this.over(u); }
    let hybe = false;
    for (const u of this.lide) hybe = this.krokCloveka(u, dt) || hybe;
    return hybe;
  }

  /** Po změně města: nestojí člověk ve zdi nebo ve vzduchu? */
  private over(u: Clovek): void {
    this.useky.delete(u);
    if (u.doma) { const d = this.dum(u.doma.b); if (d) { u.doma.b = d.b; return; } delete u.doma; }
    if (u.up) {
      const m = this.os.mapka([u.b])!;
      if (this.svet(m).hasUp(...xy(m.pole[0]!))) { if (u.cesta.length === 0) { const [x, , z] = u.misto; u.misto = [x, this.stred(this.uzel(u))[1], z]; } return; }
      // Hradba pod nohama zmizela: člověk je zpátky na zemi.
      u.up = false; u.cesta = []; delete u.post;
      if (u.job.type === 'move') u.job = { type: 'idle' };
    }
    const o = this.obec();
    if ((o.domy.has(u.b) || o.hradby.has(u.b)) && !this.schudna(u.b)) {
      const [x, z] = stredBunky(this.os.g, u.b);
      const kde = this.os.g.quads.map((_, b): [number, number] => { const [a, c] = stredBunky(this.os.g, b); return [Math.hypot(a - x, c - z), b]; }).sort((p, q) => p[0] - q[0]).find(([, b]) => this.schudna(b) && !o.domy.has(b));
      if (kde) { u.b = kde[1]; u.misto = this.stred(u.b); u.cesta = []; u.job = { type: 'idle' }; }
      return;
    }
    const m = this.os.mapka([u.b])!;
    const w = this.svet(m);
    const [p, q] = zlomky(this.os.g, u.b, u.misto[0], u.misto[2]);
    const [x, y] = xy(m.pole[0]!);
    u.misto[1] = w.unitHeight({ up: false, path: [] } as unknown as Unit, x + Math.min(0.999, p), y + Math.min(0.999, q));
  }

  private krokCloveka(u: Clovek, dt: number): boolean {
    const rule = this.os.rules.units[u.kind]!;
    if (u.doma) return this.bydli(u, u.doma);
    const go = rule.speed * dt;
    const s = this.useky.get(u);
    if (s) {
      if (!this.jdi(u, s, go)) return true;
      this.useky.delete(u);
      if (s.cil !== null) { u.b = s.cil % this.N; u.up = s.cil >= this.N; if (u.cesta[0] === s.cil) u.cesta.shift(); } else if (u.job.type === 'enter') this.uvnitr(u, u.job.b);
      return true;
    }
    if (u.cesta.length > 0) {
      const dal = u.cesta[0]!;
      if (dal === this.uzel(u)) { u.cesta.shift(); return true; }
      const novy = this.usek(u, dal);
      if (novy) { this.useky.set(u, novy); return true; }
      // Cestu mezitím něco zahradilo: najdi jinou, nebo zůstaň stát.
      this.zapomenCesty();
      const cil = u.cesta[u.cesta.length - 1]!;
      const p = this.cesta(u, (n) => n === cil);
      u.cesta = p ?? [];
      if (!p) { u.job = { type: 'idle' }; this.hlas('Cesta je zahrazená.'); } else if (p[0] === dal) u.cesta = [];
      return true;
    }
    if (u.job.type === 'enter') { this.kDverim(u, u.job.b); return true; }
    if (u.job.type === 'gather') { this.pracuj(u, u.job, dt); return true; }
    u.job = { type: 'idle' };
    u.pracuje = false;
    return this.postavSe(u);
  }

  private kDverim(u: Clovek, b: number): void {
    const d = this.dum(b);
    const v = d?.vchody.find((e) => e.uzel === this.uzel(u));
    if (!d || !v) { u.job = { type: 'idle' }; this.hlas('Dům už tu nestojí.'); return; }
    if (this.obyvatele(d).length >= d.vejde) { u.job = { type: 'idle' }; this.hlas('Dům se mezitím zaplnil.'); return; }
    if (v.prah) this.useky.set(u, this.rovne(u, [...v.prah], null)); else this.uvnitr(u, b);
  }
  private uvnitr(u: Clovek, b: number): void {
    u.job = { type: 'idle' };
    u.up = false;
    const d = this.dum(b);
    if (!d || this.obyvatele(d).length >= d.vejde) { this.hlas('Dům se mezitím zaplnil.'); this.useky.set(u, this.rovne(u, this.stred(this.uzel(u)), this.uzel(u))); return; }
    u.b = d.b;
    u.doma = { b: d.b, spot: -1, until: this.cas + INDOORS / TICKS_PER_SECOND };
  }
  /** V domě se střídá chvíle uvnitř s pobytem na střeše, v lodžii nebo v arkádě. Každé místo má jen jednoho člověka. */
  private bydli(u: Clovek, doma: NonNullable<Clovek['doma']>): boolean {
    const d = this.dum(doma.b);
    if (!d) { delete u.doma; this.overit = true; return true; }
    const pred = doma.spot;
    if (doma.spot >= d.mista.length) doma.spot = -1;
    if (this.cas >= doma.until) {
      if (doma.spot >= 0) { doma.spot = -1; doma.until = this.cas + INDOORS / TICKS_PER_SECOND; } else {
        const plna = new Set(this.obyvatele(d).map((o) => o.doma!.spot));
        const volna = d.mista.flatMap((_, i) => (plna.has(i) ? [] : [i]));
        const nahoda = (n: number): number => hash(u.id, Math.floor(this.cas * 10) % 1e6, n);
        if (volna.length > 0) doma.spot = volna[Math.floor(nahoda(1) * volna.length)]!;
        doma.until = this.cas + 15 + 25 * nahoda(2);
      }
    }
    const m = d.mista[doma.spot];
    if (m) { u.misto = [...m.at]; u.smer = [...m.smer]; }
    return pred !== doma.spot;
  }
  /** Kde člověk v domě je vidět; null = uvnitř. */
  naMiste(u: Clovek): Spot['kind'] | null { return u.doma ? this.dum(u.doma.b)?.mista[u.doma.spot]?.kind ?? null : null; }

  /** Kdo na ochozu zůstane stát, zabere si volné místo, aby se lidé nepřekrývali. */
  private postavSe(u: Clovek): boolean {
    if (!u.up || (u.post !== undefined && u.post >= 0)) return false;
    if (u.post === -1 && Math.floor(this.cas) === Math.floor(this.cas - 0.1)) return false;
    const l = this.mista(this.uzel(u));
    if (!l) return false;
    const plna = new Set(this.lide.filter((o) => o !== u && o.up && o.b === u.b && o.cesta.length === 0).map((o) => o.post));
    const dal = (i: number): number => Math.hypot(l[i]!.at[0] - u.misto[0], l[i]!.at[2] - u.misto[2]);
    const [i] = l.map((_, k) => k).filter((k) => !plna.has(k)).sort((a, b) => dal(a) - dal(b) || a - b);
    if (i === undefined) {
      const cil = this.volnyOchoz(u, this.uzel(u));
      const p = cil === null ? null : this.cesta(u, (n) => n === cil);
      if (p && p.length > 0) this.vyraz(u, p, { type: 'move' }); else u.post = -1;
      return true;
    }
    u.post = i;
    const { at, smer } = l[i]!;
    const s = this.rovne(u, [...at], null);
    if (smer) s.body.push([at[0] + smer[0] * 0.001, at[1], at[2] + smer[1] * 0.001]), s.rychlost.push(1);
    this.useky.set(u, s);
    return true;
  }

  private pracuj(u: Clovek, job: Extract<Prace, { type: 'gather' }>, dt: number): void {
    const o = this.obec();
    if (this.surovina(job.b) !== job.co) {
      // Nejbližší další surovina stejného druhu do šesti dílků.
      const dalsi = [...(job.co === 'strom' ? o.stromy : o.skaly).keys()].map((b): [number, number] => { const [x, z] = stredBunky(this.os.g, b); return [Math.hypot(x - u.misto[0], z - u.misto[2]), b]; }).filter(([d, b]) => d < 6.5 && this.surovina(b) === job.co).sort((a, b) => a[0] - b[0]);
      u.job = { type: 'idle' }; u.pracuje = false;
      if (dalsi[0]) this.tezit(u, dalsi[0][1], true);
      return;
    }
    const rule = this.os.rules.units[u.kind]!;
    u.pracuje = true;
    const [x, z] = stredBunky(this.os.g, job.b);
    const [dx, dz] = [x - u.misto[0], z - u.misto[2]];
    const l = Math.hypot(dx, dz);
    if (l > 0.01) u.smer = [dx / l, dz / l];
    job.cas += dt;
    if (job.cas < (job.co === 'strom' ? rule.chopSeconds : rule.mineSeconds)) return;
    job.cas = 0;
    if (job.co === 'strom') {
      const stromy = o.stromy.get(job.b)!;
      const i = stromy.findIndex((t) => t.state !== 'stump' && (this.os.rules.trees[t.species]?.wood[t.size] ?? 0) > 0);
      const t = stromy[i]!;
      const kolik = Math.max(1, Math.round(this.os.rules.trees[t.species]!.wood[t.size]! * (t.scale ?? 1)));
      o.natezeno.wood = (o.natezeno.wood ?? 0) + kolik;
      // Nový seznam, protože ten starý může patřit kroku zpět.
      o.stromy.set(job.b, stromy.map((s, k) => (k === i ? { ...s, state: 'stump' as const } : s)));
      this.zmen();
      return;
    }
    const zbyva = o.skaly.get(job.b)! - 1;
    o.natezeno.stone = (o.natezeno.stone ?? 0) + 1;
    if (zbyva > 0) o.skaly.set(job.b, zbyva); else { o.skaly.delete(job.b); this.zmen(); }
  }

  // ---------------------------------------------------------------- ukládání

  /** Kopie pro krok zpět. */
  kopie(): Clovek[] { return structuredClone(this.lide); }
  vrat(l: Clovek[]): void { this.lide = structuredClone(l); this.useky = new WeakMap(); this.dalsi = Math.max(this.dalsi, ...l.map((u) => u.id + 1)); for (const u of this.lide) this.dokonci(u); this.overit = true; }
  /** Kdo byl v půli kroku, stojí po vrácení uprostřed své buňky. */
  private dokonci(u: Clovek): void { if (!u.doma && u.cesta.length > 0) u.misto = this.stred(this.uzel(u)); }
  zapis(): ZapisLidi { const prvni = Object.keys(this.os.rules.units)[0]; return this.lide.map((u) => ({ b: u.b, ...(u.up ? { up: 1 as const } : {}), ...(u.doma ? { doma: 1 as const } : {}), ...(u.kind === prvni ? {} : { kind: u.kind }) })); }
  /** Uložení lidé; kdo na síť nepatří, vynechá se. */
  nacti(x: unknown): void {
    this.lide = [];
    if (!Array.isArray(x)) return;
    for (const e of x.slice(0, MAX_UNITS) as Partial<ZapisLidi[number]>[]) {
      if (typeof e !== 'object' || e === null || !Number.isInteger(e.b) || e.b! < 0 || e.b! >= this.N) continue;
      const kind = typeof e.kind === 'string' && Object.hasOwn(this.os.rules.units, e.kind) ? e.kind : Object.keys(this.os.rules.units)[0]!;
      const b = e.b!;
      const u: Clovek = { id: this.dalsi++, kind, b, up: false, misto: [0, 0, 0], smer: [0, 1], cesta: [], job: { type: 'idle' }, pracuje: false };
      const d = e.doma ? this.dum(b) : null;
      if (d && this.obyvatele(d).length < d.vejde) { u.b = d.b; u.doma = { b: d.b, spot: -1, until: this.cas + 1 + this.lide.length % 5 }; u.misto = this.stred(u.b); } else {
        const m = this.os.mapka([b])!;
        u.up = e.up === 1 && this.svet(m).hasUp(...xy(m.pole[0]!));
        u.misto = this.stred(this.uzel(u));
      }
      this.lide.push(u);
    }
    this.overit = true;
  }
}

/** Kam se v uzlu dochází: doprostřed, na ochozu za zdí mimo osu, na mostě doprostřed mostovky. */
function cilUzlu(w: World, x: number, y: number, up: boolean): [number, number] {
  const s = w.structureAt(x, y);
  const most = up && !s ? w.viaductAt(x, y) : null;
  if (most) return deckSpot(w.spanRule(most), most, x, y) as [number, number];
  const [ox, oy] = up && s && hasWalk(s) ? innerShift(w, x, y) : [0, 0];
  return [x + 0.5 + ox, y + 0.5 + oy];
}
