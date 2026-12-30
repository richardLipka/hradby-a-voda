import { afterEach, describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { innerSide } from '../src/sim/innerWalk';
import { zapni, zrusKrivku } from '../src/render/krivka';
import { roadAt } from '../src/sim/roads';
import { groundDoor, isPassage, links } from '../src/sim/walls';
import { type BuildSpec, type MapFile, World } from '../src/sim/world';
import { rozvrhni, VYCHOZI_DOMY } from '../src/sit/domy';
import { type Mrizka, PREDVOLBY, vytvor } from '../src/sit/generator';
import { otoc, postavHradbu, prepni, prohod, smazHradbu, stavba, stavby } from '../src/sit/hradby';
import { ObecModel } from '../src/sit/obecModel';
import { opevni, prstenec } from '../src/sit/opevneni';
import { DOOR_NONE } from '../src/sim/walls';
import { kopieObce, MAPKA, type Obec, Osada, prazdna, SMES, zapis } from '../src/sit/osada';
import { rules } from './helpers';

afterEach(zrusKrivku);
const ctverce = (velikost = 6): Mrizka => vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost, uvolnit: 0 });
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
const DRUHY = ['drevo', 'kamen', 'cihla', 'piskovec'];
/** Náhodná stavba; hradeb je nejvíc, aby bylo na co navazovat. */
function nahodna(): ['wall' | 'tower' | 'gate' | 'bridge', BuildSpec] {
  const k = rnd(14);
  if (k < 9) return ['wall', { kind: DRUHY[rnd(4)]!, thick: Math.max(0, rnd(4) - 1), high: rnd(4), gallery: rnd(4) > 0, inner: -1, crenel: rnd(2) === 0, loops: rnd(2) === 0 }];
  if (k < 11) return ['tower', { kind: DRUHY[rnd(4)]!, size: rnd(2) }];
  if (k < 13) return ['gate', { kind: DRUHY[rnd(4)]!, size: rnd(3) }];
  return ['bridge', { size: rnd(2) }];
}
/** Co o hradbě v buňce říká její vlastní mapka. */
function dil(os: Osada, o: Obec, i: number, strany = os.prostranstvi(o).strany): { w: World; x: number; y: number } {
  const m = os.mapka([i])!;
  const w = os.svetPro(m, o, { ...os.prostranstvi(o), strany });
  return { w, x: m.pole[0]! % MAPKA, y: Math.floor(m.pole[0]! / MAPKA) };
}

describe('hradby na obecné síti', () => {
  it('na obyčejných čtvercích vyjde totéž co ve hře: díly, návaznosti, materiál, ochozy i vchody', () => {
    let ochozu = 0;
    for (let pokus = 0; pokus < 8; pokus++) {
      s = 40 + pokus;
      const g = ctverce();
      const { w, at } = hra(g);
      const [os, o] = [new Osada(g, rules, (i) => w.tile(...at(i)) + 1), prazdna()];
      // Buňka sítě smí být vůči mapě hry otočená, směry se proto převádějí.
      const m0 = os.mapka([g.sousedi.findIndex((l) => l.every((j) => j >= 0))])!;
      const c = m0.vlastni[0]!;
      const vych = m0.bunka[m0.pole[0]! + 1]!;
      const turn = [[1, 0], [0, 1], [-1, 0], [0, -1]].findIndex(([dx, dy]) => at(vych)[0] - at(c)[0] === dx && at(vych)[1] - at(c)[1] === dy);
      for (let n = 0; n < 130; n++) {
        const i = rnd(g.quads.length);
        const t = w.tile(...at(i));
        if (rnd(6) === 0) {
          const spec = { style: 'mestska', material: 'kamen' };
          os.postav(o, i, spec);
          w.apply({ type: 'build', structure: 'house', tiles: [t], spec, free: true });
          continue;
        }
        const [type, spec] = nahodna();
        const pred = w.structures[t];
        w.apply({ type: 'build', structure: type, tiles: [t], spec, free: true });
        const proc = postavHradbu(os, o, i, type, spec);
        if (type !== 'wall') expect(proc === null, `${type} ${proc}`).toBe(w.structures[t] !== pred);
      }
      const { strany } = os.prostranstvi(o);
      g.quads.forEach((_, i) => {
        const [x, y] = at(i);
        const real = w.structureAt(x, y);
        const f = o.hradby.get(i);
        expect(f?.s.type).toBe(real?.type === 'house' ? undefined : real?.type);
        if (!f || !real) return;
        const d = dil(os, o, i, strany);
        const nase = d.w.structureAt(d.x, d.y)!;
        for (const k of ['kind', 'thick', 'high', 'size', 'gallery', 'crenel', 'loops', 'auto', 'round'] as const) expect(nase[k], `${real.type} ${k}`).toEqual(real[k]);
        expect(isPassage(nase)).toBe(isPassage(real));
        const [a, b] = [links(d.w, d.x, d.y), links(w, x, y)];
        for (let e = 0; e < 8; e++) {
          expect(a[e], `${real.type} směr ${e}`).toBe(b[(e + 2 * turn) % 8]);
          if (real.inner === undefined) continue;
          expect(innerSide(d.w, d.x, d.y, e), 'strana ochozu').toBe(innerSide(w, x, y, (e + 2 * turn) % 8));
          ochozu++;
        }
        expect(groundDoor(d.w, d.x, d.y) === null).toBe(groundDoor(w, x, y) === null);
      });
    }
    expect(ochozu).toBeGreaterThan(300);
  });
  it('otočení mapky stavbu jen natočí a čtyři otočení ji vrátí', () => {
    const [os, o] = [new Osada(ctverce(), rules), prazdna()];
    const i = os.g.quads.findIndex((q) => q.every((p) => os.pravidelny(p)));
    expect(postavHradbu(os, o, i, 'tower', { size: 2, door: 5 })).toBeNull();
    const list = stavba(o, i);
    expect(list).toHaveLength(4);
    for (let q = 0; q < 4; q++) {
      const all = list.map((b) => otoc(o.hradby.get(b)!, (o.hradby.get(b)!.rot + q) % 4));
      expect(all.map((x) => x.at.join()).sort()).toEqual(['0,0', '0,1', '1,0', '1,1']);
      expect(new Set(all.map((x) => x.door)).size).toBe(1);
    }
    expect(new Set([0, 1, 2, 3].map((q) => otoc(o.hradby.get(i)!, q).door)).size).toBe(4);
  });
  it.each(['Townscraper', 'Rozety', 'Kruhové město', 'Velké 5–7úhelníky', 'Samé trojúhelníky', 'Cihlová vazba'])('%s: hradba kolem města navazuje, má věže a brány a přežije uložení', (name) => {
    zapni();
    const g = vytvor({ ...PREDVOLBY[name], velikost: 9 });
    const os = new Osada(g, rules);
    for (const spec of [{ kind: 'kamen', thick: 1 }, { kind: 'cihla', thick: 0, gallery: true, inner: -1, crenel: true }]) {
      const o = os.zMesta(rozvrhni(g, VYCHOZI_DOMY, 1), { zastavba: 'mestska', material: SMES, ulice: 'kocici' });
      const t = performance.now();
      opevni(os, o, spec);
      expect(performance.now() - t).toBeLessThan(4000);
      const { hradba } = prstenec(g);
      expect([...hradba].every((i) => o.hradby.has(i))).toBe(true);
      const druhy = stavby(o).map((l) => o.hradby.get(l[0]!)!.s.type);
      expect(druhy.filter((d) => d === 'tower').length).toBeGreaterThan(3);
      expect(druhy).toContain('gate');
      // Žádná věž nemá vchod z venkovní strany.
      const { uvnitr } = prstenec(g);
      for (const [i, d] of o.hradby) if (d.s.type === 'tower' && d.s.door !== DOOR_NONE) expect(uvnitr.has(g.sousedi[i]![(d.s.door + 1) % 4]!)).toBe(true);
      const sit = os.hradbyJakoSit(o);
      const { strany } = os.prostranstvi(o);
      let konce = 0;
      for (const i of hradba) {
        const on = sit.links(i);
        if (on.filter(Boolean).length < 2) konce++;
        on.forEach((v, d) => {
          if (!v) return;
          const [j, zpet] = sit.step(i, d)!;
          expect(sit.links(j)[zpet]).toBe(true);
          const [a, b] = [strany.get(i)?.[d], strany.get(j)?.[zpet]];
          // Ochoz za zdí přejde z dílu na díl na téže straně.
          if (a !== undefined && b !== undefined) expect(a).toBe(-b);
        });
      }
      expect(konce).toBe(0);
      expect(os.nacti(JSON.parse(JSON.stringify(zapis(o))))).toEqual(o);
      const model = new ObecModel();
      model.ukaz(os, o);
      for (const c of (model.group.children as THREE.Mesh[]).filter((x) => x.isMesh)) for (const a of Object.values(c.geometry.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
      expect(model.pocty.hradeb).toBe(hradba.size);
    }
  });
  it('velká věž nejde přes uzel, kde se nepotkávají čtyři buňky, jinde si najde místo sama', () => {
    const os = new Osada(vytvor({ ...PREDVOLBY.Townscraper, velikost: 6 }), rules);
    let slo = 0;
    os.g.quads.forEach((q, i) => {
      const o = prazdna();
      const proc = postavHradbu(os, o, i, 'tower', { size: 2 });
      expect(proc === null).toBe(q.some((p) => os.pravidelny(p)));
      if (proc !== null) { expect(proc).toMatch(/láme/); expect(o).toEqual(prazdna()); return; }
      slo++;
      const roh = os.g.quads[stavba(o, i)[0]!]!.find((p) => stavba(o, i).every((b) => os.g.quads[b]!.includes(p)))!;
      expect(stavba(o, i)).toHaveLength(4);
      expect(os.pravidelny(roh)).toBe(true);
    });
    expect(slo).toBeGreaterThan(20);
  });
  it('padací most visí mezi hradbami, otevře se a bez opory spadne; ochoz jde prohodit', () => {
    const os = new Osada(vytvor({ ...PREDVOLBY.Townscraper, velikost: 6 }), rules);
    const o = prazdna();
    const i = os.g.sousedi.findIndex((l) => l.every((j) => j >= 0));
    const [a, , b] = os.g.sousedi[i]! as [number, number, number];
    expect(postavHradbu(os, o, i, 'bridge', { size: 1 })).toMatch(/Padací most|Horní most/);
    expect(postavHradbu(os, o, a, 'tower', { size: 1 })).toBeNull();
    expect(postavHradbu(os, o, b, 'wall', { thick: 1, high: 1 })).toBeNull();
    expect(postavHradbu(os, o, i, 'bridge', { size: 1 })).toBeNull();
    expect(os.poloz(o, i, 'kocici')).toBeNull();
    expect(os.poloz(o, b, 'kocici')).toMatch(/hradba/);
    expect(os.prostranstvi(o).zem[i]).toBe(1);
    expect(roadAt(...((d) => [d.w, d.x, d.y] as const)(dil(os, o, i)))).toBe(rules.roads.kocici);
    const open = o.hradby.get(i)!.s.open;
    const kopie = kopieObce(o);
    expect(prepni(o, i)).toBe(true);
    expect(o.hradby.get(i)!.s.open).toBe(!open);
    expect(kopie.hradby.get(i)!.s.open).toBe(open);
    smazHradbu(os, o, a);
    expect(o.hradby.has(i)).toBe(false);
    postavHradbu(os, o, i, 'wall', { thick: 0, high: 1, gallery: true, inner: -1 });
    const inner = o.hradby.get(i)!.s.inner;
    expect(prohod(os, o, i)).toBe(true);
    expect(o.hradby.get(i)!.s.inner).not.toBe(inner);
  });
  it('hradba a cesta: cesta projde jen branou, dům se na hradbu nepostaví a poškozený zápis se vynechá', () => {
    const [os, o] = [new Osada(vytvor({ ...PREDVOLBY.Townscraper, velikost: 6 }), rules), prazdna()];
    postavHradbu(os, o, 20, 'wall', {});
    expect(os.poloz(o, 20, 'kocici')).toMatch(/branou/);
    expect(os.postav(o, 20, { style: 'mestska', material: 'kamen' })).toMatch(/stojí/);
    expect(postavHradbu(os, o, 20, 'gate', { size: 0 })).toBeNull();
    expect(os.poloz(o, 20, 'kocici')).toBeNull();
    expect(os.nacti({ hradby: [[1e9, 0, { type: 'wall' }], [3, 7, {}], [3, 0, { type: 'house' }], null, [4, 0, { type: 'bridge', size: 1 }]] })).toEqual(prazdna());
  });
});
