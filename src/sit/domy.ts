import type { Mrizka } from './generator';
import type { Bod } from './sit';

/**
 * Jednoduché zkušební domy na libovolné mřížce čtyřúhelníků: stěny podle hran buňky, okna, dveře do ulice a střecha,
 * jejíž hřeben jde ze středu buňky ke středům hran, za kterými dům pokračuje. Žádné modely ze hry se tu nepoužívají.
 */
export const REZIMY = { nic: 'jen mřížka', ulice: 'ulice a domy', vsude: 'dům všude' } as const;
export const STRECHY = { mix: 'různé', sedlova: 'sedlové', valbova: 'valbové', plocha: 'ploché' } as const;
export interface VolbyDomu { rezim: keyof typeof REZIMY; ulic: number; podlazi: number; delka: number; hustota: number; odstup: number; strecha: keyof typeof STRECHY }
export const VYCHOZI_DOMY: VolbyDomu = { rezim: 'ulice', ulic: 3, podlazi: 3, delka: 2, hustota: 0.95, odstup: 0.1, strecha: 'mix' };
export const MEZE_DOMU = { ulic: [1, 8, 1], podlazi: [1, 4, 1], delka: [1, 4, 1], hustota: [0.2, 1, 0.05], odstup: [0, 0.25, 0.01] } as const;
export function upravDomy(v: Partial<Record<keyof VolbyDomu, unknown>>): VolbyDomu {
  const out: Record<string, unknown> = { ...VYCHOZI_DOMY };
  for (const [k, [lo, hi, step]] of Object.entries(MEZE_DOMU)) { const n = v[k as keyof VolbyDomu]; if (typeof n === 'number' && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, step === 1 ? Math.round(n) : n)); }
  for (const [k, list] of Object.entries({ rezim: REZIMY, strecha: STRECHY })) { const n = v[k as keyof VolbyDomu]; if (typeof n === 'string' && Object.hasOwn(list, n)) out[k] = n; }
  return out as unknown as VolbyDomu;
}

export interface Mesto { ulice: Set<number>; /** Podlaží domu v buňce, 0 = volno. */ podlazi: number[]; /** Číslo domu; buňky téhož domu mají společnou střechu. */ dum: number[] }
const mix = (a: number, b = 0): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 77, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const mid = (g: Mrizka, i: number): Bod => [0, 1].map((c) => g.quads[i]!.reduce((n, p) => n + g.P[p]![c]!, 0) / 4) as Bod;

/** Kterou hranou se z buňky i přes hranu k vejde do sousední. */
const entry = (g: Mrizka, i: number, j: number): number => g.sousedi[j]!.indexOf(i);
/** Pás buněk: vejde se jednou hranou a vyjde protější, na konci mřížky nebo v kruhu skončí. */
export function pas(g: Mrizka, start: number, side: number): number[] {
  const out = [start];
  for (const d of [side, (side + 2) % 4]) {
    let [c, k] = [start, d];
    for (let n = 0; n < g.quads.length; n++) {
      const j = g.sousedi[c]![k]!;
      if (j < 0 || j === start) break;
      out.push(j);
      k = (entry(g, c, j) + 2) % 4;
      c = j;
    }
  }
  return out;
}

/** Rozvrhne ulice a domy; upravy jsou ruční změny podlaží, −1 znamená ulici. */
export function rozvrhni(g: Mrizka, v: VolbyDomu, seminko: number, upravy: ReadonlyMap<number, number> = new Map()): Mesto {
  const n = g.quads.length;
  const ulice = new Set<number>();
  if (v.rezim === 'ulice') {
    // První dvě ulice se kříží uprostřed, další začínají co nejdál od dosavadních a od okraje.
    const at = g.quads.map((_, i) => mid(g, i));
    const edge = at.filter((_, i) => g.sousedi[i]!.includes(-1));
    const far = at.map(([x, y]) => 1.3 * Math.min(...edge.map((p) => Math.hypot(p[0] - x, p[1] - y))));
    let start = at.reduce((b, p, i) => (Math.hypot(...p) < Math.hypot(...at[b]!) ? i : b), 0);
    for (let s = 0; s < v.ulic; s++) {
      for (const c of pas(g, start, s % 2)) { if (ulice.has(c)) continue; ulice.add(c); const [x, y] = at[c]!; at.forEach((p, i) => { far[i] = Math.min(far[i]!, Math.hypot(p[0] - x, p[1] - y)); }); }
      if (s > 0) start = far.reduce((b, d, i) => (d > far[b]! ? i : b), 0);
    }
  }
  for (const [i, f] of upravy) if (i < n) { if (f < 0) ulice.add(i); else ulice.delete(i); }
  const podlazi = Array<number>(n).fill(0);
  const dum = Array<number>(n).fill(-1);
  const wanted = (i: number): boolean => !ulice.has(i) && v.rezim !== 'nic' && (v.rezim === 'vsude' || g.sousedi[i]!.some((j) => j >= 0 && ulice.has(j))) && mix(seminko, i) < v.hustota;
  for (let i = 0; i < n; i++) {
    if (dum[i] !== -1 || upravy.has(i) || !wanted(i)) continue;
    const f = 1 + Math.floor(mix(seminko + 31, i) * v.podlazi);
    const length = 1 + Math.floor(mix(seminko + 57, i) * v.delka);
    // Dům roste podél ulice: přes hranu, za kterou ulice není.
    const side = [0, 1].sort((a, b) => street(b) - street(a))[1]!;
    function street(k: number): number { return [k, k + 2].filter((e) => { const j = g.sousedi[i]![e]!; return j >= 0 && ulice.has(j); }).length; }
    let [c, k] = [i, side];
    for (let l = 0; l < length; l++) {
      dum[c] = i; podlazi[c] = f;
      const j = g.sousedi[c]![k]!;
      if (j < 0 || dum[j] !== -1 || upravy.has(j) || !wanted(j)) break;
      k = (entry(g, c, j) + 2) % 4;
      c = j;
    }
  }
  for (const [i, f] of upravy) if (i < n && f > 0) { podlazi[i] = f; dum[i] = i; }
  return { ulice, podlazi, dum };
}

type RGB = [number, number, number];
const hex = (s: string): RGB => [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2) as RGB;
const WALLS = ['#f0dcb4', '#e8b98e', '#d9e0cf', '#eacb7e', '#c9d8e4', '#e3a28a', '#f3ead8'].map(hex);
const ROOFS = ['#c0573a', '#a8483a', '#5f7086', '#8a6a4a', '#d07a45'].map(hex);
const [GLASS, FRAME, DOOR, SOLE] = [hex('#33506b'), hex('#fbf5e6'), hex('#6b4428'), hex('#8d8579')];
const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const PODLAZI = 0.62;

export interface Model { pos: number[]; col: number[]; /** Domy, jejichž buňka je moc křivá na rovný obrys. */ krive: number }
/** Trojúhelníky všech domů; osa y míří vzhůru a buňka [x, y] leží na [x, 0, y]. */
export function postav(g: Mrizka, m: Mesto, v: VolbyDomu, vyska: (uzel: number) => number = () => 0): Model {
  const pos: number[] = [];
  const col: number[] = [];
  let krive = 0;
  type V = [number, number, number];
  const tri = (a: V, b: V, c: V, k: RGB): void => { pos.push(...a, ...b, ...c); col.push(...k, ...k, ...k); };
  const quad = (a: V, b: V, c: V, d: V, k: RGB): void => { tri(a, b, c, k); tri(a, c, d, k); };
  // Dům stojí na nejvyšším rohu svých buněk, zdi sahají až k nejnižšímu.
  const zem = new Map<number, [number, number]>();
  g.quads.forEach((q, i) => { if (m.podlazi[i]! === 0) return; const l = [...q.map(vyska), ...(zem.get(m.dum[i]!) ?? [])]; zem.set(m.dum[i]!, [Math.min(...l), Math.max(...l)]); });
  g.quads.forEach((q, i) => {
    const f = m.podlazi[i]!;
    if (f === 0) return;
    const start = pos.length;
    const [dole, nahore] = zem.get(m.dum[i]!)!;
    const usad = (): void => { for (let n = start + 1; n < pos.length; n += 3) pos[n] = pos[n] === 0 ? dole : pos[n]! + nahore; };
    const unit = m.dum[i]!;
    const pts = q.map((p) => g.P[p]!);
    const same = [0, 1, 2, 3].map((k) => { const j = g.sousedi[i]![k]!; return j >= 0 && m.dum[j] === unit; });
    const other = [0, 1, 2, 3].map((k) => { const j = g.sousedi[i]![k]!; return j >= 0 && m.podlazi[j]! > 0 ? Math.max(0, m.podlazi[j]! + (zem.get(m.dum[j]!)![1] - nahore) / PODLAZI) : 0; });
    // Volná stěna ustoupí od hrany buňky, k sousednímu domu přiléhá.
    const back = other.map((o) => (o > 0 ? 0 : v.odstup));
    const normal = pts.map((a, k): Bod => { const b = pts[(k + 1) % 4]!; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    const C = pts.map((p, k): Bod => {
      const [h, o] = [(k + 3) % 4, k];
      const [a, b] = [normal[h]!, normal[o]!];
      const det = a[0] * b[1] - a[1] * b[0];
      if (Math.abs(det) < 0.15) return [p[0] + a[0] * Math.max(back[h]!, back[o]!), p[1] + a[1] * Math.max(back[h]!, back[o]!)];
      const [x, y] = [(back[h]! * b[1] - back[o]! * a[1]) / det, (a[0] * back[o]! - b[0] * back[h]!) / det];
      const l = Math.hypot(x, y);
      const s = l > v.odstup * 2.2 ? (v.odstup * 2.2) / l : 1;
      return [p[0] + x * s, p[1] + y * s];
    });
    if (C.some((c, k) => { const [a, b] = [C[(k + 3) % 4]!, C[(k + 1) % 4]!]; return (c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0]) <= 0; })) krive++;
    const wall = WALLS[Math.floor(mix(unit, 1) * WALLS.length)]!;
    const roof = ROOFS[Math.floor(mix(unit, 2) * ROOFS.length)]!;
    const top = f * PODLAZI;
    const at = (c: Bod, y: number): V => [c[0], y, c[1]];
    const streets = [0, 1, 2, 3].filter((k) => { const j = g.sousedi[i]![k]!; return j >= 0 && m.ulice.has(j); });
    const open = [0, 1, 2, 3].filter((k) => other[k] === 0);
    const door = i === unit ? (streets[0] ?? open[0] ?? -1) : -1;
    for (let k = 0; k < 4; k++) {
      if (same[k]) continue;
      const [a, b] = [C[k]!, C[(k + 1) % 4]!];
      const from = Math.min(top, other[k]! * PODLAZI);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (from >= top || len < 0.02) continue;
      quad(at(a, from), at(a, top), at(b, top), at(b, from), wall);
      // Destička na zdi: podíl délky u, šířka w, výšky y0 až y1 a vzdálenost před lícem.
      const n = normal[k]!;
      const plate = (u: number, w: number, y0: number, y1: number, off: number, c: RGB): void => {
        const p = (t: number, y: number): V => [a[0] + ((b[0] - a[0]) * t) / len - n[0] * off, y, a[1] + ((b[1] - a[1]) * t) / len - n[1] * off];
        quad(p(u * len - w / 2, y0), p(u * len - w / 2, y1), p(u * len + w / 2, y1), p(u * len + w / 2, y0), c);
      };
      if (from === 0) plate(0.5, len, 0, 0.07, 0.012, SOLE);
      const count = Math.floor(len / 0.34);
      for (let e = Math.round(from / PODLAZI); e < f; e++) for (let s = 0; s < count; s++) {
        const y = e * PODLAZI;
        const u = (s + 0.5) / count;
        if (e === 0 && k === door && s === Math.floor(count / 2)) { plate(u, 0.2, 0, 0.44, 0.014, FRAME); plate(u, 0.15, 0, 0.41, 0.02, DOOR); continue; }
        plate(u, 0.16, y + 0.2, y + 0.46, 0.014, FRAME);
        plate(u, 0.115, y + 0.225, y + 0.435, 0.02, GLASS);
      }
      if (count === 0 && k === door) plate(0.5, Math.min(0.15, len * 0.7), 0, 0.41, 0.02, DOOR);
    }
    const kind = v.strecha === 'mix' ? (['sedlova', 'sedlova', 'valbova', 'plocha'] as const)[Math.floor(mix(unit, 3) * 4)]! : v.strecha;
    if (kind === 'plocha') {
      const t = top + 0.012;
      quad(at(C[0]!, t), at(C[3]!, t), at(C[2]!, t), at(C[1]!, t), dim(wall, 0.72));
      for (let k = 0; k < 4; k++) if (!same[k] && other[k]! <= f) {
        const [a, b, n] = [C[k]!, C[(k + 1) % 4]!, normal[k]!];
        const inner = (p: Bod): Bod => [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05];
        quad(at(a, top), at(a, top + 0.12), at(b, top + 0.12), at(b, top), wall);
        quad(at(inner(b), top), at(inner(b), top + 0.12), at(inner(a), top + 0.12), at(inner(a), top), dim(wall, 0.9));
        quad(at(a, top + 0.12), at(inner(a), top + 0.12), at(inner(b), top + 0.12), at(b, top + 0.12), dim(wall, 1.08));
      }
      usad();
      return;
    }
    // Hřeben: ze středu ke každé hraně, za kterou týž dům pokračuje; volný konec sedlové střechy má štít.
    const side = (k: number): number => { const [a, b] = [C[k]!, C[(k + 1) % 4]!]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
    const linked = [0, 1, 2, 3].filter((k) => same[k]);
    const ridge = new Set(linked);
    if (kind === 'sedlova' || linked.length === 1) {
      if (linked.length === 1) { if (kind === 'sedlova') ridge.add((linked[0]! + 2) % 4); } else if (linked.length === 0) {
        // Osamělý dům: podél ulice, jinak podél delší osy.
        const axis = streets.length > 0 && streets.length < 3 ? (streets[0]! + 1) % 2 : side(0) + side(2) > side(1) + side(3) ? 1 : 0;
        ridge.add(axis).add(axis + 2);
      }
    }
    const width = (Math.min(side(0) + side(2), side(1) + side(3)) / 2) || 1;
    // Výška hřebene patří celému domu, jinak by na hranicích buněk skákal.
    const rise = linked.length > 0 ? 0.5 : Math.min(0.62, width * 0.58);
    const c0: Bod = [(C[0]![0] + C[1]![0] + C[2]![0] + C[3]![0]) / 4, (C[0]![1] + C[1]![1] + C[2]![1] + C[3]![1]) / 4];
    const peak = at(c0, top + rise);
    for (let k = 0; k < 4; k++) {
      const [a, b] = [C[k]!, C[(k + 1) % 4]!];
      const shade = dim(roof, 0.92 + 0.12 * ((k + i) % 2));
      if (!ridge.has(k)) { tri(at(a, top), peak, at(b, top), shade); continue; }
      const half: Bod = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const M = at(half, top + rise);
      tri(at(a, top), peak, M, shade);
      tri(M, peak, at(b, top), shade);
      if (!same[k]) tri(at(a, top), M, at(b, top), wall);
    }
    usad();
  });
  return { pos, col, krive };
}
