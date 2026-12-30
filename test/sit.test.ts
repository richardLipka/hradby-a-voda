import { describe, expect, it } from 'vitest';
import { BUNKY, DLAZBY, MEZE, PREDVOLBY, uprav, VYCHOZI, vytvor, type Volby, ZAKLADY, zmer } from '../src/sit/generator';
import { PODLAZI, postav, rozvrhni, upravDomy, VYCHOZI_DOMY } from '../src/sit/domy';
import { edgesOf } from '../src/sit/sit';

/** Plocha uvnitř obrysu mínus součet buněk: nula znamená bez děr a překryvů. */
const gap = (g: ReturnType<typeof vytvor>): number => {
  let [rim, all] = [0, 0];
  g.quads.forEach((q, i) => q.forEach((a, k) => { const [p, r] = [g.P[a]!, g.P[q[(k + 1) % 4]!]!]; const s = (p[0] * r[1] - r[0] * p[1]) / 2; all += s; if (g.sousedi[i]![k] === -1) rim += s; }));
  return Math.abs(all - rim);
};
const kinds: [string, Partial<Volby>][] = [
  ...Object.entries(PREDVOLBY),
  ...Object.keys(DLAZBY).map((d): [string, Partial<Volby>] => [`dlažba ${d}`, { zaklad: 'dlazba', dlazba: d as keyof typeof DLAZBY }]),
  ...Object.keys(BUNKY).map((b): [string, Partial<Volby>] => [`buňky ${b}`, { zaklad: 'bunky', bunky: b as keyof typeof BUNKY, velikost: 9 }]),
];

describe('mřížky ze čtyřúhelníků', () => {
  it.each(kinds)('%s: drží pohromadě a buňky jsou skoro vždy vypuklé', (_, v) => {
    for (const seminko of [1, 2]) {
      const g = vytvor({ ...v, seminko });
      const m = zmer(g);
      expect(g.quads.every((q) => q.length === 4 && new Set(q).size === 4)).toBe(true);
      for (const f of edgesOf(g.quads).values()) expect(f.length).toBeLessThanOrEqual(2);
      expect(gap(g)).toBeLessThan(1e-6);
      expect(m.bunek).toBeGreaterThan(80);
      expect(m.spatne / m.bunek).toBeLessThan(0.02);
      expect(vytvor({ ...v, seminko })).toEqual(g);
    }
  });
  it('velikost znamená poloměr v dílcích u každého základu', () => {
    for (const zaklad of Object.keys(ZAKLADY) as Volby['zaklad'][]) {
      const g = vytvor({ zaklad, velikost: 10, tvar: 'kruh', uvolnit: 0 });
      expect(Math.sqrt(g.quads.length / Math.PI), zaklad).toBeGreaterThan(8.3);
      expect(Math.sqrt(g.quads.length / Math.PI), zaklad).toBeLessThan(11.7);
    }
  });
  it('sousednost je vzájemná', () => {
    const { sousedi } = vytvor();
    sousedi.forEach((s, i) => { for (const j of s) if (j >= 0) expect(sousedi[j]).toContain(i); });
  });
  it('posuvník od čtverců k Townscraperu postupně přidává nepravidelné uzly', () => {
    const odd = [1, 0.8, 0.4, 0].map((zachovat) => { const { uzly } = zmer(vytvor({ zaklad: 'mix', tvar: 'ctverec', zachovat })); const all = Object.values(uzly).reduce((a, b) => a + b, 0); return 1 - (uzly[4] ?? 0) / all; });
    expect(odd[0]).toBe(0);
    for (let i = 1; i < odd.length; i++) expect(odd[i]!).toBeGreaterThan(odd[i - 1]!);
  });
  it('uvolnění srovná úhly', () => {
    const at = (uvolnit: number): number => zmer(vytvor({ uvolnit })).odchylka;
    expect(at(100)).toBeLessThan(at(0) * 0.8);
  });
  it('sebevětší deformace nic nepřeklopí, jen se sama zmírní', () => {
    for (const k of ['sum', 'vir', 'ohyb', 'vlneni', 'vydut', 'zkos', 'rozhazet'] as const) for (const zaklad of ['ctverce', 'townscraper'] as const) {
      const g = vytvor({ zaklad, uvolnit: 0, [k]: 1 });
      expect(zmer(g).spatne, `${zaklad} ${k}`).toBeLessThanOrEqual(zmer(vytvor({ zaklad, uvolnit: 0 })).spatne);
      expect(g.mira, k).toBeGreaterThan(0);
    }
  });
  it('cizí soubor se doplní a ořízne', () => {
    expect(uprav({})).toEqual(VYCHOZI);
    expect(uprav({ velikost: 5000, seminko: NaN, zaklad: 'toString', tvar: 'kruh', sum: 'x' })).toEqual({ ...VYCHOZI, velikost: MEZE.velikost[1], tvar: 'kruh' });
  });
});

describe('zkušební domy', () => {
  it.each(Object.entries(PREDVOLBY))('%s: ulice, domy podél nich a uzavřené zdi', (_, v) => {
    const g = vytvor(v);
    const m = rozvrhni(g, VYCHOZI_DOMY, 3);
    expect(m.ulice.size).toBeGreaterThan(5);
    const built = m.podlazi.flatMap((f, i) => (f > 0 ? [i] : []));
    expect(built.length).toBeGreaterThan(20);
    for (const i of built) { expect(m.ulice.has(i)).toBe(false); expect(g.sousedi[i]!.some((j) => m.ulice.has(j))).toBe(true); }
    // Buňky téhož domu mají stejně podlaží.
    for (const i of built) expect(m.podlazi[m.dum[i]!]).toBe(m.podlazi[i]);
    const { pos, col, krive } = postav(g, m, VYCHOZI_DOMY);
    expect(pos.length).toBe(col.length);
    expect(pos.every(Number.isFinite)).toBe(true);
    expect(krive / built.length).toBeLessThan(0.03);
    expect(rozvrhni(g, VYCHOZI_DOMY, 3)).toEqual(m);
  });
  it('stěny leží uvnitř buňky a ustupují od ulice', () => {
    const g = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 4, uvolnit: 0 });
    const i = g.quads.findIndex((_, k) => g.sousedi[k]!.every((j) => j >= 0));
    const o = { ...VYCHOZI_DOMY, rezim: 'nic' as const, strecha: 'plocha' as const, odstup: 0.2 };
    const { pos } = postav(g, rozvrhni(g, o, 1, new Map([[i, 2]])), o);
    const xs = g.quads[i]!.map((p) => g.P[p]![0]);
    const got = pos.filter((_, k) => k % 3 === 0);
    expect(Math.min(...got)).toBeGreaterThan(Math.min(...xs) + 0.17);
    expect(Math.max(...got)).toBeLessThan(Math.max(...xs) - 0.17);
    expect(Math.max(...pos.filter((_, k) => k % 3 === 1))).toBeCloseTo(2 * PODLAZI + 0.12);
  });
  it('ruční úpravy přebijí rozvrh', () => {
    const g = vytvor();
    const auto = rozvrhni(g, VYCHOZI_DOMY, 3);
    const [house, street] = [auto.podlazi.findIndex((f) => f > 0), [...auto.ulice][0]!];
    const m = rozvrhni(g, VYCHOZI_DOMY, 3, new Map([[house, 0], [street, 4]]));
    expect([m.podlazi[house], m.podlazi[street], m.ulice.has(street)]).toEqual([0, 4, false]);
  });
  it('cizí nastavení domů se ořízne', () => { expect(upravDomy({ podlazi: 99, strecha: 'x' })).toEqual({ ...VYCHOZI_DOMY, podlazi: 4 }); });
});
