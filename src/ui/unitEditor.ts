import * as THREE from 'three';
import { type Figure, Figures } from '../render/figures';
import { rovne } from '../render/krivka';
import { ALL, blowKey, CARE, type CareKey, careOf, fit, growth, LIMITS, type PlainKey, plainKeys, type RankKey, rankKeys, roles, scaleRanks, setGrowth, tuningOf, type UnitTuning } from '../sim/army/tuning';
import { ROLES, type Rules, type UnitRule } from '../sim/rules';
import { unitPicture } from '../units/models';
import { el } from './dom';
import { range, segments } from './fields';
import { cap, grade, say, statBars, versusBars, versusNote } from './unitStats';

export interface UnitEditorOptions {
  /** Pracovní kopie, editor ji mění. */
  units: Record<string, UnitRule>;
  /** Pracovní kopie léčení a zranění ohněm, společná všem druhům. */
  care: Record<CareKey, number>;
  /** Vlastnosti ze souborů. */
  defaults: Record<string, UnitRule>;
  rules: Rules;
  selected: string; rank: number; side: number;
  /** Volá se po každé změně, jen s tím, co je proti základu jiné. */
  change(tuning: UnitTuning): void;
  download(name: string, unit: UnitRule): void;
  closed(): void;
}
/** Posuvník péče: popisek, nápověda, kam až sahá. */
const CARES: Record<CareKey, readonly [text: (v: string) => string, title: string, most: number]> = {
  rest: [(v) => `Klid před léčením: ${v} s`, 'Jak dlouho musí zraněný uvnitř odpočívat, než se začne léčit', 60], home: [(v) => `V domě: +${v} za s`, 'Dům musí držet vlastní strana', 10],
  tent: [(v) => `Ve stanu: +${v} za s`, 'V jakémkoli stanu, i pro jezdce', 10], healer: [(v) => `U lékárníka, lazebníka: +${v} za s`, 'Vyléčí i otravu', 10],
  open: [(v) => `Oheň venku: −${v} za s`, 'V plné síle ohně; slabší oheň pálí méně, 0 = nezraňuje', 40], inside: [(v) => `V hořícím domě: −${v} za s`, 'V plné síle ohně, 0 = nezraňuje', 40],
};
type Key = RankKey | PlainKey;
/** Jméno řádku, jednotka v popisku a čím se hodnota násobí, než se ukáže. */
const ROWS: Record<Key, readonly [name: string, title: string, show?: number]> = {
  hp: ['Životy', 'Kolik zranění vydrží'], speed: ['Rychlost', 'Čtverců za sekundu'], armor: ['Zbroj', 'Zmenší každé utržené zranění'],
  melee: ['Boj zblízka', 'Zranění za sekundu'], shield: ['Štít (%)', 'Kolik střel zepředu zachytí', 100], charge: ['Nájezd', 'Zranění nárazem při plném rozjezdu'],
  accuracy: ['Přesnost (%)', 'Šance na zásah zblízka', 100], range: ['Přesný dostřel', 'Na kolik čtverců se dá dobře mířit; střela doletí o něco dál'], damage: ['Zranění střelou', 'Jednou střelou'], pierce: ['Průraznost', 'Kolik zbroje střela nevnímá'], reload: ['Nabíjení (s)', 'Sekund mezi střelami'],
  xp: ['Zkušenosti', 'Kolik je jich na úroveň potřeba'], chopSeconds: ['Kácení (s)', 'Sekund na strom'], mineSeconds: ['Lámání (s)', 'Sekund na kámen'],
};

/** Editor vlastností postav: rychlé posuvníky, útok proti typům a tabulka úrovní s náhledem výstroje. */
export function unitEditor(dialog: HTMLDialogElement, o: UnitEditorOptions): void {
  let { units } = o;
  let id = units[o.selected] ? o.selected : Object.keys(units)[0]!;
  let rank = o.rank;
  const canvas = el('canvas', { className: 'preview' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Náhled výstroje na všech úrovních');
  const preview = new Lineup(canvas, o.rules, o.side);
  const bars = el('div', { className: 'bars' });
  const levels = (): number => units[id]!.ranks?.length ?? 1;
  const show = (): void => {
    const u = units[id]!;
    const r = u.ranks?.[rank - 1];
    bars.replaceChildren(el('strong', {}, r ? `${rank}. ${r.name}: ${r.gear}` : u.name),
      statBars(units, o.rules.combat, id, rank, true), ...(u.ranks?.[rank] ? [el('small', {}, `Zelený konec přidá ${rank + 1}. úroveň.`)] : []),
      ...(u.engine || u.ship ? [] : [el('h3', {}, 'Proti komu'), versusBars(units, o.rules.combat, id, rank), versusNote()]));
    preview.show(id, levels(), rank);
  };
  const files = careOf(o.rules.combat);
  let { care } = o;
  const cared = (): boolean => CARE.some((k) => care[k] !== files[k]);
  const commit = (): void => { const own = CARE.filter((k) => care[k] !== files[k]); o.change({ ...tuningOf(o.defaults, units), ...(own.length > 0 ? { [ALL]: { care: Object.fromEntries(own.map((k) => [k, care[k]])) } } : {}) }); show(); };
  const changed = (k: string): boolean => tuningOf({ [k]: o.defaults[k]! }, { [k]: units[k]! })[k] !== undefined;

  const draw = (): void => {
    const u = units[id]!;
    const base = o.defaults[id]!;
    rank = Math.min(rank, levels());
    const { ranks } = u;
    const quick: HTMLElement[] = [];
    // Posuvník mění první úroveň a ostatní úměrně s ní. Poměr se počítá od stavu před tažením, aby se zaokrouhlení nesčítalo.
    const slider = (name: string, key: RankKey, keys: readonly RankKey[], unit = ''): HTMLElement => {
      const was = structuredClone(ranks!);
      const [min, max, step] = LIMITS[key];
      const at = was[0]![key]!;
      const e = range((v) => `${name}: ${say(v, 2)}${unit}`, at, min, Math.min(max, Math.max(base.ranks![0]![key]! * 3, at)), step, (v) => { const copy = structuredClone(was); scaleRanks(copy, keys, v / at); copy[0]![key] = fit(key, v); u.ranks = copy; show(); });
      e.querySelector('input')!.addEventListener('change', () => { commit(); draw(); });
      return e;
    };
    if (ranks) {
      const blow = blowKey(u);
      quick.push(slider('Životy', 'hp', ['hp']), slider('Rychlost', 'speed', ['speed'], ' čtverce za s'),
        slider(u.shot ? 'Zranění střelou' : 'Síla útoku', blow, ['melee', 'charge', 'damage']));
      const grow = range((v) => `Co přidá povýšení: ${v} %`, Math.round(growth(base.ranks!, ranks) * 20) * 5, 0, 300, 5, (v) => { const copy = structuredClone(ranks); setGrowth(base.ranks!, copy, v / 100); u.ranks = copy; show(); });
      grow.querySelector('input')!.addEventListener('change', () => { commit(); draw(); });
      quick.push(grow);
    }
    const against = roles.map((r) => {
      const [min, max, step] = LIMITS.against;
      const e = range((v) => `${cap(ROLES[r])}: ×${say(v, 2)} ${grade(v).word}`, u.against?.[r] ?? 1, min, max, step, (v) => { const n = fit('against', v); u.against = { ...u.against }; if (n === 1) delete u.against[r]; else u.against[r] = n; show(); });
      e.querySelector('input')!.addEventListener('change', () => { commit(); });
      return e;
    });

    const cell = (key: Key, value: number, was: number, label: string, set: (v: number) => void, off = false): HTMLElement => {
      const k = ROWS[key][2] ?? 1;
      const [min, max, step] = LIMITS[key];
      const e = el('input', { type: 'number', min: String(Number((min * k).toFixed(2))), max: String(max * k), step: String(Number((step * k).toFixed(3))), value: String(Number((value * k).toFixed(3))), disabled: off, ariaLabel: label, title: value === was ? '' : `Původně ${say(was * k, 2)}`, onchange: () => { if (Number.isFinite(e.valueAsNumber)) { set(fit(key, e.valueAsNumber / k)); commit(); } draw(); } });
      if (value !== was) e.classList.add('own');
      return el('td', {}, e);
    };
    const row = (key: Key, cells: HTMLElement[]): HTMLElement => el('tr', {}, el('th', { scope: 'row', title: ROWS[key][1] }, ROWS[key][0]), ...cells);
    const body = ranks
      ? [...rankKeys(base).map((k) => row(k, ranks.map((r, i) => cell(k, r[k]!, base.ranks![i]![k]!, `${ROWS[k][0]}, úroveň ${i + 1}`, (v) => { r[k] = v; if (k === 'xp') for (let j = 1; j < ranks.length; j++) ranks[j]!.xp = Math.max(ranks[j]!.xp, ranks[j - 1]!.xp + LIMITS.xp[2]); }, k === 'xp' && i === 0)))),
        ...Object.entries(o.rules.resources).map(([g, rule]) => el('tr', {}, el('th', { scope: 'row', title: 'Cena výstroje při povýšení' }, `Cena: ${rule.name.toLowerCase()}`), ...ranks.map((r, i) => {
          const [v, was] = [r.cost?.[g] ?? 0, base.ranks![i]!.cost?.[g] ?? 0];
          const e = el('input', { type: 'number', min: '0', max: String(LIMITS.cost[1]), step: '1', value: String(v), disabled: i === 0, ariaLabel: `Cena, ${rule.name}, úroveň ${i + 1}`, title: v === was ? '' : `Původně ${was}`, onchange: () => { if (Number.isFinite(e.valueAsNumber)) { r.cost = { ...r.cost, [g]: fit('cost', e.valueAsNumber) }; commit(); } draw(); } });
          if (v !== was) e.classList.add('own');
          return el('td', {}, e);
        })))]
      : plainKeys(base).map((k) => row(k, [cell(k, u[k]!, base[k]!, ROWS[k][0], (v) => { u[k] = v; })]));
    const head = ranks ? [el('tr', {}, el('th', {}, 'Úroveň'), ...ranks.map((r, i) => { const b = el('button', { type: 'button', title: `${r.name}: ${r.gear}`, onclick: () => { rank = i + 1; draw(); } }, String(i + 1)); b.setAttribute('aria-pressed', String(i + 1 === rank)); return el('th', { scope: 'col' }, b); }))] : [];

    const form = el('div', { className: 'form' }, el('p', {}, u.about),
      ...(ranks ? [el('h3', {}, 'Rychlé ladění všech úrovní'), el('div', { className: 'pair' }, ...quick)] : []),
      el('h3', {}, 'Útok proti typům'), el('div', { className: 'pair' }, ...against),
      el('h3', {}, ranks ? 'Úrovně' : 'Vlastnosti'), el('table', { className: 'levels' }, el('thead', {}, ...head), el('tbody', {}, ...body)),
      el('small', {}, 'Oranžová čísla jsou jiná než původní.'),
      el('div', { className: 'row' }, el('button', { disabled: !changed(id), onclick: () => { units[id] = structuredClone(base); commit(); draw(); } }, `Původní ${u.name.toLowerCase()}`)));

    const wards = CARE.map((k) => {
      const [text, title, most] = CARES[k];
      const [min, , step] = LIMITS[k];
      const e = range((v) => text(say(v, 1)), care[k], min, Math.max(most, care[k]), step, (v) => { care = { ...care, [k]: fit(k, v) }; });
      e.title = title;
      e.querySelector('input')!.addEventListener('change', () => { commit(); draw(); });
      return e;
    });
    form.append(el('h3', {}, `Léčení a oheň, společné všem druhům${cared() ? ' *' : ''}`), el('small', {}, 'Životy, které se za sekundu vrátí nebo ubudou.'), el('div', { className: 'pair' }, ...wards),
      el('div', { className: 'row' }, el('button', { disabled: !cared(), onclick: () => { care = { ...files }; commit(); draw(); } }, 'Původní léčení a oheň')));

    const scroll = dialog.querySelector('.form')?.scrollTop ?? 0;
    dialog.replaceChildren(el('h2', {}, 'Vlastnosti jednotek'),
      el('div', { className: 'sidebox' }, segments('', id, Object.entries(units).map(([k, r]) => [k, `${r.name}${changed(k) ? ' *' : ''}`, unitPicture(k)] as const), (v) => { id = v; draw(); }, Object.keys(units).length)),
      el('div', { className: 'soils walls units sidebox' }, el('div', { className: 'side' }, canvas, bars), form),
      el('small', {}, 'Změny platí hned pro všechny na mapě a jdou vrátit tlačítkem Zpět. Uložená hra a mapa si je nesou s sebou.'),
      el('div', { className: 'row' },
        el('button', { title: 'Soubor patří do složky druhu v src/units', onclick: () => o.download(id, units[id]!) }, 'Stáhnout rules.json'),
        el('button', { disabled: !Object.keys(units).some(changed) && !cared(), onclick: () => { units = structuredClone(o.defaults); care = { ...files }; commit(); draw(); } }, 'Vrátit všechny původní'),
        el('button', { onclick: () => dialog.close() }, 'Zavřít')));
    form.scrollTop = scroll;
    show();
  };
  dialog.classList.add('wide', 'broad');
  dialog.addEventListener('close', () => { dialog.classList.remove('wide', 'broad'); preview.dispose(); o.closed(); }, { once: true });
  preview.pick = (r) => { rank = r; draw(); };
  draw();
  if (!dialog.open) dialog.showModal();
  show();
}

/** Řada figurek od první do poslední úrovně, stejných jako ve hře. */
class Lineup {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
  private readonly figures: Figures;
  private readonly ground = new THREE.Mesh(new THREE.CircleGeometry(6, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#7f9a52' }));
  private yaw = 0.35;
  private now = '';
  private row: Figure[] = [];
  /** Hráč klikl na figurku. */
  pick: (rank: number) => void = () => undefined;

  constructor(private readonly canvas: HTMLCanvasElement, rules: Rules, private readonly side: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.figures = new Figures(() => rules.combat.sides);
    const sun = new THREE.DirectionalLight('#fff1d8', 2.6);
    sun.position.set(-2, 5, 4);
    this.scene.add(this.figures.group, this.ground, sun, new THREE.HemisphereLight('#cfe4f5', '#6d6a4e', 1.7));
    let moved = 0;
    canvas.addEventListener('pointerdown', (e) => { moved = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) { moved += Math.abs(e.movementX); this.yaw += e.movementX * 0.012; this.render(); } });
    canvas.addEventListener('pointerup', (e) => { if (moved < 4) this.click(e); });
  }
  private click(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const near = this.row.map((f, i) => [Math.abs(f.root.position.clone().project(this.camera).x - x), i] as const).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 0.25) this.pick(near[1] + 1);
  }
  show(kind: string, levels: number, rank: number): void {
    if (this.now !== `${kind},${levels}`) {
      this.now = `${kind},${levels}`;
      this.figures.group.clear();
      this.row = Array.from({ length: levels }, (_, i) => {
        const f = this.figures.make(kind, this.side, i + 1);
        // Nátah a munici ukáže jen v boji, tady stojí v klidu.
        f.tool.position.set(f.shape.rest[0], f.shape.rest[1], f.shape.rest[2]);
        f.tool.rotation.z = f.shape.rest[3];
        if (f.shield) { f.shield.position.set(-0.13, 0.09, 0); f.shield.scale.setScalar(0.72); }
        f.root.position.set((i - (levels - 1) / 2) * 0.62, 0, 0);
        this.figures.label(f);
        return f;
      });
    }
    this.row.forEach((f, i) => { f.ring.visible = i + 1 === rank; });
    this.render();
  }
  private render(): void {
    const w = this.canvas.clientWidth || 400;
    const h = this.canvas.clientHeight || 220;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.position.set(0, 1.25, 3.35 * Math.max(1, 2.1 / this.camera.aspect));
    this.camera.lookAt(0, 0.4, 0);
    this.camera.updateProjectionMatrix();
    for (const f of this.row) { f.root.rotation.y = -Math.PI / 2 + this.yaw; this.figures.face(f, this.camera); }
    rovne(() => this.renderer.render(this.scene, this.camera));
  }
  dispose(): void {
    this.figures.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
