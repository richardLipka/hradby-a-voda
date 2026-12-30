import { picture } from './pictures';
import { type Merlon, MERLONS, hasMerlons, merlonOf, costOf, DOOR_AUTO, DOOR_NONE, doorChoices, canRoof, groundDoor, GATES, hasRoof, isPassage, isWaterGate, TOWERS, walkwayCost } from '../sim/walls';
import { finishAt, bridgeTowerCost, towerRoof, sliceOf, towerAt, TOWER_HEIGHTS } from '../sim/viaducts';
import type { Command, World } from '../sim/world';
import { el } from './dom';
import { select, command, image } from './fields';

export interface StructureMenuOptions {
  world: World;
  tile: number;
  /** Natočení kamery, aby šipky u stran seděly s obrazovkou. */
  yaw: number;
  icons: (resource: string) => string;
  /** Staví se zrovna zdarma? */
  free: () => boolean;
  command: (c: Command) => void;
  toggleGate: () => void;
  send: () => void;
}

/** Volba s obrázkem. */
const pictured = (key: string, name: string, onclick: () => void): HTMLButtonElement => el('button', { type: 'button', className: 'action', onclick }, image(picture(key) ?? ''), name);
/** Místní nabídka věže a brány: materiál, vrata a poslání dělníka. */
export class StructureMenu {
  private box: HTMLElement | null = null;

  /** S pinned se kreslí natrvalo do panelu výběru, bez něj je to plovoucí nabídka. */
  constructor(private readonly pinned?: HTMLElement) {
    if (pinned) { this.box = pinned; return; }
    addEventListener('pointerdown', (e) => { if (this.box && !this.box.contains(e.target as Node)) this.close(); }, true);
    addEventListener('wheel', (e) => { if (this.box && !this.box.contains(e.target as Node)) this.close(); }, { capture: true, passive: true });
    addEventListener('blur', () => this.close());
    addEventListener('keydown', (e) => {
      if (!this.box) return;
      // Zkratky hry při otevřené nabídce neplatí, mezerník a Enter patří tlačítkům.
      e.stopPropagation();
      if (e.key === 'Escape') this.close();
    }, true);
  }

  close(): void { if (this.pinned) return; this.box?.remove(); this.box = null; }
  show(o: StructureMenuOptions): void { this.draw(o); }

  open(x: number, y: number, o: StructureMenuOptions): void {
    this.close();
    this.box = el('div', { id: 'menu' });
    this.box.setAttribute('role', 'dialog');
    this.box.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.append(this.box);
    this.draw(o);
    const { offsetWidth: w, offsetHeight: h } = this.box;
    this.box.style.left = `${Math.max(8, Math.min(x + 4, innerWidth - w - 8))}px`;
    this.box.style.top = `${Math.max(8, Math.min(y + 4, innerHeight - h - 8))}px`;
    this.box.querySelector('input')?.focus();
  }

  private draw(o: StructureMenuOptions): void {
    const { world, tile } = o;
    const s = world.structures[tile];
    if (this.box && !s && world.viaductAt(tile % world.w, Math.floor(tile / world.w))) { this.drawSpan(o); return; }
    if (!this.box || !s || (s.type !== 'tower' && s.type !== 'gate')) { this.close(); return; }
    const { type } = s;
    const title = s.type === 'tower' ? `Věž, ${TOWERS[s.size]}` : `Brána, ${GATES[s.size]}`;
    if (!this.pinned) this.box.setAttribute('aria-label', title);
    const run = (c: Command): void => { o.command(c); this.draw(o); };
    const wall = world.wallKindAt(tile);
    const auto = el('input', { type: 'checkbox', checked: s.auto, onchange: () => { run({ type: 'material', tile, auto: auto.checked, free: o.free() }); this.box?.querySelector('input')?.focus(); } });
    const kinds = Object.entries(world.rules.walls).map(([id, r]) => {
      const swatch = el('span', { className: 'swatch' });
      swatch.style.background = r.color;
      const cost = id === s.kind || s.auto || o.free() ? '' : costOf(world.rules, type, { ...s, kind: id }).map(([res, n]) => `${o.icons(res)} ${n}`).join(' ');
      // Dokud se materiál přebírá, ruční volba by neplatila.
      const b = el('button', { disabled: s.auto, onclick: () => run({ type: 'material', tile, auto: false, kind: id, free: o.free() }) }, swatch, r.name, el('span', {}, cost));
      b.setAttribute('aria-pressed', String(id === s.kind));
      return b;
    });
    const note = !s.auto ? '' : wall ? 'Materiál určuje hradba. Vlastní vybereš po zrušení přebírání.' : 'Teď u ní žádná hradba není, přizpůsobí se, až ji postavíš.';
    const main = world.structures[tile - s.at[0] - s.at[1] * world.w];
    this.box.replaceChildren(el('strong', {}, title), el('label', {}, auto, ' Převzít materiál z hradby'), ...kinds, ...(note ? [el('small', {}, note)] : []), el('hr'));
    if (s.type === 'tower' && !s.ruined) this.box.append(...this.towerOptions(o, run));
    if (canRoof(s.type, s.size) && !s.ruined) this.box.append(el('div', { className: 'pair' }, ...([[true, 'Se střechou'], [false, 'Bez střechy']] as const).map(([on, name]) => {
      const b = pictured(`strecha.${on}`, name, () => run({ type: 'roof', tile, on }));
      b.setAttribute('aria-pressed', String(hasRoof(world.rules.walls[s.kind]!, s) === on));
      return b;
    })));
    if (!s.ruined && hasMerlons(world.rules.walls[s.kind]!, s)) this.box.append(select<Merlon | null>('Tvar cimbuří', s.merlon ?? null, [[null, `podle druhu (${MERLONS[merlonOf(world.rules.walls[s.kind]!)]})`], ...(Object.entries(MERLONS) as [Merlon, string][])], (merlon) => run({ type: 'merlon', tiles: [tile], merlon })));
    if (isWaterGate(s)) {
      const on = s.walkway ?? false;
      const cost = on || o.free() ? '' : ` ${walkwayCost(world.rules, s.size).map(([res, n]) => `${o.icons(res)} ${n}`).join(' ')}`;
      const lane = el('input', { type: 'checkbox', checked: on, onchange: () => { run({ type: 'walkway', tile, on: lane.checked, free: o.free() }); } });
      this.box.append(el('label', {}, lane, ` Lávka na vratech${cost}`));
    }
    if (main && isPassage(main)) this.box.append(command(main.open ? 'Zavřít bránu' : 'Otevřít bránu', () => { this.close(); o.toggleGate(); }));
    if (!s.ruined) this.box.append(command('Poslat sem dělníka', () => { this.close(); o.send(); }));
  }

  /** Nabídka mostu přes údolí: padací díl a mostní věž. */
  private drawSpan(o: StructureMenuOptions): void {
    const { world, tile } = o;
    const [x, y] = [tile % world.w, Math.floor(tile / world.w)];
    const v = world.viaductAt(x, y)!;
    const title = world.spanRule(v).name;
    this.box!.setAttribute('aria-label', title);
    const button = (name: string, f: () => void): HTMLElement => command(name, () => { this.close(); f(); });
    const here = sliceOf(v, x, y) === v.draw;
    const tower = towerAt(v, x, y);
    const build = (high: number): HTMLElement => {
      const cost = o.free() ? '' : ` ${bridgeTowerCost(world.spanRule(v), high).map(([res, n]) => `${o.icons(res)} ${n}`).join(' ')}`;
      return button(`${tool(high)}${cost}`, () => o.command({ type: 'bridgeTower', tile, on: true, high, free: o.free() }));
    };
    const far = finishAt(world, v);
    const price = (cost: [string, number][]): string => (o.free() || cost.length === 0 ? '' : ` ${cost.map(([res, n]) => `${o.icons(res)} ${n}`).join(' ')}`);
    const tool = (high: number): string => (!tower ? `Postavit věž: ${TOWER_HEIGHTS[high]}` : high ? 'Zvýšit věž' : 'Snížit věž');
    this.box!.replaceChildren(el('strong', {}, tower ? `Mostní věž, ${TOWER_HEIGHTS[tower.high]}` : title),
      ...(far ? [button(`Dostavět na druhý břeh${price(far.plan.cost)}`, () => o.command({ type: 'span', kind: v.kind, x0: x, y0: y, x1: far.x, y1: far.y, free: o.free() }))] : []),
      ...(tower ? [button(tower.open ? 'Zavřít bránu' : 'Otevřít bránu', o.toggleGate)] : []),
      ...(here ? [] : [0, 1].filter((h) => h !== tower?.high).map(build)),
      ...(tower ? [button(towerRoof(world.spanRule(v), tower) ? 'Sundat střechu' : 'Přidat střechu', () => o.command({ type: 'roof', tile, on: !towerRoof(world.spanRule(v), tower) }))] : []),
      ...(tower ? [button('Zbourat věž', () => o.command({ type: 'bridgeTower', tile, on: false, high: 0, free: true }))] : []),
      ...(v.draw < 0 && !tower ? [button('Vložit sem padací díl', () => o.command({ type: 'draw', tile, on: true, free: o.free() }))] : []),
      ...(here ? [button(v.open ? 'Zvednout padací díl' : 'Spustit padací díl', o.toggleGate)] : []),
      ...(v.draw >= 0 ? [button('Nahradit padací díl pevným', () => o.command({ type: 'draw', tile, on: false, free: o.free() }))] : []),
      ...((here && !v.open) || tower?.open === false ? [] : [button('Poslat sem dělníka', o.send)]));
    if (!this.pinned) this.box!.querySelector('button')?.focus();
  }

  /** Tvar a vchod věže. */
  private towerOptions(o: StructureMenuOptions, run: (c: Command) => void): HTMLElement[] {
    const { world, tile } = o;
    const s = world.structures[tile]!;
    const x = tile % world.w;
    const y = Math.floor(tile / world.w);
    const out: HTMLElement[] = [];
    if (world.rules.walls[s.kind]!.style !== 'wood') {
      out.push(el('div', { className: 'pair' }, ...([[true, 'Kulatá'], [false, 'Hranatá']] as const).map(([round, name]) => {
        const b = pictured(`kulata.${round}`, name, () => run({ type: 'tower', tile, round, free: o.free() }));
        b.setAttribute('aria-pressed', String(s.round === round));
        return b;
      })));
    }
    // Obrazovkový směr strany: východ míří při nulovém natočení doprava, jih dolů.
    const arrow = (side: number): string => '→↘↓↙←↖↑↗'[((Math.round((side * 2 * Math.PI / 4 + o.yaw) / (Math.PI / 4)) % 8) + 8) % 8]!;
    const names = ['východ', 'jih', 'západ', 'sever'];
    const halves = [['severní půlka', 'jižní půlka'], ['západní půlka', 'východní půlka']];
    const choices: [number, string][] = [[DOOR_AUTO, 'sám podle okolí'], ...doorChoices(world, x, y).map(({ door, free }): [number, string] => {
      const side = door % 4;
      return [door, `${arrow(side)} ${names[side]}${s.size === 2 ? `, ${halves[side % 2]![door >> 2]}` : ''}${free ? '' : ' (zastavěno)'}`];
    }), [DOOR_NONE, 'žádný']];
    const pick = el('select', { onchange: () => { run({ type: 'tower', tile, door: choices[pick.selectedIndex]![0], free: o.free() }); this.box?.querySelector('select')?.focus(); } }, ...choices.map(([, n]) => el('option', {}, n)));
    pick.selectedIndex = choices.findIndex(([d]) => d === s.door);
    out.push(el('label', { className: 'field' }, 'Vchod u paty', pick));
    if (s.door !== DOOR_NONE && !groundDoor(world, x, y)) out.push(el('small', {}, 'Vchod je teď zastavěný, do věže se dá jen z hradby.'));
    return out;
  }
}
