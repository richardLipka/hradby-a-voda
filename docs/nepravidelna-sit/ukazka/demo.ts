/**
 * Dnešní městské domy ohnuté do nepravidelné sítě.
 * Každý dům se postaví v pomocném čtvercovém světě se svými sousedy a hotový model se přenese do buňky.
 * Adresa: ?seminko=5&velikost=6, nebo ?algoritmus=volne|poruchy|hustota|cary|pravouhla&k=2
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { houseModel } from '../../../src/render/houseModel';
import { MeshBuilder } from '../../../src/render/meshBuilder';
import { unitTiles } from '../../../src/sim/houses';
import { type Command, type MapFile, World } from '../../../src/sim/world';
import { rules } from './pravidla';
import { type Algoritmus, ALGORITMY, krivosit } from '../../../src/sit/krivosti';
import { edgeKey, edgesOf, town } from '../../../src/sit/sit';

const arg = new URLSearchParams(location.search);
const druh = arg.get('algoritmus') as Algoritmus | null;
const curved = (): ReturnType<typeof krivosit> => {
  const g = krivosit(druh! in ALGORITMY ? druh! : 'volne', { sirka: 24, vyska: 18, k: Number(arg.get('k') ?? 2), seminko: Number(arg.get('seminko') ?? 5) });
  for (const p of g.P) { p[0] -= 12; p[1] -= 9; }
  return g;
};
const { P, quads, rim } = druh ? curved() : town(Number(arg.get('velikost') ?? 6), Number(arg.get('seminko') ?? 5));
const edges = edgesOf(quads);
const edge = (i: number, k: number): number => edgeKey(quads[i]![k]!, quads[i]![(k + 1) % 4]!);
/** Soused přes hranu k, na okraji −1. */
const next = (i: number, k: number): number => edges.get(edge(i, k))!.find((j) => j !== i) ?? -1;
const fromCentre = (i: number): number => Math.hypot(...([0, 1].map((c) => quads[i]!.reduce((n, p) => n + P[p]![c]!, 0)) as [number, number]));

// Ulice = pás buněk: vejde se jednou hranou a vyjde protější.
const street = new Set<number>();
function strip(start: number, side: number): void {
  for (const d of [side, (side + 2) % 4]) {
    let [c, k] = [start, d];
    for (let n = 0; n < 200 && c >= 0; n++) {
      street.add(c);
      const j = next(c, k);
      if (j < 0) break;
      const e = edge(c, k);
      k = ([0, 1, 2, 3].find((m) => edge(j, m) === e)! + 2) % 4;
      c = j;
    }
  }
}
const middle = quads.map((_, i) => i).sort((a, b) => fromCentre(a) - fromCentre(b))[0]!;
strip(middle, 0);
strip(middle, 1);
const houses = new Set<number>();
for (const s of street) for (let k = 0; k < 4; k++) {
  const j = next(s, k);
  if (j >= 0 && !street.has(j) && !quads[j]!.some((p) => rim.has(p))) houses.add(j);
}

const floors = (i: number): number => 1 + (Math.imul(i, 2654435761) >>> 29) % 3;
const materials = ['hrazdeni', 'kamen', 'cihla'];
const map: MapFile = { format: 'hradby-mapa', id: 'u', name: 'u', description: '', width: 40, height: 40, seed: 1, levels: Array.from({ length: 41 }, () => '3'.repeat(41)) };
/** Strany dílku E, S, W, N odpovídají hranám buňky 1, 2, 3, 0. */
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const pos: number[] = [];
const col: number[] = [];
for (const i of houses) {
  const w = new World(map, rules);
  const [x, y] = [3 + (i * 7) % 33, 3 + (i * 13) % 33];
  const put = (a: number, b: number, j: number): void => {
    for (let f = 0; f < floors(j); f++) w.apply({ type: 'build', tiles: [w.tile(a, b)], structure: 'house', spec: { style: 'mestska', material: materials[j % 3]! }, free: true } as Command);
  };
  SIDES.forEach(([dx, dy], d) => {
    const j = next(i, (d + 1) % 4);
    if (street.has(j)) w.apply({ type: 'road', tiles: [w.tile(x + dx, y + dy)], road: 'vozova' });
    else if (houses.has(j)) put(x + dx, y + dy, j);
  });
  put(x, y, i);
  const m = new MeshBuilder();
  houseModel(m, w, unitTiles(w, x, y));
  const part = m.part();
  const ground = w.ground(x + 0.5, y + 0.5);
  const [A, B, C, D] = quads[i]!.map((p) => P[p]!) as unknown as [number[], number[], number[], number[]];
  // Ohyb: bilineární zobrazení jednotkového čtverce na čtyřúhelník, výška se nemění.
  const bend = (c: number, u: number, v: number): number => (A[c]! * (1 - u) + B[c]! * u) * (1 - v) + (D[c]! * (1 - u) + C[c]! * u) * v;
  for (let k = 0; k < part.position.length; k += 3) {
    const [u, v] = [part.position[k]! - x, part.position[k + 2]! - y];
    pos.push(bend(0, u, v), part.position[k + 1]! - ground, bend(1, u, v));
  }
  for (const c of part.color) col.push(c);
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9cc4dc');
const geometry = (p: number[], c?: number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  if (c) { g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); }
  return g;
};
const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const [land, tint, lines]: [number[], number[], number[]] = [[], [], []];
quads.forEach((q, i) => {
  const c = new THREE.Color(street.has(i) ? '#a39a88' : '#7fa052');
  for (const k of [0, 2, 1, 0, 3, 2]) { const p = P[q[k]!]!; land.push(p[0], 0, p[1]); tint.push(c.r, c.g, c.b); }
  q.forEach((a, k) => { const [s, e] = [P[a]!, P[q[(k + 1) % 4]!]!]; lines.push(s[0], 0.01, s[1], e[0], 0.01, e[1]); });
});
scene.add(new THREE.Mesh(geometry(pos, col), paint), new THREE.Mesh(geometry(land, tint), paint));
scene.add(new THREE.LineSegments(geometry(lines), new THREE.LineBasicMaterial({ color: '#55663a' })));
scene.add(new THREE.HemisphereLight('#ffffff', '#8a8a70', 1.8));
const sun = new THREE.DirectionalLight('#fff2d8', 2.4);
sun.position.set(6, 10, 4);
scene.add(sun);

const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
camera.position.set(0, 11, 11);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.maxPolarAngle = 1.5;
const draw = (): void => renderer.render(scene, camera);
const fit = (): void => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); draw(); };
orbit.addEventListener('change', draw);
addEventListener('resize', fit);
fit();
document.getElementById('stav')!.textContent = `${quads.length} buněk, ${houses.size} domů, ${pos.length / 9} trojúhelníků. Táhni myší, kolečkem přibliž.`;
