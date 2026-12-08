import { basePath } from "@/config";
import type { SketchName } from "./index";

/** A computed sketch, served as a static SVG so the page and its hydration data carry only the link. */
export default function Sketch({
  name,
  className,
  label,
  eager = false,
}: {
  name: SketchName;
  className?: string;
  label: string;
  /** Load at once (above the fold) instead of lazily. */
  eager?: boolean;
}) {
  const src = `${basePath}/sketches/${name}.svg`.replace(/\/{2,}/g, "/");
  return <img src={src} alt={label} className={`object-contain select-none ${className ?? ""}`} loading={eager ? "eager" : "lazy"} decoding="async" />;
}
