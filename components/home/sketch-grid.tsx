import Sketch from "@/components/sketches/sketch";
import { sketches } from "@/components/sketches";
import type { Locale } from "@/config";
import { getDemoPath, getTranslations } from "@/utilities/l10n";
import Link from "next/link";

/** The eight computed sketches, numbered from simple to complex, each linking to its demo. */
export default function SketchGrid({ locale }: { locale: Locale }) {
  const t = getTranslations(locale).home.sketches;
  return (
    <section id="sketches" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
      <div className="max-w-[1400px] mx-auto">
        <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">01</p>
        <h2 className="font-bold leading-tight mb-4" style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}>
          {t.heading}
        </h2>
        <p className="text-dg-muted leading-relaxed max-w-2xl mb-10">{t.intro}</p>
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12">
          {sketches.map((sketch, i) => {
            const item = t.items[sketch.key];
            return (
              <li key={sketch.key}>
                <Link href={getDemoPath(locale, sketch.demo.library, sketch.demo.id)} className="group block">
                  <div className="aspect-square mb-4 border border-dg-border bg-dg-elevated p-4 group-hover:border-dg-steel-600 transition-colors duration-200">
                    <Sketch marks={sketch.marks()} label={item.title} className="h-full w-full" />
                  </div>
                  <div className="flex items-baseline gap-3 mb-1">
                    <span className="font-mono text-xs text-dg-sky-600">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="text-lg font-extrabold tracking-tight group-hover:text-dg-steel-600 transition-colors duration-200">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-sm text-dg-muted leading-relaxed mb-2">{item.caption}</p>
                  <p className="font-mono text-[11px] text-dg-subtle">
                    {sketch.call} <span className="ml-1 group-hover:text-dg-steel-600">{t.demo} →</span>
                  </p>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
