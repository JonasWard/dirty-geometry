/**
 * One playground definition per vec2 lab demo: what the card under a demo's overview opens. Written as code, with an
 * input to change and an output that is drawn; test/lab-examples.test.ts checks every one, and that no demo lacks one.
 */
import type { Definition } from '@dirty-geometry/vec2-recording/definition';
import { parseDefinition } from './model/parse';
import { choosePresets } from './presets';
import { STARTERS } from './starters';
import { encodeAppState } from './url';

const L_SHAPE = `new Polygon2([
    new Vec2(0, 0), new Vec2(4, 0), new Vec2(4, 2), new Vec2(2, 2), new Vec2(2, 4), new Vec2(0, 4),
  ])`;

const CURVES = `
export function definition(length: Length = 4, x: Coordinate = 8): {
  curve: Polyline2; along: Vec2; query: Vec2; closest: Vec2;
} {
  const curve = new Polyline2([new Vec2(0, 0), new Vec2(4, 6), new Vec2(8, 0), new Vec2(12, 6)]);
  const along = curve.evaluateAtLength(length);
  const query = new Vec2(x, 5);
  const closest = curve.closestPointsForPoint(query)[0];
  return { curve, along, query, closest };
}`;

const INTERSECTION = `
export function definition(height: Coordinate = 2): { a: Line2; b: Line2; hit: LineLike2IntersectionResult } {
  const a = new Line2(new Vec2(-2, -1), new Vec2(3, height));
  const b = new Line2(new Vec2(-2, 2), new Vec2(3, -1));
  const hit = Intersection2.lines(a, b);
  return { a, b, hit };
}`;

const TRIANGULATION = `
export function definition(x: Coordinate = 1.5): { mesh: TriMesh2; kept: Line2 } {
  const corners = [new Vec2(0, 0), new Vec2(4, 0), new Vec2(4, 4), new Vec2(0, 4), new Vec2(x, 1)];
  const mesh = ConstrainedDelaunay.triangulate(corners, [[1, 3]]);
  const kept = new Line2(corners[1], corners[3]);
  return { mesh, kept };
}`;

const CONTAINS = `
export function definition(x: Coordinate = 1, y: Coordinate = 3): { shape: Polygon2; point: Vec2; inside: boolean } {
  const shape = ${L_SHAPE};
  const point = new Vec2(x, y);
  const inside = Contains2.contains(shape, point);
  return { shape, point, inside };
}`;

const TRI_MESH = `
export function definition(size: Length = 4): { mesh: TriMesh2; boundary: Line2[]; triangles: number } {
  const outline = new Polygon2([
    new Vec2(0, 0), new Vec2(size, 0), new Vec2(size, 2), new Vec2(2, 2), new Vec2(2, 4), new Vec2(0, 4),
  ]);
  const mesh = Boolean2.union([outline], { mesh: true }).triMesh;
  const boundary = mesh.nakedEdges();
  const triangles = mesh.triangleCount;
  return { mesh, boundary, triangles };
}`;

const OVERLAP = `
export function definition(x: Coordinate = 2.5): { disc: Circle2; box: Aabb2; meet: boolean } {
  const disc = new Circle2(new Vec2(x, 1), 1);
  const box = Aabb2.fromPoints(new Vec2(0, 0), new Vec2(2, 2));
  const meet = Overlap2.overlaps(disc, box);
  return { disc, box, meet };
}`;

const MINKOWSKI = `
export function definition(radius: Length = 0.6): { shape: Polygon2; swept: ArcPolygon2[] } {
  const shape = ${L_SHAPE};
  const swept = Minkowski2.sumDisc([shape], radius).regions;
  return { shape, swept };
}`;

const CONVEX = `
export function definition(notch: Length = 2): { pieces: Polygon2[]; count: Index } {
  const shape = new Polygon2([
    new Vec2(0, 0), new Vec2(5, 0), new Vec2(5, 4), new Vec2(4, 4), new Vec2(3, notch), new Vec2(2, notch),
    new Vec2(1, 4), new Vec2(0, 4),
  ]);
  const pieces = ConvexDecomposition2.decompose([shape]);
  const count = lib.length(pieces);
  return { pieces, count };
}`;

const DISTANCE = `
export function definition(x: Coordinate = 4): { a: Circle2; b: Polygon2; gap: Line2; distance: number } {
  const a = new Circle2(new Vec2(x, 4), 1);
  const b = ${L_SHAPE};
  const closest = Distance2.closest(a, b);
  const gap = new Line2(closest.a, closest.b);
  const distance = closest.distance;
  return { a, b, gap, distance };
}`;

const RELATION = `
export function definition(x: Coordinate = 1): { shape: Polygon2; disc: Circle2; relation: Relation2Kind } {
  const shape = ${L_SHAPE};
  const disc = new Circle2(new Vec2(x, 1), 0.8);
  const relation = Relation2.relate(disc, shape);
  return { shape, disc, relation };
}`;

const CUT = `
export function definition(height: Coordinate = 2.5, tilt: Coordinate = 0.1): { above: Polygon2[]; below: Polygon2[] } {
  const comb = new Polygon2([
    new Vec2(0, 0), new Vec2(5, 0), new Vec2(5, 4), new Vec2(4, 4), new Vec2(4, 1), new Vec2(3, 1),
    new Vec2(3, 4), new Vec2(2, 4), new Vec2(2, 1), new Vec2(1, 1), new Vec2(1, 4), new Vec2(0, 4),
  ]);
  const sides = Cut2.byLine([comb], new InfiniteLine2(new Vec2(0, height), new Vec2(1, tilt)));
  const above = sides.left.polygons;
  const below = sides.right.polygons;
  return { above, below };
}`;

// BoxIndex is not recordable, so this asks its question the slow way: every box against the query.
const BOX_QUERY = `
function box(i: Index, previous: Aabb2, count: Index, seed: Integer) {
  return Aabb2.fromMinMax(
    new Vec2(lib.white(seed, i) * 10, lib.white(seed + 1, i) * 10),
    new Vec2(lib.white(seed, i) * 10 + 0.7, lib.white(seed + 1, i) * 10 + 0.7),
  );
}

function meets(item: Aabb2, i: Index, query: Aabb2) {
  return Overlap2.overlaps(item, query);
}

export function definition(count: Index = 60, seed: Integer = 3, x: Coordinate = 3): {
  query: Aabb2; hits: Aabb2[]; found: Index;
} {
  const boxes = lib.generate(count, box, undefined, seed);
  const query = Aabb2.fromMinMax(new Vec2(x, 3), new Vec2(x + 4, 7));
  const hits = lib.filter(boxes, meets, query);
  const found = lib.length(hits);
  return { query, hits, found };
}`;

const AABB = `
export function definition(turn: Radians = 0.4): { shape: Polygon2; box: Aabb2 } {
  const shape = ${L_SHAPE}.transform(Mat3.rotation(turn));
  const box = shape.aabb2();
  return { shape, box };
}`;

// Intervals are not drawn, so each becomes a line at a height of its own.
const INTERVALS = `
function bar(interval: Interval2, i: Index, y: Coordinate) {
  return new Line2(new Vec2(interval.min, y), new Vec2(interval.max, y));
}

function stagger(interval: Interval2, i: Index) {
  return bar(interval, i, 2 + i * 0.3);
}

export function definition(gap: Coordinate = 1): { given: Line2[]; merged: Line2[]; free: Line2[] } {
  const intervals = [new Interval2(0, 2), new Interval2(1.5, 3), new Interval2(3 + gap, 6)];
  const given = lib.map(intervals, stagger);
  const merged = lib.map(Interval2.merge(intervals), bar, 1);
  const free = lib.map(Interval2.complement(intervals, new Interval2(-1, 8)), bar, 0);
  return { given, merged, free };
}`;

// Grid cells are not drawn, so each becomes its box in the world.
const GRID = `
function cellBox(cell: GridCell2, i: Index, grid: Grid2) {
  return grid.cellWorldRect(cell);
}

export function definition(width: Length = 2, height: Length = 1): { union: Aabb2[]; shared: Aabb2[] } {
  const grid = Grid2.uniform(width, height);
  const a = new GridRectangle2(new GridCell2(0, 0), new GridCell2(3, 2)).toCellCollection();
  const b = new GridRectangle2(new GridCell2(2, 1), new GridCell2(5, 4)).toCellCollection();
  const union = lib.map(GridCell2Collection.union(a, b).toArray(), cellBox, grid);
  const shared = lib.map(a.intersect(b).toArray(), cellBox, grid);
  return { union, shared };
}`;

const RECTANGLES = `
function worldBox(rectangle: GridRectangle2, i: Index, grid: Grid2) {
  return Aabb2.fromMinMax(
    grid.cellWorldRect(rectangle.bottomLeft).min(),
    grid.cellWorldRect(rectangle.topRight).max(),
  );
}

export function definition(width: Length = 5): { rectangles: Aabb2[]; outline: Polygon2; count: Index } {
  const outline = new Polygon2([
    new Vec2(0, 0), new Vec2(width, 0), new Vec2(width, 2), new Vec2(2, 2), new Vec2(2, 4), new Vec2(3, 4),
    new Vec2(3, 5), new Vec2(0, 5),
  ]);
  const found = RectilinearGrid2.detect([outline], Epsilon.custom(true));
  const rectangles = lib.map(found.rectangles, worldBox, found.grid);
  const count = lib.length(rectangles);
  return { rectangles, outline, count };
}`;

const code = (text: string) => () => parseDefinition(text);
const starter = (id: string) => () => STARTERS.find((s) => s.id === id)!.build();

const EXAMPLES: Readonly<Record<string, () => Definition>> = {
  curves: code(CURVES),
  arcs: starter('wave'),
  'intersection-lines': code(INTERSECTION),
  'constrained-delaunay': code(TRIANGULATION),
  contains2: code(CONTAINS),
  'tri-mesh2': code(TRI_MESH),
  overlap2: code(OVERLAP),
  boolean2: starter('squares'),
  'arc-boolean2': starter('lens'),
  minkowski2: code(MINKOWSKI),
  'convex-decomposition2': code(CONVEX),
  distance2: code(DISTANCE),
  relation2: code(RELATION),
  cut2: code(CUT),
  'box-index': code(BOX_QUERY),
  aabb2: code(AABB),
  interval2: code(INTERVALS),
  grid2: code(GRID),
  'grid2-rectangle-detection': code(RECTANGLES),
  definitions: starter('plate'),
};

/** The ids of the vec2 demos that have an example (the graph library has no playground operations). */
export const labExampleIds: readonly string[] = Object.keys(EXAMPLES);

/** The example of a vec2 demo, or `undefined` when it has none. */
export const labExample = (id: string): Definition | undefined =>
  Object.hasOwn(EXAMPLES, id) ? EXAMPLES[id]!() : undefined;

/** The part of a playground link that opens a definition: `#/<app state>`. */
export const playgroundHash = (definition: Definition): string =>
  `#/${encodeAppState({ definition, options: {}, presets: choosePresets(definition) })}`;

/** What the playground draws of a definition, for pictures made without it. */
export { drawnItems } from './draw';
