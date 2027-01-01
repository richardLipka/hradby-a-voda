import { hash } from '../hash';
import { Heap } from '../lakes';
import type { ShipRule, UnitRule } from '../rules';
import type { Battle } from './battle';
import type { At, Battlefield, Fighter, Sea, Soldier } from './field';

/**
 * Lodě. Loď je postava jako každá jiná, ale pluje jen po vodě a cestu si hledá sama, protože potřebuje hloubku i šířku.
 * Námořníky má vlastní, vojáci jsou náklad: nalodí se z mola nebo z břehu, na palubě stojí a střelci z ní střílejí.
 * Loď přistává bokem k molu nebo ke břehu a uváže se. Je dřevěná, takže může chytnout; kdo je na palubě, hasí.
 */
type Spot = [x: number, y: number];
/** Zastávka na cestě: kam, jak má být loď natočená, než vyrazí dál, a jestli tam jen sklouzne bokem. */
interface Leg { at: Spot; dir?: number; slide?: boolean }
/** Uvázaná loď: buňka mola nebo břehu a místo, odkud k ní bokem přirazila. */
interface Berth { cell: number; off: Spot | null }
interface Ship { dir: number; /** Podíl plné rychlosti. */ pace: number; way: Leg[]; /** Kam pluje, aby si mohla najít jinou cestu. */ goal?: { cell: number; land: boolean }; berth?: Berth; /** Kam přirazí na konci cesty. */ next?: Berth; /** Po přistání vyloží. */ unload?: boolean; /** Pro koho čeká u břehu. */ wait: number; fire?: number; aground?: boolean }
/** Co o lodi zůstane v souboru. */
export interface ShipNote { tag: number; at: Spot; dir: number; berth?: Berth; way?: Leg[]; goal?: { cell: number; land: boolean }; next?: Berth; unload?: true; fire?: number }
/** Stav lodi do panelu a pro kreslení. */
export interface ShipState { aboard: number; coming: number; cargo: number; full: number; doing: 'pluje' | 'kotvi' | 'uvazana' | 'uvazla'; shore: boolean; pier: boolean; fire: number }

/** Proč se tu loď nedá spustit na vodu. */
export const NO_WATER = (r: ShipRule): string => `Tady loď nemá dost místa. Potřebuje vodu hlubokou aspoň ${String(r.draft).replace('.', ',')} a dlouhou ${String(r.length).replace('.', ',')} čtverce.`;
/** Jak daleko od boku lodi se dá naskočit a vyskočit, jak dlouho to trvá a jak často se znovu hledá cesta. */
const [HOP, LEAP, AGAIN] = [1.25, 0.45, 1];
/** Mezera mezi bokem lodi a molem. */
const GAP = 0.06;
/** Jak široko mělčina u boků nevadí, podíl ponoru. */
const SHOAL = 0.4;
const [SPARK, LICK] = [0.3, 0.5];
/** Kolik lidí na palubě hasí jako jeden člověk obsluhy u stroje; námořníci sami vydají za dva. */
const [HANDS, SAILORS] = [3, 2];
const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const round = (v: number): number => Math.round(v * 1000) / 1000;
/** Vzdálenost místa od kýlu lodi. */
function keel(p: Spot, at: Spot, dir: number, half: number): number {
  const [c, s] = [Math.cos(dir), Math.sin(dir)];
  const [dx, dy] = [p[0] - at[0], p[1] - at[1]];
  const on = Math.min(half, Math.max(-half, dx * c + dy * s));
  return Math.hypot(dx - c * on, dy - s * on);
}
/** Kolik míst na palubě člověk zabere; s koněm tři. */
const room = (r: UnitRule): number => (r.mounted ? 3 : 1);
/** Místo na palubě: dopředu a doprava od středu lodi. */
export function deckSpot({ cargo, rows, deck }: ShipRule, i: number, wide = 1): Spot {
  const long = Math.ceil(cargo / rows);
  const k = i + (wide - 1) / 2;
  const row = wide > 1 ? (rows - 1) / 2 : i % rows;
  const col = Math.floor(k / rows);
  return [long > 1 ? deck[1] + ((deck[0] - deck[1]) * col) / (long - 1) : (deck[0] + deck[1]) / 2, rows > 1 ? (row / (rows - 1) - 0.5) * deck[2] : 0];
}

export class Fleet<U extends Fighter> {
  private readonly ships = new Map<number, Ship>();
  private here: ReadonlyMap<number, U> = new Map();
  private tags = new Map<number, number>();
  private places: [id: number, at: Spot][] = [];
  private waiting: [id: number, tag: number, aboard: boolean][] = [];
  private clock = 0;
  private look = 0;

  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly rule: (u: Fighter) => UnitRule, private readonly battle: Battle<U>, private readonly free: (u: U) => void, private readonly drown: (u: U) => void, private readonly sunk: (id: number) => boolean) {}

  clear(): void { this.ships.clear(); this.tags.clear(); this.waiting = []; this.places = []; }
  private get sea(): Sea<U> | null { return this.field.sea ?? null; }
  private hull(u: Fighter): ShipRule { return this.rule(u).ship!; }
  private ship(u: Fighter): Ship { let s = this.ships.get(u.id); if (!s) this.ships.set(u.id, s = { dir: 0, pace: 0, way: [], wait: 0 }); return s; }
  private spot(u: U): Spot { const a = this.field.at(u)!; return [a.x, a.y]; }
  private people(): readonly U[] { return this.field.people().filter((o) => this.soldier(o).hp > 0); }
  private crew(id: number): U[] { return this.people().filter((o) => this.soldier(o).aboard === id); }
  /** Kdo na lodi je nebo na ni jde. */
  riders(id: number): number[] { return this.field.people().filter((o) => { const s = this.soldier(o); return s.aboard === id || s.boards === id; }).map((o) => o.id); }
  burning(u: Fighter): number { return this.ships.get(u.id)?.fire ?? 0; }
  light(u: Fighter): void { if (this.rule(u).ship) this.ship(u).fire ??= SPARK; }
  /** Zábradlí lodi kryje ty, kdo za ním stojí. */
  rail(u: Fighter): number { const id = this.soldier(u).aboard; const s = id === undefined ? undefined : this.here.get(id); return s ? this.hull(s).rail : 0; }

  state(u: U): ShipState | null {
    const r = this.rule(u).ship;
    if (!r) return null;
    const s = this.ship(u);
    const all = this.field.people().filter((o) => { const m = this.soldier(o); return m.aboard === u.id || m.boards === u.id; });
    const aboard = all.filter((o) => this.soldier(o).aboard === u.id);
    return {
      aboard: aboard.length, coming: all.length - aboard.length, cargo: all.reduce((n, o) => n + room(this.rule(o)), 0), full: r.cargo,
      doing: s.aground ? 'uvazla' : s.way.length > 0 ? 'pluje' : s.berth ? 'uvazana' : 'kotvi', shore: s.way.length === 0 && this.landings(u).length > 0, pier: s.berth !== undefined && this.sea!.pier(s.berth.cell), fire: s.fire ?? 0,
    };
  }
  /** Podíl plné rychlosti a jestli je uvázaná, pro vesla a plachtu. */
  motion(u: Fighter): { pace: number; moored: boolean } { const s = this.ships.get(u.id); return { pace: s?.pace ?? 0, moored: s === undefined || s.way.length === 0 }; }
  dir(u: Fighter): number { return this.ships.get(u.id)?.dir ?? 0; }

  // ---------------------------------------------------------------- kudy loď propluje

  /** Kde lodě stojí, nebo kde skončí; end = počítat i s místem, kam plují. */
  private others(u: Fighter, end: boolean): { at: Spot; dir: number; half: number; r: number }[] {
    return this.people().flatMap((o) => {
      if (o.id === u.id || !this.rule(o).ship) return [];
      const [s, h] = [this.ship(o), this.hull(o)];
      if (s.way.length > 0 && !end) return [];
      const last = s.way.at(-1);
      return [{ at: last ? last.at : this.spot(o), dir: last?.dir ?? s.dir, half: h.length / 2 - h.beam / 2, r: h.beam / 2 }];
    });
  }
  /** Vejde se sem loď, ať je natočená jakkoli blízko směru plavby? */
  private open(r: ShipRule, [x, y]: Spot, others: ReturnType<Fleet<U>['others']>): boolean {
    const sea = this.sea!;
    if (sea.depth(x, y, r) < r.draft) return false;
    const w = r.beam / 2 + 0.04;
    for (let k = 0; k < 8; k++) if (sea.depth(x + Math.cos((k * Math.PI) / 4) * w, y + Math.sin((k * Math.PI) / 4) * w, r) < r.draft * SHOAL) return false;
    return others.every((o) => keel([x, y], o.at, o.dir, o.half) > o.r + r.beam / 2 + 0.04);
  }
  private clear_(r: ShipRule, a: Spot, b: Spot, others: ReturnType<Fleet<U>['others']>): boolean {
    const n = Math.max(1, Math.ceil(far(a, b) / 0.25));
    for (let i = 1; i <= n; i++) if (!this.open(r, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], others)) return false;
    return true;
  }
  /** Leží loď celá na dost hluboké vodě a nedotýká se jiné? */
  private fits(r: ShipRule, at: Spot, dir: number, others: ReturnType<Fleet<U>['others']>): boolean {
    const sea = this.sea!;
    const [c, s, half, w] = [Math.cos(dir), Math.sin(dir), r.length / 2, r.beam / 2];
    const n = Math.max(2, Math.ceil(r.length / 0.35));
    for (let i = 0; i <= n; i++) {
      const f = -half + (r.length * i) / n;
      const [x, y] = [at[0] + c * f, at[1] + s * f];
      const end = i === 0 || i === n;
      if (sea.depth(x, y, r) < r.draft * (end ? SHOAL : 1)) return false;
      if (!end) for (const k of [-1, 1]) if (sea.depth(x - s * w * k * 0.9, y + c * w * k * 0.9, r) < r.draft * SHOAL) return false;
      if (others.some((o) => keel([x, y], o.at, o.dir, o.half) < o.r + w * (end ? 0.3 : 1) + 0.03)) return false;
    }
    return true;
  }
  /** Zaplaví z místa lodi všechno, kam dopluje. */
  private reach(u: U, r: ShipRule, others: ReturnType<Fleet<U>['others']>): { cost: Map<number, number>; from: Map<number, number>; start: number } {
    const sea = this.sea!;
    const at = this.spot(u);
    const start = sea.cell(...at);
    const [cost, from, done] = [new Map([[start, 0]]), new Map<number, number>(), new Set<number>()];
    const ok = new Map<number, boolean>([[start, true]]);
    const heap = new Heap();
    heap.push(0, start);
    for (let e = heap.pop(); e; e = heap.pop()) {
      const [c, n] = e;
      if (done.has(n)) continue;
      done.add(n);
      const p = n === start ? at : sea.center(n);
      for (const k of sea.around(n)) {
        if (done.has(k)) continue;
        const q = sea.center(k);
        let good = ok.get(k);
        if (good === undefined) ok.set(k, good = this.open(r, q, others));
        if (!good) continue;
        const next = c + far(p, q);
        if (next < (cost.get(k) ?? Infinity)) { cost.set(k, next); from.set(k, n); heap.push(next, k); }
      }
    }
    return { cost, from, start };
  }
  /** Cesta po středech buněk natažená jako provaz. */
  private line(u: U, r: ShipRule, { from, start }: ReturnType<Fleet<U>['reach']>, to: number, others: ReturnType<Fleet<U>['others']>): Spot[] {
    const all: Spot[] = [];
    for (let n = to; n !== start; n = from.get(n)!) all.push(this.sea!.center(n));
    all.push(this.spot(u));
    all.reverse();
    const out: Spot[] = [];
    for (let i = 0; i < all.length - 1;) {
      let j = Math.min(all.length - 1, i + 40);
      while (j > i + 1 && !this.clear_(r, all[i]!, all[j]!, others)) j--;
      out.push(all[j]!);
      i = j;
    }
    return out;
  }

  /** Kde by loď bokem přirazila k buňce mola nebo břehu; nejblíž k ní první. */
  private berths(r: ShipRule, cell: number, others: ReturnType<Fleet<U>['others']>): { at: Spot; dir: number; off: Spot }[] {
    const sea = this.sea!;
    const [cx, cy] = sea.center(cell);
    // Od mola stačí kousek, na mělčině u břehu musí loď zůstat dál.
    const base = 0.5 + r.beam / 2 + GAP;
    const most = sea.pier(cell) ? base + 0.2 : 0.5 + r.beam / 2 + HOP - 0.2;
    for (let d = base; d <= most + 1e-9; d += 0.1) {
      const out: { at: Spot; dir: number; off: Spot }[] = [];
      for (let k = 0; k < 16; k++) {
        const f = (k * Math.PI) / 8;
        const at: Spot = [cx + Math.cos(f) * d, cy + Math.sin(f) * d];
        if (sea.depth(at[0], at[1], r) < r.draft || !this.fits(r, at, f + Math.PI / 2, others)) continue;
        const free = d - base + r.length / 2 - r.beam / 2 + 0.05;
        out.push({ at, dir: f + Math.PI / 2, off: [cx + Math.cos(f) * (base + free), cy + Math.sin(f) * (base + free)] });
      }
      // K molu se radši přiráží rovnoběžně s jeho hranou.
      if (out.length > 0) return out;
    }
    return [];
  }
  /** Buňky kolem místa od nejbližší. */
  private near(cell: number, most: number): number[] {
    const sea = this.sea!;
    const seen = new Set([cell]);
    for (const n of seen) { if (seen.size >= most) break; for (const k of sea.around(n)) seen.add(k); }
    const c = sea.center(cell);
    return [...seen].map((n): [number, number] => [far(c, sea.center(n)), n]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, n]) => n);
  }

  // ---------------------------------------------------------------- rozkazy

  /** Spustí novou loď na vodu co nejblíž místu; false = tady není dost vody. */
  launch(u: U, x: number, y: number): boolean {
    const sea = this.sea;
    const r = this.rule(u).ship;
    const cell = sea?.cell(x, y) ?? -1;
    if (!sea || !r || cell < 0) return false;
    const others = this.others(u, true);
    for (const n of this.near(cell, 60)) {
      const at = sea.center(n);
      if (sea.depth(at[0], at[1], r) < r.draft) continue;
      for (const k of [0, 2, 1, 3]) if (this.fits(r, at, (k * Math.PI) / 4, others)) {
        this.ships.set(u.id, { dir: (k * Math.PI) / 4, pace: 0, way: [], wait: 0 });
        sea.float(u, at[0], at[1], sea.level(...at), [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
        return true;
      }
    }
    return false;
  }
  /** Pošle lodě na místo. Na vodě zakotví, k molu a ke břehu přirazí bokem a uvážou se. */
  sail(us: readonly U[], cell: number): string | null {
    let why: string | null = null;
    for (const u of us) { delete this.ship(u).unload; why = this.go(u, cell) ?? why; }
    return why;
  }
  halt(us: readonly U[]): void {
    for (const u of us) { const s = this.ship(u); s.way = []; delete s.goal; delete s.next; delete s.unload; for (const o of this.people()) if (this.soldier(o).boards === u.id) this.stay(o); }
  }
  private stay(o: U): void { delete this.soldier(o).boards; if (this.field.left(o) > 0) this.field.send(o, [], undefined); }
  private go(u: U, node: number): string | null {
    const sea = this.sea;
    if (!sea) return 'Tady se plout nedá.';
    // Na ochoz ani na střechu loď nevyjede, zastaví pod nimi.
    const cell = node % sea.count;
    const r = this.hull(u);
    const s = this.ship(u);
    if (s.aground) return 'Loď uvízla na mělčině, musí počkat, až voda stoupne.';
    const others = this.others(u, true);
    const wet = this.reach(u, r, others);
    const land = sea.land(cell) || sea.pier(cell);
    const around = this.near(cell, land ? 90 : 40);
    if (!land) for (const n of around) if (wet.cost.has(n) && far(sea.center(n), sea.center(cell)) < 2.5) return this.leave(u, s, this.line(u, r, wet, n, others).map((at): Leg => ({ at })), undefined, { cell, land });
    // Molo má přednost před holým břehem hned vedle.
    const shore = around.filter((n) => sea.pier(n) || sea.land(n)).map((n, i): [number, number] => [i - (sea.pier(n) ? 12 : 0), n]).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    for (const n of shore) {
      const good = this.berths(r, n, others).flatMap((b) => {
        const c = sea.cell(...b.at);
        const inner = sea.cell(...b.off);
        // Nejdřív se srovná kousek od břehu a pak přirazí bokem; v úzké vodě dopluje rovnou.
        const roomy = wet.cost.has(inner) && this.open(r, b.off, others) && this.clear_(r, b.off, b.at, others);
        const last = roomy ? inner : c;
        return wet.cost.has(last) ? [{ ...b, roomy, last, cost: wet.cost.get(last)! + (roomy ? 0 : 3) + Math.abs(turn(s.dir * 2, b.dir * 2)) * 0.2 }] : [];
      }).sort((a, b) => a.cost - b.cost)[0];
      if (!good) continue;
      const dir = Math.abs(turn(s.dir, good.dir)) <= Math.PI / 2 ? good.dir : good.dir + Math.PI;
      const way = this.line(u, r, wet, good.last, others).map((at): Leg => ({ at }));
      if (good.roomy) { way.pop(); way.push({ at: good.off, dir }, { at: good.at, dir, slide: true }); } else way.push({ at: good.at, dir, slide: true });
      return this.leave(u, s, way, { cell: n, off: good.roomy ? good.off : null }, { cell, land });
    }
    return 'Tam loď nedopluje, je tam mělko, úzko nebo nízký most.';
  }
  /** Vypluje; uvázaná nejdřív odrazí bokem od mola. */
  private leave(u: U, s: Ship, way: Leg[], next: Berth | undefined, goal: NonNullable<Ship['goal']>): null {
    const off = s.berth?.off;
    const end = way.at(-1);
    // Už je na místě.
    if (end && far(end.at, this.spot(u)) < 0.05) { s.way = []; if (next) s.berth = next; return null; }
    if (off && way.length > 0 && !(way.length === 1 && far(way[0]!.at, this.spot(u)) < 0.6)) way.unshift({ at: off, slide: true, dir: s.dir });
    s.way = way;
    s.goal = goal;
    delete s.berth;
    if (next) s.next = next; else delete s.next;
    return null;
  }

  /** Buňky, ze kterých se dá na stojící loď naskočit, od nejbližší. */
  private landings(u: U): number[] {
    const sea = this.sea;
    if (!sea) return [];
    const [r, s, at] = [this.hull(u), this.ship(u), this.spot(u)];
    const half = r.length / 2 - r.beam / 2;
    return this.near(sea.cell(...at), Math.ceil((r.length + 3) ** 2) * 2).map((n): [number, number] => [keel(sea.center(n), at, s.dir, half) - r.beam / 2, n])
      .filter(([d, n]) => d <= HOP && sea.land(n)).sort((a, b) => Number(sea.pier(b[1])) - Number(sea.pier(a[1])) || a[0] - b[0]).map(([, n]) => n);
  }
  /** Nalodí vojáky. Když loď nestojí u břehu, připluje jim naproti. */
  board(men: readonly U[], u: U): string | null {
    const sea = this.sea;
    const r = this.rule(u).ship;
    if (!sea || !r) return null;
    const side = this.soldier(u).side;
    const able = men.filter((o) => this.soldier(o).side === side && this.soldier(o).aboard !== u.id && !this.rule(o).engine && !this.rule(o).ship);
    if (able.length === 0) return men.some((o) => this.rule(o).engine) ? 'Stroje se na loď nevejdou.' : null;
    if (able.some((o) => this.soldier(o).aboard !== undefined)) return 'Nejdřív je vyloď z lodi, na které jsou.';
    const walkers = able.filter((o) => r.horses || !this.rule(o).mounted);
    if (walkers.length === 0) return 'Koně uveze jen koga.';
    let left = r.cargo - this.field.people().reduce((n, o) => { const s = this.soldier(o); return n + ((s.aboard === u.id || s.boards === u.id) && !walkers.includes(o) ? room(this.rule(o)) : 0); }, 0);
    const go = walkers.filter((o) => { const k = room(this.rule(o)); if (k > left) return false; left -= k; return true; });
    if (go.length === 0) return 'Loď je plná.';
    const s = this.ship(u);
    // Čeká už u břehu, kam dojdou? Jinak jim připluje co nejblíž.
    const [lead] = go;
    const spots = new Set(s.way.length === 0 ? this.landings(u) : []);
    const path = spots.size > 0 ? this.field.route(lead!, (n) => spots.has(n), [...spots][0]!) : null;
    if (!path) {
      const me = this.field.at(lead!);
      const why = me ? this.meet(u, lead!) : 'Nejdřív musí vyjít z domu.';
      if (why) return why;
    }
    for (const o of go) { this.free(o); this.soldier(o).boards = u.id; }
    s.wait = 0;
    this.look = 0;
    return go.length < able.length ? `Na loď se vejde jen ${go.length} z ${able.length}.` : null;
  }
  /** Přistane co nejblíž místu, kam voják dojde. */
  private meet(u: U, lead: U): string | null {
    const sea = this.sea!;
    const r = this.hull(u);
    const others = this.others(u, true);
    const wet = this.reach(u, r, others);
    const shore = new Map<number, boolean>();
    const good = (n: number): boolean => {
      let ok = shore.get(n);
      if (ok === undefined) shore.set(n, ok = sea.land(n) && this.near(n, 14).some((k) => wet.cost.has(k)) && this.berths(r, n, others).some((b) => wet.cost.has(sea.cell(...b.at))));
      return ok;
    };
    const start = this.field.node(lead);
    const path = good(start) ? [] : this.field.nearest?.(lead, good) ?? null;
    if (!path) return 'K lodi se odsud nedá dojít a žádný břeh, kde by mohla přistát, není na dosah.';
    return this.go(u, path.at(-1) ?? start);
  }
  /** Vylodí: u břehu hned, jinak nejdřív připluje k nejbližšímu. */
  unload(us: readonly U[]): string | null {
    let why: string | null = null;
    for (const u of us) {
      const crew = this.crew(u.id);
      for (const o of this.people()) if (this.soldier(o).boards === u.id) this.stay(o);
      if (crew.length === 0) { why = 'Na lodi nikdo není.'; continue; }
      why = this.ashore(u, crew) ?? why;
    }
    return why;
  }
  private ashore(u: U, crew: readonly U[]): string | null {
    const s = this.ship(u);
    if (s.way.length === 0) { const spots = this.landings(u); if (spots.length > 0) return this.step_(crew, spots) ? null : 'Na břehu není dost místa.'; }
    const why = this.go(u, this.coast(u));
    if (!why) s.unload = true;
    return why;
  }
  /** Nejbližší břeh, podle kterého se loď rozhlíží. */
  private coast(u: U): number {
    const sea = this.sea!;
    const start = sea.cell(...this.spot(u));
    const r = this.hull(u);
    const seen = new Set([start]);
    for (const n of seen) { if (sea.land(n) && this.berths(r, n, this.others(u, true)).length > 0) return n; for (const k of sea.around(n)) seen.add(k); }
    return start;
  }
  /** Vystoupí na buňky podle pořadí; false = všichni se nevešli. */
  private step_(crew: readonly U[], spots: readonly number[]): boolean {
    let all = true;
    for (const o of crew) {
      const s = this.soldier(o);
      const was = s.aboard;
      delete s.aboard; delete s.deck; delete s.hop;
      if (!spots.some((n) => this.sea!.ashore(o, n))) { if (was !== undefined) s.aboard = was; all = false; }
    }
    return all;
  }
  /** Vojáci z paluby mají jít po souši: u břehu vystoupí. */
  disembark(men: readonly U[]): string | null {
    for (const id of new Set(men.map((o) => this.soldier(o).aboard!))) {
      const u = this.people().find((o) => o.id === id);
      const spots = u && this.ship(u).way.length === 0 ? this.landings(u) : [];
      if (spots.length === 0) return 'Jsou na lodi na vodě. Nejdřív s ní přistaň u mola nebo u břehu.';
      if (!this.step_(men.filter((o) => this.soldier(o).aboard === id), spots)) return 'Na břehu není dost místa.';
    }
    return null;
  }
  /** Dostal jiný úkol, na loď už nejde. */
  quit(u: Fighter): void { delete this.soldier(u).boards; }

  // ---------------------------------------------------------------- čas

  /** true = něco se hýbe a je třeba kreslit. */
  step(dt: number, here: ReadonlyMap<number, U>): boolean {
    const { sea } = this;
    this.here = here;
    this.battle.ropes = [];
    if (!sea) return false;
    this.arrive();
    this.clock += dt;
    const lick = Math.floor(this.clock / LICK) !== Math.floor((this.clock - dt) / LICK);
    this.look -= dt;
    const look = this.look <= 0;
    if (look) this.look = AGAIN;
    let busy = false;
    // Kdo zůstal na palubě lodi, která už není.
    for (const u of here.values()) {
      const s = this.soldier(u);
      for (const id of [s.boards, s.aboard]) if (id !== undefined && !(here.has(id) && this.rule(here.get(id)!).ship && this.soldier(here.get(id)!).side === s.side)) { if (s.boards === id) this.stay(u); else this.swim(u, id); }
      if (s.aboard === undefined && !this.rule(u).ship && sea.adrift(u)) this.home(u);
    }
    for (const id of [...this.ships.keys()]) if (!here.has(id)) this.ships.delete(id);
    for (const u of here.values()) {
      if (!this.rule(u).ship) continue;
      const s = this.ship(u);
      const was = s.way.length;
      busy = this.move(u, s, dt) || busy;
      if (was > 0 && s.way.length === 0 && s.unload) { delete s.unload; this.ashore(u, this.crew(u.id)); }
      this.carry(u, s, dt, look);
      if (lick && !s.fire && this.field.alight) this.threat(u);
      if (s.fire) { this.burn(u, s, dt); busy = true; }
      if (s.berth && s.way.length === 0) this.tie(u, s);
    }
    return busy;
  }
  /** Po načtení: lodě se vrátí na své místo a lidé na svou loď. */
  private arrive(): void {
    for (const [id, at] of this.places) { const u = this.here.get(id); if (u) { const { dir } = this.ship(u); this.sea!.float(u, at[0], at[1], this.sea!.level(...at), [Math.cos(dir), Math.sin(dir)]); } }
    this.places = [];
    for (const [id, tag, aboard] of this.waiting) {
      const [u, ship] = [this.here.get(id), this.tags.get(tag)];
      if (!u) continue;
      if (ship === undefined || !this.here.has(ship)) { if (aboard) this.home(u); continue; }
      if (aboard) this.soldier(u).aboard = ship; else this.soldier(u).boards = ship;
    }
    this.waiting = [];
    this.tags.clear();
  }
  /** Loď se potopila nebo zmizela: kdo dosáhne na břeh, vyskočí, ostatní se utopí. Propuštěná loď posádku na břeh ještě doveze. */
  private swim(u: U, ship: number): void {
    const s = this.soldier(u);
    delete s.aboard; delete s.deck; delete s.hop;
    const sea = this.sea!;
    const at = this.spot(u);
    if (!this.sunk(ship)) { this.home(u); return; }
    const spots = this.near(sea.cell(...at), 40).filter((n) => sea.land(n) && far(sea.center(n), at) < 2.2);
    if (!spots.some((n) => sea.ashore(u, n))) this.drown(u);
  }
  private home(u: U): void { const sea = this.sea!; const a = this.field.at(u); if (a) this.near(sea.cell(a.x, a.y), 4000).some((n) => sea.land(n) && sea.ashore(u, n)); }

  private move(u: U, s: Ship, dt: number): boolean {
    const sea = this.sea!;
    const [r, rule] = [this.hull(u), this.rule(u)];
    const at = this.spot(u);
    s.aground = sea.depth(at[0], at[1], { ...r, tall: 0 }) < r.draft * 0.5;
    const level = sea.level(...at);
    const [leg] = s.way;
    const put = (x: number, y: number): void => sea.float(u, x, y, level, [Math.cos(s.dir), Math.sin(s.dir)]);
    if (!leg || s.aground) { s.pace = Math.max(0, s.pace - dt); put(...at); return s.pace > 0; }
    const d = far(at, leg.at);
    // U břehu čeká, až všichni nastoupí; za plavby nikdo nenaskočí.
    if (d < 0.02 && (leg.dir === undefined || Math.abs(turn(s.dir, leg.dir)) < 0.03)) {
      if (leg.dir !== undefined) s.dir = Math.atan2(Math.sin(leg.dir), Math.cos(leg.dir));
      s.way.shift();
      if (s.way.length === 0) { delete s.goal; if (s.next) { s.berth = s.next; delete s.next; } this.look = 0; }
      put(...leg.at);
      return true;
    }
    const want = leg.slide || d < 0.02 ? leg.dir ?? s.dir : Math.atan2(leg.at[1] - at[1], leg.at[0] - at[0]);
    const diff = turn(s.dir, want);
    s.dir += Math.sign(diff) * Math.min(Math.abs(diff), r.turn * dt);
    const ahead = leg.slide ? 1 : Math.max(0, Math.cos(diff)) ** 3;
    const last = s.way.slice(1).every((o) => o.slide);
    const goal = leg.slide ? 0.3 : ahead * (last ? Math.min(1, 0.2 + d / r.length) : 1);
    s.pace += Math.sign(goal - s.pace) * Math.min(Math.abs(goal - s.pace), dt * (goal < s.pace ? 1.6 : 0.6));
    const go = Math.min(d, rule.speed * s.pace * dt);
    const next: Spot = d < 1e-6 ? at : [at[0] + ((leg.at[0] - at[0]) / d) * go, at[1] + ((leg.at[1] - at[1]) / d) * go];
    if (go > 0 && this.blocked(u, r, s, at, next, dt)) { put(...at); return true; }
    put(...next);
    return true;
  }
  /** Stojí v cestě jiná loď nebo mezitím ubylo vody? Chvíli počká, pak hledá jinou cestu. */
  private blocked(u: U, r: ShipRule, s: Ship, at: Spot, next: Spot, dt: number): boolean {
    const w = r.beam / 2;
    const ahead: Spot = [next[0] + Math.cos(s.dir) * w, next[1] + Math.sin(s.dir) * w];
    const dry = this.sea!.depth(next[0], next[1], r) < r.draft * 0.9 && this.sea!.depth(at[0], at[1], r) >= r.draft * 0.9;
    const ship = !dry && this.people().some((o) => {
      if (o.id === u.id || !this.rule(o).ship) return false;
      const [h, t, p] = [this.hull(o), this.ship(o), this.spot(o)];
      const gap = (q: Spot): number => keel(q, p, t.dir, h.length / 2 - h.beam / 2) - h.beam / 2 - w;
      // Z dvou plujících čeká ta s vyšším číslem, jinak by stály obě.
      return gap(ahead) < 0.02 && gap(next) < gap(at) && !(t.way.length > 0 && u.id < o.id);
    });
    if (!dry && !ship) { s.wait = 0; return false; }
    s.pace = 0;
    s.wait += dt;
    if (s.wait < 2) return true;
    s.wait = 0;
    const { goal, unload } = s;
    if (!goal || this.go(u, goal.cell)) this.halt([u]); else if (unload) s.unload = true;
    return true;
  }
  /** Lidé na palubě stojí na svých místech; kdo přichází, naskočí. */
  private carry(u: U, s: Ship, dt: number, look: boolean): void {
    const sea = this.sea!;
    const r = this.hull(u);
    const [x, y] = this.spot(u);
    const level = sea.level(x, y);
    const [c, n] = [Math.cos(s.dir), Math.sin(s.dir)];
    const crew = this.crew(u.id);
    const taken = new Set<number>();
    for (const o of crew) { const { deck } = this.soldier(o); if (deck !== undefined) for (let i = 0; i < room(this.rule(o)); i++) taken.add(deck + i); }
    for (const o of crew) {
      const m = this.soldier(o);
      const k = room(this.rule(o));
      if (m.deck === undefined) {
        // Kůň stojí napříč, tak potřebuje tři místa vedle sebe.
        for (let i = 0; i + k <= r.cargo; i += k > 1 ? r.rows : 1) if (Array.from({ length: k }, (_, j) => i + j).every((j) => !taken.has(j))) { m.deck = i; break; }
        m.deck ??= 0;
        for (let i = 0; i < k; i++) taken.add(m.deck + i);
      }
      const [f, side] = deckSpot(r, m.deck, k);
      const to: At = { x: x + c * f - n * side, y: y + n * f + c * side, h: level + r.floor };
      const look: [number, number] | null = m.alert > 0 ? null : [c, n];
      if (m.hop !== undefined) {
        const a = this.field.at(o) ?? to;
        m.hop += dt;
        const t = Math.min(1, dt / Math.max(dt, LEAP - m.hop + dt));
        if (m.hop >= LEAP) delete m.hop;
        sea.float(o, a.x + (to.x - a.x) * t, a.y + (to.y - a.y) * t, a.h + (to.h - a.h) * t, look);
        this.battle.active = true;
      } else sea.float(o, to.x, to.y, to.h, look);
    }
    // Nastupuje se jen na stojící loď.
    if (s.way.length > 0) return;
    const half = r.length / 2 - r.beam / 2;
    const coming = this.people().filter((o) => this.soldier(o).boards === u.id);
    if (coming.length === 0) return;
    let spots: Set<number> | null = null;
    for (const o of coming) {
      const a = this.field.at(o);
      if (a && keel([a.x, a.y], [x, y], s.dir, half) - r.beam / 2 <= HOP + 0.15 && Math.abs(a.h - level - r.floor) < 1.4) {
        const m = this.soldier(o);
        if (this.field.left(o) > 0) this.field.send(o, [], undefined);
        delete m.boards;
        m.aboard = u.id;
        m.hop = 0;
        sea.float(o, a.x, a.y, a.h, [x - a.x, y - a.y]);
        this.battle.active = true;
      } else if (look && this.field.left(o) === 0) {
        spots ??= new Set(this.landings(u));
        const goal = spots;
        const path = goal.size > 0 ? this.field.route(o, (k) => goal.has(k), [...goal][0]!) : null;
        if (path && path.length > 0) this.field.send(o, path, undefined); else if (!path) this.stay(o);
      }
    }
  }
  /** Lana od přídě a od zádi k molu. */
  private tie(u: U, s: Ship): void {
    const r = this.hull(u);
    const [x, y] = this.spot(u);
    const sea = this.sea!;
    const [cx, cy] = sea.center(s.berth!.cell);
    const [c, n, h] = [Math.cos(s.dir), Math.sin(s.dir), sea.level(x, y)];
    const side = Math.sign((cx - x) * -n + (cy - y) * c) || 1;
    const top = this.field.middle(s.berth!.cell).h;
    for (const k of [-1, 1]) {
      const f = k * r.length * 0.36;
      const from: At = { x: x + c * f - n * side * r.beam * 0.4, y: y + n * f + c * side * r.beam * 0.4, h: h + r.floor + 0.12 };
      this.battle.ropes.push([from, { x: cx + c * k * 0.34 + (x - cx) * 0.12, y: cy + n * k * 0.34 + (y - cy) * 0.12, h: top + 0.05 }]);
    }
  }

  private threat(u: U): void {
    const r = this.hull(u);
    const [x, y] = this.spot(u);
    const { dir } = this.ship(u);
    const near = [-0.5, 0, 0.5].some((k) => [-1, 0, 1].some((j) => this.field.alight!(x + Math.cos(dir) * r.length * k - Math.sin(dir) * j * (r.beam / 2 + 0.5), y + Math.sin(dir) * r.length * k + Math.cos(dir) * j * (r.beam / 2 + 0.5))));
    if (near && hash(u.id, Math.round(this.clock / LICK), 6) < this.battle.combat.blaze.near * LICK) this.light(u);
  }
  private burn(u: U, s: Ship, dt: number): void {
    const { blaze, march } = this.battle.combat;
    const hands = SAILORS + this.crew(u.id).length / HANDS;
    const fire = Math.min(1, s.fire! + dt * (blaze.grow - blaze.crew * Math.min(4, hands) - blaze.rain * Math.min(1, (this.field.rain?.() ?? 0) / march.ground.rain)));
    if (fire <= 0) { delete s.fire; return; }
    s.fire = fire;
    const [r, [x, y]] = [this.hull(u), this.spot(u)];
    const h = this.sea!.level(x, y) + r.floor * 0.6;
    const n = Math.max(1, Math.round(r.length * 1.2 * fire));
    for (let i = 0; i < n; i++) { const f = n > 1 ? ((i / (n - 1)) * 2 - 1) * r.length * 0.34 : 0; this.battle.blazes.push({ id: u.id * 10 + i, at: { x: x + Math.cos(s.dir) * f, y: y + Math.sin(s.dir) * f, h }, tall: 0.6, level: fire }); }
    const m = this.battle.men.get(u.id);
    if (m && m.s.hp > 0) this.battle.wounds(null, m, blaze.burn * fire * dt);
  }

  // ---------------------------------------------------------------- ukládání

  note(u: Fighter): { ship: ShipNote } | { aboard: number } | { boards: number } | null {
    if (this.rule(u).ship) {
      const s = this.ship(u);
      // Než se udělá první krok, platí, co stálo v souboru.
      const [x, y] = this.places.find(([id]) => id === u.id)?.[1] ?? this.spot(u as U);
      return { ship: { tag: u.id, at: [round(x), round(y)], dir: round(s.dir), ...(s.berth ? { berth: s.berth } : {}), ...(s.way.length > 0 ? { way: s.way.map((l) => ({ ...l, at: [round(l.at[0]), round(l.at[1])] as Spot, ...(l.dir === undefined ? {} : { dir: round(l.dir) }) })) } : {}), ...(s.goal ? { goal: s.goal } : {}), ...(s.next ? { next: s.next } : {}), ...(s.unload ? { unload: true as const } : {}), ...(s.fire ? { fire: Math.round(s.fire * 100) / 100 } : {}) } };
    }
    const hold = this.waiting.find(([id]) => id === u.id);
    if (hold) return { [hold[2] ? 'aboard' : 'boards']: this.tags.get(hold[1]) ?? hold[1] } as { aboard: number };
    const { aboard, boards } = this.soldier(u);
    return aboard !== undefined ? { aboard } : boards !== undefined ? { boards } : null;
  }
  read(u: Fighter, { ship, aboard, boards }: { ship?: ShipNote | undefined; aboard?: number | undefined; boards?: number | undefined }): void {
    if (this.rule(u).ship) {
      if (typeof ship !== 'object' || ship === null) return;
      const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
      const spot = (v: unknown): v is Spot => Array.isArray(v) && v.length === 2 && v.every(num);
      const berth = (v: unknown): v is Berth => typeof v === 'object' && v !== null && Number.isInteger((v as Berth).cell) && (v as Berth).cell >= 0 && ((v as Berth).off === null || spot((v as Berth).off));
      const s: Ship = { dir: num(ship.dir) ? ship.dir : 0, pace: 0, way: [], wait: 0 };
      if (Array.isArray(ship.way) && ship.way.length < 500 && ship.way.every((l) => typeof l === 'object' && l !== null && spot(l.at) && (l.dir === undefined || num(l.dir)))) s.way = ship.way.map((l) => ({ at: [...l.at] as Spot, ...(l.dir === undefined ? {} : { dir: l.dir }), ...(l.slide ? { slide: true } : {}) }));
      if (berth(ship.berth)) s.berth = ship.berth;
      if (berth(ship.next)) s.next = ship.next;
      if (ship.goal && Number.isInteger(ship.goal.cell) && ship.goal.cell >= 0) s.goal = { cell: ship.goal.cell, land: ship.goal.land === true };
      if (ship.unload) s.unload = true;
      if (num(ship.fire) && ship.fire > 0) s.fire = Math.min(1, ship.fire);
      this.ships.set(u.id, s);
      if (Number.isInteger(ship.tag)) this.tags.set(ship.tag, u.id);
      if (spot(ship.at)) this.places.push([u.id, [...ship.at]]);
    } else if (Number.isInteger(aboard)) this.waiting.push([u.id, aboard!, true]); else if (Number.isInteger(boards)) this.waiting.push([u.id, boards!, false]);
  }
}
