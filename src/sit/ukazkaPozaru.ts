import { CENTER, SLOTS } from '../sim/clutter';
import { DEMO_BRIDGES, DEMO_CLIMATE, DEMO_FIRES, DEMO_HOUSES, DEMO_RIVER, DEMO_ROAD, DEMO_SIZE, DEMO_WALL, demoLevel, demoSpot } from '../sim/fireDemo';
import type { Mrizka } from './generator';
import { postavHradbu } from './hradby';
import { stredBunky, type Teren } from './krajina';
import { postavMost } from './mosty';
import { type Obec, type Osada, prazdna } from './osada';

/** Ukázka šíření požáru na křivé síti: tentýž plán jako klasická mapa Požár (src/sim/fireDemo.ts), jen přenesený na buňky sítě. */
const naPlan = (g: Mrizka): ((p: readonly [number, number]) => [number, number]) => {
  const meze = [0, 1].map((k) => { const l = g.P.map((p) => p[k]!); return [Math.min(...l), Math.max(...l)] as const; });
  return (p) => [0, 1].map((k) => { const [a, b] = meze[k]!; return ((p[k as 0]! - a) / (b - a)) * DEMO_SIZE; }) as [number, number];
};
export function terenPozaru(g: Mrizka): Partial<Teren> {
  const plan = naPlan(g);
  const { season, temperature, wind, windDir, time } = DEMO_CLIMATE;
  return { urovne: Int8Array.from(g.P, (p, i) => (g.rim.has(i) ? Math.min(1, demoLevel(...plan(p))) : demoLevel(...plan(p)))), obdobi: season!, teplota: temperature!, vitr: wind!, vitrSmer: windDir!, cas: time! };
}
/** Město ukázky a buňky, ve kterých na začátku hoří. */
export function mestoPozaru(os: Osada): { obec: Obec; hori: number[] } {
  const { g } = os;
  const plan = naPlan(g);
  const o = prazdna();
  const mista = g.quads.map((_, b) => plan(stredBunky(g, b)));
  const nejbliz = (x: number, z: number): number => mista.reduce((m, p, b) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(mista[m]![0] - x, mista[m]![1] - z) ? b : m), 0);
  /** Buňky po čáře; po hranách, aby se zeď ani cesta nepřerušily. */
  const cara = (a: readonly [number, number], b: readonly [number, number]): number[] => {
    const cil = nejbliz(...b);
    const out = [nejbliz(...a)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (out[out.length - 1] !== cil && out.length < 400) {
      const cena = (j: number): number => { const [x, z] = mista[j]!; const vedle = Math.abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / len; return Math.hypot(x - b[0], z - b[1]) + 0.9 * vedle; };
      const dal = g.sousedi[out[out.length - 1]!]!.filter((j) => j >= 0 && !out.includes(j)).sort((x, y) => cena(x) - cena(y))[0];
      if (dal === undefined) break;
      out.push(dal);
    }
    return out;
  };
  for (const { kind, z } of DEMO_BRIDGES) {
    // Síť je u řeky pokaždé jiná, a tak se zkusí i místa kousek vedle.
    most: for (const posun of [0, 1, -1, 2, -2, 3, -3]) for (const [l, p] of [[0.6, 0.6], [1.4, 0.6], [0.6, 1.4], [1.4, 1.4]] as const)
      if (postavMost(os, o, kind, nejbliz(DEMO_RIVER[0] - l, z + posun), nejbliz(DEMO_RIVER[1] + p, z + posun), null) === null) break most;
  }
  const naMoste = new Set([...o.mosty.values()].flatMap((m) => m.bunky.map((c) => c.b)));
  const zed = cara([DEMO_WALL.x, DEMO_WALL.from], [DEMO_WALL.x, DEMO_WALL.to]).filter((b) => !naMoste.has(b));
  const cesta = cara([DEMO_ROAD.from, DEMO_ROAD.z], [DEMO_ROAD.to, DEMO_ROAD.z]);
  for (const b of zed) { const z = mista[b]![1]; postavHradbu(os, o, b, 'wall', { kind: 'kamen', thick: 0, high: 1, ...(z > DEMO_WALL.gallery[0] && z < DEMO_WALL.gallery[1] ? { gallery: true } : {}) }); }
  const brana = zed.find((b) => cesta.includes(b));
  if (brana !== undefined) postavHradbu(os, o, brana, 'gate', { kind: 'kamen', thick: 0, high: 1, size: 0 });
  for (const b of [zed[0]!, zed[zed.length - 1]!]) postavHradbu(os, o, b, 'tower', { kind: 'kamen', roof: true });
  for (const { x, z, style, floors, long } of DEMO_HOUSES) {
    const b = nejbliz(x, z);
    const vedle = g.sousedi[b]!.filter((j) => j >= 0).sort((p, q) => mista[q]![0] - mista[p]![0])[0];
    for (const c of long && vedle !== undefined ? [b, vedle] : [b]) if (!o.hradby.has(c)) for (const material of floors) os.postav(o, c, { style, material });
  }
  for (const b of cesta) if (!o.hradby.has(b) || b === brana) if (!naMoste.has(b)) os.poloz(o, b, 'vozova');
  mista.forEach(([x, z], b) => {
    if (o.domy.has(b) || o.hradby.has(b) || naMoste.has(b)) return;
    const s = demoSpot(x, z, b);
    if (s.road) { os.poloz(o, b, s.road); return; }
    if (o.cesty.has(b)) return;
    if (s.crop) o.pole.set(b, s.crop);
    if (s.item) o.veci.set(b * SLOTS + CENTER, s.item);
    if (s.trees.length > 0 && !g.quads[b]!.some((p) => g.rim.has(p))) o.stromy.set(b, s.trees);
  });
  return { obec: o, hori: DEMO_FIRES.map(([x, z]) => nejbliz(x, z)) };
}
