import { describe, expect, test } from 'bun:test';
import { distanceScenarios, evaluateDistanceScenario } from '../../examples/distance2/scenarios';
import { Distance2 } from '../../src/operations/distance2';

describe('Distance2 demo scenarios', () => {
  for (const scenario of distanceScenarios) {
    test(`${scenario.name}: ${scenario.section === 'zero' ? 'zero' : 'a gap'}, the same both ways`, () => {
      const result = evaluateDistanceScenario(scenario);
      if (scenario.section === 'zero') expect(result.distance).toBe(0);
      else expect(result.distance).toBeGreaterThan(0.1);
      expect(Distance2.closest(scenario.b, scenario.a).distance).toBeCloseTo(result.distance, 9);
    });
  }
});
