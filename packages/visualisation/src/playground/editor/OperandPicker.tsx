'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ARC_OPS,
  ARITHMETIC_BINARY_OPS,
  ARITHMETIC_UNARY_OPS,
  isUnary,
  CONSTANT_NAMES,
  LOG_OPS,
  TRIG_OPS,
} from '@dirty-geometry/fn/math';
import type { Expr } from '@dirty-geometry/vec2-recording/definition';
import type { ExprPath } from '@dirty-geometry/vec2-recording/expr';
import { operations, type Operation, type Type } from '@dirty-geometry/vec2-recording/schema/schema';
import { assignable, isNumeric, members, roleOf, typeName } from '@dirty-geometry/vec2-recording/schema/typing';
import { DEFAULT_VALUES, defaultLiteral, defaultObject, literalShape, NUMBER_SYMBOLS } from '../defaults';
import {
  callFunction,
  chain,
  changeOp,
  fittingParts,
  formChoices,
  methodsOf,
  partLabel,
  partsOf,
  readParts,
  unchain,
  wrapMath,
} from '../model/ops';
import { operationLabel } from '../operations';
import { useFavourites } from '../store';
import { ValueEditor } from '../ShapeEditor';
import type { Editing } from './context';

/** Number types that hold whole numbers. */
const WHOLE = new Set(['Integer', 'Index']);
type Tab = 'name' | 'value' | 'operation' | 'math' | 'logic' | 'list' | 'random';
const TABS: Record<Tab, string> = {
  name: 'Name',
  value: 'Value',
  operation: 'Operation',
  math: 'Arithmetic',
  logic: 'Logic',
  list: 'List',
  random: 'Random',
};
const MATH_LABELS: Record<string, string> = {
  '+': 'x + y',
  '-': 'x − y',
  '*': 'x × y',
  '/': 'x ÷ y',
  neg: '−x',
  atan2: 'atan2(y, x)',
};
/** The Arithmetic tab's rows: arithmetic, trigonometry, logarithms. */
const MATH_ROWS = [
  [...ARITHMETIC_BINARY_OPS, ...ARITHMETIC_UNARY_OPS],
  [...TRIG_OPS, ...ARC_OPS, 'atan2'],
  LOG_OPS,
] as const;
const tabClass = (active: boolean) =>
  `rounded px-2 py-0.5 text-[11px] ${active ? 'bg-dg-navy-900 text-dg-sky-200' : 'text-dg-subtle hover:text-dg-steel-600'}`;
const choice =
  'block w-full truncate rounded px-1.5 py-0.5 text-left font-mono text-[11px] hover:bg-dg-sky-100 focus:bg-dg-sky-100 focus:outline-none';
const action =
  'rounded border border-dg-border px-1.5 py-0.5 text-[11px] hover:border-dg-steel-600 hover:text-dg-steel-600';
/** Operations as the schema's folders: `geometry › regions › Polygon2 › fromCircle2`. */
type Folder = { folders: Map<string, Folder>; ops: Operation[]; count: number };
function treeOf(ops: Operation[]): Folder {
  const root: Folder = { folders: new Map(), ops: [], count: 0 };
  for (const op of ops) {
    let node = root;
    node.count++;
    for (const key of op.path.slice(0, -1)) {
      if (!node.folders.has(key)) node.folders.set(key, { folders: new Map(), ops: [], count: 0 });
      node = node.folders.get(key)!;
      node.count++;
    }
    node.ops.push(op);
  }
  return root;
}
function FolderView({
  folder,
  open,
  item,
}: {
  folder: Folder;
  open: boolean;
  item: (op: Operation) => React.ReactNode;
}) {
  return (
    <>
      {[...folder.folders].map(([name, sub]) => (
        <details key={name} open={open}>
          <summary className='cursor-pointer px-1 font-mono text-[11px] text-dg-subtle hover:text-dg-ink'>
            {name} <span className='text-[10px]'>{sub.count}</span>
          </summary>
          <div className='border-l border-dg-border pl-2'>
            <FolderView folder={sub} open={open} item={item} />
          </div>
        </details>
      ))}
      {folder.ops.map(item)}
    </>
  );
}
const PICKER = { width: 320, height: 400, gap: 4, margin: 8 };
/** Where the picker goes: under its token, or above it when there is more room there; always inside the window. */
function placeAt(anchor: Element): React.CSSProperties {
  const { width, height, gap, margin } = PICKER;
  const box = anchor.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - gap - margin;
  const above = box.top - gap - margin;
  const left = Math.max(margin, Math.min(box.left, document.documentElement.clientWidth - width - margin));
  return below >= Math.min(height, above)
    ? { left, top: box.bottom + gap, maxHeight: Math.max(0, below) }
    : { left, bottom: window.innerHeight - box.top + gap, maxHeight: Math.max(0, above) };
}
/** The picker's place, kept at its token while the page scrolls or the window changes size. */
function usePlace(anchor: Element): React.CSSProperties {
  const [place, setPlace] = useState(() => placeAt(anchor));
  useEffect(() => {
    const update = () => anchor.isConnected && setPlace(placeAt(anchor));
    window.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, [anchor]);
  return place;
}
/** A two-operand math expression: picking another two-operand op keeps its operands. */
const isBinaryMath = (e: Expr | undefined): e is Extract<Expr, { math: string; args: [Expr, Expr] }> =>
  !!e && typeof e === 'object' && 'math' in e && !isUnary(e.math);

/**
 * Pick what stands in a slot (a name, a literal, an operation or user function, arithmetic), or with `chain` a method
 * to call on the value there. Only what fits the slot's type is offered.
 */
export function OperandPicker({
  expr,
  slot,
  path,
  ed,
  optional,
  chain: chaining,
  unwrap,
  anchor,
  onClose,
}: {
  expr: Expr | undefined;
  slot: Type;
  path: ExprPath;
  ed: Editing;
  optional?: boolean;
  chain?: boolean;
  /** Chaining in place of a field or item read off `expr`: offer to remove it, leaving `expr`. */
  unwrap?: boolean;
  /** The token it was opened from. */
  anchor: Element;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const place = usePlace(anchor);
  const any = slot === 'unknown';
  const fits = (type: Type) => any || assignable(type, slot);
  const names = ed.scope.filter((b) => fits(b.type));
  /** What fits inside the names that do not: `result.polygons`, `sides.left.polygons`, `ring[0]`. */
  const inside = useMemo(
    () =>
      any
        ? []
        : ed.scope
            .filter((b) => !assignable(b.type, slot))
            .flatMap((b) => fittingParts(b.type, slot).map((path) => ({ name: b.name, path }))),
    [any, ed.scope, slot],
  );
  const numeric = any || members(slot).some(isNumeric);
  // A function may call itself, but a list form does not start out calling it.
  const others = useMemo(() => ed.fns.filter((fn) => fn.name !== ed.label), [ed.fns, ed.label]);
  const forms = useMemo(() => formChoices(expr, slot, others), [expr, slot, others]);
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) =>
    t === 'math' ? numeric : t === 'logic' || t === 'list' || t === 'random' ? forms.some((f) => f.tab === t) : true,
  );
  const [tab, setTab] = useState<Tab>(
    expr !== null && typeof expr === 'object' && !Array.isArray(expr) && ('op' in expr || 'call' in expr)
      ? 'operation'
      : names.length || inside.length
        ? 'name'
        : 'value',
  );
  const [query, setQuery] = useState('');
  const favourites = useFavourites();

  useEffect(() => {
    // A press on its own token is left to the token, which closes it.
    const outside = (event: MouseEvent) =>
      ref.current && !ref.current.contains(event.target as Node) && !anchor.contains(event.target as Node) && onClose();
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [onClose, anchor]);

  /** What is left when the method call, field or item here is removed. */
  const removable = unwrap ? expr : chaining ? undefined : unchain(expr);
  const put = (next: Expr | undefined) => {
    ed.set(path, next);
    onClose();
  };
  /** Operations (or, chaining, methods) matching the search: user functions, favourites, then the folders. */
  const listed = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool =
      chaining && expr !== undefined ? methodsOf(ed.typeOf(expr)) : operations.filter((op) => fits(op.returns));
    const ops = pool.filter((op) => !q || op.id.toLowerCase().includes(q));
    // What a function returns is not settled while its body is being built, so it is always offered to itself.
    const fns = chaining
      ? []
      : ed.fns.filter(
          (fn) => (!q || fn.name.includes(q)) && (fn.name === ed.label || fits(ed.typeOf({ call: fn.name }))),
        );
    const parts = chaining && expr !== undefined ? partsOf(ed.typeOf(expr)) : [];
    return { fns, ops, tree: treeOf(ops), parts: parts.filter((p) => !q || partLabel(p).toLowerCase().includes(q)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, chaining, expr, slot, ed]);
  const item = (op: Operation) => {
    const { head, owner } = operationLabel(op.id);
    const starred = favourites.ids.includes(op.id);
    const pick = () => put(chaining ? chain(expr!, op.id, ed.scope) : changeOp(expr, op.id, ed.scope, ed.typeOf));
    return (
      <div key={op.id} className='flex items-center'>
        <button
          type='button'
          aria-label={`${starred ? 'unmark' : 'mark'} ${op.id} as favourite`}
          className={`px-0.5 text-[11px] ${starred ? 'text-amber-500' : 'text-dg-border hover:text-amber-500'}`}
          onClick={() => favourites.toggle(op.id)}
        >
          ★
        </button>
        <button type='button' className={choice} onClick={pick} title={op.id}>
          {owner && !chaining && <span className='text-dg-subtle'>{owner}</span>}
          {head}
        </button>
      </div>
    );
  };

  const operationList = (
    <div>
      <input
        autoFocus
        aria-label='search operations'
        placeholder={chaining ? 'search fields and methods' : 'search, e.g. Vec2.add'}
        className='mb-1 w-full rounded border border-dg-border px-1.5 py-0.5 font-mono text-[11px]'
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {listed.fns.map((fn) => (
        <button
          key={fn.name}
          type='button'
          className={choice}
          onClick={() => put(callFunction(expr, fn, ed.scope, ed.typeOf))}
        >
          {fn.name}({fn.params.map((p) => p.name).join(', ')})
        </button>
      ))}
      {listed.parts.map((p) => (
        <button key={partLabel(p)} type='button' className={choice} onClick={() => put({ of: expr!, ...p })}>
          {partLabel(p)}
        </button>
      ))}
      {listed.ops.filter((op) => favourites.ids.includes(op.id)).map(item)}
      {chaining ? (
        listed.ops.filter((op) => !favourites.ids.includes(op.id)).map(item)
      ) : (
        <div className='mt-1 border-t border-dg-border pt-1'>
          <FolderView folder={listed.tree} open={query.trim() !== ''} item={item} />
        </div>
      )}
    </div>
  );

  // Outside the row: a row scrolls sideways, which would clip it.
  return createPortal(
    <div
      ref={ref}
      role='dialog'
      aria-label={`${chaining ? 'chain on' : 'pick'} ${ed.label} ${path.join('.') || 'expression'}`}
      className='fixed z-50 w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-md border border-dg-border bg-white p-2 text-xs text-dg-ink shadow-lg'
      style={place}
    >
      <div className='mb-1 flex items-center justify-between gap-1'>
        <span className='truncate font-mono text-[10px] text-dg-subtle'>
          {chaining ? `on ${typeName(ed.typeOf(expr!))}` : any ? 'any value' : typeName(slot)}
        </span>
        <button type='button' aria-label='close' className='px-1 text-dg-subtle hover:text-dg-ink' onClick={onClose}>
          ✕
        </button>
      </div>
      {!chaining && (
        <div className='mb-2 flex flex-wrap gap-1' role='tablist'>
          {tabs.map((t) => (
            <button
              key={t}
              type='button'
              role='tab'
              aria-selected={tab === t}
              className={tabClass(tab === t)}
              onClick={() => setTab(t)}
            >
              {TABS[t]}
            </button>
          ))}
        </div>
      )}
      <div className='max-h-72 overflow-y-auto'>
        {chaining || tab === 'operation' ? (
          operationList
        ) : tab === 'name' ? (
          <>
            {names.map((b) => (
              <button key={b.name} type='button' className={choice} onClick={() => put({ ref: b.name })}>
                {b.name} <span className='text-dg-subtle'>: {typeName(b.type)}</span>
              </button>
            ))}
            {inside.map(({ name, path }) => {
              const parts = path.map(partLabel).join('');
              return (
                <button
                  key={name + parts}
                  type='button'
                  className={choice}
                  onClick={() => put(readParts({ ref: name }, path))}
                >
                  {name}
                  <span className='text-dg-subtle'>{parts}</span>
                </button>
              );
            })}
            {!names.length && !inside.length && (
              <p className='text-dg-subtle'>Nothing defined before here has this type.</p>
            )}
          </>
        ) : tab === 'value' ? (
          <Literals expr={expr} slot={slot} put={put} set={(v) => ed.set(path, v)} />
        ) : tab === 'math' ? (
          <div className='space-y-1'>
            {MATH_ROWS.map((row, r) => (
              <div key={r} className='flex flex-wrap gap-1'>
                {row.map((op) => (
                  <button
                    key={op}
                    type='button'
                    className={action}
                    onClick={() =>
                      put(
                        isBinaryMath(expr) && !isUnary(op)
                          ? { ...expr, math: op }
                          : wrapMath(expr ?? defaultLiteral(roleOf(slot) ?? 'Coordinate') ?? 0, op),
                      )
                    }
                  >
                    {MATH_LABELS[op] ?? (isUnary(op) ? `${op}(x)` : `${op}(x, y)`)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className='flex flex-wrap gap-1'>
            {forms
              .filter((f) => f.tab === tab)
              .map((f) => (
                <button key={f.label} type='button' className={action} onClick={() => put(f.expr)}>
                  {f.label}
                </button>
              ))}
            {tab === 'list' && !others.length && (
              <p className='w-full text-dg-subtle'>Add a function to generate, map, filter or sort with it.</p>
            )}
          </div>
        )}
      </div>
      {removable !== undefined && (
        <button type='button' className={`${action} mt-2 mr-1`} onClick={() => put(removable)}>
          {unwrap || !(expr && typeof expr === 'object' && 'op' in expr)
            ? 'remove'
            : `remove ${operationLabel(expr.op).head}`}
        </button>
      )}
      {optional && expr !== undefined && !chaining && (
        <button type='button' className={`${action} mt-2`} onClick={() => put(undefined)}>
          leave out
        </button>
      )}
    </div>,
    document.body,
  );
}

/** The literal forms the slot takes, in one row; a stored value is edited in place. */
function Literals({
  expr,
  slot,
  put,
  set,
}: {
  expr: Expr | undefined;
  slot: Type;
  put: (e: Expr) => void;
  set: (e: Expr) => void;
}) {
  const any = slot === 'unknown';
  const shape = literalShape(slot);
  const stored =
    expr && typeof expr === 'object' && 'value' in expr ? (expr.value as Record<string, unknown>) : undefined;
  const when = (ok: unknown, ...pairs: [string, Expr][]) => (ok ? pairs : []);
  const options: [string, Expr][] = [
    ...when(
      any || shape.number,
      ['number', defaultLiteral(shape.number ?? 'Coordinate') ?? 0],
      ['∞', { number: 'Infinity' }],
    ),
    // Not where a whole number stands: an index is never π.
    ...(any || (shape.number && !WHOLE.has(shape.number))
      ? CONSTANT_NAMES.map((name): [string, Expr] => [NUMBER_SYMBOLS[name], { number: name }])
      : []),
    ...when(any || shape.boolean, ['true', true], ['false', false]),
    ...(shape.choices ?? []).map((c): [string, Expr] => [typeof c === 'string' ? `'${c}'` : String(c), c]),
    ...when(any || shape.string, ['text', '']),
    ...when(shape.null, ['null', null]),
    ...when(any || shape.array, ['[ list ]', []]),
    ...(shape.object ? [['{ options }', defaultObject(shape.object)] as [string, Expr]] : []),
    ...(any ? Object.keys(DEFAULT_VALUES) : (shape.values ?? [])).map((tag): [string, Expr] => [
      tag,
      { value: DEFAULT_VALUES[tag] },
    ]),
  ];
  return (
    <div className='space-y-2'>
      <div className='flex flex-wrap gap-1'>
        {options.map(([label, value]) => (
          <button key={label} type='button' className={action} onClick={() => put(value)}>
            {label}
          </button>
        ))}
      </div>
      {stored && <ValueEditor label='stored value' value={stored} onChange={(json) => set({ value: json })} />}
    </div>
  );
}
