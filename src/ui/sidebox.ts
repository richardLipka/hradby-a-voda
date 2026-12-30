import type { Rules } from '../sim/rules';
import { MEZE_DOMU, type VolbyDomu } from '../sit/domy';
import type { Vzhled } from '../sit/mestoNaMape';
import { SMES } from '../sit/osada';
import { el } from './dom';
import { check, image, type Items, pair, range, select, segments } from './fields';
import { picture, pics } from './pictures';

/** Panely vpravo, stejné v klasické hře i na křivé síti. */

/** Tlačítko s obrázkem z pictures.ts. */
export function action(text: string, key: string, run: () => void, title = ''): HTMLButtonElement {
  const svg = picture(key);
  return el('button', { type: 'button', className: 'action', title, onclick: run }, ...(svg ? [image(svg)] : []), el('span', {}, text));
}

export interface TownHost {
  readonly rules: Rules; readonly d: VolbyDomu; readonly look: Vzhled;
  /** Provede změnu nastavení; key pojmenuje posuvník, jehož tah je jediný krok zpět. */
  change(key: string, f: () => void): void;
  /** Postaví město s novým semínkem. */ again(): void;
  /** Postaví město podle nastavení; když chybí, staví se hned při každé změně. */ build?(): void;
  clear(): void;
}
const names = (l: Record<string, { name: string }>): Items<string> => Object.entries(l).map(([id, r]) => [id, r.name] as const);
const TOWN: [keyof typeof MEZE_DOMU & ('ulic' | 'podlazi' | 'delka' | 'hustota'), string][] = [['ulic', 'Ulic'], ['podlazi', 'Nejvíc podlaží'], ['delka', 'Délka domu'], ['hustota', 'Zastavěnost']];

export function townFields(h: TownHost): HTMLElement[] {
  const { rules, d, look } = h;
  const set = (k: keyof Vzhled) => (id: string): void => h.change('', () => { look[k] = id; });
  return [
    el('p', {}, h.build ? 'Nastav město a postav ho. Dosavadní stavby nahradí, vrátí je tlačítko Zpět.' : 'Změna postaví město znovu. Ruční stavby vrátí tlačítko Zpět.'),
    segments('Zástavba', look.zastavba, pics('zastavba', names(rules.houses.styles)), set('zastavba'), 3),
    select('Materiál domů', look.material, [[SMES, 'podle zástavby'], ...names(rules.houses.materials)], set('material')),
    select('Hradby kolem', look.opevneni, [['', 'žádné'], ...names(rules.walls)], set('opevneni')),
    select('Povrch ulic', look.ulice, names(Object.fromEntries(Object.entries(rules.roads).filter(([, r]) => r.look !== 'mosaic'))), set('ulice')),
    ...TOWN.map(([k, name]) => { const [lo, hi, step] = MEZE_DOMU[k]; return range((n) => `${name}: ${step < 1 ? `${Math.round(n * 100)} %` : n}`, d[k], lo, hi, step, (n) => h.change(k, () => { d[k] = n; })); }),
    ...(h.build ? [action('Postavit město', 'mapa.mesto', h.build)] : []),
    pair(action('Jiné město', 'mapa.kostka', h.again), action('Zbourat vše', 'mapa.zbourat', h.clear, 'Odstraní všechny stavby, terén zůstane')),
  ];
}

export const MAP_SIDES: Items<string> = [['k', 'všude'], ['s', 'sever'], ['j', 'jih'], ['z', 'západ'], ['v', 'východ']];
export interface MapHost {
  /** Dialog nové mapy: prázdná, nebo s vygenerovaným terénem. */ create(): void;
  /** Dialog, který vymění jen porost. */ plant(): void;
  view(top: boolean): void;
  readonly grid: boolean; setGrid(on: boolean): void;
  /** Kam jde mapu zvětšit a o kolik. */ readonly sides: Items<string>; readonly amount: number; readonly limits: readonly [number, number, number];
  setAmount(n: number): void; enlarge(side: string): void;
}
export function mapFields(h: MapHost, ...more: HTMLElement[]): HTMLElement[] {
  return [
    action('Nová mapa…', 'mapa.nova', h.create, 'Prázdná mapa zadané velikosti nebo náhodná krajina'),
    action('Osázet krajinu…', 'mapa.porost', h.plant, 'Vymění rostliny na mapě podle výškových pásem'),
    pair(action('Shora', 'mapa.shora', () => h.view(true)), action('Šikmo', 'mapa.sikmo', () => h.view(false))),
    check('Čáry sítě', h.grid, h.setGrid),
    el('strong', {}, 'Zvětšit mapu'), el('p', {}, 'Přidá volnou zemi za okraj. Co už stojí, zůstane na místě.'),
    range((n) => `O kolik dílků: ${n}`, h.amount, ...h.limits, h.setAmount),
    el('div', { className: 'sides' }, ...h.sides.map(([id, name]) => action(name, `okraj.${id}`, () => h.enlarge(id)))),
    ...more,
  ];
}

export function waterFields(h: { refill(): void; forward(): void; empty(): void }, ...first: HTMLElement[]): HTMLElement[] {
  return [...first,
    pair(action('Naplnit jezera', 'jezero.edge', h.refill, 'Naplní jezera zase po uloženou hladinu a ostatní voda zmizí'), action('O 20 s dál', 'mapa.cas', h.forward, 'Posune vodu o 20 sekund dopředu')),
    action('Vypustit všechna jezera', 'mapa.sucho', h.empty)];
}
