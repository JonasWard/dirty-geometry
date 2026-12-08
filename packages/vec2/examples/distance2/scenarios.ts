/** Distance2: closest points between shapes of every kind, and shapes that touch, cross or nest (distance 0). */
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
import { Distance2, type Distance2Result } from '../../src/operations/distance2';

export type Distance2Section = 'curves' | 'regions' | 'zero';

export type Distance2Scenario = { name: string; section: Distance2Section; a: Geometry2; b: Geometry2 };

const v = (x: number, y: number) => new Vec2(x, y);
const points = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => v(xy[2 * i]!, xy[2 * i + 1]!));
const square = (x: number, y: number, size: number) =>
  new Polygon2(points(x, y, x + size, y, x + size, y + size, x, y + size));
const lShape = new Polygon2(points(0, 0, 4, 0, 4, 1.5, 1.5, 1.5, 1.5, 4, 0, 4));
const mesh = new TriMesh2(points(4.5, 0, 6.5, 0, 6.5, 2, 4.5, 2, 5.5, 3), [
  [0, 1, 2],
  [0, 2, 3],
  [3, 2, 4],
]);
const rounded = new ArcPolygon2(points(0, 0, 3, 0, 3, 2, 0, 2), [0, -0.6, 0, -0.6]);

export const curveScenarios: Distance2Scenario[] = [
  { name: 'Point – line', section: 'curves', a: v(0, 2), b: new Line2(v(-1, 0), v(3, 0)) },
  { name: 'Arc – line', section: 'curves', a: new Arc2(v(0, 3), v(3, 3), -1), b: new Line2(v(0, 0), v(4, 1)) },
  { name: 'Arc – arc', section: 'curves', a: new Arc2(v(0, -1), v(0, 1), -0.8), b: new Arc2(v(3, 1), v(3, -1), -0.8) },
  {
    name: 'Polyline – arc polyline',
    section: 'curves',
    a: new Polyline2(points(0, 0, 1, 2, 2, 0, 3, 2)),
    b: new ArcPolyline2(points(0, 4, 2, 3.5, 4, 4), [0.6, -0.6]),
  },
];

export const regionScenarios: Distance2Scenario[] = [
  { name: 'Polygon – polygon', section: 'regions', a: lShape, b: square(2.5, 2.5, 1.5) },
  { name: 'Circle – box', section: 'regions', a: new Circle2(v(0, 0), 1.5), b: Aabb2.fromPoints(v(2, 1), v(4, 3)) },
  { name: 'Arc polygon – mesh', section: 'regions', a: rounded, b: mesh },
  { name: 'Circle – circle', section: 'regions', a: new Circle2(v(0, 0), 1), b: new Circle2(v(3, 2), 1.5) },
];

export const zeroScenarios: Distance2Scenario[] = [
  { name: 'Touching squares', section: 'zero', a: square(0, 0, 2), b: square(2, 1, 2) },
  { name: 'Line through a circle', section: 'zero', a: new Circle2(v(0, 0), 1.5), b: new Line2(v(-2, -2), v(2, 1)) },
  { name: 'Square inside an L', section: 'zero', a: lShape, b: square(0.3, 0.3, 0.8) },
  {
    name: 'Polyline inside a circle',
    section: 'zero',
    a: new Circle2(v(0, 0), 2),
    b: new Polyline2(points(-1, 0, 0, 1, 1, 0)),
  },
];

export const distanceScenarioRows = [curveScenarios, regionScenarios, zeroScenarios] as const;

export const distanceScenarios: Distance2Scenario[] = distanceScenarioRows.flat();

export function evaluateDistanceScenario(scenario: Distance2Scenario): Distance2Result {
  return Distance2.closest(scenario.a, scenario.b);
}
