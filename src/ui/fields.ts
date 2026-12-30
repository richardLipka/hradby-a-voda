import { el } from './dom';
import { actionPicture } from './pictures';

/** Ovládací prvky panelu nástroje. Popisek je vždycky vlevo nahoře a hodnota vpravo, aby šel panel přelétnout očima. */

/** Hodnota, popisek a případně obrázek z pictures.ts (hotové SVG, žádný text od hráče). */
export type Items<T> = readonly (readonly [T, string, string?])[];
/** Obrázek volby; je jen ozdobou popisku vedle něj. */
export function image(svg: string): HTMLElement { const e = el('span', { className: 'icon' }); e.innerHTML = svg; return e; }
/** Proč možnost nejde vybrat; null = jde. Nedostupná zůstane vidět, jen zašedne. */
export type Off<T> = (v: T) => string | null;
const free = (): null => null;
function lock(e: HTMLButtonElement | HTMLOptionElement, why: string | null): void { if (why !== null) { e.disabled = true; e.title = why; } }

/** Rozbalovací seznam: na dlouhé nabídky. */
export function select<T>(label: string, value: T, items: Items<T>, set: (v: T) => void, off: Off<T> = free): HTMLElement {
  const e = el('select', { onchange: () => { set(items[e.selectedIndex]![0]); e.blur(); } }, ...items.map(([v, n]) => { const why = off(v); const o = el('option', {}, why === null ? n : `${n} (${why})`); lock(o, why); return o; }));
  e.selectedIndex = Math.max(0, items.findIndex(([v]) => v === value));
  return el('label', {}, label, e);
}

/** Tlačítka vedle sebe, z nichž platí jedno: na dvě až šest krátkých možností, které je dobré vidět najednou. */
export function segments<T>(label: string, value: T, items: Items<T>, set: (v: T) => void, columns = items.length, off: Off<T> = free): HTMLElement {
  const pictured = items.some(([, , svg]) => svg);
  const buttons = items.map(([v, name, svg]) => el('button', { type: 'button', onclick: () => { mark(v); set(v); } }, ...(svg ? [image(svg)] : []), ...(pictured ? [el('span', {}, name)] : [name])));
  buttons.forEach((b, i) => lock(b, off(items[i]![0])));
  const mark = (now: T): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i]![0] === now)));
  mark(value);
  const row = el('div', { className: pictured ? 'segments pictured' : 'segments', role: 'group', ariaLabel: label }, ...buttons);
  row.style.setProperty('--n', String(columns));
  return label ? el('div', { className: 'field' }, el('span', {}, label), row) : row;
}

/** Druhy materiálu s barevným vzorkem. */
export function chips<T>(label: string, value: T, items: readonly (readonly [T, string, string])[], set: (v: T) => void, off: Off<T> = free): HTMLElement {
  const buttons = items.map(([v, name, color]) => {
    const dot = el('span', { className: 'dot' });
    dot.style.background = color;
    return el('button', { type: 'button', onclick: () => { mark(v); set(v); } }, dot, el('span', {}, name));
  });
  const mark = (now: T): void => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i]![0] === now)));
  buttons.forEach((b, i) => lock(b, off(items[i]![0])));
  mark(value);
  return el('div', { className: 'field' }, el('span', {}, label), el('div', { className: 'chipset', role: 'group', ariaLabel: label }, ...buttons));
}

export function check(label: string, value: boolean, set: (v: boolean) => void, off: string | null = null, svg?: string): HTMLElement {
  const e = el('input', { type: 'checkbox', checked: value, disabled: off !== null, onchange: () => set(e.checked) });
  return el('label', { className: 'check', title: off ?? '' }, e, ' ', ...(svg ? [image(svg)] : []), label);
}

/** Posuvník; text je „Název: hodnota“, keys napoví klávesy. */
export function range(text: (v: number) => string, value: number, min: number, max: number, step: number, set: (v: number) => void, keys = ''): HTMLElement {
  const [name, now] = [el('span'), el('strong')];
  const show = (v: number): void => { const t = text(v); const i = t.indexOf(': '); name.textContent = i < 0 ? t : t.slice(0, i); now.textContent = i < 0 ? '' : t.slice(i + 2); };
  show(value);
  const e = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), oninput: () => { set(Number(e.value)); show(Number(e.value)); } });
  e.value = String(value);
  return el('label', {}, el('span', { className: 'value' }, name, ...(keys ? [el('kbd', { title: 'Zmenšit a zvětšit klávesami' }, keys)] : []), now), e);
}

/** Číslo, které si nástroj umí určit sám: zaškrtnuté auto posuvník schová. */
export function auto(label: string, byItself: string, value: number | null, start: number, text: (v: number) => string, min: number, max: number, set: (v: number | null) => void): HTMLElement {
  let last = value ?? start;
  const slider = range((v) => `${label}: ${text(v)}`, last, min, max, 1, (v) => { last = v; set(v); });
  slider.hidden = value === null;
  return el('div', { className: 'field' }, check(`${label} ${byItself}`, value === null, (on) => { slider.hidden = on; set(on ? null : last); }), slider);
}

export const pair = (...parts: HTMLElement[]): HTMLElement => el('div', { className: 'pair' }, ...parts);
/** Tlačítko s příkazem; k známým příkazům přidá obrázek. */
export function command(name: string, run: () => void, title = '', disabled = false): HTMLButtonElement {
  const svg = actionPicture(name);
  return el('button', { type: 'button', className: svg ? 'action' : '', title, disabled, onclick: run }, ...(svg ? [image(svg)] : []), el('span', {}, name));
}
