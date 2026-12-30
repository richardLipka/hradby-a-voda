import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { zapni, zrusKrivku } from '../src/render/krivka';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { DIRS, LEVEL_H } from '../src/sim/constants';
import { bankTower } from '../src/sim/walls';
import { DEFAULT_MOSAIC } from '../src/sim/mosaic';
import { Brehy } from '../src/sit/brehy';
import { type Mrizka, vytvor } from '../src/sit/generator';
import { MAPKA } from '../src/sit/mapka';
import { postavHradbu } from '../src/sit/hradby';
import { Krajina, rovina, stredBunky, type Teren } from '../src/sit/krajina';
import { padaciDil, postavMost, prepniMost, smazZMostu, vezNaMost, zamkyMostu } from '../src/sit/mosty';
import { ObecModel } from '../src/sit/obecModel';
import { type Obec, Osada, prazdna, zapis } from '../src/sit/osada';
import { blokProc, dlazby, dvere, dvereProc, nahledVeci, osej, polozPlot, polozVec, propustek, skala, smazBunku, smazVec, uklidVybaveni, vecU, vybav, vyrizni, zasad } from '../src/sit/pokladani';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { hrana } from '../src/sit/vrstvy';
import { rules } from './helpers';

afterEach(zrusKrivku);
const ctverce = (velikost = 7): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost, uvolnit: 0 });
const kriva = (velikost = 7): Mrizka => vytvor({ velikost });
/** Osada s krajinou, jejíž uzly mají výšku podle f. */
function kraj(g: Mrizka, f: (x: number, z: number) => number = () => 2, zmen: (t: Teren) => void = () => {}): { os: Osada; o: Obec; t: Teren; k: Krajina } {
  const t = { ...rovina(g), okoli: 'drzi' as const };
  g.P.forEach(([x, z], i) => { t.urovne[i] = f(x, z); });
  zmen(t);
  const os = new Osada(g, rules);
  os.vysky = t.urovne;
  const k = new Krajina(g, rules, t);
  k.obnovVodu();
  os.voda = k;
  return { os, o: prazdna(), t, k };
}
const znovu = (os: Osada, o: Obec): Obec => os.nacti(JSON.parse(JSON.stringify(zapis(o))));
const udoli = (x: number): number => (Math.abs(x) < 1.6 ? -2 : 3);
const vesnice = { style: 'vesnicka', material: 'drevo' };
const uprostred = (b: number) => ({ b, u: 0.5, v: 0.5 });
function nakresli(os: Osada, o: Obec): ObecModel {
  zapni();
  const m = new ObecModel();
  m.ukaz(os, o);
  m.group.traverse((c) => { const g = (c as THREE.Mesh).geometry; if (g) for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true); });
  return m;
}

describe('mosty na síti', () => {
  it('most přes údolí drží na březích, má věž i padací díl, přežije uložení a zbourá se', () => {
    for (const g of [ctverce(), kriva()]) {
      const { os, o, t } = kraj(g, udoli);
      const kind = Object.keys(rules.spans).find((k) => rules.spans[k]!.material !== 'wood')!;
      let hotovo: string | null = 'x';
      for (const z of [0, 1, -1, 2, -2]) { hotovo = postavMost(os, o, kind, nejblizsiBunka(g, -2.5, z), nejblizsiBunka(g, 2.5, z), null); if (hotovo === null) break; }
      expect(hotovo).toBeNull();
      const [most] = [...o.mosty.values()];
      expect(most!.bunky.length).toBeGreaterThanOrEqual(3);
      expect(znovu(os, o)).toEqual(o);
      const stred = most!.bunky[Math.floor(most!.bunky.length / 2)]!.b;
      expect(prepniMost(os, o, stred)).toBe(false);
      expect(padaciDil(os, o, stred)).toBeNull();
      const pred = [...o.mosty.values()][0]!.v.open;
      expect(prepniMost(os, o, stred)).toBeNull();
      expect([...o.mosty.values()][0]!.v.open).toBe(!pred);
      expect(znovu(os, o)).toEqual(o);
      nakresli(os, o);
      // Břeh pod koncem mostu se nesmí hnout, údolí pod ním ano.
      const zamky = zamkyMostu(os, o, t.urovne);
      expect([...zamky.values()].some(([lo, hi]) => lo === hi && lo === 3)).toBe(true);
      for (const [lo, hi] of zamky.values()) if (hi !== lo) expect(hi * LEVEL_H).toBeLessThanOrEqual(3 * LEVEL_H + 0.02);
      expect(smazZMostu(os, o, stred)).toBeNull();
      expect(o.mosty.size).toBe(0);
    }
  });
  it('mostní věž se postaví, kliknutím přepne bránu a smaže se dřív než most', () => {
    const g = ctverce();
    const { os, o } = kraj(g, udoli);
    const kind = Object.keys(rules.spans).find((k) => rules.spans[k]!.material !== 'wood')!;
    expect(postavMost(os, o, kind, nejblizsiBunka(g, -2.5, 0.5), nejblizsiBunka(g, 2.5, 0.5), null)).toBeNull();
    const b = [...o.mosty.values()][0]!.bunky[0]!.b;
    expect(vezNaMost(os, o, b, 0, null)).toBeNull();
    expect([...o.mosty.values()][0]!.v.towers).toHaveLength(1);
    const open = [...o.mosty.values()][0]!.v.towers[0]!.open;
    expect(vezNaMost(os, o, b, 0, null)).toBeNull();
    expect([...o.mosty.values()][0]!.v.towers[0]!.open).toBe(!open);
    expect(smazBunku(os, o, b, false, true)).toBeNull();
    expect([...o.mosty.values()][0]!.v.towers).toHaveLength(0);
  });
  it('hradba z břehu naváže na mostní věž zboku i na síti', () => {
    const g = ctverce();
    const { os, o } = kraj(g, (x) => (Math.abs(x) < 1.6 ? 0 : 3));
    expect(postavMost(os, o, 'kamenny', nejblizsiBunka(g, -2.5, 0.5), nejblizsiBunka(g, 2.5, 0.5), null)).toBeNull();
    const vez = [...o.mosty.values()][0]!.bunky[0]!.b;
    const [x, z] = stredBunky(g, vez);
    const zed = nejblizsiBunka(g, x, z - 1);
    expect(postavHradbu(os, o, zed, 'wall', { kind: 'kamen', thick: 1, high: 1 })).toBeNull();
    /** Navazuje hradba na věž a dá se do ní z ochozu vejít? */
    const navazuje = (): boolean => {
      const m = os.mapka([zed])!;
      const w = os.nahraj(m, o, true);
      const [t, T] = [m.pole[0]!, MAPKA * MAPKA];
      let vejde = false;
      w.steps(t + T, 0.3, (n) => { if (n >= T && m.bunka[n - T] === vez) vejde = true; });
      expect(DIRS.some((_, d) => bankTower(w, t % MAPKA, Math.floor(t / MAPKA), d) !== null)).toBe(vejde);
      return vejde;
    };
    expect(navazuje()).toBe(false);
    expect(vezNaMost(os, o, vez, 0, null)).toBeNull();
    expect(navazuje()).toBe(true);
    nakresli(os, o);
  });
  it('propustek patří do hradby a voda jím proteče', () => {
    const g = ctverce();
    const { os, o } = kraj(g);
    const b = nejblizsiBunka(g, 0.5, 0.5);
    expect(propustek(os, o, b)).toMatch(/hradby/);
    expect(postavHradbu(os, o, b, 'wall', { kind: 'kamen', thick: 1, high: 1 })).toBeNull();
    expect(propustek(os, o, b)).toBeNull();
    expect(znovu(os, o).hradby.get(b)!.s.culvert).toBe(true);
    const m = nakresli(os, o);
    expect(m.dno.get(b)!.pipe?.some((x) => x > 0)).toBe(true);
  });
  it('vodní brána se vejde a uloží', () => {
    const g = ctverce();
    const { os, o } = kraj(g);
    for (let x = -3; x <= 3; x++) postavHradbu(os, o, nejblizsiBunka(g, x + 0.5, 0.5), 'wall', { kind: 'kamen', thick: 1, high: 1 });
    expect(postavHradbu(os, o, nejblizsiBunka(g, 0.5, 0.5), 'gate', { kind: 'kamen', size: 3 })).toBeNull();
    expect(znovu(os, o)).toEqual(o);
    nakresli(os, o);
  });
});

describe('vybavení a rostliny na síti', () => {
  it('věc se položí, dalším kliknutím otočí, uloží a smaže', () => {
    for (const g of [ctverce(5), kriva(5)]) {
      const { os, o } = kraj(g);
      const b = nejblizsiBunka(g, 0.4, 0.4);
      const kind = Object.keys(rules.clutter.items).find((k) => { const r = rules.clutter.items[k]!; return r.place === 'center' && !r.joins && !r.water && !r.climb && r.edge === undefined && !r.rampart && !r.cut && nahledVeci(os, o, uprostred(b), k, 0).proc === null; })!;
      const r = polozVec(os, o, uprostred(b), kind, 1, true);
      expect(r).toMatchObject({ proc: null, klic: b * SLOTS + CENTER + 1 });
      expect(o.veci.get(r.klic)).toBe(kind);
      const q = polozVec(os, o, uprostred(b), kind, 1, true, r.klic);
      expect(q.turn).toBe(2);
      expect([...o.veci]).toEqual([[b * SLOTS + CENTER + 2, kind]]);
      expect(znovu(os, o)).toEqual(o);
      nakresli(os, o);
      expect(smazVec(os, o, b, vecU(os, o, uprostred(b))!)).toBeNull();
      expect(o.veci.size).toBe(0);
    }
  });
  it('lavička u strany zůstane u strany, na kterou se kliklo, i vedle otočené buňky', () => {
    const g = kriva(6);
    const { os, o } = kraj(g);
    const kind = Object.keys(rules.clutter.items).find((k) => { const r = rules.clutter.items[k]!; return r.place === 'side' && !r.water && r.edge === undefined && !r.rampart && !r.climb; })!;
    let n = 0;
    g.quads.forEach((_, b) => {
      if (b % 3) return;
      // Bod těsně u hrany 1 (vpravo) musí skončit na straně 0 v pořadí SIDES.
      const r = polozVec(os, o, { b, u: 0.93, v: 0.5 }, kind, 0, false);
      if (r.proc === null) { n++; expect(r.klic).toBe(b * SLOTS); }
    });
    expect(n).toBeGreaterThan(5);
    expect(znovu(os, o)).toEqual(o);
  });
  it('plot leží na hraně jednou, ať se na něj ukazuje z které strany chce; pole a stromy se zasadí a uklidí', () => {
    const g = kriva(6);
    const { os, o } = kraj(g);
    const plot = Object.keys(rules.clutter.items).find((k) => rules.clutter.items[k]!.place === 'edge')!;
    const b = nejblizsiBunka(g, 0, 0);
    expect(polozPlot(os, o, [[b, 0]], plot)).toBeNull();
    const n = os.prejdi({ b, r: 0 }, 0)!;
    expect(hrana(os, n.b, (2 + n.r) % 4)).toBe([...o.ploty.keys()][0]);
    const pole = g.sousedi[b]!.filter((j) => j >= 0);
    expect(osej(os, o, pole, Object.keys(rules.clutter.crops)[0]!)).toBeNull();
    expect(o.pole.size).toBe(pole.length);
    const daleko = nejblizsiBunka(g, 5, 5);
    const sazeni = { species: [Object.keys(rules.trees)[0]!], size: 2, state: 'alive' as const, forest: false, water: false, shrink: 0.3 };
    expect(zasad(os, o, daleko, sazeni)).toBeNull();
    expect(zasad(os, o, pole[0]!, sazeni)).toMatch(/poli/);
    const kamen = nejblizsiBunka(g, -5, 5);
    expect(skala(os, o, kamen)).toBeNull();
    expect(znovu(os, o)).toEqual(o);
    nakresli(os, o);
    expect(uklidVybaveni(os, o, [b, ...pole])).toBeNull();
    expect(o.ploty.size + o.pole.size).toBe(0);
    expect(smazBunku(os, o, daleko, false, false)).toBeNull();
    expect(smazBunku(os, o, kamen, false, false)).toBeNull();
    expect(o.stromy.size + o.skaly.size).toBe(0);
  });
  it('náhodné vybavení se vejde jen do vybrané oblasti a nakreslí se', () => {
    const g = kriva(7);
    const { os, o } = kraj(g);
    for (const [x, z] of [[-2, -2], [-1, -2], [2, 1], [2, 2]]) os.postav(o, nejblizsiBunka(g, x!, z!), vesnice);
    const l = g.quads.flatMap((_, b) => (Math.hypot(...stredBunky(g, b)) < 4 ? [b] : []));
    const text = vybav(os, o, l, { groups: [...new Set(Object.values(rules.clutter.items).map((r) => r.group))], density: 1, land: null });
    expect(text).toMatch(/Přibylo/);
    for (const k of o.veci.keys()) expect(l).toContain(Math.floor(k / SLOTS));
    expect(znovu(os, o)).toEqual(o);
    nakresli(os, o);
  });
});

describe('dlažba, nábřeží a domy u vody', () => {
  const jezero = (g: Mrizka) => kraj(g, (x) => (x > 0.4 ? -2 : 2), (t) => { t.jezera.set(nejblizsiBunka(g, 4, 0), 1.2 * LEVEL_H); });
  it('dlažba u jezera se zvedne na nábřeží, jde i dál do vody a mozaika si pamatuje vzor', () => {
    for (const g of [ctverce(), kriva()]) {
      const { os, o, k } = jezero(g);
      const kind = Object.keys(rules.roads).find((r) => rules.roads[r]!.quay && rules.roads[r]!.look !== 'mosaic')!;
      const l = g.quads.flatMap((_, b) => { const [x, z] = stredBunky(g, b); return x > -1.5 && x < 2.2 && Math.abs(z) < 1.6 ? [b] : []; });
      expect(os.vydlazdi(o, l, kind, { mosaic: DEFAULT_MOSAIC, quay: 'auto', quayLevel: null })).toBeNull();
      const u = [...o.nabrezi];
      expect(u.length).toBeGreaterThan(3);
      for (const [, h] of u) expect(h).toBe(2);
      expect(dlazby(os, o).size).toBeGreaterThanOrEqual(u.length);
      expect(znovu(os, o)).toEqual(o);
      const m = nakresli(os, o);
      const objem = k.water.volume();
      k.pouzij(k.teren, m.dno);
      // Voda pod dlažbou se odsune vedle, nezmizí.
      expect(k.water.volume()).toBeCloseTo(objem, 3);
      for (const [b] of u) expect(k.mokro(b)).toBe(0);
      const mozaika = { ...DEFAULT_MOSAIC, seed: 77 };
      expect(os.vydlazdi(o, [l[0]!], 'mozaika', { mosaic: mozaika, quay: 'off', quayLevel: null })).toBeNull();
      expect(o.mozaiky.get(l[0]!)).toMatchObject({ seed: 77 });
      expect(znovu(os, o).mozaiky.get(l[0]!)).toMatchObject({ seed: 77 });
      expect(smazBunku(os, o, u[0]![0], false, false)).toBeNull();
      expect(o.nabrezi.has(u[0]![0])).toBe(false);
    }
  });
  it('vesnický mlýn u potoka dostane kolo a uloží si ho', () => {
    const g = ctverce(8);
    // Koryto klesá k jihu a u okraje vytéká pryč.
    const { os, o, k } = kraj(g, (x, z) => 6 - Math.floor((z + 8) / 2) + (Math.abs(x) < 1.2 ? -2 : 0), (t) => { t.okoli = 'odteka'; t.prameny.set(nejblizsiBunka(g, 0.5, -6.5), 2); });
    for (let z = 0; z < 3; z++) expect(os.postav(o, nejblizsiBunka(g, 1.5, z + 0.5), { ...vesnice, craft: 'vodni_mlyn' })).toBeNull();
    const m = nakresli(os, o);
    k.pouzij(k.teren, m.dno);
    for (let i = 0; i < 900; i++) k.krok();
    const brehy = new Brehy(os);
    let ted = o;
    for (let i = 0; i < 8; i++) ted = brehy.obejdi(ted, 1000) ?? ted;
    const kola = [...ted.domy.values()].flatMap((h) => h.shore ?? []).filter((e) => e.kind === 'kolo');
    expect(kola).toHaveLength(1);
    expect(kola[0]!.d).toBe(2);
    expect(znovu(os, ted).nahony).toEqual(ted.nahony);
    expect([...znovu(os, ted).domy.values()].flatMap((h) => h.shore ?? [])).toEqual([...ted.domy.values()].flatMap((h) => h.shore ?? []));
    m.ukaz(os, ted);
    expect(m.group.children.some((c) => c.children.some((x) => x.children[0] instanceof THREE.Mesh))).toBe(true);
  });
});

describe('ruční dveře a lodžie na síti', () => {
  it('dveře jsou na zdi, na kterou se kliklo, a volba podle domu je zase vezme', () => {
    const g = kriva(6);
    const { os, o } = kraj(g);
    const b = nejblizsiBunka(g, 0, 0);
    for (let i = 0; i < 3; i++) expect(os.postav(o, b, { style: 'mestska', material: 'kamen' })).toBeNull();
    for (let e = 0; e < 4; e++) {
      const z = { b, e, k: 0 };
      expect(dvereProc(os, o, z)).toBeNull();
      expect(dvere(os, o, z, 'dvirka').proc).toBeNull();
      expect(o.domy.get(b)!.doors).toEqual([{ d: (e + 3) % 4, k: 0, kind: 'dvirka' }]);
      expect(znovu(os, o)).toEqual(o);
      expect(dvere(os, o, z, null).proc).toBeNull();
      expect(o.domy.get(b)!.doors ?? []).toEqual([]);
    }
  });
  it('blok pod patrem se vyřízne a zase zazdí; po stržení pater nad ním nezůstane viset', () => {
    const g = kriva(6);
    const { os, o } = kraj(g);
    const b = nejblizsiBunka(g, 0, 0);
    for (let i = 0; i < 3; i++) os.postav(o, b, { style: 'mestska', material: 'kamen' });
    const n = o.domy.get(b)!.floors.length;
    expect(blokProc(os, o, b, n - 1)).not.toBeNull();
    expect(vyrizni(os, o, b, n - 2, null, null).proc).toBeNull();
    expect(o.domy.get(b)!.cuts).toHaveLength(1);
    nakresli(os, o);
    expect(vyrizni(os, o, b, n - 2, null, null).proc).toBeNull();
    expect(o.domy.get(b)!.cuts ?? []).toHaveLength(0);
    vyrizni(os, o, b, n - 2, null, null);
    os.smaz(o, b);
    expect(o.domy.get(b)?.cuts ?? []).toHaveLength(0);
    expect(znovu(os, o)).toEqual(o);
  });
});
