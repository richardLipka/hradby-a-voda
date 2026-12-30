import * as THREE from 'three';

const MAX_DROPS = 5000;
const BOX = 34;
const TOP = 14;

/** Padající déšť nebo sníh kolem místa, kam se kamera dívá. Jen obraz; vodu přidává simulace. */
export class Rain {
  readonly lines: THREE.LineSegments;
  private readonly mat: THREE.ShaderMaterial;

  constructor() {
    const pos = new Float32Array(MAX_DROPS * 6);
    const end = new Float32Array(MAX_DROPS * 2);
    for (let i = 0; i < MAX_DROPS; i++) {
      const p = [Math.random(), Math.random(), Math.random()];
      pos.set([...p, ...p], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tail', new THREE.BufferAttribute(end, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uSnow: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uLight: { value: 1 }, uWind: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */ `
        attribute float tail;
        uniform float uTime;
        uniform float uSnow;
        uniform vec3 uCenter;
        uniform vec2 uWind;
        varying float vFade;
        void main() {
          vec3 p;
          p.y = fract(position.y - uTime * (0.9 + 0.3 * position.x) * mix(1.0, 0.13, uSnow)) * ${TOP.toFixed(1)} - 0.2;
          p.xz = uCenter.xz + (fract(position.xz - uCenter.xz / ${BOX.toFixed(1)}) - 0.5) * ${BOX.toFixed(1)};
          // Vločka je krátká a při pádu se kolébá, kapka je dlouhá čárka.
          p.xz += uSnow * 0.35 * vec2(sin(uTime * 0.9 + position.z * 40.0), cos(uTime * 0.7 + position.x * 40.0));
          p.y += tail * mix(0.55, 0.05, uSnow);
          p.x += tail * mix(0.06, 0.05, uSnow);
          // Vítr srážky nakloní.
          p.xz -= uWind * p.y * mix(0.55, 1.4, uSnow);
          vFade = mix(1.0 - tail, 1.6, uSnow);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vFade;
        uniform float uLight;
        void main() { gl_FragColor = vec4(uLight * vec3(0.80, 0.88, 0.95) + 0.12 * step(1.5, vFade), 0.10 + 0.45 * vFade); }`,
    });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 4;
  }

  update(time: number, center: THREE.Vector3, rate: number, snow = false, light = 1, wind: readonly [number, number] = [0, 0]): void {
    (this.mat.uniforms.uWind!.value as THREE.Vector2).set(wind[0], wind[1]);
    this.mat.uniforms.uLight!.value = 0.35 + 0.65 * light;
    this.mat.uniforms.uSnow!.value = snow ? 1 : 0;
    this.lines.visible = rate > 0;
    // Druhá odmocnina: i mrholení je vidět a průtrž obraz nezaplaví.
    this.lines.geometry.setDrawRange(0, 2 * Math.min(MAX_DROPS, Math.round(Math.sqrt(rate / 0.008) * MAX_DROPS * (snow ? 2 : 1))));
    this.mat.uniforms.uTime!.value = time;
    (this.mat.uniforms.uCenter!.value as THREE.Vector3).copy(center);
  }

  dispose(): void { this.lines.geometry.dispose(); this.mat.dispose(); }
}
