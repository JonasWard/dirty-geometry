import { describe, expect, test } from 'bun:test';
import { Epsilon } from '../../src/core/epsilon';
import { Vec2 } from '../../src/core/vec2';
import { InfiniteLine2 } from '../../src/geometry/primitives/infinite-line2';
import { Ray2 } from '../../src/geometry/primitives/ray2';
import { Circle2 } from '../../src/geometry/regions/circle2';
import { Polygon2 } from '../../src/geometry/regions/polygon2';
import { TriMesh2 } from '../../src/geometry/regions/tri-mesh2';
import { ConstrainedDelaunay } from '../../src/operations/constrained-delaunay';
import { Contains2 } from '../../src/operations/contains2';

const V = (x: number, y: number) => new Vec2(x, y);
const lowerHalfPlane = new InfiniteLine2(V(0, 0), V(1, 0)); // y <= 0

describe('Contains2 rays in half-planes (M16)', () => {
  test('a ray parallel to the boundary and strictly inside is contained with preferOut', () => {
    expect(Contains2.contains(lowerHalfPlane, new Ray2(V(0, -1), V(1, 0)), Epsilon.preferOut)).toBe(true);
  });

  test('a short ray that slowly leaves is not contained', () => {
    expect(Contains2.contains(lowerHalfPlane, new Ray2(V(0, -1), V(1e-3, 1e-7)))).toBe(false);
  });

  test('a ray heading deeper inside is contained; one heading out is not', () => {
    expect(Contains2.contains(lowerHalfPlane, new Ray2(V(0, -1), V(1, -1)))).toBe(true);
    expect(Contains2.contains(lowerHalfPlane, new Ray2(V(0, -1), V(1, 1)))).toBe(false);
  });
});

describe('Contains2 tri-mesh guests in non-convex containers (M17)', () => {
  // A comb: teeth between x = 0..2, 4..6, 8..10 rising from a base at y = 0..2.
  const comb = new Polygon2([
    V(0, 0),
    V(10, 0),
    V(10, 10),
    V(8, 10),
    V(8, 2),
    V(6, 2),
    V(6, 10),
    V(4, 10),
    V(4, 2),
    V(2, 2),
    V(2, 10),
    V(0, 10),
  ]);
  const acrossTeeth = [V(1, 5), V(9, 5), V(9, 7)];

  test('a mesh spanning the gaps between teeth is not contained', () => {
    expect(Contains2.contains(comb, new TriMesh2(acrossTeeth, [[0, 1, 2]]))).toBe(false);
    expect(Contains2.contains(comb, new Polygon2(acrossTeeth))).toBe(false);
  });

  test('a mesh inside one tooth is contained', () => {
    expect(Contains2.contains(comb, new TriMesh2([V(0.5, 3), V(1.5, 3), V(1, 9)], [[0, 1, 2]]))).toBe(true);
  });
});

describe('Contains2 region guests around tri-mesh holes', () => {
  const ring = (radius: number) =>
    Array.from({ length: 16 }, (_, i) => V(radius * Math.cos((i * Math.PI) / 8), radius * Math.sin((i * Math.PI) / 8)));
  const [outer, hole] = [ring(2), ring(1)];
  const loop = (offset: number) => outer.map((_, i): [number, number] => [offset + i, offset + ((i + 1) % 16)]);
  const mesh = ConstrainedDelaunay.triangulate([...outer, ...hole], [...loop(0), ...loop(16)]);
  const annulus = new TriMesh2(
    mesh.vertices,
    mesh.triangles.filter(([i, j, k]) => mesh.vertices[i]!.add(mesh.vertices[j]!).add(mesh.vertices[k]!).length() > 3),
  );

  test('a region going around the hole is not contained; the mesh itself and a disc beside the hole are', () => {
    expect(Contains2.contains(annulus, new Polygon2(outer))).toBe(false);
    expect(Contains2.contains(annulus, new Circle2(V(0, 0), 1.9))).toBe(false);
    expect(Contains2.contains(annulus, new Polygon2(hole))).toBe(false);
    expect(Contains2.contains(annulus, annulus)).toBe(true);
    expect(Contains2.contains(annulus, new Circle2(V(1.5, 0), 0.4))).toBe(true);
  });
});
