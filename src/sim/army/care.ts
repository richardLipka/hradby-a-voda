import type { CombatRules, UnitRule } from '../rules';
import type { At, Battlefield, Fighter, Soldier } from './field';
import type { Holding } from './holders';

/** Kde se dá léčit, kolik životů za sekundu to vrací a kolik sekund klidu ještě chybí. */
export interface Rest { where: 'home' | 'tent' | 'healer'; rate: number; left: number }

/** Kolik lidí za krok smí hledat cestu z ohně a za jak dlouho to zkusí znovu ten, kdo ji nenašel. */
const [SEARCHES, AGAIN] = [4, 1];

/**
 * Oheň a léčení. Kdo stojí v hořícím místě nebo domě, ztrácí životy a sám z něj uteče. Zraněný, který je chvíli v klidu
 * uvnitř domu své strany nebo ve stanu, se začne léčit; poplach, pohyb i oheň odpočinek přeruší.
 */
export class Care<U extends Fighter> {
  constructor(private readonly field: Battlefield<U>, private readonly soldier: (u: Fighter) => Soldier, private readonly host: {
    rule(u: U): UnitRule; combat(): CombatRules; maxHp(u: U): number; hurt(u: U, n: number): void; /** Plameny na postavě, kvůli kreslení. */ blaze(u: U, at: At): void; brawls(u: U): boolean; holders(): Map<number, Holding>;
  }) {}

  /** Komu oheň a léčení patří: lidem, ne strojům a lodím. Loď řeší oheň na palubě sama. */
  private frail(u: U, s: Soldier): boolean { const r = this.host.rule(u); return !r.engine && !r.ship && s.hp > 0 && s.aboard === undefined; }

  /** Kde by se zraněný léčil, kdyby měl klid; null = nikde. */
  private shelter(u: U, held: () => Map<number, Holding>): Omit<Rest, 'left'> | null {
    const { home, tent, healer, crafts } = this.host.combat().healing;
    const place = this.field.place(u);
    if (place?.house && !place.out) {
      if (held().get(place.key)?.side !== this.soldier(u).side) return null;
      return place.craft !== null && crafts.includes(place.craft) ? { where: 'healer', rate: healer } : { where: 'home', rate: home };
    }
    return !place && this.field.tent?.(u) ? { where: 'tent', rate: tent } : null;
  }
  private calm(u: U, s: Soldier): boolean { return s.alert <= 0 && this.field.left(u) === 0 && !this.field.busy(u) && !this.host.brawls(u); }
  /** Jak je na tom zraněný s léčením, do panelu. */
  state(u: U): Rest | null {
    const s = this.soldier(u);
    if (!this.frail(u, s) || s.hp >= this.host.maxHp(u) || this.field.heat?.(u)) return null;
    const r = this.shelter(u, () => this.host.holders());
    return r && { ...r, left: Math.max(0, this.host.combat().healing.rest - (s.rest ?? 0)) };
  }

  burns(u: U): boolean { return this.frail(u, this.soldier(u)) && !!this.field.heat?.(u); }

  /** true = někoho pálí oheň. */
  step(dt: number, here: ReadonlyMap<number, U>): boolean {
    const { healing, heat } = this.host.combat();
    let burning = false;
    let searches = SEARCHES;
    let known: Map<number, Holding> | null = null;
    const held = (): Map<number, Holding> => (known ??= this.host.holders());
    for (const u of here.values()) {
      const s = this.soldier(u);
      if (!this.frail(u, s)) continue;
      const fire = this.field.heat?.(u);
      if (fire) {
        this.host.hurt(u, (fire.inside ? heat.inside : heat.open) * fire.power * dt);
        delete s.rest;
        const at = this.field.at(u);
        if (at) this.host.blaze(u, at);
        burning = true;
        if (s.trapped) s.trapped = Math.max(0, s.trapped - dt);
        // Kdo obsluhuje stroj nebo se právě bije, zůstane.
        if (s.hp > 0 && !s.trapped && searches > 0 && this.field.left(u) === 0 && !s.manning && !s.stab && !this.host.brawls(u)) { searches--; this.escape(u, s); }
        continue;
      }
      delete s.trapped;
      if (s.hp >= this.host.maxHp(u)) { delete s.rest; continue; }
      const r = this.calm(u, s) ? this.shelter(u, held) : null;
      if (!r) { delete s.rest; continue; }
      s.rest = Math.min(healing.rest, (s.rest ?? 0) + dt);
      if (s.rest < healing.rest) continue;
      // Lékárník a lazebník vyléčí i otravu.
      if (r.where === 'healer') { delete s.sick; delete s.harm; }
      s.hp = Math.min(this.host.maxHp(u), s.hp + r.rate * dt);
    }
    return burning;
  }
  /** Nejbližší místo, kde nehoří ani hned vedle; když žádné není, aspoň takové, kde nehoří. */
  private escape(u: U, s: Soldier): void {
    const cool = (n: number): boolean => !this.field.hot?.(n);
    const path = this.field.nearest?.(u, (n) => cool(n) && this.field.near(n).every(cool)) ?? this.field.nearest?.(u, cool);
    if (path && path.length > 0) this.field.send(u, path, undefined); else s.trapped = AGAIN;
  }
}
