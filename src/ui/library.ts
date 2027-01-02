import * as THREE from 'three';
import { rovne } from '../render/krivka';
import { houseModel } from '../render/houseModel';
import { MeshBuilder } from '../render/meshBuilder';
import { footOf, unitTiles } from '../sim/houses';
import type { Rules } from '../sim/rules';
import { type HouseTemplate, LIBRARY_FORMAT, readLibrary, readTemplate, spotsOf, templateOf } from '../sim/templates';
import { World } from '../sim/world';
import { download } from '../storage';
import { el } from './dom';
import { check, command, segments } from './fields';
import { pics } from './pictures';
import type { ToolSettings } from './tools';

/** Knihovna budov: uložená v prohlížeči, společná klasické hře i městu na křivé síti. */
const KEY = 'hradby-knihovna';
let shelf: HouseTemplate[] | null = null;

export function buildings(rules: Rules): HouseTemplate[] {
  if (shelf) return shelf;
  shelf = [];
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    // Budova, které dnešní pravidla nerozumí, ostatním nevadí.
    for (const t of Array.isArray(data) ? data : []) try { shelf.push(readTemplate(t, rules)); } catch { /* vynechá se */ }
  } catch { /* nečitelná knihovna je prázdná */ }
  return shelf;
}
function keep(list: HouseTemplate[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { throw new Error('V prohlížeči už na další budovu není místo. Stáhni si knihovnu do souboru a něco smaž.'); }
  shelf = list;
}
const free = (name: string, list: HouseTemplate[]): string => { let out = name; for (let i = 2; list.some((t) => t.name === out); i++) out = `${name} ${i}`; return out; };
/** Přidá budovu; stejné jméno dostane číslo. Vrací jméno, pod kterým v knihovně je. */
export function keepBuilding(rules: Rules, t: HouseTemplate): string {
  const list = buildings(rules);
  const name = free(t.name, list);
  keep([...list, { ...t, name }]);
  return name;
}
export const chosenBuilding = (rules: Rules, s: ToolSettings): HouseTemplate | null => { const list = buildings(rules); return list.find((t) => t.name === s.libraryPick) ?? list[0] ?? null; };
// V druhé otevřené stránce mohla mezitím budova přibýt.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) shelf = null; });

const models = new WeakMap<HouseTemplate, { geo: THREE.BufferGeometry; x: number; y: number; foot: number }[]>();
/** Model budovy na rovné zemi a bod, na kterém stojí; slouží obrázkům a náhledu. */
export function buildingModel(rules: Rules, t: HouseTemplate, turn: number): { geo: THREE.BufferGeometry; x: number; y: number; foot: number } {
  let all = models.get(t);
  if (!all) models.set(t, all = []);
  if (all[turn]) return all[turn];
  const size = Math.max(...t.tiles.flatMap((e) => [e.x, e.y])) + 8;
  const at = Math.floor(size / 2);
  const w = new World({ format: 'hradby-mapa', id: 'k', name: '', description: '', width: size, height: size, seed: 1, levels: Array.from({ length: size + 1 }, () => '1'.repeat(size + 1)) }, rules);
  const spots = spotsOf(t, turn, at, at);
  w.apply({ type: 'place', spots, freeze: true, free: true });
  const m = new MeshBuilder();
  if (w.structureAt(spots[0]!.x, spots[0]!.y)) houseModel(m, w, unitTiles(w, spots[0]!.x, spots[0]!.y));
  return all[turn] = { geo: m.build(), x: at, y: at, foot: footOf(w, spots[0]!.x, spots[0]!.y) };
}

const [W, H] = [168, 126];
const pictures = new WeakMap<HouseTemplate, string>();
/** Vykreslí chybějící obrázky najednou. */
function draw(rules: Rules, list: HouseTemplate[]): void {
  const missing = list.filter((t) => !pictures.has(t));
  if (missing.length === 0) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W * 2, H * 2, false);
  const scene = new THREE.Scene();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const sun = new THREE.DirectionalLight('#fff1d8', 2.6);
  sun.position.set(2, 4, 3);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  scene.add(mesh, sun, new THREE.HemisphereLight('#cfe4f5', '#6d6a4e', 1.5));
  const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 200);
  const [mid, size] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const t of missing) {
    mesh.geometry = buildingModel(rules, t, 0).geo;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    box.getCenter(mid);
    const far = (box.getSize(size).length() / 2 / Math.sin((camera.fov * Math.PI) / 360)) * 0.95;
    camera.position.set(mid.x + far * 0.52, mid.y + far * 0.45, mid.z + far * 0.72);
    camera.lookAt(mid);
    rovne(() => renderer.render(scene, camera));
    pictures.set(t, renderer.domElement.toDataURL());
  }
  mat.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
}

export interface LibraryHost { rules: Rules; s: ToolSettings; again: () => void; toast: (text: string) => void; price: (t: HouseTemplate) => string }

/** Volby nástroje Knihovna. */
export function libraryOptions(o: LibraryHost): HTMLElement[] {
  const { rules, s } = o;
  const list = buildings(rules);
  const pick = chosenBuilding(rules, s);
  const run = (f: () => void): void => { try { f(); } catch (e) { o.toast((e as Error).message); } o.again(); };
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, multiple: true });
  file.addEventListener('change', () => void (async () => {
    const names: string[] = [];
    for (const f of [...file.files ?? []]) {
      try {
        let data: unknown;
        try { data = JSON.parse(await f.text()); } catch { throw new Error('Soubor není budova ani knihovna budov.'); }
        for (const t of readLibrary(data, rules)) names.push(keepBuilding(rules, t));
      } catch (e) { o.toast(`${f.name}: ${(e as Error).message}`); }
    }
    if (names.length > 0) { s.libraryPick = names[names.length - 1]!; o.toast(names.length === 1 ? `Přidána budova ${names[0]}.` : `Přidaných budov: ${names.length}.`); }
    o.again();
  })());
  const open = command('Přidat ze souboru…', () => file.click());
  if (!pick) return [el('p', {}, 'Knihovna je zatím prázdná. Nástrojem Vybrat klikni na dům a dej Uložit do knihovny, nebo přidej budovu ze souboru.'), open, file];
  draw(rules, list);
  const cards = list.map((t) => {
    const b = el('button', { type: 'button', className: 'card', title: t.name, onclick: () => { s.libraryPick = t.name; o.again(); } }, el('img', { src: pictures.get(t) ?? '', alt: '', width: W, height: H }), el('strong', {}, t.name),
      el('small', {}, `${rules.houses.styles[t.tiles[0]!.house.style]!.name}, čtverců: ${t.tiles.length}`));
    b.setAttribute('aria-pressed', String(t === pick));
    return b;
  });
  const name = el('input', { type: 'text', value: pick.name, maxLength: 80, onchange: () => run(() => {
    const wish = name.value.trim();
    if (!wish || wish === pick.name) return;
    const next = { ...pick, name: free(wish, list.filter((t) => t !== pick)) };
    keep(list.map((t) => (t === pick ? next : t)));
    s.libraryPick = next.name;
  }) });
  let sure = false;
  const drop = command('Smazat z knihovny', () => {
    if (!sure) { sure = true; drop.querySelector('span')!.textContent = 'Opravdu smazat?'; return; }
    run(() => { keep(list.filter((t) => t !== pick)); s.libraryPick = null; });
  });
  return [
    el('div', { className: 'cards shelf' }, ...cards),
    segments('Natočení', s.libraryTurn, pics('otoceni', [[0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']]), (v) => { s.libraryTurn = v; o.again(); }),
    check('Postavit zmrazenou', s.libraryFreeze, (v) => { s.libraryFreeze = v; o.again(); }),
    el('p', {}, s.libraryFreeze ? 'Budova bude přesně jako předloha a úpravy ji nezmění. Uvolníš ji nástrojem Vybrat.' : 'Budova půjde dál upravovat. Dveře, řemeslo a podloubí si zvolí podle okolí, takže se může od předlohy lišit.'),
    el('p', { className: 'cost' }, o.price(pick)),
    el('label', { className: 'field' }, el('span', {}, 'Jméno v knihovně'), name),
    command('Stáhnout budovu', () => download(pick.name, pick)),
    command('Stáhnout celou knihovnu', () => download('knihovna-budov', { format: LIBRARY_FORMAT, buildings: list })),
    open, drop, file,
  ];
}

/** Část panelu vybraného domu, která ho uloží do knihovny. */
export function keepPanel(w: World, x: number, y: number, title: string, done: (text: string) => void): HTMLElement[] {
  const name = el('input', { type: 'text', value: title, maxLength: 80 });
  const make = (f: (t: HouseTemplate) => string): void => {
    const t = templateOf(w, x, y, name.value);
    if (typeof t === 'string') { done(t); return; }
    try { done(f(t)); } catch (e) { done((e as Error).message); }
  };
  return [el('label', { className: 'field' }, el('span', {}, 'Jméno šablony'), name), el('div', { className: 'pair' },
    command('Uložit do knihovny', () => make((t) => `V knihovně je budova ${keepBuilding(w.rules, t)}. Postavíš ji nástrojem Knihovna.`)),
    command('Stáhnout budovu', () => make((t) => { download(t.name, t); return 'Budova se stáhla jako soubor JSON.'; })))];
}
