import * as THREE from 'three';
import type { Sky } from '../sim/day';

const FAR = 370;
/** Slunce, měsíc a hvězdy; drží se kolem kamery, takže se k nim nejde přiblížit. */
export class SkyView {
  readonly group = new THREE.Group();
  private readonly sun = new THREE.Mesh(new THREE.CircleGeometry(11, 28), new THREE.MeshBasicMaterial({ color: '#fff3c4', depthWrite: false }));
  private readonly moon = new THREE.Mesh(new THREE.CircleGeometry(8, 28), new THREE.MeshBasicMaterial({ color: '#e8edf5', depthWrite: false }));
  private readonly stars: THREE.Points;

  constructor() {
    const pos: number[] = [];
    for (let i = 0; i < 700; i++) {
      // Zlatá spirála s posunem: rovnoměrně po obloze, ale bez viditelné mřížky.
      const y = 0.02 + 0.98 * ((i * 0.7548) % 1);
      const f = i * 2.39996 + Math.sin(i * 12.9) * 2;
      const r = Math.sqrt(1 - y * y);
      pos.push(Math.cos(f) * r * FAR * 1.01, y * FAR * 1.01, Math.sin(f) * r * FAR * 1.01);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 1.8, sizeAttenuation: false, transparent: true, depthWrite: false }));
    // Obloha na mapě neleží, takže se s ní neohýbá.
    for (const o of [this.sun, this.moon, this.stars]) { o.frustumCulled = false; (o.material as THREE.Material).defines = { ROVNE: '' }; this.group.add(o); }
  }

  update(sky: Sky, clouds: number): void {
    const clear = 1 - clouds;
    this.sun.visible = !sky.night && clear > 0.55;
    this.moon.visible = sky.night && clear > 0.55;
    const o = sky.night ? this.moon : this.sun;
    o.position.set(...sky.dir).multiplyScalar(FAR);
    // Při východu a západu kotouč klesne až za obzor, i když stíny zůstanou konečné.
    o.position.y -= FAR * 0.16 * sky.low;
    (this.sun.material as THREE.MeshBasicMaterial).color.set('#fff3c4').lerp(new THREE.Color('#ff9a4a'), sky.low);
    const m = this.stars.material as THREE.PointsMaterial;
    m.opacity = Math.max(0, 1 - sky.light * 1.4) * clear;
    this.stars.visible = m.opacity > 0.02;
  }

  follow(camera: THREE.Camera): void {
    this.group.position.copy(camera.position);
    for (const o of [this.sun, this.moon]) o.quaternion.copy(camera.quaternion);
  }

  dispose(): void { for (const o of [this.sun, this.moon, this.stars]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}
