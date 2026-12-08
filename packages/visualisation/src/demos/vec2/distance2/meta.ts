import type { VisualisationMeta } from '../../../core/meta';

export const distance2VisualisationMeta: VisualisationMeta = {
  id: 'distance2',
  label: 'Distance2',
  title: 'Closest points',
  description:
    'Distance2.closest finds the shortest segment between two shapes. The first row pairs curves (points, lines, arcs, polylines), the second filled regions (polygons, circles, boxes, arc polygons, meshes). Regions count their interior, so the last row is all 0: shapes that touch, cross, or sit one inside the other, with a common point marked. Each label shows the distance and how long it took in your browser.',
  legend: [
    { color: '#4da3ff', label: 'A', shape: 'line' },
    { color: '#ffb347', label: 'B', shape: 'line' },
    { color: '#7dff7d', label: 'Closest points', shape: 'line' },
  ],
};
