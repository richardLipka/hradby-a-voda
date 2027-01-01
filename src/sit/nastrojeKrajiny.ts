import { pics, picture } from '../ui/pictures';
import { segments } from '../ui/fields';
import { pit } from '../sim/lakes';
import { massifOptions } from '../ui/massifOptions';
import { bareRock, type Massif, massifLevels, massifOf, MASSIFS, massifSize, ROCK, SQUASHED } from '../sim/massif';
import { LEVEL_H, MAX_LEVEL, MIN_LEVEL } from '../sim/constants';
import type { MoundForm } from '../sim/shaping';
import type { Rules } from '../sim/rules';
import type { Mrizka } from './generator';
import { type Krajina, MEZE_PRAMENE, OKOLI, type Teren, uroven } from './krajina';
import { caryTvaru } from './velkeTvary';
import { cislo, el, napoveda, posuvnik, tlacitko, vyber, zaskrtni } from './prvky';
import type { Scena } from './scena';
import type { Bod } from './sit';
import { bunkyVObdelniku, cestaUzlu, koryto, pridejKopec, sousedniUzly, uzlyKolem, vyhlad } from './tvarovani';
import type { VodaScena } from './vodaScena';

/** Nástroje terénu a vody, společné editoru křivostí a stavění města. */
export const NASTROJE_TERENU = { zvednout: 'Zvednout', snizit: 'Snížit', srovnat: 'Srovnat', vyhladit: 'Vyhladit', kopec: 'Kopec', hory: 'Hory a údolí', koryto: 'Koryto', povrch: 'Povrch' } as const;
export const NASTROJE_VODY = { jezero: 'Jezero', pramen: 'Pramen', vysusit: 'Vysušit' } as const;
export type NastrojKrajiny = keyof typeof NASTROJE_TERENU | keyof typeof NASTROJE_VODY;
export const jeKrajina = (n: string): n is NastrojKrajiny => n in NASTROJE_TERENU || n in NASTROJE_VODY;

export interface Hostitel {
  readonly S: Scena; readonly voda: VodaScena; readonly rules: Rules;
  readonly g: Mrizka; readonly teren: Teren; readonly krajina: Krajina;
  /** Těsně před změnou, kvůli kroku zpět. */ pred(): void;
  /** Po změně; hotovo = false během tažení. */ po(co: 'zem' | 'voda', hotovo: boolean): void;
  hlas(text: string): void; panel(): void;
}
const FORMY: [MoundForm, string][] = [['dome', 'oblý'], ['cone', 'rovné svahy'], ['peak', 'špičatý']];
const RYCHLOSTI: [number, string][] = [[0, 'stojí'], [1, 'běžná'], [2, 'dvojnásobná'], [4, 'čtyřnásobná']];
const TAZENI = 'Kamera se s tímhle nástrojem otáčí pravým tlačítkem.';
const metry = (n: number): string => cislo(n * LEVEL_H, 1);

export class NastrojeKrajiny {
  // Nastavení; ve městě ho vyplňuje společné menu.
  stetec = 1.2;
  /** O kolik úrovní mění zem Zvednout a Snížit. */ krok = 1;
  /** Cílová úroveň nástroje Srovnat; null = podle začátku tahu. */ cil: number | null = null;
  kopec = { radius: 5, height: 4, flat: 0.2, form: 'dome' as MoundForm };
  /** Velký tvar krajiny; ve městě je to přímo nastavení z menu. */ hory: Massif = massifOf('mountain');
  koryto = { hloubka: 2, siroke: false };
  puda = '';
  jezero = { zpusob: 'okraj' as 'okraj' | 'hladina' | 'vyhloubit', hladina: 1, polomer: 3, hloubka: 3 };
  vydatnost = 0.6;
  // Právě probíhající tah.
  private tah: { zaklad: Int8Array; hotove: Set<number>; kopec: Map<number, number>; uroven: number; start: number; cesta: number[]; puda: Map<number, string>; /** Srovnat vybírá plochu a zem změní až po puštění. */ plocha: { od: Bod; bunky: number[] } | null; /** Hory a údolí vzniknou také až po puštění. */ hory: { od: Bod; po: Bod } | null } | null = null;
  private tvar: { klic: string; co: ReturnType<NastrojeKrajiny['pohori']> } | null = null;
  private okoli: { g: Mrizka; l: number[][] } | null = null;
  private pod = -2;

  constructor(private readonly h: Hostitel) {}

  /** Začne tah; false = myš na zem nemíří. */
  dolu(n: NastrojKrajiny, e: PointerEvent): boolean {
    const { h } = this;
    const m = h.S.zem(e);
    if (!m) return false;
    if (n in NASTROJE_VODY) { if (m.bunka >= 0) this.klik(n as keyof typeof NASTROJE_VODY, m.bunka, e.altKey); return true; }
    if (n !== 'srovnat' && n !== 'hory') h.pred();
    const u = uzlyKolem(h.g, m.bod, 0)[0]!;
    this.tah = { zaklad: h.teren.urovne.slice(), hotove: new Set(), kopec: new Map(), uroven: h.teren.urovne[u]!, start: u, cesta: [u], puda: new Map(h.teren.pudy), plocha: n === 'srovnat' ? { od: m.bod, bunky: [] } : null, hory: n === 'hory' ? { od: m.bod, po: m.bod } : null };
    this.tahni(n, m.bod, e.altKey);
    return true;
  }
  posun(n: NastrojKrajiny, e: PointerEvent): void {
    const m = this.h.S.zem(e);
    if (this.tah) { if (m) this.tahni(n, m.bod, e.altKey); return; }
    this.nahled(n, m);
  }
  nahoru(): void {
    const { tah, h } = this;
    if (!tah) return;
    this.tah = null;
    if (tah.hory) { this.postavHory(tah.hory.od, tah.hory.po); return; }
    if (tah.plocha) {
      h.S.ukaz(h.g, []);
      const cil = this.cil ?? tah.uroven;
      const uzly = [...new Set(tah.plocha.bunky.flatMap((b) => h.g.quads[b]!))].filter((i) => h.teren.urovne[i] !== cil);
      if (uzly.length === 0) return;
      h.pred();
      for (const i of uzly) h.teren.urovne[i] = cil;
    }
    h.po('zem', true);
  }
  /** Zahodí vybranou plochu; ostatní tahy už zem změnily a jen skončí. */
  zrus(): void { if (this.tah?.plocha || this.tah?.hory) { this.tah = null; this.h.S.ukaz(this.h.g, []); } else this.nahoru(); }
  get tahne(): boolean { return this.tah !== null; }

  /** Co by na tomhle místě vzniklo; počítá se znovu, jen když se něco změní. */
  private pohori(od: Bod, po: Bod): { uzly: Map<number, number>; skala: number[]; nizko: boolean } | string {
    const { g, teren, rules } = this.h;
    const r = massifLevels(this.hory, g.P, teren.urovne, od, po);
    return typeof r === 'string' ? r : { uzly: r.levels, skala: this.hory.rock && rules.soils[ROCK] ? bareRock(g.quads, teren.urovne, r.levels) : [], nizko: r.low };
  }
  private nahledHor(od: Bod, po: Bod): void {
    const { S, g, teren, krajina } = this.h;
    const [a, b] = [od, po].map(([x, z]): Bod => [Math.round(x * 4) / 4, Math.round(z * 4) / 4]) as [Bod, Bod];
    const klic = JSON.stringify([this.hory, a, b]);
    if (this.tvar?.klic !== klic) this.tvar = { klic, co: this.pohori(a, b) };
    const { co } = this.tvar;
    if (typeof co === 'string') S.ukazKruh(po, this.hory.radius, (x, z) => krajina.vyskaMista(x, z)); else S.cary(caryTvaru(g, teren, co), true);
  }
  private postavHory(od: Bod, po: Bod): void {
    const { h } = this;
    this.tvar = null;
    h.S.ukaz(h.g, []);
    const co = this.pohori(od, po);
    if (typeof co === 'string') { h.hlas(co); return; }
    h.pred();
    for (const [i, l] of co.uzly) h.teren.urovne[i] = l;
    for (const b of co.skala) h.teren.pudy.set(b, ROCK);
    this.hory.radius = massifSize(this.hory, od, po).radius;
    this.hory.seed++;
    h.po('zem', true);
    h.panel();
    h.hlas(co.nizko ? SQUASHED : `${MASSIFS[this.hory.kind].name}: hotovo.`);
  }

  private nahled(n: NastrojKrajiny, m: { bunka: number; bod: Bod } | null): void {
    const { S, g, krajina } = this.h;
    if (!m) { this.pod = -2; S.ukaz(g, []); return; }
    if (n === 'jezero' && this.jezero.zpusob !== 'vyhloubit') {
      if (m.bunka === this.pod) return;
      this.pod = m.bunka;
      const r = m.bunka < 0 ? 'mimo' : krajina.zkusNapustit(m.bunka, this.jezero.zpusob === 'hladina' ? this.jezero.hladina : null);
      if (typeof r === 'string') S.ukaz(g, m.bunka < 0 ? [] : [m.bunka], false); else S.ukaz(g, r.bunky, true, r.hladina);
      return;
    }
    this.pod = -2;
    if (n === 'hory') { this.tvar = null; this.nahledHor(m.bod, m.bod); return; }
    if (n === 'srovnat' || n === 'pramen' || n === 'vysusit') { S.ukaz(g, m.bunka < 0 ? [] : [m.bunka]); return; }
    const r = n === 'kopec' ? this.kopec.radius : n === 'jezero' ? this.jezero.polomer : n === 'koryto' ? 0.5 : Math.max(0.35, this.stetec);
    S.ukazKruh(m.bod, r, (x, z) => krajina.vyskaMista(x, z));
  }

  private tahni(n: NastrojKrajiny, bod: Bod, alt: boolean): void {
    const { h } = this;
    const t = this.tah!;
    const { urovne, pudy } = h.teren;
    if (t.hory) { t.hory.po = bod; this.nahledHor(t.hory.od, bod); return; }
    if (t.plocha) {
      const { S, g } = h;
      const d = S.camera.position.clone().sub(S.orbit.target);
      const kraje = [t.plocha.od, bod].map(([x, z]) => S.bunkaV(g, x, z)).filter((b) => b >= 0);
      t.plocha.bunky = [...new Set([...bunkyVObdelniku(g, t.plocha.od, bod, Math.atan2(d.x, d.z)), ...kraje])];
      S.ukaz(g, t.plocha.bunky, true, (this.cil ?? t.uroven) * LEVEL_H);
      return;
    }
    const kolem = (): number[] => uzlyKolem(h.g, bod, this.stetec).filter((i) => !t.hotove.has(i));
    if (n === 'zvednout' || n === 'snizit') for (const i of kolem()) { t.hotove.add(i); urovne[i] = uroven(t.zaklad[i]! + ((n === 'zvednout') !== alt ? this.krok : -this.krok)); }
    else if (n === 'vyhladit') { const l = kolem(); for (const i of l) t.hotove.add(i); vyhlad(h.g, urovne, l); }
    else if (n === 'kopec') { pridejKopec(h.g, t.kopec, { ...this.kopec, height: alt ? -this.kopec.height : this.kopec.height }, bod); for (const [i, l] of t.kopec) urovne[i] = uroven(t.zaklad[i]! + Math.round(l)); }
    else if (n === 'koryto') {
      const c = uzlyKolem(h.g, bod, 0)[0]!;
      if (this.okoli?.g !== h.g) this.okoli = { g: h.g, l: sousedniUzly(h.g) };
      const konec = t.cesta[t.cesta.length - 1]!;
      if (c === konec && t.cesta.length > 1) return;
      if (c !== konec) t.cesta.push(...cestaUzlu(h.g, this.okoli.l, konec, c).slice(1));
      urovne.set(t.zaklad);
      koryto(h.g, urovne, t.cesta, this.koryto.hloubka, this.koryto.siroke);
    } else if (n === 'povrch') {
      const prvni = Object.keys(h.rules.soils)[0]!;
      const id = alt || this.puda === '' ? prvni : this.puda;
      h.g.quads.forEach((q, b) => { const [x, z] = [0, 1].map((c) => q.reduce((s, p) => s + h.g.P[p]![c]!, 0) / 4) as Bod; if (Math.hypot(x - bod[0], z - bod[1]) <= Math.max(0.6, this.stetec)) { if (id === prvni) pudy.delete(b); else pudy.set(b, id); } });
    }
    h.po('zem', false);
  }

  private klik(n: keyof typeof NASTROJE_VODY, b: number, alt: boolean): void {
    const { h } = this;
    const { teren, krajina } = h;
    this.pod = -2;
    if (n === 'vysusit' || alt) {
      h.pred();
      if (teren.prameny.delete(b)) { h.po('voda', true); h.hlas('Pramen je pryč.'); return; }
      const v = krajina.vysus(b);
      h.po('voda', true);
      h.hlas(v > 0.001 ? `Vypuštěno ${cislo(v, 1)} krychlí vody.` : 'Tady voda není.');
      return;
    }
    if (n === 'pramen') {
      h.pred();
      if (teren.prameny.get(b) === this.vydatnost) teren.prameny.delete(b); else teren.prameny.set(b, this.vydatnost);
      h.po('voda', true);
      return;
    }
    h.pred();
    const { zpusob, hladina, polomer, hloubka } = this.jezero;
    if (zpusob === 'vyhloubit') {
      const [x, z] = [0, 1].map((c) => h.g.quads[b]!.reduce((s, p) => s + h.g.P[p]![c]!, 0) / 4) as Bod;
      const stred = uzlyKolem(h.g, [x, z], 0)[0]!;
      for (const [i, l] of pit(teren.urovne, (i) => Math.hypot(h.g.P[i]![0] - x, h.g.P[i]![1] - z), stred, polomer, hloubka)) teren.urovne[i] = uroven(l);
      h.po('zem', true);
    }
    const r = h.krajina.napust(b, zpusob === 'hladina' ? hladina : null);
    h.po('voda', true);
    h.hlas(typeof r === 'string' ? r : `Jezero má ${cislo(r.objem, 1)} krychlí vody a hladinu ve výšce ${cislo(r.hladina, 1)}.${r.snizeno ? ' Výš ji břeh neudrží.' : ''}`);
  }

  // ---------------------------------------------------------------- panel

  volby(n: NastrojKrajiny): HTMLElement[] {
    const { h, kopec, jezero } = this;
    const stetec = posuvnik('Velikost štětce', [0, 6, 0.4], this.stetec, (x) => { this.stetec = x; }, (x) => (x < 0.3 ? 'bod' : cislo(x, 1)));
    switch (n) {
      case 'zvednout': return [stetec, napoveda(`Klik nebo tah zvedne zem o jednu úroveň, s klávesou Alt ji sníží. ${TAZENI}`)];
      case 'snizit': return [stetec, napoveda(`Klik nebo tah sníží zem o jednu úroveň, s klávesou Alt ji zvedne. ${TAZENI}`)];
      case 'srovnat': return [napoveda(`Táhni přes plochu a po puštění dostane celá výšku místa, kde tah začal. Esc výběr zruší. ${TAZENI}`)];
      case 'vyhladit': return [stetec, napoveda(`Uhladí schody a ostré hrany. ${TAZENI}`)];
      case 'kopec': return [
        segments('Směr', kopec.height < 0, pics('kopec', [[false, 'kopec'], [true, 'údolí']]), (dolu) => { kopec.height = (dolu ? -1 : 1) * Math.abs(kopec.height); }), segments('Tvar', kopec.form, pics('svah', FORMY), (f) => { kopec.form = f; }),
        posuvnik('Poloměr', [2, 12, 0.5], kopec.radius, (x) => { kopec.radius = x; }), posuvnik('Výška', [1, 12, 1], Math.abs(kopec.height), (x) => { kopec.height = Math.sign(kopec.height) * x; }, metry), posuvnik('Rovný vršek', [0, 0.9, 0.1], kopec.flat, (x) => { kopec.flat = x; }, (x) => `${Math.round(x * 100)} %`),
        napoveda(`Klik udělá kopec, tažením vznikne hřeben. Alt směr obrátí. ${TAZENI}`)];
      case 'hory': return [...massifOptions(this.hory, () => h.panel(), (n) => `${metry(n)} m`), napoveda(`Tvar vznikne po puštění tlačítka, Esc tah zruší. ${TAZENI}`)];
      case 'koryto': return [posuvnik('Hloubka', [1, 6, 1], this.koryto.hloubka, (x) => { this.koryto.hloubka = x; }, metry), zaskrtni('Široké', this.koryto.siroke, (on) => { this.koryto.siroke = on; }), napoveda(`Táhni krajinou. Dno klesá od vyššího konce k nižšímu, takže jím voda odteče. ${TAZENI}`)];
      case 'povrch': { const l = Object.entries(h.rules.soils).map(([id, s]): [string, string] => [id, s.name]); return [vyber('Povrch', l, this.puda || l[0]![0], (id) => { this.puda = id; }), stetec, napoveda(`Písek vodu rychle vsákne, ubitý jíl a skála ji drží. Projeví se se zapnutým vsakováním. ${TAZENI}`)]; }
      case 'jezero': return [
        segments('Jak', jezero.zpusob, ([['okraj', 'po okraj', 'edge'], ['hladina', 'do výšky', 'level'], ['vyhloubit', 'vyhloubit', 'dig']] as const).map(([id, name, k]) => [id, name, picture(`jezero.${k}`)] as const), (z) => { jezero.zpusob = z; h.panel(); }),
        ...(jezero.zpusob === 'hladina' ? [posuvnik('Hladina', [MIN_LEVEL * LEVEL_H, MAX_LEVEL * LEVEL_H, 0.1], jezero.hladina, (x) => { jezero.hladina = x; this.pod = -2; })] : []),
        ...(jezero.zpusob === 'vyhloubit' ? [posuvnik('Poloměr', [1.5, 8, 0.5], jezero.polomer, (x) => { jezero.polomer = x; }), posuvnik('Hloubka', [1, 8, 1], jezero.hloubka, (x) => { jezero.hloubka = x; }, metry)] : []),
        napoveda(jezero.zpusob === 'vyhloubit' ? 'Klik vyhloubí jezero a hned ho napustí.' : 'Klikni do prohlubně. Bílý obrys ukazuje, kam voda sahá, červený, že tu stát nemůže. Alt + klik jezero vypustí.')];
      case 'pramen': return [posuvnik('Vydatnost', MEZE_PRAMENE, this.vydatnost, (x) => { this.vydatnost = x; }), napoveda('Pramen přidává vodu pořád, i když hladina stoupá. Druhý klik se stejnou vydatností ho odstraní.')];
      case 'vysusit': return [napoveda('Klik na vodu vypustí celé souvislé jezero, klik na pramen ho odstraní.')];
    }
  }

  /** Nastavení vody a počasí s bilancí. */
  nastaveniVody(): HTMLElement[] {
    const { h } = this;
    const { teren, rules, voda } = h;
    const zmen = (f: () => void, zem = false): void => { h.pred(); f(); h.po(zem ? 'zem' : 'voda', true); h.panel(); };
    const dest = rules.weather.rain;
    const nej = dest.reduce((b, r, i) => (Math.abs(r.rate - teren.dest) < Math.abs(dest[b]!.rate - teren.dest) ? i : b), 0);
    return [
      vyber('Kolem mapy', Object.entries(OKOLI) as [Teren['okoli'], string][], teren.okoli, (o) => zmen(() => { teren.okoli = o; }, true)),
      vyber('Rychlost vody', RYCHLOSTI, voda.rychlost, (r) => { voda.rychlost = r; h.S.draw(); }),
      vyber('Déšť', dest.map((r, i): [number, string] => [i, r.name]), nej, (i) => zmen(() => { teren.dest = dest[i]!.rate; })),
      zaskrtni('Voda se vsakuje', teren.vsak, (on) => zmen(() => { teren.vsak = on; })),
      zaskrtni('Voda se odpařuje', teren.vypar, (on) => zmen(() => { teren.vypar = on; })),
      ...(teren.vypar ? [posuvnik('Teplota', [-20, 40, 1], teren.teplota, (t) => { teren.teplota = t; }, (t) => `${t} °C`)] : []),
      el('div', { className: 'tlacitka' },
        tlacitko('Naplnit jezera znovu', () => { h.krajina.obnovVodu(); h.po('voda', true); }),
        tlacitko('Posunout o 20 sekund', () => { voda.napred(20); h.po('voda', true); }),
        tlacitko('Vypustit všechno', () => zmen(() => { teren.jezera.clear(); h.krajina.obnovVodu(); }))),
      napoveda('S mapou se ukládají jezera a prameny. Po načtení jsou jezera plná a prameny začnou téct.'),
    ];
  }
  /** Řádky bilance vody. */
  bilance(): [string, number][] {
    const w = this.h.krajina.water;
    return [['Vody na povrchu', w.volume()], ...(w.added > 0.05 ? [['Přiteklo', w.added] as [string, number]] : []), ...(w.rained > 0.05 ? [['Napršelo', w.rained] as [string, number]] : []), ...(w.drained > 0.05 ? [['Odteklo', w.drained] as [string, number]] : []), ...(this.h.teren.vsak ? [['Vsáklo do země', w.soilVolume() + w.percolated] as [string, number]] : []), ...(this.h.teren.vypar ? [['Vypařilo se', w.evaporated] as [string, number]] : [])];
  }
}
