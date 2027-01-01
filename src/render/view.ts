import { climbSpot } from '../sim/climbs';
import { roofClimbSpot } from '../sim/roofClimbs';
import { MosaicAtlas, tileMaterial } from './mosaicAtlas';
import { isPassage, isWaterGate, waterGateTop } from '../sim/walls';
import * as THREE from 'three';
import { spotOf } from '../sim/homes';
import { DIRS, LEVEL_H, MAX_LEVEL, MIN_LEVEL, SEA_LEVEL, SUB } from '../sim/constants';
import type { Shape } from '../sim/shaping';
import type { World } from '../sim/world';
import { hash, Surface } from './meshBuilder';
import { FireView } from './fireView';
import { fireWeather } from '../sim/fuel';
import { Rain } from './rain';
import { hingeAtA, spanOf } from '../sim/bridges';
import { viaductTop } from './viaductModel';
import { deckOf } from '../sim/viaducts';
import { Works } from './works';
import { drawSurfaces } from './surfaces';
import { type Figure, Figures } from './figures';
import { Shots } from './shots';
import { type Flag, Flags } from './flags';
import { flagSpot } from './flagSpot';
import { rockGeometry, structuresMeshes } from './structureModels';
import { quayModel } from './quayModel';
import { ROAD_FRAGMENT, ROAD_VERTEX, roadGeometry, tileCells } from './roadModel';
import { snowOnTop } from './snow';
import { Arrows } from './arrows';
import { Daylight } from './daylight';
import { MEADOW, SOIL_SURFACE } from './groundLook';
import { ClutterView } from './clutterView';
import { cutAt, houseHeight, unitBase } from '../sim/houses';
import { Forest } from './forest';
import { waterMaterial } from './waterMaterial';
import { WaterSurface } from './waterSurface';
import { doMapy, jeKriva, obrys, odVysky, rozdel, ven, zpet } from './krivka';

const FAR_SEA = 200;

/** Kamera obíhající kolem bodu na mapě. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
  readonly target = new THREE.Vector3();
  yaw = Math.PI / 4;
  pitch = 0.82;
  distance = 34;

  apply(world: World): void {
    if (jeKriva()) [this.target.x, this.target.z] = doMapy(this.target.x, this.target.z);
    else {
      this.target.x = THREE.MathUtils.clamp(this.target.x, 0, world.w);
      this.target.z = THREE.MathUtils.clamp(this.target.z, 0, world.h);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, 0.25, 1.5);
    this.distance = THREE.MathUtils.clamp(this.distance, 5, 95);
    // Střed pohledu zvolna sleduje kopce a údolí.
    const want = 0.8 + 0.8 * Math.max(0, world.ground(...zpet(this.target.x, this.target.z) ?? [world.w / 2, world.h / 2]) - 1.2);
    this.target.y += (want - this.target.y) * 0.08;
    const c = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * c * this.distance,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * c * this.distance,
    );
    // Do kopce se kamera nezaboří.
    const p = this.camera.position;
    const [x, z] = zpet(p.x, p.z) ?? [-1, -1];
    if (x > 0 && z > 0 && x < world.w && z < world.h) p.y = Math.max(p.y, world.ground(x, z) + 1);
    this.camera.lookAt(this.target);
  }

  /** Přepne objektiv mezi pohledem shora a pohledem očí. */
  setEyes(on: boolean): void {
    this.camera.fov = on ? 70 : 32;
    this.camera.near = on ? 0.03 : 0.5;
    this.camera.updateProjectionMatrix();
  }

  /** Posun v rovině mapy vzhledem k natočení kamery. */
  pan(right: number, forward: number): void {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.target.x += right * c - forward * s;
    this.target.z += -right * s - forward * c;
  }
}

/** Vykreslení jednoho světa. Při změně mapy se zahodí a vytvoří znovu. */
export class View {
  readonly group = new THREE.Group();
  showArrows = true;
  /** Mají se překreslit stíny? Po stavbě či kácení hned, kvůli chodcům nejvýš dvacetkrát za sekundu. */
  shadowsDirty = true;
  private shadowTimer = 0;
  private readonly surface: WaterSurface;
  private readonly waterGeo = new THREE.BufferGeometry();
  private readonly ambient = new THREE.HemisphereLight('#cfe4f5', '#6d6a4e', 1.5);
  private readonly sun = new THREE.DirectionalLight('#fff1d8', 2.6);
  readonly day = new Daylight(this.sun, this.ambient);
  private readonly snow = this.day.snow;
  private readonly waterMat = waterMaterial(this.day.beam);
  /** Kreslené tašky, omítka, kvádry a tráva; dají se kdykoli vypnout. */
  private readonly drawn = { value: 1 };
  private readonly solidMat = snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true }), this.snow, undefined, this.day.lamps, this.drawn);
  /** Větve jehličnanů udrží sníh i na strmých plochách. */
  private readonly treeMat = snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true }), this.snow, 0.17);
  /** Na lidech sníh neleží. */
  private readonly figures = new Figures(() => this.world.rules.combat.sides);
  /** Střely a obrysy míst pro oddíl. */
  readonly shots = new Shots();
  private readonly flags = new Flags(() => this.world.rules.combat.sides);
  private camera: THREE.Camera = new THREE.PerspectiveCamera();
  private season = '';
  private readonly terrain: THREE.Mesh;
  private readonly terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** Cesty a dlažba: vrstva nad terénem, kreslí se po něm a před vodou. */
  private readonly roads: THREE.Mesh;
  private readonly roadMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  /** Po buňkách: R = vlhkost půdy, terén podle ní tmavne; G = kde není sníh (vyšlapaná cesta, voda); B = spáleniště. */
  private readonly wetness: THREE.DataTexture;
  private wetTimer = 0;
  private readonly rain = new Rain();
  private readonly fires: FireView;
  private readonly structures: THREE.Mesh;
  /** Vzory mozaik a jimi obložené stěny. */
  private readonly atlas = new MosaicAtlas();
  private readonly tiles = new THREE.Mesh(new THREE.BufferGeometry(), tileMaterial(this.atlas));
  private readonly quays: THREE.Mesh;
  readonly forest: Forest;
  private readonly rocks: THREE.InstancedMesh;
  private readonly arrows: Arrows;
  private readonly springs = new THREE.Group();
  /** Postava, která poslouchá příkazy; svítí pod ní kroužek. */
  active: ReadonlySet<number> = new Set();
  /** Úroveň a životy vidět u všech postav. */
  set unitMarks(on: boolean) { this.figures.all = on; }
  private readonly units = new Map<number, Figure>();
  private readonly clutter: ClutterView;
  private readonly works: Works;
  private readonly seen = { clutter: -1, worn: -1, terrain: -1, structures: -1, trees: -1, rocks: -1, sources: -1, soils: -1, roads: -1, lakes: -1, fire: -1, units: -1 };
  private arrowTimer = 0;
  private waterTick = -1;
  private waterTime = 0;

  constructor(private readonly world: World) {
    this.surface = new WaterSurface(world);
    this.forest = new Forest(world, this.treeMat);
    this.clutter = new ClutterView(world, this.solidMat);
    this.works = new Works(world, this.solidMat);
    this.fires = new FireView({ spot: (t, u, v) => [(t % world.w) + u, Math.floor(t / world.w) + v], ground: (x, z) => world.ground(x, z), place: ven });
    const { nx, ny } = world.water;
    this.wetness = new THREE.DataTexture(new Uint8Array(nx * ny * 4), nx, ny, THREE.RGBAFormat);
    this.wetness.minFilter = this.wetness.magFilter = THREE.LinearFilter;
    this.wetness.unpackAlignment = 1;
    // Cestu je i pod sněhem trochu poznat.
    for (const [mat, road, most] of [[this.terrainMat, false, '1.0'], [this.roadMat, true, '0.8']] as const) {
      mat.customProgramCacheKey = () => `zeme-${road}`;
      mat.onBeforeCompile = (s) => {
        s.uniforms.uWet = { value: this.wetness };
        s.uniforms.uSnow = this.snow;
        if (road) s.uniforms.uMosaic = { value: this.atlas.texture };
        s.uniforms.uSize = { value: new THREE.Vector2(world.w, world.h) };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uSize;\nvarying vec2 vCell;\nvarying float vUp;' + (road ? `\n${ROAD_VERTEX.head}` : ''))
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCell = position.xz / uSize;\nvUp = normal.y;\n${road ? ROAD_VERTEX.body : ''}`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWet;\nuniform vec2 uSize;\nuniform float uSnow;\nvarying vec2 vCell;\nvarying float vUp;' + (road ? ROAD_FRAGMENT.head : ''))
          .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
            ${road ? ROAD_FRAGMENT.body : ''}
            vec3 cell = texture2D(uWet, vCell).rgb;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.52, 0.56, 0.62), cell.r);
            // Spáleniště je černé, na dlažbě zbudou jen saze.
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.018, 0.016) + 0.10 * diffuseColor.rgb, ${road ? '0.4' : '0.88'} * cell.b);
            if (uSnow > 0.0) {
              // Udusaný sníh šedne a teprve hodně prošlapaná cesta ukáže zem. Na strmém útesu se neudrží.
              vec2 tile = floor(vCell * uSize);
              float light = mod(tile.x + tile.y, 2.0) > 0.5 ? 0.965 : 1.0;
              vec3 white = mix(vec3(0.87, 0.90, 0.94), vec3(0.60, 0.64, 0.70), smoothstep(0.0, 0.7, cell.g)) * light;
              float cover = ${most} * (1.0 - 0.8 * cell.b) * uSnow * smoothstep(0.5, 0.72, vUp) * (1.0 - 0.9 * smoothstep(0.45, 1.0, cell.g));
              // Prošlapaná zem je rozbahněná; plná jednička je dno pod vodou, tam bláto není.
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.13, 0.07), 0.75 * uSnow * smoothstep(0.5, 0.9, cell.g) * (1.0 - smoothstep(0.94, 0.97, cell.g)));
              diffuseColor.rgb = mix(diffuseColor.rgb, white, cover);
            }`);
        // Přidává se naposledy, a tak se kreslí hned na barvu a vlhkost i sníh přijdou až na ni.
        if (!road) drawSurfaces(s, this.drawn);
      };
    }
    this.roads = new THREE.Mesh(new THREE.BufferGeometry(), this.roadMat);
    this.roads.receiveShadow = true;
    this.roads.renderOrder = -1;
    this.terrain = new THREE.Mesh(new THREE.BufferGeometry(), this.terrainMat);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = true;
    this.structures = new THREE.Mesh(new THREE.BufferGeometry(), this.solidMat);
    this.structures.castShadow = true;
    this.structures.receiveShadow = true;
    this.tiles.receiveShadow = true;
    this.quays = new THREE.Mesh(new THREE.BufferGeometry(), this.solidMat);
    this.quays.castShadow = this.quays.receiveShadow = true;

    const dynamic = (a: Float32Array, n: number): THREE.BufferAttribute => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.waterGeo.setAttribute('position', dynamic(this.surface.pos, 3));
    this.waterGeo.setAttribute('data', dynamic(this.surface.data, 4));
    this.waterGeo.setIndex(new THREE.BufferAttribute(this.surface.index, 1));
    const water = new THREE.Mesh(this.waterGeo, this.waterMat);
    water.frustumCulled = false;
    water.renderOrder = 1;

    this.rocks = new THREE.InstancedMesh(rockGeometry(), this.solidMat, world.w * world.h);
    this.rocks.castShadow = true;
    this.rocks.receiveShadow = true;
    this.rocks.frustumCulled = false;
    this.arrows = new Arrows(world.w * world.h);

    const { sun } = this;
    sun.target.position.set(world.w / 2, 0, world.h / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    this.reach();
    sun.shadow.camera.far = 120;
    sun.shadow.normalBias = 0.04;
    this.group.add(sun, sun.target, this.ambient, this.day.view.group);
    this.group.add(this.terrain, this.roads, this.structures, this.tiles, this.quays, this.clutter.group, this.works.group, this.forest.group, this.rocks, this.springs, water, this.arrows.mesh, this.sea, this.rain.lines, this.fires.group, this.figures.group, this.shots.group, this.flags.group);
    this.sea.add(this.farSea());
  }

  private readonly sea = new THREE.Group();

  /** Stíny pokryjí celou mapu, i když ji ohyb roztáhne. */
  private reach(): void {
    const { w, h } = this.world;
    const { camera } = this.sun.shadow;
    const r = jeKriva() ? Math.max(...obrys().map(([x, z]) => Math.hypot(x - w / 2, z - h / 2))) * 1.04 + 1 : Math.max(w, h) * 0.75;
    camera.left = camera.bottom = -r;
    camera.right = camera.top = r;
    camera.updateProjectionMatrix();
  }

  /** Mapa dostala jiný ohyb: modely zůstanou, přepočítá se jen to, co leží v obraze. */
  bend(): void {
    this.reach();
    this.sea.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.sea.clear();
    this.sea.add(this.farSea());
    this.forest.rebuild();
    this.shadowsDirty = true;
  }

  /** Moře za okrajem mapy, stejný materiál jako voda uvnitř, aby nebyl vidět šev. */
  private farSea(): THREE.Object3D {
    const { w, h } = this.world;
    const pos: number[] = [];
    const data: number[] = [];
    const quad = (x0: number, z0: number, x1: number, z1: number): void => {
      for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) { pos.push(x!, SEA_LEVEL, z!); data.push(0.88, 0, 0, 0); }
    };
    const flat: { material?: THREE.Material } = {};
    if (jeKriva()) {
      // Kolem křivého břehu: velká plocha s dírou ve tvaru mapy. Leží už v obraze, takže se neohýbá.
      const shape = new THREE.Shape([[-FAR_SEA, -FAR_SEA], [w + FAR_SEA, -FAR_SEA], [w + FAR_SEA, h + FAR_SEA], [-FAR_SEA, h + FAR_SEA]].map(([x, z]) => new THREE.Vector2(x, z)));
      shape.holes.push(new THREE.Path(obrys().map(([x, z]) => new THREE.Vector2(x, z))));
      const s = new THREE.ShapeGeometry(shape);
      const at = s.getAttribute('position');
      const ix = s.index!.array;
      for (let i = 0; i < ix.length; i += 3) for (const k of [0, 2, 1]) { const n = ix[i + k]!; pos.push(at.getX(n), SEA_LEVEL, at.getY(n)); data.push(0.88, 0, 0, 0); }
      s.dispose();
      const m = this.waterMat.clone();
      m.uniforms = this.waterMat.uniforms;
      m.defines = { ROVNE: '' };
      flat.material = m;
    } else {
    quad(-FAR_SEA, -FAR_SEA, w + FAR_SEA, 0);
    quad(-FAR_SEA, h, w + FAR_SEA, h + FAR_SEA);
    quad(-FAR_SEA, 0, 0, h);
    quad(w, 0, w + FAR_SEA, h);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('data', new THREE.Float32BufferAttribute(data, 4));
    const sea = new THREE.Mesh(g, flat.material ?? this.waterMat);
    sea.renderOrder = 1;
    // Dno má pod mapou díru, protože jezera sahají hlouběji než moře.
    const bed = new THREE.Mesh(g.clone().translate(0, -1.001 - SEA_LEVEL, 0), new THREE.MeshLambertMaterial({ color: '#6f7257' }));
    if (flat.material) (bed.material as THREE.Material).defines = { ROVNE: '' };
    bed.geometry.computeVertexNormals();
    const o = new THREE.Group();
    o.add(bed, sea);
    return o;
  }

  set drawings(on: boolean) { this.drawn.value = on ? 1 : 0; }

  /** Trojúhelníky všech staveb, od kterých se při chůzi odráží hráč. */
  get solid(): ArrayLike<number> {
    const parts = [this.structures.geometry.getAttribute('position')?.array as Float32Array | undefined ?? new Float32Array(), ...this.clutter.solid];
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  }

  /** Připraví rostliny pro pohled kamery; volá se těsně před kreslením. */
  aim(camera: THREE.PerspectiveCamera, height: number): void { this.camera = camera; this.day.view.follow(camera); this.forest.update(camera, height, this.shadowsDirty); }

  update(dt: number, time: number, center: THREE.Vector3): void {
    const { rev } = this.world;
    const { seen } = this;
    const terrain = seen.terrain !== rev.terrain;
    const turned = this.season !== this.world.climate.season;
    if (turned) {
      this.season = this.world.climate.season;
      this.wetTimer = 0;
    }
    if (terrain || turned || seen.soils !== rev.soils) {
      this.terrain.geometry.dispose();
      this.terrain.geometry = terrainGeometry(this.world);
    }
    // Stavba na cestě ji zakryje a brána zase ukáže; podle dlažby si domy vybírají průčelí a podloubí.
    if (terrain || seen.roads !== rev.roads || seen.structures !== rev.structures) {
      this.roads.geometry.dispose();
      this.roads.geometry = rozdel(roadGeometry(this.world));
      this.atlas.need(this.world.laidMosaics().map((m) => this.world.mosaics.indexOf(m.design)), this.world.mosaics);
      this.roads.visible = this.roads.geometry.getAttribute('position').count > 0;
    }
    if (terrain || seen.structures !== rev.structures || seen.roads !== rev.roads) {
      this.structures.geometry.dispose();
      this.tiles.geometry.dispose();
      this.quays.geometry.dispose();
      this.quays.geometry = rozdel(quayModel(this.world).build());
      const { solid, tiles } = structuresMeshes(this.world);
      this.structures.geometry = rozdel(solid);
      this.tiles.geometry = rozdel(tiles);
      const layers = this.tiles.geometry.getAttribute('aMosaic').array;
      this.tiles.visible = layers.length > 0;
      const used = new Set<number>();
      for (let i = 2; i < layers.length; i += 3) used.add(layers[i]!);
      this.atlas.need(used, this.world.mosaics);
      this.surface.refreshTerrain();
      this.waterTick = -1;
    }
    this.clutter.update(time);
    if (terrain || turned || seen.trees !== rev.trees) this.forest.rebuild();
    if (terrain || seen.rocks !== rev.rocks) this.rebuildRocks();
    if (terrain || seen.sources !== rev.sources) this.rebuildSprings();
    if (this.works.update(dt, time)) this.shadowsDirty = true;
    this.shadowTimer -= dt;
    if (turned || (Object.keys(rev) as (keyof typeof rev)[]).some((k) => seen[k] !== rev[k])) this.shadowsDirty = true;
    else if (this.shadowTimer <= 0 && this.world.units.some((u) => u.path.length > 0 || u.working || this.walking(u.id, u.x, u.y))) this.shadowsDirty = true;
    if (this.shadowsDirty) this.shadowTimer = 0.05;
    Object.assign(seen, rev);

    // Hladina se přepočítá nejvýš 30× za sekundu, i když hra běží čtyřnásobnou rychlostí.
    if (this.waterTick === -1 || (this.waterTick !== this.world.tick && time - this.waterTime > 0.03)) {
      this.waterTime = time;
      this.waterTick = this.world.tick;
      this.surface.update();
      this.waterGeo.setDrawRange(0, this.surface.quads * 6);
      for (const [name, n] of [['position', 12], ['data', 16]] as const) {
        const a = this.waterGeo.getAttribute(name) as THREE.BufferAttribute;
        a.clearUpdateRanges();
        const { changed, start } = this.surface;
        // Sousední bloky leží v poli hned za sebou, pošlou se najednou.
        for (let i = 0; i < changed.length; i++) {
          const from = start[changed[i]!]!;
          while (i + 1 < changed.length && changed[i + 1] === changed[i]! + 1) i++;
          a.addUpdateRange(from * n, (start[changed[i]! + 1]! - from) * n);
        }
        if (changed.length > 0) a.needsUpdate = true;
      }
    }
    this.waterMat.uniforms.uTime!.value = time;
    this.updateWeather(dt, time, center);

    this.arrowTimer -= dt;
    this.arrows.mesh.visible = this.showArrows;
    if (this.arrowTimer <= 0 && this.showArrows) { this.arrowTimer = 0.12; this.arrows.update(this.surface, this.world.w, this.world.h); }
    this.springs.children.forEach((c, i) => {
      const s = this.world.sources[i];
      if (!s) return;
      const y = this.world.water.surface(this.world.cellAt(s.x + 0.5, s.y + 0.5));
      c.children[1]!.position.y = y - c.position.y + 0.55 + Math.sin(time * 2.4 + i) * 0.06;
      c.children[1]!.rotation.y = time;
    });
    this.updateUnits(dt, time);
  }

  private updateWeather(dt: number, time: number, center: THREE.Vector3): void {
    const { rain } = this.world.climate;
    const { sky, moved } = this.day.update(dt, this.world.rules, this.world.climate, this.waterMat.uniforms.uLight!.value as THREE.Color);
    if (moved) this.shadowsDirty = true;
    const { to, wind } = fireWeather(this.world.climate);
    this.fires.update(time, this.world.fire, [to[0] * wind, to[1] * wind], sky.light);
    this.updateFlags(dt, time, [to[0] * wind, to[1] * wind]);
    this.rain.update(time, center, rain, this.world.snowing, sky.light, [to[0] * wind, to[1] * wind]);
    const winter = this.world.climate.season === 'winter';
    this.wetTimer -= dt;
    if (this.wetTimer > 0) return;
    this.wetTimer = 0.2;
    const { moisture, capacity, depth, sea, n } = this.world.water;
    const { tracks } = this.world;
    const out = this.wetness.image.data as Uint8Array;
    // Vlhká zem tmavne podle nasycení; skála jen tam, kde po ní právě teče voda.
    for (let i = 0; i < n; i++) {
      out[4 * i + 1] = !winter ? 0 : sea[i] || depth[i]! > 0.02 ? 255 : 240 * tracks[i]!;
      out[4 * i] = 255 * Math.max(capacity[i]! > 0 ? Math.min(1, moisture[i]! / capacity[i]!) : 0, Math.min(0.8, depth[i]! * 250));
    }
    this.paintScorch(out);
    this.wetness.needsUpdate = true;
  }

  private scorchSeen = 0;
  /** Spáleniště má roztřepený okraj. */
  private paintScorch(out: Uint8Array): void {
    const { fire, water: { nx, n }, w } = this.world;
    if (!fire || fire.scorchRev === this.scorchSeen) return;
    this.scorchSeen = fire.scorchRev;
    for (let i = 0; i < n; i++) { const s = fire.scorch[Math.floor(i / nx / SUB) * w + Math.floor((i % nx) / SUB)]!; out[4 * i + 2] = s === 0 ? 0 : 255 * Math.min(1, s * (0.75 + 0.5 * hash(i, 5))); }
  }

  private rebuildRocks(): void {
    let n = 0;
    const { world } = this;
    world.rocks.forEach((amount, t) => {
      if (amount <= 0) return;
      const x = (t % world.w) + 0.5;
      const z = Math.floor(t / world.w) + 0.5;
      const m = new THREE.Matrix4().makeRotationY(hash(t) * 6).scale(new THREE.Vector3(1.1, 1.1, 1.1));
      this.rocks.setMatrixAt(n++, m.setPosition(x, world.ground(x, z), z));
    });
    this.rocks.count = n;
    this.rocks.instanceMatrix.needsUpdate = true;
  }

  private rebuildSprings(): void {
    this.springs.clear();
    const stone = new THREE.MeshLambertMaterial({ color: '#8f9296' });
    const drop = new THREE.MeshLambertMaterial({ color: '#4db4ff', emissive: '#145a94' });
    for (const s of this.world.sources) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.07, 5, 9).rotateX(Math.PI / 2), stone);
      const size = 0.08 + 0.07 * Math.min(1.6, s.rate);
      g.position.set(s.x + 0.5, this.world.ground(s.x + 0.5, s.y + 0.5), s.y + 0.5);
      g.add(ring, new THREE.Mesh(new THREE.OctahedronGeometry(size).scale(1, 1.5, 1), drop));
      this.springs.add(g);
    }
  }

  /** Obraz jednotky ještě dojíždí na místo, kde v simulaci už stojí. */
  private walking(id: number, x: number, y: number): boolean {
    const p = this.units.get(id)?.root.position;
    return !p || Math.abs(p.x - x) + Math.abs(p.z - y) > 0.004;
  }

  /** Vlajky na budovách, ve kterých někdo je. Kdo kde je, stačí zjistit čtyřikrát za sekundu. */
  private updateFlags(dt: number, time: number, wind: [number, number]): void {
    this.flagTimer -= dt;
    if (this.flagTimer <= 0) {
      this.flagTimer = 0.25;
      const { world } = this;
      const { terrain, structures, roads } = world.rev;
      const rev = `${terrain},${structures},${roads}`;
      if (rev !== this.poleRev) { this.poleRev = rev; this.poles.clear(); }
      const list: Flag[] = [];
      for (const { place, side } of world.army.holders().values()) {
        let at = this.poles.get(place.key);
        if (at === undefined) this.poles.set(place.key, at = flagSpot(world, place.key % world.w, Math.floor(place.key / world.w)));
        if (at) list.push({ x: at.x, y: at.h, z: at.y, side, size: at.size });
      }
      if (this.flags.set(list)) this.shadowsDirty = true;
    }
    this.flags.update(time, wind);
  }
  private flagTimer = 0;
  private poleRev = '';
  private readonly poles = new Map<number, ReturnType<typeof flagSpot>>();

  private updateUnits(dt: number, time: number): void {
    const { army } = this.world;
    const here = new Set(this.world.units.map((u) => u.id));
    for (const [id, v] of this.units) if (!here.has(id)) { this.figures.drop(v, army.fallen(id)); this.units.delete(id); this.shadowsDirty = true; }
    if (this.figures.update(dt)) this.shadowsDirty = true;
    this.shots.update(army.battle);
    for (const u of this.world.units) {
      let v = this.units.get(u.id);
      const side = army.side(u);
      const raised = v !== undefined && v.rank < army.rank(u);
      if (v && (v.side !== side || v.rank !== army.rank(u))) { this.figures.drop(v, false); v = undefined; }
      if (!v) {
        v = this.figures.make(u.kind, side, army.rank(u));
        v.root.position.set(u.x, v.floor = this.world.unitHeight(u), u.y);
        this.units.set(u.id, v);
        if (raised) this.figures.promote(v);
        this.shadowsDirty = true;
      }
      // V domě není vidět; na střechu nebo do lodžie rovnou vyjde, neproletí zdí.
      const hidden = army.brawls(u) || (u.home !== undefined && spotOf(this.world, u.home) === null);
      if (v.root.visible === hidden || (u.home && Math.hypot(v.root.position.x - u.x, v.root.position.z - u.y) > 0.05)) {
        v.root.visible = !hidden;
        v.root.position.set(u.x, v.floor = this.world.unitHeight(u), u.y);
        this.shadowsDirty = true;
      }
      if (hidden) continue;
      // Simulace běží po krocích, obraz ji plynule dohání.
      const k = 1 - Math.exp(-dt * 18);
      // Na schodišti u hradby obraz obejde schody, i když jednotka přechází přímo.
      const stairs = u.roof ? roofClimbSpot(this.world, u.x, u.y) : climbSpot(this.world, u.x, u.y);
      const [ax, az] = [(stairs?.x ?? u.x) - v.root.position.x, (stairs?.y ?? u.y) - v.root.position.z];
      v.root.position.x += ax * k;
      v.root.position.z += az * k;
      const moving = u.path.length > 0;
      if (moving) v.phase += dt * 11;
      // Po schodech ve věži stoupá plynule, na zemi se drží přesně terénu.
      const floor = stairs?.h ?? this.world.unitHeight(u, v.root.position.x, v.root.position.z);
      v.floor = u.up || Math.abs(v.floor - floor) > 0.3 ? v.floor + (floor - v.floor) * Math.min(1, dt * 7) : floor;
      v.root.position.y = v.floor + (moving && v.legs.length === 0 ? Math.abs(Math.sin(v.phase)) * 0.045 : 0);
      const want = stairs && Math.hypot(ax, az) > 0.004 ? -Math.atan2(az, ax) : -Math.atan2(u.heading[1], u.heading[0]);
      const diff = Math.atan2(Math.sin(want - v.root.rotation.y), Math.cos(want - v.root.rotation.y));
      v.root.rotation.y += diff * Math.min(1, dt * 12);
      this.figures.act(v, army, u, u.working, moving, dt, time);
      this.figures.mark(v, this.active.has(u.id), army.health(u), this.camera, army.ready(u), army.fights(u));
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.DirectionalLight) o.dispose();
    });
    this.forest.dispose();
    this.waterMat.dispose();
    this.solidMat.dispose();
    this.figures.dispose();
    this.shots.dispose();
    this.flags.dispose();
    this.treeMat.dispose();
    this.terrainMat.dispose();
    this.roads.geometry.dispose();
    this.roadMat.dispose();
    this.tiles.geometry.dispose();
    (this.tiles.material as THREE.Material).dispose();
    this.atlas.texture.dispose();
    this.wetness.dispose();
    this.fires.dispose();
    this.rain.dispose();
    this.day.view.dispose();
  }
}

const GRASS = [new THREE.Color('#6f8f4a'), new THREE.Color('#7a9a4c'), new THREE.Color('#86a251'), new THREE.Color('#94a75b'), new THREE.Color('#a3a968'), new THREE.Color('#b0ab7c')];
const ROCKY = new THREE.Color('#96918a');
const PEAK = new THREE.Color('#d9dadb');
const LOW = new THREE.Color('#5d6a45');
const CLIFF = new THREE.Color('#857a6b');
const DIRT = new THREE.Color('#93825a');
const SAND = new THREE.Color('#c9b98a');
const SEABED = new THREE.Color('#6f7257');

function terrainGeometry(world: World): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  /** Povrch každého bodu podle půdy; strmé travnaté svahy a vysoké hory jsou skalnaté. */
  const kinds: number[] = [];
  const kindOf = (x: number, y: number): Surface => {
    const k = world.corners(x, y);
    const [low, range] = [Math.min(...k) / LEVEL_H, Math.round((Math.max(...k) - Math.min(...k)) / LEVEL_H)];
    if (!world.isLand(x, y)) return range < 4 ? Surface.Sand : Surface.Rock;
    const soil = world.soils[world.tile(x, y)]!;
    if (soilColors[soil] !== null) return SOIL_SURFACE[world.soilIds[soil]!] ?? Surface.Plain;
    return range < 3 && low < 9 ? Surface.Grass : Surface.Rock;
  };
  const soilColors = world.soilIds.map((id) => { const s = world.rules.soils[id]!.color; return s === null ? null : new THREE.Color(s); });
  const known = new Map<number, THREE.Color>();
  const colorOf = (x: number, y: number): THREE.Color => {
    const old = known.get(world.tile(x, y));
    if (old) return old;
    const c = new THREE.Color();
    const k = world.corners(x, y);
    const range = Math.round((Math.max(...k) - Math.min(...k)) / LEVEL_H);
    const mean = (k[0] + k[1] + k[2] + k[3]) / 4 / LEVEL_H;
    if (!world.isLand(x, y)) c.copy(mean > -1.05 && range < 4 ? SAND : mean < -1.5 ? SEABED : CLIFF);
    else {
      const high = THREE.MathUtils.clamp((mean - 5) / 5, 0, 1);
      const soil = soilColors[world.soils[world.tile(x, y)]!]!;
      if (soil) c.copy(soil).multiplyScalar(1 - 0.05 * range);
      else {
        c.copy(GRASS[Math.max(0, Math.min(5, Math.round(mean)))]!).multiply(MEADOW[world.climate.season]);
        if (mean < 0) c.lerp(LOW, Math.min(1, -mean / 6));
        if (range === 2) c.lerp(DIRT, 0.35);
        else if (range >= 3) c.lerp(CLIFF, range === 3 ? 0.7 : 0.95);
        c.lerp(ROCKY, high * 0.8);
      }
      c.lerp(PEAK, THREE.MathUtils.clamp((mean - 9) / 6, 0, 1) * 0.7);
    }
    // jemná šachovnice, aby byly čtverce čitelné
    c.multiplyScalar(((x + y) % 2 ? 0.96 : 1.03) * (0.97 + 0.06 * hash(x, y)));
    // Čtverec se zdí se dělí po polovinách buněk, aby šel uprostřed kolmo uříznout.
    known.set(world.tile(x, y), c);
    return c;
  };
  /** Proužek terénu podél hradby má barvu volného čtverce na své straně, takže jíl z příkopu nepřesáhne pod zdí na druhou. */
  const besideColor = (x: number, y: number, u: number, v: number): THREE.Color => {
    const [sx, sy] = [Math.sign(u - 0.5), Math.sign(v - 0.5)];
    const near = Math.abs(u - 0.5) > Math.abs(v - 0.5) ? [[sx, 0], [0, sy]] : [[0, sy], [sx, 0]];
    for (const [dx, dy] of [...near, [sx, sy]]) if (world.isLand(x + dx!, y + dy!) && !world.isCut(x + dx!, y + dy!) && !world.structureAt(x + dx!, y + dy!)) return colorOf(x + dx!, y + dy!);
    return colorOf(x, y);
  };
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const own = colorOf(x, y);
      const range = Math.max(...world.corners(x, y)) - Math.min(...world.corners(x, y));
      const kind = kindOf(x, y);
      if (world.isSlanted(x, y)) { slantedTile(world, x, y, (p, side) => { pos.push(...p); const k = side ? besideColor(x, y, ...side) : CLIFF; col.push(k.r, k.g, k.b); kinds.push(side ? kind : Surface.Rock); }); continue; }
      const cut = world.isCut(x, y);
      tileCells(world, x, y, (a, b, d, e, i, j) => {
          const [x0, z0, x1, z1] = [a[0], a[2], d[0], d[2]];
          pos.push(...a, ...e, ...d, ...a, ...d, ...b);
          const c = cut ? besideColor(x, y, (x0 + x1) / 2 - x, (z0 + z1) / 2 - y) : own;
          for (let v = 0; v < 6; v++) { col.push(c.r, c.g, c.b); kinds.push(kind); }
          if (!cut || range === 0) return;
          // Svislá stěna mezi čtvrtinami; oboustranná, protože nižší může být kterákoli.
          const wall = (p: number[], q: number[], ph: number, qh: number): void => {
            if (Math.abs(p[1]! - ph) + Math.abs(q[1]! - qh) < 1e-9) return;
            const p2 = [p[0]!, ph, p[2]!]; const q2 = [q[0]!, qh, q[2]!];
            pos.push(...p, ...q, ...q2, ...p, ...q2, ...p2, ...p, ...q2, ...q, ...p, ...p2, ...q2);
            for (let v = 0; v < 12; v++) { col.push(CLIFF.r, CLIFF.g, CLIFF.b); kinds.push(Surface.Rock); }
          };
          if (i === SUB - 1) wall(b, d, world.groundPart(x, y, 0.5, z0 - y, true, j >= SUB), world.groundPart(x, y, 0.5, z1 - y, true, j >= SUB));
          if (j === SUB - 1) wall(e, d, world.groundPart(x, y, x0 - x, 0.5, i >= SUB, true), world.groundPart(x, y, x1 - x, 0.5, i >= SUB, true));
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSurface', new THREE.BufferAttribute(Uint8Array.from(kinds), 1));
  g.computeVertexNormals();
  return g;
}

/** Čtverec se šikmou hradbou: trojúhelníky nikde nepřekročí její osu a rozdíl výšek po stranách osy zakryje svislá stěna. */
function slantedTile(world: World, x: number, y: number, emit: (p: [number, number, number], /** Kde ve čtverci dílek leží; null = svislá stěna. */ side: [number, number] | null) => void): void {
  const n = SUB * 2;
  const h = (fx: number, fy: number, rx: number, ry: number): number => world.groundBeside(x, y, fx, fy, rx, ry);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [a, b, d, e] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
    for (const t of (i < SUB) === (j < SUB) ? [[a, e, d], [a, d, b]] : [[a, e, b], [b, e, d]]) {
      const [rx, ry] = [0, 1].map((k) => t.reduce((s, q) => s + q[k]!, 0) / 3 / n) as [number, number];
      for (const [u, v] of t) emit([x + u! / n, h(u! / n, v! / n, rx, ry), y + v! / n], [rx, ry]);
    }
  }
  for (const [dx, dy] of DIRS) for (let i = 0; i < SUB; i++) {
    const at = (k: number, o: number): [number, number, number] => { const [fx, fy] = [0.5 + (dx * k) / n, 0.5 + (dy * k) / n]; const [mx, my] = [0.5 + (dx * (i + 0.5)) / n, 0.5 + (dy * (i + 0.5)) / n]; return [x + fx, h(fx, fy, mx - dy * o, my + dx * o), y + fy]; };
    const [p, q, p2, q2] = [at(i, 0.01), at(i + 1, 0.01), at(i, -0.01), at(i + 1, -0.01)];
    if (Math.abs(p[1] - p2[1]) + Math.abs(q[1] - q2[1]) < 1e-9) continue;
    for (const v of [p, q, q2, p, q2, p2, p, q2, q, p, p2, q2]) emit(v, null);
  }
}


/** Zvýraznění čtverců a bodů mřížky pod nástrojem. */
export class Overlay {
  readonly group = new THREE.Group();
  private readonly lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#fff3b0', depthTest: false, transparent: true, opacity: 0.9 }));
  private readonly points = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#ffcf4a', size: 9, sizeAttenuation: false, depthTest: false }));

  private readonly wire = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#9fe8ff', depthTest: false, transparent: true, opacity: 0.75 }));
  private shape: Shape | null = null;

  /** Drátěný náhled budoucího terénu: mřížka tam, kde se změní, a obrys hradeb, které přibudou. */
  preview(world: World, shape: Shape | null): void {
    if (shape === this.shape) return;
    this.shape = shape;
    this.wire.visible = shape !== null;
    if (!shape) return;
    const W = world.w + 1;
    const now = new Map(shape.verts.map((v, i) => [v, shape.levels[i]! * LEVEL_H]));
    const y = (vx: number, vy: number): number => now.get(vy * W + vx) ?? world.vertexHeight(vx, vy);
    const l: number[] = [];
    const edges = new Set<number>();
    for (const v of now.keys()) {
      const [vx, vy] = [v % W, Math.floor(v / W)];
      for (const e of [v * 2, v * 2 + 1, ...(vx > 0 ? [(v - 1) * 2] : []), ...(vy > 0 ? [(v - W) * 2 + 1] : [])]) edges.add(e);
    }
    for (const e of edges) {
      const v = e >> 1;
      const [ax, ay] = [v % W, Math.floor(v / W)];
      const [bx, by] = e & 1 ? [ax, ay + 1] : [ax + 1, ay];
      if (bx <= world.w && by <= world.h) l.push(ax, y(ax, ay) + 0.03, ay, bx, y(bx, by) + 0.03, by);
    }
    for (const t of shape.walls ?? []) {
      const [tx, ty] = [t % world.w, Math.floor(t / world.w)];
      const c = [[tx, ty], [tx + 1, ty], [tx + 1, ty + 1], [tx, ty + 1]] as const;
      const top = Math.max(...c.map(([a, b]) => y(a, b))) + 0.7;
      c.forEach((a, i) => { const b = c[(i + 1) % 4]!; l.push(a[0], top, a[1], b[0], top, b[1], a[0], y(a[0], a[1]), a[1], a[0], top, a[1]); });
    }
    this.wire.geometry.dispose();
    this.wire.geometry = new THREE.BufferGeometry();
    this.wire.geometry.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
  }

  private gridKey = '';
  private readonly net = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#4d5a33', transparent: true, opacity: 0.45 }));
  /** Čáry mezi čtverci po celé pevnině. */
  showGrid(world: World, on: boolean): void {
    this.net.visible = on;
    const key = on ? `${world.rev.terrain},${world.w},${world.h}` : '';
    if (!on || (this.gridOf === world && key === this.gridKey)) return;
    [this.gridOf, this.gridKey] = [world, key];
    const l: number[] = [];
    for (let y = 1; y < world.h; y++) for (let x = 1; x < world.w; x++) for (const [a, b] of [[x + 1, y], [x, y + 1]] as const) if (a < world.w && b < world.h) l.push(x, world.vertexHeight(x, y) + 0.03, y, a, world.vertexHeight(a, b) + 0.03, b);
    this.net.geometry.dispose();
    this.net.geometry = new THREE.BufferGeometry();
    this.net.geometry.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
  }
  private gridOf: World | null = null;

  constructor() {
    this.net.frustumCulled = this.net.visible = false;
    this.group.add(this.net);
    this.lines.renderOrder = this.points.renderOrder = 5;
    this.lines.frustumCulled = this.points.frustumCulled = false;
    this.wire.renderOrder = 5;
    this.wire.frustumCulled = false;
    this.wire.visible = false;
    this.group.add(this.lines, this.points, this.wire);
  }

  /** deck: výška mostovky, na které má obrys ležet místo na zemi. */
  set(world: World, tiles: number[], verts: number[], ok = true, deck = -Infinity): void {
    const l: number[] = [];
    const y = (vx: number, vy: number): number => Math.max(deck, world.vertexHeight(vx, vy)) + 0.02;
    for (const t of tiles) {
      const tx = t % world.w;
      const ty = Math.floor(t / world.w);
      const c = [[tx, ty], [tx + 1, ty], [tx + 1, ty + 1], [tx, ty + 1]] as const;
      const h = world.corners(tx, ty).map((v) => Math.max(deck, v) + 0.02);
      c.forEach((a, i) => { const j = (i + 1) % 4; const b = c[j]!; l.push(a[0], h[i]!, a[1], b[0], h[j]!, b[1]); });
    }
    const p = verts.flatMap((v) => { const vx = v % (world.w + 1); const vy = Math.floor(v / (world.w + 1)); return [vx, y(vx, vy), vy]; });
    (this.lines.material as THREE.LineBasicMaterial).color.set(ok ? '#fff3b0' : '#ff7a5c');
    for (const [o, a] of [[this.lines, l], [this.points, p]] as const) {
      o.geometry.dispose();
      o.geometry = new THREE.BufferGeometry();
      o.geometry.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
      o.visible = a.length > 0;
    }
  }
}

/** Kde paprsek protne terén s danými úrovněmi. Při tažení kopce se tak míří na původní zem, ne na svah, který právě roste. */
export function pickLevels(world: World, levels: ArrayLike<number>, ray: THREE.Ray): THREE.Vector3 | null {
  if (ray.direction.y >= -0.01) return null;
  const p = new THREE.Vector3();
  for (let t = odVysky(ray, MAX_LEVEL * LEVEL_H); ; t += 0.05) {
    ray.at(t, p);
    if (p.y < MIN_LEVEL * LEVEL_H) return null;
    if (p.x < 0 || p.z < 0 || p.x >= world.w || p.z >= world.h) continue;
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    const [a, b] = [p.x - x, p.z - y];
    const v = y * (world.w + 1) + x;
    const u = v + world.w + 1;
    if (p.y <= ((levels[v]! * (1 - a) + levels[v + 1]! * a) * (1 - b) + (levels[u]! * (1 - a) + levels[u + 1]! * a) * b) * LEVEL_H) return p;
  }
}

/** Vršek zavřených vodních vrat. Ve dně mají spáru, kterou prosakuje voda, ale myš jí projít nesmí. */
function shutTop(world: World, x: number, z: number): number {
  const [tx, ty] = [Math.floor(x), Math.floor(z)];
  const s = world.structureAt(tx, ty);
  if (!s || s.open || !isWaterGate(s) || !isPassage(s)) return -Infinity;
  return Math.abs((s.dir === 0 ? z - ty : x - tx) - 0.5) <= (s.walkway ? 0.2 : 0.1) ? waterGateTop(world, tx, ty) : -Infinity;
}
/** Vršek mostu nad bodem: spuštěná mostovka, nebo zvednutá u závěsu. */
function bridgeTop(world: World, x: number, z: number): number {
  const s = world.structureAt(Math.floor(x), Math.floor(z));
  const span = s?.type === 'bridge' ? spanOf(world, Math.floor(x), Math.floor(z), s.size, s.dir) : null;
  if (!s || !span) return world.deckAt(x, z) ?? -Infinity;
  const t = s.dir === 0 ? x - Math.floor(x) : z - Math.floor(z);
  if (Math.abs((s.dir === 0 ? z - Math.floor(z) : x - Math.floor(x)) - 0.5) > 0.32) return -Infinity;
  if (s.open) return span.a.h + (span.b.h - span.a.h) * t;
  const a = hingeAtA(span);
  return (a ? t : 1 - t) < 0.15 ? (a ? span.a : span.b).h + 1 : -Infinity;
}

/**
 * Kde paprsek kamery protne terén, případně stavby. S houses se míří na celé krajní dílky mostu, na kterém smí stát domy,
 * i když mostovka zabírá jen jejich část.
 */
export function pick(world: World, ray: THREE.Ray, withStructures: boolean, houses = false): THREE.Vector3 | null {
  const p = new THREE.Vector3();
  // Dno pod domem končí u okapu, střecha je ještě výš.
  const roof = (x: number, z: number): number => { const s = world.structureAt(Math.floor(x), Math.floor(z)); return s?.type === 'house' && !s.ruined ? 0.3 : 0; };
  // Dům s vyříznutým přízemím je pro vodu jen podlaha, myš ale trefí celý.
  const hall = (x: number, z: number): number | null => { const [i, j] = [Math.floor(x), Math.floor(z)]; return cutAt(world, i, j, 0) ? unitBase(world, i, j) + houseHeight(world, world.structureAt(i, j)!) + 0.3 : null; };
  const solid = (x: number, z: number): number => { const open = hall(x, z); if (open !== null) return open; const [bed, ground] = [world.water.bed[world.cellAt(x, z)]!, world.ground(x, z)]; return bed > ground + 0.1 ? bed + roof(x, z) : ground; };
  const height = (x: number, z: number): number => (withStructures ? Math.max(world.ground(x, z), world.water.bed[world.cellAt(x, z)]!, solid(x, z), bridgeTop(world, x, z), shutTop(world, x, z)) : world.ground(x, z));
  if (ray.direction.y >= -0.01) return null;
  let t = odVysky(ray, MAX_LEVEL * LEVEL_H + 2);
  for (let i = 0; i < 8000; i++, t += 0.03) {
    ray.at(t, p);
    if (p.y < MIN_LEVEL * LEVEL_H - 0.2) return null;
    if (p.x < 0 || p.z < 0 || p.x >= world.w || p.z >= world.h) continue;
    if (p.y <= height(p.x, p.z)) return p;
    // Most přes údolí je jen deska, pod ní se dá mířit na zem.
    const over = withStructures || houses ? world.viaductAt(Math.floor(p.x), Math.floor(p.z)) : null;
    if (!over) continue;
    const deck = deckOf(over, p.x, p.z);
    const top = Math.max(withStructures ? viaductTop(world, p.x, p.z) : -Infinity, houses && world.spanRule(over).houses && over.tiers === 1 ? deck : -Infinity);
    if (p.y <= top && p.y > deck - 0.3) return p;
  }
  return null;
}
