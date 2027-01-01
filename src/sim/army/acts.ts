import { hash } from '../hash';
import type { Battle } from './battle';
import { type At, type Fighter, has, HOLD_FIRE, STAY } from './field';
import type { Role } from '../rules';
import { wound } from './shooting';
import type { Act, Man } from './unit';

/** Co vojáci v boji umějí. Druh jednotky si z toho poskládá svoje chování. */

/** Jak často se rozhlíží po soupeři. */
const LOOK = 1 / 3;
/** Jak daleko od soupeře ještě zrychlí. */
const RUSH = 4.5;
/** Jak dlouho se nezkouší soupeř, ke kterému nevede cesta. */
const SHUN = 5;
const gap = (a: At, b: At): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Jsou na stejné úrovni, takže na sebe dosáhnou? */
const level = (a: At, b: At): boolean => Math.abs(a.h - b.h) <= 0.45;
const foes = <U extends Fighter>(b: Battle<U>, m: Man<U>): Man<U>[] => b.list.filter((o) => o.s.side !== m.s.side && o.s.hp > 0);
const nearest = <U extends Fighter>(b: Battle<U>, m: Man<U>, far: number, ok: (o: Man<U>) => boolean = () => true): Man<U> | null => {
  let best: Man<U> | null = null;
  let near = far;
  for (const o of b.list) {
    if (o.s.side === m.s.side || o.s.hp <= 0 || !level(o.at!, m.at!)) continue;
    const d = gap(o.at!, m.at!);
    if (d <= near && ok(o)) { near = d; best = o; }
  }
  return best;
};

/** Střílí na toho, koho nejspíš zasáhne; kdo neumí střílet za jízdy, musí stát. */
export const shoot: Act = (b, m, dt) => (m.still || (m.rule.shot?.riding !== undefined && !m.busy)) && b.shoot(m, dt);

/** Bije se s nejbližším, na koho dosáhne. passing = i toho, koho jen míjí. */
const fighting = (passing: string | null): Act => (b, m, dt) => {
  if (!m.still && !m.s.own && !m.s.retreat && !(passing && !m.busy && b.can(m, passing))) return false;
  const arm = b.arm(m);
  const t = m.s.target === undefined ? null : b.men.get(m.s.target);
  const foe = t?.at && t.s.hp > 0 && level(t.at, m.at!) && gap(t.at, m.at!) <= arm ? t : nearest(b, m, arm);
  if (!foe) return false;
  // Kdo doběhl, zastaví; ostatní se bijí a jdou dál.
  if (m.s.own && !m.s.wheel && gap(foe.at!, m.at!) < arm * 0.75) b.stop(m);
  if (m.still || m.s.own) b.turn(m, foe.at!);
  b.rest(m.s);
  m.s.stab = true;
  b.strike(m, foe, dt);
  return true;
};
export const fight: Act = fighting(null);
export const fightPassing = (skill: string): Act => fighting(skill);

/** Vyrazí na soupeře: na určený cíl odkudkoli, jinak sám jen na toho, koho má na dohled a nemá zakázaný útok. */
const chasing = (only?: Role): Act => (b, m, dt) => {
  const { s, u } = m;
  if (m.busy || (!m.still && !s.own)) return false;
  if (s.wheel) { if (!m.still) return true; delete s.wheel; }
  if (has(s, STAY) || b.lined(m)) {
    if (s.own) b.stop(m);
    // Kdo má držet místo, se aspoň otočí za soupeřem, aby ho štít kryl.
    const near = s.alert > 0 ? nearest(b, m, 10) : null;
    if (near) b.turn(m, near.at!);
    return false;
  }
  s.next -= dt;
  if (s.next > 0) return s.own === true && !only;
  s.next = LOOK * (0.8 + 0.4 * hash(u.id, Math.floor(b.clock * 30), 3));
  const t = s.target === undefined ? undefined : b.men.get(s.target);
  let pool: Man<typeof u>[];
  const zeal = b.leash(u.id);
  const far = Math.max(m.rule.sight ?? 5, zeal?.reach ?? 0);
  if (s.back && m.still) { delete s.back; delete s.home; }
  if (t?.at) {
    // Rozkaz platí na celý oddíl, ke kterému cíl patří; každý si vybere nejbližšího.
    const mates = new Set(b.squads.squad(t.u.id)?.members ?? [t.u.id]);
    pool = foes(b, m).filter((o) => mates.has(o.u.id));
  } else pool = !has(s, HOLD_FIRE) && b.open(m) ? foes(b, m).filter((o) => b.within(m, o)) : [];
  if (only) { pool = pool.filter((o) => o.rule.role === only); if (pool.length === 0) { if (zeal && s.own && s.prey !== undefined) goBack(b, m); return false; } }
  const busy = new Map<number, number>();
  for (const o of b.list) if (o !== m && o.s.side === s.side && o.s.prey !== undefined) busy.set(o.s.prey, (busy.get(o.s.prey) ?? 0) + 1);
  const cost = (o: Man<typeof u>): number => gap(o.at!, m.at!) + 0.5 * (busy.get(o.u.id) ?? 0) - (o.u.id === s.prey ? 0.7 : 0) + 2 * Math.abs(o.at!.h - m.at!.h);
  pool.sort((p, q) => cost(p) - cost(q) || p.u.id - q.u.id);
  for (const foe of pool.slice(0, 3)) {
    if (b.shunned(m, foe)) continue;
    const end = b.field.node(foe.u);
    if (s.own && !m.still && s.prey === foe.u.id && s.preyAt === end) { hurry(b, m, foe); return !only; }
    const path = b.field.route(u, (n) => n === end, end);
    if (!path || (!t && path.length > far * 1.6 + 2)) { b.shun(m, foe, SHUN); continue; }
    s.prey = foe.u.id;
    s.preyAt = end;
    s.alert = b.ALERT;
    if (path.length === 0) {
      // Je na stejném čtverci: přistoupí na místo, odkud dosáhne.
      const seats = b.field.seats(end);
      const arm = b.arm(m) * 0.9;
      const good = seats?.map((p, i) => ({ i, d: gap(p, foe.at!), me: gap(p, m.at!) })).filter((p) => p.d > 0.18 && p.d < arm).sort((p, q) => p.me - q.me || p.i - q.i)[0];
      if (good) b.field.send(u, [], good.i);
      return false;
    }
    s.home ??= { at: m.at!, node: b.field.node(u) };
    s.own = s.strayed = true;
    delete s.back;
    b.field.send(u, path, undefined);
    hurry(b, m, foe);
    return !only;
  }
  // Nikdo na dosah, nebo je soupeř už moc daleko: zpátky na své místo.
  if (zeal && goBack(b, m)) return !only;
  if (s.own) b.stop(m);
  return false;
};
function goBack<U extends Fighter>(b: Battle<U>, m: Man<U>): boolean {
  const { s, u } = m;
  if (!s.home) return false;
  if (s.back && !m.still) return true;
  delete s.prey; delete s.rush;
  const { node, at } = s.home;
  const path = gap(at, m.at!) < 0.8 ? null : b.field.route(u, (n) => n === node, node);
  if (!path?.length) { delete s.home; delete s.back; return false; }
  b.field.send(u, path, undefined);
  s.own = s.back = true;
  return true;
}
export const chase: Act = chasing();
/** Vyráží zblízka jen na jeden druh soupeřů a cestou se může věnovat i něčemu dalšímu, třeba střílet. */
export const hunt = (role: Role): Act => chasing(role);
function hurry<U extends Fighter>(b: Battle<U>, m: Man<U>, foe: Man<U>): void {
  const fast = (m.rule.charge?.gallop ?? 1) * (m.behavior.rush?.(m, (k) => b.can(m, k)) ?? 1);
  if (fast > 1 && gap(foe.at!, m.at!) < RUSH) m.s.rush = fast; else delete m.s.rush;
}

/** Nájezd: kdo má dost dlouhý rozjezd, vrazí do prvního před sebou, ať jede sám, nebo na rozkaz. after = co udělá po nárazu. */
export const charge = (after?: <U extends Fighter>(b: Battle<U>, m: Man<U>, foe: Man<U>, fell: boolean) => void): Act => (b, m) => {
  const { s, rule, rank } = m;
  const c = rule.charge;
  if (!c || !rank?.charge || m.still || m.busy) return false;
  const need = m.behavior.runUp?.((k) => b.can(m, k)) ?? 1;
  if ((s.dash ?? 0) < c.from * need || !s.way) return false;
  const foe = nearest(b, m, b.arm(m), (o) => { const d = gap(o.at!, m.at!) || 1; return ((o.at!.x - m.at!.x) * s.way![0] + (o.at!.y - m.at!.y) * s.way![1]) / d > 0.35 || d < 0.25; });
  if (!foe) return false;
  const full = Math.min(1, s.dash! / (c.full * need));
  s.look = s.way;
  const clash = b.clash(m, foe);
  const met = foe.behavior.met?.(clash) ?? 0;
  s.dash = 0;
  if (met > 0) b.wounds(foe.u, m, met * full * (foe.rule.against?.[rule.role] ?? 1) * 0.5);
  const armor = foe.rank?.armor ?? 0;
  const power = wound(b.combat, rank.charge * full, c.pierce, armor) * (rule.against?.[foe.rule.role] ?? 1) * (met > 0 ? 0.25 : 1);
  b.wounds(m.u, foe, power);
  m.s.alert = b.ALERT;
  if (s.drive) { delete s.drive; s.own = true; s.next = 0; }
  if (met === 0) { b.rest(foe.s); foe.s.wait = Math.max(foe.s.wait, 0.8); }
  b.impact(m, foe, power, met > 0);
  if (s.hp > 0) after?.(b, m, foe, foe.s.hp <= 0);
  return true;
};
/** Projede dál a obloukem se vrátí k dalšímu nájezdu. */
export function rideOn<U extends Fighter>(b: Battle<U>, m: Man<U>, away: number): void {
  const w = m.s.way;
  if (!w || has(m.s, STAY) || !(m.s.own || m.still)) return;
  if (b.leave(m, w, away)) m.s.wheel = true;
}

/** V řadě kopí stojí a míří dopředu, ať se děje cokoli. */
export const hold: Act = (b, m) => { if (b.lined(m)) { const d = b.facing(m); m.s.look = d; b.field.face(m.u, ...d); } return false; };

/** Ujíždí před každým, kdo se dostal moc blízko a nestřílí. */
export const evade: Act = (b, m) => {
  const { rule: { evade: e }, s } = m;
  if (!e || m.busy || has(s, STAY) || !b.open(m) || (!m.still && !s.own)) return false;
  if (s.own && !m.still) return false;
  const foe = nearest(b, m, e.when, (o) => o.rule.shot === undefined && o.rule.ranks !== undefined);
  if (!foe) return false;
  // Pryč od všech, kdo jsou poblíž; bližší váží víc.
  let [dx, dy] = [0, 0];
  for (const o of foes(b, m)) { const d = gap(o.at!, m.at!); if (d < 5 && !o.rule.shot) { dx += (m.at!.x - o.at!.x) / (d * d + 0.1); dy += (m.at!.y - o.at!.y) / (d * d + 0.1); } }
  const d = Math.hypot(dx, dy) || 1;
  b.leave(m, [dx / d, dy / d], e.away);
  return false;
};
