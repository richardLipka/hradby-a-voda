import { describe, expect, it } from 'vitest';
import { SEA_LEVEL } from '../src/sim/constants';
import { PREDVOLBY, vytvor } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { Krajina, nactiTeren, rovina, stredBunky, zapisTeren } from '../src/sit/krajina';
import { ObecModel } from '../src/sit/obecModel';
import { prstenec } from '../src/sit/opevneni';
import { Osada, prazdna } from '../src/sit/osada';
import { bunkyVObdelniku, cestaUzlu, koryto, nejblizsiBunka, prenes, sousedniUzly, UKAZKY_TERENU } from '../src/sit/tvarovani';
import { rules } from './helpers';

const sit = (name = 'Townscraper', velikost = 7) => vytvor({ ...PREDVOLBY[name], velikost });
const bez = (k: Krajina, sekund: number): void => { for (let i = 0; i < sekund * 30; i++) k.krok(); };
const uzamknout = (k: Krajina): void => expect(Math.abs(k.water.balanceError())).toBeLessThan(1e-6);

describe('terén a voda na křivé síti', () => {
  it('výběr plochy bere buňky v obdélníku, ať se táhne kterýmkoli směrem a kamera je jakkoli natočená', () => {
    const g = sit();
    const l = bunkyVObdelniku(g, [-3, -2], [4, 3], 0);
    expect(l.length).toBeGreaterThan(15);
    for (let b = 0; b < g.quads.length; b++) { const [x, z] = stredBunky(g, b); expect(l.includes(b)).toBe(x >= -3 && x <= 4 && z >= -2 && z <= 3); }
    expect(bunkyVObdelniku(g, [4, 3], [-3, -2], 0)).toEqual(l);
    expect(bunkyVObdelniku(g, [-3, -2], [4, 3], Math.PI / 2)).toEqual(l);
    expect(bunkyVObdelniku(g, [-3, -2], [4, 3], 0.6)).not.toEqual(l);
  });
  it.each(['Townscraper', 'Kruhové město', 'Velké 5–7úhelníky', 'Rozety'])('%s: jezero v kotlině stojí klidně a neztratí vodu', (name) => {
    const g = sit(name);
    const k = new Krajina(g, rules, { ...rovina(g), ...UKAZKY_TERENU['Jezero v kotlině']!(g) });
    k.obnovVodu();
    const v = k.water.volume();
    expect(v).toBeGreaterThan(5);
    bez(k, 6);
    expect(k.water.volume()).toBeCloseTo(v, 3);
    expect(k.water.awakeBlocks).toBe(0);
    uzamknout(k);
  });
  it('po okraj znamená až k místu, kudy by voda přetekla; vyšší přání se sníží a na svahu voda nestojí', () => {
    const g = sit();
    const t = { ...rovina(g), ...UKAZKY_TERENU['Jezero v kotlině']!(g) };
    const k = new Krajina(g, rules, t);
    const [b] = [...t.jezera.keys()] as [number];
    const okraj = k.okrajKotliny(b);
    const r = k.napust(b, null);
    if (typeof r === 'string') throw new Error(r);
    expect(r.hladina).toBeCloseTo(okraj - 0.02, 9);
    expect(k.napust(b, 7)).toMatchObject({ snizeno: true });
    const nizko = k.napust(b, 0.3);
    if (typeof nizko === 'string') throw new Error(nizko);
    expect(nizko.hladina).toBe(0.3);
    expect(nizko.objem).toBeLessThan(r.objem);
    expect(t.jezera.size).toBe(1);
    const kopec = new Krajina(g, rules, { ...rovina(g), ...UKAZKY_TERENU['Hora s jezírkem']!(g) });
    const svah = g.quads.findIndex((_, i) => kopec.prevyseni(i) >= 2 && Math.hypot(...stredBunky(g, i)) > 4);
    expect(kopec.zkusNapustit(svah, null)).toMatch(/nemá kde stát/);
    expect(k.vysus(b)).toBeGreaterThan(0);
    expect([k.water.volume(), t.jezera.size]).toEqual([0, 0]);
  });
  it('okolí: přes okraj voda odteče, nebo ji okraj udrží', () => {
    const g = sit();
    const objem = (okoli: 'odteka' | 'drzi' | 'more'): number => {
      const k = new Krajina(g, rules, { ...rovina(g), okoli, prameny: new Map([[nejblizsiBunka(g, 0, 0), 3]]) });
      bez(k, 20);
      uzamknout(k);
      return k.water.volume();
    };
    expect(objem('drzi')).toBeCloseTo(60, 4);
    expect(objem('odteka')).toBeLessThan(55);
    expect(objem('more')).toBeLessThan(55);
  });
  it('jezero po okraj nezatopí město, když se kolem postaví hradba', () => {
    const g = sit('Townscraper', 10);
    const t = { ...rovina(g), ...UKAZKY_TERENU['Jezero v kotlině']!(g) };
    const k = new Krajina(g, rules, t);
    k.obnovVodu();
    const v = k.water.volume();
    const os = new Osada(g, rules);
    os.vysky = t.urovne;
    const o = prazdna();
    for (const i of prstenec(g).hradba) postavHradbu(os, o, i, 'wall', { kind: 'kamen', thick: 1, high: 1 });
    const model = new ObecModel();
    model.ukaz(os, o);
    k.pouzij(t, model.dno);
    k.obnovVodu();
    expect(Math.abs(k.water.volume() - v)).toBeLessThan(v * 0.02);
  });
  it('tok předem ukáže, kudy řeka poteče', () => {
    const g = sit('Townscraper', 12);
    const k = new Krajina(g, rules, { ...rovina(g), ...UKAZKY_TERENU['Údolí s řekou']!(g) });
    const tok = k.tok();
    expect(tok.size).toBeLessThan(g.quads.length * 0.35);
    bez(k, 60);
    const mokre = g.quads.map((_, i) => i).filter((i) => k.mokro(i) > 0.4);
    expect(mokre.length).toBeGreaterThan(8);
    // Je to odhad z tvaru dna, na kraji hladiny smí jednu buňku minout.
    expect(mokre.filter((i) => !tok.has(i)).length).toBeLessThanOrEqual(1);
    expect(new Krajina(g, rules, rovina(g)).tok().size).toBe(0);
  });
  it('koryto klesá k nižšímu konci a voda jím odteče do moře', () => {
    const g = sit();
    const t = rovina(g);
    g.P.forEach(([x], i) => { t.urovne[i] = Math.round(3 - x / 2); });
    const kraj = (s: number): number => g.P.reduce((b, p, i) => (s * p[0] > s * g.P[b]![0] ? i : b), 0);
    const cesta = cestaUzlu(g, sousedniUzly(g), kraj(1), kraj(-1));
    koryto(g, t.urovne, cesta, 2, false);
    const dno = cesta.map((i) => t.urovne[i]!);
    expect(dno.every((n, i) => i === 0 || n >= dno[i - 1]!)).toBe(true);
    t.prameny.set(g.quads.findIndex((q) => q.includes(cesta[cesta.length - 4]!)), 1);
    const k = new Krajina(g, rules, t);
    bez(k, 40);
    expect(k.water.drained).toBeGreaterThan(20);
    uzamknout(k);
  });
  it.each(['Townscraper', 'Kruhové město', 'Rozety'])('%s: hradba dokola udrží vodu', (name) => {
    const g = sit(name, 8);
    const os = new Osada(g, rules);
    for (const thick of [0, 1]) {
      const o = prazdna();
      for (const i of prstenec(g).hradba) postavHradbu(os, o, i, 'wall', { kind: 'kamen', thick, high: 1 });
      const model = new ObecModel();
      model.ukaz(os, o);
      const k = new Krajina(g, rules, rovina(g));
      k.pouzij(k.teren, model.dno);
      const r = k.napust(nejblizsiBunka(g, 0, 0), 0.6);
      if (typeof r === 'string') throw new Error(r);
      expect(r.snizeno).toBe(false);
      const v = k.water.volume();
      bez(k, 5);
      expect(k.water.volume()).toBeCloseTo(v, 6);
    }
  });
  it('domy i hradby stojí na terénu, ne v něm ani nad ním', () => {
    const g = sit();
    const os = new Osada(g, rules);
    const t = { ...rovina(g), ...UKAZKY_TERENU['Hora s jezírkem']!(g) };
    os.vysky = t.urovne;
    const o = prazdna();
    const svah = g.quads.map((_, i) => i).filter((i) => { const l = g.quads[i]!.map((p) => t.urovne[p]!); return Math.max(...l) - Math.min(...l) === 2; });
    const [a, b] = [svah[0]!, svah[svah.length - 1]!];
    expect(os.postav(o, a, { style: 'mestska', material: 'kamen' })).toBeNull();
    expect(postavHradbu(os, o, b, 'tower', { size: 0 })).toBeNull();
    const model = new ObecModel();
    model.ukaz(os, o);
    for (const i of [a, b]) {
      const nejvys = Math.max(...g.quads[i]!.map((p) => t.urovne[p]! * 0.5));
      const top = Math.max(...model.dno.get(i)!.top);
      expect(top).toBeGreaterThan(nejvys + 0.5);
      expect(top).toBeLessThan(nejvys + 4);
    }
  });
  it('terén přežije uložení a přenos na jinou síť, poškozený zápis se vynechá', () => {
    const g = sit();
    const t = { ...rovina(g), ...UKAZKY_TERENU['Údolí s řekou']!(g), okoli: 'drzi' as const, vsak: true, dest: 0.001 };
    t.pudy.set(4, 'pisek');
    t.jezera.set(9, null);
    expect(nactiTeren(g, rules, JSON.parse(JSON.stringify(zapisTeren(t))))).toEqual(t);
    expect(zapisTeren(rovina(g))).toEqual({});
    expect(nactiTeren(g, rules, { urovne: 'x', pudy: { toString: [1], pisek: [1e9] }, prameny: [[-1, 2], 3], jezera: 5, okoli: 'constructor', dest: 'x' })).toEqual(rovina(g));
    const jina = vytvor({ ...PREDVOLBY['Kruhové město'], velikost: 7 });
    const p = prenes(g, t, jina);
    expect(p.urovne).toHaveLength(jina.P.length);
    expect(p.prameny.size).toBe(1);
    // Vysoké místo zůstane vysoko: průměrná výška se přenosem skoro nezmění.
    const prumer = (l: Int8Array): number => l.reduce((n, x) => n + x, 0) / l.length;
    expect(Math.abs(prumer(p.urovne) - prumer(t.urovne))).toBeLessThan(0.8);
    expect(SEA_LEVEL).toBeLessThan(0);
  });
});
