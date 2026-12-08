import { Mat3 } from '../src/core/mat3';
import type { Radians } from '../src/core/numbers';
import { Vec2 } from '../src/core/vec2';
import { Polyline2 } from '../src/geometry/curves/polyline2';
import type { Geometry2 } from '../src/geometry/kinds';
import { Circle2 } from '../src/geometry/regions/circle2';
import { Polygon2 } from '../src/geometry/regions/polygon2';
import { TriMesh2 } from '../src/geometry/regions/tri-mesh2';

function formatVec2(v: Vec2): string {
  return `(${v.x}, ${v.y})`;
}

export function expectClose(actual: number, expected: number, tolerance = 1e-9, info?: string): void {
  // Negated `<` so NaN fails (NaN >= tolerance is false).
  if (!(Math.abs(actual - expected) < tolerance)) {
    const detail = info ? ` — ${info}` : '';
    throw new Error(`Expected ${actual} to be close to ${expected} (tolerance ${tolerance})${detail}`);
  }
}

export function expectVec2Close(actual: Vec2, expected: Vec2, tolerance = 1e-9, info?: string): void {
  const dx = Math.abs(actual.x - expected.x);
  const dy = Math.abs(actual.y - expected.y);

  if (!(dx < tolerance && dy < tolerance)) {
    const detail = info ? `\n${info}` : '';
    throw new Error(
      `Expected Vec2 ${formatVec2(actual)} to be close to ${formatVec2(expected)} (tolerance ${tolerance})${detail}`,
    );
  }
}

/** `shape` turned about the origin; a box becomes a polygon. */
export function rotated(shape: Geometry2, radians: Radians): Geometry2 {
  const matrix = Mat3.rotation(radians);
  const turn = (points: readonly Vec2[]) => points.map((point) => point.transform(matrix));
  switch (shape.type) {
    case 'Circle2':
      return new Circle2(shape.center.transform(matrix), shape.radius);
    case 'Polyline2':
      return new Polyline2(turn(shape.vertices));
    case 'TriMesh2':
      return new TriMesh2(turn(shape.vertices), shape.triangles);
    case 'Aabb2':
      return Polygon2.fromAabb2(shape).transform(matrix);
    default:
      return shape.transform(matrix);
  }
}
