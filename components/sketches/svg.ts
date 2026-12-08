import type { Mark, Marks, Role } from "./compute";

/** Stroke and fill per role, in the site's palette. Strokes keep their width however the sketch is scaled. */
const styles: Record<Role, string> = {
  ink: 'fill="none" stroke="#0f2744" stroke-width="1.6"',
  fill: 'fill="#7ec8e8"',
  tint: 'fill="#b8e8ff"',
  deep: 'fill="#4a9ec4"',
  pale: 'fill="#e6f0f9"',
  accent: 'fill="none" stroke="#2d5580" stroke-width="2.4"',
  ghost: 'fill="none" stroke="#0f2744" stroke-opacity="0.28" stroke-width="0.8"',
  dot: 'fill="#0f2744"',
  hollow: 'fill="#f6fafd" stroke="#0f2744" stroke-opacity="0.45" stroke-width="0.8"',
};

const fmt = (n: number) => +n.toFixed(2);

function pathData(mark: Mark): string {
  return mark.loops
    .map((loop) => loop.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x)} ${fmt(-p.y)}`).join("") + (mark.closed ? "Z" : ""))
    .join("");
}

/** Computed marks as a standalone SVG document, fitted to their bounds (y up, as in the libraries). */
export function toSvg(marks: Marks): string {
  const points = marks.flatMap((m) => m.loops.flat());
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => -p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(maxX - minX, maxY - minY);
  const pad = span * 0.06;
  const radius = span * 0.014;
  const viewBox = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map(fmt).join(" ");
  const body = marks
    .map((mark) => {
      if (mark.role === "dot" || mark.role === "hollow") {
        const p = mark.loops[0]![0]!;
        const r = fmt(mark.role === "dot" ? radius : radius * 0.8);
        return `<circle cx="${fmt(p.x)}" cy="${fmt(-p.y)}" r="${r}" ${styles[mark.role]}/>`;
      }
      return `<path d="${pathData(mark)}" ${styles[mark.role]}/>`;
    })
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">` +
    "<style>path,circle{vector-effect:non-scaling-stroke}</style>" +
    `<g fill-rule="evenodd" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`
  );
}
