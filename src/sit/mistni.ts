import type { Mrizka } from './generator';
import { type Bod, edgeKey, edgesOf } from './sit';

/**
 * Místní změny křivosti: každá platí jen v kruhu kolem místa, kde ji člověk položil, a okraj kruhu zůstane, kde byl.
 * Všechny jen posouvají body, kromě uzavřené smyčky, která do sítě vloží prstence nových buněk; ty se přidají na konec seznamu.
 * V nastavení sítě jsou jako text, takže tatáž volba dá vždy tutéž síť.
 */
export const MISTNI = {
  tah: ['Táhnout', 'Chyť síť a potáhni ji, kam chceš.'],
  vir: ['Vír', 'Klikni a ulice kolem místa se stočí. Se Shiftem na druhou stranu.'],
  vydut: ['Vydout', 'Klikni a buňky uprostřed se zvětší a okolí uhne ven.'],
  stahni: ['Stáhnout', 'Klikni a buňky se stáhnou ke středu, uprostřed budou menší.'],
  zlom: ['Zlom', 'Tažením nakresli čáru. Ulice, které ji kříží, se na ní zalomí do špičky. Se Shiftem na druhou stranu.'],
  posuv: ['Posuv', 'Tažením nakresli čáru. Síť se podél ní rozjede jako zemská kra při zlomu. Se Shiftem opačně.'],
  smycka: ['Uzavřená smyčka', 'Klikni a kolem místa vznikne kruhová ulice uzavřená do sebe. Do sítě se kvůli ní vloží nové buňky.'],
  narovnat: ['Narovnat', 'Klikni a buňky v kruhu se srovnají ke čtvercům.'],
  vyhladit: ['Vyhladit', 'Klikni a ostré ohyby čar v kruhu se zaoblí.'],
} as const;
export type DruhMistni = keyof typeof MISTNI;
/** Druhy, které se kreslí tažením z místa na místo. */
export const TAZENE: ReadonlySet<DruhMistni> = new Set<DruhMistni>(['tah', 'zlom', 'posuv']);
export interface Mistni {
  druh: DruhMistni;
  /** Po kolikátém rozšíření mapy úprava přišla; dřívější rozšíření tak navazují na okraj, jaký byl tehdy. */ po: number;
  x: number; z: number; /** Dosah v dílcích. */ r: number;
  /** Síla −1 až 1, u smyčky počet prstenců. */ s: number;
  /** Druhý konec tažení. */ x2: number; z2: number;
}
export const MEZE_MISTNICH = { r: [1.5, 14, 0.5], s: [0.1, 1, 0.05], prstencu: [1, 4, 1] } as const;
const NEJVIC = 200;
const na = (n: number): number => Math.round(n * 100) / 100 + 0;

export const pisMistni = (l: readonly Mistni[]): string => l.map((u) => [u.druh, u.po, na(u.x), na(u.z), na(u.r), na(u.s), ...(TAZENE.has(u.druh) ? [na(u.x2), na(u.z2)] : [])].join('_')).join('~');
/** Čemu nerozumí, vynechá. */
export function ctiMistni(text: string): Mistni[] {
  return text.split('~').flatMap((t): Mistni[] => {
    const [druh, ...cisla] = t.split('_');
    if (druh === undefined || !Object.hasOwn(MISTNI, druh)) return [];
    const d = druh as DruhMistni;
    const [po, x, z, r, s, x2 = 0, z2 = 0] = cisla.map(Number) as [number, number, number, number, number, number?, number?];
    if (cisla.length !== (TAZENE.has(d) ? 7 : 5) || ![po, x, z, r, s, x2, z2].every((n) => Number.isFinite(n) && Math.abs(n) < 500)) return [];
    const { r: R, prstencu } = MEZE_MISTNICH;
    return [{ druh: d, po: Math.max(0, Math.round(po)), x, z, r: Math.min(R[1], Math.max(R[0], r)), s: d === 'smycka' ? Math.min(prstencu[1], Math.max(1, Math.round(s))) : Math.min(1, Math.max(-1, s)), x2, z2 }];
  }).slice(0, NEJVIC);
}

const kriz = (a: Bod, b: Bod, c: Bod): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const vypukla = (P: readonly Bod[], q: number[], eps: number): boolean => q.every((_, i) => kriz(P[q[i]!]!, P[q[(i + 1) % 4]!]!, P[q[(i + 2) % 4]!]!) > eps);
/** Útlum: uprostřed 1, na kraji kruhu 0, obojí bez hrany. */
const utlum = (d: number): number => (d >= 1 ? 0 : (1 - d * d) ** 2);

/** Kam bod posune úprava se silou k (0 až 1). */
function posun(u: Mistni, [x, z]: Bod, k: number): Bod {
  const [dx, dz] = [x - u.x, z - u.z];
  const [tx, tz] = [u.x2 - u.x, u.z2 - u.z];
  const d = Math.hypot(dx, dz) / u.r;
  const f = utlum(d) * k;
  if (f === 0 && u.druh !== 'zlom' && u.druh !== 'posuv') return [x, z];
  switch (u.druh) {
    case 'tah': return [x + tx * f, z + tz * f];
    case 'vir': { const a = u.s * Math.PI * 0.75 * f; const [c, n] = [Math.cos(a), Math.sin(a)]; return [u.x + dx * c - dz * n, u.z + dx * n + dz * c]; }
    case 'vydut': return [x + dx * u.s * 0.9 * f, z + dz * u.s * 0.9 * f];
    case 'stahni': return [x - dx * u.s * 0.6 * f, z - dz * u.s * 0.6 * f];
    case 'zlom': case 'posuv': {
      const l = Math.hypot(tx, tz) || 1;
      const [ex, ez] = [tx / l, tz / l];
      const [podel, kolmo] = [dx * ex + dz * ez, dx * -ez + dz * ex];
      // Za konci čáry zlom postupně zanikne.
      const kraj = utlum(Math.max(0, -podel, podel - l) / u.r) * k * u.s;
      const n = Math.abs(kolmo) / u.r;
      const o = u.druh === 'zlom' ? kolmo === 0 ? 0 : Math.abs(kolmo) * utlum(n) * 1.8 : Math.tanh(kolmo / 0.45) * utlum(n) * 1.5;
      return [x + ex * o * kraj, z + ez * o * kraj];
    }
    default: return [x, z];
  }
}

/** Srovná buňky kolem místa ke čtvercům; vaha řekne, jak moc se který bod smí hnout. */
function uvolni(P: Bod[], quads: readonly number[][], vaha: Float64Array, kroku: number): void {
  const jen = quads.filter((q) => q.some((p) => vaha[p]! > 0));
  const kolem = new Map<number, number[][]>();
  for (const q of jen) for (const p of q) { const l = kolem.get(p); if (l) l.push(q); else kolem.set(p, [q]); }
  for (let i = 0; i < kroku; i++) {
    const S = new Map<number, Bod>();
    for (const q of jen) {
      const c: Bod = [q.reduce((n, p) => n + P[p]![0], 0) / 4, q.reduce((n, p) => n + P[p]![1], 0) / 4];
      let [fx, fz, obsah] = [0, 0, 0];
      q.forEach((p, j) => { const [a, b] = [P[p]!, P[q[(j + 1) % 4]!]!]; obsah += a[0] * b[1] - b[0] * a[1]; fx += a[0] - c[0]; fz += a[1] - c[1]; [fx, fz] = [-fz, fx]; });
      const l = Math.hypot(fx, fz) || 1;
      const k = (Math.SQRT1_2 * (0.35 + 0.65 * Math.sqrt(Math.max(0.05, obsah / 2)))) / l;
      fx *= k; fz *= k;
      for (const p of q) { const s = S.get(p) ?? [0, 0]; s[0] += c[0] + fx - P[p]![0]; s[1] += c[1] + fz - P[p]![1]; S.set(p, s); [fx, fz] = [-fz, fx]; }
    }
    for (const [p, [sx, sz]] of S) {
      if (vaha[p] === 0) continue;
      const l = kolem.get(p)!;
      const k = (0.5 * vaha[p]!) / l.length;
      const old = P[p]!;
      const good = l.filter((q) => vypukla(P, q, 1e-6)).length;
      P[p] = [old[0] + sx * k, old[1] + sz * k];
      if (l.filter((q) => vypukla(P, q, 1e-6)).length < good) P[p] = old;
    }
  }
}
function vyhlad(P: Bod[], quads: readonly number[][], vaha: Float64Array, kroku: number): void {
  const vedle = new Map<number, Set<number>>();
  for (const q of quads) q.forEach((p, j) => { if (vaha[p] === 0) return; let l = vedle.get(p); if (!l) vedle.set(p, l = new Set()); l.add(q[(j + 1) % 4]!).add(q[(j + 3) % 4]!); });
  for (let i = 0; i < kroku; i++) {
    const old = P.map((p): Bod => [p[0], p[1]]);
    for (const [p, l] of vedle) { let [x, z] = [0, 0]; for (const o of l) { x += old[o]![0]; z += old[o]![1]; } const k = 0.5 * vaha[p]!; P[p] = [old[p]![0] + (x / l.size - old[p]![0]) * k, old[p]![1] + (z / l.size - old[p]![1]) * k]; }
  }
}

/** Buňky kolem místa, které tvoří jeden souvislý kus bez děr, a uzly jeho obrysu dokola. */
function kus(g: Mrizka, x: number, z: number, r: number): { uvnitr: Set<number>; obrys: number[] } | null {
  const stred = g.quads.map((q): Bod => [q.reduce((n, p) => n + g.P[p]![0], 0) / 4, q.reduce((n, p) => n + g.P[p]![1], 0) / 4]);
  const od = (i: number): number => Math.hypot(stred[i]![0] - x, stred[i]![1] - z);
  let start = 0;
  for (let i = 1; i < stred.length; i++) if (od(i) < od(start)) start = i;
  // Když je obrys v některém bodě přiškrcený, zkusí se kousek menší kruh.
  for (let R = r; R > 0.4; R -= 0.25) {
    const uvnitr = new Set([start]);
    const fronta = [start];
    for (let i = fronta.pop(); i !== undefined; i = fronta.pop()) for (const o of g.sousedi[i]!) if (o >= 0 && !uvnitr.has(o) && od(o) <= R) { uvnitr.add(o); fronta.push(o); }
    if ([...uvnitr].some((i) => g.quads[i]!.some((p) => g.rim.has(p)))) continue;
    const dalsi = new Map<number, number>();
    let cisty = true;
    for (const i of uvnitr) g.quads[i]!.forEach((a, k) => { if (uvnitr.has(g.sousedi[i]![k]!)) return; if (dalsi.has(a)) cisty = false; dalsi.set(a, g.quads[i]![(k + 1) % 4]!); });
    if (!cisty) continue;
    const obrys: number[] = [];
    const prvni = dalsi.keys().next().value!;
    for (let a = prvni; obrys.length === 0 || a !== prvni; a = dalsi.get(a)!) obrys.push(a);
    if (obrys.length === dalsi.size) return { uvnitr, obrys };
  }
  return null;
}
/** Vloží kolem místa prstence buněk. */
function smycka(g: Mrizka, u: Mistni): Mrizka | string {
  const prstencu = Math.max(1, Math.round(u.s));
  const k = kus(g, u.x, u.z, u.r);
  if (!k) return 'Tady je smyčka moc blízko okraje. Zkus to dál od něj.';
  const { uvnitr, obrys } = k;
  const quads = g.quads.map((q) => [...q]);
  const P = g.P.map((p): Bod => [p[0], p[1]]);
  // Obsah buněk se zachová: okolí prstence uhne ven o tolik, kolik nové buňky zaberou.
  const navic = (2 * obrys.length * prstencu) / Math.PI / 2;
  const daleko = u.r * 2.2 + 2 * prstencu;
  const max = Math.min(...[...g.rim].map((p) => Math.hypot(P[p]![0] - u.x, P[p]![1] - u.z)));
  const dosah = Math.min(daleko, max);
  P.forEach((p, i) => {
    const d = Math.hypot(p[0] - u.x, p[1] - u.z);
    if (d < 1e-6 || d >= dosah || g.rim.has(i)) return;
    const t = Math.min(1, Math.max(0, (d - u.r) / Math.max(0.5, dosah - u.r)));
    const ven = Math.sqrt(d * d + navic) - d;
    const f = d < u.r ? 0 : 1 - t * t * (3 - 2 * t);
    P[i] = [p[0] + ((p[0] - u.x) / d) * ven * f, p[1] + ((p[1] - u.z) / d) * ven * f];
  });
  const vnejsi = obrys.map((p) => P[p]!);
  const puvodni = obrys.map((p) => g.P[p]!);
  let venku = obrys;
  for (let n = 1; n <= prstencu; n++) {
    const novy = obrys.map((_, i) => { const t = n / prstencu; P.push([vnejsi[i]![0] + (puvodni[i]![0] - vnejsi[i]![0]) * t, vnejsi[i]![1] + (puvodni[i]![1] - vnejsi[i]![1]) * t]); return P.length - 1; });
    obrys.forEach((_, i) => { const j = (i + 1) % obrys.length; quads.push([novy[j]!, novy[i]!, venku[i]!, venku[j]!]); });
    venku = novy;
  }
  const kam = new Map(obrys.map((p, i) => [p, venku[i]!]));
  for (const i of uvnitr) quads[i] = quads[i]!.map((p) => kam.get(p) ?? p);
  const vaha = Float64Array.from(P, (p, i) => (g.rim.has(i) ? 0 : utlum(Math.hypot(p[0] - u.x, p[1] - u.z) / (dosah * 1.15)) ** 0.5));
  uvolni(P, quads, vaha, 90);
  const E = edgesOf(quads);
  return { P, quads, rim: g.rim, mira: g.mira, sousedi: quads.map((q, i) => q.map((a, e) => E.get(edgeKey(a, q[(e + 1) % 4]!))!.find((j) => j !== i) ?? -1)) };
}

export interface Vysledek { g: Mrizka; /** Jaký díl síly šel použít, aby se žádná buňka nepřeklopila. */ sila: number; /** Proč to nešlo. */ proc?: string }
/** Použije jednu úpravu; původní síť nezmění. */
export function uprava(g: Mrizka, u: Mistni): Vysledek {
  const pred = g.quads.map((q) => vypukla(g.P, q, 0.02));
  if (u.druh === 'smycka') {
    const n = smycka(g, u);
    if (typeof n === 'string') return { g, sila: 0, proc: n };
    return n.quads.every((q, i) => (i < pred.length && !pred[i]) || vypukla(n.P, q, 1e-3)) ? { g: n, sila: 1 } : { g, sila: 0, proc: 'Sem se smyčka nevejde. Zkus jiné místo nebo míň prstenců.' };
  }
  if (u.druh === 'narovnat' || u.druh === 'vyhladit') {
    const P = g.P.map((p): Bod => [p[0], p[1]]);
    const vaha = Float64Array.from(P, (p, i) => (g.rim.has(i) ? 0 : utlum(Math.hypot(p[0] - u.x, p[1] - u.z) / u.r)));
    const kroku = Math.max(1, Math.round(Math.abs(u.s) * (u.druh === 'narovnat' ? 80 : 12)));
    (u.druh === 'narovnat' ? uvolni : vyhlad)(P, g.quads, vaha, kroku);
    return g.quads.every((q, i) => !pred[i] || vypukla(P, q, 1e-3)) ? { g: { ...g, P }, sila: 1 } : { g, sila: 0, proc: 'Tady už se síť víc vyhladit nedá.' };
  }
  for (let k = 1; k > 0.04; k *= 0.85) {
    const P = g.P.map((p) => posun(u, p, k));
    if (g.quads.every((q, i) => !pred[i] || vypukla(P, q, 0.02))) return { g: { ...g, P }, sila: k };
  }
  return { g, sila: 0, proc: 'Víc už se síť v tomhle místě ohnout nedá.' };
}
