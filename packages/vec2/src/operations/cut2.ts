import { Epsilon } from '../core/epsilon';
import type { ArcPolyline2 } from '../geometry/curves/arc-polyline2';
import type { Polyline2 } from '../geometry/curves/polyline2';
import { InfiniteLine2 } from '../geometry/primitives/infinite-line2';
import { ArcPolygon2 } from '../geometry/regions/arc-polygon2';
import { Polygon2 } from '../geometry/regions/polygon2';
import type { FillRule } from '../geometry/regions/winding';
import { Boolean2, type Boolean2Options, type Boolean2Result, type Boolean2Shape } from './boolean2';
import { cutIslands } from './helpers/curve-boolean/cut';

/**
 * The two sides of a cut by a line: `left` where `line.signedDistance` is positive (left of `line.direction`, as
 * its left normal points), `right` where it is negative.
 */
export type Cut2Sides = { left: Boolean2Result; right: Boolean2Result };

/** `slack` snaps crossings (default `Epsilon.preferIn`); `fillRule` says which part of the subject is inside. */
export type Cut2CurveOptions = { slack?: Epsilon; fillRule?: FillRule };

/**
 * Cutting regions into pieces. Regions are loops as for `Boolean2` (counter-clockwise outer loops, clockwise holes);
 * pieces are `Boolean2Result`s, with exact arcs in `regions` when any input has an arc.
 */
export class Cut2 {
  private constructor() {}

  /**
   * The parts of `subject` on either side of `line` (each may have several loops, or none when the line misses).
   * Together they cover `subject`; a part on a side is `Boolean2.intersect` with the half-plane of that side.
   */
  static byLine(subject: readonly Boolean2Shape[], line: InfiniteLine2, options?: Boolean2Options): Cut2Sides {
    const reversed = new InfiniteLine2(line.through, line.direction.negate());
    // `Boolean2.intersect` keeps the half-plane where `signedDistance <= 0`, the right of the line's direction.
    return {
      left: Boolean2.intersect(subject, reversed, options),
      right: Boolean2.intersect(subject, line, options),
    };
  }

  /**
   * The pieces of `subject` cut along `curves`: one result per piece, an outer loop with its holes. Curves are kept
   * exactly (with arcs the pieces are `regions`, else `polygons`). A cut only counts where it separates: dangling
   * ends, cuts wholly inside, cuts along the outline and slits (to a hole, say) leave the subject as it was.
   */
  static byCurves(
    subject: readonly Boolean2Shape[],
    curves: readonly (Polyline2 | ArcPolyline2)[],
    options: Cut2CurveOptions = {},
  ): Boolean2Result[] {
    const slack = options.slack ?? Epsilon.preferIn;
    slack.isPositive('operations - Cut2', 'byCurves');
    const regions = subject.map((shape) =>
      shape.type === 'Polygon2'
        ? ArcPolygon2.fromPolygon(shape)
        : shape.type === 'Circle2'
          ? ArcPolygon2.fromCircle2(shape)
          : shape,
    );
    const cuts = curves.flatMap((curve) => curve.segments());
    const arcs = [...regions, ...curves].some((shape) => 'sagittas' in shape && shape.sagittas.some((s) => s !== 0));
    return cutIslands(regions, cuts, options.fillRule ?? 'nonZero', slack).map(({ outer, holes }) =>
      arcs
        ? { polygons: [], regions: [outer, ...holes] }
        : { polygons: [outer, ...holes].map((loop) => new Polygon2([...loop.vertices])) },
    );
  }
}
