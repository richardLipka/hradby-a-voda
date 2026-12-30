import { DEFORMACE, MEZE, type Mereni, NAZVY, OKRAJE, uprav, VYCHOZI, type Volby } from '../sit/generator';
import { el } from './dom';
import { range, select } from './fields';

/** Tvary mapy, od kterých se dá začít. Základ je vždy čtvercový, protože na něm běží pravidla hry. */
export const TVARY_MAPY: Record<string, Partial<Volby>> = {
  'Rovná': { uvolnit: 0 },
  'Křivé uličky': { sum: 0.7, vlna: 9, uvolnit: 10 },
  'Kruhové město': { dokruhu: 1, uvolnit: 0 },
  'Kruhové s křivými uličkami': { dokruhu: 0.9, sum: 0.5, uvolnit: 10 },
  'Vír': { dokruhu: 0.8, vir: 0.4, uvolnit: 0 },
  'Oblouk': { ohyb: 0.4, uvolnit: 0 },
  'Vlny': { vlneni: 0.6, vlneniDelka: 16, uvolnit: 0 },
  'Rozházená': { rozhazet: 0.8, sum: 0.5, vlna: 5, uvolnit: 10 },
};
/** Jen volby, které mají v hotové mapě smysl; obrys, základ a velikost určuje mapa. */
const KLICE = [...DEFORMACE, 'seminko', 'uvolnit', 'sila', 'stejne', 'okraj'] as const;
export function naMapu(v: Partial<Record<keyof Volby, unknown>>): Volby {
  const all = uprav(v);
  return { ...VYCHOZI, zaklad: 'ctverce', tvar: 'ctverec', ...Object.fromEntries(KLICE.map((k) => [k, all[k]])) };
}
export const tvarMapy = (name: string): Volby => naMapu({ ...VYCHOZI, ...TVARY_MAPY[name] });
/** Jen co se liší od výchozího, do adresy a do souboru. */
export const zapisKrivost = (v: Volby): Partial<Volby> => Object.fromEntries(KLICE.filter((k) => v[k] !== VYCHOZI[k]).map((k) => [k, v[k]]));
/** Křivost z adresy stránky: krivost=1 je výchozí tvar, jinak uložené volby. */
export function ctiKrivost(text: string): Volby {
  try { const v: unknown = JSON.parse(text); if (typeof v === 'object' && v !== null) return naMapu(v); } catch { /* poškozená adresa dá výchozí tvar */ }
  return tvarMapy('Křivé uličky');
}

const cs = (n: number, k = 0): string => n.toLocaleString('cs-CZ', { minimumFractionDigits: k, maximumFractionDigits: k });
/** Panel s posuvníky. Mění rovnou v; změna se nahlásí a panel ukáže měření, které vrátí. */
export function krivostPanel(box: HTMLElement, v: Volby, zmena: () => void): { ukaz: (m: Mereni, mira: number) => void } {
  const info = el('dl', { className: 'mira' });
  const more = el('details', {}, el('summary', {}, 'Další deformace'));
  const redraw = (): void => {
    const is = (name: string): boolean => JSON.stringify(zapisKrivost({ ...v, seminko: VYCHOZI.seminko })) === JSON.stringify(zapisKrivost({ ...tvarMapy(name), seminko: VYCHOZI.seminko }));
    const names = Object.keys(TVARY_MAPY);
    const now = names.find(is) ?? null;
    const slider = (k: keyof typeof MEZE): HTMLElement => {
      const [lo, hi, step] = MEZE[k];
      return range((n) => `${NAZVY[k]}: ${step < 1 ? `${Math.round(n * 100)} %` : cs(n)}`, v[k], lo, hi, step, (n) => { v[k] = n; zmena(); });
    };
    const tail = more.open;
    more.replaceChildren(more.firstElementChild!, ...(['virPolomer', 'ohyb', 'vlneni', 'vlneniDelka', 'vydut', 'zkos', 'sila', 'stejne'] as const).map(slider),
      select(NAZVY.okraj!, v.okraj, Object.entries(OKRAJE) as [Volby['okraj'], string][], (o) => { v.okraj = o; zmena(); }));
    more.open = tail;
    box.replaceChildren(
      select('Tvar', now, [...(now ? [] : [[null, 'vlastní'] as const]), ...names.map((n) => [n, n] as const)], (n) => { if (n) { Object.assign(v, tvarMapy(n), { seminko: v.seminko }); redraw(); zmena(); } }),
      ...(['dokruhu', 'sum', 'vlna', 'vir', 'rozhazet', 'uvolnit'] as const).map(slider), more,
      el('div', { className: 'pair' }, el('button', { type: 'button', onclick: () => { v.seminko = 1 + (v.seminko % 999); zmena(); } }, 'Jiné semínko'), el('button', { type: 'button', onclick: () => { Object.assign(v, tvarMapy('Rovná')); redraw(); zmena(); } }, 'Narovnat')), info);
  };
  redraw();
  return {
    ukaz: (m, mira) => info.replaceChildren(...([['Úhly', `${cs(m.min)}° až ${cs(m.max)}°`], ['Největší : nejmenší', `${cs(m.plochy, 1)} : 1`], ['Vhodné pro dům', `${cs(m.vhodne * 100)} %`], ...(mira < 1 ? [['Zmírněno na', `${cs(mira * 100)} %`]] : [])] as [string, string][]).flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])),
  };
}
