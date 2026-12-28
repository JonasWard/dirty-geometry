/**
 * Edits made in the node view, as edits of the definition (it stays the only truth) plus the layout, whose keys move
 * with the nodes they place. Each edit takes and returns `{ definition, layout }` and throws, with a message for the
 * viewer, when it cannot be made.
 *
 * Named nodes (inputs, cells, params) can feed many ports; an anonymous node feeds one. So wiring an anonymous node a
 * second time makes it a cell, and a cell the viewer added (its name still automatic) that ends up feeding exactly one
 * port goes back inside that port: the rule the migration from version 3 uses, applied when a wire is drawn.
 */
import type { Cell, Definition, Expr, Fn } from '@dirty-geometry/vec2-recording/definition';
import { setAt, walk, type ExprPath } from '@dirty-geometry/vec2-recording/expr';
import {
  assignable,
  checkDefinition,
  parseTypeName,
  typeName,
  typer,
  type Analysis,
} from '@dirty-geometry/vec2-recording/schema/typing';
import { operationById, type Type } from '@dirty-geometry/vec2-recording/schema/schema';
import { defaultLiteral, startArgs } from '../defaults';
import { canvasOf, isInline, nodeKey, toGraph, type Graph, type GraphNode, type Owner, type Port } from './graph';
import { moveItemsLayout, remapLayout, wrapLayout, type Layout, type Point } from './layout';
import * as ops from './ops';

export type GraphDoc = { definition: Definition; layout: Layout };

export class GraphEditError extends Error {
  override name = 'GraphEditError';
}
const fail = (message: string): never => {
  throw new GraphEditError(message);
};

const exprAt = (definition: Definition, owner: Owner, path: ExprPath): Expr | undefined => {
  const root =
    owner.kind === 'cell'
      ? definition.cells.find((c) => c.name === owner.name)?.expr
      : definition.functions.find((f) => f.name === owner.name)?.body;
  return path.reduce<any>((e, key) => (e === undefined || e === null ? undefined : e[key]), root);
};
const setIn = (definition: Definition, owner: Owner, path: ExprPath, value: Expr | undefined): Definition =>
  owner.kind === 'cell'
    ? ops.setCellExpr(definition, owner.name, path, value)
    : ops.setFunctionBody(definition, owner.name, path, value);
/** Takes out what is at `path`: an argument becomes empty; a list closes up, its later nodes keeping their places. */
function takeOut(doc: GraphDoc, owner: Owner, path: ExprPath): GraphDoc {
  const index = path.at(-1);
  const list = path.slice(0, -1);
  const inList = typeof index === 'number' && Array.isArray(exprAt(doc.definition, owner, list));
  return {
    definition: setIn(doc.definition, owner, path, undefined),
    layout: inList
      ? moveItemsLayout(doc.layout, itemKeys(owner, list), (i) => (i === index ? undefined : i > index ? i - 1 : i))
      : doc.layout,
  };
}
/** What the keys of a list's item nodes start with; the index follows. */
const itemKeys = (owner: Owner, list: ExprPath) => nodeKey(owner, [...list, 0]).slice(0, -1);
const cellIndex = (definition: Definition, name: string) => definition.cells.findIndex((c) => c.name === name);
const nodeOf = (graph: Graph, key: string): GraphNode => graph.byKey.get(key) ?? fail(`No node ${key}`);
const portOf = (node: GraphNode, key: string): Port =>
  node.inputs.find((p) => p.key === key) ?? fail(`${node.label} has no input ${key}`);
/** The name a wire from `node` stands for, when it is a named node. */
const nameOf = (node: GraphNode) => (node.kind === 'input' || node.kind === 'param' ? node.name : node.cell?.name);

/** Whether `cell` still has the name it was given automatically (`vec2`, `vec2_2`, `add3`). */
export function isAutoNamed(cell: Cell): boolean {
  const base = ops.nameFor(cell.expr);
  return cell.name === base || new RegExp(`^${base.replace(/[$]/g, '\\$')}_?\\d+$`).test(cell.name);
}
/** How many times `name` is used (`{ ref }`) in the cells. */
export function usesOf(definition: Definition, name: string): number {
  let n = 0;
  for (const cell of definition.cells)
    for (const { expr } of walk(cell.expr))
      if (expr && typeof expr === 'object' && 'ref' in expr && expr.ref === name) n++;
  return n;
}
/** The cells `name` uses, directly or through other cells. */
function dependencies(definition: Definition, name: string, seen = new Set<string>()): Set<string> {
  const cell = definition.cells.find((c) => c.name === name);
  if (!cell) return seen;
  for (const { expr } of walk(cell.expr))
    if (
      expr &&
      typeof expr === 'object' &&
      'ref' in expr &&
      !seen.has(expr.ref) &&
      cellIndex(definition, expr.ref) >= 0
    ) {
      seen.add(expr.ref);
      dependencies(definition, expr.ref, seen);
    }
  return seen;
}

/** The type of the value a node gives (for checking wires). */
export function nodeType(definition: Definition, analysis: Analysis, node: GraphNode): Type {
  if (node.kind === 'input' || node.kind === 'param') {
    try {
      return parseTypeName(node.type!);
    } catch {
      return 'unknown';
    }
  }
  if (node.cell) return analysis.refs.get(node.cell.name) ?? 'unknown';
  if (!node.owner || node.expr === undefined) return 'unknown';
  const refs =
    node.owner.kind === 'cell'
      ? analysis.refs
      : new Map(
          (definition.functions.find((f) => f.name === node.owner!.name)?.params ?? []).map((p) => [
            p.name,
            parseTypeName(p.type),
          ]),
        );
  return typer([], 'cell', '').typeOf(node.expr, { refs, fns: analysis.fns });
}

/**
 * Makes the anonymous node `key` a cell of its own (named `name`, or after what it holds), right before the cell it
 * sits in, and leaves a `{ ref }` in its place. Only nodes in cells: a function body has no cells.
 */
export function promote(doc: GraphDoc, key: string, name?: string): { doc: GraphDoc; name: string } {
  const graph = toGraph(doc.definition);
  const node = nodeOf(graph, key);
  if (node.cell) return { doc, name: node.cell.name };
  if (node.owner?.kind !== 'cell') fail('Inside a cluster a node cannot be named: make it a param of the cluster');
  const expr = exprAt(doc.definition, node.owner!, node.path)!;
  const owner = node.owner!.name;
  const cellName = name ?? ops.freeName(doc.definition, ops.nameFor(expr));
  let definition = ops.addCell(doc.definition, expr, { name: cellName });
  definition = ops.moveCell(definition, cellName, cellIndex(definition, owner));
  definition = setIn(definition, node.owner!, node.path, { ref: cellName });
  return { doc: { definition, layout: remapLayout(doc.layout, key, `c:${cellName}`) }, name: cellName };
}

/** Why a wire from `source` into `port` of `target` cannot be drawn, or `undefined` when it can. */
export function connectProblem(
  doc: GraphDoc,
  analysis: Analysis,
  graph: Graph,
  sourceKey: string,
  targetKey: string,
  portKey: string,
): string | undefined {
  const source = graph.byKey.get(sourceKey);
  const target = graph.byKey.get(targetKey);
  if (!source || !target) return 'That node is gone';
  const port = target.inputs.find((p) => p.key === portKey);
  if (!port) return `${target.label} has no input ${portKey}`;
  if (source.kind === 'out') return 'A cluster output has no result to wire';
  if (source.canvas !== target.canvas) return 'Wires stay on one canvas';
  // A loop: the target sits inside the source, or the source's cell needs the target's cell.
  if (sourceKey === targetKey || targetKey.startsWith(`${sourceKey}@`) || targetKey.startsWith(`${sourceKey}.`))
    return 'That wire would make a loop';
  if (source.owner?.kind === 'cell' && target.owner?.kind === 'cell') {
    const from = source.owner.name;
    if (from !== target.owner.name && dependencies(doc.definition, from).has(target.owner.name))
      return 'That wire would make a loop';
  }
  if (source.kind === 'input' && target.owner?.kind === 'function') return 'A cluster sees only its own params';
  const type = nodeType(doc.definition, analysis, source);
  if (!assignable(type, port.slot) && !ops.fittingParts(type, port.slot).length)
    return `${source.label} gives ${typeName(type)}; ${port.label} takes ${typeName(port.slot)}`;
  return undefined;
}

/**
 * Cells moved so `name` (and the cells it needs) come before `before`, keeping their order; the definition when
 * they already do.
 */
function hoist(definition: Definition, name: string, before: string): Definition {
  const at = cellIndex(definition, before);
  if (cellIndex(definition, name) < at) return definition;
  const needed = new Set([name, ...dependencies(definition, name)]);
  const moved = definition.cells.filter((c, i) => i > at && needed.has(c.name));
  const rest = definition.cells.filter((c) => !moved.includes(c));
  const index = rest.findIndex((c) => c.name === before);
  return { ...definition, cells: [...rest.slice(0, index), ...moved, ...rest.slice(index)] };
}

/** Whether a port still holds what it was started with: an empty list, its type's default, or an item copied from the one before. */
function isPlaceholder(definition: Definition, target: GraphNode, port: Port): boolean {
  const path = [...target.path, ...port.path];
  const held = JSON.stringify(exprAt(definition, target.owner!, path));
  if (held === '[]' || held === JSON.stringify(defaultLiteral(port.slot))) return true;
  const op = target.kind === 'op' ? operationById.get((target.expr as { op: string }).op) : undefined;
  if (op && port.path[0] === 'args' && held === JSON.stringify(startArgs(op)[port.path[1]!])) return true;
  const index = path.at(-1);
  if (!port.item || typeof index !== 'number' || index === 0) return false;
  return held === JSON.stringify(exprAt(definition, target.owner!, [...path.slice(0, -1), index - 1]));
}

/** Wires `source` into `port` of `target`, or the first field or item of it that fits. What the port held before keeps its node (as a cell of its own). */
export function connect(doc: GraphDoc, sourceKey: string, targetKey: string, portKey: string): GraphDoc {
  const analysis = checkDefinition(doc.definition);
  let graph = toGraph(doc.definition);
  const problem = connectProblem(doc, analysis, graph, sourceKey, targetKey, portKey);
  if (problem) fail(problem);
  let target = nodeOf(graph, targetKey);
  let port = portOf(target, portKey);
  // What the port holds now stays on the canvas: an anonymous node there becomes a cell.
  const held = graph.edges.find((e) => e.target === targetKey && e.port === portKey);
  if (held && !nameOf(nodeOf(graph, held.source)) && target.owner?.kind === 'cell' && held.source !== sourceKey) {
    // What it was started with goes, its place too: the node wired in may take over its key.
    if (isPlaceholder(doc.definition, target, port)) doc = { ...doc, layout: dropLayout(doc.layout, held.source) };
    else doc = promote(doc, held.source).doc;
    graph = toGraph(doc.definition);
  }
  let source = nodeOf(graph, sourceKey);
  const type = nodeType(doc.definition, analysis, source);
  const parts = assignable(type, port.slot) ? [] : ops.fittingParts(type, port.slot)[0]!;
  let value: Expr;
  if (nameOf(source)) value = { ref: nameOf(source)! };
  else if (source.owner?.kind === 'cell') {
    // An anonymous node feeding a second port becomes a cell.
    const promoted = promote(doc, sourceKey);
    doc = promoted.doc;
    value = { ref: promoted.name };
  } else value = exprAt(doc.definition, source.owner!, source.path)!; // inside a cluster: a copy
  graph = toGraph(doc.definition);
  target = nodeOf(graph, targetKey);
  port = portOf(target, portKey);
  let definition = doc.definition;
  const ref = typeof value === 'object' && value && 'ref' in value ? value.ref : undefined;
  if (ref && target.owner?.kind === 'cell' && cellIndex(definition, ref) >= 0)
    definition = hoist(definition, ref, target.owner.name);
  definition = setIn(
    definition,
    target.owner ?? fail('That input cannot be wired'),
    [...target.path, ...port.path],
    ops.readParts(value, parts),
  );
  return foldIn(
    { definition, layout: doc.layout },
    ref,
    nodeKey(target.owner!, [...target.path, ...port.path, ...parts.map(() => 'of')]),
  );
}

/** The layout without node `key` and the nodes inside it. */
const dropLayout = (layout: Layout, key: string): Layout =>
  Object.fromEntries(Object.entries(layout).filter(([k]) => k !== key && !k.startsWith(`${key}.`)));

/** A cell the viewer added (`name`) that now feeds one port goes back inside it, as the node `key`. */
function foldIn(doc: GraphDoc, name: string | undefined, key: string): GraphDoc {
  const cell = name ? doc.definition.cells.find((c) => c.name === name) : undefined;
  if (!cell || cell.output || cell.type !== undefined || !isAutoNamed(cell) || usesOf(doc.definition, cell.name) !== 1)
    return doc;
  return {
    definition: ops.removeCell(doc.definition, cell.name),
    layout: remapLayout(doc.layout, `c:${cell.name}`, key),
  };
}

/** What can be read off the value of node `key`: its fields and items. */
export function partsOfNode(definition: Definition, analysis: Analysis, graph: Graph, key: string): ops.Part[] {
  const node = graph.byKey.get(key);
  return node && node.kind !== 'out' ? ops.partsOf(nodeType(definition, analysis, node)) : [];
}

/**
 * A new node at `position` that reads from node `sourceKey` (a field, an item, a method call): `make` writes it
 * around the source. On the main canvas; in a cluster, which is one expression, a wire is read with {@link readPort}.
 */
export function readFrom(
  doc: GraphDoc,
  sourceKey: string,
  make: (source: Expr) => Expr,
  position: Point,
): GraphDoc & { key: string } {
  const source = nodeOf(toGraph(doc.definition), sourceKey);
  if (source.canvas !== 'main') fail('In a cluster, wire it into an input first, then select the wire to read a field');
  let name = nameOf(source);
  if (!name) ({ doc, name } = promote(doc, sourceKey));
  const added = addNode(doc, make({ ref: name! }), position);
  const path = [...walk(added.definition.cells.at(-1)!.expr)].find(
    ({ expr }) => expr && typeof expr === 'object' && 'ref' in expr && expr.ref === name,
  )!.path;
  const cell = added.key.slice(2);
  return { ...foldIn(added, name, nodeKey({ kind: 'cell', name: cell }, path)), key: added.key };
}

/** Reads a field or an item off what is wired into `portKey`, between the wire's two ends. */
export function readPort(doc: GraphDoc, targetKey: string, portKey: string, part: ops.Part): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  if (!target.owner) fail('That wire cannot be read');
  const path = [...target.path, ...port.path];
  const value = exprAt(doc.definition, target.owner!, path);
  if (value === undefined) fail('Nothing is wired in there');
  const owner = `${target.owner!.kind === 'cell' ? 'c' : 'f'}:${target.owner!.name}`;
  return {
    definition: setIn(doc.definition, target.owner!, path, { of: value!, ...part }),
    layout: wrapLayout(doc.layout, owner, path.join('.')),
  };
}
/** Which field a field node (`.polygons`) reads. */
export function setField(doc: GraphDoc, key: string, field: string): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if (node.kind !== 'part' || !node.owner) fail(`${node.label} reads no field`);
  return { ...doc, definition: setIn(doc.definition, node.owner!, [...node.path, 'field'], field) };
}
/** Which item an item node (`[0]`) reads. */
export function setIndex(doc: GraphDoc, key: string, index: number): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if (node.kind !== 'part' || !node.owner) fail(`${node.label} reads no item`);
  const at = Math.max(0, Math.round(index));
  return { ...doc, definition: setIn(doc.definition, node.owner!, [...node.path, 'index'], at) };
}

/** Removes the wire into `port` of `target`; an anonymous node it came from stays, as a cell of its own. */
export function disconnect(doc: GraphDoc, targetKey: string, portKey: string): GraphDoc {
  const graph = toGraph(doc.definition);
  const target = nodeOf(graph, targetKey);
  const port = portOf(target, portKey);
  const edge = graph.edges.find((e) => e.target === targetKey && e.port === portKey);
  if (edge && !nameOf(nodeOf(graph, edge.source)) && target.owner?.kind === 'cell') doc = promote(doc, edge.source).doc;
  if (!target.owner) return doc;
  return takeOut(doc, target.owner, [...target.path, ...port.path]);
}

/** Puts a literal on a port (Grasshopper's persistent data), or clears it (`undefined`). */
export function setPortLiteral(doc: GraphDoc, targetKey: string, portKey: string, literal: Expr | undefined): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  if (literal !== undefined && !isInline(literal)) fail('Only a number, text, true or false sits on a port');
  if (target.kind === 'literal' && target.owner)
    return { ...doc, definition: setIn(doc.definition, target.owner, target.path, literal ?? null) };
  return { ...doc, definition: setIn(doc.definition, target.owner!, [...target.path, ...port.path], literal) };
}
/** Puts an expression typed into a number field (`pi/2`) in the number's place: on a port, or a value node's own. */
export function setExpression(doc: GraphDoc, key: string, portKey: string | undefined, expr: Expr): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if (!node.owner) fail('That number cannot be an expression');
  const path = portKey === undefined ? node.path : [...node.path, ...portOf(node, portKey).path];
  return { ...doc, definition: setIn(doc.definition, node.owner!, path, expr) };
}
/** A value node's own value: a literal (a number panel) or a stored shape. */
export function setNodeLiteral(doc: GraphDoc, key: string, literal: Expr): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if ((node.kind !== 'literal' && node.kind !== 'value') || !node.owner)
    fail('Only a value node holds a value of its own');
  return { ...doc, definition: setIn(doc.definition, node.owner!, node.path, literal) };
}

/** One more item for a list, or for a rest parameter (`points[2]`): a copy of the last, or its type's default. */
export function addItem(doc: GraphDoc, targetKey: string, rest?: string): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  if (!target.owner) fail('That node takes no more items');
  const path = rest === undefined ? target.path : [...target.path, 'args', rest];
  const value = exprAt(doc.definition, target.owner!, path);
  const list = Array.isArray(value) ? value : [];
  const port = target.inputs.find((p) => p.restOf === rest);
  // An empty rest parameter's one port stands for the whole list.
  const type = rest === undefined ? target.itemType : port?.item ? port.slot : ops.itemOf(port?.slot ?? 'unknown');
  const item = ops.nextItem(list, type ?? 'unknown');
  return { ...doc, definition: setIn(doc.definition, target.owner!, path, [...list, item]) };
}
/** Takes item `portKey` out of a list or a rest parameter, with what it holds. */
export function removeItem(doc: GraphDoc, targetKey: string, portKey: string): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  if (!port.item || !target.owner) fail(`${port.label} is not an item`);
  return takeOut(doc, target.owner!, [...target.path, ...port.path]);
}
/** Moves item `portKey` of a list or a rest parameter one place up (`by` −1) or down (1); its nodes go with it. */
export function moveItem(doc: GraphDoc, targetKey: string, portKey: string, by: -1 | 1): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  const path = [...target.path, ...port.path];
  const [from, list] = [path.at(-1), path.slice(0, -1)];
  const items = target.owner && exprAt(doc.definition, target.owner, list);
  if (!port.item || typeof from !== 'number' || !Array.isArray(items)) return fail(`${port.label} is not an item`);
  const to = from + by;
  if (to < 0 || to >= items.length) return doc;
  return {
    definition: setIn(doc.definition, target.owner!, list, ops.move(items, from, to)),
    layout: moveItemsLayout(doc.layout, itemKeys(target.owner!, list), (i) => (i === from ? to : i === to ? from : i)),
  };
}
/** Gives an empty port what its type starts with: a number, or an empty list to fill. */
export function startPort(doc: GraphDoc, targetKey: string, portKey: string): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  const start = defaultLiteral(port.slot);
  if (start === undefined || !target.owner) fail(`Wire a value into ${port.label}`);
  return { ...doc, definition: setIn(doc.definition, target.owner!, [...target.path, ...port.path], start) };
}

/** A new node at `position`: on the main canvas a cell of its own. */
export function addNode(doc: GraphDoc, expr: Expr, position: Point): GraphDoc & { key: string } {
  const definition = ops.addCell(doc.definition, expr);
  const name = definition.cells.at(-1)!.name;
  return { definition, layout: { ...doc.layout, [`c:${name}`]: position }, key: `c:${name}` };
}
/** A copy of node `key`, with what goes into it, a little below; a copy is a cell of its own (or an input). */
export function duplicateNode(doc: GraphDoc, key: string): GraphDoc & { key: string } {
  const node = nodeOf(toGraph(doc.definition), key);
  if (node.canvas !== 'main') fail('A cluster is one expression: add to it by dragging from an input');
  const from = doc.layout[key];
  const position = from && { x: from.x + 40, y: from.y + 60 };
  if (node.kind !== 'input' && !node.cell) return addNode(doc, node.expr!, position ?? { x: 0, y: 0 });
  const name = nameOf(node)!;
  const input = node.kind === 'input';
  const definition = input ? ops.duplicateInput(doc.definition, name) : ops.duplicateCell(doc.definition, name);
  const list = input ? definition.inputs : definition.cells;
  const copy = `${input ? 'i' : 'c'}:${list[list.findIndex((b) => b.name === name) + 1]!.name}`;
  return { definition, layout: position ? { ...doc.layout, [copy]: position } : doc.layout, key: copy };
}
/** A new input at `position`. */
export function addInputNode(doc: GraphDoc, type: string, position: Point): GraphDoc & { key: string } {
  const definition = ops.addInput(doc.definition, type);
  const name = definition.inputs.at(-1)!.name;
  return { definition, layout: { ...doc.layout, [`i:${name}`]: position }, key: `i:${name}` };
}

/** The document with every `{ ref: name }` in the cells taken out (an argument left out, a list item dropped). */
function withoutRefs(doc: GraphDoc, name: string): GraphDoc {
  for (const cell of doc.definition.cells) {
    const paths = [...walk(cell.expr)]
      .filter(({ expr }) => expr && typeof expr === 'object' && 'ref' in expr && expr.ref === name)
      .map(({ path }) => path)
      .reverse(); // deepest and last first, so list indices stay right
    for (const path of paths) doc = takeOut(doc, { kind: 'cell', name: cell.name }, path);
  }
  return doc;
}

/** Deletes a node: its wires go, the ports it fed become empty. An input's value stays where it was used. */
export function deleteNode(doc: GraphDoc, key: string): GraphDoc {
  const graph = toGraph(doc.definition);
  const node = nodeOf(graph, key);
  const layout = Object.fromEntries(
    Object.entries(doc.layout).filter(([k]) => k !== key && !k.startsWith(`${key}@`) && !k.startsWith(`${key}.`)),
  );
  if (node.kind === 'input') return { definition: ops.removeInput(doc.definition, node.name!), layout };
  if (node.kind === 'param' || node.kind === 'out') fail('Change a cluster’s params in the cluster itself');
  if (node.cell) {
    const name = node.cell.name;
    const definition = {
      ...doc.definition,
      cells: doc.definition.cells.filter((c) => c.name !== name),
    };
    return withoutRefs({ definition, layout }, name);
  }
  return takeOut({ definition: doc.definition, layout }, node.owner!, node.path);
}

/** Names a node: an anonymous one becomes a cell; a cell or an input is renamed. */
export function nameNode(doc: GraphDoc, key: string, name: string): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if (node.kind === 'input' || node.cell) {
    const from = node.kind === 'input' ? node.name! : node.cell!.name;
    const prefix = node.kind === 'input' ? 'i:' : 'c:';
    return {
      definition: ops.rename(doc.definition, from, name),
      layout: remapLayout(doc.layout, `${prefix}${from}`, `${prefix}${name}`),
    };
  }
  return promote(doc, key, name).doc;
}

/** Marks a node as an output (a cell, with the type it has) or not. */
export function setOutput(doc: GraphDoc, key: string, output: boolean): GraphDoc {
  let name: string;
  ({ doc, name } = promote(doc, key));
  const analysis = checkDefinition(doc.definition);
  const type = ops.outputTypes(analysis.refs.get(name) ?? 'unknown')[0];
  if (output && !type) fail(`${name} has no type an output can have`);
  const cell = doc.definition.cells.find((c) => c.name === name)!;
  return {
    ...doc,
    definition: ops.setCell(
      doc.definition,
      name,
      output ? { output: true, type: cell.type ?? type } : { output: undefined },
    ),
  };
}

/** The types cell `name` can declare as an output, from what it holds (not from what it declares now). */
export function outputTypesOf(definition: Definition, analysis: Analysis, name: string): string[] {
  const cell = definition.cells.find((c) => c.name === name);
  if (!cell) return [];
  return ops.outputTypes(typer([], 'cell', name).typeOf(cell.expr, { refs: analysis.refs, fns: analysis.fns }));
}
/** The type an output declares: its own, or a wider one (`ops.outputTypes`). */
export const setOutputType = (doc: GraphDoc, name: string, type: string): GraphDoc => ({
  ...doc,
  definition: ops.setCell(doc.definition, name, { output: true, type }),
});

export { canvasOf };

// ---- clusters ----

/**
 * Makes the selected nodes (on the main canvas) a cluster: a new function whose body is what they compute, called
 * where their result was used. Wires coming in from outside become its params (one per input or cell, one per
 * unselected node feeding in); the selection must flow into one result.
 */
export function makeCluster(doc: GraphDoc, keys: readonly string[], name?: string): GraphDoc & { name: string } {
  const definition = doc.definition;
  const graph = toGraph(definition);
  const analysis = checkDefinition(definition);
  // Inputs stay outside (they become params), whether selected or not.
  keys = keys.filter((k) => nodeOf(graph, k).kind !== 'input');
  const selected = new Set(keys);
  const nodes = keys.map((k) => nodeOf(graph, k));
  if (nodes.length < 1) fail('Select the nodes to put in the cluster');
  if (nodes.some((n) => n.canvas !== 'main')) fail('A cluster is made from nodes on the main canvas');
  // The result: the one selected node whose value is used outside the selection (or used nowhere).
  const consumers = (key: string) => graph.edges.filter((e) => e.source === key).map((e) => e.target);
  const results = nodes.filter((n) => {
    const out = consumers(n.key);
    return out.length === 0 || out.some((t) => !selected.has(t));
  });
  if (results.length !== 1)
    fail(
      `Select nodes that flow into one result (${results.length ? results.map((n) => n.cell?.name ?? n.label).join(', ') : 'none'} give one each)`,
    );
  const result = results[0]!;

  const params: { name: string; type: string; arg: Expr; ref?: string }[] = [];
  const visited = new Set<string>();
  const used = new Set(definition.functions.map((f) => f.name));
  const paramName = (base: string) => {
    const clean = base.replace(/[^\w$]/g, '_').replace(/^(\d)/, '_$1') || 'x';
    let n = clean;
    for (let i = 2; params.some((p) => p.name === n); i++) n = `${clean}${i}`;
    return n;
  };
  const typeOfExpr = (e: Expr): string => {
    const type = typer([], 'cell', '').typeOf(e, { refs: analysis.refs, fns: analysis.fns });
    const text = typeName(nonNullType(type));
    if (type === 'unknown' || /unknown/.test(text)) fail('A value coming into the cluster has no known type');
    return text;
  };
  /** A param for a value from outside: the same name or expression shares one. */
  const param = (arg: Expr, base: string): Expr => {
    const key = JSON.stringify(arg);
    const existing = params.find((p) => JSON.stringify(p.arg) === key);
    if (existing) return { ref: existing.name };
    const p = { name: paramName(base), type: typeOfExpr(arg), arg };
    params.push(p);
    return { ref: p.name };
  };
  const cellOf = (n: string) => definition.cells.find((c) => c.name === n);
  function build(e: Expr, owner: Owner, path: ExprPath, label: string): Expr {
    if (isInline(e)) return e;
    if (typeof e === 'object' && e !== null && !Array.isArray(e) && 'ref' in e) {
      const cell = cellOf(e.ref);
      if (cell && selected.has(`c:${cell.name}`)) {
        visited.add(`c:${cell.name}`);
        return build(cell.expr, { kind: 'cell', name: cell.name }, [], cell.name);
      }
      return param(e, e.ref);
    }
    const key = nodeKey(owner, path);
    if (!selected.has(key)) return param(e, label);
    visited.add(key);
    const node = graph.byKey.get(key)!;
    let out: Expr = e;
    for (const port of node.inputs) {
      if (!port.filled) continue;
      const value = port.path.reduce<any>((x, k) => x?.[k], e);
      if (value === undefined) continue;
      out = setAt(out, port.path, build(value, owner, [...path, ...port.path], port.label));
    }
    return out;
  }
  const body = build(result.expr!, result.owner!, result.path, result.label);
  const missed = keys.filter((k) => !visited.has(k));
  if (missed.length)
    fail(`Select nodes that flow into one result (${missed.map((k) => nodeOf(graph, k).label).join(', ')} do not)`);

  const fnName = name ?? ops.freeName(definition, 'cluster');
  if (used.has(fnName)) fail(`${fnName} is already a cluster`);
  const call: Expr = params.length
    ? { call: fnName, args: Object.fromEntries(params.map((p) => [p.name, p.arg])) }
    : { call: fnName };
  let next: Definition = {
    ...definition,
    functions: [
      ...definition.functions,
      { name: fnName, params: params.map(({ name: n, type }) => ({ name: n, type })), body },
    ],
  };
  next = setIn(next, result.owner!, result.path, call);
  // The selected cells (other than the result's) are inside the cluster now.
  const inlined = nodes.filter((n) => n.cell && n.key !== result.key).map((n) => n.cell!.name);
  for (const cell of inlined) {
    if (usesOf(next, cell) > 0) fail(`${cell} is also used outside the selection`);
    next = { ...next, cells: next.cells.filter((c) => c.name !== cell) };
  }
  const layout = Object.fromEntries(
    Object.entries(doc.layout).filter(([k]) => k === result.key || !keys.some((s) => k === s || k.startsWith(`${s}@`))),
  );
  return { definition: next, layout, name: fnName };
}
const nonNullType = (type: Type): Type =>
  typeof type === 'object' && type !== null && !Array.isArray(type) && 'or' in type
    ? (() => {
        const rest = (type as { or: Type[] }).or.filter((t) => t !== 'null');
        return rest.length === 1 ? rest[0]! : { or: rest };
      })()
    : type;

/** Dissolves a cluster: each call gets its body back, with the arguments in place of the params. */
export function dissolveCluster(doc: GraphDoc, fn: string): GraphDoc {
  const layout = Object.fromEntries(
    Object.entries(doc.layout).filter(([k]) => !k.startsWith(`f:${fn}@`) && !k.startsWith(`f:${fn}#`)),
  );
  return { definition: ops.removeFunction(doc.definition, fn), layout };
}

/** Renames a cluster (and every call of it). */
export function renameCluster(doc: GraphDoc, from: string, to: string): GraphDoc {
  const definition = ops.rename(doc.definition, from, to);
  let layout = remapLayout(doc.layout, `f:${from}#`, `f:${to}#`);
  layout = remapLayout(layout, `f:${from}@`, `f:${to}@`);
  return { definition, layout };
}

/** A new param for a cluster (calls pass its type's default). */
export function addClusterParam(doc: GraphDoc, fn: string, type = 'Coordinate'): GraphDoc {
  return { ...doc, definition: ops.addParam(doc.definition, fn, type) };
}
/** Removes a param: its uses in the body become its type's default; calls drop the argument. */
export function removeClusterParam(doc: GraphDoc, fn: string, param: string): GraphDoc {
  return { ...doc, definition: ops.removeParam(doc.definition, fn, param) };
}
/** Moves a param one place earlier (`by` −1) or later (1). */
export function moveClusterParam(doc: GraphDoc, fn: string, param: string, by: -1 | 1): GraphDoc {
  const at = doc.definition.functions.find((f) => f.name === fn)?.params.findIndex((p) => p.name === param) ?? -1;
  return at < 0 ? doc : { ...doc, definition: ops.moveParam(doc.definition, fn, param, at + by) };
}
export function setClusterParamType(doc: GraphDoc, fn: string, param: string, type: string): GraphDoc {
  return { ...doc, definition: ops.setParamType(doc.definition, fn, param, type) };
}
/** Renames a param: in the body and in every call's arguments. */
export function renameClusterParam(doc: GraphDoc, fn: string, from: string, to: string): GraphDoc {
  const definition = ops.renameParam(doc.definition, fn, from, to);
  return { definition, layout: remapLayout(doc.layout, `f:${fn}#${from}`, `f:${fn}#${to}`) };
}

/** Puts a new node into `port` of `target` (a wire dragged from an input onto the empty canvas). */
export function insertNode(doc: GraphDoc, targetKey: string, portKey: string, expr: Expr, position: Point): GraphDoc {
  const target = nodeOf(toGraph(doc.definition), targetKey);
  const port = portOf(target, portKey);
  if (!target.owner) fail('That input cannot be wired');
  const path = [...target.path, ...port.path];
  const definition = setIn(doc.definition, target.owner!, path, expr);
  return { definition, layout: { ...doc.layout, [nodeKey(target.owner!, path)]: position } };
}

/** A new, empty cluster to fill: one param, and its result is that param. */
export function newCluster(doc: GraphDoc): GraphDoc & { name: string } {
  const name = ops.freeName(doc.definition, 'cluster');
  const fn = { name, params: [{ name: 'x', type: 'Coordinate' }], body: { ref: 'x' } };
  return { ...doc, definition: { ...doc.definition, functions: [...doc.definition.functions, fn] }, name };
}

export type CallbackOp = 'generate' | 'map' | 'filter' | 'sort';
export const CALLBACK_OPS: readonly CallbackOp[] = ['generate', 'map', 'filter', 'sort'];
const ref = (name: string): Expr => ({ ref: name });
/** A cluster each list form can call as it is, with a result that already draws something. */
const CALLBACK_STARTERS: Record<CallbackOp, { name: string; params: Fn['params']; body: Expr }> = {
  generate: {
    name: 'point',
    params: [
      { name: 'index', type: 'Index' },
      { name: 'previous', type: 'Vec2' },
      { name: 'count', type: 'Index' },
    ],
    body: { op: 'Vec2.new', args: { x: ref('index'), y: 0 } },
  },
  map: {
    name: 'each',
    params: [
      { name: 'item', type: 'Vec2' },
      { name: 'index', type: 'Index' },
    ],
    body: ref('item'),
  },
  filter: {
    name: 'keep',
    params: [
      { name: 'item', type: 'Vec2' },
      { name: 'index', type: 'Index' },
    ],
    body: { compare: '<', args: [ref('index'), 4] },
  },
  sort: { name: 'sortKey', params: [{ name: 'item', type: 'Vec2' }], body: { op: 'Vec2.y', self: ref('item') } },
};

/**
 * A list form that calls a cluster, with the cluster it calls: an existing one whose params are the starter's types,
 * or else a new starter (`point(index, previous, count)` for generate, `each(item, index)` for map, …).
 */
export function withCallback(doc: GraphDoc, op: CallbackOp): GraphDoc & { expr: Expr; fn: string } {
  const starter = CALLBACK_STARTERS[op];
  const types = starter.params.map((p) => p.type).join();
  const existing = doc.definition.functions.find((f) => f.params.map((p) => p.type).join() === types);
  let definition = doc.definition;
  let fn = existing?.name;
  if (!fn) {
    fn = ops.freeName(definition, starter.name);
    definition = { ...definition, functions: [...definition.functions, { ...starter, name: fn }] };
  }
  const expr: Expr = op === 'generate' ? { list: 'generate', fn, count: 8 } : { list: op, fn, items: [] };
  return { definition, layout: doc.layout, expr, fn };
}

/** Which cluster a list node (generate, map, filter, sort) calls. */
export function setNodeFn(doc: GraphDoc, key: string, fn: string): GraphDoc {
  const node = nodeOf(toGraph(doc.definition), key);
  if (!node.fn || !node.owner) fail(`${node.label} calls no cluster`);
  if (!doc.definition.functions.some((f) => f.name === fn)) fail(`No cluster ${fn}`);
  return { ...doc, definition: setIn(doc.definition, node.owner!, [...node.path, 'fn'], fn) };
}
