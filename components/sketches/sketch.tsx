import type { Mark, Marks, Role } from "./compute";

/** Stroke and fill per role, in the site's palette. Strokes keep their width however the sketch is scaled. */
const styles: Record<Role, React.SVGProps<SVGPathElement>> = {
  ink: { fill: "none", stroke: "#0f2744", strokeWidth: 1.6 },
  fill: { fill: "#7ec8e8", stroke: "none" },
  tint: { fill: "#b8e8ff", stroke: "none" },
  deep: { fill: "#4a9ec4", stroke: "none" },
  pale: { fill: "#e6f0f9", stroke: "none" },
  accent: { fill: "none", stroke: "#2d5580", strokeWidth: 2.4 },
  ghost: { fill: "none", stroke: "#0f2744", strokeOpacity: 0.28, strokeWidth: 0.8 },
  dot: { fill: "#0f2744", stroke: "none" },
  hollow: { fill: "#f6fafd", stroke: "#0f2744", strokeOpacity: 0.45, strokeWidth: 0.8 },
};

const fmt = (n: number) => +n.toFixed(3);

function pathData(mark: Mark): string {
  return mark.loops
    .map((loop) => loop.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x)} ${fmt(-p.y)}`).join("") + (mark.closed ? "Z" : ""))
    .join("");
}

/** Draws computed marks, fitted to their bounds (y up, as in the libraries). */
export default function Sketch({ marks, className, label }: { marks: Marks; className?: string; label: string }) {
  const points = marks.flatMap((m) => m.loops.flat());
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => -p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(maxX - minX, maxY - minY);
  const pad = span * 0.06;
  const radius = span * 0.014;
  const viewBox = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map(fmt).join(" ");
  return (
    <svg viewBox={viewBox} className={className} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      {marks.map((mark, i) => {
        const style = styles[mark.role];
        if (mark.role === "dot" || mark.role === "hollow") {
          const p = mark.loops[0]![0]!;
          return (
            <circle
              key={i}
              cx={fmt(p.x)}
              cy={fmt(-p.y)}
              r={fmt(mark.role === "dot" ? radius : radius * 0.8)}
              {...(style as React.SVGProps<SVGCircleElement>)}
              vectorEffect="non-scaling-stroke"
            />
          );
        }
        return (
          <path
            key={i}
            d={pathData(mark)}
            fillRule="evenodd"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            {...style}
          />
        );
      })}
    </svg>
  );
}
