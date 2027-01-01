# Editor křivostí a terénu, město na křivé síti

**Stav:** samostatná stránka `sit.html`. Otevírá se z úvodní stránky volbou *Editor křivostí a terénu*. Má tři karty: **Křivost**, **Terén** a **Voda**. Klasická hra ji nepoužívá, mapy ani uložené hry se nemění.

Spuštění: `npm run dev` a na úvodní stránce (adresu vypíše Vite) zvolit *Editor křivostí a terénu*.

![Editor](nepravidelna-sit/editor.jpg)

## Jak mřížka vzniká

1. **Základ** jsou mnohoúhelníky: čtverce, trojúhelníky, pravidelná dlažba, prstence nebo velké buňky.
2. **Rozdělení:** každý mnohoúhelník se středem a středy hran rozpadne na čtyřúhelníky. Sousedé mají středy hran společné, takže nevzniknou díry.
3. **Deformace** posune uzly. Která buňka s kterou sousedí, se nemění.
4. **Uvolnění** táhne každou buňku k nejbližšímu čtverci.

Tatáž nastavení a totéž semínko dají vždy tutéž mřížku. Průměrná buňka má plochu jednoho dílku.

## Základy a jejich parametry

| Základ | Princip | Parametry |
|---|---|---|
| Čtvercová | dnešní mřížka | – |
| Čtverce → Townscraper | část čtverců se rozřízne úhlopříčkou a trojúhelníky se náhodně spojí přes původní hrany | kolik čtverců zůstane, kolik dvojic se spojí, směr |
| Townscraper | trojúhelníky se náhodně spojí do dvojic, zbylé zůstanou | kolik dvojic, držet směr a který, strana záplaty |
| Pravidelná dlažba | šestiúhelníky, osmiúhelníky, hvězdy, rozety, kosočtverce, cihly | vzor, posun řad u cihel |
| Kruhové město | prstence kolem náměstí, široké řady se zdvojí | ulic z náměstí, kdy zdvojit |
| Velké 5–7úhelníky | čtyři rozmístění z [návrhu křivostí](krivosti-site.md) | rozmístění, dílků na hranu |

U všech jde zvolit obrys, poloměr, semínko a další dělení na čtvrtiny.

- **Spojit dvojic** 100 % je Townscraper, 0 % nechá samé trojúhelníky a vznikne pravidelná hvězdicová síť.
- **Držet směr** spojuje trojúhelníky přednostně přes hrany jednoho směru, ulice pak mají převažující směr.
- **Strana záplaty** rozdělí síť na šestiúhelníky, mezi kterými se nespojuje. Každá záplata se dá počítat zvlášť, takže tak jde udělat i mapa bez konce.

## Deformace

Zakulacení čtverce do kruhu, šum, vír, ohnutí do oblouku, vlny, zvětšení středu, zkosení a rozházení uzlů. Dají se sčítat a fungují na každém základu.
Kdyby některá buňka přestala být vypuklá, editor všem deformacím společně ubere sílu a napíše, na kolik procent.
Uvolnění vrátí uzel zpátky, pokud by krok buňku pokazil.

### Místní úpravy

Mění křivost jen v kruhu kolem místa, kam se klikne; zbytek sítě zůstane, jak je. Nejlíp jsou vidět od rovných čtverců (tlačítko **Začít od rovných čtverců**).

| Úprava | Co udělá |
|---|---|
| Táhnout | posune kus sítě za myší |
| Vír | stočí ji kolem středu |
| Vydout, Stáhnout | buňky ve středu zvětší nebo zmenší |
| Zlom | zalomí řady podél tažené čáry |
| Posuv | posune jednu stranu čáry proti druhé |
| Uzavřená smyčka | ohne řady do kruhů kolem středu |
| Narovnat, Vyhladit | vrátí čtverce, uklidí zmačkané buňky |

Dosah a síla se nastavují, náhled je pod myší a každá úprava jde ze seznamu smazat. Když by se buňka překlopila, síla se ubere. Kód je v [mistni.ts](../src/sit/mistni.ts).

## Srovnání ukázek

![Ukázky](nepravidelna-sit/predvolby.svg)

Měřeno pro semínka 1–3 při poloměru z ukázky. Úhly jsou krajní, ostatní čísla průměr.

| Ukázka | Úhly | Od pravého úhlu | Největší : nejmenší | Uzly bez 4 hran | Vhodné pro dům |
|---|---|---|---|---|---|
| Rovná mřížka | 90–90° | 0,0° | 1,0 | 0 % | 100 % |
| Trochu křivá | 47–140° | 2,8° | 2,1 | 3 % | 99 % |
| Napůl čtverce | 28–151° | 8,6° | 3,0 | 12 % | 93 % |
| Townscraper | 47–144° | 13,0° | 2,6 | 15 % | 92 % |
| Townscraper ze záplat | 48–144° | 14,0° | 2,9 | 16 % | 91 % |
| Townscraper po směru | 46–147° | 15,4° | 2,6 | 13 % | 89 % |
| Samé trojúhelníky | 60–120° | 15,0° | 1,0 | 50 % | 100 % |
| Rozety | 58–126° | 11,5° | 2,7 | 16 % | 94 % |
| Cihlová vazba | 51–136° | 16,8° | 2,3 | 50 % | 67 % |
| Kruhové město | 60–126° | 7,4° | 2,2 | 14 % | 96 % |
| Zvlněné čtverce | 51–130° | 9,3° | 2,3 | 0 % | 98 % |
| Vír | 48–136° | 21,8° | 1,0 | 0 % | 76 % |
| Ohnutá ulice | 89–91° | 1,3° | 2,5 | 0 % | 100 % |
| Velké 5–7úhelníky | 42–130° | 8,8° | 4,6 | 10 % | 93 % |
| Řidší k okraji | 48–130° | 8,5° | 7,7 | 11 % | 88 % |

„Vhodné pro dům“ znamená úhly 55–125° a strany aspoň 0,55 dílku. Je to můj odhad, ne pravidlo hry.

**Doporučení:** pro hru začít základem *Čtverce → Townscraper* se zhruba 85 % čtverců. Dá se plynule přejít od dnešní mřížky k úplně křivé
a skoro všechny buňky se hodí pro dům. *Kruhové město* je nejlepší pro hrad nebo náměstí s hradbami dokola.
Čisté deformace čtverců (vír, vlny, oblouk) jsou nejlevnější cesta, protože každý uzel má dál čtyři hrany a kód hry by se skoro neměnil.
Neumějí ale křižovatku tří ani pěti ulic.

## Zkušební domy

Jednoduché domy v `src/sit/domy.ts`: stěny podle hran, okna, dveře do ulice a sedlová, valbová nebo plochá střecha.
Hřeben jde ze středu buňky ke středům hran, za kterými dům pokračuje, takže tatáž pravidla platí pro rovný dům, roh i křižovatku.
Ulice jsou pásy buněk: dovnitř jednou hranou, ven protější.

- **Klik** přidá podlaží (po čtvrtém se dům zboří), **Shift + klik** udělá ulici, **Alt + klik** dům smaže.
- Ruční úpravy domů zmizí, když se změní mřížka, protože buňky dostanou jiná čísla. Terén a voda zůstanou.
- Do vody, do koryta řeky a na prudký svah se zkušební domy nestaví.
- Buňky jde obarvit podle křivosti nebo velikosti. Puntíky ukážou uzly: modrý má tři hrany, oranžový pět, červený šest a víc.

## Terén

Výšku mají uzly sítě, ve stejných úrovních jako body mapy v klasické hře (jedna úroveň je půl dílku).

| Nástroj | Co dělá |
|---|---|
| Zvednout, Snížit | štětec o jednu úroveň, Alt směr obrátí |
| Srovnat | tahem vybereš plochu; po puštění dostane výšku místa, kde tah začal (Esc výběr zruší) |
| Vyhladit | uhladí schody a hrany |
| Kopec | kopec nebo údolí, tažením hřeben; poloměr, výška, tvar, rovný vršek |
| Hory a údolí | celý tvar najednou: hora, štíty, hřbet, sopka, stolová hora, pahorky, údolí, kaňon, sráz; základna, výška, šum a holá skála na srázech; Esc tah zruší |
| Koryto | tažením; dno klesá od vyššího konce k nižšímu, takže jím voda odteče |
| Povrch | tráva, písek, jíl, ubitý jíl, skála; liší se vsakováním |

K tomu jsou **Hotové terény** (kotlina s jezerem, hora s jezírkem, údolí s řekou, zvlněná krajina) a **Náhodná krajina**.
Když se změní tvar sítě, terén zůstane na svém místě: posunuté rohy si výšku nechají, na jiné síti se přepočítá z posledního ručně upraveného terénu.

### Nová mapa a krajina

Dialog **Nová mapa** je společný editoru, městu i klasické hře ([landDialog.ts](../src/ui/landDialog.ts)). Umí prázdnou mapu zadané velikosti a 13 druhů krajiny:
rovinu, ostrov, souostroví, pobřeží, údolí s řekou, lagunu, sopku, pahorkatinu, jezera, fjordy, kaňon, hory a poušť.
Tvar počítá [landscape.ts](../src/sim/landscape.ts) jako funkci místa, takže stejný kód slouží čtvercům i křivé síti.
Rostliny se sázejí podle výškových pásem; pásma, druhy a hustota se dají měnit. **Osázet krajinu** totéž udělá na hotové mapě. V editoru se rostliny nesází, ten ukládá jen tvar a terén.

## Voda

| Nástroj | Co dělá |
|---|---|
| Jezero | naplní prohlubeň po okraj, do zvolené výšky, nebo ji i vyhloubí. Obrys předem ukáže, kam voda sahá |
| Pramen | přidává vodu pořád; druhý klik ho odstraní |
| Vysušit | vypustí celé souvislé jezero nebo odstraní pramen |

V nastavení je okolí mapy (moře, voda přeteče, okraj ji drží), déšť, vsakování, odpařování s teplotou a rychlost.
S mapou se ukládají jezera a prameny, ne okamžitý stav vody. Po načtení jsou jezera plná a prameny začnou téct.

**Jak to funguje:** voda o buňkách sítě neví. Počítá ji beze změny [kód hry](../src/sim/water.ts) na jemné čtvercové mřížce pod sítí,
[krajina.ts](../src/sit/krajina.ts) jen dodá, jak vysoko je kde dno a stavby. Výška, po kterou jezero jde naplnit, se hledá od místa kliknutí ven, dokud voda nepřeteče.

## Město na křivé síti

![Město v údolí s řekou na síti Townscraper](nepravidelna-sit/mesto.jpg)

Třetí volba úvodní stránky, `mesto.html`. Na jakékoli mapě se tu staví skutečné stavby hry. Mapa se vybere z hotových a z uložených v editoru,
nebo ji z editoru pošle tlačítko **Stavět na téhle mapě**. Terén a voda se tu dají dál upravovat stejnými nástroji, tvar sítě jen v editoru.

| Nástroj | Co dělá |
|---|---|
| Dům | všech osm zástaveb, materiály a nosnost, spojování do řad a bloků, dveře k ulici, řemesla, podloubí |
| Hradba | tažením; materiál, tloušťka, výška, ochoz, cimbuří, střílny. Klik na ochoz za zdí prohodí jeho stranu |
| Věž | malá až velká 2 × 2, kulatá i hranatá, se střechou i bez |
| Brána | tři velikosti, natočí se podle hradby; klik otevře nebo zavře vrata |
| Padací most | ve výšce ochozu mezi dvěma hradbami nebo věžemi; klik ho zvedne nebo sklopí |
| Most přes údolí | tažením z břehu na břeh, i s domky a mostní věží; padací díl se klikem zvedne |
| Propustek | klik do hradby; brána může být i vodní |
| Cesta | tažením; pod hradbou projde jen branou. Patří sem i náměstí, mozaiky a nábřeží |
| Rostliny, Skála | jednotlivě i štětcem, stejné druhy a tvary jako v klasické hře |
| Vybavení | po jednom, plot, pole nebo náhodně do okolí; také schody na hradby, pochodně a věci na nábřeží |
| Dveře a okna, Lodžie | dveře, dvířka, vrata nebo okno na zvolené zdi, další klik vystřídá tvar; lodžie do bloku domu |
| Dělník | klik ho pošle na zem, na ochoz, do domu nebo těžit; pravé tlačítko totéž s kterýmkoli nástrojem kromě domu, tam pravé tlačítko bourá |
| Projít se (V) | pohled očima; WASD, mezerník skok, F létání, E otevře bránu |
| Smazat | dům po patrech, hradbu, most nebo cestu; s klávesou Alt maže každý stavební nástroj |

**Stejné ovládání jako klasická hra:** lišta, nástroje, jejich volby, počasí a voda jsou jeden společný kód
([page.ts](../src/ui/page.ts) kostra stránky, [menu.ts](../src/ui/menu.ts) nabídky). Změna v něm se projeví na obou stránkách.
Panely **Mapa** a **Rozvržení města** a nástroje Vyhladit, Jezero a Vysušit jsou na obou. Kdyby něco na křivé síti nešlo,
zapíše se to do [dostupnost.ts](../src/sit/dostupnost.ts), menu to zašedí a řekne proč. Okolí mapy (moře, přeteče, drží) se nastavuje jen na křivé síti, klasická mapa má kolem sebe vždy moře.

**Zvětšit mapu** (tady i v editoru) přidá buňky na všechny strany nebo jedním směrem, až do 6 000 buněk. Staré buňky si nechají místo i číslo,
takže město, terén a voda zůstanou, jak jsou ([rozsireni.ts](../src/sit/rozsireni.ts)). Poloměr nové sítě jde nastavit až na 40.

**Hradby kolem** obeženou celé město: brány vzniknou v ulicích, věže na rozích a zhruba po šesti buňkách. Vchody věží vedou do města, do rohových věží se chodí z ochozu.
Voda, řeka a prudké svahy zůstanou volné, v hradbě je pro řeku mezera.

**Jak to funguje:** pravidla hry se nepřepsala. Kus sítě kolem stavby se rozvine do rovné mapky čtverců, na ní rozhodne kód hry
a výsledek se ohne zpátky ([osada.ts](../src/sit/osada.ts), hradby [hradby.ts](../src/sit/hradby.ts), kreslení [obecModel.ts](../src/sit/obecModel.ts)).
Dvory, náměstí, vchody sousedů a strana ochozu za zdí se počítají na celé síti. Na obyčejných čtvercích vyjde totéž co v klasické hře,
hlídají to testy [domů](../test/osada.test.ts) a [hradeb](../test/hradby-sit.test.ts).

**Meze:**

- Dělník nechodí šikmo přes uzel, kde se nepotkávají čtyři buňky.
- Kudy řeka poteče, se při rozvržení města jen odhaduje z tvaru dna. Když se terén nebo prameny změní potom, může voda zatéct i mezi domy.
- Terén se nekontroluje proti stavbám: domy a hradby se na nový povrch samy usadí, i když je strmý.
- Hradba nevede úhlopříčně přes uzel, kde se nepotkávají čtyři buňky. Přes hrany buněk vede všude.
- Velká věž potřebuje čtyři buňky kolem pravidelného uzlu, velká brána tři buňky v řadě.
- Dům nejde přes uzel, kde se nepotkávají čtyři buňky. Městské řady tam na sebe navážou zdí, hrady, kostely a vesnické domy zůstanou jako samostatné budovy vedle sebe.
- Stejná řemesla se od sebe drží dál i tady, ale které zůstane, se může od hry lišit.

## Celá hra na křivé mapě

![Mosty na ohnuté mapě](nepravidelna-sit/hra-krivost.jpg)

Odkaz **Klasická hra na ohnuté mapě** otevře hru se vším, co umí klasická mapa: hradby, brány, mosty,
vodu, domy, řemesla, rostliny, cesty, vybavení, počasí, dělníky i procházku. Vpravo je panel **Křivost mapy** a mapa se ohýbá i s hotovým městem.

**Jak to funguje:** pravidla a voda počítají dál na pravidelné síti čtverců. Ohne se až obraz, a to v grafické kartě
([krivka.ts](../src/render/krivka.ts)). Myš, kamera a procházka počítají tentýž ohyb pozpátku. Proto nebylo potřeba měnit žádné pravidlo hry.

- Stavby a terén se ohnou, stromy, kameny a postavy se jen posunou a natočí.
- Dlouhé střechy a mostovky se předem rozříznou po dílcích, aby seděly na ohnutých zdech.
- Tvar se ukládá s hrou i s vlastní mapou. Hru z křivé mapy otevře klasická stránka rovnou na křivé.
- V klasické mapě se ohyb vůbec nezapne.

**Meze:**

- Každý dílek má čtyři sousedy a kolem každého rohu jsou čtyři dílky. Townscraper, dlažby, 5–7úhelníky a základ *Kruhové město* tak do hry převést nejdou,
  přenesou se jen deformace. Kruhové město nahrazuje deformace *Zakulatit*. Skutečné trojcestné a pěticestné uzly by potřebovaly přepsat pravidla podle [rozboru](todo-nepravidelna-sit.md).
- Voda, vzdálenosti a ceny počítají každý dílek stejně velký, i když je v obraze větší nebo menší.
- V rozích hodně zakulacené mapy jsou dílky zmáčknuté, domy tam vypadají zkoseně.

## Zpět a znovu

Na všech třech stránkách jsou tlačítka **↶ Zpět** a **↷ Znovu**, klávesy Ctrl + Z a Ctrl + Y (nebo Ctrl + Shift + Z).
Jedno tažení myší je jeden krok. Vrací se i výměna mapy, začátek od začátku, posuvníky počasí a změna tvaru sítě.
V klasické hře se nevrací chůze a práce dělníků a voda se vrátí jen tehdy, když krok změnil terén nebo stavbu, která ji drží.
Pamatuje se nejvýš 50 kroků, na velkých mapách klasické hry nejméně 20. Společný kód je v [history.ts](../src/ui/history.ts).

## Uložení

Nastavení je v adrese stránky, takže stačí poslat odkaz. Varianty se dají pojmenovat (zůstanou v prohlížeči i s terénem a nabídnou se na stránce města), stáhnout a načíst jako soubor.
Na stránce města jsou tlačítka **Uložit** a **Načíst**; ukládají celé město i s terénem, vodou, lidmi a ohněm.
**Stáhnout síť** uloží hotové body, buňky a sousedy pro další použití.

## Kde co je

| Soubor | Co v něm je |
|---|---|
| [generator.ts](../src/sit/generator.ts) | základy, deformace, uvolnění, měření, ukázky |
| [domy.ts](../src/sit/domy.ts) | ulice, rozvrh a tvar domů |
| [editor.ts](../src/sit/editor.ts), [sit.html](../sit.html) | editor křivostí a terénu |
| [krajina.ts](../src/sit/krajina.ts), [tvarovani.ts](../src/sit/tvarovani.ts) | výšky, jezera, prameny a voda; štětce, hotové terény, přenos na jinou síť |
| [nastrojeKrajiny.ts](../src/sit/nastrojeKrajiny.ts), [vodaScena.ts](../src/sit/vodaScena.ts) | nástroje terénu a vody společné oběma stránkám, kreslení hladiny a moře |
| [mapy.ts](../src/sit/mapy.ts) | hotové mapy pro město |
| [stavitel.ts](../src/sit/stavitel.ts), [mesto.html](../mesto.html) | město na křivé síti, nástroje |
| [osada.ts](../src/sit/osada.ts), [hradby.ts](../src/sit/hradby.ts), [opevneni.ts](../src/sit/opevneni.ts) | domy a cesty, hradby, hradby kolem města |
| [vrstvy.ts](../src/sit/vrstvy.ts), [mosty.ts](../src/sit/mosty.ts), [brehy.ts](../src/sit/brehy.ts) | rostliny, vybavení a dlažba na buňkách; mosty; nábřeží a mlýny |
| [pokladani.ts](../src/sit/pokladani.ts) | pokládání a mazání vybavení, rostlin, dveří a lodžií |
| [postavy.ts](../src/sit/postavy.ts), [postavyModel.ts](../src/sit/postavyModel.ts) | kudy a kam dělníci chodí; jejich kreslení |
| [prochazka.ts](../src/sit/prochazka.ts) | chodec klasické hry nad krajinou sítě |
| [dostupnost.ts](../src/sit/dostupnost.ts) | co ve společném menu na křivé síti chybí |
| [scena.ts](../src/sit/scena.ts), [prvky.ts](../src/sit/prvky.ts) | společné zobrazení a ovládací prvky |
| [krivosti.ts](../src/sit/krivosti.ts), [sit.ts](../src/sit/sit.ts) | dřívější prototyp, velké buňky |
| [sit.test.ts](../test/sit.test.ts) | bez děr, bez překlopených buněk, opakovatelnost, domy |
| [krajina.test.ts](../test/krajina.test.ts) | voda se neztrácí, jezera drží, hradba těsní, koryto odvádí, uložení a přenos terénu |

Nový základ se přidá do `ZAKLADY` a do funkce `base`; stačí vrátit mnohoúhelníky, dělení a zbytek jsou společné.
