import type { Army, Fighter } from '../sim/army/army';
import { power, roles } from '../sim/army/tuning';
import type { CombatRules, RankRule, Role, UnitRule } from '../sim/rules';
import { ROLES } from '../sim/rules';
import { el } from './dom';

/** Ukazatele vlastností postav: panel, editor a štítek nad postavou na mapě. Měřítko mají společné, takže se druhy dají porovnat okem. */
export const say = (v: number, digits = 1): string => v.toLocaleString('cs-CZ', { maximumFractionDigits: digits });
type Units = Record<string, UnitRule>;
interface Stat { name: string; title?: string; of(u: UnitRule, r: RankRule | undefined): number | undefined; text?(v: number): string; digits?: number }
const percent = (v: number): string => `${Math.round(v * 100)} %`;

const stats = (combat: CombatRules): Stat[] => [
  { name: 'Životy', of: (u, r) => r?.hp ?? u.hp },
  { name: 'Útok', title: 'Zranění za sekundu proti soupeři bez zbroje; střelci v půli dostřelu', of: (u, r) => (u.engine || u.ship ? undefined : power(combat, u, r)), text: (v) => `${say(v)}/s` },
  { name: 'Zbroj', of: (_, r) => r?.armor },
  { name: 'Rychlost', title: 'Čtverců za sekundu', of: (u, r) => r?.speed ?? u.speed, digits: 2 },
  { name: 'Přesný dostřel', title: 'Na kolik čtverců se dá dobře mířit', of: (u, r) => (u.shot ? r?.range : u.engine?.range), digits: 2 },
  { name: 'Dostřel', title: 'Kam až střela na rovině doletí; šance na zásah je tam malá', of: (u, r) => (u.shot ? (r?.range ?? 0) * (u.shot.far ?? 1) : u.engine?.far), digits: 2 },
  { name: 'Zásah', title: 'Zranění jednou ranou proti soupeři bez zbroje', of: (u) => u.engine?.damage },
  { name: 'Boření', title: 'Kolik ubere stavbě za sekundu s plnou obsluhou; dřevěná hradba vydrží asi 420, kamenná 1300', of: (u) => (u.engine?.wreck ? u.engine.wreck / u.engine.reload : undefined), text: (v) => `${say(v)}/s` },
  { name: 'Uveze', title: 'Kolik lidí se vejde na palubu; kůň zabere tři místa', of: (u) => u.ship?.cargo },
  { name: 'Ponor', title: 'Jak hlubokou vodu loď potřebuje, ve výšce patra čtverce', of: (u) => u.ship?.draft, digits: 2 },
  { name: 'Kryt', title: 'Jakou část střel zachytí bok lodi', of: (u) => u.ship?.rail, text: percent },
  { name: 'Nájezd', title: 'Zranění nárazem při plném rozjezdu', of: (_, r) => r?.charge },
  { name: 'Štít', title: 'Kolik střel zepředu zachytí', of: (_, r) => r?.shield, text: percent },
];

/** Pruh: plná část je hodnota, zelený konec je to, co přidá další úroveň. */
function bar(value: number, gain: number, most: number, color = ''): HTMLElement {
  const part = (cls: string, v: number): HTMLElement => { const e = el('i', { className: cls }); e.style.width = `${Math.min(100, Math.max(0, (v / most) * 100))}%`; return e; };
  const e = el('span', { className: 'track' }, part('now', Math.min(value, value + gain)), ...(gain !== 0 ? [part(gain > 0 ? 'gain' : 'loss', Math.abs(gain))] : []));
  if (color) (e.firstChild as HTMLElement).style.background = color;
  return e;
}
/** Hlavní vlastnosti jedné úrovně. next = ukázat i to, co změní další úroveň. */
export function statBars(units: Units, combat: CombatRules, kind: string, rank: number, next = false): HTMLElement {
  const u = units[kind]!;
  const [now, then] = [u.ranks?.[rank - 1], next ? u.ranks?.[rank] : undefined];
  return el('div', { className: 'stats' }, ...stats(combat).flatMap((s) => {
    const v = s.of(u, now);
    if (v === undefined) return [];
    const gain = then ? (s.of(u, then) ?? v) - v : 0;
    const most = Math.max(...Object.values(units).flatMap((o) => (o.ranks ?? [undefined]).map((r) => s.of(o, r) ?? 0)));
    const text = s.text ?? ((n: number): string => say(n, s.digits ?? 1));
    const change = Math.abs(gain) < 0.005 ? '' : ` ${gain > 0 ? '+' : '−'}${text(Math.abs(gain)).replace('/s', '')}`;
    return [el('span', { title: s.title ?? '' }, s.name), bar(v, change ? gain : 0, most || 1), el('b', {}, text(v), ...(change ? [el('em', { className: gain > 0 ? '' : 'less' }, change)] : []))];
  }));
}

/** Slovo k násobku útoku. */
export const grade = (k: number): { word: string; cls: string } => (k >= 1.15 ? { word: 'silný', cls: 'strong' } : k <= 0.87 ? { word: 'slabý', cls: 'weak' } : { word: 'běžný', cls: '' });
const times = (k: number): string => `×${say(k, 2)}`;

/** Útok proti každému typu soupeře na stejné úrovni: kolik rozdá a kolik dostane. */
export function versusBars(units: Units, combat: CombatRules, kind: string, rank: number): HTMLElement {
  const u = units[kind]!;
  const at = (o: UnitRule): RankRule | undefined => o.ranks?.[Math.min(rank, o.ranks.length) - 1];
  const mean = (l: number[]): number => l.reduce((n, v) => n + v, 0) / Math.max(1, l.length);
  const rows = roles.flatMap((role) => {
    const foes = Object.values(units).filter((o) => o.role === role);
    return foes.length === 0 ? [] : [{ role, gives: mean(foes.map((o) => power(combat, u, at(u), o, at(o)))), takes: mean(foes.map((o) => power(combat, o, at(o), u, at(u)))) }];
  });
  const most = Math.max(1, ...rows.flatMap((r) => [r.gives, r.takes]));
  return el('div', { className: 'stats versus' }, ...rows.flatMap(({ role, gives, takes }) => {
    const k = u.against?.[role] ?? 1;
    const { cls } = grade(k);
    return [el('span', {}, cap(ROLES[role])), el('span', { className: 'two', title: `Rozdá ${say(gives)} a dostane ${say(takes)} zranění za sekundu` }, bar(gives, 0, most, '#6cbf4b'), bar(takes, 0, most, '#d4694f')), el('b', { className: cls, title: 'Násobek útoku proti tomuto typu' }, times(k))];
  }));
}
export const versusNote = (): HTMLElement => el('small', {}, 'Zeleně rozdá, červeně dostane, za sekundu na stejné úrovni. Nájezd, řada kopí, štít a kryt v tom nejsou.');
export const cap = (t: string): string => t[0]!.toUpperCase() + t.slice(1);

/** Štítek nad postavou pod myší: kdo to je a jak dopadne útok vybraných. */
export class UnitLabel<U extends Fighter> {
  private readonly box = el('div', { className: 'gauge follow unit-label', hidden: true });
  constructor() { document.body.append(this.box); }
  hide(): void { this.box.hidden = true; }
  show(o: { army: Army<U>; units: Units; combat: CombatRules; squad: readonly U[]; foe: U; x: number; y: number }): void {
    const { army, units, combat, foe } = o;
    const u = units[foe.kind]!;
    const rows = [
      el('strong', {}, `${u.name}${army.fights(foe) ? `, úroveň ${army.rank(foe)}` : ''}`),
      el('span', {}, `${combat.sides[army.side(foe)]!.name}, životy ${Math.ceil(army.hp(foe))} z ${army.maxHp(foe)}`),
    ];
    const mine = o.squad.filter((m) => army.fights(m) && army.side(m) !== army.side(foe));
    for (const kind of [...new Set(mine.map((m) => m.kind))].slice(0, 4)) {
      const own = units[kind]!;
      const [k, back] = [own.against?.[u.role] ?? 1, u.against?.[own.role as Role] ?? 1];
      rows.push(el('span', {}, `${own.name}: `, el('b', { className: grade(k).cls }, `${grade(k).word} útok ${times(k)}`), ', dostane ', el('b', { className: back >= 1.15 ? 'weak' : back <= 0.87 ? 'strong' : '' }, times(back))));
    }
    this.box.replaceChildren(...rows);
    this.box.hidden = false;
    // U pravého a dolního okraje se štítek překlopí na druhou stranu myši.
    const { offsetWidth: w, offsetHeight: h } = this.box;
    this.box.style.transform = `translate(${o.x + 18 + w > innerWidth ? o.x - w - 10 : o.x + 18}px, ${Math.min(o.y + 14, innerHeight - h - 6)}px)`;
  }
}
