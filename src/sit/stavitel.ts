/**
 * Stavění města na křivé síti (mesto.html): domy, cesty a hradby podle pravidel hry. Tvar sítě se dělá v editoru křivostí a tady se
 * nemění, terén a voda ano. Lištu, nástroje a panely má společné s klasickou hrou (src/ui/menu.ts); co síť ještě neumí, říká dostupnost.ts.
 */
import * as THREE from 'three';
import { zapni } from '../render/krivka';
import { INNER_AUTO } from '../sim/innerWalk';
import type { Rules } from '../sim/rules';
import { gateSize, hasWalk, type Merlon, riseOf, towerHeight } from '../sim/walls';
import type { BuildSpec, Climate } from '../sim/world';
import { loadRules } from '../storage';
import { el } from '../ui/dom';
import { pair, range, select } from '../ui/fields';
import { StepHistory } from '../ui/history';
import { Menu, type MenuHost, tip } from '../ui/menu';
import { buildPage } from '../ui/page';
import type { ToolId } from '../ui/tools';
import { chybi } from './dostupnost';
import { Brehy } from './brehy';
import { MEZE_DOMU, rozvrhni, upravDomy, VYCHOZI_DOMY, type VolbyDomu } from './domy';
import { type Mrizka, NAZVY, uprav, VYCHOZI, vytvor, type Volby } from './generator';
import { postavHradbu, type Prani, prepni, prohod, smazHradbu, uklid } from './hradby';
import { Krajina, kopieTerenu, nactiTeren, nevhodne, OKOLI, stredBunky, type Teren, zapisTeren, zlomky, type ZapisTerenu } from './krajina';
import { MAPY } from './mapy';
import { type Hostitel, type NastrojKrajiny, NastrojeKrajiny } from './nastrojeKrajiny';
import { naSit, ObecModel } from './obecModel';
import { opevni } from './opevneni';
import { kopieObce, type Obec, Osada, prazdna, SMES, zapis } from './osada';
import { mostovka, mostNad } from './vrstvy';
import { naplanujMost, padaciDil, postavMost, prepniMost, radaMostu, vezNaMost, zamkyMostu } from './mosty';
import { type Bodik, blokProc, dlazby, dvere, dvereProc, jeVyriznuty, nahledVeci, osej, polozPlot, polozVec, propustek, skala, smazBunku, smazVec, smiPole, uklidVybaveni, vecU, volneHrany, vybav, vyrizni, zasad, zasypana, type Zed } from './pokladani';
import { type Clovek, Postavy, type ZapisLidi } from './postavy';
import { PostavyModel } from './postavyModel';
import { ctiRozsireni, KOLIK, pisRozsireni, rozsir, type Smer, SMERY } from './rozsireni';
import { posun, Prochazka } from './prochazka';
import { SPOTS } from '../sim/homes';
import { EYE } from '../render/walker';
import { walkbar } from '../ui/walkbar';
import { $, diff, police, stahni } from './prvky';
import { ghostGeometry } from '../render/clutterView';
import { CROP } from '../ui/clutterCatalog';
import { isWicket } from '../sim/clutter';
import { barvaZeme, type Dlazba, rovny, scena, set, type Trefa } from './scena';
import type { Bod } from './sit';
import { cestaUzlu, sousedniUzly, rozsirTeren, UKAZKY_TERENU, vystred, uzlyKolem } from './tvarovani';
import { VodaScena } from './vodaScena';
import { LEVEL_H } from '../sim/constants';

buildPage('main');
// Stavby hry ohýbá grafická karta; plocha a čáry sítě (materiály s ROVNE) už na svém místě jsou.
zapni();

/** Nástroje menu, které mění krajinu, a jejich protějšky na síti. */
const KRAJINA: Partial<Record<ToolId, NastrojKrajiny>> = { raise: 'zvednout', lower: 'snizit', level: 'srovnat', smooth: 'vyhladit', hill: 'kopec', gully: 'koryto', soil: 'povrch', lake: 'jezero', source: 'pramen', drain: 'vysusit' };
/** Z čeho se rozvrhne celé město. */
interface Stavby {
  zastavba: string; material: string; ulice: string;
  /** Druh hradby kolem rozvrženého města; prázdné = bez hradeb. */
  opevneni: string;
  /** Semínko rozvržení; 0 = podle sítě. */ seminko: number;
  hradba: { kind: string; thick: number; high: number; walk: 'none' | 'inner' | 'both'; crenel: boolean; loops: boolean; merlon: Merlon | '' };
}
const VYCHOZI_STAVBY: Stavby = {
  zastavba: 'mestska', material: SMES, ulice: 'kocici', opevneni: 'kamen', seminko: 0,
  hradba: { kind: 'kamen', thick: 1, high: 1, walk: 'none', crenel: false, loops: true, merlon: '' },
};
interface Ulozene { mrizka?: Partial<Volby>; domy?: Partial<VolbyDomu>; stavby?: Partial<Stavby>; obec?: unknown; teren?: ZapisTerenu; lide?: ZapisLidi }
interface Krok { g: Mrizka; obec: Obec; rucni: boolean; v: Volby; d: VolbyDomu; st: Stavby; teren: Teren; mapa: string; lide: Clovek[] }
const [SITE, MESTA] = ['hradby-sit', 'hradby-mesta'];

let v: Volby = { ...VYCHOZI };
let d: VolbyDomu = { ...VYCHOZI_DOMY };
let st: Stavby = structuredClone(VYCHOZI_STAVBY);
let g: Mrizka;
let osada: Osada;
let teren: Teren;
let krajina: Krajina;
let brehy: Brehy;
let postavy: Postavy;
let okoliUzlu: number[][] | null = null;
let rules: Rules;
let obec: Obec = prazdna();
/** Město změněné ručně se ukládá celé, jinak ho určuje rozvržení. */
let rucni = false;
const kroky = new StepHistory<Krok>((k) => vrat(k), () => menu?.showHistory(kroky), () => 60);
let uzly = false;

const stav = (): Ulozene => ({ mrizka: diff(v, VYCHOZI), domy: diff(d, VYCHOZI_DOMY), stavby: Object.fromEntries(Object.entries(st).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(VYCHOZI_STAVBY[k as keyof Stavby]))), ...(rucni ? { obec: zapis(obec) } : {}), ...(postavy.lide.length > 0 ? { lide: postavy.zapis() } : {}), ...terenZapis() });
const terenZapis = (): { teren?: ZapisTerenu } => { const t = zapisTeren(teren); return Object.keys(t).length > 0 ? { teren: t } : {}; };
/** Vezme z uložených voleb jen to, co má správný typ. */
function dopln<T extends object>(z: T, x: unknown): T {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(z).map(([k, y]) => [k, typeof y === 'object' ? dopln(y as object, o[k]) : typeof o[k] === typeof y && (typeof y !== 'number' || Number.isFinite(o[k])) ? o[k] : y])) as T;
}
function nacti(x: unknown): void {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Ulozene;
  v = uprav((o.mrizka ?? {}) as object);
  d = upravDomy((o.domy ?? {}) as object);
  st = dopln(VYCHOZI_STAVBY, o.stavby);
  if (!rules.houses.styles[st.zastavba]) st.zastavba = VYCHOZI_STAVBY.zastavba;
  if (st.material !== SMES && !rules.houses.materials[st.material]) st.material = SMES;
  if (!rules.roads[st.ulice] || rules.roads[st.ulice]!.look === 'mosaic') st.ulice = VYCHOZI_STAVBY.ulice;
  if (!rules.walls[st.hradba.kind]) st.hradba.kind = Object.keys(rules.walls)[0]!;
  if (st.opevneni && !rules.walls[st.opevneni]) st.opevneni = '';
  g = vytvor(v);
  naMape(nactiTeren(g, rules, o.teren));
  rucni = o.obec !== undefined && o.obec !== null;
  obec = rucni ? osada.nacti(o.obec) : rozvrzeni();
  postavy.nacti(o.lide);
}
/** Pravidla hry potřebují výšky uzlů; rovina se počítá rychleji bez nich. */
function vysky(): void { osada.vysky = teren.urovne.some((n) => n !== 0) ? teren.urovne : null; }
/** Pravidla a voda pro síť g. */
function naMape(t: Teren): void {
  teren = t;
  osada = new Osada(g, rules);
  krajina = new Krajina(g, rules, teren);
  osada.voda = krajina;
  brehy = new Brehy(osada);
  // Vytěžený strom změní město, proto se od té chvíle ukládá celé.
  postavy = new Postavy(osada, () => obec, (t) => hlas(t), () => { rucni = true; kresli(); });
  vysky();
  okoliUzlu = null;
  krajina.obnovVodu();
  voda.nova(krajina);
}
function rozvrzeni(): Obec {
  // Kudy teče voda, se posuzuje bez dosavadních staveb.
  krajina.pouzij(teren);
  const spatne = nevhodne(krajina);
  const m = rozvrhni(g, d, st.seminko || v.seminko);
  for (const i of spatne) { m.podlazi[i] = 0; m.ulice.delete(i); }
  const o = osada.zMesta(m, st);
  if (st.opevneni && d.rezim !== 'nic') {
    opevni(osada, o, { ...hradbaSpec(), kind: st.opevneni });
    // Řeku hradba nepřehradí, zůstane pro ni mezera.
    const mokre = krajina.tok();
    for (const i of [...o.hradby.keys()]) if (mokre.has(i) || krajina.mokro(i) >= 0.2) smazHradbu(osada, o, i);
    uklid(osada, o);
  }
  return o;
}

// ---- Scéna ----
const S = scena($('view'));
const figurky = new PostavyModel();
S.scene.add(figurky.group);
let prochazka: Prochazka | null = null;
const model = new ObecModel();
/** Hranoly místo staveb, do kterých se trefuje myš. */
const terce = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
S.scene.add(model.group);
/** Průsvitný náhled věci, která se má položit. */
const nahled = new THREE.Mesh(new THREE.BufferGeometry(), rovny(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false })));
nahled.visible = false;
nahled.frustumCulled = false;
S.scene.add(nahled);
const voda = new VodaScena(S);
// Levé tlačítko patří nástrojům, stejně jako v klasické hře.
S.orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
S.orbit.screenSpacePanning = false;
const pohled = (shora: boolean): void => S.pohled(g, shora);
function vyska(i: number): number {
  const h = obec.domy.get(i);
  if (h) return h.floors.length * rules.houses.styles[h.style]!.floorHeight + 0.25;
  const { s } = obec.hradby.get(i)!;
  const rule = rules.walls[s.kind]!;
  return s.type === 'tower' ? towerHeight(rule, s.size) + 0.3 : s.type === 'gate' ? gateSize(rule, s).top + 0.2 : riseOf(rule, s.high) + 0.2;
}
/** Co je na hranolech pod myší: buňka, jestli je to mostovka, a odkud se měří podlaží. Každý hranol má deset trojúhelníků, po dvou na stranu a dva nahoře. */
let hranoly: { b: number; most: boolean; zaklad: number }[] = [];
const zakladDomu = new Map<number, number>();
function naTerce(): void {
  const pos: number[] = [];
  hranoly = [];
  zakladDomu.clear();
  const zeme = (i: number): number[] => { const n = obec.nabrezi.get(i); return n !== undefined ? [n * LEVEL_H] : g.quads[i]!.map((p) => teren.urovne[p]! * LEVEL_H); };
  const paluby = new Map<number, number>();
  for (const most of obec.mosty.values()) most.bunky.forEach(({ b }, k) => paluby.set(b, mostovka(osada, { most, k })));
  const pata = (i: number): number => paluby.get(i) ?? Math.max(...zeme(i));
  const hranol = (i: number, dole: number, top: number, most: boolean, zaklad: number): void => {
    const q = g.quads[i]!.map((p) => g.P[p]!);
    q.forEach(([x, z], k) => { const [a, b] = q[(k + 1) % 4]!; pos.push(x, dole, z, a, dole, b, a, top, b, x, dole, z, a, top, b, x, top, z); });
    for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[k]![0], top, q[k]![1]);
    hranoly.push({ b: i, most, zaklad });
  };
  for (const [i, h] of paluby) hranol(i, h - 0.3, h + (obec.domy.has(i) || obec.hradby.has(i) ? 0 : 0.08), true, h);
  for (const dum of osada.domy(obec)) { const z = Math.max(...dum.map(pata)); for (const i of dum) { zakladDomu.set(i, z); hranol(i, paluby.get(i) ?? Math.min(...zeme(i)), z + vyska(i), false, z); } }
  for (const i of obec.hradby.keys()) hranol(i, paluby.get(i) ?? Math.min(...zeme(i)), pata(i) + vyska(i), false, pata(i));
  set(terce, pos);
}
let dlazba: Map<number, Dlazba> = new Map();
let dlazbaKlic = '';
function zem(): void {
  const klic = obec.nabrezi.size === 0 ? '' : `${g.quads.length}${[...obec.nabrezi]}|${[...obec.hradby.keys()]}|${[...obec.domy.keys()]}|${[...obec.veci]}|${[...obec.skaly.keys()]}|${teren.urovne}`;
  if (klic !== dlazbaKlic) { dlazbaKlic = klic; dlazba = dlazby(osada, obec); }
  S.sit(g, (i) => barvaZeme(rules, teren, g, i), uzly, teren, dlazba);
  voda.znacky();
}
function kresli(): void {
  vysky();
  postavy.zapomen();
  prochazka?.zmena();
  model.ukaz(osada, obec);
  voda.zmena(teren, model.dno);
  zem();
  naTerce();
  menu?.refreshStats();
  zapisAdresu();
  S.draw();
}
let adresa = 0;
const zapisHned = (): void => { clearTimeout(adresa); adresa = 0; history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify(stav()))}`); };
/** Adresa drží rozdělané město. Při tažení se píše až po něm, prohlížeč častější zápisy odmítá. */
function zapisAdresu(): void { clearTimeout(adresa); adresa = window.setTimeout(zapisHned, 200); }
addEventListener('pagehide', () => { if (adresa) zapisHned(); });
/** Nakreslí jiné město nebo mapu a naplní jezera, i ta, která drží hradba. */
function kresliZnovu(): void { kresli(); krajina.obnovVodu(); S.draw(); }
const ted = (): Krok => ({ g, obec: kopieObce(obec), rucni, v: { ...v }, d: { ...d }, st: structuredClone(st), teren: kopieTerenu(teren), mapa: mapaId, lide: postavy.kopie() });
/** Tah jedním posuvníkem je jeden krok; key pozná, že je to pořád týž. */
let tahKey = '';
function zapamatuj(key = ''): void { if (key && key === tahKey && document.querySelector('input[type="range"]:active')) return; tahKey = key; kroky.add(ted()); }
addEventListener('pointerup', () => { tahKey = ''; });
/** Jiná mapa: město se na ní rozvrhne znovu. */
function novaMapa(nova: Partial<Volby>, t: (g: Mrizka) => Teren): void {
  zapamatuj();
  v = uprav(nova);
  g = vytvor(v);
  naMape(t(g));
  rucni = false;
  obec = rozvrzeni();
  kresliZnovu(); panely(); pohled(false);
}
let kolik = 6;
/** Zvětší mapu; město, terén i lidé zůstanou, kde jsou. */
function rozsirMapu(smer: Smer): void {
  const nova = rozsir(g, v, smer, kolik);
  if (!nova) { hlas('Mapa už je tak velká, že by se s ní špatně pracovalo.'); return; }
  zapamatuj();
  choditPo(false);
  const [stara, lide, vzory, pridano] = [g, postavy.zapis(), osada.vzory, nova.quads.length - g.quads.length];
  v = { ...v, rozsireni: pisRozsireni([...ctiRozsireni(v.rozsireni), [smer, kolik]]) };
  g = nova;
  // Rozvržení by na větší síti vyšlo jinak, proto se od teď ukládá město, jaké je.
  rucni = true;
  naMape(rozsirTeren(stara, teren, g));
  osada.vzory = vzory;
  postavy.nacti(lide);
  mapaId = '';
  kresliZnovu(); panely();
  hlas(`Mapa je větší o ${pridano} buněk.`);
}
/** Změní rozvržení a postaví podle něj město znovu; ruční úpravy zahodí, ale krok zpět je vrátí. */
function rozvrhniZnovu(key: string, zmena: () => void): void { zapamatuj(key); zmena(); rucni = false; obec = rozvrzeni(); kresli(); }
/** Vrátí krok a odevzdá stav před tím, aby šel zase zopakovat. */
function vrat(k: Krok): Krok {
  const nyni = ted();
  const jina = JSON.stringify(k.v) !== JSON.stringify(v);
  const jinaZem = jina || JSON.stringify(zapisTeren(k.teren)) !== JSON.stringify(zapisTeren(teren));
  if (jina) { choditPo(false); v = k.v; g = k.g; naMape(k.teren); } else if (jinaZem) teren = k.teren;
  ({ obec, rucni, d, st, mapa: mapaId } = k);
  vysky();
  // Kdo na mapě byl i předtím, zůstane, kam mezitím došel.
  if (jina || k.lide.length !== postavy.lide.length) { postavy.zapomen(); postavy.vrat(k.lide); }
  if (jinaZem) kresliZnovu(); else kresli();
  panely();
  return nyni;
}
function hlas(text: string): void { if (text) menu.toast(text); }
/** Provede změnu; vrátí-li důvod, proč nejde, nic se nestane. */
function zmen(f: (o: Obec) => string | null, hned = true): boolean {
  const o = kopieObce(obec);
  const proc = f(o);
  if (proc !== null) { hlas(proc); return false; }
  const mostu = uklid(osada, o);
  // Tažení štětcem je jeden krok.
  if (!tahnuto) zapamatuj();
  if (stetec) tahnuto = true;
  obec = o; rucni = true;
  hlas(mostu > 0 ? 'Padací most přišel o oporu a zmizel.' : '');
  if (hned) kresli();
  return true;
}

/** Co z krajiny určuje, kde se dá stavět; kvůli dešti se město celé ukládat nemusí. */
const krajinaBezPocasi = (t: Teren): string => { const { urovne, jezera, prameny } = zapisTeren(t); return JSON.stringify([urovne, jezera, prameny]); };
/** Kam až smí zem pod mosty; platí od začátku tahu. */
let zamky = new Map<number, [number, number]>();
function podrzMosty(): void {
  let drzi = false;
  for (const [p, [lo, hi]] of zamky) { const u = teren.urovne[p]!; const n = Math.min(Math.max(hi, lo), Math.max(lo, u)); if (n !== u) { teren.urovne[p] = n; drzi = true; } }
  if (drzi && !podrzeno) { podrzeno = true; hlas('Tady terén drží most.'); }
}
let podrzeno = false;
const hostitel: Hostitel = {
  S, voda,
  get rules() { return rules; }, get g() { return g; }, get teren() { return teren; }, get krajina() { return krajina; },
  pred: () => { zapamatuj(); podrzeno = false; zamky = zamkyMostu(osada, obec, teren.urovne); },
  po(co, hotovo) {
    if (co === 'zem') podrzMosty();
    // Město se kvůli kopci samo nepřestaví, stavby se jen usadí na novou zem.
    if (hotovo) {
      const k = kroky.last;
      if (k && krajinaBezPocasi(k.teren) !== krajinaBezPocasi(teren)) rucni = true;
      const pryc = zasypana(osada, obec, teren.urovne);
      if (pryc.length > 0) { obec = kopieObce(obec); for (const b of pryc) obec.nabrezi.delete(b); }
      kresli();
      return;
    }
    if (co === 'zem') { voda.zmena(teren, model.dno); zem(); S.draw(); }
  },
  hlas: (t) => hlas(t), panel: () => panely(),
};
const krajinou = new NastrojeKrajiny(hostitel);
voda.zprava = () => menu?.refreshStats();
/** Dvakrát za sekundu se obejdou domy u vody a překreslí, co na ní plave. */
let obchuzka = 0;
let zapsaniLide = '[]';
setInterval(() => {
  if (!menu || document.hidden || voda.rychlost === 0 || start >= 0 || stetec || krajinou.tahne) return;
  const nove = brehy.obejdi(obec);
  const s = ++obchuzka % 10 === 0 ? brehy.rybniky(nove ?? obec) ?? nove : nove;
  if (s) { obec = s; prochazka?.zmena(); }
  // V domě se lidé střídají na střeše a v lodžii, i když se jinak nic nehýbe.
  if (postavy.lide.some((u) => u.doma)) S.draw();
  const lide = JSON.stringify(postavy.zapis());
  if (lide !== zapsaniLide) { zapsaniLide = lide; zapisAdresu(); }
  if (s || model.vodaSeHnula()) { model.ukaz(osada, obec); voda.zmena(teren, model.dno); zapisAdresu(); S.draw(); }
}, 500);
S.pred.push((t) => { model.pocasi = { dest: teren?.dest ?? 0, jede: voda.rychlost > 0 }; if (model.snimek(S.camera, S.renderer.domElement.clientHeight, t)) S.draw(); });
/** Čas posledního snímku; když se dlouho nekreslilo, nic se nedohání. */
let snimek = 0;
S.pred.push((t) => {
  if (!menu) return;
  const dt = Math.min(0.1, Math.max(0, (t - snimek) / 1000));
  snimek = t;
  const byl = postavy.lide.map((u) => (u.doma ? 1 : 0)).join('');
  const jde = voda.rychlost > 0 && postavy.krok(dt * voda.rychlost);
  if (menu.s.tool === 'unit' && byl !== postavy.lide.map((u) => (u.doma ? 1 : 0)).join('')) menu.refreshOptions();
  figurky.vybrany = menu.s.tool === 'unit' && !prochazka ? vedeny()?.id ?? -1 : -1;
  if (figurky.ukaz(postavy, dt, t / 1000) || jde) S.draw();
  if (prochazka) { chod(dt); S.draw(); }
});

// ---- Dělníci ----
let vedenyId = -1;
/** Kdo poslouchá příkazy: vybraný, jinak první na mapě. */
const vedeny = (): Clovek | undefined => postavy.lide.find((u) => u.id === vedenyId) ?? postavy.lide[0];
function vyber(u: Clovek): void { vedenyId = u.id; menu.refreshOptions(); S.draw(); }
/** Pošle dělníka tam, kam se kliklo. */
function posli(t: Trefa): void {
  const [u, b] = [vedeny(), t.bunka];
  if (!u) { hlas('Nejdřív přiveď dělníka.'); return; }
  if (b < 0) return;
  const naPalube = t.stena >= 0 && hranoly[Math.floor(t.stena / 10)]!.most;
  const f = obec.hradby.get(b)?.s;
  if (obec.domy.has(b) && !naPalube) {
    // Průjezdem na nádvoří se dá projít po zemi, kliknutí na patro nebo střechu znamená dovnitř.
    if (postavy.schudna(b) && podlazi(b, t.y - 0.001) === 0) postavy.jit(u, b, false); else postavy.vejit(u, b);
  } else if (f && hasWalk(f)) {
    // Na bránu a horní most se dá vyjít, nebo pod nimi projít; rozhodne, kam míří myš.
    postavy.jit(u, b, (f.type !== 'gate' && f.type !== 'bridge') || !f.open || t.y > Math.max(...g.quads[b]!.map((p) => teren.urovne[p]! * LEVEL_H)) + 0.3);
  } else if (mostNad(obec, b)) postavy.jit(u, b, naPalube);
  else if (postavy.surovina(b)) postavy.tezit(u, b);
  else postavy.jit(u, b, false);
  S.draw();
}
/** Otevře nebo zavře bránu, padací most nebo mostní věž. false = nic takového tu není. */
function prepniTady(b: number, most: boolean): boolean {
  const f = obec.hradby.get(b)?.s.type;
  if (f === 'gate' || f === 'bridge') return zmen((o) => (prepni(o, b) ? null : ''));
  if (f || !most || !mostNad(obec, b)) return false;
  const o = kopieObce(obec);
  if (prepniMost(osada, o, b) === false) return false;
  zmen((n) => prepniMost(osada, n, b) || null);
  return true;
}
function delnici(box: HTMLElement): void {
  const u = vedeny();
  const tlacitko = (text: string, f: () => void): HTMLElement => el('button', { type: 'button', onclick: f }, text);
  if (u) {
    const { lide } = postavy;
    const at = lide.indexOf(u);
    const kam = postavy.naMiste(u);
    box.append(el('strong', {}, `Poslouchá dělník ${at + 1} z ${lide.length}`), el('p', {}, u.doma ? `Je v domě${kam ? ` ${SPOTS[kam]}` : ''}.` : 'Klikni na jiného dělníka a bude poslouchat ten.'));
    if (lide.length > 1) box.append(pair(tlacitko('Předchozí', () => vyber(lide[(at - 1 + lide.length) % lide.length]!)), tlacitko('Další', () => vyber(lide[(at + 1) % lide.length]!))));
    if (u.doma) box.append(tlacitko('Vyjít z domu', () => { postavy.vyjit(u); menu.refreshOptions(); S.draw(); }));
    const { drevo, kamen } = postavy.zasoby;
    if (drevo + kamen > 0) box.append(el('p', {}, `Natěženo: dřevo ${drevo}, kámen ${kamen}.`));
  }
  box.append(tlacitko('Přivést dalšího dělníka', () => {
    const krok = ted();
    const novy = postavy.privest([S.orbit.target.x, S.orbit.target.z]);
    if (!novy) return;
    kroky.add(krok);
    vyber(novy);
  }), tip('Klikni na dům a dělník do něj vejde. Uvnitř se neztratí: chodí na plochou střechu, na ochoz, do lodžie i do arkád.'));
}

// ---- Procházka ----
/** Vzdálenost a náklon kamery před procházkou. */
let predtim = new THREE.Spherical();
let mezernik = 0;
function choditPo(on: boolean): void {
  if (on === (prochazka !== null)) return;
  drzene.clear();
  konec();
  schovejNahled();
  S.ukaz(g, []);
  const { camera, orbit } = S;
  if (on) {
    predtim = new THREE.Spherical().setFromVector3(camera.position.clone().sub(orbit.target));
    prochazka = new Prochazka(() => ({ osada, obec, krajina, dlazba, pevne: () => model.pevne() }));
    const [x0, z0] = posun(krajina);
    prochazka.chodec.place(orbit.target.x - x0, orbit.target.z - z0, predtim.theta);
    zamkniMys();
  } else {
    const { pos, yaw } = prochazka!.chodec;
    const [x0, z0] = posun(krajina);
    prochazka = null;
    if (document.pointerLockElement) document.exitPointerLock();
    orbit.target.set(pos.x + x0, 0, pos.z + z0);
    predtim.theta = yaw;
    camera.position.setFromSpherical(predtim).add(orbit.target);
  }
  orbit.enabled = !on;
  model.svizne = on;
  camera.fov = on ? 70 : 38;
  camera.near = on ? 0.03 : 0.1;
  camera.updateProjectionMatrix();
  if (!on) orbit.update();
  document.body.classList.toggle('walking', on);
  $('cross').hidden = $('walkbar').hidden = !on;
  if (on) walkbar(false);
  S.draw();
}
/** Prohlížeč smí zamčení myši odmítnout; pak se rozhlíží tažením. */
function zamkniMys(): void { try { void Promise.resolve(S.renderer.domElement.requestPointerLock()).catch(() => undefined); } catch { /* rozhlíží se tažením */ } }
function chod(dt: number): void {
  const { chodec } = prochazka!;
  const k = (...kody: string[]): number => (kody.some((c) => drzene.has(c)) ? 1 : 0);
  chodec.update(dt, {
    ahead: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), aside: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
    rise: chodec.flying ? k('Space') - k('KeyC') : 0, jump: k('Space') === 1, fast: k('ShiftLeft', 'ShiftRight') === 1,
  });
  chodec.aim(S.camera);
  const [x0, z0] = posun(krajina);
  S.camera.position.x += x0;
  S.camera.position.z += z0;
}
function letat(on: boolean): void { prochazka!.chodec.setFlying(on); walkbar(on); }
/** Otevře nebo zavře nejbližší bránu či padací most, na který se hráč dívá. */
function otevriPred(): void {
  const { pos, yaw } = prochazka!.chodec;
  const seen = new Set<number>();
  for (let l = 0.1; l <= 2; l += 0.1) {
    const b = prochazka!.bunka(pos.x - Math.sin(yaw) * l, pos.z - Math.cos(yaw) * l);
    if (b < 0 || seen.has(b)) continue;
    seen.add(b);
    const most = obec.hradby.has(b) ? null : mostNad(obec, b);
    // Most vysoko nad hlavou nebo hluboko pod nohama není na dosah.
    if (most && Math.abs(mostovka(osada, most) - pos.y) > 2 * EYE) continue;
    if (prepniTady(b, true)) return;
  }
  hlas('Žádná brána není na dosah.');
}
function klavesaChodce(e: KeyboardEvent): void {
  if (e.code === 'Space') {
    // Dvojí stisk mezerníku také zapne a vypne létání.
    const t = performance.now();
    if (t - mezernik < 280) { letat(!prochazka!.chodec.flying); mezernik = 0; } else mezernik = t;
  } else if (e.code === 'KeyF') letat(!prochazka!.chodec.flying);
  else if (e.code === 'KeyE') otevriPred();
  else if (e.code === 'KeyV' || e.code === 'Escape') choditPo(false);
}
// Prohlížeč pustí zamčenou myš na Esc nebo při přepnutí okna; tím procházka končí.
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { if (prochazka) walkbar(prochazka.chodec.flying); } else choditPo(false); });
addEventListener('mousemove', (e) => { if (prochazka && (document.pointerLockElement || e.buttons !== 0)) prochazka.chodec.look(e.movementX * 0.0024, e.movementY * 0.0024); });

// ---- Nástroje ----
/** Hradby kolem rozvrženého města. */
function hradbaSpec(): BuildSpec {
  const { walk, merlon, ...h } = st.hradba;
  return { ...h, gallery: walk !== 'none', ...(walk === 'inner' ? { inner: INNER_AUTO } : {}), ...(merlon ? { merlon } : {}) };
}
/** Přání z menu; natočení na síti je jen „samo“ nebo „napříč“. */
function prani(type: 'tower' | 'gate' | 'bridge'): Prani {
  const { dir: _, ...spec } = menu.spec(type);
  const dir = type === 'gate' ? menu.s.gateDir : type === 'bridge' ? menu.s.bridgeDir : null;
  return dir === null ? spec : { ...spec, napric: true };
}
const naMostu = (): boolean => mys !== null && mys.stena >= 0 && hranoly[Math.floor(mys.stena / 10)]!.most;
function smaz(o: Obec, i: number, cely: boolean): string | null { return menu.s.tool === 'erase' && menu.s.eraseClutter ? uklidVybaveni(osada, o, [i]) : smazBunku(osada, o, i, cely, naMostu()); }
/** Buňky štětce dané šířky kolem buňky. */
function kolem(i: number, sirka: number): number[] {
  if (sirka <= 1) return [i];
  const [x, z] = stred(i);
  return g.quads.flatMap((_, b) => { const [p, q] = stred(b); return b === i || Math.hypot(p - x, q - z) <= sirka / 2 + 0.2 ? [b] : []; });
}
/** Přebarví celý dům jako nástroj Dům se zapnutou změnou vzhledu; pravidla se zeptají hry na mapce kolem domu. */
function prebarvi(o: Obec, i: number): string | null {
  if (!o.domy.has(i)) return 'Tady žádný dům není.';
  const { housePlaster: plaster, houseQuoins: quoins, houseTall: tall, houseCraft: craft } = menu.s;
  const dum = osada.dum(o, i);
  const m = osada.mapka(dum, 1)!;
  const w = osada.nahraj(m, o, true);
  const tiles = dum.map((_, k) => m.pole[k]!);
  w.apply({ type: 'plaster', tiles, plaster });
  w.apply({ type: 'dress', tiles, quoins, tall, craft });
  dum.forEach((b, k) => { const h = w.structures[tiles[k]!]?.house; if (!h) return; const { doors: _, shore: __, ...vzhled } = h; const { doors, shore, floors, unit } = o.domy.get(b)!; o.domy.set(b, { ...vzhled, floors, unit, ...(doors ? { doors } : {}), ...(shore ? { shore } : {}) }); });
  return null;
}
/** Klik nebo tah nástrojem přes buňky. Při tažení se každá buňka mění jen jednou a po změně se překreslí jednou za snímek. */
function pouzij(list: number[], smazat: boolean, tahem: boolean): void {
  const { s } = menu;
  const nove = list.filter((i) => !hotove.has(i));
  if (nove.length === 0) return;
  for (const i of nove) hotove.add(i);
  const kazda = (f: (o: Obec, i: number) => string | null): boolean => zmen((o) => {
    const p = nove.map((i) => f(o, i));
    // Při tažení se místa, kde to nejde, jen přeskočí.
    return p.some((x) => x === null) ? null : tahem ? '' : p[0]!;
  }, false);
  const jedna = nove[0]!;
  const f = obec.hradby.get(jedna)?.s;
  let zmena = false;
  if (smazat) zmena = kazda((o, i) => smaz(o, i, s.eraseWhole));
  else if (s.tool === 'house' && menu.repainting()) zmena = zmen((o) => { const domy = nove.filter((i) => o.domy.has(i)); if (domy.length === 0) return tahem ? '' : 'Tady žádný dům není.'; for (const i of domy) prebarvi(o, i); return null; }, false);
  else if (s.tool === 'house') { const spec = menu.spec('house'); zmena = kazda((o, i) => (tahem && o.domy.has(i) !== naDome ? '' : osada.postav(o, i, spec))); }
  else if (s.tool === 'road') { const vzoru = pocetVzoru(); zmena = zmen((o) => { const p = osada.vydlazdi(o, nove, s.road, s); return p === null || !tahem ? p : ''; }, false); if (zmena && pocetVzoru() !== vzoru) menu.refreshOptions(); }
  else if (s.tool === 'tree') { const sazeni = { species: s.species, size: s.treeSize, state: s.treeState, forest: s.treeForest, water: s.treeWater, shrink: s.treeShrink }; zmena = kazda((o, i) => zasad(osada, o, i, sazeni)); }
  else if (s.tool === 'rock') zmena = kazda((o, i) => skala(osada, o, i));
  else if (s.tool === 'culvert') zmena = kazda((o, i) => propustek(osada, o, i));
  else if (s.tool === 'tower') zmena = kazda((o, i) => postavHradbu(osada, o, i, 'tower', prani('tower')));
  else if (s.tool === 'gate' || s.tool === 'bridge') { const type = s.tool; zmena = zmen((o) => {
    if (f?.type === type && prepni(o, jedna)) return null;
    if (type === 'bridge') {
      if (s.bridgeTower) return vezNaMost(osada, o, jedna, s.bridgeTowerHigh, s.bridgeTowerRoof);
      const p = prepniMost(osada, o, jedna);
      if (p !== false) return p;
      if (mostNad(o, jedna) && !f) return padaciDil(osada, o, jedna);
    }
    return postavHradbu(osada, o, jedna, type, prani(type));
  }, false); }
  if (zmena) kresliBrzy();
}
const pocetVzoru = (): number => new Set([...obec.mozaiky.values()].map((z) => JSON.stringify(z))).size;
let ceka = false;
function kresliBrzy(): void { if (ceka) return; ceka = true; requestAnimationFrame(() => { ceka = false; kresli(); }); }
/** Tažení položí cestu nebo hradbu po všech buňkách; klik na jednu funguje i jako přepínač. */
function poloz(list: number[], alt: boolean): void {
  if (alt) { zmen((o) => (list.map((i) => smaz(o, i, false)).every((p) => p !== null) ? 'Tady nic není.' : null)); return; }
  const { road } = menu.s;
  if (menu.s.tool === 'road') { const pryc = list.length === 1 && obec.cesty.get(list[0]!) === road; zmen((o) => { return osada.vydlazdi(o, list, pryc ? null : road, menu.s); }); return; }
  if (menu.s.tool === 'bridge') { zmen((o) => { const [a, b] = [list[0]!, list[list.length - 1]!]; if (list.length === 1) { const p = prepniMost(osada, o, a); if (p !== false) return p; } return postavMost(osada, o, menu.s.spanKind!, a, b, menu.s.spanEnd); }); return; }
  zmen((o) => {
    const p = list.map((i) => postavHradbu(osada, o, i, 'wall', menu.spec('wall')));
    if (p.some((x) => x === null)) return null;
    return list.length === 1 && prohod(osada, o, list[0]!) ? null : p[0]!;
  });
  menu.refreshOptions();
}
const stred = (i: number): Bod => stredBunky(g, i);
/** Nejkratší cesta přes hrany buněk. */
function trasa(a: number, b: number): number[] {
  const [dal, z, ceka] = [new Map([[a, 0]]), new Map<number, number>(), new Set([a])];
  while (ceka.size > 0) {
    const c = [...ceka].reduce((m, i) => (dal.get(i)! < dal.get(m)! ? i : m));
    if (c === b) break;
    ceka.delete(c);
    const [x, y] = stred(c);
    for (const j of g.sousedi[c]!) {
      if (j < 0 || (obec.domy.has(j) && j !== b)) continue;
      const [p, q] = stred(j);
      const n = dal.get(c)! + Math.hypot(p - x, q - y);
      if (n < (dal.get(j) ?? Infinity) - 1e-9) { dal.set(j, n); z.set(j, c); ceka.add(j); }
    }
  }
  if (!z.has(b)) return [a];
  const out = [b];
  while (out[0] !== a) out.unshift(z.get(out[0]!)!);
  return out;
}
/** Buňky, které by stavba zabrala, a jestli tu smí stát. */
function nanecisto(i: number): [number[], boolean] {
  const { tool, brush } = menu.s;
  const f = obec.hradby.get(i)?.s.type;
  if (tool === 'bridge' && mostNad(obec, i) && !f) return [radaMostu(osada, obec, i), true];
  if (tool === 'bridge' && menu.s.bridgeTower) return [[i], false];
  if (tool === 'culvert') return [[i], f === 'wall'];
  if (tool === 'tree') return [kolem(i, brush), true];
  if ((tool !== 'tower' && tool !== 'gate' && tool !== 'bridge') || (tool !== 'tower' && f === tool)) return [tool === 'erase' || (tool === 'road' && !menu.layingRoad()) ? kolem(i, brush) : tool === 'house' && menu.repainting() && obec.domy.has(i) ? osada.dum(obec, i) : [i], true];
  const o = kopieObce(obec);
  if (postavHradbu(osada, o, i, tool, prani(tool)) !== null) return [[i], false];
  const { hlavni } = o.hradby.get(i)!;
  return [[...o.hradby].filter(([, x]) => x.hlavni === hlavni).map(([b]) => b), true];
}
/** Co je právě pod myší. */
let mys: Trefa | null = null;
const trefa = (e: { clientX: number; clientY: number }): Trefa | null => S.trefa(e, terce, (t) => hranoly[Math.floor(t / 10)]!.b);
const bunka = (e: { clientX: number; clientY: number }): number => { mys = trefa(e); return mys?.bunka ?? -1; };

// ---- Dveře, lodžie a vybavení: nástroje, kterým nestačí buňka ----
const bodik = (t: Trefa): Bodik => { const [u, v] = zlomky(g, t.bunka, ...t.bod); return { b: t.bunka, u, v }; };
/** Hrana buňky, ke které je místo nejblíž. */
const kraj = ({ u, v }: Bodik): number => { const l = [v, 1 - u, 1 - v, u]; return l.indexOf(Math.min(...l)); };
const podlazi = (b: number, y: number): number => { const h = obec.domy.get(b)!; return Math.min(h.floors.length - 1, Math.max(0, Math.floor((y - zakladDomu.get(b)!) / rules.houses.styles[h.style]!.floorHeight))); };
/** Zeď domu pod myší. Na zemi těsně před zdí se bere zeď za hranou, na střeše ta nejbližší. */
function zedPod(t: Trefa): Zed | null {
  if (t.bunka < 0) return null;
  if (obec.domy.has(t.bunka)) { const s = t.stena >= 0 ? Math.floor((t.stena % 10) / 2) : 4; return { b: t.bunka, e: s < 4 ? s : kraj(bodik(t)), k: podlazi(t.bunka, t.y - 0.001) }; }
  const n = osada.prejdi({ b: t.bunka, r: 0 }, kraj(bodik(t)));
  return n && obec.domy.has(n.b) ? { b: n.b, e: (kraj(bodik(t)) + 2 + n.r) % 4, k: 0 } : null;
}
/** Obtáhne na zdi obdélník od a do b (díly šířky) a od podlahy do výšky h. */
function obtahniZed({ b, e, k }: Zed, [a, c]: [number, number], h: number, jde: boolean): void {
  const q = g.quads[b]!;
  const [p, r] = [g.P[q[e]!]!, g.P[q[(e + 1) % 4]!]!];
  const y = zakladDomu.get(b)! + k * rules.houses.styles[obec.domy.get(b)!.style]!.floorHeight + 0.02;
  // Čáry leží kousek před zdí, aby v ní nezapadly.
  const l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1;
  const [ox, oz] = [((r[1] - p[1]) / l) * 0.02, (-(r[0] - p[0]) / l) * 0.02];
  const at = (f: number, yy: number): number[] => [p[0] + (r[0] - p[0]) * f + ox, yy, p[1] + (r[1] - p[1]) * f + oz];
  const [A, B, C, D] = [at(a, y), at(c, y), at(c, y + h), at(a, y + h)] as [number[], number[], number[], number[]];
  S.cary([...A, ...B, ...B, ...C, ...C, ...D, ...D, ...A], jde);
}
function obtahniBlok(b: number, k: number, jde: boolean): void {
  const h = rules.houses.styles[obec.domy.get(b)!.style]!.floorHeight;
  const y = zakladDomu.get(b)! + k * h;
  const q = g.quads[b]!.map((p) => g.P[p]!);
  S.cary(q.flatMap(([x, z], i) => { const [a, c] = q[(i + 1) % 4]!; return [x, y + 0.02, z, a, y + 0.02, c, x, y + h, z, a, y + h, c, x, y + 0.02, z, x, y + h, z]; }), jde);
}
function schovejNahled(): void { if (nahled.visible) { nahled.visible = false; S.draw(); } }
/** Zkusí změnu na kopii města, pro náhled. */
function nahledPolozeni(t: Trefa): void {
  const { s } = menu;
  const p = nahledVeci(osada, obec, bodik(t), s.clutterKind, s.clutterTurn);
  const w = osada.nahraj(p.m, obec, false, true);
  ukazNahled(ghostGeometry(w, p.items, p.ploty), p.m, p.proc === null);
  S.ukaz(g, p.bunky, p.proc === null);
}
function ukazNahled(geo: THREE.BufferGeometry, m: Parameters<typeof naSit>[0], jde: boolean): void {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < (pos?.count ?? 0); i++) { const [x, z] = naSit(m, pos.getX(i), pos.getZ(i)); pos.setXYZ(i, x, pos.getY(i), z); }
  nahled.geometry.dispose();
  nahled.geometry = geo;
  nahled.visible = (pos?.count ?? 0) > 0;
  nahled.material.color.set(jde ? '#ffffff' : '#ff5a4a');
}
/** Buňky v obdélníku mezi dvěma místy; jeho strany jdou podle obrazovky. */
function oblast(a: Bod, b: Bod): number[] {
  const d = S.camera.position.clone().sub(S.orbit.target);
  const uhel = Math.atan2(d.x, d.z);
  const [c, n] = [Math.cos(uhel), Math.sin(uhel)];
  const osy = ([x, z]: Bod): Bod => [x * c - z * n, x * n + z * c];
  const [p, q] = [osy(a), osy(b)];
  const out = g.quads.flatMap((_, i) => { const [x, z] = osy(stred(i)); return x >= Math.min(p[0], q[0]) && x <= Math.max(p[0], q[0]) && z >= Math.min(p[1], q[1]) && z <= Math.max(p[1], q[1]) ? [i] : []; });
  return [...new Set([...out, ...[a, b].map(([x, z]) => S.bunkaV(g, x, z)).filter((i) => i >= 0)])];
}
/** Hrany pro plot: klik = nejbližší, tažení = po čarách sítě od uzlu k uzlu. */
function hranyPlotu(od: Trefa, t: Trefa): [number, number][] {
  const [a, b] = [od, t].map((q) => uzlyKolem(g, q.bod, 0)[0]!) as [number, number];
  if (a === b || isWicket(rules.clutter.items[menu.s.clutterKind]!)) return t.bunka < 0 ? [] : [[t.bunka, kraj(bodik(t))]];
  const cesta = cestaUzlu(g, okoliUzlu ??= sousedniUzly(g), a, b);
  return cesta.slice(1).flatMap((q, i): [number, number][] => { const p = cesta[i]!; const c = g.quads.findIndex((l) => l.includes(p) && l.includes(q)); const k = c < 0 ? -1 : g.quads[c]!.findIndex((v, j) => { const n = g.quads[c]![(j + 1) % 4]!; return (v === p && n === q) || (v === q && n === p); }); return k < 0 ? [] : [[c, k]]; });
}
const obtahniHrany = (l: readonly [number, number][], jde: boolean): void => S.cary(l.flatMap(([b, k]) => [0, 1].flatMap((j) => { const p = g.quads[b]![(k + j) % 4]!; return [g.P[p]![0], teren.urovne[p]! * LEVEL_H + 0.12, g.P[p]![1]]; })), jde);

/** Věc z katalogu, která se klade po jedné. */
const poJedne = (): boolean => { const { s } = menu; return s.clutterMode === 'one' && !s.clutterKind.startsWith(CROP) && rules.clutter.items[s.clutterKind]!.place !== 'edge'; };
/** Tah vybavením přes oblast nebo plot. */
let odkud: Trefa | null = null;
/** Kam přibyla poslední věc a kde byla myš; druhý klik na stejném místě ji otočí. */
let polozeno: { klic: number; x: number; y: number } | null = null;
function presne(e: PointerEvent, klik: boolean, tahem: boolean): boolean {
  const { s } = menu;
  const t = mys;
  if (!t || t.bunka < 0) { schovejNahled(); S.ukaz(g, []); return false; }
  if (s.tool === 'door') {
    const z = zedPod(t);
    if (!z) { S.ukaz(g, [t.bunka], false); if (klik) hlas('Klikni na zeď domu.'); return true; }
    const sire = (s.doorKind === 'vrata' ? 0.42 : s.doorKind === 'dvirka' ? 0.16 : s.doorKind === 'slepa' ? 0.6 : 0.24) / 2;
    const vysoko = rules.houses.styles[obec.domy.get(z.b)!.style]!.floorHeight * 0.8;
    if (klik) { let h = ''; if (zmen((o) => { const r = dvere(osada, o, z, s.doorKind); h = r.hlaska; return r.proc; })) hlas(h); }
    obtahniZed(z, [0.5 - sire, 0.5 + sire], vysoko, dvereProc(osada, obec, z) === null);
    return true;
  }
  if (s.tool === 'loggia') {
    if (!obec.domy.has(t.bunka)) { S.ukaz(g, [t.bunka], false); if (klik) hlas('Klikni na blok domu, nad kterým je patro.'); return true; }
    const k = podlazi(t.bunka, t.y - 0.001);
    if (klik) { let h = ''; if (zmen((o) => { const r = vyrizni(osada, o, t.bunka, k, s.cutLook, s.cutExtras); h = r.hlaska; return r.proc; })) hlas(h); }
    if (obec.domy.has(t.bunka)) obtahniBlok(t.bunka, k, blokProc(osada, obec, t.bunka, k) === null);
    return true;
  }
  if (s.tool === 'clutter' && poJedne()) {
    if (klik || tahem) {
      const znovu = klik && polozeno && Math.hypot(e.clientX - polozeno.x, e.clientY - polozeno.y) < 5 ? polozeno.klic : -1;
      let r: ReturnType<typeof polozVec> | null = null;
      const jde = zmen((o) => { r = polozVec(osada, o, bodik(t), s.clutterKind, s.clutterTurn, klik, znovu); return r.proc !== null && tahem ? '' : r.proc; }, false);
      const v = r as ReturnType<typeof polozVec> | null;
      if (jde && v) { polozeno = { klic: v.klic, x: e.clientX, y: e.clientY }; if (v.turn !== undefined) { s.clutterTurn = v.turn; menu.refreshOptions(); } kresliBrzy(); }
    }
    nahledPolozeni(t);
    return true;
  }
  if (s.tool === 'clutter') {
    const od = odkud ?? t;
    if (s.clutterMode === 'one' && !s.clutterKind.startsWith(CROP)) { const l = hranyPlotu(od, t); const { smi } = volneHrany(osada, obec, l, s.clutterKind); obtahniHrany(smi.length > 0 ? smi : l, smi.length > 0); return true; }
    const l = oblast(od.bod, t.bod);
    const smi = s.clutterMode === 'one' ? l.filter((b) => smiPole(osada, obec, b)) : l;
    S.ukaz(g, smi.length > 0 ? smi : l, smi.length > 0);
    return true;
  }
  return false;
}
/** Konec tahu vybavením. */
function pustVybaveni(od: Trefa, t: Trefa): void {
  const { s } = menu;
  let hlaska = '';
  const jde = zmen((o) => {
    if (s.clutterMode === 'one' && !s.clutterKind.startsWith(CROP)) return polozPlot(osada, o, hranyPlotu(od, t), s.clutterKind);
    const l = oblast(od.bod, t.bod);
    if (s.clutterMode === 'clear') return uklidVybaveni(osada, o, l);
    if (s.clutterMode === 'one') { const smi = l.filter((b) => smiPole(osada, o, b)); return osej(osada, o, smi.length > 0 ? smi : l, s.clutterKind.slice(CROP.length)); }
    if (s.clutterGroups.length === 0) return 'Zaškrtni aspoň jednu skupinu.';
    hlaska = vybav(osada, o, l, { groups: [...s.clutterGroups], density: s.clutterDensity, land: s.clutterLand });
    return hlaska.startsWith('Přibylo') ? null : hlaska;
  });
  if (jde && hlaska) hlas(hlaska);
}
/** Mazání: napřed drobnost, na kterou se ukazuje, pak blok domu pod patrem. Vrací true, když se o klik postaralo. */
function smazPresne(): boolean {
  const { s } = menu;
  const t = mys;
  if (!t || t.bunka < 0 || s.brush > 1) return false;
  const v = t.stena >= 0 && obec.domy.has(t.bunka) ? null : vecU(osada, obec, bodik(t));
  if (v) return zmen((o) => smazVec(osada, o, t.bunka, v));
  if (s.eraseClutter || s.eraseWhole || !obec.domy.has(t.bunka) || t.stena < 0) return false;
  const k = podlazi(t.bunka, t.y - 0.001);
  if (jeVyriznuty(obec, t.bunka, k) || blokProc(osada, obec, t.bunka, k) !== null) return false;
  return zmen((o) => vyrizni(osada, o, t.bunka, k, null, null, true).proc);
}
const PRESNE: ReadonlySet<ToolId> = new Set(['door', 'loggia', 'clutter']);
// ---- Menu ----
const nadpisMapy = 'Město na křivé síti. Pár zašedlých nástrojů zatím umí jen klasická hra.';
const pocasi = (): Climate => ({ temperature: teren.teplota, rain: teren.dest, soaking: teren.vsak, evaporation: teren.vypar, season: 'summer', time: 14.5, flows: false });
/** Mapa v seznamu; vlastní mapy z editoru mají předponu. */
const VLASTNI = 'sit:';
let mapaId = '';
const host: MenuHost = {
  net: true, lacks: chybi,
  get rules() { return rules; }, get world() { return osada.svet; }, get climate() { return pocasi(); }, get water() { return krajina.water; },
  // Pravidla se tu nemění a stavby jdou přes síť, takže menu žádný příkaz hry neposílá.
  command: () => {},
  setClimate(c) {
    zapamatuj(Object.keys(c).join());
    // Kopie, aby se nezměnil i stav uložený v kroku zpět.
    teren = { ...teren, teplota: c.temperature ?? teren.teplota, dest: c.rain ?? teren.dest, vsak: c.soaking ?? teren.vsak, vypar: c.evaporation ?? teren.vypar };
    krajina.teren = teren;
    zapisAdresu();
    S.draw();
  },
  toolChanged: () => { polozeno = null; schovejNahled(); S.ukaz(g, []); },
  speedChanged: (n) => { voda.rychlost = n; S.draw(); },
  history(co) {
    if (krajinou.tahne || stetec || start >= 0) return;
    tahKey = '';
    if (!(co === 'undo' ? kroky.undo() : kroky.redo())) hlas(co === 'undo' ? 'Není co vracet.' : 'Není co opakovat.');
  },
  reset: () => { rozvrhniZnovu('', () => {}); hlas('Město je rozvržené znovu. Ruční stavby vrátí tlačítko Zpět.'); },
  pickMap(id) {
    const vlastni = police<Ulozene>(SITE)[id.slice(VLASTNI.length)];
    const m = MAPY[id];
    if (id.startsWith(VLASTNI) && vlastni) novaMapa(vlastni.mrizka ?? {}, (n) => nactiTeren(n, rules, vlastni.teren));
    else if (m) novaMapa(m.sit, (n) => ({ ...nactiTeren(n, rules, {}), ...UKAZKY_TERENU[m.teren]!(vystred(n)) }));
    mapaId = id;
    mapy();
  },
  files: () => soubory(),
  walk: () => choditPo(true),
  unitOptions: (box) => delnici(box),
  // Rozdělané město drží adresa stránky, takže se odchodem neztratí.
  leaving: () => true,
  setArrows: () => {}, setDrawings: () => {},
  canFlip: false, flip: () => {},
};
function mapy(): void {
  const site = Object.keys(police<Ulozene>(SITE));
  menu.showMaps([['Rozpracované', mapaId ? [] : [['', 'tahle mapa']]], ['Ukázky', Object.keys(MAPY).map((n) => [n, n])], ['Moje mapy z editoru', site.map((n) => [VLASTNI + n, n])]], mapaId);
}
/** Přenese volby z menu do nástrojů krajiny. */
function nastavKrajinu(): void {
  const { s } = menu;
  krajinou.stetec = s.brush === 1 ? 0 : s.brush / 2 + 0.2;
  krajinou.krok = s.step;
  krajinou.cil = s.level;
  krajinou.kopec = { radius: s.hill.radius, height: s.hill.valley ? -s.hill.height : s.hill.height, flat: s.hill.flat, form: s.hill.form };
  krajinou.koryto = { hloubka: s.gully.depth, siroke: s.gully.width > 1 };
  krajinou.puda = s.soil;
  krajinou.jezero = { zpusob: s.lake.way === 'edge' ? 'okraj' : s.lake.way === 'level' ? 'hladina' : 'vyhloubit', hladina: s.lake.level, polomer: s.lake.radius, hloubka: s.lake.depth };
  krajinou.vydatnost = s.rate;
}
/** Panely vpravo, které má jen křivá síť. */
function rozvrh(): void {
  const jmena = (l: Record<string, { name: string }>): [string, string][] => Object.entries(l).map(([id, r]) => [id, r.name]);
  const slider = (k: 'ulic' | 'podlazi' | 'delka' | 'hustota'): HTMLElement => { const [lo, hi, step] = MEZE_DOMU[k]; return range((n) => `${NAZVY[k]!}: ${step < 1 ? `${Math.round(n * 100)} %` : n}`, d[k], lo, hi, step, (n) => rozvrhniZnovu(k, () => { d[k] = n; })); };
  const seznam = (label: string, k: 'opevneni' | 'ulice' | 'zastavba' | 'material', items: [string, string][]): HTMLElement => select(label, st[k], items, (id) => rozvrhniZnovu('', () => { st[k] = id; }));
  const zaskrt = (text: string, on: boolean, f: (on: boolean) => void): HTMLElement => { const c = el('input', { type: 'checkbox', checked: on, onchange: () => { f(c.checked); S.draw(); } }); return el('label', { className: 'check' }, c, ` ${text}`); };
  $('layoutBox').replaceChildren(
    el('p', {}, 'Změna postaví město znovu. Ruční stavby vrátí tlačítko Zpět.'),
    seznam('Zástavba', 'zastavba', jmena(rules.houses.styles)), seznam('Materiál domů', 'material', [[SMES, 'podle zástavby'], ...jmena(rules.houses.materials)]),
    seznam('Hradby kolem', 'opevneni', [['', 'žádné'], ...jmena(rules.walls)]), seznam('Povrch ulic', 'ulice', jmena(Object.fromEntries(Object.entries(rules.roads).filter(([, r]) => r.look !== 'mosaic')))),
    slider('ulic'), slider('podlazi'), slider('delka'), slider('hustota'),
    pair(el('button', { type: 'button', onclick: () => rozvrhniZnovu('', () => { d.rezim = 'ulice'; st.seminko = 1 + ((st.seminko || v.seminko) % 999); }) }, 'Jiné město'), el('button', { type: 'button', onclick: () => { zapamatuj(); obec = prazdna(); rucni = true; kresli(); } }, 'Prázdná mapa')),
    zaskrt('Čáry sítě', S.lines.visible, (on) => { S.lines.visible = on; }), zaskrt('Nepravidelné uzly', uzly, (on) => { uzly = on; kresli(); }),
    pair(el('button', { type: 'button', onclick: () => pohled(true) }, 'Shora'), el('button', { type: 'button', onclick: () => pohled(false) }, 'Šikmo')),
    el('strong', {}, 'Zvětšit mapu'), el('p', {}, 'Přidá volnou zemi za okraj. Co už stojí, zůstane na místě.'),
    range((n) => `O kolik dílků: ${n}`, kolik, KOLIK[0], KOLIK[1], KOLIK[2], (n) => { kolik = n; }),
    ...([['k'], ['s', 'j'], ['z', 'v']] as Smer[][]).map((l) => pair(...l.map((s) => el('button', { type: 'button', onclick: () => rozsirMapu(s) }, SMERY[s][0]!.toUpperCase() + SMERY[s].slice(1))))),
    el('a', { href: './sit.html', title: 'Tvar sítě se mění jen v editoru', onclick: (e) => { (e.currentTarget as HTMLAnchorElement).href = `./sit.html#${encodeURIComponent(JSON.stringify({ mrizka: diff(v, VYCHOZI), ...terenZapis() }))}`; } }, 'Otevřít mapu v editoru křivostí'));
  const zmenVodu = (f: () => void, zemi = false): void => { zapamatuj(); teren = { ...teren, jezera: new Map(teren.jezera) }; f(); voda.zmena(teren, model.dno); if (zemi) kresli(); else krajina.obnovVodu(); zapisAdresu(); S.draw(); };
  $('waterBox').replaceChildren(
    select('Kolem mapy', teren.okoli, Object.entries(OKOLI) as [Teren['okoli'], string][], (o) => zmenVodu(() => { teren.okoli = o; }, true)),
    pair(el('button', { type: 'button', title: 'Naplní jezera zase po uloženou hladinu', onclick: () => { krajina.obnovVodu(); S.draw(); menu.refreshStats(); } }, 'Naplnit jezera'), el('button', { type: 'button', title: 'Posune vodu o 20 sekund dopředu', onclick: () => { voda.napred(20); menu.refreshStats(); } }, 'O 20 s dál')),
    el('button', { type: 'button', onclick: () => zmenVodu(() => teren.jezera.clear()) }, 'Vypustit všechna jezera'));
}
/** Všechno v menu podle současného stavu. */
function panely(): void { rozvrh(); menu.refresh(); mapy(); }

function otevri(x: unknown, name: string): void { zapamatuj(); nacti(x); mapaId = ''; kresliZnovu(); panely(); pohled(false); hlas(`Načteno: ${name}`); }
function soubory(): void {
  const dialog = $('dialog') as HTMLDialogElement;
  const jmeno = el('input', { placeholder: 'Název města', ariaLabel: 'Název města' });
  const soubor = el('input', { type: 'file', accept: '.json,application/json', ariaLabel: 'Soubor JSON' });
  soubor.onchange = async () => { const f = soubor.files?.[0]; if (!f) return; try { const x: unknown = JSON.parse(await f.text()); if (typeof x !== 'object' || x === null) throw new Error(); dialog.close(); otevri(x, f.name); } catch { hlas('Soubor není platné město.'); } };
  const nacist = (n: string, s: Ulozene): HTMLElement => el('button', { onclick: () => { dialog.close(); otevri(s, n); } }, 'Načíst');
  dialog.replaceChildren(
    el('h2', {}, 'Uložit a načíst'), el('h3', {}, 'Město'),
    el('div', { className: 'row' }, jmeno, el('button', { onclick: () => { const n = jmeno.value.trim(); if (!n) { hlas('Nejdřív město pojmenuj.'); jmeno.focus(); return; } try { localStorage.setItem(MESTA, JSON.stringify({ ...police(MESTA), [n]: stav() })); } catch { hlas('Nepodařilo se to uložit do prohlížeče.'); return; } hlas(`Uloženo: ${n}`); soubory(); } }, 'Uložit'),
      el('button', { onclick: () => stahni('mesto.json', JSON.stringify(stav(), null, 1)) }, 'Do souboru')),
    ...Object.entries(police<Ulozene>(MESTA)).map(([n, s]) => el('div', { className: 'row' }, el('span', {}, n), nacist(n, s), el('button', { onclick: () => { const p = police<Ulozene>(MESTA); delete p[n]; localStorage.setItem(MESTA, JSON.stringify(p)); soubory(); } }, 'Smazat'))),
    ...Object.entries(police<Ulozene>(SITE)).filter(([, s]) => s.obec).map(([n, s]) => el('div', { className: 'row' }, el('span', {}, `${n} (z editoru)`), nacist(n, s))),
    el('small', {}, 'Rozdělané město drží i adresa stránky, dá se uložit do záložek.'),
    el('h3', {}, 'Ze souboru'), el('div', { className: 'row' }, soubor), el('button', { onclick: () => dialog.close() }, 'Zavřít'));
  if (!dialog.open) dialog.showModal();
}

// ---- Myš a klávesy ----
const platno = S.renderer.domElement;
/** Tažení po trase: hradba a úzká cesta. */
let start = -1;
let tah: number[] = [];
/** Tažení štětcem: domy, dlažba a mazání. */
let stetec = false;
let tahnuto = false;
let naDome = false;
const hotove = new Set<number>();
let pod = -1;
/** Tah začal na jedné drobnosti, tak se dál nemaže. */
let mazaVec = false;
let prave: { x: number; y: number } | null = null;
const naMost = (): boolean => menu.s.tool === 'bridge' && !menu.s.bridgeTower && menu.s.spanKind !== null;
const poTrase = (): boolean => menu.s.tool === 'wall' || menu.layingRoad() || naMost();
const mazat = (e: PointerEvent): boolean => menu.s.tool === 'erase' || e.altKey;
const stopa = (i: number, e: PointerEvent): number[] => (mazat(e) || (menu.s.tool === 'tree' || (menu.s.tool === 'road' && !menu.layingRoad())) ? kolem(i, menu.s.tool === 'erase' || menu.s.tool === 'road' || menu.s.tool === 'tree' ? menu.s.brush : 1) : [i]);
function konec(): void { krajinou.nahoru(); start = -1; tah = []; stetec = false; tahnuto = false; hotove.clear(); pod = -1; odkud = null; mazaVec = false; }
platno.addEventListener('contextmenu', (e) => e.preventDefault());
platno.addEventListener('pointerdown', (e) => {
  if (prochazka) { if (!document.pointerLockElement) zamkniMys(); return; }
  (document.activeElement as HTMLElement | null)?.blur();
  if (e.button === 2) prave = { x: e.clientX, y: e.clientY };
  if (e.button !== 0) return;
  konec();
  const n = KRAJINA[menu.s.tool];
  platno.setPointerCapture(e.pointerId);
  if (n) { nastavKrajinu(); krajinou.dolu(n, e); return; }
  const i = bunka(e);
  if (i < 0) return;
  if (menu.s.tool === 'unit' && !e.altKey) {
    if (prepniTady(i, naMostu())) return;
    const t = mys!;
    const u = figurky.pod(postavy, S.paprsek(e), S.camera.position.distanceTo(new THREE.Vector3(t.bod[0], t.y, t.bod[1])));
    if (u && u !== vedeny()) vyber(u); else posli(t);
    return;
  }
  if (PRESNE.has(menu.s.tool) && !e.altKey) {
    if (menu.s.tool === 'clutter' && !poJedne()) { odkud = mys; presne(e, false, false); return; }
    stetec = menu.s.tool === 'clutter';
    presne(e, true, false);
    return;
  }
  if (poTrase() && !e.altKey) { start = i; tah = [i]; return; }
  if (mazat(e) && smazPresne()) { mazaVec = true; return; }
  naDome = obec.domy.has(i);
  stetec = true;
  pod = i;
  pouzij(stopa(i, e), mazat(e), false);
});
platno.addEventListener('pointermove', (e) => {
  if (prochazka) return;
  const n = KRAJINA[menu.s.tool];
  if (n) { if (e.buttons === 0 || krajinou.tahne) { nastavKrajinu(); krajinou.posun(n, e); } return; }
  if (mazaVec) return;
  if (e.buttons !== 0 && start < 0 && !stetec && !odkud) { pod = -1; schovejNahled(); S.ukaz(g, []); return; }
  const i = bunka(e);
  if (PRESNE.has(menu.s.tool) && !(e.altKey && !odkud)) { const nova = i !== pod; pod = i; if (stetec && !nova) return; presne(e, false, stetec); return; }
  if (e.buttons === 0 && mazat(e) && i >= 0 && menu.s.brush === 1) { const v = mys!.stena >= 0 && obec.domy.has(i) ? null : vecU(osada, obec, bodik(mys!)); if (v) { pod = -1; if (v.co === 'ploty') obtahniHrany([[i, v.k]], true); else S.ukaz(g, [i], false); return; } }
  if (i === pod) return;
  pod = i;
  if (start >= 0) {
    if (naMost()) { if (i >= 0) { tah = [start, i]; const p = naplanujMost(osada, obec, menu.s.spanKind!, start, i, menu.s.spanEnd); S.ukaz(g, p.bunky, p.most !== null, p.most ? Math.max(p.most.v.ha, p.most.v.hb) : undefined); } return; }
    if (i >= 0) tah = trasa(start, i); S.ukaz(g, tah); return;
  }
  if (stetec) { const { tool } = menu.s; if (i >= 0 && (mazat(e) || tool === 'house' || tool === 'road' || tool === 'tree' || tool === 'rock')) pouzij(stopa(i, e), mazat(e), true); return; }
  if (i < 0) S.ukaz(g, []); else S.ukaz(g, ...nanecisto(i));
});
platno.addEventListener('pointerleave', () => { pod = -1; schovejNahled(); if (start < 0) S.ukaz(g, []); });
platno.addEventListener('pointercancel', konec);
addEventListener('pointerup', (e) => {
  if (e.button === 2 && prave) {
    // Kliknutí pravým tlačítkem pošle dělníka, tažení jen posouvá mapu.
    const klik = Math.hypot(e.clientX - prave.x, e.clientY - prave.y) < 5;
    prave = null;
    const t = klik && !prochazka && postavy.lide.length > 0 ? trefa(e) : null;
    if (t) posli(t);
  }
  if (e.button !== 0 || prochazka) return;
  const list = tah;
  const polozit = start >= 0;
  const [od, t] = [odkud, mys];
  konec();
  if (od && t) { pustVybaveni(od, t); S.ukaz(g, []); return; }
  if (polozit) poloz(list.length === 2 && list[0] === list[1] ? [list[0]!] : list, e.altKey);
});
const drzene = new Set<string>();
addEventListener('keydown', (e) => {
  if (!menu || !Menu.listens(e)) return;
  drzene.add(e.code);
  if (prochazka) { if (e.code === 'Space') e.preventDefault(); if (!e.repeat) klavesaChodce(e); return; }
  if (POHYB[e.code] && !jede) { jede = true; minuly = performance.now(); requestAnimationFrame(jed); }
  if (e.repeat || menu.key(e)) return;
  if (e.code === 'Escape') { konec(); S.ukaz(g, []); }
});
addEventListener('keyup', (e) => drzene.delete(e.code));
addEventListener('blur', () => drzene.clear());
/** Klávesy kamery jako v klasické hře: posun vpravo, posun dolů, otočení, náklon. */
const POHYB: Record<string, [number, number, number, number]> = { KeyW: [0, -1, 0, 0], ArrowUp: [0, -1, 0, 0], KeyS: [0, 1, 0, 0], ArrowDown: [0, 1, 0, 0], KeyA: [-1, 0, 0, 0], ArrowLeft: [-1, 0, 0, 0], KeyD: [1, 0, 0, 0], ArrowRight: [1, 0, 0, 0], KeyQ: [0, 0, 1, 0], KeyE: [0, 0, -1, 0], PageUp: [0, 0, 0, -1], PageDown: [0, 0, 0, 1] };
let minuly = 0;
let jede = false;
function jed(t: number): void {
  const l = [...drzene].flatMap((k) => (POHYB[k] ? [POHYB[k]] : []));
  if (l.length === 0) { jede = false; return; }
  const dt = Math.min(0.1, Math.max(0, t - minuly) / 1000);
  minuly = t;
  const [x, z, o, n] = [0, 1, 2, 3].map((k) => l.reduce((a, b) => a + b[k]!, 0) * dt) as [number, number, number, number];
  S.posun(x * 0.7, z * 0.7, o * 1.8, n);
  requestAnimationFrame(jed);
}

let menu!: Menu;
loadRules().then((r) => {
  rules = r;
  let x: unknown = {};
  try { x = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}'); } catch { /* Poškozená adresa: začne se od výchozího. */ }
  nacti(x);
  menu = new Menu(host, 'house');
  menu.s.houseStyle = st.zastavba;
  menu.s.bridgeSize = 1;
  $('layout').hidden = false;
  $('water').append(el('div', { id: 'waterBox', className: 'sidebox waterbox' }));
  panely(); menu.showHint(nadpisMapy); kresliZnovu(); pohled(false);
  // Pro zkoušení z konzole prohlížeče.
  Object.assign(window, { mesto: { voda, menu, kroky, get postavy() { return postavy; }, get chodec() { return prochazka?.chodec ?? null; }, chod: choditPo, get krajina() { return krajina; }, get teren() { return teren; }, camera: S.camera, orbit: S.orbit, bunka, stred, model, kresli, get sit() { return g; }, get osada() { return osada; }, get obec() { return obec; }, get stavby() { return st; } } });
}, (e: unknown) => { document.body.append(el('div', { className: 'panel error' }, `Pravidla hry se nepodařilo načíst.\n\n${String(e)}`)); });
