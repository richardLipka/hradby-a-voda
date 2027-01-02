import type { CombatRules, UnitRule } from '../rules';
import type { At, Battlefield, Fighter, Soldier } from './field';

/**
 * Práce na povel: hašení požáru kbelíky a drancování polí. Každý si sám vybírá nejbližší vodu, oheň nebo políčko,
 * společně se jen hlídá, aby se nesešli všichni na jednom místě.
 */
export interface Chore {
  do: 'douse' | 'plunder';
  /** Nese plný kbelík. */ full?: boolean;
  /** Jak dlouho už na místě pracuje a jak dlouho ještě počká, než zase hledá. */ work: number; wait: number;
  /** Kolikrát po sobě nenašel cestu. */ tries: number;
  /** Uzel, kam jde nebo kde pracuje, a buňka, na které mu záleží. */ spot?: number; goal?: number;
  /** Kam se po práci vrátí. */ home?: number;
  /** Dohašeno, už jen nese kbelík zpátky. */ back?: boolean;
  /** Políčka, která zbývá vydrancovat. */ cells?: Set<number>;
}
/** Zápis do souboru: hašení a jestli má plno, nebo políčko, od kterého se drancuje dál. */
export type ChoreNote = ['douse', 0 | 1] | ['plunder', number];
/** Vychrstnutý kbelík, kvůli kreslení. */
export interface Splash { from: At; to: At; age: number; /** Uhasil. */ hit: boolean }

/** Kolik lidí se vejde na jeden uzel a kolik jich za krok smí hledat cestu. */
const [CROWD, SEARCHES] = [4, 2];
/** Kolik políček se vydrancuje na jeden povel. */
const FIELD = 200;
/** O kolik výš nad nohama se dá ještě vodou dochrstnout. */
const HIGH = 1.5;
const BEAT = 0.5;

export class Chores<U extends Fighter> {
  private clock = 0;
  private next = 0;
  private fires: { cell: number; at: At }[] = [];
  private grid = new Map<string, { cell: number; at: At }[]>();
  /** Na kterých uzlech se dá stát a hasit; platí do dalšího zjištění požáru. */
  private lit = new Map<number, number[]>();

  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly rule: (u: U) => UnitRule, private readonly combat: () => CombatRules, private readonly splash: (s: Splash) => void) {}

  /** Umí hasit: každý pěší. */
  carries(u: U): boolean { const r = this.rule(u); return !r.engine && !r.mounted; }
  forget(u: Fighter): void { delete this.soldier(u).chore; }
  /** Jak rychle běží; undefined = nemá co na práci. */
  gait(u: Fighter): number | undefined { const c = this.soldier(u).chore; if (c?.do !== 'douse') return c && 1; const { empty, full } = this.combat().bucket; return c.full ? full : empty; }
  get burning(): boolean { return (this.field.fires?.().length ?? 0) > 0; }

  /** Proč nemůžou jít hasit; null = jde to. */
  whyNotDouse(us: readonly U[]): string | null {
    if (us.length === 0) return 'Hasit umějí jen pěší.';
    this.look();
    if (this.fires.length === 0) return 'Nikde nehoří.';
    return this.spread(us).some((u) => this.soldier(u).chore?.full || this.nearest(u, (n) => this.wet(n))) ? null : 'K vodě se odsud nedá dojít.';
  }
  douse(us: readonly U[]): void { for (const u of us) this.soldier(u).chore = { do: 'douse', work: 0, wait: 0, tries: 0, home: this.field.node(u) }; }
  /** Souvislé pole stejné plodiny kolem políčka. */
  private plot(node: number): Set<number> {
    const kind = this.field.crop?.(node)?.kind;
    const out = new Set<number>(kind === undefined ? [] : [node]);
    for (const n of out) for (const k of this.field.near(n)) if (out.size < FIELD && !out.has(k) && this.field.crop?.(k)?.kind === kind) out.add(k);
    return out;
  }
  plunder(us: readonly U[], node: number): string | null {
    const cells = this.plot(node);
    if (cells.size === 0) return 'Tady žádná úroda neroste.';
    if (!this.spread(us).some((u) => this.nearest(u, (n) => cells.has(n)))) return 'Na pole se odsud nedá dojít.';
    for (const u of us) this.soldier(u).chore = { do: 'plunder', work: 0, wait: 0, tries: 0, cells };
    return null;
  }

  note(u: Fighter): ChoreNote | null {
    const c = this.soldier(u).chore;
    if (!c) return null;
    if (c.do === 'douse') return ['douse', c.full ? 1 : 0];
    const left = [c.goal, ...c.cells ?? []].find((n) => n !== undefined && this.field.crop?.(n));
    return left === undefined ? null : ['plunder', left];
  }
  read(u: U, note: ChoreNote): void {
    if (note[0] === 'douse' && this.carries(u)) this.soldier(u).chore = { do: 'douse', work: 0, wait: 0, tries: 0, ...(note[1] === 1 ? { full: true } : {}) };
    // Pole se dohledá až v prvním kroku, kdy už je mapa celá.
    if (note[0] === 'plunder' && Number.isInteger(note[1])) this.soldier(u).chore = { do: 'plunder', work: 0, wait: 0, tries: 0, goal: note[1] };
  }

  /** Kdo za ostatní zkusí, jestli vede cesta: z každého místa jeden. */
  private spread(us: readonly U[]): U[] { return [...new Map(us.map((u) => [this.field.node(u), u])).values()].slice(0, 20); }
  private nearest(u: U, goal: (node: number) => boolean): number[] | null { return this.field.nearest?.(u, goal) ?? null; }
  private wet(node: number): boolean { return this.field.wet?.(node) ?? false; }
  /** Zjistí, kde teď hoří. */
  private look(): void {
    this.fires = (this.field.fires?.() ?? []).map((cell) => ({ cell, at: this.field.middle(cell) }));
    this.grid.clear();
    this.lit.clear();
    for (const f of this.fires) { const k = `${Math.floor(f.at.x)},${Math.floor(f.at.y)}`; const l = this.grid.get(k); if (l) l.push(f); else this.grid.set(k, [f]); }
  }
  /** Hořící buňky, na které se z uzlu dochrstne, od nejbližší. */
  private reach(node: number): number[] {
    let out = this.lit.get(node);
    if (out) return out;
    const a = this.field.middle(node);
    const far = this.combat().bucket.reach;
    const near: [number, number][] = [];
    const r = Math.ceil(far);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const { cell, at } of this.grid.get(`${Math.floor(a.x) + i},${Math.floor(a.y) + j}`) ?? []) { const d = Math.hypot(at.x - a.x, at.y - a.y); if (d <= far && at.h - a.h <= HIGH) near.push([d, cell]); }
    this.lit.set(node, out = near.sort((p, q) => p[0] - q[0]).map(([, c]) => c));
    return out;
  }

  /** true = někdo má co na práci. */
  step(dt: number, here: ReadonlyMap<number, U>): boolean {
    const men: [U, Soldier, Chore][] = [];
    for (const u of here.values()) {
      const s = this.soldier(u);
      if (!s.chore) continue;
      // Kdo utíká nebo obsluhuje stroj, práci pustil.
      if (s.retreat || s.crew !== undefined) { delete s.chore; continue; }
      if (s.chore.do === 'plunder' && !s.chore.cells) s.chore.cells = this.plot(s.chore.goal ?? -1);
      men.push([u, s, s.chore]);
    }
    if (men.length === 0) return false;
    this.clock += dt;
    if (this.clock >= this.next && men.some(([, , c]) => c.do === 'douse')) { this.next = this.clock + BEAT; this.look(); }
    const [spots, goals] = [new Map<number, number>(), new Map<number, number>()];
    const count = (m: Map<number, number>, k: number | undefined, by = 1): void => { if (k !== undefined) m.set(k, (m.get(k) ?? 0) + by); };
    for (const [, , c] of men) { count(spots, c.spot); count(goals, c.goal); }
    const most = Math.max(2, Math.ceil(men.filter(([, , c]) => c.do === 'douse').length / Math.max(1, this.fires.length)));
    let searches = SEARCHES;
    for (const [u, s, c] of men) {
      if (s.stab) { c.work = 0; continue; }
      const moving = this.field.left(u) > 0;
      if (c.back) { if (!moving) this.forget(u); continue; }
      if (moving && !this.vain(c)) continue;
      const node = this.field.node(u);
      if (!moving && this.field.at(u) && this.fits(c, node)) { this.work(u, c, node, dt); continue; }
      if (c.wait > 0) { c.wait -= dt; continue; }
      if (c.do === 'douse' ? this.fires.length === 0 : ![...c.cells!].some((n) => this.field.crop?.(n))) { this.finish(u, c); continue; }
      if (searches-- <= 0) continue;
      count(spots, c.spot, -1); count(goals, c.goal, -1);
      delete c.spot; delete c.goal;
      c.work = 0;
      const free = (n: number): boolean => (spots.get(n) ?? 0) < CROWD;
      const path = this.nearest(u, c.do === 'plunder' ? (n) => c.cells!.has(n) && !goals.get(n) && this.field.crop?.(n) !== null && !this.hot(n)
        : !c.full ? (n) => free(n) && this.wet(n)
        : (n) => free(n) && this.reach(n).some((f) => (goals.get(f) ?? 0) < most) && !this.hot(n));
      if (!path) { c.wait = 2; if (++c.tries >= 3) this.finish(u, c); continue; }
      c.tries = 0;
      c.spot = path[path.length - 1] ?? node;
      if (c.do === 'plunder') c.goal = c.spot; else if (c.full) { const f = this.reach(c.spot).find((k) => (goals.get(k) ?? 0) < most); if (f !== undefined) c.goal = f; }
      count(spots, c.spot); count(goals, c.goal);
      if (path.length > 0 || moving) this.field.send(u, path, undefined); else c.wait = BEAT;
    }
    return true;
  }
  private hot(node: number): boolean { const a = this.field.middle(node); return this.field.alight?.(a.x, a.y) ?? false; }
  /** Nemá už cesta smysl? Oheň mezitím zhasl nebo políčko vydrancoval někdo jiný. */
  private vain(c: Chore): boolean { return c.spot !== undefined && (c.do === 'plunder' ? !this.field.crop?.(c.spot) : c.full === true && this.reach(c.spot).length === 0); }
  /** Dá se na uzlu pracovat? */
  private fits(c: Chore, node: number): boolean { return c.do === 'plunder' ? (c.goal === undefined || c.goal === node) && c.cells!.has(node) && !!this.field.crop?.(node) : c.full ? this.reach(node).length > 0 : this.wet(node); }

  private work(u: U, c: Chore, node: number, dt: number): void {
    const { bucket, plunder } = this.combat();
    c.work += dt;
    if (c.do === 'plunder') {
      if (c.work < plunder.seconds) return;
      this.field.trample?.(node, plunder.passes);
      c.cells!.delete(node);
      c.work = 0; delete c.goal; delete c.spot;
      return;
    }
    if (!c.full) { if (c.work >= bucket.fill) { c.full = true; c.work = 0; delete c.spot; } return; }
    const near = this.reach(node);
    const cell = near.includes(c.goal ?? -1) ? c.goal! : near[0]!;
    c.goal = cell;
    const [from, to] = [this.field.at(u)!, this.field.middle(cell)];
    if (Math.hypot(to.x - from.x, to.y - from.y) > 0.05) this.field.face(u, to.x - from.x, to.y - from.y);
    if (c.work < bucket.pour) return;
    const hit = this.field.douse?.(cell) ?? false;
    this.splash({ from, to, age: 0, hit });
    if (hit) this.look();
    c.full = false; c.work = 0; delete c.goal; delete c.spot;
  }
  private finish(u: U, c: Chore): void {
    const { home } = c;
    this.forget(u);
    const path = home === undefined || this.field.node(u) === home ? null : this.field.route(u, (n) => n === home, home);
    if (!path || path.length === 0) return;
    this.soldier(u).chore = { do: 'douse', work: 0, wait: 0, tries: 0, back: true };
    this.field.send(u, path, undefined);
  }
}
