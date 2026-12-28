/** A playground definition's outputs as a sketch, in the colours of the other sketches. */
import type { Definition } from "@dirty-geometry/vec2-recording/definition";
import { evaluate } from "@dirty-geometry/vec2-recording/evaluate";
import { Aabb2 } from "@dirty-geometry/vec2/bounds/aabb2";
import type { Geometry2 } from "@dirty-geometry/vec2/geometry/kinds";
import { Polygon2 } from "@dirty-geometry/vec2/geometry/regions/polygon2";
import { drawnItems } from "@dirty-geometry/visualisation/lab-examples";
import type { Mark, Marks, Role } from "./compute";

/** Arcs become chords this far from them at most, relative to a unit-sized shape. */
const CHORD_TOLERANCE = 0.002;
/** The fill of each output in turn, so two outputs that overlap stay apart. */
const FILLS: readonly Role[] = ["tint", "fill", "deep"];

/** One geometry as marks: a filled region with its outline, a line, or a dot. */
function marksOf(geometry: Geometry2, fill: Role): Marks {
  const region = (...loops: Mark["loops"]): Marks => [
    { role: fill, loops, closed: true },
    { role: "ink", loops, closed: true },
  ];
  const line = (points: Mark["loops"][number], role: Role = "ink"): Marks => [{ role, loops: [points] }];
  switch (geometry.type) {
    case "Vec2":
      return [{ role: "dot", loops: [[geometry]] }];
    case "Line2":
      return line([geometry.from, geometry.to], "accent");
    case "Polyline2":
      return line(geometry.vertices);
    case "ArcPolyline2":
      return line(geometry.toPolyline(CHORD_TOLERANCE).vertices);
    case "Polygon2":
      return region(geometry.vertices);
    case "ArcPolygon2":
      return region(geometry.toPolygon(CHORD_TOLERANCE).vertices);
    case "Circle2":
      return region(Array.from({ length: 96 }, (_, i) => geometry.evaluate((i / 96) * 2 * Math.PI)));
    case "Aabb2":
      return region(geometry.corners());
    case "TriMesh2": {
      const triangles = geometry.triangles.map((t) => t.map((i) => geometry.vertices[i]!));
      return [
        { role: fill, loops: triangles, closed: true },
        { role: "ghost", loops: triangles, closed: true },
      ];
    }
    default:
      // Unbounded lines and single arcs: no example has one as an output yet.
      throw new Error(`No sketch for a ${geometry.type}`);
  }
}

/** A clockwise loop: a hole in the region before it. */
const isHole = (geometry: Geometry2) =>
  (geometry.type === "Polygon2" || geometry.type === "ArcPolygon2") && geometry.signedArea() < 0;

/** Areas first, then lines, then dots, so nothing small is covered. */
const layer = (mark: Mark) => (mark.role === "dot" ? 2 : mark.role === "accent" ? 1 : 0);

/** The area of an output's largest shape (0 for lines and points): large outputs are drawn first, so none hides another. */
const areaOf = (shapes: readonly Geometry2[]) =>
  Math.max(
    ...shapes.map((shape) => {
      const loops = marksOf(shape, "fill").flatMap((mark) => (mark.role === "fill" ? mark.loops : []));
      return loops.reduce((sum, loop) => sum + Math.abs(new Polygon2([...loop]).signedArea()), 0);
    }),
  );

export function definitionSketch(definition: Definition): Marks {
  const { drawn } = drawnItems(definition, evaluate(definition), { intermediates: false });
  const names = [...new Set(drawn.map((item) => item.name))];
  const marks = names
    .map((name, i) => ({
      fill: FILLS[i % FILLS.length]!,
      shapes: drawn.filter((item) => item.name === name).map((item) => item.geometry),
    }))
    .sort((a, b) => areaOf(b.shapes) - areaOf(a.shapes))
    .flatMap(({ fill, shapes }): Marks => {
      const marks = shapes.flatMap((shape) => marksOf(shape, fill));
      if (!shapes.some(isHole)) return marks;
      // One path for all the loops leaves the holes open.
      const areas = marks.filter((mark) => mark.role === fill);
      return [{ role: fill, loops: areas.flatMap((mark) => mark.loops), closed: true }, ...marks.filter((m) => m.role !== fill)];
    })
    .sort((a, b) => layer(a) - layer(b));
  // The SVG rounds to two decimals: shapes a few units wide are drawn a hundred wide.
  const box = Aabb2.fromPointList(marks.flatMap((mark) => mark.loops.flat()));
  const scale = 100 / Math.max(box.width(), box.height());
  return marks.map((mark) => ({ ...mark, loops: mark.loops.map((loop) => loop.map((p) => p.scale(scale))) }));
}
