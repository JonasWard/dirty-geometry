import type { VisualisationMeta } from '../../../core/meta';

export const COLORS = { box: '#5b6577', hit: '#ffb347', query: '#4da3ff' } as const;

export const boxIndexVisualisationMeta: VisualisationMeta = {
  id: 'box-index',
  label: 'BoxIndex',
  title: 'Box index',
  description:
    'BoxIndex is a static packed R-tree over boxes: built once, it returns the indices of the boxes that meet a query box, contain a point, or meet each other, and leaves the exact shape tests to the caller. The first row queries a box, a point and all overlapping pairs among random boxes. The second mixes small boxes with a few huge ones, indexes shapes (polygons and arc flowers) by their boxes, and holds a ray, whose infinite box is kept aside and tested on every query. Hits are highlighted; each label shows the hit count, the item count, and the time of building and querying the index against a scan of every box in your browser.',
  legend: [
    { color: COLORS.query, label: 'Query', shape: 'line' },
    { color: COLORS.hit, label: 'Hit', shape: 'line' },
    { color: COLORS.box, label: 'Other items', shape: 'line' },
  ],
};
