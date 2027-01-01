import { hash } from '../hash';
import type { CombatRules, EngineRule, LoadRule, UnitRule } from '../rules';
import { type Aimed, type Battle, WILD } from './battle';
import { type At, type Battlefield, type Fighter, has, HOLD_FIRE, type Soldier } from './field';
import { bend, clear, EYE, type Reach, within, zones } from './shooting';

/**
 * Obléhací stroje: beranidlo, balista, trebuchet a obléhací věž. Stroj je postava jako každá jiná, ale sám nic nesvede.
 * Musí ho obsluhovat vlastní pěší vojáci: bez nich se nehne ani nevystřelí, s neúplnou obsluhou jede a buší pomaleji.
 * Balistu a trebuchet nabije jen plná obsluha, z nabitých ale vystřelí i jediný člověk. Stroj může chytnout a hoří, dokud ho obsluha neuhasí.
 */
type Aim = { what: 'wreck' | 'spot' | 'dock'; at: At; node: number } | { what: 'unit'; id: number };
interface Rig { crew: number[]; aim?: Aim; /** Do další rány. */ wait: number; /** Jak dávno byla poslední. */ beat: number; /** Přistavená věž: odkud a kam se z ní přechází. */ dock?: { from: number; to: number }; next: number; /** Jak silně hoří, 0 až 1. */ fire?: number; /** Čím je nabitý; bez údaje první střela z loads. */ load?: string }
/** Co o stroji a obsluze zůstane v souboru: číslo stroje, přistavení, kolik sekund zbývá do nabití a jak hoří. */
export interface RigNote { tag: number; dock?: [from: number, to: number]; wait?: number; fire?: number; load?: string }

/** Odkud se obsluha svolá, jak blízko už drží stroj a jak často se znovu hledá cesta. */
const [CALL, HOLD, AGAIN] = [14, 1.15, 1];
/** Na jak vysokou hradbu můstek věže dosáhne. */
const REACH = 3.6;
/** Jak silně stroj hoří, když chytne, a jak často ohrožuje oheň vedle něj, v sekundách. */
const [SPARK, LICK] = [0.3, 0.5];
const gap = (a: At, b: At): number => Math.hypot(a.x - b.x, a.y - b.y);
const NOBODY = 'Ke stroji není koho poslat, poblíž nestojí žádný volný pěší voják.';

export const BULWARKS = { wall: 'hradba', tower: 'věž', gate: 'brána', house: 'dům', bridge: 'most' } as const;
export const FALLEN = { wall: 'Hradba se zřítila.', tower: 'Věž se zřítila.', gate: 'Vrata povolila, brána je otevřená.', house: 'Dům se zřítil.' } as const;
/** Kdo se postaví rovnou jako obsluha a na které čtverce kolem stroje. */
export const HANDS = 'swordsman';
export const AROUND = [[-1, 0], [0, 1], [0, -1], [1, 0], [-1, 1], [-1, -1], [1, 1], [1, -1]] as const;
export const SMASHED = 'Vrata jsou vyražená. Postav bránu znovu, pak ji půjde zavřít.';
/** Co zbyde z kamenné zdi. */
export const RUBBLE = 'kameny_pole';
/** Kolik toho stavba vydrží. */
export function strength({ siege: r }: CombatRules, s: { type: string; thick: number }, wooden: boolean): number {
  return (s.type === 'house' ? r.house : (wooden ? r.wood : r.stone) * (s.type === 'gate' ? r.gate : s.type === 'tower' ? r.tower : [0.6, 1, 1.5][s.thick] ?? 1));
}

export class Siege<U extends Fighter> {
  private readonly rigs = new Map<number, Rig>();
  private here: ReadonlyMap<number, U> = new Map();
  /** Právě načtené: čísla strojů ze souboru a kdo k nim patří. */
  private tags = new Map<number, number>();
  private waiting: [id: number, tag: number][] = [];
  private count = 0;
  private clock = 0;

  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly rule: (u: Fighter) => UnitRule, private readonly battle: Battle<U>, private readonly free: (u: U) => void) {}

  clear(): void { this.rigs.clear(); this.tags.clear(); this.waiting = []; }
  private engine(u: Fighter): EngineRule | undefined { return this.rule(u).engine; }
  private rig(u: Fighter): Rig { let r = this.rigs.get(u.id); if (!r) this.rigs.set(u.id, r = { crew: [], wait: 0, beat: 99, next: 0 }); return r; }
  private where(u: U): At { return this.field.at(u) ?? this.field.middle(this.field.node(u)); }
  private ready(r: Rig): number { return r.crew.reduce((n, id) => { const u = this.here.get(id); return n + (u && this.soldier(u).manning ? 1 : 0); }, 0); }

  /** Stav stroje do panelu. */
  state(u: Fighter): { crew: number; ready: number; need: number; full: number; aim: string | null; left: number | null; docked: boolean; /** Nabito od 0 do 1; null = nestřílí. */ loaded: number | null; /** Jak silně hoří. */ fire: number; /** Čím se nabíjí. */ load: string | null } | null {
    const e = this.engine(u);
    if (!e) return null;
    const r = this.rigs.get(u.id);
    const [aim, hit] = [r?.aim, r?.aim && r.aim.what === 'wreck' ? this.field.bulwark?.(r.aim.at.x, r.aim.at.y) : null];
    return { crew: r?.crew.length ?? 0, ready: r ? this.ready(r) : 0, need: e.crew[0], full: e.crew[1], aim: hit?.name ?? (aim?.what === 'dock' ? 'hradba' : aim?.what === 'unit' ? 'soupeř' : aim ? 'místo na zemi' : null), left: hit ? hit.left : null, docked: r?.dock !== undefined, loaded: e.range === undefined ? null : Math.floor(this.loaded(e, r) * 10) / 10, fire: Math.ceil((r?.fire ?? 0) * 10) / 10, load: this.loadOf(e, r)?.[0] ?? null };
  }
  private loadOf(e: EngineRule, r: Rig | undefined): [string, LoadRule] | null { const all = Object.entries(e.loads ?? {}); return all.find(([id]) => id === r?.load) ?? all[0] ?? null; }
  /** Vymění střelu; stroj se pak musí nabít znovu. */
  reload(us: readonly U[], load: string): string | null {
    const able = us.filter((u) => Object.hasOwn(this.engine(u)!.loads ?? {}, load));
    for (const u of able) { const [e, r] = [this.engine(u)!, this.rig(u)]; if (this.loadOf(e, r)![0] === load) continue; r.load = load; r.wait = e.reload; }
    return able.length > 0 ? null : 'Takovou střelou se tenhle stroj nabít nedá.';
  }
  private loaded(e: EngineRule, r: Rig | undefined): number { return Math.min(1, Math.max(0, 1 - (r?.wait ?? 0) / e.reload)); }
  /** Jak silně stroj hoří, 0 = nehoří. */
  burning(u: Fighter): number { return this.rigs.get(u.id)?.fire ?? 0; }
  /** Stroj chytne. */
  light(u: Fighter): void { if (this.engine(u)) this.rig(u).fire ??= SPARK; }
  /** Násobek rychlosti podle obsluhy; hořící stroj stojí, lidé hasí. */
  pace(u: Fighter): number { const [e, r] = [this.engine(u)!, this.rigs.get(u.id)]; const n = r ? this.ready(r) : 0; return n < e.crew[0] || r?.fire ? 0 : Math.min(1, n / e.crew[1]); }
  /** Jak dávno byla poslední rána a jestli je věž přistavená; podle toho se stroj nakreslí. */
  motion(u: Fighter): { beat: number; docked: boolean; loaded: number; deck: number } { const r = this.rigs.get(u.id); const e = this.engine(u); return { beat: r?.beat ?? 99, docked: r?.dock !== undefined, deck: r?.dock ? this.rise(r.dock.from, r.dock.to) : 0, loaded: e ? this.loaded(e, r) : 1 }; }
  private rise(from: number, to: number): number { return this.field.middle(to).h - this.field.middle(from).h; }
  crewOf(id: number): readonly number[] { return this.rigs.get(id)?.crew ?? []; }

  // ---------------------------------------------------------------- přechod z věže na hradbu

  /** Kudy se dá po přistavených věžích strany přejít; uzel a kam z něj. */
  ramps(side: number): ReadonlyMap<number, number[]> | null {
    let out: Map<number, number[]> | null = null;
    for (const [id, r] of this.rigs) {
      const u = r.dock && this.here.get(id);
      if (!u || this.soldier(u).side !== side) continue;
      out ??= new Map();
      const { from, to } = r.dock!;
      for (const [a, b] of [[from, to], [to, from]] as const) out.set(a, [...(out.get(a) ?? []), b]);
    }
    return out;
  }
  ramp(u: Fighter, from: number, to: number): boolean { return this.ramps(this.soldier(u).side)?.get(from)?.includes(to) ?? false; }

  // ---------------------------------------------------------------- obsluha

  /** Uvolní vojáka od stroje. */
  quit(u: Fighter): void {
    const s = this.soldier(u);
    if (s.crew === undefined) return;
    const r = this.rigs.get(s.crew);
    if (r) r.crew = r.crew.filter((id) => id !== u.id);
    delete s.crew; delete s.manning;
  }
  dismiss(us: readonly U[]): void { for (const u of us) for (const id of [...this.crewOf(u.id)]) { const o = this.here.get(id) ?? this.field.people().find((p) => p.id === id); if (o) this.quit(o); } }
  /** Doplní obsluhu: nejdřív z vybraných, pak z nejbližších volných pěších vojáků. false = nikdo není. */
  staff(u: U, first: ReadonlySet<number> = new Set()): boolean {
    const [e, r, me] = [this.engine(u)!, this.rig(u), this.where(u)];
    const side = this.soldier(u).side;
    const able = this.field.people().flatMap((o) => {
      const [s, rule] = [this.soldier(o), this.rule(o)];
      if (!rule.ranks || rule.mounted || s.side !== side || s.hp <= 0 || s.crew !== undefined || s.aboard !== undefined || this.battle.brawlers.has(o.id)) return [];
      const d = gap(this.where(o), me);
      if (!first.has(o.id) && (d > CALL || s.alert > 3 || this.field.stand(o) === null)) return [];
      return [{ o, d: d - (first.has(o.id) ? 99 : 0) + (rule.shot ? 4 : 0) }];
    }).sort((a, b) => a.d - b.d || a.o.id - b.o.id);
    for (const { o } of able) {
      if (r.crew.length >= e.crew[1]) break;
      this.free(o);
      this.soldier(o).crew = u.id;
      r.crew.push(o.id);
      r.next = 0;
    }
    return r.crew.length >= e.crew[0];
  }

  // ---------------------------------------------------------------- rozkazy

  halt(us: readonly U[]): void { for (const u of us) { const r = this.rig(u); delete r.aim; if (this.field.left(u) > 0) this.field.send(u, [], undefined); } }
  /** Přiveze stroje na místo. Na hradbu, bránu, věž nebo dům beranidlo a trebuchet zaútočí a obléhací věž se k hradbě přistaví. */
  bring(us: readonly U[], node: number, men: ReadonlySet<number>): string | null {
    const at = this.field.middle(node);
    const wall = this.field.bulwark?.(at.x, at.y) ?? null;
    let why: string | null = null;
    for (const u of us) {
      const e = this.engine(u)!;
      why = this.begin(u, men, !wall || wall.open) ?? why;
      if (!wall || wall.open) why = this.travel(u, node) ?? why;
      else if (e.work === 'ram') why = this.beside(u, node, { what: 'wreck', at: wall.at, node }) ?? why;
      else if (e.work === 'stone') why = this.close(u, wall.at, { what: 'wreck', at: wall.at, node }, node) ?? why;
      else if (e.work === 'bolt') why = this.close(u, wall.at, { what: 'spot', at: wall.at, node }, node) ?? why;
      else if ((this.field.deck?.(node) ?? null) === null) why = 'Obléhací věž se přistaví jen k hradbě s ochozem nebo k nízké věži.';
      else if (this.field.beside!(node).every((n) => this.rise(n, this.field.deck!(node)!) > REACH)) why = 'Tak vysoko můstek obléhací věže nedosáhne.';
      else why = this.beside(u, node, { what: 'dock', at: wall.at, node }) ?? why;
    }
    return why;
  }
  /** Střelba na místo; beranidlo ani věž ji neumějí. */
  spot(us: readonly U[], node: number, men: ReadonlySet<number>): string | null {
    const at = this.field.middle(node);
    const wall = this.field.bulwark?.(at.x, at.y) ?? null;
    let why: string | null = null;
    for (const u of us) if (this.engine(u)!.range) why = this.shoot(u, men, () => this.close(u, wall?.at ?? at, { what: wall && this.engine(u)!.work === 'stone' ? 'wreck' : 'spot', at: wall?.at ?? at, node }, node)) ?? why;
    return why;
  }
  /** Míří na soupeře; beranidlo a věž k němu jen přijedou. */
  target(us: readonly U[], foe: U, men: ReadonlySet<number>): string | null {
    const at = this.field.at(foe);
    if (!at) return 'Cíl je uvnitř domu, stroj ho nevidí.';
    let why: string | null = null;
    for (const u of us) why = (this.engine(u)!.range ? this.shoot(u, men, () => this.close(u, at, { what: 'unit', id: foe.id }, this.field.node(foe))) : this.begin(u, men) ?? 'Na vojáky míří jen balista a trebuchet.') ?? why;
    return why;
  }
  /** Svolá obsluhu; balistě a trebuchetu připomene, že je nabije jen plná. */
  private begin(u: U, men: ReadonlySet<number>, ride = true): string | null {
    const [r, e] = [this.rig(u), this.engine(u)!];
    delete r.aim;
    if (!this.staff(u, men) && (ride || e.range === undefined || r.crew.length === 0)) return NOBODY;
    return ride || e.range === undefined || r.crew.length >= e.crew[1] ? null : `Nabije ho jen plná obsluha, je jich ${r.crew.length} z ${e.crew[1]}.${r.wait > 0 ? '' : ' Nabitou ránu ještě vystřelí.'}`;
  }
  private shoot(u: U, men: ReadonlySet<number>, go: () => string | null): string | null { const why = this.begin(u, men, false); return why === NOBODY ? why : go() ?? why; }
  /** Uzly, které zabral nebo zabere jiný stroj. */
  private taken(u: U): Set<number> { return new Set(this.field.people().flatMap((o) => { const s = o !== u && this.engine(o) ? this.field.stand(o) : null; return s ? [s.node] : []; })); }
  private travel(u: U, node: number): string | null {
    const taken = this.taken(u);
    const queue = [node];
    const seen = new Set(queue);
    for (const n of queue) {
      if (!taken.has(n) && this.field.rides?.(u, n) !== false) { const path = this.field.route(u, (k) => k === n, n); if (path) { if (path.length > 0) this.go(u, path); return null; } }
      if (seen.size < 30) for (const k of this.field.near(n)) if (!seen.has(k)) { seen.add(k); queue.push(k); }
    }
    return 'Tam se stroj nedostane.';
  }
  private go(u: U, path: number[]): void { const r = this.rig(u); delete r.dock; this.field.send(u, path, 0); }
  private beside(u: U, node: number, aim: Aim): string | null {
    const taken = this.taken(u);
    const spots = new Set((this.field.beside?.(node) ?? []).filter((n) => !taken.has(n) && this.field.rides?.(u, n) !== false));
    const path = spots.size > 0 ? this.field.route(u, (n) => spots.has(n), node) : null;
    if (!path) return 'Ke stavbě se stroj nedostane.';
    if (path.length > 0) this.go(u, path);
    this.rig(u).aim = aim;
    return null;
  }
  private covers(e: EngineRule, a: At, b: At): boolean {
    const gun = e as Reach;
    return within(gun, a, b) && (e.work === 'stone' || clear((x, y) => this.field.top(x, y), { ...a, h: a.h + 0.2 }, b, bend(gun, a, b, e.arc ?? 0)));
  }
  private close(u: U, at: At, aim: Aim, node: number): string | null {
    const e = this.engine(u)!;
    this.rig(u).aim = aim;
    if (this.covers(e, this.where(u), at)) { if (this.field.left(u) > 0) this.field.send(u, [], undefined); return null; }
    const taken = this.taken(u);
    // Když už musí popojet, dojede tam, odkud se dá dobře mířit.
    const path = this.field.route(u, (n) => { const a = this.field.middle(n); return !taken.has(n) && gap(a, at) < zones(e as Reach, a.h - at.h).aimed * 0.95 && this.covers(e, a, at); }, node);
    if (!path) { delete this.rig(u).aim; return 'Odnikud v okolí se tam nedá dostřelit.'; }
    if (path.length > 0) this.go(u, path);
    return null;
  }

  // ---------------------------------------------------------------- čas

  /** true = něco se hýbe a je třeba kreslit. */
  step(dt: number, here: ReadonlyMap<number, U>): boolean {
    this.here = here;
    if (this.waiting.length + this.tags.size > 0) {
      for (const [id, tag] of this.waiting) { const e = this.tags.get(tag); const u = here.get(id); if (e === undefined || !u || !here.has(e)) continue; const s = this.soldier(u); s.crew = e; this.rig({ id: e, kind: '' }).crew.push(id); }
      this.waiting = [];
      this.tags.clear();
    }
    let busy = false;
    const lick = Math.floor(this.clock / LICK) !== Math.floor((this.clock + dt) / LICK);
    this.clock += dt;
    if (lick && this.field.alight) for (const u of here.values()) if (this.engine(u) && !this.burning(u)) this.threat(u);
    this.battle.blazes = [];
    for (const [id, r] of [...this.rigs]) {
      const u = here.get(id);
      const side = u && this.soldier(u).side;
      for (const n of [...r.crew]) { const o = here.get(n); if (o && (!u || this.soldier(o).side !== side)) this.quit(o); else if (!o) r.crew = r.crew.filter((k) => k !== n); }
      if (!u) { this.rigs.delete(id); continue; }
      busy = (r.fire ? this.burn(u, r, dt) : this.work(u, r, dt)) || busy;
    }
    return busy;
  }
  /** Oheň hned vedle stroje na něj může přeskočit. */
  private threat(u: U): void {
    const a = this.where(u);
    const near = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([x, y]) => this.field.alight!(a.x + x!, a.y + y!));
    if (near && hash(u.id, Math.round(this.clock / LICK), 6) < this.battle.combat.blaze.near * LICK) this.light(u);
  }
  /** Oheň sílí, obsluha a déšť ho hasí; dokud hoří, nikdo nenabíjí ani netlačí. */
  private burn(u: U, r: Rig, dt: number): boolean {
    const { blaze, march } = this.battle.combat;
    const me = this.where(u);
    this.man(u, r, me, dt);
    const fire = Math.min(1, r.fire! + dt * (blaze.grow - blaze.crew * this.ready(r) - blaze.rain * Math.min(1, (this.field.rain?.() ?? 0) / march.ground.rain)));
    if (fire <= 0) { delete r.fire; return true; }
    r.fire = fire;
    this.battle.blazes.push({ id: u.id, at: me, tall: this.engine(u)!.tall, level: fire });
    const m = this.battle.men.get(u.id);
    if (m && m.s.hp > 0) this.battle.wounds(null, m, blaze.burn * fire * dt);
    return true;
  }
  private work(u: U, r: Rig, dt: number): boolean {
    const e = this.engine(u)!;
    const me = this.where(u);
    const moving = this.field.left(u) > 0;
    if (r.beat < 90) r.beat += dt;
    this.man(u, r, me, dt);
    if (moving) { delete r.dock; return true; }
    const [part, hands] = [this.pace(u), this.ready(r)];
    // K beranidlu stačí neúplná obsluha, balistu a trebuchet nabije jen plná.
    if (r.wait > 0) r.wait = Math.max(0, r.wait - dt * (e.range === undefined ? part : hands >= e.crew[1] ? 1 : 0));
    if (r.dock && !this.field.beside?.(r.dock.to).includes(r.dock.from)) delete r.dock;
    if (e.range === undefined ? part === 0 : hands === 0) return r.beat < 3;
    const { aim } = r;
    if (!aim) return (e.work === 'bolt' && this.watch(u, r, e, me)) || r.beat < 3;
    if (aim.what === 'dock') {
      const from = this.field.node(u);
      const to = this.field.deck?.(aim.node) ?? null;
      if (to !== null && this.field.beside?.(aim.node).includes(from)) { r.dock = { from, to }; this.turn(u, me, aim.at); this.ring(u, me); }
      delete r.aim;
      return true;
    }
    if (aim.what === 'wreck') {
      const wall = this.field.bulwark?.(aim.at.x, aim.at.y);
      if (!wall || wall.open) { delete r.aim; return true; }
      if (e.work === 'ram') {
        if (!this.field.beside?.(aim.node).includes(this.field.node(u))) { delete r.aim; return false; }
        this.turn(u, me, aim.at);
        if (r.wait > 0) return true;
        r.wait = e.reload; r.beat = 0;
        const d = gap(me, aim.at) || 1;
        this.battle.crashes.push({ at: { x: me.x + ((aim.at.x - me.x) / d) * 0.5, y: me.y + ((aim.at.y - me.y) / d) * 0.5, h: me.h + 0.12 }, age: 0, stopped: true });
        if (this.field.batter?.(aim.at.x, aim.at.y, e.wreck ?? 0)) delete r.aim;
        return true;
      }
    }
    const foe = aim.what === 'unit' ? this.battle.men.get(aim.id) : undefined;
    if (aim.what === 'unit' && (!foe || foe.s.hp <= 0 || foe.s.side === this.soldier(u).side)) { delete r.aim; return true; }
    const at = aim.what === 'unit' ? foe!.at : aim.at;
    if (!at || !this.covers(e, me, at)) return false;
    this.turn(u, me, at);
    if (r.wait <= 0) this.loose(u, r, e, me, at, foe?.u.id);
    return true;
  }
  /** Balista bez rozkazu hlídá a střílí po nejbližším soupeři. */
  private watch(u: U, r: Rig, e: EngineRule, me: At): boolean {
    const s = this.soldier(u);
    if (has(s, HOLD_FIRE)) return false;
    const [foe] = this.battle.list.filter((o) => o.s.side !== s.side && o.s.hp > 0 && this.covers(e, me, o.at!)).sort((a, b) => gap(a.at!, me) - gap(b.at!, me) || a.u.id - b.u.id);
    if (!foe) return false;
    this.turn(u, me, foe.at!);
    if (r.wait <= 0) this.loose(u, r, e, me, foe.at!, foe.u.id);
    return true;
  }
  private loose(u: U, r: Rig, e: EngineRule, me: At, at: At, foe?: number): void {
    r.wait = e.reload; r.beat = 0;
    const n = ++this.count;
    const load = this.loadOf(e, r)?.[1];
    const gun: Aimed = { name: '', gear: '', xp: 0, hp: 0, armor: 0, speed: 0, melee: 0, accuracy: e.accuracy ?? 0.5, range: e.range!, far: e.far ?? e.range!, least: e.least ?? 0, damage: load?.damage ?? e.damage ?? 0, pierce: e.pierce ?? 0, reload: e.reload };
    const shot = { missile: load?.missile ?? (e.work === 'stone' ? 'kamen' as const : 'strela' as const), aim: 0, arc: e.arc ?? 0 };
    const wild = gap(me, at) > zones(gun, me.h - at.h).aimed ? WILD : 1;
    const [by, to] = [this.battle.men.get(u.id), foe === undefined ? undefined : this.battle.men.get(foe)];
    if (e.work === 'bolt' && by?.at && to?.at) { this.battle.hurl(by, to, gun, shot, true, load?.fire); return; }
    // Čím dál, tím víc se kámen odchýlí.
    const [f, off] = [hash(u.id, n, 1) * Math.PI * 2, (1 - gun.accuracy) * (0.35 + gap(me, at) * 0.06) * Math.sqrt(hash(u.id, n, 2)) * 1.6 * wild];
    const [x, y] = [at.x + Math.cos(f) * off, at.y + Math.sin(f) * off];
    const top = this.field.top(x, y);
    this.battle.fling(u.id, gun, { ...shot, arc: bend(gun, me, at, shot.arc) }, { ...me, h: me.h + (e.work === 'stone' ? 0.9 : EYE) }, { x, y, h: (Number.isFinite(top) ? top : at.h) + 0.03 }, { ...(e.splash ? { splash: load?.splash ?? e.splash, wreck: load?.wreck ?? e.wreck ?? 0 } : { spot: true, through: true }), ...(load?.fire ? { flame: 1 as const, fire: load.fire } : {}), ...(load?.foul ? { foul: load.foul } : {}) });
  }
  private turn(u: U, a: At, b: At): void { this.field.face(u, b.x - a.x, b.y - a.y); }
  private ring(u: U, me: At): void { const [x, y] = this.field.look?.(u) ?? [1, 0]; this.battle.crashes.push({ at: { x: me.x + x * 0.5, y: me.y + y * 0.5, h: this.field.top(me.x + x, me.y + y) }, age: 0, stopped: false }); }

  /** Obsluha dojde ke stroji a pak jde s ním, každý na svém místě. */
  private man(u: U, r: Rig, me: At, dt: number): void {
    const { posts } = this.engine(u)!;
    const [dx, dy] = this.field.look?.(u) ?? [1, 0];
    r.next -= dt;
    const look = r.next <= 0;
    if (look) r.next = AGAIN;
    r.crew.forEach((id, i) => {
      const o = this.here.get(id)!;
      const s = this.soldier(o);
      if (this.battle.brawlers.has(id)) return;
      const [f, side] = posts[i % posts.length]!;
      if (s.manning) { this.field.carry?.(o, u, me.x + dx * f - dy * side, me.y + dy * f + dx * side, [dx, dy]); return; }
      const a = this.field.at(o);
      if (a && gap(a, me) < HOLD && Math.abs(a.h - me.h) < 0.5) { if (this.field.left(o) > 0) this.field.send(o, [], undefined); s.manning = true; return; }
      if (!look) return;
      const end = this.field.node(u);
      const path = this.field.route(o, (n) => n === end, end);
      if (path) this.field.send(o, path, undefined); else this.quit(o);
    });
  }

  // ---------------------------------------------------------------- ukládání

  note(u: Fighter): { rig: RigNote } | { crew: number } | null {
    if (this.engine(u)) { const r = this.rigs.get(u.id); const d = r?.dock; return { rig: { tag: u.id, ...(d ? { dock: [d.from, d.to] } : {}), ...(r && r.wait > 0.05 ? { wait: Math.round(r.wait * 10) / 10 } : {}), ...(r?.load ? { load: r.load } : {}), ...(r?.fire ? { fire: Math.round(r.fire * 100) / 100 } : {}) } }; }
    // Než se udělá první krok, platí, co stálo v souboru.
    const hold = this.waiting.find(([id]) => id === u.id);
    if (hold) return { crew: this.tags.get(hold[1]) ?? hold[1] };
    const { crew } = this.soldier(u);
    return crew === undefined ? null : { crew };
  }
  read(u: Fighter, { rig, crew }: { rig?: RigNote | undefined; crew?: number | undefined }): void {
    if (this.engine(u)) {
      if (!Number.isInteger(rig?.tag)) return;
      this.tags.set(rig!.tag, u.id);
      const d = rig!.dock;
      const num = (v: unknown, most: number): number => (typeof v === 'number' && v > 0 ? Math.min(most, v) : 0);
      const r: Rig = { crew: [], wait: num(rig!.wait, this.engine(u)!.reload), beat: 99, next: 0 };
      const fire = num(rig!.fire, 1);
      if (fire > 0) r.fire = fire;
      if (typeof rig!.load === 'string' && Object.hasOwn(this.engine(u)!.loads ?? {}, rig!.load)) r.load = rig!.load;
      this.rigs.set(u.id, r);
      if (Array.isArray(d) && d.length === 2 && d.every((n) => Number.isInteger(n) && n >= 0)) r.dock = { from: d[0], to: d[1] };
    } else if (Number.isInteger(crew)) this.waiting.push([u.id, crew!]);
  }
}
