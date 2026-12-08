import {
  AxesGraphic,
  MatrixGraphic,
  OrientationGraphic,
  PoseGraphic,
  ThreePointsGraphic,
} from '@/components/entries/frame-body/graphics';
import type { ReactNode } from 'react';

/** A diagram above a title and a short text, styled like the lab's demo cards. */
function Card({ picture, title, children }: { picture: ReactNode; title: string; children: ReactNode }) {
  return (
    <article className='flex flex-col border border-dg-border bg-dg-surface'>
      <div className='border-b border-dg-border bg-dg-elevated p-3'>
        <div className='mx-auto max-w-[320px]'>{picture}</div>
      </div>
      <div className='p-4'>
        <h3 className='text-base font-bold mb-1.5'>{title}</h3>
        <div className='space-y-1.5 text-sm text-dg-muted leading-relaxed'>{children}</div>
      </div>
    </article>
  );
}

/** A section heading in the landing page's style: a mono number and a title over a rule. */
function Heading({ number, children }: { number: string; children: string }) {
  return (
    <h2 className='flex items-baseline gap-2 border-b-2 border-dg-navy-900 pb-1.5 mb-6'>
      <span className='font-mono text-xs text-dg-sky-600'>{number}</span>
      <span className='text-xl font-extrabold tracking-tight'>{children}</span>
    </h2>
  );
}

const methods = [
  {
    title: 'Origin + two orthonormal directions',
    idea: 'Pick an origin O, then choose x and y as unit vectors with x · y = 0. The third axis is z = x × y.',
    unique: 'x and y are non-zero, orthogonal, normalized, and the handedness convention is fixed.',
  },
  {
    title: 'Origin + three points (O, A, B)',
    idea: 'Use OA as the first axis. Project OB to remove its component along OA to get the second axis. Cross-product gives the third.',
    unique: 'A ≠ O, B is not collinear with OA, and you enforce right-handed orientation.',
  },
  {
    title: 'Translation + rotation matrix R',
    idea: 'A rigid transform [R | t] already encodes a frame: columns of R are axes, t is the origin.',
    unique: 'R is orthonormal (RᵀR = I, det R = +1).',
  },
  {
    title: 'Translation + quaternion q',
    idea: 'Convert q to a rotation matrix and pair it with origin t.',
    unique: 'q has unit length, and only up to sign: q and −q give the same rotation.',
  },
  {
    title: 'Plane normal + in-plane direction + point',
    idea: 'Given point O, normal n, and tangent u in the plane, normalize n and u then set v = n × u.',
    unique: 'n and u are non-zero and not parallel.',
  },
];

export default function FrameBody() {
  return (
    <div className='max-w-[1100px] space-y-16'>
      <section className='max-w-3xl'>
        <p className='text-xs font-bold tracking-[0.45em] uppercase mb-6 text-dg-sky-600'>Notes · 3D geometry</p>
        <h1 className='font-bold leading-tight tracking-tight mb-6' style={{ fontSize: 'clamp(2.25rem, 5vw, 4rem)' }}>
          Ways to uniquely define a frame in 3D space
        </h1>
        <p className='text-lg text-dg-muted leading-relaxed'>
          A frame is an origin and three orthonormal axes. Different data can define the same frame, as long as you
          remove ambiguities such as scale, collinearity, and handedness.
        </p>
      </section>

      <section>
        <Heading number='01'>Three ways to write one down</Heading>
        <div className='grid gap-4 md:grid-cols-3'>
          <Card picture={<AxesGraphic />} title='Canonical frame components'>
            <p>
              Start from O and choose unit vectors x and y with x · y = 0. Then z = x × y. This is the most direct
              definition.
            </p>
          </Card>
          <Card picture={<ThreePointsGraphic />} title='Build from points and constraints'>
            <p>
              O, A and B define OA and a plane direction OB. Orthogonalize OB against OA to get a stable second axis.
            </p>
          </Card>
          <Card picture={<MatrixGraphic />} title='Rigid transform representation'>
            <p>
              In graphics and robotics, frames are carried as transforms. The matrix columns are the axes; the
              translation is the origin.
            </p>
          </Card>
        </div>
      </section>

      <section>
        <Heading number='02'>Quaternion vs Euler angles vs frame in space</Heading>
        <p className='text-dg-muted leading-relaxed max-w-3xl mb-6'>
          Quaternions and Euler angles both encode <span className='font-semibold text-dg-ink'>orientation</span> only.
          A frame in space includes orientation <span className='font-semibold text-dg-ink'>and</span>
          {
            ' position: orientation answers “which way is it pointing?”, a frame answers both “which way?” and “where?”.'
          }
        </p>
        <div className='grid gap-4 md:grid-cols-2 mb-4'>
          <Card picture={<OrientationGraphic />} title='Orientation only'>
            <p>Quaternion, Euler angles or a rotation matrix: three directions, but nowhere to stand.</p>
          </Card>
          <Card picture={<PoseGraphic />} title='Full frame in space'>
            <p>Add a translation t and the same axes are placed in the world: a pose.</p>
          </Card>
        </div>
        <div className='grid gap-4 md:grid-cols-3 mb-4'>
          {[
            [
              'Euler angles',
              'Three sequential rotations, for example yaw, pitch and roll.',
              'Intuitive to read, but depends on axis order and can suffer gimbal lock.',
            ],
            [
              'Quaternion',
              'Compact 4D representation of rotation.',
              'Stable for interpolation and composition; q and −q encode the same orientation.',
            ],
            [
              'Frame (pose)',
              'Position t plus orientation (Euler, quaternion or matrix).',
              'This is what uniquely places an object in world coordinates.',
            ],
          ].map(([title, what, note]) => (
            <article key={title} className='border border-dg-border bg-dg-surface p-4'>
              <h3 className='text-base font-bold mb-1.5'>{title}</h3>
              <p className='text-sm text-dg-muted leading-relaxed mb-1.5'>{what}</p>
              <p className='text-sm text-dg-subtle leading-relaxed'>{note}</p>
            </article>
          ))}
        </div>
        <div className='border-l-2 border-dg-navy-900 pl-4'>
          <h3 className='text-base font-bold mb-1.5'>Practical rule of thumb</h3>
          <p className='text-sm text-dg-muted leading-relaxed max-w-3xl'>
            If your data has only Euler angles or only a quaternion, you still need an origin (translation) to define a
            full frame. If you have both translation and orientation, you have a complete 3D pose.
          </p>
        </div>
      </section>

      <section>
        <Heading number='03'>Equivalently valid definitions</Heading>
        <ol className='divide-y divide-dg-border border-y border-dg-border'>
          {methods.map((method) => (
            <li key={method.title} className='grid gap-1 py-4 md:grid-cols-[18rem_1fr] md:gap-6'>
              <h3 className='text-base font-bold'>{method.title}</h3>
              <div>
                <p className='text-sm text-dg-ink/90 leading-relaxed mb-1'>{method.idea}</p>
                <p className='text-sm text-dg-subtle leading-relaxed'>
                  <span className='font-semibold'>Unique when:</span> {method.unique}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
