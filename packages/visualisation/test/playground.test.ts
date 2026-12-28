import { describe, expect, test } from 'bun:test';
import type { Definition, Expr } from '@dirty-geometry/vec2-recording/definition';
import { evaluate } from '@dirty-geometry/vec2-recording/evaluate';
import { defaultRegistry } from '@dirty-geometry/vec2/io/default-registry';
import { isOptional, operationById, slotType } from '@dirty-geometry/vec2-recording/schema/schema';
import {
  assignable,
  checkDefinition,
  inputTypes,
  typer,
  widen,
  type Type,
} from '@dirty-geometry/vec2-recording/schema/typing';
import { DEFAULT_VALUES, defaultLiteral, literalShape } from '../src/playground/defaults';
import { drawableOutputs, drawnItems, isPlainType, outputColor, PLAYGROUND_COLORS } from '../src/playground/draw';
import {
  decodeAppState,
  decodeViewState,
  loadSchemas,
  encodeOptions,
  encodeAppState,
  encodeViewState,
  formatHash,
  parseHash,
} from '../src/playground/url';
import { parseConstant, parseNumber } from '../src/playground/model/number';
import * as ops from '../src/playground/model/ops';
import { DEFAULT_FAVOURITES } from '../src/playground/operations';
import { fieldsType, hasFields, startOf } from '../src/playground/ShapeEditor';
import type { Json } from '../src/playground/widgets';
import { STARTERS } from '../src/playground/starters';
import stamped from '../../vec2-recording/test/schema/dense/links-with-stamp.json';
import { choosePresets } from '../src/playground/presets';
import { parseDefinition } from '../src/playground/model/parse';
import { printDefinition } from '../src/playground/model/print';
import { createDefinitionSchema } from '@dirty-geometry/vec2-recording/schema/dense/definition';
import { createPlaygroundStore, favourites } from '../src/playground/store';
import spiral from './fixtures/arc-spiral.json';

const def = (partial: Partial<Definition>): Definition => ({
  format: 'vec2-definition',
  version: 4,
  inputs: [],
  functions: [],
  cells: [],
  ...partial,
});
const vec = (x: Expr, y: Expr): Expr => ({ op: 'Vec2.new', args: { x, y } });
const base = def({
  inputs: [{ name: 'w', type: 'Coordinate', value: 2 }],
  cells: [
    { name: 'a', expr: vec({ ref: 'w' }, 0) },
    {
      name: 'b',
      expr: { op: 'Vec2.add', self: { ref: 'a' }, args: { other: { ref: 'a' } } },
      type: 'Vec2',
      output: true,
    },
  ],
});
const typeOf = (d: Definition) => (e: Expr) =>
  widen(typer([], 'cell', '').typeOf(e, { refs: checkDefinition(d).refs, fns: checkDefinition(d).fns }));
const outputs = (d: Definition) =>
  JSON.parse(JSON.stringify(evaluate(d).outputs, (_, v) => (v?.toJson ? v.toJson() : v)));

describe('playground data', () => {
  test('every default favourite exists', () => {
    expect(DEFAULT_FAVOURITES.filter((id) => !operationById.has(id))).toEqual([]);
  });
  test('every default value decodes', () => {
    for (const json of Object.values(DEFAULT_VALUES)) expect(() => defaultRegistry.decode(json)).not.toThrow();
  });
  test.each(STARTERS.map((s) => [s.id, s] as const))('starter %s survives the link and the code view', (_, starter) => {
    const definition = starter.build();
    const presets = choosePresets(definition, {}, createDefinitionSchema());
    expect(decodeAppState(encodeAppState({ definition, options: {}, presets })).definition).toEqual(definition);
    expect(parseDefinition(printDefinition(definition))).toEqual(definition);
  });
  test.each(STARTERS.map((s) => [s.id, s] as const))('starter %s type-checks and evaluates', (_, starter) => {
    const definition = starter.build();
    expect(checkDefinition(definition).issues).toEqual([]);
    expect([...evaluate(definition).cells.values()].filter((r) => 'error' in r)).toEqual([]);
  });
});

describe('number fields', () => {
  test('numbers and arithmetic are read', () => {
    const read = { '3': 3, '-2.5': -2.5, '1.': 1, '.5': 0.5, '1e-6': 1e-6, '2*3': 6, ' 1 + 2 * 3 ': 7, '8/4/2': 1 };
    for (const [text, value] of Object.entries(read)) expect([text, parseNumber(text)]).toEqual([text, value]);
    expect(parseNumber('-(1 - 3) * 2')).toBe(4);
    expect(parseNumber('pi/2')).toBe(Math.PI / 2);
    expect(parseNumber('2*π')).toBe(2 * Math.PI);
  });
  test('a constant stays one, plain parts around it are worked out', () => {
    const [pi, tau] = [{ number: 'pi' }, { number: 'tau' }];
    expect(parseConstant('pi')).toEqual(pi as Expr);
    expect(parseConstant('τ / (2 * 4)')).toEqual({ math: '/', args: [tau, 8] } as Expr);
    expect(parseConstant('-pi + 1')).toEqual({ math: '+', args: [{ math: 'neg', args: [pi] }, 1] } as Expr);
    expect(parseConstant('E')).toEqual({ number: 'e' });
    for (const text of ['2*3', '1e-6', '1e6', '1e', 'pi/', 'p', 'pi/0']) expect(parseConstant(text)).toBeUndefined();
    expect([parseNumber('tau'), parseNumber('2*e'), parseNumber('1e-6')]).toEqual([2 * Math.PI, 2 * Math.E, 1e-6]);
  });
  test('what is half typed, or no number, is not', () => {
    for (const text of ['', ' ', '-', '1e', '2*', '(1', '1)', 'pie', 'p', '1 2', '1/0', 'x', '()', 'alert(1)'])
      expect([text, parseNumber(text)]).toEqual([text, undefined]);
  });
});

describe('stored shapes', () => {
  test('every value class has fields, and starts from a value that decodes', () => {
    for (const [tag, value] of Object.entries(DEFAULT_VALUES)) {
      expect([tag, fieldsType(value as Json)]).toEqual([tag, `${tag}Json`]);
      expect(startOf(`${tag}Json`)).toEqual(value);
    }
    expect(startOf([{ tuple: ['Index', 'Index', 'Index'] }])).toEqual([]);
    expect(startOf({ tuple: ['Index', 'Index', 'Index'] })).toEqual([0, 0, 0]);
    expect(startOf({ index: 'Index', size: 'Length' })).toEqual({ index: 0, size: 1 });
  });
  test('a type no field can edit falls back to JSON', () => {
    expect(hasFields({ record: 'Length' })).toBe(false);
    expect(fieldsType({ type: 'Unknown' })).toBeUndefined();
  });
});

describe('options', () => {
  test('a union of option shapes offers every choice, and starts valid', () => {
    const arcs = literalShape('Boolean2Arcs').object!;
    expect(literalShape(slotType(arcs.mode!)).choices).toEqual(['exact', 'approximate']);
    expect(isOptional(arcs.mode!)).toBe(false);
    expect(isOptional(arcs.chordTolerance!)).toBe(true);
    expect(defaultLiteral('Boolean2Arcs')).toEqual({ object: { mode: 'exact' } });
  });
  test('options that are not a union keep their fields', () => {
    const fields = literalShape('Boolean2Options').object!;
    expect(Object.keys(fields).sort()).toEqual(['arcs', 'fillRule', 'mesh', 'slack']);
    expect(Object.values(fields).every(isOptional)).toBe(true);
    expect(defaultLiteral('Boolean2Options')).toEqual({ object: {} });
  });
});

describe('links', () => {
  // A spiral from a user: its `data` cell mixes Radians, Length and Coordinate inputs in one list.
  test('a definition with a list of mixed number types survives the link', () => {
    const definition = spiral as Definition;
    const presets = choosePresets(definition, {}, createDefinitionSchema());
    const store = createPlaygroundStore({ definition, options: {}, presets: {}, auto: true });
    expect(store.getState().encoding.error).toBeUndefined();
    expect(decodeAppState(encodeAppState({ definition, options: {}, presets })).definition).toEqual(definition);
    expect([...evaluate(definition).cells.values()].filter((r) => 'error' in r)).toEqual([]);
  });
});

describe('text', () => {
  test('typed text survives the link; a slot with choices is not free text', () => {
    const d = def({ cells: [{ name: 't', expr: 'hello, "world" #1', type: 'string', output: true }] });
    const linked = decodeAppState(encodeAppState({ definition: d, options: {}, presets: {} })).definition;
    expect(linked).toEqual(d);
    // A link holds plain ASCII text only; other text is refused, and the page says so.
    const accents = ops.setCellExpr(d, 't', [], 'é');
    expect(() => encodeAppState({ definition: accents, options: {}, presets: {} })).toThrow('é');
    expect(literalShape('string').choices).toBeUndefined();
    expect(literalShape('FillRule').choices).toBeDefined();
  });
});

describe('editing', () => {
  test('renaming rewrites every use; names must be free and valid', () => {
    const renamed = ops.rename(base, 'a', 'start');
    expect(renamed.cells[1]!.expr).toEqual({
      op: 'Vec2.add',
      self: { ref: 'start' },
      args: { other: { ref: 'start' } },
    });
    expect(ops.rename(base, 'w', 'width').cells[0]!.expr).toEqual(vec({ ref: 'width' }, 0));
    expect(() => ops.rename(base, 'a', 'b')).toThrow(/already used/);
    expect(() => ops.rename(base, 'a', 'Vec2')).toThrow(/vec2 name/);
    expect(() => ops.rename(base, 'a', 'new')).toThrow(/reserved/);
  });

  test('removing a cell writes it into its uses; removing an input writes its value', () => {
    const without = ops.removeCell(base, 'a');
    expect(without.cells.map((c) => c.name)).toEqual(['b']);
    expect(outputs(without)).toEqual(outputs(base));
    const noInput = ops.removeInput(base, 'w');
    expect(noInput.cells[0]!.expr).toEqual(vec(2, 0));
    expect(outputs(noInput)).toEqual(outputs(base));
  });

  test('chaining calls a method on a value, its arguments defaulted', () => {
    const scope = ops.scopeOf(base, 'b');
    expect(ops.methodsOf('Vec2').some((op) => op.id === 'Vec2.scale')).toBe(true);
    expect(ops.methodsOf('number')).toEqual([]);
    expect(ops.chain(vec(1, 2), 'Vec2.scale', scope)).toEqual({
      op: 'Vec2.scale',
      self: vec(1, 2),
      args: { factor: 1 },
    });
    expect(ops.chain({ ref: 'a' }, 'Vec2.x', scope)).toEqual({ op: 'Vec2.x', self: { ref: 'a' } });
    expect(() => ops.chain(vec(1, 2), 'Vec2.center', scope)).toThrow(/not a method/);
  });

  test('fields and items can be read off object, tuple and list values', () => {
    expect(ops.partsOf('Boolean2Result')).toEqual([{ field: 'polygons' }, { field: 'regions' }, { field: 'triMesh' }]);
    expect(ops.partsOf({ tuple: ['Vec2', 'Vec2'] })).toEqual([{ index: 0 }, { index: 1 }]);
    expect(ops.partsOf(['Polygon2'])).toEqual([{ index: 0 }]);
    expect(ops.partsOf('Vec2')).toEqual([]);
    expect(ops.partsOf('number')).toEqual([]);
  });

  test('every field offered for a slot fits it', () => {
    const d = def({
      cells: [
        {
          name: 'hit',
          expr: { op: 'Distance2.closest', args: { a: { op: 'Vec2.center' }, b: { op: 'Vec2.center' } } },
        },
        { name: 'sides', expr: { op: 'Cut2.byLine' } },
      ],
    });
    for (const [name, slot, count] of [
      ['hit', 'Vec2', 2],
      ['hit', 'Length', 1],
      ['sides', ['Polygon2'], 2],
      ['sides', 'Vec2', 0],
    ] as const) {
      const type = checkDefinition(d).refs.get(name)!;
      const paths = ops.fittingParts(type, slot as Type);
      expect([name, paths.length]).toEqual([name, count]);
      for (const path of paths)
        expect(assignable(typeOf(d)(ops.readParts({ ref: name }, path)), slot as Type)).toBe(true);
    }
  });

  test('a fixed index becomes one that takes a name or counts from the end', () => {
    const list = [vec(1, 1), vec(2, 2), vec(3, 3)];
    const read = (index: Expr) => {
      const at = { ...(ops.itemAt({ of: { ref: 'l' }, index: 1 }) as object), index } as Expr;
      const cells = [
        { name: 'l', expr: list },
        { name: 'p', expr: at, type: 'Vec2', output: true as const },
      ];
      const d = def({ inputs: [{ name: 'i', type: 'Index', value: 0 }], cells });
      expect(checkDefinition(d).issues).toEqual([]);
      return outputs(d).p.x;
    };
    expect([read(1), read(-1), read({ ref: 'i' })]).toEqual([2, 3, 1]);
  });

  test('a field or item is kept on a new value that has it, else dropped', () => {
    const plate = STARTERS.find((s) => s.id === 'plate')!.build();
    const t = typeOf(plate);
    const subtract = plate.cells.find((c) => c.name === 'subtract')!.expr;
    const polygons = { of: { ref: 'subtract' }, field: 'polygons' };
    expect(ops.replaceOf(polygons, subtract, t)).toEqual({ of: subtract, field: 'polygons' });
    expect(ops.replaceOf(polygons, { ref: 'outline' }, t)).toEqual({ ref: 'outline' });
    expect(ops.replaceOf({ of: { ref: 'plate' }, index: 3 }, polygons, t)).toEqual({ of: polygons, index: 3 });
    expect(ops.replaceOf(polygons, { ref: 'nothing' }, t)).toEqual({ of: { ref: 'nothing' }, field: 'polygons' });
  });

  test('removing a method call, field or item leaves the value it was read from', () => {
    expect(ops.unchain({ op: 'Polygon2.area', self: { ref: 'outline' } })).toEqual({ ref: 'outline' });
    expect(ops.unchain({ of: { ref: 'subtract' }, field: 'polygons' })).toEqual({ ref: 'subtract' });
    expect(ops.unchain(vec(1, 2))).toBeUndefined();
    expect(ops.unchain(3)).toBeUndefined();
  });

  test('changing an operation keeps the arguments that still fit and puts the old expression in', () => {
    const scope = ops.scopeOf(base, 'b');
    const t = typeOf(base);
    expect(ops.changeOp(vec(1, 2), 'Vec2.subtract', scope, t)).toEqual({
      op: 'Vec2.subtract',
      self: vec(1, 2),
      args: { other: { ref: 'a' } },
    });
    expect(
      ops.changeOp({ op: 'Vec2.add', self: { ref: 'a' }, args: { other: vec(1, 1) } }, 'Vec2.subtract', scope, t),
    ).toEqual({
      op: 'Vec2.subtract',
      self: { ref: 'a' },
      args: { other: vec(1, 1) },
    });
    expect(ops.changeOp({ ref: 'a' }, 'Circle2.new', scope, t)).toEqual({
      op: 'Circle2.new',
      args: { center: { ref: 'a' }, radius: 1 },
    });
  });

  test('functions: calls, params and removal', () => {
    let d = ops.addFunction(base);
    expect(d.functions).toEqual([{ name: 'f', params: [{ name: 'x', type: 'Coordinate' }], body: { ref: 'x' } }]);
    d = ops.setFunctionBody(d, 'f', [], vec({ ref: 'x' }, { ref: 'x' }));
    d = ops.setCellExpr(d, 'a', [], ops.callFunction(undefined, d.functions[0]!, ops.scopeOf(d, 'a'), typeOf(d)));
    expect(d.cells[0]!.expr).toEqual({ call: 'f', args: { x: 1 } });
    expect(checkDefinition(d).issues).toEqual([]);
    d = ops.addParam(d, 'f', 'Length');
    expect(d.cells[0]!.expr).toEqual({ call: 'f', args: { x: 1, x2: 1 } });
    const withFn = d;
    d = ops.removeParam(d, 'f', 'x2');
    expect(d.functions[0]!.params.map((p) => p.name)).toEqual(['x']);
    const inlined = ops.removeFunction(withFn, 'f');
    expect(inlined.functions).toEqual([]);
    expect(inlined.cells[0]!.expr).toEqual(vec(1, 1));
    expect(outputs(inlined)).toEqual(outputs(withFn));
  });

  test('copies have a free name, sit after the original and give the same value; the original stays', () => {
    const cell = ops.duplicateCell(base, 'b');
    expect(cell.cells.map((c) => c.name)).toEqual(['a', 'b', 'b2']);
    expect(cell.cells[1]).toEqual(base.cells[1]!);
    expect(cell.cells[2]).toEqual({ name: 'b2', expr: base.cells[1]!.expr });
    const { cells } = evaluate(cell);
    expect(cells.get('b2')).toEqual(cells.get('b')!);
    const input = ops.duplicateInput(base, 'w');
    expect(input.inputs).toEqual([base.inputs[0]!, { ...base.inputs[0]!, name: 'w2' }]);
    const fn = { name: 'f', params: [], body: { call: 'f' } };
    expect(ops.duplicateFunction(def({ functions: [fn] }), 'f').functions).toEqual([
      fn,
      { name: 'f2', params: [], body: { call: 'f2' } },
    ]);
  });

  test('params move both ways, and calls give the same result', () => {
    const line = STARTERS.find((s) => s.id === 'squares')!.build();
    const order = (d: Definition) => d.functions[0]!.params.map((p) => p.name).join();
    const later = ops.moveParam(line, 'square', 'x', 2);
    expect([order(line), order(later)]).toEqual(['x,y,size', 'y,size,x']);
    expect(outputs(later)).toEqual(outputs(line));
    expect(ops.moveParam(later, 'square', 'x', 0)).toEqual(line);
  });

  test('renaming a param rewrites the body and every call, its own included', () => {
    const d = def({
      functions: [
        { name: 'f', params: [{ name: 'x', type: 'Index' }], body: { call: 'f', args: { x: { ref: 'x' } } } },
        { name: 'g', params: [{ name: 'x', type: 'Index' }], body: { call: 'f', args: { x: { ref: 'x' } } } },
      ],
      cells: [{ name: 'x', expr: { call: 'f', args: { x: 1 } } }],
    });
    const renamed = ops.renameParam(d, 'f', 'x', 'n');
    expect(renamed.functions).toEqual([
      { name: 'f', params: [{ name: 'n', type: 'Index' }], body: { call: 'f', args: { n: { ref: 'n' } } } },
      { name: 'g', params: [{ name: 'x', type: 'Index' }], body: { call: 'f', args: { n: { ref: 'x' } } } },
    ]);
    expect(renamed.cells).toEqual([{ name: 'x', expr: { call: 'f', args: { n: 1 } } }]);
    const two = ops.addParam(renamed, 'f');
    expect(() => ops.renameParam(two, 'f', 'x', 'n')).toThrow('already has a param n');
    expect(() => ops.renameParam(two, 'f', 'x', '2x')).toThrow();
  });

  test('an input of every type starts with a value of that type', () => {
    for (const type of inputTypes())
      expect([type, checkDefinition(ops.addInput(def({}), type)).issues]).toEqual([type, []]);
  });

  test('a param can be a list of numbers or values, and every type offered can be linked', () => {
    expect(ops.paramTypes()).toContain('Coordinate[]');
    for (const type of ops.paramTypes()) {
      let d = ops.addParam(ops.addFunction(base), 'f', type);
      expect(d.functions[0]!.params[1]).toEqual({ name: 'x2', type });
      d = ops.setCellExpr(d, 'a', ['args', 'y'], ops.callFunction(undefined, d.functions[0]!, [], typeOf(d)));
      expect({ type, issues: checkDefinition(d).issues }).toEqual({ type, issues: [] });
      const presets = choosePresets(d);
      // (A stored Axis comes back with its unset fields as null, so the values are compared, not the text.)
      const linked = decodeAppState(encodeAppState({ definition: d, options: {}, presets })).definition;
      expect(linked.functions).toEqual(d.functions);
      expect(outputs(linked)).toEqual(outputs(d));
    }
  });

  test('arguments can be set, left out and listed', () => {
    let d = ops.setCellExpr(base, 'a', ['args', 'y'], undefined);
    expect(d.cells[0]!.expr).toEqual({ op: 'Vec2.new', args: { x: { ref: 'w' } } });
    d = ops.setCellExpr(d, 'a', ['args', 'x'], undefined);
    expect(d.cells[0]!.expr).toEqual({ op: 'Vec2.new' });
    const list = def({ cells: [{ name: 'p', expr: { op: 'Polygon2.new', args: { vertices: [vec(0, 0)] } } }] });
    expect(ops.setCellExpr(list, 'p', ['args', 'vertices', 1], vec(1, 0)).cells[0]!.expr).toEqual({
      op: 'Polygon2.new',
      args: { vertices: [vec(0, 0), vec(1, 0)] },
    });
  });
});

describe('store', () => {
  const fresh = () => createPlaygroundStore({ definition: base, options: {}, presets: {}, auto: true });

  test('commits are undone and redone; an unchanged commit is not a step', () => {
    const store = fresh();
    const next = ops.rename(base, 'a', 'start');
    store.getState().commit(next);
    store.getState().commit(next);
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().definition).toEqual(base);
    store.getState().redo();
    expect(store.getState().definition).toEqual(next);
  });

  test('quick edits of the same thing are one undo step', () => {
    const store = fresh();
    for (const w of [3, 4, 5]) store.getState().commit(ops.setInput(base, 'w', { value: w }), { coalesce: 'w' });
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().definition.inputs[0]!.value).toBe(2);
  });

  test('an edit that finishes an earlier one joins it, however late', async () => {
    const store = fresh();
    const set = (value: number, continued: boolean) =>
      store.getState().commit(ops.setInput(base, 'w', { value }), { coalesce: 'w', continued });
    set(3, false);
    await Bun.sleep(850);
    set(4, true);
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().definition).toEqual(base);
  });

  test('presets follow the definition while automatic, and the hash is kept current', () => {
    const store = fresh();
    expect(store.getState().active.Coordinate).toBe('±10');
    store.getState().commit(ops.setInput(base, 'w', { value: -2.5 }));
    expect(store.getState().active.Coordinate).toBe('±10@0.1');
    expect(decodeAppState(store.getState().encoding.hash!).definition).toEqual(store.getState().definition);
    store.getState().update({ auto: false, presets: { Coordinate: '±1@0.001' } });
    expect(store.getState().encoding.error).toBeDefined();
  });
});

describe('choices', () => {
  test('an output can declare its own type or any wider one', () => {
    const polygon = ops.outputTypes('Polygon2');
    expect(polygon[0]).toBe('Polygon2');
    expect(polygon).toContain('Geometry2');
    expect(polygon).not.toContain('Vec2');
    expect(ops.outputTypes({ or: ['TriMesh2', 'null'] })[0]).toBe('TriMesh2');
    expect(ops.outputTypes('number')).toEqual(expect.arrayContaining(['number', 'Coordinate', 'Length']));
  });

  test('favourites start as the defaults and toggle', () => {
    expect(favourites.getState().ids).toContain('Vec2.new');
    favourites.getState().toggle('Vec2.new');
    expect(favourites.getState().ids).not.toContain('Vec2.new');
    favourites.getState().toggle('Vec2.new');
    expect(favourites.getState().ids).toContain('Vec2.new');
  });
});

describe('reordering', () => {
  const three = def({
    inputs: base.inputs,
    cells: [...base.cells, { name: 'c', expr: vec(1, 2) }],
    functions: [
      { name: 'f', params: [{ name: 'x', type: 'Coordinate' }], body: { ref: 'x' } },
      { name: 'g', params: [{ name: 'x', type: 'Coordinate' }], body: { call: 'f', args: { x: { ref: 'x' } } } },
    ],
  });
  const names = (list: { name: string }[]) => list.map((item) => item.name);

  test('a cell moves to a new place and keeps its contents', () => {
    const moved = ops.moveCell(three, 'c', 0);
    expect(names(moved.cells)).toEqual(['c', 'a', 'b']);
    expect(moved.cells[0]).toBe(three.cells[2]!);
    expect(names(ops.moveCell(three, 'a', 2).cells)).toEqual(['b', 'c', 'a']);
  });

  test('a move past either end stops there; staying put changes nothing', () => {
    expect(names(ops.moveCell(three, 'a', -5).cells)).toEqual(['a', 'b', 'c']);
    expect(names(ops.moveCell(three, 'a', 99).cells)).toEqual(['b', 'c', 'a']);
    expect(ops.moveCell(three, 'b', 1)).toBe(three);
    expect(() => ops.moveCell(three, 'nope', 0)).toThrow();
  });

  test('a cell moved above one it uses is reported, and fine again once moved back', () => {
    const broken = ops.moveCell(three, 'b', 0);
    expect(checkDefinition(broken).issues.map((issue) => issue.message)).toContain('a is not defined here');
    expect(checkDefinition(ops.moveCell(broken, 'b', 1)).issues).toEqual([]);
  });

  test('functions move the same way', () => {
    const moved = ops.moveFunction(three, 'g', 0);
    expect(names(moved.functions)).toEqual(['g', 'f']);
    expect(checkDefinition(moved).issues.length).toBeGreaterThan(0);
    expect(ops.moveFunction(three, 'f', 0)).toBe(three);
  });

  test('a move is one undo step', () => {
    const store = createPlaygroundStore({ definition: three, options: {}, presets: {}, auto: true });
    store.getState().commit(ops.moveCell(three, 'c', 0));
    expect(names(store.getState().definition.cells)).toEqual(['c', 'a', 'b']);
    store.getState().undo();
    expect(names(store.getState().definition.cells)).toEqual(['a', 'b', 'c']);
  });
});

describe('viewer', () => {
  const shown = def({
    inputs: [{ name: 'w', type: 'Coordinate', value: 2 }],
    cells: [
      { name: 'a', expr: vec({ ref: 'w' }, 0) },
      { name: 'b', expr: vec(0, { ref: 'w' }), type: 'Vec2', output: true },
      { name: 'c', expr: vec(1, 1), type: 'Vec2', output: true },
    ],
  });

  test('tweaked input values replace only those inputs', () => {
    expect(ops.withInputValues(shown, {})).toBe(shown);
    const tweaked = ops.withInputValues(shown, { w: 5 });
    expect(tweaked.inputs[0]!.value).toBe(5);
    expect(shown.inputs[0]!.value).toBe(2);
    expect(outputs(tweaked).b).toEqual(
      outputs(def({ ...shown, inputs: [{ name: 'w', type: 'Coordinate', value: 5 }] })).b,
    );
  });

  test('outputs keep their colour; hidden ones and intermediates can be left out but stay framed', () => {
    const evaluation = evaluate(shown);
    const all = drawnItems(shown, evaluation);
    expect(all.drawn.map((item) => item.name)).toEqual(['a', 'b', 'c']);
    expect(all.drawn.find((item) => item.name === 'c')!.color).toBe(outputColor(1));

    const outputsOnly = drawnItems(shown, evaluation, { intermediates: false, hidden: new Set(['b']) });
    expect(outputsOnly.drawn.map((item) => item.name)).toEqual(['c']);
    expect(outputsOnly.framed).toHaveLength(2);

    const hovered = drawnItems(shown, evaluation, { intermediates: false, selected: 'a' });
    expect(hovered.drawn.at(-1)).toMatchObject({ name: 'a', role: 'selected', color: PLAYGROUND_COLORS.selected });
  });
});

describe('viewer link', () => {
  const definition = def({
    inputs: [
      { name: 'w', type: 'Coordinate', value: 2 },
      { name: 'on', type: 'boolean', value: false },
      { name: 'p', type: 'Vec2', value: { value: { type: 'Vec2', x: 1, y: 2 } } },
    ],
    cells: [{ name: 'a', expr: vec({ ref: 'w' }, 0), type: 'Vec2', output: true }],
  });
  const app = encodeAppState({ definition, options: {}, presets: {} });

  test('the app state is the definition alone; custom ranges go in front of it after a dot', () => {
    expect(app).toMatch(/^[\w-]{2}~[\w-]+$/);
    expect(decodeAppState(app).definition).toEqual(definition);
    const custom = {
      options: { custom: { Coordinate: { site: { min: -500, max: 500, precision: 0.25 } } } },
      presets: { Coordinate: 'site' },
      definition,
    };
    const text = encodeAppState(custom);
    expect(text).toMatch(/^[\w-]+\.[\w-]{2}~[\w-]+$/);
    const read = decodeAppState(text);
    expect(read.options).toEqual(custom.options);
    expect(read.presets).toMatchObject({ Coordinate: 'site' });
    expect(read.definition).toEqual(definition);
    expect(() => decodeAppState('')).toThrow();
    expect(() => decodeAppState('a.b.c')).toThrow();
  });

  test('input values round-trip, also outside the range the definition was packed with', () => {
    const inputs = [
      { ...definition.inputs[0]!, value: 87.25 },
      { ...definition.inputs[1]!, value: true },
      { ...definition.inputs[2]!, value: { value: { type: 'Vec2', x: -3.5, y: 40 } } },
    ];
    const text = encodeViewState({}, inputs);
    expect(text).toMatch(/^[\w-]+$/);
    const read = decodeViewState(text, {}, definition.inputs);
    expect(read.w!.value).toBe(87.25);
    expect(read.on!.value).toBe(true);
    expect(read.p!.value).toEqual({ value: { type: 'Vec2', x: -3.5, y: 40 } });
    expect(read.w!.type).toBe('Coordinate');
  });

  test('#/<app> is the editor, #/<app>/<view> the View tab', () => {
    const view = encodeViewState({}, definition.inputs);
    expect(formatHash(app)).toBe(`#/${app}`);
    expect(formatHash(app, view)).toBe(`#/${app}/${view}`);
    expect(parseHash(`#/${app}`)).toEqual({ app });
    expect(parseHash(`#/${app}/${view}`)).toEqual({ app, view });
    expect(parseHash(formatHash(app, view))).toEqual({ app, view });
    expect(parseHash('')).toEqual({ app: '' });
    expect(parseHash(`#${app}`)).toEqual({ app });
  });

  test('the view state holds only the values: short, nothing shared with the app state', () => {
    const gear = STARTERS.find((s) => s.id === 'gear')!.build();
    const gearApp = encodeAppState({
      definition: gear,
      options: {},
      presets: choosePresets(gear, {}, createDefinitionSchema()),
    });
    const tweaked = gear.inputs.map((input, i) => ({ ...input, value: [4.25, 3.61, 2.12, 3.46][i]! }));
    const view = encodeViewState({}, tweaked);
    expect(view.length).toBeLessThanOrEqual(14); // was 58 when names, types and the stamp were repeated
    expect(view).not.toContain('~'); // no repeated version
    // the whole round trip, as the page does it
    const { app: readApp, view: readView } = parseHash(formatHash(gearApp, view));
    const read = decodeViewState(readView!, {}, decodeAppState(readApp).definition.inputs);
    expect(Object.values(read).map((input) => input.value)).toEqual([4.25, 3.61, 2.12, 3.46]);
  });

  test('a view state read against other inputs fails or reads other values, never throws past readValues', () => {
    const view = encodeViewState({}, definition.inputs);
    expect(() => decodeViewState('!!', {}, definition.inputs)).toThrow();
    expect(() => decodeViewState(view, {}, [{ name: 'q', type: 'Circle2', value: 0 }])).toThrow();
  });

  test('links with a stamp open once their schema is loaded, their view part too', async () => {
    const l = stamped.links.find((link) => link.id === 'custom-angle-range-and-view')!;
    const text = `${encodeOptions(l.options!)}.${l.link}`;
    await loadSchemas(text);
    const read = decodeAppState(text);
    expect(read).toMatchObject({ definition: l.definition, options: l.options, version: 2 });
    const values = decodeViewState(l.view!, read.options, read.definition.inputs, read.version);
    expect(Object.values(values).map((input) => input.value)).toEqual(l.values!);
    expect(loadSchemas(encodeAppState(read))).toBeUndefined();
    expect(loadSchemas('__~A')).toBeUndefined();
    expect(() => decodeAppState('__~A')).toThrow('version 4095');
  });

  test('older links are not read', () => {
    expect(() => decodeAppState(parseHash(`#/4/EA/${app}`).app)).toThrow();
  });

  test('plain-value outputs are listed, not drawn, and take no colour', () => {
    expect(['Length', 'number', 'number[]', 'boolean', 'string', 'Index[]'].every(isPlainType)).toBe(true);
    expect(['Polygon2', 'Vec2[]', 'Geometry2', undefined].some(isPlainType)).toBe(false);
    const mixed = def({
      cells: [
        { name: 'n', expr: 3, type: 'number', output: true },
        { name: 'v', expr: vec(1, 1), type: 'Vec2', output: true },
      ],
    });
    expect(drawableOutputs(mixed).map((cell) => cell.name)).toEqual(['v']);
    const { drawn } = drawnItems(mixed, evaluate(mixed));
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.color).toBe(outputColor(0));
  });
});

describe('arc examples', () => {
  /** A starter's outputs, with some input values changed (as the View tab does). */
  const run = (id: string, values: Record<string, Expr> = {}) => {
    const definition = ops.withInputValues(STARTERS.find((s) => s.id === id)!.build(), values);
    return evaluate(definition).outputs as Record<string, any>;
  };
  const near = (actual: number, expected: number) => expect(actual).toBeCloseTo(expected, 9);

  test('a fillet of radius r in a right-angled corner is a quarter circle, tangent to both legs', () => {
    const { fillet, length } = run('fillet');
    near(length, Math.PI / 2);
    near(fillet.from.x, -1);
    near(fillet.to.y, 1);
    near(run('fillet', { radius: 2 }).length, Math.PI);
  });

  test('the arc through (-2, 0), (0, h), (2, 0) has radius (4 + h²) / 2h', () => {
    near(run('three-points').radius, 2.5);
    near(run('three-points', { height: 2 }).radius, 2);
  });

  test('a 4 × 2 slot with half-circle ends, and the band around it', () => {
    const { area, offset } = run('slot');
    near(area, 8 + Math.PI);
    // grown by 0.5: the straight part is 4 long and 3 wide, the ends half circles of radius 1.5
    near(offset.area(), 4 * 3 + Math.PI * 1.5 ** 2);
  });

  test('exact booleans: the lens of two discs through each other’s centres, and their union', () => {
    const lens = (r: number) => r * r * ((2 * Math.PI) / 3 - Math.sqrt(3) / 2);
    const { area, both } = run('lens');
    near(area, lens(2));
    expect(both).toHaveLength(1);
    near(both[0].area(), 2 * Math.PI * 4 - lens(2));
    near(run('lens', { radius: 3 }).area, lens(3));
  });

  test('mounting plate: a rounded rectangle less four bolt holes, and the wall left by its inner offset', () => {
    const rounded = (w: number, h: number, r: number) => w * h - (4 - Math.PI) * r * r;
    const { plate, area, ring } = run('mounting-plate');
    expect(plate).toHaveLength(5); // the outline and its four holes
    near(area, rounded(6, 4, 1) - 4 * Math.PI * 0.3 ** 2);
    near(ring, rounded(6, 4, 1) - rounded(5.5, 3.5, 0.75));
    near(run('mounting-plate', { width: 8, bolt: 0.4 }).area, rounded(8, 4, 1) - 4 * Math.PI * 0.4 ** 2);
  });

  test('half ring: an exact annulus cut along a line through its centre', () => {
    near(run('half-ring').area, (Math.PI * (3 ** 2 - 2 ** 2)) / 2);
    near(run('half-ring', { outer: 4, inner: 1 }).area, (Math.PI * (4 ** 2 - 1 ** 2)) / 2);
  });

  test('gear: a disc, eight rotated teeth and a bore', () => {
    // Each tooth adds the part of a width × (radius + height) bar outside the disc; the bore takes a disc out.
    const gear = (r: number, h: number, w: number, b: number) => {
      const y = w / 2;
      const inside = 2 * ((y / 2) * Math.sqrt(r * r - y * y) + ((r * r) / 2) * Math.asin(y / r));
      return Math.PI * r * r + 8 * (w * (r + h) - inside) - Math.PI * b * b;
    };
    const { gear: regions, area } = run('gear');
    expect(regions).toHaveLength(2); // the outline and the bore
    near(area, gear(2, 0.6, 0.5, 0.6));
    near(run('gear', { width: 0.3, height: 1 }).area, gear(2, 1, 0.3, 0.6));
  });

  test('a wave of three half circles, and its offset: radii 1.4, 0.6, 1.4', () => {
    const { length, offset } = run('wave');
    near(length, 3 * Math.PI);
    near(offset.length(), 3.4 * Math.PI);
  });
});
