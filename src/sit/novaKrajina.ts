import { buildLand, type Ground, growPlants, type Landscape, treesOf } from '../sim/landscape';
import type { Rules } from '../sim/rules';
import type { Tree } from '../sim/world';
import type { LandHost, Standing } from '../ui/landDialog';
import { range, segments, select } from '../ui/fields';
import { pics } from '../ui/pictures';
import { MEZE, type Mrizka, TVARY, uprav, type Volby, vytvor, ZAKLADY } from './generator';
import { type Krajina, rovina, type Teren } from './krajina';

/** Krajina ze společného generátoru na křivé síti: terén s vodou a porost. */
export const zemeSite = (g: Mrizka): Ground => ({ nodes: g.P, cells: g.quads });

export function krajinaNaSit(l: Landscape, g: Mrizka, rules: Rules): { teren: Teren; stromy: Map<number, Tree[]>; koryto: Set<number> } {
  const zeme = zemeSite(g);
  const b = buildLand(l, zeme, rules.soils);
  const teren: Teren = { ...rovina(g), urovne: b.levels, pudy: b.soils, prameny: b.springs, jezera: new Map(b.lakes.map((c) => [c, null])), okoli: b.around };
  return { teren, stromy: treesOf(growPlants(l.plants, l.seed, l.height, zeme, b.levels, b.wet, rules.trees), l.seed, rules.trees), koryto: b.springs.size > 0 ? b.wet : new Set() };
}
/** Současná krajina pro výměnu porostu; plno = buňky, kde už něco stojí. */
export function stojici(k: Krajina, plno: (b: number) => boolean): Standing {
  const { g, teren } = k;
  const wet = new Set(g.quads.flatMap((_, b) => (k.mokro(b) >= 0.05 ? [b] : [])));
  return { ground: zemeSite(g), levels: teren.urovne, wet, height: Math.max(2, teren.urovne.reduce((a, b) => Math.max(a, b), 0)), free: (b) => !plno(b) && !teren.prameny.has(b) };
}
export function porost(l: Landscape, s: Standing, rules: Rules): Map<number, Tree[]> {
  return treesOf(growPlants(l.plants, l.seed, s.height, s.ground, s.levels, s.wet, rules.trees, s.free), l.seed, rules.trees);
}

/** Jak velká síť pro novou krajinu vznikne; null = zůstane ta současná. */
export interface NovaSit { nova: boolean; zaklad: keyof typeof ZAKLADY; tvar: keyof typeof TVARY; velikost: number }
/** Nastavení velikosti pro dialog nové mapy. */
export function velikostSite(n: NovaSit, soucasna: () => { v: Volby; g: Mrizka }): Pick<LandHost, 'size' | 'ground'> & { volby(): Volby; sit(): Mrizka } {
  let ceka = 0;
  let hotova: { klic: string; g: Mrizka } | null = null;
  const volby = (): Volby => {
    const { v } = soucasna();
    // Stejný druh sítě si nechá svoje křivosti, jiný začne od výchozích.
    return n.nova ? uprav({ ...(v.zaklad === n.zaklad ? v : { seminko: v.seminko, zaklad: n.zaklad }), tvar: n.tvar, velikost: n.velikost, rozsireni: '' }) : v;
  };
  const sit = (): Mrizka => {
    if (!n.nova) return soucasna().g;
    const klic = JSON.stringify(volby());
    if (hotova?.klic !== klic) hotova = { klic, g: vytvor(volby()) };
    return hotova.g;
  };
  return {
    volby, sit, ground: () => zemeSite(sit()),
    size: (changed, again) => {
      // Velká síť se počítá znatelně dlouho, proto se při tažení čeká, až se posuvník zastaví.
      const potom = (): void => { clearTimeout(ceka); ceka = window.setTimeout(changed, 180); };
      return [
      segments('', n.nova, pics('sit', [[false, 'nechat tuhle síť'], [true, 'nová síť']] as const), (x) => { n.nova = x; again(); }),
      ...(n.nova ? [
        select('Síť', n.zaklad, Object.entries(ZAKLADY) as [NovaSit['zaklad'], string][], (x) => { n.zaklad = x; changed(); }),
        segments('Obrys', n.tvar, pics('obrys', Object.entries(TVARY) as [NovaSit['tvar'], string][]), (x) => { n.tvar = x; changed(); }),
        range((x) => `Od středu k okraji: ${x} dílků`, n.velikost, ...MEZE.velikost, (x) => { n.velikost = x; potom(); }),
      ] : []),
    ]; },
  };
}
