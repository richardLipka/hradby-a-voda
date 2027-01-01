import { type CombatRules, type LoadRule, type RankRule, type Rules, timber } from '../rules';
import { behaviorOf } from '../../units';
import { hash } from '../hash';
import type { Splash } from './chores';
import { type At, type Battlefield, type Cover, type Fighter, FLAME, has, HOLD_FIRE, LINE, type Soldier, STAY } from './field';
import type { Place } from './holders';
import { bend, beneath, chance, CHEST, cover, clear, EYE, inView, type Reach, within, wound } from './shooting';
import { fight, shoot } from './acts';
import type { Squads } from './squads';
import { ZEAL, type Zeal } from './troops';
import type { Act, Clash, Man } from './unit';

export type Missile = 'sip' | 'sipka' | 'strela' | 'kamen' | 'ohen' | 'krava';
/** Letící nebo zabodnutá střela; from a to jsou už body v prostoru, ne nohy. */
export interface Shot { id: number; missile: Missile; from: At; to: At; arc: number; age: number; time: number; /** Zápalná: 1 běžná, 2 od toho, kdo to umí nejlíp. */ flame: 0 | 1 | 2; /** Kdo střílel. */ by: number; /** Koho zasáhne; null = mine. */ hit: number | null; damage: number; pierce: number; through: boolean; /** Letí na místo, ne na člověka; zasáhne, kdo tam zrovna bude. */ spot?: boolean; /** Kámen: poloměr, ve kterém zraní, a kolik ubere stavbě. */ splash?: number; wreck?: number; /** Šance, že zapálí místo dopadu, když není jako u šípu. */ fire?: number; foul?: LoadRule['foul'] }
/** Čím se střílí. */
interface Gun { missile: Missile; arc: number; riding?: number }
/** Vlastnosti střelce i s dostřelem, jak je právě má. */
export type Aimed = RankRule & Reach;

/** Jak často hledá střelec cíl a jak často se počítá boj v domech, v sekundách. */
const [LOOK, BRAWL] = [1 / 3, 0.2];
const ALERT = 6;
/** Jak dlouho zůstane zabodnutá střela vidět. */
const STUCK = 4;
/** Oblouk střely přes hradbu. */
const OVER = 0.55;
/** Jak daleko od středu určeného místa střely dopadají a jak blízko zasáhnou člověka. */
const [SCATTER, GRAZE] = [0.48, 0.24];
/** Kolikrát víc se rozptýlí rána za dobře mířitelnou vzdáleností. */
export const WILD = 2;
/** Kolik ran zbyde tomu, kdo se bije a přitom couvá. */
const BACKING = 0.6;
const SALVO = 8;
/** Obsluha stroje se jen brání. */
const MANNING: readonly Act[] = [(b, m, dt) => fight(b, m, dt)];
/** Z paluby se nikam nevybíhá. */
const ABOARD: readonly Act[] = [(b, m, dt) => fight(b, m, dt), (b, m, dt) => shoot(b, m, dt)];
/** Jak daleko od stroje ještě zápalný šíp chytne a o kolik radši na něj lučištník se zápalnými šípy míří. */
const [SINGE, LURE] = [0.4, 4];
/** O kolik výš sedí jezdec. */
const SADDLE = 0.17;
/** Kolik lidí se v domě smí vrhnout na jednoho. */
const CROWD = 2;

/** Náraz nájezdu, aby ho šlo nakreslit. */
export interface Crash { at: At; age: number; /** Zarazila ho řada kopí. */ stopped: boolean }
const DUST = 0.6;
/** Jak dlouho letí a stříká voda z kbelíku. */
const SPLASH = 0.8;
/** Smradlavý mrak nad mrtvou krávou. */
export interface Cloud { at: At; age: number; foul: NonNullable<LoadRule['foul']> }
/** Hořící stroj, aby ho šlo nakreslit; level je síla ohně od 0 do 1. */
export interface Blaze { id: number; at: At; tall: number; level: number }

export class Battle<U extends Fighter> {
  shots: Shot[] = [];
  /** Kdo bojuje uvnitř domu; není vidět a nedá se trefit. */
  readonly brawlers = new Set<number>();
  /** Hýbe se něco, co je třeba kreslit? */
  active = false;
  crashes: Crash[] = [];
  blazes: Blaze[] = [];
  clouds: Cloud[] = [];
  /** Kde stojí otrávení. */
  ill: At[] = [];
  /** Zápalný šíp zasáhl stroj; jestli chytne, rozhodne siege.ts. */
  singe: (u: U, luck: number, chance: number) => void = () => {};
  /** Hoří už stroj? */
  ablaze: (u: Fighter) => boolean = () => false;
  readonly ALERT = ALERT;
  clock = 0;
  private count = 0;
  men = new Map<number, Man<U>>();
  /** Kdo je na bojišti vidět, naživu a venku. */
  list: Man<U>[] = [];
  /** Kolik zranění už na koho míří, aby na jednoho nestřílelo víc lidí, než je třeba. */
  private planned = new Map<number, number>();
  /** K jakému soupeři nevede straně cesta a do kdy se to nemá zkoušet znovu. */
  private readonly shuns = new Map<string, number>();

  constructor(readonly field: Battlefield<U>, private readonly rules: () => Pick<Rules, 'units' | 'combat'>, private readonly soldier: (u: Fighter) => Soldier, readonly squads: Squads<U>, private readonly hurt: (u: Fighter, amount: number) => boolean) {}

  rank(u: Fighter): RankRule | null { return this.rules().units[u.kind]!.ranks?.[this.soldier(u).rank - 1] ?? null; }
  /** Umí postava schopnost své nebo nižší úrovně? */
  skilled(u: Fighter, skill: string): boolean { return this.rules().units[u.kind]!.ranks?.slice(0, this.soldier(u).rank).some((r) => r.skill === skill) ?? false; }
  can(m: Man, skill: string): boolean { return this.skilled(m.u, skill); }
  /** Má nasazené zápalné šípy? Umějí je všichni, kdo střílejí šípy z luku. */
  flaming(u: Fighter): boolean { return this.rules().units[u.kind]!.shot?.missile === 'sip' && has(this.soldier(u), FLAME); }
  /** Dostřel a nabíjení teď: zápalný šíp je těžší a déle se chystá, hejtman už to umí bez ztráty. */
  gun(u: Fighter): Aimed | null {
    const [rank, { shot }] = [this.rank(u), this.rules().units[u.kind]!];
    if (!rank || !shot) return null;
    const k = this.flaming(u) && !this.skilled(u, 'zapalne_sipy') ? this.combat.shooting.flame : { range: 1, reload: 1 };
    const range = rank.range * k.range;
    return { ...rank, range, far: range * (shot.far ?? 1), least: shot.least ?? 0, reload: rank.reload * k.reload };
  }
  /** Voda vychrstnutá z kbelíků. */
  splashes: Splash[] = [];
  get combat(): CombatRules { return this.rules().combat; }
  /** Má před sebou postavenou pavézu? */
  shielded(u: U): boolean { const m = this.men.get(u.id); return m !== undefined && this.pavise(m); }
  /** Stojí v řadě kopí? */
  inLine(u: U): boolean { const m = this.men.get(u.id); return m !== undefined && this.lined(m); }
  /** Krčí se za zubem nebo zídkou, než nabije. */
  crouched(u: U): boolean { const m = this.men.get(u.id); return m !== undefined && m.still && m.at !== null && m.s.alert > 0 && !m.s.stab && m.s.phase === 'load' && (this.wall(m).length > 0 || this.pavise(m)); }
  private pavise(m: Man<U>): boolean { return m.still && m.s.still > 1.5 && m.s.alert > 0 && m.s.look !== undefined && this.can(m, 'paveza') && this.wall(m).length === 0 && this.field.place(m.u) === null; }
  /** Jak dobře kryje bok lodi; řekne fleet.ts. */
  rail: (u: U) => number = () => 0;
  /** Lana uvázaných lodí, aby je šlo nakreslit. */
  ropes: [At, At][] = [];
  private wall(m: Man<U>): readonly Cover[] { return m.covers ??= m.s.aboard === undefined ? this.field.covers(m.u) : [{ kind: 'zabradli', most: this.rail(m.u) }]; }
  private coversOf(m: Man<U>): readonly Cover[] {
    if (this.pavise(m)) return [{ kind: 'paveza', dir: m.s.look! }];
    const own = m.rank?.shield;
    // Štít chrání jen zepředu: tam, kam se voják dívá.
    return own && m.s.look ? [...this.wall(m), { kind: 'stit', dir: m.s.look, most: Math.min(0.9, own + (m.behavior.shield?.((k) => this.can(m, k)) ?? 0)) }] : this.wall(m);
  }
  /** Je na volném prostranství, odkud se smí sám hnout? Z hradby, ze střechy ani z domu ne. */
  open(m: Man<U>): boolean { return this.field.place(m.u) === null && this.wall(m).length === 0; }

  step(dt: number): void {
    this.clock += dt;
    const men = this.men = new Map<number, Man<U>>();
    const sides = new Set<number>();
    const { units } = this.rules();
    for (const u of this.field.people()) {
      const s = this.soldier(u);
      if (s.hp <= 0) continue;
      const busy = this.field.busy(u);
      const still = this.field.left(u) === 0 && !busy;
      s.still = still ? s.still + dt : 0;
      s.alert = Math.max(0, s.alert - dt);
      s.stab = false;
      if (still) { delete s.own; delete s.rush; delete s.drive; }
      sides.add(s.side);
      men.set(u.id, { u, s, rule: units[u.kind]!, rank: this.rank(u), behavior: behaviorOf(u.kind), at: null, still, busy, covers: null });
    }
    /** Na určené místo se střílí, i když na mapě žádný soupeř není. */
    const busy = sides.size > 1 || [...men.values()].some(({ s }) => s.spot !== undefined);
    if (busy) for (const m of men.values()) { m.at = this.field.at(m.u); this.ride(m); }
    for (const o of this.splashes) o.age += dt;
    this.splashes = this.splashes.filter((o) => o.age < SPLASH);
    this.active = this.shots.length > 0 || this.crashes.length > 0 || this.splashes.length > 0;
    for (const c of this.crashes) c.age += dt;
    this.crashes = this.crashes.filter((c) => c.age < DUST);
    this.fly(dt);
    this.reek(dt);
    this.list = [];
    if (!busy) { this.brawlers.clear(); this.shuns.clear(); for (const { s } of men.values()) { if (s.phase !== 'load') this.rest(s); delete s.prey; delete s.wheel; } return; }
    if (Math.floor(this.clock / BRAWL) !== Math.floor((this.clock - dt) / BRAWL)) this.brawl();
    const list = this.list = [...men.values()].filter((m) => m.at && !this.brawlers.has(m.u.id));
    this.salvos(list, dt);
    const planned = this.planned = new Map<number, number>();
    for (const { s, rank } of list) if (s.phase === 'aim' && s.foe !== undefined) planned.set(s.foe, (planned.get(s.foe) ?? 0) + rank!.damage * 0.5);
    for (const { hit, damage } of this.shots) if (hit !== null) planned.set(hit, (planned.get(hit) ?? 0) + damage);
    for (const m of list) {
      if (m.s.hp <= 0) continue;
      if (m.s.target !== undefined && !men.has(m.s.target)) delete m.s.target;
      for (const act of m.s.crew !== undefined ? MANNING : m.s.aboard !== undefined ? ABOARD : m.s.chore ? [fight] : m.s.retreat ? this.backing(m) : m.behavior.acts) if (act(this, m, dt)) break;
    }
    for (const { s } of list) if (s.phase !== 'load' || s.stab || s.own) this.active = true;
    if (this.brawlers.size > 0) this.active = true;
  }
  /** Mraky otráví každého, kdo v nich stojí, ať patří k jakékoli straně; otrávený ztrácí životy, i když už z mraku odešel. */
  private reek(dt: number): void {
    this.ill = [];
    const rain = 1 + Math.min(1, (this.field.rain?.() ?? 0) / this.combat.march.ground.rain);
    for (const c of this.clouds) c.age += dt * rain;
    this.clouds = this.clouds.filter((c) => c.age < c.foul.last);
    for (const m of this.men.values()) {
      const { s } = m;
      if (m.rule.engine || m.rule.ship || s.hp <= 0 || (this.clouds.length === 0 && s.sick === undefined)) continue;
      const at = this.field.at(m.u);
      const c = at && this.clouds.find((o) => Math.abs(o.at.h - at.h) < 1 && Math.hypot(o.at.x - at.x, o.at.y - at.y) <= o.foul.radius);
      if (c) { s.sick = c.foul.sick; s.harm = c.foul.harm; }
      if (s.sick === undefined) continue;
      this.hurt(m.u, (s.harm ?? 1) * Math.min(dt, s.sick));
      s.sick -= dt;
      if (s.sick <= 0) { delete s.sick; delete s.harm; }
      if (at) this.ill.push(at);
      this.active = true;
    }
    if (this.clouds.length > 0) this.active = true;
  }
  /** Co dělá ten, kdo se chce dostat pryč: couvá čelem k soupeři, nebo jen běží. */
  private backing(m: Man<U>): readonly Act[] {
    if (m.s.retreat === 'flee') return m.still ? [fight] : [];
    const foe = this.list.reduce<Man<U> | null>((a, o) => { const d = (q: Man<U>): number => Math.hypot(q.at!.x - m.at!.x, q.at!.y - m.at!.y); return o.s.side === m.s.side || o.s.hp <= 0 || d(o) > 10 || (a && d(a) <= d(o)) ? a : o; }, null);
    if (foe && !m.still) { const [dx, dy] = [foe.at!.x - m.at!.x, foe.at!.y - m.at!.y]; const d = Math.hypot(dx, dy); if (d > 0.05) { m.s.look = [dx / d, dy / d]; this.field.face(m.u, dx / d, dy / d); } }
    return [fight, shoot];
  }
  /** Měří rozjezd: kolik čtverců voják ujel bez zastavení a kterým směrem. */
  private ride({ s, at, still }: Man<U>): void {
    if (!at || still) { s.dash = 0; delete s.way; if (at) s.last = at; else delete s.last; return; }
    if (s.last) {
      const [dx, dy] = [at.x - s.last.x, at.y - s.last.y];
      const d = Math.hypot(dx, dy);
      if (d > 0.004 && d < 1) {
        const way: [number, number] = [dx / d, dy / d];
        // Prudkou zatáčkou se rozjezd ztratí.
        if (s.way && s.way[0] * way[0] + s.way[1] * way[1] < 0.2) s.dash = 0;
        s.dash = (s.dash ?? 0) + d;
        s.way = way;
        s.look = way;
      }
    }
    s.last = at;
  }

  // ---------------------------------------------------------------- co potřebují schopnosti z acts.ts

  /** Zastaví toho, kdo jde sám. */
  stop(m: Man<U>): void { this.field.send(m.u, [], undefined); delete m.s.own; delete m.s.rush; m.still = true; }
  /** Vyjede z místa zhruba daným směrem; false = není kam. */
  leave(m: Man<U>, [dx, dy]: readonly [number, number], away: number): boolean {
    const path: number[] = [];
    const seen = new Set([this.field.node(m.u)]);
    let from = this.field.middle(this.field.node(m.u));
    while (path.length < away) {
      let best = -1;
      // U kraje mapy uhne i do strany.
      let good = -0.35;
      for (const n of this.field.near(path[path.length - 1] ?? this.field.node(m.u))) {
        if (seen.has(n) || (this.field.rides && !this.field.rides(m.u, n))) continue;
        const p = this.field.middle(n);
        const d = Math.hypot(p.x - from.x, p.y - from.y) || 1;
        // Uhýbá i lidem, na které by najel.
        const crowd = this.list.reduce((k, o) => k + (o.s.side !== m.s.side && Math.hypot(o.at!.x - p.x, o.at!.y - p.y) < 1 ? 0.35 : 0), 0);
        const score = ((p.x - from.x) * dx + (p.y - from.y) * dy) / d - crowd;
        if (score > good) { good = score; best = n; }
      }
      if (best < 0) break;
      path.push(best);
      seen.add(best);
      from = this.field.middle(best);
    }
    if (path.length === 0) return false;
    this.field.send(m.u, path, undefined);
    m.s.home ??= { at: m.at!, node: this.field.node(m.u) };
    m.s.own = m.s.strayed = true;
    delete m.s.prey; delete m.s.back;
    if (m.rule.charge) m.s.rush = m.rule.charge.gallop;
    return true;
  }
  private shunKey(m: Man<U>, foe: Man<U>): string { return `${m.s.side},${m.rule.mounted ? 1 : 0},${foe.u.id}`; }
  shun(m: Man<U>, foe: Man<U>, seconds: number): void { this.shuns.set(this.shunKey(m, foe), this.clock + seconds); }
  shunned(m: Man<U>, foe: Man<U>): boolean { return (this.shuns.get(this.shunKey(m, foe)) ?? 0) > this.clock; }
  /** Kam se má voják dívat a jak daleko smí sám vyrazit; určuje pluk nebo oddíl. */
  front: (u: U) => number | null = () => null;
  leash: (id: number) => Zeal | null = () => null;
  /** Smí se odtamtud, kde začal, hnat až za soupeřem? */
  within(m: Man<U>, foe: Man<U>): boolean {
    const [z, sight] = [this.leash(m.u.id), m.rule.sight ?? 5];
    const [a, b] = [m.at!, foe.at!];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (!z) return d <= sight;
    const home = m.s.home?.at ?? a;
    const out = Math.hypot(home.x - b.x, home.y - b.y);
    // Na cestě zpátky se ohlédne jen po tom, kdo je blízko jeho místa.
    return !m.s.home || m.s.back ? out <= z.reach : d <= Math.max(sight, z.reach) && (z.stray >= ZEAL.stray || out <= z.stray + 0.5);
  }
  /** Kam míří řada kopí: podle oddílu, jinak kam se voják dívá. */
  facing(m: Man): [number, number] { const f = this.front(m.u as U); return f === null ? m.s.look ?? [0, 1] : [Math.cos(f), Math.sin(f)]; }
  /** Stojí v postavené řadě kopí? */
  lined(m: Man): boolean { const b = m.rule.brace; return b !== undefined && has(m.s, LINE) && m.still && m.at !== null && m.s.still >= b.after * (this.can(m, 'rychla_rada') ? 0.5 : 1); }
  arm(m: Man): number { return (m.rule.reach ?? this.combat.melee.reach) + (m.behavior.arm?.(m, this.lined(m), (k) => this.can(m, k)) ?? 0); }
  clash(by: Man, foe: Man, indoors = false): Clash {
    const can = (m: Man, k: string): boolean => this.can(m, k);
    if (indoors || !by.at || !foe.at) return { by, foe, ahead: 1, front: 1, lined: { by: false, foe: false }, indoors: true, can };
    const [dx, dy] = [foe.at.x - by.at.x, foe.at.y - by.at.y];
    const d = Math.hypot(dx, dy) || 1;
    const lined = { by: this.lined(by), foe: this.lined(foe) };
    const cos = (m: Man, on: boolean, s: number): number => { const l = on ? this.facing(m) : m.s.look; return l ? (s * (l[0] * dx + l[1] * dy)) / d : 1; };
    return { by, foe, ahead: cos(by, lined.by, 1), front: cos(foe, lined.foe, -1), lined, indoors, can };
  }
  impact(m: Man<U>, foe: Man<U>, power: number, stopped: boolean): void {
    this.crashes.push({ at: { ...foe.at! }, age: 0, stopped });
    // Průraz zasáhne i toho, kdo stojí těsně za prvním.
    if (stopped || !this.can(m, 'prurez') || !m.s.way) return;
    const [ux, uy] = m.s.way;
    const next = this.list.find((o) => { if (o === foe || o.s.side === m.s.side || o.s.hp <= 0) return false; const [dx, dy] = [o.at!.x - foe.at!.x, o.at!.y - foe.at!.y]; const on = dx * ux + dy * uy; return on > 0.05 && on < 0.8 && Math.abs(dx * uy - dy * ux) < 0.25; });
    if (next) this.wounds(m.u, next, power * 0.5);
  }

  rest(s: Soldier): void { s.phase = 'load'; delete s.foe; delete s.blind; }

  // ---------------------------------------------------------------- zblízka

  /** Rány za dobu dt: zbraň, základní rozdělení, zbroj, postavení obou a velení. */
  strike(by: Man<U>, foe: Man<U>, dt: number, indoors = false): void {
    const { armor, most } = this.combat.melee;
    const c = this.clash(by, foe, indoors);
    let n = (by.rank?.melee ?? by.rule.melee) * dt * (by.rule.against?.[foe.rule.role] ?? 1);
    n *= (by.behavior.strike?.(c) ?? 1) * (foe.behavior.suffer?.(c) ?? 1);
    if (!(by.rule.charge && this.can(by, 'palcat'))) n *= 1 - Math.min(most, (foe.rank?.armor ?? 0) * armor);
    if (by.rule.shot === undefined && this.lead(by) > 0) n *= 1 + this.combat.skills.lead;
    if (by.s.retreat && !by.still) n *= BACKING;
    by.s.alert = ALERT;
    this.wounds(by.u, foe, n);
  }
  /** Boj uvnitř domů: po dvojicích, na jednoho nejvýš dva. Kdo má držet místo na střeše nebo v lodžii, dovnitř nejde. */
  private brawl(): void {
    const houses = new Map<number, { place: Place; men: Man<U>[] }>();
    for (const m of this.men.values()) {
      if (m.s.hp <= 0) continue;
      const place = this.field.place(m.u);
      if (!place?.house || (m.at && has(m.s, STAY) && !this.brawlers.has(m.u.id))) continue;
      const h = houses.get(place.key);
      if (h) h.men.push(m); else houses.set(place.key, { place, men: [m] });
    }
    this.brawlers.clear();
    for (const { men } of houses.values()) {
      if (men.every((m) => m.s.side === men[0]!.s.side)) continue;
      const crowd = new Map<number, number>();
      men.forEach((m) => {
        this.brawlers.add(m.u.id);
        this.rest(m.s);
        m.s.stab = true;
        const foes = men.filter((o) => o.s.side !== m.s.side && o.s.hp > 0 && (crowd.get(o.u.id) ?? 0) < CROWD).sort((a, b) => (crowd.get(a.u.id) ?? 0) - (crowd.get(b.u.id) ?? 0) || a.u.id - b.u.id);
        const [foe] = foes;
        if (!foe || m.s.hp <= 0) return;
        crowd.set(foe.u.id, (crowd.get(foe.u.id) ?? 0) + 1);
        this.strike(m, foe, BRAWL, true);
      });
    }
  }
  /** Zraní a připíše zkušenost za způsobenou škodu; za zkušenějšího soupeře je větší. */
  wounds(by: Fighter | null, foe: Man<U>, amount: number): void {
    const dealt = Math.min(foe.s.hp, amount);
    foe.s.alert = ALERT;
    this.hurt(foe.u, amount);
    if (by && this.rules().units[by.kind]!.ranks) this.soldier(by).xp += dealt * (1 + 0.25 * (foe.s.rank - 1));
  }

  // ---------------------------------------------------------------- střelba

  salvo(ids: readonly number[]): void { for (const id of ids) { const m = this.men.get(id); if (m && m.rule.shot && this.can(m, 'salva')) m.s.salvo = SALVO; } }
  /** Salva vyletí, až jsou všichni nachystaní, nebo když vyprší čekání. */
  private salvos(list: readonly Man<U>[], dt: number): void {
    const groups = new Map<number, Man<U>[]>();
    for (const m of list) if (m.s.salvo !== undefined) {
      m.s.salvo -= dt;
      const k = this.squads.squad(m.u.id)?.id ?? -m.u.id;
      const l = groups.get(k);
      if (l) l.push(m); else groups.set(k, [m]);
    }
    for (const l of groups.values()) {
      if (!l.every((m) => m.s.phase === 'ready') && !l.some((m) => m.s.salvo! <= 0)) continue;
      for (const m of l) { delete m.s.salvo; if (m.s.phase === 'ready') { m.s.phase = 'aim'; m.s.wait = this.rules().units[m.u.kind]!.shot!.aim; } }
    }
  }
  private lead(m: Man<U>): number {
    const { command, commandReach } = this.rules().combat.skills;
    const q = this.squads.squad(m.u.id);
    return q?.members.some((id) => { const o = this.men.get(id); return o?.at && m.at && o.s.hp > 0 && this.soldier(o.u).rank >= 5 && Math.hypot(o.at.x - m.at.x, o.at.y - m.at.y) <= commandReach; }) ? command : 0;
  }
  /** Nabíjí, vybírá cíl a míří. true = střílí nebo se chystá. */
  shoot(m: Man<U>, dt: number): boolean {
    const { u, s, rank } = m;
    const { list, planned } = this;
    const at = m.at!;
    const { shot } = m.rule;
    if (!rank || !shot) return false;
    s.wait -= dt;
    if (s.spot && this.shell(m, s.spot)) return true;
    if (s.phase === 'load') {
      s.next -= dt;
      if (s.next > 0) return false;
      s.next = LOOK * (0.8 + 0.4 * hash(u.id, this.count, 3));
      const goal = this.pick(m, list, planned);
      if (!goal) return false;
      s.alert = ALERT;
      this.turn(m, goal.foe.at!);
      if (s.wait > 0) return true;
      s.foe = goal.foe.u.id;
      if (goal.blind) s.blind = true; else delete s.blind;
      planned.set(s.foe, (planned.get(s.foe) ?? 0) + rank.damage * 0.5);
      s.phase = s.salvo === undefined ? 'aim' : 'ready';
      s.wait = shot.aim * (this.skilled(u, 'rychle_kryti') ? this.rules().combat.skills.quickAim : 1);
      return true;
    }
    const foe = this.men.get(s.foe!);
    if (!foe?.at || foe.s.hp <= 0 || this.brawlers.has(foe.u.id) || !within(this.gun(u)!, at, foe.at) || beneath(this.combat, at, foe.at)) { this.rest(s); s.wait = 0; return false; }
    this.turn(m, foe.at);
    s.alert = ALERT;
    if (s.phase === 'ready' || s.wait > 0) return true;
    const gun = this.gun(u)!;
    this.hurl(m, foe, gun, shot);
    s.phase = 'load';
    s.wait = gun.reload;
    s.next = 0;
    return true;
  }
  turn(m: Man<U>, to: At): void {
    if (this.lined(m)) return;
    const [dx, dy] = [to.x - m.at!.x, to.y - m.at!.y];
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    m.s.look = [dx / d, dy / d];
    // Za jízdy se otočí jen v sedle.
    if (m.still || m.s.own && m.s.stab) this.field.face(m.u, dx / d, dy / d);
  }
  /** Koho zasáhnout: nařízený cíl, jinak nejvyšší šance × zranění s výhodou pro toho, koho jde dorazit. */
  private pick(m: Man<U>, list: readonly Man<U>[], planned: ReadonlyMap<number, number>): { foe: Man<U>; blind: boolean } | null {
    const { combat } = this.rules();
    const rank = this.gun(m.u)!;
    const flame = this.flaming(m.u);
    const { arc } = this.rules().units[m.u.kind]!.shot!;
    const free = !has(m.s, HOLD_FIRE);
    const lead = this.lead(m);
    const own = this.coversOf(m);
    const near = this.leash(m.u.id)?.fire || Infinity;
    const goals: { foe: Man<U>; score: number }[] = [];
    for (const foe of list) {
      if (foe.s.side === m.s.side || foe.s.hp <= 0 || (!free && foe.u.id !== m.s.target)) continue;
      const d = Math.hypot(foe.at!.x - m.at!.x, foe.at!.y - m.at!.y);
      if (!within(rank, m.at!, foe.at!) || (d > near && foe.u.id !== m.s.target) || beneath(combat, m.at!, foe.at!) || !inView(combat, own, m.at!, foe.at!)) continue;
      const p = chance(combat, rank, m.at!, foe.at!, this.coversOf(foe), foe.s.phase === 'aim', { lead });
      const hit = wound(combat, rank.damage, rank.pierce, foe.rank?.armor ?? 0) * (m.rule.against?.[foe.rule.role] ?? 1) * (flame && timber(foe.rule) && !this.ablaze(foe.u) ? LURE : 1);
      const done = (planned.get(foe.u.id) ?? 0) >= foe.s.hp;
      goals.push({ foe, score: foe.u.id === m.s.target ? 1e6 : p * Math.min(hit, foe.s.hp) * (hit >= foe.s.hp ? 1.5 : 1) * (done ? 0.2 : 1) });
    }
    goals.sort((a, b) => b.score - a.score || a.foe.u.id - b.foe.u.id);
    const top = (x: number, y: number): number => this.field.top(x, y);
    for (const { foe } of goals) if (clear(top, m.at!, foe.at!, bend(rank, m.at!, foe.at!, arc))) return { foe, blind: false };
    // Zkušený lučištník střílí přes překážku na toho, na koho právě míří někdo z oddílu.
    if (!this.skilled(m.u, 'pres_hradbu')) return null;
    const seen = new Set(this.squads.squad(m.u.id)?.members.flatMap((id) => { const o = this.men.get(id)?.s; return o?.foe !== undefined && !o.blind ? [o.foe] : []; }));
    for (const { foe } of goals) if (seen.has(foe.u.id) && clear(top, m.at!, foe.at!, OVER)) return { foe, blind: true };
    return null;
  }
  /** Dá se z místa střílet na určené místo? */
  covers(gun: Reach, arc: number, a: At, b: At): boolean {
    return within(gun, a, b) && !beneath(this.combat, a, b) && [arc, OVER].some((k) => clear((x, y) => this.field.top(x, y), a, b, k));
  }
  /** Střílí na určené místo, ať tam někdo je, nebo ne. false = odsud na něj nedostřelí. */
  private shell(m: Man<U>, spot: At): boolean {
    const { u, s, rule } = m;
    const gun = this.gun(u)!;
    const shot = rule.shot!;
    const flat = bend(gun, m.at!, spot, shot.arc);
    if (s.phase === 'load') {
      if (s.wait > 0) { s.look = this.toward(m.at!, spot); return true; }
      if (!this.covers(gun, flat, m.at!, spot) || !inView(this.combat, this.coversOf(m), m.at!, spot)) return false;
      s.phase = s.salvo === undefined ? 'aim' : 'ready';
      s.wait = shot.aim * (this.skilled(u, 'rychle_kryti') ? this.combat.skills.quickAim : 1);
    }
    delete s.foe; delete s.blind;
    s.alert = Math.max(s.alert, 1);
    this.turn(m, spot);
    if (s.phase === 'ready' || s.wait > 0) return true;
    const n = ++this.count;
    const [f, r] = [hash(u.id, n, 1) * Math.PI * 2, SCATTER * (flat > shot.arc ? WILD : 1) * Math.sqrt(hash(u.id, n, 2))];
    const [x, y] = [spot.x + Math.cos(f) * r, spot.y + Math.sin(f) * r];
    const arc = clear((i, j) => this.field.top(i, j), m.at!, spot, flat) ? flat : OVER;
    this.launch(m, n, { x, y, h: Math.max(spot.h, this.field.top(x, y)) + 0.02 }, arc, null);
    s.phase = 'load';
    s.wait = gun.reload;
    return true;
  }
  private toward(a: At, b: At): [number, number] { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / d, (b.y - a.y) / d]; }
  private launch(m: Man<U>, id: number, to: At, arc: number, hit: number | null, rank = this.rank(m.u)!, through = false, fire?: number): void {
    const a = m.at!;
    this.shots.push({ id, missile: m.rule.shot?.missile ?? 'strela', from: { ...a, h: a.h + EYE + (m.rule.mounted ? SADDLE : 0) }, to, arc, age: 0, time: Math.max(0.05, (Math.hypot(to.x - a.x, to.y - a.y) * (1 + arc)) / this.combat.shooting.speed), ...(fire ? { fire } : {}), flame: fire ? 1 : !this.flaming(m.u) ? 0 : this.skilled(m.u, 'zapalne_sipy') ? 2 : 1, by: m.u.id, hit, damage: rank.damage, pierce: rank.pierce, through: through || this.skilled(m.u, 'prustrel'), ...(hit === null && m.s.spot ? { spot: true } : {}) });
    this.active = true;
  }
  /** Vystřelí stroj na místo. */
  fling(by: number, gun: RankRule, { missile, arc }: Gun, from: At, to: At, extra: Partial<Shot>): void {
    this.shots.push({ id: ++this.count, missile, from, to, arc, age: 0, time: Math.max(0.2, (Math.hypot(to.x - from.x, to.y - from.y) * (1 + arc)) / (this.combat.shooting.speed * (missile === 'strela' ? 1 : 0.55))), flame: 0, by, hit: null, damage: gun.damage, pierce: gun.pierce, through: false, ...extra });
    this.active = true;
  }
  /** Kámen zraní každého soupeře kolem dopadu, nejvíc uprostřed, a otluče stavbu. */
  private burst(o: Shot): void {
    this.crashes.push({ at: { ...o.to }, age: 0, stopped: false });
    const by = this.men.get(o.by);
    for (const m of [...this.men.values()]) {
      if (!m.at || m.s.hp <= 0 || m.s.side === by?.s.side || Math.abs(m.at.h - o.to.h) > 0.9) continue;
      const d = Math.hypot(m.at.x - o.to.x, m.at.y - o.to.y);
      if (d <= o.splash!) this.wounds(by?.u ?? null, m, wound(this.combat, o.damage, o.pierce, m.rank?.armor ?? 0) * (by?.rule.against?.[m.rule.role] ?? 1) * (1 - 0.6 * (d / o.splash!)));
    }
    if (o.foul) this.clouds.push({ at: { ...o.to, h: o.to.h }, age: 0, foul: o.foul });
    if (o.wreck) this.field.batter?.(o.to.x, o.to.y, o.wreck);
  }
  /** Koho zasáhne střela, která dopadla na určené místo naslepo. */
  private grazed(o: Shot): Man<U> | null {
    const by = this.men.get(o.by);
    let best: Man<U> | null = null;
    let near = GRAZE;
    for (const m of this.men.values()) {
      if (!m.at || m.s.hp <= 0 || m.s.side === by?.s.side || Math.abs(m.at.h - o.to.h) > 0.5) continue;
      const d = Math.hypot(m.at.x - o.to.x, m.at.y - o.to.y);
      if (d < near) { near = d; best = m; }
    }
    return best && hash(o.id, o.by, 9) < 1 - cover(this.combat, this.coversOf(best), { ...o.from, h: o.from.h - EYE }, best.at!, best.s.phase === 'aim') ? best : null;
  }
  /** O zásahu se rozhodne při výstřelu, zranění přijde s dopadem. */
  hurl(m: Man<U>, foe: Man<U>, rank: Aimed, shot: Gun, through = false, fire?: number): void {
    const { combat } = this;
    const [a, b] = [m.at!, foe.at!];
    const arc = m.s.blind ? OVER : bend(rank, a, b, shot.arc);
    const n = ++this.count;
    // Než stihl namířit, mohl se cíl schovat; pak střela letí do zábrany.
    const p = m.s.blind || clear((x, y) => this.field.top(x, y), a, b, arc)
      ? chance(combat, rank, a, b, this.coversOf(foe), foe.s.phase === 'aim', { lead: this.lead(m), blind: m.s.blind === true, sure: m.s.target === foe.u.id && this.skilled(m.u, 'pevna_ruka') }) : 0;
    const riding = m.still || this.can(m, 'strelba_vzad') ? 1 : shot.riding ?? 1;
    const hit = hash(m.u.id, n, 1) < p * riding * (foe.behavior.dodge?.(foe, (k) => this.can(foe, k)) ?? 1);
    const d = Math.max(0.1, Math.hypot(b.x - a.x, b.y - a.y));
    const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
    let to: At = { ...b, h: b.h + CHEST };
    if (!hit) {
      // Mine těsně vedle, před cílem nebo kousek za ním.
      const [side, on] = [(hash(m.u.id, n, 2) < 0.5 ? -1 : 1) * (0.14 + 0.3 * hash(m.u.id, n, 4)), hash(m.u.id, n, 5) * 1.1 - 0.35];
      const [x, y] = [b.x + ux * on - uy * side, b.y + uy * on + ux * side];
      to = { x, y, h: this.field.top(x, y) + 0.02 };
      if (to.h > a.h + EYE + 0.4 && to.h > b.h + 0.6) to = { x: b.x - ux * 0.2, y: b.y - uy * 0.2, h: b.h + 0.05 };
    }
    this.launch(m, n, hit && foe.rule.mounted ? { ...to, h: to.h + SADDLE } : to, arc, hit ? foe.u.id : null, rank, through, fire);
  }
  private fly(dt: number): void {
    const { combat } = this.rules();
    this.shots = this.shots.filter((o) => {
      const flying = o.age < o.time;
      o.age += dt;
      if (!flying || o.age < o.time) return o.age < o.time + STUCK;
      if (o.flame) this.flare(o);
      if (o.splash) { this.burst(o); return true; }
      if (o.hit === null && !o.spot) return true;
      const foe = o.hit === null ? this.grazed(o) : this.men.get(o.hit);
      if (!foe && o.hit === null) return true;
      const from = this.men.get(o.by);
      const by = from?.u ?? null;
      if (!foe || foe.s.hp <= 0) return false;
      const amount = wound(combat, o.damage, o.pierce, foe.rank?.armor ?? 0) * (from?.rule.against?.[foe.rule.role] ?? 1);
      this.wounds(by, foe, amount);
      if (o.through) this.behind(o, foe, by);
      return false;
    });
  }
  /** Zápalný šíp dopadl: může chytnout místo pod ním, nebo s menší pravděpodobností stroj, do kterého se zabodl. */
  private flare(o: Shot): void {
    const { shooting, blaze } = this.combat;
    if (hash(o.id, o.by, 7) < (o.fire ?? shooting.kindle * o.flame)) this.field.ignite(o.to.x, o.to.y);
    const hit = o.hit === null ? undefined : this.men.get(o.hit);
    const m = hit ?? [...this.men.values()].find((e) => e.at && Math.hypot(e.at.x - o.to.x, e.at.y - o.to.y) < (o.splash ?? SINGE) + (e.rule.ship?.beam ?? 0) / 2 && o.to.h - e.at.h < (timber(e.rule) ?? -1));
    if (m && timber(m.rule) && m.s.hp > 0) this.singe(m.u, hash(o.id, o.by, 8), o.fire === undefined ? blaze.hit * o.flame : o.fire * 0.4);
  }
  /** Šipka projde a zasáhne ještě toho, kdo stojí těsně za prvním. */
  private behind(o: Shot, first: Man<U>, by: Fighter | null): void {
    const { combat } = this.rules();
    const d = Math.max(0.1, Math.hypot(o.to.x - o.from.x, o.to.y - o.from.y));
    const [ux, uy] = [(o.to.x - o.from.x) / d, (o.to.y - o.from.y) / d];
    let best: Man<U> | null = null;
    let near = 1.2;
    for (const m of this.men.values()) {
      if (m === first || !m.at || m.s.hp <= 0 || m.s.side !== first.s.side || Math.abs(m.at.h - o.to.h + CHEST) > 0.4) continue;
      const [dx, dy] = [m.at.x - o.to.x, m.at.y - o.to.y];
      const on = dx * ux + dy * uy;
      if (on > 0.05 && on < near && Math.abs(dx * uy - dy * ux) < 0.2) { near = on; best = m; }
    }
    if (best) this.wounds(by, best, wound(combat, o.damage, o.pierce, best.rank?.armor ?? 0) * combat.skills.through);
  }
}
