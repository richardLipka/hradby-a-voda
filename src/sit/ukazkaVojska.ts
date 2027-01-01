import type { Army, Fighter } from '../sim/army/army';
import { crewOf, muster, type Plan } from '../sim/armyDemo';
import { LEVEL_H } from '../sim/constants';
import type { Mrizka } from './generator';
import type { Krajina, Teren } from './krajina';
import type { Postavy } from './postavy';
import { nejblizsiBunka } from './tvarovani';

/** Ukázky pro vojsko na křivé síti: tentýž plán jako klasické mapy (src/sim/armyDemo.ts), jen se středem uprostřed sítě. */
const stred = (g: Mrizka): readonly [number, number] => [0, 1].map((k) => { const l = g.P.map((p) => p[k]!); return (Math.min(...l) + Math.max(...l)) / 2; }) as [number, number];

/** Jak velká síť je na plán potřeba. */
export const velikostPlanu = (p: Plan): number => Math.ceil(Math.max(...p.size) / 2) + 3;
/** Co je za okrajem plánu, pokračuje jako jeho okraj. */
export function terenVojska(g: Mrizka, p: Plan): Partial<Teren> {
  const [cx, cz] = stred(g);
  const v = (x: number, z: number): number => p.level(Math.min(p.size[0] - 2, Math.max(2, x - cx + p.size[0] / 2)), Math.min(p.size[1] - 2, Math.max(2, z - cz + p.size[1] / 2)));
  return { urovne: Int8Array.from(g.P, ([x, z], i) => (g.rim.has(i) ? Math.min(1, v(x, z)) : v(x, z))) };
}
/** Napustí vodu a rozestaví vojsko. */
export function vojskoPlanu(g: Mrizka, krajina: Krajina, postavy: Postavy, p: Plan): void {
  const [cx, cz] = stred(g);
  const bunka = (x: number, y: number): number => nejblizsiBunka(g, x + 0.5 - p.size[0] / 2 + cx, y + 0.5 - p.size[1] / 2 + cz);
  if (p.water) krajina.napust(bunka(p.water.x, p.water.y), p.water.level * LEVEL_H);
  const postav = (kind: string, x: number, y: number, side: number, rank: number): number | null => {
    const b0 = bunka(x, y);
    const fronta = [b0];
    for (const b of fronta) {
      const u = postavy.postav(kind, { b, patro: 0 }, side, rank, true);
      if (u) return u.id;
      if (fronta.length < 60) for (const j of g.sousedi[b]!) if (j >= 0 && !fronta.includes(j)) fronta.push(j);
    }
    return null;
  };
  const obsluhy = (p.engines ?? []).map((e): number[] => {
    const n = postavy.os.rules.units[e.kind]!.engine!.crew[1];
    return [postav(e.kind, e.x, e.y, e.side, 1), ...Array.from({ length: n }, () => postav('swordsman', e.x, e.y + 1, e.side, 1))].filter((id) => id !== null);
  });
  for (const ids of obsluhy) postavy.rozkaz(ids, { do: 'crew', on: true });
  muster(p, {
    army: postavy.vojsko as unknown as Army<Fighter>,
    add: postav,
    order: (ids, o) => { postavy.rozkaz(ids, o); },
    march: (ids, x, y, celem) => { postavy.pochod(ids, { b: bunka(x, y), patro: 0 }, celem); },
    wait: (s) => { for (let i = 0; i < s * 20; i++) postavy.krok(0.05); },
  });
  const lode = (p.ships ?? []).map((v) => [v, postav(v.kind, v.x, v.y, v.side, 1)] as const);
  const zapis = postavy.zapis();
  for (const [v, id] of lode) {
    const s = zapis.find((z) => z.ship?.tag === id);
    if (!s) continue;
    if (v.dir !== undefined) s.ship!.dir = v.dir;
    zapis.push(...crewOf(v, id!).map((c) => ({ ...c, b: s.b })));
  }
  postavy.nacti(zapis);
}
