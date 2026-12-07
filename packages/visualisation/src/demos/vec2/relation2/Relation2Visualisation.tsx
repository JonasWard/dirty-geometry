'use client';

import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import type { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { isContainer2 } from '@dirty-geometry/vec2/geometry/kinds';
import {
  evaluateRelationScenario,
  relationScenarioRows,
  type Relation2Scenario,
} from '@dirty-geometry/vec2/examples/relation2/scenarios';
import { frameCorners, labelPosition } from '../../../core/frame';
import { ScenarioGridVisualisation } from '../../../core/ScenarioGridVisualisation';
import { fitGeometriesToFrame } from '../../../geometry';
import { ContainerInteriorMesh } from '../../../geometry/components/ContainerInteriorMesh';
import { GeometryRender } from '../../../geometry/components/GeometryRender';
import { RELATION_COLORS } from './meta';

const COLORS = { a: '#4da3ff', b: '#ffb347' } as const;

function RelationCell({ scenario, offset }: { scenario: Relation2Scenario; offset: Vec2 }) {
  const { tag, fit, milliseconds } = useMemo(() => {
    const start = performance.now();
    const tag = evaluateRelationScenario(scenario);
    return { tag, fit: fitGeometriesToFrame([scenario.a, scenario.b]), milliseconds: performance.now() - start };
  }, [scenario]);

  return (
    <group>
      <Line points={frameCorners(offset)} color={RELATION_COLORS[tag]} lineWidth={1} />

      {[scenario.a, scenario.b].map((shape, index) =>
        isContainer2(shape) ? (
          <ContainerInteriorMesh
            key={`fill-${index}`}
            container={shape}
            fit={fit}
            offset={offset}
            color={index === 0 ? COLORS.a : COLORS.b}
          />
        ) : null,
      )}
      <GeometryRender geometry={scenario.a} fit={fit} offset={offset} color={COLORS.a} keyPrefix='a' />
      <GeometryRender geometry={scenario.b} fit={fit} offset={offset} color={COLORS.b} keyPrefix='b' />

      <Html center position={labelPosition(offset)} style={{ pointerEvents: 'none' }}>
        <div className='whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-center text-[8px] leading-tight text-white'>
          <div className='font-semibold'>{scenario.name}</div>
          <div className='text-white/70'>
            {scenario.a.type} – {scenario.b.type} · {milliseconds.toFixed(2)} ms
          </div>
          <div className='font-semibold' style={{ color: RELATION_COLORS[tag] }}>
            {tag}
          </div>
        </div>
      </Html>
    </group>
  );
}

export function Relation2Visualisation() {
  return (
    <ScenarioGridVisualisation
      scenarioRows={relationScenarioRows}
      renderCell={(scenario, offset) => <RelationCell scenario={scenario} offset={offset} />}
    />
  );
}

export default Relation2Visualisation;
