import { basePath, type Locale } from "@/config";
import { getPlaygroundPath, getTranslations } from "@/utilities/l10n";
import { labExample, playgroundHash } from "@dirty-geometry/visualisation/lab-examples";

/**
 * A demo's playground example: its picture, what to change in it, and the link that opens it. Both the picture and
 * the link are made at build time from the example (`lab-examples.ts`), so neither can go stale.
 */
export default function ExampleCard({ locale, id }: { locale: Locale; id: string }) {
  const definition = labExample(id);
  if (!definition) return null;
  const t = getTranslations(locale);
  const text = (t.lab.examples as Record<string, string>)[id];
  if (!text) throw new Error(`No description for the example of ${id}: add lab.examples["${id}"] to the dictionaries`);
  const at = (path: string) => `${basePath}${path}`.replace(/\/{2,}/g, "/");
  return (
    // A plain link, not Next's: the playground reads the address as it starts, so the page has to load with it.
    <a
      href={`${at(getPlaygroundPath(locale))}${playgroundHash(definition)}`}
      className="group flex flex-col border border-dg-border bg-dg-surface transition-colors duration-200 hover:border-dg-steel-600 sm:flex-row"
    >
      <img
        src={at(`/sketches/example-${id}.svg`)}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-44 w-full shrink-0 border-b border-dg-border bg-dg-elevated object-contain p-3 select-none sm:w-64 sm:border-r sm:border-b-0"
      />
      <span className="flex min-w-0 flex-col items-start justify-center gap-2 p-4 sm:px-6">
        <span className="text-base font-bold transition-colors duration-200 group-hover:text-dg-steel-600">
          {t.lab.tryExample}
        </span>
        <span className="max-w-2xl text-sm leading-relaxed text-dg-muted">{text}</span>
        <span className="text-xs font-bold tracking-[0.2em] text-dg-steel-600 uppercase">{t.lab.openPlayground} →</span>
      </span>
    </a>
  );
}
