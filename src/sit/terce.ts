import { LEVEL_H } from '../sim/constants';
import { bodBunky, type Teren } from './krajina';
import type { Obec, Osada } from './osada';
import { mostovka } from './vrstvy';

/**
 * Do čeho se trefuje myš: neviditelné hranoly místo staveb. Dům má na každé podlaží jeden a jeho strany leží ve zdech, ne na čárách sítě;
 * nahoře je jednoduchá střecha, aby klik na ni nepropadl na dům za ním.
 */
export interface Terc { b: number; /** Mostovka, ne stavba. */ most: boolean; /** Podlaha přízemí nebo pata hradby. */ zaklad: number; /** Podlaží domu, jinde −1. */ k: number; /** Lodžie: volný prostor, kterým je vidět dál. */ lodzie: boolean }
export interface Terce { pos: number[]; terce: Terc[]; /** Ke každému trojúhelníku jeho terč. */ kdo: number[]; /** Ke každému trojúhelníku hrana buňky 0 až 3, nebo 4 = vršek. */ strana: number[] }

/** Navazuje v podlaží k dům přes hranu e na souseda? */
function navazuje(os: Osada, o: Obec, b: number, e: number, k: number): boolean {
  const [h, n] = [o.domy.get(b)!, o.domy.get(os.g.sousedi[b]![e]!)];
  return n !== undefined && n.style === h.style && n.floors.length > k && (n.unit === h.unit || os.rules.houses.styles[h.style]!.row);
}

/** vyska = vršek hradby, věže nebo brány nad její patou. */
export function postavTerce(os: Osada, o: Obec, teren: Teren, vyska: (b: number) => number): Terce {
  const { g } = os;
  const out: Terce = { pos: [], terce: [], kdo: [], strana: [] };
  const troj = (strana: number, ...l: [number, number, number][]): void => { for (const p of l) out.pos.push(...p); out.kdo.push(out.terce.length - 1); out.strana.push(strana); };
  const zeme = (i: number): number[] => { const n = o.nabrezi.get(i); return n !== undefined ? [n * LEVEL_H] : g.quads[i]!.map((p) => teren.urovne[p]! * LEVEL_H); };
  const paluby = new Map<number, number>();
  for (const most of o.mosty.values()) most.bunky.forEach(({ b }, k) => paluby.set(b, mostovka(os, { most, k })));
  const pata = (i: number): number => paluby.get(i) ?? Math.max(...zeme(i));
  /** Hranol s kraji odsazenými od hran buňky. */
  const hranol = (t: Terc, dole: number, top: number, kraje: readonly number[] = [0, 0, 0, 0]): [number, number][] => {
    out.terce.push(t);
    const [u0, u1, v0, v1] = [kraje[3]!, 1 - kraje[1]!, kraje[0]!, 1 - kraje[2]!];
    const q = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const).map(([u, v]) => bodBunky(g, t.b, u, v));
    q.forEach(([x, z], k) => { const [a, b] = q[(k + 1) % 4]!; troj(k, [x, dole, z], [a, dole, b], [a, top, b]); troj(k, [x, dole, z], [a, top, b], [x, top, z]); });
    const v = q.map(([x, z]): [number, number, number] => [x, top, z]);
    troj(4, v[0]!, v[1]!, v[2]!); troj(4, v[0]!, v[2]!, v[3]!);
    return q;
  };
  for (const [i, h] of paluby) hranol({ b: i, most: true, zaklad: h, k: -1, lodzie: false }, h - 0.3, h + (o.domy.has(i) || o.hradby.has(i) ? 0 : 0.08));
  for (const dum of os.domy(o)) {
    const zaklad = Math.max(...dum.map(pata));
    for (const b of dum) {
      const h = o.domy.get(b)!;
      const { floorHeight, inset, roof } = os.rules.houses.styles[h.style]!;
      const n = h.floors.length;
      let q: [number, number][] = [];
      for (let k = 0; k < n; k++) q = hranol({ b, most: false, zaklad, k, lodzie: h.cuts?.some((c) => c.k === k) ?? false }, k === 0 ? paluby.get(b) ?? Math.min(...zeme(b)) : zaklad + k * floorHeight, zaklad + (k + 1) * floorHeight, [0, 1, 2, 3].map((e) => (navazuje(os, o, b, e, k) ? 0 : inset)));
      // Střecha: hřeben uprostřed a přes hrany, kde dům pokračuje; plochá jen zábradlí.
      const sikma = roof.shapes.some((s) => ['gable', 'halfhip', 'hip', 'stepped'].includes(s));
      const y = zaklad + n * floorHeight;
      const hreben = y + (sikma ? 0.45 * roof.pitch : 0.12);
      const stred = bodBunky(g, b, 0.5, 0.5);
      q.forEach(([x, z], e) => {
        const [a, c] = q[(e + 1) % 4]!;
        const m: [number, number, number] = [(x + a) / 2, navazuje(os, o, b, e, n - 1) ? hreben : y, (z + c) / 2];
        troj(4, [stred[0], hreben, stred[1]], [x, y, z], m);
        troj(4, [stred[0], hreben, stred[1]], m, [a, y, c]);
      });
    }
  }
  for (const b of o.hradby.keys()) hranol({ b, most: false, zaklad: pata(b), k: -1, lodzie: false }, paluby.get(b) ?? Math.min(...zeme(b)), pata(b) + vyska(b));
  return out;
}
