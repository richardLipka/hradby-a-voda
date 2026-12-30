/** Měření a obrázky ke čtyřem algoritmům křivosti; mezi testy hry nepatří. Obrázky zapíše vedle rozboru. */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { type Algoritmus, ALGORITMY, krivosit, type Krivosit } from '../../../src/sit/krivosti';
import { edgesOf } from '../../../src/sit/sit';

const COLOR: Record<number, string> = { 4: '#dfe3d2', 5: '#e8a15c', 6: '#dfe3d2', 7: '#7fb0d6' };
function svg(g: Krivosit, W: number, H: number): string {
  const [u, o] = [16, 6];
  const at = (p: readonly number[]): string => `${(p[0]! * u + o).toFixed(1)},${(p[1]! * u + o).toFixed(1)}`;
  const cells = g.quads.map((q, i) => { const c = g.bunky[g.patri[i]!]!; return `<path d="M${q.map((p) => at(g.P[p]!)).join('L')}Z" fill="${c.kraj ? '#eef0e6' : COLOR[c.stran] ?? '#d34a4a'}"/>`; });
  const E = new Map<string, [number, number, Set<number>]>();
  g.quads.forEach((q, i) => q.forEach((a, k) => { const b = q[(k + 1) % 4]!; const e = a < b ? `${a},${b}` : `${b},${a}`; const v = E.get(e) ?? [a, b, new Set<number>()]; v[2].add(g.patri[i]!); E.set(e, v); }));
  const big = [...E.values()].filter((v) => v[2].size > 1).map(([a, b]) => `M${at(g.P[a]!)}L${at(g.P[b]!)}`).join('');
  const lines = g.cary.map((c) => `<path d="M${c.map(at).join('L')}" fill="none" stroke="#b3372f" stroke-width="3.5"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * u + 2 * o} ${H * u + 2 * o}" width="${W * u + 2 * o}"><rect width="100%" height="100%" fill="#fff"/><g stroke="#6d7560" stroke-width="0.7">${cells.join('')}</g><path d="${big}" stroke="#3b4233" stroke-width="1.8" fill="none"/>${lines.join('')}</svg>`;
}
const pct = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))]!;

function measure(g: Krivosit): Record<string, string | number> {
  const val = g.P.map(() => 0);
  g.quads.forEach((q) => q.forEach((p) => val[p]!++));
  const angles: number[] = [];
  const areas = g.quads.map((q) => g.area(q));
  for (const q of g.quads) q.forEach((p, i) => { const [a, b, c] = [g.P[p]!, g.P[q[(i + 1) % 4]!]!, g.P[q[(i + 3) % 4]!]!]; const t = Math.atan2(c[1] - a[1], c[0] - a[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); angles.push((((t * 180) / Math.PI) + 360) % 360); });
  // Ulice jako pás: o kolik se zatočí za jednu buňku.
  const E = edgesOf(g.quads);
  const mid = (a: number, b: number): [number, number] => [(g.P[a]![0] + g.P[b]![0]) / 2, (g.P[a]![1] + g.P[b]![1]) / 2];
  const turns: number[] = [];
  g.quads.forEach((q) => { for (const k of [0, 1]) { const [a, b, c, d] = [0, 1, 2, 3].map((i) => q[(i + k) % 4]!) as [number, number, number, number]; const [p, r] = [mid(a, b), mid(c, d)]; const next = E.get(c < d ? c * 1e6 + d : d * 1e6 + c)!.map((j) => g.quads[j]!).find((o) => o !== q); if (!next) continue; const i = next.findIndex((v, j) => [c, d].includes(v) && [c, d].includes(next[(j + 1) % 4]!)); const s = mid(next[(i + 2) % 4]!, next[(i + 3) % 4]!); const t = Math.abs(Math.atan2(s[1] - r[1], s[0] - r[0]) - Math.atan2(r[1] - p[1], r[0] - p[0])) * 180 / Math.PI; turns.push(Math.min(t, 360 - t)); } });
  const inner = g.bunky.filter((b) => !b.kraj);
  const share = (n: number): number => Math.round((100 * inner.filter((b) => b.stran === n).length) / inner.length);
  return { buněk: g.quads.length, velkých: g.bunky.length, '5/6/7 %': `${share(5)}/${share(6)}/${share(7)}`, 'jiné': g.bunky[0]!.stran === 4 && g.bunky.every((b) => b.stran === 4) ? 0 : inner.filter((b) => b.stran < 5 || b.stran > 7).length, oprav: g.oprav, 'úhly 1–99 %': `${pct(angles, 0.01).toFixed(0)}–${pct(angles, 0.99).toFixed(0)}`, 'krajní úhly': `${Math.min(...angles).toFixed(0)}–${Math.max(...angles).toFixed(0)}`, 'vyduté': g.quads.filter((q) => q.some((p, i) => { const [o, b, c] = [g.P[p]!, g.P[q[(i + 1) % 4]!]!, g.P[q[(i + 3) % 4]!]!]; return (b[0] - o[0]) * (c[1] - o[1]) - (b[1] - o[1]) * (c[0] - o[0]) <= 0; })).length, 'plocha 1–99 %': `${pct(areas, 0.01).toFixed(2)}–${pct(areas, 0.99).toFixed(2)}`, 'pravidelné okolí %': Math.round((100 * g.quads.filter((q) => q.every((p) => g.rim.has(p) || val[p] === 4)).length) / g.quads.length), 'zatočení na buňku °': (turns.reduce((a, b) => a + b, 0) / turns.length).toFixed(1) };
}

const kinds = Object.keys(ALGORITMY) as Algoritmus[];
it('obrázky a tabulka', () => {
  for (const k of [1, 2, 3]) console.table(Object.fromEntries(kinds.map((a) => { const t = performance.now(); const g = krivosit(a, { sirka: 48, vyska: 36, k, seminko: 3 }); const ms = Math.round(performance.now() - t); if (k === 2 && a !== 'pravouhla') writeFileSync(fileURLToPath(new URL(`../krivost-${a}.svg`, import.meta.url)), svg(g, 48, 36)); return [`${a} k=${k}`, { ...measure(g), ms }]; })));
});
it.each(kinds)('%s: jen platné čtyřúhelníky a stejný výsledek pro stejné semínko', (a) => {
  for (let i = 0; i < 9; i++) {
    const o = { sirka: 48, vyska: 36, k: 1 + (i % 3), seminko: 1 + i };
    const { seminko } = o;
    const g = krivosit(a, o);
    expect(g.quads.every((q) => new Set(q).size === 4 && g.area(q) > 0.05), `semínko ${seminko}`).toBe(true);
    // Beze škvír a překryvů: plocha sedí a každou hranu sdílejí nejvýš dva.
    expect(g.quads.reduce((n, q) => n + g.area(q), 0)).toBeCloseTo(48 * 36, 4);
    expect([...edgesOf(g.quads).values()].every((v) => v.length <= 2)).toBe(true);
    // Podle čar se 5–7 stran nepodaří pokaždé: středy u čar jsou pevné.
    if (a !== 'pravouhla' && a !== 'cary') expect(g.bunky.filter((b) => !b.kraj && (b.stran < 5 || b.stran > 7)), `semínko ${seminko}`).toEqual([]);
    expect(krivosit(a, o).P).toEqual(g.P);
  }
});
