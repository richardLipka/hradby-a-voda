# Jednotky, oddíly a střelba

Stav: **hotových je všech pět kroků z kapitoly 12**, na klasické mapě i na křivé síti. Kapitoly 1 až 10 jsou původní návrh; v čem se hotová hra liší, říká kapitola 12.

## 1. Co se rozhodlo a proč

| Oblast | Návrh | Proč |
|---|---|---|
| Kde žije boj | jeden modul `src/sim/army/`, oba světy ho jen krmí polohami | chůze je dnes napsaná dvakrát (`world.ts`, `sit/postavy.ts`); boj podruhé psát nechceme. Stejně je udělaný požár (`fire.ts`) |
| Náhoda | `hash(id střelce, pořadí výstřelu)` | stejná hra dá stejný výsledek i po načtení a na pořadí jednotek nezáleží |
| Kryt | počítá se z výšky zábradlí a sklonu střely | výška sama ubírá kryt tomu dole a přidává tomu nahoře, není potřeba zvláštní tabulka |
| Oddíl | nejvýš 9 lidí, jedna cesta pro všechny | devět je přesně jeden čtverec; dnes si každý hledá cestu sám |
| Úroveň | jedno číslo 1 až 5 pro schopnost i výstroj | na postavě je hned vidět, jak je dobrá |
| Vlajka | odvozuje se z toho, kdo v budově je, neukládá se | nemůže se rozejít se skutečností |

## 2. Modul jednotek

```
src/sim/army/
  army.ts       stav všech vojáků a oddílů, krok času, ukládání
  squads.ts     tvary, přidělování míst, rozkazy oddílu
  shooting.ts   dosah, dráha, šance na zásah, zranění
  cover.ts      kryt z hradby, střechy, lodžie
  ranks.ts      zkušenosti a povýšení
  holders.ts    kdo drží kterou budovu
src/units/druh/          vlastnosti, chování a vzhled jednoho druhu, viz kapitola 14
public/data/combat.json  společná čísla střelby a krytu, strany a jejich znaky
```

Chůze zůstává tam, kde je. Modul zná vojáka jen podle `id` a na svět se ptá přes rozhraní:

```ts
export interface Battlefield {
  /** Kde voják je; null = uvnitř domu, není vidět ani se nedá trefit. */
  at(id: number): { x: number; y: number; h: number; still: boolean } | null;
  /** Výška překážky: terén, hradba, dům. */
  top(x: number, y: number): number;
  /** Zábradlí nebo zub mezi vojákem a směrem, odkud se střílí. */
  parapet(id: number, dx: number, dy: number): Parapet | null;
  /** Budova, ve které nebo na které voják je. */
  building(id: number): number | null;
  /** Volná místa kolem uzlu, na kterých se dá stát. */
  places(node: number, count: number): { node: number; post: number }[];
  walk(ids: number[], node: number): boolean;
}
export interface Soldier { id: number; side: number; hp: number; rank: number; xp: number; squad?: number; shots: number; phase: 'cover' | 'aim'; wait: number }
export interface Squad { id: number; side: number; members: number[]; shape: Shape; facing: number; order: Order; fire: 'free' | 'target' | 'hold'; target?: number }
```

- `World` i `Postavy` mají po jedné instanci `Army` a v každém kroku zavolají `army.step(dt)`.
- Rozkazy jdou dál přes příkazy (`squad`, `squadMove`, `squadFire`, `promote`), aby zůstal záznam partie.
- Ukládá se jeden blok `army`. Starší hry a mapy ho nemají: všichni patří první straně, mají plné životy a úroveň 1.
- **Zpět a Znovu vrací stavby, ne bitvu.** Dnešní vrácení kroku by padlého oživilo (vezme ho z uloženého kroku), proto si modul pamatuje `id` padlých a ty nevrátí.

## 3. Strany a vlajky

Strany jsou nejvýš čtyři: modrá, červená, žlutá, zelená. Každá má i znak (pruh, kříž, krokev, kosočtverec), aby se poznala i bez barvy. Barvu strany nese u dělníka halena, u lučištníka suknice přes zelenou halenu.

**Budova, ve které někdo je, má na střeše vlajku strany, která ji drží.**

| Kdo je uvnitř, na střeše, v lodžii, na balkoně, v arkádě nebo v podloubí | Vlajka |
|---|---|
| nikdo | žádná |
| lidé jedné strany | její vlajka |
| lidé více stran | té, která jich má víc |
| stejně z obou | vlajka na půl žerdi, zatím žádná strana nedrží |

- Počítají se i dělníci. Platí to pro dům jako celek, tedy i s přístavbami, a také pro věže a věžové brány, kde stojí posádka.
- Žerď stojí na nejvyšší části: na hřebeni šikmé střechy, v rohu ploché, na plošině věže mimo poklop. Kostelu zůstane kříž, vlajka jde na vedlejší část nebo na věž pod něj.
- Kreslí se zvlášť, ne do modelu domu. Jinak by se při každém příchodu skládala budova znovu. Praporec už ve stanech je (`pennant` v `src/render/camp.ts`), použije se stejný tvar a vlaje podle větru.
- V panelu Vybrat přibude u domu řádek „Drží: modrá strana, 6 lidí“.

## 4. Životy

| | Dělník | Lučištník | Kušičník |
|---|---|---|---|
| Životy na úrovni 1 → 5 | 40 | 50 → 62 | 50 → 62 |
| Zbroj na úrovni 1 → 5 | 0 | 0 → 3 | 2 → 5 |

- **Zranění** = `síla střely − 1,5 × max(0, zbroj − průraznost)`, nejméně 2.
- **Proužek životů** je vidět jen u vybraných a zraněných, aby obraz nezaplnily čárky.
- **Pod třetinou životů** jde voják o čtvrtinu pomaleji.
- **Léčení:** po chvíli klidu v domě své strany, ve stanu nebo u léčitele; viz kapitola 22.
- **Pád:** postava klesne, chvíli leží a zmizí. Bez krve.
- Oheň zraňuje, viz kapitola 22. Voda ne.

## 5. Oddíly

**Vznik.** Vybereš až devět vojáků a dáš „Vytvořit oddíl“. V režimu Rozmístit přibude volba „celý oddíl“, která postaví devět najednou. Lučištníci a kušičníci smí být spolu, dělníci ne. Klik na jednoho vybere celý oddíl, další klik na téhož jen jeho. (Alt je na křivé síti obsazený mazáním.) Dva oddíly se sloučí, když se do devíti vejdou; velký jde rozdělit.

**Tvary**

| Tvar | Čtverců | K čemu |
|---|---|---|
| Čtverec 3 × 3 | 1 | přesun a stání; výchozí |
| Řada | 3 vedle sebe, po třech | střelba, nikdo nestojí za druhým |
| Volně | 4 až 5, po dvou | proti střelbě, hůř se zasahuje do houfu |
| Zástup | jeden za druhým | sám se použije ve dveřích, na schodech, na lávce a v bráně |

Na hradbě, věži a střeše určují tvar místa z `postsAt`. Devět lidí obsadí tři čtverce úzkého ochozu, jeden a půl širokého, nebo tři malé věže.

**Pohyb**

1. Cesta se hledá jednou, pro velitele (nejvyšší úroveň, při shodě nejnižší `id`). Ostatní jdou po stejných uzlech, každý na svém místě ve tvaru.
2. Rychlost udává nejpomalejší. Když se poslední opozdí o víc než 3 čtverce, čelo počká.
3. V úzkém místě se oddíl stáhne do zástupu a za ním se zase srovná.
4. V cíli dostane každý nejbližší volné místo; dvojice, které by se křížily, si místa vymění. Místa se rezervují předem, takže se dva oddíly nehádají o jeden čtverec.
5. Kdo se nedostane (zavřela se brána), zůstane na dosažitelné straně a hlásí se jako odříznutý. Oddíl kvůli němu nestojí donekonečna, počká 10 s.

**Rozkazy** (ikony v panelu): jít, držet místo, ustoupit na zvolené místo, palba volná / na cíl / nestřílet. Tažením myši při rozkazu se určí, kam se oddíl postaví čelem, a předem se ukážou obrysy postav.

## 6. Kryt

Voják má dvě polohy: **kryje se a nabíjí**, nebo **se vykloní a míří** (lučištník 0,6 s, kušičník 0,8 s). Za cimbuřím stojí při nabíjení za zubem a při míření v mezeře.

```
sklon = (výška střelce − výška cíle) / vzdálenost
kryt  = (výška zábrany − odstup od ní × sklon) / výška postavy     omezeno na 0 až max
```

| Zábrana | Nabíjí | Míří | Odstup |
|---|---|---|---|
| Cimbuří | zub 0,30 | parapet 0,10 | 0,14 |
| Cimbuří tenké zdi, ochoz za zdí | 0,32 | 0,17 | 0,14 |
| Střílna u ochozu | 0,38 | 0,33 | 0,10 |
| Zídka ploché střechy | 0,13 | 0,13 | 0,20 |
| Dřevěné zábradlí, balkon | 0,10, nejvýš třetina krytu | stejně | 0,14 |
| Lodžie, arkáda, podloubí | sloup 0,38, nejvýš polovina krytu | 0,10 | 0,14 |

- Výška postavy je asi 0,38. **Dnešní gotický zub je nad ochozem vysoký jen 0,12, sahá tedy postavě sotva po třetinu.** Aby kryl a vypadalo to tak, má se zvýšit na 0,30 a mezi zuby přidat parapet 0,10. Týká se to hradeb od šířky „pro pěší“, bran a věží; tenká zeď s cimbuřím už vysoká je (0,17 + 0,15).
- Kryt platí jen z té strany, kde zábrana opravdu je. Hradba s ochozem na koruně má zuby po obou stranách a kryje i zezadu; ochoz za zdí je z města otevřený.
- Střílna omezí výhled na 30° na každou stranu.
- Kdo je uvnitř domu, nejde trefit a nestřílí. Střílí se ze střechy, z lodžie, balkonu, arkády a podloubí.

## 7. Střelba

```
k              = √(1 + 2 × převýšení / R)          R = největší dostřel na rovině
přesný dostřel = range × k                          největší dostřel = R × k
v přesném      = přesnost × (1 − 0,4 × (vzdálenost / přesný dostřel)²) × (1 − kryt)
za ním         = plynule klesá až na 0,2 × přesnost × (1 − kryt)          omezeno na 3 až 95 %
```

Vzorec pro `k` je šikmý vrh: střela vypuštěná pod 45° doletí na rovině R = v²/g a na místo o `převýšení` níž R × k. Blíž než `least` se nestřílí. Za přesným dostřelem letí střela vysokým obloukem. Počítá to `zones()` v `shooting.ts`, čísla jsou v `combat.json` (`falloff`, `lob`) a v `shot` nebo `engine` každého druhu (`far`, `least`).

| Kdo | Nejblíž | Přesný dostřel | Největší dostřel |
|---|---|---|---|
| Lučištník | 0,8 | 6 až 7 | 1,2× víc |
| Kušičník | 0,8 | 6 až 7 | 1,15× víc |
| Jízdní lučištník | 0,8 | 4,75 až 5,75 | 1,25× víc |
| Balista | 1,5 | 8 | 11 |
| Trebuchet | 5 | 11 | 14 |

**Obrysy na mapě.** Tlačítko Dostřel v dolní liště nebo zaškrtávátko v panelu nakreslí vybraným tři čáry: červenou (blíž nestřílí), zelenou (přesný dostřel) a žlutou čárkovanou (největší dostřel). Při povelu Na místo se ukážou samy. Skupina má jeden společný obrys a čáry počítají s výškou terénu, hradeb a domů, kam střela dopadne; co stojí v dráze, v nich není. Je to v `army/ranges.ts` a `render/rangeRings.ts`.

Převýšení je rozdíl skutečných výšek nohou, takže kopec, hradba, věž i střecha fungují stejně a sčítají se: hradba na kopci má obojí.

**Dráha.** Šíp letí obloukem (vrchol 0,18 × vzdálenost), šipka z kuše skoro rovně (0,05). Podél dráhy se každých 0,2 čtverce porovná výška s terénem, hradbami a domy; co překáží, to střelu zastaví. Z toho samo vyjde, že

- z kopce a z věže je vidět a střílí se přes nižší domy a hradby,
- lučištník přestřelí nízkou zeď, kušičník ne,
- pod patou vysoké hradby je mrtvý úhel.

**Průběh.** O zásahu se rozhodne při výstřelu, zranění přijde až s doletem (12 čtverců za sekundu). Když cíl mezitím padne, střela propadne. Kdo jde, nestřílí. Vlastní vojáky střela nezraní.

**Výběr cíle** třikrát za sekundu: nařízený cíl, jinak nejvyšší `šance × zranění`, s výhodou pro cíl, který jde dorazit. Oddíl si cíle rozdělí, aby na jednoho nestřílelo víc lidí, než je potřeba.

## 8. Lučištník a kušičník

Jeden rychlý a obloukem, druhý pomalý, přesný a proti zbroji.

| Na úrovni 1 → 5 | Lučištník | Kušičník |
|---|---|---|
| Přesnost | 50 → 66 % | 62 → 74 % |
| Přesný dostřel | 6 → 7 | 6 → 7 |
| Síla střely | 12 → 13 | 24 → 27 |
| Průraznost | 0 → 2 | 4 → 6 |
| Nabíjení | 2,0 → 1,7 s | 6,0 → 5,0 s |
| Míření | 0,6 s | 0,8 s |
| Rychlost chůze | 2,0 | 1,7 |

Kušičník má kroužkovou košili, železný klobouk, kuši přes prsa a toulec na šipky u pasu. Nabíjí s kuší opřenou o zem. Za zubem se kryje většinu času, proto je na hradbě nejsilnější, zato v poli proti lehkému nepříteli skoro vyrovnaný.

## 9. Povyšování

Zkušenost = způsobené zranění × (1 + 0,25 × (úroveň cíle − 1)). Jeden poražený nováček dá 50.

| Úroveň | Zkušenost | Lučištník | Nová schopnost | Kušičník | Nová schopnost |
|---|---|---|---|---|---|
| 1 Nováček | 0 | lovecký luk, kápě | střelba | dřevěná kuše, klobouk | střelba |
| 2 Střelec | 60 | tisový luk, chránič předloktí | **Salva**: oddíl vystřelí naráz | kuše s třmenem | **Salva** |
| 3 Zkušený | 150 | dlouhý luk, prošívanice | **Přes hradbu**: střílí na cíl, který vidí jen spolubojovník, za poloviční přesnost | hever k napínání | **Pavéza**: postaví si velký štít, kryt i v poli |
| 4 Mistr | 300 | kroužková kápě, bodkinové hroty | **Rychlé krytí**: míří o třetinu kratší dobu | ocelové lučiště | **Pevná ruka**: s cílem na mušce přesnost neklesá s dálkou |
| 5 Hejtman | 550 | brigantina, péro, praporek na zádech | **Zápalné šípy** (zapálí přes `fire.ts`) a **Velení** | plátová hruď, péro, praporek | **Průstřel**: šipka zasáhne i druhého v řadě a **Velení** |

- **Velení:** oddíl do 2 čtverců má přesnost +5 %. Víc hejtmanů se nesčítá.
- Povýšení má dva kroky: zkušenost ho **umožní** a u postavy se ukáže šipka, výstroj se **vyzvedne** v domě, který drží jeho strana. Stojí dřevo a kámen; v kovárně nebo u kováře polovinu. Při „Stavět zdarma“ se povýší tlačítkem kdekoli.
- Úroveň je vidět na výstroji. U vybraného oddílu se navíc ukážou krokve (1 až 5).
- V režimu Rozmístit jde úroveň zvolit rovnou, aby se dala postavit připravená posádka.

## 10. Obsazování budov

Oba střelci mají dýku: 6 zranění za sekundu na vzdálenost do 0,6. Bez ní by nešlo budovu vzít a vlajka by se nikdy nezměnila.

- Do domu, který drží soupeř, se smí vejít. Uvnitř se bojuje dýkami po dvojicích, dokud nezůstane jedna strana. Útočník vchází po jednom, obránce má proto výhodu.
- Kdo stojí na střeše nebo v lodžii, sejde dovnitř pomoct.
- Po boji se vlajka změní sama podle kapitoly 3.
- Bránu otevře zevnitř jen strana, která ji drží. Prorážení bran a hradeb do tohoto návrhu nepatří.

## 11. Vyvážení ověřené modelem

Čísla výš nejsou od stolu. Vyzkoušel jsem je na 500 bojích pro každou dvojici ([model](jednotky-model.mjs), spustí se `node docs/jednotky-model.mjs`). Počítá životy, zbroj, kryt, výšku a rozptyl palby; nepočítá pohyb, překážky v dráze ani schopnosti z kapitoly 9. První odhad byl o hodně mimo: kušičník i úroveň 5 vyhrávali pokaždé, proto jsou rozdíly mírnější.

| Střet na 5 čtverců | Vyhraje první strana | Zbude |
|---|---|---|
| 9 lučištníků : 9 lučištníkům, rovina | 50 % | 2 : 2 |
| 9 na kopci (1,5) : 9 dole | 70 % | 4 : 1 |
| 9 na hradbě s dnešními zuby : 12 dole | 29 % | 1 : 4 |
| 9 na hradbě se zvýšenými zuby : 14 dole | 99 % | 7 : 0 |
| 9 na hradbě se zvýšenými zuby : 18 dole | 64 % | 3 : 3 |
| 9 na hradbě se zvýšenými zuby : 27 dole | 0 % | 0 : 20 |
| 4 na věži : 9 dole (na 6 čtverců) | 77 % | 2 : 1 |
| 9 kušičníků : 9 lučištníkům, rovina | 66 % | 3 : 2 |
| 9 kušičníků na hradbě : 20 lučištníkům dole | 83 % | 4 : 1 |
| 9 na úrovni 2 : 9 na úrovni 1 | 70 % | 4 : 1 |
| 9 na úrovni 5 : 16 na úrovni 1 | 97 % | 6 : 0 |

Hradba tedy vydá zhruba za dvojnásobek lidí, výška sama za málo a trojnásobná přesila hradbu vezme. Střet trvá půl až dvě minuty, takže se stihne manévrovat.

## 12. Postup

Každý krok jde vyzkoušet sám a dělá se hned pro obě varianty, se stejným panelem.

**Co z kroku 1 vzniklo.** `src/sim/army/army.ts` (strany, životy, léčení, padlí, ukládání), `holders.ts` (kdo co drží), `places.ts` (budova na rovné mapě; na síti totéž dělá `budova` v `sit/postavy.ts`), `public/data/combat.json` (strany, léčení, zranění). Kreslí `render/figures.ts` (postavy, proužek životů, pád), `render/flags.ts` (vlajky) a `render/flagSpot.ts` (kde stojí žerď). Všechno je společné oběma mapám. Zraňovat zatím nemá co, to přijde se střelbou; `army.hurt` je připravené a vyzkoušené v testech.

Do vlajky na věži se počítá jen ten, kdo na ní stojí, ne kdo jí prochází po hradbě.

**Co z kroků 2 až 5 vzniklo.** Všechno je společné oběma mapám, každá jen dodá své bojiště (`Battlefield` ve `field.ts`): rovná v `worldField.ts`, síť metodou `bojiste` v `sit/postavy.ts`.

| Soubor | Co dělá |
|---|---|
| `army/squads.ts` | oddíly, tvary, společný pochod a rozdělení míst |
| `army/battle.ts`, `army/shooting.ts` | výběr cíle, míření, let střely, dýky, boj v domech, salvy; `shooting.ts` jsou jen vzorce |
| `army/cover.ts` | kryt z hradby, střechy a lodžie a výška překážek v dráze střely |
| `army/army.ts` | rozkazy, povyšování, léčení, ukládání |
| `units/*/model.ts`, `render/unitParts.ts`, `render/shots.ts` | výstroj pěti úrovní; společné díly postav a koní; střely, prach při nárazu a obrysy míst pro oddíl |
| `ui/units.ts`, `ui/unitClick.ts` | panel; co znamená klik na postavu, na soupeře a na bránu |

Úrovně a výstroj jsou v `src/units/druh/rules.json` (`ranks`), kryt, schopnosti a pochod v `combat.json` (`covers`, `skills`, `march`, `melee`).

**V čem se hra liší od návrhu nebo ho doplňuje**

- **Dělník** se umí bránit, dává 3 zranění za sekundu (střelec 6). Do oddílu nesmí a neutočí na povel.
- **Ústup a úprk** popisuje kapitola 17.
- **Na cíl** dojde oddíl na dostřel sám. S rozkazem držet místo se nehne, a kdo na cíl nedostřelí, zůstane stát.
- **Kapacita domu** platí pro každou stranu zvlášť, jinak by se do plného domu nedalo vtrhnout. Stejně tak soupeř na věži nezabírá místo útočníkům.
- **Držet místo** platí i v domě: kdo má tenhle rozkaz a stojí na střeše nebo v lodžii, dolů bojovat nejde.
- **Cizí bránu** postavy neotevřou. Nástroj Brána a procházka ano, ty patří staviteli.
- **Zápalné šípy** mají všichni lučištníci, pěší i jízdní. Zkrátí dostřel na 85 % a prodlouží nabíjení o čtvrtinu (`shooting.flame`); hejtman střílí bez ztráty a jeho šípy chytají dvakrát snáz. Šíp zapálí místo dopadu asi v každém osmém případě (`shooting.kindle`), jen když tam má co hořet. Platí to i pro střelbu na místo a pro šípy, které minuly.
- **Boření staveb** v návrhu nebylo, umějí ho obléhací stroje z kapitoly 18.
- **Výstroj** se zaplatí natrvalo, krok zpět ji nevrátí.
- **Kdo zůstane odříznutý** zavřenou bránou, stojí na své straně. Zvláštní hlášení zatím není.

Výsledky bitev hlídá `test/bitva.test.ts`, oddíly `test/oddily.test.ts`. Testy odehrají jen pár bitev, takže kontrolují pořadí sil, ne přesná procenta z tabulky v kapitole 11.

| Krok | Obsah | Hotovo, když |
|---|---|---|
| 1 ✓ | modul, strany, životy, **vlajky na budovách**, volba strany v panelu | vejde-li někdo do domu, objeví se vlajka; po odchodu zmizí; uložení a mapa si strany pamatují |
| 2 ✓ | oddíly, tvary, rozkazy, společná cesta | devět lidí projde bránou, vyjde na hradbu a rozestaví se bez překrývání |
| 3 ✓ | vyšší zuby, kryt, střelba, kušičník | pořadí sil v testu odpovídá tabulce v kapitole 11 |
| 4 ✓ | zkušenosti, povyšování, vzhled úrovní, schopnosti | pět úrovní je k rozeznání od pohledu |
| 5 ✓ | dýky a dobývání budov | dobytý dům změní vlajku |

Soupeř řízený počítačem přijde až potom. Do té doby hraješ za obě strany přepnutím v panelu a oddíly na sebe střílejí samy.

## 13. Co je potřeba rozhodnout

U každé otázky je volba, se kterou návrh počítá.

1. **Zůstane vlajka, když posádka odejde?** Návrh: ne, podle zadání ji má budova, ve které někdo je.
2. **Mají padlí zmizet, nebo se jen vyléčit doma?** Návrh: zmizí.
3. **Smí střela zranit vlastní?** Návrh: ne.
4. **Má se výstroj platit?** Návrh: ano, ale ne při „Stavět zdarma“.

## 14. Druhy jednotek jako moduly

Každý druh má vlastní složku `src/units/druh/` a v ní tři soubory:

| Soubor | Co v něm je |
|---|---|
| `rules.json` | vlastnosti: jméno, popis, role, životy, rychlost, zbraň, pět úrovní, schopnosti, síla proti jiným rolím (`against`) |
| `unit.ts` | chování: seznam věcí, které v boji zkouší, a výjimky z obecných pravidel |
| `model.ts` | vzhled všech pěti úrovní a obrázek do panelu |

**Jak přidat nový druh:** zkopíruj složku nejpodobnějšího, přejmenuj ji a uprav. Nikam jinam se nepíše: hra složku najde sama, zařadí ji do panelu podle `order`, umí ji uložit a na obou mapách funguje stejně. Chybu v číslech popíše česky při spuštění. `test/druhy.test.ts` ohlídá, že nic nechybí a že se úrovně liší vzhledem.

Chování se skládá z hotových dílů v `src/sim/army/acts.ts`: `fight` (bije se), `fightPassing` (seká i za jízdy), `shoot` (střílí), `chase` (vyrazí na soupeře), `hunt` (vyrazí jen na jednu roli), `charge` (nájezd), `rideOn` (projede a najede znovu), `hold` (drží řadu), `evade` (ujíždí). Co všechno jde změnit, popisuje `UnitBehavior` v `src/sim/army/unit.ts`.

### Kdo proti komu

| Druh | Poráží | Prohrává s |
|---|---|---|
| Lučištník, kušičník | kopiníky | šermíři, jízdou |
| Šermíř | střelce, kopiníky | jízdou |
| Kopiník | jízdu | střelci, šermíři |
| Těžký jezdec, lehký jezdec | střelce, šermíře | kopiníky |
| Jízdní lučištník | střelce, šermíře | kopiníky, ostatní jízdou |

Měřeno na bitvách devět na devět na rovině, osm pro každou dvojici a na úrovních 1, 3 a 5. Většina dvojic dopadla jednoznačně. Nejtěsnější jsou kopiníci proti těžké jízdě od třetí úrovně (vyhrají asi tři ze čtyř) a proti jízdním lučištníkům na páté (asi dva ze tří).

### Nájezd

Jezdec, který má rozjezd, vrazí do prvního před sebou a zraní ho jednou velkou ranou. Těžký potřebuje aspoň 1,6 čtverce a plnou sílu má po třech, lehký 1,2 a 2,5. Bez rozjezdu se jen bije. Kde došlo k nárazu, zvedne se prach.

### Řada kopí

Kopiníci ji postaví rozkazem v panelu. Oddíl se srovná do řady, sekundu stojí a skloní kopí. V úhlu 55° na každou stranu od směru pohledu zraní víc, dostanou míň a nájezd se o ně rozbije: zraněný je jezdec. Z boku a zezadu jsou naopak zranitelnější než bez řady. Za pochodu řada neplatí. Hejtman umí ježka, který kryje dokola.

### Omezení jízdy

- Jezdci nesmějí na hradby, na střechy ani do domů. Mosty a brány projedou.
- Na čtverec se vejdou nejvýš čtyři.
- Pěší a jezdci netvoří společný oddíl. Společný pluk ano, viz kapitola 15.

### Boj zblízka

Šermíři, kopiníci a jízda s kopím nebo šavlí vyrazí sami na soupeře, kterého mají na dohled a dojdou k němu. Po boji se oddíl zase srovná. „Držet místo“ nebo vypnuté „Útočit samostatně“ je nechá stát.

## 15. Pluky a formace

Oddíl je nejvýš devět lidí. Pluk spojí až 81 vojáků všech druhů, i pěší s jezdci, a řídí se jako celek. Pluků může být dvanáct. Oddíly uvnitř pluku zůstanou a dají se dál poslat zvlášť; s dalším rozkazem celého pluku se zase zařadí.

### Ovládání

- **Výběr:** Shift a tažení vybere vojáky v obdélníku, Shift a klik přidá další. Klik na postavu vybere její pluk, pomalý druhý klik oddíl, třetí jen ji. Dvojklik vybere všechny své na tomtéž čtverci, trojklik všechny stejného druhu, kteří jsou na obrazovce.
- **Lišta dole:** „Uložit jako pluk“ dá výběru číslo a kartu. Klik na kartu pluk vybere, dvojklik k němu přesune pohled. Stejně funguje Shift + 1 až 9.
- **Povely v liště:** formace, řada kopí, nájezd, střelba na místo, ústup, úprk, stát a otočení čela.
- **Přesun:** klik na místo, tažením se určí čelo a na zemi se ukážou místa. Klik na soupeře je útok.
- **Panel vlevo:** kolik řad má obrana, míra agrese, rozpustit pluk.

### Formace

| Formace | K čemu |
|---|---|
| Řada | Kopiníci a pěchota vpředu v jedné až čtyřech řadách, střelci za nimi, jízda na křídlech, jízdní lučištníci vzadu |
| Čtverec | Totéž na malém místě, jízda za střelci |
| Klín | Hrot vpředu, jízda první; výchozí pro samotnou jízdu |
| Zástup | Tři vedle sebe, na cesty, mosty a do bran |
| Kruh | Obrana dokola čelem ven, střelci a koně uvnitř |
| Volně | Velké rozestupy |

Vpředu stojí vždycky nejdřív kopiníci, potom ostatní pěchota a až za nimi střelci. Kam druh patří, se pozná z jeho vlastností (`brace`, `shot`, `mounted`), takže nový druh se zařadí sám.

### Jak to chodí

- Delší přesun má tři části: srovnat se do směru pochodu, dojít a otočit se, kam má čelo mířit. Na ústupu se nesrovnávají.
- Jdou tempem nejpomalejšího. Kdo má kratší cestu, jde pomaleji, kdo zaostal, přidá. V bráně se zúží a za ní zase srovnají.
- **Útok:** pluk jde na soupeře ve formaci. Jízda vyrazí pět čtverců před ním, pěchota 2,6 a střelci zůstanou stát za ní.
- **Nájezd:** jezdci z pluku se srovnají čelem k cíli, nejdéle šest sekund, a vyrazí naráz. Pěší zůstanou, kde jsou, a jezdci se k nim po boji vrátí.
- **Míra agrese** říká, jak daleko vojáci sami vyrazí; viz kapitola 17. Po boji se pluk srovná zpátky.
- V kruhu míří řada kopí na všechny strany.

Kód: tvary jsou v `src/sim/army/formation.ts`, pohyb pluku v `troops.ts` vedle něj, lišta v `src/ui/troops.ts`. Obě mapy používají totéž. Pluk se ukládá u svých lidí jako `troop`.

## 16. Ladění vlastností

Tlačítko „Upravit vlastnosti jednotek…“ v panelu Postavy otevře editor, stejný na obou mapách. Změna platí hned i pro vojáky na mapě; každému zůstane stejný podíl životů. Vrátí ji tlačítko Zpět.

### Co se dá nastavit

- **Rychlé ladění:** životy, rychlost a síla útoku se změní na všech úrovních ve stejném poměru. „Co přidá povýšení“ říká, jak velký je rozdíl mezi úrovněmi; 0 % znamená, že povýšení nic nepřidá, 100 % je původní stav.
- **Útok proti typům:** násobek zranění proti dělníkům, střelcům, šermířům, kopiníkům a jízdě, od 0,2 do 6. Nad 1 je druh silný, pod 1 slabý. Platí pro střely, boj zblízka i nájezd.
- **Tabulka úrovní:** každé číslo zvlášť, i zkušenosti a cena výstroje. Rychlost může mít každá úroveň jinou; v souborech mají zatím všechny úrovně stejnou. Co je jiné než původně, je oranžové.

Vlevo je náhled výstroje všech pěti úrovní, ukazatele vybrané úrovně se zeleným koncem za to, co přidá další, a porovnání proti každému typu. Porovnání je odhad na stejné úrovni: nepočítá nájezd, řadu kopí, štít ani kryt.

### Co je vidět ve hře

- V panelu mají vybraní i ti, které teprve rozmisťuješ, stejné ukazatele jako v editoru.
- „Úrovně a životy vidět u všech“ ukáže krokve a proužky životů nad každou postavou, i nad soupeři.
- Najetí myší na postavu ukáže její úroveň a životy a u soupeře i to, jak silný je na něj útok vybraných a kolik od něj dostanou.
- Povýšeného obletí zlaté jiskry.

### Ukládání a soubory

Ukládá se jen rozdíl proti souborům v `src/units`, takže i starší mapa dostane nové druhy a schopnosti. V klasické hře i v mapě je to `unitRules`, na křivé síti `pravidla.units`. Klasická hra si poslední nastavení pamatuje i pro nové mapy. „Stáhnout rules.json“ dá celý soubor druhu, který stačí uložit do jeho složky, a změna platí natrvalo.

Kód: meze, skládání a odhad síly jsou v `src/sim/army/tuning.ts`, editor v `src/ui/unitEditor.ts`, ukazatele a štítek v `src/ui/unitStats.ts`. Při otevření zápisu se hodnoty ořežou do mezí a nesmysly se vynechají.

## 17. Míra agrese, ústup, pohyb a střelba z hradeb

**Míra agrese** patří pluku a má tři čísla: na jakou vzdálenost vojáci sami vyrazí, jak daleko od svého místa smějí, než se začnou vracet, a na jakou vzdálenost střelci střílejí. Čtyři hotové nálady jsou Držet, Opatrně, Bojovně a Bez ohledu (`MOODS` v `troops.ts`), posuvníky dovolí cokoli mezi tím. Rozkaz k útoku na konkrétního soupeře platí vždycky.

| Povel | Co se stane |
|---|---|
| Ústup | Jdou pomalu a čelem k nepříteli. Střelci, ke kterým se nikdo s mečem nedostal na 3 čtverce, se zastavují a kryjí ostatní |
| Úprk | Co nejrychleji pryč, bez střelby a bez obrany |

Oba povely platí hned a směr si vojáci najdou sami. Klik na mapu určí kam, další stisk tlačítka je zastaví. Kód je v `retreat.ts`.

**Povrch a déšť.** Volná půda i vyšlapaná pěšina v dešti zpomalují, v lijáku na 65 % (`mud`). Po zpevněné cestě (`paved` v `roads.json`) se jde vždycky stejně a o pětinu rychleji než po suché zemi, po pěšině o desetinu. Čísla jsou v `combat.json` pod `march.ground`, výpočet v `src/sim/footing.ts`.

**Opatrně** je zaškrtávátko v panelu a má ho i dělník. Cesta se pak vyhýbá polím, vinicím a zahradám a na terasách se drží cestiček a schodišť. Jinudy než přes pole se jde, jen když to jde.

**Střelba z hradeb.** Kdo stojí na věži nebo na ochozu, nedostřelí k její patě: střela nesmí mířit dolů strměji než `shooting.steep`. Patu musí krýt střelci z vedlejší věže nebo ze země.

**Na místo** střílejí střelci, balista a trebuchet i tehdy, když tam nikdo není. Kdo nedostřelí, popojde. Střela zraní toho, kdo na čtverci zrovna stojí.

**Jezdci** při nájezdu sklopí kopí.

## 18. Obléhací stroje

Stroj je postava jako každá jiná, ve složce `src/units/` a s rolí `stroj`. Od ostatních ho odlišuje `engine` v `rules.json`: co umí, kolik lidí potřebuje, dosah, síla a kde obsluha stojí. Úrovně nemá a do pluku nepatří.

| Stroj | Obsluha | Co umí |
|---|---|---|
| Beranidlo | 2 až 6 | Přijede až ke stavbě a buší do ní |
| Balista | 2 až 3 | Oštěp prorazí dva za sebou. Bez rozkazu střílí po nejbližším soupeři |
| Trebuchet | 3 až 5 | Hází přes hradby, boří stavby a zraní každého soupeře kolem dopadu |
| Obléhací věž | 4 až 8 | Přistaví se k hradbě vysoké nejvýš 3,6 a vlastní vojáci po ní vyjdou na ochoz. Do brány ani pod most se nevejde |

- **Obsluha:** bez ní se stroj nehne ani nevystřelí, s neúplnou jede a buší pomaleji. S rozkazem se svolá sama z nejbližších volných pěších vojáků do 14 čtverců, nejdřív z těch, kdo jsou ve výběru. Kdo dostane jiný rozkaz, od stroje odejde.
- **Nabíjení:** balistu a trebuchet nabije jen plná obsluha, z nabitých vystřelí i jediný člověk. Nově postavený stroj je nabitý. Stav nabití se ukládá.
- **Střely** (`engine.loads`): trebuchet hází kámen, zápalnou střelu nebo mrtvou krávu, balista oštěp nebo zápalný oštěp. Výměna střely znamená nabít znovu.
- **Mrtvá kráva:** na 25 sekund zamoří okruh 1,7 čtverce. Kdo v mraku stojí, i vlastní, otráví se: ještě 10 sekund po odchodu ztrácí 2 životy za sekundu. Déšť mrak rozežene dřív, lékárník a lazebník otravu vyléčí. Uvnitř domu se nikdo neotráví. Otrava se ukládá, mrak a letící střely ne.
- **Hoření** (`combat.json`, `blaze`): stroj chytne od zápalného šípu s pravděpodobností 5 % (místo na zemi a dům 12 %), od ohně hned vedle 6 % za sekundu. Oheň sílí a bere životy. Plná obsluha ho uhasí, pomáhá i déšť, ale mezitím nikdo nenabíjí ani netlačí. Bez lidí stroj shoří.
- **Rozkazy:** klik na hradbu, věž, bránu nebo dům znamená útok, klik jinam přesun.
- **Boření:** kolik stavba vydrží, je v `combat.json` pod `siege`. Zeď se rozsype, věž a dům zůstanou v troskách a z brány zmizí vrata, takže už nejde zavřít. Poškození (`dent`) se ukládá se stavbou.
- **Obrana:** šípy strojům skoro nevadí, zápalné ano. Nejúčinnější je pobít obsluhu.
- **Zrušení věže:** když věž odjede, přechod na hradbu zmizí a kdo je nahoře, musí dolů jinudy.

Kód je v `src/sim/army/siege.ts`, mapy dodají jen `bulwark`, `batter`, `beside`, `deck`, `carry`, `alight` a `rain` z `field.ts`. Hlídá to `test/oblehani.test.ts` a `test/strelivo.test.ts`, kapitolu 17 `test/pohyb.test.ts`.

## 19. Hašení, úroda a drancování

**Hasit** umějí všichni pěší včetně dělníků. Tlačítko je v panelu, když někde hoří. Každý běží k nejbližší vodě, nabere kbelík, doběhne na dostřik od nejbližšího ohně, vychrstne ho a běží znovu. Když nehoří, vrátí se, kde byl. Jakýkoli jiný povel hašení ukončí. Nabírat se dá z řeky a jezera (nejvýš 1,2 pod břehem) a ze studny, kašny nebo koryta. Šanci kbelíku popisuje [pozar.md](pozar.md).

**Úroda** se počítá z polí, na kterých teď něco roste nebo zraje. Vydrancovaná a shořelá políčka zůstávají v celkovém počtu, takže podíl ukazuje, kolik se zachránilo. Číslo je vidět v panelu nástroje na plodiny. Pro mise ho vrací `world.harvest()` a `postavy.sklizen()`:

```ts
{ total: 60, left: 37.4, share: 0.62, lost: 18, grain: { total, left }, crops: { psenice: { total, left } } }
```

Mise „zachraň přes polovinu úrody“ je tedy podmínka `share > 0.5`, jen pro obilí `grain.left > grain.total / 2`.

**Pošlapání:** každý voják, jezdec nebo stroj, který na políčko s úrodou vkročí, ubere pětinu, po pátém průchodu je políčko zničené. Dělníci a ti, kdo zrovna hasí, neškodí. Opatrný voják ve vinici, na chmelnici a v zahradě chodí po pěšinách a neponičí nic. Nové osetí úrodu obnoví.

**Drancovat:** vojáci po kliknutí na pole zničí celé souvislé pole stejné plodiny (nejvýš 200 políček), každé za 3 sekundy.

Čísla jsou v `combat.json` pod `bucket` a `plunder`. Hašení a drancování řídí `src/sim/army/chores.ts`, výpočet a vzhled pošlapaného pole `src/sim/harvest.ts`, oboje je společné oběma mapám. Ukládá se pošlapání (`worn`, na křivé síti `poslap`), shořelá úroda (`ashes`, `popel`) i rozdělaná práce vojáků. Hlídá to `test/uroda.test.ts`.

## 20. Lodě

Čtyři dřevěné lodě se ovládají jako ostatní jednotky. Spustit jdou jen na dost hlubokou vodu.

| Loď | Uveze | Ponor | Životy | Rychlost |
| --- | --- | --- | --- | --- |
| Říční člun | 4 | 0,12 | 110 | 1,7 |
| Říční veslice | 10 | 0,18 | 230 | 1,9 |
| Námořní veslice | 24 | 0,28 | 480 | 2,4 |
| Koga | 28, i koně | 0,34 | 720 | 1,5 |

- **Plavba:** klik na vodu znamená doplout a zakotvit, klik na břeh nebo molo přirazit bokem. Molo má přednost před břehem, loď se k němu uváže lany. Kde je mělko, úzko nebo nízký most, tam nedopluje.
- **Nalodění:** vyber vojáky a klikni na loď, dvojklik vybere loď samotnou. Loď, která stojí dál od břehu, jim připluje naproti. Po molech se chodí.
- **Vylodění:** tlačítko Vylodit, nebo klik posádky na souš.
- **Boj:** lidé na palubě střílejí a kryje je bok lodi. Šípy lodi skoro neškodí (`against.lod`).
- **Hoření:** loď chytne jako obléhací stroj, hasí ji lidé na palubě. Když shoří, potopí se: kdo je u břehu, zachrání se, na hluboké vodě utone.

Vlastnosti jsou v `ship` v `rules.json` každé lodi, chování v `src/sim/army/fleet.ts`, trupy v `src/render/ships.ts`. Mapy dodají jen `sea` z `field.ts`: hloubku, hladinu, mola a kam se dá vystoupit. Ukládá se poloha, směr, plavba i lidé na palubě. Hlídá to `test/lode.test.ts`.

## 21. Ukázkové mapy

V klasické hře i ve městě na křivé síti je v seznamu map deset ukázek: čtyři začínají „Lodě“ a šest „Bitva“. Obě strany stojí v plucích a nikdo nevyrazí, dokud nedostane rozkaz nebo nepřijde soupeř blízko.

| Mapa | Co vyzkoušet |
| --- | --- |
| Lodě: přístav | naloďování z mola, koně na koze, převoz na ostrov |
| Lodě: vylodění | loďstvo s celým vojskem proti bráněnému břehu |
| Lodě: bitva na jezeře | střelba z paluby a hořící lodě |
| Lodě: řeka s brodem | loď propluje, pěší musí brodem |
| Bitva: pěší proti pěším | dvě stejná vojska |
| Bitva: jízda proti kopím | nájezd, řada kopí, jízdní lučištníci |
| Bitva: souboj střelců | luky proti kuším |
| Bitva: všechny zbraně | 140 lidí a strojů |
| Bitva: hrstka veteránů | málo mistrů proti mnoha nováčkům |
| Bitva: cvičiště | všechny druhy, úrovně a stroje proti terčům |

Plány jsou v `src/sim/armyDemo.ts`. Nový se přidá do `PLANS` a do `public/data/maps/index.json`; soubor mapy zapíše `ZAPIS=1 npx vitest run test/vojskoDemo.test.ts`. Na síť ho převádí `src/sit/ukazkaVojska.ts`, tam ale bez staveb a stromů. Co jednotkám ještě chybí, je v [rozbor-jednotek.md](rozbor-jednotek.md).

## 22. Oheň a léčení

| Nastavení (`combat.json`) | Význam | Základ |
| --- | --- | --- |
| `healing.rest` | kolik sekund klidu předchází léčení | 8 |
| `healing.home` | životů za sekundu v domě, který drží vlastní strana | 1 |
| `healing.tent` | životů za sekundu ve stanu, i pro jezdce | 0,6 |
| `healing.healer` | životů za sekundu u léčitele; vyléčí i otravu | 3 |
| `healing.crafts` | řemesla, která léčí | lékárník, lazebník |
| `heat.open` | kolik životů za sekundu bere oheň venku | 8 |
| `heat.inside` | totéž v hořícím domě | 5 |

- **Klid** znamená stát uvnitř bez boje a bez poplachu. Pohyb, boj a oheň odpočet vrátí na začátek. Na ploché střeše, na věži a venku se neléčí.
- **Zraněný** zůstane uvnitř domu, dokud se nevyléčí.
- **Oheň** pálí podle své síly každého bez ohledu na stranu. Na zemi pálí tráva, stromy a stavba, na ochozu a na střeše jen stavba a střecha.
- **Útěk:** kdo v ohni stojí, sám z něj odejde, i z hořícího domu. Zůstane obsluha u stroje a kdo se právě bije. Cesty vedou kolem ohně, když je kudy; kdo už je na cestě, tomu se cesta nezmění.
- **Stroje a lodě** hoří po svém, viz kapitoly 18 a 20.

Všechna čísla kromě seznamu řemesel jdou měnit i ve hře: Postavy → Upravit vlastnosti jednotek → Léčení a oheň. Ukládají se s mapou jako ostatní úpravy jednotek, pod jménem `*`. Kód je v `src/sim/army/care.ts`, hlídá ho `test/pece.test.ts`.
