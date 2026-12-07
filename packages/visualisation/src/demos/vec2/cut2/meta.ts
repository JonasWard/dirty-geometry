import type { VisualisationMeta } from '../../../core/meta';

/** One colour per piece, in turn. */
export const PIECE_COLORS = ['#4da3ff', '#ffb347', '#7dff7d', '#ff7ad9', '#c77dff', '#4dd8ff', '#ffd84d'] as const;

export const cut2VisualisationMeta: VisualisationMeta = {
  id: 'cut2',
  label: 'Cut2',
  title: 'Cutting regions',
  description:
    'Cut2 splits regions into pieces. The first row cuts by an infinite line (Cut2.byLine): the part on its left and the part on its right, each possibly several loops. The second cuts along open polylines and arc polylines (Cut2.byCurves), one result per piece, keeping arcs exact; a cut through a hole opens it into the outline. The last row shows cuts that separate nothing and are ignored: a dangling end, a slit to a hole, a cut along an edge. Each piece has its own colour, the cut is drawn on top in white, and each label shows the piece count and how long the cut took in your browser.',
  legend: [
    { color: '#ffffff', label: 'Cut', shape: 'line' },
    ...PIECE_COLORS.slice(0, 4).map((color, index) => ({ color, label: `Piece ${index + 1}` })),
  ],
};
