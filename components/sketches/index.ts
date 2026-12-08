import type { DemoLibrary } from "@dirty-geometry/visualisation/meta";
import * as compute from "./compute";
import type { Marks } from "./compute";

export type SketchKey =
  | "crossings"
  | "arcs"
  | "boxIndex"
  | "containment"
  | "closestPoints"
  | "relations"
  | "triangulation"
  | "booleans"
  | "cuts"
  | "convexPieces"
  | "minkowski"
  | "pathSearch";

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
  { key: "boxIndex", call: "BoxIndex.overlapping", demo: { library: "vec2", id: "box-index" }, marks: compute.boxIndex },
  { key: "containment", call: "Contains2.pointIn", demo: { library: "vec2", id: "contains2" }, marks: compute.containment },
  { key: "closestPoints", call: "Distance2.closest", demo: { library: "vec2", id: "distance2" }, marks: compute.closestPoints },
  { key: "relations", call: "Relation2.relate", demo: { library: "vec2", id: "relation2" }, marks: compute.relations },
  { key: "triangulation", call: "ConstrainedDelaunay", demo: { library: "vec2", id: "constrained-delaunay" }, marks: compute.triangulation },
  { key: "booleans", call: "Boolean2.subtract · union", demo: { library: "vec2", id: "boolean2" }, marks: compute.booleans },
  { key: "cuts", call: "Cut2.byCurves", demo: { library: "vec2", id: "cut2" }, marks: compute.cuts },
  { key: "convexPieces", call: "ConvexDecomposition2", demo: { library: "vec2", id: "convex-decomposition2" }, marks: compute.convexPieces },
  { key: "minkowski", call: "Minkowski2.sum", demo: { library: "vec2", id: "minkowski2" }, marks: compute.minkowski },
  { key: "pathSearch", call: "searchPath · A*", demo: { library: "graph", id: "path-search" }, marks: compute.pathSearch },
];

type Chip = { name: string; demo?: { library: DemoLibrary; id: string } };
const vec2Demo = (id: string) => ({ library: "vec2" as const, id });

/** The overview's steps in reading order: a sketch and the types it covers (a type with a demo links to it). */
export const overviewSteps: readonly { marks: () => Marks; chips: readonly Chip[] }[] = [
  { marks: compute.stepVec2, chips: [{ name: "Vec2" }, { name: "orient · inCircle" }, { name: "Epsilon" }, { name: "Mat3 · Frame2" }] },
  {
    marks: compute.stepLines,
    chips: [
      { name: "Line2", demo: vec2Demo("intersection-lines") },
      { name: "Ray2" },
      { name: "InfiniteLine2" },
      { name: "Hesse2" },
    ],
  },
  {
    marks: compute.stepArcs,
    chips: [{ name: "Circle2" }, { name: "Arc2", demo: vec2Demo("arcs") }],
  },
  {
    marks: compute.stepClusters,
    chips: [
      { name: "Polyline2", demo: vec2Demo("curves") },
      { name: "ArcPolyline2", demo: vec2Demo("arcs") },
      { name: "Polygon2" },
      { name: "ArcPolygon2", demo: vec2Demo("arcs") },
      { name: "TriMesh2", demo: vec2Demo("tri-mesh2") },
      { name: "Grid2", demo: vec2Demo("grid2") },
    ],
  },
  {
    marks: compute.stepDistance,
    chips: [
      { name: "Aabb2", demo: vec2Demo("aabb2") },
      { name: "BoxIndex", demo: vec2Demo("box-index") },
      { name: "Distance2", demo: vec2Demo("distance2") },
      { name: "Contains2", demo: vec2Demo("contains2") },
      { name: "Overlap2", demo: vec2Demo("overlap2") },
      { name: "Relation2", demo: vec2Demo("relation2") },
    ],
  },
  {
    marks: compute.stepOperations,
    chips: [
      { name: "ConstrainedDelaunay", demo: vec2Demo("constrained-delaunay") },
      { name: "Boolean2", demo: vec2Demo("boolean2") },
      { name: "Cut2", demo: vec2Demo("cut2") },
      { name: "ConvexDecomposition2", demo: vec2Demo("convex-decomposition2") },
      { name: "Minkowski2", demo: vec2Demo("minkowski2") },
    ],
  },
];

/** Recorded definitions, built on top of every step. */
export const definitionChips: readonly Chip[] = [{ name: "definitions", demo: vec2Demo("definitions") }];

/** The graph library's demos, shown beside the layers. */
export const graphDemos = [
  { name: "path search", demo: { library: "graph" as const, id: "path-search" } },
  { name: "edge subsets", demo: { library: "graph" as const, id: "edge-subgraph" } },
  { name: "half-edge mesh", demo: { library: "graph" as const, id: "half-edge" } },
];
