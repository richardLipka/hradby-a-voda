import type { CoverKind, ShipRule } from '../rules';
import type { Chore } from './chores';
import type { Place } from './holders';

/** Co musí mapa o postavách prozradit, aby se s nimi dalo velet a bojovat. Rovná mapa i křivá síť mají každá své vlastní provedení. */
export interface Fighter { id: number; kind: string }
/** Místo v prostoru: x, y na mapě a výška nohou h. */
export interface At { x: number; y: number; h: number }
/** Místo k stání v uzlu cesty; look je směr, kterým se dívá, když je jasný. */
export interface Seat extends At { look?: [number, number] }
/** Zábrana u postavy; dir ukazuje od postavy k ní, bez něj kryje dokola. gap = skutečný odstup, když není obvyklý. */
export interface Cover { kind: CoverKind; dir?: [number, number]; gap?: number; /** Nejvyšší kryt, když není obvyklý. */ most?: number }

/** Voda pod loděmi. Buňka = čtverec nebo buňka sítě na zemi; její číslo je zároveň uzel cesty v přízemí. */
export interface Sea<U> {
  /** Buňka pod místem, −1 = mimo mapu. */
  cell(x: number, y: number): number;
  /** Počet buněk; uzel cesty v patře je buňka + patro × count. */
  count: number;
  center(cell: number): [number, number];
  /** Buňky, které přiléhají stranou, ať je na nich cokoli. */
  around(cell: number): readonly number[];
  /** Hloubka vody, ve které loď propluje; 0 na souši, u stavby, u mola a pod mostem, pod který se nevejde. */
  depth(x: number, y: number, ship: Pick<ShipRule, 'tall' | 'beam'>): number;
  /** Výška hladiny, na souši výška země. */
  level(x: number, y: number): number;
  /** Dá se tu vystoupit? */
  land(cell: number): boolean;
  pier(cell: number): boolean;
  /** Položí loď na hladinu nebo člověka na palubu; look null = dívá se dál, kam chce. */
  float(u: U, x: number, y: number, h: number, look: readonly [number, number] | null): void;
  /** Vysadí člověka z paluby na buňku; false = nemá tam místo. */
  ashore(u: U, cell: number): boolean;
  /** Visí ještě nad vodou, i když už na žádné lodi není? */
  adrift(u: U): boolean;
}

export interface Battlefield<U extends Fighter> {
  /** Bez ní se na mapě neplaví. */
  sea?: Sea<U>;
  people(): readonly U[];
  /** Budova, ve které nebo na které postava je; null = venku nebo jen prochází. */
  place(u: U): Place | null;
  /** Kde postava je; null = uvnitř domu, není vidět ani se nedá trefit. */
  at(u: U): At | null;
  /** Kolik uzlů cesty jí zbývá; 0 = nikam nejde. */
  left(u: U): number;
  /** Pracuje nebo právě vchází do domu, takže nestřílí. */
  busy(u: U): boolean;
  /** Výška překážky v místě: terén, hradba, dům. */
  top(x: number, y: number): number;
  covers(u: U): readonly Cover[];
  /** Otočí postavu. */
  face(u: U, dx: number, dy: number): void;
  /** Zapálí místo, kam dopadl zápalný šíp. */
  ignite(x: number, y: number): void;
  /** Hoří v místě něco? */
  alight?(x: number, y: number): boolean;
  /** Jak silně (0 až 1) hoří tam, kde postava je, a jestli je uvnitř domu; null = nehoří. */
  heat?(u: U): { power: number; inside: boolean } | null;
  /** Hoří v uzlu cesty? */
  hot?(node: number): boolean;
  /** Je postava ve stanu? */
  tent?(u: U): boolean;
  /** Hořící buňky. */
  fires?(): number[];
  /** Vychrstne na buňku kbelík vody; true = uhasil ji. */
  douse?(cell: number): boolean;
  /** Dá se v uzlu nabrat voda: z řeky nebo jezera vedle, ze studny či kašny? */
  wet?(node: number): boolean;
  /** Co v uzlu na zemi roste a jestli se tam dá jít po pěšinách; null = nic, co by šlo zničit. */
  crop?(node: number): { kind: string; paths: boolean } | null;
  /** Pošlape úrodu v uzlu o tolik průchodů. */
  trample?(node: number, passes: number): void;
  /** Cesta k nejbližšímu uzlu, který splní goal; null = nevede. */
  nearest?(u: U, goal: (node: number) => boolean): number[] | null;
  /** Jak silně prší. */
  rain?(): number;

  // ---- cesta oddílu; uzel = čtverec nebo buňka a jeho patro
  node(u: U): number;
  /** Uzel, kde postava zůstane stát, a její místo v něm; null = místo nezabírá. */
  stand(u: U): { node: number; seat: number | undefined } | null;
  middle(node: number): At;
  /** Sousední uzly stejného patra, na které se dá přejít. */
  near(node: number): number[];
  seats(node: number): readonly Seat[] | null;
  /** Nejkratší cesta k uzlu, který splní goal; to je cíl, ke kterému se míří. Bez výchozího uzlu, null = nevede. */
  route(u: U, goal: (node: number) => boolean, to: number): number[] | null;
  /** Vyšle postavu po cestě a určí jí místo v posledním uzlu. */
  send(u: U, path: number[], seat: number | undefined): void;
  /** Má postava kolem sebe dost místa, aby lidé šli vedle sebe? */
  wide(u: U): boolean;
  // ---- obléhání; co mapa neumí, to stroje nedělají
  /** Kam se postava dívá. */
  look?(u: U): readonly [number, number];
  /** Stavba v místě, která se dá zbořit: kolik z ní zbývá od 0 do 1, kam mířit a jestli se dá projet otevřenou branou. */
  bulwark?(x: number, y: number): { name: string; left: number; at: At; open: boolean } | null;
  /** Ubere stavbě; true = povolila. */
  batter?(x: number, y: number, amount: number): boolean;
  /** Uzly na zemi, které k místu přiléhají stranou a dá se na nich stát. */
  beside?(node: number): number[];
  /** Ochoz nebo věž nad uzlem; null = nahoru se tu dostat nedá. */
  deck?(node: number): number | null;
  /** Postaví obsluhu na místo u stroje. */
  carry?(u: U, engine: U, x: number, y: number, look: readonly [number, number]): void;
  /** Smí postava do uzlu? Jezdec ne na hradbu, na střechu ani do domu. Bez odpovědi smí všichni všude. */
  rides?(u: U, node: number): boolean;
}

/** Rozkazy uložené jako součet: neútočit, držet místo, zápalné šípy, řada kopí, neničit úrodu. */
export const [HOLD_FIRE, STAY, FLAME, LINE, CAREFUL] = [1, 2, 4, 8, 16] as const;
export const ORDERS = HOLD_FIRE | STAY | FLAME | LINE | CAREFUL;
export interface Soldier {
  side: number; hp: number;
  /** Úroveň od 1. */ rank: number; xp: number;
  orders: number;
  /** Koho má podle rozkazu zasáhnout. */ target?: number;
  /** Nabíjí nebo se kryje, čeká na salvu, míří. */
  phase: 'load' | 'ready' | 'aim'; wait: number;
  /** Na koho míří a jestli ho sám nevidí. */ foe?: number; blind?: boolean;
  /** Kolik sekund ještě čeká na společnou salvu. */ salvo?: number;
  /** Jak dlouho ještě trvá poplach: kryje se a dává pozor. */ alert: number;
  /** Jak dlouho stojí na místě. */ still: number;
  /** Kam se dívá při míření. */ look?: [number, number];
  /** Bije se zblízka. */ stab?: boolean;
  /** Jde na soupeře nebo před ním ujíždí sám, ne na rozkaz. */ own?: boolean;
  /** Koho pronásleduje a kde ten tehdy stál. */ prey?: number; preyAt?: number;
  /** Zrychlení před soupeřem. */ rush?: number;
  /** Jede v nájezdu na rozkaz; po prvním nárazu se dá do boje. */ drive?: boolean;
  /** Projíždí po nárazu dál. */ wheel?: boolean;
  /** Odběhl z místa v oddílu; po boji se vrátí. */ strayed?: boolean;
  /** Odkud sám vyrazil a jestli se tam už vrací. */ home?: { at: At; node: number }; back?: boolean;
  /** Ustupuje čelem k soupeři, nebo utíká; cover = zastavil se a kryje ostatní. */ retreat?: 'withdraw' | 'flee'; cover?: boolean;
  /** Místo, na které má střílet, ať tam někdo je, nebo ne. */ spot?: At;
  /** Který stroj obsluhuje a jestli už u něj je. */ crew?: number; manning?: boolean;
  /** Na které lodi je, na kterém místě paluby stojí a jak dlouho už naskakuje. */ aboard?: number; deck?: number; hop?: number;
  /** Na kterou loď jde. */ boards?: number;
  /** Kde byl minule, kam se hýbe a kolik čtverců už ujel bez zastavení. */ last?: At; way?: [number, number]; dash?: number;
  /** Kolik sekund je ještě otrávený a kolik životů za sekundu ho to stojí. */ sick?: number; harm?: number;
  /** Kolik sekund už zraněný odpočívá pod střechou a za jak dlouho zase zkusí utéct z ohně. */ rest?: number; trapped?: number;
  /** Co má na práci: hasí, nebo drancuje. */ chore?: Chore;
  /** Uzel, ve kterém byl v minulém kroku; podle něj se pozná průchod polem. */ cell?: number;
  /** Kdy zase hledá cíl. */ next: number;
}
export const recruit = (side: number, hp: number): Soldier => ({ side, hp, rank: 1, xp: 0, orders: 0, phase: 'load', wait: 0, alert: 0, still: 0, next: 0 });
export const has = (s: Soldier, order: number): boolean => (s.orders & order) !== 0;
