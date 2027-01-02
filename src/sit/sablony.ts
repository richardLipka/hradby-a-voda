import { type HouseTile, turnHouse } from '../sim/houses';
import { type HouseTemplate, placeProblem, spotsOf, type TemplateTile } from '../sim/templates';
import type { World } from '../sim/world';
import { KROK, MAPKA as S, type Mapka, type Misto } from './mapka';
import type { Obec, Osada } from './osada';
import { pred, vratZmeny } from './vrstvy';

/** Budovy z knihovny na křivé síti: půdorys se po hranách rozloží do buněk, pravidla a ceny jsou z klasické hry. */
const LAME = 'Tady se síť láme a budova by se nevešla. Zkus to o kousek vedle.';

/** Buňky budovy, když její prostřední čtverec padne do buňky b, a v nich domy v osách té buňky; null = síť je tu moc pokroucená. */
export function rozloz(os: Osada, t: HouseTemplate, b: number, turn: number): Map<number, HouseTile> | null {
  const spots = new Map(spotsOf(t, turn, 0, 0).map((s) => [`${s.x},${s.y}`, s]));
  const [start] = [...spots].sort(([, p], [, q]) => Math.abs(p.x) + Math.abs(p.y) - Math.abs(q.x) - Math.abs(q.y))[0]!;
  const kde = new Map<string, Misto>([[start, { b, r: 0 }]]);
  const plno = new Set([b]);
  for (const [klic, m] of kde) {
    const { x, y } = spots.get(klic)!;
    for (let e = 0; e < 4; e++) {
      const dal = `${x + KROK[e]![0]},${y + KROK[e]![1]}`;
      if (!spots.has(dal)) continue;
      const n = os.prejdi(m, e);
      const old = kde.get(dal);
      if (!n || (old ? old.b !== n.b || old.r !== n.r : plno.has(n.b))) return null;
      if (!old) { kde.set(dal, n); plno.add(n.b); }
    }
  }
  return new Map([...kde].map(([klic, m]) => [m.b, turnHouse(spots.get(klic)!.house, m.r)]));
}

export interface Umisteni { bunky: number[]; proc: string | null; /** Mapka a čtverce na ní; chybí, když se síť láme. */ kam?: { m: Mapka; w: World; spots: TemplateTile[] } }
export function kamSablona(os: Osada, o: Obec, t: HouseTemplate, b: number, turn: number): Umisteni {
  const domy = rozloz(os, t, b, turn);
  if (!domy) return { bunky: [b], proc: LAME };
  const bunky = [...domy.keys()];
  const m = os.mapka(bunky, 3);
  if (!m) return { bunky, proc: LAME };
  const w = os.nahraj(m, o, true);
  const spots = m.pole.map((p): TemplateTile => ({ x: p % S, y: Math.floor(p / S), house: turnHouse(domy.get(m.bunka[p]!)!, -m.rot[p]!) }));
  return { bunky, proc: placeProblem(w, spots), kam: { m, w, spots } };
}

/** Postaví budovu z knihovny; vrátí důvod, když to nejde. */
export function polozSablonu(os: Osada, o: Obec, t: HouseTemplate, b: number, turn: number, freeze: boolean): string | null {
  const { proc, kam } = kamSablona(os, o, t, b, turn);
  if (proc !== null || !kam) return proc ?? LAME;
  const { m, w, spots } = kam;
  const n = os.nalozeno!;
  const p = pred(w, m, n);
  w.events.length = 0;
  w.apply({ type: 'place', spots, freeze, free: os.zdarma });
  if (w.events[0]) return w.events[0].text;
  vratZmeny(os, m, o, w, n, p);
  os.zaplat(o, w);
  for (const s of m.pole) { o.domy.delete(m.bunka[s]!); o.trosky.delete(m.bunka[s]!); }
  const unit = os.noveCislo(o, m.bunka[m.pole[0]!]!);
  for (const s of m.pole) { const { shore: _, ...h } = turnHouse(w.structures[s]!.house!, m.rot[s]!); o.domy.set(m.bunka[s]!, { ...h, unit }); }
  return null;
}
