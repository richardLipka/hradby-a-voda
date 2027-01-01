# Co jednotkám chybí

Rozbor z 1. 1. 2027 podle kódu v `src/sim/army` a `src/units` a podle bitev odehraných na ukázkových mapách. Nic z toho není hotové. Náročnost: S = malá úprava, M = samostatná etapa, L = několik etap.

## Nejdůležitější

1. **Nikdo neumí hrát za soupeře.** Vojáci sami zaútočí na blízkého, střílejí a brání se, ale žádná strana sama nepostupuje, neobchází ani neobléhá. Bitvu dnes rozehraje jen hráč za obě strany. (L, dá se začít jednoduchým „útoč na nejbližší pluk“, S)
2. **Bitva nemá cíl ani konec.** Chybí vítězství, prohra a mise. Sčítání úrody pro misi „zachraň polovinu“ už je, chybí, co by ho vyhodnotilo. (M)
3. **Vojáci nemají morálku.** Bojují do posledního, takže bitvy končí vyhlazením: ve zkoušce na mapě Pěší proti pěším zbylo ze 138 vojáků 5 až 20. Útěk po velkých ztrátách, obklíčení nebo smrti velitele by bitvy zkrátil a dal smysl křídlům a zálohám. (M)
4. **Chybí útočný přesun.** Jdou jen přesun a útok na jednoho určeného soupeře. „Jdi tam a cestou bojuj“ je nejčastější rozkaz strategických her. (S)

## Příkazy

| Chybí | K čemu | Náročnost |
|---|---|---|
| Útočný přesun | viz výše | S |
| Řada rozkazů (Shift a klik) | obejít křídlo, doplout a hned vyložit | M |
| Hlídka mezi body | hradby, tábor, břeh | S, po řadě rozkazů |
| Doprovod a stráž | pluk jde s trebuchetem nebo s kogou a brání je | M |
| Útok na loď | dnes se dá jen připlout blízko a nechat posádku střílet | S |
| Zahákovat a obsadit loď | šermíři přeskočí na cizí palubu a loď změní stranu | M |
| Převzít opuštěný stroj nebo loď | kořist místo ničení | S |
| Přednost cílů střelců | nejdřív jízda, stroje, střelci nebo nejbližší | S |
| Zapálit dům zblízka | pochodeň; dnes zapalují jen střely | S |
| Opravit stroj, loď, hradbu | poškození je dnes trvalé, hradbu opraví jen hráč stavěním | M |
| Zákopy a zátarasy | dělník postaví kůly proti jízdě | M |
| Sesednout z koně | jezdec na hradbách a v domě | M |

## Vlastnosti

| Chybí | Proč na tom záleží | Náročnost |
|---|---|---|
| Morálka | viz výše | M |
| Únava | běh a úprk nic nestojí, těžká jízda může útočit pořád | S |
| Zásoba šípů | střelci střílejí bez konce; doplňovat by se mohli v táboře nebo u vozu | M |
| Boj zezadu a z boku | natočení zblízka počítají jen šermíři a kopiníci; ostatním je jedno, odkud rána přijde | S |
| Převýšení v boji zblízka | výška zatím prodlužuje jen dostřel | S |
| Viditelnost | každý vidí celou mapu, nejde se schovat v lese ani překvapit v noci | L |
| Vliv deště na střelbu | déšť dnes zpomalí chůzi a hasí, lukům a zápalným šípům nevadí | S |
| Cena a doba výcviku | vojsko se jen rozmístí, platí se až povýšení | M |
| Neutrální a spojenecké strany | každá jiná strana je nepřítel | S |

**Úrovně přidávají málo.** Mistrovský šermíř má proti nováčkovi jen o čtvrtinu víc životů a o třetinu větší útok. Na mapě Hrstka veteránů proto 24 mistrů při čelním střetu prohraje s 80 nováčky za 20 sekund a zbude jich 54. Dá se to změnit v editoru vlastností bez programování.

## Chování

- **Požár nezraňuje lidi.** Kdo stojí v hořícím domě nebo poli, nic necítí a neuteče. Hořící stroj nebo loď lidem životy bere, město ne. (S)
- **Léčí se jen v domech.** Stany, které teď mají vybavení, by mohly léčit také, třeba pomaleji. (S)
- **Dělníci před vojáky neutečou** a neschovají se za hradby. (S)
- **Loď sama neuhne** jiné lodi ani před zápalnými šípy neodpluje. Plachty nezávisí na větru. (M)
- **Loď nemá vlastní zbraně.** Balista na koze by z ní udělala protivníka hradeb. (M)
- **Stroje nemají stráž.** Obsluha u napadeného stroje se sice brání, ale nikdo jiný jí sám nepřijde na pomoc. (S)
- **Nemocní a otrávení** se sami nevrací k lékárníkovi. (S)
- **Padlí zmizí**, nikdo není zajat ani raněn na bojišti. (M)

## Které druhy chybí

- **Velitel nebo praporečník:** nesl by morálku a dal plukům střed. Nejcennější nový druh.
- **Ranhojič** pro léčení v poli a **inženýr** pro opravy, kůly a podkopy.
- **Zásobovací vůz:** šípy, jídlo a cíl pro přepadení.
- **Levní ozbrojenci** (cepy, vidle) a **halapartníci** proti jezdcům i těžké zbroji.
- **Mangonel nebo lehčí prak** mezi balistou a trebuchetem.

## Doporučené pořadí

1. Útočný přesun, řada rozkazů, útok na loď, převzetí opuštěných strojů a lodí. Malé, hned jsou znát.
2. Jednoduchý soupeř, který postupuje a brání se, a k němu cíl mapy s vítězstvím. Teprve tím se z ukázek stane hra.
3. Morálka s praporečníkem, únava a rány zezadu. Ty tři patří k sobě.
4. Zahákování lodí, opravy a zásoba šípů.
5. Viditelnost nakonec, je nejdražší a zasáhne i kreslení.
