// Půdorys Plzně kolem roku 1500, zjednodušený do pravých úhlů. Jeden čtverec je zhruba šest metrů.
// Odečteno z modelu https://home.zcu.cz/~lipka/Models/Plzen/model/ (stav k roku 1500), otočeno o 17°, aby ulice šly po mřížce.

/** Hradba jako uzavřená lomená čára, po směru hodin. */
export const WALL = [
  [17, 22], [26, 22], [26, 16], [36, 16], [36, 12], [52, 12], [52, 15], [64, 15], [64, 19], [93, 19], [93, 41], [88, 41], [88, 47], [84, 47], [84, 60], [77, 60],
  [77, 77], [80, 77], [80, 99], [73, 99], [73, 101], [50, 101], [50, 103], [23, 103], [23, 100], [16, 100], [16, 82], [13, 82], [13, 61], [17, 61],
];
/** Brány: čtverec v hradbě a směr ven (0 východ, 1 jih, 2 západ, 3 sever). */
export const GATES = [
  { name: 'Pražská', x: 88, y: 45, out: 0 },
  { name: 'Říšská', x: 13, y: 77, out: 2 },
  { name: 'Litická', x: 42, y: 103, out: 1 },
  { name: 'Malická', x: 66, y: 19, out: 3 },
];
/** Bloky domů [x0, y0, x1, y1]; zastavěný je okraj, uvnitř jsou dvory a zahrady. */
export const BLOCKS = [
  [20, 24, 27, 27], [30, 19, 38, 27], [54, 18, 62, 27], [69, 22, 79, 27], [83, 22, 90, 27],
  [20, 30, 27, 44], [30, 30, 42, 44], [46, 30, 64, 44], [68, 30, 80, 44], [83, 30, 90, 38],
  [20, 47, 26, 59], [30, 47, 42, 60], [67, 47, 81, 58],
  [17, 63, 25, 75], [28, 63, 42, 75], [67, 62, 74, 75],
  [17, 79, 25, 91], [28, 79, 40, 91], [44, 79, 63, 91], [67, 79, 77, 83],
  [20, 95, 28, 99], [32, 95, 39, 100], [45, 95, 62, 98],
];
/** Velké náměstí s farním kostelem svatého Bartoloměje. */
export const SQUARE = [43, 45, 66, 77];
/** Kostely: loď, věže a u klášterů obdélník ambitu, který se lodi dotýká. */
export const CHURCHES = [
  { name: 'svatý Bartoloměj', nave: [51, 54, 59, 58], floors: 4, towers: [[50, 56]], spire: 5 },
  { name: 'dominikáni', nave: [41, 13, 49, 15], floors: 4, towers: [[40, 14]], spire: 5, cloister: [42, 16, 49, 22] },
  { name: 'františkáni', nave: [69, 86, 78, 88], floors: 4, towers: [[68, 87]], spire: 5, cloister: [70, 89, 77, 95] },
];
/** Dlážděné ulice [x0, y0, x1, y1]. */
export const STREETS = [
  [67, 45, 87, 46], [14, 77, 42, 77], [42, 78, 42, 102], [66, 20, 66, 44], [43, 28, 44, 44], [28, 45, 42, 46], [28, 28, 28, 76],
  [18, 28, 90, 28], [65, 78, 65, 93], [18, 93, 66, 93], [81, 29, 81, 44], [18, 61, 42, 61],
];
