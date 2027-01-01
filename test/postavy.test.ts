import { afterEach, describe, expect, it } from 'vitest';
import { zapni, zrusKrivku } from '../src/render/krivka';
import { LEVEL_H } from '../src/sim/constants';
import { type Mrizka, vytvor } from '../src/sit/generator';
import { postavHradbu, prepni } from '../src/sit/hradby';
import { Krajina, rovina, stredBunky } from '../src/sit/krajina';
import { postavMost } from '../src/sit/mosty';
import { ObecModel } from '../src/sit/obecModel';
import { type Obec, Osada, prazdna } from '../src/sit/osada';
import { polozVec, skala, zasad } from '../src/sit/pokladani';
import { type Clovek, Postavy } from '../src/sit/postavy';
import { posun, Prochazka } from '../src/sit/prochazka';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { dvere } from '../src/sit/pokladani';
import { rules } from './helpers';

afterEach(zrusKrivku);
const ctverce = (velikost = 6): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost, uvolnit: 0 });
const kriva = (velikost = 6): Mrizka => vytvor({ velikost });
function mesto(g: Mrizka, f: (x: number, z: number) => number = () => 2): { os: Osada; o: Obec; k: Krajina; p: Postavy; hlasky: string[] } {
  const t = { ...rovina(g), okoli: 'drzi' as const };
  g.P.forEach(([x, z], i) => { t.urovne[i] = f(x, z); });
  const os = new Osada(g, rules);
  os.vysky = t.urovne;
  const k = new Krajina(g, rules, t);
  os.voda = k;
  const o = prazdna();
  const hlasky: string[] = [];
  return { os, o, k, hlasky, p: new Postavy(os, () => o, (h) => hlasky.push(h)) };
}
/** Nechá čas běžet, dokud člověk něco dělá; zkontroluje, že se nikam neteleportuje. */
function dojdi(p: Postavy, u: Clovek, vterin = 90): number {
  let t = 0;
  p.krok(0.05);
  for (; t < vterin && (u.cesta.length > 0 || u.job.type === 'move' || u.job.type === 'enter'); t += 0.05) {
    const [x, , z] = u.misto;
    p.krok(0.05);
    if (!u.doma) expect(Math.hypot(u.misto[0] - x, u.misto[2] - z)).toBeLessThan(0.35);
    expect(u.misto.every(Number.isFinite)).toBe(true);
  }
  return t;
}
const dum = { style: 'mestska', material: 'kamen' };

describe('dělníci na síti', () => {
  it('na síti ze čtverců jde stejně dlouhou cestou jako ve hře a obejde dům', () => {
    const g = ctverce();
    const { os, o, p } = mesto(g);
    for (let z = -2; z <= 2; z++) os.postav(o, nejblizsiBunka(g, 0.5, z + 0.5), dum);
    p.zapomen();
    const od = nejblizsiBunka(g, -1.5, 0.5);
    const kam = nejblizsiBunka(g, 2.5, 0.5);
    const cesta = p.hledej(od, (n) => n === kam)!;
    // Tři řady nahoru nebo dolů, přes roh a zpátky.
    expect(cesta.length).toBeGreaterThanOrEqual(6);
    for (const n of cesta) expect(o.domy.has(n)).toBe(false);
    const u = p.privest([-1.5, 0.5])!;
    expect(u.b).toBe(od);
    expect(p.jit(u, kam, false)).toBe(true);
    dojdi(p, u);
    expect(u.b).toBe(kam);
    expect(Math.hypot(u.misto[0] - 2.5, u.misto[2] - 0.5)).toBeLessThan(0.02);
    expect(u.misto[1]).toBeCloseTo(2 * LEVEL_H, 5);
  });
  it('na křivé síti dojde kamkoli, i přes nepravidelné uzly, a drží se země', () => {
    const g = kriva(7);
    const { p, k, hlasky } = mesto(g, (x) => (x > 2 ? 4 : x > 1 ? 3 : 2));
    const u = p.privest([-5, -5])!;
    for (const [x, z] of [[5, 5], [-4, 4], [0, 0], [4, -4]] as const) {
      const b = nejblizsiBunka(g, x, z);
      expect(p.jit(u, b, false)).toBe(true);
      dojdi(p, u);
      expect(u.b).toBe(b);
      const [a, c] = stredBunky(g, b);
      expect(Math.hypot(u.misto[0] - a, u.misto[2] - c)).toBeLessThan(0.02);
      expect(Math.abs(u.misto[1] - k.vyskaMista(a, c))).toBeLessThan(0.12);
    }
    expect(hlasky).toEqual([]);
  });
  it('zavřenou bránou neprojde, otevřenou ano; na ochoz vede schodiště a každý tam má své místo', () => {
    const g = ctverce();
    const { os, o, p, hlasky } = mesto(g);
    for (let x = -6; x < 6; x++) postavHradbu(os, o, nejblizsiBunka(g, x + 0.5, 0.5), 'wall', { kind: 'kamen', thick: 1, high: 1 });
    const brana = nejblizsiBunka(g, 0.5, 0.5);
    expect(postavHradbu(os, o, brana, 'gate', { kind: 'kamen', size: 1 })).toBeNull();
    if (o.hradby.get(brana)!.s.open) prepni(o, brana);
    p.zapomen();
    const u = p.privest([0.5, 3.5])!;
    const venku = nejblizsiBunka(g, 0.5, -2.5);
    expect(p.jit(u, venku, false)).toBe(false);
    expect(hlasky).toEqual(['Tam se nedá dojít.']);
    prepni(o, brana);
    p.zapomen();
    expect(p.jit(u, venku, false)).toBe(true);
    dojdi(p, u);
    expect(u.b).toBe(venku);
    // Bez schodů a věže se na ochoz nedá.
    const zed = nejblizsiBunka(g, 3.5, 0.5);
    expect(p.jit(u, zed, true)).toBe(false);
    const schody = nejblizsiBunka(g, -3.5, 0.5);
    expect(polozVec(os, o, { b: schody, u: 0.5, v: 0.95 }, 'schody_hradba_kamen', 0, false).proc).toBeNull();
    p.zapomen();
    expect(p.jit(u, nejblizsiBunka(g, -1.5, 0.5), true)).toBe(true);
    dojdi(p, u);
    expect(u.up).toBe(true);
    expect(u.misto[1]).toBeGreaterThan(2 * LEVEL_H + 0.5);
    const v = p.privest([-3.5, 3.5])!;
    expect(p.jit(v, u.b, true)).toBe(true);
    dojdi(p, v);
    for (let i = 0; i < 60; i++) p.krok(0.05);
    expect(v.up).toBe(true);
    expect(Math.hypot(v.misto[0] - u.misto[0], v.misto[2] - u.misto[2])).toBeGreaterThan(0.2);
    // Když hradba zmizí, stojí zase na zemi.
    const kde = u.b;
    o.hradby.clear(); o.veci.clear();
    p.zapomen();
    p.krok(0.05);
    expect([u.up, u.b]).toEqual([false, kde]);
    expect(u.misto[1]).toBeCloseTo(2 * LEVEL_H, 5);
  });
  it('do domu vejde dveřmi, bydlí v něm a zase vyjde', () => {
    for (const g of [ctverce(), kriva()]) {
      const { os, o, p } = mesto(g);
      const b = nejblizsiBunka(g, 0, 0);
      for (let i = 0; i < 2; i++) os.postav(o, b, dum);
      p.zapomen();
      const u = p.privest([4, 4])!;
      expect(p.vejit(u, b)).toBe(true);
      dojdi(p, u);
      expect(u.doma?.b).toBe(b);
      expect(p.zapis()).toEqual([{ b, doma: 1 }]);
      for (let i = 0; i < 400; i++) p.krok(0.1);
      expect(u.doma?.b).toBe(b);
      expect(p.vyjit(u)).toBe(true);
      dojdi(p, u);
      expect(u.doma).toBeUndefined();
      expect(o.domy.has(u.b)).toBe(false);
      // Postavený dům člověka na zemi odsune, zbouraný ho pustí ven.
      const kde = u.b;
      os.postav(o, kde, { style: 'vesnicka', material: 'drevo' });
      p.zapomen();
      p.krok(0.05);
      expect(u.b).not.toBe(kde);
    }
  });
  it('přes údolí přejde po mostě a pod ním projde po zemi', () => {
    const g = ctverce();
    const { os, o, p } = mesto(g, (x) => (Math.abs(x) < 1.6 ? -2 : 3));
    const u = p.privest([-3.5, 0.5])!;
    const druhy = nejblizsiBunka(g, 3.5, 0.5);
    expect(p.jit(u, druhy, false)).toBe(false);
    const kind = Object.keys(rules.spans).find((k) => rules.spans[k]!.material !== 'wood')!;
    expect(postavMost(os, o, kind, nejblizsiBunka(g, -2.5, 0.5), nejblizsiBunka(g, 2.5, 0.5), null)).toBeNull();
    p.zapomen();
    expect(p.jit(u, druhy, false)).toBe(true);
    let nejniz = Infinity;
    for (let i = 0; i < 400 && u.job.type === 'move'; i++) { p.krok(0.05); nejniz = Math.min(nejniz, u.misto[1]); }
    expect(u.b).toBe(druhy);
    expect(nejniz).toBeGreaterThan(3 * LEVEL_H - 0.15);
  });
  it('pokácí strom, vytěží skálu a pokračuje vedlejší; uložení si lidi pamatuje', () => {
    const g = kriva();
    const { os, o, p } = mesto(g);
    const [a, b] = [nejblizsiBunka(g, 0, 0), nejblizsiBunka(g, 2, 1)];
    const species = Object.keys(rules.trees).find((k) => rules.trees[k]!.wood[2]! > 0)!;
    for (const c of [a, b]) expect(zasad(os, o, c, { species: [species], size: 2, state: 'alive', forest: false, water: false, shrink: 0 })).toBeNull();
    const kamen = nejblizsiBunka(g, -3, -3);
    expect(skala(os, o, kamen)).toBeNull();
    p.zapomen();
    const u = p.privest([-2, 2])!;
    expect(p.tezit(u, a)).toBe(true);
    for (let i = 0; i < 600; i++) p.krok(0.05);
    expect([a, b].map((c) => o.stromy.get(c)![0]!.state)).toEqual(['stump', 'stump']);
    expect(o.natezeno.wood).toBeGreaterThan(0);
    expect(p.tezit(u, kamen)).toBe(true);
    for (let i = 0; i < 400; i++) p.krok(0.05);
    expect(o.natezeno.stone).toBeGreaterThan(3);
    expect(o.skaly.get(kamen)).toBe(60 - o.natezeno.stone!);
    const q = new Postavy(os, () => o);
    q.nacti(JSON.parse(JSON.stringify(p.zapis())));
    expect(q.zapis()).toEqual(p.zapis());
    q.nacti([null, { b: -1 }, { b: 1e6 }, { b: 'x' }, { b: a, kind: 'drak', up: 1 }]);
    expect(q.zapis()).toEqual([{ b: a }]);
    // Krok zpět vrátí i lidi.
    const kopie = p.kopie();
    p.privest([1, 1]);
    p.vrat(kopie, false);
    expect(p.lide).toHaveLength(1);
  });
});

describe('procházka po síti', () => {
  it('chodec jde po zemi, zastaví se o zeď a přeletí ji', () => {
    zapni();
    const g = ctverce();
    const { os, o, k } = mesto(g);
    for (let x = -6; x < 6; x++) postavHradbu(os, o, nejblizsiBunka(g, x + 0.5, 0.5), 'wall', { kind: 'kamen', thick: 1, high: 1 });
    const model = new ObecModel();
    model.ukaz(os, o);
    const p = new Prochazka(() => ({ osada: os, obec: o, krajina: k, dlazba: new Map(), pevne: () => model.pevne() }));
    const [x0, z0] = posun(k);
    const vpred = { ahead: 1, aside: 0, rise: 0, jump: false, fast: false };
    // Dívá se na sever, hradba stojí před ním.
    p.chodec.place(-2.5 - x0, 3.5 - z0, 0);
    expect(p.chodec.pos.y).toBeCloseTo(2 * LEVEL_H, 2);
    expect(p.bunka(-2.5 - x0, 3.5 - z0)).toBe(nejblizsiBunka(g, -2.5, 3.5));
    for (let i = 0; i < 120; i++) p.chodec.update(1 / 30, vpred);
    const z = p.chodec.pos.z + z0;
    expect(z).toBeGreaterThan(0.6);
    expect(z).toBeLessThan(1.4);
    expect(p.chodec.pos.y).toBeCloseTo(2 * LEVEL_H, 2);
    // Létáním se přes ni dostane.
    p.chodec.setFlying(true);
    for (let i = 0; i < 60; i++) p.chodec.update(1 / 30, { ...vpred, ahead: 0, rise: 1 });
    for (let i = 0; i < 30; i++) p.chodec.update(1 / 30, vpred);
    expect(p.chodec.pos.z + z0).toBeLessThan(0);
  });
  it('po schodech vyjde na ochoz', () => {
    zapni();
    const g = ctverce();
    const { os, o, k } = mesto(g);
    for (let x = -6; x < 6; x++) postavHradbu(os, o, nejblizsiBunka(g, x + 0.5, 0.5), 'wall', { kind: 'kamen', thick: 1, high: 1 });
    expect(polozVec(os, o, { b: nejblizsiBunka(g, 0.5, 0.5), u: 0.5, v: 0.95 }, 'schody_hradba_kamen', 0, false).proc).toBeNull();
    const model = new ObecModel();
    model.ukaz(os, o);
    const p = new Prochazka(() => ({ osada: os, obec: o, krajina: k, dlazba: new Map(), pevne: () => model.pevne() }));
    const [x0, z0] = posun(k);
    // Schodiště vede těsně podél zdi a stoupá od východu na západ.
    p.chodec.place(2.2 - x0, 0.8 - z0, Math.PI / 2);
    expect(p.chodec.pos.y).toBeCloseTo(2 * LEVEL_H, 2);
    let nejvys = 0;
    for (let i = 0; i < 150; i++) { p.chodec.update(1 / 30, { ahead: 1, aside: 0, rise: 0, jump: false, fast: false }); nejvys = Math.max(nejvys, p.chodec.pos.y); }
    expect(nejvys).toBeGreaterThan(2 * LEVEL_H + 0.9);
  });
  it('na křivé síti stojí přesně na nakreslené zemi a na nábřeží', () => {
    const g = kriva();
    const { os, o, k } = mesto(g, (x) => Math.round(x / 2) + 3);
    const b = nejblizsiBunka(g, 0, 0);
    const p = new Prochazka(() => ({ osada: os, obec: o, krajina: k, dlazba: new Map([[b, { h: 1.7 }]]), pevne: () => new Float32Array() }));
    const [x0, z0] = posun(k);
    for (const [x, z] of [[3, 3], [-3, 2], [2, -4]] as const) expect(Math.abs(p.zem(x - x0, z - z0) - k.vyskaMista(x, z))).toBeLessThan(0.05);
    const [x, z] = stredBunky(g, b);
    p.chodec.place(x - x0, z - z0, 0);
    expect(p.chodec.pos.y).toBeCloseTo(1.7, 5);
  });
});

describe('střechy a rozmístění na síti', () => {
  const terasa = { style: 'poustni_vesnice', material: 'kamen', shape: 'terrace' as const };
  for (const [jmeno, sit] of [['čtverce', ctverce], ['křivá', kriva]] as const) {
    it(`${jmeno}: domem vyjde na plochou střechu, stojí přesně na ní a zase sejde`, () => {
      const g = sit();
      const { os, o, p, hlasky } = mesto(g);
      const a = nejblizsiBunka(g, 0.4, 0.4);
      const dva = [a, g.sousedi[a]!.find((n) => n >= 0)!];
      for (const b of [...dva, ...dva]) expect(os.postav(o, b, terasa)).toBeNull();
      p.zapomen();
      const d = p.dum(a)!;
      expect(d.strecha.size).toBe(2);
      const u = p.privest([4, 4], 'archer')!;
      expect(p.jit(u, dva[1]!, 2)).toBe(true);
      let schody = 0;
      for (let t = 0; t < 40; t += 0.05) { p.krok(0.05); if (u.doma) schody++; }
      expect(schody).toBeGreaterThan(20);
      expect([u.b, u.strecha, u.up, u.doma]).toEqual([dva[1], true, true, undefined]);
      expect(u.misto[1]).toBeCloseTo(d.strecha.get(u.b)!.h);
      expect(p.jit(u, a, 2)).toBe(true);
      for (let t = 0; t < 8; t += 0.05) { p.krok(0.05); expect(u.doma).toBeUndefined(); }
      expect(u.b).toBe(a);
      const zem = nejblizsiBunka(g, 4, 4);
      expect(p.jit(u, zem, false)).toBe(true);
      dojdi(p, u);
      expect([u.b, u.up, u.strecha]).toEqual([zem, false, undefined]);
      expect(hlasky).toEqual([]);
    });
    it(`${jmeno}: na buňku se jich vejde devět, nikdo se nepřekrývá a uložení si je pamatuje`, () => {
      const g = sit();
      const { os, o, p, hlasky } = mesto(g);
      const a = nejblizsiBunka(g, 0.4, 0.4);
      for (let i = 0; i < 2; i++) expect(os.postav(o, a, terasa)).toBeNull();
      p.zapomen();
      const zem = nejblizsiBunka(g, 3, 3);
      for (let i = 0; i < 10; i++) { p.postav('archer', { b: a, patro: 2 }); p.postav('worker', { b: zem, patro: 0 }); }
      expect(p.lide.filter((u) => u.strecha)).toHaveLength(9);
      expect(p.lide.filter((u) => u.b === zem)).toHaveLength(9);
      expect(hlasky).toEqual(['Tady už není místo.']);
      for (let t = 0; t < 3; t += 0.1) p.krok(0.1);
      const mista = p.lide.map((u) => u.misto);
      expect(Math.min(...mista.flatMap((x, i) => mista.slice(i + 1).map((y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]))))).toBeGreaterThan(0.12);
      const z = p.zapis();
      p.nacti(z);
      expect(p.zapis()).toEqual(z);
      // Po zboření domu spadnou na zem.
      o.domy.clear();
      p.zapomen();
      p.krok(0.1);
      expect(p.lide.every((u) => !u.up && !u.strecha)).toBe(true);
    });
  }
  it('na věži stojí nahoře na plošině, i po kroku zpět a po přestavbě okolí', () => {
    const g = kriva();
    const { os, o, p } = mesto(g);
    const b = nejblizsiBunka(g, 0.4, 0.4);
    expect(postavHradbu(os, o, b, 'tower', { kind: 'kamen', high: 1 } as never)).toBeNull();
    p.zapomen();
    const u = p.postav('archer', { b, patro: 1 })!;
    const vyska = u.misto[1];
    expect(vyska).toBeGreaterThan(2);
    p.vrat(p.kopie(), true);
    p.zapomen();
    for (let t = 0; t < 3; t += 0.1) p.krok(0.1);
    expect(p.lide[0]!.misto[1]).toBeCloseTo(vyska);
  });
  it('na balkon, do lodžie nebo arkády se postaví klikem a zůstane tam; lučištník netěží', () => {
    const g = kriva();
    const { os, o, p, hlasky } = mesto(g);
    const a = nejblizsiBunka(g, 0.4, 0.4);
    for (let i = 0; i < 2; i++) for (const b of [a, g.sousedi[a]!.find((n) => n >= 0)!]) expect(os.postav(o, b, dum)).toBeNull();
    const e = g.sousedi[a]!.findIndex((n) => !o.domy.has(n));
    expect(dvere(os, o, { b: a, e, k: 1 }, 'dvere').proc).toBeNull();
    p.zapomen();
    const d = p.dum(a)!;
    const i = d.mista.findIndex((m) => m.kind === 'balkon');
    expect(i).toBeGreaterThanOrEqual(0);
    const [x, y, z] = d.mista[i]!.at;
    const kam = p.kamV(a, [x, z], y + 0.1)!;
    expect(kam).toEqual({ b: a, patro: 1, spot: i });
    const u = p.postav('archer', kam)!;
    for (let t = 0; t < 90; t += 0.1) p.krok(0.1);
    expect(u.misto).toEqual(d.mista[i]!.at);
    expect(p.postav('archer', kam)).toBeNull();
    const zapsano = p.zapis();
    p.nacti(zapsano);
    expect(p.lide[0]!.doma).toMatchObject({ spot: i, drzi: true });
    const strom = nejblizsiBunka(g, 3, 3);
    expect(skala(os, o, strom)).toBeNull();
    expect(p.tezit(p.lide[0]!, strom)).toBe(false);
    expect(hlasky.at(-1)).toMatch(/netěží/);
    // Pěšky na stejné místo dojde i dělník, když je volné.
    p.propust([p.lide[0]!]);
    const w = p.privest([4, 4])!;
    expect(p.vejit(w, a, i)).toBe(true);
    dojdi(p, w);
    expect(w.doma).toMatchObject({ spot: i, drzi: true });
  });
});
