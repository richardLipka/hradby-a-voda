import { hash } from './hash';

/**
 * Vlastní prvky každé kombinace zástavby a materiálu. Každý patří jen jedné kombinaci a jinde se neobjeví; dům si z nich náhodně
 * vybere podle svého čísla. Tady jsou jména a výběr, kresbu má src/render/details.ts pod stejnými klíči.
 */
export type DetailMaterial = 'wood' | 'frame' | 'mud' | 'brick' | 'stone';
type Three = readonly [readonly [string, string], readonly [string, string], readonly [string, string]];

export const DETAILS: Record<string, Record<DetailMaterial, Three>> = {
  vesnicka: {
    wood: [['konske_hlavy', 'Zkřížené koňské hlavy na štítu'], ['srdicka', 'Vyřezávané prkno se srdíčkem nad okny'], ['zhlavi', 'Křížená zhlaví klád na nároží']],
    frame: [['tulipany', 'Malované tulipány pod okny'], ['ruzice_kriz', 'Ondřejský kříž s růžicí'], ['capi_hnizdo', 'Čapí hnízdo na hřebeni']],
    mud: [['podrovnavka', 'Modrá podrovnávka'], ['samprany', 'Bílé malované šambrány oken'], ['kukurice', 'Svazky kukuřice a česneku na zdi']],
    brick: [['zuborez', 'Zubořez z cihel na koso'], ['dvojbarevny_oblouk', 'Dvoubarevné cihlové oblouky nad okny'], ['kohout', 'Korouhvička s kohoutem']],
    stone: [['mlynsky_kamen', 'Vezděný mlýnský kámen'], ['okapnik', 'Kamenná stříška nad okny'], ['balvany', 'Balvany u paty nároží']],
  },
  mestska: {
    wood: [['krajka', 'Vyřezávaná dřevěná krajka pod římsou'], ['soustruzeny_sloupek', 'Soustružené polosloupky'], ['makovice', 'Makovice na hřebeni']],
    frame: [['vejir', 'Vějířové růžice ve hrázdění'], ['letopocet', 'Trám s nápisem a letopočtem'], ['narozni_figura', 'Vyřezávaná postava na nároží']],
    mud: [['stukove_slunce', 'Štukové slunce'], ['vlnovka', 'Vlnovka vyrytá do omítky'], ['oble_narozi', 'Oblé bílené nároží']],
    brick: [['prepalene_cihly', 'Kosočtverce z přepálených cihel'], ['terakota', 'Terakotové lunety nad okny'], ['terakotove_vazy', 'Terakotové vázy na hřebeni']],
    stone: [['domovni_znameni', 'Domovní znamení'], ['frontony', 'Trojúhelné frontony nad okny'], ['narozni_madona', 'Socha v nice na nároží']],
  },
  hradni: {
    wood: [['hurdice', 'Dřevěná hurdice na nároží'], ['stity_osadky', 'Štíty osádky na zdi'], ['draci_hlavy', 'Dračí hlavy na hřebeni']],
    frame: [['vlys_erbu', 'Řada malovaných erbů'], ['klasova_vyzdivka', 'Cihlová výplň do klasu'], ['kovany_praporec', 'Kovaný praporec']],
    mud: [['hlineny_operak', 'Šikmé hliněné opěráky nároží'], ['oblazky', 'Pás vtlačených oblázků'], ['parohy', 'Jelení paroží na zdi']],
    brick: [['obloucky', 'Obloučkový vlys'], ['slepe_lancety', 'Bílé slepé lancety'], ['narozni_vizka', 'Cihlová vížka na nároží']],
    stone: [['maskaron', 'Kamenná hlava ve zdi'], ['osli_hrbet', 'Oslí hřbet nad okny'], ['koule', 'Vlys s kamennými koulemi']],
  },
  poustni: {
    wood: [['latova_markyza', 'Laťové markýzy nad okny'], ['hvezdny_vlys', 'Řezaný vlys s hvězdami'], ['barevne_lampy', 'Lampy z barevného skla']],
    frame: [['rohoz', 'Rákosová rohož s kosočtverci'], ['tyrkysovy_ram', 'Tyrkysové rámy oken'], ['barevna_cela', 'Tyrkysová čela stropních trámků']],
    mud: [['rohove_ruzky', 'Hliněné růžky na rozích střechy'], ['vapenne_cikcaky', 'Vápenné klikatky na zdi'], ['kamarija', 'Barevné sklo v lunetě nad okny']],
    brick: [['hazarbaf', 'Hranaté písmo z glazovaných cihel'], ['pleteny_vlys', 'Pletený cihlový vlys'], ['glazovany_sloupek', 'Glazovaný sloupek na nároží']],
    stone: [['ablak', 'Střídané světlé a tmavé vrstvy kamene'], ['mukarnas', 'Mukarnasová stříška nad okny'], ['hvezdny_medailon', 'Medailon s hvězdou']],
  },
  poustni_vesnice: {
    wood: [['hadrove_praporky', 'Praporky proti uhranutí'], ['datle', 'Sušené datle na zdi'], ['palmova_striska', 'Stříšky z palmových listů nad okny']],
    frame: [['prouti', 'Vypletené proutěné pole'], ['rakosove_snopky', 'Pás rákosových snopků'], ['palmovy_kmen', 'Palmové kmeny na nároží']],
    mud: [['holubnik', 'Kuželový holubník na střeše'], ['otisky_rukou', 'Modré otisky rukou'], ['trojuhelne_vetraky', 'Řada trojúhelných větracích otvorů']],
    brick: [['derovana_vazba', 'Děrovaná cihlová vazba'], ['zelena_ruzice', 'Zelené malované růžice nad okny'], ['talire', 'Keramické talíře ve zdi']],
    stone: [['suche_narozi', 'Nasucho kladené nároží'], ['nika_dzban', 'Nika s džbánem na vodu'], ['kozorozec', 'Rohy kozorožce na střeše']],
  },
  poustni_hrad: {
    wood: [['okovane_narozi', 'Okované nároží s hřeby'], ['vyklapeci_okenice', 'Vyklopené obranné okenice'], ['savle', 'Štít se zkříženými šavlemi']],
    frame: [['strapce', 'Vlys s karavanními střapci'], ['kosoctverecne_hrazdeni', 'Kosočtverečné hrázdění'], ['pulmesic', 'Půlměsíc na žerdi']],
    mud: [['kasba_vezice', 'Zúžená věžice na nároží'], ['ryte_pole', 'Vysoká rytá pole s kosočtverci'], ['homole', 'Hliněné homole na rozích střechy']],
    brick: [['zebrovana_basta', 'Žebrovaná nárožní bašta'], ['kuficky_pas', 'Tyrkysový pás s nápisem'], ['trojlist', 'Slepé trojlisté oblouky']],
    stone: [['lvi', 'Reliéf lva'], ['machikuli', 'Kamenný výstupek na shazování nad okny'], ['retez', 'Tesaný řetězový vlys']],
  },
  gotika: {
    wood: [['draci_uponky', 'Řezané dračí úponky'], ['deskovy_obraz', 'Obraz svatého pod stříškou'], ['sloup_s_hlavou', 'Nárožní sloup s vyřezanou hlavou']],
    frame: [['malovany_andel', 'Malovaný anděl ve hrázdění'], ['ctyrlisty', 'Pás čtyřlístků v trámu'], ['trojliste_prkno', 'Trojlisté prkno pod okny']],
    mud: [['rudkovy_pas', 'Rudkový pás s křížky'], ['nika_svetce', 'Nika se soškou světce'], ['pilirek_s_krizem', 'Bílené nárožní pilířky s křížkem']],
    brick: [['glazovana_mriz', 'Mříž z černě glazovaných cihel'], ['protinane_oblouky', 'Protínané lomené oblouky'], ['glazovana_lizena', 'Pruhovaná lizéna se štítkem']],
    stone: [['baldachyn', 'Socha pod baldachýnem'], ['plamenkova_kruzba', 'Plaménková kružba pod okny'], ['svazkova_pripora', 'Svazková přípora na nároží']],
  },
  islam: {
    wood: [['zlaty_napis', 'Zlatý nápis na trámu'], ['kundekari', 'Skládaná dřevěná hvězda'], ['lotosovy_sloup', 'Řezané sloupky s lotosem']],
    frame: [['cypris', 'Malovaný cypřiš'], ['tulipanovy_vlys', 'Vlys s tulipány'], ['pruhovany_sloupek', 'Pruhovaný malovaný sloupek na nároží']],
    mud: [['pstrosi_vejce', 'Pštrosí vejce na hliněných hrotech'], ['hvezda_z_kulu', 'Dřevěné kůly do hvězdy'], ['oble_niky', 'Pás oblých nik']],
    brick: [['mukarnasovy_pas', 'Mukarnasový pás pod římsou'], ['samsa', 'Glazované slunce šamsa'], ['toceny_sloupek', 'Točený tyrkysový sloupek']],
    stone: [['dvoubarevna_nika', 'Nika s dvoubarevnými klenáky'], ['arabeska', 'Zlacený vlys s arabeskou'], ['dzali', 'Prolamovaná kamenná mříž pod okny']],
  },
};
/** Jméno a domov každého prvku. */
export const DETAIL: ReadonlyMap<string, { name: string; style: string; material: DetailMaterial }> = new Map(
  Object.entries(DETAILS).flatMap(([style, all]) => Object.entries(all).flatMap(([material, list]) => list.map(([id, name]) => [id, { name, style, material: material as DetailMaterial }] as const))),
);

/** Volba hráče: žádné, všechny tři od každého materiálu, nebo právě tyhle. */
export type DetailWish = 'zadne' | 'vsechny' | string[];
/** Platná volba z uložených dat; undefined = vybere si dům sám. */
export const cleanDetails = (v: unknown): DetailWish | undefined => (v === 'zadne' || v === 'vsechny' ? v : Array.isArray(v) ? [...new Set((v as string[]).filter((id) => DETAIL.has(id)))].sort() : undefined);

/** Tři prvky, které zástavba z daného materiálu zná. */
export const detailsOf = (style: string, material: string): readonly (readonly [string, string])[] => DETAILS[style]?.[material as DetailMaterial] ?? [];
/** Které z nich dům má: každý asi na polovině domů a vždycky aspoň jeden. */
export function pickDetails(house: { style: string; unit: number; proto?: { unit: number }; details?: DetailWish }, material: string): string[] {
  const all = detailsOf(house.style, material).map(([id]) => id);
  const { details } = house;
  const unit = house.proto?.unit ?? house.unit;
  if (details === 'zadne') return [];
  if (details === 'vsechny') return all;
  if (details) return all.filter((id) => details.includes(id));
  const mine = all.filter((_, i) => hash(unit, i, 172) < 0.45);
  return mine.length > 0 ? mine : all.slice(0).splice(Math.floor(hash(unit, 173) * all.length), 1);
}
