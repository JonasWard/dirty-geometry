'use client';

import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import type { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { isContainer2 } from '@dirty-geometry/vec2/geometry/kinds';
import {
  distanceScenarioRows,
  evaluateDistanceScenario,
  type Distance2Scenario,
} from '@dirty-geometry/vec2/examples/distance2/scenarios';
import { frameCorners, labelPosition, vec2ToTuple } from '../../../core/frame';
import { ScenarioGridVisualisation } from '../../../core/ScenarioGridVisualisation';
import { fitGeometriesToFrame } from '../../../geometry';
import { ContainerInteriorMesh } from '../../../geometry/components/ContainerInteriorMesh';
import { GeometryRender } from '../../../geometry/components/GeometryRender';

const COLORS = { a: '#4da3ff', b: '#ffb347', closest: '#7dff7d' } as const;

function DistanceCell({ scenario, offset }: { scenario: Distance2Scenario; offset: Vec2 }) {
  const { result, fit, milliseconds } = useMemo(() => {
    const start = performance.now();
    const result = evaluateDistanceScenario(scenario);
    return { result, fit: fitGeometriesToFrame([scenario.a, scenario.b]), milliseconds: performance.now() - start };
  }, [scenario]);
  const ends = [result.a, result.b].map((point) => vec2ToTuple(fit(point), offset));

  return (
    <group>
      <Line points={frameCorners(offset)} color='#3a4150' lineWidth={1} />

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

      {result.distance > 0 ? <Line points={ends} color={COLORS.closest} lineWidth={2} /> : null}
      {ends.map(([x, y], index) => (
        <mesh key={`end-${index}`} position={[x, y, 0.05]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial color={COLORS.closest} />
        </mesh>
      ))}

      <Html center position={labelPosition(offset)} style={{ pointerEvents: 'none' }}>
        <div className='whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-center text-[8px] leading-tight text-white'>
          <div className='font-semibold'>{scenario.name}</div>
          <div className='text-white/70'>
            {scenario.a.type} – {scenario.b.type} · {milliseconds.toFixed(2)} ms
          </div>
          <div className={result.distance > 0 ? 'text-green-300' : 'text-yellow-300'}>
            distance {result.distance.toFixed(3)}
          </div>
        </div>
      </Html>
    </group>
  );
}

export function Distance2Visualisation() {
  return (
    <ScenarioGridVisualisation
      scenarioRows={distanceScenarioRows}
      renderCell={(scenario, offset) => <DistanceCell scenario={scenario} offset={offset} />}
    />
  );
}

export default Distance2Visualisation;
