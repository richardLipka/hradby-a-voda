# Hradby a voda

Strategická hra v reálném čase viděná shora: 3D terén, hradby, těžba a voda, která se chová jako voda.
Běží v prohlížeči: **[zahrát si](https://richardlipka.github.io/hradby-a-voda/)**.

## Spuštění

```powershell
npm install
npm run dev
```

| Příkaz | Co dělá |
|---|---|
| `npm run dev` | spustí hru pro vývoj, změny se projeví hned |
| `npm test` | testy simulace a vody |
| `npm run build` | hotová hra do složky `dist/`, stačí nahrát na web |
| `npm run maps` | znovu vygeneruje zkušební mapy |

Po každém pushi do větve `main` se hra sama sestaví a zveřejní na GitHub Pages (`.github/workflows/pages.yml`).

Ovládání je ve hře pod tlačítkem **?**. Změny vrací Ctrl + Z a opakuje Ctrl + Y. Klávesa **V** přepne do procházky po mapě z pohledu očí. Úvodní stránka nabízí klasickou mapu (`hra.html`), editor křivostí a terénu (`sit.html`) na tvary sítí, kopce, jezera a řeky a město na křivé síti (`mesto.html`), kde se na hotové mapě staví domy, ulice, hradby, věže a brány a dá se dál upravovat terén i voda. Tlačítko **Nová mapa** na všech třech stránkách založí prázdnou mapu zvolené velikosti nebo náhodnou krajinu (ostrov, údolí s řekou, laguna, sopka a další) i s rostlinami podle výšky. Klasickou hru na ohnuté mapě (`hra.html?krivost=1`) otevírá odkaz v editoru. Konkrétní mapu otevře adresa `hra.html?mapa=hraz`, starší `?mapa=hraz` funguje dál.

## Co jde měnit bez programování

Soubory v `public/data/`: `houses.json` (zástavby a materiály domů: počet podlaží, nosnost, výška, střecha, cena), `walls.json` (druhy hradeb: vzhled, šířky, výšky, věže, pevnost, průtok propustkem a vodní bránou, cena; jde stáhnout z editoru ve hře), `bridges.json` (mosty přes údolí: materiál, šířka, největší výška, cena mostu i mostní věže, jaké domy smí stát na jeho kraji), `buildings.json` (dům, padací most, lávka na vodních vratech a odolnost proti vodě), `trees.json` (stromy, křoviny a rákosiny: tvar koruny, barvy listí v každém období, květy, plody, dřevo),
`clutter.json` (vybavení a plodiny: skupina, štítky, kraj, kam patří, vzhled polí v obdobích), `roads.json` (cesty a dlažba náměstí: vzhled, šířka, barva), `soils.json` (povrchy: vsakování, úrodnost, tvrdost; jde stáhnout z editoru ve hře), `weather.json` (déšť, výpar podle teploty, roční období, východ a západ slunce, délka dne, sníh), `fire.json` (požár: jak rychle se šíří, jak moc hoří který materiál, střecha, plodina, rostlina a věc, síla větru, jiskry, hašení deštěm), `combat.json` (strany a jejich vlajky, léčení, zranění), `resources.json`, `water.json` a mapy v `maps/`. Po uložení stačí obnovit stránku; chybu hra popíše česky. Druhy postav mají každý svou složku v `src/units/` (vlastnosti, chování, vzhled); jak přidat další, popisuje [docs/jednotky.md](docs/jednotky.md), kapitola 14. Ladit je jde i v editoru ve hře, kapitola 16.

Návrh a zdůvodnění: [docs/navrh.md](docs/navrh.md). Jednotky, oddíly, střelba a dobývání: [docs/jednotky.md](docs/jednotky.md). Co jednotkám ještě chybí: [docs/rozbor-jednotek.md](docs/rozbor-jednotek.md). Kdy ze kterého domu vznikne jaké řemeslo: [docs/remesla.md](docs/remesla.md). Rozbor druhé podoby nad nepravidelnou sítí: [docs/todo-nepravidelna-sit.md](docs/todo-nepravidelna-sit.md). Šíření požáru a jak ho ladit: [docs/pozar.md](docs/pozar.md). Editor křivých map a město na nich: [docs/editor-mrizek.md](docs/editor-mrizek.md).

## Autor a licence

[Richard Lipka](https://home.zcu.cz/~lipka/), licence [MIT](LICENSE).
