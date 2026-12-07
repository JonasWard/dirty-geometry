import type { Aabb2 } from '../../bounds/aabb2';
import { Epsilon } from '../../core/epsilon';
import type { Vec2 } from '../../core/vec2';
import {
  segmentIntersections,
  type CurveSegment2,
  type SegmentOrPoint2,
} from '../../geometry/curves/arc-intersections';
import type { Geometry2 } from '../../geometry/kinds';
import { ArcPolygon2 } from '../../geometry/regions/arc-polygon2';
import type { Circle2 } from '../../geometry/regions/circle2';
import { Polygon2 } from '../../geometry/regions/polygon2';

/**
 * A bounded shape as pieces: a point itself, a curve's segments, a region's boundary (a circle as two half arcs, a
 * box as four sides, a mesh's naked edges). Unbounded shapes throw, the message starting with `owner`.
 * @internal
 */
export function boundaryPieces(shape: Geometry2, owner: string): SegmentOrPoint2[] {
  if (shape.type === 'Vec2' || shape.type === 'Line2' || shape.type === 'Arc2') return [shape];
  if ('segments' in shape) return shape.segments();
  if (shape.type === 'Circle2') return shape.radius > 0 ? ArcPolygon2.fromCircle2(shape).segments() : [shape.center];
  if (shape.type === 'TriMesh2') return shape.nakedEdges();
  if (shape.type !== 'Aabb2') throw new Error(`${owner}: ${shape.type} is unbounded`);
  if (shape.isInfinite()) throw new Error(`${owner}: an infinite Aabb2 is unbounded`);
  return Polygon2.fromAabb2(shape).segments();
}

/** @internal A filled shape as one loop with arcs (a circle as two half arcs). */
export function asRegion(shape: Polygon2 | ArcPolygon2 | Circle2): ArcPolygon2 {
  if (shape.type === 'ArcPolygon2') return shape;
  return shape.type === 'Circle2' ? ArcPolygon2.fromCircle2(shape) : ArcPolygon2.fromPolygon(shape);
}

/**
 * Where `segment` meets `cuts` (pairs whose boxes miss are skipped), and the midpoints of the pieces of `segment`
 * between those points. A piece meets no cut inside, so its midpoint tells where all of it lies.
 * @internal
 */
export function cutSegment(
  segment: CurveSegment2,
  cuts: readonly CurveSegment2[],
): { hits: Vec2[]; midpoints: Vec2[] } {
  const { x, y } = boxOf(segment);
  const e = Epsilon.value;
  const near = (box: Aabb2) =>
    box.x.min <= x.max + e && x.min <= box.x.max + e && box.y.min <= y.max + e && y.min <= box.y.max + e;
  const hits = cuts.flatMap((cut) => (near(boxOf(cut)) ? segmentIntersections(segment, cut) : []));
  const parameters = [0, 1, ...hits.map((hit) => segment.closestParameterForPoint(hit))].sort((p, q) => p - q);
  const midpoints = parameters.flatMap((t, i) =>
    i > 0 && t - parameters[i - 1]! > 1e-12 ? [segment.evaluate((t + parameters[i - 1]!) / 2)] : [],
  );
  return { hits, midpoints };
}

const boxes = new WeakMap<CurveSegment2, Aabb2>();

/** Segments are immutable (and shapes keep theirs), so a box is worked out once. */
function boxOf(segment: CurveSegment2): Aabb2 {
  const box = boxes.get(segment) ?? segment.aabb2();
  boxes.set(segment, box);
  return box;
}
