import { describe, expect, test } from 'bun:test';
import { Aabb2 } from '../../src/bounds/aabb2';
import { Epsilon } from '../../src/core/epsilon';
import { Vec2 } from '../../src/core/vec2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { Ray2 } from '../../src/geometry/primitives/ray2';
import { BoxIndex, spansMeet } from '../../src/spatial/box-index';
import { mulberry32 } from '../../examples/random';

const box = (x0: number, y0: number, x1: number, y1: number): Aabb2 =>
  Aabb2.fromPoints(new Vec2(x0, y0), new Vec2(x1, y1));
const meet = (a: Aabb2, b: Aabb2, slack: Epsilon): boolean =>
  spansMeet(a.x.min, a.x.max, b.x.min, b.x.max, slack) && spansMeet(a.y.min, a.y.max, b.y.min, b.y.max, slack);
const unbounded = [
  new Ray2(new Vec2(10, 10), new Vec2(1, 1)).aabb2(),
  new InfiniteLine2(new Vec2(0, 50), new Vec2(1, 0)).aabb2(),
  Aabb2.infinite(),
];

/** `count` boxes in a 100 × 100 square on a 0.5 grid (so some touch exactly); `mixed` adds a few huge ones. */
function randomBoxes(seed: number, count: number, mixed: boolean): Aabb2[] {
  const random = mulberry32(seed);
  const snap = (value: number): number => Math.round(value * 2) / 2;
  return Array.from({ length: count }, (_, i) => {
    const size = mixed && i % 97 === 0 ? 60 : mixed ? random() * random() * 20 : 2;
    const [x, y] = [snap(random() * 100), snap(random() * 100)];
    return box(x, y, x + snap(random() * size), y + snap(random() * size));
  });
}

function brute(boxes: readonly Aabb2[], query: Aabb2, slack: Epsilon): number[] {
  return boxes.flatMap((b, i) => (meet(b, query, slack) ? [i] : []));
}

/** Pairs by a sweep over the boxes sorted by `x.min` (a reach wider than any slack), then the box rule. */
function brutePairs(boxes: readonly Aabb2[], slack: Epsilon): [number, number][] {
  const order = boxes.map((_, i) => i).sort((i, j) => boxes[i]!.x.min - boxes[j]!.x.min);
  const pairs: [number, number][] = [];
  order.forEach((i, k) => {
    for (let l = k + 1; l < order.length && boxes[order[l]!]!.x.min <= boxes[i]!.x.max + 1e-6; l++) {
      const j = order[l]!;
      if (meet(boxes[i]!, boxes[j]!, slack)) pairs.push(i < j ? [i, j] : [j, i]);
    }
  });
  return pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

describe('BoxIndex', () => {
  for (const count of [1_000, 10_000]) {
    for (const mixed of [false, true]) {
      test(`matches brute force on ${count} ${mixed ? 'mixed' : 'uniform'} boxes`, () => {
        const boxes = randomBoxes(count + Number(mixed), count, mixed);
        boxes.splice(count / 2, 0, ...unbounded);
        const index = BoxIndex.build(boxes);
        expect(index.size).toBe(boxes.length);
        for (const slack of [Epsilon.preferIn, Epsilon.preferOut]) {
          for (const query of randomBoxes(7, 20, true)) {
            expect(index.overlapping(query, slack)).toEqual(brute(boxes, query, slack));
            expect(index.containing(query.min(), slack)).toEqual(brute(boxes, Aabb2.fromPoints(query.min()), slack));
          }
          expect(index.pairs(slack)).toEqual(brutePairs(boxes, slack));
        }
      });
    }
  }

  test('an empty index finds nothing', () => {
    const index = BoxIndex.build([]);
    expect(index.size).toBe(0);
    expect(index.overlapping(Aabb2.infinite())).toEqual([]);
    expect(index.containing(new Vec2(0, 0))).toEqual([]);
    expect(index.pairs()).toEqual([]);
  });

  test('single items, zero-size boxes and unbounded boxes', () => {
    expect(BoxIndex.build([box(0, 0, 1, 1)]).containing(new Vec2(1, 1))).toEqual([0]);
    expect(BoxIndex.build([box(0, 0, 1, 1)]).containing(new Vec2(1, 1), Epsilon.preferOut)).toEqual([]);
    const index = BoxIndex.build([box(2, 2, 2, 2), ...unbounded, box(2, 2, 2, 2)]);
    expect(index.containing(new Vec2(2, 2))).toEqual([0, 3, 4]);
    expect(index.containing(new Vec2(2, 2), Epsilon.preferOut)).toEqual([3]);
    expect(index.pairs().join(' ')).toBe('0,3 0,4 1,2 1,3 2,3 3,4');
    expect(index.overlapping(box(0, 49, 1, 51), Epsilon.preferOut)).toEqual([2, 3]);
  });

  test('touching boxes meet with preferIn only', () => {
    const index = BoxIndex.build([box(0, 0, 1, 1), box(1, 0, 2, 1), box(1 + 2e-6, 0, 3, 1)]);
    expect(index.pairs().join(' ')).toBe('0,1 1,2');
    expect(index.pairs(Epsilon.preferOut)).toEqual([[1, 2]]);
    expect(index.overlapping(box(1, 0.5, 1, 0.5))).toEqual([0, 1]);
    expect(index.overlapping(box(1, 0.5, 1, 0.5), Epsilon.preferOut)).toEqual([]);
  });
});
