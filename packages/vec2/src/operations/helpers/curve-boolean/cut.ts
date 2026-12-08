/**
 * Cutting regions along curves on the arrangement of their boundaries and the cuts. A boundary piece is kept
 * where the region is on one side only; a cut piece with the region on both sides is kept both ways, so it bounds
 * the pieces on either side. Cut pieces that bound nothing (dangling ends, slits) are dropped before the loops are
 * grouped into pieces.
 */
import type { Epsilon } from '../../../core/epsilon';
import type { Vec2 } from '../../../core/vec2';
import type { CurveSegment2 } from '../../../geometry/curves/arc-intersections';
import type { ArcPolygon2 } from '../../../geometry/regions/arc-polygon2';
import { insideByRule, type FillRule } from '../../../geometry/regions/winding';
import { buildArrangement, type ArrangementEdge } from './arrangement';
import { sideProbes } from './exact';
import { groupIslands, type Island } from './islands';
import { traceLoops } from './trace';
import { ArcWindingIndex } from './winding-index';

/** Retracing stops after this many rounds of bridge removal (each removes at least one cut piece). */
const MAX_ROUNDS = 32;

/** @internal The pieces of the region of `subject` (by `rule`) cut along `cuts`, each an outer loop and its holes. */
export function cutIslands(
  subject: readonly ArcPolygon2[],
  cuts: readonly CurveSegment2[],
  rule: FillRule,
  slack: Epsilon,
): Island<ArcPolygon2>[] {
  const winding = new ArcWindingIndex([subject]);
  const inside = (point: Vec2) => insideByRule(winding.winding(point)[0]!, rule);
  const isCut = new Set(cuts);
  const { vertices, edges } = buildArrangement([...subject.flatMap((loop) => loop.segments()), ...cuts], slack);
  // Per kept edge: the region on its left or right only, or on both sides of a cut.
  const kept = new Map<number, 'left' | 'right' | 'both'>();
  edges.forEach((edge, index) => {
    const [left, right] = sideProbes(edge, Math.abs(slack.value)).map(inside);
    if (left !== right) kept.set(index, left ? 'left' : 'right');
    else if (left && isCut.has(edge.source)) kept.set(index, 'both');
  });

  for (let round = 0; round < MAX_ROUNDS; round++) {
    dropDangling(edges, kept);
    const origin: number[] = [];
    const directed = [...kept].flatMap(([index, side]) => {
      const edge = edges[index]!;
      const reversed = { ...edge, from: edge.to, to: edge.from, sagitta: -edge.sagitta };
      const ways = side === 'both' ? [edge, reversed] : [side === 'left' ? edge : reversed];
      origin.push(...ways.map(() => index));
      return ways;
    });
    const loops = traceLoops(vertices, directed, slack);
    // A bridge (a slit from the outline to a hole, say) has the same piece on both sides: one loop runs it both ways.
    const bridges = loops.flatMap(({ walk }) => {
      const seen = new Set<number>();
      return walk.map((i) => origin[i]!).filter((index) => seen.has(index) || !seen.add(index));
    });
    if (bridges.length === 0) {
      return groupIslands(loops.map(({ region }) => region)).filter(
        ({ outer, holes }) => outer.area() - holes.reduce((sum, hole) => sum + hole.area(), 0) > slack.sq,
      );
    }
    for (const index of bridges) kept.delete(index);
  }
  throw new Error(`Cut2: bridges remain after ${MAX_ROUNDS} rounds`);
}

/** Drop cut pieces with an end that no other kept piece uses, until there are none. */
function dropDangling(edges: readonly ArrangementEdge[], kept: Map<number, 'left' | 'right' | 'both'>): void {
  const degree = new Map<number, number>();
  const bump = (vertex: number, by: number) => degree.set(vertex, (degree.get(vertex) ?? 0) + by);
  for (const index of kept.keys()) [edges[index]!.from, edges[index]!.to].forEach((vertex) => bump(vertex, 1));
  for (let changed = true; changed; ) {
    changed = false;
    for (const [index, side] of kept) {
      const { from, to } = edges[index]!;
      if (side !== 'both' || (degree.get(from)! > 1 && degree.get(to)! > 1)) continue;
      kept.delete(index);
      bump(from, -1);
      bump(to, -1);
      changed = true;
    }
  }
}
