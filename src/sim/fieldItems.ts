import { CENTER, SLOTS } from './clutter';
import type { ClutterRule, CropRule, Rules, Season } from './rules';

/** Věci v polích: strašáci a nářadí, dokud něco roste, stohy a panáky po sklizni. Jsou to obyčejné drobnosti, takže jdou smazat a uloží se. */

/** Číslo 0–1 z čísla pole; stejné pole dostane vždycky totéž. */
const roll = (id: number, k: number): number => { let n = Math.imul(id + 1, 374761393) ^ Math.imul(k + 7, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Vinice, chmelnice a citrusová zahrada: trvalé výsadby v řádcích s pěšinami. Věc uprostřed čtverce by jim stála v cestě. */
export const terraced = (crop: CropRule): boolean => crop.look === 'vineyard' || crop.look === 'citrus' || crop.look === 'hops';
/** Jak často se druh vybere; co tu není, má 1. */
const OFTEN: Record<string, number> = { strasak: 4, snopy: 5, kupky_pole: 3, zebrinak: 0.6, susak_sena: 0.5, susak_strecha: 0.5, seno: 0.8, stoh: 1.4 };
const CHANCE = { grown: 0.04, ripe: 0.05, stubble: 0.26, bare: 0.03 } as const;

/** Co by na poli mohlo stát, nebo null; id je číslo čtverce. */
export function fieldItem(rules: Rules, crop: CropRule, season: Season, id: number): string | null {
  const { state } = crop.seasons[season];
  if (terraced(crop) || roll(id, 1) >= CHANCE[state]) return null;
  const straw = crop.look === 'grain' || crop.look === 'stalk';
  const fits = ([kind, r]: [string, ClutterRule]): boolean => r.field === true && r.lands.some((l) => crop.lands.includes(l)) && (r.harvest === true) === (state === 'stubble')
    && (kind !== 'strasak' || state !== 'bare') && (!r.harvest || (kind === 'kose_sklizen') !== straw);
  const list = Object.entries(rules.clutter.items).filter(fits).map(([kind]) => [kind, OFTEN[kind] ?? 1] as const);
  let left = roll(id, 2) * list.reduce((n, [, k]) => n + k, 0);
  for (const [kind, k] of list) { left -= k; if (left < 0) return kind; }
  return null;
}

/**
 * Uklidí z polí, co tam už nepatří, a doplní nové věci. cells = číslo čtverce a plodina, clutter má klíč čtverec × SLOTS + místo.
 * turned = jen se změnilo období: přibývá jen po sklizni, smazaný strašák se nevrátí.
 */
export function dressFields(rules: Rules, season: Season, cells: Iterable<readonly [number, string]>, clutter: Map<number, string>, turned = false): boolean {
  let changed = false;
  for (const [t, id] of cells) {
    const crop = rules.clutter.crops[id];
    if (!crop) continue;
    const stubble = crop.seasons[season].state === 'stubble';
    let free = true;
    for (let k = 0; k < SLOTS; k++) {
      const kind = clutter.get(t * SLOTS + k);
      if (!kind) continue;
      const r = rules.clutter.items[kind];
      if (r?.field && (terraced(crop) || (r.harvest && !stubble))) { clutter.delete(t * SLOTS + k); changed = true; } else free = false;
    }
    if (!free || (turned && !stubble)) continue;
    const kind = fieldItem(rules, crop, season, t);
    if (kind) { clutter.set(t * SLOTS + CENTER + Math.floor(roll(t, 3) * 4), kind); changed = true; }
  }
  return changed;
}
/** S polem zmizí i to, co na něm stálo. */
export function bareField(rules: Rules, t: number, clutter: Map<number, string>): void {
  for (let k = 0; k < SLOTS; k++) { const kind = clutter.get(t * SLOTS + k); if (kind && rules.clutter.items[kind]?.field) clutter.delete(t * SLOTS + k); }
}
