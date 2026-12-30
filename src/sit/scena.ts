import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LEVEL_H, OUTER_LEVEL } from '../sim/constants';
import { MEADOW } from '../render/groundLook';
import { snowOnTop } from '../render/snow';
import type { Rules } from '../sim/rules';
import type { Mrizka } from './generator';
import { okraj, PLAZ, type Teren, vBunce } from './krajina';
import type { Bod } from './sit';

/** Buňka se zvednutou dlažbou: výška nábřeží, zakrytý roh šikmého kraje, nebo výšky 5 × 5 polí tam, kde jsou v dlažbě schody. */
export interface Dlazba { h: number; roh?: number; pole?: number[] }
/** Kam myš míří: buňka, místo v síti a u stavby i číslo trojúhelníku. */
export interface Trefa { bunka: number; bod: Bod; y: number; stena: number }
/** Na kolik dílů se dělí hrana buňky, která není rovná. */
const DILU = 4;
/** Scéna společná editoru křivostí a stavění města: světlo, kamera, terén sítě a trefování buněk myší. */
export function scena(box: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  box.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe0ec');
  const hemi = new THREE.HemisphereLight('#ffffff', '#b8ac8a', 2.1);
  scene.add(hemi);
  /** Sníh na zemi a kresba povrchů: 0 až 1. */
  const [snih, kresba] = [{ value: 0 }, { value: 1 }];
  const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
  sun.position.set(14, 24, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, far: 70 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 700);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.maxPolarAngle = 1.5;
  const land = new THREE.Mesh(new THREE.BufferGeometry(), rovny(snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), snih, 0.45, undefined, kresba)));
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), rovny(new THREE.LineBasicMaterial({ color: '#4d5a33' })));
  const dots = new THREE.Points(new THREE.BufferGeometry(), rovny(new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, vertexColors: true })));
  const hover = new THREE.LineSegments(new THREE.BufferGeometry(), rovny(new THREE.LineBasicMaterial({ color: '#ffffff' })));
  land.receiveShadow = land.castShadow = true;
  // Stín se kreslí vlastním materiálem a ten by terén jinak ohnul podruhé.
  land.customDepthMaterial = rovny(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
  hover.renderOrder = 3;
  scene.add(land, lines, dots, hover);

  let asked = false;
  /** Co se má udělat těsně před kreslením, třeba posunout vodu. */
  const pred: ((cas: number) => void)[] = [];
  const draw = (): void => { if (asked) return; asked = true; requestAnimationFrame((t) => { asked = false; for (const f of pred) f(t); renderer.render(scene, camera); }); };
  orbit.addEventListener('change', draw);
  const fit = (): void => { const { clientWidth: w, clientHeight: h } = box; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); };
  new ResizeObserver(fit).observe(box);
  fit();
  const ray = new THREE.Raycaster();
  /** Buňka každého trojúhelníku terénu; −1 = břeh a okraj. */
  let trojuhelniky: number[] = [];
  let vyska: (uzel: number) => number = () => 0;
  let dlazby: ReadonlyMap<number, Dlazba> = new Map();
  const cary = (l: number[], jde: boolean): void => { hover.visible = l.length > 0; (hover.material as THREE.LineBasicMaterial).color.set(jde ? '#ffffff' : '#ff5a3c'); if (l.length > 0) set(hover, l); draw(); };
  const mir = (e: { clientX: number; clientY: number }): void => { const r = renderer.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); };

  const rozmer = (g: Mrizka): { x: number; z: number; polomer: number } => {
    const [a, b, c, d] = g.P.reduce(([x0, z0, x1, z1], [x, z]) => [Math.min(x0, x), Math.min(z0, z), Math.max(x1, x), Math.max(z1, z)] as const, [Infinity, Infinity, -Infinity, -Infinity] as readonly [number, number, number, number]);
    return { x: (a + c) / 2, z: (b + d) / 2, polomer: Math.max(c - a, d - b) / 2 };
  };
  /** Stín pokryje celou mapu, ať je jakkoli velká a kdekoli má střed. */
  let dalka = 35;
  const osvetli = (g: Mrizka): void => {
    const { x, z, polomer } = rozmer(g);
    const r = Math.max(26, polomer * 1.45);
    if (sun.target.position.x === x && sun.target.position.z === z && sun.shadow.camera.right === r) return;
    const k = r / 26;
    dalka = 35 * k;
    sun.target.position.set(x, 0, z);
    sun.position.set(x + 14 * k, 24 * k, z + 10 * k);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: 70 * k });
    sun.shadow.camera.updateProjectionMatrix();
    const px = Math.min(renderer.capabilities.maxTextureSize, r > 30 ? 4096 : 2048);
    if (sun.shadow.mapSize.x !== px) { sun.shadow.mapSize.set(px, px); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  };

  return {
    renderer, scene, camera, orbit, lines, hover, draw, pred, sun, hemi, snih, kresba,
    /** Jak daleko od středu mapy má slunce být, aby stín pokryl celou mapu. */
    get dalka(): number { return dalka; },
    /** Ukáže celou mapu. */
    pohled(g: Mrizka, shora: boolean): void {
      const { x, z, polomer } = rozmer(g);
      const r = polomer * 3.3 / Math.min(1, camera.aspect);
      orbit.target.set(x, 0, z);
      camera.position.set(x, shora ? r : r * 0.62, z + (shora ? 0.01 : r * 0.74));
      orbit.update();
      draw();
    },
    /** Posune, otočí a nakloní pohled jako v klasické hře; posun je v dílech vzdálenosti kamery. */
    posun(vpravo: number, dolu: number, otocit = 0, naklonit = 0): void {
      const d = camera.position.clone().sub(orbit.target);
      const s = new THREE.Spherical().setFromVector3(d);
      const [x, z] = [vpravo * s.radius, dolu * s.radius];
      const [c, n] = [Math.cos(s.theta), Math.sin(s.theta)];
      orbit.target.add(new THREE.Vector3(x * c + z * n, 0, z * c - x * n));
      s.theta += otocit;
      s.phi = Math.min(orbit.maxPolarAngle, Math.max(0.02, s.phi + naklonit));
      camera.position.copy(orbit.target).add(d.setFromSpherical(s));
      orbit.update();
      draw();
    },
    /** Nakreslí terén a čáry sítě, případně i body tam, kde se nepotkávají čtyři buňky. */
    sit(g: Mrizka, barvaBunky: (i: number) => THREE.Color, uzly: boolean, teren?: Teren, dlazba: ReadonlyMap<number, Dlazba> = new Map(), /** Kresba povrchu buňky (Surface); −1 = okraj sítě. */ povrch: (i: number) => number = () => 0): void {
      osvetli(g);
      dlazby = dlazba;
      vyska = teren ? (p) => teren.urovne[p]! * LEVEL_H : () => 0;
      const [pos, nor, col, net]: [number[], number[], number[], number[]] = [[], [], [], []];
      trojuhelniky = [];
      const N = g.P.map(() => new THREE.Vector3());
      const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
      const bod = (p: number): THREE.Vector3 => new THREE.Vector3(g.P[p]![0], vyska(p), g.P[p]![1]);
      for (const q of g.quads) q.forEach((p, k) => { const o = bod(p); a.copy(bod(q[(k + 3) % 4]!)).sub(o); b.copy(bod(q[(k + 1) % 4]!)).sub(o); N[p]!.add(a.cross(b).normalize()); });
      for (const n of N) n.normalize();
      const troj = (i: number, l: [Bod3, THREE.Vector3][], c: THREE.Color): void => { for (const [p, n] of l) { pos.push(...p); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); } trojuhelniky.push(i); };
      g.quads.forEach((q, i) => {
        const c = barvaBunky(i);
        const h = q.map(vyska);
        const n = h.every((x) => x === h[0]) ? 1 : DILU;
        const at = (x: number, y: number): [Bod3, THREE.Vector3] => {
          const w = [(1 - x) * (1 - y), x * (1 - y), x * y, (1 - x) * y];
          const m = new THREE.Vector3();
          const p: Bod3 = [0, 0, 0];
          q.forEach((v, k) => { m.addScaledVector(N[v]!, w[k]!); p[0] += g.P[v]![0] * w[k]!; p[1] += h[k]! * w[k]!; p[2] += g.P[v]![1] * w[k]!; });
          return [p, m.normalize()];
        };
        const d = dlazba.get(i);
        if (d) {
          const nahoru = new THREE.Vector3(0, 1, 0);
          const v = (x: number, y: number, h: number): [Bod3, THREE.Vector3] => { const [[a, , b]] = at(x, y); return [[a, h, b], nahoru]; };
          const [m, pole] = d.pole ? [5, d.pole] : [1, [d.h]];
          const rohy = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
          if (d.roh !== undefined) { const [a, b, e] = [(d.roh + 3) % 4, d.roh, (d.roh + 1) % 4].map((k) => v(rohy[k]![0], rohy[k]![1], d.h)) as [[Bod3, THREE.Vector3], [Bod3, THREE.Vector3], [Bod3, THREE.Vector3]]; troj(i, [a, e, b], c); }
          else for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const h = pole[y * m + x]!; const [k0, k1, k2, k3] = [v(x / m, y / m, h), v((x + 1) / m, y / m, h), v((x + 1) / m, (y + 1) / m, h), v(x / m, (y + 1) / m, h)]; troj(i, [k0, k2, k1], c); troj(i, [k0, k3, k2], c); }
        }
        if (!d || d.roh !== undefined) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const [k0, k1, k2, k3] = [at(x / n, y / n), at((x + 1) / n, y / n), at((x + 1) / n, (y + 1) / n), at(x / n, (y + 1) / n)];
          troj(i, [k0, k2, k1], c); troj(i, [k0, k3, k2], c);
        }
        q.forEach((s, k) => { if (g.sousedi[i]![k]! > i) return; const e = q[(k + 1) % 4]!; net.push(g.P[s]![0], vyska(s) + 0.012, g.P[s]![1], g.P[e]![0], vyska(e) + 0.012, g.P[e]![1]); });
      });
      if (teren) {
        // Kolem sítě je pláž pod moře, nebo svislý řez zemí.
        const more = teren.okoli === 'more';
        const dno = more ? OUTER_LEVEL * LEVEL_H : Math.min(0, ...teren.urovne) * LEVEL_H - 0.6;
        const ven = new Map<number, Bod>();
        const hrany = okraj(g);
        for (const [s, e] of hrany) { const [p, r] = [g.P[s]!, g.P[e]!]; const l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1; for (const v of [s, e]) { const o = ven.get(v) ?? [0, 0]; ven.set(v, [o[0] + (r[1] - p[1]) / l, o[1] - (r[0] - p[0]) / l]); } }
        const pata = (v: number): Bod3 => { const [x, z] = ven.get(v)!; const l = Math.max(0.6, Math.hypot(x, z)); const d = more ? PLAZ : 0; return [g.P[v]![0] + (x / l) * d, dno, g.P[v]![1] + (z / l) * d]; };
        const c = barva(more ? '#d9c48e' : '#9b7d58');
        for (const [s, e] of hrany) {
          const l: Bod3[] = [[g.P[s]![0], vyska(s), g.P[s]![1]], [g.P[e]![0], vyska(e), g.P[e]![1]], pata(e), pata(s)];
          const n = a.fromArray(l[1]!).sub(b.fromArray(l[0]!)).cross(b.fromArray(l[3]!).sub(new THREE.Vector3(...l[0]!))).normalize().clone();
          if (n.y < 0) n.negate();
          troj(-1, [[l[0]!, n], [l[1]!, n], [l[2]!, n]], c); troj(-1, [[l[0]!, n], [l[2]!, n], [l[3]!, n]], c);
        }
      }
      set(land, pos, col, nor);
      land.geometry.setAttribute('aSurface', new THREE.BufferAttribute(Uint8Array.from(trojuhelniky.flatMap((i) => { const p = i >= 0 && dlazba.get(i) && dlazba.get(i)!.roh === undefined ? 0 : povrch(i); return [p, p, p]; })), 1));
      set(lines, net);
      const deg = new Map<number, number>();
      for (const q of g.quads) for (const p of q) deg.set(p, (deg.get(p) ?? 0) + 1);
      const [dp, dc]: [number[], number[]] = [[], []];
      if (uzly) for (const [p, n] of deg) if (!g.rim.has(p) && n !== 4) { const c = barva(n < 4 ? '#2f6fd0' : n === 5 ? '#e8842c' : '#c8322a'); dp.push(g.P[p]![0], vyska(p) + 0.03, g.P[p]![1]); dc.push(c.r, c.g, c.b); }
      set(dots, dp, dc);
      dots.visible = dp.length > 0;
      set(hover, []);
      hover.visible = false;
    },
    /** Obtáhne buňky; prázdný seznam nic neukáže. Hladina = obtáhne je v té výšce. */
    ukaz(g: Mrizka, bunky: readonly number[], jde = true, hladina?: number): void {
      hover.visible = bunky.length > 0;
      (hover.material as THREE.LineBasicMaterial).color.set(jde ? '#ffffff' : '#ff5a3c');
      const v = (i: number, p: number): number => Math.max(dlazby.get(i)?.roh === undefined ? dlazby.get(i)?.h ?? vyska(p) : vyska(p), hladina ?? -Infinity) + 0.03;
      if (bunky.length > 0) set(hover, bunky.flatMap((i) => g.quads[i]!.flatMap((p, k) => { const s = g.quads[i]![(k + 1) % 4]!; return [g.P[p]![0], v(i, p), g.P[p]![1], g.P[s]![0], v(i, s), g.P[s]![1]]; })));
      draw();
    },
    /** Kružnice štětce položená na zem. */
    ukazKruh([x, z]: Bod, r: number, vyskaZeme: (x: number, z: number) => number): void {
      hover.visible = true;
      (hover.material as THREE.LineBasicMaterial).color.set('#ffffff');
      const at = (k: number): Bod3 => { const u = (k / 48) * 2 * Math.PI; const [p, q] = [x + Math.cos(u) * r, z + Math.sin(u) * r]; return [p, vyskaZeme(p, q) + 0.05, q]; };
      set(hover, Array.from({ length: 48 }, (_, k) => [...at(k), ...at(k + 1)]).flat());
      draw();
    },
    /** Místo na zemi pod myší. */
    zem(e: PointerEvent): { bunka: number; bod: Bod } | null {
      mir(e);
      const [hit] = ray.intersectObject(land);
      return hit ? { bunka: trojuhelniky[hit.faceIndex!]!, bod: [hit.point.x, hit.point.z] } : null;
    },
    /** Obtáhne libovolné čáry; dvojice bodů za sebou. */
    cary,
    bunkaV: (g: Mrizka, x: number, z: number): number => g.quads.findIndex((_, i) => vBunce(g, i, x, z)),
    /** Paprsek z obrazovky, pro hledání postav. */
    paprsek(e: { clientX: number; clientY: number }): THREE.Ray { mir(e); return ray.ray; },
    /** Přesné místo pod myší: na stavbě (cile), nebo na zemi. Průhlednými trojúhelníky paprsek projde. */
    trefa(e: { clientX: number; clientY: number }, cile: THREE.Mesh, cilovaBunka: (trojuhelnik: number) => number, pruhledny?: (trojuhelnik: number) => boolean): Trefa | null {
      mir(e);
      const hity = cile.geometry.getAttribute('position') ? ray.intersectObject(cile) : [];
      const hit = pruhledny ? hity.find((h) => !pruhledny(h.faceIndex!)) : hity[0];
      const [dole] = ray.intersectObject(land);
      if (hit && !(dole && dole.distance < hit.distance)) return { bunka: cilovaBunka(hit.faceIndex!), bod: [hit.point.x, hit.point.z], y: hit.point.y, stena: hit.faceIndex! };
      return dole ? { bunka: trojuhelniky[dole.faceIndex!]!, bod: [dole.point.x, dole.point.z], y: dole.point.y, stena: -1 } : null;
    },
    /** Buňka pod myší; trefená stavba má přednost před zemí za ní. */
    bunka(g: Mrizka, e: PointerEvent, stavby: THREE.Mesh | null): number {
      mir(e);
      const [hit] = stavby ? ray.intersectObject(stavby) : [];
      const [dole] = ray.intersectObject(land);
      if (!hit || (dole && dole.distance < hit.distance)) return dole ? trojuhelniky[dole.faceIndex!]! : -1;
      const p = hit.point.addScaledVector(ray.ray.direction, 0.03);
      return g.quads.findIndex((_, i) => vBunce(g, i, p.x, p.z));
    },
  };
}
export type Scena = ReturnType<typeof scena>;
type Bod3 = [number, number, number];
export const barva = (s: string): THREE.Color => new THREE.Color(s);
const [TRAVA, TRAVA2] = ['#8fbc5a', '#86b353'].map(barva) as [THREE.Color, THREE.Color];
const SKALA = barva('#a79f8d');
/** Barva země podle povrchu a sklonu; sousední buňky se kousek liší, aby byla síť vidět i bez čar. */
export function barvaZeme(rules: Pick<Rules, 'soils'>, t: Teren, g: Mrizka, i: number): THREE.Color {
  const puda = rules.soils[t.pudy.get(i) ?? '']?.color;
  const c = puda ? barva(puda).multiplyScalar(i % 2 ? 1 : 0.96) : (i % 2 ? TRAVA : TRAVA2).clone();
  if (!puda && t.obdobi !== 'summer') c.multiply(MEADOW[t.obdobi]);
  const l = g.quads[i]!.map((p) => t.urovne[p]!);
  const strmo = Math.max(...l) - Math.min(...l);
  return strmo > 2 ? c.clone().lerp(SKALA, Math.min(0.85, (strmo - 2) * 0.4)) : c;
}
/** Materiál, který už leží na svém místě a ohyb hry ho nechá být. */
export function rovny<T extends THREE.Material>(m: T): T { m.defines = { ...m.defines, ROVNE: '' }; return m; }
export function set(o: { geometry: THREE.BufferGeometry }, pos: number[], col?: number[], nor?: number[]): void {
  o.geometry.dispose();
  o.geometry = new THREE.BufferGeometry();
  o.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) o.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (nor) o.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else if (col) o.geometry.computeVertexNormals();
}
