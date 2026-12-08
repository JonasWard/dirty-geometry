import { definitionChips, graphDemos, overviewSteps } from "@/components/sketches";
import Sketch from "@/components/sketches/sketch";
import type { Locale } from "@/config";
import { getDemoPath, getTranslations } from "@/utilities/l10n";
import Link from "next/link";

type Chip = { name: string; demo?: { library: string; id: string } };

function Chips({ locale, chips }: { locale: Locale; chips: readonly Chip[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <li key={chip.name}>
          {chip.demo ? (
            <Link
              href={getDemoPath(locale, chip.demo.library, chip.demo.id)}
              className="inline-block border border-dg-borderStrong bg-dg-elevated px-2 py-0.5 font-mono text-[11px] text-dg-steel-700 hover:border-dg-steel-600 hover:text-dg-steel-600 transition-colors duration-200"
            >
              {chip.name}
            </Link>
          ) : (
            <span className="inline-block border border-dg-border px-2 py-0.5 font-mono text-[11px] text-dg-subtle">{chip.name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** vec2 in six steps, from a single vector to the operations, each with a computed sketch and its types. */
export default function Overview({ locale }: { locale: Locale }) {
  const t = getTranslations(locale).home.overview;
  return (
    <section id="overview" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
      <div className="max-w-[1400px] mx-auto">
        <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">02</p>
        <h2 className="font-bold leading-tight mb-4" style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}>
          {t.heading}
        </h2>
        <p className="text-dg-muted leading-relaxed max-w-2xl mb-10">{t.intro}</p>
        <ol className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {overviewSteps.map((step, i) => {
            const text = t.steps[i]!;
            return (
              <li key={text.title} className="relative flex flex-col">
                <div className="flex items-baseline gap-2 mb-3 border-b-2 border-dg-navy-900 pb-2">
                  <span className="font-mono text-xs text-dg-sky-600">{i + 1}</span>
                  <h3 className="text-base font-extrabold tracking-tight">{text.title}</h3>
                  {i < overviewSteps.length - 1 && (
                    <span aria-hidden="true" className="ml-auto text-dg-steel-600">
                      →
                    </span>
                  )}
                </div>
                <div className="relative aspect-[4/3] mb-3 bg-dg-elevated border border-dg-border">
                  <Sketch marks={step.marks()} label={text.title} className="absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]" />
                </div>
                <p className="text-sm text-dg-muted leading-relaxed mb-3">{text.body}</p>
                <div className="mt-auto">
                  <Chips locale={locale} chips={step.chips} />
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-10 grid gap-4 border-t border-dg-border pt-6 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-sm text-dg-muted">{t.definitions}</p>
            <Chips locale={locale} chips={definitionChips} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-dg-muted">{t.graph}</p>
            <Chips locale={locale} chips={graphDemos} />
          </div>
        </div>
      </div>
    </section>
  );
}
