import { Aabb2 } from '../bounds/aabb2';
import type { Coordinate, Length } from '../core/numbers';
import type { Vec2 } from '../core/vec2';
import { segmentClosestPoints, type SegmentOrPoint2 } from '../geometry/curves/arc-intersections';
import type { Container2, Geometry2 } from '../geometry/kinds';
import { ArcPolygon2 } from '../geometry/regions/arc-polygon2';
import { Polygon2 } from '../geometry/regions/polygon2';
import { Contains2 } from './contains2';

/** The shortest distance between two shapes, with the closest point on each (`a` on the first, `b` on the second). */
export type Distance2Result = { distance: Length; a: Vec2; b: Vec2 };

/** A shape as its boundary pieces, one of its points, and the region it fills (if any). */
type Pieces2 = { pieces: SegmentOrPoint2[]; point: Vec2; region: Container2 | null };

/**
 * Shortest distances between bounded shapes. Regions count their interior: touching, crossing or nested
 * shapes are 0 apart, with a common point. Gaps within `Epsilon` may report 0.
 */
export class Distance2 {
  private constructor() {}

  /** Closest points of `a` and `b`. Throws for unbounded shapes (`Ray2`, `InfiniteLine2`, `Hesse2`, infinite `Aabb2`). */
  static closest(a: Geometry2, b: Geometry2): Distance2Result {
    const [first, second] = [piecesOf(a), piecesOf(b)];
    for (const [region, point] of [
      [first.region, second.point],
      [second.region, first.point],
    ] as const) {
      if (region && Contains2.pointIn(region, point)) return { distance: 0, a: point, b: point };
    }
    const [boxesA, boxesB] = [first.pieces.map(boxOf), second.pieces.map(boxOf)];
    let best: Distance2Result = { distance: Infinity, a: first.point, b: second.point };
    for (let i = 0; i < first.pieces.length; i++) {
      for (let j = 0; j < second.pieces.length; j++) {
        if (gap(boxesA[i]!, boxesB[j]!) >= best.distance) continue;
        const pair = segmentClosestPoints(first.pieces[i]!, second.pieces[j]!);
        if (pair.distance < best.distance) best = pair;
        if (best.distance === 0) return best;
      }
    }
    return best;
  }
}

function piecesOf(shape: Geometry2): Pieces2 {
  switch (shape.type) {
    case 'Vec2':
      return { pieces: [shape], point: shape, region: null };
    case 'Line2':
    case 'Arc2':
      return { pieces: [shape], point: shape.from, region: null };
    case 'Polyline2':
    case 'ArcPolyline2':
      return { pieces: shape.segments(), point: shape.vertices[0]!, region: null };
    case 'Polygon2':
    case 'ArcPolygon2':
      return { pieces: shape.segments(), point: shape.vertices[0]!, region: shape };
    case 'Circle2': {
      const pieces = shape.radius > 0 ? ArcPolygon2.fromCircle2(shape).segments() : [shape.center];
      return { pieces, point: shape.center, region: shape };
    }
    case 'TriMesh2':
      return { pieces: shape.nakedEdges(), point: shape.vertices[0]!, region: shape };
    case 'Aabb2': {
      if (shape.isInfinite()) throw new Error('Distance2: an infinite Aabb2 is unbounded');
      const pieces = Polygon2.fromAabb2(shape).segments();
      return { pieces, point: shape.min(), region: shape };
    }
    default:
      throw new Error(`Distance2: ${shape.type} is unbounded`);
  }
}

const boxOf = (piece: SegmentOrPoint2): Aabb2 => (piece.type === 'Vec2' ? Aabb2.fromPoints(piece) : piece.aabb2());

/** Distance between two boxes: a lower bound for the distance between what they hold. */
function gap(a: Aabb2, b: Aabb2): Length {
  const along = (lowA: Coordinate, highA: Coordinate, lowB: Coordinate, highB: Coordinate) =>
    Math.max(0, lowA - highB, lowB - highA);
  return Math.hypot(along(a.x.min, a.x.max, b.x.min, b.x.max), along(a.y.min, a.y.max, b.y.min, b.y.max));
}
