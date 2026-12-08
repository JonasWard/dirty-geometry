import { demoSketches, type SketchName } from "@/components/sketches";
import Sketch from "@/components/sketches/sketch";
import type { DemoMeta } from "@dirty-geometry/visualisation/meta";
import Link from "next/link";

/** Card linking to one demo page: its computed picture, title and one-line summary; renders without three.js. */
export default function DemoCard({
  demo,
  href,
  summary,
  variant,
}: {
  demo: DemoMeta;
  href: string;
  summary?: string;
  /** Overrides for one card of a demo shown as several (see `demoVariants`). */
  variant?: { label: string; title: string; sketch: SketchName };
}) {
  const sketch = variant?.sketch ?? demoSketches[`${demo.library}/${demo.id}`];
  const title = variant?.title ?? demo.title;
  return (
    <Link
      href={href}
      className="group flex flex-col border border-dg-border bg-dg-surface hover:border-dg-steel-600 transition-colors duration-200"
    >
      {sketch && (
        <div className="relative aspect-[3/2] border-b border-dg-border bg-dg-elevated">
          <Sketch name={sketch} label={title} className="absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]" />
        </div>
      )}
      <div className="p-4">
        <p className="font-mono text-[11px] text-dg-sky-600 mb-1">{variant?.label ?? demo.label}</p>
        <h3 className="text-base font-bold mb-1.5 group-hover:text-dg-steel-600 transition-colors duration-200">
          {title}
        </h3>
        <p className="text-sm text-dg-muted leading-relaxed">{summary ?? demo.description}</p>
      </div>
    </Link>
  );
}
