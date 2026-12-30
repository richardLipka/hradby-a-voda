import type { Structure, World, MapFile } from '../sim/world';
import { rozvrhni, type VolbyDomu } from './domy';
import type { Mrizka } from './generator';
import { smazHradbu, uklid } from './hradby';
import { opevni } from './opevneni';
import { Osada } from './osada';
import type { Bod } from './sit';

/** Jak má rozvržené město vypadat; stejné volby má klasická mapa i křivá síť. */
export interface Vzhled { zastavba: string; material: string; /** Druh hradby kolem města, prázdné = bez hradeb. */ opevneni: string; /** Povrch ulic z roads.json. */ ulice: string }

/** Suchá souvislá země klasické mapy jako síť čtverců; s ní pak pracují stejná pravidla jako na křivé síti. */
export function sitMapy(w: World): { g: Mrizka; ctverce: number[]; urovne: Int8Array } | null {
  const W = w.w + 1;
  const rohy = (t: number): number[] => { const [x, y] = [t % w.w, Math.floor(t / w.w)]; const a = y * W + x; return [a, a + 1, a + W + 1, a + W]; };
  const hodi = (t: number): boolean => w.isLand(t % w.w, Math.floor(t / w.w)) && rohy(t).every((v) => w.levels[v]! >= 1);
  const byl = new Set<number>();
  let ctverce: number[] = [];
  for (let t = 0; t < w.w * w.h; t++) {
    if (byl.has(t) || !hodi(t)) continue;
    const kus = [t];
    byl.add(t);
    for (const c of kus) for (const j of [c - w.w, c + 1, c + w.w, c - 1]) if (!byl.has(j) && hodi(j)) { byl.add(j); kus.push(j); }
    if (kus.length > ctverce.length) ctverce = kus;
  }
  if (ctverce.length < 30) return null;
  ctverce.sort((a, b) => a - b);
  const poradi = new Map(ctverce.map((t, i) => [t, i]));
  const [uzly, P, urovne] = [new Map<number, number>(), [] as Bod[], [] as number[]];
  const uzel = (v: number): number => {
    let i = uzly.get(v);
    if (i === undefined) { uzly.set(v, i = P.length); P.push([(v % W) - w.w / 2, Math.floor(v / W) - w.h / 2]); urovne.push(w.levels[v]!); }
    return i;
  };
  const quads = ctverce.map((t) => rohy(t).map(uzel));
  const sousedi = ctverce.map((t) => [t - w.w, t + 1, t + w.w, t - 1].map((j) => poradi.get(j) ?? -1));
  const kolik = Array<number>(P.length).fill(0);
  for (const q of quads) for (const p of q) kolik[p]!++;
  return { g: { P, quads, sousedi, rim: new Set(kolik.flatMap((n, p) => (n < 4 ? [p] : []))), mira: 1 }, ctverce, urovne: Int8Array.from(urovne) };
}

/** Rozvrhne na klasické mapě město znovu: ulice, domy a hradby. Terén, voda, rostliny a skály mimo stavby zůstanou. */
export function mestoNaMape(w: World, d: VolbyDomu, vzhled: Vzhled, seminko: number): MapFile | null {
  const sit = sitMapy(w);
  if (!sit) return null;
  const { g, ctverce, urovne } = sit;
  const mokro = (i: number): boolean => { const t = ctverce[i]!; return w.depthAt((t % w.w) + 0.5, Math.floor(t / w.w) + 0.5) >= 0.2 || w.sources.some((s) => w.tile(s.x, s.y) === t); };
  const m = rozvrhni(g, d, seminko);
  g.quads.forEach((q, i) => { const l = q.map((p) => urovne[p]!); if (Math.max(...l) - Math.min(...l) > 2 || mokro(i)) { m.podlazi[i] = 0; m.ulice.delete(i); } });
  const os = new Osada(g, w.rules);
  os.vysky = urovne;
  const o = os.zMesta(m, vzhled);
  if (vzhled.opevneni && d.rezim !== 'nic') {
    opevni(os, o, { kind: vzhled.opevneni, thick: 1, high: 1 });
    for (const i of [...o.hradby.keys()]) if (mokro(i)) smazHradbu(os, o, i);
    uklid(os, o);
  }
  const mapa = bezStaveb(w);
  const obsazeno = new Set<number>();
  const xy = (i: number): { x: number; y: number } => ({ x: ctverce[i]! % w.w, y: Math.floor(ctverce[i]! / w.w) });
  for (const [i, house] of o.domy) { obsazeno.add(ctverce[i]!); mapa.structures!.push({ type: 'house', ...xy(i), at: [0, 0], house }); }
  for (const [i, f] of o.hradby) { obsazeno.add(ctverce[i]!); mapa.structures!.push({ ...(f.s as Structure), ...xy(i), at: [...f.at] }); }
  const kod = w.rules.roads[vzhled.ulice]?.code ?? '.';
  const cesty = Array.from({ length: w.h }, () => Array<string>(w.w).fill('.'));
  for (const i of o.cesty.keys()) { const { x, y } = xy(i); obsazeno.add(ctverce[i]!); cesty[y]![x] = kod; }
  mapa.roads = cesty.map((r) => r.join(''));
  const volno = (p: { x: number; y: number }): boolean => !obsazeno.has(w.tile(p.x, p.y));
  mapa.trees = mapa.trees?.filter(volno) ?? [];
  mapa.rocks = mapa.rocks?.filter(volno) ?? [];
  return mapa;
}

/** Mapa bez všeho, co na ní hráč postavil. */
export function bezStaveb(w: World): MapFile {
  const { roads: _r, mosaics: _m, quays: _q, fields: _f, clutter: _c, fences: _p, stairs: _s, furnish: _v, ...m } = w.toMap(w.map.id, w.map.name, w.map.description);
  return { ...m, structures: [], bridges: [] };
}
