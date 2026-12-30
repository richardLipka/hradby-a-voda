# TODO: druhá podoba hry nad nepravidelnou sítí

**Stav:** rozbor, klasické hry se netýká. Co už funguje na samostatné stránce, je níže. Stav kódu, ze kterého rozbor vychází: commit `10f5728` (prosinec 2026).

**Cíl:** křivolaké ulice a domy, které se jim přizpůsobí, podobně jako v Townscraperu.

**Podmínka:** současný čtvercový engine zůstane zachovaný a plně funkční. Tohle je druhá podoba vedle něj, ne náhrada.

**Mezitím hotovo:** celá hra na *ohnuté pravidelné* síti, viz [editor mřížek](editor-mrizek.md). Tenhle rozbor zbývá pro sítě, kde se v rohu potkává jiný počet dílků než čtyři.

**Tři etapy hotové:** domy, cesty, hradby, věže, brány, padací mosty, terén a voda fungují na libovolné síti na stránce `mesto.html`. Tvar sítě, terén a voda se dělají v editoru `sit.html`. Místo oddělení společného kódu se použil jednodušší postup: kus sítě se
rozvine do rovné mapky, rozhodne na ní dnešní kód a obraz se ohne zpátky. Voda teče po jemné čtvercové mřížce pod sítí, takže její kód zůstal stejný. Cíl je, aby stránka `mesto.html` uměla všechno co klasická hra kromě úprav křivosti. Menu už je společné, chybějící věci jsou v něm zašedlé podle [dostupnost.ts](../src/sit/dostupnost.ts). Hotové jsou i mosty přes údolí, vodní brány, propustky,
schody, nábřeží, mlýny, rostliny, vybavení, mozaiky, dveře, lodžie, postavy a procházka. Zbývá výběr objektů, příkop, oříznutí, výplň, terasy, měření, průběh dne a období, zásoby a šipky toku.

**Tvar sítě:** čtyři algoritmy křivosti a pravoúhlá síť ve stejné podobě jsou v [návrhu křivostí](krivosti-site.md).

## Závěr

- Jde to. Nejlépe se sítí **nepravidelných čtyřúhelníků** jako v Townscraperu.
- Společných může být zhruba **70 % kódu**. S obecným Voronoiovým diagramem asi polovina, protože by se musely napsat znovu domy.
- Voda může zůstat na dnešní jemné čtvercové mřížce pod nepravidelnou mapou.

## Ukázka

Dnešní modely městských domů beze změny, jen ohnuté do buněk nepravidelné sítě:

![Křivé ulice s ohnutými domy](nepravidelna-sit/ulice.jpg)
![Pohled shora na síť a řady domů](nepravidelna-sit/shora.jpg)
![Detail stěn a střech](nepravidelna-sit/detail.jpg)

Příkazy se spouštějí ze složky projektu:

```
npx vite --config docs/nepravidelna-sit/ukazka/vite.config.js
npx vitest run --config docs/nepravidelna-sit/ukazka/vite.config.js --disable-console-intercept
node docs/nepravidelna-sit/ukazka/podil.mjs
```

1. Ukázka na http://127.0.0.1:5188/. Jinou síť dá třeba `?seminko=8&velikost=8`.
2. Měření sítě, vody a podrobnosti domů.
3. Podíl společného kódu.

| Soubor | Obsah |
|---|---|
| [sit.ts](../src/sit/sit.ts) | generátor sítě, použitelný jako základ |
| [demo.ts](nepravidelna-sit/ukazka/demo.ts) | ulice jako pásy buněk, sousedství přes hrany, ohyb modelů |
| [mereni.test.ts](nepravidelna-sit/ukazka/mereni.test.ts) | měření; mezi testy hry nepatří |
| [podil.mjs](nepravidelna-sit/ukazka/podil.mjs) | ruční zařazení souborů a součet řádků |

### Co ukázka potvrdila

- Na 80 buňkách žádný model neselhal.
- Řady domů na sebe navazují, protože sousední buňky sdílejí hranu a ohyb je podél ní stejný.
- Střechy, okna i hrázdění ohyb snesou.

### Co je na ní špatně

- Ohýbají se i komíny, květináče, vývěsní štíty a věžičky. Mají se jen posunout a natočit.
- Některé střechy se u nároží protínají.

### Co nezkouší

Domy přes víc buněk, svahy, hradby, mosty, nábřeží, stavění myší a ukládání.

## Volba sítě

| | Townscraper | Voronoi (3× vyhlazený) |
|---|---|---|
| Strany buňky | vždy 4 | 4 (3 %), 5 (27 %), 6 (43 %), 7 (23 %), 8 (4 %) |
| Kolik buněk se stýká v rohu | 3 (9 %), 4 (84 %), 5 (6–7 %), 6 (1 %) | téměř vždy 3 |
| Úhly v rozích (98 % případů) | 60–126° | neměřeno |
| Plocha (průměr 1, 98 % případů) | 0,6–1,5 | 0,5–1,8 |
| Nejkratší hrany | problém nejsou | 5 % hran je kratších než 0,09 buňky |
| Dnešní domy | stačí ohnout | napsat znovu |

- Ulice v čtyřúhelníkové síti vznikne přirozeně jako pás: vejde se jednou hranou a vyjde protější.
- Tvary s 3, 5 a 6 stranami vzniknou **kolem nepravidelných rohů**: náměstí, kašny, věže, nárožní domy.
- Voronoi se hodí na hranice čtvrtí, polí a pozemků.
- Čtvercová mapa je zvláštní případ téže sítě. To se hodí při testech: na čtvercové síti musí nová podoba dát totéž co stará.

## Rozbor současného enginu

### Společný kód

19 294 řádků bez komentářů a prázdných řádků. Zařazení je ruční odhad po celých souborech.

| Část | Řádky | Podíl |
|---|---|---|
| Beze změny: voda, stromy, počasí, pravidla, náhoda, většina modelů drobností, ikony | 4 266 | 22 % |
| Společné po úpravě: domy, střechy, řemesla, kostely, vybavení, hledání cest, ovládání | 9 203 | 48 % |
| Nové obdoby: hradby, mosty, nábřeží, cesty, tvarování terénu, zobrazení terénu a hladiny | 3 661 | 19 % |
| `src/sim/world.ts`: rozdělit, část půjde sdílet | 2 164 | 11 % |

Data v `public/data` lze převzít skoro celá, jen rozměry v dílcích je potřeba převést na metry.

### Kde kód předpokládá čtverce

| Místo | Předpoklad | Náhrada |
|---|---|---|
| `World.tile(x, y)`, `isLand`, `structureAt` | dílek je dvojice celých čísel | číslo buňky a dotazy na síť |
| `SIDES`, `DIRS`, `CORNERS` | 4 strany a 8 směrů | hrany buňky a buňky kolem rohu |
| `Seg.d`, `(d + 2) % 4` | protější strana | v čtyřúhelníku platí dál, uvnitř buňky |
| `housePlan.ts`, `houses.ts` | dům je obdélník dílků | úsek pásu, později pravidelný kousek sítě |
| `structureModels.ts` (`REACH = 3`) | vzhled závisí na okolí 7 × 7 | okolí podle počtu kroků přes hrany |
| `World.ground` | dílek pod bodem dá zaokrouhlení | vyhledání buňky a obrácený ohyb |
| `refreshTileBed`, `SUB = 5` | 5 × 5 buněk vody v dílku | vykreslit obrys buňky do mřížky vody |
| `cuts`, `slants`, `bevels` | řezy terénu pod šikmou hradbou | odpadnou, hradba vede v libovolném úhlu |
| `path.ts` | odhad vzdálenosti z x, y | vzdálenost středů buněk |
| `save`, `toMap` | řádky znaků po dílcích | síť a hodnoty po buňkách a rozích |

Úplně pravidelné okolí má jen asi 40 % buněk. Pravidla, která se ptají na úhlopříčné sousedy nebo na okolí 3 × 3, proto nejde jen přeznačit.

### Voda

- `src/sim/water.ts` o dílcích neví, pracuje jen se dnem a hloubkou. Může zůstat beze změny.
- Zkouška: uzavřená hradba se 7, 11 a 24 stranami v libovolných úhlech, výška vody 1, 20 s. Neuteklo nic (zbylo 100,00 %).
- Jednoduchý výpočet přímo na nepravidelných buňkách byl ve dvou měřeních 1,6× a 1,8× pomalejší než dnešní bez uspávání a uspávání klidné vody by se muselo napsat znovu.
- Zbývá vyřešit: hladina se kreslí po čtvercových buňkách, u šikmého břehu ji musí zakrýt terén nebo se oříznout.

### Podrobnost domů

| Dům na jednom dílku | Trojúhelníků (medián) |
|---|---|
| vesnický, přízemní | 314 |
| městský, 2 patra | 578 |
| městský kamenný, 3 patra | 1 884 |
| pouštní, 3 patra | 1 721 |
| hradní, 3 patra | 1 290 |

Stavby na mapě Plzně mají 725 869 trojúhelníků. Buňky o poloviční hraně by na stejné ploše znamenaly až čtyřnásobek.

Pravidla proti přeplácanosti:

- počet oken a dveří podle skutečné délky stěny v metrech, ne podle dílku,
- nejmenší šířka stěny pro každý prvek (dveře, okno, arkýř, balkon, vývěsní štít, věžička); hodnoty do JSON,
- limit výrazných prvků na dům i na úsek ulice,
- úzká stěna dostane jedno okno nebo žádné,
- zjednodušené modely do dálky.

## Návrh stavby

```
src/sit/     síť: buňky, hrany, rohy, pásy, vyhledání buňky pod bodem
src/sim/     společná pravidla; na okolí se ptají přes rozhraní, ne přes x, y
src/render/  společné modely v místních souřadnicích buňky, ohyb je až poslední krok
```

Rozhraní, přes které se bude společný kód ptát (návrh, ne hotový kód):

```ts
interface Sit {
  readonly cells: number;
  corners(cell: number): number[];               // rohy po obvodu
  across(cell: number, side: number): number;    // soused přes hranu, −1 na okraji
  around(corner: number): number[];              // buňky kolem rohu, 3 až 6
  length(cell: number, side: number): number;    // délka hrany v metrech
  at(x: number, y: number): number;              // buňka pod bodem
  bend(cell: number, u: number, v: number): [number, number];
}
```

Čtvercová mapa toto rozhraní splní také. Současná podoba tak používá stejný společný kód.

## Postup

Kroky na sebe navazují. Po každém má být co ukázat a současná hra musí fungovat beze změny.

### 1. Samostatný prototyp
- [ ] vlastní stránka a složka, nic ze současného enginu se nemění
- [ ] síť ze `sit.ts`, výšky v rozích, vyhledání buňky pod myší
- [ ] kreslení ulice a stavění domů myší
- [ ] pevné prvky (komíny, květináče, štíty, věžičky) jen posunout a natočit
- [ ] opravit protínání střech na nárožích

**Hotovo, když:** jde myší postavit křivou ulici s domy a vypadá dobře i zblízka. Teprve pak má smysl pokračovat.

### 2. Oddělení společného kódu
- [ ] uložit otisky modelů a stavu všech map před úpravou
- [ ] zavést rozhraní sítě a čtvercovou síť, která ho splňuje
- [ ] převést domy, řemesla a vybavení, po jednom souboru
- [ ] rozdělit `world.ts` na společnou část a část závislou na mřížce

**Hotovo, když:** všechny testy projdou a otisky modelů i uložených her jsou stejné jako předtím. Tady je největší riziko pro současnou hru.

### 3. Simulace a ukládání
- [ ] obrys buňky do mřížky vody (dno, půda, stavby)
- [ ] hladina u šikmého břehu
- [ ] hledání cest po buňkách a chůze jednotek
- [ ] nový formát mapy a uložené hry s vlastním označením; staré soubory otevírá dál původní podoba

**Hotovo, když:** bilance vody sedí, stejný začátek dá vždy stejný výsledek a uložená hra se načte beze změny.

### 4. Hradby, brány, mosty, nábřeží
- [ ] hradba po hranách nebo středem buněk v libovolném úhlu (rozhodnout)
- [ ] věže na lomech, brány, ochozy a schody
- [ ] cesty, dlažba a mozaiky v ohnutých buňkách
- [ ] nábřeží, mosty, příkopy a terasy

**Hotovo, když:** uzavřená hradba nepropustí vodu a jednotka projde branou i po ochozu.

### 5. Složitější domy a tvary
- [ ] domy přes víc buněk podél pásu
- [ ] nárožní domy a věže s 3, 5 a 6 stranami kolem nepravidelných rohů
- [ ] náměstí a dvory
- [ ] pravidla podrobnosti a zjednodušené modely do dálky
- [ ] kostely, hrady a řemesla

**Hotovo, když:** velké město běží plynule a malé domy nejsou přeplácané.

## Rozhodnout před začátkem

- [ ] Velikost buňky: dnešní 4 m, nebo menší? Doporučení: začít na 4 m, protože modely a rozměry na to sedí.
- [ ] Síť pevná pro mapu, nebo ji hráč smí upravovat? Doporučení: pevná, daná semínkem mapy.
- [ ] Bude druhá podoba volbou při zakládání mapy, nebo samostatnou stránkou? Doporučení: nejdřív samostatná stránka.
- [ ] Převádět staré mapy? Doporučení: ne.

## Související

V čtvercové podobě zůstává otevřená menší možnost: domy otočené o 45° podél šikmých ulic a hradeb. Nepravidelná síť by ji nahradila, takže nemá smysl dělat obojí najednou.
