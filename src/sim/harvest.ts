import { terraced } from './fieldItems';
import type { CropRule, Rules, Season } from './rules';

/** Úroda na polích: kolik jí na mapě roste, kolik z ní zbývá a jak vypadá pošlapané pole. Společné oběma mapám; hodí se i jako cíl mise. */

export interface Tally { /** Políčka, na kterých letos něco rostlo, i ta shořelá. */ total: number; /** Kolik z nich zbývá; pošlapané políčko se počítá jen zčásti. */ left: number }
export interface Harvest extends Tally {
  /** Podíl zachráněné úrody od 0 do 1; kde nic neroste, není co ztratit a je 1. */ share: number;
  /** Políčka bez úrody: vydrancovaná, úplně pošlapaná a shořelá. */ lost: number;
  /** Jen obilí: pšenice, ječmen a čirok. */ grain: Tally;
  crops: Record<string, Tally>;
}
/** Roste teď plodina na poli? Strniště ani zorané pole úrodu nemá. */
export const growing = (crop: CropRule | undefined, season: Season): boolean => crop !== undefined && (crop.seasons[season].state === 'grown' || crop.seasons[season].state === 'ripe');
const isGrain = (crop: CropRule): boolean => crop.look === 'grain' || crop.look === 'stalk';

/** cells = plodina a kolikrát přes ni kdo přešel, ashes = plodiny, které shořely. */
export function tally(rules: Rules, season: Season, cells: Iterable<readonly [crop: string, wear: number]>, ashes: Iterable<string>): Harvest {
  const { crops } = rules.clutter;
  const { passes } = rules.combat.plunder;
  const out: Harvest = { total: 0, left: 0, share: 1, lost: 0, grain: { total: 0, left: 0 }, crops: {} };
  const add = (id: string, wear: number): void => {
    const crop = crops[id];
    if (!crop || !growing(crop, season)) return;
    const left = Math.max(0, passes - wear) / passes;
    for (const t of [out, out.crops[id] ??= { total: 0, left: 0 }, ...(isGrain(crop) ? [out.grain] : [])]) { t.total++; t.left += left; }
    if (left === 0) out.lost++;
  };
  for (const [id, wear] of cells) add(id, wear);
  for (const id of ashes) add(id, passes);
  for (const t of [out, out.grain, ...Object.values(out.crops)]) t.left = Math.round(t.left * 1000) / 1000;
  if (out.total > 0) out.share = out.left / out.total;
  return out;
}

const mix = (a: string, b: string, k: number): string => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
const known = new WeakMap<CropRule, Map<string, CropRule>>();
/** Plodina, jak vypadá po několika průchodech: nižší a zašlapaná do hlíny, nakonec jen zbytky stébel nebo holé keře. */
export function wornCrop(crop: CropRule, season: Season, wear: number, passes: number): CropRule {
  if (wear <= 0 || !growing(crop, season)) return crop;
  const key = `${season}${wear}/${passes}`;
  let all = known.get(crop);
  if (!all) known.set(crop, all = new Map());
  let out = all.get(key);
  if (out) return out;
  const now = crop.seasons[season];
  const k = Math.min(1, wear / passes);
  const color = mix(now.color, crop.soil, k * 0.6);
  const look = k < 1 ? { ...now, height: now.height * (1 - 0.5 * k), color, accent: mix(now.accent, crop.soil, k * 0.6) }
    : crop.look === 'citrus' ? { ...now, state: 'grown' as const, height: now.height * 0.75, color }
    : terraced(crop) ? { ...now, state: 'bare' as const, height: 0, color: crop.soil } : { ...now, state: 'stubble' as const, height: 0.022, color };
  all.set(key, out = { ...crop, seasons: { ...crop.seasons, [season]: look } });
  return out;
}
