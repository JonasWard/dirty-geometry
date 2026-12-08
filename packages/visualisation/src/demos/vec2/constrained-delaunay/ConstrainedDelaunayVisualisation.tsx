'use client';

import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import {
  cdtBasicScenarios,
  cdtComplexScenarios,
  cdtShapeScenarios,
  evaluateCdtScenario,
  type CdtScenario,
} from '@dirty-geometry/vec2/examples/constrained-delaunay/scenarios';
import { fitPointsToFrame, frameCorners, labelPosition, vec2ToTuple } from '../../../core/frame';
import { ScenarioGridVisualisation } from '../../../core/ScenarioGridVisualisation';
import { ContainerInteriorMesh } from '../../../geometry/components/ContainerInteriorMesh';

const cdtScenarioRows = [cdtBasicScenarios, cdtShapeScenarios, cdtComplexScenarios] as const;

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function CdtScenarioVisual({ scenario, offset }: { scenario: CdtScenario; offset: Vec2 }) {
  // Triangulating is the expensive part; redo it only when the scenario changes.
  const { mesh, fit, triangleEdges } = useMemo(() => {
    const mesh = evaluateCdtScenario(scenario);
    const fitPoints =
      mesh.vertices.length > 0
        ? mesh.vertices
        : [...scenario.points, ...scenario.constraintSegments.flatMap((segment) => [segment.from, segment.to])];
    const fit = fitPointsToFrame(fitPoints);

    const triangleEdges: [number, number][] = [];
    const seen = new Set<string>();

    for (const [a, b, c] of mesh.triangles) {
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as [number, number][]) {
        const key = edgeKey(u, v);
        if (seen.has(key)) continue;
        seen.add(key);
        triangleEdges.push([u, v]);
      }
    }

    return { mesh, fit, triangleEdges };
  }, [scenario]);

  return (
    <group>
      <Line points={frameCorners(offset)} color='#3a4150' lineWidth={1} />

      {/* Triangles filled in four shades, so neighbours stand apart */}
      <ContainerInteriorMesh container={mesh} fit={fit} offset={offset} color='#4da3ff' opacity={0.6} />

      {/* Triangulation edges */}
      {triangleEdges.map(([u, v], index) => (
        <Line
          key={`edge-${index}`}
          points={[vec2ToTuple(fit(mesh.vertices[u]!), offset), vec2ToTuple(fit(mesh.vertices[v]!), offset)]}
          color='#4da3ff'
          lineWidth={1.25}
        />
      ))}

      {/* Input constraints on top — geometric overlay, not mesh-edge matching */}
      {scenario.constraintSegments.map((segment, index) => (
        <Line
          key={`constraint-${index}`}
          points={[vec2ToTuple(fit(segment.from), offset), vec2ToTuple(fit(segment.to), offset)]}
          color='#c77dff'
          lineWidth={2.5}
        />
      ))}

      {mesh.vertices.map((vertex, index) => (
        <mesh key={`v-${index}`} position={vec2ToTuple(fit(vertex), offset)}>
          <sphereGeometry args={[0.05, 12, 12]} />
          <meshBasicMaterial color='#ffb347' />
        </mesh>
      ))}

      <Html center position={labelPosition(offset)} style={{ pointerEvents: 'none' }}>
        <div className='max-w-32 rounded bg-black/75 px-1.5 py-0.5 text-center text-[8px] leading-tight text-white'>
          <div className='font-semibold'>{scenario.name}</div>
          <div className='text-white/70'>
            {mesh.vertices.length} pts · {mesh.triangles.length} tris
          </div>
          <div className='text-purple-300/90'>{scenario.constraintSegments.length} input constraints</div>
        </div>
      </Html>
    </group>
  );
}

export function ConstrainedDelaunayVisualisation() {
  return (
    <ScenarioGridVisualisation
      scenarioRows={cdtScenarioRows}
      renderCell={(scenario, offset) => <CdtScenarioVisual scenario={scenario} offset={offset} />}
    />
  );
}

export default ConstrainedDelaunayVisualisation;
