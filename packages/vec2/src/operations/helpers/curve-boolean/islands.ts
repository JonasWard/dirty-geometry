import type { Vec2 } from '../../../core/vec2';

/** A counter-clockwise loop with the clockwise loops that are its holes. */
export type Island<T> = { outer: T; holes: T[] };

/** What grouping needs of a loop (`Polygon2` and `ArcPolygon2` both have it). */
export type IslandLoop = {
  readonly vertices: readonly Vec2[];
  signedArea(): number;
  area(): number;
  containsPoint(point: Vec2): boolean;
};

/**
 * @internal Attach each clockwise loop to the smallest counter-clockwise loop containing it. Clockwise loops
 * inside no counter-clockwise one stay islands on their own.
 */
export function groupIslands<T extends IslandLoop>(loops: readonly T[]): Island<T>[] {
  const islands: Island<T>[] = loops.filter((loop) => loop.signedArea() >= 0).map((outer) => ({ outer, holes: [] }));
  const byArea = [...islands].sort((a, b) => a.outer.area() - b.outer.area());

  for (const loop of loops) {
    if (loop.signedArea() >= 0) continue;
    const owner = byArea.find((island) => island.outer.containsPoint(loop.vertices[0]!));
    if (owner) owner.holes.push(loop);
    else islands.push({ outer: loop, holes: [] });
  }
  return islands;
}
