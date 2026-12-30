export type Bod = [number, number];
export interface Sit { P: Bod[]; quads: number[][]; /** Body na okraji sítě. */ rim: Set<number>; area(f: number[]): number }

/**
 * Nepravidelná síť čtyřúhelníků jako v Townscraperu:
 * šestiúhelník z trojúhelníků → náhodné slučování do dvojic → rozdělení na čtyřúhelníky → uvolnění ke čtvercům.
 * Průměrná plocha buňky je 1. Vrcholy buňky jdou ve stejném směru jako rohy dílku hry (SZ, SV, JV, JZ).
 */
export function town(R: number, seed = 1, relax = 150): Sit {
  let s = seed;
  const rnd = (): number => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const P: Bod[] = [];
  const id = new Map<string, number>();
  const H = Math.sqrt(3) / 2;
  const pt = (x: number, y: number): number => {
    const k = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    let i = id.get(k);
    if (i === undefined) { i = P.length; P.push([x, y]); id.set(k, i); }
    return i;
  };
  const at = (q: number, r: number): number => pt(q + r / 2, r * H);
  const inside = (q: number, r: number): boolean => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= R;
  const tris: number[][] = [];
  for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) {
    if (inside(q, r) && inside(q + 1, r) && inside(q, r + 1)) tris.push([at(q, r), at(q + 1, r), at(q, r + 1)]);
    if (inside(q + 1, r) && inside(q + 1, r + 1) && inside(q, r + 1)) tris.push([at(q + 1, r), at(q + 1, r + 1), at(q, r + 1)]);
  }

  // Náhodně spojit sousední trojúhelníky; některé zbudou samy.
  const pairs = [...edgesOf(tris)].filter(([, v]) => v.length === 2);
  for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pairs[i], pairs[j]] = [pairs[j]!, pairs[i]!]; }
  const gone = new Set<number>();
  const faces: number[][] = [];
  for (const [e, [a, b]] of pairs as [number, [number, number]][]) {
    if (gone.has(a) || gone.has(b)) continue;
    gone.add(a).add(b);
    const [u, v] = [Math.floor(e / 1e6), e % 1e6];
    const A = tris[a]!;
    const i = A.findIndex((p) => p !== u && p !== v);
    faces.push([A[i]!, A[(i + 1) % 3]!, tris[b]!.find((p) => p !== u && p !== v)!, A[(i + 2) % 3]!]);
  }
  tris.forEach((t, i) => { if (!gone.has(i)) faces.push(t); });

  // Středy hran a těžiště rozdělí každý útvar na samé čtyřúhelníky.
  const quads: number[][] = [];
  for (const f of faces) {
    const c = pt(mean(P, f, 0), mean(P, f, 1));
    const m = f.map((p, i) => { const [a, b] = [P[p]!, P[f[(i + 1) % f.length]!]!]; return pt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
    f.forEach((p, i) => quads.push([p, m[i]!, c, m[(i + f.length - 1) % f.length]!]));
  }
  const rim = new Set<number>();
  for (const [e, v] of edgesOf(quads)) if (v.length === 1) rim.add(Math.floor(e / 1e6)).add(e % 1e6);

  // Uvolnění: každý čtyřúhelník táhne své rohy k nejbližšímu čtverci dané velikosti. Okraj stojí.
  for (let it = 0; it < relax; it++) {
    const F = P.map((): Bod => [0, 0]);
    for (const q of quads) {
      const c: Bod = [mean(P, q, 0), mean(P, q, 1)];
      let [fx, fy] = [0, 0];
      // Pozor na směr otáčení: opačný smysl buňky zploští místo narovnání.
      for (const p of q) { fx += P[p]![0] - c[0]; fy += P[p]![1] - c[1]; [fx, fy] = [-fy, fx]; }
      const l = Math.hypot(fx, fy) || 1;
      const k = 0.5 * (0.36 / l) + 0.5 / 4;
      fx *= k; fy *= k;
      for (const p of q) { F[p]![0] += c[0] + fx - P[p]![0]; F[p]![1] += c[1] + fy - P[p]![1]; [fx, fy] = [-fy, fx]; }
    }
    P.forEach((p, i) => { if (!rim.has(i)) { p[0] += F[i]![0] * 0.12; p[1] += F[i]![1] * 0.12; } });
  }
  const area = (f: number[]): number => Math.abs(f.reduce((n, p, i) => { const [a, b] = [P[p]!, P[f[(i + 1) % f.length]!]!]; return n + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const k = 1 / Math.sqrt(quads.reduce((n, q) => n + area(q), 0) / quads.length);
  for (const p of P) { p[0] *= k; p[1] *= k; }
  return { P, quads, rim, area };
}

const mean = (P: Bod[], f: number[], c: 0 | 1): number => f.reduce((n, p) => n + P[p]![c], 0) / f.length;
export const edgeKey = (a: number, b: number): number => (a < b ? a * 1e6 + b : b * 1e6 + a);
/** Hrana → útvary, které ji sdílejí. */
export function edgesOf(faces: number[][]): Map<number, number[]> {
  const E = new Map<number, number[]>();
  faces.forEach((f, i) => f.forEach((a, k) => { const e = edgeKey(a, f[(k + 1) % f.length]!); const v = E.get(e); if (v) v.push(i); else E.set(e, [i]); }));
  return E;
}
