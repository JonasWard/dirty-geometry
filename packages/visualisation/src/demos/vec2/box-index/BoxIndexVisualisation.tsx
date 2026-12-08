'use client';

import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import type { Aabb2 } from '@dirty-geometry/vec2/bounds/aabb2';
import type { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import {
  boxIndexScenarioRows,
  boxOfItem,
  evaluateBoxIndexScenario,
  type BoxIndexScenario,
} from '@dirty-geometry/vec2/examples/box-index/scenarios';
import { frameCorners, labelPosition, vec2ToTuple } from '../../../core/frame';
import { ScenarioGridVisualisation } from '../../../core/ScenarioGridVisualisation';
import { fitGeometriesToFrame } from '../../../geometry';
import { GeometryRender } from '../../../geometry/components/GeometryRender';
import { COLORS } from './meta';

function BoxIndexCell({ scenario, offset }: { scenario: BoxIndexScenario; offset: Vec2 }) {
  const { result, boxes, fit } = useMemo(() => {
    const boxes = scenario.items.map(boxOfItem);
    const query = scenario.query === 'pairs' ? [] : [scenario.query];
    const fit = fitGeometriesToFrame([...boxes.filter((box) => !box.isInfinite()), ...query]);
    return { result: evaluateBoxIndexScenario(scenario), boxes, fit };
  }, [scenario]);
  const hits = new Set(result.hits);
  // Box outlines as one set of line segments per colour.
  const outlines = (hit: boolean) =>
    boxes.flatMap((box, index) => {
      if (box.isInfinite() || hits.has(index) !== hit) return [];
      const [a, b, c, d] = box.corners().map((corner) => vec2ToTuple(fit(corner), offset));
      return [a!, b!, b!, c!, c!, d!, d!, a!];
    });
  const shapes = scenario.items.flatMap((item, index) => (item.type === 'Aabb2' ? [] : [{ item, index }]));
  const { query } = scenario;

  return (
    <group>
      <Line points={frameCorners(offset)} color='#3a4150' lineWidth={1} />

      {[false, true].map((hit) =>
        outlines(hit).length > 0 ? (
          <Line
            key={`boxes-${hit}`}
            points={outlines(hit)}
            segments
            color={hit ? COLORS.hit : shapes.some(({ item }) => item.type !== 'Ray2') ? '#2c3340' : COLORS.box}
            lineWidth={hit ? 1.2 : 0.8}
          />
        ) : null,
      )}
      {shapes.map(({ item, index }) => (
        <GeometryRender
          key={`shape-${index}`}
          geometry={item}
          fit={fit}
          offset={offset}
          color={hits.has(index) ? COLORS.hit : COLORS.box}
          keyPrefix={`shape-${index}`}
          lineWidth={1.5}
        />
      ))}
      {query !== 'pairs' ? (
        <GeometryRender geometry={query} fit={fit} offset={offset} color={COLORS.query} lineWidth={2} z={0.05} />
      ) : null}

      <Html center position={labelPosition(offset)} style={{ pointerEvents: 'none' }}>
        <div className='whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-center text-[8px] leading-tight text-white'>
          <div className='font-semibold'>{scenario.name}</div>
          <div className='text-white/70'>
            {query === 'pairs' ? `${result.pairs.length} pairs` : `${result.hits.length} hits`} of {boxes.length} items
          </div>
          <div className={result.same ? 'text-white/70' : 'text-red-400'}>
            index {result.indexMs.toFixed(3)} ms · brute force {result.bruteMs.toFixed(3)} ms
            {result.same ? '' : ' · differs!'}
          </div>
        </div>
      </Html>
    </group>
  );
}

export function BoxIndexVisualisation() {
  return (
    <ScenarioGridVisualisation
      scenarioRows={boxIndexScenarioRows}
      renderCell={(scenario, offset) => <BoxIndexCell scenario={scenario} offset={offset} />}
    />
  );
}

export default BoxIndexVisualisation;
