# Návrh: pravoúhlá i křivá síť ze čtyřúhelníků

**Stav:** návrh s vyzkoušeným prototypem, ve hře zatím nic z toho není. Navazuje na [rozbor nepravidelné sítě](todo-nepravidelna-sit.md). Vyzkoušet jde v [editoru mřížek](editor-mrizek.md).

**Zadání:** síť pravoúhlá i nepravoúhlá, buňky vždy čtyřúhelníky, křivost z velkých pěti-, šesti- a sedmiúhelníků, čtyři různé algoritmy.

## Jak to funguje

1. Mapu pokryjí **velké buňky** s 5, 6 nebo 7 stranami.
2. Každá se rozdělí na tolik dílů, kolik má stran. Díl je čtyřúhelník mezi rohem, půlkami dvou hran a středem.
3. Díl se rozdělí na k × k malých buněk. To jsou dílky, na kterých se staví.
4. Vyhlazení přitáhne každou malou buňku co nejblíž čtverci.

| Velká buňka | Ve středu se potká | Co dělá se sítí |
|---|---|---|
| šestiúhelník | 6 čtyřúhelníků | v průměru nic, síť pokračuje rovně |
| pětiúhelník | 5 | jeden díl chybí, řady se k sobě sbíhají |
| sedmiúhelník | 7 | jeden díl přebývá, řady se rozbíhají |

Pětiúhelník a sedmiúhelník vedle sebe se navzájem vyrovnají a ulice mezi nimi se ohne. Kde není ani jeden, zůstává klid.
Středy velkých buněk jsou přirozená místa pro náměstí, kašnu nebo věž; v jejich rozích se potkávají tři čtyřúhelníky.

**Pravoúhlá síť** je tatáž datová struktura, jen velká buňka je čtverec. Zbytek hry se na ni ptá stejně a dnešní mapy na ní vyjdou beze změny.

**Číslo k** určuje, jak hustá je křivost:

| k | Buněk ve velké buňce | Buněk s úplně pravidelným okolím | Zatočení ulice na jednu buňku | K čemu |
|---|---|---|---|---|
| 1 | 5–7 | 2 % | 29° | spleť uliček, pro větší domy nevhodné |
| 2 | 20–28 | 55 % | 14° | středověké město |
| 3 | 45–63 | 82 % | 8° | mírné oblouky, dvory a větší domy |

## Čtyři algoritmy

Liší se jen tím, kam dají středy velkých buněk a které spolu sousedí. Dělení a vyhlazení mají společné. Oranžová je pětiúhelník, modrá sedmiúhelník.

### 1. Volné vyhlazení
Náhodné středy se několikrát posunou do těžiště své oblasti (Lloydovo vyhlazení). Buňku mimo 5–7 stran opraví prohození sousedství.

![Volné vyhlazení](nepravidelna-sit/krivost-volne.svg)

- Křivost je všude, bez pravidelnosti. Nejpřirozenější staré město.
- Ovládání: semínko a počet vyhlazení (víc = klidnější).

### 2. Poruchy v plástvi
Základ je pravidelná plástev šestiúhelníků. Na vybraných místech se prohodí sousedství dvou buněk a vznikne čtveřice 5-7-5-7.

![Poruchy v plástvi](nepravidelna-sit/krivost-poruchy.svg)

- Křivost je jen tam, kde má být, a hráč ji může přidat kliknutím.
- Ovládání: počet a místa poruch. Nejrovnoměrnější buňky ze všech čtyř.

### 3. Proměnná hustota
Hráč nebo mapa určí, kde mají být buňky malé a kde velké. Pěti- a sedmiúhelníky vzniknou samy tam, kde se velikost mění.

![Proměnná hustota](nepravidelna-sit/krivost-hustota.svg)

- Těsný střed města, volný okraj, velká pole.
- Dílky mají různou velikost v metrech (plochy tu vyšly 0,45–3,9). Domy by se musely řídit skutečnou délkou stěny, ne počtem dílků.

### 4. Podle ulic a hradeb
Hráč nakreslí čáru. Středy velkých buněk se postaví po dvojicích proti sobě, takže hrany sítě leží přesně na ní.

![Podle ulic a hradeb](nepravidelna-sit/krivost-cary.svg)

- Pro hru nejužitečnější: řeka, hradba i hlavní ulice vedou, kudy chceš, a domy k nim přiléhají bez mezer.
- Nejméně hotový: asi 1 % buněk (19 z 1 604) vyšlo vydutých a u velkého k někdy zbude buňka mimo 5–7 stran.
- Čára musí být od okraje a od jiné čáry aspoň na jednu velkou buňku. Křížení čar prototyp neumí.

## Srovnání

Mapa 48 × 36, k = 2, jedno semínko. Průměrná plocha buňky má být 1.

| | Pravoúhlá | 1 Volné | 2 Poruchy | 3 Hustota | 4 Čáry |
|---|---|---|---|---|---|
| Podíl 5 / 6 / 7 stran | – | 23 / 56 / 21 % | 14 / 71 / 14 % | 13 / 80 / 7 % | 28 / 47 / 26 % |
| Úhly (98 % rohů) | 90° | 54–124° | 57–123° | 55–124° | 41–148° |
| Plocha (98 % buněk) | 1 | 0,55–2,00 | 0,62–1,95 | 0,45–3,88 | 0,30–2,19 |
| Vyduté buňky | 0 | 0 | 0 | 0 | 19 |
| Výpočet | 1 ms | 0,4 s | 0,3 s | 0,4 s | 0,7 s |

Počet stran se nehlídá u velkých buněk na okraji mapy: ty okraj uřízne, aby byl rovný.
Ověřeno na 9 semínkách a k = 1 až 3: žádné škvíry ani překryvy, stejné semínko dá vždy stejnou síť.

Dnešní domy v síti z prvního algoritmu (k = 2), jen ohnuté do buněk:

![Domy v křivé síti](nepravidelna-sit/krivost-ulice.jpg)

## Doporučení

- Základ mapy udělat **algoritmem 2** a ulice, řeku a hradby přidat **algoritmem 4**. Klidná místa zůstanou skoro pravoúhlá a křivost bude mít důvod.
- Algoritmus 1 nabídnout jako „staré město“. Algoritmus 3 nechat na později, protože mění velikost dílku.
- Začít s k = 2, u map s velkými stavbami k = 3.
- Druh sítě volit při zakládání mapy a pak ho neměnit. Do souboru mapy uložit druh, semínko, k a čáry; síť se z nich dopočítá.

## Další kroky

- [ ] algoritmus 4: vyduté buňky, křížení čar, buňky mimo 5–7 stran
- [ ] kreslení čar myší a náhled sítě při zakládání mapy
- [ ] přechod mezi pravoúhlou a křivou částí na jedné mapě
- [ ] potom krok 1 z [rozboru](todo-nepravidelna-sit.md): samostatný prototyp se stavěním myší

## Spuštění

```
npx vite --config docs/nepravidelna-sit/ukazka/vite.config.js
npx vitest run --config docs/nepravidelna-sit/ukazka/vite.config.js --disable-console-intercept krivosti.test
```

1. Domy ve 3D na `http://127.0.0.1:5188/?algoritmus=volne&k=2&seminko=3`. Druhy: `volne`, `poruchy`, `hustota`, `cary`, `pravouhla`.
2. Měření a nové obrázky. Kód je v [krivosti.ts](../src/sit/krivosti.ts).
