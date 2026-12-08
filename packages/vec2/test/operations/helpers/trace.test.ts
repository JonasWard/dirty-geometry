import { describe, expect, test } from 'bun:test';
import { Epsilon } from '../../../src/core/epsilon';
import { Vec2 } from '../../../src/core/vec2';
import { Arc2 } from '../../../src/geometry/primitives/arc2';
import type { ArrangementEdge } from '../../../src/operations/helpers/curve-boolean/arrangement';
import { traceLoops } from '../../../src/operations/helpers/curve-boolean/trace';

const vertices = [new Vec2(-1, 0), new Vec2(1, 0)];
const edge = (from: number, to: number, sagitta: number): ArrangementEdge => ({
  from,
  to,
  sagitta,
  source: new Arc2(vertices[from]!, vertices[to]!, sagitta),
  t0: 0,
  t1: 1,
});

describe('traceLoops', () => {
  test('an arc cut across a unit disc, kept both ways, gives two pieces', () => {
    // An arc across the disc in both orientations and the disc's halves. The walk starts along the arc's reverse,
    // so at its end the arc itself is the way straight back.
    const edges = [edge(1, 0, -0.5), edge(0, 1, -1), edge(1, 0, -1), edge(0, 1, 0.5)];
    const loops = traceLoops(vertices, edges, Epsilon.preferIn).map(({ region }) => region);
    expect(loops.length).toBe(2);
    expect(loops.reduce((sum, loop) => sum + loop.signedArea(), 0)).toBeCloseTo(Math.PI, 9);
  });
});
