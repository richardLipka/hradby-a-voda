import { isMasonry, type HouseTile } from './houses';
import type { Rules } from './rules';

/**
 * Ruiny domů. Trosky si pamatují celý původní dům, proto se dají kdykoli obnovit; navíc nesou jen stupeň zkázy.
 */
export type RuinLevel = 1 | 2 | 3;
export const RUINS: Record<RuinLevel, string> = { 1: 'spálená střecha', 2: 'pobořené zdi', 3: 'základy' };
/** Stupně, které má smysl dělat u domu s daným počtem podlaží: přízemní dům mezistupeň nemá. */
export const ruinLevels = (floors: number): RuinLevel[] => (floors > 1 ? [1, 2, 3] : [1, 3]);
const fit = (level: RuinLevel, floors: number): RuinLevel => (floors > 1 || level !== 2 ? level : 3);
export const tallest = (house: readonly HouseTile[]): number => Math.max(1, ...house.map((h) => h.floors.length));
/** Starší trosky stupeň nemají, byly to jen zbytky u země. */
export const ruinOf = (h: HouseTile | undefined): RuinLevel => h?.ruin ?? 3;

/** Co z domu zbude po požáru: zděnému zůstanou zdi, z domu se dřevěným patrem půlka, z dřevěného základy. */
export function burntLevel(rules: Rules, house: readonly HouseTile[]): RuinLevel {
  const solid = (m: string): boolean => isMasonry(rules.houses.materials[m]!);
  const n = tallest(house);
  if (house.every((h) => h.floors.every(solid))) return 1;
  const low = house.every((h) => solid(h.floors[0]!)) || house.some((h) => h.floors.some((m) => rules.houses.materials[m]!.style === 'frame'));
  return low ? fit(2, n) : 3;
}
/** Dům zbořený vodou nebo obléhacím strojem. */
export const brokenLevel = (house: readonly HouseTile[]): RuinLevel => fit(2, tallest(house));
/** Vybraný stupeň, upravený podle výšky domu. */
export const wishedLevel = (level: RuinLevel, house: readonly HouseTile[]): RuinLevel => fit(level, tallest(house));

/** Jak vysoko nad podlahu sahají zdi ruiny. */
export function ruinTop(rules: Rules, h: HouseTile): number {
  const { floorHeight } = rules.houses.styles[h.style]!;
  const level = ruinOf(h);
  return level === 1 ? h.floors.length * floorHeight : level === 2 ? Math.max(0.6, h.floors.length * 0.5) * floorHeight : rules.buildings.house.ruinHeight;
}

/** Jaký díl ceny domu stojí oprava. */
const SHARE: Record<RuinLevel, number> = { 1: 0.35, 2: 0.7, 3: 1 };
export function repairCost(rules: Rules, house: readonly HouseTile[]): [string, number][] {
  const sum: Record<string, number> = {};
  for (const h of house) for (const m of h.floors) for (const [r, n] of Object.entries(rules.houses.materials[m]!.cost)) sum[r] = (sum[r] ?? 0) + n;
  const share = SHARE[ruinOf(house[0])];
  return Object.entries(sum).map(([r, n]) => [r, Math.ceil(n * share)]);
}
