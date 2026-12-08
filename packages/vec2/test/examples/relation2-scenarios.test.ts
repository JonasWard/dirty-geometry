import { describe, expect, test } from 'bun:test';
import { evaluateRelationScenario, relationScenarios } from '../../examples/relation2/scenarios';
import { Relation2, type Relation2Kind } from '../../src/operations/relation2';

const swapped: Partial<Record<Relation2Kind, Relation2Kind>> = { inside: 'contains', contains: 'inside' };

describe('Relation2 demo scenarios', () => {
  test('every tag is shown', () => {
    expect(new Set(relationScenarios.map((scenario) => scenario.tag)).size).toBe(6);
  });

  for (const scenario of relationScenarios) {
    test(`${scenario.name}: ${scenario.tag}, swapped both ways`, () => {
      expect(evaluateRelationScenario(scenario)).toBe(scenario.tag);
      expect(Relation2.relate(scenario.b, scenario.a)).toBe(swapped[scenario.tag] ?? scenario.tag);
    });
  }
});
