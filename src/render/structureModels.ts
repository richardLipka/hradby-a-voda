import * as THREE from 'three';
import { unitTiles } from '../sim/houses';
import { climbKind } from '../sim/climbs';
import { towerAt } from '../sim/viaducts';
import type { World } from '../sim/world';
import { houseKey, houseModel } from './houseModel';
import { joinParts, joinTiles, MeshBuilder, type MeshPart, paint, Surface } from './meshBuilder';
import { laundryAt, laundryModel } from './laundry';
import { bridgeModel } from './bridgeModel';
import { viaductKey, viaductModel } from './viaductModel';
import { wallVines } from './vines';
import { wallModel } from './wallModels';

/** Na jak vzdálených sousedech může vzhled čtverce záviset. */
const REACH = 3;
/** Hotové čtverce posledního stavu; po změně se znovu skládá jen její okolí. */
const cache = new WeakMap<World, { rules: World['rules']; tiles: Map<number, { key: string; part: MeshPart }>; spans: Map<string, MeshPart> }>();

/** Otisk všeho, z čeho se model čtverce odvozuje: stavby a výšky v okolí. */
function fingerprint(world: World, x: number, y: number): string {
  const over = world.viaductAt(x, y);
  let key = over ? `${over.ha},${over.hb},${over.x},${over.y},${over.len},${over.dir},${over.tiers},${over.towers.map((t) => t.i)};` : '';
  for (let j = Math.max(0, y - REACH); j <= Math.min(world.h - 1, y + REACH); j++) {
    for (let i = Math.max(0, x - REACH); i <= Math.min(world.w - 1, x + REACH); i++) {
      const s = world.structureAt(i, j);
      const span = world.viaductAt(i, j);
      key += `${world.corners(i, j)[0]}${span ? 'm' : ''}${span && towerAt(span, i, j) ? `v${span.dir}${span.ha},${span.hb},${span.tiers}${span.kind}` : ''}`;
      key += s ? `${s.type}${s.house && world.rules.houses.styles[s.house.style]!.exits ? s.house.floors.length + 'u' + s.house.unit : ''}${s.kind},${s.thick}${s.high}${s.size}${s.dir}${s.at}${s.open ? 'o' : ''}${s.culvert ? 'p' : ''}${s.ruined ? 'r' : ''}${s.round ? 'k' : ''}${s.walkway ? 'l' : ''}${s.gallery ? 'g' : ''}${s.inner ?? ''}${s.level === undefined ? '' : `h${s.level}`}${s.crenel ? 'z' : ''}${s.loops ? 's' : ''}${s.merlon ?? ''}${s.type === 'wall' ? [0, 1, 2, 3].map((d) => (climbKind(world, i, j, d) ? d : '')).join('') : ''}${s.roof ?? ''}${s.door}${s.vines ? JSON.stringify(s.vines) + world.climate.season : ''};` : ';';
    }
  }
  return key;
}

/** Jen zdivo a střechy, bez obkladů. */
export const structuresGeometry = (world: World): THREE.BufferGeometry => structuresMeshes(world).solid;

/** Postaví síť se všemi stavbami na mapě a druhou s mozaikovými obklady. Hradby se odvozují z terénu, takže zvládnou libovolný sklon. */
export function structuresMeshes(world: World): { solid: THREE.BufferGeometry; tiles: THREE.BufferGeometry } {
  let known = cache.get(world);
  if (known?.rules !== world.rules) cache.set(world, known = { rules: world.rules, tiles: new Map(), spans: new Map() });
  const tiles: typeof known.tiles = new Map();
  const parts: MeshPart[] = [];
  const housed = new Set<number>();
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const s = world.structureAt(x, y);
      const t = world.tile(x, y);
      if (!s) {
        const rope = laundryAt(world, x, y);
        if (!rope) continue;
        const key = `p${rope.dir},${rope.h}`;
        let done = known.tiles.get(t);
        if (done?.key !== key) { const m = new MeshBuilder(); laundryModel(m, x, y, rope); done = { key, part: m.part() }; }
        tiles.set(t, done);
        parts.push(done.part);
        continue;
      }
      // Dům přes víc čtverců se skládá najednou a patří ke svému prvnímu čtverci.
      if (s.type === 'house' && housed.has(t)) continue;
      const house = s.type === 'house' ? unitTiles(world, x, y) : null;
      for (const [i, j] of house ?? []) housed.add(world.tile(i, j));
      const key = house ? houseKey(world, house) : fingerprint(world, x, y);
      let done = known.tiles.get(t);
      if (done?.key !== key) {
        const m = new MeshBuilder();
        if (house) houseModel(m, world, house);
        else if (s.type === 'bridge') bridgeModel(m, world, x, y, s);
        else { wallModel(m, world, x, y, s); wallVines(m, world, x, y); }
        done = { key, part: m.part() };
      }
      tiles.set(t, done);
      parts.push(done.part);
    }
  }
  const spans = new Map<string, MeshPart>();
  for (const v of world.viaducts) {
    const key = viaductKey(world, v);
    const part = known.spans.get(key) ?? viaductModel(world, v);
    spans.set(key, part);
    parts.push(part);
  }
  known.spans = spans;
  known.tiles = tiles;
  return { solid: joinParts(parts), tiles: joinTiles(parts) };
}

export function rockGeometry(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.blob(-0.08, 0.12, 0.02, 0.27, 0.27, 0.24, 0.24, 3, paint(new THREE.Color('#8d8f92'), Surface.Rock));
  m.blob(0.2, 0.06, 0.16, 0.16, 0.15, 0.17, 0.25, 8, paint(new THREE.Color('#7d8084'), Surface.Rock));
  m.blob(0.14, 0.05, -0.2, 0.14, 0.12, 0.13, 0.25, 12, paint(new THREE.Color('#999ba0'), Surface.Rock), 0);
  return m.build();
}
