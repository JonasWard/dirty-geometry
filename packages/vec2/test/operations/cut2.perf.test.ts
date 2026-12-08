import { describe, expect, test } from 'bun:test';
import { Vec2 } from '../../src/core/vec2';
import { Polyline2 } from '../../src/geometry/curves/polyline2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { Cut2 } from '../../src/operations/cut2';

const runPerf = process.env.PERF === '1';

describe.skipIf(!runPerf)('Cut2 performance (PERF=1)', () => {
  test('a 1000-vertex polygon cut by a 20-segment zigzag', () => {
    const polygon = new Polygon2(
      Array.from({ length: 1000 }, (_, i) => {
        const angle = (2 * Math.PI * i) / 1000;
        return new Vec2(Math.cos(angle), Math.sin(angle)).scale(5 + Math.sin(i * 0.7));
      }),
    );
    const cut = new Polyline2(Array.from({ length: 21 }, (_, i) => new Vec2(-7 + 0.7 * i, i % 2 ? 1 : -1)));
    Cut2.byCurves([polygon], [cut]);
    const start = performance.now();
    const pieces = Cut2.byCurves([polygon], [cut]);
    expect(performance.now() - start).toBeLessThan(60);
    expect(pieces.length).toBeGreaterThan(2);
  });
});
