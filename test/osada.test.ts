import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { frontage, townGround } from '../src/sim/roads';
import { doorsOf, SIDES, unitTiles } from '../src/sim/houses';
import { houseModel } from '../src/render/houseModel';
import { zapni, zrusKrivku } from '../src/render/krivka';
import { MeshBuilder } from '../src/render/meshBuilder';
import { roadGeometry } from '../src/render/roadModel';
import type { MapFile } from '../src/sim/world';
import { World } from '../src/sim/world';
import { rozvrhni, VYCHOZI_DOMY } from '../src/sit/domy';
import { type Mrizka, PREDVOLBY, vytvor } from '../src/sit/generator';
import { ObecModel } from '../src/sit/obecModel';
import { MAPKA, type Obec, Osada, prazdna, SMES, zapis } from '../src/sit/osada';
import { rules } from './helpers';

afterEach(zrusKrivku);
const ctverce = (velikost = 7): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost, uvolnit: 0 });
const townscraper = (velikost = 5): Mrizka => vytvor({ ...PREDVOLBY.Townscraper, velikost });
/** Tytéž buňky v obyčejné hře: políčko buňky podle její polohy. */
function hra(g: Mrizka): { w: World; at: (i: number) => [number, number] } {
  const mid = g.quads.map((q) => [0, 1].map((c) => q.reduce((n, p) => n + g.P[p]![c]!, 0) / 4) as [number, number]);
  const [x0, y0] = [Math.min(...mid.map((p) => p[0])), Math.min(...mid.map((p) => p[1]))];
  const at = (i: number): [number, number] => [Math.round(mid[i]![0] - x0) + 1, Math.round(mid[i]![1] - y0) + 1];
  const n = Math.max(...g.quads.map((_, i) => Math.max(...at(i)))) + 2;
  const map: MapFile = { format: 'hradby-mapa', id: 'x', name: '', description: '', width: n, height: n, seed: 1, levels: Array.from({ length: n + 1 }, () => '0'.repeat(n + 1)) };
  return { w: new World(map, rules), at };
}
let s = 1;
const rnd = (n: number): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return (s >>> 0) % n; };
const smesDomu = ['mestska', 'mestska', 'vesnicka', 'poustni', 'hradni'] as const;
/** Náhodně postaví domy a cesty, stejnými příkazy i do hry. */
function stavej(os: Osada, o: Obec, kolik: number, klasika?: ReturnType<typeof hra>): void {
  const cesty = ['kocici', 'kocici', 'kamenna', 'pesina', 'rovny'];
  for (let k = 0; k < kolik; k++) {
    const i = rnd(os.g.quads.length);
    if (rnd(3) === 0) {
      const c = cesty[rnd(cesty.length)]!;
      if (os.poloz(o, i, c) === null && klasika) klasika.w.apply({ type: 'road', tiles: [klasika.w.tile(...klasika.at(i))], road: c, quay: 'ne' as never });
    } else {
      const spec = { style: smesDomu[rnd(smesDomu.length)]!, material: ['kamen', 'hrazdeni', 'hlina', 'drevo'][rnd(4)]! };
      os.postav(o, i, spec);
      klasika?.w.apply({ type: 'build', structure: 'house', tiles: [klasika.w.tile(...klasika.at(i))], spec, free: true });
    }
  }
}

describe('pravidla na obecné síti', () => {
  it('na obyčejných čtvercích vyjde totéž co ve hře: domy, podlaží, vchody, cesty i náměstí', () => {
    for (let pokus = 0; pokus < 4; pokus++) {
      s = 11 + pokus;
      const g = ctverce();
      const k = hra(g);
      const [os, o] = [new Osada(g, rules, (i) => k.w.tile(...k.at(i)) + 1), prazdna()];
      stavej(os, o, 90, k);
      const { w, at } = k;
      const zpet = new Map(g.quads.map((_, i) => [w.tile(...at(i)), i]));
      const p = os.prostranstvi(o);
      const zem = townGround(w);
      g.quads.forEach((_, i) => {
        const h = w.structureAt(...at(i))?.house;
        expect(o.domy.get(i)?.floors).toEqual(h?.floors);
        expect(o.domy.get(i)?.style).toEqual(h?.style);
        expect(os.dum(o, i)).toEqual(unitTiles(w, ...at(i)).map(([x, y]) => zpet.get(w.tile(x, y))!).sort((a, b) => a - b));
        expect(p.zem[i]).toBe(zem[w.tile(...at(i))]);
      });
      const f = frontage(w);
      const strana = (i: number, hrana: number): number => { const n = g.sousedi[i]![hrana]!; const [[x, y], [a, b]] = [at(i), at(n)]; return SIDES.findIndex(([dx, dy]) => dx === a - x && dy === b - y); };
      const nase = { dvere: new Set<number>(), rady: new Set<number>() };
      for (const d of os.domy(o)) {
        const m = os.mapka(d)!;
        const chart = os.svetPro(m, o, p);
        const v = os.vchody(chart, m);
        for (const kind of ['dvere', 'rady'] as const) for (const e of v[kind]) nase[kind].add(w.tile(...at(e >> 2)) * 4 + strana(e >> 2, e & 3));
        const [mine, real] = [unitTiles(chart, m.pole[0]! % MAPKA, Math.floor(m.pole[0]! / MAPKA)), unitTiles(w, ...at(d[0]!))];
        const [a, b] = [doorsOf(chart, mine), doorsOf(w, real)];
        expect(a.length).toBe(b.length);
      }
      expect([...nase.dvere].sort()).toEqual([...f.doors].sort());
      expect([...nase.rady].sort()).toEqual([...f.rows].sort());
    }
  });
  it('na obyčejných čtvercích se i kreslí totéž', () => {
    s = 5;
    const g = ctverce(6);
    const [os, o, { w, at }] = [new Osada(g, rules), prazdna(), hra(g)];
    stavej(os, o, 70, { w, at });
    // Vzhled závisí na čísle domu, proto obě strany dostanou stejná.
    g.quads.forEach((_, i) => { const h = w.structureAt(...at(i))?.house; if (h) h.unit = o.domy.get(i)!.unit; });
    w.rev.structures++;
    const p = os.prostranstvi(o);
    const obal = (m: MeshBuilder): number[] => { const { position, color } = m.part(); return [position.length, ...[0, 1, 2].flatMap((c) => [Math.min, Math.max].map((f) => { let v = f === Math.min ? 1e9 : -1e9; for (let i = c; i < position.length; i += 3) v = f(v, position[i]!); return v; })), color.reduce((a, b) => a + b, 0) / 1000]; };
    let shod = 0;
    const domy = os.domy(o);
    for (const d of domy) {
      const m = os.mapka(d)!;
      const [a, b] = [new MeshBuilder(), new MeshBuilder()];
      const chart = os.svetPro(m, o, p);
      const t = Math.min(...m.pole);
      const tiles = unitTiles(chart, t % MAPKA, Math.floor(t / MAPKA));
      houseModel(a, chart, tiles);
      const real = unitTiles(w, ...at(d[0]!));
      houseModel(b, w, real);
      const [u, v] = [obal(a), obal(b)];
      // Drobnosti na zdech losuje hra podle políčka, proto se porovnává obrys a výška.
      const roz = (l: number[]): number[] => [l[2]! - l[1]!, l[4]! - l[3]!, l[6]! - l[5]!];
      if (roz(u).every((n, i) => Math.abs(n - roz(v)[i]!) < (i === 1 ? 0.35 : 0.4)) && u[0]! > 0) shod++;
    }
    // Řemesla se ve hře hlídají přes celou mapu, tady až při kreslení; pár domů se jimi smí lišit.
    expect(shod).toBeGreaterThan(domy.length * 0.9);
    const cest = os.zaplaty().reduce((n, z) => { const m = os.mapka(z, 3)!; const own = new Set(m.pole.filter((_, n) => !o.domy.has(m.vlastni[n]!))); const f = { dvere: new Set<number>(), rady: new Set<number>() }; for (const d of domy) { const q = os.mapka(d)!; const v = os.vchody(os.svetPro(q, o, p), q); v.dvere.forEach((e) => f.dvere.add(e)); v.rady.forEach((e) => f.rady.add(e)); } return n + roadGeometry(os.svetPro(m, o, p, f), (x, y) => own.has(y * MAPKA + x)).getAttribute('position').count; }, 0);
    // Pod domem rozhoduje na úhlopříčce zaokrouhlení, proto jen volné dílky.
    const land = new Set(g.quads.flatMap((_, i) => (o.domy.has(i) ? [] : [w.tile(...at(i))])));
    expect(cest).toBe(roadGeometry(w, (x, y) => land.has(w.tile(x, y))).getAttribute('position').count);
  });
  it.each(['Townscraper', 'Rozety', 'Kruhové město', 'Velké 5–7úhelníky'])('%s: každý dům jde rozvinout, sousedé sedí a vchod vede ven', (name) => {
    const volby = PREDVOLBY[name];
    expect(volby).toBeDefined();
    const g = vytvor({ ...volby, velikost: 5 });
    const [os, o] = [new Osada(g, rules), prazdna()];
    s = 3;
    stavej(os, o, g.quads.length);
    const p = os.prostranstvi(o);
    for (const d of os.domy(o)) {
      const m = os.mapka(d)!;
      expect(m).not.toBeNull();
      m.vlastni.forEach((b, n) => {
        const [x, y] = [m.pole[n]! % MAPKA, Math.floor(m.pole[n]! / MAPKA)];
        [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], e) => expect(m.bunka[(y + dy!) * MAPKA + x + dx!]).toBe(g.sousedi[b]![(e + m.rot[m.pole[n]!]!) % 4]));
        [0, 1, MAPKA + 2, MAPKA + 1].forEach((c, k) => { const q = g.P[g.quads[b]![(k + m.rot[m.pole[n]!]!) % 4]!]!; const v = 2 * (y * (MAPKA + 1) + x + c); expect(m.P[v]).toBeCloseTo(q[0], 4); expect(m.P[v + 1]).toBeCloseTo(q[1], 4); });
      });
      for (const v of os.vchody(os.svetPro(m, o, p), m).dvere) { const j = g.sousedi[v >> 2]![v & 3]!; expect(j).toBeGreaterThanOrEqual(0); expect(o.domy.has(j)).toBe(false); }
    }
    const z = os.zaplaty();
    expect(z.flat().sort((a, b) => a - b)).toEqual(g.quads.map((_, i) => i));
  });
  it('pravidla hry platí i mimo čtverce: hlína neunese kámen, město má nejvýš čtyři podlaží', () => {
    const [os, o] = [new Osada(townscraper(), rules), prazdna()];
    expect(os.postav(o, 3, { style: 'mestska', material: 'hlina' })).toBeNull();
    expect(os.postav(o, 3, { style: 'mestska', material: 'kamen' })).toMatch(/nepostaví/);
    for (let i = 0; i < 6; i++) os.postav(o, 9, { style: 'mestska', material: 'kamen' });
    expect(o.domy.get(9)!.floors).toHaveLength(4);
    os.smaz(o, 9);
    expect(o.domy.get(9)!.floors).toHaveLength(3);
    expect(os.poloz(o, 9, 'kocici')).toMatch(/dům/);
    os.smaz(o, 9, true);
    expect(o.domy.has(9)).toBe(false);
  });
  it('obec přežije uložení a poškozený zápis se vynechá', () => {
    const [os, o] = [new Osada(townscraper(), rules), prazdna()];
    s = 8;
    stavej(os, o, 150);
    expect(os.nacti(JSON.parse(JSON.stringify(zapis(o))))).toEqual(o);
    expect(os.nacti({ domy: [[1e6, {}], ['x'], null], cesty: [[1, 'nic'], [2, 'kocici'], [3, 'mozaika']] })).toEqual({ ...prazdna(), cesty: new Map([[2, 'kocici'], [3, 'mozaika']]) });
    expect(os.nacti(null)).toEqual(prazdna());
  });
  it('zkušební město se převede na domy hry a nakreslí bez neplatných čísel; další klik překreslí jen okolí', () => {
    zapni();
    const g = vytvor({ ...PREDVOLBY.Townscraper, velikost: 7 });
    const os = new Osada(g, rules);
    for (const zastavba of Object.keys(rules.houses.styles)) {
      const o = os.zMesta(rozvrhni(g, VYCHOZI_DOMY, 1), { zastavba, material: SMES, ulice: 'kocici' });
      expect(o.domy.size).toBeGreaterThan(20);
      const model = new ObecModel();
      model.ukaz(os, o);
      for (const c of (model.group.children as THREE.Mesh[]).filter((x) => x.isMesh)) for (const a of Object.values(c.geometry.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
      const t = performance.now();
      os.postav(o, [...o.domy.keys()][5]!, { style: zastavba, material: 'drevo' });
      model.ukaz(os, o);
      expect(performance.now() - t).toBeLessThan(1500);
    }
  });
});

it('obdélník pro tažení domů jde po síti a na obou koncích je stejný', () => {
  const g = ctverce();
  const os = new Osada(g, rules);
  const mid = (b: number): [number, number] => [0, 1].map((c) => g.quads[b]!.reduce((n, p) => n + g.P[p]![c]!, 0) / 4) as [number, number];
  for (let n = 0; n < 30; n++) {
    const [a, b] = [rnd(g.quads.length), rnd(g.quads.length)];
    const [[ax, ay], [bx, by]] = [mid(a), mid(b)];
    const want = g.quads.map((_, i) => i).filter((i) => { const [x, y] = mid(i); const e = 0.01; return x > Math.min(ax, bx) - e && x < Math.max(ax, bx) + e && y > Math.min(ay, by) - e && y < Math.max(ay, by) + e; });
    expect(os.obdelnik(a, b).sort((p, q) => p - q)).toEqual(want);
  }
  const t = townscraper();
  const krive = new Osada(t, rules);
  for (let n = 0; n < 30; n++) {
    const [a, b] = [rnd(t.quads.length), rnd(t.quads.length)];
    const list = krive.obdelnik(a, b);
    expect(list).toContain(a);
    expect(list).toContain(b);
    expect(new Set(list).size).toBe(list.length);
    expect([...krive.obdelnik(b, a)].sort((p, q) => p - q)).toEqual([...list].sort((p, q) => p - q));
    // Souvislý a bez děr: z okraje sítě se dá obejít všechno, co vybrané není.
    const [vybrane, dojde] = [new Set(list), new Set([a])];
    for (const i of dojde) for (const k of t.sousedi[i]!) if (vybrane.has(k)) dojde.add(k);
    expect(dojde.size).toBe(list.length);
    const venku = new Set(t.quads.flatMap((_, i) => (!vybrane.has(i) && t.sousedi[i]!.some((k) => k < 0) ? [i] : [])));
    for (const i of venku) for (const k of t.sousedi[i]!) if (k >= 0 && !vybrane.has(k)) venku.add(k);
    expect(venku.size + list.length).toBe(t.quads.length);
  }
  expect(krive.obdelnik(3, 3)).toEqual([3]);
});
