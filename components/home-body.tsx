import Overview from '@/components/home/overview';
import SketchGrid from '@/components/home/sketch-grid';
import Why from '@/components/home/why';
import SiteHeader from '@/components/site-header';
import { hero } from '@/components/sketches/compute';
import Sketch from '@/components/sketches/sketch';
import { Page } from '@/config';
import { getDemoPath, getLocale, getPath, getPlaygroundPath, getTranslations } from '@/utilities/l10n';
import { demoLibraries, demoLibraryInfo, demosFor } from '@dirty-geometry/visualisation/meta';
import Link from 'next/link';

const primaryButton =
  'inline-flex items-center gap-3 border-2 border-dg-navy-900 bg-dg-navy-900 px-8 py-4 text-xs font-bold tracking-[0.25em] uppercase text-dg-sky-200 hover:bg-transparent hover:text-dg-navy-900 transition-all duration-300';
const secondaryButton =
  'inline-flex items-center gap-3 border-2 border-dg-navy-900 px-8 py-4 text-xs font-bold tracking-[0.25em] uppercase hover:bg-dg-navy-900 hover:text-dg-sky-200 transition-all duration-300';

/** Three axes from one origin: the thumbnail of the frame entry. */
function FrameGlyph() {
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" aria-hidden="true" fill="none" strokeWidth="3" strokeLinecap="round">
      <path d="M22 42 L22 8" stroke="#4a9ec4" />
      <path d="M22 42 L58 42" stroke="#2d5580" />
      <path d="M22 42 L6 58" stroke="#050c18" />
      <circle cx="22" cy="42" r="4" fill="#050c18" stroke="none" />
    </svg>
  );
}

export default function HomeBody({ locale, page = 'home' }: { locale?: string; page?: Page }) {
  const activeLocale = getLocale(locale);
  const t = getTranslations(activeLocale);

  return (
    <div className="min-h-screen bg-dg-canvas text-dg-ink">
      <SiteHeader locale={activeLocale} page={page} />

      <section className="relative px-4 md:px-8 py-14 md:py-20 overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage: [
              'linear-gradient(rgba(5, 12, 24, 0.06) 1px, transparent 1px)',
              'linear-gradient(90deg, rgba(5, 12, 24, 0.06) 1px, transparent 1px)'
            ].join(', '),
            backgroundSize: '60px 60px',
            maskImage: 'linear-gradient(to bottom, black 60%, transparent)'
          }}
        />

        <div className="max-w-[1400px] mx-auto w-full relative z-10 grid items-center gap-10 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">{t.home.hero.eyebrow}</p>
            <h1
              className="font-extrabold leading-[0.88] tracking-tight mb-6"
              style={{ fontSize: 'clamp(2.75rem, 7vw, 7rem)' }}
            >
              {t.home.hero.heading}
            </h1>
            <p className="font-light text-dg-muted mb-6" style={{ fontSize: 'clamp(1.25rem, 2.5vw, 2.25rem)' }}>
              {t.home.hero.tagline}
            </p>
            <p className="text-lg text-dg-ink/80 leading-relaxed max-w-xl mb-8">{t.home.hero.lede}</p>
            <div className="flex flex-wrap gap-4 mb-8">
              <Link href={getPath(activeLocale, 'lab')} className={primaryButton}>
                {t.lab.homeCta} <span aria-hidden="true">→</span>
              </Link>
              <Link href={getPlaygroundPath(activeLocale)} className={secondaryButton}>
                {t.lab.openPlayground} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <p className="font-mono text-xs tracking-widest text-dg-subtle">
              {demoLibraries.map((library) => `${demoLibraryInfo[library].label} · ${demosFor(library).length} ${t.lab.demos}`).join('   /   ')}
            </p>
          </div>
          <Sketch marks={hero()} label={t.home.hero.heading} className="w-full max-w-[420px] md:w-[min(38vw,520px)] md:max-w-none aspect-square" />
        </div>
      </section>

      <SketchGrid locale={activeLocale} />
      <Overview locale={activeLocale} />
      <Why locale={activeLocale} />

      <section id="lab" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
            <div>
              <p className="text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600">{t.lab.homeSection}</p>
              <h2 className="font-bold leading-tight max-w-2xl" style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}>
                {t.lab.homeHeading}
              </h2>
            </div>
            <Link href={getPath(activeLocale, 'lab')} className={secondaryButton}>
              {t.lab.homeCta} <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="grid md:grid-cols-2 gap-8 lg:gap-12">
            {demoLibraries.map((library) => {
              const demos = demosFor(library);
              return (
                <article key={library} className="border border-dg-border p-6 flex flex-col">
                  <Link href={getPath(activeLocale, library)} className="group">
                    <h3 className="text-3xl font-extrabold tracking-tight mb-2 group-hover:text-dg-steel-600 transition-colors duration-200">
                      {demoLibraryInfo[library].label}
                    </h3>
                    <p className="text-sm text-dg-muted leading-relaxed mb-6">{t.lab.libraries[library]}</p>
                  </Link>
                  {library === 'vec2' && (
                    <Link
                      href={getPlaygroundPath(activeLocale)}
                      className="mb-4 inline-flex w-fit items-center gap-2 border-2 border-dg-navy-900 px-4 py-2 text-xs font-bold tracking-[0.2em] uppercase hover:bg-dg-navy-900 hover:text-dg-sky-200 transition-all duration-300"
                    >
                      {t.lab.openPlayground} <span aria-hidden="true">→</span>
                    </Link>
                  )}
                  <ul className="flex flex-wrap gap-2 mb-6">
                    {demos.map((demo) => (
                      <li key={demo.id}>
                        <Link
                          href={getDemoPath(activeLocale, library, demo.id)}
                          className="inline-block border border-dg-border px-3 py-1.5 text-xs tracking-widest uppercase font-medium text-dg-subtle hover:border-dg-steel-600 hover:text-dg-steel-600 transition-colors duration-200"
                        >
                          {demo.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={getPath(activeLocale, library)}
                    className="mt-auto text-xs font-bold tracking-[0.25em] uppercase text-dg-subtle hover:text-dg-steel-600 transition-colors duration-200"
                  >
                    {t.lab.openLibrary} ({demos.length} {t.lab.demos}) →
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="entries" className="border-t border-dg-border px-4 md:px-8 py-12 md:py-16">
        <div className="max-w-[1400px] mx-auto">
          <p className="text-xs font-bold tracking-[0.45em] uppercase mb-8 text-dg-sky-600">{t.home.entries.heading}</p>
          <Link
            href={getPath(activeLocale, 'frame')}
            className="group flex items-center gap-6 border border-dg-border p-6 hover:border-dg-steel-600 transition-colors duration-200"
          >
            <FrameGlyph />
            <div className="flex-1">
              <h3 className="text-2xl font-extrabold tracking-tight mb-1 group-hover:text-dg-steel-600 transition-colors duration-200">
                {t.home.entries.frame.title}
              </h3>
              <p className="text-sm text-dg-muted leading-relaxed">{t.home.entries.frame.desc}</p>
            </div>
            <span className="hidden sm:inline text-xs font-bold tracking-[0.25em] uppercase text-dg-subtle group-hover:text-dg-steel-600 transition-colors duration-200">
              {t.home.entries.read} →
            </span>
          </Link>
        </div>
      </section>

      <section className="border-t border-dg-navy-800 bg-dg-navy-900 text-dg-sky-200 px-4 md:px-8 py-12 md:py-16">
        <div className="max-w-[1400px] mx-auto">
          <h2 className="font-bold leading-tight mb-6 max-w-2xl" style={{ fontSize: 'clamp(1.75rem, 4vw, 3rem)' }}>
            {t.home.contact.heading}
          </h2>
          <a
            href="mailto:jonas@jonasward.ch"
            className="inline-flex items-center gap-3 border-2 border-dg-sky-200 px-8 py-4 text-xs font-bold tracking-[0.25em] uppercase hover:bg-dg-sky-200 hover:text-dg-navy-900 transition-all duration-300"
          >
            {t.home.contact.cta} <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <footer className="bg-dg-navy-950 border-t border-dg-navy-800 px-4 md:px-8 py-5 text-dg-sky-400/65 text-xs">
        <div className="max-w-[1400px] mx-auto w-full flex justify-between items-center">
          <span>© {new Date().getFullYear()} dirty-geometry</span>
          <span>jonasward.ch/dirty-geometry</span>
        </div>
      </footer>
    </div>
  );
}
