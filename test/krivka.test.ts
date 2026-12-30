import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { doMapy, jeKriva, KrivyPaprsek, nastavKrivku, obrys, odVysky, otoc, rozdel, ven, zapni, zpet, zrusKrivku } from '../src/render/krivka';
import { MEZE, ohniMapu, uprav, VYCHOZI } from '../src/sit/generator';
import { ctiKrivost, naMapu, TVARY_MAPY, tvarMapy, zapisKrivost } from '../src/ui/krivost';

const bend = (name: string, w = 24, h = 18): void => nastavKrivku(w, h, ohniMapu(w, h, tvarMapy(name)).P);
afterEach(zrusKrivku);

describe('křivá mapa', () => {
  it('bez ohybu se nic nemění', () => {
    expect(jeKriva()).toBe(false);
    expect(ven(3.2, 4.7)).toEqual([3.2, 4.7]);
    expect(zpet(-5, 99)).toEqual([-5, 99]);
    const g = new THREE.BufferGeometry();
    expect(rozdel(g)).toBe(g);
    const ray = new THREE.Ray(new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -1, 0));
    expect(odVysky(ray, 4)).toBe(6);
  });
  it.each(Object.keys(TVARY_MAPY))('%s: žádný dílek se nepřeklopí, ať je mapa jakkoli velká', (name) => {
    for (const [w, h] of [[24, 18], [40, 40], [60, 44]] as const) {
      const { mereni, mira, P } = ohniMapu(w, h, tvarMapy(name));
      expect(mereni.spatne).toBe(0);
      expect(mereni.bunek).toBe(w * h);
      expect(mira).toBeGreaterThan(0.3);
      expect(P.every(Number.isFinite)).toBe(true);
      expect(mereni.vhodne).toBeGreaterThan(0.6);
    }
  });
  it('rovný tvar nechá mapu na místě', () => { ohniMapu(10, 8, tvarMapy('Rovná')).P.forEach((v, i) => expect(v).toBeCloseTo(i % 2 ? Math.floor(i / 22) : (i / 2) % 11, 4)); });
  it('největší mapa se ohne dost rychle na posuvník', () => { const t = performance.now(); ohniMapu(114, 114, tvarMapy('Křivé uličky')); expect(performance.now() - t).toBeLessThan(3000); });
  it.each(Object.keys(TVARY_MAPY))('%s: tam a zpátky vyjde tentýž bod', (name) => {
    bend(name);
    for (let x = 0.05; x < 24; x += 0.73) for (let z = 0.05; z < 18; z += 0.67) {
      const q = zpet(...ven(x, z));
      expect(q).not.toBeNull();
      expect(Math.hypot(q![0] - x, q![1] - z)).toBeLessThan(1e-3);
    }
    expect(zpet(500, 500)).toBeNull();
    expect(obrys()).toHaveLength(84);
    const near = doMapy(500, 9);
    expect(Math.min(...obrys().map(([x, z]) => Math.hypot(x - near[0], z - near[1])))).toBeLessThan(1.5);
    expect(otoc(9, 9, otoc(9, 9, 0.7), true)).toBeCloseTo(0.7);
  });
  it('paprsek dopadne tam, kam v obraze míří, a přímka se s ním kryje', () => {
    bend('Vír');
    const [X, Z] = ven(7.3, 11.2);
    const from = new THREE.Vector3(X + 9, 14, Z + 6);
    const real = new THREE.Ray(from, new THREE.Vector3(X, 0, Z).sub(from).normalize());
    const ray = new KrivyPaprsek(real);
    const p = ray.at(ray.vstup(0), new THREE.Vector3());
    expect(p.x).toBeCloseTo(7.3, 3);
    expect(p.z).toBeCloseTo(11.2, 3);
    ray.dopadl(p);
    const t = p.distanceTo(ray.origin);
    expect(ray.direction.length()).toBeCloseTo(1);
    expect(ray.origin.clone().addScaledVector(ray.direction, t).distanceTo(p)).toBeLessThan(1e-6);
    expect(ray.at(t, new THREE.Vector3()).distanceTo(p)).toBeLessThan(1e-3);
    // Kousek před dopadem se křivka od přímky skoro neliší.
    expect(ray.at(t - 0.5, new THREE.Vector3()).distanceTo(ray.origin.clone().addScaledVector(ray.direction, t - 0.5))).toBeLessThan(0.1);
    expect(ray.at(ray.vstup(3), new THREE.Vector3()).y).toBeCloseTo(3);
  });
  it('dlouhý trojúhelník se rozřízne po dílcích a plocha i vlastnosti zůstanou', () => {
    zapni();
    bend('Oblouk');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([1.5, 1, 1.2, 1.5, 1, 1.9, 6.5, 2, 1.2, 0, 0, 0, 0, 0, 1, 1, 0, 0], 3));
    g.setAttribute('druh', new THREE.BufferAttribute(new Uint8Array([7, 7, 7, 3, 3, 3]), 1));
    const area = (b: THREE.BufferGeometry): number => { const p = b.getAttribute('position'); let s = 0; for (let i = 0; i < p.count; i += 3) { const [a, c, d] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]; s += c.sub(a).cross(d.sub(a)).length() / 2; } return s; };
    const before = area(g);
    const out = rozdel(g);
    expect(area(out)).toBeCloseTo(before, 4);
    const p = out.getAttribute('position');
    const kinds = out.getAttribute('druh').array;
    expect(kinds).toBeInstanceOf(Uint8Array);
    expect([...kinds].filter((k) => k === 3)).toHaveLength(3);
    expect([...kinds].filter((k) => k === 7)).toHaveLength(p.count - 3);
    for (let i = 0; i < p.count; i += 3) { const xs = [0, 1, 2].map((k) => p.getX(i + k)); expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1.001); }
  });
  it('tvar z adresy a ze souboru se ořízne a přežije uložení', () => {
    const v = naMapu({ dokruhu: 9, sum: 0.5, zaklad: 'kruhy', okraj: 'volny' });
    expect([v.dokruhu, v.zaklad, v.tvar]).toEqual([1, 'ctverce', 'ctverec']);
    expect(naMapu(zapisKrivost(v))).toEqual(v);
    expect(ctiKrivost(JSON.stringify(zapisKrivost(v)))).toEqual(v);
    expect(ctiKrivost('1')).toEqual(tvarMapy('Křivé uličky'));
    expect(ctiKrivost('{rozbité')).toEqual(tvarMapy('Křivé uličky'));
    expect(uprav({}).dokruhu).toBe(VYCHOZI.dokruhu);
    expect(MEZE.dokruhu).toEqual([0, 1, 0.05]);
  });
});
