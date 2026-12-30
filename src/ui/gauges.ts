import * as THREE from 'three';
import { LEVEL_H } from '../sim/constants';
import { el } from './dom';

const MAX_GAUGES = 12;
const num = (v: number, digits = 1): string => v.toLocaleString('cs-CZ', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');

/** Co nástroj Měřit na místě zjistil; výšky jsou v úrovních. */
export interface Reading { depth: number; ground: number; surface: number; speed: number; sea: boolean; /** Půda a její vlhkost 0 až 1; null = nevsakuje. */ soil: string | null; wet: number | null; road?: string | null }
export function readingRows(p: Reading): HTMLElement[] {
  const water = p.depth > 0.004;
  const rows = [el('strong', {}, water ? `${p.sea ? 'Moře' : 'Hloubka'} ${num(p.depth, 2)}` : 'Sucho'), el('span', {}, `${water ? 'dno' : 'země'} ${num(p.ground)}${water ? ` · hladina ${num(p.surface, 2)}` : ''}`)];
  if (p.speed > 0.05 && water) rows.push(el('span', {}, `proud ${num(p.speed)} čtverce za s`));
  if (p.road) rows.push(el('span', {}, p.road));
  if (!p.sea && p.soil) rows.push(el('span', {}, `${p.soil}${p.wet === null ? '' : `, vlhkost ${Math.round(p.wet * 100)} %`}`));
  return rows;
}

export interface GaugeHost {
  canvas: HTMLElement; camera(): THREE.Camera;
  /** Co na místě je; null = mimo mapu. */
  read(x: number, z: number): Reading | null;
  /** Kde místo mapy leží v obraze. */
  place(x: number, z: number): [number, number];
  toast(text: string): void; changed(): void;
}
/** Vodočty položené nástrojem Měřit a štítek u myši. Společné klasické mapě i křivé síti. */
export class Gauges {
  private list: { x: number; z: number; box: HTMLElement }[] = [];
  private readonly probe = el('div', { className: 'gauge follow', hidden: true });
  private frames = 0;
  constructor(private readonly h: GaugeHost) { document.body.append(this.probe); }
  get count(): number { return this.list.length; }

  /** Položí vodočet, nebo sebere ten, který na místě je. */
  toggle(x: number, z: number): void {
    const near = this.list.findIndex((g) => Math.hypot(g.x - x, g.z - z) < 0.6);
    if (near >= 0) this.list.splice(near, 1)[0]!.box.remove();
    else if (this.list.length >= MAX_GAUGES) { this.h.toast(`Vodočtů může být nejvýš ${MAX_GAUGES}.`); return; }
    else { const box = el('div', { className: 'gauge' }); document.body.append(box); this.list.push({ x, z, box }); }
    this.h.changed();
  }
  clear(): void { for (const g of this.list) g.box.remove(); this.list = []; }

  /** Popisky drží nad svým místem na mapě, údaje se obnovují šestkrát za sekundu. mouse = kam ukazuje myš a kde je na obrazovce. */
  update(mouse: { x: number; z: number; sx: number; sy: number } | null): void {
    const { canvas } = this.h;
    const refresh = this.frames++ % 10 === 0;
    const { left, top, width: w, height: h } = canvas.getBoundingClientRect();
    for (const g of this.list) {
      const r = this.h.read(g.x, g.z);
      const [px, pz] = this.h.place(g.x, g.z);
      const at = new THREE.Vector3(px, Math.max(r?.ground ?? 0, r && r.depth > 0.004 ? r.surface : -Infinity) * LEVEL_H, pz).project(this.h.camera());
      g.box.style.transform = `translate(${left + ((at.x + 1) / 2) * w}px, ${top + ((1 - at.y) / 2) * h}px) translate(-50%, -100%)`;
      g.box.hidden = at.z > 1;
      if ((refresh || !g.box.hasChildNodes()) && r) g.box.replaceChildren(...readingRows(r));
    }
    const r = mouse && this.h.read(mouse.x, mouse.z);
    this.probe.hidden = !r;
    if (!r || !mouse) return;
    this.probe.style.transform = `translate(${mouse.sx + 18}px, ${mouse.sy + 14}px)`;
    this.probe.replaceChildren(...readingRows(r));
  }
}
