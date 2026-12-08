import { useEffect, useMemo } from 'react';
import { Color, Float32BufferAttribute } from 'three';
import type { Container2 } from '@dirty-geometry/vec2/geometry/kinds';
import type { Vec2 } from '@dirty-geometry/vec2/core/vec2';
import { createContainerFill } from '../display/interior';

type ContainerInteriorMeshProps = {
  container: Container2;
  fit: (point: Vec2) => Vec2;
  offset: Vec2;
  color?: string;
  opacity?: number;
  /** Depth of the fill below the outlines. */
  z?: number;
  renderOrder?: number;
};

/**
 * The four face shades as a blend of the fill's own colour (so its meaning is kept): towards white for positive
 * weights, towards black for negative ones.
 */
const FACE_SHADES = [0.3, 0, -0.35, -0.65] as const;
const WHITE = new Color('#ffffff');
const BLACK = new Color('#000000');

/** Filled mesh for the interior of a container region (half-plane, box, circle, polygon or mesh). */
export function ContainerInteriorMesh({
  container,
  fit,
  offset,
  color = '#4da3ff',
  opacity = 0.2,
  z = -0.02,
  renderOrder,
}: ContainerInteriorMeshProps) {
  const fill = useMemo(() => createContainerFill(container, { fit, offset }), [container, fit, offset]);
  // Meshes come with a colour per triangle: write it per vertex as a shade of `color`, before the first draw.
  const shaded = useMemo(() => {
    if (!fill || !('faceColours' in fill) || !fill.faceColours) return false;
    const base = new Color(color);
    const shades = FACE_SHADES.map((k) => base.clone().lerp(k >= 0 ? WHITE : BLACK, Math.abs(k)));
    const rgb: number[] = [];
    for (const c of fill.faceColours) {
      const shade = shades[c % shades.length]!;
      for (let corner = 0; corner < 3; corner++) rgb.push(shade.r, shade.g, shade.b);
    }
    fill.geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    return true;
  }, [fill, color]);

  // Attached via <primitive>, so R3F never disposes it: free the GPU buffers when the fill changes or unmounts.
  useEffect(() => () => fill?.geometry.dispose(), [fill]);

  if (!fill) return null;

  return (
    <mesh position={[offset.x, offset.y, z]} renderOrder={renderOrder}>
      <primitive object={fill.geometry} attach='geometry' />
      <meshBasicMaterial
        key={shaded ? 'shaded' : 'flat'}
        color={shaded ? '#ffffff' : color}
        vertexColors={shaded}
        transparent
        opacity={opacity}
        depthWrite={false}
      />
    </mesh>
  );
}
