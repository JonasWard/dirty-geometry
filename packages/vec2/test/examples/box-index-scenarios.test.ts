import { describe, expect, test } from 'bun:test';
import { boxIndexScenarioRows, evaluateBoxIndexScenario } from '../../examples/box-index/scenarios';

describe('BoxIndex demo scenarios', () => {
  for (const scenario of boxIndexScenarioRows.flat()) {
    test(`${scenario.name}: hits match a brute-force scan`, () => {
      const { hits, pairs, same } = evaluateBoxIndexScenario(scenario);
      expect(same).toBe(true);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.length).toBeLessThan(scenario.items.length);
      if (scenario.query === 'pairs') expect(pairs.length).toBeGreaterThan(0);
      if (scenario.items[0]!.type === 'Ray2') expect(hits).toContain(0);
    });
  }
});
