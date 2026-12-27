import { LEVEL_H } from '../sim/constants';
import { type SoilRule, validateSoils } from '../sim/rules';
import { el } from './dom';

export interface SoilEditorOptions {
  /** Pracovní kopie, editor ji mění. */
  soils: Record<string, SoilRule>;
  defaults: Record<string, SoilRule>;
  selected: string;
  /** Kolik čtverců mapy povrch používá. */
  used: (id: string) => number;
  /** Volá se po každé platné změně. */
  change: (soils: Record<string, SoilRule>) => void;
  select: (id: string) => void;
  download: (soils: Record<string, SoilRule>) => void;
  closed: () => void;
}

/** Barva trávy, když povrch nemá vlastní (tráva se jinak barví podle výšky). */
const GRASS = '#86a251';
const MAX_SOILS = 16;

interface Field { key: 'soak' | 'capacity' | 'deep' | 'fertility' | 'hardness'; label: string; hint: string; max: number; unit: number; suffix: string; digits: number }
// Jezdec ukazuje srozumitelnou jednotku, v JSON zůstává výška za sekundu; unit je převod mezi nimi.
const FIELDS: Field[] = [
  { key: 'soak', label: 'Průsak', hint: 'Jak rychle voda mizí do země. 0 = nepropustný.', max: 4, unit: 60 / LEVEL_H, suffix: ' úrovně za minutu', digits: 2 },
  { key: 'capacity', label: 'Kolik vody pojme', hint: 'Pak je země nasycená a voda zůstane na povrchu.', max: 2, unit: 1 / LEVEL_H, suffix: ' úrovně', digits: 2 },
  { key: 'deep', label: 'Odtok do hloubky', hint: 'Jak rychle nasycená země zase uvolní místo.', max: 1, unit: 60 / LEVEL_H, suffix: ' úrovně za minutu', digits: 3 },
  { key: 'fertility', label: 'Úrodnost', hint: 'Zatím se jen ukládá, čeká na pole a lesy.', max: 100, unit: 100, suffix: ' %', digits: 0 },
  { key: 'hardness', label: 'Tvrdost', hint: 'Zatím se jen ukládá, čeká na rychlost těžby a kopání.', max: 100, unit: 100, suffix: ' %', digits: 0 },
];


export function soilEditor(dialog: HTMLDialogElement, o: SoilEditorOptions): void {
  let { soils } = o;
  let id = soils[o.selected] ? o.selected : Object.keys(soils)[0]!;
  const error = el('p', { className: 'problem' });
  error.setAttribute('role', 'alert');

  const commit = (): void => {
    const errors = validateSoils(soils);
    error.textContent = errors.length > 0 ? 'Povrch musí mít název, změna zatím neplatí.' : '';
    if (errors.length === 0) o.change(structuredClone(soils));
  };

  const add = (): void => {
    const codes = new Set(Object.values(soils).map((s) => s.code));
    const code = [...'abcdefghiklmnoqruvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((c) => !codes.has(c))!;
    let n = 1;
    while (soils[`vlastni-${n}`]) n++;
    const from = soils[id]!;
    id = `vlastni-${n}`;
    soils[id] = { ...from, name: `Nový povrch ${n}`, code, color: from.color ?? '#7d9a5c' };
    o.select(id);
    commit();
    draw();
  };

  const remove = (): void => {
    delete soils[id];
    id = Object.keys(soils)[0]!;
    o.select(id);
    commit();
    draw();
  };

  const draw = (): void => {
    const s = soils[id]!;
    const first = Object.keys(soils)[0]!;
    const list = el('div', { className: 'list' }, ...Object.entries(soils).map(([key, r]) => {
      const swatch = el('span', { className: 'swatch' });
      swatch.style.background = r.color ?? GRASS;
      const b = el('button', { onclick: () => { id = key; o.select(id); draw(); } }, swatch, r.name);
      b.setAttribute('aria-pressed', String(key === id));
      return b;
    }), el('button', { onclick: add, disabled: Object.keys(soils).length >= MAX_SOILS }, '+ Přidat podle vybraného'));

    const name = el('input', { value: s.name, maxLength: 30, onchange: () => { s.name = name.value.trim(); commit(); if (s.name) draw(); } });
    const color = el('input', { type: 'color', value: s.color ?? GRASS, onchange: () => { s.color = color.value; commit(); draw(); } });
    const form = el('div', { className: 'form' }, el('label', {}, 'Název', name), el('label', {}, 'Barva', color));
    if (s.color === null) form.append(el('small', {}, 'Tráva mění odstín podle výšky. Když vybereš barvu, bude všude stejná.'));
    for (const f of FIELDS) {
      const show = (v: number): string => `${f.label}: ${v.toLocaleString('cs-CZ', { maximumFractionDigits: f.digits })}${f.suffix}`;
      const text = el('span', {}, show(s[f.key] * f.unit));
      const step = 10 ** -f.digits;
      const input = el('input', {
        type: 'range', min: '0', max: String(Math.max(f.max, Math.ceil(s[f.key] * f.unit))), step: String(step),
        oninput: () => { text.textContent = show(Number(input.value)); },
        onchange: () => { s[f.key] = Number((Number(input.value) / f.unit).toPrecision(6)); commit(); },
      });
      input.value = String(s[f.key] * f.unit);
      form.append(el('label', {}, text, input, el('small', {}, f.hint)));
    }
    const count = o.used(id);
    const own = !(id in o.defaults);
    const target = soils[first]!.name;
    form.append(el('div', { className: 'row' }, el('button', { onclick: remove, disabled: id === first, title: id === first ? 'Základní povrch smazat nejde.' : '' },
      count > 0 ? `Smazat (${count} čtverců se změní na „${target}“)` : 'Smazat povrch')));
    if (!own) {
      form.lastElementChild!.append(el('button', { onclick: () => { soils[id] = structuredClone(o.defaults[id]!); commit(); draw(); } }, 'Původní hodnoty'));
    }

    dialog.replaceChildren(
      el('h2', {}, 'Editor povrchů'),
      el('div', { className: 'soils' }, list, form), error,
      el('small', {}, 'Změny platí hned a prohlížeč si je pamatuje pro další mapy. Uložená hra a vlastní mapa si nesou svoje povrchy s sebou. Soubor soils.json můžeš dát do složky public/data, pak budou platit pro všechny.'),
      el('div', { className: 'row' },
        el('button', { onclick: () => o.download(soils) }, 'Stáhnout soils.json'),
        el('button', { onclick: () => { soils = structuredClone(o.defaults); id = Object.keys(soils)[0]!; o.select(id); commit(); draw(); } }, 'Vrátit všechny původní'),
        el('button', { onclick: () => dialog.close() }, 'Zavřít')),
    );
  };
  draw();
  dialog.addEventListener('close', o.closed, { once: true });
  if (!dialog.open) dialog.showModal();
}
