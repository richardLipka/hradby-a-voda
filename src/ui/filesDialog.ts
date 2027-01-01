import { el } from './dom';

/** Dialogy Uložit a Načíst, společné klasické hře i městu na křivé síti. */
export interface SavedItem { name: string; /** Kdy to vzniklo; starší záznamy čas nemají. */ date?: number; note?: string; load: () => void; remove?: () => void | Promise<void> }
export interface FilesHost {
  /** Co se ukládá: „hru“, „město“. */
  what: string;
  /** Jméno otevřené mapy do předvyplněného názvu. */
  title: string;
  list(): SavedItem[] | Promise<SavedItem[]>;
  save(name: string): void | Promise<void>;
  /** Stáhne rozehraný stav jako soubor. */
  download(name: string): void;
  /** Otevře obsah souboru; chybu hodí i s vysvětlením. */
  open(text: string, file: string): void | Promise<void>;
  /** Vlastní mapy bez rozehrané hry. */
  maps?: { list(): SavedItem[]; save(name: string): Promise<void>; download(name: string): void };
  toast(text: string): void;
  /** Co říct pod tlačítky. */
  note?: string;
}

const LANG = 'cs-CZ';
const when = (t: number): string => new Date(t).toLocaleString(LANG, { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dialog = (): HTMLDialogElement => document.getElementById('dialog') as HTMLDialogElement;
const byDate = (list: SavedItem[]): SavedItem[] => [...list].sort((a, b) => (b.date ?? 0) - (a.date ?? 0));

/** Z které stránky soubor je. */
export type FileKind = 'hra' | 'mapa' | 'mesto' | null;
export function fileKind(data: unknown): FileKind {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const o = data as Record<string, unknown>;
  if (o.format === 'hradby-hra') return 'hra';
  if (o.format === 'hradby-mapa') return 'mapa';
  return !('format' in o) && ['mrizka', 'domy', 'stavby', 'obec', 'teren'].some((k) => typeof o[k] === 'object' && o[k] !== null) ? 'mesto' : null;
}
/** Přečte text souboru; co není soubor téhle hry, odmítne srozumitelně. */
export function readFile(text: string): { kind: Exclude<FileKind, null>; data: unknown } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Soubor není uložená hra ani mapa.'); }
  const kind = fileKind(data);
  if (!kind) throw new Error('Soubor není uložená hra ani mapa.');
  return { kind, data };
}

/** Tlačítko, které se před nevratnou věcí jednou zeptá. */
function twice(text: string, sure: string, run: () => void): HTMLButtonElement {
  let asked = false;
  const b = el('button', { type: 'button', textContent: text, onclick: () => { if (asked) { run(); return; } asked = true; b.textContent = sure; }, onblur: () => { asked = false; b.textContent = text; } });
  return b;
}
/** Hláška o chybě přímo v dialogu, pod ním by nebyla vidět. */
function problems(): { box: HTMLElement; guard: (f: () => void | Promise<void>) => () => void } {
  const box = el('p', { className: 'problem', hidden: true });
  box.setAttribute('role', 'alert');
  return { box, guard: (f) => () => void (async () => { box.hidden = true; await f(); })().catch((e: unknown) => { box.textContent = `Nepovedlo se: ${(e as Error).message}`; box.hidden = false; }) };
}
const label = (i: SavedItem): HTMLElement => el('span', {}, i.name, ...(i.date || i.note ? [el('small', {}, ` ${[i.note, i.date ? when(i.date) : ''].filter(Boolean).join(', ')}`)] : []));
const closeButton = (): HTMLElement => el('button', { type: 'button', onclick: () => dialog().close() }, 'Zavřít');
function show(...parts: (Node | string)[]): void {
  const d = dialog();
  d.replaceChildren(...parts);
  if (!d.open) d.showModal();
}

export async function saveDialog(host: FilesHost): Promise<void> {
  const { box, guard } = problems();
  let all: SavedItem[] = [];
  let failed = '';
  try { all = await host.list(); } catch (e) { failed = (e as Error).message; }
  const taken = (n: string): boolean => all.some((i) => i.name === n.trim());
  const save = (n: string): (() => void) => guard(async () => {
    const t = n.trim();
    if (!t) throw new Error('Chybí název.');
    await host.save(t);
    dialog().close();
    host.toast(`Uloženo: ${t}. Otevřeš to tlačítkem Načíst.`);
  });
  const name = el('input', { value: `${host.title} ${new Date().toLocaleString(LANG, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`, ariaLabel: 'Název' });
  const go = el('button', { type: 'submit' }, 'Uložit');
  name.oninput = () => { go.textContent = taken(name.value) ? 'Přepsat' : 'Uložit'; };
  const { maps } = host;
  const mapName = el('input', { placeholder: 'Název mapy', ariaLabel: 'Název mapy' });
  const old = byDate(all.filter((i) => i.remove));
  show(
    el('h2', {}, `Uložit ${host.what}`),
    el('form', { className: 'row', onsubmit: (e) => { e.preventDefault(); save(name.value)(); } }, name, go,
      el('button', { type: 'button', title: 'Stáhne soubor, který jde načíst i v jiném počítači', onclick: guard(() => host.download(name.value.trim() || host.title)) }, 'Stáhnout soubor')),
    el('small', {}, `Uloží se do tohoto prohlížeče. ${host.note ?? ''}`), box,
    ...(old.length > 0 ? [el('h3', {}, 'Přepsat starší'), el('div', { className: 'saves' }, ...old.map((i) => el('div', { className: 'row' }, label(i), twice('Přepsat', 'Opravdu přepsat?', save(i.name)))))] : []),
    ...(maps ? [el('h3', {}, 'Uložit jako vlastní mapu'), el('small', {}, 'Současný terén, stavby, vybavení, porost, prameny i voda jako nová mapa, od které se dá začínat.'),
      el('div', { className: 'row' }, mapName, el('button', { type: 'button', onclick: guard(async () => { const n = mapName.value.trim() || 'Moje mapa'; await maps.save(n); dialog().close(); host.toast(`Mapa „${n}“ je v seznamu map.`); }) }, 'Uložit mapu'),
        el('button', { type: 'button', onclick: guard(() => maps.download(mapName.value.trim() || 'Moje mapa')) }, 'Stáhnout soubor'))] : []),
    closeButton(),
  );
  if (failed) guard(() => { throw new Error(failed); })();
  name.select();
}

export async function loadDialog(host: FilesHost): Promise<void> {
  const { box, guard } = problems();
  let all: SavedItem[] = [];
  let failed = '';
  try { all = await host.list(); } catch (e) { failed = (e as Error).message; }
  const rows = (list: SavedItem[], open: string): HTMLElement => el('div', { className: 'saves' }, ...list.map((i) => {
    const row = el('div', { className: 'row' }, label(i), el('button', { type: 'button', onclick: () => { dialog().close(); try { i.load(); } catch (e) { host.toast(`Nepovedlo se: ${(e as Error).message}`); } } }, open));
    if (i.remove) row.append(twice('Smazat', 'Opravdu smazat?', guard(async () => { await i.remove!(); await loadDialog(host); })));
    return row;
  }));
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  file.onchange = guard(async () => {
    const f = file.files?.[0];
    // Stejný soubor musí jít vybrat znovu.
    const text = f ? await f.text() : '';
    file.value = '';
    if (!f) return;
    await host.open(text, f.name);
    dialog().close();
  });
  const maps = host.maps?.list() ?? [];
  show(
    el('h2', {}, `Načíst ${host.what}`),
    all.length > 0 ? rows(byDate(all), 'Načíst') : el('p', {}, 'V tomto prohlížeči zatím nic uloženého není.'),
    ...(maps.length > 0 ? [el('h3', {}, 'Vlastní mapy'), rows(maps, 'Začít')] : []),
    el('h3', {}, 'Ze souboru'),
    el('div', { className: 'row' }, el('button', { type: 'button', onclick: () => file.click() }, 'Vybrat soubor…'), file), box,
    el('small', {}, 'Načtením se nahradí to, co máš otevřené. Vrátí to tlačítko Zpět.'),
    el('div', { className: 'row' }, closeButton()),
  );
  if (failed) guard(() => { throw new Error(failed); })();
}
