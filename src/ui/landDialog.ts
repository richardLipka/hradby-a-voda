import { type Band, buildLand, type Ground, growPlants, HAS_WATER, labelOf, LAND_HINTS, type LandKind, LANDS, landscapeOf, type Landscape, LIMITS, PLANT_SETS, type Plants, USES } from '../sim/landscape';
import { LEVEL_H } from '../sim/constants';
import type { Rules } from '../sim/rules';
import { el } from './dom';
import { check, image, pair, range, segments } from './fields';
import { picture, pics } from './pictures';
import { action } from './sidebox';

/** Dialog nové mapy a osázení krajiny. Používá ho klasická hra, město na křivé síti i editor křivostí; liší se jen velikostí mapy. */

/** Hotový terén, na kterém se má změnit jen porost. */
export interface Standing { ground: Ground; levels: ArrayLike<number>; wet: ReadonlySet<number>; height: number; /** Kde se sázet nesmí. */ free(cell: number): boolean }
export interface LandHost {
  readonly rules: Rules;
  /** Naposledy použité nastavení; dialog ho mění přímo. */ readonly land: Landscape;
  /** Ovládání velikosti mapy; changed se zavolá po každé změně. */
  size(changed: () => void, again: () => void): HTMLElement[];
  /** Body a buňky mapy ve zvolené velikosti. */ ground(): Ground;
  create(): void;
  /** false = mapa rostliny nedrží, a tak se nenabízejí. */ plants?: boolean;
  /** Vymění jen porost současné mapy. */ standing(): Standing; replant(): void;
}
const SIDES = [[0, 'na severu'], [1, 'na východě'], [2, 'na jihu'], [3, 'na západě']] as const;
const KINDS: [string, string][] = [['broadleaf', 'Listnaté'], ['conifer', 'Jehličnaté'], ['shrub', 'Keře'], ['reed', 'Rákosiny'], ['palm', 'Palmy'], ['cactus', 'Kaktusy']];
const BANDS = ['Nížina', 'Podhůří', 'Hory', 'Vysoké hory', 'Skály', 'Vrcholky'];
const metres = (level: number): string => (level * LEVEL_H).toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const percent = (n: number): string => `${Math.round(n * 100)} %`;

export function openLandDialog(h: LandHost, plantsOnly = false): void {
  const d = document.getElementById('dialog') as HTMLDialogElement;
  const { land } = h;
  const canvas = el('canvas', { width: 420, height: 420 });
  canvas.setAttribute('aria-label', 'Náhled krajiny shora');
  const info = el('p', { className: 'landinfo' });
  const left = el('div', { className: 'landkinds' });
  const box = el('div', { className: 'sidebox landbox' });
  let waiting = false;
  /** Náhled se kreslí nejvýš jednou za snímek. */
  const changed = (): void => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (!d.open) return;
      const old = plantsOnly ? h.standing() : null;
      const ground = old?.ground ?? h.ground();
      const made = old ?? buildLand(land, ground, h.rules.soils);
      const plants = h.plants === false ? [] : growPlants(land.plants, land.seed, old?.height ?? land.height, ground, made.levels, made.wet, h.rules.trees, old ? old.free : undefined);
      const soils = 'soils' in made ? made.soils as Map<number, string> : new Map<number, string>();
      draw(canvas, ground, made.levels, made.wet, (i) => h.rules.soils[soils.get(i) ?? '']?.color ?? null, plants.map((p) => [p.cell, h.rules.trees[p.species]!.kind] as const));
      const dry = ground.cells.length - made.wet.size;
      const level = ground.cells.filter((q, i) => !made.wet.has(i) && q.every((p) => made.levels[p] === made.levels[q[0]!])).length;
      info.textContent = `Dílků ${ground.cells.length.toLocaleString('cs-CZ')}, souše ${percent(dry / ground.cells.length)}, z toho rovina ${percent(level / Math.max(1, dry))}${h.plants === false ? '' : `, rostlin ${plants.length.toLocaleString('cs-CZ')}`}.`;
    });
  };
  const opened = new Set<string>();
  const fold = (name: string, ...parts: HTMLElement[]): HTMLElement => { const e = el('details', { open: opened.has(name) }, el('summary', {}, name), ...parts); e.ontoggle = () => { if (e.open) opened.add(name); else opened.delete(name); }; return e; };

  const species = (list: string[], set: (l: string[]) => void): HTMLElement[] => KINDS.map(([kind, name]) => {
    const ids = Object.entries(h.rules.trees).filter(([, t]) => t.kind === kind);
    const all = ids.every(([id]) => list.includes(id));
    const some = ids.some(([id]) => list.includes(id));
    const head = el('button', { type: 'button', className: 'all', title: all ? 'Zrušit celou skupinu' : 'Vybrat celou skupinu', onclick: () => set(all ? list.filter((s) => !ids.some(([id]) => id === s)) : [...new Set([...list, ...ids.map(([id]) => id)])]) }, image(picture(`rostliny.${kind}`) ?? ''), name);
    head.setAttribute('aria-pressed', all ? 'true' : some ? 'mixed' : 'false');
    return el('div', { className: 'species', role: 'group', ariaLabel: name }, head, ...ids.map(([id, t]) => {
      const b = el('button', { type: 'button', onclick: () => set(list.includes(id) ? list.filter((s) => s !== id) : [...list, id]) }, t.name);
      b.setAttribute('aria-pressed', String(list.includes(id)));
      return b;
    }));
  });
  const names = (l: string[]): string => { const n = l.flatMap((id) => (h.rules.trees[id] ? [h.rules.trees[id]!.name.toLowerCase()] : [])); return n.length === 0 ? 'nic' : n.length <= 3 ? n.join(', ') : `${n.slice(0, 2).join(', ')} a další ${n.length - 2}`; };
  const plantFields = (): HTMLElement[] => {
    const p = land.plants;
    const top = plantsOnly ? h.standing().height : land.height;
    const at = (n: number): string => `do výšky ${metres(1 + (top - 1) * n)}`;
    const band = (b: Band, i: number): HTMLElement => fold(`${BANDS[i] ?? `Pásmo ${i + 1}`}`,
      el('p', {}, `Roste tu: ${names(b.species)}.`),
      range((v) => `Horní hranice: ${percent(v)}, ${at(v)}`, b.top, 0.05, 1, 0.05, (v) => { b.top = v; changed(); }),
      range((v) => `Hustota: ${percent(v)}`, b.density, 0, 1, 0.05, (v) => { b.density = v; changed(); }),
      ...species(b.species, (l) => { b.species = l; show(); }),
      ...(p.bands.length > 1 ? [action('Odebrat pásmo', 'mazat.false', () => { p.bands.splice(i, 1); show(); })] : []));
    const sets = Object.entries(PLANT_SETS) as [keyof typeof PLANT_SETS, readonly [string, Plants]][];
    return [
      check('Osázet krajinu', p.on, (on) => { p.on = on; show(); }),
      ...(p.on ? [
        segments<string | null>('Podnebí', null, sets.map(([id, [name]]) => [id, name, picture(`porost.${id}`)] as const), (id) => { land.plants = structuredClone(PLANT_SETS[id as keyof typeof PLANT_SETS][1]); show(); }),
        range((v) => `Hustota porostu: ${percent(v)}`, p.density, 0.05, 1, 0.05, (v) => { p.density = v; changed(); }),
        range((v) => `Shluky lesů: ${percent(v)}`, p.clumps, 0, 1, 0.05, (v) => { p.clumps = v; changed(); }),
        el('strong', {}, 'Výšková pásma'), el('p', {}, 'Každé pásmo začíná tam, kde končí to pod ním. Nad posledním už nic neroste.'),
        fold('U vody', el('p', {}, `Roste tu: ${names(p.shore.species)}.`), range((v) => `Hustota: ${percent(v)}`, p.shore.density, 0, 1, 0.05, (v) => { p.shore.density = v; changed(); }), ...species(p.shore.species, (l) => { p.shore.species = l; show(); })),
        ...p.bands.map(band),
        ...(p.bands.length < BANDS.length ? [action('Přidat pásmo', 'mapa.porost', () => { const last = p.bands[p.bands.length - 1]; if (last && last.top > 0.95) last.top = 0.85; p.bands.push({ top: 1, density: 0.2, species: ['borovice'] }); opened.add(BANDS[p.bands.length - 1]!); show(); })] : []),
      ] : []),
    ];
  };
  const landFields = (): HTMLElement[] => {
    const used = USES[land.kind];
    const slider = (k: (typeof used)[number]): HTMLElement => {
      const name = labelOf(k, land.kind);
      if (k === 'side') return segments(name, land.side, pics('strana_mapy', SIDES), (v) => { land.side = v; changed(); }, 4);
      const [lo, hi, step] = LIMITS[k];
      const text = (v: number): string => (k === 'height' || k === 'base' ? metres(v) : k === 'depth' ? metres(v) : hi <= 1 && step < 1 ? percent(v) : v.toLocaleString('cs-CZ'));
      return range((v) => `${name}: ${text(v)}`, land[k], lo, hi, step, (v) => { land[k] = v; changed(); });
    };
    return [
      el('p', {}, LAND_HINTS[land.kind]),
      el('strong', {}, 'Velikost mapy'), ...h.size(changed, show),
      el('strong', {}, 'Terén'), ...used.map(slider),
      ...(HAS_WATER.has(land.kind) ? [check('Prameny a jezera', land.water, (on) => { land.water = on; changed(); })] : []),
      ...(land.kind === 'prazdna' ? [] : [check('Písek na plážích, skála na srázech', land.soils, (on) => { land.soils = on; changed(); })]),
      ...(h.plants === false ? [] : [fold('Rostliny', ...plantFields())]),
    ];
  };
  const dice = (): void => { land.seed = 1 + Math.floor(Math.random() * LIMITS.seed[1]); show(); };
  const seed = (): HTMLElement => {
    const e = el('input', { type: 'number', min: '1', max: String(LIMITS.seed[1]), ariaLabel: 'Semínko', title: 'Stejné semínko a nastavení dá vždy stejnou krajinu' });
    e.value = String(land.seed);
    e.onchange = () => { land.seed = Math.min(LIMITS.seed[1], Math.max(1, Math.round(Number(e.value)) || 1)); show(); };
    return el('label', { className: 'seed' }, 'Semínko', e);
  };
  function show(): void {
    const scroll = box.scrollTop;
    left.replaceChildren(...(plantsOnly ? [] : (Object.entries(LANDS) as [LandKind, string][]).map(([kind, name]) => {
      const b = el('button', { type: 'button', onclick: () => { if (kind !== land.kind) Object.assign(land, landscapeOf(kind, land.seed)); show(); } }, image(picture(`krajina.${kind}`) ?? ''), el('span', {}, name));
      b.setAttribute('aria-pressed', String(kind === land.kind));
      return b;
    })));
    box.replaceChildren(...(plantsOnly ? plantFields() : landFields()));
    side.replaceChildren(canvas, info, pair(seed(), action('Jiná náhoda', 'mapa.kostka', dice)),
      action(plantsOnly ? 'Osázet mapu' : 'Vytvořit mapu', plantsOnly ? 'mapa.porost' : 'mapa.nova', () => { d.close(); if (plantsOnly) h.replant(); else h.create(); }),
      el('p', {}, plantsOnly ? 'Nahradí všechny dosavadní rostliny. Vrátí je tlačítko Zpět.' : 'Nahradí současnou mapu. Vrátí ji tlačítko Zpět.'));
    box.scrollTop = scroll;
    changed();
  }
  const side = el('div', { className: 'sidebox landside' });
  d.replaceChildren(el('div', { className: `landdialog${plantsOnly ? ' only' : ''}` }, el('h2', {}, plantsOnly ? 'Osázet krajinu' : 'Nová mapa'), el('button', { type: 'button', className: 'close', title: 'Zavřít', ariaLabel: 'Zavřít', onclick: () => d.close() }, '✕'), left, box, side));
  d.classList.add('landwide');
  d.addEventListener('close', () => d.classList.remove('landwide'), { once: true });
  if (!d.open) d.showModal();
  show();
}

const PLANT_COLOR: Record<string, string> = { broadleaf: '#3f7a35', conifer: '#234f38', shrub: '#6d8f3a', reed: '#9aa24c', palm: '#5fa03c', cactus: '#4c8a5a' };
/** Mapa shora: barva podle výšky a povrchu, stínovaná od severozápadu. */
function draw(canvas: HTMLCanvasElement, { nodes, cells }: Ground, levels: ArrayLike<number>, wet: ReadonlySet<number>, soil: (cell: number) => string | null, plants: readonly (readonly [number, string])[]): void {
  const c = canvas.getContext('2d')!;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z] of nodes) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const k = Math.min((canvas.width - 8) / (x1 - x0), (canvas.height - 8) / (z1 - z0));
  const [ox, oz] = [(canvas.width - k * (x1 - x0)) / 2 - x0 * k, (canvas.height - k * (z1 - z0)) / 2 - z0 * k];
  c.fillStyle = '#35566f';
  c.fillRect(0, 0, canvas.width, canvas.height);
  const hex = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const mid = cells.map((q) => [0, 1].map((a) => q.reduce((s, p) => s + nodes[p]![a]!, 0) / q.length) as [number, number]);
  cells.forEach((q, i) => {
    const l = q.map((p) => levels[p]!);
    const m = l.reduce((a, b) => a + b, 0) / l.length;
    let [gx, gz] = [0, 0];
    q.forEach((p, j) => { gx += (nodes[p]![0] - mid[i]![0]) * l[j]!; gz += (nodes[p]![1] - mid[i]![1]) * l[j]!; });
    const own = soil(i);
    const t = Math.min(1, Math.max(0, (m - 1) / 14));
    const water = wet.has(i);
    const col = water ? (m < 0 ? [70, 128 + m * 9, 186 + m * 9] : [92, 168, 218]) : own ? hex(own) : [128 + t * 80, 176 + t * 8, 88 + t * 72];
    const light = water ? 1 : Math.min(1.35, Math.max(0.55, 1 - (gx + gz) * 0.09)) * (own ? 0.9 + t * 0.2 : 1);
    c.fillStyle = c.strokeStyle = `rgb(${col.map((v) => Math.round(Math.min(255, Math.max(0, v * light)))).join()})`;
    c.beginPath();
    q.forEach((p, j) => { const [x, y] = [ox + nodes[p]![0] * k, oz + nodes[p]![1] * k]; if (j === 0) c.moveTo(x, y); else c.lineTo(x, y); });
    c.closePath();
    c.fill();
    c.stroke();
  });
  const r = Math.max(0.8, k * 0.24);
  const count = new Map<number, number>();
  for (const [cell, kind] of plants) {
    const n = count.get(cell) ?? 0;
    count.set(cell, n + 1);
    c.fillStyle = PLANT_COLOR[kind] ?? '#3f7a35';
    c.beginPath();
    c.arc(ox + mid[cell]![0] * k + (n === 1 ? k * 0.25 : n === 2 ? -k * 0.2 : 0), oz + mid[cell]![1] * k + (n === 0 ? -k * 0.1 : k * 0.2), r, 0, Math.PI * 2);
    c.fill();
  }
}
