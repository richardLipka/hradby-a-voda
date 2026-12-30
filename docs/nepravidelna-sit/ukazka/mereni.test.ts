/** Měření k rozboru nepravidelné sítě. Spuštění je popsané v docs/todo-nepravidelna-sit.md; mezi testy hry nepatří. */
import { it } from 'vitest';
import { town } from '../../../src/sit/sit';
import { Water } from '../../../src/sim/water';
import { custom, world } from '../../../test/helpers';
import { houseModel } from '../../../src/render/houseModel';
import { structuresMeshes } from '../../../src/render/structureModels';
import { MeshBuilder } from '../../../src/render/meshBuilder';
import { unitTiles } from '../../../src/sim/houses';
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))]!.toFixed(2); };
const say = (n: string, a: number[]) => console.log(n.padEnd(44), 'p1', q(a, .01), 'p5', q(a, .05), 'med', q(a, .5), 'p95', q(a, .95), 'p99', q(a, .99));
it('síť', () => {
  const t0 = performance.now(); const { P, quads, rim, area } = town(16); console.log('čtyřúhelníků', quads.length, 'bodů', P.length, 'ms', Math.round(performance.now() - t0));
  const val = P.map(() => 0); quads.forEach((f: number[]) => f.forEach((p) => val[p]!++));
  const inn = P.map((_: unknown, i: number) => i).filter((i: number) => !rim.has(i)); const h: Record<number, number> = {}; inn.forEach((i: number) => { h[val[i]!] = (h[val[i]!] ?? 0) + 100 / inn.length; });
  console.log('strany duálních buněk %', Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Math.round(v)])));
  const reg = quads.filter((f: number[]) => f.every((p) => val[p] === 4)).length / quads.length; console.log('čtyřúhelníky s pravidelným okolím %', Math.round(100 * reg));
  const [big, small, ang, ar]: number[][] = [[], [], [], []];
  for (const f of quads) { if (f.some((p: number) => rim.has(p))) continue; ar!.push(area(f)); for (let i = 0; i < 4; i++) { const [a, b, d] = [P[f[i]], P[f[(i + 1) % 4]], P[f[(i + 3) % 4]]]; const [u, v] = [[b[0] - a[0], b[1] - a[1]], [d[0] - a[0], d[1] - a[1]]] as [number[], number[]];
    const [e, g, c] = [u[0]! ** 2 + u[1]! ** 2, v[0]! ** 2 + v[1]! ** 2, u[0]! * v[0]! + u[1]! * v[1]!]; const r = Math.sqrt(((e - g) / 2) ** 2 + c * c); big!.push(Math.sqrt((e + g) / 2 + r)); small!.push(Math.sqrt(Math.max(0, (e + g) / 2 - r))); ang!.push(Math.acos(c / Math.sqrt(e * g)) * 180 / Math.PI); } }
  say('Townscraper plocha', ar!); say('  největší natažení', big!); say('  největší stlačení', small!); say('  úhly v rozích', ang!);
});
it('voronoi', () => {
  const N = 26; let s = 7; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  let pts = Array.from({ length: N * N }, () => [rnd() * N, rnd() * N]);
  const cell = (i: number) => { const [x, y] = pts[i]!; let c = [[0, 0], [N, 0], [N, N], [0, N]]; const near = pts.map((p, j) => [Math.hypot(p[0]! - x!, p[1]! - y!), j]).filter((e) => e[0]! < 5 && e[1] !== i).sort((a, b) => a[0]! - b[0]!);
    for (const [, j] of near) { const [a, b] = pts[j!]!; const [nx, ny] = [a! - x!, b! - y!]; const k = (a! * a! + b! * b! - x! * x! - y! * y!) / 2; const f = (p: number[]) => p[0]! * nx + p[1]! * ny - k; const o: number[][] = []; c.forEach((p, m) => { const r = c[(m + 1) % c.length]!; const [d, e] = [f(p), f(r)]; if (d <= 0) o.push(p); if (d * e < 0) { const t = d / (d - e); o.push([p[0]! + (r[0]! - p[0]!) * t, p[1]! + (r[1]! - p[1]!) * t]); } }); c = o; } return c; };
  const cen = (c: number[][]) => { let [a, x, y] = [0, 0, 0]; c.forEach((p, i) => { const r = c[(i + 1) % c.length]!; const k = p[0]! * r[1]! - r[0]! * p[1]!; a += k; x += (p[0]! + r[0]!) * k; y += (p[1]! + r[1]!) * k; }); return [x / 3 / a, y / 3 / a, a / 2]; };
  for (const it of [0, 3, 20]) { while (((globalThis as any).n ??= 0) < it) { pts = pts.map((_, i) => cen(cell(i)).slice(0, 2)); (globalThis as any).n++; }
    const h: Record<number, number> = {}, len: number[] = [], ar: number[] = []; let n = 0; pts.forEach((p, i) => { if (Math.min(p[0]!, p[1]!, N - p[0]!, N - p[1]!) < 2) return; const c = cell(i); n++; h[c.length] = (h[c.length] ?? 0) + 1; ar.push(cen(c)[2]!); c.forEach((a, k) => { const b = c[(k + 1) % c.length]!; len.push(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)); }); });
    console.log('Voronoi, vyhlazení', it, 'strany %', Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Math.round(100 * v / n)]))); say('  délka hrany', len); say('  plocha', ar); }
});
it('voda proti hradbě libovolného směru', () => {
  const n = 200, D = 0.2;
  for (const [name, tight] of [['střed buňky v půlce šířky 0,1', false], ['buňky, kterými osa projde', true]] as const) for (const edges of [7, 11, 24]) {
    const w = new Water(n, n, 9.81, 0.05); const bed = new Float64Array(n * n); const c = n * D / 2;
    const ring = Array.from({ length: edges }, (_, i) => { const a = i / edges * Math.PI * 2 + 0.3, r = 8 + 2 * Math.sin(i * 2.4); return [c + Math.cos(a) * r, c + Math.sin(a) * r]; });
    const wall = new Uint8Array(n * n);
    ring.forEach((a, i) => { const b = ring[(i + 1) % edges]!; const L = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
      if (tight) { let [x, y] = [Math.floor(a[0]! / D), Math.floor(a[1]! / D)]; const [X, Y] = [Math.floor(b[0]! / D), Math.floor(b[1]! / D)]; const [sx, sy] = [Math.sign(b[0]! - a[0]!), Math.sign(b[1]! - a[1]!)]; let [tx, ty] = [((x + (sx > 0 ? 1 : 0)) * D - a[0]!) / (b[0]! - a[0]!), ((y + (sy > 0 ? 1 : 0)) * D - a[1]!) / (b[1]! - a[1]!)]; wall[y * n + x] = 1; for (let k = 0; (x !== X || y !== Y) && k < 999; k++) { if (tx < ty) { x += sx; tx += D / Math.abs(b[0]! - a[0]!); } else { y += sy; ty += D / Math.abs(b[1]! - a[1]!); } wall[y * n + x] = 1; } }
      else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [px, py] = [(x + .5) * D, (y + .5) * D]; const t = Math.max(0, Math.min(1, ((px - a[0]!) * (b[0]! - a[0]!) + (py - a[1]!) * (b[1]! - a[1]!)) / L / L)); if (Math.hypot(px - a[0]! - t * (b[0]! - a[0]!), py - a[1]! - t * (b[1]! - a[1]!)) < 0.1) wall[y * n + x] = 1; } });
    const inn = (x: number, y: number) => { let r = false; ring.forEach((a, i) => { const b = ring[(i + 1) % edges]!; if ((a[1]! > y) !== (b[1]! > y) && x < (b[0]! - a[0]!) * (y - a[1]!) / (b[1]! - a[1]!) + a[0]!) r = !r; }); return r; };
    let start = 0; const ins = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) { const [x, y] = [i % n, Math.floor(i / n)]; w.setBed(i, wall[i] ? 3 : 0, false); if (!wall[i] && inn((x + .5) * D, (y + .5) * D)) { ins[i] = 1; w.depth[i] = 1; start++; } }
    w.wakeAll(); const t = performance.now(); for (let k = 0; k < 1200; k++) w.step(1 / 60); let left = 0; for (let i = 0; i < n * n; i++) if (ins[i]) left += w.depth[i]!; console.log(name, 'stran', edges, 'uvnitř po 20 s zbylo %', (100 * left / start).toFixed(2), 'ms/krok', ((performance.now() - t) / 1200).toFixed(3)); }
});
it('voda na nepravidelných buňkách', () => {
  const { quads } = town(58, 1, 0); const n = quads.length; const E = new Map<number, number[]>(); quads.forEach((f: number[], i: number) => f.forEach((a, k) => { const b = f[(k + 1) % 4]!; const e = a < b ? a * 1e6 + b : b * 1e6 + a; (E.get(e) ?? E.set(e, []).get(e)!).push(i); }));
  const ed = [...E.values()].filter((v) => v.length === 2); const [A, B] = [Int32Array.from(ed, (v) => v[0]!), Int32Array.from(ed, (v) => v[1]!)]; const p = new Float64Array(A.length), d = new Float64Array(n).map((_, i) => 1 + (i % 7) * .01), out = new Float64Array(n);
  const step = () => { out.fill(0); for (let e = 0; e < p.length; e++) { const [a, b] = [A[e]!, B[e]!]; const h = Math.max(d[a]!, d[b]!); p[e] = (p[e]! + 0.0166 * 9.81 * h * (d[a]! - d[b]!) / .2) / (1 + .01 * Math.abs(p[e]!) / h); out[p[e]! > 0 ? a : b]! += Math.abs(p[e]!); } for (let e = 0; e < p.length; e++) { const [a, b] = [A[e]!, B[e]!]; const f = p[e]! * .001; d[a]! -= f; d[b]! += f; } };
  for (let i = 0; i < 100; i++) step(); const t = performance.now(); for (let i = 0; i < 300; i++) step(); console.log('nepravidelná voda', n, 'buněk, ms/krok', ((performance.now() - t) / 300).toFixed(3));
  const m = Math.round(Math.sqrt(n)); const w = new Water(m, m, 9.81, .05); w.sleeping = false; for (let i = 0; i < m * m; i++) { w.setBed(i, 0, false); w.depth[i] = 1 + (i % 7) * .01; } for (let i = 0; i < 100; i++) w.step(1 / 60); const t2 = performance.now(); for (let i = 0; i < 300; i++) w.step(1 / 60); console.log('dnešní voda bez uspávání', m * m, 'buněk, ms/krok', ((performance.now() - t2) / 300).toFixed(3));
});
it('podrobnost domů', () => {
  for (const [style, mat, fl] of [['vesnicka', 'hrazdeni', 1], ['mestska', 'hrazdeni', 2], ['mestska', 'kamen', 3], ['poustni', 'cihla', 3], ['hradni', 'kamen', 3]] as const) { const c: number[] = []; for (let x = 2; x < 17; x += 2) { const w = custom(20, () => 3); for (let k = 0; k < fl; k++) w.apply({ type: 'build', tiles: [w.tile(x, 6)], structure: 'house', spec: { style, material: mat }, free: true }); const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, 6)); c.push(m.part().position.length / 9); } say(`trojúhelníků ${style} ${fl} p.`, c); }
  const w = world('plzen'); console.log('Plzeň: stavby trojúhelníků', structuresMeshes(w).solid.getAttribute('position').count / 3, 'domů', w.structures.filter((s) => s?.type === 'house').length, 'mapa', w.w, w.h);
});
