import { describe, expect, test } from 'bun:test';
import type { Definition, Expr } from '@dirty-geometry/vec2-recording/definition';
import { evaluate } from '@dirty-geometry/vec2-recording/evaluate';
import { operations } from '@dirty-geometry/vec2-recording/schema/schema';
import { checkDefinition } from '@dirty-geometry/vec2-recording/schema/typing';
import { arbitraryDefinition } from '../../vec2-recording/test/recording/arbitrary';
import { issuesByNode, nodeKey, outKey, toDefinition, toGraph } from '../src/playground/model/graph';
import * as edits from '../src/playground/model/graph-edits';
import * as ops from '../src/playground/model/ops';
import { isDoubleTap, selectionActions } from '../src/playground/model/selection';
import { autoLayout, COLUMN, decodeLayout, encodeLayout, freeSpot, remapLayout } from '../src/playground/model/layout';
import {
  browsePalette,
  fieldEntries,
  freshOp,
  paletteEntries,
  readEntries,
  searchPalette,
} from '../src/playground/nodes/Palette';
import { previewOf } from '../src/playground/nodes/preview';
import { STARTERS } from '../src/playground/starters';
import { formatHash, parseHash } from '../src/playground/url';

const starter = (id: string) => STARTERS.find((s) => s.id === id)!.build();
const def = (partial: Partial<Definition>): Definition => ({
  format: 'vec2-definition',
  version: 4,
  inputs: [],
  functions: [],
  cells: [],
  ...partial,
});

describe('the graph of a definition', () => {
  test.each(STARTERS.map((s) => [s.id, s] as const))('starter %s reads back from its graph', (_, s) => {
    const definition = s.build();
    expect(toDefinition(toGraph(definition))).toEqual(definition);
  });

  test('random definitions read back from their graphs', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const definition = arbitraryDefinition(seed);
      expect(toDefinition(toGraph(definition))).toEqual(definition);
    }
  });

  test('nodes, ports, literals and wires', () => {
    const graph = toGraph(starter('line'));
    expect(graph.nodes.map((n) => n.key)).toEqual(['i:t', 'c:line', 'c:line@args.from', 'c:line@args.to', 'c:point']);
    const from = graph.byKey.get('c:line@args.from')!;
    expect(from.label).toBe('new Vec2');
    expect(from.inputs.map((p) => [p.label, p.literal])).toEqual([
      ['x', -2],
      ['y', -1],
    ]);
    // `line.evaluate(t)`: self from the line cell, t from the input.
    expect(graph.edges.filter((e) => e.target === 'c:point').map((e) => [e.source, e.port])).toEqual([
      ['c:line', 'self'],
      ['i:t', 'args.t'],
    ]);
    expect(graph.byKey.get('c:point')!.cell).toEqual({ name: 'point', output: true, type: 'Vec2' });
  });

  test('a function is a cluster: params, body nodes and an output on a canvas of its own', () => {
    const graph = toGraph(starter('wobbly-ring'));
    const body = graph.nodes.filter((n) => n.canvas === 'fn:onRing').map((n) => n.key);
    expect(body.slice(0, 6)).toEqual([
      'f:onRing#i',
      'f:onRing#previous',
      'f:onRing#n',
      'f:onRing#shape',
      outKey('onRing'),
      nodeKey({ kind: 'function', name: 'onRing' }, []),
    ]);
    expect(graph.byKey.get('c:ring')!.fn).toBe('onRing');
    // A list is a node with one port per item.
    expect(graph.byKey.get('c:ring@data')!.inputs.map((p) => p.key)).toEqual(['0', '1', '2']);
  });

  test('a name that refers to nothing stays on its port', () => {
    const definition = def({ cells: [{ name: 'p', expr: { op: 'Vec2.add', self: { ref: 'nope' } } }] });
    const graph = toGraph(definition);
    expect(graph.byKey.get('c:p')!.inputs.find((p) => p.key === 'self')!.unresolved).toBe('nope');
    expect(toDefinition(graph)).toEqual(definition);
  });

  test('issues land on their port, or on the node above them', () => {
    const definition = def({
      cells: [
        {
          name: 'line',
          expr: {
            op: 'Line2.new',
            args: {
              from: {
                op: 'Circle2.evaluate',
                self: { op: 'Circle2.new', args: { center: { op: 'Vec2.new', args: {} } } },
                args: { theta: 1 },
              },
            },
          },
        },
      ],
    });
    const issues = issuesByNode(toGraph(definition), checkDefinition(definition));
    expect([...issues.get('c:line')!.ports.keys()]).toEqual(['args.to']);
    expect([...issues.get('c:line@args.from.self')!.ports.keys()]).toEqual(['args.radius']);
  });
});

describe('the layout', () => {
  const graph = toGraph(starter('line'));

  test('round-trips through the link, on its grid, shifted to the top left', () => {
    const layout = { 'i:t': { x: 100, y: 52 }, 'c:point': { x: 404, y: 300 } };
    const text = encodeLayout(layout, graph)!;
    expect(decodeLayout(text, graph)).toEqual({ 'i:t': { x: 0, y: 0 }, 'c:point': { x: 300, y: 250 } });
  });

  test('nothing is written without positions; a layout for another graph is dropped', () => {
    expect(encodeLayout({}, graph)).toBeUndefined();
    const text = encodeLayout({ 'i:t': { x: 0, y: 0 } }, graph)!;
    expect(decodeLayout(text, toGraph(starter('star')))).toEqual({});
    expect(decodeLayout('not a layout!', graph)).toEqual({});
    expect(decodeLayout(undefined, graph)).toEqual({});
  });

  test('automatic layout: columns follow the data, stored positions stay', () => {
    const auto = autoLayout(graph, {}, 'main');
    expect([auto['i:t']!.x, auto['c:line@args.from']!.x, auto['c:line']!.x, auto['c:point']!.x]).toEqual([
      0,
      0,
      COLUMN,
      2 * COLUMN,
    ]);
    const kept = autoLayout(graph, { 'c:point': { x: -50, y: 7 } }, 'main');
    expect(kept['c:point']).toEqual({ x: -50, y: 7 });
    // The others go below the stored ones.
    expect(kept['i:t']!.y).toBeGreaterThan(7);
  });

  test('a new node goes below what is in its way', () => {
    const size = { width: 100, height: 50 };
    const box = (x: number, y: number) => ({ x, y, ...size });
    expect(freeSpot({ x: 10, y: 20 }, size, [])).toEqual({ x: 10, y: 20 });
    // Beside, and well below: not in the way.
    expect(freeSpot({ x: 0, y: 0 }, size, [box(300, 0), box(0, 200)])).toEqual({ x: 0, y: 0 });
    // Several, in any order: past them all, also where the gap between two is too small.
    const taken = [box(20, 100), box(0, 0)];
    const spot = freeSpot({ x: 0, y: 10 }, size, taken);
    expect(spot).toEqual({ x: 0, y: 174 });
    expect(freeSpot(spot, size, taken)).toEqual(spot);
  });

  test('keys move with a renamed or promoted node', () => {
    const layout = { 'c:a': { x: 1, y: 1 }, 'c:a@args.x': { x: 2, y: 2 }, 'c:ab': { x: 3, y: 3 } };
    expect(remapLayout(layout, 'c:a', 'c:b')).toEqual({
      'c:b': { x: 1, y: 1 },
      'c:b@args.x': { x: 2, y: 2 },
      'c:ab': { x: 3, y: 3 },
    });
  });

  test('the link: a layout part after the view part (empty in the editor)', () => {
    expect(formatHash('APP', undefined, 'LAY')).toBe('#/APP//LAY');
    expect(formatHash('APP', 'VIEW', 'LAY')).toBe('#/APP/VIEW/LAY');
    expect(parseHash('#/APP//LAY')).toEqual({ app: 'APP', layout: 'LAY' });
    expect(parseHash('#/APP/VIEW/LAY')).toEqual({ app: 'APP', view: 'VIEW', layout: 'LAY' });
    // Links from before have no layout.
    expect(parseHash('#/APP/VIEW')).toEqual({ app: 'APP', view: 'VIEW' });
    expect(formatHash('APP', 'VIEW')).toBe('#/APP/VIEW');
  });
});

describe('the preview of a node', () => {
  test('an anonymous node runs as a cell of its own, before its cell', () => {
    const definition = starter('line');
    const preview = previewOf(definition, evaluate(definition), 'c:line@args.from')!;
    expect(preview.definition.cells.map((c) => c.name)).toEqual(['preview', 'line', 'point']);
    expect(preview.value).toMatchObject({ x: -2, y: -1 });
  });

  test('a cell or an input is drawn by its name; a function body has nothing to preview', () => {
    const definition = starter('wobbly-ring');
    const evaluation = evaluate(definition);
    expect(previewOf(definition, evaluation, 'c:outline')!.selected).toBe('outline');
    expect(previewOf(definition, evaluation, 'i:points')!.value).toBe(48);
    expect(previewOf(definition, evaluation, 'f:onRing@')).toBeUndefined();
  });
});

describe('editing in the node view', () => {
  const doc = () => ({ definition: starter('line'), layout: {} as Record<string, { x: number; y: number }> });
  const issues = (d: Definition) => checkDefinition(d).issues.map((i) => i.message);

  test('a node added and wired into one port goes inside it, with its position', () => {
    const added = edits.addNode(doc(), { op: 'Vec2.new', args: { x: 5, y: 5 } }, { x: 10, y: 20 });
    expect(added.key).toBe('c:vec2');
    const wired = edits.connect(added, added.key, 'c:line', 'args.to');
    const line = wired.definition.cells.find((c) => c.name === 'line')!;
    expect(line.expr).toMatchObject({ args: { to: { op: 'Vec2.new', args: { x: 5, y: 5 } } } });
    expect(wired.layout).toMatchObject({ 'c:line@args.to': { x: 10, y: 20 } });
    // What the port held before stays on the canvas, as a cell of its own.
    expect(wired.definition.cells.map((c) => c.name)).toEqual(['vec2_2', 'line', 'point']);
    expect(issues(wired.definition)).toEqual([]);
  });

  test('a node wired into a second port becomes a cell, before the cell that now uses it', () => {
    const d = edits.addNode(doc(), { op: 'Circle2.new', args: { radius: 1 } }, { x: 0, y: 0 });
    const wired = edits.connect(d, 'c:line@args.from', 'c:circle2', 'args.center');
    expect(wired.definition.cells.map((c) => c.name)).toEqual(['vec2', 'line', 'point', 'circle2']);
    expect(wired.definition.cells.find((c) => c.name === 'circle2')!.expr).toMatchObject({
      args: { center: { ref: 'vec2' } },
    });
    expect(issues(wired.definition)).toEqual([]);
  });

  test('a later cell moves up when an earlier one starts to use it', () => {
    const d = edits.addNode(doc(), { op: 'Vec2.new', args: { x: 1, y: 1 } }, { x: 0, y: 0 });
    const named = edits.nameNode(d, 'c:vec2', 'corner');
    const kept = edits.connect(
      edits.connect(named, 'c:corner', 'c:line', 'args.to'),
      'c:corner',
      'c:line',
      'args.from',
    );
    expect(kept.definition.cells.map((c) => c.name)).toEqual(['vec2', 'corner', 'vec2_2', 'line', 'point']);
    expect(issues(kept.definition)).toEqual([]);
  });

  test('loops and types that do not fit are refused', () => {
    expect(() => edits.connect(doc(), 'c:point', 'c:line', 'args.from')).toThrow('loop');
    expect(() => edits.connect(doc(), 'c:line', 'c:line@args.from', 'args.x')).toThrow('loop');
    expect(() => edits.connect(doc(), 'i:t', 'c:line', 'args.from')).toThrow('takes Vec2');
  });

  test('a wire removed: the port is empty, an anonymous node stays as a cell', () => {
    const cut = edits.disconnect(doc(), 'c:line', 'args.from');
    expect(cut.definition.cells.map((c) => c.name)).toEqual(['vec2', 'line', 'point']);
    expect(issues(cut.definition)).toEqual(['Line2.new: from is missing']);
  });

  test('literals on ports, rest items, names and outputs', () => {
    let d: edits.GraphDoc = doc();
    d = edits.setPortLiteral(d, 'c:line@args.from', 'args.x', 7);
    expect(d.definition.cells[0]!.expr).toMatchObject({ args: { from: { args: { x: 7 } } } });
    d = edits.addNode(d, { op: 'Aabb2.fromPoints' }, { x: 0, y: 0 });
    d = edits.addItem(d, 'c:fromPoints', 'points');
    expect(
      toGraph(d.definition)
        .byKey.get('c:fromPoints')!
        .inputs.map((p) => p.label),
    ).toEqual(['points[0]']);
    d = edits.nameNode(d, 'c:line@args.to', 'end');
    expect(d.definition.cells.map((c) => c.name)).toEqual(['end', 'line', 'point', 'fromPoints']);
    d = edits.setOutput(d, 'c:end', true);
    expect(d.definition.cells[0]).toMatchObject({ name: 'end', output: true, type: 'Vec2' });
    d = edits.setOutputType(d, 'end', 'Geometry2');
    expect(d.definition.cells[0]).toMatchObject({ name: 'end', output: true, type: 'Geometry2' });
  });

  test('a list is filled from empty, and taking an item out keeps the others and their places', () => {
    let d: edits.GraphDoc = edits.addNode({ definition: def({}), layout: {} }, { op: 'Polygon2.new' }, { x: 0, y: 0 });
    d = edits.startPort(d, 'c:polygon2', 'args.vertices');
    const list = 'c:polygon2@args.vertices';
    for (const i of [0, 1, 2, 3]) {
      d = edits.addItem(d, list);
      d = edits.insertNode(d, list, String(i), { op: 'Vec2.new', args: { x: i, y: i * i } }, { x: 10 * i, y: 0 });
    }
    expect(issues(d.definition)).toEqual([]);
    d = edits.removeItem(d, list, '1');
    expect(d.definition.cells[0]!.expr).toEqual({
      op: 'Polygon2.new',
      args: { vertices: [0, 2, 3].map((x) => ({ op: 'Vec2.new', args: { x, y: x * x } })) },
    });
    expect([0, 1, 2, 3].map((i) => d.layout[`${list}.${i}`]?.x)).toEqual([0, 20, 30, undefined]);
    expect(toDefinition(toGraph(d.definition))).toEqual(d.definition);
  });

  test('a wire over an untouched item leaves nothing behind; one over an edited item keeps it', () => {
    const cells = [
      { name: 'p', expr: { op: 'Circle2.new' } },
      { name: 'l', expr: { op: 'Polygon2.new', args: { vertices: [] } } },
      { name: 'v', expr: { op: 'Vec2.center' }, type: 'Vec2' },
    ];
    let d: edits.GraphDoc = edits.addItem({ definition: def({ cells }), layout: {} }, 'c:l@args.vertices');
    const names = (doc: edits.GraphDoc) => doc.definition.cells.map((c) => c.name).sort();
    expect(names(edits.connect(d, 'c:v', 'c:l@args.vertices', '0'))).toEqual(['l', 'p', 'v']);
    d = edits.insertNode(d, 'c:l@args.vertices', '0', { op: 'Vec2.new', args: { x: 3, y: 4 } }, { x: 0, y: 0 });
    expect(names(edits.connect(d, 'c:v', 'c:l@args.vertices', '0'))).toEqual(['l', 'p', 'v', 'vec2']);
  });

  test('a wire over the empty list a filter starts with leaves nothing behind', () => {
    const cells = [
      { name: 'l', expr: [1, 2] },
      { name: 'f', expr: { list: 'length', items: [] } satisfies Expr },
    ];
    const d = edits.connect({ definition: def({ cells }), layout: {} }, 'c:l', 'c:f', 'items');
    expect(d.definition.cells.map((c) => c.name)).toEqual(['l', 'f']);
  });

  test('deleting a cell that a list holds closes the list up, its other nodes staying put', () => {
    const point = (x: number) => ({ op: 'Vec2.new', args: { x, y: 0 } });
    const definition = def({
      cells: [
        { name: 'a', expr: point(9) },
        { name: 'l', expr: [point(0), { ref: 'a' }, point(2)] },
      ],
    });
    const gone = edits.deleteNode({ definition, layout: { 'c:l@0': { x: 1, y: 0 }, 'c:l@2': { x: 3, y: 0 } } }, 'c:a');
    expect(gone.definition.cells[0]!.expr).toEqual([point(0), point(2)]);
    expect(gone.layout).toEqual({ 'c:l@0': { x: 1, y: 0 }, 'c:l@1': { x: 3, y: 0 } });
  });

  test('an output can take another type after one is declared', () => {
    let d: edits.GraphDoc = edits.addNode(
      { definition: def({}), layout: {} },
      { op: 'Relation2.relate' },
      { x: 0, y: 0 },
    );
    d = edits.setOutput(d, 'c:relate', true);
    expect(edits.outputTypesOf(d.definition, checkDefinition(d.definition), 'relate')).toContain('Relation2Kind');
  });

  test('an item moves with its nodes, and stops at the ends', () => {
    const point = (x: number) => ({ op: 'Vec2.new', args: { x, y: 0 } });
    const layout = { 'c:l@0': { x: 0, y: 0 }, 'c:l@1': { x: 1, y: 0 }, 'c:l@10': { x: 10, y: 0 } };
    const d = { definition: def({ cells: [{ name: 'l', expr: [point(0), point(1), point(2)] }] }), layout };
    const down = edits.moveItem(d, 'c:l', '0', 1);
    expect(down.definition.cells[0]!.expr).toEqual([point(1), point(0), point(2)]);
    expect(down.layout).toEqual({ 'c:l@0': layout['c:l@1'], 'c:l@1': layout['c:l@0'], 'c:l@10': layout['c:l@10'] });
    expect(edits.moveItem(down, 'c:l', '1', -1)).toEqual(d);
    expect(edits.moveItem(d, 'c:l', '2', 1)).toBe(d);
  });

  test('a duplicate is a node of its own beside the original', () => {
    const at = { x: 10, y: 10 };
    const d = edits.duplicateNode({ ...doc(), layout: { 'c:line@args.from': at, 'i:t': at } }, 'c:line@args.from');
    expect(d.key).toBe('c:vec2');
    expect(d.layout['c:vec2']).toEqual({ x: 50, y: 70 });
    expect(d.definition.cells.slice(0, 2)).toEqual(doc().definition.cells);
    expect(edits.duplicateNode(doc(), 'i:t').key).toBe('i:t2');
    expect(edits.duplicateNode(doc(), 'c:line').key).toBe('c:line2');
    expect(() => edits.duplicateNode({ definition: starter('star'), layout: {} }, 'f:rim@')).toThrow('cluster');
  });

  test('deleting: a cell leaves empty ports where it was used; an input leaves its value', () => {
    const gone = edits.deleteNode(doc(), 'c:line');
    expect(gone.definition.cells.map((c) => c.name)).toEqual(['point']);
    expect(issues(gone.definition)).toEqual(['the Line2 is missing']);
    const noInput = edits.deleteNode(doc(), 'i:t');
    expect(noInput.definition.cells[1]!.expr).toMatchObject({ args: { t: 0.25 } });
    expect(() => edits.deleteNode({ definition: starter('star'), layout: {} }, 'f:rim#circle')).toThrow('cluster');
  });

  test('every edit keeps the graph readable both ways', () => {
    let d: edits.GraphDoc = { definition: starter('wobbly-ring'), layout: {} };
    d = edits.disconnect(d, 'c:kept', 'items');
    d = edits.connect(d, 'c:ring', 'c:kept', 'items');
    expect(toDefinition(toGraph(d.definition))).toEqual(d.definition);
    expect(issues(d.definition)).toEqual([]);
  });
});

describe('constants', () => {
  test('the search finds them, and one wired into a port sits on it', () => {
    const entries = paletteEntries(def({}), []);
    const found = (query: string) => searchPalette(entries, query)[0] as { label: string; expr: Expr };
    expect(found('tau')).toMatchObject({ expr: { number: 'tau' } });
    expect(found('turn').expr).toEqual({ number: 'tau' });
    expect(found('pi').expr).toEqual({ number: 'pi' });
    const at = { x: 0, y: 0 };
    let d: edits.GraphDoc = edits.addNode({ definition: def({}), layout: {} }, { op: 'Mat3.rotation' }, at);
    d = edits.addNode(d, { number: 'tau' }, at);
    d = edits.connect(d, 'c:tau', 'c:rotation', 'args.radians');
    expect(d.definition.cells).toEqual([
      { name: 'rotation', expr: { op: 'Mat3.rotation', args: { radians: { number: 'tau' } } } },
    ]);
    expect(toGraph(d.definition).byKey.get('c:rotation')!.inputs[0]!.literal).toEqual({ number: 'tau' });
    d = edits.setPortLiteral(d, 'c:rotation', 'args.radians', 3);
    expect(d.definition.cells[0]!.expr).toMatchObject({ args: { radians: 3 } });
    const half: Expr = { math: '/', args: [{ number: 'pi' }, 2] };
    d = edits.setExpression(d, 'c:rotation', 'args.radians', half);
    expect(d.definition.cells[0]!.expr).toMatchObject({ args: { radians: half } });
    expect(toDefinition(toGraph(d.definition))).toEqual(d.definition);
  });
});

describe('options', () => {
  test('an options node shows every field, sets and clears them, and writes only the set ones', () => {
    let d: edits.GraphDoc = edits.addNode(
      { definition: def({}), layout: {} },
      { op: 'Boolean2.union' },
      { x: 0, y: 0 },
    );
    const options = () => (d.definition.cells[0]!.expr as { args?: Record<string, Expr> }).args?.options;
    d = edits.startPort(d, 'c:union', 'args.options');
    const key = 'c:union@args.options';
    expect(
      toGraph(d.definition)
        .byKey.get(key)!
        .inputs.map((p) => [p.label, p.filled]),
    ).toEqual(['slack', 'mesh', 'fillRule', 'arcs'].map((label) => [label, false]));
    expect(options()).toEqual({ object: {} });
    expect(toDefinition(toGraph(d.definition))).toEqual(d.definition);
    d = edits.startPort(d, key, 'object.arcs');
    expect(options()).toEqual({ object: { arcs: { object: { mode: 'exact' } } } });
    d = edits.setPortLiteral(d, key, 'object.mesh', true);
    d = edits.deleteNode(d, `${key}.object.arcs`);
    expect(options()).toEqual({ object: { mesh: true } });
    d = edits.setPortLiteral(d, key, 'object.mesh', undefined);
    expect(options()).toEqual({ object: {} });
  });
});

describe('reading off a value', () => {
  const square = { value: { type: 'Polygon2', vertices: [0, 1, 2].map((x) => ({ type: 'Vec2', x, y: x * x })) } };
  const union: Expr = { op: 'Boolean2.union', args: { polygons: [square] } };
  const read = (d: edits.GraphDoc, key: string, make: (e: Expr) => Expr) =>
    edits.readFrom(d, key, make, { x: 9, y: 9 });
  const at = { x: 50, y: 60 };

  test('a result dragged into space is read by a new node, the source going inside it', () => {
    let d = edits.addNode({ definition: def({}), layout: {} }, union, at);
    d = read(d, d.key, (of) => ({ of, field: 'polygons' }));
    expect(d.definition.cells).toEqual([{ name: 'polygons', expr: { of: union, field: 'polygons' } }]);
    expect(d.layout).toEqual({ 'c:polygons': { x: 9, y: 9 }, 'c:polygons@of': at });
    d = read(d, d.key, (of) => ops.chain({ of, index: 0 }, 'Polygon2.area', []));
    expect(d.definition.cells.map((c) => c.expr)).toEqual([
      { op: 'Polygon2.area', self: { of: { of: union, field: 'polygons' }, index: 0 } },
    ]);
    expect(checkDefinition(d.definition).issues).toEqual([]);
  });

  test('a source the viewer named, or that feeds something else, stays a cell', () => {
    const named = edits.nameNode(edits.addNode({ definition: def({}), layout: {} }, union, at), 'c:union', 'both');
    const d = read(named, 'c:both', (of) => ({ of, field: 'polygons' }));
    expect(d.definition.cells.map((c) => c.expr)).toEqual([union, { of: { ref: 'both' }, field: 'polygons' }]);
  });

  test('a wire is read between its ends, in a cluster too, and positions follow', () => {
    const functions = [{ name: 'f', params: [], body: union }];
    let d: edits.GraphDoc = { definition: def({ functions }), layout: { 'f:f@': at, 'f:f@args.polygons': at } };
    const analysis = checkDefinition(d.definition);
    expect(edits.partsOfNode(d.definition, analysis, toGraph(d.definition), 'f:f@').map(ops.partLabel)).toContain(
      '.polygons',
    );
    d = edits.readPort(d, 'f:f#', '', { field: 'polygons' });
    d = edits.readPort(d, 'f:f#', '', { index: 0 });
    expect(d.definition.functions[0]!.body).toEqual({ of: { of: union, field: 'polygons' }, index: 0 });
    expect(d.layout).toEqual({ 'f:f@of.of': at, 'f:f@of.of.args.polygons': at });
    d = edits.setIndex(d, 'f:f@', 2);
    expect(d.definition.functions[0]!.body).toMatchObject({ index: 2 });
    expect(toDefinition(toGraph(d.definition))).toEqual(d.definition);
  });

  test('a wire whose field fits reads it, and the field can be changed', () => {
    const at0 = { x: 0, y: 0 };
    let d: edits.GraphDoc = edits.addNode({ definition: def({}), layout: {} }, { op: 'Distance2.closest' }, at);
    d = edits.addNode(d, { op: 'Line2.new' }, at0);
    d = edits.connect(d, 'c:closest', 'c:line2', 'args.to');
    const line = () => d.definition.cells.at(-1)!.expr;
    expect(line()).toEqual({ op: 'Line2.new', args: { to: { of: { op: 'Distance2.closest' }, field: 'a' } } });
    expect(d.layout).toEqual({ 'c:line2': at0, 'c:line2@args.to.of': at });
    d = edits.setField(d, 'c:line2@args.to', 'b');
    expect(line()).toMatchObject({ args: { to: { field: 'b' } } });
    expect(ops.fittingParts('Cut2Sides', ['Polygon2']).map((path) => path.map(ops.partLabel).join(''))).toEqual([
      '.left.polygons',
      '.right.polygons',
    ]);
    expect(ops.fittingParts(['Coordinate'], 'Length')).toEqual([[{ index: 0 }]]);
    expect(ops.fittingParts('Vec2', 'Polygon2')).toEqual([]);
  });

  test('only what the value has is offered', () => {
    expect(readEntries('Coordinate')).toEqual([]);
    expect(readEntries('Vec2').every((e) => e.group === 'Methods')).toBe(true);
    expect(readEntries('Distance2Result').map((e) => e.label)).toEqual(['.distance', '.a', '.b']);
    // Beside everything else, for a selected node: its fields only.
    expect(fieldEntries('Boolean2Result').map((e) => e.label)).toContain('.polygons');
    expect(fieldEntries('Vec2')).toEqual([]);
  });
});

describe('clusters', () => {
  const same = (a: Definition, b: Definition) => expect(evaluate(a).outputs).toEqual(evaluate(b).outputs);

  test('selected nodes become a function; wires coming in become its params; the outputs stay the same', () => {
    const before = starter('line');
    const made = edits.makeCluster({ definition: before, layout: {} }, ['i:t', 'c:line', 'c:line@args.from']);
    expect(made.definition.functions).toEqual([
      {
        name: 'cluster',
        params: [{ name: 'to', type: 'Vec2' }],
        body: { op: 'Line2.new', args: { from: { op: 'Vec2.new', args: { x: -2, y: -1 } }, to: { ref: 'to' } } },
      },
    ]);
    expect(made.definition.cells[0]!.expr).toEqual({
      call: 'cluster',
      args: { to: { op: 'Vec2.new', args: { x: 3, y: 2 } } },
    });
    expect(checkDefinition(made.definition).issues).toEqual([]);
    same(made.definition, before);
  });

  test('selected cells are folded in; inputs and other cells become params', () => {
    const before = starter('wobbly-ring');
    const made = edits.makeCluster({ definition: before, layout: {} }, ['c:kept', 'c:kept@items']);
    expect(made.definition.functions.at(-1)!.params).toEqual([
      { name: 'ring', type: 'Vec2[]' },
      { name: 'cut', type: 'Coordinate' },
    ]);
    same(made.definition, before);
    const star = starter('star');
    // The star cell with every node inside it, and the outer circle it uses.
    const keys = toGraph(star)
      .nodes.map((n) => n.key)
      .filter((k) => k === 'c:outer' || k.startsWith('c:star'));
    const two = edits.makeCluster({ definition: star, layout: {} }, keys);
    expect(two.definition.cells.map((c) => c.name)).toEqual(['inner', 'star', 'area']);
    same(two.definition, star);
  });

  test('a selection with more than one result, or a cell used elsewhere, is refused', () => {
    expect(() => edits.makeCluster({ definition: starter('star'), layout: {} }, ['c:outer', 'c:inner'])).toThrow(
      'one result',
    );
    expect(() =>
      edits.makeCluster({ definition: starter('line'), layout: {} }, ['c:line@args.from', 'c:point']),
    ).toThrow('one result');
  });

  test('dissolving puts the body back; params can be added, renamed, retyped and removed', () => {
    const before = starter('line');
    let d: edits.GraphDoc = edits.makeCluster({ definition: before, layout: {} }, ['c:line', 'c:line@args.from']);
    d = edits.renameClusterParam(d, 'cluster', 'to', 'end');
    expect(d.definition.cells[0]!.expr).toMatchObject({ call: 'cluster', args: { end: {} } });
    d = edits.addClusterParam(d, 'cluster', 'Length');
    expect(d.definition.functions[0]!.params.map((p) => p.name)).toEqual(['end', 'x']);
    d = edits.setClusterParamType(d, 'cluster', 'x', 'Coordinate');
    d = edits.removeClusterParam(d, 'cluster', 'x');
    d = edits.renameCluster(d, 'cluster', 'segment');
    expect(d.definition.cells[0]!.expr).toMatchObject({ call: 'segment' });
    const back = edits.dissolveCluster(d, 'segment');
    expect(back.definition).toEqual(before);
  });

  test('a node dragged out of an input goes into it, also inside a cluster', () => {
    const d = edits.insertNode(
      { definition: starter('wobbly-ring'), layout: {} },
      'f:onRing@args.theta',
      'args.0',
      { math: 'sin', args: [0] },
      { x: 5, y: 5 },
    );
    const onRing = d.definition.functions[0]!;
    expect((onRing.body as unknown as { args: { theta: { args: unknown[] } } }).args.theta.args[0]).toEqual({
      math: 'sin',
      args: [0],
    });
    expect(d.layout).toEqual({ 'f:onRing@args.theta.args.0': { x: 5, y: 5 } });
  });
});

describe('the node search', () => {
  const all = paletteEntries(starter('wobbly-ring'), []);
  test('a name that is the query comes first; every word must match', () => {
    expect(searchPalette(all, 'sin', 1)[0]!.label).toBe('sin(x)');
    expect(searchPalette(all, 'circle2 new', 1)[0]!.label).toBe('new Circle2');
    expect(searchPalette(all, 'onRing')[0]).toMatchObject({ group: 'Clusters', expr: { call: 'onRing' } });
    expect(searchPalette(all, 'map').some((e) => e.group === 'Lists')).toBe(true);
    expect(searchPalette(all, 'zzzz')).toEqual([]);
  });
  test('the name of a thing finds how to make it, then what else has that name', () => {
    const labels = (query: string) => searchPalette(all, query, 3).map((e) => e.label);
    expect(labels('circle')[0]).toBe('new Circle2');
    expect(labels('vec')[0]).toBe('new Vec2');
    expect(labels('polygon')[0]).toBe('new Polygon2');
    expect(labels('polygon')[1]).toMatch(/^Polygon2\.from/);
    expect(labels('area').every((label) => label.endsWith('.area()'))).toBe(true);
  });
  test('every entry is found by its own label', () => {
    for (const entry of all) expect(searchPalette(all, entry.label, Infinity)).toContain(entry);
    expect(searchPalette(all, 'polygon2.fromcircle2', 1)[0]!.label).toBe('Polygon2.fromCircle2');
    expect(searchPalette(all, 'input: length', 1)[0]!.label).toBe('input: Length');
    expect(searchPalette(all, 'x + y', 1)[0]!.label).toBe('x + y');
  });
  test('a method starts with its number arguments set, and waits for its value', () => {
    expect(freshOp('Vec2.scale')).toEqual({ op: 'Vec2.scale', args: { factor: 1 } });
    expect(freshOp('Vec2.add')).toEqual({ op: 'Vec2.add' });
  });
  test('an operation that makes something starts without an error', () => {
    const makers = operations.filter((op) => op.static || op.member === 'new');
    const failing = makers.filter((op) => {
      const definition = def({ cells: [{ name: 'a', expr: freshOp(op.id) }] });
      const { issues } = checkDefinition(definition);
      return issues.length > 0 || 'error' in evaluate(definition).cells.get('a')!;
    });
    // Lists start empty (a point in them is a node each), and two take an object no literal stands for.
    expect(failing.map((op) => op.id).sort()).toEqual([
      'Aabb2.fromPointList',
      'Aabb2.fromPoints',
      'Aabb2.union',
      'ArcPolygon2.fromSegments',
      'ArcPolygon2.new',
      'ArcPolyline2.fromSegments',
      'ArcPolyline2.new',
      'Axis.custom',
      'GridPolygon2.new',
      'GridPolyline2.new',
      'GridRectangle2.fromVertices',
      'Interval2.union',
      'Line2.closestToPointForSegments',
      'Line2.definitionOf',
      'Line2.evaluateAtLength',
      'Polygon2.new',
      'Polyline2.new',
      'RectilinearGrid2.detect',
      'RectilinearGrid2.fromPolygons',
      'RectilinearGrid2.fromVertices',
      'Vec2.center',
    ]);
  });
  test('wiring over a starting value replaces it; one that was edited stays as a cell', () => {
    const at = { x: 0, y: 0 };
    let d: edits.GraphDoc = edits.addNode({ definition: def({}), layout: {} }, freshOp('Line2.new'), at);
    const to = 'c:line2@args.to';
    d = { ...d, layout: { ...d.layout, [to]: { x: -260, y: 90 } } };
    d = edits.addInputNode(d, 'Vec2', at);
    const wired = edits.connect(d, 'i:input', 'c:line2', 'args.to');
    expect(wired.definition.cells).toHaveLength(1);
    expect(wired.layout[to]).toBeUndefined();
    const edited = edits.setNodeLiteral(d, to, { value: { type: 'Vec2', x: 7, y: 7 } });
    expect(edits.connect(edited, 'i:input', 'c:line2', 'args.to').definition.cells).toHaveLength(2);
  });
  test('the values of a node keep their places when it is wired in, and when it gets a name', () => {
    const at = { x: 0, y: 0 };
    let d: edits.GraphDoc = edits.addNode({ definition: def({}), layout: {} }, freshOp('Circle2.new'), at);
    d = edits.addNode(d, freshOp('Polygon2.fromCircle2'), at);
    d = { ...d, layout: { ...d.layout, 'c:circle2@args.center': { x: -260, y: 90 } } };
    d = edits.connect(d, 'c:circle2', 'c:fromCircle2', 'args.circle');
    expect(d.layout['c:fromCircle2@args.circle.args.center']).toEqual({ x: -260, y: 90 });
    d = edits.nameNode(d, 'c:fromCircle2@args.circle', 'disc');
    expect(d.layout['c:disc@args.center']).toEqual({ x: -260, y: 90 });
    expect(Object.keys(d.layout).sort()).toEqual(['c:disc', 'c:disc@args.center', 'c:fromCircle2']);
  });
  test('Raw starts an operation with the same values, names in scope first', () => {
    const changed = ops.changeOp(undefined, 'Polygon2.fromCircle2', [], () => 'unknown');
    expect(changed).toEqual(freshOp('Polygon2.fromCircle2'));
    const scope = [{ name: 'c', type: 'Circle2' }] as unknown as Parameters<typeof ops.changeOp>[2];
    expect(ops.changeOp(undefined, 'Polygon2.fromCircle2', scope, () => 'unknown')).toMatchObject({
      args: { circle: { ref: 'c' }, segments: 16 },
    });
  });
});

describe('touch: what the toolbar offers, and double taps', () => {
  const graph = toGraph(starter('wobbly-ring'));

  test('one node: delete, name, output, and open when it calls a cluster', () => {
    expect(selectionActions(graph, ['c:ring'], null)).toMatchObject({
      kind: 'node',
      canDelete: true,
      canName: true,
      canOutput: true,
      open: 'onRing',
    });
    expect(selectionActions(graph, ['i:points'], null)).toMatchObject({ canName: true, canOutput: false });
    // A cluster's own params and output are changed in the cluster's tools, not deleted.
    expect(selectionActions(graph, ['f:onRing#i'], null)).toMatchObject({ canDelete: false, canName: true });
    expect(selectionActions(graph, [outKey('onRing')], null)).toMatchObject({ canDelete: false, canName: false });
  });

  test('several nodes: make a cluster (main canvas only); a wire: remove it; nothing: nothing', () => {
    expect(selectionActions(graph, ['c:kept', 'c:kept@items'], null)).toMatchObject({
      kind: 'nodes',
      canCluster: true,
    });
    expect(selectionActions(graph, ['f:onRing@', 'f:onRing@self'], null).canCluster).toBe(false);
    expect(selectionActions(graph, [], 'c:outline:args.vertices')).toMatchObject({ kind: 'edge', canDelete: true });
    expect(selectionActions(graph, [], null).kind).toBe('none');
  });

  test('a double tap: close in time and place, measured by the events themselves', () => {
    const first = { time: 1000, x: 10, y: 10 };
    expect(isDoubleTap(first, { time: 1250, x: 14, y: 12 })).toBe(true);
    expect(isDoubleTap(first, { time: 1500, x: 10, y: 10 })).toBe(false);
    expect(isDoubleTap(first, { time: 1100, x: 80, y: 10 })).toBe(false);
    expect(isDoubleTap(null, first)).toBe(false);
  });
});

describe('starting clusters', () => {
  test('one node can be made a cluster too', () => {
    const graph = toGraph(starter('line'));
    expect(selectionActions(graph, ['c:line'], null).canCluster).toBe(true);
    expect(selectionActions(graph, ['i:t'], null).canCluster).toBe(false);
  });
  test('+ cluster: an empty one to fill, whose result is its param', () => {
    const made = edits.newCluster({ definition: starter('line'), layout: {} });
    expect(made.name).toBe('cluster');
    expect(made.definition.functions.at(-1)).toEqual({
      name: 'cluster',
      params: [{ name: 'x', type: 'Coordinate' }],
      body: { ref: 'x' },
    });
    expect(edits.newCluster(made).name).toBe('cluster2');
  });
});

describe('browsing the node search without typing', () => {
  const all = paletteEntries(starter('wobbly-ring'), []);
  const favourites = ['Vec2.new', 'Circle2.new'];
  const groupsOf = (list: { group: string }[]) => [...new Set(list.map((e) => e.group))];

  test('an empty search shows every small group, and only the favourite operations', () => {
    const { entries, moreOperations } = browsePalette(all, '', null, favourites);
    // Lists come right after the clusters, so generate is in view as the search opens.
    expect(groupsOf(entries)).toEqual([
      'Clusters',
      'Lists',
      'Math',
      'Logic',
      'Random',
      'Values',
      'Inputs',
      'Operations',
    ]);
    expect(entries.filter((e) => e.group === 'Operations').map((e) => e.label)).toEqual(['new Circle2', 'new Vec2']);
    expect(moreOperations).toBeGreaterThan(400);
  });

  test('a group shows in full; a query narrows within it', () => {
    const math = browsePalette(all, '', 'Math', favourites).entries;
    expect(math.every((e) => e.group === 'Math')).toBe(true);
    expect(math.map((e) => e.label)).toEqual(expect.arrayContaining(['sin(x)', 'atan2(y, x)', 'log10(x)', 'x + y']));
    expect(math.length).toBe(all.filter((e) => e.group === 'Math').length);
    expect(browsePalette(all, 'log', 'Math', favourites).entries.map((e) => e.label)).toEqual(['log2(x)', 'log10(x)']);
    expect(browsePalette(all, '', 'Operations', favourites).entries.length).toBe(
      all.filter((e) => e.group === 'Operations').length,
    );
  });
});

describe('list nodes that call a cluster', () => {
  const empty = def({});
  const doc = { definition: empty, layout: {} };

  test('the search offers generate, map, filter and sort with no cluster yet', () => {
    const callbacks = paletteEntries(empty, [])
      .filter((e) => 'callback' in e)
      .map((e) => ('callback' in e ? e.callback : ''));
    expect(callbacks).toEqual(['generate', 'map', 'filter', 'sort']);
    expect(searchPalette(paletteEntries(empty, []), 'generator')[0]).toMatchObject({ callback: 'generate' });
  });

  test('picking generate with no cluster makes one it can call, and the result draws 8 points', () => {
    const made = edits.withCallback(doc, 'generate');
    expect(made.fn).toBe('point');
    const added = edits.addNode(made, made.expr, { x: 0, y: 0 });
    expect(checkDefinition(added.definition).issues).toEqual([]);
    const name = added.definition.cells[0]!.name;
    expect(evaluate(added.definition).cells.get(name)).toMatchObject({ value: { length: 8 } });
  });

  test('an existing cluster of the right shape is reused', () => {
    const once = edits.withCallback(doc, 'map');
    const twice = edits.withCallback(once, 'map');
    expect(twice.fn).toBe(once.fn);
    expect(twice.definition.functions).toHaveLength(1);
    expect(edits.withCallback(twice, 'sort').definition.functions).toHaveLength(2);
  });

  test('a list node can call another cluster', () => {
    const made = edits.withCallback(doc, 'generate');
    const d = edits.newCluster(edits.addNode(made, made.expr, { x: 0, y: 0 }));
    const next = edits.setNodeFn(d, 'c:generate', 'cluster');
    expect(next.definition.cells[0]!.expr).toMatchObject({ list: 'generate', fn: 'cluster' });
    expect(toDefinition(toGraph(next.definition))).toEqual(next.definition);
  });
});
