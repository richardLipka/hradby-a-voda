import * as THREE from 'three';
import { SHELTERED } from './meshBuilder';
import { type Drawn, drawSurfaces } from './surfaces';

/** Barvy skel: za prvními se svítí celou noc, za druhými jen večer, za třetími nikdy. Ve dne se skoro neliší. */
export const PANES = ['#2f3c46', '#343d44', '#2a3842'].map((c) => new THREE.Color(c));
export const FLAME = new THREE.Color('#ffd98a');
/** Světla v noci: x = okna na celou noc a lucerny, y = okna jen na večer. */
export interface Lamps { value: THREE.Vector2 }

/** Přidá materiálu sníh na všech plochách, které míří vzhůru: střechy, ochozy, skály, větve. steep: jak strmá plocha ho ještě udrží (0 = svislá). */
export function snowOnTop<T extends THREE.Material>(mat: T, snow: { value: number }, steep = 0.28, lamps?: Lamps, drawn?: Drawn): T {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uSnow = snow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        vec3 upward = objectNormal;
        #ifdef USE_INSTANCING
          upward = mat3(instanceMatrix) * upward;
        #endif
        vUp = normalize(mat3(modelMatrix) * upward).y;${drawn ? `
        // Pod střechu nesněží.
        if (aSurface > ${SHELTERED}.0 - 0.5) vUp = -1.0;` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;')
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.90, 0.94), uSnow * smoothstep(${steep.toFixed(2)}, ${(steep + 0.32).toFixed(2)}, vUp));`);
    if (drawn) drawSurfaces(s, drawn);
    if (!lamps) return;
    s.uniforms.uLamps = lamps;
    s.uniforms.uPanes = { value: [PANES[0], PANES[1], FLAME] };
    // Sklo a plamen se poznají podle přesné barvy, takže okna nepotřebují vlastní síť.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uLamps;\nuniform vec3 uPanes[3];')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (distance(vColor.rgb, uPanes[0]) < 0.0025) totalEmissiveRadiance += vec3(1.0, 0.52, 0.17) * uLamps.x;
        else if (distance(vColor.rgb, uPanes[1]) < 0.0025) totalEmissiveRadiance += vec3(0.95, 0.44, 0.12) * uLamps.y;
        else if (distance(vColor.rgb, uPanes[2]) < 0.0025) totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * uLamps.x;`);
  };
  // Bez vlastního klíče by si three.js spletl dva materiály s různou mezí.
  mat.customProgramCacheKey = () => `snih${steep}${lamps ? 'svetla' : ''}${drawn ? 'kresba' : ''}`;
  return mat;
}
