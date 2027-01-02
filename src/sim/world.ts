import { Army, NO_RIDE, type ArmySave, type Order, type SoldierNote } from './army/army';
import { NO_WATER } from './army/fleet';
import { SQUAD } from './army/squads';
import { worldField } from './army/worldField';
import { DEFAULT_MOSAIC, MAX_MOSAICS, type Mosaic, mosaicOf, sameMosaic } from './mosaic';
import {
  DIRS, DX, LEVEL_H, MAX_LEVEL, MAX_TREES, MIN_LEVEL, MAX_WALK_STEP, OUTER_LEVEL, SEA_LEVEL, SUB, TICKS_PER_SECOND, WATER_SUBSTEPS,
} from './constants';
import { findPath } from './path';
import { fastest, fieldsOf, footing, pathSpot, toll } from './footing';
import { climbsAt, climbSpot } from './climbs';
import { bareField, dressFields } from './fieldItems';
import { roofClimbSpot } from './roofClimbs';
import { flipInner, INNER_AUTO, innerShift, orientInner } from './innerWalk';
import { rampartProblem } from './ramparts';
import { growing, type Harvest, tally, wornCrop } from './harvest';
import { centerItem, CENTER, type ClutterKinds, clutterProblem, edgeAt, edgeKey, fenceCost, fenceProblem, fieldProblem, hasClutter, itemCost, itemRule, onTerraces, SLOTS } from './clutter';
import { type Area, furnish, type FurnishWish } from './furnish';
import { type Basin, drain, dryOut, type Pool, poolAt, pour, resetBalance } from './lakes';
import { Rng } from './rng';
import { tune, tuneCare, tuningOf, type UnitTuning } from './army/tuning';
import { AROUND, BULWARKS, HANDS, FALLEN, RUBBLE, SMASHED, strength } from './army/siege';
import { obstacleAt } from './army/cover';
import { cleanDetails, type DetailWish } from './details';
import { type Roofing, type CropRule, evaporationAt, gathers, rolls, type Rules, type SoilRule, type StructureType, type Season, SEASONS, hasForestShape, validateSoils, flowOf, validateWalls, type WallRule } from './rules';
import { along, bridgeAt, bridgeDir, bridgeFit, bridgeProblem, endToward, spanOf } from './bridges';
import { type Merlon, MERLONS, galleryAcross, gateRise, GATE_STEPS, raiseOf, startLevel, BATTLEMENT, HEIGHTS, wallExtras, canRoof, riseOf, stepsOnto, isFort, isRound, arm, bankDoor, bankTower, towerCorner, towerGap, costOf, crest, crestMiddle, footprint, DOOR_AUTO, DOOR_NONE, gateSize, groundDoor, groupBase, hasWalk, isPassage, isTower, links, structure, towerTop, walkHeight, isGateSide, isWaterGate, walkwayCost, WATER_GATE, WIDE_WATER_GATE, waterGateTop, type WallSpec } from './walls';
import {
  type EndLook, isLoose, allPiers, pierHalf, bridgeTowerCost, clearBelow, deckMiddle, deckOf, deckSpot, isDeck, isMiddle, landing, laneOf, pierBetween, planSpan, reachOf, sliceOf, spanTiles, TIER_H, tierHalf, tiersOf, towerAt, towerBeside,
  houseOnSpan, housesOnSlice, type Viaduct, wallOnSpan,
} from './viaducts';
import { hash } from './hash';
import { choosePost, fits, type Floor, postsAt, takes } from './posts';
import { type Home, homeAt, peopleIn, roofAt, roofSteps, spotOf, type Stay, threshold } from './homes';
import { type Eaves, HOUSE_FLAGS, type CutExtra, type CutLook, cutAt, cutProblem, inBody, churchBody, type Door, type DoorKind, doorProblem, type VineKind, vineProblem, ARBOR, arborSlot, BARE_ARBOR, type Vine, shapesOf, waysOf, exitsOf, floorCost, NO_PLASTER, passages, floorProblem, type HouseTile, houseCovers, houseHeight, houseTile, joinHouse, leanOf, SIDES, unitBase, unitTiles, wallMeetsHouse, isGone, trimBit, type TrimKind } from './houses';
import { equip, pitch, strike, tidy as tidyCamp, turnTent } from './camp';
import { fillGap, gapOf, type Stair, stairHeight, stairOf } from './stairs';
import { baseOf, edgeOf, pierAt, pierHeight } from './edges';
import { bevelAt, bevelHeight, isQuay, NO_QUAY, onBevel, quayLevels, type QuayWish, stepBetween } from './quays';
import { NO_CRAFT, pondPiers, settleRaces, shoreChanges } from './crafts';
import { Water } from './water';
import { type Fire, FIRE_TICKS, FIRE_TOLL, type FireState, GROUND, REACHED, TREES } from './fire';
import { burnStructure, burnTrees, fireWeather, itemBurns, itemRemains, remains } from './fuel';
import { tileFire } from './tileFire';
import { brokenLevel, burntLevel, repairCost, type RuinLevel, ruinTop, wishedLevel } from './ruins';
import { fixLook, looseLook, placeProblem, templateCost, type TemplateTile } from './templates';

export interface Structure extends WallSpec {
  type: StructureType;
  ruined: boolean;
  wet: number;
  /** Otevřená brána, spuštěný most. */
  open: boolean;
  /** Propustek u paty hradby: voda projde, nikdo jiný ne. */
  culvert: boolean;
  /** Věž a brána: materiál se řídí navazující hradbou, i když se později změní. */
  auto: boolean;
  /** Věž: kulatá, nebo hranatá. */
  round: boolean;
  /** Věž a větší brána: střecha. Když chybí, rozhoduje druh hradby. */
  roof?: boolean;
  /** Věž: kde je vchod u paty (viz walls.ts). */
  door: number;
  /** Jak moc je stavba pobořená od 0 do 1; vyražená vrata mají 1. Dům to má u sebe. */
  dent?: number;
  /** Posun od hlavního čtverce u staveb přes víc čtverců. */
  at: [number, number];
  /** Hradba, věž a brána: popínavky na stranách čtverce; dům je má u sebe. */
  vines?: Vine[];
  /** Jen dům: zástavba a podlaží. */
  house?: HouseTile;
}
/** U věží a bran platí auto, dokud se výslovně nevypne; kind je pak jen pro stavbu bez hradby. */
export type BuildSpec = Partial<WallSpec> & { auto?: boolean; round?: boolean; roof?: boolean; door?: number; /** Hradba se zarovnaným vrškem: level se určí z prvního dílku stavby. */ align?: boolean; /** Dům: zástavba a materiál přidávaného podlaží. */ style?: string; material?: string; /** Dům: stavět velkou budovu, viz HouseTile. */ big?: boolean; /** Dům: barva omítky. */ plaster?: string; /** Dům: nárožní kameny a okna přes dvě patra; bez údaje podle domu. */ quoins?: boolean; tall?: boolean; /** Dům: řemeslo, viz HouseTile. */ craft?: string; /** Dům: krytina a vlastní ozdoby. */ roofing?: Roofing; details?: DetailWish };
/** Tenký film po dešti sázení nebrání, louže už ano. Rákosiny snesou mělčinu. */
const DRY_DEPTH = 0.02;
const REED_DEPTH = 0.6;
export const MAX_SHRINK = 0.7;
export type TreeState = 'alive' | 'dead' | 'stump';
export interface Tree {
  species: string;
  /** 0 až 3; u jehličnanů znamená 2 až 5 pater. */
  size: number;
  /** Určuje náhodný tvar, natočení a odstín. */
  seed: number;
  /** Posun od středu čtverce. */
  ox: number;
  oy: number;
  state: TreeState;
  wet: number;
  /** Lesní tvar: vysoký holý kmen a malá koruna. Jinak strom rostl o samotě. */
  forest?: boolean;
  /** Zmenšení proti plné výšce dané velikosti, nejvýš 1. Starší stromy ho nemají a kreslí se s malou náhodnou odchylkou. */
  scale?: number;
  /** Zuhelnatělý po požáru; znovu už nechytne. */
  burnt?: boolean;
}
export interface Source { x: number; y: number; rate: number }
export interface Lake { x: number; y: number; level: number }
/** Hladina jezera „po okraj“; při založení mapy se nahradí skutečnou. */
export const TO_RIM = -99;
export type Job = { type: 'idle' } | { type: 'move' } | { type: 'gather'; x: number; y: number; what: 'tree' | 'rock'; timer: number }
  /** Jde do domu, který stojí na čtverci tile. */
  | { type: 'enter'; tile: number; /** Na které místo domu ho hráč staví, viz homes.ts. */ spot?: number };
export interface Unit {
  id: number;
  kind: string;
  x: number;
  y: number;
  heading: [number, number];
  /** Zbývající uzly cesty: index čtverce, na ochozu zvětšený o počet čtverců mapy. */
  path: number[];
  /** Stojí na ochozu, ve věži nebo na střeše. */
  up?: boolean;
  /** Je na ploché střeše domu. */
  roof?: boolean;
  job: Job;
  working: boolean;
  /** Je v domě: uvnitř, na střeše, v lodžii nebo v arkádě. */
  home?: Stay;
  /** Které místo na ochozu má (viz posts.ts), −1 = žádné nezbylo. */
  post?: number;
  /** Které místo má podle oddílu zabrat, až dojde. */
  seat?: number;
  /** Loď nebo člověk na palubě: jak vysoko je. */
  afloat?: number;
}

/** Příznaky řezu čtverce nad čtyřmi bity pravoúhlých ramen: vede jím šikmá hradba, nebo se jí jen dotýká rohem. */
const SLANTED = 16;
const BESIDE = 32;
/** Kolik dělníků nejvýš může být na mapě. */
export const MAX_UNITS = 150;
/** Jak dlouho v tikách je člověk uvnitř domu, než někam vyjde. */
export const INDOORS = 60;
/** Jak dlouho v tikách trvá cesta domem mezi dveřmi a střechou. */
export const STAIRWELL = 30;
/** Rohy čtverce v pořadí SZ, SV, JV, JZ: posun bodu a směr od středu. */
const CORNER_AT = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
const CORNER_DIR = [5, 7, 1, 3];
/** Směr k hraně mezi rohem c a následujícím. */
const EDGE_DIR = [6, 0, 2, 4];

/** Počasí na mapě. Déšť je výška vody za sekundu. */
export interface Climate { temperature: number; rain: number; soaking: boolean; evaporation: boolean; season: Season; /** Hodina od 0 do 24. */ time: number; /** Plyne čas, nebo stojí? */ flows: boolean; /** Síla větru 0 až 1. */ wind: number; /** Kam fouká, směr podle DIRS. */ windDir: number }
/** Mapy bez údaje o počasí mají jen čistou vodu: neprší, nic se nevsakuje ani neodpařuje. */
const STILL: Climate = { temperature: 20, rain: 0, soaking: false, evaporation: false, season: 'summer', time: 14.5, flows: false, wind: 0, windDir: 0 };
const climateOf = (c: Partial<Climate> | undefined): Climate => ({ ...STILL, ...c, wind: Math.min(1, Math.max(0, Number(c?.wind) || 0)), windDir: ((Math.round(Number(c?.windDir) || 0) % 8) + 8) % 8, season: SEASONS.includes(c?.season as Season) ? c!.season! : 'summer', time: Number.isFinite(c?.time) ? ((c!.time! % 24) + 24) % 24 : STILL.time, flows: c?.flows === true });

/** Vše, co hráč může udělat. Stav hry se mění jen příkazy, což později umožní i síťovou hru. */
export type Command =
  | { type: 'build'; structure: StructureType; tiles: number[]; ruined?: boolean; free: boolean; spec?: BuildSpec; culvert?: boolean }
  /** Změní materiál hotové věže nebo brány; auto = převzít ho z hradby. */
  | { type: 'material'; tile: number; auto: boolean; kind?: string; free: boolean }
  /** Změní tvar nebo vchod hotové věže. */
  | { type: 'tower'; tile: number; round?: boolean; door?: number; free: boolean }
  | { type: 'gate'; tile: number; open: boolean }
  /** Promění dům v ruinu daného stupně, 0 ho obnoví do původního stavu. U věže rozhoduje jen ruina, nebo celá. */
  | { type: 'ruin'; tile: number; level: 0 | RuinLevel; free: boolean }
  /** Zmrazí dům tak, jak je, nebo ho zase uvolní k úpravám. */
  | { type: 'freeze'; tile: number; on: boolean }
  /** Postaví budovu z knihovny na čtverce, které jí určí spotsOf(). */
  | { type: 'place'; spots: TemplateTile[]; freeze: boolean; free: boolean }
  /** Přebarví celé domy; null = barvu si dům vybere sám. */
  /** Dveře do zdi domu na straně side v podlaží floor; null ruční volbu zruší. */
  | { type: 'houseDoor'; tile: number; side: number; floor: number; kind: DoorKind | null; /** Tvar otvoru; bez něj ho vybere dům. */ shape?: string }
  /** Uklidí drobnost, kterou si dům přidal sám: lavici u zdi, loď, molo nebo prádlo. */
  | { type: 'trim'; tile: number; side: number; what: TrimKind }
  /** Popínavka u paty zdi; null ji odstraní. */
  /** Popínavka ke zdi na straně side; side −1 = na loubí uprostřed čtverce. */
  | { type: 'vine'; tile: number; side: number; kind: VineKind | null }
  /** Vyřízne z domu blok, nad kterým je patro, nebo ho zase zazdí; look a extras null = podle zástavby. */
  | { type: 'cut'; tile: number; floor: number; on: boolean; look?: CutLook | null; extras?: CutExtra[] | null; free?: boolean }
  /** Změní ozdoby celých domů; null = vybere si je dům sám. */
  | { type: 'dress'; tiles: number[]; quoins?: boolean | null; tall?: boolean | null; tower?: boolean | null; roofed?: boolean | null; eaves?: Eaves | null; craft?: string | null; roofing?: Roofing | null; details?: DetailWish | null }
  /** Drobnost na místo čtverce podle clutter.ts; null ji odnese. */
  | { type: 'clutter'; tile: number; slot: number; kind: string | null }
  /** Plot nebo branka na hrany; null je zboří. */
  | { type: 'fence'; edges: number[]; kind: string | null }
  /** dress = občas přidá strašáka, nářadí nebo stoh. */
  | { type: 'field'; tiles: number[]; crop: string | null; dress?: boolean }
  /** Náhodně vybaví oblast. */
  /** Tábor: postaví stany, zbourá je, otočí, přidá kolem nich vybavení, nebo ho uklidí. turn = null natočí stany samo. */
  | { type: 'camp'; do: 'pitch'; tiles: number[]; kind: string; turn: number | null; gear: boolean }
  | { type: 'camp'; do: 'strike' | 'tidy' | 'turn'; tiles: number[] }
  | { type: 'camp'; do: 'equip'; tiles: number[]; land: 'evropa' | 'poust' | null }
  | ({ type: 'furnish' } & Area & FurnishWish)
  /** Odnese z oblasti drobnosti, ploty i pole. */
  | ({ type: 'tidy' } & Area)
  | { type: 'plaster'; tiles: number[]; plaster: string | null }
  /** Most přes údolí mezi dvěma místy. */
  | { type: 'span'; kind: string; x0: number; y0: number; x1: number; y1: number; free: boolean; /** Druhý konec zůstane nad vodou jako molo nebo rozestavěný most. */ end?: EndLook }
  /** Vloží do mostu padací díl, nebo ho nahradí pevným. */
  | { type: 'draw'; tile: number; on: boolean; free: boolean }
  /** Postaví na dílku mostu věž s bránou (nebo změní její výšku), či ji zbourá. */
  | { type: 'bridgeTower'; tile: number; on: boolean; high: number; roof?: boolean; free: boolean }
  /** Přidá nebo sundá střechu věže, větší brány nebo mostní věže. */
  | { type: 'roof'; tile: number; on: boolean }
  /** Tvar zubů cimbuří hotových hradeb, věží a bran; null = podle druhu hradby. */
  | { type: 'merlon'; tiles: number[]; merlon: Merlon | null }
  | { type: 'culvert'; tile: number; on: boolean }
  /** Změní výšku hotové hradby a ostatní nechá; pořadí podle HEIGHTS. */
  | { type: 'wallHigh'; tiles: number[]; high: number }
  /** Přidá nebo sundá dřevěný ochoz a střílny hotové hradby; co chybí, zůstane, jak je. */
  | { type: 'wallExtras'; tiles: number[]; gallery?: boolean; /** Ochoz za zdí, nebo na koruně. */ inner?: boolean; /** Ochoz za zdí přejde na druhou stranu, vždycky v celém tahu hradby až ke křížení a skrz něj rovně. */ flip?: boolean; loops?: boolean; crenel?: boolean; /** Zarovná vršek podle téhle výšky terénu; null = zase sleduje terén. */ level?: number | null; free: boolean }
  /** Přidá nebo sundá lávku na vratech vodní brány. */
  | { type: 'walkway'; tile: number; on: boolean; free: boolean }
  /** Nová sada druhů hradeb z editoru. */
  | { type: 'wallRules'; walls: Record<string, WallRule> }
  | { type: 'tree'; tile: number; species: string | null; size: number | null; state: TreeState; forest?: boolean; /** Sázet i do vody. */ water?: boolean; /** Nejvyšší náhodné zmenšení, 0 až MAX_SHRINK. */ shrink?: number }
  /** Vymění všechny rostliny na mapě; co stojí v domech nebo ve vodě, se vynechá. */
  | { type: 'replant'; trees: [number, Tree[]][] }
  | { type: 'rock'; tile: number; amount: number }
  | { type: 'raise'; verts: number[]; delta: number }
  | { type: 'level'; x0: number; y0: number; x1: number; y1: number; level: number }
  /** Najednou nastaví úrovně mnoha bodů; tvary počítá shaping.ts. */
  | { type: 'sculpt'; verts: number[]; levels: number[] }
  | { type: 'soil'; tiles: number[]; soil: string }
  /** Položí cestu nebo dlažbu ze souboru roads.json; null ji odstraní. Mozaika si nese svůj vzor. */
  | { type: 'road'; tiles: number[]; road: string | null; mosaic?: Mosaic; /** Kde z dlažby vznikne nábřeží, výchozí je auto. */ quay?: QuayWish; /** Úroveň nábřeží, null = podle břehu. */ quayLevel?: number | null }
  /** Zvedne dlažbu na nábřeží v dané úrovni, null ji vrátí na terén. */
  | { type: 'quay'; tiles: number[]; level: number | null }
  /** Změní rostlinu na místě; pořadí je v seznamu čtverce, remove ji odstraní. */
  | { type: 'treeSet'; tile: number; index: number; size?: number; state?: TreeState; /** Zuhelnatělý po požáru. */ burnt?: boolean; forest?: boolean; remove?: boolean }
  /** Nová sada povrchů z editoru. */
  | { type: 'soilRules'; soils: Record<string, SoilRule> }
  /** Úpravy vlastností postav, viz army/tuning.ts. */
  | { type: 'unitRules'; units: UnitTuning }
  | { type: 'climate'; change: Partial<Climate> }
  /** Zapálí, co na čtvercích hořet může, nebo je uhasí; null uhasí celou mapu. */
  | { type: 'ignite'; tiles: number[] }
  | { type: 'quench'; tiles: number[] | null }
  | { type: 'source'; tile: number; rate: number }
  /** Odstraní pramen a nechá na místě všechno ostatní. */
  | { type: 'dry'; tile: number }
  /** Napustí kotlinu; level je hladina v metrech, null = po okraj. */
  | { type: 'lake'; tile: number; level: number | null }
  /** Odstraní pramen, nebo vypustí celé souvislé jezero. */
  | { type: 'drain'; tile: number }
  /** Voda jako na začátku: jezera plná, jinde sucho. empty = i jezera zmizí. */
  | { type: 'refill'; empty: boolean }
  | { type: 'erase'; tiles: number[]; /** Dům zbourat celý, jinak se strhne jen horní podlaží. */ whole?: boolean; /** Jen vybavení, ploty a pole, i na hradbách. */ clutterOnly?: boolean }
  /** Pošle postavu do domu, nebo ji z něj vyvede před dveře. */
  /** Do domu; spot = místo na balkoně, v lodžii či arkádě, kde má zůstat stát. */
  | { type: 'enter'; unit: number; tile: number; spot?: number }
  | { type: 'leave'; unit: number }
  | { type: 'dismiss'; units: number[] }
  /** Postavy přejdou k jiné straně. */
  | { type: 'side'; units: number[]; side: number }
  /** Přivede nového dělníka co nejblíž k místu. */
  /** Bez place na nejbližší volnou zem; jinak přesně na čtverec v daném patře, nebo na místo v domě. */
  | { type: 'recruit'; x: number; y: number; kind?: string; side?: number; /** Úroveň od 1. */ rank?: number; /** Postaví rovnou celý oddíl. */ squad?: boolean; place?: { floor: Floor; spot?: number } }
  /** Rozkaz oddílu nebo skupině, viz army.ts. */
  | { type: 'order'; units: number[]; order: Order }
  /** Společný pochod; node je čtverec a jeho patro jako v cestě, facing úhel, kam se pak postaví čelem. */
  | { type: 'march'; units: number[]; node: number; facing?: number; run?: boolean; /** Nájezd jezdců. */ charge?: boolean }
  | { type: 'move'; unit: number; x: number; y: number; up?: boolean; roof?: boolean }
  | { type: 'gather'; unit: number; tile: number };

/** Hláška na pokus o úpravu zmrazeného domu. */
export const FROZEN = 'Budova je zmrazená. Uvolníš ji nástrojem Vybrat.';
export interface LaidMosaic { design: Mosaic; tiles: number[] }
export interface GameEvent { tile: number; text: string }

export interface MapFile {
  format: 'hradby-mapa';
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
  seed: number;
  /**
   * Řádky znaků, jeden pro každý bod mřížky (šířka+1 × výška+1). Úrovně 0–9 jsou číslice, 10–15 velká písmena
   * A–F, −1 až −10 malá písmena a–j. Krajní body jsou vždy moře.
   */
  levels: string[];
  /** Povrch čtverců: řádky písmen podle soils.json. Když chybí, je všude první povrch. */
  soils?: string[];
  /** Cesty a dlažba: řádky písmen podle roads.json, tečka = nic. */
  roads?: string[];
  /** Vzory mozaikové dlažby a čtverce, na kterých leží; mozaika bez záznamu má výchozí vzor. */
  mosaics?: LaidMosaic[];
  /** Nábřeží: trojice x, y a úroveň. */
  quays?: number[];
  /** Pole: řádky písmen podle clutter.json, tečka = nic. */
  fields?: string[];
  /** Pošlapaná pole: trojice x, y a počet průchodů. */
  worn?: number[];
  /** Shořelá úroda podle plodiny: trojice x, y, 0. */
  ashes?: ClutterKinds;
  /** Drobnosti podle druhu: trojice x, y, místo na čtverci. */
  clutter?: ClutterKinds;
  /** Vyříznutá schodiště: trojice x, y a výška paty. */
  stairs?: number[];
  /** Ploty podle druhu: trojice x, y a 0 = východní, 1 = jižní strana čtverce. */
  fences?: ClutterKinds;
  /** Oblasti, které se při založení hry náhodně vybaví; výsledek určuje semínko mapy. */
  furnish?: (Area & FurnishWish)[];
  /** Vlastní povrchy mapy; když chybí, platí ty ze soils.json. */
  soilRules?: Record<string, SoilRule>;
  /** Vlastní druhy hradeb; když chybí, platí ty z walls.json. */
  wallRules?: Record<string, WallRule>;
  /** Jen co je proti souborům jiné. */
  unitRules?: UnitTuning;
  climate?: Partial<Climate>;
  sources?: Source[];
  /** Obdélníky (ve čtvercích) napuštěné na zadanou úroveň terénu, může být i desetinná. */
  water?: { x: number; y: number; w: number; h: number; level: number }[];
  /** Hloubka vody po buňkách (Float32, base64), jak ji měla uložená mapa. Prameny pak pokračují odtud. */
  waterDepth?: string;
  /** Jezera napuštěná nástrojem Jezero; level je hladina v metrech. */
  lakes?: Lake[];
  /** Čtverce, na kterých při založení hry hoří. */
  fires?: { x: number; y: number }[];
  /** Rozehraný požár a spáleniště uložené mapy. */
  fire?: FireState;
  /** Stačí typ a místo, zbytek má výchozí hodnoty. Bez „at“ se velká věž i brána rozloží na všechny své čtverce. */
  structures?: (Partial<Omit<Structure, 'house'>> & { type: StructureType; x: number; y: number; house?: Partial<HouseTile> })[];
  /** Mosty přes údolí. */
  bridges?: Viaduct[];
  /** Náhodný porost: počet stromů na čtverci a z jakých druhů. */
  /** dense = stromy mají lesní tvar, size = nejmenší a největší velikost. */
  forest?: { x: number; y: number; count: number; species: string[]; dense?: boolean; size?: [number, number] }[];
  trees?: { x: number; y: number; tree: Tree }[];
  rocks?: { x: number; y: number; amount: number }[];
  units?: ({ kind: string; x: number; y: number; /** Na ochozu nebo na střeše. */ floor?: Floor; /** Místo v domě, kde stojí. */ spot?: number; /** Strana, úroveň, pluk, paluba a další, viz army.ts. */ } & SoldierNote)[];
}

export interface SaveFile {
  format: 'hradby-hra';
  version: 1;
  map: MapFile;
  tick: number;
  rng: number;
  stock: Record<string, number>;
  levels: number[];
  soils?: string[];
  roads?: string[];
  mosaics?: LaidMosaic[];
  quays?: number[];
  fields?: string[];
  worn?: number[];
  ashes?: ClutterKinds;
  clutter?: ClutterKinds;
  /** Vyříznutá schodiště: trojice x, y a výška paty. */
  stairs?: number[];
  fences?: ClutterKinds;
  soilRules?: Record<string, SoilRule>;
  wallRules?: Record<string, WallRule>;
  /** Jen co je proti souborům jiné. */
  unitRules?: UnitTuning;
  climate?: Climate;
  fire?: FireState;
  /** Vyšlapaný sníh: dvojice buňka a míra. */
  tracks?: [number, number][];
  structures: (Structure | null)[];
  bridges?: Viaduct[];
  trees: Tree[][];
  rocks: number[];
  sources: Source[];
  lakes?: Lake[];
  units: Unit[];
  /** Strany a životy; starší hry je nemají. */
  army?: ArmySave;
  nextUnit: number;
  water: { depth: string; px: string; py: string; initial: number; added: number; drained: number; moisture?: string; rained?: number; evaporated?: number; percolated?: number; fromSea?: number };
}

/** Stav mapy pro kroky Zpět a Znovu: všechno, co hráč umí změnit, a voda. */
export interface Mark {
  levels: Int8Array; soils: Uint8Array; roads: Uint8Array; inlay: Uint8Array; quays: Int8Array; fields: Uint8Array; rocks: Int32Array;
  mosaics: Mosaic[]; clutter: [number, string][]; fences: [number, string][]; stairFeet: [number, number][]; worn: [number, number][]; ashes: [number, string][];
  soilRules: Rules['soils']; wallRules: Rules['walls']; unitRules: Rules['units']; combat: Rules['combat']; soilIds: string[]; climate: Climate; fire: FireState | null;
  structures: (Structure | null)[]; viaducts: Viaduct[]; trees: Tree[][]; sources: Source[]; lakes: Lake[]; poured: number; units: Unit[]; army: ArmySave; paid: Record<string, number>;
  water: { depth: Float32Array; moisture: Float32Array; sums: number[] };
}
const SUMS = ['initial', 'added', 'drained', 'fromSea', 'rained', 'evaporated', 'percolated'] as const;

export class World {
  /**
   * Mapa je rozvinutý kus nepravidelné sítě (src/sit/osada.ts): kde síť nepokračuje a přes které body mřížky se nechodí úhlopříčně,
   * protože se v nich nepotkávají čtyři dílky. V obyčejné hře null.
   */
  net: { voids: Uint8Array; seams: ReadonlySet<number>; /** Strana ochozu za zdí pro každý čtverec × 8 + směr, 0 = neznámá. */ sides?: Int8Array } | null = null;
  readonly w: number;
  readonly h: number;
  /** Úrovně bodů mřížky, (w+1)×(h+1). */
  readonly levels: Int8Array;
  /** Povrch čtverců jako pořadí v rules.soils. */
  readonly soils: Uint8Array;
  soilIds: string[];
  /** Drobnosti: klíč je čtverec × SLOTS + místo. */
  readonly clutter = new Map<number, string>();
  /** Ploty: klíč je hrana podle edgeKey. */
  readonly fences = new Map<number, string>();
  /** Plodina na čtverci: pořadí v cropIds zvětšené o jedna, 0 = nic. */
  readonly fields: Uint8Array;
  readonly cropIds: string[];
  /** Vyříznutá schodiště podle čtverce, dopočítávají se z vybavení. */
  stairs: ReadonlyMap<number, Stair> = new Map();
  /** Jak hluboko schodiště vede; určí se při stavbě podle hladiny a ukládá se. */
  readonly stairFeet = new Map<number, number>();
  /** Kolikrát přes pole někdo prošel a co na shořelých polích rostlo; z toho se počítá zachráněná úroda. */
  readonly worn = new Map<number, number>();
  readonly ashes = new Map<number, string>();
  private climbSeen = '';
  private stairSeen = '';
  /** Cesta nebo dlažba čtverců: pořadí v rules.roads zvětšené o jedna, 0 = nic. */
  readonly roads: Uint8Array;
  readonly roadIds: string[];
  /** Vzory mozaik na mapě; první je výchozí. */
  readonly mosaics: Mosaic[] = [DEFAULT_MOSAIC];
  /** Který vzor na čtverci leží; platí jen tam, kde je mozaiková dlažba. */
  readonly inlay: Uint8Array;
  /** Úroveň nábřeží, nebo NO_QUAY. */
  readonly quays: Int8Array;
  /** Šikmé hrany nábřeží: 0, nebo číslo zakrytého rohu + 1. Neukládají se, plynou ze sousedních čtverců. */
  readonly bevels: Uint8Array;
  rules: Rules;
  climate: Climate;
  readonly structures: (Structure | null)[];
  readonly trees: Tree[][];
  readonly rocks: Int32Array;
  viaducts: Viaduct[] = [];
  /** Který most nad čtvercem vede: pořadí v seznamu zvětšené o jedna. */
  private readonly over: Uint16Array;
  sources: Source[] = [];
  lakes: Lake[] = [];
  /** Kolikrát hráč vodu napustil nebo vypustil; podle toho Zpět pozná, že má vrátit i ji. */
  private poured = 0;
  units: Unit[] = [];
  /** Strany, životy a držení budov, společné s křivou sítí. */
  readonly army = new Army<Unit>(worldField(this), () => this.rules);
  stock: Record<string, number> = {};
  readonly water: Water;
  /** Vyšlapaný sníh po buňkách vody: 0 = netknutý, 1 = udusaný až na zem. */
  readonly tracks: Float32Array;
  private trodden = false;
  readonly rng: Rng;
  tick = 0;
  events: GameEvent[] = [];
  /** Čítače změn, podle nich grafika pozná, co má překreslit. */
  /** Kudy čtvercem vede zeď (bity východ 1, jih 2, západ 4, sever 8): podél ní je terén kolmo uříznutý. */
  private readonly cuts: Uint8Array;
  /** Body mřížky, přes které vede šikmá hradba: 1 od severozápadu k jihovýchodu, 2 od severovýchodu k jihozápadu. */
  private readonly slants: Uint8Array;
  readonly rev = { terrain: 0, structures: 0, trees: 0, rocks: 0, sources: 0, soils: 0, roads: 0, clutter: 0, worn: 0, lakes: 0, fire: 0, units: 0 };
  /** Požár (fire.ts); vznikne, až když poprvé něco hoří. */
  fire: Fire | null = null;
  private nextUnit = 1;

  /** Vlastnosti postav ze souborů, bez úprav této mapy. */
  readonly baseUnits: Rules['units'];
  /** Pravidla boje ze souborů, bez úprav z editoru. */
  readonly baseCombat: Rules['combat'];
  constructor(readonly map: MapFile, rules: Rules, own: { soils?: Rules['soils'] | undefined; walls?: Rules['walls'] | undefined; units?: UnitTuning | undefined } = {}) {
    this.baseUnits = rules.units;
    this.baseCombat = rules.combat;
    this.rules = { ...rules, units: tune(rules.units, own.units ?? map.unitRules), combat: tuneCare(rules.combat, own.units ?? map.unitRules), soils: own.soils ?? map.soilRules ?? rules.soils, walls: own.walls ?? map.wallRules ?? rules.walls };
    this.w = map.width;
    this.h = map.height;
    const tiles = this.w * this.h;
    this.levels = new Int8Array((this.w + 1) * (this.h + 1));
    this.soilIds = Object.keys(this.rules.soils);
    this.soils = new Uint8Array(tiles);
    this.readSoils(map.soils);
    this.roadIds = Object.keys(this.rules.roads);
    this.roads = new Uint8Array(tiles);
    this.inlay = new Uint8Array(tiles);
    this.readRoads(map.roads, map.mosaics);
    this.quays = new Int8Array(tiles);
    this.bevels = new Uint8Array(tiles);
    this.readQuays(map.quays);
    this.cropIds = Object.keys(this.rules.clutter.crops);
    this.fields = new Uint8Array(tiles);
    this.readClutter(map);
    this.climate = climateOf(map.climate);
    this.cuts = new Uint8Array(tiles);
    this.slants = new Uint8Array((this.w + 1) * (this.h + 1));
    this.over = new Uint16Array(tiles);
    this.structures = new Array<Structure | null>(tiles).fill(null);
    this.trees = Array.from({ length: tiles }, () => []);
    this.rocks = new Int32Array(tiles);
    this.rng = new Rng(map.seed);
    this.water = new Water(this.w * SUB, this.h * SUB, rules.water.gravity, rules.water.friction);
    this.tracks = new Float32Array(this.water.nx * this.water.ny);
    for (const [id, r] of Object.entries(rules.resources)) this.stock[id] = r.start;

    for (let y = 0; y <= this.h; y++) {
      for (let x = 0; x <= this.w; x++) {
        const v = this.isOuterVertex(x, y) ? OUTER_LEVEL : decodeLevel(map.levels[y]?.[x] ?? '0');
        this.levels[y * (this.w + 1) + x] = v;
      }
    }
    for (const { x, y, ...rest } of map.structures ?? []) {
      const s = structure(rest, this.rules);
      if (rest.at) { this.structures[this.tile(x, y)] = s; continue; }
      for (const at of footprint(s.type, s.size, s.dir)) if (this.isLand(x + at[0], y + at[1])) this.structures[this.tile(x + at[0], y + at[1])] = { ...s, at };
    }
    this.setViaducts(map.bridges ?? []);
    this.joinHouses();
    orientInner(this, this.structures.keys());
    this.followGates();
    for (const f of map.forest ?? []) {
      for (let i = 0; i < f.count; i++) {
        const species = f.species[this.rng.int(f.species.length)]!;
        const size = f.size ? f.size[0] + this.rng.int(f.size[1] - f.size[0] + 1) : null;
        this.plantTree(this.tile(f.x, f.y), species, size, 'alive', { forest: f.dense, water: true });
      }
    }
    for (const t of map.trees ?? []) this.trees[this.tile(t.x, t.y)]!.push({ ...t.tree });
    for (const r of map.rocks ?? []) this.rocks[this.tile(r.x, r.y)] = r.amount;
    this.sources = (map.sources ?? []).map((s) => ({ ...s }));
    this.lakes = (map.lakes ?? []).map((s) => ({ ...s }));
    for (const u of map.units ?? []) {
      this.units.push({
        id: this.nextUnit++, kind: u.kind, x: u.x + 0.5, y: u.y + 0.5, heading: [0, 1], path: [], job: { type: 'idle' }, working: false,
        ...(u.floor ? { up: true } : {}), ...(u.floor === 2 ? { roof: true } : {}), ...(u.spot === undefined ? {} : { home: { tile: this.tile(u.x, u.y), spot: u.spot, until: 0, kept: true } }),
      });
      this.army.enlist(this.units.at(-1)!, u);
    }
    this.refreshBed(0, 0, this.w - 1, this.h - 1);
    this.dropLoose(0, 0, this.w - 1, this.h - 1);
    this.tidyStone(this.roads.keys());
    this.events.length = 0;
    this.pourMap();
    if (!map.waterDepth) this.pourLakes();
    this.water.initial = this.water.volume();
    this.water.drained = this.water.added = 0;
    this.tidyClutter();
    this.refreshStairs(false);
    for (const f of map.furnish ?? []) this.perform({ type: 'furnish', ...f });
    this.refreshStairs(false);
    this.setFire(map.fire ?? null);
    for (const f of map.fires ?? []) if (this.isLand(f.x, f.y)) this.kindle().ignite(this.tile(f.x, f.y));
  }

  /** Voda, se kterou mapa začíná. */
  private pourMap(): void {
    const { map } = this;
    for (const r of map.water ?? []) {
      for (let cy = r.y * SUB; cy < (r.y + r.h) * SUB; cy++) {
        for (let cx = r.x * SUB; cx < (r.x + r.w) * SUB; cx++) {
          const i = cy * this.water.nx + cx;
          if (!this.water.sea[i]) this.water.depth[i] = Math.max(0, r.level * LEVEL_H - this.water.bed[i]!);
        }
      }
    }
    if (map.waterDepth) {
      const depth = new Float32Array(unpackBytes(map.waterDepth));
      if (depth.length === this.water.depth.length) depth.forEach((v, i) => { if (!this.water.sea[i] && v > 0) this.water.depth[i] = v; });
    }
  }

  // ---------------------------------------------------------------- jezera

  private get basin(): Basin { const { water } = this; return { water, holds: false, inside: (i) => i >= 0 && i < water.n && this.isLand(Math.floor((i % water.nx) / SUB), Math.floor(i / water.nx / SUB)) }; }
  private tileOfCell(i: number): number { const { nx } = this.water; return this.tile(Math.floor((i % nx) / SUB), Math.floor(i / nx / SUB)); }
  /** Co by se zalilo z daného čtverce, nebo proč to nejde. */
  lakeAt(tile: number, level: number | null): (Pool & { tiles: number[] }) | string {
    const [x, y] = [tile % this.w, Math.floor(tile / this.w)];
    if (!this.isLand(x, y)) return 'Tohle místo zalévá moře.';
    const p = poolAt(this.basin, this.cellAt(x + 0.5, y + 0.5), level);
    return typeof p === 'string' ? p : { ...p, tiles: [...new Set(p.cells.map((i) => this.tileOfCell(i)))] };
  }
  private pourLakes(): void { for (const l of this.lakes) { const p = this.lakeAt(this.tile(l.x, l.y), l.level === TO_RIM ? null : l.level); if (typeof p === 'string') continue; pour(this.water, p); l.level = Math.round(p.level * 1000) / 1000; } }
  private forgetLakes(tiles: Iterable<number>): void { const gone = new Set(tiles); this.lakes = this.lakes.filter((l) => !gone.has(this.tile(l.x, l.y))); }

  /** Domům z ručně psaných a starších map přidělí čísla v pořadí, v jakém leží na mapě. */
  private joinHouses(): void {
    this.structures.forEach((s, t) => { if (s?.house?.unit === 0) joinHouse(this, t % this.w, Math.floor(t / this.w)); });
  }

  // ---------------------------------------------------------------- terén

  private readSoils(rows: string[] | undefined): void {
    const codes = this.soilIds.map((id) => this.rules.soils[id]!.code);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) this.soils[this.tile(x, y)] = Math.max(0, codes.indexOf(rows?.[y]?.[x] ?? ''));
    }
  }

  private readRoads(rows: string[] | undefined, mosaics: LaidMosaic[] | undefined): void {
    const codes = this.roadIds.map((id) => this.rules.roads[id]!.code);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.roads[this.tile(x, y)] = this.isLand(x, y) ? codes.indexOf(rows?.[y]?.[x] ?? '') + 1 : 0;
    this.mosaics.length = 1;
    this.inlay.fill(0);
    for (const m of mosaics ?? []) {
      const k = this.mosaicSlot(m.design);
      if (k > 0) for (const t of m.tiles) if (this.hasMosaic(t)) this.inlay[t] = k;
    }
  }

  private hasMosaic(t: number): boolean { const k = this.roads[t]; return !!k && this.rules.roads[this.roadIds[k - 1]!]!.look === 'mosaic'; }

  /** Místo pro vzor: stejný už na mapě je, jinak nové nebo uvolněné po vzoru, který nikde neleží. −1 = plno. */
  private mosaicSlot(design: Partial<Mosaic>): number {
    const m = mosaicOf(design);
    const same = this.mosaics.findIndex((o) => sameMosaic(o, m));
    if (same >= 0) return same;
    let k = this.mosaics.length;
    if (k >= MAX_MOSAICS) {
      const used = new Set(this.inlay.filter((_, t) => this.hasMosaic(t)));
      k = this.mosaics.findIndex((_, i) => i > 0 && !used.has(i));
      if (k < 0) return -1;
    }
    this.mosaics[k] = m;
    return k;
  }

  /** Vzory, které na mapě opravdu leží, se svými čtverci. */
  laidMosaics(): LaidMosaic[] {
    const tiles = new Map<number, number[]>();
    this.inlay.forEach((k, t) => { if (this.hasMosaic(t)) tiles.set(k, [...(tiles.get(k) ?? []), t]); });
    return [...tiles].sort(([a], [b]) => a - b).map(([k, list]) => ({ design: this.mosaics[k]!, tiles: list }));
  }

  private writeRoads(): string[] {
    return Array.from({ length: this.h }, (_, y) => Array.from({ length: this.w }, (_, x) => { const k = this.roads[this.tile(x, y)]!; return k === 0 ? '.' : this.rules.roads[this.roadIds[k - 1]!]!.code; }).join(''));
  }

  private writeSoils(): string[] {
    const rows: string[] = [];
    for (let y = 0; y < this.h; y++) {
      let r = '';
      for (let x = 0; x < this.w; x++) r += this.soilAt(this.tile(x, y)).code;
      rows.push(r);
    }
    return rows;
  }

  soilAt(tile: number): Rules['soils'][string] { return this.rules.soils[this.soilIds[this.soils[tile]!]!]!; }

  tile(x: number, y: number): number { return y * this.w + x; }

  /** Pevnina; krajní čtverce mapy jsou moře a stavět se na nich nedá. */
  isLand(x: number, y: number): boolean { return x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1 && (this.net === null || this.net.voids[y * this.w + x] === 0); }

  isOuterVertex(x: number, y: number): boolean { return x <= 0 || y <= 0 || x >= this.w || y >= this.h; }

  vertexHeight(x: number, y: number): number { return this.levels[y * (this.w + 1) + x]! * LEVEL_H; }

  /** Výška terénu v libovolném bodě. Každý čtverec je bilineární plocha mezi svými rohy, pod zdí může být kolmo uříznutá. */
  ground(x: number, y: number): number {
    if (this.stairs.size > 0) {
      const [tx, ty] = [Math.floor(x), Math.floor(y)];
      const s = this.stairs.get(ty * this.w + tx);
      const h = s ? stairHeight(s, x - tx, y - ty) : null;
      if (h !== null) return h;
    }
    return this.bareGround(x, y);
  }
  /** Výška terénu a dlažby bez vyříznutých schodišť. */
  bareGround(x: number, y: number): number {
    const tx = Math.min(this.w - 1, Math.max(0, Math.floor(x)));
    const ty = Math.min(this.h - 1, Math.max(0, Math.floor(y)));
    const fx = x - tx;
    const fy = y - ty;
    if (this.quays[ty * this.w + tx] !== NO_QUAY) return this.corners(tx, ty)[0];
    if (this.bevels[ty * this.w + tx] !== 0 && onBevel(this.bevels[ty * this.w + tx]!, fx, fy)) return bevelHeight(this, tx, ty);
    const m = this.cuts[ty * this.w + tx]!;
    if ((m & SLANTED) !== 0) return this.groundBeside(tx, ty, fx, fy, fx, fy);
    if (m === BESIDE) {
      const k = this.corners(tx, ty);
      return (k[0] * (1 - fx) + k[1] * fx) * (1 - fy) + (k[3] * (1 - fx) + k[2] * fx) * fy;
    }
    if (m !== 0) return this.groundPart(tx, ty, fx, fy, fx >= 0.5, fy >= 0.5);
    const a = this.vertexHeight(tx, ty) * (1 - fx) + this.vertexHeight(tx + 1, ty) * fx;
    const b = this.vertexHeight(tx, ty + 1) * (1 - fx) + this.vertexHeight(tx + 1, ty + 1) * fx;
    return a * (1 - fy) + b * fy;
  }

  isCut(x: number, y: number): boolean { return (this.cuts[this.tile(x, y)]! & (SLANTED | 15)) !== 0; }
  /** Vede čtvercem šikmá hradba? Pak terén neřeže po čtvrtinách, ale i podél úhlopříček. */
  isSlanted(x: number, y: number): boolean { return (this.cuts[this.tile(x, y)]! & SLANTED) !== 0; }
  /** Leží bod mřížky přímo pod šikmou hradbou? Jeho úroveň pak není vidět, z každé strany pokračuje terén od sousedních bodů. */
  isUnderWall(vx: number, vy: number): boolean { return this.slants[vy * (this.w + 1) + vx] !== 0; }

  /** Výška bodu pod šikmou hradbou z jedné strany: průměr dvou sousedních bodů, které na ní leží. Směry a, b jsou z DIRS. */
  private besideHeight(vx: number, vy: number, a: number, b: number): number {
    const at = (d: number): number => this.vertexHeight(vx + DIRS[(d + 8) % 8]![0], vy + DIRS[(d + 8) % 8]![1]);
    return (at(a) + at(b)) / 2;
  }

  /**
   * Terén ve čtverci se šikmou hradbou, jak pokračuje od místa (rx, ry) uvnitř čtverce. Ramena hradby dělí čtverec na výseče,
   * každá vidí jen své rohy a chybějící si doplní rovně, takže výškový rozdíl zůstane kolmo pod zdí.
   */
  groundBeside(tx: number, ty: number, fx: number, fy: number, rx: number, ry: number): number {
    const m = this.cuts[ty * this.w + tx]!;
    const W = this.w + 1;
    const raw = this.rawCorners(tx, ty);
    const slanted = CORNER_DIR.map((_, c) => this.slants[(ty + CORNER_AT[c]![1]) * W + tx + CORNER_AT[c]![0]] === (c % 2 === 0 ? 1 : 2));
    const arms: number[] = [];
    for (let d = 0; d < 8; d++) if (d % 2 === 0 ? (m & (1 << (d / 2))) !== 0 : slanted[CORNER_DIR.indexOf(d)]) arms.push(d);
    const at = ((Math.atan2(ry - 0.5, rx - 0.5) / (Math.PI / 4)) + 8) % 8;
    /** Roh c z té strany svého ramene, která leží po směru (1) nebo proti směru (−1) hodin. */
    const side = (c: number, s: 1 | -1): number => this.besideHeight(tx + CORNER_AT[c]![0], ty + CORNER_AT[c]![1], CORNER_DIR[c]! + s, CORNER_DIR[c]! + 3 * s);
    const mix = (k: readonly number[]): number => (k[0]! * (1 - fx) + k[1]! * fx) * (1 - fy) + (k[3]! * (1 - fx) + k[2]! * fx) * fy;
    if (arms.length === 1) {
      // Zeď, která ve čtverci končí: řez se k jejímu konci ztratí ve svahu.
      const c = CORNER_DIR.indexOf(arms[0]!);
      const [a, b] = [CORNER_AT[c]![0] === 1 ? fx : 1 - fx, CORNER_AT[c]![1] === 1 ? fy : 1 - fy];
      const t = Math.min(1, Math.max(0, 2 * Math.max(a, b) - 1));
      const k = [...raw];
      k[c] = raw[c]! + (side(c, (at - arms[0]! + 8) % 8 < 4 ? 1 : -1) - raw[c]!) * t;
      return mix(k);
    }
    let from = arms[arms.length - 1]!;
    for (const d of arms) if (d <= at) from = d;
    const span = Math.min(...arms.map((d) => (d - from + 8) % 8 || 8));
    const seen = CORNER_DIR.map((d, c): number | null => {
      const o = (d - from + 8) % 8;
      if (o === 0) return side(c, 1);
      return o < span ? raw[c]! : o === span ? side(c, -1) : null;
    });
    const k = seen.map((v, c) => {
      if (v !== null) return v;
      const [p, q, far] = [seen[(c + 3) % 4]!, seen[(c + 1) % 4]!, seen[(c + 2) % 4]!];
      // Přes rovné rameno pokračuje terén vodorovně, stejně jako v sousedním čtverci s rovnou hradbou.
      if (p !== null && arms.includes(EDGE_DIR[(c + 3) % 4]!)) return p;
      if (q !== null && arms.includes(EDGE_DIR[c]!)) return q;
      return p !== null && q !== null ? (far !== null ? p + q - far : (p + q) / 2) : p ?? q ?? far!;
    });
    return mix(k);
  }

  /**
   * Terén uvnitř čtverce se zdí, z pohledu zadané čtvrtiny. Rohy za zdí čtvrtina „nevidí“ a nahradí je svými,
   * takže na každé straně zdi pokračuje terén rovně a výškový rozdíl zůstane kolmo pod ní.
   */
  groundPart(tx: number, ty: number, fx: number, fy: number, east: boolean, south: boolean): number {
    const m = this.cuts[ty * this.w + tx]!;
    const k = this.corners(tx, ty); // SZ, SV, JV, JZ
    const own = south ? (east ? k[2] : k[3]) : east ? k[1] : k[0];
    const h = south ? (east ? k[3] : k[2]) : east ? k[0] : k[1];
    const v = south ? (east ? k[1] : k[0]) : east ? k[2] : k[3];
    const o = south ? (east ? k[0] : k[1]) : east ? k[3] : k[2];
    const wallH = (m & (south ? 2 : 8)) !== 0; // mezi vlastním a vodorovným sousedem
    const wallV = (m & (east ? 1 : 4)) !== 0; // mezi vlastním a svislým sousedem
    const farH = (m & (east ? 4 : 1)) !== 0;
    const farV = (m & (south ? 8 : 2)) !== 0;
    const hh = wallH ? own : h;
    const vv = wallV ? own : v;
    const oo = (!wallH && !farH) || (!wallV && !farV) ? o : !wallH ? h : !wallV ? v : own;
    const a = east ? 1 - fx : fx;
    const b = south ? 1 - fy : fy;
    const mix = (q: number, r: number, s: number): number => (own * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b;
    // Zeď, která ve čtverci končí: řez se od hrany ke středu postupně ztratí ve svahu.
    const t = m === 1 ? fx * 2 - 1 : m === 4 ? 1 - fx * 2 : m === 2 ? fy * 2 - 1 : m === 8 ? 1 - fy * 2 : 1;
    if (t >= 1) return mix(hh, vv, oo);
    const plain = mix(h, v, o);
    return t <= 0 ? plain : plain + (mix(hh, vv, oo) - plain) * t;
  }

  /** Rohy čtverce SZ, SV, JV, JZ. Roh, přes který vede šikmá hradba, platí z té její strany, na které čtverec leží. */
  corners(x: number, y: number): [number, number, number, number] {
    const k = this.rawCorners(x, y);
    const quay = this.quays[this.tile(x, y)]!;
    if (quay !== NO_QUAY) { const h = Math.max(quay * LEVEL_H, ...k); return [h, h, h, h]; }
    if (this.cuts[this.tile(x, y)] !== BESIDE) return k;
    for (let c = 0; c < 4; c++) {
      const [vx, vy] = [x + CORNER_AT[c]![0], y + CORNER_AT[c]![1]];
      // Z rohu míří k tomuhle čtverci opačný směr; jeho dva sousední body leží po stranách téhož čtverce.
      if (this.isUnderWall(vx, vy)) k[c] = this.besideHeight(vx, vy, CORNER_DIR[c]! + 3, CORNER_DIR[c]! + 5);
    }
    return k;
  }

  /** Nejnižší místo čtverce, kam až musí sahat zdivo. */
  lowest(x: number, y: number): number {
    const k = this.rawCorners(x, y);
    if (this.isSlanted(x, y)) for (let c = 0; c < 4; c++) {
      const [vx, vy] = [x + CORNER_AT[c]![0], y + CORNER_AT[c]![1]];
      if (this.isUnderWall(vx, vy)) k.push(this.besideHeight(vx, vy, CORNER_DIR[c]! + 1, CORNER_DIR[c]! + 3), this.besideHeight(vx, vy, CORNER_DIR[c]! - 1, CORNER_DIR[c]! - 3));
    }
    return Math.min(...k);
  }

  /** Úrovně rohů čtverce v terénu, i pod nábřežím. */
  rawLevels(t: number): number[] { const [x, y] = [t % this.w, Math.floor(t / this.w)]; return CORNER_AT.map(([i, j]) => this.levels[(y + j) * (this.w + 1) + x + i]!); }

  private rawCorners(x: number, y: number): [number, number, number, number] {
    return [this.vertexHeight(x, y), this.vertexHeight(x + 1, y), this.vertexHeight(x + 1, y + 1), this.vertexHeight(x, y + 1)];
  }

  /** Výška podezdívky: nejvyšší roh čtverce. */
  baseHeight(x: number, y: number): number { return Math.max(...this.corners(x, y)); }

  // ---------------------------------------------------------------- stavby

  structureAt(x: number, y: number): Structure | null {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.structures[this.tile(x, y)]!;
  }

  /** Most přes údolí, který nad čtvercem vede. Stavba na tomhle čtverci pak stojí na něm, ne na zemi. */
  viaductAt(x: number, y: number): Viaduct | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const k = this.over[y * this.w + x]!;
    return k === 0 ? null : this.viaducts[k - 1]!;
  }

  spanRule(v: Viaduct): Rules['spans'][string] { return this.rules.spans[v.kind]!; }

  /** Starší hry neznaly patra a věže a velký most v nich byl široký jen dva dílky. */
  private upgradeSpan(old: Viaduct): Viaduct | null {
    const rule = this.rules.spans[old.kind];
    if (!rule || !(old.len > 0)) return null;
    let v: Viaduct = { ...old, towers: (old.towers ?? []).map((t) => ({ ...t })) };
    if (old.tiers === undefined && rule.tiles === 3) {
      const row = (r: number): number[] => Array.from({ length: v.len }, (_, i) => (v.dir === 0 ? this.tile(v.x + i, v.y + r) : this.tile(v.x + r, v.y + i)));
      const free = (r: number): boolean => row(r).every((t) => this.isLand(t % this.w, Math.floor(t / this.w)) && !this.structures[t]);
      // Hradba po první řadě zůstane na místě a most se posune tak, aby vedla jeho středem.
      const back = free(-1) && (row(0).some((t) => this.structures[t]) || !free(2));
      const lanes = [row(0), row(1)];
      if (!back && !free(2)) { for (const t of lanes.flat()) this.structures[t] = null; return null; }
      if (back) v = v.dir === 0 ? { ...v, y: v.y - 1 } : { ...v, x: v.x - 1 };
      const [middle, side] = back ? [lanes[0]!, lanes[1]!] : [lanes[1]!, lanes[0]!];
      side.forEach((t, i) => { this.structures[middle[i]!] ??= this.structures[t]!; this.structures[t] = null; });
    }
    if (!spanTiles(rule, v).every(([x, y]) => this.isLand(x, y))) return null;
    if (old.tiers === undefined) {
      v.tiers = tiersOf(this, rule, v);
      if (tierHalf(rule, v, 0) < 0.3) for (const [x, y] of spanTiles(rule, v)) { const s = this.structureAt(x, y); if (s) s.thick = Math.min(1, s.thick); }
    }
    return v;
  }

  private setViaducts(list: Viaduct[]): void {
    this.viaducts = list.map((v) => this.upgradeSpan(v)).filter((v) => v !== null);
    this.over.fill(0);
    this.viaducts.forEach((v, i) => { for (const [x, y] of spanTiles(this.spanRule(v), v)) this.over[this.tile(x, y)] = i + 1; });
  }

  private refreshSpan(v: Viaduct): void {
    const t = spanTiles(this.spanRule(v), v);
    const [x1, y1] = t[t.length - 1]!;
    this.refreshBed(v.x - 2, v.y - 2, x1 + 2, y1 + 2);
    this.rev.structures++;
  }

  /** Dá se stát v horním patře čtverce: na ochozu, ve věži, nebo na mostě, který tu není zvednutý ani obsazený hradbou? */
  hasUp(x: number, y: number): boolean {
    const s = this.structureAt(x, y);
    if (s?.type === 'house') return passages(this).inside.has(this.tile(x, y));
    if (s) return hasWalk(s);
    const v = this.viaductAt(x, y);
    if (!v || !isDeck(this.spanRule(v), v, x, y)) return false;
    // Věž zabere celou šířku, projde se jen středem. Zavřená brána se hlídá až při kroku do ní.
    // Krajním dílkem se do ní vejde jen z hradby, která k ní vede z břehu.
    return towerAt(v, x, y) ? isMiddle(this.spanRule(v), v, x, y) || DIRS.some(([dx, dy], d) => bankDoor(this, x + dx, y + dy, (d + 4) % 8)) : sliceOf(v, x, y) !== v.draw || v.open;
  }

  /** Volná mostovka, kterou nezalila voda ani nezahradila brána věže. */
  private deckWalkable(x: number, y: number, wade: number): boolean {
    const v = this.structureAt(x, y) ? null : this.viaductAt(x, y);
    return v !== null && this.hasUp(x, y) && (!towerAt(v, x, y) || (towerAt(v, x, y)!.open && isMiddle(this.spanRule(v), v, x, y))) && this.ground(x + 0.5, y + 0.5) + this.depthAt(x + 0.5, y + 0.5) <= deckMiddle(v, x, y) + wade;
  }

  /** Vede ze čtverce věže ve směru d mostovka, na kterou se dá vyjít? */
  doorToDeck(x: number, y: number, d: number): boolean {
    const [dx, dy] = DIRS[d]!;
    const v = this.viaductAt(x + dx, y + dy);
    return v !== null && !this.structureAt(x + dx, y + dy) && landing(this, v, x + dx, y + dy, (d + 4) % 8);
  }

  passableBelow(x: number, y: number): boolean {
    const v = this.viaductAt(x, y);
    return v === null || clearBelow(this, this.spanRule(v), v, x, y);
  }

  /** Na které z osmi sousedů hradba, věž či brána navazuje. */
  wallLinks(x: number, y: number): boolean[] { return links(this, x, y); }

  /** Přepočítá zářezy v terénu a dno vody pro čtverce v zadaném rozsahu. */
  private refreshBed(x0: number, y0: number, x1: number, y1: number): void {
    const W = this.w + 1;
    /** Vede ze čtverce hradba šikmo ve směru d po zemi? */
    const slants = (x: number, y: number, d: number): boolean => this.isLand(x, y) && isFort(this.structureAt(x, y)) && isFort(this.structureAt(x + DIRS[d]![0], y + DIRS[d]![1])) && !this.viaductAt(x, y) && links(this, x, y)[d]!;
    for (let y = Math.max(1, y0 - 1); y <= Math.min(this.h - 1, y1 + 2); y++) for (let x = Math.max(1, x0 - 1); x <= Math.min(this.w - 1, x1 + 2); x++) {
      const now = slants(x - 1, y - 1, 1) ? 1 : slants(x, y - 1, 3) ? 2 : 0;
      if (this.slants[y * W + x] === now) continue;
      this.slants[y * W + x] = now;
      this.rev.terrain++;
    }
    for (let y = Math.max(1, y0 - 1); y <= Math.min(this.h - 2, y1 + 1); y++) {
      for (let x = Math.max(1, x0 - 1); x <= Math.min(this.w - 2, x1 + 1); x++) {
        const t = this.tile(x, y);
        const s = this.structures[t]!;
        let m = 0;
        // Hradba na mostě terén neřeže a břehová hradba ho neřeže směrem k mostu.
        if (isFort(s) && !this.viaductAt(x, y)) links(this, x, y).forEach((on, d) => { if (on && d % 2 === 0 && !this.viaductAt(x + DIRS[d]![0], y + DIRS[d]![1])) m |= 1 << (d / 2); });
        const under = CORNER_AT.map(([i, j]) => this.slants[(y + j) * W + x + i]!);
        if (under.some((v, c) => v === (c % 2 === 0 ? 1 : 2))) m |= SLANTED; else if (under.some((v) => v !== 0)) m = BESIDE;
        // Nábřeží je rovné, pod zdí na něm není co řezat.
        if (this.quays[t] !== NO_QUAY) m = 0;
        if (this.cuts[t] === m) continue;
        this.cuts[t] = m;
        const k = this.corners(x, y);
        if (Math.max(...k) > Math.min(...k)) this.rev.terrain++;
      }
    }
    // Šikmá hrana závisí na sousedech, takže se může změnit i kousek za oblastí.
    const bent: number[] = [];
    for (let y = Math.max(1, y0 - 1); y <= Math.min(this.h - 2, y1 + 1); y++) for (let x = Math.max(1, x0 - 1); x <= Math.min(this.w - 2, x1 + 1); x++) {
      const t = this.tile(x, y);
      const now = bevelAt(this, x, y);
      if (this.bevels[t] === now) continue;
      this.bevels[t] = now;
      this.rev.terrain++;
      if (x < x0 || x > x1 || y < y0 || y > y1) bent.push(t);
    }
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++) this.refreshTileBed(x, y);
    }
    for (const t of bent) this.refreshTileBed(t % this.w, Math.floor(t / this.w));
  }

  private refreshTileBed(x: number, y: number): void {
    const mid = (SUB - 1) / 2;
    const soil = this.soilAt(this.tile(x, y));
    const top = new Float64Array(SUB * SUB);
    const ground = (cx: number, cy: number): number => this.ground(x + (cx + 0.5) * DX, y + (cy + 0.5) * DX);
    for (let cy = 0; cy < SUB; cy++) for (let cx = 0; cx < SUB; cx++) top[cy * SUB + cx] = ground(cx, cy);
    const raise = (cx: number, cy: number, z: number): void => {
      if (cx < 0 || cy < 0 || cx >= SUB || cy >= SUB) return;
      const i = cy * SUB + cx;
      if (z > top[i]!) top[i] = z;
    };
    const span = this.viaductAt(x, y);
    const s = span ? null : this.structureAt(x, y);
    let pipe = 0;
    let leak = mid * SUB + mid;
    if (span) {
      for (const p of allPiers(this.spanRule(span), span)) {
        for (let cy = 0; cy < SUB; cy++) for (let cx = 0; cx < SUB; cx++) {
          const [px, py] = [x + (cx + 0.5) * DX, y + (cy + 0.5) * DX];
          if (Math.abs(sliceOf(span, px, py) - p.c) > p.half + 1e-9) continue;
          // Nižší patra jsou širší, proto je pilíř u kraje mostu nižší.
          const rule = this.spanRule(span);
          const o = Math.abs(laneOf(span, px, py) - rule.tiles / 2);
          for (let i = 0; i < span.tiers; i++) if (o <= pierHalf(rule, span, p, i) + 0.05) { raise(cx, cy, deckOf(span, px, py) - i * TIER_H); break; }
        }
      }
      // Hradba z břehu pokračuje až k věži, která na širokém mostě stojí za krajním dílkem.
      if (towerAt(span, x, y)) SIDES.forEach(([dx, dy], i) => {
        const d = (i * 2 + 4) % 8;
        if (!this.isLand(x + dx, y + dy) || !bankTower(this, x + dx, y + dy, d)) return;
        const a = arm(this, x + dx, y + dy, d)!;
        const z = crest(this, x + dx, y + dy, d, 0.5) + a.height;
        for (let k = 0; k < Math.ceil(towerGap(this, span, d) * SUB - 0.1); k++) for (let q = -a.rows; q <= a.rows; q++) raise(mid + dx * (mid - k) + q * Math.abs(dy), mid + dy * (mid - k) + q * Math.abs(dx), z);
      });
    }
    if (s?.type === 'house') {
      const z = unitBase(this, x, y) + (s.ruined ? ruinTop(this.rules, s.house!) : cutAt(this, x, y, 0) ? 0 : houseHeight(this, s));
      const part = (c: number): number => (c === 0 ? -1 : c === SUB - 1 ? 1 : 0);
      for (let cy = 0; cy < SUB; cy++) for (let cx = 0; cx < SUB; cx++) if (houseCovers(this, x, y, part(cx), part(cy), 0)) raise(cx, cy, z);
      // Dům přilepený k hradbě vyplní i mezeru před ní a hradba, která do domu naráží, ji přemostí.
      const lean = leanOf(this, unitTiles(this, x, y));
      const exits = exitsOf(this, x, y);
      SIDES.forEach(([dx, dy], i) => {
        const [ex, ey] = [mid + dx * mid, mid + dy * mid];
        // Plošina mezi hradem a ochozem je plná až na zem.
        const out = exits.find((e) => e.d === i && e.beside);
        if (out) for (let k = -mid; k <= mid; k++) if (houseCovers(this, x, y, dx !== 0 ? 0 : part(mid + k), dy !== 0 ? 0 : part(mid + k), 0)) raise(ex + k * Math.abs(dy), ey + k * Math.abs(dx), out.h);
        if (lean?.d === i) for (let k = -mid; k <= mid; k++) if (houseCovers(this, x, y, dx !== 0 ? 0 : part(mid + k), dy !== 0 ? 0 : part(mid + k), 0)) raise(ex + k * Math.abs(dy), ey + k * Math.abs(dx), z);
        if (!s.ruined && this.isLand(x + dx, y + dy) && wallMeetsHouse(this, x + dx, y + dy, (i * 2 + 4) % 8)) {
          const a = arm(this, x + dx, y + dy, (i * 2 + 4) % 8)!;
          for (let k = -a.rows; k <= a.rows; k++) raise(ex + k * Math.abs(dy), ey + k * Math.abs(dx), crest(this, x + dx, y + dy, (i * 2 + 4) % 8, 0.5) + a.height);
        }
      });
    } else if (isFort(s)) {
      // Zeď zabírá řadu buněk (široká tři) od středu k sousedovi. Šikmá řada se dotýká rohy a voda přes roh
      // neteče, proto těsní stejně dobře jako rovná.
      const on = links(this, x, y);
      DIRS.forEach(([dx, dy], d) => {
        const a = arm(this, x, y, d, on[d]!);
        if (!a) return;
        for (let k = 0; k <= mid; k++) {
          const z = crest(this, x, y, d, k * DX) + a.height;
          const cx = mid + dx * k;
          const cy = mid + dy * k;
          raise(cx, cy, z);
          if (a.rows === 0) continue;
          if (dx !== 0 && dy !== 0) { raise(cx + dx, cy, z); raise(cx, cy + dy, z); } else { raise(cx + dy, cy + dx, z); raise(cx - dy, cy - dx, z); }
        }
      });
      if (s.type === 'wall') SIDES.forEach(([dx, dy], i) => {
        const h = this.isLand(x + dx, y + dy) ? this.structureAt(x + dx, y + dy) : null;
        if (h?.type !== 'house') return;
        const out = exitsOf(this, x + dx, y + dy).find((e) => e.beside && e.d === (i + 2) % 4);
        if (!out && leanOf(this, unitTiles(this, x + dx, y + dy))?.d !== (i + 2) % 4) return;
        const part = (c: number): number => (c === 0 ? -1 : c === SUB - 1 ? 1 : 0);
        const z = out?.h ?? unitBase(this, x + dx, y + dy) + houseHeight(this, h);
        for (let k = -mid; k <= mid; k++) if (houseCovers(this, x + dx, y + dy, dx !== 0 ? 0 : part(mid + k), dy !== 0 ? 0 : part(mid + k), 0)) for (let v = s.thick === 2 ? 2 : 1; v <= mid; v++) raise(mid + dx * v + k * Math.abs(dy), mid + dy * v + k * Math.abs(dx), z);
      });
      if (s.type === 'wall') {
        const z = crestMiddle(this, x, y) + riseOf(this.rules.walls[s.kind]!, s.high);
        const r = s.thick === 2 ? 1 : 0;
        for (let cy = mid - r; cy <= mid + r; cy++) for (let cx = mid - r; cx <= mid + r; cx++) raise(cx, cy, z);
        if (s.culvert) {
          // Propustek vede napříč zdí; u ostatních tvarů otevře její střed.
          const across = on[2] || on[6] ? 0 : 1; // zeď od severu na jih má propustek vodorovně
          for (let k = -r; k <= r; k++) {
            const cx = mid + (across === 0 ? k : 0);
            const cy = mid + (across === 0 ? 0 : k);
            const px = x + (cx + 0.5) * DX;
            const py = y + (cy + 0.5) * DX;
            top[cy * SUB + cx] = Math.min(this.ground(px - 0.01, py - 0.01), this.ground(px + 0.01, py + 0.01), ...(this.isSlanted(x, y) ? [this.ground(px - 0.01, py + 0.01), this.ground(px + 0.01, py - 0.01)] : []));
          }
          pipe = flowOf(this.rules.walls[s.kind]!, 'culvertFlow');
        }
      } else if (isWaterGate(s)) {
        // Dva pilíře a mezi nimi vrata vysoká jako zeď. Zavřená netěsní, přes horní hranu voda přeteče.
        const z = waterGateTop(this, x, y);
        // Vzdálenost středu čtverce od středu vrat a řady buněk, které vrata zaberou; hned za nimi stojí pilíř.
        const off = (s.at[0] + s.at[1] - (s.size === WIDE_WATER_GATE ? 0.5 : 0)) * SUB;
        const reach = s.size === WATER_GATE ? 1 : s.size === WIDE_WATER_GATE ? 3.5 : 4;
        // Prosakuje uprostřed, kde se křídla stýkají; vrata přes sudý počet buněk hned vedle středu.
        const gap = (s.size === WIDE_WATER_GATE ? -0.5 : 0) - off;
        const seep = s.open ? 0 : flowOf(this.rules.walls[s.kind]!, 'gateLeak');
        if (Math.abs(gap) <= mid) leak = s.dir === 0 ? mid * SUB + mid + gap : (mid + gap) * SUB + mid;
        for (let u = -mid; u <= mid; u++) {
          for (let v = -mid; v <= mid; v++) {
            const cx = mid + (s.dir === 0 ? u : v);
            const cy = mid + (s.dir === 0 ? v : u);
            const o = Math.abs(off + u);
            if (o > reach) { if (o <= reach + 1 && Math.abs(v) <= 1) raise(cx, cy, z); continue; }
            const [px, py] = [x + (cx + 0.5) * DX, y + (cy + 0.5) * DX];
            const floor = v === 0 ? Math.min(this.ground(px - 0.01, py - 0.01), this.ground(px + 0.01, py + 0.01)) : ground(cx, cy);
            top[cy * SUB + cx] = v === 0 && !s.open && (u !== gap || seep === 0) ? z : floor;
          }
        }
        if (Math.abs(gap) <= mid) pipe = seep;
      } else if (isPassage(s)) {
        const size = gateSize(this.rules.walls[s.kind]!, s);
        const z = crestMiddle(this, x, y) + size.top;
        const deep = s.size > 0 ? 2 : s.thick === 2 ? 1 : 0;
        const free = s.open ? (s.size > 0 ? 1 : 0) : -1;
        for (let u = -mid; u <= mid; u++) {
          for (let v = -deep; v <= deep; v++) {
            const cx = mid + (s.dir === 0 ? u : v);
            const cy = mid + (s.dir === 0 ? v : u);
            if (Math.abs(u) <= free) top[cy * SUB + cx] = ground(cx, cy);
            else if (s.size > 0 || Math.abs(u) <= 1) raise(cx, cy, z);
          }
        }
      } else if (s.type === 'tower' && s.size === 2) {
        const z = towerTop(this, x, y);
        const round = isRound(this.rules.walls[s.kind]!, s);
        const corner = (cx: number, cy: number): boolean => cx === (s.at[0] === 0 ? 1 : SUB - 2) && cy === (s.at[1] === 0 ? 1 : SUB - 2);
        for (let cy = 0; cy < SUB; cy++) {
          for (let cx = 0; cx < SUB; cx++) if (!(round && corner(cx, cy)) && (s.at[0] === 0 ? cx > 0 : cx < SUB - 1) && (s.at[1] === 0 ? cy > 0 : cy < SUB - 1)) raise(cx, cy, z);
        }
      } else {
        // Kulaté věži rohové buňky nepatří.
        const z = towerTop(this, x, y);
        const round = isRound(this.rules.walls[s.kind]!, s);
        for (let cy = -1; cy <= 1; cy++) for (let cx = -1; cx <= 1; cx++) if (!round || cx === 0 || cy === 0) raise(mid + cx, mid + cy, z);
      }
    }
    // Široká šikmá zeď mezi dvěma sousedy přesahuje do rohové buňky tohoto čtverce.
    for (const [sx, sy, d] of [[1, 1, 3], [-1, 1, 1], [1, -1, 5], [-1, -1, 7]] as const) {
      if (!this.structureAt(x + sx, y) || !this.structureAt(x, y + sy) || this.viaductAt(x + sx, y) || this.viaductAt(x, y + sy)) continue;
      const a = arm(this, x + sx, y, d);
      const b = arm(this, x, y + sy, (d + 4) % 8);
      const rows = Math.max(a?.rows ?? 0, b?.rows ?? 0);
      if (rows > 0) raise(sx > 0 ? SUB - 1 : 0, sy > 0 ? SUB - 1 : 0, crest(this, x + sx, y, d, 0.5) + Math.max(a?.height ?? 0, b?.height ?? 0));
    }
    for (let cy = 0; cy < SUB; cy++) {
      for (let cx = 0; cx < SUB; cx++) {
        const z = top[cy * SUB + cx]!;
        const i = (y * SUB + cy) * this.water.nx + x * SUB + cx;
        this.water.setBed(i, z, !this.isLand(x, y) && z < SEA_LEVEL);
        this.water.setPipe(i, cy * SUB + cx === leak ? pipe : 0);
        const covered = z > ground(cx, cy) || isQuay(this, x, y) || onBevel(this.bevels[this.tile(x, y)]!, (cx + 0.5) * DX, (cy + 0.5) * DX); // střecha ani zeď vodu nevsákne
        this.water.soak[i] = covered ? 0 : soil.soak;
        this.water.capacity[i] = soil.capacity;
        this.water.deep[i] = soil.deep;
      }
    }
  }

  /** Hlavní čtverec a všechny čtverce stavby, do které patří čtverec t. */
  private group(t: number): number[] {
    const s = this.structures[t];
    if (!s) return [];
    const ax = (t % this.w) - s.at[0];
    const ay = Math.floor(t / this.w) - s.at[1];
    return footprint(s.type, s.size, s.dir).filter(([ox, oy]) => {
      const o = this.structureAt(ax + ox, ay + oy);
      return o?.type === s.type && o.at[0] === ox && o.at[1] === oy;
    }).map(([ox, oy]) => this.tile(ax + ox, ay + oy));
  }

  /**
   * Materiál hradby, na kterou věž nebo brána navazuje; null, když u ní žádná není.
   * Stýká-li se víc materiálů, zůstává ten dosavadní.
   */
  wallKindAt(t: number): string | null {
    let found: string | null = null;
    for (const p of this.group(t)) {
      const x = p % this.w;
      const y = Math.floor(p / this.w);
      const on = links(this, x, y);
      for (const [d, [dx, dy]] of DIRS.entries()) {
        const o = on[d] ? this.structureAt(x + dx, y + dy) : null;
        if (o?.type !== 'wall') continue;
        if (o.kind === this.structures[t]!.kind) return o.kind;
        found ??= o.kind;
      }
    }
    return found;
  }

  /** Ochoz a střílny zmizí, když k novému tvaru nebo materiálu hradby nepatří. */
  private trimWall(s: Structure): void {
    if (s.type !== 'wall' || (!s.gallery && !s.loops && !s.crenel)) return;
    const keep = wallExtras(this.rules.walls[s.kind]!, s);
    for (const key of ['gallery', 'inner', 'loops', 'crenel'] as const) delete s[key];
    Object.assign(s, keep);
  }
  /** Kolik stojí dozdít hotovou hradbu, aby její vršek dosáhl na novou zarovnanou výšku. */
  private raiseCost(t: number, level: number | undefined): [string, number][] {
    const s = this.structures[t]!;
    const [x, y] = [t % this.w, Math.floor(t / this.w)];
    const more = raiseOf(this, x, y, level) - raiseOf(this, x, y, s.level);
    return more <= 0 ? [] : Object.entries(this.rules.walls[s.kind]!.cost).map(([r, n]): [string, number] => [r, Math.ceil(n * (s.thick + 1) * more)]);
  }
  private setKind(t: number, kind: string): void {
    const tiles = this.group(t);
    for (const p of tiles) this.structures[p]!.kind = kind;
    for (const p of tiles) { const x = p % this.w; const y = Math.floor(p / this.w); this.refreshBed(x - 2, y - 2, x + 2, y + 2); }
    this.rev.structures++;
  }

  /** Po změně hradby přizpůsobí sousední věže a brány, které mají materiál přebírat. */
  private followWalls(x: number, y: number): void {
    for (let j = y - 1; j <= y + 1; j++) {
      for (let i = x - 1; i <= x + 1; i++) {
        const s = this.structureAt(i, j);
        if (s?.type === 'gate') this.followWalk(s, i, j);
        if (!s?.auto || s.ruined) continue;
        const kind = this.wallKindAt(this.tile(i, j));
        if (kind && kind !== s.kind) this.setKind(this.tile(i, j), kind);
      }
    }
  }

  /** Dřevěný ochoz tenké hradby pokračuje i přes její vrátka a po krajích vodní brány; u velkých bran se srovná i výška vzdálenější věže. */
  private followWalk(s: Structure, x: number, y: number): void {
    const gallery = galleryAcross(this, x, y);
    if (gallery === null) return;
    const tiles = footprint('gate', s.size, s.dir).map(([ox, oy]) => this.tile(x - s.at[0] + ox, y - s.at[1] + oy));
    for (const t of tiles) {
      const o = this.structures[t];
      if (o?.type !== 'gate') continue;
      if (gallery) o.gallery = true; else delete o.gallery;
    }
    for (const t of tiles) this.changedStructure(t % this.w, Math.floor(t / this.w));
  }
  /** Starší mapy a hry o ochozu na vrátkách nevědí. */
  private followGates(): void {
    this.structures.forEach((s, t) => {
      if (s?.type !== 'gate' || s.at[0] !== 0 || s.at[1] !== 0 || !galleryAcross(this, t % this.w, Math.floor(t / this.w))) return;
      for (const [ox, oy] of footprint('gate', s.size, s.dir)) { const o = this.structureAt((t % this.w) + ox, Math.floor(t / this.w) + oy); if (o?.type === 'gate') o.gallery = true; }
    });
  }

  /** Stojí někdo na lávce vodní brány, do které čtverec patří? */
  private walkwayTaken(t: number): boolean {
    const tiles = this.group(t).filter((p) => { const s = this.structures[p]!; return isWaterGate(s) && isPassage(s) && s.walkway; });
    return this.units.some((u) => u.up === true && tiles.includes(this.tile(Math.floor(u.x), Math.floor(u.y))));
  }

  /** Kolik se od začátku zaplatilo za stavby; krok zpět podle toho suroviny vrátí. */
  private paid: Record<string, number> = {};
  private pay(cost: [string, number][], free: boolean, tile: number): boolean {
    if (free) return true;
    if (cost.some(([r, n]) => (this.stock[r] ?? 0) < n)) {
      this.events.push({ tile, text: 'Na tuhle stavbu chybí suroviny.' });
      return false;
    }
    for (const [r, n] of cost) { this.stock[r]! -= n; this.paid[r] = (this.paid[r] ?? 0) + n; }
    return true;
  }

  /** Přepočítá dno pod celými domy, kterých se změna na čtverci dotkla. */
  private refreshHouses(tiles: [number, number][]): void {
    if (tiles.length === 0) return;
    const xs = tiles.map(([x]) => x);
    const ys = tiles.map(([, y]) => y);
    this.rev.structures++;
    this.refreshAround(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1);
    this.dropLoose(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1);
  }

  /** Postaví přízemí, nebo přidá podlaží na dům, který tu už stojí. */
  private buildHouse(t: number, spec: BuildSpec, ruined: boolean, free: boolean): boolean {
    const x = t % this.w;
    const y = Math.floor(t / this.w);
    const problem = this.houseProblem(t, spec, ruined);
    if (problem !== null) { this.events.push({ tile: t, text: problem }); return true; }
    const wish = houseTile({ ...(spec.style === undefined ? {} : { style: spec.style }), ...(spec.material === undefined ? {} : { floors: [spec.material] }), ...(spec.big ? { big: true } : {}), ...(spec.plaster ? { plaster: spec.plaster } : {}), ...(spec.quoins === undefined ? {} : { quoins: spec.quoins }), ...(spec.tall === undefined ? {} : { tall: spec.tall }), ...(spec.craft === undefined ? {} : { craft: spec.craft }), ...(spec.roofing === undefined ? {} : { roofing: spec.roofing }), ...(spec.details === undefined ? {} : { details: spec.details }) }, this.rules);
    const old = this.structures[t];
    const higher = old?.type === 'house' && !old.ruined && !ruined;
    if (!this.pay(floorCost(this.rules, wish.floors[0]!, higher ? 1 : wish.floors.length), free, t)) return false;
    if (higher) old.house!.floors.push(wish.floors[0]!);
    else {
      if (old) this.removeStructure(t);
      if (this.trees[t]!.length > 0 && !this.viaductAt(x, y)) { this.trees[t] = []; this.rev.trees++; }
      this.structures[t] = { ...structure({ type: 'house', ruined }, this.rules), house: wish };
      joinHouse(this, x, y);
    }
    this.refreshHouses(unitTiles(this, x, y));
    return true;
  }

  /** Proč tu dům nebo další podlaží postavit nejde; null = jde to. */
  houseProblem(t: number, spec: BuildSpec, ruined = false): string | null {
    const x = t % this.w;
    const y = Math.floor(t / this.w);
    if (!this.isLand(x, y)) return 'Do moře se nestaví.';
    const old = this.structures[t];
    const wish = houseTile({ ...(spec.style === undefined ? {} : { style: spec.style }), ...(spec.material === undefined ? {} : { floors: [spec.material] }) }, this.rules);
    const higher = old?.type === 'house' && !old.ruined && !ruined ? old.house! : null;
    const span = this.viaductAt(x, y);
    const over = span && houseOnSpan(this, span, x, y, (higher ?? wish).style, wish.floors[0]!, (higher?.floors.length ?? 0) + 1);
    if (over) return over;
    if (higher?.frozen) return FROZEN;
    if (higher) return floorProblem(this.rules, higher, wish.floors[0]!);
    if (span) return !old && this.deckTaken(span, x, y) ? 'Na mostě někdo stojí.' : null;
    if (this.rocks[t]! > 0) return 'Tady stojí skála.';
    if (this.sources.some((s) => s.x === x && s.y === y)) return 'Na prameni se nestaví.';
    if (old && !old.ruined && old.type !== 'house') return 'Tady už něco stojí.';
    if (old?.house?.frozen) return FROZEN;
    return null;
  }

  private changedStructure(x: number, y: number): void {
    this.rev.structures++;
    this.refreshAround(x - 2, y - 2, x + 2, y + 2);
    this.dropLoose(x - 2, y - 2, x + 2, y + 2);
  }

  /** Dům opřený o hradbu nebo o souseda se může změnit celý, i když se stavělo jen u jeho kraje. */
  private refreshAround(x0: number, y0: number, x1: number, y1: number): void {
    this.refreshBed(x0, y0, x1, y1);
    const done = new Set<number>();
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (!this.isLand(i, j) || done.has(this.tile(i, j)) || this.structureAt(i, j)?.type !== 'house') continue;
      for (const [a, b] of unitTiles(this, i, j)) { done.add(this.tile(a, b)); if (a < x0 || a > x1 || b < y0 || b > y1) this.refreshTileBed(a, b); }
    }
  }

  /** Padací most, který ztratil oporu nebo závěs, spadne. */
  private dropLoose(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = Math.max(1, y0); y <= Math.min(this.h - 2, y1); y++) {
      for (let x = Math.max(1, x0); x <= Math.min(this.w - 2, x1); x++) {
        const s = this.structureAt(x, y);
        if (s?.type !== 'bridge' || spanOf(this, x, y, s.size, s.dir)) continue;
        this.removeStructure(this.tile(x, y));
        this.events.push({ tile: this.tile(x, y), text: 'Padací most přišel o oporu a spadl.' });
      }
    }
  }

  /** Pod mostem se terén upravovat smí, dokud mostu nezmizí břeh, nevyroste do mostovky a pilíře unesou jeho výšku. */
  private spanBlocks(vx: number, vy: number, level: number): boolean {
    return this.viaducts.some((v) => {
      const rule = this.spanRule(v);
      const s = sliceOf(v, vx, vy);
      const r = laneOf(v, vx, vy);
      if (s < 0 || s > v.len || r < 0 || r > rule.tiles) return false;
      const deck = deckOf(v, vx, vy);
      let h = level * LEVEL_H;
      if (rule.tiles === 3 && (r === 0 || r === 3)) {
        // Vnější body leží mimo most, záleží jen na terénu pod jeho okrajem.
        if ((s === 0 || s === v.len) && !isLoose(v, s)) return false;
        const k = r === 0 ? 1 : -1;
        const inner = v.dir === 0 ? this.vertexHeight(vx, vy + k) : this.vertexHeight(vx + k, vy);
        h = inner + (h - inner) * (rule.half - 0.5);
      } else if ((s === 0 || s === v.len) && !isLoose(v, s)) return true;
      return h > deck + 0.01 || deck - h > reachOf(rule, v) * LEVEL_H + 1e-6;
    });
  }

  /** Zbourá celý most i s hradbou, která na něm stojí. */
  private removeSpan(v: Viaduct): void {
    const tiles = spanTiles(this.spanRule(v), v);
    for (const [x, y] of tiles) this.structures[this.tile(x, y)] = null;
    this.setViaducts(this.viaducts.filter((o) => o !== v));
    this.refreshSpan(v);
    for (const [x, y] of tiles) this.dropLoose(x - 2, y - 2, x + 2, y + 2);
  }

  /** Přepíše úroveň bodu bez přepočtu okolí; false, když se nic nezměnilo. */
  private moveVertex(vx: number, vy: number, level: number): boolean {
    if (this.isOuterVertex(vx, vy)) return false;
    const i = vy * (this.w + 1) + vx;
    const v = clampLevel(level);
    if (this.levels[i] === v) return false;
    if (this.spanBlocks(vx, vy, v)) {
      const text = 'Tady terén drží most.';
      if (this.events[this.events.length - 1]?.text !== text) this.events.push({ tile: this.tile(Math.min(vx, this.w - 1), Math.min(vy, this.h - 1)), text });
      return false;
    }
    this.levels[i] = v;
    return true;
  }

  /** Velká úprava terénu: okolí se přepočítá jednou pro všechny body. */
  private setLevels(verts: number[], levels: number[]): void {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const houses = new Map<number, [number, number][]>();
    verts.forEach((v, k) => {
      const [x, y] = [v % (this.w + 1), Math.floor(v / (this.w + 1))];
      if (!this.moveVertex(x, y, levels[k] ?? this.levels[v]!)) return;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      for (const [i, j] of [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]] as const) {
        const unit = this.isLand(i, j) ? unitTiles(this, i, j) : [];
        if (unit.length > 0) houses.set(this.tile(...unit[0]!), unit);
      }
    });
    if (x1 < x0) return;
    this.refreshBed(x0 - 2, y0 - 2, x1 + 1, y1 + 1);
    for (const unit of houses.values()) this.refreshHouses(unit);
    this.dropQuays(x0 - 1, y0 - 1, x1, y1);
    this.rev.terrain++;
    this.dropLoose(x0 - 3, y0 - 3, x1 + 2, y1 + 2);
  }

  private setLevel(vx: number, vy: number, level: number): void {
    if (!this.moveVertex(vx, vy, level)) return;
    this.refreshBed(vx - 2, vy - 2, vx + 1, vy + 1);
    // Podlaha domu se řídí nejvyšším rohem pod celým domem, i když leží dál.
    for (const [x, y] of [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]] as const) if (this.isLand(x, y)) this.refreshHouses(unitTiles(this, x, y));
    this.dropQuays(vx - 1, vy - 1, vx, vy);
    this.rev.terrain++;
    this.dropLoose(vx - 3, vy - 3, vx + 2, vy + 2);
  }

  // ---------------------------------------------------------------- stromy

  /** Pařez ani rákos dřevo nedá. */
  private canChop(t: Tree): boolean { return t.state !== 'stump' && (this.rules.trees[t.species]?.wood[t.size] ?? 0) > 0; }
  hasWood(tile: number): boolean { return this.trees[tile]!.some((t) => this.canChop(t)); }

  /** Smí rostlina stát v téhle buňce? Strom jen na suchu, rákosina i v mělké vodě. */
  private rootable(cell: number, species: string): boolean {
    if (this.water.sea[cell]) return false;
    return this.water.depth[cell]! <= (this.rules.trees[species]?.kind === 'reed' ? REED_DEPTH : DRY_DEPTH);
  }

  /** Není na čtverci nic, kvůli čemu by tam strom stát nemohl? */
  canStandTree(t: number): boolean {
    const [x, y] = [t % this.w, Math.floor(t / this.w)];
    return this.isLand(x, y) && !this.structures[t] && this.over[t] === 0 && this.quays[t] === NO_QUAY && !this.sources.some((s) => s.x === x && s.y === y);
  }
  /** Proč na čtverec nejde rostlinu zasadit; null = jde to. */
  private readQuays(list: number[] | undefined): void {
    this.quays.fill(NO_QUAY);
    for (let i = 0; i + 2 < (list?.length ?? 0); i += 3) if (this.isLand(list![i]!, list![i + 1]!)) this.quays[this.tile(list![i]!, list![i + 1]!)] = clampLevel(list![i + 2]!);
  }
  private writeQuays(): number[] { return [...this.quays].flatMap((v, t) => (v === NO_QUAY ? [] : [t % this.w, Math.floor(t / this.w), v])); }

  private setQuay(t: number, level: number): boolean {
    if (this.quays[t] === level) return false;
    const [x, y] = [t % this.w, Math.floor(t / this.w)];
    const before = this.ground(x + 0.5, y + 0.5);
    this.quays[t] = level;
    this.refreshBed(x - 1, y - 1, x + 1, y + 1);
    // Čluny na dlažbu nepatří, a co stálo na zrušeném nábřeží, by skončilo pod vodou.
    const sunk = level === NO_QUAY && before - this.ground(x + 0.5, y + 0.5) > 0.25;
    for (let s = 0; s < SLOTS; s++) {
      const kind = this.clutter.get(t * SLOTS + s);
      if (kind === undefined) continue;
      const water = itemRule(this, kind)?.water === true;
      if (level === NO_QUAY ? sunk && !water : water) { this.clutter.delete(t * SLOTS + s); this.rev.clutter++; }
    }
    this.tidyEdges(x - 1, y - 1, x + 1, y + 1);
    if (sunk) SIDES.forEach(([dx, dy], d) => { if (!isQuay(this, x + dx, y + dy) && this.fences.delete(edgeKey(this, x, y, d))) this.rev.clutter++; });
    if (this.structures[t]?.type === 'house') this.refreshHouses(unitTiles(this, x, y));
    this.rev.terrain++;
    return true;
  }
  /** Kamenné věci, pod kterými je teď dřevo, vymění za dřevěné; které náhradu nemají, zmizí. */
  private tidyStone(tiles: Iterable<number>): number {
    let gone = 0;
    if (this.clutter.size > 0) for (const t of tiles) {
      const [x, y] = [t % this.w, Math.floor(t / this.w)];
      if (!this.isLand(x, y) || !hasClutter(this, t) || baseOf(this, x, y) !== 'wood') continue;
      for (let s = 0; s < SLOTS; s++) {
        const kind = this.clutter.get(t * SLOTS + s);
        const rule = kind === undefined ? undefined : itemRule(this, kind);
        if (!rule?.stone) continue;
        if (rule.wood) this.clutter.set(t * SLOTS + s, rule.wood); else { this.clutter.delete(t * SLOTS + s); gone++; }
        this.rev.clutter++;
      }
    }
    return gone;
  }
  /** Schody bez hrany, věci bez mola a lodě pod šikmou dlažbou zmizí. */
  private tidyEdges(x0: number, y0: number, x1: number, y1: number): void {
    if (this.clutter.size === 0) return;
    for (let y = Math.max(1, y0); y <= Math.min(this.h - 2, y1); y++) for (let x = Math.max(1, x0); x <= Math.min(this.w - 2, x1); x++) {
      const t = this.tile(x, y);
      const bevel = this.bevels[t]!;
      for (let s = 0; s < SLOTS; s++) {
        const kind = this.clutter.get(t * SLOTS + s);
        const rule = kind === undefined ? undefined : itemRule(this, kind);
        if (!rule || rule.rampart || rule.cut) continue;
        const gone = rule.water ? bevel !== 0 && !rule.joins && s !== (bevel + 1) % 4
          : s < CENTER && (pierAt(this, x, y) ? pierAt(this, x + SIDES[s]![0], y + SIDES[s]![1]) !== null : !edgeOf(this, x, y, s) && (rule.edge !== undefined || (!isQuay(this, x, y) && this.depthAt(x + 0.5, y + 0.5) > 0.1)));
        if (gone) { this.clutter.delete(t * SLOTS + s); this.rev.clutter++; }
      }
    }
  }
  /** Voda, kterou nábřeží zvedlo s sebou, se odsune do okolní hladiny; jinak by z dlažby dlouho stékala. */
  private pushWater(paved: number[]): void {
    const tiles = new Set(paved);
    for (const t of paved) for (const [dx, dy] of DIRS) { const n = this.tile((t % this.w) + dx, Math.floor(t / this.w) + dy); if (this.bevels[n]) tiles.add(n); }
    const { nx, ny, depth, bed, sea } = this.water;
    let volume = 0;
    const from: number[] = [];
    const seen = new Set<number>();
    for (const t of tiles) for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
      const c = (Math.floor(t / this.w) * SUB + j) * nx + (t % this.w) * SUB + i;
      if (this.quays[t] === NO_QUAY && !onBevel(this.bevels[t]!, (i + 0.5) * DX, (j + 0.5) * DX)) continue;
      seen.add(c);
      if (depth[c]! > 0) { volume += depth[c]!; from.push(c); }
    }
    if (from.length === 0) return;
    const deck = Math.min(...from.map((c) => bed[c]!));
    const to: number[] = [];
    for (const c of seen) {
      if (to.length >= 4000) break;
      const x = c % nx;
      for (const n of [x > 0 ? c - 1 : -1, x + 1 < nx ? c + 1 : -1, c - nx, c + nx]) {
        if (n < 0 || n >= nx * ny || seen.has(n) || sea[n] || depth[n]! < 0.02 || bed[n]! + depth[n]! >= deck) continue;
        seen.add(n);
        to.push(n);
      }
    }
    if (to.length === 0) return;
    for (const c of from) depth[c] = 0;
    for (const c of to) depth[c]! += volume / to.length;
    this.water.wakeAll();
  }

  /** Nábřeží, které zasypala zem, přestane být potřeba. */
  private dropQuays(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = Math.max(1, y0); y <= Math.min(this.h - 2, y1); y++) for (let x = Math.max(1, x0); x <= Math.min(this.w - 2, x1); x++) {
      const t = this.tile(x, y);
      if (this.quays[t] !== NO_QUAY && Math.min(...this.rawLevels(t)) >= this.quays[t]!) this.setQuay(t, NO_QUAY);
    }
  }

  private readClutter(f: { fields?: string[] | undefined; worn?: number[] | undefined; ashes?: ClutterKinds | undefined; clutter?: ClutterKinds | undefined; fences?: ClutterKinds | undefined; stairs?: number[] | undefined }): void {
    this.stairFeet.clear();
    for (let i = 0; i + 2 < (f.stairs?.length ?? 0); i += 3) if (this.isLand(f.stairs![i]!, f.stairs![i + 1]!)) this.stairFeet.set(this.tile(f.stairs![i]!, f.stairs![i + 1]!), f.stairs![i + 2]!);
    const codes = this.cropIds.map((id) => this.rules.clutter.crops[id]!.code);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.fields[this.tile(x, y)] = this.isLand(x, y) ? codes.indexOf(f.fields?.[y]?.[x] ?? '') + 1 : 0;
    this.worn.clear();
    this.ashes.clear();
    const { passes } = this.rules.combat.plunder;
    for (let i = 0; i + 2 < (f.worn?.length ?? 0); i += 3) { const [x, y, n] = f.worn!.slice(i, i + 3) as [number, number, number]; if (this.isLand(x, y) && this.fields[this.tile(x, y)]! > 0 && n > 0) this.worn.set(this.tile(x, y), Math.min(passes, n)); }
    for (const [id, l] of Object.entries(f.ashes ?? {})) if (this.cropIds.includes(id)) for (let i = 0; i + 1 < l.length; i += 3) if (this.isLand(l[i]!, l[i + 1]!)) this.ashes.set(this.tile(l[i]!, l[i + 1]!), id);
    this.clutter.clear();
    this.fences.clear();
    const each = (kinds: ClutterKinds | undefined, set: (kind: string, x: number, y: number, k: number) => void): void => {
      for (const [kind, n] of Object.entries(kinds ?? {})) if (itemRule(this, kind)) for (let i = 0; i + 2 < n.length; i += 3) if (this.isLand(n[i]!, n[i + 1]!)) set(kind, n[i]!, n[i + 1]!, n[i + 2]!);
    };
    each(f.clutter, (kind, x, y, k) => { if (k >= 0 && k < SLOTS && (itemRule(this, kind)!.place === 'center') === k >= CENTER) this.clutter.set(this.tile(x, y) * SLOTS + k, kind); });
    each(f.fences, (kind, x, y, k) => { if (itemRule(this, kind)!.place === 'edge') this.fences.set(this.tile(x, y) * 2 + (k & 1), kind); });
  }

  private writeClutter(): { fields: string[]; worn?: number[]; ashes?: ClutterKinds; clutter: ClutterKinds; fences: ClutterKinds; stairs: number[] } {
    const kinds = (map: Map<number, string>, n: number): ClutterKinds => {
      const out: ClutterKinds = {};
      for (const [k, kind] of [...map].sort((a, b) => a[0] - b[0])) { const t = Math.floor(k / n); (out[kind] ??= []).push(t % this.w, Math.floor(t / this.w), k % n); }
      return out;
    };
    return {
      fields: Array.from({ length: this.h }, (_, y) => Array.from({ length: this.w }, (_, x) => { const k = this.fields[this.tile(x, y)]!; return k === 0 ? '.' : this.rules.clutter.crops[this.cropIds[k - 1]!]!.code; }).join('')),
      ...(this.worn.size > 0 ? { worn: [...this.worn].sort((a, b) => a[0] - b[0]).flatMap(([t, n]) => [t % this.w, Math.floor(t / this.w), n]) } : {}), ...(this.ashes.size > 0 ? { ashes: kinds(this.ashes, 1) } : {}),
      clutter: kinds(this.clutter, SLOTS), fences: kinds(this.fences, 2),
      stairs: [...this.stairFeet].sort((a, b) => a[0] - b[0]).flatMap(([t, h]) => [t % this.w, Math.floor(t / this.w), h]),
    };
  }

  /** Plodina na čtverci tak, jak teď vypadá: pošlapaná je nižší a zničená holá. */
  cropAt(t: number): CropRule { return wornCrop(this.rules.clutter.crops[this.cropIds[this.fields[t]! - 1]!]!, this.climate.season, this.worn.get(t) ?? 0, this.rules.combat.plunder.passes); }
  /** Kolik úrody na mapě roste a kolik z ní zbývá. */
  harvest(): Harvest {
    const cells: [string, number][] = [];
    this.fields.forEach((k, t) => { if (k > 0) cells.push([this.cropIds[k - 1]!, this.worn.get(t) ?? 0]); });
    return tally(this.rules, this.climate.season, cells, this.ashes.values());
  }
  /** Druh úrody, která na čtverci ještě zbývá; null = není co zničit. */
  cropLeft(t: number): string | null {
    const id = this.fields[t]! > 0 ? this.cropIds[this.fields[t]! - 1]! : null;
    return id !== null && (this.worn.get(t) ?? 0) < this.rules.combat.plunder.passes && growing(this.rules.clutter.crops[id], this.climate.season) ? id : null;
  }
  trample(t: number, passes: number): void {
    if (this.cropLeft(t) === null) return;
    this.worn.set(t, Math.min(this.rules.combat.plunder.passes, (this.worn.get(t) ?? 0) + passes));
    this.rev.worn++;
  }

  /** S obdobím se mění věci v polích a popínavky na domech. */
  private turnSeason(season: Season): void {
    const cells = [...this.fields].flatMap((k, t): [number, string][] => (k > 0 ? [[t, this.cropIds[k - 1]!]] : []));
    if (dressFields(this.rules, season, cells, this.clutter, true)) this.rev.clutter++;
    if (this.structures.some((s) => s?.house?.vines ?? s?.vines)) this.rev.structures++;
  }

  /** Co zakryla stavba nebo most, zmizí. */
  private tidyClutter(): void {
    if (this.clutter.size === 0 && this.fences.size === 0 && !this.fields.some((k) => k > 0)) return;
    const taken = (x: number, y: number): boolean => this.structureAt(x, y) !== null || this.viaductAt(x, y) !== null;
    let changed = false;
    for (const [k, kind] of this.clutter) { const t = Math.floor(k / SLOTS); const [x, y] = [t % this.w, Math.floor(t / this.w)]; if (itemRule(this, kind)?.rampart ? rampartProblem(this, x, y, k % SLOTS, kind) !== null : taken(x, y)) { this.clutter.delete(k); changed = true; } }
    for (const e of this.fences.keys()) { const { x, y, d } = edgeAt(this, e); if (taken(x, y) && taken(x + (d === 0 ? 1 : 0), y + d)) { this.fences.delete(e); changed = true; } }
    this.fields.forEach((k, t) => { if (k > 0 && taken(t % this.w, Math.floor(t / this.w))) { this.fields[t] = 0; this.worn.delete(t); changed = true; } });
    if (changed) this.rev.clutter++;
  }

  cannotPlant(tile: number, species: string, water = false): string | null {
    const x = tile % this.w;
    const y = Math.floor(tile / this.w);
    if (!this.isLand(x, y)) return 'Do moře se nesází.';
    if (this.structures[tile] || this.over[tile] !== 0 || this.sources.some((s) => s.x === x && s.y === y)) return 'Na zastavěný dílek se nesází.';
    if (this.rocks[tile]! > 0) return 'Na skále nic neroste.';
    if (this.fields[tile]) return 'Na poli se stromy nesázejí.';
    if (centerItem(this, tile)) return 'Uprostřed čtverce už něco stojí.';
    if (this.trees[tile]!.length >= MAX_TREES) return `Na dílek se vejde nejvýš ${MAX_TREES} rostlin.`;
    if (water) return null;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) if (this.rootable((y * SUB + j) * this.water.nx + x * SUB + i, species)) return null;
    return this.rules.trees[species]?.kind === 'reed' ? 'Pro rákosiny je tu voda moc hluboká.' : 'Do vody se stromy nesázejí.';
  }

  plantTree(tile: number, species: string, size: number | null, state: TreeState, { forest = false, water = false, shrink }: { forest?: boolean | undefined; water?: boolean | undefined; shrink?: number | undefined } = {}): boolean {
    if (this.cannotPlant(tile, species, water) !== null) return false;
    const list = this.trees[tile]!;
    // Z několika náhodných míst vybere to nejdál od ostatních stromů.
    let best = { ox: 0, oy: 0, d: -1 };
    for (let k = 0; k < 14; k++) {
      const ox = this.rng.range(-0.4, 0.4);
      const oy = this.rng.range(-0.4, 0.4);
      // Na břehu jen na suchou část čtverce.
      if (!water && !this.rootable(this.cellAt((tile % this.w) + 0.5 + ox, Math.floor(tile / this.w) + 0.5 + oy), species)) continue;
      let d = 9;
      for (const t of list) d = Math.min(d, (t.ox - ox) ** 2 + (t.oy - oy) ** 2);
      if (d > best.d) best = { ox, oy, d };
      if (list.length === 0) break;
    }
    if (best.d < 0) return false;
    list.push({
      species, size: size ?? this.rng.int(4), seed: this.rng.int(1 << 30), ox: best.ox, oy: best.oy, state, wet: 0, ...(forest && hasForestShape(this.rules.trees[species]) ? { forest: true } : {}),
      ...(shrink === undefined ? {} : { scale: 1 - Math.min(MAX_SHRINK, Math.max(0, shrink)) * this.rng.range(0, 1) }),
    });
    this.rev.trees++;
    return true;
  }

  // ---------------------------------------------------------------- voda

  /** Buňka vody v daném bodě mapy. */
  cellAt(x: number, y: number): number {
    const cx = Math.min(this.water.nx - 1, Math.max(0, Math.floor(x * SUB)));
    const cy = Math.min(this.water.ny - 1, Math.max(0, Math.floor(y * SUB)));
    return cy * this.water.nx + cx;
  }

  depthAt(x: number, y: number): number { return this.water.depth[this.cellAt(x, y)]!; }

  /** Nejvyšší hladina těsně kolem stavby (krajní buňky čtverce), nebo -Infinity, když je sucho. */
  private levelAround(x: number, y: number): number {
    let top = -Infinity;
    for (let cy = 0; cy < SUB; cy++) {
      for (let cx = 0; cx < SUB; cx++) {
        if (cx > 0 && cy > 0 && cx < SUB - 1 && cy < SUB - 1) continue;
        const i = (y * SUB + cy) * this.water.nx + x * SUB + cx;
        if (this.water.depth[i]! > 0.03) top = Math.max(top, this.water.surface(i));
      }
    }
    return top;
  }

  /** Všechno, co ukazuje měření v daném bodě. Výšky jsou v úrovních terénu. */
  probe(x: number, y: number): { ground: number; depth: number; surface: number; speed: number; dx: number; dy: number; soil: SoilRule; wet: number; sea: boolean } {
    const { water } = this;
    const i = this.cellAt(x, y);
    const cx = i % water.nx;
    const d = water.depth[i]!;
    const u = ((cx > 0 ? water.qx[i - 1]! : 0) + water.qx[i]!) / 2 / Math.max(d, 0.02);
    const v = ((i >= water.nx ? water.qy[i - water.nx]! : 0) + water.qy[i]!) / 2 / Math.max(d, 0.02);
    const soil = this.soilAt(this.tile(Math.min(this.w - 1, Math.max(0, Math.floor(x))), Math.min(this.h - 1, Math.max(0, Math.floor(y)))));
    return {
      ground: this.ground(x, y) / LEVEL_H, depth: d / LEVEL_H, surface: water.surface(i) / LEVEL_H, speed: Math.hypot(u, v), dx: u, dy: v,
      soil, wet: soil.capacity > 0 ? Math.min(1, water.moisture[i]! / soil.capacity) : 0, sea: water.sea[i] === 1,
    };
  }

  // ---------------------------------------------------------------- pohyb

  private bridgeCache = { rev: -1, any: false };
  /** Bez mostů se jejich pravidla při hledání cesty vůbec nepočítají. */
  private hasBridges(): boolean {
    if (this.bridgeCache.rev !== this.rev.structures) this.bridgeCache = { rev: this.rev.structures, any: this.structures.some((s) => s?.type === 'bridge') };
    return this.bridgeCache.any;
  }

  private groundBridge(x: number, y: number): Structure | null {
    const s = this.structureAt(x, y);
    return s?.type === 'bridge' && s.size === 0 ? s : null;
  }

  /** Mostovka nad zemí v daném bodě: spuštěný most, jeho nájezd, nebo práh brány, o kterou se opírá. */
  deckAt(x: number, y: number): number | null {
    if (!this.hasBridges()) return null;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const s = this.groundBridge(tx, ty);
    if (s) {
      const span = s.open ? spanOf(this, tx, ty, 0, s.dir) : null;
      return span && span.a.h + (span.b.h - span.a.h) * (s.dir === 0 ? x - tx : y - ty);
    }
    for (const d of [0, 2, 4, 6]) {
      const e = endToward(this, tx, ty, d, 0);
      if (!e) continue;
      const [dx, dy] = DIRS[d]!;
      const fx = x - tx - 0.5;
      const fy = y - ty - 0.5;
      if (Math.abs(dx === 0 ? fx : fy) <= 0.35 && 0.5 - (dx * fx + dy * fy) <= (e.solid ? 0.5 : e.reach)) return e.h;
    }
    return null;
  }

  /** Dá se po čtverci chodit po zemi? Ze staveb jen otevřenou bránou, po mostě a pod zvednutým mostem. */
  walkable(x: number, y: number, maxWade: number): boolean {
    if (this.plainWalkable(x, y, maxWade)) return true;
    if (!this.hasBridges() || !this.isLand(x, y) || this.over[this.tile(x, y)] !== 0) return false;
    const s = this.structures[this.tile(x, y)]!;
    if ((s && !(s.open && isPassage(s)) && s.type !== 'bridge') || this.rocks[this.tile(x, y)]! > 0) return false;
    // Voda smí mostovku zalít nejvýš do hloubky, kterou jednotka přebrodí.
    const water = this.ground(x + 0.5, y + 0.5) + this.depthAt(x + 0.5, y + 0.5);
    if (this.groundBridge(x, y)) { const deck = this.deckAt(x + 0.5, y + 0.5); return deck !== null && water <= deck + maxWade; }
    return [0, 2, 4, 6].some((d) => { const e = endToward(this, x, y, d, 0); return e !== null && (e.solid !== null || e.reach > 0) && water <= e.h + maxWade; });
  }

  /** Dovolí mosty krok mezi dvěma sousedními čtverci v přízemí? */
  private bridgesAllow(x: number, y: number, dx: number, dy: number, wade: number): boolean {
    const under = this.viaductAt(x, y) ?? this.viaductAt(x + dx, y + dy);
    if (!under && !this.hasBridges()) return true;
    const d = DIRS.findIndex(([a, b]) => a === dx && b === dy);
    if (under && pierBetween(this.spanRule(under), under, x, y, d)) return false;
    if (!this.hasBridges()) return true;
    for (const [tx, ty, out] of [[x, y, d], [x + dx, y + dy, (d + 4) % 8]] as const) {
      const s = this.groundBridge(tx, ty);
      if (s) {
        const lengthwise = d % 2 === 0 && along(s.dir, d);
        if (s.open) { if (!lengthwise) return false; continue; }
        if (!lengthwise) continue;
        // Zvednutý most: z břehu nebo prahu se dolů do příkopu neskáče.
        const span = spanOf(this, tx, ty, 0, s.dir);
        const [ox, oy] = DIRS[out]!;
        if (span && (out < 4 ? span.b : span.a).h - this.ground(tx + 0.5 + ox * 0.49, ty + 0.5 + oy * 0.49) > 0.25) return false;
      } else if (!this.structureAt(tx, ty) && !this.plainWalkable(tx, ty, wade)) {
        // Čtverec, který drží jen nájezd mostu, se dá projít pouze po něm.
        if (d % 2 === 1 || !(bridgeAt(this, tx, ty, d, 0) || bridgeAt(this, tx, ty, (d + 4) % 8, 0))) return false;
      }
    }
    return true;
  }

  private plainWalkable(x: number, y: number, maxWade: number): boolean {
    if (!this.isLand(x, y)) return false;
    // Průjezdem na nádvoří hradu se projde po zemi.
    if (this.structures[this.tile(x, y)]?.type === 'house' && waysOf(this).at.has(this.tile(x, y))) return true;
    // Po molu se chodí, ať je pod ním jakkoli hluboko.
    if (pierAt(this, x, y)) return !this.structures[this.tile(x, y)];
    const under = this.over[this.tile(x, y)] !== 0;
    if (under && !this.passableBelow(x, y)) return false;
    const s = under ? null : this.structures[this.tile(x, y)];
    if ((s && !(s.open && isPassage(s)) && !(s.type === 'bridge' && (s.size === 1 || !s.open))) || this.rocks[this.tile(x, y)]! > 0) return false;
    const c = this.corners(x, y);
    if (Math.max(...c) - Math.min(...c) > MAX_WALK_STEP * LEVEL_H + 1e-9) return false;
    return this.depthAt(x + 0.5, y + 0.5) <= maxWade;
  }

  /** Projde sousední uzly, kam se dá z uzlu dojít: po zemi, po ochozu a věží mezi patry. */
  steps(node: number, wade: number, visit: (next: number, cost: number) => void): void {
    const tiles = this.w * this.h;
    const up = node >= tiles;
    const x = (node % tiles) % this.w;
    const y = Math.floor((node % tiles) / this.w);
    if (node >= 2 * tiles) { roofSteps(this, x, y, (i, j, cost) => visit(2 * tiles + this.tile(i, j), cost)); return; }
    if (!up) {
      for (const [d, [dx, dy]] of DIRS.entries()) {
        const ahead = this.viaductAt(x, y) ? null : this.viaductAt(x + dx, y + dy);
        if (ahead && landing(this, ahead, x + dx, y + dy, (d + 4) % 8) && this.deckWalkable(x + dx, y + dy, wade)) visit(tiles + this.tile(x + dx, y + dy), 1);
        // Z nábřeží se do vody ani na níž položený břeh neskáče.
        const cliff = (i: number, j: number): boolean => {
          if (this.clutter.size > 0 && (pierAt(this, x, y) || pierAt(this, x + i, y + j))) return Math.abs(this.footHeight(x, y) - this.footHeight(x + i, y + j)) > MAX_WALK_STEP * LEVEL_H + 1e-9;
          return stepBetween(this, x, y, i, j) > MAX_WALK_STEP * LEVEL_H + 1e-9;
        };
        if (!this.walkable(x + dx, y + dy, wade)) {
          // Dveře věže směrem k nám
          if (dx !== 0 && dy !== 0) continue;
          if (passages(this).door.get(this.tile(x + dx, y + dy)) === (d / 2 + 2) % 4 && this.structureAt(x + dx, y + dy)?.type === 'house' && this.bridgesAllow(x, y, dx, dy, wade)) { visit(tiles + this.tile(x + dx, y + dy), 3); continue; }
          if (stepsOnto(this, x + dx, y + dy, (d + 4) % 8) && this.bridgesAllow(x, y, dx, dy, wade)) { visit(tiles + this.tile(x + dx, y + dy), 1); continue; }
          if (climbsAt(this, x + dx, y + dy, (d + 4) % 8) && this.bridgesAllow(x, y, dx, dy, wade)) { visit(tiles + this.tile(x + dx, y + dy), 2); continue; }
          const door = groundDoor(this, x + dx, y + dy);
          if (door && door.x === x + dx && door.y === y + dy && DIRS[door.d]![0] === -dx && DIRS[door.d]![1] === -dy && this.bridgesAllow(x, y, dx, dy, wade)) visit(tiles + this.tile(x + dx, y + dy), 3);
          continue;
        }
        // Šikmo jen tehdy, když jsou volné oba sousední čtverce: neprojde rohem ani skrz šikmou hradbu.
        // Po šikmém nábřeží vede cesta přes trojúhelník dlažby v rohu sousedního čtverce.
        const clear = (i: number, j: number): boolean => {
          const bevel = this.bevels[this.tile(x + i, y + j)]!;
          const [u, v] = [i !== 0 ? (i > 0 ? 0.1 : 0.9) : dx > 0 ? 0.9 : 0.1, j !== 0 ? (j > 0 ? 0.1 : 0.9) : dy > 0 ? 0.9 : 0.1];
          return onBevel(bevel, u, v) || (this.walkable(x + i, y + j, wade) && !cliff(i, j));
        };
        if (cliff(dx, dy) || (dx !== 0 && dy !== 0 && (!clear(dx, 0) || !clear(0, dy)))) continue;
        if (!this.bridgesAllow(x, y, dx, dy, wade)) continue;
        const n = this.tile(x + dx, y + dy);
        const ways = waysOf(this);
        if ((ways.at.has(this.tile(x, y)) || ways.at.has(n)) && (d % 2 !== 0 || [this.tile(x, y), n].some((t) => ways.at.has(t) && ways.at.get(t)!.out % 2 !== (d / 2) % 2))) continue;
        if (d % 2 === 0) { visit(n, 1 + fenceCost(this, x, y, d / 2) + itemCost(this, n)); continue; }
        // Přes roh plotu se nechodí.
        const [across, down] = [dx > 0 ? 0 : 2, dy > 0 ? 1 : 3];
        if (this.fences.size > 0 && [fenceCost(this, x, y, across), fenceCost(this, x, y, down), fenceCost(this, x + dx, y, down), fenceCost(this, x, y + dy, across)].some((c) => c > 0)) continue;
        visit(n, 1.4142 + itemCost(this, n));
      }
      return;
    }
    const s = this.structureAt(x, y);
    if (s?.type === 'house') {
      // Hradem se projde od hlavního vchodu až na ochoz.
      const p = passages(this);
      const t = this.tile(x, y);
      if (!p.inside.has(t)) return;
      SIDES.forEach(([dx, dy], d) => {
        const n = this.tile(x + dx, y + dy);
        const o = this.structures[n];
        if (o?.type === 'house' ? o.house!.unit === s.house!.unit && p.inside.has(n) : p.out.has(t * 4 + d)) visit(tiles + n, 1);
        if (p.door.get(t) === d && this.walkable(x + dx, y + dy, wade) && this.bridgesAllow(x, y, dx, dy, wade)) visit(n, 3);
      });
      return;
    }
    const deck = s ? null : this.viaductAt(x, y);
    if (deck && this.hasUp(x, y)) { this.deckSteps(deck, x, y, wade, visit); return; }
    if (!s || !hasWalk(s)) { if (this.walkable(x, y, wade)) visit(this.tile(x, y), 0); return; }
    const on = links(this, x, y);
    DIRS.forEach(([dx, dy], d) => {
      const o = this.structureAt(x + dx, y + dy);
      if (!o || !hasWalk(o)) return;
      if (s.type === 'bridge' || o.type === 'bridge') {
        const [bx, by, b] = s.type === 'bridge' ? [x, y, s] : [x + dx, y + dy, o];
        if (s.type !== o.type && d % 2 === 0 && along(b.dir, d) && spanOf(this, bx, by, 1, b.dir)) visit(tiles + this.tile(x + dx, y + dy), 1);
        return;
      }
      const inside = s.type === 'tower' && o.type === 'tower' && s.size === 2 && o.size === 2 && d % 2 === 0
        && x - s.at[0] === x + dx - o.at[0] && y - s.at[1] === y + dy - o.at[1];
      if (!on[d] && !inside) return;
      // Ve věži jsou schody, mezi dvěma ochozy se přeleze jen malý výškový rozdíl.
      if (!isTower(s) && !isTower(o) && Math.abs(walkHeight(this, x, y) - walkHeight(this, x + dx, y + dy)) > MAX_WALK_STEP * LEVEL_H + 1e-9) return;
      visit(tiles + this.tile(x + dx, y + dy), d % 2 === 1 ? 1.4142 : 1);
    });
    // Z nízkého cimbuří se na straně vyššího terénu prostě sejde, z vyšší hradby po schodišti.
    if (s.type === 'wall') SIDES.forEach(([dx, dy], d) => {
      const stairs = climbsAt(this, x, y, d * 2);
      if ((stairs || stepsOnto(this, x, y, d * 2)) && this.walkable(x + dx, y + dy, wade) && this.bridgesAllow(x, y, dx, dy, wade)) visit(this.tile(x + dx, y + dy), stairs ? 2 : 1);
    });
    // Do hradu, který na ochoz navazuje.
    SIDES.forEach(([dx, dy], d) => { const n = this.tile(x + dx, y + dy); if (this.structures[n]?.type === 'house' && passages(this).out.has(n * 4 + ((d + 2) % 4))) visit(tiles + n, 1); });
    // Z ochozu na mostě i z břehu vedou dveře do mostní věže.
    for (const [d, [dx, dy]] of DIRS.entries()) {
      if (towerBeside(this, x, y, d)) visit(tiles + this.tile(x + dx, y + dy), 1);
      if (bankDoor(this, x, y, d)) visit(tiles + this.tile(x + dx, y + dy), d % 2 === 1 ? 1.4142 : 1);
    }
    const door = groundDoor(this, x, y);
    if (door && door.x === x && door.y === y) {
      const [dx, dy] = DIRS[door.d]!;
      if (this.doorToDeck(x, y, door.d)) { if (this.deckWalkable(x + dx, y + dy, wade)) visit(tiles + this.tile(x + dx, y + dy), 3); } else if (this.walkable(x + dx, y + dy, wade) && this.bridgesAllow(x, y, dx, dy, wade)) visit(this.tile(x + dx, y + dy), 3);
    }
  }

  /** Kroky po mostovce: po mostě, na břeh a do vchodu věže. */
  private deckSteps(v: Viaduct, x: number, y: number, wade: number, visit: (next: number, cost: number) => void): void {
    const tiles = this.w * this.h;
    const tower = towerAt(v, x, y);
    if (tower) {
      for (const [d, [dx, dy]] of DIRS.entries()) {
        if (!this.isLand(x + dx, y + dy)) continue;
        const wall = bankDoor(this, x + dx, y + dy, (d + 4) % 8);
        // Uvnitř věže širokého mostu se přejde z kraje na střed.
        const inside = d % 2 === 0 && !along(v.dir, d) && this.viaductAt(x + dx, y + dy) === v && this.hasUp(x + dx, y + dy);
        if (wall || inside) visit(tiles + this.tile(x + dx, y + dy), d % 2 === 1 ? 1.4142 : 1);
      }
      if (!isMiddle(this.spanRule(v), v, x, y)) return;
    }
    for (const [d, [dx, dy]] of DIRS.entries()) {
      const nx = x + dx;
      const ny = y + dy;
      if (tower) {
        // Schody věže vedou na ochoz hradby, která na ni navazuje.
        if (d % 2 === 0 && along(v.dir, d) && this.viaductAt(nx, ny) === v && hasWalk(this.structureAt(nx, ny))) visit(tiles + this.tile(nx, ny), 2);
        if (!tower.open) continue;
      }
      const free = (px: number, py: number): boolean => this.viaductAt(px, py) === v && this.deckWalkable(px, py, wade);
      if (free(nx, ny)) {
        if (d % 2 === 0 || (free(nx, y) && free(x, ny))) visit(tiles + this.tile(nx, ny), d % 2 === 1 ? 1.4142 : 1);
        continue;
      }
      if (!landing(this, v, x, y, d)) continue;
      if (this.plainWalkable(nx, ny, wade)) visit(this.tile(nx, ny), 1);
      const door = groundDoor(this, nx, ny);
      if (door && door.x === nx && door.y === ny && door.d === (d + 4) % 8) visit(tiles + this.tile(nx, ny), 3);
    }
  }

  /** Jak vysoko se na čtverci stojí: na zemi, nebo na prknech mola. */
  private footHeight(x: number, y: number): number { return Math.max(this.ground(x + 0.5, y + 0.5), pierHeight(this, x, y)); }
  /** Hloubka vody, ve které loď propluje. Přes molo a pod nízkým mostem ne, vodní branou jen malá, když je zvednutá mříž. */
  sailDepth(x: number, y: number, { tall, beam }: { tall: number; beam: number }): number {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    if (!this.isLand(i, j)) return 0;
    const depth = this.depthAt(x, y);
    if (depth <= 0) return 0;
    const t = this.tile(i, j);
    const top = this.ground(x, y) + depth;
    const s = this.structures[t];
    if (s) {
      if (s.type === 'bridge') { const deck = s.size === 1 ? walkHeight(this, i, j) : s.open ? this.deckAt(x, y) ?? -Infinity : Infinity; if (deck - top < tall) return 0; } else if (!(isWaterGate(s) && s.open && tall <= 0.7 && beam <= 0.5)) return 0;
    }
    const v = this.viaductAt(i, j);
    if (v && deckMiddle(v, i, j) - 0.1 - top < tall) return 0;
    return this.rocks[t]! > 0 || pierAt(this, i, j) ? 0 : depth;
  }
  /** Loď na hladině nebo člověk na její palubě. */
  float(u: Unit, x: number, y: number, h: number, look: readonly [number, number] | null): void {
    u.x = Math.min(this.w - 1.01, Math.max(1.01, x));
    u.y = Math.min(this.h - 1.01, Math.max(1.01, y));
    u.afloat = h;
    u.up = false;
    delete u.roof; delete u.seat; delete u.home;
    u.path = [];
    u.post = -1;
    u.job = { type: 'idle' };
    u.working = false;
    if (look) { const d = Math.hypot(...look); if (d > 1e-6) u.heading = [look[0] / d, look[1] / d]; }
  }
  /** Vystoupí z paluby na čtverec; false = je tam plno. */
  ashore(u: Unit, t: number): boolean {
    const goal = this.freePost(u, t);
    if (goal === null || Math.hypot((goal % this.w) - (t % this.w), Math.floor(goal / this.w) - Math.floor(t / this.w)) > 2) return false;
    delete u.afloat; delete u.post; delete u.seat;
    u.up = false;
    [u.x, u.y] = [(goal % this.w) + 0.5, Math.floor(goal / this.w) + 0.5];
    this.takePost(u, 9);
    return true;
  }

  /** Výška nohou jednotky; kdo ve věži zůstane stát, vyjde až nahoru. */
  unitHeight(u: Unit, x = u.x, y = u.y): number {
    if (u.afloat !== undefined) return u.afloat;
    if (u.roof && !u.home) { const h = roofClimbSpot(this, x, y)?.h ?? roofAt(this, Math.floor(x), Math.floor(y)); if (h !== null) return h; }
    if (u.home) return spotOf(this, u.home)?.h ?? unitBase(this, u.home.tile % this.w, Math.floor(u.home.tile / this.w));
    const stairs = climbSpot(this, x, y);
    if (stairs) return stairs.h;
    if (!u.up) return Math.max(this.ground(x, y), this.clutter.size > 0 ? pierHeight(this, Math.floor(x), Math.floor(y)) : -Infinity, this.deckAt(x, y) ?? -Infinity, this.structureAt(Math.floor(x), Math.floor(y))?.type === 'house' ? waysOf(this).at.get(this.tile(Math.floor(x), Math.floor(y)))?.base ?? (this.structureAt(Math.floor(x), Math.floor(y))!.ruined ? -Infinity : unitBase(this, Math.floor(x), Math.floor(y))) : -Infinity);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const s = this.structureAt(tx, ty);
    const deck = s ? null : this.viaductAt(tx, ty);
    if (deck) return deckOf(deck, x, y);
    if (s?.type === 'house') return passages(this).inside.get(this.tile(tx, ty)) ?? this.ground(x, y);
    if (!s || !hasWalk(s)) return towerCorner(this, tx, ty) ?? this.ground(x, y);
    if (isTower(s)) return u.path.length === 0 ? towerTop(this, tx, ty) : walkHeight(this, tx, ty);
    if (isPassage(s)) return walkHeight(this, tx, ty);
    if (s.type === 'bridge') {
      const span = spanOf(this, tx, ty, 1, s.dir);
      return span ? span.a.h + (span.b.h - span.a.h) * (s.dir === 0 ? x - tx : y - ty) : this.ground(x, y);
    }
    // Na ochozu výška plynule sleduje terén pod zdí.
    const fx = x - tx - 0.5;
    const fy = y - ty - 0.5;
    const t = Math.max(Math.abs(fx), Math.abs(fy));
    const d = t < 0.01 ? 0 : DIRS.findIndex(([dx, dy]) => dx === Math.round(fx / t) && dy === Math.round(fy / t));
    if (s.inner !== undefined || u.post !== undefined) {
      // Mimo osu zdi, třeba na podlaze za ní, je ochoz v každém místě stejně vysoko jako koruna zdi vedle.
      const [far, a] = links(this, tx, ty).reduce<[number, number]>((best, on, e) => { const [ex, ey] = DIRS[e]!; const v = (fx * ex + fy * ey) / (ex * ex + ey * ey); return on && v > best[0] ? [v, e] : best; }, [0, 0]);
      return this.gateStep(tx, ty, a, far, crest(this, tx, ty, a, Math.min(0.5, far)) + riseOf(this.rules.walls[s.kind]!, s.high));
    }
    // Kam zeď nevede, tam pokračuje mostovka ve stejné výšce.
    return this.gateStep(tx, ty, d, t, (t < 0.01 || bridgeAt(this, tx, ty, d, 1) ? crestMiddle(this, tx, ty) : crest(this, tx, ty, d, t)) + riseOf(this.rules.walls[s.kind]!, s.high));
  }
  /** Na bránu, která hradbu převyšuje, vede z ochozu pár schodů. */
  private gateStep(x: number, y: number, d: number, t: number, h: number): number {
    const up = d < 0 || t <= 0.5 - GATE_STEPS ? 0 : gateRise(this, x, y, d);
    return up === 0 ? h : h + up * Math.min(1, (t - 0.5 + GATE_STEPS) / GATE_STEPS);
  }

  /** Smí tu stavba stát? Vrací čtverce, které zabere, nebo null. */
  placement(type: StructureType, spec: WallSpec, x: number, y: number, ruined = false): number[] | null {
    const out: number[] = [];
    for (const [ox, oy] of footprint(type, spec.size, spec.dir)) {
      const px = x + ox;
      const py = y + oy;
      if (!this.isLand(px, py)) return null;
      const t = this.tile(px, py);
      const span = this.viaductAt(px, py);
      if (span && (type !== 'wall' || this.deckTaken(span, px, py) || this.wallProblem(span, px, py, spec))) return null;
      if (this.rocks[t]! > 0 || !span && this.sources.some((s) => s.x === px && s.y === py)) return null;
      const old = this.structures[t];
      // Věž i brána pohltí hradbu, hradba jen jinou hradbu. Trosky lze přestavět.
      if (old && !old.ruined && !ruined) {
        if (type === 'bridge' ? old.type !== 'bridge' || (old.size === spec.size && old.dir === spec.dir) : old.type !== 'wall') return null;
        if (type === 'wall' && old.kind === spec.kind && old.thick === spec.thick && old.high === spec.high && !old.gallery === !spec.gallery && (old.inner === undefined) === (spec.inner === undefined) && !old.crenel === !spec.crenel && !old.loops === !spec.loops && old.merlon === spec.merlon && old.level === spec.level) return null;
      }
      out.push(t);
    }
    if (type === 'bridge' && !spanOf(this, x, y, spec.size, spec.dir)) return null;
    return out;
  }

  private wallProblem(span: Viaduct, x: number, y: number, spec: WallSpec): string | null {
    return wallOnSpan(this.spanRule(span), span, x, y, this.rules.walls[spec.kind]!, spec.thick) ?? (housesOnSlice(this, span, x, y) ? 'Vedle stojí na mostě dům, hradba by mu zahradila dveře.' : null);
  }

  /** Stojí na tomhle dílku mostovky někdo? */
  private deckTaken(v: Viaduct, x: number, y: number, slice = false): boolean {
    return this.units.some((u) => {
      const [ux, uy] = [Math.floor(u.x), Math.floor(u.y)];
      return u.up === true && (slice ? this.viaductAt(ux, uy) === v && sliceOf(v, ux, uy) === sliceOf(v, x, y) : ux === x && uy === y) && !this.structureAt(ux, uy);
    });
  }

  /** Doplní volby stavby. Věž převezme z hradby materiál, brána i tloušťku a výšku, pokud nemají auto: false. Směr brány se řídí okolím, když není zadaný. */
  completeSpec(type: StructureType, x: number, y: number, spec: BuildSpec = {}): WallSpec {
    const { kind, thick, high, size, dir, walkway, gallery, inner, level, loops, crenel, merlon } = structure({ type, ...spec }, this.rules);
    const out: WallSpec = { kind, thick, high, size: type === 'wall' ? 0 : size, dir: type === 'gate' ? dir : 0, ...(walkway ? { walkway } : {}), ...(gallery ? { gallery } : {}), ...(inner === undefined ? {} : { inner }), ...(level === undefined ? {} : { level }), ...(loops ? { loops } : {}), ...(crenel ? { crenel } : {}), ...(merlon ? { merlon } : {}) };
    if (type === 'wall') return out;
    if (type === 'bridge' && spec.auto) return { ...out, ...bridgeFit(this, x, y, spec.dir) };
    if (type === 'bridge') { out.size = Math.min(1, size); out.dir = spec.dir ?? bridgeDir(this, x, y, out.size); return out; }
    const wallAt = (dx: number, dy: number): Structure | null => { const s = this.structureAt(x + dx, y + dy); return isFort(s) ? s : null; };
    if (type === 'tower') {
      if (spec.auto === false) return out;
      // Nejdřív hradba, kterou věž pohltí, pak ta, která se jí dotýká stranou a nakonec rohem.
      const tiles = footprint(type, out.size, 0);
      const around = [tiles, ...[0, 1].map((odd) => tiles.flatMap(([ox, oy]) => DIRS.filter((_, d) => d % 2 === odd).map(([dx, dy]) => [ox + dx, oy + dy] as const)))].flat();
      const near = around.map(([dx, dy]) => wallAt(dx, dy)).find((s) => s?.type === 'wall');
      if (near) { out.kind = near.kind; if (!out.merlon && near.merlon) out.merlon = near.merlon; }
      return out;
    }
    if (spec.dir === undefined) {
      const along = (wallAt(1, 0) ? 1 : 0) + (wallAt(-1, 0) ? 1 : 0);
      const across = (wallAt(0, 1) ? 1 : 0) + (wallAt(0, -1) ? 1 : 0);
      out.dir = across > along ? 1 : 0;
    }
    const here = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => wallAt(dx!, dy!)).find((s) => s?.type === 'wall');
    if (here && spec.auto !== false) { if (!out.merlon && here.merlon) out.merlon = here.merlon; out.kind = here.kind; out.thick = here.thick; out.high = here.high === BATTLEMENT ? 0 : here.high; }
    return out;
  }

  // ---------------------------------------------------------------- příkazy

  apply(c: Command): void {
    const { structures, clutter } = this.rev;
    this.perform(c);
    // Schodiště udělá v zábradlí mezeru, takže se překreslí i hradba.
    if (this.rev.clutter !== clutter) { const now = [...this.clutter].filter(([, kind]) => itemRule(this, kind)?.climb).map(([k]) => k).join(); if (now !== this.climbSeen) { this.climbSeen = now; if (this.rev.structures === structures) { this.rev.structures++; } } }
    if (this.rev.structures !== structures) this.tidyClutter();
    this.refreshStairs();
  }

  /** Přepočítá vyříznutá schodiště, když se změnilo vybavení nebo terén. push = voda z místa, které se zvedlo, odteče do okolí. */
  private refreshStairs(push = true): void {
    const seen = (): string => `${this.rev.clutter},${this.rev.terrain},${this.rev.structures}`;
    if (this.stairSeen === seen()) return;
    const now = new Map<number, Stair>();
    for (const [k, kind] of [...this.clutter]) {
      if (!itemRule(this, kind)?.cut) continue;
      const t = Math.floor(k / SLOTS);
      const s = stairOf(this, kind, t % this.w, Math.floor(t / this.w), k % SLOTS);
      if (s) { now.set(t, s); this.stairFeet.set(t, s.foot); continue; }
      this.clutter.delete(k);
      this.rev.clutter++;
      this.events.push({ tile: t, text: 'Schodiště k vodě přišlo o své místo a zmizelo.' });
    }
    for (const t of [...this.stairFeet.keys()]) if (!now.has(t)) this.stairFeet.delete(t);
    const changed = [...new Set([...this.stairs.keys(), ...now.keys()])].filter((t) => JSON.stringify(this.stairs.get(t)) !== JSON.stringify(now.get(t)));
    this.stairs = now;
    for (const t of changed) { const [x, y] = [t % this.w, Math.floor(t / this.w)]; this.refreshBed(x - 1, y - 1, x + 1, y + 1); }
    if (changed.length > 0) { this.rev.terrain++; if (push) { this.pushWater(changed.filter((t) => !now.has(t))); this.water.wakeAll(); } }
    this.stairSeen = seen();
  }

  private perform(wish: Command): void {
    const c = this.thaw(wish);
    if (!c) return;
    switch (c.type) {
      case 'ruin': this.ruin(c.tile, c.level, c.free); break;
      case 'freeze': {
        const s = this.structures[c.tile];
        if (s?.type !== 'house') break;
        const tiles = unitTiles(this, c.tile % this.w, Math.floor(c.tile / this.w));
        if (c.on && !s.ruined && !s.house!.proto?.fixed) fixLook(this, tiles);
        for (const [x, y] of tiles) { const h = this.structureAt(x, y)!.house!; if (c.on) h.frozen = true; else { delete h.frozen; looseLook(h); } }
        this.refreshHouses(tiles);
        break;
      }
      case 'place': this.place(c.spots, c.freeze, c.free); break;
      case 'clutter': {
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        const key = c.tile * SLOTS + c.slot;
        const fill = c.kind !== null ? fillGap(this, c.kind, x, y, c.slot) : null;
        if (fill) {
          for (const t of fill.tiles) this.clutter.set(t * SLOTS + fill.slot, fill.kind);
          this.rev.clutter++;
          break;
        }
        const old = this.clutter.get(key);
        if (c.kind === null && old && itemRule(this, old)?.cut === 'gap') {
          // Schodiště přes širší mezeru je jedna stavba.
          for (const [i, j] of gapOf(this, x, y, true, c.slot)?.tiles ?? []) { const k = this.tile(i, j) * SLOTS + c.slot; if (k !== key && this.clutter.get(k) === old) this.clutter.delete(k); }
        }
        if (c.kind !== null) {
          const why = clutterProblem(this, c.kind, x, y, c.slot);
          if (why) { this.events.push({ tile: c.tile, text: why }); break; }
          const pier = pierAt(this, x, y);
          if (c.slot >= CENTER) for (let s = CENTER; s < SLOTS; s++) this.clutter.delete(c.tile * SLOTS + s);
          this.clutter.set(key, c.kind);
          if (pier !== pierAt(this, x, y)) this.tidyStone([c.tile]);
        } else if (!this.clutter.delete(key)) break;
        this.rev.clutter++;
        this.tidyEdges(x - 1, y - 1, x + 1, y + 1);
        break;
      }
      case 'fence': {
        const rule = c.kind === null ? null : itemRule(this, c.kind);
        if (rule !== null && rule?.place !== 'edge') break;
        for (const e of c.edges) {
          if (c.kind === null) { if (this.fences.delete(e)) this.rev.clutter++; continue; }
          const { x, y, d } = edgeAt(this, e);
          const why = fenceProblem(this, x, y, d, c.kind);
          if (why) { this.events.push({ tile: this.tile(x, y), text: why }); continue; }
          if (this.fences.get(e) === c.kind) continue;
          this.fences.set(e, c.kind);
          this.rev.clutter++;
        }
        break;
      }
      case 'field': {
        const k = c.crop === null ? 0 : this.cropIds.indexOf(c.crop) + 1;
        if (c.crop !== null && k === 0) break;
        const sown: [number, string][] = [];
        for (const t of c.tiles) {
          // Znovu oseté pole začíná s plnou úrodou.
          if (k > 0 && this.fields[t] === k && this.worn.delete(t)) this.rev.clutter++;
          if (this.fields[t] === k) continue;
          const why = k === 0 || this.fields[t]! > 0 ? null : fieldProblem(this, t % this.w, Math.floor(t / this.w));
          if (why) { this.events.push({ tile: t, text: why }); continue; }
          this.fields[t] = k;
          this.worn.delete(t); this.ashes.delete(t);
          if (k === 0 || onTerraces(this, c.crop)) bareField(this.rules, t, this.clutter);
          if (k > 0) sown.push([t, c.crop!]);
          this.rev.clutter++;
        }
        if (c.dress) dressFields(this.rules, this.climate.season, sown, this.clutter);
        break;
      }
      case 'camp': {
        const why = c.do === 'pitch' ? pitch(this, c.tiles, c.kind, c.turn, c.gear) : c.do === 'strike' ? strike(this, c.tiles) : c.do === 'turn' ? turnTent(this, c.tiles[0]!) : c.do === 'tidy' ? tidyCamp(this, c.tiles) : c.do === 'equip' ? equip(this, c.tiles, c.land) : null;
        if (why) this.events.push({ tile: c.tiles[0] ?? 0, text: why });
        break;
      }
      case 'furnish': case 'tidy': {
        const area = { x0: Math.max(1, Math.min(c.x0, c.x1)), y0: Math.max(1, Math.min(c.y0, c.y1)), x1: Math.min(this.w - 2, Math.max(c.x0, c.x1)), y1: Math.min(this.h - 2, Math.max(c.y0, c.y1)) };
        if (c.type === 'furnish') furnish(this, area, c);
        else for (let y = area.y0; y <= area.y1; y++) for (let x = area.x0; x <= area.x1; x++) { this.clearClutter(x, y); this.clearTrims(x, y); }
        this.rev.clutter++;
        break;
      }
      case 'build': {
        // Zarovnaná hradba drží výšku podle prvního dílku, na kterém se začala stavět.
        const start = c.tiles[0] ?? 0;
        const wish = c.structure === 'wall' && c.spec?.align && c.spec.level === undefined ? { ...c.spec, level: startLevel(this, start % this.w, Math.floor(start / this.w), c.tiles.length === 1) } : c.spec;
        for (const t of c.tiles) {
          const x = t % this.w;
          const y = Math.floor(t / this.w);
          if (c.structure === 'house') { if (this.buildHouse(t, c.spec ?? {}, c.ruined ?? false, c.free)) continue; break; }
          const spec = this.completeSpec(c.structure, x, y, wish);
          const tiles = this.placement(c.structure, spec, x, y, c.ruined);
          if (!tiles) {
            if (c.structure === 'bridge') this.events.push({ tile: t, text: bridgeProblem(this, x, y, spec.size, spec.dir) });
            const span = this.viaductAt(x, y);
            if (span && !this.structures[t]) this.events.push({ tile: t, text: c.structure !== 'wall' ? 'Na mostě může stát jen hradba nebo dům na jeho kraji.' : this.wallProblem(span, x, y, spec) ?? 'Na mostě někdo stojí.' });
            continue;
          }
          const before = this.structures[t];
          // Stejná zeď se nestaví znovu, platí se jen přidaný ochoz. Ten zůstane na své straně.
          const same = c.structure === 'wall' && before?.type === 'wall' && !before.ruined && before.kind === spec.kind && before.thick === spec.thick && before.high === spec.high;
          if (!this.pay(!same ? costOf(this.rules, c.structure, spec, raiseOf(this, x, y, spec.level)) : [...(spec.gallery && !before.gallery ? Object.entries(this.rules.buildings.gallery.cost) : []), ...this.raiseCost(t, spec.level)], c.free, t)) break;
          if (spec.inner !== undefined && before?.inner !== undefined) spec.inner = before.inner;
          const auto = (c.structure === 'tower' || c.structure === 'gate') && (c.spec?.auto ?? true);
          const round = c.spec?.round ?? spec.size !== 2;
          const ruined = c.structure === 'tower' && (c.ruined ?? false);
          for (const p of tiles) {
            const old = this.structures[p];
            if (old && old.type !== 'wall') this.removeStructure(p);
            if (this.trees[p]!.length > 0) { this.trees[p] = []; this.rev.trees++; }
            const culvert = c.structure === 'wall' && this.over[p] === 0 && (c.culvert ?? old?.culvert ?? false);
            this.structures[p] = { ...spec, type: c.structure, ruined, wet: 0, open: c.structure === 'bridge', culvert, auto, round, ...(c.structure === 'wall' && old?.type === 'wall' && old.vines ? { vines: old.vines } : {}), door: c.spec?.door ?? DOOR_AUTO, ...(c.spec?.roof !== undefined && canRoof(c.structure, spec.size) ? { roof: c.spec.roof } : {}), at: [(p % this.w) - x, Math.floor(p / this.w) - y] };
          }
          for (const p of tiles) this.changedStructure(p % this.w, Math.floor(p / this.w));
          for (const p of tiles) this.followWalls(p % this.w, Math.floor(p / this.w));
        }
        orientInner(this, c.tiles);
        break;
      }
      case 'span': {
        const { span, tiles, cost, problem, old } = planSpan(this, this.rules, c.kind, c.x0, c.y0, c.x1, c.y1, c.end);
        const tile = this.tile(c.x0, c.y0);
        if (!span) { this.events.push({ tile, text: problem ?? 'Sem se most nevejde.' }); break; }
        if (!this.pay(cost, c.free, tile)) break;
        for (const [x, y] of tiles) { const t = this.tile(x, y); if (this.trees[t]!.length > 0) { this.trees[t] = []; this.rev.trees++; } }
        // Prodloužený most zůstane v seznamu na svém místě.
        const at = old ? this.viaducts.indexOf(old) : this.viaducts.length;
        this.setViaducts([...this.viaducts.slice(0, at), span, ...this.viaducts.slice(at + 1)]);
        this.refreshSpan(this.viaducts[at]!);
        break;
      }
      case 'draw': {
        const x = c.tile % this.w;
        const y = Math.floor(c.tile / this.w);
        const v = this.viaductAt(x, y);
        if (!v || (v.draw >= 0) === c.on) { if (v && c.on) this.events.push({ tile: c.tile, text: 'Most už jeden padací díl má.' }); break; }
        const i = c.on ? sliceOf(v, x, y) : v.draw;
        if (c.on && v.end && i === (v.end.at === 1 ? v.len - 1 : 0)) { this.events.push({ tile: c.tile, text: 'Volný konec mostu padací být nemůže.' }); break; }
        const slice = spanTiles(this.spanRule(v), v).filter(([px, py]) => sliceOf(v, px, py) === i);
        if (slice.some(([px, py]) => this.structureAt(px, py))) { this.events.push({ tile: c.tile, text: 'Na padacím dílu mostu nesmí nic stát.' }); break; }
        if (c.on && towerAt(v, x, y)) { this.events.push({ tile: c.tile, text: 'Tady stojí mostní věž.' }); break; }
        if (c.on && !this.pay(costOf(this.rules, 'bridge', this.completeSpec('bridge', x, y, { dir: v.dir })), c.free, c.tile)) break;
        v.draw = c.on ? i : -1;
        v.open = true;
        this.refreshSpan(v);
        break;
      }
      case 'bridgeTower': {
        const x = c.tile % this.w;
        const y = Math.floor(c.tile / this.w);
        const v = this.viaductAt(x, y);
        const say = (text: string): void => { this.events.push({ tile: c.tile, text }); };
        if (!v) { if (c.on) say('Mostní věž patří na most přes údolí.'); break; }
        const old = towerAt(v, x, y);
        const i = sliceOf(v, x, y);
        const high = c.high > 0 ? 1 : 0;
        if (c.on ? old?.high === high : !old) break;
        if (c.on && !old) {
          if (i === v.draw) { say('Na padacím dílu mostu věž stát nemůže.'); break; }
          if (spanTiles(this.spanRule(v), v).some(([px, py]) => sliceOf(v, px, py) === i && this.structureAt(px, py))) { say('Tady už na mostě něco stojí.'); break; }
          if (this.deckTaken(v, x, y, true)) { say('Na mostě někdo stojí.'); break; }
          const planned: Viaduct = { ...v, towers: [...v.towers, { i, high, open: true }] };
          if (this.units.some((u) => {
            const [ux, uy] = [Math.floor(u.x), Math.floor(u.y)];
            return !u.up && this.viaductAt(ux, uy) === v && sliceOf(v, ux, uy) === i && !clearBelow(this, this.spanRule(v), planned, ux, uy);
          })) { say('Pod mostem někdo stojí, zesílený pilíř by ho zazdil.'); break; }
        }
        if (c.on && !this.pay(bridgeTowerCost(this.spanRule(v), high), c.free, c.tile)) break;
        const roof = c.roof === undefined ? {} : { roof: c.roof };
        if (old && c.on) Object.assign(old, { high, ...roof });
        else v.towers = c.on ? [...v.towers, { i, high, open: true, ...roof }].sort((a, b) => a.i - b.i) : v.towers.filter((t) => t !== old);
        this.refreshSpan(v); // pod věží stojí zesílený pilíř
        break;
      }
      case 'merlon': {
        if (c.merlon !== null && !Object.hasOwn(MERLONS, c.merlon)) break;
        for (const t of c.tiles) {
          const s = this.structures[t];
          if (!s || (s.type !== 'wall' && s.type !== 'tower' && s.type !== 'gate')) continue;
          for (const p of this.group(t)) { const o = this.structures[p]!; if (c.merlon === null) delete o.merlon; else o.merlon = c.merlon; }
        }
        this.rev.structures++;
        break;
      }
      case 'roof': {
        const s = this.structures[c.tile];
        if (s) {
          if (!canRoof(s.type, s.size) || s.ruined) break;
          for (const p of this.group(c.tile)) this.structures[p]!.roof = c.on;
        } else {
          const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
          const v = this.viaductAt(x, y);
          const tower = v && towerAt(v, x, y);
          if (!tower) break;
          tower.roof = c.on;
        }
        this.rev.structures++;
        break;
      }
      case 'gate': {
        const span = this.structures[c.tile] ? null : this.viaductAt(c.tile % this.w, Math.floor(c.tile / this.w));
        if (span) {
          const [px, py] = [c.tile % this.w, Math.floor(c.tile / this.w)];
          const tower = towerAt(span, px, py);
          if (tower) {
            if (tower.open === c.open) break;
            if (!c.open && this.deckTaken(span, px, py, true)) { this.events.push({ tile: c.tile, text: 'V bráně někdo stojí.' }); break; }
            tower.open = c.open;
            this.rev.structures++;
            break;
          }
          if (sliceOf(span, px, py) !== span.draw || span.open === c.open) break;
          if (!c.open && this.deckTaken(span, px, py, true)) { this.events.push({ tile: c.tile, text: 'Na mostě někdo stojí.' }); break; }
          span.open = c.open;
          this.rev.structures++;
          break;
        }
        const s = this.structures[c.tile];
        if (!s || (s.type !== 'gate' && s.type !== 'bridge')) break;
        const x = (c.tile % this.w) - s.at[0];
        const y = Math.floor(c.tile / this.w) - s.at[1];
        const main = this.structureAt(x, y);
        if (!main || main.open === c.open) break;
        if (main.type === 'bridge' && this.units.some((u) => (u.up ?? false) === (main.size === 1) && Math.floor(u.x) === x && Math.floor(u.y) === y)) {
          this.events.push({ tile: c.tile, text: c.open ? 'Pod mostem někdo stojí.' : 'Na mostě někdo stojí.' });
          break;
        }
        const passages = this.group(c.tile).filter((p) => p === this.tile(x, y) || isPassage(this.structures[p]!) || isGateSide(this.structures[p]!));
        if (main.type === 'gate' && !c.open && this.units.some((u) => !u.up && passages.includes(this.tile(Math.floor(u.x), Math.floor(u.y))))) {
          this.events.push({ tile: c.tile, text: 'V bráně někdo stojí.' });
          break;
        }
        if (c.open && this.walkwayTaken(c.tile)) { this.events.push({ tile: c.tile, text: 'Na lávce vrat někdo stojí.' }); break; }
        if (main.type === 'gate' && !c.open && (main.dent ?? 0) >= 1) { this.events.push({ tile: c.tile, text: SMASHED }); break; }
        for (const p of passages) this.structures[p]!.open = c.open;
        for (const p of passages) this.changedStructure(p % this.w, Math.floor(p / this.w));
        break;
      }
      case 'houseDoor': {
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        const h = this.structures[c.tile]?.house;
        const why = doorProblem(this, x, y, c.side, c.floor);
        if (!h || (c.kind !== null && why)) { this.events.push({ tile: c.tile, text: why ?? 'Dveře se dávají do domu.' }); break; }
        if (c.kind === 'slepa' && inBody(churchBody(this, unitTiles(this, x, y)), x, y)) { this.events.push({ tile: c.tile, text: 'Okna kostelní lodi se zazdít nedají.' }); break; }
        const doors = (h.doors ?? []).filter((e) => e.d !== c.side || e.k !== c.floor);
        if (c.kind !== null) doors.push({ d: c.side, k: c.floor, kind: c.kind, ...(c.shape !== undefined && Object.hasOwn(shapesOf(c.kind), c.shape) ? { shape: c.shape } : {}) });
        if (doors.length > 0) h.doors = doors.sort((a, b) => a.k - b.k || a.d - b.d); else delete h.doors;
        this.rev.structures++;
        break;
      }
      case 'vine': {
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        if (c.side < 0) {
          const key = arborSlot(this, x, y);
          if (key < 0) { this.events.push({ tile: c.tile, text: 'Tady žádné loubí není.' }); break; }
          this.clutter.set(key, c.kind === null ? BARE_ARBOR : ARBOR + c.kind);
          this.rev.clutter++;
          break;
        }
        const s = this.structures[c.tile];
        const h = s?.house ?? s;
        const why = h && c.kind === null ? null : vineProblem(this, x, y, c.side);
        if (!h || why) { this.events.push({ tile: c.tile, text: why! }); break; }
        const vines = (h.vines ?? []).filter((v) => v.d !== c.side);
        if (c.kind !== null) vines.push({ d: c.side, kind: c.kind });
        if (vines.length > 0) h.vines = vines.sort((a, b) => a.d - b.d); else delete h.vines;
        this.rev.structures++;
        break;
      }
      case 'trim': {
        if (c.what === 'popinavka') { this.perform({ type: 'vine', tile: c.tile, side: c.side, kind: null }); break; }
        if (!this.structures[c.tile]?.house || isGone(this.structures[c.tile]!.house, c.what, c.side)) break;
        // Mola a věci na rybníku platí pro celý dům, jinak by si je hned postavil o čtverec vedle.
        const whole = c.what === 'molo' || c.what === 'pramice' || c.what === 'rybnik';
        for (const [x, y] of whole ? unitTiles(this, c.tile % this.w, Math.floor(c.tile / this.w)) : [[c.tile % this.w, Math.floor(c.tile / this.w)] as const]) { const h = this.structureAt(x, y)!.house!; h.gone = (h.gone ?? 0) | trimBit(c.what, c.side); }
        this.rev.structures++;
        if (c.what === 'molo' || c.what === 'rybnik') this.updateShores(true);
        break;
      }
      case 'cut': {
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        const h = this.structures[c.tile]?.house;
        const old = cutAt(this, x, y, c.floor);
        const why = old ? null : cutProblem(this, x, y, c.floor);
        if (!h || (c.on ? why !== null : !old)) { if (c.on) this.events.push({ tile: c.tile, text: why ?? 'Vyříznout jde jen blok domu.' }); break; }
        if (!c.on && !this.pay(floorCost(this.rules, h.floors[c.floor]!), c.free ?? true, c.tile)) break;
        const cuts = (h.cuts ?? []).filter((e) => e.k !== c.floor);
        if (c.on) cuts.push({ k: c.floor, ...(c.look ? { look: c.look } : {}), ...(c.extras ? { extras: [...c.extras] } : {}) });
        if (cuts.length > 0) h.cuts = cuts.sort((a, b) => a.k - b.k); else delete h.cuts;
        // Dveře zmizí i se zdí.
        const doors = h.doors?.filter((e) => e.k !== c.floor);
        if (c.on && h.doors) { if (doors!.length > 0) h.doors = doors!; else delete h.doors; }
        this.refreshHouses(unitTiles(this, x, y));
        break;
      }
      case 'dress':
        for (const t of c.tiles) {
          const s = this.structures[t];
          if (s?.type !== 'house' || s.ruined) continue;
          for (const [x, y] of unitTiles(this, t % this.w, Math.floor(t / this.w))) {
            const h = this.structureAt(x, y)!.house!;
            if (c.craft !== undefined && h.craft !== (c.craft ?? undefined) && (c.craft === null || c.craft === NO_CRAFT || this.rules.houses.crafts[c.craft]?.rank === this.rules.houses.styles[h.style]!.rank)) {
              if (c.craft === null) delete h.craft; else h.craft = c.craft;
              this.rev.structures++;
            }
            if (c.eaves !== undefined && h.eaves !== (c.eaves ?? undefined)) {
              if (c.eaves === null) delete h.eaves; else h.eaves = c.eaves;
              this.rev.structures++;
            }
            if (c.roofing !== undefined && h.roofing !== (c.roofing ?? undefined)) {
              if (c.roofing === null) delete h.roofing; else h.roofing = c.roofing;
              this.rev.structures++;
            }
            if (c.details !== undefined && JSON.stringify(h.details) !== JSON.stringify(c.details ?? undefined)) {
              const wish = c.details === null ? undefined : cleanDetails(c.details);
              if (wish === undefined) delete h.details; else h.details = wish;
              this.rev.structures++;
            }
            for (const f of HOUSE_FLAGS) {
              const v = c[f];
              if (v === undefined || h[f] === (v ?? undefined)) continue;
              if (v === null) delete h[f]; else h[f] = v;
              this.rev.structures++;
            }
          }
        }
        break;
      case 'plaster': {
        const { styles, plasters } = this.rules.houses;
        if (c.plaster !== null && c.plaster !== NO_PLASTER && !plasters[c.plaster]) break;
        for (const t of c.tiles) {
          const s = this.structures[t];
          if (s?.type !== 'house' || s.ruined || !styles[s.house!.style]!.plaster) continue;
          for (const [x, y] of unitTiles(this, t % this.w, Math.floor(t / this.w))) {
            const h = this.structureAt(x, y)!.house!;
            if (h.plaster === (c.plaster ?? undefined)) continue;
            if (c.plaster === null) delete h.plaster; else h.plaster = c.plaster;
            this.rev.structures++;
          }
        }
        break;
      }
      case 'material': {
        const s = this.structures[c.tile];
        if (!s || (s.type !== 'tower' && s.type !== 'gate')) break;
        const kind = (c.auto ? this.wallKindAt(c.tile) : c.kind) ?? s.kind;
        if (!this.rules.walls[kind]) break;
        if (kind !== s.kind && !this.pay(costOf(this.rules, s.type, { ...s, kind }), c.free, c.tile)) break;
        for (const p of this.group(c.tile)) this.structures[p]!.auto = c.auto;
        if (kind !== s.kind) this.setKind(c.tile, kind);
        break;
      }
      case 'tower': {
        const s = this.structures[c.tile];
        if (s?.type !== 'tower') break;
        const round = c.round ?? s.round;
        const door = c.door ?? s.door;
        if (!Number.isInteger(door) || door < DOOR_NONE || door > (s.size === 2 ? 7 : 3)) break;
        // Vchod se probourá zadarmo, jiný tvar znamená věž přestavět.
        if (round !== s.round && !this.pay(costOf(this.rules, 'tower', s), c.free, c.tile)) break;
        for (const p of this.group(c.tile)) Object.assign(this.structures[p]!, { round, door });
        this.setKind(c.tile, s.kind);
        break;
      }
      case 'walkway': {
        const s = this.structures[c.tile];
        if (!s || !isWaterGate(s)) { this.events.push({ tile: c.tile, text: 'Lávka patří na vodní bránu.' }); break; }
        if ((s.walkway ?? false) === c.on) break;
        if (!c.on && this.walkwayTaken(c.tile)) { this.events.push({ tile: c.tile, text: 'Na lávce vrat někdo stojí.' }); break; }
        if (c.on && !this.pay(walkwayCost(this.rules, s.size), c.free, c.tile)) break;
        const tiles = this.group(c.tile);
        for (const p of tiles) { if (c.on) this.structures[p]!.walkway = true; else delete this.structures[p]!.walkway; }
        for (const p of tiles) this.changedStructure(p % this.w, Math.floor(p / this.w));
        break;
      }
      case 'culvert': {
        const s = this.structures[c.tile];
        if (s?.type !== 'wall') { this.events.push({ tile: c.tile, text: 'Propustek patří do hradby.' }); break; }
        if (this.over[c.tile] !== 0) { this.events.push({ tile: c.tile, text: 'Pod mostem voda proteče i bez propustku.' }); break; }
        if (s.culvert === c.on) break;
        s.culvert = c.on;
        this.changedStructure(c.tile % this.w, Math.floor(c.tile / this.w));
        break;
      }
      case 'wallHigh':
        for (const t of c.tiles) {
          const s = this.structures[t];
          if (s?.type !== 'wall' || s.high === c.high || HEIGHTS[c.high] === undefined) continue;
          s.high = c.high;
          this.trimWall(s);
          this.changedStructure(t % this.w, Math.floor(t / this.w));
        }
        for (const t of c.tiles) this.followWalls(t % this.w, Math.floor(t / this.w));
        break;
      case 'wallExtras': {
        if (c.flip) for (const [t, inner] of flipInner(this, c.tiles)) { this.structures[t]!.inner = inner; this.changedStructure(t % this.w, Math.floor(t / this.w)); }
        for (const t of c.tiles) {
          const s = this.structures[t];
          if (s?.type !== 'wall' || s.ruined) continue;
          const want = wallExtras(this.rules.walls[s.kind]!, { thick: s.thick, high: s.high, gallery: c.gallery ?? (c.inner ? true : s.gallery), inner: c.inner === undefined ? s.inner : c.inner ? s.inner ?? INNER_AUTO : undefined, loops: c.loops ?? s.loops, crenel: c.crenel ?? s.crenel });
          const level = c.level === undefined ? s.level : c.level ?? undefined;
          if (c.tiles.length === 1 && (((c.gallery || c.inner) && !want.gallery) || (c.loops && !want.loops) || (c.crenel && !want.crenel))) { this.events.push({ tile: t, text: c.gallery || c.inner ? 'Dřevěný ochoz patří na tenkou hradbu, silnější má vlastní.' : c.loops ? 'Střílny patří do kamenné nebo cihlové hradby, do palisády jen nad ochoz.' : 'Cimbuří patří na tenkou kamennou nebo cihlovou hradbu.' }); continue; }
          if (!want.gallery === !s.gallery && want.inner === s.inner && !want.loops === !s.loops && !want.crenel === !s.crenel && level === s.level) continue;
          if (!this.pay([...(want.gallery && !s.gallery ? Object.entries(this.rules.buildings.gallery.cost) : []), ...this.raiseCost(t, level)], c.free, t)) break;
          for (const key of ['gallery', 'inner', 'loops', 'crenel', 'level'] as const) delete s[key];
          Object.assign(s, want, level === undefined ? {} : { level });
          this.changedStructure(t % this.w, Math.floor(t / this.w));
        }
        for (const t of c.tiles) this.followWalls(t % this.w, Math.floor(t / this.w));
        orientInner(this, c.tiles);
        break;
      }
      case 'wallRules': {
        if (validateWalls(c.walls).length > 0) break;
        const walls = structuredClone(c.walls);
        for (const x of Object.values(walls)) for (const r of Object.keys(x.cost)) if (!this.rules.resources[r]) delete x.cost[r];
        this.rules = { ...this.rules, walls };
        const first = Object.keys(walls)[0]!;
        for (const s of this.structures) if (s) { if (!walls[s.kind]) s.kind = first; this.trimWall(s); }
        orientInner(this, this.structures.keys());
        this.refreshBed(0, 0, this.w - 1, this.h - 1);
        this.rev.structures++;
        break;
      }
      case 'tree': {
        if (!this.isLand(c.tile % this.w, Math.floor(c.tile / this.w))) break;
        if (c.species !== null && !this.rules.trees[c.species]) break;
        const all = Object.keys(this.rules.trees).filter((id) => ['broadleaf', 'conifer'].includes(this.rules.trees[id]!.kind));
        this.plantTree(c.tile, c.species ?? all[this.rng.int(all.length)]!, c.size, c.state, { forest: c.forest, water: c.water, shrink: c.shrink });
        break;
      }
      case 'replant':
        for (let t = 0; t < this.trees.length; t++) if (this.trees[t]!.length > 0) this.trees[t] = [];
        for (const [t, list] of c.trees) if (this.canStandTree(t)) this.trees[t] = list.filter((o) => this.rules.trees[o.species] && this.rootable(this.cellAt((t % this.w) + 0.5 + o.ox, Math.floor(t / this.w) + 0.5 + o.oy), o.species)).map((o) => ({ ...o }));
        this.rev.trees++;
        break;
      case 'rock':
        if (!this.isLand(c.tile % this.w, Math.floor(c.tile / this.w)) || this.structures[c.tile] || this.over[c.tile] !== 0) break;
        if (this.trees[c.tile]!.length > 0) { this.trees[c.tile] = []; this.rev.trees++; }
        this.rocks[c.tile] = c.amount;
        this.rev.rocks++;
        break;
      case 'raise':
        for (const v of c.verts) this.setLevel(v % (this.w + 1), Math.floor(v / (this.w + 1)), this.levels[v]! + c.delta);
        break;
      case 'level':
        for (let y = Math.min(c.y0, c.y1); y <= Math.max(c.y0, c.y1); y++) {
          for (let x = Math.min(c.x0, c.x1); x <= Math.max(c.x0, c.x1); x++) this.setLevel(x, y, c.level);
        }
        break;
      case 'sculpt': this.setLevels(c.verts, c.levels); break;
      case 'soil': {
        const k = this.soilIds.indexOf(c.soil);
        if (k < 0) break;
        for (const t of c.tiles) {
          const x = t % this.w;
          const y = Math.floor(t / this.w);
          if (!this.isLand(x, y) || this.soils[t] === k) continue;
          this.soils[t] = k;
          this.refreshTileBed(x, y);
          this.rev.soils++;
        }
        break;
      }
      case 'road': {
        const k = c.road === null ? 0 : this.roadIds.indexOf(c.road) + 1;
        if (k === 0 && c.road !== null) break;
        const laid = k > 0 && this.rules.roads[c.road!]!.look === 'mosaic' ? this.mosaicSlot(c.mosaic ?? DEFAULT_MOSAIC) : 0;
        if (laid < 0) { this.events.push({ tile: c.tiles[0] ?? 0, text: `Na mapě už je ${MAX_MOSAICS} různých mozaik, další vzor se nevejde.` }); break; }
        for (const t of c.tiles) {
          if (!this.isLand(t % this.w, Math.floor(t / this.w)) || (this.roads[t] === k && this.inlay[t] === laid)) continue;
          this.roads[t] = k;
          this.inlay[t] = laid;
          this.rev.roads++;
        }
        const quays = quayLevels(this, c.tiles, c.quay ?? 'auto', c.quayLevel ?? null);
        for (const t of c.tiles) if (this.isLand(t % this.w, Math.floor(t / this.w))) this.setQuay(t, quays.get(t) ?? NO_QUAY);
        if (quays.size > 0) this.pushWater([...quays.keys()]);
        const near = new Set(c.tiles.flatMap((t) => [t, t - 1, t + 1, t - this.w, t + this.w]));
        if (this.tidyStone(near) > 0) this.events.push({ tile: c.tiles[0] ?? 0, text: 'Kamenné věci na prknech nestojí, zmizely.' });
        break;
      }
      case 'quay':
        for (const t of c.tiles) if (c.level === null) this.setQuay(t, NO_QUAY); else for (const [q, v] of quayLevels(this, [t], 'on', c.level)) this.setQuay(q, v);
        if (c.level !== null) this.pushWater(c.tiles.filter((t) => this.quays[t] !== NO_QUAY));
        break;
      case 'treeSet': {
        const tree = this.trees[c.tile]?.[c.index];
        if (!tree) break;
        if (c.remove) this.trees[c.tile]!.splice(c.index, 1);
        else {
          if (c.size !== undefined) tree.size = Math.min(3, Math.max(0, Math.round(c.size)));
          if (c.state !== undefined) { tree.state = c.state; delete tree.burnt; }
          if (c.burnt) { tree.state = 'dead'; tree.burnt = true; }
          if (c.forest !== undefined) { if (c.forest) tree.forest = true; else delete tree.forest; }
        }
        this.rev.trees++;
        break;
      }
      case 'soilRules': {
        if (validateSoils(c.soils).length > 0) break;
        // Čtverce si drží svůj povrch podle názvu v JSON; smazaný se změní na první v seznamu.
        const was = this.soilIds;
        this.rules = { ...this.rules, soils: structuredClone(c.soils) };
        this.soilIds = Object.keys(c.soils);
        for (let t = 0; t < this.soils.length; t++) this.soils[t] = Math.max(0, this.soilIds.indexOf(was[this.soils[t]!]!));
        this.refreshBed(0, 0, this.w - 1, this.h - 1);
        this.rev.soils++;
        break;
      }
      case 'unitRules':
        this.army.refit(() => { this.rules = { ...this.rules, units: tune(this.baseUnits, c.units), combat: tuneCare(this.baseCombat, c.units) }; });
        this.rev.units++;
        break;
      case 'climate':
        if (c.change.season && c.change.season !== this.climate.season) this.turnSeason(c.change.season);
        this.climate = climateOf({ ...this.climate, ...c.change });
        if (this.climate.season !== 'winter' && this.trodden) { this.tracks.fill(0); this.trodden = false; }
        break;
      case 'ignite': {
        let why: string | null = null;
        let any = false;
        for (const t of c.tiles) {
          if (!this.isLand(t % this.w, Math.floor(t / this.w))) { why ??= 'Moře nehoří.'; continue; }
          const problem = this.kindle().ignite(t);
          if (problem) why ??= problem; else any = true;
        }
        if (any) this.rev.fire++; else if (why) this.events.push({ tile: c.tiles[0]!, text: why });
        break;
      }
      case 'quench':
        if (this.fire && (c.tiles ? this.fire.quench(c.tiles) : this.fire.quenchAll()) > 0) this.rev.fire++;
        break;
      case 'source': {
        const x = c.tile % this.w;
        const y = Math.floor(c.tile / this.w);
        if (!this.isLand(x, y) || this.structures[c.tile]) break;
        this.sources = this.sources.filter((s) => s.x !== x || s.y !== y);
        this.sources.push({ x, y, rate: c.rate });
        this.rev.sources++;
        break;
      }
      case 'lake': {
        const p = this.lakeAt(c.tile, c.level);
        if (typeof p === 'string') { this.events.push({ tile: c.tile, text: p }); break; }
        pour(this.water, p);
        this.forgetLakes(p.tiles);
        this.lakes.push({ x: c.tile % this.w, y: Math.floor(c.tile / this.w), level: Math.round(p.level * 1000) / 1000 });
        this.poured = ++this.rev.lakes;
        this.events.push({ tile: c.tile, text: `Jezero má ${short(p.volume)} krychlí vody a hladinu ve výšce ${short(p.level)}.${p.lowered ? ' Výš ji břeh neudrží.' : ''}` });
        break;
      }
      case 'drain': {
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        const text = (t: string): void => { this.events.push({ tile: c.tile, text: t }); };
        if (this.sources.some((s) => s.x === x && s.y === y)) { this.perform({ type: 'dry', tile: c.tile }); text('Pramen je pryč.'); break; }
        const from: number[] = [];
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) from.push((y * SUB + j) * this.water.nx + x * SUB + i);
        const { volume, cells } = drain(this.basin, from);
        if (volume <= 0.001) { text('Tady voda není.'); break; }
        this.forgetLakes(cells.map((i) => this.tileOfCell(i)));
        this.poured = ++this.rev.lakes;
        text(`Vypuštěno ${short(volume)} krychlí vody.`);
        break;
      }
      case 'refill':
        dryOut(this.water);
        if (c.empty) this.lakes = []; else { this.pourMap(); this.pourLakes(); }
        resetBalance(this.water);
        this.poured = ++this.rev.lakes;
        break;
      case 'dry':
        this.sources = this.sources.filter((s) => this.tile(s.x, s.y) !== c.tile);
        this.rev.sources++;
        break;
      case 'erase':
        if (c.clutterOnly) {
          for (const t of c.tiles) {
            const [x, y] = [t % this.w, Math.floor(t / this.w)];
            if (!this.isLand(x, y)) continue;
            if (this.clearClutter(x, y)) this.rev.clutter++;
            this.clearTrims(x, y);
          }
          break;
        }
        for (const t of c.tiles) this.erase(t, c.whole);
        for (const t of c.tiles) this.followWalls(t % this.w, Math.floor(t / this.w));
        break;
      case 'enter': {
        const u = this.units.find((v) => v.id === c.unit);
        if (!u) break;
        const [x, y] = [c.tile % this.w, Math.floor(c.tile / this.w)];
        const home = homeAt(this, x, y);
        const say = (text: string): void => { this.events.push({ tile: c.tile, text }); };
        if (rolls(this.rules.units[u.kind]!)) { say(NO_RIDE); break; }
        this.army.quit(u);
        if (!home) { say(this.structures[c.tile]?.type === 'house' ? 'V troskách se bydlet nedá.' : 'Tady žádný dům nestojí.'); break; }
        const spot = c.spot === undefined ? null : this.freeSpot(home, c.spot, u);
        // Z oddílu si na lodžii stoupnou, kolik se jich vejde, ostatní zůstanou uvnitř.
        if (c.spot !== undefined && spot === null && !this.army.squadOf(u.id)) { say('Na tomhle místě už někdo stojí.'); break; }
        if (u.home && this.homeOf(u) === home) { u.path = []; if (spot !== null) this.standAt(u, home, spot); break; }
        if (this.isFull(home, u)) { say(`Dům je plný, vejde se do něj ${home.capacity} lidí.`); break; }
        const goals = new Set(this.entries(home, this.rules.units[u.kind]!.maxWade).map((e) => e.node));
        if (u.roof) for (const t of home.hatches) goals.add(t + 2 * this.w * this.h);
        if (goals.size === 0) { say('Do domu se teď nedá vejít, dveře nemá nebo k nim nevede cesta.'); break; }
        const path = this.route(u, (n) => goals.has(n), x, y);
        if (!path) { say('K domu se nedá dojít.'); break; }
        this.goOut(u, path);
        u.job = { type: 'enter', tile: c.tile, ...(spot === null ? {} : { spot }) };
        break;
      }
      case 'dismiss': this.units = this.units.filter((u) => !c.units.includes(u.id)); break;
      case 'side': for (const u of this.units) if (c.units.includes(u.id)) this.army.setSide(u, c.side); break;
      case 'leave': {
        const u = this.units.find((v) => v.id === c.unit);
        if (!u?.home) break;
        const [x, y] = [u.home.tile % this.w, Math.floor(u.home.tile / this.w)];
        const path = this.route(u, (n) => this.structures[n % (this.w * this.h)]?.type !== 'house', x, y);
        if (!path) { this.events.push({ tile: u.home.tile, text: 'Z domu teď není kudy vyjít.' }); break; }
        this.goOut(u, path);
        u.job = { type: 'move' };
        break;
      }
      case 'recruit': {
        const kind = c.kind ?? Object.keys(this.rules.units)[0]!;
        const rule = this.rules.units[kind];
        if (!rule) break;
        if (this.units.length >= MAX_UNITS) { this.events.push({ tile: this.tile(c.x, c.y), text: `Víc než ${MAX_UNITS} lidí na mapě být nemůže.` }); break; }
        const n = this.units.length;
        const note: SoldierNote = { ...(c.side === undefined ? {} : { side: c.side }), ...(c.rank === undefined ? {} : { rank: c.rank }) };
        const sign = (): void => { if (this.units.length > n) this.army.enlist(this.units.at(-1)!, note); };
        if (c.place) {
          const men = c.squad && rule.ranks ? Math.min(SQUAD, MAX_UNITS - n) : 1;
          for (let i = 0; i < men; i++) {
            const [before, said] = [this.units.length, this.events.length];
            this.settle(kind, Math.floor(c.x), Math.floor(c.y), c.place, note);
            if (this.units.length > before) continue;
            // Kolik se jich vejde, tolik jich je.
            if (i > 0) this.events.length = said;
            break;
          }
          if (c.squad && rule.engine && this.units.length > n) {
            // Obsluha se postaví kolem stroje.
            const said = this.events.length;
            const [ex, ey] = [Math.floor(this.units.at(-1)!.x), Math.floor(this.units.at(-1)!.y)];
            for (const [dx, dy] of AROUND) for (let i = 0; i < 9 && this.units.length <= n + rule.engine.crew[1] && this.units.length < MAX_UNITS; i++) { const before = this.units.length; this.settle(HANDS, ex + dx, ey + dy, { floor: 0 }, { side: note.side ?? 0, rank: 1 }); if (this.units.length === before) break; }
            this.events.length = said;
            this.army.order(this.units.slice(n).map((u) => u.id), { do: 'crew', on: true });
          } else if (this.units.length > n + 1) this.army.order(this.units.slice(n).map((u) => u.id), { do: 'form' });
          break;
        }
        let best: [number, number] | null = null;
        let least = Infinity;
        for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
          const far = Math.hypot(x - c.x, y - c.y) + (this.units.some((u) => Math.floor(u.x) === x && Math.floor(u.y) === y) ? 1.5 : 0);
          if (far < least && !rule.ship && this.walkable(x, y, rule.maxWade)) { least = far; best = [x, y]; }
        }
        if (best) this.units.push({ id: this.nextUnit++, kind, x: best[0] + 0.5, y: best[1] + 0.5, heading: [0, 1], path: [], job: { type: 'idle' }, working: false });
        sign();
        break;
      }
      case 'order': {
        const why = this.army.order(c.units, c.order, (cost) => {
          // Výstroj není stavba, krok zpět ji nevrací, proto se nepočítá mezi zaplacené.
          if (Object.entries(cost).some(([r, n]) => (this.stock[r] ?? 0) < n)) return false;
          for (const [r, n] of Object.entries(cost)) this.stock[r]! -= n;
          return true;
        });
        if (why) this.events.push({ tile: -1, text: why });
        break;
      }
      case 'march': {
        const why = c.charge ? this.army.charge(c.units, c.node) : this.army.march(c.units, c.node, c.facing ?? null, c.run ?? false);
        if (why) this.events.push({ tile: c.node % (this.w * this.h), text: why });
        break;
      }
      case 'move': {
        const u = this.units.find((v) => v.id === c.unit);
        if (!u) break;
        const wish = this.tile(c.x, c.y) + (c.roof ? 2 : c.up ? 1 : 0) * this.w * this.h;
        this.army.quit(u);
        if (!this.rides(u.kind, wish)) { this.events.push({ tile: this.tile(c.x, c.y), text: NO_RIDE }); break; }
        // Na plném čtverci nebo ochozu se postaví na nejbližší volné místo vedle.
        const goal = this.freePost(u, wish);
        if (goal === null) { this.events.push({ tile: this.tile(c.x, c.y), text: c.roof ? 'Na střeše už není místo.' : 'Na ochozu už není místo.' }); break; }
        const path = this.route(u, (n) => n === goal, goal % this.w, Math.floor((goal % (this.w * this.h)) / this.w));
        u.working = false;
        if (path) { this.goOut(u, path); u.job = { type: 'move' }; } else this.events.push({ tile: this.tile(c.x, c.y), text: 'Tam se nedá dojít.' });
        break;
      }
      case 'gather': {
        const u = this.units.find((v) => v.id === c.unit);
        if (!u) break;
        const what = this.rocks[c.tile]! > 0 ? 'rock' : 'tree';
        this.army.quit(u);
        if (!gathers(this.rules.units[u.kind]!)) { this.events.push({ tile: c.tile, text: `${this.rules.units[u.kind]!.name} netěží, pošli tam dělníka.` }); break; }
        if (what === 'tree' && !this.hasWood(c.tile)) break;
        if (!this.startGather(u, c.tile, what)) this.events.push({ tile: c.tile, text: 'K surovině se nedá dojít.' });
        break;
      }
    }
  }

  /** Zbourá celou stavbu, i když zabírá víc čtverců. */
  private removeStructure(t: number): void {
    const s = this.structures[t];
    if (!s) return;
    if (s.type === 'house') {
      const tiles = unitTiles(this, t % this.w, Math.floor(t / this.w));
      this.structures[t] = null;
      this.refreshHouses(tiles);
      return;
    }
    const ax = (t % this.w) - s.at[0];
    const ay = Math.floor(t / this.w) - s.at[1];
    for (const [ox, oy] of footprint(s.type, s.size, s.dir)) {
      const o = this.structureAt(ax + ox, ay + oy);
      if (o && o.type === s.type && o.at[0] === ox && o.at[1] === oy) { this.structures[this.tile(ax + ox, ay + oy)] = null; this.changedStructure(ax + ox, ay + oy); }
    }
  }

  private clearClutter(x: number, y: number): boolean {
    const t = this.tile(x, y);
    const any = hasClutter(this, t) || this.fields[t]! > 0 || SIDES.some((_, d) => this.fences.has(edgeKey(this, x, y, d)));
    for (let s = 0; s < SLOTS; s++) this.clutter.delete(t * SLOTS + s);
    for (let d = 0; d < 4; d++) this.fences.delete(edgeKey(this, x, y, d));
    this.fields[t] = 0;
    this.worn.delete(t);
    return any;
  }

  /** Uklidí i to, co si na čtverec přidaly domy samy: lavice u zdí, lodě a prádlo. Mola zůstanou, ta patří ke vchodu z vody. */
  private clearTrims(x: number, y: number): void {
    const clear = (i: number, j: number, sides: number[]): void => {
      const h = this.isLand(i, j) ? this.structureAt(i, j)?.house : undefined;
      if (!h) return;
      const gone = sides.reduce((g, d) => g | trimBit('doplnek', d) | trimBit('lod', d) | trimBit('pradlo', d) | trimBit('pramice', d), h.gone ?? 0);
      if (gone === h.gone) return;
      h.gone = gone;
      this.rev.structures++;
    };
    clear(x, y, [0, 1, 2, 3]);
    if (!this.structureAt(x, y)) SIDES.forEach(([dx, dy], d) => clear(x + dx, y + dy, [(d + 2) % 4]));
  }

  private erase(t: number, whole = false): void {
    const x = t % this.w;
    const y = Math.floor(t / this.w);
    if (!this.isLand(x, y)) return;
    if (this.structures[t]?.house?.frozen) { for (const [i, j] of unitTiles(this, x, y)) this.removeStructure(this.tile(i, j)); return; }
    // Na volném čtverci zmizí nejdřív drobnosti, ploty a pole.
    if (!this.structures[t] && !this.viaductAt(x, y) && this.clearClutter(x, y)) { this.rev.clutter++; return; }
    const s = this.structures[t];
    if (s?.type === 'house' && !s.ruined && !whole && s.house!.floors.length > this.rules.houses.styles[s.house!.style]!.minFloors) {
      s.house!.floors.pop();
      // Lodžie, která zůstane nahoře, se zazdí: jeden klik strhne vždy jen jedno podlaží.
      const cuts = s.house!.cuts?.filter((e) => e.k < s.house!.floors.length - 1);
      if (cuts?.length) s.house!.cuts = cuts; else delete s.house!.cuts;
      const doors = s.house!.doors?.filter((e) => e.k < s.house!.floors.length);
      if (doors?.length) s.house!.doors = doors; else delete s.house!.doors;
      this.refreshHouses(unitTiles(this, x, y));
      return;
    }
    // Z mostu se nejdřív strhne hradba nebo dům, teprve potom most.
    const bare = !s && !this.viaductAt(x, y) && this.trees[t]!.length === 0 && this.rocks[t] === 0 && !this.sources.some((o) => o.x === x && o.y === y);
    // Dlažba zmizí až z prázdného čtverce, aby se s kácením stromu nerozkopalo náměstí.
    if (bare) { this.apply({ type: 'road', tiles: [t], road: null }); return; }
    const span = this.structures[t] ? null : this.viaductAt(x, y);
    if (span && towerAt(span, x, y)) { this.apply({ type: 'bridgeTower', tile: t, on: false, high: 0, free: true }); return; }
    if (span) this.removeSpan(span);
    this.removeStructure(t);
    if (this.trees[t]!.length > 0) { this.trees[t] = []; this.rev.trees++; }
    if (this.rocks[t]! > 0) { this.rocks[t] = 0; this.rev.rocks++; }
    if (this.sources.some((s) => s.x === x && s.y === y)) {
      this.sources = this.sources.filter((s) => s.x !== x || s.y !== y);
      this.rev.sources++;
    }
  }

  route(u: Unit, goal: (node: number) => boolean, gx: number, gy: number): number[] | null {
    const wade = this.rules.units[u.kind]!.maxWade;
    const start = this.nodeOf(u);
    const roofs = 2 * this.w * this.h;
    // Domem se jde jen na jeho střechu a z ní, nikdy skrz.
    const [here, there] = [u.roof ? homeAt(this, Math.floor(u.x), Math.floor(u.y)) : this.homeOf(u), homeAt(this, gx, Math.floor(gy))];
    const climbs = new Map<number, number[]>();
    for (const h of new Set([here, there])) if (h) {
      const doors = this.entries(h, wade).map((e) => e.node);
      for (const t of h.hatches) { climbs.set(roofs + t, doors); if (h === there) for (const n of doors) climbs.set(n, [...(climbs.get(n) ?? []), roofs + t]); }
    }
    for (const [a, l] of this.army.siege.ramps(this.army.side(u)) ?? []) climbs.set(a, [...(climbs.get(a) ?? []), ...l]);
    const [tiles, rain] = [this.w * this.h, this.wetness];
    const terraces = this.army.careful(u) ? fieldsOf(this).terraces : null;
    const burning = this.fire?.lit ?? false;
    const pay = (k: number, cost: number): number => (k >= tiles ? cost : cost / footing(this, k, rain) + (terraces ? toll(terraces, k) : 0)) + (burning && this.heatAt(k) > 0 ? FIRE_TOLL : 0);
    const from = (node: number): number[] | null => findPath(this.w, this.h, node, goal, gx, gy, rolls(this.rules.units[u.kind]!) ? (n, visit) => this.steps(n, wade, (k, cost) => { if (this.rides(u.kind, k)) visit(k, pay(k, cost)); }) : (n, visit) => { this.steps(n, wade, (k, cost) => visit(k, pay(k, cost))); for (const c of climbs.get(n) ?? []) visit(c, 4); }, gx < 0 ? 0 : 1 / fastest(this.rules.combat));
    // Z domu se vychází kterýmikoli dveřmi, rozhodne nejkratší cesta. Kdo stojí na prahu, je na tom stejně.
    const home = this.homeOf(u) ?? (u.up || this.walkable(Math.floor(u.x), Math.floor(u.y), wade) ? null : homeAt(this, Math.floor(u.x), Math.floor(u.y)));
    if (!home) return from(start);
    let best: number[] | null = null;
    for (const e of this.entries(home, wade)) {
      const rest = from(e.node);
      if (rest && (!best || rest.length + 1 < best.length)) best = [e.node, ...rest];
    }
    for (const t of home.hatches) {
      const rest = from(roofs + t);
      if (rest && (!best || rest.length + 1 < best.length)) best = [roofs + t, ...rest];
    }
    return best;
  }

  /** Déšť, který rozmáčí půdu; za mrazu sněží a zem zůstává tvrdá. */
  get wetness(): number { return this.snowing ? 0 : this.climate.rain; }
  /** Smí druh postavy do uzlu? Jezdec jen na zem a na mosty. */
  rides(kind: string, node: number): boolean {
    const tiles = this.w * this.h;
    const rule = this.rules.units[kind]!;
    if (rule.ship) return false;
    if (!rolls(rule)) return true;
    // Obléhací věž se nevejde do brány, do průjezdu ani pod most.
    if (node < tiles) return rule.engine?.work !== 'tower' || (!this.structures[node] && this.over[node] === 0);
    const [x, y] = [(node % tiles) % this.w, Math.floor((node % tiles) / this.w)];
    const s = this.structureAt(x, y);
    return node < 2 * tiles && (s ? s.type === 'bridge' : this.viaductAt(x, y) !== null);
  }
  /** Uzel cesty, ve kterém postava stojí. */
  nodeOf(u: Unit): number { return this.tile(Math.floor(u.x), Math.floor(u.y)) + (u.roof ? 2 : u.up ? 1 : 0) * this.w * this.h; }
  /** Dá se v uzlu stát? */
  private stands(node: number, wade: number): boolean {
    const tiles = this.w * this.h;
    const [x, y] = [(node % tiles) % this.w, Math.floor((node % tiles) / this.w)];
    return node >= 2 * tiles ? roofAt(this, x, y) !== null : node >= tiles ? this.hasUp(x, y) : this.walkable(x, y, wade);
  }
  /** Kde na čtverci střechy je poklop: v rohu místa mezi řadami. */
  private onHatch(u: Unit, node: number): void {
    const t = node % (this.w * this.h);
    [u.x, u.y] = [(t % this.w) + 0.5, Math.floor(t / this.w) + 0.5];
    u.up = u.roof = true;
  }
  /** Volné místo v domě nejblíž tomu, na které se kliklo; kdo tam jen odpočívá, ustoupí. */
  private freeSpot(home: Home, spot: number, u: Unit | null): number | null {
    const want = home.spots[spot];
    if (!want) return null;
    const taken = new Set(this.units.filter((o) => o !== u).flatMap((o) => (o.home?.kept && this.homeOf(o) === home ? [o.home.spot] : o.job.type === 'enter' && o.job.spot !== undefined && home.tiles.some(([x, y]) => this.tile(x, y) === (o.job as { tile: number }).tile) ? [o.job.spot] : [])));
    const near = home.spots.map((s, i): [number, number] => [s.kind === want.kind && Math.abs(s.h - want.h) < 0.05 ? Math.hypot(s.x - want.x, s.y - want.y) : Infinity, i]).filter(([d, i]) => d < 0.6 && !taken.has(i)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return near[0]?.[1] ?? null;
  }
  /** Postaví člověka v domě na místo, kde zůstane. */
  private standAt(u: Unit, home: Home, spot: number): void {
    for (const o of peopleIn(this, home)) if (o !== u && o.home!.spot === spot) { o.home!.spot = -1; o.home!.until = this.tick + INDOORS; }
    u.home = { tile: this.tile(...home.tiles[0]!), spot, until: this.tick, kept: true };
    u.job = { type: 'idle' };
    u.path = [];
    this.stayHome(u, u.home);
  }
  /** Postaví nového člověka rovnou na čtverec, na ochoz, na střechu nebo na místo v domě. */
  private settle(kind: string, x: number, y: number, place: { floor: Floor; spot?: number }, note: SoldierNote): void {
    if (!this.isLand(x, y)) return;
    const t = this.tile(x, y);
    const say = (text: string): void => { this.events.push({ tile: t, text }); };
    const { maxWade } = this.rules.units[kind]!;
    const u: Unit = { id: this.nextUnit, kind, x: x + 0.5, y: y + 0.5, heading: [0, 1], path: [], job: { type: 'idle' }, working: false };
    if (this.rules.units[kind]!.ship) {
      this.army.enlist(u, note);
      if (!this.army.fleet.launch(u, x + 0.5, y + 0.5)) { say(NO_WATER(this.rules.units[kind]!.ship!)); return; }
      this.units.push(u);
      this.nextUnit++;
      return;
    }
    if (place.spot !== undefined ? rolls(this.rules.units[kind]!) : !this.rides(kind, t + place.floor * this.w * this.h)) { say(NO_RIDE); return; }
    this.army.enlist(u, note);
    if (place.spot !== undefined) {
      const home = homeAt(this, x, y);
      if (!home) return;
      const spot = this.freeSpot(home, place.spot, null);
      if (spot === null) { say('Na tomhle místě už někdo stojí.'); return; }
      if (this.isFull(home, u)) { say(`Dům je plný, vejde se do něj ${home.capacity} lidí.`); return; }
      this.units.push(u);
      this.standAt(u, home, spot);
    } else {
      const wish = t + place.floor * this.w * this.h;
      if (!this.stands(wish, maxWade)) { say('Tady se nedá stát.'); return; }
      if (place.floor > 0) u.up = true;
      if (place.floor === 2) u.roof = true;
      const goal = this.freePost(u, wish);
      if (goal === null) { say('Tady už není místo.'); return; }
      const n = goal % (this.w * this.h);
      [u.x, u.y] = [(n % this.w) + 0.5, Math.floor(n / this.w) + 0.5];
      this.units.push(u);
      this.takePost(u, 9);
    }
    this.nextUnit++;
  }

  /** Je dům plný vlastních lidí? Soupeři místo nebrání, do obsazeného domu se dá vtrhnout. */
  private isFull(home: Home, u: Unit): boolean { return peopleIn(this, home).filter((o) => o !== u && this.army.side(o) === this.army.side(u)).length >= home.capacity; }
  /** Dům, ve kterém postava je. */
  homeOf(u: Unit): Home | null { return u.home ? homeAt(this, u.home.tile % this.w, Math.floor(u.home.tile / this.w)) : null; }

  /** Co hráč na postavách a na péči o ně změnil proti souborům. */
  tuning(): UnitTuning { return tuningOf(this.baseUnits, this.rules.units, [this.baseCombat, this.rules.combat]); }
  /** Jak silně hoří v uzlu cesty, 0 až 1. */
  heatAt(node: number): number { const T = this.w * this.h; return this.fire?.lit ? this.fire.blazeAt(node % T, REACHED[Math.floor(node / T)]!) : 0; }

  /** Kudy se do domu vchází: uzel přede dveřmi. Hradem se prochází, tam je to rovnou uzel uvnitř, ke kterému vedou i dveře z ochozu. */
  entries(home: Home, wade: number): { node: number; door: Door | null }[] {
    const tiles = this.w * this.h;
    const out: { node: number; door: Door | null }[] = [];
    const inner = passages(this).inside;
    const hall = home.doors.map((e) => this.tile(e.x, e.y)).find((t) => inner.has(t)) ?? home.tiles.map(([x, y]) => this.tile(x, y)).find((t) => inner.has(t));
    if (hall !== undefined) out.push({ node: tiles + hall, door: null });
    for (const door of home.doors) {
      const [i, j] = [door.x + SIDES[door.d]![0], door.y + SIDES[door.d]![1]];
      if (!this.isLand(i, j)) continue;
      const n = this.tile(i, j);
      if (this.deckWalkable(i, j, wade)) out.push({ node: tiles + n, door }); else if (this.walkable(i, j, wade)) out.push({ node: n, door });
    }
    return out;
  }

  /** Vyvede postavu z domu na práh dveří, kterými cesta začíná. */
  /** Pošle člena oddílu po cestě a určí mu místo v cíli. Kdo na místě už stojí, jen přejde. */
  send(u: Unit, path: number[], seat: number | undefined): void {
    this.goOut(u, path);
    u.job = path.length > 0 || u.home ? { type: 'move' } : { type: 'idle' };
    delete u.post;
    if (seat !== undefined) u.seat = seat;
  }
  /** Je v uzlu dost místa, aby šli lidé vedle sebe? Na ochozu, na mostě a ve dveřích ne. */
  roomy(node: number): boolean {
    const tiles = this.w * this.h;
    if (node >= tiles) return node >= 2 * tiles;
    const [x, y] = [node % this.w, Math.floor(node / this.w)];
    return !this.structures[node] && this.over[node] === 0 && this.viaductAt(x, y) === null && this.bevels[node] === 0 && !climbSpot(this, x + 0.5, y + 0.5) && !this.stairs.has(node);
  }
  /** Zápalný šíp zapálí, co je v místě dopadu; co nehoří, zůstane. */
  catchFire(x: number, y: number): void {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    if (this.isLand(i, j) && this.kindle().ignite(this.tile(i, j)) === null) this.rev.fire++;
  }
  /** Vychrstne na čtverec kbelík vody; true = oheň zhasl. */
  splash(t: number): boolean { const out = this.fire?.splash(t) ?? false; if (out) this.rev.fire++; return out; }
  /** Dá se na čtverci nabrat do kbelíku? Stačí voda hned vedle, která není moc hluboko pod břehem, studna nebo kašna. */
  wetAt(x: number, y: number): boolean {
    const land = this.ground(x + 0.5, y + 0.5);
    return [[0, 0] as const, ...SIDES].some(([dx, dy]) => {
      const [i, j] = [x + dx, y + dy];
      if (!this.isLand(i, j)) return false;
      const d = this.depthAt(i + 0.5, j + 0.5);
      if (d > 0.05 && land - this.ground(i + 0.5, j + 0.5) - d <= 1.2) return true;
      for (let s = 0; s < SLOTS; s++) if (this.rules.fire.bucket.wells.includes(this.clutter.get(this.tile(i, j) * SLOTS + s) ?? '')) return true;
      return false;
    });
  }
  private goOut(u: Unit, path: number[]): void {
    delete u.seat;
    u.path = path;
    u.working = false;
    const home = this.homeOf(u);
    // Na střechu se jde domem po schodech; u.home zůstane, dokud nevyleze poklopem.
    if (home && path[0]! >= 2 * this.w * this.h) { u.home = { tile: u.home!.tile, spot: -1, until: this.tick + STAIRWELL }; return; }
    delete u.home;
    if (!home) return;
    delete u.roof;
    const e = this.entries(home, this.rules.units[u.kind]!.maxWade).find((o) => o.node === path[0]);
    if (e?.door) { [u.x, u.y] = threshold(this, e.door); u.up = false; return; }
    const t = path[0]! % (this.w * this.h);
    u.x = (t % this.w) + 0.5;
    u.y = Math.floor(t / this.w) + 0.5;
    u.up = true;
    path.shift();
  }

  /** Došel k domu: přejde práh a zůstane uvnitř, když je ještě místo. */
  private comeIn(u: Unit, tile: number, go: number): void {
    const home = homeAt(this, tile % this.w, Math.floor(tile / this.w));
    const spot = u.job.type === 'enter' ? u.job.spot : undefined;
    const full = home !== null && this.isFull(home, u);
    if (!home || full) {
      u.job = { type: 'idle' };
      this.events.push({ tile, text: home ? 'Dům se mezitím zaplnil.' : 'Dům už tu nestojí.' });
      // Kdo stojí ve dveřích, ustoupí ven.
      const back = this.route(u, () => true, Math.floor(u.x), Math.floor(u.y));
      if (back) u.path = back;
      return;
    }
    const near = home.doors.map((e) => threshold(this, e)).sort((a, b) => Math.hypot(a[0] - u.x, a[1] - u.y) - Math.hypot(b[0] - u.x, b[1] - u.y))[0];
    const far = u.roof ? 0 : near && !u.up ? Math.hypot(near[0] - u.x, near[1] - u.y) : near && this.viaductAt(Math.floor(u.x), Math.floor(u.y)) ? Math.hypot(near[0] - u.x, near[1] - u.y) : 0;
    if (near && far > go) {
      u.heading = [(near[0] - u.x) / far, (near[1] - u.y) / far];
      u.x += u.heading[0] * go;
      u.y += u.heading[1] * go;
      return;
    }
    u.up = false;
    delete u.roof;
    delete u.post;
    u.job = { type: 'idle' };
    u.home = { tile, spot: -1, until: this.tick + INDOORS };
    const kept = spot === undefined ? null : this.freeSpot(home, spot, u);
    if (kept !== null) this.standAt(u, home, kept);
  }

  /** V domě se střídá chvíle uvnitř s pobytem na střeše, v lodžii nebo v arkádě. Každé místo má jen jednoho člověka. */
  private stayHome(u: Unit, stay: Stay): void {
    const home = homeAt(this, stay.tile % this.w, Math.floor(stay.tile / this.w));
    if (!home) { delete u.home; return; }
    if (u.path.length > 0) {
      if (this.tick < stay.until) return;
      const next = u.path[0]!;
      if (next < 2 * this.w * this.h) { this.goOut(u, u.path); return; }
      delete u.home;
      if (this.stands(next, 0)) this.onHatch(u, next); else { u.path = []; u.job = { type: 'idle' }; u.home = { ...stay, spot: -1, until: this.tick + INDOORS }; }
      return;
    }
    if (stay.spot >= home.spots.length) { stay.spot = -1; stay.until = this.tick + INDOORS; delete stay.kept; }
    // Zraněný zůstane uvnitř, dokud se nevyléčí; na pavlači by byl na ráně.
    if (this.tick >= stay.until && !stay.kept && !(stay.spot < 0 && this.army.health(u) < 1)) {
      const last = stay.spot;
      if (last >= 0) { stay.spot = -1; stay.until = this.tick + INDOORS; } else {
        const taken = new Set(peopleIn(this, home).map((o) => o.home!.spot));
        // Na čtverci střechy, který obsadili lidé postavení hráčem, už nikdo neodpočívá.
        const held = new Set(this.units.flatMap((o) => (o.roof && !o.home ? [this.tile(Math.floor(o.x), Math.floor(o.y))] : [])));
        const free = home.spots.map((_, i) => i).filter((i) => !taken.has(i) && !(home.spots[i]!.kind === 'strecha' && held.has(this.tile(Math.floor(home.spots[i]!.x), Math.floor(home.spots[i]!.y)))));
        const luck = (n: number): number => hash(u.id, this.tick % 1e6, n);
        if (free.length > 0) stay.spot = free[Math.floor(luck(1) * free.length)]!;
        stay.until = this.tick + Math.round((15 + 25 * luck(2)) * TICKS_PER_SECOND);
      }
    }
    const spot = home.spots[stay.spot];
    if (spot) { u.x = spot.x; u.y = spot.y; u.heading = [...SIDES[spot.d]!] as [number, number]; } else { u.x = (stay.tile % this.w) + 0.5; u.y = Math.floor(stay.tile / this.w) + 0.5; }
  }

  private startGather(u: Unit, t: number, what: 'tree' | 'rock'): boolean {
    const x = t % this.w;
    const y = Math.floor(t / this.w);
    // Stačí stát na čtverci suroviny nebo vedle něj.
    const path = this.route(u, (n) => n < this.w * this.h && Math.abs((n % this.w) - x) <= 1 && Math.abs(Math.floor(n / this.w) - y) <= 1, x, y);
    u.working = false;
    if (!path) return false;
    this.goOut(u, path);
    u.job = { type: 'gather', x, y, what, timer: 0 };
    return true;
  }

  // ---------------------------------------------------------------- krok hry

  step(): void {
    const dt = 1 / TICKS_PER_SECOND;
    this.tick++;
    const { climate } = this;
    if (climate.flows) climate.time = (climate.time + (24 * dt) / this.rules.weather.dayLength) % 24;
    if (climate.rain > 0 || climate.soaking || climate.evaporation) {
      const { weather } = this.rules;
      // Sníh leží a do bilance vody nepatří.
      this.water.weather(dt, this.snowing ? 0 : climate.rain, climate.evaporation ? evaporationAt(weather, climate.temperature) : 0, weather.soilEvaporation, climate.soaking);
    }
    for (let k = 0; k < WATER_SUBSTEPS; k++) {
      for (const s of this.sources) {
        // Pramen přidává stálý objem bez ohledu na hladinu, takže nádrž nejen udržuje, ale plní.
        const mid = this.cellAt(s.x + 0.5, s.y + 0.5);
        const share = (s.rate * dt) / WATER_SUBSTEPS / 5;
        for (const i of [mid, mid - 1, mid + 1, mid - this.water.nx, mid + this.water.nx]) this.water.add(i, share);
      }
      this.water.step(dt / WATER_SUBSTEPS);
    }
    for (const u of this.units) {
      const from = this.cellAt(u.x, u.y);
      this.stepUnit(u, dt);
      this.tread(u, from);
    }
    if (this.army.step(dt)) this.units = this.units.filter((u) => !this.army.fallen(u.id));
    this.refreshStairs();
    if (this.fire && this.tick % FIRE_TICKS === 0) this.fire.step(FIRE_TICKS * dt, fireWeather(climate));
    if (this.tick % 30 === 10) this.updateShores();
    if (this.tick % 15 === 0) { this.flood(15 * dt); this.coverTracks(15 * dt); }
  }

  /** Domům u vody přidá nebo vezme mlýnské kolo a molo, kolům náhon a rybníkům molo s pramicí. */
  private updateShores(ponds = false): void {
    for (const { tile, shore } of shoreChanges(this)) {
      const h = this.structures[tile]!.house!;
      if (shore.length > 0) h.shore = shore; else delete h.shore;
      this.rev.structures++;
    }
    if (settleRaces(this)) this.rev.structures++;
    // Rybník se pozná, až se voda uklidní.
    if ((ponds || this.tick % 150 === 130) && pondPiers(this)) this.rev.structures++;
  }

  /** V zimě při mrazu padá místo deště sníh. */
  get snowing(): boolean { return this.climate.rain > 0 && this.climate.season === 'winter' && this.climate.temperature <= 0; }

  /** Sněžení stopy pomalu zasype. */
  private coverTracks(seconds: number): void {
    if (!this.trodden || !this.snowing) return;
    const fresh = this.climate.rain * this.rules.weather.snow.refill * seconds;
    this.trodden = false;
    for (let i = 0; i < this.tracks.length; i++) {
      if (this.tracks[i]! === 0) continue;
      this.tracks[i] = Math.max(0, this.tracks[i]! - fresh);
      if (this.tracks[i]! > 0) this.trodden = true;
    }
  }

  /** Jednotka došla do další buňky a udusala v ní sníh; krajů se dotkne jen zpola a na zem je neprošlape. */
  private tread(u: Unit, from: number): void {
    if (this.climate.season !== 'winter' || u.up || u.home) return;
    const i = this.cellAt(u.x, u.y);
    if (i === from || this.water.depth[i]! > 0.02 || this.deckAt(u.x, u.y) !== null) return;
    const { trample } = this.rules.weather.snow;
    const { nx } = this.water;
    for (const [j, k] of [[i, 1], [i - 1, 0.5], [i + 1, 0.5], [i - nx, 0.5], [i + nx, 0.5]] as const) this.tracks[j] = Math.max(this.tracks[j]!, Math.min(k === 1 ? 1 : 0.6, this.tracks[j]! + trample * k));
    this.trodden = true;
  }

  // ---------------------------------------------------------------- požár

  private kindle(): Fire {
    if (!this.fire) { this.fire = tileFire(this, (cells) => this.burnDown(cells)); this.fire.presoak(this.snowing ? 0 : this.climate.rain); }
    return this.fire;
  }
  private setFire(x: FireState | null): void { if (x) this.kindle().load(x); else if (this.fire) this.fire.load(null); }

  /** Odstraní, co shořelo. Volá se po dávkách, aby se kvůli každému keři nepřestavovala celá scéna. */
  private burnDown(cells: { cell: number; layer: number }[]): void {
    const { rules, rev } = this;
    let houses = 0;
    for (const { cell: t, layer } of cells) {
      const [x, y] = [t % this.w, Math.floor(t / this.w)];
      if (layer === TREES) { if (this.trees[t]!.length > 0) { this.trees[t] = burnTrees(rules, this.trees[t]!); rev.trees++; } continue; }
      if (layer === GROUND) {
        for (let s = 0; s < SLOTS; s++) { const k = this.clutter.get(t * SLOTS + s); if (k && itemBurns(rules, k)) { const left = itemRemains(rules, k); if (left) this.clutter.set(t * SLOTS + s, left); else this.clutter.delete(t * SLOTS + s); rev.clutter++; } }
        for (let d = 0; d < 4; d++) { const e = edgeKey(this, x, y, d); const k = this.fences.get(e); if (k && itemBurns(rules, k)) { const left = itemRemains(rules, k); if (left) this.fences.set(e, left); else this.fences.delete(e); rev.clutter++; } }
        if (this.fields[t]! > 0) { this.ashes.set(t, this.cropIds[this.fields[t]! - 1]!); this.fields[t] = 0; this.worn.delete(t); rev.clutter++; }
        const road = this.roads[t]! > 0 ? rules.roads[this.roadIds[this.roads[t]! - 1]!]! : null;
        if (road && (road.look === 'planks' || road.look === 'deck')) this.perform({ type: 'road', tiles: [t], road: null });
        continue;
      }
      const s = this.structures[t];
      if (!s) { const v = this.viaductAt(x, y); if (v && rules.spans[v.kind]!.material === 'wood') { const under = spanTiles(this.spanRule(v), v); this.removeSpan(v); for (const [i, j] of under) this.leaveBeams(this.tile(i, j)); this.events.push({ tile: t, text: 'Dřevěný most shořel.' }); } continue; }
      if (s.type === 'house') {
        if (s.ruined) continue;
        const unit = unitTiles(this, x, y);
        this.wreck(unit, 'fire');
        if (houses++ === 0) this.events.push({ tile: t, text: 'Dům vyhořel.' });
        continue;
      }
      const rest = burnStructure(rules, s, layer);
      if (!rest) { const [bx, by] = [x - s.at[0], y - s.at[1]]; this.removeStructure(t); for (const [i, j] of s.type === 'wall' ? [[x, y] as const] : footprint(s.type, s.size, s.dir).map(([ox, oy]) => [bx + ox, by + oy] as const)) if (this.isLand(i, j)) this.leaveBeams(this.tile(i, j)); this.events.push({ tile: t, text: s.type === 'bridge' ? 'Padací most shořel.' : 'Dřevěná hradba shořela.' }); continue; }
      const [ax, ay] = [x - s.at[0], y - s.at[1]];
      const all = s.type === 'wall' ? [[0, 0] as [number, number]] : footprint(s.type, s.size, s.dir);
      for (const [ox, oy] of all) {
        const o: Structure | null = s.type === 'wall' ? s : this.structureAt(ax + ox, ay + oy);
        if (o?.type !== s.type) continue;
        const [i, j] = s.type === 'wall' ? [x, y] : [ax + ox, ay + oy];
        this.structures[this.tile(i, j)] = { ...rest, at: o.at };
        this.changedStructure(i, j);
      }
      rev.structures++;
    }
    this.tidyClutter();
  }

  // ---------------------------------------------------------------- ruiny a knihovna budov

  /** Z domu udělá ruinu: oheň a rány si stupeň určí podle domu, hráč si ho vybere. */
  private wreck(unit: [number, number][], how: 'fire' | 'blow' | RuinLevel): void {
    const house = unit.map(([x, y]) => this.structureAt(x, y)!.house!);
    const ruin = how === 'fire' ? burntLevel(this.rules, house) : how === 'blow' ? brokenLevel(house) : wishedLevel(how, house);
    for (const [x, y] of unit) { const s = this.structureAt(x, y)!; s.ruined = true; s.house!.ruin = ruin; }
    this.refreshHouses(unit);
  }
  private ruin(tile: number, level: 0 | RuinLevel, free: boolean): void {
    const s = this.structures[tile];
    const [x, y] = [tile % this.w, Math.floor(tile / this.w)];
    if (!s || (s.type !== 'house' && s.type !== 'tower')) { this.events.push({ tile, text: 'Ruina jde udělat z domu nebo z věže.' }); return; }
    const parts = this.partsOf(x, y);
    if (level > 0) {
      if (s.type === 'house') this.wreck(parts, level as RuinLevel);
      else for (const [i, j] of parts) { this.structureAt(i, j)!.ruined = true; this.changedStructure(i, j); }
      return;
    }
    if (!s.ruined) return;
    const cost = s.type === 'house' ? repairCost(this.rules, parts.map(([i, j]) => this.structureAt(i, j)!.house!)) : costOf(this.rules, 'tower', s);
    if (!this.pay(cost, free, tile)) return;
    for (const [i, j] of parts) { const o = this.structureAt(i, j)!; o.ruined = false; o.wet = 0; delete o.dent; if (o.house) { delete o.house.ruin; delete o.house.dent; } }
    // Na opraveném domě už spáleniště není, může znovu chytnout.
    this.fire?.heal(parts.map(([i, j]) => this.tile(i, j)));
    if (s.type === 'house') this.refreshHouses(parts); else for (const [i, j] of parts) this.changedStructure(i, j);
  }
  private place(spots: TemplateTile[], freeze: boolean, free: boolean): void {
    const tile = spots[0]!.y * this.w + spots[0]!.x;
    const why = placeProblem(this, spots);
    if (why) { this.events.push({ tile, text: why }); return; }
    if (!this.pay(templateCost(this.rules, spots), free, tile)) return;
    const used = new Set(this.structures.map((o) => o?.house?.unit));
    let unit = tile + 1;
    while (used.has(unit)) unit += this.w * this.h;
    for (const { x, y, house } of spots) {
      const t = this.tile(x, y);
      if (this.structures[t]) this.removeStructure(t);
      if (this.trees[t]!.length > 0) { this.trees[t] = []; this.rev.trees++; }
      const h: HouseTile = { ...structuredClone(house), unit, ...(freeze ? { frozen: true } : {}) };
      if (!freeze) looseLook(h);
      this.structures[t] = { ...structure({ type: 'house' }, this.rules), house: h };
    }
    this.refreshHouses(spots.map(({ x, y }): [number, number] => [x, y]));
  }
  /** Vynechá z příkazu zmrazené domy; null = nic jiného v něm nebylo. */
  private thaw(c: Command): Command | null {
    const cold = (t: number): boolean => this.structures[t]?.house?.frozen === true;
    const single = c.type === 'houseDoor' || c.type === 'trim' || c.type === 'cut' || (c.type === 'vine' && c.side >= 0);
    if (single && cold(c.tile)) { this.events.push({ tile: c.tile, text: FROZEN }); return null; }
    if (c.type !== 'dress' && c.type !== 'plaster' && !(c.type === 'erase' && !c.whole && !c.clutterOnly)) return c;
    const tiles = c.tiles.filter((t) => !cold(t));
    if (tiles.length === c.tiles.length) return c;
    if (tiles.length > 0) return { ...c, tiles };
    this.events.push({ tile: c.tiles[0]!, text: FROZEN });
    return null;
  }

  // ---------------------------------------------------------------- obléhání

  /** Čtverce stavby, ke které čtverec patří. */
  private partsOf(x: number, y: number): [number, number][] {
    const s = this.structureAt(x, y);
    if (!s) return [];
    if (s.type === 'house') return unitTiles(this, x, y);
    if (s.type === 'wall') return [[x, y]];
    return footprint(s.type, s.size, s.dir).map(([ox, oy]): [number, number] => [x - s.at[0] + ox, y - s.at[1] + oy]).filter(([i, j]) => this.structureAt(i, j)?.type === s.type);
  }
  /** Stavba, kterou jde zbořit obléhacím strojem. */
  bulwark(x: number, y: number): { name: string; left: number; at: { x: number; y: number; h: number }; open: boolean } | null {
    const s = this.isLand(x, y) ? this.structureAt(x, y) : null;
    if (!s || s.ruined || s.type === 'bridge') return null;
    const [low, top] = [this.ground(x + 0.5, y + 0.5), obstacleAt(this, x + 0.5, y + 0.5)];
    return { name: BULWARKS[s.type], left: Math.max(0, 1 - ((s.house?.dent ?? s.dent) ?? 0)), at: { x: x + 0.5, y: y + 0.5, h: low + Math.max(0.1, (top - low) * 0.6) }, open: s.type === 'gate' && s.open };
  }
  /** Ubere stavbě; true = zřítila se, u brány povolila vrata. */
  batter(x: number, y: number, amount: number): boolean {
    const was = this.bulwark(x, y);
    if (!was || was.open) return false;
    const s = this.structureAt(x, y)!;
    const wooden = s.type !== 'house' && this.rules.walls[s.kind]!.style === 'wood';
    const dent = Math.min(1, 1 - was.left + amount / strength(this.rules.combat, s, wooden));
    const parts = this.partsOf(x, y);
    for (const [i, j] of parts) { const o = this.structureAt(i, j)!; if (o.house) o.house.dent = dent; else o.dent = dent; }
    if (dent < 1) return false;
    if (s.type === 'gate') { for (const [i, j] of parts) if (isPassage(this.structureAt(i, j)!) || isGateSide(this.structureAt(i, j)!)) { this.structureAt(i, j)!.open = true; this.changedStructure(i, j); } }
    else if (s.type === 'wall') { this.removeStructure(this.tile(x, y)); if (wooden) this.leaveBeams(this.tile(x, y)); else this.leaveRubble(this.tile(x, y)); }
    else if (s.type === 'house') this.wreck(parts, 'blow');
    else { for (const [i, j] of parts) this.structureAt(i, j)!.ruined = true; for (const [i, j] of parts) this.changedStructure(i, j); }
    this.tidyClutter();
    this.events.push({ tile: this.tile(x, y), text: FALLEN[s.type as keyof typeof FALLEN] });
    return true;
  }
  /** Po zbořené zdi zůstane hromada kamení. */
  private leaveRubble(t: number): void { this.leaveBeams(t, RUBBLE); }
  /** Volné čtverce na zemi, které ke čtverci přiléhají stranou. */
  besideTile(x: number, y: number): number[] { return SIDES.flatMap(([dx, dy]) => (this.isLand(x + dx, y + dy) && !this.structureAt(x + dx, y + dy) && this.walkable(x + dx, y + dy, 0.1) ? [this.tile(x + dx, y + dy)] : [])); }
  /** Postaví obsluhu vedle stroje; kam se nevejde, tam se přitiskne k němu. */
  carry(u: Unit, engine: Unit, x: number, y: number, look: readonly [number, number]): void {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [ei, ej] = [Math.floor(engine.x), Math.floor(engine.y)];
    const fits = (i === ei && j === ej) || (!engine.up && this.isLand(i, j) && !this.structureAt(i, j) && this.walkable(i, j, 0.2));
    u.x = fits ? x : Math.min(ei + 0.95, Math.max(ei + 0.05, x));
    u.y = fits ? y : Math.min(ej + 0.95, Math.max(ej + 0.05, y));
    u.up = engine.up;
    delete u.roof;
    u.path = [];
    u.post = -1;
    u.job = { type: 'idle' };
    u.working = engine.path.length > 0;
    u.heading = [look[0], look[1]];
  }

  /** Na volné suché místo po dřevěné stavbě položí ohořelé trámy. */
  private leaveBeams(t: number, kind = remains(this.rules, 'center')): void {
    const slot = CENTER + (t % 4);
    if (!kind || this.roads[t]! > 0 || centerItem(this, t) || clutterProblem(this, kind, t % this.w, Math.floor(t / this.w), slot) !== null) return;
    this.clutter.set(t * SLOTS + slot, kind);
    this.rev.clutter++;
  }

  /** Zaplavené domy a věže se boří, stromy podle druhu odumírají. */
  private flood(seconds: number): void {
    const { treeFloodDepth, treeFloodSeconds } = this.rules.water;
    for (let y = 1; y < this.h - 1; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        const t = this.tile(x, y);
        const s = this.structures[t];
        if (s && !s.ruined && (s.type === 'house' || s.type === 'tower')) {
          const rule = this.rules.buildings[s.type];
          if (rule.floodDepth !== null) {
            s.wet = this.levelAround(x, y) > groupBase(this, x, y) + rule.floodDepth ? s.wet + seconds : 0;
            if (s.wet >= rule.floodSeconds) {
              // Dům se zřítí celý.
              const unit = unitTiles(this, x, y);
              if (unit.length > 0) this.wreck(unit, 'blow');
              else for (const [ox, oy] of footprint(s.type, s.size, s.dir)) {
                const p = this.structureAt(x - s.at[0] + ox, y - s.at[1] + oy);
                if (p?.type !== s.type) continue;
                p.ruined = true;
                this.changedStructure(x - s.at[0] + ox, y - s.at[1] + oy);
              }
              this.events.push({ tile: t, text: `${rule.name}: voda stavbu zničila.` });
            }
          }
        }
        for (const tree of this.trees[t]!) {
          if (tree.state !== 'alive') continue;
          tree.wet = this.depthAt(x + 0.5 + tree.ox, y + 0.5 + tree.oy) > treeFloodDepth ? tree.wet + seconds : 0;
          if (tree.wet >= treeFloodSeconds && !this.rules.trees[tree.species]!.survivesFlood) {
            tree.state = 'dead';
            this.rev.trees++;
          }
        }
      }
    }
  }

  /** Platí ještě krok přes most, který si jednotka naplánovala, nebo ho mezitím někdo zvedl? */
  private bridgeStep(u: Unit, next: number, wade: number): boolean {
    const tiles = this.w * this.h;
    const here = this.tile(Math.floor(u.x), Math.floor(u.y));
    // Na hradbu a z ní se dá i po přistavené obléhací věži; když odjela, hledá se jiná cesta.
    if (here !== next % tiles && u.up !== (next >= tiles) && this.army.siege.ramp(u, here + (u.up ? tiles : 0), next)) return true;
    // Z prahu domu se vykročí ven dveřmi.
    if (!u.up && this.structures[here]?.type === 'house' && homeAt(this, Math.floor(u.x), Math.floor(u.y))?.doors.some((e) => this.tile(e.x + SIDES[e.d]![0], e.y + SIDES[e.d]![1]) === next % tiles)) return true;
    if (here === next % tiles || (!(next >= tiles && !u.up) && this.over[here] === 0 && this.over[next % tiles] === 0 && this.structures[here]?.type !== 'bridge' && this.structures[next % tiles]?.type !== 'bridge')) return true;
    if (u.up && next >= tiles && towerCorner(this, Math.floor(u.x), Math.floor(u.y)) !== null) return true;
    let ok = false;
    this.steps(here + (u.up ? tiles : 0), wade, (n) => { if (n === next) ok = true; });
    return ok;
  }

  /** Nejbližší uzel stejného patra od uzlu from, kde na postavu zbývá místo; počítají se i ti, kdo tam teprve jdou. */
  private freePost(u: Unit, from: number): number | null {
    const tiles = this.w * this.h;
    const count = new Map<number, number>();
    for (const o of this.units) {
      if (o === u || o.home || o.afloat !== undefined || this.army.side(o) !== this.army.side(u)) continue;
      if (o.job.type === 'gather' || o.job.type === 'enter') continue;
      const end = o.path.length > 0 ? o.path[o.path.length - 1]! : this.nodeOf(o);
      count.set(end, (count.get(end) ?? 0) + takes(this.rules.units[o.kind]!));
    }
    const queue = [from];
    const seen = new Set(queue);
    const floor = Math.floor(from / tiles) as Floor;
    const mine = takes(this.rules.units[u.kind]!);
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]!;
      const posts = postsAt(this, (n % tiles) % this.w, Math.floor((n % tiles) / this.w), floor);
      // Mosty a domy místa nepočítají: kdo klikl přímo na ně, dojde tam, jinak se přes ně hledá dál.
      if (posts ? fits(posts.length, count.get(n) ?? 0, mine) : n === from) return n;
      this.steps(n, this.rules.units[u.kind]!.maxWade, (next) => { if (Math.floor(next / tiles) === floor && !seen.has(next) && this.rides(u.kind, next)) { seen.add(next); queue.push(next); } });
    }
    return null;
  }

  /** Kdo někde zůstane stát, zabere si volné místo, aby se lidé nepřekrývali. */
  private takePost(u: Unit, go: number): void {
    const [x, y] = [Math.floor(u.x), Math.floor(u.y)];
    const posts = postsAt(this, x, y, u.roof ? 2 : u.up ? 1 : 0);
    if (!posts) { delete u.post; return; }
    if (u.post === undefined || u.post < 0 || u.post >= posts.length) {
      // Na plném ochozu stačí hledat jednou za vteřinu.
      if (u.post === -1 && this.tick % TICKS_PER_SECOND !== 0) return;
      const here = this.nodeOf(u);
      const side = this.army.side(u);
      const others = this.units.filter((o) => o !== u && !o.home && o.afloat === undefined && o.path.length === 0 && o.job.type !== 'gather' && this.nodeOf(o) === here).map((o) => ({ at: [o.x, o.y] as const, room: this.rules.units[o.kind]!.room ?? 0, post: this.army.side(o) === side ? o.post : null }));
      const wish = u.seat;
      delete u.seat;
      const free = choosePost(posts.map((p) => [p.x, p.y] as const), [u.x, u.y], this.rules.units[u.kind]!.room ?? 0, wish, others, this.army.soldier(u).alert <= 0);
      if (free === undefined) {
        const goal = this.freePost(u, here);
        const path = goal === null ? null : this.route(u, (n) => n === goal, goal % this.w, Math.floor((goal % (this.w * this.h)) / this.w));
        if (path && path.length > 0) { u.path = path; u.job = { type: 'move' }; delete u.post; } else u.post = -1;
        return;
      }
      u.post = free;
    }
    const p = posts[u.post]!;
    const d = Math.hypot(p.x - u.x, p.y - u.y);
    if (d > go) { u.heading = [(p.x - u.x) / d, (p.y - u.y) / d]; u.x += u.heading[0] * go; u.y += u.heading[1] * go; } else if (d > 0) {
      u.x = p.x;
      u.y = p.y;
      if (p.look) u.heading = [...p.look];
    }
  }

  private roofStep(u: Unit, next: number): boolean {
    if (this.nodeOf(u) === next) return true;
    let ok = false;
    this.steps(this.nodeOf(u), 0, (n) => { if (n === next) ok = true; });
    return ok;
  }
  /** Cesta domem na jeho střechu nebo z ní: ke dveřím nebo k poklopu dojde, pak ho chvíli není vidět. */
  private throughHouse(u: Unit, onto: boolean, nx: number, ny: number, go: number): void {
    const home = onto ? homeAt(this, nx, ny) : homeAt(this, Math.floor(u.x), Math.floor(u.y));
    const here = this.nodeOf(u);
    const e = home && this.entries(home, this.rules.units[u.kind]!.maxWade).find((o) => (onto ? o.node === here || (o.door !== null && this.tile(o.door.x, o.door.y) === here % (this.w * this.h)) : o.node === u.path[0]!));
    if (!home || !e || !home.hatches.includes((onto ? u.path[0]! : here) % (this.w * this.h))) {
      const last = u.path[u.path.length - 1]!;
      const n = last % (this.w * this.h);
      const path = this.route(u, (k) => k === last, n % this.w, Math.floor(n / this.w));
      u.path = path && path[0] !== u.path[0] ? path : [];
      if (u.path.length === 0) { u.job = { type: 'idle' }; this.events.push({ tile: n, text: 'Cesta je zahrazená.' }); }
      return;
    }
    const [gx, gy] = !onto ? [Math.floor(u.x) + 0.5, Math.floor(u.y) + 0.5] : e.door ? threshold(this, e.door) : [u.x, u.y];
    const far = Math.hypot(gx - u.x, gy - u.y);
    if (far > go) { u.heading = [(gx - u.x) / far, (gy - u.y) / far]; u.x += u.heading[0] * go; u.y += u.heading[1] * go; return; }
    u.up = false;
    delete u.roof;
    u.home = { tile: this.tile(...home.tiles[0]!), spot: -1, until: this.tick + STAIRWELL };
  }

  private stepUnit(u: Unit, dt: number): void {
    const rule = this.rules.units[u.kind]!;
    const speed = this.army.speed(u) * this.army.pace(u);
    // Obsluha stroje se hýbe s ním.
    if (this.army.manning(u)) return;
    if (u.home) { this.stayHome(u, u.home); return; }
    // Hradba pod nohama zmizela: jednotka je zpátky na zemi.
    // (Kdo zrovna vychází dveřmi věže, má jako další uzel přízemí a jde dál.)
    const leaving = u.path.length > 0 && u.path[0]! < this.w * this.h;
    if (u.roof && u.path.length === 0 && roofAt(this, Math.floor(u.x), Math.floor(u.y)) === null) {
      // Střecha se změnila pod nohama: kdo stál na domě, je uvnitř, jinak spadl na zem.
      delete u.roof; u.up = false; delete u.post;
      if (homeAt(this, Math.floor(u.x), Math.floor(u.y))) u.home = { tile: this.tile(Math.floor(u.x), Math.floor(u.y)), spot: -1, until: this.tick + INDOORS };
    }
    if (u.up && !u.roof && !leaving && !this.hasUp(Math.floor(u.x), Math.floor(u.y)) && (u.path.length === 0 || towerCorner(this, Math.floor(u.x), Math.floor(u.y)) === null)) { u.up = false; u.path = []; if (u.job.type === 'move') u.job = { type: 'idle' }; }
    if (u.path.length > 0) {
      delete u.post;
      u.working = false;
      const next = u.path[0]!;
      const tiles = this.w * this.h;
      const nextUp = next >= tiles;
      const nx = (next % tiles) % this.w;
      const ny = Math.floor((next % tiles) / this.w);
      const onRoof = next >= 2 * tiles;
      if (onRoof !== (u.roof === true)) { this.throughHouse(u, onRoof, nx, ny, speed * dt); return; }
      if (!this.stands(next, rule.maxWade) || (onRoof ? !this.roofStep(u, next) : !this.bridgeStep(u, next, rule.maxWade))) {
        // Cestu mezitím něco zahradilo: najdi jinou, nebo zůstaň stát.
        const last = u.path[u.path.length - 1]!;
        const path = this.route(u, (n) => n === last, (last % tiles) % this.w, Math.floor((last % tiles) / this.w));
        u.path = path ?? [];
        if (!path) { u.job = { type: 'idle' }; this.events.push({ tile: next % tiles, text: 'Cesta je zahrazená.' }); }
        return;
      }
      const over = nextUp && !onRoof && !this.structureAt(nx, ny) ? this.viaductAt(nx, ny) : null;
      const [ox, oy] = nextUp && !over && !onRoof ? innerShift(this, nx, ny) : [0, 0];
      let [gx, gy] = over ? deckSpot(this.spanRule(over), over, nx, ny) : [nx + 0.5 + ox, ny + 0.5 + oy];
      // Oddíl jde vedle sebe, kde je místo; jinak středem jeden za druhým.
      const lane = !over && this.roomy(next) && this.roomy(this.nodeOf(u)) ? this.army.lane(u) : null;
      // Opatrný si na poli najde pěšinu nebo schodiště.
      const path = !nextUp && this.fields[next]! > 0 && this.army.careful(u) ? pathSpot(fieldsOf(this).terraces, next) : null;
      if (path) [gx, gy] = [nx + path[0], ny + path[1]];
      else if (lane) {
        const [ex, ey] = [nx - Math.floor(u.x), ny - Math.floor(u.y)];
        const l = Math.hypot(ex, ey) || 1;
        [gx, gy] = [gx + (ex * lane[0] - ey * lane[1]) / l, gy + (ey * lane[0] + ex * lane[1]) / l];
      }
      const dx = gx - u.x;
      const dy = gy - u.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const go = speed * dt * (!u.up && this.depthAt(u.x, u.y) > 0.05 && this.deckAt(u.x, u.y) === null && !pierAt(this, Math.floor(u.x), Math.floor(u.y)) ? 0.5 : 1) * ((u.roof ? roofClimbSpot(this, u.x, u.y) : climbSpot(this, u.x, u.y)) ? 0.25 : 1) * (u.up ? 1 : footing(this, this.tile(Math.floor(u.x), Math.floor(u.y)), this.wetness));
      if (d <= go) { u.x = gx; u.y = gy; u.up = nextUp; u.path.shift(); } else {
        u.heading = [dx / d, dy / d];
        const from = this.tile(Math.floor(u.x), Math.floor(u.y));
        u.x += (dx / d) * go;
        u.y += (dy / d) * go;
        // Na okraji mostu se patro mění hned na hraně čtverce, ne až v jeho středu.
        const here = this.tile(Math.floor(u.x), Math.floor(u.y));
        if (here !== from && here === next % tiles && (this.over[here] !== 0 || this.over[from] !== 0 || this.army.siege.ramp(u, from + (u.up ? tiles : 0), next))) u.up = nextUp;
        // Kdo vstoupil na schodiště, už patří k ochozu.
        if (nextUp && climbSpot(this, u.x, u.y)) u.up = true;
      }
      return;
    }
    if (u.job.type === 'move') u.job = { type: 'idle' };
    if (u.job.type === 'enter') { this.comeIn(u, u.job.tile, speed * dt); return; }
    if (u.job.type !== 'gather') { u.working = false; this.takePost(u, speed * dt); return; }

    const job = u.job;
    const t = this.tile(job.x, job.y);
    const hasTree = this.hasWood(t);
    if (job.what === 'tree' ? !hasTree : this.rocks[t]! <= 0) {
      const next = this.nearest(u, job.what);
      if (next === null || !this.startGather(u, next, job.what)) { u.job = { type: 'idle' }; u.working = false; }
      return;
    }
    u.working = true;
    const hx = job.x + 0.5 - u.x;
    const hy = job.y + 0.5 - u.y;
    const hd = Math.sqrt(hx * hx + hy * hy);
    if (hd > 0.01) u.heading = [hx / hd, hy / hd];
    job.timer += dt;
    if (job.timer < ((job.what === 'tree' ? rule.chopSeconds : rule.mineSeconds) ?? Infinity)) return;
    job.timer = 0;
    if (job.what === 'tree') {
      const tree = this.trees[t]!.find((tr) => this.canChop(tr))!;
      this.stock.wood = (this.stock.wood ?? 0) + Math.max(1, Math.round(this.rules.trees[tree.species]!.wood[tree.size]! * (tree.scale ?? 1)));
      tree.state = 'stump';
      this.rev.trees++;
    } else {
      this.rocks[t]!--;
      this.stock.stone = (this.stock.stone ?? 0) + 1;
      if (this.rocks[t] === 0) this.rev.rocks++;
    }
  }

  /** Nejbližší další surovina stejného druhu do šesti čtverců. */
  private nearest(u: Unit, what: 'tree' | 'rock'): number | null {
    let best: number | null = null;
    let bestD = 6.5 * 6.5;
    for (let t = 0; t < this.trees.length; t++) {
      if (what === 'tree' ? !this.hasWood(t) : this.rocks[t]! <= 0) continue;
      const d = ((t % this.w) + 0.5 - u.x) ** 2 + (Math.floor(t / this.w) + 0.5 - u.y) ** 2;
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  // ---------------------------------------------------------------- ukládání

  /** Uložením se spící voda probudí. Načtená hra začíná také vzhůru, takže obě pokračují bitově stejně. */
  save(): SaveFile {
    this.water.wakeAll();
    return structuredClone({
      format: 'hradby-hra' as const, version: 1 as const, map: this.map, tick: this.tick, rng: this.rng.state, stock: this.stock,
      levels: [...this.levels], soils: this.writeSoils(), roads: this.writeRoads(), mosaics: this.laidMosaics(), quays: this.writeQuays(), ...this.writeClutter(), soilRules: this.rules.soils, wallRules: this.rules.walls, unitRules: this.tuning(), climate: this.climate, tracks: [...this.tracks].flatMap((v, i): [number, number][] => (v > 0 ? [[i, v]] : [])), structures: this.structures, bridges: this.viaducts, trees: this.trees, rocks: [...this.rocks],
      ...this.savedFire(), sources: this.sources, lakes: this.lakes, units: this.units, army: this.army.save(), nextUnit: this.nextUnit,
      water: {
        depth: pack(this.water.depth), px: pack(this.water.px), py: pack(this.water.py),
        initial: this.water.initial, added: this.water.added, drained: this.water.drained,
        moisture: pack(this.water.moisture), rained: this.water.rained, evaporated: this.water.evaporated, percolated: this.water.percolated, fromSea: this.water.fromSea,
      },
    });
  }

  private savedFire(): { fire?: FireState } { const fire = this.fire?.save(); return fire ? { fire } : {}; }

  static load(file: SaveFile, rules: Rules): World {
    const f = structuredClone(file);
    const w = new World(f.map, rules, { soils: f.soilRules, walls: f.wallRules, units: f.unitRules });
    w.tick = f.tick;
    w.rng.state = f.rng;
    w.stock = { ...w.stock, ...f.stock };
    w.levels.set(f.levels);
    if (f.soils) w.readSoils(f.soils);
    if (f.roads) { w.readRoads(f.roads, f.mosaics); w.readQuays(f.quays); }
    if (f.fields) { w.readClutter(f); w.tidyStone(w.roads.keys()); }
    if (f.climate) w.climate = climateOf(f.climate);
    for (const [i, v] of f.tracks ?? []) { w.tracks[i] = v; w.trodden = true; }
    f.structures.forEach((s, i) => { w.structures[i] = s && structure(s, w.rules); });
    w.followGates();
    // Domy na mostě se spojují podle toho, na kterém mostě stojí, takže mosty musí být první.
    w.setViaducts(f.bridges ?? []);
    w.joinHouses();
    f.trees.forEach((t, i) => { w.trees[i] = t; });
    w.rocks.set(f.rocks);
    w.sources = f.sources;
    w.lakes = f.lakes ?? [];
    w.units = f.units;
    w.army.load(f.army);
    w.nextUnit = f.nextUnit;
    // Všechno, co si svět dopočítal z původní mapy, přestává platit.
    for (const k of Object.keys(w.rev) as (keyof World['rev'])[]) w.rev[k]++;
    w.refreshBed(0, 0, w.w - 1, w.h - 1);
    w.dropLoose(0, 0, w.w - 1, w.h - 1);
    w.refreshStairs(false);
    w.events.length = 0;
    w.water.depth.set(unpack(f.water.depth));
    w.water.px.set(unpack(f.water.px));
    w.water.py.set(unpack(f.water.py));
    w.water.initial = f.water.initial;
    w.water.added = f.water.added;
    w.water.drained = f.water.drained;
    // Starší uložené hry vsakování a počasí neznaly.
    if (f.water.moisture) w.water.moisture.set(unpack(f.water.moisture));
    w.water.rained = f.water.rained ?? 0;
    w.water.evaporated = f.water.evaporated ?? 0;
    w.water.percolated = f.water.percolated ?? 0;
    w.water.fromSea = f.water.fromSea ?? 0;
    w.setFire(f.fire ?? null);
    return w;
  }

  /** Zapamatuje si mapu, aby se k ní dalo vrátit. */
  mark(): Mark {
    const { water } = this;
    return {
      levels: this.levels.slice(), soils: this.soils.slice(), roads: this.roads.slice(), inlay: this.inlay.slice(), quays: this.quays.slice(), fields: this.fields.slice(), rocks: this.rocks.slice(),
      mosaics: [...this.mosaics], clutter: [...this.clutter], fences: [...this.fences], stairFeet: [...this.stairFeet], worn: [...this.worn], ashes: [...this.ashes],
      soilRules: this.rules.soils, wallRules: this.rules.walls, unitRules: this.rules.units, combat: this.rules.combat, soilIds: this.soilIds, climate: { ...this.climate }, fire: this.fire?.save() ?? null,
      structures: structuredClone(this.structures), viaducts: structuredClone(this.viaducts), trees: structuredClone(this.trees), sources: structuredClone(this.sources), lakes: structuredClone(this.lakes), poured: this.poured, units: structuredClone(this.units), army: this.army.save(), paid: { ...this.paid },
      water: { depth: Float32Array.from(water.depth), moisture: Float32Array.from(water.moisture), sums: SUMS.map((k) => water[k]) },
    };
  }

  /**
   * Vrátí mapu do zapamatovaného stavu a co se od té doby zaplatilo, vrátí do zásob. Čas běží dál a postavy zůstanou, kde jsou.
   * Voda se vrátí, jen když se změnilo něco, co ji drží nebo přivádí: terén, hradba, most, nábřeží nebo pramen. Kvůli domku by
   * se jinak vracel i déšť, který mezitím napršel. Překreslí se jen to, co je jiné.
   */
  restore(m: Mark): void {
    const { water, rev } = this;
    const other = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true; return false; };
    const differs = (a: unknown, b: unknown): boolean => JSON.stringify(a) !== JSON.stringify(b);
    const dry = (list: (Structure | null)[], houses: boolean): unknown => list.map((s) => (s && (houses || s.type !== 'house') ? { ...s, wet: 0 } : 0));
    const ground = other(m.levels, this.levels) || other(m.quays, this.quays);
    const spans = differs(m.viaducts, this.viaducts);
    const walls = differs(m.wallRules, this.rules.walls);
    const built = spans || walls || differs(dry(m.structures, true), dry(this.structures, true));
    const things = differs([m.clutter, m.fences, m.stairFeet, m.worn, m.ashes], [[...this.clutter], [...this.fences], [...this.stairFeet], [...this.worn], [...this.ashes]]) || other(m.fields, this.fields);
    const springs = differs(m.sources, this.sources);
    const flood = ground || spans || springs || m.poured !== this.poured || (built && differs(dry(m.structures, false), dry(this.structures, false)));
    if (ground) { this.levels.set(m.levels); this.quays.set(m.quays); rev.terrain++; rev.roads++; }
    if (differs([m.soilRules, m.soilIds], [this.rules.soils, this.soilIds]) || other(m.soils, this.soils)) { this.soils.set(m.soils); this.soilIds = m.soilIds; rev.soils++; }
    if (differs(m.mosaics, this.mosaics) || other(m.roads, this.roads) || other(m.inlay, this.inlay)) { this.roads.set(m.roads); this.inlay.set(m.inlay); this.mosaics.splice(0, this.mosaics.length, ...m.mosaics); rev.roads++; }
    if (other(m.rocks, this.rocks)) { this.rocks.set(m.rocks); rev.rocks++; }
    if (differs(m.trees, this.trees)) { m.trees.forEach((t, i) => { this.trees[i] = t; }); rev.trees++; }
    if (springs) { this.sources = m.sources; rev.sources++; }
    this.lakes = m.lakes;
    this.poured = m.poured;
    if (things) {
      for (const [mine, was] of [[this.clutter, m.clutter], [this.fences, m.fences], [this.stairFeet, m.stairFeet], [this.worn, m.worn], [this.ashes, m.ashes]] as [Map<number, unknown>, [number, unknown][]][]) { mine.clear(); for (const [k, v] of was) mine.set(k, v); }
      this.fields.set(m.fields);
      rev.clutter++;
      rev.structures++;
    }
    this.rules = { ...this.rules, soils: m.soilRules, walls: m.wallRules };
    if (m.unitRules !== this.rules.units) { this.army.refit(() => { this.rules = { ...this.rules, units: m.unitRules, combat: m.combat }; }); rev.units++; }
    this.climate = { ...m.climate, time: this.climate.time, flows: this.climate.flows };
    if (built) { m.structures.forEach((s, t) => { this.structures[t] = s; }); rev.structures++; }
    if (spans) this.setViaducts(m.viaducts);
    this.units = m.units.filter((u) => !this.army.fallen(u.id)).map((u) => this.units.find((o) => o.id === u.id) ?? u);
    this.army.restore(m.army);
    for (const [r, n] of Object.entries(this.paid)) this.stock[r] = (this.stock[r] ?? 0) + n - (m.paid[r] ?? 0);
    for (const [r, n] of Object.entries(m.paid)) if (this.paid[r] === undefined) this.stock[r] = (this.stock[r] ?? 0) - n;
    this.paid = { ...m.paid };
    if (ground || built || things) { this.refreshBed(0, 0, this.w - 1, this.h - 1); this.refreshStairs(false); }
    // Co mezitím shořelo, je zpátky, a tak musí být zpátky i oheň, jaký tehdy byl.
    this.setFire(m.fire);
    this.events.length = 0;
    if (flood) {
      water.depth.set(m.water.depth);
      water.moisture.set(m.water.moisture);
      SUMS.forEach((k, i) => { water[k] = m.water.sums[i]!; });
      // Zaokrouhlení v zapamatované hloubce nesmí vypadat jako ztracená voda.
      water.initial += water.balanceError();
    }
    water.wakeAll();
  }

  /** Současný terén, voda a objekty jako nová mapa. Zásoby, práce dělníků a vyšlapaný sníh do ní nepatří. */
  toMap(id: string, name: string, description: string): MapFile {
    const at = (t: number): { x: number; y: number } => ({ x: t % this.w, y: Math.floor(t / this.w) });
    const levels: string[] = [];
    for (let y = 0; y <= this.h; y++) {
      let row = '';
      for (let x = 0; x <= this.w; x++) row += this.isOuterVertex(x, y) ? '0' : encodeLevel(this.levels[y * (this.w + 1) + x]!);
      levels.push(row);
    }
    const water = Float32Array.from(this.water.depth, (v, i) => (this.water.sea[i] ? 0 : v));
    return structuredClone({
      ...(water.some((v) => v > 1e-4) ? { waterDepth: pack(water) } : {}),
      format: 'hradby-mapa' as const, id, name, description, width: this.w, height: this.h, seed: this.map.seed, levels,
      soils: this.writeSoils(), roads: this.writeRoads(), mosaics: this.laidMosaics(), quays: this.writeQuays(), ...this.writeClutter(), soilRules: this.rules.soils, wallRules: this.rules.walls, unitRules: this.tuning(), climate: this.climate,
      sources: this.sources, ...(this.lakes.length > 0 ? { lakes: this.lakes } : {}), ...this.savedFire(),
      structures: this.structures.flatMap((s, t) => (s ? [{ ...s, wet: 0, ...at(t) }] : [])),
      bridges: this.viaducts,
      trees: this.trees.flatMap((l, t) => l.map((tree) => ({ ...at(t), tree }))),
      rocks: [...this.rocks].flatMap((amount, t) => (amount > 0 ? [{ ...at(t), amount }] : [])),
      // Koho hráč postavil na místo v domě, stojí tam i na mapě; kdo v domě jen je, začne přede dveřmi.
      units: this.units.map((u) => {
        const note = this.army.note(u);
        if (u.home?.kept) return { kind: u.kind, ...note, x: u.home.tile % this.w, y: Math.floor(u.home.tile / this.w), spot: u.home.spot };
        if (u.up && !u.home) return { kind: u.kind, ...note, x: Math.floor(u.x), y: Math.floor(u.y), floor: u.roof ? 2 as const : 1 as const };
        const e = this.homeOf(u)?.doors[0];
        const [x, y] = e ? [e.x + SIDES[e.d]![0], e.y + SIDES[e.d]![1]] : [Math.floor(u.x), Math.floor(u.y)];
        return { kind: u.kind, ...note, x: Math.min(this.w - 2, Math.max(1, x)), y: Math.min(this.h - 2, Math.max(1, y)) };
      }),
    });
  }
}

function clampLevel(v: number): number {
  return Number.isFinite(v) ? Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(v))) : 0;
}

const LEVEL_CODES = 'jihgfedcba0123456789ABCDEF';

const short = (n: number): string => n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
export function encodeLevel(level: number): string { return LEVEL_CODES[level - MIN_LEVEL]!; }

function decodeLevel(code: string): number {
  const i = LEVEL_CODES.indexOf(code);
  return i < 0 ? 0 : i + MIN_LEVEL;
}

/** Float64 bez ztráty přesnosti do textu, aby načtená hra pokračovala bitově stejně. */
export function pack(a: Float64Array | Float32Array): string {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

function unpack(s: string): Float64Array {
  return new Float64Array(unpackBytes(s));
}

export function unpackBytes(s: string): ArrayBuffer {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Zkontroluje soubor s mapou; vrací seznam chyb česky. */
export function validateMap(m: MapFile): string[] {
  const e: string[] = [];
  if (m?.format !== 'hradby-mapa') return ['Soubor není mapa hry Hradby.'];
  if (!Number.isInteger(m.width) || !Number.isInteger(m.height) || m.width < 6 || m.height < 6 || m.width > 128 || m.height > 128) {
    return ['Rozměry mapy musí být celá čísla od 6 do 128.'];
  }
  if (!Array.isArray(m.levels) || m.levels.length !== m.height + 1) return [`Pole „levels“ musí mít ${m.height + 1} řádků.`];
  m.levels.forEach((r, i) => {
    if (typeof r !== 'string' || r.length !== m.width + 1 || /[^0-9A-Fa-j]/.test(r)) e.push(`Řádek ${i + 1} v „levels“ musí mít ${m.width + 1} znaků 0–9, A–F nebo a–j.`);
  });
  if (m.wallRules) e.push(...validateWalls(m.wallRules));
  if (m.soilRules) e.push(...validateSoils(m.soilRules));
  if (m.soils && (!Array.isArray(m.soils) || m.soils.length !== m.height || m.soils.some((r) => typeof r !== 'string' || r.length !== m.width))) {
    e.push(`Pole „soils“ musí mít ${m.height} řádků po ${m.width} písmenech.`);
  }
  if (m.roads && (!Array.isArray(m.roads) || m.roads.length !== m.height || m.roads.some((r) => typeof r !== 'string' || r.length !== m.width))) {
    e.push(`Pole „roads“ musí mít ${m.height} řádků po ${m.width} písmenech.`);
  }
  for (const o of m.mosaics ?? []) if (!o?.design || !Array.isArray(o.tiles) || o.tiles.some((t) => !Number.isInteger(t) || t < 0 || t >= m.width * m.height)) e.push('Pole „mosaics“ potřebuje u každého vzoru „design“ a seznam čtverců „tiles“.');
  if (m.fields && (!Array.isArray(m.fields) || m.fields.length !== m.height || m.fields.some((r) => typeof r !== 'string' || r.length !== m.width))) {
    e.push(`Pole „fields“ musí mít ${m.height} řádků po ${m.width} písmenech.`);
  }
  if (m.worn && (!Array.isArray(m.worn) || m.worn.length % 3 !== 0 || m.worn.some((v) => !Number.isInteger(v) || v < 0))) e.push('Pole „worn“ musí být trojice celých čísel x, y a počet průchodů.');
  if (m.waterDepth !== undefined && (typeof m.waterDepth !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(m.waterDepth) || atob(m.waterDepth).length !== m.width * m.height * SUB * SUB * 4)) e.push('Pole „waterDepth“ nemá správnou délku.');
  for (const f of m.furnish ?? []) if (![f.x0, f.y0, f.x1, f.y1].every(Number.isInteger) || !Array.isArray(f.groups) || !(f.density >= 0 && f.density <= 1)) e.push('Pole „furnish“ potřebuje celá čísla x0, y0, x1, y1, seznam groups a density od 0 do 1.');
  for (const [name, kinds] of [['clutter', m.clutter], ['fences', m.fences], ['ashes', m.ashes]] as const) for (const [kind, n] of Object.entries(kinds ?? {})) {
    if (!Array.isArray(n) || n.length % 3 !== 0 || n.some((v) => !Number.isInteger(v) || v < 0)) e.push(`„${name}.${kind}“ musí být trojice celých čísel x, y a místo.`);
  }
  if ((m.lakes ?? []).some((l) => typeof l?.level !== 'number' || !Number.isFinite(l.level))) e.push('Pole „lakes“ potřebuje u každého jezera číslo „level“.');
  for (const list of [m.sources, m.lakes, m.structures, m.forest, m.trees, m.rocks, m.units]) {
    for (const o of list ?? []) {
      if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || o.x < 1 || o.y < 1 || o.x > m.width - 2 || o.y > m.height - 2) e.push(`Objekt na [${o.x}, ${o.y}] leží mimo pevninu.`);
    }
  }
  return e;
}
