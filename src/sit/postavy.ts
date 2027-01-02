import { CENTER, SLOTS } from '../sim/clutter';
import { terraced } from '../sim/fieldItems';
import { growing, type Harvest, tally } from '../sim/harvest';
import { Army, type ArmySave, NO_RIDE, type Order, type SoldierNote } from '../sim/army/army';
import { coversAt, coversOfSpot, obstacleAt } from '../sim/army/cover';
import type { At, Battlefield, Cover, Sea, Seat } from '../sim/army/field';
import { NO_WATER } from '../sim/army/fleet';
import { FIRE_TOLL, INSIDE, REACHED } from '../sim/fire';
import { stanNa } from './pokladani';
import { SQUAD } from '../sim/army/squads';
import { mostNad, mostovka } from './vrstvy';
import { BULWARKS, FALLEN, HANDS, strength } from '../sim/army/siege';
import { zbor } from './pozar';
import { holdText, type Place } from '../sim/army/holders';
import { craftOf } from '../sim/crafts';
import { Heap } from '../sim/lakes';
import { TICKS_PER_SECOND } from '../sim/constants';
import { climbSpot } from '../sim/climbs';
import { roofClimbSpot } from '../sim/roofClimbs';
import { hash } from '../sim/hash';
import { homeAt, roofSteps, type Spot, spotNear, threshold } from '../sim/homes';
import { SIDES, unitBase } from '../sim/houses';
import { choosePost, fits, type Floor, postsAt, takes } from '../sim/posts';
import { gathers, rolls } from '../sim/rules';
import { deckSpot } from '../sim/viaducts';
import { innerShift } from '../sim/innerWalk';
import { pace, pathSpot, toll } from '../sim/footing';
import type { Terraces } from '../sim/terraces';
import { terasySite } from './terasySite';
import { hasWalk, isStronghold, isWaterGate } from '../sim/walls';
import { INDOORS, MAX_UNITS, STAIRWELL, type Unit, type World } from '../sim/world';
import { stredBunky, vBunce, vyskaBunky, zlomky } from './krajina';
import type { Flag } from '../render/flags';
import { flagSpot } from '../render/flagSpot';
import { nahrad, stavba } from './hradby';
import { type Mapka, MAPKA } from './mapka';
import { naSit } from './obecModel';
import type { Obec, Osada, Prostranstvi } from './osada';
import type { Bod } from './sit';

/**
 * Lidé na křivé síti. Kam se dá vkročit, říkají pravidla hry na rovném kousku sítě; tady se kousky jen spojí do cesty přes celé město.
 * Uzel cesty je buňka + patro × počet buněk: 0 na zemi, 1 na ochozu, ve věži nebo na mostě, 2 na ploché střeše.
 */
type Bod3 = [number, number, number];
/** Úsek cesty rozdělený na drobné kroky: místa v síti a jak rychle se mezi nimi jde. */
interface Usek { body: Bod3[]; rychlost: number[]; i: number; t: number; cil: number | null }
export type Prace = { type: 'idle' } | { type: 'move' } | { type: 'enter'; b: number; /** Místo v domě, kam ho hráč staví. */ spot?: number } | { type: 'gather'; b: number; co: 'strom' | 'skala'; cas: number };
export interface Clovek {
  id: number; kind: string;
  /** Buňka, ve které je, a jestli nahoře. */
  b: number; up: boolean;
  /** Je na ploché střeše domu; up pak platí taky. */
  strecha?: boolean;
  misto: Bod3; smer: [number, number];
  cesta: number[]; job: Prace; pracuje: boolean;
  /** V kterém domě je (jeho nejmenší buňka), na jakém místě, −1 = uvnitř, a do kdy. Koho na místo postavil hráč (drzi), ten na něm zůstane. */
  doma?: { b: number; spot: number; until: number; drzi?: boolean };
  post?: number;
  /** Které místo má podle oddílu zabrat, až dojde. */
  sedadlo?: number;
  /** Loď, nebo člověk na palubě. */
  plove?: boolean;
}
interface Dum { b: number; bunky: number[]; vejde: number; remeslo: string | null; mista: { kind: Spot['kind']; at: Bod3; smer: [number, number]; kryt: Cover[] }[]; vchody: { uzel: number; prah: Bod3 | null }[]; /** Plochá střecha: výška a kroky na vedlejší buňky. */ strecha: Map<number, { h: number; kroky: [number, number][] }>; poklopy: number[] }
/** Kam se kliklo: buňka a patro, nebo místo v domě. */
export interface Kam { b: number; patro: Floor; spot?: number }
interface Stani { at: Bod3; smer?: [number, number]; kryt: Cover[]; seat: Seat }
export type ZapisLidi = ({ b: number; up?: 1; strecha?: 1; doma?: 1; spot?: number; post?: number; kind?: string } & SoldierNote)[];

const DILKU = 12;
/** Na kolik polí se dělí strana buňky při měření překážek. */
const POLI = 6;
const klic = (i: number, j: number): number => (i + 5000) * 10000 + j + 5000;
/** Otočí zábrany z mapky do směrů sítě. */
function natoc(m: Mapka, x: number, y: number, l: readonly Cover[]): Cover[] {
  return l.map((c) => {
    if (!c.dir) return c;
    const [a, b] = [naSit(m, x, y), naSit(m, x + c.dir[0] * 0.05, y + c.dir[1] * 0.05)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { ...c, dir: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] };
  });
}
const xy = (t: number): [number, number] => [t % MAPKA, Math.floor(t / MAPKA)];

export class Postavy {
  lide: Clovek[] = [];
  /** Strany, životy a držení budov, společné s rovnou mapou. */
  readonly vojsko: Army<Clovek>;
  /** Mění se se stavbami; podle toho se pozná, že se musí najít nové místo pro vlajky. */
  verze = 0;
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
  /** Výšky překážek v buňkách pro let šípů a hledání buňky podle místa. */
  private vysky = new Map<number, Float32Array>();
  private volne = new Map<number, boolean>();
  /** Jak vysoko je nad vodou v buňce most nebo klenba brány; −Infinity = loď neprojede. */
  private stropy = new Map<number, number>();
  private pole: Map<number, number[]> | null = null;
  private terasy: Terraces | null | undefined = undefined;
  /** Roste s každým pošlapaným polem; podle toho se město překreslí. */
  poslapano = 0;
  /** Jak moc prší; rozmáčí volnou půdu. Za mrazu nula. */
  dest = 0;

  /** obec vrací současné město, zmen ho po těžbě nechá překreslit. */
  constructor(readonly os: Osada, private readonly obec: () => Obec, private readonly hlas: (text: string) => void = () => {}, /** Město se změnilo; vid = je to na něm vidět a musí se překreslit. */ private readonly zmen: (vid: boolean) => void = () => {}, private readonly zapal: (b: number) => void = () => {}) {
    this.vojsko = new Army<Clovek>(this.bojiste(), () => this.os.rules);
    os.zaplaty().forEach((z, i) => { for (const b of z) this.zaplataBunky[b] = i; });
  }

  private get N(): number { return this.os.g.quads.length; }
  /** Po každé změně města nebo terénu: cesty se hledají znovu a kdo stojí na místě stavby, uhne. */
  zapomen(): void { this.verze++; this.prostor = null; this.zapomenCesty(); this.domy.clear(); this.stani.clear(); this.vysky.clear(); this.volne.clear(); this.stropy.clear(); this.terasy = undefined; this.overit = true; }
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
      for (const b of l) { this.hrany.delete(b); this.hrany.delete(b + this.N); this.zem.delete(b); this.stani.delete(b); }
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
    /** Sousedé, které se při rozvinutí záplaty dostali jinam: ve vrcholu, kde se buněk nepotkávají čtyři, se mapka trhá. */
    const mimo: [number, number][] = [];
    const m = this.os.mapka(this.os.zaplaty()[z]!, 3)!;
    const w = this.svet(m);
    const { kdo } = this.os.nalozeno!;
    const { sousedi } = this.os.g;
    const [T, wade] = [MAPKA * MAPKA, this.wade(Object.keys(this.os.rules.units)[0]!)];
    m.pole.forEach((t, k) => {
      const c = m.vlastni[k]!;
      const [x, y] = xy(t);
      if (w.walkable(x, y, wade)) this.zem.add(c);
      for (const j of sousedi[c]!) if (j >= 0 && !SIDES.some(([i, l]) => kdo[t + i + l * MAPKA] === j)) mimo.push([c, j]);
      for (const up of [0, 1]) {
        const out: [number, number][] = [];
        if (!up || w.hasUp(x, y)) w.steps(t + up * T, wade, (n, cena) => { const j = kdo[n % T]!; if (j >= 0 && (j === c || sousedi[c]!.includes(j) || this.pres(c, j))) out.push([j + (n >= T ? this.N : 0), cena]); });
        this.hrany.set(c + up * this.N, out);
      }
    });
    // Každý takový pár má vlastní mapku, na které vedle sebe leží.
    for (const [c, j] of mimo) {
      const d = this.os.mapka([c, j], 3)!;
      const s = this.svet(d);
      const kde = this.os.nalozeno!.kdo;
      const t = d.pole[d.vlastni.indexOf(c)]!;
      const [x, y] = xy(t);
      for (const up of [0, 1]) if (!up || s.hasUp(x, y)) {
        const out = this.hrany.get(c + up * this.N)!;
        s.steps(t + up * T, wade, (n, cena) => { const uzel = j + (n >= T ? this.N : 0); if (kde[n % T] === j && !out.some(([u]) => u === uzel)) out.push([uzel, cena]); });
      }
    }
  }
  /** Uzly, kam se dá z uzlu vkročit, a cena kroku. */
  kroky(uzel: number): [number, number][] {
    // Vedlejší dům zná svou střechu přesně jen ze své vlastní mapky.
    if (uzel >= 2 * this.N) return this.dum(uzel % this.N)?.strecha.get(uzel % this.N)?.kroky.filter(([n]) => this.vyskaStrechy(n % this.N) !== null) ?? [];
    this.spocti(uzel % this.N);
    return this.hrany.get(uzel)!;
  }
  /** Jak rychle se po buňce jde; v průchodu stavbou se nic nemění. */
  private puda(b: number): number { const o = this.obec(); const c = o.cesty.get(b); return !c && (o.domy.has(b) || o.hradby.has(b)) ? 1 : pace(this.os.rules.combat, c ? this.os.rules.roads[c] ?? null : null, this.dest); }
  private terasyTady(): Terraces | null { return (this.terasy ??= terasySite(this.os, this.obec())); }
  /** Co krok stojí: po cestě míň, opatrného přes pole mnohem víc. */
  private plat(u: Clovek): (uzel: number, krok: number) => number {
    const T = this.vojsko.careful(u) ? this.terasyTady() : null;
    const hori = this.os.voda?.ohen?.lit ?? false;
    return (n, krok) => (n >= this.N ? krok : krok / this.puda(n) + (T ? toll(T, n) : 0)) + (hori && this.zar(n) > 0 ? FIRE_TOLL : 0);
  }
  /** Jak silně hoří v uzlu, 0 až 1. */
  private zar(n: number): number { const o = this.os.voda?.ohen; return o?.lit ? o.blazeAt(n % this.N, REACHED[Math.floor(n / this.N)]!) : 0; }
  private jezdec(kind: string): boolean { return rolls(this.os.rules.units[kind]!); }
  /** Smí druh postavy do uzlu? Jezdec jen na zem a na mosty. */
  smi(kind: string, uzel: number): boolean {
    if (this.os.rules.units[kind]!.ship) return false;
    if (!this.jezdec(kind)) return true;
    // Obléhací věž se nevejde do brány, do průjezdu ani pod most.
    if (uzel < this.N) { const o = this.obec(); return this.os.rules.units[kind]!.engine?.work !== 'tower' || (!o.hradby.has(uzel) && !o.domy.has(uzel) && !mostNad(o, uzel)); }
    const [o, b] = [this.obec(), uzel % this.N];
    return uzel < 2 * this.N && !o.domy.has(b) && (o.hradby.get(b)?.s.type ?? 'bridge') === 'bridge';
  }
  /** Výška ploché střechy, po které se chodí, nebo null. */
  vyskaStrechy(b: number): number | null { return this.dum(b)?.strecha.get(b)?.h ?? null; }
  /** Dá se po buňce chodit po zemi? Platí i pro průjezd domem. */
  schudna(b: number): boolean { this.spocti(b); return this.zem.has(b); }

  /** Nejkratší cesta k uzlu, který splní cil; bez výchozího uzlu, null = nevede. */
  hledej(od: number, cil: (uzel: number) => boolean, schody?: ReadonlyMap<number, number[]>, smi: (uzel: number) => boolean = () => true, plat: (uzel: number, krok: number) => number = (_, krok) => krok): number[] | null {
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
      for (const [n, krok] of [...this.kroky(u), ...(schody?.get(u) ?? []).map((n): [number, number] => [n, 4])]) {
        if (!smi(n)) continue;
        const dal = c + plat(n, krok);
        if (dal < (cena.get(n) ?? Infinity)) { cena.set(n, dal); z.set(n, u); halda.push(dal, n); }
      }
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
        b: Math.min(...bunky), bunky, vejde: home.capacity, remeslo: craftOf(w, ...home.tiles[0]!),
        mista: home.spots.map((s) => { const [x, z] = naSit(m, s.x, s.y); return { kind: s.kind, at: [x, s.h, z], smer: smer(s.x, s.y, s.d), kryt: natoc(m, s.x, s.y, coversOfSpot(s)) }; }),
        vchody: w.entries(home, this.wade(Object.keys(this.os.rules.units)[0]!)).flatMap(({ node, door }) => {
          const j = kdo[node % T]!;
          if (j < 0) return [];
          let prah: Bod3 | null = null;
          if (door) { const [x, z] = naSit(m, ...threshold(w, door)); prah = [x, zaklad, z]; }
          return [{ uzel: j + (node >= T ? this.N : 0), prah }];
        }),
        strecha: new Map([...home.roof].map(([t, h]) => {
          const kroky: [number, number][] = [];
          const c = kdo[t]!;
          roofSteps(w, ...xy(t), (x, y, cena) => { const j = kdo[w.tile(x, y)]!; if (j >= 0 && (this.os.g.sousedi[c]!.includes(j) || this.pres(c, j))) kroky.push([j + 2 * this.N, cena]); });
          return [c, { h, kroky }];
        })),
        poklopy: home.hatches.map((t) => kdo[t]!),
      };
    }
    for (const c of bunky) this.domy.set(c, d);
    return d;
  }
  obyvatele(d: Dum): Clovek[] { return this.lide.filter((u) => u.doma && d.bunky.includes(u.doma.b)); }

  /** Je dům plný vlastních lidí? Soupeři místo nebrání, do obsazeného domu se dá vtrhnout. */
  private plny(d: Dum, u: Clovek): boolean { return this.obyvatele(d).filter((o) => o !== u && this.vojsko.side(o) === this.vojsko.side(u)).length >= d.vejde; }

  /** Budova na buňce, kterou jde držet: obyvatelný dům, věž nebo brána s věžemi. */
  budovaNa(b: number): Place | null {
    const d = this.dum(b);
    if (d) return { key: d.b, house: true, craft: d.remeslo };
    const f = this.obec().hradby.get(b);
    return f && !f.s.ruined && isStronghold(f.s) ? { key: f.hlavni, house: false, craft: null } : null;
  }
  /** Kdo budovu drží, slovy do panelu; null = držet se nedá. */
  drzi(b: number): string | null {
    const co = this.budovaNa(b);
    return co && holdText(this.vojsko.holders().get(co.key), this.os.rules.combat);
  }
  /** Budova, ve které člověk je. Kdo věží nebo hradem jen prochází, nepočítá se. */
  private budova(u: Clovek): Place | null {
    const d = u.doma || u.strecha || (u.up && u.cesta.length === 0) ? this.budovaNa(u.doma?.b ?? u.b) : null;
    return d && u.strecha ? { ...d, out: true } : d;
  }

  /** Kde na budově stojí žerď vlajky; hledá se znovu jen po změně staveb. */
  private zerde = new Map<number, Omit<Flag, 'side'> | null>();
  private zerdeVerze = -1;
  /** Vlajky na budovách, ve kterých někdo je. */
  vlajky(): Flag[] {
    if (this.zerdeVerze !== this.verze) { this.zerdeVerze = this.verze; this.zerde.clear(); }
    return [...this.vojsko.holders().values()].flatMap(({ place: { key, house }, side }) => {
      let z = this.zerde.get(key);
      if (z === undefined) {
        const m = this.os.mapka(house ? this.os.dum(this.obec(), key) : stavba(this.obec(), key));
        const kde = m && flagSpot(this.svet(m), ...xy(m.pole[0]!));
        z = null;
        if (kde) { const [x, y] = naSit(m!, kde.x, kde.y); z = { x, y: kde.h, z: y, size: kde.size }; }
        this.zerde.set(key, z);
      }
      return z ? [{ ...z, side }] : [];
    });
  }

  /** Kousek sítě, na kterém uzel leží; pro střechu celý dům, aby seděl její tvar. */
  private tady(uzel: number): { m: Mapka; w: World; x: number; y: number; patro: Floor } {
    const b = uzel % this.N;
    const patro = Math.floor(uzel / this.N) as Floor;
    const m = this.os.mapka(patro === 2 ? this.os.dum(this.obec(), b) : [b])!;
    const [x, y] = xy(m.pole[patro === 2 ? m.vlastni.indexOf(b) : 0]!);
    return { m, w: this.svet(m), x, y, patro };
  }
  /** Místa, kde se v uzlu dá stát; null = tady se nepočítají. */
  private mista(uzel: number): Stani[] | null {
    let l = this.stani.get(uzel);
    if (l !== undefined) return l;
    const { m, w, x, y, patro } = this.tady(uzel);
    l = postsAt(w, x, y, patro)?.map((p): Stani => {
      const [a, z] = naSit(m, p.x, p.y);
      const h = w.unitHeight({ up: patro > 0, roof: patro === 2, path: [] } as unknown as Unit, p.x, p.y);
      const kryt = natoc(m, p.x, p.y, coversAt(w, x, y, patro, p.x, p.y));
      if (!p.look) return { at: [a, h, z], kryt, seat: { x: a, y: z, h } };
      const [c, e] = naSit(m, p.x + p.look[0] * 0.05, p.y + p.look[1] * 0.05);
      const d = Math.hypot(c - a, e - z) || 1;
      const smer: [number, number] = [(c - a) / d, (e - z) / d];
      return { at: [a, h, z], smer, kryt, seat: { x: a, y: z, h, look: smer } };
    }) ?? null;
    this.stani.set(uzel, l);
    return l;
  }
  /** Prostředek uzlu, kam se dochází, s výškou. Kdo na věži stojí, je na její plošině; kdo jí jen prochází, je v úrovni ochozu. */
  private stred(uzel: number, stoji = false): Bod3 {
    const { m, w, x, y, patro } = this.tady(uzel);
    const up = patro > 0;
    const [px, py] = patro === 2 ? [x + 0.5, y + 0.5] : cilUzlu(w, x, y, up);
    const [a, z] = naSit(m, px, py);
    return [a, w.unitHeight({ up, roof: patro === 2, path: stoji ? [] : [1] } as unknown as Unit, px, py), z];
  }

  /** Úsek z místa, kde člověk stojí, do sousedního uzlu. null = mezitím tam cesta nevede. */
  private usek(u: Clovek, cil: number): Usek | null {
    const { os, N } = this;
    if (cil >= 2 * N) return u.strecha && this.kroky(this.uzel(u)).some(([n]) => n === cil) ? this.poStrese(u, cil) : null;
    if (u.strecha) return null;
    if (this.vojsko.siege.ramp(u, this.uzel(u), cil)) return this.poVezi(u, cil);
    // Šířku je třeba zjistit dřív, protože si k tomu síť nahraje do společného světa jiný kousek.
    const pruh = this.vojsko.lane(u);
    const vedle = pruh !== null && this.siroka(this.uzel(u)) && this.siroka(cil);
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
    let [bx, by] = cilUzlu(w, ...xy(kam % T), nahoru);
    // Oddíl jde vedle sebe, kde je místo; jinak středem jeden za druhým.
    // Opatrný si na poli najde pěšinu nebo schodiště.
    const pole = !nahoru && this.vojsko.careful(u) ? this.terasyTady() : null;
    const pesina = pole && pathSpot(pole, cil);
    if (pesina) {
      const [p, q] = pesina;
      const [px, py] = [[p, q], [q, 1 - p], [1 - p, 1 - q], [1 - q, p]][m.rot[kam]!]!;
      const [i, j] = xy(kam);
      [bx, by] = [i + px!, j + py!];
    } else if (vedle) {
      const [ex, ey] = [bx - x - 0.5, by - y - 0.5];
      const l = Math.hypot(ex, ey) || 1;
      [bx, by] = [bx + (ex * pruh[0] - ey * pruh[1]) / l, by + (ey * pruh[0] + ex * pruh[1]) / l];
    }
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
  /** Obléhací věží na ochoz nebo z něj: uvnitř nahoru a po můstku. */
  private poVezi(u: Clovek, cil: number): Usek {
    const [a, b] = [this.stred(this.uzel(u)), this.stred(cil)];
    const hrana = (h: number): Bod3 => [(a[0] + b[0]) / 2, h, (a[2] + b[2]) / 2];
    return { body: [[...u.misto], hrana(u.misto[1]), hrana(b[1]), b], rychlost: [1, 1, 1, 1], i: 0, t: 0, cil };
  }
  /** Krok po střeše; na schodiště o patro výš nebo níž se jde po schodech. */
  private poStrese(u: Clovek, cil: number): Usek {
    const kam = this.stred(cil);
    const d = this.dum(u.b);
    const c = cil % this.N;
    if (!d || Math.abs(kam[1] - u.misto[1]) < 0.3) return this.rovne(u, kam, cil);
    const m = this.os.mapka(d.bunky)!;
    const w = this.svet(m);
    const [a, b] = [u.b, c].map((i) => xy(m.pole[m.vlastni.indexOf(i)]!)) as [[number, number], [number, number]];
    const body: Bod3[] = [[...u.misto]];
    for (let k = 1; k < 24; k++) { const s = roofClimbSpot(w, a[0] + 0.5 + ((b[0] - a[0]) * k) / 24, a[1] + 0.5 + ((b[1] - a[1]) * k) / 24); if (s) { const [x, z] = naSit(m, s.x, s.y); body.push([x, s.h, z]); } }
    body.push(kam);
    return { body, rychlost: body.map(() => 1), i: 0, t: 0, cil };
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

  // ---------------------------------------------------------------- bojiště

  /** Buňka pod místem, −1 = mimo síť. */
  private bunkaV(x: number, z: number): number {
    const { g } = this.os;
    if (!this.pole) {
      this.pole = new Map();
      for (const [b, q] of g.quads.entries()) {
        const [xs, zs] = [q.map((p) => g.P[p]![0]), q.map((p) => g.P[p]![1])];
        for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) for (let j = Math.floor(Math.min(...zs)); j <= Math.floor(Math.max(...zs)); j++) { const k = klic(i, j); const l = this.pole.get(k); if (l) l.push(b); else this.pole.set(k, [b]); }
      }
    }
    return this.pole.get(klic(Math.floor(x), Math.floor(z)))?.find((b) => vBunce(g, b, x, z)) ?? -1;
  }
  /** Jak vysoko v místě sahá terén nebo stavba; buňka se změří jednou a pak si výšky pamatuje. */
  private prekazka(x: number, z: number): number {
    const b = this.bunkaV(x, z);
    if (b < 0) return -Infinity;
    let l = this.vysky.get(b);
    if (!l) {
      const m = this.os.mapka([b])!;
      const w = this.svet(m);
      const [i, j] = xy(m.pole[0]!);
      this.vysky.set(b, l = Float32Array.from({ length: POLI * POLI }, (_, k) => obstacleAt(w, i + ((k % POLI) + 0.5) / POLI, j + (Math.floor(k / POLI) + 0.5) / POLI)));
    }
    const [u, v] = zlomky(this.os.g, b, x, z);
    return l[Math.min(POLI - 1, Math.floor(v * POLI)) * POLI + Math.min(POLI - 1, Math.floor(u * POLI))]!;
  }
  /** Je v uzlu dost místa, aby šli lidé vedle sebe? */
  private siroka(uzel: number): boolean {
    if (uzel >= this.N) return false;
    let s = this.volne.get(uzel);
    if (s === undefined) {
      const o = this.obec();
      s = !o.domy.has(uzel) && !o.hradby.has(uzel) && !mostNad(o, uzel) && this.schudna(uzel);
      if (s) { const m = this.os.mapka([uzel])!; const [x, y] = xy(m.pole[0]!); s = !climbSpot(this.svet(m), x + 0.5, y + 0.5); }
      this.volne.set(uzel, s);
    }
    return s;
  }
  /** Dá se v buňce nabrat do kbelíku? Stačí voda hned vedle, která není moc hluboko pod břehem, studna nebo kašna. */
  private uVody(b: number): boolean {
    const { voda, rules, g } = this.os;
    const { veci } = this.obec();
    const vyska = (c: number): number => this.zeme(c, ...stredBunky(g, c));
    return [b, ...g.sousedi[b]!].some((c) => {
      if (c < 0) return false;
      const d = voda?.hloubka(c) ?? 0;
      if (d > 0.05 && vyska(b) - vyska(c) - d <= 1.2) return true;
      for (let k = 0; k < SLOTS; k++) if (rules.fire.bucket.wells.includes(veci.get(c * SLOTS + k) ?? '')) return true;
      return false;
    });
  }
  /** Druh úrody, která v buňce ještě zbývá; null = není co zničit. */
  uroda(b: number): string | null {
    const o = this.obec();
    const id = o.pole.get(b);
    return id !== undefined && (o.poslap.get(b) ?? 0) < this.os.rules.combat.plunder.passes && growing(this.os.rules.clutter.crops[id], this.os.svet.climate.season) ? id : null;
  }
  /** Kolik úrody na mapě roste a kolik z ní zbývá. */
  sklizen(): Harvest { const o = this.obec(); return tally(this.os.rules, this.os.svet.climate.season, [...o.pole].map(([b, id]) => [id, o.poslap.get(b) ?? 0] as const), o.popel.values()); }
  private poslapej(b: number, kolik: number): void {
    if (this.uroda(b) === null) return;
    const { poslap } = this.obec();
    const { passes } = this.os.rules.combat.plunder;
    const n = Math.min(passes, (poslap.get(b) ?? 0) + kolik);
    poslap.set(b, n);
    this.poslapano++;
    if (n >= passes) this.os.voda?.ohen?.stale();
  }
  private bojiste(): Battlefield<Clovek> {
    const at = ([x, h, y]: Bod3): At => ({ x, y, h });
    return {
      sea: this.more(),
      people: () => this.lide,
      place: (u) => this.budova(u),
      at: (u) => (this.vojsko.brawls(u) || (u.doma && this.naMiste(u) === null) ? null : at(u.misto)),
      left: (u) => u.cesta.length,
      busy: (u) => u.job.type === 'gather' || u.job.type === 'enter',
      top: (x, y) => this.prekazka(x, y),
      covers: (u) => (u.doma ? this.dum(u.doma.b)?.mista[u.doma.spot]?.kryt : this.mista(this.uzel(u))?.[Math.max(0, u.post ?? 0)]?.kryt) ?? [],
      face: (u, dx, dy) => { const d = Math.hypot(dx, dy); if (d > 0) u.smer = [dx / d, dy / d]; },
      ignite: (x, y) => { const b = this.bunkaV(x, y); if (b >= 0) this.zapal(b); },
      alight: (x, y) => { const o = this.os.voda?.ohen; if (!o || o.burning === 0) return false; const b = this.bunkaV(x, y); return b >= 0 && o.alight(b); },
      heat: (u) => {
        const o = this.os.voda?.ohen;
        if (!o?.lit || u.plove) return null;
        const d = u.doma ? this.os.dum(this.obec(), this.dum(u.doma.b)?.b ?? u.doma.b) : null;
        const power = d ? Math.max(0, ...d.map((b) => o.blazeAt(b, INSIDE))) : this.zar(this.uzel(u));
        return power > 0 ? { power, inside: d !== null } : null;
      },
      hot: (n) => this.zar(n) > 0,
      tent: (u) => !u.doma && !u.up && !u.plove && stanNa(this.os, this.obec(), u.b) !== null,
      fires: () => this.os.voda?.ohen?.cellsAlight ?? [],
      douse: (b) => this.os.voda?.ohen?.splash(b) ?? false,
      wet: (n) => n < this.N && this.uVody(n),
      crop: (n) => { const kind = n < this.N ? this.uroda(n) : null; return kind === null ? null : { kind, paths: terraced(this.os.rules.clutter.crops[kind]!) }; },
      trample: (n, kolik) => this.poslapej(n, kolik),
      nearest: (u, cil) => this.cesta(u, cil),
      rain: () => this.dest,
      node: (u) => this.uzel(u),
      stand: (u) => {
        if (u.doma || u.plove || u.job.type === 'gather' || u.job.type === 'enter') return null;
        const cil = u.cesta[u.cesta.length - 1];
        return cil === undefined ? { node: this.uzel(u), seat: u.sedadlo ?? (u.post !== undefined && u.post >= 0 ? u.post : undefined) } : { node: cil, seat: u.sedadlo };
      },
      middle: (n) => at(this.stred(n, true)),
      near: (n) => this.kroky(n).flatMap(([k]) => (Math.floor(k / this.N) === Math.floor(n / this.N) ? [k] : [])),
      seats: (n) => this.mista(n)?.map((s) => s.seat) ?? null,
      route: (u, cil, kam) => this.cesta(u, cil, kam % this.N),
      send: (u, cesta, sedadlo) => {
        if (cesta.length > 0) this.vyraz(u, cesta, { type: 'move' }); else if (!u.doma) {
          // Zastaví na místě, i když už přešel do vedlejší buňky.
          if (!u.up && u.cesta.length > 0) { const b = this.bunkaV(u.misto[0], u.misto[2]); if (b >= 0 && this.schudna(b)) u.b = b; }
          u.cesta = [];
          this.useky.delete(u); delete u.post; u.job = { type: 'idle' };
        }
        if (sedadlo !== undefined) u.sedadlo = sedadlo;
      },
      rides: (u, n) => this.smi(u.kind, n),
      look: (u) => u.smer,
      bulwark: (x, y) => { const b = this.bunkaV(x, y); return b < 0 ? null : this.opevneni(b); },
      batter: (x, y, n) => { const b = this.bunkaV(x, y); return b >= 0 && this.otluc(b, n); },
      beside: (n) => { const o = this.obec(); return this.os.g.sousedi[n % this.N]!.filter((b) => b >= 0 && !o.hradby.has(b) && !o.domy.has(b) && this.schudna(b)); },
      deck: (n) => { const s = this.obec().hradby.get(n % this.N)?.s; return s && !s.ruined && hasWalk(s) ? (n % this.N) + this.N : null; },
      carry: (u, stroj, x, y, smer) => this.vez(u, stroj, x, y, smer),
      wide: (u) => !u.doma && this.siroka(this.uzel(u)) && (u.cesta.length === 0 || this.siroka(u.cesta[0]!)),
    };
  }
  /** Je na buňce molo? */
  private molo(b: number): boolean { const { veci } = this.obec(); if (veci.size === 0) return false; for (let s = CENTER; s < SLOTS; s++) { const k = veci.get(b * SLOTS + s); if (k) { const r = this.os.rules.clutter.items[k]; return r?.joins === true && r.water === true; } } return false; }
  private strop(b: number): number {
    let h = this.stropy.get(b);
    if (h !== undefined) return h;
    const o = this.obec();
    const s = o.hradby.get(b)?.s;
    const most = mostNad(o, b);
    h = Infinity;
    if (o.domy.has(b) || (o.skaly.get(b) ?? 0) > 0 || this.molo(b)) h = -Infinity;
    else if (s?.type === 'bridge') h = s.size === 1 ? this.stred(b + this.N)[1] : s.open ? this.stred(b)[1] : Infinity;
    // Vodní branou projede jen malý člun, když je zvednutá mříž.
    else if (s) h = isWaterGate(s) && s.open ? NaN : -Infinity;
    if (most) h = Math.min(h, mostovka(this.os, most) - 0.1);
    this.stropy.set(b, h);
    return h;
  }
  private hladina(x: number, z: number): number { const { voda } = this.os; if (!voda) { const b = this.bunkaV(x, z); return b < 0 ? 0 : this.zeme(b, x, z); } return voda.hladinaV(x, z)?.hladina ?? voda.vyskaMista(x, z); }
  /** Voda pro lodě. */
  private more(): Sea<Clovek> {
    return {
      cell: (x, z) => this.bunkaV(x, z),
      count: this.os.g.quads.length,
      center: (b) => stredBunky(this.os.g, b) as [number, number],
      around: (b) => this.os.g.sousedi[b]!.filter((n) => n >= 0),
      depth: (x, z, { tall, beam }) => {
        const d = this.os.voda?.hloubkaV(x, z) ?? 0;
        const b = d > 0 ? this.bunkaV(x, z) : -1;
        if (b < 0) return 0;
        const h = this.strop(b);
        return h === Infinity || (Number.isNaN(h) ? tall <= 0.7 && beam <= 0.5 : h - this.hladina(x, z) >= tall) ? d : 0;
      },
      level: (x, z) => this.hladina(x, z),
      land: (b) => { const o = this.obec(); return !o.domy.has(b) && !o.hradby.has(b) && this.schudna(b) && (this.molo(b) || (this.os.voda?.hloubka(b) ?? 0) <= 0.25); },
      pier: (b) => this.molo(b),
      float: (u, x, z, h, smer) => {
        const b = this.bunkaV(x, z);
        if (b >= 0) u.b = b;
        u.plove = true;
        u.up = false;
        delete u.strecha; delete u.doma; delete u.sedadlo;
        u.cesta = []; u.post = -1; u.job = { type: 'idle' }; u.pracuje = false;
        this.useky.delete(u);
        u.misto = [x, h, z];
        const d = smer ? Math.hypot(...smer) : 0;
        if (d > 1e-6) u.smer = [smer![0] / d, smer![1] / d];
      },
      ashore: (u, b) => {
        const cil = this.volno(u, b);
        if (cil === null) return false;
        const [p, q] = [stredBunky(this.os.g, b), stredBunky(this.os.g, cil % this.N)];
        if (Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!) > 2.2) return false;
        delete u.plove; delete u.post; delete u.sedadlo;
        u.up = false;
        u.b = cil % this.N;
        u.misto = this.stred(cil);
        this.postavSe(u);
        const s = this.useky.get(u);
        if (s) { this.jdi(u, s, Infinity); this.useky.delete(u); }
        return true;
      },
      adrift: (u) => u.plove === true,
    };
  }
  /** Stavba, kterou jde zbořit obléhacím strojem. */
  opevneni(b: number): { name: string; left: number; at: At; open: boolean } | null {
    const [o, [x, y]] = [this.obec(), stredBunky(this.os.g, b)];
    const s = o.hradby.get(b)?.s;
    const dum = o.domy.get(b);
    if (dum ? o.trosky.has(b) : !s || s.ruined || s.type === 'bridge') return null;
    const [dole, nahore] = [this.zeme(b, x, y), this.prekazka(x, y)];
    return { name: BULWARKS[dum ? 'house' : s!.type], left: Math.max(0, 1 - ((dum ?? s)!.dent ?? 0)), at: { x, y, h: dole + Math.max(0.1, (nahore - dole) * 0.6) }, open: !dum && s!.type === 'gate' && s!.open };
  }
  /** Ubere stavbě; true = zřítila se, u brány povolila vrata. */
  private otluc(b: number, kolik: number): boolean {
    const bylo = this.opevneni(b);
    if (!bylo || bylo.open) return false;
    const o = this.obec();
    const s = o.hradby.get(b)?.s;
    const drevo = s !== undefined && this.os.rules.walls[s.kind]!.style === 'wood';
    const dent = Math.min(1, 1 - bylo.left + kolik / strength(this.os.rules.combat, s ?? { type: 'house', thick: 1 }, drevo));
    if (s) nahrad(o, b, { dent }); else for (const c of this.os.dum(o, b)) o.domy.set(c, { ...o.domy.get(c)!, dent });
    if (dent < 1) { this.zmen(false); return false; }
    zbor(this.os, o, b);
    this.hlas(FALLEN[(s?.type ?? 'house') as keyof typeof FALLEN]);
    this.zmen(true);
    return true;
  }
  /** Výška terénu v místě buňky. */
  private zeme(b: number, x: number, z: number): number {
    return vyskaBunky(this.os.g, this.os.vysky as Int8Array | null, b, ...zlomky(this.os.g, b, x, z));
  }
  /** Postaví obsluhu vedle stroje; kam se nevejde, tam se přitiskne k němu. */
  private vez(u: Clovek, stroj: Clovek, x: number, z: number, smer: readonly [number, number]): void {
    const [sx, sh, sz] = stroj.misto;
    let b = this.bunkaV(x, z);
    const o = this.obec();
    if (b !== stroj.b && (stroj.up || b < 0 || o.hradby.has(b) || o.domy.has(b) || !this.schudna(b))) { [x, z] = [sx + (x - sx) * 0.5, sz + (z - sz) * 0.5]; b = this.bunkaV(x, z); if (b < 0 || o.hradby.has(b) || o.domy.has(b) || stroj.up) b = stroj.b; }
    u.b = b;
    u.up = stroj.up;
    delete u.strecha; delete u.doma; delete u.sedadlo;
    u.cesta = [];
    u.post = -1;
    u.job = { type: 'idle' };
    u.pracuje = stroj.cesta.length > 0;
    this.useky.delete(u);
    u.misto = [x, stroj.up ? sh : this.zeme(b, x, z), z];
    u.smer = [smer[0], smer[1]];
  }
  /** Rozkaz oddílu nebo skupině; true = provedl se beze zbytku. */
  rozkaz(ids: readonly number[], o: Order, zaplat?: (cena: Record<string, number>) => boolean): boolean { const proc = this.vojsko.order(ids, o, zaplat); if (proc) this.hlas(proc); return proc === null; }
  /** Společný pochod oddílu na buňku a patro; celem = úhel, kam se pak postaví. */
  pochod(ids: readonly number[], { b, patro }: Kam, celem: number | null = null, behem = false, najezd = false): boolean {
    const proc = najezd ? this.vojsko.charge(ids, b + patro * this.N) : this.vojsko.march(ids, b + patro * this.N, celem, behem);
    if (proc) this.hlas(proc);
    return proc === null;
  }
  /** Střelci a stroje budou střílet na místo, ať tam někdo je, nebo ne. */
  strilej(ids: readonly number[], { b, patro }: Kam): void { const proc = this.vojsko.order(ids, { do: 'spot', node: b + patro * this.N }); if (proc) this.hlas(proc); }
  /** Kam by se kdo postavil, pro obrysy při tažení myší. */
  plan(ids: readonly number[], { b, patro }: Kam, celem: number): At[] { return this.vojsko.plan(ids, b + patro * this.N, celem).map((s) => s.at); }

  // ---------------------------------------------------------------- příkazy

  /** Přivede dělníka na nejbližší volné místo. */
  privest(bod: Bod, kind = Object.keys(this.os.rules.units)[0]!): Clovek | null {
    if (this.lide.length >= MAX_UNITS) { this.hlas(`Víc než ${MAX_UNITS} lidí na mapě být nemůže.`); return null; }
    const plne = new Set(this.lide.filter((u) => !u.doma && !u.up).map((u) => u.b));
    const poradi = this.os.g.quads.map((_, b): [number, number] => { const [x, z] = stredBunky(this.os.g, b); return [Math.hypot(x - bod[0], z - bod[1]) + (plne.has(b) ? 1.5 : 0), b]; }).sort((p, q) => p[0] - q[0]);
    const kde = poradi.find(([, b]) => this.schudna(b) && !this.obec().domy.has(b))?.[1];
    if (kde === undefined) { this.hlas('Na téhle mapě není kam postavu dát.'); return null; }
    const u: Clovek = { id: this.dalsi++, kind, b: kde, up: false, misto: this.stred(kde), smer: [0, 1], cesta: [], job: { type: 'idle' }, pracuje: false };
    this.lide.push(u);
    return u;
  }

  /** Postaví nového člověka rovnou na buňku, na ochoz, na střechu nebo na místo v domě. */
  postav(kind: string, { b, patro, spot }: Kam, side = 0, rank = 1, ticho = false): Clovek | null {
    const hlas = ticho ? (): void => {} : this.hlas;
    if (this.lide.length >= MAX_UNITS) { this.hlas(`Víc než ${MAX_UNITS} lidí na mapě být nemůže.`); return null; }
    const u: Clovek = { id: this.dalsi, kind, b, up: patro > 0, ...(patro === 2 ? { strecha: true } : {}), misto: [0, 0, 0], smer: [0, 1], cesta: [], job: { type: 'idle' }, pracuje: false };
    const lod = this.os.rules.units[kind]!.ship;
    if (lod) {
      this.vojsko.enlist(u, { side, rank });
      const [x, z] = stredBunky(this.os.g, b);
      if (!this.vojsko.fleet.launch(u, x!, z!)) { hlas(NO_WATER(lod)); return null; }
      this.dalsi++;
      this.lide.push(u);
      return u;
    }
    if (spot !== undefined ? this.jezdec(kind) : !this.smi(kind, this.uzel(u))) { hlas(NO_RIDE); return null; }
    this.vojsko.enlist(u, { side, rank });
    if (spot !== undefined) {
      const d = this.dum(b);
      if (!d) return null;
      const s = this.volneMisto(d, spot, u);
      if (s === null) { hlas('Na tomhle místě už někdo stojí.'); return null; }
      if (this.plny(d, u)) { hlas(`Dům je plný, vejde se do něj ${d.vejde} lidí.`); return null; }
      u.up = false;
      this.naMisto(u, d, s);
    } else {
      if (!this.stojiSe(this.uzel(u))) { hlas('Tady se nedá stát.'); return null; }
      const cil = this.volno(u, this.uzel(u));
      if (cil === null) { hlas('Tady už není místo.'); return null; }
      u.b = cil % this.N;
      u.misto = this.stred(cil);
      this.postavSe(u);
      const s = this.useky.get(u);
      if (s) { this.jdi(u, s, Infinity); this.useky.delete(u); }
    }
    this.dalsi++;
    this.lide.push(u);
    return u;
  }
  /** Postaví celý oddíl, nebo tolik lidí, kolik se jich vejde. */
  postavOddil(kind: string, kam: Kam, side = 0, rank = 1): Clovek[] {
    const { engine } = this.os.rules.units[kind]!;
    if (engine) {
      const stroj = this.postav(kind, kam, side, rank);
      if (!stroj) return [];
      // Obsluha se postaví kolem stroje.
      const parta = [stroj];
      const kolem = [...new Set(this.os.g.sousedi[stroj.b]!.flatMap((b) => (b < 0 ? [] : [b, ...this.os.g.sousedi[b]!])))].filter((b) => b >= 0 && b !== stroj.b && !this.obec().domy.has(b) && !this.obec().hradby.has(b));
      for (const b of kolem) for (let i = 0; i < 9 && parta.length <= engine.crew[1]; i++) { const u = this.postav(HANDS, { b, patro: 0 }, side, 1, true); if (!u) break; parta.push(u); }
      this.vojsko.order(parta.map((u) => u.id), { do: 'crew', on: true });
      return parta;
    }
    const out: Clovek[] = [];
    for (let i = 0; i < SQUAD && this.lide.length < MAX_UNITS; i++) { const u = this.postav(kind, kam, side, rank, i > 0); if (!u) break; out.push(u); }
    if (out.length > 1) this.vojsko.order(out.map((u) => u.id), { do: 'form' });
    return out;
  }
  propust(kdo: readonly Clovek[]): void { this.lide = this.lide.filter((u) => !kdo.includes(u)); }
  /** Kam míří klik na dům nebo těsně před něj: na místo v domě, na plochou střechu, nebo nikam z toho. */
  kamV(b: number, bod: Bod, y: number): Kam | null {
    const mista = (d: Dum): Pick<Spot, 'kind' | 'x' | 'y' | 'h'>[] => d.mista.map((s) => ({ kind: s.kind, x: s.at[0], h: s.at[1], y: s.at[2] }));
    const d = this.dum(b);
    if (d) {
      const h = this.vyskaStrechy(b);
      if (h !== null && y > h - 0.1) return { b, patro: 2 };
      const spot = spotNear(mista(d), ...bod, y);
      return spot === null ? null : { b, patro: 1, spot };
    }
    for (const n of this.os.g.sousedi[b]!) {
      const vedle = n >= 0 ? this.dum(n) : null;
      const spot = vedle && spotNear(mista(vedle), ...bod, y, 0.2);
      if (spot !== null) return { b: n, patro: 1, spot };
    }
    return null;
  }
  /** Kdo stojí na stejné buňce, nebo je ve stejném domě. */
  vedle(u: Clovek): Clovek[] { return this.lide.filter((o) => (u.doma ? o.doma?.b === u.doma.b : !o.doma && this.uzel(o) === this.uzel(u))); }
  private stojiSe(uzel: number): boolean {
    const { w, x, y, patro } = this.tady(uzel);
    return patro === 2 ? this.vyskaStrechy(uzel % this.N) !== null : patro === 1 ? w.hasUp(x, y) : this.schudna(uzel);
  }
  /** Volné místo v domě nejblíž tomu, na které se kliklo; kdo tam jen odpočívá, ustoupí. */
  private volneMisto(d: Dum, spot: number, u: Clovek): number | null {
    const chci = d.mista[spot];
    if (!chci) return null;
    const plna = new Set(this.lide.filter((o) => o !== u).flatMap((o) => (o.doma?.drzi && d.bunky.includes(o.doma.b) ? [o.doma.spot] : o.job.type === 'enter' && o.job.spot !== undefined && d.bunky.includes(o.job.b) ? [o.job.spot] : [])));
    const l = d.mista.map((s, i): [number, number] => [s.kind === chci.kind && Math.abs(s.at[1] - chci.at[1]) < 0.05 ? Math.hypot(s.at[0] - chci.at[0], s.at[2] - chci.at[2]) : Infinity, i]).filter(([r, i]) => r < 0.6 && !plna.has(i)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return l[0]?.[1] ?? null;
  }
  /** Postaví člověka v domě na místo, kde zůstane. */
  private naMisto(u: Clovek, d: Dum, spot: number): void {
    for (const o of this.obyvatele(d)) if (o !== u && o.doma!.spot === spot) { o.doma!.spot = -1; o.doma!.until = this.cas + INDOORS / TICKS_PER_SECOND; }
    this.useky.delete(u);
    u.b = d.b;
    u.doma = { b: d.b, spot, until: this.cas, drzi: true };
    u.job = { type: 'idle' };
    u.cesta = [];
    this.bydli(u, u.doma);
  }

  private uzel(u: Clovek): number { return u.b + (u.strecha ? 2 : u.up ? 1 : 0) * this.N; }
  /** Schody mezi dveřmi a poklopem: na střechu domu, kam se jde, a ze střechy, na které člověk stojí. */
  private schody(u: Clovek, cil: number): Map<number, number[]> {
    const out = new Map<number, number[]>();
    const [tady, tam] = [this.dum(u.doma?.b ?? u.b), this.dum(cil)];
    for (const d of new Set([tady, tam])) if (d) {
      const dvere = d.vchody.map((v) => v.uzel);
      for (const b of d.poklopy) { const p = b + 2 * this.N; out.set(p, dvere); if (d === tam) for (const v of dvere) out.set(v, [...(out.get(v) ?? []), p]); }
    }
    return out;
  }
  private cesta(u: Clovek, cil: (uzel: number) => boolean, kam = u.b): number[] | null {
    const smi = this.jezdec(u.kind) ? (n: number): boolean => this.smi(u.kind, n) : undefined;
    const schody = smi ? undefined : this.schody(u, kam);
    if (schody) for (const [a, l] of this.vojsko.siege.ramps(this.vojsko.side(u)) ?? []) schody.set(a, [...(schody.get(a) ?? []), ...l]);
    const plat = this.plat(u);
    // Z domu vedou kterékoli dveře, rozhodne nejkratší cesta. Kdo stojí ve dveřích, je na tom stejně.
    const d = u.doma ? this.dum(u.doma.b) : u.up || this.schudna(u.b) ? null : this.dum(u.b);
    if (!d) {
      const s = this.useky.get(u);
      // Rozejitý člověk nejdřív dojde, kam vykročil, aby neskočil zpátky.
      if (!s || s.cil === null) return this.hledej(this.uzel(u), cil, schody, smi, plat);
      const p = this.hledej(s.cil, cil, schody, smi, plat);
      return p && [s.cil, ...p];
    }
    let best: number[] | null = null;
    for (const v of [...d.vchody.map((e) => e.uzel), ...(u.doma ? d.poklopy.map((b) => b + 2 * this.N) : [])]) { const p = this.hledej(v, cil, schody, undefined, plat); if (p && (!best || p.length + 1 < best.length)) best = [v, ...p]; }
    return best;
  }
  private vyraz(u: Clovek, cesta: number[], job: Prace): void {
    u.pracuje = false;
    delete u.post;
    delete u.sedadlo;
    u.job = job;
    const s = this.useky.get(u);
    if (s && s.cil !== null && s.cil === cesta[0]) { u.cesta = cesta; return; }
    this.useky.delete(u);
    const d = u.doma ? this.dum(u.doma.b) : u.up || this.schudna(u.b) ? null : this.dum(u.b);
    u.cesta = cesta;
    // Na střechu se jde domem po schodech; doma zůstane, dokud nevyleze poklopem.
    if (d && u.doma && cesta[0]! >= 2 * this.N) { u.doma = { b: d.b, spot: -1, until: this.cas + STAIRWELL / TICKS_PER_SECOND }; return; }
    delete u.doma;
    if (!d || cesta.length === 0) return;
    this.zeDveri(u, d, cesta);
  }
  private zeDveri(u: Clovek, d: Dum, cesta: number[]): void {
    const v = d.vchody.find((e) => e.uzel === cesta[0])!;
    // Dveřmi se vychází z prahu, hradem se projde rovnou.
    u.misto = v.prah ? [...v.prah] : this.stred(v.uzel);
    this.useky.set(u, this.rovne(u, v.prah ? this.stred(v.uzel) : u.misto, v.uzel));
  }

  /** Pošle člověka na zem, nahoru na ochoz či most (1), nebo na plochou střechu (2). */
  jit(u: Clovek, b: number, nahoru: boolean | Floor): boolean {
    const patro = Number(nahoru) as Floor;
    this.vojsko.quit(u);
    const prani = b + patro * this.N;
    if (!this.smi(u.kind, prani)) { this.hlas(NO_RIDE); return false; }
    if (patro === 0 && !this.schudna(b)) { this.hlas('Tam se nedá dojít.'); return false; }
    // Na plné buňce nebo ochozu se postaví na nejbližší volné místo vedle.
    const cil = this.volno(u, prani);
    if (cil === null) { this.hlas(['Tady už není místo.', 'Na ochozu už není místo.', 'Na střeše už není místo.'][patro]!); return false; }
    const p = this.cesta(u, (n) => n === cil, cil % this.N);
    if (!p) { this.hlas('Tam se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'move' });
    return true;
  }
  vejit(u: Clovek, b: number, spot?: number): boolean {
    if (this.jezdec(u.kind)) { this.hlas(NO_RIDE); return false; }
    this.vojsko.quit(u);
    const d = this.dum(b);
    if (!d) { this.hlas('Tady žádný dům nestojí.'); return false; }
    const misto = spot === undefined ? null : this.volneMisto(d, spot, u);
    // Z oddílu si na lodžii stoupnou, kolik se jich vejde, ostatní zůstanou uvnitř.
    if (spot !== undefined && misto === null && !this.vojsko.squadOf(u.id)) { this.hlas('Na tomhle místě už někdo stojí.'); return false; }
    if (u.doma && d.bunky.includes(u.doma.b)) { if (misto === null) return false; this.naMisto(u, d, misto); return true; }
    if (this.plny(d, u)) { this.hlas(`Dům je plný, vejde se do něj ${d.vejde} lidí.`); return false; }
    if (d.vchody.length === 0) { this.hlas('Do domu se teď nedá vejít, dveře nemá nebo k nim nevede cesta.'); return false; }
    const cile = new Set([...d.vchody.map((v) => v.uzel), ...(u.strecha ? d.poklopy.map((c) => c + 2 * this.N) : [])]);
    const p = this.cesta(u, (n) => cile.has(n));
    if (!p) { this.hlas('K domu se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'enter', b: d.b, ...(misto === null ? {} : { spot: misto }) });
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
  /** Umí tahle postava těžit? */
  tezi(u: Clovek): boolean { return gathers(this.os.rules.units[u.kind]!); }
  tezit(u: Clovek, b: number, ticho = false): boolean {
    this.vojsko.quit(u);
    if (!this.tezi(u)) { this.hlas(`${this.os.rules.units[u.kind]!.name} netěží, pošli tam dělníka.`); return false; }
    const co = this.surovina(b);
    if (!co) return false;
    const { g } = this.os;
    const rohy = new Set(g.quads[b]!);
    const p = this.cesta(u, (n) => n < this.N && g.quads[n]!.some((q) => rohy.has(q)));
    if (!p) { if (!ticho) this.hlas('K surovině se nedá dojít.'); return false; }
    this.vyraz(u, p, { type: 'gather', b, co, cas: 0 });
    return true;
  }

  /** Nejbližší uzel stejného patra, kde na člověka zbývá místo; počítají se i ti, kdo tam teprve jdou. */
  private volno(u: Clovek, od: number): number | null {
    const kolik = new Map<number, number>();
    for (const o of this.lide) if (o !== u && !o.plove && this.vojsko.side(o) === this.vojsko.side(u) && (!o.doma || o.cesta.length > 0) && o.job.type !== 'gather' && o.job.type !== 'enter') { const k = o.cesta[o.cesta.length - 1] ?? this.uzel(o); kolik.set(k, (kolik.get(k) ?? 0) + takes(this.os.rules.units[o.kind]!)); }
    const moje = takes(this.os.rules.units[u.kind]!);
    const fronta = [od];
    const seen = new Set(fronta);
    for (const n of fronta) {
      const l = this.mista(n);
      if (l ? fits(l.length, kolik.get(n) ?? 0, moje) : n === od) return n;
      for (const [k] of this.kroky(n)) if (Math.floor(k / this.N) === Math.floor(od / this.N) && !seen.has(k) && this.smi(u.kind, k)) { seen.add(k); fronta.push(k); }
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
    let padl = false;
    // Boj se počítá po krátkých krocích i při zrychleném čase.
    for (let z = dt; z > 1e-6; z -= 0.1) padl = this.vojsko.step(Math.min(0.1, z)) || padl;
    hybe ||= this.vojsko.active;
    if (padl) { this.lide = this.lide.filter((u) => !this.vojsko.fallen(u.id)); hybe = true; }
    return hybe;
  }

  /** Po změně města: nestojí člověk ve zdi nebo ve vzduchu? */
  private over(u: Clovek): void {
    this.useky.delete(u);
    if (u.plove) return;
    if (u.doma) { const d = this.dum(u.doma.b); if (d) { u.doma.b = d.b; return; } delete u.doma; }
    if (u.strecha) {
      const h = this.vyskaStrechy(u.b);
      if (h !== null) { if (u.cesta.length === 0) u.misto = [u.misto[0], h, u.misto[2]]; return; }
      // Střecha se změnila pod nohama: kdo stál na domě, je uvnitř, jinak spadl na zem.
      delete u.strecha; delete u.post;
      u.up = false; u.cesta = []; u.job = { type: 'idle' };
      const d = this.dum(u.b);
      if (d) { u.b = d.b; u.doma = { b: d.b, spot: -1, until: this.cas + INDOORS / TICKS_PER_SECOND }; return; }
    }
    if (u.up) {
      const m = this.os.mapka([u.b])!;
      if (this.svet(m).hasUp(...xy(m.pole[0]!))) { if (u.cesta.length === 0) { const [x, , z] = u.misto; u.misto = [x, this.stred(this.uzel(u), true)[1], z]; } return; }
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
    // Obsluha stroje se hýbe s ním.
    if (this.vojsko.manning(u)) return false;
    if (u.doma) return this.bydli(u, u.doma);
    const s = this.useky.get(u);
    const pod = s && s.cil !== null && s.i * 2 >= s.body.length ? s.cil : this.uzel(u);
    const go = this.vojsko.speed(u) * this.vojsko.pace(u) * dt * (pod < this.N ? this.puda(pod) : 1);
    if (s) {
      if (!this.jdi(u, s, go)) return true;
      this.useky.delete(u);
      if (s.cil !== null) { u.b = s.cil % this.N; u.up = s.cil >= this.N; if (s.cil < 2 * this.N) delete u.strecha; if (u.cesta[0] === s.cil) u.cesta.shift(); } else if (u.job.type === 'enter') this.uvnitr(u, u.job.b); else if ((u.cesta[0] ?? 0) >= 2 * this.N && !u.strecha) this.naSchody(u, this.dum(u.cesta[0]! % this.N));
      return true;
    }
    if (u.cesta.length > 0) {
      const dal = u.cesta[0]!;
      if (dal === this.uzel(u)) { u.cesta.shift(); return true; }
      if ((dal >= 2 * this.N) !== (u.strecha === true) && this.skrzDum(u, dal)) return true;
      const novy = this.usek(u, dal);
      if (novy) { this.useky.set(u, novy); return true; }
      // Cestu mezitím něco zahradilo: najdi jinou, nebo zůstaň stát.
      this.zapomenCesty();
      const cil = u.cesta[u.cesta.length - 1]!;
      const p = this.cesta(u, (n) => n === cil, cil % this.N);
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

  /** Cesta domem na jeho střechu nebo z ní. false = dveře nebo poklop mezitím zmizely. */
  private skrzDum(u: Clovek, dal: number): boolean {
    const d = this.dum(u.strecha ? u.b : dal % this.N);
    const v = d?.vchody.find((e) => e.uzel === (u.strecha ? dal : this.uzel(u)));
    if (!d || !v || !d.poklopy.includes(u.strecha ? u.b : dal % this.N)) return false;
    if (u.strecha) {
      const stred = this.stred(this.uzel(u));
      // Nejdřív k poklopu, který je uprostřed buňky.
      if (Math.hypot(stred[0] - u.misto[0], stred[2] - u.misto[2]) > 0.02) this.useky.set(u, this.rovne(u, stred, this.uzel(u))); else this.naSchody(u, d);
    } else if (v.prah) this.useky.set(u, this.rovne(u, [...v.prah], null)); else this.naSchody(u, d);
    return true;
  }
  private naSchody(u: Clovek, d: Dum | null): void {
    if (!d) { u.cesta = []; return; }
    u.up = false;
    delete u.strecha;
    u.b = d.b;
    u.doma = { b: d.b, spot: -1, until: this.cas + STAIRWELL / TICKS_PER_SECOND };
  }
  private kDverim(u: Clovek, b: number): void {
    const d = this.dum(b);
    if (d && u.strecha && d.poklopy.includes(u.b)) { this.uvnitr(u, b); return; }
    const v = d?.vchody.find((e) => e.uzel === this.uzel(u));
    if (!d || !v) { u.job = { type: 'idle' }; this.hlas('Dům už tu nestojí.'); return; }
    if (this.plny(d, u)) { u.job = { type: 'idle' }; this.hlas('Dům se mezitím zaplnil.'); return; }
    if (v.prah) this.useky.set(u, this.rovne(u, [...v.prah], null)); else this.uvnitr(u, b);
  }
  private uvnitr(u: Clovek, b: number): void {
    const spot = u.job.type === 'enter' ? u.job.spot : undefined;
    const strecha = u.strecha === true;
    u.job = { type: 'idle' };
    const d = this.dum(b);
    if (!d || this.plny(d, u)) { u.up = strecha; this.hlas('Dům se mezitím zaplnil.'); this.useky.set(u, this.rovne(u, this.stred(this.uzel(u)), this.uzel(u))); return; }
    u.up = false;
    delete u.strecha;
    u.b = d.b;
    u.doma = { b: d.b, spot: -1, until: this.cas + INDOORS / TICKS_PER_SECOND };
    const misto = spot === undefined ? null : this.volneMisto(d, spot, u);
    if (misto !== null) this.naMisto(u, d, misto);
  }
  /** V domě se střídá chvíle uvnitř s pobytem na střeše, v lodžii nebo v arkádě. Každé místo má jen jednoho člověka. */
  private bydli(u: Clovek, doma: NonNullable<Clovek['doma']>): boolean {
    const d = this.dum(doma.b);
    if (!d) { delete u.doma; this.overit = true; return true; }
    const pred = doma.spot;
    if (u.cesta.length > 0) {
      if (this.cas < doma.until) return false;
      const dal = u.cesta[0]!;
      delete u.doma;
      if (dal < 2 * this.N && d.vchody.some((v) => v.uzel === dal)) this.zeDveri(u, d, u.cesta);
      else if (dal >= 2 * this.N && this.vyskaStrechy(dal % this.N) !== null) { u.b = dal % this.N; u.up = u.strecha = true; u.misto = this.stred(dal); u.cesta.shift(); }
      else { u.cesta = []; u.job = { type: 'idle' }; u.doma = { b: d.b, spot: -1, until: this.cas + INDOORS / TICKS_PER_SECOND }; }
      return true;
    }
    if (doma.spot >= d.mista.length) { doma.spot = -1; delete doma.drzi; }
    // Zraněný zůstane uvnitř, dokud se nevyléčí.
    if (this.cas >= doma.until && !doma.drzi && !(doma.spot < 0 && this.vojsko.health(u) < 1)) {
      if (doma.spot >= 0) { doma.spot = -1; doma.until = this.cas + INDOORS / TICKS_PER_SECOND; } else {
        const plna = new Set(this.obyvatele(d).map((o) => o.doma!.spot));
        // Na buňce střechy, kterou obsadili lidé postavení hráčem, už nikdo neodpočívá.
        const drzene = [...new Set(this.lide.flatMap((o) => (o.strecha && !o.doma && d.bunky.includes(o.b) ? [o.b] : [])))].map((b) => stredBunky(this.os.g, b));
        const volna = d.mista.flatMap((s, i) => (plna.has(i) || (s.kind === 'strecha' && drzene.some(([x, z]) => Math.hypot(x - s.at[0], z - s.at[2]) < 0.5)) ? [] : [i]));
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

  /** Kdo někde zůstane stát, zabere si volné místo, aby se lidé nepřekrývali. */
  private postavSe(u: Clovek): boolean {
    if ((u.post !== undefined && u.post >= 0)) return false;
    if (u.post === -1 && Math.floor(this.cas) === Math.floor(this.cas - 0.1)) return false;
    const l = this.mista(this.uzel(u));
    if (!l) return false;
    const [strana, room] = [this.vojsko.side(u), (kind: string): number => this.os.rules.units[kind]!.room ?? 0];
    const ostatni = this.lide.filter((o) => o !== u && !o.doma && !o.plove && o.job.type !== 'gather' && o.cesta.length === 0 && this.uzel(o) === this.uzel(u)).map((o) => ({ at: [o.misto[0], o.misto[2]] as const, room: room(o.kind), post: this.vojsko.side(o) === strana ? o.post : null }));
    const chce = u.sedadlo;
    delete u.sedadlo;
    const i = choosePost(l.map((s) => [s.at[0], s.at[2]] as const), [u.misto[0], u.misto[2]], room(u.kind), chce, ostatni, this.vojsko.soldier(u).alert <= 0);
    if (i === undefined) {
      const cil = this.volno(u, this.uzel(u));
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
    if (job.cas < ((job.co === 'strom' ? rule.chopSeconds : rule.mineSeconds) ?? Infinity)) return;
    job.cas = 0;
    if (job.co === 'strom') {
      const stromy = o.stromy.get(job.b)!;
      const i = stromy.findIndex((t) => t.state !== 'stump' && (this.os.rules.trees[t.species]?.wood[t.size] ?? 0) > 0);
      const t = stromy[i]!;
      const kolik = Math.max(1, Math.round(this.os.rules.trees[t.species]!.wood[t.size]! * (t.scale ?? 1)));
      o.natezeno.wood = (o.natezeno.wood ?? 0) + kolik;
      // Nový seznam, protože ten starý může patřit kroku zpět.
      o.stromy.set(job.b, stromy.map((s, k) => (k === i ? { ...s, state: 'stump' as const } : s)));
      this.zmen(true);
      return;
    }
    const zbyva = o.skaly.get(job.b)! - 1;
    o.natezeno.stone = (o.natezeno.stone ?? 0) + 1;
    if (zbyva > 0) o.skaly.set(job.b, zbyva); else { o.skaly.delete(job.b); this.zmen(true); }
  }

  // ---------------------------------------------------------------- ukládání

  /** Kopie pro krok zpět. */
  kopie(): { lide: Clovek[]; vojsko: ArmySave } { return { lide: structuredClone(this.lide), vojsko: this.vojsko.save() }; }
  /** Vrátí lidi z kroku zpět; kdo mezitím padl, neobživne. Beze změny ve složení zůstanou všichni, kam došli. */
  vrat({ lide, vojsko }: ReturnType<Postavy['kopie']>, znovu: boolean): void {
    const zivi = lide.filter((u) => !this.vojsko.fallen(u.id));
    if (znovu || zivi.length !== this.lide.length || zivi.some((u) => !this.lide.some((o) => o.id === u.id))) { this.zapomen(); this.obnov(zivi); }
    this.vojsko.restore(vojsko);
  }
  private obnov(l: Clovek[]): void { this.lide = structuredClone(l); this.useky = new WeakMap(); this.dalsi = Math.max(this.dalsi, ...l.map((u) => u.id + 1)); for (const u of this.lide) this.dokonci(u); this.overit = true; }
  /** Kdo byl v půli kroku, stojí po vrácení uprostřed své buňky. */
  private dokonci(u: Clovek): void { if (!u.doma && u.cesta.length > 0) u.misto = this.stred(this.uzel(u)); }
  zapis(): ZapisLidi { const prvni = Object.keys(this.os.rules.units)[0]; return this.lide.map((u) => ({ b: u.b, ...(u.up && !u.strecha ? { up: 1 as const } : {}), ...(u.strecha ? { strecha: 1 as const } : {}), ...(u.doma ? { doma: 1 as const } : {}), ...(u.doma?.drzi ? { spot: u.doma.spot } : {}), ...(!u.doma && u.cesta.length === 0 && (u.post ?? -1) >= 0 && this.vojsko.troopOf(u.id) ? { post: u.post } : {}), ...(u.kind === prvni ? {} : { kind: u.kind }), ...this.vojsko.note(u) })); }
  /** Naváže číslování na předchozí mapu, aby si krok zpět nespletl dva různé lidi. */
  navaz(pred: Postavy): void { this.dalsi = Math.max(this.dalsi, pred.dalsi); this.vojsko.succeed(pred.vojsko); }
  /** Převezme lidi ze stejné mapy před přestavbou i s jejich čísly. */
  prevezmi(pred: Postavy): void { this.nacti(pred.zapis(), pred.lide.map((u) => u.id)); }
  /** Uložení lidé; kdo na síť nepatří, vynechá se. */
  nacti(x: unknown, cisla: number[] = []): void {
    this.lide = [];
    if (!Array.isArray(x)) return;
    for (const [i, e] of (x.slice(0, MAX_UNITS) as Partial<ZapisLidi[number]>[]).entries()) {
      if (typeof e !== 'object' || e === null || !Number.isInteger(e.b) || e.b! < 0 || e.b! >= this.N) continue;
      const kind = typeof e.kind === 'string' && Object.hasOwn(this.os.rules.units, e.kind) ? e.kind : Object.keys(this.os.rules.units)[0]!;
      const b = e.b!;
      const u: Clovek = { id: cisla[i] ?? this.dalsi++, kind, b, up: false, misto: [0, 0, 0], smer: [0, 1], cesta: [], job: { type: 'idle' }, pracuje: false };
      // Loď a lidi na palubě rozmístí první krok.
      if (this.os.rules.units[kind]!.ship || Number.isInteger(e.aboard)) {
        const at = Array.isArray(e.ship?.at) && e.ship.at.every((v) => Number.isFinite(v)) ? e.ship.at : stredBunky(this.os.g, b);
        u.plove = true;
        u.misto = [at[0]!, this.hladina(at[0]!, at[1]!), at[1]!];
        this.lide.push(u);
        this.vojsko.enlist(u, e);
        continue;
      }
      const d = e.doma ? this.dum(b) : null;
      if (d && this.obyvatele(d).length < d.vejde) { u.b = d.b; const drzi = Number.isInteger(e.spot) && d.mista[e.spot!] !== undefined && !this.obyvatele(d).some((o) => o.doma!.spot === e.spot);
        u.doma = { b: d.b, spot: drzi ? e.spot! : -1, until: this.cas + 1 + this.lide.length % 5, ...(drzi ? { drzi } : {}) };
        u.misto = drzi ? [...d.mista[e.spot!]!.at] : this.stred(u.b);
        if (drzi) u.smer = [...d.mista[e.spot!]!.smer];
      } else {
        const m = this.os.mapka([b])!;
        if (e.strecha === 1 && this.vyskaStrechy(b) !== null) u.strecha = true;
        u.up = u.strecha === true || (e.up === 1 && this.svet(m).hasUp(...xy(m.pole[0]!)));
        u.misto = this.stred(this.uzel(u));
        // Ve formaci záleží na tom, na kterém místě kdo stál.
        if (Number.isInteger(e.post) && e.post! >= 0) u.sedadlo = e.post!;
      }
      this.lide.push(u);
      this.vojsko.enlist(u, e);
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
