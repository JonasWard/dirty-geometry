import type { Locale } from "@/config";
import { getTranslations } from "@/utilities/l10n";

/** The reasoning behind the project, as a few numbered points. */
export default function Why({ locale }: { locale: Locale }) {
  const t = getTranslations(locale).home.why;
  return (
    <section id="why" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
      <div className="max-w-[1400px] mx-auto">
        <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">03</p>
        <h2 className="font-bold leading-tight mb-10" style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}>
          {t.heading}
        </h2>
        <ol className="grid gap-x-12 gap-y-10 md:grid-cols-2">
          {t.points.map((point, i) => (
            <li key={point.title} className="border-t-2 border-dg-navy-900 pt-4">
              <span className="font-mono text-xs text-dg-sky-600">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-xl font-extrabold tracking-tight mt-1 mb-2">{point.title}</h3>
              <p className="text-dg-muted leading-relaxed">{point.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
