import { describe, expect, test } from 'bun:test';
import { Aabb2 } from '../../src/bounds/aabb2';
import { Vec2 } from '../../src/core/vec2';
import { BoxIndex } from '../../src/spatial/box-index';
import { mulberry32 } from '../../examples/random';

/** `count` boxes of up to `size` in a 1000 × 1000 square. */
function randomBoxes(seed: number, count: number, size: number): Aabb2[] {
  const random = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const [x, y] = [random() * 1000, random() * 1000];
    return Aabb2.fromPoints(new Vec2(x, y), new Vec2(x + random() * size, y + random() * size));
  });
}

function medianMs(run: () => void, iterations = 5): number {
  for (let i = 0; i < 2; i++) run();

  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }

  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)]!;
}

describe.skipIf(process.env.PERF !== '1')('BoxIndex performance', () => {
  const boxes = randomBoxes(1, 100_000, 4);
  const index = BoxIndex.build(boxes);
  const queries = randomBoxes(2, 100, 20);

  test('builds 100k boxes within budget', () => {
    const ms = medianMs(() => BoxIndex.build(boxes));
    console.log(`[BoxIndex] build 100k: ${ms.toFixed(1)}ms median`);
    expect(ms).toBeLessThan(300);
  });

  test('100 box and 100 point queries over 100k boxes stay within budget', () => {
    const boxMs = medianMs(() => queries.forEach((query) => index.overlapping(query)));
    const pointMs = medianMs(() => queries.forEach((query) => index.containing(query.center())));
    console.log(`[BoxIndex] 100 box queries: ${boxMs.toFixed(2)}ms, 100 point queries: ${pointMs.toFixed(2)}ms median`);
    expect(boxMs).toBeLessThan(10);
    expect(pointMs).toBeLessThan(10);
  });

  test('pairs on 10k boxes stay within budget', () => {
    const small = BoxIndex.build(randomBoxes(3, 10_000, 10));
    const ms = medianMs(() => small.pairs());
    console.log(`[BoxIndex] pairs 10k: ${ms.toFixed(1)}ms median (${small.pairs().length} pairs)`);
    expect(ms).toBeLessThan(100);
  });
});
