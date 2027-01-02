import type { Army, Fighter } from '../sim/army/army';
import type { Place } from '../sim/army/holders';
import type { SideRule } from '../sim/rules';

/** Co znamená klik v nástroji Postavy, společné rovné mapě i křivé síti. */

/** Všichni z pluku nebo z oddílu postavy, nebo jen ona. */
export const mates = <U extends Fighter>(army: Army<U>, id: number): number[] => army.mates(id);

/** Kdo má poslouchat po kliknutí na postavu; null = klik patří místu, na kterém stojí. Klik vybere celý pluk, další klik oddíl a další jen toho jednoho. */
export function choose<U extends Fighter>(army: Army<U>, now: readonly number[], id: number, shift: boolean): number[] | null {
  const all = mates(army, id);
  if (shift) {
    if (!now.includes(id)) return [...now, ...all.filter((n) => !now.includes(n))];
    const rest = now.filter((n) => n !== id);
    return rest.length > 0 ? rest : null;
  }
  if (!now.includes(id)) return all;
  const squad = army.squadOf(id)?.members;
  if (squad && now.length > squad.length && squad.every((n) => now.includes(n))) return [...squad];
  return now.length > 1 ? [id] : null;
}
/** Kolikrát za sebou se rychle kliklo na tutéž postavu. */
export class Taps {
  private last = { id: -1, x: 0, y: 0, at: -Infinity, n: 0 };
  hit(e: PointerEvent, id: number | null): number {
    const { last } = this;
    const again = this.again(e, id);
    this.last = { id: id ?? -1, x: e.clientX, y: e.clientY, at: e.timeStamp, n: again ? last.n + 1 : 1 };
    return this.last.n;
  }
  /** Byl by tohle dvojklik? */
  again(e: PointerEvent, id: number | null): boolean {
    const { last } = this;
    return id !== null && id === last.id && e.timeStamp - last.at < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 7;
  }
}
/** Dvojklik vybere všechny své na tomtéž čtverci, trojklik všechny stejného druhu, kteří jsou na obrazovce. null = klik byl jen jeden. */
export function many<U extends Fighter>(army: Army<U>, taps: number, on: U, beside: readonly U[], seen: readonly { u: U }[]): number[] | null {
  if (taps < 2) return null;
  const same = taps === 2 ? beside : seen.map((o) => o.u).filter((u) => u.kind === on.kind);
  return [...new Set([on, ...same.filter((u) => army.side(u) === army.side(on))].map((u) => u.id))];
}
/** Míří klik na soupeře? Útočit umějí jen vojáci; dělníkům klik soupeře jen vybere. */
export function attacks<U extends Fighter>(army: Army<U>, squad: readonly U[], foe: U): boolean { return squad.some((u) => army.able(u) && army.side(u) !== army.side(foe)) && squad.every((u) => army.side(u) !== army.side(foe)); }

/** Klik na vlastní loď s vybranými pěšáky znamená nalodit se; když už tam všichni jsou, klik loď vybere. */
export function embarks<U extends Fighter>(army: Army<U>, squad: readonly U[], to: U): boolean {
  return army.ship(to) && squad.length > 0 && squad.every((u) => army.side(u) === army.side(to)) && squad.some((u) => !army.ship(u) && !army.engine(u) && !army.aboard(u));
}
/** Kdo bránu drží, když vybraným nepatří; null = smí ji otevřít i zavřít. */
export function guarded<U extends Fighter>(army: Army<U>, squad: readonly U[], place: Place | null, sides: readonly SideRule[]): string | null {
  const side = place && army.holders().get(place.key)?.side;
  if (side === null || side === undefined || squad.length === 0 || squad.some((u) => army.side(u) === side)) return null;
  return `Bránu drží ${sides[side]!.name.toLowerCase()} strana, nejdřív ji musíš dobýt.`;
}
/** Co se v panelu ukazuje; změní se jen s něčím, co je na něm vidět. */
export function panelKey<U extends Fighter>(army: Army<U>, squad: readonly U[], count: number): string {
  return `${count};${squad.map((u) => { const s = army.soldier(u); const q = army.squadOf(u.id); const t = army.troopOf(u.id); return [u.id, t?.id, t?.shape, t?.depth, t?.zeal.reach, t?.zeal.stray, t?.zeal.fire, s.retreat, JSON.stringify(army.siege.state(u)), JSON.stringify(army.fleet.state(u)), squad.length === 1 ? Math.ceil(army.care.state(u)?.left ?? -1) : army.care.state(u)?.left === 0, army.care.burns(u), s.aboard, s.boards, t?.members.length, s.side, Math.ceil(s.hp), s.rank, Math.floor(s.xp), s.orders, q?.id, q?.shape, q?.members.length].join('.'); }).join()}`;
}
/** Drží hráč něco v panelu? Pak se nesmí překreslit, jinak by se klik ztratil. */
export const panelHeld = (): boolean => document.querySelector('#options input[type="range"]:active, #options button:active, #options label:active, #options select:focus') !== null;
