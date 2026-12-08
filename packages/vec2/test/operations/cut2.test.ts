import { describe, expect, test } from 'bun:test';
import { Vec2 } from '../../src/core/vec2';
import { ArcPolyline2 } from '../../src/geometry/curves/arc-polyline2';
import { Polyline2 } from '../../src/geometry/curves/polyline2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { ArcPolygon2 } from '../../src/geometry/regions/arc-polygon2';
import { Circle2 } from '../../src/geometry/regions/circle2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { Boolean2, type Boolean2Result, type Boolean2Shape } from '../../src/operations/boolean2';
import { Cut2 } from '../../src/operations/cut2';
import { Relation2 } from '../../src/operations/relation2';

const V = (x: number, y: number) => new Vec2(x, y);
const points = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => V(xy[2 * i]!, xy[2 * i + 1]!));
const polygon = (...xy: number[]) => new Polygon2(points(...xy));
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

const polyline = (...xy: number[]) => new Polyline2(points(...xy));
const json = (shapes: readonly { toJson(): unknown }[]) => JSON.stringify(shapes.map((shape) => shape.toJson()));
const hasArcs = (piece: Boolean2Result) => piece.regions!.some((region) => region.sagittas.some((s) => s !== 0));

describe('Cut2.byCurves', () => {
  test('a zigzag across a square: two straight pieces; inputs unchanged', () => {
    const cut = polyline(-1, 5, 3, 2, 6, 8, 11, 5);
    const before = json([square, cut]);
    const pieces = Cut2.byCurves([square], [cut]);
    expect(pieces.length).toBe(2);
    expect(pieces.every((piece) => piece.regions === undefined && piece.polygons.length === 1)).toBe(true);
    expectTiling([square], pieces);
    expect(json([square, cut])).toBe(before);
  });

  test('the comb across its teeth: four pieces; two crossing cuts: four quarters', () => {
    expect(Cut2.byCurves([comb], [polyline(-1, 5, 11, 5)]).length).toBe(4);
    const quarters = Cut2.byCurves([square], [polyline(-1, 5, 11, 5), polyline(5, -1, 5, 11)]);
    expect(quarters.map(area)).toEqual([25, 25, 25, 25]);
    expectTiling([square], quarters);
  });

  test('holes: one no cut touches stays a hole of one piece; a cut through one opens it', () => {
    const beside = Cut2.byCurves([square, hole], [polyline(1, -1, 1, 11)]);
    expect(beside.map((piece) => holes(piece).length).sort()).toEqual([0, 1]);
    expectTiling([square, hole], beside);
    const through = Cut2.byCurves([square, hole], [polyline(5, -1, 5, 11)]);
    expect(through.map((piece) => holes(piece).length)).toEqual([0, 0]);
    expectTiling([square, hole], through);
    const diamond = polygon(5, 3, 3, 5, 5, 7, 7, 5);
    expectTiling([square, diamond], Cut2.byCurves([square, diamond], [polyline(-1, 7, 11, 7)]));
  });

  test('arcs stay exact, in the subject and in the cut', () => {
    const byPolyline = Cut2.byCurves([disc, discHole], [polyline(-6, -1, 0, 1, 6, -1)]);
    expect(byPolyline.length).toBe(2);
    expect(byPolyline.every((piece) => piece.polygons.length === 0 && hasArcs(piece))).toBe(true);
    expectTiling([disc, discHole], byPolyline);
    const byArc = Cut2.byCurves([square], [new ArcPolyline2(points(-1, 5, 11, 5), [2])]);
    expect(byArc.length).toBe(2);
    expect(byArc.every(hasArcs)).toBe(true);
    expectTiling([square], byArc);
  });

  test('cuts that separate nothing leave one piece per island', () => {
    const cases: [Boolean2Shape[], Polyline2, number][] = [
      [[square], polyline(-1, 5, 5, 5), 1], // dangling
      [[square], polyline(2, 2, 8, 8), 1], // wholly inside
      [[square], polyline(0, -1, 0, 11), 1], // along an edge
      [[square, hole], polyline(5, -1, 5, 3), 1], // a slit to the hole
      [[disc, discHole], polyline(-6, 0, -1, 0), 1], // a slit to the hole, with arcs
      [[square], polyline(-1, 5, 11, 5, 11, 8, 5, 8), 2], // across, then a dangling end
    ];
    for (const [subject, cut, count] of cases) {
      const pieces = Cut2.byCurves(subject, [cut]);
      expect(pieces.length).toBe(count);
      expectTiling(subject, pieces);
    }
    expect(holes(Cut2.byCurves([square, hole], [polyline(5, -1, 5, 3)])[0]!).length).toBe(1);
  });

  test('overlapping shapes are cut as their union', () => {
    const pieces = Cut2.byCurves([square, polygon(5, 5, 15, 5, 15, 15, 5, 15)], [polyline(-1, 7, 16, 7)]);
    expect(pieces.map(area).sort((a, b) => a - b)).toEqual([80, 95]);
  });
});
