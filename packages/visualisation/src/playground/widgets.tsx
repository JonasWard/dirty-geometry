'use client';

/** Small editors for literal values: numbers that may be typed half-way, and stored vec2 values. */
import { useEffect, useState } from 'react';
import type { Expr } from '@dirty-geometry/vec2-recording/definition';
import { parseConstant, parseNumber } from './model/number';

const inputClass =
  'rounded border border-dg-border bg-white px-1.5 py-0.5 font-mono text-xs text-dg-ink focus:border-dg-steel-600 focus:outline-none';
export const selectClass = `${inputClass} max-w-full`;
export { inputClass };

/**
 * The text of a number field: it keeps what is typed until it reads as a number or as arithmetic (so "-", "1." and
 * "2*" can be typed), and goes back to the value when the field is left. With `onExpression`, text with a constant
 * (`pi/2`) is given there instead, once it is finished: on Enter or when the field is left.
 */
export function useNumberText(
  value: number,
  onChange: (value: number) => void,
  {
    format = String,
    allowNonFinite = false,
    onExpression,
  }: { format?: (value: number) => string; allowNonFinite?: boolean; onExpression?: (e: Expr) => void } = {},
) {
  const read = (text: string) =>
    parseNumber(text) ?? (allowNonFinite && /^[+-]?Infinity$/.test(text.trim()) ? Number(text) : undefined);
  const [text, setText] = useState(format(value));
  const [prev, setPrev] = useState(value);
  if (!Object.is(prev, value)) {
    setPrev(value);
    if (read(text) !== value) setText(format(value));
  }
  const finish = () => {
    const expression = onExpression && parseConstant(text);
    setText(format(value));
    if (expression !== undefined) onExpression!(expression);
  };
  return {
    value: text,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setText(event.target.value);
      if (onExpression && parseConstant(event.target.value) !== undefined) return;
      const next = read(event.target.value);
      if (next !== undefined) onChange(next);
    },
    onBlur: finish,
    onKeyDown: (event: React.KeyboardEvent) => event.key === 'Enter' && finish(),
  };
}

/** A number input; it also takes arithmetic (`pi/2`). */
export function NumberInput({
  value,
  onChange,
  step,
  label,
  allowNonFinite = false,
  narrow = false,
  onExpression,
}: {
  value: number;
  onChange: (value: number) => void;
  step?: number;
  label: string;
  allowNonFinite?: boolean;
  /** Sized to short numbers, for inline use in expressions. */
  narrow?: boolean;
  /** Takes text with a constant in it (`pi/2`), where an expression can stand. */
  onExpression?: (e: Expr) => void;
}) {
  const field = useNumberText(value, onChange, { allowNonFinite, ...(onExpression && { onExpression }) });
  return (
    <input
      aria-label={label}
      className={`${inputClass} ${narrow ? 'w-14 py-px text-[11px]' : 'w-20'}`}
      inputMode='decimal'
      title='a number, or arithmetic such as 2*3 or pi/2'
      step={step}
      {...field}
    />
  );
}

/** A slider's bounds and step. */
export type SliderRange = { min: number; max: number; step: number };

/**
 * A slider over `range`, with a number box beside it that shows (and takes) the exact value. A value outside the
 * range keeps its exact number; the slider then rests at its end.
 */
export function SliderInput({
  value,
  onChange,
  label,
  range,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  range: SliderRange;
}) {
  const { min, max, step } = range;
  return (
    <span className='inline-flex min-w-0 flex-1 items-center gap-2'>
      <input
        type='range'
        aria-label={`${label} slider`}
        className='h-1.5 min-w-20 flex-1 cursor-pointer accent-dg-steel-600'
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <NumberInput label={label} value={value} onChange={onChange} narrow />
    </span>
  );
}

export type Json = Record<string, any>;

export function Vec2Editor({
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
  if (range)
    return (
      <span className='flex min-w-0 flex-1 flex-col gap-1'>
        {(['x', 'y'] as const).map((axis) => (
          <span key={axis} className='flex items-center gap-1.5'>
            <span className='w-2 font-mono text-dg-subtle'>{axis}</span>
            <SliderInput
              label={`${label} ${axis}`}
              value={value[axis]}
              range={range}
              onChange={(n) => onChange({ ...value, [axis]: n })}
            />
          </span>
        ))}
      </span>
    );
  return (
    <span className='inline-flex items-center gap-1'>
      <span className='text-dg-subtle'>(</span>
      <NumberInput label={`${label} x`} value={value.x} onChange={(x) => onChange({ ...value, x })} />
      <NumberInput label={`${label} y`} value={value.y} onChange={(y) => onChange({ ...value, y })} />
      <span className='text-dg-subtle'>)</span>
    </span>
  );
}

/** Raw codec JSON of a stored value. */
export function JsonValueEditor({
  value,
  onChange,
  label,
}: {
  value: Json;
  onChange: (json: Json) => void;
  label: string;
}) {
  const [text, setText] = useState(JSON.stringify(value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify(value)), [value]);
  return (
    <span className='inline-flex flex-col'>
      <textarea
        aria-label={label}
        className={`${inputClass} h-16 w-64`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          try {
            const parsed = JSON.parse(text);
            if (parsed?.type !== value.type) throw new Error(`expected a ${value.type}`);
            setError(null);
            onChange(parsed);
          } catch (failure) {
            setError((failure as Error).message);
          }
        }}
      />
      {error && <span className='text-red-600'>{error}</span>}
    </span>
  );
}
