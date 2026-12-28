/** Picking presets for a definition: the cheapest ranges that keep every number literal exactly. */
import type { Definition } from '@dirty-geometry/vec2-recording/definition';
import { NUMBER_TYPES } from '@dirty-geometry/vec2-recording/schema/schema';
import {
  createDefinitionSchema,
  numberLiterals,
  resolvePreset,
  snapTo,
  type ActivePresets,
  type CustomPreset,
  type DenseDefinitionSchema,
  type NumericOptions,
} from '@dirty-geometry/vec2-recording/schema/dense/definition';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-12;
/** Whether `value` packs exactly with `preset`. */
const exact = (value: number, preset: CustomPreset) =>
  value >= preset.min - 1e-12 && value <= preset.max + 1e-12 && same(snapTo(value, preset), value);

/** The literals packing with `presets` would change, as `Type: before → after` (out of range: `→ out of range`). */
export function quantisationReport(
  definition: Definition,
  presets: ActivePresets = {},
  schema = createDefinitionSchema(),
): string[] {
  let literals: Map<string, number[]>;
  try {
    literals = numberLiterals(definition, schema);
  } catch {
    return [];
  }
  const changes: string[] = [];
  for (const [type, values] of literals) {
    const preset = resolvePreset(schema.schema.definitions ?? [], type, presets);
    for (const value of new Set(values)) {
      if (exact(value, preset)) continue;
      const inside = value >= preset.min && value <= preset.max;
      changes.push(
        `${type} ${value} → ${inside ? snapTo(value, preset) : `out of range [${preset.min}, ${preset.max}]`}`,
      );
    }
  }
  return changes;
}

/** Bits one number takes with a preset. */
export const presetBits = (preset: { min: number; max: number; precision?: number }) =>
  Math.ceil(Math.log2((preset.max - preset.min) / (preset.precision ?? 1) + 1));

/** Preset names of a number type, cheapest first. */
export function presetsByCost(schema: DenseDefinitionSchema, role: string): string[] {
  const definition = schema.schema.definitions?.find((candidate) => candidate.name === role);
  if (!definition) return [];
  return Object.entries(definition.presets)
    .sort(([, a], [, b]) => presetBits(a) - presetBits(b))
    .map(([name]) => name);
}

/**
 * For each number type, the cheapest preset that keeps all its literals exactly. Types where no range is exact
 * keep `current`; types without literals keep `current` or their default.
 */
export function choosePresets(
  definition: Definition,
  current: ActivePresets = {},
  schema: DenseDefinitionSchema = createDefinitionSchema(),
  roles: readonly string[] = NUMBER_TYPES,
): ActivePresets {
  let literals: Map<string, number[]>;
  try {
    literals = numberLiterals(definition, schema);
  } catch {
    return { ...current };
  }
  const chosen: ActivePresets = { ...current };
  const definitions = schema.schema.definitions ?? [];
  for (const role of roles) {
    const values = [...new Set(literals.get(role) ?? [])];
    if (!values.length) continue;
    const name = presetsByCost(schema, role).find((candidate) =>
      values.every((v) => exact(v, resolvePreset(definitions, role, { [role]: candidate }))),
    );
    if (name) chosen[role] = name;
  }
  return chosen;
}

export type Range = { min: number; max: number; step: number };
/**
 * A slider's range for an input whose value it changes in the definition itself. The range `rangeOf` gives follows that
 * value while ranges are chosen automatically, so it would shrink under the slider: this one is the type's own, brought
 * down to a power of ten around `value` (`0..10` for a Length of 4), and never smaller than `held`.
 */
export function sliderRange(options: NumericOptions, type: string, value: number, held?: Range): Range | undefined {
  const own = rangeOf(options, {}, type);
  if (!own || own.max <= 10) return own;
  const span = [10, 100, 1000, 10000].find((s) => s >= Math.abs(value)) ?? own.max;
  if (held && held.max >= span) return held;
  return { min: own.min < 0 ? -span : 0, max: span, step: own.step >= 1 ? 1 : span / 1000 };
}
/**
 * The range a number type is packed with under `presets` (for a slider): its active preset's bounds, stepping by
 * its precision (1 when it has none, as when packing). A type without presets (`number`) has none. An angle stays
 * within a turn either way, whatever factors its range was widened for.
 */
export function rangeOf(options: NumericOptions, presets: ActivePresets, type: string): Range | undefined {
  try {
    const preset = resolvePreset(createDefinitionSchema(options).schema.definitions ?? [], type, presets);
    const turn = type === 'Radians' && !options.custom?.Radians?.[preset.name] ? 7 : Infinity;
    return { min: Math.max(preset.min, -turn), max: Math.min(preset.max, turn), step: preset.precision ?? 1 };
  } catch {
    return undefined;
  }
}
