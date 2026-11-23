import type { DemoLibrary } from "@dirty-geometry/visualisation/meta";
import * as compute from "./compute";
import type { Marks } from "./compute";

export type SketchKey = "crossings" | "arcs" | "containment" | "triangulation" | "booleans" | "convexPieces" | "minkowski" | "pathSearch";

export type SketchEntry = {
  key: SketchKey;
  /** The call that computes it, shown as a label. */
  call: string;
  demo: { library: DemoLibrary; id: string };
  marks: () => Marks;
};

/** The landing page sketches, from simple to complex. */
export const sketches: readonly SketchEntry[] = [
  { key: "crossings", call: "Intersection2.segmentCrossings", demo: { library: "vec2", id: "intersection-lines" }, marks: compute.crossings },
  { key: "arcs", call: "ArcPolyline2", demo: { library: "vec2", id: "arcs" }, marks: compute.arcs },
  { key: "containment", call: "Contains2.pointIn", demo: { library: "vec2", id: "contains2" }, marks: compute.containment },
  { key: "triangulation", call: "ConstrainedDelaunay", demo: { library: "vec2", id: "constrained-delaunay" }, marks: compute.triangulation },
  { key: "booleans", call: "Boolean2.subtract · union", demo: { library: "vec2", id: "boolean2" }, marks: compute.booleans },
  { key: "convexPieces", call: "ConvexDecomposition2", demo: { library: "vec2", id: "convex-decomposition2" }, marks: compute.convexPieces },
  { key: "minkowski", call: "Minkowski2.sum", demo: { library: "vec2", id: "minkowski2" }, marks: compute.minkowski },
  { key: "pathSearch", call: "searchPath · A*", demo: { library: "graph", id: "path-search" }, marks: compute.pathSearch },
];

/** What each layer of the overview holds, bottom to top; a name with a demo links to it. */
export const layers: readonly (readonly { name: string; demo?: { library: DemoLibrary; id: string } }[])[] = [
  [{ name: "orient · inCircle" }, { name: "Epsilon" }, { name: "spatial hash" }, { name: "Interval2", demo: { library: "vec2", id: "interval2" } }],
  [{ name: "Vec2" }, { name: "Line2" }, { name: "Arc2", demo: { library: "vec2", id: "arcs" } }, { name: "Ray2" }, { name: "Aabb2", demo: { library: "vec2", id: "aabb2" } }],
  [
    { name: "Polyline2", demo: { library: "vec2", id: "curves" } },
    { name: "ArcPolygon2", demo: { library: "vec2", id: "arcs" } },
    { name: "Polygon2" },
    { name: "TriMesh2", demo: { library: "vec2", id: "tri-mesh2" } },
    { name: "Grid2", demo: { library: "vec2", id: "grid2" } },
  ],
  [
    { name: "Intersection2", demo: { library: "vec2", id: "intersection-lines" } },
    { name: "Contains2", demo: { library: "vec2", id: "contains2" } },
    { name: "Overlap2", demo: { library: "vec2", id: "overlap2" } },
    { name: "ConstrainedDelaunay", demo: { library: "vec2", id: "constrained-delaunay" } },
  ],
  [
    { name: "Boolean2", demo: { library: "vec2", id: "boolean2" } },
    { name: "ConvexDecomposition2", demo: { library: "vec2", id: "convex-decomposition2" } },
    { name: "Minkowski2", demo: { library: "vec2", id: "minkowski2" } },
  ],
  [{ name: "definitions", demo: { library: "vec2", id: "definitions" } }, { name: "playground" }],
];

/** The graph library's demos, shown beside the layers. */
export const graphDemos = [
  { name: "path search", demo: { library: "graph" as const, id: "path-search" } },
  { name: "edge subsets", demo: { library: "graph" as const, id: "edge-subgraph" } },
  { name: "half-edge mesh", demo: { library: "graph" as const, id: "half-edge" } },
];
