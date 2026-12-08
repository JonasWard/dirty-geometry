import { expect, test } from 'bun:test';
import { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { colourFaces, colourGraph, colourHalfEdgeFaces, faceAdjacency } from '../src/colouring/face-colouring';
import { createFromNGon } from '../src/he-graph/factory';
import { NGonMesh } from '../src/he-graph/ngon-mesh';

/** True when no two neighbours share a colour. */
function isProper(adjacency: readonly (readonly number[])[], colours: readonly number[]): boolean {
  return adjacency.every((neighbours, f) => neighbours.every((g) => colours[f] !== colours[g]));
}

/** Quads of a `columns` × `rows` grid, vertex `x + y * (columns + 1)`. */
function quadGrid(columns: number, rows: number): number[][] {
  const at = (x: number, y: number) => x + y * (columns + 1);
  const faces: number[][] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) faces.push([at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]);
  return faces;
}

test('a quad grid needs two colours, and they are balanced', () => {
  const faces = quadGrid(6, 4);
  const colours = colourFaces(faces);
  expect(isProper(faceAdjacency(faces), colours)).toBe(true);
  const counts = [0, 1, 2, 3].map((c) => colours.filter((x) => x === c).length).filter((n) => n > 0);
  expect(Math.max(...counts)).toBeLessThanOrEqual(2 * Math.min(...counts));
});

test('a pentagon ringed by five quads needs all four colours', () => {
  const ring = [0, 1, 2, 3, 4].map((i) => [i, i + 5, ((i + 1) % 5) + 5, (i + 1) % 5]);
  const faces = [[0, 1, 2, 3, 4], ...ring];
  const colours = colourFaces(faces);
  expect(isProper(faceAdjacency(faces), colours)).toBe(true);
  expect(new Set(colours).size).toBe(4);
  expect(() => colourFaces(faces, { colours: 3 })).toThrow(RangeError);
});

test('a 300-triangle mesh is coloured properly', () => {
  const faces = quadGrid(15, 10).flatMap(([a, b, c, d], i) =>
    i % 2
      ? [
          [a!, b!, c!],
          [a!, c!, d!],
        ]
      : [
          [a!, b!, d!],
          [b!, c!, d!],
        ],
  );
  expect(faces.length).toBe(300);
  expect(isProper(faceAdjacency(faces), colourFaces(faces))).toBe(true);
});

test('faces sharing only a corner are not neighbours', () => {
  expect(
    faceAdjacency([
      [0, 1, 2],
      [0, 3, 4],
    ]),
  ).toEqual([[], []]);
});

test('K5 has no four-colouring', () => {
  const k5 = [0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4].filter((j) => j !== i));
  expect(() => colourGraph(k5)).toThrow(RangeError);
  expect(isProper(k5, colourGraph(k5, { colours: 5 }))).toBe(true);
});

test('half-edge faces are coloured through their twins', () => {
  const vertices = [0, 1, 2, 3, 4, 5].map((i) => new Vec2(i % 3, Math.floor(i / 3)));
  const graph = createFromNGon(
    new NGonMesh(vertices, [
      [0, 1, 4, 3],
      [1, 2, 5, 4],
    ]),
  );
  const colours = colourHalfEdgeFaces(graph);
  expect(colours[0]).not.toBe(colours[1]);
});
