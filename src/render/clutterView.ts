import * as THREE from 'three';
import { CENTER, edgeAt, SLOTS } from '../sim/clutter';
import { courtyards, houseStyle, SIDES } from '../sim/houses';
import type { World } from '../sim/world';
import { CLUTTER, cropModel, type Look } from './clutterModels';
import type { Pool } from './clutterParts';
import { joinParts, MeshBuilder, type MeshPart } from './meshBuilder';

/** Mapa se kreslí po kusech, aby položení jedné lavičky nepřepočítalo celé město. */
const CHUNK = 12;
interface Chunk { key: string; mesh: THREE.Mesh; solid: MeshPart }

/** Kolik mezery zbývá za hranou čtverce ke stěně, aby lavička nestála půl kroku od domu. */
function reach(w: World, x: number, y: number, d: number): number {
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  const s = w.isLand(i, j) ? w.structureAt(i, j) : null;
  if (s?.type === 'house' && !s.ruined && !courtyards(w)[w.tile(x, y)]) return houseStyle(w, s).inset - 0.03;
  if (s?.type === 'wall' && !s.ruined) return 0.5 - w.rules.walls[s.kind]!.widths[s.thick]! / 2 - 0.03;
  return -0.06;
}

export class ClutterView {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<number, Chunk>();
  private seen = '';

  constructor(private readonly world: World, private readonly mat: THREE.Material) {}

  /** Trojúhelníky, od kterých se odráží hráč na procházce; pole mezi ně nepatří. */
  get solid(): Float32Array[] { return [...this.chunks.values()].map((c) => c.solid.position); }

  update(): void {
    const { world: w } = this;
    const { clutter, terrain, structures } = w.rev;
    const key = [clutter, terrain, structures, w.climate.season].join();
    if (key === this.seen) return;
    this.seen = key;
    // Co je v kterém kusu; podle toho se pozná, jestli se v něm něco změnilo.
    const lists = new Map<number, { items: [number, string][]; fences: [number, string][]; fields: number[] }>();
    const at = (x: number, y: number): { items: [number, string][]; fences: [number, string][]; fields: number[] } => {
      const k = Math.floor(y / CHUNK) * 1024 + Math.floor(x / CHUNK);
      let l = lists.get(k);
      if (!l) { l = { items: [], fences: [], fields: [] }; lists.set(k, l); }
      return l;
    };
    for (const [k, kind] of w.clutter) { const t = Math.floor(k / SLOTS); at(t % w.w, Math.floor(t / w.w)).items.push([k, kind]); }
    for (const [e, kind] of w.fences) { const { x, y } = edgeAt(w, e); at(x, y).fences.push([e, kind]); }
    w.fields.forEach((c, t) => { if (c > 0) at(t % w.w, Math.floor(t / w.w)).fields.push(t); });
    for (const [k, c] of this.chunks) if (!lists.has(k)) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); this.chunks.delete(k); }
    const along = furrows(w);
    const pools = poolsOf(w, w.clutter);
    for (const [k, l] of lists) {
      const [cx, cy] = [(k % 1024) * CHUNK, Math.floor(k / 1024) * CHUNK];
      let near = '';
      for (let y = cy - 1; y <= cy + CHUNK; y++) for (let x = cx - 1; x <= cx + CHUNK; x++) {
        if (!w.isLand(x, y)) continue;
        const s = w.structureAt(x, y);
        near += w.corners(x, y).map((v) => Math.round(v * 20)).join('.') + (s ? s.type[0]! + (s.house?.style ?? s.thick) : '');
      }
      const sign = `${w.climate.season}|${near}|${l.items.sort((a, b) => a[0] - b[0]).map(([i, kind]) => i + kind + (pools.has(i) ? JSON.stringify(pools.get(i)) : '')).join()}|${l.fences.map(([e, kind]) => `${e}${kind}${w.fences.has(e - 2)}${w.fences.has(e + 2)}`).join()}|${l.fields.map((t) => `${t}:${w.fields[t]}${along[t]}`).join()}`;
      const old = this.chunks.get(k);
      if (old?.key === sign) continue;
      const solid = new MeshBuilder();
      const soft = new MeshBuilder();
      for (const [i, kind] of l.items) placeItem(solid, w, i, kind, pools.get(i));
      for (const [e, kind] of l.fences) placeFence(solid, w, e, kind);
      for (const t of l.fields) {
        const [x, y] = [t % w.w, Math.floor(t / w.w)];
        const one = new MeshBuilder();
        cropModel(one, w.rules.clutter.crops[w.cropIds[w.fields[t]! - 1]!]!, w.climate.season, t);
        soft.stamp(one, x + 0.5, 0, y + 0.5, along[t] ? Math.PI / 2 : 0, 1, (px, pz) => w.ground(px, pz));
      }
      const part = solid.part();
      const geometry = joinParts([part, soft.part()]);
      if (old) { old.mesh.geometry.dispose(); old.mesh.geometry = geometry; old.key = sign; old.solid = part; continue; }
      const mesh = new THREE.Mesh(geometry, this.mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.chunks.set(k, { key: sign, mesh, solid: part });
    }
  }
}

/** Brázdy vedou podél delší strany pole. */
function furrows(w: World): Uint8Array {
  const out = new Uint8Array(w.w * w.h);
  const done = new Uint8Array(w.w * w.h);
  w.fields.forEach((c, t) => {
    if (c === 0 || done[t]) return;
    const part = [t];
    done[t] = 1;
    let [x0, x1, y0, y1] = [Infinity, -1, Infinity, -1];
    for (let i = 0; i < part.length; i++) {
      const [x, y] = [part[i]! % w.w, Math.floor(part[i]! / w.w)];
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      for (const [dx, dy] of SIDES) { const n = w.tile(x + dx, y + dy); if (w.isLand(x + dx, y + dy) && !done[n] && w.fields[n] === c) { done[n] = 1; part.push(n); } }
    }
    if (y1 - y0 > x1 - x0) for (const p of part) out[p] = 1;
  });
  return out;
}

const TURN = SIDES.map(([dx, dy]) => Math.atan2(dx, -dy));

export function modelOf(kind: string, look: Look): MeshBuilder {
  const m = new MeshBuilder();
  CLUTTER[kind]?.(m, look);
  return m;
}

/** Průhledný náhled toho, co se chystá položit. */
export function ghostGeometry(w: World, items: [number, string][], fences: [number, string][]): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const joins = items.some(([, kind]) => w.rules.clutter.items[kind]?.joins);
  const pools = joins ? poolsOf(w, new Map([...w.clutter, ...items])) : null;
  for (const [k, kind] of items) placeItem(m, w, k, kind, pools?.get(k));
  for (const [e, kind] of fences) placeFence(m, w, e, kind);
  return m.build();
}

/** Jak na sebe navazují nádrže: soused musí být stejného druhu a ve stejné výšce, hladina je společná. */
export function poolsOf(w: World, clutter: ReadonlyMap<number, string>): Map<number, Pool> {
  const out = new Map<number, Pool>();
  const kinds = new Map<number, { key: number; kind: string }>();
  for (const [key, kind] of clutter) if (key % SLOTS >= CENTER && w.rules.clutter.items[kind]?.joins) kinds.set(Math.floor(key / SLOTS), { key, kind });
  const high = (x: number, y: number): number => w.ground(x + 0.5, y + 0.5);
  const same = (x: number, y: number, i: number, j: number): boolean => w.isLand(i, j) && kinds.get(w.tile(i, j))?.kind === kinds.get(w.tile(x, y))!.kind && Math.abs(high(i, j) - high(x, y)) < 0.02;
  const seen = new Set<number>();
  for (const start of [...kinds.keys()].sort((a, b) => a - b)) {
    if (seen.has(start)) continue;
    seen.add(start);
    const part: [number, number][] = [[start % w.w, Math.floor(start / w.w)]];
    for (let k = 0; k < part.length; k++) {
      const [x, y] = part[k]!;
      const joins = SIDES.map(([dx, dy]) => same(x, y, x + dx, y + dy));
      const corners = SIDES.map(([dx, dy], d) => { const [ex, ey] = SIDES[(d + 1) % 4]!; return joins[d]! && joins[(d + 1) % 4]! && same(x, y, x + dx + ex, y + dy + ey); });
      out.set(kinds.get(w.tile(x, y))!.key, { joins, corners, center: null });
      SIDES.forEach(([dx, dy], d) => { const t = joins[d] ? w.tile(x + dx, y + dy) : start; if (!seen.has(t)) { seen.add(t); part.push([x + dx, y + dy]); } });
    }
    const [xs, ys] = [part.map((p) => p[0]), part.map((p) => p[1])];
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const [a, b] = [Math.max(...xs) - x0 + 1, Math.max(...ys) - y0 + 1];
    // Střed obdélníku; nepravidelná nádrž má ozdobu na čtverci, který je mu nejblíž.
    let [cx, cy] = [x0 + a / 2, y0 + b / 2];
    const full = a * b === part.length;
    if (!full) { const [px, py] = part.reduce((p, q) => (Math.hypot(q[0] + 0.5 - cx, q[1] + 0.5 - cy) < Math.hypot(p[0] + 0.5 - cx, p[1] + 0.5 - cy) - 1e-9 ? q : p)); [cx, cy] = [px + 0.5, py + 0.5]; }
    const [tx, ty] = [Math.floor(cx), Math.floor(cy)];
    out.get(kinds.get(w.tile(tx, ty))!.key)!.center = { x: cx - tx - 0.5, z: cy - ty - 0.5, size: full ? Math.min(2.2, 1 + 0.6 * (Math.min(a, b) - 1)) : 1 };
  }
  return out;
}

function placeItem(m: MeshBuilder, w: World, key: number, kind: string, pool?: Pool): void {
  const t = Math.floor(key / SLOTS);
  const slot = key % SLOTS;
  const [x, y] = [t % w.w, Math.floor(t / w.w)];
  const one = modelOf(kind, { seed: key % 9973, season: w.climate.season, pool });
  if (pool) { m.stamp(one, x + 0.5, w.ground(x + 0.5, y + 0.5), y + 0.5, 0); return; }
  if (slot >= CENTER) { m.stamp(one, x + 0.5, w.ground(x + 0.5, y + 0.5), y + 0.5, ((slot - CENTER) * Math.PI) / 2); return; }
  const [dx, dy] = SIDES[slot]!;
  const off = 0.5 + (w.fences.size > 0 && fenced(w, x, y, slot) ? -0.09 : reach(w, x, y, slot));
  const [px, pz] = [x + 0.5 + dx * off, y + 0.5 + dy * off];
  m.stamp(one, px, w.ground(px - dx * 0.12, pz - dy * 0.12), pz, TURN[slot]!);
}
const fenced = (w: World, x: number, y: number, d: number): boolean => w.fences.has(w.tile(x + Math.min(0, SIDES[d]![0]), y + Math.min(0, SIDES[d]![1])) * 2 + (d % 2));

function placeFence(m: MeshBuilder, w: World, e: number, kind: string): void {
  const { x, y, d } = edgeAt(w, e);
  // Východní hrana vede podél osy z, jižní podél osy x.
  const next = w.fences.has(d === 0 ? (w.tile(x, y) + w.w) * 2 : (w.tile(x, y) + 1) * 2 + 1);
  const one = modelOf(kind, { seed: e % 9973, season: w.climate.season, ends: [true, next] });
  m.stamp(one, d === 0 ? x + 1 : x + 0.5, 0, d === 0 ? y + 0.5 : y + 1, d === 0 ? Math.PI / 2 : 0, 1, (px, pz) => w.ground(Math.min(w.w - 1.001, px), Math.min(w.h - 1.001, pz)));
}
