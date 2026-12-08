import { Aabb2 } from '../bounds/aabb2';
import { Interval2 } from '../bounds/interval2';
import { assertNever } from '../core/assert';
import { Epsilon } from '../core/epsilon';
import { Vec2 } from '../core/vec2';
import type { CurveSegment2 } from '../geometry/curves/arc-intersections';
import type { Arc2 } from '../geometry/primitives/arc2';
import type { InfiniteLine2 } from '../geometry/primitives/infinite-line2';
import { Line2 } from '../geometry/primitives/line2';
import type { Ray2 } from '../geometry/primitives/ray2';
import type { Circle2 } from '../geometry/regions/circle2';
import { isContainer2, type Container2, type Geometry2 } from '../geometry/kinds';
import type { ArcPolygon2 } from '../geometry/regions/arc-polygon2';
import { Polygon2 } from '../geometry/regions/polygon2';
import type { TriMesh2 } from '../geometry/regions/tri-mesh2';
import { cutSegment } from './helpers/boundary-pieces';

export type { Container2, Geometry2, Region2 } from '../geometry/kinds';

/** One guest or many — `contains` accepts either form. */
export type Geometry2Input = Geometry2 | readonly Geometry2[];

/**
 * Region containment tests.
 *
 * `contains` accepts a single guest or an array. Returns true when every guest lies in the container.
 * An empty guest list is vacuously true.
 *
 * **`slack` (default `Epsilon.preferIn`)**
 * - `Epsilon.preferIn`: boundary / touching counts as inside.
 * - `Epsilon.preferOut`: strict interior only.
 * - `Epsilon.custom(n)`: custom tolerance (`|n| >= Epsilon.value`).
 */
export class Contains2 {
  private constructor() {}

  static contains(container: Container2, guests: Geometry2Input, slack: Epsilon = Epsilon.preferIn): boolean {
    const list = asGuestList(guests);
    if (list.length === 0) {
      return true;
    }

    if (!aabbBroadPhaseContains(containerAabb(container), guestsAabb(list), slack)) {
      return false;
    }

    for (const guest of list) {
      if (!Contains2.containsGuest(container, guest, slack) || coversHole(container, guest)) {
        return false;
      }
    }

    return true;
  }

  /** True when `box` lies entirely inside `container`. */
  static aabbIn(container: Container2, box: Aabb2, slack: Epsilon = Epsilon.preferIn): boolean {
    if (box.isInfinite()) {
      return false;
    }

    return Contains2.contains(container, Polygon2.fromAabb2(box), slack);
  }

  static pointIn(container: Container2, point: Vec2, slack: Epsilon = Epsilon.preferIn): boolean {
    return pointInsideContainer(container, point, slack);
  }

  private static containsGuest(container: Container2, geometry: Geometry2, slack: Epsilon): boolean {
    switch (geometry.type) {
      case 'Vec2':
        return Contains2.pointIn(container, geometry, slack);
      case 'Line2':
        return Contains2.lineIn(container, geometry, slack);
      case 'Ray2':
        return Contains2.rayIn(container, geometry, slack);
      case 'InfiniteLine2':
        return Contains2.infiniteLineIn(container, geometry, slack);
      case 'Hesse2':
        return Contains2.infiniteLineIn(container, geometry.infiniteLine(), slack);
      case 'Circle2':
        return Contains2.circleIn(container, geometry, slack);
      case 'Aabb2':
        return Contains2.aabbIn(container, geometry, slack);
      case 'Polyline2':
      case 'Polygon2':
        return Contains2.linesIn(container, geometry.segments(), slack);
      case 'Arc2':
        return Contains2.arcIn(container, geometry, slack);
      case 'ArcPolyline2':
      case 'ArcPolygon2':
        return geometry
          .segments()
          .every((segment) =>
            segment.type === 'Arc2'
              ? Contains2.arcIn(container, segment, slack)
              : Contains2.lineIn(container, segment, slack),
          );
      case 'TriMesh2':
        return Contains2.triMeshIn(container, geometry, slack);
      default:
        return assertNever(geometry, 'Contains2: unknown guest');
    }
  }

  private static lineIn(container: Container2, line: Line2, slack: Epsilon): boolean {
    if (!Contains2.pointIn(container, line.from, slack) || !Contains2.pointIn(container, line.to, slack)) {
      return false;
    }

    return isConvexContainer(container) || piecesStayIn(container as Polygon2 | ArcPolygon2 | TriMesh2, line, slack);
  }

  /**
   * Both ends inside, and: for a convex container, the arc's farthest point towards the boundary
   * (when it lies within the sweep); otherwise every piece between boundary crossings.
   */
  private static arcIn(container: Container2, arc: Arc2, slack: Epsilon): boolean {
    if (!Contains2.pointIn(container, arc.from, slack) || !Contains2.pointIn(container, arc.to, slack)) {
      return false;
    }

    /** The arc's farthest point towards the boundary must be inside too (when it is not an end). */
    const supportIn = (direction: Vec2): boolean => {
      const extreme = arc.extremePoint(direction);
      return extreme === null || Contains2.pointIn(container, extreme, slack);
    };

    switch (container.type) {
      case 'InfiniteLine2':
        // signedDistance grows to the left of the direction: that is the way out of the half-plane.
        return supportIn(container.direction.perpendicular());
      case 'Circle2':
        return supportIn(arc.centre().subtract(container.center));
      case 'Aabb2':
        return [Vec2.baseX(), Vec2.baseY(), Vec2.baseX().negate(), Vec2.baseY().negate()].every(supportIn);
      case 'Polygon2':
      case 'ArcPolygon2':
      case 'TriMesh2':
        return piecesStayIn(container, arc, slack);
      default:
        return assertNever(container, 'Contains2: unknown container');
    }
  }

  private static linesIn(container: Container2, segments: Iterable<Line2>, slack: Epsilon): boolean {
    for (const segment of segments) {
      if (!Contains2.lineIn(container, segment, slack)) {
        return false;
      }
    }
    return true;
  }

  private static circleIn(container: Container2, circle: Circle2, slack: Epsilon): boolean {
    if (container.type === 'Circle2') {
      const gap = container.radius - circle.radius - circle.center.distance(container.center);
      return inside(gap, slack, true);
    }

    if (container.type === 'InfiniteLine2') {
      return inside(container.signedDistance(circle.center) + circle.radius, slack);
    }

    if (
      container.type === 'Polygon2' ||
      container.type === 'ArcPolygon2' ||
      container.type === 'TriMesh2' ||
      container.type === 'Aabb2'
    ) {
      if (!Contains2.pointIn(container, circle.center, slack)) {
        const onBoundary =
          slack.value > 0 &&
          circle.radius <= Epsilon.value &&
          Contains2.pointIn(container, circle.center, Epsilon.preferIn);
        if (!onBoundary) {
          return false;
        }
      }

      return fitsClearance(clearanceAt(container, circle.center), circle.radius, slack);
    }

    return false;
  }

  private static rayIn(container: Container2, ray: Ray2, slack: Epsilon): boolean {
    if (container.type === 'InfiniteLine2') {
      if (!Contains2.pointIn(container, ray.start, slack)) {
        return false;
      }

      const dirLen = container.direction.length();
      const rayLen = ray.direction.length();
      if (dirLen < Epsilon.value || rayLen < Epsilon.value) {
        return true;
      }

      // With the start inside, the ray stays in unless it turns towards the outside (positive side);
      // a parallel ray keeps its start's distance. Compare the angle, not a length-scaled slope.
      const sinOutward = container.direction.crossProduct(ray.direction) / (dirLen * rayLen);
      return sinOutward <= Epsilon.value;
    }

    if (ray.direction.length() < Epsilon.value) {
      return Contains2.pointIn(container, ray.start, slack);
    }

    return false;
  }

  private static infiniteLineIn(container: Container2, line: InfiniteLine2, slack: Epsilon): boolean {
    if (container.type !== 'InfiniteLine2') {
      return false;
    }

    const dirLen = container.direction.length();
    if (dirLen < Epsilon.value) {
      return false;
    }

    const slope = container.direction.crossProduct(line.direction) / dirLen;
    if (Math.abs(slope) > Epsilon.value) {
      return false;
    }

    return inside(container.signedDistance(line.through), slack);
  }

  /** Every boundary loop (outer and holes) must stay in the container, as for a polygon guest. */
  private static triMeshIn(container: Container2, mesh: TriMesh2, slack: Epsilon): boolean {
    if (mesh.triangles.length === 0) {
      return mesh.vertices.every((vertex) => inside(container.signedDistance(vertex), slack));
    }
    return Contains2.linesIn(container, meshBoundarySegments(mesh), slack);
  }
}

/** A region whose boundary stays in a mesh may still go around one of its holes (clockwise boundary loops). */
function coversHole(container: Container2, guest: Geometry2): boolean {
  if (container.type !== 'TriMesh2' || !isContainer2(guest)) return false;
  return container.boundaryLoops().some((loop) => loop.signedArea < 0 && Contains2.contains(guest, loop.polygon));
}

function pointInsideContainer(container: Container2, point: Vec2, slack: Epsilon): boolean {
  return inside(container.signedDistance(point), slack);
}

/** A mesh's naked edges; a closed mesh (every edge shared) falls back to all of its edges. */
function meshBoundarySegments(mesh: TriMesh2): Line2[] {
  const naked = mesh.nakedEdges();
  return naked.length > 0 ? naked : mesh.uniqueEdges();
}

function asGuestList(guests: Geometry2Input): readonly Geometry2[] {
  return Array.isArray(guests) ? guests : [guests as Geometry2];
}

function containerAabb(container: Container2): Aabb2 {
  if (container.type === 'Aabb2') {
    return container;
  }

  return container.aabb2();
}

function guestAabb(geometry: Geometry2): Aabb2 {
  if (geometry.type === 'Vec2') {
    return Aabb2.fromPoints(geometry);
  }

  return geometry.aabb2();
}

function guestsAabb(guests: readonly Geometry2[]): Aabb2 {
  return Aabb2.union(...guests.map(guestAabb));
}

/** Like `containsBox`, but a degenerate container axis does not reject (line-like bounds). */
function aabbBroadPhaseContains(container: Aabb2, guest: Aabb2, slack: Epsilon): boolean {
  return axisBroadPhaseContains(container.x, guest.x, slack) && axisBroadPhaseContains(container.y, guest.y, slack);
}

function axisBroadPhaseContains(container: Interval2, guest: Interval2, slack: Epsilon): boolean {
  if (!container.isFullyInfinite() && container.width() <= Epsilon.value) {
    return true;
  }

  return container.containsInterval(guest, slack);
}

function isConvexContainer(container: Container2): boolean {
  return container.type === 'Circle2' || container.type === 'InfiniteLine2' || container.type === 'Aabb2';
}

/** True when `value` is inside relative to a zero boundary, honouring slack. */
function inside(value: number, slack: Epsilon, inverted = false): boolean {
  const { value: signedSlack } = slack;
  if (inverted) {
    return signedSlack < 0 ? value > -signedSlack : value >= -signedSlack;
  }

  return signedSlack < 0 ? value < signedSlack : value <= signedSlack;
}

function clearanceAt(container: Polygon2 | ArcPolygon2 | TriMesh2 | Aabb2, point: Vec2): number {
  if (container.type === 'Aabb2') {
    return -container.signedDistance(point);
  }

  return container.distanceToPoint(point);
}

function fitsClearance(clearance: number, radius: number, slack: Epsilon): boolean {
  const { value: signedSlack } = slack;
  return signedSlack < 0 ? clearance + signedSlack > radius : clearance + signedSlack >= radius;
}

/** Each container's boundary, kept so `cutSegment` sees the same list (and reuses its index) for every guest. */
const boundaries = new WeakMap<Polygon2 | ArcPolygon2 | TriMesh2, CurveSegment2[]>();

/**
 * A guest segment stays in a non-convex container when every piece between its boundary hits has its
 * midpoint inside. This handles crossings and tangencies alike; with negative slack any hit fails.
 */
function piecesStayIn(container: Polygon2 | ArcPolygon2 | TriMesh2, guest: CurveSegment2, slack: Epsilon): boolean {
  const boundary =
    boundaries.get(container) ??
    (container.type === 'TriMesh2' ? meshBoundarySegments(container) : container.segments());
  boundaries.set(container, boundary);
  const { hits, midpoints } = cutSegment(guest, boundary);
  return (
    !(slack.value < 0 && hits.length > 0) && midpoints.every((point) => pointInsideContainer(container, point, slack))
  );
}
