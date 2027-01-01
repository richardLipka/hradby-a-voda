import { takes } from '../posts';
import type { UnitRule } from '../rules';
import { type At, type Battlefield, type Fighter, type Soldier } from './field';
import { type Formation, FORMATIONS, type Part, partOf, PARTS, type Slot, slots } from './formation';
import type { Squads, Station } from './squads';

/** Pluky: větší celky z vojáků všech druhů, které drží formaci přes víc čtverců a poslouchají najednou. */
export const TROOP = 81;
/** Kolik pluků se vejde do lišty. */
export const TROOPS = 12;
/** Míra agrese: na jak blízkého soupeře kdo sám vyrazí, jak daleko se smí vzdálit od svého místa, než se vrátí, a na jakou vzdálenost střílejí střelci (0 = kam dostřelí). */
export interface Zeal { reach: number; stray: number; fire: number }
/** Meze posuvníků; stray na konci znamená bez omezení. */
export const ZEAL = { reach: 12, stray: 30, fire: 14 } as const;
export const MOODS = {
  drzet: ['Držet', 'Ani se nehnou, bijí se jen s tím, kdo přijde až k nim.', { reach: 0, stray: 0 }],
  opatrne: ['Opatrně', 'Vyrazí jen na blízkého a brzy se vrátí do tvaru.', { reach: 2.5, stray: 6 }],
  bojovne: ['Bojovně', 'Vyrazí soupeři naproti, ale na své místo se vracejí.', { reach: 6, stray: 12 }],
  bezhlave: ['Bez ohledu', 'Ženou se za každým, koho uvidí, a tvar nedrží.', { reach: 9, stray: 30 }],
} as const satisfies Record<string, readonly [string, string, Omit<Zeal, 'fire'>]>;
const calm = (): Zeal => ({ ...MOODS.opatrne[2], fire: 0 });
const between = (v: unknown, most: number, now: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, Math.round(v * 2) / 2)) : now);
/** Upraví míru agrese; co chybí nebo nedává smysl, zůstane. */
export const tuneZeal = (z: Zeal, o: Partial<Zeal>): Zeal => ({ reach: between(o.reach, ZEAL.reach, z.reach), stray: between(o.stray, ZEAL.stray, z.stray), fire: between(o.fire, ZEAL.fire, z.fire) });
/** Skupina, která jde ve srovnaném kroku: kolik uzlů a jakou část nejdelší cesty má kdo před sebou. */
interface Party { ids: Map<number, { steps: number; share: number }>; run: number; waited: number }
export interface Troop {
  /** Číslo v liště. */ id: number; members: number[]; shape: Formation; depth: number;
  facing: number | null;
  /** Míra agrese. */ zeal: Zeal;
  /** Kam byl poslán; po boji se tam zase srovná. Bez něj kolem svého středu. */ anchor?: number;
  /** Střed kruhu, od kterého se dívají ven. */ mid?: readonly [number, number];
  /** Kdo dostal vlastní rozkaz a do formace se vrátí až s dalším rozkazem pluku. */ out: Set<number>;
  march?: Party;
  /** Další části přesunu: po srovnání vyrazí, po příchodu se otočí. */
  legs?: { goal: number; facing: number }[]; time?: number; /** Cíl právě prováděné části. */ mark?: number;
  /** Jde ve formaci na soupeře; goal = kam, next = kdy se zase podívá, kde soupeř je. */
  attack?: { foe: number; goal: number; next: number; ridden: boolean };
}
/** Nájezd: jezdci se srovnají a pak vyrazí naráz. */
interface Charge { ids: number[]; goal: number; facing: number; foe: number | undefined; shape: Formation; go: boolean; time: number; march: Party }
/** Údaje pluku v souboru; celé je má jen první z něj, ostatní jen číslo. */
export type TroopNote = [id: number, shape?: Formation, depth?: number, facing?: number | null, /** Ve starších souborech jen to, jestli drží tvar. */ zeal?: boolean | [reach: number, stray: number, fire: number]];

/** Jak daleko od soupeře se formace rozpustí do boje, zvlášť jízda. */
const [CLASH, RIDEOUT] = [2.6, 5];
/** Od jaké vzdálenosti a jakého natočení se formace nejdřív srovná do směru pochodu. */
const [LONG, TURN] = [4, Math.PI / 6];
/** Jak dlouho se nejvýš srovnávají, než vyrazí. */
const DRESS = 6;
/** O kolik dál než na cíl míří nájezd. */
const OVERRUN = 1;
/** Blíž než takhle k sobě nejdou v poli a v úzkém místě. */
const [APART, FILE] = [0.13, 0.17];
const gap = (a: At, b: At): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Úhel mezi dvěma směry. */
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);

export class Troops<U extends Fighter> {
  readonly all = new Map<number, Troop>();
  private readonly of = new Map<number, Troop>();
  private charges: Charge[] = [];
  private gaits = new Map<number, number>();
  run = 1; gap = 3; patience = 10;

  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly rule: (u: Fighter) => UnitRule, private readonly squads: Squads<U>) {}

  troop(id: number): Troop | undefined { return this.of.get(id); }
  clear(): void { this.all.clear(); this.of.clear(); this.charges = []; this.gaits.clear(); }
  /** Patří k pluku a drží se ho? */
  held(id: number): Troop | undefined { const t = this.of.get(id); return t && !t.out.has(id) ? t : undefined; }
  /** Nejmenší volné číslo, null = lišta je plná. */
  free(): number | null { for (let i = 1; i <= TROOPS; i++) if (!this.all.has(i)) return i; return null; }
  form(ids: readonly number[], id: number): Troop {
    for (const m of ids) this.leave(m);
    const t: Troop = { id, members: [...ids], shape: 'rada', depth: 2, facing: null, zeal: calm(), out: new Set() };
    this.all.set(id, t);
    for (const m of ids) this.of.set(m, t);
    return t;
  }
  leave(id: number): void {
    const t = this.of.get(id);
    if (!t) return;
    this.of.delete(id);
    t.out.delete(id);
    t.march?.ids.delete(id);
    t.members = t.members.filter((m) => m !== id);
    if (t.members.length < 2) this.disband(t);
  }
  disband(t: Troop): void { for (const m of t.members) this.of.delete(m); this.all.delete(t.id); }
  /** Ze souboru. */
  join(id: number, [n, shape, depth, facing, zeal]: TroopNote): void {
    if (!Number.isInteger(n) || n < 1 || n > TROOPS) return;
    let t = this.all.get(n);
    if (!t) this.all.set(n, t = { id: n, members: [], shape: 'rada', depth: 2, facing: null, zeal: calm(), out: new Set() });
    if (t.members.length >= TROOP || this.of.has(id)) return;
    t.members.push(id);
    this.of.set(id, t);
    if (shape === undefined || !Object.hasOwn(FORMATIONS, shape)) return;
    t.shape = shape;
    t.depth = Number.isInteger(depth) ? Math.min(4, Math.max(1, depth!)) : 2;
    t.facing = typeof facing === 'number' && Number.isFinite(facing) ? (facing * Math.PI) / 180 : null;
    t.zeal = Array.isArray(zeal) ? tuneZeal(calm(), { reach: zeal[0], stray: zeal[1], fire: zeal[2] }) : zeal === false ? { ...MOODS.bezhlave[2], fire: 0 } : calm();
  }
  note(id: number): TroopNote | null {
    const t = this.of.get(id);
    return !t ? null : t.members[0] === id ? [t.id, t.shape, t.depth, t.facing === null ? null : Math.round((t.facing * 180) / Math.PI), [t.zeal.reach, t.zeal.stray, t.zeal.fire]] : [t.id];
  }
  /** Kdo z mapy zmizel nebo přešel jinam, odejde i z pluku. */
  prune(here: ReadonlyMap<number, U>): void {
    for (const t of [...this.all.values()]) {
      const sides = new Map(t.members.flatMap((m) => { const u = here.get(m); return u ? [[m, this.soldier(u).side] as const] : []; }));
      const count = (s: number): number => [...sides.values()].filter((o) => o === s).length;
      const main = [...new Set(sides.values())].sort((a, b) => count(b) - count(a))[0];
      for (const m of t.members) if (sides.get(m) !== main || main === undefined) this.leave(m);
      if (t.members.length < 2 && this.all.get(t.id) === t) this.disband(t);
    }
    if (this.charges.length > 0) { for (const c of this.charges) c.ids = c.ids.filter((id) => here.has(id)); this.charges = this.charges.filter((c) => c.ids.length > 0); }
  }
  /** Kam se má voják dívat: v kruhu ven, jinak s ostatními; undefined = není v pluku. */
  facing(u: U): number | null | undefined {
    const t = this.held(u.id);
    if (!t) return undefined;
    if (t.shape === 'kruh' && t.mid) { const a = this.field.at(u); if (a) return Math.atan2(a.y - t.mid[1], a.x - t.mid[0]); }
    return t.facing;
  }
  /** Jak daleko smí voják sám vyrazit; null = kam dohlédne. */
  leash(id: number): Zeal | null { return this.held(id)?.zeal ?? null; }

  // ---------------------------------------------------------------- rozestavení

  /** Kam se kdo postaví kolem uzlu goal; číslo je pořadí v us. */
  private stations(us: readonly U[], goal: number, facing: number, shape: Formation, depth: number, mid: At = this.field.middle(goal)): { u: U; s: Station; lane: [number, number] }[] {
    const { field } = this;
    const part = new Map(us.map((u) => [u, partOf(this.rule(u))]));
    const count = Object.fromEntries(PARTS.map((p) => [p, us.filter((u) => part.get(u) === p).length])) as Record<Part, number>;
    const wanted = slots(count, shape, depth);
    const radius = Math.max(...wanted.map((s) => Math.hypot(s.f, s.r))) + 2;
    // Všechna volná místa v okolí, na která se od cíle dá dojít.
    const taken = this.squads.taken(new Set(us.map((u) => u.id)), this.soldier(us[0]!).side);
    const nodes = [goal];
    const seen = new Set(nodes);
    const seats: { node: number; seat: number | undefined; at: At; used: boolean }[] = [];
    const room = new Map<number, { left: number; ride: boolean }>();
    const rider = us.find((u) => this.rule(u).mounted);
    const h = field.middle(goal).h;
    for (const n of nodes) {
      const c = field.middle(n);
      const full = taken.get(n) ?? [];
      const l = field.seats(n);
      room.set(n, { left: (l ? l.length : 2) - full.length, ride: !rider || field.rides?.(rider, n) !== false });
      if (l) l.forEach((at, seat) => { if (!full.includes(seat)) seats.push({ node: n, seat, at, used: false }); });
      else for (let k = full.length; k < 2; k++) seats.push({ node: n, seat: undefined, at: c, used: false });
      for (const k of field.near(n)) if (!seen.has(k)) { const a = field.middle(k); if (Math.hypot(a.x - mid.x, a.y - mid.y) <= radius) { seen.add(k); nodes.push(k); } }
    }
    const [fx, fy] = [Math.cos(facing), Math.sin(facing)];
    const got: { s: Station; slot: Slot; room: number }[] = [];
    for (const slot of wanted) {
      const [x, y] = [mid.x + fx * slot.f - fy * slot.r, mid.y + fy * slot.f + fx * slot.r];
      const ride = slot.part === 'rider' || slot.part === 'archer';
      const wide = ride ? 0.44 : 0;
      const need = takes({ mounted: ride });
      let best: (typeof seats)[number] | null = null;
      let least = Infinity;
      for (const s of seats) {
        if (s.used) continue;
        const d = Math.hypot(s.at.x - x, s.at.y - y) + 0.6 * Math.abs(s.at.h - h);
        if (d >= least) continue;
        const r = room.get(s.node)!;
        if (r.left < need || (ride && !r.ride)) continue;
        if (s.seat !== undefined && got.some((o) => (wide > 0 || o.room > 0) && gap(o.s.at, s.at) < Math.max(wide, o.room))) continue;
        least = d; best = s;
      }
      if (!best) continue;
      best.used = true;
      room.get(best.node)!.left -= need;
      got.push({ s: { node: best.node, seat: best.seat, at: best.at }, slot, room: wide });
    }
    // Každý druh si svá místa rozdělí tak, aby se cesty nekřížily.
    return PARTS.flatMap((p) => this.squads.match(us.filter((u) => part.get(u) === p), got.filter((g) => g.slot.part === p).map((g) => g.s)).map(([u, s]) => {
      const c = field.middle(s.node);
      const [dx, dy] = [s.at.x - c.x, s.at.y - c.y];
      // Posun uvnitř čtverce, který si drží i za pochodu, aby řady zůstaly řadami.
      return { u, s, lane: [dx * fx + dy * fy, dy * fx - dx * fy] as [number, number] };
    }));
  }
  private readonly lanes = new Map<number, [number, number]>();
  plan(us: readonly U[], goal: number, facing: number, shape: Formation, depth: number): Station[] { return us.length === 0 ? [] : this.stations(us, goal, facing, shape, depth).map((o) => o.s); }

  /** Rozešle lidi na místa nejkratší cestou každého; null = nikdo nedojde. */
  private send(us: readonly U[], places: readonly { u: U; s: Station; lane: [number, number] }[], run: number): { party: Party; lost: number } | null {
    const { field } = this;
    const paths = new Map<string, number[] | null>();
    // Kdo nedojde k jednomu místu formace, nedojde k žádnému.
    const cut = new Set<string>();
    const gone: { u: U; path: number[]; len: number }[] = [];
    let lost = us.length - places.length;
    for (const { u, s, lane } of places) {
      const from = field.node(u);
      const start = `${from},${u.kind}`;
      const key = `${start},${s.node}`;
      if (!paths.has(key)) paths.set(key, cut.has(start) ? null : field.route(u, (n) => n === s.node, s.node));
      const path = paths.get(key);
      if (!path) { cut.add(start); lost++; continue; }
      const line = [field.at(u) ?? field.middle(from), ...path.map((n) => field.middle(n))];
      gone.push({ u, path, len: sum(line.slice(1).map((a, i) => gap(a, line[i]!))) });
      this.lanes.set(u.id, lane);
      field.send(u, [...path], s.seat);
    }
    if (gone.length === 0) return null;
    const far = Math.max(0.01, ...gone.map((g) => g.len));
    return { lost, party: { run, waited: 0, ids: new Map(gone.map((g) => [g.u.id, { steps: Math.max(1, g.path.length), share: g.len / far }])) } };
  }
  private centre(us: readonly U[]): At {
    const l = us.map((u) => this.field.at(u) ?? this.field.middle(this.field.node(u)));
    return { x: sum(l.map((a) => a.x)) / l.length, y: sum(l.map((a) => a.y)) / l.length, h: sum(l.map((a) => a.h)) / l.length };
  }
  /** Uzel, na kterém stojí ten, kdo je středu nejblíž. */
  private heart(us: readonly U[]): number {
    const c = this.centre(us);
    return this.field.node([...us].sort((a, b) => gap(this.field.at(a) ?? c, c) - gap(this.field.at(b) ?? c, c) || a.id - b.id)[0]!);
  }
  /** Pošle pluk nebo jen větší výběr ve formaci k uzlu. */
  march(us: readonly U[], goal: number, facing: number | null, run: boolean, t?: Troop): string | null {
    const c = this.centre(us);
    const g = this.field.middle(goal);
    // Krátký přesun čelo neotočí.
    const way = facing ?? (t && t.facing !== null && gap(c, g) < 1.5 ? t.facing : gap(c, g) < 0.2 ? 0 : Math.atan2(g.y - c.y, g.x - c.x));
    this.forget(us.map((u) => u.id));
    const ahead = Math.atan2(g.y - c.y, g.x - c.x);
    // Delší cesta má tři části: srovnat se do směru pochodu, dojít a teprve tam se otočit. Na útěku na to není čas.
    if (t && !run && gap(c, g) > LONG && this.field.route(us[0]!, (n) => n === goal, goal)) {
      const legs = [...(apart(way, ahead) > TURN ? [{ goal, facing: ahead }] : []), { goal, facing: way }];
      const first = legs[0]!;
      if (t.facing === null || apart(t.facing, first.facing) > TURN || this.ragged(us, t)) legs.unshift({ goal: this.heart(us), facing: first.facing });
      const why = this.leg(us, legs.shift()!, t);
      if (legs.length > 0) t.legs = legs;
      t.anchor = goal; t.out.clear();
      return why;
    }
    return this.leg(us, { goal, facing: way }, t, run);
  }
  /** Stojí pluk jinak, než jeho formace má? Stačí porovnat, jak daleko je kdo od středu. */
  private ragged(us: readonly U[], t: Troop): boolean {
    const c = this.centre(us);
    const wide = Math.max(...this.stations(us, this.heart(us), t.facing ?? 0, t.shape, t.depth).map((p) => gap(p.s.at, c)));
    return us.some((u) => gap(this.field.at(u) ?? c, c) > wide + 1);
  }
  private leg(us: readonly U[], { goal, facing: way }: { goal: number; facing: number }, t?: Troop, run = false): string | null {
    const g = this.field.middle(goal);
    const places = this.stations(us, goal, way, t?.shape ?? 'rada', t?.depth ?? 2);
    const sent = places.length > 0 ? this.send(us, places, run ? this.run : 1) : null;
    if (!sent) return 'Tam se nedá dojít.';
    if (t) { t.facing = way; t.anchor = t.mark = goal; t.march = sent.party; t.mid = [g.x, g.y]; t.time = 0; t.out.clear(); }
    for (const q of new Set(us.flatMap((u) => this.squads.squad(u.id) ?? []))) { q.facing = way; delete q.march; }
    return sent.lost > 0 ? `Do formace se nevejde nebo nedojde: ${sent.lost}.` : null;
  }
  /** Srovná pluk na místě. */
  reform(t: Troop, here: readonly U[]): string | null {
    const us = here.filter((u) => this.field.stand(u));
    return us.length === 0 ? null : this.march(us, t.anchor ?? this.heart(us), t.facing, false, t);
  }
  /** Kdo dostal jiný rozkaz, z nájezdu i z útoku vypadne. */
  forget(ids: readonly number[]): void {
    for (const c of this.charges) { c.ids = c.ids.filter((id) => !ids.includes(id)); for (const id of ids) c.march.ids.delete(id); }
    this.charges = this.charges.filter((c) => c.ids.length > 0);
    for (const id of ids) { const t = this.of.get(id); if (t) { t.march?.ids.delete(id); delete t.attack; delete t.legs; } }
  }
  /** Část pluku dostala vlastní rozkaz. */
  detach(ids: readonly number[]): void { this.forget(ids); for (const id of ids) this.of.get(id)?.out.add(id); }

  // ---------------------------------------------------------------- útok a nájezd

  attack(t: Troop, us: readonly U[], foe: U): string | null {
    const goal = this.field.node(foe);
    const why = this.march(us, goal, null, false, t);
    if (t.march?.ids.size) { t.attack = { foe: foe.id, goal, next: 1, ridden: false }; delete t.anchor; }
    return why;
  }
  /** Srovná jezdce čelem k cíli a pak je naráz vypustí. */
  charge(riders: readonly U[], goal: number, foe: U | undefined, shape: Formation): string | null {
    // Za zavřenou hradbou se nikdo nerozjede.
    if (!this.field.route(riders[0]!, (n) => n === goal, goal)) return 'Tam se nedá dojet.';
    const c = this.centre(riders);
    const g = this.field.middle(goal);
    const facing = gap(c, g) < 0.2 ? 0 : Math.atan2(g.y - c.y, g.x - c.x);
    this.forget(riders.map((u) => u.id));
    const places = this.stations(riders, this.heart(riders), facing, shape, 2);
    const sent = places.length > 0 && gap(c, g) > 2.5 ? this.send(riders, places, 1) : null;
    const charge: Charge = { ids: riders.map((u) => u.id), goal, facing, foe: foe?.id, shape, go: false, time: 0, march: sent?.party ?? { ids: new Map(), run: 1, waited: 0 } };
    this.charges.push(charge);
    if (sent) return null;
    return this.launch(charge, riders) ? gap(c, g) < 2 ? 'Na pořádný nájezd je to moc blízko.' : null : 'Tam se nedá dojet.';
  }
  private launch(c: Charge, us: readonly U[]): boolean {
    c.go = true;
    const foe = c.foe === undefined ? undefined : this.field.people().find((u) => u.id === c.foe);
    if (foe) { c.goal = this.field.node(foe); const [a, b] = [this.centre(us), this.field.at(foe)]; if (b) c.facing = Math.atan2(b.y - a.y, b.x - a.x); }
    const g = this.field.middle(c.goal);
    const mid = { x: g.x + Math.cos(c.facing) * OVERRUN, y: g.y + Math.sin(c.facing) * OVERRUN, h: g.h };
    const sent = this.send(us, this.stations(us, c.goal, c.facing, c.shape, 2, mid), Math.min(...us.map((u) => this.rule(u).charge?.gallop ?? 1)));
    if (!sent) return false;
    c.march = sent.party;
    for (const u of us) { const s = this.soldier(u); s.drive = s.strayed = true; if (foe) s.target = foe.id; }
    return true;
  }

  // ---------------------------------------------------------------- krok

  lane(u: Fighter): readonly [number, number] | null { return this.walks(u.id) ? this.lanes.get(u.id) ?? null : null; }
  private walks(id: number): boolean { return this.of.get(id)?.march?.ids.has(id) === true || this.charges.some((c) => c.march.ids.has(id)); }
  /** Násobek vlastní rychlosti; undefined = nejde s plukem. */
  gait(u: Fighter): number | undefined { return this.gaits.get(u.id); }

  step(dt: number, here: ReadonlyMap<number, U>, done: (u: U) => void): void {
    this.gaits.clear();
    for (const t of this.all.values()) {
      if (t.attack) this.approach(t, t.attack, dt, here);
      const going = t.march ? this.pacing(t.march, dt, here) : false;
      t.time = (t.time ?? 0) + dt;
      if (t.legs) {
        // První část je jen srovnání na místě, to na opozdilce dlouho nečeká.
        const us = t.members.flatMap((id) => (t.out.has(id) ? [] : here.get(id) ?? []));
        if (us.length > 0 && ((!going && (us.every((u) => this.soldier(u).still > 0.3) || t.time > DRESS)) || (t.legs[0]!.goal !== t.mark && t.time > DRESS))) {
          const [next, ...rest] = t.legs;
          delete t.legs;
          const anchor = t.anchor;
          this.leg(us, next!, t);
          if (rest.length > 0) t.legs = rest;
          if (anchor !== undefined) t.anchor = anchor;
        }
        continue;
      }
      if (!t.march || going) continue;
      if (t.march.run > 1) for (const id of t.march.ids.keys()) { const u = here.get(id); if (u) done(u); }
      delete t.march;
    }
    for (const c of [...this.charges]) {
      c.time += dt;
      const moving = this.pacing(c.march, dt, here);
      if (c.go) { if (!moving) this.charges.splice(this.charges.indexOf(c), 1); continue; }
      const us = c.ids.flatMap((id) => here.get(id) ?? []);
      const ready = !moving && us.every((u) => this.soldier(u).still > 0.4);
      if ((ready || c.time > DRESS) && !this.launch(c, us)) this.charges.splice(this.charges.indexOf(c), 1);
    }
  }
  /** Formace jde na soupeře; blízko něj se pustí do boje, střelci zůstanou stát za ostatními. */
  private approach(t: Troop, a: NonNullable<Troop['attack']>, dt: number, here: ReadonlyMap<number, U>): void {
    const foe = here.get(a.foe);
    const us = t.members.flatMap((id) => (t.out.has(id) ? [] : here.get(id) ?? []));
    if (!foe || us.length === 0) { delete t.attack; return; }
    const foes = [...(this.of.get(a.foe)?.members ?? this.squads.squad(a.foe)?.members ?? [a.foe])].flatMap((id) => { const u = here.get(id); const p = u && this.field.at(u); return p ? [p] : []; });
    const near = Math.min(Infinity, ...us.flatMap((u) => { const p = this.field.at(u); return p ? foes.map((f) => gap(p, f)) : []; }));
    const loose = (u: U): void => { const s = this.soldier(u); s.target = a.foe; s.own = s.strayed = true; s.next = 0; const at = this.field.at(u); if (at) s.home = { at, node: this.field.node(u) }; delete s.back; t.march?.ids.delete(u.id); };
    if (!a.ridden && near < RIDEOUT) { a.ridden = true; us.filter((u) => this.rule(u).charge).forEach(loose); }
    if (near < CLASH || (!t.march?.ids.size && !t.legs)) {
      for (const u of us) if (this.rule(u).shot) { this.field.send(u, [], undefined); this.soldier(u).target = a.foe; } else if (!this.rule(u).charge) loose(u);
      delete t.attack; delete t.march; delete t.legs;
      return;
    }
    a.next -= dt;
    if (a.next > 0) return;
    a.next = 1.5;
    // Soupeř mezitím poodešel: formace změní směr.
    if (gap(this.field.middle(this.field.node(foe)), this.field.middle(a.goal)) > 2) { const { ridden } = a; const left = us.filter((u) => !ridden || !this.rule(u).charge); if (left.length > 0) this.attack(t, left, foe); if (t.attack) t.attack.ridden = ridden; }
  }
  /** Srovnaný krok: kdo má kratší cestu, jde pomaleji, aby došli všichni naráz. false = nikdo už nejde. */
  private pacing(m: Party, dt: number, here: ReadonlyMap<number, U>): boolean {
    const { field } = this;
    const go = [...m.ids].flatMap(([id, p]) => { const u = here.get(id); const left = u && !this.soldier(u).own ? field.left(u) : 0; return left > 0 ? [{ u: u!, left, p, part: Math.min(1, left / p.steps), at: field.at(u!), ride: this.rule(u!).mounted === true }] : []; });
    if (go.length === 0) return false;
    const slow = Math.min(...go.map((o) => this.squads.speed(o.u)));
    const mean = sum(go.map((o) => o.part)) / go.length;
    const most = Math.max(...go.map((o) => o.part));
    const long = Math.max(...go.map((o) => o.p.steps));
    let waits = false;
    for (const o of go) {
      const own = this.squads.speed(o.u);
      // Kdo zaostal, přidá; kdo předběhl, zpomalí.
      let v = (slow * m.run * Math.max(0.35, o.p.share) * Math.min(1.35, Math.max(0.6, 1 + 2 * (o.part - mean)))) / own;
      if (m.waited < this.patience && (most - o.part) * long > this.gap + 1) { v = 0; waits = true; }
      else if (o.at && go.some((p) => p !== o && p.at && (p.left < o.left || (p.left === o.left && p.u.id < o.u.id)) && gap(p.at, o.at!) < (o.ride && p.ride ? 2.4 : 1) * (field.wide(o.u) ? APART : FILE))) v *= field.wide(o.u) ? 0.3 : 0;
      this.gaits.set(o.u.id, Math.min(v, m.run > 1 ? m.run : 1));
    }
    if (waits) m.waited += dt;
    return true;
  }
}
