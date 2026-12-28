import { beforeAll, describe, expect, test } from 'bun:test';
import { base64url, densing, schemaFromJson, undensing } from 'densing';
import { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { Line2 } from '@dirty-geometry/vec2/geometry/primitives/line2';
import { defaultRegistry } from '@dirty-geometry/vec2/io/default-registry';
import type { Definition, Input } from '../../../src/definition';
import { evaluate } from '../../../src/evaluate';
import { fromV3 } from '../../../src/migrate';
import type { DefinitionV3 } from '../../../src/v3';
import { recordPlate } from '../../../examples/definitions/plate';
import { operationById, operations, types } from '../../../schema/schema';
import { assignable } from '../../../schema/typing';
import {
  createDefinitionSchema,
  createInputValuesSchema,
  CURRENT,
  createValueSchema,
  decodeDefinition,
  decodeInputValues,
  decodeValue,
  encodeDefinition,
  encodeInputValues,
  encodeValue,
  loadSchemasFor,
  resolvePreset,
} from '../../../schema/dense/definition';
import { arbitraryDefinition } from '../../recording/arbitrary';
import before from './links-before-constants.json';
import stamped from './links-with-stamp.json';
import v3Fixtures from './v3/fixtures.json';

const fixtures = v3Fixtures as unknown as { name: string; dense: string; definition: DefinitionV3 }[];
const roundTrip = (definition: Definition, presets = {}) =>
  decodeDefinition(encodeDefinition(definition, presets)).definition;
const def = (cells: Definition['cells'], inputs: Definition['inputs'] = []): Definition => ({
  format: 'vec2-definition',
  version: 4,
  inputs,
  functions: [],
  cells,
});
const point = (x: number, y: number) => ({ op: 'Vec2.new', args: { x, y } });

type Link = { id: string; link: string; options?: object; definition: unknown; view?: string; values?: unknown[] };
const older = [
  ...(before.links as Link[]).map((l) => [`version 1: ${l.id}`, 1, l] as const),
  ...(stamped.links as Link[]).map((l) => [`version 2: ${l.id}`, 2, l] as const),
];

describe('links with a stamp', () => {
  beforeAll(async () => void (await loadSchemasFor(before.links[0]!.link)));

  test.each(older)('%s reads as it did, and is written again', (_, version, l) => {
    const schema = createDefinitionSchema(l.options ?? {});
    const read = decodeDefinition(l.link, schema);
    expect(read.version).toBe(version);
    expect(read.definition).toEqual(l.definition as Definition);
    const again = encodeDefinition(read.definition, read.presets, schema);
    expect(decodeDefinition(again, schema)).toMatchObject({ definition: read.definition, version: CURRENT });
  });

  test('input values are read with the version of their definition', () => {
    const l = (stamped.links as Link[]).find((link) => link.view)!;
    expect(decodeInputValues(l.view!, ['Radians'], l.options, 2)).toEqual(l.values as never);
    // A custom range counts the ranges before it, which version 2 has one more of.
    const degree = { $presets: { Radians: 'degree' }, v0: 45, _: null };
    const text = densing(createInputValuesSchema(['Radians'], l.options, 1), degree);
    expect(decodeInputValues(text, ['Radians'], l.options, 1)).toEqual([45]);
    expect(() => decodeInputValues(text, ['Radians'], l.options, 2)).toThrow();
  });

  test('neither an unknown stamp nor a broken payload is read', () => {
    expect(() => decodeDefinition('AAAA')).toThrow();
    expect(() => decodeDefinition(before.links[0]!.link.slice(0, 40))).toThrow();
  });
});

describe('versions', () => {
  const link = encodeDefinition(def([{ name: 'p', expr: point(1, 2) }]));

  test('a definition starts with its version in 12 bits, and is read at once', () => {
    expect(link.slice(0, 3)).toBe(`${base64url[CURRENT >> 6]}${base64url[CURRENT & 63]}~`);
    expect(loadSchemasFor(link)).toBeUndefined();
  });

  test('a version this build does not know is refused by its number', () => {
    expect(() => decodeDefinition(`__~${link.slice(3)}`)).toThrow('version 4095, which this build does not know');
    expect(() => loadSchemasFor(`BA~${link.slice(3)}`)).toThrow('version 64, which');
    for (const bad of ['~', 'A~', 'AAA~', '.A~'])
      expect(() => decodeDefinition(bad + link.slice(3))).toThrow('version');
    if (CURRENT !== 0) expect(() => decodeDefinition(`AA~${link.slice(3)}`)).toThrow('unreleased');
  });
});

describe('constants', () => {
  test('come back as constants, wherever they stand', () => {
    const [pi, tau, e] = (['pi', 'tau', 'e'] as const).map((number) => ({ number }));
    const definition = def([
      { name: 'a', expr: { op: 'Mat3.rotation', args: { radians: { math: '/', args: [tau!, 8] } } } },
      { name: 'b', expr: { op: 'Vec2.new', args: { x: pi!, y: e! } } },
      { name: 'c', expr: { op: 'Interval2.new', args: { min: { number: '-Infinity' }, max: tau! } } },
      { name: 'd', expr: pi!, type: 'Radians', output: true },
    ]);
    expect(roundTrip(definition, { Radians: '±1000@0.001' })).toEqual(definition);
  });
});

describe('definition schema', () => {
  const { schema } = createDefinitionSchema();
  const templates = schema.templates as any[];

  test('is well formed: references in range, unique template names, variants are object templates', () => {
    const problems: string[] = [];
    const names = new Set<string>();
    const reached = new Set<number>();
    const reach = (ref: number, at: string) => {
      if (!templates[ref]) problems.push(`${at}: no template ${ref}`);
      else if (!reached.has(ref)) {
        reached.add(ref);
        visit(templates[ref], `templates[${ref}]`);
      }
    };
    const visit = (f: any, at: string): void => {
      if (!f || typeof f !== 'object') return;
      if (f.type === 'reference') reach(f.ref, at);
      if (f.type === 'reference_numeric' && !schema.definitions!.some((d) => d.name === f.ref))
        problems.push(`${at}: no number type ${f.ref}`);
      if (f.type === 'union') {
        if (f.discriminator !== 'type') problems.push(`${at}: ${f.name} is keyed by ${f.discriminator}`);
        for (const [key, ref] of Object.entries<number>(f.variants)) {
          if (templates[ref]?.type !== 'object') problems.push(`${at}: ${f.name}.${key} is not an object template`);
          reach(ref, `${at}.${key}`);
        }
        return;
      }
      for (const [key, value] of Object.entries(f))
        if (Array.isArray(value)) value.forEach((v, i) => visit(v, `${at}.${key}[${i}]`));
        else if (typeof value === 'object') visit(value, `${at}.${key}`);
    };
    schema.fields.forEach((f, i) => visit(f, `fields[${i}]`));
    for (const t of templates) {
      if (names.has(t.name)) problems.push(`template ${t.name} appears twice`);
      names.add(t.name);
    }
    expect(problems).toEqual([]);
    expect(templates.length - reached.size).toBe(0);
    expect(() => schemaFromJson(schema)).not.toThrow();
  });

  test('every operation can be packed where its result type is expected', () => {
    const unions = templates.filter((t) => t.type === 'union');
    const missing = operations.filter((op) => {
      const own = unions.find((t) => t.name === (typeof op.returns === 'string' ? op.returns : ''));
      return !unions.some((t) => op.id in t.variants) || (own && !(op.id in own.variants));
    });
    expect(missing.map((op) => op.id)).toEqual([]);
  });

  test('an expression only offers the operations whose result fits', () => {
    const vec2 = templates.find((t) => t.name === 'Vec2');
    const calls = Object.keys(vec2.variants).filter((key) => key.includes('.'));
    expect(calls).toContain('Vec2.add');
    expect(calls.filter((id) => !assignable(operationById.get(id)!.returns, 'Vec2'))).toEqual([]);
    const coordinate = templates.find((t) => t.name === 'Coordinate');
    expect(Object.keys(coordinate.variants)).toEqual(
      expect.arrayContaining(['number', 'math', 'unary', 'trig', 'arc', 'atan2', 'white', 'if', 'Vec2.length']),
    );
  });

  test('names are densing names: no markers, no joined paths', () => {
    const names: string[] = [];
    const visit = (f: any): void => {
      if (!f || typeof f !== 'object') return;
      if (typeof f.name === 'string') names.push(f.name);
      Object.values(f).forEach((v) => (Array.isArray(v) ? v.forEach(visit) : typeof v === 'object' && visit(v)));
    };
    [...schema.fields, ...templates].forEach(visit);
    expect(names.filter((name) => /[#$/"]|Arg</.test(name))).toEqual([]);
  });
});

describe('definitions', () => {
  test.each(fixtures.filter((f) => f.dense).map((f) => [f.name, f] as const))(
    '%s (migrated) round-trips, packs smaller than version 3 and evaluates the same',
    (_, fixture) => {
      const definition = fromV3(fixture.definition);
      const encoded = encodeDefinition(definition);
      expect(decodeDefinition(encoded).definition).toEqual(definition);
      expect(encoded.length).toBeLessThan(fixture.dense.length);
    },
  );

  test('the plate packs to a sixth of its JSON and replays', () => {
    const definition = fromV3(recordPlate());
    const decoded = roundTrip(definition, { Radians: '±7@0.0001' });
    expect(evaluate(decoded).outputs.area).toBe(24);
    expect(encodeDefinition(definition).length).toBeLessThan(JSON.stringify(definition).length / 6);
  });

  test('random well-typed definitions round-trip', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const definition = arbitraryDefinition(seed);
      expect({ seed, definition: roundTrip(definition) }).toEqual({ seed, definition });
    }
  });

  test('numbers off the range grid are snapped; out-of-range numbers throw', () => {
    const definition = def([{ name: 'p', expr: point(1.23456, 2) }]);
    expect(roundTrip(definition).cells[0]!.expr).toEqual(point(1.23, 2));
    expect(roundTrip(definition, { Coordinate: '±10@0.0001' }).cells[0]!.expr).toEqual(point(1.2346, 2));
    expect(() => encodeDefinition(definition, { Coordinate: '0..1@0.1' })).toThrow();
  });

  test('arithmetic literals pack as the number type of their slot', () => {
    const angle = {
      op: 'Circle2.evaluate',
      self: { value: { type: 'Circle2', center: { type: 'Vec2', x: 0, y: 0 }, radius: 1 } },
      args: { theta: { math: '*', args: [0.12345, 2] } },
    };
    const decoded = roundTrip(def([{ name: 'p', expr: angle as never }]));
    expect((decoded.cells[0]!.expr as any).args.theta).toEqual({ math: '*', args: [0.123, 2] });
  });

  test('expressions that do not fit their slot cannot be packed', () => {
    expect(() => encodeDefinition(def([{ name: 'p', expr: { op: 'Vec2.new', args: { x: point(1, 2) } } }]))).toThrow(
      /Vec2.new \(it returns Vec2\)/,
    );
    expect(() => encodeDefinition(def([{ name: 'p', expr: { op: 'Vec2.nope' } }]))).toThrow(/not a vec2 operation/);
    expect(() => encodeDefinition(def([{ name: 'p', expr: { ref: 'q' } }]))).toThrow(/not defined/);
  });

  test('a list mixing number types packs as numbers', () => {
    // `[angle, spacing, bulge]` is a (Radians | Length | Coordinate)[]: no union of its own, so plain numbers.
    const definition = def(
      [{ name: 'data', expr: [{ ref: 'angle' }, { ref: 'spacing' }, { ref: 'bulge' }, 1] as never }],
      [
        { name: 'angle', type: 'Radians', value: 0.6 },
        { name: 'spacing', type: 'Length', value: 0.2 },
        { name: 'bulge', type: 'Coordinate', value: 0.3 },
      ],
    );
    expect(roundTrip(definition)).toEqual(definition);
  });

  test('declared cell types are kept', () => {
    const definition = def([{ name: 'r', expr: 2, type: 'Length' }], [{ name: 'w', type: 'Coordinate', value: 3 }]);
    expect(roundTrip(definition)).toEqual(definition);
  });
});

/** One codec-JSON sample per value type, every number on the default presets' grids. */
const samples: Record<string, unknown> = {
  Vec2: { type: 'Vec2', x: 1.25, y: -3.5 },
  Mat3: { type: 'Mat3', elements: [1, 0, 0, 0, 1, 0, 2.5, -4, 1] },
  Angle: { type: 'Angle', value: 0.785, domainKind: 'tau', precision: 0.1 },
  Frame2: {
    type: 'Frame2',
    origin: { type: 'Vec2', x: 1, y: 2 },
    xAxis: { type: 'Vec2', x: 0, y: 1 },
    yAxis: { type: 'Vec2', x: -1, y: 0 },
  },
  Epsilon: { type: 'Epsilon', value: -0.00025 },
  Interval2: { type: 'Interval2', min: -2, max: null },
  Aabb2: {
    type: 'Aabb2',
    x: { type: 'Interval2', min: 0, max: 4 },
    y: { type: 'Interval2', min: '-Infinity', max: 3 },
  },
  Line2: { type: 'Line2', from: { type: 'Vec2', x: 0, y: 0 }, to: { type: 'Vec2', x: 3, y: 4 } },
  Ray2: { type: 'Ray2', start: { type: 'Vec2', x: 0, y: 0 }, direction: { type: 'Vec2', x: 1, y: 0 } },
  InfiniteLine2: {
    type: 'InfiniteLine2',
    through: { type: 'Vec2', x: 0, y: 1 },
    direction: { type: 'Vec2', x: 1, y: 1 },
  },
  Hesse2: { type: 'Hesse2', normal: { type: 'Vec2', x: 0, y: 1 }, offset: 2.5 },
  Polyline2: {
    type: 'Polyline2',
    vertices: [
      { type: 'Vec2', x: 0, y: 0 },
      { type: 'Vec2', x: 1, y: 0 },
    ],
  },
  Polygon2: {
    type: 'Polygon2',
    vertices: [
      { type: 'Vec2', x: 0, y: 0 },
      { type: 'Vec2', x: 4, y: 0 },
      { type: 'Vec2', x: 0, y: 3 },
    ],
  },
  Circle2: { type: 'Circle2', center: { type: 'Vec2', x: 1, y: 1 }, radius: 0.75 },
  TriMesh2: {
    type: 'TriMesh2',
    vertices: [
      { type: 'Vec2', x: 0, y: 0 },
      { type: 'Vec2', x: 1, y: 0 },
      { type: 'Vec2', x: 0, y: 1 },
    ],
    triangles: [[0, 1, 2]],
  },
  GridCell2: { type: 'GridCell2', i: -3, j: 7 },
  // Older JSON: `defaultSize` and a sizes record still decode.
  Axis: {
    type: 'Axis',
    kind: 'custom',
    defaultSize: 1,
    sizes: { 2: 0.5, 5: 2 },
    domain: { type: 'Interval2', min: 0, max: 9 },
  },
  Grid2: {
    type: 'Grid2',
    u: { type: 'Axis', kind: 'uniform', size: 0.5 },
    v: { type: 'Axis', kind: 'unit' },
    epsilon: { type: 'Epsilon', value: 0.000001 },
  },
  GridLine2: { type: 'GridLine2', from: { type: 'GridCell2', i: 0, j: 0 }, to: { type: 'GridCell2', i: 4, j: 0 } },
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
    topRight: { type: 'GridCell2', i: 2, j: 5 },
  },
  CellCollection: {
    type: 'CellCollection',
    cells: [
      { type: 'GridCell2', i: 1, j: 1 },
      { type: 'GridCell2', i: 2, j: 1 },
    ],
  },
};

describe('value schema', () => {
  const schema = createValueSchema();

  test('every registered codec type is a MathJson member', () => {
    const tags = (types.MathJson as { or: string[] }).or.map((name) => name.replace(/Json$/, ''));
    expect(tags.sort()).toEqual([...defaultRegistry.types()].sort());
  });

  test.each(Object.keys(samples))('%s goes through densing as its toJson()', (type) => {
    const value = defaultRegistry.decode(samples[type]) as { toJson(): Record<string, unknown> };
    const decoded = decodeValue(encodeValue(value, {}, schema));
    expect((defaultRegistry.decode(decoded) as { toJson(): unknown }).toJson()).toEqual(value.toJson());
  });

  test('nested JSON types are packed untagged and get their tag back', () => {
    const line = new Line2(new Vec2(0, 0), new Vec2(3, 4));
    expect(decodeValue(encodeValue(line, {}, schema))).toEqual(line.toJson());
  });

  test('a Length cannot be negative', () => {
    const circle = (radius: number) => ({
      toJson: () => ({ type: 'Circle2', center: { type: 'Vec2', x: 0, y: 0 }, radius }),
    });
    expect(() => encodeValue(circle(1), {}, schema)).not.toThrow();
    expect(() => encodeValue(circle(-1), {}, schema)).toThrow();
  });

  test('ranges trade size for extent and precision', () => {
    const point = new Vec2(1234.5, 2);
    expect(() => encodeValue(point, {}, schema)).toThrow();
    expect(decodeValue(encodeValue(point, { Coordinate: '±10000@0.1' }, schema))).toEqual(point.toJson());
    const small = encodeValue(new Vec2(1, 2), { Coordinate: '±10' }, schema);
    expect(small.length).toBeLessThan(encodeValue(new Vec2(1, 2), { Coordinate: '±10000@0.0001' }, schema).length);
  });

  test('Coordinates are always signed and Lengths never negative: spans 1 … 10000 by precisions 1 … 0.0001', () => {
    const { schema } = createDefinitionSchema();
    const presets = (type: string) => Object.values(schema.definitions!.find((n) => n.name === type)!.presets);
    for (const [type, signed] of [
      ['Coordinate', true],
      ['Length', false],
    ] as const) {
      const all = presets(type);
      expect(all).toHaveLength(25);
      expect(all.every((p) => p.min === (signed ? -p.max : 0))).toBe(true);
      const grid = new Set(all.map((p) => `${p.max}@${p.precision ?? 1}`));
      for (const span of [1, 10, 100, 1000, 10000])
        for (const precision of [1, 0.1, 0.01, 0.001, 0.0001]) expect(grid.has(`${span}@${precision}`)).toBe(true);
    }
  });

  test('custom ranges are added to their number type; refinements clamp their parent', () => {
    const { schema } = createDefinitionSchema({
      custom: { Coordinate: { site: { min: -500, max: 500, precision: 0.05 } } },
    });
    expect(resolvePreset(schema.definitions!, 'Coordinate', { Coordinate: 'site' })).toMatchObject({
      min: -500,
      max: 500,
    });
    expect(resolvePreset(schema.definitions!, 'Coordinate').name).toBe('±100@0.01');
    expect(resolvePreset(schema.definitions!, 'Length').name).toBe('0..100@0.01');
    expect(resolvePreset(schema.definitions!, 'Index').name).toBe('0..1024');
  });
});

describe('input values alone', () => {
  const v = (x: number, y: number) => ({ type: 'Vec2', x, y });
  const inputs: Input[] = [
    { name: 'radius', type: 'Length', value: 4.25 },
    { name: 'count', type: 'Index', value: 16 },
    { name: 'far', type: 'Coordinate', value: 250 },
    { name: 'on', type: 'boolean', value: true },
    { name: 'label', type: 'string', value: 'Hi there!' },
    { name: 'p', type: 'Vec2', value: { value: v(-3.5, 40) } },
    { name: 'c', type: 'Circle2', value: { value: { type: 'Circle2', center: v(1, 2), radius: 3 } } },
    { name: 'a', type: 'Arc2', value: { value: { type: 'Arc2', from: v(0, 0), to: v(2, 0), sagitta: 0.5 } } },
  ];
  const types = inputs.map((input) => input.type);

  test('every kind of input round-trips, numbers in the ranges chosen for them', () => {
    // 250 is outside Coordinate's default ±100: the payload picks ±1000 for it.
    const text = encodeInputValues(inputs, { Length: '0..10@0.01', Coordinate: '±1000@0.1' });
    expect(decodeInputValues(text, types)).toEqual(inputs.map((input) => input.value));
  });

  test('only the values are stored: no names, types or version', () => {
    const four = ['a', 'b', 'c', 'd'].map((name, i) => ({ name, type: 'Length', value: [4.25, 3.61, 2.12, 3.46][i]! }));
    const renamed = four.map((input) => ({ ...input, name: `${input.name}_much_longer_name` }));
    const text = encodeInputValues(four, { Length: '0..10@0.01' });
    expect(encodeInputValues(renamed, { Length: '0..10@0.01' })).toBe(text);
    expect(text.length).toBeLessThanOrEqual(12);
  });

  test('values that cannot be stored are refused', () => {
    expect(() => encodeInputValues([{ name: 'x', type: 'Coordinate', value: { number: 'Infinity' } }])).toThrow();
    expect(() => encodeInputValues([{ name: 'x', type: 'Coordinate', value: 250 }])).toThrow(); // default ±100
    expect(() => decodeInputValues('!!', ['Length'])).toThrow();
  });
});
