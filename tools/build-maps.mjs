// Vygeneruje testovací mapy do public/data/maps. Spuštění: npm run maps
import { mkdirSync, writeFileSync } from 'node:fs';
import * as PLZEN from './plzen.mjs';

const OUT = new URL('../public/data/maps/', import.meta.url);
mkdirSync(OUT, { recursive: true });

/** Rozhází stromy a skály; stejné semínko dá vždy stejný výsledek. */
function rng(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a = 0, b = 5) => Math.min(b, Math.max(a, v));

/** Zápis úrovně jedním znakem, stejně jako v src/sim/world.ts. */
const encode = (v) => 'jihgfedcba0123456789ABCDEF'[v + 10];

function map(id, name, description, { size = 40, seed = 1, level, soil, range = [0, 5], ...rest }) {
  const levels = [];
  for (let y = 0; y <= size; y++) {
    let row = '';
    for (let x = 0; x <= size; x++) row += x === 0 || y === 0 || x === size || y === size ? '0' : encode(clamp(Math.round(level(x, y)), ...range));
    levels.push(row);
  }
  if (soil) rest.soils = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => soil(x, y)).join(''));
  return { format: 'hradby-mapa', id, name, description, width: size, height: size, seed, levels, ...rest };
}

function scatter(seed, count, ok, species, max = 4) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = 2 + Math.floor(r() * 36);
    const y = 2 + Math.floor(r() * 36);
    if (ok(x, y) && !out.some((o) => o.x === x && o.y === y)) out.push({ x, y, count: 1 + Math.floor(r() * max), species });
  }
  return out;
}
const JEHL = ['smrk', 'smrk', 'borovice', 'jedle', 'modrin'];
const LIST = ['dub', 'buk', 'lipa', 'javor', 'briza', 'jerab', 'liska', 'trnka'];
const BREH = ['vrba', 'olse', 'rakos', 'rakos', 'orobinec', 'bez'];
const worker = (x, y) => [{ kind: 'worker', x, y }];
const maps = [];

// 1. Údolí osadníků: volné zkoušení
{
  const hill = (x, y, cx, cy, r, h) => h * Math.max(0, 1 - Math.hypot(x - cx, y - cy) / r) * 1.4;
  const level = (x, y) => clamp(1.2 + Math.min(4, hill(x, y, 8, 8, 9, 4) + hill(x, y, 31, 11, 8, 3) + hill(x, y, 9, 32, 8, 3)) - hill(x, y, 27, 28, 8, 2));
  const pond = (x, y) => Math.hypot(x + 0.5 - 27, y + 0.5 - 28);
  const free = (x, y) => Math.hypot(x - 19, y - 19) > 4 && Math.hypot(x - 27, y - 28) > 6;
  maps.push(map('udoli', 'Údolí osadníků', 'Kopce, les, kámen a jezírko. Mapa na volné stavění a těžbu.', {
    seed: 11, level,
    // jílové dno drží vodu, slabý pramen nahrazuje to, co se odpaří
    soil: (x, y) => (pond(x, y) < 6.5 ? 'j' : pond(x, y) < 8 ? 'p' : level(x + 0.5, y + 0.5) > 4.2 ? 's' : 't'),
    climate: { temperature: 18, soaking: true, evaporation: true },
    sources: [{ x: 27, y: 28, rate: 0.12 }],
    water: [{ x: 19, y: 20, w: 16, h: 16, level: 0.75 }],
    forest: [...scatter(3, 90, (x, y) => free(x, y) && x < 20, JEHL, 5), ...scatter(4, 80, (x, y) => free(x, y) && x >= 20, LIST), ...scatter(5, 60, (x, y) => Math.abs(Math.hypot(x - 27, y - 28) - 7) < 1, BREH, 2)]
      .filter((f, i, a) => a.findIndex((g) => g.x === f.x && g.y === f.y) === i && !(f.y === 16 && f.x >= 22 && f.x <= 24)),
    rocks: [{ x: 22, y: 16, amount: 60 }, { x: 23, y: 16, amount: 60 }, { x: 24, y: 16, amount: 60 }],
    structures: [{ type: 'house', x: 18, y: 18 }],
    units: worker(20, 20),
  }));
}

// 2. Řeka z kopce
{
  const mid = (x) => 20 + 5 * Math.sin(x / 5);
  const level = (x, y) => {
    const base = clamp(5 - Math.floor((x - 3) / 7), 2, 5);
    // skutečná vzdálenost od osy koryta, aby řeka neměla v zatáčkách úzká hrdla
    let d = 99;
    for (let t = x - 3; t <= x + 3; t += 0.1) d = Math.min(d, Math.hypot(t - x, mid(t) - y));
    return d <= 1.6 && x > 3 ? base - 2 : base; // za pramenem koryto končí, jinak by voda tekla i zadem
  };
  maps.push(map('reka', 'Řeka z kopce', 'Pramen na kopci, koryto se vine dolů až do moře. Zkus řeku přehradit.', {
    seed: 21, level,
    sources: [{ x: 4, y: Math.round(mid(4.5) - 0.5), rate: 0.6 }],
    // koryto je zčásti napuštěné, aby řeka tekla hned; každý úsek má vlastní hladinu
    water: [[4, 5, 3.6], [10, 6, 2.6], [17, 6, 1.6], [24, 15, 0.6]].map(([x, w, l]) => ({ x, y: 1, w, h: 38, level: l })),
    forest: scatter(6, 150, (x, y) => Math.abs(y + 0.5 - mid(x + 0.5)) > 3, [...JEHL, ...LIST]).concat(scatter(7, 60, (x, y) => { const d = Math.abs(y + 0.5 - mid(x + 0.5)); return d > 2.2 && d <= 3; }, BREH, 2)),
    structures: [{ type: 'house', x: 30, y: 25 }, { type: 'house', x: 32, y: 26 }],
    units: worker(28, 27),
  }));
}

// 3. Klidná nádrž
{
  const r = (x, y) => Math.hypot(x - 20, (y - 20) * 1.15) + 1.3 * Math.sin(3 * Math.atan2(y - 20, x - 20));
  const level = (x, y) => (Math.hypot(x - 20, y - 20) < 2 ? 4 : r(x, y) < 6 ? 0 : r(x, y) < 8.5 ? 1 : r(x, y) < 11 ? 2 : r(x, y) < 12.5 ? 3 : 4);
  maps.push(map('nadrz', 'Klidná nádrž', 'Jezero s ostrovem, bez pramene. Hladina musí zůstat vodorovná a bez pohybu.', {
    seed: 31, level,
    water: [{ x: 5, y: 5, w: 30, h: 30, level: 2.5 }],
    forest: scatter(8, 150, (x, y) => r(x, y) > 14, [...JEHL, ...LIST]),
    units: worker(20, 5),
  }));
}

// 4. Dvě nádrže nad sebou
{
  const level = (x, y) => {
    const a = Math.hypot(x - 12, y - 20);
    const b = Math.hypot(x - 26, y - 20);
    if (Math.abs(y - 20) <= 1 && x >= 17 && x <= 21) return 3; // přeliv z horní do dolní
    if (Math.abs(y - 20) <= 1 && x >= 32) return 1; // odtok do moře
    if (a < 4.5) return 2;
    if (b < 5.5) return 0;
    if (a < 8) return 4;
    if (b < 9) return 2;
    return x < 20 ? 3 : 2;
  };
  maps.push(map('plneni', 'Plnící se nádrže', 'Pramen naplní horní nádrž, ta přeteče do dolní a z ní voda odteče do moře.', {
    seed: 41, level,
    sources: [{ x: 11, y: 19, rate: 1.4 }],
    forest: scatter(9, 110, (x, y) => Math.hypot(x - 12, y - 20) > 9 && Math.hypot(x - 26, y - 20) > 9, [...JEHL, ...LIST]),
    structures: [{ type: 'house', x: 25, y: 17 }],
    units: worker(26, 10),
  }));
}

// 5. Zkušební svahy: 16 políček 9×9, každé s pramenem nahoře
{
  const plots = [
    (x) => 5 - x, (x, y) => 5 - y, (x) => x - 3, (x, y) => y - 3,
    (x, y) => 5 - (x + y) / 2, (x, y) => 5 - (8 - x + y) / 2, (x, y) => 5 - (16 - x - y) / 2, (x, y) => 5 - (x + 8 - y) / 2,
    (x, y) => 5 - 2 * Math.max(0, y - 2), (x, y) => (y <= 3 ? 3 : 0), (x, y) => (y <= 3 ? 4 : 0), (x, y) => (y <= 3 ? 5 : 0),
    (x, y) => 5 - Math.hypot(x - 4, y - 4) * 1.2, (x, y) => 5 - y + (Math.abs(x - 4) > 1 ? 1 : 0), (x, y) => 5 - (2 * x + y) / 3, (x, y) => 5 - Math.max(Math.abs(x - 4), Math.abs(y - 4)),
  ];
  const starts = [[1, 4], [4, 1], [6, 4], [4, 6], [1, 1], [6, 1], [6, 6], [1, 6], [4, 1], [4, 1], [4, 1], [4, 1], [4, 4], [3, 1], [1, 1], [4, 4]];
  const level = (x, y) => {
    const px = Math.floor((x - 2) / 9);
    const py = Math.floor((y - 2) / 9);
    if (px < 0 || py < 0 || px > 3 || py > 3) return 0;
    const lx = (x - 2) % 9;
    const ly = (y - 2) % 9;
    // kolem každého políčka zůstane rovina, aby voda mohla odtéct
    return lx < 1 || ly < 1 || lx > 7 || ly > 7 ? 0 : plots[py * 4 + px](lx, ly);
  };
  maps.push(map('svahy', 'Zkušební svahy', 'Šestnáct kopců s pramenem: 8 směrů sklonu, 4 strmosti, kužel, koryto, zkosený svah a pyramida.', {
    seed: 51, level,
    sources: starts.map(([x, y], i) => ({ x: 2 + (i % 4) * 9 + x, y: 2 + Math.floor(i / 4) * 9 + y, rate: 0.12 })),
    units: worker(2, 2),
  }));
}

// 6. Ohrazený pramen
{
  const c = [[18, 15], [21, 15], [24, 18], [24, 21], [21, 24], [18, 24], [15, 21], [15, 18]];
  const structures = [];
  c.forEach(([x, y], i) => {
    const [nx, ny] = c[(i + 1) % c.length];
    structures.push({ type: i % 2 ? 'tower' : 'wall', x, y });
    for (let k = 1; k < 3; k++) structures.push({ type: 'wall', x: x + Math.sign(nx - x) * k, y: y + Math.sign(ny - y) * k });
  });
  structures.push({ type: 'house', x: 28, y: 19 }, { type: 'house', x: 29, y: 22 }, { type: 'tower', x: 27, y: 25 });
  maps.push(map('ohrada', 'Ohrazený pramen', 'Osmiúhelník z hradeb kolem pramene. Hladina stoupá, až voda přeteče přes hradbu.', {
    seed: 61, level: (x) => (x > 25 ? 1 : 2),
    sources: [{ x: 19, y: 19, rate: 1.2 }],
    structures,
    forest: scatter(12, 90, (x, y) => Math.hypot(x - 19.5, y - 19.5) > 9 && !(x > 26 && y > 17 && y < 27), [...JEHL, ...LIST, ...BREH]),
    units: worker(30, 17),
  }));
}

// 7. Vesnice pod hrází
{
  const mid = (y) => 20 + 2 * Math.sin(y / 6);
  const level = (x, y) => {
    if (y < 4) return 5;
    const floor = y < 18 ? 2 : y < 24 ? 1 : 0;
    return floor + Math.max(0, Math.abs(x - mid(y)) - 6) * 1.2;
  };
  const structures = [];
  for (let x = 8; x <= 32; x++) if (Math.min(level(x, 16), level(x + 1, 16)) < 4.4) structures.push({ type: x === 17 || x === 24 ? 'tower' : 'wall', x, y: 16 });
  for (const [x, y] of [[17, 22], [20, 23], [23, 22], [18, 27], [22, 27], [20, 31]]) structures.push({ type: 'house', x, y });
  maps.push(map('hraz', 'Vesnice pod hrází', 'Za hradbou je plné jezero. Zbourej kus hradby a sleduj, co voda udělá s vesnicí a lesem.', {
    seed: 71, level,
    sources: [{ x: 20, y: 6, rate: 0.15 }],
    water: [{ x: 8, y: 4, w: 24, h: 12, level: 3.6 }],
    structures,
    forest: scatter(13, 260, (x, y) => y > 18 && Math.abs(x - 20) < 9 && !structures.some((s) => Math.abs(s.x - x) < 2 && Math.abs(s.y - y) < 2), [...JEHL, ...LIST, ...BREH]),
    units: worker(20, 35),
  }));
}

// 8. Déšť v horách
{
  const rnd = (x, y) => Math.sin(x * 0.9 + y * 0.35) + Math.sin(y * 0.8 - x * 0.45);
  const lake = (x, y) => Math.hypot(x - 20, (y - 28) * 1.3);
  const level = (x, y) => {
    if (lake(x, y) < 5) return 0;
    if (Math.abs(x - 20) <= 1 && y > 28) return 1; // odtok jezera do moře
    if (Math.abs(x - 20) <= 1 && y > 6) return clamp(4 - Math.floor((y - 6) / 5), 1, 4); // hlavní údolí
    return clamp(5.2 - Math.max(0, y - 9) / 6 + 0.55 * rnd(x, y) + Math.min(1, Math.abs(x - 20) / 9) * 0.8, 2, 5);
  };
  maps.push(map('dest', 'Déšť v horách', 'Prší na celou mapu. Ze skal voda stéká hned, louka ji nejdřív vsákne. Potoky se sbíhají do jezera.', {
    seed: 81, level,
    soil: (x, y) => (lake(x + 0.5, y + 0.5) < 6 ? 'j' : level(x + 0.5, y + 0.5) >= 4 ? 's' : 't'),
    climate: { temperature: 12, rain: 0.003, soaking: true, evaporation: true },
    forest: scatter(14, 170, (x, y) => y > 14 && Math.abs(x - 20) > 2 && lake(x, y) > 7, [...JEHL, ...LIST]),
    structures: [{ type: 'house', x: 13, y: 27 }, { type: 'house', x: 27, y: 28 }],
    units: worker(14, 30),
  }));
}

// 9. Čtyři povrchy
{
  const c = [[11, 11, 't'], [28, 11, 'p'], [11, 28, 'j'], [28, 28, 's']];
  const near = (x, y) => c.map(([a, b, s]) => [Math.max(Math.abs(x - a - 0.5), Math.abs(y - b - 0.5)), s]).sort((p, q) => p[0] - q[0])[0];
  maps.push(map('povrchy', 'Čtyři povrchy', 'Čtyři stejné nádrže: tráva, písek, jíl a skála. Kde voda zmizí první? Zkus změnit teplotu.', {
    seed: 91, level: (x, y) => (near(x, y)[0] < 5 ? 1 : 2),
    soil: (x, y) => (near(x + 0.5, y + 0.5)[0] < 6 ? near(x + 0.5, y + 0.5)[1] : 't'),
    climate: { temperature: 20, soaking: true, evaporation: true },
    water: c.map(([a, b]) => ({ x: a - 6, y: b - 6, w: 13, h: 13, level: 1.8 })),
    forest: scatter(15, 60, (x, y) => near(x + 0.5, y + 0.5)[0] > 6.5, LIST, 2),
    units: worker(20, 20),
  }));
}

// 10. Velehory: celý rozsah výšek −10 až +15
{
  const lake = (x, y) => Math.hypot(x - 23, y - 26);
  // žleb od pramene k jezeru
  const gully = (x, y) => {
    const t = Math.min(1, Math.max(0, ((x - 12) * 9 + (y - 11) * 12) / 225));
    return Math.hypot(x - 12 - 9 * t, y - 11 - 12 * t);
  };
  const level = (x, y) => {
    if (lake(x, y) < 9) return Math.max(-10, 2 - 16 * (1 - lake(x, y) / 9));
    if (Math.abs(x - 23) <= 1 && y > 30) return 1; // odtok z jezera
    const peak = (cx, cy, r, h) => h * Math.max(0, 1 - Math.hypot(x - cx, y - cy) / r);
    const land = 2 + Math.max(peak(11, 9, 14, 15), peak(29, 9, 11, 12), peak(8, 27, 8, 6));
    return gully(x, y) < 1.3 && land < 13.5 ? Math.max(2, land - 2) : land;
  };
  maps.push(map('velehory', 'Velehory', 'Štít do výšky 15, jezero hluboké až k −10. Pramen stéká žlebem a jezero pomalu plní.', {
    seed: 101, level, range: [-10, 15],
    soil: (x, y) => (lake(x + 0.5, y + 0.5) < 9 ? 'j' : level(x + 0.5, y + 0.5) > 6 ? 's' : 't'),
    climate: { temperature: 12, soaking: true, evaporation: true },
    sources: [{ x: 13, y: 12, rate: 1.5 }],
    water: [{ x: 13, y: 16, w: 20, h: 20, level: 0 }],
    forest: scatter(16, 190, (x, y) => level(x, y) < 7 && lake(x, y) > 10 && gully(x, y) > 2.5 && Math.abs(x - 23) > 2, [...JEHL, 'dub']),
    structures: [{ type: 'house', x: 33, y: 24 }, { type: 'house', x: 34, y: 27 }],
    units: worker(34, 30),
  }));
}

// 11. Hradiště: všechny druhy hradeb, věží a bran, hrana terénu podepřená zdí, příkop s propustky
{
  // Plošina o dvě úrovně výš; její hrana vede středem řady čtverců y = 27, kde stojí zeď.
  const plateau = (x, y) => y >= 28 && x >= 6 && x <= 34;
  const moat = (x, y) => (y === 17 || y === 18) && x >= 2 && x <= 38;
  const level = (x, y) => (moat(x, y) ? 0 : plateau(x, y) ? 4 : 2);
  const structures = [];
  const wall = (x, y, o = {}) => structures.push({ type: 'wall', x, y, kind: 'kamen', thick: 1, high: 1, ...o });
  const row = (y, x0, x1, o, skip = []) => { for (let x = x0; x <= x1; x++) if (!skip.includes(x)) wall(x, y, typeof o === 'function' ? o(x) : o); };
  // tři řady: dřevo, kámen, cihla; zleva tenká, pro pěší a pro povoz, s vrátky, střední a velkou branou
  [['drevo', 4], ['kamen', 8], ['cihla', 12]].forEach(([kind, y], n) => {
    const at = (x) => ({ kind, thick: x < 12 ? 0 : x < 22 ? 1 : 2, high: x < 12 ? 0 : 1, culvert: x === 9 || x === 19 });
    const skip = [4, 7, 12, 16, 22, 23, 26, 27, 28, 33];
    row(y, 4, 33, at, skip);
    structures.push({ type: 'tower', x: 4, y, kind, size: 0 }, { type: 'gate', x: 7, y, kind, size: 0, thick: 0, high: 0, open: n === 1 }, { type: 'tower', x: 12, y, kind, size: 1 },
      { type: 'gate', x: 16, y, kind, size: 1, thick: 1, high: 1, open: n !== 2 }, { type: 'tower', x: 22, y, kind, size: 2 }, { type: 'gate', x: 27, y, kind, size: 2, thick: 2, high: 1, open: n !== 0 }, { type: 'tower', x: 33, y, kind, size: 1 });
  });
  // jiný materiál než hradba: cihlová vrátka a věž v palisádě
  structures.forEach((s) => { if (s.type === 'tower' || s.type === 'gate') s.auto = true; });
  for (const s of structures) if (s.y === 4 && (s.x === 7 || s.x === 12) && s.type !== 'wall') Object.assign(s, { kind: 'cihla', auto: false });
  // tvary věží a padací mosty: dole přes příkop, nahoře místo kusu ochozu vedle věže
  for (const s of structures) if (s.type === 'tower') s.round = s.y === 12 ? true : s.size === 1;
  structures.splice(structures.findIndex((s) => s.x === 13 && s.y === 8), 1);
  structures.push({ type: 'bridge', x: 13, y: 8, size: 1, dir: 0, open: true }, { type: 'bridge', x: 27, y: 17, size: 0, dir: 1, open: true });
  // opevněná plošina: zeď zakončuje terén
  row(27, 6, 33, (x) => ({ kind: x < 20 ? 'kamen' : 'cihla', thick: x < 13 ? 0 : 1, high: x < 13 ? 0 : 1 }), [6, 20, 33]);
  for (const x of [6, 20, 33]) structures.push({ type: 'tower', x, y: 27, kind: x === 33 ? 'cihla' : 'kamen', size: x === 20 ? 1 : 0, auto: true });
  // hráz s propustkem přes příkop
  for (const y of [16, 17, 18]) wall(20, y, { thick: 2, high: 1, culvert: y === 17 });
  wall(20, 15, { thick: 2 }); wall(20, 19, { thick: 2 });
  maps.push(map('hradiste', 'Hradiště', 'Dřevo, kámen a cihla ve všech tloušťkách. Klikni na bránu nebo padací most, pošli dělníka na ochoz. Příkopem teče voda propustkem.', {
    seed: 111, level,
    soil: (x, y) => (moat(x, y) || moat(x, y + 1) ? 'j' : 't'),
    sources: [{ x: 5, y: 17, rate: 0.5 }],
    structures,
    forest: scatter(17, 60, (x, y) => y > 30 && x > 7 && x < 33, [...JEHL, ...LIST]),
    units: worker(14, 21),
  }));
}

// 12. Mosty: údolí s řekou, po proudu hluboké 3, 6 a 9 úrovní
{
  const depth = (y) => (y < 17 ? 3 : y < 19 ? 4.5 : y < 26 ? 6 : y < 28 ? 7.5 : 9);
  const level = (x, y) => {
    const d = Math.abs(x - 20);
    const bank = 10;
    const slope = Math.max(0, Math.min(1, (d - 3) / (depth(y) / 2)));
    return Math.round(bank - depth(y) * (1 - slope));
  };
  const bridges = [];
  const structures = [];
  // Zapisuje se první řada mostu; u širokého se výška břehů i pater měří pod prostředním dílkem.
  const ends = (y, rows) => { const flat = (x) => [y, y + rows].every((v) => level(x, v) === 10); let a = 20; let b = 21; while (!flat(a)) a--; while (!flat(b)) b++; return [a, b]; };
  const bridge = (kind, y, rows, tiers, draw = -1, towers = () => []) => {
    const [a, b] = ends(rows === 3 ? y + 1 : y, 1);
    bridges.push({ kind, dir: 0, x: a, y, len: b - a, ha: 5, hb: 5, draw, open: true, tiers, towers: towers(b - a).map(([i, high]) => ({ i, high, open: true })) });
    return [a, b];
  };
  // tři patra: nahoře jen lávka mezi vysokými věžemi
  bridge('velky', 31, 3, 3, -1, (n) => [[0, 1], [n - 1, 1]]);
  // dvě patra: cesta pro povoz, padací díl a nízká věž uprostřed
  bridge('kamenny', 22, 1, 2, 4, () => [[6, 0]]);
  // jedno patro v plné šířce: prostředkem hradba, po stranách cesta; na březích ji drží věže
  const [a, b] = bridge('velky', 13, 3, 1);
  for (let x = a - 1; x <= b; x++) structures.push({ type: 'wall', x, y: 14, kind: 'cihla', thick: 1, high: 0 });
  structures.push({ type: 'tower', x: a - 2, y: 14, kind: 'cihla', size: 0, auto: true }, { type: 'tower', x: b + 1, y: 14, kind: 'cihla', size: 0, auto: true });
  bridge('povozy', 11, 1, 1, -1, () => [[0, 1]]);
  bridge('lavka', 9, 1, 1, -1, (n) => [[n - 1, 0]]);
  // vodní brána v hrázi přes dno údolí
  const dam = [];
  for (let x = 1; x < 39; x++) if (Math.min(level(x, 7), level(x + 1, 7)) < 9) dam.push(x);
  for (const x of dam) if (x !== 20) structures.push(x === 19 ? { type: 'gate', x, y: 7, kind: 'kamen', size: 4, dir: 0, thick: 1, high: 1, open: false, walkway: true } : { type: 'wall', x, y: 7, kind: 'kamen', thick: 1, high: 1 });
  // na hráz se vychází věžemi na březích, přes vrata vede lávka
  for (const x of [dam[0] - 1, dam[dam.length - 1] + 1]) structures.push({ type: 'tower', x, y: 7, kind: 'kamen', size: 0, auto: true });
  maps.push(map('mosty', 'Mosty', 'Velký most v jednom a ve třech patrech, kamenný ve dvou, dřevěný pro povozy a lávka. Kliknutím ovládáš brány mostních věží, padací díl i vodní bránu s lávkou.', {
    seed: 121, level, range: [0, 10],
    soil: (x) => (Math.abs(x + 0.5 - 20) < 3 ? 'j' : 't'),
    sources: [{ x: 20, y: 3, rate: 0.5 }],
    structures, bridges,
    forest: scatter(23, 50, (x, y) => Math.abs(x - 20) > 10 && Math.abs(y - 32) > 3 && Math.abs(y - 14) > 2, [...JEHL, ...LIST]),
    units: worker(11, 19),
  }));
}

// 13. Zahrada: všechny druhy rostlin ve všech velikostech, stavby se střechou i bez ní na zkoušku sněhu
{
  const pond = (x, y) => Math.hypot(x - 30, y - 30);
  const ROWS = [
    ['dub', 'buk', 'lipa', 'javor', 'briza', 'vrba', 'olse', 'jablon', 'tresen', 'jerab'],
    ['smrk', 'jedle', 'borovice', 'modrin', 'tis', 'liska', 'sipek', 'bez', 'trnka', 'dristal'],
  ];
  const trees = [];
  const plant = (x, y, species, size, ox = 0, oy = 0, forest = false) => trees.push({ x, y, tree: { species, size, seed: x * 131 + y * 17 + Math.round(ox * 100), ox, oy, state: 'alive', wet: 0, ...(forest ? { forest } : {}) } });
  ROWS.forEach((row, k) => row.forEach((species, i) => { for (let size = 0; size < 4; size++) plant(3 + k * 11 + size * 2, 4 + i * 3, species, size); }));
  // Vedle největšího solitéru stojí tentýž strom v lesním tvaru.
  ROWS.forEach((row, k) => row.slice(0, k ? 5 : 10).forEach((species, i) => plant(11 + k * 11, 4 + i * 3, species, 3, 0, 0, true)));
  // Lesík v rohu mapy.
  const mix = ['smrk', 'buk', 'borovice', 'dub', 'briza', 'jedle', 'modrin', 'lipa'];
  for (let y = 2; y < 8; y++) for (let x = 29; x < 38; x++) for (let n = 0; n < 3; n++) {
    plant(x, y, mix[(x * 5 + y * 3 + n * 2) % 8], 3 - ((x * 7 + y + n) % 5 === 0 ? 2 : (x + y * 3 + n) % 2), [-0.3, 0.26, 0.03][n], [-0.18, -0.24, 0.3][n], true);
  }
  for (let y = 22; y < 38; y++) for (let x = 22; x < 38; x++) {
    const d = pond(x + 0.5, y + 0.5);
    if (d < 4 || d > 6.4) continue;
    for (let n = 0; n < 3; n++) plant(x, y, x + 0.5 < 30 ? 'rakos' : 'orobinec', (x + y + n) % 4, [-0.28, 0.24, 0.02][n], [-0.2, -0.26, 0.28][n]);
  }
  maps.push(map('zahrada', 'Zahrada čtyř ročních období', 'Všechny druhy rostlin od nejmenší po největší, stromy vpravo v řadě i v lesním tvaru, vzadu lesík. Roční období přepneš v panelu Počasí. V zimě pošli dělníky na procházku a dívej se, jak vyšlapou cestu ve sněhu.', {
    seed: 31,
    level: (x, y) => 1 - 1.6 * Math.max(0, Math.min(1, (6.2 - pond(x, y)) / 2)) + (x > 24 && y < 6 ? 2 : 0),
    range: [-1, 4],
    climate: { temperature: 12, season: 'spring', soaking: false, evaporation: false },
    water: [{ x: 22, y: 22, w: 16, h: 16, level: 0.6 }],
    trees,
    rocks: [{ x: 26, y: 17, amount: 60 }, { x: 27, y: 18, amount: 60 }],
    structures: [
      { type: 'house', x: 26, y: 10 }, { type: 'house', x: 28, y: 13 }, { type: 'house', x: 31, y: 11 },
      { type: 'tower', x: 34, y: 14 }, ...[15, 16, 17, 18].map((y) => ({ type: 'wall', x: 34, y })), { type: 'tower', x: 34, y: 19 },
    ],
    units: [...worker(23, 20), ...worker(25, 20), ...worker(27, 21)],
  }));
}

/**
 * Souvislé porosty po celé mapě. stand(x, y, úroveň, r) vrátí pro čtverec porost
 * { species, chance, count: [od, do], size: [od, do], dense }, nebo null. Na útesech nic neroste.
 */
function woods(seed, size, level, range, stand) {
  const r = rng(seed);
  const at = (x, y) => (x === 0 || y === 0 || x === size || y === size ? 0 : clamp(Math.round(level(x, y)), ...range));
  const out = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const roll = [r(), r(), r()];
    const k = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)];
    if (Math.max(...k) - Math.min(...k) > 2) continue;
    const s = stand(x + 0.5, y + 0.5, (k[0] + k[1] + k[2] + k[3]) / 4, roll[2]);
    if (!s || roll[0] >= s.chance) continue;
    out.push({ x, y, count: s.count[0] + Math.floor(roll[1] * (s.count[1] - s.count[0] + 1)), species: s.species, size: s.size, ...(s.dense ? { dense: true } : {}) });
  }
  return out;
}
/** Hladké zvlnění −1 až 1, ať hranice a svahy nejsou jako podle pravítka. */
const wave = (x, y, k = 1) => (Math.sin(x * 0.31 * k + 1.3) + Math.sin(y * 0.27 * k + x * 0.11 * k) + Math.sin((x - y) * 0.19 * k + 2.1)) / 3;

// 14. Zalesněné svahy: údolí s potokem, stinná strana jehličnatá, slunná listnatá, na okraji solitéry a křoviny
{
  const size = 48;
  const axis = (x) => 24 + 4 * Math.sin(x / 7);
  const side = (x, y) => (y - axis(x)) / Math.hypot(1, (4 / 7) * Math.cos(x / 7));
  const range = [0, 12];
  const level = (x, y) => {
    const d = Math.abs(side(x, y));
    const floor = 5 - (x / size) * 3;
    // Zvlnění svah nikdy neponoří pod dno údolí, jinak by se tam potok rozlil.
    return d < 1.2 ? floor - 1.7 : floor + Math.max(0, Math.min(7.5, Math.max(0, d - 5) * 0.55) + (d > 6 ? wave(x, y) * 1.1 : 0));
  };
  const houses = [[20, 1], [23, -1], [27, 1], [30, -1]].map(([x, s]) => ({ type: 'house', x, y: Math.floor(axis(x) + s * 3.6) }));
  const forest = woods(41, size, level, range, (x, y, h, r) => {
    const s = side(x, y);
    const d = Math.abs(s);
    if (x < 3 || x > size - 3 || y < 2 || y > size - 2) return null;
    if (d < 2) return null;
    if (d < 3) return { species: ['vrba', 'olse', 'olse', 'bez'], chance: 0.22, count: [1, 1], size: [1, 3] };
    if (d < 6.2) return x > 17 && x < 33 ? null : { species: ['dub', 'lipa', 'jablon', 'tresen', 'sipek', 'trnka'], chance: 0.08, count: [1, 1], size: [1, 3] };
    if (d < 7.6) return { species: s < 0 ? ['liska', 'jerab', 'briza', 'bez'] : ['liska', 'trnka', 'sipek', 'javor', 'dristal'], chance: 0.6, count: [1, 2], size: [1, 3] };
    if (h > 9.2) return { species: ['borovice', 'borovice', 'briza', 'dub'], chance: 0.7, count: [1, 2], size: [1, 3], dense: true };
    return { species: s < 0 ? ['smrk', 'smrk', 'smrk', 'jedle', 'jedle', 'modrin'] : ['buk', 'buk', 'dub', 'javor', 'lipa', 'briza'], chance: 0.93, count: [1, 3], size: r < 0.25 ? [0, 1] : [2, 3], dense: true };
  });
  maps.push(map('lesy', 'Zalesněné svahy', 'Údolí s potokem mezi porostlými svahy: na stinné straně smrky a jedle, na slunné buky a duby, na hřebeni borovice. Kraj lesa lemují křoviny.', {
    size, seed: 141, level, range,
    climate: { temperature: 18, soaking: false, evaporation: false },
    sources: [{ x: 4, y: Math.floor(axis(4.5)), rate: 0.5 }],
    forest, structures: houses, units: [...worker(25, 26), ...worker(26, 26)],
  }));
}

// 15. Výšková pásma: od lužního lesa u jezera přes doubravu, bučinu a smrčinu až nad hranici lesa
{
  const size = 48;
  const lake = (x, y) => Math.hypot(x - 37, y - 36);
  const range = [-3, 14];
  const base = (x, y) => 14.6 - Math.hypot(x - 11, y - 10) * 0.46 + wave(x, y) * 0.9;
  // Potok teče od pramene k jezeru, z jezera do moře.
  const brook = (x, y) => { const t = Math.max(0, Math.min(1, ((x - 19) * 13 + (y - 17) * 14) / 365)); return Math.hypot(x - 19 - 13 * t + Math.sin(t * 9) * 1.2, y - 17 - 14 * t); };
  const outlet = (x, y) => (x > 37 ? Math.abs(y - 36) : 9);
  const level = (x, y) => {
    let h = Math.max(1, base(x, y));
    if (brook(x, y) < 1.2) h = Math.max(0, h - 1.7);
    if (outlet(x, y) < 1) h = 0;
    const l = lake(x, y);
    return l < 7 ? Math.min(h, -2.6 + Math.max(0, l - 3) * 0.85) : h;
  };
  const forest = woods(43, size, level, range, (x, y, h, r) => {
    const l = lake(x, y);
    if (x < 2 || y < 2 || x > size - 2 || y > size - 2) return null;
    if (l > 5.4 && l < 6.8 && outlet(x, y) > 2) return { species: ['rakos', 'orobinec', 'rakos'], chance: 0.7, count: [2, 4], size: [1, 3] };
    if (l < 7.2 || brook(x, y) < 2.6 || outlet(x, y) < 2) return null;
    if (x > 33 && x < 42 && y > 21 && y < 28) return null;
    const z = h + wave(x, y, 2.3) * 0.7;
    if (z < 1.7) return { species: ['vrba', 'olse', 'olse', 'bez', 'briza'], chance: 0.5, count: [1, 2], size: [1, 3] };
    if (z < 4.4) return { species: ['dub', 'dub', 'lipa', 'javor', 'briza', 'liska'], chance: 0.8, count: [1, 3], size: r < 0.2 ? [0, 1] : [2, 3], dense: true };
    if (z < 7.4) return { species: ['buk', 'buk', 'buk', 'jedle', 'javor'], chance: 0.85, count: [1, 3], size: r < 0.2 ? [0, 1] : [2, 3], dense: true };
    if (z < 10.2) return { species: ['smrk', 'smrk', 'smrk', 'modrin', 'jedle'], chance: 0.85, count: [2, 3], size: z > 9.2 ? [1, 2] : [2, 3], dense: true };
    // Horní hranice lesa: nízké, rozvolněné stromy, které rostou každý sám.
    if (z < 12) return { species: ['smrk', 'borovice', 'borovice', 'jerab'], chance: 0.55 - (z - 10.2) * 0.22, count: [1, 2], size: [0, 1] };
    return null;
  });
  maps.push(map('pasma', 'Výšková pásma', 'Od jezera k vrcholu se les mění: rákosí a olše, doubrava, bučina, smrčina, zakrslé stromy na horní hranici lesa a holá skála.', {
    size, seed: 151, level, range,
    soil: (x, y) => (lake(x + 0.5, y + 0.5) < 7 ? 'j' : level(x + 0.5, y + 0.5) > 11.6 ? 's' : 't'),
    climate: { temperature: 16, soaking: false, evaporation: false },
    sources: [{ x: 19, y: 17, rate: 0.4 }],
    water: [{ x: 29, y: 28, w: 16, h: 16, level: 0.2 }],
    forest, structures: [{ type: 'house', x: 35, y: 24 }, { type: 'house', x: 38, y: 25 }], units: [...worker(37, 27), ...worker(36, 27)],
  }));
}

// 16. Oáza v poušti: palmy u vody, kaktusy v písku, vpředu vzorník všech druhů po velikostech
{
  const size = 40;
  const pool = (x, y) => Math.hypot((x - 24) * 0.85, y - 13);
  const range = [-2, 6];
  const level = (x, y) => {
    const dune = 1.6 + 1.5 * wave(x, y, 0.9) + 2.6 * Math.max(0, (Math.abs(x - 20) - 13) / 7);
    const p = pool(x, y);
    if (y > 25) return 1;
    return p < 5 ? Math.max(-2, -1.6 + Math.max(0, p - 2) * 0.8) : p < 8 ? 1 : Math.max(1, dune);
  };
  const PALMY = ['kokos', 'datlovnik', 'washingtonie', 'zumara'];
  const KAKTUSY = ['saguaro', 'varhanovec', 'opuncie', 'zlatysud', 'mamilarie'];
  const trees = [];
  [...PALMY, ...KAKTUSY].forEach((species, i) => { for (let s = 0; s < 4; s++) trees.push({ x: 4 + i * 4, y: 28 + s * 2, tree: { species, size: s, seed: 900 + i * 37 + s * 4 + i, ox: 0, oy: 0, state: 'alive', wet: 0, scale: 1 } }); });
  const forest = woods(47, size, level, range, (x, y) => {
    const p = pool(x, y);
    if (y > 25 || x < 2 || y < 2 || x > size - 2) return null;
    if (p > 4.6 && p < 5.6) return { species: ['rakos', 'orobinec'], chance: 0.3, count: [1, 3], size: [1, 2] };
    if (p >= 5.6 && p < 9) return { species: ['datlovnik', 'datlovnik', 'kokos', 'washingtonie', 'zumara'], chance: 0.5, count: [1, 2], size: [1, 3] };
    if (p > 10.5) return { species: ['saguaro', 'saguaro', 'opuncie', 'opuncie', 'varhanovec', 'zlatysud', 'mamilarie'], chance: 0.24, count: [1, 1], size: [0, 3] };
    return null;
  });
  maps.push(map('oaza', 'Oáza v poušti', 'Palmy kolem jezírka a kaktusy v písku. Vpředu je vzorník: čtyři palmy a pět kaktusů od nejmenší velikosti po největší.', {
    size, seed: 161, level, range,
    soil: (x, y) => (pool(x + 0.5, y + 0.5) < 5.5 ? 'j' : pool(x + 0.5, y + 0.5) < 8.5 && y < 25 ? 't' : 'p'),
    climate: { temperature: 34, soaking: false, evaporation: false },
    water: [{ x: 17, y: 7, w: 14, h: 13, level: 0.7 }],
    forest, trees, structures: [{ type: 'house', x: 9, y: 21 }, { type: 'house', x: 12, y: 22 }], units: worker(14, 23),
  }));
}

// 17. Domy: hrad na návrší, město s náměstím a vesnice ve svahu
{
  const size = 44;
  const edge = (x, y, x0, y0, x1, y1) => Math.max(x0 - x, x - x1, y0 - y, y - y1, 0);
  const level = (x, y) => Math.max(6 - Math.max(0, edge(x, y, 14, 5, 31, 14) - 0.5) * 1.4, 2 + Math.max(0, x - 30) * 0.28 + Math.sin(x * 0.5 + y * 0.35) * 0.35 * Math.min(1, Math.max(0, x - 29) / 3));
  const structures = [];
  const r = rng(17);
  // Číslo domu (unit) určuje tvar střechy, okna i střílny; jinak ho přidělí hra. Ve vzorníku a u paláce je vybrané.
  const house = (x, y, style, floors, unit) => structures.push({ type: 'house', x, y, house: { style, floors, ...(unit ? { unit } : {}) } });
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const K = 'kamen', C = 'cihla', H = 'hrazdeni', D = 'drevo';

  // hrad: palác do L s vyšším křídlem uvnitř hradeb
  rect(18, 7, 23, 8, (x, y) => house(x, y, 'hradni', [K, K, K], 5325));
  rect(24, 7, 25, 8, (x, y) => house(x, y, 'hradni', [K, K, K, K, K], 5325));
  rect(18, 9, 19, 11, (x, y) => house(x, y, 'hradni', [K, K], 5325));
  rect(28, 8, 29, 10, (x, y) => house(x, y, 'hradni', [K, H]));
  const wall = { type: 'wall', kind: 'kamen', thick: 1, high: 1 };
  rect(15, 6, 31, 13, (x, y) => {
    if (x > 15 && x < 31 && y > 6 && y < 13) return;
    if ((x === 15 || x === 31) && (y === 6 || y === 13)) structures.push({ type: 'tower', kind: 'kamen', size: 0, x, y });
    else if (x === 23 && y === 13) structures.push({ type: 'gate', kind: 'kamen', thick: 1, high: 1, size: 1, dir: 0, open: true, x, y });
    else if (y === 13 || x === 15 || x === 31 || y === 6) structures.push({ ...wall, x, y });
  });

  // město: dvě řady kolem náměstí a blok s dvorem
  const town = () => { const g = r(); return g < 0.4 ? [K, H, H] : g < 0.6 ? [C, C, H] : g < 0.8 ? [C, C, C, H] : [K, H]; };
  const street = (list) => { let left = 0; let f; for (const [x, y] of list) { if (left-- <= 0) { f = town(); left = Math.floor(r() * 3); } house(x, y, 'mestska', f); } };
  street(Array.from({ length: 12 }, (_, i) => [5 + i, 21]));
  street(Array.from({ length: 12 }, (_, i) => [5 + i, 26]));
  street([22, 23, 24, 25].map((y) => [4, y]));
  street(Array.from({ length: 5 }, (_, i) => [20 + i, 21]));
  street([22, 23, 24].flatMap((y) => [[20, y], [24, y]]));
  street(Array.from({ length: 5 }, (_, i) => [20 + i, 25]));

  // vesnice
  for (const [x, y, w, h, floors] of [[30, 22, 1, 1, [H]], [32, 21, 2, 1, [D]], [35, 23, 1, 2, [K, D]], [31, 25, 1, 1, [K, H]], [33, 26, 2, 1, [H]], [37, 27, 1, 1, [D, D]], [30, 28, 1, 1, [D]], [35, 30, 2, 2, [H]], [32, 30, 1, 2, [H, H]]]) rect(x, y, x + w - 1, y + h - 1, (i, j) => house(i, j, 'vesnicka', floors));
  house(33, 31, 'vesnicka', [H]);

  // vzorník: zástavby zleva, každá od nejnižší po nejvyšší
  [[D], [H], [K], [K, D], [C, H]].forEach((f, i) => house(5 + 2 * i, 38, 'vesnicka', f));
  [[H], [C, H], [K, H, H], [C, C, C, C], [K, K, H, H]].forEach((f, i) => house(16 + 2 * i, 38, 'mestska', f));
  [[C, C], [K, K, K], [K, K, K, K], [K, K, K, K, K]].forEach((f, i) => house(27 + 2 * i, 38, 'hradni', f));

  // vzorník střech: zleva sedlová a polovalbová; stupňovité štíty, vikýře; stanová, za cimbuřím, plochá, valbová se sanktusníkem
  for (const [x, y, w, h, style, floors, unit] of [
    [4, 41, 2, 1, 'vesnicka', [H], 5002], [7, 41, 2, 1, 'vesnicka', [K], 5004],
    [11, 41, 1, 1, 'mestska', [K, C], 5005], [13, 41, 2, 1, 'mestska', [C, C, C], 5006], [16, 41, 3, 1, 'mestska', [K, H], 5015], [20, 41, 2, 1, 'mestska', [C, H], 5026],
    [24, 41, 1, 1, 'hradni', [K, K, K, K], 5040], [26, 40, 2, 2, 'hradni', [K, K, K], 5055], [30, 40, 2, 2, 'hradni', [K, K, K], 5059], [34, 40, 4, 2, 'hradni', [K, K], 5073],
  ]) rect(x, y, x + w - 1, y + h - 1, (i, j) => house(i, j, style, floors, unit));

  const taken = (x, y) => structures.some((s) => Math.abs(s.x - x) < 2 && Math.abs(s.y - y) < 2);
  const forest = [];
  for (let i = 0; i < 260; i++) {
    const [x, y] = [2 + Math.floor(r() * 40), 2 + Math.floor(r() * 40)];
    if (taken(x, y) || (y > 18 && y < 36 && x < 27) || (y > 34 && x < 40) || (x > 13 && x < 32 && y < 20) || forest.some((o) => o.x === x && o.y === y)) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 3), species: r() < 0.4 ? JEHL : LIST });
  }
  maps.push(map('domy', 'Hrad, město a vesnice', 'Tři zástavby na jedné mapě: palác za hradbami, městské řady s náměstím a dvorem a chalupy ve svahu. Vpředu je vzorník: řada podlaží a materiálů a před ní řada střech.', {
    size, seed: 171, level, range: [0, 8],
    soil: (x, y) => (y > 21 && y < 26 && x > 4 && x < 20 ? 'p' : level(x + 0.5, y + 0.5) > 2.6 && level(x + 0.5, y + 0.5) < 5.6 && x < 33 && y < 20 ? 's' : 't'),
    climate: { temperature: 18, soaking: true, evaporation: true },
    forest, structures, units: [...worker(12, 23), ...worker(13, 24)],
  }));
}

// 18. Nádvoří, kostel, domy u hradby a pouštní město
{
  const size = 48;
  const level = (x, y) => (x >= 3 && x <= 15 && (y === 12 || y === 13) ? 0 : 2);
  const structures = [];
  const K = 'kamen', C = 'cihla', H = 'hrazdeni', D = 'drevo', V = 'hlina';
  const house = (x, y, style, floors, unit) => structures.push({ type: 'house', x, y, house: { style, floors, ...(unit ? { unit } : {}) } });
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const ring = (x0, y0, x1, y1, f) => rect(x0, y0, x1, y1, (x, y) => { if (x === x0 || x === x1 || y === y0 || y === y1) f(x, y); });
  const wall = (x, y, kind = K) => structures.push({ type: 'wall', kind, thick: 1, high: 1, x, y });
  const tower = (x, y, kind = K) => structures.push({ type: 'tower', kind, size: 0, x, y });
  const bridge = (x, y, dir, up) => structures.push({ type: 'bridge', x, y, size: up, dir, open: true });

  // hrad s nádvořím: dole padací most přes příkop, nahoře z patra na věž, hradba končí u kostela
  ring(6, 6, 12, 11, (x, y) => house(x, y, 'hradni', y === 6 && (x === 6 || x === 12) ? [K, K, K, K, K] : [K, K, K], 6001));
  bridge(9, 12, 1, 0);
  tower(14, 8); bridge(13, 8, 0, 1);
  for (let x = 15; x <= 18; x++) wall(x, 8);
  rect(19, 7, 22, 8, (x, y) => house(x, y, 'hradni', [C, C, C], 6002));
  house(23, 7, 'hradni', [K, K, K, K, K], 6002);

  // město: domy přilepené z obou stran k hradbě, ulice s prádlem a palác s dvorem
  for (let x = 5; x <= 23; x++) wall(x, 19);
  tower(4, 19); tower(24, 19);
  [[K], [C], [K, H], [C, H], [K, H, H], [C], [K, H], [K]].forEach((f, i) => house(6 + i, 20, 'mestska', f));
  [[C, H], [K], [K, H], [C], [C, C, H]].forEach((f, i) => house(16 + i, 20, 'mestska', f));
  [[K], [K, H], [C], [C], [K, H, H]].forEach((f, i) => house(9 + i, 18, 'mestska', f));
  for (const y of [25, 27, 29]) for (let x = 4; x <= 13; x++) house(x, y, 'mestska', [[K, H, H], [C, C, H], [K, H], [C, C, C]][Math.floor((x - 4) / 3) % 4]);
  ring(16, 24, 21, 29, (x, y) => house(x, y, 'mestska', y === 24 ? [K, C, C] : [K, C]));

  // poušť: palác s arkádami a minaretem, mešita, uličky a hradba z cihel
  ring(29, 5, 34, 10, (x, y) => house(x, y, 'poustni', x === 29 && y === 5 ? [K, K, K, K, K] : [K, K], 6010));
  rect(37, 6, 40, 7, (x, y) => house(x, y, 'poustni', [K, K, K], 6011));
  house(41, 6, 'poustni', [K, K, K, K, K], 6011);
  const kinds = [[V], [V, V], [C, C], [K, K, D], [V, V, D], [C, C, C], [K], [V, V, V, V]];
  [[29, 14, 2, 2], [32, 14, 3, 1], [36, 14, 1, 1], [38, 14, 2, 2], [41, 14, 2, 1], [32, 16, 1, 2], [34, 16, 2, 2], [37, 17, 3, 1], [41, 16, 1, 3], [29, 17, 2, 1]]
    .forEach(([x, y, w, h], i) => rect(x, y, x + w - 1, y + h - 1, (a, b) => house(a, b, 'poustni', kinds[i % kinds.length], 6020 + i)));
  for (const y of [21, 23]) for (let x = 29; x <= 42; x++) if (x !== 36) house(x, y, 'poustni', x < 36 ? [V, V] : [C, C, D]);
  for (let x = 30; x <= 42; x++) wall(x, 28, C);
  tower(29, 28, C); tower(43, 28, C);
  [[V], [V, V], [C], [C, D], [K], [K, K], [V]].forEach((f, i) => house(31 + i, 29, 'poustni', f));
  [[V], [V], [C, C], [V, D]].forEach((f, i) => house(36 + i, 27, 'poustni', f));

  // vzorník: všechny materiály a střechy pouště, vlevo okna domů s jedním a více podlažími
  [[D], [H], [V], [C], [K], [V, V], [C, C, C], [K, K, K, K]].forEach((f, i) => house(29 + 2 * i, 33, 'poustni', f, 6040 + i));
  [[H], [C], [K, H], [K, C], [C, C, C]].forEach((f, i) => house(4 + 2 * i, 33, 'mestska', f, 6050 + i));
  [[C, C], [C, C, C], [K, K, K], [K, K, K, K]].forEach((f, i) => house(15 + 2 * i, 33, 'hradni', f, 6060 + i));

  const r = rng(29);
  const used = (x, y, d) => structures.some((s) => Math.abs(s.x - x) < d && Math.abs(s.y - y) < d);
  const forest = [];
  for (let i = 0; i < 300; i++) {
    const [x, y] = [2 + Math.floor(r() * 44), 2 + Math.floor(r() * 44)];
    if (used(x, y, 2) || (x > 5 && x < 13 && y > 5 && y < 14) || (x > 15 && x < 23 && y > 22 && y < 31) || (x > 24 && x < 28) || (y > 11 && y < 14) || (y > 19 && y < 36 && x < 24) || forest.some((o) => o.x === x && o.y === y)) continue;
    if (x > 27 && r() < 0.6) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 2), species: x > 27 ? ['datlovnik', 'datlovnik', 'washingtonie', 'opuncie'] : LIST });
  }
  maps.push(map('nadvori', 'Nádvoří, kostel a pouštní město', 'Vlevo nahoře hrad s arkádami a padacími mosty a kostel, pod ním domy přilepené k hradbě, ulice s prádlem a palác s dvorem. Vpravo pouštní město s mešitou. Vpředu vzorník.', {
    size, seed: 181, level, range: [0, 6],
    soil: (x) => (x > 26 ? 'p' : 't'),
    climate: { temperature: 24, soaking: true, evaporation: true },
    water: [{ x: 3, y: 12, w: 12, h: 1, level: 1 }],
    forest, structures, units: [...worker(9, 15), ...worker(26, 22)],
  }));
}

// 19. Městské náměstí s podloubím, ulice a všechny druhy cest
{
  const size = 44;
  const level = (x, y) => 2 + Math.round(Math.max(0, 5 - 0.62 * Math.hypot(x - 36, y - 8)));
  const structures = [];
  const K = 'kamen', C = 'cihla', H = 'hrazdeni';
  const house = (x, y, style, floors, unit) => structures.push({ type: 'house', x, y, house: { style, floors, ...(unit ? { unit, big: true } : {}) } });
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const block = (x0, y0, x1, y1, floors, unit) => rect(x0, y0, x1, y1, (x, y) => house(x, y, 'mestska', floors, unit));
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const pave = (code, ...at) => { for (const [x0, y0, x1 = x0, y1 = y0] of at) rect(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), (x, y) => { grid[y][x] = code; }); };

  // velké domy kolem náměstí; poslední z nich je cihlový, takže podloubí nemá
  block(14, 12, 16, 13, [K, H, H], 7001); block(18, 12, 20, 13, [K, C, C], 7002);
  block(12, 14, 13, 16, [K, C], 7003); block(12, 18, 13, 20, [K, H, H], 7004);
  block(22, 14, 23, 20, [K, C, C], 7005);
  block(18, 21, 21, 22, [K, K, C], 7006); block(14, 21, 16, 22, [C, C, H], 7007);
  const row = [[K, H], [C, H], [K, H, H], [C, C, H], [K], [C, C]];
  for (let x = 12; x <= 23; x++) { if (x !== 17) house(x, 24, 'mestska', row[(x * 5) % 6]); house(x, 10, 'mestska', row[(x * 7 + 1) % 6]); }
  for (let y = 12; y <= 22; y++) house(25, y, 'mestska', row[(y * 5 + 2) % 6]);

  // hradba se dvěma branami, cesta jimi prochází
  const gate = (x, y, dir) => structures.push({ type: 'gate', kind: K, x, y, dir, open: true, thick: 1, high: 1, size: 0 });
  rect(8, 7, 28, 27, (x, y) => {
    if (x !== 8 && x !== 28 && y !== 7 && y !== 27) return;
    if (x === 17 && y === 27) gate(x, y, 0);
    else if (x === 8 && y === 17) gate(x, y, 1);
    else structures.push({ type: (x === 8 || x === 28) && (y === 7 || y === 27) ? 'tower' : 'wall', kind: K, thick: 1, high: 1, size: 0, x, y });
  });

  pave('H', [14, 14, 21, 20]);
  pave('R', [11, 11, 24, 11], [11, 23, 24, 23], [11, 11, 11, 23], [24, 11, 24, 23], [17, 12, 17, 13], [12, 17, 13, 17], [17, 21, 17, 22], [9, 17, 10, 17], [17, 24, 17, 26], [16, 16, 19, 18]);

  // venku: vozová od jižní brány k vesnické návsi z bláta, kamenná od západní, pěšina na kopec, prkna podél moře, cihly k domu
  pave('v', [17, 27, 17, 31], [17, 31, 29, 31]);
  pave('B', [30, 29, 33, 32]);
  [[29, 28], [31, 28], [34, 30], [34, 32], [30, 33], [32, 33]].forEach(([x, y]) => house(x, y, 'vesnicka', [H]));
  pave('k', [3, 17, 8, 17], [3, 17, 3, 24], [3, 24, 7, 24]);
  pave('p', [31, 27, 31, 24], [32, 23], [33, 22], [34, 21], [34, 21, 34, 17], [35, 16], [36, 15], [35, 14], [34, 13], [34, 12, 34, 10], [35, 9], [36, 8]);
  pave('d', [35, 21, 41, 21], [41, 21, 41, 27]);
  pave('c', [17, 32, 17, 35], [18, 36], [19, 37], [19, 37, 24, 37], [24, 37, 24, 40]);
  house(20, 36, 'mestska', [C, H]); house(21, 36, 'mestska', [C, H]);

  // vzorník: rovný kus, zatáčka a šikmý kus každé cesty
  ['p', 'v', 'd', 'c', 'k'].forEach((code, i) => { const x = 2 + (i % 3) * 5; const y = 30 + Math.floor(i / 3) * 6; pave(code, [x, y, x + 2, y], [x + 2, y + 1], [x + 1, y + 2], [x, y + 3, x + 1, y + 3]); });

  const r = rng(41);
  const forest = [];
  for (let i = 0; i < 260; i++) {
    const [x, y] = [2 + Math.floor(r() * 40), 2 + Math.floor(r() * 40)];
    if ((x > 6 && x < 30 && y > 5 && y < 29) || structures.some((s) => Math.abs(s.x - x) < 2 && Math.abs(s.y - y) < 2) || grid[y][x] !== '.' || (x < 17 && y > 28) || forest.some((o) => o.x === x && o.y === y)) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 3), species: y < 14 && x > 28 ? JEHL : LIST });
  }
  maps.push(map('namesti', 'Náměstí s podloubím a cesty', 'Uvnitř hradeb náměstí s kočičími hlavami, kolem něj velké domy s podloubím a dlážděné ulice. Cesty vedou branami ven, na kopec, k moři a na blátivou náves. Vlevo dole vzorník cest.', {
    size, seed: 191, level, range: [0, 7],
    climate: { temperature: 18, soaking: true, evaporation: true },
    roads: grid.map((l) => l.join('')),
    forest, structures, units: [...worker(16, 16), ...worker(17, 30)],
  }));
}

// 20. Církevní stavby, hrady navázané na hradby, paláce a omítky; vlevo Evropa, vpravo poušť
{
  const size = 58;
  const K = 'kamen', C = 'cihla', H = 'hrazdeni', V = 'hlina';
  const structures = [];
  const house = (x, y, style, floors, unit, plaster) => structures.push({ type: 'house', x, y, house: { style, floors, ...(unit ? { unit } : {}), ...(plaster ? { plaster } : {}) } });
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const ring = (x0, y0, x1, y1, f) => rect(x0, y0, x1, y1, (x, y) => { if (x === x0 || x === x1 || y === y0 || y === y1) f(x, y); });
  const wall = (x, y, kind = K) => structures.push({ type: 'wall', kind, thick: 1, high: 1, x, y });
  const tower = (x, y, kind = K) => structures.push({ type: 'tower', kind, size: 0, x, y });
  const of = (n, m = K) => Array(n).fill(m);

  // Pětilodní katedrála, trojlodní klášterní kostel s rajským dvorem a kaple
  rect(6, 6, 13, 10, (x, y) => house(x, y, 'gotika', of(4), 7001));
  house(5, 7, 'gotika', of(5), 7001); house(5, 9, 'gotika', of(5), 7001);
  rect(19, 5, 25, 7, (x, y) => house(x, y, 'gotika', of(4), 7002));
  house(18, 6, 'gotika', of(5), 7002);
  for (let y = 8; y <= 13; y++) { house(19, y, 'gotika', of(2), 7002); house(25, y, 'gotika', of(2), 7002); }
  for (let x = 20; x <= 24; x++) house(x, 13, 'gotika', of(2), 7002);
  rect(6, 15, 9, 16, (x, y) => house(x, y, 'gotika', of(3, C), 7003));

  // Hradba, u které stojí hrad, a na jejím konci druhý; kaple má východ na ochoz
  for (let x = 4; x <= 23; x++) wall(x, 21);
  tower(3, 21); tower(17, 21);
  rect(7, 19, 12, 20, (x, y) => house(x, y, 'hradni', of(x < 9 ? 4 : 3), 7004));
  rect(24, 20, 27, 22, (x, y) => house(x, y, 'hradni', of(x === 27 && y === 20 ? 5 : 3), 7005));
  rect(19, 19, 22, 20, (x, y) => house(x, y, 'gotika', of(3), 7006));

  // Pětipatrový palác s dvorem a řady omítnutých domů
  ring(6, 26, 11, 31, (x, y) => house(x, y, 'hradni', of(5), 7010));
  const plasters = ['vapno', 'piskova', 'okr', 'zluta', 'ruzova', 'cihlova', 'zelena', 'modra', 'seda', 'zadna'];
  plasters.forEach((p, i) => { const x = 14 + Math.floor(i / 5) * 6 + (i % 5); house(x, 27, 'mestska', of(3, C), 7020 + i, p); house(x, 30, 'mestska', [K, C, H], 7030 + i, p); });
  plasters.slice(0, 5).forEach((p, i) => house(14 + 2 * i, 34, 'vesnicka', of(1, C), 7040 + i, p));

  // Pouštní mešity: pětilodní se dvěma minarety a trojlodní s dvorem
  rect(35, 6, 42, 10, (x, y) => house(x, y, 'islam', of(4, C), 7101));
  house(34, 6, 'islam', of(5), 7101); house(34, 10, 'islam', of(5), 7101);
  rect(47, 5, 53, 7, (x, y) => house(x, y, 'islam', of(3), 7102));
  house(46, 6, 'islam', of(5), 7102);
  for (let y = 8; y <= 13; y++) { house(47, y, 'islam', of(1), 7102); house(53, y, 'islam', of(1), 7102); }
  for (let x = 48; x <= 52; x++) house(x, 13, 'islam', of(1), 7102);

  for (let x = 33; x <= 53; x++) wall(x, 21, C);
  tower(32, 21, C); tower(54, 21, C);
  rect(37, 18, 43, 20, (x, y) => house(x, y, 'poustni_hrad', x === 37 && y === 18 ? [K, ...of(4, C)] : of(3, C), 7103));

  // Velký palác se dvěma větrnými věžemi, menší s jednou a vesnice
  ring(34, 25, 40, 31, (x, y) => house(x, y, 'poustni', of(y === 25 ? 3 : 2, C), 7110, 'vapno'));
  rect(44, 25, 46, 27, (x, y) => house(x, y, 'poustni', of(2, C), 7111));
  for (let x = 49; x <= 53; x++) for (const y of [25, 28]) house(x, y, 'poustni', of(1 + (x % 3), V), 0, plasters[(x + y) % 9]);
  [[35, 35, 2, 1], [38, 36, 1, 2], [41, 35, 2, 2], [45, 36, 2, 1], [48, 35, 1, 1], [36, 39, 2, 1], [40, 39, 1, 1], [43, 39, 2, 2], [48, 38, 3, 1]]
    .forEach(([x, y, w, h], i) => rect(x, y, x + w - 1, y + h - 1, (a, b) => house(a, b, 'poustni_vesnice', of(1 + (i % 2), V), 7120 + i, i % 3 === 0 ? 'vapno' : undefined)));

  const r = rng(77);
  const forest = [];
  for (let i = 0; i < 260; i++) {
    const [x, y] = [2 + Math.floor(r() * 54), 2 + Math.floor(r() * 54)];
    if (y < 42 && (structures.some((s) => Math.abs(s.x - x) < 3 && Math.abs(s.y - y) < 3) || (y > 3 && y < 34)) || forest.some((o) => o.x === x && o.y === y)) continue;
    if (x > 30 && r() < 0.6) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 2), species: x > 30 ? ['datlovnik', 'washingtonie', 'opuncie'] : LIST });
  }
  // Mozaiková dlažba: náměstí před mešitou, její dvůr a dvůr paláce
  const roads = Array.from({ length: size }, () => Array(size).fill('.'));
  const mosaics = [
    [[34, 11, 43, 15], { net: 'dvanact_ctverce', angle: 60, depth: 2, strap: 0.35, tint: 'isfahan', seed: 3, size: 2 }],
    [[48, 8, 52, 12], { net: 'osm', angle: 65, depth: 2, strap: 0.4, tint: 'fez', seed: 1, size: 1 }],
    [[35, 26, 39, 30], { net: 'deset', angle: 62, depth: 2, strap: 0.35, tint: 'alhambra', seed: 5, size: 1.5 }],
  ].map(([area, design]) => { const tiles = []; rect(...area, (x, y) => { roads[y][x] = 'Z'; tiles.push(y * size + x); }); return { design, tiles }; });
  maps.push(map('kostely', 'Kostely, hrady u hradeb a paláce', 'Vlevo gotická katedrála o pěti lodích, klášter s rajským dvorem, hrady s východy na ochoz a vzorník omítek. Vpravo mešity obložené mozaikami, pouštní hrad u hradby, paláce s větrnými věžemi, mozaiková dlažba a pouštní vesnice.', {
    size, seed: 201, roads: roads.map((r) => r.join('')), mosaics, level: () => 2, range: [0, 6],
    soil: (x) => (x > 30 ? 'p' : 't'),
    climate: { temperature: 24, soaking: true, evaporation: true },
    forest, structures, units: [...worker(15, 24), ...worker(31, 24)],
  }));
}

// 21. Ves, trh a oáza: drobná zástavba, ploty a pole
{
  const size = 60;
  const K = 'kamen', C = 'cihla', H = 'hrazdeni', V = 'hlina';
  const structures = [];
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const house = (x, y, style, floors, unit, plaster) => structures.push({ type: 'house', x, y, house: { style, floors, ...(unit ? { unit } : {}), ...(plaster ? { plaster } : {}) } });
  const block = (x0, y0, x1, y1, style, floors, unit, plaster) => rect(x0, y0, x1, y1, (x, y) => house(x, y, style, floors, unit, plaster));
  const road = (x0, y0, x1, y1, c) => rect(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), (x, y) => { grid[y][x] = c; });

  // Ves podél vozové cesty
  road(3, 14, 28, 14, 'v'); road(15, 4, 15, 28, 'v');
  [[5, 10, 6, 11], [10, 9, 11, 10], [19, 10, 20, 10], [24, 9, 25, 10], [5, 18, 6, 18], [10, 17, 11, 18], [19, 18, 20, 19], [25, 18, 25, 19], [11, 24, 12, 24], [19, 25, 20, 25]]
    .forEach(([a, b, c, d], i) => block(a, b, c, d, 'vesnicka', [[H], [K, H], [C], [H, H], ['drevo']][i % 5], 8000 + i, [undefined, 'vapno', 'okr', undefined, 'ruzova'][i % 5]));

  // Městečko s trhem
  road(6, 38, 23, 50, 'H');
  for (let i = 0; i < 6; i++) { const x = 6 + 3 * i; block(x, 36, x + 2, 37, 'mestska', [K, C, C], 8020 + i); block(x, 51, x + 2, 52, 'mestska', [K, C, H], 8030 + i); }
  for (let i = 0; i < 4; i++) { const y = 38 + 3 * i; block(4, y, 5, y + 2, 'mestska', [C, C, C], 8040 + i); if (i !== 1) block(24, y, 25, y + 2, 'mestska', [K, C, C], 8050 + i); }
  road(24, 41, 31, 43, 'H');

  // Oáza: vesnice s poli, trh s paláci
  road(33, 14, 57, 14, 'p'); road(44, 4, 44, 28, 'p');
  [[36, 10, 37, 11], [40, 9, 41, 9], [48, 10, 49, 11], [53, 9, 54, 9], [36, 18, 37, 18], [40, 17, 40, 18], [48, 18, 49, 19], [53, 17, 54, 18], [47, 24, 48, 24]]
    .forEach(([a, b, c, d], i) => block(a, b, c, d, 'poustni_vesnice', [V, V].slice(0, 1 + (i % 2)), 8060 + i, i % 3 === 1 ? 'vapno' : undefined));
  
  road(36, 38, 52, 49, 'B');
  rect(34, 36, 54, 51, (x, y) => { if ((y < 38 || y > 49) && x % 7 !== 0) house(x, y, 'poustni', [C, C, C].slice(0, 1 + (x % 3)), 8080 + Math.floor(x / 2) + (y > 49 ? 40 : 0)); });
  rect(53, 40, 57, 46, (x, y) => { if (x === 53 || x === 57 || y === 40 || y === 46) house(x, y, 'poustni', [C, C], 8200); });

  const r = rng(93);
  const forest = [];
  for (let i = 0; i < 320; i++) {
    const [x, y] = [2 + Math.floor(r() * 56), 2 + Math.floor(r() * 56)];
    if (grid[y][x] !== '.' || structures.some((s) => Math.abs(s.x - x) < 2 && Math.abs(s.y - y) < 2) || (y > 6 && y < 26 && r() < 0.75) || (y > 34 && y < 54) || forest.some((o) => o.x === x && o.y === y)) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 2), species: x > 31 ? ['datlovnik', 'datlovnik', 'washingtonie', 'opuncie'] : LIST });
  }
  const all = ['voda', 'sezeni', 'pradlo', 'dvur', 'trh', 'zelen', 'ploty', 'pole'];
  maps.push(map('zahrady', 'Ves, trh a oáza', 'Vlevo ves se zahradami, ploty a poli a městečko s trhem, vpravo totéž v poušti. Přepni roční období a pole se změní. Nástrojem Vybavení přidáš další věci nebo necháš oblast vybavit náhodně.', {
    size, seed: 211, level: () => 2, range: [0, 6],
    soil: (x) => (x > 31 ? 'p' : 't'),
    climate: { temperature: 22, soaking: true, evaporation: true },
    roads: grid.map((l) => l.join('')),
    furnish: [{ x0: 1, y0: 1, x1: 31, y1: 58, groups: all, density: 0.8, land: 'evropa' }, { x0: 32, y0: 1, x1: 58, y1: 58, groups: all, density: 0.8, land: 'poust' }],
    forest, structures, units: [...worker(15, 13), ...worker(44, 13)],
  }));
}

// 22. Gotická Plzeň kolem roku 1500 podle tools/plzen.mjs
{
  const size = 114;
  const [ox, oy] = [2, -1];
  const K = 'kamen', C = 'cihla', H = 'hrazdeni';
  const structures = [];
  const r = rng(1295);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const rect = ([x0, y0, x1, y1], f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x + ox, y + oy); };
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const used = new Set();
  const key = (x, y) => y * size + x;
  let unit = 9000;
  const house = (x, y, style, floors, plaster) => { if (used.has(key(x, y))) return; used.add(key(x, y)); structures.push({ type: 'house', x, y, house: { style, floors, unit, ...(plaster ? { plaster } : {}) } }); };

  // hradba, na lomech věže
  const wall = new Set();
  PLZEN.WALL.forEach(([ax, ay], i) => {
    const [bx, by] = PLZEN.WALL[(i + 1) % PLZEN.WALL.length];
    rect([Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)], (x, y) => wall.add(key(x, y)));
  });
  const corner = new Set(PLZEN.WALL.map(([x, y]) => key(x + ox, y + oy)));
  const gates = PLZEN.GATES.map((g) => ({ ...g, x: g.x + ox, y: g.y + oy }));
  for (const t of wall) {
    const [x, y] = [t % size, Math.floor(t / size)];
    const g = gates.find((q) => q.x === x && q.y === y);
    used.add(t);
    structures.push(g ? { type: 'gate', kind: K, x, y, dir: g.out % 2 === 0 ? 1 : 0, open: true, thick: 1, high: 1, size: 1 } : corner.has(t) ? { type: 'tower', kind: K, x, y, size: 1 } : { type: 'wall', kind: K, thick: 1, high: 1, x, y });
  }
  // vzdálenost od města: venku se zaplaví vše, kam se dá dojít od kraje mapy bez hradby
  const out = Array.from({ length: size }, () => Array(size).fill(false));
  const queue = [[0, 0]];
  out[0][0] = true;
  while (queue.length) { const [x, y] = queue.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [i, j] = [x + a, y + b]; if (i >= 0 && j >= 0 && i < size && j < size && !out[j][i] && !wall.has(key(i, j))) { out[j][i] = true; queue.push([i, j]); } } }
  const far = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => {
    if (!out[y][x]) return 0;
    for (let d = 1; d <= 6; d++) for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) if (Math.max(Math.abs(a), Math.abs(b)) === d && x + a >= 0 && y + b >= 0 && x + a < size && y + b < size && !out[y + b][x + a]) return d;
    return 7;
  }));
  const moat = (x, y) => far[y]?.[x] >= 3 && far[y]?.[x] <= 5;
  // Příkop je o dvě úrovně níž; svah má na kraji a voda v něm stojí.
  const level = (x, y) => (moat(x, y) && moat(x - 1, y) && moat(x, y - 1) && moat(x - 1, y - 1) ? 1 : Math.min(3, x, y, size - x, size - y));

  // kostely a kláštery
  for (const c of PLZEN.CHURCHES) {
    unit++;
    c.towers.forEach(([x, y]) => house(x + ox, y + oy, 'gotika', Array(c.spire).fill(K)));
    rect(c.nave, (x, y) => house(x, y, 'gotika', Array(c.floors).fill(K)));
    if (!c.cloister) continue;
    const [x0, y0, x1, y1] = c.cloister;
    rect(c.cloister, (x, y) => {
      if (x === x0 + ox || x === x1 + ox || y === y1 + oy) house(x, y, 'gotika', [K, K]);
      else used.add(key(x, y));
    });
  }

  // bloky: parcely na šířku jednoho až tří čtverců a na hloubku dvou, kolem náměstí o třech patrech
  const [sx0, sy0, sx1, sy1] = PLZEN.SQUARE;
  const plasters = ['vapno', 'vapno', 'piskova', 'okr', 'zluta', 'ruzova', 'cihlova', 'zelena', 'modra', 'seda', undefined];
  for (const [x0, y0, x1, y1] of PLZEN.BLOCKS) {
    const lots = (from, to, tiles) => {
      for (let a = from; a <= to;) {
        let n = Math.min(to - a + 1, 1 + Math.floor(r() * 3));
        if (to - a + 1 - n === 1 && n < 3) n++;
        const lot = [];
        for (let i = a; i < a + n; i++) lot.push(...tiles(i));
        const front = lot.some(([x, y]) => x >= sx0 - 1 && x <= sx1 + 1 && y >= sy0 - 1 && y <= sy1 + 1);
        const floors = front ? [K, pick([C, C, K]), pick([C, C, H])] : pick([[K, C], [K, H], [C, H], [K, C, H], [K, H], [C]]);
        const plaster = floors.includes(C) ? pick(plasters) : undefined;
        unit++;
        lot.forEach(([x, y]) => house(x + ox, y + oy, 'mestska', floors, plaster));
        a += n;
        // občas proluka do dvora, na náměstí nikdy
        if (!front && a < to - 1 && r() < 0.22) a++;
      }
    };
    const deep = Math.min(2, Math.floor((y1 - y0 + 1) / 2));
    const rows = (y, s) => (x) => Array.from({ length: deep }, (_, k) => [x, y + s * k]);
    const cols = (x, s) => (y) => [[x, y], [x + s, y]];
    lots(x0, x1, rows(y0, 1));
    lots(x0, x1, rows(y1, -1));
    if (y1 - y0 >= 2 * deep) { lots(y0 + deep, y1 - deep, cols(x0, 1)); lots(y0 + deep, y1 - deep, cols(x1, -1)); }
  }

  const pave = (code, area) => rect(area, (x, y) => { if (!used.has(key(x, y)) || wall.has(key(x, y))) grid[y][x] = code; });
  PLZEN.STREETS.forEach((s) => pave('R', s));
  pave('H', PLZEN.SQUARE);

  // z bran kamenným mostem s padacím dílem přes příkop a vozovou cestou ven, podél ní předměstí
  const bridges = [];
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (const g of gates) {
    const [dx, dy] = DIR[g.out];
    const at = (d) => [g.x + dx * d, g.y + dy * d];
    const [a, b] = [at(3), at(5)];
    bridges.push({ kind: 'kamenny', dir: g.out % 2, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), len: 3, ha: 1.5, hb: 1.5, draw: g.out < 2 ? 0 : 2, open: true, tiers: 1, towers: [] });
    grid[g.y][g.x] = 'R';
    for (let d = 1; d < 20; d++) {
      const [x, y] = at(d);
      if (x < 4 || y < 4 || x > size - 5 || y > size - 5) break;
      used.add(key(x, y));
      if (d < 3 || d > 5) grid[y][x] = 'v';
      if (d > 7 && d % 3 === 0) for (const s of [-2, 2]) {
        const [hx, hy] = [x + dy * s, y + dx * s];
        if ([0, 1].some((k) => far[hy + dx * Math.sign(s) * k]?.[hx + dy * Math.sign(s) * k] !== 7)) continue;
        unit++;
        const floors = pick([[H], ['drevo'], [H]]);
        for (let k = 0; k < 2; k++) house(hx + dy * Math.sign(s) * k, hy + dx * Math.sign(s) * k, 'vesnicka', floors);
      }
    }
  }

  const forest = [];
  for (let i = 0; i < 900; i++) {
    const [x, y] = [3 + Math.floor(r() * (size - 6)), 3 + Math.floor(r() * (size - 6))];
    if (far[y][x] < 7 || [-1, 0, 1].some((b) => [-1, 0, 1].some((a) => used.has(key(x + a, y + b)))) || Math.sin(x / 7) + Math.cos(y / 6) < 0.3 || forest.some((o) => o.x === x && o.y === y)) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 3), species: LIST });
  }
  maps.push(map('plzen', 'Gotická Plzeň kolem roku 1500', 'Půdorys podle historického modelu města, zjednodušený do pravých úhlů: velké náměstí s kostelem svatého Bartoloměje, domy o třech podlažích, dominikáni u severní a františkáni u jižní hradby, čtyři brány a vodní příkop.', {
    size, seed: 1295, level,
    climate: { temperature: 14, soaking: true, evaporation: false },
    soil: (x, y) => (far[y][x] >= 2 && far[y][x] <= 6 ? 'j' : 't'),
    roads: grid.map((l) => l.join('')),
    water: [{ x: 6, y: 6, w: size - 12, h: size - 12, level: 1.2 }],
    furnish: [
      { x0: 8, y0: 8, x1: size - 9, y1: size - 9, groups: ['voda', 'sezeni', 'pradlo', 'dvur', 'trh', 'zelen', 'ploty'], density: 0.5, land: 'evropa' },
      { x0: 3, y0: 3, x1: size - 4, y1: size - 4, groups: ['pole'], density: 0.6, land: 'evropa' },
    ],
    forest, structures, bridges, units: [...worker(sx0 + ox + 3, sy0 + oy + 3), ...worker(sx0 + ox + 5, sy0 + oy + 3)],
  }));
}

// 23. Domy na mostě a cesty dotažené ke dveřím, mostům a branám
{
  const size = 46;
  const K = 'kamen', C = 'cihla', H = 'hrazdeni', D = 'drevo';
  const structures = [];
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const pave = (code, ...areas) => { for (const [x0, y0, x1 = x0, y1 = y0] of areas) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) grid[y][x] = code; };
  let unit = 9500;
  const house = (style, floors, x0, y0, x1 = x0, y1 = y0) => { unit++; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) structures.push({ type: 'house', x, y, house: { style, floors, unit } }); };
  // řeka v údolí o čtyřech úrovních, vpravo dole příkop kolem dvorce
  const moat = (x, y) => x >= 33 && x <= 43 && y >= 31 && y <= 41 && !(x >= 35 && x <= 41 && y >= 33 && y <= 39);
  const lake = (x, y) => x >= 32 && x <= 42 && y >= 4 && y <= 9;
  const low = (x, y) => moat(x, y) && moat(x - 1, y) && moat(x, y - 1) && moat(x - 1, y - 1);
  // řeka končí před krajem mapy, aby neodtekla do moře
  const river = (y) => y >= 4 && y <= 42;
  const level = (x, y) => (x >= 19 && x <= 27 && river(y) ? 2 : (x === 18 || x === 28) && river(y) ? 4 : low(x, y) || lake(x, y) ? 4 : Math.min(6, 2 * x, 2 * y, 3 * (size - x), 2 * (size - y)));

  // široký most s řadami hrázděných a dřevěných domů a jeden pro povozy s padacím dílem
  const bridges = [
    { kind: 'velky', dir: 0, x: 17, y: 11, len: 12, ha: 3, hb: 3, draw: 10, open: true, tiers: 1, towers: [{ i: 0, high: 1, open: true }] },
    { kind: 'kamenny', dir: 0, x: 17, y: 27, len: 12, ha: 3, hb: 3, draw: 6, open: true, tiers: 2, towers: [] },
    // most, který nikdo nedostavěl, a na jezírku dvě mola a začátek dřevěného mostu
    { kind: 'kamenny', dir: 0, x: 17, y: 34, len: 6, ha: 3, hb: 3, draw: -1, open: true, tiers: 2, towers: [], end: { at: 1, look: 'stavba' } },
    { kind: 'povozy', dir: 1, x: 35, y: 6, len: 4, ha: 3, hb: 3, draw: -1, open: true, tiers: 1, towers: [], end: { at: 0, look: 'molo' } },
    { kind: 'lavka', dir: 1, x: 37, y: 7, len: 3, ha: 3, hb: 3, draw: -1, open: true, tiers: 1, towers: [], end: { at: 0, look: 'molo' } },
    { kind: 'povozy', dir: 0, x: 31, y: 5, len: 3, ha: 3, hb: 3, draw: -1, open: true, tiers: 1, towers: [], end: { at: 1, look: 'stavba' } },
  ];
  pave('p', [35, 10, 35, 11], [37, 10, 37, 11]);
  [[18, 19, [H, H]], [20, 20, [H]], [21, 23, [H, D]], [24, 25, [H, H]]].forEach(([a, b, f]) => house('mestska', f, a, 11, b, 11));
  [[18, 18, [D, D]], [19, 21, [H, H]], [23, 24, [H, D]], [25, 25, [H, H]]].forEach(([a, b, f]) => house('mestska', f, a, 13, b, 13));

  // vlevo městečko: řadové domy podél vozové cesty, za nimi dvůr
  for (let x = 4; x <= 14; x += 2) { house('mestska', [K, C], x, 10, x + 1, 11); house('mestska', x % 4 ? [C, H] : [K, H], x, 13, x + 1, 13); }
  pave('k', [3, 12, 16, 12]);
  // pěšiny ve dvoře: kam dojdou, tam má dům zadní dvířka
  pave('p', [8, 14, 8, 15], [12, 14, 12, 15], [13, 15]);
  for (const x of [4, 14]) house('mestska', [C, H], x, 14, x + 1, 16);
  house('mestska', [K, C], 6, 16, 9, 16); house('mestska', [K, H], 10, 16, 13, 16);

  // vlevo dole ves: každá cesta končí u dveří, dům na rozcestí má dvoje
  pave('v', [3, 27, 16, 27], [9, 27, 9, 36]);
  house('vesnicka', [H], 5, 24, 6, 24); pave('p', [5, 25, 5, 26]);
  house('vesnicka', [D], 12, 24, 12, 25); pave('p', [12, 26]);
  house('vesnicka', [H], 11, 30, 12, 31); pave('p', [10, 30]); pave('p', [12, 32, 12, 35], [9, 35, 11, 35]);
  house('vesnicka', [H, H], 6, 31, 7, 31); pave('p', [8, 31]);
  house('vesnicka', [D], 9, 37, 10, 37);
  house('vesnicka', [H], 5, 29); // cesta kolem něj vede o čtverec dál, ale pěšina až k němu
  pave('p', [5, 28]);

  // vpravo dvorec za příkopem: padací most, brána a věž, k jejímž dveřím vede pěšina
  for (let x = 35; x <= 41; x++) for (let y = 33; y <= 39; y++) if (x === 35 || x === 41 || y === 33 || y === 39) {
    const corner = (x === 35 || x === 41) && (y === 33 || y === 39);
    structures.push(x === 35 && y === 36 ? { type: 'gate', kind: D, x, y, dir: 1, open: true, thick: 1, high: 0, size: 0 } : { type: corner ? 'tower' : 'wall', kind: D, thick: 1, high: 0, size: 0, x, y });
  }
  bridges.push({ kind: 'povozy', dir: 0, x: 33, y: 36, len: 2, ha: 3, hb: 3, draw: 1, open: true, tiers: 1, towers: [] });
  house('vesnicka', [H], 38, 35, 39, 35);
  pave('v', [29, 27, 31, 27], [31, 27, 31, 36], [31, 36, 32, 36], [36, 36, 38, 36]);
  structures.push({ type: 'tower', kind: K, x: 34, y: 24, size: 1 });
  pave('p', [34, 25, 34, 27], [32, 27, 33, 27]);
  // na druhém břehu cesta od širokého mostu ke statku a kapli
  pave('k', [29, 12, 38, 12], [38, 13, 38, 17]);
  house('vesnicka', [H, H], 39, 11, 40, 12);
  house('hradni', [K, K], 37, 18, 39, 19);
  house('vesnicka', [D], 33, 14, 34, 14); pave('p', [33, 13]);

  maps.push(map('podmosti', 'Domy na mostě a cesty ke dveřím', 'Nahoře široký most s hrázděnými a dřevěnými domy na krajích a městská ulice, která sahá až ke zdem. Na jezírku mola a na řece nedostavěný most. Dole ves, kde má každý dům dveře tam, kam k němu dojde cesta, a dvorec za padacím mostem.', {
    size, seed: 231, level, range: [0, 10],
    climate: { temperature: 18, soaking: false, evaporation: false },
    soil: (x, y) => ((x >= 18 && x <= 27 && y >= 3 && y <= 42) || moat(x, y) || (x >= 31 && x <= 42 && y >= 3 && y <= 9) ? 'j' : 't'),
    water: [{ x: 18, y: 3, w: 10, h: 40, level: 3.4 }, { x: 33, y: 31, w: 11, h: 11, level: 5 }, { x: 31, y: 3, w: 12, h: 7, level: 5.4 }],
    roads: grid.map((l) => l.join('')),
    structures, bridges, units: worker(6, 27),
  }));
}

// Palác s průjezdem, kůlny, nové vybavení a čas, který plyne: podvečer, kdy se rozsvěcí okna
{
  const size = 50;
  const [K, C, H, D] = ['kamen', 'cihla', 'hrazdeni', 'drevo'];
  const structures = [];
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const pave = (code, x0, y0, x1 = x0, y1 = y0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = code; };
  const house = (style, floors, x0, y0, x1 = x0, y1 = y0, extra = {}) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) structures.push({ type: 'house', x, y, house: { style, floors, ...extra } }); };
  const clutter = {};
  const put = (kind, x, y, slot = 4) => { (clutter[kind] ??= []).push(x, y, slot); };
  const pool = (kind, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(kind, x, y); };
  const fields = Array.from({ length: size }, () => Array(size).fill('.'));
  const sow = (code, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fields[y][x] = code; };

  // Hrad kolem nádvoří: průjezd si najde sám u cesty.
  for (let y = 4; y <= 11; y++) for (let x = 4; x <= 13; x++) if (x === 4 || x === 13 || y === 4 || y === 11) house('hradni', (x === 4 || x === 13) && y === 4 ? [K, K, K, K, K] : [K, K, K], x, y, x, y, { quoins: true });
  pave('R', 5, 5, 12, 10);
  pool('nadrz_gotika', 8, 7, 9, 8);
  put('socha_rytir', 6, 6); put('socha_lev', 11, 6, 7);

  // Náměstí s velkým palácem, řadou domů a kůlnami.
  pave('R', 4, 14, 24, 24);
  house('mestska', [K, C, C], 26, 14, 29, 19, { big: true, quoins: true, tall: true, plaster: 'okr' });
  structures.find((o) => o.x === 26 && o.y === 16).house = { style: 'mestska', floors: [K, C, C], big: true, quoins: true, tall: true, plaster: 'okr', doors: [{ d: 2, k: 0, kind: 'vrata' }] };
  house('mestska', [K, C, H], 5, 25, 7, 25); house('mestska', [K, K, C], 8, 25, 9, 25); house('mestska', [K, H, H], 10, 25, 12, 25); house('mestska', [C, C, H], 13, 25, 15, 25, { doors: [{ d: 3, k: 2, kind: 'vrata' }] });
  house('mestska', [K, C], 16, 25, 18, 25); house('mestska', [K, C, H], 19, 25, 21, 25);
  house('mestska', [D], 6, 26, 7, 26); house('mestska', [D], 11, 26); house('mestska', [D], 17, 26, 18, 26);
  put('morovy_sloup_velky', 14, 19); put('nadrz_gotika', 9, 18); put('morovy_sloup_trojice', 20, 17); put('socha_madona', 7, 22); put('krucifix_zlaceny', 21, 22);
  for (const [x, y] of [[5, 16], [11, 15], [17, 15], [23, 15], [23, 21], [11, 23], [17, 23]]) put('lucerna', x, y, 3);
  put('stanek', 13, 22); put('stanek', 16, 22, 6);
  // Městská zeď, o ni se zevnitř opírají kůlny.
  for (let x = 4; x <= 24; x++) structures.push({ type: 'wall', x, y: 30, kind: 'kamen', thick: 1, high: 1 });
  house('mestska', [D], 6, 29, 8, 29); house('mestska', [D], 13, 29, 14, 29); house('mestska', [D], 19, 29);
  pave('p', 4, 28, 24, 28);

  // Ves: obilí, sušáky, milíře u lesa a kříže u cesty.
  pave('v', 4, 36, 30, 36);
  house('vesnicka', [H], 7, 34, 8, 34); house('vesnicka', [D], 9, 34); house('vesnicka', [K, H], 14, 34, 15, 34); house('vesnicka', [D], 20, 34, 21, 34); house('vesnicka', [H, H], 25, 34, 26, 34);
  sow('p', 5, 39, 10, 43); sow('p', 13, 39, 18, 43);
  put('susak_sena', 21, 40); put('susak_sena', 23, 40, 5); put('susak_strecha', 21, 42); put('susak_strecha', 24, 42); put('seno', 26, 41);
  put('milir', 30, 41); put('milir', 32, 43); put('milir_otevreny', 33, 40);
  put('krucifix', 12, 37, 6); put('krucifix_kamen', 22, 37, 6); put('kriz_smirci', 29, 38);

  // Pouštní palác se zahradou a spojenými bazény.
  for (let y = 24; y <= 31; y++) for (let x = 35; x <= 45; x++) if (x === 35 || x === 45 || y === 24 || y === 31) house('poustni_hrad', [C, C, C], x, y);
  pave('H', 36, 25, 44, 30);
  pool('bazen_islam', 38, 27, 42, 28);
  pave('H', 34, 14, 46, 22);
  pool('bazen_islam', 37, 16, 43, 16); pool('bazen_islam', 40, 17, 40, 20); put('kasna_hvezda', 36, 20); put('fontana', 44, 20);
  house('poustni', [C, C, C], 36, 9, 41, 11, { big: true }); house('poustni', [D], 42, 10, 42, 11);

  const sand = (x, y) => x >= 33 && y >= 7 && y <= 33;
  maps.push(map('palace', 'Paláce, kůlny a noc', 'Podvečer, čas plyne a za chvíli se rozsvítí okna. Hrad s průjezdem na nádvoří, městský palác s okny přes dvě patra, kůlny opřené o domy a hradbu, kašny a bazény přes víc čtverců a ves se sušáky a milíři.', {
    size, seed: 77, level: () => 1, range: [0, 5],
    climate: { temperature: 20, soaking: false, evaporation: false, season: 'summer', time: 17.5, flows: true },
    soil: (x, y) => (sand(x, y) ? 'p' : 't'),
    roads: grid.map((l) => l.join('')), fields: fields.map((l) => l.join('')), clutter,
    forest: scatter(78, 60, (x, y) => y >= 38 && x >= 28 && Math.hypot(x - 32, y - 41) > 3.5, LIST),
    structures, units: worker(16, 20),
  }));
}

// Mlýny u řeky a na návrší, vesnická řemesla, domy na kanálech
{
  const size = 52;
  const [K, C, H, D, M] = ['kamen', 'cihla', 'hrazdeni', 'drevo', 'hlina'];
  const structures = [];
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const pave = (code, x0, y0, x1 = x0, y1 = y0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = code; };
  const house = (style, floors, x0, y0, x1 = x0, y1 = y0, extra = {}) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) structures.push({ type: 'house', x, y, house: { style, floors, ...extra } }); };
  const river = (x, y) => x >= 9 && x <= 11 && y >= 4;
  const canal = (x, y) => (x >= 36 && x <= 38 && y >= 4 && y <= 20) || (x >= 36 && x <= 48 && y >= 11 && y <= 13);
  const pond = (x, y) => x >= 26 && x <= 30 && y >= 22 && y <= 25;
  const clutter = {};
  const put = (kind, slot, ...at) => { for (const [x, y] of at) (clutter[kind] ??= []).push(x, y, slot); };
  const level = (x, y) => (pond(x, y) ? 2 : river(x, y) ? (y < 9 ? 5 : y > 40 ? 0 : y > 34 ? 1 : 2) : canal(x, y) ? 2 : y < 9 && x > 4 && x < 16 ? 7 : 4);

  // Vodní mlýny: evropský na východním břehu, pouštní s velkou norií naproti po proudu.
  house('vesnicka', [K, H], 11, 13, 12, 14);
  // Druhý mlýn níž po proudu se napojí na náhon prvního.
  house('vesnicka', [K, D], 11, 16, 12, 17);
  house('poustni_vesnice', [M], 7, 29, 8, 30);
  // Větrné mlýny stojí stranou od ostatních.
  house('vesnicka', [K, D], 21, 8); house('vesnicka', [H], 22, 8, 23, 8);
  house('poustni_vesnice', [C, M], 4, 40); house('poustni_vesnice', [M], 4, 41, 5, 41);

  // Ves s řemesly podél cesty.
  pave('v', 13, 20, 30, 20);
  house('vesnicka', [K], 14, 19, 15, 19);
  house('vesnicka', [C], 18, 19, 19, 19);
  house('vesnicka', [D], 22, 18, 24, 19, { big: true });
  house('vesnicka', [D], 14, 21, 15, 21, {}); house('vesnicka', [K, D], 18, 21, 19, 21);
  house('vesnicka', [C, H], 23, 21, 24, 21);
  house('vesnicka', [K, D], 11, 24, 12, 24);
  house('vesnicka', [H], 27, 18, 27, 19);
  pave('p', 5, 34, 7, 34);
  house('poustni_vesnice', [C], 3, 33, 4, 33, { craft: 'hrncir' }); house('poustni_vesnice', [M], 3, 36, 4, 36, { craft: 'barvir' });

  // Evropské domy na kanálech, za nimi ulice a náměstí.
  let unit = 9000; // sousední domy mají vlastní čísla, aby nesplynuly
  const row = (list) => { for (const [f, x0, y0, x1, y1, plaster, extra] of list) house('mestska', f, x0, y0, x1, y1, { big: true, plaster, unit: ++unit, ...extra }); };
  pave('R', 33, 4, 33, 20); pave('R', 40, 5, 47, 8);
  // Vlevo Benátky z kamene a hrázdění, vpravo sever z cihel.
  row([[[K, H, H], 34, 4, 35, 5, 'okr'], [[K, H], 34, 6, 35, 7, 'ruzova'], [[K, K, H], 34, 8, 35, 10, 'zluta', { craft: 'hostinec' }], [[K, H], 34, 11, 35, 12, 'vapno'], [[K, K, H], 34, 13, 35, 15, 'cihlova'], [[K, H, H], 34, 16, 35, 17, 'piskova', { craft: 'rybar' }], [[K, K], 34, 18, 35, 19, 'zelena']]);
  row([[[K, C, C], 38, 4, 39, 6], [[C, C, C, C], 38, 7, 39, 10], [[C, C, C], 40, 9, 42, 10, undefined, { craft: 'lekarnik' }], [[K, C], 43, 9, 44, 10, undefined, { craft: 'pekar' }], [[C, C, C], 45, 9, 47, 10, undefined, { craft: 'vinar' }]]);
  // Naproti arabské nábřeží.
  pave('H', 40, 15, 48, 16);
  const quay = (f, x0, y0, x1, y1, plaster) => house('poustni', f, x0, y0, x1, y1, { big: true, plaster, unit: ++unit });
  quay([K, H, H], 38, 13, 39, 15, 'vapno'); quay([K, H], 40, 13, 41, 14, 'okr'); quay([C, C, C], 42, 13, 44, 14, 'piskova'); quay([C, C], 45, 13, 47, 14, 'vapno'); quay([C, C, C], 38, 16, 39, 18, 'ruzova');

  // Řemeslná ulice: každé městské řemeslo ve stavbě, která mu podle pravidel patří. Na konci městská brána a u ní kovář.
  pave('R', 15, 28, 46, 28);
  const trade = (craft, f, x0, y0, x1, plaster, extra = {}) => house('mestska', f, x0, y0, x1, 27, { craft, plaster, unit: ++unit, ...extra });
  trade('hostinec', [K, C], 16, 26, 17, 'zluta', { big: true }); trade('lekarnik', [K, C, C], 19, 27, 20, 'vapno'); trade('krejci', [C, H, H], 22, 27, 23, 'ruzova');
  trade('vinar', [K, H], 25, 27, 27, 'okr'); trade('zamecnik', [K, C], 29, 27, 30, 'piskova'); trade('pekar', [C, H], 32, 27, 33, 'vapno');
  trade('svec', [H], 35, 27, 36, 'zelena'); trade('lazebnik', [C], 38, 27, 39, 'cihlova'); trade('podkovar', [K, H], 41, 27, 42, 'okr');
  for (let y = 25; y <= 31; y++) structures.push({ type: y === 28 ? 'gate' : 'wall', x: 45, y });

  // Lodě a mola z vybavení.
  put('molo_prkna', 4, [47, 11], [48, 11]); put('clun', 4, [44, 12]); put('gondola', 5, [36, 20]); put('plachetnice', 4, [47, 13]); put('kuly_pruhovane', 4, [37, 20]); put('jerab', 7, [40, 8]); put('pramice', 4, [28, 24]);
  // Ležení za městem: šlechtické stany, jurta, velký arabský stan a řady vojáků.
  pave('v', 34, 38, 46, 38);
  put('stan_gotika', 4, [36, 36], [37, 36], [38, 36], [37, 35], [41, 36], [43, 36], [44, 36]);
  put('stan_arab', 4, [35, 41], [36, 41], [35, 42], [36, 42], [39, 41], [40, 41], [41, 41], [41, 42], [44, 41]);
  for (let x = 24; x <= 30; x += 2) { put('stan_acko', 4, [x, 35]); put('stan_acko', 6, [x, 41]); }
  put('stan_maly_arab', 4, [38, 44], [40, 44], [42, 44]);
  put('pokryvky', 4, [25, 38], [29, 38], [31, 39]); put('ohniste', 4, [27, 37]); put('ohen_kotlik', 4, [25, 39]); put('vatra', 4, [32, 38]); put('ohniste', 4, [38, 42]);
  put('kos_ohen', 3, [40, 38], [35, 38]); put('pochoden', 1, [37, 38], [43, 38], [45, 38]);

  const sand = (x, y) => (x < 9 && y >= 25) || (x >= 33 && y >= 39 && y <= 46) || (x >= 38 && y >= 13 && y <= 21);
  maps.push(map('mlyny', 'Mlýny, řemesla, domy na vodě a tábor', 'U řeky dva vodní mlýny na společném náhonu od vodopádu a velká noria, na návrší a v poušti větrné mlýny. Ve vsi a v řemeslné ulici má každé řemeslo svou stavbu. Na vesnickém rybníku kotví pramice. Vpravo domy na kanálech: benátské z kamene a hrázdění s gondolami, severské z cihel s nákladními čluny a arabské se schody do vody. Dole ležení se šlechtickými stany, jurtou a řadami vojáků.', {
    size, seed: 301, level, range: [0, 10],
    climate: { temperature: 20, soaking: false, evaporation: false },
    soil: (x, y) => (sand(x, y) ? 'p' : (x >= 8 && x <= 11) || (x >= 35 && y <= 21) ? 'j' : 't'),
    sources: [{ x: 9, y: 5, rate: 0.4 }, { x: 10, y: 5, rate: 0.4 }],
    water: [{ x: 8, y: 9, w: 4, h: 19, level: 3.4 }, { x: 8, y: 28, w: 4, h: 6, level: 2.8 }, { x: 8, y: 34, w: 4, h: 6, level: 1.8 }, { x: 8, y: 40, w: 4, h: 8, level: 1 }, { x: 8, y: 3, w: 4, h: 5, level: 5.4 }, { x: 35, y: 3, w: 4, h: 18, level: 3.3 }, { x: 36, y: 10, w: 13, h: 4, level: 3.3 }, { x: 25, y: 21, w: 6, h: 5, level: 3.4 }],
    roads: grid.map((l) => l.join('')),
    clutter,
    forest: scatter(302, 60, (x, y) => y >= 32 && x >= 15 && !(x >= 23 && y >= 34 && y <= 46), LIST),
    structures, units: worker(16, 20),
  }));
}

// Lodžie vyříznuté do domů všech zástaveb, ohně na hradbách a látkové pavilony
{
  const size = 44;
  const [K, C, H, D, M] = ['kamen', 'cihla', 'hrazdeni', 'drevo', 'hlina'];
  const structures = [];
  const clutter = {};
  const put = (kind, slot, ...at) => { for (const [x, y] of at) (clutter[kind] ??= []).push(x, y, slot); };
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const pave = (code, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = code; };
  let unit = 12000;
  /** Dům s výřezy: [x0, y0, x1, y1, podlaží, tvar?, doplňky?] v souřadnicích domu. */
  const house = (style, floors, x0, y0, w, h, cuts = [], extra = {}) => {
    unit++;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const own = cuts.filter(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d).map(([, , , , k, look, extras]) => ({ k, ...(look ? { look } : {}), ...(extras ? { extras } : {}) })).sort((a, b) => a.k - b.k);
      structures.push({ type: 'house', x: x0 + x, y: y0 + y, house: { style, floors, unit, ...(own.length ? { cuts: own } : {}), ...extra } });
    }
  };
  // Město: průčelí s oblouky, radnice na sloupech, hrázděný dům s pavlačí a nárožní lodžie.
  house('mestska', [K, C, C], 4, 5, 4, 3, [[1, 2, 2, 2, 1, 'oblouky', ['kvetiny', 'lucerna']], [3, 2, 3, 2, 0, 'oblouky', ['lucerna']]], { big: true, plaster: 'okr' });
  house('mestska', [K, C, C], 10, 5, 3, 3, [[0, 0, 2, 2, 0, 'oblouky', ['lucerna']], [1, 2, 1, 2, 1, 'sloupky', ['balkon', 'kvetiny']]], { big: true, plaster: 'vapno' });
  house('mestska', [K, H, H], 15, 5, 3, 2, [[0, 1, 1, 1, 1, 'tramy', ['balkon', 'kvetiny']]], { big: true });
  house('mestska', [K, C, C, C], 20, 5, 3, 3, [[2, 2, 2, 2, 1, 'lomene', ['balkon', 'lucerna']], [2, 2, 2, 2, 2, 'lomene', ['balkon']]], { big: true, plaster: 'cihlova' });
  pave('H', 4, 8, 22, 10);
  // Ves: zápraží a podsíň.
  house('vesnicka', [D, D], 26, 6, 3, 2, [[0, 1, 1, 1, 0, 'tramy', ['posezeni']]]);
  house('vesnicka', [K, H], 31, 6, 3, 2, [[1, 1, 1, 1, 0, 'oblouky', ['posezeni', 'lucerna']]]);
  house('vesnicka', [H, H], 36, 6, 2, 2, [[1, 1, 1, 1, 0]]);
  pave('v', 25, 9, 39, 9);
  // Hradní palác: krytá chodba dole, kružby v patře.
  house('hradni', [K, K, K, K], 4, 14, 5, 3, [[1, 2, 3, 2, 0, 'oblouky', ['lucerna']], [1, 2, 2, 2, 2, 'lomene', ['balkon']], [4, 2, 4, 2, 2, 'sloupky']]);
  house('hradni', [K, K, K], 12, 14, 3, 3, [[0, 2, 0, 2, 1, 'lomene', ['zavesy']], [2, 1, 2, 2, 1, 'oblouky', ['posezeni']]]);
  // Poušť: palác s podkovami a sloupem uprostřed, mříže, vesnický dům a palácová pevnost.
  house('poustni', [C, C, C], 20, 14, 4, 3, [[1, 2, 2, 2, 1, 'podkovy', ['zavesy', 'posezeni', 'lucerna']], [3, 2, 3, 2, 0, 'osli', ['lucerna']]], { big: true });
  house('poustni_vesnice', [M, M], 26, 15, 3, 2, [[0, 1, 1, 1, 0, 'tramy', ['posezeni', 'zavesy']]]);
  house('poustni_hrad', [C, C, C], 31, 14, 4, 4, [[2, 2, 3, 3, 0, 'podkovy', ['lucerna', 'posezeni']], [0, 3, 0, 3, 1, 'mriz', ['balkon']], [1, 3, 1, 3, 1, 'osli', ['zavesy']]]);
  house('poustni', [C, D, D], 37, 15, 3, 2, [[1, 1, 2, 1, 1, 'mriz', ['balkon']]], { big: true });
  pave('H', 20, 18, 30, 20); pave('H', 31, 19, 40, 20);

  // Tvrz s ohni na ochozech, věžích i bráně.
  const [x0, y0, x1, y1] = [4, 24, 18, 36];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
    const corner = (x === x0 || x === x1) && (y === y0 || y === y1);
    if (corner) structures.push({ type: 'tower', x, y, kind: 'kamen', size: 0, roof: false });
    else if (x === 11 && y === y1) structures.push({ type: 'gate', x, y, kind: 'kamen', thick: 2, high: 1, dir: 0 });
    else structures.push({ type: 'wall', x, y, kind: 'kamen', thick: 2, high: 1 });
  }
  for (const x of [6, 9, 13, 16]) { put('pochoden_hradba', 1, [x, y1]); put('pochoden_hradba', 3, [x, y0]); }
  for (const y of [27, 33]) { put('pochoden_hradba', 2, [x0, y]); put('pochoden_hradba', 0, [x1, y]); }
  put('kos_hradba', 2, [x0, 30]); put('kos_hradba', 0, [x1, 30]); put('kos_hradba', 3, [11, y0]); put('kos_hradba', 1, [11, y1], [x0, y1], [x1, y1]); put('kos_hradba', 3, [x0, y0], [x1, y0]);
  house('hradni', [K, K, K], 9, 28, 4, 3, [[1, 2, 2, 2, 0, 'lomene', ['lucerna']], [1, 2, 1, 2, 1, 'lomene', ['balkon']]]);
  pave('v', 11, 37, 11, 39); pave('v', 11, 39, 38, 39);
  // Ležení: dva pavilony a obyčejné stany kolem.
  for (const [a, b] of [[23, 26], [31, 29]]) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) put('stan_gotika', 4, [a + x, b + y]);
  put('stan_gotika', 4, [24, 32], [28, 34], [29, 34], [36, 27], [36, 33]);
  put('ohniste', 4, [28, 30]); put('kos_ohen', 3, [27, 27], [35, 30]); put('pochoden', 1, [24, 36], [30, 36], [36, 36]);

  const sand = (x, y) => x >= 19 && y >= 13 && y <= 21;
  maps.push(map('lodzie', 'Lodžie, ohně na hradbách a pavilony', 'Domy všech zástaveb s vyříznutými bloky: lodžie, podsíně, nároží na sloupech a radnice na pilířích. Vlevo dole tvrz s pochodněmi a koši na ohnivé šípy, vpravo dva látkové pavilony z devíti šlechtických stanů. Vyzkoušej nástroj Lodžie.', {
    size, seed: 401, level: () => 1, range: [0, 5],
    climate: { temperature: 20, soaking: false, evaporation: false },
    soil: (x, y) => (sand(x, y) ? 'p' : 't'),
    roads: grid.map((l) => l.join('')), clutter,
    forest: scatter(402, 40, (x, y) => (x < 3 || y < 4 || x > 40) && x > 0, LIST),
    structures, units: worker(16, 21),
  }));
}

// 27. Kaple a hliněné mešity: každý materiál ve třech druzích
{
  const size = 60;
  const K = 'kamen', H = 'hrazdeni', V = 'hlina', D = 'drevo';
  /** Totéž rozptylové číslo jako src/sim/hash.ts, aby šlo vybrat číslo stavby s daným druhem. */
  const hash = (...n) => {
    let h = 2166136261;
    for (const v of n) { h = Math.imul(h ^ Math.round(v * 1000), 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; }
    return (h >>> 0) / 4294967296;
  };
  let next = 9500;
  const unitFor = (salt, kind) => { do next++; while (Math.floor(hash(next, salt) * 3) !== kind); return next; };
  const structures = [];
  const grid = Array.from({ length: size }, () => Array(size).fill('.'));
  const rect = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(x, y); };
  const block = (x0, y0, x1, y1, style, floors, unit) => rect(x0, y0, x1, y1, (x, y) => structures.push({ type: 'house', x, y, house: { style, floors, unit } }));
  const n = (m, k) => Array(k).fill(m);
  // Po řádcích dřevo, hrázdění a vepřovice, v každém tři druhy: kaplička, kaple, kostelík s věží.
  [D, H, V].forEach((m, row) => {
    const y = 4 + row * 11;
    for (const kind of [0, 1, 2]) {
      const x = 4 + kind * 9;
      block(x, y, x, y, 'gotika', [m], unitFor(151, kind));
      block(x + 3, y, x + 5, y, 'gotika', [m, m], unitFor(151, kind));
      const u = unitFor(151, kind);
      block(x, y + 4, x, y + 4, 'gotika', m === D ? [K, m, m] : m === H ? [K, m, m, m] : n(m, 4), u);
      block(x + 1, y + 4, x + 4, y + 5, 'gotika', kind === 1 ? [K, m] : [m, m], u);
    }
    rect(3, y + 2, 29, y + 2, (a, b) => { grid[b][a] = 'p'; });
  });
  // Dole velké trojlodní kaple a klášter s rajským dvorem.
  [[4, D, 2], [13, H, 0], [22, V, 2]].forEach(([x, m, kind]) => { const u = unitFor(151, kind); block(x, 38, x + 4, 40, 'gotika', n(m, m === D ? 2 : 3), u); if (kind !== 2) block(x - 1, 39, x - 1, 39, 'gotika', [K, m, m, m], u); });
  { const u = unitFor(151, 1); block(5, 46, 10, 47, 'gotika', [K, H], u); rect(5, 48, 10, 52, (x, y) => { if (x === 5 || x === 10 || y === 52) structures.push({ type: 'house', x, y, house: { style: 'gotika', floors: [H], unit: u } }); }); }
  // Vpravo hliněné mešity a ves pod nimi.
  for (const kind of [0, 1, 2]) {
    const y = 4 + kind * 13;
    const u = unitFor(161, kind);
    block(35, y, 40, y + 3, 'islam', n(V, 2), u);
    if (kind !== 1) block(41, y + 1, 41, y + 1, 'islam', n(V, 4), u);
    block(45, y, 46, y + 1, 'islam', [V], unitFor(161, kind));
    block(49, y, 51, y + 1, 'islam', n(V, 3), unitFor(161, kind));
    for (let i = 0; i < 5; i++) block(35 + i * 4, y + 7, 36 + i * 4, y + 7 + (i % 2), ['poustni_vesnice', 'poustni', 'poustni_hrad'][kind], n(V, kind === 0 ? 1 : 2 + (i % 2)), 9900 + kind * 10 + i);
    rect(34, y + 5, 54, y + 5, (a, b) => { grid[b][a] = 'p'; });
  }
  rect(31, 3, 31, 56, (a, b) => { grid[b][a] = 'v'; });
  const r = rng(271);
  const forest = [];
  for (let i = 0; i < 260; i++) {
    const [x, y] = [2 + Math.floor(r() * 56), 2 + Math.floor(r() * 56)];
    if (grid[y][x] !== '.' || structures.some((s) => Math.abs(s.x - x) < 3 && Math.abs(s.y - y) < 3) || forest.some((o) => o.x === x && o.y === y)) continue;
    forest.push({ x, y, count: 1 + Math.floor(r() * 2), species: x > 31 ? ['datlovnik', 'opuncie'] : LIST });
  }
  maps.push(map('kaple', 'Kaple a hliněné mešity', 'Vlevo kaple ze dřeva, hrázdění a vepřovic, od každého materiálu tři druhy: kaplička na jednom čtverci, kaple a kostelík s věží, dole trojlodní. Vpravo hliněné mešity podle Djenné, Larabangy a hauských měst a pod nimi hliněné domy.', {
    size, seed: 271, roads: grid.map((q) => q.join('')), level: () => 2, range: [0, 6],
    soil: (x) => (x > 32 ? 'p' : 't'),
    climate: { temperature: 24, soaking: true, evaporation: true },
    forest, structures, units: [...worker(30, 10), ...worker(32, 20)],
  }));
}

for (const m of maps) {
  const { levels, soils, roads, ...head } = m;
  // Terén po řádcích, aby šel číst i upravovat ručně.
  const body = JSON.stringify(head, (k, v) => v, 1).replace(/\{\s+([^{}[\]]*?)\s+\}/g, (_, s) => `{ ${s.replace(/\s*\n\s*/g, ' ')} }`)
    .replace(/\{\s+([^{}]*?)\s+\}/g, (_, s) => `{ ${s.replace(/\s*\n\s*/g, ' ')} }`);
  writeFileSync(new URL(`${m.id}.json`, OUT), `${body.replace(/\n\}$/, '')}${soils ? `,\n "soils": [\n${soils.map((r) => `  "${r}"`).join(',\n')}\n ]` : ''}${roads ? `,\n "roads": [\n${roads.map((r) => `  "${r}"`).join(',\n')}\n ]` : ''},\n "levels": [\n${levels.map((r) => `  "${r}"`).join(',\n')}\n ]\n}\n`);
}
writeFileSync(new URL('index.json', OUT), `${JSON.stringify(maps.map((m) => m.id))}\n`);
console.log(`Uloženo ${maps.length} map: ${maps.map((m) => m.id).join(', ')}`);
