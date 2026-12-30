import { hash } from '../sim/hash';
import type { Mrizka, Volby } from './generator';
import { type Bod, edgeKey, edgesOf } from './sit';

/**
 * Rozšíření hotové sítě. Staré body a buňky zůstanou na svém místě i se svými čísly, nové se připojí za ně.
 * Město, terén i voda uložené podle čísel buněk proto platí dál.
 *
 * Postup: každé dvě hrany okraje se vezmou jako jedna → pás za okrajem se vyplní trojúhelníky → ty se spojí do dvojic
 * a rozdělí na čtyřúhelníky, takže půlky hran padnou na body, které už na okraji jsou → nové body se uvolní ke čtvercům.
 */
export const SMERY = { k: 'na všechny strany', s: 'na sever', v: 'na východ', j: 'na jih', z: 'na západ' } as const;
export type Smer = keyof typeof SMERY;
/** O kolik dílků jde síť zvětšit najednou. */
export const KOLIK = [3, 12, 1] as const;
/** Větší město by se už překreslovalo příliš dlouho. */
export const NEJVIC_BUNEK = 6000;
const KROK: Record<Exclude<Smer, 'k'>, Bod> = { s: [0, -1], v: [1, 0], j: [0, 1], z: [-1, 0] };

export type Rozsireni = [Smer, number];
/** Seznam rozšíření je v nastavení sítě jako text, třeba „k4,v6“. Co mu nerozumí, vynechá. */
export function ctiRozsireni(s: string): Rozsireni[] {
  return s.split(',').flatMap((x): Rozsireni[] => { const m = /^([ksvjz])(\d{1,2})$/.exec(x); const n = Number(m?.[2]); return m && n >= KOLIK[0] && n <= KOLIK[1] ? [[m[1] as Smer, n]] : []; }).slice(0, 40);
}
export const pisRozsireni = (l: readonly Rozsireni[]): string => l.map(([s, n]) => `${s}${n}`).join();

const kriz = (a: Bod, b: Bod, c: Bod): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const dal = (a: Bod, b: Bod): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plocha = (l: Bod[]): number => l.reduce((n, a, i) => { const b = l[(i + 1) % l.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const stred = (l: Bod[]): Bod => [l.reduce((n, p) => n + p[0], 0) / l.length, l.reduce((n, p) => n + p[1], 0) / l.length];
function uvnitr(l: Bod[], [x, y]: Bod): boolean {
  let on = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [a, b] = [l[i]!, l[j]!]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on; }
  return on;
}
function kUsecce(p: Bod, a: Bod, b: Bod): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
}
const kObrysu = (l: Bod[], p: Bod): number => l.reduce((n, a, i) => Math.min(n, kUsecce(p, a, l[(i + 1) % l.length]!)), Infinity);

/** Vnější obrys sítě, uzly v pořadí. */
function obrys(g: Mrizka): number[] {
  const dalsi = new Map<number, number[]>();
  g.quads.forEach((q, i) => q.forEach((a, k) => { if (g.sousedi[i]![k]! < 0) { const l = dalsi.get(a); const b = q[(k + 1) % 4]!; if (l) l.push(b); else dalsi.set(a, [b]); } }));
  let best: number[] = [];
  let nej = 0;
  for (const s of [...dalsi.keys()]) {
    const l: number[] = [];
    for (let a: number | undefined = s; a !== undefined; a = dalsi.get(a)?.pop()) { if (l.length > 0 && a === s) break; l.push(a); }
    const n = l.length > 2 ? Math.abs(plocha(l.map((p) => g.P[p]!))) : 0;
    if (n > nej) [best, nej] = [l, n];
  }
  return best;
}

/** Delaunayova triangulace; hrany v seznamu drzi v ní budou vždycky. Trojúhelníky mají kladnou plochu. */
function trojuhelniky(P0: Bod[], drzi: [number, number][]): number[][] {
  // Body pravidelné mřížky leží po čtyřech na kružnici, nepatrné rozházení rozhodne vždy stejně.
  const P = P0.map(([x, y], i): Bod => [x + hash(i, 71) * 1e-4, y + hash(i, 72) * 1e-4]);
  const n = P.length;
  P.push([-1e4, -1e4], [1e4, -1e4], [0, 1e4]);
  interface T { v: [number, number, number]; x: number; y: number; r: number }
  const novy = (a: number, b: number, c: number): T => {
    if (kriz(P[a]!, P[b]!, P[c]!) < 0) [b, c] = [c, b];
    const [[ax, ay], [bx, by], [cx, cy]] = [P[a]!, P[b]!, P[c]!];
    const d = 2 * ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    const [e, f] = [(bx - ax) ** 2 + (by - ay) ** 2, (cx - ax) ** 2 + (cy - ay) ** 2];
    const [x, y] = [((cy - ay) * e - (by - ay) * f) / d, ((bx - ax) * f - (cx - ax) * e) / d];
    return { v: [a, b, c], x: ax + x, y: ay + y, r: x * x + y * y };
  };
  let tri = [novy(n, n + 1, n + 2)];
  for (let p = 0; p < n; p++) {
    const [x, y] = P[p]!;
    const kraj = new Map<number, [number, number]>();
    tri = tri.filter((t) => {
      if ((x - t.x) ** 2 + (y - t.y) ** 2 > t.r) return true;
      t.v.forEach((a, k) => { const b = t.v[(k + 1) % 3]!; const e = edgeKey(a, b); if (kraj.has(e)) kraj.delete(e); else kraj.set(e, [a, b]); });
      return false;
    });
    for (const [a, b] of kraj.values()) tri.push(novy(a, b, p));
  }
  const F = tri.map((t): number[] => [...t.v]);
  // Chybějící hrany se vynutí překlápěním úhlopříček, které je kříží.
  for (const [a, b] of drzi) for (let pokus = 0; pokus < 200; pokus++) {
    const E = edgesOf(F);
    if (E.has(edgeKey(a, b))) break;
    let hnulo = false;
    for (const [e, l] of E) {
      const [c, d] = [Math.floor(e / 1e6), e % 1e6];
      if (l.length < 2 || c === a || c === b || d === a || d === b) continue;
      if (kriz(P[a]!, P[b]!, P[c]!) * kriz(P[a]!, P[b]!, P[d]!) >= 0 || kriz(P[c]!, P[d]!, P[a]!) * kriz(P[c]!, P[d]!, P[b]!) >= 0) continue;
      const [s, t] = l.map((i) => F[i]!.find((v) => v !== c && v !== d)!) as [number, number];
      if (kriz(P[s]!, P[t]!, P[c]!) * kriz(P[s]!, P[t]!, P[d]!) >= 0) continue;
      for (const [i, v] of [[l[0]!, c], [l[1]!, d]] as const) F[i] = kriz(P[s]!, P[t]!, P[v]!) > 0 ? [s, t, v] : [t, s, v];
      hnulo = true;
      break;
    }
    if (!hnulo) break;
  }
  return F.filter((f) => f.every((v) => v < n));
}

/** Vypuklý čtyřúhelník bez tupých rohů? Vrátí nejhorší odchylku od pravého úhlu ve stupních. */
const odchylka = (l: Bod[]): number => Math.max(...l.map((p, i) => { const [a, b] = [l[(i + 3) % 4]!, l[(i + 1) % 4]!]; const u = (Math.atan2(kriz(p, b, a), (b[0] - p[0]) * (a[0] - p[0]) + (b[1] - p[1]) * (a[1] - p[1])) * 180) / Math.PI; return u <= 0 ? 999 : Math.abs(u - 90); }));

/** Přidá k síti buňky a dopočítá sousedy; staré buňky a body se jen převezmou. */
function pripoj(g: Mrizka, P: Bod[], nove: number[][]): Mrizka {
  const quads = [...g.quads, ...nove];
  const E = edgesOf(quads);
  const rim = new Set<number>();
  for (const [e, l] of E) if (l.length === 1) rim.add(Math.floor(e / 1e6)).add(e % 1e6);
  return { P, quads, rim, mira: g.mira, sousedi: quads.map((q, i) => q.map((a, k) => E.get(edgeKey(a, q[(k + 1) % 4]!))!.find((j) => j !== i) ?? -1)) };
}

/** Pravoúhlá síť pokračuje dalšími čtverci. */
function rovne(g: Mrizka, patri: (p: Bod) => boolean, venku: (p: Bod) => boolean, [x0, y0, x1, y1]: number[]): Mrizka | null {
  const [ox, oy] = g.P[0]!;
  const cele = (n: number): boolean => Math.abs(n - Math.round(n)) < 1e-4;
  if (!g.P.every(([x, y]) => cele(x - ox) && cele(y - oy)) || g.quads.some((q) => Math.abs(plocha(q.map((p) => g.P[p]!)) - 1) > 1e-3)) return null;
  const P = [...g.P];
  const at = new Map(P.map(([x, y], i) => [`${Math.round(x - ox)},${Math.round(y - oy)}`, i]));
  const bod = (i: number, j: number): number => { const k = `${i},${j}`; let n = at.get(k); if (n === undefined) { n = P.length; P.push([ox + i, oy + j]); at.set(k, n); } return n; };
  const nove: number[][] = [];
  for (let j = Math.floor(y0! - oy); j <= y1! - oy; j++) for (let i = Math.floor(x0! - ox); i <= x1! - ox; i++) { const c: Bod = [ox + i + 0.5, oy + j + 0.5]; if (venku(c) && patri(c)) nove.push([bod(i, j), bod(i + 1, j), bod(i + 1, j + 1), bod(i, j + 1)]); }
  return pripoj(g, P, nove);
}

/** O kolik stupňů se okraj v uzlu lomí; záporně = zářez dovnitř sítě. */
const lom = (a: Bod, p: Bod, b: Bod): number => (Math.atan2(kriz(a, p, b), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) * 180) / Math.PI;
/** Ostré zářezy v okraji vyplní po jedné buňce, aby se na něj dalo rovně navázat. */
function zaplnZarezy(g: Mrizka, kraj0: number[], patri: (p: Bod) => boolean, mez: number): { P: Bod[]; nove: number[][]; kraj: number[] } {
  const [P, nove, kraj] = [[...g.P], [] as number[][], [...kraj0]];
  for (let n = 0; n < kraj0.length; n++) {
    let [best, nej] = [-1, mez];
    const at = (i: number): Bod => P[kraj[(i + kraj.length) % kraj.length]!]!;
    const roh = (i: number): Bod => { const [a, p, b] = [at(i - 1), at(i), at(i + 1)]; return [a[0] + b[0] - p[0], a[1] + b[1] - p[1]]; };
    for (let i = 0; i < kraj.length; i++) {
      const l = lom(at(i - 1), at(i), at(i + 1));
      if (l >= nej) continue;
      const q = roh(i);
      if (!patri(q) || uvnitr(kraj.map((p) => P[p]!), q) || lom(at(i - 2), at(i - 1), q) < -110 || lom(q, at(i + 1), at(i + 2)) < -110) continue;
      if (kraj.some((p, k) => { const d = Math.abs(k - i); return Math.min(d, kraj.length - d) > 1 && dal(P[p]!, q) < 0.6; })) continue;
      [best, nej] = [i, l];
    }
    if (best < 0) break;
    const [a, p, b] = [-1, 0, 1].map((o) => kraj[(best + o + kraj.length) % kraj.length]!) as [number, number, number];
    const c = P.length;
    P.push(roh(best));
    const q = [p, a, c, b];
    nove.push(plocha(q.map((x) => P[x]!)) > 0 ? q : [p, b, c, a]);
    kraj[best] = c;
  }
  return { P, nove, kraj };
}

/** Body rovnoměrně po budoucím okraji. */
function novyOkraj(l: Bod[], smer: Smer, kolik: number, patri: (p: Bod) => boolean): Bod[] {
  const kand: Bod[] = [];
  if (smer === 'k') {
    l.forEach((p, i) => {
      const [a, b] = [l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!];
      const uhel = (s: Bod, t: Bod): number => Math.atan2(t[1] - s[1], t[0] - s[0]) - Math.PI / 2;
      const u = uhel(a, p);
      const o = (lom(a, p, b) * Math.PI) / 180;
      // Kolem rohu se okraj stočí obloukem.
      for (let k = 0; k <= 12; k++) { const f = u + (o * k) / 12; kand.push([p[0] + Math.cos(f) * kolik, p[1] + Math.sin(f) * kolik]); }
      for (const t of [0.25, 0.5, 0.75]) { const f = uhel(p, b); kand.push([p[0] + (b[0] - p[0]) * t + Math.cos(f) * kolik, p[1] + (b[1] - p[1]) * t + Math.sin(f) * kolik]); }
    });
  } else {
    const [dx, dy] = KROK[smer];
    const napric = (p: Bod): number => p[0] * dy + p[1] * dx;
    const kraje = [l.reduce((a, b) => (napric(b) < napric(a) - 1e-6 ? b : a)), l.reduce((a, b) => (napric(b) > napric(a) + 1e-6 ? b : a))];
    for (const p of kraje) for (let s = 2; s < kolik; s += 2) kand.push([p[0] + dx * s, p[1] + dy * s]);
    l.forEach((p, i) => { const b = l[(i + 1) % l.length]!; for (const t of [0, 0.25, 0.5, 0.75]) { const q: Bod = [p[0] + (b[0] - p[0]) * t + dx * kolik, p[1] + (b[1] - p[1]) * t + dy * kolik]; if (!patri([q[0] + dx * 0.6, q[1] + dy * 0.6])) kand.push(q); } });
  }
  const out: Bod[] = [];
  for (const p of kand) if (kObrysu(l, p) > Math.min(1.4, kolik - 0.05) && (smer !== 'k' || kObrysu(l, p) > kolik - 0.05) && !uvnitr(l, p) && out.every((q) => dal(p, q) > 1.85)) out.push(p);
  return out;
}

/** Jeden pokus o vyplnění pásu; posun = od kterého uzlu se hrany okraje berou po dvou. */
function pokus(g: Mrizka, v: Volby, { P: P0, nove: vyplne, kraj }: ReturnType<typeof zaplnZarezy>, okraj: Bod[], posun: number, seminko: number, patri: (p: Bod) => boolean, [x0, y0, x1, y1]: number[]): { nova: Mrizka; vada: number } | null {
  const obrysu = kraj.map((p) => P0[p]!);
  const R = kraj.length / 2;
  /** Hrubé body: napřed ty na starém okraji, za nimi nové. */
  const H: Bod[] = Array.from({ length: R }, (_, i) => P0[kraj[(2 * i + posun) % kraj.length]!]!);
  const hrana = Array.from({ length: R }, (_, i): [number, number] => [i, (i + 1) % R]);
  const hruby = H.slice();
  H.push(...okraj);
  const pravouhle = v.zaklad === 'ctverce' || v.zaklad === 'mix' || (v.zaklad === 'dlazba' && v.dlazba === 'cihly');
  const [a, b] = pravouhle ? [2, 2] : [2.14, 1.853];
  // Pravoúhlá mřížka se přiloží na roh okraje, aby na ni řady navázaly.
  const [px, py] = pravouhle ? H[0]! : [0, 0];
  for (let j = Math.floor((y0! - py) / b); j <= (y1! - py) / b; j++) for (let i = Math.floor((x0! - px) / a) - 1; i <= (x1! - px) / a; i++) {
    const p: Bod = [px + (i + (pravouhle || j % 2 === 0 ? 0 : 0.5)) * a, py + j * b];
    if (patri(p) && !uvnitr(obrysu, p) && kObrysu(obrysu, p) > 1.25 && okraj.every((q) => dal(p, q) > 1.35)) H.push(p);
  }
  if (H.length === R) return null;
  let T = trojuhelniky(H, hrana).filter((t) => { const l = t.map((p) => H[p]!); const c = stred(l); return !uvnitr(hruby, c) && Math.max(dal(l[0]!, l[1]!), dal(l[1]!, l[2]!), dal(l[2]!, l[0]!)) < 4.2 && patri(c); });
  const stare = new Set(hrana.map(([p, q]) => edgeKey(p, q)));
  // Zuby na novém okraji, střepy a místa, kde by síť držela jen za roh, pryč.
  for (let znovu = true; znovu;) {
    const E = edgesOf(T);
    const volne = (t: number[]): number => t.filter((p, k) => { const e = edgeKey(p, t[(k + 1) % 3]!); return E.get(e)!.length === 1 && !stare.has(e); }).length;
    const uRohu = new Map<number, number>();
    const pocitej = (e: number): void => { for (const p of [Math.floor(e / 1e6), e % 1e6]) uRohu.set(p, (uRohu.get(p) ?? 0) + 1); };
    for (const [e, l] of E) if (l.length === 1 && !stare.has(e)) pocitej(e);
    for (const e of stare) if (!E.has(e)) pocitej(e);
    const spatny = (t: number[]): boolean => {
      const n = volne(t);
      if (n > 1 || t.some((p) => uRohu.get(p)! > 2)) return true;
      const l = t.map((p) => H[p]!);
      return n > 0 && plocha(l) < 0.22 * Math.max(dal(l[0]!, l[1]!), dal(l[1]!, l[2]!), dal(l[2]!, l[0]!)) ** 2;
    };
    const dobre = T.filter((t) => !spatny(t));
    znovu = dobre.length < T.length;
    T = dobre;
  }
  // Jen to, co drží na staré síti.
  {
    const E = edgesOf(T);
    const drzi = new Set(T.flatMap((t, i) => (t.some((p, k) => stare.has(edgeKey(p, t[(k + 1) % 3]!))) ? [i] : [])));
    for (const i of drzi) T[i]!.forEach((p, k) => { for (const j of E.get(edgeKey(p, T[i]![(k + 1) % 3]!))!) drzi.add(j); });
    T = T.filter((_, i) => drzi.has(i));
  }
  if (T.length === 0) return null;
  // Pilovitý nový okraj se trochu uhladí.
  for (let k = 0; k < 2; k++) {
    const vedle = new Map<number, number[]>();
    for (const [e, l] of edgesOf(T)) if (l.length === 1 && !stare.has(e)) { const [p, q] = [Math.floor(e / 1e6), e % 1e6]; for (const [c, d] of [[p, q], [q, p]] as const) { const o = vedle.get(c); if (o) o.push(d); else vedle.set(c, [d]); } }
    const old = H.slice();
    for (const [p, l] of vedle) if (p >= R && l.length === 2) H[p] = [0, 1].map((c) => old[p]![c]! * 0.5 + (old[l[0]!]![c]! + old[l[1]!]![c]!) * 0.25) as Bod;
  }

  // Dvojice trojúhelníků: u pravoúhlých sítí ty nejrovnější, jinak náhodně jako v Townscraperu.
  const own = new Set(T.map((_, i) => i));
  const utvary: number[][] = [];
  const dvojice = [...edgesOf(T)].flatMap(([e, l]) => {
    if (l.length < 2) return [];
    const [p, q] = [Math.floor(e / 1e6), e % 1e6];
    const A = T[l[0]!]!;
    const i = A.findIndex((x) => x !== p && x !== q);
    const f = [A[i]!, A[(i + 1) % 3]!, T[l[1]!]!.find((x) => x !== p && x !== q)!, A[(i + 2) % 3]!];
    const o = odchylka(f.map((x) => H[x]!));
    return o < 68 ? [{ l, f, w: pravouhle ? o : hash(p * 5003 + q, seminko) + Math.max(0, o - 40) / 20 }] : [];
  }).sort((p, q) => p.w - q.w);
  for (const { l, f } of dvojice) if (own.has(l[0]!) && own.has(l[1]!)) { own.delete(l[0]!); own.delete(l[1]!); utvary.push(f); }
  for (const i of own) utvary.push(T[i]!);

  const P: Bod[] = [...P0];
  const N0 = g.P.length;
  const cislo = new Map<number, number>(hrana.map(([i]) => [i, kraj[(2 * i + posun) % kraj.length]!]));
  const pul = new Map<number, number>(hrana.map(([p, q]) => [edgeKey(p, q), kraj[(2 * p + posun + 1) % kraj.length]!]));
  const bod = (p: number): number => { let n = cislo.get(p); if (n === undefined) { n = P.length; P.push([...H[p]!]); cislo.set(p, n); } return n; };
  const pulka = (p: number, q: number): number => { const e = edgeKey(p, q); let n = pul.get(e); if (n === undefined) { n = P.length; P.push([(H[p]![0] + H[q]![0]) / 2, (H[p]![1] + H[q]![1]) / 2]); pul.set(e, n); } return n; };
  const nove: number[][] = [...vyplne];
  for (const f of utvary) {
    const m = f.map((p, i) => pulka(p, f[(i + 1) % f.length]!));
    const rohy = f.map(bod);
    const c = P.length;
    P.push(stred(m.map((p) => P[p]!)));
    f.forEach((_, i) => nove.push([rohy[i]!, m[i]!, c, m[(i + f.length - 1) % f.length]!]));
  }
  uvolni(P, nove, N0, Math.min(150, Math.max(80, v.uvolnit)));
  const vada = nove.reduce((n, q) => { const o = odchylka(q.map((p) => P[p]!)); return n + (o > 88 ? 1000 : o > 45 ? 1 : 0); }, 0) / nove.length;
  return { nova: pripoj(g, P, nove), vada };
}

/** Uvolnění jen nových bodů: každá buňka táhne své rohy k jednotkovému čtverci. Krok, který by buňku převrátil, neplatí. */
function uvolni(P: Bod[], F: number[][], od: number, kroku: number): void {
  const kolem = new Map<number, number[]>();
  F.forEach((q, i) => { for (const p of q) { const l = kolem.get(p); if (l) l.push(i); else kolem.set(p, [i]); } });
  // Nový okraj se navíc napíná jako provázek, aby z něj nevyčuhovaly jednotlivé buňky.
  const podel = new Map<number, number[]>();
  for (const [e, l] of edgesOf(F)) if (l.length === 1) { const [a, b] = [Math.floor(e / 1e6), e % 1e6]; for (const [c, d] of [[a, b], [b, a]] as const) { const o = podel.get(c); if (o) o.push(d); else podel.set(c, [d]); } }
  const nejhorsi = (i: number): number => { const q = F[i]!; let n = Infinity; for (let k = 0; k < 4; k++) n = Math.min(n, kriz(P[q[k]!]!, P[q[(k + 1) % 4]!]!, P[q[(k + 2) % 4]!]!)); return n; };
  for (let it = 0; it < kroku; it++) {
    const S = new Map<number, Bod>();
    for (const q of F) {
      const c = stred(q.map((p) => P[p]!));
      let [fx, fy] = [0, 0];
      for (const p of q) { fx += P[p]![0] - c[0]; fy += P[p]![1] - c[1]; [fx, fy] = [-fy, fx]; }
      const k = Math.SQRT1_2 / (Math.hypot(fx, fy) || 1);
      fx *= k; fy *= k;
      for (const p of q) { const s = S.get(p) ?? [0, 0]; S.set(p, [s[0] + c[0] + fx - P[p]![0], s[1] + c[1] + fy - P[p]![1]]); [fx, fy] = [-fy, fx]; }
    }
    for (const [p, l] of kolem) {
      if (p < od) continue;
      const old = P[p]!;
      const pred = Math.min(...l.map(nejhorsi));
      const s = S.get(p)!;
      const o = podel.get(p);
      const [tx, ty] = o?.length === 2 ? [0, 1].map((c) => ((P[o[0]!]![c]! + P[o[1]!]![c]!) / 2 - old[c]!) * 0.35) as Bod : [0, 0];
      P[p] = [old[0] + (s[0] * 0.5) / l.length + tx, old[1] + (s[1] * 0.5) / l.length + ty];
      const po = Math.min(...l.map(nejhorsi));
      if (po < 0.12 && po < pred) P[p] = old;
    }
  }
}

/** Zvětší síť o kolik dílků zvoleným směrem. null = nešlo by to, nebo by byla moc velká. */
export function rozsir(g: Mrizka, v: Volby, smer: Smer, kolik: number): Mrizka | null {
  const kraj = obrys(g);
  if (kraj.length < 8 || kraj.length % 2 === 1) return null;
  const l = kraj.map((p) => g.P[p]!);
  const venku = (p: Bod): boolean => !uvnitr(l, p);
  const [dx, dy] = smer === 'k' ? [0, 0] : KROK[smer];
  const patri = (p: Bod): boolean => {
    if (smer === 'k') return kObrysu(l, p) <= kolik + 0.05;
    for (let s = 0; s <= kolik; s += 0.5) if (uvnitr(l, [p[0] - dx * s, p[1] - dy * s])) return true;
    return false;
  };
  const okno = [Math.min(...l.map((p) => p[0])) - kolik, Math.min(...l.map((p) => p[1])) - kolik, Math.max(...l.map((p) => p[0])) + kolik, Math.max(...l.map((p) => p[1])) + kolik];
  let best: { nova: Mrizka; vada: number } | null = null;
  const presna = rovne(g, patri, venku, okno);
  if (presna) best = { nova: presna, vada: 0 };
  // Z několika pokusů platí ten s nejpravidelnějšími buňkami.
  else {
    const [mezi, pripravy] = [[-50, -25, -75], [] as [ReturnType<typeof zaplnZarezy>, Bod[]][]];
    const priprav = (i: number): (typeof pripravy)[number] => { const vypln = zaplnZarezy(g, kraj, patri, mezi[i]!); return (pripravy[i] ??= [vypln, novyOkraj(vypln.kraj.map((p) => vypln.P[p]!), smer, smer === 'k' ? kolik - 0.3 : kolik, patri)]); };
    for (let n = 0; n < 6 && (n < 2 || best === null || best.vada > 0.02); n++) { const o = pokus(g, v, ...priprav(n >> 1), n % 2, v.seminko * 31 + g.quads.length + (n >> 1), patri, okno); if (o && (!best || o.vada < best.vada)) best = o; }
  }
  return best && best.nova.quads.length > g.quads.length && best.nova.quads.length <= NEJVIC_BUNEK ? best.nova : null;
}
