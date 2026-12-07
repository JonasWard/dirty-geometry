import { InfiniteLine2 } from '../geometry/primitives/infinite-line2';
import { Boolean2, type Boolean2Options, type Boolean2Result, type Boolean2Shape } from './boolean2';

/**
 * The two sides of a cut by a line: `left` where `line.signedDistance` is positive (left of `line.direction`, as
 * its left normal points), `right` where it is negative.
 */
export type Cut2Sides = { left: Boolean2Result; right: Boolean2Result };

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
}
