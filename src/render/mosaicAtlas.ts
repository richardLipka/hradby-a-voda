import * as THREE from 'three';
import { DEFAULT_MOSAIC, MAX_MOSAICS, mosaicImage, mosaicPeriod, type Mosaic, type P2, sameMosaic, WALL_LAYERS, wallMosaic } from '../sim/mosaic';

const SIZE = 256;

/** Vzor na zdi: vrstva textury a rozměr opakování, když je rozteč hvězd jeden čtverec. */
export interface Paint { layer: number; period: P2 }
const paints = new Map<number, Paint>();
/** Nástěnný vzor číslo i; vrstvy za vzory dlažby. */
export function wallPaint(i: number): Paint {
  let p = paints.get(i);
  if (!p) paints.set(i, p = { layer: MAX_MOSAICS + i, period: mosaicPeriod(wallMosaic(i)) });
  return p;
}

/** Všechny vzory mapy v jedné vrstvené textuře: napřed dlažby, za nimi zásoba pro stěny. Vrstva se spočítá, až když ji něco potřebuje. */
export class MosaicAtlas {
  readonly texture = new THREE.DataArrayTexture(new Uint8Array(SIZE * SIZE * 4 * (MAX_MOSAICS + WALL_LAYERS)), SIZE, SIZE, MAX_MOSAICS + WALL_LAYERS);
  private readonly done = new Map<number, Mosaic>();

  constructor() {
    const t = this.texture;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
  }

  need(layers: Iterable<number>, floors: readonly Mosaic[]): void {
    for (const k of new Set(layers)) {
      const m = k < MAX_MOSAICS ? floors[k] ?? DEFAULT_MOSAIC : wallMosaic(k - MAX_MOSAICS);
      const old = this.done.get(k);
      if (old && sameMosaic(old, m)) continue;
      this.done.set(k, m);
      (this.texture.image.data as Uint8Array).set(mosaicImage(m, SIZE), k * SIZE * SIZE * 4);
      this.texture.needsUpdate = true;
    }
  }
}

/** Materiál obkladů: barvu bere z vrstvené textury, světlo a stín jako zdi okolo. */
export function tileMaterial(atlas: MosaicAtlas): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uMosaic = { value: atlas.texture };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMosaic;\nvarying vec3 vMosaic;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMosaic = aMosaic;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray uMosaic;\nvarying vec3 vMosaic;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = texture(uMosaic, vec3(vMosaic.xy, floor(vMosaic.z + 0.5))).rgb;');
  };
  mat.customProgramCacheKey = () => 'obklad';
  return mat;
}
