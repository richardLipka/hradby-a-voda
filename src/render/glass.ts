import * as THREE from 'three';

/** Průhledné tabule skla mezi kůly citrusových zahrad. Kreslí se zvlášť, protože ostatní modely průhledné nejsou. Používá ho klasická hra i křivá síť. */
export class GlassView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  constructor() {
    const mat = new THREE.MeshLambertMaterial({ color: '#cfe8ee', emissive: '#4f6a72', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }
  /** Seznamy bodů po trojúhelnících. */
  show(parts: readonly (readonly number[])[]): void {
    const p = parts.flat();
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.BufferGeometry();
    this.mesh.visible = p.length > 0;
    if (p.length === 0) return;
    this.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.mesh.geometry.computeVertexNormals();
  }
}
