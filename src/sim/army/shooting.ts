import type { CombatRules, RankRule } from '../rules';
import type { At, Cover } from './field';

/** Počty střelby bez náhody a bez světa, aby šly zkoušet samostatně. */

/** Výška postavy, odkud se střílí a kam se míří, nad nohama. */
export const [BODY, EYE, CHEST] = [0.38, 0.27, 0.2] as const;

/** Dostřel na rovině ve čtvercích: kam se dá dobře mířit, kam až střela doletí a jak blízko už se střílet nedá. */
export interface Reach { range: number; far?: number; least?: number }
export interface Zones { least: number; aimed: number; far: number }
/**
 * Dostřel s převýšením dh podle šikmého vrhu. Střela vypuštěná pod 45° doletí na rovině R = v²/g, na místo o dh níž R·√(1 + 2·dh/R).
 * Stejně se natáhne nebo zkrátí i vzdálenost, na kterou se dá dobře mířit.
 */
export function zones({ range, far = range, least = 0 }: Reach, dh: number): Zones {
  const k = Math.sqrt(Math.max(0, 1 + (2 * dh) / far));
  return { least, aimed: range * k, far: far * k };
}
/** Je cíl v dostřelu? */
export function within(gun: Reach, from: At, to: At): boolean { const d = Math.hypot(from.x - to.x, from.y - to.y); const z = zones(gun, from.h - to.h); return d <= z.far && d >= z.least; }
/** Oblouk při střelbě na největší dálku: pod 45° je vrchol ve čtvrtině vzdálenosti. */
const LOB = 0.25;
export const bend = (gun: Reach, from: At, to: At, arc: number): number => (Math.hypot(from.x - to.x, from.y - to.y) > zones(gun, from.h - to.h).aimed ? Math.max(arc, LOB) : arc);
/** Stojí cíl moc blízko pod střelcem? K patě vlastní hradby se vyklonit nedá, tu musí krýt někdo odjinud. */
export function beneath({ shooting: s }: CombatRules, from: At, to: At): boolean {
  return from.h - to.h > 0.5 && from.h + EYE - to.h - CHEST > s.steep * Math.hypot(to.x - from.x, to.y - from.y);
}
/** Jaký díl postavy zakrývá zábrana před střelou, která klesá o slope na čtverec. */
export function hidden({ covers }: CombatRules, c: Cover, slope: number, aiming: boolean): number {
  const r = covers[c.kind];
  return Math.min(c.most ?? r.max, Math.max(0, ((aiming ? r.aim : r.hide) - (c.gap ?? r.gap) * slope) / BODY));
}
/** Nejlepší kryt cíle proti střelci; zábrana platí jen z té strany, kde opravdu je. */
export function cover(rules: CombatRules, covers: readonly Cover[], from: At, to: At, aiming: boolean): number {
  const [dx, dy] = [from.x - to.x, from.y - to.y];
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const slope = (from.h + EYE - to.h - CHEST) / d;
  return covers.reduce((best, c) => (c.dir && (c.dir[0] * dx + c.dir[1] * dy) / d < 0.3 ? best : Math.max(best, hidden(rules, c, slope, aiming))), 0);
}
/** Je ze střílny tím směrem vidět? Dovnitř, mimo zeď, ano. */
export function inView(rules: CombatRules, covers: readonly Cover[], from: At, to: At): boolean {
  const d = Math.max(0.01, Math.hypot(to.x - from.x, to.y - from.y));
  const slits = covers.flatMap((c) => { const { view } = rules.covers[c.kind]; return view && c.dir ? [[(c.dir[0] * (to.x - from.x) + c.dir[1] * (to.y - from.y)) / d, Math.cos((view * Math.PI) / 180)] as const] : []; });
  return slits.every(([k]) => k <= 0) || slits.some(([k, least]) => k >= least);
}
export interface Aim { /** Střelec s určeným cílem a pevnou rukou neztrácí přesnost s dálkou. */ sure?: boolean; /** Velení hejtmana. */ lead?: number; /** Střílí naslepo přes překážku. */ blind?: boolean }
/** Šance na zásah; 0 = nedostřelí. */
export function chance(rules: CombatRules, gun: Reach & Pick<RankRule, 'accuracy'>, from: At, to: At, covers: readonly Cover[], aiming: boolean, o: Aim = {}): number {
  const d = Math.hypot(from.x - to.x, from.y - to.y);
  const { least: near, aimed, far } = zones(gun, from.h - to.h);
  if (d > far || d < near) return 0;
  const { falloff, lob, least, most } = rules.shooting;
  // Do dobře mířitelné vzdálenosti přesnost klesá zvolna, za ní rychle až na podíl lob.
  const edge = o.sure ? 1 : 1 - falloff;
  const keep = d > aimed ? edge + (Math.min(lob, edge) - edge) * ((d - aimed) / (far - aimed)) : o.sure ? 1 : 1 - falloff * (d / aimed) ** 2;
  const p = (gun.accuracy + (o.lead ?? 0)) * keep * (1 - cover(rules, covers, from, to, aiming)) * (o.blind ? rules.skills.blind : 1);
  return Math.min(most, Math.max(least, p));
}
export const wound = ({ shooting: s }: CombatRules, damage: number, pierce: number, armor: number): number => Math.max(s.leastDamage, damage - Math.max(0, armor - pierce) * s.armor);

/** Výška střely v části t dráhy od 0 do 1; vrchol oblouku je arc × vzdálenost. */
export const flight = (from: At, to: At, arc: number, t: number): number => from.h + (to.h - from.h) * t + 4 * arc * Math.hypot(to.x - from.x, to.y - from.y) * t * (1 - t);
/** Letí střela volně? Kousek u střelce a u cíle se nepočítá, tam rozhoduje kryt. */
export function clear(top: (x: number, y: number) => number, a: At, b: At, arc: number): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const [from, to] = [{ ...a, h: a.h + EYE }, { ...b, h: b.h + CHEST }];
  for (let s = 0.4; s < d - 0.35; s += 0.2) { const t = s / d; if (top(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) > flight(from, to, arc, t)) return false; }
  return true;
}
