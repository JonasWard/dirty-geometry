/**
 * The 3D Frame diagrams, inline so they use the site font, in the landing sketches' palette: x light, y dark,
 * z mid, points as dots. Variables are set in italic, as in the text.
 */

const colour = {
  x: '#4a9ec4',
  y: '#0f2744',
  z: '#2d5580',
  ghost: '#0f274447',
  text: '#5a6e82',
} as const;

type Point = readonly [number, number];

function Arrow({ from, to, stroke, dashed = false }: { from: Point; to: Point; stroke: string; dashed?: boolean }) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];
  const head = (side: number): Point => [to[0] - 9 * ux + side * 4 * uy, to[1] - 9 * uy - side * 4 * ux];
  return (
    <g>
      <line
        x1={from[0]}
        y1={from[1]}
        x2={to[0] - 6 * ux}
        y2={to[1] - 6 * uy}
        stroke={stroke}
        strokeWidth={2}
        strokeDasharray={dashed ? '5 4' : undefined}
      />
      <polygon points={[to, head(1), head(-1)].map((p) => p.join(',')).join(' ')} fill={stroke} />
    </g>
  );
}

function Label({ at, children, fill = colour.text }: { at: Point; children: string; fill?: string }) {
  return (
    <text x={at[0]} y={at[1]} fill={fill} fontSize={14} fontStyle='italic'>
      {children}
    </text>
  );
}

function Dot({ at }: { at: Point }) {
  return <circle cx={at[0]} cy={at[1]} r={4} fill={colour.y} />;
}

/** x, y and z leaving one point, offset by `origin`. */
function Axes({ origin, labels = true }: { origin: Point; labels?: boolean }) {
  const at = (dx: number, dy: number): Point => [origin[0] + dx, origin[1] + dy];
  return (
    <g>
      <Arrow from={origin} to={at(110, -15)} stroke={colour.x} />
      <Arrow from={origin} to={at(-30, -80)} stroke={colour.y} />
      <Arrow from={origin} to={at(45, -65)} stroke={colour.z} />
      {labels && (
        <>
          <Label at={at(116, -14)} fill={colour.x}>
            x
          </Label>
          <Label at={at(-44, -82)} fill={colour.y}>
            y
          </Label>
          <Label at={at(50, -68)} fill={colour.z}>
            z
          </Label>
        </>
      )}
    </g>
  );
}

const svgProps = {
  xmlns: 'http://www.w3.org/2000/svg',
  className: 'w-full h-auto',
  role: 'img',
} as const;

export function AxesGraphic() {
  return (
    <svg viewBox='0 0 360 200' aria-label='Origin O with axes x, y and z' {...svgProps}>
      <Axes origin={[120, 150]} />
      <Dot at={[120, 150]} />
      <Label at={[104, 172]}>O</Label>
    </svg>
  );
}

export function ThreePointsGraphic() {
  return (
    <svg viewBox='0 0 360 200' aria-label='Axes from points O, A and B' {...svgProps}>
      <line x1={90} y1={150} x2={160} y2={70} stroke={colour.ghost} strokeWidth={1.5} strokeDasharray='5 4' />
      <line x1={160} y1={70} x2={113} y2={77} stroke={colour.ghost} strokeWidth={1} />
      <Arrow from={[90, 150]} to={[250, 140]} stroke={colour.x} />
      <Arrow from={[90, 150]} to={[115, 55]} stroke={colour.y} />
      <Dot at={[90, 150]} />
      <Dot at={[250, 140]} />
      <Dot at={[160, 70]} />
      <Label at={[74, 172]}>O</Label>
      <Label at={[256, 136]}>A</Label>
      <Label at={[168, 68]}>B</Label>
      <Label at={[160, 162]} fill={colour.x}>
        OA
      </Label>
      <Label at={[121, 48]} fill={colour.y}>
        OB⊥
      </Label>
    </svg>
  );
}

export function MatrixGraphic() {
  return (
    <svg viewBox='0 0 360 200' aria-label='Rigid transform with rotation R and translation t' {...svgProps}>
      <text x={24} y={52} fill={colour.y} fontSize={20} fontWeight={700} className='font-mono'>
        [ R | t ]
      </text>
      <Label at={[26, 80]}>R = [x y z]</Label>
      <Label at={[26, 100]}>t = origin</Label>
      <Axes origin={[200, 160]} />
      <Dot at={[200, 160]} />
      <Label at={[186, 182]}>t</Label>
    </svg>
  );
}

/** Axes on their own: a direction with nowhere to stand. */
export function OrientationGraphic() {
  return (
    <svg viewBox='0 0 360 200' aria-label='Axes without a position' {...svgProps}>
      <Axes origin={[130, 140]} />
    </svg>
  );
}

/** The same axes placed at t from the world origin. */
export function PoseGraphic() {
  return (
    <svg viewBox='0 0 360 200' aria-label='Axes placed at t from the world origin' {...svgProps}>
      <line x1={30} y1={180} x2={330} y2={180} stroke={colour.ghost} strokeWidth={1} />
      <line x1={30} y1={180} x2={30} y2={20} stroke={colour.ghost} strokeWidth={1} />
      <Arrow from={[30, 180]} to={[166, 142]} stroke={colour.text} dashed />
      <Label at={[92, 196]}>t</Label>
      <Axes origin={[170, 140]} />
      <Dot at={[170, 140]} />
    </svg>
  );
}
