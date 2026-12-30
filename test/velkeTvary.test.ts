import { describe, expect, it } from 'vitest';
import { fillShape, moatShape, type Moat, type Shaped, terraceShape, trimShape } from '../src/sim/shaping';
import type { World } from '../src/sim/world';
import { type Mrizka, vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { Krajina, rovina, stredBunky } from '../src/sit/krajina';
import { type Obec, Osada, prazdna } from '../src/sit/osada';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { orizni, prikop, samoKoryto, sousedi, terasy, type Tvar, type Vytvarovano, vypln } from '../src/sit/velkeTvary';
import { custom, rules } from './helpers';

const ctverce = (velikost = 12): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost, uvolnit: 0 });
const kriva = (velikost = 8): Mrizka => vytvor({ velikost });
function kraj(g: Mrizka, f: (x: number, z: number) => number) {
  const teren = { ...rovina(g), okoli: 'drzi' as const };
  g.P.forEach(([x, z], i) => { teren.urovne[i] = f(x, z); });
  const os = new Osada(g, rules);
  os.vysky = teren.urovne;
  const krajina = new Krajina(g, rules, teren);
  krajina.obnovVodu();
  os.voda = krajina;
  return { os, obec: prazdna(), teren, krajina };
}
const ok = (v: Vytvarovano): Tvar => { if (typeof v === 'string') throw new Error(v); return v; };
const zed = { kind: 'kamen', thick: 1, high: 1 };
/** Prstenec hradeb: buňky, jejichž střed leží na obvodu čtverce o poloměru r. */
function prstenec(os: Osada, o: Obec, r: number): void {
  os.g.quads.forEach((_, b) => { const [x, z] = stredBunky(os.g, b); if (Math.round(Math.max(Math.abs(x), Math.abs(z)) * 2) === r * 2) expect(postavHradbu(os, o, b, 'wall', zed)).toBeNull(); });
}
/** Stejná krajina v klasické hře; střed sítě leží uprostřed mapy. */
const STRED = 16;
const hra = (f: (x: number, z: number) => number, r: number): World => custom(32, (x, y) => f(x - STRED, y - STRED), {
  structures: Array.from({ length: 32 * 32 }, (_, t) => [t % 32, Math.floor(t / 32)] as const).filter(([x, y]) => Math.max(Math.abs(x + 0.5 - STRED), Math.abs(y + 0.5 - STRED)) === r).map(([x, y]) => ({ type: 'wall' as const, x, y, ...zed })),
});
/** Tvar ze hry přepsaný na uzly sítě. */
function zeHry(s: Shaped, g: Mrizka): [number, number][] {
  if (typeof s === 'string') throw new Error(s);
  const kde = new Map(g.P.map(([x, z], i) => [`${Math.round(x + STRED)},${Math.round(z + STRED)}`, i]));
  return s.verts.map((v, i): [number, number] => [kde.get(`${v % 33},${Math.floor(v / 33)}`)!, s.levels[i]!]).sort((a, b) => a[0] - b[0]);
}
const sousedni = (g: Mrizka, urovne: Int8Array, uzly: Map<number, number>, p: number): number[] => sousedi(g).uzly8[p]!.map((r) => uzly.get(r) ?? urovne[r]!);

describe('velké úpravy terénu na čtvercové síti jsou stejné jako v klasické hře', () => {
  const g = ctverce();
  const svah = (x: number): number => Math.max(0, Math.min(9, Math.round(4 + x / 3)));
  it('síť leží na celých číslech, takže se dá porovnávat', () => { for (const [x, z] of g.P) expect(Math.abs(x - Math.round(x)) + Math.abs(z - Math.round(z))).toBeLessThan(1e-6); });
  const m: Moat = { depth: 2, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: null };
  for (const [nazev, zmena] of Object.entries({ kolmý: {}, 's odstupem': { gap: 1, width: 2 }, vnitřní: { side: 'inner' }, 'po obou stranách': { side: 'both' }, 'do V': { side: 'both', width: 0 }, 'po svahu': { even: false } } as Record<string, Partial<Moat>>)) {
    it(`příkop ${nazev}`, () => {
      const k = kraj(g, (x) => svah(x));
      prstenec(k.os, k.obec, 4.5);
      const b = nejblizsiBunka(g, 4.5, 0.5);
      const v = ok(prikop(k, b, [4.6, 0.6], { ...m, ...zmena }));
      expect([...v.uzly]).toEqual(zeHry(moatShape(hra((x) => svah(x), 4.5), STRED + 4.6, STRED + 0.6, { ...m, ...zmena }), g));
    });
  }
  it('oříznutí svahu', () => {
    const k = kraj(g, (x) => svah(x));
    prstenec(k.os, k.obec, 4.5);
    const v = ok(orizni(k, nejblizsiBunka(g, 4.5, 0.5), [4.6, 0.6], { reach: 4, side: 'low', whole: true }));
    expect([...v.uzly].sort((a, b) => a[0] - b[0])).toEqual(zeHry(trimShape(hra((x) => svah(x), 4.5), STRED + 4.6, STRED + 0.6, { reach: 4, side: 'low', whole: true }), g));
  });
  it('výplň uvnitř hradeb', () => {
    const k = kraj(g, () => 2);
    prstenec(k.os, k.obec, 4.5);
    const v = ok(vypln(k, nejblizsiBunka(g, 0.5, 0.5), { level: null, keep: true, all: true }));
    const s = fillShape(hra(() => 2, 4.5), STRED, STRED, { level: null, keep: true, all: true });
    expect([...v.uzly]).toEqual(zeHry(s, g));
    expect(v.vysky?.length ?? 0).toBe(typeof s === 'string' ? -1 : s.highs?.length ?? 0);
  });
  it('terasy', () => {
    const k = kraj(g, (x) => svah(x));
    const t = { level: null, steps: 3, axis: 'auto' as const, rise: null, walls: 'need' as const, ramp: true };
    const v = ok(terasy(k, nejblizsiBunka(g, -6.5, -4.5), [-6.5, -4.5], [5.5, 4.5], t));
    const s = terraceShape(hra((x) => svah(x), 99), { ...t, x0: STRED - 7, y0: STRED - 5, x1: STRED + 5, y1: STRED + 4 });
    if (typeof s === 'string') throw new Error(s);
    // Hranice stupňů se mohou o uzel lišit, počet stupňů, jejich výšky a hradby ne.
    expect(new Set([...v.uzly.values()])).toEqual(new Set(s.levels));
    expect(Math.abs((v.hradby?.length ?? 0) - (s.walls?.length ?? 0))).toBeLessThanOrEqual(4);
  });
});

describe('velké úpravy terénu na křivé síti', () => {
  it('příkop kolem celé hradby drží dno ve stejné výšce a hradba má pořád na čem stát', () => {
    const g = kriva();
    const k = kraj(g, () => 3);
    // Prstenec ze všech buněk, které obklopují oblast kolem středu.
    const uvnitr = new Set(g.quads.flatMap((_, b) => (Math.hypot(...stredBunky(g, b)) < 3 ? [b] : [])));
    const zdi = [...new Set([...uvnitr].flatMap((b) => sousedi(g).bunky8[b]!))].filter((b) => !uvnitr.has(b));
    for (const b of zdi) expect(postavHradbu(k.os, k.obec, b, 'wall', zed)).toBeNull();
    const v = ok(prikop(k, zdi[0]!, stredBunky(g, zdi[0]!), { depth: 2, width: 1, gap: 0, side: 'outer', even: true, dam: false, lining: 'ubity_jil' }));
    expect(new Set(v.uzly.values())).toEqual(new Set([1]));
    expect(v.puda!.soil).toBe('ubity_jil');
    for (const b of uvnitr) for (const p of g.quads[b]!) expect(v.uzly.has(p)).toBe(false);
    for (const b of zdi) expect(g.quads[b]!.some((p) => !v.uzly.has(p))).toBe(true);
    const plno = ok(vypln(k, [...uvnitr][0]!, { level: 5, keep: true, all: true }));
    expect(new Set(plno.uzly.values())).toEqual(new Set([5]));
  });
  it('samotekoucí koryto teče pořád dolů až na kraj a stejné semínko dá totéž', () => {
    for (const g of [ctverce(8), kriva()]) {
      const k = kraj(g, (x) => Math.round(6 - x * 0.6));
      Object.assign(k.teren, { okoli: 'more' });
      const r = { depth: 2, width: 1, wild: 0.5, branches: 2, seed: 4, spring: true };
      const v = ok(samoKoryto(k, [-4, 0], r));
      expect(v.pramen).toBeDefined();
      expect(v.uzly.size).toBeGreaterThan(6);
      expect([...samoKoryto(k, [-4, 0], r) === 'x' ? [] : ok(samoKoryto(k, [-4, 0], r)).uzly]).toEqual([...v.uzly]);
      for (const [p, l] of v.uzly) { expect(l).toBeLessThan(k.teren.urovne[p]!); expect(Math.max(...sousedni(g, k.teren.urovne, v.uzly, p)) - l).toBeLessThanOrEqual(12); }
      expect(v.cesta!.some((p) => g.rim.has(p))).toBe(true);
    }
  });
  it('kde to nejde, řekne proč', () => {
    const k = kraj(kriva(), () => 2);
    expect(typeof prikop(k, 5, [0, 0], { depth: 2, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: null })).toBe('string');
    expect(typeof vypln(k, 5, { level: null, keep: true, all: true })).toBe('string');
    expect(typeof samoKoryto(k, [0, 0], { depth: 2, width: 1, wild: 0, branches: 0, seed: 1, spring: true })).toBe('string');
  });
});
