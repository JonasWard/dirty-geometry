'use client';

import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import type { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { InfiniteLine2 } from '@dirty-geometry/vec2/geometry/primitives/infinite-line2';
import { cutScenarioRows, evaluateCutScenario, type Cut2Scenario } from '@dirty-geometry/vec2/examples/cut2/scenarios';
import { frameCorners, labelPosition } from '../../../core/frame';
import { ScenarioGridVisualisation } from '../../../core/ScenarioGridVisualisation';
import { fitGeometriesToFrame } from '../../../geometry';
import { ContainerInteriorMesh } from '../../../geometry/components/ContainerInteriorMesh';
import { GeometryRender } from '../../../geometry/components/GeometryRender';
import { PIECE_COLORS } from './meta';

const BACKGROUND = '#0b0d12';

function CutCell({ scenario, offset }: { scenario: Cut2Scenario; offset: Vec2 }) {
  const { loops, fit, milliseconds } = useMemo(() => {
    const start = performance.now();
    const pieces = evaluateCutScenario(scenario);
    const milliseconds = performance.now() - start;
    const loops = pieces.flatMap((piece) => [...piece.polygons, ...(piece.regions ?? [])]);
    const curves = scenario.cut instanceof InfiniteLine2 ? [] : scenario.cut;
    return { loops, fit: fitGeometriesToFrame([...scenario.subject, ...curves]), milliseconds };
  }, [scenario]);
  const outers = loops.filter((loop) => loop.signedArea() > 0);
  const holes = loops.filter((loop) => loop.signedArea() < 0);
  const cuts = scenario.cut instanceof InfiniteLine2 ? [scenario.cut] : scenario.cut;

  return (
    <group>
      <Line points={frameCorners(offset)} color='#3a4150' lineWidth={1} />

      {/* Each piece filled in its colour, then holes painted over in the background colour. */}
      {outers.map((loop, index) => (
        <ContainerInteriorMesh
          key={`fill-${index}`}
          container={loop}
          fit={fit}
          offset={offset}
          color={PIECE_COLORS[index % PIECE_COLORS.length]}
          opacity={0.35}
          z={-0.1}
          renderOrder={-2}
        />
      ))}
      {holes.map((loop, index) => (
        <ContainerInteriorMesh
          key={`hole-${index}`}
          container={loop}
          fit={fit}
          offset={offset}
          color={BACKGROUND}
          opacity={1}
          z={-0.09}
          renderOrder={-1}
        />
      ))}
      {[...outers, ...holes].map((loop, index) => (
        <GeometryRender
          key={`loop-${index}`}
          geometry={loop}
          fit={fit}
          offset={offset}
          color={index < outers.length ? PIECE_COLORS[index % PIECE_COLORS.length]! : '#9aa4b2'}
          keyPrefix={`loop-${index}`}
          lineWidth={1.5}
        />
      ))}
      {cuts.map((cut, index) => (
        <GeometryRender
          key={`cut-${index}`}
          geometry={cut}
          fit={fit}
          offset={offset}
          color='#ffffff'
          keyPrefix={`cut-${index}`}
          lineWidth={1}
          z={0.05}
        />
      ))}

      <Html center position={labelPosition(offset)} style={{ pointerEvents: 'none' }}>
        <div className='whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-center text-[8px] leading-tight text-white'>
          <div className='font-semibold'>{scenario.name}</div>
          <div className='text-white/70'>
            {scenario.cut instanceof InfiniteLine2 ? 'byLine' : 'byCurves'} · {outers.length} piece(s) ·{' '}
            {milliseconds.toFixed(2)} ms
          </div>
        </div>
      </Html>
    </group>
  );
}

export function Cut2Visualisation() {
  return (
    <ScenarioGridVisualisation
      scenarioRows={cutScenarioRows}
      renderCell={(scenario, offset) => <CutCell scenario={scenario} offset={offset} />}
    />
  );
}

export default Cut2Visualisation;
