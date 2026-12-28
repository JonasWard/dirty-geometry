import { describe, expect, test } from 'bun:test';
import type { Definition } from '@dirty-geometry/vec2-recording/definition';
import { evaluate } from '@dirty-geometry/vec2-recording/evaluate';
import { checkDefinition } from '@dirty-geometry/vec2-recording/schema/typing';
import { visualisationMetas } from '../src/meta';
import { drawnItems } from '../src/playground/draw';
import { labExample, labExampleIds, playgroundHash } from '../src/playground/lab-examples';
import { decodeAppState, parseHash } from '../src/playground/url';

/** Demos the playground cannot build: it has no graph operations. Every other demo needs an example. */
const WITHOUT = ['graph/path-search', 'graph/edge-subgraph', 'graph/half-edge'];

const outputs = (definition: Definition, inputs = {}) =>
  JSON.stringify(evaluate(definition, { inputs }).outputs, (_, v) => (v?.toJson ? v.toJson() : v));

describe('lab examples', () => {
  test('every demo has one, but those the playground cannot build', () => {
    const keys = visualisationMetas.map((demo) => `${demo.library}/${demo.id}`);
    expect(labExampleIds.map((id) => `vec2/${id}`).sort()).toEqual(keys.filter((key) => !WITHOUT.includes(key)).sort());
    expect(WITHOUT.filter((key) => !keys.includes(key))).toEqual([]);
    expect(labExample('path-search')).toBeUndefined();
    expect(labExample('toString')).toBeUndefined();
  });

  test.each(labExampleIds.map((id) => [id]))('%s checks, runs, draws its outputs and survives the link', (id) => {
    const definition = labExample(id)!;
    expect(checkDefinition(definition).issues).toEqual([]);
    const evaluation = evaluate(definition);
    expect([...evaluation.cells].filter(([, result]) => 'error' in result)).toEqual([]);
    const { drawn } = drawnItems(definition, evaluation, { intermediates: false });
    expect(drawn.length).toBeGreaterThan(0);
    expect(decodeAppState(parseHash(playgroundHash(definition)).app).definition).toEqual(definition);
  });

  test.each(labExampleIds.map((id) => [id]))('%s answers to each of its inputs', (id) => {
    const definition = labExample(id)!;
    expect(definition.inputs.length).toBeGreaterThan(0);
    const before = outputs(definition);
    for (const { name, value } of definition.inputs) {
      const changed = (value as number) * (Number.isInteger(value) ? 2 : 1.2);
      expect([name, outputs(definition, { [name]: changed }) !== before]).toEqual([name, true]);
    }
  });
});
