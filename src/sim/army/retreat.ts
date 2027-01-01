import type { UnitRule } from '../rules';
import type { At, Battlefield, Fighter, Soldier } from './field';

/**
 * Jak se dostat od soupeře. Ústup je pomalý a čelem k nepříteli: kdo je v boji, kryje se a couvá, střelci mimo dosah mečů se zastavují
 * a kryjí ostatní. Úprk je, co nohy stačí, bez ohlížení a bez střelby. Kam, to si vyberou sami, dokud jim hráč neukáže místo.
 */
export type Flight = 'withdraw' | 'flee';
interface Party { ids: number[]; how: Flight; goal: number; /** Místo určil hráč. */ chosen: boolean; next: number }

/** Jak daleko od soupeře už je klid a na kolik uzlů se hledá cesta pryč. */
const SAFE: Record<Flight, number> = { withdraw: 9, flee: 12 };
const AWAY: Record<Flight, number> = { withdraw: 9, flee: 15 };
/** Jak blízko smí být soupeř s mečem, aby střelec ještě zůstal a kryl ostatní. */
const COVER = 3.2;
/** Kudy kolem soupeře se neutíká. */
const SHY = 1.4;
const BEAT = 0.4;
const gap = (a: At, b: At): number => Math.hypot(a.x - b.x, a.y - b.y);

export interface RetreatHost<U extends Fighter> {
  rule(u: U): UnitRule;
  /** Na jakou vzdálenost dostřelí; 0 = nestřílí. */ range(u: U): number;
  /** Pošle je společně na místo čelem daným směrem. */ walk(us: readonly U[], goal: number, facing: number): string | null;
}

export class Retreats<U extends Fighter> {
  private parties: Party[] = [];
  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly host: RetreatHost<U>) {}

  clear(): void { this.parties = []; }
  /** Kdo dostal jiný rozkaz, ten už neustupuje. */
  forget(us: readonly U[]): void {
    for (const u of us) { const s = this.soldier(u); delete s.retreat; delete s.cover; }
    const ids = new Set(us.map((u) => u.id));
    for (const p of this.parties) p.ids = p.ids.filter((id) => !ids.has(id));
    this.parties = this.parties.filter((p) => p.ids.length > 0);
  }
  /** Soupeři, kteří jsou vidět; sword = jen ti, kdo bojují zblízka. */
  private foes(side: number, sword = false): At[] {
    return this.field.people().flatMap((o) => { const s = this.soldier(o); const r = this.host.rule(o); const a = s.side === side || s.hp <= 0 || (sword && (r.shot || !r.ranks)) ? null : this.field.at(o); return a ? [a] : []; });
  }
  private where(u: U): At { return this.field.at(u) ?? this.field.middle(this.field.node(u)); }

  /** Vyrazí pryč od soupeře; goal = kam ukázal hráč. */
  start(us: readonly U[], how: Flight, goal?: number): string | null {
    const [first] = us;
    if (!first) return null;
    this.forget(us);
    const foes = this.foes(this.soldier(first).side);
    const to = goal ?? (foes.length > 0 ? this.haven(us, foes, how) : null);
    if (to === null) return foes.length === 0 ? 'Široko daleko není před kým ustupovat.' : 'Není kam ustoupit.';
    for (const u of us) this.soldier(u).retreat = how;
    const why = this.go(us, to, foes);
    if (!us.some((u) => this.field.left(u) > 0) && goal === undefined) { for (const u of us) delete this.soldier(u).retreat; return why ?? 'Není kam ustoupit.'; }
    this.parties.push({ ids: us.map((u) => u.id), how, goal: to, chosen: goal !== undefined, next: BEAT });
    return why;
  }
  private go(us: readonly U[], goal: number, foes: readonly At[]): string | null {
    const g = this.field.middle(goal);
    const near = [...foes].sort((a, b) => gap(a, g) - gap(b, g))[0];
    return this.host.walk(us, goal, near ? Math.atan2(near.y - g.y, near.x - g.x) : 0);
  }
  /** Nejlepší místo v dosahu: co nejdál od všech soupeřů a ne přes ně. */
  private haven(us: readonly U[], foes: readonly At[], how: Flight): number | null {
    const { field } = this;
    const at = us.map((u) => this.where(u));
    const mid = { x: at.reduce((n, a) => n + a.x, 0) / at.length, y: at.reduce((n, a) => n + a.y, 0) / at.length, h: 0 };
    const lead = [...us].sort((a, b) => gap(this.where(a), mid) - gap(this.where(b), mid) || a.id - b.id)[0]!;
    const rider = us.find((u) => this.host.rule(u).mounted);
    const from = field.node(lead);
    const close = (a: At): number => Math.min(...foes.map((f) => gap(f, a)));
    const deep = new Map([[from, 0]]);
    const here = close(field.middle(from));
    let [best, good] = [from, here];
    for (const n of deep.keys()) {
      const d = deep.get(n)!;
      if (d >= AWAY[how]) continue;
      for (const k of field.near(n)) {
        if (deep.has(k) || (rider && field.rides?.(rider, k) === false)) continue;
        const c = close(field.middle(k));
        // Kolem soupeře se neběží, leda by v tom člověk už stál.
        if (c < SHY && c < here) continue;
        deep.set(k, d + 1);
        const score = c - 0.12 * (d + 1);
        if (score > good) { good = score; best = k; }
      }
    }
    return best === from || good < here + 0.5 ? null : best;
  }

  /** Násobek rychlosti toho, kdo ustupuje nebo prchá. */
  gait(u: Fighter, rule: UnitRule, { run, back }: { run: number; back: number }): number | null {
    const how = this.soldier(u).retreat;
    return how === 'flee' ? Math.max(run, rule.charge?.gallop ?? 1) : how ? back : null;
  }

  step(dt: number, here: ReadonlyMap<number, U>, puffed: (u: U) => void): void {
    for (const p of [...this.parties]) {
      p.next -= dt;
      if (p.next > 0) continue;
      p.next = BEAT;
      const us = p.ids.flatMap((id) => here.get(id) ?? []);
      const end = (): void => { if (p.how === 'flee') us.forEach(puffed); this.forget(us); this.parties = this.parties.filter((o) => o !== p); };
      if (us.length === 0) { end(); continue; }
      const { side } = this.soldier(us[0]!);
      const foes = this.foes(side);
      const danger = Math.min(Infinity, ...us.flatMap((u) => foes.map((f) => gap(f, this.where(u)))));
      const moving = us.filter((u) => this.field.left(u) > 0);
      if (p.how === 'withdraw') this.covering(p, us, foes, moving.length > 0);
      if (danger > SAFE[p.how] && (!p.chosen || moving.length === 0)) { if (!p.chosen) for (const u of moving) this.field.send(u, [], undefined); end(); continue; }
      if (us.some((u) => this.field.left(u) > 0)) continue;
      // Došli, a soupeř jim je pořád v patách.
      const on = p.chosen ? null : this.haven(us, foes, p.how);
      if (on === null) { end(); continue; }
      p.goal = on;
      this.go(us, on, foes);
      if (!us.some((u) => this.field.left(u) > 0)) end();
    }
  }
  /** Střelci mimo ohrožení se zastaví a střílejí; jakmile se soupeř přiblíží, jdou za ostatními. */
  private covering(p: Party, us: readonly U[], foes: readonly At[], others: boolean): void {
    const swords = this.foes(this.soldier(us[0]!).side, true);
    const rest = us.some((u) => !this.soldier(u).cover && this.field.left(u) > 0);
    for (const u of us) {
      const range = this.host.range(u);
      if (range === 0) continue;
      const s = this.soldier(u);
      const a = this.where(u);
      const safe = swords.every((f) => gap(f, a) > COVER) && foes.some((f) => gap(f, a) <= range * 0.95);
      const left = this.field.left(u);
      if (safe && others && (s.cover ? rest : left > 0)) { if (left > 0) this.field.send(u, [], undefined); s.cover = true; continue; }
      if (!s.cover) continue;
      delete s.cover;
      const path = this.field.route(u, (n) => n === p.goal, p.goal);
      if (path?.length) this.field.send(u, path, undefined);
    }
  }
}
