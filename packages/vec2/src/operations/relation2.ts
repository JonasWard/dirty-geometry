import { Epsilon } from '../core/epsilon';
import type { Vec2 } from '../core/vec2';
import { segmentIntersections, type CurveSegment2 } from '../geometry/curves/arc-intersections';
import type { ArcPolyline2 } from '../geometry/curves/arc-polyline2';
import type { Polyline2 } from '../geometry/curves/polyline2';
import { isContainer2, type Geometry2 } from '../geometry/kinds';
import type { Arc2 } from '../geometry/primitives/arc2';
import type { Line2 } from '../geometry/primitives/line2';
import { Contains2 } from './contains2';
import { Overlap2 } from './overlap2';

/** How two shapes relate: exactly one holds for any pair. */
export type Relation2Kind = 'disjoint' | 'touch' | 'overlap' | 'inside' | 'contains' | 'equal';

type Curve2 = Line2 | Arc2 | Polyline2 | ArcPolyline2;

/**
 * The topological relation of two bounded shapes. Interiors are a region's inside, a curve without its two ends
 * (a closed polyline's first and last vertex included) and a point itself; shapes within `Epsilon` count as meeting.
 *
 * - `disjoint`: no common point (`!Overlap2.overlaps(a, b)`).
 * - `touch`: common points, but the interiors do not meet (`Overlap2.overlaps` with `Epsilon.preferOut` is false).
 * - `inside`: the interiors meet and `a` is covered by `b` (`Contains2.contains(b, a)`), not the other way round.
 * - `contains`: `inside` swapped. `equal`: each covers the other. `overlap`: the interiors meet, neither covers.
 *
 * In flatten-js terms: intersect is "not `disjoint`", flatten's inside is `inside` or `equal`, and covered / cover
 * is `Contains2.contains`. The `contains` tag is strict, while `Contains2.contains` means covers.
 */
export class Relation2 {
  private constructor() {}

  /** Throws for unbounded shapes (`Ray2`, `InfiniteLine2`, `Hesse2`, infinite `Aabb2`). */
  static relate(a: Geometry2, b: Geometry2): Relation2Kind {
    for (const shape of [a, b]) {
      if (shape.type === 'Aabb2' && shape.isInfinite()) throw new Error('Relation2: an infinite Aabb2 is unbounded');
      if (shape.type === 'Ray2' || shape.type === 'InfiniteLine2' || shape.type === 'Hesse2') {
        throw new Error(`Relation2: ${shape.type} is unbounded`);
      }
    }
    if (!Overlap2.overlaps(a, b, Epsilon.preferIn)) return 'disjoint';
    if (!Overlap2.overlaps(a, b, Epsilon.preferOut)) return 'touch';
    const [inB, inA] = [covered(a, b), covered(b, a)];
    return inA && inB ? 'equal' : inB ? 'inside' : inA ? 'contains' : 'overlap';
  }
}

/** Every point of `inner` lies on `outer` (both bounded). */
function covered(inner: Geometry2, outer: Geometry2): boolean {
  if (isContainer2(outer)) return Contains2.contains(outer, inner, Epsilon.preferIn);
  if (outer.type === 'Vec2') return inner.type === 'Vec2' && inner.distance(outer) <= Epsilon.value;
  if (inner.type === 'Vec2') return onCurve(outer as Curve2, inner);
  return !isContainer2(inner) && curveCovers(outer as Curve2, inner as Curve2);
}

const segmentsOf = (curve: Curve2): CurveSegment2[] =>
  curve.type === 'Line2' || curve.type === 'Arc2' ? [curve] : curve.segments();
const onCurve = (curve: Curve2, point: Vec2): boolean => curve.distanceToPoint(point) <= Epsilon.value;

/** Cut where `outer` meets it, every piece of `inner` has its midpoint on `outer`. */
function curveCovers(outer: Curve2, inner: Curve2): boolean {
  const edges = segmentsOf(outer);
  return segmentsOf(inner).every((segment) => {
    const cuts = [0, 1];
    for (const edge of edges) {
      for (const hit of segmentIntersections(segment, edge)) cuts.push(segment.closestParameterForPoint(hit));
    }
    cuts.sort((x, y) => x - y);
    return cuts.every((t, i) => i === 0 || onCurve(outer, segment.evaluate((t + cuts[i - 1]!) / 2)));
  });
}
