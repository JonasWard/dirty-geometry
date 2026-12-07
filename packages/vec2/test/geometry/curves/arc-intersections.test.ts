import { describe, expect, test } from 'bun:test';
import { Vec2 } from '../../../src/core/vec2';
import { mulberry32 } from '../../../examples/random';
import {
  circleCircle,
  lineCircle,
  lineLine,
  segmentClosestPoints,
  segmentIntersections,
  type SegmentOrPoint2,
} from '../../../src/geometry/curves/arc-intersections';
import { Arc2 } from '../../../src/geometry/primitives/arc2';
import { Line2 } from '../../../src/geometry/primitives/line2';
import { expectVec2Close } from '../../testHelpers';

const sortX = (points: Vec2[]) => [...points].sort((a, b) => a.x - b.x || a.y - b.y);

describe('supporting-curve intersections', () => {
  test('lineLine', () => {
    expectVec2Close(lineLine(new Vec2(0, 0), new Vec2(1, 0), new Vec2(2, -1), new Vec2(0, 1))!, new Vec2(2, 0));
    expect(lineLine(new Vec2(0, 0), new Vec2(1, 0), new Vec2(0, 1), new Vec2(2, 0))).toBeNull();
  });

  test('lineCircle: two, tangent, none', () => {
    const two = sortX(lineCircle(new Vec2(-5, 0), new Vec2(1, 0), new Vec2(0, 0), 1));
    expectVec2Close(two[0]!, new Vec2(-1, 0));
    expectVec2Close(two[1]!, new Vec2(1, 0));
    expect(lineCircle(new Vec2(-5, 1), new Vec2(1, 0), new Vec2(0, 0), 1).length).toBe(1);
    expect(lineCircle(new Vec2(-5, 2), new Vec2(1, 0), new Vec2(0, 0), 1).length).toBe(0);
  });

  test('circleCircle: two, tangent, apart, nested, concentric', () => {
    const two = sortX(circleCircle(new Vec2(0, 0), 1, new Vec2(1, 0), 1));
    expectVec2Close(two[0]!, new Vec2(0.5, -Math.sqrt(3) / 2));
    expect(circleCircle(new Vec2(0, 0), 1, new Vec2(2, 0), 1).length).toBe(1);
    expect(circleCircle(new Vec2(0, 0), 1, new Vec2(3, 0), 1).length).toBe(0);
    expect(circleCircle(new Vec2(0, 0), 3, new Vec2(0.5, 0), 1).length).toBe(0);
    expect(circleCircle(new Vec2(0, 0), 1, new Vec2(0, 0), 2).length).toBe(0);
  });
});

describe('segmentIntersections', () => {
  test('filters points outside the sweep', () => {
    // Sagitta −1 from (−1, 0) to (1, 0) bulges right of travel: the lower half of the unit circle.
    const lower = new Arc2(new Vec2(-1, 0), new Vec2(1, 0), -1);
    const vertical = new Line2(new Vec2(0, -5), new Vec2(0, 5));
    const points = segmentIntersections(lower, vertical);
    expect(points.length).toBe(1);
    expectVec2Close(points[0]!, new Vec2(0, -1));
  });

  test('line segments that miss and that cross', () => {
    const a = new Line2(new Vec2(0, 0), new Vec2(2, 2));
    expect(segmentIntersections(a, new Line2(new Vec2(0, 2), new Vec2(2, 0))).length).toBe(1);
    expect(segmentIntersections(a, new Line2(new Vec2(3, 0), new Vec2(4, -1))).length).toBe(0);
  });

  test('overlapping collinear segments give the overlap ends', () => {
    const points = sortX(
      segmentIntersections(new Line2(new Vec2(0, 0), new Vec2(2, 0)), new Line2(new Vec2(1, 0), new Vec2(3, 0))),
    );
    expect(points.length).toBe(2);
    expectVec2Close(points[0]!, new Vec2(1, 0));
    expectVec2Close(points[1]!, new Vec2(2, 0));
  });

  test('two arcs on different circles', () => {
    const a = new Arc2(new Vec2(-1, 0), new Vec2(1, 0), 1); // the unit circle's upper half, clockwise
    const b = new Arc2(new Vec2(0, 0), new Vec2(2, 0), 1); // the upper half of the circle around (1, 0)
    const points = segmentIntersections(a, b);
    expect(points.length).toBe(1);
    expectVec2Close(points[0]!, new Vec2(0.5, Math.sqrt(3) / 2));
  });

  test('arcs on the same circle give the overlap ends', () => {
    const upper = new Arc2(new Vec2(-1, 0), new Vec2(1, 0), 1);
    const right = new Arc2(new Vec2(0, 1), new Vec2(0, -1), 1); // clockwise over the right side
    const points = sortX(segmentIntersections(upper, right));
    expect(points.length).toBe(2);
    expectVec2Close(points[0]!, new Vec2(0, 1));
    expectVec2Close(points[1]!, new Vec2(1, 0));
  });
});

describe('segmentClosestPoints', () => {
  const v = (x: number, y: number) => new Vec2(x, y);

  test('points, a point and a segment', () => {
    expect(segmentClosestPoints(v(0, 0), v(3, 4)).distance).toBe(5);
    const onLine = segmentClosestPoints(v(1, 2), new Line2(v(0, 0), v(4, 0)));
    expect(onLine.distance).toBe(2);
    expectVec2Close(onLine.b, v(1, 0));
    const onArc = segmentClosestPoints(new Arc2(v(-1, 0), v(1, 0), -1), v(0, -3));
    expectVec2Close(onArc.a, v(0, -1));
    expect(onArc.distance).toBeCloseTo(2, 12);
  });

  test('zero and a common point where segments cross', () => {
    const result = segmentClosestPoints(new Line2(v(0, 0), v(2, 2)), new Line2(v(0, 2), v(2, 0)));
    expect(result.distance).toBe(0);
    expectVec2Close(result.a, v(1, 1));
    expectVec2Close(result.b, v(1, 1));
  });

  test('parallel lines and an arc facing a line between its ends', () => {
    expect(segmentClosestPoints(new Line2(v(0, 0), v(4, 0)), new Line2(v(1, 1), v(3, 1))).distance).toBe(1);
    // The lower half of the unit circle, above a line at y = −3: the apex faces it.
    const result = segmentClosestPoints(new Arc2(v(-1, 0), v(1, 0), -1), new Line2(v(-5, -3), v(5, -3)));
    expect(result.distance).toBeCloseTo(2, 12);
    expectVec2Close(result.a, v(0, -1));
    expectVec2Close(result.b, v(0, -3));
  });

  test('arcs facing along the line of centres, and concentric arcs', () => {
    const left = new Arc2(v(0, -1), v(0, 1), -1); // right half of the unit circle at the origin
    const right = new Arc2(v(5, 1), v(5, -1), -1); // left half of the unit circle at (5, 0)
    const result = segmentClosestPoints(left, right);
    expect(result.distance).toBeCloseTo(3, 12);
    expectVec2Close(result.a, v(1, 0));
    expectVec2Close(result.b, v(4, 0));
    const inner = new Arc2(v(1, 0), v(-1, 0), -1); // upper half, radius 1
    const outer = new Arc2(v(0, 2), v(-2, 0), Math.SQRT2 - 2); // upper-left quarter, radius 2
    expect(segmentClosestPoints(inner, outer).distance).toBeCloseTo(1, 12);
  });

  test('random pieces: symmetric and no farther than a dense sampling', () => {
    const random = mulberry32(5);
    const point = () => v(random() * 10 - 5, random() * 10 - 5);
    const piece = (): SegmentOrPoint2 => {
      const [from, to, kind] = [point(), point(), random()];
      if (kind < 0.2) return from;
      return kind < 0.6 ? new Line2(from, to) : new Arc2(from, to, (random() * 2 - 1) * from.distance(to));
    };
    const samples = (p: SegmentOrPoint2) =>
      p.type === 'Vec2' ? [p] : Array.from({ length: 401 }, (_, i) => p.evaluate(i / 400));
    for (let i = 0; i < 300; i++) {
      const [a, b] = [piece(), piece()];
      const result = segmentClosestPoints(a, b);
      expect(segmentClosestPoints(b, a).distance).toBeCloseTo(result.distance, 9);
      expect(result.a.distance(result.b)).toBeCloseTo(result.distance, 12);
      let reference = Infinity;
      for (const p of samples(a)) for (const q of samples(b)) reference = Math.min(reference, p.distance(q));
      expect(result.distance).toBeLessThanOrEqual(reference + 1e-9);
      if (result.distance > 0) expect(result.distance).toBeGreaterThan(reference - 0.05);
    }
  });
});
