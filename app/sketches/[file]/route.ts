import { sketchFns, type SketchName } from "@/components/sketches";
import { toSvg } from "@/components/sketches/svg";

/** Every sketch as a static `/sketches/<name>.svg`, computed by the libraries at build time. */
export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () => Object.keys(sketchFns).map((name) => ({ file: `${name}.svg` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = (await params).file.replace(/\.svg$/, "") as SketchName;
  return new Response(toSvg(sketchFns[name]()), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}
