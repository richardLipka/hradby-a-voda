import * as THREE from 'three';
import { rovne } from '../render/krivka';
import { FIELDS } from '../sim/furnish';
import type { ToolSettings } from './tools';
import { cropModel } from '../render/clutterModels';
import { modelOf } from '../render/clutterView';
import { MeshBuilder } from '../render/meshBuilder';
import type { Rules, Season } from '../sim/rules';
import { el } from './dom';

/** Pole se v nabídce píše s touto předponou, aby se nepletlo s věcmi. */
export const CROP = 'pole:';
const PLACES = { side: 'ke zdi, plotu nebo hraně', center: 'doprostřed', edge: 'na hranu' } as const;
const [W, H] = [168, 126];

const pictures = new Map<string, string>();
/** Vykreslí chybějící obrázky najednou; další otevření katalogu je už má hotové. */
function draw(rules: Rules, season: Season): void {
  const { items, crops } = rules.clutter;
  const missing = [...Object.keys(items), ...Object.keys(crops).map((id) => CROP + id)].filter((id) => !pictures.has(id + season));
  if (missing.length === 0) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W * 2, H * 2, false);
  const scene = new THREE.Scene();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  const sun = new THREE.DirectionalLight('#fff1d8', 2.6);
  sun.position.set(-2, 4, 3);
  scene.add(mesh, sun, new THREE.HemisphereLight('#cfe4f5', '#6d6a4e', 1.5));
  const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 20);
  const box = new THREE.Box3();
  const [mid, size] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const id of missing) {
    let m = new MeshBuilder();
    if (id.startsWith(CROP)) {
      const crop = crops[id.slice(CROP.length)]!;
      // Pole v období, kdy je co vidět.
      const best = crop.seasons[season].state === 'bare' ? (Object.keys(crop.seasons) as Season[]).find((s) => crop.seasons[s].state === 'ripe')! : season;
      cropModel(m, crop, best, 3);
    } else if (items[id]!.edge !== undefined) {
      // Co visí z hrany nad vodu, je vidět od vody a stojí o svou výšku výš.
      m.stamp(modelOf(id, { seed: 11, season }), 0, 0.68, 0, Math.PI);
    } else m = modelOf(id, { seed: 11, season });
    mesh.geometry.dispose();
    mesh.geometry = m.build();
    mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox!);
    box.min.y = Math.max(0, box.min.y);
    box.getCenter(mid);
    const far = Math.max(0.42, box.getSize(size).length() / 2) / Math.sin((camera.fov * Math.PI) / 360);
    camera.position.set(mid.x + far * 0.5, mid.y + far * 0.42, mid.z + far * 0.76);
    camera.lookAt(mid);
    rovne(() => renderer.render(scene, camera));
    pictures.set(id + season, renderer.domElement.toDataURL());
  }
  mesh.geometry.dispose();
  mat.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
}
export function picture(rules: Rules, id: string, season: Season): string {
  draw(rules, season);
  return pictures.get(id + season) ?? '';
}

export interface CatalogOptions { rules: Rules; season: Season; tags: string[]; selected: string; pick: (id: string) => void; filter: (tags: string[]) => void }

/** Co právě dělá nástroj Vybavení nebo Plodiny: plodina má u druhu předponu CROP. */
export function laying(s: ToolSettings): { mode: 'one' | 'area' | 'clear'; kind: string; groups: string[] } {
  return s.tool === 'crop' ? { mode: s.cropMode, kind: CROP + s.cropKind, groups: [FIELDS] } : { mode: s.clutterMode, kind: s.clutterKind, groups: s.clutterGroups };
}

/** Štítky, mezi kterými stačí jeden; mezi skupinami musí sedět všechny. */
export const TAG_SETS = [['vesnice', 'mesto', 'cirkev', 'nabrezi'], ['evropa', 'islam'], ['bezne', 'drahe']];
export const tagged = (tags: string[], want: string[]): boolean => TAG_SETS.every((set) => { const w = set.filter((t) => want.includes(t)); return w.length === 0 || w.some((t) => tags.includes(t)); });
export const badges = (rules: Rules, tags: string[]): HTMLElement => el('span', { className: 'tags' }, ...Object.entries(rules.clutter.tags).filter(([t]) => tags.includes(t)).map(([t, name]) => el('span', { className: `tag ${t}` }, name)));

/** Přehled drobné zástavby po skupinách s obrázky; klepnutím se věc vybere k umístění. */
export function clutterCatalog(dialog: HTMLDialogElement, o: CatalogOptions): void {
  let want = [...o.tags];
  const { groups, items } = o.rules.clutter;
  draw(o.rules, o.season);
  const body = el('div', { className: 'catalog' });
  const card = (id: string, name: string, note: string, tags: string[]): HTMLElement => {
    const b = el('button', { type: 'button', className: 'card', onclick: () => { o.pick(id); dialog.close(); } }, el('img', { src: pictures.get(id + o.season) ?? '', alt: '', width: W, height: H }), el('strong', {}, name), el('small', {}, note), badges(o.rules, tags));
    b.setAttribute('aria-pressed', String(id === o.selected));
    return b;
  };
  const fill = (): void => {
    const parts = Object.entries(groups).map(([g, name]) => ({ name, cards: Object.entries(items).filter(([, r]) => r.group === g && !r.tent && tagged(r.tags, want)).map(([id, r]) => card(id, r.name, r.joins ? (r.water ? 'na vodu, spojuje se' : 'spojuje se se sousedním') : r.water ? 'na vodu' : r.roof ? 'mezi střechy' : r.field ? 'i doprostřed pole' : r.rampart ? 'na ochoz hradby' : `${r.cut === 'gap' ? 'do mezery v nábřeží' : r.cut ? 'do rovné hrany nábřeží' : r.edge !== undefined ? 'na hranu nad vodou' : PLACES[r.place]}${r.stone && (r.pier || r.cut) ? ', jen na kámen' : ''}`, r.tags)) }));
    const shown = parts.filter((p) => p.cards.length > 0);
    body.replaceChildren(...(shown.length === 0 ? [el('p', {}, 'Tomuhle výběru štítků nic neodpovídá.')] : []), ...shown.flatMap((p) => [el('h3', {}, `${p.name} (${p.cards.length})`), el('div', { className: 'cards' }, ...p.cards)]));
    chips.forEach(([t, b]) => b.setAttribute('aria-pressed', String(want.includes(t))));
    all.setAttribute('aria-pressed', String(want.length === 0));
  };
  const set = (tags: string[]): void => { want = tags; o.filter(tags); fill(); };
  const all = el('button', { type: 'button', onclick: () => set([]) }, 'Všechno');
  const chips = Object.entries(o.rules.clutter.tags).map(([t, name]): [string, HTMLElement] => [t, el('button', { type: 'button', className: `tag ${t}`, onclick: () => set(want.includes(t) ? want.filter((x) => x !== t) : [...want, t]) }, name)]);
  fill();
  dialog.classList.add('wide');
  dialog.addEventListener('close', () => dialog.classList.remove('wide'), { once: true });
  dialog.replaceChildren(el('h2', {}, 'Katalog vybavení'), el('div', { className: 'row kinds chips' }, all, ...chips.map(([, b]) => b)), body, el('button', { onclick: () => dialog.close() }, 'Zavřít'));
  dialog.showModal();
}
