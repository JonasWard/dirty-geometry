# @dirty-geometry/vec2

A 2D geometry library: vectors, lines, arcs, polylines, polygons, grids, and operations on them (booleans, triangulation, offsetting, containment, distance). There is no barrel: import each module by its path.

```bash
npm install @dirty-geometry/vec2
```

```ts
import { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { ConstrainedDelaunay } from '@dirty-geometry/vec2/operations/constrained-delaunay';
```

The package is ES modules with type declarations, and its only dependency is `robust-predicates`. Inside this repository the workspace imports the TypeScript source directly; `bun run build:vec2` writes the npm package to `dist/`, and `bun run build:vec2:check` also installs the packed tarball in a temp folder, imports every module in Node and typechecks it. Publish with `npm publish` from `dist/`.

## Layout

Folders are layered. A module may only import from its own layer or a lower one, and `test/architecture` enforces this along with a no-new-cycles rule.

| Layer | Folders                              | What                                                                                                                                                                                                                                                          |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | `core/epsilon`, `hash/`, `analysis/` | tolerances, spatial hashing, clustering                                                                                                                                                                                                                       |
| 1     | `core/`, `bounds/interval2`          | `Vec2`, `Angle`, `Mat3`, `Frame2`, exact predicates, intervals                                                                                                                                                                                                |
| 2     | `bounds/aabb2`, `spatial/`           | boxes, vertex dedup, box index                                                                                                                                                                                                                                |
| 3     | `geometry/`                          | primitives (`Line2`, `Arc2`, `Ray2`, `InfiniteLine2`, `Hesse2`), curves (`Polyline2`, `ArcPolyline2`), regions (`Polygon2`, `ArcPolygon2`, `Circle2`, `TriMesh2`), type tags and guards in `geometry/kinds`                                                   |
| 4     | `grid/`                              | `Grid2`, axes, cells and grid regions                                                                                                                                                                                                                         |
| 5     | `operations/`                        | static-only classes: `Boolean2` (also on arcs, exact or approximate), `Contains2`, `Overlap2`, `Intersection2`, `DouglasPeucker`, `ConstrainedDelaunay`, `RectilinearGrid2`, `ConvexDecomposition2`, `Minkowski2`, `Distance2`, `Relation2`, `Cut2`; their plumbing (CDT core, constraint edges, grid paths, convex pieces, boundary pieces, arc arrangements and cutting) in `operations/helpers/` |
| 6     | `io/`                                | JSON codecs                                                                                                                                                                                                                                                   |

`examples/` holds the scenario data behind the `/lab` demos, plus a seeded RNG (`examples/random`). `src` never imports from it.

## Conventions

- **Values are immutable.** Fields are `readonly`, shared constants are frozen, and methods return new values (`interval.including(v)`).
- **Parameter names:** `other` for a second value of the same type (`v.add(other)`), `a, b` for symmetric pairs (`Overlap2.overlaps(a, b)`), `point` for a query point, `matrix` for a `Mat3`, `factor` for a scale, `radians` for raw angles, `value` for a scalar on an interval, `slack` for an optional `Epsilon` tolerance, `points` for unordered point sets and `vertices` for ordered ones.
- **Number types.** Parameters and JSON fields that store a number say what it is, with a type from `core/numbers.ts`: `Coordinate`, `Length` (non-negative), `Radians`, `Parameter` (0 to 1 along a curve), `Integer`, `Index` (non-negative) or `Tolerance`. They are plain `number`s; the schema generator reads the names, and dense packing uses their ranges.
- **Dispatch uses the `type` tag.** Every geometry class has `static type` and a matching `get type()`, so `switch (g.type)` narrows `Geometry2`. The guards are in `geometry/kinds`.
- **Tolerances:**
  - `Epsilon` is a length (default `1e-6`). `preferIn` and `preferOut` decide which way boundary cases fall (for `Overlap2` on bounded shapes, `preferOut` means the interiors meet).
  - Parameter tolerances are `Epsilon.parameter(length)`.
  - Orientation and in-circle tests are exact (`core/predicates`).
- **Angle precision is in degrees**, for both hashing and `equals`.
- **Hash scale:** `Vec2.hash(scale)` and `hash2scale` quantise to `scale` and wrap after 2²⁶ buckets per axis. Set `scale` to the coordinate precision of your data.
- **Grid limits:** grid indices are limited to ±2²⁵ (`grid/core/limits`). That is the 26-bit cell hash, and the default for unconstrained axes.
- **JSON:**
  - `toJson()` on every type.
  - `io/default-registry` decodes any of them.
  - Register your own types on a `CodecRegistry` from `io/codec`.
  - ±Infinity is written as `"Infinity"` / `"-Infinity"`.

## Arcs

`Arc2` is the curved counterpart of `Line2`: two end points and a signed **sagitta**, the height of the arc's midpoint above the chord's midpoint along the chord's left normal.

- `sagitta > 0`: the arc bulges left of `from → to` and turns clockwise. `sagitta < 0`: it bulges right and turns counter-clockwise.
- `|sagitta|` below, at or above half the chord: a minor arc, a half circle or a major arc.
- Radius, centre, sweep and length are derived on demand. JSON is `{ type: 'Arc2', from, to, sagitta }`.
- A sagitta within epsilon is straight: `segmentOf(from, to, sagitta, epsilon)` returns a `Line2` or an `Arc2`.

`ArcPolyline2` (open) and `ArcPolygon2` (closed, a region) store vertices plus one sagitta per segment, exactly 0 for a straight one. They offset with mitred joins, slice by arc length, and sample to `Polyline2` / `Polygon2`. `Contains2` and `Overlap2` handle all three exactly. `Boolean2` takes `ArcPolygon2` and `Circle2` too: with `arcs: { mode: 'exact' }` (the default) the result keeps its arcs and comes back as `regions`; with `{ mode: 'approximate', chordTolerance }` arcs become chords and the result is `polygons`, as for straight inputs.

## Minkowski sums

`Minkowski2` adds every point of one shape to every point of the other. Shapes are loops as for `Boolean2` (counter-clockwise outer loops, clockwise holes); results are `Boolean2Result`s.

- `convexSum(a, b)`: two convex polygons, merged edge by edge in O(n + m) with exact angle order. `sumPoints` (the hull of all pairwise sums) is its slow reference.
- `convexSumDisc(polygon, radius)` and `sumDisc(shape, radius)`: the rounded offset, with exact arcs in `regions`. A non-convex shape is united with a capsule around every edge.
- `sum(a, b)`: any shapes. Each is split into convex pieces (loops that are already convex are used as they are, otherwise `ConvexDecomposition2.decompose`, below), the pieces are summed pairwise and united. That is |pieces of a| · |pieces of b| sums; past `maxPieces` (default 20 000) it throws.
- `sumNegated(a, b)` is `a ⊕ (−b)`, the offsets at which `b` meets `a`. `erode(a, b)` is `a ⊖ b`, the points `x` where `x + b` fits in `a`, built from the complement of `a` in a box.

## Box index

`BoxIndex.build(boxes)` (`spatial/box-index`) is a static packed R-tree: built once, never edited. Queries return indices into the caller's array, ascending, and leave the exact shape tests to the caller: `overlapping(box)` (the boxes that meet it), `containing(point)` (the boxes that contain the point) and `pairs()` (every `[i, j]`, `i < j`, whose boxes meet). Slack follows `Overlap2`'s box rule: with `preferIn` touching counts, with `preferOut` the boxes must overlap. Boxes with an infinite extent (a ray's, a line's, `Aabb2.infinite()`) cannot be sorted by their centre, so they are kept in a side list and tested on every query. It has no `type` tag and no `toJson` and is not recordable (`SKIP_CLASSES` in `schema/policy.ts`): the one deliberate exception to "`toJson()` on every type".

## Distance

`Distance2.closest(a, b)` returns `{ distance, a, b }`: the shortest distance and the closest point on each shape (`a` on the first, `b` on the second). Regions count their interior, so shapes that touch, cross or nest are 0 apart, with a common point. `Ray2`, `InfiniteLine2`, `Hesse2` and infinite `Aabb2` throw. Segments within `Epsilon` count as meeting, so gaps of at most `Epsilon` may report 0.

## Relations

`Relation2.relate(a, b)` gives one tag per pair of bounded shapes, read from `a` to `b`: `disjoint` (no common point, `!Overlap2.overlaps(a, b)`), `touch` (common points, but the interiors do not meet), `overlap` (the interiors meet and neither covers the other), `inside` (`a` is covered by `b`, which is `Contains2.contains(b, a)`), `contains` (the reverse) or `equal` (each covers the other). The `contains` tag is strict, while `Contains2.contains` means covers. In flatten-js terms, intersect is "not `disjoint`", flatten's inside is `inside` or `equal`, and covered / cover is `Contains2.contains`. Interiors are a region's inside, a curve without its two ends (a closed polyline's first and last vertex too, so it is boundary there) and a point itself; `Overlap2.overlaps(a, b, Epsilon.preferOut)` on bounded shapes is exactly "the interiors meet". Shapes within `Epsilon` (1e-6) count as meeting, so near-contact, a gap or an overlap that thin, reads as `touch`. `Ray2`, `InfiniteLine2`, `Hesse2` and infinite `Aabb2` throw.

## Cutting

`Cut2` splits regions (loops as for `Boolean2`) into pieces; pieces are `Boolean2Result`s, with exact arcs in `regions` when any input has an arc. Values are immutable, so editing a region means building new loop lists from the pieces.

- `byLine(subject, line)` returns `{ left, right }`: `left` is where `line.signedDistance` is positive (left of `line.direction`), `right` where it is negative. Either side may have several loops, or none when the line misses.
- `byCurves(subject, curves)` cuts along `Polyline2`s and `ArcPolyline2`s and returns one result per piece (an outer loop with its holes). A cut through a hole opens it into the outline. Cuts that separate nothing are ignored: dangling ends, cuts wholly inside, cuts along the outline and slits (to a hole, say).

## Convex decomposition

`ConvexDecomposition2.decompose(loops)` splits a region (loops as for `Boolean2`, holes included) into convex, counter-clockwise pieces that tile it without overlapping:

1. **Triangulate.** `Boolean2.union(loops, { mesh: true })` gives the constrained Delaunay triangles inside the region; triangles in holes are left out.
2. **Merge** (Hertel–Mehlhorn, `fromMesh`). Every triangle starts as a piece. For each edge shared by two pieces, the two are joined without that edge if both of its ends still turn convex (exact orientation tests). Removing an edge can only break convexity at its ends, so no other corner is checked.

The result has at most four times the fewest possible pieces. Which pieces come out depends on the triangulation: an L becomes two rectangles, a comb its teeth and its base. A single convex loop comes back as itself.

## Constrained Delaunay

`ConstrainedDelaunay.triangulate(points, constraints)` dedups the points, splits crossing constraints and returns a `TriMesh2`. `ConstrainedDelaunay.report` returns the same mesh plus:

- the constraints it could not insert;
- operation counts (`orient`, `inCircle`, `flips`, `walkSteps`).

The core (`operations/helpers/cdt/`) is an adjacency mesh with walking point location, Bowyer–Watson insertion in Morton order, constraint insertion by flips, and exact predicates.

## Definitions

Recording calls into a definition, evaluating one, the generated type schema and dense packing live in [`@dirty-geometry/vec2-recording`](../vec2-recording), which builds on this package. Nothing here imports it.

## Tests

`bun test` here, or `bun run test` from the repo root. Wall-clock budgets run with `bun run test:perf`; operation-count budgets run in the default suite. Review findings and the fixes for them are in [docs/REVIEW.md](../../docs/REVIEW.md).
