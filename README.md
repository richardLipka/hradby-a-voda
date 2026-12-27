# Hradby a voda

Strategická hra v reálném čase viděná shora: 3D terén, hradby, těžba a voda, která se chová jako voda.
Běží v prohlížeči.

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

Ovládání je ve hře pod tlačítkem **?**. Klávesa **V** přepne do procházky po mapě z pohledu očí. Konkrétní mapu otevře adresa `?mapa=hraz`.

## Co jde měnit bez programování

Soubory v `public/data/`: `houses.json` (zástavby a materiály domů: počet podlaží, nosnost, výška, střecha, cena), `walls.json` (druhy hradeb: vzhled, šířky, výšky, věže, pevnost, průtok propustkem a vodní bránou, cena; jde stáhnout z editoru ve hře), `bridges.json` (mosty přes údolí: materiál, šířka, největší výška, cena mostu i mostní věže, jaké domy smí stát na jeho kraji), `buildings.json` (dům, padací most, lávka na vodních vratech a odolnost proti vodě), `trees.json` (stromy, křoviny a rákosiny: tvar koruny, barvy listí v každém období, květy, plody, dřevo),
`clutter.json` (vybavení a plodiny: skupina, štítky, kraj, kam patří, vzhled polí v obdobích), `roads.json` (cesty a dlažba náměstí: vzhled, šířka, barva), `soils.json` (povrchy: vsakování, úrodnost, tvrdost; jde stáhnout z editoru ve hře), `weather.json` (déšť, výpar podle teploty, roční období, východ a západ slunce, délka dne, sníh), `units.json`, `resources.json`, `water.json` a mapy v `maps/`. Po uložení stačí obnovit stránku; chybu hra popíše česky.

Návrh a zdůvodnění: [docs/navrh.md](docs/navrh.md). Kdy ze kterého domu vznikne jaké řemeslo: [docs/remesla.md](docs/remesla.md).

## Autor a licence

[Richard Lipka](https://home.zcu.cz/~lipka/), licence [MIT](LICENSE).
