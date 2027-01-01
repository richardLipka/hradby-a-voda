import { LEVEL_H } from '../sim/constants';
import { type EndLook, planSpan, type Viaduct } from '../sim/viaducts';
import type { Command, World } from '../sim/world';
import { type Mapka, MAPKA, type Misto } from './mapka';
import type { Obec, Osada } from './osada';
import { type Most, mostNad, mostZMapky, policka, prikaz, smazMost } from './vrstvy';

/** Mosty přes údolí na libovolné síti. Vedou po pásu dílků, který jde rovně přes protilehlé hrany; o všem ostatním rozhoduje kód hry na mapce. */
const S = MAPKA;
/** Víc dílků se na jednu mapku i s břehy nevejde. */
const NEJDELSI = 18;

/** Buňky rovně od místa m přes stranu e. */
function rovne(os: Osada, m: Misto, e: number, n: number): number[] {
  const out = [m.b];
  for (let k: Misto | null = os.prejdi(m, e); k && out.length < n && !out.includes(k.b); k = os.prejdi(k, e)) out.push(k.b);
  return out;
}
/** Pás z buňky a, který skončí co nejblíž buňce b. */
export function pas(os: Osada, a: number, b: number): number[] {
  const stred = (i: number): [number, number] => [0, 1].map((c) => os.g.quads[i]!.reduce((n, p) => n + os.g.P[p]![c]!, 0) / 4) as [number, number];
  const [x, z] = stred(b);
  let [best, dal]: [number[], number] = [[a], Infinity];
  for (let e = 0; e < 4; e++) {
    const l = rovne(os, { b: a, r: 0 }, e, NEJDELSI + 2);
    l.forEach((c, i) => { const [p, q] = stred(c); const d = Math.hypot(p - x, q - z) + i * 1e-4; if (d < dal - 1e-9) [best, dal] = [l.slice(0, i + 1), d]; });
  }
  return best;
}

export interface PlanMostu { bunky: number[]; most: Most | null; stary: number | null; proc: string | null; cena?: [string, number][] }
/** Most od buňky a k buňce b. Tažení od volného konce nedokončeného mostu ho prodlouží. */
export function naplanujMost(os: Osada, o: Obec, kind: string, a: number, b: number, look: EndLook | null): PlanMostu {
  const start = mostNad(o, a);
  const cil = mostNad(o, b);
  const volny = start?.most.v.end ? start : !start && look === null && cil?.most.v.end ? cil : null;
  const p = pas(os, a, b);
  const bunky = [...new Set([...p, ...(volny ? volny.most.bunky.map((c) => c.b) : [])])];
  const ne = (proc: string): PlanMostu => ({ bunky: p, most: null, stary: null, proc });
  if (p.length > NEJDELSI + 2) return ne('Tak dlouhý most tu postavit nejde.');
  const m = os.mapka(bunky, 3);
  if (!m) return ne('Pod mostem se síť láme nebo je moc dlouhý.');
  const w = os.nahraj(m, o, true);
  const xy = (c: number): [number, number] => { const s = policka(m, c); return [s % S, Math.floor(s / S)]; };
  const plan = planSpan(w, os.rules, kind, ...xy(a), ...xy(p[p.length - 1]!), look);
  const naSit = plan.tiles.map(([x, y]) => (x < 0 || y < 0 || x >= S || y >= S ? -1 : m.bunka[y * S + x]!)).filter((c) => c >= 0);
  if (!plan.span) return { ...ne(plan.problem ?? 'Sem se most nevejde.'), bunky: naSit.length > 0 ? naSit : p };
  if (plan.span.len > NEJDELSI) return { ...ne(`Na křivé síti má most nejvýš ${NEJDELSI} dílků.`), bunky: naSit };
  const most = mostZMapky(os, m, plan.span);
  if (!most) return { ...ne('Pod mostem se síť láme, široký most tudy nevede.'), bunky: naSit };
  const stary = plan.old ? os.nalozeno!.mosty.find((x) => x.v === plan.old)?.id ?? null : null;
  return { bunky: most.bunky.map((c) => c.b), most, stary, proc: null, cena: plan.cost };
}
export function postavMost(os: Osada, o: Obec, kind: string, a: number, b: number, look: EndLook | null): string | null {
  const { most, stary, proc, cena } = naplanujMost(os, o, kind, a, b, look);
  if (!most) return proc;
  if (!os.zdarma && cena) {
    const sklad = os.sklad(o);
    if (cena.some(([id, n]) => sklad[id]! < n)) return 'Na tuhle stavbu chybí suroviny.';
    for (const [id, n] of cena) o.utraceno[id] = (o.utraceno[id] ?? 0) + n;
  }
  if (stary !== null) o.mosty.delete(stary);
  o.mosty.set(most.bunky[0]!.b, most);
  uklidPodMostem(o, most);
  return null;
}
/** Co most zakryl, zmizí; stejně jako ve hře. */
function uklidPodMostem(o: Obec, most: Most): void {
  for (const { b } of most.bunky) { o.stromy.delete(b); o.pole.delete(b); o.poslap.delete(b); for (let k = 0; k < 8; k++) o.veci.delete(b * 8 + k); }
}

/** Příkaz hry pro celý most nad buňkou b. */
export function naMoste(os: Osada, o: Obec, b: number, f: (tile: number, v: Viaduct, w: World, m: Mapka) => Command | string): string | null {
  const n = mostNad(o, b);
  if (!n) return 'Tady žádný most není.';
  return prikaz(os, o, n.most.bunky.map((c) => c.b), (w, m) => { const t = policka(m, b); return f(t, w.viaductAt(t % S, Math.floor(t / S))!, w, m); }, 1, 2);
}
const dilek = (n: { most: Most; k: number }, os: Osada): number => Math.floor(n.k / os.rules.spans[n.most.v.kind]!.tiles);
/** Co se kliknutím na most přepne: brána věže, padací díl, nebo nic. */
export function prepniMost(os: Osada, o: Obec, b: number): string | null | false {
  const n = mostNad(o, b);
  if (!n || o.hradby.has(b) || o.domy.has(b)) return false;
  const i = dilek(n, os);
  const vez = n.most.v.towers.find((t) => t.i === i);
  if (!vez && n.most.v.draw !== i) return false;
  return naMoste(os, o, b, (tile) => ({ type: 'gate', tile, open: !(vez ?? n.most.v).open }));
}
/** Vloží do mostu padací díl. */
export const padaciDil = (os: Osada, o: Obec, b: number): string | null => naMoste(os, o, b, (tile) => ({ type: 'draw', tile, on: true, free: os.zdarma }));
/** Postaví na mostě věž, nebo přepne její bránu, když má stejnou výšku. */
export function vezNaMost(os: Osada, o: Obec, b: number, high: number, roof: boolean | null): string | null {
  const n = mostNad(o, b);
  if (n?.most.v.towers.find((t) => t.i === dilek(n, os))?.high === high) return prepniMost(os, o, b) || null;
  if (!n) return 'Mostní věž patří na most přes údolí.';
  return naMoste(os, o, b, (tile) => ({ type: 'bridgeTower', tile, on: true, high, ...(roof === null ? {} : { roof }), free: os.zdarma }));
}
/** Buňky jednoho dílku mostu na celou šířku. */
export function radaMostu(os: Osada, o: Obec, b: number): number[] {
  const n = mostNad(o, b);
  if (!n) return [b];
  const { tiles } = os.rules.spans[n.most.v.kind]!;
  const i = dilek(n, os);
  return n.most.bunky.slice(i * tiles, (i + 1) * tiles).map((c) => c.b);
}
/** Smaže z mostu věž, padací díl vrátí na pevný, a jinak ho zbourá celý. */
export function smazZMostu(os: Osada, o: Obec, b: number): string | null {
  const n = mostNad(o, b);
  if (!n) return 'Tady nic není.';
  const i = dilek(n, os);
  if (n.most.v.towers.some((t) => t.i === i)) return naMoste(os, o, b, (tile) => ({ type: 'bridgeTower', tile, on: false, high: 0, free: os.zdarma }));
  smazMost(o, n.id);
  return null;
}

/** Úrovně uzlů pod mostem, které unese: nejnižší a nejvyšší. Břehy se hýbat nesmějí. */
export function zamkyMostu(os: Osada, o: Obec, urovne: Int8Array): Map<number, [number, number]> {
  const out = new Map<number, [number, number]>();
  for (const { v, bunky } of o.mosty.values()) {
    const rule = os.rules.spans[v.kind]!;
    const { tiles } = rule;
    const nad = v.towers.length > 0 || v.tiers > 0 ? (rule.material === 'wood' ? rule.maxHeight : Math.min(rule.maxHeight, v.tiers * 3)) : 0;
    bunky.forEach(({ b, r }, k) => {
      const [i, l] = [Math.floor(k / tiles), k % tiles];
      if (l !== (tiles - 1) / 2) return;
      for (let c = 0; c < 4; c++) {
        // Rohy mapky SZ, SV, JV, JZ; podél mostu je dílek i a i + 1.
        const s = i + (v.dir === 0 ? (c === 1 || c === 2 ? 1 : 0) : c >= 2 ? 1 : 0);
        const uzel = os.g.quads[b]![(c + r) % 4]!;
        const kraj = (s === 0 && v.end?.at !== 0) || (s === v.len && v.end?.at !== 1);
        const deska = (v.ha + ((v.hb - v.ha) * s) / v.len) / LEVEL_H;
        const [lo, hi] = kraj ? [urovne[uzel]!, urovne[uzel]!] : [Math.ceil(deska - nad - 1e-6), Math.floor(deska + 0.02)];
        const old = out.get(uzel);
        out.set(uzel, old ? [Math.max(old[0], lo), Math.min(old[1], hi)] : [lo, hi]);
      }
    });
  }
  return out;
}
