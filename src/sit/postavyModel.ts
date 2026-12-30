import * as THREE from 'three';
import { workerGeometry } from '../render/structureModels';
import { pole } from '../render/things';
import type { Clovek, Postavy } from './postavy';
import { rovny } from './scena';

interface Figurka { root: THREE.Group; kruh: THREE.Mesh; nastroj: THREE.Mesh; faze: number; y: number }

/** Dělníci na křivé síti; vypadají a hýbou se jako v klasické hře. */
export class PostavyModel {
  readonly group = new THREE.Group();
  private readonly figurky = new Map<number, Figurka>();
  private readonly mat = rovny(new THREE.MeshLambertMaterial({ vertexColors: true }));
  private readonly stin = rovny(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  private readonly tvar = workerGeometry();
  /** Koho zrovna hráč vede. */
  vybrany = -1;

  private nova(): Figurka {
    const root = new THREE.Group();
    const dil = (g: THREE.BufferGeometry): THREE.Mesh => { const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.customDepthMaterial = this.stin; return m; };
    const nastroj = dil(this.tvar.tool);
    nastroj.position.set(0.07, 0.17, 0.1);
    const kruh = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 24).rotateX(-Math.PI / 2), rovny(new THREE.MeshBasicMaterial({ color: '#ffe27a', depthTest: false, transparent: true, opacity: 0.8 })));
    kruh.position.y = 0.03;
    kruh.renderOrder = 3;
    root.add(dil(this.tvar.body), nastroj, kruh);
    root.scale.setScalar(1.15);
    this.group.add(root);
    return { root, kruh, nastroj, faze: 0, y: 0 };
  }

  /** Vrátí true, dokud se nějaká figurka hýbe. */
  ukaz(p: Postavy, dt: number, cas: number): boolean {
    const jsou = new Set(p.lide.map((u) => u.id));
    for (const [id, f] of this.figurky) if (!jsou.has(id)) { this.group.remove(f.root); f.kruh.geometry.dispose(); this.figurky.delete(id); }
    let hybe = false;
    for (const u of p.lide) {
      let f = this.figurky.get(u.id);
      const [x, y, z] = u.misto;
      if (!f) { this.figurky.set(u.id, f = this.nova()); f.root.position.set(x, f.y = y, z); }
      const skryt = u.doma !== undefined && p.naMiste(u) === null;
      f.kruh.visible = u.id === this.vybrany;
      const { position: o, rotation } = f.root;
      // Na střechu nebo do lodžie rovnou vyjde, neproletí zdí; stejně tak po kroku zpět.
      if (f.root.visible === skryt || Math.hypot(o.x - x, o.z - z) > 0.8) { f.root.visible = !skryt; o.set(x, f.y = y, z); }
      if (skryt) continue;
      const k = 1 - Math.exp(-dt * 18);
      const [ax, az] = [x - o.x, z - o.z];
      o.x += ax * k; o.z += az * k;
      const jde = u.cesta.length > 0;
      if (jde) f.faze += dt * 11;
      // Ve věži stoupá plynule, na zemi se drží přesně terénu.
      f.y = u.up || Math.abs(f.y - y) > 0.3 ? f.y + (y - f.y) * Math.min(1, dt * 7) : y;
      o.y = f.y + (jde ? Math.abs(Math.sin(f.faze)) * 0.045 : 0);
      const chce = -Math.atan2(u.smer[1], u.smer[0]);
      const rozdil = Math.atan2(Math.sin(chce - rotation.y), Math.cos(chce - rotation.y));
      rotation.y += rozdil * Math.min(1, dt * 12);
      f.nastroj.rotation.z = u.pracuje ? -0.7 + Math.sin(cas * 9) * 0.7 : 0;
      hybe ||= jde || u.pracuje || Math.hypot(ax, az) > 0.002 || Math.abs(rozdil) > 0.01 || Math.abs(f.y - y) > 0.002;
    }
    return hybe;
  }

  /** Člověk pod myší; dal = jak daleko po paprsku je zeď nebo zem, za kterou už vidět není. */
  pod(p: Postavy, ray: THREE.Ray, dal: number): Clovek | null {
    let best: Clovek | null = null;
    let kde = dal + 0.6;
    for (const u of p.lide) {
      if (u.doma && p.naMiste(u) === null) continue;
      const [x, y, z] = u.misto;
      const at = pole(ray, x, z, y, y + 0.4, 0.2);
      if (at <= kde) { best = u; kde = at; }
    }
    return best;
  }
}
