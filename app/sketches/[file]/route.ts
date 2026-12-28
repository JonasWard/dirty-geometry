import { sketchFns, type SketchName } from "@/components/sketches";
import { definitionSketch } from "@/components/sketches/definition";
import { toSvg } from "@/components/sketches/svg";
import { labExample, labExampleIds } from "@dirty-geometry/visualisation/lab-examples";

/**
 * Every sketch as a static `/sketches/<name>.svg`, computed by the libraries at build time; `example-<demo>` is that
 * demo's playground example.
 */
export const dynamic = "force-static";
export const dynamicParams = false;

const EXAMPLE = "example-";

export const generateStaticParams = () =>
  [...Object.keys(sketchFns), ...labExampleIds.map((id) => EXAMPLE + id)].map((name) => ({ file: `${name}.svg` }));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = (await params).file.replace(/\.svg$/, "");
  const marks = name.startsWith(EXAMPLE)
    ? definitionSketch(labExample(name.slice(EXAMPLE.length))!)
    : sketchFns[name as SketchName]();
  return new Response(toSvg(marks), {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}
