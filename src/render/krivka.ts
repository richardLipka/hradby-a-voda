import * as THREE from 'three';

/**
 * Ohyb celé mapy: simulace počítá dál na pravidelné síti čtverců a teprve obraz se ohne do křivé mřížky.
 * Grafická karta i procesor počítají tentýž ohyb (dvojnásobně lineární uvnitř dílku), takže myš, kamera a procházka míří přesně na to, co je vidět.
 * Dokud se nezavolá zapni(), nic se nemění a klasická mapa se kreslí jako dřív.
 *
 * „Na mapě“ znamená souřadnice simulace, „v obraze“ ohnuté místo.
 */
export type Bod2 = [number, number];
interface Hledani { x0: number; z0: number; bw: number; bh: number; /** Dílky, které zasahují do okénka 1 × 1 obrazu. */ okna: number[][] }
interface Sit { w: number; h: number; /** Ohnuté rohy dílků po řádcích, x a z za sebou. */ P: Float32Array; hledani: Hledani | null }

let zapnuto = false;
let sit: Sit | null = null;
let posledni = 0;
const uniforms = { uKrivka: { value: null as THREE.DataTexture | null }, uKrivkaSize: { value: new THREE.Vector3(1, 1, 0) } };

export const jeKriva = (): boolean => zapnuto && sit !== null;

const HLAVA = /* glsl */ `
#define KRIVKA
uniform highp sampler2D uKrivka;
uniform vec3 uKrivkaSize;
vec2 krivBod(vec2 p, out mat2 J) {
  vec2 q = clamp(p, vec2(0.0), uKrivkaSize.xy);
  vec2 i = min(floor(q), uKrivkaSize.xy - 1.0);
  vec2 f = q - i;
  ivec2 n = ivec2(i);
  vec2 a = texelFetch(uKrivka, n, 0).rg, b = texelFetch(uKrivka, n + ivec2(1, 0), 0).rg;
  vec2 c = texelFetch(uKrivka, n + ivec2(0, 1), 0).rg, d = texelFetch(uKrivka, n + ivec2(1, 1), 0).rg;
  J = mat2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) + J * (p - q);
}
bool krivPlati() {
  #ifdef ROVNE
    return false;
  #else
    return uKrivkaSize.z > 0.5;
  #endif
}
// Věc s vlastním umístěním (strom, postava, kolo mlýna) se posune a natočí celá, ostatní se ohne.
bool krivPevne(vec3 o) { return dot(o.xz, o.xz) > 1e-6; }
vec2 krivTurn(mat2 J) { return normalize(vec2(J[0][0] + J[1][1], J[0][1] - J[1][0])); }
vec3 krivMisto(vec3 p, vec3 o) {
  if (!krivPlati()) return p;
  mat2 J;
  if (!krivPevne(o)) { vec2 q = krivBod(p.xz, J); return vec3(q.x, p.y, q.y); }
  vec2 q = krivBod(o.xz, J), r = krivTurn(J), d = p.xz - o.xz;
  return vec3(q.x + r.x * d.x - r.y * d.y, p.y, q.y + r.y * d.x + r.x * d.y);
}
vec3 krivNormala(vec3 n, vec3 p, vec3 o) {
  if (!krivPlati()) return n;
  mat2 J;
  bool pevne = krivPevne(o);
  krivBod(pevne ? o.xz : p.xz, J);
  if (pevne) { vec2 r = krivTurn(J); return vec3(r.x * n.x - r.y * n.z, n.y, r.y * n.x + r.x * n.z); }
  vec2 m = inverse(transpose(J)) * n.xz;
  return normalize(vec3(m.x, n.y, m.y));
}
`;
const POCATEK = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 krivO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 krivO = modelMatrix[3].xyz;
#endif
`;

/** Naučí ohyb všechny materiály three.js na stránce. Volá se jednou, dřív než se cokoli nakreslí. */
export function zapni(): void {
  if (zapnuto) return;
  zapnuto = true;
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.logdepthbuf_pars_vertex += HLAVA;
  chunk.project_vertex = /* glsl */ `
    vec4 krivP = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      krivP = instanceMatrix * krivP;
    #endif
    krivP = modelMatrix * krivP;
    { ${POCATEK} krivP.xyz = krivMisto(krivP.xyz, krivO); }
    vec4 mvPosition = viewMatrix * krivP;
    gl_Position = projectionMatrix * mvPosition;`;
  chunk.worldpos_vertex = chunk.worldpos_vertex!.replace(/#endif\s*$/, `{ ${POCATEK} worldPosition.xyz = krivMisto(worldPosition.xyz, krivO); }\n#endif`);
  chunk.defaultnormal_vertex = chunk.defaultnormal_vertex!.replace('transformedNormal = normalMatrix * transformedNormal;', /* glsl */ `transformedNormal = normalMatrix * transformedNormal;
    {
      ${POCATEK}
      vec3 krivN = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);
      transformedNormal = (viewMatrix * vec4(krivNormala(krivN, (modelMatrix * vec4(position, 1.0)).xyz, krivO), 0.0)).xyz;
    }`);
  // Každý materiál dostane data ohybu; vlastní úpravy shaderu, pokud nějaké má, zůstanou.
  const own = new WeakMap<THREE.Material, THREE.Material['onBeforeCompile']>();
  Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
    configurable: true,
    get(this: THREE.Material) {
      const f = own.get(this);
      const both: THREE.Material['onBeforeCompile'] = (s, r) => { f?.call(this, s, r); Object.assign(s.uniforms, uniforms); };
      both.toString = () => f?.toString() ?? 'krivka';
      return both;
    },
    set(this: THREE.Material, f: THREE.Material['onBeforeCompile']) { own.set(this, f); },
  });
  // Obaly věcí platí pro neohnutou mapu, podle nich by mizely věci, které jsou vidět.
  THREE.Frustum.prototype.intersectsObject = () => true;
}

/** Nakreslí něco, co na mapě neleží, třeba náhled v katalogu. */
export function rovne(f: () => void): void {
  const { value } = uniforms.uKrivkaSize;
  const z = value.z;
  value.z = 0;
  try { f(); } finally { value.z = z; }
}

/** Které dílky zasahují do kterého čtverce obrazu. Potřebuje to jen hledání zpátky na mapu, proto se počítá až na požádání. */
function hledani(s: Sit): Hledani {
  if (s.hledani) return s.hledani;
  const { w, h, P } = s;
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]!); x1 = Math.max(x1, P[i]!); z0 = Math.min(z0, P[i + 1]!); z1 = Math.max(z1, P[i + 1]!); }
  [x0, z0] = [Math.floor(x0), Math.floor(z0)];
  const [bw, bh] = [Math.floor(x1) - x0 + 1, Math.floor(z1) - z0 + 1];
  const okna = Array.from({ length: bw * bh }, (): number[] => []);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = [0, 1, w + 1, w + 2].map((o) => 2 * (y * (w + 1) + x + o));
    const [xs, zs] = [c.map((i) => P[i]!), c.map((i) => P[i + 1]!)];
    for (let j = Math.floor(Math.min(...zs)); j <= Math.floor(Math.max(...zs)); j++) for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) okna[(j - z0) * bw + i - x0]!.push(y * w + x);
  }
  return (s.hledani = { x0, z0, bw, bh, okna });
}

/** Nastaví ohnuté rohy dílků mapy w × h. */
export function nastavKrivku(w: number, h: number, P: Float32Array): void {
  sit = { w, h, P, hledani: null };
  posledni = 0;
  if (!zapnuto) return;
  const data = new Float32Array((w + 1) * (h + 1) * 4);
  for (let i = 0; i < P.length / 2; i++) { data[4 * i] = P[2 * i]!; data[4 * i + 1] = P[2 * i + 1]!; }
  uniforms.uKrivka.value?.dispose();
  const t = new THREE.DataTexture(data, w + 1, h + 1, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  uniforms.uKrivka.value = t;
  uniforms.uKrivkaSize.value.set(w, h, 1);
}
/** Zase rovná mapa; potřebují to testy. */
export function zrusKrivku(): void { sit = null; uniforms.uKrivkaSize.value.z = 0; }

/** Rohy dílku: posun počátku a.. d a zlomky v něm. */
function kus(s: Sit, x: number, z: number): { a: Bod2; b: Bod2; c: Bod2; d: Bod2; u: number; v: number; dx: number; dz: number } {
  const [qx, qz] = [Math.min(s.w, Math.max(0, x)), Math.min(s.h, Math.max(0, z))];
  const [i, j] = [Math.min(s.w - 1, Math.floor(qx)), Math.min(s.h - 1, Math.floor(qz))];
  const at = (o: number): Bod2 => { const n = 2 * (j * (s.w + 1) + i + o); return [s.P[n]!, s.P[n + 1]!]; };
  return { a: at(0), b: at(1), c: at(s.w + 1), d: at(s.w + 2), u: qx - i, v: qz - j, dx: x - qx, dz: z - qz };
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Jak se v bodě mapy natáhne a otočí okolí: [∂x/∂x, ∂z/∂x, ∂x/∂z, ∂z/∂z]. */
export function sklon(x: number, z: number): [number, number, number, number] {
  if (!sit) return [1, 0, 0, 1];
  const { a, b, c, d, u, v } = kus(sit, x, z);
  return [mix(b[0] - a[0], d[0] - c[0], v), mix(b[1] - a[1], d[1] - c[1], v), mix(c[0] - a[0], d[0] - b[0], u), mix(c[1] - a[1], d[1] - b[1], u)];
}
/** Bod mapy → místo v obraze. */
export function ven(x: number, z: number): Bod2 {
  if (!sit) return [x, z];
  const { a, b, c, d, u, v, dx, dz } = kus(sit, x, z);
  const at = (k: 0 | 1): number => mix(mix(a[k], b[k], u), mix(c[k], d[k], u), v);
  if (dx === 0 && dz === 0) return [at(0), at(1)];
  const J = sklon(x, z);
  return [at(0) + J[0] * dx + J[2] * dz, at(1) + J[1] * dx + J[3] * dz];
}
/** Zlomky bodu uvnitř jednoho dílku, nebo null, když v něm neleží. */
function vDilku(s: Sit, t: number, X: number, Z: number): Bod2 | null {
  const n = 2 * (Math.floor(t / s.w) * (s.w + 1) + (t % s.w));
  const { P } = s;
  const m = n + 2 * (s.w + 1);
  const [ax, az, bx, bz, cx, cz, dx, dz] = [P[n]!, P[n + 1]!, P[n + 2]!, P[n + 3]!, P[m]!, P[m + 1]!, P[m + 2]!, P[m + 3]!];
  const out = (px: number, pz: number, qx: number, qz: number): boolean => (qx - px) * (Z - pz) - (qz - pz) * (X - px) < -1e-5;
  if (out(ax, az, bx, bz) || out(bx, bz, dx, dz) || out(dx, dz, cx, cz) || out(cx, cz, ax, az)) return null;
  // Newton: dílek je skoro rovnoběžník, stačí pár kroků.
  let [u, v] = [0.5, 0.5];
  for (let i = 0; i < 12; i++) {
    const ex = mix(mix(ax, bx, u), mix(cx, dx, u), v) - X;
    const ez = mix(mix(az, bz, u), mix(cz, dz, u), v) - Z;
    if (Math.abs(ex) + Math.abs(ez) < 1e-7) break;
    const [xu, zu, xv, zv] = [mix(bx - ax, dx - cx, v), mix(bz - az, dz - cz, v), mix(cx - ax, dx - bx, u), mix(cz - az, dz - bz, u)];
    const det = xu * zv - zu * xv;
    if (Math.abs(det) < 1e-9) break;
    u = Math.min(1, Math.max(0, u - (ex * zv - ez * xv) / det));
    v = Math.min(1, Math.max(0, v - (ez * xu - ex * zu) / det));
  }
  return [u, v];
}
/** Místo v obraze → bod mapy; null mimo mapu. */
export function zpet(X: number, Z: number): Bod2 | null {
  const s = sit;
  if (!s) return [X, Z];
  // Paprsek jde po malých krocích, většinou zůstane v tomtéž dílku.
  const same = vDilku(s, posledni, X, Z);
  if (same) return [(posledni % s.w) + same[0], Math.floor(posledni / s.w) + same[1]];
  const { x0, z0, bw, bh, okna } = hledani(s);
  const [i, j] = [Math.floor(X) - x0, Math.floor(Z) - z0];
  if (i < 0 || j < 0 || i >= bw || j >= bh) return null;
  for (const t of okna[j * bw + i]!) { const q = vDilku(s, t, X, Z); if (q) { posledni = t; return [(t % s.w) + q[0], Math.floor(t / s.w) + q[1]]; } }
  return null;
}
/** Obrys mapy v obraze, bod po bodu kolem dokola. */
export function obrys(): Bod2[] {
  if (!sit) return [];
  const { w, h } = sit;
  const out: Bod2[] = [];
  for (let x = 0; x < w; x++) out.push(ven(x, 0));
  for (let z = 0; z < h; z++) out.push(ven(w, z));
  for (let x = w; x > 0; x--) out.push(ven(x, h));
  for (let z = h; z > 0; z--) out.push(ven(0, z));
  return out;
}
/** Nejbližší místo v obraze, které ještě leží na mapě. */
export function doMapy(X: number, Z: number): Bod2 {
  if (zpet(X, Z)) return [X, Z];
  let [best, least]: [Bod2, number] = [[X, Z], Infinity];
  const o = obrys();
  o.forEach((a, i) => {
    const b = o[(i + 1) % o.length]!;
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((X - a[0]) * dx + (Z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const p: Bod2 = [a[0] + dx * t, a[1] + dz * t];
    const d = Math.hypot(p[0] - X, p[1] - Z);
    if (d < least) [best, least] = [p, d];
  });
  return best;
}
/** Natočení pohledu (dopředu je −sin, −cos) z mapy do obrazu a zpátky. */
export function otoc(x: number, z: number, yaw: number, zpatky = false): number {
  const [a, b, c, d] = sklon(x, z);
  const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
  const [gx, gz] = zpatky ? [d * fx - c * fz, a * fz - b * fx] : [a * fx + c * fz, b * fx + d * fz];
  return yaw + Math.atan2(gx * fz - gz * fx, gx * fx + gz * fz);
}

/**
 * Paprsek z obrazu převedený na mapu. at() jde přesně po ohnuté dráze; origin a direction ji nahrazují přímkou,
 * která se s ní kryje v místě dopadu, a stejně se měří i vzdálenost t. Kód hry s ním tak pracuje jako s obyčejným paprskem.
 */
export class KrivyPaprsek extends THREE.Ray {
  /** Kde dopadl (vzdálenost v obraze) a kolikrát delší je tam tentýž krok na mapě. */
  private t0 = 0;
  private k = 1;
  private naposledy = 0;

  constructor(private readonly pravy: THREE.Ray) { super(pravy.origin.clone(), pravy.direction.clone()); }

  override at(t: number, target: THREE.Vector3): THREE.Vector3 {
    this.naposledy = t;
    this.pravy.at(this.t0 + (t - this.t0) / this.k, target);
    const p = zpet(target.x, target.z);
    target.x = p ? p[0] : -1e3;
    target.z = p ? p[1] : -1e3;
    return target;
  }

  /** Vzdálenost, ve které paprsek klesne do výšky y. */
  vstup(y: number): number { return this.t0 + (Math.max(0, (y - this.pravy.origin.y) / this.pravy.direction.y) - this.t0) * this.k; }

  /** Přiloží přímku k místu, které vrátilo poslední at(). */
  dopadl(p: THREE.Vector3): this {
    const [a, b, c, d] = sklon(p.x, p.z);
    const det = a * d - b * c;
    const { x, y, z } = this.pravy.direction;
    this.direction.set((d * x - c * z) / det, y, (a * z - b * x) / det);
    this.t0 = this.naposledy;
    this.k = this.direction.length();
    this.direction.divideScalar(this.k);
    this.origin.copy(p).addScaledVector(this.direction, -this.t0);
    return this;
  }
}
/** Vzdálenost po paprsku, od které má smysl hledat, když nic nečouhá nad výšku y. */
export const odVysky = (ray: THREE.Ray, y: number): number => (ray instanceof KrivyPaprsek ? ray.vstup(y) : Math.max(0, (y - ray.origin.y) / ray.direction.y));

/**
 * Rozřízne trojúhelníky delší než dílek podél hranic dílků, aby se dlouhá střecha nebo mostovka ohnula stejně jako zdi pod ní.
 * V rovné mapě vrátí geometrii beze změny.
 */
export function rozdel(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!jeKriva()) return g;
  const pos = g.getAttribute('position');
  if (!pos || g.index) return g;
  const names = Object.keys(g.attributes);
  const attrs = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const offs: number[] = [];
  let size = 0;
  for (const a of attrs) { offs.push(size); size += a.itemSize; }
  const px = offs[names.indexOf('position')]!;
  type V = number[];
  const read = (i: number): V => attrs.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]!));
  const long: number[] = [];
  const p = pos.array;
  for (let i = 0; i < pos.count; i += 3) {
    const o = i * 3;
    for (const c of [0, 2]) { const [a, b, d] = [p[o + c]!, p[o + 3 + c]!, p[o + 6 + c]!]; if (Math.max(a, b, d) - Math.min(a, b, d) > 1.02) { long.push(i); break; } }
  }
  if (long.length === 0) return g;
  const cut = (poly: V[], c: number, at: number): [V[], V[]] => {
    const [lo, hi]: [V[], V[]] = [[], []];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const [da, db] = [a[c]! - at, b[c]! - at];
      if (da <= 0) lo.push(a);
      if (da >= 0) hi.push(a);
      if (da * db < 0) { const t = da / (da - db); const m = a.map((v, k) => v + (b[k]! - v) * t); lo.push(m); hi.push(m); }
    });
    return [lo, hi];
  };
  const extra: V[] = [];
  for (const i of long) {
    let polys: V[][] = [[read(i), read(i + 1), read(i + 2)]];
    for (const c of [px, px + 2]) {
      const vals = polys.flat().map((v) => v[c]!);
      const [from, to] = [Math.floor(Math.min(...vals) + 1e-4) + 1, Math.max(...vals) - 1e-4];
      for (let k = from; k < to; k++) polys = polys.flatMap((q) => cut(q, c, k)).filter((q) => q.length > 2);
    }
    for (const q of polys) for (let k = 1; k + 1 < q.length; k++) extra.push(q[0]!, q[k]!, q[k + 1]!);
  }
  const drop = new Uint8Array(pos.count / 3);
  for (const i of long) drop[i / 3] = 1;
  const kept = pos.count - long.length * 3;
  const out = new THREE.BufferGeometry();
  attrs.forEach((a, n) => {
    const s = a.itemSize;
    const arr = new (a.array.constructor as Float32ArrayConstructor)((kept + extra.length) * s);
    let at = 0;
    for (let t = 0; t < drop.length; t++) if (!drop[t]) { arr.set((a.array as Float32Array).subarray(t * 3 * s, t * 3 * s + 3 * s), at); at += 3 * s; }
    for (const v of extra) for (let k = 0; k < s; k++) arr[at++] = v[offs[n]! + k]!;
    out.setAttribute(names[n]!, new THREE.BufferAttribute(arr, s, a.normalized));
  });
  g.dispose();
  return out;
}
