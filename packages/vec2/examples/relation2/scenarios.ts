/** Relation2: one tag per pair of shapes (disjoint, touch, overlap, inside, contains, equal) across shape kinds. */
import { Aabb2 } from '../../src/bounds/aabb2';
import { Vec2 } from '../../src/core/vec2';
import { ArcPolyline2 } from '../../src/geometry/curves/arc-polyline2';
import { Polyline2 } from '../../src/geometry/curves/polyline2';
import type { Geometry2 } from '../../src/geometry/kinds';
import { Arc2 } from '../../src/geometry/primitives/arc2';
import { Line2 } from '../../src/geometry/primitives/line2';
import { ArcPolygon2 } from '../../src/geometry/regions/arc-polygon2';
import { Circle2 } from '../../src/geometry/regions/circle2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { TriMesh2 } from '../../src/geometry/regions/tri-mesh2';
import { Relation2, type Relation2Kind } from '../../src/operations/relation2';

export type Relation2Section = 'regions' | 'curves' | 'arcs' | 'meshes';

export type Relation2Scenario = {
  name: string;
  section: Relation2Section;
  a: Geometry2;
  b: Geometry2;
  tag: Relation2Kind;
};

const v = (x: number, y: number) => new Vec2(x, y);
const points = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => v(xy[2 * i]!, xy[2 * i + 1]!));
const square = (x: number, y: number, size: number) =>
  new Polygon2(points(x, y, x + size, y, x + size, y + size, x, y + size));
const lShape = new Polygon2(points(0, 0, 4, 0, 4, 2, 2, 2, 2, 4, 0, 4));
const rounded = new ArcPolygon2(points(0, 0, 2, 0, 2, 2, 0, 2), [0, -0.6, 0, 0]);
const ring = (radius: number) =>
  Array.from({ length: 24 }, (_, i) => v(Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)).scale(radius));
/** Radii 1 and 2 about the origin. */
const annulus = new TriMesh2(
  [...ring(2), ...ring(1)],
  Array.from({ length: 48 }, (_, k): [number, number, number] => {
    const [i, j] = [k % 24, (k + 1) % 24];
    return k < 24 ? [i, j, 24 + i] : [j, 24 + j, 24 + i];
  }),
);
const sagitta = 2 - Math.SQRT2;

const disc = (x: number, y: number, radius: number) => new Circle2(v(x, y), radius);
const row = (section: Relation2Section, cases: [string, Geometry2, Geometry2, Relation2Kind][]): Relation2Scenario[] =>
  cases.map(([name, a, b, tag]) => ({ name, section, a, b, tag }));

export const regionScenarios = row('regions', [
  ['Apart', square(0, 0, 2), square(3, 0.5, 1.5), 'disjoint'],
  ['Square in an L', square(2, 2, 2), lShape, 'touch'],
  ['L around a square', lShape, square(0, 0, 2), 'contains'],
  ['Box and square', Aabb2.fromPoints(v(0, 0), v(2, 2)), square(0, 0, 2), 'equal'],
]);

export const curveScenarios = row('curves', [
  ['Point at an end', v(2, 1), new Line2(v(0, 0), v(2, 1)), 'touch'],
  ['Point on a line', v(1, 0.5), new Line2(v(0, 0), v(2, 1)), 'inside'],
  ['Lines cross', new Line2(v(0, 0), v(2, 2)), new Line2(v(0, 2), v(2, 0)), 'overlap'],
  ['Polyline T', new Polyline2(points(0, 0, 2, 2)), new Polyline2(points(1, 1, 2, 0, 3, 1)), 'touch'],
]);

export const arcScenarios = row('arcs', [
  ['Arc on a circle', new Arc2(v(2, 0), v(0, 2), -sagitta), disc(0, 0, 2), 'touch'],
  ['Arc across a circle', new Arc2(v(2, 0), v(0, 2), sagitta), disc(0, 0, 2), 'inside'],
  [
    'Arc path round a circle',
    new ArcPolyline2(points(0, 2.5, 2.5, 0, 0, -2.5), [0.73, 0.73]),
    disc(0, 0, 2),
    'disjoint',
  ],
  ['Rounded around square', rounded, square(0, 0, 2), 'contains'],
]);

export const meshScenarios = row('meshes', [
  ['Ring in its outline', annulus, new Polygon2(ring(2)), 'inside'],
  ['Ring round its hole', annulus, new Polygon2(ring(1)), 'touch'],
  ['Disc in the hole', annulus, disc(0, 0, 0.6), 'disjoint'],
  ['Disc across the ring', annulus, disc(1.5, 1, 0.8), 'overlap'],
]);

export const relationScenarioRows = [regionScenarios, curveScenarios, arcScenarios, meshScenarios] as const;

export const relationScenarios: Relation2Scenario[] = relationScenarioRows.flat();

export function evaluateRelationScenario(scenario: Relation2Scenario): Relation2Kind {
  return Relation2.relate(scenario.a, scenario.b);
}
