/**
 * Worked examples for the prompt, written to show the library's operations doing the work: regions from
 * `fromCircle2`, holes with `Boolean2.subtract`, copies with `generate` and a `Mat3` each. Kept apart from the eval
 * suite's cases. Written as code (it reads better) and sent as JSON; test/ai.test.ts checks each one evaluates.
 */
import type { Definition } from '@dirty-geometry/vec2-recording/definition';
import { parseDefinition } from '../model/parse';
import { STARTERS } from '../starters';

const FLANGE = `
import * as lib from '@dirty-geometry/fn/lib';

function boltHole(i: Index, previous: ArcPolygon2, count: Index, size: Coordinate[]) {
  return ArcPolygon2.fromCircle2(new Circle2(new Circle2(new Vec2(0, 0), size[0]).evaluate(i * (lib.TAU / count)), size[1]));
}

export function definition(
  radius: Length = 3,
  bore: Length = 1,
  bolts: Index = 6,
  pitch: Length = 2.2,
  bolt: Length = 0.25,
): { flange: ArcPolygon2[] } {
  const disc = ArcPolygon2.fromCircle2(new Circle2(new Vec2(0, 0), radius));
  const holes = lib.generate(bolts, boltHole, undefined, [pitch, bolt]);
  const center = ArcPolygon2.fromCircle2(new Circle2(new Vec2(0, 0), bore));
  const bored = Boolean2.subtract([disc], center, { arcs: { mode: 'exact' } }).regions;
  const flange = Boolean2.subtract(bored, holes, { arcs: { mode: 'exact' } }).regions;
  return { flange };
}`;

const PATTERN = `
import * as lib from '@dirty-geometry/fn/lib';

function tile(i: Index, previous: Polygon2, count: Index, size: Coordinate[]) {
  return Polygon2.fromCircle2(new Circle2(new Vec2(0, 0), size[0]), 5).transform(Mat3.translation(i * size[1], 0));
}

export function definition(count: Index = 4, radius: Length = 0.8, spacing: Length = 2): { tiles: Polygon2[] } {
  const tiles = lib.generate(count, tile, undefined, [radius, spacing]);
  return { tiles };
}`;

const CROSS = `
export function definition(length: Length = 4, width: Length = 1): { cross: Polygon2[]; area: number } {
  const bar = Polygon2.fromAabb2(Aabb2.fromPoints(new Vec2(-length / 2, -width / 2), new Vec2(length / 2, width / 2)));
  const upright = bar.transform(Mat3.rotation(Math.PI / 2));
  const cross = Boolean2.union([bar, upright]).polygons;
  const area = cross[0].area();
  return { cross, area };
}`;

// Recursion: a function that calls itself, with a base case; small helpers keep each expression shallow.
const TREE = `
import * as lib from '@dirty-geometry/fn/lib';

function stem(width: Length) {
  return Polygon2.fromAabb2(Aabb2.fromPoints(new Vec2(-width / 2, 0), new Vec2(width / 2, 1)));
}

function grow(angle: Radians, shrink: Parameter) {
  return Mat3.translation(0, 1).multiply(Mat3.rotation(angle).multiply(Mat3.scale(shrink)));
}

function tree(level: Index, spread: Radians, shrink: Parameter): Polygon2 {
  return lib.ifElse(
    lib.smallerThan(level, 1),
    stem(0.12),
    Boolean2.union([
      stem(0.12),
      tree(level - 1, spread, shrink).transform(grow(spread, shrink)),
      tree(level - 1, spread, shrink).transform(grow(-spread, shrink)),
    ]).polygons[0],
  );
}

export function definition(depth: Index = 4, spread: Radians = 0.5, shrink: Parameter = 0.7): { crown: Polygon2 } {
  const crown = tree(depth, spread, shrink);
  return { crown };
}`;

const OWN: Record<string, { label: string; code: string }> = {
  flange: { label: 'Flange: a disc with a bore and generated bolt holes', code: FLANGE },
  pattern: { label: 'A row of pentagons: one shape, copied with a translation each', code: PATTERN },
  cross: { label: 'A cross: a bar and its rotated copy, merged', code: CROSS },
  tree: { label: 'A branching tree: a function that calls itself, with a base case', code: TREE },
};

/** Starters that build with operations (not vertex by vertex), also usable as examples. */
const FROM_STARTERS = [
  'slot',
  'lens',
  'gear',
  'mounting-plate',
  'half-ring',
  'fillet',
  'wave',
  'wobbly-ring',
  'three-points',
];

export type Example = { id: string; label: string; build: () => Definition };
export const EXAMPLES: readonly Example[] = [
  ...Object.entries(OWN).map(([id, { label, code }]) => ({ id, label, build: () => parseDefinition(code) })),
  ...STARTERS.filter((s) => FROM_STARTERS.includes(s.id)),
];
