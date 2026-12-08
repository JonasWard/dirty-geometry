/** Cut2: regions cut by an infinite line (both sides) and by open curves (one result per piece). */
import { Vec2 } from '../../src/core/vec2';
import { ArcPolyline2 } from '../../src/geometry/curves/arc-polyline2';
import { Polyline2 } from '../../src/geometry/curves/polyline2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import type { Boolean2Result, Boolean2Shape } from '../../src/operations/boolean2';
import { Cut2 } from '../../src/operations/cut2';
import { annulus, flower } from '../arc-shapes';

export type Cut2Section = 'line' | 'curves' | 'ignored';

export type Cut2Scenario = {
  name: string;
  section: Cut2Section;
  subject: Boolean2Shape[];
  cut: InfiniteLine2 | (Polyline2 | ArcPolyline2)[];
  /** Outer loops in the result: one per piece. */
  pieces: number;
};

const v = (x: number, y: number) => new Vec2(x, y);
const points = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => v(xy[2 * i]!, xy[2 * i + 1]!));
const polygon = (...xy: number[]) => new Polygon2(points(...xy));
const polyline = (...xy: number[]) => new Polyline2(points(...xy));
const square = polygon(0, 0, 4, 0, 4, 4, 0, 4);
const hole = polygon(1.5, 1.5, 1.5, 2.5, 2.5, 2.5, 2.5, 1.5);
const comb = polygon(0, 0, 5, 0, 5, 4, 4, 4, 4, 1, 3, 1, 3, 4, 2, 4, 2, 1, 1, 1, 1, 4, 0, 4);
const hexagon = new Polygon2(
  Array.from({ length: 6 }, (_, i) => v(Math.cos((i / 3) * Math.PI), Math.sin((i / 3) * Math.PI)).scale(2)),
);
const ring = annulus(0, 0, 2, 0.8);

const row = (section: Cut2Section, cases: [string, Boolean2Shape[], Cut2Scenario['cut'], number][]): Cut2Scenario[] =>
  cases.map(([name, subject, cut, pieces]) => ({ name, section, subject, cut, pieces }));

export const lineScenarios = row('line', [
  ['Convex hexagon', [hexagon], new InfiniteLine2(v(0, 0.5), v(1, 0.4)), 2],
  ['Comb across its teeth', [comb], new InfiniteLine2(v(0, 2.5), v(1, 0)), 4],
  ['Through a hole', [square, hole], new InfiniteLine2(v(2, 0), v(0.3, 1)), 2],
  ['Flower, exact arcs', [flower(v(0, 0), 5, 2, 0.6)], new InfiniteLine2(v(0, -0.3), v(1, 0.5)), 2],
]);

export const curveScenarios = row('curves', [
  ['Zigzag polyline', [square], [polyline(-0.5, 1, 1, 4.5, 2, -0.5, 3, 4.5, 4.5, 2)], 5],
  ['Arc cut, exact arcs', [...ring], [new ArcPolyline2(points(-2.5, -1, 2.5, -1), [1.6])], 2],
  ['Through a hole', [square, hole], [polyline(-0.5, 3.5, 4.5, 0.5)], 2],
  ['Several cuts', [hexagon], [polyline(-2.5, 0, 2.5, 0), polyline(0, -2.5, 0, 2.5), polyline(-2, 2, 2, -2)], 6],
]);

export const ignoredScenarios = row('ignored', [
  ['Dangling cut', [square], [polyline(-0.5, 2, 2, 2.5)], 1],
  ['Slit to a hole', [square, hole], [polyline(2, -0.5, 2, 1.5)], 1],
  ['Cut along an edge', [square], [polyline(-0.5, 0, 4.5, 0)], 1],
  ['Across, then dangling', [square], [polyline(-0.5, 1, 4.5, 1, 4.5, 3, 2, 3)], 2],
]);

export const cutScenarioRows = [lineScenarios, curveScenarios, ignoredScenarios] as const;

export const cutScenarios: Cut2Scenario[] = cutScenarioRows.flat();

/** The pieces: the two sides of a line, or one result per piece of a curve cut. */
export function evaluateCutScenario(scenario: Cut2Scenario): Boolean2Result[] {
  if (scenario.cut instanceof InfiniteLine2) {
    const { left, right } = Cut2.byLine(scenario.subject, scenario.cut);
    return [left, right];
  }
  return Cut2.byCurves(scenario.subject, scenario.cut);
}
