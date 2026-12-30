import { DOOR_NONE, structure } from '../sim/walls';
import type { BuildSpec } from '../sim/world';
import type { Mrizka } from './generator';
import { postavHradbu, srovnejOchozy } from './hradby';
import type { Obec, Osada } from './osada';

/** Kudy vede hradba kolem města: prstenec buněk kousek od okraje sítě a všechno uvnitř. */
export function prstenec(g: Mrizka): { hradba: Set<number>; uvnitr: Set<number> } {
  const kolem = new Map<number, number[]>();
  g.quads.forEach((q, i) => { for (const p of q) { const l = kolem.get(p); if (l) l.push(i); else kolem.set(p, [i]); } });
  const vedle = (i: number): number[] => g.quads[i]!.flatMap((p) => kolem.get(p)!);
  const kraj = new Set(g.quads.flatMap((q, i) => (q.some((p) => g.rim.has(p)) ? [i] : [])));
  const dalsi = new Set([...kraj].flatMap(vedle));
  // Největší souvislý vnitřek, hradba ho obejde dokola.
  const seen = new Set<number>();
  let best: number[] = [];
  g.quads.forEach((_, i) => {
    if (dalsi.has(i) || seen.has(i)) return;
    const list = [i];
    seen.add(i);
    for (const c of list) for (const j of g.sousedi[c]!) if (j >= 0 && !dalsi.has(j) && !seen.has(j)) { seen.add(j); list.push(j); }
    if (list.length > best.length) best = list;
  });
  const uvnitr = new Set(best);
  return { hradba: new Set(best.flatMap(vedle).filter((j) => !uvnitr.has(j))), uvnitr };
}

/** Obežene město hradbou: brány tam, kudy ven vede ulice, věže v rozích a po pár dílech. Domy venku zmizí. */
export function opevni(os: Osada, o: Obec, spec: BuildSpec): void {
  const { hradba, uvnitr } = prstenec(os.g);
  if (uvnitr.size < 12) return;
  for (const i of [...o.domy.keys()]) if (!uvnitr.has(i)) o.domy.delete(i);
  const s = structure({ type: 'wall', ...spec }, os.rules);
  for (const i of hradba) o.hradby.set(i, { hlavni: i, rot: 0, at: [0, 0], s });
  const sousedi = os.g.sousedi;
  const strany = (i: number): number[] => [0, 1, 2, 3].filter((e) => hradba.has(sousedi[i]![e]!));
  const rovne = (i: number): boolean => { const l = strany(i); return l.length === 2 && (l[1]! - l[0]!) === 2; };
  const brany = new Set<number>();
  for (const i of hradba) {
    if (!o.cesty.has(i)) continue;
    const ven = [0, 1, 2, 3].filter((e) => !strany(i).includes(e)).map((e) => sousedi[i]![e]!);
    if (!rovne(i) || !ven.every((j) => j >= 0 && o.cesty.has(j)) || sousedi[i]!.some((j) => brany.has(j))) continue;
    if (postavHradbu(os, o, i, 'gate', { size: 1 }) === null) brany.add(i);
  }
  if (brany.size === 0) nahradniBrana(os, o, hradba, uvnitr, [...hradba].filter(rovne), brany);
  // Kudy se neprojde branou, tam ulice skončí u hradby: pod zdí a za ní zbude jen to, kam se branou dojde.
  const venku = new Set(brany);
  for (const i of venku) for (const j of sousedi[i]!) if (j >= 0 && o.cesty.has(j) && !hradba.has(j) && !uvnitr.has(j)) venku.add(j);
  for (const i of [...o.cesty.keys()]) if (!uvnitr.has(i) && !venku.has(i)) o.cesty.delete(i);
  const poradi: number[] = [];
  const videno = new Set<number>();
  for (const start of hradba) {
    if (videno.has(start)) continue;
    let c: number | undefined = start;
    while (c !== undefined) { videno.add(c); poradi.push(c); c = sousedi[c]!.find((j) => hradba.has(j) && !videno.has(j)); }
  }
  let od = 9;
  for (const i of poradi) {
    od++;
    if (brany.has(i) || od < 3 || (rovne(i) && od < 6)) continue;
    // Do věže se chodí z města, do rohové jen z ochozu. Strany vchodu jdou od východu po směru hodin, hrany buňky od severu.
    const dovnitr = [0, 1, 2, 3].find((e) => uvnitr.has(sousedi[i]![e]!) && !o.domy.has(sousedi[i]![e]!));
    if (postavHradbu(os, o, i, 'tower', { size: 0, door: dovnitr === undefined ? DOOR_NONE : (dovnitr + 3) % 4 }) === null) od = 0;
  }
  srovnejOchozy(os, o);
}

/** Když se žádná ulice netrefila do rovného kusu hradby, povede k nejbližšímu takovému nová. */
function nahradniBrana(os: Osada, o: Obec, hradba: Set<number>, uvnitr: Set<number>, mista: number[], brany: Set<number>): void {
  const zpet = new Map<number, number>();
  const fronta = [...o.cesty.keys()].filter((i) => uvnitr.has(i));
  for (const i of fronta) zpet.set(i, -1);
  const rovna = new Set(mista);
  for (const i of fronta) for (const j of os.g.sousedi[i]!) {
    if (j < 0 || zpet.has(j) || o.domy.has(j)) continue;
    if (hradba.has(j)) {
      if (!rovna.has(j) || postavHradbu(os, o, j, 'gate', { size: 1 }) !== null) continue;
      brany.add(j);
      const ulice = [...o.cesty.values()][0]!;
      for (let c = i; c >= 0; c = zpet.get(c)!) if (!o.cesty.has(c)) o.cesty.set(c, ulice);
      o.cesty.set(j, ulice);
      for (const k of os.g.sousedi[j]!) if (k >= 0 && !hradba.has(k) && !uvnitr.has(k)) o.cesty.set(k, ulice);
      return;
    }
    if (uvnitr.has(j)) { zpet.set(j, i); fronta.push(j); }
  }
}
