import * as THREE from 'three';
import { SEA_LEVEL, SUB, TICKS_PER_SECOND } from '../sim/constants';
import type { World } from '../sim/world';
import { Arrows } from '../render/arrows';
import { waterMaterial } from '../render/waterMaterial';
import { WaterSurface } from '../render/waterSurface';
import { type Dno, type Krajina, stredBunky, type Teren } from './krajina';
import { barva, rovny, type Scena } from './scena';

const DALEKO = 90;
const MAX_ZNACEK = 400;
/** Voda na křivé síti: počítá ji i kreslí kód hry, tady se jen spouští a posílá na obrazovku. */
export class VodaScena {
  private krajina!: Krajina;
  private hladina!: WaterSurface;
  private readonly mat: THREE.ShaderMaterial;
  private readonly voda: THREE.Mesh;
  private readonly more = new THREE.Group();
  private readonly kameny = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 12), rovny(new THREE.MeshLambertMaterial({ color: '#7fd0ea' })), MAX_ZNACEK);
  private cas = 0;
  private dluh = 0;
  private stare: Teren | null = null;
  /** Kolikrát rychleji než ve skutečnosti; 0 = stojí. */
  rychlost = 1;
  /** Volá se zhruba dvakrát za sekundu, když voda běží. */
  zprava: () => void = () => {};
  private hlaseno = 0;

  /** Šipky toku; kreslí se, jen když jsou zapnuté. */
  sipky = false;
  private smery: Arrows | null = null;
  private sipkyV = -Infinity;

  constructor(private readonly S: Scena, slunce: THREE.Vector3 = S.sun.position.clone().normalize()) {
    this.mat = rovny(waterMaterial(slunce));
    this.voda = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.voda.frustumCulled = false;
    this.voda.renderOrder = 1;
    this.kameny.frustumCulled = false;
    S.scene.add(this.voda, this.more, this.kameny);
    S.pred.push((t) => this.snimek(t));
  }

  /** Barva světla dopadajícího na hladinu. */
  get svetlo(): THREE.Color { return this.mat.uniforms.uLight!.value as THREE.Color; }

  /** Nová síť, nebo nová krajina na ní. */
  nova(k: Krajina): void {
    this.krajina = k;
    // Hladina ze světa čte jen vodu, výšky a nábřeží; to všechno krajina má.
    this.hladina = new WaterSurface(k as unknown as World, { x0: k.x0, z0: k.z0, pod: 0.12, jeZed: (i) => k.jeZed(i) });
    const g = this.voda.geometry;
    g.dispose();
    this.voda.geometry = new THREE.BufferGeometry();
    this.voda.geometry.setAttribute('position', new THREE.BufferAttribute(this.hladina.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.voda.geometry.setAttribute('data', new THREE.BufferAttribute(this.hladina.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.voda.geometry.setIndex(new THREE.BufferAttribute(this.hladina.index, 1));
    if (this.smery) { this.S.scene.remove(this.smery.mesh); this.smery.mesh.geometry.dispose(); this.smery.mesh.dispose(); }
    this.smery = new Arrows(k.w * k.h);
    rovny(this.smery.mesh.material as THREE.Material);
    this.smery.mesh.position.set(k.x0, 0, k.z0);
    this.S.scene.add(this.smery.mesh);
    this.sipkyV = -Infinity;
    this.stare = null;
    this.okoli();
    this.S.draw();
  }
  /** Po změně terénu nebo staveb. */
  zmena(teren: Teren, stavby?: ReadonlyMap<number, Dno>): void {
    this.krajina.pouzij(teren, stavby);
    this.hladina.refreshTerrain();
    this.okoli();
    this.S.draw();
  }

  /** Kameny u pramenů. */
  znacky(): void {
    const { krajina: k, kameny } = this;
    const at = new THREE.Matrix4();
    kameny.count = 0;
    for (const b of [...k.teren.prameny.keys()].slice(0, MAX_ZNACEK)) { const [x, z] = stredBunky(k.g, b); kameny.setMatrixAt(kameny.count++, at.makeTranslation(x, k.vyskaMista(x, z) + 0.06, z)); }
    kameny.instanceMatrix.needsUpdate = true;
  }

  /** Moře a jeho dno za hranicí jemné mřížky. */
  private okoli(): void {
    const { krajina: k } = this;
    this.more.visible = k.teren.okoli === 'more';
    if (!this.more.visible || this.stare === k.teren) return;
    this.stare = k.teren;
    for (const o of this.more.children as THREE.Mesh[]) o.geometry.dispose();
    this.more.clear();
    const ctverce = (y: number, l: [number, number, number, number][]): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      const pos = l.flatMap(([a, b, c, d]) => [a, y, b, a, y, d, c, y, d, a, y, b, c, y, d, c, y, b]);
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('data', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [0.88, 0, 0, 0]).flat(), 4));
      g.computeVertexNormals();
      return g;
    };
    const [x0, z0, x1, z1] = [k.x0, k.z0, k.x0 + k.w, k.z0 + k.h];
    const kolem: [number, number, number, number][] = [[-DALEKO, -DALEKO, DALEKO, z0], [-DALEKO, z1, DALEKO, DALEKO], [-DALEKO, z0, x0, z1], [x1, z0, DALEKO, z1]];
    // Dno pod mapou je jen tam, kde není síť, protože jezera sahají hlouběji než moře.
    const dno = [...kolem];
    const { nx, ny } = k.water;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; ) {
      if (k.kde[y * nx + x]! >= 0) { x++; continue; }
      const od = x;
      while (x < nx && k.kde[y * nx + x]! < 0) x++;
      dno.push([x0 + od / SUB, z0 + y / SUB, x0 + x / SUB, z0 + (y + 1) / SUB]);
    }
    const hladina = new THREE.Mesh(ctverce(SEA_LEVEL, kolem), this.mat);
    hladina.renderOrder = 1;
    this.more.add(hladina, new THREE.Mesh(ctverce(-1.001, dno), rovny(new THREE.MeshLambertMaterial({ color: barva('#c9b683') }))));
  }

  /** Nechá vodu běžet napřed, aby bylo hned vidět, kam doteče. */
  napred(sekund: number): void { for (let i = 0; i < sekund * TICKS_PER_SECOND; i++) this.krajina.krok(); this.S.draw(); }

  private snimek(t: number): void {
    if (!this.krajina) return;
    const dt = Math.min(0.1, Math.max(0, (t - this.cas) / 1000));
    this.cas = t;
    const { teren, water } = this.krajina;
    if (this.rychlost > 0) {
      this.dluh = Math.min(this.dluh + dt * this.rychlost * TICKS_PER_SECOND, 12);
      for (; this.dluh >= 1; this.dluh--) this.krajina.krok();
    }
    this.hladina.update();
    const g = this.voda.geometry;
    g.setDrawRange(0, this.hladina.quads * 6);
    if (this.hladina.changed.length > 0) for (const jmeno of ['position', 'data'] as const) {
      const a = g.getAttribute(jmeno) as THREE.BufferAttribute;
      const { start } = this.hladina;
      a.clearUpdateRanges();
      for (const b of this.hladina.changed) a.addUpdateRange(start[b]! * 4 * a.itemSize, (start[b + 1]! - start[b]!) * 4 * a.itemSize);
      a.needsUpdate = true;
    }
    if (this.smery) { this.smery.mesh.visible = this.sipky; if (this.sipky && t - this.sipkyV > 120) { this.sipkyV = t; this.smery.update(this.hladina, this.krajina.w, this.krajina.h); } }
    this.mat.uniforms.uTime!.value = t / 1000;
    if (this.rychlost > 0 && t - this.hlaseno > 500) { this.hlaseno = t; this.zprava(); }
    // Dokud se něco hýbe nebo se vlní moře, kreslí se dál; prázdná suchá síť počítač nezatěžuje.
    if (this.rychlost > 0 && (teren.plyne || teren.okoli === 'more' || teren.prameny.size > 0 || teren.dest > 0 || water.volume() > 0.01 || (this.krajina.ohen && !this.krajina.ohen.idle))) this.S.draw();
  }
}
