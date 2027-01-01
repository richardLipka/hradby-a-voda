/** Editor map na stránce sit.html: tvar křivé sítě, terén a voda, k tomu zkušební domky. Města se na mapách stavějí na stránce mesto.html. Nastavení drží adresa stránky. */
import * as THREE from 'three';
import { MEZE_DOMU, type Mesto, postav, REZIMY, rozvrhni, STRECHY, upravDomy, VYCHOZI_DOMY, type VolbyDomu } from './domy';
import { BUNKY, DEFORMACE, DLAZBY, MEZE, type Mrizka, NAZVY, OKRAJE, PREDVOLBY, TVARY, uhly, uprav, VYCHOZI, vytvor, type Volby, ZAKLADY, zmer } from './generator';
import { ctiRozsireni, KOLIK, pisRozsireni, rozsir, type Smer, SMERY } from './rozsireni';
import { Krajina, kopieTerenu, nactiTeren, nevhodne, rovina, type Teren, zapisTeren, type ZapisTerenu } from './krajina';
import { type Hostitel, NASTROJE_TERENU, NASTROJE_VODY, type NastrojKrajiny, NastrojeKrajiny } from './nastrojeKrajiny';
import { $, cislo, diff, el, napoveda, obrazek, police, posuvnik, sekce as sekceS, stahni, tlacitko } from './prvky';
import { barva, barvaZeme, scena, set } from './scena';
import type { Bod } from './sit';
import { prenes, rozsirTeren, UKAZKY_TERENU, vystred } from './tvarovani';
import { VodaScena } from './vodaScena';
import { ctiMistni, type DruhMistni, MEZE_MISTNICH, MISTNI, type Mistni, pisMistni, TAZENE, uprava, type Vysledek } from './mistni';
import { krajinaNaSit, type NovaSit, stojici, velikostSite } from './novaKrajina';
import { landscapeOf } from '../sim/landscape';
import { image } from '../ui/fields';
import { type LandHost, openLandDialog } from '../ui/landDialog';
import { picture } from '../ui/pictures';
import { iconSvg } from '../ui/icons';
import type { ToolId } from '../ui/tools';
import { LEVEL_H } from '../sim/constants';
import type { Rules } from '../sim/rules';
import { loadRules } from '../storage';
import { bindHistory, StepHistory } from '../ui/history';
import { naMapu, zapisKrivost } from '../ui/krivost';

type Ulozene = { mrizka: Partial<Volby>; domy: Partial<VolbyDomu>; upravy: [number, number][]; teren?: ZapisTerenu };
const OBARVENI = { mesto: 'Barvy: město', uhly: 'Barvy: křivost buněk', velikost: 'Barvy: velikost buněk' } as const;
const POLICE = 'hradby-sit';

// Město postavené v editoru dřív se otevře tam, kde se teď staví.
if (decodeURIComponent(location.hash).includes('"obec"')) location.replace(`./mesto.html${location.hash}`);

let v: Volby = { ...VYCHOZI };
let d: VolbyDomu = { ...VYCHOZI_DOMY };
/** Ruční změny podlaží; patří k jedné konkrétní mřížce. */
let upravy = new Map<number, number>();
let g: Mrizka;
const na = (n: number): number => Math.round(n * 100) / 100;
let mesto: Mesto;
let obarveni: keyof typeof OBARVENI = 'mesto';
let uzly = false;
let rules: Rules;
let teren: Teren;
let krajina: Krajina;
/** Terén, jak ho naposledy upravil člověk, a síť, na které vznikl. Z něj se přenáší na každou další síť, aby se opakovaným přenosem neobrousil. */
let vzor: { g: Mrizka; t: Teren };
/** Co se právě upravuje: tvar sítě, země, nebo voda. */
const KARTY = { krivost: 'Křivost', teren: 'Terén', voda: 'Voda' } as const;
let karta: keyof typeof KARTY = 'krivost';
const nastroje: { teren: keyof typeof NASTROJE_TERENU; voda: keyof typeof NASTROJE_VODY } = { teren: 'zvednout', voda: 'jezero' };
const nastroj = (): NastrojKrajiny | null => (karta === 'krivost' ? null : nastroje[karta]);
interface Krok { v: Volby; d: VolbyDomu; g: Mrizka; teren: Teren; upravy: Map<number, number> }
const kroky: StepHistory<Krok> = new StepHistory<Krok>((k) => vrat(k), () => ukazKroky(kroky), () => 60);
const [zpetTlacitko, znovuTlacitko] = [tlacitko('↶ Zpět', () => {}), tlacitko('↷ Znovu', () => {})];
zpetTlacitko.title = 'Vrátit poslední změnu (Ctrl + Z)';
znovuTlacitko.title = 'Udělat vrácenou změnu znovu (Ctrl + Y nebo Ctrl + Shift + Z)';
const ukazKroky = bindHistory(zpetTlacitko, znovuTlacitko, (co) => {
  if (krajinou.tahne) return;
  if (!(co === 'undo' ? kroky.undo() : kroky.redo())) hlas(co === 'undo' ? 'Není co vracet.' : 'Není co opakovat.');
});
ukazKroky(kroky);
/** Tvar sítě a domy, jak byly naposledy nakreslené; tahem posuvníku vznikne jen jeden krok zpět. */
let minule: Omit<Krok, 'teren'> | null = null;
let posledniTah = -Infinity;
const terenZapis = (): { teren?: ZapisTerenu } => { const t = zapisTeren(teren); return Object.keys(t).length > 0 ? { teren: t } : {}; };
const stav = (): Ulozene => ({ mrizka: diff(v, VYCHOZI), domy: diff(d, VYCHOZI_DOMY), upravy: [...upravy], ...terenZapis() });
function nacti(x: unknown): void {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  v = uprav((o.mrizka ?? {}) as object);
  d = upravDomy((o.domy ?? {}) as object);
  upravy = new Map((Array.isArray(o.upravy) ? o.upravy : []).filter((u): u is [number, number] => Array.isArray(u) && Number.isInteger(u[0]) && u[0] >= 0 && Number.isInteger(u[1]) && u[1] >= -1 && u[1] <= 4));
  g = vytvor(v);
  teren = nactiTeren(g, rules, o.teren);
  vzor = { g, t: teren };
  minule = null;
}

// ---- Scéna ----
const S = scena($('scena'));
const { lines, draw } = S;
const voda = new VodaScena(S);
S.orbit.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
S.orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
const houses = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
houses.castShadow = houses.receiveShadow = true;
S.scene.add(houses);
const pohled = (shora: boolean): void => S.pohled(g, shora);
const [ULICE, DOBRA, HORSI, SPATNA, MALA, VELKA] = ['#d8c39a', '#7cc07a', '#f0cf63', '#dc5a48', '#5f8fd0', '#e08a4a'].map(barva) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
function plocha(i: number): THREE.Color {
  const q = g.quads[i]!;
  if (obarveni === 'uhly') { const w = Math.max(...uhly(g.P, q).map((u) => Math.abs(u - 90))); return w < 25 ? DOBRA.clone().lerp(HORSI, w / 25) : HORSI.clone().lerp(SPATNA, Math.min(1, (w - 25) / 35)); }
  if (obarveni === 'velikost') { const a = Math.abs(q.reduce((n, p, k) => { const [s, t] = [g.P[p]!, g.P[q[(k + 1) % 4]!]!]; return n + s[0] * t[1] - t[0] * s[1]; }, 0)) / 2; const t = Math.max(-1, Math.min(1, Math.log2(a))); return barva('#f3efe2').lerp(t < 0 ? MALA : VELKA, Math.abs(t)); }
  return mesto.ulice.has(i) && ukazDomy ? ULICE : barvaZeme(rules, teren, g, i);
}
let ukazDomy = true;
/** Překreslí všechno; novaMrizka = změnila se síť, ne jen domy. */
function obnov(novaMrizka: boolean): void {
  if (minule && JSON.stringify([minule.v, minule.d]) !== JSON.stringify([v, d])) { if (performance.now() - posledniTah > 700) kroky.add({ ...minule, teren: kopieTerenu(vzor.t), g: vzor.g }); posledniTah = performance.now(); }
  if (novaMrizka) {
    g = vytvor(v);
    teren = prenes(vzor.g, vzor.t, g);
    krajina = new Krajina(g, rules, teren);
    krajina.obnovVodu();
    voda.nova(krajina);
  }
  mesto = rozvrhni(g, d, v.seminko, upravy);
  // Do vody a na prudký svah se nestaví, aby zkušební domy ukazovaly, kde bude na město místo.
  spatne = nevhodne(krajina);
  for (const i of spatne) { mesto.podlazi[i] = 0; mesto.ulice.delete(i); }
  houses.visible = ukazDomy;
  zem();
  const m = postav(g, mesto, d, (p) => teren.urovne[p]! * LEVEL_H);
  set(houses, m.pos, m.col);
  krive = m.krive;
  tabulka();
  minule = { v: { ...v }, d: { ...d }, g, upravy: new Map(upravy) };
  history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify(stav()))}`);
  draw();
}
let krive = 0;
let spatne = new Set<number>();
/** Terén a značky pramenů. */
function zem(): void { S.sit(g, plocha, uzly, teren); voda.znacky(); }
const ted = (): Krok => ({ v: { ...v }, d: { ...d }, g: vzor.g, teren: kopieTerenu(vzor.t), upravy: new Map(upravy) });
function zapamatuj(): void { kroky.add(ted()); }
/** Vrátí krok a odevzdá stav před tím, aby šel zase zopakovat. */
function vrat(k: Krok): Krok {
  const nyni = ted();
  const jina = JSON.stringify(k.v) !== JSON.stringify(v);
  ({ v, d, upravy } = k);
  const stejny = !jina && JSON.stringify(zapisTeren(k.teren)) === JSON.stringify(zapisTeren(vzor.t));
  vzor = { g: k.g, t: k.teren };
  minule = null;
  posledniTah = -Infinity;
  hlas('');
  if (jina) obnov(true); else { if (!stejny) { teren = prenes(vzor.g, vzor.t, g); voda.zmena(teren); krajina.obnovVodu(); } obnov(false); }
  panel();
  return nyni;
}
const hostitel: Hostitel = {
  S, voda,
  get rules() { return rules; }, get g() { return g; }, get teren() { return teren; }, get krajina() { return krajina; },
  pred: zapamatuj,
  po(co, hotovo) {
    vzor = { g, t: teren };
    if (co === 'zem') voda.zmena(teren);
    if (hotovo) obnov(false); else { houses.visible = false; zem(); draw(); }
  },
  hlas: (t) => hlas(t), panel: () => panel(),
};
const krajinou = new NastrojeKrajiny(hostitel);
voda.zprava = () => { if (karta === 'voda') tabulka(); };
/** Celý terén najednou: ukázka, náhodná krajina, nebo rovina. */
function novyTeren(x: Partial<Teren>): void {
  zapamatuj();
  teren = { ...rovina(g), okoli: teren.okoli, ...x };
  vzor = { g, t: teren };
  voda.zmena(teren);
  krajina.obnovVodu();
  obnov(false);
}
let kolik = 6;
/** Zvětší síť za okraj; terén, voda i zkušební domy zůstanou na místě. */
function zvetsi(smer: Smer): void {
  const nova = rozsir(g, v, smer, kolik);
  if (!nova) { hlas('Síť už je tak velká, že by se s ní špatně pracovalo.'); return; }
  zapamatuj();
  const t = rozsirTeren(g, teren, nova);
  v.rozsireni = pisRozsireni([...ctiRozsireni(v.rozsireni), [smer, kolik]]);
  vzor = { g: nova, t };
  minule = null;
  obnov(true); panel();
}
function tabulka(): void {
  const m = zmer(g);
  const all = Object.values(m.uzly).reduce((a, b) => a + b, 0) || 1;
  const list = el('dl');
  const row = (k: string, x: string, bad = false): void => { list.append(el('dt', { textContent: k }), el('dd', { textContent: x, className: bad ? 'pozor' : '' })); };
  if (karta !== 'krivost') {
    const l = teren.urovne.reduce(([a, b], n): [number, number] => [Math.min(a, n), Math.max(b, n)], [0, 0] as [number, number]);
    if (karta === 'teren') { row('Nejvyšší místo', cislo(l[1] * LEVEL_H, 1)); row('Nejnižší místo', cislo(l[0] * LEVEL_H, 1)); row('Vhodné ke stavění', `${cislo((1 - spatne.size / g.quads.length) * 100)} %`); }
    else for (const [k, x] of krajinou.bilance()) row(k, cislo(x, 1));
    $('mereni').replaceChildren(list);
    return;
  }
  row('Buněk', cislo(m.bunek));
  row('Úhly', `${cislo(m.min)}° až ${cislo(m.max)}°`);
  row('Průměrně od pravého úhlu', `${cislo(m.odchylka, 1)}°`);
  row('Největší : nejmenší buňka', `${cislo(m.plochy, 1)} : 1`);
  row('Uzly bez 4 hran', `${cislo((1 - (m.uzly[4] ?? 0) / all) * 100)} %`);
  row('Vhodné pro dům', `${cislo(m.vhodne * 100)} %`);
  row('Domů', cislo(new Set(mesto.dum.filter((x) => x >= 0)).size));
  if (m.spatne > 0) row('Vmáčklé buňky', cislo(m.spatne), true);
  if (krive > 0) row('Domy s překříženou zdí', cislo(krive), true);
  if (g.mira < 1) row('Deformace zmírněna na', g.mira === 0 ? 'nic' : `${cislo(g.mira * 100)} %`, true);
  $('mereni').replaceChildren(list);
}

// ---- Místní křivosti ----
/** Vybraná místní úprava; null = klikání staví zkušební domy. */
let mistni: DruhMistni | null = null;
const kruh = { r: 4, s: 0.6, prstencu: 1 };
const nahled = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#b5532f', depthTest: false, transparent: true }));
nahled.renderOrder = 4;
nahled.visible = nahled.frustumCulled = false;
S.scene.add(nahled);
let tazeni: Bod | null = null;
let novyKrok: { u: Mistni; vysledek: Vysledek } | null = null;
let nahledKlic = '';
/** Místo na síti pod myší. */
const misto = (e: PointerEvent): Bod | null => S.zem(e)?.bod ?? null;
function skryjNahled(): void { nahled.visible = false; nahledKlic = ''; novyKrok = null; draw(); }
/** Ukáže, jak by síť po úpravě vypadala; samotná síť se změní až puštěním tlačítka. */
function zkusMistni(e: PointerEvent): void {
  const m = misto(e);
  if (!mistni || !m) { if (!tazeni) skryjNahled(); return; }
  const tah = TAZENE.has(mistni);
  const od = tah && tazeni ? tazeni : m;
  const s = mistni === 'smycka' ? kruh.prstencu : e.shiftKey ? -kruh.s : kruh.s;
  const u: Mistni = { druh: mistni, po: ctiRozsireni(v.rozsireni).length, x: na(od[0]), z: na(od[1]), r: kruh.r, s, x2: na(m[0]), z2: na(m[1]) };
  S.ukazKruh(od, kruh.r, (x, z) => krajina.vyskaMista(x, z));
  if (tah && !tazeni) { nahled.visible = false; novyKrok = null; return; }
  const klic = JSON.stringify(u);
  if (klic === nahledKlic) return;
  nahledKlic = klic;
  const vysledek = uprava(g, u);
  novyKrok = { u, vysledek };
  const l: number[] = [];
  const n = vysledek.g;
  const [cx, cz, dosah] = [(u.x + u.x2) / 2, (u.z + u.z2) / 2, kruh.r * 2.6 + 3 + Math.hypot(u.x2 - u.x, u.z2 - u.z) / 2];
  // Výška se bere z dosavadní země, nové body žádnou vlastní nemají.
  const y = n.P.map(([x, z]) => (Math.hypot(x - cx, z - cz) < dosah ? krajina.vyskaMista(x, z) + 0.06 : NaN));
  n.quads.forEach((q, i) => q.forEach((a, k) => { const b = q[(k + 1) % 4]!; if (n.sousedi[i]![k]! > i || Number.isNaN(y[a]!) || Number.isNaN(y[b]!)) return; l.push(n.P[a]![0], y[a]!, n.P[a]![1], n.P[b]![0], y[b]!, n.P[b]![1]); }));
  if (tah && mistni !== 'tah') l.push(u.x, krajina.vyskaMista(u.x, u.z) + 0.1, u.z, u.x2, krajina.vyskaMista(u.x2, u.z2) + 0.1, u.z2);
  nahled.geometry.dispose();
  nahled.geometry = new THREE.BufferGeometry();
  nahled.geometry.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
  nahled.visible = l.length > 0;
  draw();
}
const seznamMistnich = (): Mistni[] => ctiMistni(v.mistni);
function zmenMistni(l: Mistni[]): void { v.mistni = pisMistni(l); upravy.clear(); obnov(true); panel(); }
function pridejMistni(): void {
  const k = novyKrok;
  skryjNahled();
  if (!k || (TAZENE.has(k.u.druh) && Math.hypot(k.u.x2 - k.u.x, k.u.z2 - k.u.z) < 0.3)) return;
  if (k.vysledek.sila === 0) { hlas(k.vysledek.proc ?? 'Tady to nejde.'); return; }
  posledniTah = -Infinity;
  zmenMistni([...seznamMistnich(), k.u]);
  hlas(k.vysledek.sila < 0.95 ? `Použilo se ${Math.round(k.vysledek.sila * 100)} % síly, víc by buňky překlopilo.` : '');
}
/** Karta místních úprav: nástroje, dosah a síla, seznam hotových úprav. */
function mistniVolby(): HTMLElement[] {
  const l = seznamMistnich();
  const dlazdice = (druh: DruhMistni | null, name: string, klic: string): HTMLElement => {
    const b = tlacitko('', () => { mistni = druh; skryjNahled(); S.ukaz(g, []); hlas(''); panel(); });
    b.append(image(picture(klic) ?? ''), name);
    b.ariaPressed = `${mistni === druh}`;
    if (mistni === druh) b.className = 'je';
    return b;
  };
  return [
    napoveda('Začni třeba od rovných čtverců a ohýbej je jen tam, kde chceš. Čáry pod myší ukazují, jak bude síť vypadat.'),
    el('div', { className: 'tlacitka' }, tlacitko('Začít od rovných čtverců', () => { zapamatuj(); minule = null; v = uprav({ zaklad: 'ctverce', tvar: 'ctverec', velikost: v.velikost, seminko: v.seminko }); mistni ??= 'vir'; upravy.clear(); obnov(true); panel(); pohled(true); })),
    el('div', { className: 'nastroje ikony' }, dlazdice(null, 'Zkušební domy', 'zastavba.mestska'), ...(Object.entries(MISTNI) as [DruhMistni, readonly [string, string]][]).map(([id, [name]]) => dlazdice(id, name, `krivost.${id}`))),
    ...(mistni ? [
      napoveda(MISTNI[mistni][1]),
      posuvnik('Dosah', MEZE_MISTNICH.r, kruh.r, (n) => { kruh.r = n; }, (n) => cislo(n, 1)),
      mistni === 'smycka' ? posuvnik('Kolik ulic', MEZE_MISTNICH.prstencu, kruh.prstencu, (n) => { kruh.prstencu = n; }) : mistni === 'tah' ? '' : posuvnik('Síla', MEZE_MISTNICH.s, kruh.s, (n) => { kruh.s = n; }),
    ].filter((x): x is HTMLElement => x !== '') : [napoveda('Klik na síť přidá zkušebnímu domu podlaží.')]),
    ...(l.length > 0 ? [el('h2', { textContent: `Hotové úpravy (${l.length})` }), el('ol', { className: 'upravy' }, ...l.map((u, i) => {
      const pryc = tlacitko('✕', () => zmenMistni(l.filter((_, k) => k !== i)));
      pryc.title = pryc.ariaLabel = `Zrušit úpravu ${i + 1}: ${MISTNI[u.druh][0]}`;
      const li = el('li', {}, image(picture(`krivost.${u.druh}`) ?? ''), el('span', { textContent: MISTNI[u.druh][0] }), pryc);
      li.onpointerenter = () => S.ukazKruh([u.x, u.z], u.r, (x, z) => krajina.vyskaMista(x, z));
      li.onpointerleave = () => S.ukaz(g, []);
      return li;
    })), el('div', { className: 'tlacitka' }, tlacitko('Zrušit všechny místní úpravy', () => zmenMistni([])))] : []),
  ];
}

// ---- Nová krajina ----
const krajinaVoleb = landscapeOf('ostrov', 1);
const novaSit: NovaSit = { nova: false, zaklad: 'ctverce', tvar: 'ctverec', velikost: 14 };
/** Tentýž generátor a dialog jako ve hře; rostliny se tu nekreslí, editor drží jen tvar země. */
function hostKrajiny(): LandHost {
  const velikost = velikostSite(novaSit, () => ({ v, g }));
  return {
    rules, land: krajinaVoleb, size: velikost.size, ground: velikost.ground, plants: false,
    create() {
      zapamatuj();
      if (velikost.sit() !== g) { v = velikost.volby(); g = velikost.sit(); upravy.clear(); }
      const { teren: t, koryto } = krajinaNaSit(krajinaVoleb, g, rules);
      teren = { ...t, dest: teren.dest, vsak: teren.vsak, vypar: teren.vypar, teplota: teren.teplota, obdobi: teren.obdobi, cas: teren.cas, plyne: teren.plyne };
      vzor = { g, t: teren };
      minule = null;
      obnov(true); krajina.namoc(koryto, 0.3); panel(); pohled(false);
    },
    standing: () => stojici(krajina, () => false), replant: () => {},
  };
}
const novaKrajina = (): HTMLElement => { const b = tlacitko('Nová mapa a krajina…', () => openLandDialog(hostKrajiny())); b.className = 'velke'; b.prepend(image(picture('mapa.nova') ?? '')); return b; };

// ---- Klikání ----
const bunka = (e: PointerEvent): number => S.bunka(g, e, houses);
let from: Bod | null = null;
const platno = S.renderer.domElement;
// Dřív než otáčení kamery: s nástrojem krajiny patří levé tlačítko jemu.
platno.addEventListener('pointerdown', (e) => {
  from = [e.clientX, e.clientY];
  if (karta === 'krivost' && mistni && e.button === 0) {
    tazeni = misto(e);
    S.orbit.mouseButtons.LEFT = tazeni ? null : THREE.MOUSE.ROTATE;
    if (tazeni) { from = null; zkusMistni(e); }
    return;
  }
  const n = nastroj();
  const jeho = n !== null && e.button === 0 && krajinou.dolu(n, e);
  S.orbit.mouseButtons.LEFT = jeho ? null : THREE.MOUSE.ROTATE;
  if (jeho) from = null;
}, { capture: true });
addEventListener('pointerup', () => { krajinou.nahoru(); if (tazeni) { tazeni = null; pridejMistni(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape') krajinou.zrus(); if (e.key === 'Escape' && tazeni) { tazeni = null; skryjNahled(); } });
platno.addEventListener('pointercancel', () => { krajinou.zrus(); tazeni = null; skryjNahled(); });
platno.addEventListener('pointerleave', () => { if (!tazeni) skryjNahled(); });
platno.addEventListener('pointermove', (e) => {
  const n = nastroj();
  if (n !== null) { if (e.buttons === 0 || krajinou.tahne) krajinou.posun(n, e); return; }
  if (mistni) { if (e.buttons === 0 || tazeni) zkusMistni(e); return; }
  const i = e.buttons === 0 ? bunka(e) : -1;
  S.ukaz(g, i < 0 ? [] : [i]);
});
platno.addEventListener('pointerup', (e) => {
  if (!from || mistni || karta !== 'krivost' || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5 || e.button !== 0) return;
  const i = bunka(e);
  if (i < 0) return;
  zapamatuj();
  upravy.set(i, e.shiftKey ? (mesto.ulice.has(i) ? 0 : -1) : e.altKey ? 0 : (Math.max(0, mesto.podlazi[i]!) + 1) % 5);
  obnov(false);
});

// ---- Ovládání ----
const NAPOVEDA: Record<Volby['zaklad'], string> = {
  ctverce: 'Obyčejné čtverce. Zajímavé začnou být až s deformacemi.',
  mix: 'Část čtverců se rozřízne úhlopříčkou a trojúhelníky se náhodně spojí přes původní hrany. Plynulý přechod od dnešní mřížky k Townscraperu.',
  townscraper: 'Trojúhelníky se náhodně spojí do dvojic a každý útvar se rozdělí na čtyřúhelníky. Záplaty drží rovné švy, takže se dá skládat donekonečna.',
  dlazba: 'Pravidelný vzor z mnohoúhelníků rozdělených na čtyřúhelníky.',
  kruhy: 'Prstence kolem náměstí; kde by buňky byly moc široké, přibudou ulice.',
  bunky: 'Velké buňky s pěti až sedmi stranami, uvnitř skoro čtvercová mřížka.',
};
const JEN: Record<Volby['zaklad'], (keyof Volby)[]> = { ctverce: [], mix: ['zachovat', 'slucovat', 'smer', 'uhel'], townscraper: ['slucovat', 'smer', 'uhel', 'zaplata'], dlazba: ['dlazba', 'posun'], kruhy: ['ramena', 'roztec'], bunky: ['bunky', 'hrana'] };
const SEZNAMY: Record<string, Record<string, string>> = { zaklad: ZAKLADY, tvar: TVARY, dlazba: DLAZBY, bunky: BUNKY, okraj: OKRAJE, rezim: REZIMY, strecha: STRECHY };
const otevrene = new Set(['Místní úpravy', 'Ukázky', 'Základ', 'Hotové terény', 'Nastavení vody']);
const sekce = sekceS(otevrene);

/** Řádek s posuvníkem nebo seznamem; mřížka po změně zahodí ruční úpravy, protože buňky mají jiná čísla. */
function radek<T extends object>(o: T, k: keyof T & string, domy: boolean): HTMLElement {
  const zmena = (): void => { if (!domy) upravy.clear(); obnov(!domy); };
  const list = SEZNAMY[k];
  if (list) {
    const s = el('select', { ariaLabel: NAZVY[k]! }, ...Object.entries(list).map(([id, name]) => el('option', { value: id, textContent: name, selected: o[k] === id })));
    s.onchange = () => { (o as Record<string, unknown>)[k] = s.value; if (k === 'rezim') upravy.clear(); zmena(); panel(); };
    return el('label', { className: 'radek' }, NAZVY[k]!, s);
  }
  const [min, max, step] = (domy ? MEZE_DOMU : MEZE)[k as never] as readonly [number, number, number];
  const pct = max === 1 && step < 1;
  const text = (): string => (pct ? `${Math.round((o[k] as number) * 100)} %` : cislo(o[k] as number, step < 0.1 ? 2 : step < 1 ? 1 : 0));
  const out = el('output', { textContent: text() });
  const s = el('input', { type: 'range', min: `${min}`, max: `${max}`, step: `${step}` });
  s.value = `${o[k]}`;
  s.oninput = () => { (o as Record<string, unknown>)[k] = Number(s.value); out.textContent = text(); zmena(); };
  // Dvojklik vrátí výchozí hodnotu.
  s.ondblclick = () => { (o as Record<string, unknown>)[k] = (domy ? VYCHOZI_DOMY : VYCHOZI)[k as never]; panel(); zmena(); };
  return el('label', { className: 'radek' }, NAZVY[k]!, s, out);
}
let zprava = '';
let ticho = 0;
function hlas(text: string): void { clearTimeout(ticho); zprava = text; $('zprava').textContent = text; $('hlaska').textContent = text; $('hlaska').hidden = text === ''; if (text) ticho = window.setTimeout(() => { $('hlaska').hidden = true; }, 6000); }
function pouzij(x: unknown): void { zapamatuj(); nacti(x); obnov(true); panel(); pohled(false); }
/** Nástroje krajiny mají stejné ikony jako ve hře. */
const IKONY = { zvednout: 'raise', snizit: 'lower', srovnat: 'level', vyhladit: 'smooth', kopec: 'hill', hory: 'massif', koryto: 'gully', povrch: 'soil', jezero: 'lake', pramen: 'source', vysusit: 'drain' } as const satisfies Record<NastrojKrajiny, ToolId>;
/** Karty Terén a Voda: mřížka nástrojů a volby toho vybraného. */
function sadaNastroju(k: 'teren' | 'voda'): HTMLElement[] {
  const l = Object.entries(k === 'teren' ? NASTROJE_TERENU : NASTROJE_VODY);
  return [
    el('div', { className: 'nastroje ikony' }, ...l.map(([id, name]) => { const b = tlacitko(name, () => { (nastroje[k] as string) = id; hlas(''); panel(); }); b.prepend(image(iconSvg(IKONY[id as keyof typeof IKONY]))); b.ariaPressed = `${nastroje[k] === id}`; if (nastroje[k] === id) b.className = 'je'; return b; })),
    el('h2', { textContent: Object.fromEntries(l)[nastroje[k]]! }), ...krajinou.volby(nastroje[k]), el('p', {}),
  ];
}
function panel(): void {
  const scroll = $('panel').scrollTop;
  const same = (p: Partial<Volby>): boolean => JSON.stringify(diff({ ...v, seminko: VYCHOZI.seminko }, VYCHOZI)) === JSON.stringify(diff({ ...VYCHOZI, ...p }, VYCHOZI));
  const jmeno = el('input', { type: 'text', placeholder: 'Název varianty', ariaLabel: 'Název varianty' });
  jmeno.style.flex = '1 1 120px';
  const soubor = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  soubor.onchange = async () => { const f = soubor.files?.[0]; if (!f) return; try { pouzij(JSON.parse(await f.text())); hlas(`Načteno: ${f.name}`); } catch { hlas('Soubor není platné nastavení mřížky.'); } };
  $('panel').replaceChildren(
    el('a', { className: 'zpet', href: './index.html', textContent: '← Úvodní stránka' }),
    el('h1', { textContent: 'Editor křivostí a terénu' }),
    el('a', { className: 'hrat', href: './mesto.html', textContent: 'Stavět na téhle mapě', onclick: (e: MouseEvent) => { (e.currentTarget as HTMLAnchorElement).href = `./mesto.html#${encodeURIComponent(JSON.stringify({ mrizka: diff(v, VYCHOZI), ...terenZapis() }))}`; } }),
    napoveda('Domy, cesty a hradby podle pravidel hry na mapě, kterou tu vidíš.'),
    el('a', { className: 'zpet', href: './hra.html?krivost=1', textContent: 'Klasická hra na ohnuté mapě', title: 'Do hry se přenesou jen deformace. Základ tam zůstane čtvercový a terén z editoru se nepřenese.', onclick: (e: MouseEvent) => { (e.currentTarget as HTMLAnchorElement).href = `./hra.html?krivost=${encodeURIComponent(JSON.stringify(zapisKrivost(naMapu(v))))}`; } }),
    el('div', { className: 'karty', role: 'group', ariaLabel: 'Co upravit' }, ...(Object.entries(KARTY) as [keyof typeof KARTY, string][]).map(([id, name]) => { const b = tlacitko(name, () => { karta = id; S.ukaz(g, []); hlas(''); panel(); tabulka(); }); b.ariaPressed = `${karta === id}`; if (karta === id) b.className = 'je'; return b; })),
    el('div', { className: 'tlacitka' }, zpetTlacitko, znovuTlacitko), novaKrajina(),
    ...(karta === 'teren' ? [...sadaNastroju('teren'),
      sekce('Hotové terény', napoveda('Nahradí celý terén i s jezery a prameny. Tlačítko Zpět ho vrátí. Další krajiny dělá tlačítko Nová mapa a krajina.'), el('div', { className: 'tlacitka' }, ...Object.entries(UKAZKY_TERENU).map(([name, f]) => tlacitko(name, () => novyTeren(f(vystred(g)))))))]
      : karta === 'voda' ? [...sadaNastroju('voda'), sekce('Nastavení vody', ...krajinou.nastaveniVody())] : [
    sekce('Místní úpravy', ...mistniVolby()),
    sekce('Ukázky', el('div', { className: 'predvolby' }, ...Object.entries(PREDVOLBY).map(([name, p]) => { const b = tlacitko(name, () => { v = uprav({ ...p, seminko: v.seminko }); upravy.clear(); obnov(true); panel(); pohled(false); }); b.prepend(obrazek(name, p)); if (same(p)) b.classList.add('je'); return b; }))),
    sekce('Základ', radek(v, 'zaklad', false), napoveda(NAPOVEDA[v.zaklad]), ...JEN[v.zaklad].filter((k) => k !== 'posun' || v.dlazba === 'cihly').map((k) => radek(v, k, false)), radek(v, 'tvar', false), radek(v, 'velikost', false), radek(v, 'deleni', false), radek(v, 'seminko', false),
      el('div', { className: 'tlacitka' }, tlacitko('Zkusit jiné semínko', () => { v.seminko = 1 + (v.seminko % 999); upravy.clear(); obnov(true); panel(); }))),
    sekce('Zvětšit mapu', napoveda('Přidá buňky za okraj, dosavadní se nepohnou.'), posuvnik('O kolik dílků', KOLIK, kolik, (n) => { kolik = n; }),
      el('div', { className: 'tlacitka' }, ...(Object.entries(SMERY) as [Smer, string][]).map(([s, name]) => tlacitko(name[0]!.toUpperCase() + name.slice(1), () => zvetsi(s))),
        ...(v.rozsireni ? [tlacitko('Bez rozšíření', () => { v.rozsireni = ''; upravy.clear(); obnov(true); panel(); })] : []))),
    sekce('Deformace', ...DEFORMACE.map((k) => radek(v, k, false)), el('div', { className: 'tlacitka' }, tlacitko('Bez deformací', () => { for (const k of DEFORMACE) v[k] = VYCHOZI[k]; upravy.clear(); obnov(true); panel(); }))),
    sekce('Uvolnění ke čtvercům', napoveda('Po deformaci se buňky samy srovnávají. Málo kroků nechá tvar, hodně kroků ho vyhladí.'), radek(v, 'uvolnit', false), radek(v, 'sila', false), radek(v, 'stejne', false), radek(v, 'okraj', false)),
    sekce('Domy', napoveda('Klik přidá podlaží, Shift + klik ulici, Alt + klik smaže.'), radek(d, 'rezim', true), ...(d.rezim === 'ulice' ? [radek(d, 'ulic', true)] : []), ...(d.rezim === 'nic' ? [] : [radek(d, 'podlazi', true), radek(d, 'delka', true), radek(d, 'hustota', true)]), radek(d, 'odstup', true), radek(d, 'strecha', true),
      el('div', { className: 'tlacitka' }, tlacitko('Zahodit ruční úpravy', () => { zapamatuj(); upravy.clear(); obnov(false); panel(); }))),
      ]),
    sekce('Uložit a načíst', el('div', { className: 'tlacitka' }, jmeno, tlacitko('Uložit', () => { const n = jmeno.value.trim(); if (!n) { hlas('Nejdřív variantu pojmenuj.'); jmeno.focus(); return; } localStorage.setItem(POLICE, JSON.stringify({ ...police<Ulozene>(POLICE), [n]: stav() })); zprava = `Uloženo: ${n}`; panel(); })),
      ...Object.entries(police<Ulozene>(POLICE)).map(([n, s]) => el('div', { className: 'tlacitka ulozene' }, el('span', {}, n), tlacitko('Načíst', () => { pouzij(s); hlas(`Načteno: ${n}`); }), tlacitko('Smazat', () => { const p = police<Ulozene>(POLICE); delete p[n]; localStorage.setItem(POLICE, JSON.stringify(p)); panel(); }))),
      el('div', { className: 'tlacitka' }, tlacitko('Stáhnout nastavení', () => stahni('mrizka.json', JSON.stringify(stav(), null, 1))), tlacitko('Načíst ze souboru', () => soubor.click()), soubor,
        tlacitko('Stáhnout síť', () => stahni('sit.json', JSON.stringify({ nastaveni: stav(), body: g.P.map((p) => p.map((c) => Math.round(c * 1e4) / 1e4)), bunky: g.quads, sousedi: g.sousedi, urovne: [...teren.urovne] })))),
      el('p', { className: 'napoveda', id: 'zprava', textContent: zprava })),
  );
  $('panel').scrollTop = scroll;
}
function lista(): void {
  const s = el('select', { ariaLabel: 'Obarvení buněk' }, ...Object.entries(OBARVENI).map(([k, t]) => el('option', { value: k, textContent: t })));
  s.onchange = () => { obarveni = s.value as keyof typeof OBARVENI; obnov(false); };
  const box = (text: string, on: boolean, f: (on: boolean) => void): HTMLElement => { const c = el('input', { type: 'checkbox', checked: on }); c.onchange = () => { f(c.checked); draw(); }; return el('label', {}, c, ` ${text}`); };
  $('lista').append(tlacitko('Shora', () => pohled(true)), tlacitko('Šikmo', () => pohled(false)), s, box('Domy', true, (on) => { ukazDomy = on; obnov(false); }), box('Čáry', true, (on) => { lines.visible = on; }), box('Nepravidelné uzly', false, (on) => { uzly = on; obnov(false); }));
}

// Pro zkoušení z konzole prohlížeče.
Object.assign(window, { sit: { bunka, camera: S.camera, orbit: S.orbit, voda, get krajina() { return krajina; }, get teren() { return teren; }, get mrizka() { return g; }, get mesto() { return mesto; }, obnov } });

$('panel').append(napoveda('Načítám pravidla hry…'));
loadRules().then((r) => {
  rules = r;
  let x: unknown = {};
  try { x = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}'); } catch { /* Poškozená adresa: začne se od výchozího. */ }
  nacti(x);
  lista();
  panel();
  obnov(true);
  pohled(false);
}, (e: unknown) => { $('panel').replaceChildren(el('a', { className: 'zpet', href: './index.html', textContent: '← Úvodní stránka' }), napoveda(`Pravidla hry se nepodařilo načíst. ${String(e)}`)); });
