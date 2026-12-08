/**
 * The landing page sketches, computed with the libraries at build time. Each returns plain marks (point lists with a
 * role); `sketch.tsx` draws them. Nothing here is drawn by hand: change an algorithm and its sketch changes with it.
 */
import { searchPath, UndirectedGraph2D } from "@dirty-geometry/graph";
import { mulberry32 } from "@dirty-geometry/vec2/examples/random";
import { Vec2 } from "@dirty-geometry/vec2/core/vec2";
import { Aabb2 } from "@dirty-geometry/vec2/bounds/aabb2";
import { ArcPolyline2 } from "@dirty-geometry/vec2/geometry/curves/arc-polyline2";
import { Polyline2 } from "@dirty-geometry/vec2/geometry/curves/polyline2";
import { Line2 } from "@dirty-geometry/vec2/geometry/primitives/line2";
import { Polygon2 } from "@dirty-geometry/vec2/geometry/regions/polygon2";
import { Boolean2 } from "@dirty-geometry/vec2/operations/boolean2";
import { ConstrainedDelaunay } from "@dirty-geometry/vec2/operations/constrained-delaunay";
import { Contains2 } from "@dirty-geometry/vec2/operations/contains2";
import { Cut2 } from "@dirty-geometry/vec2/operations/cut2";
import { Distance2 } from "@dirty-geometry/vec2/operations/distance2";
import { ConvexDecomposition2 } from "@dirty-geometry/vec2/operations/convex-decomposition2";
import { Intersection2 } from "@dirty-geometry/vec2/operations/intersection2";
import { Minkowski2 } from "@dirty-geometry/vec2/operations/minkowski2";
import { Relation2, type Relation2Kind } from "@dirty-geometry/vec2/operations/relation2";
import { BoxIndex } from "@dirty-geometry/vec2/spatial/box-index";

/** How a mark is drawn: `ink` outlines, `fill`/`tint`/`deep`/`pale` areas, `accent` highlights, `ghost` construction lines. */
export type Role = "ink" | "fill" | "tint" | "deep" | "pale" | "accent" | "ghost" | "dot" | "hollow";
/** One or more loops drawn as a single path, so holes (clockwise loops) are left open by the even-odd fill. */
export type Mark = { role: Role; loops: readonly (readonly Vec2[])[]; closed?: boolean };
export type Marks = Mark[];

const v = (x: number, y: number) => new Vec2(x, y);
const loop = (...xy: number[]) => new Polygon2(Array.from({ length: xy.length / 2 }, (_, i) => v(xy[2 * i]!, xy[2 * i + 1]!)));
const area = (role: Role, ...polygons: readonly Polygon2[]): Mark => ({
  role,
  loops: polygons.map((p) => p.vertices),
  closed: true,
});
const outline = (role: Role, points: readonly Vec2[], closed = true): Mark => ({ role, loops: [points], closed });
const dot = (role: Role, point: Vec2): Mark => ({ role, loops: [[point]] });
const centroid = (points: readonly Vec2[]) =>
  points.reduce((sum, p) => sum.add(p), v(0, 0)).scale(1 / points.length);

function star(count: number, inner: number, outer: number, center = v(0, 0), turn = 0): Polygon2 {
  return new Polygon2(
    Array.from({ length: count * 2 }, (_, i) => {
      const angle = turn + (Math.PI * i) / count;
      const r = i % 2 === 0 ? outer : inner;
      return center.add(v(r * Math.cos(angle), r * Math.sin(angle)));
    }),
  );
}

function circle(center: Vec2, radius: number, segments = 48): Polygon2 {
  return new Polygon2(
    Array.from({ length: segments }, (_, i) => {
      const angle = (2 * Math.PI * i) / segments;
      return center.add(v(radius * Math.cos(angle), radius * Math.sin(angle)));
    }),
  );
}

/** The logo's outline, y up, in a 4 × 4 box. */
export const logoShape = loop(0, 4, 2.6667, 2, 4, 3, 4, 0, 0, 0);

/** 1. Segments and where they cross (Intersection2.segmentCrossings). */
export function crossings(): Marks {
  const random = mulberry32(7);
  const segments = Array.from({ length: 11 }, () => {
    const angle = random() * Math.PI;
    const c = v(random() * 6, random() * 4);
    const half = 1.6 + random() * 1.8;
    const d = v(Math.cos(angle) * half, Math.sin(angle) * half);
    return new Line2(c.subtract(d), c.add(d));
  });
  return [
    ...segments.map((s) => outline("ink", [s.from, s.to], false)),
    ...Intersection2.segmentCrossings(segments).map((c) => dot("dot", c.point)),
  ];
}

/** 2. Arcs through points: a chain of arcs with their bulges (ArcPolyline2). */
export function arcs(): Marks {
  const points = [v(0, 2), v(1.5, 2), v(3, 2), v(4.5, 2), v(6, 2)];
  const sagittas = [0.7, -0.7, 0.7, -0.7];
  const curve = new ArcPolyline2(points, sagittas).toPolyline(0.01);
  const offsets = [0.35, 0.7].map((d) =>
    new ArcPolyline2(
      points.map((p) => p.add(v(0, -d))),
      sagittas,
    ).toPolyline(0.01),
  );
  return [
    outline("ghost", points, false),
    ...offsets.map((o) => outline("accent", o.vertices, false)),
    outline("ink", curve.vertices, false),
    ...points.map((p) => dot("hollow", p)),
  ];
}

/** 3. Which points are inside a star (Contains2.pointIn). */
export function containment(): Marks {
  const shape = star(7, 1.1, 2.4, v(0, 0), 0.3);
  const marks: Marks = [area("tint", shape), outline("ink", shape.vertices)];
  for (let x = -2.6; x <= 2.61; x += 0.4) {
    for (let y = -2.6; y <= 2.61; y += 0.4) {
      const p = v(x, y);
      marks.push(dot(Contains2.pointIn(shape, p) ? "dot" : "hollow", p));
    }
  }
  return marks;
}

/** Box index: random boxes, the ones meeting a query box filled (BoxIndex.overlapping). */
export function boxIndex(): Marks {
  const random = mulberry32(17);
  const boxes = Array.from({ length: 40 }, () => {
    const min = v(random() * 6, random() * 6);
    return Aabb2.fromMinMax(min, min.add(v(0.3 + random() * 1.1, 0.3 + random() * 1.1)));
  });
  const query = Aabb2.fromMinMax(v(1.8, 1.6), v(4.6, 4.2));
  const hits = new Set(BoxIndex.build(boxes).overlapping(query));
  return [
    ...boxes.map((box, i) => outline(hits.has(i) ? "tint" : "ghost", box.corners())),
    ...boxes.filter((_, i) => hits.has(i)).map((box) => outline("ghost", box.corners())),
    outline("accent", query.corners()),
  ];
}

/** Closest points: one shape and the shortest segment to each of its neighbours (Distance2.closest). */
export function closestPoints(): Marks {
  const centre = star(5, 0.9, 1.8, v(0, 0), 0.4);
  const others = [
    circle(v(3.6, 1.4), 0.7, 40),
    loop(2.2, -3.4, 4, -2.6, 3, -1.6),
    circle(v(-3.2, -2.4), 0.9, 40),
    loop(-3.8, 1.6, -2.4, 1.2, -2.6, 3.4),
    loop(0.6, 3, 2.4, 3.6, 0.4, 4.2),
  ];
  const segments = others.map((o) => Distance2.closest(centre, o));
  return [
    area("tint", centre),
    outline("ink", centre.vertices),
    ...others.map((o) => area("fill", o)),
    ...others.map((o) => outline("ink", o.vertices)),
    ...segments.map((d) => outline("accent", [d.a, d.b], false)),
    ...segments.flatMap((d) => [dot("dot", d.a), dot("dot", d.b)]),
  ];
}

const relationRole: Record<Relation2Kind, Role> = {
  disjoint: "ghost",
  touch: "accent",
  overlap: "tint",
  inside: "fill",
  contains: "fill",
  equal: "deep",
};

/** Relations: discs against one square, each drawn by its tag (Relation2.relate). */
export function relations(): Marks {
  const square = loop(0, 0, 4, 0, 4, 4, 0, 4);
  const discs = [
    circle(v(1.2, 1.2), 0.7, 40), // inside
    circle(v(4, 3), 0.8, 40), // overlap
    circle(v(5, 1), 1, 40), // touch
    circle(v(2, 5.2), 0.6, 40), // disjoint
    circle(v(-1.4, 2.6), 0.7, 40), // disjoint
    circle(v(2.7, 2.2), 0.6, 40), // inside
    circle(v(0, 4), 0.6, 40), // overlap
  ];
  return [
    outline("ink", square.vertices),
    ...discs.map((d) => {
      const role = relationRole[Relation2.relate(d, square)];
      return role === "ghost" || role === "accent" ? outline(role, d.vertices) : area(role, d);
    }),
    ...discs.map((d) => outline("ghost", d.vertices)),
  ];
}

/** Cuts: a holed plate cut along two curves into pieces (Cut2.byCurves). */
export function cuts(): Marks {
  const plate = loop(0, 0, 6, 0, 6, 4, 0, 4);
  const hole = circle(v(3, 2), 0.8, 32).vertices.slice().reverse();
  const curves = [
    new ArcPolyline2([v(-0.5, 1.2), v(2, 2), v(4, 0.6), v(6.5, 1.6)], [0.4, -0.5, 0.3]),
    new Polyline2([v(4.6, -0.5), v(3.6, 2.4), v(4.4, 4.5)]),
  ];
  const pieces = Cut2.byCurves([plate, new Polygon2(hole)], curves);
  const roles: Role[] = ["fill", "tint", "deep", "pale"];
  return [
    ...pieces.map((piece, i) => {
      const loops = piece.regions?.length ? piece.regions.map((r) => r.toPolygon(0.01)) : piece.polygons;
      return area(roles[i % roles.length]!, ...loops);
    }),
    outline("ink", plate.vertices),
    outline("ink", hole),
    ...curves.map((c) => outline("accent", (c instanceof ArcPolyline2 ? c.toPolyline(0.01) : c).vertices, false)),
  ];
}

/** Triangles of a constrained Delaunay mesh whose centre lies inside `loops`. */
function triangulateInside(loops: readonly Polygon2[], steiner: readonly Vec2[]): Vec2[][] {
  const mesh = ConstrainedDelaunay.fromGeometries([...loops, ...steiner]);
  return mesh.triangles
    .map((t) => t.map((i) => mesh.vertices[i]!))
    .filter((t) => Polygon2.isPointInside(loops as Polygon2[], centroid(t)));
}

/** 4. A shape with a hole, triangulated with its edges kept (ConstrainedDelaunay). */
export function triangulation(): Marks {
  const outer = star(6, 1.9, 2.6, v(0, 0), 0.2);
  const hole = circle(v(0.2, 0.1), 0.8, 9);
  const random = mulberry32(3);
  const steiner = Array.from({ length: 14 }, () => v(random() * 5 - 2.5, random() * 5 - 2.5));
  const triangles = triangulateInside([outer, hole], steiner);
  return [
    ...triangles.map((t, i) => outline(i % 3 === 0 ? "fill" : "tint", t)),
    ...triangles.map((t) => outline("ghost", t)),
    outline("ink", outer.vertices),
    outline("ink", hole.vertices),
  ];
}

/** 5. A square minus a row of discs, plus a star (Boolean2.subtract, Boolean2.union). */
export function booleans(): Marks {
  const square = loop(0, 0, 5, 0, 5, 4, 0, 4);
  const discs = [v(1.2, 2.6), v(2.6, 1.6), v(4, 2.8)].map((c) => circle(c, 0.9, 40));
  const cut = Boolean2.subtract([square], discs).polygons;
  const result = Boolean2.union([...cut, star(5, 0.5, 1.2, v(4.6, 0.4))]).polygons;
  return [
    ...discs.map((d) => outline("ghost", d.vertices)),
    area("fill", ...result),
    ...result.map((p) => outline("ink", p.vertices)),
  ];
}

/** 6. A comb split into convex pieces (ConvexDecomposition2). */
export function convexPieces(): Marks {
  const comb = loop(0, 0, 7, 0, 7, 4, 6, 4, 6, 1.4, 5, 1.4, 5, 3, 4, 3, 4, 1.4, 3, 1.4, 3, 4.2, 2, 4.2, 2, 1.4, 1, 1.4, 1, 3.4, 0, 3.4);
  const pieces = ConvexDecomposition2.decompose([comb]);
  const roles: Role[] = ["fill", "tint", "deep"];
  return [
    ...pieces.map((p, i) => area(roles[i % roles.length]!, p)),
    ...pieces.map((p) => outline("ghost", p.vertices)),
    outline("ink", comb.vertices),
  ];
}

/** 7. An L swept by a triangle (Minkowski2.sum). */
export function minkowski(): Marks {
  const l = loop(0, 0, 4, 0, 4, 1.4, 1.4, 1.4, 1.4, 4, 0, 4);
  const triangle = loop(-0.5, -0.4, 0.7, -0.3, 0, 0.7);
  const sum = Minkowski2.sum([l], [triangle]).polygons;
  const copies = l.vertices.map((p) => triangle.vertices.map((q) => q.add(p)));
  return [
    area("tint", ...sum),
    ...sum.map((p) => outline("accent", p.vertices)),
    ...copies.map((c) => outline("ghost", c)),
    area("fill", l),
    outline("ink", l.vertices),
  ];
}

/** A jittered grid with some links missing; returns the graph and its edges as segments. */
function brokenGrid(seed: number, size: number) {
  const graph = new UndirectedGraph2D();
  const random = mulberry32(seed);
  const id = (x: number, y: number) => `${x},${y}`;
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) graph.addNode(id(x, y), v(x + (random() - 0.5) * 0.4, y + (random() - 0.5) * 0.4));
  }
  const edges: [Vec2, Vec2][] = [];
  const link = (a: string, b: string) => {
    if (random() < 0.3) return;
    graph.addEdge(`${a}-${b}`, a, b);
    edges.push([graph.getNode(a).position, graph.getNode(b).position]);
  };
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      if (x + 1 < size) link(id(x, y), id(x + 1, y));
      if (y + 1 < size) link(id(x, y), id(x, y + 1));
      if (x + 1 < size && y + 1 < size && random() < 0.35) link(id(x, y), id(x + 1, y + 1));
    }
  }
  return { graph, edges, start: graph.getNode(id(0, 0)), goal: graph.getNode(id(size - 1, size - 1)) };
}

/** 8. The cheapest route across a grid with gaps (graph searchPath, A*); the first seed that has a route. */
export function pathSearch(): Marks {
  for (let seed = 11; ; seed++) {
    const { graph, edges, start, goal } = brokenGrid(seed, 8);
    const path = searchPath(start, goal, { search: "astar" });
    if (!path) continue;
    const onPath = new Set(path.nodes);
    return [
      ...edges.map(([a, b]) => outline("ghost", [a, b], false)),
      outline("accent", path.nodes.map((n) => n.position), false),
      ...graph.nodes.map((n) => dot(onPath.has(n) ? "dot" : "hollow", n.position)),
    ];
  }
}

/** The hero: the logo triangulated, inside rounded offsets of itself (ConstrainedDelaunay, Minkowski2.sumDisc). */
export function hero(): Marks {
  const random = mulberry32(5);
  const steiner = Array.from({ length: 22 }, () => v(random() * 4, random() * 4)).filter((p) =>
    Polygon2.isPointInside([logoShape], p),
  );
  const triangles = triangulateInside([logoShape], steiner);
  const rings = [0.25, 0.5, 0.75].map((r) =>
    (Minkowski2.sumDisc([logoShape], r).regions ?? []).map((region) => region.toPolygon(0.01)),
  );
  const roles: Role[] = ["fill", "tint", "deep"];
  return [
    ...rings.flat().map((p) => outline("ghost", p.vertices)),
    ...triangles.map((t, i) => outline(roles[i % 3]!, t)),
    ...triangles.map((t) => outline("ghost", t)),
    outline("ink", logoShape.vertices),
    ...logoShape.vertices.map((p) => dot("hollow", p)),
  ];
}
