/** BoxIndex: box, point and pair queries over a few hundred boxes, timed against a brute-force scan. */
import { Aabb2 } from '../../src/bounds/aabb2';
import { Epsilon } from '../../src/core/epsilon';
import type { Index } from '../../src/core/numbers';
import { Vec2 } from '../../src/core/vec2';
import { Ray2 } from '../../src/geometry/primitives/ray2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { BoxIndex, spansMeet } from '../../src/spatial/box-index';
import { flower } from '../arc-shapes';
import { mulberry32 } from '../random';

/** An item: a box, or a shape that the index sees as its box. */
export type BoxIndexItem = Aabb2 | Polygon2 | ReturnType<typeof flower> | Ray2;

export type BoxIndexScenario = { name: string; items: BoxIndexItem[]; query: Aabb2 | Vec2 | 'pairs' };

const v = (x: number, y: number) => new Vec2(x, y);
const box = (x: number, y: number, w: number, h: number) => Aabb2.fromPoints(v(x, y), v(x + w, y + h));

/** `count` boxes in a 100 × 100 square, sides up to `size`; every `hugeEvery`-th one is 40 wide. */
function randomBoxes(seed: number, count: number, size: number, hugeEvery = Infinity): Aabb2[] {
  const random = mulberry32(seed);
  return Array.from({ length: count }, (_, i) => {
    const side = i % hugeEvery === 0 ? 40 : size;
    return box(random() * 100, random() * 100, (0.2 + random()) * side, (0.2 + random()) * side);
  });
}

/** Small hexagons and flowers on a jittered 8 × 6 grid. */
function randomShapes(seed: number): BoxIndexItem[] {
  const random = mulberry32(seed);
  return Array.from({ length: 48 }, (_, i) => {
    const centre = v((i % 8) * 12 + 6 + random() * 4, Math.floor(i / 8) * 16 + 8 + random() * 4);
    const radius = 3 + random() * 4;
    if (i % 2) return flower(centre, 5, radius, 0.3 * radius, random());
    const turn = (k: number) => ((k + random() * 0.5) * Math.PI) / 3;
    return new Polygon2(
      Array.from({ length: 6 }, (_, k) => centre.add(v(Math.cos(turn(k)), Math.sin(turn(k))).scale(radius))),
    );
  });
}

const ray = new Ray2(v(5, 62), v(1, 0));

export const boxIndexScenarioRows: BoxIndexScenario[][] = [
  [
    { name: 'Box query', items: randomBoxes(1, 300, 5), query: box(30, 40, 25, 20) },
    { name: 'Point query', items: randomBoxes(2, 300, 10), query: v(50, 50) },
    { name: 'All overlapping pairs', items: randomBoxes(3, 150, 6), query: 'pairs' },
  ],
  [
    { name: 'Mixed sizes', items: randomBoxes(4, 300, 3, 60), query: box(60, 10, 20, 30) },
    { name: 'Shapes by their boxes', items: randomShapes(5), query: box(25, 20, 40, 35) },
    { name: 'Unbounded ray', items: [ray, ...randomBoxes(6, 200, 5)], query: box(55, 50, 20, 20) },
  ],
];

export const boxOfItem = (item: BoxIndexItem): Aabb2 => (item.type === 'Aabb2' ? item : item.aabb2());

/** Mean time of `run` over 50 calls. */
function timeMs(run: () => unknown): number {
  const start = performance.now();
  for (let i = 0; i < 50; i++) run();
  return (performance.now() - start) / 50;
}

/** The hits (items in any pair, for `pairs`), whether they match the scan, and both times per query. */
export function evaluateBoxIndexScenario({ items, query }: BoxIndexScenario) {
  const boxes = items.map(boxOfItem);
  const viaIndex = (): Index[] | [Index, Index][] => {
    const index = BoxIndex.build(boxes);
    return query === 'pairs'
      ? index.pairs()
      : query.type === 'Vec2'
        ? index.containing(query)
        : index.overlapping(query);
  };
  const meets = (a: Aabb2, b: Aabb2) =>
    spansMeet(a.x.min, a.x.max, b.x.min, b.x.max, Epsilon.preferIn) &&
    spansMeet(a.y.min, a.y.max, b.y.min, b.y.max, Epsilon.preferIn);
  const brute = () => {
    if (query !== 'pairs') return boxes.flatMap((b, i) => (meets(b, Aabb2.union(query)) ? [i] : []));
    return boxes.flatMap((a, i) => boxes.flatMap((b, j) => (i < j && meets(a, b) ? [[i, j]] : [])));
  };
  const found = viaIndex();
  const pairs = query === 'pairs' ? (found as [Index, Index][]) : [];
  const hits = query === 'pairs' ? [...new Set(pairs.flat())].sort((a, b) => a - b) : (found as Index[]);
  const same = JSON.stringify(found) === JSON.stringify(brute());
  return { hits, pairs, same, indexMs: timeMs(viaIndex), bruteMs: timeMs(brute) };
}
