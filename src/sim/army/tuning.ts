import { type CombatRules, type RankRule, type Role, ROLES, type UnitRule } from '../rules';
import { wound } from './shooting';

/**
 * Ladění postav. Základ je v src/units/druh/rules.json a hráč ho v editoru upravuje; ukládá se jen to, co je jiné,
 * takže nové druhy a nové schopnosti se objeví i ve starších mapách. Tvar platný pro hru z úprav dělá vždycky tune().
 */
export type RankKey = 'hp' | 'speed' | 'armor' | 'melee' | 'shield' | 'charge' | 'accuracy' | 'range' | 'damage' | 'pierce' | 'reload' | 'xp';
/** Vlastnosti toho, kdo úrovně nemá. */
export type PlainKey = 'hp' | 'speed' | 'melee' | 'chopSeconds' | 'mineSeconds';
/** Léčení a zranění ohněm, společné všem druhům. */
export type CareKey = 'home' | 'tent' | 'healer' | 'rest' | 'open' | 'inside';
export const CARE: readonly CareKey[] = ['rest', 'home', 'tent', 'healer', 'open', 'inside'];
/** Pod tímhle jménem jsou v úpravách věci společné všem. */
export const ALL = '*';
export interface KindTuning {
  /** Jen u ALL. */
  care?: Partial<Record<CareKey, number>>;
  against?: Partial<Record<Role, number>>;
  plain?: Partial<Record<PlainKey, number>>;
  /** Podle pořadí úrovní; null = beze změny. */
  ranks?: (Partial<Record<RankKey, number>> & { cost?: Record<string, number> } | null)[];
}
export type UnitTuning = Record<string, KindTuning>;
type Units = Record<string, UnitRule>;

/** Od kolika do kolika se smí která vlastnost nastavit a po jakých krocích. */
export const LIMITS: Record<RankKey | PlainKey | CareKey | 'against' | 'cost', readonly [min: number, max: number, step: number]> = {
  hp: [10, 900, 1], speed: [0.5, 6, 0.05], armor: [0, 12, 0.5], melee: [0.5, 60, 0.5], shield: [0, 0.9, 0.05], charge: [1, 150, 1],
  accuracy: [0.05, 1, 0.01], range: [2, 14, 0.25], damage: [1, 90, 0.5], pierce: [0, 12, 0.5], reload: [0.5, 12, 0.05], xp: [0, 9999, 10],
  home: [0, 20, 0.1], tent: [0, 20, 0.1], healer: [0, 20, 0.1], rest: [0, 120, 1], open: [0, 40, 0.5], inside: [0, 40, 0.5],
  chopSeconds: [0.2, 20, 0.1], mineSeconds: [0.2, 20, 0.1], against: [0.2, 6, 0.05], cost: [0, 99, 1],
};
export const fit = (key: keyof typeof LIMITS, v: number): number => { const [min, max, step] = LIMITS[key]; return Number(Math.min(max, Math.max(min, Math.round(v / step) * step)).toFixed(3)); };
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Které vlastnosti druh má. */
export function rankKeys(u: UnitRule): RankKey[] {
  return ['hp', 'speed', 'armor', 'melee', ...(u.ranks?.some((r) => r.shield !== undefined) ? ['shield'] as const : []), ...(u.charge ? ['charge'] as const : []), ...(u.shot ? ['accuracy', 'range', 'damage', 'pierce', 'reload'] as const : []), 'xp'];
}
export const plainKeys = (u: UnitRule): PlainKey[] => ['hp', 'speed', 'melee', ...(u.chopSeconds ? ['chopSeconds'] as const : []), ...(u.mineSeconds ? ['mineSeconds'] as const : [])];
export const roles = Object.keys(ROLES) as Role[];

/** Pravidla s úpravami. Poškozený zápis nevadí: co nedává smysl, se vynechá, a co přesahuje meze, se ořízne. */
export function tune(base: Units, tuning: unknown): Units {
  if (!isObject(tuning)) return base;
  const goods = new Set(Object.values(base).flatMap((u) => (u.ranks ?? []).flatMap((r) => Object.keys(r.cost ?? {}))));
  return Object.fromEntries(Object.entries(base).map(([id, was]): [string, UnitRule] => {
    const t = Object.hasOwn(tuning, id) ? tuning[id] : null;
    if (!isObject(t)) return [id, was];
    const u = structuredClone(was);
    if (isObject(t.against)) {
      const against = { ...u.against };
      for (const r of roles) { const v = t.against[r]; if (!isNumber(v)) continue; const n = fit('against', v); if (n === 1) delete against[r]; else against[r] = n; }
      u.against = against;
    }
    if (u.ranks) u.ranks.forEach((r, i) => {
      const own = Array.isArray(t.ranks) ? t.ranks[i] : null;
      if (isObject(own)) {
        for (const k of rankKeys(was)) { const v = own[k]; if (isNumber(v)) r[k] = fit(k, v); }
        if (i > 0 && isObject(own.cost)) for (const [g, v] of Object.entries(own.cost)) if (goods.has(g) && isNumber(v)) r.cost = { ...r.cost, [g]: fit('cost', v) };
      }
      // Každá další úroveň chce víc zkušeností než ta před ní.
      r.xp = i === 0 ? 0 : Math.max(r.xp, u.ranks![i - 1]!.xp + LIMITS.xp[2]);
    });
    else if (isObject(t.plain)) for (const k of plainKeys(was)) { const v = t.plain[k]; if (isNumber(v)) u[k] = fit(k, v); }
    const first = u.ranks?.[0];
    if (first) { u.hp = first.hp; u.speed = first.speed; u.melee = first.melee; }
    return [id, u];
  }));
}

export const careOf = ({ healing: h, heat }: CombatRules): Record<CareKey, number> => ({ home: h.home, tent: h.tent, healer: h.healer, rest: h.rest, open: heat.open, inside: heat.inside });
/** Pravidla boje s upraveným léčením a ohněm; co nedává smysl, se vynechá. */
export function tuneCare(base: CombatRules, tuning: unknown): CombatRules {
  const all = isObject(tuning) && Object.hasOwn(tuning, ALL) ? tuning[ALL] : null;
  const own = isObject(all) && isObject(all.care) ? all.care : null;
  if (!own) return base;
  const c = careOf(base);
  for (const k of CARE) { const v = own[k]; if (isNumber(v)) c[k] = fit(k, v); }
  const { open, inside, ...healing } = c;
  return { ...base, healing: { ...base.healing, ...healing }, heat: { open, inside } };
}

/** Co je proti základu jiné; tune() a tuneCare() z toho složí totéž. */
export function tuningOf(base: Units, now: Units, combat?: readonly [base: CombatRules, now: CombatRules]): UnitTuning {
  const out: UnitTuning = {};
  if (combat) { const [was, is] = combat.map(careOf) as [Record<CareKey, number>, Record<CareKey, number>]; const own = CARE.filter((k) => was[k] !== is[k]); if (own.length > 0) out[ALL] = { care: Object.fromEntries(own.map((k) => [k, is[k]])) }; }
  for (const [id, b] of Object.entries(base)) {
    const u = now[id];
    if (!u || u === b) continue;
    const t: KindTuning = {};
    const against = roles.filter((r) => (u.against?.[r] ?? 1) !== (b.against?.[r] ?? 1));
    if (against.length > 0) t.against = Object.fromEntries(against.map((r) => [r, u.against?.[r] ?? 1]));
    if (b.ranks && u.ranks) {
      const ranks = b.ranks.map((r, i) => {
        const n = u.ranks![i]!;
        const own = Object.fromEntries(rankKeys(b).filter((k) => n[k] !== r[k]).map((k) => [k, n[k]!]));
        const cost = Object.fromEntries(Object.entries(n.cost ?? {}).filter(([g, v]) => v !== (r.cost?.[g] ?? 0)));
        return Object.keys(own).length + Object.keys(cost).length > 0 ? { ...own, ...(Object.keys(cost).length > 0 ? { cost } : {}) } : null;
      });
      if (ranks.some(Boolean)) t.ranks = ranks;
    } else {
      const plain = plainKeys(b).filter((k) => u[k] !== b[k]);
      if (plain.length > 0) t.plain = Object.fromEntries(plain.map((k) => [k, u[k]!]));
    }
    if (Object.keys(t).length > 0) out[id] = t;
  }
  return out;
}

/** Která hodnota říká, jak silně druh útočí: střela, nebo zbraň zblízka. */
export const blowKey = (u: UnitRule): 'damage' | 'melee' => (u.shot ? 'damage' : 'melee');
/** Změní hodnotu první úrovně a ostatní úrovně ve stejném poměru. */
export function scaleRanks(ranks: RankRule[], keys: readonly RankKey[], ratio: number): void {
  for (const r of ranks) for (const k of keys) { const v = r[k]; if (v !== undefined) r[k] = fit(k, v * ratio); }
}
const GROWS: readonly RankKey[] = ['hp', 'speed', 'armor', 'melee', 'shield', 'charge', 'accuracy', 'range', 'damage', 'pierce', 'reload'];
const scaleOf = (base: readonly RankRule[], now: readonly RankRule[], k: RankKey): number => (base[0]![k] ? now[0]![k]! / base[0]![k]! : 1);
/** O kolik víc přidávají úrovně než v základu; 1 = stejně, 0 = povýšení nic nepřidá. */
export function growth(base: readonly RankRule[], now: readonly RankRule[]): number {
  const last = base.length - 1;
  const gain = (base[last]!.hp - base[0]!.hp) * scaleOf(base, now, 'hp');
  return gain === 0 ? 1 : Math.max(0, (now[last]!.hp - now[0]!.hp) / gain);
}
export function setGrowth(base: readonly RankRule[], now: RankRule[], g: number): void {
  now.forEach((r, i) => { if (i > 0) for (const k of GROWS) { const v = base[i]![k]; if (v !== undefined) r[k] = fit(k, now[0]![k]! + (v - base[0]![k]!) * scaleOf(base, now, k) * g); } });
}

/** Odhad zranění za sekundu, u střelců v půli dostřelu. Nájezd, řada kopí, kryt a štít v něm nejsou. */
export function power(combat: CombatRules, u: UnitRule, rank: RankRule | undefined, foe?: UnitRule, foeRank?: RankRule): number {
  const more = foe ? u.against?.[foe.role] ?? 1 : 1;
  const armor = foeRank?.armor ?? 0;
  if (u.shot && rank) return (wound(combat, rank.damage, rank.pierce, armor) * more * rank.accuracy * (1 - combat.shooting.falloff / 4)) / (rank.reload + u.shot.aim);
  return (rank?.melee ?? u.melee) * more * (1 - Math.min(combat.melee.most, armor * combat.melee.armor));
}
