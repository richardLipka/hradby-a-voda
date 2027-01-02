# Šíření požáru: charakteristiky a ladění

Všechna čísla jsou v [`public/data/fire.json`](../public/data/fire.json) a platí pro klasickou hru i město na křivé síti. Po uložení souboru stačí obnovit stránku; chybu hra popíše česky. Pravidla jsou v `src/sim/fire.ts` (šíření) a `src/sim/fuel.ts` (co hoří a co zbude).

## Jak to funguje

Každá buňka má čtyři vrstvy: **zem** (`ground`), **stromy** (`trees`), **stavbu** (`building`: vnitřek domu, dřevěná hradba, ochoz, most) a **střechu** (`roof`). Třikrát za sekundu herního času se stane tohle:

1. Hořící vrstva pošle žár ostatním vrstvám své buňky a sousedním buňkám:
   `žár za sekundu = heat × plamen × spread × pass × ignite × sucho × vítr a svah ÷ vzdálenost`
2. Kde se nastřádá žár 1, tam vrstva vzplane. Zároveň každou sekundu `cooling` žáru ubude. **Když přítok nepřesáhne `cooling`, oheň se dál nedostane**, ať hoří jakkoli dlouho.
3. Vrstva hoří `burn` sekund (± 20 %), pak shoří a zbude z ní to, co je v tabulce Následky.

Proto malá změna `ignite`, `heat` nebo `cooling` kolem té hranice udělá velký rozdíl: oheň se buď žene, nebo sám zhasne.

## Palivo

Každý druh má čtyři čísla:

| Klíč | Význam | Když ho zvýšíš |
| --- | --- | --- |
| `burn` | jak dlouho hoří, v sekundách | déle ohrožuje sousedy, pomaleji mizí |
| `ignite` | jak snadno chytne | chytne dřív a od slabšího ohně |
| `heat` | kolik žáru vydává | snáz zapálí okolí |
| `embers` | kolik od něj létá jisker | častěji přeskočí cestu nebo řeku |

Skupiny ve `fire.json`:

- **Tráva** `grass.fuel`; `grass.soils` říká, na kterém povrchu roste.
- **Obilí** `crops`: `ripe` zralé, `grown` zelené, `stubble` strniště.
- **Rostliny** `plants`: listnáče, jehličnany, keře, rákos, palmy, kaktusy. Číslo `ignite` platí pro živé.
- **Suché stromy** `deadPlant`: `ignite` je nejmenší hodnota, ostatní tři čísla násobí hodnoty živého stromu. Mají hořet nejlépe ze všeho.
- **Střechy** `roofs`: došky `straw`, šindel `shingle`, tašky `tiles` a ploché `flat`. Kterou krytinu dům má, určuje on sám nebo hráč (`roofings` v `houses.json`); pouštní zástavba má v `styles` vždy plochou.
- **Domy** `materials`: zdi, tedy jak snadno dům chytne *zvenčí*. `interior`: stropy a nábytek; jeho `ignite` platí, když hoří *vlastní střecha*.
- **Dřevěné stavby** `timber`, **vybavení** `clutter` a výjimky `clutterKinds`, **ploty** `fence`, **trosky** `ruin`. Co je v `noFuel` nebo je z kamene, nehoří.

## Vlhkost trávy

Platí pro trávu a obilí, ne pro seno, ploty a prkna. Vlhkost je od 0 do 1:

`vlhkost = vlastní + soil × nasáklost půdy + shore (voda hned vedle) − warmth × (teplota − 20) ± patchy`

Hořlavost klesá rovnoměrně a při `limit` skončí na nule.

| Klíč v `moisture` | Hodnota | Co znamená |
| --- | --- | --- |
| `limit` | 0,7 | od téhle vlhkosti tráva nechytne |
| `grass` | jaro 0,6 · léto 0,35 · podzim 0,45 · zima 0,6 | vlastní vlhkost trávy při 20 °C |
| `crops` | zralé 0,08 · zelené 0,55 · strniště 0,12 | vlastní vlhkost obilí |
| `soil` | 0,6 | přidá úplně nasáklá půda (jen když je zapnuté vsakování) |
| `shore` | 0,25 | přidá voda v sousední buňce |
| `warmth` | 0,013 | ubere každý stupeň nad 20 °C, pod 20 °C přidá |
| `patchy` | 0,12 | jak moc se liší místa na louce; čelo ohně je pak nerovné |

Současnou vlhkost trávy ukazuje nástroj Oheň v části Tipy a pravidla.

## Domy a střechy

- **Zvenčí** zapálí kamenný nebo cihlový dům jen silný oheň hned vedle. Hořící tráva nestačí.
- **Střecha** chytne nejspíš od střechy vedle (`pass.roof.roof`). Od toho, co hoří nad ní, chytá `above`krát snáz. Co je výš, než kam sahají plameny, chytá hůř.
- **Krytina** rozhoduje nejvíc: došky chytnou nejsnáz a sypou nejvíc jisker, šindel je uprostřed, tašky vydrží nejdéle.
- **Vnitřek** chytne od vlastní střechy podle `interior.ignite`.
- Když střecha dohoří, propadne se. Celý dům se změní na ruinu a ta ještě doutná (`ruin`). Kamenný a cihlový přijde jen o střechu, hrázděnému a smíšenému se poboří zdi, celý dřevěný shoří do základů.

`pass` říká, jak dobře žár přechází z vrstvy (řádek) do vrstvy (sloupec):

| z / do | zem | stromy | stavba | střecha |
| --- | --- | --- | --- | --- |
| zem | 1 | 0,3 | 0,55 | 0,4 |
| stromy | 0,9 | 1 | 0,5 | 0,9 |
| stavba | 0,75 | 0,7 | 1 | 1 |
| střecha | 0,6 | 0,8 | 0,8 | 1,3 |

## Vítr, jiskry, déšť

| Klíč | Hodnota | Co znamená |
| --- | --- | --- |
| `spread` | 0,22 | celková rychlost; mění všechno najednou |
| `cooling` | zem 0,02 · ostatní 0,07 | jak silný oheň je potřeba, aby se šířil |
| `sameCell` | 1,6 | kolikrát snáz se oheň šíří uvnitř buňky |
| `wind` | 2 | ve vichřici je žár po větru 1 + 2 = 3krát silnější, proti větru 3krát slabší |
| `embers.chance` | 0,04 | jak často létají jiskry; bez větru nelétají vůbec |
| `embers.reach` | 7 | kam nejdál ve vichřici doletí: 1,2 + 7 dílků |
| `embers.heat` | 0,95 | kolik žáru jiskra nese |
| `wetting` | 0,0012 | srážky, které všechno úplně promočí; déšť má 0,001, liják 0,003 |
| `soakSeconds`, `drySeconds` | 28, 90 | jak rychle krajina promokne a vyschne |
| `resist` | zem 0,45 · stromy 0,55 · střecha 0,65 · stavba 0,75 | při jakém promočení vrstva zhasne |
| `regrowSeconds` | 300 | za jak dlouho zaroste spáleniště (v zimě neroste) |

Do kopce se oheň šíří rychleji, z kopce pomaleji. Voda na buňce ho uhasí hned.

## Kbelík vody

Jeden kbelík uhasí celou buňku se šancí `chance − spread · (hořlavost − usual) + damp · déšť`, nejméně `least` a nejvýš `most` (`bucket` ve `fire.json`). Hořlavost je `ignite` nejhořlavější věci, která v buňce zrovna hoří. Obyčejná tráva tak vychází na 50 %, sláma a suché dřevo hůř, kámen a déšť líp. Uhašená buňka `wet` sekund znovu nechytne. `wells` jsou věci, ze kterých se dá nabrat.

## Následky

| Co hořelo | Co zbude |
| --- | --- |
| tráva, obilí | spáleniště, které zaroste |
| živý i suchý strom | zuhelnatělý kmen: černý, bez větviček, podruhé nechytne |
| rákos | spálené strniště |
| dům | ruina, celý dům najednou; stupeň podle materiálu |
| seno, vůz a další vybavení | ohořelé trámy na stejném místě |
| plot | ohořelý plot |
| palisáda, dřevěná brána, dřevěný a padací most | ohořelé trámy, kde je suchá volná zem |
| dřevěná věž | trosky věže |
| kamenná věž | věž bez střechy |
| kamenná brána | otevřená brána bez vrat, případně bez střechy |
| kamenná zeď s ochozem | zeď bez ochozu |
| věci na molu, na vodě a na hradbě | nic |

## Naměřené hodnoty

Rovina, 1 dílek = 1 čtverec. Rychlost je postup čela po větru, když hoří celá řada; jedno zapálené místo se rozhořívá pomaleji.

| Dílků za minutu | Bezvětří | Vánek | Vítr | Vichřice |
| --- | --- | --- | --- | --- |
| Tráva, jaro, 15 °C | 0 | 0 | 0 | 0 |
| Tráva, jaro, 30 °C | 0,4 | 1,1 | 3,4 | 5,9 |
| Tráva, léto, 20 °C | 1,9 | 3,6 | 5,2 | 7,6 |
| Tráva, léto, 32 °C | 4,8 | 8,3 | 10,8 | 12,9 |
| Tráva, podzim, 12 °C | 0 | 0 | 0 | 0,5 |
| Tráva, podzim, 25 °C | 1,6 | 3,6 | 5,2 | 7,4 |
| Zralé obilí, 20 °C | 6,6 | 9,9 | 13,5 | 17,6 |

| Dvoupatrový dům chytne, když vedle něj za bezvětří hoří | střecha | vnitřek |
| --- | --- | --- |
| kamenný městský od kamenného hradního | 6 s | 13 s |
| cihlový městský od dřevěného | 6 s | 13 s |
| pouštní hliněný od pouštního | 13 s | 21 s |
| doškový od doškového | 3 s | 8 s |
| kamenný městský od trávy | nechytne | nechytne |
| dřevěný městský od trávy | 26 s | 20 s |

| Strom chytne | od trávy vedle | od hořícího suchého dubu vedle |
| --- | --- | --- |
| suchý dub | 9 s | 2 s |
| smrk | nechytne | 6 s |
| živý dub | nechytne | 20 s |

Soused v tabulkách hoří od začátku celý, tedy vnitřek i střecha.

## Co změnit, když…

| Chci | Uprav |
| --- | --- |
| pomalejší trávu | sniž `grass.fuel.ignite` (0,45) o desetinu až pětinu |
| aby tráva častěji sama zhasla | zvyš `moisture.grass` nebo `cooling.ground` |
| větší rozdíl mezi horkem a chladem | zvyš `moisture.warmth` |
| pomalejší obilí | sniž `crops.ripe.ignite` |
| méně požárů od šindele a došků | sniž `roofs.shingle.ignite` a `roofs.straw.ignite` |
| odolnější kamenné město | sniž `roofs.tiles.ignite` nebo `pass.roof.roof` |
| aby oheň snáz přeskočil ulici | zvyš `embers.chance` nebo `roofs.tiles.embers` |
| aby lesy hořely míň | sniž `plants.conifer.ignite` a `pass.trees.trees` |
| delší požáry domů | zvyš `burn` u `roofs`, `interior` a `ruin` |
| účinnější kbelíky | zvyš `bucket.chance` nebo `bucket.wet` |
| účinnější déšť | sniž `resist` nebo `soakSeconds` |
| všechno pomalejší | sniž `spread`, ale jen po malých krocích, slabší ohně by zhasly |

Po změně se tabulky přeměří takhle (PowerShell):

```powershell
$env:MERENI=1; npx vitest run fireMereni; Remove-Item Env:MERENI
```

Že se nic nerozbilo, ověří `npx vitest run fire`. Testy hlídají i samotné chování, například že kamenný dům od trávy nechytne; při větší změně hodnot může být potřeba upravit je taky.
