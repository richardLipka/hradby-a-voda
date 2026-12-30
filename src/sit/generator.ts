import { krivosit } from './krivosti';
import { ctiMistni, pisMistni, uprava } from './mistni';
import { ctiRozsireni, pisRozsireni, rozsir } from './rozsireni';
import { type Bod, edgeKey, edgesOf } from './sit';

/**
 * Parametrizované mřížky ze samých čtyřúhelníků. Hra o nich neví, používá je jen editor na stránce sit.html.
 * Postup: základ (dlaždice, slučování trojúhelníků nebo velké buňky) → rozdělení na čtyřúhelníky → deformace → uvolnění ke čtvercům.
 * Tatáž volba dá vždy tutéž mřížku. Průměrná plocha buňky je 1, vrcholy jdou jako rohy dílku hry (SZ, SV, JV, JZ).
 */
export const ZAKLADY = {
  ctverce: 'Čtvercová', mix: 'Čtverce → Townscraper', townscraper: 'Townscraper', dlazba: 'Pravidelná dlažba', kruhy: 'Kruhové město', bunky: 'Velké 5–7úhelníky',
} as const;
export const DLAZBY = { sest: 'šestiúhelníky', osm: 'osmiúhelníky a čtverce', kagome: 'hvězdy (3·6·3·6)', rozeta: 'rozety (3·4·6·4)', kosoctverce: 'kosočtverce', cihly: 'cihlová vazba' } as const;
export const BUNKY = { volne: 'volné vyhlazení', poruchy: 'poruchy v plástvi', hustota: 'proměnná hustota', cary: 'podle ulic a hradeb' } as const;
export const TVARY = { sestiuhelnik: 'šestiúhelník', ctverec: 'čtverec', kruh: 'kruh' } as const;
export const OKRAJE = { stoji: 'stojí', klouze: 'klouže po obrysu', volny: 'volný' } as const;

export interface Volby {
  zaklad: keyof typeof ZAKLADY; seminko: number;
  /** Poloměr mřížky v dílcích a její obrys. */ velikost: number; tvar: keyof typeof TVARY;
  /** Kolikrát se každá buňka ještě rozdělí na čtyři. */ deleni: number;
  /** Mix: jaký díl původních čtverců zůstane celý. */ zachovat: number;
  /** Mix a Townscraper: jaký díl trojúhelníků se smí spojit do dvojic. */ slucovat: number;
  /** Jak moc se dvojice spojují jedním směrem a kterým (stupně). */ smer: number; uhel: number;
  /** Townscraper: strana šestiúhelníkové záplaty v trojúhelnících, 0 = jediná přes celou mřížku. */ zaplata: number;
  dlazba: keyof typeof DLAZBY; /** Posun řad cihlové vazby. */ posun: number;
  /** Kruhy: kolik ulic vychází z náměstí a jak dlouhá smí být buňka, než se řada rozdvojí. */ ramena: number; roztec: number;
  bunky: keyof typeof BUNKY; /** Na kolik dílků se dělí hrana dílu velké buňky. */ hrana: number;
  /** Čtverec se zakulatí do kruhu. */ dokruhu: number; sum: number; vlna: number; /** Délka vlny šumu v dílcích. */
  vir: number; virPolomer: number; ohyb: number; vlneni: number; vlneniDelka: number; vydut: number; zkos: number; rozhazet: number;
  uvolnit: number; sila: number; /** 0 = každá buňka si drží svou velikost, 1 = všechny stejnou. */ stejne: number; okraj: keyof typeof OKRAJE;
  /** O co se hotová síť zvětšila, viz rozsireni.ts. */ rozsireni: string;
  /** Místní změny křivosti, viz mistni.ts. */ mistni: string;
}
export const VYCHOZI: Volby = {
  zaklad: 'townscraper', seminko: 3, velikost: 11, tvar: 'sestiuhelnik', deleni: 0, zachovat: 0.4, slucovat: 1, smer: 0, uhel: 0, zaplata: 0, dlazba: 'rozeta', posun: 0.5, ramena: 6, roztec: 1.6, bunky: 'volne', hrana: 2,
  dokruhu: 0, sum: 0, vlna: 9, vir: 0, virPolomer: 7, ohyb: 0, vlneni: 0, vlneniDelka: 10, vydut: 0, zkos: 0, rozhazet: 0, uvolnit: 100, sila: 0.5, stejne: 0.5, okraj: 'stoji', rozsireni: '', mistni: '',
};
/** Meze posuvníků; platí i pro načtené soubory. */
export const MEZE: { [K in keyof Volby as Volby[K] extends number ? K : never]: [number, number, number] } = {
  seminko: [1, 999, 1], velikost: [4, 40, 1], deleni: [0, 2, 1], zachovat: [0, 1, 0.05], slucovat: [0, 1, 0.05], smer: [0, 1, 0.05], uhel: [0, 180, 5], zaplata: [0, 10, 1], posun: [0.1, 0.5, 0.05], ramena: [4, 9, 1], roztec: [1.3, 2.2, 0.1], hrana: [1, 4, 1],
  dokruhu: [0, 1, 0.05], sum: [0, 1, 0.05], vlna: [4, 24, 1], vir: [-1, 1, 0.05], virPolomer: [2, 16, 1], ohyb: [-1, 1, 0.05], vlneni: [0, 1, 0.05], vlneniDelka: [4, 24, 1], vydut: [-1, 1, 0.05], zkos: [-1, 1, 0.05], rozhazet: [0, 1, 0.05], uvolnit: [0, 300, 10], sila: [0.1, 1, 0.05], stejne: [0, 1, 0.05],
};
/** Doplní chybějící a ořízne nesmyslné hodnoty, třeba z cizího souboru. */
export function uprav(v: Partial<Record<keyof Volby, unknown>>): Volby {
  const out: Record<string, unknown> = { ...VYCHOZI };
  for (const [k, [lo, hi, step]] of Object.entries(MEZE)) { const n = v[k as keyof Volby]; if (typeof n === 'number' && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, step === 1 ? Math.round(n) : n)); }
  for (const [k, list] of Object.entries({ zaklad: ZAKLADY, tvar: TVARY, dlazba: DLAZBY, bunky: BUNKY, okraj: OKRAJE })) { const n = v[k as keyof Volby]; if (typeof n === 'string' && Object.hasOwn(list, n)) out[k] = n; }
  if (typeof v.rozsireni === 'string') out.rozsireni = pisRozsireni(ctiRozsireni(v.rozsireni));
  if (typeof v.mistni === 'string') out.mistni = pisMistni(ctiMistni(v.mistni));
  return out as unknown as Volby;
}

export interface Mrizka { P: Bod[]; quads: number[][]; rim: Set<number>; /** Sousední buňka přes hranu k (k → k + 1), −1 za okrajem. */ sousedi: number[][]; /** Jaký díl zadané deformace šel použít, aby se žádná buňka nepřeklopila. */ mira: number }

type Mesh = { P: Bod[]; F: number[][] };
const cross = (a: Bod, b: Bod, c: Bod): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const areaOf = (P: Bod[], f: number[]): number => f.reduce((n, p, i) => { const [a, b] = [P[p]!, P[f[(i + 1) % f.length]!]!]; return n + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const middle = (P: Bod[], f: number[]): Bod => [f.reduce((n, p) => n + P[p]![0], 0) / f.length, f.reduce((n, p) => n + P[p]![1], 0) / f.length];
/** Je vypuklá a správně otočená? eps nechá projít rovný úhel. */
export const vypukla = (P: Bod[], q: number[], eps = 1e-6): boolean => q.every((_, i) => cross(P[q[i]!]!, P[q[(i + 1) % 4]!]!, P[q[(i + 2) % 4]!]!) > eps);

function random(seed: number): () => number {
  let s = Math.imul(seed, 7919) | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Stejná čísla na stejném místě, ať je mřížka jakkoli velká. */
function noise(seed: number, i: number, j: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  for (const v of [i, j]) { h = Math.imul(h ^ v, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; }
  return (h >>> 0) / 4294967296;
}

/** Skládá mnohoúhelníky ze souřadnic; společné body sloučí. */
class Builder implements Mesh {
  P: Bod[] = [];
  F: number[][] = [];
  private readonly at = new Map<string, number>();
  point(x: number, y: number): number {
    const [i, j] = [Math.round(x * 1e4), Math.round(y * 1e4)];
    const k = `${i},${j}`;
    let n = this.at.get(k);
    if (n === undefined) { n = this.P.length; this.P.push([x, y]); this.at.set(k, n); }
    return n;
  }
  face(pts: Bod[]): void { this.F.push(pts.map(([x, y]) => this.point(x, y))); }
}
const inside = (tvar: Volby['tvar'], [x, y]: Bod, r: number): boolean => {
  if (tvar === 'kruh') return Math.hypot(x, y) <= r;
  if (tvar === 'ctverec') return Math.max(Math.abs(x), Math.abs(y)) <= r * 0.886;
  // Šestiúhelník se stejnou plochou jako kruh, vrchol na ose x.
  const a = r * 0.952;
  return Math.abs(y) <= a && Math.abs(x) * 0.8660254 + Math.abs(y) / 2 <= a;
};

/** Z trojúhelníků náhodně sloučí dvojice. okres = které trojúhelníky se smějí spojovat navzájem. */
function merge(m: Mesh, tris: number[][], v: Volby, rnd: () => number, okres: (i: number) => string): number[][] {
  const T = m.F;
  const own = new Set(tris.map((_, i) => i));
  const pairs = [...edgesOf(tris)].filter(([, f]) => f.length === 2 && okres(f[0]!) === okres(f[1]!)).map(([e, f]) => {
    const [a, b] = [m.P[Math.floor(e / 1e6)]!, m.P[e % 1e6]!];
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) - (v.uhel * Math.PI) / 180;
    return { e, f, w: rnd() * (1 - v.smer * 0.98) + v.smer * Math.sin(turn) ** 2, keep: rnd() };
  }).sort((a, b) => a.w - b.w);
  const out: number[][] = [...T];
  for (const { e, f, keep } of pairs) {
    const [a, b] = f as [number, number];
    if (keep >= v.slucovat || !own.has(a) || !own.has(b)) continue;
    own.delete(a); own.delete(b);
    const [p, q] = [Math.floor(e / 1e6), e % 1e6];
    const A = tris[a]!;
    const i = A.findIndex((x) => x !== p && x !== q);
    out.push([A[i]!, A[(i + 1) % 3]!, tris[b]!.find((x) => x !== p && x !== q)!, A[(i + 2) % 3]!]);
  }
  for (const i of own) out.push(tris[i]!);
  return out;
}

/** Mnohoúhelníky základu do vzdálenosti r (v jednotkách základu). */
function base(v: Volby, r: number): Mesh {
  const m = new Builder();
  const rnd = random(v.seminko);
  const add = (pts: Bod[]): void => { const c: Bod = [0, 0]; for (const p of pts) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; } if (inside(v.tvar, c, r)) m.face(pts); };
  const n = Math.ceil(r) + 1;
  const H = Math.sqrt(3) / 2;
  if (v.zaklad === 'ctverce') { for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) add([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]); return m; }
  if (v.zaklad === 'mix') {
    // Část čtverců se rozřízne úhlopříčkou a trojúhelníky se znovu náhodně spojí přes původní hrany.
    const tris: number[][] = [];
    const whole: number[][] = [];
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
      if (!inside(v.tvar, [i + 0.5, j + 0.5], r)) continue;
      const [a, b, c, d] = [m.point(i, j), m.point(i + 1, j), m.point(i + 1, j + 1), m.point(i, j + 1)];
      if (noise(v.seminko, i, j) < v.zachovat) whole.push([a, b, c, d]);
      else if (noise(v.seminko + 5000, i, j) < 0.5) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]);
    }
    m.F = whole;
    m.F = merge(m, tris, v, rnd, () => '');
    return m;
  }
  if (v.zaklad === 'townscraper') {
    let tris: number[][] = [];
    let home: string[] = [];
    // Šestiúhelník končí přesně na řadě trojúhelníků, jinak by měl pilovitý okraj.
    if (v.tvar === 'sestiuhelnik') r = (Math.max(2, Math.round((r * 0.952) / H)) * H) / 0.952;
    const R = v.zaplata;
    const at = (i: number, j: number): Bod => [i + j / 2, j * H];
    const patch = (c: Bod): string => {
      if (R === 0) return '';
      // Záplaty leží v mřížce s vektory (2R, −R) a (R, R); trojúhelník patří k nejbližšímu středu.
      let [best, least] = ['', Infinity];
      const j = c[1] / H;
      const i = c[0] - j / 2;
      const [p, q] = [(i - j) / (3 * R), (i + 2 * j) / (3 * R)];
      for (let a = Math.floor(p) - 1; a <= p + 2; a++) for (let b = Math.floor(q) - 1; b <= q + 2; b++) { const [x, y] = at(2 * R * a + R * b, -R * a + R * b); const d = Math.hypot(x - c[0], y - c[1]); if (d < least - 1e-9) [best, least] = [`${a},${b}`, d]; }
      return best;
    };
    const tri = (pts: Bod[]): void => { const c: Bod = [(pts[0]![0] + pts[1]![0] + pts[2]![0]) / 3, (pts[0]![1] + pts[1]![1] + pts[2]![1]) / 3]; if (!inside(v.tvar, c, r)) return; tris.push(pts.map(([x, y]) => m.point(x, y))); home.push(patch(c)); };
    const q = Math.ceil(n * 1.7);
    for (let j = -q; j <= q; j++) for (let i = -2 * q; i <= 2 * q; i++) { tri([at(i, j), at(i + 1, j), at(i, j + 1)]); tri([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]); }
    // U jiných obrysů zmizí zuby, které drží jen za jednu hranu.
    if (v.tvar !== 'sestiuhelnik') { const E = edgesOf(tris); const ok = tris.map((t) => t.filter((a, k) => E.get(edgeKey(a, t[(k + 1) % 3]!))!.length === 2).length > 1); tris = tris.filter((_, i) => ok[i]); home = home.filter((_, i) => ok[i]); }
    m.F = merge(m, tris, v, rnd, (i) => home[i]!);
    return m;
  }
  if (v.zaklad === 'kruhy') {
    // Náměstí uprostřed, kolem prstence; kde by byly buňky moc široké, řada se zdvojí a vznikne pětiúhelník.
    const at = (ring: number, k: number, of: number): Bod => [Math.cos((k / of) * 2 * Math.PI) * ring, Math.sin((k / of) * 2 * Math.PI) * ring];
    let of = v.ramena;
    let ring = v.ramena / (2 * Math.PI);
    m.face(Array.from({ length: of }, (_, k) => at(ring, k, of)));
    while (ring + 0.5 < r) {
      const out = ring + 1;
      const next = (2 * Math.PI * out) / of > v.roztec ? of * 2 : of;
      for (let k = 0; k < of; k++) m.face(next === of ? [at(ring, k, of), at(out, k, of), at(out, k + 1, of), at(ring, k + 1, of)] : [at(ring, k, of), at(out, 2 * k, next), at(out, 2 * k + 1, next), at(out, 2 * k + 2, next), at(ring, k + 1, of)]);
      [of, ring] = [next, out];
    }
    return m;
  }
  // Pravidelné dlažby: jeden vzor posunutý do všech uzlů mřížky.
  const ngon = (x: number, y: number, k: number, side: number, turn: number): Bod[] => { const R = side / (2 * Math.sin(Math.PI / k)); return Array.from({ length: k }, (_, i) => [x + R * Math.cos(turn + (i / k) * 2 * Math.PI), y + R * Math.sin(turn + (i / k) * 2 * Math.PI)]); };
  const cells: ((x: number, y: number) => Bod[][]) = {
    sest: (x: number, y: number) => [ngon(x, y, 6, 1, Math.PI / 6)],
    osm: (x: number, y: number) => [ngon(x, y, 8, 1, Math.PI / 8), ngon(x + (1 + Math.SQRT2) / 2, y + (1 + Math.SQRT2) / 2, 4, 1, 0)],
    kagome: (x: number, y: number) => { const h = ngon(x, y, 6, 1, 0); return [h, ...[0, 1].map((i): Bod[] => [h[i]!, [h[i]![0] + h[i + 1]![0] - x, h[i]![1] + h[i + 1]![1] - y], h[i + 1]!])]; },
    rozeta: (x: number, y: number) => {
      const h = ngon(x, y, 6, 1, 0);
      const out = (i: number): Bod => { const f = ((i + 0.5) / 6) * 2 * Math.PI; return [Math.cos(f), Math.sin(f)]; };
      const plus = (p: Bod, q: Bod): Bod => [p[0] + q[0], p[1] + q[1]];
      return [h, ...[0, 1, 2].map((i): Bod[] => [h[i]!, plus(h[i]!, out(i)), plus(h[i + 1]!, out(i)), h[i + 1]!]), ...[1, 2].map((i): Bod[] => [h[i]!, plus(h[i]!, out(i - 1)), plus(h[i]!, out(i))])];
    },
    kosoctverce: (x: number, y: number) => { const h = ngon(x, y, 6, 1, Math.PI / 6); return [0, 2, 4].map((i): Bod[] => [[x, y], h[i]!, h[i + 1]!, h[(i + 2) % 6]!]); },
    cihly: (x: number, y: number): Bod[][] => { const s = v.posun * 2; return [[[x, y], [x + s, y], [x + 2, y], [x + 2, y + 1], [x + 2 - s, y + 1], [x, y + 1]]]; },
  }[v.dlazba];
  const six = { sest: Math.sqrt(3), kagome: 2, rozeta: 1 + Math.sqrt(3), kosoctverce: Math.sqrt(3) };
  if (v.dlazba === 'cihly') { for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { const s = (((-j * v.posun * 2) % 2) + 2) % 2; for (const f of cells(2 * i + s, j)) { const [p, q, t, w, z, o] = f as [Bod, Bod, Bod, Bod, Bod, Bod]; add([p, q, t, w, z, o].map(([x, y]): Bod => [Math.round(x * 1e6) / 1e6, y])); } } return m; }
  if (v.dlazba === 'osm') { const L = 1 + Math.SQRT2; for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) cells(i * L, j * L).forEach(add); return m; }
  const L = six[v.dlazba];
  // U kagome míří sousední středy k vrcholům, u ostatních přes hrany.
  const turn = v.dlazba === 'rozeta' ? Math.PI / 6 : 0;
  for (let j = -2 * n; j <= 2 * n; j++) for (let i = -2 * n; i <= 2 * n; i++) { const [a, b] = [(i + j / 2) * L, j * H * L]; cells(a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn)).forEach(add); }
  return m;
}

/** Každý mnohoúhelník se středem a středy hran rozpadne na samé čtyřúhelníky. */
function split({ P, F }: Mesh): Mesh {
  const at = new Map<number, number>();
  const half = (a: number, b: number): number => { const e = edgeKey(a, b); let i = at.get(e); if (i === undefined) { i = P.length; P.push([(P[a]![0] + P[b]![0]) / 2, (P[a]![1] + P[b]![1]) / 2]); at.set(e, i); } return i; };
  const out: number[][] = [];
  for (const f of F) {
    const m = f.map((p, i) => half(p, f[(i + 1) % f.length]!));
    const c = P.length;
    P.push(middle(P, f));
    f.forEach((p, i) => out.push([p, m[i]!, c, m[(i + f.length - 1) % f.length]!]));
  }
  return { P, F: out };
}
function quadsOf(v: Volby, r: number): Mesh {
  let m = base(v, r);
  if (areaOf(m.P, m.F[0]!) < 0) m.F.forEach((f) => f.reverse());
  // Bod uprostřed rovného okraje, ke kterému z druhé strany nic nepřiléhá, by dal buňku s rovným úhlem.
  const used = new Map<number, number>();
  for (const f of m.F) for (const p of f) used.set(p, (used.get(p) ?? 0) + 1);
  m.F = m.F.map((f) => f.filter((p, i) => used.get(p)! > 1 || Math.abs(cross(m.P[f[(i + f.length - 1) % f.length]!]!, m.P[p]!, m.P[f[(i + 1) % f.length]!]!)) > 1e-6));
  // Základ ze samých čtyřúhelníků zůstane, jak je; ostatní se jednou rozdělí vždy.
  const times = (m.F.every((f) => f.length === 4) && v.zaklad !== 'mix' ? 0 : 1) + v.deleni;
  for (let i = 0; i < times; i++) m = split(m);
  return m;
}

/** Vynechá buňky, které drží jen za roh, a nepoužité body. */
function clean({ P, F }: Mesh): Mesh {
  // Největší souvislý kus přes hrany.
  const E = edgesOf(F);
  const seen = new Int32Array(F.length).fill(-1);
  let best: number[] = [];
  F.forEach((_, s) => {
    if (seen[s] !== -1) return;
    const part = [s];
    seen[s] = s;
    for (const i of part) F[i]!.forEach((a, k) => { for (const j of E.get(edgeKey(a, F[i]![(k + 1) % 4]!))!) if (seen[j] === -1) { seen[j] = s; part.push(j); } });
    if (part.length > best.length) best = part;
  });
  const id = new Map<number, number>();
  const pts: Bod[] = [];
  const quads = best.sort((a, b) => a - b).map((i) => F[i]!.map((p) => { let n = id.get(p); if (n === undefined) { n = pts.length; pts.push([...P[p]!]); id.set(p, n); } return n; }));
  return { P: pts, F: quads };
}
function scale(P: Bod[], F: number[][]): void {
  const k = 1 / Math.sqrt(F.reduce((n, f) => n + Math.abs(areaOf(P, f)), 0) / F.length);
  const [lo, hi] = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const p of P) for (const c of [0, 1] as const) { p[c] *= k; lo[c] = Math.min(lo[c]!, p[c]); hi[c] = Math.max(hi[c]!, p[c]); }
  for (const p of P) for (const c of [0, 1] as const) p[c] -= (lo[c]! + hi[c]!) / 2;
}
const rimOf = (F: number[][]): Set<number> => { const rim = new Set<number>(); for (const [e, f] of edgesOf(F)) if (f.length === 1) rim.add(Math.floor(e / 1e6)).add(e % 1e6); return rim; };

/** Posune bod podle všech zapnutých deformací; t je jejich síla. */
function warp(v: Volby, [x, y]: Bod, i: number, t: number, [hx, hy]: Bod = [v.velikost * 0.886, v.velikost * 0.886]): Bod {
  const R = v.velikost;
  // Do úplného kruhu by se roh dílku narovnal, proto jen skoro.
  if (v.dokruhu !== 0) { const k = t * v.dokruhu * 0.47; [x, y] = [x * Math.sqrt(Math.max(0.1, 1 - k * (y / hy) ** 2)), y * Math.sqrt(Math.max(0.1, 1 - k * (x / hx) ** 2))]; }
  if (v.vydut !== 0) { const d = Math.hypot(x, y) / (R * 1.15); const k = 1 + t * v.vydut * 0.45 * (1 - Math.min(1, d) ** 2); x *= k; y *= k; }
  if (v.vir !== 0) { const d = Math.hypot(x, y); const f = t * v.vir * 2.2 * Math.exp(-((d / v.virPolomer) ** 2)); [x, y] = [x * Math.cos(f) - y * Math.sin(f), x * Math.sin(f) + y * Math.cos(f)]; }
  if (v.vlneni !== 0) { const f = (2 * Math.PI) / v.vlneniDelka; const a = (t * v.vlneni * v.vlneniDelka) / 9; [x, y] = [x + a * 0.6 * Math.sin(y * f), y + a * Math.sin(x * f)]; }
  if (v.sum !== 0) {
    // Hladký šum mezi uzly řídké mřížky.
    const at = (s: number): number => { const [a, b] = [x / v.vlna + 100, y / v.vlna + 100]; const [p, q] = [Math.floor(a), Math.floor(b)]; const e = (u: number): number => u * u * (3 - 2 * u); const [u, w] = [e(a - p), e(b - q)]; const g = (c: number, d: number): number => noise(v.seminko + s, p + c, q + d); return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - w) + (g(0, 1) * (1 - u) + g(1, 1) * u) * w - 0.5; };
    const a = t * v.sum * v.vlna * 0.6;
    [x, y] = [x + a * at(11), y + a * at(12)];
  }
  if (v.zkos !== 0) x += t * v.zkos * 0.6 * y;
  if (v.ohyb !== 0) { const c = (t * v.ohyb * 2.2) / (2 * R); const f = x * c; const r = 1 / c - y; [x, y] = [r * Math.sin(f), 1 / c - r * Math.cos(f)]; }
  if (v.rozhazet !== 0) { const f = noise(v.seminko + 13, i, 1) * 2 * Math.PI; const r = t * v.rozhazet * 0.42 * noise(v.seminko + 13, i, 2); x += Math.cos(f) * r; y += Math.sin(f) * r; }
  return [x, y];
}
/** Použije deformace; kdyby se nějaká buňka překlopila, ubere jim sílu. */
function deform(v: Volby, P: Bod[], F: number[][], half?: Bod): number {
  if (![v.dokruhu, v.vydut, v.vir, v.vlneni, v.sum, v.zkos, v.ohyb, v.rozhazet].some((a) => a !== 0)) return 1;
  const before = new Set(F.map((q, i) => (vypukla(P, q) ? i : -1)));
  for (let t = 1; t > 0.05; t *= 0.85) {
    const Q = P.map((p, i) => warp(v, p, i, t, half));
    if (F.every((q, i) => !before.has(i) || vypukla(Q, q, 0.02))) { P.splice(0, P.length, ...Q); return t; }
  }
  return 0;
}

/** Uvolnění: každá buňka táhne své rohy k nejbližšímu čtverci. Krok, který by buňku převrátil, se vezme zpět. */
function relax(v: Volby, P: Bod[], F: number[][], rim: Set<number>): void {
  if (v.uvolnit === 0) return;
  const side = new Map<number, [number, number]>();
  for (const [e, f] of edgesOf(F)) if (f.length === 1) for (const [a, b] of [[Math.floor(e / 1e6), e % 1e6], [e % 1e6, Math.floor(e / 1e6)]] as const) { const o = side.get(a); if (o) o[1] = b; else side.set(a, [b, b]); }
  const around = P.map((): number[] => []);
  F.forEach((q, i) => { for (const p of q) around[p]!.push(i); });
  // Ostré rohy obrysu drží i při klouzání.
  const line = new Map<number, Bod>();
  for (const [p, [a, b]] of side) { const [dx, dy] = [P[b]![0] - P[a]![0], P[b]![1] - P[a]![1]]; const l = Math.hypot(dx, dy) || 1; const bend = Math.abs(cross(P[a]!, P[p]!, P[b]!)) / (l * l); if (bend < 0.1) line.set(p, [dx / l, dy / l]); }
  const DIAG = Math.SQRT1_2;
  for (let it = 0; it < v.uvolnit; it++) {
    const S = P.map((): Bod => [0, 0]);
    for (const q of F) {
      const c = middle(P, q);
      let [fx, fy] = [0, 0];
      for (const p of q) { fx += P[p]![0] - c[0]; fy += P[p]![1] - c[1]; [fx, fy] = [-fy, fx]; }
      const l = Math.hypot(fx, fy) || 1;
      const own = Math.sqrt(Math.max(0.05, areaOf(P, q))) * DIAG;
      const k = (v.stejne * DIAG + (1 - v.stejne) * own) / l;
      fx *= k; fy *= k;
      for (const p of q) { S[p]![0] += c[0] + fx - P[p]![0]; S[p]![1] += c[1] + fy - P[p]![1]; [fx, fy] = [-fy, fx]; }
    }
    P.forEach((p, i) => {
      if (rim.has(i) && v.okraj === 'stoji') return;
      const k = v.sila / around[i]!.length;
      let [dx, dy] = [S[i]![0] * k, S[i]![1] * k];
      if (rim.has(i) && v.okraj === 'klouze') { const d = line.get(i); if (!d) return; const s = dx * d[0] + dy * d[1]; [dx, dy] = [d[0] * s, d[1] * s]; }
      const old: Bod = [p[0], p[1]];
      const good = around[i]!.filter((q) => vypukla(P, F[q]!)).length;
      p[0] += dx; p[1] += dy;
      if (around[i]!.filter((q) => vypukla(P, F[q]!)).length < good) [p[0], p[1]] = old;
    });
  }
}

export function vytvor(volby: Partial<Volby> = {}): Mrizka {
  const v = uprav(volby);
  let g = zaklad(v);
  // Rozšíření a místní úpravy v pořadí, v jakém přišly. Co přibylo později, jen navazuje, a dřívější čísla buněk platí dál.
  const mistni = ctiMistni(v.mistni);
  const kroky = ctiRozsireni(v.rozsireni);
  const pridej = (po: number): void => { for (const u of mistni) if (Math.min(u.po, kroky.length) === po) ({ g } = uprava(g, u)); };
  pridej(0);
  kroky.forEach(([smer, kolik], i) => { g = rozsir(g, v, smer, kolik) ?? g; pridej(i + 1); });
  return g;
}
function zaklad(v: Volby): Mrizka {
  let m: Mesh;
  if (v.zaklad === 'bunky') {
    const size = Math.max(10, Math.round(v.velikost * 1.95));
    const g = krivosit(v.bunky, { sirka: size, vyska: size, seminko: v.seminko, k: v.hrana, kroky: 120 });
    m = { P: g.P.map(([x, y]): Bod => [x - size / 2, y - size / 2]), F: v.tvar === 'ctverec' ? g.quads : g.quads.filter((q) => inside(v.tvar, (([x, y]): Bod => [x - size / 2, y - size / 2])(middle(g.P, q)), v.velikost)) };
    for (let i = 0; i < v.deleni; i++) m = split(m);
  } else {
    // Zkušební kousek řekne, jak velké buňky ze základu vzniknou, a podle toho se zvolí jeho výřez.
    const probe = quadsOf({ ...v, tvar: 'kruh' }, 6);
    const cell = Math.sqrt(probe.F.reduce((n, f) => n + Math.abs(areaOf(probe.P, f)), 0) / probe.F.length);
    m = quadsOf(v, Math.max(1.5, v.velikost * cell));
  }
  const { P, F } = clean(m);
  for (const f of F) if (areaOf(P, f) < 0) f.reverse();
  scale(P, F);
  const rim = rimOf(F);
  const mira = deform(v, P, F);
  relax(v, P, F, rim);
  scale(P, F);
  const E = edgesOf(F);
  return { P, quads: F, rim, mira, sousedi: F.map((q, i) => q.map((a, k) => E.get(edgeKey(a, q[(k + 1) % 4]!))!.find((j) => j !== i) ?? -1)) };
}

/**
 * Tytéž deformace pro mapu hry w × h: každý dílek má dál čtyři sousedy, jen se ohne. P jsou rohy po řádcích.
 * Délky ve volbách jsou v dílcích, jen poloměr víru se zvětší s mapou.
 */
export function ohniMapu(w: number, h: number, volby: Partial<Volby>): { P: Float32Array; mira: number; mereni: Mereni } {
  const R = Math.min(w, h) / 2 / 0.886;
  const z = uprav(volby);
  const v: Volby = { ...z, velikost: R, virPolomer: (z.virPolomer * R) / 11 };
  const P: Bod[] = [];
  const F: number[][] = [];
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) P.push([x - w / 2, y - h / 2]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = y * (w + 1) + x; F.push([a, a + 1, a + w + 2, a + w + 1]); }
  const mira = deform(v, P, F, [w / 2, h / 2]);
  const rim = rimOf(F);
  if (mira > 0 && DEFORMACE.some((k) => !DELKY.has(k) && v[k] !== 0)) relax(v, P, F, rim);
  scale(P, F);
  const out = new Float32Array(P.length * 2);
  P.forEach(([x, y], i) => { out[2 * i] = x + w / 2; out[2 * i + 1] = y + h / 2; });
  return { P: out, mira, mereni: zmer({ P, quads: F, rim, mira, sousedi: [] }) };
}
/** Deformace v pořadí, v jakém je nabízí ovládání. */
export const DEFORMACE = ['dokruhu', 'sum', 'vlna', 'vir', 'virPolomer', 'ohyb', 'vlneni', 'vlneniDelka', 'vydut', 'zkos', 'rozhazet'] as const;
const DELKY = new Set<string>(['vlna', 'virPolomer', 'vlneniDelka']);
export interface Mereni { bunek: number; /** Nejmenší a největší úhel a průměrná odchylka od pravého. */ min: number; max: number; odchylka: number; /** Podíl plochy největší a nejmenší buňky. */ plochy: number; /** Buňky, které nejsou vypuklé. */ spatne: number; /** Kolik vnitřních uzlů má kolik ulic. */ uzly: Record<number, number>; /** Podíl buněk, na které se vejde dům: úhly 55–125°, strany aspoň 0,55. */ vhodne: number }
export const uhly = (P: Bod[], q: number[]): number[] => q.map((p, i) => { const [a, b, c] = [P[q[(i + 3) % 4]!]!, P[p]!, P[q[(i + 1) % 4]!]!]; const f = Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0]); return (((f * 180) / Math.PI) % 360 + 360) % 360; });
export const vhodna = (P: Bod[], q: number[]): boolean => uhly(P, q).every((u) => u >= 55 && u <= 125) && q.every((p, i) => { const [a, b] = [P[p]!, P[q[(i + 1) % 4]!]!]; return Math.hypot(a[0] - b[0], a[1] - b[1]) >= 0.55; });
export function zmer(g: Mrizka): Mereni {
  let [min, max, sum, small, big, spatne, good] = [360, 0, 0, Infinity, 0, 0, 0];
  const deg = new Map<number, number>();
  for (const q of g.quads) {
    for (const u of uhly(g.P, q)) { min = Math.min(min, u); max = Math.max(max, u); sum += Math.abs(u - 90); }
    const a = areaOf(g.P, q);
    small = Math.min(small, a); big = Math.max(big, a);
    if (!vypukla(g.P, q)) spatne++;
    if (vhodna(g.P, q)) good++;
    for (const p of q) deg.set(p, (deg.get(p) ?? 0) + 1);
  }
  const uzly: Record<number, number> = {};
  for (const [p, n] of deg) if (!g.rim.has(p)) uzly[n] = (uzly[n] ?? 0) + 1;
  return { bunek: g.quads.length, min, max, odchylka: sum / (4 * g.quads.length), plochy: big / Math.max(1e-6, small), spatne, uzly, vhodne: good / g.quads.length };
}

/** Hotové ukázky: od rovných čtverců po zakřivené město. */
export const PREDVOLBY: Record<string, Partial<Volby>> = {
  'Rovná mřížka': { zaklad: 'ctverce', tvar: 'ctverec', uvolnit: 0 },
  'Trochu křivá': { zaklad: 'mix', tvar: 'ctverec', zachovat: 0.85 },
  'Napůl čtverce': { zaklad: 'mix', tvar: 'ctverec', zachovat: 0.45 },
  'Townscraper': { zaklad: 'townscraper' },
  'Townscraper ze záplat': { zaklad: 'townscraper', tvar: 'kruh', zaplata: 5, velikost: 14 },
  'Townscraper po směru': { zaklad: 'townscraper', smer: 0.85, uhel: 30 },
  'Samé trojúhelníky': { zaklad: 'townscraper', slucovat: 0 },
  'Rozety': { zaklad: 'dlazba', dlazba: 'rozeta', tvar: 'kruh' },
  'Cihlová vazba': { zaklad: 'dlazba', dlazba: 'cihly', tvar: 'ctverec', posun: 0.5, uvolnit: 300, okraj: 'volny' },
  'Kruhové město': { zaklad: 'kruhy', tvar: 'kruh', uvolnit: 60, stejne: 0.3 },
  'Zvlněné čtverce': { zaklad: 'ctverce', tvar: 'ctverec', sum: 0.7, uvolnit: 10 },
  'Vír': { zaklad: 'ctverce', tvar: 'kruh', vir: 0.5, virPolomer: 7, uvolnit: 0 },
  'Ohnutá ulice': { zaklad: 'ctverce', tvar: 'ctverec', ohyb: 0.45, uvolnit: 0 },
  'Velké 5–7úhelníky': { zaklad: 'bunky', bunky: 'volne', tvar: 'ctverec', uvolnit: 0 },
  'Řidší k okraji': { zaklad: 'bunky', bunky: 'hustota', tvar: 'ctverec', uvolnit: 0 },
};

/** Popisky ovládání, společné pro editor i pro hru na křivé mapě. */
export const NAZVY: Record<string, string> = {
  seminko: 'Semínko', velikost: 'Poloměr', deleni: 'Rozdělit znovu', zachovat: 'Zůstane čtverců', slucovat: 'Spojit dvojic', smer: 'Držet směr', uhel: 'Směr spojování', zaplata: 'Strana záplaty', posun: 'Posun řad', ramena: 'Ulic z náměstí', roztec: 'Rozdvojit od', hrana: 'Dílků na hranu',
  dokruhu: 'Zakulatit', sum: 'Zvlnění šumem', vlna: 'Délka šumu', vir: 'Vír', virPolomer: 'Poloměr víru', ohyb: 'Ohnout do oblouku', vlneni: 'Vlny', vlneniDelka: 'Délka vlny', vydut: 'Větší uprostřed', zkos: 'Zkosit', rozhazet: 'Rozházet uzly', uvolnit: 'Uvolnění', sila: 'Síla uvolnění', stejne: 'Stejná velikost',
  ulic: 'Ulic', podlazi: 'Nejvíc podlaží', delka: 'Délka domu', hustota: 'Zastavěnost', odstup: 'Odstup od ulice', tvar: 'Obrys', dlazba: 'Vzor', bunky: 'Rozmístění', okraj: 'Okraj', rezim: 'Zástavba', strecha: 'Střechy', zaklad: 'Základ',
};
