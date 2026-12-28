import type { CutExtra, CutLook, DoorKind } from '../sim/houses';
import type { EndLook } from '../sim/viaducts';
import type { Land, StructureType, TreeRule } from '../sim/rules';

export type ToolId = 'unit' | 'inspect' | StructureType | 'door' | 'loggia' | 'tree' | 'rock' | 'raise' | 'lower' | 'level' | 'soil' | 'road' | 'clutter' | 'source' | 'measure' | 'culvert' | 'bridge' | 'erase';

export interface ToolInfo { id: ToolId; icon: string; name: string; key: string; hint: string; brush?: boolean }

export const TOOLS: (ToolInfo | null)[] = [
  { id: 'unit', icon: '🧑‍🌾', name: 'Dělník', key: '1', hint: 'Klikni na zem nebo na ochoz a dělník tam dojde, klikni na strom nebo skálu a začne těžit. Kliknutím na bránu nebo padací most je otevřeš či zavřeš.' },
  { id: 'inspect', icon: '🔍', name: 'Prohlížet', key: 'I', hint: 'Klikni na dům, věž, hradbu, bránu nebo most a ukáže se jeho objem, slohy a zvláštnosti.' },
  null,
  { id: 'house', icon: '🏠', name: 'Dům', key: '2', hint: 'Klikni na volné místo a postavíš dům, klikni na dům a přidáš podlaží. Tažením vznikne řada; sousední čtverce se spojí samy.' },
  { id: 'door', icon: '🗝️', name: 'Dveře', key: 'O', hint: 'Klikni na zeď domu a dostane tam dveře, i v patře. Dalším kliknutím stejné dveře zmizí. Dům, který má dveře od tebe, si sám žádné další nepřidá.' },
  { id: 'loggia', icon: '🪟', name: 'Lodžie', key: 'N', hint: 'Klikni na blok domu, nad kterým je patro. Zeď zmizí, vznikne balkon dovnitř a patro nad ním ponesou podpěry. Dalším kliknutím se zase zazdí, nebo dostane jiný tvar, když jsi ho mezitím změnil.' },
  { id: 'tower', icon: '🗼', name: 'Věž', key: '3', hint: 'Věž postavená na hradbě ji pohltí. K ochozu dostane dveře, na zemi má vchod z volné strany. Pravým tlačítkem na hotové věži změníš materiál, tvar, střechu i vchod.' },
  { id: 'wall', icon: '🧱', name: 'Hradba', key: '4', hint: 'Táhni myší a postavíš celou řadu, i šikmo; Shift drží rovný směr. Postavená po svahu na hraně kopce drží terén kolmo. Přes starou hradbu postavíš jinou.' },
  { id: 'gate', icon: '🚪', name: 'Brána', key: 'G', hint: 'Klikni do hradby a vznikne brána, která převezme její tvar. Vodní brána je nahoře otevřená a i zavřenou trochu prosakuje; s lávkou na vratech se po zavřené dá přejít. Kliknutím na hotovou bránu ji otevřeš nebo zavřeš, pravým tlačítkem změníš materiál.' },
  { id: 'bridge', icon: '🌉', name: 'Most', key: 'B', hint: 'Přes údolí nebo řeku táhni z jednoho břehu na druhý. Padací most je na jeden dílek: na zemi přes příkop, nahoře z ochozu k věži, bráně nebo vyšší hradbě. Kliknutím na hotový ho zvedneš nebo spustíš, pravým tlačítkem na most přes údolí do něj vložíš padací díl nebo postavíš mostní věž.' },
  { id: 'culvert', icon: '🕳️', name: 'Propustek', key: 'C', hint: 'Klikni na hradbu a u její paty vznikne otvor s mříží: voda proteče, jednotky ne. Dalším kliknutím zmizí.' },
  { id: 'tree', icon: '🌲', name: 'Rostliny', key: '5', hint: 'Zaškrtni jeden nebo víc druhů, na každé místo se jeden vylosuje. Táhni a sázej štětcem.', brush: true },
  { id: 'rock', icon: '🪨', name: 'Skála', key: '6', hint: 'Zdroj kamene pro dělníka.' },
  null,
  { id: 'raise', icon: '⛰️', name: 'Zvýšit', key: '7', hint: 'Zvedne body mřížky, nejvýš na úroveň 15. Táhni a zvedneš víc míst.', brush: true },
  { id: 'lower', icon: '⛏️', name: 'Snížit', key: '8', hint: 'Sníží body mřížky, nejníž na úroveň −10. Pod úrovní 0 je už hladina moře, u pobřeží tam nateče.', brush: true },
  { id: 'level', icon: '📐', name: 'Srovnat', key: '9', hint: 'Táhni přes oblast a celá se srovná na zvolenou úroveň.' },
  { id: 'soil', icon: '🟫', name: 'Povrch', key: 'P', hint: 'Natři zem jiným povrchem. Určuje, kolik vody se vsákne.', brush: true },
  { id: 'road', icon: '🛤️', name: 'Cesty', key: 'L', hint: 'Cestu táhni myší, vede středem čtverců i šikmo a navazuje jako hradba; Shift drží rovný směr. Dlažbou náměstí se maluje štětcem. Dlažba aspoň 3 × 3 je náměstí, užší je ulice.', brush: true },
  { id: 'clutter', icon: '⛲', name: 'Vybavení', key: 'F', hint: 'Kašny, lavičky, prádlo, ploty, pole a další drobnosti. Vyber věc z katalogu a polož ji, nebo přetáhni přes oblast a nech ji vybavit náhodně.' },
  { id: 'source', icon: '💧', name: 'Pramen', key: '0', hint: 'Pramen stále přidává vodu, i když hladina stoupá.' },
  { id: 'measure', icon: '📏', name: 'Měřit', key: 'M', hint: 'Ukáže hloubku vody pod myší. Kliknutím tam necháš vodočet, dalším kliknutím ho sebereš.' },
  null,
  { id: 'erase', icon: '🧹', name: 'Smazat', key: 'X', hint: 'Smaže stavbu, stromy, vybavení, skálu i pramen. Klik na horní patro nebo střechu ho z domu strhne, klik na zeď níž vyřízne jen ten blok.', brush: true },
];

export const toolInfo = (id: ToolId): ToolInfo => TOOLS.find((t) => t?.id === id)!;

export interface ToolSettings {
  tool: ToolId;
  brush: number;
  /** null = podle bodu, kde začalo tažení */
  level: number | null;
  /** O kolik úrovní mění terén Zvýšit a Snížit. */
  step: number;
  /** Druhy zaškrtnuté k sázení; na každé místo se z nich vylosuje jeden. */
  species: string[];
  /** Která skupina rostlin je v nabídce otevřená. */
  treeKind: TreeRule['kind'];
  /** Sázet i do vody. */
  treeWater: boolean;
  treeSize: number | null;
  /** O jaký podíl smí být rostlina menší než zadaná velikost; větší není nikdy. */
  treeShrink: number;
  /** Lesní tvar: vysoký holý kmen a malá koruna. */
  treeForest: boolean;
  treeState: 'alive' | 'dead' | 'stump';
  ruined: boolean;
  /** Zástavba a materiál podlaží ze souboru houses.json. */
  houseStyle: string;
  houseMaterial: string;
  /** Vybavení: jedna věc, náhodně celá oblast, nebo oblast vyklidit. */
  clutterMode: 'one' | 'area' | 'clear';
  /** Druh z clutter.json, plodina má předponu CROP. */
  clutterKind: string;
  /** Kraj pro náhodné vybavení; null = podle okolních domů. */
  clutterLand: Land | null;
  /** Štítky vybrané v katalogu. */
  clutterTags: string[];
  /** Natočení věci uprostřed čtverce, 0–3. */
  clutterTurn: number;
  clutterDensity: number;
  clutterGroups: string[];
  /** Omítka z houses.json, 'zadna', nebo null = dům si barvu vybere sám. */
  housePlaster: string | null;
  /** Nárožní kameny a okna přes dvě patra; null = podle domu. */
  /** Řemeslo domu: null = podle domu a okolí. */
  houseCraft: string | null;
  houseQuoins: boolean | null;
  houseTall: boolean | null;
  /** Jaké dveře se umisťují; null = zrušit ruční volbu. */
  doorKind: DoorKind | null;
  /** Tvar a doplňky vyříznutého bloku; null = podle zástavby domu. */
  cutLook: CutLook | null;
  cutExtras: CutExtra[] | null;
  /** Klik na dům jen změní jeho vzhled. */
  housePaint: boolean;
  /** Stavět velkou budovu, která se spojí do bloku. */
  houseBig: boolean;
  /** Mazání strhne dům celý, ne jen horní podlaží. */
  eraseWhole: boolean;
  rate: number;
  soil: string;
  /** Cesta nebo dlažba z roads.json; null = odstranit. */
  road: string | null;
  free: boolean;
  /** Materiál hradby. */
  wallKind: string;
  /** Věže přeberou materiál hradby, brány i tloušťku, výšku a směr. */
  fortAuto: boolean;
  /** Materiál věží a bran, když ho z hradby nepřebírají. */
  fortKind: string;
  thick: number;
  high: number;
  towerSize: number;
  towerRound: boolean;
  /** Střecha věže, větší brány a mostní věže; null = podle druhu hradby nebo mostu. */
  towerRoof: boolean | null;
  gateRoof: boolean | null;
  bridgeTowerRoof: boolean | null;
  /** Vchod u paty věže, viz walls.ts. */
  towerDoor: number;
  /** Druh mostu přes údolí z bridges.json, null = padací most na jeden dílek. */
  spanKind: string | null;
  /** Druhý konec mostu: null = na břehu, jinak zůstane nad vodou. */
  spanEnd: EndLook | null;
  /** Staví se mostní věž, ne most. */
  bridgeTower: boolean;
  /** 0 nízká, 1 vysoká */
  bridgeTowerHigh: number;
  /** 0 ve výšce terénu, 1 ve výšce ochozu */
  bridgeSize: number;
  /** null = podle okolí */
  bridgeDir: number | null;
  gateSize: number;
  /** Tloušťka a výška brány, která je z hradby nepřebírá. */
  gateThick: number;
  gateHigh: number;
  /** Lávka na vratech vodní brány. */
  gateWalkway: boolean;
  /** null = natočí se podle hradby */
  gateDir: number | null;
}

/** Posuny v kulatém štětci dané šířky. */
export function brushOffsets(size: number): [number, number][] {
  const out: [number, number][] = [];
  const a = -Math.floor((size - 1) / 2);
  const mid = a + (size - 1) / 2;
  for (let y = a; y < a + size; y++) {
    for (let x = a; x < a + size; x++) if (Math.hypot(x - mid, y - mid) <= size / 2 + 0.2) out.push([x, y]);
  }
  return out;
}

/** Čtverce na úsečce; sousední se dotýkají hranou nebo rohem, takže hradba vždy navazuje. */
export function line(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  if (n === 0) return [[x0, y0]];
  return Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)]);
}

/** Posune konec tažení tak, aby řada vedla přesně v jednom z osmi směrů. */
export function straighten(ax: number, ay: number, bx: number, by: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  if (Math.abs(dy) * 2 < Math.abs(dx)) return [bx, ay];
  if (Math.abs(dx) * 2 < Math.abs(dy)) return [ax, by];
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  return [ax + Math.sign(dx) * n, ay + Math.sign(dy) * n];
}
