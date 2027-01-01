import * as THREE from 'three';
import { type Figure, Figures } from '../render/figures';
import { Shots } from '../render/shots';
import { type Flag, Flags } from '../render/flags';
import { pole, unitPole } from '../render/things';
import type { SideRule } from '../sim/rules';
import type { Clovek, Postavy } from './postavy';
import { rovny } from './scena';

/** Lidé a vlajky na křivé síti; vypadají a hýbou se jako v klasické hře. */
export class PostavyModel {
  readonly group = new THREE.Group();
  private readonly figurky = new Map<number, Figure>();
  private readonly tvary: Figures;
  private readonly vlajky: Flags;
  /** Střely a obrysy míst pro oddíl. */
  readonly strely: Shots;
  private kontrola = 0;
  /** Koho zrovna hráč vede. */
  vybrani: ReadonlySet<number> = new Set();
  /** Úroveň a životy vidět u všech. */
  set znaky(on: boolean) { this.tvary.all = on; }

  constructor(strany: () => readonly SideRule[]) {
    this.tvary = new Figures(strany, rovny);
    this.vlajky = new Flags(strany, rovny);
    this.strely = new Shots(rovny);
    this.group.add(this.tvary.group, this.vlajky.group, this.strely.group);
  }

  /** Vlajky na budovách; vrátí true, když je třeba kreslit dál. Za bezvětří se nehýbou, aby stránka zbytečně nekreslila. */
  vlaj(p: Postavy, dt: number, cas: number, vitr: readonly [number, number]): boolean {
    let jine = false;
    this.kontrola -= dt;
    if (this.kontrola <= 0) { this.kontrola = 0.25; const l: Flag[] = p.vlajky(); jine = this.vlajky.set(l); }
    return (this.vlajky.update(cas, vitr) && Math.hypot(...vitr) > 0.01) || jine;
  }

  /** Vrátí true, dokud se nějaká figurka hýbe. */
  ukaz(p: Postavy, dt: number, cas: number, kamera: THREE.Camera): boolean {
    const jsou = new Set(p.lide.map((u) => u.id));
    let hybe = false;
    for (const [id, f] of this.figurky) if (!jsou.has(id)) { this.tvary.drop(f, p.vojsko.fallen(id)); this.figurky.delete(id); hybe = true; }
    hybe = this.tvary.update(dt) || hybe;
    hybe = this.strely.update(p.vojsko.battle) || hybe;
    for (const u of p.lide) {
      let f = this.figurky.get(u.id);
      const [x, y, z] = u.misto;
      const strana = p.vojsko.side(u);
      const povysen = f !== undefined && f.rank < p.vojsko.rank(u);
      if (f && (f.side !== strana || f.rank !== p.vojsko.rank(u))) { this.tvary.drop(f, false); f = undefined; }
      if (!f) { this.figurky.set(u.id, f = this.tvary.make(u.kind, strana, p.vojsko.rank(u))); f.root.position.set(x, f.floor = y, z); if (povysen) this.tvary.promote(f); hybe = true; }
      const skryt = p.vojsko.brawls(u) || (u.doma !== undefined && p.naMiste(u) === null);
      const { position: o, rotation } = f.root;
      // Na střechu nebo do lodžie rovnou vyjde, neproletí zdí; stejně tak po kroku zpět.
      if (f.root.visible === skryt || Math.hypot(o.x - x, o.z - z) > 0.8) { f.root.visible = !skryt; o.set(x, f.floor = y, z); }
      if (skryt) continue;
      const k = 1 - Math.exp(-dt * 18);
      const [ax, az] = [x - o.x, z - o.z];
      o.x += ax * k; o.z += az * k;
      const jde = u.cesta.length > 0;
      if (jde) f.phase += dt * 11;
      // Ve věži stoupá plynule, na zemi se drží přesně terénu.
      f.floor = u.up || Math.abs(f.floor - y) > 0.3 ? f.floor + (y - f.floor) * Math.min(1, dt * 7) : y;
      o.y = f.floor + (jde && f.legs.length === 0 ? Math.abs(Math.sin(f.phase)) * 0.045 : 0);
      const chce = -Math.atan2(u.smer[1], u.smer[0]);
      const rozdil = Math.atan2(Math.sin(chce - rotation.y), Math.cos(chce - rotation.y));
      rotation.y += rozdil * Math.min(1, dt * 12);
      const mava = this.tvary.act(f, p.vojsko, u, u.pracuje, jde, dt, cas);
      this.tvary.mark(f, this.vybrani.has(u.id), p.vojsko.health(u), kamera, p.vojsko.ready(u), p.vojsko.fights(u));
      hybe ||= mava || jde || u.pracuje || Math.hypot(ax, az) > 0.002 || Math.abs(rozdil) > 0.01 || Math.abs(f.floor - y) > 0.002;
    }
    return hybe;
  }

  /** Člověk pod myší; dal = jak daleko po paprsku je zeď nebo zem, za kterou už vidět není. */
  pod(p: Postavy, ray: THREE.Ray, dal: number): Clovek | null {
    let best: Clovek | null = null;
    let kde = dal + 0.6;
    for (const u of p.lide) {
      if (p.vojsko.brawls(u) || (u.doma && p.naMiste(u) === null)) continue;
      const [x, y, z] = u.misto;
      const at = pole(ray, x, z, y, ...unitPole(p.vojsko.stature(u), y));
      if (at <= kde) { best = u; kde = at; }
    }
    return best;
  }
}
