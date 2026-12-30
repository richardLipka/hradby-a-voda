// Spočítá, jak velká část kódu by byla oběma podobám společná. Zařazení souborů je ruční odhad.
import { globSync, readFileSync } from 'node:fs';

const list = (s) => new Set(s.trim().split(/\s+/));
const same = list(`render/boats render/meshBuilder render/mosaicAtlas render/plantParts render/clutterParts render/clutterModels render/pools
  render/rain render/sky render/snow render/treeModels render/waterMaterial render/exotic render/camp render/monuments render/forest
  sim/constants sim/day sim/mosaic sim/rng sim/rules sim/water storage ui/dom ui/fields ui/icons ui/soilEditor ui/wallEditor ui/clutterCatalog`);
const fresh = list(`render/quayModel render/roadModel render/viaductModel render/view render/wallModels render/waterSurface
  sim/bridges sim/quays sim/ramparts sim/roads sim/shaping sim/stairs sim/viaducts sim/walls`);
const sum = { 'beze změny': 0, 'společné po úpravě': 0, 'nová obdoba': 0, 'world.ts': 0 };
for (const f of globSync('src/**/*.ts')) {
  const name = f.replaceAll('\\', '/').slice(4, -3);
  const lines = readFileSync(f, 'utf8').split('\n').filter((l) => l.trim() && !/^\s*(\/\/|\*|\/\*)/.test(l)).length;
  sum[name === 'sim/world' ? 'world.ts' : same.has(name) ? 'beze změny' : fresh.has(name) ? 'nová obdoba' : 'společné po úpravě'] += lines;
}
const all = Object.values(sum).reduce((a, b) => a + b);
for (const [k, n] of Object.entries(sum)) console.log(k.padEnd(20), String(n).padStart(6), `${Math.round((100 * n) / all)} %`);
console.log('celkem'.padEnd(20), String(all).padStart(6));
