import { expect, test } from 'bun:test';
import { buildImportGraph, relativeModule } from '../../../scripts/import-graph';

const SRC = 'packages/vec2-recording/src';
const SCHEMA = 'packages/vec2-recording/schema';

test('the schema and dense packing use only the definition types from src, never the recorder or replay', () => {
  const uses: string[] = [];
  for (const [file, targets] of buildImportGraph([SCHEMA])) {
    for (const target of targets) {
      const to = relativeModule(SRC, target);
      if (!to.startsWith('..')) uses.push(`${relativeModule(SCHEMA, file)} -> ${to}`);
    }
  }
  expect(uses.filter((use) => !/-> (definition|v3)$/.test(use))).toEqual([]);
  expect(uses).toContain('dense/definition -> definition');
});

test('src and schema import only themselves and vec2 src', () => {
  const outside: string[] = [];
  for (const [file, targets] of buildImportGraph([SRC, SCHEMA])) {
    for (const target of targets) {
      const own = !relativeModule('packages/vec2-recording', target).startsWith('..');
      const vec2 = !relativeModule('packages/vec2/src', target).startsWith('..');
      if (!own && !vec2) outside.push(`${relativeModule('packages/vec2-recording', file)} -> ${target}`);
    }
  }
  expect(outside).toEqual([]);
});
