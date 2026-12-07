import { describe, expect, test } from 'bun:test';
import { Aabb2 } from '../../src/bounds/aabb2';
import { Epsilon } from '../../src/core/epsilon';
import { Vec2 } from '../../src/core/vec2';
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
import { Contains2 } from '../../src/operations/contains2';
import { Overlap2 } from '../../src/operations/overlap2';
import { Relation2, type Relation2Kind } from '../../src/operations/relation2';
import { rotated } from '../testHelpers';

const v = (x: number, y: number) => new Vec2(x, y);
const poly = (...xy: number[]) => new Polygon2(xy.flatMap((x, i) => (i % 2 ? [] : [v(x, xy[i + 1]!)])));
const sq = (x: number, y: number, s = 1) => poly(x, y, x + s, y, x + s, y + s, x, y + s);
const circ = (x: number, y: number, r: number) => new Circle2(v(x, y), r);
const seg = (a: number, b: number, c: number, d: number) => new Line2(v(a, b), v(c, d));
const box = (a: number, b: number, c: number, d: number) => Aabb2.fromPoints(v(a, b), v(c, d));
/** A unit square at `dx` whose right side bulges out by 0.3. */
const bulge = (dx = 0) => new ArcPolygon2([v(dx, 0), v(dx + 1, 0), v(dx + 1, 1), v(dx, 1)], [0, -0.3, 0, 0]);
const turn = (i: number, n: number) => v(Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n));
const ring = (r: number, n = 16) => Array.from({ length: n }, (_, i) => turn(i, n).scale(r));
/** Radii 1 and 2 about the origin, the ring of quads between them split in two. */
const annulus = new TriMesh2(
  [...ring(2), ...ring(1)],
  Array.from({ length: 32 }, (_, k): [number, number, number] => {
    const [i, j] = [k % 16, (k + 1) % 16];
    return k < 16 ? [i, j, 16 + i] : [j, 16 + j, 16 + i];
  }),
);
const diamond = poly(0, 0, 1, 1, 0, 2, -1, 1);
const sagitta = 1 - Math.SQRT1_2;
/** The unit circle's arc from (1, 0) through (0, 1) to (-1, 0). */
const arcPath = new ArcPolyline2([v(1, 0), v(0, 1), v(-1, 0)], [-sagitta, -sagitta]);
const triangle = (...xy: number[]) => new TriMesh2(poly(...xy).vertices, [[0, 1, 2]]);

// Expectations checked against flatten-js 1.7.1's relate.
const flattenCases: [string, Geometry2, Geometry2, Relation2Kind][] = [
  ['squares share edge', sq(0, 0), sq(1, 0), 'touch'],
  ['squares share corner', sq(0, 0), sq(1, 1), 'touch'],
  ['rotated squares share edge', diamond, poly(1, 1, 2, 2, 1, 3, 0, 2), 'touch'],
  ['square in L notch', poly(0, 0, 2, 0, 2, 1, 1, 1, 1, 2, 0, 2), sq(1, 1), 'touch'],
  ['inner touches side', sq(0, 0.25, 0.5), sq(0, 0), 'inside'],
  ['identical squares', sq(0, 0), sq(0, 0), 'equal'],
  ['strictly inside', sq(0.25, 0.25, 0.5), sq(0, 0), 'inside'],
  ['outer contains inner', sq(0, 0), sq(0.25, 0.25, 0.5), 'contains'],
  ['crossing squares', sq(0, 0), sq(0.5, 0.5), 'overlap'],
  ['plus-shape crossing', poly(0.4, -1, 0.6, -1, 0.6, 2, 0.4, 2), sq(0, 0), 'overlap'],
  ['disjoint squares', sq(0, 0), sq(3, 0), 'disjoint'],
  ['segment on polygon edge', seg(0.2, 0, 0.8, 0), sq(0, 0), 'touch'],
  ['diagonal segment on rotated edge', seg(0.2, 0.2, 0.8, 0.8), diamond, 'touch'],
  ['segment inside polygon', seg(0.2, 0.5, 0.8, 0.5), sq(0, 0), 'inside'],
  ['segment from edge inward', seg(0.5, 0, 0.5, 0.5), sq(0, 0), 'inside'],
  ['segment crossing polygon', seg(-1, 0.5, 2, 0.5), sq(0, 0), 'overlap'],
  ['segment touching corner from outside', seg(1, 1, 2, 2), sq(0, 0), 'touch'],
  ['circles tangent outside', circ(0, 0, 1), circ(2, 0, 1), 'touch'],
  ['circles tangent inside', circ(0.5, 0, 0.5), circ(0, 0, 1), 'inside'],
  ['circles identical', circ(0, 0, 1), circ(0, 0, 1), 'equal'],
  ['circles crossing', circ(0, 0, 1), circ(1, 0, 1), 'overlap'],
  ['circle in square touching 4 sides', circ(0.5, 0.5, 0.5), sq(0, 0), 'inside'],
  ['circle tangent to square outside', circ(2, 0.5, 1), sq(0, 0), 'touch'],
  ['box vs identical square', box(0, 0, 1, 1), sq(0, 0), 'equal'],
  ['box shares edge with circle', box(1, -1, 3, 1), circ(0, 0, 1), 'touch'],
  ['arc polygon vs square sharing left edge', bulge(), sq(-1, 0), 'touch'],
  ['arc polygon bulge tip touching square', bulge(), sq(1.3, 0), 'touch'],
  ['square inside arc polygon (3 shared edges)', sq(0, 0), bulge(), 'inside'],
  ['arc polygons identical', bulge(), bulge(), 'equal'],
  ['arc polygon crossing square', bulge(), sq(0.5, 0.5), 'overlap'],
  ['segments X', seg(0, 0, 1, 1), seg(0, 1, 1, 0), 'overlap'],
  ['segments T', seg(0, 0, 2, 2), seg(1, 1, 2, 0), 'touch'],
  ['segments end to end', seg(0, 0, 1, 0.5), seg(1, 0.5, 2, 0), 'touch'],
  ['collinear overlap', seg(0, 0, 2, 2), seg(1, 1, 3, 3), 'overlap'],
  ['sub-segment', seg(0.5, 0.5, 1, 1), seg(0, 0, 2, 2), 'inside'],
  ['identical segments reversed', seg(0, 0, 1, 1), seg(1, 1, 0, 0), 'equal'],
];

const vec2Cases: [string, Geometry2, Geometry2, Relation2Kind][] = [
  ['point on boundary', v(1, 0.5), sq(0, 0), 'touch'],
  ['point inside', v(0.5, 0.5), sq(0, 0), 'inside'],
  ['point inside a segment', v(0.5, 0), seg(0, 0, 1, 0), 'inside'],
  ['point on a segment end', v(1, 0), seg(0, 0, 1, 0), 'touch'],
  ['same point', v(1, 0), v(1, 0), 'equal'],
  ['polyline on polygon boundary', new Polyline2([v(0, 0), v(1, 0), v(1, 1)]), sq(0, 0), 'touch'],
  ['polyline diagonal T', new Polyline2([v(0, 0), v(2, 2)]), new Polyline2([v(1, 1), v(2, 0)]), 'touch'],
  ['arc chord across circle', new Arc2(v(1, 0), v(0, 1), sagitta), circ(0, 0, 1), 'inside'],
  ['arc on circle boundary', new Arc2(v(1, 0), v(0, 1), -sagitta), circ(0, 0, 1), 'touch'],
  ['arc inside an arc polyline', new Arc2(v(1, 0), v(0, 1), -sagitta), arcPath, 'inside'],
  ['meshes share a diagonal edge', triangle(0, 0, 1, 1, 1, 0), triangle(0, 0, 0, 1, 1, 1), 'touch'],
  ['annulus in its outer polygon', annulus, new Polygon2(ring(2)), 'inside'],
  ['annulus around its hole polygon', annulus, new Polygon2(ring(1)), 'touch'],
  ['annulus around a disc in its hole', annulus, circ(0, 0, 0.5), 'disjoint'],
  ['closed polyline on a square', new Polyline2([...sq(0, 0).vertices, v(0, 0)]), sq(0, 0), 'touch'],
];

describe('Relation2', () => {
  for (const [name, a, b, expected] of [...flattenCases, ...vec2Cases]) {
    test(name, () => {
      expect(Relation2.relate(a, b)).toBe(expected);
    });
  }

  // One shape from each case: points, segments, arcs, polylines, every region kind and the annulus.
  const shapes = [...flattenCases, ...vec2Cases].map(([, a]) => a);
  const swapped = (tag: Relation2Kind) => (tag === 'inside' ? 'contains' : tag === 'contains' ? 'inside' : tag);
  const label = (a: Geometry2, b: Geometry2) => `${JSON.stringify(a.toJson())} ${JSON.stringify(b.toJson())}`;

  test('all pairs: symmetric, equal to itself, and consistent with Overlap2 and Contains2', () => {
    for (const a of shapes) {
      expect(Relation2.relate(a, a)).toBe('equal');
      for (const b of shapes) {
        const tag = Relation2.relate(a, b);
        const pair = label(a, b);
        expect(Relation2.relate(b, a), pair).toBe(swapped(tag));
        expect(tag === 'disjoint', pair).toBe(!Overlap2.overlaps(a, b));
        if (tag === 'touch') expect(Overlap2.overlaps(a, b, Epsilon.preferOut), pair).toBe(false);
        if ((tag === 'inside' || tag === 'equal') && isContainer2(b)) expect(Contains2.contains(b, a), pair).toBe(true);
      }
    }
  });

  test('tags do not change when both shapes turn by 37°', () => {
    const radians = (37 * Math.PI) / 180;
    for (const a of shapes) {
      for (const b of shapes) {
        expect(Relation2.relate(rotated(a, radians), rotated(b, radians)), label(a, b)).toBe(Relation2.relate(a, b));
      }
    }
  });

  test('unbounded shapes throw', () => {
    for (const shape of [new Ray2(v(0, 0), v(1, 0)), new InfiniteLine2(v(0, 0), v(1, 0)), new Hesse2(v(0, 1), 0)]) {
      expect(() => Relation2.relate(shape, sq(0, 0))).toThrow(`Relation2: ${shape.type} is unbounded`);
    }
    expect(() => Relation2.relate(sq(0, 0), Aabb2.infinite())).toThrow('Relation2: an infinite Aabb2 is unbounded');
  });
});

describe.skipIf(process.env.PERF !== '1')('Relation2 performance (PERF=1)', () => {
  test('two identical 64-gons (every check runs)', () => {
    const [a, b] = [new Polygon2(ring(5, 64)), new Polygon2(ring(5, 64))];
    Relation2.relate(a, b);
    const start = performance.now();
    expect(Relation2.relate(a, b)).toBe('equal');
    expect(performance.now() - start).toBeLessThan(10);
  });
});
