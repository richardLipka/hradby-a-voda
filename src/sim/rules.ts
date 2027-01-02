import type { Merlon } from './walls';
import { CUT_EXTRAS, CUT_LOOKS, type CutExtra, type CutLook } from './houses';

/** Pravidla hry načtená z JSON souborů ve složce public/data. */
export type ResourceId = string;
export type StructureType = 'house' | 'tower' | 'wall' | 'gate' | 'bridge';

export interface ResourceRule { name: string; icon: string; start: number }
/** Druh hradby; věže a brány ze stejného materiálu se odvodí z něj. Délky jsou v hranách čtverce, výšky v úrovních terénu. */
export interface WallRule {
  name: string;
  /** Hotový vzhled: kůly a trámy, kamenné kvádry, nebo cihly. */
  style: 'wood' | 'stone' | 'brick';
  color: string;
  /** Barva střech. */
  accent: string;
  /** Pevnost tenké zdi. Zatím se jen ukazuje, využije ji boj. */
  strength: number;
  /** Cena tenké zdi za jednu úroveň výšky. */
  cost: Record<ResourceId, number>;
  /** Šířka tenké zdi, ochozu pro pěší a ochozu pro povoz. */
  widths: [number, number, number];
  /** Nízká a vysoká hradba, měřeno od vyšší strany terénu. */
  /** Nízká, vysoká a nejvyšší; nejvyšší smí chybět. */
  heights: [number, number, number?];
  /** Malá, vysoká a velká (2×2) věž. */
  towers: [number, number, number];
  /** Kolik vody pustí propustek; 1 = plný otvor. */
  culvertFlow?: number;
  /** Průsak zavřené vodní brány jako podíl plného propustku; 0 = těsní. */
  gateLeak?: number;
  parapet: 'merlons' | 'rail' | 'none';
  /** Tvar zubů cimbuří; když chybí, gotické. */
  merlon?: Merlon;
  /** Zakončení věží. */
  top: 'merlons' | 'roof';
}
/** Povolené rozsahy. Šířky jsou svázané s buňkami vody, jinak by zeď netěsnila nebo by ji voda nezakryla. */
export const WALL_LIMITS = {
  widths: [[0.14, 0.3], [0.3, 0.38], [0.6, 0.76]], heights: [1, 3], tallest: [1, 4], towers: [2, 10], strength: [1, 500],
  culvertFlow: [0.05, 1], gateLeak: [0, 1],
} as const;
/** Průtoky ve výchozím stavu; platí i pro starší mapy a hry, které je ještě neznaly. */
export const WALL_FLOWS = { culvertFlow: 1, gateLeak: 0.15 } as const;
export const flowOf = (rule: WallRule, key: keyof typeof WALL_FLOWS): number => rule[key] ?? WALL_FLOWS[key];
export interface RuinRule {
  name: string;
  /** Výška trosek nad podezdívkou. */
  ruinHeight: number;
  /** Jak vysoko nad podezdívku musí voda vystoupat, aby stavbu zničila; null = voda ji nezničí. */
  floodDepth: number | null;
  /** Po kolika sekundách v takové vodě se stavba zřítí. */
  floodSeconds: number;
}
/** Materiál jednoho podlaží domu. */
export interface HouseMaterialRule {
  name: string;
  style: 'wood' | 'frame' | 'mud' | 'brick' | 'stone';
  /** Podlaží smí být stejně těžké jako to pod ním, nebo lehčí. */
  weight: number;
  /** Kolik podlaží unese, počítáno i s ním samotným. */
  carries: number;
  color: string;
  /** Cena jednoho podlaží na čtverci. */
  cost: Record<ResourceId, number>;
}
/**
 * Sedlová, polovalbová, valbová, sedlová se stupňovitými štíty, valbová za cimbuřím, plochá s cimbuřím, plochá terasa,
 * velká kupole a kupolky. Pultová, stanová, sanktusník a minaret vyplynou z půdorysu.
 */
export const ROOF_SHAPES = ['gable', 'halfhip', 'hip', 'stepped', 'parapet', 'battlement', 'terrace', 'dome', 'cupolas'] as const;
export type RoofShape = (typeof ROOF_SHAPES)[number];
/** Zástavba: vesnická, městská, hradní, pouštní. Délky jsou v hranách čtverce. */
export interface CraftRule {
  name: string;
  /** Vesnické řemeslo mění celý dům, městské má vývěsní štít. */
  rank: 'village' | 'town';
  /** Kdy dům řemeslo dostane sám. Platí první řemeslo, kterému dům vyhoví; bez pravidla jde vybrat jen ručně. */
  when?: CraftWhen;
  /** Čím se dům liší od ostatních. */
  look: string;
}
export const CRAFT_PLACES = ['cesta', 'voda', 'proud', 'brana', 'volno'] as const;
export interface CraftWhen {
  /** Materiály přízemí a všech vyšších podlaží. */
  ground?: string[];
  upper?: string[];
  /** Nejméně a nejvíc podlaží v nejvyšším místě a čtverců domu. */
  floors?: [number, number];
  tiles?: [number, number];
  near?: (typeof CRAFT_PLACES)[number];
}
export interface HouseStyleRule {
  name: string;
  /** Zařazení nezávislé na kraji: podle něj se liší okna, dveře, výzdoba i to, co se pozná z půdorysu. */
  rank: 'village' | 'town' | 'castle' | 'church';
  /** Dům má východy na ochoz hradby, která u něj končí nebo vede podél něj; jednotky jím projdou. */
  exits: boolean;
  /** Smí se vybrat barva omítky. */
  plaster: boolean;
  minFloors: number;
  maxFloors: number;
  floorHeight: number;
  /** Největší dům ve čtvercích; u řadové zástavby nejdelší dům v řadě. */
  tiles: number;
  /** Řadová zástavba: sousední domy se dotýkají štíty. */
  row: boolean;
  /** Dům v řadě smí mít i rohy, takže vznikají křídla a dvory. */
  bends: boolean;
  /** Dům se umí přilepit k hradbě a opřít o ni střechu. */
  leans: boolean;
  /** Podlaží obrácená do uzavřeného nádvoří mají arkády. */
  arcades: boolean;
  /** Velké kamenné domy mají k náměstí podloubí. */
  porch: boolean;
  /** Největší velká budova v řadové zástavbě ve čtvercích; 0 = nedovolit. */
  block: number;
  /** Podíl domů, které mají samy od sebe vývěsní štít; jen u měst. */
  signs: number;
  /** Podíl míst mezi dvěma stejně vysokými domy, kde visí prádlo. */
  laundry: number;
  /** O kolik úrovní se smí lišit výšky terénu pod jedním domem. */
  spread: number;
  /** Kolik lidí se vejde na jeden čtverec jednoho podlaží. */
  people: number;
  /** Vzdálenost volné zdi od kraje čtverce. */
  inset: number;
  /** Lodžie vyříznutá do domu: z jakých tvarů vybírá a jak často má který doplněk. */
  loggia: { looks: CutLook[]; extras: Partial<Record<CutExtra, number>> };
  /** Vzhled oken, dveří a střílen. */
  look: 'village' | 'town' | 'castle' | 'desert';
  /** shapes = tvary, z nichž si dům vybere podle svého čísla; dormers = podíl domů s vikýři, terraces = podíl nižších zděných částí s terasou. */
  roof: { shapes: RoofShape[]; /** Výška na délku. */ pitch: number; colors: string[]; dormers: number; terraces: number; /** Jak často má dům z kterého materiálu (wood, frame…) kterou krytinu; bez údaje tašky. */ covers?: Partial<Record<HouseMaterialRule['style'], Partial<Record<Roofing, number>>>> };
}
/** Krytina šikmé střechy: pálené tašky nebo břidlice, dřevěný šindel, slaměné došky. */
export const ROOFINGS = ['taska', 'sindel', 'doska'] as const;
export type Roofing = (typeof ROOFINGS)[number];
export interface RoofingRule { name: string; /** Palivo z fire.json, roofs. */ fuel: RoofFuel; /** Vlastní barvy; bez nich platí barvy zástavby. */ colors?: string[] }
/** Most přes údolí. */
export interface SpanRule {
  name: string;
  material: 'wood' | 'stone';
  /** Kolik dílků zabere na šířku; ze tří je celý jen střední. */
  tiles: 1 | 3;
  /** Půlka šířky mostovky jednopatrového mostu. */
  half: number;
  /** Nejvyšší pilíř v úrovních terénu. */
  maxHeight: number;
  /** Nejtlustší hradba, která se na něj vejde (0 až 2). */
  maxWall: number;
  color: string;
  /** Krytý most: barva šindelové střechy. Jen dřevěný. */
  roof?: string;
  /** Cena za dílek délky a patro oblouků. */
  cost: Record<ResourceId, number>;
  /** Cena nízké mostní věže. */
  tower: Record<ResourceId, number>;
  /** Domy na krajních dílcích širokého mostu; když chybí, stavět se na něm nesmí. */
  houses?: { styles: string[]; materials: string[]; /** Nejvíc podlaží. */ floors: number };
}
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
export const PLANT_KINDS = ['broadleaf', 'conifer', 'shrub', 'reed', 'palm', 'cactus'] as const;
export const CROWN_SHAPES = ['round', 'oval', 'dome', 'cone', 'spread'] as const;
export const CROWN_FORMS = ['clumps', 'tiers', 'reeds', 'palm', 'cactus'] as const;
export const CACTUS_BODIES = ['column', 'pads', 'barrel'] as const;
/** Nastavení generátoru koruny. Míry jsou podíly výšky rostliny, pokud není uvedeno jinak. */
export interface CrownRule {
  /** clumps = chuchvalce listí na větvích, tiers = patra větví kolem kmene, reeds = trs stébel, palm = listy na vrcholu kmene, cactus = dužnaté tělo. */
  form: (typeof CROWN_FORMS)[number];
  /** Násobek běžné výšky stromu dané velikosti. */
  height: number;
  /** Poloměr koruny; u pater násobek běžné šířky. */
  width: number;
  /** Kde nad zemí začíná koruna. */
  trunk: number;
  /** Obrys koruny (jen clumps). */
  shape?: (typeof CROWN_SHAPES)[number];
  /** Počet chuchvalců u velkého stromu. */
  clumps?: number;
  /** Poloměr chuchvalce jako podíl poloměru koruny. */
  clump?: number;
  /** Zploštění chuchvalců, 1 = koule. */
  flat?: number;
  /** Nepravidelnost povrchu chuchvalců. */
  noise?: number;
  /** Délka převislých větví; u pater svěšení špiček. */
  droop?: number;
  /** Kolik kmenů či stébel vyrůstá ze země. */
  stems?: number;
  /** O kolik pater víc než běžně. */
  tiers?: number;
  /** Mezery mezi patry, 0 = hustá koruna. */
  gap?: number;
  /** Palma: počet listů, vějířové místo zpeřených a prohnutí kmene. */
  fronds?: number;
  fan?: boolean;
  lean?: number;
  /** Kaktus: sloup s rameny, ploché články, nebo koule; počet ramen a žeber. */
  body?: (typeof CACTUS_BODIES)[number];
  arms?: number;
  ribs?: number;
  /** Tvar v lese: kde začíná koruna a kolikrát je užší. Kdo ho nemá, řídí se FOREST_CROWN. */
  forest?: { trunk: number; width: number };
}
/** Stromy v lese se tlačí za světlem: vysoký holý kmen a malá koruna. */
export const FOREST_CROWN = { trunk: 0.58, width: 0.6 };
/** Křoviny a rákosiny lesní tvar nemají. */
export const hasForestShape = (rule: TreeRule | undefined): boolean => rule?.kind === 'broadleaf' || rule?.kind === 'conifer';
/** Květy nebo plody. */
export interface DetailRule {
  color: string;
  /** dot = kulička, hang = visí (jehněda, třešeň, šiška), up = stojí (jedlová šiška, lata rákosu). */
  form: 'dot' | 'hang' | 'up';
  count: number;
  size: number;
  /** Jaký podíl listí květy zbarví. */
  share?: number;
}
export interface TreeRule {
  name: string;
  kind: (typeof PLANT_KINDS)[number];
  /** Barvy listí; na podzim se jich střídá víc. Kdo nemá zimní barvu, je v zimě holý. */
  leaf: { spring: string; summer: string; autumn: string[]; winter?: string };
  bark?: string;
  /** Kvete na jaře, plodí v létě. */
  flower?: DetailRule;
  fruit?: DetailRule;
  crown: CrownRule;
  /** Dřevo z nejmenšího až největšího stromu; samé nuly = nekácí se. */
  wood: [number, number, number, number];
  survivesFlood: boolean;
}
/** Základní rozdělení jednotek; podle něj se počítá, kdo je proti komu silný. */
export const ROLES = { delnik: 'dělníci', strelec: 'střelci', sermir: 'šermíři', kopinik: 'kopiníci', jizda: 'jízda', stroj: 'obléhací stroje', lod: 'lodě' } as const;
export type Role = keyof typeof ROLES;
/** Obléhací stroj: co umí, kolik lidí ho nejméně musí obsluhovat a kolik je plná obsluha. Podrobnosti v sim/army/siege.ts. */
/** Střela, kterou jde stroj nabít; co v ní není, platí podle stroje. */
export interface LoadRule {
  name: string; /** Věta do panelu. */ about: string; missile: 'strela' | 'kamen' | 'ohen' | 'krava';
  damage?: number; splash?: number; wreck?: number;
  /** S jakou pravděpodobností zapálí místo dopadu. */ fire?: number;
  /** Smradlavý mrak: poloměr, kolik sekund vydrží, jak dlouho je pak člověk otrávený a kolik životů za sekundu ztrácí. */
  foul?: { radius: number; last: number; sick: number; harm: number };
}
export interface EngineRule {
  work: 'ram' | 'bolt' | 'stone' | 'tower'; crew: [need: number, full: number];
  /** Výška do lišty životů a pro klikání. */ tall: number;
  /** Sekund mezi ranami s plnou obsluhou; balista a trebuchet se s menší nabít nedají. */ reload: number;
  /** Střelba ve čtvercích: kam se dá dobře mířit, kam rána ještě doletí a nejmenší vzdálenost; pak přesnost, zranění, průraznost, výška oblouku a poloměr, ve kterém zraní kámen. */
  range?: number; far?: number; least?: number; accuracy?: number; damage?: number; pierce?: number; arc?: number; splash?: number;
  /** Kolik jedna rána ubere stavbě. */ wreck?: number;
  /** Čím jde nabít; první je výchozí. */ loads?: Record<string, LoadRule>;
  /** Kde stojí obsluha: dopředu a doprava od středu stroje. */ posts: [number, number][];
}
/** Loď: rozměry ve čtvercích, kolik uveze a co potřebuje za vodu. Podrobnosti v sim/army/fleet.ts. */
export interface ShipRule {
  length: number; beam: number; /** Nejmenší hloubka. */ draft: number; /** Výška nad hladinou i se stěžněm; pod nižší most nepropluje. */ tall: number;
  /** Kolik radiánů za sekundu se otočí. */ turn: number;
  /** Kolik lidí uveze a v kolika podélných řadách stojí; kůň zabere tři místa. */ cargo: number; rows: number; horses?: boolean;
  /** Paluba pro vojáky: odkud kam podél lodi a jak je široká; floor je její výška nad hladinou. */ deck: [front: number, back: number, wide: number]; floor: number;
  /** Jakou část střel zachytí bok lodi. */ rail: number;
}
/** Jede na koni nebo na kolech: nesmí do domů, na hradby ani na střechy. */
export const rolls = (u: UnitRule): boolean => u.mounted === true || u.engine !== undefined || u.ship !== undefined;
/** Dřevo, které může chytnout: stroj nebo loď. Vrací výšku, nebo undefined. */
export const timber = (u: UnitRule): number | undefined => u.engine?.tall ?? (u.ship && u.ship.floor + 0.5);
export const gathers = (u: UnitRule): boolean => u.chopSeconds !== undefined || u.mineSeconds !== undefined;
export interface RankRule {
  name: string; /** Výstroj, slovy do panelu. */ gear: string;
  /** Kolik zkušeností je na úroveň potřeba a co výstroj stojí. */ xp: number; cost?: Record<string, number>;
  hp: number; armor: number; /** Čtverců za sekundu; bez údaje jako u druhu. */ speed: number; /** Zranění za sekundu zblízka; bez údaje jako u druhu. */ melee: number;
  /** Jakou část střel zepředu zachytí štít. */ shield?: number;
  /** Zranění prvním nárazem při plném rozjezdu. */ charge?: number;
  /** Střelba, u ostatních samé nuly: základní přesnost od 0 do 1, kam až se dá dobře mířit ve čtvercích, zranění, průraznost a nabíjení v sekundách. */
  accuracy: number; range: number; damage: number; pierce: number; reload: number;
  /** Schopnost, kterou úroveň přináší; platí i na všech vyšších. Klíč ve skills. */ skill?: string;
}
/** Vlastnosti jednoho druhu postav, soubor src/units/druh/rules.json. */
export interface UnitRule {
  /** Pořadí v nabídce; první druh je výchozí. */ order: number;
  name: string; /** Množné číslo do hlášek. */ many: string; /** K čemu se hodí, věta do panelu. */ about: string;
  role: Role;
  /** Násobek zranění proti rolím; nad 1 je na ně druh silný, pod 1 slabý. */ against?: Partial<Record<Role, number>>;
  /** Životy na první úrovni. */
  hp: number;
  /** Čtverců za sekundu. */
  speed: number;
  /** Nejhlubší voda, kterou přebrodí. */
  maxWade: number;
  /** Jede na koni: potřebuje víc místa a nesmí do domů, na hradby ani na střechy. */ mounted?: boolean;
  /** Obléhací stroj. */ engine?: EngineRule;
  /** Loď. */ ship?: ShipRule;
  /** Nejmenší rozestup v oddílu ve čtvercích; bez údaje podle míst na čtverci. */ room?: number;
  /** Jak dlouho kácí a láme kámen; kdo je nemá, netěží. */
  chopSeconds?: number;
  mineSeconds?: number;
  /** Kolik zranění za sekundu rozdá zblízka zbraní, dýkou nebo nářadím a jak daleko dosáhne. */
  melee: number; reach?: number;
  /** Na kolik čtverců sám vyrazí na soupeře. */ sight?: number;
  /** Čím střílí; vrchol dráhy je podíl vzdálenosti. riding = podíl přesnosti, když střílí za jízdy; bez něj musí stát. far = kolikrát dál, než se dá dobře mířit, střela ještě doletí, least = jak blízko už střílet nejde. */
  shot?: { missile: 'sip' | 'sipka'; aim: number; arc: number; riding?: number; far?: number; least?: number };
  /** Nájezd: od jakého rozjezdu platí a kdy je plný, zrychlení před soupeřem a průraznost nárazu. */
  charge?: { from: number; full: number; gallop: number; pierce: number };
  /** Řada kopí: za jak dlouho stojí, kolik stupňů do stran kryje, násobky rozdaného a utrženého zepředu, utrženého odjinud, zranění toho, kdo na ni najede, a o kolik dál dosáhne. */
  brace?: { after: number; angle: number; strike: number; guard: number; open: number; impale: number; reach: number };
  /** Ujíždí před soupeřem: jak blízko ho pustí a o kolik čtverců ujede. */ evade?: { when: number; away: number };
  /** Názvy a popisy schopností. */ skills?: Record<string, [name: string, about: string]>;
  /** Pět úrovní; kdo je nemá, není voják a do oddílu nesmí. */
  ranks?: RankRule[];
}
/** Znak na vlajce, aby se strany poznaly i bez barvy. */
export const EMBLEMS = ['pruh', 'kriz', 'krokev', 'kosoctverec'] as const;
export interface SideRule { name: string; color: string; /** Barva znaku. */ mark: string; emblem: (typeof EMBLEMS)[number] }
/** Čím se dá krýt: výška nad nohama při nabíjení a při míření, odstup od zábrany a nejvyšší kryt. */
export const COVERS = ['cimburi', 'tenka', 'strilna', 'strecha', 'zabradli', 'sloup', 'paveza', 'stit'] as const;
export type CoverKind = (typeof COVERS)[number];
export interface CoverRule { hide: number; aim: number; gap: number; max: number; /** Na kolik stupňů do stran je ze střílny vidět. */ view?: number }
export interface CombatRules {
  /** Nejvýš čtyři strany; první je výchozí. */
  sides: SideRule[];
  /** Léčení: kolik životů za sekundu se vrátí v domě vlastní strany, ve stanu a u léčitele, kolik sekund klidu předtím potřebuje a která řemesla léčí. */
  healing: { home: number; tent: number; healer: number; rest: number; crafts: string[] };
  /** Oheň: kolik životů za sekundu bere v plné síle venku a v hořícím domě. */
  heat: { open: number; inside: number };
  /** Pod jakým podílem životů a jak pomalu jde těžce zraněný. */
  wounded: { below: number; pace: number };
  /** Pochod oddílu: zrychlení při ústupu, o kolik čtverců se smí čelo vzdálit, jak dlouho čeká a jak dlouho se po běhu vydýchává. */
  march: { run: number; gap: number; patience: number; breath: number; /** Zpomalení při ústupu pozpátku. */ back: number; /** Násobky rychlosti na zpevněné a vyšlapané cestě a na rozmočené půdě, a od jakého deště je rozmočená úplně. */ ground: { paved: number; track: number; mud: number; rain: number } };
  /** Střelba: úbytek přesnosti na konci dobře mířitelné vzdálenosti, kolik přesnosti zbude na konci největšího dostřelu (lob), meze šance, rychlost střely, váha zbroje, násobky dostřelu a nabíjení se zápalnými šípy. steep = nejstrmější střela dolů (výška na čtverec), kindle = s jakou pravděpodobností zápalný šíp něco zapálí. */
  shooting: { falloff: number; lob: number; least: number; most: number; speed: number; armor: number; leastDamage: number; steep: number; kindle: number; flame: { range: number; reload: number } };
  /** Požár stroje: pravděpodobnost, že chytne od zápalného šípu a za sekundu vedle ohně, jak rychle oheň sílí, kolik ho uhasí jeden člověk a silný déšť za sekundu a kolik životů za sekundu bere v plné síle. */
  blaze: { hit: number; near: number; grow: number; crew: number; rain: number; burn: number };
  /** Hašení: jak dlouho se kbelík nabírá a vylévá, na kolik čtverců se dochrstne a kolikrát rychleji než krokem se běží s prázdným a s plným. */
  bucket: { fill: number; pour: number; reach: number; empty: number; full: number };
  /** Pole: kolik průchodů vojáků ho zničí a kolik sekund trvá vydrancovat jedno políčko na povel. */
  plunder: { passes: number; seconds: number };
  covers: Record<CoverKind, CoverRule>;
  /** Síla schopností: přesnost naslepo, zkrácení míření, velení a jeho dosah, průstřel, sleva v kovárně. */
  skills: { /** Velení zblízka: o kolik víc zraní oddíl kolem hejtmana. */ lead: number; blind: number; quickAim: number; command: number; commandReach: number; through: number; smith: number };
  /** Boj zblízka: obvyklý dosah, o kolik zranění ubere každý bod zbroje a nejvýš jak velký podíl. */
  melee: { reach: number; armor: number; most: number };
  /** Kolik ran vydrží čtverec hradby ze dřeva a z kamene a celý dům; brána a věž jsou násobky hradby. */
  siege: { wood: number; stone: number; house: number; gate: number; tower: number };
}
export interface WaterRule {
  gravity: number;
  friction: number;
  /** Hloubka vody u stromu, od které se počítá zaplavení. */
  treeFloodDepth: number;
  treeFloodSeconds: number;
}
/** Povrch terénu. Rychlosti jsou v jednotkách výšky za sekundu (1 = hrana čtverce). */
export interface SoilRule {
  name: string;
  /** Jedno písmeno, kterým je povrch zapsaný v mapě. */
  code: string;
  /** null = zelená podle nadmořské výšky */
  color: string | null;
  /** Jak rychle se voda vsakuje z povrchu; 0 = nepropustný. */
  soak: number;
  /** Kolik vody (výška sloupce) zem pojme, než je nasycená. */
  capacity: number;
  /** Jak rychle voda z půdy mizí do hloubky. */
  deep: number;
  /** 0 = nic neroste, 1 = nejúrodnější. Zatím se jen ukládá, využijí ji pole a lesy. */
  fertility: number;
  /** 0 = sypké, 1 = nejtvrdší skála. Zatím se jen ukládá, bude určovat rychlost těžby a úprav terénu. */
  hardness: number;
}
export interface WeatherRule {
  rain: { name: string; rate: number }[];
  /** Dvojice [teplota °C, výpar z hladiny za sekundu]; mezi nimi se počítá přímka. */
  evaporation: [number, number][];
  /** Z vlhké země se voda odpařuje pomaleji: násobek výparu z hladiny. */
  soilEvaporation: number;
  /** Roční období a teplota, která se s ním nastaví. */
  seasons: Record<Season, { name: string; temperature: number; /** Hodina východu a západu slunce. */ sun: [number, number] }>;
  /** Kolik sekund hry trvá celý den, když čas plyne. */
  dayLength: number;
  /** trample = kolik sněhu udusá jeden průchod (1 = až na zem), refill = jak rychle stopy zasype sněžení. */
  snow: { trample: number; refill: number };
}
export const ROAD_LOOKS = ['path', 'cart', 'planks', 'bricks', 'stones', 'mud', 'cobbles', 'slabs', 'mosaic', 'deck'] as const;
export interface RoadRule {
  name: string;
  /** Písmeno v mapě. */
  code: string;
  look: (typeof ROAD_LOOKS)[number];
  /** Půlka šířky cesty ve čtvercích; null = městská dlažba přes celý čtverec, podle které se pozná náměstí a ulice. */
  half: number | null;
  color: string;
  /** U vody z ní vznikne nábřeží, z prken dřevěné, jinak kamenné. */
  quay?: boolean;
  /** Zpevněná: jde se po ní rychleji a déšť ji nerozmočí. */
  paved?: boolean;
}
/** Kraj, do kterého drobnosti patří. */
export type Land = 'evropa' | 'poust';
/** Drobná zástavba: vzhled kreslí src/render/clutterModels.ts podle klíče. */
export interface ClutterRule {
  /** Ohořelé trosky: vzniknou jen požárem nebo rukou hráče a samy nehoří. */ burnt?: boolean;
  name: string;
  group: string;
  /** side = zády ke straně čtverce, center = uprostřed, edge = plot na hraně. */
  place: 'side' | 'center' | 'edge';
  lands: Land[];
  /** Štítky pro rychlé hledání v katalogu. */
  tags: string[];
  /** Nádrž, stan nebo molo, které se spojí se stejnou věcí na sousedním čtverci. */
  joins?: boolean;
  /** Stan; staví se nástrojem Dům. any = spojí se na všechny strany, line = prodlužuje se od vchodu dozadu, row = do stran. */
  tent?: 'any' | 'line' | 'row';
  /** Táborové vybavení: jak často samo přibude kolem stanů v evropském a v pouštním táboře. */
  camp?: Partial<Record<Land, number>>;
  /** Hoří v něm oheň, ke kterému se v táboře sedá. */
  hot?: boolean;
  /** Patří na vodu: loď plave, molo a kůly stojí na dně. */
  water?: boolean;
  /** Smí i na molo, ke kterémukoli volnému kraji. */
  pier?: boolean;
  /** Visí přes hranu nábřeží nebo mola dolů k vodě; číslo je největší výška, na kterou stačí. */
  edge?: number;
  /** Kolik čtverců nechá náhodné vybavení na nábřeží mezi věcmi stejného druhu (podle začátku klíče). */
  gap?: number;
  /** Schodiště vyříznuté do nábřeží: podél hrany, kolmo dovnitř, nebo přes celou mezeru v něm. */
  cut?: 'along' | 'in' | 'gap';
  /** Schodiště, které tyhle schody nahradí, když se kladou do mezery v nábřeží. */
  fills?: string;
  /** Kamenná věc: na prkna nepatří. Dřevěná smí na cokoli. */
  stone?: boolean;
  /** Dřevěná náhrada, kterou kamennou věc nahradí, když se podklad předělá na prkna. */
  wood?: string;
  /** Patří na ochoz hradby, na bránu nebo na věž, ne na zem. */
  rampart?: boolean;
  /** Schodiště ze země na ochoz hradby; patří k rampart. */
  climb?: boolean;
  /** Schodiště z ploché střechy na střechu o podlaží výš; patří k climb. */
  roof?: boolean;
  /** Proutěné loubí: navazuje na každé jiné loubí, ať po něm roste cokoli, a dá se osázet popínavkou. */
  arbor?: boolean;
  /** Smí stát uprostřed pole. */
  field?: boolean;
  /** Vzniká po sklizni; když na poli zase něco roste, samo zmizí. */
  harvest?: boolean;
  /** O kolik čtverců chůze je dražší jít přes ni. */
  slow: number;
  /** Plot: jaká branka do něj patří; branka sama nic nemá. */
  gate?: string;
  /** Jak často ji vybere náhodné vybavení na náměstí, v ulici, na dvoře a v zahradě. */
  find?: Partial<Record<'square' | 'street' | 'yard' | 'garden' | 'quay', number>>;
}
export const CROP_LOOKS = ['grain', 'head', 'leaf', 'vine', 'flower', 'stalk', 'melon', 'vineyard', 'citrus', 'hops'] as const;
export interface CropRule {
  name: string;
  code: string;
  lands: Land[];
  tags: string[];
  look: (typeof CROP_LOOKS)[number];
  soil: string;
  seasons: Record<Season, { state: 'grown' | 'ripe' | 'stubble' | 'bare'; height: number; color: string; accent: string }>;
}

export interface Rules {
  clutter: { tags: Record<string, string>; groups: Record<string, string>; items: Record<string, ClutterRule>; crops: Record<string, CropRule> };
  roads: Record<string, RoadRule>;
  soils: Record<string, SoilRule>;
  weather: WeatherRule;
  resources: Record<ResourceId, ResourceRule>;
  houses: { roofings: Record<Roofing, RoofingRule>; materials: Record<string, HouseMaterialRule>; styles: Record<string, HouseStyleRule>; plasters: Record<string, { name: string; color: string }>; crafts: Record<string, CraftRule> };
  buildings: { house: RuinRule; tower: RuinRule; bridge: { name: string; cost: Record<string, number> }; walkway: { name: string; cost: Record<string, number> }; /** Dřevěný ochoz na díl tenké hradby. */ gallery: { name: string; cost: Record<string, number> } };
  walls: Record<string, WallRule>;
  spans: Record<string, SpanRule>;
  trees: Record<string, TreeRule>;
  units: Record<string, UnitRule>;
  combat: CombatRules;
  water: WaterRule;
  fire: FireRule;
}

/** Palivo: jak dlouho hoří (s), jak snadno se vznítí (suchá tráva 1), kolik dává žáru a jisker. */
export interface FireFuel { burn: number; ignite: number; heat: number; embers: number }
export type RoofFuel = 'straw' | 'shingle' | 'tiles' | 'flat';
export type FireLayer = 'ground' | 'trees' | 'building' | 'roof';
export interface FireRule {
  /** Kolik žáru za sekundu předá plný plamen sousední buňce. */ spread: number;
  /** Kolik žáru vrstva za sekundu ztratí; čím víc, tím dřív malý oheň nestačí. */ cooling: Record<FireLayer, number>;
  /** Kolikrát snáz se oheň šíří uvnitř buňky. */ sameCell: number;
  /** O kolik žár po větru zesílí ve vichřici. */ wind: number;
  /** Jiskry: jak často létají, na kolik buněk ve vichřici doletí a kolik žáru nesou. */ embers: { chance: number; reach: number; heat: number };
  /** Déšť, který všechno úplně promočí. */ wetting: number; soakSeconds: number; drySeconds: number; regrowSeconds: number;
  /**
   * Kbelík vody: šance uhasit buňku, ve které hoří věc s obvyklou hořlavostí usual; spread ji snižuje za každou jednotku hořlavosti navíc, damp zvyšuje v dešti.
   * wet = na kolik sekund politá buňka znovu nechytne, wells = vybavení, ze kterého se dá nabrat.
   */
  bucket: { chance: number; usual: number; spread: number; damp: number; least: number; most: number; wet: number; wells: string[] };
  windNames: [string, number][];
  /** Při jakém promočení už vrstva neuhoří. */ resist: { ground: number; trees: number; building: number; roof: number };
  grass: { /** Podíl trávy podle povrchu. */ soils: Record<string, number>; fuel: FireFuel };
  moisture: {
    /** Při téhle vlhkosti už tráva nechytne. */ limit: number; /** Vlastní vlhkost trávy při 20 °C. */ grass: Record<Season, number>;
    /** Vlastní vlhkost obilí. */ crops: Record<'ripe' | 'grown' | 'stubble', number>;
    /** O kolik ji zvedne úplně nasáklá půda. */ soil: number; /** O kolik ji zvedne voda hned vedle. */ shore: number;
    /** O kolik ji sníží každý stupeň nad 20 °C. */ warmth: number; /** Jak moc se místa na louce liší. */ patchy: number;
  };
  /** Jak dobře žár přechází z vrstvy (první klíč) do vrstvy (druhý klíč). */
  pass: Record<FireLayer, Record<FireLayer, number>>;
  /** Kolikrát snáz chytá střecha od toho, co hoří nad ní. */ above: number;
  /** Vnitřek domu: ignite platí, když hoří jeho vlastní střecha. */ interior: FireFuel;
  crops: Record<'ripe' | 'grown' | 'stubble', FireFuel>;
  plants: Record<(typeof PLANT_KINDS)[number], FireFuel>;
  /** Suchý strom: nejmenší zápalnost a kolikrát se změní ostatní. */ deadPlant: FireFuel;
  roofs: Record<RoofFuel, FireFuel>;
  /** Zástavby, u kterých o střeše nerozhoduje krytina domu: pouštní jsou ploché. */ styles: Record<string, RoofFuel>;
  materials: Record<string, FireFuel>;
  ruin: FireFuel;
  timber: Record<'wall' | 'tower' | 'gate' | 'bridge' | 'walkway' | 'roof' | 'door' | 'road', FireFuel>;
  clutter: FireFuel; clutterKinds: Record<string, FireFuel>; fence: FireFuel;
  /** Vybavení, které nehoří, i když není z kamene. */ noFuel: string[];
}

/** Kontrola povrchů; používá ji načítání souborů i editor ve hře. */
export function validateSoils(soils: Record<string, SoilRule>): string[] {
  const errors: string[] = [];
  const codes = new Set<string>();
  const list = Object.entries(soils ?? {});
  if (list.length === 0) errors.push('soils.json: chybí alespoň jeden povrch.');
  for (const [id, s] of list) {
    for (const k of ['soak', 'capacity', 'deep', 'fertility', 'hardness'] as const) {
      const v: unknown = s[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) errors.push(`soils.json: „${id}.${k}“ musí být nezáporné číslo.`);
      else if ((k === 'fertility' || k === 'hardness') && v > 1) errors.push(`soils.json: „${id}.${k}“ musí být od 0 do 1.`);
    }
    if (typeof s.name !== 'string' || s.name.trim() === '') errors.push(`soils.json: „${id}“ nemá název.`);
    if (s.color !== null && !/^#[0-9a-f]{6}$/i.test(String(s.color))) errors.push(`soils.json: „${id}.color“ musí být barva jako #a1b2c3 nebo null.`);
    if (typeof s.code !== 'string' || s.code.length !== 1) errors.push(`soils.json: „${id}.code“ musí být jedno písmeno.`);
    else if (codes.has(s.code)) errors.push(`soils.json: písmeno „${s.code}“ mají dva povrchy.`);
    codes.add(s.code);
  }
  return errors;
}

function validateCombat({ combat: c, houses }: Rules): string[] {
  if (!c) return ['Chybí combat.json.'];
  const out: string[] = [];
  if (!Array.isArray(c.sides) || c.sides.length < 1 || c.sides.length > 4) out.push('combat.json: „sides“ musí mít jednu až čtyři strany.');
  else c.sides.forEach((s, i) => {
    if (typeof s.name !== 'string' || s.name.trim() === '') out.push(`combat.json: „sides[${i}]“ nemá název.`);
    for (const k of ['color', 'mark'] as const) if (!/^#[0-9a-f]{6}$/i.test(String(s[k]))) out.push(`combat.json: „sides[${i}].${k}“ musí být barva jako #a1b2c3.`);
    if (!EMBLEMS.includes(s.emblem)) out.push(`combat.json: „sides[${i}].emblem“ musí být ${EMBLEMS.join(', ')}.`);
  });
  const sane = (group: string, x: object | undefined, keys: readonly string[]): void => { for (const k of keys) { const v = (x as Record<string, unknown> | undefined)?.[k]; if (!(typeof v === 'number' && v >= 0)) out.push(`combat.json: „${group}.${k}“ musí být nezáporné číslo.`); } };
  sane('healing', c.healing, ['home', 'tent', 'healer', 'rest']);
  sane('heat', c.heat, ['open', 'inside']);
  if (!Array.isArray(c.healing?.crafts)) out.push('combat.json: „healing.crafts“ musí být seznam řemesel.');
  else for (const k of c.healing.crafts) if (!houses?.crafts?.[k]) out.push(`combat.json: léčení má neznámé řemeslo „${k}“.`);
  if (!(c.wounded?.below >= 0 && c.wounded.below <= 1 && c.wounded.pace > 0 && c.wounded.pace <= 1)) out.push('combat.json: „wounded“ potřebuje below od 0 do 1 a kladné pace nejvýš 1.');
  const plus = (group: string, x: object | undefined, keys: readonly string[]): void => { for (const k of keys) { const v = (x as Record<string, unknown> | undefined)?.[k]; if (!(typeof v === 'number' && v > 0)) out.push(`combat.json: „${group}.${k}“ musí být kladné číslo.`); } };
  plus('march', c.march, ['run', 'gap', 'patience', 'breath', 'back']);
  plus('march.ground', c.march?.ground, ['paved', 'track', 'mud', 'rain']);
  plus('shooting', c.shooting, ['falloff', 'lob', 'least', 'most', 'speed', 'armor', 'leastDamage', 'steep', 'kindle']);
  plus('shooting.flame', c.shooting?.flame, ['range', 'reload']);
  plus('blaze', c.blaze, ['hit', 'near', 'grow', 'crew', 'rain', 'burn']);
  plus('bucket', c.bucket, ['fill', 'pour', 'reach', 'empty', 'full']);
  plus('plunder', c.plunder, ['passes', 'seconds']);
  plus('siege', c.siege, ['wood', 'stone', 'house', 'gate', 'tower']);
  plus('skills', c.skills, ['lead', 'blind', 'quickAim', 'command', 'commandReach', 'through', 'smith']);
  plus('melee', c.melee, ['reach', 'armor', 'most']);
  for (const k of COVERS) plus(`covers.${k}`, c.covers?.[k], ['hide', 'aim', 'gap', 'max']);
  return out;
}
/** Výzbroj a úrovně postav. */
function validateSoldier(id: string, u: UnitRule, resources: Rules['resources']): string[] {
  const out: string[] = [];
  const bad = (t: string): void => { out.push(`units/${id}/rules.json: „${t}`); };
  const plus = (group: string, x: object | undefined, keys: readonly string[]): void => { if (x) for (const k of keys) { const v = (x as Record<string, unknown>)[k]; if (!(typeof v === 'number' && v > 0)) bad(`${group}${k}“ musí být kladné číslo.`); } };
  if (!u.name || !u.many || !u.about) bad('name“, „many“ a „about“ musí být vyplněné.');
  if (!Object.hasOwn(ROLES, u.role)) bad(`role“ musí být ${Object.keys(ROLES).join(', ')}.`);
  for (const [k, v] of Object.entries(u.against ?? {})) if (!Object.hasOwn(ROLES, k) || !(v > 0)) bad(`against.${k}“ musí být známá role a kladné číslo.`);
  if (!(u.melee >= 0)) bad('melee“ musí být nezáporné číslo.');
  const e = u.engine;
  if (e && (!['ram', 'bolt', 'stone', 'tower'].includes(e.work) || !(e.crew?.[0] >= 1 && e.crew[1] >= e.crew[0]) || !(e.tall > 0) || !(e.reload > 0) || !Array.isArray(e.posts) || e.posts.length < e.crew[1])) bad('engine“ potřebuje work (ram, bolt, stone nebo tower), crew [nejméně, plná], kladné tall a reload a posts pro celou obsluhu.');
  if (e && ['bolt', 'stone'].includes(e.work) && !(e.range! > (e.least ?? 0) && e.damage! > 0)) bad('engine“ potřebuje ke střelbě range větší než least a kladné damage.');
  for (const [k, l] of Object.entries(e?.loads ?? {})) if (!l.name || !l.about || !['strela', 'kamen', 'ohen', 'krava'].includes(l.missile) || (l.foul && !(l.foul.radius > 0 && l.foul.last > 0 && l.foul.sick > 0 && l.foul.harm > 0))) bad(`engine.loads.${k}“ potřebuje name, about, známou missile a u mraku kladná čísla.`);
  const s = u.ship;
  if (s) { plus('ship.', s, ['length', 'beam', 'draft', 'tall', 'turn', 'cargo', 'rows', 'floor']); if (!(Array.isArray(s.deck) && s.deck.length === 3 && s.deck[0] > s.deck[1]) || !(s.rail >= 0 && s.rail <= 1)) bad('ship“ potřebuje deck [vpředu, vzadu, šířka] a rail od 0 do 1.'); }
  if ((e?.far ?? Infinity) < (e?.range ?? 0) || (u.shot?.far ?? 1) < 1) bad('far“ nesmí být menší než dobře mířitelná vzdálenost.');
  if (u.shot && u.ranks && !((u.shot.least ?? 0) < Math.min(...u.ranks.map((r) => r.range)))) bad('shot.least“ musí být menší než range.');
  if (u.shot && !u.ranks) bad('shot“ potřebuje i „ranks“.');
  if (u.shot && (!['sip', 'sipka'].includes(u.shot.missile) || !(u.shot.aim > 0) || !(u.shot.arc >= 0))) bad('shot“ potřebuje missile sip nebo sipka, kladné aim a nezáporné arc.');
  plus('charge.', u.charge, ['from', 'full', 'gallop', 'pierce']);
  plus('brace.', u.brace, ['after', 'angle', 'strike', 'guard', 'open', 'impale', 'reach']);
  plus('evade.', u.evade, ['when', 'away']);
  if (u.ranks && (!Array.isArray(u.ranks) || u.ranks.length < 1 || u.ranks.length > 5)) { bad('ranks“ musí být jedna až pět úrovní.'); return out; }
  u.ranks?.forEach((r, i) => {
    if (!r.name || !r.gear) bad(`ranks[${i}]“ nemá název nebo výstroj.`);
    plus(`ranks[${i}].`, r, ['hp', 'speed', ...(u.shot ? ['accuracy', 'range', 'damage', 'reload'] : ['melee']), ...(u.charge ? ['charge'] : [])]);
    for (const k of ['armor', 'xp', ...(u.shot ? ['pierce'] as const : [])] as const) if (!(r[k] >= 0)) bad(`ranks[${i}].${k}“ musí být nezáporné číslo.`);
    if (r.shield !== undefined && !(r.shield >= 0 && r.shield <= 1)) bad(`ranks[${i}].shield“ musí být od 0 do 1.`);
    if (i > 0 && !(r.xp > u.ranks![i - 1]!.xp)) bad(`ranks[${i}].xp“ musí být víc než na předchozí úrovni.`);
    if (r.skill !== undefined && !u.skills?.[r.skill]) bad(`ranks[${i}].skill“ není popsaná ve „skills“.`);
    for (const [k, v] of Object.entries(r.cost ?? {})) if (!resources[k] || !(v >= 0)) bad(`ranks[${i}].cost“ má neznámou surovinu nebo zápornou cenu.`);
  });
  return out;
}

function validateClutter(c: Rules['clutter']): string[] {
  const errors: string[] = [];
  const { tags = {}, groups = {}, items = {}, crops = {} } = c ?? {};
  const tagged = (l: unknown): boolean => Array.isArray(l) && l.length > 0 && l.every((x) => tags[x as string] !== undefined);
  const lands = (l: unknown): boolean => Array.isArray(l) && l.length > 0 && l.every((x) => x === 'evropa' || x === 'poust');
  for (const [id, r] of Object.entries(items)) {
    const bad = (what: string): void => { errors.push(`clutter.json: „${id}${what}`); };
    if (!r.name) bad('.name“ chybí.');
    if (!groups[r.group]) bad('.group“ není mezi skupinami.');
    if (!['side', 'center', 'edge'].includes(r.place)) bad('.place“ musí být side, center nebo edge.');
    if (!lands(r.lands)) bad('.lands“ musí být seznam z evropa a poust.');
    if (!tagged(r.tags)) bad('.tags“ musí být seznam štítků ze začátku souboru.');
    if (r.joins && r.place !== 'center') bad('.joins“ patří jen k věci doprostřed čtverce.');
    if (r.arbor && !r.joins) bad('.arbor“ patří jen k věci, která navazuje („joins“).');
    if (r.water && r.place === 'edge') bad('.water“ nepatří k plotu.');
    if (r.climb && !r.rampart) bad('.climb“ patří jen k věci na hradbu („rampart“).');
    if (r.roof && !r.climb) bad('.roof“ patří jen ke schodišti („climb“).');
    if (r.field && (r.place !== 'center' || r.water || r.joins)) bad('.field“ patří jen k suché věci doprostřed čtverce.');
    if (r.harvest && !r.field) bad('.harvest“ patří jen k věci na pole („field“).');
    if (r.rampart && r.place !== 'side') bad('.rampart“ patří jen k věci ke straně čtverce.');
    if ((r.pier || r.edge !== undefined) && (r.place !== 'side' || r.water || r.rampart)) bad('.pier“ a „.edge“ patří jen k suché věci ke straně čtverce.');
    if (r.wood !== undefined && (!r.stone || !items[r.wood] || items[r.wood]!.stone || items[r.wood]!.place !== r.place)) bad('.wood“ musí být dřevěná věc na stejné místo a patří jen ke kamenné.');
    if (r.cut !== undefined && (!['along', 'in', 'gap'].includes(r.cut) || r.edge === undefined || r.pier)) bad('.cut“ musí být along, in nebo gap, patří k „.edge“ a ne na molo.');
    if (r.fills !== undefined && items[r.fills]?.cut !== 'gap') bad('.fills“ musí být schodiště do mezery.');
    if (r.edge !== undefined && !(r.edge > 0 && r.edge <= 10)) bad('.edge“ musí být výška od 0 do 10.');
    if (r.gap !== undefined && !(r.gap > 0 && r.gap <= 30)) bad('.gap“ musí být od 0 do 30 čtverců.');
    if (!(r.slow >= 0 && r.slow <= 20)) bad('.slow“ musí být od 0 do 20.');
    if (r.gate !== undefined && items[r.gate]?.place !== 'edge') bad('.gate“ musí být branka z tohoto souboru.');
  }
  const codes = new Set(['.']);
  for (const [id, r] of Object.entries(crops)) {
    const bad = (what: string): void => { errors.push(`clutter.json: „${id}${what}`); };
    if (typeof r.code !== 'string' || r.code.length !== 1 || codes.has(r.code)) bad('.code“ musí být jedno písmeno, které nemá jiná plodina.');
    codes.add(r.code);
    if (!CROP_LOOKS.includes(r.look)) bad(`.look“ musí být ${CROP_LOOKS.join(', ')}.`);
    if (!lands(r.lands)) bad('.lands“ musí být seznam z evropa a poust.');
    if (!tagged(r.tags)) bad('.tags“ musí být seznam štítků ze začátku souboru.');
    if (!/^#[0-9a-f]{6}$/i.test(r.soil)) bad('.soil“ musí být barva jako #7a5c3c.');
    for (const s of SEASONS) {
      const x = r.seasons?.[s];
      if (!x || !['grown', 'ripe', 'stubble', 'bare'].includes(x.state) || !(x.height >= 0 && x.height <= (r.look === 'hops' ? 1.5 : 0.8)) || !/^#[0-9a-f]{6}$/i.test(x.color) || !/^#[0-9a-f]{6}$/i.test(x.accent)) bad(`.seasons.${s}“ potřebuje state, height do 0,8 (chmel do 1,5) a barvy color a accent.`);
    }
  }
  return errors;
}

function validateRoads(roads: Record<string, RoadRule>): string[] {
  const errors: string[] = [];
  const codes = new Set(['.']);
  if (Object.keys(roads ?? {}).length === 0) errors.push('roads.json: chybí alespoň jedna cesta.');
  for (const [id, r] of Object.entries(roads ?? {})) {
    const bad = (what: string): void => { errors.push(`roads.json: „${id}${what}`); };
    if (typeof r.name !== 'string' || r.name.trim() === '') bad('“ nemá název.');
    if (!ROAD_LOOKS.includes(r.look)) bad(`.look“ musí být jedno z: ${ROAD_LOOKS.join(', ')}.`);
    if (r.half !== null && !(typeof r.half === 'number' && r.half >= 0.05 && r.half <= 0.45)) bad('.half“ musí být od 0,05 do 0,45, nebo null pro dlažbu náměstí.');
    if (!/^#[0-9a-f]{6}$/i.test(String(r.color))) bad('.color“ musí být barva jako #a1b2c3.');
    if (typeof r.code !== 'string' || r.code.length !== 1 || codes.has(r.code)) bad('.code“ musí být jedno písmeno, které nemá jiná cesta (tečka znamená bez cesty).');
    codes.add(r.code);
  }
  return errors;
}

/** Kontrola druhů hradeb; používá ji načítání souborů i editor ve hře. */
export function validateWalls(walls: Record<string, WallRule>): string[] {
  const errors: string[] = [];
  const list = Object.entries(walls ?? {});
  if (list.length === 0) errors.push('walls.json: chybí alespoň jeden druh hradby.');
  const color = /^#[0-9a-f]{6}$/i;
  for (const [id, x] of list) {
    const bad = (what: string): void => { errors.push(`walls.json: „${id}.${what}`); };
    const within = (key: string, v: unknown, [lo, hi]: readonly [number, number]): void => {
      if (typeof v !== 'number' || !(v >= lo && v <= hi)) bad(`${key}“ musí být od ${lo} do ${hi}.`);
    };
    if (typeof x.name !== 'string' || x.name.trim() === '') bad('name“ nesmí být prázdné.');
    if (!['wood', 'stone', 'brick'].includes(x.style)) bad('style“ musí být wood, stone nebo brick.');
    if (!['merlons', 'rail', 'none'].includes(x.parapet)) bad('parapet“ musí být merlons, rail nebo none.');
    if (x.merlon !== undefined && !['goticke', 'islamske', 'benatske'].includes(x.merlon)) bad('merlon“ musí být goticke, islamske nebo benatske.');
    if (!['merlons', 'roof'].includes(x.top)) bad('top“ musí být merlons nebo roof.');
    if (!color.test(x.color) || !color.test(x.accent)) bad('color“ a „accent“ musí být barvy jako #a1b2c3.');
    within('strength', x.strength, WALL_LIMITS.strength);
    for (const key of ['culvertFlow', 'gateLeak'] as const) if (x[key] !== undefined) within(key, x[key], WALL_LIMITS[key]);
    WALL_LIMITS.widths.forEach((l, i) => within(`widths[${i}]`, x.widths?.[i], l));
    for (const i of [0, 1]) within(`heights[${i}]`, x.heights?.[i], WALL_LIMITS.heights);
    if (x.heights?.[0] > x.heights?.[1]) bad('heights“: vysoká hradba nesmí být nižší než nízká.');
    if (x.heights?.[2] !== undefined) { within('heights[2]', x.heights[2], WALL_LIMITS.tallest); if (x.heights[2] < x.heights[1]) bad('heights“: nejvyšší hradba nesmí být nižší než vysoká.'); }
    for (const i of [0, 1, 2]) within(`towers[${i}]`, x.towers?.[i], WALL_LIMITS.towers);
    for (const [r, n] of Object.entries(x.cost ?? {})) if (typeof n !== 'number' || !(n >= 0)) bad(`cost.${r}“ musí být nezáporné číslo.`);
  }
  return errors;
}

function validateHouses(r: Rules): string[] {
  const errors: string[] = [];
  const { materials = {}, styles = {}, plasters = {} } = r.houses ?? {};
  if (Object.keys(materials).length === 0 || Object.keys(styles).length === 0) return ['houses.json: chybí materiály („materials“) nebo zástavby („styles“).'];
  const bad = (what: string): void => { errors.push(`houses.json: „${what}`); };
  const within = (path: string, v: unknown, lo: number, hi: number, whole = false): void => {
    if (typeof v !== 'number' || !(v >= lo && v <= hi) || (whole && !Number.isInteger(v))) bad(`${path}“ musí být ${whole ? 'celé číslo ' : ''}od ${lo} do ${hi}.`);
  };
  const color = (path: string, v: unknown): void => { if (!/^#[0-9a-f]{6}$/i.test(String(v))) bad(`${path}“ musí být barva jako #a1b2c3.`); };
  for (const [id, x] of Object.entries(materials)) {
    if (!['wood', 'frame', 'mud', 'brick', 'stone'].includes(x.style)) bad(`${id}.style“ musí být wood, frame, mud, brick nebo stone.`);
    within(`${id}.weight`, x.weight, 0, 100);
    within(`${id}.carries`, x.carries, 1, 9, true);
    color(`${id}.color`, x.color);
    for (const [res, n] of Object.entries(x.cost ?? {})) {
      within(`${id}.cost.${res}`, n, 0, 10000);
      if (!r.resources[res]) bad(`${id}“ stojí neznámou surovinu „${res}“.`);
    }
  }
  for (const [id, c] of Object.entries(r.houses?.crafts ?? {})) {
    if (!c.name || !c.look || (c.rank !== 'village' && c.rank !== 'town')) bad(`crafts.${id}“ potřebuje „name“, „look“ a „rank“ village nebo town.`);
    for (const k of ['ground', 'upper'] as const) for (const m of c.when?.[k] ?? []) if (!materials[m]) bad(`crafts.${id}.when.${k}“ neznámý materiál „${m}“.`);
    for (const k of ['floors', 'tiles'] as const) { const v = c.when?.[k]; if (v && !(v.length === 2 && v[0] >= 1 && v[1] >= v[0])) bad(`crafts.${id}.when.${k}“ musí být [nejméně, nejvíc].`); }
    if (c.when?.near && !CRAFT_PLACES.includes(c.when.near)) bad(`crafts.${id}.when.near“ musí být jedno z: ${CRAFT_PLACES.join(', ')}.`);
  }
  if (Object.keys(plasters).length === 0) errors.push('houses.json: chybí barvy omítek („plasters“).');
  for (const [id, x] of Object.entries(plasters)) color(`plasters.${id}.color`, x.color);
  for (const id of ROOFINGS) { const x = r.houses.roofings?.[id]; if (!x?.name) bad(`roofings.${id}“ chybí nebo nemá „name“.`); else x.colors?.forEach((c, i) => color(`roofings.${id}.colors[${i}]`, c)); }
  for (const [id, x] of Object.entries(styles)) {
    for (const [m, list] of Object.entries(x.roof?.covers ?? {})) for (const [k, v] of Object.entries(list)) { if (!(ROOFINGS as readonly string[]).includes(k)) bad(`${id}.roof.covers.${m}“ nezná krytinu „${k}“.`); within(`${id}.roof.covers.${m}.${k}`, v, 0, 1); }
    if (!['village', 'town', 'castle', 'church'].includes(x.rank)) bad(`${id}.rank“ musí být village, town, castle nebo church.`);
    within(`${id}.minFloors`, x.minFloors, 1, 9, true);
    within(`${id}.maxFloors`, x.maxFloors, 1, 9, true);
    if (x.minFloors > x.maxFloors) bad(`${id}.minFloors“ nesmí být víc než maxFloors.`);
    for (const [m, y] of Object.entries(materials)) if (y.carries < x.minFloors) bad(`${id}.minFloors“ materiál „${m}“ neunese.`);
    within(`${id}.floorHeight`, x.floorHeight, 0.5, 1.5);
    within(`${id}.tiles`, x.tiles, 1, 200, true);
    within(`${id}.block`, x.block, 0, 200, true);
    within(`${id}.spread`, x.spread, 0, 10);
    within(`${id}.people`, x.people, 1, 20, true);
    within(`${id}.inset`, x.inset, 0.11, 0.2);
    if (!['village', 'town', 'castle', 'desert'].includes(x.look)) bad(`${id}.look“ musí být village, town, castle nebo desert.`);
    for (const k of ['row', 'bends', 'leans', 'arcades', 'porch', 'exits', 'plaster'] as const) if (typeof x[k] !== 'boolean') bad(`${id}.${k}“ musí být true nebo false.`);
    within(`${id}.laundry`, x.laundry, 0, 1);
    if (!Array.isArray(x.loggia?.looks) || x.loggia.looks.length === 0 || x.loggia.looks.some((v) => !(v in CUT_LOOKS))) bad(`${id}.loggia.looks“ musí být seznam z: ${Object.keys(CUT_LOOKS).join(', ')}.`);
    for (const [k, v] of Object.entries(x.loggia?.extras ?? {})) { if (!(k in CUT_EXTRAS)) bad(`${id}.loggia.extras“ nezná „${k}“.`); within(`${id}.loggia.extras.${k}`, v, 0, 1); }
    within(`${id}.roof.terraces`, x.roof?.terraces, 0, 1);
    if (!Array.isArray(x.roof?.shapes) || x.roof.shapes.length === 0 || x.roof.shapes.some((v) => !ROOF_SHAPES.includes(v))) bad(`${id}.roof.shapes“ musí být seznam z: ${ROOF_SHAPES.join(', ')}.`);
    within(`${id}.roof.dormers`, x.roof?.dormers, 0, 1);
    within(`${id}.roof.pitch`, x.roof?.pitch, 0.3, 2);
    if (!Array.isArray(x.roof?.colors) || x.roof.colors.length === 0) bad(`${id}.roof.colors“ musí být seznam barev.`);
    else x.roof.colors.forEach((c, i) => color(`${id}.roof.colors[${i}]`, c));
  }
  return errors;
}

/** Srozumitelně ohlásí chybu v JSON pravidlech, místo aby hra spadla někde uvnitř. */
export function validateRules(r: Rules): string[] {
  const errors: string[] = [];
  const num = (file: string, path: string, v: unknown): void => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) errors.push(`${file}: „${path}“ musí být nezáporné číslo.`);
  };
  for (const [id, x] of Object.entries(r.resources)) num('resources.json', `${id}.start`, x.start);
  for (const id of ['house', 'tower'] as const) {
    const b = r.buildings[id];
    if (!b) errors.push(`buildings.json: chybí stavba „${id}“.`);
    else num('buildings.json', `${id}.ruinHeight`, b.ruinHeight);
  }
  for (const id of ['bridge', 'walkway', 'gallery'] as const) {
    const cost = r.buildings[id]?.cost;
    if (!cost) { errors.push(`buildings.json: chybí stavba „${id}“ nebo její cena.`); continue; }
    for (const [res, n] of Object.entries(cost)) {
      num('buildings.json', `${id}.cost.${res}`, n);
      if (!r.resources[res]) errors.push(`buildings.json: „${id}“ stojí neznámou surovinu „${res}“.`);
    }
  }
  errors.push(...validateHouses(r));
  if (Object.keys(r.spans ?? {}).length === 0) errors.push('bridges.json: chybí alespoň jeden druh mostu.');
  for (const [id, x] of Object.entries(r.spans ?? {})) {
    if (x.material !== 'wood' && x.material !== 'stone') errors.push(`bridges.json: „${id}.material“ musí být wood nebo stone.`);
    if (x.roof !== undefined && (x.material !== 'wood' || !/^#[0-9a-f]{6}$/i.test(x.roof))) errors.push(`bridges.json: „${id}.roof“ je barva střechy jako #a1b2c3 a patří jen k dřevěnému mostu.`);
    if (x.tiles !== 1 && x.tiles !== 3) errors.push(`bridges.json: „${id}.tiles“ musí být 1 nebo 3.`);
    else if (!(x.half >= (x.tiles === 1 ? 0.15 : 0.83) && x.half <= (x.tiles === 1 ? 0.4 : 1))) errors.push(`bridges.json: „${id}.half“ musí být ${x.tiles === 1 ? 'od 0,15 do 0,4' : 'od 0,83 do 1, aby z krajních dílků zabral třetinu až polovinu'}.`);
    if (!(x.maxHeight >= 1 && x.maxHeight <= (x.material === 'wood' ? 3 : 9))) errors.push(`bridges.json: „${id}.maxHeight“ smí být u dřeva nejvýš 3, u kamene 9.`);
    num('bridges.json', `${id}.maxWall`, x.maxWall);
    if (x.houses) {
      if (x.tiles !== 3) errors.push(`bridges.json: „${id}.houses“ jde jen u mostu přes tři dílky.`);
      if (!(Number.isInteger(x.houses.floors) && x.houses.floors >= 1)) errors.push(`bridges.json: „${id}.houses.floors“ musí být celé kladné číslo.`);
      for (const k of x.houses.styles ?? []) if (!r.houses?.styles?.[k]) errors.push(`bridges.json: „${id}.houses.styles“ neznámá zástavba „${k}“.`);
      for (const k of x.houses.materials ?? []) if (!r.houses?.materials?.[k]) errors.push(`bridges.json: „${id}.houses.materials“ neznámý materiál „${k}“.`);
    }
    if (!x.tower) errors.push(`bridges.json: „${id}“ nemá cenu mostní věže („tower“).`);
    for (const [res, n] of [...Object.entries(x.cost ?? {}), ...Object.entries(x.tower ?? {})]) {
      num('bridges.json', `${id}: cena, ${res}`, n);
      if (!r.resources[res]) errors.push(`bridges.json: „${id}“ stojí neznámou surovinu „${res}“.`);
    }
  }
  errors.push(...validateWalls(r.walls));
  for (const [id, x] of Object.entries(r.walls ?? {})) for (const res of Object.keys(x.cost ?? {})) if (!r.resources[res]) errors.push(`walls.json: „${id}“ stojí neznámou surovinu „${res}“.`);
  if (Object.keys(r.trees).length === 0) errors.push('trees.json: chybí alespoň jeden druh stromu.');
  for (const [id, t] of Object.entries(r.trees)) {
    errors.push(...validatePlant(id, t));
    if (!Array.isArray(t.wood) || t.wood.length !== 4) errors.push(`trees.json: „${id}.wood“ musí mít 4 čísla.`);
  }
  for (const [id, u] of Object.entries(r.units)) {
    num(`units/${id}/rules.json`, 'speed', u.speed);
    if (!(u.hp > 0)) errors.push(`units/${id}/rules.json: „hp“ musí být kladné číslo.`);
    errors.push(...validateSoldier(id, u, r.resources));
  }
  errors.push(...validateCombat(r));
  errors.push(...validateSoils(r.soils), ...validateRoads(r.roads), ...validateClutter(r.clutter));
  r.weather.rain.forEach((x, i) => num('weather.json', `rain[${i}].rate`, x.rate));
  num('weather.json', 'soilEvaporation', r.weather.soilEvaporation);
  for (const s of SEASONS) if (typeof r.weather.seasons?.[s]?.name !== 'string' || !Number.isFinite(r.weather.seasons[s].temperature)) errors.push(`weather.json: v „seasons“ chybí „${s}“ s názvem a teplotou.`);
  for (const s of SEASONS) { const [a, b] = r.weather.seasons?.[s]?.sun ?? []; if (!(a! >= 1 && b! <= 23 && b! - a! >= 4)) errors.push(`weather.json: „seasons.${s}.sun“ musí být hodina východu a západu slunce, třeba [6, 18].`); }
  if (!(r.weather.dayLength >= 10)) errors.push('weather.json: „dayLength“ musí být aspoň 10 sekund.');
  num('weather.json', 'snow.trample', r.weather.snow?.trample);
  num('weather.json', 'snow.refill', r.weather.snow?.refill);
  if (r.weather.evaporation.length === 0) errors.push('weather.json: „evaporation“ nesmí být prázdné.');
  r.weather.evaporation.forEach(([t, e], i, all) => {
    num('weather.json', `evaporation[${i}]`, e);
    if (i > 0 && t <= all[i - 1]![0]) errors.push('weather.json: teploty v „evaporation“ musí stoupat.');
  });
  errors.push(...validateFire(r));
  num('water.json', 'gravity', r.water.gravity);
  num('water.json', 'friction', r.water.friction);
  return errors;
}

function validateFire(r: Rules): string[] {
  const out: string[] = [];
  const f = r.fire;
  if (!f) return ['Chybí fire.json.'];
  const pos = (path: string, v: unknown, min = 0): void => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min) out.push(`fire.json: „${path}“ musí být číslo aspoň ${min}.`); };
  for (const k of ['spread', 'sameCell', 'wind'] as const) pos(k, f[k]);
  for (const k of ['wetting', 'soakSeconds', 'drySeconds', 'regrowSeconds'] as const) pos(k, f[k], 1e-6);
  for (const k of ['chance', 'reach', 'heat'] as const) pos(`embers.${k}`, f.embers?.[k]);
  const layers = ['ground', 'trees', 'building', 'roof'] as const;
  for (const k of layers) pos(`cooling.${k}`, f.cooling?.[k]);
  for (const k of layers) for (const l of layers) pos(`pass.${k}.${l}`, f.pass?.[k]?.[l]);
  pos('above', f.above);
  for (const k of ['chance', 'usual', 'spread', 'damp', 'least', 'most', 'wet'] as const) pos(`bucket.${k}`, f.bucket?.[k]);
  for (const k of f.bucket?.wells ?? []) if (!r.clutter.items[k]) out.push(`fire.json: neznámé vybavení „${k}“.`);
  pos('moisture.limit', f.moisture?.limit, 0.01);
  for (const k of ['soil', 'shore', 'warmth', 'patchy'] as const) pos(`moisture.${k}`, f.moisture?.[k]);
  for (const k of ['ripe', 'grown', 'stubble'] as const) pos(`moisture.crops.${k}`, f.moisture?.crops?.[k]);
  for (const k of layers) pos(`resist.${k}`, f.resist?.[k], 0.01);
  const fuel = (path: string, x: FireFuel | undefined): void => { for (const k of ['burn', 'ignite', 'heat', 'embers'] as const) pos(`${path}.${k}`, x?.[k]); };
  const group = (path: string, o: Record<string, FireFuel> | undefined, need: readonly string[]): void => { for (const k of new Set([...need, ...Object.keys(o ?? {})])) fuel(`${path}.${k}`, o?.[k]); };
  fuel('grass.fuel', f.grass?.fuel);
  for (const s of SEASONS) pos(`moisture.grass.${s}`, f.moisture?.grass?.[s]);
  group('crops', f.crops, ['ripe', 'grown', 'stubble']);
  group('plants', f.plants, PLANT_KINDS);
  group('roofs', f.roofs, ['straw', 'shingle', 'tiles', 'flat']);
  for (const [id, x] of Object.entries(r.houses?.roofings ?? {})) if (!f.roofs?.[x.fuel]) out.push(`houses.json: „roofings.${id}.fuel“ neznámá střecha „${x.fuel}“.`);
  group('materials', f.materials, Object.keys(r.houses?.materials ?? {}));
  group('timber', f.timber, ['wall', 'tower', 'gate', 'bridge', 'walkway', 'roof', 'door', 'road']);
  group('clutterKinds', f.clutterKinds, []);
  for (const k of ['deadPlant', 'interior', 'ruin', 'clutter', 'fence'] as const) fuel(k, f[k]);
  for (const [s, k] of Object.entries(f.styles ?? {})) if (!f.roofs?.[k]) out.push(`fire.json: „styles.${s}“ neznámá střecha „${k}“.`);
  for (const k of [...Object.keys(f.clutterKinds ?? {}), ...(f.noFuel ?? [])]) if (!r.clutter.items[k]) out.push(`fire.json: neznámé vybavení „${k}“.`);
  if (!Array.isArray(f.windNames) || f.windNames.length === 0 || f.windNames.some(([n, v]) => typeof n !== 'string' || !(v >= 0 && v <= 1))) out.push('fire.json: „windNames“ musí být dvojice název a síla od 0 do 1.');
  return out;
}

const CROWN_LIMITS: Partial<Record<Exclude<keyof CrownRule, 'forest'>, readonly [number, number]>> = {
  fronds: [3, 30], lean: [0, 0.4], arms: [0, 6], ribs: [4, 16],
  height: [0.1, 2], width: [0.05, 1.5], trunk: [0, 0.9], clumps: [1, 20], clump: [0.1, 1], flat: [0.2, 1.5], noise: [0, 0.5], droop: [0, 0.6], stems: [1, 40], tiers: [-1, 4], gap: [0, 0.8],
};
function validatePlant(id: string, t: TreeRule): string[] {
  const out: string[] = [];
  const bad = (text: string): void => { out.push(`trees.json: „${id}.${text}`); };
  const color = (key: string, v: unknown): void => { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) bad(`${key}“ musí být barva jako #5d8a35.`); };
  if (!PLANT_KINDS.includes(t.kind)) bad(`kind“ musí být ${PLANT_KINDS.join(', ')}.`);
  color('leaf.spring', t.leaf?.spring);
  color('leaf.summer', t.leaf?.summer);
  if (!Array.isArray(t.leaf?.autumn) || t.leaf.autumn.length === 0) bad('leaf.autumn“ musí být seznam barev.');
  else t.leaf.autumn.forEach((c) => color('leaf.autumn', c));
  if (t.leaf?.winter !== undefined) color('leaf.winter', t.leaf.winter);
  if (t.bark !== undefined) color('bark', t.bark);
  for (const key of ['flower', 'fruit'] as const) {
    const d = t[key];
    if (!d) continue;
    color(`${key}.color`, d.color);
    if (!['dot', 'hang', 'up'].includes(d.form)) bad(`${key}.form“ musí být dot, hang nebo up.`);
    if (!(d.count >= 0 && d.count <= 200)) bad(`${key}.count“ musí být od 0 do 200.`);
    if (!(d.size > 0 && d.size <= 0.2)) bad(`${key}.size“ musí být od 0 do 0,2.`);
    if (d.share !== undefined && !(d.share >= 0 && d.share <= 1)) bad(`${key}.share“ musí být od 0 do 1.`);
  }
  if (!CROWN_FORMS.includes(t.crown?.form)) { bad(`crown.form“ musí být ${CROWN_FORMS.join(', ')}.`); return out; }
  if (t.crown.form === 'cactus' && !CACTUS_BODIES.includes(t.crown.body!)) bad(`crown.body“ musí být ${CACTUS_BODIES.join(', ')}.`);
  if (t.crown.shape !== undefined && !CROWN_SHAPES.includes(t.crown.shape)) bad(`crown.shape“ musí být ${CROWN_SHAPES.join(', ')}.`);
  for (const [key, [min, max]] of Object.entries(CROWN_LIMITS) as [Exclude<keyof CrownRule, 'forest'>, readonly [number, number]][]) {
    const v = t.crown[key];
    if (v === undefined ? key === 'height' || key === 'width' || key === 'trunk' : !(typeof v === 'number' && v >= min && v <= max)) bad(`crown.${key}“ musí být od ${min} do ${max}.`);
  }
  const { forest } = t.crown;
  if (forest) {
    if (!(forest.trunk >= 0.3 && forest.trunk <= 0.85)) bad('crown.forest.trunk“ musí být od 0,3 do 0,85.');
    if (!(forest.width >= 0.2 && forest.width <= 1)) bad('crown.forest.width“ musí být od 0,2 do 1.');
  }
  return out;
}

/** Výpar z hladiny při dané teplotě (výška za sekundu). */
export function evaporationAt(rule: WeatherRule, temperature: number): number {
  const p = rule.evaporation;
  if (temperature <= p[0]![0]) return p[0]![1];
  for (let i = 1; i < p.length; i++) {
    const [t0, e0] = p[i - 1]!;
    const [t1, e1] = p[i]!;
    if (temperature <= t1) return e0 + ((e1 - e0) * (temperature - t0)) / (t1 - t0);
  }
  return p[p.length - 1]![1];
}
