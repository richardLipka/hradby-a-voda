import type { Army, Fighter, Order } from '../sim/army/army';
import { has, LINE } from '../sim/army/field';
import { type Formation, FORMATIONS } from '../sim/army/formation';
import type { SideRule, UnitRule } from '../sim/rules';
import { unitPicture } from '../units/models';
import { el } from './dom';
import { image } from './fields';
import { picture } from './pictures';
import type { ToolSettings } from './tools';

/** Lišta pluků dole uprostřed: uložené pluky, jejich výběr, formace a povely. Stejná na rovné mapě i na křivé síti. */
export interface TroopHost<U extends Fighter> {
  army(): Army<U>;
  people(): readonly U[];
  units(): Record<string, UnitRule>;
  sides(): readonly SideRule[];
  /** Kdo teď poslouchá. */ chosen(): number[];
  /** Vybere postavy a zapne nástroj Postavy. */ pick(ids: number[]): void;
  order(ids: number[], o: Order): void;
  /** Přesune pohled nad vybrané. */ look(ids: number[]): void;
  s(): ToolSettings;
  /** Ukáže na mapě dostřel postav; prázdný seznam ho schová. */ rings(ids: number[]): void;
  /** Překreslí panel nástroje, když se tu změní povel. */ again(): void;
}

export class TroopBar<U extends Fighter> {
  private readonly box = el('div', { id: 'troops', className: 'panel', hidden: true, role: 'region', ariaLabel: 'Pluky' });
  private key_ = '';
  private ringKey = '';
  constructor(private readonly host: TroopHost<U>) {
    document.body.append(this.box);
    setInterval(() => this.refresh(), 250);
  }

  /** Shift a číslo vybere pluk, podruhé na něj přesune pohled. true = klávesa něco udělala. */
  key(e: KeyboardEvent): boolean {
    const n = e.shiftKey ? Number(/^Digit([1-9])$/.exec(e.code)?.[1] ?? 0) : 0;
    const t = n > 0 ? this.host.army().troops.all.get(n) : undefined;
    if (!t) return false;
    if (this.leads() && this.host.army().wholeTroop(this.host.chosen()) === t) this.host.look([...t.members]); else this.select([...t.members]);
    return true;
  }
  private leads(): boolean { const s = this.host.s(); return s.tool === 'unit' && s.unitMode === 'lead'; }
  private select(ids: number[]): void { this.host.pick(ids); this.refresh(); }
  private give(ids: number[], o: Order): void { this.host.order(ids, o); this.host.again(); this.refresh(); }

  /** Obrysy se počítají znovu, jen když se vybraní pohnuli nebo mají jiný dostřel. */
  private rings(ids: number[]): void {
    const key = ids.length === 0 ? '' : this.host.army().reaches(ids).map(({ at, gun }) => [at.x.toFixed(1), at.y.toFixed(1), at.h.toFixed(1), gun.range, gun.far, gun.least].join()).join(';');
    if (key === this.ringKey) return;
    this.ringKey = key;
    this.host.rings(key === '' ? [] : ids);
  }

  refresh(): void {
    const { host } = this;
    const army = host.army();
    const people = new Map(host.people().map((u) => [u.id, u]));
    const s = host.s();
    const leads = this.leads();
    const chosen = leads ? host.chosen().filter((id) => people.has(id)) : [];
    /** Kdo z vybraných může nosit vodu a jestli už ji nosí. */
    const carriers = chosen.filter((id) => army.chores.carries(people.get(id)!));
    const dousing = carriers.length > 0 && carriers.every((id) => army.soldier(people.get(id)!).chore?.do === 'douse');
    const plundering = chosen.some((id) => army.soldier(people.get(id)!).chore?.do === 'plunder');
    const burning = carriers.length > 0 && army.chores.burning;
    const fighters = chosen.filter((id) => army.fights(people.get(id)!));
    const shooters = chosen.some((id) => army.aims(people.get(id)!));
    this.rings(shooters && (s.unitRange || s.unitSpot) ? chosen : []);
    const flight = fighters.length > 0 && fighters.every((id) => army.soldier(people.get(id)!).retreat === army.soldier(people.get(fighters[0]!)!).retreat) ? army.soldier(people.get(fighters[0]!)!).retreat : undefined;
    const troops = [...army.troops.all.values()].map((t) => ({ t, us: t.members.flatMap((id) => people.get(id) ?? []) })).filter((o) => o.us.length > 0).sort((a, b) => a.t.id - b.t.id);
    const now = army.wholeTroop(chosen);
    const cards = troops.map(({ t, us }) => {
      const kinds = Object.entries(host.units()).flatMap(([id, r]) => { const n = us.filter((u) => u.kind === id).length; return n > 0 ? [{ id, n, name: r.name }] : []; }).sort((a, b) => b.n - a.n);
      const hp = us.reduce((n, u) => n + army.hp(u), 0) / us.reduce((n, u) => n + army.maxHp(u), 0);
      return { id: t.id, side: army.side(us[0]!), kinds, hp: Math.ceil(hp * 20) / 20, on: t === now, fights: t.attack !== undefined || us.some((u) => army.soldier(u).alert > 0) };
    });
    const spears = chosen.filter((id) => host.units()[people.get(id)!.kind]!.brace);
    const riders = chosen.some((id) => host.units()[people.get(id)!.kind]!.charge);
    const lined = spears.length > 0 && spears.every((id) => has(army.soldier(people.get(id)!), LINE));
    const why = fighters.length > 1 && !now ? army.whyNoTroop(chosen) ?? '' : null;
    const ships = chosen.filter((id) => army.ship(people.get(id)!));
    const landing = ships.some((id) => army.fleet.state(people.get(id)!)!.aboard > 0) || chosen.some((id) => army.aboard(people.get(id)!));
    const key = JSON.stringify([landing, cards, chosen, now?.shape, now?.depth, lined, riders, shooters, flight, s.unitSpot, s.unitRange, s.unitCharge, s.unitPlunder, carriers.length, dousing, plundering, burning, why, leads]);
    if (key === this.key_ || this.box.matches(':has(button:active)')) return;
    this.key_ = key;
    this.box.hidden = cards.length === 0 && chosen.length === 0;
    // Kdo ovládá lištu klávesnicí, nepřijde o místo.
    const focus = this.box.contains(document.activeElement) ? [...this.box.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
    const button = (name: string, pic: string, title: string, run: () => void, on?: boolean): HTMLButtonElement => {
      const b = el('button', { type: 'button', title, onclick: run }, image(picture(pic)!), el('span', {}, name));
      if (on !== undefined) b.setAttribute('aria-pressed', String(on));
      return b;
    };
    /** Povel, který čeká na klik do mapy. */
    const aim = (what: 'unitSpot' | 'unitCharge' | 'unitPlunder'): void => { const on = !s[what]; s.unitSpot = s.unitCharge = s.unitPlunder = false; s[what] = on; host.again(); this.refresh(); };
    const group = (label: string, ...l: HTMLElement[]): HTMLElement => el('div', { role: 'group', ariaLabel: label }, ...l);
    const orders = chosen.length === 0 ? [] : [el('div', { className: 'orders' },
      ...(now ? [group('Formace', ...(Object.entries(FORMATIONS) as [Formation, string][]).map(([f, name]) => button(name, `formace.${f}`, `Formace ${name.toLowerCase()}`, () => this.give(chosen, { do: 'formation', formation: f }), now.shape === f)))] : []),
      group('Povely',
      ...(spears.length > 0 ? [button('Řada kopí', 'akce.kopi', lined ? 'Kopiníci zvednou kopí' : 'Kopiníci skloní kopí a zastaví nájezd zepředu', () => this.give(chosen, { do: 'line', on: !lined }), lined)] : []),
      ...(riders ? [button('Nájezd', 'akce.najezd', 'Klikni pak na soupeře nebo na místo. Jezdci se srovnají a vyrazí naráz.', () => aim('unitCharge'), s.unitCharge)] : []),
      ...(shooters ? [button('Na místo', 'akce.misto', 'Klikni pak na čtverec, na který mají střílet, i když tam nikdo není', () => aim('unitSpot'), s.unitSpot),
        button('Dostřel', 'akce.dostrel', 'Ukáže na mapě, kam vybraní dostřelí: zeleně dobře mířitelná vzdálenost, žlutě největší dostřel, červeně kam už je to moc blízko', () => { s.unitRange = !s.unitRange; host.again(); this.refresh(); }, s.unitRange)] : []),
      ...(fighters.length > 0 ? [
        button('Ústup', 'akce.ustup', 'Pomalu couvají od nepřítele, střelci mimo ohrožení kryjí ostatní. Klik na mapu určí kam, další stisk je zastaví.', () => this.give(chosen, { do: flight === 'withdraw' ? 'halt' : 'withdraw' }), flight === 'withdraw'),
        button('Úprk', 'akce.uprk', 'Utíkají, co jim nohy stačí, a nebrání se. Klik na mapu určí kam, další stisk je zastaví.', () => this.give(chosen, { do: flight === 'flee' ? 'halt' : 'flee' }), flight === 'flee')] : []),
      ...(fighters.length > 0 ? [button('Drancovat', 'akce.drancovat', plundering ? 'Drancují pole, další stisk je zastaví' : 'Klikni pak na pole s úrodou. Vojáci ho políčko po políčku zničí celé.', () => { if (plundering) this.give(chosen, { do: 'halt' }); else aim('unitPlunder'); }, plundering || s.unitPlunder)] : []),
      ...(burning || dousing ? [button('Hasit', 'akce.hasit', dousing ? 'Nosí vodu a hasí, další stisk je zastaví' : 'Pěší poběží s kbelíky k nejbližší vodě a budou hasit, dokud hoří', () => this.give(carriers, { do: dousing ? 'halt' : 'douse' }), dousing)] : []),
      ...(landing ? [button('Vylodit', 'akce.vylodit', 'Loď dojede k nejbližšímu molu nebo břehu a vojáci vystoupí', () => this.give(chosen, { do: 'unload' }))] : []),
      button('Stát', 'akce.stat', 'Všichni se zastaví, kde jsou', () => this.give(chosen, { do: 'halt' }))),
      ...(now || (chosen.length > 1 && army.squadOf(chosen[0]!)) ? [group('Čelo',
        button('Doleva', 'akce.vlevo', 'Otočit čelo doleva', () => this.give(chosen, { do: 'turn', by: -45 })),
        button('Doprava', 'akce.vpravo', 'Otočit čelo doprava', () => this.give(chosen, { do: 'turn', by: 45 })),
        button('K soupeři', 'akce.celem', 'Otočit čelo k nejbližšímu soupeři', () => this.give(chosen, { do: 'turn', by: 'foe' })))] : []))];
    const list = cards.map((c) => {
      const b = el('button', { type: 'button', className: c.fights ? 'troop fights' : 'troop', title: `${c.id}. pluk: ${c.kinds.map((k) => `${k.name.toLowerCase()} ${k.n}×`).join(', ')}. Dvojklik na něj přesune pohled${c.id < 10 ? `, klávesy Shift + ${c.id}` : ''}.`, onclick: () => this.select([...army.troops.all.get(c.id)?.members ?? []]), ondblclick: () => host.look([...army.troops.all.get(c.id)?.members ?? []]) },
        el('div', {}, el('b', {}, String(c.id)), ...c.kinds.slice(0, 3).map((k) => el('span', {}, image(unitPicture(k.id)), String(k.n))), ...(c.kinds.length > 3 ? [el('span', {}, '…')] : [])), el('meter', { min: 0, max: 1, low: 0.34, high: 0.67, optimum: 1, value: c.hp, title: `Životy ${Math.round(c.hp * 100)} %` }));
      b.style.setProperty('--side', host.sides()[c.side]?.color ?? 'transparent');
      b.setAttribute('aria-pressed', String(c.on));
      return b;
    });
    const save = why === null ? [] : [el('button', { type: 'button', className: 'save', disabled: why !== '', title: why || 'Vybraní se spojí do pluku a zůstanou v liště', onclick: () => this.give(chosen, { do: 'enroll' }) }, image(picture('akce.oddil')!), el('span', {}, `Uložit jako pluk (${chosen.length})`))];
    this.box.replaceChildren(...orders, ...(list.length + save.length > 0 ? [el('div', { className: 'list', role: 'group', ariaLabel: 'Uložené pluky' }, ...list, ...save)] : []));
    if (focus >= 0) this.box.querySelectorAll('button')[focus]?.focus();
  }
}

/** Výběr obdélníkem: Shift a tažení. Vrátí, koho obdélník obkroužil. */
export class Marquee {
  private from: { x: number; y: number } | null = null;
  private readonly box = el('div', { id: 'marquee', hidden: true });
  constructor() { document.body.append(this.box); }
  get active(): boolean { return this.from !== null; }
  start(e: PointerEvent): void { this.from = { x: e.clientX, y: e.clientY }; }
  move(e: PointerEvent): void {
    const f = this.from;
    if (!f) return;
    this.box.hidden = Math.hypot(e.clientX - f.x, e.clientY - f.y) < 6;
    Object.assign(this.box.style, { left: `${Math.min(f.x, e.clientX)}px`, top: `${Math.min(f.y, e.clientY)}px`, width: `${Math.abs(e.clientX - f.x)}px`, height: `${Math.abs(e.clientY - f.y)}px` });
  }
  cancel(): void { this.from = null; this.box.hidden = true; }
  /** null = netáhlo se, byl to jen klik. Vojáci mají přednost před dělníky a cizí strana se nebere. */
  end<U extends Fighter>(e: PointerEvent, army: Army<U>, side: number | null, seen: readonly { u: U; x: number; y: number }[]): number[] | null {
    const f = this.from;
    const clicked = this.box.hidden;
    this.move(e);
    this.cancel();
    if (!f || clicked) return null;
    const [x0, x1, y0, y1] = [Math.min(f.x, e.clientX), Math.max(f.x, e.clientX), Math.min(f.y, e.clientY), Math.max(f.y, e.clientY)];
    const inside = seen.filter((o) => o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1).map((o) => o.u);
    const own = inside.filter((u) => army.side(u) === side);
    const mine = own.length > 0 ? own : inside.filter((u) => army.side(u) === army.side(inside[0]!));
    const men = mine.filter((u) => army.able(u));
    return (men.length > 0 ? men : mine).map((u) => u.id);
  }
}
