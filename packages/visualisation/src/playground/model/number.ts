/**
 * What is typed into a number field: a number, or arithmetic on numbers (`2*3`, `pi/2`, `-(1 + 2) / 4`), read by a
 * small parser. The result is a plain number: the field does not remember how it was written.
 */
const TOKEN = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|(pi\b|π)|([-+*/()]))/iy;

/** The number `text` stands for, or `undefined` when it is not (or not yet) one, or has no finite value. */
export function parseNumber(text: string): number | undefined {
  const tokens: (number | string)[] = [];
  const end = text.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const match = TOKEN.exec(text);
    if (!match) return undefined;
    tokens.push(match[1] !== undefined ? Number(match[1]) : match[2] !== undefined ? Math.PI : match[3]!);
  }
  let i = 0;
  /** Operands joined by `ops`, left to right; `NaN` where one is missing. */
  const chain = (ops: string, operand: () => number): number => {
    let value = operand();
    while (typeof tokens[i] === 'string' && ops.includes(tokens[i] as string)) {
      const op = tokens[i++];
      const next = operand();
      value = op === '+' ? value + next : op === '-' ? value - next : op === '*' ? value * next : value / next;
    }
    return value;
  };
  const sum = (): number => chain('+-', () => chain('*/', atom));
  const atom = (): number => {
    const token = tokens[i++];
    if (typeof token === 'number') return token;
    if (token === '-') return -atom();
    if (token === '+') return atom();
    if (token !== '(') return NaN;
    const value = sum();
    return tokens[i++] === ')' ? value : NaN;
  };
  const value = sum();
  return i === tokens.length && Number.isFinite(value) ? value : undefined;
}
