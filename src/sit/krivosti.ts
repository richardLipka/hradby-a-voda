import type { Bod, Sit } from './sit';

/**
 * Čtyřúhelníková síť z velkých pěti-, šesti- a sedmiúhelníků.
 * Každý algoritmus jen rozmístí středy velkých buněk (a případně prohodí sousedství). Zbytek je společný:
 * středy → trojúhelníky → velké buňky → n dílů po k × k čtyřúhelnících → vyhlazení ke čtvercům.
 */
export const ALGORITMY = { volne: 'Volné vyhlazení', poruchy: 'Poruchy v plástvi', hustota: 'Proměnná hustota', cary: 'Podle ulic a hradeb', pravouhla: 'Pravoúhlá' } as const;
export type Algoritmus = keyof typeof ALGORITMY;
export interface Volby { sirka: number; vyska: number; seminko: number; /** Na kolik čtyřúhelníků se dělí hrana dílu. */ k: number; kroky: number }
export interface Bunka { stran: number; /** Leží na okraji mapy, počet stran se tam nehlídá. */ kraj: boolean }
export interface Krivosit extends Sit { bunky: Bunka[]; /** Čtyřúhelník → velká buňka. */ patri: number[]; cary: Bod[][]; /** Prohození, která opravila buňky mimo 5–7 stran. */ oprav: number }

const len = (a: Bod, b: Bod): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a: Bod, b: Bod, c: Bod): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const key = (a: number, b: number): number => (a < b ? a * 1e6 + b : b * 1e6 + a);

function circle(a: Bod, b: Bod, c: Bod): [number, number, number] {
  const d = 2 * cross(a, b, c);
  const [B, C] = [(b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2];
  const [x, y] = [((c[1] - a[1]) * B - (b[1] - a[1]) * C) / d, ((b[0] - a[0]) * C - (c[0] - a[0]) * B) / d];
  return [a[0] + x, a[1] + y, x * x + y * y];
}

/** Delaunayova triangulace postupným vkládáním; trojúhelníky mají kladnou orientaci. */
function delaunay(P: Bod[]): number[][] {
  const n = P.length;
  const all: Bod[] = [...P, [-1e4, -1e4], [1e4, -1e4], [0, 1e4]];
  const make = (t: number[]): { t: number[]; c: [number, number, number] } => ({ t, c: circle(all[t[0]!]!, all[t[1]!]!, all[t[2]!]!) });
  let T = [make([n, n + 1, n + 2])];
  for (let i = 0; i < n; i++) {
    const [x, y] = P[i]!;
    const E = new Map<string, [number, number]>();
    const keep: typeof T = [];
    for (const q of T) {
      if ((q.c[0] - x) ** 2 + (q.c[1] - y) ** 2 >= q.c[2] - 1e-9) { keep.push(q); continue; }
      for (let e = 0; e < 3; e++) { const [a, b] = [q.t[e]!, q.t[(e + 1) % 3]!]; if (!E.delete(`${b},${a}`)) E.set(`${a},${b}`, [a, b]); }
    }
    for (const [a, b] of E.values()) keep.push(make([a, b, i]));
    T = keep;
  }
  return T.map((q) => q.t).filter((t) => t.every((p) => p < n));
}

/** Síť zadaného druhu. Když se některou buňku nepodaří dostat na 5–7 stran, zkusí se další rozmístění. */
export function krivosit(druh: Algoritmus, volby: Partial<Volby> = {}): Krivosit {
  let best = pokus(druh, volby, 0);
  const wrong = (g: Krivosit): number => g.bunky.filter((b) => !b.kraj && b.stran !== 4 && (b.stran < 5 || b.stran > 7)).length;
  for (let i = 1; i < 8 && wrong(best) > 0; i++) { const g = pokus(druh, volby, i); if (wrong(g) < wrong(best)) best = g; }
  return best;
}

function pokus(druh: Algoritmus, volby: Partial<Volby>, znovu: number): Krivosit {
  const { sirka: W, vyska: H, seminko, k, kroky } = { sirka: 40, vyska: 40, seminko: 1, k: 2, kroky: 200, ...volby };
  let s = seminko * 7919 + znovu * 104729;
  const rnd = (): number => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  if (druh === 'pravouhla') return rovna(W, H, k);

  // Velký šestiúhelník má 6 k² čtyřúhelníků o ploše 1.
  const spacing = Math.sqrt((6 * k * k * 2) / Math.sqrt(3));
  /** Kolikrát je tu buňka větší než průměr (délkově). */
  const size = (p: Bod): number => (druh === 'hustota' ? 0.72 + 0.75 * Math.min(1, Math.hypot((p[0] - W * 0.42) / W, (p[1] - H * 0.45) / H) / 0.55) : 1);
  let C: Bod[] = [];
  const cary: Bod[][] = [];
  const fixed = new Set<number>();
  const flips: number[] = [];

  if (druh === 'poruchy') {
    // Plástev přes celou mapu; potom se na náhodných místech prohodí sousedství a vznikne čtveřice 5-7-5-7.
    const rows = Math.max(2, Math.round(H / (spacing * 0.866)));
    const cols = Math.max(2, Math.round(W / spacing));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) C.push([((i + (j % 2 ? 0.75 : 0.25)) * W) / cols, ((j + 0.5) * H) / rows]);
  } else {
    if (druh === 'cary') {
      // Čára má být od okraje i od jiné čáry aspoň na velkou buňku daleko, jinak se mezi ně žádná nevejde.
      // Podél čáry stojí středy po dvojicích proti sobě, takže na ní samé leží hrany velkých buněk.
      const street = Array.from({ length: 81 }, (_, i): Bod => [(i / 80) * W, H * (0.2 + 0.08 * Math.sin((i / 80) * Math.PI * 2.2 + seminko))]);
      const ring = Array.from({ length: 81 }, (_, i): Bod => { const a = (i / 80) * Math.PI * 2; return [W * 0.52 + Math.cos(a) * W * 0.3, H * 0.64 + Math.sin(a) * H * 0.17]; });
      cary.push(street, ring);
      for (const line of cary) {
        const total = line.slice(1).reduce((q, p, i) => q + len(p, line[i]!), 0);
        const n = Math.max(3, Math.round(total / (spacing * 0.95)));
        const shift = znovu === 0 ? 0.5 : rnd();
        for (let i = 0; i < n; i++) {
          const [p, d] = along(line, ((i + shift) / n) * total);
          for (const side of [-1, 1]) { const q: Bod = [p[0] - d[1] * side * spacing * 0.47, p[1] + d[0] * side * spacing * 0.47]; if (q[0] > 1 && q[1] > 1 && q[0] < W - 1 && q[1] < H - 1 && C.every((c) => len(c, q) > spacing * 0.6)) { fixed.add(C.length); C.push(q); } }
        }
      }
    }
    // Zbytek plochy se zaplní náhodně a Lloydovým vyhlazením se rozestupy vyrovnají.
    let area = 0;
    const samples: [Bod, number][] = [];
    for (let j = 0; j < 90; j++) for (let i = 0; i < 90; i++) { const p: Bod = [((i + 0.5) * W) / 90, ((j + 0.5) * H) / 90]; const m = 1 / size(p) ** 2; samples.push([p, m]); area += (m * W * H) / 8100; }
    const count = Math.round(area / (6 * k * k));
    for (let tries = 0; C.length < count && tries < 20000; tries++) {
      const p: Bod = [rnd() * W, rnd() * H];
      if (rnd() < (0.72 / size(p)) ** 2 && C.every((c) => len(c, p) > spacing * size(p) * (tries < 5000 ? 0.75 : 0.5))) C.push(p);
    }
    for (let it = 0; it < (druh === 'volne' ? 6 : 30); it++) {
      const sum = C.map(() => [0, 0, 0]);
      for (const [p, m] of samples) {
        let [best, least] = [0, Infinity];
        for (let i = 0; i < C.length; i++) { const d = (C[i]![0] - p[0]) ** 2 + (C[i]![1] - p[1]) ** 2; if (d < least) { least = d; best = i; } }
        // Váha jako čtverec hustoty, aby velikost buněk odpovídala zadané velikosti.
        const q = sum[best]!; q[0]! += p[0] * m * m; q[1]! += p[1] * m * m; q[2]! += m * m;
      }
      C = C.map((c, i): Bod => (fixed.has(i) || sum[i]![2] === 0 ? c : [sum[i]![0]! / sum[i]![2]!, sum[i]![1]! / sum[i]![2]!]));
    }
  }

  // Zrcadlové obrazy za okrajem: hrany krajních buněk pak leží přesně na okraji mapy.
  const n = C.length;
  const near = spacing * 2.2;
  const wide: Bod[] = [...C];
  const mirrored = (p: Bod): Bod[] => {
    const xs = [p[0], ...(p[0] < near ? [-p[0]] : []), ...(p[0] > W - near ? [2 * W - p[0]] : [])];
    const ys = [p[1], ...(p[1] < near ? [-p[1]] : []), ...(p[1] > H - near ? [2 * H - p[1]] : [])];
    return xs.flatMap((x) => ys.map((y): Bod => [x, y])).slice(1);
  };
  for (const p of C) wide.push(...mirrored(p));
  const T = delaunay(wide);
  const E = new Map<number, number[]>();
  const link = (t: number): void => T[t]!.forEach((a, i) => { const e = key(a, T[t]![(i + 1) % 3]!); E.set(e, [...(E.get(e) ?? []), t]); });
  const cut = (t: number): void => T[t]!.forEach((a, i) => { const e = key(a, T[t]![(i + 1) % 3]!); E.set(e, E.get(e)!.filter((q) => q !== t)); });
  T.forEach((_, t) => link(t));
  const deg = wide.map(() => 0);
  const rim = new Set<number>();
  for (const [e, v] of E) if (v.length > 0) { const [a, b] = [Math.floor(e / 1e6), e % 1e6]; deg[a]!++; deg[b]!++; if (a >= n) rim.add(b); if (b >= n) rim.add(a); }
  /** Prohodí společnou hranu dvou trojúhelníků: dvě buňky o stranu přijdou, dvě ji získají. */
  const flip = (a: number, b: number, gain?: (c: number, d: number) => boolean): boolean => {
    const v = E.get(key(a, b));
    if (v?.length !== 2) return false;
    const [t, u] = v as [number, number];
    const c = T[t]!.find((p) => p !== a && p !== b)!;
    const d = T[u]!.find((p) => p !== a && p !== b)!;
    if ([a, b, c, d].some((p) => p >= n || rim.has(p)) || cross(wide[c]!, wide[d]!, wide[a]!) * cross(wide[c]!, wide[d]!, wide[b]!) >= 0 || (gain && !gain(c, d))) return false;
    cut(t); cut(u);
    const turn = (q: number[]): number[] => (cross(wide[q[0]!]!, wide[q[1]!]!, wide[q[2]!]!) > 0 ? q : [q[0]!, q[2]!, q[1]!]);
    T[t] = turn([a, c, d]); T[u] = turn([b, c, d]);
    link(t); link(u);
    deg[a]!--; deg[b]!--; deg[c]!++; deg[d]!++;
    return true;
  };
  if (druh === 'poruchy') {
    const inner = [...E.keys()].map((e) => [Math.floor(e / 1e6), e % 1e6] as const).filter(([a, b]) => a < n && b < n && !rim.has(a) && !rim.has(b));
    for (let tries = 0; tries < 400 && flips.length < Math.round(n / 12); tries++) {
      const [a, b] = inner[Math.floor(rnd() * inner.length)]!;
      if (flip(a, b, (c, d) => [a, b, c, d].every((p) => deg[p] === 6))) flips.push(a, b);
    }
  }
  // Buňky mimo 5–7 stran opraví prohození hrany, které součet přestupků zmenší.
  const bad = (p: number, by: number): number => { const v = deg[p]! + by; return v < 5 ? 5 - v : v > 7 ? v - 7 : 0; };
  let oprav = 0;
  for (let round = 0; round < 20; round++) {
    let any = false;
    for (const e of [...E.keys()].sort((a, b) => a - b)) {
      const [a, b] = [Math.floor(e / 1e6), e % 1e6];
      if (a >= n || b >= n) continue;
      if (flip(a, b, (c, d) => bad(a, -1) + bad(b, -1) + bad(c, 1) + bad(d, 1) < bad(a, 0) + bad(b, 0) + bad(c, 0) + bad(d, 0))) { oprav++; any = true; }
    }
    if (!any) break;
  }

  // Velká buňka = trojúhelníky kolem středu; jejich středy jsou její rohy.
  const P: Bod[] = [];
  const id = new Map<string, number>();
  const point = (p: Bod): number => { const q = `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`; let i = id.get(q); if (i === undefined) { i = P.length; P.push([p[0], p[1]]); id.set(q, i); } return i; };
  const clampX = (v: number): number => Math.min(W, Math.max(0, v));
  const clampY = (v: number): number => Math.min(H, Math.max(0, v));
  const corner = T.map((t) => {
    const [a, b, c] = t.map((p) => wide[p]!) as [Bod, Bod, Bod];
    if (t.every((p) => p >= n)) return -1;
    if (t.every((p) => p < n)) return point([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]);
    const o = circle(a, b, c);
    return point([clampX(o[0]), clampY(o[1])]);
  });
  const around = wide.map((): number[] => []);
  T.forEach((t, i) => t.forEach((p) => around[p]!.push(i)));
  const quads: number[][] = [];
  const patri: number[] = [];
  const bunky: Bunka[] = [];
  const mid = (a: number, b: number, t: number): number => (a < b ? point([P[a]![0] * (1 - t) + P[b]![0] * t, P[a]![1] * (1 - t) + P[b]![1] * t]) : point([P[b]![0] * t + P[a]![0] * (1 - t), P[b]![1] * t + P[a]![1] * (1 - t)]));
  for (let i = 0; i < n; i++) {
    const c = wide[i]!;
    const at = (t: number): number => { const [x, y] = T[t]!.reduce((q, p) => [q[0]! + wide[p]![0] / 3, q[1]! + wide[p]![1] / 3], [0, 0]); return Math.atan2(y! - c[1], x! - c[0]); };
    const ring = around[i]!.sort((a, b) => at(a) - at(b)).map((t) => corner[t]!).filter((p, j, all) => p !== all[(j + 1) % all.length]);
    const m = ring.length;
    bunky.push({ stran: m, kraj: rim.has(i) });
    const o = ring.reduce((q, p) => [q[0]! + P[p]![0] / m, q[1]! + P[p]![1] / m], [0, 0]) as Bod;
    // Díl u rohu j: roh, půlky obou hran a střed; dělí se na k × k.
    ring.forEach((p, j) => {
      const [next, prev] = [ring[(j + 1) % m]!, ring[(j + m - 1) % m]!];
      const [a, b, d]: [Bod, Bod, Bod] = [P[p]!, halfway(P[p]!, P[next]!), halfway(P[p]!, P[prev]!)];
      const grid = (u: number, v: number): number => (v === 0 ? mid(p, next, u / 2) : u === 0 ? mid(p, prev, v / 2)
        : point([(a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + o[0] * u) * v, (a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + o[1] * u) * v]));
      for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { quads.push([grid(u / k, v / k), grid((u + 1) / k, v / k), grid((u + 1) / k, (v + 1) / k), grid(u / k, (v + 1) / k)]); patri.push(i); }
    });
  }

  // Body na okraji jezdí jen po něm, body na zadaných čarách jen po nich.
  const edge = new Set<number>();
  const slide = P.map((p): ((q: Bod) => Bod) | null => {
    const [x, y] = [p[0] < 1e-3 ? 0 : p[0] > W - 1e-3 ? W : null, p[1] < 1e-3 ? 0 : p[1] > H - 1e-3 ? H : null];
    return x === null && y === null ? null : (q) => [x ?? clampX(q[0]), y ?? clampY(q[1])];
  });
  slide.forEach((f, i) => { if (f) edge.add(i); });
  if (cary.length > 0) {
    // Hrany velkých buněk, které oddělují jednu stranu čáry od druhé; dohromady tvoří celou čáru bez mezer.
    for (const line of cary) {
      const side = (p: Bod): number => { const [q, d] = nearest(line, p); return Math.sign((p[0] - q[0]) * d[1] - (p[1] - q[1]) * d[0]); };
      for (const [e, v] of E) {
        const [a, b] = [Math.floor(e / 1e6), e % 1e6];
        if (v.length !== 2 || a >= n || b >= n || side(wide[a]!) === side(wide[b]!)) continue;
        const [p, q] = [corner[v[0]!]!, corner[v[1]!]!];
        for (let i = 0; i <= 2 * k; i++) { const t = mid(p, q, i / (2 * k)); if (!edge.has(t)) { slide[t] = (r) => nearest(line, r)[0]; continue; } const end = nearest(line, P[t]!)[0]; if (end[0] < 1e-6 || end[1] < 1e-6 || end[0] > W - 1e-6 || end[1] > H - 1e-6) slide[t] = () => end; }
      }
    }
  }
  for (let it = 0; it < kroky; it++) {
    const F = P.map((): [number, number, number] => [0, 0, 0]);
    for (const q of quads) {
      const c: Bod = [q.reduce((v, p) => v + P[p]![0] / 4, 0), q.reduce((v, p) => v + P[p]![1] / 4, 0)];
      let [fx, fy] = [0, 0];
      for (const p of q) { fx += P[p]![0] - c[0]; fy += P[p]![1] - c[1]; [fx, fy] = [-fy, fx]; }
      const l = Math.hypot(fx, fy) || 1;
      // Napůl vlastní velikost buňky, napůl žádaná: úhly se srovnají a plochy neutečou.
      const r = 0.5 / 4 + (0.5 * Math.SQRT1_2 * size(c)) / l;
      fx *= r; fy *= r;
      for (const p of q) { const f = F[p]!; f[0] += c[0] + fx - P[p]![0]; f[1] += c[1] + fy - P[p]![1]; f[2]++; [fx, fy] = [-fy, fx]; }
    }
    P.forEach((p, i) => { const f = F[i]!; if (f[2] === 0) return; const q: Bod = [p[0] + (f[0] / f[2]) * 0.5, p[1] + (f[1] / f[2]) * 0.5]; const r = slide[i]?.(q) ?? q; p[0] = r[0]; p[1] = r[1]; });
  }
  return { P, quads, rim: edge, area: areaOf(P), bunky, patri, cary, oprav };
}

/** Pravoúhlá síť ve stejném tvaru dat: velká buňka je čtverec 2k × 2k. */
function rovna(W: number, H: number, k: number): Krivosit {
  const P: Bod[] = [];
  const [quads, patri]: [number[][], number[]] = [[], []];
  const rim = new Set<number>();
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) { if (x === 0 || y === 0 || x === W || y === H) rim.add(P.length); P.push([x, y]); }
  const cols = Math.ceil(W / (2 * k));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = y * (W + 1) + x; quads.push([a, a + 1, a + W + 2, a + W + 1]); patri.push(Math.floor(y / (2 * k)) * cols + Math.floor(x / (2 * k))); }
  const bunky = Array.from({ length: cols * Math.ceil(H / (2 * k)) }, (): Bunka => ({ stran: 4, kraj: false }));
  return { P, quads, rim, area: areaOf(P), bunky, patri, cary: [], oprav: 0 };
}

const halfway = (a: Bod, b: Bod): Bod => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Plocha se znaménkem: obrácená buňka vyjde záporně. */
const areaOf = (P: Bod[]) => (f: number[]): number => f.reduce((n, p, i) => { const [a, b] = [P[p]!, P[f[(i + 1) % f.length]!]!]; return n + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
function along(line: Bod[], s: number): [Bod, Bod] {
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const l = len(a, b);
    if (s <= l || i + 2 === line.length) return [[a[0] + ((b[0] - a[0]) * s) / l, a[1] + ((b[1] - a[1]) * s) / l], [(b[0] - a[0]) / l, (b[1] - a[1]) / l]];
    s -= l;
  }
  throw new Error('prázdná čára');
}
/** Nejbližší bod čáry a její směr v něm. */
function nearest(line: Bod[], p: Bod): [Bod, Bod] {
  let best: [Bod, Bod] = [line[0]!, [1, 0]];
  let least = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const l = len(a, b) || 1;
    const d: Bod = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const t = Math.min(l, Math.max(0, (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]));
    const q: Bod = [a[0] + d[0] * t, a[1] + d[1] * t];
    if (len(p, q) < least) { least = len(p, q); best = [q, d]; }
  }
  return best;
}
