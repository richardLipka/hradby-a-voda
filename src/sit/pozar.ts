import { CENTER, SLOTS } from '../sim/clutter';
import { LEVEL_H } from '../sim/constants';
import { Fire, GROUND, TREES } from '../sim/fire';
import { burnStructure, burnTrees, type CellView, fuelOf, itemBurns, itemRemains, remains } from '../sim/fuel';
import { RUBBLE } from '../sim/army/siege';
import type { HouseTile } from '../sim/houses';
import { brokenLevel, burntLevel, type RuinLevel } from '../sim/ruins';
import type { Structure } from '../sim/world';
import { nahrad, smazHradbu, stavba, uklid } from './hradby';
import { type Krajina, stredBunky, vBunce } from './krajina';
import type { Obec, Osada } from './osada';
import { hrana, mostNad, mostovka, smazMost } from './vrstvy';

/**
 * Požár na křivé síti. Automat i pravidla, co hoří a co zbude, jsou společné s klasickou hrou (src/sim/fire.ts a fuel.ts);
 * tady se jen řekne, kdo s kým sousedí a co v buňce je.
 */
export interface Pozemi { readonly osada: Osada; readonly obec: Obec; readonly krajina: Krajina }

export function pohledNaBunku({ osada: os, obec: o, krajina }: Pozemi, b: number): CellView {
  const veci: string[] = [];
  for (let s = 0; s < SLOTS; s++) { const k = o.veci.get(b * SLOTS + s); if (k) veci.push(k); }
  const dum = o.domy.get(b);
  const dil = o.hradby.get(b);
  const most = mostNad(o, b);
  return {
    soil: krajina.teren.pudy.get(b) ?? Object.keys(os.rules.soils)[0]!, road: o.cesty.get(b) ?? null, crop: o.pole.get(b) ?? null, bare: (o.poslap.get(b) ?? 0) >= os.rules.combat.plunder.passes, items: veci,
    fences: [0, 1, 2, 3].flatMap((k) => { const p = o.ploty.get(hrana(os, b, k)); return p ? [p] : []; }),
    trees: o.stromy.get(b) ?? [], rock: (o.skaly.get(b) ?? 0) > 0,
    structure: dum ? ({ type: 'house', house: dum, ruined: o.trosky.has(b) } as Structure) : dil?.s ?? null,
    span: most ? { kind: most.most.v.kind, deck: Math.max(LEVEL_H / 2, mostovka(os, most) - vyska(krajina, b)) } : null,
  };
}
const vyska = (k: Krajina, b: number): number => k.g.quads[b]!.reduce((n, p) => n + k.teren.urovne[p]!, 0) * (LEVEL_H / 4);

export function pozar(p: Pozemi, shorelo: (bunky: { cell: number; layer: number }[]) => void): Fire {
  const { g } = p.krajina;
  const uUzlu = new Map<number, number[]>();
  g.quads.forEach((q, b) => q.forEach((n) => { const l = uUzlu.get(n); if (l) l.push(b); else uUzlu.set(n, [b]); }));
  const stredy = g.quads.map((_, b) => stredBunky(g, b));
  const bok = (b: number): number[] => g.sousedi[b]!.filter((j) => j >= 0);
  const cisla = new WeakMap<object, number>();
  let dalsi = 0;
  const cislo = (o: object): number => { let n = cisla.get(o); if (n === undefined) { n = dalsi++; cisla.set(o, n); } return n; };
  return new Fire({
    n: g.quads.length, x: (b) => stredy[b]![0], z: (b) => stredy[b]![1], sides: bok,
    corners: (b) => { const vedle = new Set([b, ...bok(b)]); return [...new Set(g.quads[b]!.flatMap((n) => uUzlu.get(n)!))].filter((j) => !vedle.has(j)); },
    at(x, z) {
      // Jemná mřížka vody ví, která buňka v místě je; u kraje buňky se ještě ověří sousedé.
      const { krajina: k } = p;
      const [i, j] = [Math.floor((x - k.x0) * 5), Math.floor((z - k.z0) * 5)];
      if (i < 0 || j < 0 || i >= k.water.nx || j >= k.water.ny) return -1;
      const b = k.kde[j * k.water.nx + i]!;
      return b < 0 || vBunce(g, b, x, z) ? b : bok(b).find((s) => vBunce(g, s, x, z)) ?? b;
    },
  }, {
    fuel: (b) => fuelOf(p.osada.rules, pohledNaBunku(p, b), p.krajina.teren.obdobi),
    ground: (b) => vyska(p.krajina, b), depth: (b) => p.krajina.hloubka(b), soil: (b) => p.krajina.vlhkost(b),
    version: () => `${cislo(p.obec)},${cislo(p.krajina.teren)},${p.krajina.teren.pudy.size},${p.krajina.teren.obdobi}`, burnt: shorelo,
  }, p.osada.rules.fire, 1 + g.quads.length);
}

const nahradVec = (kam: Map<number, string>, klic: number, cim: string | null): void => { if (cim) kam.set(klic, cim); else kam.delete(klic); };
/** Na volné suché místo po dřevěné stavbě položí ohořelé trámy. */
function trosky(os: Osada, o: Obec, b: number, druh = remains(os.rules, 'center')): void {
  const plno = [0, 1, 2, 3].some((k) => o.veci.has(b * SLOTS + CENTER + k));
  if (!druh || plno || o.domy.has(b) || o.hradby.has(b) || o.cesty.has(b) || o.pole.has(b) || mostNad(o, b) || (o.stromy.get(b)?.length ?? 0) > 0 || (o.skaly.get(b) ?? 0) > 0 || (os.voda?.hloubka(b) ?? 0) > 0.05) return;
  o.veci.set(b * SLOTS + CENTER + (b % 4), druh);
}

/** Z domu udělá ruinu; stupeň určí společná pravidla podle toho, z čeho dům byl. */
function ruina(o: Obec, dum: number[], stupen: (h: HouseTile[]) => RuinLevel): void {
  const ruin = stupen(dum.map((c) => o.domy.get(c)!));
  for (const c of dum) { o.domy.set(c, { ...o.domy.get(c)!, ruin }); o.trosky.add(c); }
}
/** Zboří stavbu, kterou rozbily obléhací stroje: z brány zmizí vrata, věž a dům jsou v troskách, zeď se rozsype. */
export function zbor(os: Osada, o: Obec, b: number): void {
  const s = o.hradby.get(b)?.s;
  if (!s) { if (o.domy.has(b)) ruina(o, os.dum(o, b), brokenLevel); }
  else if (s.type === 'gate') nahrad(o, b, { open: true });
  else if (s.type === 'tower') nahrad(o, b, { ruined: true });
  else { smazHradbu(os, o, b); trosky(os, o, b, os.rules.walls[s.kind]!.style === 'wood' ? remains(os.rules, 'center') : RUBBLE); }
  uklid(os, o);
}
/** Odstraní z města, co shořelo. Vrátí zprávy pro hráče. */
export function shor(os: Osada, o: Obec, bunky: { cell: number; layer: number }[]): string[] {
  const { rules } = os;
  const zpravy = new Set<string>();
  for (const { cell: b, layer } of bunky) {
    if (layer === TREES) { const l = o.stromy.get(b); if (l) o.stromy.set(b, burnTrees(rules, l)); continue; }
    if (layer === GROUND) {
      for (let s = 0; s < SLOTS; s++) { const k = o.veci.get(b * SLOTS + s); if (k && itemBurns(rules, k)) nahradVec(o.veci, b * SLOTS + s, itemRemains(rules, k)); }
      for (let k = 0; k < 4; k++) { const e = hrana(os, b, k); const plot = o.ploty.get(e); if (plot && itemBurns(rules, plot)) nahradVec(o.ploty, e, itemRemains(rules, plot)); }
      const uroda = o.pole.get(b);
      if (uroda) { o.popel.set(b, uroda); o.pole.delete(b); o.poslap.delete(b); }
      const cesta = o.cesty.get(b);
      if (cesta && ['planks', 'deck'].includes(rules.roads[cesta]!.look)) os.poloz(o, b, null);
      continue;
    }
    if (o.domy.has(b)) { if (!o.trosky.has(b)) { ruina(o, os.dum(o, b), (h) => burntLevel(rules, h)); zpravy.add('Dům vyhořel.'); } continue; }
    const s = o.hradby.get(b)?.s;
    if (!s) { const m = mostNad(o, b); if (m && rules.spans[m.most.v.kind]!.material === 'wood') { smazMost(o, m.id); for (const c of m.most.bunky) trosky(os, o, c.b); zpravy.add('Dřevěný most shořel.'); } continue; }
    const zbytek = burnStructure(rules, s, layer);
    if (!zbytek) { const kde = stavba(o, b); smazHradbu(os, o, b); for (const c of kde.length > 0 ? kde : [b]) trosky(os, o, c); zpravy.add(s.type === 'bridge' ? 'Padací most shořel.' : 'Dřevěná hradba shořela.'); continue; }
    if (stavba(o, b).length === 0) continue;
    nahrad(o, b, { gallery: undefined, inner: undefined, walkway: undefined, roof: undefined, ...zbytek } as Partial<Structure>);
  }
  uklid(os, o);
  return [...zpravy];
}
