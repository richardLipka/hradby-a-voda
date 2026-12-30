import * as THREE from 'three';

/** Vzhled vody: mělká je průhledná, hluboká tmavší, rychlá pění. Vlnky unáší skutečný tok ze simulace. */
export function waterMaterial(sun: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uSun: { value: sun }, uLight: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec4 data;
      varying vec4 vData;
      varying vec3 vPos;
      #include <logdepthbuf_pars_vertex>
      void main() {
        vData = data;
        vPos = position;
        #ifdef KRIVKA
          if (krivPlati()) { mat2 J; vec2 q = krivBod(position.xz, J); vPos.xz = q; vData.zw = J * data.zw; }
          gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
          return;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSun;
      uniform vec3 uLight;
      varying vec4 vData;
      varying vec3 vPos;

      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float ripple(vec2 p) { return noise(p * 5.0 + uTime * 0.25) * 0.6 + noise(p * 11.0 - uTime * 0.35) * 0.4; }
      // Dvě fáze posunuté o půl periody: vlnky plynou s tokem a nikdy se neroztrhnou.
      float flowing(vec2 p, vec2 flow) {
        float a = fract(uTime * 0.7), b = fract(uTime * 0.7 + 0.5);
        return mix(ripple(p - flow * a), ripple(p - flow * b + 3.7), abs(a * 2.0 - 1.0));
      }

      void main() {
        float depth = vData.x;
        float speed = vData.y;
        vec2 flow = vData.zw * min(1.0, 1.4 / max(speed, 0.001));
        vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
        if (n.y < 0.0) n = -n;
        vec2 p = vPos.xz + vec2(vPos.y * 0.6);
        float e = 0.03;
        float h = flowing(p, flow);
        // Svislý vodopád: pěna stéká dolů po stěně.
        if (n.y < 0.25) {
          vec2 side = normalize(vec2(-n.z, n.x) + 1e-5);
          if (side.x + side.y * 1.37 < 0.0) side = -side; // stejný směr pro celou stěnu
          h = noise(vec2(dot(vPos.xz, side) * 13.0, vPos.y * 2.2 + uTime * 4.0)) * 0.75 + 0.2;
        }
        float strength = 0.10 + 0.22 * clamp(speed, 0.0, 1.5);
        vec3 bump = vec3(h - flowing(p + vec2(e, 0.0), flow), 0.0, h - flowing(p + vec2(0.0, e), flow));
        n = normalize(n + bump * strength / e * 0.12);

        vec3 view = normalize(cameraPosition - vPos);
        float thick = 1.0 - exp(-depth * 2.4);
        vec3 shallow = vec3(0.12, 0.46, 0.55);
        vec3 deep = vec3(0.01, 0.12, 0.30);
        vec3 col = mix(shallow, deep, thick) * (0.55 + 0.55 * max(dot(n, uSun), 0.0));
        float fres = pow(1.0 - max(dot(n, view), 0.0), 4.0);
        col = mix(col, vec3(0.55, 0.70, 0.82), 0.05 + 0.55 * fres);
        col += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(uSun + view)), 0.0), 140.0) * 0.6;

        float foam = smoothstep(0.7, 2.6, speed) * smoothstep(0.42, 0.72, h);
        foam += 0.35 * (1.0 - smoothstep(0.0, 0.05, depth)) * smoothstep(0.5, 0.7, h);
        col = mix(col, vec3(0.88, 0.94, 0.97), clamp(foam, 0.0, 0.85));

        col *= uLight;
        // Tenká vrstva musí být vidět i na svahu, úplný okraj se ale rozplyne do země.
        float alpha = smoothstep(0.0, 0.035, depth) * mix(0.62, 0.93, thick);
        gl_FragColor = vec4(col, max(alpha, clamp(foam, 0.0, 0.7) * smoothstep(0.0, 0.01, depth)));
        #include <colorspace_fragment>
      }`,
  });
}
