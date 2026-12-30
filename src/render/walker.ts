import * as THREE from 'three';
import { onClimb } from '../sim/climbs';
import type { World } from '../sim/world';
import { plantHeight } from './treeModels';

/** Míry postavy jsou jako u dělníka na mapě. */
export const EYE = 0.44;
const TALL = 0.5;
const GIRTH = 0.09;
/** Na tak vysoký schod se vyjde bez skoku. */
const STEP = 0.14;
/** Nejstrmější svah, který se dá vyjít; dělník zvládne také převýšení dvě úrovně na čtverec, i do rohu. */
const STEEP = 1.5;
const GRAVITY = 5.5;
const JUMP = 1.9;
const WALK = 1.6;
const RUN = 3.4;
const FLY = 4.5;
const FLY_FAST = 14;
/** Ponoření, při kterém se už plave. */
const AFLOAT = 0.27;
const CEILING = 45;

/** Co chce hráč: dopředu a do strany −1 až 1, nahoru a dolů jen při létání. */
export interface Wish { ahead: number; aside: number; rise: number; jump: boolean; fast: boolean }

/** Sloupec, který stojí v cestě: kmen, kaktus nebo skála. */
interface Post { x: number; z: number; r: number; foot: number; top: number; stand: boolean }

/** Trojúhelníky staveb roztříděné do mřížky, aby se hledalo jen v okolí. */
export class Solids {
  private readonly cells = new Map<number, number[]>();
  private readonly tri = new THREE.Triangle();
  private readonly near = new THREE.Vector3();
  private readonly at = new THREE.Vector3();

  constructor(private readonly pos: ArrayLike<number>) {
    for (let i = 0; i < pos.length; i += 9) {
      const [x0, x1] = [Math.min(pos[i]!, pos[i + 3]!, pos[i + 6]!), Math.max(pos[i]!, pos[i + 3]!, pos[i + 6]!)];
      const [z0, z1] = [Math.min(pos[i + 2]!, pos[i + 5]!, pos[i + 8]!), Math.max(pos[i + 2]!, pos[i + 5]!, pos[i + 8]!)];
      for (let z = Math.floor((z0 - GIRTH) * 2); z <= Math.floor((z1 + GIRTH) * 2); z++) {
        for (let x = Math.floor((x0 - GIRTH) * 2); x <= Math.floor((x1 + GIRTH) * 2); x++) {
          const key = z * 4096 + x;
          const list = this.cells.get(key);
          if (list) list.push(i); else this.cells.set(key, [i]);
        }
      }
    }
  }

  private around(x: number, z: number): number[] { return this.cells.get(Math.floor(z * 2) * 4096 + Math.floor(x * 2)) ?? []; }

  /** Nejvyšší plocha pod bodem, která není výš než limit; −∞ když tam nic není. */
  floor(x: number, z: number, limit: number): number {
    const { pos } = this;
    let best = -Infinity;
    for (const i of this.around(x, z)) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [pos[i]!, pos[i + 1]!, pos[i + 2]!, pos[i + 3]!, pos[i + 4]!, pos[i + 5]!, pos[i + 6]!, pos[i + 7]!, pos[i + 8]!];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-7) continue; // svislá stěna
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * ay + v * by + (1 - u - v) * cy;
      if (y <= limit && y > best) best = y;
    }
    return best;
  }

  /** Vytlačí kouli ze staveb. Šikmé plochy pod ní řeší podlaha, proto se do stran tlačí jen od stěn. */
  push(c: THREE.Vector3, hit: { roof: boolean }): void {
    for (const i of this.around(c.x, c.z)) {
      const { pos: q } = this;
      this.tri.a.set(q[i]!, q[i + 1]!, q[i + 2]!);
      this.tri.b.set(q[i + 3]!, q[i + 4]!, q[i + 5]!);
      this.tri.c.set(q[i + 6]!, q[i + 7]!, q[i + 8]!);
      this.tri.closestPointToPoint(c, this.near);
      this.at.subVectors(c, this.near);
      const d = this.at.length();
      if (d >= GIRTH || d < 1e-6) continue;
      const up = this.at.y / d;
      if (up > 0.75) continue;
      if (up < -0.75) { c.y -= GIRTH - d; hit.roof = true; continue; }
      const flat = Math.hypot(this.at.x, this.at.z);
      const want = Math.sqrt(GIRTH * GIRTH - this.at.y * this.at.y);
      c.x += (this.at.x / flat) * (want - flat);
      c.z += (this.at.z / flat) * (want - flat);
    }
  }
}

/** Procházka po mapě z pohledu očí. Svět jen čte, takže hru nijak neovlivní. */
export class Walker {
  /** Chodidla. */
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  flying = false;
  onGround = false;
  swimming = false;
  private eye = 0;
  private solids = new Solids([]);
  private posts = new Map<number, Post[]>();
  private seen = '';

  /** solid vrátí trojúhelníky všech staveb tak, jak jsou vidět. */
  constructor(private readonly world: World, private readonly solid: () => ArrayLike<number>, private readonly naSchodech: (x: number, z: number) => boolean = (x, z) => onClimb(world, x, z)) {}

  /** Postaví hráče na nejvyšší místo v daném bodě. */
  place(x: number, z: number, yaw: number): void {
    this.refresh();
    this.keepInside(this.pos.set(x, 0, z));
    this.pos.y = Math.max(this.floor(CEILING), this.waterTop() - AFLOAT);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.flying = false;
    this.eye = this.pos.y;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.55, 1.55);
  }

  setFlying(on: boolean): void {
    this.flying = on;
    if (on) this.vel.y = Math.max(this.vel.y, 1);
  }

  update(dt: number, wish: Wish): void {
    this.refresh();
    // Malé kroky, aby se ani při rychlém letu nedalo proskočit zdí.
    const speed = Math.max(this.vel.length(), this.flying ? (wish.fast ? FLY_FAST : FLY) : RUN);
    const n = Math.max(1, Math.ceil((speed * dt) / 0.04));
    for (let i = 0; i < n; i++) this.step(dt / n, wish);
    // Na schodech oči stoupají plynule.
    const d = this.pos.y - this.eye;
    this.eye = this.onGround && Math.abs(d) < 0.3 ? this.eye + d * (1 - Math.exp(-dt * 22)) : this.pos.y;
  }

  aim(camera: THREE.PerspectiveCamera): void {
    camera.position.set(this.pos.x, this.eye + EYE, this.pos.z);
    camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  private step(dt: number, wish: Wish): void {
    const { pos, vel } = this;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const len = Math.max(1, Math.hypot(wish.ahead, wish.aside));
    const [ahead, aside] = [wish.ahead / len, wish.aside / len];
    const under = this.waterTop() - pos.y;
    this.swimming = !this.flying && under > AFLOAT - 0.03;

    const pace = this.flying ? (wish.fast ? FLY_FAST : FLY) : (wish.fast ? RUN : WALK) * (this.swimming ? 0.6 : under > 0.05 ? 0.75 : 1);
    // Letí se tam, kam se hráč dívá.
    const level = this.flying ? Math.cos(this.pitch) : 1;
    const want = new THREE.Vector3((-sin * ahead * level + cos * aside) * pace, 0, (-cos * ahead * level - sin * aside) * pace);
    const grip = 1 - Math.exp(-dt * (this.flying ? 7 : this.onGround || this.swimming ? 14 : 3));
    vel.x += (want.x - vel.x) * grip;
    vel.z += (want.z - vel.z) * grip;
    if (this.flying) vel.y += ((Math.sin(this.pitch) * ahead + wish.rise) * pace - vel.y) * grip;
    else if (this.swimming) vel.y += (THREE.MathUtils.clamp((under - AFLOAT) * 6, -2, 1.5) - vel.y) * (1 - Math.exp(-dt * 8));
    else vel.y -= GRAVITY * dt;

    const slope = this.onGround && !this.flying && !this.swimming ? this.slide() : null;
    if (slope) { vel.x = slope.x; vel.z = slope.z; }
    if (wish.jump && !slope && !this.flying && (this.onGround || this.swimming)) { vel.y = JUMP; this.onGround = false; this.swimming = false; }

    // Každý směr zvlášť, aby se podél překážky dalo klouzat.
    if (this.climbable(pos.x + vel.x * dt, pos.z, Math.abs(vel.x * dt))) pos.x += vel.x * dt; else vel.x = 0;
    if (this.climbable(pos.x, pos.z + vel.z * dt, Math.abs(vel.z * dt))) pos.z += vel.z * dt; else vel.z = 0;
    const was = this.onGround;
    pos.y += vel.y * dt;
    this.collide();
    this.keepInside(pos);

    const floor = this.floor(Math.max(pos.y, pos.y - vel.y * dt) + STEP);
    // Kdo stál na zemi a jde z kopce, zůstane na ní.
    const stick = was && !this.flying && vel.y <= 0 && pos.y - floor < STEP;
    this.onGround = pos.y <= floor || stick;
    if (this.onGround) { pos.y = floor; vel.y = Math.max(0, vel.y); }
    if (this.flying) {
      pos.y = Math.min(Math.max(pos.y, this.waterTop() - AFLOAT), CEILING);
    }
  }

  private keepInside(p: THREE.Vector3): void {
    p.x = THREE.MathUtils.clamp(p.x, 0.2, this.world.w - 0.2);
    p.z = THREE.MathUtils.clamp(p.z, 0.2, this.world.h - 0.2);
  }

  /** Hladina v místě hráče, na suchu −∞. */
  private waterTop(): number {
    const { world, pos } = this;
    return world.depthAt(pos.x, pos.z) > 0.02 ? world.water.surface(world.cellAt(pos.x, pos.z)) : -Infinity;
  }

  private floor(limit: number): number {
    const { x, z } = this.pos;
    let y = Math.max(this.world.ground(x, z), this.solids.floor(x, z, limit));
    for (const p of this.postsNear(x, z)) if (p.stand && p.top <= limit && Math.hypot(p.x - x, p.z - z) < p.r) y = Math.max(y, p.top);
    return y;
  }

  /** Vejde se hráč na nové místo, nebo je před ním příliš strmý svah? */
  private climbable(x: number, z: number, d: number): boolean {
    if (x < 0 || z < 0 || x > this.world.w || z > this.world.h) return false;
    const { pos } = this;
    const rise = this.world.ground(x, z) - pos.y;
    return this.flying || this.swimming ? rise < STEP : rise <= Math.max(0.004, d * STEEP);
  }

  /** Na příliš strmé zemi se neudrží a sklouzne dolů; vrací rychlost skluzu. */
  private slide(): THREE.Vector3 | null {
    const { world, pos: { x, y, z } } = this;
    const here = world.ground(x, z);
    if (y > here + 0.02) return null;
    const e = 0.03;
    const gx = (world.ground(x + e, z) - world.ground(x - e, z)) / (2 * e);
    const gz = (world.ground(x, z + e) - world.ground(x, z - e)) / (2 * e);
    const g = Math.hypot(gx, gz);
    // Kolmý zářez pod zdí není svah.
    return g > STEEP && g < 12 ? new THREE.Vector3((-gx / g) * 1.6, 0, (-gz / g) * 1.6) : null;
  }

  private collide(): void {
    const { pos, vel } = this;
    const hit = { roof: false };
    const c = new THREE.Vector3();
    // Schody na hradbu jsou strmé: nohy zvedá přes několik stupňů naráz, naráží jen hlavou a rameny.
    for (const y of this.naSchodech(pos.x, pos.z) ? [TALL - GIRTH] : [STEP + GIRTH, (STEP + TALL) / 2, TALL - GIRTH]) {
      c.set(pos.x, pos.y + y, pos.z);
      this.solids.push(c, hit);
      pos.set(c.x, c.y - y, c.z);
    }
    if (hit.roof) vel.y = Math.min(0, vel.y);
    for (const p of this.postsNear(pos.x, pos.z)) {
      if (pos.y + STEP >= p.top || pos.y + TALL < p.foot) continue;
      const [dx, dz] = [pos.x - p.x, pos.z - p.z];
      const d = Math.hypot(dx, dz);
      const gap = p.r + GIRTH;
      if (d >= gap) continue;
      const k = d < 1e-6 ? 0 : gap / d;
      pos.x = p.x + (k === 0 ? gap : dx * k);
      pos.z = p.z + dz * k;
    }
  }

  private postsNear(x: number, z: number): Post[] {
    const out: Post[] = [];
    const [tx, tz] = [Math.floor(x), Math.floor(z)];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(...(this.posts.get((tz + dz) * this.world.w + tx + dx) ?? []));
    return out;
  }

  /** Po stavbě, kácení nebo úpravě terénu se překážky načtou znovu. */
  private refresh(): void {
    const { world } = this;
    const { terrain, structures, trees, rocks, clutter } = world.rev;
    const key = [terrain, structures, trees, rocks, clutter, world.climate.season].join();
    if (key === this.seen) return;
    const [t, s, , , c] = this.seen.split(',');
    if (t !== String(terrain) || s !== String(structures) || c !== String(clutter)) this.solids = new Solids(this.solid());
    this.seen = key;
    this.posts.clear();
    world.trees.forEach((list, i) => {
      const posts: Post[] = [];
      for (const tree of list) {
        const rule = world.rules.trees[tree.species]!;
        // Křovím a rákosím se dá projít, pařez se překročí.
        if (tree.state === 'stump' || rule.kind === 'shrub' || rule.kind === 'reed') continue;
        const [x, z] = [(i % world.w) + 0.5 + tree.ox, Math.floor(i / world.w) + 0.5 + tree.oy];
        const foot = world.ground(x, z);
        const h = plantHeight(rule, tree.size) * (tree.scale ?? 1);
        const r = rule.kind === 'cactus' ? Math.max(0.03, h * rule.crown.width) : 0.02 + 0.012 * tree.size;
        posts.push({ x, z, r, foot, top: foot + h, stand: false });
      }
      if (posts.length > 0) this.posts.set(i, posts);
    });
    world.rocks.forEach((amount, i) => {
      if (amount <= 0) return;
      const [x, z] = [(i % world.w) + 0.5, Math.floor(i / world.w) + 0.5];
      const foot = world.ground(x, z);
      this.posts.set(i, [...(this.posts.get(i) ?? []), { x: x - 0.05, z, r: 0.27, foot, top: foot + 0.36, stand: true }]);
    });
  }
}
