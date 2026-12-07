import { describe, expect, test } from 'bun:test';
import { Vec2 } from '../../src/core/vec2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { ArcPolygon2 } from '../../src/geometry/regions/arc-polygon2';
import { Circle2 } from '../../src/geometry/regions/circle2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { Boolean2, type Boolean2Result, type Boolean2Shape } from '../../src/operations/boolean2';
import { Cut2 } from '../../src/operations/cut2';
import { Relation2 } from '../../src/operations/relation2';

const V = (x: number, y: number) => new Vec2(x, y);
const polygon = (...xy: number[]) =>
  new Polygon2(Array.from({ length: xy.length / 2 }, (_, i) => V(xy[2 * i]!, xy[2 * i + 1]!)));
const square = polygon(0, 0, 10, 0, 10, 10, 0, 10);
const hole = polygon(3, 3, 3, 7, 7, 7, 7, 3);
/** A base 0 ≤ y ≤ 2 with three teeth up to y = 10. */
const comb = polygon(0, 0, 10, 0, 10, 10, 8, 10, 8, 2, 6, 2, 6, 10, 4, 10, 4, 2, 2, 2, 2, 10, 0, 10);
const disc = ArcPolygon2.fromCircle2(new Circle2(V(0, 0), 5));
const discHole = ArcPolygon2.fromCircle2(new Circle2(V(1, 0), 2)).inverse();
const vertical = (x: number) => new InfiniteLine2(V(x, 0), V(0, 1));

const loops = (result: Boolean2Result) => [...result.polygons, ...(result.regions ?? [])];
const area = (result: Boolean2Result) => loops(result).reduce((sum, loop) => sum + loop.signedArea(), 0);
const outers = (result: Boolean2Result) => loops(result).filter((loop) => loop.signedArea() > 0);
const holes = (result: Boolean2Result) => loops(result).filter((loop) => loop.signedArea() < 0);

/** The pieces tile the subject: their areas add up, their union has the same area, and no two overlap. */
function expectTiling(subject: readonly Boolean2Shape[], pieces: readonly Boolean2Result[]): void {
  const whole = area(Boolean2.union(subject));
  const scale = Math.max(1, whole);
  expect(Math.abs(pieces.reduce((sum, piece) => sum + area(piece), 0) - whole)).toBeLessThan(1e-9 * scale);
  expect(Math.abs(area(Boolean2.union(pieces.flatMap(loops))) - whole)).toBeLessThan(1e-9 * scale);
  const islands = pieces.flatMap(outers);
  for (let i = 0; i < islands.length; i++) {
    for (let j = i + 1; j < islands.length; j++) {
      expect(['touch', 'disjoint']).toContain(Relation2.relate(islands[i]!, islands[j]!));
    }
  }
}

describe('Cut2.byLine', () => {
  test('a square split down x = 4: left of an upward line is x < 4', () => {
    const { left, right } = Cut2.byLine([square], vertical(4));
    expect(area(left)).toBeCloseTo(40, 9);
    expect(area(right)).toBeCloseTo(60, 9);
    expect(left.polygons[0]!.containsPoint(V(1, 5))).toBe(true);
    expectTiling([square], [left, right]);
  });

  test('the comb cut across its teeth: three teeth above, the base below', () => {
    const before = JSON.stringify(comb.toJson());
    const { left, right } = Cut2.byLine([comb], new InfiniteLine2(V(0, 5), V(1, 0)));
    expect([outers(left).length, outers(right).length]).toEqual([3, 1]);
    expectTiling([comb], [left, right]);
    expect(JSON.stringify(comb.toJson())).toBe(before);
  });

  test('a line through a hole opens it; one beside it leaves it a hole on one side', () => {
    const through = Cut2.byLine([square, hole], vertical(5));
    expect([holes(through.left).length, holes(through.right).length]).toEqual([0, 0]);
    expectTiling([square, hole], [through.left, through.right]);
    const beside = Cut2.byLine([square, hole], vertical(1));
    expect([holes(beside.left).length, holes(beside.right).length]).toEqual([0, 1]);
    expectTiling([square, hole], [beside.left, beside.right]);
  });

  test('arcs stay exact', () => {
    const { left, right } = Cut2.byLine([disc, discHole], vertical(1.5));
    for (const side of [left, right]) {
      expect(side.polygons).toEqual([]);
      expect(side.regions!.some((region) => region.sagittas.some((s) => s !== 0))).toBe(true);
    }
    expect(area(left) + area(right)).toBeCloseTo(21 * Math.PI, 9);
    expectTiling([disc, discHole], [left, right]);
  });

  test('a line that misses leaves one side empty', () => {
    const { left, right } = Cut2.byLine([square], vertical(20));
    expect(loops(right)).toEqual([]);
    expect(area(left)).toBeCloseTo(100, 9);
  });
});
