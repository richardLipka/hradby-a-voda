import type { CombatRules } from '../rules';

/** Budova, ve které nebo na které postava je; key ji v dané mapě odliší od ostatních. */
export interface Place { key: number; /** Dům, ne věž nebo brána: dá se v něm léčit. */ house: boolean; craft: string | null; /** Je na ploché střeše, ne uvnitř. */ out?: true }
/** Kdo budovu drží: strana, která v ní má nejvíc lidí. Null = žádná jich nemá víc než ostatní. */
export interface Holding { side: number | null; count: number; sides: number[]; place: Place }

/** Spočítá držitele z toho, kdo kde právě je. Nic se neukládá, takže se nemůže rozejít se skutečností. */
export function holders<U>(people: readonly U[], placeOf: (u: U) => Place | null, sideOf: (u: U) => number): Map<number, Holding> {
  const out = new Map<number, Holding>();
  for (const u of people) {
    const place = placeOf(u);
    if (!place) continue;
    let h = out.get(place.key);
    if (!h) out.set(place.key, h = { side: null, count: 0, sides: [], place });
    const side = sideOf(u);
    h.count++;
    h.sides[side] = (h.sides[side] ?? 0) + 1;
  }
  for (const h of out.values()) {
    const sides = Array.from(h.sides, (n) => n ?? 0);
    h.sides = sides;
    const most = Math.max(...sides);
    h.side = sides.filter((n) => n === most).length === 1 ? sides.indexOf(most) : null;
  }
  return out;
}

const people = (n: number): string => `${n} ${n === 1 ? 'člověk' : n < 5 ? 'lidé' : 'lidí'}`;
/** Strana a životy jedné postavy do panelu. */
export const soldierText = (side: number, hp: number, max: number, { sides }: CombatRules): string => `${sides[side]!.name} strana, životy ${Math.ceil(hp)} z ${max}.`;
/** Věta do panelu budovy. */
export function holdText(h: Holding | undefined, { sides }: CombatRules): string {
  if (!h) return 'nikdo';
  if (h.side !== null) return `${sides[h.side]!.name.toLowerCase()} strana, ${people(h.sides[h.side]!)}`;
  return `nikdo, je v ní stejně ${h.sides.flatMap((n, i) => (n === Math.max(...h.sides) ? [sides[i]!.name.toLowerCase()] : [])).join(' a ')}`;
}
