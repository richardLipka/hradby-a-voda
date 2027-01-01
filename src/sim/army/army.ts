import type { RankRule, Rules } from '../rules';
import { Battle } from './battle';
import { type Battlefield, type Fighter, FLAME, has, HOLD_FIRE, LINE, recruit, type Soldier, STAY } from './field';
import { type Holding, holders } from './holders';
import { clear, reach } from './shooting';
import { type Formation, FORMATIONS, partOf } from './formation';
import { type Shape, SHAPES, SQUAD, type Squad, Squads, type Station } from './squads';
import { TROOP, type Troop, type TroopNote, TROOPS, Troops } from './troops';

export type { Battlefield, Fighter } from './field';
/**
 * Společná správa jednotek pro rovnou mapu i křivou síť: strany, životy a úrovně, oddíly, střelba, boj zblízka a kdo drží kterou budovu.
 * Chůzi si dělá každá mapa sama; na všechno ostatní se modul ptá přes Battlefield.
 */

/** Údaje jedné postavy v souboru; co je obvyklé (první strana, plné životy, nováček), se neukládá. */
export interface SoldierNote { side?: number; hp?: number; rank?: number; xp?: number; /** Rozkazy, viz field.ts. */ orders?: number; /** Číslo oddílu, tvar a kam se dívá ve stupních. */ squad?: [id: number, shape: Shape, facing: number | null]; /** Pluk, viz troops.ts. */ troop?: TroopNote }
/** Blok v uložené hře. Nejstarší měl u postavy jen stranu a životy. */
export type ArmySave = ([id: number, note: SoldierNote] | [id: number, side: number, hp: number])[];
/** Co s kým udělat; stejné rozkazy znají obě mapy. */
export type Order =
  | { do: 'form' | 'disband' | 'split' | 'salvo' }
  | { do: 'shape'; shape: Shape }
  | { do: 'fire'; free: boolean }
  | { do: 'stay' | 'flame' | 'line'; on: boolean }
  | { do: 'target'; unit: number }
  | { do: 'promote'; free: boolean }
  /** Pluk: sestavit, rozpustit, formace, počet řad, držet tvar. */
  | { do: 'enroll' | 'dismantle' }
  | { do: 'formation'; formation: Formation }
  | { do: 'depth'; depth: number }
  | { do: 'tight'; on: boolean }
  /** Otočit čelo o úhel ve stupních, nebo k nejbližšímu soupeři. */
  | { do: 'turn'; by: number | 'foe' }
  | { do: 'halt' }
  /** Nájezd jezdců na soupeře. */
  | { do: 'charge'; unit: number };
/** Pokladna mapy při povyšování: vrátí false, když na to není. */
export type Purse = (cost: Record<string, number>) => boolean;

/** Hláška, když má jezdec na hradbu, na střechu nebo do domu. */
export const NO_RIDE = 'Jezdci na hradbu, na střechu ani do domu nesmějí.';

export class Army<U extends Fighter = Fighter> {
  private readonly soldiers = new Map<number, Soldier>();
  /** Kdo padl; krok zpět vrací stavby, ne bitvu, a proto ho neoživí. */
  private readonly dead = new Set<number>();
  readonly squads: Squads<U>;
  readonly troops: Troops<U>;
  readonly battle: Battle<U>;

  constructor(private readonly field: Battlefield<U>, private readonly rules: () => Pick<Rules, 'units' | 'combat'>) {
    this.squads = new Squads(field, (u) => this.of(u));
    this.troops = new Troops(field, (u) => this.of(u), (u) => this.rules().units[u.kind]!, this.squads);
    this.battle = new Battle(field, rules, (u) => this.of(u), this.squads, (u, n) => this.hurt(u, n));
    this.battle.front = (u) => this.front(u);
    this.battle.leash = (id) => this.troops.leash(id);
    this.squads.room = (u) => this.rules().units[u.kind]!.room ?? 0;
    this.squads.speed = (u) => this.speed(u) * this.limp(u);
  }

  /** Kam se má postava dívat: podle pluku, jinak podle oddílu; null = kam chce. */
  private front(u: U): number | null { const f = this.troops.facing(u); return f === undefined ? this.squads.squad(u.id)?.facing ?? null : f; }
  /** Kde na širokém místě jde: posun podél cesty a napříč; null = středem. */
  lane(u: Fighter): readonly [number, number] | null { return this.of(u).own ? this.squads.lane(u) : this.troops.lane(u) ?? this.squads.lane(u); }

  private ranks(u: Fighter): readonly RankRule[] { return this.rules().units[u.kind]!.ranks ?? []; }
  /** Pravidla současné úrovně; null = postava úrovně nemá. */
  rankRule(u: Fighter): RankRule | null { return this.battle.rank(u); }
  /** Čtverců za sekundu na své úrovni, bez zranění a pochodu. */
  speed(u: Fighter): number { return this.rankRule(u)?.speed ?? this.rules().units[u.kind]!.speed; }
  /** Změní pravidla postav; kdo je na mapě, má po změně stejný podíl životů jako před ní. */
  refit(change: () => void): void {
    const was = this.field.people().map((u) => [u, this.health(u)] as const);
    change();
    for (const [u, part] of was) this.of(u).hp = part * this.maxHp(u);
  }
  maxHp(u: Fighter): number { return this.ranks(u)[(this.soldiers.get(u.id)?.rank ?? 1) - 1]?.hp ?? this.rules().units[u.kind]!.hp; }
  private of(u: Fighter): Soldier {
    let s = this.soldiers.get(u.id);
    if (!s) this.soldiers.set(u.id, s = recruit(0, this.ranks(u)[0]?.hp ?? this.rules().units[u.kind]!.hp));
    return s;
  }
  soldier(u: Fighter): Readonly<Soldier> { return this.of(u); }
  /** Zařadí postavu; neznámá strana nebo nesmyslná čísla ze souboru se nahradí obvyklými. */
  enlist(u: Fighter, note: SoldierNote = {}): void {
    const { side, hp, rank, xp, orders, squad, troop } = note;
    const s = recruit(this.knows(side) ? side : 0, 1);
    this.soldiers.set(u.id, s);
    s.rank = Number.isInteger(rank) ? Math.min(Math.max(1, rank!), Math.max(1, this.ranks(u).length)) : 1;
    s.xp = Math.max(this.ranks(u)[s.rank - 1]?.xp ?? 0, typeof xp === 'number' && Number.isFinite(xp) ? xp : 0);
    s.orders = Number.isInteger(orders) ? orders! & (HOLD_FIRE | STAY | FLAME | LINE) : 0;
    const max = this.maxHp(u);
    s.hp = typeof hp === 'number' && hp > 0 && hp < max ? hp : max;
    if (Array.isArray(squad) && Number.isInteger(squad[0]) && Object.hasOwn(SHAPES, squad[1]) && this.fights(u)) this.squads.join(u.id, squad[0], squad[1], typeof squad[2] === 'number' ? (squad[2] * Math.PI) / 180 : null);
    if (Array.isArray(troop) && this.fights(u)) this.troops.join(u.id, troop);
  }
  private knows(side: unknown): side is number { return Number.isInteger(side) && this.rules().combat.sides[side as number] !== undefined; }
  /** Voják: smí do oddílu, útočí na povel a povyšuje se. */
  fights(u: Fighter): boolean { return this.ranks(u).length > 0; }
  mounted(u: Fighter): boolean { return this.rules().units[u.kind]!.mounted === true; }
  shoots(u: Fighter): boolean { return this.rules().units[u.kind]!.shot !== undefined; }

  side(u: Fighter): number { return this.of(u).side; }
  hp(u: Fighter): number { return this.of(u).hp; }
  rank(u: Fighter): number { return this.of(u).rank; }
  /** Podíl zbývajících životů od 0 do 1. */
  health(u: Fighter): number { return this.of(u).hp / this.maxHp(u); }
  /** Změna strany; kdo přejde sám, odejde v nejbližším kroku z oddílu. */
  setSide(u: Fighter, side: number): void { if (this.knows(side)) this.of(u).side = side; }
  private limp(u: Fighter): number { const { below, pace } = this.rules().combat.wounded; return this.health(u) < below ? pace : 1; }
  /** Jak rychle postava jde: těžce zraněná pomaleji, v oddílu podle ostatních; 0 = čeká. */
  pace(u: Fighter): number { const s = this.of(u); return this.limp(u) * (s.own ? s.rush ?? 1 : this.troops.gait(u) ?? this.squads.gait(u)); }

  /** Zraní postavu; true = padla. Z mapy ji odebere svět v nejbližším kroku. */
  hurt(u: Fighter, amount: number): boolean {
    const s = this.of(u);
    s.hp = Math.max(0, s.hp - Math.max(0, amount));
    if (s.hp === 0) this.dead.add(u.id);
    return s.hp === 0;
  }
  /** Převezme padlé z předchůdce, když se svět skládá znovu. */
  succeed(before: Army<U>): void { for (const id of before.dead) this.dead.add(id); }
  fallen(id: number): boolean { return this.dead.has(id); }
  /** Bojuje uvnitř domu, takže není vidět. */
  brawls(u: Fighter): boolean { return this.battle.brawlers.has(u.id); }
  /** Létají šípy nebo se bojuje, je třeba kreslit. */
  get active(): boolean { return this.battle.active; }

  /** Kdo drží kterou budovu. */
  holders(): Map<number, Holding> { return holders(this.field.people(), (u) => this.field.place(u), (u) => this.side(u)); }

  /** Jeden krok: pochod, boj, léčení. true = někdo padl a svět ho má z mapy odebrat. */
  step(dt: number): boolean {
    const { march, healing } = this.rules().combat;
    const here = new Map<number, U>();
    for (const u of this.field.people()) if (!this.dead.has(u.id)) here.set(u.id, u);
    // Propuštěný se zapomene; když ho krok zpět vrátí, zařadí se podle zápisu i do oddílu a pluku.
    if (this.soldiers.size > here.size) for (const id of [...this.soldiers.keys()]) if (!here.has(id)) this.soldiers.delete(id);
    this.squads.prune(here);
    this.troops.prune(here);
    [this.squads.run, this.squads.gap, this.squads.patience] = [march.run, march.gap, march.patience];
    [this.troops.run, this.troops.gap, this.troops.patience] = [march.run, march.gap, march.patience];
    const puffed = (u: U): void => { const s = this.of(u); s.wait = Math.max(s.wait, march.breath); };
    this.squads.step(dt, here, puffed);
    this.troops.step(dt, here, puffed);
    this.battle.step(dt);
    this.regroup(here);
    this.parade(here);
    let lost = false;
    const wounded: U[] = [];
    for (const u of this.field.people()) if (this.dead.has(u.id)) lost = true; else if (this.of(u).hp < this.maxHp(u)) wounded.push(u);
    if (wounded.length === 0) return lost;
    const held = this.holders();
    for (const u of wounded) {
      const place = this.field.place(u);
      if (!place?.house || this.brawls(u) || held.get(place.key)!.side !== this.side(u)) continue;
      const s = this.of(u);
      s.hp = Math.min(this.maxHp(u), s.hp + (healing.crafts[place.craft ?? ''] ?? healing.home) * dt);
    }
    return lost;
  }
  /** Po boji se oddíl, který se rozběhl za soupeřem, zase srovná kolem svého prvního. */
  private regroup(here: ReadonlyMap<number, U>): void {
    const settled = (us: readonly U[]): boolean => {
      if (!us.some((u) => this.of(u).strayed) || us.some((u) => this.of(u).alert > 0 || this.field.left(u) > 0)) return false;
      for (const u of us) delete this.of(u).strayed;
      return true;
    };
    for (const t of this.troops.all.values()) if (!t.attack && !t.legs) { const us = this.standing(t, here); if (settled(us)) this.troops.reform(t, us); }
    for (const q of this.squads.all.values()) if (!q.members.some((id) => this.troops.held(id)) && settled(q.members.flatMap((id) => here.get(id) ?? []))) this.reform(q);
  }
  /** Kdo z pluku se ho drží a dá se s ním hnout. */
  private standing(t: Troop, here?: ReadonlyMap<number, U>): U[] { return (here ? t.members.flatMap((id) => here.get(id) ?? []) : this.pickMen(t.members)).filter((u) => !t.out.has(u.id) && !this.brawls(u)); }
  /** Kdo stojí a nebojuje, dívá se, kam má oddíl určené. */
  private parade(here: ReadonlyMap<number, U>): void {
    for (const id of new Set([...this.troops.all.values(), ...this.squads.all.values()].flatMap((g) => g.members))) {
      const u = here.get(id);
      const s = u && this.of(u);
      if (!u || !s || s.alert > 0 || s.still < 0.3) continue;
      const way = this.front(u);
      const at = way === null ? null : this.field.stand(u);
      if (at && !this.field.seats(at.node)?.[at.seat ?? 0]?.look) this.field.face(u, Math.cos(way!), Math.sin(way!));
    }
  }

  // ---------------------------------------------------------------- velení

  squadOf(id: number): Squad | undefined { return this.squads.squad(id); }
  troopOf(id: number): Troop | undefined { return this.troops.troop(id); }
  /** S kým postava poslouchá: celý pluk, jinak oddíl, jinak jen ona. */
  mates(id: number): number[] { return [...(this.troopOf(id) ?? this.squadOf(id))?.members ?? [id]]; }
  /** Pluk, který je vybraný celý; jinak null. */
  wholeTroop(ids: readonly number[]): Troop | null { const t = this.troopOf(ids[0] ?? -1); return t && t.members.length === ids.length && ids.every((id) => t.members.includes(id)) ? t : null; }
  /** Proč z vybraných nejde udělat pluk; null = jde. */
  whyNoTroop(ids: readonly number[]): string | null {
    const us = this.pickMen(ids);
    if (us.length < 2) return 'Do pluku patří aspoň dva vojáci.';
    if (us.length > TROOP) return `V pluku jich může být nejvýš ${TROOP}.`;
    const plain = us.find((u) => !this.fights(u));
    if (plain) return `${this.rules().units[plain.kind]!.many} do pluku nepatří, jen vojáci.`;
    if (us.some((u) => this.side(u) !== this.side(us[0]!))) return 'V pluku musí být všichni ze stejné strany.';
    return this.slot(us) === null ? `Pluků může být nejvýš ${TROOPS}. Nejdřív některý rozpusť.` : null;
  }
  /** Číslo pro nový pluk; kdo se dává dohromady s celým starým, zdědí jeho číslo. */
  private slot(us: readonly U[]): number | null {
    const ids = new Set(us.map((u) => u.id));
    return [...this.troops.all.values()].filter((t) => t.members.every((m) => ids.has(m))).map((t) => t.id).sort((a, b) => a - b)[0] ?? this.troops.free();
  }
  private pickMen(ids: readonly number[]): U[] { return this.field.people().filter((u) => ids.includes(u.id) && !this.dead.has(u.id)); }
  /** Proč z vybraných nejde udělat oddíl; null = jde. */
  whyNot(ids: readonly number[]): string | null {
    const us = this.pickMen(ids);
    if (us.length < 2) return 'Do oddílu patří aspoň dva lidé.';
    if (us.length > SQUAD) return `V oddílu jich může být nejvýš ${SQUAD}.`;
    const plain = us.find((u) => !this.fights(u));
    if (plain) return `${this.rules().units[plain.kind]!.many} do oddílu nepatří, jen vojáci.`;
    if (us.some((u) => this.mounted(u) !== this.mounted(us[0]!))) return 'Jezdci a pěší do stejného oddílu nepatří.';
    return us.some((u) => this.side(u) !== this.side(us[0]!)) ? 'V oddílu musí být všichni ze stejné strany.' : null;
  }
  /** Provede rozkaz; vrátí hlášku, když nejde. */
  order(ids: readonly number[], o: Order, purse: Purse = () => true): string | null {
    const us = this.pickMen(ids);
    const squads = new Set(us.flatMap((u) => this.squads.squad(u.id) ?? []));
    const set = (bit: number, on: boolean): void => { for (const u of us) { const s = this.of(u); s.orders = on ? s.orders | bit : s.orders & ~bit; } };
    switch (o.do) {
      case 'form': { const why = this.whyNot(ids); if (!why) this.squads.form(us.map((u) => u.id)); return why; }
      case 'disband': for (const q of squads) this.squads.disband(q); return null;
      case 'split': for (const q of squads) this.squads.split(q); return null;
      case 'shape': {
        if (!Object.hasOwn(SHAPES, o.shape)) return null;
        // Kdo stojí, přerovná se na místě.
        for (const q of squads) { q.shape = o.shape; this.reform(q); }
        return null;
      }
      case 'fire': set(HOLD_FIRE, !o.free); for (const u of us) { const s = this.of(u); delete s.target; if (!o.free) { s.phase = 'load'; delete s.foe; } } return null;
      case 'stay': set(STAY, o.on); return null;
      case 'flame': set(FLAME, o.on); return null;
      case 'line': {
        const men = us.filter((u) => this.rules().units[u.kind]!.brace);
        if (men.length === 0) return 'Řadu kopí umějí postavit jen kopiníci.';
        for (const u of men) { const s = this.of(u); s.orders = o.on ? s.orders | LINE : s.orders & ~LINE; }
        const t = this.wholeTroop(ids);
        if (t) { if (!o.on) return null; t.facing ??= this.toFoe(men[0]!); return this.troops.reform(t, this.standing(t)); }
        // Oddíl se srovná do řady čelem k soupeři; kdo nikam nehledí, k nejbližšímu.
        if (o.on) for (const q of squads) { q.facing ??= this.toFoe(men[0]!); q.shape = 'rada'; this.reform(q); }
        return null;
      }
      case 'salvo': this.battle.salvo(us.map((u) => u.id)); return us.some((u) => this.battle.skilled(u, 'salva')) ? null : 'Salvu umí střelci od druhé úrovně.';
      case 'target': return this.target(us, o.unit);
      case 'enroll': {
        const why = this.whyNoTroop(ids);
        if (why) return why;
        const old = this.wholeTroop(ids) ?? this.troopOf(us[0]!.id);
        const t = this.troops.form(us.map((u) => u.id), this.slot(us)!);
        if (old) { t.shape = old.shape; t.depth = old.depth; t.facing = old.facing; t.tight = old.tight; } else { if (us.every((u) => partOf(this.rules().units[u.kind]!) === 'rider')) t.shape = 'klin'; t.facing = this.squadOf(us[0]!.id)?.facing ?? null; }
        t.facing ??= this.toFoe(us[0]!);
        return this.troops.reform(t, this.standing(t));
      }
      case 'dismantle': for (const t of this.troopsOf(us)) this.troops.disband(t); return null;
      case 'formation': if (Object.hasOwn(FORMATIONS, o.formation)) for (const t of this.troopsOf(us)) { t.shape = o.formation; return this.regroupNow(t); } return null;
      case 'depth': for (const t of this.troopsOf(us)) { t.depth = Math.min(4, Math.max(1, Math.round(o.depth))); return this.regroupNow(t); } return null;
      case 'tight': for (const t of this.troopsOf(us)) t.tight = o.on; return null;
      case 'turn': {
        const turn = (now: number | null, u: U): number => (o.by === 'foe' ? this.toFoe(u) : (now ?? 0) + (o.by * Math.PI) / 180);
        const t = this.wholeTroop(ids);
        if (t) { t.facing = turn(t.facing, us[0]!); return this.regroupNow(t); }
        for (const q of squads) { q.facing = turn(q.facing, us[0]!); this.reform(q); }
        return null;
      }
      case 'halt': {
        const t = this.wholeTroop(ids);
        if (t) { this.troops.forget(ids); delete t.march; delete t.anchor; } else this.troops.detach(ids);
        for (const q of squads) delete q.march;
        for (const u of us) { this.calm(u, true); if (this.field.left(u) > 0 && this.field.at(u)) this.field.send(u, [], undefined); }
        return null;
      }
      case 'charge': { const [foe] = this.pickMen([o.unit]); return foe ? this.charge(ids, this.field.node(foe), foe) : null; }
      case 'promote': {
        const why = us.map((u) => this.promote(u, o.free, purse));
        return why.some((w) => w === null) ? null : why[0] ?? null;
      }
    }
  }
  private troopsOf(us: readonly U[]): Set<Troop> { return new Set(us.flatMap((u) => this.troopOf(u.id) ?? [])); }
  /** Přerovná pluk hned; kdo zrovna někam jde, jde tam dál už v novém tvaru. */
  private regroupNow(t: Troop): string | null { const us = this.standing(t); if (us.some((u) => this.of(u).own) || t.attack) return null; return this.troops.reform(t, us); }
  /** Zapomene na rozdělaný boj, než vyrazí jinam. */
  private calm(u: U, all: boolean): void { const s = this.of(u); s.phase = 'load'; delete s.foe; delete s.salvo; delete s.own; delete s.wheel; delete s.strayed; delete s.prey; delete s.drive; if (all || !this.shoots(u)) delete s.target; }
  /** Nájezd jezdců z výběru na uzel nebo na soupeře; ostatní zůstanou, kde jsou. */
  charge(ids: readonly number[], goal: number, foe?: U): string | null {
    const us = this.pickMen(ids).filter((u) => this.rules().units[u.kind]!.charge && !this.brawls(u) && (!foe || this.side(u) !== this.side(foe)));
    if (us.length === 0) return 'Nájezd umí jen těžká a lehká jízda.';
    if (us.some((u) => this.field.rides?.(u, goal) === false)) return NO_RIDE;
    for (const u of us) this.calm(u, true);
    const t = this.wholeTroop(ids);
    if (!t) this.troops.detach(us.map((u) => u.id)); else { if (us.length === t.members.length) { delete t.anchor; delete t.march; } }
    for (const u of us) { const q = this.squadOf(u.id); if (q) delete q.march; }
    return this.troops.charge(us, goal, foe, t?.shape === 'klin' ? 'klin' : 'rada');
  }
  private toFoe(u: U): number {
    const a = this.field.at(u);
    const [near] = a ? this.field.people().flatMap((o) => { const p = this.side(o) === this.side(u) ? null : this.field.at(o); return p ? [{ d: Math.hypot(p.x - a.x, p.y - a.y), f: Math.atan2(p.y - a.y, p.x - a.x) }] : []; }).sort((p, q) => p.d - q.d) : [];
    return near?.f ?? Math.PI / 2;
  }
  private reform(q: Squad): void {
    const us = this.pickMen(q.members);
    if (us.some((u) => this.field.left(u) > 0 || !this.field.stand(u))) return;
    const [first] = us;
    if (first) this.squads.march(us, this.field.stand(first)!.node, q.facing, false);
  }
  /** Společný pochod oddílu nebo skupiny k uzlu. */
  march(ids: readonly number[], goal: number, facing: number | null = null, run = false): string | null {
    const us = this.pickMen(ids).filter((u) => !this.brawls(u));
    if (us.length > 0 && us.every((u) => this.field.rides?.(u, goal) === false)) return NO_RIDE;
    for (const u of us) { this.calm(u, run); if (run) this.of(u).alert = 0; }
    if (us.length === 0) return null;
    const t = this.wholeTroop(ids);
    if (t || us.length > SQUAD) return this.troops.march(us, goal, facing, run, t ?? undefined);
    this.troops.detach(us.map((u) => u.id));
    return this.squads.march(us, goal, facing, run);
  }
  /** Místa, kam by se oddíl postavil; kreslí se při tažení myší. */
  plan(ids: readonly number[], goal: number, facing: number): Station[] {
    const us = this.pickMen(ids);
    const t = this.wholeTroop(ids);
    if (t || us.length > SQUAD) return this.troops.plan(us, goal, facing, t?.shape ?? 'rada', t?.depth ?? 2);
    return this.squads.plan(us, goal, facing, this.squads.squad(ids[0] ?? -1)?.shape ?? 'ctverec');
  }
  /** Určí cíl. Kdo na něj nedostřelí a nemá držet místo, dojde tak blízko, aby dostřelil. */
  private target(us: readonly U[], id: number): string | null {
    const [foe] = this.pickMen([id]);
    if (!foe) return null;
    const men = us.filter((u) => this.side(u) !== this.side(foe));
    if (men.length === 0) return null;
    const goal = this.field.at(foe);
    if (!goal) return 'Cíl je uvnitř domu. Pošli tam oddíl dveřmi.';
    // Celý pluk jde na soupeře ve formaci; samotná jízda rovnou najede. Kam se formace nedostane, jde každý sám.
    const t = men.length === us.length ? this.wholeTroop(us.map((u) => u.id)) : null;
    if (t && men.some((u) => !this.shoots(u))) {
      if (men.every((u) => this.rules().units[u.kind]!.charge)) return this.charge(t.members, this.field.node(foe), foe);
      for (const u of men) this.calm(u, true);
      if (this.troops.attack(t, men.filter((u) => !this.brawls(u)), foe) !== 'Tam se nedá dojít.') return null;
    } else if (!t) this.troops.detach(men.map((u) => u.id));
    // Kdo bojuje zblízka, si k cíli dojde sám a drží se ho, i když uhýbá.
    const [brave, archers] = [men.filter((u) => this.fights(u) && !this.shoots(u)), men.filter((u) => this.shoots(u))];
    for (const u of brave) { const s = this.of(u); s.target = id; s.next = 0; delete s.wheel; if (this.field.left(u) > 0) s.own = true; }
    const [runner] = brave;
    const to = this.field.node(foe);
    const cut = runner && !this.field.route(runner, (n) => n === to, to) ? 'K cíli se odsud nedá dojít.' : null;
    if (archers.length === 0) return cut;
    const far = (u: U, a = this.field.at(u)): boolean => {
      const [rule, shot] = [this.rankRule(u), this.rules().units[u.kind]!.shot];
      return !a || !rule || !shot || Math.hypot(a.x - goal.x, a.y - goal.y) > reach(this.rules().combat, rule, a.h - goal.h) * 0.9 || !clear((x, y) => this.field.top(x, y), a, goal, shot.arc);
    };
    const apart = archers.filter((u) => far(u) && !has(this.of(u), STAY));
    // Pluk střelců se nerozdělí: jdou všichni, nebo nikdo.
    const go = t && apart.length >= archers.length / 2 ? [...archers] : apart;
    const aim = (): void => { for (const u of archers) this.of(u).target = id; };
    aim();
    if (go.length === 0 || go.length < archers.length / 2) return cut;
    const [lead] = go;
    const end = this.field.node(foe);
    const near = new Set([end, ...this.field.near(end)]);
    const path = this.field.route(lead!, (n) => near.has(n), end);
    if (!path) return 'K cíli se odsud nedá dostřelit ani dojít.';
    const stop = path.find((n) => !far(lead!, this.field.middle(n)));
    const why = this.march(go.map((u) => u.id), stop ?? path[path.length - 1] ?? this.field.node(lead!), null, false);
    aim();
    return why;
  }

  // ---------------------------------------------------------------- povyšování

  /** Má postava dost zkušeností na další úroveň? */
  ready(u: Fighter): boolean { const s = this.of(u); const next = this.ranks(u)[s.rank]; return next !== undefined && s.xp >= next.xp; }
  /** Proč postava povýšit nejde, null = jde. */
  whyNoRank(u: U, free: boolean): string | null {
    const s = this.of(u);
    const next = this.ranks(u)[s.rank];
    if (!next) return this.ranks(u).length > 0 ? 'Má nejvyšší úroveň.' : `${this.rules().units[u.kind]!.many} se nepovyšují.`;
    if (s.xp < next.xp) return `Potřebuje ještě ${Math.ceil(next.xp - s.xp)} zkušeností.`;
    const place = this.field.place(u);
    return free || (place?.house && this.holders().get(place.key)?.side === s.side) ? null : 'Výstroj se vyzvedává v domě, který drží vlastní strana.';
  }
  /** Cena další úrovně; v kovárně a u kováře je nižší. */
  rankCost(u: U): Record<string, number> {
    const smith = /^(kovarna|podkovar)$/.test(this.field.place(u)?.craft ?? '');
    return Object.fromEntries(Object.entries(this.ranks(u)[this.of(u).rank]?.cost ?? {}).map(([k, n]) => [k, Math.ceil(n * (smith ? this.rules().combat.skills.smith : 1))]));
  }
  private promote(u: U, free: boolean, purse: Purse): string | null {
    const why = this.whyNoRank(u, free);
    if (why) return why;
    if (!free && !purse(this.rankCost(u))) return 'Na výstroj není dost surovin.';
    const s = this.of(u);
    const before = this.maxHp(u);
    s.rank++;
    s.hp += this.maxHp(u) - before;
    return null;
  }
  skilled(u: Fighter, skill: string): boolean { return this.battle.skilled(u, skill); }

  // ---------------------------------------------------------------- ukládání

  note(u: Fighter): SoldierNote {
    const { side, hp, rank, xp, orders } = this.of(u);
    const q = this.squads.squad(u.id);
    const troop = this.troops.note(u.id);
    return {
      ...(side === 0 ? {} : { side }), ...(hp < this.maxHp(u) ? { hp } : {}), ...(rank > 1 ? { rank } : {}), ...(xp > (this.ranks(u)[rank - 1]?.xp ?? 0) ? { xp: Math.round(xp * 10) / 10 } : {}),
      ...(orders ? { orders } : {}), ...(q ? { squad: [q.id, q.shape, q.facing === null ? null : Math.round((q.facing * 180) / Math.PI)] } : {}), ...(troop ? { troop } : {}),
    };
  }
  save(): ArmySave { return this.field.people().map((u) => [u.id, this.note(u)]); }
  /** Uložená hra. Starší blok nemá: všichni patří první straně a jsou zdraví. */
  load(list: ArmySave = []): void {
    this.soldiers.clear();
    this.squads.clear();
    this.troops.clear();
    const known = new Map(list.map((e) => [e[0], asNote(e)]));
    for (const u of this.field.people()) this.enlist(u, known.get(u.id));
  }
  /** Krok zpět: vrátí se strany, ale kdo na mapě je, tomu zranění, zkušenosti i oddíl zůstanou. */
  restore(list: ArmySave): void {
    const here = new Map(this.field.people().map((u) => [u.id, u]));
    for (const e of list) {
      const [id, note] = [e[0], asNote(e)];
      const s = this.soldiers.get(id);
      const u = here.get(id);
      if (!u) continue;
      if (s) s.side = note.side ?? 0; else this.enlist(u, note);
    }
  }
}
const asNote = (e: ArmySave[number]): SoldierNote => (typeof e[1] === 'object' && e[1] !== null ? e[1] : { side: e[1], ...(typeof e[2] === 'number' ? { hp: e[2] } : {}) });
