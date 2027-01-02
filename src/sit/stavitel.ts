/**
 * Stavění města na křivé síti (mesto.html): domy, cesty a hradby podle pravidel hry. Tvar sítě se dělá v editoru křivostí a tady se
 * nemění, terén a voda ano. Lištu, nástroje a panely má společné s klasickou hrou (src/ui/menu.ts); co síť ještě neumí, říká dostupnost.ts.
 */
import { unitTiles } from '../sim/houses';
import { FROZEN } from '../sim/world';
import { houseModel } from '../render/houseModel';
import { MeshBuilder } from '../render/meshBuilder';
import { chosenBuilding } from '../ui/library';
import { kamSablona, polozSablonu } from './sablony';
import { SMASHED } from '../sim/army/siege';
import * as THREE from 'three';
import { Daylight } from '../render/daylight';
import { FireView } from '../render/fireView';
import { SOIL_SURFACE } from '../render/groundLook';
import { zapni } from '../render/krivka';
import { Surface } from '../render/meshBuilder';
import { Rain } from '../render/rain';
import { ALREADY_CUT, arborVine, FROM_TOP, openingWide } from '../sim/houses';
import { INNER_AUTO } from '../sim/innerWalk';
import type { Rules, SoilRule, WallRule } from '../sim/rules';
import { gateSize, hasWalk, type Merlon, riseOf, towerHeight } from '../sim/walls';
import type { BuildSpec, Climate } from '../sim/world';
import { validateSoils, validateWalls } from '../sim/rules';
import { tune, tuneCare, tuningOf, type UnitTuning } from '../sim/army/tuning';
import { UnitLabel } from '../ui/unitStats';
import { loadRules } from '../storage';
import { el } from '../ui/dom';
import { type FilesHost, readFile } from '../ui/filesDialog';
import { select } from '../ui/fields';
import { landscapeOf } from '../sim/landscape';
import { check } from '../ui/fields';
import { Gauges } from '../ui/gauges';
import { type LandHost, openLandDialog } from '../ui/landDialog';
import { MAP_SIDES, mapFields, townFields, waterFields } from '../ui/sidebox';
import { krajinaNaSit, type NovaSit, porost, stojici, velikostSite } from './novaKrajina';
import { StepHistory } from '../ui/history';
import { StructureMenu } from '../ui/structureMenu';
import { Menu, type MenuHost, SHAPERS } from '../ui/menu';
import { buildPage } from '../ui/page';
import type { ToolId } from '../ui/tools';
import { chybi } from './dostupnost';
import { Brehy } from './brehy';
import { rozvrhni, upravDomy, VYCHOZI_DOMY, type VolbyDomu } from './domy';
import { type Mrizka, uprav, VYCHOZI, vytvor, type Volby } from './generator';
import { nahrad, postavHradbu, type Prani, prepni, prohod, smazHradbu, uklid, vrsekOd } from './hradby';
import { bodBunky, Krajina, kopieTerenu, nactiTeren, nevhodne, OKOLI, pocasiOhne, snezi, stredBunky, type Teren, zapisTeren, zlomky, type ZapisTerenu } from './krajina';
import { type Fire, type FireState, GROUND } from '../sim/fire';
import { MAPY } from './mapy';
import { pozar, shor } from './pozar';
import { mestoPozaru, terenPozaru } from './ukazkaPozaru';
import { terenVojska, vojskoPlanu } from './ukazkaVojska';
import { type Hostitel, type NastrojKrajiny, NastrojeKrajiny } from './nastrojeKrajiny';
import { trimEdges } from '../render/trims';
import { naSit, ObecModel } from './obecModel';
import { opevni } from './opevneni';
import { kopieObce, type Obec, Osada, prazdna, SMES, zapis } from './osada';
import { mostovka, mostNad } from './vrstvy';
import { naplanujMost, padaciDil, postavMost, prepniMost, radaMostu, vezNaMost, zamkyMostu } from './mosty';
import { drobnostU, smazDrobnost, type Bodik, blokProc, dlazby, dvere, dvereProc, nahledVeci, loubiNa, osadLoubi, smiStany, stanNa, tabor, popinavka, popinavkaProc, zasej, polozPlot, polozVec, propustek, skala, smazBunku, smazVec, smiPole, uklidVybaveni, vecU, volneHrany, vybav, vyrizni, zasad, zasypana, type Zed } from './pokladani';
import { postavTerce, type Terc, type Terce } from './terce';
import { type Clovek, type Kam, Postavy, type ZapisLidi } from './postavy';
import { unitPanel } from '../ui/units';
import { Marquee, TroopBar } from '../ui/troops';
import { attacks, choose, embarks, guarded, mates, panelHeld, panelKey, many, Taps } from '../ui/unitClick';
import { PostavyModel } from './postavyModel';
import { ctiRozsireni, KOLIK, pisRozsireni, rozsir, type Smer } from './rozsireni';
import { bunkaVody, posun, Prochazka } from './prochazka';
import { SPOTS } from '../sim/homes';
import { EYE } from '../render/walker';
import { walkbar } from '../ui/walkbar';
import { $, diff, police, stahni } from './prvky';
import { ghostGeometry } from '../render/clutterView';
import { dressFields } from '../sim/fieldItems';
import { CROP, laying } from '../ui/clutterCatalog';
import { CAMPS } from '../sim/camp';
import { isWicket } from '../sim/clutter';
import { barvaZeme, type Dlazba, rovny, scena, set, type Trefa } from './scena';
import type { Bod } from './sit';
import { bunkyVObdelniku, cestaUzlu, sousedniUzly, rozsirTeren, UKAZKY_TERENU, vystred, uzlyKolem } from './tvarovani';
import { caryTvaru, obdelnik, orizni, prikop, samoKoryto, terasy, type Tvar, type Vytvarovano, vypln } from './velkeTvary';
import { VodaScena } from './vodaScena';
import { type Vec, Vyber } from './vyber';
import { LEVEL_H } from '../sim/constants';
import { sealingSoil } from '../sim/shaping';
import { toolInfo } from '../ui/tools';

buildPage('main');
// Stavby hry ohýbá grafická karta; plocha a čáry sítě (materiály s ROVNE) už na svém místě jsou.
zapni();

/** Nástroje menu, které mění krajinu, a jejich protějšky na síti. */
const KRAJINA: Partial<Record<ToolId, NastrojKrajiny>> = { raise: 'zvednout', lower: 'snizit', level: 'srovnat', smooth: 'vyhladit', hill: 'kopec', massif: 'hory', gully: 'koryto', soil: 'povrch', lake: 'jezero', source: 'pramen', drain: 'vysusit' };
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
interface Ulozene { /** Kdy se uložilo do prohlížeče. */ ulozeno?: number; mrizka?: Partial<Volby>; domy?: Partial<VolbyDomu>; stavby?: Partial<Stavby>; obec?: unknown; teren?: ZapisTerenu; lide?: ZapisLidi; /** Rozehraný požár a spáleniště. */ ohen?: FireState; /** Povrchy a druhy hradeb upravené v editoru. */ pravidla?: Vlastni }
interface Vlastni { soils?: Record<string, SoilRule>; walls?: Record<string, WallRule>; /** Jen co hráč změnil na postavách. */ units?: UnitTuning }
interface Krok { g: Mrizka; obec: Obec; rucni: boolean; v: Volby; d: VolbyDomu; st: Stavby; teren: Teren; mapa: string; lide: ReturnType<Postavy['kopie']>; rules: Rules; ohen: FireState | null }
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
/** Pravidla ze souborů a pravidla téhle mapy, ve kterých mohou být jiné povrchy a druhy hradeb. */
let zaklad: Rules;
let rules: Rules;
let obec: Obec = prazdna();
/** Město změněné ručně se ukládá celé, jinak ho určuje rozvržení. */
let rucni = false;
const kroky = new StepHistory<Krok>((k) => vrat(k), () => menu?.showHistory(kroky), () => 60);
let uzly = false;

const stav = (): Ulozene => ({ mrizka: diff(v, VYCHOZI), domy: diff(d, VYCHOZI_DOMY), stavby: Object.fromEntries(Object.entries(st).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(VYCHOZI_STAVBY[k as keyof Stavby]))), ...(rucni ? { obec: zapis(obec) } : {}), ...(postavy.lide.length > 0 ? { lide: postavy.zapis() } : {}), ...terenZapis(), ...ohenZapis(), ...pravidlaZapis() });
/** Všechno i s městem; rozvržení by po změně terénu nebo pravidel mohlo vyjít jinak. */
const cele = (): Ulozene => ({ ...stav(), obec: zapis(obec) });
const ohenZapis = (): { ohen?: FireState } => { const x = krajina.ohen?.save(); return x ? { ohen: x } : {}; };
const pravidlaZapis = (): { pravidla?: Vlastni } => { const units = tuningOf(zaklad.units, rules.units, [zaklad.combat, rules.combat]); const p: Vlastni = { ...diff({ soils: rules.soils, walls: rules.walls }, { soils: zaklad.soils, walls: zaklad.walls }), ...(Object.keys(units).length > 0 ? { units } : {}) }; return Object.keys(p).length > 0 ? { pravidla: p } : {}; };
const sVlastnimi = (p: Vlastni | undefined): Rules => ({ ...zaklad, units: tune(zaklad.units, p?.units), combat: tuneCare(zaklad.combat, p?.units), ...(p?.soils && validateSoils(p.soils).length === 0 ? { soils: p.soils } : {}), ...(p?.walls && validateWalls(p.walls).length === 0 ? { walls: p.walls } : {}) });
const terenZapis = (): { teren?: ZapisTerenu } => { const t = zapisTeren(teren); return Object.keys(t).length > 0 ? { teren: t } : {}; };
/** Vezme z uložených voleb jen to, co má správný typ. */
function dopln<T extends object>(z: T, x: unknown): T {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(z).map(([k, y]) => [k, typeof y === 'object' ? dopln(y as object, o[k]) : typeof o[k] === typeof y && (typeof y !== 'number' || Number.isFinite(o[k])) ? o[k] : y])) as T;
}
function nacti(x: unknown): void {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Ulozene;
  rules = sVlastnimi(o.pravidla);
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
  nastavOhen(typeof o.ohen === 'object' ? o.ohen : null);
}
/** Pravidla hry potřebují výšky uzlů; rovina se počítá rychleji bez nich. */
function vysky(): void { osada.vysky = teren.urovne.some((n) => n !== 0) ? teren.urovne : null; }
/** Pravidla a voda pro síť g. */
function naMape(t: Teren): void {
  teren = t;
  krajina = new Krajina(g, rules, teren);
  novaOsada();
  krajina.obnovVodu();
  voda.nova(krajina);
}
/** Požár vznikne, až když je potřeba. Co shoří, z města hned zmizí, ale překreslí se až po výpočtu. */
function ohen(): Fire {
  if (!krajina.ohen) {
    krajina.ohen = pozar({ get osada() { return osada; }, get obec() { return obec; }, get krajina() { return krajina; } }, (bunky) => {
      const o = kopieObce(obec);
      const zpravy = shor(osada, o, bunky);
      if (bunky.some((c) => c.layer !== GROUND) || JSON.stringify([o.pole.size, o.veci.size, o.ploty.size, o.cesty.size]) !== JSON.stringify([obec.pole.size, obec.veci.size, obec.ploty.size, obec.cesty.size])) { obec = o; rucni = true; shorelo = true; }
      if (zpravy.length > 0) hlas(zpravy[0]!);
    });
    krajina.ohen.presoak(snezi(teren) ? 0 : teren.dest);
  }
  return krajina.ohen;
}
let shorelo = false;
function nastavOhen(x: FireState | null | undefined): void { if (x) ohen().load(x); else krajina.ohen?.load(null); }
/** Pravidla nad sítí; voda zůstane, jaká je. */
function novaOsada(): void {
  osada = new Osada(g, rules);
  osada.voda = krajina;
  brehy = new Brehy(osada);
  // Vytěžený strom změní město, proto se od té chvíle ukládá celé.
  const puvodni = postavy as Postavy | undefined;
  postavy = new Postavy(osada, () => obec, (t) => hlas(t), (vid) => { rucni = true; if (vid) kresli(); else zapisAdresu(); }, (b) => { ohen().ignite(b); });
  if (puvodni) postavy.navaz(puvodni);
  vysky();
  okoliUzlu = null;
}
/** Nová sada povrchů nebo druhů hradeb z editoru v menu. Co přišlo o svůj druh, dostane první v seznamu. */
function zmenPravidla(zmena: Pick<Partial<Rules>, 'soils' | 'walls'>): void {
  zapamatuj('pravidla');
  const [lide, vzory] = [postavy, osada.vzory];
  rules = { ...rules, ...structuredClone(zmena) };
  krajina.rules = rules;
  const [puda, zed] = [Object.keys(rules.soils)[0]!, Object.keys(rules.walls)[0]!];
  teren = { ...teren, pudy: new Map([...teren.pudy].filter(([, id]) => rules.soils[id] && id !== puda)) };
  novaOsada();
  osada.vzory = vzory;
  obec = kopieObce(obec);
  for (const [b, f] of obec.hradby) if (!rules.walls[f.s.kind]) nahrad(obec, b, { kind: zed });
  if (!rules.walls[st.hradba.kind]) st.hradba.kind = zed;
  if (st.opevneni && !rules.walls[st.opevneni]) st.opevneni = zed;
  rucni = true;
  postavy.prevezmi(lide);
  model.prekresli();
  kresli();
}
/** Upravené vlastnosti postav. Na město vliv nemají, takže se nic nepřestavuje a postavy jdou dál. */
function nastavJednotky(units: Rules['units'], combat: Rules['combat']): void {
  postavy.vojsko.refit(() => { rules = { ...rules, units, combat }; osada.rules = osada.svet.rules = krajina.rules = rules; });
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
const figurky = new PostavyModel(() => rules.combat.sides);
S.scene.add(figurky.group);
let prochazka: Prochazka | null = null;
/** Slunce, noc, mraky a sníh; síť je o něco jasnější než klasická mapa. */
const den = new Daylight(S.sun, S.hemi, { sun: 2.4, ambient: 2.1, sky: '#ffffff', ground: '#b8ac8a', backdrop: '#bfe0ec' });
S.scene.add(den.view.group);
const dest = new Rain();
S.scene.add(dest.lines);
/** Plameny, kouř a jiskry; kreslí je stejný kód jako na rovné mapě. */
const plameny = new FireView({ spot: (b, u, w) => bodBunky(g, b, u, w), ground: (x, z) => krajina.vyskaMista(x, z), place: (x, z) => [x, z] });
S.scene.add(plameny.group);
const model = new ObecModel({ snow: den.snow, lamps: den.lamps, drawn: S.kresba });
/** Hranoly místo staveb, do kterých se trefuje myš. */
const terce = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
S.scene.add(model.group);
/** Průsvitný náhled věci, která se má položit. */
const nahled = new THREE.Mesh(new THREE.BufferGeometry(), rovny(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false })));
nahled.visible = false;
nahled.frustumCulled = false;
S.scene.add(nahled);
const voda = new VodaScena(S, den.beam);
// Levé tlačítko patří nástrojům, stejně jako v klasické hře.
S.orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
S.orbit.screenSpacePanning = false;
const pohled = (shora: boolean): void => S.pohled(g, shora);
/** Vršek hradby nad její patou. */
function vyska(i: number): number {
  const { s } = obec.hradby.get(i)!;
  const rule = rules.walls[s.kind]!;
  const roste = s.level === undefined ? 0 : Math.max(0, s.level - Math.max(...g.quads[i]!.map((p) => teren.urovne[p]! * LEVEL_H)));
  return s.type === 'tower' ? towerHeight(rule, s.size) + 0.3 : s.type === 'gate' ? gateSize(rule, s).top + 0.2 : riseOf(rule, s.high) + roste + 0.2;
}
/** Co je pod myší místo staveb; terc() řekne, do kterého hranolu trojúhelník patří. */
let cile: Terce = { pos: [], terce: [], kdo: [], strana: [] };
const terc = (stena: number): Terc | null => cile.terce[cile.kdo[stena] ?? -1] ?? null;
const zakladDomu = new Map<number, number>();
function naTerce(): void {
  cile = postavTerce(osada, obec, teren, vyska);
  zakladDomu.clear();
  for (const c of cile.terce) if (c.k >= 0) zakladDomu.set(c.b, c.zaklad);
  set(terce, cile.pos);
}
let dlazba: Map<number, Dlazba> = new Map();
let dlazbaKlic = '';
/** Kresba země jako v klasické hře: podle půdy, strmý trávník je skála. */
function povrch(i: number): number {
  if (i < 0) return teren.okoli === 'more' ? Surface.Sand : Surface.Rock;
  const id = teren.pudy.get(i);
  if (id && rules.soils[id]?.color) return SOIL_SURFACE[id] ?? Surface.Plain;
  return krajina.prevyseni(i) <= 2 && Math.min(...g.quads[i]!.map((p) => teren.urovne[p]!)) < 9 ? Surface.Grass : Surface.Rock;
}
const UHEL = new THREE.Color('#211d1b');
let spaleno = -1;
function zem(): void {
  const klic = obec.nabrezi.size === 0 ? '' : `${g.quads.length}${[...obec.nabrezi]}|${[...obec.hradby.keys()]}|${[...obec.domy.keys()]}|${[...obec.veci]}|${[...obec.skaly.keys()]}|${teren.urovne}`;
  if (klic !== dlazbaKlic) { dlazbaKlic = klic; dlazba = dlazby(osada, obec); }
  const { ohen: pozary } = krajina;
  spaleno = pozary?.scorchRev ?? -1;
  S.sit(g, (i) => { const c = barvaZeme(rules, teren, g, i); const s = pozary?.scorch[i] ?? 0; return s > 0 ? c.lerp(UHEL, 0.88 * Math.min(1, s * 1.2)) : c; }, uzly, teren, dlazba, povrch);
  voda.znacky();
}
function kresli(): void {
  tvarKlic = '';
  vysky();
  osada.svet.climate = pocasi();
  osada.svet.stock = osada.sklad(obec);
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
/** Zápis chvíli počká na další změnu. Tekoucí voda a oheň ale mění město pořád, a tak se nejpozději po dvou vteřinách zapíše i uprostřed. */
let adresaDo = 0;
function zapisAdresu(): void {
  const t = performance.now();
  if (adresa) clearTimeout(adresa); else adresaDo = t + 2000;
  adresa = window.setTimeout(zapisHned, Math.max(0, Math.min(200, adresaDo - t)));
}
addEventListener('pagehide', () => { if (adresa) zapisHned(); });
/** Nakreslí jiné město nebo mapu a naplní jezera, i ta, která drží hradba. */
function kresliZnovu(): void { kresli(); krajina.obnovVodu(); S.draw(); }
const ted = (): Krok => ({ g, obec: kopieObce(obec), rucni, v: { ...v }, d: { ...d }, st: structuredClone(st), teren: kopieTerenu(teren), mapa: mapaId, lide: postavy.kopie(), rules, ohen: krajina.ohen?.save() ?? null });
/** Tah jedním posuvníkem je jeden krok; key pozná, že je to pořád týž. */
let tahKey = '';
function zapamatuj(key = ''): void { if (key && key === tahKey && document.querySelector('input[type="range"]:active')) return; tahKey = key; kroky.add(ted()); }
addEventListener('pointerup', () => { tahKey = ''; });
/** Jiná mapa: město se na ní rozvrhne znovu. */
function novaMapa(nova: Partial<Volby>, t: (g: Mrizka) => Teren, mesto?: () => { obec: Obec; hori: number[] }): void {
  zapamatuj();
  v = uprav(nova);
  g = vytvor(v);
  naMape(t(g));
  const hotove = mesto?.();
  rucni = hotove !== undefined;
  obec = hotove?.obec ?? rozvrzeni();
  kresliZnovu();
  for (const b of hotove?.hori ?? []) ohen().ignite(b);
  panely(); pohled(false);
}
let kolik = 6;
/** Zvětší mapu; město, terén i lidé zůstanou, kde jsou. */
function rozsirMapu(smer: Smer): void {
  const nova = rozsir(g, v, smer, kolik);
  if (!nova) { hlas('Mapa už je tak velká, že by se s ní špatně pracovalo.'); return; }
  zapamatuj();
  choditPo(false);
  const [stara, lide, vzory, pridano] = [g, postavy, osada.vzory, nova.quads.length - g.quads.length];
  v = { ...v, rozsireni: pisRozsireni([...ctiRozsireni(v.rozsireni), [smer, kolik]]) };
  g = nova;
  // Rozvržení by na větší síti vyšlo jinak, proto se od teď ukládá město, jaké je.
  rucni = true;
  const horelo = krajina.ohen?.save();
  naMape(rozsirTeren(stara, teren, g));
  nastavOhen(horelo);
  osada.vzory = vzory;
  postavy.prevezmi(lide);
  mapaId = '';
  kresliZnovu(); panely();
  hlas(`Mapa je větší o ${pridano} buněk.`);
}
/** Změní rozvržení a postaví podle něj město znovu; ruční úpravy zahodí, ale krok zpět je vrátí. */
function rozvrhniZnovu(key: string, zmena: () => void): void { zapamatuj(key); zmena(); rucni = false; obec = rozvrzeni(); kresli(); }
/** Vrátí krok a odevzdá stav před tím, aby šel zase zopakovat. */
function vrat(k: Krok): Krok {
  const nyni = ted();
  // Čas mezitím běžel dál a dělníci něco natěžili; to se nevrací.
  if (teren.plyne && k.teren.plyne) k.teren.cas = teren.cas;
  if (k.g === g) k.obec.natezeno = { ...obec.natezeno };
  const jinaPravidla = k.rules.soils !== rules.soils || k.rules.walls !== rules.walls;
  if (k.rules.units !== rules.units) nastavJednotky(k.rules.units, k.rules.combat);
  rules = k.rules;
  const jina = JSON.stringify(k.v) !== JSON.stringify(v);
  const jinaZem = jina || JSON.stringify(zapisTeren(k.teren)) !== JSON.stringify(zapisTeren(teren));
  if (jina) { choditPo(false); v = k.v; g = k.g; naMape(k.teren); } else if (jinaPravidla) { teren = k.teren; krajina.rules = rules; const { vzory } = osada; novaOsada(); osada.vzory = vzory; model.prekresli(); } else if (jinaZem) teren = k.teren;
  ({ obec, rucni, d, st, mapa: mapaId } = k);
  vysky();
  // Kdo na mapě byl i předtím, zůstane, kam mezitím došel.
  postavy.vrat(k.lide, jina || jinaPravidla);
  nastavOhen(k.ohen);
  if (jinaZem) kresliZnovu(); else kresli();
  panely();
  return nyni;
}
function hlas(text: string): void { if (text) menu.toast(text); }
/** Provede změnu; vrátí-li důvod, proč nejde, nic se nestane. */
function zmen(f: (o: Obec) => string | null, hned = true, key = ''): boolean {
  const o = kopieObce(obec);
  // Platí se jen za to, co hráč staví sám.
  osada.zdarma = menu.s.free;
  let proc: string | null;
  try { proc = f(o); } finally { osada.zdarma = true; }
  if (proc !== null) { hlas(proc); return false; }
  const mostu = uklid(osada, o);
  // Tažení štětcem je jeden krok.
  if (!tahnuto) zapamatuj(key);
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
/** Kolik pošlapání už je na mapě nakreslených. */
let videno = 0;
let zapsaniLide = '[]';
let panelLidi = '';
setInterval(() => {
  if (!menu || document.hidden || voda.rychlost === 0 || start >= 0 || stetec || krajinou.tahne) return;
  const nove = brehy.obejdi(obec);
  const s = ++obchuzka % 10 === 0 ? brehy.rybniky(nove ?? obec) ?? nove : nove;
  if (s) { obec = s; prochazka?.zmena(); }
  // V domě se lidé střídají na střeše a v lodžii, i když se jinak nic nehýbe.
  if (postavy.lide.some((u) => u.doma)) S.draw();
  const lide = JSON.stringify([postavy.zapis(), obec.natezeno]);
  // Kdo budovu drží a kolik má kdo životů, se v panelu mění samo.
  const kdo = menu.s.tool === 'unit' || menu.s.tool === 'inspect' ? `${panelKey(postavy.vojsko, menu.s.tool === 'unit' ? vedeni() : postavy.lide, postavy.lide.length)};${postavy.lide.map((u) => `${u.doma?.b ?? ''}/${u.up && u.cesta.length === 0 ? u.b : ''}`).join()}` : '';
  if (kdo !== panelLidi && !panelHeld()) { panelLidi = kdo; if (kdo) menu.refreshOptions(); S.draw(); }
  osada.svet.stock = osada.sklad(obec);
  if (lide !== zapsaniLide) { zapsaniLide = lide; zapisAdresu(); }
  if ((krajina.ohen?.burning ?? 0) > 0) zapisAdresu();
  const slapano = postavy.poslapano !== videno;
  videno = postavy.poslapano;
  if (slapano) menu.refreshStats();
  if (s || slapano || model.vodaSeHnula()) { model.ukaz(osada, obec); voda.zmena(teren, model.dno); zapisAdresu(); S.draw(); }
}, 500);
S.pred.push((t) => { model.pocasi = { dest: teren?.dest ?? 0, jede: voda.rychlost > 0 }; if (model.snimek(S.camera, S.renderer.domElement.clientHeight, t)) S.draw(); });
S.pred.push(() => {
  if (shorelo && menu) { shorelo = false; kresli(); } else if (krajina?.ohen && krajina.ohen.scorchRev !== spaleno) { zem(); S.draw(); }
});
/** Čas posledního snímku; když se dlouho nekreslilo, nic se nedohání. */
let snimek = 0;
S.pred.push((t) => {
  if (!menu) return;
  const dt = Math.min(0.1, Math.max(0, (t - snimek) / 1000));
  snimek = t;
  const byl = postavy.lide.map((u) => u.doma?.spot ?? 'v').join();
  postavy.dest = teren && !snezi(teren) ? teren.dest : 0;
  const jde = voda.rychlost > 0 && postavy.krok(dt * voda.rychlost);
  if (menu.s.tool === 'unit' && byl !== postavy.lide.map((u) => u.doma?.spot ?? 'v').join()) menu.refreshOptions();
  figurky.znaky = menu.s.unitMarks;
  figurky.vybrani = new Set(menu.s.tool === 'unit' && menu.s.unitMode === 'lead' && !prochazka ? vedeni().map((u) => u.id) : []);
  if (figurky.ukaz(postavy, dt, t / 1000, S.camera) || jde) S.draw();
  if (prochazka) { chod(dt); S.draw(); }
});

// ---- Postavy ----
let vedeniId: number[] = [];
/** Kdo poslouchá příkazy: vybraní, jinak první na mapě. */
const vedeni = (): Clovek[] => { const l = postavy.lide.filter((u) => vedeniId.includes(u.id)); return l.length > 0 ? l : postavy.lide.slice(0, 1); };
function vyberLidi(ids: number[]): void { vedeniId = ids; menu.refreshOptions(); pluky.refresh(); S.draw(); }
const ramecek = new Marquee();
const kliky = new Taps();
/** Lišta pluků vznikne spolu s menu. */
let pluky!: TroopBar<Clovek>;
const listaPluku = (): TroopBar<Clovek> => new TroopBar<Clovek>({
  army: () => postavy.vojsko, people: () => postavy.lide, units: () => rules.units, sides: () => rules.combat.sides, s: () => menu.s,
  chosen: () => vedeni().map((u) => u.id), again: () => { menu.refreshOptions(); S.draw(); },
  pick: (ids) => { menu.s.unitMode = 'lead'; vedeniId = ids; if (menu.s.tool === 'unit') menu.refreshOptions(); else menu.setTool('unit'); S.draw(); },
  order: (ids, o) => { postavy.rozkaz(ids, o, zaplatVystroj); zapisAdresu(); S.draw(); },
  rings: (ids) => { figurky.strely.rings.show(ids.length > 0 ? postavy.vojsko.outline(ids) : []); S.draw(); },
  look: (ids) => {
    const l = postavy.lide.filter((u) => ids.includes(u.id));
    if (l.length === 0) return;
    const o = S.orbit.target;
    const kam = new THREE.Vector3(l.reduce((n, u) => n + u.misto[0], 0) / l.length - o.x, 0, l.reduce((n, u) => n + u.misto[2], 0) / l.length - o.z);
    o.add(kam); S.camera.position.add(kam); S.orbit.update(); S.draw();
  },
});
/** Kde na obrazovce je kdo vidět. */
function naObrazovce(): { u: Clovek; x: number; y: number }[] {
  const r = S.renderer.domElement.getBoundingClientRect();
  return postavy.lide.flatMap((u) => {
    if (postavy.vojsko.brawls(u) || (u.doma && postavy.naMiste(u) === null)) return [];
    const p = new THREE.Vector3(u.misto[0], u.misto[1] + 0.2, u.misto[2]).project(S.camera);
    return p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 ? [] : [{ u, x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }];
  });
}
/** Kam klik míří; dovnitr = na dům, ve kterém se tu nedá stát venku. */
function kam(t: Trefa): Kam & { dovnitr?: boolean } | null {
  const b = t.bunka;
  if (b < 0) return null;
  const naPalube = terc(t.stena)?.most === true;
  const misto = naPalube ? null : postavy.kamV(b, t.bod, t.y);
  if (misto) return misto;
  const f = obec.hradby.get(b)?.s;
  // Průjezdem na nádvoří se dá projít po zemi, kliknutí na patro nebo střechu znamená dovnitř.
  if (obec.domy.has(b) && !naPalube) return { b, patro: 0, ...(postavy.schudna(b) && terc(t.stena)?.k === 0 ? {} : { dovnitr: true }) };
  // Na bránu a horní most se dá vyjít, nebo pod nimi projít; rozhodne, kam míří myš.
  if (f && hasWalk(f)) return { b, patro: (f.type !== 'gate' && f.type !== 'bridge') || !f.open || t.y > Math.max(...g.quads[b]!.map((p) => teren.urovne[p]! * LEVEL_H)) + 0.3 ? 1 : 0 };
  return { b, patro: mostNad(obec, b) && naPalube ? 1 : 0 };
}
/** Pošle vybrané postavy tam, kam se kliklo. */
function posli(k: ReturnType<typeof kam>, celem: number | null = null): void {
  if (!k) return;
  const lide = vedeni();
  if (lide.length === 0) { hlas('Na mapě zatím nikdo není. Přepni na Rozmístit a postav první postavu.'); return; }
  const tezi = lide.some((u) => postavy.tezi(u));
  const surovina = k.patro === 0 && !k.dovnitr && !mostNad(obec, k.b) && postavy.surovina(k.b) !== null;
  const { unitCharge: najezd } = menu.s;
  if (najezd) { menu.s.unitCharge = false; menu.refreshOptions(); pluky.refresh(); }
  if (najezd) { postavy.pochod(lide.map((u) => u.id), k, null, false, true); S.draw(); return; }
  if (lide.some((u) => postavy.vojsko.engine(u) || postavy.vojsko.ship(u) || postavy.vojsko.aboard(u)) || (!k.dovnitr && k.spot === undefined && !surovina && (lide.length > 1 || lide.some((u) => postavy.vojsko.fights(u))))) postavy.pochod(lide.map((u) => u.id), k, celem);
  else for (const u of lide) {
    if (k.dovnitr || k.spot !== undefined) postavy.vejit(u, k.b, k.spot);
    // Těžit jdou jen dělníci; vojáci ve skupině s nimi se postaví vedle.
    else if (surovina && (postavy.tezi(u) || !tezi)) postavy.tezit(u, k.b);
    else postavy.jit(u, k.b, k.patro);
  }
  S.draw();
}
/** Postaví novou postavu přímo na místo pod myší. */
function rozmisti(k: ReturnType<typeof kam>): void {
  if (!k) return;
  if (k.dovnitr) { hlas('Na šikmou střechu ani na zeď se postavit nedá. Zkus balkon, lodžii, arkádu nebo plochou střechu.'); return; }
  const krok = ted();
  const { unitKind, unitSide, unitRank, unitSquad } = menu.s;
  const jeden = unitSquad && (rules.units[unitKind]?.ranks || rules.units[unitKind]?.engine) ? null : postavy.postav(unitKind, k, unitSide, unitRank);
  const novi = jeden ? [jeden] : unitSquad ? postavy.postavOddil(unitKind, k, unitSide, unitRank) : [];
  if (novi.length === 0) return;
  kroky.add(krok);
  vyberLidi(novi.map((u) => u.id));
}
/** Rozdělaný rozkaz k pochodu: kam se kliklo a kam se po tažení má oddíl dívat. */
let rozkaz: { k: Kam & { dovnitr?: boolean }; x: number; y: number; celem: number | null } | null = null;
/** Tažením se otáčí čelo oddílu a na zemi se ukazuje, kde bude kdo stát. */
function natacej(e: PointerEvent): void {
  const r = rozkaz!;
  if (r.celem === null && Math.hypot(e.clientX - r.x, e.clientY - r.y) < 10) return;
  bunka(e);
  if (!mys) return;
  const [x, z] = stredBunky(g, r.k.b);
  if (Math.hypot(mys.bod[0] - x, mys.bod[1] - z) < 0.3) return;
  r.celem = Math.atan2(mys.bod[1] - z, mys.bod[0] - x);
  figurky.strely.show(postavy.plan(vedeni().map((u) => u.id), r.k, r.celem), r.celem);
  S.draw();
}
function dokonciRozkaz(poslat: boolean): void {
  const r = rozkaz;
  rozkaz = null;
  if (!r) return;
  figurky.strely.show([], null);
  if (poslat) posli(r.k, r.celem);
  S.draw();
}
/** Otevře nebo zavře bránu, padací most nebo mostní věž. false = nic takového tu není. */
function prepniTady(b: number, most: boolean): boolean {
  const f = obec.hradby.get(b)?.s.type;
  // Postavy cizí bránu neotevřou; nástroj Brána ano, ten je stavitelův.
  const proc = f === 'gate' && menu.s.tool === 'unit' && !prochazka ? guarded(postavy.vojsko, vedeni(), postavy.budovaNa(b), rules.combat.sides) : null;
  if (proc) { hlas(proc); return true; }
  if (f === 'gate' || f === 'bridge') return zmen((o) => (prepni(o, b) ? null : (o.hradby.get(b)?.s.dent ?? 0) >= 1 ? SMASHED : ''));
  if (f || !most || !mostNad(obec, b)) return false;
  const o = kopieObce(obec);
  if (prepniMost(osada, o, b) === false) return false;
  zmen((n) => prepniMost(osada, n, b) || null);
  return true;
}
/** Výstroj není stavba, krok zpět ji nevrací, proto se odečítá od natěženého. */
function zaplatVystroj(cena: Record<string, number>): boolean {
  const mame = osada.sklad(obec);
  if (Object.entries(cena).some(([id, n]) => (mame[id] ?? 0) < n)) return false;
  for (const [id, n] of Object.entries(cena)) obec.natezeno[id] = (obec.natezeno[id] ?? 0) - n;
  return true;
}
function lidePanel(box: HTMLElement): void {
  box.append(...unitPanel({
    units: rules.units, combat: rules.combat, edit: (kind, rank, side) => menu.unitDialog(kind, rank, side), s: menu.s, chosen: new Set(vedeni().map((u) => u.id)), pick: vyberLidi, again: () => { menu.refreshOptions(); S.draw(); },
    all: postavy.lide.map((u) => { const kde = postavy.naMiste(u); return { u, home: u.doma !== undefined, where: kde ? SPOTS[kde] : null }; }),
    army: postavy.vojsko, goods: rules.resources, order: (ids, o) => { postavy.rozkaz(ids, o, zaplatVystroj); zapisAdresu(); S.draw(); },
    sides: rules.combat.sides, turn: (ids, side) => { kroky.add(ted()); for (const u of postavy.lide) if (ids.includes(u.id)) postavy.vojsko.setSide(u, side); menu.refreshOptions(); zapisAdresu(); S.draw(); },
    beside: (id) => postavy.vedle(postavy.lide.find((u) => u.id === id)!).map((u) => u.id),
    leave: (ids) => { for (const u of postavy.lide) if (ids.includes(u.id)) postavy.vyjit(u); menu.refreshOptions(); S.draw(); },
    dismiss: (ids) => { kroky.add(ted()); postavy.propust(postavy.lide.filter((u) => ids.includes(u.id))); menu.refreshOptions(); S.draw(); },
  }));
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
const naMostu = (): boolean => mys !== null && terc(mys.stena)?.most === true;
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
  const { housePlaster: plaster, houseQuoins: quoins, houseTall: tall, houseCraft: craft, houseRoofing: roofing, houseDetails: details } = menu.s;
  if (o.domy.get(i)!.frozen) return FROZEN;
  const dum = osada.dum(o, i);
  const m = osada.mapka(dum, 1)!;
  const w = osada.nahraj(m, o, true);
  const tiles = dum.map((_, k) => m.pole[k]!);
  w.apply({ type: 'plaster', tiles, plaster });
  w.apply({ type: 'dress', tiles, quoins, tall, craft, roofing, details });
  dum.forEach((b, k) => { const h = w.structures[tiles[k]!]?.house; if (!h) return; const { doors: _, shore: __, proto: ___, vines: ____, gone: _____, ...vzhled } = h; const { doors, shore, floors, unit, proto, vines, gone } = o.domy.get(b)!; o.domy.set(b, { ...vzhled, floors, unit, ...(proto ? { proto } : {}), ...(vines ? { vines } : {}), ...(gone ? { gone } : {}), ...(doors ? { doors } : {}), ...(shore ? { shore } : {}) }); });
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
  if (s.tool === 'fire') { hori(nove, smazat || s.fire === 'out', tahem); return; }
  const jedna = nove[0]!;
  const f = obec.hradby.get(jedna)?.s;
  let zmena = false;
  // Pravý klik nebo tah nástrojem Dům bourá i stany.
  const stany = s.tool === 'house' && (smazat || s.camp) ? nove.filter((i) => stanNa(osada, obec, i)) : [];
  if (smazat && stany.length > 0) { const domy = nove.filter((i) => obec.domy.has(i)); zmena = zmen((o) => { for (const i of domy) smaz(o, i, s.eraseWhole); return tabor(osada, o, stany, { do: 'strike' }); }, false); }
  else if (smazat) zmena = kazda((o, i) => smaz(o, i, s.eraseWhole));
  else if (s.tool === 'house' && s.camp) {
    const camp = s.camp;
    const stejny = (i: number): boolean => stanNa(osada, obec, i) === s.campTent;
    const jina = tahem ? nove.filter((i) => !stejny(i)) : nove;
    if (s.campMode === 'pitch') { if (jina.length > 0) zmena = zmen((o) => { const p = tabor(osada, o, jina, !tahem && jina.length === 1 && stejny(jedna) ? { do: 'turn' } : { do: 'pitch', kind: s.campTent, turn: s.campTurn, gear: s.campGear }); return tahem && p ? '' : p; }, false); }
    else zmena = zmen((o) => { const p = tabor(osada, o, nove, s.campMode === 'tidy' ? { do: 'tidy' } : { do: 'equip', land: CAMPS[camp].land }); return tahem && hotove.size > nove.length && p ? '' : p; }, false);
  }
  else if (s.tool === 'house' && menu.repainting()) zmena = zmen((o) => { const domy = nove.filter((i) => o.domy.has(i)); if (domy.length === 0) return tahem ? '' : 'Tady žádný dům není.'; const proc = domy.map((i) => prebarvi(o, i)); return proc.some((x) => x === null) ? null : proc[0]!; }, false);
  else if (s.tool === 'house') { const spec = menu.spec('house'); zmena = kazda((o, i) => (tahem && o.domy.has(i) !== naDome ? '' : osada.postav(o, i, spec, s.ruined))); }
  else if (s.tool === 'road') { const vzoru = pocetVzoru(); zmena = zmen((o) => { const p = osada.vydlazdi(o, nove, s.road, s); return p === null || !tahem ? p : ''; }, false); if (zmena && pocetVzoru() !== vzoru) menu.refreshOptions(); }
  else if (s.tool === 'tree') { const sazeni = { species: s.species, size: s.treeSize, state: s.treeState, forest: s.treeForest, water: s.treeWater, shrink: s.treeShrink }; zmena = kazda((o, i) => zasad(osada, o, i, sazeni)); }
  else if (s.tool === 'rock') zmena = kazda((o, i) => skala(osada, o, i));
  else if (s.tool === 'culvert') zmena = kazda((o, i) => propustek(osada, o, i));
  else if (s.tool === 'tower') zmena = kazda((o, i) => postavHradbu(osada, o, i, 'tower', { ...prani('tower'), ruined: s.ruined }));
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
/** Zapálí nebo uhasí buňky; tažení štětcem je jeden krok zpět. */
function hori(bunky: number[], hasit: boolean, tahem: boolean): void {
  const pred = ted();
  let [nic, proc] = [true, ''];
  if (hasit) nic = !krajina.ohen || krajina.ohen.quench(bunky) === 0;
  else for (const b of bunky) { const p = ohen().ignite(b); if (p === null) nic = false; else proc ||= p; }
  if (nic) { if (proc && !tahem) hlas(proc); return; }
  if (!tahnuto) { tahKey = ''; kroky.add(pred); }
  if (stetec) tahnuto = true;
  menu.refreshStats();
  zapisAdresu();
  S.draw();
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
    // Zarovnaná hradba se celá řídí buňkou, na které tažení začalo.
    const spec = menu.spec('wall');
    if (spec.align) spec.level = vrsekOd(osada, o, list[0]!, list.length === 1);
    const p = list.map((i) => postavHradbu(osada, o, i, 'wall', spec));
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
  if (tool === 'tree' || tool === 'fire') return [kolem(i, brush), true];
  if ((tool !== 'tower' && tool !== 'gate' && tool !== 'bridge') || (tool !== 'tower' && f === tool)) return [tool === 'erase' || (tool === 'road' && !menu.layingRoad()) ? kolem(i, brush) : tool === 'house' && menu.repainting() && obec.domy.has(i) ? osada.dum(obec, i) : [i], true];
  const o = kopieObce(obec);
  if (postavHradbu(osada, o, i, tool, prani(tool)) !== null) return [[i], false];
  const { hlavni } = o.hradby.get(i)!;
  return [[...o.hradby].filter(([, x]) => x.hlavni === hlavni).map(([b]) => b), true];
}
/** Co je právě pod myší. */
let mys: Trefa | null = null;
let kurzor = { clientX: 0, clientY: 0 };
const trefa = (e: { clientX: number; clientY: number }): Trefa | null => S.trefa(e, terce, (t) => terc(t)!.b);
const bunka = (e: { clientX: number; clientY: number }): number => { kurzor = { clientX: e.clientX, clientY: e.clientY }; mys = trefa(e); return mys?.bunka ?? -1; };

// ---- Dveře, lodžie a vybavení: nástroje, kterým nestačí buňka ----
const bodik = (t: Trefa): Bodik => { const [u, v] = zlomky(g, t.bunka, ...t.bod); return { b: t.bunka, u, v }; };
/** Hrana buňky, ke které je místo nejblíž. */
const kraj = ({ u, v }: Bodik): number => { const l = [v, 1 - u, 1 - v, u]; return l.indexOf(Math.min(...l)); };
/** Zeď domu pod myší. Na zemi těsně před zdí se bere zeď za hranou, na střeše ta nejbližší. */
function zedPod(t: Trefa): Zed | null {
  if (t.bunka < 0) return null;
  if (obec.domy.has(t.bunka)) { const s = cile.strana[t.stena] ?? 4; return { b: t.bunka, e: s < 4 ? s : kraj(bodik(t)), k: Math.max(0, terc(t.stena)?.k ?? 0) }; }
  const n = osada.prejdi({ b: t.bunka, r: 0 }, kraj(bodik(t)));
  return n && obec.domy.has(n.b) ? { b: n.b, e: (kraj(bodik(t)) + 2 + n.r) % 4, k: 0 } : null;
}
/** Hrana hradby, věže nebo brány pod myší; na zemi těsně před ní ta za hranou. */
function hradbaPod(t: Trefa): Zed | null {
  if (t.bunka < 0 || obec.domy.has(t.bunka)) return null;
  const pevna = (b: number): boolean => { const f = obec.hradby.get(b); return f !== undefined && f.s.type !== 'bridge'; };
  const e = kraj(bodik(t));
  if (!pevna(t.bunka)) { const n = osada.prejdi({ b: t.bunka, r: 0 }, e); return n && pevna(n.b) ? { b: n.b, e: (e + 2 + n.r) % 4, k: 0 } : null; }
  // Hradba stojí uprostřed buňky: vezme se volná hrana nejblíž místu, kam se kliklo.
  const { u, v } = bodik(t);
  const l = [v, 1 - u, 1 - v, u].map((x, i) => ({ i, x: x + (popinavkaProc(osada, obec, { b: t.bunka, e: i, k: 0 }) ? 2 : 0) })).sort((p, q) => p.x - q.x);
  return { b: t.bunka, e: l[0]!.i, k: 0 };
}
/** Obtáhne na zdi obdélník od a do b (díly šířky) a od podlahy do výšky h. */
function obtahniZed({ b, e, k }: Zed, [a, c]: [number, number], h: number, jde: boolean): void {
  const q = g.quads[b]!;
  const [p, r] = [g.P[q[e]!]!, g.P[q[(e + 1) % 4]!]!];
  const dum = obec.domy.get(b);
  const y = (dum ? zakladDomu.get(b)! + k * rules.houses.styles[dum.style]!.floorHeight : Math.max(teren.urovne[q[e]!]!, teren.urovne[q[(e + 1) % 4]!]!) * LEVEL_H) + 0.02;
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
  S.cary(hranol(b, y, h), jde);
}
/** Hrany hranolu nad buňkou. */
function hranol(b: number, y: number, h: number): number[] {
  const q = g.quads[b]!.map((p) => g.P[p]!);
  return q.flatMap(([x, z], i) => { const [a, c] = q[(i + 1) % 4]!; return [x, y + 0.02, z, a, y + 0.02, c, x, y + h, z, a, y + h, c, x, y + 0.02, z, x, y + h, z]; });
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
/** Stany na vybraných buňkách; velký obdélník se na jednu mapku nevejde a jen se obtáhne. */
function nahledTabora(list: number[]): void {
  const { s } = menu;
  // Stan stejného druhu se klikem jen otočí, náhled by se s ním křížil.
  const p = s.campMode === 'pitch' && !(list.length === 1 && stanNa(osada, obec, list[0]!) === s.campTent) ? smiStany(osada, obec, list, s.campTent, s.campTurn) : null;
  if (p) { ukazNahled(ghostGeometry(osada.nahraj(p.m, obec, false, true), p.items, []), p.m, true); } else schovejNahled();
  const jde = !p || p.smi.length > 0;
  S.ukaz(g, p && jde ? p.smi : list, jde || list.some((b) => stanNa(osada, obec, b) === s.campTent));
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
  return [...new Set([...bunkyVObdelniku(g, a, b, Math.atan2(d.x, d.z)), ...[a, b].map(([x, z]) => S.bunkaV(g, x, z)).filter((i) => i >= 0)])];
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
const poJedne = (): boolean => { const { s } = menu; return s.tool === 'clutter' && s.clutterMode === 'one' && rules.clutter.items[s.clutterKind]!.place !== 'edge'; };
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
    const sire = openingWide(s.doorKind) / 2;
    const vysoko = rules.houses.styles[obec.domy.get(z.b)!.style]!.floorHeight * 0.8;
    if (klik) {
      let r: ReturnType<typeof dvere> | null = null;
      const kind = e.altKey ? null : s.doorKind;
      const jde = zmen((o) => { r = dvere(osada, o, z, kind, s.doorShape); return r.proc; });
      const v = r as ReturnType<typeof dvere> | null;
      if (jde && v) { hlas(v.hlaska); if (kind !== null) { s.doorShape = v.novy?.shape ?? null; menu.refreshOptions(); } }
    }
    obtahniZed(z, [0.5 - sire, 0.5 + sire], vysoko, dvereProc(osada, obec, z) === null);
    return true;
  }
  if (s.tool === 'tree') {
    const loubi = t.bunka < 0 ? -1 : loubiNa(osada, obec, t.bunka);
    if (loubi >= 0) {
      S.ukaz(g, [t.bunka], true);
      const ma = arborVine(obec.veci.get(loubi)!);
      // Tažením se osází celý tunel stejně, jen první klik na stejnou popínavku ji odstraní.
      const chce = e.altKey || (klik && ma === s.vine) ? null : s.vine;
      if (klik || (tahem && ma !== chce)) zmen((o) => osadLoubi(o, loubi, chce));
      return true;
    }
    const z = zedPod(t) ?? hradbaPod(t);
    if (!z) { S.ukaz(g, [t.bunka], false); if (klik) hlas('Klikni ke zdi domu nebo hradby, nebo na proutěné loubí.'); return true; }
    const proc = popinavkaProc(osada, obec, z);
    if (klik) zmen((o) => popinavka(osada, o, z, e.altKey ? null : s.vine));
    obtahniZed({ ...z, k: 0 }, [0.05, 0.95], obec.domy.has(z.b) ? rules.houses.styles[obec.domy.get(z.b)!.style]!.floorHeight * 0.8 : 0.7, proc === null);
    return true;
  }
  if (s.tool === 'library') {
    const budova = chosenBuilding(rules, s);
    if (!budova) { S.ukaz(g, [t.bunka], false); if (klik) hlas('Knihovna je prázdná. Ulož do ní dům nástrojem Vybrat.'); return true; }
    if (klik && !tahem) zmen((o) => polozSablonu(osada, o, budova, t.bunka, s.libraryTurn, s.libraryFreeze));
    const { bunky, proc, kam } = kamSablona(osada, obec, budova, t.bunka, s.libraryTurn);
    S.ukaz(g, bunky, proc === null);
    if (!kam || proc !== null) { schovejNahled(); return true; }
    // Náhled je hotový model na kopii mapky, takže sedí i na křivé síti.
    kam.w.apply({ type: 'place', spots: kam.spots, freeze: true, free: true });
    const mb = new MeshBuilder();
    const [x, y] = [kam.spots[0]!.x, kam.spots[0]!.y];
    if (kam.w.structureAt(x, y)) { houseModel(mb, kam.w, unitTiles(kam.w, x, y)); ukazNahled(mb.build(), kam.m, true); }
    return true;
  }
  if (s.tool === 'loggia') {
    if (!obec.domy.has(t.bunka)) { S.ukaz(g, [t.bunka], false); if (klik) hlas('Klikni na blok domu, nad kterým je patro.'); return true; }
    const k = Math.max(0, terc(t.stena)?.k ?? 0);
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
  if (s.tool === 'clutter' || s.tool === 'crop') {
    const od = odkud ?? t;
    const { mode, kind } = laying(s);
    if (mode === 'one' && !kind.startsWith(CROP)) { const l = hranyPlotu(od, t); const { smi } = volneHrany(osada, obec, l, s.clutterKind); obtahniHrany(smi.length > 0 ? smi : l, smi.length > 0); return true; }
    const l = oblast(od.bod, t.bod);
    const smi = mode === 'one' ? l.filter((b) => smiPole(osada, obec, b)) : l;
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
    const { mode, kind, groups } = laying(s);
    if (mode === 'one' && !kind.startsWith(CROP)) return polozPlot(osada, o, hranyPlotu(od, t), s.clutterKind);
    const l = oblast(od.bod, t.bod);
    if (mode === 'clear') return s.tool === 'crop' ? zasej(osada, o, l, null, teren.obdobi) : uklidVybaveni(osada, o, l);
    if (mode === 'one') { const plodina = kind.slice(CROP.length); const smi = l.filter((b) => smiPole(osada, o, b)); return zasej(osada, o, smi.length > 0 ? smi : l, plodina, teren.obdobi); }
    if (groups.length === 0) return 'Zaškrtni aspoň jednu skupinu.';
    hlaska = vybav(osada, o, l, { groups: [...groups], density: s.clutterDensity, land: s.clutterLand });
    return hlaska.startsWith('Přibylo') ? null : hlaska;
  });
  if (jde && hlaska) hlas(hlaska);
}
/** Blok domu, který by mazání vybralo. Lodžií je vidět na zeď za ní; když za ní nic není, zbývá jen prázdný blok. horni = nejvyšší podlaží, to se strhává celé. */
interface Blok { b: number; k: number; horni: boolean; proc: string | null }
function blokKMazani(): Blok | null {
  const { s } = menu;
  if (!mys || s.brush > 1 || s.eraseClutter || s.eraseWhole) return null;
  const prvni = terc(mys.stena);
  if (!prvni || prvni.k < 0) return null;
  let c = prvni;
  if (c.lodzie) {
    const dal = S.trefa(kurzor, terce, (t) => terc(t)!.b, (t) => terc(t)!.lodzie);
    const za = dal ? terc(dal.stena) : null;
    // Na podlahu lodžie se nemíří, to by zmizelo podlaží pod ní.
    if (!za || za.k < 0 || cile.strana[dal!.stena] === 4 || osada.dum(obec, c.b).includes(za.b) === false) return { b: c.b, k: c.k, horni: false, proc: ALREADY_CUT };
    c = za;
  }
  const horni = c.k === obec.domy.get(c.b)!.floors.length - 1;
  const proc = horni ? null : blokProc(osada, obec, c.b, c.k);
  return { b: c.b, k: c.k, horni, proc: proc && `${proc} ${FROM_TOP}` };
}
/** Lavice, loď nebo molo domu pod myší. */
function drobnostPod(): ReturnType<typeof drobnostU> {
  if (!mys || mys.bunka < 0 || menu.s.brush > 1) return null;
  const { x, y, z } = S.camera.position;
  return drobnostU(osada, obec, () => osada.prostranstvi(obec), bodik(mys), [x, y, z], mys.y);
}
/** Mazání: napřed drobnost, na kterou se ukazuje, pak blok domu pod patrem. Vrací true, když se o klik postaralo. */
function smazPresne(): boolean {
  const { s } = menu;
  const t = mys;
  if (!t || t.bunka < 0 || s.brush > 1) return false;
  if (s.tool === 'house' && stanNa(osada, obec, t.bunka)) return zmen((o) => tabor(osada, o, [t.bunka], { do: 'strike' }));
  const v = t.stena >= 0 && obec.domy.has(t.bunka) && cile.strana[t.stena] !== 4 ? null : vecU(osada, obec, bodik(t));
  if (v) return zmen((o) => smazVec(osada, o, t.bunka, v));
  const d = drobnostPod();
  if (d) { zmen((o) => smazDrobnost(osada, o, d)); return true; }
  const c = blokKMazani();
  if (!c || (c.horni && c.b === t.bunka)) return false;
  if (c.proc) { hlas(c.proc); return true; }
  zmen((o) => (c.horni ? smazBunku(osada, o, c.b, false, false) : vyrizni(osada, o, c.b, c.k, null, null, true).proc));
  return true;
}
const PRESNE: ReadonlySet<ToolId> = new Set(['door', 'loggia', 'library', 'clutter', 'crop']);
/** Míří nástroj přesně na zeď nebo na místo v buňce, ne štětcem? */
const presny = (): boolean => PRESNE.has(menu.s.tool) || (menu.s.tool === 'tree' && menu.s.vine !== null);
// ---- Menu ----
const nadpisMapy = 'Město na křivé síti. Umí totéž co klasická hra, jen tvar sítě se mění v editoru křivostí.';
const pocasi = (): Climate => ({ temperature: teren.teplota, rain: teren.dest, soaking: teren.vsak, evaporation: teren.vypar, season: teren.obdobi, time: teren.cas, flows: teren.plyne, wind: teren.vitr, windDir: teren.vitrSmer });
/** Mapa v seznamu; vlastní mapy z editoru mají předponu. */
const VLASTNI = 'sit:';
let mapaId = '';
const host: MenuHost = {
  net: true, lacks: chybi,
  get rules() { return zaklad; }, get world() { return osada.svet; }, get climate() { return pocasi(); }, get water() { return krajina.water; }, get fire() { return krajina.ohen; }, harvest: () => postavy.sklizen(),
  // Stavby jdou přes síť, menu samo posílá jen upravené povrchy a druhy hradeb.
  command: (c) => { if (c.type === 'soilRules') zmenPravidla({ soils: c.soils }); else if (c.type === 'wallRules') zmenPravidla({ walls: c.walls }); else if (c.type === 'unitRules') { zapamatuj('jednotky'); nastavJednotky(tune(zaklad.units, c.units), tuneCare(zaklad.combat, c.units)); zapisAdresu(); S.draw(); } else if (c.type === 'quench' && (krajina.ohen?.burning ?? 0) > 0) { zapamatuj(); ohen().quenchAll(); menu.refreshStats(); S.draw(); } },
  inspectOptions: (box) => vyber.panel(box, uhelMapy()), get chosen() { return vyber.vec !== null; },
  get gauges() { return vodocty.count; }, clearGauges: () => vodocty.clear(),
  setClimate(c) {
    const jenCas = Object.keys(c).every((k) => k === 'time' || k === 'flows');
    if (!jenCas) zapamatuj(Object.keys(c).join());
    // Kopie, aby se nezměnil i stav uložený v kroku zpět.
    teren = { ...teren, teplota: c.temperature ?? teren.teplota, dest: c.rain ?? teren.dest, vsak: c.soaking ?? teren.vsak, vypar: c.evaporation ?? teren.vypar, obdobi: c.season ?? teren.obdobi, cas: c.time ?? teren.cas, plyne: c.flows ?? teren.plyne, vitr: c.wind ?? teren.vitr, vitrSmer: c.windDir ?? teren.vitrSmer };
    krajina.teren = teren;
    osada.svet.climate = pocasi();
    if (c.season) {
      const o = kopieObce(obec);
      if (dressFields(rules, c.season, o.pole, o.veci, true)) obec = o;
      kresli();
    }
    zapisAdresu();
    S.draw();
  },
  toolChanged: () => { polozeno = null; tvarKlic = ''; vyber.ukaz(0, null); if (menu?.s.tool !== 'inspect') vyber.ukaz(1, null); schovejNahled(); S.ukaz(g, []); },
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
    else if (m?.pozar) {
      novaMapa(m.sit, (n) => ({ ...nactiTeren(n, rules, {}), ...terenPozaru(n) }), () => mestoPozaru(osada));
    } else if (m?.vojsko) {
      const p = m.vojsko;
      novaMapa(m.sit, (n) => ({ ...nactiTeren(n, rules, {}), ...terenVojska(n, p) }), () => ({ obec: prazdna(), hori: [] }));
      vojskoPlanu(g, krajina, postavy, p);
      vedeniId = [];
      hlas(p.about);
      kresli(); menu.refreshOptions();
    } else if (m) novaMapa(m.sit, (n) => ({ ...nactiTeren(n, rules, {}), ...UKAZKY_TERENU[m.teren]!(vystred(n)) }));
    mapaId = id;
    mapy();
  },
  get files() { return soubory; },
  walk: () => choditPo(true),
  unitOptions: (box) => lidePanel(box),
  // Rozdělané město drží adresa stránky, takže se odchodem neztratí.
  leaving: () => true,
  setArrows: (on) => { voda.sipky = on; S.draw(); }, setDrawings: (on) => { S.kresba.value = on ? 1 : 0; S.draw(); },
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
  krajinou.hory = s.massif;
  krajinou.koryto = { hloubka: s.gully.depth, siroke: s.gully.width > 1 };
  krajinou.puda = s.soil;
  krajinou.jezero = { zpusob: s.lake.way === 'edge' ? 'okraj' : s.lake.way === 'level' ? 'hladina' : 'vyhloubit', hladina: s.lake.level, polomer: s.lake.radius, hloubka: s.lake.depth };
  krajinou.vydatnost = s.rate;
}
const krajinaVoleb = landscapeOf('ostrov', 1 + Math.floor(Math.random() * 999));
const novaSit: NovaSit = { nova: false, zaklad: 'townscraper', tvar: 'sestiuhelnik', velikost: 14 };
/** Dialog nové mapy a porostu; samotný dialog i generátor jsou společné s klasickou hrou. */
function hostKrajiny(): LandHost {
  const velikost = velikostSite(novaSit, () => ({ v, g }));
  const plno = (b: number): boolean => obec.domy.has(b) || obec.hradby.has(b) || obec.cesty.has(b) || obec.nabrezi.has(b) || obec.skaly.has(b) || obec.pole.has(b) || [...obec.mosty.values()].some((m) => m.bunky.some((x) => x.b === b));
  return {
    rules, land: krajinaVoleb, size: velikost.size, ground: velikost.ground,
    create() {
      zapamatuj();
      const nova = velikost.sit();
      if (nova !== g) { choditPo(false); v = velikost.volby(); g = nova; }
      const { teren: t, stromy, koryto } = krajinaNaSit(krajinaVoleb, g, rules);
      naMape({ ...t, dest: teren.dest, vsak: teren.vsak, vypar: teren.vypar, teplota: teren.teplota, obdobi: teren.obdobi, cas: teren.cas, plyne: teren.plyne, vitr: teren.vitr, vitrSmer: teren.vitrSmer });
      obec = { ...prazdna(), stromy }; rucni = true; mapaId = '';
      postavy.nacti([]);
      kresliZnovu(); krajina.namoc(koryto, 0.3); panely(); pohled(false);
      menu.toast('Nová mapa je hotová.', { name: 'Vrátit', run: () => host.history('undo') });
    },
    standing: () => stojici(krajina, plno),
    replant() {
      const s = stojici(krajina, plno);
      zapamatuj();
      obec = kopieObce(obec); rucni = true;
      obec.stromy = porost(krajinaVoleb, s, rules);
      kresli();
      menu.toast(`Rostlin je na mapě ${[...obec.stromy.values()].reduce((n, l) => n + l.length, 0)}.`, { name: 'Vrátit', run: () => host.history('undo') });
    },
  };
}
/** Panely vpravo; ovládání je společné s klasickou hrou. */
function rozvrh(): void {
  $('layoutBox').replaceChildren(...townFields({
    rules, d, look: st, change: (k, f) => rozvrhniZnovu(k, f),
    again: () => rozvrhniZnovu('', () => { d.rezim = 'ulice'; st.seminko = 1 + ((st.seminko || v.seminko) % 999); }),
    clear: () => { zapamatuj(); obec = { ...prazdna(), stromy: obec.stromy, skaly: obec.skaly }; rucni = true; kresli(); },
  }));
  $('mapaBox').replaceChildren(...mapFields({
    create: () => openLandDialog(hostKrajiny()), plant: () => openLandDialog(hostKrajiny(), true), view: pohled,
    grid: S.lines.visible, setGrid: (on) => { S.lines.visible = on; S.draw(); }, sides: MAP_SIDES, amount: kolik, limits: KOLIK, setAmount: (n) => { kolik = n; }, enlarge: (s) => rozsirMapu(s as Smer),
  }, check('Nepravidelné uzly', uzly, (on) => { uzly = on; kresli(); }),
  el('a', { href: './sit.html', title: 'Tvar sítě se mění jen v editoru', onclick: (e) => { (e.currentTarget as HTMLAnchorElement).href = `./sit.html#${encodeURIComponent(JSON.stringify({ mrizka: diff(v, VYCHOZI), ...terenZapis() }))}`; } }, 'Otevřít mapu v editoru křivostí')));
  const zmenVodu = (f: () => void, zemi = false): void => { zapamatuj(); teren = { ...teren, jezera: new Map(teren.jezera) }; f(); voda.zmena(teren, model.dno); if (zemi) kresli(); else krajina.obnovVodu(); zapisAdresu(); S.draw(); };
  $('waterBox').replaceChildren(...waterFields({ refill: () => { krajina.obnovVodu(); S.draw(); menu.refreshStats(); }, forward: () => { voda.napred(20); menu.refreshStats(); }, empty: () => zmenVodu(() => teren.jezera.clear()) },
    select('Kolem mapy', teren.okoli, Object.entries(OKOLI) as [Teren['okoli'], string][], (o) => zmenVodu(() => { teren.okoli = o; }, true))));
}
/** Všechno v menu podle současného stavu. */
function panely(): void { rozvrh(); menu.refresh(); mapy(); }

function otevri(x: unknown, name: string): void { zapamatuj(); try { nacti(x); } catch (e) { kroky.undo(); throw e; } mapaId = ''; kresliZnovu(); panely(); pohled(false); hlas(`Načteno: ${name}`); }
/** Co společné dialogy Uložit a Načíst potřebují od města. */
const soubory: FilesHost = {
  what: 'město', get title() { return mapaId ? mapaId.replace(VLASTNI, '') : 'Město'; }, toast: hlas,
  note: 'Rozdělané město drží i adresa stránky, takže jde dát do záložek.',
  list: () => [
    ...Object.entries(police<Ulozene>(MESTA)).map(([name, s]) => ({ name, ...(s.ulozeno ? { date: s.ulozeno } : {}), load: () => otevri(s, name), remove: () => { const p = police<Ulozene>(MESTA); delete p[name]; localStorage.setItem(MESTA, JSON.stringify(p)); } })),
    ...Object.entries(police<Ulozene>(SITE)).filter(([, s]) => s.obec).map(([name, s]) => ({ name, note: 'z editoru', load: () => otevri(s, name) })),
  ],
  save(name) {
    try { localStorage.setItem(MESTA, JSON.stringify({ ...police(MESTA), [name]: { ...cele(), ulozeno: Date.now() } })); } catch { throw new Error('Do prohlížeče se už nevejde. Smaž starší město, nebo ho stáhni jako soubor.'); }
  },
  download: (name) => stahni(`${name.replace(/[^\p{L}\p{N}-]+/gu, '-')}.json`, JSON.stringify(cele(), null, 1)),
  open(text, file) {
    const { kind, data } = readFile(text);
    if (kind !== 'mesto') throw new Error(`Tohle je ${kind} z klasické mapy. Otevři ji na stránce Klasická mapa.`);
    otevri(data, file);
  },
};

// ---- Velké úpravy terénu, vodočty a výběr ----
let odTeras: Trefa | null = null;
let koryto: { x: number; y: number; e: PointerEvent } | null = null;
let tvarKlic = '';
let tvarHotovy: Vytvarovano = '';
/** Tvar, který by nástroj pod myší udělal; počítá se znovu, jen když se něco změní. */
function tvar(t: Trefa): Vytvarovano {
  const { s } = menu;
  const volby = s.tool === 'gully' ? s.gully : s.tool === 'moat' ? s.moat : s.tool === 'trim' ? s.trim : s.tool === 'fill' ? s.fill : s.terrace;
  const od = odTeras ?? t;
  const klic = JSON.stringify([s.tool, volby, t.bunka, s.tool === 'fill' ? 0 : t.bod.map((x) => Math.round(x * 2)), s.tool === 'terrace' ? od.bod : 0]);
  if (klic === tvarKlic) return tvarHotovy;
  tvarKlic = klic;
  const m = { os: osada, obec, teren, krajina };
  return (tvarHotovy = s.tool === 'gully' ? samoKoryto(m, t.bod, s.gully)
    : s.tool === 'moat' ? prikop(m, t.bunka, t.bod, { ...s.moat, lining: s.moat.lining === null || rules.soils[s.moat.lining] ? s.moat.lining : sealingSoil(rules) })
    : s.tool === 'trim' ? orizni(m, t.bunka, t.bod, s.trim)
    : s.tool === 'fill' ? vypln(m, t.bunka, s.fill)
    : od.bunka < 0 ? 'Začni táhnout na mapě.' : terasy(m, od.bunka, od.bod, t.bod, s.terrace));
}
function nahledTvaru(): void {
  if (!mys) { S.ukaz(g, []); return; }
  const v = tvar(mys);
  if (typeof v !== 'string') S.cary(caryTvaru(g, teren, v), true);
  else if (menu.s.tool === 'terrace' && odTeras) S.ukaz(g, obdelnik(g, odTeras.bunka, odTeras.bod, mys.bod), false);
  else S.ukaz(g, mys.bunka < 0 ? [] : [mys.bunka], menu.s.tool === 'terrace');
}
/** Provede tvar pod myší jako jeden krok. */
function vytesej(t: Trefa): void {
  const { s } = menu;
  const v = tvar(t);
  if (typeof v === 'string') { hlas(v); return; }
  hostitel.pred();
  proved(v);
  if (s.tool === 'gully') s.gully.seed++;
  tvarKlic = '';
  S.ukaz(g, []);
  menu.toast(v.zprava ?? `${toolInfo(s.tool).name}: hotovo.`, { name: 'Vrátit', run: () => host.history('undo') });
}
function proved(v: Tvar): void {
  const { s } = menu;
  const prvni = Object.keys(rules.soils)[0]!;
  for (const [p, l] of v.uzly) teren.urovne[p] = l;
  podrzMosty();
  if (v.puda) for (const b of v.puda.bunky) if (v.puda.soil === prvni) teren.pudy.delete(b); else teren.pudy.set(b, v.puda.soil);
  if (v.pramen !== undefined && !teren.prameny.has(v.pramen)) teren.prameny.set(v.pramen, s.rate);
  vysky();
  krajina.pouzij(teren);
  if (v.vysky || v.hradby) {
    obec = kopieObce(obec); rucni = true;
    for (const { b, high } of v.vysky ?? []) nahrad(obec, b, { high });
    osada.zdarma = s.free;
    let proc = '';
    try { for (const b of v.hradby ?? []) proc = postavHradbu(osada, obec, b, 'wall', { ...menu.spec('wall'), align: false, high: s.terraceHigh }) ?? proc; } finally { osada.zdarma = true; }
    if (proc) hlas(proc);
    uklid(osada, obec);
  }
  hostitel.po('zem', true);
}
const mistni = new StructureMenu();
/** Natočení mapy, aby šipky u stran věže seděly s obrazovkou. */
const uhelMapy = (): number => { const { camera, orbit } = S; return Math.atan2(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z); };
const vyber = new Vyber({
  get rules() { return rules; }, get osada() { return osada; }, get obec() { return obec; }, get teren() { return teren; }, get krajina() { return krajina; }, get postavy() { return postavy; },
  S, hlas, whole: () => menu.s.wholePart, setWhole: (x) => { menu.s.wholePart = x; }, free: () => menu.s.free,
  zmen: (f, key) => zmen(f, true, key),
  zmenZem(f, co, key = '') {
    zapamatuj(key);
    teren = { ...teren, pudy: new Map(teren.pudy), prameny: new Map(teren.prameny) };
    f(teren);
    krajina.teren = teren;
    if (co === 'zem') kresli(); else { voda.znacky(); zapisAdresu(); S.draw(); }
  },
  posli(b) { posli(obec.domy.has(b) ? { b, patro: 0, dovnitr: true } : { b, patro: obec.hradby.has(b) || mostNad(obec, b) ? 1 : 0 }); },
  vyber: (u) => { menu.s.unitMode = 'lead'; menu.setTool('unit'); vyberLidi(mates(postavy.vojsko, u.id)); },
  prekresliPanel: () => menu.refreshOptions(),
});
function podMysi(e: PointerEvent): Vec | null {
  if (!mys) return null;
  const u = figurky.pod(postavy, S.paprsek(e), S.camera.position.distanceTo(new THREE.Vector3(mys.bod[0], mys.y, mys.bod[1])));
  return vyber.najdi(mys, S.paprsek(e), u, naMostu(), mys.bunka < 0 ? { b: -1, u: 0, v: 0 } : bodik(mys));
}
const vodocty: Gauges = new Gauges({
  canvas: S.renderer.domElement, camera: () => S.camera, place: (x, z) => [x, z],
  read(x, z) {
    const b = S.bunkaV(g, x, z);
    if (b < 0) return null;
    const [x0, z0] = posun(krajina);
    const i = bunkaVody(krajina, x - x0, z - z0);
    const { depth, qx, qy, moisture, nx, sea } = krajina.water;
    const d = depth[i]!;
    const zem = krajina.vyskaMista(x, z);
    const soil = rules.soils[teren.pudy.get(b) ?? ''] ?? Object.values(rules.soils)[0]!;
    const cesta = obec.cesty.get(b);
    const rychlost = Math.hypot((qx[i]! + (i % nx > 0 ? qx[i - 1]! : 0)) / 2, (qy[i]! + (i >= nx ? qy[i - nx]! : 0)) / 2) / Math.max(d, 0.02);
    return { depth: d / LEVEL_H, ground: zem / LEVEL_H, surface: (zem + d) / LEVEL_H, speed: rychlost, sea: sea[i] === 1, soil: soil.name, wet: soil.capacity > 0 ? Math.min(1, moisture[i]! / soil.capacity) : null, road: cesta ? rules.roads[cesta]!.name : null };
  },
  toast: (t) => hlas(t), changed: () => menu.refreshOptions(),
});
/** Denní doba, mraky, déšť a vodočty se mění s každým snímkem. */
let denV = 0;
S.pred.push((t) => {
  if (!menu) return;
  const dt = Math.min(0.1, Math.max(0, (t - denV) / 1000));
  denV = t;
  const c = pocasi();
  const { sky, changing } = den.update(dt, rules, c, voda.svetlo, S.dalka);
  S.snih.value = den.snow.value;
  (S.scene.background as THREE.Color).copy(den.backdrop);
  (S.lines.material as THREE.LineBasicMaterial).color.set('#4d5a33').multiplyScalar(0.3 + 0.7 * sky.light);
  den.view.follow(S.camera);
  const { to, wind } = pocasiOhne(teren);
  const vitr: [number, number] = [to[0] * wind, to[1] * wind];
  dest.update(t / 1000, S.orbit.target, teren.dest, snezi(teren), sky.light, vitr);
  const [x, y] = [kurzor.clientX, kurzor.clientY];
  if (plameny.update(t / 1000, krajina.ohen, vitr, sky.light)) S.draw();
  vodocty.update(menu.s.tool === 'measure' && mys && !prochazka ? { x: mys.bod[0], z: mys.bod[1], sx: x, sy: y } : null);
  if (figurky.vlaj(postavy, dt, t / 1000, vitr)) S.draw();
  if (changing) S.draw();
});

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
/** U domů pravé tlačítko rovnou maže, se Shiftem posouvá mapu jako jinde. */
let pravym = false;
const mazat = (e: PointerEvent): boolean => menu.s.tool === 'erase' || e.altKey || pravym;
/** Tažení domů do obdélníku; provede se až po puštění. */
let tahDomu: { od: number; maze: boolean; naDome: boolean } | null = null;
/** Buňky obdélníku, kterých se tah dotkne: volná místa, nebo hotové domy. */
function domyObdelniku(t: NonNullable<typeof tahDomu>, kam: number): number[] {
  const stoji = (b: number): boolean => obec.domy.has(b) && !obec.trosky.has(b);
  return osada.obdelnik(t.od, kam).filter((b) => (t.maze ? obec.domy.has(b) || stanNa(osada, obec, b) !== null : menu.s.camp ? !obec.domy.has(b) && !obec.hradby.has(b) && !obec.skaly.has(b) : menu.repainting() ? stoji(b) : stoji(b) === (t.naDome && !menu.s.ruined) && !obec.hradby.has(b) && !obec.skaly.has(b)));
}
/** Obtáhne podlaží, která přibudou nebo zmizí. */
function nahledDomu(t: NonNullable<typeof tahDomu>, kam: number): void {
  const list = kam === t.od ? [kam] : domyObdelniku(t, kam);
  if (menu.s.camp && !t.maze) { nahledTabora(list); return; }
  S.cary(list.flatMap((b) => {
    const dum = obec.trosky.has(b) ? undefined : obec.domy.get(b);
    if (t.maze && !dum) return [];
    const { floorHeight: h, minFloors } = rules.houses.styles[dum?.style ?? menu.s.houseStyle]!;
    const k = dum ? dum.floors.length - (t.maze || menu.repainting() ? 1 : 0) : 0;
    return hranol(b, (dum ? zakladDomu.get(b) ?? 0 : Math.max(...g.quads[b]!.map((p) => teren.urovne[p]! * LEVEL_H))) + k * h, dum ? h : h * minFloors);
  }), !t.maze);
}
function polozDomy(t: NonNullable<typeof tahDomu>, kam: number): void {
  if (kam === t.od) { if (!(t.maze && smazPresne())) { naDome = t.naDome; pouzij([kam], t.maze, false); } return; }
  let list = domyObdelniku(t, kam);
  if (list.length === 0) { hlas(t.maze ? 'V obdélníku žádný dům ani stan není.' : t.naDome || menu.repainting() ? 'Tady žádný dům není.' : 'Není tu volné místo.'); return; }
  if (menu.repainting() && !t.maze) { const videne = new Set<number>(); list = list.filter((b) => { if (videne.has(b)) return false; for (const c of osada.dum(obec, b)) videne.add(c); return true; }); }
  naDome = t.naDome && !menu.s.ruined;
  pouzij(list, t.maze, true);
}
const stopa = (i: number, e: PointerEvent): number[] => (mazat(e) || (menu.s.tool === 'tree' || menu.s.tool === 'fire' || (menu.s.tool === 'road' && !menu.layingRoad())) ? kolem(i, menu.s.tool === 'erase' || menu.s.tool === 'road' || menu.s.tool === 'tree' || menu.s.tool === 'fire' ? menu.s.brush : 1) : [i]);
function konec(): void { krajinou.nahoru(); start = -1; tah = []; stetec = false; tahnuto = false; hotove.clear(); pod = -1; odkud = null; mazaVec = false; koryto = null; odTeras = null; tahDomu = null; pravym = false; }
// Ovládání kamery čte tlačítka dřív než nástroje, proto se mu přiřadí ještě před ním.
addEventListener('pointerdown', (e) => { if (e.button === 2) S.orbit.mouseButtons.RIGHT = menu?.s.tool !== 'house' || prochazka ? THREE.MOUSE.PAN : e.shiftKey ? THREE.MOUSE.ROTATE : null; }, true);
platno.addEventListener('contextmenu', (e) => e.preventDefault());
platno.addEventListener('pointerdown', (e) => {
  if (prochazka) { if (!document.pointerLockElement) zamkniMys(); return; }
  (document.activeElement as HTMLElement | null)?.blur();
  if (tahDomu || stetec) return;
  const maze = e.button === 2 && menu.s.tool === 'house' && !e.shiftKey;
  if (e.button === 2 && !maze) prave = { x: e.clientX, y: e.clientY };
  if (e.button !== 0 && !maze) return;
  konec();
  pravym = maze;
  const n = KRAJINA[menu.s.tool];
  platno.setPointerCapture(e.pointerId);
  // Koryto se tahem kreslí ručně a kliknutím si cestu najde samo.
  if (n === 'koryto') { koryto = { x: e.clientX, y: e.clientY, e }; return; }
  if (n) { nastavKrajinu(); krajinou.dolu(n, e); return; }
  const i = bunka(e);
  if (menu.s.tool === 'inspect') { vyber.vec = podMysi(e); menu.refreshOptions(); vyber.ukaz(1, vyber.vec); return; }
  if (menu.s.tool === 'measure') { if (mys) { vodocty.toggle(...mys.bod); S.draw(); } return; }
  if (menu.s.tool === 'terrace') { odTeras = mys; return; }
  if (SHAPERS.includes(menu.s.tool)) { if (mys) vytesej(mys); return; }
  if (i < 0) return;
  if (menu.s.tool === 'unit' && !e.altKey) {
    const t = mys!;
    const u = figurky.pod(postavy, S.paprsek(e), S.camera.position.distanceTo(new THREE.Vector3(t.bod[0], t.y, t.bod[1])));
    // Kdo stojí na bráně, má přednost před ní.
    const lide = vedeni();
    if ((menu.s.unitSpot || menu.s.unitPlunder) && menu.s.unitMode === 'lead' && lide.length > 0) {
      const drancuj = menu.s.unitPlunder;
      menu.s.unitSpot = menu.s.unitPlunder = false;
      const k = kam(t);
      if (k && drancuj) postavy.rozkaz(lide.map((o) => o.id), { do: 'plunder', node: k.b + k.patro * g.quads.length }); else if (k) postavy.strilej(lide.map((o) => o.id), k);
      menu.refreshOptions(); pluky.refresh(); S.draw();
      return;
    }
    // Stroje bránu neotevírají, míří na ni.
    if (!u && !(menu.s.unitMode === 'lead' && lide.some((o) => postavy.vojsko.engine(o) || postavy.vojsko.ship(o))) && prepniTady(i, naMostu())) return;
    if (menu.s.unitMode === 'place' && !(u && e.shiftKey)) { rozmisti(kam(t)); return; }
    if (u && !e.shiftKey && attacks(postavy.vojsko, lide, u)) {
      const najezd = menu.s.unitCharge;
      menu.s.unitCharge = false;
      postavy.rozkaz(lide.map((o) => o.id), { do: najezd ? 'charge' : 'target', unit: u.id });
      menu.refreshOptions(); S.draw();
      return;
    }
    if (u && !e.shiftKey && !kliky.again(e, u.id) && embarks(postavy.vojsko, lide, u)) {
      kliky.hit(e, u.id);
      postavy.rozkaz(lide.map((o) => o.id), { do: 'board', unit: u.id });
      menu.refreshOptions(); S.draw();
      return;
    }
    const vsichni = u && !e.shiftKey ? many(postavy.vojsko, kliky.hit(e, u.id), u, postavy.vedle(u), naObrazovce()) : null;
    if (vsichni) { vyberLidi(vsichni); return; }
    const dalsi = u ? choose(postavy.vojsko, lide.map((o) => o.id), u.id, e.shiftKey) : null;
    if (dalsi) { vyberLidi(dalsi); return; }
    if (e.shiftKey && !u) { ramecek.start(e); return; }
    const k = u && e.shiftKey ? null : kam(t);
    if (k && lide.length > 0) rozkaz = { k, x: e.clientX, y: e.clientY, celem: null }; else posli(k);
    return;
  }
  if (presny() && (!e.altKey || menu.s.tool === 'door' || menu.s.tool === 'tree')) {
    if ((menu.s.tool === 'clutter' || menu.s.tool === 'crop') && !poJedne()) { odkud = mys; presne(e, false, false); return; }
    stetec = menu.s.tool === 'clutter' || menu.s.tool === 'tree';
    presne(e, true, false);
    return;
  }
  if (poTrase() && !e.altKey) { start = i; tah = [i]; return; }
  if (menu.s.tool === 'house' && menu.s.houseDrag === 'rect') { tahDomu = { od: i, maze: mazat(e), naDome: obec.domy.has(i) && !obec.trosky.has(i) }; nahledDomu(tahDomu, i); return; }
  if (menu.s.tool !== 'fire' && mazat(e) && smazPresne()) { mazaVec = true; return; }
  naDome = obec.domy.has(i);
  stetec = true;
  pod = i;
  pouzij(stopa(i, e), mazat(e), false);
});
const stitek = new UnitLabel<Clovek>();
platno.addEventListener('pointerleave', () => stitek.hide());
platno.addEventListener('pointermove', (e) => {
  stitek.hide();
  if (prochazka) return;
  if (rozkaz) { natacej(e); return; }
  if (ramecek.active) { ramecek.move(e); return; }
  if (menu.s.tool === 'unit' && menu.s.unitMode === 'lead' && e.buttons === 0) {
    bunka(e);
    const foe = mys && figurky.pod(postavy, S.paprsek(e), S.camera.position.distanceTo(new THREE.Vector3(mys.bod[0], mys.y, mys.bod[1])));
    if (foe) stitek.show({ army: postavy.vojsko, units: rules.units, combat: rules.combat, squad: vedeni(), foe, x: e.clientX, y: e.clientY });
  }
  const n = KRAJINA[menu.s.tool];
  if (n === 'koryto' && !krajinou.tahne) {
    if (koryto && Math.hypot(e.clientX - koryto.x, e.clientY - koryto.y) > 6) { nastavKrajinu(); krajinou.dolu(n, koryto.e); koryto = null; }
    else { if (e.buttons === 0) { bunka(e); nahledTvaru(); } return; }
  }
  if (menu.s.tool === 'inspect' && e.buttons === 0) { bunka(e); vyber.ukaz(0, podMysi(e)); return; }
  if (menu.s.tool === 'measure') { bunka(e); S.draw(); return; }
  if (SHAPERS.includes(menu.s.tool) && !n) { if (e.buttons === 0 || odTeras) { bunka(e); nahledTvaru(); } return; }
  if (n) { if (e.buttons === 0 || krajinou.tahne) { nastavKrajinu(); krajinou.posun(n, e); } return; }
  if (mazaVec) return;
  if (tahDomu) { const i = bunka(e); if (i >= 0 && i !== pod) { pod = i; nahledDomu(tahDomu, i); } return; }
  if (e.buttons !== 0 && start < 0 && !stetec && !odkud) { pod = -1; schovejNahled(); S.ukaz(g, []); return; }
  const i = bunka(e);
  if (presny() && (menu.s.tool === 'door' || menu.s.tool === 'tree' || !(e.altKey && !odkud))) { const nova = i !== pod; pod = i; if (stetec && !nova) return; presne(e, false, stetec); return; }
  if (e.buttons === 0 && menu.s.tool !== 'fire' && mazat(e) && i >= 0 && menu.s.brush === 1) { const v = mys!.stena >= 0 && obec.domy.has(i) ? null : vecU(osada, obec, bodik(mys!)); if (v) { pod = -1; if (v.co === 'ploty') obtahniHrany([[i, v.k]], true); else S.ukaz(g, [i], false); return; }
    const d = drobnostPod(); if (d) { pod = -1; S.cary(trimEdges(d.trim).flatMap(([x, y, z]) => { const [a, c] = naSit(d.m, x, z); return [a, y, c]; }), false); return; }
    const c = blokKMazani(); if (c) { pod = -1; obtahniBlok(c.b, c.k, c.proc === null); return; } }
  if (i === pod) return;
  pod = i;
  if (start >= 0) {
    if (naMost()) { if (i >= 0) { tah = [start, i]; const p = naplanujMost(osada, obec, menu.s.spanKind!, start, i, menu.s.spanEnd); S.ukaz(g, p.bunky, p.most !== null, p.most ? Math.max(p.most.v.ha, p.most.v.hb) : undefined); } return; }
    if (i >= 0) tah = trasa(start, i); S.ukaz(g, tah); return;
  }
  if (stetec) { const { tool } = menu.s; if (i >= 0 && (mazat(e) || tool === 'house' || tool === 'road' || tool === 'tree' || tool === 'rock' || tool === 'fire')) pouzij(stopa(i, e), mazat(e), true); return; }
  if (menu.s.tool === 'house' && menu.s.camp && i >= 0 && !e.altKey) { nahledTabora([i]); return; }
  if (i < 0) S.ukaz(g, []); else S.ukaz(g, ...nanecisto(i));
});
platno.addEventListener('pointerleave', () => { pod = -1; mys = null; vyber.ukaz(0, null); schovejNahled(); if (start < 0) S.ukaz(g, []); });
platno.addEventListener('pointercancel', () => { dokonciRozkaz(false); ramecek.cancel(); krajinou.zrus(); konec(); });
addEventListener('pointerup', (e) => {
  if (e.button === 2 && prave) {
    // Kliknutí pravým tlačítkem pošle dělníka, tažení jen posouvá mapu.
    const klik = Math.hypot(e.clientX - prave.x, e.clientY - prave.y) < 5;
    prave = null;
    const co = klik && !prochazka && e.target === platno ? (bunka(e), podMysi(e)) : null;
    const nabidka = co && vyber.nabidka(co, uhelMapy());
    if (nabidka) { mistni.open(e.clientX, e.clientY, nabidka); return; }
    const t = klik && !prochazka && postavy.lide.length > 0 ? trefa(e) : null;
    if (t) posli(kam(t));
  }
  if (e.button !== (pravym ? 2 : 0) || prochazka) return;
  if (tahDomu) { const t = tahDomu; const i = bunka(e); const kam = i >= 0 ? i : pod >= 0 ? pod : t.od; konec(); S.ukaz(g, []); schovejNahled(); polozDomy(t, kam); konec(); return; }
  if (rozkaz) { dokonciRozkaz(true); return; }
  if (ramecek.active) {
    const [prvni] = vedeni();
    const ids = ramecek.end(e, postavy.vojsko, prvni ? postavy.vojsko.side(prvni) : null, naObrazovce());
    if (ids === null) { const t = trefa(e); if (t) posli(kam(t)); } else if (ids.length > 0) vyberLidi(ids);
    return;
  }
  const list = tah;
  const polozit = start >= 0;
  const [od, t] = [odkud, mys];
  const [voda2, teras] = [koryto, odTeras];
  konec();
  if (voda2) { if (t) vytesej(t); return; }
  if (teras) { odTeras = teras; if (t) vytesej(t); odTeras = null; tvarKlic = ''; S.ukaz(g, []); return; }
  if (od && t) { pustVybaveni(od, t); S.ukaz(g, []); return; }
  if (polozit) poloz(list.length === 2 && list[0] === list[1] ? [list[0]!] : list, e.altKey);
});
const drzene = new Set<string>();
addEventListener('keydown', (e) => {
  if (!menu || !Menu.listens(e)) return;
  drzene.add(e.code);
  if (prochazka) { if (e.code === 'Space') e.preventDefault(); if (!e.repeat) klavesaChodce(e); return; }
  if (POHYB[e.code] && !jede) { jede = true; minuly = performance.now(); requestAnimationFrame(jed); }
  if (e.repeat || pluky.key(e) || menu.key(e)) return;
  if (e.code === 'Escape') { dokonciRozkaz(false); ramecek.cancel(); menu.s.unitSpot = menu.s.unitCharge = menu.s.unitPlunder = false; pluky.refresh(); krajinou.zrus(); konec(); S.ukaz(g, []); if (menu.s.tool === 'inspect') { vyber.vec = null; menu.refreshOptions(); } else menu.setTool('inspect'); }
  else if (e.code === 'Delete' && menu.s.tool === 'inspect') vyber.smaz();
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
  rules = zaklad = r;
  let x: unknown = {};
  try { x = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}'); } catch { /* Poškozená adresa: začne se od výchozího. */ }
  nacti(x);
  menu = new Menu(host, 'house');
  pluky = listaPluku();
  menu.s.houseStyle = st.zastavba;
  voda.sipky = menu.arrows.checked;
  S.kresba.value = menu.drawings.checked ? 1 : 0;
  panely(); menu.showHint(nadpisMapy); kresliZnovu(); pohled(false);
  // Pro zkoušení z konzole prohlížeče.
  Object.assign(window, { mesto: { voda, menu, kroky, get postavy() { return postavy; }, get chodec() { return prochazka?.chodec ?? null; }, chod: choditPo, get krajina() { return krajina; }, get teren() { return teren; }, camera: S.camera, orbit: S.orbit, bunka, stred, model, kresli, vyber, vodocty, den, S, get sit() { return g; }, get osada() { return osada; }, get obec() { return obec; }, get stavby() { return st; } } });
}, (e: unknown) => { document.body.append(el('div', { className: 'panel error' }, `Pravidla hry se nepodařilo načíst.\n\n${String(e)}`)); });
