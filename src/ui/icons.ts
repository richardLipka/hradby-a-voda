import type { ToolId } from './tools';

/**
 * Ikony nástrojů: plné barvy s tmavým obrysem, aby byly čitelné na tmavém i na zlatém (vybraném) tlačítku.
 * Barvy drží význam napříč sadou: tráva a hlína = terén, šedá = zdivo, modrá = voda, šipky = směr změny.
 */
const GRASS = '#86b04f', EARTH = '#a06d42', DEEP = '#7b5030', STONE = '#c3bcae', SHADE = '#948c7f', WOOD = '#b57d46', WATER = '#5cb4e6', ROOF = '#cf5a3f', CREAM = '#f3e6c8', GOLD = '#f6c64f', RED = '#e2503c', DARK = '#33281d';
export const C = { GRASS, EARTH, DEEP, STONE, SHADE, WOOD, WATER, ROOF, CREAM, GOLD, RED, DARK };
export const p = (d: string, fill: string, extra = ''): string => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const line = (d: string, color = DARK, width = 1.6): string => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
export const circle = (x: number, y: number, r: number, fill: string): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

const SHAPES: Record<ToolId, string> = {
  // Vesničan se slaměným kloboukem a krumpáčem
  unit: line('M24 29V10', '#7a4f2a', 3) + p('M17.5 11.5Q24 4 30.5 11.5 24 8.5 17.5 11.5Z', STONE) + p('M4 29Q4 18 12 18T20 29Z', '#5f8f8a') + circle(12, 13, 5, '#efc49a') + p('M3 11.5Q12 7.5 21 11.5 12 14 3 11.5Z', GOLD) + p('M8 9.5Q8.5 4 12 4T16 9.5Q12 8.2 8 9.5Z', GOLD),
  // Lupa nad domem
  inspect: line('M20.5 20.5 28.5 28.5', DARK, 6) + line('M21 21 28 28', WOOD, 3.4) + circle(13, 13, 10, '#d9eef7') + p('M6.5 13 13 7 19.5 13H17.5V18.5H8.5V13Z', ROOF) + p('M8.7 12.6H17.3V18.6H8.7Z', CREAM) + p('M11.5 14.5H14.5V18.6H11.5Z', WOOD),
  // Zbořená zeď s křížkem
  erase: p('M3 28V12L7 15 10 9 14 17 18 14 21 21 24 19V28Z', STONE) + line('M3 20H20M3 24H24M9 20V24M15 24V28M8 24V28M12 15V20', SHADE, 1.3) + line('M18 4 28 14M28 4 18 14', DARK, 6.4) + line('M18 4 28 14M28 4 18 14', RED, 3.8),
  house: p('M20 5H24V12H20Z', SHADE) + p('M5 14H27V28H5Z', CREAM) + p('M2 16 16 4 30 16 27.5 18 16 8.5 4.5 18Z', ROOF) + p('M13 19H19V28H13Z', WOOD) + p('M7.5 18H11V22H7.5ZM21 18H24.5V22H21Z', WATER),
  // Klenuté dřevěné dveře s klepadlem a schodem
  door: p('M6 28V13Q6 3 16 3T26 13V28Z', STONE) + p('M9 28V13.5Q9 6 16 6T23 13.5V28Z', WOOD) + line('M13.7 6.5V28M18.3 6.5V28', DEEP, 1.2) + line('M9 13H15M9 22H15', DARK, 1.8) + circle(20.3, 18, 1.6, GOLD) + p('M4 27H28V30H4Z', SHADE),
  // Dům s otevřeným podlažím za oblouky
  loggia: p('M4 3H28V29H4Z', CREAM) + p('M2.5 2.5H29.5V6H2.5Z', ROOF) + p('M6.5 22V14Q6.5 9.5 11 9.5T15.5 14V22ZM16.5 22V14Q16.5 9.5 21 9.5T25.5 14V22Z', '#55402d') + p('M5 18H27V20H5Z', STONE) + line('M8.5 20V24M12 20V24M16 20V24M20 20V24M23.5 20V24', STONE, 1.7) + p('M4 23.5H28V26H4Z', SHADE),
  // Police s domky
  library: p('M2 15H30V18H2ZM2 28H30V31H2Z', WOOD) + p('M5 9H12V15H5ZM19 21H28V28H19Z', CREAM) + p('M3.5 9.5 8.5 3.5 13.5 9.5ZM17.5 21.5 23.5 16.5 29.5 21.5Z', ROOF) + p('M18 6H26V15H18ZM5 21H11V28H5Z', STONE) + p('M17 3H19.5V6H17ZM20.8 3H23.2V6H20.8ZM24.5 3H27V6H24.5ZM4 19H6.5V21H4ZM9.5 19H12V21H9.5Z', STONE),
  // Klasy nad brázdami a citron
  crop: p('M2 24Q16 19 30 24V30H2Z', DEEP) + line('M3 27.5Q16 23 29 27.5', WOOD, 1.6) + line('M9 25V9M16 24V6', GOLD, 1.8) + p('M9 3Q12 6 11 10T9 14Q6 12 7 8T9 3ZM16 1Q19 4 18 8T16 12Q13 10 14 6T16 1Z', GOLD) + line('M5.5 12 9 16 12.5 12M12.5 10 16 14 19.5 10', GOLD, 1.8) + circle(25, 15, 4.4, '#f2d13c') + p('M25 11Q25 6 30 6 30 11 25 11Z', GRASS),
  // Kašna
  clutter: line('M16 6Q9 3 8 13M16 6Q23 3 24 13M16 7V13', WATER, 2.2) + p('M14.5 11H17.5V22H14.5Z', SHADE) + p('M7 13H25Q23 18 16 18T7 13Z', STONE) + p('M4 21H28L26 29H6Z', STONE) + p('M5 20H27V23H5Z', WATER),
  wall: p('M2 28V8H7V12H11V8H15.5V12H20V8H24.5V12H30V28Z', STONE) + line('M2 17H30M2 22.5H30M8 12V17M17 12V17M25 12V17M12 17V22.5M21 17V22.5M7 22.5V28M16 22.5V28M25 22.5V28', SHADE, 1.4),
  tower: line('M16 7V1.5', DARK, 1.6) + p('M16 1.5 23 3.5 16 5.5Z', RED) + p('M6.5 14 16 5 25.5 14Z', ROOF) + p('M9 14H23V29H9Z', STONE) + p('M7.5 13H24.5V16.5H7.5Z', SHADE) + p('M14.5 19H17.5V23.5H14.5Z', DARK) + line('M9 26H14M18 26H23M19.5 20.5H23', SHADE, 1.4),
  // Brána s padací mříží
  gate: p('M2 29V5H5V8H8V5H11V11H21V5H24V8H27V5H30V29Z', STONE) + p('M9 29V20Q9 13 16 13T23 20V29Z', DARK) + line('M12.5 14.5V26M16 13V26M19.5 14.5V26M9 18.5H23M9 23H23', WOOD, 1.7),
  // Cesta mizející v dálce
  road: p('M2 10H30V29H2Z', GRASS) + p('M14 10H18Q15.5 15 21 19T25 29H7Q8 23 12.5 18.5T14 10Z', CREAM) + line('M16 12Q15 15.5 16.5 18.5M17 21.5Q17.5 24 16.5 27', EARTH, 1.5),
  // Oblouk nad vodou
  bridge: p('M2 22H30V29H2Z', WATER) + p('M2 14Q16 5 30 14V25H26Q25.5 17 16 17T6 25H2Z', STONE) + line('M2 14Q16 5 30 14', SHADE, 2.2) + line('M9 26H14M18 27H23', CREAM, 1.4),
  // Otvor s mříží v patě zdi, kterým teče voda
  culvert: p('M3 23V6H8V9H12V6H20V9H24V6H29V23Z', STONE) + line('M3 14H9M23 14H29M12 9V11M20 9V11', SHADE, 1.4) + p('M9 23V18Q9 12 16 12T23 18V23Z', DARK) + p('M9 20H23L28 29H4Z', WATER) + line('M12.5 13.5V23M16 12V23M19.5 13.5V23', SHADE, 1.7) + line('M10 26H15M18 25H22', CREAM, 1.3),
  // Kapka nad hladinou
  source: p('M16 2Q24 11 24 16A8 8 0 0 1 8 16Q8 11 16 2Z', WATER) + line('M12 16Q12.5 19.5 15.5 20.5', CREAM, 1.8) + line('M4 27Q8 24 12 27T20 27 28 27', WATER, 2.6),
  // Vodočetná lať
  measure: p('M12 2H20V28H12Z', CREAM) + p('M12 2H16V6H12ZM16 6H20V10H16ZM12 10H16V14H12ZM16 14H20V18H16Z', RED) + p('M2 19Q6 16.5 9 19T16 19 23 19 30 19V29H2Z', WATER, 'fill-opacity=".88"') + line('M5 24H10M20 25H26', CREAM, 1.4),
  // Řez: hradba a vedle ní příkop s vodou
  moat: p('M2 29V17H12L16 25H23L27 17H30V29Z', EARTH) + p('M14 21H25L23 25H16Z', WATER) + p('M2 17V5H4.5V8H6.5V5H9V8H11.5V17Z', STONE) + line('M2 12.5H11.5M6.5 8V12.5', SHADE, 1.4) + line('M26.7 17H30', GRASS, 2.6),
  // Svah u hradby odříznutý kolmo dolů
  trim: p('M2 29V13H13V23H30V29Z', EARTH) + p('M15 14 29 22.5H15Z', '#c99a6b', 'stroke-dasharray="2 1.7" fill-opacity=".45"') + p('M4 13V3H6.5V6H8.5V3H11V6H14.5V23H11V13Z', STONE) + line('M23 6V14M20 11.5 23 15 26 11.5', DARK, 4.6) + line('M23 6V14M20 11.5 23 15 26 11.5', GOLD, 2.4),
  // Dvě hradby a mezi nimi nasypaná zem
  fill: p('M8 14Q16 9 24 14V28H8Z', EARTH) + line('M8 14Q16 9 24 14', GRASS, 2.8) + p('M2 29V9H4V12H6V9H9V29ZM23 29V9H26V12H28V9H30V29Z', STONE) + line('M2 18H9M2 23.5H9M23 18H30M23 23.5H30', SHADE, 1.4) + p('M16 9.5 11.5 4.5H14.3V1.5H17.7V4.5H20.5Z', GOLD),
  raise: p('M2 29V24Q9 24 11 20T16 16 21 20 30 24V29Z', EARTH) + line('M2 24Q9 24 11 20T16 16 21 20 30 24', GRASS, 2.8) + p('M16 2 22 8.5H18V14H14V8.5H10Z', GOLD),
  lower: p('M2 29V18Q9 18 11 22T16 26 21 22 30 18V29Z', EARTH) + line('M2 18Q9 18 11 22T16 26 21 22 30 18', GRASS, 2.8) + p('M16 19.5 22 13H18V3H14V13H10Z', GOLD),
  // Zarovnaná plocha s vodováhou
  level: p('M2 20H30V29H2Z', EARTH) + line('M2 20H30', GRASS, 3) + p('M4 8H28V15H4Z', GOLD) + p('M11 9.5H21V13.5H11Z', '#d8f0c0') + circle(16, 11.5, 1.7, GRASS) + line('M13 9.5V13.5M19 9.5V13.5', DARK, 1.1),
  hill: p('M1 28Q9 25 12.5 11 16 1 19.5 11 23 25 31 28Z', GRASS) + p('M16 5.5Q18.3 6 19.5 11 23 25 31 28H19Q21.5 17 16 5.5Z', '#65893a') + line('M9.5 21 11.5 16M6.5 25.5 8 24', CREAM, 1.5),
  // Potok ze svahu
  // Zasněžené štíty nad údolím s řekou
  massif: p('M1 28 10 8 15 17 21 4 31 28Z', STONE) + p('M21 4 31 28H22L19 17Z', SHADE) + p('M10 8 13 13.5 10.5 12.5 8 14.5 7.2 14.2ZM21 4 25 13.5 21.5 11.5 19 13.5 17.2 12.2Z', CREAM) + line('M14 29Q19 26 15.5 23T18 18', WATER, 3),
  gully: p('M2 28 12 6 18 13 22 9 30 28Z', EARTH) + line('M2 28 12 6 18 13 22 9 30 28', GRASS, 2.2) + line('M13 9Q17 13 13.5 16.5T17 22 14.5 29', DARK, 5.8) + line('M13 9Q17 13 13.5 16.5T17 22 14.5 29', WATER, 3.8),
  // Stupně podepřené zdí
  terrace: p('M2 29V23H11V15H20V7H30V29Z', EARTH) + p('M10 15H13.5V23H10ZM19 7H22.5V15H19Z', STONE) + p('M2 23H4.5V29H2Z', STONE) + line('M4 22.5H10M13 14.5H19M22 6.5H30', GRASS, 3),
  // Oblý hřbet místo schodů
  smooth: p('M2 28V22Q8 21 11 15T22 8H30V28Z', EARTH) + line('M2 22Q8 21 11 15T22 8H30', GRASS, 3) + line('M4 14H8V10H13V5H18', SHADE, 1.8),
  // Kotlina s vodou
  lake: p('M2 12H8Q9 24 16 24T24 12H30V29H2Z', EARTH) + p('M8.2 14H23.8Q22.5 23.5 16 23.5T8.2 14Z', WATER) + line('M2 11.5H8M24 11.5H30', GRASS, 3) + line('M12 17.5H16M16 20H20', '#d9eef7', 1.3),
  // Kapka se škrtnutím
  drain: p('M15 3Q24 14 24 20A9 9 0 0 1 6 20Q6 14 15 3Z', WATER) + line('M10 20Q10.5 24.5 15 25', '#d9eef7', 1.8) + line('M5 27 27 6', DARK, 6) + line('M5 27 27 6', RED, 3.4),
  // Plamen nad poleny
  fire: p('M4 24 26 28.5 25.5 31 3.5 26.5ZM28 24 6 28.5 6.5 31 28.5 26.5Z', WOOD) + p('M16 2Q18 8 22 11.5 26.5 16 24 21.5 21.5 26 16 26 10 26 7.5 21.5 5.5 16.5 10 12 11.5 14.5 13 14.5 11.5 7 16 2Z', RED) + p('M16.5 11Q17 14.5 19.5 17 21.5 20 19.5 22.8 18 24.5 16 24.5 13 24.5 12 22 11.2 19.5 13.5 17.5 16 15.5 16.5 11Z', GOLD),
  // Řez půdou
  soil: p('M4 9H28V29H4Z', EARTH) + p('M4 16Q10 13 16 16T28 16V22Q22 19 16 22T4 22Z', '#e0c582') + p('M4 22Q10 25 16 22T28 22V29H4Z', SHADE) + p('M4 5H28V11Q26 14 24 11 22 14 20 11 18 14 16 11 14 14 12 11 10 14 8 11 6 14 4 11Z', GRASS),
  // Listnatý a jehličnatý strom
  tree: p('M10 19H13V29H10Z', WOOD) + p('M11.5 4Q17 4 17 9 21 12 18 16.5 16 21 11.5 20 6 21 4.5 16.5 2 12 6 9 6 4 11.5 4Z', GRASS) + p('M22 25H25V29H22Z', WOOD) + p('M23.5 7 28 14H26L30 20H28L31 26H16L19 20H17.5L21 14H19Z', '#4d7a45'),
  rock: p('M3 27 5 17 12 10 20 13 23 27Z', STONE) + p('M12 10 20 13 23 27H14L10.5 18Z', SHADE) + p('M18 28 20 21 25 18 30 22 30.5 28Z', STONE) + p('M25 18 30 22 30.5 28H26Z', SHADE),
};

/** Ikona nástroje jako prvek stránky; je jen ozdobou názvu vedle ní. */
export function toolIcon(id: ToolId): HTMLElement {
  const e = document.createElement('span');
  e.className = 'icon';
  // Pevný obrázek ze souboru, žádný text od hráče.
  e.innerHTML = iconSvg(id);
  return e;
}
export const iconFrame = (shape: string): string => `<svg viewBox="0 0 32 32" aria-hidden="true" stroke="${DARK}" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">${shape}</svg>`;
export const iconSvg = (id: ToolId): string => iconFrame(SHAPES[id]);
