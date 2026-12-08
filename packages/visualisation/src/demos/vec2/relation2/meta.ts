import type { VisualisationMeta } from '../../../core/meta';

/** One colour per Relation2 tag, shared by the legend and the cell labels. */
export const RELATION_COLORS = {
  disjoint: '#9aa4b2',
  touch: '#ffd84d',
  overlap: '#ff7a59',
  inside: '#7dff7d',
  contains: '#4dd8ff',
  equal: '#d68cff',
} as const;

export const relation2VisualisationMeta: VisualisationMeta = {
  id: 'relation2',
  label: 'Relation2',
  title: 'Topological relations',
  description:
    'Relation2.relate gives every pair of bounded shapes exactly one tag, read A to B: disjoint (no common point), touch (common points, but the interiors do not meet), overlap (the interiors meet, neither covers the other), inside (A is covered by B), contains (A covers B) or equal. Rows: filled regions, curves and points, arcs, and a ring-shaped mesh with a hole. Each label shows the tag in its colour and how long it took in your browser.',
  legend: [
    { color: '#4da3ff', label: 'A', shape: 'line' },
    { color: '#ffb347', label: 'B', shape: 'line' },
    ...Object.entries(RELATION_COLORS).map(([label, color]) => ({ color, label })),
  ],
};
