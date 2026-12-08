import type { Aabb2 } from '../bounds/aabb2';
import { Epsilon } from '../core/epsilon';
import type { Coordinate, Index } from '../core/numbers';
import type { Vec2 } from '../core/vec2';

/** Children per node. */
const NODE = 16;

/**
 * Whether the spans `[a0, a1]` and `[b0, b1]` meet: within `slack` when it is positive (touching counts),
 * overlapping by more than `-slack` when it is negative. The box rule of `Overlap2` and {@link BoxIndex}, per axis.
 */
export function spansMeet(a0: Coordinate, a1: Coordinate, b0: Coordinate, b1: Coordinate, slack: Epsilon): boolean {
  const s = slack.value;
  return s < 0 ? a1 > b0 - s && b1 > a0 - s : a1 + s >= b0 && b1 + s >= a0;
}

/**
 * A static bounding-volume hierarchy over boxes (a packed R-tree, sort-tile-recursive): built once, then queried for
 * the indices of the boxes that meet a box or contain a point. Exact shape tests stay with the caller. Boxes with an
 * infinite or empty extent cannot be sorted by their centre; they are kept aside and tested on every query.
 */
export class BoxIndex {
  private constructor(
    readonly size: Index,
    /** `minX, minY, maxX, maxY` per slot: the leaves in packed order, then each level of nodes up to the root. */
    private readonly bounds: Float64Array,
    /** The item of each leaf slot. */
    private readonly items: Uint32Array,
    /** Slots per level, leaves first; the last level holds the root. */
    private readonly counts: readonly Index[],
    /** The first slot of each level. */
    private readonly starts: readonly Index[],
    /** Items whose box is not finite. */
    private readonly unbounded: readonly { item: Index; box: Aabb2 }[],
  ) {}

  static build(boxes: readonly Aabb2[]): BoxIndex {
    const finite: Index[] = [];
    const unbounded: { item: Index; box: Aabb2 }[] = [];
    const cx = new Float64Array(boxes.length);
    const cy = new Float64Array(boxes.length);
    boxes.forEach((box, item) => {
      cx[item] = box.x.min + box.x.max;
      cy[item] = box.y.min + box.y.max;
      if (Number.isFinite(cx[item]! + cy[item]!)) finite.push(item);
      else unbounded.push({ item, box });
    });

    // Sort by centre x, cut into vertical strips of about √(leaf nodes) nodes, and sort each strip by centre y.
    const items = Uint32Array.from(finite).sort((a, b) => cx[a]! - cx[b]!);
    const strip = NODE * Math.ceil(Math.sqrt(items.length / NODE));
    for (let start = 0; start < items.length; start += strip) {
      items.subarray(start, start + strip).sort((a, b) => cy[a]! - cy[b]!);
    }

    const counts = [items.length];
    while (counts.at(-1)! > 1) counts.push(Math.ceil(counts.at(-1)! / NODE));
    const starts = counts.map((_, level) => counts.slice(0, level).reduce((sum, count) => sum + count, 0));
    const bounds = new Float64Array(4 * (starts.at(-1)! + counts.at(-1)!));
    items.forEach((item, slot) => {
      const box = boxes[item]!;
      bounds.set([box.x.min, box.y.min, box.x.max, box.y.max], 4 * slot);
    });
    for (let level = 1; level < counts.length; level++) {
      for (let node = 0; node < counts[level]!; node++) {
        const at = 4 * (starts[level]! + node);
        bounds.set([Infinity, Infinity, -Infinity, -Infinity], at);
        const end = starts[level - 1]! + Math.min(counts[level - 1]!, (node + 1) * NODE);
        for (let child = 4 * (starts[level - 1]! + node * NODE); child < 4 * end; child += 4) {
          for (let k = 0; k < 4; k++)
            bounds[at + k] = (k < 2 ? Math.min : Math.max)(bounds[at + k]!, bounds[child + k]!);
        }
      }
    }
    return new BoxIndex(boxes.length, bounds, items, counts, starts, unbounded);
  }

  /** The items whose box meets `box` (`preferIn`: touching counts; `preferOut`: they must overlap), ascending. */
  overlapping(box: Aabb2, slack: Epsilon = Epsilon.preferIn): Index[] {
    return this.search(box.x.min, box.y.min, box.x.max, box.y.max, slack);
  }

  /** The items whose box contains `point` (`preferIn`: on the boundary counts; `preferOut`: strictly inside), ascending. */
  containing(point: Vec2, slack: Epsilon = Epsilon.preferIn): Index[] {
    return this.search(point.x, point.y, point.x, point.y, slack);
  }

  /** Every pair `[i, j]`, `i < j`, of items whose boxes meet, sorted. */
  pairs(slack: Epsilon = Epsilon.preferIn): [Index, Index][] {
    const pairs: [Index, Index][] = [];
    const add = (i: Index, x0: Coordinate, y0: Coordinate, x1: Coordinate, y1: Coordinate): void => {
      for (const j of this.search(x0, y0, x1, y1, slack)) if (j > i) pairs.push([i, j]);
    };
    const b = this.bounds;
    this.items.forEach((i, slot) => add(i, b[4 * slot]!, b[4 * slot + 1]!, b[4 * slot + 2]!, b[4 * slot + 3]!));
    for (const { item, box } of this.unbounded) add(item, box.x.min, box.y.min, box.x.max, box.y.max);
    return pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  }

  private search(x0: Coordinate, y0: Coordinate, x1: Coordinate, y1: Coordinate, slack: Epsilon): Index[] {
    const found: Index[] = [];
    for (const { item, box } of this.unbounded) {
      if (spansMeet(box.x.min, box.x.max, x0, x1, slack) && spansMeet(box.y.min, box.y.max, y0, y1, slack))
        found.push(item);
    }
    const b = this.bounds;
    const visit = (level: Index, node: Index): void => {
      const at = 4 * (this.starts[level]! + node);
      if (!spansMeet(b[at]!, b[at + 2]!, x0, x1, slack) || !spansMeet(b[at + 1]!, b[at + 3]!, y0, y1, slack)) return;
      if (level === 0) {
        found.push(this.items[node]!);
        return;
      }
      const end = Math.min(this.counts[level - 1]!, (node + 1) * NODE);
      for (let child = node * NODE; child < end; child++) visit(level - 1, child);
    };
    if (this.items.length > 0) visit(this.counts.length - 1, 0);
    return found.sort((p, q) => p - q);
  }
}
