import { isGone } from '../sim/houses';
import { MILL_TILES, NO_CRAFT, settleRaces, type Shore, shoreChanges } from '../sim/crafts';
import { CENTER, SLOTS } from '../sim/clutter';
import { stredBunky } from './krajina';
import { doSides, zeSides } from './mapka';
import type { Obec, Osada } from './osada';
import { mostNad, type Nahon, nahonZMapky } from './vrstvy';

/** Domy u vody: mlýnská kola s náhony, mola a pramice na rybníku. Rozhodují pravidla hry na mapce kolem domu, tady se jen obcházejí domy. */

/** Kolik milisekund smí jedna obchůzka trvat. */
const CAS = 14;
/** Náhon se hledá nejvýš takhle daleko, dál už mapka nesahá. */
const DOSAH_NAHONU = 14;
const RYBNIK = { od: 4, do: 140, dum: 6 };

export class Brehy {
  /** Náhony, které se teprve ustalují; do města patří až hotové. */
  private readonly vznikaji = new Map<number, Nahon>();
  private poradi = 0;
  constructor(private readonly os: Osada) {}

  /** Prohlédne další domy u vody. Vrátí obec, když se na nich něco změnilo, jinak null. */
  obejdi(o: Obec, cas = CAS): Obec | null {
    const { os } = this;
    if (!os.voda) return null;
    const { styles } = os.rules.houses;
    const u = os.domy(o).filter((d) => {
      const h = o.domy.get(d[0]!)!;
      if (d.some((b) => o.domy.get(b)!.shore)) return true;
      return (styles[h.style]!.rank === 'town' || (styles[h.style]!.rank === 'village' && (h.craft !== undefined || d.length >= MILL_TILES - 1))) && d.some((b) => os.g.sousedi[b]!.some((j) => j >= 0 && !o.domy.has(j) && os.voda!.mokro(j) > 0.05));
    });
    let ted = o;
    const konec = performance.now() + cas;
    for (let i = 0; i < u.length && (i === 0 || performance.now() < konec); i++) ted = this.dum(ted, u[this.poradi++ % u.length]!) ?? ted;
    return ted === o ? null : ted;
  }

  private dum(o: Obec, dum: number[]): Obec | null {
    const { os } = this;
    const m = os.mapka(dum)!;
    let nove: Obec | null = null;
    const zmen = (): Obec => (nove ??= { ...o, domy: new Map(o.domy), nahony: new Map(o.nahony) });
    const own = new Map(m.pole.map((t, k) => [t, m.vlastni[k]!]));
    for (const { tile, shore } of shoreChanges(os.nahraj(m, o, true))) {
      const b = own.get(tile);
      if (b === undefined) continue;
      const dosud = o.domy.get(b)!;
      const list = shore.filter((e) => e.kind !== 'rybnik').map(({ d, kind }): Shore => ({ d: (d + m.rot[tile]!) % 4, kind }));
      if (JSON.stringify(list) === JSON.stringify(dosud.shore ?? [])) continue;
      const { shore: _, ...h } = dosud;
      zmen().domy.set(b, list.length > 0 ? { ...h, shore: list } : h);
      for (let d = 0; d < 4; d++) if (!list.some((e) => e.kind === 'kolo' && e.d === d)) { zmen().nahony.delete(b * 4 + d); this.vznikaji.delete(b * 4 + d); }
    }
    const po = nove ?? o;
    if (dum.some((b) => po.domy.get(b)!.shore?.some((e) => e.kind === 'kolo'))) this.nahony(po, dum, zmen);
    return nove;
  }

  private nahony(o: Obec, dum: number[], zmen: () => Obec): void {
    const { os } = this;
    const m = os.mapka(dum, DOSAH_NAHONU);
    if (!m) return;
    const w = os.nahraj(m, { ...o, nahony: new Map([...this.vznikaji, ...o.nahony]) }, true);
    settleRaces(w);
    m.pole.forEach((t, k) => {
      for (const e of w.structures[t]?.house?.shore ?? []) {
        if (e.kind !== 'kolo') continue;
        const key = m.vlastni[k]! * 4 + ((e.d + m.rot[t]!) % 4);
        const n = e.race ? nahonZMapky(os, m, e.race) : null;
        const hotovy = o.nahony.get(key);
        if (hotovy) { if (!e.race) zmen().nahony.delete(key); continue; }
        if (n && n.calm > 0 && w.structures[t] && n.calm >= 4) { zmen().nahony.set(key, n); this.vznikaji.delete(key); } else if (n) this.vznikaji.set(key, n); else this.vznikaji.delete(key);
      }
    });
  }

  /** Molo s pramicí na rybníku se stojatou vodou poblízku vsi. Stejná pravidla jako ve hře, jen po buňkách sítě. */
  rybniky(o: Obec): Obec | null {
    const { os } = this;
    const k = os.voda;
    if (!k) return null;
    const { g } = os;
    const voda = g.quads.map((_, b) => { const s = stredBunky(g, b); const h = k.hladinaV(...s); return h && !h.more ? { ...h, hloubka: h.hladina - k.vyskaMista(...s) } : null; });
    const hluboko = (b: number): boolean => (voda[b]?.hloubka ?? 0) > 0.2;
    const stoji = (b: number): boolean => { if (o.domy.has(b) || o.hradby.has(b) || o.nabrezi.has(b) || mostNad(o, b)) return true; for (let s = CENTER; s < SLOTS; s++) if (o.veci.has(b * SLOTS + s)) return true; return false; };
    const vlastnici = os.domy(o).flatMap((d) => { const h = o.domy.get(d[0]!)!; return os.rules.houses.styles[h.style]!.rank === 'village' && h.craft !== NO_CRAFT && d.length > 1 && !mostNad(o, d[0]!) ? d : []; });
    const nove = new Map(o.rybniky);
    const vedle = (b: number, d: number) => os.prejdi({ b, r: 0 }, zeSides(d));
    for (const [b, r] of nove) { const n = vedle(r.b, r.d); if (!vlastnici.includes(b) || isGone(o.domy.get(b), 'rybnik') || !n || stoji(r.b) || stoji(n.b)) nove.delete(b); }
    const videno = new Set<number>();
    for (let i = 0; i < g.quads.length && vlastnici.length > 0; i++) {
      if (videno.has(i) || !hluboko(i)) continue;
      videno.add(i);
      const rybnik = [i];
      let [ven, proud] = [false, 0];
      for (const b of rybnik) {
        proud += Math.hypot(voda[b]!.qx, voda[b]!.qz) / voda[b]!.hloubka;
        for (const j of g.sousedi[b]!) { if (j < 0) { ven = true; continue; } if (!videno.has(j) && hluboko(j)) { videno.add(j); rybnik.push(j); } }
      }
      if (ven || rybnik.length < RYBNIK.od || rybnik.length > RYBNIK.do || proud / rybnik.length > 0.04) continue;
      const stredy = rybnik.map((b) => stredBunky(g, b));
      if ([...nove.values()].some((r) => { const [x, z] = stredBunky(g, r.b); return stredy.some(([p, q]) => Math.hypot(p - x, q - z) <= 2); })) continue;
      let best: { dum: number; b: number; d: number; dal: number } | null = null;
      for (const b of rybnik) for (let e = 0; e < 4; e++) {
        // Za čtvercem s hloubkou musí být suchý břeh a před ním ještě jeden hluboký.
        const [breh, dal] = [os.prejdi({ b, r: 0 }, (e + 2) % 4), os.prejdi({ b, r: 0 }, e)];
        if (!breh || !dal || hluboko(breh.b) || !hluboko(dal.b) || [b, breh.b, dal.b].some(stoji) || o.stromy.has(breh.b) || o.pole.has(breh.b) || k.vyskaMista(...stredBunky(g, breh.b)) > voda[b]!.hladina + 0.6) continue;
        const [x, z] = stredBunky(g, breh.b);
        for (const v of vlastnici) { if (nove.has(v)) continue; const [p, q] = stredBunky(g, v); const l = Math.hypot(p - x, q - z); if (l <= RYBNIK.dum && l < (best?.dal ?? Infinity) - 1e-9) best = { dum: v, b: breh.b, d: doSides((e + breh.r) % 4), dal: l }; }
      }
      if (best && !isGone(o.domy.get(best.dum), 'rybnik')) nove.set(best.dum, { b: best.b, d: best.d });
    }
    return JSON.stringify([...nove]) === JSON.stringify([...o.rybniky]) ? null : { ...o, rybniky: nove };
  }
}
