import { type At, type Battlefield, type Fighter, type Seat, type Soldier } from './field';

/** Oddíly: kdo k sobě patří, jak se rozestaví a jak jdou společně. */
export const SQUAD = 9;
export const SHAPES = { ctverec: 'Čtverec', rada: 'Řada', volne: 'Volně' } as const;
export type Shape = keyof typeof SHAPES;
export interface Squad {
  id: number; members: number[]; shape: Shape;
  /** Kam se dívají, úhel v rovině mapy; null = jak přišli. */ facing: number | null;
  march?: { ids: Set<number>; run: boolean; waited: number };
}
/** Kam se kdo postaví. */
export interface Station { node: number; seat: number | undefined; at: At }

/** Místa při pochodu: podél cesty a napříč, první je uprostřed. */
const LANES = [[0, 0], [0, 1], [0, -1], [1, 0], [1, 1], [1, -1], [-1, 0], [-1, 1], [-1, -1]] as const;
const LANE = 0.2;
/** Totéž u jezdců a kolikrát větší rozestup drží. */
const [RIDE, RIDERS] = [0.36, 2.4];
/** Jak těsně za sebou jdou v úzkém místě. */
const FILE = 0.17;
/** Blíž než takhle k sobě nejdou ani v poli. */
const APART = 0.13;
/** Kolik uzlů kolem cíle se prohledá. */
const AROUND = 90;
const PER_TILE: Record<Shape, number> = { ctverec: SQUAD, rada: 3, volne: 2 };

export class Squads<U extends Fighter> {
  readonly all = new Map<number, Squad>();
  private readonly of = new Map<number, Squad>();
  private last = 0;
  private gaits = new Map<number, number>();

  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier) {}

  squad(id: number): Squad | undefined { return this.of.get(id); }
  clear(): void { this.all.clear(); this.of.clear(); this.gaits.clear(); }
  private add(members: number[], shape: Shape, facing: number | null, id = ++this.last): Squad {
    const q: Squad = { id, members, shape, facing };
    this.last = Math.max(this.last, id);
    this.all.set(id, q);
    for (const m of members) this.of.set(m, q);
    return q;
  }
  leave(id: number): void {
    const q = this.of.get(id);
    if (!q) return;
    this.of.delete(id);
    q.members = q.members.filter((m) => m !== id);
    if (q.members.length < 2) this.disband(q);
  }
  disband(q: Squad): void { for (const m of q.members) this.of.delete(m); this.all.delete(q.id); }
  /** Sestaví oddíl; koho si vezme, ten odejde z dosavadního. */
  form(ids: number[]): Squad {
    const shape = this.of.get(ids[0]!)?.shape ?? 'ctverec';
    const facing = this.of.get(ids[0]!)?.facing ?? null;
    for (const id of ids) this.leave(id);
    return this.add([...ids], shape, facing);
  }
  split(q: Squad): void {
    const back = q.members.slice(Math.ceil(q.members.length / 2));
    const { shape, facing } = q;
    for (const id of back) this.leave(id);
    if (back.length > 1) this.add(back, shape, facing);
  }
  /** Ze souboru: přidá postavu do oddílu toho čísla. */
  join(id: number, squad: number, shape: Shape, facing: number | null): void {
    const q = this.all.get(squad);
    if (!q) this.add([id], shape, facing, squad); else if (q.members.length < SQUAD) { q.members.push(id); this.of.set(id, q); }
  }
  /** Kdo z mapy zmizel nebo přešel k jiné straně, zmizí i z oddílu. */
  prune(here: ReadonlyMap<number, U>): void {
    for (const q of [...this.all.values()]) {
      const sides = q.members.map((m) => { const u = here.get(m); return u ? this.soldier(u).side : -1; });
      const count = (s: number): number => sides.filter((o) => o === s).length;
      const main = sides.reduce((a, b) => (b >= 0 && count(b) > count(a) ? b : a), sides.find((s) => s >= 0) ?? -1);
      if (q.members.length < 2) this.disband(q); else q.members.filter((_, i) => sides[i] !== main).forEach((m) => this.leave(m));
    }
  }

  // ---------------------------------------------------------------- cesta

  /** Obsazená místa v uzlech; kdo je na jiné straně, místo nebrání, dá se k němu dojít a bojovat. */
  private taken(ids: ReadonlySet<number>, side: number): Map<number, (number | undefined)[]> {
    const out = new Map<number, (number | undefined)[]>();
    for (const o of this.field.people()) {
      if (ids.has(o.id) || this.soldier(o).side !== side) continue;
      const s = this.field.stand(o);
      if (s) { const l = out.get(s.node); if (l) l.push(s.seat); else out.set(s.node, [s.seat]); }
    }
    return out;
  }
  /** Rozestaví count lidí kolem uzlu; from vrátí, odkud se k uzlu od cíle přijde. */
  private stations(goal: number, count: number, shape: Shape, facing: number, taken: Map<number, (number | undefined)[]>, room: number): { list: Station[]; from: Map<number, number> } {
    const { field } = this;
    const from = new Map<number, number>([[goal, -1]]);
    const nodes = [goal];
    for (let i = 0; i < nodes.length && nodes.length < AROUND; i++) for (const n of field.near(nodes[i]!)) if (!from.has(n)) { from.set(n, nodes[i]!); nodes.push(n); }
    const g = field.middle(goal);
    const [fx, fy] = [Math.cos(facing), Math.sin(facing)];
    // Řada se táhne napříč ke směru pohledu, ostatní tvary jsou co nejblíž cíli.
    const far = (a: At): number => { const [dx, dy] = [a.x - g.x, a.y - g.y]; return Math.hypot(dx, dy) + (shape === 'rada' ? 4 * Math.abs(dx * fx + dy * fy) : 0) + Math.abs(a.h - g.h); };
    const order = nodes.map((n, i) => ({ n, i, d: n === goal ? -1 : far(field.middle(n)) })).sort((a, b) => a.d - b.d || a.i - b.i);
    const list: Station[] = [];
    for (const { n } of order) {
      if (list.length >= count) break;
      const seats = field.seats(n);
      const full = taken.get(n) ?? [];
      if (!seats) { for (let k = full.length; k < 2 && list.length < count; k++) list.push({ node: n, seat: undefined, at: field.middle(n) }); continue; }
      const free = seats.map((s, i) => ({ s, i })).filter(({ i }) => !full.includes(i));
      const mid = field.middle(n);
      if (shape === 'rada') free.sort((a, b) => Math.abs((a.s.x - mid.x) * fx + (a.s.y - mid.y) * fy) - Math.abs((b.s.x - mid.x) * fx + (b.s.y - mid.y) * fy) || a.i - b.i);
      // Volně stojí dva v protějších rozích.
      if (shape === 'volne' && free.length > 2) { const d = (a: Seat): number => -Math.hypot(a.x - mid.x, a.y - mid.y); free.sort((a, b) => d(a.s) - d(b.s) || a.i - b.i); const [a] = free; free.sort((p, q) => (p === a ? -1 : q === a ? 1 : Math.hypot(q.s.x - a!.s.x, q.s.y - a!.s.y) - Math.hypot(p.s.x - a!.s.x, p.s.y - a!.s.y))); }
      if (room > 0) {
        // Jezdci potřebují rozestup: začnou v rozích, v řadě po stranách.
        const along = (a: Seat): number => Math.abs((a.x - mid.x) * fx + (a.y - mid.y) * fy);
        free.sort((a, b) => (shape === 'rada' ? along(a.s) - along(b.s) : 0) || Math.hypot(b.s.x - mid.x, b.s.y - mid.y) - Math.hypot(a.s.x - mid.x, a.s.y - mid.y) || a.i - b.i);
        const got = full.flatMap((i) => (i === undefined ? [] : [seats[i]!]));
        let n2 = 0;
        for (const { s, i } of free) {
          if (list.length >= count || n2 >= (shape === 'ctverec' ? SQUAD : 2)) break;
          if (got.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < room)) continue;
          got.push(s); n2++;
          list.push({ node: n, seat: i, at: s });
        }
        continue;
      }
      // Na hradbě a na věži rozhodují místa, ne tvar.
      const most = seats.length < SQUAD / 2 ? seats.length : PER_TILE[shape];
      for (const { s, i } of free.slice(0, Math.max(0, Math.min(most, seats.length - full.length)))) if (list.length < count) list.push({ node: n, seat: i, at: s });
    }
    return { list, from };
  }
  private facingTo(goal: number, path: readonly number[], from: At): number {
    const g = this.field.middle(goal);
    const before = path.length > 1 ? this.field.middle(path[path.length - 2]!) : from;
    return Math.hypot(g.x - before.x, g.y - before.y) < 0.05 ? 0 : Math.atan2(g.y - before.y, g.x - before.x);
  }
  private widest(us: readonly U[]): number { return Math.max(0, ...us.map((u) => this.room(u))); }
  /** Kam by se kdo postavil; kreslí se při tažení myší. */
  plan(us: readonly U[], goal: number, facing: number, shape: Shape): Station[] {
    if (us.length === 0) return [];
    return this.stations(goal, us.length, shape, facing, this.taken(new Set(us.map((u) => u.id)), this.soldier(us[0]!).side), this.widest(us)).list;
  }

  /** Vyšle postavy společně. Cesta se hledá jednou, pro velitele; ostatní se k ní připojí. Vrátí hlášku, když se něco nepovede. */
  march(us: readonly U[], goal: number, facing: number | null, run: boolean): string | null {
    const { field } = this;
    const q = this.of.get(us[0]?.id ?? -1);
    const byRank = [...us].sort((a, b) => this.soldier(b).rank - this.soldier(a).rank || a.id - b.id);
    let trail: number[] | null = null;
    let leader: U | undefined;
    for (const u of byRank) { trail = field.route(u, (n) => n === goal, goal); if (trail) { leader = u; break; } }
    if (!trail || !leader) return 'Tam se nedá dojít.';
    const start = field.at(leader);
    const way = facing ?? this.facingTo(goal, trail, start ?? field.middle(trail[0] ?? goal));
    const ids = new Set(us.map((u) => u.id));
    const { list, from } = this.stations(goal, us.length, q?.shape ?? 'ctverec', way, this.taken(ids, this.soldier(leader).side), this.widest(us));
    const line = start ? [field.node(leader), ...trail] : trail;
    const index = new Map(line.map((n, i) => [n, i]));
    let lost = 0;
    const went: U[] = [];
    this.match(byRank, list).forEach(([u, s]) => {
      const join = field.route(u, (n) => index.has(n), goal);
      if (!join) { lost++; return; }
      const i = index.get(join[join.length - 1] ?? field.node(u)) ?? 0;
      field.send(u, [...join, ...this.tail(line, i, s.node, from)], s.seat);
      went.push(u);
    });
    if (q) { q.facing = way; q.march = { ids: new Set(went.map((u) => u.id)), run, waited: 0 }; this.pacing(q, 0, new Map(us.map((u) => [u.id, u]))); }
    if (lost > 0) return lost === us.length ? 'Tam se nedá dojít.' : `Odříznuto od oddílu: ${lost}. Cesta za ostatními pro ně nevede.`;
    return list.length < us.length ? `Všichni se tam nevejdou, ${us.length - list.length} zůstane na místě.` : null;
  }
  /** Zbytek společné cesty od i a z ní odbočka na vlastní místo. */
  private tail(line: readonly number[], i: number, node: number, from: ReadonlyMap<number, number>): number[] {
    const on = line.indexOf(node, i);
    if (on >= 0) return line.slice(i + 1, on + 1);
    for (let k = i; k < line.length; k++) if (from.has(line[k]!) && this.field.near(line[k]!).includes(node)) return [...line.slice(i + 1, k + 1), node];
    const back: number[] = [];
    for (let n = node; n !== line[line.length - 1] && n >= 0; n = from.get(n)!) back.push(n);
    return [...line.slice(i + 1), ...back.reverse()];
  }
  /** Rozdělí místa tak, aby se cesty nekřížily: dvojice, které by si výměnou zkrátily cestu, si místa vymění. */
  private match(us: readonly U[], list: readonly Station[]): [U, Station][] {
    const out = us.slice(0, list.length).map((u, i): [U, Station] => [u, list[i]!]);
    if (out.length < 2) return out;
    const at = out.map(([u]) => this.field.at(u) ?? this.field.middle(this.field.node(u)));
    const mean = (l: readonly At[]): [number, number] => [l.reduce((n, a) => n + a.x, 0) / l.length, l.reduce((n, a) => n + a.y, 0) / l.length];
    const [[ax, ay], [bx, by]] = [mean(at), mean(out.map(([, s]) => s.at))];
    const cost = (i: number, s: Station): number => (s.at.x - bx - at[i]!.x + ax) ** 2 + (s.at.y - by - at[i]!.y + ay) ** 2;
    for (let round = 0, better = true; better && round < 20; round++) {
      better = false;
      for (let i = 0; i < out.length; i++) for (let k = i + 1; k < out.length; k++) {
        const [a, b] = [out[i]![1], out[k]![1]];
        if (cost(i, b) + cost(k, a) < cost(i, a) + cost(k, b) - 1e-6) { out[i]![1] = b; out[k]![1] = a; better = true; }
      }
    }
    return out;
  }

  /** Kde v širokém místě jde: posun podél cesty a napříč ve čtvercích; null = středem. */
  lane(u: Fighter): readonly [number, number] | null {
    const q = this.of.get(u.id);
    const own = this.soldier(u).own === true;
    if (!own && !q?.march?.ids.has(u.id)) return null;
    const [a, b] = LANES[(q ? q.members.indexOf(u.id) : u.id) % SQUAD]!;
    const wide = this.room(u) > 0 ? RIDE : LANE;
    return [a * wide, b * wide];
  }
  /** Násobek vlastní rychlosti, kterým postava jde s oddílem; 0 = čeká. */
  gait(u: Fighter): number { return this.gaits.get(u.id) ?? 1; }

  /** Srovná krok oddílů. done dostane ty, kdo doběhli. */
  step(dt: number, here: ReadonlyMap<number, U>, done: (u: U) => void): void {
    this.gaits.clear();
    for (const q of this.all.values()) {
      if (!q.march) continue;
      if (this.pacing(q, dt, here)) continue;
      if (q.march.run) for (const id of q.march.ids) { const u = here.get(id); if (u) done(u); }
      delete q.march;
    }
  }
  speed: (u: Fighter) => number = () => 1;
  room: (u: Fighter) => number = () => 0;
  run = 1; gap = 3; patience = 10;
  /** Jdou tempem nejpomalejšího, čelo počká na opozdilce a v úzkém místě jdou za sebou. false = nikdo už nejde. */
  private pacing(q: Squad, dt: number, here: ReadonlyMap<number, U>): boolean {
    const { field } = this;
    const m = q.march!;
    const go = q.members.flatMap((id, k) => { const u = m.ids.has(id) ? here.get(id) : undefined; const left = u ? field.left(u) : 0; return left > 0 ? [{ u: u!, k, left, at: field.at(u!) }] : []; });
    if (go.length === 0) return false;
    const slow = Math.min(...go.map((o) => this.speed(o.u)));
    const last = Math.max(...go.map((o) => o.left));
    let waits = false;
    for (const o of go) {
      const wide = field.wide(o.u);
      let v = m.run ? this.run : slow / this.speed(o.u);
      if (!m.run && m.waited < this.patience && o.left < last - this.gap) { v = 0; waits = true; }
      else if (o.at && go.some((p) => p !== o && p.at && (p.left < o.left || (p.left === o.left && p.k < o.k)) && Math.hypot(p.at.x - o.at!.x, p.at.y - o.at!.y) < (wide ? APART : FILE) * (this.room(o.u) > 0 ? RIDERS : 1))) v = 0;
      this.gaits.set(o.u.id, v);
    }
    if (waits) m.waited += dt;
    return true;
  }
}
