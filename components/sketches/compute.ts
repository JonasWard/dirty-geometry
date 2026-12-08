/**
 * The landing page sketches, computed with the libraries at build time. Each returns plain marks (point lists with a
 * role); `sketch.tsx` draws them. Nothing here is drawn by hand: change an algorithm and its sketch changes with it.
 */
import {
  colourFaces,
  colourHalfEdgeFaces,
  createFromNGon,
  NGonMesh,
  searchPath,
  twoCore,
  UndirectedGraph2D,
} from "@dirty-geometry/graph";
import { recordPlate } from "@dirty-geometry/vec2-recording/examples/definitions/plate";
import { Interval2 } from "@dirty-geometry/vec2/bounds/interval2";
import { Epsilon } from "@dirty-geometry/vec2/core/epsilon";
import { Grid2 } from "@dirty-geometry/vec2/grid/core/grid2";
import { GridCell2 } from "@dirty-geometry/vec2/grid/core/grid-cell2";
import { evaluateDefinition } from "@dirty-geometry/vec2-recording/replay";
import { Overlap2 } from "@dirty-geometry/vec2/operations/overlap2";
import { RectilinearGrid2 } from "@dirty-geometry/vec2/operations/rectilinear-grid2";
import { mulberry32 } from "@dirty-geometry/vec2/examples/random";
import { Vec2 } from "@dirty-geometry/vec2/core/vec2";
import { Aabb2 } from "@dirty-geometry/vec2/bounds/aabb2";
import { ArcPolyline2 } from "@dirty-geometry/vec2/geometry/curves/arc-polyline2";
import { Polyline2 } from "@dirty-geometry/vec2/geometry/curves/polyline2";
import { Arc2 } from "@dirty-geometry/vec2/geometry/primitives/arc2";
import { InfiniteLine2 } from "@dirty-geometry/vec2/geometry/primitives/infinite-line2";
import { Line2 } from "@dirty-geometry/vec2/geometry/primitives/line2";
import { Ray2 } from "@dirty-geometry/vec2/geometry/primitives/ray2";
import { ArcPolygon2 } from "@dirty-geometry/vec2/geometry/regions/arc-polygon2";
import { Circle2 } from "@dirty-geometry/vec2/geometry/regions/circle2";
import { Polygon2 } from "@dirty-geometry/vec2/geometry/regions/polygon2";
import { TriMesh2 } from "@dirty-geometry/vec2/geometry/regions/tri-mesh2";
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
  const r = 0.6;
  const discs = [
    circle(v(1.2, 1.2), r, 40), // inside
    circle(v(4, 3), r, 40), // overlap
    circle(v(4 + r, 1), r, 40), // touch
    circle(v(2, 5.2), r, 40), // disjoint
    circle(v(-1.4, 2.6), r, 40), // disjoint
    circle(v(2.7, 2.2), r, 40), // inside
    circle(v(0, 4), r, 40), // overlap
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

/** The four face shades, in the order the four-colour helper hands out colours. */
const faceRoles: readonly Role[] = ["fill", "tint", "deep", "pale"];

/**
 * A shade per face so that faces sharing an edge differ (graph's colourFaces). Faces are matched on exact corner
 * coordinates, which holds for pieces cut from one triangulation.
 */
function faceShades(faces: readonly (readonly Vec2[])[]): Role[] {
  const ids = new Map<string, number>();
  const id = (p: Vec2) => {
    const key = `${p.x},${p.y}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key)!;
  };
  return colourFaces(faces.map((face) => face.map(id))).map((c) => faceRoles[c]!);
}

/** 4. A shape with a hole, triangulated with its edges kept (ConstrainedDelaunay). */
export function triangulation(): Marks {
  const outer = star(6, 1.9, 2.6, v(0, 0), 0.2);
  const hole = circle(v(0.2, 0.1), 0.8, 9);
  const random = mulberry32(3);
  const steiner = Array.from({ length: 14 }, () => v(random() * 5 - 2.5, random() * 5 - 2.5));
  const triangles = triangulateInside([outer, hole], steiner);
  const shades = faceShades(triangles);
  return [
    ...triangles.map((t, i) => outline(shades[i]!, t)),
    ...triangles.map((t) => outline("ghost", t)),
    outline("ink", outer.vertices),
    outline("ink", hole.vertices),
  ];
}

/** 5. A square minus a triangle, a hexagon and a tilted square, plus a star (Boolean2.subtract, Boolean2.union). */
export function booleans(): Marks {
  const square = loop(0, 0, 5, 0, 5, 4, 0, 4);
  const holes = [
    loop(0.4, 1.8, 2.3, 1.2, 1.1, 3.4),
    Polygon2.fromCircle2(new Circle2(v(2.7, 1.5), 0.85), 6),
    loop(3.9, 2, 4.8, 2.9, 3.9, 3.8, 3, 2.9),
  ];
  const cut = Boolean2.subtract([square], holes).polygons;
  const result = Boolean2.union([...cut, star(5, 0.5, 1.2, v(4.6, 0.4))]).polygons;
  return [
    ...holes.map((h) => outline("ghost", h.vertices)),
    area("fill", ...result),
    ...result.map((p) => outline("ink", p.vertices)),
  ];
}

/** 6. A comb split into convex pieces (ConvexDecomposition2). */
export function convexPieces(): Marks {
  const comb = loop(0, 0, 7, 0, 7, 4, 6, 4, 6, 1.4, 5, 1.4, 5, 3, 4, 3, 4, 1.4, 3, 1.4, 3, 4.2, 2, 4.2, 2, 1.4, 1, 1.4, 1, 3.4, 0, 3.4);
  const pieces = ConvexDecomposition2.decompose([comb]);
  const shades = faceShades(pieces.map((p) => p.vertices));
  return [
    ...pieces.map((p, i) => area(shades[i]!, p)),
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
  const shades = faceShades(triangles);
  return [
    ...rings.flat().map((p) => outline("ghost", p.vertices)),
    ...triangles.map((t, i) => outline(shades[i]!, t)),
    ...triangles.map((t) => outline("ghost", t)),
    outline("ink", logoShape.vertices),
    ...logoShape.vertices.map((p) => dot("hollow", p)),
  ];
}

/* Overview steps: one small sketch per step, from a single vector up to an operation. */

/** Vec2: two vectors and their sum. */
export function stepVec2(): Marks {
  const o = v(0, 0);
  const a = v(3, 1);
  const b = v(1, 2.4);
  const sum = a.add(b);
  return [
    outline("ghost", [a, sum, b], false),
    outline("ink", [o, a], false),
    outline("ink", [o, b], false),
    outline("accent", [o, sum], false),
    ...[o, a, b, sum].map((p) => dot("dot", p)),
  ];
}

/** Line-like types: a segment, a ray and an infinite line, and where they meet (Intersection2.lines). */
export function stepLines(): Marks {
  const segment = new Line2(v(0.2, 0.4), v(3.6, 2.6));
  const ray = new Ray2(v(0.6, 3.2), v(1, -0.7).unit());
  const line = new InfiniteLine2(v(2.6, 0), v(-0.35, 1).unit());
  const meets = [
    Intersection2.lines(segment, ray),
    Intersection2.lines(segment, line),
    Intersection2.lines(ray, line),
  ].filter((m): m is Vec2 => m instanceof Vec2);
  return [
    outline("ghost", [line.evaluate(-0.4), line.evaluate(3.6)], false),
    outline("accent", [ray.start, ray.evaluate(3.8)], false),
    outline("ink", [segment.from, segment.to], false),
    dot("hollow", ray.start),
    dot("hollow", segment.from),
    dot("hollow", segment.to),
    ...meets.map((m) => dot("dot", m)),
  ];
}

/** Circles and arcs: a circle, and an arc through three points with its centre (Arc2.fromThreePoints). */
export function stepArcs(): Marks {
  const disc = new Circle2(v(0.9, 0.9), 0.8);
  const points = [v(1.4, 3.2), v(2.9, 3.4), v(3.8, 1.6)] as const;
  const arc = Arc2.fromThreePoints(...points);
  return [
    outline("ghost", [arc.centre(), points[0]], false),
    outline("ghost", [arc.centre(), points[2]], false),
    area("tint", Polygon2.fromCircle2(disc, 64)),
    outline("ink", Polygon2.fromCircle2(disc, 64).vertices),
    outline("ink", arc.toPolyline(0.005), false),
    ...points.map((p) => dot("hollow", p)),
    dot("dot", arc.centre()),
    dot("dot", disc.center),
  ];
}

/** Clusters: segments and arcs chained into an open curve and a closed region (ArcPolyline2, ArcPolygon2). */
export function stepClusters(): Marks {
  const vertices = [v(0, 0), v(3, 0), v(3.6, 1.8), v(1.8, 3), v(0, 2)];
  const region = new ArcPolygon2(vertices, [0, -0.5, 0.4, 0, 0.3]);
  const curveVertices = [v(-0.2, 3.6), v(1, 4.2), v(2.4, 3.8), v(3.8, 4.4)];
  const curve = new ArcPolyline2(curveVertices, [0.3, 0, -0.3]);
  return [
    area("tint", region.toPolygon(0.005)),
    outline("ink", region.toPolygon(0.005).vertices),
    outline("accent", curve.toPolyline(0.005).vertices, false),
    ...[...vertices, ...curveVertices].map((p) => dot("hollow", p)),
  ];
}

/** Distance logic: boxes first, then the closest points between what they hold (Aabb2, Distance2.closest). */
export function stepDistance(): Marks {
  const a = star(5, 0.5, 1.1, v(1, 1), 0.3);
  const b = new Circle2(v(3.4, 2.8), 0.7);
  const bPolygon = Polygon2.fromCircle2(b, 48);
  const closest = Distance2.closest(a, b);
  return [
    outline("ghost", Aabb2.fromPointList(a.vertices).corners()),
    outline("ghost", Aabb2.fromPointList(bPolygon.vertices).corners()),
    area("fill", a),
    area("fill", bPolygon),
    outline("ink", a.vertices),
    outline("ink", bPolygon.vertices),
    outline("accent", [closest.a, closest.b], false),
    dot("dot", closest.a),
    dot("dot", closest.b),
  ];
}

/** Operations: a union minus a disc, and the triangulation it is computed on (Boolean2, ConstrainedDelaunay). */
export function stepOperations(): Marks {
  const square = loop(0, 0, 2.6, 0, 2.6, 2.6, 0, 2.6);
  const disc = circle(v(2.6, 2.4), 1.2, 14);
  const bite = circle(v(0.9, 0.9), 0.5, 9);
  const union = Boolean2.union([square, disc]).polygons;
  const result = Boolean2.subtract(union, [bite]).polygons;
  const inside = [v(1.9, 0.6), v(1.6, 1.8), v(0.5, 2.1), v(2.9, 2.6), v(2.2, 3), v(3.1, 1.7)];
  const triangles = triangulateInside(result, inside);
  const shades = faceShades(triangles);
  return [
    ...triangles.map((t, i) => outline(shades[i]!, t)),
    ...triangles.map((t) => outline("ghost", t)),
    ...result.map((p) => outline("ink", p.vertices)),
  ];
}

/* Lab cards: a sketch for each demo that has none above. */

/** Polylines: a wavy curve with stations every equal length along it (Polyline2.evaluateAtLength). */
export function curves(): Marks {
  const random = mulberry32(23);
  const curve = new Polyline2(Array.from({ length: 12 }, (_, i) => v(i * 0.5, Math.sin(i * 0.8) + random() * 0.5)));
  const closed = new Polygon2([v(0.4, -2.6), v(2.4, -2), v(3.6, -3.2), v(5.2, -1.8), v(3, -1.4), v(1, -1.2)]);
  const step = curve.length() / 10;
  return [
    area("tint", closed),
    outline("ink", closed.vertices),
    outline("ink", curve.vertices, false),
    ...Array.from({ length: 11 }, (_, i) => dot("dot", curve.evaluateAtLength(i * step))),
    ...curve.vertices.map((p) => dot("hollow", p)),
  ];
}

/** TriMesh2 as data: shared, indexed vertices; inner (covered) edges vs. boundary (naked) edges; the loops they close. */
export function triMesh(): Marks {
  const plate = loop(0, 0, 5, 0, 5, 3.4, 2.8, 3.4, 2.8, 2, 0, 2);
  const hole = new Polygon2(circle(v(1.4, 1), 0.5, 8).vertices.slice().reverse());
  const cdt = ConstrainedDelaunay.fromGeometries([plate, hole, v(3.9, 1.2), v(3.6, 2.6)]);
  const triangles = cdt.triangles.filter((t) =>
    Polygon2.isPointInside([plate, hole], centroid(t.map((i) => cdt.vertices[i]!))),
  );
  const mesh = new TriMesh2(cdt.vertices, triangles);
  const shades = colourFaces(mesh.triangles).map((c) => faceRoles[c]!);
  return [
    ...mesh.triangles.map((t, i) => outline(shades[i]!, t.map((k) => mesh.vertices[k]!))),
    ...mesh.coveredEdges().map((e) => outline("ghost", [e.from, e.to], false)),
    ...mesh.nakedEdges().map((e) => outline("ink", [e.from, e.to], false)),
    ...mesh.vertices.map((p) => dot("dot", p)),
  ];
}

/** Overlap2: shapes against one bar, filled where they overlap it (Overlap2.overlaps). */
export function overlaps(): Marks {
  const bar = loop(0, 1.6, 6, 1.6, 6, 2.6, 0, 2.6);
  const shapes = [
    star(5, 0.3, 0.7, v(0.8, 3.4), 0.2),
    circle(v(2.2, 2.9), 0.5, 32),
    loop(3.2, 0.2, 4.4, 0.4, 3.8, 1.7),
    star(4, 0.3, 0.8, v(5.2, 0.6), 0.5),
    circle(v(1.2, 0.6), 0.6, 32),
    loop(4.4, 3, 5.8, 3.2, 5, 4.2),
  ];
  return [
    outline("ink", bar.vertices),
    ...shapes.map((shape) => (Overlap2.overlaps(bar, shape) ? area("fill", shape) : outline("ghost", shape.vertices))),
    ...shapes.filter((shape) => Overlap2.overlaps(bar, shape)).map((shape) => outline("ink", shape.vertices)),
  ];
}

/** Boolean2 with arcs: a flower of discs, united exactly, minus its centre (regions stay arcs until drawn). */
export function arcBooleans(): Marks {
  const petals = Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI * i) / 3;
    return new Circle2(v(1.2 * Math.cos(angle), 1.2 * Math.sin(angle)), 0.8);
  });
  const flower = Boolean2.subtract(Boolean2.union(petals).regions ?? [], [new Circle2(v(0, 0), 0.6)]).regions ?? [];
  const loops = flower.map((region) => region.toPolygon(0.005));
  return [
    ...petals.map((c) => outline("ghost", Polygon2.fromCircle2(c, 48).vertices)),
    area("fill", ...loops),
    ...loops.map((p) => outline("ink", p.vertices)),
  ];
}

/** Aabb2: each shape's box and the box around all of them (Aabb2.fromPointList, Aabb2.union). */
export function boxes(): Marks {
  const shapes = [star(5, 0.4, 0.9, v(1, 1), 0.1), circle(v(3.4, 2.4), 0.7, 32), loop(0.6, 2.6, 2.2, 3.4, 1, 4)];
  const each = shapes.map((shape) => Aabb2.fromPointList(shape.vertices));
  return [
    outline("accent", Aabb2.union(...each).corners()),
    ...each.map((box) => outline("ghost", box.corners())),
    ...shapes.map((shape) => area("tint", shape)),
    ...shapes.map((shape) => outline("ink", shape.vertices)),
  ];
}

/** Interval2: intervals on their own lanes, their merge, and the gaps between them (Interval2.merge, complement). */
export function intervals(): Marks {
  const lanes = [new Interval2(0, 1.4), new Interval2(1, 2.2), new Interval2(3, 3.8), new Interval2(3.5, 4.6), new Interval2(5.2, 5.8)];
  const within = new Interval2(0, 6);
  const merged = Interval2.merge(lanes);
  const gaps = Interval2.complement(lanes, within);
  const bar = (i: Interval2, y: number, role: Role) => outline(role, [v(i.min, y), v(i.max, y)], false);
  return [
    ...lanes.map((i, k) => bar(i, 3.2 - k * 0.45, "ink")),
    bar(within, 0.6, "ghost"),
    ...merged.map((i) => bar(i, 0.6, "accent")),
    ...gaps.map((i) => bar(i, 0.1, "ink")),
    ...merged.flatMap((i) => [dot("dot", v(i.min, 0.6)), dot("dot", v(i.max, 0.6))]),
  ];
}

/** Grid2: the cells whose centre is inside a concave shape (Grid2.cellWorldCenter, Contains2.pointIn). */
export function grid(): Marks {
  const grid = Grid2.uniform(0.5, 0.5);
  const shape = loop(0.3, 0.2, 5.6, 0.6, 4.4, 2, 5.4, 3.8, 2.4, 2.6, 0.6, 3.6);
  const cells = Array.from({ length: 12 * 8 }, (_, k) => new GridCell2(k % 12, Math.floor(k / 12)));
  const inside = cells.filter((cell) => Contains2.pointIn(shape, grid.cellWorldCenter(cell)));
  return [
    ...cells.map((cell) => outline("ghost", grid.cellWorldCorners(cell))),
    ...inside.map((cell) => outline("fill", grid.cellWorldCorners(cell))),
    ...inside.map((cell) => outline("ghost", grid.cellWorldCorners(cell))),
    outline("ink", shape.vertices),
  ];
}

/** Grid rectangles: rectilinear outlines covered by as few rectangles as possible (RectilinearGrid2.detect). */
export function gridRectangles(): Marks {
  const shapes = [loop(0, 0, 4, 0, 4, 1, 1.5, 1, 1.5, 3, 0, 3), loop(2.5, 2, 5, 2, 5, 4.5, 3.5, 4.5, 3.5, 3.2, 2.5, 3.2)];
  const detection = RectilinearGrid2.detect(shapes, Epsilon.preferIn);
  const roles: Role[] = ["fill", "tint", "deep", "pale"];
  return [
    ...detection.rectangles.map((rect, i) => {
      const box = Aabb2.union(detection.grid.cellWorldRect(rect.bottomLeft), detection.grid.cellWorldRect(rect.topRight));
      return outline(roles[i % roles.length]!, box.corners());
    }),
    ...detection.rectangles.map((rect) =>
      outline("ghost", Aabb2.union(detection.grid.cellWorldRect(rect.bottomLeft), detection.grid.cellWorldRect(rect.topRight)).corners()),
    ),
    ...shapes.map((shape) => outline("ink", shape.vertices)),
  ];
}

/** Definitions: one recorded plate, replayed with two sets of params (recordPlate, evaluateDefinition). */
export function definitions(): Marks {
  const definition = recordPlate();
  const runs = [
    { params: {}, shift: v(0, 0), role: "fill" as Role },
    { params: { width: 4, height: 3, holeRadius: 0.6, holeX: 0.3, holeSegments: 7 }, shift: v(7, 0.5), role: "tint" as Role },
  ];
  return runs.flatMap(({ params, shift, role }) => {
    const plate = (evaluateDefinition(definition, { params }).outputs.plate as Polygon2[]).map(
      (p) => new Polygon2(p.vertices.map((q) => q.add(shift))),
    );
    return [area(role, ...plate), ...plate.map((p) => outline("ink", p.vertices))];
  });
}

/** Edge subsets: a graph's two-core (its cycles) kept, the spurs peeled away (twoCore). */
export function edgeSubsets(): Marks {
  const graph = new UndirectedGraph2D();
  const nodes: [string, number, number][] = [
    ["a", 0, 0], ["b", 2, 0], ["c", 2, 2], ["d", 0, 2], ["e", 3.6, 1], ["f", 5, 0], ["g", 5, 2],
    ["h", -1.4, 3], ["i", -1, -1.2], ["j", 6.4, 3], ["k", 3, 3.4], ["l", 4.2, 4],
  ];
  for (const [id, x, y] of nodes) graph.addNode(id, v(x, y));
  const links = ["ab", "bc", "cd", "da", "ac", "be", "ce", "ef", "fg", "ge", "dh", "ai", "gj", "ck", "kl"];
  for (const link of links) graph.addEdge(link, link[0]!, link[1]!);
  const core = twoCore(graph, links);
  return [
    ...graph.edges.map((e) => outline(core.has(e.id) ? "accent" : "ghost", [e.a.position, e.b.position], false)),
    ...graph.nodes.map((n) => dot(n.edgesOf().some((e) => core.has(e.id)) ? "dot" : "hollow", n.position)),
  ];
}

/** Half-edge mesh: n-gon faces, each drawn slightly inset so its own half-edges show (createFromNGon). */
export function halfEdges(): Marks {
  const vertices = [v(0, 0), v(2, 0), v(3.6, 0.6), v(0, 2), v(1.8, 2.2), v(3.4, 2.4), v(1, 3.8), v(3, 4)];
  const mesh = createFromNGon(new NGonMesh(vertices, [[0, 1, 4, 3], [1, 2, 5, 4], [3, 4, 6], [4, 5, 7, 6]]));
  const shades = colourHalfEdgeFaces(mesh).map((c) => faceRoles[c]!);
  return [
    ...mesh.faces.flatMap((face, i) => {
      const loopPoints = mesh.faceVertexIndices(face).map((k) => mesh.vertex(k));
      const c = centroid(loopPoints);
      const inset = loopPoints.map((p) => p.add(c.subtract(p).scale(0.12)));
      return [outline(shades[i]!, loopPoints), outline("accent", inset)];
    }),
    ...mesh.vertices.map((p) => dot("dot", p)),
  ];
}

/** Single arcs: through three points, leaving along a tangent, and as a fillet in a corner (Arc2.from…). */
export function arcSingles(): Marks {
  const three = [v(0, 0.4), v(1, 1.8), v(2.4, 1.2)] as const;
  const throughThree = Arc2.fromThreePoints(...three);
  const start = v(3.2, 0.2);
  const tangent = v(1, 1.2).unit();
  const tangentArc = Arc2.fromTangent(start, tangent, v(5, 1.4));
  const corner = [v(0.2, 2.8), v(1.6, 4.4), v(4.6, 3.4)] as const;
  const fillet = Arc2.fromFillet(...corner, 2);
  return [
    outline("ghost", [corner[0], corner[1], corner[2]], false),
    outline("ghost", [start, start.add(tangent.scale(1.2))], false),
    outline("ink", [corner[0], fillet.from], false),
    outline("ink", [fillet.to, corner[2]], false),
    ...[throughThree, tangentArc, fillet].map((arc) => outline("accent", arc.toPolyline(0.005), false)),
    ...three.map((p) => dot("hollow", p)),
    dot("hollow", start),
    dot("hollow", v(5, 1.4)),
    dot("dot", fillet.from),
    dot("dot", fillet.to),
  ];
}

/** Arcs chained: a scalloped closed region and a wave, each vertex a joint (ArcPolygon2, ArcPolyline2). */
export function arcChains(): Marks {
  const corners = [v(0, 0), v(2, 0), v(4, 0), v(4, 2), v(4, 4), v(2, 4), v(0, 4), v(0, 2)];
  const region = new ArcPolygon2(corners, corners.map((_, i) => (i % 2 === 0 ? 0.45 : -0.45)));
  const wave = [v(0, 5.2), v(1.3, 5.2), v(2.6, 5.2), v(4, 5.2)];
  const curve = new ArcPolyline2(wave, [0.5, -0.5, 0.5]);
  return [
    area("tint", region.toPolygon(0.005)),
    outline("ink", region.toPolygon(0.005).vertices),
    outline("accent", curve.toPolyline(0.005).vertices, false),
    ...[...corners, ...wave].map((p) => dot("hollow", p)),
  ];
}
