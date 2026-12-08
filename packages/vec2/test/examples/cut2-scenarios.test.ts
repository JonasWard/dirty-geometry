import { describe, expect, test } from 'bun:test';
import { cutScenarios, evaluateCutScenario } from '../../examples/cut2/scenarios';
import { Boolean2, type Boolean2Result } from '../../src/operations/boolean2';

const loops = (result: Boolean2Result) => [...result.polygons, ...(result.regions ?? [])];
const area = (results: readonly Boolean2Result[]) =>
  results.flatMap(loops).reduce((sum, loop) => sum + loop.signedArea(), 0);

describe('Cut2 demo scenarios', () => {
  for (const scenario of cutScenarios) {
    test(`${scenario.name}: ${scenario.pieces} piece(s) that add up to the subject`, () => {
      const pieces = evaluateCutScenario(scenario);
      expect(pieces.flatMap(loops).filter((loop) => loop.signedArea() > 0).length).toBe(scenario.pieces);
      expect(area(pieces)).toBeCloseTo(area([Boolean2.union(scenario.subject)]), 9);
    });
  }
});
