# Návrh hry

## Rozhodnutí

| Oblast | Volba | Proč |
|---|---|---|
| Jazyk | TypeScript | v prohlížeči běží jako JavaScript, typy hlídají chyby v simulaci |
| Grafika | Three.js | plné 3D bez závislosti na herním editoru; modely vznikají v kódu |
| Nástroje | Vite, Vitest | okamžité ukázky a testy |
| Ukládání | IndexedDB a soubory JSON | hry i vlastní mapy zůstávají v prohlížeči, jdou i stáhnout |
| Soupeř | počítač, síť možná později | proto je simulace oddělená a deterministická |
| Svět | středověk | |

## Stavba kódu

```
public/data/     pravidla a mapy v JSON
src/sim/         simulace; nic neví o grafice, má pevný krok 30× za sekundu
src/render/      kreslí stav simulace, nikdy ho nemění
src/ui/, main.ts ovládání; svět mění jen příkazy (World.apply)
test/            testy
```

Stejná mapa a stejné příkazy dávají bitově stejný výsledek. Na tom může později stát síťová hra a záznam partie.

## Terén

Výšky −10 až 15 (v souboru mapy znaky `j`–`a`, `0`–`9`, `A`–`F`) mají **body mřížky**, ne čtverce. Čtverec je hladká plocha mezi svými čtyřmi rohy. Převýšení 1–2 jednotka
přejde, větší je útes. Krajní čtverce mapy klesají do moře a měnit nejdou.

**Pořadí kreslení.** Řazení odzadu dopředu nahrazuje hloubkový buffer grafické karty, který překryvy řeší pro každý
obrazový bod. Funguje tak i při otáčení kamery. Až po neprůhledných věcech se kreslí průhledná voda.

## Hradby

Hradba stojí na středu čtverce a k sousedům vede ramena v osmi směrech. Rameno končí na hraně nebo v rohu čtverce, kde
ho převezme soused. Šikmo se spojí jen tehdy, když nejde o pravý roh. Věž je na stejném středu, a tak hradbu pohltí.

Kombinací 8 směrů a převýšení −5 až +5 je příliš mnoho na sadu hotových modelů, proto se zeď tvoří z terénu:

- převýšení do 2 úrovní na čtverec: vršek jde souběžně se svahem a má cimbuří,
- větší převýšení: vršek přejde ve schody.

**Zarovnaný vršek** (`level` u dílu hradby, volba Vršek v nabídce Hradba i u vybrané hradby): vršek se drží výšky terénu na prvním dílku,
kde se začalo táhnout, nebo zarovnané hradby, na kterou nový kus navazuje. Začíná-li se na svahu, platí horní hrana dílku, nejvýš však půl
úrovně nad jeho středem. Přes údolí zeď doroste, na kopci nad touhle výškou zase sleduje terén, nižší než obvykle tedy nikdy není. U hotové
hradby se bere dílek, na který hráč kliknul. Ukládá se výška terénu, ne vršku, takže se dá dál měnit i výška hradby.

- `crest` a `crestMiddle` v `walls.ts` vracejí spodek koruny zdi včetně zarovnání, proto ho bez další práce respektuje voda, chůze, krytí,
  mosty i kreslení. Skutečný terén pod zdí dává `footMiddle`.
- Brána v zarovnané hradbě nic neukládá: převezme výšku od hradeb na svých koncích, průchod zůstane u země. Věž takovou hradbu vždycky převýší.
- Dozdění se platí podle toho, o kolik zeď přeroste svou obvyklou výšku. Zdi teras se nezarovnávají, mají vlastní výšku.

Domy a věže stojí na nejvyšším rohu čtverce (dům na nejvyšším rohu pod všemi svými čtverci), rozdíl vyplní podezdívka.

## Domy

Hráč volí **zástavbu** a **materiál podlaží**. Čtverec si pamatuje jen to a číslo domu, ke kterému patří; obrys zdí, okna, dveře i střecha se
odvozují. Pravidla jsou v `houses.json`, spojování v `src/sim/houses.ts`, rozbor domu v `src/sim/housePlan.ts`, vzhled v `src/render/houseModel.ts`,
`houseParts.ts` (okna, střílny, dveře, krámy, arkády, arkýře), `houseRoof.ts` a `laundry.ts`.

| | Vesnická | Městská | Hradní | Pouštní |
|---|---|---|---|---|
| Podlaží | 1–2 | 1–4 | 2–5, vyšší | 1–5 |
| Jeden dům | nejvýš 4 čtverce, pak mezera | 1–3 čtverce v řadě, domy se dotýkají | nejvýš 64 čtverců | 1–6 čtverců i do rohu, domy se dotýkají |
| Střecha | sedlová nebo polovalbová, došky | sedlová, polovalbová nebo se stupňovitými štíty, tašky, úzké domy štítem do ulice | valbová, za cimbuřím nebo plochá s cimbuřím, břidlice | plochá terasa, stupňovité cimbuří, kupole, kupolky |
| Okna | s okenicemi, hrázděné dvojokno | s obloukem, křížové, sdružené, hrázděné dvojokno | křížové, sdružené, u cihel vysoké gotické, někde přes dvě patra | podkova či oslí hřbet, dřevěná mříž (mašrabíja) |
| Přízemí | prkenné dveře, malá okna | klenuté dveře, krám, malá okna | portál a střílny: štěrbina, křížová, klíčová, naležato | kachlový portál, krám, větrací otvory |
| Navíc | | arkýř, rizalit, balkon, terasa, prádlo, arkády ve dvoře | arkády od 1. patra, terasa, kostel | dřevěný arkýř, balkon, větrná věž, plachty, prádlo, arkády, mešita s minaretem |

**Materiály.** Podlaží smí být stejně těžké jako to pod ním, nebo lehčí: kámen → cihly a vepřovice → hrázdění → dřevo. Každý materiál unese
i se sebou jen určitý počet podlaží (5, 4, 3, 2). Každé dřevěné a hrázděné patro vystupuje o kousek nad ulici, na hradě ne.

**Spojování.** Nový čtverec se přidá k sousednímu domu stejné zástavby, pokud se do něj ještě vejde a terén se neliší o víc než 1 úroveň (na hradě 3).
Ostatní domy se tím nezmění. Jeden dům má jednu podlahu a zdi mezi jeho čtverci zmizí; voda mezi spojenými čtverci neprojde.

**Okna** leží na pevných místech čtverce, proto vycházejí nad sebou a ve stejných rozestupech. Každý druh okna i střílny má tři podoby, vybírá je číslo domu a podlaží.
Normální okna v přízemí mají jen jednopodlažní domy.

**Dveře** (`doorOf` a `doorsOf` v `src/sim/houses.ts`) určuje cesta u zdi, pokud k ní z podlahy vedou nejvýš dvě úrovně schodů. Bez cesty jdou tam, kam je z podlahy nejblíž.
- *Na vsi* má přednost cesta, která míří přímo na dům, pak ta, která u něj končí bokem, a nakonec ta, která vede kolem.
- *Samostatný dům* má navíc jedny dveře na každé další straně, kde k němu cesta míří nebo u něj končí.
- *Ve městě* jsou hlavní dveře do ulice: náměstí, dlážděná ulice, úzká cesta. Do uzavřeného dvora vedou, jen když jinam nejde. Do ulice má řadový dům jedny dveře.
- *Zadní dvířka* dostane dům, k jehož zdi ve dvoře dovedeš cestu (pěšinu i jinou úzkou, ne dlažbu), na každé straně nejvýš jedna. Cesta vedoucí jen kolem je neudělá
  a konec cesty, který míří na jeden dům, nedělá dvířka sousednímu. Dvůr (`innerYards`) smí být libovolně velký, ale musí být ze všech stran uzavřený a aspoň z poloviny domy;
  u prostoru nad 36 čtverců nesmí být v obvodu brána, to už jsou ulice za hradbami.
- *Kostel* si nechává průčelí, cesta rozhoduje jen mezi možnostmi, které průčelí dovolí. Další dveře nemá ani hrad s východy na ochoz.

**Střecha.** Výška v každém bodě je sklon krát vzdálenost k nejbližšímu okapu. Hřebeny, nároží i úžlabí z toho vyjdou samy pro libovolný půdorys.
Štít vznikne tím, že se konec křídla za okap nepočítá. Část s méně podlažími má vlastní střechu; přístavek podél vyšší zdi má pultovou, která se vejde pod okna.

**Výběr tvaru.** Tvar střechy, okna, střílny i vikýře vybírá číslo domu (`unit`), takže se přistavením nemění. Nabídka tvarů, barvy a podíl domů s vikýři
jsou v `houses.json` (`roof.shapes`, `colors`, `dormers`). Cimbuří a stupňovité štíty potřebují zděné horní podlaží, jinak se nahradí valbou nebo prostým štítem.
Čtvercové hradní stavení s valbou dostane strmou stanovou střechu, valba či střecha za cimbuřím na paláci od 6 čtverců sanktusník. Vikýř se postaví jen tam, kde se na plochu střechy vejde.

**Co se pozná z půdorysu** (`src/sim/houses.ts`):

- *Věž* je jediný čtverec s aspoň 3 podlažími, který nad sousedy vyčnívá volně do všech stran. Na každé stěně má jedno okno uprostřed, pouštní zděná od 4 podlaží minaret.
- *Nádvoří* jsou nejvýš 36 volných čtverců ze všech stran uzavřených stavbami (i hradbou a bránou), aspoň z poloviny domy. Patra obrácená dovnitř dostanou arkády, dřevěná pavlač; ve městě a poušti i přízemí.
- *Kostel* (v poušti mešita) je hradní či pouštní zděná loď do obdélníku, široká 1–2 a dlouhá aspoň 3 čtverce, s vyšší věží. Od 3 podlaží má okna přes dvě patra.
- *Terasa* vznikne na nižší zděné části vedle vyšší; podíl je `roof.terraces`. Z patra na ni vedou dveře.
- *Prádlo* visí přes jeden volný dílek mezi stejně vysokými patrovými domy, podíl míst je `laundry`.
- *Podloubí* má městský dům s kamenným přízemím, aspoň dvěma podlažími a půdorysem aspoň 2 × 3, který stojí u náměstí. Je jen na jedné
  straně, na té, kterou s náměstím sousedí nejvíc. Zeď přízemí ustoupí o 0,36 čtverce a patra stojí na pilířích. Pěšky se jím projde,
  přes čtverce domu se neprochází (dovnitř viz *Lidé v domech*) a voda se zastaví u pilířů.

**Velká budova.** Obyčejný městský dům má nejvýš 3 čtverce v řadě. S volbou *Spojit do jedné velké budovy* se čtverce spojí do bloku až po `block` čtverců
(jen s jinými čtverci velké budovy).

**Domy a hradby.** Konec hradby a brána se protáhnou až ke zdi domu. Městský a pouštní dům (`leans`) se k rovné hradbě přilepí: zadní zeď se posune k jejímu líci
a střecha k ní stoupá, u vysoké hradby až pod ochoz. Voda mezi nimi neprojde. Padací most smí končit u domu, spodní u podlahy přízemí, horní u podlahy některého patra.
Vchod se tam udělá sám.

Domy ze starších map se načtou jako vesnické, hrázděné a přízemní.

**Druhy.** Dřevo, kámen, cihla a pouštní pískovec jsou v `walls.json`. Uložené hry a mapy mají pravidla hradeb vlastní; pískovec do nich přibude, když ho hráč vybere.
 Druh určuje vzhled, tři šířky, dvě výšky (třetí, *jen cimbuří*, mají všechny druhy stejnou), tři výšky věží, pevnost
a cenu. Editor hradeb mění jen tyhle hodnoty, tvary vždycky skládá kód. Pevnost se zatím jen ukazuje.

| Tloušťka | Ochoz | Buněk vody napříč |
|---|---|---|
| tenká (ze dřeva palisáda) | ne | 1 |
| pro pěší | ano | 1 |
| pro povoz | ano | 3 |

**Zakončení terénu.** Pod zdí se terén v půlce čtverce kolmo uřízne a na obou stranách pokračuje rovně. Výška zdi se
počítá od vyšší strany, z nižší je tedy zeď o schod vyšší. Šikmá zeď řeže podél úhlopříčky: bod mřížky
přímo pod ní není vidět a každá strana si místo něj vezme průměr svých dvou sousedních bodů (`groundBeside`, `isUnderWall`).

**Věže** mají tři velikosti, největší přes 2 × 2 čtverce. Kamenné a cihlové jsou kulaté nebo hranaté, dřevěné jen hranaté.
Každá může být se střechou i bez ní, stejně tak střední a velká brána. Bez volby rozhodne druh hradby. Změna střechy je zdarma.
K ochozu a hornímu mostu mají dveře vždycky. Na zemi mají nejvýš jeden vchod: buď ručně zvolený (velká věž má na každé
straně dvě místa), nebo žádný, nebo automatický, který dá přednost padacímu mostu a jinak vezme první volnou stranu
(jih, východ, sever, západ). Zastavěný vchod neexistuje, dokud se strana neuvolní.
Věž bez střechy má na plošině dřevěný poklop, i věž domu a mostu (`hatch` v `src/render/battlement.ts`).

**Brány** jsou vrátka, střední a velká přes 3 čtverce s krajními věžemi. Zavřená brána těsní, otevřenou projde jednotka
i voda. Brána se nezavře, když v ní někdo stojí.

**Materiál věží a bran.** Každá si pamatuje, jestli ho přebírá z hradby. Když ano, řídí se navazující hradbou i po její
přestavbě; stýká-li se víc materiálů, zůstane ten dosavadní. Vlastní materiál jde zvolit při stavbě i později pravým
tlačítkem. Brána při stavbě přebírá i tloušťku, výšku a směr; když se přebírání vypne, platí všechny její vlastní volby.

**Propustek** je jedna buňka na úrovni terénu se světlou výškou 0,16. Vodu pouští vždycky, jednotky nikdy.

**Padací most** zabere jeden čtverec a nikdy nemění dno, voda pod ním teče dál. Spodní vede ve výšce břehů; kde je vedle
svah, dostane pevný nájezd až na břeh, takže překlene i příkop se svahy. Bránu nebo věž, u které začíná, bere jako závěs.
Horní vede z ochozu na ochoz nebo k věži a dole zůstává průchod. Aspoň na jedné straně musí být něco vyššího, na čem
visí: věž, brána nebo hradba vyšší než protější konec (později i paláce a jiné budovy hradu). Bez opory nebo závěsu spadne. Konce se smí lišit nejvýš o 2 úrovně.
Zvednout ani spustit nejde, když na něm (u spodního pod ním) někdo stojí.

**Vodní brána** jde do všech druhů hradeb: dva pilíře a mezi nimi jedna dřevěná vrata o dvou křídlech jako u zdymadla.
Nahoře je otevřená, takže ochoz přeruší. Má tři velikosti: na 1 dílek, na 2 dílky a na 3 dílky se stejně širokými vraty
uprostřed. Přes horní hranu voda přeteče. Komora vznikne ze dvou bran za sebou.

- Průsak zavřených vrat a průtok propustkem má každý druh hradby v `walls.json` (`gateLeak`, `culvertFlow`) i v editoru.
  Výchozí vrata pustí 15 % plného propustku, 0 znamená, že těsní.
- Lávka je dřevěná, připevněná k vratům, a jde přidat i později. Dokud jsou vrata zavřená, vede po ní ochoz; s vraty se
  odklopí. Když na ní někdo stojí, vrata se neotevřou. Cena je v `buildings.json` (`walkway`), za širokou bránu dvojnásobná.
- Vrata mají kvůli buňkám vody v bráně na 3 dílky otvor o jednu buňku širší (9 místo 8).

**Dřevěný ochoz, cimbuří a střílny** má tenká hradba jako volby při stavbě i později (příkaz `wallExtras`; tažení stejné hradby přes hotovou
zaplatí jen přidaný ochoz, cena je `gallery` v `buildings.json`).

- Ochoz *na zdi* (`gallery`) leží na koruně zděné hradby a přečnívá na obě strany. Ochoz *za zdí* (`gallery` a `inner`) je jen z jedné strany na
  konzolách, zeď nebo palisáda nad ním pokračuje jako kryt. Palisáda zná jen ten druhý.
- Stranu drží `inner` u každého dílu a dopočítá se pro celý tah hradby naráz (`orientInner` v `src/sim/innerWalk.ts`): podle hotového ochozu, jinak
  dovnitř oblouku, jinak k domům, jinak ke středu mapy. Na směru ani pořadí kreslení nezáleží.
- Tah vede přes rohy, věže a brány a křížením rovně. Prohození strany (`flipInner`) otočí vždycky celý tah: tlačítkem v nabídce Hradba, kliknutím
  stejnou hradbou na hotovou zeď, nebo v nabídce vybrané hradby.
- Na křížení a odbočce (`crossing`) se ochozy spojí společnou podlahou. Zeď, přes kterou se přechází, tam končí pod podlahou. Každé rameno se řídí
  svou hradbou. Schodiště se staví až na vedlejší díl.
- **Návaznost**: do věží vedou z ochozu za zdí dvířka vedle osy, tam, kde je jeho podlaha, a stejná má i mostní věž. Přes vrátka v tenké
  hradbě (ne v nízké, ta je nižší než průchod) a po krajích vodní brány na 3 dílky ochoz pokračuje sám: brána si uloží `gallery` podle sousední
  hradby (`galleryAcross`). Na kterou stranu, řekne `laneSide`; podle ní se posune i lávka vodní brány a prkna na jejích pilířích. Na vyšší
  bránu vedou z ochozu dřevěné schody (`gateRise`).
- Cimbuří (`crenel`) patří na tenkou zděnou hradbu, bez ochozu i nad ochozem za zdí. Střílny (`loops`) má každá zděná hradba, palisáda jen nad ochozem.
- **Tvar cimbuří** (`merlon`): gotické hranaté, islámské stupňovité jako na střechách pouštních domů a benátské s vysokými kraji a dvěma čtvrtoblouky klesajícími ke středu. Výchozí má každý druh hradby
  ve `walls.json`, hradba, věž i brána ho smí mít vlastní (příkaz `merlon`). Nová věž nebo brána ho převezme od hradby. Cimbuří hradních domů se řídí domem.
  S dřevěným ochozem jsou střílny jen nad jeho podlahou, u paty zdi nejsou.
- Tenká kamenná a cihlová zeď má šířku 0,16 čtverce, ochoz pro pěší 0,36. Buňka vody je široká 0,2, hladina se proto kreslí i kousek pod zeď (`underWall`).
- Padací most z dřevěného ochozu spojí i dvě stejně vysoké hradby, nese ho dřevěný rám. Kamenné ochozy dál potřebují věž, bránu nebo vyšší hradbu. Ve zdi i v zábradlí je proti němu mezera.

**Výška hradby**: jen cimbuří, 1, 2 nebo 3 úrovně (`heights` ve `walls.json`, třetí smí ve starších mapách chybět). Pořadí v uložené hře je
0 nízká, 1 vysoká, 2 jen cimbuří, 3 nejvyšší. Věž, na kterou navazuje nejvyšší hradba, je o to vyšší.

**Schodiště na hradbu** (dřevěné a kamenné, `climb` v `clutter.json`, tvar v `src/sim/climbs.ts`) je vybavení přistavěné zvenčí nebo zevnitř
k ochozu. Vede podél zdi, délkou se vejde na jeden dílek a jednotky po něm chodí pomaleji. Potřebuje rovný kus hradby, před sebou volný
čtverec a ochoz nejvýš 1,9 (necelé 4 úrovně) nad zemí.

**Mosty přes údolí** (`bridges.json`) jsou samostatná vrstva nad mapou, ne stavba na čtverci: terén, voda i cesta pod nimi
zůstávají. Staví se tažením z břehu na břeh, rovné kusy břehu se samy odříznou a konce se smí lišit nejvýš o 1 úroveň.

- Dřevo: lávka a most pro povozy, výška nad terénem nejvýš 3 úrovně. Kůly vodě nepřekážejí.
- **Krytý most** (`roof` v `bridges.json`, barva šindele): lávka i most pro povozy s bedněním do pasu, příhradou a sedlovou střechou.
  Nad věží a padacím dílem je střecha přerušená, hradba se do něj nevejde.
- Kámen: most pro povozy a velký most, nejvýš 9 úrovní. Po každých 3 úrovních přibude patro oblouků (nejvýš 3) a most se
  směrem nahoru zužuje: jedno patro má nahoře plnou šířku, dvě cestu pro povoz, tři jen lávku. Pilíře stojí v proudu, voda
  i jednotky je obcházejí. Počet pater se určí při stavbě a pod most se pak smí kopat jen tak hluboko, kam dosáhnou.
- Velký most vede přes 3 dílky, takže jeho osa sedí na bránu na břehu. Střední dílek zabere celý, z krajních 40 %.
- **Domy na mostě** (`houses` v `bridges.json`, pravidla v `houseOnSpan`): na krajních dílcích velkého mostu s jedním patrem oblouků smí stát
  městské domy z hrázdění a dřeva, nejvýš dvě podlaží. Nesmí na padací díl, k mostní věži na stejném dílku ani vedle hradby
  uprostřed. Dveře mají do prostředka mostu, stojí na mostovce a přečnívají přes kraj na trámech se vzpěrami. S domem na břehu
  se nespojí. Vodě pod mostem nepřekážejí. Mazání bere nejdřív podlaží, potom most.
- **Krámky na mostě**: většina domů na mostě má v přízemí směrem k cestě výklady s pultem a plátěnou stříškou, vedle dveří i na dalších čtvercích domu.
- **Volný konec** (`end` u mostu, `end` v příkazu `span`): most nemusí dojít na druhý břeh. Začíná na břehu a končí nad vodou nebo údolím jako *molo*
  (úvazné kůly, žebřík, lucerna, bez zábradlí na posledním dílku), nebo jako *nedokončený most* (zazubené zdivo, lešení, jeřáb, zábrana). Dojde se
  na konec a dál ne, terén pod koncem se smí měnit a poslední dílek nemůže být padací. Vzhled je v `src/render/bridgeEnds.ts`.
- **Prodloužení a dostavění** (`extendSpan`): tažení mostu od volného konce ho prodlouží, tažení z protějšího břehu nebo tlačítko „Dostavět na druhý břeh“
  v nabídce mostu ho dokončí. Druh určuje starý most, platí se jen nové dílky, věže, padací díl i domy zůstanou. Když by hlubší voda chtěla most výš
  a něco na něm stojí, nejde to.
- Mostní věž s bránou může stát na kterémkoli dílku kromě padacího, i uprostřed. Má dvě výšky a podobu podle mostu: rám se
  stříškou na lávce, roubená věž, kamenná s cimbuřím, na velkém mostě s nárožními věžičkami. Zabere celou šířku a zavřená brána
  nepustí nikoho. Vrata má na obou koncích a zavírají se naráz. Střecha jde přidat i sundat. Z věže se vyjde na ochoz hradby, která na ni navazuje; smazat jde dřív než most.
- Na mostní věž navazuje hradba na mostě i hradba z břehu (`bankTower`): zboku, zepředu a u úzkého mostu i šikmo k nároží. Zeď se protáhne
  až k věži a těsní i proti vodě. Dveře na ochoz jsou jen tam, kde ochoz není pod mostovkou (`bankDoor`). Nižší hradba dojde ke kamennému
  pilíři, k dřevěné věži na kůlech ne.
- Pod mostní věží se sám postaví zesílený pilíř: kamenný je široký jako věž, nahradí blízké běžné pilíře a na kraji sroste
  s opěrou; dřevěný jsou silnější kůly s kříži. Kamenný zahradí vodu i cestu pod svým dílkem, mezi věžemi vedle sebe ale voda
  vždycky proteče. Úsek kratší než 2 dílky podepřou opěry. Když pod mostem na tom místě někdo stojí, věž se nepostaví.
- Jeden dílek může být padací. Rozdělí most na dva úseky, každý s vlastními oblouky.
- Prostředkem mostu může vést hradba ze stejného nebo lehčího materiálu (kámen, cihla, dřevo), na lávce ne ta pro povoz. Běžné věže a brány ne.
- Terén, který drží konce mostu, nejde měnit. Pod mostem se kopat smí.

**Lidé v domech** (`src/sim/homes.ts`, příkazy `enter`, `leave`, `recruit`): postava dojde k nejbližším dveřím, vejde a zůstane, dokud nedostane jiný příkaz.
Kapacita je počet bloků domu bez lodžií krát `people` z `houses.json`; kostelní loď se počítá jako jedno podlaží. Chvíli je uvnitř a není vidět,
chvíli stojí na ploché střeše, na ochozu za atikou, v lodžii, na balkoně, v arkádě nebo v podloubí. Místa plynou z rozboru domu a na každém je jen jeden člověk.
Koho hráč na místo postaví klikem (`spot`, v domě `kept`), ten tam zůstane stát; ostatní se jeho místu vyhnou.
Odejít se dá kterýmikoli dveřmi, z hradu i na ochoz. Zbouraný dům nechá lidi na zemi. Uložená hra si pamatuje, kdo je kde; soubor mapy si pamatuje postavené na místech, na ochozech a na střechách, ostatní postaví přede dveře.

**Druhy postav** (`src/units/`, každý má složku s vlastnostmi, chováním a vzhledem): dělník těží; lučištník, kušičník, šermíř, kopiník a tři druhy jízdy bojují, mají pět úrovní (`ranks`) a chodí v oddílech. Těžit umí, kdo má `chopSeconds` nebo `mineSeconds`. Životy jsou v `hp`.
**Strany, životy, vlajky, oddíly a střelbu** má na starosti jeden modul pro obě mapy, `src/sim/army/`; čísla a barvy jsou v `public/data/combat.json`. Budova, ve které někdo je, má vlajku strany, která v ní má nejvíc lidí. Podrobně v [jednotky.md](jednotky.md).
Rozkazy jdou příkazy `order` a `march`. Nástroj Postavy vede vybrané (klik vybere oddíl, Shift a klik přidá další, tažením se určí čelo), nebo rozmisťuje nové rovnou na místo (`recruit` s `place`). Panel je společný pro obě varianty (`src/ui/units.ts`). Větší celky s formacemi jsou pluky s lištou dole (`src/ui/troops.ts`), viz [jednotky.md](jednotky.md), kapitola 15. Vlastnosti druhů a úrovní jde měnit v editoru přímo ve hře (`src/ui/unitEditor.ts`), kapitola 16.

**Kde se dá stát** (`src/sim/posts.ts`): na zemi a na ploché střeše devět lidí na čtverci, na užším ochozu tři podél zdi, na ochozu pro povoz šest,
na malé věži čtyři, na velké tři na každém jejím čtverci. Kdo přijde na plný čtverec, postaví se na nejbližší volné místo vedle; na plnou hradbu se už poslat nedá. Mosty místa nepočítají.

**Chůze** má tři patra: zem, ochoz s mosty a ploché střechy. Na ochoz se dá věží nebo po schodišti, na most přes údolí i přímo z břehu. Na střechu se jde dveřmi domu a poklopem;
každá souvislá střecha má jeden. Vyjde se jen na dům, ke kterému postava jde, domem se neprochází na druhou stranu. Ze střechy na střechu sousedního domu se přejde, když na sebe navazují a jsou stejně vysoko.
Když pod jednotkou ochoz nebo střecha zmizí, ocitne se na zemi, po přestavbě domu uvnitř.

**Škvíry v modelech** hlídá `test/diry.test.ts`: materiály kreslí jen líc, takže kde paprsek z očí postavy narazí nejdřív na rub, je vidět skrz.

### Poušť, hrady, kostely a omítky

Každá zástavba má `look` (jak vypadá) a `rank` (vesnice, město, hrad, církevní), takže poušť má vlastní vesnici, město i hrad.

- **Východy na ochoz** (`exits`): hrad a církevní stavba, která stojí vedle hradby a sahá aspoň k ochozu, má v patře dveře na ochoz. Je-li mezi podlahou
  a ochozem rozdíl, u zdi vznikne plošina. Jednotka vejde hlavními dveřmi a vyjde na hradbu. Při procházce z pohledu očí dveřmi projít nejde.
- **Kostel** pozná `churchBody`: největší obdélník aspoň o třech podlažích. Šířka 1–2 čtverce má jednu loď, 3–4 tři a 5–7 pět. Vyšší čtverec
  u lodi je věž nebo minaret. Nižší křídla kolem uzavřeného dvora (nejvýš 36 čtverců) jsou klášter s arkádami. Okna jdou přes dvě nebo tři patra.
- **Kaple:** o druhu stavby rozhoduje materiál nejvyššího podlaží lodi. Klenutá gotika patří kameni a cihle; ze dřeva, hrázdění a vepřovic je kaple,
  a to i na jediném čtverci o jednom podlaží. Od dvou podlaží a tří čtverců šířky má boční lodě. Každý materiál má tři druhy podle čísla stavby
  (`src/render/chapel.ts`), všechny s ostrými gotickými střechami: roubená, hrázděná s jednoduchou věží,
  hliněná se zvonovým štítem, oblou věžičkou a s modrou podrovnávkou. Mají malá okna, zvony, krucifixy, světce ve štítu a vlastní zvonice.
- **Kamenná gotika** (`src/render/church.ts`) je nejbohatší: věž má podle čísla stavby jednu ze tří podob (`TOWERS`), na bocích vížky a pod okapem chrliče.
  Větší katedrála má na pilířích opěrné soustavy štíhlé věžičky (fiály). Hrázděné zdivo má věže jednodušší, bez chrličů a fiál.
- **Dřevo u kostela:** samostatně stojící je kaple nebo kostel. Nejvýš dvoupodlažní dřevo přilepené ke zděné stavbě nebo k hradbě je kůlna
  či přístavek (`isShed`) s pultovou střechou, bez zvonice a krucifixů.
- **Hliněná mešita** (`src/render/sahel.ts`) je podle Djenné, Larabangy a hauských měst: plochá sloupová síň bez kupolí a kachlů, opěráky s kužely, trčící
  trámy (toron), věže v průčelí a stupňovitý minaret. Kužely a trámy mají i hliněné domy pouštní vesnice, města a hradu. Všechno je na mapě `kaple`.
- **Arkády** do dvora jsou nejvýš ve třech patrech.
- **Paláce v poušti**: od 6 čtverců jedna velká větrná věž, od 12 dvě.
- **Omítka** je vlastnost domu (`plaster`, barvy v `houses.json`) u vesnické a městské zástavby.

### Paláce, dveře, průjezdy a kůlny

- **Vysoká okna** přes dvě patra má hradní nebo velká městská budova od 6 čtverců, která je mimo věže všude stejně vysoká a ze stejného zdiva, a to jen
  na vnějším plášti. **Nárožní kameny** má část zděných městských a hradních domů. Obojí si hráč může vynutit nebo zakázat (`tall`, `quoins`, příkaz `dress`).
- **Dveře** (`doors` u čtverce domu, příkaz `houseDoor`): strana, podlaží a druh. Má-li dům v přízemí ruční dveře, jiné už si nepřidá. Druh `zadne`
  dveře na té zdi zakáže, okna nechá; `slepa` zazdí v tom podlaží i okna, arkýř a krám. Okna kostelní lodi se zazdít nedají. V patře vedou na balkon, vrata v patře mají trám s kladkou. Větší zděné domy mají někdy vrata samy.
- **Průjezd** (`waysOf`): uzavřené nádvoří bez brány dostane průjezd hradem, který ho obklopuje, nejvýš 6 čtverců dlouhý. Vybírá se krátký, rovný
  a u cesty; ruční vrata na zdi hradu rozhodnou, kudy povede. Jednotky jím projdou, vedle něj jsou z nádvoří ještě dvířka do hradu.
- **Kůlna** (`isShed`): přízemní stavba celá ze dřeva, ve městě vždy, na vsi jen přilepená k hradbě nebo k pořádnému domu. Opře se o vyšší zeď
  pultovou střechou, má vrata a nemá okna ani komín.

### Rozmanité přízemí

Přízemí patrových domů (`src/render/groundFloor.ts`) má kromě malých okének i velká: s kovanou mříží (čtvercovou, kosou nebo vysazeným košem), zamřížovanou dvojici, oblouk,
u zděných domů také s hrubou vnější mříží (silné rovné pruty před lícem zdi, zapuštěné do kamene),
u dřeva a hrázdění laťovou mříž nebo velké okenice, v poušti mašrabíju a podkovu s mříží. Druh okna má celý dům stejný a část domů zůstává u malých.

- Zhruba polovina čtverců má navíc doplněk: slepý oblouk, kupecké okno s pultem, sklepní okénko, opěrák, nebo věc u paty zdi (`STANDING`): lavici, narovnané dříví,
  úvaziště pro koně, sudy, truhlík s květinami, kolo nebo stolek s lavicí. Přízemní domy mají jen doplňky.
- Část domů má odlišenou patu zdi (`groundDress`): bosáž, barevný sokl nebo prkna. Celý dům ji má stejnou.
- Hrad si drží střílny, mříže a opěráky má jen někde. Kostely, věže, mlýny a zdi opřené o hradbu se nemění.
- Nic nevyčnívá z vlastního čtverce domu. Věci u paty zdi nejsou ve svahu; pod arkádou, v podloubí, u vody a na mostě se před zeď nestaví nic.

### Vlastní prvky zástavby a krytiny

**Rozbor.** Osm zástaveb se dřív lišilo hlavně tvarem střechy, okny, štíty a barvou, materiál jen povrchem stěny. Ozdoby přízemí, arkýře a balkony sdílely napříč. Dva domy ze stejného materiálu, ale z jiné zástavby, tak poznalo jen okno a střecha. Proto má každá dvojice zástavba a materiál tři prvky, které se jinde neobjeví.

| Zástavba | Dřevo | Hrázdění | Vepřovice | Cihly | Kámen |
|---|---|---|---|---|---|
| Vesnice | zkřížené koňské hlavy na štítu, vyřezávané prkno se srdíčkem nad okny, křížená zhlaví klád na nároží | malované tulipány pod okny, ondřejský kříž s růžicí, čapí hnízdo na hřebeni | modrá podrovnávka, bílé malované šambrány oken, svazky kukuřice a česneku na zdi | zubořez z cihel na koso, dvoubarevné cihlové oblouky nad okny, korouhvička s kohoutem | vezděný mlýnský kámen, kamenná stříška nad okny, balvany u paty nároží |
| Město | vyřezávaná dřevěná krajka pod římsou, soustružené polosloupky, makovice na hřebeni | vějířové růžice ve hrázdění, trám s nápisem a letopočtem, vyřezávaná postava na nároží | štukové slunce, vlnovka vyrytá do omítky, oblé bílené nároží | kosočtverce z přepálených cihel, terakotové lunety nad okny, terakotové vázy na hřebeni | domovní znamení, trojúhelné frontony nad okny, socha v nice na nároží |
| Hrad | dřevěná hurdice na nároží, štíty osádky na zdi, dračí hlavy na hřebeni | řada malovaných erbů, cihlová výplň do klasu, kovaný praporec | šikmé hliněné opěráky nároží, pás vtlačených oblázků, jelení paroží na zdi | obloučkový vlys, bílé slepé lancety, cihlová vížka na nároží | kamenná hlava ve zdi, oslí hřbet nad okny, vlys s kamennými koulemi |
| Pouštní město | laťové markýzy nad okny, řezaný vlys s hvězdami, lampy z barevného skla | rákosová rohož s kosočtverci, tyrkysové rámy oken, tyrkysová čela stropních trámků | hliněné růžky na rozích střechy, vápenné klikatky na zdi, barevné sklo v lunetě nad okny | hranaté písmo z glazovaných cihel, pletený cihlový vlys, glazovaný sloupek na nároží | střídané světlé a tmavé vrstvy kamene, mukarnasová stříška nad okny, medailon s hvězdou |
| Pouštní vesnice | praporky proti uhranutí, sušené datle na zdi, stříšky z palmových listů nad okny | vypletené proutěné pole, pás rákosových snopků, palmové kmeny na nároží | kuželový holubník na střeše, modré otisky rukou, řada trojúhelných větracích otvorů | děrovaná cihlová vazba, zelené malované růžice nad okny, keramické talíře ve zdi | nasucho kladené nároží, nika s džbánem na vodu, rohy kozorožce na střeše |
| Pouštní hrad | okované nároží s hřeby, vyklopené obranné okenice, štít se zkříženými šavlemi | vlys s karavanními střapci, kosočtverečné hrázdění, půlměsíc na žerdi | zúžená věžice na nároží, vysoká rytá pole s kosočtverci, hliněné homole na rozích střechy | žebrovaná nárožní bašta, tyrkysový pás s nápisem, slepé trojlisté oblouky | reliéf lva, kamenný výstupek na shazování nad okny, tesaný řetězový vlys |
| Církevní gotika | řezané dračí úponky, obraz svatého pod stříškou, nárožní sloup s vyřezanou hlavou | malovaný anděl ve hrázdění, pás čtyřlístků v trámu, trojlisté prkno pod okny | rudkový pás s křížky, nika se soškou světce, bílené nárožní pilířky s křížkem | mříž z černě glazovaných cihel, protínané lomené oblouky, pruhovaná lizéna se štítkem | socha pod baldachýnem, plaménková kružba pod okny, svazková přípora na nároží |
| Církevní islámská | zlatý nápis na trámu, skládaná dřevěná hvězda, řezané sloupky s lotosem | malovaný cypřiš, vlys s tulipány, pruhovaný malovaný sloupek na nároží | pštrosí vejce na hliněných hrotech, dřevěné kůly do hvězdy, pás oblých nik | mukarnasový pás pod římsou, glazované slunce šamsa, točený tyrkysový sloupek | nika s dvoubarevnými klenáky, zlacený vlys s arabeskou, prolamovaná kamenná mříž pod okny |

- Seznam s názvy je v `src/sim/details.ts`, kresba v `src/render/details.ts`. Prvek se kreslí na okna, do polí mezi okny, jako pás pod římsou, u paty zdi, na nároží nebo na hřeben či rohy střechy.
- Dům si prvky vybírá sám podle svého čísla (`unit`): každý s pravděpodobností 45 %, vždy aspoň jeden. Stejný dům vypadá po načtení stejně. Smíšený dům má na každém podlaží prvky jeho materiálu.
- Prvek se vynechá tam, kde na něj není místo: u úzké zdi, nebo mezi těsnými okny. Do chodby arkády vede jen pás pod stropem, aby v ní nic nepřekáželo.
- Hráč volí v nástroji Dům podle domu, všechny, nebo žádné; u vybraného domu i jednotlivé prvky. Ukládá se jako `details` v dlaždici domu.

**Krytina.** Šikmá střecha má tašky, šindel nebo došky (`roofings` v `houses.json`). Váhy jsou u zástavby v `roof.covers` podle stylu materiálu: vesnice ze dřeva, hrázdění a vepřovic má šindel a došky, dřevěné město hlavně šindel, kamenné a cihlové město a hrad tašky nebo břidlici. Hráčova volba se ukládá jako `roofing` a převezme ji i přístavba. Hořlavost je v [pozar.md](pozar.md).

Obojí je vidět na ukázkové mapě „Vlastní prvky a krytiny“.

### Nárožní okna, řemesla, mlýny a domy na vodě

- **Nároží**: na rohovém čtverci není okno těsně u rohu. Krátká zeď má okno uprostřed čtverce, zeď od čtyř čtverců (u velkých domů od tří) nemá na rohu
  žádné. Výjimkou je *nárožní arkýř*, který dostane část městských a církevních domů.
- **Řemeslo** (`src/sim/crafts.ts`, seznam v `houses.json` → `crafts`): dům ho buď pozná sám podle tvaru a okolí, nebo ho určí hráč (`craft` u čtverce domu,
  `zadne` ho vypne). Pravidlo je v datech (`when`: materiál, podlaží, velikost, okolí), platí první vyhovující a každé vede k jiné stavbě.
  Všechna jsou sepsaná v [remesla.md](remesla.md) a ve hře pod tlačítkem *Přehled řemesel*; oba texty vznikají z dat (`craftText`).
- **Vzhled řemesel** je v `src/render/craftModels.ts`: na vsi se mění celý dům (přístřešek, vrata, patro s kůžemi nebo látkami), ve městě stojí
  u ulice dílna a nad ní visí štít. Má-li dům lodžii v přízemí, pracuje se v ní, na vsi i ve městě (`src/render/workplace.ts`); u podloubí je dílna
  v otevřeném výklenku zadní zdi proti oblouku, takže průchod zůstane volný. Větrný mlýn má v poušti svislý perský rotor mezi zdmi.
- **Vývěsní štíty** má část městských domů (`signs` u zástavby); druh jde vybrat.
- **Náhon** (`raceTo`, `settleRaces`): koryto na kozách vede od kola proti proudu k nejbližší vodě, jejíž hladina je výš než kolo, nejdál 20 čtverců.
  Drží se koryta řeky, přes suchý břeh jde jen, když je to výrazně kratší. Trasa se hledá jednou za sekundu a teprve když se voda i cesta čtyřikrát po sobě
  nezmění, náhon se postaví a uloží k domu (`race` u kola). Pak už zůstane, i když voda vyschne: koryto je suché a kolo stojí. Zruší ho jen stavba v cestě.
  Náhony se nekříží: další mlýn se na postavený náhon napojí, když vede dost vysoko, jinak ho obejde. Nižší mlýn chvíli počká, až se postaví náhon nad ním.
  Kde se koryta stékají, chybí bočnice; společný úsek se kreslí jednou. Bez náhonu běží kolo na spodní vodu mezi prkny. Pouštní noria náhon nemá, vodu sama zvedá.
- **Břeh** (`shore` u čtverce domu, `updateShores` jednou za sekundu): která zeď má kolo (`kolo`), vodní vchod (`molo`) nebo koželužskou lávku (`lavka`). Ukládá se, protože voda se mění: jednou postavené kolo
  zůstane i po vyschnutí, jen se netočí. Moře se nepočítá.
- **Domy na vodě**: městský dům se zdí ve vodě dostane vodní vchod. Evropský má schody a prkenné molo, pouštní kamenné schodiště
  s kachlemi; kůly, okna, štíty a loď se řídí slohem. Loď kotví jen u části mol (`MOORED` v `src/render/works.ts`), v Benátkách asi u třetiny. Dveře `zadne` na té zdi molo zruší.
- **Sloh u vody** (`waterStyle`): o slohu městského domu s vodním vchodem rozhoduje zdivo všech pater. Jen kámen a hrázdění = *Benátky*, evropské i pouštní:
  trojité okno sálu, arkády, arkýře, pruhované kůly a gondola. Jen cihla, nebo cihla s kamenem = *sever* (Amsterodam, Gdaňsk): neomítnuté cihly, vysoká bílá okna,
  kamenné římsy, na každý čtverec průčelí stupňovitý, krkový nebo zvonový štít s kladkou, silné kůly a široký nákladní člun. Pouštní dům z jiného zdiva má arabské
  nábřeží s plachetnicí, ostatní směsi obyčejné molo s veslicí.
- **Rybník** (`pondPiers`): stojatá voda od 4 do 140 čtverců, která nesahá k moři ani na okraj mapy, dostane jedno molo s pramicí. Patří nejbližšímu vesnickému
  domu do 6 čtverců a ukládá se k němu (`rybnik`).
- **Velké úpravy terénu** (`src/sim/shaping.ts`): funkce svět nemění, jen spočítají nové úrovně bodů. Hra z nich kreslí drátěný náhled a stejný výsledek
  pošle příkazem `sculpt`, který okolí přepočítá najednou. Každou změnu mapy vrací Zpět a opakuje Znovu (`src/ui/history.ts`, stav světa `World.mark` a `World.restore`).
  - *Kopec* (H): poloměr, výška, rovné temeno a tvar svahu, i obráceně jako údolí. Při tažení platí v každém bodě nejvyšší z překrytých kopců nad původním terénem.
  - *Hory a údolí* (`src/sim/massif.ts`): hora, štíty, hřbet, sopka, stolová hora, pahorky, údolí, kaňon a sráz. Modul zná jen body v rovině a jejich úrovně, proto stejný
    tvar vznikne na čtvercích, ve městě na křivé síti i v editoru křivostí; společné jsou i volby (`src/ui/massifOptions.ts`). Oblé tvary se kladou kliknutím a tah od středu
    určí základnu, podlouhlé se táhnou od začátku ke konci a vzniknou po puštění. Šum posouvá patu, vlní osu a rýhuje svahy, semínko mění varianta a každé použití.
    Tvar se přičítá k terénu. Co by přesáhlo úroveň 15, se od úrovně 10 výš stlačí, aby vršek nebyl uříznutý. Dno údolí a kaňonu klesá od vyššího konce k nižšímu.
    Volba skály dá povrch `skala` čtvercům, kde některá hrana stoupá aspoň o 2 úrovně.
  - *Koryto* (K): cesta po největší spádnici ve zvlněném terénu, stejné semínko dá stejný tvar. Přes práh do 3 úrovní se voda prořízne, v hlubší kotlině skončí.
    Dno nikde nestoupá, u šikmého kroku se sníží i roh vedle, aby ho nepřehradilo sedlo, a břehy se sesunou na nejvýš 2 úrovně na čtverec.
  - *Příkop* (U): obejde celou souvislou hradbu, hloubka se měří od její paty. Dno i stěny dostanou nepropustný `ubity_jil`. Před branou zůstane hráz, u vodní brány ne.
    Bez odstupu se sníží i rohy čtverců samotné hradby, takže stěna příkopu jde kolmo dolů pod osou zdi. Hradba vždycky drží terén aspoň z jedné strany.
  - *Oříznout* (Y): body v dosahu od zdi klesnou na nejnižší úroveň, na kterou se od ní směrem ven sejde.
  - *Vyplnit* (Z): zvedne terén v uzavřeném prostoru nebo v pruhu mezi dvěma hradbami. Výška hradby se počítá od vyšší strany, proto příkaz `wallHigh` hradbám po zasypání výšku ubere.
  - *Terasy* (J): vodorovné stupně v obdélníku, každý schod drží hradba a terén se pod ní uřízne. Výšku hradby mají terasy vlastní, nejnižší je *jen cimbuří*. Schod do 2 úrovní může mít uprostřed průchod.
- **Rozložení ovládání**: nástroje jsou ve skupinách po třech v řádku (`TOOL_GROUPS` v `src/ui/tools.ts`), klávesa je v rohu tlačítka. V nastavení nástroje jsou nahoře
  volby, pravidla se skládají pod Tipy a cena drží dole. Stavět zdarma je jedna volba v horní liště. Panely Počasí a Voda jdou sbalit a prohlížeč si to pamatuje.
  Ikony nástrojů jsou vlastní obrázky v `src/ui/icons.ts` a barva v nich má stálý význam: zelená a hnědá terén, šedá zdivo, modrá voda. Prvky panelů jsou
  v `src/ui/fields.ts`: krátké volby jsou tlačítka vedle sebe, materiály mají barevný vzorek, posuvník má hodnotu vpravo a vzácné volby se skládají pod
  Další možnosti. Co si věž nebo brána bere z hradby, řekne panel větou. Zkratky platí i po kliknutí na posuvník, ten si nechá jen šipky.
  Nová mapa, začátek znovu i načtená hra nabídnou na deset sekund návrat k předchozímu světu.
- **Vybrat** (`src/render/things.ts`, `src/ui/selection.ts`, klávesa I) je výchozí nástroj: klik na cokoli na mapě to vybere a panel nabídne, co jde změnit.
  Pramen má vydatnost, strom velikost, stav a tvar, skála zásobu, hradba materiál, tloušťku, výšku a propustek, dům omítku, řemeslo a zdobení, věž, brána a most
  totéž co nabídka pravého tlačítka, nábřeží výšku, pole plodinu, plot druh a drobnost natočení nebo výměnu. Delete vybranou věc smaže, Esc výběr zruší.
  Drobnosti se hledají paprskem proti stejnému modelu, který je vidět, stromy a prameny podle sloupku.
- **Popis stavby** (`src/render/survey.ts`): panel ukáže objem, slohy a zvláštnosti. Objem podlaží se počítá z půdorysu
  a výšky, prostor pod střechou se měří na skutečném modelu; hrana čtverce platí za 4 metry. Zvláštnosti hlásí samo kreslení (`MeshBuilder.mark`),
  takže popis vždy odpovídá tomu, co je vidět. Hradba se sčítá po stejném souvislém úseku, u mostů jsou jen rozměry.
- **Lodžie** (`src/render/loggia.ts`, data `cuts` u čtverce domu, příkaz `cut`): blok, nad kterým zůstalo patro, jde z domu vyříznout.
  Zdi vedlejších bloků ho uzavřou zezadu a dostanou dveře a okna, dopředu je otevřený. Vyřezává se od kraje dovnitř, loď kostela, průjezd
  na nádvoří a zeď s kolem nebo molem zůstanou celé. Patro nad ním nesou podpěry, tím silnější, čím víc pater leží nahoře; kde se rohem potkají
  čtyři vyříznuté bloky, stojí sloup. Tvary (oblouky, lomené s kružbou, sloupky, trámy, podkovy, oslí hřbety, mříž) a doplňky (balkon, závěsy,
  květiny, lucerna, posezení) vybírá zástavba podle `loggia` v `houses.json`, nebo hráč nástrojem Lodžie. Materiál podlaží si čtverec pamatuje,
  jsou z něj podpěry a zazdění stojí jeho cenu. Dělník lodžií neprojde, pro něj je dům pořád plný.
- **Rohy arkád** (`src/render/arcades.ts`): konec každého kusu arkády se řídí tím, co je za rohem. Ve vnitřním rohu se obě chodby potkají na úhlopříčce
  a mají společný sloupek, vypuklý roh chodba obejde, u zdi bez arkády končí o zeď a ve vzduchu dostane zábradlí i z boku. Platí to pro výkusy, výstupky,
  křížovou chodbu u kostela, arkády nad vodou i pro sousední domy kolem jednoho dvora, když mají podlahu ve stejné výšce.
- **Průčelí nad vodou** (`src/sim/waterfront.ts`): zeď u vody náhodně dostane arkýř, balkon a na jednom místě domu dřevěný jeřáb s plošinou, lanem a hákem
  k vytažení nákladu do patra. Domy od 4 čtverců se zděným přízemím mívají nad vodou arkádu na pilířích s lávkou a zábradlím, vyšší i dvoupatrovou;
  schody a molo pak začínají až před ní. Rozhoduje číslo domu, takže se vzhled mezi spuštěními nemění.
- Kola, křídla a lodě kreslí `src/render/works.ts` mimo síť domů, aby se mohly točit. Rychlost kola se řídí proudem u zdi, křídel počasím; v pauze stojí.
- Ukázková mapa je `mlyny`.

## Vybavení

Drobná zástavba je v `clutter.json`, pravidla v `src/sim/clutter.ts`, náhodné vybavení v `src/sim/furnish.ts`, kreslení v `src/render/clutterModels.ts`.

- **Věci** stojí buď u strany čtverce (ke zdi či plotu), nebo uprostřed a dají se natočit. **Ploty** vedou po hranách čtverců.
  Jednotka je přeleze za cenu zdržení, brankou projde hned. **Pole** zabere celý čtverec a mění se s obdobím.
- Druhy i plodiny mají kraj: Evropa, poušť nebo obojí. **Štítky** (`tags`: vesnice, město, církev, islám, Evropa, běžné, drahé) filtrují katalog.
- Klik na položenou věc stejného druhu ji **otočí**, věc u zdi přestaví k další straně.
- **Nádrže a bazény** (`joins`) se s vedlejšími stejného druhu spojí v jednu plochu s jedním okrajem a jednou ozdobou uprostřed.
- **Věci na vodě** (`water` v `clutter.json`): lodě, mola, kůly a koželužská lávka jdou jen na vodu od 12 cm. Loď plave na hladině a po vyschnutí sedne na dno,
  mola a kůly zůstanou ve své výšce. Mola na sebe navazují a na břeh vede jedna lávka.
- **Tábor** (`src/sim/camp.ts`): staví se nástrojem Dům, v Zástavbě je gotický a islámský. Stany jsou v mapě dál uložené jako vybavení, takže staré mapy platí a hoření, ukládání i kroky zpět fungují samy.
  `tent` v `clutter.json` říká, jak se stan spojuje: `any` na všechny strany (šlechtický a arabský: 2 × 2 dá velký kulatý stan nebo jurtu, 3 × 3 pavilon), `line` se prodlužuje od vchodu dozadu (vojenský áčkový, jídelní, stinná plachta), `row` do stran (šikmá plachta, beduínský). Spojí se jen stany stejného druhu natočené stejným směrem.
  Vybavení kolem stanů přibývá samo podle `camp` (váha v evropském a pouštním táboře), dřív oheň (`hot`), pak ostatní, a před vchodem nechá volno. Každou věc jde smazat zvlášť, celý tábor uklidí režim „Uklidit vybavení“ a zbouraný stan vezme s sebou to, co už u žádného jiného nestojí.
  Příkaz `camp` (`pitch`, `strike`, `turn`, `equip`, `tidy`) je společný oběma mapám, na křivé síti ho volá `tabor()` v `src/sit/pokladani.ts`. Modely jsou v `src/render/camp.ts` a `campModels.ts`, hlídá to `test/tabor.test.ts`.
- **Ohně na hradbách** (`src/sim/ramparts.ts`, `rampart` v `clutter.json`): pochodeň a ohnivý koš s vědrem šípů patří k zábradlí ochozu,
  na bránu a na věž bez střechy, ne na tenkou zeď. Když zeď zmizí, zmizí i oheň. Po celých hradbách je rozestaví náhodné vybavení.
  Střílet se z nich zatím nedá, na to počkají na boj.
- **Vybavení nábřeží** (`src/render/quayside.ts`, skupina `nabrezi`): úvaziště, sudy, bedny, lana, sítě, lavička k vodě a člunky uvázané podél zdi. Člunek je věc ke straně
  s `water`, patří na vodu a zády ke zdi. Z hrany visí schody k vodě (jedno rameno podél zdi, nebo dvě, která se sejdou na podestě a dolů vedou společně)
  a žebříky; `edge` je největší výška, na kterou stačí, a dole končí kousek pod hladinou, na dně nebo na molu pod zdí. Velká kamenná pacholata stojí za obrubou.
  Schody jsou zděné z lomového kamene, nebo tesané z prken na kůlech. Žebřík stojí šikmo ve vodě a opírá se o hranu, ve zdi může být výklenek s dubovými příčlemi.
- **Vyříznutá schodiště** (`src/sim/stairs.ts`, pole `cut`): podél hrany (`along`), kolmo dovnitř (`in`), nebo přes celou mezeru v nábřeží (`gap`, nejvýš 3 čtverce).
  Je to skutečný zářez: `ground` v něm vrací výšku stupně, takže se po něm dá sejít a voda do něj zateče. Pata se určí při stavbě podle hladiny a ukládá se (`stairs`).
  Do mezery se místo jakýchkoli schodů postaví schodiště přes celou její šířku (`fills`), stejně ji přednostně vyplní i náhodné vybavení.
- **Materiály**: kamenná věc (`stone`) stojí na kameni nebo na zemi, na prkna nábřeží ani mola nepatří; dřevěná smí na cokoli. Když se dlažba předělá na prkna,
  kamenné věci se vymění za dřevěnou náhradu (`wood`), nebo zmizí. Podklad určuje `baseOf` v `src/sim/edges.ts`.
- **Hrana** (`src/sim/edges.ts`) je společný popis kraje nad vodou: strana nábřeží, jeho šikmý kraj, nebo volná strana mola. Věci s `pier` patří i na molo,
  kde stojí ve výšce prken. Schody a člun si jedno místo neberou, s molem nebo s hranou zmizí i to, co na nich stálo.
- **Rozestupy**: náhodné vybavení rozmístí nejdřív schody a žebříky, pak věci na kraji a nakonec čluny. Mezi dvěma věcmi zůstane skoro 2 čtverce,
  mezi věcmi stejného druhu `gap` čtverců; při menší hustotě víc.
- **Domy tažením**: tah nástrojem Dům vyznačí obdélník a provede se po puštění jako jeden krok zpět. Začne-li na volném místě, jen staví; začne-li na domě, jen přidá podlaží. Pravé tlačítko maže: klik to, co je pod myší, tah jedno podlaží všem domům v obdélníku. Se Shiftem posouvá mapu. Volba Tažení → Volně vrátí kreslení po čtvercích. Na křivé síti se obdélník měří po síti (`Osada.obdelnik`) a ohýbá se s ní.
- **Plodiny** mají vlastní nástroj (klávesa E): zasít vybranou, rozhodit pole po oblasti, nebo pole zrušit. Kudy vedou řady, cestičky a schodiště, počítá `src/sim/terraces.ts` najednou pro celou mapu i křivou síť, takže sousední pole na sebe navazují; kde se výšky nebo směry rozejdou, dokreslí se zídka, schůdky nebo dlažba a dovnitř teras není vidět (hlídá `test/terasy.test.ts`). Ve svahu (`src/render/vineyard.ts`) si každé pole udělá terasy,
  do převýšení 1,6 na čtverec. Stupeň je rovná půda ve výšce horního kraje čtverce.

  | Plodina | Stupňů na čtverec | Stěna | Navíc |
  |---|---|---|---|
  | obilí, zelenina | 1 | udusaná hlína | na rovině brázdy bez stěn |
  | vinice | 2 | suchá kamenná zídka | schodiště do svahu po každých dvou čtvercích, na rovině pěšiny mezi řádky i napříč po čtyřech |
  | chmelnice (`hops.ts`) | 1 | suchá kamenná zídka | kůly s dráty vysoké 1,5, chmel po šňůrách; v zimě holé |
  | citrony, pomeranče (`citrus.ts`) | 1 | udusaná hlína | dřevěná konstrukce, podél stromků z obou stran kamenná cestička napojená stupínky na schodiště |

  Citrusová konstrukce se v zimě zastřeší prkny a mezi pilíře přijde sklo (`glass.ts`). Plochy pod střechou mají v modelu příznak `SHELTERED`, sníh na nich neleží.
  Trvalé výsadby (`terraced`) v sobě nesnesou žádné věci, na ostatních polích stojí občas strašák, nářadí a po sklizni stohy a snopy (`src/sim/fieldItems.ts`).
  S ročním obdobím se samy vymění, smazat jdou po jedné.
- **Proutěné loubí** (`src/render/arbor.ts`): druhy `loubi_*` stojí uprostřed čtverce a spojují se mezi sebou do tunelu se zatáčkami a kříženími, ať po nich roste cokoli.
- **Schodiště mezi střechami** (`src/sim/roofClimbs.ts`): věc s `roof` stojí na ploché střeše u zdi téhož domu, který vedle pokračuje plochou střechou o patro výš.
- **Tekoucí voda** (`src/render/jets.ts`): kašny, fontány a prameny zapisují do modelu pramínky (`MeshBuilder.jets`), po kterých běží kapky a na hladině se šíří kruhy.
  Pro vesnici jsou pramen s dřevěným korýtkem a pramen s tůňkou (`src/render/springs.ts`).
- **Zábradlí**: kamenná schodiště na hradbu i k vodě mají dřevěné zábradlí.
- **Mazání po kusech**: guma se štětcem 1 maže přesně tu drobnost, na kterou míří, i na hradbě nebo na vodě. Platí to i pro drobnosti, které si dům přidal sám
  (`src/render/trims.ts`): lavici u zdi, loď, molo, prádlo a pramici. Molo zmizí z celé strany domu a dům si ho už nepostaví. Volba *jen vybavení* nechá stavby, stromy a dlažbu být.
- **Náhodné vybavení** oblasti se řídí domy: kolem vesnických a městských vzniknou zahrady s ploty a brankou, ke zdem přijdou lavičky, sudy a prádlo,
  na náměstí kašna a stánky, do rovného volného terénu pole. Kraj se bere podle domů v okolí nebo ho hráč určí. Stejný příkaz na stejné mapě dá stejný výsledek.
- Stavba, která věci sebere místo, je sama odklidí. Mapa si může o vybavení říct polem `furnish`.

## Plzeň kolem roku 1500

Mapa `plzen` vychází z [modelu města](https://home.zcu.cz/~lipka/Models/Plzen/model/). Hradba, brány, bloky a kostely jsou ručně zjednodušené do pravých úhlů
v `tools/plzen.mjs`, čtverec je asi 6 m. Parcely uvnitř bloků, barvy, předměstí a pole jsou vymyšlené. Kláštery jsou na místech z modelu.

## Cesty a dlažba

Vrstva nad povrchem půdy, druhy jsou v `roads.json`. Navazování a rozpoznání náměstí je v `src/sim/roads.ts`, kreslení v `src/render/roadModel.ts`.

- **Cesty** (pěšina, vozová, dřevěná, cihlová, kamenná) vedou středem čtverce a navazují na sousedy jako hradba, i šikmo. Mají `half`, půlku šířky.
- **Dotažení ke stavbám** (`roadLinks`, `frontage`): cesta pokračuje ke dveřím domu a věže, do brány, na most přes údolí i na padací most.
  Na široký most míří na střední dílek; ke krajnímu, jen když před středem cesta není. Užší cesta se k širší připojí ve své šířce.
- **Ve městě** se cesta, která vede podél řady domů, rozšíří až k jejich zdem. Cesta, která do řady jen narazí, dojde nejvýš ke dveřím.
  V uzavřeném dvoře se dotáhne jen k zadním dvířkům.
- **Dlažba** (bláto, kočičí hlavy, rovný kámen) má `half` null a vyplní celý čtverec. U domu dojde až ke zdi.
- **Mozaika** (`src/sim/mosaic.ts`) je dlažba s generovaným geometrickým vzorem arabského typu. Rovinu pokryje síť mnohoúhelníků (6 druhů, velké hvězdy s 6 až 12 cípy)
  a ze středu každé strany vyběhnou dovnitř dva paprsky pod stejným úhlem; kde se setkají, vznikne hvězda. Stejně velké kamínky mají stejnou barvu, takže vzor drží souměrnost.
  - Vzor popisuje 7 čísel (síť, úhel, propletení, šířka pásků, barvy, semínko, rozteč), obrázek se z nich počítá vždy stejně. Na mapě smí ležet 24 různých vzorů,
    ukládají se v poli `mosaics` jako vzor a seznam čtverců. Na kraji a mezi dvěma vzory je kamenný lem, u domu dlažba dojde ke zdi.
  - Tentýž generátor zdobí **církevní stavby**: mešity mají obložený portál, slepé niky mezi okny, pásy pod cimbuřím, buben a spodek kupole a pásy na minaretu,
    kostely tympanon nad dveřmi a pole kolem růžice v barvách kostelního mramoru. Vzory si stavba vybírá ze zásoby podle svého čísla.
  - Kreslí se z vrstvené textury (`src/render/mosaicAtlas.ts`), obklady stěn jsou vlastní síť vedle zdiva (`MeshBuilder.tiled`).
- **Náměstí** je dlažba, do které se vejde volný čtverec 3 × 3; na druhu nezáleží a může se míchat. Užší dlažba je **ulice**.
- Pod stavbou dlažba zůstane uložená, ale nepočítá se a není vidět. Branou cesta projde. Mazání ji sundá, až když na čtverci nic jiného není.
- **Nábřeží** (`src/sim/quays.ts`, kreslení `src/render/quayModel.ts`): dlažba z cihel, kamene, kočičích hlav, desek, mozaiky i prken (`quay` v `roads.json`) položená
  na čtverec s vodou se srovná do roviny podle nejvyššího rohu a k vodě spadne kolmou kamennou zdí s obrubou. Čtverec celý pod vodou převezme výšku od
  sousedního nábřeží, takže jde dláždit dál do vody; samostatně výšku dostane jen s volbou úrovně. Výška se ukládá (`quays`), proto se nábřeží nemění
  s hladinou a starší mapy zůstanou, jak byly. Zvednutá voda se odsune do okolí. Schod vyšší než 2 úrovně dělník nepřekročí. Zmizí s dlažbou, nebo když ho zasype zem.
- **Dřevěné nábřeží**: z dřevěné cesty nebo prkenné podlahy (`prkna`) vznikne místo kamenné zdi stěna z fošen za zaraženými kůly s tesaným trámem nahoře.
- **Šikmé nábřeží**: volný čtverec, kterého se stejně vysoké nábřeží dotýká právě ze dvou sousedních stran, dostane v rohu trojúhelník dlažby (`bevels`, počítá se,
  neukládá). Schodovitý břeh i šikmo tažená cesta tak mají rovný kraj bez děr, dá se po nich šikmo jít a voda končí na úhlopříčce.
  Kde nábřeží pokračuje rovně na obě strany, jde o roh přístavu a ten zůstane pravoúhlý.
- Cesty zatím nemění rychlost chůze ani vsakování a nic nestojí.

Tvar a vzor kreslí shader ze vzdálenosti k ose cesty, takže čtverec cesty stojí jen pár trojúhelníků.

## Voda

Každý čtverec má 5 × 5 buněk vody. Hradba zabere jen řadu buněk, takže voda vyplní zbytek pole až ke zdi. Šikmá řada
se dotýká rohy a voda přes roh neteče, proto těsní také.

Stavba je pro vodu prostě vyšší dno. Přetékání podle výšky, obtékání věží i zatopené trosky z toho plynou samy.

Průtok mezi sousedy vychází z rovnic mělké vody: rozdíl hladin zrychluje, tření brzdí. Platí:

1. co z buňky odteče, přesně to přiteče do vedlejší,
2. voda teče jen od vyšší hladiny k nižší, nikdy naopak,
3. z buňky neodteče víc, než v ní je,
4. přidávají jen prameny (stálý objem bez ohledu na hladinu) a déšť, ubírá jen moře, výpar a prosáknutí do hloubky.

Panel **Voda** ukazuje bilanci: na povrchu + vsáklá v zemi = na začátku + prameny + déšť − moře − výpar − hloubka.

**Tři slepé uličky.** Nulování hybnosti při každém obrácení spádu vodu desetinásobně zpomalilo, protože čelo vlny
drobně kmitá. Hybnost se teď pamatuje zvlášť a do kopce se jen nepustí průtok. Druhá věc: průtok se mírně
vyhlazuje se sousedními hranami (θ-schéma, de Almeida a kol. 2012). A u břehů se nesmí průměrovat s nulou, jinak každý břeh řeku brzdí.

**Vykreslení.** Výška hladiny se počítá v rozích buněk, zvlášť pro každou stranu hradby. V jezeře je vodorovná a zajíždí pod
břeh, na svahu kopíruje terén, u zdi končí na její stěně a přes hradbu padá jako vodopád.

## Půda a počasí

Každý čtverec má povrch s vlastnostmi v `soils.json`: jak rychle vodu **vsakuje**, kolik jí **pojme** a jak rychle ji pouští
**do hloubky**. Skála nevsákne nic, pod stavbou se nevsakuje. Nasycená půda pustí dál jen to, co stihne odtéct do hloubky,
zbytek zůstane na povrchu a stéká. Vlhká zem je na obraze tmavší.

**Odpařování** závisí na teplotě podle tabulky v `weather.json`. Nejdřív mizí voda z povrchu, teprve pak vysychá půda,
a tím se uvolní místo na další vsak. **Déšť** padá stejně na každou buňku včetně střech; kam steče, určí terén.

Vsakování i odpařování jde vypnout. Mapy bez údaje `climate` je mají vypnuté, aby zkoušky samotné vody zůstaly čisté.

Zjednodušení: voda pod zemí neteče do stran a nevyvěrá, pod nulou se jen zastaví výpar, voda nemrzne.

Každý povrch má navíc **úrodnost** a **tvrdost** (0 až 1). Zatím se jen ukládají; úrodnost čeká na pole a lesy, tvrdost
na rychlost těžby a úprav terénu. Upravují se v editoru povrchů, uložená hra a vlastní mapa si nesou svou sadu.

## Požár

- Celulární automat jako voda, ale nad obecným grafem buněk (`src/sim/fire.ts`). Klasická mapa mu dává čtverce (`tileFire.ts`), křivá síť své buňky (`src/sit/pozar.ts`); pravidla paliva jsou jedna (`fuel.ts`, hodnoty v `fire.json`).
- Buňka má čtyři vrstvy: zem (tráva, obilí, věci), stromy, stavbu a střechu. Každá má palivo, práh vznícení a žár. Oheň se šíří na sousedy, mezi vrstvami a do kopce rychleji. Čísla, měření a rady k ladění jsou v [pozar.md](pozar.md).
- Hoří dřevo, došky, suché stromy (snadno), živé stromy (hůř, jehličnany líp), obilí a tráva podle své vlhkosti (období, teplota, půda, blízká voda). Kámen, dlažba, skála a voda nehoří. Kamenná zeď zůstane, přijde jen o dřevěný ochoz. Kamenný dům chytne hlavně od střechy; dohořelá střecha se propadne a zbude ruina (viz [Ruiny, zmrazení a knihovna](#ruiny-zmrazení-a-knihovna-budov)).
- Shořelé vybavení, ploty a dřevěné stavby se mění na ohořelé trosky, stromy na černé zuhelnatělé kmeny.
- Vítr (`climate.wind`, `windDir`) zrychluje šíření po směru a přenáší jiskry i přes několik buněk, tedy přes řeku nebo zeď. Bez větru jiskry nelétají.
- Déšť krajinu postupně promáčí, a tím oheň po chvíli uhasí; voda na buňce ho uhasí hned. Spáleniště po pěti minutách zaroste.
- Hoření, spáleniště i zuhelnatělé stromy se ukládají a vrací je i Zpět.
- Ukázka „Požár“ je v obou variantách z jednoho plánu (`fireDemo.ts`). Klasickou mapu z něj zapíše `ZAPIS=1 npx vitest run fireDemo`.

## Kreslené povrchy

Tašky, omítka, kvádry, cihly, dřevo, skála, tráva, písek, jíl, ubitý jíl a kyklopské zdivo podezdívek (`src/render/surfaces.ts`) se kreslí v kódu, žádné obrázky se nestahují. Vznikají ve vlastním
vlákně (`surfaceWorker.ts`) během prvních sekund hry, do té doby jsou plochy hladké. Vypínají se v panelu Počasí nebo Shift + T
a volba se pamatuje v prohlížeči.

- Vzor nenese barvu, jen násobek 0,5–1,5 s průměrem 1. Barvy domů, období ani celková světlost se tím nemění; vlhkost a sníh přijdou až na něj.
- Povrch si nese barva: `paint(barva, povrch)` ho přidělí, `tint` zachová, `clone` zahodí. Modely nemají souřadnice textury, počítají se z polohy a sklonu plochy.
- Pro dálku slouží zmenšeniny z grafické karty a kresba navíc slábne, když je taška nebo kámen menší než pár bodů obrazovky.
- Léta dřeva běží podél trámu: `MeshBuilder` je natočí podle delší strany plochy. Stěny z krátkých kusů mají `WoodWall`, tedy vždy vodorovně.
- Skála a půdy se promítají shora nebo z boku podle sklonu. Strmé travnaté svahy, útesy a hory nad devátou úrovní jsou skalnaté, dno a pláže písčité.
- Vymodelované náhodné kameny a cihly ve zdi se při zapnuté kresbě schovají, tloukly by se se spárami.
- Bez kresby zůstávají kopule, koruny a kmeny stromů a drobnosti. Cesty, nábřeží a mozaiky mají kresbu vlastní, přepínač se jich netýká.

## Den a noc

`climate.time` je hodina 0–24, `climate.flows` říká, jestli čas plyne. Délku dne a východ i západ slunce v každém období určuje `weather.json`.
`src/sim/day.ts` z toho počítá směr slunce nebo měsíce a sílu světla. Okna mají tři barvy skla: svítí celou noc, jen večer a brzy ráno, nebo vůbec.

## Ukládání

Tlačítka **Uložit** (Ctrl + S) a **Načíst** (Ctrl + O) otevírají dva dialogy, stejné v klasické hře i ve městě na křivé síti (`src/ui/filesDialog.ts`). Ukládá se do prohlížeče nebo do souboru.
Přepsání a smazání se dvakrát ptá, načtení vrátí Zpět a soubor z druhé stránky dialog pozná a poradí, kde ho otevřít (`test/soubory.test.ts`).

Uložená hra obsahuje všechno, co ovlivní další vývoj, takže po načtení pokračuje bitově stejně. Uložená mapa obnoví terén, stavby, vybavení, porost,
počasí i vodu (`waterDepth`), ale ne zásoby, práci dělníků, pobyt v domech a vyšlapaný sníh. `test/saving.test.ts` to ověřuje na každé mapě: něco postaví, uloží, načte a porovná.
Nový údaj o domě je potřeba přidat do `houseTile` v `src/sim/houses.ts`, jinak se při načtení ztratí.
Co hráč od domu uklidil, je v poli `gone` (bit podle druhu z `TRIMS` a strany); na křivé síti se bity otáčejí s buňkou (`turnGone`).
Popínavky (`vines`: strana a druh) má u sebe dům nebo stavba hradby. Na síti si je hradba pamatuje po hranách buněk a v zápisu jsou jako čtvrtá položka: buňka, hrana, druh.
Loubí, schodiště na střechách a věci v polích jsou obyčejné vybavení. `test/ukladani.test.ts` ukládá a načítá všechny druhy vybavení, plodin i popínavek na obou mapách.

## Rostliny

V `trees.json` je deset listnáčů, pět jehličnanů, pět křovin, dvě rákosiny, čtyři palmy a pět kaktusů. Druh `kind` rozhoduje o skupině v nabídce, tvar
určuje `crown`. Generátorů koruny (`form`) je pět:

| Generátor | Co skládá | Hlavní nastavení |
|---|---|---|
| `clumps` | chuchvalce listí na větvích | obrys `shape` (round, oval, dome, cone, spread), počet `clumps`, velikost `clump`, zploštění `flat`, nepravidelnost `noise`, převislé větve `droop`, počet kmenů `stems` |
| `tiers` | patra větví kolem kmene | pater navíc `tiers`, svěšení `droop`, mezery `gap` |
| `reeds` | trs stébel s listy | počet stébel `stems` |
| `palm` | prohnutý kmen a růžice listů | počet listů `fronds`, vějířové `fan`, svěšení `droop`, prohnutí `lean`, počet kmenů `stems` |
| `cactus` | tělo `body`: sloup (`column`), články (`pads`), koule (`barrel`) | ramena `arms`, žebra `ribs`, počet `stems` |

Společné jsou `height`, `width` a `trunk` (kde koruna začíná). Každý druh má 4 velikosti po 4 tvarech.

**Solitér a lesní strom.** Každý listnáč a jehličnan umí dva tvary. Solitér má korunu podle `crown`. Lesní strom je stejně vysoký, ale
kmen je dlouho holý a koruna malá: začíná v 58 % výšky a má 60 % šířky, druh si to může změnit v `crown.forest`. Tvar si pamatuje
každý strom zvlášť (`forest`), les v mapě ho zapne přes `"dense": true`. Dřeva dávají oba stejně. Křoviny a rákosiny mají tvar jeden.

**Období.** `leaf` drží barvy listí. Podzimních je víc a na stromě se míchají. Kdo nemá barvu pro zimu, je v zimě holý: všechny listnáče,
křoviny a modřín. Květy (`flower`) jsou na jaře, plody (`fruit`) v létě. Kostra stromu je celý rok stejná, mění se jen to, co na ní roste.
Rostliny nepřekážejí v cestě. Rákos má dřevo 0, proto se nekácí.

**Podoby do dálky.** Každý model umí generátor vyrobit ve čtyřech podobách: plné a třech úspornějších. Úspornější vynechají květy,
větvičky a část hran, nejmenší listnáč je kmen a jeden dvacetistěn. Podoba se vybírá podle výšky rostliny na obrazovce (85, 40 a 19 bodů),
ne podle samotné vzdálenosti, takže se počítá i s velikostí stromu a okna. U hranice je rezerva 8 %, aby strom neblikal. Rostliny mimo záběr
se nekreslí a stíny kreslí vždy druhá nejmenší podoba. Obě nejmenší podoby mají pro každou velikost jen jeden tvar místo čtyř, což šetří kreslicí
volání. Na mapě `pasma` (1 900 rostlin) to při pohledu na celou mapu zkrátilo snímek z 8,3 na 4,0 ms, ve střední vzdálenosti z 6,4 na 4,5 ms; zblízka to nepomůže, tam se kreslí hlavně plné modely. Vše je v `src/render/forest.ts`.

**Odchylka velikosti.** Při sázení se zadá, o kolik smí být rostlina menší než zvolená velikost. Větší není nikdy. Zmenšení si strom
pamatuje (`scale`) a ve stejném poměru dá méně dřeva.

**Sázení.** V nástroji se zaškrtne libovolně mnoho druhů, i z různých skupin; na každé místo se vylosuje jeden z těch, které tam mohou růst.
Do vody se stromy ani křoviny nesázejí, pokud to hráč nepovolí; na břehu se vybere suchá část dílku. Rákosiny snesou mělčinu do 0,6.
Na stavby, mosty, skály a prameny se nesází nikdy. Pravidlo je ve `World.cannotPlant`, stejný důvod ukazuje i kurzor a hláška.

**Popínavky** (`src/render/vines.ts`). Břečťan, růže a vistárie se sázejí ke straně domu, hradby, věže nebo brány. Rostou po mřížce líce zdi od kořene nahoru i do stran,
na domech jen nad svým čtvercem, a vyhýbají se oknům, dveřím, střílnám i průjezdu brány. Břečťan je zelený i v zimě, růže a vistárie opadají. Stejné druhy jdou pustit i po loubí.

**Porosty v mapách.** Záznam ve `forest` má čtverec, počet, seznam druhů, případně `dense` (lesní tvar) a `size` (rozsah velikostí). Mapy
`lesy` (zalesněné svahy), `pasma` (výšková pásma) a `oaza` (palmy a kaktusy) je skládají funkcí `woods` v `tools/build-maps.mjs`.

## Zima

Roční období je součást počasí (`climate.season`) a mění se příkazem, takže platí i v uložené hře. Přepnutí nastaví také obvyklou teplotu.

**Sníh** kreslí shader na všechny plochy, které míří vzhůru: střechy, ochozy, skály i větve. Na strmém útesu se neudrží. Je to jen
obraz, do bilance vody nepatří. V zimě při teplotě do 0 °C padá místo deště sníh a voda nepřibývá; nad nulou prší normálně.

**Vyšlapané cesty** jsou v simulaci: každá buňka (pětina čtverce) má číslo 0 až 1. Průchod jednotky přidá `snow.trample`,
sousedním buňkám polovinu a nejvýš 0,6, takže cesta zůstane úzká. Sněžení cesty zasypává rychlostí `snow.refill`. Na rychlost chůze zatím vliv nemají, údaj je k tomu ale připravený.

## Procházka z pohledu očí

Klávesa V postaví hráče doprostřed současného pohledu. Pohyb počítá `src/render/walker.ts`: svět jen čte, takže hru ani její opakovatelnost
neovlivní, a běží i při pauze. Hráč má míry dělníka.

- **Země** je terén a k němu všechny plochy staveb pod nohama. Schod do 0,14 dílku se vyjde sám. Na svah strmější než 1,5 : 1 se nevyleze,
  hráč po něm sklouzne.
- **Stavby** se berou přesně tak, jak jsou nakreslené (trojúhelníky z `structuresGeometry`), takže nové tvary hradeb nepotřebují vlastní pravidla.
  Platí to i pro ochozy, mosty, cimbuří a střechy.
- **Kmeny, kaktusy a skály** jsou svislé válce, křovím a rákosím se projde.
- **Voda** zpomaluje a od hloubky 0,27 dílku se plave.
- **Létání** používá stejné narážení. Pohyb se dělí na krůčky do 0,04 dílku, takže se zdí neproletí ani nejrychleji.

## Ustálená voda

Mapa se dělí na bloky 10 × 10 buněk. Blok, ve kterém se půl sekundy znatelně nemění hloubky ani průtoky, **usne**: voda v něm
teče dál, jen se průtoky opakují místo nového výpočtu. Průtok na hranici je společný pro oba sousedy, takže objem sedí přesně.
Blok se probudí, když se u něj pohne hladina, změní terén či stavba, když by voda tekla do kopce nebo když by došla.
Stejně se šetří kreslení: hladina se přepočítá jen v blocích, kde se viditelně změnila.

Vlnky na prudkých svazích a plnící se nádrže ustálené nejsou, ty se počítají pořád. Podíl spících bloků ukazuje řádek
**Ustáleno**. Proti plnému výpočtu se hloubky liší v průměru o tisíciny, u vodopádů a na čele vody místy až o 0,2.

Do terénu pod hladinou moře, který s mořem sousedí, moře nateče; bilance to vede jako „Nateklo z moře“.

## Co voda ničí

| Objekt | Co se stane |
|---|---|
| Dům | zřítí se celý, když voda vystoupá nad podezdívku |
| Věž | zřítí se až ve vodě hlubší než 1,2 (přes dvě úrovně); velká celá najednou |
| Hradba | vydrží, voda přes ni přeteče |
| Většina stromů a křovin | po 6 s v zaplavení uschnou |
| Vrba, olše, bez a rákosiny | přežijí |

## Otázky k rozhodnutí

1. Jak se hradby prorážejí? Pevnost už mají, teď ji potřebuje něco ubírat. Zvládne to i voda?
2. Je voda zbraň: smí hráč protrhnout hráz na soupeře?
3. Kdo jsou jednotky a čím se liší?
4. Jak se vyhrává?
5. Nosí dělníci suroviny do skladu, nebo se počítají hned jako teď?
6. Potřebujeme stavidla?
7. Má být chůze hlubokým sněhem pomalejší než po vyšlapané cestě?
8. Kdo smí otevřít bránu: kdokoli kliknutím, nebo jen jednotka, která u ní stojí?
9. Mají jednotky po cestách chodit rychleji a dávat jim přednost? Má dlažba něco stát a hůř vsakovat vodu?

Jednotky, oddíly, střelbu, povyšování a vlajky na budovách (otázky 3 a 8) navrhuje [jednotky.md](jednotky.md).

## Možné další kroky

1. víc jednotek, výběr myší a sklad,
2. stavidlo,
3. první nepřítel a jednoduchý boj,
4. soupeř řízený počítačem.

## Ruiny, zmrazení a knihovna budov

- **Ruina** (`ruined` u stavby, `ruin` u domu, pravidla v `ruins.ts`) má tři stupně: 1 spálená střecha, 2 pobořené zdi, 3 základy podle půdorysu. Přízemní dům přeskočí druhý. Dům v ní dál drží všechna svá data, proto se kreslí z celého domu, kterému se uřízne vršek (`ruinModel.ts`).
- Stupeň určí materiál: po požáru `burntLevel`, po obléhání `brokenLevel`. Hráč ho může ve výběru stavby přepnout sám. Stará uložená hra bez stupně znamená základy.
- **Obnova** vrátí dům přesně do původního stavu za část ceny (35 %, 70 %, celá). Věž se obnovuje za plnou cenu a má jediný stupeň trosek.
- **Zmrazení** (`frozen`): dům se nedá upravovat, přistavovat, částečně bourat ani přebarvit a sousedi se s ním neslučují. Jde zbourat celý, zničit, obnovit a uvolnit.
- **Předloha** (`proto`): odkud se losuje náhoda domu (číslo, poloha, natočení). V `proto.fixed` je i to, co jinak určuje okolí: dveře, podloubí, řemeslo, věž a strany, kterými stál v řadě. Kdo v kresbě losuje z čísla nebo polohy domu, musí brát `seedOf` a `spotSeed`, jinak se kopie bude lišit.
- **Šablona** je JSON `hradby-budova` (`templates.ts`), celá knihovna `hradby-knihovna`. Knihovna leží v prohlížeči pod klíčem `hradby-knihovna` a je společná oběma variantám (`src/ui/library.ts`). Cizí soubor se při čtení zkontroluje a neznámé údaje se zahodí.
- Na křivé síti se půdorys rozkládá po hranách buněk (`src/sit/sablony.ts`). Kde se síť láme, budova položit nejde a hra to řekne.
- Hlídá to `test/ruins.test.ts`; mimo jiné staví každý dům z ukázkové mapy znovu osamoceně a porovnává střechy, věže, řemeslo a dveře.

## Věže domů

- **Věžička** (`turret`): vesnický dům 2 × 3 (největší, jaký se ve vesnici spojí) nese na hřebeni zvoničku nebo holubník, v poušti větrací věžičku s kupolí. Sám se tak rozhodne asi u 7 domů z 10.
- **Městská věž** (`isCityTower`): sloupec celý z kamene nebo cihel, aspoň o dvou podlažích, který převyšuje všechny domy, jichž se dotýká. Stojí sama, roste z vlastního domu, nebo z řady.
  Z řady cizích domů se věž udělá sama až při převýšení o dvě podlaží, o jedno jen na přání hráče. Cizí nižší dům se jí dotýká jen po svou střechu (`housesMeet`).
- Ve městě je renesanční (altána, florentský ochoz, lucerna; bez střechy cimbuří s vlaštovčími ocasy nebo terasa s balustrádou), v poušti islámská (kiosk s kupolí, tambur s kupolí; bez střechy stupňovité cimbuří nebo balustráda, zdivo v pruzích).
- Hráč volí ve výběru stavby věž (`tower`) i její střechu (`roofed`), jinak rozhodne číslo domu. Mešity, severské domy u vody a domy na mostě nechávají své vlastní tvary; u prvních dvou je volba „ano“ přebije.
- **Převislá střecha** (`eaves` u domu, `Part.eaves` v plánu): zděný městský nebo hradní dům od tří podlaží ji má asi v 6 případech z 10, na přání hráče už od dvou. Nese ji řada kamenných krakorců nebo dřevěných trámů.
  Okap je mírně zdvižený, aby nezakryl okna, a nikdy nepřesáhne čtverec. Na ploché střeše je na krakorcích předsunutá zídka. Hradní cimbuří a atika mají krakorce vlastní, kupole převis nemá.
