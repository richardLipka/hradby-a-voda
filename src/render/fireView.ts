import * as THREE from 'three';
import { BUILDING, type Fire, GROUND, LAYERS, ROOF } from '../sim/fire';
import { hash } from './meshBuilder';

/** Odkud se bere místo plamenů; stejné pro rovnou i křivou mapu. */
export interface FirePlace {
  /** Náhodné místo v buňce; u a v jsou zlomky 0 až 1. */
  spot(cell: number, u: number, v: number): [number, number];
  /** Výška země v místě. */
  ground(x: number, z: number): number;
  /** Kam se místo mapy nakreslí. */
  place(x: number, z: number): readonly [number, number];
}
const MAX_FLAMES = 5000;
const MAX_PUFFS = 1400;
const SPARKS = 160;
const SPARK_LIFE = 1.7;

/** Kapka plamene: špička nahoře, patka u země. */
function flameShape(): THREE.BufferGeometry {
  return new THREE.LatheGeometry([[0, 0], [0.3, 0.1], [0.36, 0.26], [0.27, 0.5], [0.13, 0.76], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
}
const HEAD = /* glsl */ `
  attribute vec3 aAt;
  attribute vec4 aData;
  uniform float uTime;
  uniform vec2 uWind;`;

/** Plameny, kouř a jiskry. Pohyb počítá grafická karta, z hry se čte jen to, kde právě hoří. */
export class FireView {
  readonly group = new THREE.Group();
  private readonly uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLight: { value: 1 } };
  private readonly flames: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly smoke: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly sparks: THREE.Points;
  private seen = -1;
  private of: Fire | null = null;
  private lastSpark = -1;
  private spark = 0;

  constructor(private readonly at: FirePlace) {
    const { uniforms } = this;
    this.flames = this.mesh(flameShape(), MAX_FLAMES, new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `${HEAD}
        varying float vUp; varying vec3 vN; varying vec3 vView;
        void main() {
          float t = uTime * (5.0 + 2.0 * fract(aData.y * 7.3)) + aData.y * 40.0;
          float up = position.y;
          float tall = aData.z * (0.82 + 0.18 * sin(t * 1.7) + 0.1 * sin(t * 3.1));
          vec3 p = vec3(position.x * aData.x, up * tall, position.z * aData.x);
          p.xz += up * up * (0.16 * aData.x * vec2(sin(t), cos(t * 0.8)) + uWind * 0.55 * tall);
          vUp = up;
          vec4 world = vec4(aAt + p, 1.0);
          vN = normalize(vec3(normal.x, normal.y * 0.4, normal.z));
          vView = normalize(cameraPosition - world.xyz);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        varying float vUp; varying vec3 vN; varying vec3 vView;
        void main() {
          // Komiksové pruhy: žluté jádro, oranžový plášť, červený okraj.
          float k = abs(dot(normalize(vN), vView)) * (1.15 - 0.75 * vUp);
          gl_FragColor = vec4(k > 0.62 ? vec3(1.0, 0.93, 0.55) : k > 0.34 ? vec3(1.0, 0.68, 0.16) : vec3(0.95, 0.36, 0.10), 1.0);
        }`,
    }));
    this.smoke = this.mesh(new THREE.IcosahedronGeometry(1, 1), MAX_PUFFS, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `${HEAD}
        varying float vFade; varying float vUp; varying float vDark;
        void main() {
          float t = fract(uTime * (0.16 + 0.06 * fract(aData.y * 5.7)) + aData.y);
          float size = aData.x * mix(0.35, 1.25, t);
          vec3 p = aAt + position * size;
          p.y += aData.z * t;
          p.xz += uWind * aData.z * t * 1.6 + 0.25 * t * vec2(sin(aData.y * 50.0 + uTime * 0.6), cos(aData.y * 31.0 + uTime * 0.5));
          vFade = smoothstep(0.0, 0.18, t) * (1.0 - t);
          vUp = normal.y;
          vDark = aData.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLight;
        varying float vFade; varying float vUp; varying float vDark;
        void main() {
          vec3 c = mix(vec3(0.86, 0.85, 0.83), vec3(0.42, 0.40, 0.39), vDark);
          gl_FragColor = vec4(c * (vUp > 0.1 ? 1.0 : 0.86) * (0.35 + 0.65 * uLight), 0.42 * vFade);
        }`,
    }));
    this.smoke.renderOrder = 3;
    const g = new THREE.BufferGeometry();
    for (const [name, n] of [['position', 3], ['aTo', 3], ['aStart', 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(SPARKS * n).fill(name === 'aStart' ? -1e6 : 0), n).setUsage(THREE.DynamicDrawUsage));
    this.sparks = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aTo; attribute float aStart;
        uniform float uTime;
        varying float vT;
        void main() {
          vT = (uTime - aStart) / ${SPARK_LIFE.toFixed(1)};
          float t = clamp(vT, 0.0, 1.0);
          vec3 p = mix(position, aTo, t);
          p.y += (0.5 + 0.22 * distance(position.xz, aTo.xz)) * 4.0 * t * (1.0 - t);
          p.x += 0.12 * sin(t * 14.0 + aStart * 7.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_PointSize = vT < 0.0 || vT > 1.0 ? 0.0 : max(2.0, 90.0 / gl_Position.w);
          if (vT < 0.0 || vT > 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vT;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(r < 0.25 ? vec3(1.0, 0.93, 0.6) : vec3(1.0, 0.55, 0.15), 1.0 - 0.6 * vT);
        }`,
    }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 4;
    this.group.add(this.flames, this.smoke, this.sparks);
    this.group.visible = false;
  }

  private mesh(shape: THREE.BufferGeometry, max: number, mat: THREE.ShaderMaterial): THREE.Mesh<THREE.InstancedBufferGeometry> {
    const g = new THREE.InstancedBufferGeometry();
    g.index = shape.index;
    g.setAttribute('position', shape.getAttribute('position'));
    g.setAttribute('normal', shape.getAttribute('normal'));
    for (const [name, n] of [['aAt', 3], ['aData', 4]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    return m;
  }

  /** Vrátí, jestli se něco hýbe a má se kreslit dál. wind = směr, kam fouká, krát síla; light = denní světlo. */
  update(time: number, fire: Fire | null, wind: readonly [number, number], light: number): boolean {
    const { uTime, uWind, uLight } = this.uniforms;
    uTime.value = time % 10000;
    uWind.value.set(wind[0], wind[1]);
    uLight.value = light;
    if (fire !== this.of) { this.of = fire; this.seen = -1; this.lastSpark = fire ? (fire.sparks[fire.sparks.length - 1]?.id ?? -1) : -1; }
    if (fire && fire.rev !== this.seen) { this.seen = fire.rev; this.rebuild(fire); this.launch(fire, uTime.value); }
    const on = fire !== null && this.flames.geometry.instanceCount > 0;
    this.group.visible = fire !== null;
    return on;
  }

  private rebuild(fire: Fire): void {
    const list = [...fire.flames()];
    const each = list.length > 1200 ? 2 : list.length > 500 ? 3 : 5;
    const [fa, fd, sa, sd] = [this.flames, this.smoke].flatMap((m) => [m.geometry.getAttribute('aAt').array, m.geometry.getAttribute('aData').array]) as [Float32Array, Float32Array, Float32Array, Float32Array];
    let [n, s] = [0, 0];
    const puffs = list.length > 500 ? 1 : 2;
    for (const { cell, layer, flame, fuel } of list) {
      if (!fuel) continue;
      const strong = 0.35 + 0.65 * flame;
      const power = Math.min(1.5, 0.5 + 0.35 * fuel.heat);
      for (let i = 0; i < each && n < MAX_FLAMES; i++) {
        const seed = hash(cell * LAYERS + layer, i);
        const spread = layer === GROUND ? 0.92 : layer === BUILDING || layer === ROOF ? 0.78 : 0.5;
        const [x, z] = this.at.spot(cell, 0.5 + (hash(cell, layer, i * 2 + 5) - 0.5) * spread, 0.5 + (hash(cell, layer, i * 2 + 6) - 0.5) * spread);
        // Tráva hoří u země, strom v koruně, dům v oknech a na střeše.
        const y = this.at.ground(x, z) + fuel.y + (layer === GROUND ? 0 : fuel.tall * (layer === ROOF ? 0.2 + 0.5 * seed : layer === BUILDING ? (i < 2 ? 0.08 : 0.6 + 0.2 * seed) : 0.15 + 0.6 * (i / each)));
        const size = strong * power * (layer === GROUND ? 0.27 : 0.42) * (0.7 + 0.6 * seed);
        const [X, Z] = this.at.place(x, z);
        fa.set([X, y - 0.03, Z], n * 3);
        fd.set([size, seed, size * (layer === GROUND ? 1.15 : 1.75), 0], n * 4);
        n++;
      }
      // Tráva čoudí jen občas, dům pořádně.
      for (let i = 0; i < (layer === GROUND && fuel.heat < 1.2 ? (hash(cell, 77) < 0.35 ? 1 : 0) : puffs + (layer === ROOF ? 1 : 0)) && s < MAX_PUFFS; i++) {
        const [x, z] = this.at.spot(cell, 0.3 + 0.4 * hash(cell, i, 91), 0.3 + 0.4 * hash(cell, i, 92));
        const [X, Z] = this.at.place(x, z);
        sa.set([X, this.at.ground(x, z) + fuel.y + fuel.tall * 0.7 + 0.1, Z], s * 3);
        sd.set([strong * (layer === GROUND ? 0.28 : 0.5) * power, hash(cell * LAYERS + layer, i, 93), layer === GROUND ? 1.8 : 3.4, layer === GROUND ? 0.15 : 0.75], s * 4);
        s++;
      }
    }
    for (const [m, k] of [[this.flames, n], [this.smoke, s]] as const) {
      m.geometry.instanceCount = k;
      for (const name of ['aAt', 'aData']) { const a = m.geometry.getAttribute(name) as THREE.InstancedBufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
    }
  }

  /** Nové jiskry vyletí. */
  private launch(fire: Fire, now: number): void {
    const g = this.sparks.geometry;
    let any = false;
    for (const { from, to, id } of fire.sparks) {
      if (id <= this.lastSpark) continue;
      this.lastSpark = id;
      const [a, b] = [this.at.place(from[0], from[2]), this.at.place(to[0], to[2])];
      g.getAttribute('position').array.set([a[0], from[1], a[1]], this.spark * 3);
      g.getAttribute('aTo').array.set([b[0], to[1], b[1]], this.spark * 3);
      g.getAttribute('aStart').array[this.spark] = now + 0.3 * hash(id, 3);
      this.spark = (this.spark + 1) % SPARKS;
      any = true;
    }
    if (any) for (const n of ['position', 'aTo', 'aStart']) g.getAttribute(n).needsUpdate = true;
  }

  dispose(): void { for (const m of [this.flames, this.smoke, this.sparks]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
