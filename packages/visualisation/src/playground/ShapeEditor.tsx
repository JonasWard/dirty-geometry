'use client';

/**
 * A stored vec2 value edited field by field: the fields come from the class's JSON type in the schema, so every value
 * class has an editor. The raw JSON stays one click away.
 */
import { useState } from 'react';
import type { Input } from '@dirty-geometry/vec2-recording/definition';
import {
  isKind,
  isOptional,
  NUMBER_TYPES,
  resolve,
  slotType,
  types,
  type Slot,
  type Type,
} from '@dirty-geometry/vec2-recording/schema/schema';
import { DEFAULT_NUMBER, DEFAULT_VALUES } from './defaults';
import { move } from './model/ops';
import {
  inputClass,
  JsonValueEditor,
  NumberInput,
  SliderInput,
  Vec2Editor,
  type Json,
  type SliderRange,
} from './widgets';

const small = 'px-0.5 text-[10px] text-dg-subtle hover:text-dg-steel-600 disabled:invisible coarse:px-2';
const add =
  'rounded border border-dashed border-dg-border px-1 text-[10px] text-dg-subtle hover:border-dg-steel-600 coarse:px-2 coarse:py-1';
/** The tag of a class's JSON type (`Circle2Json` → `Circle2`). */
const tagOf = (type: Type) => (typeof type === 'string' && /Json$/.test(type) ? type.slice(0, -4) : undefined);

/** A starting value for a JSON type. */
export function startOf(type: Type): unknown {
  const tag = tagOf(type);
  if (tag && tag in DEFAULT_VALUES) return DEFAULT_VALUES[tag];
  if (typeof type === 'string' && NUMBER_TYPES.includes(type)) return DEFAULT_NUMBER[type] ?? 0;
  const t = resolve(type);
  if (t === 'boolean') return false;
  if (t === 'string') return '';
  if (Array.isArray(t)) return [];
  if (typeof t === 'string') return 0;
  if (isKind(t, 'enum')) return (t as { enum: unknown[] }).enum[0];
  if (isKind(t, 'tuple')) return (t as { tuple: Type[] }).tuple.map(startOf);
  return Object.fromEntries(
    Object.entries(t as Record<string, Slot>)
      .filter(([, slot]) => !isOptional(slot))
      .map(([key, slot]) => [key, startOf(slotType(slot))]),
  );
}

/** Whether every part of a JSON type has an editor here (else the value is edited as JSON). */
export function hasFields(type: Type): boolean {
  const t = resolve(type);
  if (typeof t === 'string') return t === 'boolean' || t === 'string' || NUMBER_TYPES.includes(t);
  if (Array.isArray(t)) return hasFields(t[0]!);
  if (isKind(t, 'enum')) return true;
  if (isKind(t, 'tuple')) return (t as { tuple: Type[] }).tuple.every(hasFields);
  if (isKind(t, 'or') || isKind(t, 'record')) return false;
  return Object.values(t as Record<string, Slot>).every((slot) => hasFields(slotType(slot)));
}
/** The JSON type of a stored value, when it can be edited by its fields. */
export function fieldsType(value: Json): string | undefined {
  const name = `${value.type}Json`;
  return name in types && hasFields(name) ? name : undefined;
}

type Field = { type: Type; value: any; label: string; onChange: (value: unknown) => void };

function Fields({ type, value, label, onChange }: Field) {
  const t = resolve(type);
  if (typeof t === 'string') {
    if (t === 'boolean')
      return <input type='checkbox' aria-label={label} checked={value} onChange={(e) => onChange(e.target.checked)} />;
    if (t === 'string')
      return (
        <input aria-label={label} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
      );
    return <NumberInput narrow label={label} value={value} onChange={onChange} />;
  }
  if (Array.isArray(t)) return <ListFields type={t[0]!} value={value} label={label} onChange={onChange} />;
  if (isKind(t, 'enum')) {
    const options = (t as { enum: unknown[] }).enum;
    return (
      <select
        aria-label={label}
        className={`${inputClass} py-px`}
        value={options.indexOf(value)}
        onChange={(e) => onChange(options[Number(e.target.value)])}
      >
        {options.map((option, i) => (
          <option key={i} value={i}>
            {String(option)}
          </option>
        ))}
      </select>
    );
  }
  if (isKind(t, 'tuple'))
    return (
      <span className='inline-flex flex-wrap items-center gap-0.5'>
        {(t as { tuple: Type[] }).tuple.map((item, i) => (
          <Fields
            key={i}
            type={item}
            value={value[i]}
            label={`${label} ${i}`}
            onChange={(next) => onChange((value as unknown[]).map((v, j) => (j === i ? next : v)))}
          />
        ))}
      </span>
    );
  const fields = Object.entries(t as Record<string, Slot>);
  // Fields that hold more fields go on lines of their own; numbers and choices stay in one.
  const nested = fields.some(([, slot]) => typeof resolve(slotType(slot)) === 'object' && tagOf(slotType(slot)));
  const without = (key: string) => {
    // An unbounded end is written as null; other fields that may be missing are left out.
    if (value.type === 'Interval2') return { ...value, [key]: null };
    const { [key]: _, ...rest } = value;
    return rest;
  };
  return (
    <span className={nested ? 'flex flex-col gap-0.5' : 'inline-flex flex-wrap items-center gap-1'}>
      {fields.map(([key, slot]) => {
        const set = (next: unknown) => onChange({ ...value, [key]: next });
        if (value[key] === undefined || value[key] === null)
          return (
            <button
              key={key}
              type='button'
              aria-label={`set ${label} ${key}`}
              className={`${add} self-start`}
              onClick={() => set(startOf(slotType(slot)))}
            >
              + {key}
            </button>
          );
        return (
          <span key={key} className='inline-flex items-start gap-1'>
            <span className='text-[10px] text-dg-subtle'>{key}</span>
            <Fields type={slotType(slot)} value={value[key]} label={`${label} ${key}`} onChange={set} />
            {isOptional(slot) && (
              <button
                type='button'
                aria-label={`clear ${label} ${key}`}
                className={small}
                onClick={() => onChange(without(key))}
              >
                ×
              </button>
            )}
          </span>
        );
      })}
    </span>
  );
}

function ListFields({ type, value, label, onChange }: Field) {
  const list = value as unknown[];
  return (
    <span className='flex max-h-48 flex-col gap-0.5 overflow-y-auto'>
      {list.map((item, i) => (
        <span key={i} className='inline-flex items-center gap-0.5'>
          <Fields
            type={type}
            value={item}
            label={`${label} ${i}`}
            onChange={(next) => onChange(list.map((v, j) => (j === i ? next : v)))}
          />
          {([-1, 1] as const).map((by) => (
            <button
              key={by}
              type='button'
              aria-label={`move ${label} ${i} ${by < 0 ? 'up' : 'down'}`}
              disabled={by < 0 ? i === 0 : i === list.length - 1}
              className={small}
              onClick={() => onChange(move(list, i, i + by))}
            >
              {by < 0 ? '↑' : '↓'}
            </button>
          ))}
          <button
            type='button'
            aria-label={`remove ${label} ${i}`}
            className={small}
            onClick={() => onChange(list.filter((_, j) => j !== i))}
          >
            ×
          </button>
        </span>
      ))}
      <button
        type='button'
        aria-label={`add to ${label}`}
        className={`${add} self-start`}
        onClick={() => onChange([...list, list.at(-1) ?? startOf(type)])}
      >
        +
      </button>
    </span>
  );
}

/** A stored value by its fields, or as JSON (always, when it has a part no field can edit). */
export function ShapeEditor({
  value,
  label,
  onChange,
}: {
  value: Json;
  label: string;
  onChange: (json: Json) => void;
}) {
  const type = fieldsType(value);
  const [raw, setRaw] = useState(false);
  return (
    <span className='inline-flex max-w-full items-start gap-1'>
      {type && !raw ? (
        <Fields type={type} value={value} label={label} onChange={(next) => onChange(next as Json)} />
      ) : (
        <JsonValueEditor value={value} onChange={onChange} label={label} />
      )}
      {type && (
        <button
          type='button'
          aria-label={raw ? `edit ${label} by its fields` : `edit ${label} as JSON`}
          title={raw ? 'edit its fields' : 'edit as JSON'}
          aria-pressed={raw}
          className={small}
          onClick={() => setRaw((on) => !on)}
        >
          {'{}'}
        </button>
      )}
    </span>
  );
}

/** A stored vec2 value (codec JSON): a point as two numbers (two sliders over `range`), anything else by its fields. */
export function ValueEditor({
  value,
  onChange,
  label,
  range,
}: {
  value: Json;
  onChange: (json: Json) => void;
  label: string;
  range?: SliderRange;
}) {
  return value.type === 'Vec2' ? (
    <Vec2Editor value={value} onChange={onChange} label={label} range={range} />
  ) : (
    <ShapeEditor value={value} onChange={onChange} label={label} />
  );
}

/**
 * The value of an input, edited by its kind: a number, a checkbox, text, or a stored vec2 value. With `range`, a
 * number (and a point's coordinates) whose type has a range gets a slider, with its exact value in a box beside it.
 */
export function InputValueEditor({
  input,
  onChange,
  range,
}: {
  input: Input;
  onChange: (value: Input['value']) => void;
  range?: (type: string) => SliderRange | undefined;
}) {
  const { value } = input;
  const label = `${input.name} value`;
  const slider = typeof value === 'number' ? range?.(input.type) : undefined;
  return typeof value === 'number' ? (
    slider ? (
      <SliderInput label={label} value={value} range={slider} onChange={onChange} />
    ) : (
      <NumberInput label={label} value={value} onChange={onChange} />
    )
  ) : typeof value === 'boolean' ? (
    <input aria-label={label} type='checkbox' checked={value} onChange={(e) => onChange(e.target.checked)} />
  ) : typeof value === 'string' ? (
    <input aria-label={label} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />
  ) : value && typeof value === 'object' && 'value' in value ? (
    <ValueEditor
      label={label}
      value={value.value as Record<string, unknown>}
      range={range?.('Coordinate')}
      onChange={(json) => onChange({ value: json })}
    />
  ) : null;
}
