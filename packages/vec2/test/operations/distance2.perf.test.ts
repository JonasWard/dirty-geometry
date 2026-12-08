import { describe, expect, test } from 'bun:test';
import { Vec2 } from '../../src/core/vec2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { Distance2 } from '../../src/operations/distance2';

const runPerf = process.env.PERF === '1';

/** A wavy loop of `count` vertices around `centre`. */
function wavy(count: number, centre: Vec2): Polygon2 {
  return new Polygon2(
    Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      return centre.add(new Vec2(Math.cos(angle), Math.sin(angle)).scale(5 + Math.sin(i * 0.7)));
    }),
  );
}

describe.skipIf(!runPerf)('Distance2 performance (PERF=1)', () => {
  test('two 1000-vertex polygons', () => {
    const [a, b] = [wavy(1000, new Vec2(0, 0)), wavy(1000, new Vec2(14, 3))];
    Distance2.closest(a, b);
    const start = performance.now();
    const result = Distance2.closest(a, b);
    expect(performance.now() - start).toBeLessThan(100);
    expect(result.distance).toBeGreaterThan(0);
  });
});
