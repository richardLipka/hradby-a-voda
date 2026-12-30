import { vytvor, type Volby } from './generator';

/** Drobné ovládací prvky společné stránkám nad křivou sítí. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const $ = (id: string): HTMLElement => document.getElementById(id)!;
/** Jen to, co se liší od výchozího. */
export const diff = <T extends object>(a: T, b: T): Partial<T> => Object.fromEntries(Object.entries(a).filter(([k, x]) => x !== b[k as keyof T])) as Partial<T>;
export const cislo = (n: number, k = 0): string => n.toLocaleString('cs-CZ', { minimumFractionDigits: k, maximumFractionDigits: k });
export const napoveda = (text: string): HTMLElement => el('p', { className: 'napoveda', textContent: text });
export const tlacitko = (text: string, f: () => void): HTMLButtonElement => el('button', { type: 'button', textContent: text, onclick: f });
export const zaskrtni = (text: string, on: boolean, f: (on: boolean) => void): HTMLElement => { const c = el('input', { type: 'checkbox', checked: on }); c.onchange = () => f(c.checked); return el('label', { className: 'volba' }, c, ` ${text}`); };
export function vyber<T extends string | number>(name: string, list: readonly (readonly [T, string])[], now: T, f: (id: T) => void): HTMLElement {
  const s = el('select', { ariaLabel: name }, ...list.map(([id, t]) => el('option', { value: `${id}`, textContent: t, selected: id === now })));
  s.onchange = () => f(list[s.selectedIndex]![0]);
  return el('label', { className: 'radek' }, name, s);
}
export function posuvnik(name: string, [min, max, step]: readonly [number, number, number], now: number, f: (n: number) => void, text = (n: number): string => (max === 1 && step < 1 ? `${Math.round(n * 100)} %` : cislo(n, step < 1 ? 1 : 0))): HTMLElement {
  const out = el('output', { textContent: text(now) });
  const s = el('input', { type: 'range', min: `${min}`, max: `${max}`, step: `${step}` });
  s.value = `${now}`;
  s.oninput = () => { out.textContent = text(Number(s.value)); f(Number(s.value)); };
  return el('label', { className: 'radek' }, name, s, out);
}
/** Rozbalovací části panelu; seznam si pamatuje, které jsou otevřené. */
export const sekce = (otevrene: Set<string>) => (name: string, ...kids: Node[]): HTMLElement => { const s = el('details', { open: otevrene.has(name) }, el('summary', { textContent: name }), ...kids); s.ontoggle = () => { if (s.open) otevrene.add(name); else otevrene.delete(name); }; return s; };

/** Obrázek mřížky na tlačítko; kreslí se jednou. */
const obrazky = new Map<string, HTMLCanvasElement>();
export function obrazek(name: string, p: Partial<Volby>): HTMLCanvasElement {
  const old = obrazky.get(name);
  if (old) return old;
  const c = el('canvas', { width: 160, height: 160 });
  obrazky.set(name, c);
  setTimeout(() => {
    const m = vytvor({ ...p, velikost: 6, virPolomer: 4, vlna: 5, zaplata: p.zaplata ? 3 : 0 });
    const x = c.getContext('2d')!;
    const r = Math.max(...m.P.flat().map(Math.abs));
    x.translate(80, 80); x.scale(74 / r, 74 / r); x.lineWidth = r / 74; x.strokeStyle = '#4d5a33'; x.fillStyle = '#c6dca0';
    for (const q of m.quads) { x.beginPath(); for (const i of q) x.lineTo(...m.P[i]!); x.closePath(); x.fill(); x.stroke(); }
  });
  return c;
}
/** Pojmenované varianty uložené v prohlížeči. */
export const police = <T>(kde: string): Record<string, T> => { try { return JSON.parse(localStorage.getItem(kde) ?? '{}') as Record<string, T>; } catch { return {}; } };
export function stahni(name: string, text: string): void { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
