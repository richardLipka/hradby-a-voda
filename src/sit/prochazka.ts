import { Walker } from '../render/walker';
import { type Climb, CLIMB_WIDE, climbKind, climbOf } from '../sim/climbs';
import { SUB } from '../sim/constants';
import { SIDES } from '../sim/houses';
import type { Tree, World } from '../sim/world';
import { bodBunky, type Krajina, vBunce, vyskaBunky, zlomky } from './krajina';
import { MAPKA } from './mapka';
import { naSit } from './obecModel';
import type { Obec, Osada } from './osada';
import type { Dlazba } from './scena';
import type { Bod } from './sit';

/** Co chodec potřebuje vědět o městě. */
export interface Mesto { readonly osada: Osada; readonly obec: Obec; readonly krajina: Krajina; readonly dlazba: ReadonlyMap<number, Dlazba>; /** Trojúhelníky staveb v ohnutých souřadnicích sítě. */ pevne(): Float32Array }

/** Souřadnice chodce začínají v rohu krajiny, aby byly kladné jako na mapě hry. */
export const posun = (k: Krajina): Bod => [k.x0, k.z0];

/** Procházka po křivé síti: chodec klasické hry nad krajinou sítě. Po každé změně města zavolej zmena(). */
export class Prochazka {
  readonly chodec: Walker;
  private verze = 0;
  private schody: Bod[][] = [];
  private stromy: Tree[][] = [];
  private pripraveno = -1;

  constructor(private readonly mesto: () => Mesto) {
    const self = this;
    const k = (): Krajina => mesto().krajina;
    const svet = {
      get w() { return k().w; }, get h() { return k().h; }, get water() { return k().water; }, get rules() { return k().rules; },
      climate: { season: 'summer' }, rocks: [] as number[],
      get trees() { self.priprav(); return self.stromy; },
      get rev() { const v = self.verze; return { terrain: v, structures: v, trees: v, rocks: v, clutter: v }; },
      ground: (x: number, z: number) => this.zem(x, z),
      cellAt: (x: number, z: number) => bunkaVody(k(), x, z),
      depthAt: (x: number, z: number) => k().water.depth[bunkaVody(k(), x, z)]!,
    };
    this.chodec = new Walker(svet as unknown as World, () => { const p = mesto().pevne(); const [x0, z0] = posun(k()); for (let i = 0; i < p.length; i += 3) { p[i]! -= x0; p[i + 2]! -= z0; } return p; }, (x, z) => { self.priprav(); return self.schody.some((s) => uvnitr(s, x, z)); });
  }

  zmena(): void { this.verze++; }

  /** Buňka sítě v místě chodce, −1 = mimo síť. */
  bunka(x: number, z: number): number {
    const { krajina: k } = this.mesto();
    const { nx, ny } = k.water;
    const [i, j] = [Math.floor(x * SUB), Math.floor(z * SUB)];
    // Buňka uprostřed políčka vody platí skoro vždycky, na hranici rozhodne přesný tvar.
    const seen = new Set<number>();
    for (const [a, b] of OKOLO) { const [p, q] = [i + a, j + b]; if (p < 0 || q < 0 || p >= nx || q >= ny) continue; const c = k.kde[q * nx + p]!; if (c < 0 || seen.has(c)) continue; seen.add(c); if (vBunce(k.g, c, x + k.x0, z + k.z0)) return c; }
    return -1;
  }

  /** Výška země i s dlažbou nábřeží, přesně tak, jak je nakreslená. */
  zem(x: number, z: number): number {
    const { krajina: k, dlazba } = this.mesto();
    const b = this.bunka(x, z);
    if (b < 0) {
      // Pláž kolem sítě: plynule mezi body jemné mřížky.
      const [p, q] = [Math.min(k.w, Math.max(0, x)) * SUB, Math.min(k.h, Math.max(0, z)) * SUB];
      const [i, j] = [Math.min(k.w * SUB - 1, Math.floor(p)), Math.min(k.h * SUB - 1, Math.floor(q))];
      const [u, v] = [p - i, q - j];
      const at = (a: number, c: number): number => k.ground((i + a) / SUB, (j + c) / SUB);
      return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
    }
    const [u, v] = zlomky(k.g, b, x + k.x0, z + k.z0);
    const zem = vyskaBunky(k.g, k.teren.urovne, b, u, v);
    const d = dlazba.get(b);
    if (!d) return zem;
    if (d.pole) return d.pole[Math.min(SUB - 1, Math.floor(v * SUB)) * SUB + Math.min(SUB - 1, Math.floor(u * SUB))]!;
    if (d.roh === undefined) return d.h;
    const [ru, rv] = [d.roh === 1 || d.roh === 2 ? 1 - u : u, d.roh >= 2 ? 1 - v : v];
    return ru + rv <= 1 ? d.h : zem;
  }

  private priprav(): void {
    if (this.pripraveno === this.verze) return;
    this.pripraveno = this.verze;
    const { osada, obec, krajina: k } = this.mesto();
    this.stromy = Array.from({ length: k.w * k.h }, () => []);
    for (const [b, l] of obec.stromy) for (const t of l) {
      const [x, z] = bodBunky(k.g, b, 0.5 + t.ox, 0.5 + t.oy);
      const [p, q] = [x - k.x0, z - k.z0];
      this.stromy[Math.floor(q) * k.w + Math.floor(p)]!.push({ ...t, ox: p - Math.floor(p) - 0.5, oy: q - Math.floor(q) - 0.5 });
    }
    // Schody na hradby jsou strmé, chodec na nich zvedá nohy výš.
    this.schody = [];
    for (const b of new Set([...obec.veci].filter(([, kind]) => osada.rules.clutter.items[kind]?.climb).map(([key]) => Math.floor(key / 8)))) {
      const m = osada.mapka([b])!;
      const w = osada.svetPro(m, obec, osada.prostranstvi(obec));
      const [x, y] = [m.pole[0]! % MAPKA, Math.floor(m.pole[0]! / MAPKA)];
      for (let d = 0; d < 4; d++) if (climbKind(w, x, y, d)) this.schody.push(obrys(climbOf(w, x, y, d), x, y).map(([a, c]): Bod => { const [p, q] = naSit(m, a, c); return [p - k.x0, q - k.z0]; }));
    }
  }
}
const OKOLO = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const;
export function bunkaVody(k: Krajina, x: number, z: number): number { const { nx, ny } = k.water; return Math.min(ny - 1, Math.max(0, Math.floor(z * SUB))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x * SUB))); }
function obrys(c: Climb, x: number, y: number): Bod[] {
  const [ox, oy] = SIDES[c.d]!;
  const at = (podel: number, ven: number): Bod => [x + 0.5 + ox * ven + c.along[0] * c.up * podel, y + 0.5 + oy * ven + c.along[1] * c.up * podel];
  return [at(-0.65, c.face), at(0.5, c.face), at(0.5, c.face + CLIMB_WIDE), at(-0.65, c.face + CLIMB_WIDE)];
}
/** Leží bod v konvexním čtyřúhelníku? Pořadí rohů může jít oběma směry. */
function uvnitr(p: Bod[], x: number, z: number): boolean {
  let [plus, minus] = [false, false];
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; const s = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]); if (s > 0) plus = true; else if (s < 0) minus = true; });
  return !(plus && minus);
}
