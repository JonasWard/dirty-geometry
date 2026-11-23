import { graphDemos, layers } from "@/components/sketches";
import type { Locale } from "@/config";
import { getDemoPath, getTranslations } from "@/utilities/l10n";
import Link from "next/link";

type Chip = { name: string; demo?: { library: string; id: string } };

function Chips({ locale, chips }: { locale: Locale; chips: readonly Chip[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li key={chip.name}>
          {chip.demo ? (
            <Link
              href={getDemoPath(locale, chip.demo.library, chip.demo.id)}
              className="inline-block border border-dg-borderStrong bg-dg-elevated px-2.5 py-1 font-mono text-xs text-dg-steel-700 hover:border-dg-steel-600 hover:text-dg-steel-600 transition-colors duration-200"
            >
              {chip.name}
            </Link>
          ) : (
            <span className="inline-block border border-dg-border px-2.5 py-1 font-mono text-xs text-dg-subtle">{chip.name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The library's layers as a stack, top layer first, with the graph library beside it. */
export default function Overview({ locale }: { locale: Locale }) {
  const t = getTranslations(locale).home.overview;
  const stack = t.layers.map((layer, i) => ({ ...layer, level: i, chips: layers[i] ?? [] })).reverse();
  return (
    <section id="overview" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
      <div className="max-w-[1400px] mx-auto">
        <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">02</p>
        <h2 className="font-bold leading-tight mb-4" style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}>
          {t.heading}
        </h2>
        <p className="text-dg-muted leading-relaxed max-w-2xl mb-10">{t.intro}</p>
        <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
          <ol className="flex flex-col">
            {stack.map((layer, i) => (
              <li
                key={layer.level}
                className="relative grid gap-4 border border-dg-border p-5 md:grid-cols-[3rem_1fr_minmax(0,1.1fr)] md:items-start -mt-px"
                style={{ backgroundColor: `rgba(126, 200, 232, ${0.06 + 0.07 * layer.level})` }}
              >
                <span className="font-mono text-2xl font-bold text-dg-steel-600">{layer.level}</span>
                <div>
                  <h3 className="text-base font-extrabold tracking-tight mb-1">{layer.title}</h3>
                  <p className="text-sm text-dg-muted leading-relaxed">{layer.body}</p>
                </div>
                <Chips locale={locale} chips={layer.chips} />
                {i < stack.length - 1 && (
                  <span aria-hidden="true" className="absolute left-8 -bottom-3 z-10 text-dg-steel-600 text-sm leading-none">
                    ↑
                  </span>
                )}
              </li>
            ))}
          </ol>
          <aside className="border border-dashed border-dg-borderStrong p-5 self-start">
            <h3 className="font-mono text-sm font-bold mb-2">graph</h3>
            <p className="text-sm text-dg-muted leading-relaxed mb-4">{t.graph}</p>
            <Chips locale={locale} chips={graphDemos} />
          </aside>
        </div>
      </div>
    </section>
  );
}
