import { SMASHED } from '../sim/army/siege';
import { command } from '../ui/fields';
import * as THREE from 'three';
import { ghostGeometry } from '../render/clutterView';
import { pole, type Thing } from '../render/things';
import { plantHeight } from '../render/treeModels';
import { edgeKey, SLOTS } from '../sim/clutter';
import { LEVEL_H } from '../sim/constants';
import { SPOTS } from '../sim/homes';
import type { Rules } from '../sim/rules';
import type { Command, World } from '../sim/world';
import { el } from '../ui/dom';
import { selectionPanel } from '../ui/selection';
import type { StructureMenuOptions } from '../ui/structureMenu';
import { postavHradbu, prepni, prohod, stavba } from './hradby';
import { bodBunky, type Krajina, stredBunky, type Teren, vyskaBunky } from './krajina';
import { doSides, type Mapka, MAPKA } from './mapka';
import { postavMost, prepniMost, smazZMostu } from './mosty';
import { naSit } from './obecModel';
import { type Obec, Osada } from './osada';
import { type Bodik, smazBunku, vecU } from './pokladani';
import { soldierText } from '../sim/army/holders';
import type { Clovek, Postavy } from './postavy';
import { rovny, type Scena, set, type Trefa } from './scena';
import { hranaMapky, mostNad, otocMisto, policka, prikaz } from './vrstvy';

const S = MAPKA;
/** Vybraná věc na síti. */
export type Vec =
  | { typ: 'stavba' | 'most' | 'skala' | 'pole' | 'zem' | 'pramen'; b: number }
  /** Klíč podle vrstvy veci nebo ploty; k = místo v buňce nebo její hrana. */
  | { typ: 'vec' | 'plot'; b: number; k: number; klic: number; kind: string }
  | { typ: 'strom'; b: number; index: number }
  | { typ: 'clovek'; b: number; id: number };

export interface VyberHost {
  hlas(text: string): void;
  readonly rules: Rules; readonly osada: Osada; readonly obec: Obec; readonly teren: Teren; readonly krajina: Krajina; readonly postavy: Postavy;
  S: Scena;
  whole(): boolean; setWhole(v: boolean): void; free(): boolean;
  /** Provede změnu města jako jeden krok zpět; key = tah jedním posuvníkem. */
  zmen(f: (o: Obec) => string | null, key?: string): boolean;
  /** Změna krajiny, co=voda nenechá stavět znovu nic jiného. */
  zmenZem(f: (t: Teren) => void, co: 'zem' | 'voda', key?: string): void;
  posli(b: number): void; vyber(u: Clovek): void; prekresliPanel(): void;
}

/** Nástroj Vybrat na křivé síti: najde věc pod myší a panel klasické hry nechá pracovat na rovné mapce kolem ní. */
export class Vyber {
  vec: Vec | null = null;
  private readonly znacky = [0, 1].map(() => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), rovny(new THREE.LineBasicMaterial({ color: '#ffd34d', depthTest: false }))); l.renderOrder = 4; l.visible = false; l.frustumCulled = false; return l; });
  /** Vlastní svět panelu, aby mu ho ostatní výpočty nepřepisovaly pod rukama. */
  private os: Osada | null = null;
  private zdroj: Osada | null = null;

  constructor(private readonly h: VyberHost) { h.S.scene.add(...this.znacky); }

  // ---------------------------------------------------------------- co je pod myší

  /** Věc pod myší; stavba = trefilo se do domu, hradby nebo mostu. */
  najdi(t: Trefa, ray: THREE.Ray, clovek: Clovek | null, naMostu: boolean, bodik: Bodik): Vec | null {
    const { obec, krajina, osada, teren, rules } = this.h;
    if (clovek) return { typ: 'clovek', b: clovek.b, id: clovek.id };
    if (t.bunka < 0) return null;
    const { b } = bodik;
    const dal = ray.origin.distanceTo(new THREE.Vector3(t.bod[0], t.y, t.bod[1]));
    let best: { vec: Vec; at: number } | null = null;
    const nabidni = (at: number, vec: Vec): void => { if (at <= dal + 0.6 && at < (best?.at ?? Infinity)) best = { vec, at }; };
    const blizko = (c: number): boolean => { const [x, z] = stredBunky(osada.g, c); return Math.hypot(x - t.bod[0], z - t.bod[1]) < 7; };
    for (const c of teren.prameny.keys()) if (blizko(c)) { const [x, z] = stredBunky(osada.g, c); const y = krajina.vyskaMista(x, z); nabidni(pole(ray, x, z, y, Math.max(y, krajina.hladinaV(x, z)?.hladina ?? y) + 0.7, 0.28), { typ: 'pramen', b: c }); }
    for (const [c, l] of obec.stromy) if (blizko(c)) l.forEach((s, index) => {
      const rule = rules.trees[s.species]!;
      const vys = s.state === 'stump' ? 0.12 : plantHeight(rule, s.size) * (s.scale ?? 1);
      const [x, z] = bodBunky(osada.g, c, 0.5 + s.ox, 0.5 + s.oy);
      const pata = vyskaBunky(osada.g, osada.vysky, c, 0.5 + s.ox, 0.5 + s.oy);
      nabidni(Math.min(pole(ray, x, z, pata + vys * 0.35, pata + vys * 0.85, Math.min(0.45, Math.max(0.08, vys * rule.crown.width * 0.5))), pole(ray, x, z, pata, pata + vys, 0.07)), { typ: 'strom', b: c, index });
    });
    for (const c of obec.skaly.keys()) if (blizko(c)) { const [x, z] = stredBunky(osada.g, c); const y = krajina.vyskaMista(x, z); nabidni(pole(ray, x, z, y, y + 0.25, 0.28), { typ: 'skala', b: c }); }
    if (best) return (best as { vec: Vec }).vec;
    const v = t.stena >= 0 && obec.domy.has(b) ? null : vecU(osada, obec, bodik);
    if (v) return { typ: v.co === 'veci' ? 'vec' : 'plot', b, k: v.k, klic: v.klic, kind: obec[v.co].get(v.klic)! };
    if (obec.domy.has(b) || obec.hradby.has(b)) return { typ: 'stavba', b };
    if (mostNad(obec, b) && (naMostu || t.stena >= 0)) return { typ: 'most', b };
    return { typ: obec.pole.has(b) ? 'pole' : 'zem', b };
  }
  zije(v: Vec): boolean {
    const { obec, teren, postavy } = this.h;
    switch (v.typ) {
      case 'stavba': return obec.domy.has(v.b) || obec.hradby.has(v.b);
      case 'most': return mostNad(obec, v.b) !== undefined && mostNad(obec, v.b) !== null;
      case 'skala': return obec.skaly.has(v.b);
      case 'pole': return obec.pole.has(v.b);
      case 'zem': return true;
      case 'pramen': return teren.prameny.has(v.b);
      case 'vec': return obec.veci.get(v.klic) === v.kind;
      case 'plot': return obec.ploty.get(v.klic) === v.kind;
      case 'strom': return obec.stromy.get(v.b)?.[v.index] !== undefined;
      case 'clovek': return postavy.lide.some((u) => u.id === v.id);
    }
  }

  // ---------------------------------------------------------------- zvýraznění

  ukaz(kam: 0 | 1, v: Vec | null): void {
    const z = this.znacky[kam]!;
    const cary = v && this.zije(v) ? this.obrys(v) : [];
    z.visible = cary.length > 0;
    if (z.visible) set(z, cary);
    this.h.S.draw();
  }
  private obrys(v: Vec): number[] {
    const { osada: { g, vysky }, osada, obec, krajina, postavy } = this.h;
    const kruh = (x: number, y: number, z: number, r: number): number[] => Array.from({ length: 24 }, (_, i) => [i, i + 1].flatMap((k) => { const f = (k / 24) * Math.PI * 2; return [x + Math.cos(f) * r, y + 0.05, z + Math.sin(f) * r]; })).flat();
    const uzel = (p: number): number => (vysky?.[p] ?? 0) * LEVEL_H + 0.05;
    if (v.typ === 'clovek') { const u = postavy.lide.find((q) => q.id === v.id)!; return kruh(u.misto[0], u.misto[1], u.misto[2], 0.2); }
    if (v.typ === 'strom') { const s = obec.stromy.get(v.b)![v.index]!; const [x, z] = bodBunky(g, v.b, 0.5 + s.ox, 0.5 + s.oy); return kruh(x, vyskaBunky(g, vysky, v.b, 0.5 + s.ox, 0.5 + s.oy), z, 0.16); }
    if (v.typ === 'pramen' || v.typ === 'skala') { const [x, z] = stredBunky(g, v.b); return kruh(x, Math.max(krajina.vyskaMista(x, z), krajina.hladinaV(x, z)?.hladina ?? -Infinity), z, 0.36); }
    if (v.typ === 'vec' || v.typ === 'plot') {
      const m = osada.mapka([v.b])!;
      const w = osada.nahraj(m, obec, false, true);
      const t = m.pole[0]!;
      const geo = ghostGeometry(w, v.typ === 'vec' ? [[t * SLOTS + otocMisto(v.k, -m.rot[t]!), v.kind]] : [], v.typ === 'plot' ? [[this.hranaNaMapce(m, v), v.kind]] : []);
      // Stačí ohraničující kvádr: věci jsou drobné a samy by čárami zanikly.
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox!;
      geo.dispose();
      const roh = [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].map(([x, z]) => naSit(m, x!, z!));
      return roh.flatMap(([x, z], i) => { const [a, c] = roh[(i + 1) % 4]!; return [x, min.y, z, a, min.y, c, x, max.y, z, a, max.y, c, x, min.y, z, x, max.y, z]; });
    }
    return this.bunky(v).flatMap((b) => g.quads[b]!.flatMap((p, k) => { const r = g.quads[b]![(k + 1) % 4]!; return [g.P[p]![0], Math.max(uzel(p), (obec.nabrezi.get(b) ?? -99) * LEVEL_H + 0.05), g.P[p]![1], g.P[r]![0], Math.max(uzel(r), (obec.nabrezi.get(b) ?? -99) * LEVEL_H + 0.05), g.P[r]![1]]; }));
  }
  private hranaNaMapce(m: Mapka, v: { b: number; k: number }): number {
    const t = policka(m, v.b);
    return edgeKey(this.h.osada.svet, t % S, Math.floor(t / S), doSides((v.k - m.rot[t]! + 4) % 4));
  }

  // ---------------------------------------------------------------- mapka pro panel

  /** Souvislé buňky stejného druhu; tolik toho platí pro volbu „celý“. */
  private cele(v: Vec): number[] {
    const { obec, osada: { g } } = this.h;
    const klic = (b: number): string | null => {
      const s = obec.hradby.get(b)?.s;
      if (v.typ === 'stavba') return s?.type === 'wall' ? [s.kind, s.thick, s.high, !s.gallery, s.inner === undefined, !s.crenel, !s.loops, s.merlon, s.level, s.ruined].join() : null;
      if (v.typ === 'pole') return obec.pole.get(b) ?? null;
      return obec.cesty.has(b) ? `${obec.nabrezi.has(b) ? `n${obec.nabrezi.get(b)}` : obec.cesty.get(b)}` : null;
    };
    const chci = klic(v.b);
    const out = new Set([v.b]);
    if (chci !== null) for (const b of out) for (const j of g.sousedi[b]!) if (j >= 0 && klic(j) === chci) out.add(j);
    return [...out];
  }
  private bunky(v: Vec): number[] {
    const { obec, osada } = this.h;
    if (v.typ === 'most') return mostNad(obec, v.b)?.most.bunky.map((c) => c.b) ?? [v.b];
    if (v.typ !== 'stavba') return [v.b];
    return obec.domy.has(v.b) ? osada.dum(obec, v.b) : stavba(obec, v.b);
  }
  private readonly okraj = 5;
  /** Mapka kolem věci. Dlouhá hradba se rozvine celá, jen když se vejde; jinak panel ukáže okolí vybraného dílu. */
  private mapka(v: Vec): { m: Mapka; bunky: number[]; cela: boolean } {
    const { osada, obec } = this.h;
    const l = v.typ === 'stavba' && obec.hradby.get(v.b)?.s.type === 'wall' ? this.cele(v) : null;
    const cely = l && l.length <= 60 ? osada.mapka(l, this.okraj) : null;
    const bunky = cely ? l! : this.bunky(v);
    return { m: cely ?? osada.mapka(bunky, this.okraj) ?? osada.mapka([v.b], this.okraj)!, bunky: cely || osada.mapka(bunky, this.okraj) ? bunky : [v.b], cela: l === null || cely !== null };
  }
  private svet(m: Mapka): World {
    const { osada, obec, teren } = this.h;
    if (this.zdroj !== osada) { this.zdroj = osada; this.os = new Osada(osada.g, osada.rules); }
    const os = this.os!;
    os.vysky = osada.vysky; os.voda = osada.voda; os.vzory = osada.vzory; os.zdarma = false;
    const w = os.svetPro(m, obec, os.prostranstvi(obec), undefined, true);
    const prvni = Object.keys(osada.rules.soils)[0]!;
    m.bunka.forEach((b, t) => { w.soils[t] = b < 0 ? 0 : Math.max(0, w.soilIds.indexOf(teren.pudy.get(b) ?? prvni)); });
    w.sources = [...m.pole].flatMap((t, k) => { const rate = teren.prameny.get(m.vlastni[k]!); return rate === undefined ? [] : [{ x: t % S, y: Math.floor(t / S), rate }]; });
    w.units = [];
    return w;
  }
  private naThing(v: Vec, m: Mapka): Thing {
    const t = policka(m, v.b);
    const [x, y] = [t % S, Math.floor(t / S)];
    switch (v.typ) {
      case 'stavba': return { type: 'structure', x, y };
      case 'most': return { type: 'span', x, y };
      case 'skala': return { type: 'rock', x, y };
      case 'pole': return { type: 'field', x, y };
      case 'zem': return { type: 'ground', x, y };
      case 'pramen': return { type: 'source', x, y };
      case 'strom': return { type: 'tree', tile: t, index: v.index };
      case 'vec': return { type: 'clutter', key: t * SLOTS + otocMisto(v.k, -m.rot[t]!), kind: v.kind };
      case 'plot': return { type: 'fence', edge: this.hranaNaMapce(m, v), kind: v.kind };
      case 'clovek': return { type: 'unit', id: v.id };
    }
  }
  /** Opačný směr: panel vymění věc za jinou nebo ji přestaví. */
  private zThing(t: Thing, v: Vec, m: Mapka): Vec {
    const { obec } = this.h;
    if (t.type === 'clutter') { const p = Math.floor(t.key / SLOTS); const k = otocMisto(t.key % SLOTS, m.rot[p]!); const klic = m.bunka[p]! * SLOTS + k; return { typ: 'vec', b: m.bunka[p]!, k, klic, kind: obec.veci.get(klic) ?? t.kind }; }
    if (t.type === 'fence' && v.typ === 'plot') return { ...v, klic: hranaMapky(this.h.osada, m, t.edge), kind: t.kind };
    return v;
  }

  /** Panel vybrané věci. */
  panel(box: HTMLElement, yaw: number): void {
    const { h } = this;
    const v = this.vec;
    if (!v || !this.zije(v)) { this.vec = null; this.ukaz(1, null); return; }
    this.ukaz(1, v);
    if (v.typ === 'clovek') { box.append(...this.clovek(v)); return; }
    const { m, bunky, cela } = this.mapka(v);
    const w = this.svet(m);
    box.append(...selectionPanel({
      world: w, thing: this.naThing(v, m), yaw, whole: h.whole(), setWhole: (x) => h.setWhole(x),
      icons: (r) => h.rules.resources[r]?.icon ?? r, free: () => h.free(),
      command: (c) => this.prikaz(c, v, m, bunky),
      again: (next) => { if (next) { this.vec = this.zThing(next, v, m); } h.prekresliPanel(); },
      toggleGate: () => this.prepni(v), send: () => h.posli(v.b), pickUnit: () => {}, toast: h.hlas, people: v.typ === 'stavba' && h.obec.domy.has(v.b) ? this.obyvatele(v.b) : [], hold: v.typ === 'stavba' ? h.postavy.drzi(v.b) : null,
    }));
    if (!cela) box.append(el('p', {}, 'Hradba je delší, než se vejde na jednu rovnou mapku. Délka a objem platí pro část kolem vybraného dílu.'));
  }
  /** Rychlá nabídka věže, brány nebo mostu po kliknutí pravým tlačítkem; null = tady žádná není. */
  nabidka(v: Vec, yaw: number): StructureMenuOptions | null {
    const { h } = this;
    const s = v.typ === 'stavba' ? h.obec.hradby.get(v.b)?.s.type : undefined;
    if (v.typ !== 'most' && s !== 'tower' && s !== 'gate') return null;
    const { m, bunky } = this.mapka(v);
    return {
      world: this.svet(m), tile: policka(m, v.b), yaw, icons: (r) => h.rules.resources[r]?.icon ?? r, free: () => h.free(),
      command: (c) => this.prikaz(c, v, m, bunky), toggleGate: () => this.prepni(v), send: () => h.posli(v.b),
    };
  }
  private clovek(v: Extract<Vec, { typ: 'clovek' }>): HTMLElement[] {
    const { postavy } = this.h;
    const u = postavy.lide.find((q) => q.id === v.id)!;
    const kde = postavy.naMiste(u);
    const tl = (text: string, f: () => void): HTMLElement => command(text, f);
    return [el('h3', {}, this.h.rules.units[u.kind]!.name), el('p', {}, soldierText(postavy.vojsko.side(u), postavy.vojsko.hp(u), postavy.vojsko.maxHp(u), this.h.rules.combat)), ...(u.doma ? [el('p', {}, `Je v domě${kde ? ` ${SPOTS[kde]}` : ''}.`), tl('Vyjít z domu', () => { postavy.vyjit(u); this.h.prekresliPanel(); })] : []),
      tl('Dávat příkazy', () => this.h.vyber(u)), el('p', {}, 'Klikni pak na místo, na strom, na skálu nebo na dům, kam má jít.')];
  }
  private obyvatele(b: number): HTMLElement[] {
    const { postavy } = this.h;
    const d = postavy.dum(b);
    if (!d) return [];
    const uvnitr = postavy.obyvatele(d);
    const tl = (text: string, off: boolean, f: () => void): HTMLElement => command(text, f, '', off);
    return [el('h3', {}, 'Lidé'), el('p', {}, `V domě ${uvnitr.length} z ${d.vejde}.`),
      el('div', { className: 'pair' }, tl('Poslat sem vybrané', postavy.lide.length === 0 || uvnitr.length >= d.vejde, () => this.h.posli(b)), tl('Všichni ven', uvnitr.length === 0, () => { for (const u of uvnitr) postavy.vyjit(u); this.h.prekresliPanel(); }))];
  }

  // ---------------------------------------------------------------- změny

  private prepni(v: Vec): void {
    const { h } = this;
    h.zmen((o) => (v.typ === 'most' ? prepniMost(h.osada, o, v.b) || null : prepni(o, v.b) ? null : (o.hradby.get(v.b)?.s.dent ?? 0) >= 1 ? SMASHED : 'Tady žádná brána není.'));
    const { m } = this.mapka(v);
    this.svet(m);
  }
  smaz(): boolean {
    const v = this.vec;
    if (!v || !this.zije(v)) return false;
    const { h } = this;
    if (v.typ === 'pramen') h.zmenZem((t) => { t.prameny.delete(v.b); }, 'voda');
    else if (v.typ === 'clovek' || !h.zmen((o) => this.pryc(o, v))) return false;
    this.vec = null;
    h.prekresliPanel();
    return true;
  }
  private pryc(o: Obec, v: Vec): string | null {
    const { osada } = this.h;
    switch (v.typ) {
      case 'stavba': return smazBunku(osada, o, v.b, true, false);
      case 'most': return smazZMostu(osada, o, v.b);
      case 'skala': o.skaly.delete(v.b); return null;
      case 'pole': o.pole.delete(v.b); return null;
      case 'zem': return o.cesty.has(v.b) ? osada.poloz(o, v.b, null) : '';
      case 'vec': o.veci.delete(v.klic); return null;
      case 'plot': o.ploty.delete(v.klic); return null;
      case 'strom': { const l = o.stromy.get(v.b)!.filter((_, i) => i !== v.index); if (l.length > 0) o.stromy.set(v.b, l); else o.stromy.delete(v.b); return null; }
      default: return '';
    }
  }
  /** Příkaz, který panel vymyslel na mapce, se provede na síti. */
  private prikaz(c: Command, v: Vec, m: Mapka, bunky: number[]): void {
    const { h } = this;
    const { osada } = h;
    if (c.type === 'source') h.zmenZem((t) => { t.prameny.set(v.b, c.rate); }, 'voda', 'source');
    else if (c.type === 'dry') h.zmenZem((t) => { t.prameny.delete(v.b); }, 'voda');
    else if (c.type === 'soil') { const prvni = Object.keys(h.rules.soils)[0]; h.zmenZem((t) => { if (c.soil === prvni) t.pudy.delete(v.b); else t.pudy.set(v.b, c.soil); }, 'zem'); }
    else h.zmen((o) => this.proved(o, c, v, m, bunky), ['quay', 'rock', 'treeSet'].includes(c.type) ? c.type : '');
    if (c.type === 'ruin' && c.level === 0) h.krajina.ohen?.heal(bunky);
    // Panel čte svět hned po příkazu, proto se mu podá znovu už po změně.
    if (this.zije(v)) { const { osada: ted } = h; if (ted === osada) this.svet(m); }
  }
  private proved(o: Obec, c: Command, v: Vec, m: Mapka, bunky: number[]): string | null {
    const { osada } = this.h;
    const tiles = 'tiles' in c ? c.tiles : null;
    if (c.type === 'erase') return this.pryc(o, v);
    if (c.type === 'span') {
      const kam = m.bunka[c.y1 * S + c.x1]!;
      return kam < 0 ? 'Druhý břeh je moc daleko.' : postavMost(osada, o, c.kind, v.b, kam, c.end ?? null);
    }
    // Změny celého úseku jdou po buňkách, protože dlouhá hradba nebo cesta se na jednu mapku nevejde.
    if (tiles && (c.type === 'build' || c.type === 'wallHigh' || c.type === 'wallExtras' || c.type === 'merlon' || c.type === 'quay' || c.type === 'field' || c.type === 'road')) {
      if (c.type === 'wallExtras' && c.flip) return prohod(osada, o, v.b) ? null : 'Tady ochoz za zdí není.';
      const l = this.h.whole() ? this.cele(v) : [v.b];
      let proc: string | null = 'Tady to tak už je.';
      let hotovo = false;
      for (const b of l) {
        const p = c.type === 'build' ? postavHradbu(osada, o, b, 'wall', c.spec ?? {}) : c.type === 'road' && c.road === null ? osada.poloz(o, b, null) : prikaz(osada, o, [b], (_, k) => ({ ...c, tiles: [policka(k, b)] }));
        if (p === null) hotovo = true; else proc = p;
      }
      return hotovo ? null : proc;
    }
    const free = 'free' in c ? { free: osada.zdarma } : {};
    return prikaz(osada, o, bunky, () => ({ ...c, ...free }) as Command, 2, this.okraj);
  }
}
