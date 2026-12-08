import DemoCard from "@/components/lab/demo-card";
import { demoVariants, vec2DemoGroups } from "@/components/sketches";
import type { Locale } from "@/config";
import { getDemoPath, getTranslations } from "@/utilities/l10n";
import { demosFor, type DemoLibrary, type DemoMeta } from "@dirty-geometry/visualisation/meta";

const grid = "grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4";

/** Column span of a group, and the columns inside it, so small groups share a row and every card keeps one width. */
const spans = [
  { outer: "", inner: "grid gap-4" },
  { outer: "sm:col-span-2", inner: "grid gap-4 sm:grid-cols-2" },
  { outer: "sm:col-span-2 lg:col-span-3", inner: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" },
  { outer: "sm:col-span-2 lg:col-span-3 xl:col-span-4", inner: grid },
] as const;

/**
 * A library's demo cards. vec2's are grouped under the landing page's overview steps, in the same order; a demo
 * missing from the groups is listed after them, so a new demo never disappears.
 */
export default function DemoGroups({ locale, library }: { locale: Locale; library: DemoLibrary }) {
  const t = getTranslations(locale);
  const demos = demosFor(library);
  const summaries = t.lab.summaries as Record<string, string>;
  /** `key` is a demo id, or `id:variant` for one of several cards of the same demo. */
  const card = (demo: DemoMeta, key = demo.id) => (
    <DemoCard
      key={key}
      demo={demo}
      href={getDemoPath(locale, library, demo.id)}
      summary={summaries[key]}
      variant={demoVariants[key]}
    />
  );
  if (library !== "vec2") return <div className={grid}>{demos.map((demo) => card(demo))}</div>;

  const byId = new Map(demos.map((demo) => [demo.id, demo]));
  const baseId = (key: string) => key.split(":")[0]!;
  const grouped = new Set(vec2DemoGroups.flatMap((group) => group.ids.map(baseId)));
  const rest = demos.filter((demo) => !grouped.has(demo.id));
  return (
    <div className="grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {vec2DemoGroups.map(({ step, ids }) => {
        const members = ids.flatMap((key) => {
          const demo = byId.get(baseId(key));
          return demo ? [{ demo, key }] : [];
        });
        if (members.length === 0) return null;
        const heading = step === "definitions" ? t.lab.groups.definitions : t.home.overview.steps[step]!.title;
        return (
          <section key={String(step)} className={`space-y-3 ${spans[Math.min(members.length, 4) - 1]!.outer}`}>
            <h3 className="flex items-baseline gap-2 border-b-2 border-dg-navy-900 pb-1.5">
              {step !== "definitions" && (
                <span className="font-mono text-xs text-dg-sky-600">
                  {t.lab.groups.step} {step + 1}
                </span>
              )}
              <span className="text-base font-extrabold tracking-tight">{heading}</span>
            </h3>
            <div className={spans[Math.min(members.length, 4) - 1]!.inner}>{members.map(({ demo, key }) => card(demo, key))}</div>
          </section>
        );
      })}
      {rest.length > 0 && <div className={`${spans[3].outer} ${grid}`}>{rest.map((demo) => card(demo))}</div>}
    </div>
  );
}
