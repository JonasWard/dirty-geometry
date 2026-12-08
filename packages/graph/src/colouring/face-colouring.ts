import type { HalfEdgeGraph } from '../he-graph/half-edge-graph';

export type ColourOptions = {
  /** How many colours may be used. Four always suffice for the faces of a planar mesh. */
  colours?: number;
  /** How many tentative assignments the search may make before giving up. */
  budget?: number;
};

/**
 * Neighbours of each face: faces that share an edge (an unordered vertex pair). Faces that only share a corner are
 * not neighbours, as in map colouring.
 */
export function faceAdjacency(faces: readonly (readonly number[])[]): number[][] {
  const byEdge = new Map<string, number[]>();
  faces.forEach((face, f) => {
    for (let i = 0; i < face.length; i++) {
      const a = face[i]!;
      const b = face[(i + 1) % face.length]!;
      if (a === b) continue;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const list = byEdge.get(key);
      if (list) list.push(f);
      else byEdge.set(key, [f]);
    }
  });
  const neighbours = faces.map(() => new Set<number>());
  for (const list of byEdge.values()) {
    for (const f of list) for (const g of list) if (f !== g) neighbours[f]!.add(g);
  }
  return neighbours.map((set) => [...set].sort((a, b) => a - b));
}

/**
 * A colour per node such that no two neighbours share one, using at most `colours` colours.
 *
 * DSATUR order (most distinct neighbour colours first) with backtracking, so a colouring is found whenever one exists
 * within the budget. Among the allowed colours the least used is tried first, which keeps the shades balanced.
 * @throws RangeError when no colouring is found within `budget` assignments.
 */
export function colourGraph(adjacency: readonly (readonly number[])[], options: ColourOptions = {}): number[] {
  const { colours = 4, budget = 200_000 } = options;
  const n = adjacency.length;
  const colour = new Array<number>(n).fill(-1);
  const used = new Array<number>(colours).fill(0);
  let steps = 0;

  const saturation = (node: number) => {
    const seen = new Set<number>();
    for (const m of adjacency[node]!) if (colour[m]! >= 0) seen.add(colour[m]!);
    return seen.size;
  };
  const pick = (): number => {
    let best = -1;
    let bestSat = -1;
    let bestDeg = -1;
    for (let node = 0; node < n; node++) {
      if (colour[node]! >= 0) continue;
      const sat = saturation(node);
      const deg = adjacency[node]!.length;
      if (sat > bestSat || (sat === bestSat && deg > bestDeg)) [best, bestSat, bestDeg] = [node, sat, deg];
    }
    return best;
  };
  const solve = (remaining: number): boolean => {
    if (remaining === 0) return true;
    const node = pick();
    const taken = new Set<number>();
    for (const m of adjacency[node]!) if (colour[m]! >= 0) taken.add(colour[m]!);
    const order = [...Array(colours).keys()].filter((c) => !taken.has(c)).sort((a, b) => used[a]! - used[b]! || a - b);
    for (const c of order) {
      if (++steps > budget) throw new RangeError(`colourGraph: no ${colours}-colouring found within ${budget} steps`);
      colour[node] = c;
      used[c]!++;
      if (solve(remaining - 1)) return true;
      colour[node] = -1;
      used[c]!--;
    }
    return false;
  };

  if (!solve(n)) throw new RangeError(`colourGraph: the graph has no ${colours}-colouring`);
  return colour;
}

/** A colour per face such that faces sharing an edge differ (see {@link faceAdjacency}, {@link colourGraph}). */
export function colourFaces(faces: readonly (readonly number[])[], options?: ColourOptions): number[] {
  return colourGraph(faceAdjacency(faces), options);
}

/** A colour per face of a half-edge mesh, in `graph.faces` order; neighbours are found through twins. */
export function colourHalfEdgeFaces<TEdgeData extends object, TFaceData extends object>(
  graph: HalfEdgeGraph<TEdgeData, TFaceData>,
  options?: ColourOptions,
): number[] {
  const index = new Map(graph.faces.map((face, i) => [face, i]));
  const adjacency = graph.faces.map((face) => {
    const neighbours = new Set<number>();
    let edge = face.edge;
    do {
      const other = edge.twin?.face;
      if (other && other !== face) neighbours.add(index.get(other)!);
      edge = edge.next;
    } while (edge !== face.edge);
    return [...neighbours];
  });
  return colourGraph(adjacency, options);
}
