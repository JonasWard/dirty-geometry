import { describe, expect, test } from 'bun:test';
import { mulberry32 } from '../../examples/random';
import { Aabb2 } from '../../src/bounds/aabb2';
import { Epsilon } from '../../src/core/epsilon';
import { Vec2 } from '../../src/core/vec2';
import type { SegmentOrPoint2 } from '../../src/geometry/curves/arc-intersections';
import { ArcPolyline2 } from '../../src/geometry/curves/arc-polyline2';
import { Polyline2 } from '../../src/geometry/curves/polyline2';
import { isContainer2, type Geometry2 } from '../../src/geometry/kinds';
import { Arc2 } from '../../src/geometry/primitives/arc2';
import { Hesse2 } from '../../src/geometry/primitives/hesse2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { Line2 } from '../../src/geometry/primitives/line2';
import { Ray2 } from '../../src/geometry/primitives/ray2';
import { ArcPolygon2 } from '../../src/geometry/regions/arc-polygon2';
import { Circle2 } from '../../src/geometry/regions/circle2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { TriMesh2 } from '../../src/geometry/regions/tri-mesh2';
import { Distance2 } from '../../src/operations/distance2';
import { Overlap2 } from '../../src/operations/overlap2';
import { expectVec2Close } from '../testHelpers';

const v = (x: number, y: number) => new Vec2(x, y);
const square = (x: number, y: number, size = 1) =>
  new Polygon2([v(x, y), v(x + size, y), v(x + size, y + size), v(x, y + size)]);

const piecesOf = (g: Geometry2): SegmentOrPoint2[] =>
  g.type === 'Circle2'
    ? ArcPolygon2.fromCircle2(g).segments()
    : g.type === 'Aabb2'
      ? Polygon2.fromAabb2(g).segments()
      : g.type === 'TriMesh2'
        ? g.nakedEdges()
        : 'segments' in g
          ? g.segments()
          : [g as SegmentOrPoint2];

/** Distance from `p` to the shape, its interior included. */
const offShape = (g: Geometry2, p: Vec2): number =>
  isContainer2(g) && g.signedDistance(p) <= 0
    ? 0
    : Math.min(...piecesOf(g).map((q) => p.distance(q.type === 'Vec2' ? q : q.closestPointForPoint(p))));

/** Dense boundary samples of each shape, measured exactly against the other. */
function sampled(a: Geometry2, b: Geometry2, n = 200): number {
  const samples = (g: Geometry2) =>
    piecesOf(g).flatMap((p) => (p.type === 'Vec2' ? [p] : Array.from({ length: n + 1 }, (_, i) => p.evaluate(i / n))));
  return Math.min(...samples(a).map((p) => offShape(b, p)), ...samples(b).map((p) => offShape(a, p)));
}

describe('Distance2.closest', () => {
  test('squares apart meet at facing corners; a circle faces a line at its top', () => {
    const result = Distance2.closest(square(0, 0), square(2, 2));
    expect(result.distance).toBeCloseTo(Math.SQRT2, 12);
    expectVec2Close(result.a, v(1, 1));
    expectVec2Close(result.b, v(2, 2));
    const circle = Distance2.closest(new Circle2(v(0, 0), 1), new Line2(v(-5, 3), v(5, 3)));
    expect(circle.distance).toBeCloseTo(2, 12);
    expectVec2Close(circle.a, v(0, 1));
  });

  test('touching, crossing and nested shapes are 0 apart, in either order', () => {
    const big = square(-10, -10, 20);
    const cases: [Geometry2, Geometry2][] = [
      [square(0, 0), square(1, 0)],
      [square(0, 0), new Line2(v(-1, 0.5), v(2, 0.5))],
      [big, square(0, 0)],
      [big, new Polyline2([v(0, 0), v(1, 1), v(2, 0)])],
      [new Circle2(v(0, 0), 5), new Circle2(v(1, 0), 1)],
      [Aabb2.fromPoints(v(-3, -3), v(3, 3)), v(1, 1)],
    ];
    for (const [a, b] of cases) {
      for (const result of [Distance2.closest(a, b), Distance2.closest(b, a)]) {
        expect(result.distance).toBe(0);
        expect(offShape(a, result.a)).toBeLessThan(1e-7);
        expect(offShape(b, result.a)).toBeLessThan(1e-7);
      }
    }
  });

  test('unbounded shapes throw', () => {
    const line = new InfiniteLine2(v(0, 0), v(1, 0));
    for (const shape of [new Ray2(v(0, 0), v(1, 0)), line, new Hesse2(v(0, 1), 0), Aabb2.infinite()]) {
      expect(() => Distance2.closest(shape, v(0, 0))).toThrow(/unbounded/);
      expect(() => Distance2.closest(square(0, 0), shape)).toThrow(/unbounded/);
    }
  });

  test('every bounded pair: symmetric, on the shapes, matching a sampled reference and Overlap2', () => {
    const random = mulberry32(17);
    const point = () => v(random() * 16 - 8, random() * 16 - 8);
    const blob = () => {
      const [centre, r] = [point(), 1 + random() * 3];
      return Array.from({ length: 5 }, (_, i) =>
        centre.add(v(Math.cos(i * 1.25), Math.sin(i * 1.25)).scale(r * (0.5 + random()))),
      );
    };
    const bulge = (from: Vec2, to: Vec2, most = 1) => (random() * 2 - 1) * most * from.distance(to);
    const sagittas = (vs: Vec2[], closed: boolean) =>
      (closed ? vs : vs.slice(0, -1)).map((p, i) => (random() < 0.5 ? 0 : bulge(p, vs[(i + 1) % vs.length]!, 0.4)));
    const fan = (vs: Vec2[]) => vs.slice(2).map((_, i) => [0, i + 1, i + 2] as const);
    const makers: Record<string, () => Geometry2> = {
      Vec2: point,
      Line2: () => new Line2(point(), point()),
      Arc2: () => ((from, to) => new Arc2(from, to, bulge(from, to)))(point(), point()),
      Polyline2: () => new Polyline2([point(), point(), point()]),
      ArcPolyline2: () => ((vs) => new ArcPolyline2(vs, sagittas(vs, false)))([point(), point(), point()]),
      Polygon2: () => new Polygon2(blob()),
      ArcPolygon2: () => ((vs) => new ArcPolygon2(vs, sagittas(vs, true)))(blob()),
      Circle2: () => new Circle2(point(), random() * 4),
      Aabb2: () => ((corner) => Aabb2.fromPoints(corner, corner.add(v(random() * 4, random() * 4))))(point()),
      TriMesh2: () => ((vs) => new TriMesh2(vs, fan(vs)))(blob()),
    };
    for (const [nameA, makeA] of Object.entries(makers)) {
      for (const [nameB, makeB] of Object.entries(makers)) {
        for (let k = 0; k < 12; k++) {
          const [a, b] = [makeA(), makeB()];
          const info = `${nameA} ${nameB} ${k}`;
          const result = Distance2.closest(a, b);
          const swapped = Distance2.closest(b, a);
          expect(Math.abs(swapped.distance - result.distance), info).toBeLessThan(1e-9);
          // Swapped points: the same pair unless several pairs tie (parallel box edges).
          for (const [on, point] of [
            [a, result.a],
            [b, result.b],
            [b, swapped.a],
            [a, swapped.b],
          ] as const) {
            expect(offShape(on, point), info).toBeLessThan(1e-7);
          }
          expect(Math.abs(result.a.distance(result.b) - result.distance), info).toBeLessThan(1e-12);
          const reference = sampled(a, b);
          expect(result.distance, info).toBeLessThanOrEqual(reference + 1e-9);
          if (result.distance > 0) expect(result.distance, info).toBeGreaterThanOrEqual(reference - 1e-3);
          if (Overlap2.overlaps(a, b, Epsilon.preferOut)) expect(result.distance, info).toBe(0);
          if (result.distance > 2 * Epsilon.value) expect(Overlap2.overlaps(a, b), info).toBe(false);
        }
      }
    }
  });
});
