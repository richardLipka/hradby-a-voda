import type { Camp } from '../sim/camp';
import type { Mosaic } from '../sim/mosaic';
import type { Merlon } from '../sim/walls';
import type { CutExtra, CutLook, DoorKind, VineKind } from '../sim/houses';
import type { Fill, Gully, Moat, Mound, Terraces, Trim } from '../sim/shaping';
import type { Massif } from '../sim/massif';
import type { QuayWish } from '../sim/quays';
import type { EndLook } from '../sim/viaducts';
import type { Land, Roofing, StructureType, TreeRule } from '../sim/rules';

export type ToolId = 'unit' | 'inspect' | StructureType | 'door' | 'loggia' | 'library' | 'tree' | 'rock' | 'raise' | 'lower' | 'level' | 'hill' | 'massif' | 'gully' | 'moat' | 'trim' | 'fill' | 'terrace' | 'smooth' | 'lake' | 'fire' | 'drain' | 'soil' | 'crop' | 'road' | 'clutter' | 'source' | 'measure' | 'culvert' | 'bridge' | 'erase';

export interface ToolInfo { id: ToolId; name: string; key: string; hint: string; /** Podrobnosti, které se skládají pod Tipy. */ more?: string; brush?: boolean; /** Popis, když se nástroj na křivé síti chová jinak. */ netHint?: string }

export const TOOLS: ToolInfo[] = [
  { id: 'inspect', name: 'Vybrat', key: 'I', hint: 'Klikni na cokoli na mapě: dům, věž, hradbu, most, pramen, strom, lavičku nebo nábřeží. Ukáže se, co to je, a co na tom jde změnit.', more: 'Klávesa Delete vybranou věc smaže, Esc výběr zruší. Pravé tlačítko dál posílá dělníka.' },
  { id: 'unit', name: 'Postavy', key: '1', hint: 'Dělníci, střelci, šermíři, kopiníci, jízda, obléhací stroje a lodě. Klikni na zem, plochou střechu nebo ochoz a postava tam dojde, klikni na strom nebo skálu a dělník začne těžit, klikni na dům a vejde dovnitř. V panelu přepneš na rozmisťování nových. Kliknutím na bránu nebo padací most je otevřeš či zavřeš.', more: 'Klik na postavu vybere celý její pluk nebo oddíl, Shift a tažení všechny v obdélníku. Lišta dole z nich udělá pluk, nastaví formaci a dává povely. Tažením myši určíš, kam se oddíl postaví čelem, klik na soupeře znamená útok. Znepřátelené strany na sebe zblízka útočí samy. Jízda poráží střelce a šermíře, kopiníci jízdu, šermíři střelce a střelci kopiníky.' },
  { id: 'house', name: 'Dům', key: '2', hint: 'Klikni na volné místo a postavíš dům, klikni na dům a přidáš podlaží. Tažením postavíš nebo zvedneš celý obdélník, pravé tlačítko domy bourá. Mezi zástavbou je i gotický a islámský tábor.', more: 'Tah začatý na volném místě jen staví, tah začatý na domě jen přidává podlaží. Pravý klik smaže to, co je pod myší, pravý tah strhne v obdélníku jedno podlaží. Mapa se posouvá klávesami W A S D nebo pravým tlačítkem se Shiftem. Esc tah zruší.' },
  { id: 'door', name: 'Dveře a okna', key: 'O', hint: 'Klikni na zeď domu a dostane tam dveře nebo okna, i v patře. Další klik na stejné místo vystřídá tvar, Alt + klik je zruší. Dům, který má dveře od tebe, si sám žádné další nepřidá. Zazdít se dají i okna.' },
  { id: 'loggia', name: 'Lodžie', key: 'N', hint: 'Klikni na blok domu, nad kterým je patro. Zeď zmizí a vznikne balkon dovnitř.', more: 'Patro nad lodžií ponesou podpěry. Dalším kliknutím se zase zazdí, nebo dostane jiný tvar, když jsi ho mezitím změnil.' },
  { id: 'library', name: 'Knihovna', key: '', hint: 'Vyber budovu z knihovny a klikni, kam má přijít. Bude přesně taková, jakou jsi ji uložil.', more: 'Budovu do knihovny uložíš nástrojem Vybrat: klikni na dům a dej Uložit do knihovny. Jednu budovu i celou knihovnu si stáhneš jako soubor JSON a zase přidáš jinde. Knihovna je společná klasické hře i křivé síti.' },
  { id: 'tower', name: 'Věž', key: '3', hint: 'Věž postavená na hradbě ji pohltí. Pravým tlačítkem na hotové věži změníš materiál, tvar, střechu i vchod.', more: 'K ochozu dostane dveře, na zemi má vchod z volné strany.', netHint: 'Věž může stát v hradbě, na jejím konci i sama. Největší 2 × 2 potřebuje čtyři buňky kolem jednoho pravidelného rohu.' },
  { id: 'wall', name: 'Hradba', key: '4', hint: 'Táhni myší a postavíš celou řadu, i šikmo; Shift drží rovný směr.', more: 'Postavená po svahu na hraně kopce drží terén kolmo. Přes starou hradbu postavíš jinou; na stejnou zeď se jen přidá ochoz, cimbuří nebo střílny. Hradba dotažená k mostní věži se s ní spojí. Zarovnaný vršek drží výšku prvního dílku, přes údolí zeď doroste. Kliknutím na zeď s ochozem za zdí prohodíš jeho stranu.', netHint: 'Táhni od buňky k buňce. Kliknutím na hotovou zeď s ochozem za zdí prohodíš jeho stranu.' },
  { id: 'gate', name: 'Brána', key: 'G', hint: 'Klikni do hradby a vznikne brána, která převezme její tvar. Kliknutím na hotovou bránu ji otevřeš nebo zavřeš, pravým tlačítkem změníš materiál.', more: 'Vodní brána je nahoře otevřená a i zavřenou trochu prosakuje; s lávkou na vratech se po zavřené dá přejít.', netHint: 'Klikni do hradby. Průjezd se natočí podle ní, kliknutím na hotovou bránu otevřeš nebo zavřeš vrata.' },
  { id: 'bridge', name: 'Most', key: 'B', hint: 'Přes údolí nebo řeku táhni z jednoho břehu na druhý. Padací most je na jeden dílek.', more: 'Padací most patří na zemi přes příkop, nahoře z ochozu k věži, bráně nebo vyšší hradbě. Kliknutím na hotový ho zvedneš nebo spustíš, pravým tlačítkem na most přes údolí do něj vložíš padací díl nebo postavíš mostní věž.', netHint: 'Padací most: klikni do příkopu před bránou, nebo mezi dva ochozy, věže či patrové domy. Výška „samo“ pozná, jestli patří na zem, nebo nahoru. Pod mostem může vést cesta i dlažba. Dalším kliknutím ho zvedneš nebo spustíš.' },
  { id: 'culvert', name: 'Propustek', key: 'C', hint: 'Klikni na hradbu a u její paty vznikne otvor s mříží: voda proteče, jednotky ne. Dalším kliknutím zmizí.' },
  { id: 'tree', name: 'Rostliny', key: '5', hint: 'Zaškrtni jeden nebo víc druhů, na každé místo se jeden vylosuje. Táhni a sázej štětcem.', brush: true },
  { id: 'rock', name: 'Skála', key: '6', hint: 'Zdroj kamene pro dělníka.' },
  { id: 'raise', name: 'Zvýšit', key: '7', hint: 'Zvedne body mřížky, nejvýš na úroveň 15. Táhni a zvedneš víc míst.', brush: true },
  { id: 'lower', name: 'Snížit', key: '8', hint: 'Sníží body mřížky, nejníž na úroveň −10. Pod úrovní 0 je už hladina moře, u pobřeží tam nateče.', brush: true },
  { id: 'level', name: 'Srovnat', key: '9', hint: 'Táhni přes oblast a celá se srovná na zvolenou úroveň.' },
  { id: 'hill', name: 'Kopec', key: 'H', hint: 'Klikni a vyroste kopec nebo údolí. Tažením vznikne hřeben nebo dlouhé údolí.', more: 'Klávesami [ a ] měníš poloměr. Tah nikde nepřidá víc než nastavenou výšku; další tah po stejném místě se přičte.' },
  { id: 'massif', name: 'Hory a údolí', key: '', hint: 'Vloží celý tvar krajiny najednou: horu, štíty, hřbet, sopku, údolí, kaňon a další. Náhled ukazuje, co vznikne.', more: 'Tvar se přidá k dnešnímu terénu, takže se dají skládat přes sebe. Stavby se usadí na novou zem. Šum rozeklá patu i svahy a Jiná varianta ho zamíchá.' },
  { id: 'gully', name: 'Koryto', key: 'K', hint: 'Klikni na svah a voda si odtud vymele koryto po největší spádnici. Náhled ukazuje, kudy povede.', more: 'Koryto končí v moři nebo v jiné vodě a stavbám se vyhne. Mělkou prohlubeň protrhne, v hluboké kotlině skončí jezerem. Dno nikde nestoupá a příkré břehy se sesunou.', netHint: 'Klikni na svah a voda si odtud vymele koryto po největší spádnici; náhled ukazuje, kudy povede. Tažením ho nakreslíš ručně.' },
  { id: 'moat', name: 'Příkop', key: 'U', hint: 'Klikni na hradbu a kolem celé se vykope příkop s nepropustným dnem.', more: 'Uzavřenou hradbu obejde zvenku. U otevřené se kope na té straně, kam klikneš. Domům a jiným stavbám se vyhne. Vodu dodá Pramen nebo déšť. Bez odstupu jde stěna příkopu kolmo dolů přímo pod zdí.' },
  { id: 'trim', name: 'Oříznout', key: 'Y', hint: 'Klikni na hradbu, o kterou se opírá svah. Terén u ní klesne na úroveň paty svahu a zeď půjde kolmo dolů.', more: 'Za hradbou se nic nezmění. Pevná stavba u zdi si terén pod sebou podrží. Když svah pokračuje za dosah, odkope se jen jeho část.' },
  { id: 'fill', name: 'Vyplnit', key: 'Z', hint: 'Klikni na zem mezi dvěma hradbami a prostor mezi nimi se zasype. Zvenku zůstane zeď kolmá.', more: 'Domy a stromy se zvednou s terénem. U průjezdu brány zůstane původní výška, aby se jím dalo projít.' },
  { id: 'terrace', name: 'Terasy', key: 'J', hint: 'Táhni přes svah a vzniknou vodorovné stupně, které po stranách drží hradba. S jedním stupněm je to lavice v dané výšce.', more: 'Stupně začínají tam, kde začneš táhnout, a obdélník se počítá i s hradbou. Její materiál a tloušťka jsou stejné jako u nástroje Hradba, výšku mají terasy vlastní. Nejnižší volba je jen cimbuří u země.' },
  { id: 'smooth', name: 'Vyhladit', key: '', hint: 'Táhni po zemi a schody i ostré hrany se uhladí.', brush: true },
  { id: 'soil', name: 'Povrch', key: 'P', hint: 'Natři zem jiným povrchem. Určuje, kolik vody se vsákne.', brush: true },
  { id: 'road', name: 'Cesty', key: 'L', hint: 'Cestu táhni myší, vede středem čtverců i šikmo a navazuje jako hradba; Shift drží rovný směr.', more: 'Dlažbou náměstí se maluje štětcem. Dlažba aspoň 3 × 3 je náměstí, užší je ulice. U mozaiky si vzor vygeneruješ a doladíš; na jedné mapě jich může ležet 24.', brush: true, netHint: 'Táhni od buňky k buňce. Kliknutím na stejnou cestu ji odstraníš.' },
  { id: 'crop', name: 'Plodiny', key: 'E', hint: 'Vyber plodinu a táhni přes oblast. Ve svahu si každé pole samo udělá terasy, vinice a chmelnice s kamennými zídkami.', more: 'V polích se občas objeví strašák nebo nářadí a po sklizni stohy a panáky. Smažeš je jako ostatní vybavení.' },
  { id: 'clutter', name: 'Vybavení', key: 'F', hint: 'Kašny, lavičky, prádlo, ploty a další drobnosti. Vyber věc z katalogu a polož ji, nebo přetáhni přes oblast a nech ji vybavit náhodně.' },
  { id: 'source', name: 'Pramen', key: '0', hint: 'Pramen stále přidává vodu, i když hladina stoupá.', netHint: 'Pramen stále přidává vodu, i když hladina stoupá. Druhý klik se stejnou vydatností ho odstraní.' },
  { id: 'lake', name: 'Jezero', key: '', hint: 'Klikni do prohlubně a napustí se. Světlý obrys ukazuje, kam voda sahá, červený, že tu stát nemůže.' },
  { id: 'drain', name: 'Vysušit', key: '', hint: 'Klik na vodu vypustí celé souvislé jezero, klik na pramen ho odstraní.' },
  { id: 'fire', name: 'Oheň', key: '', hint: 'Klikni nebo táhni a zapálíš trávu, obilí, stromy i domy. Alt + klik hasí.', more: 'Oheň se šíří po všem, co hoří, po větru a do kopce rychleji. Zastaví ho voda, kámen, dlažba a spáleniště, ale vítr přes ně umí přenést jiskry. Déšť ho po chvíli uhasí, záplava hned. Kamenná zeď nehoří, její dřevěný ochoz ano. Kamenný dům chytne od střechy, když hoří střechy vedle nebo něco nad ním. Sílu a směr větru nastavíš v panelu Počasí.', brush: true },
  { id: 'measure', name: 'Měřit', key: 'M', hint: 'Ukáže hloubku vody pod myší. Kliknutím tam necháš vodočet, dalším kliknutím ho sebereš.' },
  { id: 'erase', name: 'Smazat', key: 'X', hint: 'Smaže, na co klikneš: stavbu, stromy, skálu, pramen i jednu lavičku. Klik na horní patro nebo střechu ho z domu strhne, klik na zeď níž vyřízne jen ten blok.', brush: true, netHint: 'Smaže, na co klikneš: podlaží domu, díl hradby nebo cestu. S klávesou Alt mažou i ostatní nástroje.' },
];

/** Rozložení nástrojů v panelu, po třech v řádku. */
export const TOOL_GROUPS: { name: string; tools: ToolId[] }[] = [
  { name: 'Základní', tools: ['inspect', 'unit', 'erase'] },
  { name: 'Domy', tools: ['house', 'door', 'loggia', 'library'] },
  { name: 'Opevnění', tools: ['wall', 'tower', 'gate', 'moat', 'trim', 'fill'] },
  { name: 'Cesty a vybavení', tools: ['road', 'bridge', 'clutter'] },
  { name: 'Terén', tools: ['raise', 'lower', 'level', 'hill', 'gully', 'terrace', 'smooth', 'massif', 'rock'] },
  { name: 'Krajina a voda', tools: ['soil', 'tree', 'crop', 'source', 'culvert', 'measure', 'lake', 'drain', 'fire'] },
];

export const toolInfo = (id: ToolId): ToolInfo => TOOLS.find((t) => t.id === id)!;

/** Dřevěný ochoz tenké hradby. */
export type Walk = 'none' | 'inner' | 'both';
/** Vršek hradby: sleduje terén, nebo drží výšku prvního dílku. */
export const CROWNS: [boolean, string][] = [[false, 'podle terénu'], [true, 'zarovnaný']];
export const WALKS: [Walk, string][] = [['none', 'žádný'], ['inner', 'za zdí'], ['both', 'na zdi']];

export interface ToolSettings {
  /** Nástroj Kopec; výška je vždycky kladná, dolů ji obrátí valley. */
  hill: Mound & { valley: boolean };
  /** Nástroj Hory a údolí. */
  massif: Massif;
  gully: Gully;
  moat: Moat;
  trim: Trim;
  fill: Fill;
  /** Výška hradeb u teras, nezávislá na nástroji Hradba; pořadí podle HEIGHTS. */
  terraceHigh: number;
  /** Terasy bez obdélníku, ten určí tažení. */
  terrace: Omit<Terraces, 'x0' | 'y0' | 'x1' | 'y1'>;
  /** Jezero na křivé síti. */
  lake: { way: 'edge' | 'level' | 'dig'; level: number; radius: number; depth: number };
  /** Nástroj Oheň zapaluje, nebo hasí. */
  fire: 'light' | 'out';
  tool: ToolId;
  brush: number;
  /** null = podle bodu, kde začalo tažení */
  level: number | null;
  /** O kolik úrovní mění terén Zvýšit a Snížit. */
  step: number;
  /** Druhy zaškrtnuté k sázení; na každé místo se z nich vylosuje jeden. */
  species: string[];
  /** Která skupina rostlin je v nabídce otevřená. */
  treeKind: TreeRule['kind'] | 'vine';
  /** Sázet i do vody. */
  treeWater: boolean;
  treeSize: number | null;
  /** O jaký podíl smí být rostlina menší než zadaná velikost; větší není nikdy. */
  treeShrink: number;
  /** Lesní tvar: vysoký holý kmen a malá koruna. */
  treeForest: boolean;
  treeState: 'alive' | 'dead' | 'stump';
  ruined: boolean;
  /** Budova vybraná v knihovně, její natočení po čtvrtinách a jestli se postaví zmrazená. */
  libraryPick: string | null;
  libraryTurn: number;
  libraryFreeze: boolean;
  /** Zástavba a materiál podlaží ze souboru houses.json. */
  houseStyle: string;
  /** Místo domů stany jednoho z táborů. */
  camp: Camp | null;
  campTent: string;
  campMode: 'pitch' | 'equip' | 'tidy';
  /** Natočení stanu po čtvrtinách, null = samo. */
  campTurn: number | null;
  /** Přidá kolem nových stanů i vybavení. */
  campGear: boolean;
  houseMaterial: string;
  /** Vybavení: jedna věc, náhodně celá oblast, nebo oblast vyklidit. */
  clutterMode: 'one' | 'area' | 'clear';
  /** Druh z clutter.json. */
  clutterKind: string;
  /** Plodiny: zaset jednu, náhodně rozmístit pole, nebo pole zrušit. */
  cropMode: 'one' | 'area' | 'clear';
  cropKind: string;
  /** Popínavka, která se sází ke zdi domu; null = nástroj Rostliny sází do země. */
  vine: VineKind | null;
  /** Kraj pro náhodné vybavení; null = podle okolních domů. */
  clutterLand: Land | null;
  /** Štítky vybrané v katalogu. */
  clutterTags: string[];
  /** Natočení věci uprostřed čtverce, 0–3. */
  clutterTurn: number;
  clutterDensity: number;
  clutterGroups: string[];
  /** Omítka z houses.json, 'zadna', nebo null = dům si barvu vybere sám. */
  /** Tažení nástrojem Dům: celý obdélník najednou, nebo volně po čtvercích pod myší. */
  houseDrag: 'rect' | 'free';
  housePlaster: string | null;
  /** Nárožní kameny a okna přes dvě patra; null = podle domu. */
  /** Řemeslo domu: null = podle domu a okolí. */
  houseCraft: string | null;
  houseQuoins: boolean | null;
  /** Krytina a vlastní prvky zástavby; null = podle domu. */
  houseRoofing: Roofing | null;
  houseDetails: 'zadne' | 'vsechny' | null;
  houseTall: boolean | null;
  /** Co se dává na zeď domu; null = zrušit ruční volbu. */
  doorKind: DoorKind | null;
  /** Tvar otvoru z shapesOf; null = podle domu. Klikáním na stejné místo se střídá. */
  doorShape: string | null;
  /** Tvar a doplňky vyříznutého bloku; null = podle zástavby domu. */
  cutLook: CutLook | null;
  cutExtras: CutExtra[] | null;
  /** Klik na dům jen změní jeho vzhled. */
  housePaint: boolean;
  /** Stavět velkou budovu, která se spojí do bloku. */
  houseBig: boolean;
  /** Mazat jen vybavení, ploty a pole; stavby, stromy a dlažba zůstanou. */
  eraseClutter: boolean;
  /** Klik vede vybrané postavy, nebo staví nové. */
  unitMode: 'lead' | 'place';
  unitKind: string;
  /** Ukazovat úroveň a životy u všech postav na mapě. */
  unitMarks: boolean;
  /** Ke které straně patří nově postavené postavy, jakou mají úroveň a jestli jich vznikne celý oddíl. */
  unitSide: number;
  unitRank: number;
  unitSquad: boolean;
  /** Další klik je místo, na které mají střelci a stroje střílet. */
  unitSpot: boolean;
  /** Ukazovat na mapě dostřel vybraných. */
  unitRange: boolean;
  /** Další klik je cíl nájezdu jezdců. */
  unitCharge: boolean;
  /** Další klik je pole, které mají vojáci vydrancovat. */
  unitPlunder: boolean;
  /** Výběr mění celý úsek hradby, nábřeží nebo pole, ne jen jeden čtverec. */
  wholePart: boolean;
  /** Kde z dlažby vznikne nábřeží, a jeho úroveň; null = podle břehu. */
  quay: QuayWish;
  quayLevel: number | null;
  /** Mazání strhne dům celý, ne jen horní podlaží. */
  eraseWhole: boolean;
  rate: number;
  soil: string;
  /** Cesta nebo dlažba z roads.json; null = odstranit. */
  road: string | null;
  /** Vzor mozaikové dlažby. */
  mosaic: Mosaic;
  free: boolean;
  /** Materiál hradby. */
  wallKind: string;
  /** Věže přeberou materiál hradby, brány i tloušťku, výšku a směr. */
  fortAuto: boolean;
  /** Materiál věží a bran, když ho z hradby nepřebírají. */
  fortKind: string;
  thick: number;
  /** Hradba: dřevěný ochoz na tenké zdi (na koruně, nebo za zdí), střílny a cimbuří. */
  walk: Walk;
  /** Vršek hradby se drží ve výšce prvního dílku, přes údolí zeď doroste. */
  align: boolean;
  crenel: boolean;
  /** Tvar zubů cimbuří hradeb, věží a bran; null = podle druhu. */
  merlon: Merlon | null;
  loops: boolean;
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
  /** 0 ve výšce terénu, 1 ve výšce ochozu, null = podle okolí */
  bridgeSize: number | null;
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
