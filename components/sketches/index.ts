import type { DemoLibrary } from "@dirty-geometry/visualisation/meta";
import * as compute from "./compute";
import type { Marks } from "./compute";

/** Every sketch by name; each is served as `/sketches/<name>.svg`, computed once at build time. */
export const sketchFns = {
  hero: compute.hero,
  crossings: compute.crossings,
  arcs: compute.arcs,
  arcSingles: compute.arcSingles,
  arcChains: compute.arcChains,
  boxIndex: compute.boxIndex,
  containment: compute.containment,
  closestPoints: compute.closestPoints,
  relations: compute.relations,
  triangulation: compute.triangulation,
  booleans: compute.booleans,
  cuts: compute.cuts,
  convexPieces: compute.convexPieces,
  minkowski: compute.minkowski,
  pathSearch: compute.pathSearch,
  stepVec2: compute.stepVec2,
  stepLines: compute.stepLines,
  stepArcs: compute.stepArcs,
  stepClusters: compute.stepClusters,
  stepDistance: compute.stepDistance,
  stepOperations: compute.stepOperations,
  curves: compute.curves,
  triMesh: compute.triMesh,
  overlaps: compute.overlaps,
  arcBooleans: compute.arcBooleans,
  boxes: compute.boxes,
  intervals: compute.intervals,
  grid: compute.grid,
  gridRectangles: compute.gridRectangles,
  definitions: compute.definitions,
  edgeSubsets: compute.edgeSubsets,
  halfEdges: compute.halfEdges,
} satisfies Record<string, () => Marks>;
export type SketchName = keyof typeof sketchFns;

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
  sketch: SketchName;
};

/** The landing page sketches, from simple to complex. */
export const sketches: readonly SketchEntry[] = [
  { key: "crossings", call: "Intersection2.segmentCrossings", demo: { library: "vec2", id: "intersection-lines" }, sketch: "crossings" },
  { key: "arcs", call: "ArcPolyline2", demo: { library: "vec2", id: "arcs" }, sketch: "arcs" },
  { key: "boxIndex", call: "BoxIndex.overlapping", demo: { library: "vec2", id: "box-index" }, sketch: "boxIndex" },
  { key: "containment", call: "Contains2.pointIn", demo: { library: "vec2", id: "contains2" }, sketch: "containment" },
  { key: "closestPoints", call: "Distance2.closest", demo: { library: "vec2", id: "distance2" }, sketch: "closestPoints" },
  { key: "relations", call: "Relation2.relate", demo: { library: "vec2", id: "relation2" }, sketch: "relations" },
  { key: "triangulation", call: "ConstrainedDelaunay", demo: { library: "vec2", id: "constrained-delaunay" }, sketch: "triangulation" },
  { key: "booleans", call: "Boolean2.subtract · union", demo: { library: "vec2", id: "boolean2" }, sketch: "booleans" },
  { key: "cuts", call: "Cut2.byCurves", demo: { library: "vec2", id: "cut2" }, sketch: "cuts" },
  { key: "convexPieces", call: "ConvexDecomposition2", demo: { library: "vec2", id: "convex-decomposition2" }, sketch: "convexPieces" },
  { key: "minkowski", call: "Minkowski2.sum", demo: { library: "vec2", id: "minkowski2" }, sketch: "minkowski" },
  { key: "pathSearch", call: "searchPath · A*", demo: { library: "graph", id: "path-search" }, sketch: "pathSearch" },
];

type Chip = { name: string; demo?: { library: DemoLibrary; id: string } };
const vec2Demo = (id: string) => ({ library: "vec2" as const, id });

/** The overview's steps in reading order: a sketch and the types it covers (a type with a demo links to it). */
export const overviewSteps: readonly { sketch: SketchName; chips: readonly Chip[] }[] = [
  { sketch: "stepVec2", chips: [{ name: "Vec2" }, { name: "orient · inCircle" }, { name: "Epsilon" }, { name: "Mat3 · Frame2" }] },
  {
    sketch: "stepLines",
    chips: [
      { name: "Line2", demo: vec2Demo("intersection-lines") },
      { name: "Ray2" },
      { name: "InfiniteLine2" },
      { name: "Hesse2" },
    ],
  },
  {
    sketch: "stepArcs",
    chips: [{ name: "Circle2" }, { name: "Arc2", demo: vec2Demo("arcs") }],
  },
  {
    sketch: "stepClusters",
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
    sketch: "stepDistance",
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
    sketch: "stepOperations",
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

/** The picture on each demo's lab card, keyed `library/id`. */
export const demoSketches: Readonly<Record<string, SketchName>> = {
  "vec2/curves": "curves",
  "vec2/arcs": "arcs",
  "vec2/intersection-lines": "crossings",
  "vec2/constrained-delaunay": "triangulation",
  "vec2/contains2": "containment",
  "vec2/tri-mesh2": "triMesh",
  "vec2/overlap2": "overlaps",
  "vec2/boolean2": "booleans",
  "vec2/arc-boolean2": "arcBooleans",
  "vec2/minkowski2": "minkowski",
  "vec2/convex-decomposition2": "convexPieces",
  "vec2/distance2": "closestPoints",
  "vec2/relation2": "relations",
  "vec2/cut2": "cuts",
  "vec2/box-index": "boxIndex",
  "vec2/aabb2": "boxes",
  "vec2/interval2": "intervals",
  "vec2/grid2": "grid",
  "vec2/grid2-rectangle-detection": "gridRectangles",
  "vec2/definitions": "definitions",
  "graph/path-search": "pathSearch",
  "graph/edge-subgraph": "edgeSubsets",
  "graph/half-edge": "halfEdges",
};

/**
 * One demo shown as several cards, keyed `id:variant`: each card links to the same demo page but carries its own
 * label, title and picture, so a demo spanning two steps can sit in both. A plain id overrides a single card.
 */
export const demoVariants: Readonly<Record<string, { label: string; title: string; sketch: SketchName }>> = {
  "arcs:single": { label: "Arc2", title: "Arc2", sketch: "arcSingles" },
  "arcs:chains": { label: "ArcPolyline2 / ArcPolygon2", title: "ArcPolyline2 / ArcPolygon2", sketch: "arcChains" },
  "tri-mesh2": { label: "TriMesh2", title: "TriMesh2", sketch: "triMesh" },
};

/**
 * vec2's demos grouped by the overview's steps (index into `home.overview.steps`), in reading order. Step 0
 * (vectors) has no demo of its own; definitions come last, after the operations.
 */
export const vec2DemoGroups: readonly { step: number | "definitions"; ids: readonly string[] }[] = [
  { step: 1, ids: ["intersection-lines"] },
  { step: 2, ids: ["arcs:single"] },
  { step: 3, ids: ["curves", "arcs:chains", "tri-mesh2", "grid2", "grid2-rectangle-detection"] },
  { step: 4, ids: ["aabb2", "interval2", "box-index", "contains2", "overlap2", "distance2", "relation2"] },
  { step: 5, ids: ["constrained-delaunay", "boolean2", "arc-boolean2", "cut2", "convex-decomposition2", "minkowski2"] },
  { step: "definitions", ids: ["definitions"] },
];
