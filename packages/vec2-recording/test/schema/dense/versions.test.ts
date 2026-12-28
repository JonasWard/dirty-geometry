import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  frozenFile,
  readVersions,
  releaseProblems,
  schemaHash,
  versionOf,
} from '../../../../../scripts/schema-versions';

const { released } = readVersions();
const versions = { current: 2, released };

describe('released schema versions', () => {
  test('every released schema is kept as it was', () => {
    expect(releaseProblems(versions, released)).toEqual([]);
  });

  test('an unreleased schema is only a problem at the gate', () => {
    expect(releaseProblems({ ...versions, current: 0 }, released)).toEqual([expect.stringContaining('no version yet')]);
  });

  test('a released version is not removed, given to another schema, or edited', () => {
    const { 1: first, ...rest } = released;
    expect(releaseProblems({ ...versions, released: rest }, released)).toEqual([
      'Version 1 was removed; its links would stop opening',
    ]);
    const reused = { ...released, 1: { ...first!, hash: 'other' } };
    expect(releaseProblems({ ...versions, released: reused }, released)).toContainEqual(
      expect.stringContaining('Version 1 was given to another schema'),
    );
    const edited = (version: string) => readFileSync(frozenFile(version), 'utf8').replace('"max":7,', '"max":8,');
    expect(releaseProblems(versions, released, edited)).toHaveLength(Object.keys(released).length);
  });

  test('a number range is part of the schema, the layout of its file is not', () => {
    const file = readFileSync(frozenFile(2), 'utf8');
    expect(versionOf(JSON.stringify(JSON.parse(file)), released)).toBe(2);
    expect(schemaHash(file.replace('"max":7,', '"max":8,'))).not.toBe(schemaHash(file));
  });
});
