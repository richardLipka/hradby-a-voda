# Pravidla řemesel

Každé řemeslo patří k jiné stavbě: rozhoduje materiál podlaží, jejich počet, velikost domu a okolí. Stejný přehled je ve hře u nástroje Dům
pod tlačítkem **Přehled řemesel**. Pravidla jsou v `public/data/houses.json` v oddílu `crafts` a jdou tam měnit.

- Řemesla se zkoušejí shora dolů a platí první, kterému dům vyhoví. Hráč smí řemeslo vybrat i ručně, nebo ho zakázat volbou *Žádné*.
- Materiál podlaží musí sedět na všech čtvercích domu, počet podlaží se měří v nejvyšším místě.
- „U cesty“ znamená, že se domu dotýká stranou cesta nebo dlažba. „U vody“ znamená vodu podél celé zdi; moře se nepočítá.
- Pravidla platí stejně pro evropskou i pouštní zástavbu.

## Vesnice

Stejné řemeslo se samo neopakuje blíž než 10 čtverců od sebe. Netýká se to mlýnů, stodol a koželuha.

| Řemeslo | Kdy vznikne samo | Jak se pozná |
|---|---|---|
| Vodní mlýn | aspoň 3 čtverce, zeď u proudící vody | kolo na zdi u vody a náhon, který vede proti proudu k vyšší vodě; v poušti velká noria se džbánky |
| Větrný mlýn | aspoň 3 čtverce, dva čtverce kolem volné, jediný čtverec o podlaží vyšší a pod ním kamenné přízemí (v poušti jakékoli zděné) | věž s otočnou čepicí a lopatkami; v poušti svislé rákosové lopatky mezi zdmi |
| Koželuh | 2 podlaží, patro: dřevo, 1 až 2 čtverce, zeď u vody | patro je otevřená sušárna s kůžemi za laťkami, ve vodě stojí lávka s káděmi |
| Stodola | přízemní, přízemí: dřevo, aspoň 3 čtverce | velká vrata proti sobě, prkenné stěny s kříži, žádná okna ani komín |
| Kolář | přízemní, přízemí: dřevo, 2 čtverce, u cesty | vrata pro vůz a u zdi loukoťová kola |
| Kovárna | přízemní, přízemí: kámen, aspoň 2 čtverce, u cesty | přístřešek s výhní, vysoký kamenný komín a kovadlina |
| Hrnčířská dílna | přízemní, přízemí: cihly, aspoň 2 čtverce, u cesty | kupolová pec a police s hrnci |
| Bednář | 2 podlaží, přízemí: kámen, patro: dřevo, aspoň 2 čtverce, u cesty | přístřešek se sudy a obručemi, vrata do kamenného sklepa |
| Barvíř | 2 podlaží, přízemí: cihly, patro: hrázděné zdivo nebo dřevo nebo vepřovice, aspoň 2 čtverce, u cesty | z patra visí na bidlech dlouhé barevné látky, dole stojí kádě |

## Město

Štít si pověsí jen část domů, které pravidlu vyhoví (`signs` u zástavby: město 50 %, pouštní město 35 %). Stejný se neopakuje blíž než 6 čtverců,
kromě rybáře.

| Řemeslo | Kdy vznikne samo | Jak se pozná |
|---|---|---|
| Rybář | 1 až 2 čtverce, zeď u vody | síť na zdi a stojan se sušenými rybami |
| Kovář | přízemí: kámen nebo cihly nebo vepřovice, nejvýš 4 čtverce od brány | výheň, kovadlina a podkovy na zdi |
| Hostinec | aspoň 2 podlaží, aspoň 4 čtverce, u cesty | stůl s lavicemi, sud a lucerna před domem |
| Lékárník | aspoň 3 podlaží, přízemí: kámen nebo cihly nebo vepřovice, patro: kámen nebo cihly, 1 až 3 čtverce, u cesty | výklad s barevnými lahvemi, bylinky v květináčích |
| Krejčí | aspoň 3 podlaží, patro: hrázděné zdivo nebo dřevo nebo vepřovice, 1 až 3 čtverce, u cesty | štůčky látek na pultu a šaty na panně |
| Vinař | 2 podlaží, přízemí: kámen, 3 čtverce, u cesty | réva popnutá po zdi a ležící sudy |
| Zámečník | 2 podlaží, přízemí: kámen, 1 až 2 čtverce, u cesty | kované mříže opřené o zeď a ponk se svěrákem |
| Pekař | 2 podlaží, přízemí: cihly nebo vepřovice, 1 až 3 čtverce, u cesty | pec vyklenutá ze zdi, bochníky na polici a silný komín |
| Švec | 1 až 2 podlaží, přízemí: hrázděné zdivo, 1 až 3 čtverce, u cesty | verpánek, boty na polici a zavěšené kůže |
| Lazebník | přízemní, přízemí: kámen nebo cihly nebo vepřovice, aspoň 1 čtverec, u cesty | měděná káď s horkou vodou, dříví a silný komín |

## Zápis v datech

```json
"pekar": { "name": "Pekař", "rank": "town", "when": { "ground": ["cihla", "hlina"], "floors": [2, 2], "tiles": [1, 3], "near": "cesta" }, "look": "…" }
```

| Klíč | Význam |
|---|---|
| `rank` | `village` nebo `town` |
| `when.ground`, `when.upper` | povolené materiály přízemí a všech vyšších podlaží |
| `when.floors`, `when.tiles` | nejméně a nejvíc podlaží a čtverců |
| `when.near` | `cesta`, `voda`, `proud` (tekoucí voda), `brana` (městská brána), `volno` (stojí sám a má věž) |
| `look` | popis vzhledu; samotný vzhled je v `src/render/craftModels.ts` |

Pravidlo změněné v datech se projeví ve hře i v jejím přehledu. Tabulky v tomhle souboru hlídá test, který upozorní, když se s daty rozejdou.
