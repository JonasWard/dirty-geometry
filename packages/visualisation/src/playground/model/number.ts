/**
 * What is typed into a number field: a number, or arithmetic (`2*3`, `pi/2`, `-(1 + 2) / 4`), read by a small parser.
 * Arithmetic on plain numbers is worked out at once (`2*3` is 6); a constant stays one, in an expression around it
 * (`pi/2`), so it keeps its exact value.
 */
import { BINARY, CONSTANTS, type Constant } from '@dirty-geometry/fn/math';
import type { Expr } from '@dirty-geometry/vec2-recording/definition';

/** Numbers come first, so the `e` of `1e-6` is part of one. */
const TOKEN = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|(pi\b|tau\b|e\b|[πτ])|([-+*/()]))/iy;
const NAMES: Record<string, Constant> = { pi: 'pi', π: 'pi', tau: 'tau', τ: 'tau', e: 'e' };

type Op = '+' | '-' | '*' | '/';
/** A parsed text: a number, or arithmetic around at least one constant. */
type Term = number | { number: Constant } | { math: Op; args: [Term, Term] } | { math: 'neg'; args: [Term] };

const binary = (math: Op, a: Term, b: Term): Term =>
  typeof a === 'number' && typeof b === 'number' ? BINARY[math](a, b) : { math, args: [a, b] };
const negate = (a: Term): Term => (typeof a === 'number' ? -a : { math: 'neg', args: [a] });
const valueOf = (t: Term): number => {
  if (typeof t === 'number') return t;
  if ('number' in t) return CONSTANTS[t.number];
  return t.math === 'neg' ? -valueOf(t.args[0]) : BINARY[t.math](valueOf(t.args[0]), valueOf(t.args[1]));
};

function parse(text: string): Term | undefined {
  const tokens: (Term | string)[] = [];
  const end = text.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const match = TOKEN.exec(text);
    if (!match) return undefined;
    const [, digits, name, sign] = match;
    tokens.push(digits ? Number(digits) : name ? { number: NAMES[name.toLowerCase()]! } : sign!);
  }
  let i = 0;
  /** Operands joined by `ops`, left to right; `NaN` where one is missing. */
  const chain = (ops: string, operand: () => Term): Term => {
    let value = operand();
    while (typeof tokens[i] === 'string' && ops.includes(tokens[i] as string)) {
      const op = tokens[i++] as Op;
      value = binary(op, value, operand());
    }
    return value;
  };
  const sum = (): Term => chain('+-', () => chain('*/', atom));
  const atom = (): Term => {
    const token = tokens[i++];
    if (token === undefined) return NaN;
    if (typeof token !== 'string') return token;
    if (token === '-') return negate(atom());
    if (token === '+') return atom();
    if (token !== '(') return NaN;
    const value = sum();
    return tokens[i++] === ')' ? value : NaN;
  };
  const term = sum();
  return i === tokens.length && Number.isFinite(valueOf(term)) ? term : undefined;
}

/** The number `text` stands for, or `undefined` when it is not (or not yet) one, or has no finite value. */
export function parseNumber(text: string): number | undefined {
  const term = parse(text);
  return term === undefined ? undefined : valueOf(term);
}
/** The expression `text` stands for when it holds a constant (`pi/2`); `undefined` for plain numbers and other text. */
export function parseConstant(text: string): Expr | undefined {
  const term = parse(text);
  return typeof term === 'number' ? undefined : term;
}
