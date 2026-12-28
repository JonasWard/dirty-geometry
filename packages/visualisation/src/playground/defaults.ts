/** The literal forms an operand type admits, and the literal a new operand starts with. */
import type { Expr, NamedNumber } from '@dirty-geometry/vec2-recording/definition';
import {
  classJson,
  isKind,
  isOptional,
  isRest,
  NUMBER_TYPES,
  resolve,
  slotType,
  type Operation,
  type Slot,
  type Type,
} from '@dirty-geometry/vec2-recording/schema/schema';

/** What literal forms a type admits, merged over unions; `number` is the number type (`Coordinate`, `Radians`, …). */
export type LiteralShape = {
  number?: string;
  boolean?: true;
  string?: true;
  null?: true;
  choices?: (string | number | boolean)[];
  /** vec2 value tags (`toJson().type`) the operand accepts as stored values. */
  values?: string[];
  array?: Type;
  object?: Record<string, Slot>;
};

/** The tag a class's stored values carry (`GridCell2Collection` → `CellCollection`). */
export const tagOf = (cls: string) => classJson[cls]!.replace(/Json$/, '');

/**
 * The fields of a union of object shapes: a field several shapes have takes any of their types
 * (`mode: 'exact' | 'approximate'`), and one that a shape lacks may be left out.
 */
function mergeFields(a: Record<string, Slot>, b: Record<string, Slot>): Record<string, Slot> {
  const optional = (slot: Slot): Slot => ({ type: slotType(slot), optional: true });
  const merged = Object.keys({ ...a, ...b }).map((key): [string, Slot] => {
    const [x, y] = [a[key], b[key]];
    if (!x || !y) return [key, optional((x ?? y)!)];
    const type: Type = { or: [slotType(x), slotType(y)] };
    return [key, isOptional(x) || isOptional(y) ? optional(type) : type];
  });
  return Object.fromEntries(merged);
}

export function literalShape(type: Type, shape: LiteralShape = {}): LiteralShape {
  const t = resolve(type);
  if (typeof t === 'string') {
    if (t in classJson) shape.values = [...new Set([...(shape.values ?? []), tagOf(t)])];
    else if (t === 'boolean' || t === 'string' || t === 'null') shape[t] = true;
    else if (t === 'number' || NUMBER_TYPES.includes(t)) shape.number ??= t === 'number' ? 'Coordinate' : t;
    return shape;
  }
  const o = t as Record<string, any>;
  if (Array.isArray(t)) shape.array = t[0];
  else if (isKind(o, 'tuple')) shape.array = o.tuple[0];
  else if (isKind(o, 'or')) o.or.forEach((member: Type) => literalShape(member, shape));
  else if (isKind(o, 'enum')) {
    if (o.enum.includes(null)) shape.null = true;
    shape.choices = [...(shape.choices ?? []), ...o.enum.filter((v: unknown) => v !== null)];
  } else if (!isKind(o, 'record')) shape.object = shape.object ? mergeFields(shape.object, o) : o;
  return shape;
}

const v = (x: number, y: number) => ({ type: 'Vec2', x, y });

/** A small, valid codec-JSON value per vec2 type. */
export const DEFAULT_VALUES: Readonly<Record<string, unknown>> = {
  Vec2: v(0, 0),
  Mat3: { type: 'Mat3', elements: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  Angle: { type: 'Angle', value: 0, domainKind: 'tau', precision: 0.1 },
  Frame2: { type: 'Frame2', origin: v(0, 0), xAxis: v(1, 0), yAxis: v(0, 1) },
  Epsilon: { type: 'Epsilon', value: 0.000001 },
  Interval2: { type: 'Interval2', min: 0, max: 1 },
  Aabb2: { type: 'Aabb2', x: { type: 'Interval2', min: 0, max: 1 }, y: { type: 'Interval2', min: 0, max: 1 } },
  Line2: { type: 'Line2', from: v(0, 0), to: v(1, 0) },
  Ray2: { type: 'Ray2', start: v(0, 0), direction: v(1, 0) },
  InfiniteLine2: { type: 'InfiniteLine2', through: v(0, 0), direction: v(1, 0) },
  Hesse2: { type: 'Hesse2', normal: v(0, 1), offset: 0 },
  Polyline2: { type: 'Polyline2', vertices: [v(0, 0), v(1, 0), v(1, 1)] },
  Polygon2: { type: 'Polygon2', vertices: [v(0, 0), v(1, 0), v(1, 1), v(0, 1)] },
  Circle2: { type: 'Circle2', center: v(0, 0), radius: 1 },
  Arc2: { type: 'Arc2', from: v(0, 0), to: v(2, 0), sagitta: 0.5 },
  ArcPolyline2: { type: 'ArcPolyline2', vertices: [v(0, 0), v(2, 0), v(4, 0)], sagittas: [0.5, -0.5] },
  ArcPolygon2: {
    type: 'ArcPolygon2',
    vertices: [v(0, 0), v(2, 0), v(2, 2), v(0, 2)],
    sagittas: [0, -0.5, 0, -0.5],
  },
  TriMesh2: { type: 'TriMesh2', vertices: [v(0, 0), v(1, 0), v(0, 1)], triangles: [[0, 1, 2]] },
  GridCell2: { type: 'GridCell2', i: 0, j: 0 },
  Axis: { type: 'Axis', kind: 'unit' },
  Grid2: { type: 'Grid2', u: { type: 'Axis', kind: 'unit' }, v: { type: 'Axis', kind: 'unit' } },
  GridLine2: { type: 'GridLine2', from: { type: 'GridCell2', i: 0, j: 0 }, to: { type: 'GridCell2', i: 3, j: 0 } },
  GridPolyline2: {
    type: 'GridPolyline2',
    vertices: [
      { type: 'GridCell2', i: 0, j: 0 },
      { type: 'GridCell2', i: 0, j: 3 },
    ],
  },
  GridPolygon2: {
    type: 'GridPolygon2',
    vertices: [
      { type: 'GridCell2', i: 0, j: 0 },
      { type: 'GridCell2', i: 3, j: 0 },
      { type: 'GridCell2', i: 3, j: 3 },
    ],
  },
  GridRectangle2: {
    type: 'GridRectangle2',
    bottomLeft: { type: 'GridCell2', i: 0, j: 0 },
    topRight: { type: 'GridCell2', i: 2, j: 2 },
  },
  CellCollection: { type: 'CellCollection', cells: [{ type: 'GridCell2', i: 0, j: 0 }] },
};

/** How a number stored by name is shown. */
export const NUMBER_SYMBOLS: Readonly<Record<NamedNumber, string>> = {
  Infinity: '∞',
  '-Infinity': '−∞',
  NaN: 'NaN',
  pi: 'π',
  tau: 'τ',
  e: 'e',
};

export const DEFAULT_NUMBER: Readonly<Record<string, number>> = {
  Coordinate: 1,
  Length: 1,
  Parameter: 0.5,
  Tolerance: 0.000001,
};

/** An options object with its required fields filled in. */
export function defaultObject(fields: Record<string, Slot>): Expr {
  const required = Object.entries(fields).filter(([, slot]) => !isOptional(slot));
  const filled = required.map(([key, slot]) => [key, defaultLiteral(slotType(slot))] as const);
  return { object: Object.fromEntries(filled.filter((f): f is [string, Expr] => f[1] !== undefined)) };
}

/** The literal a new operand of `type` starts with, or `undefined` when it can only be a node. */
export function defaultLiteral(type: Type): Expr | undefined {
  const shape = literalShape(type);
  if (shape.values?.length) return { value: DEFAULT_VALUES[shape.values[0]!] ?? DEFAULT_VALUES.Vec2 };
  if (shape.number) return DEFAULT_NUMBER[shape.number] ?? 0;
  if (shape.choices?.length) return shape.choices[0]!;
  if (shape.boolean) return false;
  if (shape.array) return [];
  if (shape.object) return defaultObject(shape.object);
  if (shape.string) return '';
  return shape.null ? null : undefined;
}

/** The points an operation's point arguments start with, in order: apart, so a line or an arc between them has a length. */
const START_POINTS = [v(0, 0), v(1, 0), v(1, 1)];
const x: Expr = { value: v(1, 0) };
const y: Expr = { value: v(0, 1) };
/** Arguments whose type does not say what works. */
const START_ARGS: Readonly<Record<string, Record<string, Expr>>> = {
  'Angle.fromPt3': { a: x, b: { value: v(0, 0) }, c: y },
  'Angle.fromTwoVectors': { from: x, to: y },
  'Angle.vectorWithX': { vector: x },
  'Arc2.fromCentre': { sweep: { number: 'pi' } },
  'Arc2.fromTangent': { tangent: y, to: x },
  'Hesse2.new': { normal: y },
  'Hesse2.fromNormalAndPoint': { normal: y },
  'Polygon2.fromCircle2': { segments: 16 },
};

/** The required arguments a new `op` starts with: values it works with, except that lists start empty. */
export function startArgs(op: Operation): Record<string, Expr> {
  let points = 0;
  const args: Record<string, Expr> = {};
  for (const [name, slot] of op.params) {
    if (isOptional(slot) || isRest(slot)) continue;
    const literal = defaultLiteral(slotType(slot));
    const isPoint = JSON.stringify(literal) === JSON.stringify({ value: DEFAULT_VALUES.Vec2 });
    const start = isPoint ? { value: START_POINTS[points++ % START_POINTS.length]! } : literal;
    const chosen = START_ARGS[op.id]?.[name] ?? start;
    if (chosen !== undefined) args[name] = chosen;
  }
  return args;
}
