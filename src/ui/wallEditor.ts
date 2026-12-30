import * as THREE from 'three';
import { rovne } from '../render/krivka';
import { structuresGeometry } from '../render/structureModels';
import { flowOf, type Rules, validateWalls, WALL_LIMITS, type WallRule } from '../sim/rules';
import { type MapFile, World } from '../sim/world';
import { el } from './dom';
import { MERLONS, type Merlon } from '../sim/walls';

export interface WallEditorOptions {
  /** Pracovní kopie, editor ji mění. */
  walls: Record<string, WallRule>;
  defaults: Record<string, WallRule>;
  rules: Rules;
  selected: string;
  /** Kolik staveb na mapě je z tohoto druhu. */
  used: (id: string) => number;
  /** Volá se po každé platné změně. */
  change: (walls: Record<string, WallRule>) => void;
  select: (id: string) => void;
  download: (walls: Record<string, WallRule>) => void;
  closed: () => void;
}

const MAX_WALLS = 12;
const STYLES: [WallRule['style'], string][] = [['wood', 'kůly a trámy'], ['stone', 'kamenné kvádry'], ['brick', 'cihly na vazbu']];
const PARAPETS: [WallRule['parapet'], string][] = [['merlons', 'cimbuří'], ['rail', 'zábradlí'], ['none', 'bez zábradlí']];
const TEETH = Object.entries(MERLONS) as [Merlon, string][];
const TOPS: [WallRule['top'], string][] = [['merlons', 'otevřený s cimbuřím'], ['roof', 'střecha']];

export function wallEditor(dialog: HTMLDialogElement, o: WallEditorOptions): void {
  let { walls } = o;
  let id = walls[o.selected] ? o.selected : Object.keys(walls)[0]!;
  const canvas = el('canvas', { className: 'preview' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Náhled hradby, věží a bran vybraného druhu');
  const preview = new Preview(canvas, o.rules);
  const error = el('p', { className: 'problem' });
  error.setAttribute('role', 'alert');

  const commit = (): void => {
    const errors = validateWalls(walls);
    error.textContent = errors.length === 0 ? '' : walls[id]!.name ? 'Změna neplatí: vysoká hradba nesmí být nižší než nízká.' : 'Druh musí mít název, změna zatím neplatí.';
    if (errors.length > 0) return;
    o.change(structuredClone(walls));
    preview.show(walls, id);
  };
  const choose = (next: string): void => { id = next; o.select(id); preview.show(walls, id); draw(); };

  const draw = (): void => {
    const s = walls[id]!;
    const first = Object.keys(walls)[0]!;
    const list = el('div', { className: 'list' }, ...Object.entries(walls).map(([key, r]) => {
      const swatch = el('span', { className: 'swatch' });
      swatch.style.background = r.color;
      const b = el('button', { onclick: () => choose(key) }, swatch, r.name);
      b.setAttribute('aria-pressed', String(key === id));
      return b;
    }), el('button', {
      disabled: Object.keys(walls).length >= MAX_WALLS,
      onclick: () => {
        let n = 1;
        while (walls[`vlastni-${n}`]) n++;
        walls[`vlastni-${n}`] = { ...structuredClone(s), name: `${s.name} ${n + 1}` };
        id = `vlastni-${n}`;
        commit();
        choose(id);
      },
    }, '+ Přidat podle vybraného'));

    const select = <T extends string>(label: string, value: T, items: [T, string][], set: (v: T) => void): HTMLElement => {
      const e = el('select', { onchange: () => { set(items[e.selectedIndex]![0]); commit(); } }, ...items.map(([, n]) => el('option', {}, n)));
      e.selectedIndex = items.findIndex(([v]) => v === value);
      return el('label', {}, label, e);
    };
    const range = (label: string, value: number, [min, max]: readonly [number, number], step: number, unit: string, set: (v: number) => void): HTMLElement => {
      const show = (v: number): string => `${label}: ${v.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })}${unit}`;
      const text = el('span', {}, show(value));
      const e = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), oninput: () => { text.textContent = show(Number(e.value)); }, onchange: () => { set(Number(e.value)); commit(); } });
      e.value = String(value);
      return el('label', {}, text, e);
    };
    const pair = (...c: HTMLElement[]): HTMLElement => el('div', { className: 'pair' }, ...c);
    const name = el('input', { value: s.name, maxLength: 30, onchange: () => { s.name = name.value.trim(); commit(); if (s.name) draw(); } });
    const color = (label: string, key: 'color' | 'accent'): HTMLElement => {
      const e = el('input', { type: 'color', value: s[key], onchange: () => { s[key] = e.value; commit(); draw(); } });
      return el('label', {}, label, e);
    };
    const L = WALL_LIMITS;
    const form = el('div', { className: 'form' },
      pair(el('label', {}, 'Název', name), select('Zdivo', s.style, STYLES, (v) => { s.style = v; })),
      pair(color('Barva zdi', 'color'), color('Barva střech', 'accent')),
      pair(select('Okraj ochozu', s.parapet, PARAPETS, (v) => { s.parapet = v; }), select('Vršek věží', s.top, TOPS, (v) => { s.top = v; })),
      select('Tvar cimbuří', s.merlon ?? 'goticke', TEETH, (v) => { s.merlon = v; }),
      range('Pevnost', s.strength, L.strength, 1, '', (v) => { s.strength = v; }),
      el('h3', {}, 'Šířka (1 = celý čtverec)'),
      ...['Tenká zeď', 'Ochoz pro pěší', 'Ochoz pro povoz'].map((n, i) => range(n, s.widths[i]!, L.widths[i]!, 0.01, '', (v) => { s.widths[i] = v; })),
      el('h3', {}, 'Výška v úrovních terénu'),
      pair(range('Nízká hradba', s.heights[0], L.heights, 0.1, '', (v) => { s.heights[0] = v; }), range('Vysoká hradba', s.heights[1], L.heights, 0.1, '', (v) => { s.heights[1] = v; })),
      range('Nejvyšší hradba', s.heights[2] ?? s.heights[1] + 1, L.tallest, 0.1, '', (v) => { s.heights[2] = v; }),
      ...['Malá věž', 'Vysoká věž', 'Velká věž 2 × 2'].map((n, i) => range(n, s.towers[i]!, L.towers, 0.1, '', (v) => { s.towers[i] = v; })),
      el('small', {}, 'Věž vždycky aspoň o kus převyšuje hradbu, i když ji nastavíš nižší.'),
      el('h3', {}, 'Voda (100 % = plný otvor propustku)'),
      ...([['Průtok propustkem', 'culvertFlow'], ['Průsak zavřené vodní brány', 'gateLeak']] as const).map(([n, key]) => range(n, Math.round(flowOf(s, key) * 100), [L[key][0] * 100, L[key][1] * 100], 1, ' %', (v) => { s[key] = v / 100; })),
      el('h3', {}, 'Cena tenké zdi za úroveň výšky'),
      pair(...Object.entries(o.rules.resources).map(([r, rule]) => range(`${rule.icon} ${rule.name}`, s.cost[r] ?? 0, [0, 10], 1, '', (v) => { if (v > 0) s.cost[r] = v; else delete s.cost[r]; }))),
    );
    const count = o.used(id);
    const buttons = el('div', { className: 'row' }, el('button', {
      disabled: id === first, title: id === first ? 'Základní druh smazat nejde.' : '',
      onclick: () => { delete walls[id]; id = first; commit(); choose(id); },
    }, count > 0 ? `Smazat (${count} čtverců se změní na „${walls[first]!.name}“)` : 'Smazat druh'));
    if (o.defaults[id]) buttons.append(el('button', { onclick: () => { walls[id] = structuredClone(o.defaults[id]!); commit(); draw(); } }, 'Původní hodnoty'));
    form.append(buttons);

    const scroll = dialog.querySelector('.form')?.scrollTop ?? 0;
    dialog.replaceChildren(
      el('h2', {}, 'Editor hradeb'),
      el('div', { className: 'soils walls' }, el('div', { className: 'side' }, list, canvas, el('small', {}, 'Táhni myší a náhled se otočí.')), form), error,
      el('small', {}, 'Změny platí hned i pro stavby na mapě a prohlížeč si je pamatuje. Uložená hra a vlastní mapa si nesou svoje druhy s sebou.'),
      el('div', { className: 'row' },
        el('button', { onclick: () => o.download(walls) }, 'Stáhnout walls.json'),
        el('button', { onclick: () => { walls = structuredClone(o.defaults); id = Object.keys(walls)[0]!; commit(); choose(id); } }, 'Vrátit všechny původní'),
        el('button', { onclick: () => dialog.close() }, 'Zavřít')),
    );
    form.scrollTop = scroll;
  };
  draw();
  dialog.classList.add('wide');
  dialog.addEventListener('close', () => { dialog.classList.remove('wide'); preview.dispose(); o.closed(); }, { once: true });
  if (!dialog.open) dialog.showModal();
  preview.show(walls, id);
}

/** Malá scéna se všemi tvary jednoho druhu, postavená stejným kódem jako hra. */
class Preview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.5, 100);
  private readonly mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  private readonly ground = new THREE.Mesh(new THREE.CircleGeometry(8, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#7f9a52' }));
  private yaw = 0.5;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly rules: Rules) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const sun = new THREE.DirectionalLight('#fff1d8', 2.6);
    sun.position.set(-3, 5, 4);
    this.ground.position.set(7, 0.49, 5);
    this.scene.add(this.mesh, this.ground, sun, new THREE.HemisphereLight('#cfe4f5', '#6d6a4e', 1.5));
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) { this.yaw -= e.movementX * 0.01; this.render(); } });
  }

  show(walls: Record<string, WallRule>, kind: string): void {
    const at = (x: number, y: number, rest: object): object => ({ x, y, kind, ...rest });
    const wall = (x: number, y: number, thick: number, high: number, culvert = false): object => at(x, y, { type: 'wall', thick, high, culvert });
    const world = new World({
      format: 'hradby-mapa', id: 'nahled', name: '', description: '', width: 15, height: 10, seed: 1, levels: Array.from({ length: 11 }, () => '1'.repeat(16)),
      structures: [
        at(1, 3, { type: 'tower', size: 2 }), wall(3, 3, 2, 1), wall(4, 3, 2, 1, true), at(6, 3, { type: 'gate', size: 2, thick: 2, high: 1, open: true }), wall(8, 3, 2, 1), at(9, 3, { type: 'tower', size: 1 }),
        wall(10, 4, 1, 1), wall(11, 5, 1, 1), at(12, 5, { type: 'tower', size: 0 }),
        wall(1, 5, 1, 1), at(3, 5, { type: 'gate', size: 5, thick: 1, high: 1, walkway: true }), wall(5, 5, 1, 1),
        wall(2, 7, 0, 0), wall(3, 7, 0, 0), at(4, 7, { type: 'gate', size: 0, thick: 0, high: 0 }), wall(5, 7, 0, 0), wall(6, 7, 0, 0, true), wall(7, 7, 1, 0), at(8, 7, { type: 'gate', size: 1, thick: 1, high: 0 }), wall(9, 7, 1, 0), wall(10, 7, 1, 0),
      ],
    } as MapFile, this.rules, { walls: structuredClone(walls) });
    this.mesh.geometry.dispose();
    this.mesh.geometry = structuresGeometry(world);
    this.render();
  }

  private render(): void {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 220;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.position.set(7 + Math.sin(this.yaw) * 16, 11, 5 + Math.cos(this.yaw) * 16);
    this.camera.lookAt(7, 1.3, 5);
    this.camera.updateProjectionMatrix();
    rovne(() => this.renderer.render(this.scene, this.camera));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.mat.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
