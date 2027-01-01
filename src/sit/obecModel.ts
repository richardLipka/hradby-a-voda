import * as THREE from 'three';
import { axleOver, headOf, NO_CRAFT, type Race, WHEEL_R } from '../sim/crafts';
import { buildWorks, flumes, sitesOf, type Spin, spinRate, spinShapes, waterBy } from '../render/works';
import { GlassView } from '../render/glass';
import { type Jet, JetView } from '../render/jets';
import { type Fields, Terraces } from '../sim/terraces';
import { isGone, SIDES } from '../sim/houses';
import { bridgeModel } from '../render/bridgeModel';
import { houseModel } from '../render/houseModel';
import { nastavKrivku, rozdel, ven } from '../render/krivka';
import { joinParts, joinTiles, MeshBuilder } from '../render/meshBuilder';
import { MosaicAtlas, tileMaterial } from '../render/mosaicAtlas';
import { ROAD_FRAGMENT, ROAD_VERTEX, roadGeometry } from '../render/roadModel';
import { snowOnTop } from '../render/snow';
import { wallVines } from '../render/vines';
import { wallModel } from '../render/wallModels';
import { quayModel } from '../render/quayModel';
import { Forest } from '../render/forest';
import { flames } from '../render/camp';
import { piecesOf } from '../render/clutterView';
import { viaductModel } from '../render/viaductModel';
import { rockGeometry } from '../render/structureModels';
import { CENTER, edgeKey, SLOTS } from '../sim/clutter';
import { LEVEL_H } from '../sim/constants';
import { type Mosaic, sameMosaic } from '../sim/mosaic';
import { hash } from '../sim/hash';
import type { World } from '../sim/world';
import { bodBunky, vyskaBunky } from './krajina';
import { stavby } from './hradby';
import { rovny } from './scena';
import { cestaNaMapku, hranaMapky, type Nahon } from './vrstvy';
import type { Dno } from './krajina';
import { zeSides } from './mapka';
import { MAPKA, type Mapka, type Obec, type Osada, type Prostranstvi, ROZESTUP, type Vchody } from './osada';

/**
 * Kreslí domy, cesty a hradby hry na obecné síti. Každý dům, díl hradby a každá záplata cest má svou rovnou mapku; mapky leží vedle sebe
 * na jednom velkém listu a grafická karta je ohne na místo stejně jako celou mapu na křivé hře.
 */
const LEM = 4;
const LIST = 512;

const naSklo = (m: Mapka, p: readonly number[]): number[] => { const out: number[] = []; for (let i = 0; i < p.length; i += 3) { const [x, z] = naSit(m, p[i]!, p[i + 2]!); out.push(x, p[i + 1]!, z); } return out; };
interface Kus { otisk: string; /** Tabule skla v síti, po trojúhelnících. */ sklo?: number[]; casti: Partial<Record<'domy' | 'obklady' | 'cesty', THREE.BufferGeometry>>; /** Vchody věže. */ dvere?: Set<number>; /** Plameny v síti: x, výška, z a velikost. */ ohne?: Plamen[]; /** Prameny kašen v síti. */ prameny?: Jet[]; /** Co stavba zabere ve vodě. */ dno?: [number, Dno][]; toci?: Tocivy[] }
/** Mlýnské kolo nebo větrník: místo a směr od zdi v síti, voda před ním. */
interface Tocivy { spin: Spin; at: [number, number, number]; ven: [number, number]; voda: [number, number]; race: Race | null; wet: boolean; mesh?: THREE.Mesh; rychlost?: number }
type Plamen = [number, number, number, number];
interface Rozbor { otisk: string; vchody: Vchody; remeslo: string | null }

export class ObecModel {
  readonly group = new THREE.Group();
  private readonly atlas = new MosaicAtlas();
  private readonly site: Record<'domy' | 'obklady' | 'cesty', THREE.Mesh>;
  private osada: Osada | null = null;
  private kusy = new Map<string, Kus>();
  private rozbory = new Map<string, Rozbor>();
  /** Místa mapek na listu; dokud se vejdou, zůstávají, aby se vzory dlažby po každém kliknutí neposouvaly. */
  private mista = new Map<string, [number, number]>();
  private rada = { x: 0, y: 0, h: 0 };
  /** Výšky staveb pro vodu, po buňkách. */
  dno = new Map<number, Dno>();
  /** Kolik čeho naposledy vyšlo. */
  pocty = { domu: 0, remesel: 0, hradeb: 0 };
  /** Hladina pod loděmi a moly, jak byla naposledy vidět. */
  private readonly hladiny = new Map<number, number>();
  /** Buňky, u kterých na hladině záleží, a jaká byla při kreslení. */
  private uVody = new Map<number, number>();
  private vzory: unknown = null;
  private readonly plameny: THREE.InstancedMesh;
  private readonly prameny: JetView;
  private readonly sklo = new GlassView();
  private readonly skaly: THREE.InstancedMesh;
  private readonly rostliny: { svet: { trees: World['trees']; climate: { season: World['climate']['season'] } }; les: Forest };
  private otiskRostlin = '';
  private readonly mlyny = new THREE.Group();
  private readonly tvary = spinShapes();
  private readonly pevny: THREE.Material;
  private toci: Tocivy[] = [];
  private minule = 0;
  /** Točí se teď něco? Vítr fouká silněji v dešti a když voda stojí, stojí i mlýny. */
  pocasi = { dest: 0, jede: true };

  /** Společná nastavení materiálů: sníh, světla v oknech a kresba povrchů. */
  constructor(private readonly vzhled: { snow: { value: number }; lamps: { value: THREE.Vector2 }; drawn: { value: number } } = { snow: { value: 0 }, lamps: { value: new THREE.Vector2() }, drawn: { value: 1 } }) {
    const { snow, lamps, drawn } = this.vzhled;
    const solid = snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true }), snow, undefined, lamps, drawn);
    const road = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    road.customProgramCacheKey = () => 'cesta-site';
    road.onBeforeCompile = (s) => {
      s.uniforms.uMosaic = { value: this.atlas.texture };
      s.uniforms.uSnow = snow;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ROAD_VERTEX.head}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${ROAD_VERTEX.body}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uSnow;\n${ROAD_FRAGMENT.head}`).replace('#include <color_fragment>', `#include <color_fragment>\n${ROAD_FRAGMENT.body}\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.83, 0.87), 0.75 * uSnow);`);
    };
    const mesh = (m: THREE.Material): THREE.Mesh => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.receiveShadow = true; return o; };
    this.site = { domy: mesh(solid), obklady: mesh(tileMaterial(this.atlas)), cesty: mesh(road) };
    this.site.domy.castShadow = true;
    this.site.cesty.renderOrder = -1;
    const pevny = rovny(snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true }), snow, undefined, lamps, drawn));
    const stin = rovny(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    const ohen = new MeshBuilder();
    flames(ohen, 0, 0, 0, 1, 1);
    this.pevny = pevny;
    this.plameny = new THREE.InstancedMesh(ohen.build(), pevny, MAX_OHNU);
    this.prameny = new JetView(pevny);
    this.skaly = new THREE.InstancedMesh(rockGeometry(), pevny, MAX_SKAL);
    this.skaly.castShadow = this.skaly.receiveShadow = true;
    this.skaly.customDepthMaterial = stin;
    this.plameny.count = this.skaly.count = 0;
    this.plameny.frustumCulled = this.skaly.frustumCulled = false;
    // Rostliny už mají svoje místo v síti; kreslí je les klasické hry, kterému se všechny podají na jediném „čtverci“.
    const osada = (): Osada => this.osada!;
    const svet = { w: 1, trees: [] as World['trees'], climate: { season: 'summer' as World['climate']['season'] }, ground: () => 0, get rules() { return osada().rules; } };
    this.rostliny = { svet, les: new Forest(svet as unknown as World, rovny(snowOnTop(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), snow, 0.17)), stin) };
    this.group.add(...Object.values(this.site), this.plameny, this.prameny.group, this.sklo.mesh, this.skaly, this.rostliny.les.group, this.mlyny);
  }

  /** Zapomene hotové tvary; po změně období nebo pravidel se všechno postaví znovu. */
  prekresli(): void { this.kusy.clear(); this.rozbory.clear(); this.otiskRostlin = ''; }
  private obdobi = 'summer';

  /** Překreslí, co se od minula změnilo. */
  ukaz(osada: Osada, o: Obec): void {
    // Rozšířená síť začíná týmiž buňkami, takže hotové stavby na ní platí dál.
    const [q, p0] = [this.osada?.g.quads, osada.g.quads];
    const tataz = q !== undefined && q[0] === p0[0] && q[Math.min(q.length, p0.length) - 1] === p0[Math.min(q.length, p0.length) - 1];
    if (this.osada !== osada && tataz) this.osada = osada;
    if (this.osada !== osada) { this.osada = osada; this.kusy.clear(); this.rozbory.clear(); this.hladiny.clear(); this.novyList(); }
    const { season } = osada.svet.climate;
    if (this.obdobi !== season) { this.obdobi = season; this.rostliny.svet.climate.season = season; this.prekresli(); }
    // Po promazání mají vzory mozaik jiná čísla.
    if (this.vzory !== osada.vzory) { this.vzory = osada.vzory; this.kusy.clear(); }
    const p = osada.prostranstvi(o);
    // Mosty, nábřeží, skály a schody na hradby mění i to, co stojí kolem; ostatní vybavení ne.
    const zvlast = new Map<number, string>();
    const pridej = (b: number, x: string): void => { zvlast.set(b, `${zvlast.get(b) ?? ''}${x}`); };
    for (const { v, bunky } of o.mosty.values()) { const x = JSON.stringify(v); bunky.forEach((c, k) => pridej(c.b, `m${x}${k}`)); }
    for (const [b, n] of o.nabrezi) pridej(b, `n${n}${o.paty.get(b) ?? ''}`);
    for (const b of o.skaly.keys()) pridej(b, 's');
    for (const [k, kind] of o.veci) { const r = osada.rules.clutter.items[kind]; if (r?.climb || r?.cut) pridej(Math.floor(k / SLOTS), `v${k % SLOTS}${kind}`); }
    const obsah = osada.g.quads.map((_, i) => { const h = o.domy.get(i); const f = o.hradby.get(i); return `${h ? JSON.stringify(h) : ''}${o.trosky.has(i) ? 'x' : ''}${f ? `${JSON.stringify(f)}${p.strany.get(i) ?? ''}` : ''}|${o.cesty.get(i) ?? ''}${o.mozaiky.has(i) ? JSON.stringify(o.mozaiky.get(i)) : ''}|${p.zem[i]}${p.dvur[i]}${p.vnitrek[i]}${zvlast.get(i) ?? ''}${osada.vysky ? osada.g.quads[i]!.map((q) => osada.vysky![q]).join() : ''}`; });
    const okoli = (m: Mapka): string => { let s = ''; for (let t = 0; t < MAPKA * MAPKA; t++) if (m.bunka[t]! >= 0) s += obsah[m.bunka[t]!]; for (const l of m.jinak.values()) for (const b of l) s += obsah[b]; return s; };

    // Napřed se u každého domu rozhodnou dveře a řemeslo, protože je potřebují vědět i cesty a sousedé.
    const domy = osada.domy(o).map((bunky) => ({ bunky, m: osada.mapka(bunky)! }));
    const vchody: Vchody = { dvere: new Set(), rady: new Set() };
    const rozbory = new Map<string, Rozbor>();
    const remesla: { id: string; x: number; z: number }[] = [];
    const bez = new Set<number>();
    this.pocty = { domu: domy.length, remesel: 0, hradeb: 0 };
    for (const { bunky, m } of domy) {
      const key = bunky.join();
      const otisk = okoli(m);
      let r = this.rozbory.get(key);
      if (r?.otisk !== otisk) { const w = osada.svetPro(m, o, p); r = { otisk, vchody: osada.vchody(w, m), remeslo: osada.remeslo(w, m) }; }
      rozbory.set(key, r);
      for (const v of r.vchody.dvere) vchody.dvere.add(v);
      for (const v of r.vchody.rady) vchody.rady.add(v);
      if (!r.remeslo) continue;
      const h = o.domy.get(bunky[0]!)!;
      const [x, z] = [0, 1].map((k) => osada.g.quads[bunky[0]!]!.reduce((n, b) => n + osada.g.P[b]![k]!, 0) / 4) as [number, number];
      // Stejní řemeslníci, které si nevybral hráč, nebydlí vedle sebe.
      const daleko = ROZESTUP[osada.rules.houses.crafts[r.remeslo]!.rank as keyof typeof ROZESTUP] ?? 0;
      if (h.craft === undefined && remesla.some((q) => q.id === r.remeslo && Math.hypot(q.x - x, q.z - z) < daleko)) { bez.add(bunky[0]!); continue; }
      if (h.craft === undefined) remesla.push({ id: r.remeslo, x, z });
      this.pocty.remesel++;
    }
    this.rozbory = rozbory;

    const kusy = new Map<string, Kus>();
    const mapky = new Map<string, Mapka>();
    // Dočasný ohyb: podle něj rozdel pozná, že má dlouhé trojúhelníky dělit po dílcích.
    nastavKrivku(1, 1, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
    for (const { bunky, m } of domy) {
      const key = `d${bunky.join()}`;
      const ticho = bez.has(bunky[0]!);
      const otisk = `${ticho}${bunky.some((b) => o.domy.get(b)?.vines) ? osada.svet.climate.season : ''}${rozbory.get(bunky.join())!.otisk}`;
      let k = this.kusy.get(key);
      if (k?.otisk !== otisk) {
        const w = osada.svetPro(m, ticho ? tise(o, bunky) : o, p);
        const b = new MeshBuilder();
        houseModel(b, w, m.pole.map((t): [number, number] => [t % MAPKA, Math.floor(t / MAPKA)]).sort((a, c) => a[1] - c[1] || a[0] - c[0]));
        const part = b.part();
        k = { otisk, casti: { domy: rozdel(joinParts([part])), ...(part.tiles ? { obklady: rozdel(joinTiles([part])) } : {}) }, dno: osada.dno(w, m) };
      }
      kusy.set(key, k); mapky.set(key, m);
    }
    for (const bunky of stavby(o)) {
      const m = osada.mapka(bunky)!;
      const key = `h${bunky.join()}`;
      const otisk = `${bunky.some((b) => o.hradby.get(b)!.vines) ? osada.svet.climate.season : ''}${okoli(m)}`;
      const { type } = o.hradby.get(bunky[0]!)!.s;
      let k = this.kusy.get(key);
      if (k?.otisk !== otisk) {
        const w = osada.svetPro(m, o, p);
        const b = new MeshBuilder();
        for (const t of m.pole) { const [x, y] = [t % MAPKA, Math.floor(t / MAPKA)]; const s = w.structures[t]!; if (type === 'bridge') bridgeModel(b, w, x, y, s); else wallModel(b, w, x, y, s); }
        for (const t of m.pole) wallVines(b, w, t % MAPKA, Math.floor(t / MAPKA));
        k = { otisk, casti: { domy: rozdel(joinParts([b.part()])) }, ...(type === 'tower' || type === 'gate' ? { dvere: osada.vchody(w, m).dvere } : {}), ...(type === 'bridge' ? {} : { dno: osada.dno(w, m) }) };
      }
      for (const v of k.dvere ?? []) vchody.dvere.add(v);
      this.pocty.hradeb += bunky.length;
      kusy.set(key, k); mapky.set(key, m);
    }
    if (o.cesty.size > 0) for (const z of osada.zaplaty()) {
      const m = osada.mapka(z, 3)!;
      if (!m.bunka.some((b) => b >= 0 && o.cesty.has(b))) continue;
      const key = `c${z.join()}`;
      let otisk = okoli(m);
      for (const b of m.bunka) if (b >= 0) for (let h = 0; h < 4; h++) otisk += `${vchody.dvere.has(b * 4 + h) ? 1 : 0}${vchody.rady.has(b * 4 + h) ? 1 : 0}`;
      let k = this.kusy.get(key);
      if (k?.otisk !== otisk) {
        const own = new Set(m.pole);
        k = { otisk, casti: { cesty: roadGeometry(osada.svetPro(m, o, p, vchody), (x, y) => own.has(y * MAPKA + x)) } };
      }
      kusy.set(key, k); mapky.set(key, m);
    }
    this.uVody = new Map();
    this.brehy(osada, o, p, okoli, kusy, mapky, domy.filter(({ bunky }) => bunky.some((b) => o.domy.get(b)!.shore || o.rybniky.has(b)) || (rozbory.get(bunky.join())!.remeslo === 'vetrny_mlyn' && !bez.has(bunky[0]!))));
    this.vrstvy(osada, o, p, okoli, kusy, mapky);
    this.kusy = kusy;
    this.rozsvit();
    this.roztoc();
    this.zasad(osada, o);
    this.dno = new Map([...kusy.values()].flatMap((k) => k.dno ?? []));
    this.poskladej(mapky, osada, [...o.mozaiky.values()]);
  }

  /** Mosty, nábřeží a vybavení. */
  private vrstvy(osada: Osada, o: Obec, p: Prostranstvi, okoli: (m: Mapka) => string, kusy: Map<string, Kus>, mapky: Map<string, Mapka>): void {
    const kus = (key: string, m: Mapka, otisk: string, f: () => Omit<Kus, 'otisk'>): void => {
      let k = this.kusy.get(key);
      if (k?.otisk !== otisk) k = { otisk, ...f() };
      kusy.set(key, k); mapky.set(key, m);
    };
    const tvar = (b: MeshBuilder): THREE.BufferGeometry => rozdel(joinParts([b.part()]));
    for (const [id, most] of o.mosty) {
      const m = osada.mapka(most.bunky.map((c) => c.b), 1)!;
      kus(`m${id},${most.bunky.length}`, m, okoli(m), () => {
        const w = osada.svetPro(m, o, p);
        const { v } = osada.nalozeno!.mosty.find((x) => x.id === id)!;
        return { casti: { domy: rozdel(joinParts([viaductModel(w, v)])) }, dno: osada.dno(w, m) };
      });
    }
    if (o.nabrezi.size > 0) for (const z of osada.zaplaty()) {
      const m = osada.mapka(z, 3)!;
      if (!m.bunka.some((b) => b >= 0 && o.nabrezi.has(b))) continue;
      kus(`n${z.join()}`, m, okoli(m), () => { const w = osada.svetPro(m, o, p); return { casti: { domy: tvar(quayModel(w, new Set(m.pole))) }, dno: osada.dno(w, m, (b) => !o.domy.has(b) && !o.hradby.has(b)) }; });
    }
    if (o.veci.size + o.ploty.size + o.pole.size === 0) return;
    const { items } = osada.rules.clutter;
    const naBunce = new Map<number, string>();
    const spojene = new Map<number, string>();
    for (const [k, kind] of [...o.veci].sort((a, b) => a[0] - b[0])) { const b = Math.floor(k / SLOTS); naBunce.set(b, `${naBunce.get(b) ?? ''}${k % SLOTS}${kind};`); if (items[kind]?.joins && k % SLOTS >= CENTER) spojene.set(b, kind); }
    for (const [h, kind] of o.ploty) { const b = h >> 2; naBunce.set(b, `${naBunce.get(b) ?? ''}p${h & 3}${kind};`); }
    for (const [b, c] of o.pole) naBunce.set(b, `${naBunce.get(b) ?? ''}f${c}`);
    // Kus mapy nevidí celé pole, terasy a pěšiny se proto rozvrhnou pro celou síť.
    const terasy = o.pole.size === 0 ? null : new Terraces({
      cells: [...o.pole.keys()].filter((b) => osada.rules.clutter.crops[o.pole.get(b)!]).sort((a, b) => a - b),
      crop: (b) => osada.rules.clutter.crops[o.pole.get(b)!]!,
      corners: (b) => osada.g.quads[b]!.map((u) => (osada.vysky?.[u] ?? 0) * LEVEL_H),
      next: (b, k) => { const n = osada.prejdi({ b, r: 0 }, k); return n && o.pole.get(n.b) === o.pole.get(b) ? { t: n.b, f: (k + 2 + n.r) % 4 } : null; },
    });
    const kresli = (key: string, z: number[], ktere: { veci?: (b: number, kind: string, slot: number) => boolean; ploty?: boolean; pole?: boolean }): void => {
      const m = osada.mapka(z, 3)!;
      let otisk = okoli(m);
      const mokre = z.some((b) => { for (let k = 0; k < SLOTS; k++) { const r = items[o.veci.get(b * SLOTS + k) ?? '']; if (r?.water || r?.edge !== undefined) return true; } return false; });
      if (terasy) for (const b of m.vlastni) otisk += terasy.sign(b);
      for (const b of m.bunka) if (b >= 0) otisk += `${naBunce.get(b) ?? ''}${mokre ? Math.round(this.vodaU(osada, b) * 25) : ''}|`;
      kus(key, m, otisk, () => {
        const w = osada.svetPro(m, o, p, undefined, true);
        const [own, hladiny] = [new Map(m.pole.map((t, i) => [t, m.vlastni[i]!])), new Map<number, number>()];
        for (const [t, b] of own) { const h = this.hladiny.get(b); if (h !== undefined) hladiny.set(t, h); }
        const list = ktere.veci ? [...w.clutter].filter(([k, kind]) => { const b = own.get(Math.floor(k / SLOTS)); return b !== undefined && ktere.veci!(b, kind, k % SLOTS); }) : [];
        const ploty: [number, string][] = [];
        // Plot patří jen jedné z obou buněk, jinak by se nakreslil dvakrát.
        if (ktere.ploty && w.fences.size > 0) for (const [t, b] of own) for (let d = 0; d < 4; d++) { const e = edgeKey(w, t % MAPKA, Math.floor(t / MAPKA), d); const kind = w.fences.get(e); if (kind && hranaMapky(osada, m, e) >> 2 === b) ploty.push([e, kind]); }
        const { solid, soft, fires } = piecesOf(w, { items: list, fences: ploty, fields: ktere.pole ? m.pole.filter((t) => w.fields[t]! > 0) : [], ...(terasy ? { terraces: { terraces: terasy, cell: (t) => ({ t: m.bunka[t]!, rot: m.rot[t]! }) } satisfies Fields } : {}) }, hladiny);
        for (const [t, h] of hladiny) this.hladiny.set(own.get(t)!, h);
        return { casti: { domy: rozdel(joinParts([solid.part(), soft.part()])) }, ohne: fires.map(([x, y, zz, k]): Plamen => { const [a, c] = naSit(m, x, zz); return [a, y, c, k]; }), sklo: naSklo(m, soft.glass), prameny: solid.jets.map(({ a, b, up }): Jet => { const na = ([x, y, zz]: Jet['a']): Jet['a'] => { const [u, v] = naSit(m, x, zz); return [u, y, v]; }; return { a: na(a), b: na(b), up }; }) };
      });
    };
    for (const z of osada.zaplaty()) if (z.some((b) => naBunce.has(b))) kresli(`v${z.join()}`, z, { veci: (_, kind, slot) => slot < CENTER || !items[kind]?.joins, ploty: true });
    // Nádrž, stan nebo molo přes víc buněk má jeden střed a jeden vchod, proto se kreslí vcelku; stejně tak pole s brázdami.
    for (const z of osada.kusy((b) => spojene.has(b), (a, b) => spojene.get(a) === spojene.get(b))) kresli(`j${z.join()}`, z, { veci: (_, kind, slot) => slot >= CENTER && items[kind]?.joins === true });
    for (const z of osada.kusy((b) => o.pole.has(b), (a, b) => o.pole.get(a) === o.pole.get(b))) kresli(`f${z.join()}`, z, { pole: true });
  }

  private vodaU(osada: Osada, b: number): number { let h = this.uVody.get(b); if (h === undefined) this.uVody.set(b, h = hladina(osada, b)); return h; }

  /** Mlýny, mola a náhony. */
  private brehy(osada: Osada, o: Obec, p: Prostranstvi, okoli: (m: Mapka) => string, kusy: Map<string, Kus>, mapky: Map<string, Mapka>, domy: { bunky: number[]; m: Mapka }[]): void {
    const teceDo = (n: Nahon): boolean => { const [b, u, v] = n.cesta[n.cesta.length - 1]!; return (osada.voda?.hladinaV(...bodBunky(osada.g, b, u, v))?.hladina ?? -99) > headOf({ path: [[0, 0, n.cesta[n.cesta.length - 1]![3]]] } as unknown as Race) - 0.12; };
    const kus = (key: string, m: Mapka, otisk: string, f: () => Omit<Kus, 'otisk'>): void => { let k = this.kusy.get(key); if (k?.otisk !== otisk) k = { otisk, ...f() }; kusy.set(key, k); mapky.set(key, m); };
    for (const { bunky, m } of domy) {
      const nahony = [...o.nahony].filter(([k]) => bunky.includes(k >> 2));
      const pred = bunky.flatMap((b) => osada.g.sousedi[b]!.filter((j) => j >= 0 && !bunky.includes(j)));
      const uBrehu = bunky.some((b) => o.domy.get(b)!.shore);
      const otisk = `${okoli(m)}${uBrehu ? pred.map((b) => Math.round(this.vodaU(osada, b) * 25)).join() : ''}${nahony.map(([k, n]) => `${k}${JSON.stringify(n)}${teceDo(n)}`).join()}`;
      kus(`w${bunky.join()}`, m, otisk, () => {
        const w = osada.svetPro(m, o, p, undefined, true);
        const own = new Set(m.pole);
        const sites = sitesOf(w).filter((s) => s.kind !== 'rybnik' && own.has(s.y * MAPKA + s.x));
        const mokre = new Set(nahony.filter(([, n]) => teceDo(n)).map(([k]) => k));
        const banks = sites.map((s) => { const t = s.y * MAPKA + s.x; return { ...waterBy(w, s), wet: mokre.has(m.bunka[t]! * 4 + ((s.d + m.rot[t]!) % 4)) }; });
        const { fixed, boats, spins } = buildWorks(w, sites, banks);
        const toci = spins.map((spin): Tocivy => {
          const { x, y, d } = spin.site;
          const [nx, nz] = SIDES[d]!;
          const [a, b] = [naSit(m, spin.at[0], spin.at[2]), naSit(m, spin.at[0] + nx * 0.1, spin.at[2] + nz * 0.1)];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const { race, wet } = banks[sites.indexOf(spin.site)]!;
          return { spin, at: [a[0], spin.at[1], a[1]], ven: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], voda: naSit(m, x + 0.5 + nx, y + 0.5 + nz), race, wet };
        });
        return { casti: { domy: rozdel(joinParts([fixed.part(), boats.part()])) }, toci };
      });
      for (const [k, n] of nahony) {
        const cesta = osada.mapka([...new Set(n.cesta.map((c) => c[0]))], 1);
        if (!cesta) continue;
        kus(`r${k}`, cesta, `${okoli(cesta)}${JSON.stringify(n)}${teceDo(n)}`, () => {
          const w = osada.svetPro(cesta, o, p);
          const b = new MeshBuilder();
          flumes(b, w, [{ race: { path: cestaNaMapku(cesta, new Map(cesta.vlastni.map((c, i) => [c, cesta.pole[i]!])), n), level: n.level, gap: n.gap, calm: n.calm }, wet: teceDo(n), spill: n.level + axleOver(WHEEL_R) + WHEEL_R * 0.6 }]);
          return { casti: { domy: rozdel(joinParts([b.part()])) } };
        });
      }
      for (const b of bunky) {
        const r = o.rybniky.get(b);
        const dal = r && osada.prejdi({ b: r.b, r: 0 }, zeSides(r.d));
        const mm = dal && osada.mapka([r.b, dal.b], 3);
        if (!mm) continue;
        kus(`y${b}`, mm, `${okoli(mm)}${Math.round(this.vodaU(osada, dal.b) * 25)}`, () => {
          const w = osada.svetPro(mm, o, p, undefined, true);
          const t = mm.pole[mm.vlastni.indexOf(r.b)]!;
          const site = { kind: 'rybnik' as const, style: 'prosty' as const, x: t % MAPKA, y: Math.floor(t / MAPKA), d: (r.d - mm.rot[t]! + 4) % 4, base: 0, inset: 0, desert: false, seed: b, top: 0, room: [false, false] as [boolean, boolean], lead: 0, bare: isGone(o.domy.get(b), 'pramice') };
          const { fixed, boats } = buildWorks(w, [site], [waterBy(w, site)]);
          return { casti: { domy: rozdel(joinParts([fixed.part(), boats.part()])) } };
        });
      }
    }
  }
  /** Postaví kola a větrníky na místo; která už stála, točí se dál odtud, kde byla. */
  private roztoc(): void {
    const nove = [...this.kusy.values()].flatMap((k) => k.toci ?? []);
    if (nove.length === this.toci.length && nove.every((t, i) => t === this.toci[i])) return;
    this.mlyny.clear();
    for (const t of nove) {
      const old = this.toci.find((q) => q.mesh && Math.hypot(q.at[0] - t.at[0], q.at[2] - t.at[2]) < 0.2);
      const mesh = new THREE.Mesh(this.tvary[t.spin.shape], this.pevny);
      mesh.receiveShadow = true;
      if (old?.mesh) mesh.rotation.copy(old.mesh.rotation);
      t.mesh = mesh; t.rychlost = old?.rychlost ?? 0;
      const root = new THREE.Group();
      root.position.set(...t.at);
      if (t.spin.shape !== 'rotor') root.rotation.y = Math.atan2(...t.ven);
      root.add(mesh);
      this.mlyny.add(root);
    }
    this.toci = nove;
  }

  /** Pohnula se voda u věcí, které na ní plavou nebo k ní sahají? */
  vodaSeHnula(): boolean { if (!this.osada?.voda) return false; for (const [b, h] of this.uVody) if (Math.abs(hladina(this.osada, b) - h) > 0.045) return true; return false; }

  private ohne: Plamen[] = [];
  private rozsvit(): void { this.ohne = [...this.kusy.values()].flatMap((k) => k.ohne ?? []).slice(0, MAX_OHNU); this.plameny.count = this.ohne.length; this.prameny.show([...this.kusy.values()].flatMap((k) => k.prameny ?? [])); this.sklo.show([...this.kusy.values()].flatMap((k) => (k.sklo ? [k.sklo] : []))); }

  /** Stromy a skály. */
  private zasad(osada: Osada, o: Obec): void {
    const otisk = `${JSON.stringify([...o.stromy])}${JSON.stringify([...o.skaly])}${o.stromy.size + o.skaly.size > 0 ? `${osada.vysky ?? ''}${[...o.nabrezi]}` : ''}`;
    if (otisk === this.otiskRostlin) return;
    this.otiskRostlin = otisk;
    const misto = (b: number, u: number, v: number): [number, number, number] => { const [x, z] = bodBunky(osada.g, b, u, v); return [x, Math.max(vyskaBunky(osada.g, osada.vysky, b, u, v), (o.nabrezi.get(b) ?? -99) * LEVEL_H), z]; };
    const vysky = new Map<string, number>();
    const vse = [...o.stromy].flatMap(([b, l]) => l.map((t) => { const [x, y, z] = misto(b, 0.5 + t.ox, 0.5 + t.oy); vysky.set(`${x},${z}`, y); return { ...t, ox: x - 0.5, oy: z - 0.5 }; }));
    Object.assign(this.rostliny.svet, { trees: [vse], ground: (x: number, z: number) => vysky.get(`${x},${z}`) ?? nejbliz(vysky, x, z) });
    this.rostliny.les.rebuild();
    const at = new THREE.Matrix4();
    let n = 0;
    for (const [b, kolik] of o.skaly) if (kolik > 0 && n < MAX_SKAL) { at.makeRotationY(hash(b) * 6).scale(new THREE.Vector3(1.1, 1.1, 1.1)); this.skaly.setMatrixAt(n++, at.setPosition(...misto(b, 0.5, 0.5))); }
    this.skaly.count = n;
    this.skaly.instanceMatrix.needsUpdate = true;
  }

  /** Před každým snímkem: podoba rostlin podle vzdálenosti a plameny. Vrátí true, když se má kreslit dál. */
  snimek(camera: THREE.PerspectiveCamera, vyska: number, t: number): boolean {
    if (!this.osada) return false;
    this.rostliny.les.update(camera, vyska, true);
    const [m, q] = [new THREE.Matrix4(), new THREE.Quaternion()];
    const nahoru = new THREE.Vector3(0, 1, 0);
    const s = t / 1000;
    this.ohne.forEach(([x, y, z, k], i) => {
      const r = k * (0.92 + 0.1 * Math.sin(s * 11 + i));
      this.plameny.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(nahoru, Math.sin(s * 2.3 + i)), new THREE.Vector3(r, k * (0.95 + 0.14 * Math.sin(s * 9 + i * 2.1) + 0.07 * Math.sin(s * 23 + i)), r)));
    });
    this.plameny.instanceMatrix.needsUpdate = true;
    this.prameny.update(s);
    const dt = Math.min(0.1, Math.max(0, (t - this.minule) / 1000));
    this.minule = t;
    let toci = false;
    for (const k of this.toci) {
      const h = k.spin.site.kind === 'vitr' ? null : this.osada.voda?.hladinaV(...k.voda) ?? null;
      const hloubka = h ? Math.max(0.05, h.hladina - this.osada.voda!.vyskaMista(...k.voda)) : 1;
      const [a, b] = h ? [h.qx / hloubka, h.qz / hloubka] : [0, 0];
      const chce = this.pocasi.jede ? spinRate(k.spin.site, a * k.ven[1] - b * k.ven[0], Math.hypot(a, b), k, this.pocasi.dest) : 0;
      k.rychlost! += (chce - k.rychlost!) * Math.min(1, dt * 1.5);
      if (Math.abs(k.rychlost!) < 0.01) continue;
      toci = true;
      if (k.spin.shape === 'rotor') k.mesh!.rotation.y += k.rychlost! * dt; else k.mesh!.rotation.z += k.rychlost! * dt;
    }
    return this.ohne.length > 0 || this.prameny.count > 0 || toci || (this.pocasi.jede && this.toci.some((k) => k.spin.site.kind === 'vitr' || k.race !== null));
  }

  /** Trojúhelníky staveb a skal tak, jak je vidět; od nich se při chůzi odráží hráč. */
  pevne(): Float32Array {
    const casti = [this.site.domy, this.site.obklady].flatMap((o) => { const a = o.geometry.getAttribute('position'); return o.visible && a ? [a.array] : []; });
    const kamen = this.skaly.geometry.index ? this.skaly.geometry.toNonIndexed() : this.skaly.geometry;
    const tvar = kamen.getAttribute('position');
    const out = new Float32Array(casti.reduce((n, a) => n + a.length, 0) + this.skaly.count * tvar.count * 3);
    let at = 0;
    for (const a of casti) for (let i = 0; i < a.length; i += 3, at += 3) { const [x, z] = ven(a[i]!, a[i + 2]!); out[at] = x; out[at + 1] = a[i + 1]!; out[at + 2] = z; }
    const [m, p] = [new THREE.Matrix4(), new THREE.Vector3()];
    for (let i = 0; i < this.skaly.count; i++) { this.skaly.getMatrixAt(i, m); for (let k = 0; k < tvar.count; k++, at += 3) p.fromBufferAttribute(tvar, k).applyMatrix4(m).toArray(out, at); }
    return out;
  }
  /** Při procházce se podoba stromů hlídá každý snímek. */
  set svizne(on: boolean) { this.rostliny.les.brisk = on; }

  private novyList(): void { this.mista.clear(); this.rada = { x: 0, y: 0, h: 0 }; }

  /** Rozloží mapky na list a spojí jejich geometrie. */
  private poskladej(mapky: Map<string, Mapka>, osada: Osada, vzorky: Mosaic[]): void {
    const sirka = (m: Mapka): [number, number] => [m.x1 - m.x0 + 2 * LEM + 2, m.y1 - m.y0 + 2 * LEM + 2];
    const umisti = (): void => {
      for (const [key, m] of mapky) {
        if (this.mista.has(key)) continue;
        const [w, h] = sirka(m);
        const r = this.rada;
        if (r.x + w > LIST) { r.x = 0; r.y += r.h; r.h = 0; }
        this.mista.set(key, [r.x, r.y]);
        r.x += w; r.h = Math.max(r.h, h);
      }
    };
    umisti();
    // Po mnoha úpravách zbydou na listu díry, pak se rozloží znovu.
    if (this.rada.y + this.rada.h > LIST) { this.novyList(); umisti(); }
    const H = this.rada.y + this.rada.h + 1;
    const P = new Float32Array((LIST + 1) * (H + 1) * 2);
    for (const [key, m] of mapky) {
      const [ox, oy] = this.mista.get(key)!;
      const [w, h] = sirka(m);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = 2 * ((y + m.y0 - LEM) * (MAPKA + 1) + x + m.x0 - LEM);
        const to = 2 * ((y + oy) * (LIST + 1) + x + ox);
        P[to] = m.P[from]!; P[to + 1] = m.P[from + 1]!;
      }
    }
    nastavKrivku(LIST, H, P);
    for (const druh of ['domy', 'obklady', 'cesty'] as const) {
      const list = [...mapky].flatMap(([key, m]) => { const g = this.kusy.get(key)!.casti[druh]; const [ox, oy] = this.mista.get(key)!; return g?.getAttribute('position')?.count ? [{ g, dx: ox + LEM - m.x0, dy: oy + LEM - m.y0 }] : []; });
      const o = this.site[druh];
      o.geometry.dispose();
      o.geometry = spoj(list);
      o.visible = list.length > 0;
    }
    const vzory = this.site.obklady.geometry.getAttribute('aMosaic')?.array ?? [];
    const used = new Set<number>();
    for (let i = 2; i < vzory.length; i += 3) used.add(vzory[i]!);
    // Číslo vzoru dlažby drží osada, nakreslí se jen ty, které na síti jsou.
    osada.vzory.forEach((z, i) => { if (vzorky.some((e) => sameMosaic(e, z))) used.add(i); });
    this.atlas.need(used, osada.vzory);
  }
}

const [MAX_OHNU, MAX_SKAL] = [400, 1500];
/** Místo mapky v síti. */
export function naSit(m: Mapka, x: number, y: number): [number, number] {
  const [i, j] = [Math.min(MAPKA - 1, Math.max(0, Math.floor(x))), Math.min(MAPKA - 1, Math.max(0, Math.floor(y)))];
  const [u, v] = [x - i, y - j];
  const n = 2 * (j * (MAPKA + 1) + i);
  const at = (c: number): number => (m.P[n + c]! * (1 - u) + m.P[n + 2 + c]! * u) * (1 - v) + (m.P[n + 2 * (MAPKA + 1) + c]! * (1 - u) + m.P[n + 2 * (MAPKA + 2) + c]! * u) * v;
  return [at(0), at(1)];
}
/** Hladina uprostřed buňky; sucho = −9. */
const hladina = (osada: Osada, b: number): number => osada.voda?.hladinaV(...bodBunky(osada.g, b, 0.5, 0.5))?.hladina ?? -9;
/** Les si místo stromu spočítá znovu a zaokrouhlením se může o chlup lišit. */
function nejbliz(vysky: Map<string, number>, x: number, z: number): number { let [best, dal] = [0, Infinity]; for (const [k, y] of vysky) { const [a, b] = k.split(',').map(Number) as [number, number]; const d = Math.hypot(a - x, b - z); if (d < dal) [best, dal] = [y, d]; } return best; }

/** Obec, kde tenhle dům nemá řemeslo. */
const tise = (o: Obec, bunky: number[]): Obec => { const domy = new Map(o.domy); for (const b of bunky) domy.set(b, { ...domy.get(b)!, craft: NO_CRAFT }); return { ...o, domy }; };

/** Spojí geometrie posunuté na své místo na listu. */
function spoj(list: { g: THREE.BufferGeometry; dx: number; dy: number }[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const first = list[0]?.g;
  if (!first) return out;
  const n = list.reduce((s, { g }) => s + g.getAttribute('position').count, 0);
  for (const name of Object.keys(first.attributes)) {
    const a = first.getAttribute(name) as THREE.BufferAttribute;
    const arr = new (a.array.constructor as Float32ArrayConstructor)(n * a.itemSize);
    let at = 0;
    for (const { g, dx, dy } of list) {
      const src = g.getAttribute(name).array;
      arr.set(src as Float32Array, at);
      const [sx, sy] = name === 'position' ? [0, 2] : name === 'aTile' ? [0, 1] : [-1, -1];
      if (sx >= 0) for (let i = at; i < at + src.length; i += a.itemSize) { arr[i + sx]! += dx; arr[i + sy]! += dy; }
      at += src.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  return out;
}
