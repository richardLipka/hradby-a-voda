import { Rng } from './rng';

/**
 * Generátor geometrických mozaik arabského typu (girih, zellige). Rovinu pokryje síť mnohoúhelníků a ze středu každé jejich strany
 * vyběhnou dvě paprsky pod stejným úhlem; kde se potkají, vznikne hvězda. Vzor popisuje jen pár čísel, obrázek se z nich vždy spočítá stejně.
 */
export type P2 = [number, number];

/** Sítě mnohoúhelníků; číslo je počet cípů velké hvězdy. */
export const NETS = {
  osm: { name: 'osmicípé hvězdy', n: 8 }, sest: { name: 'šesticípé hvězdy', n: 6 }, sest_ctverce: { name: 'šesticípé se čtverci', n: 6 },
  deset: { name: 'deseticípé hvězdy', n: 10 }, dvanact: { name: 'dvanácticípé hvězdy', n: 12 }, dvanact_ctverce: { name: 'dvanácticípé se čtverci', n: 12 },
} as const;
export type Net = keyof typeof NETS;

/** Barvy: pásky, spára a kamínky. První kamínek je střed velké hvězdy. */
export const TINTS = {
  fez: { name: 'Fez', strap: '#f1ead8', joint: '#39413f', cells: ['#1f5f8b', '#2f8a5b', '#c98a2b', '#1c2f4a', '#a63d2a'] },
  isfahan: { name: 'Isfahán', strap: '#f3efe0', joint: '#12244a', cells: ['#e0b04a', '#1d4a9a', '#23a0a6', '#14306b', '#7fc4c0'] },
  alhambra: { name: 'Alhambra', strap: '#f4f0e6', joint: '#4a4640', cells: ['#3b7a57', '#20506b', '#d39b2e', '#26262b', '#8fb6c4'] },
  kahira: { name: 'Káhira, mramor', strap: '#2f2925', joint: '#8d8272', cells: ['#8c2f22', '#e9e1cf', '#d9b47a', '#4a443e', '#f3eee2'] },
  poust: { name: 'Pálená hlína', strap: '#ecdcb8', joint: '#5c3a26', cells: ['#3f8f8c', '#a8492f', '#d8a95a', '#6b3a25', '#f0e3c4'] },
  kosmati: { name: 'Kostelní mramor', strap: '#efe8da', joint: '#7d7466', cells: ['#c9a54a', '#8c2f2a', '#2f5a45', '#d8cdb8', '#3a3336'] },
} as const;
export type Tint = keyof typeof TINTS;

export interface Mosaic {
  net: Net;
  /** Úhel paprsků od strany mnohoúhelníku ve stupních; ostrý úhel dá široké hvězdy, strmý špičaté. */
  angle: number;
  /** Kolikátý sousední paprsek velké hvězdy se s prvním potká: 1 = prostá hvězda, 3 = hustá růžice. */
  depth: number;
  /** Šířka pásků, 0 až 1. */
  strap: number;
  tint: Tint;
  /** Rozdělení barev mezi kamínky. */
  seed: number;
  /** Rozteč velkých hvězd ve čtvercích. */
  size: number;
}

export const DEFAULT_MOSAIC: Mosaic = { net: 'osm', angle: 65, depth: 2, strap: 0.4, tint: 'fez', seed: 1, size: 1 };
/** Kolik různých vzorů dlažby smí být na jedné mapě. */
export const MAX_MOSAICS = 24;
export const ANGLES: [number, number] = [36, 75];

const clamp = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
/** Doplní a srovná údaje ze souboru nebo z ovládání, aby stejný vzor vypadal vždy stejně. */
export function mosaicOf(m: Partial<Mosaic> | null | undefined): Mosaic {
  const d = DEFAULT_MOSAIC;
  return {
    net: m?.net && Object.hasOwn(NETS, m.net) ? m.net : d.net, angle: Math.round(clamp(m?.angle, ...ANGLES, d.angle)), depth: Math.round(clamp(m?.depth, 1, 3, d.depth)),
    strap: Math.round(clamp(m?.strap, 0, 1, d.strap) * 20) / 20, tint: m?.tint && Object.hasOwn(TINTS, m.tint) ? m.tint : d.tint,
    seed: Math.round(clamp(m?.seed, 0, 9999, d.seed)), size: Math.round(clamp(m?.size, 0.5, 4, d.size) * 4) / 4,
  };
}
export const sameMosaic = (a: Mosaic, b: Mosaic): boolean => (Object.keys(a) as (keyof Mosaic)[]).every((k) => a[k] === b[k]);

/** Náhodný, ale vždy souměrný vzor; tints omezí výběr barev. */
export function randomMosaic(seed: number, tints: readonly Tint[] = ['fez', 'isfahan', 'alhambra', 'kahira', 'poust'], size = 1): Mosaic {
  const r = new Rng(seed * 7919 + 17);
  const pick = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(r.next() * l.length))]!;
  const net = pick(Object.keys(NETS) as Net[]);
  const many = NETS[net].n >= 8;
  return mosaicOf({ net, angle: many ? 54 + r.next() * 18 : 48 + r.next() * 24, depth: many ? 2 + Math.floor(r.next() * 2) : 1, strap: 0.2 + r.next() * 0.5, tint: pick(tints), seed: Math.floor(r.next() * 10000), size });
}

interface Poly { at: P2; pts: P2[]; /** 0 = nepravidelný. */ n: number }
export interface Plan { w: number; h: number; /** Rozteč velkých hvězd. */ step: number; polys: Poly[] }

/** Pravidelný mnohoúhelník se stranou 1; turn je směr kolmice na jednu ze stran. */
const regular = (n: number, at: P2, turn = 0): Poly => {
  const r = 0.5 / Math.sin(Math.PI / n);
  return { at, n, pts: Array.from({ length: n }, (_, i): P2 => { const f = turn + ((2 * i + 1) * Math.PI) / n; return [at[0] + Math.cos(f) * r, at[1] + Math.sin(f) * r]; }) };
};
const inner = (n: number): number => 0.5 / Math.tan(Math.PI / n);

/** Jeden opakující se obdélník sítě; v jeho rozích jsou středy velkých hvězd. */
export function netPlan(net: Net): Plan {
  if (net === 'osm') {
    const d = 2 * inner(8);
    return { w: d, h: d, step: d, polys: [regular(8, [0, 0]), regular(4, [d / 2, d / 2], Math.PI / 4)] };
  }
  if (net === 'deset') {
    const r = inner(10);
    const [c, s, tip] = [2 * r * Math.cos(Math.PI / 5), 2 * r * Math.sin(Math.PI / 5), 0.5 / Math.sin(Math.PI / 10)];
    const waist = s - tip;
    const bow = (x: number, y: number): Poly => ({ at: [x, y], n: 0, pts: ([[r - c, -0.5], [0, -waist], [c - r, -0.5], [c - r, 0.5], [0, waist], [r - c, 0.5]] as P2[]).map(([a, b]) => [x + a, y + b]) });
    return { w: 2 * c, h: 2 * s, step: 2 * r, polys: [regular(10, [0, 0]), regular(10, [c, s]), bow(c, 0), bow(0, s)] };
  }
  // Velké mnohoúhelníky v trojúhelníkové síti, mezi nimi případně čtverce a v mezerách trojúhelník nebo šestiúhelník.
  const n = NETS[net].n;
  const squares = net === 'sest_ctverce' || net === 'dvanact_ctverce';
  const d = 2 * inner(n) + (squares ? 1 : 0);
  const [w, h] = [d, d * Math.sqrt(3)];
  const hole = net === 'sest' ? 0 : net === 'dvanact_ctverce' ? 6 : 3;
  const polys: Poly[] = [];
  for (const [x, y] of [[0, 0], [w / 2, h / 2]] as P2[]) {
    polys.push(regular(n, [x, y]));
    if (squares) for (let i = 0; i < 3; i++) { const f = (i * Math.PI) / 3; polys.push(regular(4, [x + (Math.cos(f) * d) / 2, y + (Math.sin(f) * d) / 2], f)); }
    // Trojúhelník mezi čtverci je proti trojúhelníku mezi dvanáctiúhelníky otočený: míří vrcholem k velkým hvězdám.
    if (hole) for (const up of [1, -1]) polys.push(regular(hole, [x + d / 2, y + (up * d) / (2 * Math.sqrt(3))], (up * Math.PI) / 2 + (squares ? Math.PI : 0)));
  }
  return { w, h, step: d, polys };
}

const cross = (a: P2, b: P2): number => a[0] * b[1] - a[1] * b[0];
/** Paprsky jednoho mnohoúhelníku jako úsečky. */
function rays(p: Poly, angle: number, depth: number): [P2, P2][] {
  const n = p.pts.length;
  const sides = p.pts.map((a, i) => {
    const b = p.pts[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    // Body jdou proti směru hodin, dovnitř je tedy vlevo.
    const go = (k: number): P2 => [t[0] * c * k - t[1] * s, t[1] * c * k + t[0] * s];
    return { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P2, on: go(1), back: go(-1) };
  });
  const meet = (m: P2, d: P2, o: P2, e: P2): [number, number] | null => {
    const k = cross(d, e);
    if (Math.abs(k) < 1e-6) return null;
    const v: P2 = [o[0] - m[0], o[1] - m[1]];
    const [s, t] = [cross(v, e) / k, cross(v, d) / k];
    return s > 1e-6 && t > 1e-6 ? [s, t] : null;
  };
  const out: [P2, P2][] = [];
  const draw = (m: P2, d: P2, l: number): void => { out.push([m, [m[0] + d[0] * l, m[1] + d[1] * l]]); };
  if (p.n > 0) {
    // Vzdálenější paprsek se potká uvnitř jen při dost strmém úhlu; malé tvary mají vždy prostou hvězdu.
    let k = p.n >= 8 ? depth : 1;
    while (k > 1 && angle < ((k - 1) * Math.PI) / p.n + 0.1) k--;
    sides.forEach((a, i) => { const b = sides[(i + k) % n]!; const at = meet(a.m, a.on, b.m, b.back); if (at) { draw(a.m, a.on, at[0]); draw(b.m, b.back, at[1]); } });
    return out;
  }
  // Nepravidelný tvar: paprsky se párují od nejkratšího setkání.
  const all = sides.flatMap((a, i) => [{ i, m: a.m, d: a.on }, { i, m: a.m, d: a.back }]);
  const pairs = all.flatMap((a, i) => all.slice(i + 1).flatMap((b, j) => {
    const at = a.i === b.i ? null : meet(a.m, a.d, b.m, b.d);
    return at ? [{ a: i, b: i + 1 + j, at, far: at[0] + at[1] }] : [];
  })).sort((a, b) => (Math.abs(a.far - b.far) > 1e-6 ? a.far - b.far : a.a - b.a));
  const used = new Set<number>();
  for (const { a, b, at } of pairs) {
    if (used.has(a) || used.has(b)) continue;
    used.add(a).add(b);
    draw(all[a]!.m, all[a]!.d, at[0]);
    draw(all[b]!.m, all[b]!.d, at[1]);
  }
  return out;
}

/** Všechny čáry opakujícího se obdélníku. */
export function mosaicLines(m: Mosaic): { plan: Plan; lines: [P2, P2][] } {
  const plan = netPlan(m.net);
  return { plan, lines: plan.polys.flatMap((p) => rays(p, (m.angle * Math.PI) / 180, m.depth)) };
}

/** Rozměr opakujícího se obdélníku ve čtvercích. */
export function mosaicPeriod(m: Mosaic): P2 {
  const { w, h, step } = netPlan(m.net);
  return [(w / step) * m.size, (h / step) * m.size];
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Obrázek opakujícího se obdélníku: size × size bodů RGBA, na okrajích na sebe navazuje. */
export function mosaicImage(m: Mosaic, size: number): Uint8Array {
  const { plan, lines } = mosaicLines(m);
  const { w, h } = plan;
  const N = size * size;
  const [sx, sy] = [w / size, h / size];
  const px = Math.max(sx, sy);
  const band = 0.022 + 0.07 * m.strap;
  const joint = Math.max(0.022, px * 0.9);
  const reach = band + joint + px * 2;
  const far = new Float32Array(N).fill(9);
  const wrap = (v: number): number => ((v % size) + size) % size;
  for (const [a, b] of lines) {
    const d: P2 = [b[0] - a[0], b[1] - a[1]];
    const ll = d[0] * d[0] + d[1] * d[1];
    if (ll < 1e-12) continue;
    for (let j = Math.floor((Math.min(a[1], b[1]) - reach) / sy); j <= (Math.max(a[1], b[1]) + reach) / sy; j++) {
      for (let i = Math.floor((Math.min(a[0], b[0]) - reach) / sx); i <= (Math.max(a[0], b[0]) + reach) / sx; i++) {
        const v: P2 = [(i + 0.5) * sx - a[0], (j + 0.5) * sy - a[1]];
        const t = Math.min(1, Math.max(0, (v[0] * d[0] + v[1] * d[1]) / ll));
        const q = Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t);
        const k = wrap(j) * size + wrap(i);
        if (q < far[k]!) far[k] = q;
      }
    }
  }
  // Kamínky jsou souvislé plochy mezi pásky.
  const label = new Int32Array(N).fill(-1);
  const area: number[] = [];
  const stack: number[] = [];
  for (let k = 0; k < N; k++) {
    if (label[k] !== -1 || far[k]! <= band) continue;
    const id = area.length;
    area.push(0);
    label[k] = id;
    stack.push(k);
    while (stack.length > 0) {
      const c = stack.pop()!;
      area[id]!++;
      const [x, y] = [c % size, Math.floor(c / size)];
      for (const o of [y * size + wrap(x + 1), y * size + wrap(x - 1), wrap(y + 1) * size + x, wrap(y - 1) * size + x]) if (label[o] === -1 && far[o]! > band) { label[o] = id; stack.push(o); }
    }
  }
  // Stejně velké kamínky mají stejnou barvu, takže barvení drží souměrnost vzoru.
  const order = area.map((_, i) => i).sort((a, b) => area[b]! - area[a]! || a - b);
  const kind = new Array<number>(area.length).fill(0);
  let kinds = 0;
  order.forEach((id, i) => { if (i > 0 && area[id]! < area[order[i - 1]!]! * 0.93 - 3) kinds++; kind[id] = kinds; });
  const tint = TINTS[m.tint];
  const cells = tint.cells.map(rgb);
  const [strap, dark] = [rgb(tint.strap), rgb(tint.joint)];
  const rng = new Rng(m.seed + 1);
  const rest = cells.slice(1);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [rest[i], rest[j]] = [rest[j]!, rest[i]!]; }
  const colors = Array.from({ length: kinds + 1 }, (_, i) => rest[i % rest.length]!);
  const star = label[0]!;
  if (star >= 0) colors[kind[star]!] = cells[0]!;
  const shade = area.map(() => 0.94 + 0.1 * rng.next());
  const out = new Uint8Array(N * 4);
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  for (let k = 0; k < N; k++) {
    const q = far[k]!;
    const id = label[k]!;
    // Pásek je uprostřed světlejší, takže působí vypoukle; pak spára a kamínek.
    const lit = 1.03 - 0.1 * Math.min(1, q / band);
    const inJoint = Math.min(1, Math.max(0, (q - band) / px + 0.5));
    const inCell = Math.min(1, Math.max(0, (q - band - joint) / px + 0.5));
    for (let c = 0; c < 3; c++) {
      let v = mix(strap[c]! * lit, dark[c]!, inJoint);
      if (id >= 0) v = mix(v, colors[kind[id]!]![c]! * shade[id]!, inCell);
      out[k * 4 + c] = Math.min(255, Math.round(v));
    }
    out[k * 4 + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------- stěny

/** Zásoba nástěnných vzorů; budova si z ní jeden vybere podle svého čísla. */
export const WALL_ART = { islam: 14, gotika: 8 } as const;
export const WALL_LAYERS = WALL_ART.islam + WALL_ART.gotika;
/** Vzor číslo i ze zásoby: nejdřív mešity, pak kostely. */
export function wallMosaic(i: number): Mosaic {
  return i < WALL_ART.islam ? randomMosaic(100 + i, ['isfahan', 'isfahan', 'fez', 'alhambra']) : randomMosaic(200 + i, ['kosmati']);
}
