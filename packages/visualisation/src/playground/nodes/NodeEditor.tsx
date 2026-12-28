'use client';

/**
 * The node view: the definition as a graph on a canvas, Grasshopper style. Functions are clusters: open one (⤢ on
 * its node, a double click, or the cluster list) to see its params and body on a canvas of its own.
 *
 * The graph is drawn from the definition on every change; only positions belong to the node view, kept in the
 * document's `layout` (and the link). Every edit here is an edit of the definition (model/graph-edits.ts), one undo
 * step each, a drag included. Double-click the canvas to add a node; drag from a result to an input to wire it
 * (only where the types fit); Delete removes the selected nodes and wires.
 *
 * The controls float on the scene: a + button and a column of small ones, and an icon bar for the selection, docked
 * where it covers no node (on a touch screen it opens with a long press, so a tap only selects). Their characters are the viewer's to choose.
 */
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type NodeChange,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Definition, Expr } from '@dirty-geometry/vec2-recording/definition';
import type { Evaluation } from '@dirty-geometry/vec2-recording/evaluate';
import type { Analysis } from '@dirty-geometry/vec2-recording/schema/typing';
import { describeValue } from '../describe';
import { issuesByNode, toGraph, type Canvas, type Graph, type GraphNode } from '../model/graph';
import * as edits from '../model/graph-edits';
import { autoLayout, COLUMN, freeSpot, nodeHeight, type Layout } from '../model/layout';
import * as ops from '../model/ops';
import { isDoubleTap, selectionActions, type Tap } from '../model/selection';
import { useStoreApi, type CommitOptions } from '../store';
import { ComponentNode, type ComponentNodeType, type NodeActions } from './ComponentNode';
import { MiniViewer, type ViewerState } from './MiniViewer';
import { Palette, type PaletteEntry } from './Palette';
import { ICON_DEFAULTS, ICON_LABELS, useNodePrefs, type IconName, type Icons } from './prefs';

const nodeTypes = { component: ComponentNode };

export type NodeEditorProps = {
  definition: Definition;
  graph: Graph;
  layout: Layout;
  analysis: Analysis;
  evaluation: Evaluation;
  /** The selected node's key (its value is drawn). */
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** On a narrow screen: the drawing (and its inputs' sliders), shown in a small window in the scene. */
  viewer?: { canvas: React.ReactNode; inputs: React.ReactNode };
  /** Fill the parent's height (a narrow screen's one-screen layout) instead of the window's. */
  fill?: boolean;
  /** The link and its packing (the Densing panel), in a drawer of the scene. */
  packing?: React.ReactNode;
  /** Definitions to start from, in a panel of the scene. */
  starters?: readonly { id: string; label: string }[];
  onStarter?: (id: string) => void;
  /** Buttons of the page (the view switch, undo), floating at the top left of the scene. */
  toolbar?: React.ReactNode;
};

export function NodeEditor(props: NodeEditorProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function valueText(evaluation: Evaluation, name: string): string | undefined {
  const result = evaluation.cells.get(name);
  if (result) return 'error' in result ? `error: ${result.error}` : describeValue(result.value);
  return evaluation.inputs.has(name) ? describeValue(evaluation.inputs.get(name)) : undefined;
}

function Canvas({
  definition,
  graph,
  layout,
  analysis,
  evaluation,
  selected,
  onSelect,
  viewer,
  fill,
  packing,
  starters,
  onStarter,
  toolbar,
}: NodeEditorProps) {
  /** The packing drawer at the bottom of the scene. */
  const [drawer, setDrawer] = useState(false);
  const popover = useRef<HTMLDivElement>(null);
  // The popover closes on Esc, or on a press outside it (but not on its own ⇄ button, which toggles it).
  useEffect(() => {
    if (!drawer) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setDrawer(false);
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!popover.current || popover.current.contains(target)) return;
      if (target.closest?.(`[aria-label="${ICON_LABELS.link}"]`)) return;
      setDrawer(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [drawer]);
  const [viewerState, setViewerState] = useState<ViewerState>('small');
  const store = useStoreApi();
  const flow = useReactFlow();
  const [canvas, setCanvas] = useState<Canvas>('main');
  const [error, setError] = useState<string | null>(null);
  /** The search: where it opened, and the input a new node goes into (a wire dragged onto the empty canvas). */
  const [palette, setPalette] = useState<{
    screen: { x: number; y: number };
    flow: { x: number; y: number };
    into?: { node: string; port: string };
    /** Opened for the value of this node (its wire dragged onto the empty canvas): what can be read off it. */
    from?: string;
    /** Opened with the + button: nobody chose the point, so the new node goes where there is room. */
    anywhere?: boolean;
    /** The node selected when it was opened: its fields are offered too. */
    selected?: string;
  } | null>(null);
  /** The nodes selected together (a box, Shift or Ctrl), and the selected wire. */
  const [picked, setPicked] = useState<string[]>([]);
  const [edge, setEdge] = useState<string | null>(null);
  /** Dragging on the canvas draws a selection box instead of panning (for a finger: no Shift key). */
  const [boxSelect, setBoxSelect] = useState(false);
  const lastTap = useRef<Tap | null>(null);
  const selectedBefore = useRef<GraphNode | undefined>(undefined);
  const [prefs, setPrefs] = useNodePrefs();
  const icons = prefs.icons;
  /** The selection whose icon bar is open on a touch screen (by a long press). With a mouse it opens on selecting. */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [panel, setPanel] = useState<'settings' | 'help' | 'starters' | null>(null);
  /** On a touch screen the less used buttons fold away behind one. */
  const [more, setMore] = useState(false);
  const touch = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches, []);
  const openPalette = (
    clientX: number,
    clientY: number,
    target: { into?: { node: string; port: string }; from?: string; anywhere?: boolean; selected?: string } = {},
  ) => {
    const rect = box.current!.getBoundingClientRect();
    setPalette({
      // Kept inside the canvas, also on a narrow phone.
      screen: {
        x: Math.max(4, Math.min(clientX - rect.left, rect.width - 296)),
        y: Math.max(4, Math.min(clientY - rect.top, rect.height - 300)),
      },
      flow: flow.screenToFlowPosition({ x: clientX, y: clientY }),
      ...target,
    });
  };
  const box = useRef<HTMLDivElement>(null);
  /** Applies an edit of the definition and the layout; a refused one shows why. */
  const edit = useCallback(
    (f: (doc: edits.GraphDoc) => edits.GraphDoc, options?: CommitOptions) => {
      const state = store.getState();
      try {
        const next = f({ definition: state.definition, layout: state.layout ?? {} });
        state.update({ definition: next.definition, layout: next.layout }, options);
        setError(null);
      } catch (failure) {
        setError((failure as Error).message);
      }
    },
    [store],
  );
  const functions = useMemo(() => definition.functions.map((fn) => fn.name), [definition.functions]);
  // A cluster that is gone (renamed, removed) closes.
  useEffect(() => {
    if (canvas !== 'main' && !functions.includes(canvas.slice(3))) setCanvas('main');
  }, [canvas, functions]);
  const enter = useCallback(
    (fn: string) => {
      setCanvas(`fn:${fn}`);
      onSelect(null);
    },
    [onSelect],
  );
  const actions = useMemo(
    (): NodeActions => ({
      setLiteral: (key, port, value, coalesce) =>
        edit((doc) => edits.setPortLiteral(doc, key, port, value), coalesce ? { coalesce: `${key}:${port}` } : {}),
      setExpression: (key, port, e) =>
        edit((doc) => edits.setExpression(doc, key, port, e), {
          coalesce: `${key}:${port ?? 'value'}`,
          continued: true,
        }),
      setValue: (key, value) => edit((doc) => edits.setNodeLiteral(doc, key, value), { coalesce: `${key}:value` }),
      setInput: (name, value) =>
        edit((doc) => ({ ...doc, definition: ops.setInput(doc.definition, name, { value }) }), {
          coalesce: `input:${name}`,
        }),
      addItem: (key, rest) => edit((doc) => edits.addItem(doc, key, rest)),
      setField: (key, field) => edit((doc) => edits.setField(doc, key, field)),
      setIndex: (key, index) => edit((doc) => edits.setIndex(doc, key, index), { coalesce: `${key}:index` }),
      removeItem: (key, port) => edit((doc) => edits.removeItem(doc, key, port)),
      moveItem: (key, port, by) => edit((doc) => edits.moveItem(doc, key, port, by)),
      moveParam: (key, by) => {
        const [, fn, param] = /^f:(.+)#(.+)$/.exec(key)!;
        edit((doc) => edits.moveClusterParam(doc, fn!, param!, by));
      },
      start: (key, port) => edit((doc) => edits.startPort(doc, key, port)),
      name: (key, name) => {
        const param = /^f:(.+)#(.+)$/.exec(key);
        edit((doc) => {
          const next = param
            ? edits.renameClusterParam(doc, param[1]!, param[2]!, name)
            : edits.nameNode(doc, key, name);
          // The node has a new key now: keep it selected.
          onSelect(param ? `f:${param[1]}#${name}` : `${key.startsWith('i:') ? 'i' : 'c'}:${name}`);
          return next;
        });
      },
      paramType: (key, type) => {
        const [, fn, param] = /^f:(.+)#(.+)$/.exec(key)!;
        edit((doc) => edits.setClusterParamType(doc, fn!, param!, type));
      },
      removeParam: (key) => {
        const [, fn, param] = /^f:(.+)#(.+)$/.exec(key)!;
        edit((doc) => edits.removeClusterParam(doc, fn!, param!));
      },
      output: (key, output) => edit((doc) => edits.setOutput(doc, key, output)),
      setFn: (key, fn) => edit((doc) => edits.setNodeFn(doc, key, fn)),
      enter,
      longPress: (key) => {
        onSelect(key);
        setMenuFor(key);
      },
    }),
    [edit, enter, onSelect],
  );
  const onConnect = useCallback(
    (c: Connection) => edit((doc) => edits.connect(doc, c.source, c.target, c.targetHandle ?? '')),
    [edit],
  );
  const isValidConnection = useCallback(
    (c: Connection | Edge) =>
      !edits.connectProblem(
        { definition, layout },
        analysis,
        graph,
        c.source,
        c.target,
        (c as Connection).targetHandle ?? '',
      ),
    [definition, layout, analysis, graph],
  );
  const onDelete = useCallback(
    ({ nodes: gone, edges: cut }: { nodes: { id: string }[]; edges: Edge[] }) => {
      setEdge(null);
      edit((doc) => {
        const removed = new Set(gone.map((n) => n.id));
        // Wires first (those of deleted nodes go with them), then the nodes, deepest first.
        for (const e of cut)
          if (!removed.has(e.target) && !removed.has(e.source))
            doc = edits.disconnect(doc, e.target, e.targetHandle ?? '');
        for (const key of [...removed].sort((a, b) => b.length - a.length))
          if (toGraphHas(doc, key)) doc = edits.deleteNode(doc, key);
        return doc;
      });
    },
    [edit],
  );
  /**
   * The new node `key` moved off the nodes already drawn (unless its place was chosen: `move`), and the values it starts
   * with put to its left.
   */
  const settle = <D extends edits.GraphDoc>(doc: D, key: string | undefined, move: boolean): D => {
    const made = toGraph(doc.definition);
    const node = key === undefined ? undefined : made.byKey.get(key);
    const at = node && doc.layout[node.key];
    if (!at) return doc;
    const taken = nodes.map((n) => ({
      ...n.position,
      width: n.measured?.width ?? COLUMN,
      height: n.measured?.height ?? nodeHeight(n.data.node),
    }));
    const placed: Record<string, { x: number; y: number }> = {};
    const place = (n: GraphNode, from: { x: number; y: number }, free: boolean) => {
      const size = { width: COLUMN - 24, height: nodeHeight(n) };
      const spot = free ? freeSpot(from, size, taken) : from;
      placed[n.key] = { x: Math.round(spot.x), y: Math.round(spot.y) };
      taken.push({ ...spot, ...size });
      for (const e of made.edges.filter((e) => e.target === n.key)) {
        const source = made.byKey.get(e.source)!;
        if (!doc.layout[source.key] && !placed[source.key]) place(source, { x: spot.x - COLUMN, y: spot.y }, true);
      }
    };
    place(node, at, move);
    return { ...doc, layout: { ...doc.layout, ...placed } };
  };
  const pick = (entry: PaletteEntry) => {
    const { anywhere, into } = palette!;
    // In a cluster a node added with + goes left of the one it feeds, as the data flows.
    const target = anywhere && into ? positions[into.node] : undefined;
    // With + it goes in the middle, a little to the right when values come to its left.
    const values = 'expr' in entry && toGraph({ ...definition, cells: [{ name: 'a', expr: entry.expr }] }).edges.length;
    const aside = anywhere && values ? COLUMN / 2 : 0;
    const at = target ? { x: target.x - COLUMN, y: target.y } : { x: palette!.flow.x + aside, y: palette!.flow.y };
    setPalette(null);
    if ('read' in entry) {
      const { read } = entry;
      const make = (source: Expr): Expr => ('op' in read ? ops.chain(source, read.op, []) : { of: source, ...read });
      return edit((doc) => {
        const added = edits.readFrom(
          { ...doc, layout: { ...positions, ...doc.layout } },
          (palette!.from ?? palette!.selected)!,
          make,
          at,
        );
        onSelect(added.key);
        return settle(added, added.key, !!anywhere);
      });
    }
    if ('input' in entry && canvas !== 'main') return setError('A cluster sees only its params: add one with + param');
    edit((doc) => {
      // The nodes stay where they are drawn: placing one fixes the others too.
      doc = { ...doc, layout: { ...positions, ...doc.layout } };
      let expr: Expr | undefined = 'expr' in entry ? entry.expr : undefined;
      if ('callback' in entry) ({ expr, ...doc } = edits.withCallback(doc, entry.callback));
      if (into) {
        const { node, port } = into;
        if ('input' in entry) {
          const added = edits.addInputNode(doc, entry.input, at);
          return edits.connect(added, added.key, node, port);
        }
        const next = edits.insertNode(doc, node, port, expr!, at);
        const made = toGraph(next.definition).edges.find((e) => e.target === node && e.port === port)?.source;
        return settle(next, made, !!anywhere);
      }
      const added = 'input' in entry ? edits.addInputNode(doc, entry.input, at) : edits.addNode(doc, expr!, at);
      onSelect(added.key);
      return settle(added, added.key, !!anywhere);
    });
  };

  // On a touch screen a whole graph squeezed onto a phone cannot be read or tapped: fit no further out than 0.6, and pan.
  const fitMinZoom = useMemo(
    () => (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 0.6 : 0.2),
    [],
  );
  // Fit the view when another canvas or a starter opens (only then: the React Flow instance is a new object on every
  // render). With no node to fit, the zoom of the graph before would make the first ones tiny.
  const [started, setStarted] = useState(0);
  const fit = useRef(() => {});
  fit.current = () =>
    void (graph.nodes.length
      ? flow.fitView({ padding: 0.15, duration: 200, minZoom: fitMinZoom })
      : flow.setViewport({ x: 0, y: 0, zoom: 1 }));
  useEffect(() => {
    const timer = setTimeout(() => fit.current(), 30);
    return () => clearTimeout(timer);
  }, [canvas, started]);

  // A double click on a cluster opens it. The browser counts the clicks (`detail`): React Flow's own double click is
  // lost, as the first click selects the node and redraws it.
  const click = (event: React.MouseEvent, key: string) => {
    setEdge(null);
    const n = graph.byKey.get(key);
    const fn = n?.kind === 'call' ? n.label : n?.fn;
    if (event.detail >= 2 && fn && functions.includes(fn)) return enter(fn);
    // Shift/⌘/Ctrl-click adds to the selection (React Flow keeps it): the drawn node stays the one picked first.
    if ((event.shiftKey || event.metaKey || event.ctrlKey) && selected) return;
    onSelect(key);
  };
  const issues = useMemo(() => issuesByNode(graph, analysis), [graph, analysis]);
  /** The selection the toolbar acts on: several picked nodes, else the selected node, else a wire. */
  const keys = picked.length ? picked : selected ? [selected] : [];
  const selection = selectionActions(graph, keys, edge);
  const typeOfNode = (key: string) => {
    const node = graph.byKey.get(key);
    return node ? edits.nodeType(definition, analysis, node) : 'unknown';
  };
  const wire = selection.kind === 'edge' ? graph.edges.find((e) => e.id === edge) : undefined;
  const wireParts = wire ? edits.partsOfNode(definition, analysis, graph, wire.source) : [];
  const readWire = (part: ops.Part) => {
    if (wire) edit((doc) => edits.readPort(doc, wire.target, wire.port, part));
  };
  const deleteSelection = () => {
    if (selection.kind === 'edge') {
      const e = graph.edges.find((x) => x.id === edge);
      if (e) edit((doc) => edits.disconnect(doc, e.target, e.port));
      setEdge(null);
      return;
    }
    onDelete({ nodes: keys.map((id) => ({ id })), edges: [] });
    setPicked([]);
    onSelect(null);
  };
  /**
   * Opens the search at a point: on the main canvas for a new node there; in a cluster (one expression) for a node
   * that goes into the selected node's first empty input.
   */
  const addAt = (clientX: number, clientY: number, node = selection.node, anywhere = false) => {
    if (canvas === 'main')
      return openPalette(clientX, clientY, { anywhere, ...(anywhere && node && { selected: node.key }) });
    const port = node?.inputs.find((p) => !p.filled) ?? node?.inputs.find((p) => p.literal !== undefined);
    if (!node || !port)
      return setError('In a cluster a node goes into an input: select a node with an empty input, or drag from one');
    openPalette(clientX, clientY, { into: { node: node.key, port: port.key }, anywhere });
  };
  /** + : the search in the middle of the scene. */
  const addFromButton = () => {
    const rect = box.current!.getBoundingClientRect();
    addAt(rect.left + rect.width / 2 - 140, rect.top + 48, undefined, true);
  };
  const newCluster = () => {
    let made = '';
    edit((doc) => {
      const next = edits.newCluster(doc);
      made = next.name;
      return next;
    });
    if (made) enter(made);
  };
  // The icon bar: with a mouse whenever something is selected; on a touch screen after a long press on it.
  // A box selection of several nodes is deliberate: its bar opens at once.
  const menuOpen =
    selection.kind !== 'none' &&
    (!touch || boxSelect || selection.kind === 'nodes' || (menuFor !== null && keys.includes(menuFor)));
  const paramTypes = useMemo(() => ops.paramTypes(), []);
  const positions = useMemo(() => autoLayout(graph, layout, canvas), [graph, layout, canvas]);
  const derived = useMemo((): ComponentNodeType[] => {
    const wired = new Map<string, Set<string>>();
    const fieldsOf = (node: GraphNode) => {
      const source = graph.edges.find((e) => e.target === node.key)?.source;
      if (node.kind !== 'part' || !source || !('field' in (node.expr as object))) return undefined;
      return edits.partsOfNode(definition, analysis, graph, source).flatMap((p) => ('field' in p ? [p.field] : []));
    };
    for (const e of graph.edges) wired.set(e.target, (wired.get(e.target) ?? new Set()).add(e.port));
    return graph.nodes
      .filter((n) => n.canvas === canvas)
      .map((node) => {
        const name = node.cell?.name ?? (node.kind === 'input' ? node.name : undefined);
        return {
          id: node.key,
          type: 'component',
          position: positions[node.key]!,
          selected: node.key === selected,
          data: {
            node,
            issues: issues.get(node.key),
            fields: fieldsOf(node),
            value: name === undefined ? undefined : valueText(evaluation, name),
            wired: wired.get(node.key) ?? new Set(),
            nameable: canvas === 'main' && node.kind !== 'input',
            types: paramTypes,
            clusters: functions,
            showValues: prefs.showValues || node.key === selected,
            openIcon: icons.open,
            actions,
          },
        };
      });
  }, [
    graph,
    canvas,
    positions,
    issues,
    evaluation,
    selected,
    actions,
    prefs.showValues,
    icons.open,
    functions,
    definition,
    analysis,
  ]);
  // React Flow moves nodes while they are dragged; the layout is written when a drag ends.
  const [nodes, setNodes] = useState(derived);
  // Rebuilt nodes keep their measured size: React Flow hides a node until it is measured, and a hidden node misses
  // clicks (the second click of a double click).
  useEffect(
    () =>
      setNodes((current) => {
        const measured = new Map(current.map((n) => [n.id, n.measured]));
        return derived.map((n) => (measured.get(n.id) ? { ...n, measured: measured.get(n.id) } : n));
      }),
    [derived],
  );
  const onNodesChange = useCallback(
    (changes: NodeChange<ComponentNodeType>[]) => setNodes((current) => applyNodeChanges(changes, current)),
    [],
  );
  const onNodeDragStop = useCallback(
    (_: unknown, __: unknown, moved: ComponentNodeType[]) => {
      const next: Record<string, { x: number; y: number }> = { ...store.getState().layout };
      // Placing one node fixes the whole canvas where it is drawn, so nothing else jumps.
      for (const n of nodes) next[n.id] ??= n.position;
      for (const n of moved) next[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
      store.getState().update({ layout: next }, { coalesce: 'layout' });
    },
    [nodes, store],
  );

  const edges = useMemo((): Edge[] => {
    const here = new Set(derived.map((n) => n.id));
    return graph.edges
      .filter((e) => here.has(e.source) && here.has(e.target))
      .map((e) => {
        const bad = !!issues.get(e.target)?.ports.get(e.port);
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: 'out',
          targetHandle: e.port,
          selected: e.id === edge,
          style: {
            stroke: bad ? '#ef4444' : e.id === edge ? '#1a4a72' : '#5b7a99',
            strokeWidth: e.id === edge ? 3 : 1.5,
          },
        };
      });
  }, [graph, derived, issues, edge]);

  const makeClusterOfSelection = () =>
    edit((doc) => {
      const made = edits.makeCluster(doc, keys);
      setPicked([]);
      return made;
    });
  const duplicate = () =>
    edit((doc) => {
      const made = edits.duplicateNode({ ...doc, layout: { ...positions, ...doc.layout } }, selection.node!.key);
      onSelect(made.key);
      return made;
    });
  // Ctrl/⌘+G makes a cluster of the selection and Ctrl/⌘+D copies it, as their buttons do (not while a field is
  // being typed in).
  const keyActions = useRef<Record<string, () => void>>({});
  keyActions.current = {
    g: () => selection.canCluster && makeClusterOfSelection(),
    d: () => selection.canDuplicate && duplicate(),
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = keyActions.current[event.key.toLowerCase()];
      if (!action || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      action();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const selectionMenu = (
    <SelectionMenu
      actions={selection}
      icons={icons}
      value={selection.node?.cell ? valueText(evaluation, selection.node.cell.name) : undefined}
      issues={selection.node ? issueList(issues.get(selection.node.key)) : []}
      count={keys.length}
      outputTypes={
        selection.node?.cell?.output ? edits.outputTypesOf(definition, analysis, selection.node.cell.name) : []
      }
      onOutputType={(type) => edit((doc) => edits.setOutputType(doc, selection.node!.cell!.name, type))}
      onDelete={deleteSelection}
      onName={(name) => actions.name(selection.node!.key, name)}
      onOutput={() => actions.output(selection.node!.key, !selection.node!.cell?.output)}
      onOpen={() => enter(selection.open!)}
      onCluster={makeClusterOfSelection}
      onDuplicate={duplicate}
    />
  );
  const fab = (name: IconName, onClick: () => void, pressed?: boolean) => (
    <button
      type='button'
      aria-label={ICON_LABELS[name]}
      aria-pressed={pressed}
      title={ICON_LABELS[name]}
      className={`${round} ${pressed ? '!border-dg-navy-900 !bg-dg-navy-900 !text-dg-sky-200' : ''}`}
      onClick={onClick}
    >
      {icons[name]}
    </button>
  );
  return (
    <div
      ref={box}
      className={`relative w-full overflow-hidden bg-white ${fill ? 'h-full' : 'h-[calc(100dvh-5.75rem)] min-h-[360px] md:h-[calc(100dvh-3rem)]'}`}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={(event, node) => click(event, node.id)}
        onPaneClick={(event) => {
          onSelect(null);
          setEdge(null);
          setMenuFor(null);
          setPanel(null);
          // A double click (or double tap) on the canvas opens the search.
          const tap = { time: event.timeStamp, x: event.clientX, y: event.clientY };
          const twice = event.detail >= 2 || isDoubleTap(lastTap.current, tap);
          lastTap.current = twice ? null : tap;
          // The first tap deselected the node; in a cluster the new node goes into the one selected before it.
          if (twice) addAt(event.clientX, event.clientY, selectedBefore.current);
          else selectedBefore.current = selection.node;
        }}
        onConnect={onConnect}
        onConnectEnd={(event, state) => {
          // A wire dragged onto the empty canvas: from an input, search for the node to put there; from a result, for
          // what to read off it.
          if (state.isValid || state.toHandle || !state.fromHandle || !state.fromNode) return;
          const point = 'changedTouches' in event ? event.changedTouches[0]! : (event as MouseEvent);
          openPalette(
            point.clientX,
            point.clientY,
            state.fromHandle.type === 'source'
              ? { from: state.fromNode.id }
              : { into: { node: state.fromNode.id, port: state.fromHandle.id ?? '' } },
          );
        }}
        // The wire is not read from here: React Flow reports on every redraw, also when it knows of no selected wire.
        onSelectionChange={({ nodes: now }) => {
          const next = now.map((n) => n.id);
          setPicked((current) => (current.join() === next.join() ? current : next));
        }}
        onEdgeClick={(_, e) => {
          onSelect(null);
          setEdge(e.id);
        }}
        // Shift-click adds a node to the selection (or takes it out), as ⌘/Ctrl-click does; Shift-drag draws a box.
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        selectionOnDrag={boxSelect}
        panOnDrag={!boxSelect}
        connectionRadius={30}
        isValidConnection={isValidConnection}
        onDelete={onDelete}
        deleteKeyCode={['Delete', 'Backspace']}
        zoomOnDoubleClick={false}
        minZoom={0.2}
        fitView
        fitViewOptions={{ padding: 0.15, minZoom: fitMinZoom }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Lines} gap={20} color='#eef1f5' />
        {/* The map covers a corner of the scene: only where there is room for it, and a graph to find one's way in. */}
        {graph.nodes.length > 8 && (
          <MiniMap pannable zoomable className='!hidden !bg-dg-sky-100 xl:!block' position='top-right' />
        )}
        {/* Pinch zooms on a touch screen: there only "fit the view" stays, in the free top-right corner. */}
        <Controls showInteractive={false} showZoom={!touch} position={touch ? 'top-right' : 'bottom-left'} />
      </ReactFlow>

      {/* Where we are: the main canvas, or a cluster (with its own tools). */}
      <div className='pointer-events-none absolute top-2 left-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1'>
        {toolbar && <div className={`${card} pointer-events-auto`}>{toolbar}</div>}
        {canvas !== 'main' && (
          <div className={`${card} pointer-events-auto`}>
            <button
              type='button'
              aria-label={ICON_LABELS.back}
              title={ICON_LABELS.back}
              className={chip}
              onClick={() => setCanvas('main')}
            >
              {icons.back}
            </button>
            <nav aria-label='cluster path' className='flex items-center gap-1 font-mono text-xs'>
              <span className='sr-only'>main ›</span>
              <ClusterTools
                fn={canvas.slice(3)}
                icons={icons}
                edit={edit}
                onLeave={() => setCanvas('main')}
                onRenamed={enter}
              />
            </nav>
          </div>
        )}
        {functions.length > 0 && canvas === 'main' && (
          <label className={`${card} pointer-events-auto text-dg-subtle`} title='open a cluster'>
            <span aria-hidden='true'>{icons.newCluster}</span>
            <select
              aria-label='open cluster'
              className='max-w-[9rem] bg-transparent text-xs text-dg-ink'
              value=''
              onChange={(event) => event.target.value && enter(event.target.value)}
            >
              <option value=''>clusters…</option>
              {functions.map((fn) => (
                <option key={fn} value={fn}>
                  {fn}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && (
        <div className='absolute inset-x-2 top-12 z-20 flex items-center gap-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700 shadow'>
          {error}
          <button type='button' className='ml-auto underline' onClick={() => setError(null)}>
            dismiss
          </button>
        </div>
      )}

      {/* A selected wire: read a field or an item off it, or remove it. */}
      {selection.kind === 'edge' && (
        <div
          className={`${card} absolute bottom-4 left-1/2 z-10 max-w-[70%] -translate-x-1/2 flex-wrap justify-center`}
        >
          {wireParts.map((part) => (
            <button
              key={ops.partLabel(part)}
              type='button'
              className={`${chip} font-mono`}
              title='read this off the wire'
              onClick={() => readWire(part)}
            >
              {ops.partLabel(part)}
            </button>
          ))}
          <button type='button' className={chip} onClick={deleteSelection} aria-label='remove wire'>
            {icons.removeWire} <span className='hidden sm:inline'>remove wire</span>
          </button>
        </div>
      )}

      {/* The selection's bar has a fixed place: over the selected node it would hide the ones it is to be wired to. */}
      {menuOpen && selection.kind !== 'edge' && (
        <div
          className={
            touch
              ? 'absolute top-14 right-2 left-2 z-10 flex'
              : 'pointer-events-none absolute right-14 bottom-4 left-14 z-10 flex justify-center *:pointer-events-auto'
          }
        >
          {selectionMenu}
        </div>
      )}

      {/* The floating buttons: + (add) and the small ones above it. */}
      <div className='absolute right-3 bottom-3 z-10 flex flex-col items-end gap-2'>
        <div className='relative flex flex-col items-end gap-2'>
          {panel && (
            <div className={`${card} absolute right-12 bottom-0 w-64 flex-col items-stretch !p-2`}>
              {panel === 'help' ? (
                <Help />
              ) : panel === 'starters' ? (
                <div className='max-h-72 space-y-0.5 overflow-y-auto'>
                  <p className='text-[11px] font-semibold text-dg-ink'>Start from</p>
                  {starters?.map((s) => (
                    <button
                      key={s.id}
                      type='button'
                      className='block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-dg-sky-100 coarse:py-1.5'
                      onClick={() => {
                        onStarter?.(s.id);
                        setCanvas('main');
                        setStarted((n) => n + 1);
                        setPanel(null);
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              ) : (
                <IconSettings icons={icons} onChange={(next) => setPrefs({ icons: next })} />
              )}
            </div>
          )}
          {(more || !touch) && (
            // On a touch screen the extra buttons form a row, so a short phone keeps them inside the scene.
            <div className={touch ? 'flex flex-row-reverse flex-wrap justify-start gap-2' : 'contents'}>
              {starters && fab('start', () => setPanel(panel === 'starters' ? null : 'starters'), panel === 'starters')}
              {packing && fab('link', () => setDrawer((open) => !open), drawer)}
              {fab('help', () => setPanel(panel === 'help' ? null : 'help'), panel === 'help')}
              {fab('settings', () => setPanel(panel === 'settings' ? null : 'settings'), panel === 'settings')}
              {fab('values', () => setPrefs({ showValues: !prefs.showValues }), prefs.showValues)}
              {fab('newCluster', newCluster)}
            </div>
          )}
          {touch && fab('more', () => setMore((on) => !on), more)}
          {fab('select', () => setBoxSelect((on) => !on), boxSelect)}
          <button
            type='button'
            aria-label='add a node'
            title='add a node (or double-click the scene)'
            className='flex h-12 w-12 items-center justify-center rounded-full bg-dg-navy-900 text-2xl text-dg-sky-200 shadow-lg hover:bg-dg-steel-700'
            onClick={addFromButton}
          >
            {icons.add}
          </button>
        </div>
        {viewer && viewerState === 'hidden' && !drawer && fab('drawing', () => setViewerState('small'))}
        {viewer && !drawer && (
          <MiniViewer state={viewerState} onState={setViewerState} canvas={viewer.canvas} inputs={viewer.inputs} />
        )}
      </div>

      {/* With a mouse the link and its packing open in a popover beside the floating buttons. */}
      {packing && drawer && !touch && (
        <div
          ref={popover}
          role='dialog'
          aria-label='link and packing'
          className='absolute right-16 bottom-3 z-30 flex max-h-[calc(100%-1.5rem)] w-[26rem] max-w-[calc(100%-5rem)] flex-col rounded-md border border-dg-border bg-dg-canvas/95 shadow-lg backdrop-blur-sm'
        >
          <div className='flex shrink-0 items-center gap-2 px-3 py-2 text-xs'>
            <span className='font-semibold tracking-widest text-dg-subtle uppercase'>link &amp; packing</span>
            <button
              type='button'
              aria-label='close link and packing'
              className='ml-auto rounded px-1 text-dg-subtle hover:text-dg-ink'
              onClick={() => setDrawer(false)}
            >
              ✕
            </button>
          </div>
          <div className='min-h-0 overflow-y-auto px-2 pb-2'>{packing}</div>
        </div>
      )}

      {/* On a touch screen: a drawer over the bottom of the scene (above the floating buttons). */}
      {packing && drawer && touch && (
        <div
          role='dialog'
          aria-label='link and packing'
          className='absolute inset-x-0 bottom-0 z-30 flex max-h-[70%] flex-col rounded-t-lg border border-dg-border bg-dg-canvas/95 shadow-[0_-6px_20px_rgba(0,0,0,0.25)] backdrop-blur-sm'
        >
          <button
            type='button'
            aria-expanded='true'
            className='flex w-full shrink-0 items-center gap-2 px-3 py-2 text-xs'
            onClick={() => setDrawer(false)}
          >
            <span className='font-semibold tracking-widest text-dg-subtle uppercase'>link &amp; packing</span>
            <span className='ml-auto'>▾</span>
          </button>
          <div className='min-h-0 overflow-y-auto px-2 pb-2'>{packing}</div>
        </div>
      )}

      {palette && (
        <Palette
          definition={definition}
          {...(palette.from !== undefined && { from: typeOfNode(palette.from) })}
          {...(palette.selected !== undefined && { selected: typeOfNode(palette.selected) })}
          at={palette.screen}
          onPick={pick}
          onClose={() => setPalette(null)}
        />
      )}
    </div>
  );
}

const issueList = (issues?: { node: string[]; ports: Map<string, string[]> }) =>
  issues ? [...issues.node, ...[...issues.ports.values()].flat()] : [];

/** What can be done with the selection: icons (with words on wide screens). */
function SelectionMenu({
  actions,
  icons,
  value,
  issues,
  count,
  outputTypes,
  onOutputType,
  onDelete,
  onName,
  onOutput,
  onOpen,
  onCluster,
  onDuplicate,
}: {
  actions: ReturnType<typeof selectionActions>;
  icons: Icons;
  value?: string;
  issues: string[];
  count: number;
  /** The types the selected output can declare. */
  outputTypes: string[];
  onOutputType: (type: string) => void;
  onDelete: () => void;
  onName: (name: string) => void;
  onOutput: () => void;
  onOpen: () => void;
  onCluster: () => void;
  onDuplicate: () => void;
}) {
  const [naming, setNaming] = useState<string | null>(null);
  const node = actions.node;
  const key = node?.key;
  const [prev, setPrev] = useState(key);
  if (prev !== key) {
    setPrev(key);
    setNaming(null);
  }
  const current = node?.cell?.name ?? (node?.kind === 'input' || node?.kind === 'param' ? node.name : '');
  const button = (name: IconName, label: string, onClick: () => void, extra = '') => (
    <button type='button' aria-label={label} title={label} className={`${chip} ${extra}`} onClick={onClick}>
      <span aria-hidden='true'>{icons[name]}</span>
      <span className='hidden sm:inline'>{label}</span>
    </button>
  );
  return (
    <div className={`${card} max-w-[min(32rem,100%)] flex-col items-start`}>
      <div className='flex flex-wrap items-center gap-1'>
        {actions.kind === 'nodes' && <span className='px-1 text-[11px] text-dg-subtle'>{count} nodes</span>}
        {actions.open && button('open', `open ${actions.open}`, onOpen)}
        {actions.canName &&
          (naming === null ? (
            button('rename', current ? 'rename' : 'name', () => setNaming(current ?? ''))
          ) : (
            <input
              autoFocus
              aria-label='node name'
              className='w-28 rounded border border-dg-border px-1 py-0.5 font-mono text-xs coarse:w-36'
              value={naming}
              onChange={(event) => setNaming(event.target.value)}
              onBlur={() => setNaming(null)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setNaming(null);
                if (event.key === 'Enter') {
                  if (naming && naming !== current) onName(naming);
                  setNaming(null);
                }
              }}
            />
          ))}
        {actions.canOutput &&
          button(
            'output',
            node?.cell?.output ? 'output ✓' : 'output',
            onOutput,
            node?.cell?.output ? '!bg-dg-sky-200' : '',
          )}
        {outputTypes.length > 1 && (
          <select
            aria-label='output type'
            title='the type this output is returned as'
            className='max-w-32 rounded border border-dg-border bg-white px-1 py-0.5 font-mono text-xs'
            value={node?.cell?.type}
            onChange={(event) => onOutputType(event.target.value)}
          >
            {[...new Set([...(node?.cell?.type ? [node.cell.type] : []), ...outputTypes])].map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        )}
        {actions.canDuplicate && button('duplicate', 'duplicate', onDuplicate)}
        {actions.canCluster && button('makeCluster', 'make cluster', onCluster)}
        {actions.canDelete && button('delete', 'delete', onDelete, 'hover:!border-red-400 hover:!text-red-600')}
      </div>
      {value && <span className='max-w-full truncate px-1 font-mono text-[10px] text-dg-subtle'>→ {value}</span>}
      {issues.length > 0 && <span className='px-1 text-[10px] text-red-600'>{issues.join(' · ')}</span>}
    </div>
  );
}

function Help() {
  return (
    <div className='space-y-1 text-[11px] text-dg-muted'>
      <p className='font-semibold text-dg-ink'>With a mouse</p>
      <p>
        Double-click the scene to add · drag a result onto an input (a field of it that fits is read) · drag a result
        into space to read a field, an item or a method · drag from an input into space to add into it · click a wire to
        read off it or remove it · Shift-click or Shift-drag to select several · {ICON_DEFAULTS.makeCluster} or Ctrl/⌘+G
        makes them a cluster · {ICON_DEFAULTS.duplicate} or Ctrl/⌘+D copies a node · Delete removes · double-click a
        cluster to open it · Esc closes the search.
      </p>
      <p>Number fields take arithmetic: 2*3, pi/2.</p>
      <p className='font-semibold text-dg-ink'>By touch</p>
      <p>
        Tap to select (its value is drawn) · press and hold for its actions · tap a dot, then another, to wire ·
        double-tap or + to add · {ICON_DEFAULTS.select} to select several, then {ICON_DEFAULTS.makeCluster} to make them
        a cluster.
      </p>
      <p>The buttons&apos; characters can be changed under {ICON_DEFAULTS.settings}.</p>
    </div>
  );
}

/** The characters the node view's buttons show: the viewer's own choice. */
function IconSettings({ icons, onChange }: { icons: Icons; onChange: (icons: Icons) => void }) {
  return (
    <div className='space-y-1'>
      <p className='text-[11px] font-semibold text-dg-ink'>Button characters</p>
      <div className='grid max-h-60 grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 overflow-y-auto'>
        {(Object.keys(ICON_DEFAULTS) as IconName[]).map((name) => (
          <label key={name} className='contents text-[11px] text-dg-subtle'>
            <input
              aria-label={`${ICON_LABELS[name]} character`}
              className='w-10 rounded border border-dg-border px-1 text-center text-sm text-dg-ink coarse:w-12'
              value={icons[name]}
              onChange={(event) => onChange({ ...icons, [name]: event.target.value })}
            />
            {ICON_LABELS[name]}
          </label>
        ))}
      </div>
      <button type='button' className={chip} onClick={() => onChange({ ...ICON_DEFAULTS })}>
        reset
      </button>
    </div>
  );
}

const card = 'flex items-center gap-1 rounded-md border border-dg-border bg-white/95 p-1 shadow-sm';
const chip =
  'inline-flex items-center gap-1 rounded border border-dg-border bg-white px-1.5 py-0.5 text-xs hover:border-dg-steel-600 hover:text-dg-steel-600 coarse:px-2.5 coarse:py-1.5';
const round =
  'flex h-8 w-8 items-center justify-center rounded-full border border-dg-border bg-white text-sm text-dg-ink shadow hover:border-dg-steel-600 coarse:h-10 coarse:w-10';

/** A cluster's own tools: its name (rename on Enter), a new param of a type, and dissolving it into its callers. */
function ClusterTools({
  fn,
  icons,
  edit,
  onLeave,
  onRenamed,
}: {
  fn: string;
  icons: Icons;
  edit: (f: (doc: edits.GraphDoc) => edits.GraphDoc) => void;
  onLeave: () => void;
  onRenamed: (fn: string) => void;
}) {
  const [name, setName] = useState(fn);
  const [type, setType] = useState('Coordinate');
  const [prev, setPrev] = useState(fn);
  if (prev !== fn) {
    setPrev(fn);
    setName(fn);
  }
  const types = useMemo(() => ops.paramTypes(), []);
  return (
    <span className='flex flex-wrap items-center gap-1'>
      <input
        aria-label='cluster name'
        className='w-24 rounded border border-dg-border px-1 py-0.5 font-mono text-xs font-semibold text-violet-700 coarse:w-32'
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || name === fn) return;
          edit((doc) => edits.renameCluster(doc, fn, name));
          onRenamed(name);
        }}
      />
      <select
        aria-label='new param type'
        className='max-w-[7rem] rounded border border-dg-border bg-white px-1 py-0.5 text-xs'
        value={type}
        onChange={(event) => setType(event.target.value)}
      >
        {types.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <button
        type='button'
        aria-label='+ param'
        title={ICON_LABELS.param}
        className={chip}
        onClick={() => edit((doc) => edits.addClusterParam(doc, fn, type))}
      >
        {icons.param} <span className='hidden sm:inline'>param</span>
      </button>
      <button
        type='button'
        aria-label='dissolve'
        className={chip}
        title='Put the body back where the cluster is called, and remove the cluster'
        onClick={() => {
          edit((doc) => edits.dissolveCluster(doc, fn));
          onLeave();
        }}
      >
        {icons.dissolve} <span className='hidden sm:inline'>dissolve</span>
      </button>
    </span>
  );
}

const toGraphHas = (doc: edits.GraphDoc, key: string) => {
  const cells = doc.definition.cells.map((c) => c.name);
  const inputs = doc.definition.inputs.map((i) => i.name);
  if (key.startsWith('i:')) return inputs.includes(key.slice(2));
  if (key.startsWith('c:')) return cells.includes(key.slice(2).split('@')[0]!);
  return true;
};
