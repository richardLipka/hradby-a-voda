import * as THREE from 'three';
import { ven } from './krivka';
import type { Season } from '../sim/rules';
import type { TreeState, World } from '../sim/world';
import { hash } from './meshBuilder';
import { type Lod, LODS } from './plantParts';
import { looksSeasonal, plantHeight, treeGeometry, VARIANTS } from './treeModels';

/** Od kolika bodů výšky na obrazovce se kreslí plný model, menší a ještě menší; pod posledním jen obrys. */
export const LOD_PIXELS = [85, 40, 19] as const;
/** Podoba se změní, až když je rostlina o tolik za hranicí, jinak by na ní při pohybu kamery blikala. */
const SLACK = 0.08;
/** Stíny kreslí úsporná podoba, na obrysu stínu to není poznat. */
const SHADOW_LOD = 2;
/** Od téhle podoby mají všechny rostliny téže velikosti společný tvar: liší se natočením a ušetří se kreslicí volání. */
const SHARED_LOD = 2;

/** Podoba pro rostlinu vysokou px bodů; was je ta dosavadní. */
export function lodFor(px: number, was: number): Lod {
  let lod = 0;
  while (lod < LOD_PIXELS.length && px < LOD_PIXELS[lod]! * (was <= lod ? 1 - SLACK : 1 + SLACK)) lod++;
  return lod as Lod;
}

/** Při pohybu kamery se výběr obnovuje nejvýš takhle často (ms); okraj záběru má proto rezervu MARGIN podle vzdálenosti. */
const REFRESH = 60;
const MARGIN = 0.07;

interface Look { species: string; size: number; variant: number; state: TreeState; season: Season | ''; forest: boolean; burnt: boolean }
interface Item { look: string; far: string; matrix: Float32Array; tint: THREE.Color; x: number; y: number; z: number; r: number; tall: number; lod: number }
interface Batch { mesh: THREE.InstancedMesh; room: number; n: number }

/**
 * Všechny rostliny na mapě. Pro každý snímek vybere jen ty v záběru a každé přidělí
 * podobu podle toho, jak velká je na obrazovce.
 */
export class Forest {
  readonly group = new THREE.Group();
  /** Vypnuté = všude plné modely; slouží k porovnání rychlosti. */
  thrifty = true;
  /** Při chůzi se hráč rozhlíží rychle, výběr se proto obnovuje v každém snímku. */
  brisk = false;
  private readonly near = new THREE.Group();
  private readonly shade = new THREE.Group();
  private readonly geo = new Map<string, THREE.BufferGeometry>();
  private readonly looks = new Map<string, Look>();
  private readonly batches = new Map<string, Batch>();
  private items: Item[] = [];
  private season: Season | '' = '';
  private stale = true;
  private readonly seenCamera = new THREE.Matrix4();
  private seenScale = 0;
  private seenAt = 0;

  /** depth = rostliny už mají místo v obraze a ohyb se jich netýká; stín pak kreslí tenhle materiál. */
  constructor(private readonly world: World, private readonly mat: THREE.Material, private readonly depth?: THREE.Material) { this.group.add(this.near, this.shade); }

  /** Znovu přečte rostliny ze světa. */
  rebuild(): void {
    const { world } = this;
    const { season } = world.climate;
    if (season !== this.season) {
      // Modely minulého období už nejsou potřeba.
      this.season = season;
      for (const [key, b] of this.batches) if (key.includes('*')) { b.mesh.removeFromParent(); b.mesh.dispose(); this.batches.delete(key); }
      for (const [key, g] of this.geo) if (key.includes('*')) { g.dispose(); this.geo.delete(key); }
      this.looks.clear();
    }
    this.items = [];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const shadows = new Map<string, Item[]>();
    world.trees.forEach((list, t) => {
      for (const tree of list) {
        const alive = looksSeasonal(tree.state);
        const forest = !!tree.forest && tree.state !== 'stump';
        const name = (variant: number): string => {
          // Hvězdička označí modely, které platí jen pro jedno období.
          const key = `${tree.species}|${tree.size}|${variant}|${tree.state}|${alive ? '*' : ''}|${forest ? 'les' : ''}${tree.burnt ? '|uhel' : ''}`;
          if (!this.looks.has(key)) this.looks.set(key, { species: tree.species, size: tree.size, variant, state: tree.state, season: alive ? season : '', forest, burnt: tree.burnt === true });
          return key;
        };
        const x = (t % world.w) + 0.5 + tree.ox;
        const z = Math.floor(t / world.w) + 0.5 + tree.oy;
        const y = world.ground(x, z);
        // Zasazená velikost platí přesně, u starších map se trochu liší sama.
        const s = tree.scale ?? 0.88 + 0.28 * hash(tree.seed, 1);
        const sy = tree.scale ?? s * (0.9 + 0.2 * hash(tree.seed, 3));
        m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, hash(tree.seed, 2) * Math.PI * 2), new THREE.Vector3(s, sy, s));
        const l = 0.86 + 0.26 * hash(tree.seed, 4);
        const tall = Math.max(0.12, (tree.state === 'stump' ? 0.12 : plantHeight(world.rules.trees[tree.species]!, tree.size)) * sy);
        const item: Item = {
          look: name(tree.seed % VARIANTS), far: name(0), matrix: new Float32Array(m.elements),
          tint: new THREE.Color(l * (0.95 + 0.12 * hash(tree.seed, 5)), l, l * 0.96), x, y: y + tall / 2, z, r: tall * 0.75 + 0.15, tall, lod: 0,
        };
        // Viditelnost a podrobnost se posuzují podle místa v obraze.
        if (!this.depth) [item.x, item.z] = ven(x, z);
        this.items.push(item);
        const g = shadows.get(item.look);
        if (g) g.push(item); else shadows.set(item.look, [item]);
      }
    });
    for (const c of this.shade.children) (c as THREE.InstancedMesh).userData.total = 0;
    for (const [look, items] of shadows) {
      const b = this.batch(look, SHADOW_LOD, items.length, true);
      items.forEach((it, i) => b.mesh.instanceMatrix.array.set(it.matrix, i * 16));
      b.mesh.userData.total = items.length;
      b.mesh.instanceMatrix.clearUpdateRanges();
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    this.stale = true;
  }

  /** Vybere podoby pro současný pohled; height je výška plátna v bodech. withShadows = v tomto snímku se kreslí i stíny. */
  update(camera: THREE.PerspectiveCamera, height: number, withShadows: boolean): void {
    this.shade.visible = withShadows;
    camera.updateMatrixWorld();
    const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const scale = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (!this.stale && scale === this.seenScale && view.equals(this.seenCamera)) return;
    const now = performance.now();
    if (!this.brisk && !this.stale && scale === this.seenScale && now - this.seenAt < REFRESH) return;
    this.seenAt = now;
    this.stale = false;
    this.seenScale = scale;
    this.seenCamera.copy(view);
    const { planes } = new THREE.Frustum().setFromProjectionMatrix(view);
    const eye = camera.position;
    for (const b of this.batches.values()) b.n = 0;
    const lists = new Map<string, Item[]>();
    items: for (const it of this.items) {
      const d = Math.hypot(it.x - eye.x, it.y - eye.y, it.z - eye.z);
      const reach = it.r + d * MARGIN;
      for (const { normal, constant } of planes) if (normal.x * it.x + normal.y * it.y + normal.z * it.z + constant < -reach) continue items;
      it.lod = this.thrifty ? lodFor((it.tall * scale) / d, it.lod) : 0;
      const key = `${it.lod}${it.lod >= SHARED_LOD ? it.far : it.look}`;
      const l = lists.get(key);
      if (l) l.push(it); else lists.set(key, [it]);
    }
    for (const [key, list] of lists) {
      const b = this.batch(key.slice(1), Number(key[0]) as Lod, list.length, false);
      b.n = list.length;
      const matrices = b.mesh.instanceMatrix;
      const colors = b.mesh.instanceColor!;
      list.forEach((it, i) => { matrices.array.set(it.matrix, i * 16); colors.setXYZ(i, it.tint.r, it.tint.g, it.tint.b); });
      for (const [a, n] of [[matrices, 16], [colors, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, list.length * n); a.needsUpdate = true; }
    }
    for (const c of this.near.children) { const mesh = c as THREE.InstancedMesh; const { n } = this.batches.get(mesh.name)!; mesh.count = n; mesh.visible = n > 0; }
  }

  /** Kolik rostlin je právě v které podobě. */
  get counts(): number[] {
    const out = Array.from({ length: LODS }, () => 0);
    for (const [key, b] of this.batches) if (!key.startsWith('s')) out[Number(key[0])]! += b.n;
    return out;
  }

  private batch(look: string, lod: Lod, need: number, shadow: boolean): Batch {
    const key = `${shadow ? 's' : ''}${lod}${look}`;
    let b = this.batches.get(key);
    if (b && b.room >= need) return b;
    if (b) { b.mesh.removeFromParent(); b.mesh.dispose(); }
    const room = Math.ceil(need * 1.4) + 4;
    const mesh = new THREE.InstancedMesh(this.model(look, lod), this.mat, room);
    mesh.name = key;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Co je mimo záběr, vyřadila už metoda update.
    mesh.frustumCulled = false;
    if (shadow) {
      mesh.castShadow = true;
      if (this.depth) mesh.customDepthMaterial = this.depth;
      // V obraze není vidět, kreslí se jen do stínové mapy.
      mesh.onBeforeRender = () => { mesh.count = 0; };
      mesh.onBeforeShadow = () => { mesh.count = mesh.userData.total as number; };
      this.shade.add(mesh);
    } else {
      mesh.receiveShadow = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.near.add(mesh);
    }
    b = { mesh, room, n: 0 };
    this.batches.set(key, b);
    return b;
  }

  private model(look: string, lod: Lod): THREE.BufferGeometry {
    const key = `${lod}${look}`;
    let g = this.geo.get(key);
    if (!g) {
      const l = this.looks.get(look)!;
      g = treeGeometry(this.world.rules.trees[l.species]!, l.size, l.variant, l.state, l.season || 'summer', l.forest, lod, l.burnt);
      this.geo.set(key, g);
    }
    return g;
  }

  dispose(): void {
    for (const b of this.batches.values()) b.mesh.dispose();
    for (const g of this.geo.values()) g.dispose();
  }
}
