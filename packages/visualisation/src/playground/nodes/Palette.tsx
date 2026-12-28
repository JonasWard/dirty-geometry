'use client';

/**
 * Grasshopper's canvas search: double-click the canvas, type, pick. Offers the definition's clusters, every vec2
 * operation, the shared forms (math, logic, lists, random), values and inputs. A pick adds a node where the canvas
 * was clicked.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ARC_OPS,
  ARITHMETIC_BINARY_OPS,
  ARITHMETIC_UNARY_OPS,
  CONSTANT_NAMES,
  LOG_OPS,
  TRIG_OPS,
} from '@dirty-geometry/fn/math';
import type { Definition, Expr } from '@dirty-geometry/vec2-recording/definition';
import { isOptional, isRest, operations, slotType, type Type } from '@dirty-geometry/vec2-recording/schema/schema';
import { inputTypes, roleOf } from '@dirty-geometry/vec2-recording/schema/typing';
import { defaultLiteral, startArgs } from '../defaults';
import { CALLBACK_OPS, type CallbackOp } from '../model/graph-edits';
import { formChoices, methodsOf, partLabel, partsOf, type Part } from '../model/ops';
import { operationLabel } from '../operations';
import { useFavourites } from '../store';

export type PaletteEntry =
  | { group: string; label: string; search: string; expr: Expr }
  | { group: string; label: string; search: string; input: string }
  /** A list form that calls a cluster: picking it also makes a cluster to call when none fits. */
  | { group: string; label: string; search: string; callback: CallbackOp }
  /** Reads from the node the search was opened for: a field or an item, or a method call. */
  | { group: string; label: string; search: string; read: Part | { op: string } };

/** The input types listed first. */
const COMMON_INPUTS = ['Coordinate', 'Length', 'Index', 'Integer', 'Radians', 'Parameter', 'boolean', 'Vec2'];

/**
 * An operation as a new node: one that makes something starts with arguments that work, so it is drawn at once; a method
 * waits for the value it is called on, with only its numbers set.
 */
export function freshOp(id: string): Expr {
  const op = operations.find((o) => o.id === id)!;
  const args: Record<string, Expr> = op.static || op.member === 'new' ? startArgs(op) : {};
  for (const [name, slot] of op.params) {
    if (name in args || isOptional(slot) || isRest(slot)) continue;
    if (roleOf(slotType(slot))) args[name] = defaultLiteral(slotType(slot)) ?? 0;
  }
  return Object.keys(args).length ? { op: id, args } : { op: id };
}

export function paletteEntries(definition: Definition, favourites: readonly string[]): PaletteEntry[] {
  const fns = definition.functions;
  const entries: PaletteEntry[] = [];
  for (const fn of fns)
    entries.push({ group: 'Clusters', label: fn.name, search: `${fn.name} cluster function`, expr: { call: fn.name } });
  const ops = [...operations].sort(
    (a, b) => Number(favourites.includes(b.id)) - Number(favourites.includes(a.id)) || a.id.localeCompare(b.id),
  );
  for (const op of ops) {
    const { head, owner } = operationLabel(op.id);
    entries.push({
      group: 'Operations',
      label: owner ? `${owner} ${head}` : head,
      search: `${op.id} ${head}`,
      expr: freshOp(op.id),
    });
  }
  for (const op of ARITHMETIC_BINARY_OPS)
    entries.push({ group: 'Math', label: `x ${op} y`, search: `math ${op}`, expr: { math: op, args: [0, 1] } });
  for (const op of [...ARITHMETIC_UNARY_OPS, ...TRIG_OPS, ...ARC_OPS, ...LOG_OPS])
    entries.push({ group: 'Math', label: `${op}(x)`, search: `math ${op}`, expr: { math: op, args: [0] } });
  entries.push({
    group: 'Math',
    label: 'atan2(y, x)',
    search: 'math atan2 angle',
    expr: { math: 'atan2', args: [0, 1] },
  });
  const callbackWords: Record<CallbackOp, string> = {
    generate: 'generator range sequence repeat count',
    map: 'each transform',
    filter: 'keep where select',
    sort: 'order by',
  };
  for (const op of CALLBACK_OPS)
    entries.push({
      group: 'Lists',
      label: op === 'generate' ? 'generate(index, previous, count)' : `${op}(item, index)`,
      search: `list ${op} ${callbackWords[op]} cluster`,
      callback: op,
    });
  // The callback forms are listed above, whether or not a cluster exists yet.
  for (const choice of formChoices(undefined, 'unknown', fns).filter(
    (c) => !(c.expr && typeof c.expr === 'object' && 'fn' in c.expr),
  ))
    entries.push({
      group: choice.tab === 'logic' ? 'Logic' : choice.tab === 'list' ? 'Lists' : 'Random',
      label: choice.label,
      search: `${choice.tab} ${choice.label}`,
      expr: choice.expr,
    });
  entries.push({ group: 'Values', label: 'number', search: 'value number panel', expr: 0 });
  for (const name of CONSTANT_NAMES)
    entries.push({
      group: 'Values',
      label: { pi: 'π (pi)', tau: 'τ (tau, a full turn)', e: 'e (constant)' }[name],
      search: `value constant ${name}${name === 'tau' ? ' turn 2pi' : ''}`,
      expr: { number: name },
    });
  entries.push({ group: 'Values', label: 'true / false', search: 'value boolean toggle', expr: false });
  entries.push({ group: 'Values', label: 'text', search: 'value text string', expr: '' });
  entries.push({ group: 'Values', label: '[ list ]', search: 'value list', expr: [] });
  for (const type of [...COMMON_INPUTS, ...inputTypes().filter((t) => !COMMON_INPUTS.includes(t))])
    entries.push({ group: 'Inputs', label: `input: ${type}`, search: `input slider ${type}`, input: type });
  return entries;
}

/** What can be read off a value of `type`: its fields and items, then its methods. */
export const readEntries = (type: Type): PaletteEntry[] => [
  ...partsOf(type).map((part) => ({ group: 'Fields', label: partLabel(part), search: partLabel(part), read: part })),
  ...methodsOf(type).map((op) => ({
    group: 'Methods',
    label: operationLabel(op.id).head,
    search: op.id,
    read: { op: op.id },
  })),
];

/** The fields and items that can be read off a selected node of type `of`, listed with everything else. */
export const fieldEntries = (of: Type): PaletteEntry[] => readEntries(of).filter((e) => e.group === 'Fields');

/**
 * The entries matching every word of `query`, best first: the entry of exactly that name, making the thing named
 * (`circle` → `new Circle2`), a name that is the query, the other ways to make that thing, then a name starting with it.
 */
export function searchPalette(entries: readonly PaletteEntry[], query: string, limit = 80): PaletteEntry[] {
  // Labels are found as they are written: `input: Length`, `atan2(y, x)`.
  const words = query
    .toLowerCase()
    .split(/[\s:,()[\]]+/)
    .filter(Boolean);
  const q = words.join(' ');
  const isClass = (name?: string) => name === q || name?.replace(/\d+$/, '') === q;
  const rank = (e: PaletteEntry) => {
    // Without a call's arguments: `atan2(y, x)` is not a `y`.
    const label = e.label.toLowerCase().replace(/(\w)\(.*/, '$1');
    const names: string[] = label.match(/[\w$]+/g) ?? [];
    if (label === q) return 0;
    if (isClass(/^new (\w+)/.exec(label)?.[1])) return 1;
    if (names.includes(q)) return 2;
    if (isClass(/^(\w+)\.from/.exec(label)?.[1])) return 3;
    return names.some((n) => n.startsWith(q)) ? 4 : 5;
  };
  return entries
    .filter((e) => words.every((w) => `${e.group} ${e.search} ${e.label}`.toLowerCase().includes(w)))
    .map((e, i) => ({ e, i, r: q ? rank(e) : 0 }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ e }) => e)
    .slice(0, limit);
}

/** The groups, in the order the search lists them when nothing is typed. */
export const PALETTE_GROUPS = [
  'Fields',
  'Methods',
  'Clusters',
  'Lists',
  'Math',
  'Logic',
  'Random',
  'Values',
  'Inputs',
  'Operations',
] as const;
export type PaletteGroup = (typeof PALETTE_GROUPS)[number];
const opId = (e: PaletteEntry) =>
  'expr' in e && e.expr && typeof e.expr === 'object' && 'op' in e.expr ? e.expr.op : '';

/**
 * What the search shows: with a query, the matches (in `group` if one is picked); with none, a whole picked group, or
 * by default every small group in full and only the favourite operations (the other 490 are a tap away).
 */
export function browsePalette(
  entries: readonly PaletteEntry[],
  query: string,
  group: PaletteGroup | null,
  favourites: readonly string[],
): { entries: PaletteEntry[]; moreOperations: number } {
  const pool = group ? entries.filter((e) => e.group === group) : entries;
  if (query.trim()) return { entries: searchPalette(pool, query, group ? Infinity : 80), moreOperations: 0 };
  if (group) return { entries: [...pool], moreOperations: 0 };
  const ordered = PALETTE_GROUPS.flatMap((g) => entries.filter((e) => e.group === g));
  const shown = ordered.filter((e) => e.group !== 'Operations' || favourites.includes(opId(e)));
  return { entries: shown, moreOperations: entries.filter((e) => e.group === 'Operations').length };
}

const chip =
  'rounded-full border border-dg-border px-2 py-0.5 text-[10px] tracking-wide text-dg-subtle hover:border-dg-steel-600 coarse:px-3 coarse:py-1 coarse:text-xs';
const choice =
  'block w-full truncate rounded px-1.5 py-0.5 coarse:py-1.5 text-left font-mono text-[11px] hover:bg-dg-sky-100 focus:bg-dg-sky-100 focus:outline-none';

export function Palette({
  definition,
  from,
  selected,
  at,
  onPick,
  onClose,
}: {
  definition: Definition;
  /** Opened for a value of this type: only what can be read off it is offered. */
  from?: Type;
  /** The type of the selected node: its fields are offered first. */
  selected?: Type;
  /** Where to show it, in the canvas element's pixels. */
  at: { x: number; y: number };
  onPick: (entry: PaletteEntry) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const favourites = useFavourites();
  const all = useMemo(
    () =>
      from === undefined
        ? [...(selected === undefined ? [] : fieldEntries(selected)), ...paletteEntries(definition, favourites.ids)]
        : readEntries(from),
    [definition, favourites.ids, from, selected],
  );
  const [group, setGroup] = useState<PaletteGroup | null>(null);
  const { entries: found, moreOperations } = browsePalette(all, query, group, favourites.ids);
  const groups = [...new Set(found.map((e) => e.group))];
  const present = PALETTE_GROUPS.filter((g) => all.some((e) => e.group === g));
  // A finger browses first: on a touch screen the field does not take focus (and the keyboard stays down).
  const touch = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches, []);
  useEffect(() => {
    // Not mousedown: the canvas stops that one, to pan.
    const outside = (event: MouseEvent) => ref.current && !ref.current.contains(event.target as Node) && onClose();
    // Esc closes it wherever the focus is (on a touch screen the search field is never focused).
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      role='dialog'
      aria-label={from === undefined ? 'add a node' : 'read from this value'}
      className='absolute z-20 w-[min(18rem,calc(100%-0.5rem))] rounded-md border border-dg-border bg-white p-2 text-xs shadow-lg'
      style={{ left: at.x, top: at.y }}
    >
      <input
        autoFocus={!touch}
        aria-label='search nodes'
        placeholder='search, e.g. circle, add, map'
        className='mb-1 w-full rounded border border-dg-border px-1.5 py-0.5 font-mono text-[11px]'
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && found[0]) onPick(found[0]);
        }}
      />
      <div className='mb-1 flex flex-wrap gap-1' role='group' aria-label='node groups'>
        {present.map((g) => (
          <button
            key={g}
            type='button'
            aria-pressed={group === g}
            className={`${chip} ${group === g ? '!border-dg-navy-900 bg-dg-navy-900 !text-dg-sky-200' : ''}`}
            onClick={() => setGroup(group === g ? null : g)}
          >
            {g}
          </button>
        ))}
      </div>
      <div className='max-h-56 overflow-y-auto sm:max-h-72'>
        {groups.map((group) => (
          <div key={group}>
            <div className='mt-1 px-1 text-[10px] tracking-widest text-dg-subtle uppercase'>{group}</div>
            {found
              .filter((e) => e.group === group)
              .map((e) => (
                <button key={`${group}:${e.label}`} type='button' className={choice} onClick={() => onPick(e)}>
                  {e.label}
                </button>
              ))}
          </div>
        ))}
        {moreOperations > 0 && (
          <button type='button' className={`${choice} text-dg-steel-600`} onClick={() => setGroup('Operations')}>
            all {moreOperations} operations →
          </button>
        )}
        {!found.length && (
          <p className='px-1 text-dg-subtle'>
            {all.length ? 'Nothing matches.' : 'This value has no fields or methods.'}
          </p>
        )}
      </div>
    </div>
  );
}
