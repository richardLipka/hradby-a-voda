import { expect, it } from 'vitest';
import * as THREE from 'three';
import { vytvor } from '../src/sit/generator';
import { rovina, stredBunky } from '../src/sit/krajina';
import { Osada, prazdna } from '../src/sit/osada';
import { postavTerce } from '../src/sit/terce';
import { rules } from './helpers';

it('klik na zeď trefí podlaží, na které míří, střecha nepropadne a lodžií je vidět dál', () => {
  const g = vytvor({ velikost: 6 });
  const os = new Osada(g, rules);
  const o = prazdna();
  const b = g.quads.findIndex((_, i) => g.sousedi[i]!.every((j) => j >= 0) && Math.hypot(...stredBunky(g, i)) < 1);
  const e = 0;
  const za = g.sousedi[b]![e]!;
  for (const i of [b, za]) for (let k = 0; k < 4; k++) os.postav(o, i, { style: 'mestska', material: 'kamen' });
  for (const h of o.domy.values()) h.unit = 1;
  o.domy.get(b)!.cuts = [{ k: 1 }];
  const t = postavTerce(os, o, rovina(g), () => 0);
  expect(t.kdo).toHaveLength(t.pos.length / 9);
  expect(t.strana).toHaveLength(t.kdo.length);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const { floorHeight } = rules.houses.styles.mestska!;
  // Paprsek jde od protější strany skrz střed buňky k sousedovi za ní.
  const [x, z] = stredBunky(g, b);
  const [p, q] = stredBunky(g, za);
  const l = Math.hypot(p - x, q - z);
  const smer = new THREE.Vector3((p - x) / l, 0, (q - z) / l);
  const hity = (y: number, dolu = 0): THREE.Intersection[] => new THREE.Raycaster(new THREE.Vector3(x - smer.x * 3, y + dolu * 3, z - smer.z * 3), smer.clone().setY(-dolu).normalize()).intersectObject(mesh);
  for (let k = 0; k < 4; k++) {
    const h = hity((k + 0.5) * floorHeight);
    const c = t.terce[t.kdo[h[0]!.faceIndex!]!]!;
    expect([c.b, c.k, c.lodzie]).toEqual([b, k, k === 1]);
    // Zeď je odsazená od čáry sítě.
    expect(h[0]!.distance).toBeGreaterThan(3 - 0.5);
  }
  const dal = hity(1.5 * floorHeight).find((h) => !t.terce[t.kdo[h.faceIndex!]!]!.lodzie)!;
  expect(t.terce[t.kdo[dal.faceIndex!]!]).toMatchObject({ b: za, k: 1 });
  // Shora na střechu: vždy nejvyšší podlaží.
  const nahore = hity(4 * floorHeight + 0.15, 0.3)[0]!;
  expect(t.terce[t.kdo[nahore.faceIndex!]!]!.k).toBe(3);
});
